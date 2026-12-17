import { CheckCircle2, CircleAlert } from "lucide-react";

import { Card } from "@/components/ui/card";
import type { VacinasMunicipio } from "@/lib/api/contracts-v2";
import { fmtPct, situacaoVacina } from "@/lib/resultados";

/** Cobertura das vacinas do calendário infantil (SI-PNI) frente à meta do Ministério da Saúde. */
export function VacinasCard({ dados }: { dados: VacinasMunicipio }) {
  const { ano, naMeta, total, vacinas } = dados;
  const acimaDe100 = vacinas.some(
    (v) => (v.serie.find((s) => s.ano === ano)?.cobertura ?? 0) > 100,
  );
  return (
    <Card className="flex flex-col gap-4 p-5">
      <h3 className="text-base font-semibold">Vacinas das crianças</h3>
      <div className="flex items-baseline gap-2">
        <span className="font-numeric text-3xl font-bold text-primary">
          {naMeta} de {total}
        </span>
        <span className="text-sm text-muted-foreground">vacinas bateram a meta em {ano}</span>
      </div>
      <ul className="flex flex-col gap-3" aria-label={`Cobertura vacinal em ${ano}`}>
        {vacinas.map((v) => {
          const cobertura = v.serie.find((s) => s.ano === ano)?.cobertura ?? null;
          const situacao = situacaoVacina(cobertura, v.meta);
          const ok = situacao === "na meta";
          const anteriores = v.serie.filter((s) => s.ano < ano && s.cobertura != null);
          return (
            <li key={v.chave} className="grid grid-cols-[minmax(0,1fr)] gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-1.5">
                  {ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                  ) : (
                    <CircleAlert className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
                  )}
                  <span className="truncate">{v.nome}</span>
                  <span className="sr-only">: {situacao}</span>
                </span>
                <span className="font-numeric shrink-0 text-[0.8125rem] font-bold">
                  {cobertura == null ? "sem dado" : fmtPct(cobertura)}
                </span>
              </div>
              <div className="relative h-2 w-full rounded-full bg-muted" aria-hidden>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(cobertura ?? 0, 100)}%`,
                    background: ok ? "var(--chart-1)" : "var(--chart-2)",
                  }}
                />
                <span
                  className="absolute -top-0.5 h-3 w-0.5 rounded bg-foreground/70"
                  style={{ left: `${v.meta}%` }}
                  title={`meta ${v.meta}%`}
                />
              </div>
              <span className="text-xs text-muted-foreground">
                meta {v.meta}%
                {anteriores.length > 0 &&
                  ` · ${anteriores.map((s) => `${s.ano}: ${fmtPct(s.cobertura as number)}`).join(" · ")}`}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Fonte: SI-PNI (Ministério da Saúde), cobertura por município de residência, via TabNet.{" "}
        {ano} é o último ano que o Ministério publica em formato aberto por município; os anos
        seguintes só aparecem no painel do Ministério, sem download. De 2020 a 2022 o registro das
        vacinas mudou de sistema e o próprio Ministério avisa que parte das doses pode não ter
        entrado na conta.
        {acimaDe100 &&
          " Cobertura acima de 100% acontece quando a população estimada de crianças fica abaixo do número de vacinados."}
      </p>
    </Card>
  );
}
