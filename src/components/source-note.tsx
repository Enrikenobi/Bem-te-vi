import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Nota metodológica / atribuição de fonte padronizada para o encerramento de páginas de dados.
 */
export function SourceNote({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <aside
      aria-label={title ?? "Fonte e notas metodológicas"}
      className={cn(
        "flex gap-2.5 rounded-xl border border-border/70 bg-muted/35 px-4 py-3 text-xs leading-relaxed text-muted-foreground",
        className,
      )}
    >
      <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary/80" />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-semibold text-foreground">{title}</p>}
        <p>{children}</p>
      </div>
    </aside>
  );
}
