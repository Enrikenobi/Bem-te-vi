import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Coins, Landmark, Receipt, TrendingUp, Wallet } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  chartAxis,
  chartGrid,
  chartLegend,
  chartTooltip,
  formatAxisNumber,
} from "@/components/charts/chart-theme";

import { ChartCard } from "@/components/chart-card";
import { BarList } from "@/components/charts/bar-list";
import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { MunicipioPicker } from "@/components/municipio-picker";
import { useMunicipalFinanceData, useSerieHistorica } from "@/hooks/use-observa-data";
import {
  formatBRL,
  type Municipio,
  type ReceitaMunicipal,
  type ReceitaOrigem,
  type SerieHistoricaMunicipal,
} from "@/lib/observa-data";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/receitas")({
  head: () => ({
    meta: [
      { title: "Receitas — Bem-te-vi" },
      {
        name: "description",
        content:
          "Análise das receitas municipais por origem, FPM, transferências e série histórica.",
      },
    ],
  }),
  component: ReceitasPage,
});
const transferOrigins: ReceitaOrigem[] = ["FPM", "Fundeb", "SUS", "Convênios", "Emendas"];

function aggregateReceitas(items: ReceitaMunicipal[]) {
  const map = new Map<ReceitaOrigem, number>();
  items.forEach((item) => map.set(item.origem, (map.get(item.origem) ?? 0) + item.valor));
  return Array.from(map.entries())
    .map(([origem, valor]) => ({ origem, valor }))
    .sort((a, b) => b.valor - a.valor);
}

function getReceitasForScope(municipioId: string, receitas: ReceitaMunicipal[]) {
  if (municipioId === "todos") {
    return receitas;
  }
  return receitas.filter((receita) => receita.municipioId === municipioId);
}

