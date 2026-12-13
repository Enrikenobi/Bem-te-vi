"""Contratos das prefeituras publicados no PNCP: quem recebe o dinheiro de cada município.

A API de consulta não filtra por UF nem por município, então o ETL lê o país inteiro mês a mês
(cerca de 200 mil contratos por mês, 500 por página) e fica só com órgãos municipais. Cada mês é
um job do GitHub Actions; a etapa publicar junta os meses.

Privacidade: fornecedor pessoa física aparece pelo nome, com o CPF mascarado.
"""

from __future__ import annotations

import json
import logging
import re
import urllib.parse
from datetime import date

from .http import fetch_bytes

log = logging.getLogger("observa_etl")

BASE = "https://pncp.gov.br/api/consulta/v1"
TAMANHO_PAGINA = 500
TOP_CONTRATOS_MES = 20
TOP_FORNECEDORES = 15
TOP_CONTRATOS = 15


def _get(params: dict) -> dict:
    url = f"{BASE}/contratos?" + urllib.parse.urlencode(params)
    raw = fetch_bytes(url, use_cache=False, timeout=240)
    return json.loads(raw) if raw.strip() else {}


def mascarar(ni: str | None, tipo: str | None) -> str | None:
    """CPF vira ***.456.789-**; CNPJ fica inteiro (é público e identifica a empresa)."""
    if not ni:
        return None
    digitos = re.sub(r"\D", "", ni)
    if tipo == "PF" or len(digitos) == 11:
        return f"***.{digitos[3:6]}.{digitos[6:9]}-**" if len(digitos) == 11 else "***"
    return digitos


def valor(item: dict) -> float:
    return float(item.get("valorGlobal") or item.get("valorInicial") or 0.0)


def resumo_contrato(item: dict) -> dict:
    objeto = re.sub(r"\s+", " ", item.get("objetoContrato") or "").strip()
    tipo = item.get("tipoPessoa")
    return {
        "data": (item.get("dataAssinatura") or item.get("dataPublicacaoPncp") or "")[:10],
        "valor": round(valor(item), 2),
        "objeto": objeto[:240],
        "fornecedor": (item.get("nomeRazaoSocialFornecedor") or "").strip()[:120],
        "ni": mascarar(item.get("niFornecedor"), tipo),
        "categoria": (item.get("categoriaProcesso") or {}).get("nome"),
        "pncp": item.get("numeroControlePncpCompra") or item.get("numeroControlePNCP"),
        # Chave interna do fornecedor (CPF/CNPJ só dígitos): sai antes de publicar.
        "k": re.sub(r"\D", "", item.get("niFornecedor") or ""),
    }


def linha_banco(item: dict, ano: int) -> tuple | None:
    """Linha da tabela `contratos` do banco (busca completa), ou None se não é de prefeitura."""
    if (item.get("orgaoEntidade") or {}).get("esferaId") != "M":
        return None
    codigo = (item.get("unidadeOrgao") or {}).get("codigoIbge")
    v = valor(item)
    ident = item.get("numeroControlePNCP")
    if not codigo or v <= 0 or not ident:
        return None
    tipo = item.get("tipoPessoa")
    objeto = re.sub(r"\s+", " ", item.get("objetoContrato") or "").strip()
    data = (item.get("dataAssinatura") or "")[:10] or None
    return (
        ident,
        int(codigo),
        ano,
        data,
        mascarar(item.get("niFornecedor"), tipo) or "?",
        (item.get("nomeRazaoSocialFornecedor") or "?").strip()[:200],
        tipo,
        round(v, 2),
        (item.get("categoriaProcesso") or {}).get("nome"),
        objeto[:500],
        item.get("numeroControlePncpCompra"),
    )


def novo_municipio() -> dict:
    return {"valor": 0.0, "quantidade": 0, "categorias": {}, "fornecedores": {}, "maiores": []}


def acumular(agregado: dict, item: dict) -> None:
    """Soma um contrato ao município dele (só órgãos municipais e contratos com valor)."""
    if (item.get("orgaoEntidade") or {}).get("esferaId") != "M":
        return
    codigo = (item.get("unidadeOrgao") or {}).get("codigoIbge")
    v = valor(item)
    if not codigo or v <= 0:
        return
    m = agregado.setdefault(str(codigo), novo_municipio())
    m["valor"] = round(m["valor"] + v, 2)
    m["quantidade"] += 1
    cat = (item.get("categoriaProcesso") or {}).get("nome") or "Outros"
    c = m["categorias"].setdefault(cat, [0.0, 0])
    c[0] = round(c[0] + v, 2)
    c[1] += 1
    tipo = item.get("tipoPessoa")
    chave = re.sub(r"\D", "", item.get("niFornecedor") or "") or (item.get("nomeRazaoSocialFornecedor") or "?")
    f = m["fornecedores"].setdefault(chave, [(item.get("nomeRazaoSocialFornecedor") or "").strip()[:120], tipo, 0.0, 0])
    f[2] = round(f[2] + v, 2)
    f[3] += 1
    m["maiores"].append(resumo_contrato(item))
    if len(m["maiores"]) > TOP_CONTRATOS_MES * 2:
        m["maiores"] = podar(m["maiores"])


