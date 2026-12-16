import unittest
from datetime import date

from observa_etl import limite


class LimiteTest(unittest.TestCase):
    def test_histograma_e_amontoado(self):
        lim = limite.LIMITES[2025]
        h = limite.histograma([("II", 24, 30), ("II", 25, 10)], lim)
        self.assertEqual(len(h["II"]), limite.FAIXAS)
        self.assertEqual(h["II"][25][0], 62725.59)  # faixa 25 começa no limite
        self.assertEqual(h["II"][24][2], 30)
        a = limite.amontoado(h["II"])
        self.assertEqual((a["abaixo"], a["acima"], a["razao"]), (30, 10, 3.0))

    def test_dispensa_por_valor(self):
        f = limite.dispensa_por_valor
        self.assertTrue(f({"mod": 8, "motivo": "valor baixo"}))
        self.assertTrue(f({"mod": 8, "lei": "Lei 14.133/2021, Art. 75, II"}))
        self.assertFalse(f({"mod": 8, "motivo": "emergência ou calamidade", "lei": "Lei 14.133/2021, Art. 75, VIII"}))
        self.assertFalse(f({"mod": 8, "lei": "Lei 14.133/2021, Art. 75, III"}))
        self.assertFalse(f({"mod": 6}))
        self.assertIsNone(f(None))

    def linha(self, seq, cseq, valor=60000):
        return (2304400, 123, 2025, seq, 123, 2025, cseq, date(2025, 3, seq), valor, 62725.59, "11222333000144", "EMPRESA X", "Material")

    def test_casos_so_com_dispensa_confirmada(self):
        det = {limite.id_compra(123, 2025, 1): {"mod": 8, "modalidade": "Dispensa", "motivo": "valor baixo"},
               limite.id_compra(123, 2025, 2): {"mod": 8, "modalidade": "Dispensa", "motivo": "valor baixo"},
               limite.id_compra(123, 2025, 3): {"mod": 6, "modalidade": "Pregão - Eletrônico"}}
        casos, stats = limite.montar_casos([self.linha(1, 1), self.linha(2, 2)], det)
        self.assertEqual(len(casos["2304400"]), 1)
        caso = casos["2304400"][0]
        self.assertEqual((caso["dispensas"], caso["total"], caso["inciso"]), (2, 120000.0, "II"))
        self.assertNotIn("_nome", caso["contratos"][1])
        # uma dispensa e um pregão: não entra
        casos, _ = limite.montar_casos([self.linha(1, 1), self.linha(3, 3)], det)
        self.assertEqual(casos, {})
        # sem detalhe: não entra, mas é contado
        casos, stats = limite.montar_casos([self.linha(1, 9), self.linha(2, 8)], det)
        self.assertEqual((casos, stats["semDetalhe"]), ({}, 1))


    def test_ids_categorias_pelo_nome(self):
        linhas = [(3, "Serviços"), (7, "Obras"), (1, "Compras"), (9, "Serviços de Engenharia"),
                  (2, "Informática (TIC)"), (5, "Mão de Obra"), (4, "Serviços de Saúde"), (8, "Cessão")]
        eng, cats = limite.ids_categorias(linhas)
        self.assertEqual(eng, [7, 9])
        self.assertEqual(sorted(cats), [1, 2, 3, 4, 5, 7, 9])
        with self.assertRaises(SystemExit):
            limite.ids_categorias(linhas[:3])


if __name__ == "__main__":
    unittest.main()
