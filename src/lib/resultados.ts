// IDEB (INEP) e cobertura vacinal (SI-PNI): funções puras, testadas em resultados.test.ts.

export type LinhaIdeb = {
  uf: string;
  idebIniciais?: number | null;
  idebFinais?: number | null;
};

/** Mediana simples; null sem valores. */
export function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  const m = v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
  return Math.round(m * 10) / 10;
}

/** Mediana do IDEB das redes municipais de um grupo de cidades, numa etapa. */
export function medianaIdeb(linhas: LinhaIdeb[], etapa: "iniciais" | "finais") {
  const chave = etapa === "iniciais" ? "idebIniciais" : "idebFinais";
  return mediana(linhas.map((l) => l[chave]).filter((v): v is number => typeof v === "number"));
}

/** Diferença de até 0,2 ponto conta como parecida (o IDEB vem com uma casa decimal). */
export function compararIdeb(valor: number, referencia: number | null) {
  if (referencia == null) return null;
  const diff = Math.round((valor - referencia) * 10) / 10;
  if (Math.abs(diff) <= 0.2) return "parecido com";
  return diff > 0 ? "acima de" : "abaixo de";
}

export const fmtIdeb = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fmtPct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** Cobertura acima de 100% acontece quando a população estimada fica abaixo dos vacinados. */
export function situacaoVacina(cobertura: number | null, meta: number) {
  if (cobertura == null) return "sem dado" as const;
  return cobertura >= meta ? ("na meta" as const) : ("abaixo da meta" as const);
}
