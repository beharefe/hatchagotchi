import { NextRequest, NextResponse } from 'next/server';
import { getPetMessages } from '@/lib/db';

export async function GET(req: NextRequest) {
  const petId = req.nextUrl.searchParams.get('petId');
  if (!petId) return NextResponse.json({ error: 'Missing petId' }, { status: 400 });

  const messages = await getPetMessages(petId, 40); // last 40 for display
  return NextResponse.json(messages);
}
