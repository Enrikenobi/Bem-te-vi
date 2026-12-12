import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { useIndicadoresSocioData } from "@/hooks/use-observa-data";
import { TrendingUp, TrendingDown } from "lucide-react";

export const Route = createFileRoute("/indicadores")({
  head: () => ({
    meta: [
      { title: "Indicadores — Bem-te-vi" },
      {
        name: "description",
        content: "Indicadores socioeconômicos consolidados dos municípios brasileiros.",
      },
    ],
  }),
  component: IndicadoresPage,
});

function IndicadoresPage() {
  const indicadoresSocio = useIndicadoresSocioData();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Indicadores"
        description="Painel de indicadores socioeconômicos com variação frente ao período anterior."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {indicadoresSocio.map((ind) => {
          const positive = ind.delta.startsWith("+");
          // Nos dados públicos o "delta" pode ser só a referência (ex.: "exercício 2025").
          const isVariation = /^[+\-−]/.test(ind.delta);
          const Icon = positive ? TrendingUp : TrendingDown;
          return (
            <Card key={ind.nome} className="p-5 gap-2">
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {ind.nome}
              </div>
              <div className="font-numeric text-3xl font-semibold tracking-tight tabular-nums">
                {ind.valor}
              </div>
              {!isVariation ? (
                <div className="text-xs text-muted-foreground">{ind.delta}</div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs">
                  <Icon
                    className={`h-3.5 w-3.5 ${positive ? "text-success" : "text-destructive"}`}
                  />
                  <span
                    className={`tabular-nums font-medium ${positive ? "text-success" : "text-destructive"}`}
                  >
                    {ind.delta}
                  </span>
                  <span className="text-muted-foreground">vs ano anterior</span>
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{ind.descricao}</p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
