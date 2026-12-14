import json
import tempfile
import unittest
from pathlib import Path

from observa_etl import politica


def cand(sq, cargo, nome, sit="ELEITO", ue="01007", partido="AAA", turno="1", tipo="ELEIÇÃO ORDINÁRIA",
         data="06/10/2024", genero="FEMININO", nasc="01/01/1980"):
    return {
        "SQ_CANDIDATO": sq, "DS_CARGO": cargo, "NM_CANDIDATO": nome, "NM_URNA_CANDIDATO": nome.split()[0],
        "DS_SIT_TOT_TURNO": sit, "SG_UE": ue, "SG_PARTIDO": partido, "NR_TURNO": turno,
        "NM_TIPO_ELEICAO": tipo, "DT_ELEICAO": data, "DS_GENERO": genero, "DT_NASCIMENTO": nasc,
        "DS_GRAU_INSTRUCAO": "SUPERIOR COMPLETO", "DS_OCUPACAO": "#NULO", "DS_COR_RACA": "PARDA",
    }


MAPA = {"01007": "1200138"}


class EleitosTest(unittest.TestCase):
    def test_so_eleitos_com_ultimo_turno_e_suplementar(self):
        linhas = [
            cand("1", "PREFEITO", "ANA LIMA", sit="2º TURNO"),
            cand("1", "PREFEITO", "ANA LIMA", turno="2", data="27/10/2024"),
            cand("2", "VEREADOR", "BRUNO DIAS", sit="ELEITO POR QP", genero="MASCULINO"),
            cand("3", "VEREADOR", "CARLA REIS", sit="SUPLENTE"),
            cand("4", "VEREADOR", "DORA MELO", sit="ELEITO POR MÉDIA"),
            cand("5", "PREFEITO", "EDU NUNES", tipo="ELEIÇÃO SUPLEMENTAR", data="05/10/2025", genero="MASCULINO"),
            cand("6", "VEREADOR", "SEM MUNICIPIO", ue="99999"),
        ]
        out = politica.eleitos_da_eleicao(linhas, MAPA)
        pessoas = {p["sq"]: p for p in out["1200138"]}
        self.assertEqual(set(pessoas), {"1", "2", "4", "5"})
        self.assertEqual(pessoas["1"]["turno"], 2)
        self.assertEqual(pessoas["1"]["eleicao"], "2024-10-27")
        self.assertEqual(pessoas["1"]["idade"], 44)
        self.assertEqual(pessoas["4"]["situacao"], "média")
        self.assertTrue(pessoas["5"]["suplementar"])
        self.assertIsNone(pessoas["1"]["ocupacao"])
        self.assertEqual(pessoas["1"]["instrucao"], "Superior completo")

    def test_votos_somam_zonas(self):
        linhas = [
            {"SQ_CANDIDATO": "1", "NR_TURNO": "1", "QT_VOTOS_NOMINAIS_VALIDOS": "10"},
            {"SQ_CANDIDATO": "1", "NR_TURNO": "1", "QT_VOTOS_NOMINAIS_VALIDOS": "5"},
            {"SQ_CANDIDATO": "1", "NR_TURNO": "2", "QT_VOTOS_NOMINAIS_VALIDOS": "30"},
        ]
        self.assertEqual(politica.somar_votos(linhas), {"1": {1: 15, 2: 30}})

    def test_bens_com_virgula(self):
        linhas = [{"SQ_CANDIDATO": "1", "VR_BEM_CANDIDATO": "6939,80"}, {"SQ_CANDIDATO": "1", "VR_BEM_CANDIDATO": "100"}]
        self.assertAlmostEqual(politica.somar_bens(linhas)["1"], 7039.8)


def pessoa(nome, cargo="vereador", partido="AAA", eleicao="2024-10-06", genero="Feminino", votos=None, suplementar=False):
    p = {"sq": nome, "cargo": cargo, "nome": nome, "nomeUrna": nome, "partido": partido, "eleicao": eleicao,
         "suplementar": suplementar, "genero": genero, "idade": 40, "situacao": "eleito", "turno": 1}
    if votos is not None:
        p["votos"] = votos
    return p


