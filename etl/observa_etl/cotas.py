"""Cota parlamentar de deputados federais (CEAP, Câmara) e senadores (CEAPS, Senado), nota por nota.

Fontes (sem chave):
- Câmara: https://www.camara.leg.br/cotas/Ano-{ano}.csv.zip (uma linha por nota, com link da nota).
- Senado: https://adm.senado.gov.br/adm-dadosabertos/api/v1/senadores/despesas_ceaps/{ano} (JSON).
- Partido e UF dos senadores: https://legis.senado.leg.br/dadosabertos/senador/lista/legislatura/{n}.
- Situação cadastral e abertura dos fornecedores: arquivos públicos de CNPJ da Receita Federal.

Sinais para conferir (nunca "irregular"):
- nota repetida: mesmo parlamentar, fornecedor, número de nota e valor em mais de um reembolso;
- fornecedor fora do ar: CNPJ aberto depois da data da nota, ou baixado/inapto/suspenso/nulo antes dela;
- gasto fora da curva: total do ano num tipo de despesa 3 vezes acima da mediana dos pares
  (mesma Casa, mesmo ano, mesmo tipo e, na Câmara, mesma UF) e ao menos R$ 20 mil acima dela.

Etapas (o workflow cotas.yml liga as três):
  python -m observa_etl.cotas preparar --out ../work            # baixa e normaliza; grava notas e CNPJs
  python -m observa_etl.cotas receita --parte N --pasta ../rf --cnpjs ../work/cnpjs.txt --out ../work/receita-N.json
  python -m observa_etl.cotas publicar --work ../work --out-dir ../public/data/v2/cotas
"""

from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import logging
import re
import shutil
import statistics
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Iterable, Iterator

from .fornecedores import linhas_csv_zip, data_iso, mes_receita
from .http import fetch_bytes

log = logging.getLogger("observa_etl")

ANO_INICIAL = 2023  # início da legislatura atual (57ª)
CAMARA_URL = "https://www.camara.leg.br/cotas/Ano-{ano}.csv.zip"
SENADO_URL = "https://adm.senado.gov.br/adm-dadosabertos/api/v1/senadores/despesas_ceaps/{ano}"
SENADORES_URL = "https://legis.senado.leg.br/dadosabertos/senador/lista/legislatura/{n}"
FONTES = {
    "camara": {"nome": "Câmara dos Deputados — Cota para o Exercício da Atividade Parlamentar (CEAP)",
               "url": "https://www.camara.leg.br/cota-parlamentar"},
    "senado": {"nome": "Senado Federal — Cota para o Exercício da Atividade Parlamentar dos Senadores (CEAPS)",
               "url": "https://www12.senado.leg.br/dados-abertos/administrativo/senadores/cotas-para-exercicio-da-atividade-parlamentar"},
}

VEZES_MEDIANA = 3.0
ACIMA_MEDIANA_MIN = 20_000.0
MIN_PARES = 5
SITUACAO_FORA = {"01": "nulo", "03": "suspenso", "04": "inapto", "08": "baixado"}
DOC_INVALIDO = {"", "0", "SN", "SEMNUMERO", "NA"}
MAX_LISTA = 60  # itens por lista de sinais no arquivo do parlamentar
MAX_FORNECEDORES = 15


# --------------------------------------------------------------------------- utilidades

def numero(value) -> float | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    v = str(value).strip()
    if not v:
        return None
    if "," in v:
        v = v.replace(".", "").replace(",", ".")
    try:
        return float(v)
    except ValueError:
        return None


def so_digitos(value: str | None) -> str:
    return re.sub(r"\D", "", value or "")


def data_valida(value: str | None) -> str | None:
    """'2025-02-07T00:00:00' -> '2025-02-07'; datas absurdas (ex.: ano 0202) -> None."""
    v = (value or "").strip()[:10]
    try:
        d = date.fromisoformat(v)
    except ValueError:
        return None
    return v if 2000 <= d.year <= 2100 else None


def doc_normalizado(value: str | None) -> str:
    v = re.sub(r"[^0-9A-Za-z]", "", value or "").upper().lstrip("0")
    return v


def eh_passagem(tipo: str) -> bool:
    return "PASSAGE" in tipo.upper()


def nome_bonito(nome: str) -> str:
    if nome != nome.upper():
        return nome.strip()
    menores = {"de", "da", "do", "das", "dos", "e"}
    partes = nome.strip().lower().split()
    return " ".join(p if p in menores and i else p.capitalize() for i, p in enumerate(partes))


