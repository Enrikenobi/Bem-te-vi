"""PNCP (Portal Nacional de Contratações Públicas): contratações de shows e artistas pelas prefeituras.

Usa a API pública de consulta (sem chave). Contratação de artista é feita por inexigibilidade
(modalidade 9) com base no art. 74, II da Lei 14.133/2021 (amparo legal 7). Contratações sob outro
amparo entram quando o objeto fala claramente de show ou apresentação artística.

Cobertura: só aparece o que a prefeitura publicou no PNCP. Municípios com até 20 mil habitantes
têm até 2027 para publicar tudo lá, então a ausência de contrato não prova ausência de gasto.
"""

from __future__ import annotations

import calendar
import json
import logging
import re
import urllib.parse
from datetime import date

from .http import fetch_bytes

log = logging.getLogger("observa_etl")

BASE = "https://pncp.gov.br/api/consulta/v1"
MODALIDADE_INEXIGIBILIDADE = 9
AMPARO_ARTISTA = 7  # Lei 14.133/2021, Art. 74, II: profissional do setor artístico
TAMANHO_PAGINA = 50

SHOW_RE = re.compile(
    r"\b(shows?|apresenta[cç](?:[aã]o|[oõ]es) (?:art[ií]stic|musica)\w*|atra[cç](?:[aã]o|[oõ]es) art[ií]stic\w*"
    r"|banda|cantor[a]?|dupla sertaneja|artistas?|m[uú]sico|dj)\b",
    re.I,
)
# Inexigibilidade art. 74, II também cobre palestrantes, peças e oficinas: o filtro de show fica
# para separar shows de outras contratações artísticas quando o objeto não diz nada de música.
NAO_SHOW_RE = re.compile(r"\b(palestra|palestrante|curso|oficina|capacita[cç][aã]o|treinamento|livro|software)\b", re.I)
# Fora sempre, mesmo com a palavra "show": obra de arte e patrocínio de evento ("Boat Show").
FORA_RE = re.compile(r"\b(artista pl[aá]stic\w*|monumento|busto|escultur\w*|est[aá]tua|patroc[ií]nio)", re.I)

# Cachê de uma atração nacional fica em torno de R$ 1,5 mi. Acima de R$ 5 mi num só contrato o
# valor quase sempre foi digitado errado no PNCP (ex.: R$ 150 mi por um show); fica listado,
# marcado, e fora das somas.
VALOR_MAX_CONTRATO = 5_000_000


def _get(path: str, params: dict) -> dict:
    url = f"{BASE}/{path}?" + urllib.parse.urlencode(params)
    raw = fetch_bytes(url, use_cache=False, timeout=180)
    return json.loads(raw) if raw.strip() else {}


def meses(ano: int, ate: date | None = None):
    ate = ate or date.today()
    for mes in range(1, 13):
        inicio = date(ano, mes, 1)
        if inicio > ate:
            break
        fim = date(ano, mes, calendar.monthrange(ano, mes)[1])
        yield inicio, min(fim, ate)


def fetch_inexigibilidades(uf: str, inicio: date, fim: date) -> list[dict]:
    params = {
        "dataInicial": inicio.strftime("%Y%m%d"),
        "dataFinal": fim.strftime("%Y%m%d"),
        "codigoModalidadeContratacao": MODALIDADE_INEXIGIBILIDADE,
        "uf": uf,
        "tamanhoPagina": TAMANHO_PAGINA,
    }
    itens: list[dict] = []
    pagina = 1
    while True:
        data = _get("contratacoes/publicacao", {**params, "pagina": pagina})
        itens.extend(data.get("data") or [])
        if pagina >= (data.get("totalPaginas") or 0):
            return itens
        pagina += 1


def eh_show(item: dict) -> bool:
    """Prefeitura (esfera municipal, Executivo) contratando artista para apresentação."""
    orgao = item.get("orgaoEntidade") or {}
    if orgao.get("esferaId") != "M":
        return False
    objeto = item.get("objetoCompra") or ""
    amparo = (item.get("amparoLegal") or {}).get("codigo")
    if FORA_RE.search(objeto):
        return False
    if NAO_SHOW_RE.search(objeto) and not re.search(r"\bshows?\b", objeto, re.I):
        return False
    return (amparo == AMPARO_ARTISTA and bool(SHOW_RE.search(objeto))) or bool(re.search(r"\bshows?\b", objeto, re.I))


def valor(item: dict) -> float:
    return float(item.get("valorTotalHomologado") or item.get("valorTotalEstimado") or 0.0)


