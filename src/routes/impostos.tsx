import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useMemo, useState } from "react";

import { TabelaMunicipios, type ColunaMunicipio } from "@/components/contas/tabela-municipios";
import { DataFreshness, DataSkeleton, ErrorState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { SectionHeading } from "@/components/section-heading";
import { SegmentedControl } from "@/components/segmented-control";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useEstadosData, useMunicipiosData } from "@/hooks/use-observa-data";
import { formatNum } from "@/lib/format";
import {
  PISOS_MUNICIPIO,
  contagemPisos,
  formatPct,
  linhasPisos,
  pctPiso,
  type PisoChave,
} from "@/lib/pisos";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/impostos")({
  head: () => ({
    meta: [
      { title: "Para onde vai meu imposto? — Bem-te-vi" },
      {
        name: "description",
        content:
          "Imposto não tem destino próprio: entra num caixa único. Veja o que a lei obriga a gastar em saúde e educação e quais cidades e estados declararam menos que o mínimo.",
      },
    ],
  }),
  component: ImpostosPage,
});

const ROTULO_LISTA: Record<PisoChave, string> = {
  educacao: "Educação abaixo de 25%",
  saude: "Saúde abaixo de 15%",
  fundeb: "FUNDEB em salários abaixo de 70%",
};

const coluna = (chave: PisoChave): ColunaMunicipio => ({
  titulo: "Aplicou",
  alinhar: "direita",
  num: (m) => pctPiso(m, chave),
  valor: (m) => {
    const v = pctPiso(m, chave);
    return v == null ? "—" : formatPct(v);
  },
});

function Situacao({ cumpriu }: { cumpriu: boolean }) {
  const Icone = cumpriu ? CircleCheck : CircleAlert;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-semibold",
        cumpriu ? "text-success" : "text-destructive",
      )}
    >
      <Icone aria-hidden className="h-4 w-4 shrink-0" />
      <span className="sr-only">{cumpriu ? "cumpriu" : "abaixo do mínimo"}</span>
    </span>
  );
}