def tipo_bonito(tipo: str) -> str:
    t = re.sub(r"\s*,\s*", ", ", re.sub(r"\s+", " ", (tipo or "").strip())).rstrip(". ")
    if not t:
        return "Não informado"
    if t == t.upper():
        t = t.lower()
    return t[0].upper() + t[1:]


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


# --------------------------------------------------------------------------- leitura das fontes

def ler_camara(texto: str) -> Iterator[dict]:
    """Linhas do CSV anual da Câmara -> notas normalizadas. Lideranças (UF 'NA') saem com lideranca=True."""
    for r in csv.DictReader(io.StringIO(texto), delimiter=";"):
        valor = numero(r.get("vlrLiquido"))
        if valor is None:
            continue
        ide = (r.get("ideCadastro") or "").strip()
        uf = (r.get("sgUF") or "").strip()
        yield {
            "casa": "camara",
            "id": ide or f"lid{(r.get('nuDeputadoId') or '').strip()}",
            "nome": (r.get("txNomeParlamentar") or "").strip(),
            "partido": (r.get("sgPartido") or "").strip() or None,
            "uf": uf if len(uf) == 2 and uf != "NA" else None,
            "lideranca": not ide or uf == "NA",
            "ano": int(r.get("numAno") or 0),
            "mes": int(r.get("numMes") or 0),
            "data": data_valida(r.get("datEmissao")),
            "tipo": tipo_bonito(r.get("txtDescricao") or ""),
            "fornecedor": (r.get("txtFornecedor") or "").strip(),
            "doc_fornecedor": so_digitos(r.get("txtCNPJCPF")),
            "numero": (r.get("txtNumero") or "").strip(),
            "valor": round(valor, 2),
            "chave": (r.get("ideDocumento") or "").strip(),
            "url": (r.get("urlDocumento") or "").strip() or None,
        }


def senadores_por_codigo(listas: Iterable[dict]) -> dict[str, dict]:
    """Junta as listas de senadores (JSON do Senado) num mapa código -> {nome, partido, uf}."""
    out: dict[str, dict] = {}

    def andar(no):
        if isinstance(no, dict):
            ident = no.get("IdentificacaoParlamentar")
            if isinstance(ident, dict) and ident.get("CodigoParlamentar"):
                cod = str(ident["CodigoParlamentar"])
                out.setdefault(cod, {
                    "nome": ident.get("NomeParlamentar"),
                    "partido": ident.get("SiglaPartidoParlamentar"),
                    "uf": ident.get("UfParlamentar"),
                    "foto": ident.get("UrlFotoParlamentar"),
                })
            for v in no.values():
                andar(v)
        elif isinstance(no, list):
            for v in no:
                andar(v)

    for lista in listas:
        andar(lista)
    return out


def ler_senado(registros: Iterable[dict], senadores: dict[str, dict]) -> Iterator[dict]:
    for r in registros:
        valor = numero(r.get("valorReembolsado"))
        if valor is None:
            continue
        cod = str(r.get("codSenador") or "").strip()
        info = senadores.get(cod, {})
        data = data_valida(r.get("data"))
        yield {
            "casa": "senado",
            "id": cod,
            "nome": nome_bonito(info.get("nome") or r.get("nomeSenador") or ""),
            "partido": info.get("partido"),
            "uf": info.get("uf"),
            "lideranca": False,
            "ano": int(r.get("ano") or 0),
            "mes": int(r.get("mes") or 0),
            "data": data,
            "tipo": tipo_bonito(r.get("tipoDespesa") or ""),
            "fornecedor": (r.get("fornecedor") or "").strip(),
            "doc_fornecedor": so_digitos(r.get("cpfCnpj")),
            "numero": str(r.get("documento") or "").strip(),
            "valor": round(valor, 2),
            "chave": str(r.get("id") or ""),
            "url": None,
        }


# --------------------------------------------------------------------------- sinais

def notas_repetidas(notas: Iterable[dict]) -> list[list[dict]]:
    """Grupos de reembolsos com o mesmo parlamentar, fornecedor, nº de nota e valor.
    Passagens aéreas ficam de fora (o número é o do bilhete e se repete em remarcações)."""
    grupos: dict[tuple, list[dict]] = defaultdict(list)
    for n in notas:
        if n["valor"] <= 0 or eh_passagem(n["tipo"]) or n.get("lideranca"):
            continue
        doc = doc_normalizado(n["numero"])
        if doc in DOC_INVALIDO or not n["doc_fornecedor"]:
            continue
        grupos[(n["casa"], n["id"], n["doc_fornecedor"], doc, n["valor"])].append(n)
    out = []
    for g in grupos.values():
        if len({x["chave"] for x in g}) > 1:
            out.append(sorted(g, key=lambda x: (x["data"] or "", x["chave"])))
    return out


