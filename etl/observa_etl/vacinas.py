"""Cobertura vacinal por município de residência (SI-PNI, via TabNet do DATASUS).

O TabNet "Imunizações - Cobertura" (bd_pni/cpnibr.def) traz a cobertura calculada pelo próprio
Ministério da Saúde (doses aplicadas sobre a população-alvo, em %), por município e por ano. O
formulário só responde por http, como o resto do TabNet. Cada vacina é um "incremento" do
formulário; o ETL pede uma tabela por vacina e por ano.

As metas do Programa Nacional de Imunizações são 90% para BCG e rotavírus e 95% para as demais
vacinas do calendário infantil usadas aqui.
"""

from __future__ import annotations

import html
import logging
import re
import time
import urllib.parse
import urllib.request

log = logging.getLogger("observa_etl")

TABNET = "http://tabnet.datasus.gov.br/cgi"
DEF = "bd_pni/cpnibr.def"
USER_AGENT = "bem-te-vi-etl/1.0 (+https://github.com/Enrikenobi/bem-te-vi)"

# Rótulo no formulário do TabNet -> (chave publicada, nome para o site, meta %).
VACINAS = {
    "BCG": ("bcg", "BCG", 90),
    "Rotavírus Humano": ("rotavirus", "Rotavírus", 90),
    "Penta": ("penta", "Pentavalente", 95),
    "Pneumocócica": ("pneumo", "Pneumocócica", 95),
    "Poliomielite": ("polio", "Poliomielite", 95),
    "Meningococo C": ("menc", "Meningocócica C", 95),
    "Tríplice Viral  D1": ("triplice", "Tríplice viral (1ª dose)", 95),
}
# Abaixo disso a resposta não é a tabela por município (página de erro com HTTP 200).
MINIMO_MUNICIPIOS = 4000


def _abrir(url: str, data: bytes | None = None, timeout: int = 300) -> str:
    req = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("latin-1")


def opcoes(form_html: str) -> dict[str, list[tuple[str, str]]]:
    """{nome do select: [(value, rótulo)]} do formulário, com o value completo."""
    out: dict[str, list[tuple[str, str]]] = {}
    for m in re.finditer(r"<select([^>]*)>(.*?)</select>", form_html, re.S | re.I):
        nome = re.search(r'name="?([^"\s>]+)', m.group(1), re.I)
        if not nome:
            continue
        lista = [
            (html.unescape(v), html.unescape(r).strip())
            for v, r in re.findall(r'<option[^>]*value="([^"]*)"[^>]*>([^<]*)', m.group(2), re.I)
        ]
        out.setdefault(nome.group(1), lista)
    return out


def anos(form: dict[str, list[tuple[str, str]]]) -> list[int]:
    return sorted(int(r) for _, r in form.get("PAno", []) if r.isdigit())


def corpo(form: dict[str, list[tuple[str, str]]], vacina: str, ano: int) -> bytes:
    linha = next(v for v, r in form["Linha"] if r == "Município")
    incremento = next(v for v, r in form["Incremento"] if r == vacina)
    ano_v = next(v for v, r in form["PAno"] if r == str(ano))
    campos = [("Linha", linha), ("Coluna", "--Não-Ativa--"), ("Incremento", incremento), ("PAno", ano_v)]
    campos += [(n, "TODAS_AS_CATEGORIAS__") for n in form if n.startswith("S")]
    campos += [("formato", "prn"), ("mostre", "Mostra")]
    return urllib.parse.urlencode(campos, encoding="latin-1").encode("ascii")


def ler_prn(resposta: str) -> dict[str, float]:
    """Tabela "prn" -> {código IBGE de 6 dígitos: cobertura %}."""
    m = re.search(r"<PRE>(.*?)</PRE>", resposta, re.S | re.I)
    texto = html.unescape(m.group(1) if m else resposta)
    out: dict[str, float] = {}
    for linha in texto.splitlines():
        partes = [p.strip().strip('"') for p in linha.split(";")]
        if len(partes) < 2:
            continue
        cod = re.match(r"(\d{6})\s", partes[0])
        valor = partes[-1].replace(".", "").replace(",", ".")
        if cod and re.fullmatch(r"\d+(\.\d+)?", valor):
            out[cod.group(1)] = round(float(valor), 2)
    return out


def buscar(form: dict, vacina: str, ano: int) -> dict[str, float]:
    for tentativa in range(4):
        try:
            resp = _abrir(f"{TABNET}/webtabx.exe?{DEF}", corpo(form, vacina, ano))
            dados = ler_prn(resp)
            if len(dados) >= MINIMO_MUNICIPIOS:
                log.info("TabNet PNI %s %s: %d municípios", vacina, ano, len(dados))
                return dados
            log.warning("TabNet PNI %s %s: só %d municípios; trecho: %s", vacina, ano, len(dados), re.sub(r"\s+", " ", resp)[:300])
        except Exception:
            log.warning("TabNet PNI %s %s: falhou (tentativa %d)", vacina, ano, tentativa + 1, exc_info=True)
        time.sleep(20 * (tentativa + 1))
    raise RuntimeError(f"TabNet PNI {vacina} {ano}: sem tabela por município")


def build_vacinas(n_anos: int = 3, abrir=_abrir, buscar_fn=buscar) -> dict:
    """-> {"anos", "vacinas": [{chave, nome, meta}], "municipios": {codigo6: {ano: {chave: %}}}}."""
    form = opcoes(abrir(f"{TABNET}/dhdat.exe?{DEF}"))
    ultimos = anos(form)[-n_anos:]
    municipios: dict[str, dict[str, dict[str, float]]] = {}
    for ano in ultimos:
        for rotulo, (chave, _, _) in VACINAS.items():
            for cod, cobertura in buscar_fn(form, rotulo, ano).items():
                municipios.setdefault(cod, {}).setdefault(str(ano), {})[chave] = cobertura
    return {
        "anos": ultimos,
        "vacinas": [{"chave": c, "nome": n, "meta": m} for c, n, m in VACINAS.values()],
        "municipios": municipios,
    }


def resumo_municipio(vacinas: dict, codigo_ibge: str) -> dict | None:
    """Coberturas do último ano e quantas vacinas bateram a meta, para um código IBGE de 7 dígitos."""
    por_ano = (vacinas.get("municipios") or {}).get(str(codigo_ibge)[:6])
    if not por_ano:
        return None
    ultimo = str(max(int(a) for a in por_ano))
    metas = {v["chave"]: v["meta"] for v in vacinas["vacinas"]}
    atual = por_ano[ultimo]
    na_meta = sum(1 for c, m in metas.items() if c in atual and atual[c] >= m)
    return {
        "ano": int(ultimo),
        "naMeta": na_meta,
        "total": sum(1 for c in metas if c in atual),
        "vacinas": [
            {"chave": v["chave"], "nome": v["nome"], "meta": v["meta"], "serie": [
                {"ano": int(a), "cobertura": por_ano[a].get(v["chave"])} for a in sorted(por_ano) if v["chave"] in por_ano[a]
            ]}
            for v in vacinas["vacinas"] if v["chave"] in atual
        ],
    }
