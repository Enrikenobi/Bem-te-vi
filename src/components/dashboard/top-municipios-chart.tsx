import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ChartCard } from "@/components/chart-card";
import { chartAxis, chartGridVertical, chartTooltip } from "@/components/charts/chart-theme";
import { SegmentedControl } from "@/components/segmented-control";
import { formatBRL } from "@/lib/format";
import type { Municipio } from "@/data/mock";

type Metric = "receitaPerCapita" | "receita" | "despesa";

const METRICS: Record<Metric, { label: string; short: string; format: (v: number) => string }> = {
  receitaPerCapita: {
    label: "Receita per capita",
    short: "Per capita",
    format: (v) => formatBRL(v),
  },
  receita: { label: "Receita total", short: "Receita", format: (v) => `${formatBRL(v)} mi` },
  despesa: { label: "Despesa total", short: "Despesa", format: (v) => `${formatBRL(v)} mi` },
};

/** Top 10 municípios com troca de métrica; clique na barra abre o perfil. */
export function TopMunicipiosChart({ municipios }: { municipios: Municipio[] }) {
  const navigate = useNavigate();
  const [metric, setMetric] = useState<Metric>("receitaPerCapita");
  const [active, setActive] = useState<number | null>(null);
  const meta = METRICS[metric];

  // Seleção Top 10 em O(N) para evitar ordenar 5.570 cidades a cada render ou hover.
  const data = useMemo(() => {
    const top: Municipio[] = [];
    for (let i = 0; i < municipios.length; i++) {
      const m = municipios[i];
      const v = m[metric];
      if (top.length < 10 || v > top[top.length - 1][metric]) {
        let pos = top.length;
        while (pos > 0 && v > top[pos - 1][metric]) pos--;
        top.splice(pos, 0, m);
        if (top.length > 10) top.pop();
      }
    }
    return top.map((m) => ({ id: m.id, nome: `${m.nome}/${m.uf}`, valor: m[metric] }));
  }, [municipios, metric]);

  return (
    <ChartCard
      title={`Top 10 — ${meta.label}`}
      description="Clique em uma barra para abrir o perfil do município"
      action={
        <SegmentedControl
          ariaLabel="Métrica do ranking"
          value={metric}
          onChange={(v) => {
            setMetric(v);
            setActive(null);
          }}
          options={(Object.keys(METRICS) as Metric[]).map((k) => ({
            value: k,
            label: METRICS[k].short,
          }))}
        />
      }
    >
      <div className="h-80 w-full">
        <ResponsiveContainer>
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 0, right: 84, left: 0, bottom: 0 }}
            onMouseLeave={() => setActive(null)}
            accessibilityLayer
          >
            <CartesianGrid {...chartGridVertical} />
            <XAxis {...chartAxis} type="number" hide />
            <YAxis {...chartAxis} type="category" dataKey="nome" width={128} interval={0} />
            <Tooltip {...chartTooltip} formatter={(v) => [meta.format(Number(v)), meta.label]} />
            <Bar
              dataKey="valor"
              name={meta.label}
              radius={[0, 4, 4, 0]}
              barSize={16}
              className="cursor-pointer"
              onMouseEnter={(_, index) => setActive(index)}
              onClick={(entry: { id?: string }) => {
                if (entry?.id) navigate({ to: "/municipios/$id", params: { id: entry.id } });
              }}
            >
              {data.map((d, index) => (
                <Cell
                  key={d.id}
                  fill="var(--chart-1)"
                  fillOpacity={active === null || active === index ? 1 : 0.35}
                />
              ))}
              <LabelList
                dataKey="valor"
                position="right"
                formatter={(v: number) => meta.format(Number(v))}
                fill="var(--foreground)"
                fontSize={11}
                fontWeight={700}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
