import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Info } from "lucide-react";

import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { UF_NOME } from "@/components/brazil-map";
import { MapaMunicipios } from "@/components/mapa-municipios";
import { DEGRAUS, type MalhaMunicipal } from "@/lib/mapa-geo";
import { MunicipioPicker } from "@/components/municipio-picker";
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
import {
  classificar,
  indicadorPorId,
  INDICADORES_MAPA,
  mediana,
  type IndicadorMapa,
} from "@/lib/mapa-municipal";
import { municipioPathParam } from "@/lib/municipio-url";
import type { Municipio } from "@/lib/observa-data";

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
    <ul className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      {classificacao.legenda.map((faixa) => (
        <li key={faixa.rotulo} className="flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-4 rounded-sm border border-border/60"
            style={{ background: DEGRAUS[faixa.degrau] }}
            aria-hidden
          />
          {faixa.rotulo}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <svg width="16" height="12" aria-hidden className="rounded-sm border border-border/60">
          <rect width="16" height="12" fill="url(#mapa-sem-dado)" />
        </svg>
        Sem dado
      </li>
    </ul>
  );
}

function MapaPage() {
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();
  const indicadorId = indicadorPorId(busca.ind ?? "").id;
  const uf = busca.uf ?? null;
  const selecionado = busca.cid ? String(busca.cid) : null;
  const mudar = (novo: { ind?: string; uf?: string | null; cid?: string | null }) =>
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
  const setIndicadorId = (ind: string) => {
    if (ind && ind !== indicadorId) mudar({ ind });
  };
  const setUf = (u: string | null) => mudar({ uf: u });
  const setSelecionado = (id: string | null) => mudar({ cid: id });
  const { data: municipios, error, isLoading, retry, source } = useMunicipiosData();
  const malha = useQuery({
    queryKey: ["mapa-malha-municipal"],
    queryFn: carregarMalha,
    staleTime: Infinity,
  });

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

  const cidade = selecionado ? porId.get(selecionado) : undefined;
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
  const comDadoNoRecorte = uf
    ? doEstado.length
    : comCodigo.filter((m) => classificacao.degraus.has(m.id)).length;
  const totalNoRecorte = uf ? comCodigo.filter((m) => m.uf === uf).length : comCodigo.length;

  const escolherCidade = (id: string) => {
    const m = porId.get(id);
    if (!m) return;
    mudar({ uf: m.uf, cid: id });
  };

  const carregando = isLoading || malha.isLoading;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Mapa das cidades"
        eyebrow="As 5.570 cidades do Brasil, com dados oficiais"
        description="Escolha o que quer ver e passe o mouse (ou toque) numa cidade. Clique para aproximar o estado e ver os números da cidade. Cidade hachurada não tem o dado na fonte oficial: nada aqui é estimado."
      />

      <DataFreshness source={source} onRetry={retry} />

      {carregando && <DataSkeleton rows={6} />}

      {(error || malha.error) && (
        <ErrorState
          title="Falha ao carregar o mapa"
          description="Não foi possível carregar os dados das cidades ou os contornos do mapa. Tente de novo em instantes."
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
          <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
            <Select value={indicadorId} onValueChange={setIndicadorId}>
              <SelectTrigger className="h-10 w-full md:w-[300px]" aria-label="O que o mapa mostra">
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
              <SelectTrigger className="h-10 w-full md:w-[220px]" aria-label="Estado">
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
              municipios={comCodigo}
              value={selecionado ?? ""}
              onChange={escolherCidade}
              placeholder="Buscar uma cidade"
              className="h-10 w-full md:w-[260px]"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Card className="min-w-0 p-4 md:p-6">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold">
                    {indicador.rotulo}
                    {uf ? ` · ${UF_NOME[uf] ?? uf}` : ""}
                  </h2>
                  <p className="mt-1 flex gap-1.5 text-sm text-muted-foreground">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{indicador.ajuda}</span>
                  </p>
                </div>
                {uf && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      mudar({ uf: null, cid: null });
                    }}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Brasil inteiro
                  </Button>
                )}
              </div>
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
              />
              <Legenda classificacao={classificacao} />
              <p className="mt-3 text-xs text-muted-foreground">
                {comDadoNoRecorte.toLocaleString("pt-BR")} de{" "}
                {totalNoRecorte.toLocaleString("pt-BR")} cidades com o dado
                {indicador.tipo === "continuo"
                  ? ". As faixas dividem as cidades do país em grupos do mesmo tamanho."
                  : "."}{" "}
                Contornos: malha municipal do IBGE.
              </p>
            </Card>

            <div className="flex min-w-0 flex-col gap-4">
              {cidade ? (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base font-semibold">
                      {cidade.nome}{" "}
                      <span className="font-normal text-muted-foreground">· {cidade.uf}</span>
                    </CardTitle>
                    <p className="text-xs text-muted-foreground">
                      {cidade.populacao.toLocaleString("pt-BR")} habitantes · contas de{" "}
                      {cidade.exercicio}
                    </p>
                  </CardHeader>
                  <CardContent>
                    <dl className="divide-y divide-border text-sm">
                      {INDICADORES_MAPA.map((item) => {
                        const linha = classificar(item, [cidade]);
                        const texto = linha.textos.get(cidade.id) ?? "Sem dado";
                        return (
                          <div
                            key={item.id}
                            className={
                              "flex items-baseline justify-between gap-3 py-2 " +
                              (item.id === indicador.id ? "font-semibold" : "")
                            }
                          >
                            <dt className="min-w-0 text-muted-foreground">{item.rotulo}</dt>
                            <dd className="shrink-0 text-right font-numeric tabular-nums">
                              {texto}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button asChild size="sm">
                        <Link to="/municipios/$id" params={{ id: municipioPathParam(cidade) }}>
                          Ver a cidade
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setSelecionado(null)}>
                        Limpar
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {uf ? (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">
                      Cidades de {UF_NOME[uf] ?? uf}, do maior para o menor
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="max-h-[520px] space-y-0.5 overflow-y-auto pr-1 text-sm">
                    {doEstado.map((m, i) => {
                      const ativo = m.id === selecionado;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={ativo}
                          onClick={() => setSelecionado(ativo ? null : m.id)}
                          className={
                            "grid w-full grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted " +
                            (ativo ? "bg-accent" : "")
                          }
                        >
                          <span className="font-numeric text-xs text-muted-foreground">
                            {i + 1}º
                          </span>
                          <span className="truncate">{m.nome}</span>
                          <span className="font-numeric text-xs font-semibold tabular-nums">
                            {classificacao.textos.get(m.id)}
                          </span>
                        </button>
                      );
                    })}
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">
                      {indicador.tipo === "faixas"
                        ? `Cidades ${indicador.resumo}, por estado`
                        : "Cidade típica de cada estado (mediana)"}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="max-h-[520px] space-y-0.5 overflow-y-auto pr-1 text-sm">
                    {estados.map((linha, i) => {
                      const topo = estados[0]?.valor || 1;
                      return (
                        <button
                          key={linha.uf}
                          type="button"
                          onClick={() => {
                            mudar({ uf: linha.uf, cid: null });
                          }}
                          className="grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted"
                        >
                          <span className="font-numeric text-xs text-muted-foreground">
                            {i + 1}º
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium">
                              {UF_NOME[linha.uf] ?? linha.uf}
                            </span>
                            <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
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
