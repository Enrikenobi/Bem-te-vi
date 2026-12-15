import type { Pisos } from "@/lib/api/contracts-v2";
import { inteirosQueSomam } from "@/lib/contas";

/** Áreas da despesa (funções do balanço) com uma explicação curta de cada uma. */
export const AREAS_DESPESA: { chave: string; rotulo: string; detalhe: string }[] = [
  { chave: "Educação", rotulo: "Educação", detalhe: "escolas, creches, merenda e professores" },
  { chave: "Saúde", rotulo: "Saúde", detalhe: "postos, hospitais, remédios e equipes" },
  {
    chave: "Previdência",
    rotulo: "Aposentadorias",
    detalhe: "aposentadorias e pensões dos servidores",
  },
  {
    chave: "Dívida e encargos",
    rotulo: "Dívida e encargos",
    detalhe: "juros e parcelas da dívida, precatórios e repasses a outros governos",
  },
  {
    chave: "Administração",
    rotulo: "Administração",
    detalhe: "gabinete, secretarias de apoio, prédios e sistemas",
  },
  {
    chave: "Segurança pública",
    rotulo: "Segurança pública",
    detalhe: "polícia e bombeiros (estados) ou guarda municipal",
  },
  {
    chave: "Assistência Social",
    rotulo: "Assistência social",
    detalhe: "CRAS, abrigos e programas sociais",
  },
  {
    chave: "Infraestrutura",
    rotulo: "Cidade e saneamento",
    detalhe: "urbanismo, habitação e saneamento",
  },
  { chave: "Transporte", rotulo: "Transporte", detalhe: "estradas, ônibus e trânsito" },
  { chave: "Cultura", rotulo: "Cultura", detalhe: "eventos, festas, museus e bibliotecas" },
  {
    chave: "Outras",
    rotulo: "Outras áreas",
    detalhe: "câmara ou assembleia, Justiça, agricultura, esporte, meio ambiente e o resto",
  },
];

export type AreaParte = (typeof AREAS_DESPESA)[number] & {
  valor: number;
  reais: number;
};

/**
 * "Para onde vai cada R$ 100": divide a despesa empenhada por área em inteiros que somam R$ 100.
 * Área sem lançamento no balanço fica de fora. Sem a divisão nova (balanço antigo, sem previdência
 * nem dívida), devolve as áreas que existirem; "Outras" absorve o resto, como no balanço.
 */
export function paraOndeVai(funcoes: Record<string, number>): AreaParte[] {
  const valores = AREAS_DESPESA.map((a) => Math.max(0, funcoes[a.chave] ?? 0));
  const inteiros = inteirosQueSomam(valores);
  return AREAS_DESPESA.map((a, i) => ({ ...a, valor: valores[i], reais: inteiros[i] }))
    .filter((p) => p.valor > 0)
    .sort((a, b) => (a.chave === "Outras" ? 1 : b.chave === "Outras" ? -1 : b.valor - a.valor));
}

/** O balanço já separa previdência e dívida de "Outras"? (ETL a partir de dez/2026.) */
export function temDivisaoNova(funcoes: Record<string, number>): boolean {
  return ["Previdência", "Dívida e encargos", "Segurança pública"].some((k) => k in funcoes);
}

export type PisoChave = "educacao" | "fundeb" | "saude";

export const PISOS_ROTULOS: Record<PisoChave, { titulo: string; base: string }> = {
  educacao: {
    titulo: "Educação",
    base: "dos impostos e transferências de impostos",
  },
  fundeb: {
    titulo: "FUNDEB em salários",
    base: "do dinheiro do FUNDEB, para pagar professores e profissionais da educação",
  },
  saude: {
    titulo: "Saúde",
    base: "dos impostos e transferências de impostos",
  },
};

export type PisoLinha = {
  chave: PisoChave;
  titulo: string;
  base: string;
  aplicado: number;
  minimo: number;
  valor?: number;
  cumpriu: boolean;
};

export function linhasPisos(pisos: Pisos | null | undefined): PisoLinha[] {
  if (!pisos) return [];
  return (["educacao", "fundeb", "saude"] as const).flatMap((chave) => {
    const item = pisos[chave];
    if (!item) return [];
    return [{ chave, ...PISOS_ROTULOS[chave], ...item, cumpriu: item.aplicado >= item.minimo }];
  });
}

/** Pisos da Constituição para municípios, usados nas contagens do índice. */
export const PISOS_MUNICIPIO: Record<PisoChave, number> = { educacao: 25, fundeb: 70, saude: 15 };

const CAMPO: Record<PisoChave, "educacaoPct" | "fundebPct" | "saudePct"> = {
  educacao: "educacaoPct",
  fundeb: "fundebPct",
  saude: "saudePct",
};

type ComPisos = {
  educacaoPct?: number | null;
  fundebPct?: number | null;
  saudePct?: number | null;
};

export function pctPiso(m: ComPisos, chave: PisoChave): number | null {
  return m[CAMPO[chave]] ?? null;
}

/** Quantas cidades têm o dado e quantas declararam menos que o piso, em cada item. */
export function contagemPisos<T extends ComPisos>(municipios: T[]) {
  const comDado = municipios.filter((m) =>
    (["educacao", "fundeb", "saude"] as const).some((k) => pctPiso(m, k) != null),
  );
  const abaixo = (chave: PisoChave) =>
    comDado.filter((m) => {
      const v = pctPiso(m, chave);
      return v != null && v < PISOS_MUNICIPIO[chave];
    });
  return {
    comDado: comDado.length,
    educacao: abaixo("educacao"),
    fundeb: abaixo("fundeb"),
    saude: abaixo("saude"),
  };
}

export const formatPct = (v: number) =>
  `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
