import { createFileRoute, Link } from "@tanstack/react-router";
import { HandCoins, MapPin, Zap } from "lucide-react";
import { useMemo, useState } from "react";

import { DataSkeleton, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Paginacao, usePaginacao } from "@/components/paginacao";
import { SectionHeading } from "@/components/section-heading";
import { SourceNote } from "@/components/source-note";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEmendasAutor, useMunicipalFinanceData } from "@/hooks/use-observa-data";
import { ROTULO_TIPO_AUTOR } from "@/lib/api/contracts-emendas";
import { formatNum, formatReais } from "@/lib/format";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/emendas/$codigo")({
  head: () => ({
    meta: [
      { title: "Para onde foram as emendas — Bem-te-vi" },
      {
        name: "description",
        content:
          "Cidades que receberam emendas parlamentares deste autor, ano a ano, com dados do Portal da Transparência.",
      },
    ],
  }),
  component: AutorPage,
});

const POR_PAGINA = 20;

type Destino = { ibge: string; valor: number; pix: number };

function Cidades({
  destinos,
  nomes,
}: {
  destinos: Destino[];
  nomes: Map<string, { id: string; nome: string; uf: string }>;
}) {
  const { atual, total, inicio, visiveis, setPagina } = usePaginacao(destinos, POR_PAGINA);
  const maior = Math.max(...destinos.map((d) => d.valor), 0);
  return (
    <Card className="overflow-hidden p-0">
      <ol className="flex flex-col divide-y divide-border">
        {visiveis.map((d, i) => {
          const m = nomes.get(d.ibge);
          const pct = maior > 0 ? Math.max(0, (d.valor / maior) * 100) : 0;
          return (
            <li key={d.ibge} className="grid grid-cols-[minmax(0,1fr)] gap-1.5 px-4 py-3">
              <div className="flex items-baseline gap-2 text-sm">
                <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">
                  {inicio + i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  {m ? (
                    <Link
                      to="/municipios/$id"
                      params={{ id: municipioPathParam(m) }}
                      className="break-words font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {m.nome}
                    </Link>
                  ) : (
                    <span className="font-medium">Município {d.ibge}</span>
                  )}
                  {m && <span className="ml-1.5 text-xs text-muted-foreground">{m.uf}</span>}
                  {d.pix > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {d.pix >= d.valor ? "tudo" : formatReais(d.pix)} como emenda Pix
                    </span>
                  )}
                </span>
                <span className="font-numeric shrink-0 text-[0.8125rem] font-bold">
                  {formatReais(d.valor)}
                </span>
              </div>
              <div className="ml-8 h-2 rounded-full bg-muted" aria-hidden>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, background: "var(--chart-1)" }}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <Paginacao
        atual={atual}
        total={total}
        quantidade={destinos.length}
        rotulo="cidades"
        onChange={setPagina}
      />
    </Card>
  );
}

function AutorPage() {
  const { codigo } = Route.useParams();
  const { data, error, isLoading, retry } = useEmendasAutor(codigo);
  const { data: base } = useMunicipalFinanceData();
  const [anoEscolhido, setAno] = useState<string | null>(null);
  const anoAtual = new Date().getFullYear();

  const nomes = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; uf: string }>();
    for (const m of base.municipios) map.set(m.codigoIbge ?? m.id, m);
    return map;
  }, [base.municipios]);

  const anoPadrao = data?.anos.find((a) => a.ano < anoAtual)?.ano ?? data?.anos[0]?.ano;
  const ano = anoEscolhido ?? (anoPadrao ? String(anoPadrao) : "todos");

  const resumo = useMemo(() => {
    if (!data) return null;
    const anos = ano === "todos" ? data.anos : data.anos.filter((a) => String(a.ano) === ano);
    const soma = new Map<string, Destino>();
    for (const a of anos) {
      for (const [ibge, valor, pix] of a.municipios) {
        const atual = soma.get(ibge) ?? { ibge, valor: 0, pix: 0 };
        atual.valor += valor;
        atual.pix += pix;
        soma.set(ibge, atual);
      }
    }
    // Totais com todos os saldos (estornos negativos inclusos), como no ranking nacional;
    // a lista mostra só as cidades com saldo positivo.
    const todos = [...soma.values()];
    const total = todos.reduce((s, d) => s + d.valor, 0);
    const pix = todos.reduce((s, d) => s + d.pix, 0);
    const destinos = todos.filter((d) => d.valor > 0).sort((a, b) => b.valor - a.valor);
    const ufs = new Map<string, number>();
    for (const d of destinos) {
      const uf = nomes.get(d.ibge)?.uf;
      if (uf) ufs.set(uf, (ufs.get(uf) ?? 0) + d.valor);
    }
    const principalUf = [...ufs.entries()].sort((a, b) => b[1] - a[1])[0];
    return { destinos, total, pix, principalUf };
  }, [data, ano, nomes]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Carregando autor"
          back={{ to: "/emendas", label: "Quem manda emendas" }}
        />
        <DataSkeleton rows={8} />
      </div>
    );
  }
  if (error || !data || !resumo) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Autor não encontrado"
          back={{ to: "/emendas", label: "Quem manda emendas" }}
        />
        <ErrorState
          title="Autor não encontrado"
          description="Não achamos emendas pagas a prefeituras com este código."
          onRetry={retry}
        />
      </div>
    );
  }

  const periodo =
    ano === "todos" ? `de ${data.anos.at(-1)?.ano} a ${data.anos[0]?.ano}` : `em ${ano}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={data.nome}
        eyebrow={ROTULO_TIPO_AUTOR[data.tipo]}
        description="Para quais cidades foram as emendas pagas às prefeituras."
        back={{ to: "/emendas", label: "Quem manda emendas" }}
      />

      <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
        <p className="text-sm text-muted-foreground">
          {resumo.destinos.length > 0
            ? `${formatReais(resumo.total)} pagos a ${formatNum(resumo.destinos.length)} ${resumo.destinos.length === 1 ? "prefeitura" : "prefeituras"} ${periodo}.`
            : `Nenhum pagamento a prefeituras ${periodo}.`}
        </p>
        <Select value={ano} onValueChange={setAno}>
          <SelectTrigger className="h-10 w-full md:w-48" aria-label="Escolher o ano">
            <SelectValue placeholder="Ano" />
          </SelectTrigger>
          <SelectContent>
            {data.anos.map((a) => (
              <SelectItem key={a.ano} value={String(a.ano)}>
                {a.ano}
                {a.ano >= anoAtual ? " (parcial)" : ""}
              </SelectItem>
            ))}
            {data.anos.length > 1 && <SelectItem value="todos">Todos os anos</SelectItem>}
          </SelectContent>
        </Select>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard
          label={`Pago às prefeituras ${periodo}`}
          value={formatReais(resumo.total)}
          hint={`${formatNum(resumo.destinos.length)} cidades`}
          icon={HandCoins}
        />
        <KpiCard
          label='Como "emenda Pix"'
          value={formatReais(resumo.pix)}
          hint={
            resumo.total > 0
              ? `${Math.round((resumo.pix / resumo.total) * 100)}% do total`
              : undefined
          }
          icon={Zap}
        />
        <KpiCard
          label="Estado que mais recebeu"
          value={resumo.principalUf?.[0] ?? "—"}
          hint={resumo.principalUf ? formatReais(resumo.principalUf[1]) : undefined}
          icon={MapPin}
        />
      </div>

      {resumo.destinos.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionHeading
            title="Cidades que receberam"
            description={`${formatNum(resumo.destinos.length)} ${resumo.destinos.length === 1 ? "prefeitura" : "prefeituras"} ordenadas pelo valor pago ${periodo}.`}
          />
          <Cidades key={ano} destinos={resumo.destinos} nomes={nomes} />
        </section>
      )}

      <SourceNote title="Fonte e notas">
        Indicar emendas faz parte do mandato; a lista mostra para onde o dinheiro foi, não aponta
        irregularidade. Entram só pagamentos à prefeitura e aos fundos municipais, pelo ano do
        pagamento. Fonte: Portal da Transparência (CGU).
      </SourceNote>
    </div>
  );
}
