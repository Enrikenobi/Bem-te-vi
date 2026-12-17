import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, Coins, Landmark, TrendingUp, Wallet } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  chartAxis,
  chartGrid,
  chartGridVertical,
  chartLegend,
  chartTooltip,
  formatAxisNumber,
  formatAxisPercent,
} from "@/components/charts/chart-theme";

import { ChartCard } from "@/components/chart-card";
import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { SeverityBadge } from "@/components/severity-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { MunicipioPicker } from "@/components/municipio-picker";
import {
  useMunicipalFinanceData,
  useReceitasByMunicipio,
  useSerieHistorica,
} from "@/hooks/use-observa-data";
import { Paginacao, usePaginacao } from "@/components/paginacao";
import {
  formatBRL,
  type Municipio,
  type ReceitaMunicipal,
  type SerieHistoricaMunicipal,
} from "@/lib/observa-data";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/fpm")({
  head: () => ({
    meta: [
      { title: "FPM — Bem-te-vi" },
      {
        name: "description",
        content:
          "Fundo de Participação dos Municípios: dependência fiscal, ranking e evolução histórica.",
      },
    ],
  }),
  component: FpmPage,
});

type DependenciaLabel = "Muito Baixa" | "Baixa" | "Média" | "Alta" | "Muito Alta";

function classifyDependencia(value: number): DependenciaLabel {
  if (value < 0.2) return "Muito Baixa";
  if (value < 0.4) return "Baixa";
  if (value < 0.6) return "Média";
  if (value < 0.8) return "Alta";
  return "Muito Alta";
}

function riskFromDependencia(label: DependenciaLabel) {
  if (label === "Muito Alta") return "Crítico";
  if (label === "Alta") return "Atenção";
  return "Saudável";
}

function getFpmProfile(municipio: Municipio, receitas: ReceitaMunicipal[]) {
  const fpm = receitas.find((receita) => receita.origem === "FPM")?.valor ?? 0;
  const transferencias = receitas
    .filter((receita) => ["FPM", "Fundeb", "SUS", "Convênios", "Emendas"].includes(receita.origem))
    .reduce((sum, receita) => sum + receita.valor, 0);
  const fpmShare = municipio.receita ? fpm / municipio.receita : 0;
  const dependencia = municipio.receita ? transferencias / municipio.receita : 0;
  const label = classifyDependencia(dependencia);

  return {
    municipio,
    fpm,
    transferencias,
    fpmShare,
    dependencia,
    label,
  };
}

