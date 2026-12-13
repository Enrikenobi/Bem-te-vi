import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, Clock3, Database, FileQuestion, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type DataStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
};

type DataFreshnessProps = {
  source?: {
    coverage?: string;
    kind: string;
    isFallback?: boolean;
    isPending?: boolean;
    label: string;
    updatedAt: string;
  };
  compact?: boolean;
  className?: string;
  onRetry?: () => void;
  sourcesCount?: number;
};

function StateShell({
  action,
  className,
  description,
  icon: Icon,
  title,
}: DataStateProps & { icon: LucideIcon }) {
  return (
    <Card className={cn("flex min-h-44 items-center justify-center p-6 text-center", className)}>
      <div className="flex max-w-md flex-col items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-secondary text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="font-display text-base font-semibold">{title}</div>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
    </Card>
  );
}

function LoadingState({
  className,
  description = "Carregando os dados solicitados.",
  title = "Carregando",
}: Partial<DataStateProps>) {
  return (
    <StateShell
      className={className}
      description={description}
      icon={Loader2}
      title={title}
      action={<Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
    />
  );
}

function ErrorState({
  className,
  description = "Nao foi possivel carregar os dados neste momento.",
  onRetry,
  title = "Falha ao carregar",
}: Partial<DataStateProps> & { onRetry?: () => void }) {
  return (
    <StateShell
      className={className}
      description={description}
      icon={AlertCircle}
      title={title}
      action={
        onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar novamente
          </Button>
        ) : null
      }
    />
  );
}

function EmptyState({
  action,
  className,
  description = "Ajuste os filtros ou tente outra consulta.",
  title = "Nenhum dado encontrado",
}: DataStateProps) {
  return (
    <StateShell
      action={action}
      className={className}
      description={description}
      icon={FileQuestion}
      title={title}
    />
  );
}

function DataSkeleton({ className, rows = 4 }: { className?: string; rows?: number }) {
  return (
    <Card className={cn("space-y-4 p-5", className)}>
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-56" />
        </div>
        <Skeleton className="h-9 w-24" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    </Card>
  );
}

function DataFreshness({
  className,
  compact = false,
  onRetry,
  source,
  sourcesCount,
}: DataFreshnessProps) {
  if (!source) return null;

  const formattedDate = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeZone: "UTC",
  }).format(new Date(source.updatedAt));

  if (source.isPending) {
    return (
      <div
        className={cn("flex flex-wrap items-center gap-2 text-xs text-muted-foreground", className)}
      >
        <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1">
          <Database className="h-3.5 w-3.5" />
          {source.label}…
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn("flex flex-wrap items-center gap-2 text-xs text-muted-foreground", className)}
    >
      <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1">
        <Database className="h-3.5 w-3.5" />
        {source.label}
      </span>
      <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1">
        <Clock3 className="h-3.5 w-3.5" />
        Atualizado em {formattedDate}
      </span>
      {source.coverage && (
        <Link
          to="/metodologia"
          hash="cobertura"
          title="Quantas cidades entram em cada número e o que ainda não tem fonte oficial"
          className={cn(
            "inline-flex items-center gap-1 rounded-md border px-2 py-1",
            source.coverage === "Completa"
              ? "border-success/30 bg-success/5 text-success"
              : "border-warning/40 bg-warning/10 text-warning-ink",
          )}
        >
          Cobertura {source.coverage.toLowerCase()}: ver o que falta
        </Link>
      )}
      {!compact && typeof sourcesCount === "number" && (
        <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1">
          {sourcesCount} fontes catalogadas
        </span>
      )}
      {source.isFallback && onRetry && (
        <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          Recarregar API
        </Button>
      )}
    </div>
  );
}

export { DataFreshness, DataSkeleton, EmptyState, ErrorState, LoadingState };
