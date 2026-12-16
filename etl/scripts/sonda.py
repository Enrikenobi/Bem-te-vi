"""Sonda temporária: formato da tabela de cobertura do TabNet PNI."""
import logging, re, sys
sys.path.insert(0, "etl")
from observa_etl import vacinas as v
logging.basicConfig(level=logging.INFO)
form = v.opcoes(v._abrir(f"{v.TABNET}/dhdat.exe?{v.DEF}"))
resp = v._abrir(f"{v.TABNET}/webtabx.exe?{v.DEF}", v.corpo(form, "Penta", 2022))
for chave in ["110001", "<PRE", "<pre", "<table", "<TABLE", ".csv", "href="]:
    for m in list(re.finditer(re.escape(chave), resp))[:3]:
        print("==", chave, m.start(), repr(resp[max(0, m.start()-300):m.start()+700]))
