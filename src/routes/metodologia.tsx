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
import { ISSUES_URL } from "@/lib/site";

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
      "Contrato acima de 20% da receita anual da prefeitura (concessões e PPPs só acima da receita inteira), ou show de artista acima de R$ 5 milhões, fica listado e fora das somas.",
    normal:
      "Quase sempre é erro de digitação no PNCP, como R$ 1,5 bilhão no lugar de R$ 1,5 milhão.",
  },
];

// Fontes que o site usa de fato, com o que vem de cada uma e quando é atualizada.
const fontesUsadas = [
  {
    nome: "IBGE",
    oque: "População (estimativa anual), PIB municipal e região",
    quando: "Mensal (dia 10), segue a publicação do IBGE",
  },
  {
    nome: "SICONFI / Tesouro Nacional",
    oque: "Balanço anual (DCA): receitas, despesas por função e câmara; Relatório de Gestão Fiscal (pessoal e caixa); RREO do 6º bimestre (anexo 14): percentual aplicado em educação, FUNDEB e saúde contra o mínimo",
    quando: "Mensal (dia 10)",
  },
  {
    nome: "Tesouro Nacional (CAPAG)",
    oque: "Nota de capacidade de pagamento de municípios e estados",
    quando: "Mensal (dia 10)",
  },
  {
    nome: "Tesouro Transparente",
    oque: "FPM e total de emendas pagas a cada cidade (individuais, de bancada e Pix)",
    quando: "Mensal (dia 10)",
  },
  {
    nome: "Portal da Transparência (CGU)",
    oque: "Emendas por autor (deputado, senador, bancada, comissão), pelo ano do pagamento",
    quando: "Mensal (dia 13)",
  },
  {
    nome: "CGU: CEIS e CNEP",
    oque: "Empresas punidas (sanção em vigor na data do contrato)",
    quando: "Mensal (dia 14)",
  },
  {
    nome: "PNCP",
    oque: "Contratos e contratações das prefeituras, inclusive shows e dispensas",
    quando: "Mensal (dias 10 e 13), detalhe toda segunda",
  },
  {
    nome: "Receita Federal (CNPJ)",
    oque: "Data de abertura, capital social e sócios dos maiores fornecedores",
    quando: "Mensal (dia 14)",
  },
  {
    nome: "TSE",
    oque: "Prefeitos e vereadores eleitos, votos e bens declarados; prefeitos que se candidataram em 2026 (e por isso renunciaram até 4/4/2026). Mortes e cassações sem nova eleição entram por uma lista com fonte",
    quando: "Mensal (dia 12)",
  },
  {
    nome: "Ministério da Saúde (SIM e SINASC)",
    oque: "Óbitos de menores de 1 ano e nascidos vivos (mortalidade infantil)",
    quando: "Mensal (dia 10)",
  },
  {
    nome: "TCE-PB",
    oque: "Folha de pagamento dos municípios da Paraíba (sinal de sócio na folha)",
    quando: "Mensal (dia 14)",
  },
];

// Quantas cidades entram em cada número, e por quê.
const coberturas = [
  {
    numero: "5.570",
    texto: "municípios do IBGE. O DF não é município e entra só nas páginas de estados.",
  },
  {
    numero: "5.569",
    texto:
      "com balanço anual entregue. Cada cidade entra pelo último balanço: em dez/2026, 5.508 de 2025 e 61 de anos anteriores. É a base de /contas, /estados, /quem-financia e da home.",
  },
  {
    numero: "5.412",
    texto:
      "câmaras no custo total do Legislativo de 2025: soma só quem tem balanço desse ano, para não misturar anos num total em reais.",
  },
  {
    numero: "Menos",
    texto:
      "nas listas que dependem de outro relatório: caixa e salários só com o RGF do fim do ano, nota do Tesouro só onde ela foi calculada, contratos só de quem publicou no PNCP.",
  },
];

