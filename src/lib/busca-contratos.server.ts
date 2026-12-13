import process from "node:process";

import { neon } from "@neondatabase/serverless";

import type { BuscaContratosFiltro, BuscaContratosResultado } from "./busca-contratos";

export const POR_PAGINA = 30;

/**
 * Valor fora do padrão: a marca do ETL (acima de 20% da receita do ano, ou da receita inteira em
 * concessões e PPPs) ou show acima de R$ 5 milhões, o mesmo teto da página de shows. Cachê de
 * atração nacional fica perto de R$ 1,5 mi; R$ 50 mi por um show de carnaval é erro de digitação
 * que a regra da receita não pega em cidade média.
 */
// Show de artista: tem "show" e artista/cantor/banda, e não é estrutura, fogos ou decoração de evento.
const SUSPEITO = `(c.suspeito or (c.valor > 5000000
  and o.texto ~* '\\mshows?\\M' and o.texto ~* '\\m(art[ií]stic|cantora?|banda|artista|dupla)'
  and o.texto !~* '(pirot|aqu[aá]tic|estrutura|decora|organiza[cç])'))`;

/**
 * Busca nos contratos completos das prefeituras (banco Neon, carregado pelo ETL).
 * Contrato com valor fora do padrão (ver SUSPEITO e contratos.e_suspeito no ETL) aparece na lista
 * mas fica fora do total, como nos arquivos estáticos.
 */
export async function buscarContratos(
  filtro: BuscaContratosFiltro,
): Promise<BuscaContratosResultado> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    return { disponivel: false, total: 0, valor: 0, municipios: 0, suspeitos: 0, itens: [] };
  }
  const sql = neon(url);

  const where: string[] = [];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (filtro.q) {
    // Objeto e fornecedor ficam em tabelas próprias, cada uma com seu índice GIN (texto_busca).
    // Candidatos: a busca inteira bate num dos dois campos, ou (com 2+ palavras) cada campo tem
    // alguma das palavras. Depois confere a busca no texto junto (objeto + fornecedor), como antes:
    // "asfalto silva" acha asfalto no objeto e Silva no fornecedor, e "asfalto -silva" exclui Silva.
    const q = p(filtro.q);
    const consulta = `websearch_to_tsquery('portuguese', public.f_unaccent(${q}))`;
    const palavras = `tsvector_to_array(public.texto_busca(${q}))`;
    const qualquer = `(select string_agg(quote_literal(l), ' | ')::tsquery from unnest(${palavras}) l)`;
    where.push(
      `(c.objeto_id = any(array(select o.id from objetos o where public.texto_busca(o.texto) @@ ${consulta}))
        or c.fornecedor_id = any(array(select f.id from fornecedores f where public.texto_busca(f.nome) @@ ${consulta}))
        or (c.objeto_id = any(array(select o.id from objetos o
              where cardinality(${palavras}) > 1 and public.texto_busca(o.texto) @@ ${qualquer}))
          and c.fornecedor_id = any(array(select f.id from fornecedores f
              where cardinality(${palavras}) > 1 and public.texto_busca(f.nome) @@ ${qualquer}))))
       and public.contratos_texto(o.texto, f.nome) @@ ${consulta}`,
    );
  }
  if (filtro.ni) {
    where.push(
      `c.fornecedor_id = any(array(select f.id from fornecedores f where f.ni = ${p(filtro.ni)}))`,
    );
  }
  if (filtro.ibge) where.push(`c.ibge = ${p(Number(filtro.ibge))}`);
  if (filtro.uf) where.push(`m.uf = ${p(filtro.uf)}`);
  if (filtro.ano) where.push(`c.ano = ${p(filtro.ano)}`);
  const condicao = where.length ? `where ${where.join(" and ")}` : "";
  const de = `from contratos_pncp c
    join municipios m on m.ibge = c.ibge
    join fornecedores f on f.id = c.fornecedor_id
    join objetos o on o.id = c.objeto_id`;
  const filtroParams = [...params];
  const offset = p(Math.max(0, (filtro.pagina ?? 1) - 1) * POR_PAGINA);

  const [totais, itens] = await Promise.all([
    sql.query(
      `select count(*) filter (where not ${SUSPEITO}) as total,
              coalesce(sum(c.valor) filter (where not ${SUSPEITO}), 0) as valor,
              count(distinct c.ibge) as municipios,
              count(*) filter (where ${SUSPEITO}) as suspeitos
       ${de} ${condicao}`,
      filtroParams,
    ),
    sql.query(
      // Remonta os números de controle no formato do PNCP ({órgão}-2-{seq}/{ano}).
      `select lpad(c.orgao::text, 14, '0') || '-2-' || lpad(c.seq::text, 6, '0') || '/' || c.ano_pncp as id,
              c.ibge, m.nome as municipio, m.uf, c.data_assinatura, f.ni as fornecedor_ni,
              f.nome as fornecedor_nome, f.tipo as tipo_pessoa, c.valor, k.nome as categoria,
              o.texto as objeto, ${SUSPEITO} as suspeito,
              case when c.compra_seq is not null then
                lpad(coalesce(c.compra_orgao, c.orgao)::text, 14, '0') || '-1-' || lpad(c.compra_seq::text, 6, '0') || '/' || c.compra_ano
              end as compra
       ${de}
       left join categorias k on k.id = c.categoria_id
       ${condicao}
       order by c.valor desc
       limit ${POR_PAGINA} offset ${offset}`,
      params,
    ),
  ]);
  const t = (totais[0] ?? {}) as Record<string, unknown>;
  return {
    disponivel: true,
    total: Number(t.total ?? 0),
    valor: Number(t.valor ?? 0),
    municipios: Number(t.municipios ?? 0),
    suspeitos: Number(t.suspeitos ?? 0),
    itens: (itens as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      ibge: String(r.ibge),
      municipio: String(r.municipio),
      uf: String(r.uf),
      data: r.data_assinatura
        ? new Date(r.data_assinatura as string).toISOString().slice(0, 10)
        : null,
      fornecedorNi: String(r.fornecedor_ni),
      fornecedor: String(r.fornecedor_nome),
      tipoPessoa: (r.tipo_pessoa as string | null) ?? null,
      valor: Number(r.valor),
      categoria: (r.categoria as string | null) ?? null,
      objeto: (r.objeto as string | null) ?? "",
      compra: (r.compra as string | null) ?? null,
      suspeito: Boolean(r.suspeito),
    })),
  };
}
