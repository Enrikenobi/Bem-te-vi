import { useQuery } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";

import {
  getGlobalAnalyticAlerts,
  getMunicipioAnalytics,
  getRegionalAnalytics,
  groupByMunicipio,
} from "@/lib/analytics";
import { observaApi, isLegacySnapshotUrl } from "@/lib/api/client";
import type { MunicipioDetalheData } from "@/lib/api/adapters";
import {
  getObservaApiBaseUrl,
  getObservaDataSourceMode,
  type ObservaDataSourceInfo,
} from "@/lib/data-source";
import {
  getInitialObservaDomainData,
  getObservaDomainData,
  resetObservaDomainDataCache,
  type ObservaRepositoryResult,
} from "@/lib/data-repository";
import { useExercicioSelecionado } from "@/lib/exercicio";
import { normalizeSearch } from "@/lib/observa-data";
import { getAnalyticReports } from "@/lib/reports";

type DataState<T> = {
  data: T;
  error: Error | null;
  isLoading: boolean;
  retry: () => void;
  source: ObservaDataSourceInfo;
  updatedAt: string;
};

function toError(error: unknown) {
  if (!error) return null;
  return error instanceof Error ? error : new Error("Falha ao carregar dados.");
}

const noopSubscribe = () => () => {};

// false no SSR e durante a hidratação, true depois. Evita que o snapshot já
// carregado no cliente divirja do HTML do servidor (que usa os dados iniciais).
function useIsHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

function useObservaDomainQuery({ maisRecente = false }: { maisRecente?: boolean } = {}) {
  const requestedMode = getObservaDataSourceMode();
  const apiBaseUrl = getObservaApiBaseUrl();
  const isHydrated = useIsHydrated();

  const selecionado = useExercicioSelecionado();
  // Contratos e outros dados que só existem no índice mais recente ignoram o seletor de ano.
  const exercicio = maisRecente ? null : selecionado;
  const query = useQuery({
    queryKey: ["observa-domain-data", requestedMode, apiBaseUrl ?? "", exercicio ?? 0],
    queryFn: () => getObservaDomainData(exercicio),
    initialData: getInitialObservaDomainData,
    // Os dados iniciais são o mock local: marcá-los como antigos força a busca
    // na API no primeiro render. Sem isso, o staleTime mantinha o mock por 5 min.
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60 * 1000,
  });

  const initial = useMemo(() => getInitialObservaDomainData(), []);
  const data = isHydrated ? query.data : initial;
  // Enquanto o snapshot não chega, as telas mostram o esqueleto de carregamento
  // em vez dos números do mock.
  const isLoading = query.isLoading || Boolean(data.source.isPending);
  return { ...query, data, isLoading };
}

function repositoryState<T>(
  repository: ObservaRepositoryResult,
  data: T,
  queryError: unknown,
  isLoading: boolean,
  retry: () => void,
): DataState<T> {
  return {
    data,
    error: toError(queryError),
    isLoading,
    retry,
    source: repository.source,
    updatedAt: repository.source.updatedAt,
  };
}

function filterMunicipiosData({
  municipios,
  porte,
  query,
  uf,
}: {
  municipios: ObservaRepositoryResult["data"]["municipios"];
  query?: string;
  uf?: string;
  porte?: string;
}) {
  const normalized = normalizeSearch(query ?? "");

  return municipios.filter((municipio) => {
    if (uf && uf !== "todas" && municipio.uf !== uf) return false;
    if (porte && porte !== "todos" && municipio.porte !== porte) return false;
    if (normalized && !normalizeSearch(municipio.nome).includes(normalized)) return false;
    return true;
  });
}

export function useMunicipiosData() {
  const query = useObservaDomainQuery();
  const retry = useObservaDataRetry(query.refetch);
  return useMemo(
    () =>
      repositoryState(query.data, query.data.data.municipios, query.error, query.isLoading, retry),
    [query.data, query.error, query.isLoading, retry],
  );
}

function useObservaDataRetry(refetch: () => void) {
  return useMemo(
    () => () => {
      resetObservaDomainDataCache();
      refetch();
    },
    [refetch],
  );
}

