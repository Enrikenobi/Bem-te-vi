// Gera public/data/v2/mapa/municipios.json: contornos das cidades e dos estados já projetados
// como caminhos SVG, para o mapa por cidade não precisar de biblioteca de mapas no navegador.
//
// Uso: node scripts/mapa-municipios.mjs municipios.geojson ufs.geojson saida.json [fonte] [pasta-uf]
// Com pasta-uf (GeoJSON por estado, menos simplificado), grava também {UF}.json ao lado da
// saída, numa pasta uf/, com mais detalhe e na mesma escala: o mapa troca o estado aberto
// por essa versão sem mudar de posição.
// As entradas vêm do mapshaper já projetadas (metros) e simplificadas; ver
// .github/workflows/mapa.yml. Fonte: malha municipal do IBGE.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const [entradaMun, entradaUf, saida, fonte = "IBGE", pastaUf] = process.argv.slice(2);
if (!entradaMun || !entradaUf || !saida) {
  console.error("uso: node scripts/mapa-municipios.mjs municipios.geojson ufs.geojson saida.json");
  process.exit(1);
}

const LARGURA = 4000;
const mun = JSON.parse(readFileSync(entradaMun, "utf8"));
const ufs = JSON.parse(readFileSync(entradaUf, "utf8"));

function aneis(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return geometry.coordinates;
  if (geometry.type === "MultiPolygon") return geometry.coordinates.flat();
  return [];
}

let minX = Infinity;
let minY = Infinity;
let maxX = -Infinity;
let maxY = -Infinity;
for (const f of mun.features) {
  for (const anel of aneis(f.geometry)) {
    for (const [x, y] of anel) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
}
const escala = LARGURA / (maxX - minX);
const altura = Math.ceil((maxY - minY) * escala);

// Coordenadas relativas ("m x y l dx dy ..."): o arquivo fica bem menor. A malha do Brasil
// usa inteiros; o detalhe de cada estado, uma casa decimal.
function caminho(geometry, casas = 0) {
  const fator = 10 ** casas;
  const fmt = (v) => String(v / fator);
  let d = "";
  for (const anel of aneis(geometry)) {
    const pts = [];
    for (const [x, y] of anel) {
      const px = Math.round((x - minX) * escala * fator);
      const py = Math.round((maxY - y) * escala * fator);
      const ultimo = pts.at(-1);
      if (!ultimo || ultimo[0] !== px || ultimo[1] !== py) pts.push([px, py]);
    }
    if (pts.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]) pts.pop();
    if (pts.length < 3) {
      // Cidade muito pequena para a escala: vira um quadradinho de 1 unidade.
      const [x, y] = pts[0] ?? [0, 0];
      d += `M${fmt(x)} ${fmt(y)}h1v1h-1z`;
      continue;
    }
    d += `M${fmt(pts[0][0])} ${fmt(pts[0][1])}l`;
    const partes = [];
    for (let i = 1; i < pts.length; i++) {
      partes.push(`${fmt(pts[i][0] - pts[i - 1][0])} ${fmt(pts[i][1] - pts[i - 1][1])}`);
    }
    d += partes.join(" ").replace(/ -/g, "-") + "z";
  }
  return d;
}

const SIGLA = {
  11: "RO", 12: "AC", 13: "AM", 14: "RR", 15: "PA", 16: "AP", 17: "TO",
  21: "MA", 22: "PI", 23: "CE", 24: "RN", 25: "PB", 26: "PE", 27: "AL", 28: "SE", 29: "BA",
  31: "MG", 32: "ES", 33: "RJ", 35: "SP", 41: "PR", 42: "SC", 43: "RS",
  50: "MS", 51: "MT", 52: "GO", 53: "DF",
}; // prettier-ignore

function codigo(props) {
  return String(props.cod ?? props.codarea ?? props.CD_MUN ?? props.id ?? props.codigo ?? "");
}

const municipios = {};
for (const f of mun.features) {
  const id = codigo(f.properties ?? {});
  if (!/^\d{7}$/.test(id)) continue;
  const d = caminho(f.geometry);
  if (d) municipios[id] = d;
}
const estados = {};
for (const f of ufs.features) {
  const uf = String(f.properties?.uf ?? "");
  if (uf) estados[uf] = caminho(f.geometry);
}

mkdirSync(dirname(saida), { recursive: true });
writeFileSync(
  saida,
  JSON.stringify({
    versao: 1,
    fonte,
    largura: LARGURA,
    altura,
    municipios,
    estados,
  }),
);
console.log(
  `${Object.keys(municipios).length} municípios, ${Object.keys(estados).length} estados, ${LARGURA}x${altura}`,
);

if (pastaUf) {
  // Um arquivo por estado, com a UF de cada cidade tirada do código IBGE.
  const porUf = {};
  for (const arquivo of readdirSync(pastaUf).filter((f) => f.endsWith(".json"))) {
    for (const f of JSON.parse(readFileSync(join(pastaUf, arquivo), "utf8")).features) {
      const id = codigo(f.properties ?? {});
      const uf = SIGLA[id.slice(0, 2)];
      if (!/^\d{7}$/.test(id) || !uf) continue;
      const d = caminho(f.geometry, 1);
      if (d) (porUf[uf] ??= {})[id] = d;
    }
  }
  const dir = join(dirname(saida), "uf");
  mkdirSync(dir, { recursive: true });
  for (const [uf, cidades] of Object.entries(porUf)) {
    writeFileSync(
      join(dir, `${uf}.json`),
      JSON.stringify({ versao: 1, fonte, uf, municipios: cidades }),
    );
  }
  console.log(`Detalhe por estado: ${Object.keys(porUf).length} arquivos em ${dir}`);
}
