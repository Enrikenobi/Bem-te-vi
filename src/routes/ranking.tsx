import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Medal, Trophy } from "lucide-react";

import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useMunicipiosData, useReceitasByMunicipio } from "@/hooks/use-observa-data";
import { getMunicipioAnalytics, type MunicipioAnalytics } from "@/lib/analytics";
import { formatBRL, type Municipio } from "@/lib/observa-data";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/ranking")({
  head: () => ({
    meta: [
      { title: "Ranking Nacional — Bem-te-vi" },
      {
        name: "description",
        content:
          "Classificação nacional dos municípios por transparência, eficiência fiscal e indicadores sociais.",
      },
    ],
  }),
  component: RankingPage,
});

function RankingPage() {
  const [ind, setInd] = useState<RankingMetricKey>("score");
  const [scope, setScope] = useState<RankingScope>("nacional");
  const [uf, setUf] = useState("todas");
  const [regiao, setRegiao] = useState("todas");
  const { data: municipios, error, isLoading, retry, source } = useMunicipiosData();
  const receitasByMunicipio = useReceitasByMunicipio();

  const allAnalytics = useMemo(
    () =>
      municipios.map((municipio) => ({
        municipio,
        analytics: getMunicipioAnalytics(municipio, { receitasByMunicipio }),
      })),
    [municipios, receitasByMunicipio],
  );
  // Indicador sem dado em nenhuma cidade (score, educação, saúde e eficiência nos dados reais,
  // que ainda não têm fonte oficial) sai da lista em vez de aparecer com número inventado.
  const availableMetrics = useMemo(() => {
    const list = rankingMetrics.filter((metric) =>
      allAnalytics.some(
        ({ municipio, analytics }) =>
          getRankingMetricValue(municipio, analytics, metric.key) !== null,
      ),
    );
    return list.length ? list : [...rankingMetrics];
  }, [allAnalytics]);
  const activeMetric = availableMetrics.find((metric) => metric.key === ind) ?? availableMetrics[0];
  const metricKey = activeMetric.key;
  const temScore = allAnalytics.some(({ analytics }) => analytics.score !== null);

  const rankingRows = useMemo(() => {
    return allAnalytics
      .map((row) => ({
        ...row,
        value: getRankingMetricValue(row.municipio, row.analytics, metricKey),
      }))
      .filter((row): row is typeof row & { value: number } => row.value !== null);
  }, [allAnalytics, metricKey]);

  const ufs = Array.from(new Set(municipios.map((m) => m.uf))).sort();
  const regioes = Array.from(new Set(rankingRows.map((row) => row.analytics.regiao))).sort();

  const filtered = useMemo(() => {
    return rankingRows
      .filter((row) => scope !== "estadual" || uf === "todas" || row.municipio.uf === uf)
      .filter(
        (row) => scope !== "regional" || regiao === "todas" || row.analytics.regiao === regiao,
      )
      .sort((a, b) => b.value - a.value)
      .slice(0, 30);
  }, [rankingRows, regiao, scope, uf]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Ranking Nacional"
        description="Classificação dos municípios por indicadores fiscais, transparência e dependência de transferências."
      />

      <DataFreshness source={source} onRetry={retry} />

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
          <Select value={scope} onValueChange={(v) => setScope(v as RankingScope)}>
            <SelectTrigger aria-label="Escopo do ranking" className="h-10 w-full md:h-9 lg:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="nacional">Nacional</SelectItem>
              <SelectItem value="estadual">Estadual</SelectItem>
              <SelectItem value="regional">Regional</SelectItem>
            </SelectContent>
          </Select>
          {scope === "estadual" && (
            <Select value={uf} onValueChange={setUf}>
              <SelectTrigger aria-label="Filtrar por UF" className="h-10 w-full md:h-9 lg:w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as UFs</SelectItem>
                {ufs.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {scope === "regional" && (
            <Select value={regiao} onValueChange={setRegiao}>
              <SelectTrigger aria-label="Filtrar por região" className="h-10 w-full md:h-9 lg:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as regiões</SelectItem>
                {regioes.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={metricKey} onValueChange={(v) => setInd(v as RankingMetricKey)}>
            <SelectTrigger aria-label="Indicador do ranking" className="h-10 w-full md:h-9 lg:w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableMetrics.map((i) => (
                <SelectItem key={i.key} value={i.key}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {isLoading && <DataSkeleton rows={6} />}

      {error && (
        <ErrorState
          title="Falha ao carregar ranking"
          description="Não foi possível carregar os municípios para classificação."
          onRetry={retry}
        />
      )}

      {!isLoading && !error && filtered.length === 0 && (
        <EmptyState
          title="Nenhum município no ranking"
          description="Altere escopo, UF, região ou indicador para recalcular a classificação."
        />
      )}

      {!isLoading && !error && filtered.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {filtered.slice(0, 3).map((row, i) => {
              const m = row.municipio;
              const colors = [
                "bg-[color:oklch(0.85_0.13_85)]",
                "bg-[color:oklch(0.82_0.02_240)]",
                "bg-[color:oklch(0.65_0.1_45)]",
              ];
              const Icon = i === 0 ? Trophy : Medal;
              return (
                <Card key={m.id} className="p-5">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-12 w-12 items-center justify-center rounded-full ${colors[i]} text-white`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="text-xs uppercase tracking-wider text-muted-foreground">
                        #{i + 1}
                      </div>
                      <div className="font-display text-lg font-semibold">
                        {m.nome}
                        <span className="ml-1 text-xs font-normal text-muted-foreground">
                          /{m.uf}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">{row.analytics.regiao}</div>
                    </div>
                    <div className="ml-auto font-numeric text-2xl font-semibold tabular-nums text-primary">
                      {formatRankingMetricValue(row.value, activeMetric)}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="overflow-hidden p-0">
            <ol className="divide-y divide-border md:hidden">
              {filtered.map((row, i) => (
                <li key={row.municipio.id}>
                  <Link
                    to="/municipios/$id"
                    params={{ id: municipioPathParam(row.municipio) }}
                    className="flex items-center gap-3 px-4 py-3 active:bg-muted/60"
                  >
                    <span className="w-8 shrink-0 font-numeric text-sm font-semibold tabular-nums text-primary">
                      #{i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[0.9375rem] font-semibold text-foreground">
                        {row.municipio.nome}
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                          {row.municipio.uf}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {row.analytics.regiao} · {row.municipio.porte}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-numeric text-sm font-bold tabular-nums text-primary">
                        {formatRankingMetricValue(row.value, activeMetric)}
                      </div>
                      {temScore && metricKey !== "score" && (
                        <div className="text-[11px] tabular-nums text-muted-foreground">
                          Score {row.analytics.score ?? "—"}
                        </div>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ol>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs w-16">Posição</TableHead>
                    <TableHead className="text-xs">Município</TableHead>
                    <TableHead className="text-xs">UF</TableHead>
                    <TableHead className="text-xs">Região</TableHead>
                    <TableHead className="text-xs">Porte</TableHead>
                    <TableHead className="text-xs text-right">{activeMetric.label}</TableHead>
                    {temScore && metricKey !== "score" && (
                      <TableHead className="text-xs text-right">Score</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((row, i) => (
                    <TableRow key={row.municipio.id}>
                      <TableCell className="font-numeric font-semibold text-primary tabular-nums">
                        #{i + 1}
                      </TableCell>
                      <TableCell className="font-medium">
                        <Link
                          to="/municipios/$id"
                          params={{ id: municipioPathParam(row.municipio) }}
                          className="text-primary underline-offset-4 hover:underline"
                        >
                          {row.municipio.nome}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{row.municipio.uf}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.analytics.regiao}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.municipio.porte}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {formatRankingMetricValue(row.value, activeMetric)}
                      </TableCell>
                      {temScore && metricKey !== "score" && (
                        <TableCell className="text-right tabular-nums font-medium">
                          {row.analytics.score ?? "—"}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

type RankingScope = "nacional" | "estadual" | "regional";

const rankingMetrics = [
  { key: "score", label: "Score Municipal", unit: "score" },
  { key: "gestaoFiscal", label: "Gestão Fiscal", unit: "score" },
  { key: "educacao", label: "Educação", unit: "score" },
  { key: "saude", label: "Saúde", unit: "score" },
  { key: "transparencia", label: "Transparência", unit: "score" },
  { key: "eficiencia", label: "Eficiência", unit: "score" },
  { key: "autossuficiencia", label: "Autossuficiência", unit: "percent" },
  { key: "baixaDependenciaFiscal", label: "Menor Dependência Fiscal", unit: "percent" },
  { key: "receitaPerCapita", label: "Receita per capita", unit: "currency" },
] as const;

type RankingMetric = (typeof rankingMetrics)[number];
type RankingMetricKey = RankingMetric["key"];

// null quando o indicador não tem dado para o município (fica fora do ranking).
function getRankingMetricValue(
  municipio: Municipio,
  analytics: MunicipioAnalytics,
  metric: RankingMetricKey,
) {
  const values: Record<RankingMetricKey, number | null> = {
    score: analytics.score,
    gestaoFiscal: analytics.scoreBreakdown.gestaoFiscal,
    educacao: analytics.scoreBreakdown.educacao,
    saude: analytics.scoreBreakdown.saude,
    transparencia: municipio.transparencia,
    eficiencia: municipio.eficiencia,
    autossuficiencia: analytics.autossuficiencia,
    baixaDependenciaFiscal: 1 - analytics.dependenciaFiscal,
    receitaPerCapita: municipio.receitaPerCapita,
  };

  return values[metric];
}

function formatRankingMetricValue(value: number, metric: RankingMetric) {
  if (metric.unit === "currency") return formatBRL(value);
  if (metric.unit === "percent") return `${Math.round(value * 100)}%`;
  return String(Math.round(value));
}
