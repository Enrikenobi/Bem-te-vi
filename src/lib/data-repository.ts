import { sumSerieHistorica, type ApiDomainData } from "@/lib/api/adapters";
import { observaApi } from "@/lib/api/client";
import { setExercicio } from "@/lib/exercicio";
import { logApiDiagnostic, logApiErrorDiagnostic } from "@/lib/api/diagnostics";
import {
  getActiveDataSource,
  getApiDataSource,
  getApiFallbackDataSource,
  getObservaApiBaseUrl,
  getObservaDataSourceMode,
  mockDataSource,
  type ObservaDataSourceInfo,
} from "@/lib/data-source";
import {
  alertas,
  composicaoDespesas,
  composicaoReceitas,
  contratos,
  fontesDados,
  fpmSerie,
  getContratosMunicipais,
  getMunicipioDespesas,
  getMunicipioIndicadores,
  getMunicipioReceitas,
  getMunicipioSerieHistorica,
  indicadoresSocio,
  municipios,
  relatorios,
  serieReceitaDespesa,
} from "@/lib/observa-data";

export type ObservaRepositoryResult = {
  data: ApiDomainData;
  source: ObservaDataSourceInfo;
};

function byMunicipio<T extends { municipioId: string }>(
  rowsFactory: (municipioId: string) => T[],
): T[] {
  return municipios.flatMap((municipio) => rowsFactory(municipio.id));
}

export function getMockDomainData(): ApiDomainData {
  const seriesHistoricasMunicipais = byMunicipio(getMunicipioSerieHistorica);
  return {
    alertas,
    composicaoDespesas,
    composicaoReceitas,
    contratos,
    contratosMunicipais: getContratosMunicipais(),
    despesasMunicipais: byMunicipio(getMunicipioDespesas),
    fontesDados,
    fpmSerie,
    indicadoresMunicipais: byMunicipio(getMunicipioIndicadores),
    indicadoresSocio,
    metadata: {
      cobertura: mockDataSource.coverage,
      dataAtualizacao: mockDataSource.updatedAt,
    },
    municipios,
    receitasMunicipais: byMunicipio(getMunicipioReceitas),
    relatorios,
    serieReceitaDespesa,
    seriesHistoricasMunicipais,
    serieHistoricaNacional: sumSerieHistorica(seriesHistoricasMunicipais),
    municipiosSemDados: [],
  };
}

const snapshotPromises = new Map<number, Promise<ApiDomainData>>();

function loadApiSnapshot(exercicio: number | null) {
  const chave = exercicio ?? 0;
  let promise = snapshotPromises.get(chave);
  if (!promise) {
    promise = observaApi.getSnapshot(undefined, exercicio);
    snapshotPromises.set(chave, promise);
  }
  return promise;
}

export function resetObservaDomainDataCache() {
  snapshotPromises.clear();
}

/** `exercicio` nulo carrega o ano mais recente. */
export async function getObservaDomainData(
  exercicio: number | null = null,
): Promise<ObservaRepositoryResult> {
  const requestedMode = getObservaDataSourceMode();
  const apiBaseUrl = getObservaApiBaseUrl();

  if (requestedMode === "mock") {
    return {
      data: getMockDomainData(),
      source: getActiveDataSource(),
    };
  }

  if (!apiBaseUrl) {
    logApiDiagnostic("api_snapshot_fallback", {
      reason: "missing_api_url",
    });

    return {
      data: getMockDomainData(),
      source: getApiFallbackDataSource("API selecionada sem URL; usando mock"),
    };
  }

  const startedAt = performance.now();
  logApiDiagnostic("api_snapshot_load_started", { apiBaseUrl });

  try {
    const data = await loadApiSnapshot(exercicio);
    logApiDiagnostic("api_snapshot_load_succeeded", {
      apiBaseUrl,
      coverage: data.metadata.cobertura,
      elapsedMs: Math.round(performance.now() - startedAt),
    });

    return {
      data,
      source: getApiDataSource(
        data.metadata,
        data.municipios.some((municipio) => !municipio.codigoIbge),
      ),
    };
  } catch (error) {
    snapshotPromises.delete(exercicio ?? 0);
    logApiErrorDiagnostic("api_snapshot_load_failed", error, {
      apiBaseUrl,
      elapsedMs: Math.round(performance.now() - startedAt),
      reason: "api_load_failed",
    });

    // Exercício que deixou de ser publicado: volta para o mais recente em vez de cair no mock.
    if (exercicio) {
      setExercicio(null);
      return getObservaDomainData(null);
    }
    return {
      data: getMockDomainData(),
      source: getApiFallbackDataSource("Falha ao carregar API; usando mock"),
    };
  }
}

let cachedInitialDomainData: ObservaRepositoryResult | null = null;

export function getInitialObservaDomainData(): ObservaRepositoryResult {
  if (!cachedInitialDomainData) {
    cachedInitialDomainData = {
      data: getMockDomainData(),
      source: getActiveDataSource(),
    };
  }
  return cachedInitialDomainData;
}
