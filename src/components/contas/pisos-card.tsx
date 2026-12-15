import { Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck } from "lucide-react";

import { Card } from "@/components/ui/card";
import type { Pisos } from "@/lib/api/contracts-v2";
import { formatReais } from "@/lib/format";
import { formatPct, linhasPisos } from "@/lib/pisos";
import { cn } from "@/lib/utils";

/**
 * Pisos da Constituição (educação, FUNDEB e saúde) com o percentual que o próprio governo declarou
 * no relatório do fim do ano (RREO, 6º bimestre). Sem relatório, diz que falta.
 */
export function PisosCard({
  pisos,
  exercicio,
  ente = "a prefeitura",
  className,
}: {
  pisos: Pisos | null | undefined;
  exercicio: number;
  /** "a prefeitura" ou "o governo do estado". */
  ente?: string;
  className?: string;
}) {
  const linhas = linhasPisos(pisos);
  return (
    <Card className={cn("flex flex-col gap-4 p-4 sm:p-5", className)}>
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">
          Cumpriu o mínimo de saúde e educação? ({pisos?.ano ?? exercicio})
        </h3>
        <p className="text-sm text-muted-foreground">
          A Constituição obriga a pôr uma parte dos impostos nessas áreas. O resto do dinheiro não
          tem destino fixo.{" "}
          <Link to="/impostos" className="text-primary underline-offset-4 hover:underline">
            Entenda
          </Link>
        </p>
      </div>
      {linhas.length === 0 ? (
        <p className="rounded-lg bg-muted/60 p-3 text-sm text-foreground">
          Sem dado: não há relatório do fim de {exercicio} com esses percentuais no Tesouro
          (SICONFI). Pode ser que {ente} não tenha entregado ou entregado incompleto.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {linhas.map((l) => {
            const Icone = l.cumpriu ? CircleCheck : CircleAlert;
            const escala = Math.max(l.aplicado, l.minimo) * 1.25;
            return (
              <li key={l.chave} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium text-foreground">{l.titulo}</span>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 text-sm font-semibold",
                      l.cumpriu ? "text-success" : "text-destructive",
                    )}
                  >
                    <Icone aria-hidden className="h-4 w-4" />
                    {l.cumpriu ? "Cumpriu" : "Abaixo do mínimo"}
                  </span>
                </div>
                <div
                  className="relative h-2.5 w-full rounded-full bg-muted"
                  role="img"
                  aria-label={`Aplicou ${formatPct(l.aplicado)}; mínimo ${formatPct(l.minimo)}`}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, (l.aplicado / escala) * 100)}%`,
                      background: l.cumpriu ? "var(--chart-1)" : "var(--destructive)",
                    }}
                  />
                  <div
                    aria-hidden
                    className="absolute -top-1 h-4.5 w-0.5 rounded bg-foreground"
                    style={{ left: `${(l.minimo / escala) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Aplicou{" "}
                  <span className="font-numeric font-bold text-foreground">
                    {formatPct(l.aplicado)}
                  </span>
                  {l.valor ? ` (${formatReais(l.valor)})` : ""} {l.base}; o mínimo é{" "}
                  {formatPct(l.minimo)}.
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Percentual declarado por {ente} ao Tesouro no relatório do 6º bimestre (RREO). O Tribunal de
        Contas pode recalcular e chegar a outro número.
      </p>
    </Card>
  );
}
