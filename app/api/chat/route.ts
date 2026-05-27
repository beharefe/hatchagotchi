import { NextRequest, NextResponse } from 'next/server';
import { getPetById, updatePet, getPetMessages, saveMessages, detectRelationship } from '@/lib/db';
import { buildSystemPrompt, calculateMana, calculateManaCost, calcCompetence, calcBrainCapacity, updateGenes } from '@/lib/genes';
import { getMemoriesForPrompt, getOwnerName, extractAndSave } from '@/lib/memories';

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const CHAT_MODEL  = process.env.OLLAMA_MODEL  || 'gemma3:4b';
const MANA_REGEN_HOURS = 24;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });

  const { petId, message, action, feedback } = body;
  if (!petId || !action) return NextResponse.json({ error: 'Missing petId or action' }, { status: 400 });

  const pet = await getPetById(petId);
  if (!pet) return NextResponse.json({ error: 'Pet not found' }, { status: 404 });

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
      console.log(`[chat] 💧 ${pet.name} mana regenerated → ${maxMana}`);
    }

    const manaCost = calculateManaCost(message || '');
    if (currentMana < manaCost) {
      const reply = ['Sleepy... head tired... tomorrow??', 'Too much think... *yawns* ...', 'Brain full... nap first... okay??', '*droops* ... zzz...'][Math.floor(Math.random() * 4)];
      return NextResponse.json({ reply, manaInsufficient: true, manaCurrent: currentMana, manaMax: maxMana, manaCost }, { status: 429 });
    }

    // Load memories + history + owner name in parallel
    const [memoriesBlock, history, ownerName] = await Promise.all([
      getMemoriesForPrompt(petId, 8),
      getPetMessages(petId, 14),
      getOwnerName(petId),
    ]);

    // Detect relationship updates
    const detectedRelationship = detectRelationship(history);
    const currentRelationship = detectedRelationship ?? pet.relationship ?? null;
    if (detectedRelationship && detectedRelationship !== pet.relationship) {
      await updatePet(petId, { relationship: detectedRelationship });
      console.log(`[chat] 💞 ${pet.name} learned relationship: "${detectedRelationship}"`);
    }

    const competence = calcCompetence(pet.genes, pet.total_points);
    const systemPrompt = buildSystemPrompt(
      { ...pet, relationship: currentRelationship },
      history.map(m => ({ role: m.role, content: m.content })),
      memoriesBlock,
      ownerName
    );

    console.log(`[chat] 💬 ${pet.name} Day ${pet.day} | competence ${competence}/100 | owner: ${ownerName ?? 'unknown'} | mana ${currentMana - manaCost}/${maxMana}`);

    // Call Gemma for the chat reply
    let reply = '*tilts head* ...??';
    try {
      const res = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: CHAT_MODEL,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user',   content: message || 'Hello!' },
          ],
          stream: false,
          options: {
            temperature: 0.9,
            top_p: 0.9,
            top_k: 40,
            num_predict: 80,
            repeat_penalty: 1.3,
            repeat_last_n: 64,  // look back further to catch "Warm!!" loops
          },
        }),
        signal: AbortSignal.timeout(60_000),
      });

      if (!res.ok) {
        console.error(`[chat] Ollama HTTP ${res.status}`);
        return NextResponse.json({ error: 'Ollama unavailable' }, { status: 503 });
      }

      const data = await res.json();
      reply = (data.message?.content || '').trim() || '*stares*';
      console.log(`[chat] ${pet.name}: "${reply}"`);
    } catch (err: unknown) {
      console.error('[chat] Ollama error:', err instanceof Error ? err.message : err);
      return NextResponse.json({ error: 'Ollama connection failed' }, { status: 503 });
    }

    // Persist — all writes in parallel
    await Promise.all([
      saveMessages(petId, message || '', reply),
      updatePet(petId, {
        day: pet.day + 1,
        last_training: now.toISOString(),
        mana_current: currentMana - manaCost,
        ...(hoursSinceRegen >= MANA_REGEN_HOURS ? { mana_last_regen: now.toISOString() } : {}),
      }),
    ]);

    // Fire-and-forget Qwen memory extraction — never blocks the response
    void extractAndSave(petId, message || '', reply);

    return NextResponse.json({
      reply,
      newDay: pet.day + 1,
      manaCurrent: currentMana - manaCost,
      manaMax: maxMana,
      manaCost,
      competence,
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
    const newCompetence = calcCompetence(newGenes, newTotal);

    await updatePet(petId, { genes: newGenes, total_points: newTotal, brain_capacity: newBrainCapacity });

    console.log(`[chat] ✨ ${pet.name} +${pointsGained} pts | competence ${newCompetence}/100`);

    return NextResponse.json({ newGenes, newTotal, newBrainCapacity, newMaxMana, newCompetence, pointsGained, distribution });
  }

  // ── DEV: refill mana ──────────────────────────────────────────────────────
  if (action === 'refill') {
    const maxMana = calculateMana(pet.genes, pet.day);
    await updatePet(petId, { mana_current: maxMana, mana_last_regen: new Date().toISOString() });
    console.log(`[chat] 🧪 DEV refill — ${pet.name} mana → ${maxMana}`);
    return NextResponse.json({ mana_current: maxMana, mana_max: maxMana });
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
}
