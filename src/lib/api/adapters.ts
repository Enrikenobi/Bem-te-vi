import { observaSnapshotSchema, type ObservaSnapshot } from "@/lib/api/contracts";
import {
  indiceV2Schema,
  estadosSchema,
  municipioDetalheSchema,
  type SerieHistoricaNacional,
} from "@/lib/api/contracts-v2";
import type {
  Alerta,
  Contrato,
  ContratoMunicipal,
  DespesaMunicipal,
  FonteDados,
  IndicadorMunicipal,
  Municipio,
  ReceitaMunicipal,
  SerieHistoricaMunicipal,
} from "@/lib/observa-data";

type ApiRelatorio = ObservaSnapshot["relatorios"][number];

export type ApiDomainData = {
  alertas: Alerta[];
  composicaoDespesas: ObservaSnapshot["composicaoDespesas"];
  composicaoReceitas: ObservaSnapshot["composicaoReceitas"];
  contratos: Contrato[];
  contratosMunicipais: ContratoMunicipal[];
  despesasMunicipais: DespesaMunicipal[];
  fontesDados: FonteDados[];
  fpmSerie: ObservaSnapshot["fpmSerie"];
  indicadoresMunicipais: IndicadorMunicipal[];
  indicadoresSocio: ObservaSnapshot["indicadoresSocio"];
  municipios: Municipio[];
  receitasMunicipais: ReceitaMunicipal[];
  relatorios: ApiRelatorio[];
  serieReceitaDespesa: ObservaSnapshot["serieReceitaDespesa"];
  seriesHistoricasMunicipais: SerieHistoricaMunicipal[];
  metadata: ObservaSnapshot["metadata"];
  // Receita, despesa, FPM e receita própria somadas por exercício (painel fixo no v2).
  serieHistoricaNacional: SerieHistoricaNacional[];
  // Municípios do IBGE sem DCA entregue no período (só no v2).
  municipiosSemDados: MunicipioSemDados[];
};

export type MunicipioSemDados = {
  codigoIbge: string;
  nome: string;
  uf: string;
  populacao: number;
};

export function sumSerieHistorica(series: SerieHistoricaMunicipal[]): SerieHistoricaNacional[] {
  const byYear = new Map<number, SerieHistoricaNacional>();
  series.forEach((row) => {
    const current = byYear.get(row.exercicio) ?? {
      exercicio: row.exercicio,
      receita: 0,
      despesa: 0,
      fpm: 0,
      receitaPropria: 0,
    };
    current.receita += row.receita;
    current.despesa += row.despesa;
    current.fpm += row.fpm;
    current.receitaPropria += row.receitaPropria;
    byYear.set(row.exercicio, current);
  });
  return Array.from(byYear.values()).sort((a, b) => a.exercicio - b.exercicio);
}

export function parseObservaSnapshot(payload: unknown) {
  return observaSnapshotSchema.parse(payload);
}

export function adaptMunicipios(snapshot: ObservaSnapshot): Municipio[] {
  return snapshot.municipios;
}

export function adaptAlertas(snapshot: ObservaSnapshot): Alerta[] {
  return snapshot.alertas;
}

export function adaptContratos(snapshot: ObservaSnapshot): Contrato[] {
  return snapshot.contratos;
}

export function adaptFontesDados(snapshot: ObservaSnapshot): FonteDados[] {
  return snapshot.fontesDados ?? [];
}

export function adaptReceitasMunicipais(snapshot: ObservaSnapshot): ReceitaMunicipal[] {
  return snapshot.receitasMunicipais ?? [];
}

export function adaptDespesasMunicipais(snapshot: ObservaSnapshot): DespesaMunicipal[] {
  return snapshot.despesasMunicipais ?? [];
}

export function adaptIndicadoresMunicipais(snapshot: ObservaSnapshot): IndicadorMunicipal[] {
  return snapshot.indicadoresMunicipais ?? [];
}

export function adaptSeriesHistoricasMunicipais(
  snapshot: ObservaSnapshot,
): SerieHistoricaMunicipal[] {
  return snapshot.seriesHistoricasMunicipais ?? [];
}

export function adaptApiSnapshot(payload: unknown): ApiDomainData {
  const snapshot = parseObservaSnapshot(payload);

  return {
    alertas: adaptAlertas(snapshot),
    composicaoDespesas: snapshot.composicaoDespesas,
    composicaoReceitas: snapshot.composicaoReceitas,
    contratos: adaptContratos(snapshot),
    contratosMunicipais: snapshot.contratosMunicipais ?? [],
    despesasMunicipais: adaptDespesasMunicipais(snapshot),
    fontesDados: adaptFontesDados(snapshot),
    fpmSerie: snapshot.fpmSerie,
    indicadoresMunicipais: adaptIndicadoresMunicipais(snapshot),
    indicadoresSocio: snapshot.indicadoresSocio,
    municipios: adaptMunicipios(snapshot),
    receitasMunicipais: adaptReceitasMunicipais(snapshot),
    relatorios: snapshot.relatorios,
    serieReceitaDespesa: snapshot.serieReceitaDespesa,
    seriesHistoricasMunicipais: adaptSeriesHistoricasMunicipais(snapshot),
    metadata: snapshot.metadata,
    serieHistoricaNacional: sumSerieHistorica(adaptSeriesHistoricasMunicipais(snapshot)),
    municipiosSemDados: [],
  };
}

function numberOrUndefined(value: unknown) {
  return typeof value === "number" ? value : undefined;
}

