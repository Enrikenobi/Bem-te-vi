"""ETL em três etapas para os 5.570 municípios.

1. ``base``: IBGE (cadastro, população, PIB) e Tesouro (FPM mensal), poucas chamadas
   que já trazem todos os municípios.
2. ``uf``: SICONFI (DCA e extrato de entregas) dos municípios de uma UF. No GitHub
   Actions roda um job por UF em paralelo. Exercícios fechados são lidos dos arquivos
   já publicados (``municipios/{ibge}.json``) e só o exercício corrente é rebuscado.
   Também busca o RGF do último exercício (pessoal sobre a RCL e caixa livre).
3. ``estados``: DCA e RGF dos 27 governos estaduais (roda em paralelo às UFs).
4. ``publicar``: junta base + partes e grava ``indice.json``, um arquivo por município,
   ``estados.json`` e o ``sitemap.xml``. O formato está em ``src/lib/api/contracts-v2.ts``.
"""

from __future__ import annotations

import json
import os
import logging
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path

from . import banco, contratos as pncp_contratos, datasus, ibge, inep, malhas, pncp, resultados, siconfi, tesouro, vacinas as pni
from .text import slugify

log = logging.getLogger("observa_etl")

MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]
TRANSFERENCIAS = ["FPM", "Fundeb", "SUS", "Convênios", "Royalties", "ICMS"]
ORIGENS = ["FPM", "ICMS", "IPTU", "ISS", "Fundeb", "SUS", "Convênios", "Royalties", "Outras"]
FUNCOES = ["Administração", "Assistência Social", "Saúde", "Educação", "Cultura", "Infraestrutura", "Transporte", "Segurança pública", "Previdência", "Dívida e encargos", "Outras"]
COLUNAS_MUNICIPIO = [
    "codigoIbge", "nome", "uf", "regiao", "populacao", "populacaoAno", "receita", "despesa",
    "receitaPerCapita", "porte", "status", "transparencia", "exercicio", "receitaPropria",
    "transferencias", "pib", "pibPerCapita", "populacaoPibAno", "pibAno",
    # Fase 2: contas e quem financia.
    "deficitAnos", "anosDca", "dependencia", "coberturaEstrutura", "pessoalPct", "caixaLivre",
    "capag", "emendas", "emendasAno",
    # Contratações de shows publicadas no PNCP no ano do exercício (R$ mi e quantidade).
    "shows", "showsQtd",
    # Mortalidade infantil (DATASUS): óbitos de menores de 1 ano por mil nascidos vivos, nos últimos
    # 3 anos consolidados somados, e quantos nascidos entraram na conta (cidade pequena oscila muito).
    "mortInfantil", "mortInfantilNascidos",
    # Contratos da prefeitura no PNCP no ano de `metadata.contratosAno` (R$ mi) e quanto foi para o
    # maior fornecedor (% do total).
    "contratosValor", "contratosTop1",
    # Percentual que a prefeitura declarou ter aplicado em educação (piso 25%), no FUNDEB com salários
    # (piso 70%) e em saúde (piso 15%), no RREO do 6º bimestre do exercício.
    "educacaoPct", "fundebPct", "saudePct",
]
# Versão do resumo de pisos: cache com versão menor é rebuscado (v2: RREO Simplificado e frações;
# v3: menos de 1% vira sem dado).
PISOS_VERSAO = 3
# Pisos da Constituição para municípios (art. 212, Lei 14.113/2020 e LC 141/2012).
PISOS_MUNICIPIO = {"educacao": 25.0, "fundeb": 70.0, "saude": 15.0}
FONTES = ["propria", "uniao", "estado", "fundeb", "emprestimos", "outras"]
SITE_URL = "https://bemtevi-br.vercel.app"

# Campos do contrato que ainda não têm fonte oficial integrada. O site mostra "sem dado" para eles
# (nunca um número estimado) e lista estes nomes na Metodologia. O nome da chave
# (metadata.camposSimulados) ficou do tempo do mock e foi mantido por compatibilidade.
CAMPOS_SIMULADOS = [
    "IDHM",
    "IDEB",
    "Mortalidade infantil",
    "Cobertura vacinal",
    "Eficiência",
    "Score municipal",
    "Contratos",
]

# A partir de 2022 o ementário de receitas dos municípios usa os códigos de
# ORIGEM_CONTAS; antes disso o FPM aparecia em outra conta e sairia zerado.
PRIMEIRO_ANO_EMENTARIO = 2022


def mi(valor: float) -> float:
    """Reais -> R$ milhões, com 2 casas."""
    return round(valor / 1_000_000, 2)


def porte(populacao: int) -> str:
    if populacao > 2_000_000:
        return "Metrópole"
    if populacao > 500_000:
        return "Grande"
    if populacao > 100_000:
        return "Médio"
    return "Pequeno"


def status(receita: float, despesa: float) -> str:
    ratio = despesa / receita if receita else 0
    return "Crítico" if ratio > 1.05 else "Atenção" if ratio > 0.95 else "Saudável"


def anos_dca(ano_base: int, anos_historico: int = 4) -> list[int]:
    return list(range(max(ano_base - anos_historico + 1, PRIMEIRO_ANO_EMENTARIO), ano_base + 1))


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


# --------------------------------------------------------------------------- etapa 1: base

def build_base(*, ano_base: int, ufs: list[str] | None = None, limite: int = 0, meses_fpm: int = 12) -> dict:
    municipios = ibge.list_municipios(ufs)
    if limite:
        municipios = municipios[:limite]
    log.info("IBGE: %d municípios", len(municipios))
    populacao = ibge.fetch_populacao_todos()
    pib = ibge.fetch_pib_todos()
    pop_series = ibge.fetch_populacao_series_todos()

    for m in municipios:
        codigo = m["codigo"]
        if codigo in populacao:
            m["populacao"] = list(populacao[codigo])
        if codigo in pib:
            m["pib"] = list(pib[codigo])
            ref = ibge.closest_year(pop_series.get(codigo, {}), pib[codigo][0])
            if ref:
                m["populacaoPib"] = list(ref)

    log.info("Tesouro: FPM mensal")
    try:
        fpm_mensal = tesouro.fetch_fpm_mensal([{"id": m["codigo"], **m} for m in municipios], meses_fpm)
    except RuntimeError as error:
        log.warning("Transferências do Tesouro indisponíveis: %s", error)
        fpm_mensal = {}
    fpm_serie = [
        {
            "mes": f"{MESES[mes - 1]}/{str(ano)[2:]}",
            "fpm": mi(sum(v["bruto"] for v in por_mun.values())),
            "fpmAjustado": mi(sum(v["liquido"] for v in por_mun.values())),
        }
        for (ano, mes), por_mun in fpm_mensal.items()
    ]
    estados = ibge.list_estados()
    uf_por_codigo = {e["codigo"]: e["uf"] for e in estados}
    populacao_uf: dict[str, int] = {}
    for codigo, (_, valor) in populacao.items():
        uf = uf_por_codigo.get(codigo[:2])
        if uf:
            populacao_uf[uf] = populacao_uf.get(uf, 0) + int(valor)

    log.info("Tesouro: CAPAG e emendas parlamentares")
    capag = tesouro.fetch_capag()
    anos_emendas = set(anos_dca(ano_base)) | {ano_base + 1}
    try:
        emendas_raw = tesouro.fetch_emendas(anos_emendas)
    except RuntimeError as error:
        log.warning("Emendas parlamentares indisponíveis: %s", error)
        emendas_raw = {}
    emendas = {codigo: {str(a): arredondar(v) for a, v in por_ano.items()} for codigo, por_ano in emendas_raw.items()}
    log.info("CAPAG: %d municípios, %d estados; emendas: %d entes", len(capag["municipios"]), len(capag["estados"]), len(emendas))
    return {
        "geradoEm": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "anoBase": ano_base,
        "anos": anos_dca(ano_base),
        "municipios": municipios,
        "estados": [{**e, "populacao": populacao_uf.get(e["uf"], 0)} for e in estados],
        "fpmSerie": fpm_serie,
        "capag": capag,
        "emendas": emendas,
    }


# --------------------------------------------------------------------------- etapa 2: SICONFI por UF

def fetch_dca_ano(codigo: str, ano: int) -> dict | None:
    receitas = siconfi.summarize_receitas(siconfi.fetch_dca(codigo, ano, siconfi.ANEXO_RECEITAS))
    despesas = siconfi.summarize_despesas(siconfi.fetch_dca(codigo, ano, siconfi.ANEXO_DESPESAS_FUNCAO))
    if not (receitas and despesas):
        return None
    return {"receitas": arredondar(receitas), "despesas": arredondar(despesas)}


