"""Contratos logo abaixo do limite de dispensa e contratos em série com o mesmo fornecedor.

A Lei 14.133/2021 (art. 75, I e II) permite contratar sem licitação, por valor baixo, até um
limite atualizado todo ano por decreto. Dividir uma compra em várias abaixo do limite para fugir
da licitação é proibido (art. 75, § 1º, soma no exercício). Este ETL mostra:

1. o histograma nacional dos valores perto do limite (o amontoado logo abaixo dele);
2. por cidade, os casos em que o mesmo órgão contratou o mesmo fornecedor 2 ou mais vezes no ano
   com valores entre 90% e 100% do limite, e o PNCP diz que ao menos 2 deles foram dispensa.

É um sinal para conferir, não prova de fracionamento: objetos diferentes podem justificar
contratos separados. Fonte: contratos do PNCP já carregados no banco (Neon) e o detalhe de cada
contratação na API de consulta do PNCP (modalidade e amparo legal).

Uso (no Actions, com NEON_DATABASE_URL):
  python -m observa_etl.limite --out-dir ../public/data/v2/sinais/limite --cache ../work/detalhes.json.gz --minutos 200
"""

from __future__ import annotations

import argparse
import gzip
import json
import logging
import os
import re
import shutil
import time
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

from concurrent.futures import ThreadPoolExecutor

from .http import fetch_bytes
from .sinais import BASE, chave_compra, detalhe_compra, id_contrato

log = logging.getLogger("observa_etl")

# Limites do art. 75 (I: obras e serviços de engenharia; II: demais compras e serviços).
LIMITES = {
    2025: {"I": 125451.15, "II": 62725.59, "decreto": "Decreto nº 12.343/2024",
           "url": "https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2024/decreto/d12343.htm"},
    2026: {"I": 130984.20, "II": 65492.11, "decreto": "Decreto nº 12.807/2025",
           "url": "https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/decreto/d12807.htm"},
}
# Categorias pelo nome (os ids da tabela categorias dependem da ordem da carga).
CAT_ENGENHARIA = ("Obras", "Serviços de Engenharia")
CAT_DEMAIS = ("Informática (TIC)", "Mão de Obra", "Compras", "Serviços de Saúde", "Serviços")
PERTO = 0.9                          # faixa "logo abaixo": de 90% a 100% do limite
FAIXAS = 50                          # histograma de 50% a 150% do limite, em faixas de 2%
MIN_DISPENSAS = 2
MOD_DISPENSA = 8
MAX_FALHAS_SEGUIDAS = 40   # PNCP fora do ar: desiste cedo em vez de gastar horas em timeouts
MIN_CONFERIDOS = 0.8       # só publica se ao menos 80% dos grupos tiverem a modalidade conferida


def ids_categorias(linhas: list[tuple[int, str]]) -> tuple[list[int], list[int]]:
    """Ids de engenharia e de todas as categorias do sinal, procurados pelo nome."""
    por_nome = {nome: i for i, nome in linhas}
    faltam = [n for n in CAT_ENGENHARIA + CAT_DEMAIS if n not in por_nome]
    if faltam:
        raise SystemExit(f"Categorias não encontradas no banco: {faltam}")
    eng = [por_nome[n] for n in CAT_ENGENHARIA]
    return eng, eng + [por_nome[n] for n in CAT_DEMAIS]


def dispensa_por_valor(det: dict | None) -> bool | None:
    """Dispensa pelo valor (art. 75, I ou II). Emergência e outros motivos não têm teto de valor,
    então não contam para o sinal. None = modalidade ainda não conferida."""
    if not det:
        return None
    if det.get("mod") != MOD_DISPENSA:
        return False
    if det.get("motivo") == "valor baixo":
        return True
    return bool(re.search(r"art\.?\s*75,?\s*(inciso\s*)?(I|II)\b(?!I)", det.get("lei") or "", re.I))


def buscar_detalhes(compras: list[str], cache: dict, *, prazo: float, workers: int = 4) -> int:
    """Detalhe (modalidade e amparo) de cada contratação que falta no cache. Devolve quantas novas."""
    faltam = [c for c in compras if c not in cache and chave_compra(c)]
    log.info("Detalhes: %d no cache, %d por buscar", len(compras) - len(faltam), len(faltam))
    falhas = 0
    novos = 0

    def um(ident: str):
        if time.time() > prazo or falhas >= MAX_FALHAS_SEGUIDAS:
            return ident, None
        orgao, ano, seq = chave_compra(ident)
        url = f"{BASE}/orgaos/{orgao:014d}/compras/{ano}/{seq}"
        try:
            return ident, detalhe_compra(json.loads(fetch_bytes(url, use_cache=False, timeout=30, retries=3)))
        except Exception as e:  # noqa: BLE001
            log.warning("Detalhe %s: %s", ident, e)
            return ident, None

    with ThreadPoolExecutor(max_workers=workers) as ex:
        for ident, det in ex.map(um, faltam):
            if det is None:
                falhas += 1
                continue
            falhas = 0
            cache[ident] = det
            novos += 1
            if novos % 500 == 0:
                log.info("Detalhes: %d de %d", novos, len(faltam))
    if falhas >= MAX_FALHAS_SEGUIDAS:
        log.warning("PNCP: %d falhas seguidas, parei de consultar", falhas)
    log.info("Detalhes: %d novos", novos)
    return novos

