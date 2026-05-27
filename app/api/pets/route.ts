import { NextRequest, NextResponse } from 'next/server';
import { getAllPets, createPet } from '@/lib/db';
import { createBabyGenes, calcBrainCapacity, calculateMana, STARTING_TOTAL } from '@/lib/genes';

const MAX_PETS = 3;

export async function GET() {
  const pets = await getAllPets();
  return NextResponse.json(pets);
}

export async function POST(req: NextRequest) {
  const existing = await getAllPets();
  if (existing.length >= MAX_PETS) {
    return NextResponse.json(
      { error: `Max ${MAX_PETS} pets allowed in this demo` },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const name = (body.name as string)?.trim() || `Baby #${existing.length + 1}`;

  const genes = createBabyGenes();
  const svgSeed = Math.floor(Math.random() * 999999);
  const brainCapacity = calcBrainCapacity(genes, STARTING_TOTAL);
  const startingMana = calculateMana(genes, 0); // Day 0 at hatch

  console.log(`[Hatchagotchi] 🥚 Hatching: "${name}" | seed=${svgSeed} | mana=${startingMana} | brain=${brainCapacity}`);

  const pet = await createPet({
    name,
    genes,
    total_points: STARTING_TOTAL,
    day: 0,
    last_training: null,
    trains_today: 0,
    svg_seed: svgSeed,
    brain_capacity: brainCapacity,
    mana_current: startingMana,
    mana_last_regen: new Date().toISOString(),
  });

  if (!pet) {
    return NextResponse.json({ error: 'Failed to create pet' }, { status: 500 });
  }

  console.log(`[Hatchagotchi] ✅ Hatched: ${pet.name} (id=${pet.id})`);
  return NextResponse.json(pet, { status: 201 });
}
