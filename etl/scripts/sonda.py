"""Sonda de fontes (temporária): imprime o que cada endpoint devolve."""
import json, re, urllib.request, urllib.parse, ssl, sys, traceback

UA = {"User-Agent": "bem-te-vi-etl/1.0 (+https://github.com/Enrikenobi/bem-te-vi)"}

def get(url, data=None, timeout=120, n=None):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        b = r.read(n) if n else r.read()
        return r.status, r.headers, b

def tenta(nome, fn):
    print(f"\n===== {nome}", flush=True)
    try:
        fn()
    except Exception:
        traceback.print_exc(limit=2)
        sys.stdout.flush()

def tabnet_pni():
    for d in ["bd_pni/cpnibr.def", "pni/cnv/cpniuf.def", "bd_pni/dpnibr.def"]:
        try:
            s, h, b = get(f"http://tabnet.datasus.gov.br/cgi/deftohtm.exe?{d}")
            t = b.decode("latin-1")
            print(d, s, len(t))
            print(" arquivos:", sorted(set(re.findall(r'value="([^"]+\.dbf)"', t, re.I)))[-15:])
            print(" selects:", re.findall(r'<select[^>]*name="([^"]+)"', t, re.I))
            m = re.search(r'name="Incremento".*?</select>', t, re.S | re.I)
            print(" incrementos:", re.findall(r'<option[^>]*>([^<]+)', m.group(0))[:20] if m else None)
            m = re.search(r'name="SImunobiol.*?</select>', t, re.S | re.I)
            print(" imuno:", re.findall(r'<option[^>]*value="([^"]*)"[^>]*>([^<]+)', m.group(0))[:60] if m else None)
        except Exception as e:
            print(d, "ERRO", e)

def ckan():
    for pid in ["doses-aplicadas-pelo-programa-de-nacional-de-imunizacoes-pni-2025", "doses-aplicadas-pelo-programa-de-nacional-de-imunizacoes-pni-2024"]:
        for base in ["https://opendatasus.saude.gov.br", "https://dadosabertos.saude.gov.br"]:
            try:
                s, h, b = get(f"{base}/api/3/action/package_show?id={pid}", timeout=60)
                d = json.loads(b)["result"]
                print(base, pid)
                for r in d["resources"]:
                    print("  ", r.get("name"), r.get("format"), r.get("size"), r.get("url"))
            except Exception as e:
                print(base, pid, "ERRO", e)
    for base in ["https://opendatasus.saude.gov.br", "https://dadosabertos.saude.gov.br"]:
        try:
            s, h, b = get(f"{base}/api/3/action/package_search?q=cobertura%20vacinal&rows=20", timeout=60)
            for p in json.loads(b)["result"]["results"]:
                print(base, "busca:", p["name"], "|", p.get("title"))
        except Exception as e:
            print(base, "busca ERRO", e)

def apidados():
    for u in ["https://apidadosabertos.saude.gov.br/v1/", "https://apidadosabertos.saude.gov.br/docs", "https://apidadosabertos.saude.gov.br/openapi.json"]:
        try:
            s, h, b = get(u, timeout=60)
            t = b.decode("utf-8", "replace")
            print(u, s, len(t))
            paths = re.findall(r'"(/[a-z\-/{}_]+)"\s*:', t)
            print(" paths:", [p for p in paths if "vacin" in p or "imun" in p or "prev" in p][:40], len(paths))
        except Exception as e:
            print(u, "ERRO", e)

def malhas():
    for u in ["https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=municipio&formato=application/json&qualidade=minima",
              "https://servicodados.ibge.gov.br/api/v3/malhas/estados/SE?intrarregiao=municipio&formato=application/json&qualidade=intermediaria"]:
        try:
            s, h, b = get(u, timeout=180)
            d = json.loads(b)
            print(u, s, len(b), d.get("type"), list(d.get("objects", {}).keys()) if "objects" in d else len(d.get("features", [])))
        except Exception as e:
            print(u, "ERRO", e)

tenta("TabNet PNI", tabnet_pni)
tenta("CKAN", ckan)
tenta("apidadosabertos", apidados)
tenta("IBGE malhas", malhas)