def resumo_item(item: dict) -> dict:
    data = (item.get("dataPublicacaoPncp") or "")[:10]
    objeto = re.sub(r"\s+", " ", item.get("objetoCompra") or "").strip()
    return {
        "data": data,
        "valor": round(valor(item), 2),
        "objeto": objeto[:240],
        "orgao": (item.get("orgaoEntidade") or {}).get("razaoSocial"),
        "pncp": item.get("numeroControlePNCP"),
    }


def revisar(contratos: list[dict]) -> list[dict]:
    """Aplica as regras atuais a contratos já guardados: tira o que não é show e marca valor fora do padrão."""
    out = []
    for c in contratos:
        if FORA_RE.search(c.get("objeto") or ""):
            continue
        c = {k: v for k, v in c.items() if k != "suspeito"}
        if c["valor"] > VALOR_MAX_CONTRATO:
            c["suspeito"] = True
        out.append(c)
    return out


def contratos_de_show(itens: list[dict]):
    """(código IBGE, contrato resumido) das contratações que são show e têm cidade e valor."""
    for item in itens:
        codigo = (item.get("unidadeOrgao") or {}).get("codigoIbge")
        if eh_show(item) and codigo and valor(item):
            yield str(codigo), resumo_item(item)


def ordenar(contratos: list[dict]) -> list[dict]:
    return sorted(revisar(contratos), key=lambda c: (c["data"], -c["valor"]))


def build_shows_uf(uf: str, anos: list[int], cache: dict[str, dict] | None = None, *, ate: date | None = None) -> dict:
    """-> {"uf", "anos", "municipios": {codigoIbge: [contrato...]}}.

    Anos fechados presentes em `cache` (publicação anterior) não são buscados de novo.
    """
    ate = ate or date.today()
    cache = cache or {}
    anos_cache = set(cache.get("anos") or [])
    municipios: dict[str, list[dict]] = {}
    for codigo, contratos in (cache.get("municipios") or {}).items():
        antigos = [c for c in contratos if int(c["data"][:4]) in anos_cache and int(c["data"][:4]) < ate.year - 1]
        if antigos:
            municipios[codigo] = antigos
    buscados = 0
    for ano in anos:
        if ano in anos_cache and ano < ate.year - 1:
            continue
        for inicio, fim in meses(ano, ate):
            itens = fetch_inexigibilidades(uf, inicio, fim)
            buscados += len(itens)
            for codigo, contrato in contratos_de_show(itens):
                municipios.setdefault(codigo, []).append(contrato)
        log.info("PNCP %s %s: %d inexigibilidades lidas até agora", uf, ano, buscados)
    for codigo in list(municipios):
        municipios[codigo] = ordenar(municipios[codigo])
    return {"uf": uf, "anos": anos, "municipios": municipios}


def totais_por_ano(contratos: list[dict]) -> dict[int, dict]:
    out: dict[int, dict] = {}
    for c in contratos:
        if c.get("suspeito"):
            continue
        ano = int(c["data"][:4])
        t = out.setdefault(ano, {"valor": 0.0, "quantidade": 0})
        t["valor"] = round(t["valor"] + c["valor"], 2)
        t["quantidade"] += 1
    return out


def detalhe_shows(contratos: list[dict]) -> dict:
    """Bloco `shows` do arquivo da cidade: totais por ano e os 50 maiores contratos."""
    return {
        "totais": [{"ano": a, **t} for a, t in sorted(totais_por_ano(contratos).items())],
        "contratos": sorted(contratos, key=lambda c: -c["valor"])[:50],
    }


def recentes(shows_por_uf: list[dict], nomes: dict[str, str], hoje: date, *, por_uf: int = 40) -> dict:
    """shows-recentes.json: as últimas contratações publicadas em cada UF, da mais nova para a mais antiga."""
    contratos = []
    for parte in shows_por_uf:
        da_uf = [
            {"codigoIbge": codigo, "municipio": nomes[codigo], "uf": parte["uf"], **c}
            for codigo, lista in parte["municipios"].items() if codigo in nomes
            for c in lista
        ]
        contratos += sorted(da_uf, key=_mais_novo)[:por_uf]
    return {"versao": 1, "atualizadoEm": hoje.isoformat(), "porUf": por_uf, "contratos": sorted(contratos, key=_mais_novo)}


def _mais_novo(c: dict) -> tuple:
    return (-date.fromisoformat(c["data"]).toordinal(), -c["valor"], c["pncp"] or "")
