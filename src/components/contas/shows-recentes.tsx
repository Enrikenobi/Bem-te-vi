import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { useState } from "react";

import { DataSkeleton, ErrorState } from "@/components/data-state";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useShowsRecentes } from "@/hooks/use-observa-data";
import { formatReais } from "@/lib/format";
import { limparObjeto, linkPncp } from "@/lib/shows";

const INICIAL = 6;
const PASSO = 12;

const dataBr = (iso: string) => iso.split("-").reverse().join("/");

/** Últimas contratações de show publicadas no PNCP, do Brasil ou de uma UF. */
export function ShowsRecentes({ uf }: { uf: string | null }) {
  const { recentes, error, isLoading, retry } = useShowsRecentes();
  const [visiveis, setVisiveis] = useState(INICIAL);

  if (isLoading) return <DataSkeleton rows={4} />;
  if (error) {
    return (
      <ErrorState
        title="Falha ao carregar os shows mais recentes"
        description="O restante da página continua funcionando."
        onRetry={retry}
      />
    );
  }
  if (!recentes) return null;

  // No Brasil inteiro, a lista só é completa até o limite guardado por UF.
  const lista = uf
    ? recentes.contratos.filter((c) => c.uf === uf)
    : recentes.contratos.slice(0, recentes.porUf);
  if (!lista.length) return null;

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading
        title="Publicados por último"
        description={`Contratações mais novas no PNCP, pela data de publicação (não a do show). Atualizado em ${dataBr(recentes.atualizadoEm)}.`}
      />
      <Card className="p-4">
        <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          {lista.slice(0, visiveis).map((c) => {
            const link = linkPncp(c.pncp);
            return (
              <li
                key={`${c.pncp}-${c.codigoIbge}`}
                className="flex min-w-0 flex-col gap-0.5 border-b border-border py-3 text-sm"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <Link
                    to="/municipios/$id"
                    params={{ id: c.codigoIbge }}
                    className="min-w-0 font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    {c.municipio} ({c.uf})
                  </Link>
                  <span className="font-numeric shrink-0 font-bold">{formatReais(c.valor)}</span>
                </div>
                <p className="line-clamp-4 break-words text-muted-foreground">
                  {limparObjeto(c.objeto)}
                </p>
                {c.suspeito && (
                  <span className="text-xs text-muted-foreground">
                    Valor fora do padrão, fora da soma
                  </span>
                )}
                <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span className="tabular-nums">Publicado em {dataBr(c.data)}</span>
                  {link && (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-8 items-center gap-1 text-primary underline-offset-4 hover:underline"
                    >
                      Ver no PNCP <ExternalLink aria-hidden className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {visiveis < lista.length && (
          <Button
            variant="outline"
            className="mt-4 w-full sm:w-auto"
            onClick={() => setVisiveis((n) => n + PASSO)}
          >
            Mostrar mais
          </Button>
        )}
      </Card>
    </section>
  );
}
