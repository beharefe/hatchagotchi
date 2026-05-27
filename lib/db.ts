// Direct postgres client — no Supabase locally; wired to Supabase in production via DATABASE_URL
import { Pool } from 'pg';
import type { Genes } from './genes';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Pet {
  id: string;
  name: string;
  genes: Genes;
  total_points: number;
  day: number;
  last_training: string | null;
  trains_today: number;
  svg_seed: number;
  brain_capacity: number;
  mana_current: number;
  mana_last_regen: string | null;
  relationship: string | null; // what the human says they are ("mother", "master", "brother"…)
  created_at: string;
}

export interface PetMessage {
  id: string;
  pet_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

// ─── Pool ─────────────────────────────────────────────────────────────────────

let _pool: Pool | null = null;
function pool(): Pool {
  if (!_pool) {
    _pool = new Pool({ connectionString: process.env.DATABASE_URL });
    _pool.on('error', (err) => console.error('[db] pool error', err.message));
  }
  return _pool;
}

// ─── Pet queries ──────────────────────────────────────────────────────────────

export async function getAllPets(): Promise<Pet[]> {
  const { rows } = await pool().query<Pet>('SELECT * FROM pets ORDER BY created_at ASC');
  return rows;
}

export async function getPetById(id: string): Promise<Pet | null> {
  const { rows } = await pool().query<Pet>('SELECT * FROM pets WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function createPet(payload: Omit<Pet, 'id' | 'created_at'>): Promise<Pet | null> {
  const { rows } = await pool().query<Pet>(
    `INSERT INTO pets
       (name, genes, total_points, day, last_training, trains_today, svg_seed, brain_capacity,
        mana_current, mana_last_regen, relationship)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      payload.name,
      JSON.stringify(payload.genes),
      payload.total_points,
      payload.day,
      payload.last_training,
      payload.trains_today,
      payload.svg_seed,
      payload.brain_capacity,
      payload.mana_current,
      payload.mana_last_regen,
      payload.relationship ?? null,
    ]
  );
  return rows[0] ?? null;
}

export async function updatePet(id: string, updates: Partial<Omit<Pet, 'id' | 'created_at'>>): Promise<Pet | null> {
  const keys = Object.keys(updates) as Array<keyof typeof updates>;
  if (keys.length === 0) return getPetById(id);

  const values = keys.map(k => {
    const v = updates[k];
    return typeof v === 'object' && v !== null ? JSON.stringify(v) : v;
  });

  const setClauses = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');

  const { rows } = await pool().query<Pet>(
    `UPDATE pets SET ${setClauses} WHERE id = $1 RETURNING *`,
    [id, ...values]
  );
  return rows[0] ?? null;
}

// ─── Message history queries ───────────────────────────────────────────────────

export async function getPetMessages(petId: string, limit = 14): Promise<PetMessage[]> {
  const { rows } = await pool().query<PetMessage>(
    `SELECT * FROM pet_messages
     WHERE pet_id = $1
     ORDER BY created_at ASC
     LIMIT $2`,
    [petId, limit]
  );
  return rows;
}

export async function saveMessages(
  petId: string,
  userContent: string,
  assistantContent: string
): Promise<void> {
  await pool().query(
    `INSERT INTO pet_messages (pet_id, role, content)
     VALUES ($1, 'user', $2), ($1, 'assistant', $3)`,
    [petId, userContent, assistantContent]
  );
}

// Scan recent messages for relationship claims ("I am your mother", "call me master", etc.)
export function detectRelationship(messages: PetMessage[]): string | null {
  const patterns = [
    /i(?:'m| am) your ([\w]+)/i,
    /call me (?:your )?([\w]+)/i,
    /you(?:'re| are) my (?:little |tiny |baby )?([\w]+)/i,
    /i am (?:your )?([\w]+)/i,
    /(?:your|my) ([\w]+) (?:is |am )?(?:here|now)/i,
  ];

  // Search newest messages first; take the most recent relationship claim
  for (const msg of [...messages].reverse()) {
    if (msg.role !== 'user') continue;
    for (const pattern of patterns) {
      const match = msg.content.match(pattern);
      if (match) {
        const candidate = match[1].toLowerCase();
        // Ignore common false positives
        if (['the', 'a', 'an', 'this', 'that', 'going', 'doing', 'saying'].includes(candidate)) continue;
        return candidate;
      }
    }
  }
  return null;
}
