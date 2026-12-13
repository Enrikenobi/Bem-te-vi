import type { FontesAno } from "@/lib/api/contracts-v2";
import { cadaCem, fraseDeFora } from "@/lib/contas";
import { formatReais } from "@/lib/format";
import { cn } from "@/lib/utils";

// Inteiros pelo método dos maiores restos: as partes mostradas somam exatamente R$ 100.
const reais = (p: { reais: number }) =>
  p.reais === 0 ? "menos de R$ 1" : `R$ ${p.reais.toLocaleString("pt-BR")}`;

/** "De onde vem cada R$ 100": barra empilhada única + legenda com o valor de cada parte. */
export function CadaCem({
  fontes,
  ano,
  className,
  compacto = false,
  ente,
}: {
  fontes: FontesAno;
  ano: number;
  className?: string;
  compacto?: boolean;
  /** Quem arrecada: "pela própria cidade" (padrão) ou "pelo próprio estado". */
  ente?: string;
}) {
  const partes = cadaCem(fontes).filter((p) => p.porCem >= 0.05);
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {!compacto && (
        <p className="text-sm leading-relaxed text-foreground">{fraseDeFora(partes, ente)}</p>
      )}
      <div
        className="flex h-9 w-full overflow-hidden rounded-lg"
        role="img"
        aria-label={partes.map((p) => `${p.rotulo}: ${reais(p)}`).join("; ")}
      >
        {partes.map((p) => (
          <div
            key={p.chave}
            className="flex items-center justify-center border-r-2 border-card text-[0.7rem] font-bold text-white last:border-r-0"
            style={{ width: `${p.porCem}%`, background: p.cor }}
            title={`${p.rotulo}: ${reais(p)} de cada R$ 100`}
          >
            {p.porCem >= 8 ? p.reais : ""}
          </div>
        ))}
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {partes.map((p) => (
          <li key={p.chave} className="flex items-start gap-2.5">
            <span
              aria-hidden
              className="mt-1 h-3 w-3 shrink-0 rounded-sm"
              style={{ background: p.cor }}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium text-foreground">{p.rotulo}</span>
                <span className="font-numeric shrink-0 font-bold">{reais(p)}</span>
              </div>
              {!compacto && (
                <p className="text-xs text-muted-foreground">
                  {p.detalhe} · {formatReais(p.valor)} em {ano}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
