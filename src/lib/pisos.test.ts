import { describe, expect, it } from "vitest";

import { contagemPisos, linhasPisos, paraOndeVai, temDivisaoNova } from "@/lib/pisos";

describe("paraOndeVai", () => {
  it("divide em inteiros que somam R$ 100, maior primeiro e Outras no fim", () => {
    const partes = paraOndeVai({
      Educação: 300,
      Saúde: 250,
      Previdência: 100,
      "Dívida e encargos": 50,
      Cultura: 0,
      Outras: 300,
    });
    expect(partes.map((p) => p.chave)).toEqual([
      "Educação",
      "Saúde",
      "Previdência",
      "Dívida e encargos",
      "Outras",
    ]);
    expect(partes.reduce((a, p) => a + p.reais, 0)).toBe(100);
    expect(partes[0].reais).toBe(30);
  });

  it("sabe se o balanço já separa previdência e dívida", () => {
    expect(temDivisaoNova({ Saúde: 1, Outras: 2 })).toBe(false);
    expect(temDivisaoNova({ Saúde: 1, Previdência: 0, Outras: 2 })).toBe(true);
  });
});

describe("pisos", () => {
  it("marca o que ficou abaixo do mínimo declarado", () => {
    const linhas = linhasPisos({
      ano: 2025,
      educacao: { aplicado: 24.9, minimo: 25 },
      saude: { aplicado: 15, minimo: 15 },
    });
    expect(linhas.map((l) => [l.chave, l.cumpriu])).toEqual([
      ["educacao", false],
      ["saude", true],
    ]);
    expect(linhasPisos(null)).toEqual([]);
  });

  it("conta só cidades com dado", () => {
    const c = contagemPisos([
      { educacaoPct: 20, saudePct: 16, fundebPct: 80 },
      { educacaoPct: 26, saudePct: 14.9, fundebPct: null },
      { educacaoPct: null, saudePct: null, fundebPct: null },
    ]);
    expect(c.comDado).toBe(2);
    expect(c.educacao).toHaveLength(1);
    expect(c.saude).toHaveLength(1);
    expect(c.fundeb).toHaveLength(0);
  });
});
