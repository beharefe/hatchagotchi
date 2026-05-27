'use client';

import type { Genes } from '@/lib/genes';
import { GENE_HUES, GENE_NAMES } from '@/lib/genes';

interface ProceduralBabyProps {
  genes: Genes;
  svgSeed: number;
  size?: number;
  animate?: boolean;
}

// Simple seeded LCG for deterministic randomness
function makeRng(seed: number) {
  let s = seed & 0xffffffff;
  return () => {
    s = ((s * 1664525 + 1013904223) & 0xffffffff) >>> 0;
    return s / 0xffffffff;
  };
}

// Compute dominant hue from gene mix (circular-aware weighted average via sin/cos)
function computeHue(genes: Genes): number {
  let sinSum = 0;
  let cosSum = 0;
  let totalWeight = 0;

  for (const gene of GENE_NAMES) {
    const weight = genes[gene];
    const rad = (GENE_HUES[gene] * Math.PI) / 180;
    sinSum += weight * Math.sin(rad);
    cosSum += weight * Math.cos(rad);
    totalWeight += weight;
  }

  const avgRad = Math.atan2(sinSum / totalWeight, cosSum / totalWeight);
  const hue = ((avgRad * 180) / Math.PI + 360) % 360;
  return Math.round(hue);
}

// Horn positions across the top arc of the head circle
function getHornPositions(
  count: number, cx: number, cy: number, r: number
): Array<{ x: number; y: number }> {
  if (count === 1) return [{ x: cx, y: cy - r }];

  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    // Spread from -0.82π to -0.18π (top arc of circle in SVG y-down coords)
    const angle = Math.PI * (-0.82 + t * 0.64);
    return {
      x: +(cx + r * Math.cos(angle)).toFixed(2),
      y: +(cy + r * Math.sin(angle)).toFixed(2),
    };
  });
}

// A single horn pointing outward from the circle center
function Horn({
  pos, cx, cy, height, width, fill, stroke,
}: {
  pos: { x: number; y: number };
  cx: number; cy: number;
  height: number; width: number;
  fill: string; stroke: string;
}) {
  const dx = pos.x - cx;
  const dy = pos.y - cy;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = dx / len;
  const ny = dy / len;
  const px = -ny;
  const py = nx;

  const tip  = { x: pos.x + nx * height, y: pos.y + ny * height };
  const bl   = { x: pos.x + px * width,  y: pos.y + py * width  };
  const br   = { x: pos.x - px * width,  y: pos.y - py * width  };

  return (
    <polygon
      points={`${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${bl.x.toFixed(1)},${bl.y.toFixed(1)} ${br.x.toFixed(1)},${br.y.toFixed(1)}`}
      fill={fill}
      stroke={stroke}
      strokeWidth="1"
      strokeLinejoin="round"
    />
  );
}

// Eye (white + iris + pupil + shine)
function Eye({
  cx, cy, size, irisColor, curious,
}: {
  cx: number; cy: number; size: number; irisColor: string; curious: boolean;
}) {
  return (
    <g>
      {/* Whites */}
      <ellipse cx={cx} cy={cy} rx={size} ry={size * (curious ? 1.15 : 1)} fill="white" />
      {/* Iris */}
      <circle cx={cx} cy={cy + size * 0.1} r={size * 0.65} fill={irisColor} />
      {/* Pupil */}
      <circle cx={cx} cy={cy + size * 0.1} r={size * 0.35} fill="#1a0a2e" />
      {/* Shine */}
      <circle cx={cx - size * 0.22} cy={cy - size * 0.2} r={size * 0.18} fill="white" opacity="0.9" />
    </g>
  );
}