// Expande as linhas compactas do índice v2 no mesmo formato de domínio do snapshot v1,
// para as telas não precisarem saber de onde vieram os dados.
export function adaptIndiceV2(payload: unknown): ApiDomainData {
  const indice = indiceV2Schema.parse(payload);
  const { municipio: colunas, receitas: origens, despesas: funcoes } = indice.colunas;
  const exercicioPadrao = indice.metadata.exercicioFiscal ?? 0;
  const municipios: Municipio[] = [];
  const receitasMunicipais: ReceitaMunicipal[] = [];
  const despesasMunicipais: DespesaMunicipal[] = [];

  indice.municipios.forEach((linha) => {
    const row: Record<string, unknown> = {};
    colunas.forEach((coluna, index) => {
      row[coluna] = linha[index];
    });
    const id = String(row.codigoIbge);
    const exercicio = numberOrUndefined(row.exercicio) ?? exercicioPadrao;
    municipios.push({
      id,
      codigoIbge: id,
      nome: String(row.nome),
      uf: String(row.uf),
      regiao: row.regiao ? String(row.regiao) : undefined,
      populacao: Number(row.populacao) || 0,
      populacaoAno: numberOrUndefined(row.populacaoAno) ?? null,
      idh: null,
      receita: Number(row.receita) || 0,
      despesa: Number(row.despesa) || 0,
      receitaPerCapita: Number(row.receitaPerCapita) || 0,
      porte: row.porte as Municipio["porte"],
      status: row.status as Municipio["status"],
      transparencia: numberOrUndefined(row.transparencia) ?? null,
      eficiencia: null,
      exercicio,
      receitaPropria: numberOrUndefined(row.receitaPropria),
      transferencias: numberOrUndefined(row.transferencias),
      pib: numberOrUndefined(row.pib),
      pibPerCapita: numberOrUndefined(row.pibPerCapita),
      populacaoPibAno: numberOrUndefined(row.populacaoPibAno),
      pibAno: numberOrUndefined(row.pibAno) ?? null,
      deficitAnos: numberOrUndefined(row.deficitAnos) ?? null,
      anosDca: numberOrUndefined(row.anosDca) ?? null,
      dependencia: numberOrUndefined(row.dependencia) ?? null,
      coberturaEstrutura: numberOrUndefined(row.coberturaEstrutura) ?? null,
      pessoalPct: numberOrUndefined(row.pessoalPct) ?? null,
      caixaLivre: numberOrUndefined(row.caixaLivre) ?? null,
      capag: typeof row.capag === "string" ? row.capag : null,
      emendas: numberOrUndefined(row.emendas) ?? null,
      emendasAno: numberOrUndefined(row.emendasAno) ?? null,
      shows: numberOrUndefined(row.shows) ?? null,
      showsQtd: numberOrUndefined(row.showsQtd) ?? null,
      mortInfantil: numberOrUndefined(row.mortInfantil) ?? null,
      mortInfantilNascidos: numberOrUndefined(row.mortInfantilNascidos) ?? null,
      contratosValor: numberOrUndefined(row.contratosValor) ?? null,
      contratosTop1: numberOrUndefined(row.contratosTop1) ?? null,
      educacaoPct: numberOrUndefined(row.educacaoPct) ?? null,
      fundebPct: numberOrUndefined(row.fundebPct) ?? null,
      saudePct: numberOrUndefined(row.saudePct) ?? null,
      idebIniciais: numberOrUndefined(row.idebIniciais) ?? null,
      idebFinais: numberOrUndefined(row.idebFinais) ?? null,
      vacinasNaMeta: numberOrUndefined(row.vacinasNaMeta) ?? null,
      vacinasTotal: numberOrUndefined(row.vacinasTotal) ?? null,
    });
    const base = colunas.length;
    origens.forEach((origem, index) => {
      receitasMunicipais.push({
        municipioId: id,
        exercicio,
        origem: origem as ReceitaMunicipal["origem"],
        valor: Number(linha[base + index]) || 0,
        fonteId: "siconfi",
      });
    });
    funcoes.forEach((funcao, index) => {
      despesasMunicipais.push({
        municipioId: id,
        exercicio,
        funcao: funcao as DespesaMunicipal["funcao"],
        valor: Number(linha[base + origens.length + index]) || 0,
        fonteId: "siconfi",
      });
    });
  });

  return {
    alertas: [],
    composicaoDespesas: indice.composicaoDespesas,
    composicaoReceitas: indice.composicaoReceitas,
    contratos: [],
    contratosMunicipais: [],
    despesasMunicipais,
    fontesDados: indice.fontesDados,
    fpmSerie: indice.fpmSerie,
    // Só no arquivo de cada município (useMunicipioDetalhe).
    indicadoresMunicipais: [],
    indicadoresSocio: indice.indicadoresSocio,
    municipios,
    receitasMunicipais,
    relatorios: [],
    serieReceitaDespesa: indice.serieReceitaDespesa,
    seriesHistoricasMunicipais: [],
    metadata: indice.metadata,
    serieHistoricaNacional: indice.serieHistorica,
    municipiosSemDados: indice.semDados.map(([codigoIbge, nome, uf, populacao]) => ({
      codigoIbge,
      nome,
      uf,
      populacao,
    })),
  };
}

export function adaptMunicipioDetalhe(payload: unknown) {
  const detalhe = municipioDetalheSchema.parse(payload);
  return {
    ...detalhe,
    serieHistorica: detalhe.serieHistorica.map((row) => ({
      ...row,
      municipioId: detalhe.codigoIbge,
    })) satisfies SerieHistoricaMunicipal[],
  };
}

export type MunicipioDetalheData = ReturnType<typeof adaptMunicipioDetalhe>;

export function adaptEstados(payload: unknown) {
  return estadosSchema.parse(payload);
}
