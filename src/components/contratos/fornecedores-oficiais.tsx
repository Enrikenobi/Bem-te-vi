import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";

import { ChartCard } from "@/components/chart-card";
import type { FichaFornecedor, FornecedoresMunicipio } from "@/lib/api/contracts-sinais";
import type { ContratosPncp } from "@/lib/api/contracts-v2";
import {
  comoCasou,
  formatarDocumento,
  resumoFornecedores,
  sancoesNaData,
  textoCandidatura,
  textoVinculo,
} from "@/lib/contratos-pncp";
import { formatReais } from "@/lib/format";
import { ISSUES_URL } from "@/lib/site";

const dataBr = (iso?: string | null) =>
  iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";

function anosDesde(iso: string | null | undefined, hoje: string) {
  if (!iso) return null;
  const anos = (Date.parse(hoje) - Date.parse(iso)) / (365.25 * 86_400_000);
  return Number.isFinite(anos) ? Math.floor(anos) : null;
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-warning/40 bg-warning/12 px-2 py-0.5 text-xs font-medium text-warning-ink">
      {children}
    </span>
  );
}

function Ficha({ ficha, hoje }: { ficha: FichaFornecedor; hoje: string }) {
  const idade = anosDesde(ficha.abertura, hoje);
  const linhas: [string, string][] = [];
  if (ficha.abertura)
    linhas.push([
      "Aberta em",
      `${dataBr(ficha.abertura)}${idade != null ? ` (${idade === 0 ? "menos de 1 ano" : `${idade} ${idade === 1 ? "ano" : "anos"}`})` : ""}`,
    ]);
  if (ficha.situacao)
    linhas.push([
      "Situação na Receita",
      `${ficha.situacao}${ficha.situacao !== "ativa" && ficha.dataSituacao ? ` desde ${dataBr(ficha.dataSituacao)}` : ""}`,
    ]);
  if (ficha.capital != null) linhas.push(["Capital social", formatReais(ficha.capital)]);
  if (ficha.porte) linhas.push(["Porte", ficha.porte]);
  if (ficha.natureza) linhas.push(["Natureza jurídica", ficha.natureza]);

  return (
    <div className="flex flex-col gap-3 pt-2 text-sm">
      {linhas.length > 0 && (
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
          {linhas.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="flex flex-col gap-1">
        <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Sanções (CEIS e CNEP)
        </h5>
        {ficha.sancoes.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma sanção registrada na CGU.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {ficha.sancoes.map((s, i) => (
              <li key={i} className="leading-relaxed">
                <span className="font-medium">{s.categoria}</span>, {s.cadastro}, aplicada por{" "}
                {s.orgao}
                {s.inicio ? `, de ${dataBr(s.inicio)}` : ""}
                {s.fim ? ` até ${dataBr(s.fim)}` : ", sem data de fim"}
                {s.abrangencia && s.abrangencia !== "Sem Informação"
                  ? `. Abrangência: ${s.abrangencia}`
                  : ""}
                .
              </li>
            ))}
          </ul>
        )}
      </div>

      {ficha.socios.length > 0 && (
        <div className="flex flex-col gap-1">
          <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Sócios (Receita)
          </h5>
          <ul className="flex flex-col gap-1.5">
            {ficha.socios.map((s, i) => (
              <li key={`${s.nome}-${i}`} className="leading-relaxed">
                <span className="font-medium">{s.nome}</span>
                <span className="text-muted-foreground"> · {s.qualificacao}</span>
                {s.candidaturas?.map((c, j) => (
                  <p key={j} className="text-xs text-warning-ink">
                    {textoCandidatura(c)}. Casamento: {comoCasou(c)}.
                  </p>
                ))}
                {s.servidor?.map((v, j) => (
                  <p key={`s${j}`} className="text-xs text-warning-ink">
                    Na folha de {v.municipio} ({v.uf}): {textoVinculo(v)}. Casamento: mesmo nome e
                    mesmos 6 dígitos do CPF.
                  </p>
                ))}
              </li>
            ))}
          </ul>
          {!!ficha.maisSocios && (
            <p className="text-xs text-muted-foreground">
              E mais {ficha.maisSocios.toLocaleString("pt-BR")} sócios no cadastro da Receita.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * "O que os dados oficiais mostram" dos maiores fornecedores da prefeitura: cadastro na Receita,
 * sanções da CGU e sócios com o mesmo nome de candidatos do TSE. Fatos com fonte, sem nota de risco.
 */
export function FornecedoresOficiais({
  dados,
  contratos,
  hoje = new Date().toISOString().slice(0, 10),
}: {
  dados: FornecedoresMunicipio | null;
  contratos: ContratosPncp | null;
  hoje?: string;
}) {
  if (!dados || !contratos) return null;
  const lista = contratos.fornecedores
    .filter((f) => f.ni && dados.fornecedores[f.ni])
    .map((f) => ({ ...f, ficha: dados.fornecedores[f.ni!] }));
  if (lista.length === 0) return null;
  const r = resumoFornecedores(Object.fromEntries(lista.map((f) => [f.ni!, f.ficha])), hoje);
  const partes = [
    r.sancaoHoje > 0 &&
      `${r.sancaoHoje} ${r.sancaoHoje === 1 ? "tem sanção em vigor hoje" : "têm sanção em vigor hoje"}`,
    r.socioCandidato > 0 &&
      `${r.socioCandidato} ${r.socioCandidato === 1 ? "tem sócio" : "têm sócios"} com nome de candidato`,
    r.socioServidor > 0 &&
      `${r.socioServidor} ${r.socioServidor === 1 ? "tem sócio" : "têm sócios"} na folha da prefeitura ou da câmara`,
    r.inativas > 0 &&
      `${r.inativas} não ${r.inativas === 1 ? "está ativa" : "estão ativas"} na Receita`,
  ].filter(Boolean);
  const fonte = dados.fonte;

  return (
    <ChartCard
      title="O que os dados oficiais mostram dos fornecedores"
      description={`Dos ${lista.length} maiores fornecedores com CNPJ, ${
        partes.length
          ? partes.join(", ")
          : "nenhum tem sanção em vigor ou sócio com nome de candidato"
      }. Toque em cada empresa para ver o cadastro.`}
      source={`Fontes: CNPJ da Receita Federal (versão ${fonte.receita ?? "-"}), CEIS e CNEP da CGU (${dataBr(
        fonte.ceis,
      )}) e candidaturas do TSE de 2016 a 2024${
        dados.fonte.servidores ? "; folha municipal do TCE-PB (só Paraíba, por enquanto)" : ""
      }.`}
    >
      <ul className="flex flex-col divide-y divide-border">
        {lista.map((f) => {
          const sancaoHoje = sancoesNaData(f.ficha.sancoes, hoje).length > 0;
          const candidato = f.ficha.socios.some((s) => s.candidaturas?.length);
          const servidor = f.ficha.socios.some((s) => s.servidor?.some((v) => v.mesmaCidade));
          return (
            <li key={f.ni} className="py-2 first:pt-0 last:pb-0">
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-sm font-medium break-words">{f.nome}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatarDocumento(f.ni)} · {formatReais(f.valor)} em{" "}
                      {f.quantidade.toLocaleString("pt-BR")}{" "}
                      {f.quantidade === 1 ? "contrato" : "contratos"}
                    </span>
                    {(sancaoHoje ||
                      candidato ||
                      servidor ||
                      (f.ficha.situacao && f.ficha.situacao !== "ativa")) && (
                      <span className="flex flex-wrap gap-1.5">
                        {sancaoHoje && <Aviso>Sanção em vigor hoje</Aviso>}
                        {candidato && <Aviso>Sócio com nome de candidato</Aviso>}
                        {servidor && <Aviso>Sócio na folha da cidade</Aviso>}
                        {f.ficha.situacao && f.ficha.situacao !== "ativa" && (
                          <Aviso>CNPJ {f.ficha.situacao}</Aviso>
                        )}
                      </span>
                    )}
                  </div>
                  <ChevronDown
                    aria-hidden
                    className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  />
                </summary>
                <Ficha ficha={f.ficha} hoje={hoje} />
              </details>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Nome igual não prova que é a mesma pessoa, e ser sócio e candidato não é proibido. Sanção
        pode valer só para outro órgão.{" "}
        <Link
          to="/metodologia"
          hash="sinais"
          className="text-primary underline-offset-4 hover:underline"
        >
          Como calculamos
        </Link>{" "}
        ·{" "}
        <a
          href={ISSUES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline-offset-4 hover:underline"
        >
          Algo errado? Avise
        </a>
      </p>
    </ChartCard>
  );
}
