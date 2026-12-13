// Regras do semáforo fiscal e textos de "quem financia" (fase 2). Funções puras, testadas em
// contas.test.ts. Os textos são para o público geral: frases curtas, sem siglas soltas.
import type { Capag, ContasMunicipio, FontesAno, Rgf } from "@/lib/api/contracts-v2";
import { formatReais } from "@/lib/format";

export type Nivel = "Saudável" | "Atenção" | "Crítico" | "Info";

export type LuzSemaforo = {
  id: "resultado" | "caixa" | "pessoal" | "capag";
  titulo: string;
  valor: string;
  nivel: Nivel;
  frase: string;
};

const pct = (v: number, digits = 1) =>
  `${v.toLocaleString("pt-BR", { maximumFractionDigits: digits })}%`;

export const LIMITE_PESSOAL_MUNICIPIO = 54;

export function luzResultado(
  deficitAnos: number,
  anosDca: number,
  resultado: number,
  exercicio: number,
): LuzSemaforo {
  const deficitNoAno = resultado < 0;
  const cronico = deficitAnos >= 3 || (anosDca >= 2 && deficitAnos === anosDca);
  const nivel: Nivel = cronico
    ? "Crítico"
    : deficitNoAno || deficitAnos > 0
      ? "Atenção"
      : "Saudável";
  const valor = `${deficitAnos} de ${anosDca} ${anosDca === 1 ? "ano" : "anos"}`;
  let frase: string;
  if (deficitAnos === 0) {
    frase = `Arrecadou mais do que gastou em ${anosDca === 1 ? "" : "todos os "}${anosDca} ${anosDca === 1 ? "ano" : "anos"} com balanço entregue.`;
  } else if (deficitNoAno) {
    frase = `Em ${exercicio} gastou ${formatReais(-resultado)} a mais do que arrecadou. Isso aconteceu em ${valor}.`;
  } else {
    frase = `Em ${exercicio} fechou no azul (${formatReais(resultado)}), mas gastou mais do que arrecadou em ${valor}.`;
  }
  return { id: "resultado", titulo: "Gasta mais do que arrecada?", valor, nivel, frase };
}

export function luzCaixa(rgf: Rgf | null): LuzSemaforo {
  if (!rgf || rgf.caixaLivre === undefined) {
    return {
      id: "caixa",
      titulo: "Tem dinheiro para pagar as contas?",
      valor: "Sem dado",
      nivel: "Info",
      frase: "O relatório de gestão fiscal do fim do ano não foi entregue ou não traz o caixa.",
    };
  }
  const negativo = rgf.caixaLivre < 0;
  return {
    id: "caixa",
    titulo: "Tem dinheiro para pagar as contas?",
    valor: formatReais(rgf.caixaLivre),
    nivel: negativo ? "Crítico" : "Saudável",
    frase: negativo
      ? `Fechou ${rgf.ano} com ${formatReais(-rgf.caixaLivre)} em contas a pagar sem dinheiro livre em caixa para cobri-las.`
      : `Fechou ${rgf.ano} com ${formatReais(rgf.caixaLivre)} livres em caixa depois de separar o que já devia.`,
  };
}

export function luzPessoal(rgf: Rgf | null, limitePadrao = LIMITE_PESSOAL_MUNICIPIO): LuzSemaforo {
  const titulo = "Quanto vai para salários?";
  if (!rgf || rgf.pessoalPct === undefined) {
    return {
      id: "pessoal",
      titulo,
      valor: "Sem dado",
      nivel: "Info",
      frase: "Sem relatório de gestão fiscal do fim do ano.",
    };
  }
  const limite = rgf.pessoalLimitePct ?? limitePadrao;
  const p = rgf.pessoalPct;
  const nivel: Nivel = p > limite ? "Crítico" : p > limite * 0.9 ? "Atenção" : "Saudável";
  const frase =
    nivel === "Crítico"
      ? `Gastou ${pct(p)} da receita corrente líquida com pessoal, acima do limite de ${pct(limite, 0)} da Lei de Responsabilidade Fiscal.`
      : nivel === "Atenção"
        ? `Gastou ${pct(p)} da receita corrente líquida com pessoal, perto do limite de ${pct(limite, 0)}.`
        : `Gastou ${pct(p)} da receita corrente líquida com pessoal; o limite legal é ${pct(limite, 0)}.`;
  return { id: "pessoal", titulo, valor: pct(p), nivel, frase };
}

