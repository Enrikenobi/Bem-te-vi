import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  Calculator,
  Database,
  FileCheck,
  FileSearch,
  Scale,
  ShieldCheck,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useFontesDadosData, useObservaDataSource } from "@/hooks/use-observa-data";

export const Route = createFileRoute("/metodologia")({
  head: () => ({
    meta: [
      { title: "Metodologia — Bem-te-vi" },
      {
        name: "description",
        content:
          "Fontes, critérios, fórmulas e regras analíticas utilizadas pela plataforma Bem-te-vi.",
      },
    ],
  }),
  component: MetodologiaPage,
});

const scoreWeights = [
  { label: "Educação", value: 30 },
  { label: "Saúde", value: 25 },
  { label: "Gestão Fiscal", value: 20 },
  { label: "Infraestrutura", value: 15 },
  { label: "Transparência", value: 10 },
];

const fiscalClasses = [
  { range: "0-20%", label: "Muito Baixa" },
  { range: "20-40%", label: "Baixa" },
  { range: "40-60%", label: "Média" },
  { range: "60-80%", label: "Alta" },
  { range: "80-100%", label: "Muito Alta" },
];

const alertRules = [
  {
    title: "Despesa acima da receita",
    description: "Gera alerta crítico quando a despesa estimada supera a receita total.",
    source: "Regra fiscal: despesa / receita",
  },
  {
    title: "Dependência fiscal alta",
    description: "Gera atenção a partir de 60% e alerta crítico a partir de 80% de dependência.",
    source: "Indicador de dependência fiscal",
  },
  {
    title: "Transparência abaixo do recomendado",
    description: "Gera atenção quando o índice de transparência fica abaixo de 55 pontos.",
    source: "Índice de transparência",
  },
  {
    title: "Receita per capita alta com baixa eficiência",
    description: "Indica municípios com boa capacidade arrecadatória e baixa eficiência relativa.",
    source: "Receita per capita x eficiência",
  },
  {
    title: "Score municipal crítico",
    description: "Gera alerta crítico quando o score municipal fica abaixo de 45 pontos.",
    source: "Score Municipal Bem-te-vi",
  },
];

