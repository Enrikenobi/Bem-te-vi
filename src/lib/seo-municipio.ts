import { formatReais } from "@/lib/format";
import { municipioPathParam } from "@/lib/municipio-url";
import { SITE_URL } from "@/lib/site";

/** O mínimo do índice de cidades que o título e a descrição para o Google usam. */
export type SeoMunicipio = {
  id: string;
  nome: string;
  uf: string;
  populacao: number | null;
  exercicio: number | null;
  /** R$ milhões, como no índice. */
  receita: number | null;
  despesa: number | null;
  /** % da receita que vem da União, do estado e do Fundeb. */
  dependencia: number | null;
};

export type SeoTags = {
  title: string;
  description: string;
  url: string | null;
};

function habitantes(populacao: number) {
  if (populacao >= 1_000_000) {
    const mi = (populacao / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    return `${mi} ${populacao < 2_000_000 ? "milhão" : "milhões"} de habitantes`;
  }
  return `${populacao.toLocaleString("pt-BR")} habitantes`;
}

/**
 * Título e descrição do perfil de uma cidade, só com números do índice (dados oficiais).
 * Sem a cidade no índice, sai um texto genérico, nunca o de outra cidade.
 */
export function seoMunicipio(m: SeoMunicipio | null): SeoTags {
  if (!m) {
    return {
      title: "Município — Bem-te-vi",
      description:
        "Contas da prefeitura, quem financia a cidade, contratos e emendas, com dados públicos oficiais.",
      url: null,
    };
  }
  const nomeUf = `${m.nome} (${m.uf})`;
  const partes: string[] = [];
  partes.push(m.populacao ? `${nomeUf}, ${habitantes(m.populacao)}.` : `${nomeUf}.`);

  const temContas = m.exercicio && m.receita && m.receita > 0 && m.despesa !== null;
  if (temContas) {
    const receita = (m.receita as number) * 1e6;
    const despesa = (m.despesa as number) * 1e6;
    partes.push(
      despesa > receita
        ? `Em ${m.exercicio} a prefeitura gastou ${formatReais(despesa - receita)} a mais do que arrecadou.`
        : `Em ${m.exercicio} a prefeitura arrecadou ${formatReais(receita)} e gastou ${formatReais(despesa)}.`,
    );
  }
  if (m.dependencia !== null && Number.isFinite(m.dependencia)) {
    partes.push(
      `${Math.round(m.dependencia).toLocaleString("pt-BR")}% do dinheiro vem da União, do estado e do Fundeb.`,
    );
  }
  partes.push("Veja contas, contratos e emendas.");

  return {
    title: `${nomeUf}: contas da prefeitura — Bem-te-vi`,
    description: partes.join(" "),
    url: `${SITE_URL}/municipios/${municipioPathParam({ id: m.id, nome: m.nome })}`,
  };
}

type Indice = {
  colunas: { municipio: string[] };
  municipios: unknown[][];
};

/** Lê uma linha do índice (formato colunar de public/data/v2/indice.json). */
export function seoDoIndice(indice: Indice, id: string): SeoMunicipio | null {
  const col = indice.colunas.municipio;
  const at = (nome: string) => col.indexOf(nome);
  const linha = indice.municipios.find((row) => row[at("codigoIbge")] === id);
  if (!linha) return null;
  const num = (nome: string) => {
    const v = linha[at(nome)];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };
  return {
    id,
    nome: String(linha[at("nome")]),
    uf: String(linha[at("uf")]),
    populacao: num("populacao"),
    exercicio: num("exercicio"),
    receita: num("receita"),
    despesa: num("despesa"),
    dependencia: num("dependencia"),
  };
}
