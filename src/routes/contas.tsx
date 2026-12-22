import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { z } from "zod";
import { AlertOctagon, Building, Scale, Users, Wallet } from "lucide-react";

import { TabelaMunicipios, type ColunaMunicipio } from "@/components/contas/tabela-municipios";
import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { ExportCsvButton } from "@/components/export-csv-button";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { SegmentedControl } from "@/components/segmented-control";
import { SeverityBadge } from "@/components/severity-badge";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMunicipiosData } from "@/hooks/use-observa-data";
import { contagensContas, LIMITE_PESSOAL_MUNICIPIO, temContas } from "@/lib/contas";
import { baixarCsv } from "@/lib/csv";
import { formatNum, formatReais } from "@/lib/format";
import type { Municipio } from "@/lib/observa-data";

export const Route = createFileRoute("/contas")({
  head: () => ({
    meta: [
      { title: "Quem gasta mais do que arrecada — Bem-te-vi" },
      {
        name: "description",
        content:
          "Municípios que gastaram mais do que arrecadaram, que não pagam a própria estrutura, com caixa no vermelho ou salários acima do limite da LRF. Dados do Tesouro Nacional.",
      },
    ],
  }),
  // Filtro e lista vão para o endereço: dá para mandar o link de "AM, salários acima do limite".
  validateSearch: z.object({
    uf: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional()
      .catch(undefined),
    lista: z.enum(["deficit", "estrutura", "caixa", "pessoal"]).optional().catch(undefined),
  }),
  component: ContasPage,
});

type Lista = "deficit" | "estrutura" | "caixa" | "pessoal";

const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const mi = (v: number) => formatReais(v * 1e6);

const LISTAS: Record<
  Lista,
  {
    rotulo: string;
    explicacao: string;
    filtro: (m: Municipio) => boolean;
    ordem: (a: Municipio, b: Municipio) => number;
    colunas: ColunaMunicipio[];
  }
> = {
  deficit: {
    rotulo: "Gastou mais do que arrecadou",
    explicacao:
      "Despesa empenhada maior que a receita no último balanço entregue. Ordenado pelo rombo em proporção da receita. Um ano no vermelho pode ser obra paga com dinheiro guardado; vários anos seguidos é sinal de problema.",
    filtro: (m) => m.receita > 0 && m.despesa > m.receita,
    ordem: (a, b) => (b.despesa - b.receita) / b.receita - (a.despesa - a.receita) / a.receita,
    colunas: [
      {
        titulo: "Gastou a mais",
        alinhar: "direita",
        num: (m) => m.despesa - m.receita,
        valor: (m) => mi(m.despesa - m.receita),
      },
      {
        titulo: "% da receita",
        alinhar: "direita",
        num: (m) => (m.despesa - m.receita) / m.receita,
        valor: (m) => pct(((m.despesa - m.receita) / m.receita) * 100),
      },
      {
        titulo: "Anos no vermelho",
        num: (m) => m.deficitAnos ?? null,
        valor: (m) => (
          <span className="inline-flex items-center gap-2">
            <span className="tabular-nums">
              {m.deficitAnos} de {m.anosDca}
            </span>
            {(m.deficitAnos ?? 0) >= 3 && <SeverityBadge level="Crítico" />}
          </span>
        ),
      },
    ],
  },
  estrutura: {
    rotulo: "Não paga a própria estrutura",
    explicacao:
      "O que a prefeitura arrecada sozinha (IPTU, ISS, taxas) não cobre o custo da câmara de vereadores e da administração. O resto da cidade depende inteiro de repasses.",
    filtro: (m) => m.coberturaEstrutura != null && m.coberturaEstrutura < 1,
    ordem: (a, b) => (a.coberturaEstrutura ?? 0) - (b.coberturaEstrutura ?? 0),
    colunas: [
      {
        titulo: "Arrecadação própria cobre",
        alinhar: "direita",
        num: (m) => m.coberturaEstrutura ?? null,
        valor: (m) => pct((m.coberturaEstrutura ?? 0) * 100),
      },
      {
        titulo: "Vem de fora",
        alinhar: "direita",
        num: (m) => m.dependencia ?? null,
        valor: (m) => (m.dependencia == null ? "—" : pct(m.dependencia)),
      },
    ],
  },
  caixa: {
    rotulo: "Caixa no vermelho",
    explicacao:
      "Fechou o ano com mais contas a pagar do que dinheiro livre em caixa (relatório de gestão fiscal do 3º quadrimestre ou 2º semestre). Ordenado pelo tamanho do buraco por habitante.",
    filtro: (m) => (m.caixaLivre ?? 0) < 0,
    ordem: (a, b) => (a.caixaLivre ?? 0) / a.populacao - (b.caixaLivre ?? 0) / b.populacao,
    colunas: [
      {
        titulo: "Falta em caixa",
        alinhar: "direita",
        num: (m) => -(m.caixaLivre ?? 0),
        valor: (m) => mi(-(m.caixaLivre ?? 0)),
      },
      {
        titulo: "Por habitante",
        alinhar: "direita",
        num: (m) => -(m.caixaLivre ?? 0) / Math.max(1, m.populacao),
        valor: (m) => formatReais((-(m.caixaLivre ?? 0) * 1e6) / Math.max(1, m.populacao)),
      },
    ],
  },
  pessoal: {
    rotulo: "Salários acima do limite",
    explicacao: `A Lei de Responsabilidade Fiscal limita o gasto da prefeitura com pessoal a ${LIMITE_PESSOAL_MUNICIPIO}% da receita corrente líquida.`,
    filtro: (m) => (m.pessoalPct ?? 0) > LIMITE_PESSOAL_MUNICIPIO,
    ordem: (a, b) => (b.pessoalPct ?? 0) - (a.pessoalPct ?? 0),
    colunas: [
      {
        titulo: "Gasto com pessoal",
        alinhar: "direita",
        num: (m) => m.pessoalPct ?? null,
        valor: (m) => pct(m.pessoalPct ?? 0),
      },
      { titulo: "Nota CAPAG", valor: (m) => m.capag ?? "—" },
    ],
  },
};