def arredondar(value):
    if isinstance(value, float):
        return round(value, 2)
    if isinstance(value, dict):
        return {k: arredondar(v) for k, v in value.items()}
    return value


def _dca_completa(dados: dict) -> bool:
    """Cache de versões antigas do ETL (sem "fontes" ou com despesas de versão anterior) é rebuscado.

    Mesmo assim ele continua no cache: se a nova busca falhar, o histórico publicado não se perde.
    """
    despesas = dados.get("despesas", {})
    return "fontes" in dados.get("receitas", {}) and despesas.get("versao", 1) >= siconfi.VERSAO_DESPESAS


def load_cached(data_dir: Path | None, codigo: str) -> tuple[dict[int, dict], dict | None]:
    """DCA e RGF já publicados no arquivo do município (exercícios fechados quase não mudam)."""
    if not data_dir:
        return {}, None
    path = data_dir / "municipios" / f"{codigo}.json"
    if not path.exists():
        return {}, None
    try:
        detalhe = read_json(path)
        dca = {int(ano): dados for ano, dados in detalhe.get("dca", {}).items()}
        return dca, detalhe.get("rgf")
    except (ValueError, json.JSONDecodeError):
        return {}, None


def load_cached_pisos(data_dir: Path | None, codigo: str) -> dict | None:
    """Pisos de educação e saúde (RREO) já publicados no arquivo do município."""
    path = data_dir / "municipios" / f"{codigo}.json" if data_dir else None
    if not path or not path.exists():
        return None
    try:
        return read_json(path).get("pisos")
    except (ValueError, json.JSONDecodeError):
        return None


def fetch_pisos(codigo: str, exercicio: int, cache: dict | None, esfera: str = "M") -> tuple[dict | None, bool]:
    """Pisos do 6º bimestre do exercício -> (pisos, falhou). Mesmo exercício no cache: não busca."""
    if cache and cache.get("ano") == exercicio and cache.get("versao", 1) >= PISOS_VERSAO:
        return cache, False
    try:
        rows = siconfi.fetch_rreo(codigo, exercicio, 6, siconfi.ANEXO_RREO_SIMPLIFICADO, esfera)
    except RuntimeError as error:
        log.warning("RREO %s/%s indisponível: %s", codigo, exercicio, error)
        return None, True
    resumo = siconfi.summarize_pisos(rows)
    return ({"ano": exercicio, "versao": PISOS_VERSAO, **resumo} if resumo else None), False


def load_cached_dca(data_dir: Path | None, codigo: str) -> dict[int, dict]:
    return load_cached(data_dir, codigo)[0]


def fetch_rgf_resumo(codigo: str, ano: int, periodicidade: str, esfera: str = "M") -> dict | None:
    resumo = siconfi.summarize_rgf(siconfi.fetch_rgf(codigo, ano, periodicidade, esfera))
    return {"ano": ano, "periodicidade": periodicidade, **arredondar(resumo)} if resumo else None


