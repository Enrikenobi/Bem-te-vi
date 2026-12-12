import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Building2,
  CircleDollarSign,
  HeartPulse,
  Landmark,
  LineChart,
  ShieldAlert,
  Trophy,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart as RechartsLineChart,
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
import { DataFreshness, DataSkeleton, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { CadaCem } from "@/components/contas/cada-cem";
import { Compartilhar } from "@/components/contas/compartilhar";
import { EmendasPorAutor } from "@/components/contas/emendas-por-autor";
import { SemaforoFiscal } from "@/components/contas/semaforo-fiscal";
import { ShowsCard } from "@/components/contas/shows-card";
import { MortalidadeCard } from "@/components/saude/mortalidade-card";
import { ContratosCard } from "@/components/contratos/contratos-card";
import { ContratosVinculados } from "@/components/contratos/contratos-vinculados";
import { FornecedoresOficiais } from "@/components/contratos/fornecedores-oficiais";
import { PoliticaSection } from "@/components/politica/politica-section";
import { SectionHeading } from "@/components/section-heading";
import { SeverityBadge } from "@/components/severity-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useFornecedoresMunicipio,
  useMunicipioProfileData,
  useSinaisMunicipio,
} from "@/hooks/use-observa-data";
import type { FornecedoresMunicipio, SinaisMunicipio } from "@/lib/api/contracts-sinais";
import { municipioIdFromParam, municipioPathParam } from "@/lib/municipio-url";
import { fraseEstrutura, resumoCidade, semaforo, ultimoAnoFontes } from "@/lib/contas";
import { getScoreLabel } from "@/lib/analytics";
import { formatBRL, formatDateBR, formatNum, municipios } from "@/lib/observa-data";

export const Route = createFileRoute("/municipios/$id")({
  head: ({ params }) => {
    const municipio = municipios.find((m) => m.id === municipioIdFromParam(params.id));
    return {
      meta: [
        { title: municipio ? `${municipio.nome} — Bem-te-vi` : "Município — Bem-te-vi" },
        {
          name: "description",
          content: municipio
            ? `Perfil analítico de ${municipio.nome}/${municipio.uf}, com indicadores fiscais, sociais, score e alertas.`
            : "Perfil analítico municipal.",
        },
      ],
    };
  },
  component: MunicipioProfilePage,
});

function MetricRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-2.5 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium tabular-nums">{value}</span>
    </div>
  );
}

function ScoreBar({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="tabular-nums text-foreground">
          {value === null ? "Sem dado" : Math.round(value)}
        </span>
      </div>
      <Progress value={value ?? 0} />
    </div>
  );
}

function ContasSection({
  municipioId,
  nome,
  caminho,
  populacao,
  contas,
  fontes,
  emendas,
  shows,
  contratosPncp,
  sinais,
  fornecedores,
  despesasAno,
}: {
  municipioId: string;
  nome: string;
  caminho: string;
  populacao: number;
  contas: NonNullable<ReturnType<typeof useMunicipioProfileData>["data"]["contas"]>;
  fontes: ReturnType<typeof useMunicipioProfileData>["data"]["fontes"];
  emendas: ReturnType<typeof useMunicipioProfileData>["data"]["emendas"];
  shows: ReturnType<typeof useMunicipioProfileData>["data"]["shows"];
  contratosPncp: ReturnType<typeof useMunicipioProfileData>["data"]["contratosPncp"];
  sinais: SinaisMunicipio | null;
  fornecedores: FornecedoresMunicipio | null;
  despesasAno: Record<string, number>;
}) {
  const ultimo = ultimoAnoFontes(fontes);
  const estrutura = fraseEstrutura(contas.estrutura.cobertura);
  return (
    <section className="flex flex-col gap-4" aria-labelledby="contas-titulo">
      <SectionHeading
        title="As contas da prefeitura"
        description={`Balanço de ${contas.exercicio}, relatório de gestão fiscal e nota do Tesouro.`}
      />
      <SemaforoFiscal luzes={semaforo(contas)} />
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        {ultimo && (
          <Card className="flex flex-col gap-3 p-5">
            <h3 className="text-base font-semibold">De onde vem cada R$ 100 ({ultimo[0]})</h3>
            <CadaCem fontes={ultimo[1]} ano={ultimo[0]} />
            {estrutura && (
              <p className="rounded-lg bg-muted/60 p-3 text-sm leading-relaxed text-foreground">
                {estrutura}
              </p>
            )}
          </Card>
        )}
        <Card className="flex flex-col gap-3 p-5">
          <h3 className="text-base font-semibold">Emendas parlamentares recebidas</h3>
          <EmendasPorAutor
            municipioId={municipioId}
            emendasTesouro={emendas}
            populacao={populacao}
            anoReferencia={contas.emendasAno}
          />
        </Card>
        {shows && (
          <ShowsCard shows={shows} exercicio={contas.exercicio} despesasAno={despesasAno} />
        )}
        {contratosPncp && (
          <ContratosCard dados={contratosPncp} sinais={sinais} fornecedores={fornecedores} />
        )}
      </div>
      <Compartilhar
        titulo={nome}
        subtitulo={`Contas públicas de ${contas.exercicio}`}
        frases={resumoCidade(nome, contas, fontes)}
        caminho={caminho}
        arquivo={`observa-${caminho.split("/").pop()}`}
      />
    </section>
  );
}

