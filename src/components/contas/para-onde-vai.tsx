import { BarList } from "@/components/charts/bar-list";
import { paraOndeVai, temDivisaoNova } from "@/lib/pisos";
import { cn } from "@/lib/utils";

const reais = (n: number) => (n === 0 ? "menos de R$ 1" : `R$ ${n.toLocaleString("pt-BR")}`);

/**
 * "Para onde vai cada R$ 100": despesa empenhada por área no balanço (DCA), em inteiros que
 * somam R$ 100. Não é o caminho de um imposto: tudo sai do mesmo caixa.
 */
export function ParaOndeVai({
  funcoes,
  className,
}: {
  funcoes: Record<string, number>;
  className?: string;
}) {
  const partes = paraOndeVai(funcoes);
  if (!partes.length) {
    return <p className="text-sm text-muted-foreground">O balanço não trouxe despesa por área.</p>;
  }
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <BarList
        ariaLabel="De cada R$ 100 gastos, quanto foi para cada área"
        sort={false}
        items={partes.map((p) => ({ label: p.rotulo, value: p.reais }))}
        format={reais}
        max={Math.max(...partes.map((p) => p.reais), 1)}
      />
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">
          O que entra em cada área
        </summary>
        <ul className="mt-2 flex flex-col gap-1">
          {partes.map((p) => (
            <li key={p.chave}>
              <span className="font-medium text-foreground">{p.rotulo}:</span> {p.detalhe}.
            </li>
          ))}
        </ul>
      </details>
      {!temDivisaoNova(funcoes) && (
        <p className="text-xs text-muted-foreground">
          Neste balanço, aposentadorias e dívida ainda estão somadas em "Outras áreas".
        </p>
      )}
    </div>
  );
}
