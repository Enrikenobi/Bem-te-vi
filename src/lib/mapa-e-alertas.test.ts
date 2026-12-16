import { describe, expect, it } from "vitest";

import { alertasDaCidade, alertasDasContas } from "@/lib/alertas-contas";
import { caixaDoCaminho } from "@/lib/mapa-geo";
import { classificar, indicadorPorId, quantis } from "@/lib/mapa-municipal";
import type { Municipio } from "@/lib/observa-data";
import { seoDoIndice, seoMunicipio } from "@/lib/seo-municipio";

function cidade(parcial: Partial<Municipio>): Municipio {
  return {
    id: "3550308",
    codigoIbge: "3550308",
    nome: "São Paulo",
    uf: "SP",
    populacao: 11_911_337,
    receita: 100,
    despesa: 90,
    receitaPerCapita: 8000,
    exercicio: 2025,
    idh: null,
    eficiencia: null,
    transparencia: 90,
    ...parcial,
  } as Municipio;
}

describe("seoMunicipio", () => {
  it("usa nome, UF e números reais da cidade", () => {
    const seo = seoMunicipio({
      id: "1100015",
      nome: "Alta Floresta D'Oeste",
      uf: "RO",
      populacao: 22724,
      exercicio: 2025,
      receita: 136.51,
      despesa: 144.5,
      dependencia: 86.1,
    });
    expect(seo.title).toBe("Alta Floresta D'Oeste (RO): contas da prefeitura — Bem-te-vi");
    expect(seo.description).toContain("22.724 habitantes");
    expect(seo.description).toContain("gastou R$ 8 mi a mais do que arrecadou");
    expect(seo.description).toContain("86% do dinheiro vem da União");
    expect(seo.url).toBe("https://bemtevi-br.vercel.app/municipios/1100015-alta-floresta-d-oeste");
  });

  it("sem cidade, texto genérico sem número", () => {
    const seo = seoMunicipio(null);
    expect(seo.title).toBe("Município — Bem-te-vi");
    expect(seo.url).toBeNull();
  });

  it("lê a linha do índice colunar", () => {
    const indice = {
      colunas: {
        municipio: [
          "codigoIbge",
          "nome",
          "uf",
          "populacao",
          "exercicio",
          "receita",
          "despesa",
          "dependencia",
        ],
      },
      municipios: [["2611606", "Recife", "PE", 1_500_000, 2025, 9000, 8500, null]],
    };
    expect(seoDoIndice(indice, "2611606")).toMatchObject({
      nome: "Recife",
      uf: "PE",
      dependencia: null,
    });
    expect(seoDoIndice(indice, "0000000")).toBeNull();
  });
});

describe("mapa por cidade", () => {
  it("quantis juntam limites repetidos", () => {
    expect(quantis([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toEqual([3, 5, 7, 9]);
    expect(quantis([0, 0, 0, 0, 5])).toEqual([5]);
  });

  it("cidade sem o dado fica fora (hachurada), nunca com valor inventado", () => {
    const indicador = indicadorPorId("pessoal");
    const c = classificar(indicador, [
      cidade({ id: "1", pessoalPct: 60 }),
      cidade({ id: "2", pessoalPct: 50 }),
      cidade({ id: "3", pessoalPct: null }),
    ]);
    expect(c.degraus.get("1")).toBe(4);
    expect(c.degraus.get("2")).toBe(3);
    expect(c.degraus.has("3")).toBe(false);
  });

  it("caixa de um caminho relativo", () => {
    expect(caixaDoCaminho("M10 20l5 0 0 5-5 0zM100 100h1v1h-1z")).toEqual([10, 20, 91, 81]);
  });
});

describe("alertas das contas", () => {
  it("gera só alertas com base em dado oficial", () => {
    const alertas = alertasDaCidade(
      cidade({ deficitAnos: 3, anosDca: 4, pessoalPct: 55, caixaLivre: -2.5, capag: "C" }),
    );
    expect(alertas.map((a) => [a.tipo, a.level])).toEqual([
      ["deficit", "Crítico"],
      ["pessoal", "Crítico"],
      ["caixa", "Crítico"],
      ["capag", "Atenção"],
    ]);
    expect(alertas[2].title).toContain("R$ 2,5 mi");
  });

  it("pessoal e caixa levam o ano do RGF, não o do último balanço", () => {
    const [deficit, pessoal] = alertasDaCidade(
      cidade({ exercicio: 2024, deficitAnos: 3, anosDca: 4, pessoalPct: 54.85 }),
      2025,
    );
    expect(deficit.periodo).toBe("contas de 2024");
    expect(pessoal.periodo).toBe("RGF do fim de 2025");
  });

  it("cidade saudável não tem alerta; críticos vêm primeiro", () => {
    expect(alertasDaCidade(cidade({ deficitAnos: 1, anosDca: 4, pessoalPct: 40 }))).toEqual([]);
    const lista = alertasDasContas([
      cidade({ id: "1111111", capag: "C", populacao: 10 }),
      cidade({ id: "2222222", capag: "D", populacao: 5 }),
    ]);
    expect(lista[0].level).toBe("Crítico");
  });
});
