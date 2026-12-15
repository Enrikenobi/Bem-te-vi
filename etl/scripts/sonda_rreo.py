"""Sonda temporária: imprime as linhas dos anexos 08 e 12 do RREO (6º bimestre)."""
import json, sys, urllib.parse
sys.path.insert(0, "etl")
from observa_etl.http import fetch_json
BASE = "https://apidatalake.tesouro.gov.br/ords/siconfi/tt/rreo"
for ente in ["3550308", "3106200", "2927408", "1100015", "35", "31", "53"]:
    for anexo in ["RREO-Anexo 08", "RREO-Anexo 12", "RREO-Anexo 03"]:
        esfera = "E" if len(ente) == 2 else "M"
        q = urllib.parse.urlencode({"an_exercicio": 2025, "nr_periodo": 6, "co_tipo_demonstrativo": "RREO", "no_anexo": anexo, "co_esfera": esfera, "id_ente": ente}, quote_via=urllib.parse.quote)
        try:
            items = fetch_json(f"{BASE}?{q}").get("items", [])
        except Exception as e:
            print("ERRO", ente, anexo, e); continue
        print(f"=== {ente} {anexo}: {len(items)} linhas")
        if anexo == "RREO-Anexo 03":
            items = [i for i in items if "RECEITA CORRENTE L" in (i.get("conta") or "").upper()][:6]
        for i in items:
            if ente not in ("3550308", "35") and anexo != "RREO-Anexo 03":
                c = (i.get("conta") or "").upper()
                if not any(k in c for k in ("PERCENT", "%", "MÍNIMO", "MINIMO", "70", "APLICA")):
                    continue
            print(json.dumps({k: i.get(k) for k in ("cod_conta", "conta", "coluna", "valor", "rotulo")}, ensure_ascii=False))
