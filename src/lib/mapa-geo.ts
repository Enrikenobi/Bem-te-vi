// Contornos do mapa por cidade (public/data/v2/mapa/municipios.json, scripts/mapa-municipios.mjs).

export type MalhaMunicipal = {
  largura: number;
  altura: number;
  fonte: string;
  municipios: Record<string, string>;
  estados: Record<string, string>;
};

/** Degraus da escala sequencial do tema (claro → escuro). */
export const DEGRAUS = [
  "var(--seq-2)",
  "var(--seq-3)",
  "var(--seq-4)",
  "var(--seq-5)",
  "var(--seq-7)",
];

export const UF_CODIGO: Record<string, string> = {
  RO: "11",
  AC: "12",
  AM: "13",
  RR: "14",
  PA: "15",
  AP: "16",
  TO: "17",
  MA: "21",
  PI: "22",
  CE: "23",
  RN: "24",
  PB: "25",
  PE: "26",
  AL: "27",
  SE: "28",
  BA: "29",
  MG: "31",
  ES: "32",
  RJ: "33",
  SP: "35",
  PR: "41",
  SC: "42",
  RS: "43",
  MS: "50",
  MT: "51",
  GO: "52",
  DF: "53",
};

/** Caixa (x, y, largura, altura) de um caminho no formato que o script gera (M, l, h, v, z). */
export function caixaDoCaminho(d: string): [number, number, number, number] | null {
  const tokens = d.match(/[MmLlHhVvZz]|-?\d+(?:\.\d+)?/g);
  if (!tokens) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let x = 0;
  let y = 0;
  let cmd = "M";
  let i = 0;
  const marca = () => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  while (i < tokens.length) {
    const t = tokens[i];
    if (/[A-Za-z]/.test(t)) {
      cmd = t;
      i++;
      if (cmd === "z" || cmd === "Z") continue;
    }
    if (cmd === "M") {
      x = Number(tokens[i]);
      y = Number(tokens[i + 1]);
      i += 2;
      cmd = "l";
    } else if (cmd === "m" || cmd === "l") {
      x += Number(tokens[i]);
      y += Number(tokens[i + 1]);
      i += 2;
    } else if (cmd === "L") {
      x = Number(tokens[i]);
      y = Number(tokens[i + 1]);
      i += 2;
    } else if (cmd === "h") {
      x += Number(tokens[i]);
      i++;
    } else if (cmd === "v") {
      y += Number(tokens[i]);
      i++;
    } else {
      i++;
      continue;
    }
    marca();
  }
  if (!Number.isFinite(minX)) return null;
  return [minX, minY, maxX - minX, maxY - minY];
}
