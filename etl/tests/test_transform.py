import unittest

import tempfile
from unittest import mock
from pathlib import Path

from observa_etl import build, ibge, siconfi, tesouro
from observa_etl.build import consolidar_serie_anual
from observa_etl.text import normalize_name


def rec(coluna, cod, valor, conta=""):
    return {"coluna": coluna, "cod_conta": cod, "conta": conta, "valor": valor}


class ReceitasTest(unittest.TestCase):
    def test_receita_liquida_por_origem(self):
        rows = [
            rec("Receitas Brutas Realizadas", "ReceitasExcetoIntraOrcamentarias", 1000.0),
            rec("Deduções - FUNDEB", "ReceitasExcetoIntraOrcamentarias", 100.0),
            rec("Receitas Brutas Realizadas", "RO1.7.1.1.51.0.0", 400.0),
            rec("Deduções - FUNDEB", "RO1.7.1.1.51.0.0", 80.0),
            rec("Receitas Brutas Realizadas", "RO1.1.1.2.50.0.0", 50.0),
            rec("Receitas Brutas Realizadas", "RO1.1.0.0.00.0.0", 120.0),
            rec("Outras Deduções da Receita", "RO1.1.0.0.00.0.0", 20.0),
        ]
        out = siconfi.summarize_receitas(rows)
        self.assertEqual(out["total"], 900.0)
        self.assertEqual(out["origens"]["FPM"], 320.0)
        self.assertEqual(out["origens"]["IPTU"], 50.0)
        self.assertEqual(out["receitaPropria"], 100.0)
        self.assertAlmostEqual(sum(out["origens"].values()), 900.0)

    def test_sem_total_retorna_none(self):
        self.assertIsNone(siconfi.summarize_receitas([rec("Receitas Brutas Realizadas", "RO1.0.0.0.00.0.0", 1.0)]))


class DespesasTest(unittest.TestCase):
    def test_funcoes_e_outras(self):
        def d(conta, valor, coluna="Despesas Empenhadas"):
            return {"coluna": coluna, "cod_conta": "TotalDespesas", "conta": conta, "valor": valor}

        rows = [
            d("Despesas Exceto Intraorçamentárias", 1000.0),
            d("10 - Saúde", 300.0),
            d("10.301 - Atenção Básica", 200.0),
            d("12 - Educação", 250.0),
            d("15 - Urbanismo", 100.0),
            d("17 - Saneamento", 50.0),
            d("FU10 - Demais Subfunções", 10.0),
            d("10 - Saúde", 999.0, coluna="Despesas Liquidadas"),
        ]
        out = siconfi.summarize_despesas(rows)
        self.assertEqual(out["total"], 1000.0)
        self.assertEqual(out["funcoes"]["Saúde"], 300.0)
        self.assertEqual(out["funcoes"]["Infraestrutura"], 150.0)
        self.assertEqual(out["funcoes"]["Outras"], 300.0)


class PontualidadeTest(unittest.TestCase):
    def item(self, entregavel, periodo, data, periodicidade="B", status="HO"):
        return {"instituicao": "Prefeitura Municipal de X", "entregavel": entregavel, "periodo": periodo,
                "periodicidade": periodicidade, "data_status": data, "status_relatorio": status}

    def test_score(self):
        items = [self.item("Relatório Resumido de Execução Orçamentária", p, "2025-01-01T00:00:00Z") for p in range(1, 7)]
        items += [self.item("Relatório de Gestão Fiscal", p, "2025-01-01T00:00:00Z", "Q") for p in range(1, 4)]
        items += [self.item("Balanço Anual (DCA)", 1, "2026-05-15T00:00:00Z", "A")]  # atrasada
        items += [self.item("MSC Agregada", m, "2025-01-01T00:00:00Z", "M", None) for m in range(1, 12)]  # falta dezembro
        items += [{**self.item("MSC Agregada", 1, "2025-01-01T00:00:00Z", "M"), "instituicao": "Câmara"}]
        score = siconfi.pontualidade_score(items, 2025)
        self.assertAlmostEqual(score, round(100 * (6 + 3 + 0.5 + 11) / 22, 1))

    def test_prazo_msc_dezembro_vira_o_ano(self):
        self.assertEqual(str(siconfi._deadline("MSC Agregada", "M", 12, 2025)), "2026-01-31")
        self.assertEqual(str(siconfi._deadline("Relatório Resumido de Execução Orçamentária", "B", 6, 2025)), "2026-01-30")


class IbgeTest(unittest.TestCase):
    def test_parse_agregado_pega_periodo_mais_recente(self):
        payload = [{"resultados": [{"series": [
            {"localidade": {"id": "3550308"}, "serie": {"2025": "11000000", "2026": "11911337"}},
            {"localidade": {"id": "2304400"}, "serie": {"2026": "..."}},
        ]}]}]
        self.assertEqual(ibge.parse_agregado(payload), {"3550308": (2026, 11911337.0)})


class PopulacaoAnoTest(unittest.TestCase):
    def test_ano_mais_proximo_prefere_anterior_no_empate(self):
        self.assertEqual(ibge.closest_year({2022: 1.0, 2024: 2.0, 2025: 3.0}, 2023), (2022, 1.0))
        self.assertEqual(ibge.closest_year({2021: 1.0, 2024: 2.0}, 2023), (2024, 2.0))
        self.assertIsNone(ibge.closest_year({}, 2023))


class TesouroTest(unittest.TestCase):
    def test_parse_fpm_csv(self):
        csv_text = (
            "Município;UF;ANO;Mês;1º Decêndio;2º Decêndio;3º Decêndio;Item transferência;Transferência;\r\n"
            "Acrelândia;AC;2026;09;100;200;300;FPM;FPM;\r\n"
            "Acrelândia;AC;2026;09;10;20;30;FPM;FUNDEB;\r\n"
            "Acrelândia;AC;2026;09;0;0;-1;FPM;AJUSTE FUNDEB;\r\n"
            "Acrelândia;AC;2026;09;50;0;0;FPM 1%;FPM 1%;\r\n"
            "Acrelândia;AC;2026;09;5;5;5;ITR;ITR;\r\n"
            "Outra;AC;2026;09;1;1;1;FPM;FPM;\r\n"
        ).encode("latin-1")
        out = tesouro.parse_fpm_csv(csv_text, {(tesouro.nome_chave("ACRELÂNDIA"), "AC"): "1200013"})
        self.assertEqual(out, {(2026, 9): {"1200013": {"bruto": 709.0, "liquido": 650.0}}})