export function useMunicipiosIndexData({
  query,
  uf,
  porte,
}: {
  query: string;
  uf: string;
  porte: string;
}) {
  const queryResult = useObservaDomainQuery();
  const retry = useObservaDataRetry(queryResult.refetch);
  return useMemo(() => {
    const { municipios } = queryResult.data.data;
    const ufs = Array.from(new Set(municipios.map((municipio) => municipio.uf))).sort();
    return repositoryState(
      queryResult.data,
      {
        // Mais populosos primeiro: com 5.570 municípios, a ordem por código não ajuda ninguém.
        filtered: filterMunicipiosData({ municipios, query, uf, porte }).sort(
          (a, b) => b.populacao - a.populacao,
        ),
        municipios,
        ufs,
      },
      queryResult.error,
      queryResult.isLoading,
      retry,
    );
  }, [porte, query, queryResult.data, queryResult.error, queryResult.isLoading, retry, uf]);
}

function usesPerMunicipioFiles() {
  return (
    getObservaDataSourceMode() === "api" &&
    Boolean(getObservaApiBaseUrl()) &&
    !isLegacySnapshotUrl()
  );
}

// Série histórica e indicadores de um município. No formato v2 vêm do arquivo do
// município; no mock e no snapshot v1, das listas que já estão em memória.
export function useMunicipioDetalhe(id: string | null) {
  const domainQuery = useObservaDomainQuery();
  const fromFile = usesPerMunicipioFiles() && !domainQuery.data.source.isFallback;
  const enabled = Boolean(id) && fromFile;
  const query = useQuery({
    queryKey: ["observa-municipio-detalhe", getObservaApiBaseUrl() ?? "", id],
    queryFn: ({ signal }) => observaApi.getMunicipioDetalhe(id as string, { signal }),
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  return useMemo(() => {
    const empty = {
      indicadores: [],
      serieHistorica: [],
      contas: null,
      fontes: {},
      emendas: [],
      shows: null,
      saude: null,
      educacao: null,
      contratosPncp: null,
      pisos: null,
    } satisfies Pick<
      MunicipioDetalheData,
      "indicadores" | "serieHistorica" | "contas" | "fontes" | "emendas"
    > & { shows: null; saude: null; educacao: null; contratosPncp: null; pisos: null };
    const noRefetch = () => Promise.resolve();
    if (!id) return { ...empty, error: null, isLoading: false, refetch: noRefetch };
    if (!fromFile) {
      const domain = domainQuery.data.data;
      return {
        indicadores: domain.indicadoresMunicipais.filter((item) => item.municipioId === id),
        serieHistorica: domain.seriesHistoricasMunicipais.filter((item) => item.municipioId === id),
        contas: empty.contas,
        fontes: empty.fontes,
        emendas: empty.emendas,
        shows: null,
        saude: null,
        educacao: null,
        contratosPncp: null,
        pisos: null,
        error: null,
        isLoading: domainQuery.isLoading,
        refetch: noRefetch,
      };
    }
    return {
      indicadores: query.data?.indicadores ?? empty.indicadores,
      serieHistorica: query.data?.serieHistorica ?? empty.serieHistorica,
      contas: query.data?.contas ?? empty.contas,
      fontes: query.data?.fontes ?? empty.fontes,
      emendas: query.data?.emendas ?? empty.emendas,
      shows: query.data?.shows ?? null,
      saude: query.data?.saude ?? null,
      educacao: query.data?.educacao ?? null,
      contratosPncp: query.data?.contratosPncp ?? null,
      pisos: query.data?.pisos ?? null,
      error: toError(query.error),
      isLoading: query.isLoading,
    };
  }, [
    domainQuery.data,
    domainQuery.isLoading,
    fromFile,
    id,
    query.data,
    query.error,
    query.isLoading,
  ]);
}

// Série anual de receita, despesa, FPM e receita própria: soma nacional ("todos") ou
// de um município.
export function useSerieHistorica(municipioId: string) {
  const domainQuery = useObservaDomainQuery();
  const detalhe = useMunicipioDetalhe(municipioId === "todos" ? null : municipioId);
  return municipioId === "todos"
    ? domainQuery.data.data.serieHistoricaNacional
    : detalhe.serieHistorica;
}

export function useMunicipioProfileData(id: string) {
  const query = useObservaDomainQuery();
  const detalhe = useMunicipioDetalhe(id);
  const retryIndice = useObservaDataRetry(query.refetch);
  const detalheRefetch = detalhe.refetch;
  // Falha do arquivo do município aparece como erro (não como "sem dados") e o
  // "tentar de novo" busca o índice e o arquivo outra vez.
  const retry = useMemo(
    () => () => {
      retryIndice();
      void detalheRefetch?.();
    },
    [detalheRefetch, retryIndice],
  );
  const isLoading = query.isLoading || detalhe.isLoading;
  const error = query.error ?? detalhe.error;

  return useMemo(() => {
    const domain = query.data.data;
    const municipio = domain.municipios.find((item) => item.id === id) ?? null;
    const receitas = domain.receitasMunicipais.filter((item) => item.municipioId === id);

    if (!municipio) {
      return repositoryState(
        query.data,
        {
          analytics: null,
          contas: null,
          fontes: {},
          emendas: [],
          shows: null,
          saude: null,
          educacao: null,
          contratosPncp: null,
          pisos: null,
          contratos: [],
          despesas: [],
          indicadores: [],
          municipio,
          receitas: [],
          serieHistorica: [],
        },
        error,
        isLoading,
        retry,
      );
    }

    return repositoryState(
      query.data,
      {
        analytics: getMunicipioAnalytics(municipio, { receitas }),
        contas: detalhe.contas,
        fontes: detalhe.fontes,
        emendas: detalhe.emendas,
        shows: detalhe.shows,
        saude: detalhe.saude,
        educacao: detalhe.educacao,
        contratosPncp: detalhe.contratosPncp,
        pisos: detalhe.pisos,
        contratos: domain.contratosMunicipais.filter((item) => item.municipioId === id),
        despesas: domain.despesasMunicipais.filter((item) => item.municipioId === id),
        indicadores: detalhe.indicadores,
        municipio,
        receitas,
        serieHistorica: detalhe.serieHistorica,
      },
      error,
      isLoading,
      retry,
    );
  }, [detalhe, error, id, isLoading, query.data, retry]);
}

// Os 27 governos estaduais (estados.json). Só existe nos dados públicos v2.
export function useEstadosData() {
  const domainQuery = useObservaDomainQuery();
  const enabled = usesPerMunicipioFiles() && !domainQuery.data.source.isFallback;
  const query = useQuery({
    queryKey: ["observa-estados", getObservaApiBaseUrl() ?? ""],
    queryFn: ({ signal }) => observaApi.getEstados({ signal }),
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
  return {
    estados: query.data?.estados ?? [],
    anoBase: query.data?.anoBase ?? null,
    disponivel: enabled,
    error: toError(query.error),
    isLoading: domainQuery.isLoading || (enabled && query.isLoading),
    retry: () => void query.refetch(),
  };
}

// Quem mais recebe das prefeituras (contratos.json). Só existe depois da etapa de contratos do ETL.
export function useContratosNacionalData() {
  const domainQuery = useObservaDomainQuery();
  const enabled = usesPerMunicipioFiles() && !domainQuery.data.source.isFallback;
  const query = useQuery({
    queryKey: ["observa-contratos-nacional", getObservaApiBaseUrl() ?? ""],
    queryFn: ({ signal }) => observaApi.getContratosNacional({ signal }),
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: 0,
  });
  return {
    nacional: query.data ?? null,
    disponivel: enabled,
    error: toError(query.error),
    isLoading: domainQuery.isLoading || (enabled && query.isLoading),
    retry: () => void query.refetch(),
  };
}

// Prefeito, vereadores e custo da câmara (ETL politica). Só existe no formato v2.
export function usePoliticaMunicipio(id: string | null) {
  const domainQuery = useObservaDomainQuery();
  const enabled = Boolean(id) && usesPerMunicipioFiles() && !domainQuery.data.source.isFallback;
  const query = useQuery({
    queryKey: ["observa-politica", getObservaApiBaseUrl() ?? "", id],
    queryFn: ({ signal }) => observaApi.getPoliticaMunicipio(id as string, { signal }),
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
  return {
    data: query.data ?? null,
    disponivel: enabled,
    error: toError(query.error),
    isLoading: enabled && query.isLoading,
    retry: () => void query.refetch(),
  };
}

// Sinais de alerta dos contratos (ETL sinais). Cidade sem arquivo = sem sinais, sem erro na tela.
export function useSinaisMunicipio(id: string | null) {
  const domainQuery = useObservaDomainQuery();
  const enabled = Boolean(id) && usesPerMunicipioFiles() && !domainQuery.data.source.isFallback;
  const query = useQuery({
    queryKey: ["observa-sinais", getObservaApiBaseUrl() ?? "", id],
    queryFn: ({ signal }) => observaApi.getSinaisMunicipio(id as string, { signal }),
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: 0,
  });
  return { sinais: query.data ?? null };
}

// Fornecedores (Receita, CEIS/CNEP e TSE). Cidade sem arquivo = bloco não aparece.
export function useFornecedoresMunicipio(id: string | null) {
  const domainQuery = useObservaDomainQuery();
  const enabled = Boolean(id) && usesPerMunicipioFiles() && !domainQuery.data.source.isFallback;
  const query = useQuery({
    queryKey: ["observa-fornecedores", getObservaApiBaseUrl() ?? "", id],
    queryFn: ({ signal }) => observaApi.getFornecedoresMunicipio(id as string, { signal }),
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: 0,
  });
  return { fornecedores: query.data ?? null };
}

export function usePoliticaResumo() {
  const domainQuery = useObservaDomainQuery();
  const enabled = usesPerMunicipioFiles() && !domainQuery.data.source.isFallback;
  const query = useQuery({
    queryKey: ["observa-politica-resumo", getObservaApiBaseUrl() ?? ""],
    queryFn: ({ signal }) => observaApi.getPoliticaResumo({ signal }),
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
  return {
    data: query.data ?? null,
    disponivel: enabled,
    error: toError(query.error),
    isLoading: domainQuery.isLoading || (enabled && query.isLoading),
    retry: () => void query.refetch(),
  };
}

export function useDashboardData() {
  const query = useObservaDomainQuery();
  const retry = useObservaDataRetry(query.refetch);

  return useMemo(() => {
    const domain = query.data.data;
    const receitasByMunicipio = groupByMunicipio(domain.receitasMunicipais);
    const alertas = getGlobalAnalyticAlerts(domain.municipios, { receitasByMunicipio });
    const totalReceita = domain.municipios.reduce((sum, municipio) => sum + municipio.receita, 0);
    const totalDespesa = domain.municipios.reduce((sum, municipio) => sum + municipio.despesa, 0);
    const topReceitaPerCapita = [...domain.municipios]
      .sort((a, b) => b.receitaPerCapita - a.receitaPerCapita)
      .slice(0, 10);

    return repositoryState(
      query.data,
      {
        alertas,
        composicaoDespesas: domain.composicaoDespesas,
        municipios: domain.municipios,
        serieReceitaDespesa: domain.serieReceitaDespesa,
        topReceitaPerCapita,
        totalDespesa,
        totalReceita,
      },
      query.error,
      query.isLoading,
      retry,
    );
  }, [query.data, query.error, query.isLoading, retry]);
}

export function useAlertsData() {
  const query = useObservaDomainQuery();
  const retry = useObservaDataRetry(query.refetch);

  return useMemo(() => {
    const domain = query.data.data;
    return repositoryState(
      query.data,
      getGlobalAnalyticAlerts(domain.municipios, {
        receitasByMunicipio: groupByMunicipio(domain.receitasMunicipais),
      }),
      query.error,
      query.isLoading,
      retry,
    );
  }, [query.data, query.error, query.isLoading, retry]);
}

export function useRegionalAnalyticsData() {
  const query = useObservaDomainQuery();
  const retry = useObservaDataRetry(query.refetch);

  return useMemo(() => {
    const domain = query.data.data;
    return repositoryState(
      query.data,
      getRegionalAnalytics(domain.municipios, {
        receitasByMunicipio: groupByMunicipio(domain.receitasMunicipais),
      }),
      query.error,
      query.isLoading,
      retry,
    );
  }, [query.data, query.error, query.isLoading, retry]);
}

export function useReportsData() {
  const query = useObservaDomainQuery();
  const retry = useObservaDataRetry(query.refetch);

  return useMemo(
    () =>
      repositoryState(
        query.data,
        getAnalyticReports({
          contratosMunicipais: query.data.data.contratosMunicipais,
          despesasMunicipais: query.data.data.despesasMunicipais,
          fontesDados: query.data.data.fontesDados,
          municipios: query.data.data.municipios,
          receitasMunicipais: query.data.data.receitasMunicipais,
        }),
        query.error,
        query.isLoading,
        retry,
      ),
    [query.data, query.error, query.isLoading, retry],
  );
}

export function useContratosData() {
  const query = useObservaDomainQuery();
  const retry = useObservaDataRetry(query.refetch);

  return useMemo(
    () =>
      repositoryState(
        query.data,
        {
          contratos: query.data.data.contratosMunicipais,
          municipios: query.data.data.municipios,
        },
        query.error,
        query.isLoading,
        retry,
      ),
    [query.data, query.error, query.isLoading, retry],
  );
}

export function useMunicipalFinanceData(opcoes: { maisRecente?: boolean } = {}) {
  const query = useObservaDomainQuery(opcoes);
  const retry = useObservaDataRetry(query.refetch);

  return useMemo(
    () =>
      repositoryState(
        query.data,
        {
          contratosMunicipais: query.data.data.contratosMunicipais,
          despesasMunicipais: query.data.data.despesasMunicipais,
          municipios: query.data.data.municipios,
          receitasMunicipais: query.data.data.receitasMunicipais,
          seriesHistoricasMunicipais: query.data.data.seriesHistoricasMunicipais,
        },
        query.error,
        query.isLoading,
        retry,
      ),
    [query.data, query.error, query.isLoading, retry],
  );
}

// Receitas reais por município, para as telas que calculam analytics em lista.
export function useReceitasByMunicipio() {
  const query = useObservaDomainQuery();
  return useMemo(
    () => groupByMunicipio(query.data.data.receitasMunicipais),
    [query.data.data.receitasMunicipais],
  );
}

export function useObservaDataSource() {
  const query = useObservaDomainQuery();
  const retry = useObservaDataRetry(query.refetch);
  return { retry, source: query.data.source };
}

export function useIndicadoresSocioData() {
  const query = useObservaDomainQuery();
  return query.data.source.isPending ? [] : query.data.data.indicadoresSocio;
}

export function useFontesDadosData() {
  const query = useObservaDomainQuery();
  return query.data.source.isPending ? [] : query.data.data.fontesDados;
}

// Agregados por UF para o mapa por estado (mesma regra das regiões, agrupada por UF).
export function useStateAnalyticsData() {
  const query = useObservaDomainQuery();
  const retry = useObservaDataRetry(query.refetch);

  return useMemo(() => {
    const domain = query.data.data;
    const receitasByMunicipio = groupByMunicipio(domain.receitasMunicipais);
    const byUf = new Map<string, typeof domain.municipios>();
    domain.municipios.forEach((municipio) => {
      const list = byUf.get(municipio.uf) ?? [];
      list.push(municipio);
      byUf.set(municipio.uf, list);
    });
    const states = Array.from(byUf.entries()).map(([uf, list]) => ({
      uf,
      ...getRegionalAnalytics(list, { receitasByMunicipio })[0],
    }));
    return repositoryState(query.data, states, query.error, query.isLoading, retry);
  }, [query.data, query.error, query.isLoading, retry]);
}

// Emendas parlamentares por autor (ETL emendas, Portal da Transparência). Só no formato v2.
function useEmendasQuery<T>(key: unknown[], fn: (signal: AbortSignal) => Promise<T>, ativo = true) {
  const domainQuery = useObservaDomainQuery();
  const enabled = ativo && usesPerMunicipioFiles() && !domainQuery.data.source.isFallback;
  const query = useQuery({
    queryKey: ["observa-emendas", getObservaApiBaseUrl() ?? "", ...key],
    queryFn: ({ signal }) => fn(signal),
    enabled,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
  return {
    data: query.data ?? null,
    disponivel: enabled,
    error: toError(query.error),
    isLoading: domainQuery.isLoading || (enabled && query.isLoading),
    retry: () => void query.refetch(),
  };
}

export function useEmendasResumo() {
  return useEmendasQuery(["resumo"], (signal) => observaApi.getEmendasResumo({ signal }));
}

export function useEmendasMunicipio(id: string | null) {
  return useEmendasQuery(
    ["municipio", id],
    (signal) => observaApi.getEmendasMunicipio(id as string, { signal }),
    Boolean(id),
  );
}

export function useEmendasAutor(codigo: string | null) {
  return useEmendasQuery(
    ["autor", codigo],
    (signal) => observaApi.getEmendasAutor(codigo as string, { signal }),
    Boolean(codigo),
  );
}

export function useCotasResumo() {
  return useEmendasQuery(["cotas-resumo"], (signal) => observaApi.getCotasResumo({ signal }));
}

export function useCotaParlamentar(chave: string | null) {
  return useEmendasQuery(
    ["cotas-parlamentar", chave],
    (signal) => observaApi.getCotaParlamentar(chave as string, { signal }),
    Boolean(chave),
  );
}

export function useLimiteResumo() {
  return useEmendasQuery(["limite-resumo"], (signal) => observaApi.getLimiteResumo({ signal }));
}

export function useLimiteMunicipio(ibge: string | null) {
  return useEmendasQuery(
    ["limite-municipio", ibge],
    (signal) => observaApi.getLimiteMunicipio(ibge as string, { signal }),
    Boolean(ibge),
  );
}
