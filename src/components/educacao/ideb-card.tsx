import { BarList } from "@/components/charts/bar-list";
import { Card } from "@/components/ui/card";
import { useMunicipiosData } from "@/hooks/use-observa-data";
import type { IdebEtapa, IdebMunicipio } from "@/lib/api/contracts-v2";
import { compararIdeb, fmtIdeb, medianaIdeb } from "@/lib/resultados";

const ETAPAS = {
  iniciais: { titulo: "Anos iniciais", serie: "1º ao 5º ano" },
  finais: { titulo: "Anos finais", serie: "6º ao 9º ano" },
} as const;

function Etapa({
  etapa,
  dados,
  ano,
  uf,
}: {
  etapa: keyof typeof ETAPAS;
  dados: IdebEtapa | null;
  ano: number;
  uf: string;
}) {
  const { data: municipios } = useMunicipiosData();
  const estado = medianaIdeb(
    municipios.filter((m) => m.uf === uf),
    etapa,
  );
  const brasil = medianaIdeb(municipios, etapa);
  const valor = dados?.municipal ?? null;
  const frases = [
    estado != null &&
      valor != null &&
      `${compararIdeb(valor, estado)} a nota típica das redes municipais de ${uf} (${fmtIdeb(estado)})`,
    brasil != null &&
      valor != null &&
      `${compararIdeb(valor, brasil)} a do Brasil (${fmtIdeb(brasil)})`,
  ].filter(Boolean) as string[];
  // As seis últimas edições bastam para ver a tendência sem alongar o cartão.
  const serie = (dados?.serie ?? []).filter((s) => s.municipal != null).slice(-6);
  const { titulo, serie: anosEscolares } = ETAPAS[etapa];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div>
        <h4 className="text-sm font-semibold">{titulo}</h4>
        <p className="text-xs text-muted-foreground">{anosEscolares}</p>
      </div>
      {valor == null ? (
        <p className="text-sm text-muted-foreground">
          Sem nota da rede municipal em {ano}
          {dados?.publica != null
            ? `. Todas as escolas públicas da cidade (estaduais incluídas) tiraram ${fmtIdeb(dados.publica)}.`
            : ". Em muitas cidades essa etapa fica com a rede estadual, ou a rede não teve alunos suficientes na prova."}
        </p>
      ) : (
        <>
          <div className="flex items-baseline gap-2">
            <span className="font-numeric text-3xl font-bold text-primary">{fmtIdeb(valor)}</span>
            <span className="text-sm text-muted-foreground">de 10, rede municipal ({ano})</span>
          </div>
          {frases.length > 0 && (
            <p className="text-sm leading-relaxed text-foreground">
              {`${frases.join(" e ")}.`.replace(/^./, (c) => c.toUpperCase())}
              {dados?.publica != null &&
                dados.publica !== valor &&
                ` Contando também as escolas estaduais da cidade: ${fmtIdeb(dados.publica)}.`}
            </p>
          )}
          {serie.length > 1 && (
            <BarList
              sort={false}
              max={10}
              items={[...serie]
                .reverse()
                .map((s) => ({ label: String(s.ano), value: s.municipal ?? 0 }))}
              format={fmtIdeb}
              ariaLabel={`IDEB da rede municipal por edição, ${titulo.toLowerCase()}`}
            />
          )}
        </>
      )}
    </div>
  );
}

/** IDEB da rede municipal (INEP) nas duas etapas do ensino fundamental. */
export function IdebCard({ uf, dados }: { uf: string; dados: IdebMunicipio }) {
  return (
    <Card className="flex flex-col gap-5 p-5">
      <div>
        <h3 className="text-base font-semibold">IDEB das escolas da prefeitura</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Junta a nota dos alunos na prova do Saeb com a aprovação escolar. Vai de 0 a 10 e sai a
          cada dois anos.
        </p>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Etapa etapa="iniciais" dados={dados.iniciais} ano={dados.ano} uf={uf} />
        <Etapa etapa="finais" dados={dados.finais} ano={dados.ano} uf={uf} />
      </div>
      <p className="text-xs text-muted-foreground">
        Fonte: INEP, IDEB {dados.ano} por município. Nota típica é a mediana das redes municipais
        com nota: metade fica acima e metade abaixo.
      </p>
    </Card>
  );
}
