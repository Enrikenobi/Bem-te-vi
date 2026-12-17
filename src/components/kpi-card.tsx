import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function KpiCard({
  label,
  value,
  delta,
  icon: Icon,
  hint,
  numeric,
  className,
}: {
  label: string;
  value: string;
  /** `positive` indica se a variação é boa (verde) ou ruim (vermelho), não o sinal. */
  delta?: { value: string; positive?: boolean };
  icon?: LucideIcon;
  hint?: string;
  /** Força tipografia numérica ou textual; por padrão detecta se o valor contém dígitos. */
  numeric?: boolean;
  className?: string;
}) {
  const isNumeric = numeric ?? (/\d/.test(value) || value === "—" || value === "-");
  return (
    <Card className={cn("flex flex-col gap-1.5 p-4 md:p-5", className)}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[0.8125rem] font-medium leading-snug text-muted-foreground md:text-sm">
          {label}
        </h3>
        {Icon && (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
            <Icon aria-hidden className="h-4 w-4" />
          </span>
        )}
      </div>
      <p
        className={cn(
          isNumeric ? "font-numeric" : "font-display tracking-tight",
          "font-bold leading-tight text-primary break-words",
          value.length > 13
            ? "text-lg sm:text-xl md:text-2xl"
            : "text-xl sm:text-2xl md:text-[1.875rem]",
        )}
      >
        {value}
      </p>
      {(delta || hint) && (
        <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          {delta && (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 font-semibold tabular-nums",
                delta.positive ? "text-success" : "text-destructive",
              )}
            >
              {delta.positive ? (
                <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
              ) : (
                <ArrowDownRight aria-hidden className="h-3.5 w-3.5" />
              )}
              {delta.value}
            </span>
          )}
          {hint && <span className="text-muted-foreground">{hint}</span>}
        </div>
      )}
    </Card>
  );
}
