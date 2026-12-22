import { Check, Download } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { formatNum } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Botão padronizado para baixar o recorte filtrado atual em CSV (UTF-8, Excel pt-BR). */
export function ExportCsvButton({
  onClick,
  count,
  label = "Exportar CSV",
  disabled = false,
  className,
}: {
  onClick: () => void;
  count?: number;
  label?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [baixado, setBaixado] = useState(false);

  const handleClick = () => {
    onClick();
    setBaixado(true);
    setTimeout(() => setBaixado(false), 1800);
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={handleClick}
      className={cn("h-10 gap-1.5 md:h-9", className)}
      title={
        count != null ? `Baixar ${formatNum(count)} registros filtrados em CSV` : "Baixar em CSV"
      }
    >
      {baixado ? (
        <>
          <Check aria-hidden className="h-3.5 w-3.5 text-success" />
          CSV baixado
        </>
      ) : (
        <>
          <Download aria-hidden className="h-3.5 w-3.5" />
          <span>{label}</span>
          {count != null && count > 0 && (
            <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">
              ({formatNum(count)})
            </span>
          )}
        </>
      )}
    </Button>
  );
}
