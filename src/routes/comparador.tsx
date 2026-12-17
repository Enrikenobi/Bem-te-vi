import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Building2, CircleDollarSign, Landmark, ShieldCheck } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  SERIES_COLORS,
  chartAxis,
  chartGrid,
  chartLegend,
  chartTooltip,
  formatAxisNumber,
} from "@/components/charts/chart-theme";

import { ChartCard } from "@/components/chart-card";
import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { SeverityBadge } from "@/components/severity-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { MunicipioPicker } from "@/components/municipio-picker";
import { useMunicipalFinanceData } from "@/hooks/use-observa-data";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getMunicipioAnalytics, getScoreLabel } from "@/lib/analytics";
import {
  formatBRL,
  formatNum,
  type ContratoMunicipal,
  type DespesaMunicipal,
  type Municipio,
  type ReceitaMunicipal,
} from "@/lib/observa-data";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/comparador")({
  head: () => ({
    meta: [
      { title: "Comparador — Bem-te-vi" },
      {
        name: "description",
        content: "Compare indicadores fiscais e sociais entre municípios brasileiros.",
      },
    ],
  }),
  component: ComparadorPage,
});

const colors = SERIES_COLORS;

function buildComparisonColumn(
  municipio: Municipio,
  index: number,
  domain: {
    contratos: ContratoMunicipal[];
    despesas: DespesaMunicipal[];
    receitas: ReceitaMunicipal[];
  },
) {
  const receitas = domain.receitas.filter((receita) => receita.municipioId === municipio.id);
  const despesas = domain.despesas.filter((despesa) => despesa.municipioId === municipio.id);
  const contratos = domain.contratos.filter((contrato) => contrato.municipioId === municipio.id);
  const analytics = getMunicipioAnalytics(municipio, { receitas });
  const fpm = receitas.find((receita) => receita.origem === "FPM")?.valor ?? 0;
  const educacao = despesas.find((despesa) => despesa.funcao === "Educação")?.valor ?? 0;
  const saude = despesas.find((despesa) => despesa.funcao === "Saúde")?.valor ?? 0;
  const contratoTotal = contratos.reduce((sum, contrato) => sum + contrato.valor, 0);

  return {
    municipio,
    analytics,
    receitas,
    despesas,
    contratos,
    color: colors[index],
    fpm,
    educacao,
    saude,
    contratoTotal,
  };
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function ComparadorPage() {
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const { data, error, isLoading, retry, source } = useMunicipalFinanceData();
  const { contratosMunicipais, despesasMunicipais, municipios, receitasMunicipais } = data;
  // Até a pessoa escolher, compara as três maiores cidades da base.
  const padrao = useMemo(
    () =>
      [...municipios]
        .sort((x, y) => y.populacao - x.populacao)
        .slice(0, 3)
        .map((m) => m.id),
    [municipios],
  );
  const [a, b, c] = [0, 1, 2].map((i) => escolhidos[i] ?? padrao[i] ?? "");
  const escolher = (index: number) => (id: string) =>
    setEscolhidos(() => {
      const next = [a, b, c];
      next[index] = id;
      return next;
    });

  const selected = useMemo(() => {
    return [a, b, c]
      .map((id) => municipios.find((m) => m.id === id))
      .filter((m): m is Municipio => Boolean(m))
      .map((municipio, index) =>
        buildComparisonColumn(municipio, index, {
          contratos: contratosMunicipais,
          despesas: despesasMunicipais,
          receitas: receitasMunicipais,
        }),
      );
  }, [a, b, c, contratosMunicipais, despesasMunicipais, municipios, receitasMunicipais]);

  // Eixo sem dado em todas as cidades escolhidas (ex.: educação e saúde nos dados reais, que
  // ainda não têm fonte oficial) sai do gráfico em vez de virar zero.
  const radarAxes: Array<{ axis: string; get: (col: (typeof selected)[number]) => number | null }> =
    [
      { axis: "Score", get: (col) => col.analytics.score },
      { axis: "Fiscal", get: (col) => col.analytics.scoreBreakdown.gestaoFiscal },
      { axis: "Autossuficiência", get: (col) => Math.round(col.analytics.autossuficiencia * 100) },
      { axis: "Educação", get: (col) => col.analytics.scoreBreakdown.educacao },
      { axis: "Saúde", get: (col) => col.analytics.scoreBreakdown.saude },
      { axis: "Transparência", get: (col) => col.municipio.transparencia },
    ];
  const radarData = radarAxes
    .filter(({ get }) => selected.some((col) => get(col) !== null))
    .map(({ axis, get }) => ({
      axis,
      A: selected[0] ? get(selected[0]) : null,
      B: selected[1] ? get(selected[1]) : null,
      C: selected[2] ? get(selected[2]) : null,
    }));

  const barData = selected.map((col) => ({
    municipio: `${col.municipio.nome}/${col.municipio.uf}`,
    receita: col.municipio.receita,
    despesa: col.municipio.despesa,
    fpm: col.fpm,
  }));

  const rows = [
    { label: "UF", get: (col: (typeof selected)[number]) => col.municipio.uf },
    { label: "Região", get: (col: (typeof selected)[number]) => col.analytics.regiao },
    {
      label: "População",
      get: (col: (typeof selected)[number]) => formatNum(col.municipio.populacao),
    },
    { label: "Porte", get: (col: (typeof selected)[number]) => col.municipio.porte },
    {
      label: "Score",
      get: (col: (typeof selected)[number]) =>
        col.analytics.score === null
          ? "Ainda sem dado oficial"
          : `${col.analytics.score} · ${getScoreLabel(col.analytics.score)}`,
    },
    {
      label: "Dependência fiscal",
      get: (col: (typeof selected)[number]) =>
        `${formatPercent(col.analytics.dependenciaFiscal)} · ${col.analytics.dependenciaFiscalLabel}`,
    },
    {
      label: "Autossuficiência",
      get: (col: (typeof selected)[number]) =>
        `${formatPercent(col.analytics.autossuficiencia)} · ${col.analytics.autossuficienciaLabel}`,
    },
    {
      label: "Receita total",
      get: (col: (typeof selected)[number]) => formatBRL(col.municipio.receita),
    },
    {
      label: "Despesa total",
      get: (col: (typeof selected)[number]) => formatBRL(col.municipio.despesa),
    },
    { label: "FPM", get: (col: (typeof selected)[number]) => formatBRL(col.fpm) },
    { label: "Educação", get: (col: (typeof selected)[number]) => formatBRL(col.educacao) },
    { label: "Saúde", get: (col: (typeof selected)[number]) => formatBRL(col.saude) },
    { label: "Contratos", get: (col: (typeof selected)[number]) => formatBRL(col.contratoTotal) },
    { label: "Alertas", get: (col: (typeof selected)[number]) => col.analytics.alerts.length },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Comparador"
        description="Compare municípios por finanças, dependência de repasses, alertas e contratos."
      />

      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={6} />}

      {error && (
        <ErrorState
          title="Falha ao carregar comparador"
          description="Não foi possível carregar os municípios para comparação."
          onRetry={retry}
        />
      )}

      {!isLoading && !error && municipios.length === 0 && (
        <EmptyState
          title="Nenhum município disponível"
          description="A base carregada não retornou municípios para comparar."
        />
      )}

      {!isLoading && !error && municipios.length > 0 && (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <MunicipioPicker
              municipios={municipios}
              value={a}
              onChange={escolher(0)}
              className="w-full"
            />
            <MunicipioPicker
              municipios={municipios}
              value={b}
              onChange={escolher(1)}
              className="w-full"
            />
            <MunicipioPicker
              municipios={municipios}
              value={c}
              onChange={escolher(2)}
              className="w-full"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {selected.map((col) => (
              <Card key={col.municipio.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-display text-lg font-semibold">
                      {col.municipio.nome}
                      <span className="ml-1 text-xs text-muted-foreground">
                        /{col.municipio.uf}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {col.analytics.regiao} · {col.municipio.porte}
                    </div>
                  </div>
                  {col.analytics.score !== null && (
                    <Badge variant="secondary" className="tabular-nums">
                      {col.analytics.score}
                    </Badge>
                  )}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-muted/50 p-3">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Landmark aria-hidden className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>Dependência</span>
                    </div>
                    <div className="mt-1 font-numeric text-xl font-bold text-primary">
                      {formatPercent(col.analytics.dependenciaFiscal)}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {col.analytics.dependenciaFiscalLabel}
                    </div>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CircleDollarSign aria-hidden className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>Autossuf.</span>
                    </div>
                    <div className="mt-1 font-numeric text-xl font-bold text-primary">
                      {formatPercent(col.analytics.autossuficiencia)}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {col.analytics.autossuficienciaLabel}
                    </div>
                  </div>
                </div>
                {col.analytics.score !== null && (
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Score Municipal</span>
                      <span className="font-medium tabular-nums">{col.analytics.score}</span>
                    </div>
                    <Progress value={col.analytics.score} />
                  </div>
                )}
                <Button asChild variant="outline" size="sm" className="mt-4 w-full">
                  <Link to="/municipios/$id" params={{ id: municipioPathParam(col.municipio) }}>
                    Abrir perfil
                  </Link>
                </Button>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <Card className="overflow-hidden p-0">
              <ul className="divide-y divide-border md:hidden">
                {rows.map((row) => (
                  <li key={row.label} className="flex flex-col gap-2 px-4 py-3">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {row.label}
                    </div>
                    <dl className="flex flex-col gap-1 text-sm">
                      {selected.map((col) => (
                        <div
                          key={col.municipio.id}
                          className="flex items-baseline justify-between gap-3"
                        >
                          <dt className="min-w-0 truncate font-medium" style={{ color: col.color }}>
                            {col.municipio.nome}/{col.municipio.uf}
                          </dt>
                          <dd className="shrink-0 text-right font-medium tabular-nums">
                            {row.get(col)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Indicador</TableHead>
                      {selected.map((col) => (
                        <TableHead key={col.municipio.id} className="text-xs">
                          <span className="block font-display text-sm" style={{ color: col.color }}>
                            {col.municipio.nome}
                          </span>
                          <span className="text-[10px] font-normal text-muted-foreground">
                            /{col.municipio.uf}
                          </span>
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.label}>
                        <TableCell className="text-xs text-muted-foreground">{row.label}</TableCell>
                        {selected.map((col) => (
                          <TableCell key={col.municipio.id} className="font-medium tabular-nums">
                            {row.get(col)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="font-display text-lg">Perfil comparado</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80 w-full">
                  <ResponsiveContainer>
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="var(--chart-grid)" />
                      <PolarAngleAxis
                        dataKey="axis"
                        tick={{ fontSize: 11, fill: "var(--chart-axis)" }}
                      />
                      <PolarRadiusAxis tick={false} axisLine={false} angle={90} domain={[0, 100]} />
                      <Radar
                        name={selected[0]?.municipio.nome ?? "A"}
                        dataKey="A"
                        stroke={colors[0]}
                        fill={colors[0]}
                        fillOpacity={0.08}
                        strokeWidth={2}
                      />
                      <Radar
                        name={selected[1]?.municipio.nome ?? "B"}
                        dataKey="B"
                        stroke={colors[1]}
                        fill={colors[1]}
                        fillOpacity={0.08}
                        strokeWidth={2}
                      />
                      <Radar
                        name={selected[2]?.municipio.nome ?? "C"}
                        dataKey="C"
                        stroke={colors[2]}
                        fill={colors[2]}
                        fillOpacity={0.08}
                        strokeWidth={2}
                      />
                      <Legend {...chartLegend} />
                      <Tooltip {...chartTooltip} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          <ChartCard
            title="Receita, despesa e FPM"
            description="Comparação fiscal direta entre municípios selecionados"
          >
            <div className="h-80 w-full">
              <ResponsiveContainer>
                <BarChart
                  data={barData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  barGap={2}
                  barCategoryGap="24%"
                >
                  <CartesianGrid {...chartGrid} />
                  <XAxis {...chartAxis} dataKey="municipio" />
                  <YAxis {...chartAxis} width={64} tickFormatter={formatAxisNumber} />
                  <Tooltip formatter={(value) => formatBRL(Number(value))} {...chartTooltip} />
                  <Legend {...chartLegend} />
                  <Bar
                    dataKey="receita"
                    name="Receita"
                    fill="var(--chart-1)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="despesa"
                    name="Despesa"
                    fill="var(--chart-2)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar dataKey="fpm" name="FPM" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Alertas comparados"
            description="Principais eventos gerados pelo motor analítico para cada município"
          >
            <div className="grid gap-3 md:grid-cols-3">
              {selected.map((col) => (
                <Card key={col.municipio.id} className="p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="font-display text-sm font-semibold">{col.municipio.nome}</div>
                    <Badge variant="secondary">{col.analytics.alerts.length}</Badge>
                  </div>
                  <div className="space-y-2">
                    {col.analytics.alerts.slice(0, 3).map((alert) => (
                      <div key={alert.id} className="rounded-md border border-border p-2">
                        <div className="mb-1 flex items-center gap-2">
                          <SeverityBadge level={alert.level} />
                          <span className="text-[10px] text-muted-foreground">{alert.source}</span>
                        </div>
                        <div className="text-sm font-medium">{alert.title}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {alert.description}
                        </div>
                      </div>
                    ))}
                    {col.analytics.alerts.length === 0 && (
                      <div className="flex items-center gap-2 rounded-md border border-border p-3 text-sm text-muted-foreground">
                        <ShieldCheck className="h-4 w-4 text-success" />
                        Nenhum alerta ativo.
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          </ChartCard>

          <ChartCard
            title="Contratos e concentração"
            description="Volume contratado e quantidade de contratos vinculados"
          >
            <div className="grid gap-3 md:grid-cols-3">
              {selected.map((col) => (
                <Card key={col.municipio.id} className="p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    <div className="font-display text-sm font-semibold">{col.municipio.nome}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <div className="text-xs text-muted-foreground">Total contratado</div>
                      <div className="font-medium tabular-nums">{formatBRL(col.contratoTotal)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Contratos</div>
                      <div className="font-medium tabular-nums">{col.contratos.length}</div>
                    </div>
                  </div>
                  <div className="mt-3 space-y-2">
                    {col.contratos.slice(0, 2).map((contrato) => (
                      <div key={contrato.id} className="rounded-md bg-muted/40 p-2 text-xs">
                        <div className="font-medium line-clamp-1">{contrato.fornecedor}</div>
                        <div className="text-muted-foreground line-clamp-1">{contrato.objeto}</div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="tabular-nums">{formatBRL(contrato.valor)}</span>
                          <span>{contrato.riscoConcentracao}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          </ChartCard>
        </>
      )}
    </div>
  );
}
