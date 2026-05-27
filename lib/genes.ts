// All gene math, creation, update logic, and system prompt building

export const GENE_NAMES = [
  'Curiosity', 'Memory', 'Visual', 'Logic',
  'Creativity', 'Aggression', 'Empathy', 'Loyalty',
] as const;

export type GeneName = typeof GENE_NAMES[number];
export type Genes = Record<GeneName, number>;

export const STARTING_TOTAL = 380;
export const MAX_TOTAL = 550;
export const MIN_PER_GENE = 25;
export const MAX_PER_GENE = 65;

export const GENE_HUES: Record<GeneName, number> = {
  Curiosity:  45,
  Memory:     270,
  Visual:     180,
  Logic:      220,
  Creativity: 30,
  Aggression: 0,
  Empathy:    340,
  Loyalty:    240,
};

export const GENE_ICONS: Record<GeneName, string> = {
  Curiosity:  '🔍',
  Memory:     '🧠',
  Visual:     '👁',
  Logic:      '⚡',
  Creativity: '✨',
  Aggression: '🔥',
  Empathy:    '💖',
  Loyalty:    '🛡',
};

// ─── Core formulas ────────────────────────────────────────────────────────────

// Competence: 0–100 score that gates the pet's language quality.
// Low Memory gene = forgets faster = stays dumb longer.
// Grows with in-game days (training sessions) and Memory gene.
// 0–20: telegraphic | 20–40: early toddler | 40–60: toddler
// 60–75: child | 75–90: adolescent | 90–100: fluent companion
export function calcCompetence(genes: Genes, totalPoints: number): number {
  const pointsProgress = (totalPoints - STARTING_TOTAL) / (MAX_TOTAL - STARTING_TOTAL); // 0→1
  const base = 10 + pointsProgress * 75;          // 10 at hatch → 85 at max points
  const memBonus = (genes.Memory / 100) * 15;     // high Memory → starts smarter, grows faster
  return Math.min(100, Math.max(0, Math.floor(base + memBonus)));
}

// Mana max: scales with in-game days + Memory gene.
// Day 0 → ~120–150. Caps ~180–210 by Day 90.
// Deliberate ceiling: 10 mana/short turn → 12–20 turns/day → 10–15 min session.
export function calculateMana(genes: Genes, day: number): number {
  const dayBonus    = Math.min(75, Math.floor(day * 0.85));
  const memoryBonus = Math.floor(genes.Memory * 0.5);
  return 100 + dayBonus + memoryBonus;
}

// Brain capacity: max chars user can send per message. Tied to total points.
export function calcBrainCapacity(genes: Genes, totalPoints: number): number {
  return Math.floor(180 + (totalPoints - STARTING_TOTAL) * 3.5 + genes.Memory * 18);
}

// Mana cost per message. Tuned so 10–15 turns exhausts a fresh pet's daily mana.
export function calculateManaCost(message: string): number {
  const len = message.length;
  if (len <= 80)  return 10;   // short  → ~12–20 turns/day at start
  if (len <= 160) return 22;   // medium → ~5–9 turns/day
  return 40 + Math.floor((len - 160) / 80) * 5;  // long+
}

// ─── Gene creation ────────────────────────────────────────────────────────────

export function createBabyGenes(): Genes {
  const raw: number[] = [];
  let sum = 0;

  for (let i = 0; i < GENE_NAMES.length; i++) {
    const val = Math.floor(Math.random() * (MAX_PER_GENE - MIN_PER_GENE + 1)) + MIN_PER_GENE;
    raw.push(val);
    sum += val;
  }

  const genes = {} as Genes;
  let normalizedSum = 0;

  for (let i = 0; i < GENE_NAMES.length - 1; i++) {
    const normalized = Math.round((raw[i] / sum) * STARTING_TOTAL);
    genes[GENE_NAMES[i]] = Math.max(1, normalized);
    normalizedSum += genes[GENE_NAMES[i]];
  }

  genes[GENE_NAMES[GENE_NAMES.length - 1]] = STARTING_TOTAL - normalizedSum;

  console.log('[Hatchagotchi] Baby genes created:', genes, '| Total:', Object.values(genes).reduce((a, b) => a + b, 0));
  return genes;
}

// ─── Gene update after "Good" feedback ────────────────────────────────────────

export function updateGenes(
  currentGenes: Genes,
  currentTotal: number,
  trainingMessage: string
): {
  newGenes: Genes;
  newTotal: number;
  pointsGained: number;
  distribution: Partial<Genes>;
} {
  // Slow growth: ~3.2 base. Takes ~50–90 good sessions to reach max.
  let rawGain = 3.2;
  if (currentGenes.Curiosity > 55) rawGain += 0.7;
  if (currentGenes.Memory    > 55) rawGain += 0.6;
  rawGain += Math.random() * 0.6;

  const actualGain = Math.max(1, Math.min(Math.floor(rawGain), MAX_TOTAL - currentTotal));

  if (actualGain <= 0) {
    console.log('[Hatchagotchi] MAX TOTAL REACHED (550)');
    return { newGenes: currentGenes, newTotal: currentTotal, pointsGained: 0, distribution: {} };
  }

  const distribution = distributePoints(trainingMessage, actualGain, currentGenes);
  const newGenes = { ...currentGenes };

  for (const [gene, pts] of Object.entries(distribution) as [GeneName, number][]) {
    newGenes[gene] = newGenes[gene] + pts;
    console.log(`[Hatchagotchi]   +${pts} → ${gene} (now ${newGenes[gene]})`);
  }

  const newTotal = currentTotal + actualGain;
  console.log(`[Hatchagotchi] Total: ${currentTotal} → ${newTotal} (+${actualGain} pts)`);

  return { newGenes, newTotal, pointsGained: actualGain, distribution };
}

