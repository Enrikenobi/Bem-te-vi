"""Sonda temporária: testa as fontes da cota parlamentar (Câmara CEAP e Senado CEAPS).

Não grava nada no repositório. Imprime colunas, linhas, totais de 2025 e alguns
testes forenses simples, para decidir o desenho do ETL.
"""
from __future__ import annotations

import collections
import csv
import io
import json
import math
import sys
import urllib.request
import zipfile

UA = {"User-Agent": "bem-te-vi-etl/1.0 (+https://github.com/Enrikenobi/bem-te-vi)"}
ANO = "2025"


def get(url: str, timeout: int = 180) -> bytes | None:
    try:
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read()
            print(f"OK  {r.status} {len(body):>12,} bytes  {r.headers.get('Content-Type')}  {url}")
            return body
    except Exception as e:  # noqa: BLE001 - sonda
        print(f"ERR {url}: {e}")
        return None


def num(v: str) -> float | None:
    v = (v or "").strip()
    if not v:
        return None
    if "," in v:
        v = v.replace(".", "").replace(",", ".")
    try:
        return float(v)
    except ValueError:
        return None


def benford(vals: list[float]) -> tuple[int, float]:
    d = [int(str(f"{v:e}")[0]) for v in vals if v >= 1]
    n = len(d)
    if not n:
        return 0, float("nan")
    c = collections.Counter(d)
    mad = sum(abs(c[i] / n - math.log10(1 + 1 / i)) for i in range(1, 10)) / 9
    return n, mad


def resumo(nome: str, rows: list[dict], col_valor: str, col_quem: str, col_forn: str, col_tipo: str, col_data: str | None, col_doc: str | None) -> None:
    print(f"\n===== {nome}: {len(rows):,} linhas =====")
    print("colunas:", list(rows[0].keys()))
    for r in rows[:2]:
        print("exemplo:", json.dumps(r, ensure_ascii=False)[:900])
    vals = [num(r.get(col_valor, "")) for r in rows]
    ok = [v for v in vals if v is not None]
    print(f"valores válidos {len(ok):,}; soma R$ {sum(ok):,.2f}; negativos {sum(1 for v in ok if v < 0):,}")
    quem = collections.Counter()
    for r, v in zip(rows, vals):
        if v:
            quem[r.get(col_quem, "")] += v
    print("parlamentares:", len(quem))
    for k, v in quem.most_common(5):
        print(f"  top {k}: R$ {v:,.2f}")
    tipos = collections.Counter()
    for r, v in zip(rows, vals):
        if v:
            tipos[r.get(col_tipo, "")] += v
    for k, v in tipos.most_common(12):
        print(f"  tipo {k}: R$ {v:,.2f}")
    forn = [r.get(col_forn, "") for r in rows]
    so_dig = ["".join(ch for ch in f if ch.isdigit()) for f in forn]
    print("fornecedor com 14 dígitos (CNPJ):", sum(1 for f in so_dig if len(f) == 14), "| 11 dígitos (CPF):", sum(1 for f in so_dig if len(f) == 11), "| vazio:", sum(1 for f in so_dig if not f))
    n, mad = benford(ok)
    print(f"Benford 1º dígito geral: n={n:,} MAD={mad:.4f} (Nigrini: <0,006 próximo; >0,015 não conforme)")
    por = collections.defaultdict(list)
    for r, v in zip(rows, vals):
        if v and v > 0:
            por[r.get(col_quem, "")].append(v)
    elegiveis = {k: benford(v) for k, v in por.items() if len(v) >= 300}
    nc = sum(1 for n_, m in elegiveis.values() if m > 0.015)
    print(f"parlamentares com 300+ notas: {len(elegiveis)}; MAD>0,015: {nc}")
    redondos = sum(1 for v in ok if v >= 100 and abs(v - round(v, -2)) < 0.005)
    print(f"valores >= R$100 múltiplos de 100: {redondos:,} ({redondos / max(1, len(ok)):.1%})")
    if col_doc:
        chave = collections.Counter((r.get(col_forn, ""), r.get(col_doc, ""), r.get(col_valor, "")) for r in rows if r.get(col_doc, "").strip() not in ("", "0", "S/N"))
        dup = sum(c - 1 for c in chave.values() if c > 1)
        print(f"mesma nota (fornecedor+doc+valor) repetida: {dup:,} linhas extras")
    if col_data:
        datas = sorted(r.get(col_data, "") for r in rows if r.get(col_data))
        print("datas de", datas[0] if datas else None, "a", datas[-1] if datas else None)


