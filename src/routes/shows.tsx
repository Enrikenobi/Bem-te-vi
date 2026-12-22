import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Info, Music, Ticket, Users } from "lucide-react";

import { ShowsRecentes } from "@/components/contas/shows-recentes";
import { TabelaMunicipios, type ColunaMunicipio } from "@/components/contas/tabela-municipios";
import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { SectionHeading } from "@/components/section-heading";
import { SegmentedControl } from "@/components/segmented-control";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMunicipalFinanceData, useObservaDataSource } from "@/hooks/use-observa-data";
import { formatNum, formatReais } from "@/lib/format";
import type { Municipio } from "@/lib/observa-data";
import {
  funcoesAbaixoDeShows,
  pesoNaSaude,
  resumoShows,
  showsPorHabitante,
  temShows,
} from "@/lib/shows";

export const Route = createFileRoute("/shows")({
  head: () => ({
    meta: [
      { title: "Quanto as prefeituras gastam com shows — Bem-te-vi" },
      {
        name: "description",
        content:
          "Contratações de shows e artistas publicadas pelas prefeituras no PNCP, comparadas com o gasto em saúde, educação, assistência social e cultura.",
      },
    ],
  }),
  component: ShowsPage,
});

type Lista = "total" | "habitante" | "comparacao";

const mi = (v: number) => formatReais(v * 1e6);
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

