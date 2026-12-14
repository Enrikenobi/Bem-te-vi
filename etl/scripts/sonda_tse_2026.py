"""Sonda temporária: formato dos arquivos do TSE de 2025/2026."""
import collections, sys
sys.path.insert(0, ".")
from observa_etl.politica import baixar_zip, csvs_do_zip
for ano in (2025, 2026):
    try:
        z = baixar_zip(f"consulta_cand/consulta_cand_{ano}.zip")
    except Exception as e:
        print(ano, "ERRO", e); continue
    cab = None; cargos = collections.Counter(); sit = collections.Counter(); det = collections.Counter(); tipo = collections.Counter(); n = 0
    amostra = []
    for l in csvs_do_zip(z):
        n += 1
        if cab is None: cab = list(l); print(ano, "CABECALHO", cab)
        cargos[l.get("DS_CARGO")] += 1; sit[l.get("DS_SITUACAO_CANDIDATURA")] += 1; det[l.get("DS_DETALHE_SITUACAO_CAND")] += 1; tipo[(l.get("NM_TIPO_ELEICAO"), l.get("DS_ELEICAO"))] += 1
        if "DAVID ANTONIO ABISAI" in (l.get("NM_CANDIDATO") or "") or "EDUARDO DA COSTA PAES" in (l.get("NM_CANDIDATO") or ""):
            amostra.append(l)
    print(ano, "linhas", n); print("cargos", cargos.most_common()); print("situacao", sit.most_common()); print("detalhe", det.most_common()); print("tipo", tipo.most_common(30))
    for a in amostra: print("AMOSTRA", a)
