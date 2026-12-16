import unittest

from observa_etl import inep, malhas, resultados, vacinas

LINHAS = [
    ["Ideb 2025 - Resultados por município"],
    [],
    ["SG_UF", "CO_MUNICIPIO", "NO_MUNICIPIO", "REDE", "VL_OBSERVADO_2023", "VL_OBSERVADO_2025"],
    ["RO", "1100015", "Alta Floresta D'Oeste", "Municipal", "5.2", "5,6"],
    ["RO", "1100015", "Alta Floresta D'Oeste", "Pública", "5.0", "ND"],
    ["RO", "1100015", "Alta Floresta D'Oeste", "Estadual", "-", "-"],
    ["RO", "1100023", "Ariquemes", "Municipal", "-", "ND*"],
    ["Fonte: INEP"],
]
IDEB = {"ano": 2025, "anos": [2023, 2025], "municipios": {"1100015": {"iniciais": inep.ler_linhas(LINHAS)["1100015"]}}}
VACINAS = {
    "anos": [2021, 2022],
    "vacinas": [{"chave": "bcg", "nome": "BCG", "meta": 90}, {"chave": "penta", "nome": "Pentavalente", "meta": 95}],
    "municipios": {"110001": {"2021": {"bcg": 80.0, "penta": 96.0}, "2022": {"bcg": 91.0, "penta": 94.5}}},
}


class IdebTest(unittest.TestCase):
    def test_le_redes_e_ignora_sem_nota(self):
        dados = inep.ler_linhas(LINHAS)
        self.assertEqual(dados["1100015"]["municipal"], {"2023": 5.2, "2025": 5.6})
        self.assertEqual(dados["1100015"]["publica"], {"2023": 5.0})
        self.assertNotIn("estadual", dados["1100015"])
        self.assertNotIn("1100023", dados)

    def test_resumo_usa_a_ultima_edicao(self):
        r = inep.resumo_municipio(IDEB, "1100015")
        self.assertEqual(r["iniciais"]["municipal"], 5.6)
        self.assertIsNone(r["iniciais"]["publica"])  # sem nota em 2025: não repete a de 2023
        self.assertIsNone(r["finais"])
        self.assertIsNone(inep.resumo_municipio(IDEB, "9999999"))

    def test_sem_cabecalho_falha(self):
        with self.assertRaises(ValueError):
            inep.ler_linhas([["a", "b"]])


class VacinasTest(unittest.TestCase):
    def test_tabela_do_tabnet(self):
        html = """data.addRows([
           [" Total" ,{v: 77.24 ,f: '77,24'} ]
         , ["110001 ALTA FLORESTA D\\'OESTE" ,{v: 101.201201201 ,f: '101,20'} ]
         , ["110002 ARIQUEMES" ,{v: 85.7332448573 ,f: '85,73'} ]"""
        self.assertEqual(vacinas.ler_tabela(html), {"110001": 101.2, "110002": 85.73})

    def test_resumo_conta_vacinas_na_meta_do_ultimo_ano(self):
        r = vacinas.resumo_municipio(VACINAS, "1100015")
        self.assertEqual((r["ano"], r["naMeta"], r["total"]), (2022, 1, 2))
        self.assertEqual(r["vacinas"][1]["serie"], [{"ano": 2021, "cobertura": 96.0}, {"ano": 2022, "cobertura": 94.5}])


class AplicarTest(unittest.TestCase):
    def indice(self):
        return {
            "colunas": {"municipio": ["codigoIbge", "nome", "uf"], "receitas": ["FPM"], "despesas": ["Saúde"]},
            "municipios": [["1100015", "Alta Floresta D'Oeste", "RO", 10.0, 20.0], ["1100023", "Ariquemes", "RO", 1.0, 2.0]],
            "metadata": {"camposSimulados": ["IDEB", "Cobertura vacinal", "Eficiência"]},
            "fontesDados": [],
        }

    def test_colunas_antes_de_receitas_e_idempotente(self):
        idx = self.indice()
        resultados.aplicar_indice(idx, IDEB, VACINAS)
        resultados.aplicar_indice(idx, IDEB, VACINAS)
        self.assertEqual(idx["colunas"]["municipio"][3:], resultados.COLUNAS)
        self.assertEqual(idx["municipios"][0], ["1100015", "Alta Floresta D'Oeste", "RO", 5.6, None, 1, 2, 10.0, 20.0])
        self.assertEqual(idx["municipios"][1][3:7], [None, None, None, None])
        self.assertEqual(idx["metadata"]["camposSimulados"], ["Eficiência"])
        self.assertEqual(idx["metadata"]["idebAno"], 2025)
        self.assertEqual(idx["metadata"]["vacinasAno"], 2022)
        self.assertEqual(len(idx["fontesDados"]), 2)

    def test_detalhe(self):
        det = {"codigoIbge": "1100015", "saude": {"mortalidadeInfantil": {}}}
        resultados.aplicar_detalhe(det, IDEB, VACINAS)
        self.assertEqual(det["educacao"]["ideb"]["ano"], 2025)
        self.assertEqual(det["saude"]["vacinas"]["naMeta"], 1)
        outro = {"codigoIbge": "1100023"}
        resultados.aplicar_detalhe(outro, IDEB, VACINAS)
        self.assertEqual(outro, {"codigoIbge": "1100023"})


class MalhasTest(unittest.TestCase):
    def test_caminho_relativo_e_caixa(self):
        topo = {
            "transform": {"scale": [0.01, 0.01], "translate": [-74, -34]},
            "arcs": [[[0, 0], [100, 0], [0, 100], [-100, 0], [0, -100]]],
        }
        arcos = malhas._arcos(topo)
        proj = malhas.Projecao(-74, -33, -73, -34)
        d, caixa = malhas.caminho(malhas.poligonos({"type": "Polygon", "arcs": [[0]]}, arcos), proj)
        self.assertTrue(d.startswith("M0 1000l1000 0 0 -1000 -1000 0z") or d.startswith("M0 "), d)
        self.assertEqual(caixa[2], 1000.0)
        self.assertTrue(d.endswith("z"))


if __name__ == "__main__":
    unittest.main()
