// Memory persistence — extraction, storage, retrieval
import { Pool } from 'pg';

export interface Memory {
  id: string;
  pet_id: string;
  subject: string;
  predicate: string;
  object: string;
  raw_text: string;
  confidence: number;
  stability: number;
  review_count: number;
  last_review: string;
  created_at: string;
}

export interface ExtractedMemory {
  subject: string;
  predicate: string;
  object: string;
  confidence: number;
  raw_text: string;
}

let _pool: Pool | null = null;
function pool(): Pool {
  if (!_pool) {
    _pool = new Pool({ connectionString: process.env.DATABASE_URL });
    _pool.on('error', err => console.error('[memories] pool error', err.message));
  }
  return _pool;
}

// ─── Retrieval ────────────────────────────────────────────────────────────────

// Fetch top memories ranked by: confidence (60%) + recency (40%)
export async function getTopMemories(petId: string, limit = 8): Promise<Memory[]> {
  const { rows } = await pool().query<Memory>(
    `SELECT *,
       (confidence * 0.6 +
        (1.0 / (1.0 + EXTRACT(EPOCH FROM (now() - last_review)) / 86400.0)) * 0.4
       ) AS score
     FROM memories
     WHERE pet_id = $1
     ORDER BY score DESC
     LIMIT $2`,
    [petId, limit]
  );
  return rows;
}

// Format memories as a plain-text block for injection into system prompt
export async function getMemoriesForPrompt(petId: string, limit = 8): Promise<string> {
  const memories = await getTopMemories(petId, limit);

  if (memories.length === 0) {
    return 'You know nothing yet about your owner. Try to learn!';
  }

  return memories.map(m => {
    const label = m.confidence >= 0.8 ? '[known well]'
      : m.confidence >= 0.5 ? '[learning]'
      : '[vague memory]';
    return `- ${m.raw_text} ${label}`;
  }).join('\n');
}

// ─── Storage ──────────────────────────────────────────────────────────────────

// Upsert extracted memories — if same (pet, subject, predicate) exists, update it
export async function upsertMemories(petId: string, memories: ExtractedMemory[]): Promise<number> {
  let saved = 0;
  for (const mem of memories) {
    if (!mem.subject || !mem.predicate || !mem.object) continue;
    try {
      await pool().query(
        `INSERT INTO memories (pet_id, subject, predicate, object, raw_text, confidence)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (pet_id, subject, predicate) DO UPDATE SET
           object       = EXCLUDED.object,
           raw_text     = EXCLUDED.raw_text,
           confidence   = GREATEST(memories.confidence, EXCLUDED.confidence),
           review_count = memories.review_count + 1,
           last_review  = now()`,
        [petId, mem.subject, mem.predicate, mem.object, mem.raw_text, mem.confidence]
      );
      saved++;
    } catch (err) {
      console.error('[memories] upsert error:', err);
    }
  }
  return saved;
}

// Look up the human's name specifically (used for prompt disambiguation)
export async function getOwnerName(petId: string): Promise<string | null> {
  const { rows } = await pool().query<{ object: string }>(
    `SELECT object FROM memories
     WHERE pet_id = $1
       AND subject = 'user'
       AND predicate IN ('named', 'called', 'name', 'is named', 'goes by')
       AND confidence >= 0.7
     ORDER BY confidence DESC LIMIT 1`,
    [petId]
  );
  return rows[0]?.object ?? null;
}

// ─── Extraction (Qwen) ────────────────────────────────────────────────────────

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const EXTRACT_MODEL = process.env.MEMORY_MODEL || 'qwen2.5:7b';

// Call Qwen to extract atomic facts, then upsert — designed to be called fire-and-forget
export async function extractAndSave(petId: string, userMsg: string, petReply: string): Promise<void> {
  const prompt = `Extract facts from this conversation as a JSON array.
Only extract NEW facts stated by the human (User line).
Return ONLY a valid JSON array. No explanation. No markdown. No code fences.

Exchange:
User: ${userMsg}
Pet: ${petReply}

Output format (example):
[{"subject":"user","predicate":"named","object":"Efe","confidence":0.95,"raw_text":"User's name is Efe"},{"subject":"user","predicate":"feels","object":"happy","confidence":0.75,"raw_text":"User feels happy today"}]

Rules:
- subject is "user" or any person/thing the user mentioned
- confidence >= 0.9 for direct statements ("my name is X", "I am X")
- confidence 0.6-0.85 for implied or contextual facts
- skip anything below 0.5
- if no facts found return exactly: []`;

  try {
    const res = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: EXTRACT_MODEL,
        prompt,
        stream: false,
        options: { temperature: 0.05, num_predict: 512 },
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      console.error(`[memories] Qwen HTTP ${res.status}`);
      return;
    }

    const data = await res.json();
    const raw = (data.response || '').trim();

    // Grab the first JSON array in the response (Qwen sometimes adds prose)
    const match = raw.match(/\[[\s\S]*?\]/);
    if (!match) {
      console.log('[memories] No JSON array in Qwen response');
      return;
    }

    const extracted: ExtractedMemory[] = JSON.parse(match[0]);
    if (!Array.isArray(extracted) || extracted.length === 0) return;

    const valid = extracted.filter(m =>
      m.subject && m.predicate && m.object &&
      typeof m.confidence === 'number' && m.confidence >= 0.5
    );

    const saved = await upsertMemories(petId, valid);
    if (saved > 0) {
      console.log(`[memories] 🧠 Extracted ${saved} memories for pet ${petId}:`);
      valid.slice(0, saved).forEach(m =>
        console.log(`  • "${m.raw_text}" [${m.confidence.toFixed(2)}]`)
      );
    }
  } catch (err: unknown) {
    // Never crash the chat — extraction is best-effort
    console.error('[memories] extraction error:', err instanceof Error ? err.message : err);
  }
}
