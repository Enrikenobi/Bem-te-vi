import { z } from "zod";

import {
  categoriaValorSchema,
  fonteDadosSchema,
  fpmSerieSchema,
  indicadorMunicipalSchema,
  indicadorSocioSchema,
  serieReceitaDespesaSchema,
  snapshotMetadataSchema,
} from "@/lib/api/contracts";

// Formato v2, gerado pelo ETL (etl/observa_etl/build.py) para os 5.570 municípios:
// - {base}/indice.json: resumo de todos os municípios em linhas compactas (arrays na
//   ordem de `colunas`) + agregados nacionais. Carregado uma vez por visita.
// - {base}/municipios/{ibge}.json: série histórica e indicadores de um município.

const celula = z.union([z.string(), z.number(), z.null()]);

export const serieHistoricaNacionalSchema = z.object({
  exercicio: z.number().int(),
  receita: z.number(),
  despesa: z.number(),
  fpm: z.number(),
  receitaPropria: z.number(),
});

export const indiceV2Schema = z.object({
  versao: z.literal(2),
  metadata: snapshotMetadataSchema.extend({
    municipiosIbge: z.number().int().optional(),
    municipiosComDados: z.number().int().optional(),
    municipiosPorExercicio: z.record(z.string(), z.number()).optional(),
    capagPosicao: z.record(z.string(), z.string()).optional(),
    emendasAno: z.number().int().optional(),
    contratosAno: z.number().int().optional(),
    // IDEB (INEP): edição publicada e mediana das redes municipais por UF ("BR" = país).
    idebAno: z.number().int().optional(),
    idebMedianas: z
      .record(
        z.string(),
        z.object({
          iniciais: z.number().nullable().optional(),
          finais: z.number().nullable().optional(),
        }),
      )
      .optional(),
    // Cobertura vacinal (SI-PNI): último ano publicado no TabNet.
    vacinasAno: z.number().int().optional(),
  }),
  colunas: z.object({
    municipio: z.array(z.string()),
    receitas: z.array(z.string()),
    despesas: z.array(z.string()),
  }),
  municipios: z.array(z.array(celula)),
  // [codigoIbge, nome, uf, populacao] de quem não entregou a DCA no período.
  semDados: z.array(z.tuple([z.string(), z.string(), z.string(), z.number()])),
  serieReceitaDespesa: z.array(serieReceitaDespesaSchema),
  serieHistorica: z.array(serieHistoricaNacionalSchema),
  composicaoDespesas: z.array(categoriaValorSchema),
  composicaoReceitas: z.array(categoriaValorSchema),
  fpmSerie: z.array(fpmSerieSchema),
  indicadoresSocio: z.array(indicadorSocioSchema),
  fontesDados: z.array(fonteDadosSchema),
});

export type IndiceV2 = z.infer<typeof indiceV2Schema>;
export type SerieHistoricaNacional = z.infer<typeof serieHistoricaNacionalSchema>;

// Fase 2: contas e quem financia. Valores em reais (não em milhões).
const capagSchema = z.object({
  nota: z.string().nullable(),
  endividamento: z.number().nullable().optional(),
  poupancaCorrente: z.number().nullable().optional(),
  liquidez: z.number().nullable().optional(),
  notas: z.array(z.string().nullable()).optional(),
  posicao: z.string().nullable().optional(),
});

const rgfSchema = z.object({
  ano: z.number().int(),
  periodicidade: z.string().optional(),
  pessoal: z.number().optional(),
  pessoalPct: z.number().optional(),
  pessoalLimitePct: z.number().optional(),
  rcl: z.number().optional(),
  caixaLivre: z.number().optional(),
  caixaTotal: z.number().optional(),
  dividaPct: z.number().optional(),
});

export const fontesAnoSchema = z.object({
  propria: z.number(),
  uniao: z.number(),
  estado: z.number(),
  fundeb: z.number(),
  emprestimos: z.number(),
  outras: z.number(),
  total: z.number(),
});

export const emendaAnoSchema = z.object({
  ano: z.number().int(),
  total: z.number(),
  individual: z.number(),
  bancada: z.number(),
  especial: z.number(),
});

