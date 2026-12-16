"""Resultados sociais por município: IDEB (INEP) e cobertura vacinal (SI-PNI).

As duas fontes mudam devagar (o IDEB sai a cada dois anos e a cobertura do TabNet parou em 2022),
então as etapas ``ideb`` e ``vacinas`` gravam ``ideb.json`` e ``vacinas.json`` na pasta publicada e
``aplicar`` junta os números ao índice e aos arquivos de cada município. A mesma função roda no
fim do ``publicar`` e na etapa ``enriquecer``, que atualiza os arquivos já publicados sem refazer
o ETL inteiro.
"""

from __future__ import annotations

import logging
from datetime import date

from . import inep, vacinas as pni

log = logging.getLogger("observa_etl")

# Colunas novas do índice, depois das de COLUNAS_MUNICIPIO (o site lê pelo nome).
COLUNAS = ["idebIniciais", "idebFinais", "vacinasNaMeta", "vacinasTotal"]


def _colunas(indice: dict) -> list[int]:
    """Garante as colunas no índice (uma vez só) e devolve a posição de cada uma."""
    # Cópia: o publicar usa a mesma lista COLUNAS_MUNICIPIO em todos os índices, e estender a
    # lista compartilhada mudaria o cabeçalho dos outros índices sem mexer nas linhas deles.
    colunas = indice["colunas"]["municipio"] = list(indice["colunas"]["municipio"])
    for nome in COLUNAS:
        if nome not in colunas:
            pos = len(colunas)
            colunas.append(nome)
            for linha in indice["municipios"]:
                linha.insert(pos, None)
    return [colunas.index(n) for n in COLUNAS]


def _sem(campos: list[str], tirar: str) -> list[str]:
    return [c for c in campos if c != tirar]


def _fonte(indice: dict, fonte: dict) -> None:
    indice["fontesDados"] = [f for f in indice["fontesDados"] if f["id"] != fonte["id"]] + [fonte]
    fontes = indice["metadata"].setdefault("fontes", [])
    if fonte["id"] not in fontes:
        fontes.append(fonte["id"])


def aplicar_indice(indice: dict, ideb: dict | None, vacinas: dict | None) -> None:
    """Preenche as colunas de IDEB (rede municipal) e vacinas na meta de cada linha do índice."""
    pos = dict(zip(COLUNAS, _colunas(indice)))
    i_cod = indice["colunas"]["municipio"].index("codigoIbge")
    i_uf = indice["colunas"]["municipio"].index("uf")
    meta = indice["metadata"]
    hoje = date.today().isoformat()
    for linha in indice["municipios"]:
        codigo = str(linha[i_cod])
        r_ideb = inep.resumo_municipio(ideb, codigo) if ideb else None
        r_vac = pni.resumo_municipio(vacinas, codigo) if vacinas else None
        linha[pos["idebIniciais"]] = ((r_ideb or {}).get("iniciais") or {}).get("municipal")
        linha[pos["idebFinais"]] = ((r_ideb or {}).get("finais") or {}).get("municipal")
        linha[pos["vacinasNaMeta"]] = r_vac["naMeta"] if r_vac else None
        linha[pos["vacinasTotal"]] = r_vac["total"] if r_vac else None
    if ideb:
        meta["idebAno"] = ideb["ano"]
        uf_por_codigo = {str(l[i_cod]): l[i_uf] for l in indice["municipios"]}
        meta["idebMedianas"] = inep.medianas_uf(ideb, uf_por_codigo)
        meta["camposSimulados"] = _sem(meta.get("camposSimulados", []), "IDEB")
        _fonte(indice, {"id": "inep-ideb", "nome": f"IDEB {ideb['ano']} por município", "orgao": "INEP", "periodicidade": "Bienal", "ultimaAtualizacao": hoje})
    if vacinas:
        meta["vacinasAno"] = max(vacinas["anos"])
        meta["camposSimulados"] = _sem(meta.get("camposSimulados", []), "Cobertura vacinal")
        _fonte(indice, {"id": "si-pni", "nome": f"Cobertura vacinal ({max(vacinas['anos'])}, SI-PNI via TabNet)", "orgao": "Ministério da Saúde", "periodicidade": "Anual", "ultimaAtualizacao": hoje})


def aplicar_detalhe(detalhe: dict, ideb: dict | None, vacinas: dict | None) -> None:
    """Acrescenta `educacao.ideb` e `saude.vacinas` ao arquivo de um município."""
    codigo = detalhe["codigoIbge"]
    r_ideb = inep.resumo_municipio(ideb, codigo) if ideb else None
    r_vac = pni.resumo_municipio(vacinas, codigo) if vacinas else None
    if r_ideb:
        detalhe.setdefault("educacao", {})["ideb"] = r_ideb
    else:
        (detalhe.get("educacao") or {}).pop("ideb", None)
    if r_vac:
        detalhe.setdefault("saude", {})["vacinas"] = r_vac
    else:
        (detalhe.get("saude") or {}).pop("vacinas", None)
    for chave in ("educacao", "saude"):
        if chave in detalhe and not detalhe[chave]:
            del detalhe[chave]
