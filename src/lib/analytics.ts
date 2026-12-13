import { getMunicipioReceitas, type Municipio, type ReceitaMunicipal } from "@/lib/observa-data";

export type RiskLevel = "Saudável" | "Info" | "Atenção" | "Crítico";

export type AnalyticAlert = {
  id: string;
  title: string;
  description: string;
  level: RiskLevel;
  source: string;
};

export type GlobalAnalyticAlert = AnalyticAlert & {
  municipioId: string;
  municipio: string;
  uf: string;
  category: string;
  detectedAt: string;
};

// Nos municípios reais (com código IBGE), educação, saúde e infraestrutura ainda não têm fonte
// oficial: ficam null em vez de um número inventado, e o score inteiro também.
export type ScoreBreakdown = {
  educacao: number | null;
  saude: number | null;
  gestaoFiscal: number;
  infraestrutura: number | null;
  transparencia: number | null;
};

export type MunicipioAnalytics = {
  regiao: string;
  pib: number | null;
  pibPerCapita: number | null;
  receitaPropria: number;
  transferencias: number;
  fpm: number;
  despesaPerCapita: number;
  dependenciaFiscal: number;
  autossuficiencia: number;
  dependenciaFiscalLabel: string;
  autossuficienciaLabel: string;
  /** Sem fonte integrada ainda: null em vez de um número inventado. */
  ideb: number | null;
  idhm: number | null;
  /** DATASUS, últimos 3 anos consolidados (null sem dado). */
  mortalidadeInfantil: number | null;
  coberturaVacinal: number | null;
  /** null nos dados reais: o score depende de indicadores que ainda não têm fonte. */
  score: number | null;
  scoreBreakdown: ScoreBreakdown;
  alerts: AnalyticAlert[];
};

export type GeoMetricKey =
  | "score"
  | "dependenciaFiscal"
  | "autossuficiencia"
  | "educacao"
  | "saude"
  | "eficiencia"
  | "transparencia"
  | "alertas";

export type RegionalAnalytics = {
  regiao: string;
  municipios: number;
  score: number | null;
  dependenciaFiscal: number;
  autossuficiencia: number;
  educacao: number | null;
  saude: number | null;
  eficiencia: number | null;
  transparencia: number | null;
  alertas: number;
};

const ufRegiao: Record<string, string> = {
  AC: "Norte",
  AL: "Nordeste",
  AM: "Norte",
  AP: "Norte",
  BA: "Nordeste",
  CE: "Nordeste",
  DF: "Centro-Oeste",
  ES: "Sudeste",
  GO: "Centro-Oeste",
  MA: "Nordeste",
  MG: "Sudeste",
  MS: "Centro-Oeste",
  MT: "Centro-Oeste",
  PA: "Norte",
  PB: "Nordeste",
  PE: "Nordeste",
  PI: "Nordeste",
  PR: "Sul",
  RJ: "Sudeste",
  RN: "Nordeste",
  RO: "Norte",
  RR: "Norte",
  RS: "Sul",
  SC: "Sul",
  SE: "Nordeste",
  SP: "Sudeste",
  TO: "Norte",
};

// Agrupa linhas por município numa só passada. Com 5.569 municípios, filtrar a lista
// inteira para cada município (O(n²)) travava a tela por segundos.
export function groupByMunicipio<T extends { municipioId: string }>(rows: readonly T[]) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const current = map.get(row.municipioId);
    if (current) current.push(row);
    else map.set(row.municipioId, [row]);
  }
  return map;
}

type AnalyticsOptions = {
  receitas?: ReceitaMunicipal[];
  receitasByMunicipio?: Map<string, ReceitaMunicipal[]>;
};

// Valores neutros usados só no cálculo simulado do score quando o indicador
// ainda não tem fonte oficial (null no snapshot real).
const NEUTRAL_IDH = 0.7;
const NEUTRAL_SCORE = 60;

