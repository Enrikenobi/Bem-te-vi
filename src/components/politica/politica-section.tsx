import { Link } from "@tanstack/react-router";
import { AlertTriangle, Landmark, UserRound, Users } from "lucide-react";
import { useState } from "react";

import { BarList } from "@/components/charts/bar-list";
import { DataSkeleton } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { SectionHeading } from "@/components/section-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePoliticaMunicipio } from "@/hooks/use-observa-data";
import type { Governo, PoliticaMunicipio } from "@/lib/api/contracts-politica";
import { formatDateBR, formatNum, formatReais } from "@/lib/format";
import {
  alertaCamara,
  fraseComparacao,
  fraseSaida,
  papelEmExercicio,
  pct1,
  reaisCheio,
} from "@/lib/politica";

type Pessoa = NonNullable<Governo["prefeito"]>;

function Detalhes({ pessoa }: { pessoa: Partial<Pessoa> }) {
  const itens = [
    pessoa.idade ? `${pessoa.idade} anos na eleição` : null,
    pessoa.instrucao,
    pessoa.ocupacao,
    pessoa.bens != null ? `Bens declarados: ${formatReais(pessoa.bens)}` : null,
  ].filter(Boolean);
  if (!itens.length) return null;
  return <p className="text-sm leading-relaxed text-muted-foreground">{itens.join(" · ")}</p>;
}

function Eleito({ governo, saiu }: { governo: Governo; saiu: boolean }) {
  const p = governo.prefeito;
  if (!p) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          {saiu && (
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Eleito em {governo.eleicao}
            </p>
          )}
          <p
            className={
              saiu ? "text-base font-semibold leading-tight" : "text-xl font-semibold leading-tight"
            }
          >
            {p.nomeUrna}
          </p>
          <p className="text-sm text-muted-foreground">
            {p.nome} · <span className="font-medium text-foreground">{p.partido}</span>
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          {p.suplementar && <Badge variant="outline">Eleição suplementar</Badge>}
          {p.reeleito && <Badge variant="secondary">Reeleito</Badge>}
        </div>
      </div>
      {p.votos != null && (
        <p className="text-sm">
          <span className="font-numeric font-bold">{formatNum(p.votos)}</span> votos
          {p.votosPct != null && <> ({pct1(p.votosPct)} dos válidos)</>}
          {p.eleicao && (
            <span className="text-muted-foreground"> em {formatDateBR(p.eleicao)}</span>
          )}
        </p>
      )}
      {!saiu && <Detalhes pessoa={p} />}
    </div>
  );
}

