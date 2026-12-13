import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import brazil from "@svg-maps/brazil";

import { cn } from "@/lib/utils";

/** Centro aproximado de um caminho SVG: média dos pontos com coordenadas absolutas. */
function centroDoCaminho(d: string): [number, number] | null {
  const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (nums.length < 2) return null;
  // Os caminhos do pacote começam com "m x y" e seguem com deslocamentos relativos.
  let x = nums[0];
  let y = nums[1];
  let sx = x;
  let sy = y;
  let n = 1;
  for (let i = 2; i + 1 < nums.length; i += 2) {
    x += nums[i];
    y += nums[i + 1];
    sx += x;
    sy += y;
    n += 1;
  }
  return [sx / n, sy / n];
}

// Mapa coroplético dos estados (contornos: @svg-maps/brazil, CC BY 4.0).
// Cor = degrau da escala sequencial do tema; sem dado = cinza com hachura.

export const UF_REGIAO: Record<string, string> = {
  AC: "Norte",
  AP: "Norte",
  AM: "Norte",
  PA: "Norte",
  RO: "Norte",
  RR: "Norte",
  TO: "Norte",
  AL: "Nordeste",
  BA: "Nordeste",
  CE: "Nordeste",
  MA: "Nordeste",
  PB: "Nordeste",
  PE: "Nordeste",
  PI: "Nordeste",
  RN: "Nordeste",
  SE: "Nordeste",
  DF: "Centro-Oeste",
  GO: "Centro-Oeste",
  MT: "Centro-Oeste",
  MS: "Centro-Oeste",
  ES: "Sudeste",
  MG: "Sudeste",
  RJ: "Sudeste",
  SP: "Sudeste",
  PR: "Sul",
  RS: "Sul",
  SC: "Sul",
};

/** Nome do estado por sigla (dos contornos do mapa). */
export const UF_NOME: Record<string, string> = Object.fromEntries(
  brazil.locations.map((l) => [l.id.toUpperCase(), l.name]),
);

const STEPS = ["var(--seq-2)", "var(--seq-3)", "var(--seq-4)", "var(--seq-5)", "var(--seq-6)"];

export type MapDatum = {
  value: number;
  /** Linhas extras no tooltip, ex.: "12 municípios monitorados". */
  details?: string[];
};

