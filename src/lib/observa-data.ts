import {
  alertas,
  composicaoDespesas,
  composicaoReceitas,
  contratos,
  fpmSerie,
  indicadoresSocio,
  municipios,
  relatorios,
  serieReceitaDespesa,
  type Alerta,
  type Contrato,
  type Municipio,
} from "@/data/mock";
import { mockDataSource } from "@/lib/data-source";
import { formatBRL, formatDateBR, formatNum, normalizeSearch } from "@/lib/format";

export type FonteDados = {
  id: string;
  nome: string;
  orgao: string;
  periodicidade: "Semanal" | "Mensal" | "Bimestral" | "Quadrimestral" | "Anual" | "Bienal";
  ultimaAtualizacao: string;
};

export type ReceitaOrigem =
  | "FPM"
  | "ICMS"
  | "IPTU"
  | "ISS"
  | "Fundeb"
  | "SUS"
  | "Convênios"
  | "Emendas"
  | "Royalties"
  | "Outras";

export type DespesaFuncao =
  | "Educação"
  | "Saúde"
  | "Pessoal"
  | "Infraestrutura"
  | "Administração"
  | "Transporte"
  | "Cultura"
  | "Assistência Social"
  | "Segurança pública"
  | "Previdência"
  | "Dívida e encargos"
  | "Outras";

export type ReceitaMunicipal = {
  municipioId: string;
  exercicio: number;
  origem: ReceitaOrigem;
  valor: number;
  fonteId: string;
};

export type DespesaMunicipal = {
  municipioId: string;
  exercicio: number;
  funcao: DespesaFuncao;
  valor: number;
  fonteId: string;
};

export type ContratoMunicipal = Contrato & {
  municipioId: string;
  fornecedorDocumento: string;
  categoria: string;
  riscoConcentracao: "Baixo" | "Médio" | "Alto";
  fonteId: string;
};

export type IndicadorMunicipal = {
  municipioId: string;
  exercicio: number;
  categoria: "Educação" | "Saúde" | "Fiscal" | "Transparência" | "Economia";
  nome: string;
  valor: number;
  unidade: string;
  fonteId: string;
};

export type SerieHistoricaMunicipal = {
  municipioId: string;
  exercicio: number;
  receita: number;
  despesa: number;
  fpm: number;
  receitaPropria: number;
  score?: number;
};

export type { Alerta, Contrato, Municipio };

export {
  alertas,
  composicaoDespesas,
  composicaoReceitas,
  contratos,
  fpmSerie,
  formatBRL,
  formatDateBR,
  formatNum,
  indicadoresSocio,
  municipios,
  normalizeSearch,
  relatorios,
  serieReceitaDespesa,
};

export const dataSource = mockDataSource;

export const fontesDados: FonteDados[] = [
  {
    id: "siconfi",
    nome: "SICONFI",
    orgao: "Secretaria do Tesouro Nacional",
    periodicidade: "Bimestral",
    ultimaAtualizacao: "2026-06-02",
  },
  {
    id: "ibge",
    nome: "IBGE Cidades",
    orgao: "IBGE",
    periodicidade: "Anual",
    ultimaAtualizacao: "2026-06-02",
  },
  {
    id: "datasus",
    nome: "DATASUS",
    orgao: "Ministério da Saúde",
    periodicidade: "Mensal",
    ultimaAtualizacao: "2026-06-02",
  },
  {
    id: "inep",
    nome: "INEP",
    orgao: "Ministério da Educação",
    periodicidade: "Anual",
    ultimaAtualizacao: "2026-06-02",
  },
  {
    id: "portal-transparencia",
    nome: "Portal da Transparência",
    orgao: "Controladoria-Geral da União",
    periodicidade: "Mensal",
    ultimaAtualizacao: "2026-06-02",
  },
];

export function filterMunicipios(params: { query?: string; uf?: string; porte?: string }) {
  const query = normalizeSearch(params.query ?? "");

  return municipios.filter((municipio) => {
    if (params.uf && params.uf !== "todas" && municipio.uf !== params.uf) return false;
    if (params.porte && params.porte !== "todos" && municipio.porte !== params.porte) return false;
    if (query && !normalizeSearch(municipio.nome).includes(query)) return false;
    return true;
  });
}

export function searchContratos(query: string) {
  const normalized = normalizeSearch(query);
  if (!normalized) return contratos;

  return contratos.filter((contrato) => {
    const haystack = [
      contrato.fornecedor,
      contrato.objeto,
      contrato.municipio,
      contrato.uf,
      contrato.modalidade,
      contrato.id,
    ].map(normalizeSearch);

    return haystack.some((value) => value.includes(normalized));
  });
}

