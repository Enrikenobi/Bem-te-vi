import { describe, expect, it } from "vitest";

import { escaparCelulaCsv, gerarCsv } from "@/lib/csv";

describe("csv", () => {
  it("escapa textos com ponto e vírgula, aspas e quebra de linha", () => {
    expect(escaparCelulaCsv("São Paulo; SP")).toBe('"São Paulo; SP"');
    expect(escaparCelulaCsv('Contrato "Emergencial"')).toBe('"Contrato ""Emergencial"""');
    expect(escaparCelulaCsv("Linha 1\nLinha 2")).toBe('"Linha 1\nLinha 2"');
  });

  it("formata números em padrão decimal brasileiro e preserva negativos", () => {
    expect(escaparCelulaCsv(1234.56)).toBe("1234,56");
    expect(escaparCelulaCsv(-42.5)).toBe("-42,5");
    expect(escaparCelulaCsv(Number.NaN)).toBe("");
    expect(escaparCelulaCsv(null)).toBe("");
    expect(escaparCelulaCsv(undefined)).toBe("");
  });

  it("neutraliza textos que começam com prefixos de fórmula", () => {
    expect(escaparCelulaCsv("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escaparCelulaCsv("+cmd")).toBe("'+cmd");
    expect(escaparCelulaCsv("@evil")).toBe("'@evil");
  });

  it("gera CSV com BOM UTF-8, cabeçalho e separador ponto e vírgula", () => {
    const csv = gerarCsv(
      [
        { header: "Município", value: (r: { nome: string; valor: number }) => r.nome },
        { header: "Valor", value: (r: { nome: string; valor: number }) => r.valor },
      ],
      [
        { nome: "Curitiba", valor: 10.5 },
        { nome: "Belém", valor: 20 },
      ],
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1)).toBe("Município;Valor\r\nCuritiba;10,5\r\nBelém;20\r\n");
  });
});
