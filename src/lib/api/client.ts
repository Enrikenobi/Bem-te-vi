import {
  adaptApiSnapshot,
  adaptEstados,
  adaptIndiceV2,
  adaptMunicipioDetalhe,
} from "@/lib/api/adapters";
import {
  emendasAutorSchema,
  emendasMunicipioSchema,
  emendasResumoSchema,
} from "@/lib/api/contracts-emendas";
import { cotaParlamentarSchema, cotasResumoSchema } from "@/lib/api/contracts-cotas";
import { limiteMunicipioSchema, limiteResumoSchema } from "@/lib/api/contracts-limite";
import { politicaMunicipioSchema, politicaResumoSchema } from "@/lib/api/contracts-politica";
import { fornecedoresMunicipioSchema, sinaisMunicipioSchema } from "@/lib/api/contracts-sinais";
import { contratosNacionalSchema, showsRecentesSchema } from "@/lib/api/contracts-v2";
import { getObservaApiBaseUrl } from "@/lib/data-source";

type FetchOptions = {
  signal?: AbortSignal;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly payload: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function fetchJson(path: string, options: FetchOptions = {}) {
  const baseUrl = getObservaApiBaseUrl();
  if (!baseUrl) {
    throw new ApiError("VITE_OBSERVA_API_URL não configurada.", 0, null);
  }

  const response = await fetch(`${baseUrl}${path}`, {
    headers: { accept: "application/json" },
    signal: options.signal,
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError("Falha ao buscar dados públicos municipais.", response.status, payload);
  }

  return payload;
}

// Uma URL terminada em .json é o snapshot único v1 (ex.: /data/snapshot.json); uma
// pasta (ex.: /data/v2) tem o índice e um arquivo por município, gerados pelo ETL.
export function isLegacySnapshotUrl(url = getObservaApiBaseUrl()) {
  return Boolean(url?.endsWith(".json"));
}

export const observaApi = {
  // Sem exercício: índice do ano mais recente. Com exercício: indice-{ano}.json, gerado pelo ETL
  // para os anos anteriores com boa cobertura.
  async getSnapshot(options?: FetchOptions, exercicio?: number | null) {
    if (isLegacySnapshotUrl()) {
      return adaptApiSnapshot(await fetchJson("", options));
    }
    const arquivo = exercicio ? `/indice-${exercicio}.json` : "/indice.json";
    return adaptIndiceV2(await fetchJson(arquivo, options));
  },

  async getMunicipioDetalhe(codigoIbge: string, options?: FetchOptions) {
    if (!/^\d{7}$/.test(codigoIbge)) {
      throw new ApiError("Código IBGE inválido.", 400, null);
    }
    return adaptMunicipioDetalhe(await fetchJson(`/municipios/${codigoIbge}.json`, options));
  },
  async getEstados(options?: FetchOptions) {
    return adaptEstados(await fetchJson("/estados.json", options));
  },
  async getContratosNacional(options?: FetchOptions) {
    return contratosNacionalSchema.parse(await fetchJson("/contratos.json", options));
  },
  async getShowsRecentes(options?: FetchOptions) {
    return showsRecentesSchema.parse(await fetchJson("/shows-recentes.json", options));
  },
  async getPoliticaMunicipio(codigoIbge: string, options?: FetchOptions) {
    if (!/^\d{7}$/.test(codigoIbge)) {
      throw new ApiError("Código IBGE inválido.", 400, null);
    }
    return politicaMunicipioSchema.parse(
      await fetchJson(`/politica/municipios/${codigoIbge}.json`, options),
    );
  },
  async getSinaisMunicipio(codigoIbge: string, options?: FetchOptions) {
    if (!/^\d{7}$/.test(codigoIbge)) {
      throw new ApiError("Código IBGE inválido.", 400, null);
    }
    return sinaisMunicipioSchema.parse(
      await fetchJson(`/sinais/municipios/${codigoIbge}.json`, options),
    );
  },
  async getFornecedoresMunicipio(codigoIbge: string, options?: FetchOptions) {
    if (!/^\d{7}$/.test(codigoIbge)) {
      throw new ApiError("Código IBGE inválido.", 400, null);
    }
    return fornecedoresMunicipioSchema.parse(
      await fetchJson(`/sinais/fornecedores/municipios/${codigoIbge}.json`, options),
    );
  },
  async getPoliticaResumo(options?: FetchOptions) {
    return politicaResumoSchema.parse(await fetchJson("/politica/resumo.json", options));
  },
  async getEmendasResumo(options?: FetchOptions) {
    return emendasResumoSchema.parse(await fetchJson("/emendas/resumo.json", options));
  },
  // Cidade sem nenhuma emenda paga não tem arquivo: devolve null em vez de erro.
  async getEmendasMunicipio(codigoIbge: string, options?: FetchOptions) {
    if (!/^\d{7}$/.test(codigoIbge)) {
      throw new ApiError("Código IBGE inválido.", 400, null);
    }
    try {
      return emendasMunicipioSchema.parse(
        await fetchJson(`/emendas/municipios/${codigoIbge}.json`, options),
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  async getEmendasAutor(codigo: string, options?: FetchOptions) {
    if (!/^[\w-]+$/.test(codigo)) {
      throw new ApiError("Código de autor inválido.", 400, null);
    }
    return emendasAutorSchema.parse(await fetchJson(`/emendas/autores/${codigo}.json`, options));
  },
  async getCotasResumo(options?: FetchOptions) {
    return cotasResumoSchema.parse(await fetchJson("/cotas/resumo.json", options));
  },
  async getCotaParlamentar(chave: string, options?: FetchOptions) {
    if (!/^(camara|senado)-\d+$/.test(chave)) {
      throw new ApiError("Parlamentar inválido.", 400, null);
    }
    return cotaParlamentarSchema.parse(
      await fetchJson(`/cotas/parlamentares/${chave}.json`, options),
    );
  },
  async getLimiteResumo(options?: FetchOptions) {
    return limiteResumoSchema.parse(await fetchJson("/sinais/limite/resumo.json", options));
  },
  // Cidade sem caso não tem arquivo: devolve null em vez de erro.
  async getLimiteMunicipio(codigoIbge: string, options?: FetchOptions) {
    if (!/^\d{7}$/.test(codigoIbge)) {
      throw new ApiError("Código IBGE inválido.", 400, null);
    }
    try {
      return limiteMunicipioSchema.parse(
        await fetchJson(`/sinais/limite/municipios/${codigoIbge}.json`, options),
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
};
