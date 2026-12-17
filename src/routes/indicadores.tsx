import { createFileRoute } from "@tanstack/react-router";
import { Activity } from "lucide-react";

import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { useIndicadoresSocioData } from "@/hooks/use-observa-data";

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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {indicadoresSocio.map((ind) => {
          const positive = ind.delta.startsWith("+");
          // Nos dados públicos o "delta" pode ser só a referência (ex.: "exercício 2025").
          const isVariation = /^[+\-−]/.test(ind.delta);
          return (
            <KpiCard
              key={ind.nome}
              label={ind.nome}
              value={ind.valor}
              icon={Activity}
              delta={isVariation ? { value: ind.delta, positive } : undefined}
              hint={
                isVariation
                  ? `vs ano anterior · ${ind.descricao}`
                  : [ind.delta, ind.descricao].filter(Boolean).join(" · ")
              }
            />
          );
        })}
      </div>
    </div>
  );
}