class NomeChaveTest(unittest.TestCase):
    def test_apostrofo(self):
        self.assertEqual(tesouro.nome_chave("Alta Floresta D'Oeste"), tesouro.nome_chave("ALTA FLORESTA DOESTE"))
        self.assertEqual(tesouro.nome_chave("Olho d'Água"), tesouro.nome_chave("OLHO D AGUA"))


class SerieAnualTest(unittest.TestCase):
    def test_painel_fixo_e_cobertura_minima(self):
        def row(m, a, r):
            return {"municipioId": m, "exercicio": a, "receita": r, "despesa": r / 2}
        series = [row("a", 2023, 10), row("b", 2023, 20), row("c", 2023, 5),
                  row("a", 2024, 11), row("b", 2024, 22),
                  row("a", 2025, 12)]
        # 4 municípios no total: 2023 (3/4) e 2024 (2/4) passam com 50%, 2025 (1/4) não.
        serie = consolidar_serie_anual(series, 4, cobertura_minima=0.5)
        self.assertEqual([p["exercicio"] for p in serie], [2023, 2024])
        # Painel = {a, b}: "c" fica fora para não inflar 2023.
        self.assertEqual(serie[0]["receita"], 30)
        self.assertEqual(serie[1]["receita"], 33)
        self.assertEqual(serie[1]["despesa"], 16.5)

    def test_sem_anos_suficientes(self):
        self.assertEqual(consolidar_serie_anual([], 3), [])