function seedFromId(id: string) {
  return Number(id) || id.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
}

function stableRatio(id: string, offset: number) {
  const value = Math.sin(seedFromId(id) + offset) * 10000;
  return value - Math.floor(value);
}

function distributeTotal<T extends string>(
  total: number,
  entries: ReadonlyArray<{ key: T; weight: number }>,
) {
  const weightTotal = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let allocated = 0;

  return entries.map((entry, index) => {
    const isLast = index === entries.length - 1;
    const value = isLast
      ? Math.max(0, total - allocated)
      : Math.round((total * entry.weight) / weightTotal);
    allocated += value;
    return { key: entry.key, valor: value };
  });
}

function receitaWeights(municipio: Municipio) {
  const dependencia = 0.25 + stableRatio(municipio.id, 11) * 0.55;
  const fpm = dependencia * (0.35 + stableRatio(municipio.id, 17) * 0.35);
  const fundeb = dependencia * 0.16;
  const sus = dependencia * 0.1;
  const convenios = dependencia * 0.08;
  const emendas = dependencia * 0.04;
  const restante = Math.max(0.1, 1 - fpm - fundeb - sus - convenios - emendas);

  return [
    { key: "FPM", weight: fpm },
    { key: "ICMS", weight: restante * 0.32 },
    { key: "IPTU", weight: restante * 0.14 },
    { key: "ISS", weight: restante * 0.18 },
    { key: "Fundeb", weight: fundeb },
    { key: "SUS", weight: sus },
    { key: "Convênios", weight: convenios },
    { key: "Emendas", weight: emendas },
    { key: "Royalties", weight: restante * 0.05 },
    { key: "Outras", weight: restante * 0.31 },
  ] as const satisfies ReadonlyArray<{ key: ReceitaOrigem; weight: number }>;
}

function despesaWeights(municipio: Municipio) {
  const fiscalPressure = municipio.despesa / Math.max(municipio.receita, 1);
  return [
    { key: "Educação", weight: 0.2 + (municipio.idh ?? 0) * 0.06 },
    { key: "Saúde", weight: 0.18 + stableRatio(municipio.id, 23) * 0.05 },
    { key: "Pessoal", weight: 0.28 + Math.max(0, fiscalPressure - 0.9) * 0.18 },
    { key: "Infraestrutura", weight: 0.1 + (municipio.eficiencia ?? 0) / 900 },
    { key: "Administração", weight: 0.08 },
    { key: "Transporte", weight: 0.05 },
    { key: "Cultura", weight: 0.025 },
    { key: "Assistência Social", weight: 0.055 },
    { key: "Outras", weight: 0.08 },
  ] as const satisfies ReadonlyArray<{ key: DespesaFuncao; weight: number }>;
}

export function getMunicipioReceitas(municipioId: string, exercicio = 2025): ReceitaMunicipal[] {
  const municipio = municipios.find((m) => m.id === municipioId);
  if (!municipio) return [];

  return distributeTotal(municipio.receita, receitaWeights(municipio)).map((entry) => ({
    municipioId,
    exercicio,
    origem: entry.key,
    valor: entry.valor,
    fonteId: "siconfi",
  }));
}

export function getMunicipioDespesas(municipioId: string, exercicio = 2025): DespesaMunicipal[] {
  const municipio = municipios.find((m) => m.id === municipioId);
  if (!municipio) return [];

  return distributeTotal(municipio.despesa, despesaWeights(municipio)).map((entry) => ({
    municipioId,
    exercicio,
    funcao: entry.key,
    valor: entry.valor,
    fonteId: "siconfi",
  }));
}

export function getMunicipioContratos(municipioId: string): ContratoMunicipal[] {
  const municipio = municipios.find((m) => m.id === municipioId);
  if (!municipio) return [];

  const base = contratos.filter(
    (contrato) => contrato.municipio === municipio.nome && contrato.uf === municipio.uf,
  );
  const fallback = contratos.slice(0, 3).map((contrato, index) => ({
    ...contrato,
    id: `${contrato.id}-${municipio.id}`,
    municipio: municipio.nome,
    uf: municipio.uf,
    valor: Math.round(contrato.valor * (0.35 + stableRatio(municipio.id, index + 61))),
  }));

  return (base.length ? base : fallback).map((contrato, index) => {
    const concentration = contrato.valor / Math.max(municipio.despesa * 1_000_000, 1);
    return {
      ...contrato,
      municipioId,
      fornecedorDocumento: `${String(seedFromId(municipioId) + index).padStart(8, "0")}/0001-${String(10 + index).padStart(2, "0")}`,
      categoria: contrato.objeto.includes("medicamento")
        ? "Saúde"
        : contrato.objeto.includes("ensino")
          ? "Educação"
          : contrato.objeto.includes("Pavimentação") || contrato.objeto.includes("Construção")
            ? "Infraestrutura"
            : "Administração",
      riscoConcentracao: concentration > 0.18 ? "Alto" : concentration > 0.08 ? "Médio" : "Baixo",
      fonteId: "portal-transparencia",
    };
  });
}

