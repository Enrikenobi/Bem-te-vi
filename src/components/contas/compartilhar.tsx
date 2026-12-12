import { useState } from "react";
import { Check, Copy, Download, MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type CardInfo = { titulo: string; subtitulo: string; frases: string[]; caminho: string };

function quebrarLinhas(ctx: CanvasRenderingContext2D, texto: string, largura: number) {
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of texto.split(" ")) {
    const teste = atual ? `${atual} ${palavra}` : palavra;
    if (ctx.measureText(teste).width > largura && atual) {
      linhas.push(atual);
      atual = palavra;
    } else {
      atual = teste;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

// Imagem quadrada (1080 px) para WhatsApp e redes. Cores fixas do tema claro.
async function desenharCard({ titulo, subtitulo, frases, caminho }: CardInfo): Promise<Blob> {
  const lado = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível");
  await document.fonts?.ready;
  ctx.fillStyle = "#f7f6f3";
  ctx.fillRect(0, 0, lado, lado);
  ctx.fillStyle = "#007a3d";
  ctx.fillRect(0, 0, lado, 16);
  ctx.fillRect(72, 110, 10, 130);

  ctx.fillStyle = "#007a3d";
  ctx.font = "600 30px 'Source Sans 3', sans-serif";
  ctx.fillText("OBSERVA BRASIL · DADOS OFICIAIS", 72, 80);
  ctx.fillStyle = "#1c1c1c";
  ctx.font = "700 64px 'Source Sans 3', sans-serif";
  const linhasTitulo = quebrarLinhas(ctx, titulo, lado - 180).slice(0, 2);
  linhasTitulo.forEach((linha, i) => ctx.fillText(linha, 104, 170 + i * 70));
  ctx.fillStyle = "#5f5f5f";
  ctx.font = "400 32px 'Source Sans 3', sans-serif";
  ctx.fillText(subtitulo, 104, 170 + linhasTitulo.length * 70 + 4);

  let y = 400;
  ctx.font = "400 38px 'Source Sans 3', sans-serif";
  for (const frase of frases) {
    const linhas = quebrarLinhas(ctx, frase, lado - 200);
    ctx.fillStyle = "#007a3d";
    ctx.beginPath();
    ctx.arc(86, y - 12, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1c1c1c";
    for (const linha of linhas) {
      if (y > lado - 150) break;
      ctx.fillText(linha, 112, y);
      y += 50;
    }
    y += 30;
  }

  ctx.fillStyle = "#5f5f5f";
  ctx.font = "400 26px 'Source Sans 3', sans-serif";
  ctx.fillText("Fontes: Tesouro Nacional (SICONFI, CAPAG, emendas) e IBGE", 72, lado - 90);
  ctx.fillStyle = "#007a3d";
  ctx.font = "600 30px 'JetBrains Mono', monospace";
  ctx.fillText(`${window.location.host}${caminho}`, 72, lado - 44);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Falha ao gerar imagem"))),
      "image/png",
    ),
  );
}

/** Botões para mandar o resumo pelo WhatsApp, copiar o texto ou baixar a imagem. */
export function Compartilhar(info: CardInfo & { arquivo: string }) {
  const [copiado, setCopiado] = useState(false);
  const [gerando, setGerando] = useState(false);
  const url =
    typeof window === "undefined" ? info.caminho : `${window.location.origin}${info.caminho}`;
  const texto = `${info.frases.join(" ")}\n\nVeja os dados oficiais: ${url}`;

  async function baixarImagem() {
    setGerando(true);
    try {
      const blob = await desenharCard(info);
      const file = new File([blob], `${info.arquivo}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: texto });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    } catch {
      // Usuário cancelou o compartilhamento: nada a fazer.
    } finally {
      setGerando(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4 sm:p-5">
      <h3 className="text-base font-semibold">Compartilhe este resumo</h3>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-foreground">
        {info.frases.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(texto)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp
          </a>
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void navigator.clipboard?.writeText(texto).then(() => {
              setCopiado(true);
              setTimeout(() => setCopiado(false), 2000);
            });
          }}
        >
          {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copiado ? "Copiado" : "Copiar texto"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void baixarImagem()} disabled={gerando}>
          <Download className="h-4 w-4" />
          {gerando ? "Gerando…" : "Imagem para redes"}
        </Button>
      </div>
    </Card>
  );
}
