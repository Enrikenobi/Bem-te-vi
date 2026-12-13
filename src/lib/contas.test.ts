import { describe, expect, it } from "vitest";

import type { ContasMunicipio } from "@/lib/api/contracts-v2";
import {
  cadaCem,
  contagensContas,
  dependenciaFontes,
  semaforoEstado,
  faixasDependencia,
  fraseDeFora,
  fraseEstrutura,
  inteirosQueSomam,
  luzCaixa,
  luzCapag,
  luzPessoal,
  luzResultado,
  resumoCidade,
} from "@/lib/contas";
import { formatReais } from "@/lib/format";

const fontes = {
  propria: 10,
  uniao: 50,
  estado: 25,
  fundeb: 15,
  emprestimos: 0,
  outras: -2,
  total: 98,
};

describe("semáforo fiscal", () => {
  it("separa déficit crônico de déficit pontual", () => {
    expect(luzResultado(0, 4, 5e6, 2025).nivel).toBe("Saudável");
    expect(luzResultado(1, 4, -2e6, 2025).nivel).toBe("Atenção");
    expect(luzResultado(3, 4, -2e6, 2025).nivel).toBe("Crítico");
    expect(luzResultado(2, 2, -1, 2025).nivel).toBe("Crítico");
    expect(luzResultado(1, 4, -2e6, 2025).frase).toContain("R$ 2 mi a mais");
  });

  it("caixa negativo é crítico e falta de RGF não vira zero", () => {
    expect(luzCaixa({ ano: 2025, caixaLivre: -3e6 }).nivel).toBe("Crítico");
    expect(luzCaixa({ ano: 2025, caixaLivre: 3e6 }).nivel).toBe("Saudável");
    expect(luzCaixa(null).nivel).toBe("Info");
  });

  it("pessoal usa o limite do relatório", () => {
    expect(luzPessoal({ ano: 2025, pessoalPct: 55, pessoalLimitePct: 54 }).nivel).toBe("Crítico");
    expect(luzPessoal({ ano: 2025, pessoalPct: 50 }).nivel).toBe("Atenção");
    expect(luzPessoal({ ano: 2025, pessoalPct: 40 }).nivel).toBe("Saudável");
    expect(luzPessoal({ ano: 2025, pessoalPct: 47, pessoalLimitePct: 49 }).nivel).toBe("Atenção");
  });

  it("CAPAG A e B passam; C e D não", () => {
    expect(luzCapag({ nota: "B+" }).nivel).toBe("Saudável");
    expect(luzCapag({ nota: "C" }).nivel).toBe("Atenção");
    expect(luzCapag({ nota: "D" }).nivel).toBe("Crítico");
    expect(luzCapag({ nota: null }).nivel).toBe("Info");
  });
});

describe("quem financia", () => {
  it("as partes somam R$ 100 e estorno negativo vira zero", () => {
    const partes = cadaCem(fontes);
    expect(partes.reduce((a, p) => a + p.porCem, 0)).toBeCloseTo(100);
    expect(partes.find((p) => p.chave === "outras")?.porCem).toBe(0);
    expect(fraseDeFora(partes)).toContain("R$ 10 são arrecadados pela própria cidade e R$ 90 vêm");
  });

  it("estrutura abaixo de 1 não se sustenta", () => {
    expect(fraseEstrutura(0.42)).toContain("cobre 42%");
    expect(fraseEstrutura(2.5)).toContain("2,5 vezes");
    expect(fraseEstrutura(null)).toBeNull();
  });

  it("resumo em três frases", () => {
    const contas: ContasMunicipio = {
      exercicio: 2025,
      deficitAnos: 2,
      anosDca: 4,
      resultado: -1.5e6,
      dependencia: 90,
      estrutura: { receitaPropria: 1, legislativa: 1, administracao: 1, cobertura: 0.5 },
      rgf: null,
      capag: null,
      emendasAno: 2025,
      emendas: 2.3e6,
      emendasPerCapita: 100,
    };
    const frases = resumoCidade("Acauã", contas, { "2025": fontes });
    expect(frases).toHaveLength(3);
    expect(frases[0]).toMatch(/^Acauã: em 2025 gastou/);
    expect(frases[2]).toContain("R$ 2,3 mi em emendas");
    // Texto de compartilhar usa o mesmo número do card (Portal da Transparência).
    const cgu = resumoCidade("Acauã", contas, { "2025": fontes }, { total: 4.1e6, ano: 2025 });
    expect(cgu[2]).toContain("R$ 4,1 mi em emendas parlamentares pagas em 2025");
  });
});

