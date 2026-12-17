import { useQuery } from "@tanstack/react-query";
import { Crosshair, Loader2, Maximize2, Minimize2, Minus, Plus, RotateCcw } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { caixaDoCaminho, DEGRAUS, UF_CODIGO, type MalhaMunicipal } from "@/lib/mapa-geo";
import { cn } from "@/lib/utils";

// Mapa coroplético das 5.570 cidades. Contornos: malha municipal do IBGE, já projetada e
// simplificada em public/data/v2/mapa/municipios.json (scripts/mapa-municipios.mjs).
// Com um estado aberto, as cidades dele vêm de mapa/uf/{UF}.json, com mais detalhe e na
// mesma escala. Zoom: botões, Ctrl + rolagem, duplo clique e pinça; arrastar move o mapa.

type Vista = { k: number; x: number; y: number };
const IDENTIDADE: Vista = { k: 1, x: 0, y: 0 };
const K_MAX = 40;

function useDetalheUf(uf: string | null) {
  return useQuery({
    queryKey: ["mapa-malha-uf", uf],
    queryFn: async (): Promise<Record<string, string>> => {
      const r = await fetch(`/data/v2/mapa/uf/${uf}.json`);
      if (!r.ok) throw new Error(`Malha de ${uf}: HTTP ${r.status}`);
      return (await r.json()).municipios;
    },
    enabled: !!uf,
    staleTime: Infinity,
    retry: false,
  });
}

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
  /** Clique numa cidade de outro estado: abre o estado e escolhe a cidade de uma vez. */
  onEstadoECidade?: (uf: string, id: string) => void;
  /** Destaca somente as cidades do degrau selecionado na legenda (-1 = sem dado). */
  degrauDestacado?: number | null;
  expandido?: boolean;
  onAlternarExpandido?: () => void;
  className?: string;
};

// Desempenho: são 5.570 caminhos. Cada estado vira um <g> com os caminhos já montados como
// texto (o navegador monta o SVG bem mais rápido que o React elemento a elemento), e a cor
// é aplicada direto no DOM. Trocar de indicador só repinta; abrir um estado só esconde os
// outros grupos e troca os caminhos daquele estado pela versão detalhada.
const SIGLAS = Object.keys(UF_CODIGO);

function svgDosCaminhos(ids: string[], caminhos: Record<string, string>) {
  let html = "";
  for (const id of ids) {
    const d = caminhos[id];
    // d só tem números, espaços e as letras M, l, h, v, z (gerado pelo script do mapa).
    if (d) html += `<path data-id="${id}" d="${d}" vector-effect="non-scaling-stroke"/>`;
  }
  return html;
}

