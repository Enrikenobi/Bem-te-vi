import { cn } from "@/lib/utils";

/**
 * Alternância compacta entre poucas opções (ex.: Estados | Regiões).
 * No celular rola horizontalmente sem barra visível, mantendo alvos de toque confortáveis.
 */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "scrollbar-none inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-muted p-1 text-sm",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition-colors md:min-h-8 md:py-1",
              active
                ? "bg-card text-foreground shadow-sm ring-1 ring-border/70 dark:bg-accent dark:text-accent-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
