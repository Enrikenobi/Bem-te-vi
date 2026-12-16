import type { RiskLevel } from "@/lib/analytics";
import { formatReais } from "@/lib/format";
import type { Municipio } from "@/lib/observa-data";

// Alertas das contas das prefeituras, só com dados oficiais do índice (SICONFI e Tesouro).
// Cada alerta repete o que a própria prefeitura declarou; nada é estimado. Dependência de
// transferências não é alerta: depender da União não é gastar mais do que arrecada.

export type AlertaTipo = "deficit" | "pessoal" | "caixa" | "capag" | "entregas";

export type AlertaConta = {
  id: string;
  municipioId: string;
  municipio: string;
  uf: string;
  populacao: number;
  tipo: AlertaTipo;
  level: Extract<RiskLevel, "Crítico" | "Atenção">;
  title: string;
  description: string;
  /** Ano das contas em que o alerta se baseia. */
  exercicio: number;
  fonte: string;
};

export const ALERTA_TIPOS: Record<AlertaTipo, string> = {
  deficit: "Gasta mais do que arrecada",
  pessoal: "Gasto com pessoal",
  caixa: "Contas sem dinheiro em caixa",
  capag: "Nota do Tesouro",
  entregas: "Entregas ao Tesouro",
};

const LIMITE_PESSOAL = 54;
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const num = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

export function alertasDaCidade(m: Municipio): AlertaConta[] {
  const base = {
    municipioId: m.id,
    municipio: m.nome,
    uf: m.uf,
    populacao: m.populacao,
    exercicio: m.exercicio ?? 0,
  };
  const out: AlertaConta[] = [];

  const deficitAnos = num(m.deficitAnos);
  const anosDca = num(m.anosDca);
  if (deficitAnos !== null && anosDca && deficitAnos >= 3) {
    out.push({
      ...base,
      id: `${m.id}-deficit`,
      tipo: "deficit",
      level: "Crítico",
      title: `Gastou mais do que arrecadou em ${deficitAnos} de ${anosDca} anos`,
      description:
        "Nos balanços anuais entregues ao Tesouro, a despesa passou da receita na maior parte dos anos.",
      fonte: "SICONFI, balanço anual (DCA)",
    });
  }

  const pessoal = num(m.pessoalPct);
  if (pessoal !== null && pessoal > LIMITE_PESSOAL * 0.9) {
    const acima = pessoal > LIMITE_PESSOAL;
    out.push({
      ...base,
      id: `${m.id}-pessoal`,
      tipo: "pessoal",
      level: acima ? "Crítico" : "Atenção",
      title: acima
        ? `Gasto com pessoal de ${pct(pessoal)}, acima do limite de 54%`
        : `Gasto com pessoal de ${pct(pessoal)}, perto do limite de 54%`,
      description:
        "Despesa com pessoal sobre a receita corrente líquida, pelo relatório de gestão fiscal do fim do ano (Lei de Responsabilidade Fiscal).",
      fonte: "SICONFI, relatório de gestão fiscal (RGF)",
    });
  }

  const caixa = num(m.caixaLivre);
  if (caixa !== null && caixa < 0) {
    out.push({
      ...base,
      id: `${m.id}-caixa`,
      tipo: "caixa",
      level: "Crítico",
      title: `${formatReais(-caixa * 1e6)} em contas a pagar sem dinheiro livre em caixa`,
      description:
        "No fim do ano, o que a prefeitura já devia passou do dinheiro livre que ela tinha em caixa.",
      fonte: "SICONFI, relatório de gestão fiscal (RGF)",
    });
  }

  if (m.capag === "C" || m.capag === "D") {
    out.push({
      ...base,
      id: `${m.id}-capag`,
      tipo: "capag",
      level: m.capag === "D" ? "Crítico" : "Atenção",
      title: `Nota ${m.capag} na capacidade de pagamento`,
      description:
        "O Tesouro Nacional considera a capacidade de pagamento insuficiente para empréstimo com garantia da União.",
      fonte: "Tesouro Nacional, CAPAG",
    });
  }

  const entregas = num(m.transparencia);
  if (entregas !== null && entregas < 55) {
    out.push({
      ...base,
      id: `${m.id}-entregas`,
      tipo: "entregas",
      level: "Atenção",
      title: "Relatórios obrigatórios atrasados ou faltando",
      description: `Pontualidade das entregas ao Tesouro (RREO, RGF, DCA e MSC): ${Math.round(entregas)} de 100.`,
      fonte: "SICONFI, entregas",
    });
  }

  return out;
}

/** Todos os alertas: críticos primeiro e, dentro de cada nível, cidades mais populosas. */
export function alertasDasContas(municipios: Municipio[]): AlertaConta[] {
  return municipios
    .filter((m) => /^\d{7}$/.test(m.id))
    .flatMap(alertasDaCidade)
    .sort(
      (a, b) =>
        (a.level === "Crítico" ? 0 : 1) - (b.level === "Crítico" ? 0 : 1) ||
        b.populacao - a.populacao,
    );
}
