// Dados fictícios para demonstração — Bem-te-vi

export type Municipio = {
  id: string;
  nome: string;
  uf: string;
  populacao: number;
  idh: number | null; // null quando não há fonte oficial integrada
  receita: number; // R$ milhões
  despesa: number;
  receitaPerCapita: number;
  porte: "Pequeno" | "Médio" | "Grande" | "Metrópole";
  status: "Saudável" | "Atenção" | "Crítico";
  transparencia: number | null; // 0-100
  eficiencia: number | null;
  // Preenchidos só pelo snapshot de dados públicos (etl/).
  codigoIbge?: string;
  regiao?: string;
  populacaoAno?: number | null;
  exercicio?: number;
  pib?: number; // R$ milhões
  pibPerCapita?: number; // R$
  pibAno?: number | null;
  populacaoPibAno?: number;
  receitaPropria?: number; // R$ milhões, declarada na DCA
  transferencias?: number; // R$ milhões: FPM, ICMS, Fundeb, SUS, convênios, royalties
  // Fase 2 (contas e quem financia), só nos dados públicos.
  deficitAnos?: number | null; // exercícios com despesa maior que a receita
  anosDca?: number | null;
  dependencia?: number | null; // % da receita vinda da União, do estado e do Fundeb
  coberturaEstrutura?: number | null; // receita própria / (câmara + administração)
  pessoalPct?: number | null; // despesa com pessoal / RCL ajustada (RGF)
  caixaLivre?: number | null; // R$ milhões, recursos livres depois dos restos a pagar
  capag?: string | null; // nota A+ a D do Tesouro
  emendas?: number | null; // R$ milhões pagos em emendas no ano emendasAno
  emendasAno?: number | null;
  shows?: number | null; // R$ milhões em contratações de shows no PNCP, no ano do exercício
  showsQtd?: number | null;
  /** Óbitos infantis por mil nascidos vivos nos últimos 3 anos consolidados (DATASUS). */
  mortInfantil?: number | null;
  mortInfantilNascidos?: number | null;
  /** Contratos da prefeitura no PNCP no ano de metadata.contratosAno (R$ mi). */
  contratosValor?: number | null;
  /** % do valor dos contratos que foi para o maior fornecedor. */
  contratosTop1?: number | null;
  /** % que a prefeitura declarou ter aplicado em educação (piso 25%), no RREO do fim do ano. */
  educacaoPct?: number | null;
  /** % do FUNDEB usado em salários dos profissionais da educação (piso 70%). */
  fundebPct?: number | null;
  /** % aplicado em saúde (piso 15% para municípios). */
  saudePct?: number | null;
  /** IDEB da rede municipal na última edição (INEP): anos iniciais e anos finais. */
  idebIniciais?: number | null;
  idebFinais?: number | null;
  /** Vacinas do calendário infantil que bateram a meta no último ano (SI-PNI), de vacinasTotal. */
  vacinasNaMeta?: number | null;
  vacinasTotal?: number | null;
};

const UFs = [
  "SP",
  "RJ",
  "MG",
  "BA",
  "RS",
  "PR",
  "PE",
  "CE",
  "PA",
  "SC",
  "GO",
  "MA",
  "AM",
  "ES",
  "PB",
  "RN",
];
const nomes = [
  "São Paulo",
  "Rio de Janeiro",
  "Belo Horizonte",
  "Salvador",
  "Porto Alegre",
  "Curitiba",
  "Recife",
  "Fortaleza",
  "Belém",
  "Florianópolis",
  "Goiânia",
  "São Luís",
  "Manaus",
  "Vitória",
  "João Pessoa",
  "Natal",
  "Campinas",
  "Santos",
  "Niterói",
  "Uberlândia",
  "Feira de Santana",
  "Caxias do Sul",
  "Londrina",
  "Maringá",
  "Olinda",
  "Sobral",
  "Marabá",
  "Joinville",
  "Anápolis",
  "Imperatriz",
  "Parintins",
  "Vila Velha",
  "Campina Grande",
  "Mossoró",
  "Ribeirão Preto",
  "São Bernardo",
  "Petrópolis",
  "Juiz de Fora",
  "Ilhéus",
  "Pelotas",
  "Foz do Iguaçu",
  "Caruaru",
  "Juazeiro do Norte",
  "Santarém",
  "Blumenau",
  "Rio Verde",
  "Bacabal",
  "Manacapuru",
  "Cariacica",
  "Patos",
];

