import { z } from "zod";

export const municipioSchema = z.object({
  id: z.string(),
  nome: z.string(),
  uf: z.string().length(2),
  populacao: z.number().int().nonnegative(),
  // null quando ainda não há fonte oficial integrada para o indicador.
  idh: z.number().min(0).max(1).nullable(),
  receita: z.number().nonnegative(),
  despesa: z.number().nonnegative(),
  receitaPerCapita: z.number().nonnegative(),
  porte: z.enum(["Pequeno", "Médio", "Grande", "Metrópole"]),
  status: z.enum(["Saudável", "Atenção", "Crítico"]),
  transparencia: z.number().min(0).max(100).nullable(),
  eficiencia: z.number().min(0).max(100).nullable(),
  // Campos preenchidos pelo ETL de dados públicos (opcionais no mock).
  codigoIbge: z.string().length(7).optional(),
  regiao: z.string().optional(),
  populacaoAno: z.number().int().nullable().optional(),
  exercicio: z.number().int().optional(),
  pib: z.number().nonnegative().optional(),
  pibPerCapita: z.number().nonnegative().optional(),
  pibAno: z.number().int().nullable().optional(),
  populacaoPibAno: z.number().int().optional(),
  receitaPropria: z.number().nonnegative().optional(),
  transferencias: z.number().nonnegative().optional(),
});

export const alertaSchema = z.object({
  id: z.string(),
  municipio: z.string(),
  uf: z.string().length(2),
  titulo: z.string(),
  descricao: z.string(),
  severidade: z.enum(["Crítico", "Atenção", "Info"]),
  data: z.string(),
  categoria: z.string(),
});

export const contratoSchema = z.object({
  id: z.string(),
  fornecedor: z.string(),
  objeto: z.string(),
  municipio: z.string(),
  uf: z.string().length(2),
  valor: z.number().nonnegative(),
  inicio: z.string(),
  fim: z.string(),
  modalidade: z.string(),
  status: z.enum(["Vigente", "Encerrado", "Suspenso"]),
});

export const categoriaValorSchema = z.object({
  categoria: z.string(),
  valor: z.number(),
});

export const serieReceitaDespesaSchema = z.object({
  mes: z.string(),
  receita: z.number(),
  despesa: z.number(),
});

export const fpmSerieSchema = z.object({
  mes: z.string(),
  fpm: z.number(),
  fpmAjustado: z.number(),
});

export const indicadorSocioSchema = z.object({
  nome: z.string(),
  valor: z.string(),
  delta: z.string(),
  descricao: z.string(),
});

export const relatorioSchema = z.object({
  id: z.string(),
  titulo: z.string(),
  descricao: z.string(),
  paginas: z.number().int().positive(),
  atualizado: z.string(),
});

export const fonteDadosSchema = z.object({
  id: z.string(),
  nome: z.string(),
  orgao: z.string(),
  periodicidade: z.enum(["Semanal", "Mensal", "Bimestral", "Quadrimestral", "Anual", "Bienal"]),
  ultimaAtualizacao: z.string(),
});

export const receitaMunicipalSchema = z.object({
  municipioId: z.string(),
  exercicio: z.number().int(),
  origem: z.enum([
    "FPM",
    "ICMS",
    "IPTU",
    "ISS",
    "Fundeb",
    "SUS",
    "Convênios",
    "Emendas",
    "Royalties",
    "Outras",
  ]),
  valor: z.number().nonnegative(),
  fonteId: z.string(),
});

export const despesaMunicipalSchema = z.object({
  municipioId: z.string(),
  exercicio: z.number().int(),
  funcao: z.enum([
    "Educação",
    "Saúde",
    "Pessoal",
    "Infraestrutura",
    "Administração",
    "Transporte",
    "Cultura",
    "Assistência Social",
    "Outras",
  ]),
  valor: z.number().nonnegative(),
  fonteId: z.string(),
});

export const contratoMunicipalSchema = contratoSchema.extend({
  municipioId: z.string(),
  fornecedorDocumento: z.string(),
  categoria: z.string(),
  riscoConcentracao: z.enum(["Baixo", "Médio", "Alto"]),
  fonteId: z.string(),
});

export const indicadorMunicipalSchema = z.object({
  municipioId: z.string(),
  exercicio: z.number().int(),
  categoria: z.enum(["Educação", "Saúde", "Fiscal", "Transparência", "Economia"]),
  nome: z.string(),
  valor: z.number(),
  unidade: z.string(),
  fonteId: z.string(),
});

export const serieHistoricaMunicipalSchema = z.object({
  municipioId: z.string(),
  exercicio: z.number().int(),
  receita: z.number().nonnegative(),
  despesa: z.number().nonnegative(),
  fpm: z.number().nonnegative(),
  receitaPropria: z.number().nonnegative(),
  // Ausente nos dados reais: o score ainda é um cálculo simulado.
  score: z.number().min(0).max(100).optional(),
});

export const snapshotMetadataSchema = z.object({
  dataAtualizacao: z.string(),
  cobertura: z.enum(["Completa", "Parcial", "Desatualizada", "Fontes Insuficientes"]),
  geradoEm: z.string().optional(),
  exercicioFiscal: z.number().int().optional(),
  // Exercícios com índice publicado, do mais recente ao mais antigo (filtro do topo).
  exercicios: z.array(z.number().int()).optional(),
  fontes: z.array(z.string()).optional(),
  // Indicadores exibidos que ainda não vêm de fonte oficial.
  camposSimulados: z.array(z.string()).optional(),
});

export type SnapshotMetadata = z.infer<typeof snapshotMetadataSchema>;

export const observaSnapshotSchema = z.object({
  municipios: z.array(municipioSchema),
  alertas: z.array(alertaSchema),
  contratos: z.array(contratoSchema),
  serieReceitaDespesa: z.array(serieReceitaDespesaSchema),
  composicaoDespesas: z.array(categoriaValorSchema),
  composicaoReceitas: z.array(categoriaValorSchema),
  fpmSerie: z.array(fpmSerieSchema),
  indicadoresSocio: z.array(indicadorSocioSchema),
  relatorios: z.array(relatorioSchema),
  fontesDados: z.array(fonteDadosSchema).optional(),
  receitasMunicipais: z.array(receitaMunicipalSchema).optional(),
  despesasMunicipais: z.array(despesaMunicipalSchema).optional(),
  contratosMunicipais: z.array(contratoMunicipalSchema).optional(),
  indicadoresMunicipais: z.array(indicadorMunicipalSchema).optional(),
  seriesHistoricasMunicipais: z.array(serieHistoricaMunicipalSchema).optional(),
  metadata: snapshotMetadataSchema,
});

export type ObservaSnapshot = z.infer<typeof observaSnapshotSchema>;