const limitacoes = [
  "Contrato não é pagamento: o PNCP traz o valor contratado. Contrato de vários anos (concessão, aluguel, coleta de lixo) entra com o valor total no ano em que foi publicado.",
  "Os contratos entram pelo ano de publicação no PNCP; a data mostrada é a da assinatura, que pode ser do ano anterior.",
  "Valor fora do padrão: contrato acima de 20% da receita do ano da prefeitura (concessões e PPPs só acima da receita inteira) ou show de artista acima de R$ 5 milhões fica listado, marcado e fora das somas.",
  'Zero no balanço de algo que toda prefeitura tem (FPM, administração) é falta de lançamento: aparece como "sem registro" ou "sem dado", nunca como zero.',
  "Emendas têm duas fontes: o Tesouro Transparente (total por cidade, usado nas listas e no mapa) e o Portal da Transparência (por autor, usado no ranking e no card da cidade). Contam datas diferentes, por isso os totais diferem um pouco.",
  "Médias e medianas: o mapa mostra a média simples das cidades de cada estado (e a média dos estados), sem peso por população. /quem-financia mostra a mediana das cidades. As duas respondem perguntas diferentes e não precisam bater.",
  'Imposto não tem destino próprio (art. 167, IV da Constituição): IPTU, ISS e repasses entram no mesmo caixa. "Para onde vai cada R$ 100" é a despesa empenhada do caixa inteiro por área (DCA), não o caminho de um imposto. Os pisos de saúde e educação são o percentual que o próprio governo declarou no RREO; o Tribunal de Contas pode recalcular.',
  "Câmara acima de 100% da receita própria é possível: ela é paga com o repasse da prefeitura, que sai do orçamento inteiro, inclusive do dinheiro da União e do estado.",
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
        description="De onde vem cada número do site, como é calculado, quantas cidades entram e os limites de cada base."
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <Card className="p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">Visão Geral</h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {dadosReais
                ? 'O Bem-te-vi junta bases públicas oficiais (Tesouro, IBGE, PNCP, CGU, TSE, Ministério da Saúde) sobre todos os municípios, calcula alguns indicadores simples a partir delas e mostra de onde vem cada número. Nada é estimado: o que não tem fonte oficial aparece como "sem dado". O código e os dados são abertos.'
                : "Modo de demonstração: os números desta instalação são fictícios, gerados para testar as telas."}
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
              title="Dependência (vem de fora)"
              formula="(Transferências da União + do estado + Fundeb) / Receita total"
              description="A mesma conta em todas as páginas. Transferências da União incluem FPM, SUS, educação (inclusive a complementação ao Fundeb), royalties e convênios. Dependência mais arrecadação própria não fecha 100%: o resto são empréstimos e outras receitas."
            />
            <FormulaCard
              title="Arrecadação própria"
              formula="(Impostos, taxas, contribuições, patrimonial, serviços e outras receitas correntes) / Receita total"
              description="Quanto da receita a prefeitura arrecada sozinha: IPTU, ISS, ITBI, taxas e afins."
            />
            <FormulaCard
              title="Resultado do ano"
              formula="Receita realizada − Despesa empenhada (balanço anual)"
              description="Negativo quer dizer que gastou mais do que arrecadou naquele ano."
            />
            <FormulaCard
              title="Salários"
              formula="Despesa com pessoal / Receita corrente líquida ajustada (RGF)"
              description="Conta da Lei de Responsabilidade Fiscal. Não é a mesma coisa que salários sobre a receita total."
            />
            <FormulaCard
              title="Concentração de fornecedores"
              formula="Valor do maior fornecedor / Valor contratado pela prefeitura no ano"
              description="Também a soma dos cinco maiores. Contratos fora do padrão ficam fora das duas somas."
            />
            <FormulaCard
              title="Paga a própria estrutura"
              formula="Arrecadação própria / (Câmara + Administração)"
              description="Abaixo de 1, a arrecadação própria não cobre nem a câmara e a administração. Sem dado quando a administração vem zerada no balanço."
            />
          </div>

          <Card className="p-6">
            <div className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">
                Nota geral do município{dadosReais ? " (em construção)" : ""}
              </h2>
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
                href={ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline-offset-4 hover:underline"
              >
                Avise pelo GitHub
              </a>
              .
            </p>
          </Card>

          <Card id="cobertura" className="scroll-mt-24 p-6">
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">Quantas cidades entram</h2>
            </div>
            <dl className="mt-4 grid gap-3 md:grid-cols-2">
              {coberturas.map((c) => (
                <div key={c.numero} className="rounded-md border border-border p-4">
                  <dt className="font-numeric text-lg font-bold">{c.numero}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{c.texto}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card id="limitacoes" className="scroll-mt-24 p-6">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-primary" />
              <h2 className="font-display text-xl font-semibold">Limites que convém saber</h2>
            </div>
            <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              {limitacoes.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </Card>

          {!dadosReais && (
            <Card className="p-6">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-primary" />
                <h2 className="font-display text-xl font-semibold">
                  Regras de alerta (demonstração)
                </h2>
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
          )}
        </div>

        <aside className="flex flex-col gap-4">
          {!dadosReais && (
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
          )}

          <Card id="fontes" className="scroll-mt-24 p-4">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              <div className="font-display text-sm font-semibold">
                {dadosReais ? "Fontes usadas e atualização" : "Fontes esperadas"}
              </div>
            </div>
            <div className="mt-3 space-y-3">
              {dadosReais
                ? fontesUsadas.map((fonte) => (
                    <div key={fonte.nome} className="border-l-2 border-primary pl-3">
                      <div className="text-sm font-medium">{fonte.nome}</div>
                      <div className="text-xs leading-relaxed text-muted-foreground">
                        {fonte.oque}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        Atualização: {fonte.quando}
                      </div>
                    </div>
                  ))
                : fontesDados.map((fonte) => (
                    <div key={fonte.id} className="border-l-2 border-primary pl-3">
                      <div className="text-sm font-medium">{fonte.nome}</div>
                      <div className="text-xs text-muted-foreground">{fonte.orgao}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {fonte.periodicidade}
                      </div>
                    </div>
                  ))}
            </div>
            {dadosReais && (
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                As cargas rodam sozinhas no GitHub Actions; a data de cada base aparece no topo das
                páginas.
              </p>
            )}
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
                Todos os números vêm das fontes listadas acima.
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