class PublicacaoTest(unittest.TestCase):
    def dca(self, receita, despesa):
        origens = {o: 0.0 for o in build.ORIGENS}
        origens["FPM"] = receita * 0.4
        origens["Outras"] = receita * 0.6
        funcoes = {f: 0.0 for f in build.FUNCOES}
        funcoes["Saúde"] = despesa * 0.3
        funcoes["Outras"] = despesa * 0.7
        fontes = {"propria": receita * 0.2, "uniao": receita * 0.5, "estado": receita * 0.2, "fundeb": receita * 0.1,
                  "emprestimos": 0.0, "outras": 0.0}
        funcoes["Administração"] = despesa * 0.1
        funcoes["Outras"] = despesa * 0.6
        return {"receitas": {"total": receita, "origens": origens, "receitaPropria": receita * 0.2, "fontes": fontes},
                "despesas": {"total": despesa, "funcoes": funcoes, "legislativa": despesa * 0.05, "versao": 2}}

    def base(self):
        return {
            "anoBase": 2025, "anos": [2024, 2025], "fpmSerie": [{"mes": "Jan/26", "fpm": 1.0, "fpmAjustado": 0.8}],
            "municipios": [
                {"codigo": "1100015", "nome": "Alta Floresta D'Oeste", "uf": "RO", "regiao": "Norte",
                 "populacao": [2025, 20000], "pib": [2023, 500000.0], "populacaoPib": [2023, 21000]},
                {"codigo": "1100023", "nome": "Ariquemes", "uf": "RO", "regiao": "Norte", "populacao": [2025, 100000]},
                {"codigo": "1200013", "nome": "Acrelândia", "uf": "AC", "regiao": "Norte", "populacao": [2025, 15000]},
            ],
        }

    def test_indice_detalhe_e_sem_dados(self):
        partes = [
            {"uf": "RO", "municipios": {
                "1100015": {"dca": {"2024": self.dca(90e6, 80e6), "2025": self.dca(100e6, 110e6)}, "transparencia": 80.0},
                "1100023": {"dca": {}, "transparencia": None},
            }},
            {"uf": "AC", "municipios": {"1200013": {"dca": {"2025": self.dca(50e6, 40e6)}, "transparencia": None}}},
        ]
        indice, detalhes, sitemap, _ = build.build_publicacao(self.base(), partes)
        cols = indice["colunas"]["municipio"]
        linha = dict(zip(cols, indice["municipios"][0]))
        self.assertEqual(linha["codigoIbge"], "1100015")
        self.assertEqual(linha["receita"], 100.0)
        self.assertEqual(linha["status"], "Crítico")
        self.assertEqual(linha["pibPerCapita"], round(500000.0 * 1000 / 21000))
        self.assertEqual(len(indice["municipios"][0]), len(cols) + len(build.ORIGENS) + len(build.FUNCOES))
        self.assertEqual(indice["semDados"], [["1100023", "Ariquemes", "RO", 100000]])
        self.assertEqual(indice["metadata"]["municipiosComDados"], 2)
        self.assertEqual(set(detalhes), {"1100015", "1200013"})
        self.assertEqual([s["exercicio"] for s in detalhes["1100015"]["serieHistorica"]], [2024, 2025])
        self.assertIn("/municipios/1100015-alta-floresta-d-oeste", sitemap)

    def test_indice_por_exercicio(self):
        partes = [
            {"uf": "RO", "municipios": {
                "1100015": {"dca": {"2024": self.dca(90e6, 80e6), "2025": self.dca(100e6, 110e6)}, "transparencia": 80.0},
            }},
            {"uf": "AC", "municipios": {"1200013": {"dca": {"2024": self.dca(40e6, 30e6), "2025": self.dca(50e6, 40e6)}, "transparencia": None}}},
        ]
        indice = build.build_publicacao(self.base(), partes)[0]
        anteriores = build.indices_por_exercicio(self.base(), partes, indice, anterior=None)
        self.assertEqual(list(anteriores), [2024])
        idx = anteriores[2024]
        linha = dict(zip(idx["colunas"]["municipio"], idx["municipios"][0]))
        self.assertEqual((linha["exercicio"], linha["receita"], linha["status"]), (2024, 90.0, "Saudável"))
        self.assertIsNone(linha["pessoalPct"])
        self.assertEqual(idx["metadata"]["exercicioFiscal"], 2024)
        self.assertEqual(indice["metadata"]["exercicios"], [2025, 2024])
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            build.write_json(out / "indice-2019.json", {})
            build.publicar(indice, {}, "", out, None, None, anteriores)
            self.assertEqual(sorted(p.name for p in out.glob("indice*.json")), ["indice-2024.json", "indice.json"])

    def test_uf_sem_job_usa_publicacao_anterior(self):
        with tempfile.TemporaryDirectory() as tmp:
            anterior = Path(tmp)
            build.write_json(anterior / "municipios" / "1200013.json", {"dca": {"2025": self.dca(50e6, 40e6)}})
            partes = [{"uf": "RO", "municipios": {"1100015": {"dca": {"2025": self.dca(100e6, 90e6)}, "transparencia": None}}}]
            indice, detalhes, _, _ = build.build_publicacao(self.base(), partes, anterior=anterior)
        self.assertIn("1200013", detalhes)
        self.assertEqual(indice["metadata"]["municipiosComDados"], 2)

    def test_cache_so_para_exercicios_fechados(self):
        chamadas = []
        with mock.patch.object(build, "fetch_dca_ano", lambda codigo, ano: chamadas.append(ano) or self.dca(1e6, 1e6)), \
                mock.patch.object(build.siconfi, "fetch_extrato", lambda codigo, ano: []), \
                mock.patch.object(build.siconfi, "fetch_rgf", lambda *a, **k: []), \
                mock.patch.object(build.siconfi, "fetch_rreo", lambda *a, **k: []):
            out = build.collect_municipio("1100015", [2024, 2025], 2025, {2024: self.dca(9e6, 9e6)})
        self.assertEqual(chamadas, [2025])
        self.assertEqual(out["dca"]["2024"]["receitas"]["total"], 9e6)


    def test_segunda_volta_para_quem_falhou(self):
        chamadas = {"n": 0}

        def dca(codigo, ano):
            chamadas["n"] += 1
            if chamadas["n"] == 1:
                raise RuntimeError("HTTP Error 429")
            return self.dca(5e6, 4e6)

        base = {"anoBase": 2025, "anos": [2025], "municipios": [{"codigo": "1200013", "uf": "AC"}]}
        with mock.patch.object(build, "fetch_dca_ano", dca), \
                mock.patch.object(build.siconfi, "fetch_extrato", lambda codigo, ano: []), \
                mock.patch.object(build.siconfi, "fetch_rgf", lambda *a, **k: []), \
                mock.patch.object(build.siconfi, "fetch_rreo", lambda *a, **k: []), \
                mock.patch.object(build.time, "sleep", lambda s: None):
            parte = build.build_uf(base, "AC", data_dir=None, workers=1)
        self.assertEqual(list(parte["municipios"]["1200013"]["dca"]), ["2025"])

    def test_contas_e_estados(self):
        base = {**self.base(),
                "estados": [{"codigo": "11", "uf": "RO", "nome": "Rondônia", "regiao": "Norte", "populacao": 1800000},
                            {"codigo": "12", "uf": "AC", "nome": "Acre", "regiao": "Norte", "populacao": 900000}],
                "capag": {"municipios": {"1100015": {"nota": "C", "notas": ["A", "C", "C"]}},
                          "estados": {"RO": {"nota": "B"}}, "posicao": {"municipios": "Capag 2026"}},
                "emendas": {"1100015": {"2025": {"total": 2e6, "individual": 1.5e6, "bancada": 0.5e6, "especial": 1e6}}}}
        rgf = {"ano": 2025, "periodicidade": "Q", "pessoalPct": 56.2, "caixaLivre": -3e6}
        partes = [{"uf": "RO", "municipios": {"1100015": {
            "dca": {"2024": self.dca(90e6, 95e6), "2025": self.dca(100e6, 110e6)}, "transparencia": None, "rgf": rgf}}}]
        estados_parte = {"estados": {"RO": {"dca": {"2025": self.dca(10e9, 11e9)}, "rgf": None}}}
        indice, detalhes, sitemap, estados = build.build_publicacao(base, partes, estados_parte=estados_parte)
        linha = dict(zip(indice["colunas"]["municipio"], indice["municipios"][0]))
        self.assertEqual(linha["deficitAnos"], 2)
        self.assertEqual(linha["capag"], "C")
        self.assertEqual(linha["pessoalPct"], 56.2)
        self.assertEqual(linha["caixaLivre"], -3.0)
        self.assertEqual(linha["dependencia"], 80.0)
        self.assertEqual(linha["emendas"], 2.0)
        # Receita própria 20 mi contra câmara (5,5 mi) + administração (11 mi).
        self.assertEqual(linha["coberturaEstrutura"], round(20e6 / (0.15 * 110e6), 2))
        detalhe = detalhes["1100015"]
        self.assertEqual(detalhe["fontes"]["2025"]["uniao"], 50e6)
        self.assertEqual(detalhe["emendas"][0]["especial"], 1e6)
        self.assertEqual(detalhe["contas"]["capag"]["posicao"], "Capag 2026")
        ro = next(e for e in estados["estados"] if e["uf"] == "RO")
        self.assertEqual(ro["deficitAnos"], 1)
        self.assertEqual(ro["capag"]["nota"], "B")
        self.assertEqual(ro["municipios"]["caixaNegativo"], 1)
        self.assertEqual(ro["municipios"]["pessoalAcimaLimite"], 1)
        self.assertIn("/estados/ro", sitemap)

    def test_pisos_no_indice_detalhe_e_estado(self):
        base = {**self.base(), "estados": [{"codigo": "11", "uf": "RO", "nome": "Rondônia", "regiao": "Norte", "populacao": 1}]}
        pisos = {"ano": 2025, "educacao": {"aplicado": 24.1, "minimo": 25.0}, "saude": {"aplicado": 20.0, "minimo": 15.0}}
        partes = [{"uf": "RO", "municipios": {"1100015": {
            "dca": {"2025": self.dca(100e6, 90e6)}, "transparencia": None, "rgf": None, "pisos": pisos}}}]
        estados_parte = {"estados": {"RO": {"dca": {"2025": self.dca(10e9, 9e9)}, "rgf": None,
                                            "pisos": {**pisos, "ano": 2024}}}}
        indice, detalhes, _, estados = build.build_publicacao(base, partes, estados_parte=estados_parte)
        linha = dict(zip(indice["colunas"]["municipio"], indice["municipios"][0]))
        self.assertEqual((linha["educacaoPct"], linha["fundebPct"], linha["saudePct"]), (24.1, None, 20.0))
        self.assertEqual(detalhes["1100015"]["pisos"], pisos)
        self.assertIn("Previdência", indice["colunas"]["despesas"])
        ro = estados["estados"][0]
        # Pisos de outro exercício que não o do balanço mostrado não aparecem.
        self.assertIsNone(ro["pisos"])
        self.assertEqual((ro["municipios"]["pisosComDado"], ro["municipios"]["abaixoPisoEducacao"],
                          ro["municipios"]["abaixoPisoSaude"]), (1, 1, 0))


