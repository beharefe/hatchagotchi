'use client';

import { useState, useRef, useEffect } from 'react';
import type { Pet } from '@/lib/db';
import { GENE_NAMES, GENE_HUES, GENE_ICONS, computeDominantHue, calculateMana, calculateManaCost, calcCompetence } from '@/lib/genes';
import ProceduralBaby from './ProceduralBaby';

interface TrainingChatProps {
  pet: Pet;
  onClose: () => void;
  onPetUpdate: (updated: Pet) => void;
}

interface ChatMessage {
  role: 'user' | 'pet';
  text: string;
  awaitingFeedback?: boolean;
  originalUserMessage?: string;
}

interface Toast {
  text: string;
  color: string;
}

export default function TrainingChat({ pet: initialPet, onClose, onPetUpdate }: TrainingChatProps) {
  const [pet, setPet]               = useState<Pet>(initialPet);
  const [input, setInput]           = useState('');
  const [messages, setMessages]     = useState<ChatMessage[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [loading, setLoading]       = useState(false);
  const [toasts, setToasts]         = useState<Toast[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef   = useRef<HTMLTextAreaElement>(null);

  // Load persisted message history on modal open
  useEffect(() => {
    fetch(`/api/messages?petId=${initialPet.id}`)
      .then(r => r.json())
      .then((history: Array<{ role: string; content: string }>) => {
        if (history.length === 0) {
          setMessages([{ role: 'pet', text: getGreeting(initialPet) }]);
        } else {
          setMessages(history.map(m => ({
            role: m.role === 'user' ? 'user' : 'pet',
            text: m.content,
          })));
        }
      })
      .catch(() => {
        setMessages([{ role: 'pet', text: getGreeting(initialPet) }]);
      })
      .finally(() => setHistoryLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPet.id]);

  const hue        = computeDominantHue(pet.genes);
  const maxMana    = calculateMana(pet.genes, pet.day);
  const competence = calcCompetence(pet.genes, pet.total_points);
  const competenceLabel = competence < 20 ? 'Hatchling'
    : competence < 38 ? 'Early Toddler'
    : competence < 55 ? 'Toddler'
    : competence < 72 ? 'Child'
    : competence < 88 ? 'Adolescent'
    : 'Companion';
  const manaPct = Math.round(((pet.mana_current ?? maxMana) / maxMana) * 100);
  const manaCostPreview = input.length > 0 ? calculateManaCost(input) : 0;
  const canAfford = (pet.mana_current ?? maxMana) >= manaCostPreview;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (toasts.length === 0) return;
    const t = setTimeout(() => setToasts(prev => prev.slice(1)), 4000);
    return () => clearTimeout(t);
  }, [toasts]);

  function addToast(text: string, color: string) {
    setToasts(prev => [...prev, { text, color }]);
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || loading || !canAfford) return;

    setInput('');
    setMessages(prev => [...prev, { role: 'user', text }]);
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ petId: pet.id, message: text, action: 'chat' }),
      });
      const data = await res.json();

      if (res.status === 429) {
        // Out of mana
        setMessages(prev => [...prev, { role: 'pet', text: data.reply }]);
        setPet(prev => ({ ...prev, mana_current: data.manaCurrent ?? 0 }));
        addToast(`💤 Out of mana (${data.manaCurrent}/${data.manaMax}) — regens in 24h`, '#f87171');
        setLoading(false);
        return;
      }

      if (!res.ok) {
        addToast(data.message || 'Error', '#f87171');
        setMessages(prev => [...prev, { role: 'pet', text: data.message || '...' }]);
        setLoading(false);
        return;
      }

      const updatedPet: Pet = {
        ...pet,
        day: data.newDay,
        mana_current: data.manaCurrent,
        last_training: new Date().toISOString(),
      };
      setPet(updatedPet);
      onPetUpdate(updatedPet);

      addToast(`📅 Day ${pet.day} → Day ${data.newDay}  ·  💧 -${data.manaCost} mana`, `hsl(${hue},70%,65%)`);

      setMessages(prev => [
        ...prev,
        { role: 'pet', text: data.reply, awaitingFeedback: true, originalUserMessage: text },
      ]);
    } catch {
      addToast('Could not reach Ollama', '#f87171');
      setMessages(prev => [...prev, { role: 'pet', text: '(connection error)' }]);
    }

    setLoading(false);
    inputRef.current?.focus();
  }

  async function handleFeedback(msgIndex: number, feedback: 'good' | 'again') {
    const msg = messages[msgIndex];
    if (!msg.awaitingFeedback) return;

    setMessages(prev => prev.map((m, i) => i === msgIndex ? { ...m, awaitingFeedback: false } : m));

    if (feedback === 'again') {
      addToast("Got it — no gene update", `hsl(${hue},60%,60%)`);
      return;
    }

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ petId: pet.id, message: msg.originalUserMessage || '', action: 'feedback', feedback: 'good' }),
      });
      const data = await res.json();

      if (data.newGenes) {
        const updatedPet: Pet = {
          ...pet,
          genes: data.newGenes,
          total_points: data.newTotal,
          brain_capacity: data.newBrainCapacity,
        };
        setPet(updatedPet);
        onPetUpdate(updatedPet);

        addToast(`✨ +${data.pointsGained} gene points!`, '#86efac');
        for (const [gene, pts] of Object.entries(data.distribution || {}) as [string, number][]) {
          if (pts > 0) {
            setTimeout(() => addToast(
              `${GENE_ICONS[gene as keyof typeof GENE_ICONS] || ''} +${pts} ${gene}`,
              `hsl(${GENE_HUES[gene as keyof typeof GENE_HUES]},70%,65%)`
            ), 400);
          }
        }
        addToast(`🧠 Brain: ${data.newBrainCapacity} chars  ·  💧 Max mana: ${data.newMaxMana}`, '#93c5fd');
      }
    } catch { /* swallow */ }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  const currentMana = pet.mana_current ?? maxMana;
  const charCount   = input.length;
  const charLimit   = pet.brain_capacity;
  const charPct     = Math.min(100, Math.round((charCount / charLimit) * 100));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.88)', backdropFilter: 'blur(8px)' }}>

      {/* Toasts */}
      <div className="fixed top-4 right-4 z-[60] space-y-2 pointer-events-none">
        {toasts.map((t, i) => (
          <div key={i} className="px-4 py-2 rounded-xl text-sm font-semibold shadow-lg"
            style={{ background: 'rgba(0,0,0,0.9)', color: t.color, border: `1px solid ${t.color}40` }}>
            {t.text}
          </div>
        ))}
      </div>

      <div className="relative w-full max-w-4xl max-h-[92vh] rounded-3xl overflow-hidden flex flex-col md:flex-row"
        style={{
          background: `linear-gradient(135deg, hsl(${hue},25%,8%) 0%, hsl(${hue},35%,5%) 100%)`,
          border: `1px solid hsl(${hue},40%,20%)`,
          boxShadow: `0 0 60px hsl(${hue},60%,12%)`,
        }}>

        {/* ── Left: pet + stats ──────────────────────────────────────── */}
        <div className="w-full md:w-72 flex-shrink-0 p-5 flex flex-col items-center gap-4 border-b md:border-b-0 md:border-r overflow-y-auto"
          style={{ borderColor: `hsl(${hue},30%,14%)` }}>

          <button onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-all text-lg">
            ✕
          </button>

          {/* Creature */}
          <div className="relative mt-2">
            <ProceduralBaby genes={pet.genes} svgSeed={pet.svg_seed} size={155} animate />
            <div className="absolute bottom-1 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-xs font-bold whitespace-nowrap"
              style={{ background: `hsl(${hue},50%,16%)`, color: `hsl(${hue},80%,70%)`, border: `1px solid hsl(${hue},40%,26%)` }}>
              Day {pet.day}
            </div>
          </div>

          <h2 className="text-lg font-bold text-white">{pet.name}</h2>

          {/* ── Mana bar ────────────────────────────────────────────── */}
          <div className="w-full rounded-2xl p-3 space-y-2"
            style={{ background: `hsl(${hue},25%,10%)`, border: `1px solid hsl(${hue},30%,16%)` }}>

            <div className="flex items-center justify-between text-xs">
              <span className="text-white/50 font-medium">💧 Mana</span>
              <span className="font-bold" style={{ color: manaPct > 40 ? '#60a5fa' : '#f87171' }}>
                {currentMana} / {maxMana}
              </span>
            </div>
            <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'rgba(0,0,0,0.4)' }}>
              <div className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${manaPct}%`,
                  background: manaPct > 40
                    ? 'linear-gradient(90deg, #3b82f6, #60a5fa)'
                    : 'linear-gradient(90deg, #ef4444, #f87171)',
                  boxShadow: manaPct > 40 ? '0 0 8px #60a5fa80' : '0 0 8px #f8717180',
                }} />
            </div>
            <div className="flex items-center justify-between mt-1">
              <p className="text-[10px] text-white/30">Regens every 24h</p>
              <button
                onClick={async () => {
                  const res = await fetch('/api/chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ petId: pet.id, action: 'refill' }),
                  });
                  const data = await res.json();
                  setPet(prev => ({ ...prev, mana_current: data.mana_current }));
                }}
                className="text-[10px] px-2 py-0.5 rounded-full transition-all hover:opacity-80"
                style={{ background: 'rgba(96,165,250,0.15)', color: '#60a5fa', border: '1px solid rgba(96,165,250,0.25)' }}
              >
                🧪 refill
              </button>
            </div>
          </div>

          {/* Stats */}
          <div className="w-full rounded-xl p-3 space-y-2.5 text-xs"
            style={{ background: `hsl(${hue},25%,10%)`, border: `1px solid hsl(${hue},30%,16%)` }}>

            {/* Competence bar */}
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-white/50">🌱 Competence</span>
                <span className="font-bold" style={{ color: `hsl(${120 + competence * 0.6},70%,60%)` }}>
                  {competenceLabel} · {competence}/100
                </span>
              </div>
              <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(0,0,0,0.4)' }}>
                <div className="h-full rounded-full transition-all duration-1000"
                  style={{
                    width: `${competence}%`,
                    background: `linear-gradient(90deg, hsl(${120 + competence * 0.6},60%,40%), hsl(${120 + competence * 0.6},80%,60%))`,
                    boxShadow: `0 0 8px hsl(${120 + competence * 0.6},70%,50%)`,
                  }} />
              </div>
            </div>

            <div className="flex justify-between text-white/50">
              <span>Gene points</span>
              <span className="text-white font-bold">{pet.total_points} <span className="text-white/25">/ 550</span></span>
            </div>
            <div className="flex justify-between text-white/50">
              <span>Brain capacity</span>
              <span className="text-white font-bold">{pet.brain_capacity} chars</span>
            </div>
          </div>

          {/* Gene bars */}
          <div className="w-full space-y-1.5">
            <p className="text-[10px] text-white/30 uppercase tracking-wider">Genes</p>
            {GENE_NAMES.map(gene => {
              const gh = GENE_HUES[gene];
              const pct = Math.min(100, Math.round((pet.genes[gene] / 100) * 100));
              return (
                <div key={gene}>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span className="text-white/55">{GENE_ICONS[gene]} {gene}</span>
                    <span style={{ color: `hsl(${gh},70%,60%)` }}>{pet.genes[gene]}</span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: `hsl(${gh},30%,11%)` }}>
                    <div className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${pct}%`,
                        background: `linear-gradient(90deg, hsl(${gh},60%,38%), hsl(${gh},80%,58%))`,
                        boxShadow: `0 0 5px hsl(${gh},70%,48%)`,
                      }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Right: chat ────────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col min-h-0">
          {/* Header */}
          <div className="px-5 py-3.5 border-b flex items-center gap-3 flex-wrap"
            style={{ borderColor: `hsl(${hue},30%,14%)` }}>
            <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: `hsl(${hue},80%,55%)` }} />
            <span className="text-sm font-semibold text-white/75">Training Session</span>

            {/* Mana cost preview */}
            {input.length > 0 && (
              <span className="ml-auto text-xs px-2 py-0.5 rounded-full"
                style={{
                  background: canAfford ? 'rgba(96,165,250,0.12)' : 'rgba(248,113,113,0.12)',
                  color: canAfford ? '#60a5fa' : '#f87171',
                  border: `1px solid ${canAfford ? 'rgba(96,165,250,0.25)' : 'rgba(248,113,113,0.25)'}`,
                }}>
                💧 {manaCostPreview} mana
              </span>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 chat-scroll" style={{ minHeight: 0 }}>
            {historyLoading && (
              <div className="flex justify-center py-8">
                <div className="w-6 h-6 rounded-full border-2 border-white/10 border-t-white/40 animate-spin" />
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} gap-3`}>
                {msg.role === 'pet' && (
                  <div className="w-8 h-8 flex-shrink-0 rounded-full overflow-hidden mt-1"
                    style={{ background: `hsl(${hue},40%,18%)` }}>
                    <ProceduralBaby genes={pet.genes} svgSeed={pet.svg_seed} size={32} />
                  </div>
                )}
                <div className="max-w-[78%] space-y-2">
                  <div className="px-4 py-2.5 rounded-2xl text-sm leading-relaxed"
                    style={msg.role === 'user'
                      ? { background: `hsl(${hue},40%,17%)`, color: 'white', borderRadius: '18px 18px 4px 18px' }
                      : { background: 'rgba(255,255,255,0.055)', color: 'rgba(255,255,255,0.9)', borderRadius: '18px 18px 18px 4px', border: '1px solid rgba(255,255,255,0.07)' }
                    }>
                    {msg.text}
                  </div>

                  {msg.awaitingFeedback && (
                    <div className="flex gap-2 ml-1">
                      <button onClick={() => handleFeedback(i, 'good')}
                        className="text-xs px-3 py-1 rounded-full font-semibold transition-all hover:scale-105"
                        style={{ background: 'rgba(134,239,172,0.12)', color: '#86efac', border: '1px solid rgba(134,239,172,0.28)' }}>
                        ✓ Good reply!
                      </button>
                      <button onClick={() => handleFeedback(i, 'again')}
                        className="text-xs px-3 py-1 rounded-full transition-all hover:scale-105"
                        style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.35)', border: '1px solid rgba(255,255,255,0.09)' }}>
                        ↻ Try again
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 flex-shrink-0 rounded-full overflow-hidden"
                  style={{ background: `hsl(${hue},40%,18%)` }}>
                  <ProceduralBaby genes={pet.genes} svgSeed={pet.svg_seed} size={32} />
                </div>
                <div className="px-4 py-3 rounded-2xl flex gap-1.5"
                  style={{ background: 'rgba(255,255,255,0.055)', borderRadius: '18px 18px 18px 4px' }}>
                  <div className="typing-dot w-2 h-2 rounded-full" style={{ background: `hsl(${hue},60%,55%)` }} />
                  <div className="typing-dot w-2 h-2 rounded-full" style={{ background: `hsl(${hue},60%,55%)` }} />
                  <div className="typing-dot w-2 h-2 rounded-full" style={{ background: `hsl(${hue},60%,55%)` }} />
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input */}
          <div className="p-4 border-t" style={{ borderColor: `hsl(${hue},30%,14%)` }}>
            <div className="flex gap-3 rounded-2xl p-1"
              style={{ background: 'rgba(255,255,255,0.035)', border: `1px solid ${canAfford || input.length === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(248,113,113,0.3)'}` }}>
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={`Talk to ${pet.name}...`}
                disabled={loading}
                maxLength={charLimit}
                rows={1}
                className="flex-1 bg-transparent text-white placeholder-white/25 text-sm resize-none outline-none px-3 py-2.5 leading-relaxed"
                style={{ maxHeight: '120px' }}
              />
              <button onClick={handleSend}
                disabled={loading || !input.trim() || !canAfford}
                className="w-10 h-10 rounded-xl m-0.5 flex items-center justify-center flex-shrink-0 transition-all hover:scale-105 disabled:opacity-25 disabled:cursor-not-allowed"
                style={{ background: `hsl(${hue},60%,38%)` }}>
                <span className="text-white text-lg leading-none">↑</span>
              </button>
            </div>

            {/* Character counter + mana cost hint */}
            <div className="flex justify-between mt-1.5 px-1">
              <span className="text-[10px]" style={{ color: charPct > 85 ? '#f87171' : 'rgba(255,255,255,0.2)' }}>
                {charCount} / {charLimit} chars
              </span>
              {!canAfford && input.length > 0 && (
                <span className="text-[10px] text-red-400">Not enough mana ({currentMana}/{manaCostPreview})</span>
              )}
              {canAfford && input.length > 0 && (
                <span className="text-[10px] text-white/20">Enter to send · Shift+Enter newline</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function getGreeting(pet: Pet): string {
  const { genes, name, day } = pet;
  if (day === 0) {
    if (genes.Curiosity > 55)  return `*crack* ...Whoa!! You!! What you?? *blink blink*`;
    if (genes.Aggression > 55) return `*BURST* I here!! I ${name}!! You see me?? *puffs up*`;
    if (genes.Empathy > 55)    return `*peeks out* ...Hi!! Warm here!! You warm too??`;
    if (genes.Visual > 55)     return `*hatches* BRIGHT!! So bright!! Many colors!! Ahh!!`;
    if (genes.Logic > 55)      return `*emerges slowly* Hmm. You. Me. This... shell?? *taps*`;
    return `*hatches* Ooh!! Hello!! I ${name}!! Hehe!!`;
  }
  if (genes.Curiosity > 55) return `You back!! I think SO many thing!! What we do??`;
  if (genes.Aggression > 55) return `Day ${day}!! I bigger now!! You see?? *stomps*`;
  return `Hehe!! You here!! Day ${day}!! *wiggles*`;
}
