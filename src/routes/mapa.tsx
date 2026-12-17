import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { memo, startTransition, useCallback, useEffect, useMemo, useState } from "react";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Check,
  Info,
  Landmark,
  MapPin,
  Share2,
  X,
} from "lucide-react";

import { UF_NOME } from "@/components/brazil-map";
import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { MapaMunicipios } from "@/components/mapa-municipios";
import { MunicipioPicker } from "@/components/municipio-picker";
import { PageHeader } from "@/components/page-header";
import { SearchInput } from "@/components/search-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMunicipiosData } from "@/hooks/use-observa-data";
import { formatNum, normalizeSearch } from "@/lib/format";
import { DEGRAUS, type MalhaMunicipal } from "@/lib/mapa-geo";
import {
  classificar,
  indicadorPorId,
  INDICADORES_MAPA,
  mediana,
  type IndicadorMapa,
} from "@/lib/mapa-municipal";
import { municipioPathParam } from "@/lib/municipio-url";
import type { Municipio } from "@/lib/observa-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/mapa")({
  head: () => ({
    meta: [
      { title: "Mapa das cidades — Bem-te-vi" },
      {
        name: "description",
        content:
          "Mapa das 5.570 cidades do Brasil: quem gasta mais do que arrecada, quem depende de dinheiro de fora, gasto com pessoal, nota do Tesouro e mortalidade infantil.",
      },
    ],
  }),
  // Indicador, estado e cidade ficam na URL: dá para mandar o link do que se está vendo.
  validateSearch: z.object({
    ind: z.string().optional().catch(undefined),
    uf: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional()
      .catch(undefined),
    // O roteador lê "3550308" da URL como número.
    cid: z.coerce.number().int().min(1000000).max(9999999).optional().catch(undefined),
  }),
  component: MapaPage,
});

const ROTULO_CURTO: Record<string, string> = {
  deficit: "Déficit",
  dependencia: "Vem de fora",
  receitaPerCapita: "Receita/hab.",
  pessoal: "Pessoal",
  capag: "Nota CAPAG",
  mortInfantil: "Mortalidade",
  emendas: "Emendas/hab.",
  pibPerCapita: "PIB/hab.",
  saude: "Saúde",
  educacao: "Educação",
  shows: "Shows/hab.",
};

async function carregarMalha(): Promise<MalhaMunicipal> {
  const resposta = await fetch("/data/v2/mapa/municipios.json");
  if (!resposta.ok) throw new Error(`Malha do mapa: HTTP ${resposta.status}`);
  return resposta.json();
}

function valorDoIndicador(indicador: IndicadorMapa, m: Municipio): number | null {
  return indicador.tipo === "faixas" ? indicador.faixa(m) : indicador.valor(m);
}

type LinhaEstado = { uf: string; valor: number; texto: string; cidades: number };

/** Resumo de cada estado: mediana das cidades (contínuo) ou % de cidades nas faixas escuras. */
function resumoEstados(indicador: IndicadorMapa, municipios: Municipio[]): LinhaEstado[] {
  const porUf = new Map<string, Municipio[]>();
  for (const m of municipios) {
    const lista = porUf.get(m.uf) ?? [];
    lista.push(m);
    porUf.set(m.uf, lista);
  }
  const linhas: LinhaEstado[] = [];
  for (const [uf, lista] of porUf) {
    if (indicador.tipo === "faixas") {
      const comDado = lista.filter((m) => indicador.faixa(m) !== null);
      if (!comDado.length) continue;
      const escuras = comDado.filter(
        (m) => indicador.faixas[indicador.faixa(m) as number].degrau >= 3,
      ).length;
      const valor = (escuras / comDado.length) * 100;
      linhas.push({
        uf,
        valor,
        texto: `${Math.round(valor)}%`,
        cidades: comDado.length,
      });
    } else {
      const valores = lista
        .map((m) => indicador.valor(m))
        .filter((v): v is number => v !== null && Number.isFinite(v));
      const med = mediana(valores);
      if (med === null) continue;
      linhas.push({ uf, valor: med, texto: indicador.formatar(med), cidades: valores.length });
    }
  }
  return linhas.sort((a, b) => b.valor - a.valor);
}