class FontesRgfTest(unittest.TestCase):
    def test_fontes_da_receita(self):
        rows = [
            rec("Receitas Brutas Realizadas", "ReceitasExcetoIntraOrcamentarias", 1000.0),
            rec("Receitas Brutas Realizadas", "RO1.1.0.0.00.0.0", 100.0),
            rec("Receitas Brutas Realizadas", "RO1.7.1.0.00.0.0", 500.0),
            rec("Deduções - FUNDEB", "RO1.7.1.0.00.0.0", 50.0),
            rec("Receitas Brutas Realizadas", "RO1.7.2.0.00.0.0", 200.0),
            rec("Receitas Brutas Realizadas", "RO1.7.5.1.00.0.0", 150.0),
            rec("Receitas Brutas Realizadas", "RO2.1.0.0.00.0.0", 30.0),
            rec("Receitas Brutas Realizadas", "RO2.4.1.0.00.0.0", 20.0),
        ]
        f = siconfi.summarize_receitas(rows)["fontes"]
        self.assertEqual((f["propria"], f["uniao"], f["estado"], f["fundeb"], f["emprestimos"]), (100.0, 470.0, 200.0, 150.0, 30.0))
        self.assertAlmostEqual(f["outras"], 50.0)

    def test_rgf(self):
        def r(anexo, cod, coluna, valor, conta=""):
            return {"anexo": anexo, "cod_conta": cod, "coluna": coluna, "valor": valor, "conta": conta}

        rows = [
            r("RGF-Anexo 01", "DespesaComPessoalTotal", "Valor", 160.0),
            r("RGF-Anexo 01", "DespesaComPessoalTotal", "% sobre a RCL Ajustada", 50.82),
            r("RGF-Anexo 01", "LimiteMaximoDespesaComPessoalTotal", "% sobre a RCL Ajustada", 54),
            r("RGF-Anexo 01", "ReceitaCorrenteLiquidaAjustada", "Valor", 314.0),
            r("RGF-Anexo 05", "DisponibilidadeDeCaixaLiquidaAposRP", "x", -5.0, "TOTAL DOS RECURSOS NÃO VINCULADOS (I)"),
            r("RGF-Anexo 05", "DisponibilidadeDeCaixaLiquidaAposRP", "x", 9.0, "TOTAL (IV) = (I + II + III)"),
            r("RGF-Anexo 05", "DisponibilidadeDeCaixaLiquidaAposRP", "x", 99.0, "Recursos Vinculados à Saúde"),
            r("RGF-Anexo 02", "PercentualDaDCLSobreARCL", "Até o 1º Quadrimestre", 10.0),
            r("RGF-Anexo 02", "PercentualDaDCLSobreARCL", "Até o 3º Quadrimestre", 12.5),
        ]
        out = siconfi.summarize_rgf(rows)
        self.assertEqual(out, {"pessoal": 160.0, "pessoalPct": 50.82, "pessoalLimitePct": 54.0, "rcl": 314.0,
                               "caixaLivre": -5.0, "caixaTotal": 9.0, "dividaPct": 12.5})
        self.assertIsNone(siconfi.summarize_rgf([]))

    def test_periodicidade(self):
        extrato = [{"instituicao": "Câmara", "entregavel": "Relatório de Gestão Fiscal", "periodicidade": "Q"},
                   {"instituicao": "Prefeitura Municipal de X", "entregavel": "Relatório de Gestão Fiscal", "periodicidade": "S"}]
        self.assertEqual(siconfi.rgf_periodicidade(extrato), "S")
        self.assertEqual(siconfi.rgf_periodicidade([]), "Q")