function ReceitasPage() {
  const [municipioId, setMunicipioId] = useState("todos");
  const { data, error, isLoading, retry, source } = useMunicipalFinanceData();
  const { municipios, receitasMunicipais } = data;
  const selectedMunicipio = municipios.find((municipio) => municipio.id === municipioId);
  const receitas = useMemo(
    () => aggregateReceitas(getReceitasForScope(municipioId, receitasMunicipais)),
    [municipioId, receitasMunicipais],
  );
  const historico = useSerieHistorica(municipioId);
  const totalReceita = receitas.reduce((sum, receita) => sum + receita.valor, 0);
  const fpm = receitas.find((receita) => receita.origem === "FPM")?.valor ?? 0;
  const transferencias = receitas
    .filter((receita) => transferOrigins.includes(receita.origem))
    .reduce((sum, receita) => sum + receita.valor, 0);
  const receitaPropria = Math.max(0, totalReceita - transferencias);
  const maiorFonte = receitas[0];
  const dependencia = totalReceita ? Math.round((transferencias / totalReceita) * 100) : 0;
  const arrecadacaoPropria = totalReceita ? Math.round((receitaPropria / totalReceita) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Receitas"
        description="Composição das receitas por origem, dependência de transferências e evolução histórica."
        actions={
          <MunicipioPicker
            municipios={municipios}
            value={municipioId}
            onChange={setMunicipioId}
            allLabel="Visão nacional agregada"
            className="w-full sm:w-64"
          />
        }
      />

      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={6} />}

      {error && (
        <ErrorState
          title="Falha ao carregar receitas"
          description="Não foi possível carregar a base de municípios para agregar receitas."
          onRetry={retry}
        />
      )}

      {!isLoading && !error && municipios.length === 0 && (
        <EmptyState
          title="Nenhuma receita disponível"
          description="A base carregada não retornou municípios para consolidar receitas."
        />
      )}

      {selectedMunicipio && (
        <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Município selecionado
            </div>
            <div className="font-display text-lg font-semibold">
              {selectedMunicipio.nome}/{selectedMunicipio.uf}
            </div>
          </div>
          <Link
            to="/municipios/$id"
            params={{ id: municipioPathParam(selectedMunicipio) }}
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Abrir perfil
          </Link>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard
          label="Receita total"
          value={formatBRL(totalReceita)}
          icon={Wallet}
          hint={
            municipioId === "todos"
              ? "agregado da amostra"
              : source.fiscalYear
                ? `exercício ${source.fiscalYear}`
                : "último exercício"
          }
        />
        <KpiCard
          label="Maior fonte"
          value={maiorFonte?.origem ?? "-"}
          hint={maiorFonte ? formatBRL(maiorFonte.valor) : undefined}
          icon={TrendingUp}
        />
        <KpiCard
          label="FPM"
          value={formatBRL(fpm)}
          icon={Coins}
          hint={`${totalReceita ? Math.round((fpm / totalReceita) * 100) : 0}% da receita`}
        />
        <KpiCard
          label="Arrecadação própria"
          value={`${arrecadacaoPropria}%`}
          icon={Receipt}
          hint={`${dependencia}% dependência`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Composição das receitas"
          description={
            source.fiscalYear
              ? `Distribuição por origem no exercício de ${source.fiscalYear}`
              : "Distribuição por origem"
          }
        >
          <BarList
            ariaLabel="Receitas por origem"
            items={receitas.map((d) => ({ label: d.origem, value: d.valor }))}
            format={formatBRL}
          />
        </ChartCard>

        <ChartCard
          title="Evolução histórica"
          description="Receita total, FPM e receita própria por exercício"
        >
          <div className="h-80 w-full">
            <ResponsiveContainer>
              <LineChart data={historico} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid {...chartGrid} />
                <XAxis {...chartAxis} dataKey="exercicio" />
                <YAxis {...chartAxis} width={64} tickFormatter={formatAxisNumber} />
                <Tooltip formatter={(value) => formatBRL(Number(value))} {...chartTooltip} />
                <Legend {...chartLegend} />
                <Line
                  type="monotone"
                  dataKey="receita"
                  name="Receita total"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="fpm"
                  name="FPM"
                  stroke="var(--chart-3)"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  dot={{ r: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="receitaPropria"
                  name="Receita própria"
                  stroke="var(--chart-2)"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <Card className="overflow-hidden p-0">
        <ul className="divide-y divide-border md:hidden">
          {receitas.map((receita) => {
            const isTransfer = transferOrigins.includes(receita.origem);
            const pctPart = totalReceita ? Math.round((receita.valor / totalReceita) * 100) : 0;
            return (
              <li key={receita.origem} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{receita.origem}</span>
                  <span className="font-numeric text-sm font-bold tabular-nums text-primary">
                    {formatBRL(receita.valor)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary" className="text-xs">
                    {isTransfer ? "Transferência" : "Receita própria"}
                  </Badge>
                  <span className="tabular-nums">{pctPart}% do total</span>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                  Origem
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                  Participação
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                  Valor
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                  Tipo
                </th>
              </tr>
            </thead>
            <tbody>
              {receitas.map((receita) => {
                const isTransfer = transferOrigins.includes(receita.origem);
                return (
                  <tr key={receita.origem} className="border-t border-border">
                    <td className="px-4 py-3 font-medium">{receita.origem}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {totalReceita ? Math.round((receita.valor / totalReceita) * 100) : 0}%
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatBRL(receita.valor)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary" className="text-xs">
                        {isTransfer ? "Transferência" : "Receita própria"}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <div className="rounded-md bg-muted/40 p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Landmark className="h-3.5 w-3.5" />
            Transferências
          </div>
          <div className="mt-1 font-numeric text-xl font-semibold tabular-nums">
            {formatBRL(transferencias)}
          </div>
        </div>
        <div className="rounded-md bg-muted/40 p-3">
          <div className="text-xs text-muted-foreground">Receita própria</div>
          <div className="mt-1 font-numeric text-xl font-semibold tabular-nums">
            {formatBRL(receitaPropria)}
          </div>
        </div>
        <div className="rounded-md bg-muted/40 p-3">
          <div className="text-xs text-muted-foreground">Dependência fiscal</div>
          <div className="mt-1 font-numeric text-xl font-semibold tabular-nums">{dependencia}%</div>
        </div>
      </Card>
    </div>
  );
}
