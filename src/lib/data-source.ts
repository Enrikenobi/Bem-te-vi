import type { SnapshotMetadata } from "@/lib/api/contracts";

export type ObservaDataSourceMode = "mock" | "api";

export type ObservaDataSourceInfo = {
  coverage: SnapshotMetadata["cobertura"];
  kind: "mock" | "api" | "api-fallback";
  label: string;
  updatedAt: string;
  requestedMode: ObservaDataSourceMode;
  apiBaseUrl?: string;
  isFallback: boolean;
  // true quando algum município não tem código IBGE (snapshot de teste da API): para esses o
  // analytics ainda estima score e indicadores, então o aviso precisa continuar.
  hasEstimates?: boolean;
  // Preenchidos quando o snapshot vem do ETL de dados públicos.
  simulatedFields?: string[];
  fiscalYear?: number;
  fiscalYears?: number[];
  // true enquanto a API/snapshot configurado ainda não carregou (SSR e 1º render).
  isPending?: boolean;
};

export const mockDataSource = {
  coverage: "Completa",
  kind: "mock",
  label: "Dados fictícios para demonstração",
  updatedAt: "2026-06-02",
} as const;

function normalizeDataSourceMode(value: string | undefined): ObservaDataSourceMode {
  return value?.toLowerCase() === "api" ? "api" : "mock";
}

export function getObservaDataSourceMode(): ObservaDataSourceMode {
  return normalizeDataSourceMode(import.meta.env.VITE_OBSERVA_DATA_SOURCE);
}

export function getObservaApiBaseUrl() {
  return import.meta.env.VITE_OBSERVA_API_URL?.replace(/\/$/, "");
}

export function getApiDataSource(
  metadata: SnapshotMetadata,
  hasEstimates = false,
): ObservaDataSourceInfo {
  return {
    hasEstimates,
    coverage: metadata.cobertura,
    kind: "api",
    label: metadata.fontes?.length ? "Dados públicos oficiais" : "API Bem-te-vi",
    updatedAt: metadata.dataAtualizacao,
    requestedMode: "api",
    apiBaseUrl: getObservaApiBaseUrl(),
    isFallback: false,
    simulatedFields: metadata.camposSimulados,
    fiscalYear: metadata.exercicioFiscal,
    fiscalYears: metadata.exercicios,
  };
}

export function getApiFallbackDataSource(label: string): ObservaDataSourceInfo {
  return {
    coverage: mockDataSource.coverage,
    kind: "api-fallback",
    label,
    updatedAt: mockDataSource.updatedAt,
    requestedMode: "api",
    apiBaseUrl: getObservaApiBaseUrl(),
    isFallback: true,
  };
}

export function getActiveDataSource(): ObservaDataSourceInfo {
  const requestedMode = getObservaDataSourceMode();
  const apiBaseUrl = getObservaApiBaseUrl();

  if (requestedMode === "api") {
    if (apiBaseUrl) {
      return {
        ...getApiFallbackDataSource("Carregando dados públicos oficiais"),
        isPending: true,
      };
    }
    return getApiFallbackDataSource("API selecionada sem URL; usando mock");
  }

  return {
    coverage: mockDataSource.coverage,
    kind: "mock",
    label: mockDataSource.label,
    updatedAt: mockDataSource.updatedAt,
    requestedMode,
    isFallback: false,
  };
}
