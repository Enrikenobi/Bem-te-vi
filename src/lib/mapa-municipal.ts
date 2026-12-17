import { formatReais } from "@/lib/format";
import type { Municipio } from "@/lib/observa-data";

// Indicadores do mapa por cidade. Todos vêm do índice oficial (SICONFI, Tesouro, DATASUS,
// INEP, SI-PNI, emendas): nada estimado. Cidade sem o dado fica hachurada no mapa.

export type Faixa = {
  /** Texto da legenda. */
  rotulo: string;
  /** Degrau de cor, de 0 (mais claro) a 4 (mais escuro). */
  degrau: number;
};

type Base = {
  id: string;
  rotulo: string;
  /** Uma frase sobre o que o indicador mede e de onde vem. */
  ajuda: string;
};

export type IndicadorContinuo = Base & {
  tipo: "continuo";
  valor: (m: Municipio) => number | null;
  formatar: (v: number) => string;
};

export type IndicadorFaixas = Base & {
  tipo: "faixas";
  faixas: Faixa[];
  /** Como ler as faixas mais escuras (degrau 3 e 4) no resumo por estado. */
  resumo: string;
  /** Índice da faixa da cidade, ou null sem dado. */
  faixa: (m: Municipio) => number | null;
  /** Texto do valor exato no tooltip. */
  texto: (m: Municipio) => string | null;
  /** Valor exato para ordenar as listas dentro da mesma faixa (quando existe). */
  numero?: (m: Municipio) => number | null;
};

export type IndicadorMapa = IndicadorContinuo | IndicadorFaixas;

const pct = (v: number, casas = 0) =>
  `${v.toLocaleString("pt-BR", { maximumFractionDigits: casas })}%`;
const num = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const LIMITE_PESSOAL = 54;
// Gasto com pessoal maior que a receita corrente líquida inteira não fecha: é erro no que a
// prefeitura declarou ao Tesouro (27 casos em 2025, até 857%). Fica sem cor no mapa.
const PESSOAL_MAXIMO = 100;
const CAPAG_ORDEM = ["A+", "A", "B+", "B", "C", "D"];
const VACINAS_TOTAL = 7;