# Nenhuma prefeitura arrecada menos que isso por ano (a menor passa de R$ 20 mi). Todo contrato
# acima fica guardado, mesmo fora dos maiores do mês, para que um contrato maior que a receita
# (suspeito) sempre possa ser tirado das somas.
CANDIDATO_SUSPEITO = 10_000_000


# Contrato acima desta fração da receita anual inteira da prefeitura fica "a conferir" e fora das
# somas: no PNCP isso quase sempre é erro de digitação (ex.: aluguel de R$ 1,5 mi lançado como
# R$ 1,5 bi). Concessões e PPPs, que somam décadas de pagamentos, só saem quando passam da receita.
FRACAO_SUSPEITA = 0.2
_CONCESSAO = re.compile(r"concess|parceria p[uú]blico|\bppp\b", re.IGNORECASE)


# Show acima do teto da página de shows (pncp.VALOR_MAX_CONTRATO) também fica fora das somas, com
# ou sem receita conhecida: cachê nacional fica perto de R$ 1,5 mi, e R$ 50 mi por um show de
# carnaval passa na regra dos 20% em cidade de R$ 260 mi de receita.
VALOR_MAX_SHOW = 5_000_000
# Só show de artista: "show" + artista/cantor/banda, sem estrutura, fogos ou decoração de evento.
_SHOW = re.compile(r"\bshows?\b", re.IGNORECASE)
_ARTISTA = re.compile(r"\b(art[ií]stic|cantora?\b|banda\b|artista|dupla\b)", re.IGNORECASE)
_NAO_ARTISTA = re.compile(r"pirot|aqu[aá]tic|estrutura|decora|organiza[cç]", re.IGNORECASE)


def e_show_artista(objeto: str | None) -> bool:
    o = objeto or ""
    return bool(_SHOW.search(o) and _ARTISTA.search(o) and not _NAO_ARTISTA.search(o))


def e_suspeito(valor_contrato: float, objeto: str | None, receita_anual: float | None) -> bool:
    if valor_contrato > VALOR_MAX_SHOW and e_show_artista(objeto):
        return True
    if not receita_anual or receita_anual <= 0:
        return False
    if valor_contrato > receita_anual:
        return True
    return valor_contrato > FRACAO_SUSPEITA * receita_anual and not _CONCESSAO.search(objeto or "")


def podar(maiores: list[dict]) -> list[dict]:
    ordenados = sorted(maiores, key=lambda x: -x["valor"])
    # Fica também todo show de artista acima do teto: ele sai das somas mesmo fora dos maiores do mês.
    return ordenados[:TOP_CONTRATOS_MES] + [
        c for c in ordenados[TOP_CONTRATOS_MES:]
        if c["valor"] >= CANDIDATO_SUSPEITO or (c["valor"] > VALOR_MAX_SHOW and e_show_artista(c.get("objeto")))
    ]


def build_mes(ano: int, mes: int, *, ate: date | None = None, buscar=_get, linhas: list | None = None) -> dict:
    """-> {"ano", "mes", "lidos", "municipios": {codigoIbge: agregado}}.

    Com `linhas`, também junta nela cada contrato de prefeitura no formato da tabela do banco.
    """
    import calendar

    inicio = date(ano, mes, 1)
    fim = date(ano, mes, calendar.monthrange(ano, mes)[1])
    if ate:
        fim = min(fim, ate)
    params = {"dataInicial": inicio.strftime("%Y%m%d"), "dataFinal": fim.strftime("%Y%m%d"), "tamanhoPagina": TAMANHO_PAGINA}
    agregado: dict[str, dict] = {}
    pagina, lidos = 1, 0
    while True:
        data = buscar({**params, "pagina": pagina})
        itens = data.get("data") or []
        lidos += len(itens)
        for item in itens:
            acumular(agregado, item)
            if linhas is not None and (linha := linha_banco(item, ano)):
                linhas.append(linha)
        total = data.get("totalPaginas") or 0
        if pagina % 50 == 0:
            log.info("PNCP contratos %d-%02d: página %d de %d", ano, mes, pagina, total)
        if pagina >= total:
            break
        pagina += 1
    for m in agregado.values():
        m["maiores"] = podar(m["maiores"])
    log.info("PNCP contratos %d-%02d: %d lidos, %d municípios", ano, mes, lidos, len(agregado))
    return {"ano": ano, "mes": mes, "lidos": lidos, "municipios": agregado}