function rand(seed: number) {
  // PRNG determinístico para dados estáveis
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

export const municipios: Municipio[] = nomes.map((nome, i) => {
  const populacao = Math.floor(20_000 + rand(i + 1) * 11_000_000);
  const receita = Math.round((populacao / 1000) * (1.8 + rand(i + 2) * 2.4) * 10) / 10;
  const despesa = Math.round(receita * (0.78 + rand(i + 3) * 0.3) * 10) / 10;
  const idh = Math.round((0.58 + rand(i + 4) * 0.32) * 1000) / 1000;
  const porte: Municipio["porte"] =
    populacao > 2_000_000
      ? "Metrópole"
      : populacao > 500_000
        ? "Grande"
        : populacao > 100_000
          ? "Médio"
          : "Pequeno";
  const ratio = despesa / receita;
  const status: Municipio["status"] =
    ratio > 1.05 ? "Crítico" : ratio > 0.95 ? "Atenção" : "Saudável";
  return {
    id: String(i + 1).padStart(4, "0"),
    nome,
    uf: UFs[i % UFs.length],
    populacao,
    idh,
    receita,
    despesa,
    receitaPerCapita: Math.round((receita * 1_000_000) / populacao),
    porte,
    status,
    transparencia: Math.round(40 + rand(i + 5) * 60),
    eficiencia: Math.round(45 + rand(i + 6) * 55),
  };
});

export const serieReceitaDespesa = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
].map((mes, i) => ({
  mes,
  receita: Math.round(8200 + Math.sin(i / 2) * 900 + rand(i + 20) * 600),
  despesa: Math.round(7800 + Math.cos(i / 2) * 750 + rand(i + 30) * 500),
}));

export const composicaoDespesas = [
  { categoria: "Pessoal", valor: 42 },
  { categoria: "Saúde", valor: 18 },
  { categoria: "Educação", valor: 16 },
  { categoria: "Infraestrutura", valor: 11 },
  { categoria: "Assistência Social", valor: 7 },
  { categoria: "Outros", valor: 6 },
];

export const composicaoReceitas = [
  { categoria: "FPM", valor: 32 },
  { categoria: "ICMS (cota-parte)", valor: 28 },
  { categoria: "IPTU", valor: 12 },
  { categoria: "ISS", valor: 14 },
  { categoria: "Transferências SUS", valor: 8 },
  { categoria: "Outras", valor: 6 },
];

export type Alerta = {
  id: string;
  municipio: string;
  uf: string;
  titulo: string;
  descricao: string;
  severidade: "Crítico" | "Atenção" | "Info";
  data: string;
  categoria: string;
};