class PisosTest(unittest.TestCase):
    def test_resumo_do_anexo_14(self):
        def r(chave, coluna, valor):
            return {"cod_conta": siconfi.PISO_CONTAS[chave], "coluna": coluna, "valor": valor}

        rows = [
            r("educacao", "Valor Apurado Até o Bimestre", 2085.5), r("educacao", "% Mínimo a Aplicar no Exercício", 25),
            r("educacao", "% Aplicado Até o Bimestre", 25.17),
            r("fundeb", "% Mínimo a Aplicar no Exercício", 70), r("fundeb", "% Aplicado Até o Bimestre", 98.2),
            r("saude", "% Mínimo a Aplicar no Exercício", 15), r("saude", "% Aplicado Até o Bimestre", 0),
            {"cod_conta": "Outra", "coluna": "% Aplicado Até o Bimestre", "valor": 50},
        ]
        self.assertEqual(siconfi.summarize_pisos(rows), {
            "educacao": {"valor": 2085.5, "minimo": 25.0, "aplicado": 25.17},
            "fundeb": {"minimo": 70.0, "aplicado": 98.2},
        })
        self.assertIsNone(siconfi.summarize_pisos([]))

    def test_percentual_em_fracao(self):
        def r(chave, coluna, valor):
            return {"cod_conta": siconfi.PISO_CONTAS[chave], "coluna": coluna, "valor": valor}

        rows = [
            r("educacao", "% Mínimo a Aplicar no Exercício", 0.25), r("educacao", "% Aplicado Até o Bimestre", 25.37),
            r("saude", "% Mínimo a Aplicar no Exercício", 0.12), r("saude", "% Aplicado Até o Bimestre", 0.17),
        ]
        self.assertEqual(siconfi.summarize_pisos(rows), {
            "educacao": {"minimo": 25.0, "aplicado": 25.37},
            "saude": {"minimo": 12.0, "aplicado": 17.0},
        })

    def test_menos_de_1_por_cento_fica_sem_dado(self):
        conta = siconfi.PISO_CONTAS["saude"]
        rows = [{"cod_conta": conta, "coluna": "% Mínimo a Aplicar no Exercício", "valor": 15},
                {"cod_conta": conta, "coluna": "% Aplicado Até o Bimestre", "valor": 0.2}]
        self.assertIsNone(siconfi.summarize_pisos(rows))

    def test_fracao_convertida_antes_de_arredondar(self):
        conta = siconfi.PISO_CONTAS["educacao"]
        rows = [{"cod_conta": conta, "coluna": "% Mínimo a Aplicar no Exercício", "valor": 0.25},
                {"cod_conta": conta, "coluna": "% Aplicado Até o Bimestre", "valor": 0.2499}]
        self.assertEqual(siconfi.summarize_pisos(rows)["educacao"], {"minimo": 25.0, "aplicado": 24.99})

    def test_municipio_mantem_piso_antigo_se_a_rebusca_falhar(self):
        antigo = {"ano": 2025, "saude": {"aplicado": 20.0, "minimo": 15.0}}
        with mock.patch.object(build, "fetch_dca_ano", lambda codigo, ano: PublicacaoTest.dca(None, 5e6, 4e6)), \
                mock.patch.object(build.siconfi, "fetch_extrato", lambda codigo, ano: []), \
                mock.patch.object(build.siconfi, "fetch_rgf", lambda *a, **k: []), \
                mock.patch.object(build.siconfi, "fetch_rreo", side_effect=RuntimeError("429")), \
                self.assertLogs("observa_etl", level="WARNING"):
            out = build.collect_municipio("1100015", [2025], 2025, {}, None, antigo)
        self.assertEqual(out["pisos"], antigo)
        self.assertEqual(out["falhas"], 1)

    def test_rreo_simplificado_quando_o_completo_vem_vazio(self):
        tipos = []

        def pagina(path, params):
            tipos.append(params["co_tipo_demonstrativo"])
            return [{"x": 1}] if params["co_tipo_demonstrativo"] == "RREO Simplificado" else []

        with mock.patch.object(siconfi, "fetch_paginated", pagina):
            self.assertEqual(siconfi.fetch_rreo("3100104", 2025, 6, "RREO-Anexo 14"), [{"x": 1}])
        self.assertEqual(tipos, ["RREO", "RREO Simplificado"])

    def test_previdencia_e_divida_saem_de_outras(self):
        rows = [
            {"coluna": "Despesas Empenhadas", "conta": "Despesas Exceto Intraorçamentárias", "valor": 100},
            {"coluna": "Despesas Empenhadas", "conta": "09 - Previdência Social", "valor": 20},
            {"coluna": "Despesas Empenhadas", "conta": "28 - Encargos Especiais", "valor": 10},
            {"coluna": "Despesas Empenhadas", "conta": "10 - Saúde", "valor": 30},
        ]
        d = siconfi.summarize_despesas(rows)
        self.assertEqual(d["funcoes"], {"Previdência": 20.0, "Dívida e encargos": 10.0, "Saúde": 30.0, "Outras": 40.0})
        self.assertEqual(d["versao"], siconfi.VERSAO_DESPESAS)

    def test_pisos_do_cache_sem_nova_busca(self):
        cache = {"ano": 2025, "versao": build.PISOS_VERSAO, "saude": {"aplicado": 20.0, "minimo": 15.0}}
        with mock.patch.object(build.siconfi, "fetch_rreo", side_effect=AssertionError("não devia buscar")):
            self.assertEqual(build.fetch_pisos("1100015", 2025, cache), (cache, False))
        with mock.patch.object(build.siconfi, "fetch_rreo", side_effect=RuntimeError("429")), \
                self.assertLogs("observa_etl", level="WARNING"):
            self.assertEqual(build.fetch_pisos("1100015", 2026, cache), (None, True))
        # Cache de versão antiga (sem o RREO Simplificado) é rebuscado.
        with mock.patch.object(build.siconfi, "fetch_rreo", lambda *a, **k: []):
            self.assertEqual(build.fetch_pisos("1100015", 2025, {**cache, "versao": 1}), (None, False))


class CacheLegadoTest(unittest.TestCase):
    def test_dca_antiga_rebuscada_mas_mantida_se_a_busca_falhar(self):
        legado = {"receitas": {"total": 5e6, "origens": {}}, "despesas": {"total": 4e6, "funcoes": {}}}

        def falha(codigo, ano):
            raise RuntimeError("HTTP 429")

        with mock.patch.object(build, "fetch_dca_ano", falha), \
                mock.patch.object(build.siconfi, "fetch_extrato", lambda codigo, ano: []), \
                mock.patch.object(build.siconfi, "fetch_rgf", lambda *a, **k: []), \
                mock.patch.object(build.siconfi, "fetch_rreo", lambda *a, **k: []), \
                self.assertLogs("observa_etl", level="WARNING"):
            out = build.collect_municipio("1100015", [2024], 2025, {2024: legado})
        self.assertEqual(out["dca"], {"2024": legado})
        self.assertEqual(out["falhas"], 1)


class DcaConsistenteTest(unittest.TestCase):
    def test_descarta_balanco_pela_metade(self):
        from observa_etl.build import dca_consistente

        def ano(receita, despesa=None):
            return {"receitas": {"total": receita}, "despesas": {"total": despesa or receita}}

        dca = {2022: ano(67e6), 2023: ano(81e6), 2024: ano(101e6), 2025: ano(132.01)}
        with self.assertLogs("observa_etl", level="WARNING"):
            self.assertEqual(sorted(dca_consistente(dca)), [2022, 2023, 2024])
        self.assertEqual(sorted(dca_consistente({2024: ano(10e6), 2025: ano(9e6)})), [2024, 2025])
        # Ronda Alta/RS: receita a 31% da mediana e despesa 3 vezes a receita.
        ronda = {2022: ano(54e6), 2023: ano(66e6), 2024: ano(66e6), 2025: ano(20e6, 62e6)}
        with self.assertLogs("observa_etl", level="WARNING"):
            self.assertEqual(sorted(dca_consistente(ronda)), [2022, 2023, 2024])
        # Queda real de receita com despesa ajustada continua valendo.
        queda = {2023: ano(70e6), 2024: ano(100e6), 2025: ano(45e6, 50e6)}
        self.assertEqual(sorted(dca_consistente(queda)), [2023, 2024, 2025])