def juntar_meses(meses: list[dict]) -> dict[str, dict]:
    """Soma os meses: {codigoIbge: agregado do ano}."""
    out: dict[str, dict] = {}
    for parte in meses:
        for codigo, m in parte["municipios"].items():
            o = out.setdefault(codigo, novo_municipio())
            o["valor"] = round(o["valor"] + m["valor"], 2)
            o["quantidade"] += m["quantidade"]
            for cat, (v, q) in m["categorias"].items():
                c = o["categorias"].setdefault(cat, [0.0, 0])
                c[0], c[1] = round(c[0] + v, 2), c[1] + q
            for chave, (nome, tipo, v, q) in m["fornecedores"].items():
                f = o["fornecedores"].setdefault(chave, [nome, tipo, 0.0, 0])
                f[2], f[3] = round(f[2] + v, 2), f[3] + q
            o["maiores"].extend(m["maiores"])
    return out


def resumo_municipio(m: dict, ano: int, receita_anual: float | None) -> dict:
    """Versão publicada: totais, categorias, maiores fornecedores e maiores contratos.

    Contrato com valor acima da receita anual inteira da prefeitura quase sempre é erro de
    digitação no PNCP (como nos shows): fica listado, marcado, e fora das somas.
    """
    suspeitos = [c for c in m["maiores"] if e_suspeito(c["valor"], c.get("objeto"), receita_anual)]
    total = round(m["valor"] - sum(c["valor"] for c in suspeitos), 2)
    fornecedores = []
    for chave, (nome, tipo, v, q) in m["fornecedores"].items():
        fora = [c for c in suspeitos if c.get("k") == chave]
        v, q = v - sum(c["valor"] for c in fora), q - len(fora)
        if q > 0:
            fornecedores.append({"nome": nome, "ni": mascarar(chave, tipo), "tipo": tipo, "valor": round(v, 2), "quantidade": q})
    fornecedores.sort(key=lambda f: -f["valor"])
    categorias = {k: list(vq) for k, vq in m["categorias"].items()}
    for c in suspeitos:
        cat = categorias.get(c.get("categoria") or "Outros")
        if cat:
            cat[0], cat[1] = cat[0] - c["valor"], cat[1] - 1
    maiores = []
    for c in sorted(m["maiores"], key=lambda c: -c["valor"])[:TOP_CONTRATOS]:
        c = {k: v for k, v in c.items() if k != "k"}
        if e_suspeito(c["valor"], c.get("objeto"), receita_anual):
            c["suspeito"] = True
        maiores.append(c)
    top1 = fornecedores[0]["valor"] / total if fornecedores and total > 0 else None
    top5 = sum(f["valor"] for f in fornecedores[:5]) / total if fornecedores and total > 0 else None
    return {
        "ano": ano,
        "valor": total,
        "quantidade": m["quantidade"] - len(suspeitos),
        "fornecedoresQtd": len(fornecedores),
        "concentracaoTop1": round(top1 * 100, 1) if top1 is not None else None,
        "concentracaoTop5": round(top5 * 100, 1) if top5 is not None else None,
        "categorias": sorted(({"nome": k, "valor": round(v, 2), "quantidade": q} for k, (v, q) in categorias.items() if q > 0), key=lambda c: -c["valor"]),
        "fornecedores": fornecedores[:TOP_FORNECEDORES],
        "maiores": maiores,
    }


def fornecedores_nacionais(por_municipio: dict[str, dict], receitas: dict[str, float], limite: int = 100) -> list[dict]:
    """Quem mais recebe de prefeituras no país: soma por CNPJ, com quantas prefeituras pagaram.

    `receitas` (reais, por município) tira das somas os contratos maiores que a receita anual.
    """
    soma: dict[str, dict] = {}
    for codigo, m in por_municipio.items():
        teto = receitas.get(codigo)
        fora: dict[str, float] = {}
        for c in m["maiores"]:
            if e_suspeito(c["valor"], c.get("objeto"), teto):
                fora[c.get("k", "")] = fora.get(c.get("k", ""), 0.0) + c["valor"]
        for chave, (nome, tipo, v, q) in m["fornecedores"].items():
            if tipo == "PF" or len(chave) != 14:
                continue
            v -= fora.get(chave, 0.0)
            if v <= 0:
                continue
            f = soma.setdefault(chave, {"nome": nome, "ni": chave, "valor": 0.0, "quantidade": 0, "municipios": {}})
            f["valor"] += v
            f["quantidade"] += q
            f["municipios"][codigo] = v
    top = sorted(soma.values(), key=lambda f: -f["valor"])[:limite]
    return [
        {**{k: f[k] for k in ("nome", "ni", "quantidade")}, "valor": round(f["valor"], 2), "municipios": len(f["municipios"]),
         "principais": sorted(f["municipios"], key=lambda c: -f["municipios"][c])[:5]}
        for f in top
    ]
