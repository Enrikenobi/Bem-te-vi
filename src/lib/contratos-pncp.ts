// Contratos da prefeitura no PNCP: frases e links. Funções puras, testadas em contratos-pncp.test.ts.

import type {
  Candidatura,
  FichaFornecedor,
  Sancao,
  SinaisMunicipio,
  SinalContrato,
  VinculoServidor,
} from "@/lib/api/contracts-sinais";

/** "02362976000130-1-000023/2025" (compra) -> página no PNCP. */
export function linkCompraPncp(numeroControle?: string | null) {
  const m = numeroControle?.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (!m) return null;
  return `https://pncp.gov.br/app/editais/${m[1]}/${m[3]}/${Number(m[2])}`;
}

/** "04274064000131-2-000002/2025" (contrato) -> página do contrato no PNCP, com o valor contratado. */
export function linkContratoPncp(numeroControle?: string | null) {
  const m = numeroControle?.match(/^(\d{14})-2-(\d+)\/(\d{4})$/);
  if (!m) return null;
  return `https://pncp.gov.br/app/contratos/${m[1]}/${m[3]}/${Number(m[2])}`;
}

/**
 * Sinais de um contrato da lista de maiores. O arquivo de sinais sai na mesma ordem da lista,
 * então a posição decide (a mesma contratação pode ter vários contratos de mesmo valor); sem
 * posição, ou se a posição não bate, procura pela contratação, o valor e o fornecedor.
 */
export function sinaisDoContrato(
  sinais: SinaisMunicipio | null | undefined,
  contrato: { pncp?: string | null; valor: number; ni?: string | null },
  posicao?: number,
): SinalContrato | null {
  if (!sinais || !contrato.pncp) return null;
  const bate = (s: SinalContrato) =>
    s.pncp === contrato.pncp &&
    s.valor === contrato.valor &&
    (!s.ni || !contrato.ni || s.ni === contrato.ni);
  const naPosicao = posicao != null ? sinais.contratos[posicao] : undefined;
  if (naPosicao && bate(naPosicao)) return naPosicao;
  return sinais.contratos.find(bate) ?? null;
}

export type Etiqueta = {
  chave: string;
  rotulo: string;
  explicacao: string;
  normal: string;
  fonte: string;
};

const FONTE_PNCP = "declaração da prefeitura no PNCP";

/** Etiquetas factuais de um contrato. Nunca afirmam irregularidade: dizem o que foi declarado. */
export function etiquetasContrato(s: SinalContrato | null | undefined): Etiqueta[] {
  if (!s) return [];
  const out: Etiqueta[] = [];
  if (s.semLicitacao) {
    const tipo = s.modalidade === "Inexigibilidade" ? "inexigibilidade" : "dispensa";
    out.push({
      chave: "sem-licitacao",
      rotulo: s.motivo ? `Sem licitação · ${s.motivo}` : "Sem licitação",
      explicacao: `A prefeitura contratou por ${tipo} de licitação${
        s.lei ? `, citando ${s.lei}` : ""
      }.`,
      normal:
        tipo === "inexigibilidade"
          ? "A lei permite não licitar quando não há competição possível, como fornecedor exclusivo ou artista."
          : "A lei permite dispensar a licitação em casos como emergência, calamidade ou compras de valor baixo.",
      fonte: FONTE_PNCP,
    });
  }
  if (s.sigilo) {
    out.push({
      chave: "sigilo",
      rotulo: "Orçamento sigiloso",
      explicacao: `A prefeitura marcou a contratação como ${
        s.sigilo === "total" ? "totalmente" : "parcialmente"
      } sigilosa no PNCP. O valor do contrato é público; o que fica oculto é a estimativa de preço feita antes da contratação.`,
      normal:
        "A Lei 14.133 (art. 24) permite manter o orçamento estimado em sigilo até o fim da disputa, para não orientar os preços das propostas.",
      fonte: FONTE_PNCP,
    });
  }
  return out;
}

/** Resumo da cidade: quanto foi contratado sem licitação no ano (contagem mínima). */
export function fraseSemLicitacao(sinais: SinaisMunicipio | null | undefined) {
  const sem = sinais?.semLicitacao;
  const total = sinais?.total;
  if (!sem || !total || total.quantidade === 0 || sem.quantidade === 0) return null;
  const n = (v: number) => v.toLocaleString("pt-BR");
  const pct = total.valor > 0 ? Math.round((sem.valor / total.valor) * 100) : null;
  const partes = [
    sem.dispensa.quantidade > 0 && `${n(sem.dispensa.quantidade)} por dispensa`,
    sem.inexigibilidade.quantidade > 0 &&
      `${n(sem.inexigibilidade.quantidade)} por inexigibilidade`,
  ].filter(Boolean);
  return `Pelo menos ${n(sem.quantidade)} dos ${n(total.quantidade)} contratos de ${
    sinais!.ano
  } saíram sem licitação (${partes.join(" e ")})${
    pct != null ? `, somando ${pct}% do valor contratado` : ""
  }.`;
}

