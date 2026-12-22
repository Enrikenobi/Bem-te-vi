import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

from observa_etl import pncp, shows
from observa_etl.build import read_json, write_json


def item(data, valor, codigo="1300805", objeto="Show do cantor X"):
    return {
        "orgaoEntidade": {"esferaId": "M", "razaoSocial": "MUNICIPIO DE BORBA"}, "objetoCompra": objeto,
        "amparoLegal": {"codigo": 7}, "valorTotalHomologado": valor, "unidadeOrgao": {"codigoIbge": codigo},
        "dataPublicacaoPncp": data + "T10:00:00", "numeroControlePNCP": f"{data}-{valor}",
    }


def contrato(data, valor):
    return pncp.resumo_item(item(data, valor))


class ShowsSemanalTest(unittest.TestCase):
    def test_coletar_troca_so_a_janela(self):
        publicado = {"uf": "AM", "anos": [2025, 2026], "municipios": {
            "1300805": [contrato("2025-06-06", 210000.0), contrato("2026-12-02", 1.0)],
            "1300029": [contrato("2026-12-03", 5.0)],
        }}
        pedidos = []

        def fetch(uf, inicio, fim):
            pedidos.append((inicio, fim))
            return [item("2026-12-18", 800000.0)] if inicio.month == 12 else []

        with mock.patch.object(pncp, "fetch_inexigibilidades", fetch):
            parte = shows.coletar("AM", publicado, ate=date(2026, 12, 22))
        self.assertEqual(pedidos, [(date(2026, 11, 1), date(2026, 11, 30)), (date(2026, 12, 1), date(2026, 12, 22))])
        self.assertEqual([c["valor"] for c in parte["municipios"]["1300805"]], [210000.0, 800000.0])
        # O PNCP não mostra mais o único contrato da cidade: ela sai do arquivo.
        self.assertNotIn("1300029", parte["municipios"])

    def test_janela_na_virada_do_ano(self):
        pedidos = []
        with mock.patch.object(pncp, "fetch_inexigibilidades", lambda uf, i, f: pedidos.append(i) or []):
            parte = shows.coletar("AM", {"anos": [2025, 2026], "municipios": {}}, ate=date(2027, 1, 5))
        self.assertEqual(pedidos, [date(2026, 12, 1), date(2027, 1, 1)])
        self.assertEqual(parte["anos"], [2025, 2026, 2027])

    def test_recentes_limita_por_uf_e_ordena(self):
        partes = [
            {"uf": "AM", "municipios": {"1300805": [contrato("2026-12-01", 1.0), contrato("2026-12-18", 5.0), contrato("2026-12-18", 9.0)]}},
            {"uf": "RO", "municipios": {"1100015": [contrato("2026-12-10", 3.0)], "9999999": [contrato("2026-12-20", 3.0)]}},
        ]
        out = pncp.recentes(partes, {"1300805": "Borba", "1100015": "Alta Floresta"}, date(2026, 12, 22), por_uf=2)
        self.assertEqual([(c["uf"], c["data"], c["valor"]) for c in out["contratos"]], [("AM", "2026-12-18", 9.0), ("AM", "2026-12-18", 5.0), ("RO", "2026-12-10", 3.0)])

    def test_publicar_atualiza_so_as_ufs_coletadas(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            for codigo, uf in (("1300805", "AM"), ("1100015", "RO")):
                write_json(raiz / "municipios" / f"{codigo}.json", {"uf": uf, "nome": "X", "shows": {"totais": [], "contratos": []}})
            write_json(raiz / "indice.json", {
                "colunas": {"municipio": ["codigoIbge", "nome", "uf", "exercicio", "shows", "showsQtd"]},
                "municipios": [["1300805", "Borba", "AM", 2026, 0.0, 0], ["1100015", "Alta Floresta", "RO", 2026, 0.3, 2]],
                "semDados": [],
                "fontesDados": [{"id": "pncp", "periodicidade": "Mensal", "ultimaAtualizacao": "2026-12-16"}],
            })
            parte = {"uf": "AM", "anos": [2026], "municipios": {"1300805": [contrato("2026-12-18", 800000.0)]}}
            self.assertEqual(shows.publicar([parte], raiz, hoje=date(2026, 12, 22)), 1)
            indice = read_json(raiz / "indice.json")
            self.assertEqual(indice["municipios"], [["1300805", "Borba", "AM", 2026, 0.8, 1], ["1100015", "Alta Floresta", "RO", 2026, 0.3, 2]])
            # Só uma UF coletada: a data da fonte não avança.
            self.assertEqual(indice["fontesDados"][0]["ultimaAtualizacao"], "2026-12-16")
            recentes = read_json(raiz / "shows-recentes.json")
            self.assertEqual([(c["municipio"], c["uf"], c["valor"]) for c in recentes["contratos"]], [("Borba", "AM", 800000.0)])
            detalhe = read_json(raiz / "municipios" / "1300805.json")
            self.assertEqual(detalhe["shows"]["totais"], [{"ano": 2026, "valor": 800000.0, "quantidade": 1}])


if __name__ == "__main__":
    unittest.main()
