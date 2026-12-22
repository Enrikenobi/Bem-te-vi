import { createFileRoute, Link } from "@tanstack/react-router";
import { ExternalLink, Flag, Info, Layers, MapPin } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ChartCard } from "@/components/chart-card";
import {
  CHART_OTHER,
  chartAxis,
  chartGrid,
  chartTooltip,
  formatAxisNumber,
} from "@/components/charts/chart-theme";
import { DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Paginacao, usePaginacao } from "@/components/paginacao";
import { SegmentedControl } from "@/components/segmented-control";
import { SourceNote } from "@/components/source-note";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useLimiteMunicipio,
  useLimiteResumo,
  useMunicipalFinanceData,
} from "@/hooks/use-observa-data";
import { formatCnpj } from "@/lib/api/contracts-cotas";
import { type CasoLimite, type Inciso, linkContratoPncp } from "@/lib/api/contracts-limite";
import { contagem, formatBRL, formatDateBR, formatNum, formatReais } from "@/lib/format";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/limite-dispensa")({
  head: () => ({
    meta: [
      { title: "Contratos logo abaixo do limite de dispensa — Bem-te-vi" },
      {
        name: "description",
        content:
          "Quantos contratos das prefeituras ficam logo abaixo do valor que dispensa licitação, e onde o mesmo fornecedor foi contratado em série perto desse limite. Dados do PNCP.",
      },
    ],
  }),
  component: LimitePage,
});

const ROTULO_INCISO: Record<Inciso, string> = {
  II: "Compras e serviços",
  I: "Obras e engenharia",
};

