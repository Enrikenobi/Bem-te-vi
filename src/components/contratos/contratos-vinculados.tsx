import { ChartCard } from "@/components/chart-card";
import { EtiquetasSinais, LinksPncp } from "@/components/contratos/sinais-contrato";
import { Badge } from "@/components/ui/badge";
import type { FornecedoresMunicipio, SinaisMunicipio } from "@/lib/api/contracts-sinais";
import type { ContratosPncp } from "@/lib/api/contracts-v2";
import { formatarDocumento, sinaisDoContrato } from "@/lib/contratos-pncp";
import { formatReais } from "@/lib/format";

/**
 * Lista dos maiores contratos da prefeitura no PNCP (dados reais). Substitui a tabela
 * antiga, que lia contratos fictícios e por isso ficava vazia em toda cidade real.
 */
export function ContratosVinculados({
  dados,
  sinais,
  fornecedores,
}: {
  dados: ContratosPncp | null;
  sinais?: SinaisMunicipio | null;
  fornecedores?: FornecedoresMunicipio | null;
}) {
  const contratos = dados?.maiores ?? [];
  return (
    <ChartCard
      title="Contratos vinculados"
      description={
        dados
          ? contratos.length === 1
            ? `O único contrato publicado pela prefeitura no PNCP em ${dados.ano}. Valor contratado, não pago.`
            : `Os ${contratos.length} maiores contratos publicados pela prefeitura no PNCP em ${dados.ano}, do maior para o menor. Valor contratado, não pago; a data é a da assinatura, que pode ser do ano anterior.`
          : "Contratos publicados pela prefeitura no PNCP."
      }
      source="Fonte: PNCP. Cidades com até 20 mil habitantes têm até 2027 para publicar tudo lá. Fornecedor pessoa física aparece com o CPF mascarado."
    >
      {contratos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Nenhum contrato desta prefeitura publicado no PNCP no período carregado.
        </p>
      ) : (
        <ol className="flex flex-col divide-y divide-border">
          {contratos.map((c, i) => {
            const sinal = sinaisDoContrato(sinais, c, i);
            const documento = formatarDocumento(c.ni);
            return (
              <li
                key={`${c.pncp}-${c.data}-${c.valor}`}
                className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium break-words">{c.fornecedor}</p>
                    {documento && (
                      <p className="text-xs text-muted-foreground tabular-nums">{documento}</p>
                    )}
                  </div>
                  <span className="shrink-0 font-numeric text-sm font-bold tabular-nums">
                    {formatReais(c.valor)}
                  </span>
                </div>
                <p className="line-clamp-3 text-xs text-muted-foreground md:line-clamp-2">
                  {c.objeto}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                  {c.categoria && (
                    <Badge variant="secondary" className="text-xs">
                      {c.categoria}
                    </Badge>
                  )}
                  <span className="tabular-nums">
                    assinado em {c.data.split("-").reverse().join("/")}
                  </span>
                  <LinksPncp pncp={c.pncp} sinal={sinal} />
                </div>
                <EtiquetasSinais
                  sinal={sinal}
                  contrato={c}
                  ficha={c.ni ? fornecedores?.fornecedores[c.ni] : null}
                />
                {c.suspeito && (
                  <p className="text-xs text-muted-foreground">
                    Valor fora do padrão: desproporcional à receita, provável erro de digitação;
                    fora da soma.
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </ChartCard>
  );
}