function PrefeitoCard({ governo }: { governo: Governo }) {
  const p = governo.prefeito;
  if (!p) return null;
  const ex = governo.exercicio;
  const atual = ex?.emExercicio;
  const feminino = (g?: string) => !!g?.toLowerCase().startsWith("femin");
  const papel = atual
    ? papelEmExercicio(atual.papel, governo.eleicao, feminino(atual.genero))
    : null;

  if (!ex) {
    return (
      <Card className="flex flex-col gap-3 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <UserRound aria-hidden className="h-4 w-4 text-primary" />
          {feminino(p.genero) ? "Prefeita eleita" : "Prefeito eleito"} ({governo.mandato})
        </div>
        <Eleito governo={governo} saiu={false} />
        <p className="text-xs text-muted-foreground">
          Nenhuma troca registrada nas nossas fontes (candidaturas de 2026 no TSE e lista de mortes
          e cassações com fonte). Se souber de uma, avise pelo GitHub.
        </p>
        {governo.vice && (
          <p className="border-t border-border pt-3 text-sm text-muted-foreground">
            Vice: <span className="font-medium text-foreground">{governo.vice.nomeUrna}</span> (
            {governo.vice.partido})
          </p>
        )}
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <UserRound aria-hidden className="h-4 w-4 text-primary" />
          {atual
            ? `${feminino(atual.genero) ? "Prefeita" : "Prefeito"} em exercício`
            : "Prefeito em exercício"}
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          <Badge>Em exercício</Badge>
          {ex.definitivo === false && <Badge variant="outline">Interino</Badge>}
        </div>
      </div>
      {atual ? (
        <div>
          <p className="text-xl font-semibold leading-tight">{atual.nomeUrna}</p>
          <p className="text-sm text-muted-foreground">
            {[atual.nome && atual.nome !== atual.nomeUrna ? atual.nome : null, atual.partido]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {papel && <p className="text-sm text-muted-foreground">{papel}</p>}
        </div>
      ) : (
        <p className="text-sm">
          O nome de quem governa agora não está em nenhuma base oficial nacional
          {ex.viceSaiu &&
            `: o vice, ${ex.viceSaiu.nomeUrna}, também disputou a eleição de ${ex.viceSaiu.candidatura.ano}`}
          . Confira no site da prefeitura ou da câmara.
        </p>
      )}
      <p className="text-sm">{fraseSaida(ex)}</p>
      {ex.nota && <p className="text-xs text-muted-foreground">{ex.nota}</p>}
      <div className="border-t border-border pt-3">
        <Eleito governo={governo} saiu />
      </div>
      <p className="text-xs text-muted-foreground">
        Fonte da troca:{" "}
        <a
          href={ex.fonte.url}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2 hover:text-foreground"
        >
          {ex.fonte.titulo}
        </a>
        {ex.dataPrazo &&
          ". O TSE não informa o dia exato da renúncia, só que ela é obrigatória até essa data"}
        .
      </p>
    </Card>
  );
}

function CamaraComposicao({ governo }: { governo: Governo }) {
  const c = governo.camara;
  if (!c) return null;
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        <Users aria-hidden className="h-4 w-4 text-primary" />
        Câmara de vereadores ({governo.mandato})
      </div>
      <div className="grid grid-cols-3 gap-3 text-center">
        <div>
          <p className="font-numeric text-2xl font-bold text-primary">{c.vagas}</p>
          <p className="text-xs text-muted-foreground">vereadores</p>
        </div>
        <div>
          <p className="font-numeric text-2xl font-bold text-primary">{c.mulheres}</p>
          <p className="text-xs text-muted-foreground">mulheres</p>
        </div>
        <div>
          <p className="font-numeric text-2xl font-bold text-primary">{pct1(c.renovacaoPct)}</p>
          <p className="text-xs text-muted-foreground">novos na casa</p>
        </div>
      </div>
      <BarList
        ariaLabel="Vereadores por partido"
        items={c.partidos.slice(0, 8).map((p) => ({ label: p.sigla, value: p.vereadores }))}
        format={(v) => `${v} ${v === 1 ? "cadeira" : "cadeiras"}`}
      />
      {c.partidos.length > 8 && (
        <p className="text-xs text-muted-foreground">
          Mais {c.partidos.length - 8} partidos com menos cadeiras.
        </p>
      )}
    </Card>
  );
}

function Vereadores({ governo }: { governo: Governo }) {
  const [todos, setTodos] = useState(false);
  const lista = governo.camara?.vereadores ?? [];
  if (!lista.length) return null;
  const visiveis = todos ? lista : lista.slice(0, 10);
  return (
    <Card className="p-5">
      <h3 className="mb-3 text-base font-semibold">Vereadores eleitos em {governo.eleicao}</h3>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>Partido</TableHead>
              <TableHead className="text-right">Votos</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Bens declarados</TableHead>
              <TableHead className="hidden md:table-cell">Ocupação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visiveis.map((v) => (
              <TableRow key={`${v.nome}-${v.partido}`}>
                <TableCell>
                  <span className="font-medium">{v.nomeUrna}</span>
                  {v.reeleito && (
                    <Badge variant="secondary" className="ml-2 align-middle text-[0.6875rem]">
                      reeleito
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{v.partido}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {v.votos != null ? formatNum(v.votos) : "—"}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {v.bens != null ? formatReais(v.bens) : "—"}
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {v.ocupacao ?? "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {lista.length > 10 && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setTodos((t) => !t)}>
          {todos ? "Mostrar só os 10 mais votados" : `Ver os ${lista.length} vereadores`}
        </Button>
      )}
    </Card>
  );
}

function Historico({ governo }: { governo: Governo }) {
  if (!governo.prefeitos.length) return null;
  const legislaturas = new Map(governo.legislaturas.map((l) => [l.mandato, l]));
  return (
    <Card className="p-5">
      <h3 className="mb-3 text-base font-semibold">Quem governou desde 2009</h3>
      <ol className="flex flex-col">
        {governo.exercicio?.emExercicio && (
          <li className="grid gap-0.5 border-b border-border py-2.5 sm:grid-cols-[110px_1fr_auto] sm:items-baseline sm:gap-3">
            <span className="font-numeric text-sm text-muted-foreground">
              {governo.exercicio.data
                ? `desde ${governo.exercicio.data.slice(5, 7)}/${governo.exercicio.data.slice(0, 4)}`
                : "agora"}
            </span>
            <span className="text-sm">
              <span className="font-medium">{governo.exercicio.emExercicio.nomeUrna}</span>
              {governo.exercicio.emExercicio.partido &&
                ` (${governo.exercicio.emExercicio.partido})`}
              <span className="text-muted-foreground"> · em exercício</span>
            </span>
          </li>
        )}
        {governo.prefeitos.map((p) => {
          const leg = legislaturas.get(p.mandato);
          return (
            <li
              key={`${p.mandato}-${p.eleicao}-${p.nome}`}
              className="grid gap-0.5 border-b border-border py-2.5 last:border-0 sm:grid-cols-[110px_1fr_auto] sm:items-baseline sm:gap-3"
            >
              <span className="font-numeric text-sm text-muted-foreground">{p.mandato}</span>
              <span className="text-sm">
                <span className="font-medium">{p.nomeUrna}</span> ({p.partido})
                {p.suplementar && p.eleicao && (
                  <span className="text-muted-foreground">
                    {" "}
                    · eleição suplementar em {formatDateBR(p.eleicao)}
                  </span>
                )}
              </span>
              {leg && !p.suplementar && (
                <span className="text-xs text-muted-foreground">
                  Câmara: {leg.vagas} cadeiras
                  {leg.renovacaoPct != null && `, ${pct1(leg.renovacaoPct)} novos`}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        Fonte: TSE, eleições municipais de 2008 a 2024 e suplementares. Quem assumiu no meio do
        mandato aparece quando sabemos por fonte verificável: renúncia para disputar a eleição de
        2026 (TSE) ou morte e cassação registradas com fonte.
      </p>
    </Card>
  );
}

function CustoCamara({ dados }: { dados: PoliticaMunicipio }) {
  const { serie, rgf, pares } = dados.camara;
  const ultimo = serie.at(-1);
  if (!ultimo) return null;
  const alertas = alertaCamara(dados.camara);
  const fraseHab = fraseComparacao(pares?.porHabitante, dados.faixa, "reais");
  const fraseVer = fraseComparacao(pares?.porVereador, dados.faixa, "reaisCurto");
  const frasePropria = fraseComparacao(pares?.pctReceitaPropria, dados.faixa, "pct");

  return (
    <div className="flex flex-col gap-4">
      {alertas.map((a) => (
        <Card
          key={a}
          className="flex gap-3 border-l-4 border-l-destructive p-4 text-sm leading-relaxed"
        >
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          {a}
        </Card>
      ))}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label={`Custo da câmara em ${ultimo.exercicio}`}
          value={formatReais(ultimo.despesa)}
          hint={
            ultimo.pctDespesaTotal != null
              ? `${pct1(ultimo.pctDespesaTotal)} da despesa do município`
              : undefined
          }
          icon={Landmark}
        />
        <KpiCard
          label="Por habitante"
          value={ultimo.porHabitante != null ? reaisCheio(ultimo.porHabitante) : "—"}
          hint={fraseHab ?? undefined}
        />
        <KpiCard
          label="Por vereador, no ano"
          value={ultimo.porVereador != null ? formatReais(ultimo.porVereador) : "—"}
          hint={fraseVer ?? "Custo total da câmara dividido pelas cadeiras."}
        />
        <KpiCard
          label="Comparado à receita própria"
          value={pct1(ultimo.pctReceitaPropria)}
          hint={frasePropria ?? "Custo da câmara sobre impostos e taxas que a cidade arrecada."}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-5">
          <h3 className="text-base font-semibold">Custo da câmara por ano</h3>
          <BarList
            sort={false}
            ariaLabel="Custo da câmara por ano"
            items={serie.map((s) => ({ label: String(s.exercicio), value: s.despesa }))}
            format={formatReais}
          />
          <p className="text-xs text-muted-foreground">
            Despesa empenhada na função Legislativa (DCA/SICONFI), em valores da época, sem correção
            pela inflação. Em São Paulo e no Rio inclui o Tribunal de Contas do Município.
          </p>
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <h3 className="text-base font-semibold">Folha da câmara e o limite da LRF</h3>
          {rgf?.pessoalPct != null ? (
            <>
              <BarList
                sort={false}
                max={Math.max(rgf.limitePct, rgf.pessoalPct)}
                items={[
                  {
                    label: `Pessoal da câmara (${rgf.ano})`,
                    value: rgf.pessoalPct,
                    color: rgf.pessoalPct > rgf.limitePct ? "var(--destructive)" : undefined,
                  },
                  { label: "Limite legal", value: rgf.limitePct, color: "var(--chart-muted)" },
                ]}
                format={pct1}
              />
              <p className="text-sm leading-relaxed text-muted-foreground">
                A câmara gastou {formatReais(rgf.pessoal)} com pessoal, {pct1(rgf.pessoalPct)} da
                receita corrente líquida do município. A Lei de Responsabilidade Fiscal permite até{" "}
                {pct1(rgf.limitePct)}.
                {pares?.pessoalPct &&
                  pares.pessoalPct.n >= 5 &&
                  ` Nas cidades do mesmo tamanho, a mediana é ${pct1(pares.pessoalPct.mediana)}.`}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              A câmara não entregou o Relatório de Gestão Fiscal do último período ao Tesouro.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Quem governa a cidade (TSE) e quanto custa a câmara (SICONFI), no perfil do município. */
export function PoliticaSection({ municipioId }: { municipioId: string }) {
  const { data, disponivel, error, isLoading } = usePoliticaMunicipio(municipioId);
  if (!disponivel || error) return null;
  if (isLoading) return <DataSkeleton rows={4} />;
  if (!data) return null;
  const governo = data.governo;

  return (
    <>
      {governo && (governo.prefeito || governo.camara) && (
        <section className="flex flex-col gap-4" aria-labelledby="quem-governa">
          <SectionHeading
            title="Quem governa"
            description={
              governo.exercicio
                ? `Quem governa hoje, o prefeito e os vereadores eleitos em ${governo.eleicao} (TSE).`
                : `Prefeito e vereadores eleitos em ${governo.eleicao}, segundo o TSE.`
            }
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <PrefeitoCard governo={governo} />
            <CamaraComposicao governo={governo} />
          </div>
          <Vereadores governo={governo} />
          <Historico governo={governo} />
        </section>
      )}
      {data.camara.serie.length > 0 && (
        <section className="flex flex-col gap-4" aria-labelledby="custo-camara">
          <SectionHeading
            title="Quanto custa a câmara"
            description="Despesa do Legislativo municipal comparada com cidades do mesmo tamanho."
            action={
              <Button asChild variant="outline" size="sm">
                <Link to="/camaras">Ver todas as câmaras</Link>
              </Button>
            }
          />
          <CustoCamara dados={data} />
        </section>
      )}
    </>
  );
}