export default function ProceduralBaby({
  genes, svgSeed, size = 200, animate = false,
}: ProceduralBabyProps) {
  const rng = makeRng(svgSeed);

  // ── Derived visual parameters ──────────────────────────────────────────────
  const hue = computeHue(genes);
  const sat = 55 + (genes.Creativity / 65) * 18;       // 55–73 %
  const lit = 68 + rng() * 8;                           // 68–76 %
  const litDark = lit - 18;
  const litLight = Math.min(lit + 12, 90);
  const accentHue = (hue + 35 + rng() * 20) % 360;

  const mainColor   = `hsl(${hue}, ${sat}%, ${lit}%)`;
  const darkColor   = `hsl(${hue}, ${sat + 5}%, ${litDark}%)`;
  const lightColor  = `hsl(${hue}, ${sat - 10}%, ${litLight}%)`;
  const accentColor = `hsl(${accentHue}, ${sat + 10}%, ${litDark + 8}%)`;
  const eyeColor    = `hsl(${hue}, ${sat + 20}%, ${litDark - 5}%)`;

  // Physical params (all stable for a given seed + genes)
  const hornCount  = Math.min(4, 1 + Math.floor((genes.Aggression + genes.Logic) / 62));
  const hornHeight = 16 + (genes.Aggression / 65) * 18 + rng() * 6;
  const hornWidth  = 5  + (genes.Aggression / 65) * 4;
  const bodyW      = 44 + (genes.Memory   + genes.Logic)   * 0.12;
  const bodyH      = 50 + (genes.Empathy  + genes.Loyalty) * 0.10;
  const eyeSize    = 9  + (genes.Curiosity + genes.Empathy) * 0.035;
  const hasBelly   = genes.Empathy   > 35;
  const hasSpots   = genes.Creativity > 48;
  const hasBlushed = genes.Empathy   > 42;
  const tailCurly  = genes.Creativity > genes.Aggression;
  const legCount   = genes.Logic > 50 ? 4 : 2;

  // Layout centers
  const CX        = 100;
  const HEAD_CY   = 72;
  const HEAD_R    = 32;
  const BODY_CY   = 140;
  const uniqueId  = `pet-${svgSeed}`;

  // Horn positions
  const hornPositions = getHornPositions(hornCount, CX, HEAD_CY, HEAD_R);

  // Spots on body
  const spots = hasSpots
    ? Array.from({ length: 4 + Math.floor(rng() * 3) }, () => ({
        x: CX + (rng() - 0.5) * bodyW * 1.5,
        y: BODY_CY + (rng() - 0.5) * bodyH * 1.2,
        r: 2.5 + rng() * 4,
      }))
    : [];

  // Tail path
  const tailX = CX + bodyW;
  const tailY = BODY_CY;
  const tailPath = tailCurly
    ? `M ${tailX} ${tailY} C ${tailX + 28} ${tailY - 22}, ${tailX + 38} ${tailY + 18}, ${tailX + 18} ${tailY + 28}`
    : `M ${tailX} ${tailY} L ${tailX + 20} ${tailY - 12} L ${tailX + 32} ${tailY - 8}`;

  // Leg x positions
  const legXs = legCount === 4
    ? [CX - 28, CX - 10, CX + 10, CX + 28]
    : [CX - 18, CX + 18];

  return (
    <svg
      viewBox="0 0 200 215"
      width={size}
      height={size}
      xmlns="http://www.w3.org/2000/svg"
      className={animate ? 'animate-[float_3s_ease-in-out_infinite]' : ''}
    >
      <defs>
        <radialGradient id={`body-${uniqueId}`} cx="45%" cy="40%" r="60%">
          <stop offset="0%"   stopColor={lightColor} />
          <stop offset="100%" stopColor={mainColor}  />
        </radialGradient>
        <radialGradient id={`head-${uniqueId}`} cx="40%" cy="35%" r="60%">
          <stop offset="0%"   stopColor={lightColor} />
          <stop offset="100%" stopColor={mainColor}  />
        </radialGradient>
        <filter id={`shadow-${uniqueId}`} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor={darkColor} floodOpacity="0.35" />
        </filter>
        <filter id={`glow-${uniqueId}`}>
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>

      {/* ── Tail (behind body) ───────────────────────────────────────── */}
      <path
        d={tailPath}
        fill="none"
        stroke={accentColor}
        strokeWidth={tailCurly ? 7 : 5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Tail tip */}
      {tailCurly
        ? <ellipse cx={tailX + 18} cy={tailY + 28} rx="6" ry="8" fill={accentColor} />
        : <polygon points={`${tailX + 32},${tailY - 8} ${tailX + 40},${tailY - 18} ${tailX + 44},${tailY - 5}`} fill={accentColor} />
      }

      {/* ── Body ─────────────────────────────────────────────────────── */}
      <ellipse
        cx={CX} cy={BODY_CY}
        rx={bodyW} ry={bodyH}
        fill={`url(#body-${uniqueId})`}
        stroke={darkColor} strokeWidth="1.5"
        filter={`url(#shadow-${uniqueId})`}
      />

      {/* Belly */}
      {hasBelly && (
        <ellipse
          cx={CX} cy={BODY_CY + 6}
          rx={bodyW * 0.52} ry={bodyH * 0.48}
          fill={lightColor} opacity="0.45"
        />
      )}

      {/* Spots */}
      {spots.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={darkColor} opacity="0.18" />
      ))}

      {/* ── Arms ─────────────────────────────────────────────────────── */}
      <ellipse
        cx={CX - bodyW - 2} cy={BODY_CY - 14}
        rx={10} ry={16}
        fill={mainColor} stroke={darkColor} strokeWidth="1"
        transform={`rotate(-18, ${CX - bodyW - 2}, ${BODY_CY - 14})`}
      />
      <ellipse
        cx={CX + bodyW + 2} cy={BODY_CY - 14}
        rx={10} ry={16}
        fill={mainColor} stroke={darkColor} strokeWidth="1"
        transform={`rotate(18, ${CX + bodyW + 2}, ${BODY_CY - 14})`}
      />

      {/* ── Legs ─────────────────────────────────────────────────────── */}
      {legXs.map((lx, i) => (
        <ellipse
          key={i}
          cx={lx} cy={BODY_CY + bodyH + 3}
          rx={11} ry={9}
          fill={mainColor} stroke={darkColor} strokeWidth="1"
        />
      ))}

      {/* ── Horns (drawn before head so they appear "on" head) ───────── */}
      {hornPositions.map((pos, i) => (
        <Horn
          key={i}
          pos={pos}
          cx={CX} cy={HEAD_CY}
          height={hornHeight}
          width={hornWidth}
          fill={accentColor}
          stroke={darkColor}
        />
      ))}

      {/* ── Head ─────────────────────────────────────────────────────── */}
      <circle
        cx={CX} cy={HEAD_CY} r={HEAD_R}
        fill={`url(#head-${uniqueId})`}
        stroke={darkColor} strokeWidth="1.5"
        filter={`url(#shadow-${uniqueId})`}
      />

      {/* ── Eyes ─────────────────────────────────────────────────────── */}
      <Eye
        cx={CX - 12} cy={HEAD_CY - 2}
        size={eyeSize}
        irisColor={eyeColor}
        curious={genes.Curiosity > 50}
      />
      <Eye
        cx={CX + 12} cy={HEAD_CY - 2}
        size={eyeSize}
        irisColor={eyeColor}
        curious={genes.Curiosity > 50}
      />

      {/* ── Mouth ────────────────────────────────────────────────────── */}
      {genes.Empathy > 45
        ? /* Happy arc */
          <path
            d={`M ${CX - 8} ${HEAD_CY + 13} Q ${CX} ${HEAD_CY + 20} ${CX + 8} ${HEAD_CY + 13}`}
            fill="none" stroke={darkColor} strokeWidth="1.8" strokeLinecap="round"
          />
        : genes.Aggression > 55
        ? /* Smirk */
          <path
            d={`M ${CX - 7} ${HEAD_CY + 14} Q ${CX + 2} ${HEAD_CY + 17} ${CX + 9} ${HEAD_CY + 12}`}
            fill="none" stroke={darkColor} strokeWidth="1.8" strokeLinecap="round"
          />
        : /* Neutral */
          <line
            x1={CX - 6} y1={HEAD_CY + 15}
            x2={CX + 6} y2={HEAD_CY + 15}
            stroke={darkColor} strokeWidth="1.8" strokeLinecap="round"
          />
      }

      {/* Nose */}
      <ellipse cx={CX} cy={HEAD_CY + 8} rx="4" ry="3" fill={darkColor} opacity="0.25" />

      {/* ── Cheek blushes ────────────────────────────────────────────── */}
      {hasBlushed && (
        <>
          <ellipse cx={CX - 22} cy={HEAD_CY + 8} rx="8" ry="5" fill="#ff9eb5" opacity="0.35" />
          <ellipse cx={CX + 22} cy={HEAD_CY + 8} rx="8" ry="5" fill="#ff9eb5" opacity="0.35" />
        </>
      )}

      {/* ── Ground shadow ────────────────────────────────────────────── */}
      <ellipse
        cx={CX} cy={208}
        rx={bodyW * 0.7} ry={5}
        fill="black" opacity="0.12"
      />
    </svg>
  );
}