function MunicipioProfilePage() {
  const id = municipioIdFromParam(Route.useParams().id);
  const { data, error, isLoading, retry, source } = useMunicipioProfileData(id);
  const {
    analytics,
    contas,
    contratos,
    despesas,
    emendas,
    fontes,
    indicadores,
    municipio,
    receitas,
    saude,
    serieHistorica,
    shows,
    contratosPncp,
  } = data;
  // Sinais de alerta dos contratos: arquivo à parte, só para cidade real com contratos.
  const { sinais } = useSinaisMunicipio(contratosPncp ? (municipio?.codigoIbge ?? null) : null);
  const { fornecedores } = useFornecedoresMunicipio(
    contratosPncp ? (municipio?.codigoIbge ?? null) : null,
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Carregando município" description="Preparando o perfil analítico." />
        <DataSkeleton rows={8} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Falha ao carregar município"
          description="Nao foi possivel preparar o perfil analitico solicitado."
        />
        <ErrorState
          title="Falha ao carregar perfil"
          description="Tente novamente ou volte para a lista de municipios."
        />
      </div>
    );
  }

  if (!municipio || !analytics) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Município não encontrado"
          description="O identificador informado não existe na base carregada."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link to="/municipios">
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const scoreLabel = analytics.score === null ? null : getScoreLabel(analytics.score);
  const receitaPropriaPct = Math.round(analytics.autossuficiencia * 100);
  // Com as contas da fase 2, a dependência vem das fontes da receita (União, estado e Fundeb).
  const dependenciaPct = Math.round(contas?.dependencia ?? analytics.dependenciaFiscal * 100);

  const financialRows = [
    { label: "Receita total", value: formatBRL(municipio.receita) },
    { label: "Receita per capita", value: formatBRL(municipio.receitaPerCapita) },
    { label: "Despesa total", value: formatBRL(municipio.despesa) },
    { label: "Despesa per capita", value: formatBRL(analytics.despesaPerCapita) },
    {
      label: municipio.codigoIbge ? "Receita própria (R$ mi)" : "Receita própria estimada",
      value: formatBRL(analytics.receitaPropria),
    },
    {
      label: municipio.codigoIbge ? "Transferências (R$ mi)" : "Transferências estimadas",
      value: formatBRL(analytics.transferencias),
    },
    {
      label: municipio.codigoIbge ? "FPM (R$ mi)" : "FPM estimado",
      value: formatBRL(analytics.fpm),
    },
  ];

  const socialRows = indicadores
    .filter((indicador) => ["Educação", "Saúde", "Economia"].includes(indicador.categoria))
    .slice(0, 4)
    .map((indicador) => ({
      label: indicador.nome,
      value: `${indicador.valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${indicador.unidade}`,
    }));

  const receitaChartData = receitas.map((receita) => ({
    nome: receita.origem,
    valor: receita.valor,
  }));
  const despesaChartData = despesas.map((despesa) => ({
    nome: despesa.funcao,
    valor: despesa.valor,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={municipio.nome}
        description={`${municipio.uf} · ${analytics.regiao} · Perfil do município com contas, quem financia, indicadores sociais e alertas.`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/municipios">
              <ArrowLeft className="h-3.5 w-3.5" />
              Municípios
            </Link>
          </Button>
        }
      />

      <DataFreshness source={source} onRetry={retry} />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {analytics.score === null ? (
          // Dados reais: o score ainda depende de indicadores sem fonte oficial (IDEB, vacinação).
          <KpiCard
            label="Receita por habitante"
            value={formatBRL(municipio.receitaPerCapita)}
            hint="o que a prefeitura arrecadou por morador"
            icon={Trophy}
          />
        ) : (
          <KpiCard
            label="Score Municipal"
            value={`${analytics.score}`}
            hint={scoreLabel ?? undefined}
            icon={Trophy}
          />
        )}
        <KpiCard
          label="Dependência fiscal"
          value={`${dependenciaPct}%`}
          hint={
            contas?.dependencia != null
              ? "vem da União, do estado e do Fundeb"
              : analytics.dependenciaFiscalLabel
          }
          icon={Landmark}
        />
        <KpiCard
          label="Autossuficiência"
          value={`${receitaPropriaPct}%`}
          hint={analytics.autossuficienciaLabel}
          icon={CircleDollarSign}
        />
        <KpiCard
          label="Alertas analíticos"
          value={`${analytics.alerts.length}`}
          hint="regras ativas"
          icon={ShieldAlert}
        />
      </div>

      {contas && (
        <ContasSection
          municipioId={municipio.codigoIbge ?? municipio.id}
          nome={`${municipio.nome}/${municipio.uf}`}
          caminho={`/municipios/${municipioPathParam(municipio)}`}
          populacao={municipio.populacao}
          contas={contas}
          fontes={fontes}
          emendas={emendas}
          shows={shows}
          contratosPncp={contratosPncp}
          sinais={sinais}
          fornecedores={fornecedores}
          despesasAno={Object.fromEntries(despesas.map((d) => [d.funcao, d.valor]))}
        />
      )}

      {!contas && contratosPncp && (
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ContratosCard dados={contratosPncp} sinais={sinais} fornecedores={fornecedores} />
        </div>
      )}

      {saude && (
        <section className="flex flex-col gap-4" aria-labelledby="saude-titulo">
          <SectionHeading
            title="Saúde das crianças"
            description="Resultado que o gasto com saúde deveria melhorar, medido pelo Ministério da Saúde."
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <MortalidadeCard uf={municipio.uf} dados={saude.mortalidadeInfantil} />
          </div>
        </section>
      )}
      {municipio.codigoIbge && <PoliticaSection municipioId={municipio.codigoIbge} />}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card className="p-5">
          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <Building2 className="h-4 w-4 text-primary" />
                Dados gerais
              </div>
              <MetricRow label="Município" value={`${municipio.nome}/${municipio.uf}`} />
              <MetricRow label="Região" value={analytics.regiao} />
              <MetricRow label="População" value={formatNum(municipio.populacao)} />
              <MetricRow label="Porte" value={municipio.porte} />
              <MetricRow
                label={municipio.pibAno ? `PIB (IBGE ${municipio.pibAno}, R$ mi)` : "PIB estimado"}
                value={analytics.pib === null ? "Sem dado" : formatBRL(analytics.pib)}
              />
              <MetricRow
                label="PIB per capita"
                value={
                  analytics.pibPerCapita === null ? "Sem dado" : formatBRL(analytics.pibPerCapita)
                }
              />
            </div>

            <div>
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <LineChart className="h-4 w-4 text-primary" />
                Indicadores financeiros
              </div>
              {financialRows.map((row) => (
                <MetricRow key={row.label} label={row.label} value={row.value} />
              ))}
            </div>

            <div>
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <HeartPulse className="h-4 w-4 text-primary" />
                Indicadores sociais
              </div>
              {socialRows.map((row) => (
                <MetricRow key={row.label} label={row.label} value={row.value} />
              ))}
              <MetricRow
                label={municipio.codigoIbge ? "Pontualidade SICONFI" : "Transparência"}
                value={
                  municipio.transparencia === null ? "Sem dado" : `${municipio.transparencia}/100`
                }
              />
              <MetricRow
                label="Eficiência"
                value={municipio.eficiencia === null ? "Sem dado" : `${municipio.eficiencia}/100`}
              />
            </div>
          </div>
        </Card>

        {analytics.score === null ? (
          <ChartCard title="Score municipal" description="Ainda não calculado com dados oficiais">
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                O score junta educação, saúde, gestão fiscal, infraestrutura e transparência.
                Educação e saúde ainda não têm indicador oficial integrado para todas as cidades,
                então preferimos não mostrar uma nota inventada. Por enquanto, só as partes que já
                vêm de dados oficiais:
              </p>
              <ScoreBar label="Gestão fiscal" value={analytics.scoreBreakdown.gestaoFiscal} />
              <ScoreBar
                label="Pontualidade no SICONFI"
                value={analytics.scoreBreakdown.transparencia}
              />
            </div>
          </ChartCard>
        ) : (
          <ChartCard
            title="Composição do score"
            description="Peso inicial: educação, saúde, gestão fiscal, infraestrutura e transparência"
          >
            <div className="space-y-4">
              <div className="flex items-end justify-between">
                <div>
                  <div className="font-numeric text-5xl font-semibold tabular-nums text-primary">
                    {analytics.score}
                  </div>
                  <div className="text-sm text-muted-foreground">{scoreLabel}</div>
                </div>
                <SeverityBadge
                  level={
                    analytics.score < 50 ? "Crítico" : analytics.score < 65 ? "Atenção" : "Saudável"
                  }
                />
              </div>
              <ScoreBar label="Educação" value={analytics.scoreBreakdown.educacao} />
              <ScoreBar label="Saúde" value={analytics.scoreBreakdown.saude} />
              <ScoreBar label="Gestão fiscal" value={analytics.scoreBreakdown.gestaoFiscal} />
              <ScoreBar label="Infraestrutura" value={analytics.scoreBreakdown.infraestrutura} />
              <ScoreBar label="Transparência" value={analytics.scoreBreakdown.transparencia} />
            </div>
          </ChartCard>
        )}
      </div>

      <ChartCard
        title="Alertas analíticos"
        description="Eventos gerados por regras iniciais do motor analítico"
      >
        {/* No celular, cada alerta vira um bloco empilhado em vez de linha de tabela. */}
        <ul className="flex flex-col divide-y divide-border md:hidden">
          {analytics.alerts.map((alert) => (
            <li key={alert.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
              <SeverityBadge level={alert.level} />
              <div className="text-sm font-medium">{alert.title}</div>
              <p className="text-xs text-muted-foreground">{alert.description}</p>
              <p className="text-xs text-muted-foreground">Fonte: {alert.source}</p>
            </li>
          ))}
          {analytics.alerts.length === 0 && (
            <li className="py-6 text-center text-sm text-muted-foreground">
              Nenhum alerta analítico gerado para este município.
            </li>
          )}
        </ul>
        <Table className="hidden md:table">
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs">Severidade</TableHead>
              <TableHead className="text-xs">Alerta</TableHead>
              <TableHead className="text-xs">Fonte</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {analytics.alerts.map((alert) => (
              <TableRow key={alert.id}>
                <TableCell>
                  <SeverityBadge level={alert.level} />
                </TableCell>
                <TableCell>
                  <div className="font-medium">{alert.title}</div>
                  <div className="text-xs text-muted-foreground">{alert.description}</div>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{alert.source}</TableCell>
              </TableRow>
            ))}
            {analytics.alerts.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-10 text-center text-sm text-muted-foreground">
                  Nenhum alerta analítico gerado para este município.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Composição das receitas"
          description="Origens da receita municipal no exercício de 2025"
        >
          <BarList
            ariaLabel="Receitas por origem"
            items={receitaChartData.map((d) => ({ label: d.nome, value: d.valor }))}
            format={formatBRL}
          />
        </ChartCard>

        <ChartCard
          title="Composição das despesas"
          description="Funções de despesa municipal no exercício de 2025"
        >
          <BarList
            ariaLabel="Despesas por função"
            items={despesaChartData.map((d) => ({ label: d.nome, value: d.valor }))}
            format={formatBRL}
          />
        </ChartCard>
      </div>

      <ChartCard
        title="Histórico fiscal municipal"
        description="Série sintética por exercício para preparar o contrato da API"
      >
        <div className="h-64 w-full sm:h-80">
          <ResponsiveContainer>
            <RechartsLineChart
              data={serieHistorica}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <CartesianGrid {...chartGrid} />
              <XAxis {...chartAxis} dataKey="exercicio" />
              <YAxis {...chartAxis} width={52} tickFormatter={formatAxisNumber} />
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
              <Line
                type="monotone"
                dataKey="fpm"
                name="FPM"
                stroke="var(--chart-3)"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={{ r: 2 }}
              />
            </RechartsLineChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      {/* Cidade real (código IBGE): contratos do PNCP. Os dados fictícios só existem no modo mock. */}
      {municipio.codigoIbge ? (
        <>
          <ContratosVinculados dados={contratosPncp} sinais={sinais} fornecedores={fornecedores} />
          <FornecedoresOficiais dados={fornecedores} contratos={contratosPncp} />
        </>
      ) : (
        <ChartCard
          title="Contratos vinculados"
          description="Principais contratos do município e risco preliminar de concentração"
        >
          <ul className="flex flex-col divide-y divide-border md:hidden">
            {contratos.map((contrato) => (
              <li key={contrato.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-sm font-medium">{contrato.fornecedor}</span>
                  <span className="shrink-0 font-numeric text-sm font-semibold tabular-nums">
                    {formatBRL(contrato.valor)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{contrato.objeto}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary" className="text-xs">
                    {contrato.categoria}
                  </Badge>
                  <span className="tabular-nums">
                    {formatDateBR(contrato.inicio)} → {formatDateBR(contrato.fim)}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  Risco de concentração
                  <SeverityBadge
                    level={
                      contrato.riscoConcentracao === "Alto"
                        ? "Crítico"
                        : contrato.riscoConcentracao === "Médio"
                          ? "Atenção"
                          : "Saudável"
                    }
                  />
                </div>
              </li>
            ))}
            {contratos.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">
                Nenhum contrato vinculado a este município.
              </li>
            )}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Fornecedor / Objeto</TableHead>
                  <TableHead className="text-xs">Categoria</TableHead>
                  <TableHead className="text-xs text-right">Valor</TableHead>
                  <TableHead className="text-xs">Vigência</TableHead>
                  <TableHead className="text-xs">Risco</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contratos.map((contrato) => (
                  <TableRow key={contrato.id}>
                    <TableCell>
                      <div className="font-medium">{contrato.fornecedor}</div>
                      <div className="text-xs text-muted-foreground">{contrato.objeto}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-xs">
                        {contrato.categoria}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      {formatBRL(contrato.valor)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateBR(contrato.inicio)} → {formatDateBR(contrato.fim)}
                    </TableCell>
                    <TableCell>
                      <SeverityBadge
                        level={
                          contrato.riscoConcentracao === "Alto"
                            ? "Crítico"
                            : contrato.riscoConcentracao === "Médio"
                              ? "Atenção"
                              : "Saudável"
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
                {contratos.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      Nenhum contrato vinculado a este município.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </ChartCard>
      )}
    </div>
  );
}