const GrupoUf = memo(function GrupoUf({
  sigla,
  ids,
  caminhos,
  visivel,
}: {
  sigla: string;
  ids: string[];
  caminhos: Record<string, string>;
  visivel: boolean;
}) {
  const ref = useRef<SVGGElement>(null);
  // innerHTML direto: o React troca o conteúdo de um <g> removendo filho por filho, o que
  // custava dezenas de ms ao trocar a malha simples pela detalhada de um estado grande.
  useLayoutEffect(() => {
    if (ref.current) ref.current.innerHTML = svgDosCaminhos(ids, caminhos);
  }, [ids, caminhos]);
  return <g ref={ref} data-uf={sigla} display={visivel ? undefined : "none"} />;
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
  onEstadoECidade,
  degrauDestacado = null,
  expandido = false,
  onAlternarExpandido,
  className,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [vista, setVista] = useState<Vista>(IDENTIDADE);
  const [animar, setAnimar] = useState(false);
  const [dica, setDica] = useState(false);
  const gesto = useRef({
    ponteiros: new Map<number, { x: number; y: number }>(),
    inicio: IDENTIDADE,
    ancora: null as { x: number; y: number } | null,
    dist0: 0,
    moveu: false,
  });
  const detalhe = useDetalheUf(uf);
  const caminhoDe = useCallback(
    (id: string) => (uf && detalhe.data?.[id]) || malha.municipios[id],
    [uf, detalhe.data, malha],
  );

  // Trocar de estado (ou voltar ao Brasil) desfaz o zoom manual.
  useEffect(() => {
    setAnimar(false);
    setVista(IDENTIDADE);
  }, [uf]);

  const idsPorUf = useMemo(() => {
    const porUf: Record<string, string[]> = {};
    for (const sigla of SIGLAS) porUf[sigla] = [];
    const sigla = Object.fromEntries(SIGLAS.map((s) => [UF_CODIGO[s], s]));
    for (const id of Object.keys(malha.municipios)) porUf[sigla[id.slice(0, 2)]]?.push(id);
    return porUf;
  }, [malha]);

  // Cor de cada cidade, direto no DOM: repintar 5.570 caminhos assim leva poucos ms.
  const camadaRef = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const camada = camadaRef.current;
    if (!camada) return;
    for (const el of camada.querySelectorAll<SVGPathElement>("path[data-id]")) {
      const degrau = degraus.get(el.dataset.id ?? "");
      el.setAttribute("fill", degrau === undefined ? "url(#mapa-sem-dado)" : DEGRAUS[degrau]);
      if (degrauDestacado === null) {
        if (el.style.opacity) el.style.opacity = "";
      } else {
        const corresponde =
          degrauDestacado === -1 ? degrau === undefined : degrau === degrauDestacado;
        el.style.opacity = corresponde ? "1" : "0.18";
      }
    }
  }, [degraus, degrauDestacado, idsPorUf, uf, detalhe.data]);

  const caixa = useMemo((): [number, number, number, number] => {
    const c = uf && malha.estados[uf] ? caixaDoCaminho(malha.estados[uf]) : null;
    if (!c) return [0, 0, malha.largura, malha.altura];
    const [x, y, w, h] = c;
    const folga = Math.max(w, h) * 0.04 + 4;
    return [x - folga, y - folga, w + folga * 2, h + folga * 2];
  }, [malha, uf]);
  const viewBox = caixa.join(" ");

  // Ponto da tela -> coordenadas do viewBox (a vista é um transform dentro do SVG).
  const pontoSvg = (clientX: number, clientY: number) => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const zoomEm = useCallback(
    (fator: number, centro?: { x: number; y: number }) => {
      setVista((v) => {
        const k = Math.min(K_MAX, Math.max(1, v.k * fator));
        if (k === 1) return IDENTIDADE;
        const c = centro ?? { x: caixa[0] + caixa[2] / 2, y: caixa[1] + caixa[3] / 2 };
        // O ponto sob o cursor fica parado.
        const px = (c.x - v.x) / v.k;
        const py = (c.y - v.y) / v.k;
        return { k, x: c.x - k * px, y: c.y - k * py };
      });
    },
    [caixa],
  );

  // Roda do mouse só dá zoom com Ctrl/⌘: sem isso, a página não rolaria por cima do mapa.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) {
        setDica(true);
        clearTimeout(timer);
        timer = setTimeout(() => setDica(false), 1500);
        return;
      }
      e.preventDefault();
      setAnimar(false);
      zoomEm(Math.exp(-e.deltaY * 0.0025), pontoSvg(e.clientX, e.clientY));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      svg.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, [zoomEm]);

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesto.current;
    g.ponteiros.set(e.pointerId, pontoSvg(e.clientX, e.clientY));
    g.inicio = vista;
    g.moveu = false;
    if (g.ponteiros.size === 2) {
      const [a, b] = [...g.ponteiros.values()];
      g.dist0 = Math.hypot(a.x - b.x, a.y - b.y);
      g.ancora = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    } else {
      g.ancora = pontoSvg(e.clientX, e.clientY);
    }
  };

  const onPointerArrasta = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesto.current;
    if (!g.ponteiros.has(e.pointerId) || !g.ancora) return false;
    const p = pontoSvg(e.clientX, e.clientY);
    g.ponteiros.set(e.pointerId, p);
    const v0 = g.inicio;
    if (g.ponteiros.size >= 2) {
      // Pinça: o meio entre os dedos segue o ponto do mapa que estava sob ele.
      const [a, b] = [...g.ponteiros.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = Math.min(K_MAX, Math.max(1, (v0.k * dist) / Math.max(g.dist0, 1)));
      const px = (g.ancora.x - v0.x) / v0.k;
      const py = (g.ancora.y - v0.y) / v0.k;
      g.moveu = true;
      setAnimar(false);
      setVista({ k, x: meio.x - k * px, y: meio.y - k * py });
      return true;
    }
    const dx = p.x - g.ancora.x;
    const dy = p.y - g.ancora.y;
    if (!g.moveu && Math.hypot(dx, dy) < caixa[2] / 150) return true;
    if (!g.moveu) e.currentTarget.setPointerCapture?.(e.pointerId);
    g.moveu = true;
    setHover(null);
    setAnimar(false);
    setVista({ k: v0.k, x: v0.x + dx, y: v0.y + dy });
    return true;
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesto.current;
    g.ponteiros.delete(e.pointerId);
    if (g.ponteiros.size === 1) {
      // Saiu um dedo da pinça: o outro continua arrastando daqui.
      g.inicio = vista;
      g.ancora = [...g.ponteiros.values()][0];
    }
  };

  const idDoEvento = (event: MouseEvent) =>
    (event.target as Element | null)?.getAttribute?.("data-id") ?? null;

  const centralizarNaCidade = useCallback(() => {
    if (!selecionado) return;
    const d = caminhoDe(selecionado);
    if (!d) return;
    const c = caixaDoCaminho(d);
    if (!c) return;
    const [cx, cy, cw, ch] = c;
    const centroX = cx + cw / 2;
    const centroY = cy + ch / 2;
    const kAlvo = Math.min(
      K_MAX,
      Math.max(2.5, Math.min(caixa[2] / Math.max(cw * 4, 1), caixa[3] / Math.max(ch * 4, 1))),
    );
    const meioCaixaX = caixa[0] + caixa[2] / 2;
    const meioCaixaY = caixa[1] + caixa[3] / 2;
    setAnimar(true);
    setVista({
      k: kAlvo,
      x: meioCaixaX - kAlvo * centroX,
      y: meioCaixaY - kAlvo * centroY,
    });
  }, [selecionado, caminhoDe, caixa]);

  const onMove = (event: MouseEvent<SVGSVGElement>) => {
    const id = idDoEvento(event);
    const box = wrapRef.current?.getBoundingClientRect();
    if (!id || !box) {
      setHover((prev) => (prev ? null : prev));
      return;
    }
    const x = Math.round(event.clientX - box.left);
    const y = Math.round(event.clientY - box.top);
    setHover((prev) =>
      prev && prev.id === id && Math.abs(prev.x - x) < 4 && Math.abs(prev.y - y) < 4
        ? prev
        : { id, x, y },
    );
  };

  const onClick = (event: MouseEvent<SVGSVGElement>) => {
    if (gesto.current.moveu) {
      gesto.current.moveu = false;
      return;
    }
    const id = idDoEvento(event);
    if (!id) return;
    setHover(null);
    const sigla = nomes.get(id)?.uf;
    if (!uf && sigla && onEstadoECidade) {
      // No Brasil inteiro, o clique também aproxima o estado da cidade.
      onEstadoECidade(sigla, id);
      return;
    }
    onSelecionar(id === selecionado ? null : id);
  };

  const hovered = hover ? nomes.get(hover.id) : null;
  const largura = wrapRef.current?.clientWidth ?? 0;
  const alturaMapa = wrapRef.current?.clientHeight ?? 0;
  const destaque = [selecionado, hover?.id].filter(
    (id, i, arr): id is string => !!id && !!malha.municipios[id] && arr.indexOf(id) === i,
  );
  const zoomado = vista.k > 1.01;
  // Arrastar sem zoom também tira o mapa do lugar: o botão de desfazer vale para os dois.
  const fora = zoomado || Math.abs(vista.x) > 0.5 || Math.abs(vista.y) > 0.5;

  return (
    // O mapa ocupa a altura que a página der (className) e nunca vaza da caixa, nem com zoom.
    <div
      ref={wrapRef}
      className={cn(
        "relative h-[60vh] min-h-[300px] w-full overflow-hidden [contain:strict]",
        className,
      )}
    >
      <svg
        ref={svgRef}
        viewBox={viewBox}
        className="block h-full w-full cursor-pointer select-none overflow-hidden"
        // Sem zoom, o dedo ainda rola a página; com zoom, arrastar e pinçar movem o mapa.
        style={{ touchAction: zoomado ? "none" : "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={(e) => {
          // Botão solto fora do mapa: o pointerup não chegou aqui, então o gesto acaba agora.
          if (e.pointerType === "mouse" && e.buttons === 0 && gesto.current.ponteiros.size > 0) {
            gesto.current.ponteiros.clear();
            gesto.current.moveu = false;
          }
          if (e.pointerType !== "mouse" || gesto.current.ponteiros.size > 0) onPointerArrasta(e);
        }}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          setAnimar(true);
          zoomEm(2, pontoSvg(e.clientX, e.clientY));
        }}
        role="img"
        aria-label={`Mapa ${uf ? `das cidades de ${uf}` : "das cidades do Brasil"}: ${indicador}. Use a busca ao lado para escolher uma cidade pelo teclado.`}
        onMouseMove={(e) => {
          if (gesto.current.ponteiros.size === 0) onMove(e);
        }}
        onMouseLeave={() => setHover(null)}
        onClick={onClick}
      >
        <defs>
          <pattern
            id="mapa-sem-dado"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform={`scale(${1 / vista.k}) rotate(45)`}
          >
            <rect width="6" height="6" fill="var(--muted)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-muted)" strokeWidth="1.5" />
          </pattern>
        </defs>
        <g
          style={{
            transform: `matrix(${vista.k},0,0,${vista.k},${vista.x},${vista.y})`,
            transformOrigin: "0 0",
            transition: animar ? "transform 300ms cubic-bezier(.2,.7,.2,1)" : "none",
          }}
        >
          <g
            ref={camadaRef}
            stroke="var(--card)"
            strokeWidth={uf ? 0.6 : 0.35}
            strokeLinejoin="round"
          >
            {SIGLAS.map((sigla) => (
              <GrupoUf
                key={sigla}
                sigla={sigla}
                ids={idsPorUf[sigla]}
                caminhos={sigla === uf && detalhe.data ? detalhe.data : malha.municipios}
                visivel={!uf || sigla === uf}
              />
            ))}
          </g>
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
                d={caminhoDe(id)}
                stroke="var(--foreground)"
                strokeWidth={id === selecionado ? 2.5 : 1.5}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            ))}
          </g>
        </g>
      </svg>

      {detalhe.isFetching && uf && (
        <div
          role="status"
          className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card/90 px-2.5 py-1 text-xs text-muted-foreground shadow-sm backdrop-blur"
        >
          <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin text-primary" />
          Carregando contornos de {uf}…
        </div>
      )}

      {zoomado && (
        <div
          aria-hidden
          className="pointer-events-none absolute right-2 bottom-2 rounded-md border border-border/70 bg-card/90 px-2 py-0.5 font-numeric text-[11px] font-medium text-muted-foreground shadow-sm backdrop-blur"
        >
          {vista.k.toFixed(1).replace(".", ",")}×
        </div>
      )}

      <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-xl border border-border bg-card/92 shadow-[var(--shadow-card)] backdrop-blur">
        <button
          type="button"
          aria-label="Aproximar"
          title="Aproximar"
          className="grid h-10 w-10 cursor-pointer place-items-center transition-colors hover:bg-muted md:h-9 md:w-9"
          onClick={() => {
            setAnimar(true);
            zoomEm(1.8);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Afastar"
          title="Afastar"
          className="grid h-10 w-10 cursor-pointer place-items-center border-t border-border transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 md:h-9 md:w-9"
          disabled={!zoomado}
          onClick={() => {
            setAnimar(true);
            zoomEm(1 / 1.8);
          }}
        >
          <Minus className="h-4 w-4" aria-hidden />
        </button>
        {selecionado && (
          <button
            type="button"
            aria-label="Centralizar na cidade selecionada"
            title="Centralizar na cidade selecionada"
            className="grid h-10 w-10 cursor-pointer place-items-center border-t border-border text-primary transition-colors hover:bg-muted md:h-9 md:w-9"
            onClick={centralizarNaCidade}
          >
            <Crosshair className="h-4 w-4" aria-hidden />
          </button>
        )}
        <button
          type="button"
          aria-label="Desfazer o zoom"
          title="Desfazer o zoom"
          className="grid h-10 w-10 cursor-pointer place-items-center border-t border-border transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 md:h-9 md:w-9"
          disabled={!fora}
          onClick={() => {
            setAnimar(true);
            setVista(IDENTIDADE);
          }}
        >
          <RotateCcw className="h-4 w-4" aria-hidden />
        </button>
        {onAlternarExpandido && (
          <button
            type="button"
            aria-label={expandido ? "Sair da tela cheia" : "Expandir mapa"}
            title={expandido ? "Sair da tela cheia (Esc)" : "Expandir mapa"}
            className="grid h-10 w-10 cursor-pointer place-items-center border-t border-border transition-colors hover:bg-muted md:h-9 md:w-9"
            onClick={onAlternarExpandido}
          >
            {expandido ? (
              <Minimize2 className="h-4 w-4" aria-hidden />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden />
            )}
          </button>
        )}
      </div>

      {dica && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 mx-auto w-fit -translate-y-1/2 rounded-lg bg-foreground/80 px-3 py-2 text-xs text-background">
          Use Ctrl + rolagem (⌘ no Mac) para dar zoom
        </div>
      )}

      {hover && hovered && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 min-w-44 max-w-64 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-[var(--shadow-card)]"
          style={{
            left: Math.min(hover.x + 14, Math.max(largura - 220, 0)),
            // Perto da borda de baixo a dica abre para cima: o contêiner corta o que vaza.
            top: hover.y > alturaMapa - 110 ? hover.y - 14 : hover.y + 14,
            transform: hover.y > alturaMapa - 110 ? "translateY(-100%)" : undefined,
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
