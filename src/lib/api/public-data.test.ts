// Os arquivos de public/data/v2 são gerados pelo ETL em Python. Este teste garante que o que foi
// publicado continua passando nos schemas do site (um valor fora do enum derruba a página inteira).
import { existsSync, readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  emendasAutorSchema,
  emendasMunicipioSchema,
  emendasResumoSchema,
} from "@/lib/api/contracts-emendas";
import { cotaParlamentarSchema, cotasResumoSchema } from "@/lib/api/contracts-cotas";
import { limiteMunicipioSchema, limiteResumoSchema } from "@/lib/api/contracts-limite";
import {
  contratosNacionalSchema,
  indiceV2Schema,
  municipioDetalheSchema,
  showsRecentesSchema,
} from "@/lib/api/contracts-v2";

const pasta = "public/data/v2";
const ler = (f: string) => JSON.parse(readFileSync(`${pasta}/${f}`, "utf8"));

describe.runIf(existsSync(`${pasta}/indice.json`))("dados publicados", () => {
  it.each(readdirSync(pasta).filter((f) => /^indice(-\d{4})?\.json$/.test(f)))(
    "%s segue o schema",
    (f) => {
      const r = indiceV2Schema.safeParse(ler(f));
      expect(r.success ? [] : r.error.issues.slice(0, 3)).toEqual([]);
    },
  );

  it("amostra de municípios segue o schema", () => {
    const arquivos = readdirSync(`${pasta}/municipios`);
    for (const f of arquivos.filter((_, i) => i % 250 === 0)) {
      const r = municipioDetalheSchema.safeParse(ler(`municipios/${f}`));
      expect(r.success ? [] : [f, r.error.issues.slice(0, 3)]).toEqual([]);
    }
  });
});

describe.runIf(existsSync(`${pasta}/contratos.json`))("contratos publicados", () => {
  it("contratos.json segue o schema", () => {
    const r = contratosNacionalSchema.safeParse(ler("contratos.json"));
    expect(r.success ? [] : r.error.issues.slice(0, 3)).toEqual([]);
  });
});

describe.runIf(existsSync(`${pasta}/shows-recentes.json`))("shows recentes publicados", () => {
  it("shows-recentes.json segue o schema", () => {
    const r = showsRecentesSchema.safeParse(ler("shows-recentes.json"));
    expect(r.success ? [] : r.error.issues.slice(0, 3)).toEqual([]);
  });
});

describe.runIf(existsSync(`${pasta}/emendas/resumo.json`))("emendas publicadas", () => {
  it("resumo.json segue o schema", () => {
    const r = emendasResumoSchema.safeParse(ler("emendas/resumo.json"));
    expect(r.success ? [] : r.error.issues.slice(0, 3)).toEqual([]);
  });

  it("amostra de cidades e autores segue o schema", () => {
    for (const [dir, schema] of [
      ["municipios", emendasMunicipioSchema],
      ["autores", emendasAutorSchema],
    ] as const) {
      const arquivos = readdirSync(`${pasta}/emendas/${dir}`);
      for (const f of arquivos.filter((_, i) => i % 100 === 0)) {
        const r = schema.safeParse(ler(`emendas/${dir}/${f}`));
        expect(r.success ? [] : [f, r.error.issues.slice(0, 3)]).toEqual([]);
      }
    }
  });
});

describe.runIf(existsSync(`${pasta}/cotas/resumo.json`))("cota parlamentar publicada", () => {
  it("resumo.json segue o schema", () => {
    const r = cotasResumoSchema.safeParse(ler("cotas/resumo.json"));
    expect(r.success ? [] : r.error.issues.slice(0, 3)).toEqual([]);
  });

  it("amostra de parlamentares segue o schema", () => {
    const arquivos = readdirSync(`${pasta}/cotas/parlamentares`);
    for (const f of arquivos.filter((_, i) => i % 40 === 0)) {
      const r = cotaParlamentarSchema.safeParse(ler(`cotas/parlamentares/${f}`));
      expect(r.success ? [] : [f, r.error.issues.slice(0, 3)]).toEqual([]);
    }
  });
});

describe.runIf(existsSync(`${pasta}/sinais/limite/resumo.json`))(
  "limite de dispensa publicado",
  () => {
    it("resumo.json e amostra de cidades seguem o schema", () => {
      const r = limiteResumoSchema.safeParse(ler("sinais/limite/resumo.json"));
      expect(r.success ? [] : r.error.issues.slice(0, 3)).toEqual([]);
      const arquivos = readdirSync(`${pasta}/sinais/limite/municipios`);
      for (const f of arquivos.filter((_, i) => i % 25 === 0)) {
        const m = limiteMunicipioSchema.safeParse(ler(`sinais/limite/municipios/${f}`));
        expect(m.success ? [] : [f, m.error.issues.slice(0, 3)]).toEqual([]);
      }
    });
  },
);
