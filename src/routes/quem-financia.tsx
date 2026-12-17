import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Gift, HandCoins, Landmark } from "lucide-react";

import { BarList } from "@/components/charts/bar-list";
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
import { useMunicipiosData } from "@/hooks/use-observa-data";
import { contagensContas, faixasDependencia, temContas } from "@/lib/contas";
import { formatNum, formatReais } from "@/lib/format";
import type { Municipio } from "@/lib/observa-data";

export const Route = createFileRoute("/quem-financia")({
  head: () => ({
    meta: [
      { title: "Quem financia as cidades — Bem-te-vi" },
      {
        name: "description",
        content:
          "Quanto do dinheiro de cada prefeitura vem da União, do estado e do Fundeb, e quanto cada cidade recebe em emendas parlamentares.",
      },
    ],
  }),
  component: QuemFinanciaPage,
});

type Lista = "dependentes" | "emendas" | "propria";

const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const emendasPorHab = (m: Municipio) => ((m.emendas ?? 0) * 1e6) / Math.max(1, m.populacao);

const LISTAS: Record<
  Lista,
  {
    rotulo: string;
    explicacao: string;
    filtro: (m: Municipio) => boolean;
    ordem: (a: Municipio, b: Municipio) => number;
    colunas: ColunaMunicipio[];
  }
> = {
  dependentes: {
    rotulo: "Mais dependentes",
    explicacao:
      "Parte da receita que vem da União, do governo do estado e do Fundeb. Empréstimos ficam de fora.",
    filtro: (m) => m.dependencia != null,
    ordem: (a, b) => (b.dependencia ?? 0) - (a.dependencia ?? 0),
    colunas: [
      {
        titulo: "Vem de fora",
        alinhar: "direita",
        num: (m) => m.dependencia ?? null,
        valor: (m) => pct(m.dependencia ?? 0),
      },
      {
        titulo: "Receita própria",
        alinhar: "direita",
        num: (m) => m.receitaPropria ?? null,
        valor: (m) => formatReais((m.receitaPropria ?? 0) * 1e6),
      },
    ],
  },
  propria: {
    rotulo: "Mais se bancam",
    explicacao: "Cidades em que a maior parte do dinheiro é arrecadada pela própria prefeitura.",
    filtro: (m) => m.dependencia != null,
    ordem: (a, b) => (a.dependencia ?? 0) - (b.dependencia ?? 0),
    colunas: [
      {
        titulo: "Vem de fora",
        alinhar: "direita",
        num: (m) => m.dependencia ?? null,
        valor: (m) => pct(m.dependencia ?? 0),
      },
      {
        titulo: "Receita própria",
        alinhar: "direita",
        num: (m) => m.receitaPropria ?? null,
        valor: (m) => formatReais((m.receitaPropria ?? 0) * 1e6),
      },
    ],
  },
  emendas: {
    rotulo: "Mais emendas por habitante",
    explicacao:
      'Emendas parlamentares pagas pela União à prefeitura no ano, divididas pela população. Inclui as transferências especiais ("emenda Pix").',
    filtro: (m) => (m.emendas ?? 0) > 0,
    ordem: (a, b) => emendasPorHab(b) - emendasPorHab(a),
    colunas: [
      {
        titulo: "Por habitante",
        alinhar: "direita",
        num: (m) => emendasPorHab(m),
        valor: (m) => formatReais(emendasPorHab(m)),
      },
      {
        titulo: "Total",
        alinhar: "direita",
        num: (m) => m.emendas ?? null,
        valor: (m) => formatReais((m.emendas ?? 0) * 1e6),
      },
    ],
  },
};

function QuemFinanciaPage() {
  const { data: municipios, error, isLoading, retry, source } = useMunicipiosData();
  const [lista, setLista] = useState<Lista>("dependentes");
  const [uf, setUf] = useState("todas");

  const comContas = useMemo(() => municipios.filter(temContas), [municipios]);
  const ufs = useMemo(() => Array.from(new Set(comContas.map((m) => m.uf))).sort(), [comContas]);
  const recorte = useMemo(
    () => (uf === "todas" ? comContas : comContas.filter((m) => m.uf === uf)),
    [comContas, uf],
  );
  const c = useMemo(() => contagensContas(recorte), [recorte]);
  const faixas = useMemo(() => faixasDependencia(recorte), [recorte]);
  const atual = LISTAS[lista];
  const linhas = useMemo(() => recorte.filter(atual.filtro).sort(atual.ordem), [atual, recorte]);
  const anoEmendas = comContas.find((m) => m.emendasAno)?.emendasAno;
  const mediana = useMemo(() => {
    const v = recorte
      .map((m) => m.dependencia)
      .filter((d): d is number => d != null)
      .sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  }, [recorte]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Quem financia as cidades"
        description="Quanto do dinheiro das prefeituras vem de fora, e quanto chega por emendas de deputados e senadores."
      />
      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={8} />}
      {error && (
        <ErrorState
          title="Falha ao carregar"
          description="Não foi possível carregar os municípios."
          onRetry={retry}
        />
      )}
      {!isLoading && !error && comContas.length === 0 && (
        <EmptyState
          title="Dados ainda não publicados"
          description="A divisão da receita por origem chega na próxima atualização da base pública."
        />
      )}

      {!isLoading && !error && comContas.length > 0 && (
        <>
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-muted-foreground">
              {formatNum(c.comDados)} municípios com balanço entregue
              {uf === "todas" ? " no Brasil" : ` em ${uf}`}.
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KpiCard
              label="Na cidade típica, vem de fora"
              value={mediana == null ? "—" : pct(mediana)}
              hint="mediana das cidades: metade depende mais que isso de União, estado e Fundeb. O mapa mostra outra conta, a média simples por estado."
              icon={Landmark}
            />
            <KpiCard
              label="Cidades com 80% ou mais de fora"
              value={formatNum(c.deFora80)}
              hint={
                c.comDados
                  ? `${Math.round((c.deFora80 / c.comDados) * 100)}% das cidades`
                  : undefined
              }
              icon={HandCoins}
            />
            <KpiCard
              label={`Emendas pagas${anoEmendas ? ` em ${anoEmendas}` : ""}`}
              value={formatReais(c.emendas * 1e6)}
              hint="todas as emendas (individuais, de bancada e Pix), pelo Tesouro Transparente. O ranking de /emendas usa o Portal da Transparência, que conta pela data do pagamento e separa por autor."
              icon={Gift}
            />
          </div>

          <Card className="flex flex-col gap-4 p-5">
            <SectionHeading
              title="Quanto da receita vem de fora"
              description="Número de cidades em cada faixa de dependência de União, estado e Fundeb."
            />
            <BarList
              sort={false}
              items={faixas.map((f) => ({ label: f.rotulo, value: f.total }))}
              format={(v) => `${formatNum(v)} cidades`}
              ariaLabel="Cidades por faixa de dependência"
            />
          </Card>

          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel="Escolha a lista"
              value={lista}
              onChange={setLista}
              options={(Object.keys(LISTAS) as Lista[]).map((k) => ({
                value: k,
                label: LISTAS[k].rotulo,
              }))}
              className="self-start"
            />
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              {atual.explicacao}
            </p>
            <TabelaMunicipios key={`${lista}-${uf}`} linhas={linhas} colunas={atual.colunas} />
          </div>
        </>
      )}
    </div>
  );
}
