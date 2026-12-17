import { createFileRoute, Link } from "@tanstack/react-router";
import { Building, Scale, ShieldAlert, TrendingDown, Users, Wallet } from "lucide-react";

import { CadaCem } from "@/components/contas/cada-cem";
import { Compartilhar } from "@/components/contas/compartilhar";
import { EmendasLista } from "@/components/contas/emendas-lista";
import { ParaOndeVai } from "@/components/contas/para-onde-vai";
import { PisosCard } from "@/components/contas/pisos-card";
import { SemaforoFiscal } from "@/components/contas/semaforo-fiscal";
import { DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { SectionHeading } from "@/components/section-heading";
import { StickySectionNav } from "@/components/sticky-section-nav";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useEstadosData } from "@/hooks/use-observa-data";
import { cadaCem, fraseDeFora, governoDe, semaforoEstado, ultimoAnoFontes } from "@/lib/contas";
import { formatNum, formatReais } from "@/lib/format";

export const Route = createFileRoute("/estados/$uf")({
  head: ({ params }) => ({
    meta: [
      { title: `Contas do governo de ${params.uf.toUpperCase()} — Bem-te-vi` },
      {
        name: "description",
        content: `O governo de ${params.uf.toUpperCase()} gasta mais do que arrecada? De onde vem o dinheiro, nota do Tesouro e as cidades do estado no vermelho.`,
      },
    ],
  }),
  component: EstadoPage,
});

