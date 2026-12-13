import { BarList } from "@/components/charts/bar-list";
import { EtiquetasSinais, LinksPncp } from "@/components/contratos/sinais-contrato";
import { Card } from "@/components/ui/card";
import type { FornecedoresMunicipio, SinaisMunicipio } from "@/lib/api/contracts-sinais";
import type { ContratosPncp } from "@/lib/api/contracts-v2";
import {
  formatarDocumento,
  fraseConcentracao,
  fraseSemLicitacao,
  sinaisDoContrato,
} from "@/lib/contratos-pncp";
import { contagem, formatReais } from "@/lib/format";

/** Para quem a prefeitura paga: maiores fornecedores e maiores contratos publicados no PNCP. */
export function ContratosCard({
  dados,
  sinais,
  fornecedores,
}: {
  dados: ContratosPncp;
  sinais?: SinaisMunicipio | null;
  fornecedores?: FornecedoresMunicipio | null;
}) {
  const frase = fraseConcentracao(
    dados.concentracaoTop1,
    dados.concentracaoTop5,
    dados.fornecedoresQtd,
  );
  const semLicitacao = sinais?.ano === dados.ano ? fraseSemLicitacao(sinais) : null;
  return (
    <Card className="flex min-w-0 flex-col gap-4 p-5 lg:col-span-2">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">
          Com quem a prefeitura fechou contratos ({dados.ano})
        </h3>
        <p className="text-sm text-muted-foreground">
          {contagem(dados.quantidade, "contrato publicado", "contratos publicados")} no PNCP em{" "}
          {dados.ano}, somando {formatReais(dados.valor)} em valor contratado. Valor contratado não
          é o que já foi pago, e contrato de vários anos entra com o valor total. Entra pelo ano em
          que foi publicado; a data ao lado de cada contrato é a da assinatura.
        </p>
      </div>
      {(frase || semLicitacao) && (
        <div className="flex flex-col gap-1.5 rounded-lg bg-muted/60 p-3 text-sm leading-relaxed text-foreground">
          {frase && <p>{frase}</p>}
          {semLicitacao && (
            <p>
              {semLicitacao}{" "}
              <span className="text-muted-foreground">
                Dispensa e inexigibilidade são previstas em lei; contratos por emergência e de valor
                baixo entram aqui.
              </span>
            </p>
          )}
        </div>
      )}
      {/* min-w-0: sem ele, nome longo de fornecedor alarga a coluna e estoura a tela do celular. */}
      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium text-muted-foreground">Maiores fornecedores</h4>
          <BarList
            items={dados.fornecedores.slice(0, 8).map((f) => ({
              label: `${f.nome}${f.ni ? ` · ${formatarDocumento(f.ni)}` : ""}`,
              value: f.valor,
            }))}
            format={formatReais}
            ariaLabel="Maiores fornecedores da prefeitura"
          />
        </div>
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium text-muted-foreground">Maiores contratos</h4>
          <ul className="flex flex-col divide-y divide-border">
            {dados.maiores.slice(0, 5).map((c, i) => {
              const sinal = sinaisDoContrato(sinais, c, i);
              return (
                <li
                  key={`${c.pncp}-${c.data}-${c.valor}`}
                  className="flex flex-col gap-0.5 py-2 text-sm"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-numeric font-bold">{formatReais(c.valor)}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      assinado em {c.data.split("-").reverse().join("/")}
                    </span>
                  </div>
                  {c.suspeito && (
                    <span className="text-xs text-muted-foreground">
                      Valor fora do padrão: desproporcional à receita, provável erro de digitação;
                      fora da soma
                    </span>
                  )}
                  <p className="font-medium">{c.fornecedor}</p>
                  <p className="line-clamp-2 text-muted-foreground">{c.objeto}</p>
                  <EtiquetasSinais
                    sinal={sinal}
                    contrato={c}
                    ficha={c.ni ? fornecedores?.fornecedores[c.ni] : null}
                  />
                  <LinksPncp pncp={c.pncp} sinal={sinal} />
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Fonte: PNCP. Cidades com até 20 mil habitantes têm até 2027 para publicar tudo lá.
        Fornecedor pessoa física aparece com o CPF mascarado.
      </p>
    </Card>
  );
}
