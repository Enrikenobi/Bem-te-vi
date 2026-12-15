import { Link, createFileRoute } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Database,
  FileSignature,
  Github,
  HandCoins,
  Receipt,
  Landmark,
  Map,
  MessageSquareWarning,
  Music,
  Scale,
  ShieldCheck,
  Users,
  Vote,
  Workflow,
} from "lucide-react";
import { useMemo } from "react";

import { BrandMark } from "@/components/app-sidebar";
import { BuscaGlobal } from "@/components/busca-global";
import { DataSourceBanner } from "@/components/data-source-banner";
import { TabBarLanding } from "@/components/tab-bar";
import { ThemeToggle } from "@/components/theme-toggle";
import { useEmendasResumo, useFontesDadosData, useMunicipiosData } from "@/hooks/use-observa-data";
import { contagensContas, temContas } from "@/lib/contas";
import { formatNum, formatReais } from "@/lib/format";
import { resumoShows } from "@/lib/shows";
import { ISSUES_URL, REPO_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

const DESCRICAO =
  "Veja se a sua cidade gasta mais do que arrecada, quem paga as contas dela, quem manda emendas e com quem a prefeitura assina contratos. Dados oficiais de todos os municípios, em código aberto.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Bem-te-vi — Para onde vai o dinheiro da sua cidade" },
      { name: "description", content: DESCRICAO },
      { property: "og:title", content: "Bem-te-vi — Para onde vai o dinheiro da sua cidade" },
      { property: "og:description", content: DESCRICAO },
    ],
  }),
  component: LandingPage,
});

type Numeros = ReturnType<typeof useNumeros>;

function useNumeros() {
  const { data: municipios, isLoading, source } = useMunicipiosData();
  const emendas = useEmendasResumo();

  const real = source.kind === "api" && !isLoading;
  const ano = source.fiscalYear;
  const anos = source.fiscalYears ?? [];
  const periodo = anos.length > 1 ? `${Math.min(...anos)} e ${Math.max(...anos)}` : null;
  // Mesmo recorte de /contas, /estados e /quem-financia: o último balanço entregue de cada cidade.
  // Quem ainda não entregou o do ano exibido entra com o anterior, e a tela diz quantas são.
  const contas = useMemo(
    () => (real ? contagensContas(municipios.filter(temContas)) : null),
    [municipios, real],
  );
  const anosAnteriores = useMemo(
    () => (real && ano ? municipios.filter((m) => temContas(m) && m.exercicio !== ano).length : 0),
    [municipios, real, ano],
  );
  const shows = useMemo(() => (real ? resumoShows(municipios) : null), [municipios, real]);

  // Último ano fechado das emendas (o ano corrente ainda está em andamento).
  const emendasAno = emendas.data
    ? [...emendas.data.anos]
        .sort((a, b) => b - a)
        .find((a) => a < Number((emendas.data?.atualizado ?? "").slice(0, 4) || 9999))
    : undefined;
  const emendasTotal =
    emendasAno !== undefined ? (emendas.data?.totais[String(emendasAno)]?.total ?? null) : null;

  return {
    ano,
    // Carga terminou sem os dados oficiais (falha da API): o aviso do topo explica e oferece repetir.
    falhou: !isLoading && !source.isPending && source.kind !== "api",
    contas,
    anosAnteriores,
    periodo,
    shows,
    emendasAno,
    emendasTotal,
  };
}

function LandingPage() {
  const n = useNumeros();

  return (
    <div className="pb-tabbar min-h-screen bg-background text-foreground">
      <LandingHeader />
      <DataSourceBanner />
      <main id="conteudo">
        <Hero n={n} />
        <NumerosFaixa n={n} />
        <Descobertas />
        <ComoFunciona />
        <CodigoAberto />
      </main>
      <LandingFooter />
      <TabBarLanding />
    </div>
  );
}

// ------------------------------------------------------------------ cabeçalho

function LandingHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 md:px-6">
        <Link to="/" className="flex items-center gap-2.5" aria-label="Bem-te-vi — início">
          <BrandMark className="h-8 w-8 shrink-0" />
          <span className="hidden whitespace-nowrap text-lg font-bold min-[360px]:inline">
            Bem-te-<span className="text-primary">vi</span>
          </span>
        </Link>
        <nav aria-label="Principal" className="ml-auto flex items-center gap-1 sm:gap-2">
          <Link
            to="/metodologia"
            className="hidden rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground md:inline"
          >
            Metodologia
          </Link>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground sm:px-3"
            aria-label="Código no GitHub"
          >
            <Github aria-hidden className="h-4 w-4" />
            <span className="hidden sm:inline">GitHub</span>
          </a>
          <ThemeToggle />
          <Link
            to="/painel"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <span className="sm:hidden">Painel</span>
            <span className="hidden sm:inline">Abrir o painel</span>
            <ArrowRight aria-hidden className="hidden h-4 w-4 sm:block" />
          </Link>
        </nav>
      </div>
      <div aria-hidden className="faixa-brasil h-[3px]" />
    </header>
  );
}

