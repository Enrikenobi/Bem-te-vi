import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, Flag, Receipt, Store } from "lucide-react";
import { useState } from "react";

import { DataSkeleton, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCotaParlamentar } from "@/hooks/use-observa-data";
import {
  type AnoCota,
  type NotaCota,
  ROTULO_CASA,
  formatCnpj,
  linkOficial,
} from "@/lib/api/contracts-cotas";
import { contagem, formatDateBR, formatNum, formatReais } from "@/lib/format";

export const Route = createFileRoute("/cotas/$chave")({
  head: () => ({
    meta: [
      { title: "Gasto da cota parlamentar — Bem-te-vi" },
      {
        name: "description",
        content:
          "Como este parlamentar usou a cota: gasto por tipo, maiores fornecedores e sinais para conferir, com dados oficiais da Câmara e do Senado.",
      },
    ],
  }),
  component: ParlamentarPage,
});

function Barra({ parte }: { parte: number }) {
  return (
    <div className="h-2 rounded-full bg-muted" aria-hidden>
      <div
        className="h-full rounded-full"
        style={{
          width: `${Math.max(0, Math.min(100, parte * 100))}%`,
          background: "var(--chart-1)",
        }}
      />
    </div>
  );
}

function Nota({ n, extra }: { n: NotaCota; extra?: string }) {
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words font-medium">
          {n.fornecedor || "Fornecedor não informado"}
          {n.doc && (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {formatCnpj(n.doc)}
            </span>
          )}
        </span>
        <span className="font-numeric shrink-0 font-bold">{formatReais(n.valor)}</span>
      </div>
      <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
        {n.data && <span>{formatDateBR(n.data)}</span>}
        {n.numero && <span>nota {n.numero}</span>}
        <span>{n.tipo}</span>
        {extra && <span className="text-amber-800 dark:text-amber-300">{extra}</span>}
        {n.url && (
          <a
            href={n.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
          >
            ver a nota <ExternalLink aria-hidden className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}

function Sinais({ a, casa }: { a: AnoCota; casa: string }) {
  const { repetidas, foraDoAr, foraDaCurva } = a.sinais;
  const nenhum = !repetidas.quantidade && !foraDoAr.quantidade && !foraDaCurva.length;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Flag aria-hidden className="h-4 w-4 text-amber-600" /> Sinais para conferir
      </h2>
      <p className="text-sm text-muted-foreground">
        São padrões que valem uma olhada no documento oficial. Podem ter explicação simples (uma
        nota lançada em duas parcelas, um CNPJ que mudou de situação depois). Não são acusação.
      </p>
      {nenhum && (
        <Card className="p-4 text-sm text-muted-foreground">
          Nenhum sinal neste ano pelas regras do site.
        </Card>
      )}
      {foraDaCurva.length > 0 && (
        <Card className="flex flex-col gap-3 p-4">
          <h3 className="font-medium">Gasto bem acima dos pares</h3>
          <p className="text-xs text-muted-foreground">
            Total do ano no tipo de despesa ao menos 3 vezes a mediana de quem tem o mesmo cargo
            {casa === "camara" ? " e é do mesmo estado" : ""}, e R$ 20 mil acima dela.
          </p>
          <ul className="flex flex-col gap-2">
            {foraDaCurva.map((s) => (
              <li key={s.tipo} className="text-sm">
                <span className="font-medium">{s.tipo}</span>: {formatReais(s.total)}, contra
                mediana de {formatReais(s.mediana)} entre {s.pares}{" "}
                {casa === "camara" ? `deputados de ${s.uf}` : "senadores"}
                {s.vezes ? ` (${s.vezes.toLocaleString("pt-BR")} vezes)` : ""}.
              </li>
            ))}
          </ul>
        </Card>
      )}
      {foraDoAr.quantidade > 0 && (
        <Card className="flex flex-col gap-3 p-4">
          <h3 className="font-medium">
            Fornecedor fora do ar na data da nota: {contagem(foraDoAr.quantidade, "nota", "notas")},{" "}
            {formatReais(foraDoAr.valor)}
          </h3>
          <p className="text-xs text-muted-foreground">
            Pelo cadastro da Receita Federal, o CNPJ ainda não existia ou já estava baixado, inapto,
            suspenso ou nulo quando a nota foi emitida.
          </p>
          <ul className="flex flex-col divide-y divide-border">
            {foraDoAr.itens.map((n, i) => (
              <li key={i} className="py-2">
                <Nota n={n} extra={n.motivo} />
              </li>
            ))}
          </ul>
          {foraDoAr.quantidade > foraDoAr.itens.length && (
            <p className="text-xs text-muted-foreground">
              Mostrando as {foraDoAr.itens.length} maiores.
            </p>
          )}
        </Card>
      )}
      {repetidas.quantidade > 0 && (
        <Card className="flex flex-col gap-3 p-4">
          <h3 className="font-medium">
            Mesma nota reembolsada mais de uma vez:{" "}
            {contagem(repetidas.quantidade, "caso", "casos")}, {formatReais(repetidas.valorExtra)} a
            mais
          </h3>
          <p className="text-xs text-muted-foreground">
            Mesmo fornecedor, mesmo número de nota e mesmo valor em reembolsos diferentes. Passagens
            aéreas ficam de fora.
          </p>
          <ul className="flex flex-col divide-y divide-border">
            {repetidas.itens.map((g, i) => (
              <li key={i} className="flex flex-col gap-2 py-2">
                {g.map((n, j) => (
                  <Nota key={j} n={n} />
                ))}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

function ParlamentarPage() {
  const { chave } = Route.useParams();
  const { data, error, isLoading, retry } = useCotaParlamentar(chave);
  const [anoEscolhido, setAno] = useState<string | null>(null);
  const anoAtual = new Date().getFullYear();
  const anos = data ? Object.keys(data.anos).sort() : [];
  const anoPadrao = anos.filter((a) => Number(a) < anoAtual).at(-1) ?? anos.at(-1);
  const ano = anoEscolhido ?? anoPadrao ?? "";
  const a = data?.anos[ano];

  return (
    <div className="flex flex-col gap-6">
      <Button asChild variant="ghost" size="sm" className="w-fit">
        <Link to="/cotas">
          <ArrowLeft aria-hidden className="h-4 w-4" /> Todos os parlamentares
        </Link>
      </Button>
      {isLoading && <DataSkeleton rows={6} />}
      {error && (
        <ErrorState
          title="Falha ao carregar"
          description="Não foi possível carregar este parlamentar."
          onRetry={retry}
        />
      )}
      {data && (
        <>
          <PageHeader
            title={data.nome}
            description={[ROTULO_CASA[data.casa], data.partido, data.uf]
              .filter(Boolean)
              .join(" · ")}
          />
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <a
              href={linkOficial(data.casa, data.id)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
            >
              Página oficial na {data.casa === "camara" ? "Câmara" : "Senado"}
              <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </a>
            <Select value={ano} onValueChange={setAno}>
              <SelectTrigger className="h-10 w-full md:w-48" aria-label="Escolher o ano">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {[...anos].reverse().map((x) => (
                  <SelectItem key={x} value={x}>
                    {x}
                    {Number(x) >= anoAtual ? " (parcial)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Card>

          {a && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <KpiCard
                  label={`Gasto da cota em ${ano}`}
                  value={formatReais(a.total)}
                  hint={contagem(a.notas, "nota", "notas")}
                  icon={Receipt}
                />
                <KpiCard
                  label="Maior fornecedor"
                  value={a.fornecedores[0] ? formatReais(a.fornecedores[0].total) : "—"}
                  hint={a.fornecedores[0]?.nome}
                  icon={Store}
                />
                <KpiCard
                  label="Sinais para conferir"
                  value={formatNum(
                    a.sinais.repetidas.quantidade +
                      a.sinais.foraDoAr.quantidade +
                      a.sinais.foraDaCurva.length,
                  )}
                  icon={Flag}
                />
              </div>

              <Sinais a={a} casa={data.casa} />

              <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold">No que gastou</h2>
                <Card className="flex flex-col gap-3 p-4">
                  {a.porTipo.map(([tipo, total, notas]) => (
                    <div key={tipo} className="flex flex-col gap-1">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 break-words">
                          {tipo}
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            {contagem(notas, "nota", "notas")}
                          </span>
                        </span>
                        <span className="font-numeric shrink-0 font-bold">
                          {formatReais(total)}
                        </span>
                      </div>
                      <Barra parte={a.total > 0 ? total / a.total : 0} />
                    </div>
                  ))}
                </Card>
              </section>

              <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold">Maiores fornecedores</h2>
                <Card className="flex flex-col divide-y divide-border p-0">
                  {a.fornecedores.map((f) => (
                    <div key={f.doc + f.nome} className="flex flex-col gap-1 px-4 py-3">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 break-words font-medium">
                          {f.nome}
                          {f.doc && (
                            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                              {formatCnpj(f.doc)}
                            </span>
                          )}
                        </span>
                        <span className="font-numeric shrink-0 font-bold">
                          {formatReais(f.total)}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {contagem(f.notas, "nota", "notas")}
                        {f.parte != null &&
                          ` · ${(f.parte * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do gasto do ano`}
                      </div>
                    </div>
                  ))}
                </Card>
              </section>
            </>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground">
            Fonte:{" "}
            <a
              href={data.fonteUrl}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline-offset-4 hover:underline"
            >
              {data.fonte}
            </a>
            ; situação dos CNPJs pela Receita Federal. Partido e UF são os da nota mais recente.
          </p>
        </>
      )}
    </div>
  );
}
