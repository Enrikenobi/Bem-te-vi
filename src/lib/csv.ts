export type CsvValue = string | number | boolean | null | undefined;

export type CsvColumn<T> = {
  header: string;
  value: (row: T) => CsvValue;
};

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Escapa uma célula CSV para abrir corretamente no Excel em português (separador ";"),
 * protegendo textos contra injeção de fórmulas em planilhas.
 */
export function escaparCelulaCsv(raw: CsvValue): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? String(raw).replace(".", ",") : "";
  }
  if (typeof raw === "boolean") {
    return raw ? "Sim" : "Não";
  }
  let text = String(raw);
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }
  if (/[;"\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Gera conteúdo CSV com BOM UTF-8 e separador ";" (padrão Excel pt-BR). */
export function gerarCsv<T>(colunas: CsvColumn<T>[], linhas: T[]): string {
  const header = colunas.map((c) => escaparCelulaCsv(c.header)).join(";");
  const body = linhas.map((row) => colunas.map((c) => escaparCelulaCsv(c.value(row))).join(";"));
  return `\uFEFF${[header, ...body].join("\r\n")}\r\n`;
}

/** Dispara download de um arquivo CSV no navegador a partir do recorte filtrado atual. */
export function baixarCsv<T>(nomeArquivo: string, colunas: CsvColumn<T>[], linhas: T[]): void {
  const conteudo = gerarCsv(colunas, linhas);
  const blob = new Blob([conteudo], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo.endsWith(".csv") ? nomeArquivo : `${nomeArquivo}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