def situacao_na_data(estab: dict | None, dia: str | None) -> str | None:
    """Motivo do sinal de fornecedor fora do ar na data da nota, ou None."""
    if not estab or not dia:
        return None
    abertura = estab.get("abertura")
    if abertura and abertura > dia:
        return f"CNPJ aberto em {abertura}, depois da nota"
    sit = SITUACAO_FORA.get(estab.get("situacao") or "")
    desde = estab.get("dataSituacao")
    if sit and desde and desde <= dia:
        return f"CNPJ {sit} desde {desde}"
    return None


def fora_da_curva(totais: dict[tuple, float], uf_de: dict[tuple, str | None]) -> dict[tuple, list[dict]]:
    """totais[(casa, id, ano, tipo)] = soma. Pares: mesma Casa, ano e tipo; na Câmara também a UF
    (passagem e locomoção custam mais longe de Brasília). Devolve {(casa, id, ano): [sinais]}."""
    grupos: dict[tuple, list[tuple]] = defaultdict(list)
    for (casa, pid, ano, tipo), total in totais.items():
        if total <= 0:
            continue
        uf = uf_de.get((casa, pid)) if casa == "camara" else None
        grupos[(casa, ano, tipo, uf)].append((pid, total))
    out: dict[tuple, list[dict]] = defaultdict(list)
    for (casa, ano, tipo, uf), itens in grupos.items():
        if len(itens) < MIN_PARES:
            continue
        mediana = statistics.median(t for _, t in itens)
        for pid, total in itens:
            if total >= VEZES_MEDIANA * mediana and total - mediana >= ACIMA_MEDIANA_MIN:
                out[(casa, pid, ano)].append({
                    "tipo": tipo, "total": round(total, 2), "mediana": round(mediana, 2),
                    "vezes": round(total / mediana, 1) if mediana else None,
                    "pares": len(itens), "uf": uf,
                })
    for v in out.values():
        v.sort(key=lambda s: -(s["total"] - s["mediana"]))
    return out


# --------------------------------------------------------------------------- etapa 1: preparar

def baixar_camara(ano: int) -> list[dict]:
    corpo = fetch_bytes(CAMARA_URL.format(ano=ano), timeout=600, use_cache=False)
    with zipfile.ZipFile(io.BytesIO(corpo)) as zf:
        raw = zf.read(zf.namelist()[0])
    try:
        texto = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = raw.decode("latin-1")
    return list(ler_camara(texto))


def baixar_senado(ano: int, senadores: dict[str, dict]) -> list[dict]:
    dados = json.loads(fetch_bytes(SENADO_URL.format(ano=ano), timeout=300, use_cache=False))
    if isinstance(dados, dict):
        dados = next((v for v in dados.values() if isinstance(v, list)), [])
    return list(ler_senado(dados, senadores))


def preparar(out: Path, ano_final: int) -> None:
    out.mkdir(parents=True, exist_ok=True)
    listas = []
    for n in (56, 57, 58):
        try:
            listas.append(json.loads(fetch_bytes(SENADORES_URL.format(n=n) + ".json", retries=2, use_cache=False)))
        except Exception as e:  # noqa: BLE001 - legislatura futura pode não existir
            log.warning("lista de senadores %s: %s", n, e)
    senadores = senadores_por_codigo(listas)
    log.info("senadores conhecidos: %d", len(senadores))
    cnpjs: set[str] = set()
    with gzip.open(out / "notas.jsonl.gz", "wt", encoding="utf-8") as f:
        for ano in range(ANO_INICIAL, ano_final + 1):
            for casa, fn in (("camara", lambda a: baixar_camara(a)), ("senado", lambda a: baixar_senado(a, senadores))):
                notas = fn(ano)
                soma = sum(n["valor"] for n in notas)
                log.info("%s %d: %d notas, R$ %.2f", casa, ano, len(notas), soma)
                for n in notas:
                    if n["ano"] < ANO_INICIAL:
                        continue
                    if len(n["doc_fornecedor"]) == 14:
                        cnpjs.add(n["doc_fornecedor"])
                    f.write(json.dumps(n, ensure_ascii=False) + "\n")
    (out / "cnpjs.txt").write_text("\n".join(sorted(cnpjs)) + "\n", encoding="utf-8")
    log.info("CNPJs distintos: %d", len(cnpjs))