SQL_HIST = """
select case when categoria_id = any(%(eng)s) then 'I' else 'II' end inciso,
       floor((valor / case when categoria_id = any(%(eng)s) then %(l1)s else %(l2)s end - 0.5) * %(f)s)::int faixa,
       count(*)
from contratos_pncp
where data_assinatura >= %(ini)s and data_assinatura < %(fim)s
  and not suspeito and categoria_id = any(%(cats)s)
  and valor >= 0.5 * case when categoria_id = any(%(eng)s) then %(l1)s else %(l2)s end
  and valor <  1.5 * case when categoria_id = any(%(eng)s) then %(l1)s else %(l2)s end
group by 1, 2
"""

SQL_SERIE = """
with base as (
  -- ano pela data de assinatura (não pelo ano da carga), para comparar com o limite certo
  select c.*, case when c.categoria_id = any(%(eng)s) then %(l1)s else %(l2)s end lim
  from contratos_pncp c
  where c.data_assinatura >= %(ini)s and c.data_assinatura < %(fim)s
    and not c.suspeito and c.categoria_id = any(%(cats)s)
), perto as (
  -- a mesma empresa pode ter mais de um fornecedor_id (nome escrito de outro jeito): agrupa pelo CPF/CNPJ
  select b.*, coalesce(nullif(f.ni, ''), 'id' || f.id::text) chave, f.ni, f.nome
  from base b join fornecedores f on f.id = b.fornecedor_id
  where b.valor >= %(perto)s * b.lim and b.valor < b.lim
), g as (
  select orgao, chave, lim from perto group by 1, 2, 3 having count(*) >= 2
)
select p.ibge, p.orgao, p.ano_pncp, p.seq, coalesce(p.compra_orgao, p.orgao), p.compra_ano, p.compra_seq,
       p.data_assinatura, p.valor, p.lim, p.ni, p.nome, o.texto
from perto p
join g using (orgao, chave, lim)
join objetos o on o.id = p.objeto_id
order by p.ibge, p.orgao, p.ni, p.data_assinatura
"""


def id_compra(orgao: int | None, ano: int | None, seq: int | None) -> str | None:
    if not (orgao and ano and seq):
        return None
    return f"{orgao:014d}-1-{seq:06d}/{ano}"


def histograma(linhas: list[tuple], lim: dict) -> dict:
    """[(inciso, faixa, n)] -> {inciso: [[de, ate, n], ...]} com todas as faixas (zeros inclusos)."""
    cont = {(i, f): n for i, f, n in linhas}
    out = {}
    for inciso in ("I", "II"):
        base = lim[inciso]
        out[inciso] = [[round(base * (0.5 + k / FAIXAS), 2), round(base * (0.5 + (k + 1) / FAIXAS), 2), int(cont.get((inciso, k), 0))]
                       for k in range(FAIXAS)]
    return out


def amontoado(h: list[list]) -> dict:
    """Contratos nas 5 faixas logo abaixo do limite (90–100%) contra as 5 logo acima (100–110%)."""
    meio = FAIXAS // 2
    abaixo = sum(x[2] for x in h[meio - 5:meio])
    acima = sum(x[2] for x in h[meio:meio + 5])
    return {"abaixo": abaixo, "acima": acima, "razao": round(abaixo / acima, 2) if acima else None}


