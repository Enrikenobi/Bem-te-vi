import { z } from "zod";

// Gerado por etl/observa_etl/politica.py:
// - {base}/politica/municipios/{ibge}.json: quem governa (TSE) e custo da câmara (SICONFI).
// - {base}/politica/resumo.json: números do Brasil, faixas de população e ranking das câmaras.

const pessoaSchema = z.object({
  nome: z.string(),
  nomeUrna: z.string(),
  partido: z.string(),
  genero: z.string().optional(),
  idade: z.number().int().optional(),
  instrucao: z.string().optional(),
  ocupacao: z.string().optional(),
  cor: z.string().optional(),
  votos: z.number().int().optional(),
  votosPct: z.number().optional(),
  bens: z.number().optional(),
  reeleito: z.boolean().optional(),
  situacao: z.string().optional(),
});

const prefeitoHistoricoSchema = z.object({
  mandato: z.string(),
  eleicao: z.string().nullable(),
  suplementar: z.boolean(),
  nome: z.string(),
  nomeUrna: z.string(),
  partido: z.string(),
  vice: z.object({ nomeUrna: z.string(), partido: z.string() }).optional(),
});

const legislaturaSchema = z.object({
  eleicao: z.number().int(),
  mandato: z.string(),
  vagas: z.number().int(),
  mulheres: z.number().int(),
  renovacaoPct: z.number().nullable(),
  partidos: z.number().int(),
});

const pessoaCurtaSchema = z.object({
  nome: z.string().optional(),
  nomeUrna: z.string(),
  partido: z.string().optional(),
  genero: z.string().optional(),
});

const candidaturaSchema = z.object({
  ano: z.number().int(),
  cargo: z.string(),
  uf: z.string(),
  resultado: z.string(),
});

/** Quem governa de fato quando o eleito saiu (renúncia, morte, cassação). */
const exercicioSchema = z.object({
  origem: z.enum(["tse", "curada"]).optional(),
  motivo: z.string(),
  data: z.string().optional(),
  /** true: a data é o prazo legal ("até"), não o dia exato da saída. */
  dataPrazo: z.boolean().optional(),
  saiu: pessoaCurtaSchema.optional(),
  candidatura: candidaturaSchema.optional(),
  emExercicio: pessoaCurtaSchema.extend({ papel: z.string() }).optional(),
  viceSaiu: pessoaCurtaSchema.extend({ candidatura: candidaturaSchema }).optional(),
  definitivo: z.boolean().optional(),
  nota: z.string().optional(),
  fonte: z.object({ titulo: z.string(), url: z.string() }),
});

export type Exercicio = z.infer<typeof exercicioSchema>;

const governoSchema = z.object({
  eleicao: z.number().int(),
  mandato: z.string(),
  prefeito: pessoaSchema
    .extend({ eleicao: z.string().nullable(), suplementar: z.boolean() })
    .optional(),
  vice: pessoaSchema.optional(),
  exercicio: exercicioSchema.optional(),
  camara: z
    .object({
      vagas: z.number().int(),
      mulheres: z.number().int(),
      mulheresPct: z.number().nullable(),
      idadeMediana: z.number().nullable(),
      renovacaoPct: z.number().nullable(),
      partidos: z.array(z.object({ sigla: z.string(), vereadores: z.number().int() })),
      vereadores: z.array(pessoaSchema),
    })
    .optional(),
  prefeitos: z.array(prefeitoHistoricoSchema),
  legislaturas: z.array(legislaturaSchema),
});

const custoAnoSchema = z.object({
  exercicio: z.number().int(),
  despesa: z.number(),
  porHabitante: z.number().nullable(),
  porVereador: z.number().nullable(),
  pctReceitaPropria: z.number().nullable(),
  pctDespesaTotal: z.number().nullable(),
});

const comparacaoSchema = z.object({
  valor: z.number(),
  mediana: z.number(),
  posicao: z.number().nullable(),
  n: z.number().int(),
});

export const politicaMunicipioSchema = z.object({
  versao: z.literal(1),
  codigoIbge: z.string(),
  nome: z.string(),
  uf: z.string(),
  populacao: z.number().nullable(),
  faixa: z.string().nullable(),
  atualizadoEm: z.string(),
  governo: governoSchema.nullable(),
  camara: z.object({
    serie: z.array(custoAnoSchema),
    rgf: z
      .object({
        ano: z.number().int(),
        periodicidade: z.string().optional(),
        pessoal: z.number(),
        pessoalPct: z.number().nullable(),
        limitePct: z.number(),
      })
      .nullable(),
    pares: z
      .object({
        faixa: z.string().nullable(),
        exercicio: z.number().int(),
        porHabitante: comparacaoSchema.optional(),
        porVereador: comparacaoSchema.optional(),
        pctReceitaPropria: comparacaoSchema.optional(),
        pessoalPct: comparacaoSchema.optional(),
      })
      .optional(),
  }),
});

const estatSchema = z
  .object({ n: z.number().int(), p25: z.number(), mediana: z.number(), p75: z.number() })
  .nullable();

export const politicaResumoSchema = z.object({
  versao: z.literal(1),
  atualizadoEm: z.string(),
  eleicao: z.number().int().nullable(),
  brasil: z.object({
    municipiosComEleitos: z.number().int(),
    vereadores: z.number().int(),
    vereadorasPct: z.number().nullable(),
    vereadoresReeleitosPct: z.number().nullable(),
    prefeitosReeleitosPct: z.number().nullable(),
    prefeitasPct: z.number().nullable(),
    custoCamaras: z.number(),
    custoCamarasExercicio: z.number().int().nullable(),
    camarasNoCustoTotal: z.number().int().optional(),
    camarasComDado: z.number().int(),
    camarasCustamMaisQueReceitaPropria: z.number().int(),
    camarasPessoalAcimaLimite: z.number().int(),
    camarasComRgf: z.number().int(),
  }),
  prefeitosPorPartido: z.array(z.object({ sigla: z.string(), prefeitos: z.number().int() })),
  faixas: z.array(
    z.object({
      faixa: z.string(),
      municipios: z.number().int(),
      vereadoresMediana: z.number().nullable(),
      porHabitante: estatSchema,
      porVereador: estatSchema,
      pctReceitaPropria: estatSchema,
      pessoalPct: estatSchema,
    }),
  ),
  ranking: z.array(
    z.object({
      codigoIbge: z.string(),
      nome: z.string(),
      uf: z.string(),
      faixa: z.string().nullable(),
      exercicio: z.number().int(),
      porHabitante: z.number().nullable(),
      porVereador: z.number().nullable(),
      pctReceitaPropria: z.number().nullable(),
      pessoalPct: z.number().nullable(),
      vagas: z.number().int().nullable(),
    }),
  ),
});

export type PoliticaMunicipio = z.infer<typeof politicaMunicipioSchema>;
export type PoliticaResumo = z.infer<typeof politicaResumoSchema>;
export type Governo = z.infer<typeof governoSchema>;
