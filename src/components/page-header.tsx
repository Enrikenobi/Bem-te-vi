import { Link } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  back,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Linha curta de contexto (período, recorte) acima do título. */
  eyebrow?: string;
  /** Navegação padronizada de volta para a listagem pai nas subpáginas. */
  back?: { to: string; label: string };
}) {
  return (
    <header className="flex flex-col gap-3">
      {back && (
        <nav
          aria-label="Caminho"
          className="flex items-center gap-1.5 text-sm text-muted-foreground"
        >
          <Link
            to={back.to}
            className="group -ml-1.5 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
          >
            <ArrowLeft
              aria-hidden
              className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5"
            />
            <span>{back.label}</span>
          </Link>
          <ChevronRight aria-hidden className="h-3.5 w-3.5 shrink-0 opacity-50" />
          <span className="truncate font-medium text-foreground/80">{title}</span>
        </nav>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-primary">
              {eyebrow}
            </p>
          )}
          <h1 className="font-display text-2xl font-bold leading-tight text-foreground text-balance md:text-[1.75rem]">
            {title}
          </h1>
          {description && (
            <p className="mt-2 max-w-3xl text-[0.9375rem] leading-relaxed text-muted-foreground text-pretty">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}
