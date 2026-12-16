import { memo, useMemo, useRef, useState, type MouseEvent } from "react";

import { caixaDoCaminho, DEGRAUS, UF_CODIGO, type MalhaMunicipal } from "@/lib/mapa-geo";
import { cn } from "@/lib/utils";

// Mapa coroplético das 5.570 cidades. Contornos: malha municipal do IBGE, já projetada e
// simplificada em public/data/v2/mapa/municipios.json (scripts/mapa-municipios.mjs).

type Props = {
  malha: MalhaMunicipal;
  degraus: Map<string, number>;
  /** Nome e UF por código IBGE, para o tooltip. */
  nomes: Map<string, { nome: string; uf: string }>;
  textos: Map<string, string>;
  indicador: string;
  /** Sigla do estado em foco, ou null para o Brasil. */
  uf: string | null;
  selecionado: string | null;
  onSelecionar: (id: string | null) => void;
  onEstado?: (uf: string) => void;
  className?: string;
};

// Os caminhos das cidades só mudam com a malha e o estado em foco; a cor muda com o indicador.
const Cidades = memo(function Cidades({
  ids,
  malha,
  degraus,
}: {
  ids: string[];
  malha: MalhaMunicipal;
  degraus: Map<string, number>;
}) {
  return (
    <g>
      {ids.map((id) => {
        const degrau = degraus.get(id);
        return (
          <path
            key={id}
            d={malha.municipios[id]}
            data-id={id}
            fill={degrau === undefined ? "url(#mapa-sem-dado)" : DEGRAUS[degrau]}
            stroke="var(--card)"
            strokeWidth={0.35}
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </g>
  );
});

export function MapaMunicipios({
  malha,
  degraus,
  nomes,
  textos,
  indicador,
  uf,
  selecionado,
  onSelecionar,
  onEstado,
  className,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);

  const ids = useMemo(() => {
    const todos = Object.keys(malha.municipios);
    if (!uf) return todos;
    const prefixo = UF_CODIGO[uf];
    return todos.filter((id) => id.startsWith(prefixo));
  }, [malha, uf]);

  const viewBox = useMemo(() => {
    const caixa = uf && malha.estados[uf] ? caixaDoCaminho(malha.estados[uf]) : null;
    if (!caixa) return `0 0 ${malha.largura} ${malha.altura}`;
    const [x, y, w, h] = caixa;
    const folga = Math.max(w, h) * 0.04 + 4;
    return `${x - folga} ${y - folga} ${w + folga * 2} ${h + folga * 2}`;
  }, [malha, uf]);

  const idDoEvento = (event: MouseEvent) =>
    (event.target as Element | null)?.getAttribute?.("data-id") ?? null;

  const onMove = (event: MouseEvent<SVGSVGElement>) => {
    const id = idDoEvento(event);
    const box = wrapRef.current?.getBoundingClientRect();
    if (!id || !box) {
      setHover(null);
      return;
    }
    setHover({ id, x: event.clientX - box.left, y: event.clientY - box.top });
  };

  const onClick = (event: MouseEvent<SVGSVGElement>) => {
    const id = idDoEvento(event);
    if (!id) return;
    if (!uf && onEstado) {
      // No Brasil inteiro, o clique também aproxima o estado da cidade.
      const sigla = nomes.get(id)?.uf;
      if (sigla) onEstado(sigla);
    }
    onSelecionar(id === selecionado ? null : id);
  };

  const hovered = hover ? nomes.get(hover.id) : null;
  const largura = wrapRef.current?.clientWidth ?? 0;
  const destaque = [selecionado, hover?.id].filter(
    (id, i, arr): id is string => !!id && !!malha.municipios[id] && arr.indexOf(id) === i,
  );

  return (
    <div ref={wrapRef} className={cn("relative w-full", className)}>
      <svg
        viewBox={viewBox}
        className="mx-auto block h-auto max-h-[72vh] w-full cursor-pointer touch-manipulation"
        role="img"
        aria-label={`Mapa ${uf ? `das cidades de ${uf}` : "das cidades do Brasil"}: ${indicador}. Use a busca ao lado para escolher uma cidade pelo teclado.`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        onClick={onClick}
      >
        <defs>
          <pattern
            id="mapa-sem-dado"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="var(--muted)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-muted)" strokeWidth="1.5" />
          </pattern>
        </defs>
        <Cidades ids={ids} malha={malha} degraus={degraus} />
        <g pointerEvents="none" fill="none" stroke="var(--foreground)" strokeOpacity={0.55}>
          {(uf ? [uf] : Object.keys(malha.estados)).map((sigla) => (
            <path
              key={sigla}
              d={malha.estados[sigla]}
              strokeWidth={uf ? 1.2 : 0.8}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          ))}
        </g>
        <g pointerEvents="none" fill="none">
          {destaque.map((id) => (
            <path
              key={id}
              d={malha.municipios[id]}
              stroke="var(--foreground)"
              strokeWidth={id === selecionado ? 2.5 : 1.5}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          ))}
        </g>
      </svg>

      {hover && hovered && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 min-w-44 max-w-64 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-[var(--shadow-card)]"
          style={{
            left: Math.min(hover.x + 14, Math.max(largura - 220, 0)),
            top: hover.y + 14,
          }}
        >
          <div className="font-semibold">
            {hovered.nome} <span className="font-normal text-muted-foreground">· {hovered.uf}</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">{indicador}</span>
            <span className="font-numeric text-sm font-bold text-primary">
              {textos.get(hover.id) ?? "sem dado"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