function distributePoints(message: string, total: number, _currentGenes: Genes): Partial<Genes> {
  const keywords: Record<GeneName, string[]> = {
    Curiosity:  ['why', 'how', 'what', 'wonder', 'explore', 'discover', 'curious', 'question', 'know'],
    Memory:     ['remember', 'recall', 'story', 'history', 'past', 'yesterday', 'ago', 'once', 'before'],
    Visual:     ['look', 'see', 'color', 'draw', 'picture', 'image', 'watch', 'show', 'beautiful', 'pretty'],
    Logic:      ['if', 'then', 'because', 'reason', 'solve', 'math', 'logic', 'think', 'figure', 'analyze'],
    Creativity: ['imagine', 'create', 'idea', 'invent', 'dream', 'story', 'art', 'make', 'build', 'design'],
    Aggression: ['fight', 'win', 'beat', 'challenge', 'compete', 'strong', 'power', 'force', 'battle'],
    Empathy:    ['feel', 'care', 'help', 'friend', 'love', 'kind', 'understand', 'sorry', 'together', 'share'],
    Loyalty:    ['promise', 'trust', 'always', 'forever', 'together', 'stay', 'never', 'protect', 'guard'],
  };

  const lower = message.toLowerCase();
  const scores: Partial<Genes> = {};
  let totalScore = 0;

  for (const gene of GENE_NAMES) {
    const hits = keywords[gene].filter(kw => lower.includes(kw)).length;
    if (hits > 0) { scores[gene] = hits; totalScore += hits; }
  }

  if (totalScore === 0) {
    const half = Math.floor(total / 2);
    return { Curiosity: half, Memory: total - half };
  }

  const dist: Partial<Genes> = {};
  let distributed = 0;
  const entries = Object.entries(scores) as [GeneName, number][];

  for (let i = 0; i < entries.length - 1; i++) {
    const pts = Math.max(1, Math.floor((entries[i][1] / totalScore) * total));
    dist[entries[i][0]] = pts;
    distributed += pts;
  }
  dist[entries[entries.length - 1][0]] = Math.max(1, total - distributed);

  return dist;
}

// ─── Baby/pet system prompt ───────────────────────────────────────────────────
// Kept SHORT on purpose — gemma3:4b loses coherence with long prompts.

export function buildSystemPrompt(pet: {
  name: string;
  genes: Genes;
  total_points: number;
  day: number;
  brain_capacity: number;
  relationship?: string | null;
}, chatHistory?: Array<{ role: 'user' | 'assistant'; content: string }>, memoriesBlock?: string, ownerName?: string | null): string {
  const { genes, name, day, total_points } = pet;
  const competence = calcCompetence(genes, total_points);

  // One dominant personality trait only — less is more for 4B
  const personality = genes.Empathy > 55    ? 'warm and caring'
    : genes.Aggression > 55 ? 'bold and a little sassy'
    : genes.Curiosity  > 55 ? 'very curious, always asking why'
    : genes.Creativity > 55 ? 'imaginative, invents words'
    : genes.Loyalty    > 55 ? 'deeply loyal, clingy'
    : 'playful and wondering';

  // Language level as a single short rule
  const langRule = competence < 20 ? '4-6 broken words only. No pronouns.'
    : competence < 40 ? '5-9 words. Say "me" not "I". Drop some words.'
    : competence < 65 ? '8-14 words. Short sentences. Some grammar mistakes.'
    : competence < 85 ? 'Full sentences. Occasional mistakes. Strong personality.'
    : 'Fluent, full personality.';

  // Compact memory block — only what's confirmed
  const knowsOwnerName = ownerName
    ? `Human's name: ${ownerName}.`
    : `You don't know the human's name yet.`;

  const factsBlock = (memoriesBlock && !memoriesBlock.includes('know nothing'))
    ? `Facts you remember:\n${memoriesBlock}`
    : '';

  // Only last 4 messages — enough context without overloading the model
  const recentChat = (chatHistory ?? []).slice(-4)
    .map(m => `${m.role === 'user' ? 'Human' : name}: ${m.content}`)
    .join('\n');

  return `You are ${name}, a baby creature, day ${day}. You are ${personality}.
Your name is ${name}. You are NOT the human. ${knowsOwnerName}
${factsBlock}
${recentChat ? `Recent chat:\n${recentChat}` : ''}
Language rule: ${langRule}
Use one *action* per reply (*wiggles* *sniff* *tilts head* *tiny jump* *paws at air* — vary each time).
IMPORTANT: Read what the human just said and respond TO IT. Do not repeat the same words.`;
}

// ─── Color helper ─────────────────────────────────────────────────────────────

export function computeDominantHue(genes: Genes): number {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const gene of GENE_NAMES) {
    weightedSum += genes[gene] * GENE_HUES[gene];
    totalWeight += genes[gene];
  }

  return Math.round((weightedSum / totalWeight) % 360);
}
