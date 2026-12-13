import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { BrazilMap, UF_NOME, UF_REGIAO, type MapDatum } from "@/components/brazil-map";
import { SegmentedControl } from "@/components/segmented-control";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getRegionalMetricValue, type GeoMetricKey } from "@/lib/analytics";

// Com dados reais alguns indicadores podem faltar (null): viram "sem dados" no mapa.
function metricValue(...args: Parameters<typeof getRegionalMetricValue>): number | null {
  const value = getRegionalMetricValue(...args) as number | null | undefined;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
import { useRegionalAnalyticsData, useStateAnalyticsData } from "@/hooks/use-observa-data";

export const Route = createFileRoute("/mapa")({
  head: () => ({
    meta: [
      { title: "Mapa Interativo — Bem-te-vi" },
      {
        name: "description",
        content: "Mapa do Brasil com os indicadores municipais por estado e por região.",
      },
    ],
  }),
  component: MapaPage,
});

const metricOptions = [
  { key: "score", label: "Score Municipal", suffix: "" },
  { key: "dependenciaFiscal", label: "Dependência (União, estado e Fundeb)", suffix: "%" },
  { key: "autossuficiencia", label: "Arrecadação própria", suffix: "%" },
  { key: "educacao", label: "Educação", suffix: "" },
  { key: "saude", label: "Saúde", suffix: "" },
  { key: "eficiencia", label: "Eficiência", suffix: "" },
  { key: "transparencia", label: "Transparência", suffix: "" },
  { key: "alertas", label: "Alertas", suffix: "" },
] as const satisfies ReadonlyArray<{ key: GeoMetricKey; label: string; suffix: string }>;

type Mode = "estados" | "regioes";

function MapaPage() {
  const [metricChoice, setMetric] = useState<GeoMetricKey>("score");
  const [mode, setMode] = useState<Mode>("estados");
  const [selected, setSelected] = useState<string | null>(null);
  const { data: regions, error, isLoading, retry, source } = useRegionalAnalyticsData();
  const { data: states } = useStateAnalyticsData();
  // Indicadores sem dado em nenhuma região (ex.: eficiência no snapshot real) saem da lista.
  const availableMetrics = metricOptions.filter((option) =>
    regions.some((region) => metricValue(region, option.key) !== null),
  );
  const selectedMetric =
    availableMetrics.find((item) => item.key === metricChoice) ??
    availableMetrics[0] ??
    metricOptions[0];
  const metric: GeoMetricKey = selectedMetric.key;
  const format = (v: number) => `${Math.round(v).toLocaleString("pt-BR")}${selectedMetric.suffix}`;

  const regionByName = new Map(regions.map((r) => [r.regiao, r]));
  const stateByUf = new Map(states.map((s) => [s.uf, s]));

  const mapData: Record<string, MapDatum | undefined> = Object.fromEntries(
    Object.keys(UF_REGIAO).map((uf) => {
      if (mode === "regioes") {
        const region = regionByName.get(UF_REGIAO[uf]);
        return [
          uf,
          region && metricValue(region, metric) !== null
            ? {
                value: metricValue(region, metric) as number,
                details: [
                  `Média da região ${region.regiao}`,
                  `${region.municipios} municípios monitorados`,
                ],
              }
            : undefined,
        ];
      }
      const state = stateByUf.get(uf);
      return [
        uf,
        state && metricValue(state, metric) !== null
          ? {
              value: metricValue(state, metric) as number,
              details: [
                `${state.municipios} ${state.municipios === 1 ? "município monitorado" : "municípios monitorados"}`,
                `${state.alertas} ${state.alertas === 1 ? "alerta" : "alertas"}`,
              ],
            }
          : undefined,
      ];
    }),
  );

  const rankingAll =
    mode === "regioes"
      ? regions.map((r) => ({
          key: r.regiao,
          label: r.regiao,
          value: metricValue(r, metric),
          sub: `${r.municipios} municípios · ${r.alertas} alertas`,
          ufs: Object.keys(UF_REGIAO).filter((uf) => UF_REGIAO[uf] === r.regiao),
        }))
      : states.map((s) => ({
          key: s.uf,
          label: `${UF_NOME[s.uf] ?? s.uf} (${s.uf})`,
          value: metricValue(s, metric),
          sub: `${UF_REGIAO[s.uf] ?? ""} · ${s.municipios} municípios`,
          ufs: [s.uf],
        }));
  const ranking = rankingAll
    .filter((r): r is typeof r & { value: number } => r.value !== null)
    .sort((a, b) => b.value - a.value);
  // Índices e percentuais vão de 0 a 100; alertas usam o maior valor como teto.
  const top = metric === "alertas" ? Math.max(...ranking.map((r) => r.value), 1) : 100;
  const average = ranking.reduce((sum, r) => sum + r.value, 0) / Math.max(ranking.length, 1);
  const selectedRow = selected
    ? ranking.find((r) => (mode === "regioes" ? r.ufs.includes(selected) : r.key === selected))
    : undefined;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Mapa Interativo"
        eyebrow="Indicadores municipais agregados por estado ou região"
        description="Passe o mouse (ou toque) em um estado para ver os números e clique para destacá-lo. Estados sem municípios na amostra aparecem hachurados."
      />

      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={5} />}

      {error && (
        <ErrorState
          title="Falha ao carregar mapa"
          description="Nao foi possivel carregar os indicadores regionais."
        />
      )}

      {!isLoading && !error && regions.length === 0 && (
        <EmptyState
          title="Nenhuma região disponível"
          description="A base carregada nao retornou agregacoes regionais."
        />
      )}

      {!isLoading && !error && regions.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <Card className="p-4 md:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <SegmentedControl
                ariaLabel="Agrupar o mapa por"
                value={mode}
                onChange={(v) => {
                  setMode(v);
                  setSelected(null);
                }}
                options={[
                  { value: "estados", label: "Estados" },
                  { value: "regioes", label: "Regiões" },
                ]}
              />
              <Select value={metric} onValueChange={(value) => setMetric(value as GeoMetricKey)}>
                <SelectTrigger className="h-9 w-[200px]" aria-label="Indicador do mapa">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableMetrics.map((option) => (
                    <SelectItem key={option.key} value={option.key}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <BrazilMap
              data={mapData}
              format={format}
              metricLabel={selectedMetric.label}
              selected={selected}
              onSelect={setSelected}
            />
          </Card>

          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {selectedRow
                    ? selectedRow.label
                    : `Média simples ${mode === "regioes" ? "das regiões" : "dos estados"}`}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="font-numeric text-3xl font-bold text-primary">
                  {selectedRow
                    ? format(selectedRow.value)
                    : ranking.length > 0
                      ? format(average)
                      : "Sem dados"}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {selectedRow
                    ? `${selectedMetric.label} · ${selectedRow.sub}`
                    : `${selectedMetric.label} · cada ${mode === "regioes" ? "região" : "estado"} é a média das suas cidades, sem peso por população; o DF não tem municípios e fica de fora. Clique no mapa ou na lista para detalhar`}
                </p>
                {selectedRow && (
                  <button
                    type="button"
                    className="mt-3 text-xs font-medium text-primary underline underline-offset-2"
                    onClick={() => setSelected(null)}
                  >
                    Limpar seleção
                  </button>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Ranking por {mode === "regioes" ? "região" : "estado"}
                </CardTitle>
              </CardHeader>
              <CardContent className="max-h-[480px] space-y-1 overflow-y-auto pr-1 text-sm">
                {ranking.map((row) => {
                  const active = selectedRow?.key === row.key;
                  // Empate no valor exibido: mesma posição e o aviso "empate".
                  const posicao =
                    ranking.findIndex((r) => format(r.value) === format(row.value)) + 1;
                  const empate = ranking.some(
                    (r) => r.key !== row.key && format(r.value) === format(row.value),
                  );
                  return (
                    <button
                      key={row.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelected(active ? null : row.ufs[0])}
                      className={
                        "grid w-full grid-cols-[2.25rem_1fr_auto] items-center gap-x-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted " +
                        (active ? "bg-accent" : "")
                      }
                    >
                      <span
                        className="font-numeric text-xs text-muted-foreground"
                        title={empate ? `Empatado em ${posicao}º` : undefined}
                      >
                        #{posicao}
                        {empate && <span className="sr-only"> (empate)</span>}
                        {empate && <span aria-hidden>=</span>}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{row.label}</span>
                        <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full bg-chart-1"
                            style={{ width: `${(row.value / top) * 100}%` }}
                          />
                        </span>
                      </span>
                      <span className="font-numeric text-xs font-bold">{format(row.value)}</span>
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