// ----------------------------------------------------------------------- hero

function Hero({ n }: { n: Numeros }) {
  const c = n.contas;
  const pctVermelho = c && c.comDados ? (c.deficitUltimoAno / c.comDados) * 100 : null;

  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_15%_0%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent)]"
      />
      <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 pb-14 pt-12 md:px-6 md:pb-20 md:pt-20 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-primary">
            Dados públicos dos municípios brasileiros
          </p>
          <h1 className="mt-3 text-balance text-4xl font-bold leading-[1.08] sm:text-5xl lg:text-[3.5rem]">
            Para onde vai o dinheiro da <span className="grifo-amarelo">sua cidade</span>?
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
            Descubra se a prefeitura gasta mais do que arrecada, quem paga as contas, quais
            parlamentares mandam emendas e com quem ela assina contratos. Tudo a partir de bases
            oficiais, sem estimativas.
          </p>
          <div className="mt-8 max-w-xl">
            <BuscaGlobal variant="destaque" />
          </div>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <Link
              to="/painel"
              className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
            >
              Ver o panorama do Brasil <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
            <Link
              to="/mapa"
              className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
            >
              Explorar o mapa
            </Link>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] md:p-8">
          <div className="flex items-center gap-3">
            <BrandMark className="h-11 w-11 shrink-0" />
            <p className="text-sm font-semibold text-muted-foreground">
              {n.ano
                ? `O Bem-te-vi viu nos balanços de ${n.ano}:`
                : "O Bem-te-vi viu nos balanços das prefeituras:"}
            </p>
          </div>
          <p className="mt-2 font-numeric text-5xl font-bold leading-none text-primary md:text-6xl">
            <Valor v={c ? formatNum(c.deficitUltimoAno) : null} largura="w-40" falhou={n.falhou} />
          </p>
          <p className="mt-3 text-lg font-semibold leading-snug">
            prefeituras gastaram mais do que arrecadaram
          </p>
          <div className="mt-5" aria-hidden>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-700"
                style={{ width: `${pctVermelho ?? 0}%` }}
              />
            </div>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {c ? (
              <>
                {Math.round(pctVermelho ?? 0)}% das {formatNum(c.comDados)} cidades com balanço
                entregue ao Tesouro
                {n.anosAnteriores > 0
                  ? ` (${formatNum(n.anosAnteriores)} ainda sem o de ${n.ano}, contadas pelo último entregue)`
                  : ""}
                . {formatNum(c.deficitCronico)} fecharam no vermelho em 3 ou mais anos
                {n.periodo ? ` entre ${n.periodo}` : ""} (não só no último).
              </>
            ) : n.falhou ? (
              "Os dados oficiais não carregaram agora. Tente de novo pelo aviso no topo."
            ) : (
              <span className="inline-block h-4 w-64 max-w-full animate-pulse rounded bg-muted" />
            )}
          </p>
          <Link
            to="/contas"
            className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            Ver quais são <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

/** Número real ou um traço pulsando enquanto os dados públicos carregam. */
function Valor({
  v,
  largura = "w-24",
  falhou = false,
}: {
  v: string | null;
  largura?: string;
  falhou?: boolean;
}) {
  if (v === null && falhou) return <span aria-label="indisponível">—</span>;
  if (v === null)
    return (
      <span
        aria-label="carregando"
        className={cn("inline-block h-[0.8em] max-w-full animate-pulse rounded bg-muted", largura)}
      />
    );
  return <>{v}</>;
}

// ------------------------------------------------------------- faixa de números