function averageOf(values: Array<number | null>) {
  const known = values.filter((value): value is number => value !== null);
  return known.length
    ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length)
    : null;
}

function clamp(value: number, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function seedFromId(id: string) {
  return Number(id) || id.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
}

function stableRatio(id: string, offset: number) {
  const value = Math.sin(seedFromId(id) + offset) * 10000;
  return value - Math.floor(value);
}

function classifyDependenciaFiscal(value: number) {
  if (value < 0.2) return "Muito Baixa";
  if (value < 0.4) return "Baixa";
  if (value < 0.6) return "Média";
  if (value < 0.8) return "Alta";
  return "Muito Alta";
}

function classifyAutossuficiencia(value: number) {
  if (value >= 0.7) return "Excelente";
  if (value >= 0.5) return "Boa";
  if (value >= 0.3) return "Regular";
  return "Crítica";
}

function buildAlerts(municipio: Municipio, analytics: Omit<MunicipioAnalytics, "alerts">) {
  const alerts: AnalyticAlert[] = [];

  if (municipio.despesa > municipio.receita) {
    alerts.push({
      id: `${municipio.id}-deficit`,
      title: "Despesa acima da receita",
      description: "A despesa estimada supera a receita total, exigindo análise fiscal detalhada.",
      level: "Crítico",
      source: "Regra fiscal: despesa / receita",
    });
  }

  if (analytics.dependenciaFiscal >= 0.8) {
    alerts.push({
      id: `${municipio.id}-fpm`,
      title: "Dependência fiscal muito alta",
      description: "FPM e transferências representam parcela crítica da receita municipal.",
      level: "Crítico",
      source: "Indicador de dependência fiscal",
    });
  } else if (analytics.dependenciaFiscal >= 0.6) {
    alerts.push({
      id: `${municipio.id}-fpm-atencao`,
      title: "Dependência fiscal alta",
      description: "O município depende fortemente de transferências para sustentar sua operação.",
      level: "Atenção",
      source: "Indicador de dependência fiscal",
    });
  }

  if (municipio.transparencia !== null && municipio.transparencia < 55) {
    alerts.push({
      id: `${municipio.id}-transparencia`,
      title: "Transparência abaixo do recomendado",
      description: municipio.codigoIbge
        ? "Parte das entregas obrigatórias ao SICONFI (RREO, RGF, DCA, MSC) atrasou ou faltou."
        : "O índice de transparência está em faixa baixa para fiscalização cidadã.",
      level: "Atenção",
      source: "Índice de transparência",
    });
  }

  if (
    municipio.eficiencia !== null &&
    municipio.eficiencia < 55 &&
    municipio.receitaPerCapita > 2500
  ) {
    alerts.push({
      id: `${municipio.id}-eficiencia`,
      title: "Receita per capita alta com baixa eficiência",
      description: "O município arrecada bem por habitante, mas apresenta eficiência reduzida.",
      level: "Atenção",
      source: "Regra analítica: receita per capita x eficiência",
    });
  }

  if (analytics.score !== null && analytics.score < 45) {
    alerts.push({
      id: `${municipio.id}-score`,
      title: "Score municipal crítico",
      description:
        "A combinação de indicadores fiscais e sociais coloca o município em faixa crítica.",
      level: "Crítico",
      source: "Score Municipal Bem-te-vi",
    });
  }

  return alerts;
}

function getReceitasForMunicipio(municipio: Municipio, options?: AnalyticsOptions) {
  const explicit = options?.receitas ?? options?.receitasByMunicipio?.get(municipio.id);
  if (explicit) return explicit;
  // Município do snapshot real: nunca completar com receitas do mock.
  return municipio.codigoIbge ? [] : getMunicipioReceitas(municipio.id);
}

export function getMunicipioAnalytics(
  municipio: Municipio,
  options?: AnalyticsOptions,
): MunicipioAnalytics {
  const fiscalPressure = municipio.despesa / Math.max(municipio.receita, 1);
  const receitas = getReceitasForMunicipio(municipio, options);
  // Snapshot real traz os valores declarados na DCA; o mock usa a estimativa residual.
  const transferencias =
    municipio.transferencias ??
    receitas
      .filter((receita) =>
        ["FPM", "Fundeb", "SUS", "Convênios", "Emendas"].includes(receita.origem),
      )
      .reduce((sum, receita) => sum + receita.valor, 0);
  const fpm = receitas.find((receita) => receita.origem === "FPM")?.valor ?? 0;
  const receitaPropria =
    municipio.receitaPropria ?? Math.max(0, municipio.receita - transferencias);
  // Município real (código IBGE): nada aqui pode sair de estimativa sintética. O que não tem
  // fonte oficial fica null e a tela mostra "sem dado". As estimativas valem só para o mock.
  const real = Boolean(municipio.codigoIbge);
  // Cidade real: dependência com a definição única do site (União + estado + Fundeb sobre a
  // receita total, do ETL) e arrecadação própria sem os limites de 8% e 92% da simulação.
  const transferRatio =
    real && municipio.dependencia != null
      ? clamp(municipio.dependencia / 100, 0, 1)
      : clamp(transferencias / Math.max(municipio.receita, 1), 0, 0.9);
  const receitaPropriaRatio = real
    ? clamp(receitaPropria / Math.max(municipio.receita, 1), 0, 1)
    : clamp(receitaPropria / Math.max(municipio.receita, 1), 0.08, 0.92);
  const gestaoFiscal = clamp(100 - Math.abs(1 - fiscalPressure) * 85 - transferRatio * 20);
  let pib: number | null;
  let pibPerCapita: number | null;
  let scoreBreakdown: ScoreBreakdown;
  let score: number | null;
  if (real) {
    pibPerCapita = municipio.pibPerCapita ?? null;
    pib = municipio.pib ?? null;
    scoreBreakdown = {
      educacao: null,
      saude: null,
      gestaoFiscal,
      infraestrutura: null,
      transparencia: municipio.transparencia,
    };
    score = null;
  } else {
    pibPerCapita =
      municipio.pibPerCapita ??
      Math.round(municipio.receitaPerCapita * (7 + stableRatio(municipio.id, 23) * 8));
    pib = municipio.pib ?? Math.round((pibPerCapita * municipio.populacao) / 1_000_000);
    const idh = municipio.idh ?? NEUTRAL_IDH;
    const eficiencia = municipio.eficiencia ?? NEUTRAL_SCORE;
    const educacao = clamp(idh * 100 + stableRatio(municipio.id, 31) * 8 - 4);
    const saude = clamp(72 + stableRatio(municipio.id, 37) * 20 - fiscalPressure * 8);
    const infraestrutura = clamp(45 + eficiencia * 0.45 + stableRatio(municipio.id, 41) * 15);
    const transparencia = municipio.transparencia ?? NEUTRAL_SCORE;
    scoreBreakdown = { educacao, saude, gestaoFiscal, infraestrutura, transparencia };
    score = Math.round(
      educacao * 0.3 +
        saude * 0.25 +
        gestaoFiscal * 0.2 +
        infraestrutura * 0.15 +
        transparencia * 0.1,
    );
  }

  const analyticsWithoutAlerts = {
    regiao: municipio.regiao ?? ufRegiao[municipio.uf] ?? "Não informada",
    pib,
    pibPerCapita,
    receitaPropria,
    transferencias,
    fpm,
    despesaPerCapita: Math.round((municipio.despesa * 1_000_000) / municipio.populacao),
    dependenciaFiscal: transferRatio,
    autossuficiencia: receitaPropriaRatio,
    dependenciaFiscalLabel: classifyDependenciaFiscal(transferRatio),
    autossuficienciaLabel: classifyAutossuficiencia(receitaPropriaRatio),
    ideb: null,
    idhm: municipio.idh,
    mortalidadeInfantil: municipio.mortInfantil ?? null,
    coberturaVacinal: null,
    score,
    scoreBreakdown,
  };

  return {
    ...analyticsWithoutAlerts,
    alerts: buildAlerts(municipio, analyticsWithoutAlerts),
  };
}

export function getScoreLabel(score: number) {
  if (score >= 80) return "Excelente";
  if (score >= 65) return "Bom";
  if (score >= 50) return "Regular";
  return "Crítico";
}

function alertCategory(source: string) {
  if (source.includes("dependência fiscal") || source.includes("despesa / receita"))
    return "Gestão Fiscal";
  if (source.includes("transparência")) return "Transparência";
  if (source.includes("eficiência")) return "Eficiência";
  if (source.includes("Score")) return "Score";
  return "Monitoramento";
}

function alertSeverityWeight(level: RiskLevel) {
  const weights: Record<RiskLevel, number> = {
    Crítico: 4,
    Atenção: 3,
    Info: 2,
    Saudável: 1,
  };
  return weights[level];
}

export function getGlobalAnalyticAlerts(municipios: Municipio[], options?: AnalyticsOptions) {
  return municipios
    .flatMap((municipio, municipioIndex) =>
      getMunicipioAnalytics(municipio, options).alerts.map((alert, alertIndex) => ({
        ...alert,
        municipioId: municipio.id,
        municipio: municipio.nome,
        uf: municipio.uf,
        category: alertCategory(alert.source),
        detectedAt: `2025-05-${String(28 - ((municipioIndex + alertIndex) % 18)).padStart(2, "0")}`,
      })),
    )
    .sort((a, b) => {
      const severityDiff = alertSeverityWeight(b.level) - alertSeverityWeight(a.level);
      if (severityDiff !== 0) return severityDiff;
      return b.detectedAt.localeCompare(a.detectedAt);
    });
}

export function getRegionalAnalytics(
  municipios: Municipio[],
  options?: AnalyticsOptions,
): RegionalAnalytics[] {
  const groups = new Map<string, Array<{ municipio: Municipio; analytics: MunicipioAnalytics }>>();

  municipios.forEach((municipio) => {
    const analytics = getMunicipioAnalytics(municipio, options);
    const current = groups.get(analytics.regiao) ?? [];
    current.push({ municipio, analytics });
    groups.set(analytics.regiao, current);
  });

  return Array.from(groups.entries())
    .map(([regiao, rows]) => {
      const count = rows.length || 1;
      return {
        regiao,
        municipios: rows.length,
        score: averageOf(rows.map((row) => row.analytics.score)),
        dependenciaFiscal:
          rows.reduce((sum, row) => sum + row.analytics.dependenciaFiscal, 0) / count,
        autossuficiencia:
          rows.reduce((sum, row) => sum + row.analytics.autossuficiencia, 0) / count,
        educacao: averageOf(rows.map((row) => row.analytics.scoreBreakdown.educacao)),
        saude: averageOf(rows.map((row) => row.analytics.scoreBreakdown.saude)),
        eficiencia: averageOf(rows.map((row) => row.municipio.eficiencia)),
        transparencia: averageOf(rows.map((row) => row.municipio.transparencia)),
        alertas: rows.reduce((sum, row) => sum + row.analytics.alerts.length, 0),
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.regiao.localeCompare(b.regiao));
}

// null quando nenhum município da região tem o indicador (ex.: eficiência no snapshot real).
export function getRegionalMetricValue(region: RegionalAnalytics, metric: GeoMetricKey) {
  if (metric === "dependenciaFiscal") return Math.round(region.dependenciaFiscal * 100);
  if (metric === "autossuficiencia") return Math.round(region.autossuficiencia * 100);
  return region[metric];
}
