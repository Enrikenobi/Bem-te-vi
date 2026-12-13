import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

type Level = "Crítico" | "Atenção" | "Info" | "Saudável";

// Estado nunca só pela cor: cada nível tem ícone + rótulo.
const styles: Record<Level, { className: string; icon: typeof Info }> = {
  Crítico: {
    className: "border-destructive/30 bg-destructive/8 text-destructive",
    icon: AlertOctagon,
  },
  Atenção: {
    className: "border-warning/40 bg-warning/12 text-warning-ink",
    icon: AlertTriangle,
  },
  Info: {
    className: "border-highlight/25 bg-highlight/8 text-highlight",
    icon: Info,
  },
  Saudável: {
    className: "border-success/30 bg-success/8 text-success",
    icon: CheckCircle2,
  },
};

const significado: Record<Level, string> = {
  Crítico: "Crítico: passou do limite legal ou do critério de alerta",
  Atenção: "Atenção: perto do limite ou com sinal a observar",
  Info: "Informativo: sem dado suficiente para classificar",
  Saudável: "Saudável: dentro dos limites",
};

export function SeverityBadge({ level, className }: { level: Level; className?: string }) {
  const { className: tone, icon: Icon } = styles[level];
  return (
    <span
      title={significado[level]}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        tone,
        className,
      )}
    >
      <Icon aria-hidden className="h-3 w-3" />
      {level}
    </span>
  );
}
