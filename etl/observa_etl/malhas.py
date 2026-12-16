"""Contornos dos municípios e estados (malhas do IBGE) já projetados em caminhos SVG.

O site desenha o mapa municipal sem biblioteca de geografia: o ETL baixa a malha simplificada do
IBGE (TopoJSON, qualidade mínima), projeta cada ponto num plano de 1000 de largura e grava os
caminhos SVG com coordenadas relativas e uma casa decimal (cerca de 400 m no terreno).
"""

from __future__ import annotations

import json
import logging
import math
import urllib.request

log = logging.getLogger("observa_etl")

MALHAS = "https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR"
USER_AGENT = "bem-te-vi-etl/1.0 (+https://github.com/Enrikenobi/bem-te-vi)"
UF_SIGLA = {
    "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO",
    "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA",
    "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS",
    "50": "MS", "51": "MT", "52": "GO", "53": "DF",
}
LARGURA = 1000
# Projeção equiretangular com o paralelo central do Brasil (14° S): distorção pequena no país.
COS_LAT = math.cos(math.radians(-14))


def baixar(intrarregiao: str) -> dict:
    url = f"{MALHAS}?intrarregiao={intrarregiao}&formato=application/json&qualidade=minima"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read())


def _arcos(topo: dict) -> list[list[tuple[float, float]]]:
    """Arcos do TopoJSON em longitude e latitude (desfaz a quantização e o delta)."""
    t = topo.get("transform")
    out = []
    for arco in topo["arcs"]:
        if t:
            x = y = 0
            pontos = []
            for dx, dy in arco:
                x, y = x + dx, y + dy
                pontos.append((x * t["scale"][0] + t["translate"][0], y * t["scale"][1] + t["translate"][1]))
        else:
            pontos = [tuple(p) for p in arco]
        out.append(pontos)
    return out


def _anel(indices: list[int], arcos: list) -> list[tuple[float, float]]:
    pontos: list[tuple[float, float]] = []
    for i in indices:
        arco = arcos[i] if i >= 0 else list(reversed(arcos[~i]))
        pontos.extend(arco if not pontos else arco[1:])
    return pontos


def poligonos(geom: dict, arcos: list) -> list[list[list[tuple[float, float]]]]:
    if geom["type"] == "Polygon":
        return [[_anel(a, arcos) for a in geom["arcs"]]]
    if geom["type"] == "MultiPolygon":
        return [[_anel(a, arcos) for a in pol] for pol in geom["arcs"]]
    return []


class Projecao:
    def __init__(self, lon_min: float, lat_max: float, lon_max: float, lat_min: float):
        self.lon0, self.lat0 = lon_min, lat_max
        self.k = LARGURA / ((lon_max - lon_min) * COS_LAT)
        self.altura = math.ceil((lat_max - lat_min) * self.k)

    def __call__(self, lon: float, lat: float) -> tuple[int, int]:
        """-> coordenadas em décimos de unidade (inteiros), para o caminho relativo."""
        return round((lon - self.lon0) * COS_LAT * self.k * 10), round((self.lat0 - lat) * self.k * 10)


def _num(decimos: int) -> str:
    texto = f"{decimos / 10:.1f}".rstrip("0").rstrip(".")
    return texto.replace("0.", ".", 1) if texto.startswith(("0.", "-0.")) else texto


def caminho(pols: list, proj: Projecao) -> tuple[str, list[int]]:
    """-> (atributo d do SVG, caixa [x, y, largura, altura] em unidades do mapa)."""
    partes = []
    xs, ys = [], []
    for pol in pols:
        for anel in pol:
            pts = [proj(lon, lat) for lon, lat in anel]
            limpo = [p for i, p in enumerate(pts) if i == 0 or p != pts[i - 1]]
            if len(limpo) > 1 and limpo[-1] == limpo[0]:
                limpo.pop()  # o "z" já fecha o anel
            if len(limpo) < 3:
                continue
            x0, y0 = limpo[0]
            seq = [f"M{_num(x0)} {_num(y0)}l"]
            px, py = x0, y0
            deltas = []
            for x, y in limpo[1:]:
                deltas.append(f"{_num(x - px)} {_num(y - py)}")
                px, py = x, y
            partes.append(seq[0] + " ".join(deltas) + "z")
            xs += [p[0] for p in limpo]
            ys += [p[1] for p in limpo]
    if not xs:
        return "", [0, 0, 0, 0]
    caixa = [min(xs) / 10, min(ys) / 10, (max(xs) - min(xs)) / 10, (max(ys) - min(ys)) / 10]
    return "".join(partes), [round(v, 1) for v in caixa]


def build_mapa(topo_municipios: dict, topo_ufs: dict) -> dict:
    """-> {"largura", "altura", "ufs": {sigla: {d, caixa}}, "municipios": {codigo: d}}."""
    def objeto(topo):
        return next(iter(topo["objects"].values()))["geometries"]

    arcos_uf = _arcos(topo_ufs)
    pontos = [p for geom in objeto(topo_ufs) for pol in poligonos(geom, arcos_uf) for anel in pol for p in anel]
    lons, lats = [p[0] for p in pontos], [p[1] for p in pontos]
    proj = Projecao(min(lons), max(lats), max(lons), min(lats))

    ufs = {}
    for geom in objeto(topo_ufs):
        codigo = str((geom.get("properties") or {}).get("codarea") or geom.get("id"))
        d, caixa = caminho(poligonos(geom, arcos_uf), proj)
        ufs[UF_SIGLA.get(codigo, codigo)] = {"d": d, "caixa": caixa}

    arcos_mun = _arcos(topo_municipios)
    municipios = {}
    for geom in objeto(topo_municipios):
        codigo = str((geom.get("properties") or {}).get("codarea") or geom.get("id"))
        d, _ = caminho(poligonos(geom, arcos_mun), proj)
        if d:
            municipios[codigo] = d
    log.info("Malhas: %d municípios, %d UFs", len(municipios), len(ufs))
    if len(municipios) < 5500:
        raise RuntimeError(f"Malha municipal com só {len(municipios)} municípios")
    return {"versao": 1, "fonte": "IBGE, malhas territoriais (API v3, qualidade mínima)", "largura": LARGURA, "altura": proj.altura, "ufs": ufs, "municipios": municipios}
