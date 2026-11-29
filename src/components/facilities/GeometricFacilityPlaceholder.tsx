'use client';

// Clean architectural SVG floorplan/building visual in teal-slate palette.
// Never uses fabricated campus photos or raw hex literals in JSX.
// PRD Ref: P01, P02, P03; Design Ref: §2.1, §4.1, §8.2

import * as React from 'react';
import type { FacilityType } from '@/types/domain';

export interface GeometricFacilityPlaceholderProps {
  name: string;
  facilityType: FacilityType;
  buildingCode?: string;
  className?: string;
}

function hashSeed(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

type PlanVariant = 'auditorium' | 'hall' | 'seminar' | 'studio';

function resolveVariant(name: string, facilityType: FacilityType): PlanVariant {
  const lower = name.toLowerCase();
  if (lower.includes('auditorium') || lower.includes('teater')) {
    return 'auditorium';
  }
  if (lower.includes('aula') || lower.includes('serba') || lower.includes('hall')) {
    return 'hall';
  }
  if (lower.includes('lab') || lower.includes('studio') || lower.includes('komputer')) {
    return 'studio';
  }
  const idx = hashSeed(`${facilityType}:${name}`) % 4;
  return (['hall', 'seminar', 'auditorium', 'studio'] as const)[idx]!;
}

/**
 * Generates an inline-safe SVG data URI for use inside DocumentViewerModal (M01)
 * when a room does not have an uploaded photographic asset. Uses rgb() strings
 * so standalone <img> rendering works without relying on page CSS custom properties.
 */
export function buildFacilitySchematicDataUri(
  name: string,
  facilityType: FacilityType,
  buildingCode?: string,
): string {
  const isPublic = facilityType === 'PUBLIC';
  const accent = isPublic ? 'rgb(15,118,110)' : 'rgb(29,78,216)';
  const accentSoft = isPublic ? 'rgb(204,251,241)' : 'rgb(219,234,254)';
  const bg = isPublic ? 'rgb(240,253,250)' : 'rgb(239,246,255)';
  const line = 'rgb(148,163,184)';
  const ink = 'rgb(15,23,42)';
  const safeCode = (buildingCode || (isPublic ? 'UMUM' : 'FAK')).replace(
    /[<>&"']/g,
    '',
  );
  const safeName = name.slice(0, 48).replace(/[<>&"']/g, '');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" role="img" aria-label="Denah skematis ${safeName}">
  <rect width="800" height="480" fill="${bg}" />
  <g stroke="${line}" stroke-opacity="0.28" stroke-width="1">
    <path d="M0 80H800M0 160H800M0 240H800M0 320H800M0 400H800" />
    <path d="M100 0V480M200 0V480M300 0V480M400 0V480M500 0V480M600 0V480M700 0V480" />
  </g>
  <rect x="96" y="72" width="608" height="316" rx="14" fill="rgb(255,255,255)" stroke="${accent}" stroke-width="2.5" />
  <rect x="132" y="108" width="536" height="56" rx="8" fill="${accentSoft}" stroke="${accent}" stroke-width="1.5" />
  <rect x="148" y="196" width="152" height="148" rx="8" fill="${bg}" stroke="${line}" stroke-width="1.5" />
  <rect x="324" y="196" width="152" height="148" rx="8" fill="${bg}" stroke="${line}" stroke-width="1.5" />
  <rect x="500" y="196" width="152" height="148" rx="8" fill="${bg}" stroke="${line}" stroke-width="1.5" />
  <path d="M356 388 A44 44 0 0 1 444 388" fill="none" stroke="${accent}" stroke-width="2" stroke-dasharray="6 4" />
  <rect x="116" y="34" width="108" height="28" rx="14" fill="${accent}" />
  <text x="170" y="53" text-anchor="middle" fill="rgb(255,255,255)" font-family="system-ui,sans-serif" font-size="13" font-weight="700">${safeCode}</text>
  <text x="400" y="438" text-anchor="middle" fill="${ink}" font-family="system-ui,sans-serif" font-size="18" font-weight="700">${safeName}</text>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function GeometricFacilityPlaceholder({
  name,
  facilityType,
  buildingCode,
  className = '',
}: GeometricFacilityPlaceholderProps) {
  const variant = resolveVariant(name, facilityType);
  const isPublic = facilityType === 'PUBLIC';
  const codeLabel = buildingCode?.trim() || (isPublic ? 'UMUM' : 'FAK');

  return (
    <div
      className={[
        'relative overflow-hidden select-none',
        isPublic ? 'bg-[var(--brand-50)]' : 'bg-[var(--blue-50)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <svg
        viewBox="0 0 400 225"
        role="img"
        aria-label={`Ilustrasi denah arsitektural ${name}`}
        className="block h-full w-full"
        preserveAspectRatio="xMidYMid slice"
      >
        {/* Architectural grid lines */}
        <g
          stroke={isPublic ? 'var(--brand-200)' : 'var(--blue-100)'}
          strokeWidth="1"
          opacity="0.7"
        >
          <path d="M0 45H400M0 90H400M0 135H400M0 180H400" />
          <path d="M50 0V225M100 0V225M150 0V225M200 0V225M250 0V225M300 0V225M350 0V225" />
        </g>

        {/* Outer floorplan perimeter */}
        <rect
          x="38"
          y="28"
          width="324"
          height="168"
          rx="10"
          fill="var(--white)"
          fillOpacity="0.92"
          stroke={isPublic ? 'var(--brand-700)' : 'var(--blue-700)'}
          strokeWidth="1.75"
        />

        {/* Entry door swing arc */}
        <path
          d="M178 196 A22 22 0 0 1 222 196"
          fill="none"
          stroke={isPublic ? 'var(--brand-600)' : 'var(--blue-500)'}
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {variant === 'auditorium' ? (
          <g>
            {/* Stage / podium */}
            <rect
              x="104"
              y="44"
              width="192"
              height="32"
              rx="6"
              fill={isPublic ? 'var(--brand-100)' : 'var(--blue-100)'}
              stroke={isPublic ? 'var(--brand-700)' : 'var(--blue-700)'}
              strokeWidth="1.25"
            />
            {/* Tiered seating arcs */}
            <path
              d="M78 104 Q200 84 322 104"
              fill="none"
              stroke="var(--slate-400)"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M70 130 Q200 108 330 130"
              fill="none"
              stroke="var(--slate-300)"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M64 156 Q200 132 336 156"
              fill="none"
              stroke="var(--slate-300)"
              strokeWidth="6"
              strokeLinecap="round"
            />
            {/* Center aisle */}
            <rect x="195" y="88" width="10" height="84" fill="var(--white)" />
          </g>
        ) : variant === 'hall' ? (
          <g>
            {/* Main stage header */}
            <rect
              x="60"
              y="44"
              width="280"
              height="28"
              rx="5"
              fill={isPublic ? 'var(--brand-100)' : 'var(--blue-100)'}
              stroke={isPublic ? 'var(--brand-700)' : 'var(--blue-700)'}
              strokeWidth="1.25"
            />
            {/* Modular seating blocks */}
            {[0, 1, 2].map((col) => (
              <g key={col}>
                <rect
                  x={64 + col * 96}
                  y="88"
                  width="80"
                  height="34"
                  rx="4"
                  fill="var(--slate-100)"
                  stroke="var(--slate-300)"
                  strokeWidth="1.25"
                />
                <rect
                  x={64 + col * 96}
                  y="134"
                  width="80"
                  height="34"
                  rx="4"
                  fill="var(--slate-100)"
                  stroke="var(--slate-300)"
                  strokeWidth="1.25"
                />
              </g>
            ))}
          </g>
        ) : variant === 'studio' ? (
          <g>
            {/* Front screen / board */}
            <rect
              x="120"
              y="42"
              width="160"
              height="10"
              rx="4"
              fill={isPublic ? 'var(--brand-700)' : 'var(--blue-700)'}
            />
            {/* Workstation clusters */}
            {[0, 1].map((row) =>
              [0, 1, 2].map((col) => (
                <g key={`${row}-${col}`}>
                  <rect
                    x={68 + col * 96}
                    y={72 + row * 56}
                    width="72"
                    height="36"
                    rx="5"
                    fill={isPublic ? 'var(--brand-50)' : 'var(--blue-50)'}
                    stroke={isPublic ? 'var(--brand-500)' : 'var(--blue-500)'}
                    strokeWidth="1.25"
                  />
                  <circle
                    cx={86 + col * 96}
                    cy={90 + row * 56}
                    r="4"
                    fill="var(--slate-400)"
                  />
                  <circle
                    cx={122 + col * 96}
                    cy={90 + row * 56}
                    r="4"
                    fill="var(--slate-400)"
                  />
                </g>
              )),
            )}
          </g>
        ) : (
          <g>
            {/* Conference / seminar central table */}
            <rect
              x="120"
              y="42"
              width="160"
              height="10"
              rx="4"
              fill={isPublic ? 'var(--brand-700)' : 'var(--blue-700)'}
            />
            <rect
              x="114"
              y="78"
              width="172"
              height="74"
              rx="12"
              fill={isPublic ? 'var(--brand-100)' : 'var(--blue-100)'}
              stroke={isPublic ? 'var(--brand-700)' : 'var(--blue-700)'}
              strokeWidth="1.5"
            />
            {[136, 178, 222, 264].map((cx) => (
              <React.Fragment key={cx}>
                <circle cx={cx} cy="66" r="6" fill="var(--slate-300)" />
                <circle cx={cx} cy="164" r="6" fill="var(--slate-300)" />
              </React.Fragment>
            ))}
            <circle cx="96" cy="115" r="6" fill="var(--slate-300)" />
            <circle cx="304" cy="115" r="6" fill="var(--slate-300)" />
          </g>
        )}

        {/* Dimension ticks */}
        <g stroke="var(--slate-400)" strokeWidth="1" opacity="0.85">
          <line x1="38" y1="18" x2="362" y2="18" />
          <line x1="38" y1="14" x2="38" y2="22" />
          <line x1="362" y1="14" x2="362" y2="22" />
        </g>

        {/* Building code tag */}
        <g transform="translate(52, 40)">
          <rect
            width="58"
            height="22"
            rx="11"
            fill={isPublic ? 'var(--brand-700)' : 'var(--blue-700)'}
          />
          <text
            x="29"
            y="14.5"
            textAnchor="middle"
            fill="var(--white)"
            fontSize="10"
            fontWeight="700"
            fontFamily="var(--font-mono)"
          >
            {codeLabel.slice(0, 6)}
          </text>
        </g>
      </svg>
    </div>
  );
}