def camara() -> None:
    for url in [
        f"https://www.camara.leg.br/cotas/Ano-{ANO}.csv.zip",
        f"http://www.camara.leg.br/cotas/Ano-{ANO}.csv.zip",
    ]:
        body = get(url, timeout=600)
        if body:
            break
    else:
        return
    z = zipfile.ZipFile(io.BytesIO(body))
    print("arquivos no zip:", [(i.filename, i.file_size) for i in z.infolist()])
    name = z.namelist()[0]
    raw = z.read(name)
    for enc in ("utf-8-sig", "latin-1"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    print("encoding:", enc)
    dialect_delim = ";" if text[:2000].count(";") > text[:2000].count(",") else ","
    rows = list(csv.DictReader(io.StringIO(text), delimiter=dialect_delim))
    resumo("Câmara CEAP " + ANO, rows, "vlrLiquido", "txNomeParlamentar", "txtCNPJCPF", "txtDescricao", "datEmissao", "txtNumero")
    print("UFs:", collections.Counter(r.get("sgUF") for r in rows).most_common(30))
    print("com link urlDocumento:", sum(1 for r in rows if (r.get("urlDocumento") or "").startswith("http")))
    # API
    get("https://dadosabertos.camara.leg.br/api/v2/deputados?idLegislatura=57&itens=5")
    b = get("https://dadosabertos.camara.leg.br/api/v2/deputados?itens=1&ordem=ASC&ordenarPor=nome")
    if b:
        d = json.loads(b)["dados"][0]
        print("deputado exemplo:", d)
        get(f"https://dadosabertos.camara.leg.br/api/v2/deputados/{d['id']}/despesas?ano={ANO}&itens=2")


def senado() -> None:
    body = None
    for url in [
        f"https://adm.senado.gov.br/adm-dadosabertos/api/v1/senadores/despesas_ceaps/{ANO}",
        f"https://www.senado.gov.br/transparencia/LAI/verba/despesa_ceaps_{ANO}.csv",
        f"https://www12.senado.leg.br/transparencia/LAI/verba/despesa_ceaps_{ANO}.csv",
    ]:
        b = get(url, timeout=300)
        if b and body is None:
            body = (url, b)
    if not body:
        return
    url, b = body
    if b.lstrip()[:1] in (b"[", b"{"):
        data = json.loads(b)
        if isinstance(data, dict):
            print("chaves:", list(data)[:10])
            data = next(v for v in data.values() if isinstance(v, list))
        rows = [{k: ("" if v is None else str(v)) for k, v in r.items()} for r in data]
        cols = rows[0].keys()
        pick = lambda *c: next((x for x in c if x in cols), list(cols)[0])  # noqa: E731
        resumo("Senado CEAPS " + ANO + " (API)", rows, pick("valorReembolsado", "VALOR_REEMBOLSADO"), pick("nomeSenador", "SENADOR"), pick("cpfCnpj", "CNPJ_CPF"), pick("tipoDespesa", "TIPO_DESPESA"), pick("data", "DATA"), pick("documento", "DOCUMENTO"))
    else:
        text = b.decode("latin-1")
        lines = text.splitlines()
        if lines and "ULTIMA ATUALIZACAO" in lines[0].upper():
            print("cabeçalho extra:", lines[0])
            lines = lines[1:]
        rows = list(csv.DictReader(lines, delimiter=";"))
        resumo("Senado CEAPS " + ANO + " (CSV)", rows, "VALOR_REEMBOLSADO", "SENADOR", "CNPJ_CPF", "TIPO_DESPESA", "DATA", "DOCUMENTO")
    get("https://legis.senado.leg.br/dadosabertos/senador/lista/atual.json")


if __name__ == "__main__":
    alvo = sys.argv[1] if len(sys.argv) > 1 else "ambos"
    if alvo in ("camara", "ambos"):
        camara()
    if alvo in ("senado", "ambos"):
        senado()