function NumerosFaixa({ n }: { n: Numeros }) {
  const c = n.contas;
  const itens = [
    {
      valor: c ? formatNum(c.comDados) : null,
      rotulo: "municípios com contas analisadas",
      fonte: "SICONFI / Tesouro Nacional",
    },
    {
      valor: c ? formatNum(c.naoSustentam) : null,
      rotulo: "não pagam prefeitura e câmara com receita própria",
      fonte: "último balanço entregue de cada cidade",
    },
    {
      valor: n.emendasTotal !== null ? formatReais(n.emendasTotal) : null,
      rotulo: n.emendasAno
        ? `em emendas parlamentares pagas às prefeituras em ${n.emendasAno}`
        : "em emendas parlamentares pagas às prefeituras",
      fonte: "Portal da Transparência (CGU)",
    },
    {
      valor: n.shows ? formatReais(n.shows.total * 1e6) : null,
      rotulo: n.shows
        ? `em shows contratados por ${formatNum(n.shows.cidades)} prefeituras${n.ano ? ` em ${n.ano}` : ""}`
        : "em shows contratados pelas prefeituras",
      fonte: "PNCP, contratos por inexigibilidade",
    },
  ];

  return (
    <section aria-labelledby="numeros-titulo" className="border-y border-border bg-card">
      <h2 id="numeros-titulo" className="sr-only">
        Números do último levantamento
      </h2>
      <dl className="mx-auto grid w-full max-w-6xl grid-cols-1 divide-y divide-border px-4 sm:grid-cols-2 sm:divide-y-0 md:px-6 lg:grid-cols-4">
        {itens.map((i, idx) => (
          <div
            key={i.rotulo}
            className={cn(
              "flex min-w-0 flex-col gap-1 py-6 sm:px-5",
              idx > 0 && "lg:border-l lg:border-border",
              idx % 2 === 1 && "sm:border-l sm:border-border",
              idx >= 2 && "sm:border-t sm:border-border lg:border-t-0",
              idx === 0 && "sm:pl-0",
            )}
          >
            <dd className="order-1 font-numeric text-3xl font-bold leading-tight text-primary">
              <Valor v={i.valor} falhou={n.falhou} />
            </dd>
            <dt className="order-2 text-[0.9375rem] font-medium leading-snug">{i.rotulo}</dt>
            <dd className="order-3 text-xs text-muted-foreground">Fonte: {i.fonte}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ----------------------------------------------------------- o que descobrir

const DESCOBERTAS: {
  to: string;
  icon: LucideIcon;
  titulo: string;
  pergunta: string;
}[] = [
  {
    to: "/contas",
    icon: Scale,
    titulo: "Quem gasta mais",
    pergunta: "Quais cidades fecham no vermelho, estouram o limite de salários ou ficam sem caixa?",
  },
  {
    to: "/quem-financia",
    icon: HandCoins,
    titulo: "Quem financia",
    pergunta: "De cada R$ 100 que a prefeitura gasta, quanto vem da União, do estado e do Fundeb?",
  },
  {
    to: "/impostos",
    icon: Receipt,
    titulo: "Para onde vai o imposto",
    pergunta: "Como a cidade gastou o dinheiro, e ela cumpriu o mínimo de saúde e educação?",
  },
  {
    to: "/emendas",
    icon: Vote,
    titulo: "Quem manda emendas",
    pergunta: "Quais deputados e senadores mandam dinheiro para a sua cidade, e quanto?",
  },
  {
    to: "/contratos",
    icon: FileSignature,
    titulo: "Contratos e sinais de alerta",
    pergunta:
      "Com quem a prefeitura contrata, sem licitação, com orçamento sigiloso ou empresa punida?",
  },
  {
    to: "/shows",
    icon: Music,
    titulo: "Gasto com shows",
    pergunta:
      "Quanto a prefeitura gastou com artistas, comparado com assistência social e cultura?",
  },
  {
    to: "/camaras",
    icon: Users,
    titulo: "Câmaras e eleitos",
    pergunta: "Quem é o prefeito, quantos vereadores há e quanto custa a câmara por habitante?",
  },
  {
    to: "/estados",
    icon: Landmark,
    titulo: "Estados",
    pergunta: "Como estão as contas dos 27 governos estaduais, no mesmo semáforo das cidades?",
  },
  {
    to: "/mapa",
    icon: Map,
    titulo: "Mapa do Brasil",
    pergunta: "Onde se concentram as cidades que dependem de fora ou gastam além do que têm?",
  },
];

function Descobertas() {
  return (
    <section
      aria-labelledby="descobertas-titulo"
      className="mx-auto w-full max-w-6xl px-4 py-16 md:px-6 md:py-24"
    >
      <TituloSecao
        id="descobertas-titulo"
        sobre="O que você encontra"
        titulo="Perguntas que o site responde"
        texto="Cada página parte de uma pergunta simples e mostra a resposta com o número oficial e a fonte ao lado."
      />
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {DESCOBERTAS.map((d) => (
          <li key={d.to} className="min-w-0">
            <Link
              to={d.to}
              className="group flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)] transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary">
                <d.icon aria-hidden className="h-5 w-5" />
              </span>
              <span className="text-base font-semibold">{d.titulo}</span>
              <span className="text-sm leading-relaxed text-muted-foreground">{d.pergunta}</span>
              <span className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-semibold text-primary">
                Abrir
                <ArrowRight
                  aria-hidden
                  className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------- como funciona

function ComoFunciona() {
  const fontes = useFontesDadosData();
  const passos: { icon: LucideIcon; titulo: string; texto: string }[] = [
    {
      icon: Database,
      titulo: "Só bases oficiais",
      texto:
        "IBGE, Tesouro Nacional (SICONFI e CAPAG), Portal da Transparência, PNCP, TSE e DATASUS. Cada número leva a fonte junto.",
    },
    {
      icon: Workflow,
      titulo: "Atualização automática",
      texto:
        "Um robô de código aberto baixa as bases todo mês, confere a consistência e publica os arquivos. Qualquer pessoa pode refazer o cálculo.",
    },
    {
      icon: ShieldCheck,
      titulo: "Sem estimativas",
      texto:
        "Quando a prefeitura não entregou o dado, a página mostra “sem dados”. Nada é preenchido por média ou chute.",
    },
  ];

  return (
    <section aria-labelledby="como-titulo" className="border-y border-border bg-card">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 md:px-6 md:py-24">
        <TituloSecao
          id="como-titulo"
          sobre="Como funciona"
          titulo="Dado público, do jeito que o governo publica"
          texto="O Bem-te-vi não produz números: ele junta, cruza e explica o que os órgãos oficiais já publicam."
        />
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {passos.map((p, i) => (
            <li key={p.titulo} className="flex min-w-0 gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <p.icon aria-hidden className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold">
                  <span className="mr-1.5 font-numeric text-primary">{i + 1}.</span>
                  {p.titulo}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{p.texto}</p>
              </div>
            </li>
          ))}
        </ol>
        {fontes.length > 0 && (
          <div className="mt-10">
            <p className="text-sm font-medium text-muted-foreground">Bases usadas nesta versão</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {fontes.map((f) => (
                <li
                  key={f.id}
                  className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium"
                >
                  {f.nome}
                </li>
              ))}
            </ul>
          </div>
        )}
        <Link
          to="/metodologia"
          className="mt-8 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
        >
          <BookOpen aria-hidden className="h-4 w-4" />
          Ler a metodologia completa
        </Link>
      </div>
    </section>
  );
}

// -------------------------------------------------------------- código aberto

function CodigoAberto() {
  return (
    <section
      aria-labelledby="aberto-titulo"
      className="mx-auto w-full max-w-6xl px-4 py-16 md:px-6 md:py-24"
    >
      <div className="grid gap-8 rounded-2xl bg-brasil-azul-fundo p-6 text-white md:p-10 lg:grid-cols-[1.4fr_1fr] lg:items-center">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-brasil-amarelo">
            Código aberto
          </p>
          <h2 id="aberto-titulo" className="mt-2 text-balance text-3xl font-bold leading-tight">
            Todo o código e os dados estão no GitHub
          </h2>
          <p className="mt-3 max-w-xl text-pretty leading-relaxed opacity-90">
            O site, o robô que baixa as bases e os arquivos publicados ficam num repositório
            público. O código usa a licença MIT e os dados, a CC BY 4.0: pode copiar, auditar e
            reutilizar, citando a fonte.
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brasil-amarelo px-5 font-semibold text-[#1a1918] hover:brightness-95"
          >
            <Github aria-hidden className="h-5 w-5" />
            Ver o repositório
          </a>
          <a
            href={ISSUES_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/40 px-5 font-semibold hover:bg-white/10"
          >
            <MessageSquareWarning aria-hidden className="h-5 w-5" />
            Avisar de um erro nos dados
          </a>
        </div>
      </div>
    </section>
  );
}

// --------------------------------------------------------------------- rodapé

function LandingFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between md:px-6">
        <div className="flex items-center gap-2">
          <BrandMark className="h-6 w-6 shrink-0" />
          <span>Bem-te-vi · dados públicos municipais</span>
        </div>
        <nav aria-label="Rodapé" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/painel" className="hover:text-foreground">
            Painel
          </Link>
          <Link to="/municipios" className="inline-flex items-center gap-1 hover:text-foreground">
            <Building2 aria-hidden className="h-3.5 w-3.5" />
            Municípios
          </Link>
          <Link to="/metodologia" className="hover:text-foreground">
            Metodologia e fontes
          </Link>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:text-foreground">
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}

function TituloSecao({
  id,
  sobre,
  titulo,
  texto,
}: {
  id: string;
  sobre: string;
  titulo: string;
  texto: string;
}) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-semibold uppercase tracking-[0.12em] text-primary">{sobre}</p>
      <h2 id={id} className="mt-2 text-balance text-3xl font-bold leading-tight">
        {titulo}
      </h2>
      <p className="mt-3 text-pretty leading-relaxed text-muted-foreground">{texto}</p>
    </div>
  );
}
