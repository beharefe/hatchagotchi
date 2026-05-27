'use client';

import { useState, useEffect, useCallback } from 'react';
import type { Pet } from '@/lib/db';
import PetCard from '@/components/PetCard';
import TrainingChat from '@/components/TrainingChat';

const MAX_PETS = 3;

// Animated egg SVG for the hatch button
function EggSVG({ hatching }: { hatching: boolean }) {
  return (
    <svg width="60" height="72" viewBox="0 0 60 72" className={hatching ? 'egg-crack' : ''}>
      <defs>
        <radialGradient id="egg-grad" cx="40%" cy="35%" r="60%">
          <stop offset="0%" stopColor="#fff9e6" />
          <stop offset="100%" stopColor="#f4d03f" />
        </radialGradient>
      </defs>
      <ellipse cx="30" cy="38" rx="26" ry="32" fill="url(#egg-grad)" stroke="#e8c84a" strokeWidth="1.5" />
      {hatching && (
        <>
          <path d="M 20 28 L 28 35 L 22 44" fill="none" stroke="#c0392b" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M 35 22 L 30 32" fill="none" stroke="#c0392b" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      <ellipse cx="38" cy="28" rx="5" ry="3" fill="white" opacity="0.4" transform="rotate(-20, 38, 28)" />
    </svg>
  );
}

// Placeholder "slot" for empty pet spaces
function EmptySlot({ index }: { index: number }) {
  return (
    <div
      className="rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 min-h-[320px]"
      style={{ borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.02)' }}
    >
      <div className="text-4xl opacity-20">🥚</div>
      <p className="text-xs text-white/20">Empty slot {index + 1}</p>
    </div>
  );
}

export default function Home() {
  const [pets, setPets]               = useState<Pet[]>([]);
  const [loading, setLoading]         = useState(true);
  const [hatching, setHatching]       = useState(false);
  const [hatchName, setHatchName]     = useState('');
  const [showNameInput, setShowNameInput] = useState(false);
  const [selectedPet, setSelectedPet] = useState<Pet | null>(null);
  const [error, setError]             = useState<string | null>(null);

  // Fetch pets on load
  const fetchPets = useCallback(async () => {
    try {
      const res = await fetch('/api/pets');
      if (res.ok) {
        const data: Pet[] = await res.json();
        setPets(data);
      } else {
        const data = await res.json();
        setError(data.error || 'Failed to load pets');
      }
    } catch {
      setError('Cannot reach API — is the app running?');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPets();
  }, [fetchPets]);

  async function hatchPet() {
    if (pets.length >= MAX_PETS) return;
    setHatching(true);
    setError(null);

    try {
      const res = await fetch('/api/pets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: hatchName.trim() || undefined }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Failed to hatch');
      } else {
        setPets(prev => [...prev, data as Pet]);
        setHatchName('');
        setShowNameInput(false);
        // Auto-open the training chat for the new pet
        setTimeout(() => setSelectedPet(data as Pet), 400);
      }
    } catch {
      setError('Hatch failed — check your Supabase connection');
    }

    setHatching(false);
  }

  function handlePetUpdate(updated: Pet) {
    setPets(prev => prev.map(p => (p.id === updated.id ? updated : p)));
    if (selectedPet?.id === updated.id) setSelectedPet(updated);
  }

  const emptySlots = Math.max(0, MAX_PETS - pets.length);

  return (
    <main className="min-h-screen">
      {/* ── Header ────────────────────────────────────────────────────── */}
      <header className="relative border-b" style={{ borderColor: 'rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.3)' }}>
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              🥚 <span style={{ background: 'linear-gradient(90deg, #f4d03f, #e67e22, #e74c3c)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Hatchagotchi</span>
            </h1>
            <p className="text-xs text-white/30 mt-0.5">Gene-driven AI pet evolution · Day 1 MVP</p>
          </div>

          {/* Hatch button */}
          {pets.length < MAX_PETS && (
            <div className="flex flex-col items-end gap-2">
              {showNameInput && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={hatchName}
                    onChange={e => setHatchName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && hatchPet()}
                    placeholder="Name your pet..."
                    maxLength={24}
                    className="px-3 py-1.5 text-sm rounded-xl bg-white/08 border border-white/15 text-white placeholder-white/30 outline-none focus:border-yellow-500/50"
                    style={{ background: 'rgba(255,255,255,0.05)' }}
                    autoFocus
                  />
                  <button
                    onClick={() => setShowNameInput(false)}
                    className="text-white/30 hover:text-white/60 text-sm px-2"
                  >
                    ✕
                  </button>
                </div>
              )}
              <button
                onClick={() => (showNameInput ? hatchPet() : setShowNameInput(true))}
                disabled={hatching}
                className="flex items-center gap-2 px-5 py-2.5 rounded-2xl font-semibold text-sm transition-all hover:scale-105 disabled:opacity-50"
                style={{
                  background: 'linear-gradient(135deg, #f4d03f, #e67e22)',
                  color: '#1a0a00',
                  boxShadow: '0 0 20px rgba(244,208,63,0.4)',
                }}
              >
                <EggSVG hatching={hatching} />
                {hatching ? 'Hatching...' : showNameInput ? 'Hatch!' : 'Hatch New Egg'}
              </button>
            </div>
          )}

          {pets.length >= MAX_PETS && (
            <div className="text-xs text-white/30 px-3 py-1.5 rounded-xl" style={{ background: 'rgba(255,255,255,0.04)' }}>
              🥚 Max {MAX_PETS} pets
            </div>
          )}
        </div>
      </header>

      {/* ── Main content ───────────────────────────────────────────────── */}
      <div className="max-w-5xl mx-auto px-6 py-10">
        {/* Error banner */}
        {error && (
          <div className="mb-6 px-4 py-3 rounded-xl text-sm text-red-300" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)' }}>
            ⚠️ {error}
            <button onClick={() => setError(null)} className="ml-3 text-red-300/60 hover:text-red-300">✕</button>
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <div className="w-12 h-12 rounded-full border-2 border-yellow-400/30 border-t-yellow-400 animate-spin" />
            <p className="text-white/30 text-sm">Loading your pets...</p>
          </div>
        )}

        {/* Empty state — no pets yet */}
        {!loading && pets.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 gap-6">
            <div className="text-8xl animate-[float_3s_ease-in-out_infinite]">🥚</div>
            <div className="text-center">
              <h2 className="text-2xl font-bold text-white mb-2">No pets yet!</h2>
              <p className="text-white/40 text-sm">Hatch your first egg to get started.</p>
              <p className="text-white/25 text-xs mt-1">Each pet gets unique genes and a procedurally generated body.</p>
            </div>
            <button
              onClick={() => setShowNameInput(true)}
              className="px-8 py-3 rounded-2xl font-bold text-base transition-all hover:scale-105"
              style={{
                background: 'linear-gradient(135deg, #f4d03f, #e67e22)',
                color: '#1a0a00',
                boxShadow: '0 0 30px rgba(244,208,63,0.5)',
              }}
            >
              🥚 Hatch Your First Pet
            </button>
          </div>
        )}

        {/* Pet grid */}
        {!loading && pets.length > 0 && (
          <>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold text-white/70">
                Your Pets <span className="text-white/30">({pets.length}/{MAX_PETS})</span>
              </h2>
              <p className="text-xs text-white/30">Click a pet to train it</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {pets.map(pet => (
                <PetCard
                  key={pet.id}
                  pet={pet}
                  onClick={() => setSelectedPet(pet)}
                />
              ))}
              {Array.from({ length: emptySlots }, (_, i) => (
                <EmptySlot key={`empty-${i}`} index={pets.length + i} />
              ))}
            </div>

            {/* How-it-works explainer */}
            <div
              className="mt-10 rounded-2xl p-5"
              style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.06)' }}
            >
              <h3 className="text-sm font-semibold text-white/60 mb-3">How training works</h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs text-white/40">
                <div className="flex flex-col gap-1">
                  <span className="text-lg">💬</span>
                  <strong className="text-white/60">1. Talk</strong>
                  <span>Type a message to your pet. Its reply reflects its current genes.</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-lg">👍</span>
                  <strong className="text-white/60">2. Feedback</strong>
                  <span>Rate the reply Good or Try Again. Good feedback grows genes.</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-lg">🧬</span>
                  <strong className="text-white/60">3. Genes grow</strong>
                  <span>+8–14 points distributed based on your message content.</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-lg">🧠</span>
                  <strong className="text-white/60">4. Brain expands</strong>
                  <span>More genes = more brain capacity = richer personality.</span>
                </div>
              </div>
              <p className="mt-3 text-[10px] text-white/20">Max 2 training sessions per real day per pet · Max 550 total gene points</p>
            </div>
          </>
        )}
      </div>

      {/* ── Training modal ────────────────────────────────────────────── */}
      {selectedPet && (
        <TrainingChat
          pet={selectedPet}
          onClose={() => setSelectedPet(null)}
          onPetUpdate={handlePetUpdate}
        />
      )}
    </main>
  );
}
