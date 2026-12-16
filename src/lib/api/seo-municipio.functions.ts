import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { buscarSeoMunicipio } from "../seo-municipio.server";

export const seoMunicipioFn = createServerFn({ method: "GET" })
  .inputValidator(z.object({ id: z.string().max(7) }))
  .handler(({ data }) => buscarSeoMunicipio(data.id));