export const INDICADORES_MAPA: IndicadorMapa[] = [
  {
    id: "deficit",
    tipo: "faixas",
    rotulo: "Anos gastando mais do que arrecadou",
    ajuda:
      "Em quantos dos últimos anos com balanço entregue ao Tesouro (SICONFI) a despesa passou da receita.",
    faixas: [
      { rotulo: "Nenhum", degrau: 0 },
      { rotulo: "1 ano", degrau: 1 },
      { rotulo: "2 anos", degrau: 2 },
      { rotulo: "3 anos", degrau: 3 },
      { rotulo: "4 anos", degrau: 4 },
    ],
    resumo: "no vermelho em 3 anos ou mais",
    faixa: (m) => {
      const anos = num(m.deficitAnos);
      if (anos === null || !num(m.anosDca)) return null;
      return Math.min(anos, 4);
    },
    texto: (m) => {
      const anos = num(m.deficitAnos);
      const total = num(m.anosDca);
      if (anos === null || !total) return null;
      return `${anos} de ${total} ${total === 1 ? "ano" : "anos"}`;
    },
  },
  {
    id: "dependencia",
    tipo: "continuo",
    rotulo: "Dinheiro que vem de fora",
    ajuda:
      "Parte da receita que vem da União, do estado e do Fundeb, e não da arrecadação própria da prefeitura.",
    valor: (m) => num(m.dependencia),
    formatar: (v) => pct(v),
  },
  {
    id: "receitaPerCapita",
    tipo: "continuo",
    rotulo: "Receita por habitante",
    ajuda: "Tudo o que a prefeitura recebeu no ano dividido pela população do IBGE.",
    valor: (m) => (m.receitaPerCapita > 0 ? m.receitaPerCapita : null),
    formatar: (v) => formatReais(v),
  },
  {
    id: "pessoal",
    tipo: "faixas",
    rotulo: "Gasto com pessoal",
    ajuda:
      "Despesa com pessoal sobre a receita corrente líquida, no relatório de gestão fiscal do fim do ano. O limite da Lei de Responsabilidade Fiscal é 54%. Acima de 100% é valor fora do padrão no que a prefeitura declarou e fica de fora do mapa.",
    faixas: [
      { rotulo: "Até 45%", degrau: 0 },
      { rotulo: "45% a 48,6%", degrau: 1 },
      { rotulo: "48,6% a 54% (alerta)", degrau: 3 },
      { rotulo: "Acima de 54% (limite)", degrau: 4 },
    ],
    resumo: "acima de 48,6% (alerta ou limite)",
    faixa: (m) => {
      const p = num(m.pessoalPct);
      if (p === null || p > PESSOAL_MAXIMO) return null;
      if (p > LIMITE_PESSOAL) return 3;
      if (p > LIMITE_PESSOAL * 0.9) return 2;
      if (p > 45) return 1;
      return 0;
    },
    texto: (m) => {
      const p = num(m.pessoalPct);
      if (p === null) return null;
      return p > PESSOAL_MAXIMO ? `${pct(p, 1)} (fora do padrão)` : pct(p, 1);
    },
    numero: (m) => num(m.pessoalPct),
  },
  {
    id: "capag",
    tipo: "faixas",
    rotulo: "Nota do Tesouro (CAPAG)",
    ajuda:
      "Capacidade de pagamento calculada pelo Tesouro Nacional. C e D não podem pegar empréstimo com garantia da União.",
    faixas: [
      { rotulo: "A+ e A", degrau: 0 },
      { rotulo: "B+ e B", degrau: 1 },
      { rotulo: "C", degrau: 3 },
      { rotulo: "D", degrau: 4 },
    ],
    resumo: "com nota C ou D",
    faixa: (m) => {
      const nota = m.capag;
      if (!nota || !CAPAG_ORDEM.includes(nota)) return null;
      if (nota.startsWith("A")) return 0;
      if (nota.startsWith("B")) return 1;
      return nota === "C" ? 2 : 3;
    },
    texto: (m) => (m.capag && CAPAG_ORDEM.includes(m.capag) ? `Nota ${m.capag}` : null),
  },
  {
    id: "mortInfantil",
    tipo: "continuo",
    rotulo: "Mortalidade infantil",
    ajuda:
      "Mortes de bebês com menos de 1 ano por mil nascidos vivos, somando 2022 a 2024 (DATASUS). Em cidade pequena, poucos casos mudam muito a taxa.",
    valor: (m) => (num(m.mortInfantilNascidos) ? num(m.mortInfantil) : null),
    formatar: (v) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por mil`,
  },
  {
    id: "idebIniciais",
    tipo: "continuo",
    rotulo: "IDEB, anos iniciais",
    ajuda:
      "Nota das escolas da prefeitura do 1º ao 5º ano na última edição do IDEB (INEP), de 0 a 10. Junta a prova do Saeb com a aprovação.",
    valor: (m) => num(m.idebIniciais),
    formatar: (v) =>
      v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  },
  {
    id: "idebFinais",
    tipo: "continuo",
    rotulo: "IDEB, anos finais",
    ajuda:
      "Nota das escolas da prefeitura do 6º ao 9º ano na última edição do IDEB (INEP). Em muitas cidades essa etapa fica com o estado e a cidade aparece sem dado.",
    valor: (m) => num(m.idebFinais),
    formatar: (v) =>
      v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  },
  {
    id: "vacinas",
    tipo: "faixas",
    rotulo: "Vacinas das crianças na meta",
    ajuda:
      "Quantas de 7 vacinas do calendário infantil bateram a meta do Ministério da Saúde em 2022, o último ano publicado por município em formato aberto (SI-PNI). Cidade sem as 7 vacinas na base fica sem dado.",
    faixas: [
      { rotulo: "0 ou 1", degrau: 0 },
      { rotulo: "2 ou 3", degrau: 1 },
      { rotulo: "4 ou 5", degrau: 2 },
      { rotulo: "6", degrau: 3 },
      { rotulo: "Todas as 7", degrau: 4 },
    ],
    resumo: "com 6 ou 7 vacinas na meta",
    faixa: (m) => {
      const n = num(m.vacinasNaMeta);
      // Contagem absoluta, como na legenda; cidade com vacina faltando na base não entra.
      if (n === null || num(m.vacinasTotal) !== VACINAS_TOTAL) return null;
      if (n >= 7) return 4;
      if (n === 6) return 3;
      return n >= 4 ? 2 : n >= 2 ? 1 : 0;
    },
    texto: (m) => {
      const n = num(m.vacinasNaMeta);
      return n === null || num(m.vacinasTotal) !== VACINAS_TOTAL
        ? null
        : `${n} de ${VACINAS_TOTAL}`;
    },
  },
  {
    id: "emendas",
    tipo: "continuo",
    rotulo: "Emendas parlamentares por habitante",
    ajuda:
      "Emendas de deputados e senadores pagas à cidade no ano, divididas pela população (Tesouro Transparente).",
    valor: (m) => {
      const e = num(m.emendas);
      return e === null || !m.populacao ? null : (e * 1e6) / m.populacao;
    },
    formatar: (v) => formatReais(v),
  },
  {
    id: "pibPerCapita",
    tipo: "continuo",
    rotulo: "PIB por habitante",
    ajuda: "Riqueza produzida na cidade no ano (IBGE), dividida pela população.",
    valor: (m) => num(m.pibPerCapita),
    formatar: (v) => formatReais(v),
  },
  {
    id: "saude",
    tipo: "continuo",
    rotulo: "Aplicado em saúde",
    ajuda:
      "Parte da receita de impostos aplicada em saúde, no relatório do fim do ano (RREO). O mínimo da lei é 15%.",
    valor: (m) => num(m.saudePct),
    formatar: (v) => pct(v, 1),
  },
  {
    id: "educacao",
    tipo: "continuo",
    rotulo: "Aplicado em educação",
    ajuda:
      "Parte da receita de impostos aplicada em educação, no relatório do fim do ano (RREO). O mínimo da lei é 25%.",
    valor: (m) => num(m.educacaoPct),
    formatar: (v) => pct(v, 1),
  },
  {
    id: "shows",
    tipo: "continuo",
    rotulo: "Shows por habitante",
    ajuda:
      "Contratos de shows (inexigibilidade para artista) publicados no PNCP no ano, divididos pela população. Cidade pequena só é obrigada a publicar no PNCP a partir de 2027.",
    valor: (m) => {
      const s = num(m.shows);
      return s === null || !m.populacao ? null : (s * 1e6) / m.populacao;
    },
    formatar: (v) =>
      v < 10
        ? `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : formatReais(v),
  },
];

