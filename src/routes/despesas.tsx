import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Activity, GraduationCap, HeartPulse, Landmark, Receipt, Users } from "lucide-react";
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
import { SeverityBadge } from "@/components/severity-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { MunicipioPicker } from "@/components/municipio-picker";
import { useMunicipalFinanceData, useSerieHistorica } from "@/hooks/use-observa-data";
import {
  formatBRL,
  type DespesaFuncao,
  type DespesaMunicipal,
  type Municipio,
  type SerieHistoricaMunicipal,
} from "@/lib/observa-data";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/despesas")({
  head: () => ({
    meta: [
      { title: "Despesas — Bem-te-vi" },
      {
        name: "description",
        content: "Análise das despesas municipais por função, pressão fiscal e evolução temporal.",
      },
    ],
  }),
  component: DespesasPage,
});
const socialFunctions: DespesaFuncao[] = ["Educação", "Saúde", "Assistência Social"];

function aggregateDespesas(items: DespesaMunicipal[]) {
  const map = new Map<DespesaFuncao, number>();
  items.forEach((item) => map.set(item.funcao, (map.get(item.funcao) ?? 0) + item.valor));
  return Array.from(map.entries())
    .map(([funcao, valor]) => ({ funcao, valor }))
    .sort((a, b) => b.valor - a.valor);
}

function getDespesasForScope(municipioId: string, despesas: DespesaMunicipal[]) {
  if (municipioId === "todos") {
    return despesas;
  }
  return despesas.filter((despesa) => despesa.municipioId === municipioId);
}