function ShowsPage() {
  const { data, error, isLoading, retry, source } = useMunicipalFinanceData();
  const { source: fonte } = useObservaDataSource();
  const [lista, setLista] = useState<Lista>("comparacao");
  const [uf, setUf] = useState("todas");
  const temDados = fonte.kind === "api" && data.municipios.some((m) => m.shows != null);

  const despesas = useMemo(() => {
    const map = new Map<string, Record<string, number>>();
    for (const d of data.despesasMunicipais) {
      const atual = map.get(d.municipioId) ?? {};
      atual[d.funcao] = d.valor;
      map.set(d.municipioId, atual);
    }
    return map;
  }, [data.despesasMunicipais]);

  const comShows = useMemo(() => data.municipios.filter(temShows), [data.municipios]);
  const ufs = useMemo(() => Array.from(new Set(comShows.map((m) => m.uf))).sort(), [comShows]);
  const recorte = useMemo(
    () => (uf === "todas" ? comShows : comShows.filter((m) => m.uf === uf)),
    [comShows, uf],
  );
  const resumo = useMemo(() => resumoShows(recorte), [recorte]);
  const abaixo = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const m of recorte) {
      const f = funcoesAbaixoDeShows(m.shows ?? 0, despesas.get(m.id) ?? {});
      if (f.length) map.set(m.id, f);
    }
    return map;
  }, [despesas, recorte]);
  const peso = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of recorte) {
      const p = pesoNaSaude(m.shows ?? 0, despesas.get(m.id) ?? {});
      if (p !== null) map.set(m.id, p);
    }
    return map;
  }, [despesas, recorte]);
  const acimaDaAssistencia = useMemo(
    () => [...abaixo.values()].filter((f) => f.includes("Assistência Social")).length,
    [abaixo],
  );

  const colunasBase: ColunaMunicipio[] = [
    {
      titulo: "Shows no ano",
      alinhar: "direita",
      num: (m) => m.shows ?? null,
      valor: (m) => mi(m.shows ?? 0),
    },
    {
      titulo: "Contratos",
      alinhar: "direita",
      num: (m) => m.showsQtd ?? null,
      valor: (m) => formatNum(m.showsQtd ?? 0),
    },
  ];
  const listas: Record<
    Lista,
    { rotulo: string; explicacao: string; linhas: Municipio[]; colunas: ColunaMunicipio[] }
  > = {
    comparacao: {
      rotulo: "Comparado com saúde",
      explicacao:
        "Quanto os shows do ano representam do que a prefeitura gastou com saúde (despesa empenhada na DCA). A última coluna mostra as áreas inteiras do orçamento que custaram menos do que a festa.",
      linhas: recorte
        .filter((m) => peso.has(m.id))
        .sort((a, b) => (peso.get(b.id) ?? 0) - (peso.get(a.id) ?? 0)),
      colunas: [
        colunasBase[0],
        {
          titulo: "Shows / saúde",
          alinhar: "direita",
          num: (m) => peso.get(m.id) ?? null,
          valor: (m) => pct(peso.get(m.id) ?? 0),
        },
        { titulo: "Gastou menos com", valor: (m) => abaixo.get(m.id)?.join(", ") ?? "—" },
      ],
    },
    total: {
      rotulo: "Maior gasto",
      explicacao: "Soma das contratações de shows e artistas publicadas no PNCP no ano.",
      linhas: [...recorte].sort((a, b) => (b.shows ?? 0) - (a.shows ?? 0)),
      colunas: [
        ...colunasBase,
        {
          titulo: "Por habitante",
          alinhar: "direita",
          num: (m) => showsPorHabitante(m),
          valor: (m) => formatReais(showsPorHabitante(m)),
        },
      ],
    },
    habitante: {
      rotulo: "Por habitante",
      explicacao:
        "Gasto com shows dividido pela população: mostra o peso da festa no bolso de cada morador.",
      linhas: [...recorte].sort((a, b) => showsPorHabitante(b) - showsPorHabitante(a)),
      colunas: [
        {
          titulo: "Por habitante",
          alinhar: "direita",
          num: (m) => showsPorHabitante(m),
          valor: (m) => formatReais(showsPorHabitante(m)),
        },
        ...colunasBase,
      ],
    },
  };
  const atual = listas[lista];
  const ano = source.fiscalYear;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Quanto as prefeituras gastam com shows"
        description="Contratações de artistas publicadas no Portal Nacional de Contratações Públicas, comparadas com o gasto em cada área do orçamento."
      />
      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={8} />}
      {error && (
        <ErrorState
          title="Falha ao carregar"
          description="Não foi possível carregar os dados."
          onRetry={retry}
        />
      )}
      {!isLoading && !error && !temDados && (
        <EmptyState
          title="Contratos de shows ainda não publicados"
          description="Eles chegam na próxima atualização da base pública."
        />
      )}

      {!isLoading && !error && temDados && (
        <>
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <p className="flex gap-2 text-sm text-muted-foreground">
              <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              Só entram contratos que a prefeitura publicou no PNCP. Cidades com até 20 mil
              habitantes têm até 2027 para publicar tudo lá, então o total real é maior. Contratos
              acima de R$ 5 milhões ficam fora da soma: quase sempre o valor foi digitado errado.
            </p>
            <Select value={uf} onValueChange={setUf}>
              <SelectTrigger className="h-10 w-full md:h-9 md:w-44" aria-label="Filtrar por estado">
                <SelectValue placeholder="UF" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Brasil inteiro</SelectItem>
                {ufs.map((u) => (
                  <SelectItem key={u} value={u}>
                    {u}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Card>

          <ShowsRecentes key={uf} uf={uf === "todas" ? null : uf} />

          <SectionHeading
            title={`O ano fechado${ano ? ` de ${ano}` : ""}`}
            description="Soma dos shows do ano, comparada com o que a prefeitura gastou em cada área."
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KpiCard
              label={`Gasto com shows${ano ? ` em ${ano}` : ""}`}
              value={mi(resumo.total)}
              hint={`${formatNum(resumo.quantidade)} contratações`}
              icon={Music}
            />
            <KpiCard
              label="Prefeituras que publicaram shows"
              value={formatNum(resumo.cidades)}
              icon={Ticket}
            />
            <KpiCard
              label="Gastaram mais com show do que com assistência social"
              value={formatNum(acimaDaAssistencia)}
              hint={`${formatNum(abaixo.size)} passaram de assistência social ou do orçamento inteiro de cultura`}
              icon={Users}
            />
          </div>

          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel="Escolha a lista"
              value={lista}
              onChange={setLista}
              options={(Object.keys(listas) as Lista[]).map((k) => ({
                value: k,
                label: listas[k].rotulo,
              }))}
              className="self-start"
            />
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              {atual.explicacao}
            </p>
            <TabelaMunicipios
              key={`${lista}-${uf}`}
              linhas={atual.linhas}
              colunas={atual.colunas}
            />
          </div>
        </>
      )}
    </div>
  );
}
