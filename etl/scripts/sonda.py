"""Sonda temporária: uma tabela de cobertura do TabNet PNI."""
import logging, re, sys
sys.path.insert(0, "etl")
from observa_etl import vacinas as v
logging.basicConfig(level=logging.INFO)
form = v.opcoes(v._abrir(f"{v.TABNET}/dhdat.exe?{v.DEF}"))
print("anos", v.anos(form))
print("selects", list(form))
resp = v._abrir(f"{v.TABNET}/webtabx.exe?{v.DEF}", v.corpo(form, "Penta", 2022))
print(len(resp)); print(resp[:1500]); print("...", resp[-800:])
d = v.ler_prn(resp)
print("municipios", len(d), list(d.items())[:5], d.get("355030"), d.get("230440"))
