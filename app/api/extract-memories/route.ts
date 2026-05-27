// HTTP wrapper around extractAndSave — can be called externally or tested directly
import { NextRequest, NextResponse } from 'next/server';
import { extractAndSave } from '@/lib/memories';

export async function POST(req: NextRequest) {
  const { petId, userMsg, petReply } = await req.json().catch(() => ({}));
  if (!petId || !userMsg) return NextResponse.json({ saved: 0 });

  await extractAndSave(petId, userMsg, petReply || '');
  return NextResponse.json({ ok: true });
}