/** CNPJ só dígitos -> 00.000.000/0000-00; CPF já vem mascarado do ETL. */
export function formatarDocumento(ni?: string | null) {
  if (!ni) return "";
  if (/^\d{14}$/.test(ni)) {
    return ni.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  }
  return ni;
}

/** Leitura da concentração: quanto do dinheiro foi para o maior fornecedor. */
export function fraseConcentracao(top1: number | null, top5: number | null, fornecedores: number) {
  if (top1 == null) return null;
  const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
  const base = `O maior fornecedor ficou com ${pct(top1)} do valor`;
  if (fornecedores === 1) return "Um único fornecedor ficou com todo o valor contratado.";
  const cinco = top5 != null && fornecedores > 5 ? ` e os cinco maiores com ${pct(top5)}` : "";
  const alerta =
    top1 >= 50
      ? " Mais da metade do dinheiro foi para uma única empresa ou pessoa."
      : top5 != null && top5 >= 80 && fornecedores > 10
        ? " Poucos fornecedores concentram quase tudo."
        : top1 >= 30
          ? " Um só fornecedor ficou com 30% ou mais do dinheiro."
          : "";
  return `${base}${cinco}, entre ${fornecedores.toLocaleString("pt-BR")} fornecedores.${alerta}`;
}

// --------------------------------------------------------------------------- fornecedores
// Mesmos limites do ETL (etl/observa_etl/fornecedores.py), aprovados na proposta de 11/12/2026.

export const DIAS_EMPRESA_NOVA = 183;
export const VEZES_CAPITAL = 10;

const dataBr = (iso?: string | null) =>
  iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";
const reais = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Sanções em vigor numa data (início <= dia <= fim; sem fim = sem prazo). */
export function sancoesNaData(sancoes: Sancao[], dia?: string | null) {
  if (!dia) return [];
  const d = dia.slice(0, 10);
  return sancoes.filter((s) => s.inicio && s.inicio <= d && (!s.fim || d <= s.fim));
}

/** Dias entre a abertura da empresa e a data do contrato (null sem as duas datas). */
export function diasDeEmpresa(abertura?: string | null, dia?: string | null) {
  if (!abertura || !dia) return null;
  const ms = Date.parse(dia.slice(0, 10)) - Date.parse(abertura);
  return Number.isFinite(ms) ? Math.round(ms / 86_400_000) : null;
}

/** "Vereador em Manacapuru (AM), 2024, eleito". */
export function textoCandidatura(c: Candidatura) {
  const lugar = c.municipio ? `${c.municipio} (${c.uf})` : c.uf;
  return `${c.cargo} em ${lugar}, ${c.ano}${c.eleito ? ", eleito" : ", não eleito"}`;
}

/** Como o nome foi casado: nunca afirma que é a mesma pessoa. */
export function comoCasou(c: Candidatura) {
  return c.cpfConfere
    ? "mesmo nome e mesmos 6 dígitos do CPF que a Receita publica"
    : "mesmo nome; o TSE não publica o CPF desta eleição";
}

const mesAno = (aaaamm: string) =>
  aaaamm.length === 6 ? `${aaaamm.slice(4)}/${aaaamm.slice(0, 4)}` : aaaamm;

/** "Secretario de obras (comissionados) na Prefeitura de X, de 02/2025 a 07/2025". */
export function textoVinculo(v: VinculoServidor) {
  const periodo = v.de === v.ate ? `em ${mesAno(v.de)}` : `de ${mesAno(v.de)} a ${mesAno(v.ate)}`;
  return `${v.cargo} (${v.vinculo.toLowerCase()}) em ${v.orgao}, ${periodo}`;
}

