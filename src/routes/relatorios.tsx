import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Download, FileText, Filter, Sparkles } from "lucide-react";

import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useReportsData } from "@/hooks/use-observa-data";
import { formatDateBR } from "@/lib/observa-data";
import type { ReportKind } from "@/lib/reports";

export const Route = createFileRoute("/relatorios")({
  head: () => ({
    meta: [
      { title: "Relatórios — Bem-te-vi" },
      {
        name: "description",
        content: "Biblioteca de relatórios analíticos sobre gestão pública municipal.",
      },
    ],
  }),
  component: RelatoriosPage,
});

type ReportFilter = "Todos" | ReportKind;

const filters: ReportFilter[] = ["Todos", "Municipal", "Comparativo", "Executivo", "Técnico"];

function RelatoriosPage() {
  const [filter, setFilter] = useState<ReportFilter>("Todos");
  const { data: reports, error, isLoading, retry, source } = useReportsData();
  const filtered = reports.filter((report) => filter === "Todos" || report.kind === filter);
  const executive = reports.find((report) => report.kind === "Executivo");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Relatórios"
        description="Publicações analíticas prontas para futura geração automática em PDF."
        actions={
          <Select value={filter} onValueChange={(value) => setFilter(value as ReportFilter)}>
            <SelectTrigger className="h-9 w-44">
              <Filter className="h-3.5 w-3.5" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {filters.map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={6} />}

      {error && (
        <ErrorState
          title="Falha ao carregar relatórios"
          description="Nao foi possivel carregar a biblioteca de relatorios."
        />
      )}

      {!isLoading && !error && filtered.length === 0 && (
        <EmptyState
          title="Nenhum relatório encontrado"
          description="Altere o tipo selecionado para ver outros relatorios disponiveis."
        />
      )}

      {!isLoading && !error && executive && (
        <Card className="p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <div className="mb-2 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <Badge variant="secondary">Resumo executivo</Badge>
              </div>
              <h2 className="font-display text-xl font-semibold">{executive.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{executive.description}</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {executive.metrics.map((metric) => (
                  <div key={metric.label} className="rounded-md bg-muted/40 p-3">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {metric.label}
                    </div>
                    <div className="mt-1 font-numeric text-lg font-semibold tabular-nums">
                      {metric.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <Button className="h-9 gap-1.5 text-xs">
              <Download className="h-3.5 w-3.5" />
              Gerar PDF
            </Button>
          </div>
        </Card>
      )}

      {!isLoading && !error && filtered.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((report) => (
            <Card key={report.id} className="flex flex-col gap-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <FileText className="h-5 w-5" />
                </div>
                <Badge variant="secondary">{report.kind}</Badge>
              </div>

              <div>
                <h3 className="font-display text-base font-semibold leading-snug">
                  {report.title}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground line-clamp-2">
                  {report.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {report.metrics.slice(0, 4).map((metric) => (
                  <div key={metric.label} className="rounded-md border border-border p-2">
                    <div className="text-[10px] text-muted-foreground">{metric.label}</div>
                    <div className="mt-0.5 text-sm font-medium tabular-nums">{metric.value}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                {report.highlights.slice(0, 3).map((highlight) => (
                  <div
                    key={highlight}
                    className="border-l-2 border-primary pl-3 text-xs leading-relaxed text-muted-foreground"
                  >
                    {highlight}
                  </div>
                ))}
              </div>

              <div className="mt-auto flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>
                  {report.pages} páginas · {formatDateBR(report.updatedAt)}
                </span>
                <span>{report.sources.length} fontes</span>
              </div>

              <Button size="sm" className="h-9 gap-1.5">
                <Download className="h-3.5 w-3.5" />
                Gerar PDF
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