# --------------------------------------------------------------------------- etapa 2: Receita

def filtrar_estabelecimentos(pasta: Path, parte: int, cnpjs: Iterable[str]) -> dict[str, dict]:
    completos = set(cnpjs)
    basicos = {c[:8] for c in completos}
    out: dict[str, dict] = {}
    arq = pasta / f"Estabelecimentos{parte}.zip"
    if not arq.exists():
        return out
    for c in linhas_csv_zip(arq, basicos):
        if len(c) < 21:
            continue
        cnpj = c[0] + c[1] + c[2]
        if cnpj in completos:
            out[cnpj] = {"situacao": c[5], "dataSituacao": data_iso(c[6]), "abertura": data_iso(c[10])}
    return out


# --------------------------------------------------------------------------- etapa 3: publicar

def ler_notas(path: Path) -> Iterator[dict]:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for linha in f:
            yield json.loads(linha)


def nota_curta(n: dict) -> dict:
    return {k: v for k, v in {
        "data": n["data"], "tipo": n["tipo"], "fornecedor": n["fornecedor"],
        "doc": n["doc_fornecedor"], "numero": n["numero"], "valor": n["valor"], "url": n["url"],
    }.items() if v not in (None, "")}


def publicar(notas: list[dict], estab: dict[str, dict], out_dir: Path, mes_rf: str | None) -> dict:
    if out_dir.exists():
        shutil.rmtree(out_dir)
    pessoas: dict[tuple, dict] = {}
    totais_tipo: dict[tuple, float] = defaultdict(float)
    anos = sorted({n["ano"] for n in notas})
    resumo_ano: dict[int, dict] = {a: {"camara": {"total": 0.0, "notas": 0, "liderancas": 0.0},
                                       "senado": {"total": 0.0, "notas": 0}} for a in anos}
    por_pessoa: dict[tuple, list[dict]] = defaultdict(list)
    for n in notas:
        r = resumo_ano[n["ano"]][n["casa"]]
        if n["lideranca"]:
            r["liderancas"] += n["valor"]
            continue
        r["total"] += n["valor"]
        r["notas"] += 1
        chave = (n["casa"], n["id"])
        p = pessoas.setdefault(chave, {"nome": n["nome"], "partido": n["partido"], "uf": n["uf"], "ultima": ""})
        marca = n["data"] or f"{n['ano']}-{n['mes']:02d}"
        if marca >= p["ultima"]:  # partido e UF da nota mais recente
            p.update(ultima=marca, nome=n["nome"] or p["nome"], partido=n["partido"] or p["partido"], uf=n["uf"] or p["uf"])
        totais_tipo[(n["casa"], n["id"], n["ano"], n["tipo"])] += n["valor"]
        por_pessoa[chave].append(n)

    uf_de = {k: v["uf"] for k, v in pessoas.items()}
    curva = fora_da_curva(totais_tipo, uf_de)
    repetidas_por: dict[tuple, list[list[dict]]] = defaultdict(list)
    for g in notas_repetidas(n for ns in por_pessoa.values() for n in ns):
        repetidas_por[(g[0]["casa"], g[0]["id"], g[0]["ano"])].append(g)

    ranking: dict[int, list] = defaultdict(list)
    contagem = Counter()
    for (casa, pid), ns in por_pessoa.items():
        p = pessoas[(casa, pid)]
        arquivo = {"versao": 1, "casa": casa, "id": pid, "nome": p["nome"], "partido": p["partido"],
                   "uf": p["uf"], "fonte": FONTES[casa]["nome"], "fonteUrl": FONTES[casa]["url"], "anos": {}}
        por_ano: dict[int, list[dict]] = defaultdict(list)
        for n in ns:
            por_ano[n["ano"]].append(n)
        for ano, lista in sorted(por_ano.items()):
            tipos: dict[str, list] = defaultdict(lambda: [0.0, 0])
            forn: dict[str, dict] = {}
            fora_do_ar = []
            for n in lista:
                tipos[n["tipo"]][0] += n["valor"]
                tipos[n["tipo"]][1] += 1
                k = n["doc_fornecedor"] or n["fornecedor"]
                f = forn.setdefault(k, {"nome": n["fornecedor"], "doc": n["doc_fornecedor"], "total": 0.0, "notas": 0})
                f["total"] += n["valor"]
                f["notas"] += 1
                if n["valor"] > 0 and len(n["doc_fornecedor"]) == 14:
                    motivo = situacao_na_data(estab.get(n["doc_fornecedor"]), n["data"])
                    if motivo:
                        fora_do_ar.append({**nota_curta(n), "motivo": motivo})
            total = sum(n["valor"] for n in lista)
            maiores = sorted(forn.values(), key=lambda f: -f["total"])[:MAX_FORNECEDORES]
            reps = sorted(repetidas_por.get((casa, pid, ano), []), key=lambda g: -g[0]["valor"] * (len(g) - 1))
            curva_ano = curva.get((casa, pid, ano), [])
            fora_do_ar.sort(key=lambda x: -x["valor"])
            arquivo["anos"][str(ano)] = {
                "total": round(total, 2),
                "notas": len(lista),
                "porTipo": sorted(([t, round(v[0], 2), v[1]] for t, v in tipos.items()), key=lambda x: -x[1]),
                "fornecedores": [{**f, "total": round(f["total"], 2), "parte": round(f["total"] / total, 4) if total > 0 else None} for f in maiores],
                "sinais": {
                    "repetidas": {"quantidade": len(reps), "valorExtra": round(sum(g[0]["valor"] * (len(g) - 1) for g in reps), 2),
                                  "itens": [[nota_curta(n) for n in g] for g in reps[:MAX_LISTA]]},
                    "foraDoAr": {"quantidade": len(fora_do_ar), "valor": round(sum(x["valor"] for x in fora_do_ar), 2),
                                 "itens": fora_do_ar[:MAX_LISTA]},
                    "foraDaCurva": curva_ano,
                },
            }
            n_sinais = len(reps) + len(fora_do_ar) + len(curva_ano)
            contagem["repetidas"] += len(reps)
            contagem["foraDoAr"] += len(fora_do_ar)
            contagem["foraDaCurva"] += len(curva_ano)
            # [casa, id, nome, partido, uf, total, notas, sinais]
            ranking[ano].append([casa, pid, p["nome"], p["partido"], p["uf"], round(total, 2), len(lista), n_sinais])
        write_json(out_dir / "parlamentares" / f"{casa}-{pid}.json", arquivo)

    for lst in ranking.values():
        lst.sort(key=lambda x: -x[5])
    resumo = {
        "versao": 1,
        "atualizado": datetime.now(timezone.utc).date().isoformat(),
        "receita": mes_rf,
        "fontes": FONTES,
        "anos": anos,
        "totais": {str(a): {c: {k: round(v, 2) if isinstance(v, float) else v for k, v in d.items()}
                            for c, d in resumo_ano[a].items()} for a in anos},
        "ranking": {str(a): ranking[a] for a in anos},
        "regras": {"vezesMediana": VEZES_MEDIANA, "acimaMedianaMin": ACIMA_MEDIANA_MIN, "minPares": MIN_PARES},
    }
    write_json(out_dir / "resumo.json", resumo)
    log.info("publicado: %d parlamentares; sinais %s", len(por_pessoa), dict(contagem))
    return dict(contagem)