class QuemGovernaTest(unittest.TestCase):
    def test_atual_historico_e_renovacao(self):
        eleicoes = {
            2020: {"1": [
                pessoa("ANA", "prefeito", eleicao="2020-11-15"),
                pessoa("X", eleicao="2020-11-15"), pessoa("Y", eleicao="2020-11-15"),
            ]},
            2024: {"1": [
                pessoa("ANA", "prefeito"), pessoa("VICE", "vice"),
                pessoa("BETO", "prefeito", partido="BBB", eleicao="2025-10-05", suplementar=True, genero="Masculino"),
                pessoa("X", votos=50), pessoa("Z", votos=90, genero="Masculino"),
            ]},
        }
        g = politica.quem_governa("1", eleicoes)
        self.assertEqual(g["prefeito"]["nomeUrna"], "BETO")
        self.assertTrue(g["prefeito"]["suplementar"])
        self.assertFalse(g["prefeito"]["reeleito"])
        self.assertNotIn("vice", g)  # o vice da ordinária não é o vice da suplementar
        self.assertEqual([p["mandato"] for p in g["prefeitos"]], ["2025–2028", "2025–2028", "2021–2024"])
        self.assertEqual(g["camara"]["vagas"], 2)
        self.assertEqual(g["camara"]["renovacaoPct"], 50.0)
        self.assertEqual([v["nomeUrna"] for v in g["camara"]["vereadores"]], ["Z", "X"])
        self.assertTrue(g["camara"]["vereadores"][1]["reeleito"])
        self.assertEqual(g["camara"]["mulheres"], 1)
        self.assertEqual(g["legislaturas"][-1]["renovacaoPct"], 50.0)
        self.assertIsNone(g["legislaturas"][0]["renovacaoPct"])


def geral(sq, nome, nasc, cargo="GOVERNADOR", sit="NÃO ELEITO", uf="AM", turno="1"):
    return {"SQ_CANDIDATO": sq, "NM_CANDIDATO": nome, "NM_URNA_CANDIDATO": nome.split()[0], "DT_NASCIMENTO": nasc,
            "DS_CARGO": cargo, "DS_SIT_TOT_TURNO": sit, "SG_UF": uf, "NR_TURNO": turno}


