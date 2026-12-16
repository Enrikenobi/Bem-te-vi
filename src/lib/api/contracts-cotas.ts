import { z } from "zod";

// Gerado por etl/observa_etl/cotas.py (cota parlamentar da Câmara e do Senado):
// - {base}/cotas/resumo.json: totais e ranking por ano.
// - {base}/cotas/parlamentares/{casa}-{id}.json: gasto por tipo, fornecedores e sinais por ano.

export const casaSchema = z.enum(["camara", "senado"]);
export type Casa = z.infer<typeof casaSchema>;

// [casa, id, nome, partido, uf, total, notas, sinais]
const linhaRankingSchema = z.tuple([
  casaSchema,
  z.string(),
  z.string(),
  z.string().nullable(),
  z.string().nullable(),
  z.number(),
  z.number().int(),
  z.number().int(),
]);
export type LinhaRankingCota = z.infer<typeof linhaRankingSchema>;

const fonteSchema = z.object({ nome: z.string(), url: z.string() });

export const cotasResumoSchema = z.object({
  versao: z.literal(1),
  atualizado: z.string(),
  receita: z.string().nullable().optional(),
  fontes: z.object({ camara: fonteSchema, senado: fonteSchema }),
  anos: z.array(z.number().int()),
  totais: z.record(
    z.string(),
    z.object({
      camara: z.object({ total: z.number(), notas: z.number().int(), liderancas: z.number() }),
      senado: z.object({ total: z.number(), notas: z.number().int() }),
    }),
  ),
  ranking: z.record(z.string(), z.array(linhaRankingSchema)),
  regras: z.object({ vezesMediana: z.number(), acimaMedianaMin: z.number(), minPares: z.number() }),
});
export type CotasResumo = z.infer<typeof cotasResumoSchema>;

const notaSchema = z.object({
  data: z.string().optional(),
  tipo: z.string(),
  fornecedor: z.string().optional(),
  doc: z.string().optional(),
  numero: z.string().optional(),
  valor: z.number(),
  url: z.string().optional(),
});
export type NotaCota = z.infer<typeof notaSchema>;

const anoSchema = z.object({
  total: z.number(),
  notas: z.number().int(),
  // [tipo, total, notas]
  porTipo: z.array(z.tuple([z.string(), z.number(), z.number().int()])),
  fornecedores: z.array(
    z.object({
      nome: z.string(),
      doc: z.string(),
      total: z.number(),
      notas: z.number().int(),
      parte: z.number().nullable(),
    }),
  ),
  sinais: z.object({
    repetidas: z.object({
      quantidade: z.number().int(),
      valorExtra: z.number(),
      itens: z.array(z.array(notaSchema)),
    }),
    foraDoAr: z.object({
      quantidade: z.number().int(),
      valor: z.number(),
      itens: z.array(notaSchema.extend({ motivo: z.string() })),
    }),
    foraDaCurva: z.array(
      z.object({
        tipo: z.string(),
        total: z.number(),
        mediana: z.number(),
        vezes: z.number().nullable(),
        pares: z.number().int(),
        uf: z.string().nullable(),
      }),
    ),
  }),
});
export type AnoCota = z.infer<typeof anoSchema>;

export const cotaParlamentarSchema = z.object({
  versao: z.literal(1),
  casa: casaSchema,
  id: z.string(),
  nome: z.string(),
  partido: z.string().nullable(),
  uf: z.string().nullable(),
  fonte: z.string(),
  fonteUrl: z.string(),
  anos: z.record(z.string(), anoSchema),
});
export type CotaParlamentar = z.infer<typeof cotaParlamentarSchema>;

export const ROTULO_CASA: Record<Casa, string> = {
  camara: "Deputado(a) federal",
  senado: "Senador(a)",
};

export function linkOficial(casa: Casa, id: string): string {
  return casa === "camara"
    ? `https://www.camara.leg.br/deputados/${id}`
    : `https://www25.senado.leg.br/web/senadores/senador/-/perfil/${id}`;
}

export function formatCnpj(doc: string | undefined): string {
  const d = (doc ?? "").replace(/\D/g, "");
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  return d;
}