// Sinais de alerta dos contratos (fase 1): só o que a prefeitura declarou no PNCP.
const sinaisContratos = [
  {
    titulo: "Sem licitação",
    regra:
      "O contrato saiu de uma dispensa ou inexigibilidade de licitação. Mostramos o artigo de lei que a prefeitura citou e um rótulo curto do motivo (emergência, valor baixo, artista, fornecedor exclusivo).",
    normal:
      "A Lei 14.133 prevê esses casos. Compras de valor baixo e contratações por emergência são comuns e legais.",
  },
  {
    titulo: "Orçamento sigiloso",
    regra:
      "A prefeitura marcou a contratação como parcial ou totalmente sigilosa no PNCP. O valor do contrato continua público; fica oculta a estimativa de preço feita antes.",
    normal:
      "A Lei 14.133 (art. 24) permite o sigilo do orçamento estimado para não orientar os preços das propostas.",
  },
  {
    titulo: "Sanção em vigor na data",
    regra:
      "O CNPJ do fornecedor está no CEIS ou no CNEP da CGU com uma sanção cujo período cobre a data de assinatura do contrato. Atualizado todo mês com o arquivo mais recente da CGU.",
    normal:
      "Muitas sanções valem só para o órgão que puniu ou para outra esfera de governo; o registro da CGU diz a abrangência.",
  },
  {
    titulo: "Empresa aberta pouco antes",
    regra:
      "A matriz da empresa foi aberta até 6 meses antes da assinatura do contrato, segundo o cadastro do CNPJ na Receita Federal.",
    normal:
      "Empresas novas podem vencer contratos de forma legítima, e às vezes uma empresa antiga é reaberta com outro CNPJ.",
  },
  {
    titulo: "Contrato muito maior que o capital",
    regra: "O valor do contrato passa de 10 vezes o capital social declarado na Receita.",
    normal:
      "Capital social baixo é comum e legal; ele não mede faturamento nem capacidade de entregar.",
  },
  {
    titulo: "Sócio com nome de candidato",
    regra:
      "Um sócio pessoa física tem o mesmo nome de um candidato do TSE (2016 a 2024). Até 2022 o TSE publicava o CPF: só mostramos se os 6 dígitos do CPF que a Receita divulga batem. Em 2024 o TSE não publica CPF, então só vale o mesmo nome na própria cidade que contratou, ou alguém já confirmado pelo CPF em outra eleição.",
    normal:
      'Ser sócio e ter sido candidato não é proibido. As restrições valem para quem tem cargo ou mandato ligado à prefeitura que contrata, e nome igual pode ser outra pessoa: o site diz "mesmo nome", nunca que é a mesma pessoa.',
  },
  {
    titulo: "Sócio na folha da cidade",
    regra:
      "Um sócio pessoa física tem o mesmo nome e os mesmos 6 dígitos do CPF de alguém na folha de pagamento da prefeitura ou da câmara da cidade que contratou. Por enquanto só na Paraíba, onde o TCE-PB publica a folha de todos os municípios.",
    normal:
      "A Lei 14.133 (arts. 9º e 14) restringe contratar empresa de quem trabalha no órgão contratante, mas não em todos os casos; só o processo da contratação mostra se havia impedimento. Aposentados e pensionistas não entram.",
  },
  {
    titulo: "Fornecedor concentra o gasto",
    regra:
      "Um só fornecedor ficou com 30% ou mais do valor contratado pela prefeitura no ano, ou os cinco maiores com 80% ou mais.",
    normal:
      "Cidades pequenas têm poucos fornecedores, e uma obra grande pode dominar o ano sozinha.",
  },
  {
    titulo: "Valor fora do padrão",
    regra:
      "Contrato acima de 20% da receita anual da prefeitura (fora concessões e PPPs) fica listado e fora das somas.",
    normal:
      "Quase sempre é erro de digitação no PNCP, como R$ 1,5 bilhão no lugar de R$ 1,5 milhão.",
  },
];

function FormulaCard({
  title,
  formula,
  description,
}: {
  title: string;
  formula: string;
  description: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <Calculator className="h-4 w-4 text-primary" />
        <h3 className="font-display text-sm font-semibold">{title}</h3>
      </div>
      <div className="mt-3 rounded-md bg-muted/50 p-3 font-mono text-xs text-foreground">
        {formula}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{description}</p>
    </Card>
  );
}

