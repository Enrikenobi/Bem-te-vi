import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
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
import { ParaOndeVai } from "@/components/contas/para-onde-vai";
import { PisosCard } from "@/components/contas/pisos-card";
import { IdebCard } from "@/components/educacao/ideb-card";
import { MortalidadeCard } from "@/components/saude/mortalidade-card";
import { VacinasCard } from "@/components/saude/vacinas-card";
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
  useEmendasMunicipio,
  useFornecedoresMunicipio,
  useMunicipioProfileData,
  useSinaisMunicipio,
} from "@/hooks/use-observa-data";
import type { FornecedoresMunicipio, SinaisMunicipio } from "@/lib/api/contracts-sinais";
import { municipioIdFromParam, municipioPathParam } from "@/lib/municipio-url";
import { seoMunicipioFn } from "@/lib/api/seo-municipio.functions";
import { seoMunicipio } from "@/lib/seo-municipio";
import {
  fraseEstrutura,
  resumoCidade,
  semaforo,
  ultimoAnoFontes,
  type EmendasExibidas,
} from "@/lib/contas";
import { formatMilhoes, formatReais } from "@/lib/format";
import { getScoreLabel } from "@/lib/analytics";
import { formatBRL, formatDateBR, formatNum } from "@/lib/observa-data";

export const Route = createFileRoute("/municipios/$id")({
  // Título e descrição saem do índice real de cidades, no servidor, para o Google e para quem
  // compartilha o link. Falha aqui não pode derrubar a página: vira o texto genérico.
  loader: async ({ params }) => {
    try {
      return { seo: await seoMunicipioFn({ data: { id: municipioIdFromParam(params.id) } }) };
    } catch {
      return { seo: null };
    }
  },
  staleTime: Infinity,
  head: ({ loaderData }) => {
    const seo = seoMunicipio(loaderData?.seo ?? null);
    return {
      meta: [
        { title: seo.title },
        { name: "description", content: seo.description },
        { property: "og:title", content: seo.title },
        { property: "og:description", content: seo.description },
        { name: "twitter:title", content: seo.title },
        { name: "twitter:description", content: seo.description },
        ...(seo.url ? [{ property: "og:url", content: seo.url }] : []),
      ],
      links: seo.url ? [{ rel: "canonical", href: seo.url }] : [],
    };
  },
  component: MunicipioProfilePage,
});