function ImpostosPage() {
  const { data: municipios, error, isLoading, retry, source } = useMunicipiosData();
  const estadosQ = useEstadosData();
  const [lista, setLista] = useState<PisoChave>("educacao");
  const c = useMemo(() => contagemPisos(municipios), [municipios]);
  const linhas = useMemo(
    () => [...c[lista]].sort((a, b) => (pctPiso(a, lista) ?? 0) - (pctPiso(b, lista) ?? 0)),
    [c, lista],
  );
  const anoPisos = estadosQ.estados.find((e) => e.pisos)?.pisos?.ano;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Para onde vai meu imposto?"
        description="O que dá e o que não dá para saber sobre o destino do IPTU, do ISS, do ICMS e dos outros impostos, com os números oficiais."
      />

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">A resposta curta: imposto não tem destino próprio</h2>
        <div className="flex max-w-3xl flex-col gap-3 text-sm leading-relaxed text-foreground">
          <p>
            A Constituição proíbe amarrar um imposto a uma despesa específica (art. 167, inciso IV).
            O IPTU, o ISS, o ITBI, a parte do ICMS e do IPVA que o estado repassa e o FPM que vem da
            União caem todos no mesmo caixa da prefeitura. Por isso ninguém publica "o seu IPTU
            pagou isto", nem a própria prefeitura. Quem mostra esse caminho está estimando.
          </p>
          <p>
            O que existe de oficial é o outro lado: <strong>como o caixa inteiro foi gasto</strong>{" "}
            (por área, no balanço anual) e{" "}
            <strong>se a cidade e o estado cumpriram os mínimos de saúde e educação</strong> que a
            Constituição exige. É isso que o Bem-te-vi mostra na página de cada cidade e de cada
            estado.
          </p>
          <p className="text-muted-foreground">
            Taxas (como a de lixo) e a contribuição de iluminação pública têm destino carimbado, mas
            não são impostos.
          </p>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card className="flex flex-col gap-3 p-5">
          <h3 className="text-base font-semibold">Quem fica com cada imposto</h3>
          <ul className="flex flex-col gap-2 text-sm leading-relaxed">
            <li>
              <strong>Cidade:</strong> IPTU, ISS e ITBI ficam com a prefeitura. Ela ainda recebe 25%
              do ICMS e 50% do IPVA arrecadados pelo estado, e o FPM, que é uma parte do Imposto de
              Renda e do IPI da União.
            </li>
            <li>
              <strong>Estado:</strong> ICMS, IPVA e ITCMD, menos a parte das cidades, mais o FPE
              (também do Imposto de Renda e do IPI).
            </li>
            <li>
              <strong>FUNDEB:</strong> 20% de vários desses impostos de estado e cidades vão para um
              fundo estadual da educação básica, dividido pelo número de alunos de cada rede.
            </li>
          </ul>
          <p className="text-xs text-muted-foreground">
            Com a reforma tributária, o ICMS e o ISS vão sendo trocados pelo IBS de 2029 a 2032 e
            deixam de existir em 2033.
          </p>
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <h3 className="text-base font-semibold">O que a lei obriga a gastar</h3>
          <Table className="text-sm">
            <TableHeader>
              <TableRow>
                <TableHead>Área</TableHead>
                <TableHead className="text-center">Cidades</TableHead>
                <TableHead className="text-center">Estados</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Educação</TableCell>
                <TableCell className="text-center tabular-nums">25%</TableCell>
                <TableCell className="text-center tabular-nums">25%</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Saúde</TableCell>
                <TableCell className="text-center tabular-nums">15%</TableCell>
                <TableCell className="text-center tabular-nums">12%</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>FUNDEB em salários da educação</TableCell>
                <TableCell className="text-center tabular-nums">70%</TableCell>
                <TableCell className="text-center tabular-nums">70%</TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Educação e saúde: percentual da receita de impostos e das transferências de impostos
            (não de toda a receita). FUNDEB: percentual do dinheiro do fundo. O Distrito Federal
            soma as regras de estado e de município.
          </p>
        </Card>
      </div>

      <section className="flex flex-col gap-4">
        <SectionHeading
          title="Quem declarou menos que o mínimo"
          description="Percentual que cada governo declarou ao Tesouro no relatório do fim do ano (RREO, 6º bimestre). O Tribunal de Contas pode recalcular e chegar a outro número."
        />
        <DataFreshness source={source} onRetry={retry} />
        {isLoading && <DataSkeleton rows={6} />}
        {error && <ErrorState title="Falha ao carregar os municípios" onRetry={retry} />}
        {!isLoading && !error && c.comDado === 0 && (
          <Card className="p-5 text-sm text-muted-foreground">
            Os percentuais de saúde e educação das prefeituras entram na próxima atualização da base
            pública.
          </Card>
        )}
        {!isLoading && !error && c.comDado > 0 && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(["educacao", "saude", "fundeb"] as const).map((k) => (
                <Card key={k} className="flex flex-col gap-1 p-4">
                  <span className="text-sm text-muted-foreground">{ROTULO_LISTA[k]}</span>
                  <span className="font-numeric text-2xl font-bold text-primary">
                    {formatNum(c[k].length)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    de {formatNum(c.comDado)} prefeituras com o relatório (piso {PISOS_MUNICIPIO[k]}
                    %)
                  </span>
                </Card>
              ))}
            </div>
            <SegmentedControl
              ariaLabel="Escolha o piso"
              value={lista}
              onChange={setLista}
              options={(["educacao", "saude", "fundeb"] as const).map((k) => ({
                value: k,
                label: ROTULO_LISTA[k],
              }))}
              className="flex-wrap self-start"
            />
            <TabelaMunicipios
              key={lista}
              linhas={linhas}
              colunas={[coluna(lista)]}
              vazio="Nenhuma prefeitura declarou menos que o mínimo."
            />
          </>
        )}
      </section>

      {estadosQ.estados.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionHeading
            title={`Os 27 governos estaduais${anoPisos ? ` (${anoPisos})` : ""}`}
            description="Percentual declarado por cada estado. Clique no estado para ver para onde foi o dinheiro, por área."
          />
          <Card className="p-2 sm:p-4">
            <Table className="text-[0.8125rem] sm:text-sm">
              <TableHeader>
                <TableRow>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-center">Educação</TableHead>
                  <TableHead className="text-center">Saúde</TableHead>
                  <TableHead className="text-center">FUNDEB</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {estadosQ.estados.map((e) => {
                  const porChave = Object.fromEntries(
                    linhasPisos(e.pisos).map((l) => [l.chave, l]),
                  );
                  return (
                    <TableRow key={e.uf}>
                      <TableCell>
                        <Link
                          to="/estados/$uf"
                          params={{ uf: e.uf.toLowerCase() }}
                          className="text-primary underline-offset-4 hover:underline"
                        >
                          {e.uf}
                        </Link>
                      </TableCell>
                      {(["educacao", "saude", "fundeb"] as const).map((k) => {
                        const l = porChave[k];
                        return (
                          <TableCell key={k} className="text-center tabular-nums">
                            {l ? (
                              <span className="inline-flex items-center gap-1">
                                {formatPct(l.aplicado)}
                                <Situacao cumpriu={l.cumpriu} />
                              </span>
                            ) : (
                              <span className="text-muted-foreground">sem dado</span>
                            )}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        </section>
      )}

      <Card className="flex flex-col gap-2 p-5 text-sm">
        <h3 className="text-base font-semibold">De onde vêm estes números</h3>
        <p className="leading-relaxed text-muted-foreground">
          Despesa por área: balanço anual (DCA, anexo I-E) entregue ao Tesouro no SICONFI. Pisos:
          Demonstrativo Simplificado do RREO do 6º bimestre (anexo 14), também no SICONFI, com os
          mesmos números que os governos lançam no SIOPE (educação) e no SIOPS (saúde). Nada aqui é
          estimado: quando o relatório não existe, a página diz "sem dado".
        </p>
      </Card>
    </div>
  );
}