function Legenda({ classificacao }: { classificacao: ReturnType<typeof classificar> }) {
  return (
    // Na tela grande a legenda flutua no canto do mapa; no celular vira um bloco limpo abaixo.
    <ul className="pointer-events-none mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border/60 bg-muted/40 p-3 text-xs text-muted-foreground lg:absolute lg:bottom-3 lg:left-3 lg:mt-0 lg:max-w-[248px] lg:flex-col lg:items-start lg:gap-y-1.5 lg:bg-card/92 lg:shadow-sm lg:backdrop-blur">
      {classificacao.legenda.map((faixa) => (
        <li key={faixa.rotulo} className="flex items-center gap-2">
          <span
            className="inline-block h-3 w-4 shrink-0 rounded-sm border border-border/60"
            style={{ background: DEGRAUS[faixa.degrau] }}
            aria-hidden
          />
          <span>{faixa.rotulo}</span>
        </li>
      ))}
      <li className="flex items-center gap-2">
        <svg
          width="16"
          height="12"
          aria-hidden
          className="shrink-0 rounded-sm border border-border/60"
        >
          <rect width="16" height="12" fill="url(#mapa-sem-dado)" />
        </svg>
        <span>Sem dado</span>
      </li>
    </ul>
  );
}

function MapaPage() {
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();
  const [copiado, setCopiado] = useState(false);

  const indicadorId = indicadorPorId(busca.ind ?? "").id;
  const uf = busca.uf ?? null;
  const selecionado = busca.cid ? String(busca.cid) : null;

  const mudar = useCallback(
    (novo: { ind?: string; uf?: string | null; cid?: string | null }) =>
      startTransition(() => {
        navigate({
          search: (s) => ({
            ...s,
            ...("ind" in novo
              ? { ind: novo.ind === INDICADORES_MAPA[0].id ? undefined : novo.ind }
              : {}),
            ...("uf" in novo ? { uf: novo.uf ?? undefined } : {}),
            ...("cid" in novo ? { cid: novo.cid ? Number(novo.cid) : undefined } : {}),
          }),
          replace: true,
          resetScroll: false,
        });
      }),
    [navigate],
  );

  const setIndicadorId = (ind: string) => {
    if (ind && ind !== indicadorId) mudar({ ind });
  };
  const setSelecionado = useCallback((id: string | null) => mudar({ cid: id }), [mudar]);

  const { data: municipios, error, isLoading, retry, source } = useMunicipiosData();
  const malha = useQuery({
    queryKey: ["mapa-malha-municipal"],
    queryFn: carregarMalha,
    staleTime: Infinity,
  });

  // Tecla Esc limpa a cidade selecionada (quando nenhum dialog/input está em foco).
  useEffect(() => {
    if (!selecionado) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("[role=dialog], input, textarea")) return;
      setSelecionado(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecionado, setSelecionado]);

  const indicador = indicadorPorId(indicadorId);
  const comCodigo = useMemo(() => municipios.filter((m) => /^\d{7}$/.test(m.id)), [municipios]);
  const classificacao = useMemo(() => classificar(indicador, comCodigo), [indicador, comCodigo]);
  const nomes = useMemo(
    () => new Map(comCodigo.map((m) => [m.id, { nome: m.nome, uf: m.uf }])),
    [comCodigo],
  );
  const porId = useMemo(() => new Map(comCodigo.map((m) => [m.id, m])), [comCodigo]);
  const estados = useMemo(() => resumoEstados(indicador, comCodigo), [indicador, comCodigo]);
  const ufs = useMemo(() => Array.from(new Set(comCodigo.map((m) => m.uf))).sort(), [comCodigo]);

  // Se um estado estiver aberto, a busca local de cidade prioriza/filtra as cidades daquele estado.
  const cidadesDoPicker = useMemo(
    () => (uf ? comCodigo.filter((m) => m.uf === uf) : comCodigo),
    [comCodigo, uf],
  );

  const cidade = selecionado ? porId.get(selecionado) : undefined;
  const fichaCidade = useMemo(() => {
    if (!cidade) return [];
    return INDICADORES_MAPA.map((item) => {
      const texto =
        item.id === indicador.id
          ? (classificacao.textos.get(cidade.id) ?? "Sem dado")
          : item.tipo === "faixas"
            ? (item.texto(cidade) ?? "Sem dado")
            : (() => {
                const v = item.valor(cidade);
                return v !== null && Number.isFinite(v) ? item.formatar(v) : "Sem dado";
              })();
      return { item, texto };
    });
  }, [cidade, indicador.id, classificacao.textos]);

  const doEstado = useMemo(() => {
    if (!uf) return [];
    return comCodigo
      .filter((m) => m.uf === uf && valorDoIndicador(indicador, m) !== null)
      .sort(
        (a, b) =>
          (classificacao.ordem.get(b.id) ?? 0) - (classificacao.ordem.get(a.id) ?? 0) ||
          b.populacao - a.populacao,
      );
  }, [uf, comCodigo, indicador, classificacao]);

  const resumoRecorte = useMemo(() => {
    const base = uf ? comCodigo.filter((m) => m.uf === uf) : comCodigo;
    const comDado = base.filter((m) => classificacao.degraus.has(m.id));
    const total = base.length;
    const coberturaPct = total > 0 ? Math.round((comDado.length / total) * 100) : 0;

    if (indicador.tipo === "faixas") {
      const criticas = comDado.filter((m) => (classificacao.degraus.get(m.id) ?? 0) >= 3).length;
      const pctCriticas = comDado.length > 0 ? Math.round((criticas / comDado.length) * 100) : 0;
      return {
        comDado: comDado.length,
        total,
        coberturaPct,
        kpiLabel: `Cidades ${indicador.resumo}`,
        kpiValor: formatNum(criticas),
        kpiHint: `${pctCriticas}% das cidades com dado ${uf ? `em ${UF_NOME[uf] ?? uf}` : "no Brasil"}`,
      };
    }

    const valores = base
      .map((m) => indicador.valor(m))
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const med = mediana(valores);
    return {
      comDado: comDado.length,
      total,
      coberturaPct,
      kpiLabel: uf ? `Mediana em ${UF_NOME[uf] ?? uf}` : "Mediana no Brasil",
      kpiValor: med !== null ? indicador.formatar(med) : "—",
      kpiHint: "metade das cidades fica acima e metade abaixo",
    };
  }, [uf, comCodigo, indicador, classificacao.degraus]);

  const destaqueRecorte = useMemo(() => {
    if (uf) {
      const primeira = doEstado[0];
      if (!primeira) return null;
      return {
        label: `Maior valor em ${uf}`,
        valor: classificacao.textos.get(primeira.id) ?? "—",
        hint: primeira.nome,
      };
    }
    const primeiroEstado = estados[0];
    if (!primeiroEstado) return null;
    return {
      label:
        indicador.tipo === "faixas" ? "Estado com maior proporção" : "Estado com maior mediana",
      valor: `${UF_NOME[primeiroEstado.uf] ?? primeiroEstado.uf}`,
      hint: `${primeiroEstado.texto} (${formatNum(primeiroEstado.cidades)} cidades)`,
    };
  }, [uf, doEstado, estados, classificacao.textos, indicador.tipo]);

  const escolherCidade = (id: string) => {
    const m = porId.get(id);
    if (!m) return;
    mudar({ uf: m.uf, cid: id });
  };

  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // clipboard indisponível
    }
  };

  const recarregarTudo = () => {
    retry();
    void malha.refetch();
  };

  const carregando = isLoading || malha.isLoading;
  const degrauCidade = cidade ? classificacao.degraus.get(cidade.id) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Mapa das cidades"
        eyebrow={
          source.fiscalYear
            ? `As 5.570 cidades do Brasil · exercício ${source.fiscalYear}`
            : "As 5.570 cidades do Brasil, com dados oficiais"
        }
        description="Clique num estado para aproximar e numa cidade para ver os números dela. Hachurado é cidade sem o dado na fonte oficial: nada aqui é estimado."
        actions={
          <>
            {uf && (
              <Button asChild variant="outline" size="sm" className="h-10 gap-1.5 md:h-9">
                <Link to="/estados/$uf" params={{ uf: uf.toLowerCase() }}>
                  <Landmark className="h-3.5 w-3.5" />
                  Contas de {uf}
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 gap-1.5 md:h-9"
              onClick={copiarLink}
            >
              {copiado ? (
                <>
                  <Check className="h-3.5 w-3.5 text-success" />
                  Link copiado
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  Copiar link
                </>
              )}
            </Button>
          </>
        }
      />

      <DataFreshness source={source} onRetry={retry} />

      {carregando && <DataSkeleton rows={6} />}

      {(error || malha.error) && (
        <ErrorState
          title="Falha ao carregar o mapa"
          description="Não foi possível carregar os dados das cidades ou os contornos do mapa. Tente de novo em instantes."
          onRetry={recarregarTudo}
        />
      )}

      {!carregando && !error && !malha.error && comCodigo.length === 0 && (
        <EmptyState
          title="Nenhuma cidade disponível"
          description="A base carregada não trouxe cidades com código do IBGE."
        />
      )}

      {!carregando && !error && malha.data && comCodigo.length > 0 && (
        <>
          <Card className="flex flex-col gap-3 p-4">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,300px)_minmax(0,220px)_minmax(0,280px)_auto] lg:items-center">
              <Select value={indicadorId} onValueChange={setIndicadorId}>
                <SelectTrigger className="h-10 w-full md:h-9" aria-label="O que o mapa mostra">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INDICADORES_MAPA.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={uf ?? "BR"}
                onValueChange={(v) => {
                  // O Radix às vezes repete o valor atual: não apaga a cidade escolhida.
                  if (!v || v === (uf ?? "BR")) return;
                  mudar({ uf: v === "BR" ? null : v, cid: null });
                }}
              >
                <SelectTrigger className="h-10 w-full md:h-9" aria-label="Estado">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="BR">Brasil inteiro</SelectItem>
                  {ufs.map((sigla) => (
                    <SelectItem key={sigla} value={sigla}>
                      {UF_NOME[sigla] ?? sigla} ({sigla})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <MunicipioPicker
                municipios={cidadesDoPicker}
                value={selecionado ?? ""}
                onChange={escolherCidade}
                placeholder={uf ? `Buscar cidade em ${uf}` : "Buscar uma cidade"}
                className="w-full sm:col-span-2 lg:col-span-1"
              />

              {(uf || selecionado) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 justify-center gap-1.5 text-muted-foreground hover:text-foreground sm:col-span-2 lg:col-span-1 lg:h-9"
                  onClick={() => mudar({ uf: null, cid: null })}
                >
                  <X className="h-3.5 w-3.5" />
                  Limpar recorte
                </Button>
              )}
            </div>

            <div
              role="radiogroup"
              aria-label="Atalhos de indicadores"
              className="scrollbar-none -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pt-0.5"
            >
              {INDICADORES_MAPA.map((item) => {
                const ativo = item.id === indicadorId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={ativo}
                    onClick={() => setIndicadorId(item.id)}
                    className={cn(
                      "min-h-8 shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      ativo
                        ? "border-primary/40 bg-accent text-accent-foreground"
                        : "border-border bg-background/60 text-muted-foreground hover:border-primary/30 hover:text-foreground",
                    )}
                  >
                    {ROTULO_CURTO[item.id] ?? item.rotulo}
                  </button>
                );
              })}
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KpiCard
              label={resumoRecorte.kpiLabel}
              value={resumoRecorte.kpiValor}
              hint={resumoRecorte.kpiHint}
              icon={BarChart3}
            />
            <KpiCard
              label={uf ? `Cobertura em ${UF_NOME[uf] ?? uf}` : "Cobertura nacional"}
              value={`${resumoRecorte.coberturaPct}%`}
              hint={`${formatNum(resumoRecorte.comDado)} de ${formatNum(resumoRecorte.total)} cidades com dado oficial`}
              icon={MapPin}
            />
            {destaqueRecorte && (
              <KpiCard
                label={destaqueRecorte.label}
                value={destaqueRecorte.valor}
                hint={destaqueRecorte.hint}
                icon={Landmark}
              />
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
            <Card className="min-w-0 p-4 md:p-5">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    id="mapa-titulo"
                    tabIndex={-1}
                    className="font-display text-base font-semibold outline-none md:text-lg"
                  >
                    {indicador.rotulo}
                    {uf ? ` · ${UF_NOME[uf] ?? uf}` : ""}
                  </h2>
                  <p className="mt-1 flex gap-1.5 text-sm text-muted-foreground">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                    <span>{indicador.ajuda}</span>
                  </p>
                </div>
                {uf && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 shrink-0"
                    onClick={() => mudar({ uf: null, cid: null })}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Brasil inteiro
                  </Button>
                )}
              </div>

              <div className="relative">
                <MapaMunicipios
                  malha={malha.data}
                  degraus={classificacao.degraus}
                  textos={classificacao.textos}
                  nomes={nomes}
                  indicador={indicador.rotulo}
                  uf={uf}
                  selecionado={selecionado}
                  onSelecionar={setSelecionado}
                  onEstadoECidade={(u, id) => mudar({ uf: u, cid: id })}
                  // Na tela grande, rolando só o título, o cartão do mapa cabe inteiro na janela.
                  className="h-[min(58vh,96vw)] lg:h-[calc(100vh-14rem)] lg:min-h-[480px]"
                />
                <Legenda classificacao={classificacao} />
              </div>

              {/* Feedback imediato no celular ao tocar em uma cidade no mapa */}
              {cidade && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-accent/50 p-3 lg:hidden">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {degrauCidade !== undefined && (
                        <span
                          aria-hidden
                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-border/60"
                          style={{ background: DEGRAUS[degrauCidade] }}
                        />
                      )}
                      <span className="truncate text-sm font-semibold text-foreground">
                        {cidade.nome}/{cidade.uf}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {ROTULO_CURTO[indicador.id] ?? indicador.rotulo}:{" "}
                      <strong className="font-numeric font-bold text-primary">
                        {classificacao.textos.get(cidade.id) ?? "Sem dado"}
                      </strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button asChild size="sm" className="h-9">
                      <Link to="/municipios/$id" params={{ id: municipioPathParam(cidade) }}>
                        Ver cidade
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9"
                      aria-label="Limpar cidade selecionada"
                      onClick={() => setSelecionado(null)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              <p className="mt-3 text-xs text-muted-foreground">
                {formatNum(resumoRecorte.comDado)} de {formatNum(resumoRecorte.total)} cidades com o
                dado
                {indicador.tipo === "continuo"
                  ? ". As faixas dividem as cidades do país em grupos do mesmo tamanho."
                  : "."}{" "}
                Contornos: malha municipal do IBGE.
              </p>
            </Card>

            <div className="flex min-w-0 flex-col gap-4">
              {cidade ? (
                <Card>
                  <CardHeader className="flex-row items-start justify-between gap-2 space-y-0 pb-2">
                    <div className="min-w-0">
                      <CardTitle className="flex items-center gap-2 text-base font-semibold">
                        {degrauCidade !== undefined && (
                          <span
                            aria-hidden
                            className="h-3 w-3 shrink-0 rounded-full border border-border/60"
                            style={{ background: DEGRAUS[degrauCidade] }}
                          />
                        )}
                        <span className="truncate">{cidade.nome}</span>
                        <span className="font-normal text-muted-foreground">· {cidade.uf}</span>
                      </CardTitle>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatNum(cidade.populacao)} habitantes · contas de {cidade.exercicio}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="-mr-2 -mt-1 h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                      aria-label="Fechar ficha da cidade"
                      onClick={() => setSelecionado(null)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </CardHeader>
                  <CardContent>
                    <dl className="divide-y divide-border text-sm">
                      {fichaCidade.map(({ item, texto }) => {
                        const atual = item.id === indicador.id;
                        return (
                          <div
                            key={item.id}
                            className={cn(
                              "flex items-baseline justify-between gap-3 py-2",
                              atual && "-mx-2 rounded-lg bg-accent/60 px-2 font-semibold",
                            )}
                          >
                            <dt
                              className={cn(
                                "min-w-0",
                                atual ? "text-foreground" : "text-muted-foreground",
                              )}
                            >
                              {item.rotulo}
                            </dt>
                            <dd
                              className={cn(
                                "shrink-0 text-right font-numeric tabular-nums",
                                atual && "text-primary",
                              )}
                            >
                              {texto}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button asChild size="sm" className="h-9 flex-1">
                        <Link to="/municipios/$id" params={{ id: municipioPathParam(cidade) }}>
                          Ver perfil completo
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9"
                        onClick={() => setSelecionado(null)}
                      >
                        Limpar
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {uf ? (
                <ListaDoEstadoCard
                  key={`${uf}-${indicadorId}`}
                  uf={uf}
                  cidades={doEstado}
                  textos={classificacao.textos}
                  selecionado={selecionado}
                  onEscolher={setSelecionado}
                />
              ) : (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">
                      {indicador.tipo === "faixas"
                        ? `Cidades ${indicador.resumo}, por estado`
                        : "Cidade típica de cada estado (mediana)"}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="max-h-[520px] space-y-0.5 overflow-y-auto pr-1 text-sm lg:max-h-[calc(100vh-22rem)]">
                    {estados.map((linha, i) => {
                      const topo = estados[0]?.valor || 1;
                      return (
                        <button
                          key={linha.uf}
                          type="button"
                          onClick={() => {
                            // A lista de estados some com o clique: tirar o foco do botão antes
                            // evita o navegador recalcular a página inteira ao remover o
                            // elemento focado. O foco vai para o título do mapa.
                            document.getElementById("mapa-titulo")?.focus({ preventScroll: true });
                            mudar({ uf: linha.uf, cid: null });
                          }}
                          className="grid w-full cursor-pointer grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted"
                        >
                          <span className="font-numeric text-xs text-muted-foreground">
                            {i + 1}º
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium">
                              {UF_NOME[linha.uf] ?? linha.uf}
                            </span>
                            <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                              <span
                                className="block h-full rounded-full bg-chart-1"
                                style={{ width: `${Math.max((linha.valor / topo) * 100, 2)}%` }}
                              />
                            </span>
                          </span>
                          <span className="font-numeric text-xs font-bold tabular-nums">
                            {linha.texto}
                          </span>
                        </button>
                      );
                    })}
                    <p className="px-2 pt-2 text-xs text-muted-foreground">
                      Clique num estado para aproximar. O DF tem uma cidade só (Brasília).
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Estados grandes têm centenas de cidades (MG, 853): desenhar todas de uma vez travava o clique.
// A lista começa com as primeiras e cresce sob demanda, com busca local e inversão de ordem.
const LOTE_LISTA = 60;

const ListaDoEstadoCard = memo(function ListaDoEstadoCard({
  uf,
  cidades,
  textos,
  selecionado,
  onEscolher,
}: {
  uf: string;
  cidades: Municipio[];
  textos: Map<string, string>;
  selecionado: string | null;
  onEscolher: (id: string | null) => void;
}) {
  const [filtro, setFiltro] = useState("");
  const [invertido, setInvertido] = useState(false);
  const [limite, setLimite] = useState(LOTE_LISTA);

  const ordenadas = useMemo(
    () => (invertido ? [...cidades].reverse() : cidades),
    [cidades, invertido],
  );

  const filtradas = useMemo(() => {
    const q = normalizeSearch(filtro.trim());
    if (!q) return ordenadas;
    return ordenadas.filter((m) => normalizeSearch(m.nome).includes(q));
  }, [ordenadas, filtro]);

  const indiceSelecionado = selecionado ? filtradas.findIndex((m) => m.id === selecionado) : -1;
  const visivel = Math.max(limite, indiceSelecionado + 1);

  return (
    <Card>
      <CardHeader className="gap-2.5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold">
            Cidades de {UF_NOME[uf] ?? uf} ({formatNum(filtradas.length)})
          </CardTitle>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setInvertido((v) => !v)}
            title={invertido ? "Mostrar maiores primeiro" : "Mostrar menores primeiro"}
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {invertido ? "Menores" : "Maiores"}
          </Button>
        </div>
        <SearchInput
          value={filtro}
          onChange={(v) => {
            setFiltro(v);
            setLimite(LOTE_LISTA);
          }}
          placeholder={`Filtrar cidades em ${uf}…`}
          ariaLabel={`Filtrar cidades em ${uf}`}
        />
      </CardHeader>
      <CardContent className="max-h-[480px] space-y-0.5 overflow-y-auto pr-1 text-sm lg:max-h-[calc(100vh-25rem)]">
        {filtradas.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Nenhuma cidade encontrada para “{filtro}”.
          </p>
        ) : (
          <>
            {filtradas.slice(0, visivel).map((m, i) => {
              const ativo = m.id === selecionado;
              const pos = invertido ? cidades.length - i : i + 1;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => onEscolher(ativo ? null : m.id)}
                  className={cn(
                    "grid w-full cursor-pointer grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted",
                    ativo && "bg-accent font-medium text-accent-foreground",
                  )}
                >
                  <span className="font-numeric text-xs text-muted-foreground">
                    {filtro.trim() ? "•" : `${pos}º`}
                  </span>
                  <span className="truncate">{m.nome}</span>
                  <span className="font-numeric text-xs font-semibold tabular-nums">
                    {textos.get(m.id)}
                  </span>
                </button>
              );
            })}
            {visivel < filtradas.length ? (
              <Button
                variant="ghost"
                size="sm"
                className="mt-1 h-9 w-full"
                onClick={() => setLimite((l) => Math.max(l, indiceSelecionado + 1) + 200)}
              >
                Mostrar mais ({formatNum(filtradas.length - visivel)} restantes)
              </Button>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
});
