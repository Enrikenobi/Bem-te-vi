"""Sonda de fontes (temporária): formulário de cobertura vacinal do TabNet."""
import re, urllib.request

UA = {"User-Agent": "bem-te-vi-etl/1.0 (+https://github.com/Enrikenobi/bem-te-vi)"}
for d in ["bd_pni/cpnibr.def", "bd_pni/dpnibr.def"]:
    u = f"http://tabnet.datasus.gov.br/cgi/dhdat.exe?{d}"
    t = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=180).read().decode("latin-1")
    print("=====", u, len(t))
    for m in re.finditer(r'<select([^>]*)>(.*?)</select>', t, re.S | re.I):
        attrs, body = m.groups()
        nome = re.search(r'name="?([^"\s>]+)', attrs, re.I)
        opts = re.findall(r'<option([^>]*)>([^<]*)', body, re.I)
        print("SELECT", nome.group(1) if nome else attrs, len(opts))
        for o in opts[:25] + (opts[-5:] if len(opts) > 30 else []):
            print("   ", o[0].strip()[:80], "|", o[1].strip()[:80])
    for m in re.finditer(r'<input([^>]*)>', t, re.I):
        print("INPUT", m.group(1).strip()[:160])
    i = t.find("Notas"); print("NOTAS", re.sub(r"<[^>]+>", " ", t[i:i+4000]) if i >= 0 else "")
