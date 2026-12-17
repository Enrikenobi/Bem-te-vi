import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Building2, Clock, FileSignature, Landmark, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { UF_NOME, UF_REGIAO } from "@/components/brazil-map";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useMunicipiosData } from "@/hooks/use-observa-data";
import { formatNum, normalizeSearch } from "@/lib/format";
import { municipioPathParam, searchMunicipios } from "@/lib/municipio-url";
import { ALL_NAV_ITEMS } from "@/lib/navigation";

const RECENTES_KEY = "bemtevi-busca-recentes";
const MAX_RECENTES = 4;

type Recente = {
  id: string;
  label: string;
  subtitle?: string;
  kind: "municipio" | "estado" | "pagina";
  to: string;
  param?: string;
};

const ESTADOS = Object.entries(UF_NOME)
  .map(([uf, nome]) => ({
    uf,
    nome,
    regiao: UF_REGIAO[uf] ?? "",
    search: normalizeSearch(`${nome} ${uf} ${UF_REGIAO[uf] ?? ""}`),
  }))
  .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

const ATALHOS_RAPIDOS = ["/mapa", "/contas", "/contratos", "/emendas", "/cotas"]
  .map((url) => ALL_NAV_ITEMS.find((item) => item.url === url))
  .filter((x): x is (typeof ALL_NAV_ITEMS)[number] => Boolean(x));

function useRecentes() {
  const [recentes, setRecentes] = useState<Recente[]>([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENTES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentes(parsed.slice(0, MAX_RECENTES));
      }
    } catch {
      // ignora
    }
  }, []);

  const salvar = (item: Recente) => {
    setRecentes((prev) => {
      const next = [item, ...prev.filter((r) => r.id !== item.id)].slice(0, MAX_RECENTES);
      try {
        localStorage.setItem(RECENTES_KEY, JSON.stringify(next));
      } catch {
        // ignora
      }
      return next;
    });
  };

  const limpar = () => {
    setRecentes([]);
    try {
      localStorage.removeItem(RECENTES_KEY);
    } catch {
      // ignora
    }
  };

  return { recentes, salvar, limpar };
}

function useIsMac() {
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
  }, []);
  return isMac;
}

