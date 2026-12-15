"""Sonda temporária: anexo 14 do RREO de prefeituras que ficaram sem pisos."""
import json, sys
sys.path.insert(0, "etl")
from observa_etl import siconfi
for ente in sys.argv[1:]:
    rows = siconfi.fetch_rreo(ente, 2025, 6, siconfi.ANEXO_RREO_SIMPLIFICADO, "M")
    print(f"=== {ente}: {len(rows)} linhas; pisos={siconfi.summarize_pisos(rows)}")
    for r in rows:
        c = (r.get("cod_conta") or "")
        if any(k in c for k in ("Minimo", "Saude", "Ensino", "FUNDEB", "Fundeb")):
            print(json.dumps({k: r.get(k) for k in ("cod_conta", "coluna", "valor")}, ensure_ascii=False))
    if not rows:
        todos = siconfi.fetch_paginated("rreo", {"an_exercicio": 2025, "nr_periodo": 6, "co_tipo_demonstrativo": "RREO", "co_esfera": "M", "id_ente": ente})
        print("sem anexo 14; anexos:", sorted({r.get("anexo") for r in todos}), "demonstrativos:", sorted({r.get("demonstrativo") for r in todos}))
        simp = siconfi.fetch_paginated("rreo", {"an_exercicio": 2025, "nr_periodo": 6, "co_tipo_demonstrativo": "RREO Simplificado", "co_esfera": "M", "id_ente": ente})
        print("RREO Simplificado:", len(simp), sorted({r.get("anexo") for r in simp}))
