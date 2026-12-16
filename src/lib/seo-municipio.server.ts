// Índice de cidades embutido no servidor: o título e a descrição de cada perfil saem no HTML
// que o Google lê, sem depender do navegador carregar os dados. O build roda depois de cada
// carga do ETL, então o texto acompanha o índice publicado.
import indiceRaw from "../../public/data/v2/indice.json?raw";

import { seoDoIndice, type SeoMunicipio } from "./seo-municipio";

let indice: Parameters<typeof seoDoIndice>[0] | null = null;

export function buscarSeoMunicipio(id: string): SeoMunicipio | null {
  if (!/^\d{7}$/.test(id)) return null;
  indice ??= JSON.parse(indiceRaw);
  return seoDoIndice(indice!, id);
}
