"""Carga dos contratos completos no Postgres (Neon) para a busca do site.

Os arquivos estáticos guardam só resumos; o banco guarda todos os contratos de prefeituras,
para buscar por empresa, CNPJ ou palavra do objeto. O schema está em etl/sql/001_contratos.sql e 002_contratos_compacto.sql.
Só esta etapa usa dependência externa (psycopg), instalada no job do GitHub Actions.
"""

from __future__ import annotations

import gzip
import json
import logging
from pathlib import Path

from .contratos import FRACAO_SUSPEITA, VALOR_MAX_SHOW

log = logging.getLogger("observa_etl")

# Formato compacto (etl/sql/002_contratos_compacto.sql): objeto e fornecedor ficam uma vez só
# em tabelas próprias, e os números de controle do PNCP viram números.
_CHAVE_FORNECEDOR = "md5({p}fornecedor_ni || '|' || {p}fornecedor_nome || '|' || coalesce({p}tipo_pessoa, ''))::uuid"
_CONTROLE = r"'^\d{14}-\d-\d+/\d+$'"
CARGA_COMPACTA = (
    "insert into categorias (nome) select distinct categoria from c_tmp where categoria is not null "
    "on conflict (nome) do nothing",
    "insert into fornecedores (ni, nome, tipo) select distinct fornecedor_ni, fornecedor_nome, tipo_pessoa from c_tmp "
    "on conflict ((md5(ni || '|' || nome || '|' || coalesce(tipo, ''))::uuid)) do nothing",
    "insert into objetos (texto) select distinct coalesce(objeto, '') from c_tmp "
    "on conflict ((md5(texto)::uuid)) do nothing",
    # O mesmo contrato pode aparecer duas vezes na paginação do PNCP: fica a última versão.
    "insert into contratos_pncp (orgao, compra_orgao, ano_pncp, seq, ibge, fornecedor_id, objeto_id, compra_ano, "
    "compra_seq, data_assinatura, ano, categoria_id, valor) "
    "select distinct on (1, 3, 4) left(c.id, 14)::bigint, "
    "case when c.compra ~ " + _CONTROLE + " then nullif(left(c.compra, 14)::bigint, left(c.id, 14)::bigint) end, "
    r"(regexp_match(c.id, '/(\d+)$'))[1]::int, (regexp_match(c.id, '^\d{14}-\d-(\d+)/'))[1]::int, "
    "c.ibge, f.id, o.id, "
    "case when c.compra ~ " + _CONTROLE + r" then (regexp_match(c.compra, '/(\d+)$'))[1]::int end, "
    "case when c.compra ~ " + _CONTROLE + r" then (regexp_match(c.compra, '^\d{14}-\d-(\d+)/'))[1]::int end, "
    "c.data_assinatura, c.ano, k.id, c.valor "
    "from c_tmp c "
    "join fornecedores f on md5(f.ni || '|' || f.nome || '|' || coalesce(f.tipo, ''))::uuid = "
    + _CHAVE_FORNECEDOR.format(p="c.") + " "
    "join objetos o on md5(o.texto)::uuid = md5(coalesce(c.objeto, ''))::uuid "
    "left join categorias k on k.nome = c.categoria "
    "where c.id ~ " + _CONTROLE + " "
    "order by 1, 3, 4 "
    "on conflict (orgao, ano_pncp, seq) do update set compra_orgao = excluded.compra_orgao, ibge = excluded.ibge, "
    "fornecedor_id = excluded.fornecedor_id, objeto_id = excluded.objeto_id, compra_ano = excluded.compra_ano, "
    "compra_seq = excluded.compra_seq, data_assinatura = excluded.data_assinatura, ano = excluded.ano, "
    "categoria_id = excluded.categoria_id, valor = excluded.valor",
)

COLUNAS = ("id", "ibge", "ano", "data_assinatura", "fornecedor_ni", "fornecedor_nome", "tipo_pessoa", "valor", "categoria", "objeto", "compra")


def gravar_linhas(caminho: Path, linhas: list[tuple]) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(caminho, "wt", encoding="utf-8") as f:
        for linha in linhas:
            f.write(json.dumps(linha, ensure_ascii=False) + "\n")
    log.info("Banco: %d contratos gravados em %s", len(linhas), caminho)


def ler_linhas(caminho: Path):
    with gzip.open(caminho, "rt", encoding="utf-8") as f:
        for texto in f:
            if texto.strip():
                yield tuple(json.loads(texto))


def linhas_municipios(base: dict, partes: list[dict], ano: int | None) -> list[tuple]:
    from .build import receitas_do_ano

    receitas = receitas_do_ano(partes, ano)
    return [(int(m["codigo"]), m["nome"], m["uf"], receitas.get(m["codigo"])) for m in base["municipios"]]


def carregar(url: str, arquivos: list[Path], municipios: list[tuple] | None) -> None:
    import psycopg

    with psycopg.connect(url, autocommit=False) as conn:
        with conn.cursor() as cur:
            if municipios:
                cur.execute("create temp table m_tmp (like municipios) on commit drop")
                with cur.copy("copy m_tmp (ibge, nome, uf, receita) from stdin") as cp:
                    for linha in municipios:
                        cp.write_row(linha)
                cur.execute(
                    "insert into municipios select * from m_tmp on conflict (ibge) do update "
                    "set nome = excluded.nome, uf = excluded.uf, receita = coalesce(excluded.receita, municipios.receita)"
                )
                log.info("Banco: %d municípios", len(municipios))
            for arquivo in arquivos:
                cur.execute(
                    "create temp table c_tmp (id text, ibge integer, ano smallint, data_assinatura date, "
                    "fornecedor_ni text, fornecedor_nome text, tipo_pessoa text, valor numeric(16, 2), "
                    "categoria text, objeto text, compra text) on commit drop"
                )
                n = 0
                with cur.copy(f"copy c_tmp ({', '.join(COLUNAS)}) from stdin") as cp:
                    for linha in ler_linhas(arquivo):
                        cp.write_row(linha)
                        n += 1
                for comando in CARGA_COMPACTA:
                    cur.execute(comando)
                conn.commit()
                log.info("Banco: %s com %d contratos", arquivo.name, n)
            # Mesma regra de contratos.e_suspeito: maior que a receita do ano, ou mais de 20% dela
            # sem ser concessão/PPP, ou show de artista acima de R$ 5 mi. Quase sempre é erro de
            # digitação no PNCP.
            regra = (
                "((m.receita is not null and (c.valor > m.receita or (c.valor > %(fracao)s * m.receita "
                "and o.texto !~* 'concess|parceria p[uú]blico|\\mppp\\M'))) "
                "or (c.valor > %(show)s and o.texto ~* '\\mshows?\\M' "
                "and o.texto ~* '\\m(art[ií]stic|cantora?|banda|artista|dupla)' "
                "and o.texto !~* '(pirot|aqu[aá]tic|estrutura|decora|organiza[cç])'))"
            )
            cur.execute(
                f"update contratos_pncp c set suspeito = {regra} from municipios m, objetos o "
                f"where m.ibge = c.ibge and o.id = c.objeto_id and c.suspeito is distinct from {regra}",
                {"fracao": FRACAO_SUSPEITA, "show": VALOR_MAX_SHOW},
            )
            log.info("Banco: %d contratos com marca de suspeito atualizada", cur.rowcount)
            cur.execute("select count(*), pg_size_pretty(pg_database_size(current_database())) from contratos_pncp")
            total, tamanho = cur.fetchone()
            log.info("Banco: %d contratos no total, banco com %s", total, tamanho)
        conn.commit()
