export function formatBRL(n: number) {
  return n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

// Valor já em R$ milhões -> "R$ 850 mi", "R$ 12,3 bi", "R$ 1,36 tri".
export function formatMilhoes(milhoes: number) {
  const fmt = (v: number, digits: number) =>
    v.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const abs = Math.abs(milhoes);
  if (abs >= 1_000_000) return `R$ ${fmt(milhoes / 1_000_000, 2)} tri`;
  if (abs >= 1_000) return `R$ ${fmt(milhoes / 1_000, 1)} bi`;
  return `R$ ${fmt(milhoes, 0)} mi`;
}

/** "1 contrato", "2 contratos": número formatado com a palavra no singular ou no plural. */
export function contagem(n: number, singular: string, plural: string) {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? singular : plural}`;
}

export function formatNum(n: number) {
  return n.toLocaleString("pt-BR");
}

export function formatDateBR(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;

  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
  });
}

export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// Valor em reais -> forma curta para leitura rápida: "R$ 1,2 bi", "R$ 3,4 mi", "R$ 850 mil".
export function formatReais(reais: number) {
  const fmt = (v: number, digits: number) =>
    v.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  const abs = Math.abs(reais);
  const sinal = reais < 0 ? "-" : "";
  if (abs >= 1e9) return `${sinal}R$ ${fmt(abs / 1e9, 1)} bi`;
  if (abs >= 1e6) return `${sinal}R$ ${fmt(abs / 1e6, 1)} mi`;
  if (abs >= 1e4) return `${sinal}R$ ${fmt(abs / 1e3, 0)} mil`;
  return `${sinal}R$ ${fmt(abs, 0)}`;
}
