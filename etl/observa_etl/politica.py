"""Quem governa e quanto custa a câmara: eleitos do TSE (2008–2024) e despesa do Legislativo.

Etapas (python -m observa_etl.politica <etapa>):
- tse: baixa candidatos, bens e votação do TSE e grava os eleitos por município (código IBGE).
- camara: RGF do Poder Legislativo (pessoal da câmara contra o limite) dos municípios de uma UF.
- publicar: junta tudo com a DCA já publicada em public/data/v2 e grava public/data/v2/politica.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import statistics
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Iterable, Iterator

from .http import fetch_bytes
from .siconfi import fetch_paginated
from .text import normalize_name

TSE = "https://cdn.tse.jus.br/estatistica/sead/odsele"
ANOS_ELEICAO = (2008, 2012, 2016, 2020, 2024)
# Eleição geral seguinte à última municipal. Prefeito que se candidata a outro cargo
# precisa renunciar seis meses antes (Constituição, art. 14, § 6º).
ELEICAO_GERAL = 2026
PRAZO_RENUNCIA = {2026: "2026-04-04"}  # seis meses antes de 4/10/2026
FONTE_TSE_CANDIDATOS = "https://dadosabertos.tse.jus.br/dataset/candidatos-{ano}"
# Trocas de prefeito sem nova eleição (morte, cassação sem suplementar etc.), uma por linha, com fonte.
TROCAS_CSV = Path(__file__).resolve().parent.parent / "dados" / "trocas_prefeito.csv"
ELEITO = {"ELEITO", "ELEITO POR QP", "ELEITO POR MÉDIA", "MÉDIA"}
CARGOS = {"PREFEITO": "prefeito", "VICE-PREFEITO": "vice", "VEREADOR": "vereador"}

# Faixas de população para comparar uma câmara com as de cidades do mesmo tamanho.
FAIXAS = [
    (5_000, "Até 5 mil"),
    (10_000, "5 a 10 mil"),
    (20_000, "10 a 20 mil"),
    (50_000, "20 a 50 mil"),
    (100_000, "50 a 100 mil"),
    (500_000, "100 a 500 mil"),
    (float("inf"), "Mais de 500 mil"),
]
LIMITE_PESSOAL_CAMARA = 6.0  # LRF, art. 20, III, a: 6% da RCL para o Legislativo municipal.


# --------------------------------------------------------------------------- utilidades

def read_json(path: Path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def faixa(populacao: int | None) -> str | None:
    if not populacao:
        return None
    for teto, nome in FAIXAS:
        if populacao <= teto:
            return nome
    return None


def numero_br(value: str | None) -> float | None:
    """"6939,80" -> 6939.8; vazio ou "#NULO" -> None."""
    if not value or value.startswith("#") or value.startswith("-"):
        return None
    try:
        return float(value.replace(".", "").replace(",", ".")) if "," in value else float(value)
    except ValueError:
        return None


def data_br(value: str | None) -> date | None:
    try:
        return datetime.strptime(value or "", "%d/%m/%Y").date()
    except ValueError:
        return None


def idade(nascimento: date | None, em: date | None) -> int | None:
    if not nascimento or not em or nascimento.year < 1900:
        return None
    anos = em.year - nascimento.year - ((em.month, em.day) < (nascimento.month, nascimento.day))
    return anos if 18 <= anos <= 110 else None


def limpo(value: str | None) -> str | None:
    if not value or value.startswith("#"):
        return None
    return value.strip()


def titulo(value: str | None) -> str | None:
    """"ENSINO MÉDIO COMPLETO" -> "Ensino médio completo"."""
    value = limpo(value)
    return value[:1].upper() + value[1:].lower() if value else None


def percentil(valores: list[float], q: float) -> float | None:
    if not valores:
        return None
    ordenados = sorted(valores)
    pos = (len(ordenados) - 1) * q
    base = int(pos)
    frac = pos - base
    if base + 1 < len(ordenados):
        return ordenados[base] + (ordenados[base + 1] - ordenados[base]) * frac
    return ordenados[base]


def posicao(valor: float, valores: list[float]) -> float | None:
    """Percentual das cidades do grupo com valor menor que este (0 = o menor, 100 = o maior)."""
    if not valores:
        return None
    menores = sum(1 for v in valores if v < valor)
    return round(100 * menores / len(valores), 1)


# --------------------------------------------------------------------------- TSE

def csvs_do_zip(conteudo: bytes) -> Iterator[dict]:
    """Linhas de todos os CSVs por UF de um ZIP do TSE (pula o arquivo _BRASIL, que repete tudo)."""
    with zipfile.ZipFile(io.BytesIO(conteudo)) as zf:
        for nome in sorted(zf.namelist()):
            if not nome.lower().endswith(".csv") or "BRASIL" in nome.upper():
                continue
            with zf.open(nome) as handle:
                leitor = csv.reader(io.TextIOWrapper(handle, encoding="latin-1"), delimiter=";")
                cabecalho = next(leitor, None)
                if not cabecalho:
                    continue
                for linha in leitor:
                    yield dict(zip(cabecalho, linha))


def baixar_zip(caminho: str) -> bytes:
    return fetch_bytes(f"{TSE}/{caminho}", timeout=600)


def mapa_tse_ibge(linhas: Iterable[dict]) -> dict[str, str]:
    mapa: dict[str, str] = {}
    for linha in linhas:
        tse = (linha.get("CD_MUNICIPIO_TSE") or "").strip().strip('"')
        ibge = (linha.get("CD_MUNICIPIO_IBGE") or "").strip().strip('"')
        if tse and ibge:
            mapa[tse.zfill(5)] = ibge
    return mapa


def carregar_mapa_tse_ibge() -> dict[str, str]:
    return mapa_tse_ibge(csvs_do_zip(baixar_zip("municipio_tse_ibge/municipio_tse_ibge.zip")))


def eleitos_da_eleicao(linhas: Iterable[dict], mapa: dict[str, str]) -> dict[str, list[dict]]:
    """Eleitos de um arquivo consulta_cand, por código IBGE. Inclui eleições suplementares."""
    por_municipio: dict[str, dict[str, dict]] = {}
    for linha in linhas:
        cargo = CARGOS.get((linha.get("DS_CARGO") or "").upper())
        if not cargo or (linha.get("DS_SIT_TOT_TURNO") or "").upper() not in ELEITO:
            continue
        ibge = mapa.get((linha.get("SG_UE") or "").zfill(5))
        if not ibge:
            continue
        eleicao = data_br(linha.get("DT_ELEICAO"))
        nascimento = data_br(linha.get("DT_NASCIMENTO"))
        sq = linha.get("SQ_CANDIDATO") or ""
        pessoa = {
            "sq": sq,
            "cargo": cargo,
            "nome": (linha.get("NM_CANDIDATO") or "").strip(),
            "nomeUrna": (linha.get("NM_URNA_CANDIDATO") or "").strip(),
            "partido": (linha.get("SG_PARTIDO") or "").strip(),
            "uf": (linha.get("SG_UF") or "").strip(),
            "nascimento": nascimento.isoformat() if nascimento else None,
            "eleicao": eleicao.isoformat() if eleicao else None,
            "suplementar": "SUPLEMENTAR" in (linha.get("NM_TIPO_ELEICAO") or "").upper(),
            "genero": titulo(linha.get("DS_GENERO")),
            "idade": idade(nascimento, eleicao),
            "instrucao": titulo(linha.get("DS_GRAU_INSTRUCAO")),
            "ocupacao": titulo(linha.get("DS_OCUPACAO")),
            "cor": titulo(linha.get("DS_COR_RACA")),
            "situacao": "média" if "MÉDIA" in (linha.get("DS_SIT_TOT_TURNO") or "").upper() else "eleito",
            "turno": int(linha.get("NR_TURNO") or 1),
        }
        # O mesmo candidato aparece uma vez por turno: fica a linha do último turno.
        atual = por_municipio.setdefault(ibge, {}).get(sq)
        if atual is None or pessoa["turno"] >= atual["turno"]:
            por_municipio[ibge][sq] = pessoa
    return {ibge: list(pessoas.values()) for ibge, pessoas in por_municipio.items()}


def somar_votos(linhas: Iterable[dict]) -> dict[str, dict[int, int]]:
    """Votos nominais por candidato e turno (o arquivo vem por zona eleitoral)."""
    votos: dict[str, dict[int, int]] = {}
    for linha in linhas:
        sq = linha.get("SQ_CANDIDATO") or ""
        bruto = linha.get("QT_VOTOS_NOMINAIS_VALIDOS") or linha.get("QT_VOTOS_NOMINAIS") or "0"
        try:
            qt = int(bruto)
        except ValueError:
            continue
        turno = int(linha.get("NR_TURNO") or 1)
        por_turno = votos.setdefault(sq, {})
        por_turno[turno] = por_turno.get(turno, 0) + qt
    return votos


def total_votos_prefeito(linhas: Iterable[dict], mapa: dict[str, str]) -> dict[tuple[str, int, str], int]:
    """Votos nominais válidos para prefeito por (município, turno, data da eleição)."""
    totais: dict[tuple[str, int, str], int] = {}
    for linha in linhas:
        if (linha.get("DS_CARGO") or "").upper() != "PREFEITO":
            continue
        ibge = mapa.get((linha.get("SG_UE") or "").zfill(5))
        if not ibge:
            continue
        try:
            qt = int(linha.get("QT_VOTOS_NOMINAIS_VALIDOS") or linha.get("QT_VOTOS_NOMINAIS") or 0)
        except ValueError:
            continue
        eleicao = data_br(linha.get("DT_ELEICAO"))
        chave = (ibge, int(linha.get("NR_TURNO") or 1), eleicao.isoformat() if eleicao else "")
        totais[chave] = totais.get(chave, 0) + qt
    return totais


def somar_bens(linhas: Iterable[dict]) -> dict[str, float]:
    bens: dict[str, float] = {}
    for linha in linhas:
        valor = numero_br(linha.get("VR_BEM_CANDIDATO"))
        if valor is not None:
            sq = linha.get("SQ_CANDIDATO") or ""
            bens[sq] = bens.get(sq, 0.0) + valor
    return bens


CARGO_GERAL = {
    "GOVERNADOR": "governador",
    "VICE-GOVERNADOR": "vice-governador",
    "SENADOR": "senador",
    "1º SUPLENTE": "1º suplente de senador",
    "2º SUPLENTE": "2º suplente de senador",
    "DEPUTADO FEDERAL": "deputado federal",
    "DEPUTADO ESTADUAL": "deputado estadual",
    "DEPUTADO DISTRITAL": "deputado distrital",
    "PRESIDENTE": "presidente",
    "VICE-PRESIDENTE": "vice-presidente",
}
PALAVRAS_LIGACAO = {"da", "de", "do", "das", "dos", "e"}


def tokens_nome(nome: str) -> set[str]:
    return {t for t in normalize_name(nome).split() if t not in PALAVRAS_LIGACAO}


def resultado_geral(valor: str) -> str:
    v = valor.upper()
    if v.startswith("ELEITO"):
        return "eleito"
    if v == "SUPLENTE":
        return "suplente"
    if "TURNO" in v:
        return "2º turno"
    return "não eleito"


def candidaturas_gerais(linhas: Iterable[dict]) -> list[dict]:
    """Candidatos da eleição geral (um por pessoa, com o resultado do último turno).

    A situação do registro vem "#NE" no arquivo; uma linha com resultado "#NULO" é candidatura
    que não chegou à urna (indeferida, cancelada ou retirada) e fica de fora: não dá para
    afirmar que essa pessoa deixou a prefeitura.
    """
    por_sq: dict[str, dict] = {}
    for linha in linhas:
        cargo = CARGO_GERAL.get((linha.get("DS_CARGO") or "").upper())
        resultado = (linha.get("DS_SIT_TOT_TURNO") or "").strip()
        if not cargo or not resultado or resultado.startswith("#"):
            continue
        nascimento = data_br(linha.get("DT_NASCIMENTO"))
        if not nascimento:
            continue
        item = {
            "sq": linha.get("SQ_CANDIDATO") or "",
            "nome": (linha.get("NM_CANDIDATO") or "").strip(),
            "nomeUrna": (linha.get("NM_URNA_CANDIDATO") or "").strip(),
            "uf": (linha.get("SG_UF") or "").strip(),
            "nascimento": nascimento.isoformat(),
            "cargo": cargo,
            "resultado": resultado_geral(resultado),
            "turno": int(linha.get("NR_TURNO") or 1),
        }
        atual = por_sq.get(item["sq"])
        if atual is None or item["turno"] >= atual["turno"]:
            por_sq[item["sq"]] = item
    return list(por_sq.values())


def casar_candidatura(pessoa: dict, por_nome: dict, por_nascimento: dict) -> dict | None:
    """A mesma pessoa na eleição geral: nome completo e data de nascimento iguais.

    Sem CPF (mascarado em 2024), aceita também grafia levemente diferente quando a data de
    nascimento e a UF batem e todos os nomes do mais curto estão no mais longo
    ("Jurandir de Oliveira Araujo" / "Jurandir Oliveira Araujo").
    """
    nascimento = pessoa.get("nascimento")
    if not nascimento:
        return None
    exato = por_nome.get((normalize_name(pessoa.get("nome") or ""), nascimento))
    if exato:
        return exato
    meus = tokens_nome(pessoa.get("nome") or "")
    if len(meus) < 2:
        return None
    for outro in por_nascimento.get((pessoa.get("uf") or "", nascimento), []):
        deles = tokens_nome(outro["nome"])
        curto, longo = sorted((meus, deles), key=len)
        if len(curto) >= 2 and curto <= longo:
            return outro
    return None


def marcar_candidaturas(eleitos: dict[str, list[dict]], candidatos: list[dict], ano: int) -> int:
    """Anota em prefeito e vice eleitos a candidatura na eleição geral. Devolve quantos prefeitos."""
    por_nome: dict = {}
    por_nascimento: dict = {}
    for c in candidatos:
        por_nome.setdefault((normalize_name(c["nome"]), c["nascimento"]), c)
        por_nascimento.setdefault((c["uf"], c["nascimento"]), []).append(c)
    prefeitos = 0
    for pessoas in eleitos.values():
        for p in pessoas:
            if p["cargo"] not in ("prefeito", "vice"):
                continue
            c = casar_candidatura(p, por_nome, por_nascimento)
            if c:
                p["candidatura"] = {"ano": ano, "cargo": c["cargo"], "uf": c["uf"], "resultado": c["resultado"]}
                prefeitos += p["cargo"] == "prefeito"
    return prefeitos


def build_tse(anos: Iterable[int] = ANOS_ELEICAO) -> dict:
    mapa = carregar_mapa_tse_ibge()
    print(f"TSE→IBGE: {len(mapa)} municípios", flush=True)
    eleicoes: dict[int, dict[str, list[dict]]] = {}
    for ano in anos:
        eleicoes[ano] = eleitos_da_eleicao(csvs_do_zip(baixar_zip(f"consulta_cand/consulta_cand_{ano}.zip")), mapa)
        total = sum(len(v) for v in eleicoes[ano].values())
        print(f"{ano}: {total} eleitos em {len(eleicoes[ano])} municípios", flush=True)

    ultimo = max(eleicoes)
    candidaturas_ok = False
    try:
        candidatos = candidaturas_gerais(csvs_do_zip(baixar_zip(f"consulta_cand/consulta_cand_{ELEICAO_GERAL}.zip")))
        n = marcar_candidaturas(eleicoes[ultimo], candidatos, ELEICAO_GERAL)
        candidaturas_ok = bool(candidatos)
        print(f"{ELEICAO_GERAL}: {len(candidatos)} candidatos; {n} prefeitos eleitos em {ultimo} se candidataram", flush=True)
    except Exception as erro:  # falha na fonte: o publicar mantém as renúncias já publicadas
        print(f"{ELEICAO_GERAL}: candidatos indisponíveis ({erro})", flush=True)
    for pessoas in eleicoes[ultimo].values():
        for p in pessoas:
            p.pop("nascimento", None)
            p.pop("uf", None)
    # Das eleições antigas só fica o que entra no histórico e na renovação da câmara.
    for ano, municipios in eleicoes.items():
        if ano == ultimo:
            continue
        for pessoas in municipios.values():
            for p in pessoas:
                for campo in ("instrucao", "ocupacao", "cor", "idade", "situacao", "uf", "nascimento"):
                    p.pop(campo, None)
    votacao = baixar_zip(f"votacao_candidato_munzona/votacao_candidato_munzona_{ultimo}.zip")
    votos = somar_votos(csvs_do_zip(votacao))
    totais = total_votos_prefeito(csvs_do_zip(votacao), mapa)
    bens = somar_bens(csvs_do_zip(baixar_zip(f"bem_candidato/bem_candidato_{ultimo}.zip")))
    print(f"votos de {len(votos)} candidatos, bens de {len(bens)}", flush=True)

    for pessoas in eleicoes[ultimo].values():
        for p in pessoas:
            turnos = votos.get(p["sq"], {})
            if turnos:
                p["votos"] = turnos.get(p["turno"], max(turnos.values()))
            if p["sq"] in bens:
                p["bens"] = round(bens[p["sq"]], 2)
    # Percentual dos votos válidos do prefeito no turno em que se elegeu.
    for ibge, pessoas in eleicoes[ultimo].items():
        for p in pessoas:
            if p["cargo"] == "prefeito" and "votos" in p:
                total = totais.get((ibge, p["turno"], p["eleicao"] or ""))
                if total:
                    p["votosPct"] = round(100 * p["votos"] / total, 1)
    return {
        "geradoEm": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "anos": sorted(eleicoes),
        "candidaturasGerais": {"ano": ELEICAO_GERAL, "ok": candidaturas_ok},
        "eleicoes": {str(ano): dados for ano, dados in eleicoes.items()},
    }


# --------------------------------------------------------------------------- composição da câmara

def chave_pessoa(p: dict) -> str:
    """Mesma pessoa em eleições diferentes do mesmo município: nome completo normalizado.

    O CPF vem mascarado em 2024, então o nome é o único elo estável. Homônimos no mesmo
    município são raros o bastante para o indicador agregado.
    """
    return normalize_name(p.get("nome") or "")


def renovacao(atuais: list[dict], anteriores: list[dict]) -> float | None:
    """Percentual dos vereadores eleitos que não estavam na legislatura anterior."""
    if not atuais or not anteriores:
        return None
    antes = {chave_pessoa(p) for p in anteriores}
    novos = sum(1 for p in atuais if chave_pessoa(p) not in antes)
    return round(100 * novos / len(atuais), 1)


def composicao(vereadores: list[dict]) -> dict:
    partidos: dict[str, int] = {}
    for v in vereadores:
        partidos[v["partido"]] = partidos.get(v["partido"], 0) + 1
    mulheres = sum(1 for v in vereadores if (v.get("genero") or "").lower().startswith("femin"))
    idades = [v["idade"] for v in vereadores if v.get("idade")]
    return {
        "vagas": len(vereadores),
        "mulheres": mulheres,
        "mulheresPct": round(100 * mulheres / len(vereadores), 1) if vereadores else None,
        "idadeMediana": statistics.median(idades) if idades else None,
        "partidos": [
            {"sigla": sigla, "vereadores": n}
            for sigla, n in sorted(partidos.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
    }


def pessoa_publica(p: dict, *, reeleito: bool | None = None) -> dict:
    campos = ("nome", "nomeUrna", "partido", "genero", "idade", "instrucao", "ocupacao", "cor", "votos", "votosPct", "bens")
    out = {k: p[k] for k in campos if p.get(k) is not None}
    if p["cargo"] == "vereador":
        out["situacao"] = p["situacao"]
    if reeleito is not None:
        out["reeleito"] = reeleito
    return out


def mandato(ano: int) -> str:
    """Eleição de 2024 -> "2025–2028". Uma suplementar completa o mesmo mandato."""
    return f"{ano + 1}–{ano + 4}"


def pessoa_curta(p: dict) -> dict:
    out = {k: p[k] for k in ("nome", "nomeUrna", "partido", "genero") if p.get(k)}
    return out


def saida_por_candidatura(prefeito: dict, vice: dict | None) -> dict | None:
    """Prefeito eleito que se candidatou na eleição geral: renunciou até o prazo legal.

    Quem assume é o vice, a não ser que ele também tenha sido candidato (aí também precisou
    sair, e quem governa não está em nenhuma base nacional)."""
    c = prefeito.get("candidatura")
    if not c:
        return None
    ano = c["ano"]
    out = {
        "origem": "tse",
        "motivo": "renuncia-eleicao",
        "data": PRAZO_RENUNCIA.get(ano, f"{ano}-04-04"),
        "dataPrazo": True,
        "saiu": pessoa_curta(prefeito),
        "candidatura": c,
        "definitivo": True,
        "fonte": {
            "titulo": f"TSE, candidaturas de {ano} (registro de {prefeito.get('nomeUrna') or prefeito.get('nome')})",
            "url": FONTE_TSE_CANDIDATOS.format(ano=ano),
        },
    }
    if vice and not vice.get("candidatura"):
        out["emExercicio"] = {**pessoa_curta(vice), "papel": "vice"}
    elif vice:
        out["viceSaiu"] = {**pessoa_curta(vice), "candidatura": vice["candidatura"]}
    return out


def ler_trocas(caminho: Path = TROCAS_CSV) -> dict[str, list[dict]]:
    """Trocas curadas (uma linha por troca, sempre com fonte), por código IBGE."""
    if not caminho.exists():
        return {}
    trocas: dict[str, list[dict]] = {}
    with caminho.open(encoding="utf-8", newline="") as handle:
        for linha in csv.DictReader(line for line in handle if not line.startswith("#")):
            codigo = (linha.get("codigo_ibge") or "").strip()
            url = (linha.get("fonte_url") or "").strip()
            if not codigo or not url.startswith("https://"):
                raise ValueError(f"Troca sem código IBGE ou sem fonte https: {linha}")
            trocas.setdefault(codigo, []).append({k: (v or "").strip() for k, v in linha.items()})
    for lista in trocas.values():
        lista.sort(key=lambda t: t.get("data") or "")
    return trocas


def manter_renuncia_anterior(governo: dict | None, anterior: dict | None) -> dict | None:
    """Sem o arquivo de candidaturas nesta rodada, a renúncia já publicada continua valendo
    (desde que o prefeito eleito seja o mesmo)."""
    ex = (anterior or {}).get("exercicio")
    if not governo or not ex or ex.get("origem") != "tse" or governo.get("exercicio"):
        return governo
    if ((anterior.get("prefeito") or {}).get("nome")) != ((governo.get("prefeito") or {}).get("nome")):
        return governo
    return {**governo, "exercicio": ex}


def aplicar_troca(governo: dict, troca: dict) -> dict:
    """Troca curada (verificada com fonte). Vale sobre a deduzida do TSE; entre curadas, vale a mais recente."""
    atual = governo.get("exercicio")
    if atual and atual.get("origem") == "curada" and (atual.get("data") or "") > (troca.get("data") or ""):
        return governo
    prefeito = governo.get("prefeito") or {}
    vice = governo.get("vice") or {}
    papel = troca.get("assumiu_papel") or "outro"
    if papel == "vice" and vice:
        em_exercicio = {**pessoa_curta(vice), "papel": "vice"}
    elif troca.get("assumiu_nome"):
        em_exercicio = {"nomeUrna": troca["assumiu_nome"], "papel": papel}
        if troca.get("assumiu_partido"):
            em_exercicio["partido"] = troca["assumiu_partido"]
    else:
        em_exercicio = None
    saiu = {"nomeUrna": troca["saiu_nome"]} if troca.get("saiu_nome") else pessoa_curta(prefeito)
    out = {
        "origem": "curada",
        "motivo": troca.get("motivo") or "outro",
        "data": troca.get("data") or None,
        "dataPrazo": False,
        "saiu": saiu or None,
        "definitivo": (troca.get("definitivo") or "sim").lower() == "sim",
        "fonte": {"titulo": troca.get("fonte_titulo") or troca["fonte_url"], "url": troca["fonte_url"]},
    }
    if atual and atual.get("candidatura") and not troca.get("saiu_nome"):
        out["candidatura"] = atual["candidatura"]
    if troca.get("nota"):
        out["nota"] = troca["nota"]
    if em_exercicio:
        out["emExercicio"] = em_exercicio
    return {**governo, "exercicio": {k: v for k, v in out.items() if v is not None}}


def quem_governa(ibge: str, eleicoes: dict[int, dict[str, list[dict]]]) -> dict | None:
    anos = sorted(eleicoes)
    if not anos:
        return None
    historico: list[dict] = []
    for ano in anos:
        pessoas = eleicoes[ano].get(ibge, [])
        prefeitos = sorted((p for p in pessoas if p["cargo"] == "prefeito"), key=lambda p: p["eleicao"] or "")
        vices = [p for p in pessoas if p["cargo"] == "vice"]
        for p in prefeitos:
            vice = next((v for v in vices if v["eleicao"] == p["eleicao"]), None)
            item = {
                "mandato": mandato(ano),
                "eleicao": p["eleicao"],
                "suplementar": p["suplementar"],
                "nome": p["nome"],
                "nomeUrna": p["nomeUrna"],
                "partido": p["partido"],
            }
            if vice:
                item["vice"] = {"nomeUrna": vice["nomeUrna"], "partido": vice["partido"]}
            historico.append(item)

    ultimo = anos[-1]
    pessoas = eleicoes[ultimo].get(ibge, [])
    if not pessoas and not historico:
        return None
    anterior = eleicoes[anos[-2]].get(ibge, []) if len(anos) > 1 else []
    nomes_prefeitos_antes = {chave_pessoa(p) for p in anterior if p["cargo"] == "prefeito"}
    vereadores_antes = [p for p in anterior if p["cargo"] == "vereador"]
    nomes_vereadores_antes = {chave_pessoa(p) for p in vereadores_antes}

    prefeitos = sorted((p for p in pessoas if p["cargo"] == "prefeito"), key=lambda p: p["eleicao"] or "")
    prefeito = prefeitos[-1] if prefeitos else None
    vice = next((v for v in pessoas if v["cargo"] == "vice" and prefeito and v["eleicao"] == prefeito["eleicao"]), None)
    vereadores = [p for p in pessoas if p["cargo"] == "vereador"]
    vereadores.sort(key=lambda p: (-(p.get("votos") or 0), p["nomeUrna"]))

    legislaturas = []
    for i, ano in enumerate(anos):
        atuais = [p for p in eleicoes[ano].get(ibge, []) if p["cargo"] == "vereador"]
        if not atuais:
            continue
        antes = [p for p in eleicoes[anos[i - 1]].get(ibge, []) if p["cargo"] == "vereador"] if i else []
        comp = composicao(atuais)
        legislaturas.append({
            "eleicao": ano,
            "mandato": mandato(ano),
            "vagas": comp["vagas"],
            "mulheres": comp["mulheres"],
            "renovacaoPct": renovacao(atuais, antes),
            "partidos": len(comp["partidos"]),
        })

    out: dict = {"eleicao": ultimo, "mandato": mandato(ultimo)}
    if prefeito:
        out["prefeito"] = {
            **pessoa_publica(prefeito, reeleito=chave_pessoa(prefeito) in nomes_prefeitos_antes if anterior else None),
            "eleicao": prefeito["eleicao"],
            "suplementar": prefeito["suplementar"],
        }
        if vice:
            out["vice"] = pessoa_publica(vice)
        saida = saida_por_candidatura(prefeito, vice)
        if saida:
            out["exercicio"] = saida
    if vereadores:
        out["camara"] = {
            **composicao(vereadores),
            "renovacaoPct": renovacao(vereadores, vereadores_antes),
            "vereadores": [
                pessoa_publica(v, reeleito=chave_pessoa(v) in nomes_vereadores_antes if vereadores_antes else None)
                for v in vereadores
            ],
        }
    out["prefeitos"] = list(reversed(historico))
    out["legislaturas"] = legislaturas
    return out


# --------------------------------------------------------------------------- RGF do Legislativo

def resumo_rgf_legislativo(itens: list[dict]) -> dict | None:
    """Pessoal da câmara sobre a RCL. Ignora o limite informado (há câmaras que copiam os 54% do Executivo)."""
    por_instituicao: dict[str, dict] = {}
    for item in itens:
        if item.get("anexo") != "RGF-Anexo 01" or item.get("cod_conta") != "DespesaComPessoalTotal":
            continue
        try:
            valor = float(item.get("valor"))
        except (TypeError, ValueError):
            continue
        inst = item.get("instituicao") or ""
        chave = "pessoalPct" if (item.get("coluna") or "").startswith("%") else "pessoal"
        por_instituicao.setdefault(inst, {})[chave] = valor
    if not por_instituicao:
        return None
    # Em São Paulo e no Rio o Legislativo inclui o Tribunal de Contas do Município: fica a câmara.
    escolhida = next((k for k in por_instituicao if "mara" in k.lower()), next(iter(por_instituicao)))
    dados = por_instituicao[escolhida]
    if "pessoal" not in dados:
        return None
    return {
        "pessoal": round(dados["pessoal"], 2),
        "pessoalPct": round(dados["pessoalPct"], 2) if "pessoalPct" in dados else None,
        "limitePct": LIMITE_PESSOAL_CAMARA,
    }


def fetch_rgf_legislativo(codigo: str, ano: int, periodicidade: str | None) -> dict | None:
    ordem = [periodicidade] if periodicidade in ("Q", "S") else []
    ordem += [p for p in ("Q", "S") if p not in ordem]
    for per in ordem:
        params = {
            "an_exercicio": ano,
            "in_periodicidade": per,
            "nr_periodo": 3 if per == "Q" else 2,
            "co_tipo_demonstrativo": "RGF" if per == "Q" else "RGF Simplificado",
            "no_anexo": "RGF-Anexo 01",
            "co_esfera": "M",
            "co_poder": "L",
            "id_ente": codigo,
        }
        try:
            resumo = resumo_rgf_legislativo(fetch_paginated("rgf", params))
        except RuntimeError as erro:
            print(f"  {codigo} {ano} {per}: {erro}", flush=True)
            continue
        if resumo:
            return {"ano": ano, "periodicidade": per, **resumo}
    return None


def build_camara_uf(data_dir: Path, uf: str, *, workers: int = 3) -> dict:
    indice = read_json(data_dir / "indice.json")
    colunas = indice["colunas"]["municipio"]
    i_cod, i_uf = colunas.index("codigoIbge"), colunas.index("uf")
    codigos = [row[i_cod] for row in indice["municipios"] if row[i_uf] == uf]

    def um(codigo: str):
        detalhe_path = data_dir / "municipios" / f"{codigo}.json"
        rgf_exec = {}
        if detalhe_path.exists():
            rgf_exec = (read_json(detalhe_path).get("contas") or {}).get("rgf") or {}
        ano = rgf_exec.get("ano") or indice["metadata"].get("exercicioFiscal") or date.today().year - 1
        resultado = fetch_rgf_legislativo(codigo, ano, rgf_exec.get("periodicidade"))
        if resultado is None:
            resultado = fetch_rgf_legislativo(codigo, ano - 1, rgf_exec.get("periodicidade"))
        return codigo, resultado

    out: dict[str, dict] = {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for n, (codigo, resultado) in enumerate(pool.map(um, codigos), 1):
            if resultado:
                out[codigo] = resultado
            if n % 100 == 0:
                print(f"{uf}: {n}/{len(codigos)}", flush=True)
    print(f"{uf}: RGF do Legislativo de {len(out)}/{len(codigos)} municípios", flush=True)
    return {"uf": uf, "rgf": out}


# --------------------------------------------------------------------------- publicação

def vagas_por_exercicio(governo: dict | None) -> dict[int, int]:
    """Cadeiras da câmara em cada ano: a legislatura eleita em E cobre E+1 a E+4."""
    out: dict[int, int] = {}
    for leg in (governo or {}).get("legislaturas") or []:
        for ano in range(leg["eleicao"] + 1, leg["eleicao"] + 5):
            out[ano] = leg["vagas"]
    return out


def custo_camara(detalhe: dict, populacao: int | None, vagas: dict[int, int]) -> list[dict]:
    serie = []
    for ano, dados in sorted((detalhe.get("dca") or {}).items()):
        despesa = (dados.get("despesas") or {}).get("legislativa")
        if not despesa or despesa <= 0:
            continue
        propria = (dados.get("receitas") or {}).get("receitaPropria")
        total = (dados.get("despesas") or {}).get("total")
        cadeiras = vagas.get(int(ano))
        serie.append({
            "exercicio": int(ano),
            "despesa": round(despesa, 2),
            "porHabitante": round(despesa / populacao, 2) if populacao else None,
            "porVereador": round(despesa / cadeiras, 2) if cadeiras else None,
            "pctReceitaPropria": round(100 * despesa / propria, 1) if propria and propria > 0 else None,
            "pctDespesaTotal": round(100 * despesa / total, 2) if total and total > 0 else None,
        })
    return serie


def estatisticas(valores: list[float]) -> dict | None:
    if not valores:
        return None
    return {
        "n": len(valores),
        "p25": round(percentil(valores, 0.25), 2),
        "mediana": round(percentil(valores, 0.5), 2),
        "p75": round(percentil(valores, 0.75), 2),
    }


def corrigir_pct_pessoal(
    rgf: dict | None, rgf_executivo: dict, receita: float | None, custo_camara: float | None = None
) -> dict | None:
    """Folha da câmara sobre a receita corrente líquida (RCL), conferida contra a receita da DCA.

    Muitas câmaras preenchem o percentual errado (68,96% em vez de 2,9%; às vezes milhões), e a
    RCL do RGF do Executivo às vezes vem de outro ano ou pela metade. A RCL costuma ficar entre
    60% e 125% da receita total do balanço: vale a primeira candidata nessa faixa, a do Executivo
    (mesmo ano) ou a que o percentual informado pela câmara implica. Sem nenhuma, fica sem %.
    A folha também não pode passar do custo total da câmara no balanço do mesmo ano.
    """
    if not rgf:
        return rgf
    rgf = dict(rgf)
    pessoal = rgf.get("pessoal") or 0
    candidatas = []
    if rgf_executivo.get("rcl") and rgf_executivo.get("ano") == rgf.get("ano"):
        candidatas.append(rgf_executivo["rcl"])
    if rgf.get("pessoalPct"):
        candidatas.append(100 * pessoal / rgf["pessoalPct"])
    rgf["pessoalPct"] = None
    rgf.pop("rcl", None)
    folha_cabe = not custo_camara or pessoal <= 1.1 * custo_camara
    if pessoal > 0 and receita and receita > 0 and folha_cabe:
        for rcl in candidatas:
            if 0.6 * receita <= rcl <= 1.25 * receita:
                rgf["pessoalPct"] = round(100 * pessoal / rcl, 2)
                rgf["rcl"] = round(rcl, 2)
                break
    return rgf


def build_politica(
    data_dir: Path,
    tse: dict | None,
    camaras: list[dict],
    *,
    anterior_dir: Path | None = None,
    trocas: dict[str, list[dict]] | None = None,
) -> tuple[dict, dict[str, dict]]:
    indice = read_json(data_dir / "indice.json")
    colunas = indice["colunas"]["municipio"]
    idx = {c: i for i, c in enumerate(colunas)}
    rgf_leg: dict[str, dict] = {}
    for parte in camaras:
        rgf_leg.update(parte.get("rgf") or {})
    eleicoes = {int(ano): dados for ano, dados in (tse or {}).get("eleicoes", {}).items()}
    candidaturas_ok = bool(((tse or {}).get("candidaturasGerais") or {}).get("ok"))
    hoje = date.today().isoformat()

    arquivos: dict[str, dict] = {}
    linhas_pares: list[dict] = []
    for row in indice["municipios"]:
        codigo = row[idx["codigoIbge"]]
        populacao = row[idx["populacao"]]
        anterior = None
        if anterior_dir and (anterior_dir / f"{codigo}.json").exists():
            anterior = read_json(anterior_dir / f"{codigo}.json")
        governo = quem_governa(codigo, eleicoes) if eleicoes else (anterior or {}).get("governo")
        if eleicoes and not candidaturas_ok:
            governo = manter_renuncia_anterior(governo, (anterior or {}).get("governo"))
        if governo and governo.get("prefeito"):
            for troca in (trocas or {}).get(codigo, []):
                governo = aplicar_troca(governo, troca)
        detalhe_path = data_dir / "municipios" / f"{codigo}.json"
        detalhe = read_json(detalhe_path) if detalhe_path.exists() else {}
        serie = custo_camara(detalhe, populacao, vagas_por_exercicio(governo))
        rgf = rgf_leg.get(codigo) or ((anterior or {}).get("camara") or {}).get("rgf")
        if rgf:
            dca_ano = (detalhe.get("dca") or {}).get(str(rgf.get("ano"))) or {}
            receita = (dca_ano.get("receitas") or {}).get("total")
            custo = (dca_ano.get("despesas") or {}).get("legislativa")
            rgf = corrigir_pct_pessoal(rgf, ((detalhe.get("contas") or {}).get("rgf")) or {}, receita, custo)
        arquivo = {
            "versao": 1,
            "codigoIbge": codigo,
            "nome": row[idx["nome"]],
            "uf": row[idx["uf"]],
            "populacao": populacao,
            "faixa": faixa(populacao),
            "atualizadoEm": hoje,
            "governo": governo,
            "camara": {"serie": serie, "rgf": rgf},
        }
        arquivos[codigo] = arquivo
        if serie:
            ultimo = serie[-1]
            linhas_pares.append({
                "codigo": codigo,
                "faixa": arquivo["faixa"],
                "exercicio": ultimo["exercicio"],
                "porHabitante": ultimo["porHabitante"],
                "porVereador": ultimo["porVereador"],
                "pctReceitaPropria": ultimo["pctReceitaPropria"],
                "pessoalPct": (rgf or {}).get("pessoalPct"),
            })

    # Comparação com cidades do mesmo tamanho, no último exercício de cada uma.
    metricas = ("porHabitante", "porVereador", "pctReceitaPropria", "pessoalPct")
    grupos: dict[str, dict[str, list[float]]] = {}
    for linha in linhas_pares:
        for m in metricas:
            if linha[m] is not None:
                grupos.setdefault(linha["faixa"], {}).setdefault(m, []).append(linha[m])
    for linha in linhas_pares:
        grupo = grupos.get(linha["faixa"], {})
        pares = {"faixa": linha["faixa"], "exercicio": linha["exercicio"]}
        for m in metricas:
            valores = grupo.get(m, [])
            if linha[m] is not None and valores:
                pares[m] = {
                    "valor": linha[m],
                    "mediana": round(percentil(valores, 0.5), 2),
                    "posicao": posicao(linha[m], valores),
                    "n": len(valores),
                }
        arquivos[linha["codigo"]]["camara"]["pares"] = pares

    resumo = build_resumo(arquivos, grupos, linhas_pares, eleicoes, hoje)
    return resumo, arquivos


def build_resumo(arquivos: dict[str, dict], grupos: dict, linhas_pares: list[dict], eleicoes: dict, hoje: str) -> dict:
    faixas = []
    for _, nome in FAIXAS:
        grupo = grupos.get(nome, {})
        vagas = [
            a["governo"]["camara"]["vagas"]
            for a in arquivos.values()
            if a["faixa"] == nome and ((a.get("governo") or {}).get("camara") or {}).get("vagas")
        ]
        faixas.append({
            "faixa": nome,
            "municipios": sum(1 for a in arquivos.values() if a["faixa"] == nome),
            "vereadoresMediana": statistics.median(vagas) if vagas else None,
            **{m: estatisticas(grupo.get(m, [])) for m in ("porHabitante", "porVereador", "pctReceitaPropria", "pessoalPct")},
        })

    governos = [a["governo"] for a in arquivos.values() if a.get("governo")]
    camaras = [g["camara"] for g in governos if g.get("camara")]
    vereadores = sum(c["vagas"] for c in camaras)
    mulheres = sum(c["mulheres"] for c in camaras)
    reeleitos = [v.get("reeleito") for c in camaras for v in c["vereadores"] if v.get("reeleito") is not None]
    prefeitos = [g["prefeito"] for g in governos if g.get("prefeito")]
    partidos_prefeito: dict[str, int] = {}
    for p in prefeitos:
        partidos_prefeito[p["partido"]] = partidos_prefeito.get(p["partido"], 0) + 1

    # Total nacional de um só exercício (o mais recente com balanço), com quantas câmaras entram nele.
    exercicio_total = max((l["exercicio"] for l in linhas_pares), default=None)
    custo_total = 0.0
    camaras_no_total = 0
    for a in arquivos.values():
        for item in a["camara"]["serie"]:
            if item["exercicio"] == exercicio_total:
                custo_total += item["despesa"]
                camaras_no_total += 1
    acima_receita = sum(1 for l in linhas_pares if (l["pctReceitaPropria"] or 0) >= 100)
    pessoal = [l["pessoalPct"] for l in linhas_pares if l["pessoalPct"] is not None]

    return {
        "versao": 1,
        "atualizadoEm": hoje,
        # Sem os arquivos do TSE nesta execução, o governo vem do arquivo anterior: o ano da eleição
        # sai dele, para a página não mostrar "eleição de null".
        "eleicao": max(eleicoes) if eleicoes else max(
            (g["eleicao"] for g in governos if g.get("eleicao")), default=None
        ),
        "brasil": {
            "municipiosComEleitos": len(governos),
            "vereadores": vereadores,
            "vereadorasPct": round(100 * mulheres / vereadores, 1) if vereadores else None,
            "vereadoresReeleitosPct": round(100 * sum(reeleitos) / len(reeleitos), 1) if reeleitos else None,
            "prefeitosReeleitosPct": round(
                100 * sum(1 for p in prefeitos if p.get("reeleito")) / len([p for p in prefeitos if p.get("reeleito") is not None]), 1
            ) if any(p.get("reeleito") is not None for p in prefeitos) else None,
            "prefeitasPct": round(
                100 * sum(1 for p in prefeitos if (p.get("genero") or "").lower().startswith("femin")) / len(prefeitos), 1
            ) if prefeitos else None,
            "custoCamaras": round(custo_total, 2),
            "custoCamarasExercicio": exercicio_total,
            "camarasNoCustoTotal": camaras_no_total,
            "camarasComDado": len(linhas_pares),
            "camarasCustamMaisQueReceitaPropria": acima_receita,
            "camarasPessoalAcimaLimite": sum(1 for v in pessoal if v > LIMITE_PESSOAL_CAMARA),
            "camarasComRgf": len(pessoal),
        },
        "prefeitosPorPartido": [
            {"sigla": s, "prefeitos": n} for s, n in sorted(partidos_prefeito.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        "faixas": faixas,
        "ranking": sorted(
            (
                {
                    "codigoIbge": l["codigo"],
                    "nome": arquivos[l["codigo"]]["nome"],
                    "uf": arquivos[l["codigo"]]["uf"],
                    "faixa": l["faixa"],
                    "exercicio": l["exercicio"],
                    "porHabitante": l["porHabitante"],
                    "porVereador": l["porVereador"],
                    "pctReceitaPropria": l["pctReceitaPropria"],
                    "pessoalPct": l["pessoalPct"],
                    "vagas": ((arquivos[l["codigo"]].get("governo") or {}).get("camara") or {}).get("vagas"),
                }
                for l in linhas_pares
                if l["porHabitante"] is not None
            ),
            key=lambda r: -r["porHabitante"],
        ),
    }


def publicar(resumo: dict, arquivos: dict[str, dict], out_dir: Path) -> None:
    for codigo, arquivo in arquivos.items():
        write_json(out_dir / "municipios" / f"{codigo}.json", arquivo)
    write_json(out_dir / "resumo.json", resumo)
    print(json.dumps(resumo["brasil"], ensure_ascii=False, indent=1), flush=True)


# --------------------------------------------------------------------------- CLI

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="observa_etl.politica")
    sub = parser.add_subparsers(dest="etapa", required=True)
    p_tse = sub.add_parser("tse", help="Eleitos do TSE por município")
    p_tse.add_argument("--out", required=True)
    p_cam = sub.add_parser("camara", help="RGF do Legislativo de uma UF")
    p_cam.add_argument("--data-dir", required=True)
    p_cam.add_argument("--uf", required=True)
    p_cam.add_argument("--workers", type=int, default=3)
    p_cam.add_argument("--out", required=True)
    p_pub = sub.add_parser("publicar", help="Grava public/data/v2/politica")
    p_pub.add_argument("--data-dir", required=True)
    p_pub.add_argument("--tse", default="")
    p_pub.add_argument("--camaras", nargs="*", default=[])
    p_pub.add_argument("--out-dir", required=True)
    p_pub.add_argument("--minimo", type=int, default=1)
    args = parser.parse_args(argv)

    if args.etapa == "tse":
        write_json(Path(args.out), build_tse())
        return 0
    if args.etapa == "camara":
        write_json(Path(args.out), build_camara_uf(Path(args.data_dir), args.uf, workers=args.workers))
        return 0
    if args.etapa == "publicar":
        tse = read_json(Path(args.tse)) if args.tse and Path(args.tse).exists() else None
        camaras = [read_json(Path(p)) for p in args.camaras if Path(p).exists()]
        out_dir = Path(args.out_dir)
        resumo, arquivos = build_politica(
            Path(args.data_dir), tse, camaras, anterior_dir=out_dir / "municipios", trocas=ler_trocas()
        )
        com_governo = sum(1 for a in arquivos.values() if a.get("governo"))
        if com_governo < args.minimo:
            raise SystemExit(f"Só {com_governo} municípios com eleitos (mínimo {args.minimo}); nada publicado.")
        publicar(resumo, arquivos, out_dir)
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
