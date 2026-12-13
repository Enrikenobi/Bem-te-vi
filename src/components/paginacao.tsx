import { useState } from "react";

import { Button } from "@/components/ui/button";
import { formatNum } from "@/lib/format";

/** Fatia uma lista longa em páginas. Volta para a página válida quando a lista encolhe. */
export function usePaginacao<T>(linhas: T[], porPagina: number) {
  const [pagina, setPagina] = useState(1);
  const total = Math.max(1, Math.ceil(linhas.length / porPagina));
  const atual = Math.min(pagina, total);
  return {
    atual,
    total,
    inicio: (atual - 1) * porPagina,
    visiveis: linhas.slice((atual - 1) * porPagina, atual * porPagina),
    setPagina,
  };
}

/** Rodapé com contagem e botões grandes o bastante para o dedo (44 px no celular). */
export function Paginacao({
  atual,
  total,
  quantidade,
  rotulo = "municípios",
  onChange,
}: {
  atual: number;
  total: number;
  quantidade: number;
  rotulo?: string;
  onChange: (pagina: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <span>
        {formatNum(quantidade)} {rotulo}
      </span>
      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <Button
          variant="outline"
          size="sm"
          className="h-11 min-w-24 sm:h-8 sm:min-w-0"
          disabled={atual <= 1}
          onClick={() => onChange(atual - 1)}
        >
          Anterior
        </Button>
        {total > 3 ? (
          <label className="flex items-center gap-1.5 tabular-nums">
            Página
            <select
              aria-label="Ir para a página"
              className="h-11 rounded-md border border-input bg-background px-1.5 text-sm text-foreground sm:h-8"
              value={atual}
              onChange={(e) => onChange(Number(e.target.value))}
            >
              {Array.from({ length: total }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
            de {total}
          </label>
        ) : (
          <span className="tabular-nums">
            Página {atual} de {total}
          </span>
        )}
        <Button
          variant="outline"
          size="sm"
          className="h-11 min-w-24 sm:h-8 sm:min-w-0"
          disabled={atual >= total}
          onClick={() => onChange(atual + 1)}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}