class TesouroDadosTest(unittest.TestCase):
    def test_capag_estados(self):
        raw = "UF;Indicador 1;Nota 1;Indicador 2;Nota 2;Indicador 3;Nota 3;Classificação da CAPAG;Qualidade\nAC;27,98%;A;93,52%;B;-1,07%;C;C;Bicf\n".encode("utf-8")
        out = tesouro.parse_capag_estados(raw)
        self.assertEqual(out["AC"]["nota"], "C")
        self.assertEqual(out["AC"]["endividamento"], 27.98)
        self.assertEqual(out["AC"]["notas"], ["A", "B", "C"])

    def test_emendas(self):
        raw = ("Nome Ente;UF;Código Siafi;Código IBGE;Data;Ano;Mês;Tipo Ente;OB;CNPJ do Favorecido;Nome Favorecido;Nome Emenda;Transferência Especial;Categoria Econômica Despesa;Valor\n"
               "Gravatal;SC;8121;4206207;42005;2025;janeiro;Município;x;1;M;Emenda Individual;Sim;DESPESAS DE CAPITAL;195000\n"
               "Gravatal;SC;8121;4206207;42005;2025;março;Município;x;1;M;Emenda de Bancada;Não;DESPESAS CORRENTES;1000,50\n"
               "Gravatal;SC;8121;4206207;42005;2019;março;Município;x;1;M;Emenda de Bancada;Não;DESPESAS CORRENTES;7\n").encode("utf-8")
        out = tesouro.parse_emendas(raw, {2025})
        self.assertEqual(out["4206207"][2025], {"total": 196000.5, "individual": 195000.0, "bancada": 1000.5, "especial": 195000.0})
        self.assertNotIn(2019, out["4206207"])

    def test_recurso_mais_novo_pelo_nome(self):
        nomes = ["CAPAG Municípios 2024 - 15/10/2024", "Capag Municípios 2026 - 01/06/2026", "Capag Municípios 2026 - 01/09/2026", "Capag Municípios 2025 - 09/11/2025"]
        self.assertEqual(max(nomes, key=tesouro._ordem_recurso), "Capag Municípios 2026 - 01/09/2026")


if __name__ == "__main__":
    unittest.main()


class PncpShowsTest(unittest.TestCase):
    def item(self, objeto, amparo=7, esfera="M", valor=10000.0, codigo="3100104", data="2025-10-01T07:00:00"):
        from observa_etl import pncp  # noqa: F401
        return {
            "objetoCompra": objeto, "amparoLegal": {"codigo": amparo}, "orgaoEntidade": {"esferaId": esfera, "razaoSocial": "PREFEITURA"},
            "valorTotalHomologado": valor, "unidadeOrgao": {"codigoIbge": codigo}, "dataPublicacaoPncp": data,
            "numeroControlePNCP": "x",
        }

    def test_filtro_de_show(self):
        from observa_etl import pncp
        self.assertTrue(pncp.eh_show(self.item("Contratação de show artístico do cantor EDUARDO COSTA")))
        self.assertTrue(pncp.eh_show(self.item("APRESENTAÇÃO ARTÍSTICA DA BANDA UH BLOCO")))
        self.assertTrue(pncp.eh_show(self.item("Show musical na festa", amparo=50)))
        self.assertFalse(pncp.eh_show(self.item("Show musical", esfera="F")))
        self.assertFalse(pncp.eh_show(self.item("Palestra com artista sobre gestão")))
        self.assertFalse(pncp.eh_show(self.item("Aquisição de livros", amparo=6)))
        self.assertFalse(pncp.eh_show(self.item("Contratação de artista plástico para confecção de busto")))
        self.assertFalse(pncp.eh_show(self.item("Patrocínio institucional ao Boat Show 2026", amparo=50)))

    def test_valor_fora_do_padrao_fica_fora_da_soma(self):
        from observa_etl import pncp
        contratos = pncp.revisar([
            {"data": "2025-10-14", "valor": 150_000_000.0, "objeto": "Show da atração FLAY"},
            {"data": "2025-10-15", "valor": 700_000.0, "objeto": "Show da banda Z"},
            {"data": "2025-10-16", "valor": 50_000.0, "objeto": "Escultura da santa, artista plástico"},
        ])
        self.assertEqual(len(contratos), 2)
        self.assertTrue(contratos[0]["suspeito"])
        self.assertEqual(pncp.totais_por_ano(contratos), {2025: {"valor": 700_000.0, "quantidade": 1}})

    def test_build_shows_uf_e_publicacao(self):
        from datetime import date
        from observa_etl import pncp

        def fetch(uf, inicio, fim):
            if inicio.month != 10:
                return []
            return [self.item("Show da banda X", codigo="1100015", valor=50000.0),
                    self.item("Show da dupla Y", codigo="1100015", valor=30000.0, data="2025-10-20T00:00:00"),
                    self.item("Aquisição de software", amparo=6, codigo="1100015")]

        with mock.patch.object(pncp, "fetch_inexigibilidades", fetch):
            parte = pncp.build_shows_uf("RO", [2025], ate=date(2025, 12, 31))
        self.assertEqual(len(parte["municipios"]["1100015"]), 2)
        self.assertEqual(pncp.totais_por_ano(parte["municipios"]["1100015"]), {2025: {"valor": 80000.0, "quantidade": 2}})

        base = PublicacaoTest().base()
        partes = [{"uf": "RO", "municipios": {"1100015": {"dca": {"2025": PublicacaoTest().dca(100e6, 90e6)}, "transparencia": None}}}]
        shows, _ = build.juntar_shows([parte], ["RO"], None)
        indice, detalhes, _, _ = build.build_publicacao(base, partes, shows=shows)
        linha = dict(zip(indice["colunas"]["municipio"], indice["municipios"][0]))
        self.assertEqual((linha["shows"], linha["showsQtd"]), (0.08, 2))
        self.assertEqual(detalhes["1100015"]["shows"]["totais"], [{"ano": 2025, "valor": 80000.0, "quantidade": 2}])
        self.assertIn("pncp", indice["metadata"]["fontes"])

    def test_anos_fechados_vem_do_cache(self):
        from datetime import date
        from observa_etl import pncp
        cache = {"anos": [2023, 2024], "municipios": {"1": [{"data": "2023-05-01", "valor": 1.0}]}}
        chamados = []
        with mock.patch.object(pncp, "fetch_inexigibilidades", lambda uf, i, f: chamados.append(i.year) or []):
            parte = pncp.build_shows_uf("RO", [2023, 2024, 2025], cache, ate=date(2025, 3, 1))
        self.assertEqual(sorted(set(chamados)), [2024, 2025])
        self.assertEqual(parte["municipios"]["1"][0]["valor"], 1.0)


