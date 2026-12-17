import { describe, expect, it } from "vitest";

import { compararIdeb, mediana, medianaIdeb, situacaoVacina } from "@/lib/resultados";

describe("resultados", () => {
  it("mediana com número par e ímpar de valores", () => {
    expect(mediana([5, 1, 3])).toBe(3);
    expect(mediana([4.1, 5.2, 6, 7])).toBe(5.6);
    expect(mediana([])).toBeNull();
  });

  it("mediana do IDEB ignora cidade sem nota", () => {
    expect(
      medianaIdeb(
        [
          { uf: "RO", idebIniciais: 5.0, idebFinais: null },
          { uf: "RO", idebIniciais: 6.0 },
          { uf: "RO", idebIniciais: null },
        ],
        "iniciais",
      ),
    ).toBe(5.5);
    expect(medianaIdeb([{ uf: "RO", idebFinais: null }], "finais")).toBeNull();
  });

  it("compara o IDEB com tolerância de 0,2", () => {
    expect(compararIdeb(5.6, 5.4)).toBe("parecido com");
    expect(compararIdeb(6.0, 5.4)).toBe("acima de");
    expect(compararIdeb(4.9, 5.4)).toBe("abaixo de");
    expect(compararIdeb(4.9, null)).toBeNull();
  });

  it("situação da vacina frente à meta", () => {
    expect(situacaoVacina(95, 95)).toBe("na meta");
    expect(situacaoVacina(94.9, 95)).toBe("abaixo da meta");
    expect(situacaoVacina(null, 90)).toBe("sem dado");
  });
});