export function BrazilMap({
  data,
  format = (v) => v.toLocaleString("pt-BR"),
  selected,
  onSelect,
  metricLabel,
  className,
}: {
  /** Valor por UF (sigla em maiúsculas). UFs ausentes aparecem como "sem dados". */
  data: Record<string, MapDatum | undefined>;
  format?: (value: number) => string;
  selected?: string | null;
  onSelect?: (uf: string | null) => void;
  metricLabel: string;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ uf: string; x: number; y: number } | null>(null);

  const { min, max, breaks } = useMemo(() => {
    const values = Object.values(data)
      .filter((d): d is MapDatum => !!d && Number.isFinite(d.value))
      .map((d) => d.value);
    const lo = values.length ? Math.min(...values) : 0;
    const hi = values.length ? Math.max(...values) : 0;
    const step = (hi - lo) / STEPS.length;
    return {
      min: lo,
      max: hi,
      breaks: STEPS.map((_, i) => lo + step * (i + 1)),
    };
  }, [data]);

  const colorFor = (value: number) => {
    if (max === min) return STEPS[2];
    const index = breaks.findIndex((b) => value <= b + 1e-9);
    return STEPS[index === -1 ? STEPS.length - 1 : index];
  };

  const placeTooltip = (uf: string, event: MouseEvent) => {
    const box = wrapRef.current?.getBoundingClientRect();
    if (!box) return;
    setHover({ uf, x: event.clientX - box.left, y: event.clientY - box.top });
  };

  const onKey = (uf: string, event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect?.(selected === uf ? null : uf);
    }
  };

  const hovered = hover ? brazil.locations.find((l) => l.id.toUpperCase() === hover.uf) : null;
  const hoveredDatum = hover ? data[hover.uf] : undefined;
  const boxWidth = wrapRef.current?.clientWidth ?? 0;

  return (
    <div ref={wrapRef} className={cn("relative w-full", className)}>
      <svg
        viewBox={brazil.viewBox}
        className="mx-auto block h-auto w-full max-w-[640px]"
        role="group"
        aria-label={`Mapa do Brasil por estado: ${metricLabel}`}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <pattern
            id="sem-dados"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="var(--muted)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-muted)" strokeWidth="1.2" />
          </pattern>
        </defs>
        {brazil.locations.map((loc) => {
          const uf = loc.id.toUpperCase();
          const datum = data[uf];
          const isSelected = selected === uf;
          const isHovered = hover?.uf === uf;
          const dimmed = !!selected && !isSelected;
          return (
            <path
              key={loc.id}
              d={loc.path}
              fill={datum ? colorFor(datum.value) : "url(#sem-dados)"}
              stroke={isSelected || isHovered ? "var(--foreground)" : "var(--card)"}
              strokeWidth={isSelected ? 2 : isHovered ? 1.5 : 0.8}
              strokeLinejoin="round"
              opacity={dimmed ? 0.45 : 1}
              tabIndex={0}
              role="button"
              aria-pressed={isSelected}
              aria-label={`${loc.name}: ${datum ? format(datum.value) : "sem dados"}`}
              className="cursor-pointer outline-none transition-opacity focus-visible:stroke-[var(--ring)] focus-visible:[stroke-width:2.5]"
              onMouseMove={(e) => placeTooltip(uf, e)}
              onClick={() => onSelect?.(isSelected ? null : uf)}
              onKeyDown={(e) => onKey(uf, e)}
              onFocus={() => setHover(null)}
            />
          );
        })}
        {/* O DF é minúsculo no mapa: um círculo por cima dá um alvo de toque de tamanho normal. */}
        {(() => {
          const df = brazil.locations.find((l) => l.id.toUpperCase() === "DF");
          const centro = df ? centroDoCaminho(df.path) : null;
          if (!df || !centro) return null;
          const datum = data.DF;
          const isSelected = selected === "DF";
          return (
            <circle
              cx={centro[0]}
              cy={centro[1]}
              r={11}
              fill={datum ? colorFor(datum.value) : "url(#sem-dados)"}
              stroke={isSelected ? "var(--foreground)" : "var(--card)"}
              strokeWidth={isSelected ? 2 : 1.2}
              opacity={selected && !isSelected ? 0.45 : 1}
              tabIndex={-1}
              aria-hidden
              className="cursor-pointer"
              onMouseMove={(e) => placeTooltip("DF", e)}
              onClick={() => onSelect?.(isSelected ? null : "DF")}
            />
          );
        })()}
      </svg>

      {hover && hovered && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 min-w-44 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-[var(--shadow-card)]"
          style={{
            left: Math.min(hover.x + 14, Math.max(boxWidth - 200, 0)),
            top: hover.y + 14,
          }}
        >
          <div className="font-semibold">
            {hovered.name}{" "}
            <span className="font-normal text-muted-foreground">· {UF_REGIAO[hover.uf]}</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">{metricLabel}</span>
            <span className="font-numeric text-sm font-bold text-primary">
              {hoveredDatum ? format(hoveredDatum.value) : "sem dados"}
            </span>
          </div>
          {hoveredDatum?.details?.map((line) => (
            <div key={line} className="mt-0.5 text-muted-foreground">
              {line}
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span>{format(min)}</span>
          <div className="flex h-2.5 w-40 overflow-hidden rounded-sm" aria-hidden>
            {STEPS.map((c) => (
              <span key={c} className="flex-1" style={{ background: c }} />
            ))}
          </div>
          <span>{format(max)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <svg width="14" height="10" aria-hidden>
            <rect width="14" height="10" rx="2" fill="url(#sem-dados)" />
          </svg>
          sem dados
        </div>
      </div>
    </div>
  );
}