class RenunciaParaEleicaoTest(unittest.TestCase):
    def eleitos(self):
        return {"1302603": [
            {**pessoa("DAVID ANTONIO ABISAI PEREIRA DE ALMEIDA", "prefeito", genero="Masculino"),
             "uf": "AM", "nascimento": "1969-02-08", "nomeUrna": "DAVID ALMEIDA"},
            {**pessoa("RENATO FROTA MAGALHAES", "vice", genero="Masculino"), "uf": "AM", "nascimento": "1988-01-01",
             "nomeUrna": "RENATO JUNIOR"},
        ]}

    def test_candidaturas_ficam_com_ultimo_turno_e_sem_as_que_nao_foram_a_urna(self):
        linhas = [
            geral("9", "OMAR JOSE ABDELAZIZ", "13/08/1958", sit="2º TURNO"),
            geral("9", "OMAR JOSE ABDELAZIZ", "13/08/1958", sit="ELEITO", turno="2"),
            geral("8", "FULANO DE TAL", "01/01/1970", cargo="DEPUTADO ESTADUAL", sit="#NULO"),
            geral("7", "CICLANO", "01/01/1970", cargo="DEPUTADO ESTADUAL", sit="ELEITO POR QP"),
        ]
        out = {c["sq"]: c for c in politica.candidaturas_gerais(linhas)}
        self.assertEqual(set(out), {"9", "7"})
        self.assertEqual(out["9"]["resultado"], "eleito")
        self.assertEqual(out["7"]["resultado"], "eleito")

    def test_prefeito_candidato_sai_e_vice_assume(self):
        eleitos = self.eleitos()
        candidatos = politica.candidaturas_gerais([geral("1", "DAVID ANTÔNIO ABISAI PEREIRA DE ALMEIDA", "08/02/1969")])
        self.assertEqual(politica.marcar_candidaturas(eleitos, candidatos, 2026), 1)
        g = politica.quem_governa("1302603", {2024: eleitos})
        ex = g["exercicio"]
        self.assertEqual(ex["motivo"], "renuncia-eleicao")
        self.assertEqual(ex["data"], "2026-04-04")
        self.assertTrue(ex["dataPrazo"])
        self.assertEqual(ex["saiu"]["nomeUrna"], "DAVID ALMEIDA")
        self.assertEqual(ex["candidatura"], {"ano": 2026, "cargo": "governador", "uf": "AM", "resultado": "não eleito"})
        self.assertEqual(ex["emExercicio"]["nomeUrna"], "RENATO JUNIOR")
        self.assertEqual(ex["emExercicio"]["papel"], "vice")
        self.assertEqual(g["prefeito"]["nomeUrna"], "DAVID ALMEIDA")  # o eleito continua registrado

    def test_homonimo_com_outra_data_de_nascimento_nao_casa(self):
        eleitos = self.eleitos()
        candidatos = politica.candidaturas_gerais([geral("1", "DAVID ANTONIO ABISAI PEREIRA DE ALMEIDA", "09/02/1969")])
        self.assertEqual(politica.marcar_candidaturas(eleitos, candidatos, 2026), 0)
        self.assertNotIn("exercicio", politica.quem_governa("1302603", {2024: eleitos}))

    def test_grafia_diferente_casa_so_com_nomes_contidos(self):
        eleitos = {"1": [{**pessoa("JURANDIR DE OLIVEIRA ARAUJO", "prefeito"), "uf": "RO", "nascimento": "1970-01-01"}],
                   "2": [{**pessoa("LUCAS DA SILVA MENDES", "prefeito"), "uf": "MG", "nascimento": "1970-01-01"}]}
        candidatos = politica.candidaturas_gerais([
            geral("1", "JURANDIR OLIVEIRA ARAUJO", "01/01/1970", uf="RO", cargo="DEPUTADO ESTADUAL"),
            geral("2", "MARCELO CACIANO DA SILVA", "01/01/1970", uf="MG", cargo="DEPUTADO ESTADUAL"),
        ])
        self.assertEqual(politica.marcar_candidaturas(eleitos, candidatos, 2026), 1)
        self.assertIn("candidatura", eleitos["1"][0])
        self.assertNotIn("candidatura", eleitos["2"][0])

    def test_vice_tambem_candidato_fica_sem_nome_em_exercicio(self):
        eleitos = self.eleitos()
        candidatos = politica.candidaturas_gerais([
            geral("1", "DAVID ANTONIO ABISAI PEREIRA DE ALMEIDA", "08/02/1969"),
            geral("2", "RENATO FROTA MAGALHAES", "01/01/1988", cargo="DEPUTADO FEDERAL", sit="SUPLENTE"),
        ])
        politica.marcar_candidaturas(eleitos, candidatos, 2026)
        ex = politica.quem_governa("1302603", {2024: eleitos})["exercicio"]
        self.assertNotIn("emExercicio", ex)
        self.assertEqual(ex["viceSaiu"]["nomeUrna"], "RENATO JUNIOR")


class FonteDeCandidaturasFalhaTest(unittest.TestCase):
    def test_mantem_renuncia_publicada_se_o_prefeito_e_o_mesmo(self):
        novo = {"prefeito": {"nome": "ANA"}}
        anterior = {"prefeito": {"nome": "ANA"}, "exercicio": {"origem": "tse", "motivo": "renuncia-eleicao"}}
        self.assertEqual(politica.manter_renuncia_anterior(novo, anterior)["exercicio"]["origem"], "tse")
        self.assertNotIn("exercicio", politica.manter_renuncia_anterior({"prefeito": {"nome": "BETO"}}, anterior))
        curada = {**anterior, "exercicio": {"origem": "curada"}}
        self.assertNotIn("exercicio", politica.manter_renuncia_anterior(novo, curada))