export function luzCapag(capag: Capag | null): LuzSemaforo {
  const titulo = "Nota do Tesouro (CAPAG)";
  const nota = capag?.nota;
  if (!nota) {
    return {
      id: "capag",
      titulo,
      valor: "Sem nota",
      nivel: "Info",
      frase: "O Tesouro não calculou a nota por falta de dados entregues.",
    };
  }
  const letra = nota[0];
  const nivel: Nivel =
    letra === "A" || letra === "B" ? "Saudável" : letra === "C" ? "Atenção" : "Crítico";
  const frase =
    nivel === "Saudável"
      ? `Nota ${nota}: o Tesouro considera que consegue pagar o que deve e pode tomar empréstimo com garantia da União.`
      : `Nota ${nota}: o Tesouro considera a capacidade de pagamento insuficiente para empréstimo com garantia da União.`;
  return { id: "capag", titulo, valor: nota, nivel, frase };
}

export function semaforo(contas: ContasMunicipio): LuzSemaforo[] {
  return [
    luzResultado(contas.deficitAnos, contas.anosDca, contas.resultado, contas.exercicio),
    luzCaixa(contas.rgf),
    luzPessoal(contas.rgf),
    luzCapag(contas.capag),
  ];
}

// --------------------------------------------------------------------- quem financia

export const FONTES_ROTULOS = [
  {
    chave: "propria",
    rotulo: "Arrecadação própria",
    detalhe: "IPTU, ISS, taxas e outras receitas da própria prefeitura",
    cor: "var(--chart-1)",
  },
  {
    chave: "uniao",
    rotulo: "Governo federal",
    detalhe: "FPM, SUS, educação, royalties e convênios da União",
    cor: "var(--chart-3)",
  },
  {
    chave: "estado",
    rotulo: "Governo do estado",
    detalhe: "Parte do ICMS e do IPVA, SUS e convênios do estado",
    cor: "var(--chart-2)",
  },
  {
    chave: "fundeb",
    rotulo: "Fundeb",
    detalhe:
      "Fundo da educação básica, dividido pelo número de alunos (a complementação da União entra em Governo federal)",
    cor: "var(--chart-5)",
  },
  {
    chave: "emprestimos",
    rotulo: "Empréstimos",
    detalhe: "Operações de crédito",
    cor: "var(--chart-4)",
  },
  {
    chave: "outras",
    rotulo: "Outras",
    detalhe: "Venda de bens e demais receitas",
    cor: "var(--chart-muted)",
  },
] as const;

export type FonteParte = (typeof FONTES_ROTULOS)[number] & {
  valor: number;
  porCem: number;
  /** Reais inteiros de cada R$ 100: as partes somam exatamente 100 (maiores restos). */
  reais: number;
};

/**
 * Arredonda percentuais para inteiros que somam exatamente `total`, dando a sobra às partes com
 * maior resto (método dos maiores restos). Evita "R$ 38 + 23 + 23 + 12 + 5 = R$ 101".
 */
export function inteirosQueSomam(valores: number[], total = 100): number[] {
  const soma = valores.reduce((a, b) => a + b, 0);
  if (soma <= 0) return valores.map(() => 0);
  const exatos = valores.map((v) => (v / soma) * total);
  const base = exatos.map(Math.floor);
  let falta = total - base.reduce((a, b) => a + b, 0);
  const ordem = exatos
    .map((v, i) => [v - Math.floor(v), i] as const)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of ordem) {
    if (falta <= 0) break;
    base[i] += 1;
    falta -= 1;
  }
  return base;
}

