import unittest

from observa_etl import cotas

CAB = "txNomeParlamentar;cpf;ideCadastro;sgUF;sgPartido;txtDescricao;txtFornecedor;txtCNPJCPF;txtNumero;datEmissao;vlrLiquido;numMes;numAno;ideDocumento;urlDocumento;nuDeputadoId"


def csv_camara(*linhas):
    return "\n".join([CAB, *linhas]) + "\n"


class CotasTest(unittest.TestCase):
    def test_ler_camara_e_lideranca(self):
        texto = csv_camara(
            'Fulano;123;204379;AP;MDB;COMBUSTÍVEIS E LUBRIFICANTES.;POSTO X;12.345.678/0001-90;55;2025-02-07T00:00:00;150.5;2;2025;9;https://x/9;1',
            'LIDERANÇA DO GOVERNO;;;NA;;MANUTENÇÃO;CAFÉ;085.324.290/0013-1;1;2025-02-07T00:00:00;1467;2;2025;8;;2812',
        )
        n = list(cotas.ler_camara(texto))
        self.assertEqual(n[0]["id"], "204379")
        self.assertEqual(n[0]["valor"], 150.5)
        self.assertEqual(n[0]["tipo"], "Combustíveis e lubrificantes")
        self.assertEqual(n[0]["data"], "2025-02-07")
        self.assertFalse(n[0]["lideranca"])
        self.assertTrue(n[1]["lideranca"])
        self.assertEqual(n[1]["doc_fornecedor"], "08532429000131")

    def test_data_absurda(self):
        self.assertIsNone(cotas.data_valida("0202-02-24"))
        self.assertEqual(cotas.data_valida("2025-11-12"), "2025-11-12")

    def test_senadores_e_senado(self):
        lista = {"X": {"Parlamentares": {"Parlamentar": [{"IdentificacaoParlamentar": {
            "CodigoParlamentar": "6335", "NomeParlamentar": "Damares Alves", "SiglaPartidoParlamentar": "REPUBLICANOS", "UfParlamentar": "DF"}}]}}}
        sen = cotas.senadores_por_codigo([lista])
        n = list(cotas.ler_senado([{"id": 1, "ano": 2025, "mes": 11, "codSenador": 6335, "nomeSenador": "DAMARES ALVES",
                                    "tipoDespesa": "Locomoção", "cpfCnpj": "53.600.984/0001-08", "fornecedor": "POSTO",
                                    "documento": "932765", "data": "2025-11-12", "valorReembolsado": 294.8}], sen))
        self.assertEqual(n[0]["uf"], "DF")
        self.assertEqual(n[0]["partido"], "REPUBLICANOS")
        self.assertEqual(n[0]["nome"], "Damares Alves")

    def nota(self, chave, numero="123", valor=100.0, tipo="Combustíveis", doc="12345678000190"):
        return {"casa": "camara", "id": "1", "ano": 2025, "mes": 1, "data": "2025-01-10", "tipo": tipo,
                "fornecedor": "F", "doc_fornecedor": doc, "numero": numero, "valor": valor, "chave": chave,
                "url": None, "lideranca": False}

    def test_repetidas(self):
        grupos = cotas.notas_repetidas([self.nota("a", "000123"), self.nota("b", "123"), self.nota("c", "124")])
        self.assertEqual(len(grupos), 1)
        self.assertEqual({n["chave"] for n in grupos[0]}, {"a", "b"})
        # passagem e nota sem número não contam
        self.assertEqual(cotas.notas_repetidas([self.nota("a", tipo="Passagem aérea - SIGEPA"), self.nota("b", tipo="Passagem aérea - SIGEPA")]), [])
        self.assertEqual(cotas.notas_repetidas([self.nota("a", "S/N"), self.nota("b", "S/N")]), [])

    def test_situacao_na_data(self):
        self.assertIn("aberto", cotas.situacao_na_data({"abertura": "2025-03-01", "situacao": "02"}, "2025-01-10"))
        self.assertIn("baixada", cotas.situacao_na_data({"abertura": "2010-01-01", "situacao": "08", "dataSituacao": "2024-12-31"}, "2025-01-10"))
        self.assertIsNone(cotas.situacao_na_data({"abertura": "2010-01-01", "situacao": "08", "dataSituacao": "2025-06-01"}, "2025-01-10"))
        self.assertIsNone(cotas.situacao_na_data({"abertura": "2010-01-01", "situacao": "02"}, "2025-01-10"))

    def test_fora_da_curva(self):
        totais = {("camara", str(i), 2025, "Divulgação"): 10_000.0 for i in range(6)}
        totais[("camara", "9", 2025, "Divulgação")] = 50_000.0
        uf = {("camara", str(i)): "SP" for i in list(range(6)) + [9]}
        out = cotas.fora_da_curva(totais, uf)
        self.assertEqual(list(out), [("camara", "9", 2025)])
        self.assertEqual(out[("camara", "9", 2025)][0]["vezes"], 5.0)
        # UF diferente não é par
        uf[("camara", "9")] = "RR"
        self.assertEqual(cotas.fora_da_curva(totais, uf), {})


if __name__ == "__main__":
    unittest.main()
