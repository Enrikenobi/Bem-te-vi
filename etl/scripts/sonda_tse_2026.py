"""Sonda temporária: prefeitos eleitos em 2024 que aparecem como candidatos em 2026."""
import collections, sys
sys.path.insert(0, ".")
from observa_etl.politica import baixar_zip, csvs_do_zip, ELEITO
from observa_etl.text import normalize_name
c26 = list(csvs_do_zip(baixar_zip("consulta_cand/consulta_cand_2026.zip")))
for l in c26:
    if l["SG_UF"] == "AM" and l["DS_CARGO"] in ("GOVERNADOR", "SENADOR"):
        print("AM", l["DS_CARGO"], l["NM_CANDIDATO"], l["NM_URNA_CANDIDATO"], l["DT_NASCIMENTO"], l["NR_CPF_CANDIDATO"][:3], l["DS_SIT_TOT_TURNO"])
por_nome = collections.defaultdict(list); por_nasc = collections.defaultdict(list)
for l in c26:
    por_nome[(normalize_name(l["NM_CANDIDATO"]), l["DT_NASCIMENTO"])].append(l)
    por_nasc[(l["SG_UF"], l["DT_NASCIMENTO"])].append(l)
n = 0; casados = 0; so_nasc = 0
for l in csvs_do_zip(baixar_zip("consulta_cand/consulta_cand_2024.zip")):
    if l.get("DS_CARGO", "").upper() not in ("PREFEITO", "VICE-PREFEITO") or l.get("DS_SIT_TOT_TURNO", "").upper() not in ELEITO:
        continue
    n += 1
    k = (normalize_name(l["NM_CANDIDATO"]), l["DT_NASCIMENTO"])
    if k in por_nome:
        casados += 1
        m = por_nome[k][0]
        print("CASA", l["DS_CARGO"], l["SG_UF"], l["NM_UE"], "|", l["NM_URNA_CANDIDATO"], "->", m["DS_CARGO"], m["NM_URNA_CANDIDATO"], m["DS_SIT_TOT_TURNO"], "cpf24", l["NR_CPF_CANDIDATO"][:4])
    else:
        for m in por_nasc.get((l["SG_UF"], l["DT_NASCIMENTO"]), []):
            a, b = set(normalize_name(l["NM_CANDIDATO"]).split()), set(normalize_name(m["NM_CANDIDATO"]).split())
            if len(a & b) >= 2:
                so_nasc += 1
                print("QUASE", l["DS_CARGO"], l["SG_UF"], l["NM_UE"], "|", l["NM_CANDIDATO"], "~", m["NM_CANDIDATO"], m["DS_CARGO"])
print("eleitos 2024", n, "casados", casados, "quase", so_nasc)
