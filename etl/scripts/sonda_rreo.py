"""Sonda temporária: lista os anexos do RREO (6º bimestre) e imprime os de educação e saúde."""
import json, sys, urllib.parse
from collections import Counter
sys.path.insert(0, "etl")
from observa_etl.http import fetch_json
BASE = "https://apidatalake.tesouro.gov.br/ords/siconfi/tt/rreo"

def todos(params):
    out, offset = [], 0
    while True:
        q = urllib.parse.urlencode({**params, "offset": offset}, quote_via=urllib.parse.quote)
        p = fetch_json(f"{BASE}?{q}")
        out += p.get("items", [])
        if not p.get("hasMore") or not p.get("items"):
            return out
        offset += len(p["items"])

for ente in ["3550308", "1100015", "35", "53"]:
    esfera = "E" if len(ente) == 2 else "M"
    items = todos({"an_exercicio": 2025, "nr_periodo": 6, "co_tipo_demonstrativo": "RREO", "co_esfera": esfera, "id_ente": ente})
    print(f"=== {ente}: {len(items)} linhas;", dict(Counter(i.get("anexo") for i in items)))
    for i in items:
        anexo = i.get("anexo") or ""
        if "08" in anexo or "12" in anexo:
            c = (i.get("conta") or "").upper()
            if ente in ("3550308", "35") or any(k in c for k in ("PERCENT", "%", "MÍNIMO", "MINIMO", "APLICA")):
                print(json.dumps({k: i.get(k) for k in ("anexo", "cod_conta", "conta", "coluna", "valor", "rotulo")}, ensure_ascii=False))
