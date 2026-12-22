"""Atualização semanal dos shows (PNCP), sem refazer o resto do ETL.

O etl.yml lê os dois últimos anos inteiros uma vez por mês, o que leva horas. Aqui só entram as
contratações publicadas no mês passado e no atual: elas substituem as desse período em
shows/{UF}.json, e os arquivos do site que dependem de shows são atualizados no lugar.

Se uma UF falhar, os dados dela ficam como estavam e a semana seguinte cobre o mesmo período.

Uso (no Actions):
  python -m observa_etl.shows coletar --uf AM --data-dir ../public/data/v2 --out ../work/shows-AM.json
  python -m observa_etl.shows publicar --partes ../work/shows-*.json --data-dir ../public/data/v2
"""

from __future__ import annotations

import argparse
import logging
import sys
from datetime import date, timedelta
from pathlib import Path

from . import pncp
from .build import mi, nomes_municipios, read_json, write_json

log = logging.getLogger("observa_etl")

TOTAL_UFS = 26  # O DF não tem prefeitura.


def inicio_janela(ate: date) -> date:
    """Primeiro dia do mês anterior."""
    return (ate.replace(day=1) - timedelta(days=1)).replace(day=1)


def coletar(uf: str, publicado: dict, *, ate: date | None = None) -> dict:
    """Troca, no arquivo publicado da UF, os contratos do período pelos que o PNCP mostra hoje."""
    ate = ate or date.today()
    inicio = inicio_janela(ate)
    municipios: dict[str, list[dict]] = {}
    for codigo, contratos in publicado["municipios"].items():
        antigos = [c for c in contratos if c["data"] < inicio.isoformat()]
        if antigos:
            municipios[codigo] = antigos
    lidas = novos = 0
    for ano in range(inicio.year, ate.year + 1):
        for de, fim in pncp.meses(ano, ate):
            if fim < inicio:
                continue
            itens = pncp.fetch_inexigibilidades(uf, de, fim)
            lidas += len(itens)
            for codigo, contrato in pncp.contratos_de_show(itens):
                municipios.setdefault(codigo, []).append(contrato)
                novos += 1
    log.info("PNCP %s desde %s: %d inexigibilidades lidas, %d de shows", uf, inicio, lidas, novos)
    return {
        "uf": uf,
        "anos": sorted({*publicado["anos"], inicio.year, ate.year}),
        "municipios": {c: pncp.ordenar(r) for c, r in municipios.items()},
    }


def publicar(partes: list[dict], data_dir: Path, *, hoje: date | None = None) -> int:
    """Grava shows/{UF}.json, o bloco `shows` das cidades, as colunas dos índices e shows-recentes.json. -> cidades alteradas."""
    alteradas = 0
    ufs = {p["uf"] for p in partes}
    shows = {codigo: contratos for p in partes for codigo, contratos in p["municipios"].items()}
    for parte in partes:
        write_json(data_dir / "shows" / f"{parte['uf']}.json", parte)
    for path in sorted((data_dir / "municipios").glob("*.json")):
        detalhe = read_json(path)
        if detalhe["uf"] not in ufs:
            continue
        novo = pncp.detalhe_shows(shows.get(path.stem, []))
        if detalhe.get("shows") != novo:
            detalhe["shows"] = novo
            write_json(path, detalhe)
            alteradas += 1
    for path in [data_dir / "indice.json", *sorted(data_dir.glob("indice-*.json"))]:
        indice = read_json(path)
        col = {nome: i for i, nome in enumerate(indice["colunas"]["municipio"])}
        for linha in indice["municipios"]:
            if linha[col["uf"]] not in ufs:
                continue
            total = pncp.totais_por_ano(shows.get(linha[col["codigoIbge"]], [])).get(linha[col["exercicio"]], {"valor": 0.0, "quantidade": 0})
            linha[col["shows"]] = mi(total["valor"])
            linha[col["showsQtd"]] = total["quantidade"]
        for fonte in indice["fontesDados"]:
            if fonte["id"] == "pncp":
                fonte["periodicidade"] = "Semanal"
                # Com UF faltando, a data antiga continua valendo para o país.
                if len(ufs) == TOTAL_UFS:
                    fonte["ultimaAtualizacao"] = (hoje or date.today()).isoformat()
        write_json(path, indice)
    # Relê todas as UFs: as que não foram coletadas agora também entram na lista.
    todas = [read_json(p) for p in sorted((data_dir / "shows").glob("*.json"))]
    nomes = nomes_municipios(read_json(data_dir / "indice.json"))
    write_json(data_dir / "shows-recentes.json", pncp.recentes(todas, nomes, hoje or date.today()))
    log.info("Shows de %d UFs publicados; %d cidades alteradas", len(ufs), alteradas)
    return alteradas


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description="Atualização semanal dos shows (PNCP).")
    sub = parser.add_subparsers(dest="etapa", required=True)
    p_col = sub.add_parser("coletar", help="Contratações do mês passado e do atual de uma UF")
    p_col.add_argument("--uf", required=True)
    p_col.add_argument("--data-dir", required=True)
    p_col.add_argument("--out", required=True)
    p_pub = sub.add_parser("publicar", help="Atualiza os arquivos do site")
    p_pub.add_argument("--partes", nargs="+", required=True)
    p_pub.add_argument("--data-dir", required=True)
    args = parser.parse_args(argv)
    data_dir = Path(args.data_dir)
    if args.etapa == "coletar":
        uf = args.uf.upper()
        write_json(Path(args.out), coletar(uf, read_json(data_dir / "shows" / f"{uf}.json")))
        return 0
    partes = [read_json(Path(p)) for p in args.partes if Path(p).exists()]
    if not partes:
        log.error("Nenhuma UF coletada; nada publicado.")
        return 1
    publicar(partes, data_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main())