export const contasMunicipioSchema = z.object({
  exercicio: z.number().int(),
  deficitAnos: z.number().int(),
  anosDca: z.number().int(),
  resultado: z.number(),
  dependencia: z.number().nullable(),
  estrutura: z.object({
    receitaPropria: z.number(),
    legislativa: z.number(),
    administracao: z.number(),
    cobertura: z.number().nullable(),
  }),
  rgf: rgfSchema.nullable(),
  capag: capagSchema.nullable(),
  emendasAno: z.number().int(),
  emendas: z.number(),
  emendasPerCapita: z.number().nullable(),
});

export type ContasMunicipio = z.infer<typeof contasMunicipioSchema>;

// Pisos da Constituição declarados no RREO do 6º bimestre (Demonstrativo Simplificado, anexo 14).
const pisoItemSchema = z.object({
  aplicado: z.number(),
  minimo: z.number(),
  valor: z.number().optional(),
});
export const pisosSchema = z.object({
  ano: z.number().int(),
  educacao: pisoItemSchema.optional(),
  fundeb: pisoItemSchema.optional(),
  saude: pisoItemSchema.optional(),
});
export type Pisos = z.infer<typeof pisosSchema>;
export type FontesAno = z.infer<typeof fontesAnoSchema>;
export type EmendaAno = z.infer<typeof emendaAnoSchema>;
export type Capag = z.infer<typeof capagSchema>;
export type Rgf = z.infer<typeof rgfSchema>;

// Contratações de shows publicadas no PNCP (valores em reais).
export const showContratoSchema = z.object({
  data: z.string(),
  valor: z.number(),
  objeto: z.string(),
  orgao: z.string().nullable().optional(),
  pncp: z.string().nullable().optional(),
  /** Valor acima de R$ 5 mi num só contrato: provável erro de digitação, fora das somas. */
  suspeito: z.boolean().optional(),
});
export const showsMunicipioSchema = z.object({
  totais: z.array(
    z.object({ ano: z.number().int(), valor: z.number(), quantidade: z.number().int() }),
  ),
  contratos: z.array(showContratoSchema),
});
export type ShowContrato = z.infer<typeof showContratoSchema>;
export type ShowsMunicipio = z.infer<typeof showsMunicipioSchema>;

// Mortalidade infantil (DATASUS): óbitos de menores de 1 ano por mil nascidos vivos.
export const mortalidadeInfantilSchema = z.object({
  taxa: z.number().nullable(),
  periodo: z.string().nullable(),
  nascidos: z.number(),
  serie: z.array(
    z.object({
      ano: z.number().int(),
      obitos: z.number(),
      nascidos: z.number(),
      taxa: z.number().nullable(),
      preliminar: z.boolean(),
    }),
  ),
});
export type MortalidadeInfantil = z.infer<typeof mortalidadeInfantilSchema>;

// Cobertura vacinal do calendário infantil (SI-PNI, via TabNet): % da população-alvo vacinada.
export const vacinasMunicipioSchema = z.object({
  ano: z.number().int(),
  naMeta: z.number().int(),
  total: z.number().int(),
  vacinas: z.array(
    z.object({
      chave: z.string(),
      nome: z.string(),
      meta: z.number(),
      serie: z.array(z.object({ ano: z.number().int(), cobertura: z.number().nullable() })),
    }),
  ),
});
export type VacinasMunicipio = z.infer<typeof vacinasMunicipioSchema>;

// IDEB (INEP) da rede municipal e de todas as escolas públicas da cidade, por etapa.
const idebEtapaSchema = z.object({
  municipal: z.number().nullable(),
  publica: z.number().nullable(),
  serie: z.array(
    z.object({
      ano: z.number().int(),
      municipal: z.number().nullable(),
      publica: z.number().nullable(),
    }),
  ),
});
export const idebMunicipioSchema = z.object({
  ano: z.number().int(),
  iniciais: idebEtapaSchema.nullable(),
  finais: idebEtapaSchema.nullable(),
});
export type IdebEtapa = z.infer<typeof idebEtapaSchema>;
export type IdebMunicipio = z.infer<typeof idebMunicipioSchema>;
// Contratos da prefeitura publicados no PNCP em um ano (valores em reais).
export const contratoPncpSchema = z.object({
  data: z.string(),
  valor: z.number(),
  objeto: z.string(),
  fornecedor: z.string(),
  ni: z.string().nullable().optional(),
  categoria: z.string().nullable().optional(),
  pncp: z.string().nullable().optional(),
  suspeito: z.boolean().optional(),
});
export const contratosPncpSchema = z.object({
  ano: z.number().int(),
  valor: z.number(),
  quantidade: z.number().int(),
  fornecedoresQtd: z.number().int(),
  concentracaoTop1: z.number().nullable(),
  concentracaoTop5: z.number().nullable(),
  categorias: z.array(z.object({ nome: z.string(), valor: z.number(), quantidade: z.number() })),
  fornecedores: z.array(
    z.object({
      nome: z.string(),
      ni: z.string().nullable(),
      tipo: z.string().nullable(),
      valor: z.number(),
      quantidade: z.number(),
    }),
  ),
  maiores: z.array(contratoPncpSchema),
});
export type ContratosPncp = z.infer<typeof contratosPncpSchema>;