class DatasusTest(unittest.TestCase):
    def test_ler_prn(self):
        from observa_etl import datasus
        resp = '<PRE>\n"Munic&iacute;pio";"&Oacute;bitos p/Resid&ecirc;nc"\n"110001 ALTA FLORESTA D\'OESTE";3\n"110002 ARIQUEMES";1.019\n"Total";30.014\n</PRE>'
        self.assertEqual(datasus.ler_prn(resp), {"110001": 3, "110002": 1019})

    def test_taxa_somando_anos_e_zero_obito(self):
        from observa_etl import datasus
        dados = {("obitos_infantis", 2023): {"110001": 2}, ("obitos_infantis", 2024): {},
                 ("nascidos_vivos", 2023): {"110001": 100}, ("nascidos_vivos", 2024): {"110001": 300},
                 ("obitos_infantis", 2025): {"110001": 9}, ("nascidos_vivos", 2025): {"110001": 100}}
        saude = datasus.build_saude([2023, 2024], [2025], lambda serie, ano: dados[(serie, ano)])
        r = datasus.resumo_municipio(saude, "1100015")
        self.assertEqual((r["taxa"], r["periodo"], r["nascidos"]), (5.0, "2023–2024", 400))
        self.assertEqual(r["serie"][-1], {"ano": 2025, "obitos": 9, "nascidos": 100, "taxa": 90.0, "preliminar": True})
        self.assertIsNone(datasus.resumo_municipio(saude, "9999999"))

    def test_resposta_sem_municipios_falha(self):
        from observa_etl import datasus
        with mock.patch.object(datasus, "_abrir", lambda url, corpo=None: "<html>erro</html>"), \
                mock.patch.object(datasus, "filtros", lambda form: []), \
                mock.patch.object(datasus, "corpo", lambda *a: b""):
            with self.assertRaises(RuntimeError):
                datasus.buscar("obitos_infantis", 2024)

    def test_preliminar_indisponivel_e_ignorado(self):
        from observa_etl import datasus
        def buscar(serie, ano):
            if ano == 2025:
                raise RuntimeError("sem dados")
            return {"110001": 1 if serie == "obitos_infantis" else 100}
        saude = datasus.build_saude([2024], [2025], buscar)
        self.assertEqual(saude["preliminares"], [])
        self.assertEqual(saude["municipios"]["110001"], {"2024": [1, 100]})
        with self.assertRaises(RuntimeError):
            datasus.build_saude([2025], [], buscar)

    def test_publicacao_com_saude(self):
        saude = {"anos": [2024], "preliminares": [], "municipios": {"110001": {"2024": [3, 250]}}}
        base = PublicacaoTest().base()
        partes = [{"uf": "RO", "municipios": {"1100015": {"dca": {"2025": PublicacaoTest().dca(100e6, 90e6)}, "transparencia": None}}}]
        indice, detalhes, _, _ = build.build_publicacao(base, partes, saude=saude)
        linha = dict(zip(indice["colunas"]["municipio"], indice["municipios"][0]))
        self.assertEqual((linha["mortInfantil"], linha["mortInfantilNascidos"]), (12.0, 250))
        self.assertNotIn("Mortalidade infantil", indice["metadata"]["camposSimulados"])
        nomes = [i["nome"] for i in detalhes["1100015"]["indicadores"]]
        self.assertIn("Mortalidade infantil (2024)", nomes)