/** Etiquetas de um contrato a partir do cadastro do fornecedor (Receita, CEIS/CNEP, TSE). */
export function etiquetasFornecedor(
  contrato: { data?: string | null; valor: number },
  f: FichaFornecedor | null | undefined,
): Etiqueta[] {
  if (!f) return [];
  const out: Etiqueta[] = [];
  const vigentes = sancoesNaData(f.sancoes, contrato.data);
  if (vigentes.length > 0) {
    const s = vigentes[0];
    out.push({
      chave: "sancao",
      rotulo: "Sanção em vigor na data",
      explicacao: `Na data do contrato, a empresa constava no ${s.cadastro} com "${s.categoria}", aplicada por ${s.orgao}${
        s.inicio ? ` a partir de ${dataBr(s.inicio)}` : ""
      }${s.fim ? ` até ${dataBr(s.fim)}` : ", sem data de fim"}.${
        s.abrangencia && s.abrangencia !== "Sem Informação"
          ? ` Abrangência informada: ${s.abrangencia.toLowerCase()}.`
          : ""
      }`,
      normal:
        "Algumas sanções valem só para o órgão que puniu ou para outra esfera de governo; a abrangência está no registro da CGU.",
      fonte: "CEIS e CNEP da CGU (Portal da Transparência)",
    });
  }
  const dias = diasDeEmpresa(f.abertura, contrato.data);
  if (dias != null && dias >= 0 && dias <= DIAS_EMPRESA_NOVA) {
    out.push({
      chave: "empresa-nova",
      rotulo: "Empresa aberta pouco antes",
      explicacao: `A empresa foi aberta em ${dataBr(f.abertura)}, ${
        dias < 31 ? `${dias} dias` : `cerca de ${Math.round(dias / 30)} meses`
      } antes deste contrato.`,
      normal:
        "Empresas novas podem vencer contratos de forma legítima, e às vezes uma empresa antiga é reaberta com novo CNPJ.",
      fonte: "cadastro do CNPJ na Receita Federal",
    });
  }
  if (f.capital && f.capital > 0 && contrato.valor > VEZES_CAPITAL * f.capital) {
    out.push({
      chave: "capital",
      rotulo: "Contrato muito maior que o capital",
      explicacao: `O contrato vale ${Math.floor(contrato.valor / f.capital).toLocaleString(
        "pt-BR",
      )} vezes o capital social declarado pela empresa (${reais(f.capital)}).`,
      normal:
        "Capital social baixo é comum e legal; ele não mede o faturamento nem a capacidade da empresa.",
      fonte: "cadastro do CNPJ na Receita Federal",
    });
  }
  const socios = f.socios.filter((s) => s.candidaturas?.length);
  if (socios.length > 0) {
    const s = socios[0];
    const c = s.candidaturas![0];
    out.push({
      chave: "socio-candidato",
      rotulo: "Sócio com nome de candidato",
      explicacao: `O sócio ${s.nome} tem ${comoCasou(c)} de um candidato: ${textoCandidatura(c)}${
        socios.length > 1 ? `. Outros ${socios.length - 1} sócios também aparecem.` : "."
      }`,
      normal:
        "Ser sócio de empresa e ter sido candidato não é proibido. As restrições valem para quem tem cargo ou mandato ligado à prefeitura que contrata, e nome igual pode ser outra pessoa.",
      fonte: "quadro de sócios da Receita Federal e candidaturas do TSE",
    });
  }
  const servidores = f.socios.filter((s) => s.servidor?.some((v) => v.mesmaCidade));
  if (servidores.length > 0) {
    const s = servidores[0];
    const v = s.servidor!.find((x) => x.mesmaCidade)!;
    out.push({
      chave: "socio-servidor",
      rotulo: "Sócio na folha da cidade",
      explicacao: `O sócio ${s.nome} tem o mesmo nome e os mesmos 6 dígitos do CPF de uma pessoa na folha de pagamento desta cidade: ${textoVinculo(v)}.`,
      normal:
        "A Lei 14.133 (arts. 9º e 14) restringe contratar empresa de quem trabalha no órgão contratante, mas há exceções e cargos fora dessa regra, e o vínculo pode ser em outro órgão da cidade. Só o processo da contratação mostra se havia impedimento.",
      fonte: "quadro de sócios da Receita Federal e folha dos municípios publicada pelo TCE-PB",
    });
  }
  return out;
}

/** Resumo da cidade: quantos dos fornecedores listados têm cada sinal (contagem, sem nota). */
export function resumoFornecedores(fichas: Record<string, FichaFornecedor>, hoje: string) {
  const lista = Object.values(fichas);
  return {
    total: lista.length,
    sancaoHoje: lista.filter((f) => sancoesNaData(f.sancoes, hoje).length > 0).length,
    socioCandidato: lista.filter((f) => f.socios.some((s) => s.candidaturas?.length)).length,
    socioServidor: lista.filter((f) => f.socios.some((s) => s.servidor?.some((v) => v.mesmaCidade)))
      .length,
    inativas: lista.filter((f) => f.situacao && f.situacao !== "ativa").length,
  };
}
