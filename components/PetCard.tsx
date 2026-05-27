'use client';

import ProceduralBaby from './ProceduralBaby';
import type { Pet } from '@/lib/db';
import { GENE_NAMES, GENE_HUES, computeDominantHue, calculateMana } from '@/lib/genes';

interface PetCardProps {
  pet: Pet;
  onClick: () => void;
}

export default function PetCard({ pet, onClick }: PetCardProps) {
  const hue    = computeDominantHue(pet.genes);
  const maxMana = calculateMana(pet.genes, pet.day);
  const curMana = pet.mana_current ?? maxMana;
  const manaPct = Math.round((curMana / maxMana) * 100);

  // Progress toward max (550)
  const progressPct = Math.round(((pet.total_points - 380) / (550 - 380)) * 100);

  return (
    <button
      onClick={onClick}
      className="relative group text-left w-full rounded-2xl overflow-hidden transition-all duration-300 hover:scale-[1.03] hover:shadow-2xl focus:outline-none focus:ring-2 focus:ring-white/20"
      style={{
        background: `linear-gradient(135deg, hsl(${hue},30%,10%) 0%, hsl(${hue},40%,6%) 100%)`,
        border: `1px solid hsl(${hue},50%,25%)`,
        boxShadow: `0 0 30px hsl(${hue},60%,20%)`,
      }}
    >
      {/* Glow overlay on hover */}
      <div
        className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
        style={{ background: `radial-gradient(circle at 50% 40%, hsl(${hue},70%,30%) 0%, transparent 70%)`, opacity: 0.12 }}
      />

      <div className="p-4">
        {/* Pet name + day */}
        <div className="flex items-start justify-between mb-2">
          <div>
            <h3 className="font-bold text-white text-lg leading-tight">{pet.name}</h3>
            <p className="text-xs mt-0.5" style={{ color: `hsl(${hue},70%,65%)` }}>
              Day {pet.day} · {pet.total_points} pts
            </p>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
            style={{
              background: curMana > 20 ? 'rgba(96,165,250,0.12)' : 'rgba(248,113,113,0.12)',
              color: curMana > 20 ? '#60a5fa' : '#f87171',
              border: `1px solid ${curMana > 20 ? 'rgba(96,165,250,0.25)' : 'rgba(248,113,113,0.25)'}`,
            }}>
            💧 {curMana}/{maxMana}
          </span>
        </div>

        {/* SVG Creature */}
        <div className="flex justify-center py-2">
          <ProceduralBaby
            genes={pet.genes}
            svgSeed={pet.svg_seed}
            size={140}
            animate
          />
        </div>

        {/* Evolution progress bar */}
        <div className="mt-3">
          <div className="flex justify-between text-[10px] mb-1 opacity-60">
            <span>Evolution</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: `hsl(${hue},30%,15%)` }}>
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${progressPct}%`,
                background: `linear-gradient(90deg, hsl(${hue},70%,45%), hsl(${(hue + 30) % 360},80%,55%))`,
                boxShadow: `0 0 8px hsl(${hue},80%,50%)`,
              }}
            />
          </div>
        </div>

        {/* Top 3 genes */}
        <div className="mt-3 space-y-1">
          {GENE_NAMES
            .slice()
            .sort((a, b) => pet.genes[b] - pet.genes[a])
            .slice(0, 3)
            .map(gene => {
              const geneHue = GENE_HUES[gene];
              const pct = Math.round((pet.genes[gene] / 100) * 100);
              return (
                <div key={gene} className="flex items-center gap-2">
                  <span className="text-[10px] w-16 opacity-70">{gene}</span>
                  <div className="flex-1 h-1 rounded-full overflow-hidden" style={{ background: `hsl(${geneHue},30%,15%)` }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        background: `hsl(${geneHue},70%,50%)`,
                      }}
                    />
                  </div>
                  <span className="text-[10px] w-7 text-right opacity-60">{pet.genes[gene]}</span>
                </div>
              );
            })}
        </div>

        {/* Mana bar */}
        <div className="mt-3">
          <div className="flex justify-between text-[10px] mb-1 opacity-50">
            <span>💧 Mana</span>
            <span>{manaPct}%</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(0,0,0,0.4)' }}>
            <div className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${manaPct}%`,
                background: manaPct > 40
                  ? 'linear-gradient(90deg, #3b82f6, #60a5fa)'
                  : 'linear-gradient(90deg, #ef4444, #f87171)',
                boxShadow: manaPct > 40 ? '0 0 6px #60a5fa80' : '0 0 6px #f8717180',
              }} />
          </div>
        </div>

        {/* Brain capacity */}
        <p className="mt-2 text-[10px] opacity-30 text-center">
          🧠 {pet.brain_capacity} char brain
        </p>
      </div>

      {/* Click prompt */}
      <div
        className="absolute bottom-0 inset-x-0 h-10 flex items-center justify-center text-xs font-medium opacity-0 group-hover:opacity-100 transition-opacity"
        style={{
          background: `linear-gradient(to top, hsl(${hue},40%,8%), transparent)`,
          color: `hsl(${hue},70%,65%)`,
        }}
      >
        Click to train →
      </div>
    </button>
  );
}
