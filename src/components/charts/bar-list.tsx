import { cn } from "@/lib/utils";

type BarListItem = {
  label: string;
  value: number;
  /** Cor da barra; por padrão a série 1. */
  color?: string;
};

/**
 * Lista de barras horizontais em HTML puro: substitui pizzas e roscas.
 * Lê bem no celular, comparações ficam no mesmo eixo e o valor vai escrito.
 */
export function BarList({
  items,
  format = (v) => v.toLocaleString("pt-BR"),
  max,
  className,
  ariaLabel,
  sort = true,
}: {
  items: BarListItem[];
  format?: (value: number) => string;
  /** Valor que ocupa 100% da largura; por padrão o maior item. */
  max?: number;
  className?: string;
  ariaLabel?: string;
  /** Ordena do maior para o menor, mantendo "Outros/Outras" por último. */
  sort?: boolean;
}) {
  const top = max ?? Math.max(...items.map((i) => i.value), 0);
  const isOther = (label: string) => /^outr[oa]s\b/i.test(label.trim());
  const rows = sort
    ? [...items].sort((a, b) => {
        if (isOther(a.label) !== isOther(b.label)) return isOther(a.label) ? 1 : -1;
        return b.value - a.value;
      })
    : items;

  return (
    <ul className={cn("flex flex-col gap-3", className)} aria-label={ariaLabel}>
      {rows.map((item) => {
        const pct = top > 0 ? Math.max(0, (item.value / top) * 100) : 0;
        return (
          <li key={item.label} className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="line-clamp-2 min-w-0 break-words text-foreground" title={item.label}>
                {item.label}
              </span>
              <span className="font-numeric shrink-0 text-[0.8125rem] font-bold text-foreground">
                {format(item.value)}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted" aria-hidden>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${pct}%`,
                  background:
                    item.color ?? (isOther(item.label) ? "var(--chart-muted)" : "var(--chart-1)"),
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