describe("cada R$ 100", () => {
  it("partes inteiras somam exatamente 100", () => {
    // Manaus 2025: arredondar cada parte sozinha dava 38 + 23 + 23 + 12 + 5 = 101.
    const v = [4146.18, 2479.89, 2558.27, 1272.95, 503.12, 0];
    const r = inteirosQueSomam(v);
    expect(r.reduce((a, b) => a + b, 0)).toBe(100);
    const partes = cadaCem({
      propria: 4146.18,
      uniao: 2479.89,
      estado: 2558.27,
      fundeb: 1272.95,
      emprestimos: 503.12,
      outras: 0,
      total: 10960.41,
    });
    expect(partes.reduce((a, p) => a + p.reais, 0)).toBe(100);
    expect(inteirosQueSomam([0, 0])).toEqual([0, 0]);
  });

  it("cobertura acima de 1 diz quantas vezes o custo, sem inverter", () => {
    expect(fraseEstrutura(4.42)).toContain("é 4,4 vezes esse custo");
  });
});

describe("formatReais", () => {
  it("abrevia", () => {
    expect(formatReais(1.25e9)).toBe("R$ 1,3 bi");
    expect(formatReais(-3.4e6)).toBe("-R$ 3,4 mi");
    expect(formatReais(850_000)).toBe("R$ 850 mil");
    expect(formatReais(999)).toBe("R$ 999");
  });
});

describe("listas nacionais", () => {
  const base = { receita: 100, despesa: 90, populacao: 1000 };
  const lista = [
    {
      ...base,
      deficitAnos: 3,
      despesa: 120,
      dependencia: 92,
      coberturaEstrutura: 0.5,
      caixaLivre: -1,
      capag: "C",
      pessoalPct: 60,
      emendas: 2,
    },
    {
      ...base,
      deficitAnos: 0,
      dependencia: 40,
      coberturaEstrutura: 3,
      caixaLivre: 5,
      capag: "A+",
      pessoalPct: 40,
      emendas: 1,
    },
    { ...base, deficitAnos: null, dependencia: null },
  ];

  it("conta só municípios com contas", () => {
    const c = contagensContas(lista);
    expect(c).toMatchObject({
      comDados: 2,
      deficitUltimoAno: 1,
      deficitCronico: 1,
      caixaNegativo: 1,
      pessoalAcimaLimite: 1,
      capagCD: 1,
      naoSustentam: 1,
      deFora80: 1,
      emendas: 3,
    });
  });

  it("distribui por faixa de dependência", () => {
    const faixas = faixasDependencia(lista);
    expect(faixas[0].total).toBe(1);
    expect(faixas.at(-1)?.total).toBe(1);
    expect(faixas.reduce((a, f) => a + f.total, 0)).toBe(2);
  });
});

describe("estados", () => {
  it("usa o limite de 49% para pessoal do Executivo estadual", () => {
    const luzes = semaforoEstado({
      nome: "Teste",
      serieHistorica: [
        { exercicio: 2024, receita: 100, despesa: 90 },
        { exercicio: 2025, receita: 100, despesa: 110 },
      ],
      deficitAnos: 1,
      rgf: { ano: 2025, pessoalPct: 50, caixaLivre: 1e6 },
      capag: { nota: "B" },
    });
    expect(luzes.map((l) => l.nivel)).toEqual(["Atenção", "Saudável", "Crítico", "Saudável"]);
    expect(luzes[0].frase).toContain("R$ 10 mi");
  });

  it("calcula a dependência pelas fontes", () => {
    expect(dependenciaFontes(fontes)).toBeCloseTo((90 / 98) * 100);
  });
});