def montar_casos(linhas: list[tuple], detalhes: dict) -> tuple[dict[str, list], dict]:
    """Linhas do banco -> casos por cidade (só grupos com 2+ dispensas por valor confirmadas no PNCP)."""
    grupos: dict[tuple, list[dict]] = defaultdict(list)
    for ibge, orgao, ano_pncp, seq, corg, cano, cseq, data, valor, lim, ni, nome, objeto in linhas:
        compra = id_compra(corg, cano, cseq)
        det = detalhes.get(compra) if compra else None
        grupos[(str(ibge), orgao, ni, float(lim))].append({
            "contrato": id_contrato(orgao, ano_pncp, seq),
            "data": data.isoformat() if data else None,
            "valor": round(float(valor), 2),
            "objeto": (objeto or "")[:240],
            "modalidade": (det or {}).get("modalidade"),
            "dispensa": dispensa_por_valor(det),
            "motivo": (det or {}).get("motivo"),
            "_nome": nome,
        })
    casos: dict[str, list] = defaultdict(list)
    stats = {"grupos": len(grupos), "semDetalhe": 0, "confirmados": 0}
    for (ibge, orgao, ni, lim), cs in grupos.items():
        if any(c["dispensa"] is None for c in cs):
            stats["semDetalhe"] += 1
        if sum(1 for c in cs if c["dispensa"]) < MIN_DISPENSAS:
            continue
        stats["confirmados"] += 1
        nome = cs[0].pop("_nome")
        for c in cs[1:]:
            c.pop("_nome", None)
        casos[ibge].append({
            "orgao": f"{orgao:014d}", "fornecedor": nome, "ni": ni, "limite": lim,
            "inciso": "I" if lim > 100000 else "II",
            "total": round(sum(c["valor"] for c in cs), 2),
            "dispensas": sum(1 for c in cs if c["dispensa"]),
            "contratos": cs,
        })
    for lst in casos.values():
        lst.sort(key=lambda x: -x["total"])
    return casos, stats


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser(prog="observa_etl.limite")
    ap.add_argument("--out-dir", type=Path, required=True)
    ap.add_argument("--cache", type=Path, required=True)
    ap.add_argument("--minutos", type=float, default=200)
    ap.add_argument("--anos", type=int, nargs="*", default=sorted(LIMITES))
    a = ap.parse_args(argv)
    prazo = time.time() + a.minutos * 60

    import psycopg  # só no Actions

    url = os.environ["NEON_DATABASE_URL"]
    hist: dict[int, dict] = {}
    linhas: dict[int, list] = {}
    with psycopg.connect(url, connect_timeout=30) as conn:
        conn.execute("set statement_timeout = '15min'")
        eng, cats = ids_categorias(list(conn.execute("select id, nome from categorias")))
        for ano in a.anos:
            lim = LIMITES[ano]
            p = {"ini": date(ano, 1, 1), "fim": date(ano + 1, 1, 1), "eng": eng, "cats": cats,
                 "l1": lim["I"], "l2": lim["II"], "f": FAIXAS, "perto": PERTO}
            hist[ano] = histograma(list(conn.execute(SQL_HIST, p)), lim)
            linhas[ano] = list(conn.execute(SQL_SERIE, p))
            log.info("%d: %d contratos em grupos de 2+ perto do limite", ano, len(linhas[ano]))

    cache = json.loads(gzip.decompress(a.cache.read_bytes())) if a.cache.exists() else {}
    compras = sorted({c for ls in linhas.values() for r in ls if (c := id_compra(r[4], r[5], r[6]))})
    buscar_detalhes(compras, cache, prazo=prazo)
    a.cache.parent.mkdir(parents=True, exist_ok=True)
    a.cache.write_bytes(gzip.compress(json.dumps(cache, ensure_ascii=False).encode()))
    conferidos = sum(1 for c in compras if c in cache) / max(1, len(compras))
    log.info("Contratações com modalidade conferida: %.1f%%", conferidos * 100)
    if conferidos < MIN_CONFERIDOS:
        log.error("Poucas contratações conferidas no PNCP (%.1f%%): não publica, mantém o arquivo anterior", conferidos * 100)
        return 1

    if a.out_dir.exists():
        shutil.rmtree(a.out_dir)
    resumo = {"versao": 1, "atualizado": datetime.now(timezone.utc).date().isoformat(),
              "regra": {"perto": PERTO, "minDispensas": MIN_DISPENSAS}, "anos": {}}
    por_cidade: dict[str, dict] = defaultdict(dict)
    for ano in a.anos:
        casos, stats = montar_casos(linhas[ano], cache)
        lim = LIMITES[ano]
        resumo["anos"][str(ano)] = {
            "limites": {"I": lim["I"], "II": lim["II"]}, "decreto": lim["decreto"], "decretoUrl": lim["url"],
            "histograma": hist[ano],
            "amontoado": {k: amontoado(v) for k, v in hist[ano].items()},
            "casos": sum(len(v) for v in casos.values()),
            "cidades": len(casos),
            "valor": round(sum(c["total"] for v in casos.values() for c in v), 2),
            "gruposPerto": stats["grupos"], "semDetalhe": stats["semDetalhe"],
            # [ibge, casos, valor]
            "ranking": sorted(([ib, len(v), round(sum(c["total"] for c in v), 2)] for ib, v in casos.items()),
                              key=lambda x: (-x[1], -x[2])),
        }
        for ib, v in casos.items():
            por_cidade[ib][str(ano)] = v
        log.info("%d: %s", ano, {k: resumo["anos"][str(ano)][k] for k in ("casos", "cidades", "valor", "gruposPerto", "semDetalhe")})
    for ib, anos in por_cidade.items():
        write_json(a.out_dir / "municipios" / f"{ib}.json", {"versao": 1, "codigoIbge": ib, "anos": anos})
    write_json(a.out_dir / "resumo.json", resumo)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