export function indicadorPorId(id: string): IndicadorMapa {
  return INDICADORES_MAPA.find((i) => i.id === id) ?? INDICADORES_MAPA[0];
}

/** Limites de 5 faixas com o mesmo número de cidades em cada (quantis). */
export function quantis(valores: number[], faixas = 5): number[] {
  const ordenados = valores.filter(Number.isFinite).sort((a, b) => a - b);
  if (!ordenados.length) return [];
  const limites: number[] = [];
  for (let i = 1; i < faixas; i++) {
    limites.push(
      ordenados[Math.min(ordenados.length - 1, Math.floor((ordenados.length * i) / faixas))],
    );
  }
  // Limites repetidos (muita cidade com o mesmo valor) viram uma faixa só.
  // Limite igual ao menor valor deixaria a primeira faixa vazia.
  return limites.filter((v, i) => v > ordenados[0] && (i === 0 || v > limites[i - 1]));
}

export function faixaQuantil(valor: number, limites: number[]): number {
  const i = limites.findIndex((limite) => valor < limite);
  return i === -1 ? limites.length : i;
}

export function mediana(valores: number[]): number | null {
  const v = valores.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}

export type Classificacao = {
  /** Degrau de cor (0–4) por cidade; ausente = sem dado. */
  degraus: Map<string, number>;
  /** Texto do valor por cidade. */
  textos: Map<string, string>;
  legenda: Faixa[];
  /** Valor numérico para ordenar listas (faixa ou valor contínuo). */
  ordem: Map<string, number>;
};

/** Cor e texto de cada cidade para o indicador escolhido. As faixas contínuas usam todo o país. */
export function classificar(indicador: IndicadorMapa, municipios: Municipio[]): Classificacao {
  const degraus = new Map<string, number>();
  const textos = new Map<string, string>();
  const ordem = new Map<string, number>();
  if (indicador.tipo === "faixas") {
    for (const m of municipios) {
      // O texto vale mesmo sem cor: um valor fora do padrão aparece escrito, mas não pinta o mapa.
      const t = indicador.texto(m);
      if (t) textos.set(m.id, t);
      const f = indicador.faixa(m);
      if (f === null) continue;
      degraus.set(m.id, indicador.faixas[f].degrau);
      ordem.set(m.id, indicador.numero?.(m) ?? f);
    }
    return { degraus, textos, legenda: indicador.faixas, ordem };
  }
  const valores = new Map<string, number>();
  for (const m of municipios) {
    const v = indicador.valor(m);
    if (v !== null && Number.isFinite(v)) valores.set(m.id, v);
  }
  const limites = quantis([...valores.values()]);
  const n = limites.length + 1;
  // Espalha as faixas pelos 5 degraus de cor mesmo quando sobram menos de 5.
  const degrauDe = (faixa: number) => (n === 1 ? 2 : Math.round((faixa * 4) / (n - 1)));
  for (const [id, v] of valores) {
    degraus.set(id, degrauDe(faixaQuantil(v, limites)));
    textos.set(id, indicador.formatar(v));
    ordem.set(id, v);
  }
  const legenda: Faixa[] = Array.from({ length: n }, (_, i) => ({
    rotulo:
      i === 0
        ? `Menos de ${indicador.formatar(limites[0] ?? 0)}`
        : i === n - 1
          ? `${indicador.formatar(limites[i - 1])} ou mais`
          : `${indicador.formatar(limites[i - 1])} a ${indicador.formatar(limites[i])}`,
    degrau: degrauDe(i),
  }));
  if (n === 1) legenda[0].rotulo = "Todas as cidades";
  return { degraus, textos, legenda, ordem };
}