// Busca global (atalho Ctrl+K / ⌘K ou /): municípios, estados, páginas e contratos.
// variant "destaque": campo grande e sempre visível, usado na página inicial.
export function BuscaGlobal({ variant = "topo" }: { variant?: "topo" | "destaque" } = {}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { data: municipios, isLoading } = useMunicipiosData();
  const { recentes, salvar, limpar } = useRecentes();
  const isMac = useIsMac();

  const trimmed = query.trim();
  const normalized = useMemo(() => normalizeSearch(trimmed), [trimmed]);

  const municipioResults = useMemo(
    () => (open && trimmed ? searchMunicipios(municipios, trimmed, 8) : []),
    [open, municipios, trimmed],
  );

  const estadoResults = useMemo(() => {
    if (!open || !normalized) return [];
    return ESTADOS.filter((e) => e.search.includes(normalized)).slice(0, 4);
  }, [open, normalized]);

  const pageResults = useMemo(() => {
    if (!open || !normalized) return [];
    return ALL_NAV_ITEMS.filter((item) => {
      const hay = normalizeSearch(
        `${item.title} ${item.groupLabel} ${item.description ?? ""} ${(item.keywords ?? []).join(" ")}`,
      );
      return hay.includes(normalized);
    }).slice(0, 5);
  }, [open, normalized]);

  // Top 5 em O(N) calculado apenas com o modal aberto: evita ordenar 5.570 cidades ao montar a TopBar.
  const principaisCidades = useMemo(() => {
    if (!open || trimmed) return [];
    const top: (typeof municipios)[number][] = [];
    for (let i = 0; i < municipios.length; i++) {
      const m = municipios[i];
      if (top.length < 5 || m.populacao > top[top.length - 1].populacao) {
        let pos = top.length;
        while (pos > 0 && m.populacao > top[pos - 1].populacao) pos--;
        top.splice(pos, 0, m);
        if (top.length > 5) top.pop();
      }
    }
    return top;
  }, [open, trimmed, municipios]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, [contenteditable=true]");
      if (
        (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !typing)
      ) {
        event.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function closeAndReset() {
    setOpen(false);
    setQuery("");
  }

  function goMunicipio(municipio: (typeof municipios)[number]) {
    const param = municipioPathParam(municipio);
    salvar({
      id: `mun:${municipio.id}`,
      label: municipio.nome,
      subtitle: municipio.uf,
      kind: "municipio",
      to: "/municipios/$id",
      param,
    });
    closeAndReset();
    navigate({ to: "/municipios/$id", params: { id: param } });
  }

  function goEstado(uf: string, nome: string) {
    const param = uf.toLowerCase();
    salvar({
      id: `uf:${uf}`,
      label: nome,
      subtitle: uf,
      kind: "estado",
      to: "/estados/$uf",
      param,
    });
    closeAndReset();
    navigate({ to: "/estados/$uf", params: { uf: param } });
  }

  function goPagina(url: string, title: string, groupLabel: string) {
    salvar({
      id: `page:${url}`,
      label: title,
      subtitle: groupLabel,
      kind: "pagina",
      to: url,
    });
    closeAndReset();
    navigate({ to: url });
  }

  function goContratos(termo: string) {
    closeAndReset();
    navigate({ to: "/contratos", search: { busca: termo } });
  }

  function goRecente(r: Recente) {
    closeAndReset();
    if (r.kind === "municipio" && r.param) {
      navigate({ to: "/municipios/$id", params: { id: r.param } });
    } else if (r.kind === "estado" && r.param) {
      navigate({ to: "/estados/$uf", params: { uf: r.param } });
    } else {
      navigate({ to: r.to });
    }
  }

  const temResultados =
    municipioResults.length > 0 || estadoResults.length > 0 || pageResults.length > 0;
  const mostrarBuscaContratos = trimmed.length >= 2;

  const gatilho =
    variant === "destaque" ? (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative flex h-14 w-full cursor-pointer items-center rounded-xl border border-border bg-card pl-12 pr-4 text-left text-base text-muted-foreground shadow-[var(--shadow-card)] transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Search
          aria-hidden
          className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-primary"
        />
        <span className="min-w-0 truncate">Digite o nome da sua cidade…</span>
        <span className="ml-auto hidden shrink-0 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground sm:inline">
          Buscar
        </span>
      </button>
    ) : null;

  return (
    <>
      {gatilho}
      {!gatilho && (
        <>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="relative hidden h-9 max-w-md flex-1 cursor-pointer items-center rounded-lg border border-border bg-card pl-9 pr-3 text-left text-sm text-muted-foreground transition-colors hover:border-primary/45 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:flex"
          >
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <span className="truncate">Buscar cidade, estado, análise ou contrato…</span>
            <kbd className="ml-auto hidden shrink-0 rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground lg:inline">
              {isMac ? "⌘K" : "Ctrl K"}
            </kbd>
          </button>

          {/* Mobile: botão acessível e bem posicionado no fluxo do topo (antes de exercício e tema) */}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Buscar cidade, estado ou página"
            className="ml-auto flex h-10 min-w-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border bg-card px-2.5 text-sm text-muted-foreground transition-colors hover:border-primary/45 hover:text-foreground min-[440px]:min-w-[128px] min-[440px]:justify-start md:hidden"
          >
            <Search aria-hidden className="h-4 w-4 shrink-0" />
            <span className="hidden truncate min-[440px]:inline">Buscar…</span>
          </button>
        </>
      )}

      {open && (
        <CommandDialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setQuery("");
          }}
          shouldFilter={false}
          title="Busca rápida no Bem-te-vi"
          description="Encontre municípios, estados, análises ou busque nos contratos das prefeituras."
        >
          <CommandInput
            placeholder="Cidade, UF, código IBGE, página ou contrato…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            {trimmed ? (
              <>
                {!temResultados && !mostrarBuscaContratos && (
                  <CommandEmpty>
                    {isLoading ? "Carregando municípios…" : "Nenhum resultado encontrado."}
                  </CommandEmpty>
                )}

                {municipioResults.length > 0 && (
                  <CommandGroup heading="Municípios">
                    {municipioResults.map((m) => (
                      <CommandItem
                        key={`mun-${m.id}`}
                        value={`mun-${m.id}`}
                        onSelect={() => goMunicipio(m)}
                        className="cursor-pointer"
                      >
                        <Building2 aria-hidden className="text-muted-foreground" />
                        <span className="truncate font-medium">{m.nome}</span>
                        <span className="text-xs text-muted-foreground">{m.uf}</span>
                        <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                          {formatNum(m.populacao)} hab.
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                {estadoResults.length > 0 && (
                  <CommandGroup heading="Estados">
                    {estadoResults.map((e) => (
                      <CommandItem
                        key={`uf-${e.uf}`}
                        value={`uf-${e.uf}`}
                        onSelect={() => goEstado(e.uf, e.nome)}
                        className="cursor-pointer"
                      >
                        <Landmark aria-hidden className="text-muted-foreground" />
                        <span className="truncate font-medium">{e.nome}</span>
                        <span className="text-xs text-muted-foreground">{e.uf}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{e.regiao}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                {pageResults.length > 0 && (
                  <CommandGroup heading="Páginas e análises">
                    {pageResults.map((item) => (
                      <CommandItem
                        key={`page-${item.url}`}
                        value={`page-${item.url}`}
                        onSelect={() => goPagina(item.url, item.title, item.groupLabel)}
                        className="cursor-pointer"
                      >
                        <item.icon aria-hidden className="text-muted-foreground" />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-medium">{item.title}</span>
                          {item.description && (
                            <span className="truncate text-xs text-muted-foreground">
                              {item.description}
                            </span>
                          )}
                        </div>
                        <span className="ml-2 shrink-0 text-[11px] text-muted-foreground">
                          {item.groupLabel}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                {mostrarBuscaContratos && (
                  <>
                    {temResultados && <CommandSeparator />}
                    <CommandGroup heading="Contratos (PNCP)">
                      <CommandItem
                        value={`contratos-${trimmed}`}
                        onSelect={() => goContratos(trimmed)}
                        className="cursor-pointer"
                      >
                        <FileSignature aria-hidden className="text-primary" />
                        <span className="truncate">
                          Buscar <strong className="font-semibold">“{trimmed}”</strong> nos
                          contratos das prefeituras
                        </span>
                        <ArrowUpRight aria-hidden className="ml-auto text-muted-foreground" />
                      </CommandItem>
                    </CommandGroup>
                  </>
                )}
              </>
            ) : (
              <>
                {recentes.length > 0 && (
                  <CommandGroup
                    heading={
                      <span className="flex items-center justify-between">
                        <span>Visitados recentemente</span>
                        <button
                          type="button"
                          onClick={limpar}
                          className="cursor-pointer text-[11px] font-normal text-muted-foreground hover:text-foreground"
                        >
                          Limpar
                        </button>
                      </span>
                    }
                  >
                    {recentes.map((r) => (
                      <CommandItem
                        key={r.id}
                        value={r.id}
                        onSelect={() => goRecente(r)}
                        className="cursor-pointer"
                      >
                        <Clock aria-hidden className="text-muted-foreground" />
                        <span className="truncate font-medium">{r.label}</span>
                        {r.subtitle && (
                          <span className="ml-auto text-xs text-muted-foreground">
                            {r.subtitle}
                          </span>
                        )}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                <CommandGroup heading="Atalhos rápidos">
                  {ATALHOS_RAPIDOS.map((item) => (
                    <CommandItem
                      key={`shortcut-${item.url}`}
                      value={`shortcut-${item.url}`}
                      onSelect={() => goPagina(item.url, item.title, item.groupLabel)}
                      className="cursor-pointer"
                    >
                      <item.icon aria-hidden className="text-primary" />
                      <span className="truncate font-medium">{item.title}</span>
                      {item.description && (
                        <span className="ml-auto hidden max-w-[220px] truncate text-xs text-muted-foreground sm:inline">
                          {item.description}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>

                {principaisCidades.length > 0 && (
                  <CommandGroup heading={`Cidades (${formatNum(municipios.length)} na base)`}>
                    {principaisCidades.map((m) => (
                      <CommandItem
                        key={`top-${m.id}`}
                        value={`top-${m.id}`}
                        onSelect={() => goMunicipio(m)}
                        className="cursor-pointer"
                      >
                        <Building2 aria-hidden className="text-muted-foreground" />
                        <span className="truncate">{m.nome}</span>
                        <span className="text-xs text-muted-foreground">{m.uf}</span>
                        <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                          {formatNum(m.populacao)} hab.
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
              </>
            )}
          </CommandList>
          <div className="hidden items-center justify-between border-t border-border bg-muted/35 px-3 py-2 text-[11px] text-muted-foreground sm:flex">
            <span>↑↓ navegar · ↵ abrir · Esc fechar</span>
            <span>Atalho: {isMac ? "⌘K" : "Ctrl+K"} ou /</span>
          </div>
        </CommandDialog>
      )}
    </>
  );
}
