// Shows contratados pelas prefeituras (PNCP) comparados com o gasto por função (DCA).
// Funções puras, testadas em shows.test.ts.

export type LinhaShows = {
  id: string;
  populacao: number;
  shows?: number | null; // R$ mi
  showsQtd?: number | null;
};

/**
 * Funções da DCA usadas na comparação, na ordem em que aparecem nas frases. Transporte e
 * infraestrutura ficam de fora: muitas prefeituras lançam essas despesas em outras funções e a
 * comparação viraria ruído.
 */
export const FUNCOES_COMPARADAS = ["Saúde", "Educação", "Assistência Social", "Cultura"] as const;
export type FuncaoComparada = (typeof FUNCOES_COMPARADAS)[number];

export function temShows(m: LinhaShows) {
  return (m.shows ?? 0) > 0;
}

export function showsPorHabitante(m: LinhaShows) {
  return ((m.shows ?? 0) * 1e6) / Math.max(1, m.populacao);
}

/** Funções em que a prefeitura gastou menos do que em shows no mesmo ano. */
export function funcoesAbaixoDeShows(
  shows: number,
  despesas: Partial<Record<string, number>>,
): FuncaoComparada[] {
  return FUNCOES_COMPARADAS.filter((f) => {
    const v = despesas[f];
    return v !== undefined && v > 0 && shows > v;
  });
}

/** Shows como % do gasto com saúde no mesmo ano (null sem dado de saúde). */
export function pesoNaSaude(shows: number, despesas: Partial<Record<string, number>>) {
  const saude = despesas["Saúde"];
  return saude && saude > 0 ? (shows / saude) * 100 : null;
}

export function resumoShows(lista: LinhaShows[]) {
  let total = 0;
  let quantidade = 0;
  let cidades = 0;
  for (const m of lista) {
    if (!temShows(m)) continue;
    total += m.shows ?? 0;
    quantidade += m.showsQtd ?? 0;
    cidades += 1;
  }
  return { total, quantidade, cidades };
}

/** Tira a marca do sistema de compras do começo do objeto: "[LICITANET] - Show..." -> "Show...". */
export function limparObjeto(objeto: string) {
  return objeto.replace(/^\s*\[[^\]]*\]\s*-?\s*/, "") || objeto;
}

/** "17217985000104-1-000284/2025" -> página da contratação no PNCP. */
export function linkPncp(numeroControle?: string | null) {
  const m = numeroControle?.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (!m) return null;
  return `https://pncp.gov.br/app/editais/${m[1]}/${m[3]}/${Number(m[2])}`;
}