export function getContratosMunicipais() {
  return municipios.flatMap((municipio) => getMunicipioContratos(municipio.id));
}

export function searchContratosMunicipais(query: string, items = getContratosMunicipais()) {
  const normalized = normalizeSearch(query);
  if (!normalized) return items;

  return items.filter((contrato) => {
    const haystack = [
      contrato.id,
      contrato.fornecedor,
      contrato.fornecedorDocumento,
      contrato.objeto,
      contrato.municipio,
      contrato.uf,
      contrato.categoria,
      contrato.modalidade,
    ].map(normalizeSearch);

    return haystack.some((value) => value.includes(normalized));
  });
}

export function getMunicipioIndicadores(
  municipioId: string,
  exercicio = 2025,
): IndicadorMunicipal[] {
  const municipio = municipios.find((m) => m.id === municipioId);
  if (!municipio) return [];

  const health = Math.round((72 + stableRatio(municipio.id, 37) * 20) * 10) / 10;
  const ideb =
    Math.round((4.2 + (municipio.idh ?? 0) * 2.3 + stableRatio(municipio.id, 31) * 0.4) * 10) / 10;

  return [
    {
      municipioId,
      exercicio,
      categoria: "Educação",
      nome: "IDEB Anos Iniciais",
      valor: ideb,
      unidade: "nota",
      fonteId: "inep",
    },
    {
      municipioId,
      exercicio,
      categoria: "Saúde",
      nome: "Cobertura Vacinal",
      valor: Math.min(98, health + 8),
      unidade: "%",
      fonteId: "datasus",
    },
    {
      municipioId,
      exercicio,
      categoria: "Saúde",
      nome: "Mortalidade Infantil",
      valor: Math.max(4, 18 - health / 10),
      unidade: "por mil",
      fonteId: "datasus",
    },
    {
      municipioId,
      exercicio,
      categoria: "Fiscal",
      nome: "Transparência",
      valor: municipio.transparencia ?? 0,
      unidade: "score",
      fonteId: "portal-transparencia",
    },
    {
      municipioId,
      exercicio,
      categoria: "Fiscal",
      nome: "Eficiência Fiscal",
      valor: municipio.eficiencia ?? 0,
      unidade: "score",
      fonteId: "siconfi",
    },
    {
      municipioId,
      exercicio,
      categoria: "Economia",
      nome: "IDHM",
      valor: municipio.idh ?? 0,
      unidade: "índice",
      fonteId: "ibge",
    },
  ];
}

export function getMunicipioSerieHistorica(municipioId: string): SerieHistoricaMunicipal[] {
  const municipio = municipios.find((m) => m.id === municipioId);
  if (!municipio) return [];

  return [2021, 2022, 2023, 2024, 2025].map((exercicio, index) => {
    const factor = 0.82 + index * 0.045 + stableRatio(municipio.id, 70 + index) * 0.025;
    const receita = Math.round(municipio.receita * factor);
    const despesa = Math.round(
      municipio.despesa * (factor + stableRatio(municipio.id, 80 + index) * 0.04 - 0.015),
    );
    const receitasAno = distributeTotal(receita, receitaWeights(municipio));
    const fpm = receitasAno.find((entry) => entry.key === "FPM")?.valor ?? 0;
    const receitaPropria = receitasAno
      .filter((entry) => !["FPM", "Fundeb", "SUS", "Convênios", "Emendas"].includes(entry.key))
      .reduce((sum, entry) => sum + entry.valor, 0);

    return {
      municipioId,
      exercicio,
      receita,
      despesa,
      fpm,
      receitaPropria,
      score: Math.round(
        Math.min(
          100,
          Math.max(
            0,
            (municipio.eficiencia ?? 0) * 0.45 +
              (municipio.transparencia ?? 0) * 0.3 +
              (municipio.idh ?? 0) * 25 +
              index,
          ),
        ),
      ),
    };
  });
}
