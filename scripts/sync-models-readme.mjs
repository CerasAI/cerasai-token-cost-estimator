import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODELS_URL = process.env.CERASAI_MODELS_URL || "https://api.cerasai.cloud/v1/models";
const START_MARKER = "<!-- CERASAI_MODELS_START -->";
const END_MARKER = "<!-- CERASAI_MODELS_END -->";
const PRICING_START_MARKER = "// CERASAI_DEFAULT_PRICING_START";
const PRICING_END_MARKER = "// CERASAI_DEFAULT_PRICING_END";

function parseFiniteRate(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function formatUsd(value) {
  const num = parseFiniteRate(value);
  if (num === null) return "—";
  return `$${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`;
}

function formatMaker(ownedBy) {
  const key = String(ownedBy || "").trim().toLowerCase();
  if (key === "z.ai" || key === "zai") return "Z.ai";
  if (key === "deepseek") return "DeepSeek";
  if (key === "moonshot-ai" || key === "moonshot") return "Moonshot AI";
  if (!key) return "CerasAI";
  return key
    .split(/[-_]+/)
    .map(part => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function renderModelsTable(models) {
  const lines = [
    "| Model ID | Maker | Input / 1M | Cached Input / 1M | Output / 1M |",
    "| --- | --- | ---: | ---: | ---: |",
    ...models.map(model => {
      const pricing = model.pricing || {};
      return `| \`${model.id}\` | ${formatMaker(model.owned_by)} | ${formatUsd(pricing.input_per_1m_usd)} | ${formatUsd(pricing.cached_input_per_1m_usd)} | ${formatUsd(pricing.output_per_1m_usd)} |`;
    }),
    "",
    "_Auto-synced from [`GET https://api.cerasai.cloud/v1/models`](https://api.cerasai.cloud/v1/models)._",
  ];
  return lines.join("\n");
}

function renderDefaultPricingBlock(models) {
  const entries = [];
  for (const model of models) {
    const pricing = model.pricing || {};
    const input = parseFiniteRate(pricing.input_per_1m_usd);
    const output = parseFiniteRate(pricing.output_per_1m_usd);
    if (input === null || output === null) continue;
    const cached = parseFiniteRate(pricing.cached_input_per_1m_usd) ?? input;
    entries.push(
      `  ${JSON.stringify(model.id)}: {\n` +
      `    input_per_1m_usd: ${input},\n` +
      `    cached_input_per_1m_usd: ${cached},\n` +
      `    output_per_1m_usd: ${output},\n` +
      `  },`
    );
  }
  if (entries.length === 0) return null;
  return `export const DEFAULT_PRICING = Object.freeze({\n${entries.join("\n")}\n});`;
}

const response = await fetch(MODELS_URL, { headers: { Accept: "application/json" } });
if (!response.ok) {
  throw new Error(`Failed to fetch ${MODELS_URL}: HTTP ${response.status}`);
}
const payload = await response.json();
const models = Array.isArray(payload?.data) ? payload.data.filter(m => typeof m?.id === "string" && m.id.trim()) : [];
if (models.length === 0) {
  throw new Error(`No active models returned by ${MODELS_URL}`);
}

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readmePath = path.join(rootDir, "README.md");
const current = fs.readFileSync(readmePath, "utf8");
const startIdx = current.indexOf(START_MARKER);
const endIdx = current.indexOf(END_MARKER);
if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
  throw new Error("README.md is missing CERASAI_MODELS_START / CERASAI_MODELS_END markers.");
}

const eol = current.includes("\r\n") ? "\r\n" : "\n";
const rendered = renderModelsTable(models).replaceAll("\n", eol);
const updated =
  current.slice(0, startIdx + START_MARKER.length) +
  eol +
  rendered +
  eol +
  current.slice(endIdx);

if (updated !== current) {
  fs.writeFileSync(readmePath, updated, "utf8");
  console.log(`Updated README.md with ${models.length} active models from ${MODELS_URL}.`);
} else {
  console.log(`README.md is already up to date (${models.length} active models).`);
}

const estimatorPath = path.join(rootDir, "src", "estimator.mjs");
const estimatorSrc = fs.readFileSync(estimatorPath, "utf8");
const pStart = estimatorSrc.indexOf(PRICING_START_MARKER);
const pEnd = estimatorSrc.indexOf(PRICING_END_MARKER);
if (pStart !== -1 && pEnd !== -1 && pEnd > pStart) {
  const pricingBlock = renderDefaultPricingBlock(models);
  if (pricingBlock) {
    const estEol = estimatorSrc.includes("\r\n") ? "\r\n" : "\n";
    const nextEstimator =
      estimatorSrc.slice(0, pStart + PRICING_START_MARKER.length) +
      estEol +
      pricingBlock.replaceAll("\n", estEol) +
      estEol +
      estimatorSrc.slice(pEnd);
    if (nextEstimator !== estimatorSrc) {
      fs.writeFileSync(estimatorPath, nextEstimator, "utf8");
      console.log(`Updated src/estimator.mjs DEFAULT_PRICING with ${models.length} active models.`);
    } else {
      console.log("src/estimator.mjs DEFAULT_PRICING is already up to date.");
    }
  }
}