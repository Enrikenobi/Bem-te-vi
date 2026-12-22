"""IDEB por município (INEP).

O download fica em etl/scripts/baixar_ideb.sh (curl com novas tentativas: o servidor do INEP
derruba conexões com frequência). Aqui só se lê a planilha de divulgação municipal, que traz a
série observada de todas as edições (colunas VL_OBSERVADO_{ano}) para cada rede do município:
municipal, estadual e pública (todas as escolas públicas da cidade).
"""

from __future__ import annotations

import logging
import re
import statistics
import unicodedata
import zipfile

from . import xlsx

log = logging.getLogger("observa_etl")

ETAPAS = {"anos_iniciais": "iniciais", "anos_finais": "finais"}
REDES = ("municipal", "estadual", "publica")


def ler_zip(caminho) -> bytes:
    """Planilha .xlsx de dentro do zip baixado por etl/scripts/baixar_ideb.sh."""
    with zipfile.ZipFile(caminho) as z:
        nome = next(n for n in z.namelist() if n.endswith(".xlsx"))
        return z.read(nome)


def _sem_acento(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn").lower().strip()


def _valor(celula: str) -> float | None:
    """'5.6', '5,6' -> 5.6; '-', 'ND', 'ND*', '' -> None (o INEP marca assim quem não teve nota)."""
    texto = (celula or "").strip().replace(",", ".")
    try:
        v = float(texto)
    except ValueError:
        return None
    return round(v, 1) if 0 < v <= 10 else None


def ler_linhas(linhas: list[list[str]]) -> dict[str, dict[str, dict[str, float]]]:
    """Linhas da planilha -> {código IBGE: {rede: {ano: ideb}}}."""
    cab_i = next(
        (i for i, row in enumerate(linhas[:40]) if any(c.strip().upper() == "CO_MUNICIPIO" for c in row)),
        None,
    )
    if cab_i is None:
        raise ValueError("Planilha do IDEB sem a coluna CO_MUNICIPIO")
    cab = [c.strip().upper() for c in linhas[cab_i]]
    i_cod, i_rede = cab.index("CO_MUNICIPIO"), cab.index("REDE")
    anos = {i: m.group(1) for i, c in enumerate(cab) if (m := re.fullmatch(r"VL_OBSERVADO_(\d{4})", c))}
    if not anos:
        raise ValueError("Planilha do IDEB sem colunas VL_OBSERVADO_{ano}")
    out: dict[str, dict[str, dict[str, float]]] = {}
    for row in linhas[cab_i + 1:]:
        if len(row) <= max(i_cod, i_rede):
            continue
        cod = row[i_cod].strip().split(".")[0]
        rede = _sem_acento(row[i_rede])
        if not re.fullmatch(r"\d{7}", cod) or rede not in REDES:
            continue
        serie = {a: v for i, a in anos.items() if i < len(row) and (v := _valor(row[i])) is not None}
        if serie:
            out.setdefault(cod, {})[rede] = serie
    return out


def build_ideb(planilhas: dict[str, bytes], ano: int) -> dict:
    """{"anos_iniciais": xlsx, "anos_finais": xlsx} -> ideb.json publicado."""
    municipios: dict[str, dict] = {}
    anos: set[int] = set()
    for etapa, raw in planilhas.items():
        chave = ETAPAS[etapa]
        dados = ler_linhas(xlsx.sheets(raw)[0][1])
        log.info("IDEB %s %s: %d municípios", etapa, ano, len(dados))
        if len(dados) < 4000:
            raise RuntimeError(f"IDEB {etapa}: só {len(dados)} municípios na planilha")
        for cod, redes in dados.items():
            municipios.setdefault(cod, {})[chave] = redes
            anos.update(int(a) for serie in redes.values() for a in serie)
    return {"ano": ano, "anos": sorted(anos), "municipios": municipios}


def _etapa(redes: dict | None, ano: int) -> dict | None:
    if not redes:
        return None
    serie_mun = redes.get("municipal") or {}
    serie_pub = redes.get("publica") or {}
    return {
        "municipal": serie_mun.get(str(ano)),
        "publica": serie_pub.get(str(ano)),
        "serie": [
            {"ano": int(a), "municipal": serie_mun.get(a), "publica": serie_pub.get(a)}
            for a in sorted(set(serie_mun) | set(serie_pub))
        ],
    }


def resumo_municipio(ideb: dict, codigo_ibge: str) -> dict | None:
    """IDEB da última edição (rede municipal e rede pública) e a série, ou None sem nenhuma nota."""
    por_etapa = (ideb.get("municipios") or {}).get(str(codigo_ibge))
    if not por_etapa:
        return None
    ano = ideb["ano"]
    out = {"ano": ano, "iniciais": _etapa(por_etapa.get("iniciais"), ano), "finais": _etapa(por_etapa.get("finais"), ano)}
    return out if out["iniciais"] or out["finais"] else None


def medianas_uf(ideb: dict, uf_por_codigo: dict[str, str]) -> dict[str, dict[str, float | None]]:
    """Mediana do IDEB das redes municipais de cada UF na última edição (referência do perfil)."""
    ano = str(ideb["ano"])
    valores: dict[str, dict[str, list[float]]] = {}
    for cod, por_etapa in (ideb.get("municipios") or {}).items():
        uf = uf_por_codigo.get(cod)
        for etapa in ("iniciais", "finais"):
            v = ((por_etapa.get(etapa) or {}).get("municipal") or {}).get(ano)
            if uf and v is not None:
                for chave in (uf, "BR"):
                    valores.setdefault(chave, {}).setdefault(etapa, []).append(v)
    return {
        uf: {e: round(statistics.median(vs), 1) if vs else None for e, vs in por_etapa.items()}
        for uf, por_etapa in valores.items()
    }
