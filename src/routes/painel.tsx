import { Link, createFileRoute } from "@tanstack/react-router";
import { Building2, Wallet, Receipt, AlertTriangle, Download, Map as MapIcon } from "lucide-react";
import { startTransition, useEffect, useState } from "react";
import { BarList } from "@/components/charts/bar-list";

import { PageHeader } from "@/components/page-header";
import { KpiCard } from "@/components/kpi-card";
import { ChartCard } from "@/components/chart-card";
import { SectionHeading } from "@/components/section-heading";
import { FiscalFlowChart } from "@/components/dashboard/fiscal-flow-chart";
import { TopMunicipiosChart } from "@/components/dashboard/top-municipios-chart";
import { SeverityBadge } from "@/components/severity-badge";
import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDashboardData } from "@/hooks/use-observa-data";
import { formatMilhoes } from "@/lib/format";
import { formatNum } from "@/lib/observa-data";

export const Route = createFileRoute("/painel")({
  head: () => ({
    meta: [
      { title: "Painel geral — Bem-te-vi" },
      {
        name: "description",
        content: "Visão consolidada de receitas, despesas e alertas municipais.",
      },
    ],
  }),
  component: Dashboard,
});

/**
 * Libera o primeiro paint da página (cabeçalho + KPIs) antes de montar os SVGs pesados do Recharts,
 * reduzindo drasticamente o INP na navegação da landing para o painel.
 */
function useAfterFirstPaint() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      startTransition(() => setReady(true));
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return ready;
}

function ChartPlaceholder({ className }: { className?: string }) {
  return (
    <Card className={`flex flex-col gap-4 p-5 md:p-6 ${className ?? ""}`}>
      <div className="space-y-2">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-3.5 w-64" />
      </div>
      <Skeleton className="h-64 w-full rounded-xl md:h-72" />
    </Card>
  );
}

function Dashboard() {
  const chartsReady = useAfterFirstPaint();
  const { data, error, isLoading, retry, source } = useDashboardData();
  const {
    alertas,
    composicaoDespesas,
    criticalAlerts,
    municipios,
    serieReceitaDespesa,
    totalDespesa,
    totalReceita,
  } = data;
  // Variação entre os dois últimos pontos da série (anos no snapshot real).
  const [previousPoint, lastPoint] = serieReceitaDespesa.slice(-2);
  const growth = (key: "receita" | "despesa") => {
    if (!previousPoint || !lastPoint || !previousPoint[key]) return undefined;
    const pct = (lastPoint[key] / previousPoint[key] - 1) * 100;
    return `${pct >= 0 ? "+" : ""}${pct.toFixed(1).replace(".", ",")}%`;
  };
  const receitaGrowth = growth("receita");
  const despesaGrowth = growth("despesa");
  const isPublicData = Boolean(municipios[0]?.codigoIbge);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Visão Geral"
        eyebrow={
          source.fiscalYear
            ? `Exercício ${source.fiscalYear} · municípios brasileiros`
            : "Municípios brasileiros"
        }
        description="Panorama das finanças municipais: quanto se arrecada, onde se gasta e quais municípios merecem atenção."
        actions={
          <>
            <Button asChild variant="outline" size="sm" className="h-10 gap-1.5 text-xs md:h-9">
              <Link to="/mapa">
                <MapIcon className="h-3.5 w-3.5" />
                Ver no mapa
              </Link>
            </Button>
            <Button asChild size="sm" className="h-10 gap-1.5 text-xs md:h-9">
              <Link to="/relatorios">
                <Download className="h-3.5 w-3.5" />
                Baixar dados
              </Link>
            </Button>
          </>
        }
      />

      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={6} />}

      {error && (
        <ErrorState
          title="Falha ao carregar dashboard"
          description="Não foi possível carregar os indicadores consolidados."
          onRetry={retry}
        />
      )}

      {!isLoading && !error && municipios.length === 0 && (
        <EmptyState
          title="Nenhum município disponível"
          description="A base carregada não retornou municípios para compor o painel."
        />
      )}

      {!isLoading && !error && municipios.length > 0 && (
        <>
          <SectionHeading
            title="Resumo dos dados"
            description="Números gerais do período analisado"
          />
          <div className="-mt-2 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <KpiCard
              label="Municípios monitorados"
              value={isPublicData ? formatNum(municipios.length) : "5.570"}
              delta={isPublicData ? undefined : { value: "+0,2%", positive: true }}
              icon={Building2}
              hint={isPublicData ? "com contas entregues ao SICONFI" : "cobertura nacional"}
            />
            <KpiCard
              label="Receita total"
              value={formatMilhoes(totalReceita)}
              delta={receitaGrowth ? { value: receitaGrowth, positive: true } : undefined}
              icon={Wallet}
              hint={lastPoint ? `${lastPoint.mes} vs. período anterior` : undefined}
            />
            <KpiCard
              label="Despesa total"
              value={formatMilhoes(totalDespesa)}
              delta={despesaGrowth ? { value: despesaGrowth, positive: false } : undefined}
              icon={Receipt}
              hint={lastPoint ? `${lastPoint.mes} vs. período anterior` : undefined}
            />
            <KpiCard
              label="Alertas das contas"
              value={`${alertas.length}`}
              delta={{ value: `${criticalAlerts} críticos`, positive: false }}
              icon={AlertTriangle}
              hint="contas entregues ao Tesouro"
            />
          </div>

          <SectionHeading
            className="mt-4"
            title="Receitas e despesas"
            description="Como o dinheiro entra e para onde vai"
          />
          <div className="-mt-2 grid gap-4 lg:grid-cols-3">
            {chartsReady ? (
              <FiscalFlowChart data={serieReceitaDespesa} className="lg:col-span-2" />
            ) : (
              <ChartPlaceholder className="lg:col-span-2" />
            )}

            <ChartCard
              title="Para onde vai o dinheiro"
              description="Composição da despesa por categoria, em % do total"
            >
              <BarList
                ariaLabel="Composição da despesa por categoria"
                items={composicaoDespesas.map((c) => ({ label: c.categoria, value: c.valor }))}
                format={(v) => `${v.toLocaleString("pt-BR")}%`}
              />
            </ChartCard>
          </div>

          <SectionHeading
            className="mt-4"
            title="Destaques e alertas"
            description="Quem arrecada mais por habitante e o que o monitoramento encontrou"
          />
          <div className="-mt-2 grid gap-4 lg:grid-cols-2">
            {chartsReady ? <TopMunicipiosChart municipios={municipios} /> : <ChartPlaceholder />}

            <ChartCard
              title="Alertas das contas"
              description="Maiores cidades com contas no vermelho, sem caixa ou acima do limite de pessoal"
              action={
                <Button asChild variant="ghost" size="sm" className="text-xs">
                  <Link to="/alertas">Ver todos</Link>
                </Button>
              }
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Município</TableHead>
                    <TableHead className="hidden text-xs sm:table-cell">Título</TableHead>
                    <TableHead className="text-xs">Severidade</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {alertas.slice(0, 6).map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="text-sm font-medium">
                        {a.municipio}
                        <span className="ml-1 text-xs text-muted-foreground">/{a.uf}</span>
                        <span className="mt-0.5 block text-xs font-normal text-muted-foreground sm:hidden">
                          {a.title}
                        </span>
                      </TableCell>
                      <TableCell className="hidden max-w-[280px] truncate text-sm text-muted-foreground sm:table-cell">
                        {a.title}
                      </TableCell>
                      <TableCell>
                        <SeverityBadge level={a.level} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ChartCard>
          </div>
        </>
      )}
    </div>
  );
}