function FpmPage() {
  const [municipioId, setMunicipioId] = useState("todos");
  const { data, error, isLoading, retry, source } = useMunicipalFinanceData();
  const { municipios } = data;
  const selectedMunicipio = municipios.find((municipio) => municipio.id === municipioId);
  const receitasByMunicipio = useReceitasByMunicipio();
  // Agrupar antes: filtrar receitasMunicipais por município dentro do map é O(n²) com 5.569 cidades.
  const profiles = useMemo(
    () =>
      municipios.map((municipio) =>
        getFpmProfile(municipio, receitasByMunicipio.get(municipio.id) ?? []),
      ),
    [municipios, receitasByMunicipio],
  );
  const scopedProfiles =
    municipioId === "todos"
      ? profiles
      : profiles.filter((profile) => profile.municipio.id === municipioId);
  const historico = useSerieHistorica(municipioId);
  const totalFpm = scopedProfiles.reduce((sum, profile) => sum + profile.fpm, 0);
  const totalReceita = scopedProfiles.reduce((sum, profile) => sum + profile.municipio.receita, 0);
  const totalTransferencias = scopedProfiles.reduce(
    (sum, profile) => sum + profile.transferencias,
    0,
  );
  const dependencia = totalReceita ? totalTransferencias / totalReceita : 0;
  const dependenciaLabel = classifyDependencia(dependencia);
  const fpmShare = totalReceita ? totalFpm / totalReceita : 0;
  const highDependency = profiles.filter(
    (profile) => profile.label === "Alta" || profile.label === "Muito Alta",
  ).length;
  const ranking = [...profiles].sort((a, b) => b.dependencia - a.dependencia).slice(0, 10);
  const tableProfiles = useMemo(
    () => [...profiles].sort((a, b) => b.dependencia - a.dependencia),
    [profiles],
  );
  const tabela = usePaginacao(tableProfiles, 50);
  const topFpm = [...profiles].sort((a, b) => b.fpm - a.fpm)[0];
  const chartData = ranking.map((profile) => ({
    municipio: `${profile.municipio.nome}/${profile.municipio.uf}`,
    dependencia: Math.round(profile.dependencia * 100),
    fpm: profile.fpm,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="FPM"
        description="Dependência fiscal, repasses do Fundo de Participação dos Municípios e evolução histórica."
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
          title="Falha ao carregar FPM"
          description="Não foi possível carregar a base de municípios para calcular transferências."
          onRetry={retry}
        />
      )}

      {!isLoading && !error && municipios.length === 0 && (
        <EmptyState
          title="Nenhum dado de FPM disponível"
          description="A base carregada não retornou municípios para consolidar FPM."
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
          label="FPM total"
          value={formatBRL(totalFpm)}
          icon={Coins}
          hint={`${Math.round(fpmShare * 100)}% da receita`}
        />
        <KpiCard
          label="Dependência fiscal"
          value={`${Math.round(dependencia * 100)}%`}
          icon={Landmark}
          hint={dependenciaLabel}
        />
        <KpiCard
          label="Transferências"
          value={formatBRL(totalTransferencias)}
          icon={Wallet}
          hint="FPM + demais repasses"
        />
        <KpiCard
          label="Alta dependência"
          value={`${highDependency}`}
          icon={AlertTriangle}
          hint="municípios da amostra"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <ChartCard
          title="Evolução do FPM"
          description="FPM, receita total e receita própria por exercício"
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
                  dataKey="fpm"
                  name="FPM"
                  stroke="var(--chart-2)"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="receita"
                  name="Receita total"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="receitaPropria"
                  name="Receita própria"
                  stroke="var(--chart-3)"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  dot={{ r: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-display text-base font-semibold">Classificação</div>
              <p className="mt-1 text-xs text-muted-foreground">
                Dependência fiscal = transferências / receita total.
              </p>
            </div>
            <SeverityBadge level={riskFromDependencia(dependenciaLabel)} />
          </div>
          <div className="mt-5">
            <div className="font-numeric text-4xl font-semibold tabular-nums text-primary">
              {Math.round(dependencia * 100)}%
            </div>
            <div className="mt-1 text-sm text-muted-foreground">{dependenciaLabel}</div>
            <Progress value={Math.round(dependencia * 100)} className="mt-4" />
          </div>
          <div className="mt-5 space-y-2 text-xs text-muted-foreground">
            <div>0-20% = Muito Baixa</div>
            <div>20-40% = Baixa</div>
            <div>40-60% = Média</div>
            <div>60-80% = Alta</div>
            <div>80-100% = Muito Alta</div>
          </div>
        </Card>
      </div>

      <ChartCard
        title="Municípios mais dependentes"
        description="Ranking por participação de transferências na receita total"
      >
        <div className="h-80 w-full">
          <ResponsiveContainer>
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 20, right: 8, left: 0, bottom: 0 }}
            >
              <CartesianGrid {...chartGridVertical} />
              <XAxis
                {...chartAxis}
                tickFormatter={formatAxisPercent}
                type="number"
                domain={[0, 100]}
              />
              <YAxis {...chartAxis} type="category" dataKey="municipio" width={128} />
              <Tooltip
                formatter={(value, name) =>
                  name === "fpm" ? formatBRL(Number(value)) : `${value}%`
                }
                {...chartTooltip}
              />
              <Bar
                dataKey="dependencia"
                name="Dependência"
                fill="var(--chart-1)"
                radius={[0, 4, 4, 0]}
                barSize={14}
              />
              <ReferenceLine
                x={60}
                stroke="var(--destructive)"
                strokeDasharray="4 3"
                label={{
                  value: "Alta dependência (60%)",
                  position: "top",
                  fill: "var(--destructive)",
                  fontSize: 11,
                }}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <Card className="overflow-hidden p-0">
        <ul className="divide-y divide-border md:hidden">
          {tabela.visiveis.map((profile) => (
            <li key={profile.municipio.id}>
              <Link
                to="/municipios/$id"
                params={{ id: municipioPathParam(profile.municipio) }}
                className="flex flex-col gap-2 px-4 py-3 active:bg-muted/60"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-[0.9375rem] font-semibold text-primary">
                    {profile.municipio.nome}
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      {profile.municipio.uf}
                    </span>
                  </span>
                  <SeverityBadge level={riskFromDependencia(profile.label)} />
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Dependência</dt>
                    <dd className="font-semibold tabular-nums">
                      {Math.round(profile.dependencia * 100)}%
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">FPM / Receita</dt>
                    <dd className="tabular-nums">{Math.round(profile.fpmShare * 100)}%</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">FPM</dt>
                    <dd className="tabular-nums">{formatBRL(profile.fpm)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Receita</dt>
                    <dd className="tabular-nums">{formatBRL(profile.municipio.receita)}</dd>
                  </div>
                </dl>
              </Link>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                  Município
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                  Receita
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                  FPM
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                  FPM / Receita
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">
                  Dependência
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                  Classificação
                </th>
              </tr>
            </thead>
            <tbody>
              {tabela.visiveis.map((profile) => (
                <tr key={profile.municipio.id} className="border-t border-border">
                  <td className="px-4 py-3 font-medium">
                    <Link
                      to="/municipios/$id"
                      params={{ id: municipioPathParam(profile.municipio) }}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {profile.municipio.nome}
                    </Link>
                    <span className="ml-1 text-xs text-muted-foreground">
                      /{profile.municipio.uf}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatBRL(profile.municipio.receita)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatBRL(profile.fpm)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {Math.round(profile.fpmShare * 100)}%
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {Math.round(profile.dependencia * 100)}%
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <SeverityBadge level={riskFromDependencia(profile.label)} />
                      <Badge variant="secondary" className="text-xs">
                        {profile.label}
                      </Badge>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Paginacao
          atual={tabela.atual}
          total={tabela.total}
          quantidade={tableProfiles.length}
          onChange={tabela.setPagina}
        />
      </Card>

      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <div className="rounded-md bg-muted/40 p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <TrendingUp className="h-3.5 w-3.5" />
            Maior dependência
          </div>
          <div className="mt-1 font-display text-xl font-semibold">
            {ranking[0]?.municipio.nome ?? "-"}
          </div>
        </div>
        <div className="rounded-md bg-muted/40 p-3">
          <div className="text-xs text-muted-foreground">Maior FPM</div>
          <div className="mt-1 font-display text-xl font-semibold">
            {topFpm?.municipio.nome ?? "-"}
          </div>
        </div>
        <div className="rounded-md bg-muted/40 p-3">
          <div className="text-xs text-muted-foreground">Atenção</div>
          <div className="mt-1 font-numeric text-xl font-semibold tabular-nums">
            {highDependency} municípios
          </div>
        </div>
      </Card>
    </div>
  );
}