// contratos.json: quem mais recebe das prefeituras no país.
export const contratosNacionalSchema = z.object({
  versao: z.literal(1),
  ano: z.number().int(),
  atualizadoEm: z.string(),
  municipios: z.number().int(),
  meses: z.array(z.number().int()).optional(),
  fornecedores: z.array(
    z.object({
      nome: z.string(),
      ni: z.string(),
      valor: z.number(),
      quantidade: z.number().int(),
      municipios: z.number().int(),
      principais: z.array(z.tuple([z.string(), z.string(), z.string()])),
    }),
  ),
});
export type ContratosNacional = z.infer<typeof contratosNacionalSchema>;

export const municipioDetalheSchema = z.object({
  versao: z.literal(2),
  codigoIbge: z.string().length(7),
  nome: z.string(),
  uf: z.string().length(2),
  atualizadoEm: z.string(),
  serieHistorica: z.array(serieHistoricaNacionalSchema),
  indicadores: z.array(indicadorMunicipalSchema),
  contas: contasMunicipioSchema.nullable().optional(),
  fontes: z.record(z.string(), fontesAnoSchema).optional(),
  emendas: z.array(emendaAnoSchema).optional(),
  shows: showsMunicipioSchema.optional(),
  saude: z
    .object({
      mortalidadeInfantil: mortalidadeInfantilSchema.optional(),
      vacinas: vacinasMunicipioSchema.optional(),
    })
    .optional(),
  educacao: z.object({ ideb: idebMunicipioSchema.optional() }).optional(),
  contratosPncp: contratosPncpSchema.optional(),
  pisos: pisosSchema.nullable().optional(),
});

export const estadoSchema = z.object({
  codigo: z.string(),
  uf: z.string().length(2),
  nome: z.string(),
  regiao: z.string(),
  populacao: z.number(),
  serieHistorica: z.array(
    z.object({
      exercicio: z.number().int(),
      receita: z.number(),
      despesa: z.number(),
      receitaPropria: z.number(),
    }),
  ),
  fontes: z.record(z.string(), fontesAnoSchema),
  despesasFuncao: z.record(z.string(), z.number()),
  deficitAnos: z.number().int(),
  rgf: rgfSchema.nullable(),
  capag: capagSchema.nullable(),
  pisos: pisosSchema.nullable().optional(),
  emendas: z.array(emendaAnoSchema),
  municipios: z
    .object({
      total: z.number().int(),
      comDados: z.number().int(),
      deficitUltimoAno: z.number().int(),
      deficitCronico: z.number().int(),
      caixaNegativo: z.number().int(),
      pessoalAcimaLimite: z.number().int(),
      capagCD: z.number().int(),
      naoSustentam: z.number().int(),
      emendas: z.number(),
      populacao: z.number(),
      pisosComDado: z.number().int().optional(),
      abaixoPisoEducacao: z.number().int().optional(),
      abaixoPisoSaude: z.number().int().optional(),
      abaixoPisoFundeb: z.number().int().optional(),
    })
    .nullable(),
});

export const estadosSchema = z.object({
  versao: z.literal(2),
  atualizadoEm: z.string(),
  anoBase: z.number().int(),
  estados: z.array(estadoSchema),
});

export type Estado = z.infer<typeof estadoSchema>;
export type EstadosData = z.infer<typeof estadosSchema>;

export type MunicipioDetalhe = z.infer<typeof municipioDetalheSchema>;
