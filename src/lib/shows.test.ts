import { describe, expect, it } from "vitest";

import {
  funcoesAbaixoDeShows,
  limparObjeto,
  linkPncp,
  pesoNaSaude,
  resumoShows,
  showsPorHabitante,
} from "@/lib/shows";

describe("shows", () => {
  it("compara com as funções da DCA", () => {
    expect(
      funcoesAbaixoDeShows(2, { Saúde: 30, Educação: 40, "Assistência Social": 1.5, Cultura: 0 }),
    ).toEqual(["Assistência Social"]);
    expect(funcoesAbaixoDeShows(2, { Transporte: 1 })).toEqual([]);
  });

  it("tira a marca do sistema de compras do objeto", () => {
    expect(limparObjeto("[LICITANET] - Show da banda X")).toBe("Show da banda X");
    expect(limparObjeto("Show da banda [X]")).toBe("Show da banda [X]");
  });

  it("calcula o peso frente à saúde", () => {
    expect(pesoNaSaude(5, { Saúde: 20 })).toBe(25);
    expect(pesoNaSaude(5, {})).toBeNull();
  });

  it("resume e divide por habitante", () => {
    const lista = [
      { id: "a", populacao: 10000, shows: 0.5, showsQtd: 3 },
      { id: "b", populacao: 5000, shows: null, showsQtd: null },
    ];
    expect(resumoShows(lista)).toEqual({ total: 0.5, quantidade: 3, cidades: 1 });
    expect(showsPorHabitante(lista[0])).toBe(50);
  });

  it("monta o link do PNCP", () => {
    expect(linkPncp("17217985000104-1-000284/2025")).toBe(
      "https://pncp.gov.br/app/editais/17217985000104/2025/284",
    );
    expect(linkPncp("x")).toBeNull();
  });
});
