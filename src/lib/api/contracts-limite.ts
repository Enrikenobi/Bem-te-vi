import { z } from "zod";

// Gerado por etl/observa_etl/limite.py (contratos do PNCP no banco + detalhe da contratação):
// - {base}/sinais/limite/resumo.json: histograma nacional perto do limite de dispensa e ranking.
// - {base}/sinais/limite/municipios/{ibge}.json: contratos em série com o mesmo fornecedor.

const incisoSchema = z.enum(["I", "II"]);
export type Inciso = z.infer<typeof incisoSchema>;

const faixaSchema = z.tuple([z.number(), z.number(), z.number().int()]);

export const limiteResumoSchema = z.object({
  versao: z.literal(1),
  atualizado: z.string(),
  regra: z.object({ perto: z.number(), minDispensas: z.number().int() }),
  anos: z.record(
    z.string(),
    z.object({
      limites: z.object({ I: z.number(), II: z.number() }),
      decreto: z.string(),
      decretoUrl: z.string(),
      histograma: z.object({ I: z.array(faixaSchema), II: z.array(faixaSchema) }),
      amontoado: z.record(
        z.string(),
        z.object({ abaixo: z.number(), acima: z.number(), razao: z.number().nullable() }),
      ),
      casos: z.number().int(),
      cidades: z.number().int(),
      valor: z.number(),
      gruposPerto: z.number().int(),
      semDetalhe: z.number().int(),
      // [ibge, casos, valor]
      ranking: z.array(z.tuple([z.string(), z.number().int(), z.number()])),
    }),
  ),
});
export type LimiteResumo = z.infer<typeof limiteResumoSchema>;

const contratoSchema = z.object({
  contrato: z.string(),
  data: z.string().nullable(),
  valor: z.number(),
  objeto: z.string(),
  modalidade: z.string().nullable(),
  dispensa: z.boolean().nullable(),
  motivo: z.string().nullable(),
});

export const casoLimiteSchema = z.object({
  orgao: z.string(),
  fornecedor: z.string(),
  ni: z.string(),
  limite: z.number(),
  inciso: incisoSchema,
  total: z.number(),
  dispensas: z.number().int(),
  contratos: z.array(contratoSchema),
});
export type CasoLimite = z.infer<typeof casoLimiteSchema>;

export const limiteMunicipioSchema = z.object({
  versao: z.literal(1),
  codigoIbge: z.string(),
  anos: z.record(z.string(), z.array(casoLimiteSchema)),
});
export type LimiteMunicipio = z.infer<typeof limiteMunicipioSchema>;

/** '04274064000131-2-000012/2025' -> link do contrato no PNCP. */
export function linkContratoPncp(id: string): string | null {
  const m = /^(\d{14})-2-(\d+)\/(\d{4})$/.exec(id);
  return m ? `https://pncp.gov.br/app/contratos/${m[1]}/${m[3]}/${Number(m[2])}` : null;
}