function MetodologiaPage() {
  const fontesDados = useFontesDadosData();
  const { source } = useObservaDataSource();
  const dadosReais = source.kind === "api";
  // Lista do ETL (metadata.camposSimulados): o que ainda não tem fonte oficial e por isso aparece
  // como "sem dado" no site, nunca com número estimado.
  const semFonte = source.kind === "api" ? (source.simulatedFields ?? []) : [];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Metodologia"
        description="Fórmulas, pesos, fontes, regras de alerta e limitações usadas pelo motor analítico."
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <Card className="p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">Visão Geral</h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              O Bem-te-vi organiza dados públicos municipais em uma camada canônica, calcula
              indicadores derivados e gera alertas auditáveis. Nesta fase, os dados ainda são
              demonstrativos, mas o desenho técnico já separa fonte, cálculo, classificação e
              explicação para preparar a sincronização com APIs reais.
            </p>
          </Card>

          <Card className="p-6">
            <div className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">
                Semáforo fiscal e quem financia
              </h2>
            </div>
            <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>
                <strong className="text-foreground">Gasta mais do que arrecada:</strong> despesa
                empenhada maior que a receita no balanço anual (DCA/SICONFI). Vermelho quando
                acontece em 3 anos ou mais, ou em todos os anos entregues; amarelo quando acontece
                em algum ano. Um ano isolado pode ser obra paga com dinheiro guardado.
              </li>
              <li>
                <strong className="text-foreground">Dinheiro para pagar as contas:</strong>{" "}
                disponibilidade de caixa líquida dos recursos não vinculados, depois dos restos a
                pagar, no relatório de gestão fiscal (RGF) do 3º quadrimestre ou do 2º semestre.
              </li>
              <li>
                <strong className="text-foreground">Salários:</strong> despesa com pessoal sobre a
                receita corrente líquida ajustada, no RGF. Limite de 54% para prefeituras e de 49%
                para o Executivo estadual; amarelo acima de 90% do limite.
              </li>
              <li>
                <strong className="text-foreground">Nota do Tesouro:</strong> Capacidade de
                Pagamento (CAPAG) publicada pelo Tesouro Nacional. A e B verdes, C amarelo, D
                vermelho.
              </li>
              <li>
                <strong className="text-foreground">De onde vem cada R$ 100:</strong> receita bruta
                do balanço dividida em arrecadação própria, transferências da União, do estado,
                Fundeb, empréstimos e outras. Dependência é União + estado + Fundeb sobre a receita
                total. Depender de repasses não é o mesmo que ter déficit: o FPM existe para isso.
              </li>
              <li>
                <strong className="text-foreground">Não paga a própria estrutura:</strong>{" "}
                arrecadação própria menor que a despesa com a câmara (função Legislativa) mais a
                função Administração.
              </li>
              <li>
                <strong className="text-foreground">Emendas parlamentares:</strong> valores pagos
                pela União a cada ente, por ano, segundo o Tesouro Transparente, incluindo as
                transferências especiais ("emenda Pix").
              </li>
              <li>
                <strong className="text-foreground">Quem mandou cada emenda:</strong> pagamentos por
                favorecido do Portal da Transparência (CGU), que trazem o autor (deputado, senador,
                bancada ou comissão). Entram só pagamentos à prefeitura e aos fundos municipais,
                pelo ano do pagamento; empresas, entidades e governos estaduais ficam de fora. Por
                isso o total por cidade pode diferir do Tesouro Transparente.
              </li>
            </ul>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <FormulaCard
              title="Dependência Fiscal"
              formula="(FPM + Fundeb + SUS + Convênios + Emendas) / Receita Total"
              description="Mede quanto o município depende de transferências para sustentar sua operação."
            />
            <FormulaCard
              title="Autossuficiência"
              formula="Receita Própria / Receita Total"
              description="Mede a capacidade relativa de arrecadação própria do município."
            />
            <FormulaCard
              title="Pressão Fiscal"
              formula="Despesa Total / Receita Total"
              description="Indica se a despesa está próxima, igual ou acima da receita disponível."
            />
            <FormulaCard
              title="Risco de Concentração"
              formula="Valor do Contrato / Despesa Municipal"
              description="Classifica contratos em risco baixo, médio ou alto conforme peso relativo no orçamento."
            />
          </div>

          <Card className="p-6">
            <div className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">Score Municipal</h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              O score combina dimensões fiscais, sociais e de transparência em uma escala de 0 a
              100. Os pesos são iniciais e deverão ser versionados.
              {dadosReais &&
                " Com os dados reais ele ainda não é calculado: educação e saúde não têm indicador oficial integrado para todas as cidades, e o site prefere não mostrar uma nota estimada."}
            </p>
            <div className="mt-5 grid gap-3 md:grid-cols-5">
              {scoreWeights.map((item) => (
                <div key={item.label} className="rounded-md border border-border p-3">
                  <div className="text-xs text-muted-foreground">{item.label}</div>
                  <div className="mt-1 font-numeric text-xl font-semibold tabular-nums">
                    {item.value}%
                  </div>
                  <Progress value={item.value} className="mt-3" />
                </div>
              ))}
            </div>
          </Card>

          <Card id="sinais" className="scroll-mt-24 p-6">
            <div className="flex items-center gap-2">
              <FileSearch className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">Sinais de alerta nos contratos</h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Um sinal de alerta mostra um fato verificável que merece um olhar mais atento. Ele não
              afirma irregularidade, e cada sinal traz o motivo pelo qual o fato pode ser normal.
              Nesta primeira fase, todos os sinais repetem o que a própria prefeitura declarou no
              PNCP (Portal Nacional de Contratações Públicas).
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {sinaisContratos.map((sinal) => (
                <div key={sinal.titulo} className="rounded-md border border-border p-4">
                  <div className="font-display text-sm font-semibold">{sinal.titulo}</div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {sinal.regra}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    <span className="font-medium text-foreground">Pode ser normal: </span>
                    {sinal.normal}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Limites: o PNCP só tem o que a prefeitura publicou, e cidades com até 20 mil
              habitantes têm até 2027 para publicar tudo. A contagem de contratos sem licitação é um
              mínimo: lemos as dispensas e inexigibilidades publicadas a partir de outubro do ano
              anterior. O orçamento sigiloso é conferido contrato a contrato, a partir dos maiores
              de cada cidade, porque a API do PNCP limita as consultas; contratos ainda não
              conferidos aparecem sem essa etiqueta. Cadastro, sanções e sócios valem para os
              maiores fornecedores de cada cidade e usam a versão mensal mais recente da Receita e o
              último arquivo da CGU; a situação de hoje pode ser diferente da data do contrato. CPF
              de sócio aparece só como a Receita publica, mascarado, e não mostramos endereços.
              Achou um erro?{" "}
              <a
                href="https://github.com/Enrikenobi/observa-brasil-data/issues/new/choose"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline-offset-4 hover:underline"
              >
                Avise pelo GitHub
              </a>
              .
            </p>
          </Card>

          <Card className="p-6">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">Regras de Alerta</h2>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {alertRules.map((rule) => (
                <div key={rule.title} className="rounded-md border border-border p-4">
                  <div className="font-display text-sm font-semibold">{rule.title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {rule.description}
                  </p>
                  <Badge variant="secondary" className="mt-3 text-[10px]">
                    {rule.source}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <aside className="flex flex-col gap-4">
          <Card className="p-4">
            <div className="flex items-center gap-2">
              <FileCheck className="h-4 w-4 text-primary" />
              <div className="font-display text-sm font-semibold">Classificação Fiscal</div>
            </div>
            <div className="mt-3 space-y-2">
              {fiscalClasses.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2 text-sm"
                >
                  <span className="text-muted-foreground">{item.range}</span>
                  <span className="font-medium">{item.label}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              <div className="font-display text-sm font-semibold">Fontes Esperadas</div>
            </div>
            <div className="mt-3 space-y-3">
              {fontesDados.map((fonte) => (
                <div key={fonte.id} className="border-l-2 border-primary pl-3">
                  <div className="text-sm font-medium">{fonte.nome}</div>
                  <div className="text-xs text-muted-foreground">{fonte.orgao}</div>
                  <div className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                    {fonte.periodicidade}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Versão</div>
            <div className="mt-1 font-display text-lg font-semibold">
              {dadosReais ? "Dados públicos oficiais" : "v1.0 · demonstração"}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {dadosReais
                ? `Dados atualizados em ${source.updatedAt.split("-").reverse().join("/")}`
                : "Última revisão: 02/06/2026"}
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Limitações</div>
            {dadosReais ? (
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Todos os números vêm de fontes oficiais (IBGE, SICONFI, Tesouro, DATASUS, PNCP e
                TSE).
                {semFonte.length > 0 &&
                  ` Ainda sem fonte oficial integrada, e por isso mostrados como "sem dado": ${semFonte.join(", ")}.`}
              </p>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Os valores atuais são fictícios e determinísticos. Em produção, cada indicador
                deverá registrar fonte, competência, data de carga, qualidade e divergências entre
                bases oficiais.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