// Divide a receita em partes que somam R$ 100. Valores negativos (estornos) viram zero.
export function cadaCem(fontes: FontesAno): FonteParte[] {
  const valores = FONTES_ROTULOS.map((f) => Math.max(0, fontes[f.chave]));
  const soma = valores.reduce((a, b) => a + b, 0);
  const inteiros = inteirosQueSomam(valores);
  return FONTES_ROTULOS.map((f, i) => ({
    ...f,
    valor: valores[i],
    porCem: soma > 0 ? (valores[i] / soma) * 100 : 0,
    reais: inteiros[i],
  }));
}

export function ultimoAnoFontes(fontes: Record<string, FontesAno>): [number, FontesAno] | null {
  const anos = Object.keys(fontes)
    .map(Number)
    .sort((a, b) => b - a);
  return anos.length ? [anos[0], fontes[String(anos[0])]] : null;
}

export function fraseDeFora(partes: FonteParte[], ente = "pela própria cidade"): string {
  const por = (chave: string) => partes.find((p) => p.chave === chave)?.reais ?? 0;
  const propria = por("propria");
  const fora = por("uniao") + por("estado") + por("fundeb");
  return `De cada R$ 100 que entram, R$ ${propria} são arrecadados ${ente} e R$ ${fora} vêm da União, do estado e do Fundeb.`;
}

export function fraseEstrutura(cobertura: number | null): string | null {
  if (cobertura === null) return null;
  if (cobertura < 1) {
    return `A arrecadação própria não paga nem a câmara de vereadores e a administração da prefeitura: cobre ${Math.round(cobertura * 100)}% desse custo.`;
  }
  return `A arrecadação própria cobre o custo da câmara de vereadores e da administração da prefeitura: é ${cobertura.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} vezes esse custo.`;
}

/** Emendas que a página mostra (mesma fonte do card), para o texto de compartilhar usar igual. */
export type EmendasExibidas = { total: number; ano: number };

// Três frases para o card de compartilhar e para o topo da página.
export function resumoCidade(
  nome: string,
  contas: ContasMunicipio,
  fontes: Record<string, FontesAno>,
  emendasExibidas?: EmendasExibidas | null,
): string[] {
  const out = [
    luzResultado(contas.deficitAnos, contas.anosDca, contas.resultado, contas.exercicio).frase,
  ];
  const ultimo = ultimoAnoFontes(fontes);
  if (ultimo) out.push(fraseDeFora(cadaCem(ultimo[1])));
  // O card da página usa o Portal da Transparência (CGU) quando há o arquivo de autores; o texto
  // de compartilhar precisa sair com o mesmo número que a pessoa está vendo.
  const emendas = emendasExibidas ?? { total: contas.emendas, ano: contas.emendasAno };
  if (emendas.total > 0) {
    out.push(
      `Recebeu ${formatReais(emendas.total)} em emendas parlamentares pagas em ${emendas.ano}.`,
    );
  } else {
    const estrutura = fraseEstrutura(contas.estrutura.cobertura);
    if (estrutura) out.push(estrutura);
  }
  return out.map((frase, i) =>
    i === 0 ? `${nome}: ${frase[0].toLowerCase()}${frase.slice(1)}` : frase,
  );
}

// --------------------------------------------------------------------- listas nacionais

type LinhaContas = {
  receita: number;
  despesa: number;
  populacao: number;
  deficitAnos?: number | null;
  dependencia?: number | null;
  coberturaEstrutura?: number | null;
  pessoalPct?: number | null;
  caixaLivre?: number | null;
  capag?: string | null;
  emendas?: number | null;
};

export function temContas(m: LinhaContas) {
  return m.deficitAnos !== null && m.deficitAnos !== undefined;
}