function DespesasPage() {
  const [municipioId, setMunicipioId] = useState("todos");
  const { data, error, isLoading, retry, source } = useMunicipalFinanceData();
  const { despesasMunicipais, municipios } = data;
  const selectedMunicipio = municipios.find((municipio) => municipio.id === municipioId);
  const despesas = useMemo(
    () => aggregateDespesas(getDespesasForScope(municipioId, despesasMunicipais)),
    [despesasMunicipais, municipioId],
  );
  const historico = useSerieHistorica(municipioId);
  const totalDespesa = despesas.reduce((sum, despesa) => sum + despesa.valor, 0);
  const totalReceita =
    municipioId === "todos"
      ? municipios.reduce((sum, municipio) => sum + municipio.receita, 0)
      : (selectedMunicipio?.receita ?? 0);
  // Nos dados do SICONFI, "Pessoal" é natureza de despesa, não função: fica sem linha própria.
  const pessoalRow = despesas.find((despesa) => despesa.funcao === "Pessoal");
  const pessoal = pessoalRow?.valor ?? 0;
  const educacao = despesas.find((despesa) => despesa.funcao === "Educação")?.valor ?? 0;
  const saude = despesas.find((despesa) => despesa.funcao === "Saúde")?.valor ?? 0;
  const investimentos = despesas
    .filter((despesa) => ["Infraestrutura", "Transporte"].includes(despesa.funcao))
    .reduce((sum, despesa) => sum + despesa.valor, 0);
  const pessoalPct = totalDespesa ? Math.round((pessoal / totalDespesa) * 100) : 0;
  const socialPct = totalDespesa ? Math.round(((educacao + saude) / totalDespesa) * 100) : 0;
  const pressaoFiscal = totalReceita ? Math.round((totalDespesa / totalReceita) * 100) : 0;
  const maiorFuncao = despesas[0];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Despesas"
        description="Detalhamento das despesas públicas por função, pressão fiscal e evolução histórica."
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
          title="Falha ao carregar despesas"
          description="Não foi possível carregar a base de municípios para agregar despesas."
          onRetry={retry}
        />
      )}

      {!isLoading && !error && municipios.length === 0 && (
        <EmptyState
          title="Nenhuma despesa disponível"
          description="A base carregada não retornou municípios para consolidar despesas."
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
          label="Despesa total"
          value={formatBRL(totalDespesa)}
          icon={Receipt}
          hint={`${pressaoFiscal}% da receita`}
        />
        <KpiCard
          label="Pessoal"
          value={pessoalRow ? `${pessoalPct}%` : "—"}
          icon={Users}
          hint={pessoalRow ? formatBRL(pessoal) : "Sem dado por função no SICONFI"}
          delta={pessoalRow ? { value: "limite ref. 54%", positive: pessoalPct < 54 } : undefined}
        />
        <KpiCard
          label="Saúde + Educação"
          value={`${socialPct}%`}
          icon={HeartPulse}
          hint={formatBRL(saude + educacao)}
        />
        <KpiCard
          label="Investimentos"
          value={formatBRL(investimentos)}
          icon={Activity}
          hint="infraestrutura + transporte"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Composição das despesas"
          description={
            source.fiscalYear
              ? `Distribuição por função orçamentária no exercício de ${source.fiscalYear}`
              : "Distribuição por função orçamentária"
          }
        >
          <BarList
            ariaLabel="Despesas por função"
            items={despesas.map((d) => ({ label: d.funcao, value: d.valor }))}
            format={formatBRL}
          />
        </ChartCard>

        <ChartCard
          title="Evolução fiscal"
          description="Receita e despesa por exercício (R$ milhões)"
        >
          <div className="h-80 w-full">
            <ResponsiveContainer>
              <LineChart data={historico} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid {...chartGrid} />
                <XAxis {...chartAxis} dataKey="exercicio" />
                <YAxis {...chartAxis} width={64} tickFormatter={formatAxisNumber} />
                <Tooltip
                  formatter={(value, name) =>
                    name === "score" ? Number(value).toFixed(0) : formatBRL(Number(value))
                  }
                  {...chartTooltip}
                />
                <Legend {...chartLegend} />
                <Line
                  type="monotone"
                  dataKey="receita"
                  name="Receita"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="despesa"
                  name="Despesa"
                  stroke="var(--chart-2)"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <Card className="overflow-hidden p-0">
        <ul className="divide-y divide-border md:hidden">
          {despesas.map((despesa) => {
            const participation = totalDespesa
              ? Math.round((despesa.valor / totalDespesa) * 100)
              : 0;
            const isSocial = socialFunctions.includes(despesa.funcao);
            const isPressure = despesa.funcao === "Pessoal" && participation >= 45;
            return (
              <li key={despesa.funcao} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{despesa.funcao}</span>
                  <span className="font-numeric text-sm font-bold tabular-nums text-primary">
                    {formatBRL(despesa.valor)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary" className="text-xs">
                      {isSocial
                        ? "Social"
                        : despesa.funcao === "Pessoal"
                          ? "Custeio"
                          : "Operacional"}
                    </Badge>
                    <SeverityBadge level={isPressure ? "Atenção" : "Saudável"} />
                  </div>
                  <span className="tabular-nums">{participation}% do total</span>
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
                  Função
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                  Participação
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                  Valor
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                  Classificação
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                  Atenção
                </th>
              </tr>
            </thead>
            <tbody>
              {despesas.map((despesa) => {
                const participation = totalDespesa
                  ? Math.round((despesa.valor / totalDespesa) * 100)
                  : 0;
                const isSocial = socialFunctions.includes(despesa.funcao);
                const isPressure = despesa.funcao === "Pessoal" && participation >= 45;
                return (
                  <tr key={despesa.funcao} className="border-t border-border">
                    <td className="px-4 py-3 font-medium">{despesa.funcao}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{participation}%</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatBRL(despesa.valor)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary" className="text-xs">
                        {isSocial
                          ? "Social"
                          : despesa.funcao === "Pessoal"
                            ? "Custeio"
                            : "Operacional"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <SeverityBadge level={isPressure ? "Atenção" : "Saudável"} />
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
            Pressão fiscal
          </div>
          <div className="mt-1 font-numeric text-xl font-semibold tabular-nums">
            {pressaoFiscal}%
          </div>
          <Progress value={Math.min(100, pressaoFiscal)} className="mt-2" />
        </div>
        <div className="rounded-md bg-muted/40 p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <GraduationCap className="h-3.5 w-3.5" />
            Educação
          </div>
          <div className="mt-1 font-numeric text-xl font-semibold tabular-nums">
            {formatBRL(educacao)}
          </div>
        </div>
        <div className="rounded-md bg-muted/40 p-3">
          <div className="text-xs text-muted-foreground">Maior função</div>
          <div className="mt-1 font-display text-xl font-semibold">
            {maiorFuncao?.funcao ?? "-"}
          </div>
        </div>
      </Card>
    </div>
  );
}
