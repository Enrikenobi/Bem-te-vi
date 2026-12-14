"""Sonda temporária: onde ficam as suplementares de 2025/2026."""
import collections, sys
sys.path.insert(0, ".")
from observa_etl.politica import baixar_zip, csvs_do_zip
c = collections.Counter()
for l in csvs_do_zip(baixar_zip("consulta_cand/consulta_cand_2024.zip")):
    if "SUPLEMENTAR" in (l.get("NM_TIPO_ELEICAO") or "").upper():
        c[(l["DT_ELEICAO"][-4:], l["SG_UF"])] += 1
        if l["NM_UE"] in ("VIAMÃO", "CACHOEIRINHA", "ITAGUAÍ", "CABEDELO"): print("SUP", l["NM_UE"], l["DT_ELEICAO"], l["DS_CARGO"], l["NM_URNA_CANDIDATO"], l["DS_SIT_TOT_TURNO"])
print("SUPLEMENTARES", sorted(c.items()))
for ano in (2025, 2026):
    for nome in (f"consulta_cand_suplementar/consulta_cand_suplementar_{ano}.zip",):
        try: baixar_zip(nome); print("EXISTE", nome)
        except Exception as e: print("NAO", nome, e)