class TrocasCuradasTest(unittest.TestCase):
    def governo(self):
        return politica.quem_governa("3106200", {2024: {"3106200": [
            pessoa("FUAD NOMAN", "prefeito", partido="PSD", genero="Masculino"),
            pessoa("ALVARO DAMIAO", "vice", partido="UNIÃO", genero="Masculino"),
        ]}})

    def troca(self, **extra):
        base = {"codigo_ibge": "3106200", "data": "2025-03-26", "motivo": "morte", "assumiu_papel": "vice",
                "definitivo": "sim", "fonte_titulo": "PBH", "fonte_url": "https://prefeitura.pbh.gov.br/x"}
        return {**base, **extra}

    def test_morte_vice_assume_e_reaplicar_nao_muda(self):
        g = politica.aplicar_troca(self.governo(), self.troca())
        self.assertEqual(g["exercicio"]["emExercicio"]["nomeUrna"], "ALVARO DAMIAO")
        self.assertEqual(g["exercicio"]["saiu"]["nomeUrna"], "FUAD NOMAN")
        self.assertEqual(politica.aplicar_troca(g, self.troca()), g)

    def test_curada_vale_sobre_o_tse_mesmo_mais_antiga(self):
        g = {**self.governo(), "exercicio": {"origem": "tse", "data": "2026-04-04", "emExercicio": {"nomeUrna": "X"},
                                               "candidatura": {"ano": 2026, "cargo": "governador"}}}
        troca = self.troca(motivo="renuncia", assumiu_papel="presidente-camara", assumiu_nome="PEDRO", definitivo="nao")
        ex = politica.aplicar_troca(g, troca)["exercicio"]
        self.assertEqual(ex["emExercicio"], {"nomeUrna": "PEDRO", "papel": "presidente-camara"})
        self.assertEqual(ex["saiu"]["nomeUrna"], "FUAD NOMAN")
        self.assertFalse(ex["definitivo"])
        self.assertEqual(ex["candidatura"]["cargo"], "governador")

    def test_curada_mais_antiga_nao_sobrepoe_curada_mais_nova(self):
        g = politica.aplicar_troca(self.governo(), self.troca(data="2026-01-01", assumiu_papel="outro", assumiu_nome="Y"))
        self.assertEqual(politica.aplicar_troca(g, self.troca())["exercicio"]["emExercicio"]["nomeUrna"], "Y")

    def test_csv_exige_fonte(self):
        with tempfile.TemporaryDirectory() as tmp:
            caminho = Path(tmp) / "t.csv"
            caminho.write_text("# comentário\ncodigo_ibge,data,fonte_url\n1,2025-01-01,\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                politica.ler_trocas(caminho)

    def test_csv_do_repositorio_e_valido(self):
        trocas = politica.ler_trocas()
        self.assertIn("3106200", trocas)


class RgfLegislativoTest(unittest.TestCase):
    def item(self, inst, coluna, valor, cod="DespesaComPessoalTotal"):
        return {"anexo": "RGF-Anexo 01", "cod_conta": cod, "instituicao": inst, "coluna": coluna, "valor": valor}

    def test_prefere_a_camara_e_ignora_limite_informado(self):
        itens = [
            self.item("Tribunal de Contas do Município", "Valor", 10.0),
            self.item("Câmara Municipal de São Paulo", "Valor", 20.0),
            self.item("Câmara Municipal de São Paulo", "% sobre a RCL Ajustada", 0.8),
            self.item("Câmara Municipal de São Paulo", "% sobre a RCL Ajustada", 54, cod="LimiteMaximoDespesaComPessoalTotal"),
        ]
        out = politica.resumo_rgf_legislativo(itens)
        self.assertEqual(out, {"pessoal": 20.0, "pessoalPct": 0.8, "limitePct": 6.0})

    def test_vazio(self):
        self.assertIsNone(politica.resumo_rgf_legislativo([]))


class CorrigirPctTest(unittest.TestCase):
    def rgf(self, pct):
        return {"ano": 2025, "pessoal": 9.0, "pessoalPct": pct, "limitePct": 6.0}

    def test_usa_rcl_do_executivo_quando_plausivel(self):
        out = politica.corrigir_pct_pessoal(self.rgf(68.96), {"ano": 2025, "rcl": 300.0}, 320.0)
        self.assertEqual(out["pessoalPct"], 3.0)

    def test_rcl_do_executivo_pela_metade_cai_para_a_informada(self):
        out = politica.corrigir_pct_pessoal(self.rgf(3.0), {"ano": 2025, "rcl": 50.0}, 320.0)
        self.assertEqual(out["pessoalPct"], 3.0)

    def test_sem_rcl_plausivel_fica_sem_percentual(self):
        out = politica.corrigir_pct_pessoal(self.rgf(25901.0), {"ano": 2024, "rcl": 300.0}, 320.0)
        self.assertIsNone(out["pessoalPct"])
        self.assertEqual(out["pessoal"], 9.0)


    def test_folha_maior_que_a_camara_e_erro(self):
        out = politica.corrigir_pct_pessoal(self.rgf(3.0), {"ano": 2025, "rcl": 300.0}, 320.0, custo_camara=4.0)
        self.assertIsNone(out["pessoalPct"])


class VagasTest(unittest.TestCase):
    def test_cadeiras_da_legislatura_de_cada_ano(self):
        governo = {"legislaturas": [{"eleicao": 2020, "vagas": 9}, {"eleicao": 2024, "vagas": 11}]}
        vagas = politica.vagas_por_exercicio(governo)
        self.assertEqual((vagas[2024], vagas[2025]), (9, 11))
        detalhe = {"dca": {"2024": {"despesas": {"legislativa": 900}}, "2025": {"despesas": {"legislativa": 1100}}}}
        serie = politica.custo_camara(detalhe, 100, vagas)
        self.assertEqual([s["porVereador"] for s in serie], [100.0, 100.0])


class PublicarTest(unittest.TestCase):
    def test_custo_e_pares(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp)
            (data / "municipios").mkdir()
            colunas = ["codigoIbge", "nome", "uf", "populacao"]
            indice = {"colunas": {"municipio": colunas}, "metadata": {}, "municipios": [
                ["1", "A", "AC", 4000], ["2", "B", "AC", 4500], ["3", "C", "AC", 4800],
            ]}
            (data / "indice.json").write_text(json.dumps(indice))
            for codigo, custo in (("1", 400_000), ("2", 900_000), ("3", 1_200_000)):
                detalhe = {"dca": {"2025": {"despesas": {"legislativa": custo, "total": 10_000_000},
                                            "receitas": {"receitaPropria": 1_000_000, "total": 10_000_000}}}}
                (data / "municipios" / f"{codigo}.json").write_text(json.dumps(detalhe))
            tse = {"eleicoes": {"2024": {"2": [pessoa("X"), pessoa("Y")]}}}
            # A cidade 3 só tem balanço de 2024: fica fora do total nacional de 2025.
            (data / "municipios" / "3.json").write_text(json.dumps({"dca": {"2024": {
                "despesas": {"legislativa": 1_200_000, "total": 10_000_000},
                "receitas": {"receitaPropria": 1_000_000, "total": 10_000_000}}}}))
            camaras = [{"rgf": {"3": {"ano": 2025, "pessoal": 700_000, "pessoalPct": 7.0, "limitePct": 6.0}}}]
            resumo, arquivos = politica.build_politica(data, tse, camaras)

        b = arquivos["2"]["camara"]
        self.assertEqual(b["serie"][0]["porHabitante"], 200.0)
        self.assertEqual(b["serie"][0]["porVereador"], 450_000.0)
        self.assertEqual(b["serie"][0]["pctReceitaPropria"], 90.0)
        self.assertEqual(b["pares"]["porHabitante"]["mediana"], 200.0)
        self.assertEqual(b["pares"]["porHabitante"]["posicao"], 33.3)
        self.assertIsNone(arquivos["1"]["governo"])
        self.assertEqual(resumo["brasil"]["camarasCustamMaisQueReceitaPropria"], 1)
        self.assertEqual(resumo["brasil"]["camarasPessoalAcimaLimite"], 0)
        self.assertEqual(resumo["brasil"]["custoCamarasExercicio"], 2025)
        self.assertEqual(resumo["brasil"]["custoCamaras"], 1_300_000)
        self.assertEqual(resumo["brasil"]["camarasNoCustoTotal"], 2)
        self.assertEqual(resumo["ranking"][0]["codigoIbge"], "3")
        self.assertEqual(resumo["faixas"][0]["porHabitante"]["n"], 3)


if __name__ == "__main__":
    unittest.main()
