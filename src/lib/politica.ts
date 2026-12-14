import type { PoliticaMunicipio } from "@/lib/api/contracts-politica";
import { formatReais } from "@/lib/format";

type Pares = NonNullable<PoliticaMunicipio["camara"]["pares"]>;
type Comparacao = NonNullable<Pares["porHabitante"]>;

export const pct1 = (v: number | null | undefined) =>
  v == null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export const reaisCheio = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** "R$ 1.234" por habitante contra a mediana do grupo, em linguagem simples. */
export function fraseComparacao(
  c: Comparacao | undefined,
  faixa: string | null,
  unidade: "reais" | "reaisCurto" | "pct",
) {
  if (!c || c.n < 5) return null;
  const fmt = unidade === "reais" ? reaisCheio : unidade === "reaisCurto" ? formatReais : pct1;
  const razao = c.mediana > 0 ? c.valor / c.mediana : null;
  const grupo = faixa ? `cidades de ${faixa.toLowerCase()} habitantes` : "cidades do mesmo porte";
  let leitura: string;
  if (razao === null) leitura = "";
  else if (razao >= 1.5)
    leitura = `${razao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} vezes a mediana`;
  else if (razao >= 1.1) leitura = "acima da mediana";
  else if (razao <= 0.67) leitura = "bem abaixo da mediana";
  else if (razao <= 0.9) leitura = "abaixo da mediana";
  else leitura = "perto da mediana";
  return `${leitura ? `${leitura[0].toUpperCase()}${leitura.slice(1)}: ` : ""}a mediana das ${c.n.toLocaleString("pt-BR")} ${grupo} é ${fmt(c.mediana)}.`;
}

/** Severidade só para custo bem acima dos pares ou pessoal acima do limite da LRF. */
export function alertaCamara(dados: PoliticaMunicipio["camara"]) {
  const alertas: string[] = [];
  const rgf = dados.rgf;
  if (rgf?.pessoalPct != null && rgf.pessoalPct > rgf.limitePct) {
    alertas.push(
      `A folha da câmara passou do limite da Lei de Responsabilidade Fiscal: ${pct1(rgf.pessoalPct)} da receita corrente líquida, para um teto de ${pct1(rgf.limitePct)}.`,
    );
  }
  const ultimo = dados.serie.at(-1);
  if (ultimo?.pctReceitaPropria != null && ultimo.pctReceitaPropria >= 100) {
    alertas.push(
      `Em ${ultimo.exercicio}, a câmara custou ${formatReais(ultimo.despesa)}, mais do que tudo o que a prefeitura arrecadou com impostos e taxas próprios.`,
    );
  }
  return alertas;
}

type Exercicio = NonNullable<NonNullable<PoliticaMunicipio["governo"]>["exercicio"]>;

const RESULTADO: Record<string, string> = {
  eleito: "e foi eleito",
  "não eleito": "e não foi eleito",
  suplente: "e ficou como suplente",
  "2º turno": "e foi ao 2º turno",
};

function dataBR(iso: string) {
  const [a, m, d] = iso.split("-");
  return d && m && a ? `${d}/${m}/${a}` : iso;
}

/** Por que o eleito não governa mais, numa frase. */
export function fraseSaida(ex: Exercicio) {
  const base = motivoSaida(ex);
  const c = ex.candidatura;
  if (ex.motivo === "renuncia-eleicao" || !c) return base;
  const cargo = c.uf && c.uf !== "BR" ? `${c.cargo} (${c.uf})` : c.cargo;
  const resultado = RESULTADO[c.resultado] ?? "";
  return `${base} Depois disputou ${cargo} em ${c.ano}${resultado ? ` ${resultado}` : ""}.`;
}

function motivoSaida(ex: Exercicio) {
  const quem = ex.saiu?.nomeUrna ?? "O prefeito eleito";
  const quando = ex.data ? (ex.dataPrazo ? `até ${dataBR(ex.data)}` : `em ${dataBR(ex.data)}`) : "";
  switch (ex.motivo) {
    case "renuncia-eleicao": {
      const c = ex.candidatura;
      if (!c) return `${quem} renunciou ${quando} para disputar outro cargo.`.replace("  ", " ");
      const cargo = c.uf && c.uf !== "BR" ? `${c.cargo} (${c.uf})` : c.cargo;
      const resultado = RESULTADO[c.resultado] ?? "";
      return `${quem} deixou a prefeitura ${quando}, prazo legal para disputar ${cargo} em ${c.ano}${resultado ? `, ${resultado}` : ""}.`;
    }
    case "morte":
      return `${quem} morreu ${quando}.`;
    case "cassacao":
      return `${quem} teve o mandato cassado ${quando}.`;
    case "afastamento":
      return `${quem} foi afastado do cargo ${quando}.`;
    case "renuncia":
      return `${quem} renunciou ${quando}.`;
    default:
      return `${quem} deixou o cargo ${quando}.`;
  }
}

export function papelEmExercicio(papel: string, eleicao: number, feminino: boolean) {
  if (papel === "vice")
    return `${feminino ? "Vice-prefeita eleita" : "Vice-prefeito eleito"} em ${eleicao}`;
  if (papel === "presidente-camara") return "Presidente da Câmara Municipal";
  return null;
}