def dca_consistente(dca: dict[int, dict]) -> dict[int, dict]:
    """Descarta balanços entregues pela metade: receita zerada ou abaixo de 20% da mediana dos outros anos.

    Ex.: Epitaciolândia/AC declarou R$ 132 de receita e R$ 18 mi de despesa na DCA 2025, e
    Ronda Alta/RS R$ 20 mi de receita (contra R$ 66 mi em 2024) e R$ 62 mi de despesa.
    """
    def receita(d: dict) -> float:
        return d["receitas"]["total"]

    out = {}
    for ano, d in dca.items():
        outros = sorted(receita(v) for a, v in dca.items() if a != ano and receita(v) > 0)
        mediana = outros[len(outros) // 2] if outros else 0.0
        # Receita muito abaixo do normal: abaixo de 20% da mediana, ou abaixo de 50% com a despesa
        # passando de 1,5 vez a receita (sinal de linhas de receita faltando no balanço).
        despesa = d["despesas"]["total"]
        incompleta = mediana and (
            receita(d) < 0.2 * mediana or (receita(d) < 0.5 * mediana and despesa > 1.5 * receita(d))
        )
        if receita(d) <= 0 or incompleta:
            log.warning("DCA %s descartada: receita %.2f contra mediana %.2f", ano, receita(d), mediana)
            continue
        out[ano] = d
    return out


def collect_municipio(codigo: str, anos: list[int], ano_base: int, cache: dict[int, dict], rgf_cache: dict | None = None, pisos_cache: dict | None = None) -> dict:
    dca: dict[int, dict] = {}
    buscados = 0
    falhas = 0
    for ano in anos:
        if ano < ano_base and ano in cache and _dca_completa(cache[ano]):
            dca[ano] = cache[ano]
            continue
        try:
            dados = fetch_dca_ano(codigo, ano)
            buscados += 1
        except RuntimeError as error:
            log.warning("DCA %s/%s indisponível: %s", codigo, ano, error)
            dados = cache.get(ano)
            falhas += 1
        if dados:
            dca[ano] = dados
    transparencia = None
    rgf = None
    pisos = None
    if dca:
        exercicio = max(dca)
        extrato: list[dict] = []
        try:
            extrato = siconfi.fetch_extrato(codigo, exercicio)
            transparencia = siconfi.pontualidade_score(extrato, exercicio)
        except RuntimeError as error:
            log.warning("Extrato SICONFI %s indisponível: %s", codigo, error)
            falhas += 1
        if rgf_cache and rgf_cache.get("ano") == exercicio:
            rgf = rgf_cache
        else:
            try:
                rgf = fetch_rgf_resumo(codigo, exercicio, siconfi.rgf_periodicidade(extrato))
                buscados += 1
            except RuntimeError as error:
                log.warning("RGF %s/%s indisponível: %s", codigo, exercicio, error)
                falhas += 1
            if rgf is None and rgf_cache:
                rgf = rgf_cache
        pisos, falhou = fetch_pisos(codigo, exercicio, pisos_cache)
        falhas += falhou
        # Rebusca falhou: mantém o piso do mesmo ano já publicado (com a versão antiga, para a
        # próxima rodada tentar de novo).
        if falhou and pisos is None and (pisos_cache or {}).get("ano") == exercicio:
            pisos = pisos_cache
    return {
        "dca": {str(a): d for a, d in sorted(dca.items())},
        "transparencia": transparencia,
        "rgf": rgf,
        "pisos": pisos if dca else None,
        "buscados": buscados,
        "falhas": falhas,
    }


def build_uf(base: dict, uf: str, *, data_dir: Path | None, workers: int = 3) -> dict:
    anos, ano_base = base["anos"], base["anoBase"]
    municipios = [m for m in base["municipios"] if m["uf"] == uf]
    log.info("SICONFI %s: %d municípios, exercícios %s", uf, len(municipios), anos)
    started = time.monotonic()

    def run(m: dict) -> tuple[str, dict]:
        cache, rgf_cache = load_cached(data_dir, m["codigo"])
        pisos_cache = load_cached_pisos(data_dir, m["codigo"])
        return m["codigo"], collect_municipio(m["codigo"], anos, ano_base, cache, rgf_cache, pisos_cache)

    out: dict[str, dict] = {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i, (codigo, dados) in enumerate(pool.map(run, municipios), start=1):
            out[codigo] = dados
            if i % 50 == 0 or i == len(municipios):
                log.info("%s: %d/%d municípios (%.0fs)", uf, i, len(municipios), time.monotonic() - started)
    # Segunda volta, um pedido por vez, para quem falhou (em geral 429 da API).
    com_falha = [m for m in municipios if out[m["codigo"]]["falhas"]]
    if com_falha:
        log.info("%s: nova tentativa para %d municípios com falha", uf, len(com_falha))
        time.sleep(30)
        for m in com_falha:
            anterior = out[m["codigo"]]
            cache_dca, rgf_cache = load_cached(data_dir, m["codigo"])
            cache = {**cache_dca, **{int(a): d for a, d in anterior["dca"].items()}}
            # Exercícios já obtidos na 1ª volta entram como cache (inclusive o corrente).
            novo = collect_municipio(
                m["codigo"], anos, ano_base + 1, cache, anterior.get("rgf") or rgf_cache,
                anterior.get("pisos") or load_cached_pisos(data_dir, m["codigo"]),
            )
            if anterior["transparencia"] is not None and novo["transparencia"] is None:
                novo["transparencia"] = anterior["transparencia"]
            novo["buscados"] += anterior["buscados"]
            out[m["codigo"]] = novo
    buscados = sum(d.pop("buscados") for d in out.values())
    falhas = sum(1 for d in out.values() if d.pop("falhas"))
    log.info(
        "%s: %d DCAs/RGFs baixados, %d municípios sem DCA, %d sem RGF, %d ainda com falha",
        uf, buscados, sum(1 for d in out.values() if not d["dca"]),
        sum(1 for d in out.values() if d["dca"] and not d.get("rgf")), falhas,
    )
    return {"uf": uf, "municipios": out}


# --------------------------------------------------------------------------- etapa 3: estados

def load_cached_estados(data_dir: Path | None) -> dict[str, dict]:
    path = data_dir / "estados.json" if data_dir else None
    if not path or not path.exists():
        return {}
    try:
        return {e["uf"]: e for e in read_json(path).get("estados", [])}
    except (ValueError, json.JSONDecodeError, KeyError):
        return {}


def build_estados(base: dict, *, data_dir: Path | None) -> dict:
    """DCA (receitas e despesas) e RGF dos governos estaduais, com o mesmo cache dos municípios."""
    anos, ano_base = base["anos"], base["anoBase"]
    anteriores = load_cached_estados(data_dir)
    out: dict[str, dict] = {}
    for estado in base["estados"]:
        uf, codigo = estado["uf"], estado["codigo"]
        anterior = anteriores.get(uf) or {}
        cache = {int(a): d for a, d in (anterior.get("dca") or {}).items()}
        dca: dict[int, dict] = {}
        for ano in anos:
            if ano < ano_base and ano in cache and _dca_completa(cache[ano]):
                dca[ano] = cache[ano]
                continue
            try:
                dados = fetch_dca_ano(codigo, ano)
            except RuntimeError as error:
                log.warning("DCA do estado %s/%s indisponível: %s", uf, ano, error)
                dados = cache.get(ano)
            if dados:
                dca[ano] = dados
        rgf = None
        if dca:
            exercicio = max(dca)
            if (anterior.get("rgf") or {}).get("ano") == exercicio:
                rgf = anterior["rgf"]
            else:
                try:
                    rgf = fetch_rgf_resumo(codigo, exercicio, "Q", esfera="E")
                except RuntimeError as error:
                    log.warning("RGF do estado %s indisponível: %s", uf, error)
                rgf = rgf or anterior.get("rgf")
        pisos = None
        if dca:
            pisos, falhou = fetch_pisos(codigo, max(dca), anterior.get("pisos"), esfera="E")
            if falhou and (anterior.get("pisos") or {}).get("ano") == max(dca) and pisos is None:
                pisos = anterior["pisos"]
        out[uf] = {"dca": {str(a): d for a, d in sorted(dca.items())}, "rgf": rgf, "pisos": pisos}
        log.info("Estado %s: DCA %s, RGF %s", uf, sorted(dca), "sim" if rgf else "não")
    return {"estados": out}


def pisos_do_exercicio(pisos: dict | None, exercicio: int | None) -> dict | None:
    """Pisos só valem para o mesmo exercício do balanço mostrado."""
    return pisos if pisos and exercicio is not None and pisos.get("ano") == exercicio else None


def abaixo_do_piso(resumo: dict) -> dict[str, bool | None]:
    """Para cada piso: True se declarou menos que o mínimo, False se cumpriu, None sem dado."""
    out = {}
    for chave, minimo in PISOS_MUNICIPIO.items():
        pct = resumo.get(f"{chave}Pct")
        out[chave] = None if pct is None else pct < minimo
    return out


def agregados_municipais(resumos: list[dict], sem_dados: list[list]) -> dict[str, dict]:
    """Contagens do semáforo fiscal dos municípios de cada UF."""
    out: dict[str, dict] = {}
    for r in resumos:
        a = out.setdefault(r["uf"], {
            "total": 0, "comDados": 0, "deficitUltimoAno": 0, "deficitCronico": 0, "caixaNegativo": 0,
            "pessoalAcimaLimite": 0, "capagCD": 0, "naoSustentam": 0, "emendas": 0.0, "populacao": 0,
            "pisosComDado": 0, "abaixoPisoEducacao": 0, "abaixoPisoSaude": 0, "abaixoPisoFundeb": 0,
        })
        a["total"] += 1
        a["comDados"] += 1
        a["populacao"] += r["populacao"]
        a["deficitUltimoAno"] += int(r["despesa"] > r["receita"])
        a["deficitCronico"] += int((r["deficitAnos"] or 0) >= 3)
        a["caixaNegativo"] += int(r["caixaLivre"] is not None and r["caixaLivre"] < 0)
        a["pessoalAcimaLimite"] += int(r["pessoalPct"] is not None and r["pessoalPct"] > 54)
        a["capagCD"] += int(r["capag"] in ("C", "D"))
        a["naoSustentam"] += int(r["coberturaEstrutura"] is not None and r["coberturaEstrutura"] < 1)
        a["emendas"] = round(a["emendas"] + (r["emendas"] or 0), 2)
        abaixo = abaixo_do_piso(r)
        if any(v is not None for v in abaixo.values()):
            a["pisosComDado"] += 1
        a["abaixoPisoEducacao"] += int(abaixo["educacao"] is True)
        a["abaixoPisoSaude"] += int(abaixo["saude"] is True)
        a["abaixoPisoFundeb"] += int(abaixo["fundeb"] is True)
    for codigo, nome, uf, pop in sem_dados:
        a = out.setdefault(uf, {"total": 0, "comDados": 0, "deficitUltimoAno": 0, "deficitCronico": 0, "caixaNegativo": 0, "pessoalAcimaLimite": 0, "capagCD": 0, "naoSustentam": 0, "emendas": 0.0, "populacao": 0, "pisosComDado": 0, "abaixoPisoEducacao": 0, "abaixoPisoSaude": 0, "abaixoPisoFundeb": 0})
        a["total"] += 1
        a["populacao"] += pop
    return out


def build_estados_publicacao(base: dict, parte: dict | None, resumos: list[dict], sem_dados: list[list], *, anterior: Path | None) -> dict:
    hoje = date.today().isoformat()
    dados = (parte or {}).get("estados") or {}
    anteriores = load_cached_estados(anterior)
    capag = (base.get("capag") or {}).get("estados", {})
    posicao = (base.get("capag") or {}).get("posicao", {}).get("estados")
    emendas = base.get("emendas") or {}
    municipais = agregados_municipais(resumos, sem_dados)
    estados = []
    for e in base["estados"]:
        uf = e["uf"]
        d = dados.get(uf) or {k: anteriores.get(uf, {}).get(k) for k in ("dca", "rgf", "pisos")}
        dca = dca_consistente({int(a): v for a, v in (d.get("dca") or {}).items()})
        pop = int(e.get("populacao") or 0)
        item = {
            "codigo": e["codigo"], "uf": uf, "nome": e["nome"], "regiao": e["regiao"], "populacao": pop,
            "serieHistorica": [
                {
                    "exercicio": ano,
                    "receita": mi(v["receitas"]["total"]),
                    "despesa": mi(v["despesas"]["total"]),
                    "receitaPropria": mi(max(v["receitas"]["receitaPropria"], 0)),
                }
                for ano, v in sorted(dca.items())
            ],
            "fontes": {
                str(ano): {k: round(v["receitas"]["fontes"].get(k, 0.0), 2) for k in FONTES} | {"total": round(v["receitas"]["total"], 2)}
                for ano, v in sorted(dca.items()) if v["receitas"].get("fontes")
            },
            "despesasFuncao": (
                {k: round(v, 2) for k, v in dca[max(dca)]["despesas"]["funcoes"].items()} if dca else {}
            ),
            "deficitAnos": sum(1 for v in dca.values() if v["despesas"]["total"] > v["receitas"]["total"]),
            "rgf": d.get("rgf"),
            "pisos": pisos_do_exercicio(d.get("pisos"), max(dca) if dca else None),
            "capag": {**capag[uf], "posicao": posicao} if uf in capag else None,
            "emendas": [
                {"ano": int(ano), **{k: round(v, 2) for k, v in valores.items()}}
                for ano, valores in sorted((emendas.get(e["codigo"]) or {}).items())
            ],
            "municipios": municipais.get(uf),
            # Cache do próximo ETL.
            "dca": {str(a): v for a, v in sorted(dca.items())},
        }
        estados.append(item)
    return {"versao": 2, "atualizadoEm": hoje, "anoBase": base["anoBase"], "estados": estados}


# --------------------------------------------------------------------------- etapa 4: publicar

def consolidar_serie_anual(series: list[dict], total_municipios: int, cobertura_minima: float = 0.8) -> list[dict]:
    """Soma receita e despesa por ano (a DCA é anual) num painel fixo de municípios.

    Entram os anos em que ao menos `cobertura_minima` dos municípios têm DCA, e só os
    municípios presentes em todos esses anos, para a comparação entre anos ser justa.
    """
    por_ano: dict[int, set[str]] = {}
    for row in series:
        por_ano.setdefault(row["exercicio"], set()).add(row["municipioId"])
    anos = sorted(a for a, ids in por_ano.items() if total_municipios and len(ids) / total_municipios >= cobertura_minima)
    if not anos:
        return []
    painel = set.intersection(*(por_ano[a] for a in anos))
    if not painel:
        return []
    campos = ("receita", "despesa", "fpm", "receitaPropria")
    soma = {a: dict.fromkeys(campos, 0.0) for a in anos}
    for row in series:
        if row["exercicio"] in soma and row["municipioId"] in painel:
            for campo in campos:
                soma[row["exercicio"]][campo] += row.get(campo, 0.0)
    return [{"exercicio": a, **{k: round(v, 2) for k, v in valores.items()}} for a, valores in soma.items()]


def contas_municipio(dca: dict[int, dict], rgf: dict | None, capag: dict | None, emendas: dict | None, populacao: int, ano_emendas: int) -> dict:
    """Semáforo fiscal e "quem financia" a partir de DCA, RGF, CAPAG e emendas (valores em reais)."""
    exercicio = max(dca)
    atual = dca[exercicio]
    receitas, despesas = atual["receitas"], atual["despesas"]
    total = receitas["total"]
    fontes = receitas.get("fontes") or {}
    de_fora = sum(fontes.get(k, 0.0) for k in ("uniao", "estado", "fundeb"))
    administracao = despesas["funcoes"].get("Administração", 0.0)
    estrutura = despesas.get("legislativa", 0.0) + administracao
    propria = max(receitas["receitaPropria"], 0.0)
    deficit_anos = sum(1 for d in dca.values() if d["despesas"]["total"] > d["receitas"]["total"])
    emendas_ano = (emendas or {}).get(str(ano_emendas)) or {}
    return {
        "exercicio": exercicio,
        "deficitAnos": deficit_anos,
        "anosDca": len(dca),
        "resultado": round(total - despesas["total"], 2),
        "dependencia": round(de_fora / total * 100, 1) if total and fontes else None,
        "estrutura": {
            "receitaPropria": round(propria, 2),
            "legislativa": round(despesas.get("legislativa", 0.0), 2),
            "administracao": round(despesas["funcoes"].get("Administração", 0.0), 2),
            # Toda prefeitura tem despesa de administração: zero no balanço é falta de lançamento, e a
            # cobertura sairia inflada (ex.: 50 vezes). Fica sem dado.
            "cobertura": round(propria / estrutura, 2) if estrutura and administracao > 0 else None,
        },
        "rgf": rgf,
        "capag": capag,
        "emendasAno": ano_emendas,
        "emendas": round(emendas_ano.get("total", 0.0), 2),
        "emendasPerCapita": round(emendas_ano.get("total", 0.0) / populacao, 2) if populacao else None,
    }


def municipio_resumo(base: dict, dca: dict[int, dict], transparencia: float | None, contas: dict | None = None) -> dict:
    exercicio = max(dca)
    atual = dca[exercicio]
    receita_total = atual["receitas"]["total"]
    despesa_total = atual["despesas"]["total"]
    pop_ano, pop = base.get("populacao") or (None, 0)
    pop = int(pop)
    resumo = {
        "codigoIbge": base["codigo"],
        "nome": base["nome"],
        "uf": base["uf"],
        "regiao": base["regiao"],
        "populacao": pop,
        "populacaoAno": pop_ano,
        "receita": mi(receita_total),
        "despesa": mi(despesa_total),
        "receitaPerCapita": round(receita_total / pop) if pop else 0,
        "porte": porte(pop),
        "status": status(receita_total, despesa_total),
        "transparencia": transparencia,
        "exercicio": exercicio,
        "receitaPropria": mi(max(atual["receitas"]["receitaPropria"], 0)),
        "transferencias": mi(sum(max(atual["receitas"]["origens"].get(k, 0), 0) for k in TRANSFERENCIAS)),
        "pib": None,
        "pibPerCapita": None,
        "populacaoPibAno": None,
        "pibAno": None,
        "deficitAnos": None,
        "anosDca": None,
        "dependencia": None,
        "coberturaEstrutura": None,
        "pessoalPct": None,
        "caixaLivre": None,
        "capag": None,
        "emendas": None,
        "emendasAno": None,
        "shows": None,
        "showsQtd": None,
        "mortInfantil": None,
        "mortInfantilNascidos": None,
        "contratosValor": None,
        "contratosTop1": None,
        "educacaoPct": None,
        "fundebPct": None,
        "saudePct": None,
    }
    if contas:
        rgf = contas.get("rgf") or {}
        resumo.update({
            "deficitAnos": contas["deficitAnos"],
            "anosDca": contas["anosDca"],
            "dependencia": contas["dependencia"],
            "coberturaEstrutura": contas["estrutura"]["cobertura"],
            "pessoalPct": rgf.get("pessoalPct"),
            "caixaLivre": mi(rgf["caixaLivre"]) if rgf.get("caixaLivre") is not None else None,
            "capag": (contas.get("capag") or {}).get("nota"),
            "emendas": mi(contas["emendas"]),
            "emendasAno": contas["emendasAno"],
        })
    if base.get("pib"):
        pib_ano, pib_mil = base["pib"]
        resumo["pib"] = round(pib_mil / 1000, 2)  # mil R$ -> R$ milhões
        pop_ref = (base.get("populacaoPib") or (None, 0))[1]
        resumo["pibPerCapita"] = round(pib_mil * 1000 / pop_ref) if pop_ref else None
        resumo["populacaoPibAno"] = int(pop_ref) if pop_ref else None
        resumo["pibAno"] = pib_ano
    return resumo


def indicadores_municipio(resumo: dict, atual: dict, mortalidade: dict | None = None) -> list[dict]:
    codigo, exercicio, pop = resumo["codigoIbge"], resumo["exercicio"], resumo["populacao"]
    receita = atual["receitas"]
    total = receita["total"]
    fontes = receita.get("fontes")
    if fontes:
        dependencia = sum(fontes.get(k, 0) for k in ("uniao", "estado", "fundeb")) / total if total else 0
    else:
        dependencia = sum(receita["origens"].get(k, 0) for k in TRANSFERENCIAS) / total if total else 0
    funcoes = atual["despesas"]["funcoes"]
    out = [
        {"municipioId": codigo, "exercicio": exercicio, "categoria": "Fiscal", "nome": "Dependência de transferências", "valor": round(dependencia * 100, 1), "unidade": "%", "fonteId": "siconfi"},
        {"municipioId": codigo, "exercicio": exercicio, "categoria": "Fiscal", "nome": "Receita própria", "valor": round(receita["receitaPropria"] / total * 100, 1) if total else 0, "unidade": "%", "fonteId": "siconfi"},
        {"municipioId": codigo, "exercicio": exercicio, "categoria": "Saúde", "nome": "Despesa com saúde per capita", "valor": round(funcoes.get("Saúde", 0) / pop, 2) if pop else 0, "unidade": "R$", "fonteId": "siconfi"},
        {"municipioId": codigo, "exercicio": exercicio, "categoria": "Educação", "nome": "Despesa com educação per capita", "valor": round(funcoes.get("Educação", 0) / pop, 2) if pop else 0, "unidade": "R$", "fonteId": "siconfi"},
    ]
    if resumo["transparencia"] is not None:
        out.append({"municipioId": codigo, "exercicio": exercicio, "categoria": "Transparência", "nome": "Pontualidade das entregas ao SICONFI", "valor": resumo["transparencia"], "unidade": "score", "fonteId": "siconfi"})
    if mortalidade and mortalidade["taxa"] is not None:
        ultimo = int(mortalidade["periodo"][-4:])
        out.append({"municipioId": codigo, "exercicio": ultimo, "categoria": "Saúde", "nome": f"Mortalidade infantil ({mortalidade['periodo']})", "valor": mortalidade["taxa"], "unidade": "por mil nascidos", "fonteId": "datasus"})
    if resumo["pibPerCapita"]:
        out.append({"municipioId": codigo, "exercicio": resumo["pibAno"], "categoria": "Economia", "nome": "PIB per capita", "valor": resumo["pibPerCapita"], "unidade": "R$", "fonteId": "ibge"})
    return out


def build_publicacao(base: dict, partes: list[dict], *, anterior: Path | None = None, estados_parte: dict | None = None, so_exercicio: int | None = None, shows: dict[str, list[dict]] | None = None, saude: dict | None = None, contratos: dict | None = None) -> tuple[dict, dict[str, dict], str, dict | None]:
    """-> (indice, {codigo: detalhe}, sitemap, estados).

    Município de uma UF cujo job falhou continua com a DCA da publicação `anterior`.
    `contratos` = {"ano", "municipios": {codigo: agregado do ano}} (etapa contratos); sem ele, cada
    município repete o `contratosPncp` da publicação anterior.
    Com `so_exercicio`, monta só o índice daquele ano (para o filtro de exercício do site): entram os
    municípios com DCA do ano; RGF e CAPAG ficam de fora, porque só existem para o ano mais recente.
    """
    hoje = date.today().isoformat()
    siconfi_por_codigo = {codigo: dados for parte in partes for codigo, dados in parte["municipios"].items()}
    capag_mun = (base.get("capag") or {}).get("municipios", {})
    capag_posicao = (base.get("capag") or {}).get("posicao", {})
    emendas = base.get("emendas") or {}
    ano_emendas = so_exercicio or base["anoBase"]
    ufs_processadas = {parte["uf"] for parte in partes}
    reaproveitados = 0

    linhas, sem_dados, detalhes, series = [], [], {}, []
    receitas_total = dict.fromkeys(ORIGENS, 0.0)
    despesas_total = dict.fromkeys(FUNCOES, 0.0)
    exercicios: dict[int, int] = {}

    for m in base["municipios"]:
        codigo = m["codigo"]
        dados = siconfi_por_codigo.get(codigo) or {}
        if m["uf"] not in ufs_processadas:
            cache, rgf_cache = load_cached(anterior, codigo)
            if cache:
                dados = {"dca": {str(a): d for a, d in cache.items()}, "transparencia": None, "rgf": rgf_cache, "pisos": load_cached_pisos(anterior, codigo)}
                reaproveitados += 1
        dca = dca_consistente({int(a): d for a, d in (dados.get("dca") or {}).items()})
        if so_exercicio:
            dca = {a: d for a, d in dca.items() if a <= so_exercicio} if so_exercicio in dca else {}
        pop = int((m.get("populacao") or (None, 0))[1])
        if not dca:
            sem_dados.append([codigo, m["nome"], m["uf"], pop])
            continue
        capag = None if so_exercicio else capag_mun.get(codigo)
        if capag:
            capag = {**capag, "posicao": capag_posicao.get("municipios")}
        rgf = None if so_exercicio else dados.get("rgf")
        contas = contas_municipio(dca, rgf, capag, emendas.get(codigo), pop, ano_emendas)
        resumo = municipio_resumo(m, dca, dados.get("transparencia"), contas)
        pisos = None if so_exercicio else pisos_do_exercicio(dados.get("pisos"), resumo["exercicio"])
        if pisos:
            resumo.update({f"{k}Pct": (pisos.get(k) or {}).get("aplicado") for k in PISOS_MUNICIPIO})
        contratos_shows = (shows or {}).get(codigo, [])
        if shows is not None:
            no_ano = pncp.totais_por_ano(contratos_shows).get(resumo["exercicio"], {"valor": 0.0, "quantidade": 0})
            resumo["shows"] = mi(no_ano["valor"])
            resumo["showsQtd"] = no_ano["quantidade"]
        mortalidade = datasus.resumo_municipio(saude, codigo) if saude else None
        if mortalidade:
            resumo["mortInfantil"] = mortalidade["taxa"]
            resumo["mortInfantilNascidos"] = mortalidade["nascidos"]
        contratos_pncp = None
        if contratos:
            agregado = contratos["municipios"].get(codigo)
            if agregado:
                ano_c = contratos["ano"]
                receita_c = (dca.get(ano_c) or dca[max(dca)])["receitas"]["total"]
                contratos_pncp = pncp_contratos.resumo_municipio(agregado, ano_c, receita_c)
        elif anterior and not so_exercicio:
            contratos_pncp = load_contratos(anterior, codigo)
        if contratos_pncp:
            resumo["contratosValor"] = mi(contratos_pncp["valor"])
            resumo["contratosTop1"] = contratos_pncp["concentracaoTop1"]
        exercicio = resumo["exercicio"]
        exercicios[exercicio] = exercicios.get(exercicio, 0) + 1
        atual = dca[exercicio]
        origens = [mi(max(atual["receitas"]["origens"].get(o, 0), 0)) for o in ORIGENS]
        funcoes = [mi(max(atual["despesas"]["funcoes"].get(f, 0), 0)) for f in FUNCOES]
        for o, v in zip(ORIGENS, origens):
            receitas_total[o] += v
        for f, v in zip(FUNCOES, funcoes):
            despesas_total[f] += v
        linhas.append([resumo[k] for k in COLUNAS_MUNICIPIO] + origens + funcoes)

        serie = [
            {
                "exercicio": ano,
                "receita": mi(d["receitas"]["total"]),
                "despesa": mi(d["despesas"]["total"]),
                "fpm": mi(max(d["receitas"]["origens"].get("FPM", 0), 0)),
                "receitaPropria": mi(max(d["receitas"]["receitaPropria"], 0)),
            }
            for ano, d in sorted(dca.items())
        ]
        series.extend({"municipioId": codigo, **row} for row in serie)
        if so_exercicio:
            continue
        detalhes[codigo] = {
            "versao": 2,
            "codigoIbge": codigo,
            "nome": m["nome"],
            "uf": m["uf"],
            "atualizadoEm": hoje,
            "serieHistorica": serie,
            "indicadores": indicadores_municipio(resumo, atual, mortalidade),
            "contas": contas,
            "fontes": {
                str(ano): {k: round(d["receitas"]["fontes"].get(k, 0.0), 2) for k in FONTES} | {"total": round(d["receitas"]["total"], 2)}
                for ano, d in sorted(dca.items()) if d["receitas"].get("fontes")
            },
            "emendas": [
                {"ano": int(ano), **{k: round(v, 2) for k, v in valores.items()}}
                for ano, valores in sorted((emendas.get(codigo) or {}).items())
            ],
            # Valores em reais por exercício. Também servem de cache para o próximo ETL.
            "dca": {str(a): d for a, d in sorted(dca.items())},
            "rgf": dados.get("rgf"),
            # Pisos de educação, FUNDEB e saúde do exercício (RREO). Também é cache do próximo ETL.
            "pisos": pisos,
        }
        if mortalidade:
            detalhes[codigo]["saude"] = {"mortalidadeInfantil": mortalidade}
        if contratos_pncp:
            detalhes[codigo]["contratosPncp"] = contratos_pncp
        if shows is not None:
            detalhes[codigo]["shows"] = {
                "totais": [{"ano": a, **t} for a, t in sorted(pncp.totais_por_ano(contratos_shows).items())],
                "contratos": sorted(contratos_shows, key=lambda c: -c["valor"])[:50],
            }

    if reaproveitados:
        log.warning("%d municípios de UFs sem job concluído usam a publicação anterior", reaproveitados)
    if not linhas:
        raise RuntimeError("Nenhum município com dados do SICONFI; nada publicado.")

    serie_nacional = consolidar_serie_anual(series, len(linhas))
    exercicio_ref = max(exercicios, key=lambda a: (exercicios[a], a))
    resumos = [dict(zip(COLUNAS_MUNICIPIO, linha)) for linha in linhas]
    pop_total = sum(r["populacao"] for r in resumos)
    receita_total_all = sum(r["receita"] for r in resumos)
    com_pib = [r for r in resumos if r["pib"] and r["populacaoPibAno"]]
    pib_pc = sum(r["pib"] for r in com_pib) * 1_000_000 / max(1, sum(r["populacaoPibAno"] for r in com_pib))
    transf_total = sum(receitas_total[o] for o in TRANSFERENCIAS)
    pontualidades = [r["transparencia"] for r in resumos if r["transparencia"] is not None]
    pib_ano_ref = max((r["pibAno"] for r in com_pib), default=None)

    def brl(v: float) -> str:
        return "R$ " + f"{v:,.0f}".replace(",", ".")

    def pct(parte: float, total: float) -> str:
        return f"{parte / max(total, 1) * 100:.1f}%".replace(".", ",")

    indicadores_socio = [
        {"nome": "População coberta", "valor": f"{pop_total / 1_000_000:.1f} mi".replace(".", ","), "delta": f"{len(linhas)} municípios", "descricao": "Estimativa de população residente do IBGE"},
        {"nome": "PIB per capita", "valor": brl(pib_pc), "delta": f"ano {pib_ano_ref}", "descricao": "PIB municipal a preços correntes dividido pela população (IBGE)"},
        {"nome": "Receita per capita", "valor": brl(receita_total_all * 1_000_000 / max(pop_total, 1)), "delta": f"exercício {exercicio_ref}", "descricao": "Receita orçamentária líquida declarada na DCA (SICONFI)"},
        {"nome": "Dependência de transferências", "valor": pct(transf_total, receita_total_all), "delta": f"exercício {exercicio_ref}", "descricao": "FPM, ICMS, Fundeb, SUS, convênios e royalties sobre a receita total"},
        {"nome": "Saúde per capita", "valor": brl(despesas_total["Saúde"] * 1_000_000 / max(pop_total, 1)), "delta": f"exercício {exercicio_ref}", "descricao": "Despesa empenhada na função Saúde (SICONFI)"},
        {"nome": "Educação per capita", "valor": brl(despesas_total["Educação"] * 1_000_000 / max(pop_total, 1)), "delta": f"exercício {exercicio_ref}", "descricao": "Despesa empenhada na função Educação (SICONFI)"},
    ]
    if pontualidades:
        indicadores_socio.append({"nome": "Pontualidade SICONFI", "valor": f"{sum(pontualidades) / len(pontualidades):.0f}/100", "delta": f"exercício {exercicio_ref}", "descricao": "Entregas de RREO, RGF, DCA e MSC dentro do prazo legal"})

    def composicao(totais: dict[str, float]) -> list[dict]:
        total = sum(totais.values()) or 1
        return [{"categoria": k, "valor": round(v / total * 100, 1)} for k, v in sorted(totais.items(), key=lambda item: -item[1])]

    fontes = [
        {"id": "ibge", "nome": "IBGE (Localidades e Agregados)", "orgao": "IBGE", "periodicidade": "Anual", "ultimaAtualizacao": hoje},
        {"id": "siconfi", "nome": "SICONFI (DCA e extrato de entregas)", "orgao": "Secretaria do Tesouro Nacional", "periodicidade": "Anual", "ultimaAtualizacao": hoje},
    ]
    if base["fpmSerie"]:
        fontes.append({"id": "tesouro-transferencias", "nome": "Transferências constitucionais", "orgao": "Tesouro Transparente", "periodicidade": "Mensal", "ultimaAtualizacao": hoje})
    fontes.append({"id": "siconfi-rgf", "nome": "SICONFI (Relatório de Gestão Fiscal)", "orgao": "Secretaria do Tesouro Nacional", "periodicidade": "Quadrimestral", "ultimaAtualizacao": hoje})
    if capag_mun:
        fontes.append({"id": "capag", "nome": "Capacidade de Pagamento (CAPAG)", "orgao": "Tesouro Transparente", "periodicidade": "Anual", "ultimaAtualizacao": hoje})
    if emendas:
        fontes.append({"id": "emendas", "nome": "Emendas parlamentares pagas", "orgao": "Tesouro Transparente", "periodicidade": "Mensal", "ultimaAtualizacao": hoje})

    total_ibge = len(base["municipios"])
    cobertura = "Completa" if not sem_dados and base["fpmSerie"] else "Parcial"
    indice = {
        "versao": 2,
        "metadata": {
            "dataAtualizacao": hoje,
            "cobertura": cobertura,
            "geradoEm": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "exercicioFiscal": exercicio_ref,
            "fontes": [f["id"] for f in fontes],
            "camposSimulados": [c for c in CAMPOS_SIMULADOS if not (saude and c == "Mortalidade infantil")],
            "municipiosIbge": total_ibge,
            "municipiosComDados": len(linhas),
            "municipiosPorExercicio": {str(a): n for a, n in sorted(exercicios.items())},
        },
        "colunas": {"municipio": COLUNAS_MUNICIPIO, "receitas": ORIGENS, "despesas": FUNCOES},
        "municipios": linhas,
        "semDados": sem_dados,
        "serieReceitaDespesa": [{"mes": str(r["exercicio"]), "receita": r["receita"], "despesa": r["despesa"]} for r in serie_nacional],
        "serieHistorica": serie_nacional,
        "composicaoDespesas": composicao(despesas_total),
        "composicaoReceitas": composicao(receitas_total),
        "fpmSerie": base["fpmSerie"],
        "indicadoresSocio": indicadores_socio,
        "fontesDados": fontes,
    }
    if capag_posicao and not so_exercicio:
        indice["metadata"]["capagPosicao"] = capag_posicao
    if emendas:
        indice["metadata"]["emendasAno"] = ano_emendas
    contratos_ano = contratos["ano"] if contratos else (anterior_contratos_ano(anterior) if anterior else None)
    if contratos_ano and any(r["contratosValor"] for r in resumos):
        indice["metadata"]["contratosAno"] = contratos_ano
        indice["metadata"]["camposSimulados"] = [c for c in indice["metadata"]["camposSimulados"] if c != "Contratos"]
        indice["metadata"]["fontes"].append("pncp-contratos")
        indice["fontesDados"].append({"id": "pncp-contratos", "nome": f"PNCP (contratos das prefeituras, {contratos_ano})", "orgao": "Ministério da Gestão", "periodicidade": "Anual", "ultimaAtualizacao": hoje})
    if shows is not None:
        indice["metadata"]["fontes"].append("pncp")
        indice["fontesDados"].append({"id": "pncp", "nome": "PNCP (contratações de shows)", "orgao": "Ministério da Gestão", "periodicidade": "Mensal", "ultimaAtualizacao": hoje})
    if saude:
        obitos = nascidos = 0
        for por_ano in saude["municipios"].values():
            for a in saude["anos"]:
                o, n = por_ano.get(str(a), (0, 0))
                obitos, nascidos = obitos + o, nascidos + n
        periodo = datasus.periodo(saude["anos"])
        indice["metadata"]["fontes"].append("datasus")
        indice["metadata"]["mortalidadePeriodo"] = periodo
        indice["fontesDados"].append({"id": "datasus", "nome": "DATASUS (SIM e SINASC, via TabNet)", "orgao": "Ministério da Saúde", "periodicidade": "Anual", "ultimaAtualizacao": hoje})
        indice["indicadoresSocio"].append({"nome": "Mortalidade infantil", "valor": f"{datasus.taxa(obitos, nascidos):.1f} por mil".replace(".", ","), "delta": periodo, "descricao": "Óbitos de menores de 1 ano por mil nascidos vivos, por município de residência (SIM e SINASC)"})
    estados = None
    if base.get("estados") and not so_exercicio:
        estados = build_estados_publicacao(base, estados_parte, resumos, sem_dados, anterior=anterior)
    return indice, detalhes, build_sitemap(resumos, hoje, [e["uf"] for e in base.get("estados", [])]), estados


def load_contratos(anterior: Path, codigo: str) -> dict | None:
    path = anterior / "municipios" / f"{codigo}.json"
    if not path.exists():
        return None
    try:
        return read_json(path).get("contratosPncp")
    except (OSError, ValueError):
        return None


def anterior_contratos_ano(anterior: Path) -> int | None:
    path = anterior / "contratos.json"
    return read_json(path).get("ano") if path.exists() else None


def receitas_do_ano(partes: list[dict], ano: int | None) -> dict[str, float]:
    """Receita anual (reais) de cada município no ano, ou no último ano com DCA."""
    receitas = {}
    for parte in partes:
        for codigo, dados in parte["municipios"].items():
            dca = {int(a): d for a, d in (dados.get("dca") or {}).items()}
            if dca:
                receitas[codigo] = (dca.get(ano) or dca[max(dca)])["receitas"]["total"]
    return receitas


def build_contratos_nacional(contratos: dict, base: dict, partes: list[dict]) -> dict:
    """contratos.json: totais do país e quem mais recebe das prefeituras."""
    receitas = receitas_do_ano(partes, contratos["ano"])
    nomes = {m["codigo"]: [m["nome"], m["uf"]] for m in base["municipios"]}
    fornecedores = pncp_contratos.fornecedores_nacionais(contratos["municipios"], receitas)
    for f in fornecedores:
        f["principais"] = [[c, *nomes.get(c, ["?", "?"])] for c in f["principais"]]
    return {
        "versao": 1,
        "ano": contratos["ano"],
        "atualizadoEm": date.today().isoformat(),
        "municipios": len(contratos["municipios"]),
        "fornecedores": fornecedores,
    }


def build_sitemap(resumos: list[dict], hoje: str, ufs: list[str] | None = None) -> str:
    paginas = ["", "painel", "municipios", "contas", "quem-financia", "impostos", "shows", "estados", "mapa", "ranking", "comparador", "receitas", "despesas", "fpm", "indicadores", "alertas", "metodologia"]
    urls = [f"{SITE_URL}/{p}" for p in paginas]
    urls += [f"{SITE_URL}/estados/{uf.lower()}" for uf in ufs or []]
    urls += [f"{SITE_URL}/municipios/{r['codigoIbge']}-{slugify(r['nome'])}" for r in resumos]
    body = "".join(f"<url><loc>{u}</loc><lastmod>{hoje}</lastmod></url>\n" for u in urls)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{body}</urlset>\n'


def indices_por_exercicio(base: dict, partes: list[dict], indice: dict, *, anterior: Path | None, cobertura_minima: float = 0.8, shows: dict[str, list[dict]] | None = None, saude: dict | None = None) -> dict[int, dict]:
    """Índices dos exercícios anteriores ao mais recente com cobertura de pelo menos 80%.

    Grava a lista de exercícios disponíveis em ``metadata.exercicios`` de todos os índices.
    """
    atual = indice["metadata"]["exercicioFiscal"]
    total = indice["metadata"]["municipiosComDados"]
    out: dict[int, dict] = {}
    for ano in sorted((a for a in base["anos"] if a < atual), reverse=True):
        idx = build_publicacao(base, partes, anterior=anterior, so_exercicio=ano, shows=shows, saude=saude)[0]
        n = idx["metadata"]["municipiosComDados"]
        if n < cobertura_minima * total:
            log.info("Exercício %s fora do filtro: %d municípios", ano, n)
            continue
        out[ano] = idx
    exercicios = [atual, *out]
    for idx in [indice, *out.values()]:
        idx["metadata"]["exercicios"] = exercicios
    return out


def juntar_shows(partes_shows: list[dict], ufs: list[str], anterior: Path | None) -> tuple[dict[str, list[dict]], dict[str, dict]]:
    """Contratos de shows por município. UF sem job concluído usa o arquivo publicado antes."""
    por_uf = {p["uf"]: p for p in partes_shows}
    for uf in ufs:
        if uf not in por_uf and anterior and (anterior / "shows" / f"{uf}.json").exists():
            por_uf[uf] = read_json(anterior / "shows" / f"{uf}.json")
    for p in por_uf.values():
        p["municipios"] = {c: r for c, r in ((c, pncp.revisar(r)) for c, r in p.get("municipios", {}).items()) if r}
    shows = {codigo: contratos for p in por_uf.values() for codigo, contratos in p.get("municipios", {}).items()}
    return shows, por_uf


def publicar(indice: dict, detalhes: dict[str, dict], sitemap: str, out_dir: Path, sitemap_path: Path | None, estados: dict | None = None, anteriores: dict[int, dict] | None = None, shows_por_uf: dict[str, dict] | None = None) -> None:
    municipios_dir = out_dir / "municipios"
    municipios_dir.mkdir(parents=True, exist_ok=True)
    for codigo, detalhe in detalhes.items():
        write_json(municipios_dir / f"{codigo}.json", detalhe)
    # Município que deixou de ter dados não fica com arquivo velho.
    for path in municipios_dir.glob("*.json"):
        if path.stem not in detalhes:
            path.unlink()
    write_json(out_dir / "indice.json", indice)
    anteriores = anteriores or {}
    for ano, idx in anteriores.items():
        write_json(out_dir / f"indice-{ano}.json", idx)
    for path in out_dir.glob("indice-*.json"):
        if path.stem.removeprefix("indice-") not in {str(a) for a in anteriores}:
            path.unlink()
    if estados:
        write_json(out_dir / "estados.json", estados)
    for uf, parte in (shows_por_uf or {}).items():
        write_json(out_dir / "shows" / f"{uf}.json", parte)
    if sitemap_path:
        sitemap_path.write_text(sitemap, encoding="utf-8")


def carregar_resultados(ideb_arg: str, vacinas_arg: str, out_dir: Path) -> tuple[dict | None, dict | None]:
    """IDEB e vacinas: a saída nova da etapa ou, se ela falhou, o arquivo já publicado (que é
    regravado, para a próxima rodada também ter)."""
    out = []
    for arg, nome in ((ideb_arg, "ideb.json"), (vacinas_arg, "vacinas.json")):
        publicado = out_dir / nome
        path = Path(arg) if arg and Path(arg).exists() else publicado
        dados = read_json(path) if path.exists() else None
        if dados and path != publicado:
            write_json(publicado, dados)
        out.append(dados)
    return out[0], out[1]


def enriquecer(out_dir: Path, ideb: dict | None, vacinas: dict | None) -> None:
    """Aplica IDEB e vacinas ao índice, aos índices por exercício e aos arquivos de município."""
    for path in sorted(out_dir.glob("indice*.json")):
        idx = read_json(path)
        resultados.aplicar_indice(idx, ideb, vacinas)
        write_json(path, idx)
    n = 0
    for path in sorted((out_dir / "municipios").glob("*.json")):
        detalhe = read_json(path)
        resultados.aplicar_detalhe(detalhe, ideb, vacinas)
        write_json(path, detalhe)
        n += 1
    log.info("IDEB e vacinas aplicados a %d municípios", n)


# --------------------------------------------------------------------------- CLI

def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description="ETL de dados públicos do Bem-te-vi.")
    sub = parser.add_subparsers(dest="etapa", required=True)

    p_base = sub.add_parser("base", help="IBGE + FPM de todos os municípios")
    p_base.add_argument("--out", required=True)
    p_base.add_argument("--ano-base", type=int, default=date.today().year - 1, help="Último exercício da DCA a tentar")
    p_base.add_argument("--ufs", default="", help="Só estas UFs, separadas por vírgula (teste)")
    p_base.add_argument("--limite", type=int, default=0, help="Só os N primeiros municípios (teste)")

    p_uf = sub.add_parser("uf", help="SICONFI dos municípios de uma UF")
    p_uf.add_argument("--base", required=True)
    p_uf.add_argument("--uf", required=True)
    p_uf.add_argument("--data-dir", default="", help="Pasta publicada (lê a DCA de exercícios fechados)")
    p_uf.add_argument("--workers", type=int, default=3)
    p_uf.add_argument("--out", required=True)

    p_est = sub.add_parser("estados", help="SICONFI dos 27 governos estaduais")
    p_est.add_argument("--base", required=True)
    p_est.add_argument("--data-dir", default="", help="Pasta publicada (lê o cache de estados.json)")
    p_est.add_argument("--out", required=True)

    p_pub = sub.add_parser("publicar", help="Junta as partes e grava os arquivos do site")
    p_pub.add_argument("--base", required=True)
    p_pub.add_argument("--partes", nargs="+", required=True)
    p_pub.add_argument("--estados", default="", help="Saída da etapa estados (opcional)")
    p_pub.add_argument("--shows", nargs="*", default=None, help="Saídas da etapa shows (opcional)")
    p_pub.add_argument("--saude", default="", help="Saída da etapa saude (opcional; sem ela usa saude.json publicado)")

    p_saude = sub.add_parser("saude", help="Óbitos infantis e nascidos vivos por município (DATASUS)")
    p_saude.add_argument("--out", required=True)
    p_pub.add_argument("--contratos", nargs="*", default=None, help="Saídas mensais da etapa contratos (opcional; sem elas repete a publicação anterior)")

    p_con = sub.add_parser("contratos", help="Contratos de prefeituras no PNCP em um mês (país inteiro)")
    p_con.add_argument("--ano", type=int, required=True)
    p_con.add_argument("--mes", type=int, required=True)
    p_con.add_argument("--out", required=True)
    p_con.add_argument("--linhas", help="Grava também todos os contratos (JSON Lines gzip) para carregar no banco")

    p_banco = sub.add_parser("banco", help="Carrega contratos e municípios no Postgres (NEON_DATABASE_URL)")
    p_banco.add_argument("--linhas", nargs="*", default=[], help="Arquivos gerados por contratos --linhas")
    p_banco.add_argument("--base", help="base.json, para nome, UF e receita dos municípios")
    p_banco.add_argument("--partes", nargs="*", default=[])
    p_banco.add_argument("--ano", type=int, help="Ano dos contratos, para a receita que marca suspeitos")

    p_shows = sub.add_parser("shows", help="Contratações de shows de uma UF no PNCP")
    p_shows.add_argument("--base", required=True)
    p_shows.add_argument("--uf", required=True)
    p_shows.add_argument("--data-dir", default="", help="Pasta publicada (lê os anos fechados de shows/{uf}.json)")
    p_shows.add_argument("--out", required=True)
    p_pub.add_argument("--out-dir", required=True)
    p_pub.add_argument("--sitemap", default="")
    p_pub.add_argument("--minimo", type=int, default=1, help="Falha se publicar menos municípios que isso")

    p_pub.add_argument("--ideb", default="", help="Saída da etapa ideb (opcional; sem ela usa ideb.json publicado)")
    p_pub.add_argument("--vacinas", default="", help="Saída da etapa vacinas (opcional; sem ela usa vacinas.json publicado)")

    p_ideb = sub.add_parser("ideb", help="IDEB por município a partir das planilhas do INEP")
    p_ideb.add_argument("--dir", required=True, help="Pasta com ideb_anos_iniciais_{ano}.zip e ideb_anos_finais_{ano}.zip")
    p_ideb.add_argument("--ano", type=int, required=True)
    p_ideb.add_argument("--out", required=True)

    p_vac = sub.add_parser("vacinas", help="Cobertura vacinal por município (SI-PNI via TabNet)")
    p_vac.add_argument("--out", required=True)

    p_mapa = sub.add_parser("mapa", help="Contornos dos municípios e estados para o mapa (IBGE)")
    p_mapa.add_argument("--out", required=True)

    p_enr = sub.add_parser("enriquecer", help="Junta IDEB e vacinas aos arquivos já publicados")
    p_enr.add_argument("--out-dir", required=True)
    p_enr.add_argument("--ideb", default="")
    p_enr.add_argument("--vacinas", default="")

    sub.add_parser("ufs", help="Lista as UFs para a matriz do GitHub Actions")

    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    if args.etapa == "ufs":
        ufs = sorted({m["uf"] for m in ibge.list_municipios()})
        print(json.dumps(ufs))
        return 0
    if args.etapa == "base":
        ufs = [u.strip().upper() for u in args.ufs.split(",") if u.strip()] or None
        write_json(Path(args.out), build_base(ano_base=args.ano_base, ufs=ufs, limite=args.limite))
        return 0
    if args.etapa == "uf":
        data_dir = Path(args.data_dir) if args.data_dir else None
        write_json(Path(args.out), build_uf(read_json(Path(args.base)), args.uf.upper(), data_dir=data_dir, workers=args.workers))
        return 0

    if args.etapa == "estados":
        data_dir = Path(args.data_dir) if args.data_dir else None
        write_json(Path(args.out), build_estados(read_json(Path(args.base)), data_dir=data_dir))
        return 0

    if args.etapa == "saude":
        consolidados = datasus.anos_consolidados(date.today().year)
        write_json(Path(args.out), datasus.build_saude(consolidados, [consolidados[-1] + 1]))
        return 0

    if args.etapa == "ideb":
        pasta = Path(args.dir)
        planilhas = {e: inep.ler_zip(pasta / f"ideb_{e}_{args.ano}.zip") for e in inep.ETAPAS}
        write_json(Path(args.out), inep.build_ideb(planilhas, args.ano))
        return 0

    if args.etapa == "vacinas":
        write_json(Path(args.out), pni.build_vacinas())
        return 0

    if args.etapa == "mapa":
        write_json(Path(args.out), malhas.build_mapa(malhas.baixar("municipio"), malhas.baixar("UF")))
        return 0

    if args.etapa == "enriquecer":
        out_dir = Path(args.out_dir)
        ideb, vacinas = carregar_resultados(args.ideb, args.vacinas, out_dir)
        enriquecer(out_dir, ideb, vacinas)
        return 0

    if args.etapa == "contratos":
        linhas: list | None = [] if args.linhas else None
        write_json(Path(args.out), pncp_contratos.build_mes(args.ano, args.mes, ate=date.today(), linhas=linhas))
        if args.linhas:
            banco.gravar_linhas(Path(args.linhas), linhas or [])
        return 0

    if args.etapa == "banco":
        url = os.environ.get("NEON_DATABASE_URL")
        if not url:
            log.warning("NEON_DATABASE_URL vazio: nada carregado no banco")
            return 0
        municipios = None
        if args.base:
            municipios = banco.linhas_municipios(read_json(Path(args.base)), [read_json(Path(p)) for p in args.partes if Path(p).exists()], args.ano)
        banco.carregar(url, [Path(p) for p in args.linhas if Path(p).exists()], municipios)
        return 0

    if args.etapa == "shows":
        base = read_json(Path(args.base))
        uf = args.uf.upper()
        cache_path = Path(args.data_dir) / "shows" / f"{uf}.json" if args.data_dir else None
        cache = read_json(cache_path) if cache_path and cache_path.exists() else None
        anos = sorted({*base["anos"][-2:], base["anoBase"] + 1})
        write_json(Path(args.out), pncp.build_shows_uf(uf, anos, cache))
        return 0

    partes = [read_json(Path(p)) for p in args.partes if Path(p).exists()]
    shows, shows_por_uf = (None, None)
    if args.shows is not None:
        partes_shows = [read_json(Path(p)) for p in args.shows if Path(p).exists()]
        ufs = sorted({m["uf"] for m in read_json(Path(args.base))["municipios"]})
        shows, shows_por_uf = juntar_shows(partes_shows, ufs, Path(args.out_dir))
    estados_parte = read_json(Path(args.estados)) if args.estados and Path(args.estados).exists() else None
    contratos = None
    meses = [read_json(Path(p)) for p in (args.contratos or []) if Path(p).exists()]
    if meses:
        anos = {p["ano"] for p in meses}
        if len(anos) != 1:
            raise SystemExit(f"Meses de contratos de anos diferentes: {sorted(anos)}")
        if len(meses) < 12:
            log.warning("Contratos: só %d de 12 meses; o total do ano fica incompleto", len(meses))
        contratos = {"ano": anos.pop(), "meses": sorted(p["mes"] for p in meses), "municipios": pncp_contratos.juntar_meses(meses)}
    # Saúde: a etapa nova ou, se ela falhou, o arquivo da publicação anterior.
    saude_path = Path(args.saude) if args.saude and Path(args.saude).exists() else Path(args.out_dir) / "saude.json"
    saude = read_json(saude_path) if saude_path.exists() else None
    indice, detalhes, sitemap, estados = build_publicacao(
        read_json(Path(args.base)), partes, anterior=Path(args.out_dir), estados_parte=estados_parte, shows=shows, saude=saude, contratos=contratos
    )
    publicados = indice["metadata"]["municipiosComDados"]
    if publicados < args.minimo:
        log.error("Só %d municípios com dados (mínimo %d); nada publicado.", publicados, args.minimo)
        return 1
    anteriores = indices_por_exercicio(read_json(Path(args.base)), partes, indice, anterior=Path(args.out_dir), shows=shows, saude=saude)
    ideb, vacinas = carregar_resultados(args.ideb, args.vacinas, Path(args.out_dir))
    for idx in [indice, *anteriores.values()]:
        resultados.aplicar_indice(idx, ideb, vacinas)
    for detalhe in detalhes.values():
        resultados.aplicar_detalhe(detalhe, ideb, vacinas)
    publicar(indice, detalhes, sitemap, Path(args.out_dir), Path(args.sitemap) if args.sitemap else None, estados, anteriores, shows_por_uf)
    if saude:
        write_json(Path(args.out_dir) / "saude.json", saude)
    if contratos:
        nacional = build_contratos_nacional(contratos, read_json(Path(args.base)), partes)
        nacional["meses"] = contratos["meses"]
        write_json(Path(args.out_dir) / "contratos.json", nacional)
    log.info("Publicados %d municípios (%d sem DCA) em %s", publicados, len(indice["semDados"]), args.out_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main())
