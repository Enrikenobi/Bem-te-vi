"""DATASUS TabNet: óbitos infantis (SIM) e nascidos vivos (SINASC) por município de residência.

O TabNet só responde por http e devolve uma tabela em texto (formato "prn", separado por ";").
A taxa de mortalidade infantil é óbitos de menores de 1 ano por mil nascidos vivos. Para cidade
pequena um ano só oscila muito (2 óbitos em 100 nascimentos viram 20 por mil), por isso o ETL
publica também a taxa dos últimos 3 anos somados.
"""

from __future__ import annotations

import html
import logging
import re
import urllib.parse
import urllib.request

log = logging.getLogger("observa_etl")

TABNET = "http://tabnet.datasus.gov.br/cgi"
USER_AGENT = "bem-te-vi-etl/1.0 (+https://github.com/Enrikenobi/bem-te-vi)"
FONTES = {
    # def, prefixo do arquivo por ano, incremento (por residência)
    "obitos_infantis": ("sim/cnv/inf10br.def", "infbr", "Óbitos_p/Residênc"),
    "nascidos_vivos": ("sinasc/cnv/nvbr.def", "nvbr", "Nascim_p/resid.mãe"),
}


def _abrir(url: str, data: bytes | None = None, timeout: int = 300) -> str:
    req = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("latin-1")


def filtros(form_html: str) -> list[str]:
    """Nomes dos filtros (selects que começam com S) do formulário."""
    return re.findall(r'<select[^>]*name="(S[^"]+)"', form_html, re.I)


def anos_disponiveis(form_html: str, prefixo: str) -> list[int]:
    return sorted({2000 + int(a) for a in re.findall(rf'value="{prefixo}(\d\d)\.dbf"', form_html, re.I)})


def corpo(nomes_filtros: list[str], incremento: str, arquivo: str) -> bytes:
    campos = [("Linha", "Município"), ("Coluna", "--Não-Ativa--"), ("Incremento", incremento), ("Arquivos", arquivo)]
    campos += [(n, "TODAS_AS_CATEGORIAS__") for n in nomes_filtros]
    campos += [("formato", "prn"), ("mostre", "Mostra")]
    return urllib.parse.urlencode(campos, encoding="latin-1").encode("ascii")


def ler_prn(resposta: str) -> dict[str, int]:
    """Tabela "prn" -> {código IBGE de 6 dígitos: valor}."""
    m = re.search(r"<PRE>(.*?)</PRE>", resposta, re.S | re.I)
    texto = html.unescape(m.group(1) if m else resposta)
    out: dict[str, int] = {}
    for linha in texto.splitlines():
        partes = [p.strip().strip('"') for p in linha.split(";")]
        if len(partes) < 2:
            continue
        cod = re.match(r"(\d{6})\s", partes[0])
        valor = partes[-1].replace(".", "")
        if cod and valor.isdigit():
            out[cod.group(1)] = int(valor)
    return out


# Óbitos infantis têm ~3.900 municípios com linha por ano e nascidos vivos ~5.570.
MINIMO_MUNICIPIOS = 1000


def buscar(serie: str, ano: int) -> dict[str, int]:
    definicao, prefixo, incremento = FONTES[serie]
    form = _abrir(f"{TABNET}/deftohtm.exe?{definicao}")
    arquivo = f"{prefixo}{ano % 100:02d}.dbf"
    resp = _abrir(f"{TABNET}/tabcgi.exe?{definicao}", corpo(filtros(form), incremento, arquivo))
    dados = ler_prn(resp)
    log.info("TabNet %s %s: %d municípios", serie, ano, len(dados))
    if len(dados) < MINIMO_MUNICIPIOS:
        # Página de erro com HTTP 200 ou tabela vazia: falha para a publicação usar o saude.json anterior.
        raise RuntimeError(f"TabNet {serie} {ano}: só {len(dados)} municípios na resposta")
    return dados


def anos_consolidados(hoje_ano: int) -> list[int]:
    """SIM e SINASC fecham cerca de dois anos depois: em 2026, 2024 é o último ano consolidado."""
    ultimo = hoje_ano - 2
    return [ultimo - 2, ultimo - 1, ultimo]


def build_saude(anos: list[int], preliminares: list[int], buscar_fn=buscar) -> dict:
    """-> {"anos", "preliminares", "municipios": {codigo6: {ano: [obitos, nascidos]}}}.

    Município sem linha de óbitos no ano teve zero óbitos infantis (o TabNet omite linhas zeradas).
    """
    municipios: dict[str, dict[str, list[int]]] = {}
    publicados_preliminares = []
    for ano in [*anos, *preliminares]:
        try:
            obitos = buscar_fn("obitos_infantis", ano)
            nascidos = buscar_fn("nascidos_vivos", ano)
        except Exception:
            if ano not in preliminares:
                raise
            log.warning("TabNet: ano preliminar %s indisponível; segue sem ele", ano, exc_info=True)
            continue
        if ano in preliminares:
            publicados_preliminares.append(ano)
        for cod, nv in nascidos.items():
            municipios.setdefault(cod, {})[str(ano)] = [obitos.get(cod, 0), nv]
    return {"anos": anos, "preliminares": publicados_preliminares, "municipios": municipios}


def taxa(obitos: int, nascidos: int) -> float | None:
    return round(obitos / nascidos * 1000, 1) if nascidos else None


def periodo(anos: list[int]) -> str | None:
    if not anos:
        return None
    return str(anos[0]) if anos[0] == anos[-1] else f"{anos[0]}–{anos[-1]}"


def resumo_municipio(saude: dict, codigo_ibge: str) -> dict | None:
    """Taxa dos anos consolidados somados e série por ano de um município (código IBGE de 7 dígitos)."""
    por_ano = (saude.get("municipios") or {}).get(str(codigo_ibge)[:6])
    if not por_ano:
        return None
    anos = [a for a in saude["anos"] if str(a) in por_ano]
    obitos = sum(por_ano[str(a)][0] for a in anos)
    nascidos = sum(por_ano[str(a)][1] for a in anos)
    serie = [
        {"ano": int(a), "obitos": v[0], "nascidos": v[1], "taxa": taxa(*v), "preliminar": int(a) in saude.get("preliminares", [])}
        for a, v in sorted(por_ano.items())
    ]
    return {
        "taxa": taxa(obitos, nascidos),
        "periodo": periodo(anos),
        "nascidos": nascidos,
        "serie": serie,
    }