/** Contagens do semáforo fiscal sobre a lista de municípios (mesmas regras do ETL). */
export function contagensContas(lista: LinhaContas[]) {
  const c = {
    comDados: 0,
    deficitUltimoAno: 0,
    deficitCronico: 0,
    caixaNegativo: 0,
    pessoalAcimaLimite: 0,
    capagCD: 0,
    naoSustentam: 0,
    deFora80: 0,
    emendas: 0,
  };
  for (const m of lista) {
    if (!temContas(m)) continue;
    c.comDados += 1;
    if (m.despesa > m.receita) c.deficitUltimoAno += 1;
    if ((m.deficitAnos ?? 0) >= 3) c.deficitCronico += 1;
    if ((m.caixaLivre ?? 0) < 0) c.caixaNegativo += 1;
    if ((m.pessoalPct ?? 0) > LIMITE_PESSOAL_MUNICIPIO) c.pessoalAcimaLimite += 1;
    if (m.capag?.[0] === "C" || m.capag?.[0] === "D") c.capagCD += 1;
    if (
      m.coberturaEstrutura !== null &&
      m.coberturaEstrutura !== undefined &&
      m.coberturaEstrutura < 1
    )
      c.naoSustentam += 1;
    if ((m.dependencia ?? 0) >= 80) c.deFora80 += 1;
    c.emendas += m.emendas ?? 0;
  }
  return c;
}

export const FAIXAS_DEPENDENCIA = [
  { min: 90, max: Infinity, rotulo: "90% ou mais vem de fora" },
  { min: 80, max: 90, rotulo: "De 80% a 90%" },
  { min: 70, max: 80, rotulo: "De 70% a 80%" },
  { min: 50, max: 70, rotulo: "De 50% a 70%" },
  { min: -Infinity, max: 50, rotulo: "Menos da metade" },
] as const;

/** Quantos municípios em cada faixa de dependência de União, estado e Fundeb. */
export function faixasDependencia(lista: LinhaContas[]) {
  return FAIXAS_DEPENDENCIA.map((f) => ({
    rotulo: f.rotulo,
    total: lista.filter(
      (m) => m.dependencia != null && m.dependencia >= f.min && m.dependencia < f.max,
    ).length,
  }));
}

// --------------------------------------------------------------------- estados

export const LIMITE_PESSOAL_ESTADO = 49;

type EstadoContas = {
  nome: string;
  serieHistorica: Array<{ exercicio: number; receita: number; despesa: number }>;
  deficitAnos: number;
  rgf: Rgf | null;
  capag: Capag | null;
};

/** Semáforo do governo estadual. A série vem em R$ milhões; o limite de pessoal do Executivo é 49%. */
export function semaforoEstado(estado: EstadoContas): LuzSemaforo[] {
  const ultimo = estado.serieHistorica.at(-1);
  const luzes: LuzSemaforo[] = [];
  if (ultimo) {
    luzes.push(
      luzResultado(
        estado.deficitAnos,
        estado.serieHistorica.length,
        (ultimo.receita - ultimo.despesa) * 1e6,
        ultimo.exercicio,
      ),
    );
  }
  luzes.push(
    luzCaixa(estado.rgf),
    luzPessoal(estado.rgf, LIMITE_PESSOAL_ESTADO),
    luzCapag(estado.capag),
  );
  return luzes;
}

export function dependenciaFontes(fontes: FontesAno): number | null {
  if (!fontes.total) return null;
  return ((fontes.uniao + fontes.estado + fontes.fundeb) / fontes.total) * 100;
}

const ESTADOS_DA = new Set(["Bahia", "Paraíba"]);
const ESTADOS_DE = new Set([
  "Alagoas",
  "Goiás",
  "Minas Gerais",
  "Pernambuco",
  "Rondônia",
  "Roraima",
  "Santa Catarina",
  "São Paulo",
  "Sergipe",
]);

/** "Governo do Acre", "Governo da Bahia", "Governo de São Paulo". */
export function governoDe(nome: string) {
  const prep = ESTADOS_DA.has(nome) ? "da" : ESTADOS_DE.has(nome) ? "de" : "do";
  return `Governo ${prep} ${nome}`;
}
