import { useRouterState } from "@tanstack/react-router";
import { CalendarDays } from "lucide-react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useObservaDataSource } from "@/hooks/use-observa-data";
import { setExercicio, useExercicioSelecionado } from "@/lib/exercicio";
import { rotaUsaExercicioGlobal } from "@/lib/navigation";

/** Escolha do exercício fiscal: troca o índice carregado por todas as páginas sensíveis a ele. */
export function ExercicioSelect() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { source } = useObservaDataSource();
  const selecionado = useExercicioSelecionado();
  const anos = source.fiscalYears ?? [];
  const maisRecente = anos[0] ?? source.fiscalYear;
  const valor = selecionado ?? source.fiscalYear ?? maisRecente;

  if (!rotaUsaExercicioGlobal(pathname)) return null;

  if (anos.length < 2 || !valor) {
    return (
      <span className="hidden h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground sm:inline-flex">
        <CalendarDays aria-hidden className="h-4 w-4" />
        Exercício <strong className="font-semibold text-foreground">{valor ?? "—"}</strong>
      </span>
    );
  }

  return (
    <Select
      value={String(valor)}
      onValueChange={(v) => setExercicio(Number(v) === maisRecente ? null : Number(v))}
    >
      <SelectTrigger
        aria-label="Exercício fiscal"
        className="h-10 w-auto gap-1.5 rounded-lg bg-card px-3 text-sm md:h-9 [&_[data-mais-recente]]:hidden sm:[&_[data-mais-recente]]:inline"
      >
        <CalendarDays aria-hidden className="h-4 w-4 text-muted-foreground" />
        <span className="hidden text-muted-foreground sm:inline">Exercício</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {anos.map((ano) => (
          <SelectItem key={ano} value={String(ano)}>
            {ano}
            {ano === maisRecente ? <span data-mais-recente> (mais recente)</span> : null}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
