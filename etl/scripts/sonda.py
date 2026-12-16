"""Sonda de fontes (temporária): imprime o que cada endpoint devolve."""
import re, urllib.request, sys, traceback

UA = {"User-Agent": "bem-te-vi-etl/1.0 (+https://github.com/Enrikenobi/bem-te-vi)"}

def get(url, timeout=120):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.headers, r.read()

def tenta(nome, fn):
    print(f"\n===== {nome}", flush=True)
    try:
        fn()
    except Exception:
        traceback.print_exc(limit=2)
    sys.stdout.flush()

def tabnet():
    for u in ["http://tabnet.datasus.gov.br/cgi/dhdat.exe?bd_pni/cpnibr.def", "http://tabnet.datasus.gov.br/cgi/deftohtm.exe?pni/cnv/cpnimg.def", "http://tabnet.datasus.gov.br/cgi/deftohtm.exe?pni/cnv/cpniuf.def"]:
        try:
            s, h, b = get(u)
            t = b.decode("latin-1")
            print(u, s, len(t)); print(re.sub(r"\s+", " ", t)[:1500])
            print(" arquivos:", sorted(set(re.findall(r'value="([^"]+\.dbf)"', t, re.I)))[-15:])
        except Exception as e:
            print(u, "ERRO", e)

def opendatasus():
    for u in ["http://opendatasus.saude.gov.br/api/3/action/package_show?id=doses-aplicadas-pelo-programa-de-nacional-de-imunizacoes-pni-2025",
              "https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/", "https://arquivosdadosabertos.saude.gov.br/dados/"]:
        try:
            s, h, b = get(u, timeout=60)
            print(u, s, len(b)); print(b[:1500].decode("utf-8", "replace"))
        except Exception as e:
            print(u, "ERRO", e)

tenta("TabNet", tabnet)
tenta("OpenDataSUS", opendatasus)