function EstadoPage() {
  const uf = Route.useParams().uf.toUpperCase();
  const { estados, anoBase, error, isLoading, disponivel, retry } = useEstadosData();
  const estado = estados.find((e) => e.uf === uf);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={`Carregando ${uf}`} back={{ to: "/estados", label: "Estados" }} />
        <DataSkeleton rows={8} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={uf} back={{ to: "/estados", label: "Estados" }} />
        <ErrorState title="Falha ao carregar o estado" onRetry={retry} />
      </div>
    );
  }
  if (!disponivel || !estado) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={uf} back={{ to: "/estados", label: "Estados" }} />
        <EmptyState
          title="Estado não encontrado"
          description="Confira a sigla ou aguarde a próxima atualização da base pública."
        />
      </div>
    );
  }

  const ultimo = ultimoAnoFontes(estado.fontes);
  const luzes = semaforoEstado(estado);
  const m = estado.municipios;
  const anoDespesas = estado.serieHistorica.at(-1)?.exercicio ?? null;
  const frases = [
    `${governoDe(estado.nome)}: ${luzes[0].frase[0].toLowerCase()}${luzes[0].frase.slice(1)}`,
    ...(ultimo ? [fraseDeFora(cadaCem(ultimo[1]), "pelo próprio estado")] : []),
    ...(m
      ? [
          `${formatNum(m.deficitUltimoAno)} das ${formatNum(m.comDados)} prefeituras do estado gastaram mais do que arrecadaram.`,
        ]
      : []),
  ];

  const sectionNavItems = [
    { id: "contas-estado", label: "Contas do governo" },
    ...(m ? [{ id: "prefeituras", label: "Prefeituras do estado" }] : []),
    { id: "emendas-estado", label: "Emendas e compartilhar" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={governoDe(estado.nome)}
        eyebrow={`${estado.uf} · ${estado.regiao} · ${formatNum(estado.populacao)} habitantes`}
        description="Contas do governo estadual, origem e destino dos recursos e panorama das prefeituras do estado."
        back={{ to: "/estados", label: "Estados" }}
      />

      <StickySectionNav items={sectionNavItems} />

      <section id="contas-estado" className="flex scroll-mt-32 flex-col gap-4">
        <SectionHeading title="As contas do governo estadual" />
        <SemaforoFiscal luzes={luzes} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {ultimo && (
          <Card className="flex flex-col gap-3 p-4 sm:p-5">
            <h3 className="text-base font-semibold">De onde vem cada R$ 100 ({ultimo[0]})</h3>
            <CadaCem fontes={ultimo[1]} ano={ultimo[0]} ente="pelo próprio estado" />
          </Card>
        )}
        {anoDespesas != null && Object.keys(estado.despesasFuncao).length > 0 && (
          <Card className="flex flex-col gap-3 p-4 sm:p-5">
            <h3 className="text-base font-semibold">Para onde vai cada R$ 100 ({anoDespesas})</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              ICMS, IPVA e repasses da União entram no mesmo caixa. Isto é como o governo do estado
              gastou o caixa todo, por área.
            </p>
            <ParaOndeVai funcoes={estado.despesasFuncao} />
          </Card>
        )}
        {anoDespesas != null && (
          <PisosCard pisos={estado.pisos} exercicio={anoDespesas} ente="o governo do estado" />
        )}
        <Card className="flex flex-col gap-3 p-4 sm:p-5">
          <h3 className="text-base font-semibold">Receita e despesa por ano</h3>
          <Table className="text-[0.8125rem] sm:table-fixed sm:text-sm [&_td]:px-1.5 [&_td]:whitespace-nowrap sm:[&_td]:px-4 [&_th]:px-1.5 sm:[&_th]:px-4">
            <TableHeader>
              <TableRow>
                <TableHead className="text-center text-xs">Ano</TableHead>
                <TableHead className="text-center text-xs">Arrecadou</TableHead>
                <TableHead className="text-center text-xs">Gastou</TableHead>
                <TableHead className="text-center text-xs">Resultado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...estado.serieHistorica].reverse().map((s) => (
                <TableRow key={s.exercicio}>
                  <TableCell className="text-center tabular-nums">{s.exercicio}</TableCell>
                  <TableCell className="text-center tabular-nums">
                    {formatReais(s.receita * 1e6)}
                  </TableCell>
                  <TableCell className="text-center tabular-nums">
                    {formatReais(s.despesa * 1e6)}
                  </TableCell>
                  <TableCell
                    className={`text-center tabular-nums ${s.receita < s.despesa ? "font-semibold text-destructive" : ""}`}
                  >
                    {formatReais((s.receita - s.despesa) * 1e6)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>

      {m && (
        <section id="prefeituras" className="flex scroll-mt-32 flex-col gap-4">
          <SectionHeading
            title={`As ${formatNum(m.total)} prefeituras de ${estado.nome}`}
            description={`${formatNum(m.comDados)} com balanço entregue ao Tesouro.`}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ["Gastaram mais do que arrecadaram", m.deficitUltimoAno, Scale],
                ["No vermelho em 3 anos ou mais", m.deficitCronico, TrendingDown],
                ["Não pagam a própria estrutura", m.naoSustentam, Building],
                ["Caixa no vermelho", m.caixaNegativo, Wallet],
                ["Salários acima do limite", m.pessoalAcimaLimite, Users],
                ["Nota C ou D do Tesouro", m.capagCD, ShieldAlert],
              ] as const
            ).map(([rotulo, n, Icon]) => (
              <KpiCard
                key={rotulo}
                label={rotulo}
                value={formatNum(n)}
                icon={Icon}
                hint={
                  m.comDados ? `${Math.round((n / m.comDados) * 100)}% das prefeituras` : undefined
                }
              />
            ))}
          </div>
          {m.pisosComDado ? (
            <p className="text-sm text-muted-foreground">
              Das {formatNum(m.pisosComDado)} prefeituras com o relatório do fim do ano,{" "}
              {formatNum(m.abaixoPisoEducacao ?? 0)} declararam menos que o mínimo de educação e{" "}
              {formatNum(m.abaixoPisoSaude ?? 0)}, menos que o de saúde.{" "}
              <Link to="/impostos" className="text-primary underline-offset-4 hover:underline">
                Ver quais
              </Link>
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            As prefeituras do estado receberam {formatReais(m.emendas * 1e6)} em emendas
            parlamentares no último ano.{" "}
            <Link to="/contas" className="text-primary underline-offset-4 hover:underline">
              Ver a lista das cidades
            </Link>
          </p>
        </section>
      )}

      <section id="emendas-estado" className="grid scroll-mt-32 gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4 sm:p-5">
          <h3 className="text-base font-semibold">Emendas pagas ao governo estadual</h3>
          <EmendasLista
            emendas={estado.emendas}
            populacao={estado.populacao}
            anoReferencia={anoBase ?? undefined}
          />
        </Card>
        <Compartilhar
          titulo={governoDe(estado.nome)}
          subtitulo="Contas públicas estaduais"
          frases={frases}
          caminho={`/estados/${uf.toLowerCase()}`}
          arquivo={`observa-${uf.toLowerCase()}`}
        />
      </section>
    </div>
  );
}