/** "R$ 777,52", "14,3 por mil nascidos", "93,2 de 100": unidade no lugar certo e vírgula decimal. */
function formatIndicador(valor: number, unidade: string) {
  const n = valor.toLocaleString("pt-BR", { maximumFractionDigits: unidade === "R$" ? 0 : 1 });
  if (unidade === "R$") return `R$ ${n}`;
  if (unidade === "%") return `${n}%`;
  if (unidade === "score") return `${n} de 100`;
  return `${n} ${unidade}`;
}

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
  anoDespesas,
  pisos,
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
  anoDespesas: number;
  pisos: ReturnType<typeof useMunicipioProfileData>["data"]["pisos"];
}) {
  const ultimo = ultimoAnoFontes(fontes);
  const estrutura = fraseEstrutura(contas.estrutura.cobertura);
  // O card de emendas mostra o Portal da Transparência (CGU) quando o arquivo existe; o texto de
  // compartilhar usa o mesmo número para não mandar um valor diferente do que está na tela.
  const emendasCgu = useEmendasMunicipio(municipioId);
  // Mesmo ano que o card destaca: o último ano fechado com dado.
  const anosCgu = emendasCgu.data?.anos.slice(0, 6) ?? [];
  const anoCgu =
    anosCgu.find((a) => a.ano < new Date().getFullYear()) ?? (anosCgu.length ? anosCgu[0] : null);
  const emendasExibidas: EmendasExibidas | null =
    !emendasCgu.error && anoCgu ? { total: anoCgu.total, ano: anoCgu.ano } : null;
  return (
    <section id="contas" className="flex scroll-mt-24 flex-col gap-4">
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
          <h3 className="text-base font-semibold">Para onde vai cada R$ 100 ({anoDespesas})</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Imposto não tem destino próprio: IPTU, ISS e repasses entram no mesmo caixa. Isto é como
            a prefeitura gastou o caixa todo, por área.
          </p>
          <ParaOndeVai funcoes={despesasAno} />
        </Card>
        <PisosCard pisos={pisos} exercicio={contas.exercicio} />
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
        frases={resumoCidade(nome, contas, fontes, emendasExibidas)}
        caminho={caminho}
        arquivo={`bemtevi-${caminho.split("/").pop()}`}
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
    educacao,
    serieHistorica,
    shows,
    contratosPncp,
    pisos,
  } = data;
  // Sinais de alerta dos contratos: arquivo à parte, só para cidade real com contratos.
  const { sinais } = useSinaisMunicipio(contratosPncp ? (municipio?.codigoIbge ?? null) : null);
  const { fornecedores } = useFornecedoresMunicipio(
    contratosPncp ? (municipio?.codigoIbge ?? null) : null,
  );

  // Título da aba com o nome da cidade (o cabeçalho do servidor só conhece o código IBGE).
  useEffect(() => {
    if (municipio) document.title = `${municipio.nome}/${municipio.uf} — Bem-te-vi`;
  }, [municipio]);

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
  const real = Boolean(municipio.codigoIbge);
  // Cidade real: receita própria sobre a receita total, sem os limites de 8% e 92% da simulação.
  const receitaPropriaPct = Math.round(
    real && municipio.receita > 0
      ? ((municipio.receitaPropria ?? 0) / municipio.receita) * 100
      : analytics.autossuficiencia * 100,
  );
  const fontesAno = ultimoAnoFontes(fontes);
  // Transferências com a mesma definição da dependência (União + estado + Fundeb), para os
  // números do topo e de "De onde vem cada R$ 100" fecharem entre si.
  const transferenciasMi =
    real && fontesAno
      ? (Math.max(0, fontesAno[1].uniao) +
          Math.max(0, fontesAno[1].estado) +
          Math.max(0, fontesAno[1].fundeb)) /
        1e6
      : analytics.transferencias;
  // Valores em R$ milhões -> "R$ 42 mi", "R$ 30 mil", "R$ 11 bi".
  const mi = (v: number | null | undefined) => (v == null ? "Sem dado" : formatReais(v * 1e6));
  // Valor zero no balanço de algo que toda prefeitura tem (FPM, administração) é falta de
  // lançamento, não zero de verdade: aparece como "sem dado".
  const fpmMi = analytics.fpm > 0 ? analytics.fpm : null;
  // Com as contas da fase 2, a dependência vem das fontes da receita (União, estado e Fundeb).
  const dependenciaPct = Math.round(contas?.dependencia ?? analytics.dependenciaFiscal * 100);

  const ano = municipio.exercicio;
  const financialRows = [
    { label: `Receita total (${ano})`, value: mi(municipio.receita) },
    { label: "Receita por habitante", value: formatBRL(municipio.receitaPerCapita) },
    { label: `Despesa total (${ano})`, value: mi(municipio.despesa) },
    { label: "Despesa por habitante", value: formatBRL(analytics.despesaPerCapita) },
    {
      label: real ? "Arrecadação própria" : "Receita própria estimada",
      value: mi(analytics.receitaPropria),
    },
    {
      label: real ? "Da União, do estado e do Fundeb" : "Transferências estimadas",
      value: mi(transferenciasMi),
    },
    { label: real ? "FPM" : "FPM estimado", value: mi(fpmMi) },
  ];

  const socialRows = indicadores
    // PIB por habitante já aparece em "Dados gerais".
    .filter((indicador) => ["Educação", "Saúde"].includes(indicador.categoria))
    .slice(0, 4)
    .map((indicador) => ({
      label: indicador.nome.replace("per capita", "por habitante"),
      value: formatIndicador(indicador.valor, indicador.unidade),
    }));

  // Funções e origens com zero no balanço ficam fora das barras e são citadas como sem registro.
  const receitaChartData = receitas
    .filter((r) => r.valor > 0)
    .map((receita) => ({
      nome:
        receita.origem === "Fundeb" && real
          ? "Fundeb (com complementação da União)"
          : receita.origem,
      valor: receita.valor,
    }));
  const receitasSemRegistro = receitas.filter((r) => r.valor <= 0).map((r) => r.origem);
  const despesaChartData = despesas
    .filter((d) => d.valor > 0)
    .map((despesa) => ({ nome: despesa.funcao, valor: despesa.valor }));
  const despesasSemRegistro = despesas.filter((d) => d.valor <= 0).map((d) => d.funcao);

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

      {real && (
        <nav aria-label="Nesta página" className="flex flex-wrap gap-2 text-sm">
          {[
            contas && ["#contas", "Contas"],
            educacao?.ideb && ["#educacao", "Educação"],
            (saude?.mortalidadeInfantil || saude?.vacinas) && ["#saude", "Saúde"],
            ["#politica", "Prefeito e câmara"],
            ["#dados", "Dados gerais"],
            ["#orcamento", "Receitas e despesas"],
            ["#contratos", "Contratos"],
          ]
            .filter((x): x is [string, string] => Boolean(x))
            .map(([href, rotulo]) => (
              <a
                key={href}
                href={href}
                className="min-h-9 rounded-full border border-border px-3 py-1.5 text-muted-foreground hover:border-primary hover:text-foreground"
              >
                {rotulo}
              </a>
            ))}
        </nav>
      )}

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
              ? `vem da União, do estado e do Fundeb; ${receitaPropriaPct}% é arrecadação própria e o resto, empréstimos e outras receitas`
              : analytics.dependenciaFiscalLabel
          }
          icon={Landmark}
        />
        <KpiCard
          label={real ? "Arrecadação própria" : "Autossuficiência"}
          value={`${receitaPropriaPct}%`}
          hint={
            real
              ? "da receita sai de IPTU, ISS, taxas e outras receitas da própria prefeitura"
              : analytics.autossuficienciaLabel
          }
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
          anoDespesas={municipio.exercicio ?? contas.exercicio}
          pisos={pisos}
        />
      )}

      {!contas && contratosPncp && (
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ContratosCard dados={contratosPncp} sinais={sinais} fornecedores={fornecedores} />
        </div>
      )}

      {educacao?.ideb && (
        <section id="educacao" className="flex scroll-mt-24 flex-col gap-4">
          <SectionHeading
            title="Escolas da prefeitura"
            description="Resultado que o gasto com educação deveria melhorar, medido pelo INEP."
          />
          <IdebCard uf={municipio.uf} dados={educacao.ideb} />
        </section>
      )}

      {(saude?.mortalidadeInfantil || saude?.vacinas) && (
        <section id="saude" className="flex scroll-mt-24 flex-col gap-4">
          <SectionHeading
            title="Saúde das crianças"
            description="Resultado que o gasto com saúde deveria melhorar, medido pelo Ministério da Saúde."
          />
          <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {saude.mortalidadeInfantil && (
              <MortalidadeCard uf={municipio.uf} dados={saude.mortalidadeInfantil} />
            )}
            {saude.vacinas && <VacinasCard dados={saude.vacinas} />}
          </div>
        </section>
      )}
      {municipio.codigoIbge && (
        <div id="politica" className="scroll-mt-24">
          <PoliticaSection municipioId={municipio.codigoIbge} />
        </div>
      )}

      <div id="dados" className="grid scroll-mt-24 gap-4 lg:grid-cols-[1fr_360px]">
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
                label={municipio.pibAno ? `PIB (IBGE ${municipio.pibAno})` : "PIB estimado"}
                value={analytics.pib === null ? "Sem dado" : mi(analytics.pib)}
              />
              <MetricRow
                label={
                  municipio.pibAno && municipio.populacaoPibAno
                    ? `PIB por habitante (${municipio.pibAno}, população de ${municipio.pibAno})`
                    : "PIB per capita"
                }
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
                label={municipio.codigoIbge ? "Pontualidade no SICONFI" : "Transparência"}
                value={
                  municipio.transparencia === null
                    ? "Sem dado"
                    : formatIndicador(municipio.transparencia, "score")
                }
              />
              {!real && (
                <MetricRow
                  label="Eficiência"
                  value={
                    municipio.eficiencia === null
                      ? "Sem dado"
                      : formatIndicador(municipio.eficiencia, "score")
                  }
                />
              )}
            </div>
          </div>
        </Card>

        {analytics.score === null ? (
          <ChartCard
            title="Nota geral do município (em construção)"
            description="Ainda sem nota: faltam dados oficiais de educação e saúde para todas as cidades"
          >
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

      <div id="orcamento" className="grid scroll-mt-24 gap-4 lg:grid-cols-2">
        <ChartCard
          title="Composição das receitas"
          description={`Por tipo de receita, no balanço de ${ano}. Em "De onde vem cada R$ 100" o dinheiro aparece por quem paga: o SUS se divide entre União e estado, e a complementação da União ao Fundeb conta como Governo federal.`}
        >
          <BarList
            ariaLabel="Receitas por origem"
            items={receitaChartData.map((d) => ({ label: d.nome, value: d.valor }))}
            format={formatMilhoes}
          />
          {receitasSemRegistro.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              Sem registro no balanço: {receitasSemRegistro.join(", ")}.
            </p>
          )}
        </ChartCard>

        <ChartCard
          title="Composição das despesas"
          description={`Despesa empenhada por área, no balanço de ${ano}.`}
        >
          <BarList
            ariaLabel="Despesas por função"
            items={despesaChartData.map((d) => ({ label: d.nome, value: d.valor }))}
            format={formatMilhoes}
          />
          {despesasSemRegistro.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              Sem registro no balanço: {despesasSemRegistro.join(", ")}. A prefeitura não lançou
              despesa nessas áreas ou lançou em outra; não quer dizer que gastou zero.
            </p>
          )}
        </ChartCard>
      </div>

      <ChartCard
        title="Receita, despesa e FPM ano a ano"
        description={
          real
            ? "Balanços anuais (DCA) entregues ao Tesouro, em R$ milhões."
            : "Série fictícia de demonstração."
        }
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
                  name === "score" ? Number(value).toFixed(0) : formatMilhoes(Number(value))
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
        <div id="contratos" className="flex scroll-mt-24 flex-col gap-6">
          <ContratosVinculados dados={contratosPncp} sinais={sinais} fornecedores={fornecedores} />
          <FornecedoresOficiais dados={fornecedores} contratos={contratosPncp} />
        </div>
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