# --------------------------------------------------------------------------- CLI

def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser(prog="observa_etl.cotas")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("preparar")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--ano-final", type=int, default=date.today().year)
    sub.add_parser("mes")
    r = sub.add_parser("receita")
    r.add_argument("--parte", type=int, required=True)
    r.add_argument("--pasta", type=Path, required=True)
    r.add_argument("--cnpjs", type=Path, required=True)
    r.add_argument("--out", type=Path, required=True)
    u = sub.add_parser("publicar")
    u.add_argument("--work", type=Path, required=True)
    u.add_argument("--out-dir", type=Path, required=True)
    u.add_argument("--mes")
    a = ap.parse_args(argv)

    if a.cmd == "preparar":
        preparar(a.out, a.ano_final)
    elif a.cmd == "mes":
        print(mes_receita())
    elif a.cmd == "receita":
        cnpjs = [c for c in a.cnpjs.read_text().split() if c]
        write_json(a.out, filtrar_estabelecimentos(a.pasta, a.parte, cnpjs))
    elif a.cmd == "publicar":
        estab: dict[str, dict] = {}
        for f in sorted(a.work.glob("receita-*.json")):
            estab.update(json.loads(f.read_text(encoding="utf-8")))
        log.info("estabelecimentos da Receita: %d", len(estab))
        notas = list(ler_notas(a.work / "notas.jsonl.gz"))
        publicar(notas, estab, a.out_dir, a.mes)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
