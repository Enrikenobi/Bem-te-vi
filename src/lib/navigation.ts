import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  Coins,
  FileSignature,
  FileText,
  Gauge,
  GitCompare,
  HandCoins,
  Landmark,
  LayoutDashboard,
  Map,
  Music,
  Receipt,
  Scale,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  Vote,
  Wallet,
} from "lucide-react";

export type NavItem = {
  title: string;
  url: string;
  icon: LucideIcon;
  /** Palavras-chave extras para encontrar a página na busca global. */
  keywords?: string[];
  description?: string;
};

export type NavGroup = {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Grupos recolhíveis viram flyout no rail recolhido e acordeão no menu aberto. */
  recolhivel?: boolean;
  /** Aberto inicialmente no desktop (antes de o usuário personalizar no localStorage). */
  defaultOpen?: boolean;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "panorama",
    label: "Panorama",
    icon: LayoutDashboard,
    defaultOpen: true,
    items: [
      {
        title: "Visão Geral",
        url: "/painel",
        icon: LayoutDashboard,
        description: "Resumo nacional de receitas, despesas e alertas",
        keywords: ["dashboard", "painel", "resumo", "geral", "inicio"],
      },
      {
        title: "Municípios",
        url: "/municipios",
        icon: Building2,
        description: "Lista e busca das 5.570 cidades",
        keywords: ["cidades", "prefeituras", "lista", "ibge"],
      },
      {
        title: "Mapa das cidades",
        url: "/mapa",
        icon: Map,
        description: "Mapa interativo do Brasil município por município",
        keywords: ["geografia", "brasil", "estados", "coropletico"],
      },
      {
        title: "Estados",
        url: "/estados",
        icon: Landmark,
        description: "Contas dos 27 governos estaduais e nota do Tesouro",
        keywords: ["uf", "governadores", "capag", "estaduais"],
      },
    ],
  },
  {
    id: "contas",
    label: "Contas públicas",
    icon: Scale,
    recolhivel: true,
    defaultOpen: true,
    items: [
      {
        title: "Quem gasta mais",
        url: "/contas",
        icon: Scale,
        description: "Prefeituras no vermelho, caixa negativo e limite de pessoal",
        keywords: ["deficit", "vermelho", "lrf", "salarios", "estrutura", "caixa"],
      },
      {
        title: "Quem financia",
        url: "/quem-financia",
        icon: HandCoins,
        description: "Dependência de União, estado, Fundeb e arrecadação própria",
        keywords: ["dependencia", "transferencias", "repasses", "arrecadacao"],
      },
      {
        title: "Para onde vai o imposto",
        url: "/impostos",
        icon: Receipt,
        description: "Mínimos constitucionais de saúde, educação e FUNDEB",
        keywords: ["iptu", "iss", "icms", "pisos", "educacao", "saude", "fundeb"],
      },
    ],
  },
  {
    id: "contratos",
    label: "Contratos",
    icon: FileSignature,
    recolhivel: true,
    defaultOpen: true,
    items: [
      {
        title: "Contratos das prefeituras",
        url: "/contratos",
        icon: FileSignature,
        description: "Busca nacional no PNCP, empresas e concentração",
        keywords: ["pncp", "licitacoes", "fornecedores", "empresas", "cnpj"],
      },
      {
        title: "Perto do limite",
        url: "/limite-dispensa",
        icon: Gauge,
        description: "Contratos logo abaixo do teto de dispensa de licitação",
        keywords: ["dispensa", "fracionamento", "teto", "licitacao"],
      },
      {
        title: "Gasto com shows",
        url: "/shows",
        icon: Music,
        description: "Contratações de artistas comparadas com saúde e educação",
        keywords: ["artistas", "festas", "cultura", "eventos"],
      },
    ],
  },
  {
    id: "politicos",
    label: "Políticos",
    icon: Users,
    recolhivel: true,
    defaultOpen: true,
    items: [
      {
        title: "Câmaras e eleitos",
        url: "/camaras",
        icon: Users,
        description: "Custo das câmaras de vereadores e eleitos em 2024",
        keywords: ["vereadores", "prefeitos", "legislativo", "eleicoes", "partidos", "tse"],
      },
      {
        title: "Quem manda emendas",
        url: "/emendas",
        icon: Vote,
        description: "Deputados, senadores, bancadas e emendas Pix",
        keywords: ["parlamentares", "deputados", "senadores", "pix", "bancada"],
      },
      {
        title: "Cota parlamentar",
        url: "/cotas",
        icon: Wallet,
        description: "Gastos de deputados e senadores nota por nota",
        keywords: ["ceap", "ceaps", "reembolso", "congresso", "notas"],
      },
    ],
  },
  {
    id: "analises",
    label: "Mais análises",
    icon: BarChart3,
    recolhivel: true,
    defaultOpen: false,
    items: [
      {
        title: "Ranking Nacional",
        url: "/ranking",
        icon: Trophy,
        description: "Classificação dos municípios por indicadores fiscais",
        keywords: ["top", "classificacao", "melhores"],
      },
      {
        title: "Comparador",
        url: "/comparador",
        icon: GitCompare,
        description: "Compare até 3 municípios lado a lado",
        keywords: ["comparar", "lado a lado", "diferenca"],
      },
      {
        title: "Receitas",
        url: "/receitas",
        icon: TrendingUp,
        description: "Origem das receitas municipais e série histórica",
        keywords: ["arrecadacao", "entrada", "tributos"],
      },
      {
        title: "Despesas",
        url: "/despesas",
        icon: TrendingDown,
        description: "Despesas por função e pressão fiscal",
        keywords: ["gastos", "orcamento", "funcoes"],
      },
      {
        title: "FPM",
        url: "/fpm",
        icon: Coins,
        description: "Fundo de Participação dos Municípios e dependência",
        keywords: ["fundo", "participacao", "uniao"],
      },
      {
        title: "Indicadores",
        url: "/indicadores",
        icon: Activity,
        description: "Indicadores socioeconômicos consolidados",
        keywords: ["socioeconomicos", "idh", "pib"],
      },
      {
        title: "Alertas",
        url: "/alertas",
        icon: AlertTriangle,
        description: "Sinais de atenção nas contas entregues ao Tesouro",
        keywords: ["critico", "atencao", "risco", "monitoramento"],
      },
      {
        title: "Baixar os dados",
        url: "/relatorios",
        icon: FileText,
        description: "Exportação de bases e planilhas abertas",
        keywords: ["csv", "json", "download", "exportar", "dados abertos"],
      },
    ],
  },
  {
    id: "sobre",
    label: "Sobre os dados",
    icon: BookOpen,
    defaultOpen: true,
    items: [
      {
        title: "Metodologia e fontes",
        url: "/metodologia",
        icon: BookOpen,
        description: "Fontes oficiais, cobertura e regras de cálculo",
        keywords: ["siconfi", "tesouro", "ibge", "pncp", "cobertura", "fontes"],
      },
    ],
  },
];

export const ALL_NAV_ITEMS: Array<NavItem & { groupLabel: string }> = NAV_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, groupLabel: group.label })),
);

/**
 * Rotas que têm recorte temporal próprio (ou não dependem do índice de exercício fiscal).
 * O seletor global de exercício fica oculto nelas para evitar dois seletores de ano na mesma tela.
 */
const ROTAS_SEM_EXERCICIO_GLOBAL = [
  "/contratos",
  "/limite-dispensa",
  "/emendas",
  "/cotas",
  "/camaras",
  "/estados",
  "/metodologia",
  "/indicadores",
];

export function rotaUsaExercicioGlobal(pathname: string): boolean {
  return !ROTAS_SEM_EXERCICIO_GLOBAL.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