export const alertas: Alerta[] = [
  {
    id: "A001",
    municipio: "Salvador",
    uf: "BA",
    titulo: "Despesa com pessoal acima de 54%",
    descricao: "Limite prudencial da LRF ultrapassado no 3º quadrimestre.",
    severidade: "Crítico",
    data: "2025-05-28",
    categoria: "LRF",
  },
  {
    id: "A002",
    municipio: "Recife",
    uf: "PE",
    titulo: "Contrato emergencial sem licitação",
    descricao: "Contratação direta de R$ 4,8 mi sem justificativa publicada.",
    severidade: "Crítico",
    data: "2025-05-26",
    categoria: "Contratos",
  },
  {
    id: "A003",
    municipio: "Belém",
    uf: "PA",
    titulo: "Queda de 18% no IDEB",
    descricao: "Indicador educacional recua frente ao ciclo anterior.",
    severidade: "Atenção",
    data: "2025-05-22",
    categoria: "Educação",
  },
  {
    id: "A004",
    municipio: "Goiânia",
    uf: "GO",
    titulo: "Receita corrente abaixo da projeção",
    descricao: "Arrecadação 7% inferior ao previsto no PPA.",
    severidade: "Atenção",
    data: "2025-05-20",
    categoria: "Receitas",
  },
  {
    id: "A005",
    municipio: "Curitiba",
    uf: "PR",
    titulo: "Novo portal de transparência publicado",
    descricao: "Município atinge nota máxima no índice.",
    severidade: "Info",
    data: "2025-05-18",
    categoria: "Transparência",
  },
  {
    id: "A006",
    municipio: "Manaus",
    uf: "AM",
    titulo: "Atraso na publicação do RREO",
    descricao: "Relatório Resumido de Execução Orçamentária com 12 dias de atraso.",
    severidade: "Atenção",
    data: "2025-05-15",
    categoria: "LRF",
  },
  {
    id: "A007",
    municipio: "Fortaleza",
    uf: "CE",
    titulo: "Aumento de 22% em contratos de TI",
    descricao: "Crescimento expressivo no trimestre exige análise.",
    severidade: "Info",
    data: "2025-05-12",
    categoria: "Contratos",
  },
];

export type Contrato = {
  id: string;
  fornecedor: string;
  objeto: string;
  municipio: string;
  uf: string;
  valor: number;
  inicio: string;
  fim: string;
  modalidade: string;
  status: "Vigente" | "Encerrado" | "Suspenso";
};

export const contratos: Contrato[] = [
  {
    id: "CT-2025-001",
    fornecedor: "Construtora Horizonte Ltda",
    objeto: "Pavimentação asfáltica zona leste",
    municipio: "São Paulo",
    uf: "SP",
    valor: 42_800_000,
    inicio: "2025-01-10",
    fim: "2026-01-09",
    modalidade: "Concorrência",
    status: "Vigente",
  },
  {
    id: "CT-2025-002",
    fornecedor: "Saúde+ Distribuidora",
    objeto: "Fornecimento de medicamentos básicos",
    municipio: "Rio de Janeiro",
    uf: "RJ",
    valor: 18_500_000,
    inicio: "2025-02-01",
    fim: "2025-12-31",
    modalidade: "Pregão Eletrônico",
    status: "Vigente",
  },
  {
    id: "CT-2025-003",
    fornecedor: "EduTech Brasil S.A.",
    objeto: "Plataforma de ensino remoto",
    municipio: "Belo Horizonte",
    uf: "MG",
    valor: 6_900_000,
    inicio: "2024-08-15",
    fim: "2025-08-14",
    modalidade: "Pregão Eletrônico",
    status: "Vigente",
  },
  {
    id: "CT-2025-004",
    fornecedor: "Limpeza Urbana Norte",
    objeto: "Coleta de resíduos sólidos",
    municipio: "Manaus",
    uf: "AM",
    valor: 88_200_000,
    inicio: "2023-05-01",
    fim: "2028-04-30",
    modalidade: "Concorrência",
    status: "Vigente",
  },
  {
    id: "CT-2025-005",
    fornecedor: "Engenharia Recife Ltda",
    objeto: "Reforma de unidade de saúde",
    municipio: "Recife",
    uf: "PE",
    valor: 4_800_000,
    inicio: "2025-04-12",
    fim: "2025-10-11",
    modalidade: "Dispensa",
    status: "Suspenso",
  },
  {
    id: "CT-2025-006",
    fornecedor: "Transportes Sul S.A.",
    objeto: "Locação de frota",
    municipio: "Porto Alegre",
    uf: "RS",
    valor: 12_300_000,
    inicio: "2024-11-01",
    fim: "2026-10-31",
    modalidade: "Pregão Eletrônico",
    status: "Vigente",
  },
  {
    id: "CT-2025-007",
    fornecedor: "InovaTI Soluções",
    objeto: "Modernização de data center",
    municipio: "Curitiba",
    uf: "PR",
    valor: 9_400_000,
    inicio: "2024-06-01",
    fim: "2025-05-31",
    modalidade: "Pregão",
    status: "Encerrado",
  },
  {
    id: "CT-2025-008",
    fornecedor: "Obras Nordeste Ltda",
    objeto: "Construção de creche",
    municipio: "Fortaleza",
    uf: "CE",
    valor: 3_200_000,
    inicio: "2025-03-20",
    fim: "2026-03-19",
    modalidade: "Tomada de Preços",
    status: "Vigente",
  },
];