class ContratosPncpTest(unittest.TestCase):
    def item(self, ni, nome, valor, codigo="1100015", esfera="M", tipo="PJ", cat="Obras", data="2025-03-10"):
        return {"orgaoEntidade": {"esferaId": esfera}, "unidadeOrgao": {"codigoIbge": codigo}, "valorGlobal": valor,
                "niFornecedor": ni, "nomeRazaoSocialFornecedor": nome, "tipoPessoa": tipo, "categoriaProcesso": {"nome": cat},
                "objetoContrato": "Objeto", "dataAssinatura": data, "numeroControlePncpCompra": "x"}

    def test_mes_soma_ano_e_resumo(self):
        from observa_etl import contratos
        paginas = {1: {"totalPaginas": 2, "data": [
            self.item("11222333000144", "CONSTRUTORA A", 900_000.0),
            self.item("12345678901", "FULANO", 10_000.0, tipo="PF", cat="Serviços"),
            self.item("99", "FEDERAL", 5.0, esfera="F"),
        ]}, 2: {"totalPaginas": 2, "data": [
            self.item("11222333000144", "CONSTRUTORA A", 100_000.0),
            self.item("55666777000188", "ERRO DE DIGITAÇÃO", 900_000_000.0),
        ]}}
        mes = contratos.build_mes(2025, 3, buscar=lambda p: paginas[p["pagina"]])
        ano = contratos.juntar_meses([mes])
        m = contratos.resumo_municipio(ano["1100015"], 2025, receita_anual=50_000_000.0)
        self.assertEqual((m["valor"], m["quantidade"]), (1_010_000.0, 3))
        self.assertEqual(m["fornecedores"][0], {"nome": "CONSTRUTORA A", "ni": "11222333000144", "tipo": "PJ", "valor": 1_000_000.0, "quantidade": 2})
        self.assertEqual(m["fornecedores"][1]["ni"], "***.456.789-**")
        self.assertTrue(m["maiores"][0]["suspeito"])
        self.assertNotIn("k", m["maiores"][0])
        self.assertEqual(m["concentracaoTop1"], 99.0)
        self.assertEqual([c["nome"] for c in m["categorias"]], ["Obras", "Serviços"])
        nac = contratos.fornecedores_nacionais(ano, {"1100015": 50_000_000.0})
        self.assertEqual([(f["nome"], f["municipios"]) for f in nac], [("CONSTRUTORA A", 1)])

    def test_suspeitos_alem_dos_20_maiores_saem_das_somas(self):
        from observa_etl import contratos
        itens = [self.item("55666777000188", "ERRO", 20_000_000.0) for _ in range(25)]
        itens.append(self.item("11222333000144", "CONSTRUTORA A", 1_000.0))
        mes = contratos.build_mes(2025, 3, buscar=lambda p: {"totalPaginas": 1, "data": itens})
        m = contratos.resumo_municipio(contratos.juntar_meses([mes])["1100015"], 2025, receita_anual=15_000_000.0)
        self.assertEqual((m["valor"], m["quantidade"]), (1_000.0, 1))
        self.assertEqual([f["nome"] for f in m["fornecedores"]], ["CONSTRUTORA A"])

    def test_linhas_do_banco(self):
        import tempfile
        from observa_etl import banco, contratos
        itens = [self.item("12345678901", "FULANO", 10_000.0, tipo="PF"), self.item("99", "FEDERAL", 5.0, esfera="F")]
        for i, item in enumerate(itens):
            item["numeroControlePNCP"] = f"c-{i}"
        linhas: list = []
        contratos.build_mes(2025, 3, buscar=lambda p: {"totalPaginas": 1, "data": itens}, linhas=linhas)
        self.assertEqual(len(linhas), 1)
        self.assertEqual(dict(zip(banco.COLUNAS, linhas[0]))["fornecedor_ni"], "***.456.789-**")
        with tempfile.TemporaryDirectory() as d:
            caminho = Path(d) / "l.jsonl.gz"
            banco.gravar_linhas(caminho, linhas)
            self.assertEqual(list(banco.ler_linhas(caminho)), linhas)

    def test_publicacao_com_contratos(self):
        from observa_etl import contratos
        mes = contratos.build_mes(2025, 1, buscar=lambda p: {"totalPaginas": 1, "data": [self.item("11222333000144", "CONSTRUTORA A", 2_000_000.0)]})
        base = PublicacaoTest().base()
        partes = [{"uf": "RO", "municipios": {"1100015": {"dca": {"2025": PublicacaoTest().dca(100e6, 90e6)}, "transparencia": None}}}]
        dados = {"ano": 2025, "meses": [1], "municipios": contratos.juntar_meses([mes])}
        indice, detalhes, _, _ = build.build_publicacao(base, partes, contratos=dados)
        linha = dict(zip(indice["colunas"]["municipio"], indice["municipios"][0]))
        self.assertEqual((linha["contratosValor"], linha["contratosTop1"]), (2.0, 100.0))
        self.assertEqual(detalhes["1100015"]["contratosPncp"]["fornecedores"][0]["nome"], "CONSTRUTORA A")
        self.assertEqual(indice["metadata"]["contratosAno"], 2025)
        self.assertNotIn("Contratos", indice["metadata"]["camposSimulados"])
        nacional = build.build_contratos_nacional(dados, base, partes)
        self.assertEqual(nacional["fornecedores"][0]["principais"][0][0], "1100015")


class HttpRetryTest(unittest.TestCase):
    def test_resposta_cortada_tenta_de_novo(self):
        import http.client
        from observa_etl import http as cliente

        class Resp:
            def __init__(self, corpo):
                self.corpo = corpo
            def __enter__(self):
                return self
            def __exit__(self, *a):
                return False
            def read(self):
                if self.corpo is None:
                    raise http.client.IncompleteRead(b"x")
                return self.corpo

        respostas = iter([Resp(None), Resp(b"ok")])
        with mock.patch.object(cliente.urllib.request, "urlopen", lambda *a, **k: next(respostas)), \
                mock.patch.object(cliente.time, "sleep", lambda s: None):
            self.assertEqual(cliente.fetch_bytes("https://exemplo", use_cache=False), b"ok")


class SuspeitoTest(unittest.TestCase):
    def test_regra(self):
        from observa_etl.contratos import e_suspeito
        self.assertTrue(e_suspeito(1.5e9, "Locação do imóvel comercial", 6.2e9))  # 24% da receita
        self.assertFalse(e_suspeito(1.8e9, "Concessão administrativa para iluminação", 3.4e9))
        # Show de artista acima de R$ 5 mi é erro de digitação mesmo abaixo de 20% da receita.
        self.assertTrue(e_suspeito(50e6, "Contratação do show artístico do cantor Marcinho no Carnaval", 267e6))
        # Estrutura e fogos de evento podem custar isso: ficam na soma.
        self.assertFalse(e_suspeito(7e6, "Serviços de show pirotécnico coreografado", 3e9))
        self.assertFalse(e_suspeito(1.2e6, "Contratação do show artístico da banda X", 267e6))
        self.assertTrue(e_suspeito(4e9, "Concessão", 3.4e9))  # maior que a receita
        self.assertFalse(e_suspeito(1e6, "Merenda", 50e6))
        self.assertFalse(e_suspeito(1e9, "Obra", None))

    def test_podar_guarda_show_acima_do_teto(self):
        from observa_etl.contratos import TOP_CONTRATOS_MES, podar
        obras = [{"valor": 7e6, "objeto": "Pavimentação"} for _ in range(TOP_CONTRATOS_MES)]
        show = {"valor": 6e6, "objeto": "Show artístico do cantor X"}
        self.assertIn(show, podar(obras + [show]))
