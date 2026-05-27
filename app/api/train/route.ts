import { NextRequest, NextResponse } from 'next/server';
import { getPetById, updatePet, getPetMessages, saveMessages, detectRelationship } from '@/lib/db';
import { buildSystemPrompt, updateGenes, calcBrainCapacity, calculateMana, calculateManaCost, calcCompetence } from '@/lib/genes';

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const MODEL = process.env.OLLAMA_MODEL || 'gemma3:4b';
const MANA_REGEN_HOURS = 24;
const HISTORY_LIMIT = 14; // last 7 exchanges (14 messages) sent to Ollama

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });

  const { petId, message, action, feedback } = body;
  if (!petId || !action) return NextResponse.json({ error: 'Missing petId or action' }, { status: 400 });

  const pet = await getPetById(petId);
  if (!pet) return NextResponse.json({ error: `Pet ${petId} not found` }, { status: 404 });

  // ── CHAT ──────────────────────────────────────────────────────────────────
  if (action === 'chat') {
    const now = new Date();
    const maxMana = calculateMana(pet.genes, pet.day);

    // Mana regen check
    const lastRegen = pet.mana_last_regen ? new Date(pet.mana_last_regen) : null;
    const hoursSinceRegen = lastRegen ? (now.getTime() - lastRegen.getTime()) / 3_600_000 : 999;
    let currentMana = pet.mana_current ?? maxMana;
    if (hoursSinceRegen >= MANA_REGEN_HOURS) {
      currentMana = maxMana;
      await updatePet(petId, { mana_current: maxMana, mana_last_regen: now.toISOString() });
      console.log(`[Hatchagotchi] 💧 ${pet.name} mana fully regenerated → ${maxMana}`);
    }

    // Mana cost check
    const manaCost = calculateManaCost(message || '');
    if (currentMana < manaCost) {
      const sleepyReplies = [
        'Sleepy... head tired... tomorrow??',
        'Too much think... *yawns* ... rest now...',
        'Brain full... nap first... okay??',
        '*droops* ... zzz...',
      ];
      const reply = sleepyReplies[Math.floor(Math.random() * sleepyReplies.length)];
      console.log(`[Hatchagotchi] 💤 ${pet.name} out of mana (${currentMana}/${maxMana}, need ${manaCost})`);
      return NextResponse.json({ reply, manaInsufficient: true, manaCurrent: currentMana, manaMax: maxMana, manaCost }, { status: 429 });
    }

    // Load persistent chat history
    const history = await getPetMessages(petId, HISTORY_LIMIT);

    // Detect relationship from history + update pet if it changed
    const detectedRelationship = detectRelationship(history);
    const currentRelationship = detectedRelationship ?? pet.relationship ?? null;
    if (detectedRelationship && detectedRelationship !== pet.relationship) {
      await updatePet(petId, { relationship: detectedRelationship });
      console.log(`[Hatchagotchi] 💞 ${pet.name} learned relationship: "${detectedRelationship}"`);
    }

    // Build prompt with history injected
    const competence = calcCompetence(pet.genes, pet.total_points);
    const systemPrompt = buildSystemPrompt(
      { ...pet, relationship: currentRelationship },
      history.map(m => ({ role: m.role, content: m.content }))
    );
    console.log(`[Hatchagotchi] 🧠 Competence: ${competence}/100 (Day ${pet.day}, ${pet.total_points} pts)`);

    console.log(`[Hatchagotchi] 💬 ${pet.name} — Day ${pet.day}→${pet.day + 1} | Mana: ${currentMana}→${currentMana - manaCost}/${maxMana} | History: ${history.length} msgs`);

    // Call Ollama — pass only the new message (history is already in system prompt)
    let reply = '*blinks*';
    try {
      const ollamaRes = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user',   content: message || 'Hello!' },
          ],
          stream: false,
          options: {
            temperature: 0.95,
            top_p: 0.92,
            num_predict: 60,
            repeat_penalty: 1.15,
          },
        }),
        signal: AbortSignal.timeout(60_000),
      });

      if (!ollamaRes.ok) {
        console.error(`[Hatchagotchi] Ollama HTTP ${ollamaRes.status}`);
        return NextResponse.json({ error: 'Ollama unavailable' }, { status: 503 });
      }

      const data = await ollamaRes.json();
      reply = (data.message?.content || '').trim() || '*stares at you*';
      console.log(`[Hatchagotchi] ${pet.name}: "${reply}"`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Hatchagotchi] Ollama error:', msg);
      return NextResponse.json({ error: 'Ollama connection failed' }, { status: 503 });
    }

    // Persist both messages + update pet state
    await Promise.all([
      saveMessages(petId, message || '', reply),
      updatePet(petId, {
        day: pet.day + 1,
        last_training: now.toISOString(),
        mana_current: currentMana - manaCost,
        ...(hoursSinceRegen >= MANA_REGEN_HOURS ? { mana_last_regen: now.toISOString() } : {}),
      }),
    ]);

    return NextResponse.json({
      reply,
      newDay: pet.day + 1,
      manaCurrent: currentMana - manaCost,
      manaMax: maxMana,
      manaCost,
      progress: (((pet.total_points - 380) / 170) * 100).toFixed(1) + '%',
    });
  }

  // ── FEEDBACK ──────────────────────────────────────────────────────────────
  if (action === 'feedback') {
    if (feedback !== 'good') return NextResponse.json({ message: 'ok' });

    const { newGenes, newTotal, pointsGained, distribution } = updateGenes(
      pet.genes, pet.total_points, message || ''
    );

    const newBrainCapacity = calcBrainCapacity(newGenes, newTotal);
    const newMaxMana = calculateMana(newGenes, pet.day);

    await updatePet(petId, { genes: newGenes, total_points: newTotal, brain_capacity: newBrainCapacity });

    console.log(`[Hatchagotchi] ✨ ${pet.name}: +${pointsGained} pts | Brain: ${newBrainCapacity} | Max mana: ${newMaxMana}`);

    const newCompetence = calcCompetence(newGenes, newTotal);
    console.log(`[Hatchagotchi] 🧠 Competence after growth: ${newCompetence}/100`);
    return NextResponse.json({ newGenes, newTotal, newBrainCapacity, newMaxMana, newCompetence, pointsGained, distribution });
  }

  // ── DEV: refill mana to max ───────────────────────────────────────────────
  if (action === 'refill') {
    const maxMana = calculateMana(pet.genes, pet.day);
    await updatePet(petId, { mana_current: maxMana, mana_last_regen: new Date().toISOString() });
    console.log(`[Hatchagotchi] 🧪 DEV refill — ${pet.name} mana → ${maxMana}`);
    return NextResponse.json({ mana_current: maxMana, mana_max: maxMana });
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
}