export const fpmSerie = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
].map((mes, i) => ({
  mes,
  fpm: Math.round(2_400 + Math.sin(i / 1.8) * 380 + rand(i + 50) * 220),
  fpmAjustado: Math.round(2_350 + Math.sin(i / 1.8) * 360 + rand(i + 60) * 200),
}));

export const indicadoresSocio = [
  {
    nome: "IDH Médio",
    valor: "0,742",
    delta: "+1,2%",
    descricao: "Índice de Desenvolvimento Humano (média nacional dos municípios monitorados)",
  },
  {
    nome: "Gini",
    valor: "0,521",
    delta: "-0,8%",
    descricao: "Coeficiente de desigualdade de renda",
  },
  {
    nome: "PIB per capita",
    valor: "R$ 38.420",
    delta: "+3,4%",
    descricao: "Produto Interno Bruto por habitante",
  },
  {
    nome: "Mortalidade Infantil",
    valor: "11,8 / mil",
    delta: "-2,1%",
    descricao: "Óbitos infantis por mil nascidos vivos",
  },
  {
    nome: "Taxa de Alfabetização",
    valor: "94,2%",
    delta: "+0,4%",
    descricao: "População com 15+ anos alfabetizada",
  },
  {
    nome: "Cobertura SUS",
    valor: "78,3%",
    delta: "+1,9%",
    descricao: "Cobertura da Atenção Básica",
  },
  {
    nome: "IDEB Anos Iniciais",
    valor: "6,1",
    delta: "+0,2",
    descricao: "Índice de Desenvolvimento da Educação Básica",
  },
  {
    nome: "Esgotamento Sanitário",
    valor: "61,4%",
    delta: "+2,6%",
    descricao: "Domicílios com coleta adequada",
  },
];

export const relatorios = [
  {
    id: "R001",
    titulo: "Panorama Fiscal Municipal 2025",
    descricao: "Análise consolidada das receitas e despesas de 5.570 municípios.",
    paginas: 124,
    atualizado: "2025-05-30",
  },
  {
    id: "R002",
    titulo: "Eficiência da Saúde Pública",
    descricao: "Comparativo de gasto por habitante e desfechos clínicos.",
    paginas: 86,
    atualizado: "2025-05-15",
  },
  {
    id: "R003",
    titulo: "Educação: do FUNDEB ao IDEB",
    descricao: "Rastreio de investimento por aluno e resultados.",
    paginas: 72,
    atualizado: "2025-05-08",
  },
  {
    id: "R004",
    titulo: "Ranking de Transparência",
    descricao: "Avaliação dos portais municipais com 38 critérios.",
    paginas: 48,
    atualizado: "2025-04-28",
  },
  {
    id: "R005",
    titulo: "Contratos Públicos: Riscos e Anomalias",
    descricao: "Identificação de padrões atípicos em licitações.",
    paginas: 94,
    atualizado: "2025-04-20",
  },
  {
    id: "R006",
    titulo: "FPM em Detalhe",
    descricao: "Série histórica e impacto fiscal nas pequenas cidades.",
    paginas: 56,
    atualizado: "2025-04-10",
  },
];
