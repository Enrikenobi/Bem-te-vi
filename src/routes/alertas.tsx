import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Calendar, MapPin } from "lucide-react";

import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { SeverityBadge } from "@/components/severity-badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAlertsData } from "@/hooks/use-observa-data";
import { formatDateBR } from "@/lib/observa-data";

export const Route = createFileRoute("/alertas")({
  head: () => ({
    meta: [
      { title: "Alertas — Bem-te-vi" },
      {
        name: "description",
        content: "Feed de alertas e eventos críticos detectados nos municípios monitorados.",
      },
    ],
  }),
  component: AlertasPage,
});

function AlertasPage() {
  const [filtro, setFiltro] = useState<"Todos" | "Crítico" | "Atenção" | "Info">("Todos");
  const { data: alertas, error, isLoading, retry, source } = useAlertsData();
  const [limite, setLimite] = useState(50);
  const filtered = alertas.filter((a) => filtro === "Todos" || a.level === filtro);
  const criticalCount = alertas.filter((a) => a.level === "Crítico").length;
  const attentionCount = alertas.filter((a) => a.level === "Atenção").length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Alertas"
        description={`${alertas.length} eventos analíticos detectados pelo sistema de monitoramento contínuo. ${criticalCount} críticos e ${attentionCount} em atenção.`}
      />

      <DataFreshness source={source} onRetry={retry} />

      <div className="flex flex-wrap gap-2">
        {(["Todos", "Crítico", "Atenção", "Info"] as const).map((f) => (
          <Button
            key={f}
            variant={filtro === f ? "default" : "outline"}
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              setFiltro(f);
              setLimite(50);
            }}
          >
            {f}
          </Button>
        ))}
      </div>

      {isLoading && <DataSkeleton rows={5} />}

      {error && (
        <ErrorState
          title="Falha ao carregar alertas"
          description="Nao foi possivel carregar o feed de alertas analiticos."
        />
      )}

      {!isLoading && !error && filtered.length === 0 && (
        <EmptyState
          title="Nenhum alerta encontrado"
          description="Nao ha eventos para o filtro selecionado."
        />
      )}

      {!isLoading && !error && filtered.length > 0 && (
        <div className="flex flex-col gap-3">
          {filtered.slice(0, limite).map((a) => (
            <Card key={a.id} className="p-4 hover:border-primary/40 transition-colors">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <SeverityBadge level={a.level} />
                    <span className="text-xs text-muted-foreground">{a.category}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold">{a.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{a.description}</p>
                  <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {a.municipio} / {a.uf}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {formatDateBR(a.detectedAt)}
                    </span>
                  </div>
                </div>
                <Button asChild variant="outline" size="sm" className="h-8 text-xs">
                  <Link to="/municipios/$id" params={{ id: a.municipioId }}>
                    Detalhes
                  </Link>
                </Button>
              </div>
            </Card>
          ))}
          {filtered.length > limite ? (
            <Button
              variant="outline"
              className="self-center"
              onClick={() => setLimite(limite + 50)}
            >
              Mostrar mais ({filtered.length - limite} restantes)
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