function Grafico({ faixas, limite }: { faixas: Array<[number, number, number]>; limite: number }) {
  const dados = faixas.map(([de, ate, n]) => ({
    rotulo: `${Math.round((de / limite) * 100)}%`,
    de,
    ate,
    n,
    abaixo: ate <= limite + 0.01,
  }));
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <BarChart
          data={dados}
          margin={{ top: 24, right: 8, left: 0, bottom: 0 }}
          barCategoryGap={1}
        >
          <CartesianGrid {...chartGrid} />
          <XAxis {...chartAxis} dataKey="rotulo" interval={4} />
          <YAxis {...chartAxis} tickFormatter={formatAxisNumber} width={48} />
          <Tooltip
            {...chartTooltip}
            labelFormatter={(_, p) => {
              const d = p?.[0]?.payload as (typeof dados)[number] | undefined;
              return d ? `${formatReais(d.de)} a ${formatReais(d.ate)}` : "";
            }}
            formatter={(v) => [formatNum(Number(v)), "Contratos"]}
          />
          <Bar dataKey="n" name="Contratos">
            {dados.map((d) => (
              <Cell key={d.rotulo} fill={d.abaixo ? "var(--chart-1)" : CHART_OTHER} />
            ))}
          </Bar>
          <ReferenceLine
            x="100%"
            stroke="var(--foreground)"
            strokeDasharray="4 3"
            label={{
              value: `Limite: ${formatBRL(limite)}`,
              position: "top",
              fill: "var(--foreground)",
              fontSize: 11,
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function Caso({ c }: { c: CasoLimite }) {
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 break-words font-medium">
          {c.fornecedor}
          {c.ni && (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {formatCnpj(c.ni)}
            </span>
          )}
        </span>
        <span className="font-numeric shrink-0 font-bold">{formatReais(c.total)}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {contagem(c.contratos.length, "contrato", "contratos")} entre 90% e 100% do limite de{" "}
        {formatBRL(c.limite)} ({ROTULO_INCISO[c.inciso].toLowerCase()}), {c.dispensas} por dispensa
        de licitação pelo valor segundo o PNCP.
      </p>
      <ul className="flex flex-col gap-1.5 border-l-2 border-border pl-3">
        {c.contratos.map((k) => {
          const link = linkContratoPncp(k.contrato);
          return (
            <li key={k.contrato} className="flex flex-col text-xs">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-numeric font-semibold">{formatBRL(k.valor)}</span>
                {k.data && <span className="text-muted-foreground">{formatDateBR(k.data)}</span>}
                <span className="text-muted-foreground">
                  {k.modalidade ?? "modalidade não informada"}
                  {k.motivo ? ` · ${k.motivo}` : ""}
                </span>
                {link && (
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                  >
                    contrato no PNCP <ExternalLink aria-hidden className="h-3 w-3" />
                  </a>
                )}
              </span>
              <span className="break-words text-muted-foreground">{k.objeto}</span>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

function CasosDaCidade({ ibge, ano }: { ibge: string; ano: string }) {
  const { data, isLoading, error, retry } = useLimiteMunicipio(ibge);
  if (isLoading) return <DataSkeleton rows={3} />;
  if (error) return <ErrorState title="Falha ao carregar" description="" onRetry={retry} />;
  const casos = data?.anos[ano] ?? [];
  if (!casos.length) return <p className="text-sm text-muted-foreground">Nenhum caso neste ano.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border">
      {casos.map((c, i) => (
        <Caso key={i} c={c} />
      ))}
    </ul>
  );
}

function LimitePage() {
  const { data, error, isLoading, retry } = useLimiteResumo();
  const { data: base } = useMunicipalFinanceData();
  const anos = data ? Object.keys(data.anos).sort() : [];
  const anoAtual = new Date().getFullYear();
  const [anoEscolhido, setAno] = useState<string | null>(null);
  const ano = anoEscolhido ?? anos.filter((a) => Number(a) < anoAtual).at(-1) ?? anos.at(-1) ?? "";
  const [inciso, setInciso] = useState<Inciso>("II");
  const [aberta, setAberta] = useState<string | null>(null);
  const r = data?.anos[ano];

  const nomes = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; uf: string }>();
    for (const m of base.municipios) map.set(m.codigoIbge ?? m.id, m);
    return map;
  }, [base.municipios]);

  const ranking = r?.ranking ?? [];
  const { atual, total, inicio, visiveis, setPagina } = usePaginacao(ranking, 20);
  const amontoado = r?.amontoado[inciso];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Contratos logo abaixo do limite de dispensa"
        description="Abaixo de um valor fixado por decreto, a prefeitura pode contratar sem licitação. Aqui estão quantos contratos ficam logo abaixo desse valor e onde o mesmo fornecedor foi contratado várias vezes perto dele."
      />

      {isLoading && <DataSkeleton rows={8} />}
      {error && (
        <ErrorState
          title="Falha ao carregar"
          description="Não foi possível carregar os contratos perto do limite."
          onRetry={retry}
        />
      )}
      {!isLoading && !error && !data && (
        <EmptyState
          title="Ainda não publicado"
          description="Chega na próxima atualização da base pública."
        />
      )}

      {data && r && (
        <>
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <p className="flex gap-2 text-sm text-muted-foreground">
              <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              Contratar perto do limite é permitido. Dividir uma compra em várias para não fazer
              licitação, não (Lei 14.133, art. 75, § 1º). Os casos abaixo são sinais para conferir
              no contrato: objetos diferentes podem justificar contratos separados.
            </p>
            <Select value={ano} onValueChange={setAno}>
              <SelectTrigger className="h-10 w-full md:w-48" aria-label="Escolher o ano">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {[...anos].reverse().map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                    {Number(a) >= anoAtual ? " (parcial)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KpiCard
              label={`Limite em ${ano} (compras e serviços)`}
              value={formatBRL(r.limites.II)}
              hint={`obras e engenharia: ${formatReais(r.limites.I)}`}
              icon={Layers}
            />
            <KpiCard
              label="Casos de contratos em série"
              value={formatNum(r.casos)}
              hint={`somam ${formatReais(r.valor)}`}
              icon={Flag}
            />
            <KpiCard label="Cidades com caso" value={formatNum(r.cidades)} icon={MapPin} />
          </div>

          <ChartCard
            title="Quantos contratos há em cada faixa de valor"
            description={
              amontoado?.razao
                ? `Há ${formatNum(amontoado.abaixo)} contratos entre 90% e 100% do limite, contra ${formatNum(amontoado.acima)} entre 100% e 110% (${amontoado.razao.toLocaleString("pt-BR")} vezes mais logo abaixo).`
                : undefined
            }
            action={
              <SegmentedControl
                value={inciso}
                onChange={setInciso}
                ariaLabel="Tipo de contrato"
                options={(["II", "I"] as Inciso[]).map((k) => ({
                  value: k,
                  label: ROTULO_INCISO[k],
                }))}
              />
            }
            source={
              <>
                Contratos das prefeituras no PNCP em {ano}, de 50% a 150% do limite, em faixas de
                2%. Limite pelo{" "}
                <a
                  href={r.decretoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {r.decreto}
                </a>
                .
              </>
            }
          >
            <Grafico faixas={r.histograma[inciso]} limite={r.limites[inciso]} />
          </ChartCard>

          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">
              Onde o mesmo fornecedor foi contratado em série
            </h2>
            <p className="text-sm text-muted-foreground">
              Mesmo órgão e mesmo fornecedor, 2 ou mais contratos no ano entre 90% e 100% do limite,
              e ao menos {data.regra.minDispensas} deles por dispensa de licitação pelo valor (art.
              75, I ou II) segundo o PNCP. Toque na cidade para ver os contratos.
            </p>
            {ranking.length === 0 ? (
              <Card className="p-6 text-sm text-muted-foreground">Nenhum caso neste ano.</Card>
            ) : (
              <Card className="overflow-hidden p-0">
                <ol className="flex flex-col divide-y divide-border">
                  {visiveis.map(([ibge, casos, valor], i) => {
                    const m = nomes.get(ibge);
                    const estaAberta = aberta === ibge;
                    return (
                      <li key={ibge} className="flex flex-col px-4 py-3">
                        <div className="flex items-baseline gap-2 text-sm">
                          <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">
                            {inicio + i + 1}
                          </span>
                          <span className="min-w-0 flex-1">
                            {m ? (
                              <Link
                                to="/municipios/$id"
                                params={{ id: municipioPathParam(m) }}
                                className="break-words font-medium text-primary underline-offset-4 hover:underline"
                              >
                                {m.nome}
                              </Link>
                            ) : (
                              <span className="font-medium">Município {ibge}</span>
                            )}
                            {m && (
                              <span className="ml-1.5 text-xs text-muted-foreground">{m.uf}</span>
                            )}
                            <span className="block text-xs text-muted-foreground">
                              {contagem(casos, "caso", "casos")}
                            </span>
                          </span>
                          <span className="font-numeric shrink-0 font-bold">
                            {formatReais(valor)}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-expanded={estaAberta}
                            onClick={() => setAberta(estaAberta ? null : ibge)}
                          >
                            {estaAberta ? "Fechar" : "Ver"}
                          </Button>
                        </div>
                        {estaAberta && (
                          <div className="mt-2 pl-8">
                            <CasosDaCidade ibge={ibge} ano={ano} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <Paginacao
                  atual={atual}
                  total={total}
                  quantidade={ranking.length}
                  rotulo="cidades"
                  onChange={setPagina}
                />
              </Card>
            )}
            {r.semDetalhe > 0 && (
              <SourceNote title="Nota de cobertura">
                {formatNum(r.semDetalhe)} grupos perto do limite ainda não tiveram a modalidade
                conferida no PNCP e ficam de fora até a próxima atualização.
              </SourceNote>
            )}
          </section>
        </>
      )}
    </div>
  );
}