function ContasPage() {
  const { data: municipios, error, isLoading, retry, source } = useMunicipiosData();
  const anoAnterior = Boolean(source.fiscalYears && source.fiscalYear !== source.fiscalYears[0]);
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();
  const lista: Lista = busca.lista ?? "deficit";
  const uf = busca.uf ?? "todas";
  const setLista = (l: Lista) =>
    navigate({ search: (s) => ({ ...s, lista: l === "deficit" ? undefined : l }), replace: true });
  const setUf = (u: string) =>
    navigate({ search: (s) => ({ ...s, uf: u === "todas" ? undefined : u }), replace: true });

  const comContas = useMemo(() => municipios.filter(temContas), [municipios]);
  const ufs = useMemo(() => Array.from(new Set(comContas.map((m) => m.uf))).sort(), [comContas]);
  const doRecorte = useMemo(
    () => (uf === "todas" ? comContas : comContas.filter((m) => m.uf === uf)),
    [comContas, uf],
  );
  const c = useMemo(() => contagensContas(doRecorte), [doRecorte]);
  const anteriores = useMemo(
    () => doRecorte.filter((m) => source.fiscalYear && m.exercicio !== source.fiscalYear).length,
    [doRecorte, source.fiscalYear],
  );
  const atual = LISTAS[lista];
  const linhas = useMemo(
    () => doRecorte.filter(atual.filtro).sort(atual.ordem),
    [atual, doRecorte],
  );
  const parte = (n: number) =>
    c.comDados ? `${Math.round((n / c.comDados) * 100)}% das cidades` : "";

  const exportarCsv = () => {
    const sufixoUf = uf === "todas" ? "brasil" : uf.toLowerCase();
    baixarCsv(
      `bemtevi-contas-${lista}-${sufixoUf}.csv`,
      [
        { header: "Código IBGE", value: (m) => m.codigoIbge ?? m.id },
        { header: "Município", value: (m) => m.nome },
        { header: "UF", value: (m) => m.uf },
        { header: "População", value: (m) => m.populacao },
        { header: "Exercício", value: (m) => m.exercicio },
        { header: "Receita (R$ milhões)", value: (m) => Number(m.receita.toFixed(3)) },
        { header: "Despesa (R$ milhões)", value: (m) => Number(m.despesa.toFixed(3)) },
        {
          header: "Déficit (R$ milhões)",
          value: (m) => Number(Math.max(0, m.despesa - m.receita).toFixed(3)),
        },
        { header: "Anos no vermelho", value: (m) => m.deficitAnos ?? "" },
        {
          header: "Cobertura estrutura (%)",
          value: (m) =>
            m.coberturaEstrutura != null ? Number((m.coberturaEstrutura * 100).toFixed(1)) : "",
        },
        {
          header: "Dependência de fora (%)",
          value: (m) => (m.dependencia != null ? Number(m.dependencia.toFixed(1)) : ""),
        },
        {
          header: "Caixa livre (R$ milhões)",
          value: (m) => (m.caixaLivre != null ? Number(m.caixaLivre.toFixed(3)) : ""),
        },
        {
          header: "Gasto com pessoal (%)",
          value: (m) => (m.pessoalPct != null ? Number(m.pessoalPct.toFixed(1)) : ""),
        },
        { header: "Nota CAPAG", value: (m) => m.capag ?? "" },
      ],
      linhas,
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Quem gasta mais do que arrecada"
        description="As contas das prefeituras pelo balanço anual, pelo relatório de gestão fiscal e pela nota do Tesouro Nacional."
        actions={
          !isLoading && !error && comContas.length > 0 ? (
            <ExportCsvButton
              onClick={exportarCsv}
              count={linhas.length}
              disabled={linhas.length === 0}
            />
          ) : undefined
        }
      />
      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={8} />}
      {error && (
        <ErrorState
          title="Falha ao carregar"
          description="Não foi possível carregar os municípios."
          onRetry={retry}
        />
      )}
      {!isLoading && !error && comContas.length === 0 && (
        <EmptyState
          title="Contas ainda não publicadas"
          description="Os dados do semáforo fiscal chegam na próxima atualização da base pública."
        />
      )}

      {!isLoading && !error && comContas.length > 0 && (
        <>
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-muted-foreground">
              {formatNum(c.comDados)} municípios com balanço entregue
              {uf === "todas" ? " no Brasil" : ` em ${uf}`}, contados pelo último balanço de cada um
              {source.fiscalYear && anteriores > 0
                ? `: ${formatNum(c.comDados - anteriores)} de ${source.fiscalYear} e ${formatNum(anteriores)} de anos anteriores, que ainda não entregaram o de ${source.fiscalYear}.`
                : "."}
            </p>
            <Select value={uf} onValueChange={setUf}>
              <SelectTrigger className="h-10 w-full md:h-9 md:w-44" aria-label="Filtrar por estado">
                <SelectValue placeholder="UF" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Brasil inteiro</SelectItem>
                {ufs.map((u) => (
                  <SelectItem key={u} value={u}>
                    {u}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Card>

          {anoAnterior && (
            <p className="rounded-lg border border-highlight/25 bg-highlight/8 p-3 text-sm text-foreground">
              Você está vendo {source.fiscalYear}. Caixa, salários e nota do Tesouro só estão
              carregados para {source.fiscalYears?.[0]}, o ano mais recente.
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Gastaram mais do que arrecadaram"
              value={formatNum(c.deficitUltimoAno)}
              hint={`${parte(c.deficitUltimoAno)} no último balanço. À parte: ${formatNum(c.deficitCronico)} ficaram no vermelho em 3 anos ou mais da série, mesmo que não no último.`}
              icon={Scale}
            />
            <KpiCard
              label="Não pagam a própria estrutura"
              value={formatNum(c.naoSustentam)}
              hint={parte(c.naoSustentam)}
              icon={Building}
            />
            <KpiCard
              label="Caixa no vermelho"
              value={anoAnterior ? "—" : formatNum(c.caixaNegativo)}
              hint={anoAnterior ? `só em ${source.fiscalYears?.[0]}` : parte(c.caixaNegativo)}
              icon={Wallet}
            />
            <KpiCard
              label="Salários acima do limite"
              value={anoAnterior ? "—" : formatNum(c.pessoalAcimaLimite)}
              hint={
                anoAnterior
                  ? `só em ${source.fiscalYears?.[0]}`
                  : `${formatNum(c.capagCD)} com nota C ou D do Tesouro`
              }
              icon={Users}
            />
          </div>

          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel="Escolha a lista"
              value={lista}
              onChange={setLista}
              options={(Object.keys(LISTAS) as Lista[]).map((k) => ({
                value: k,
                label: LISTAS[k].rotulo,
              }))}
              className="self-start"
            />
            <p className="flex max-w-3xl gap-2 text-sm leading-relaxed text-muted-foreground">
              <AlertOctagon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              {atual.explicacao}
            </p>
            <TabelaMunicipios key={`${lista}-${uf}`} linhas={linhas} colunas={atual.colunas} />
          </div>
        </>
      )}
    </div>
  );
}
