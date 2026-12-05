export const NANODOLLARS_PER_USD = 1_000_000_000n;
export const DEFAULT_MODELS_URL = "https://api.cerasai.cloud/v1/models";

// Published rates synced with GET https://api.cerasai.cloud/v1/models
// CERASAI_DEFAULT_PRICING_START
export const DEFAULT_PRICING = Object.freeze({
  "zai-org/GLM-5.3-Flash": {
    input_per_1m_usd: 0.15,
    cached_input_per_1m_usd: 0.03,
    output_per_1m_usd: 0.5,
  },
  "deepseek-ai/DeepSeek-V4.1-Flash-1017": {
    input_per_1m_usd: 0.3,
    cached_input_per_1m_usd: 0.006,
    output_per_1m_usd: 1.2,
  },
  "zai-org/GLM-5.3": {
    input_per_1m_usd: 1.4,
    cached_input_per_1m_usd: 0.26,
    output_per_1m_usd: 4.4,
  },
  "deepseek-ai/DeepSeek-V4.1-Flash-1017-Fast": {
    input_per_1m_usd: 0.33,
    cached_input_per_1m_usd: 0.0066,
    output_per_1m_usd: 1.32,
  },
  "zai-org/GLM-5.3-Fast": {
    input_per_1m_usd: 1.54,
    cached_input_per_1m_usd: 0.286,
    output_per_1m_usd: 4.84,
  },
  "zai-org/GLM-5.3-Flash-Fast": {
    input_per_1m_usd: 0.165,
    cached_input_per_1m_usd: 0.033,
    output_per_1m_usd: 0.55,
  },
  "moonshotai/Kimi-K3.1-Pro": {
    input_per_1m_usd: 6,
    cached_input_per_1m_usd: 0.3,
    output_per_1m_usd: 30,
  },
});
// CERASAI_DEFAULT_PRICING_END

function usdPer1MToNanosPer1M(usdPer1M) {
  if (typeof usdPer1M !== "number" || !Number.isFinite(usdPer1M) || usdPer1M < 0) {
    throw new RangeError("Rate per 1M tokens must be a finite non-negative number.");
  }
  // 1 USD = 1,000,000,000 nanodollars
  return BigInt(Math.round(usdPer1M * 1_000_000_000));
}

function tokensCostNanos(tokens, usdPer1M) {
  const nanosPer1M = usdPer1MToNanosPer1M(usdPer1M);
  return (BigInt(tokens) * nanosPer1M + 500_000n) / 1_000_000n;
}

function assertNonNegativeInt(name, value) {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer.`);
  }
}

function parseFiniteRate(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export async function fetchLivePricing({ url = DEFAULT_MODELS_URL, fetchImpl = globalThis.fetch } = {}) {
  const res = await fetchImpl(url, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    throw new Error(`Failed to fetch live CerasAI models (${res.status}).`);
  }
  const json = await res.json();
  const table = {};
  for (const model of json?.data || []) {
    if (model?.id && model?.pricing) {
      const input = parseFiniteRate(model.pricing.input_per_1m_usd);
      const output = parseFiniteRate(model.pricing.output_per_1m_usd);
      if (input === null || output === null) continue;
      const cached = parseFiniteRate(model.pricing.cached_input_per_1m_usd);
      table[model.id] = {
        input_per_1m_usd: input,
        cached_input_per_1m_usd: cached ?? input,
        output_per_1m_usd: output,
      };
    }
  }
  return table;
}

export function estimateRequestCost({
  model,
  promptTokens,
  cachedTokens = 0,
  completionTokens,
  pricingTable = DEFAULT_PRICING,
}) {
  const rates = pricingTable[model];
  if (!rates) {
    throw new Error(`Unknown model '${model}'. Available models: ${Object.keys(pricingTable).join(", ")}`);
  }
  assertNonNegativeInt("promptTokens", promptTokens);
  assertNonNegativeInt("cachedTokens", cachedTokens);
  assertNonNegativeInt("completionTokens", completionTokens);

  const effectiveCached = Math.min(promptTokens, cachedTokens);
  const uncachedInput = promptTokens - effectiveCached;

  const inputNanos = tokensCostNanos(uncachedInput, rates.input_per_1m_usd);
  const cachedNanos = tokensCostNanos(effectiveCached, rates.cached_input_per_1m_usd);
  const outputNanos = tokensCostNanos(completionTokens, rates.output_per_1m_usd);
  const totalNanos = inputNanos + cachedNanos + outputNanos;

  const uncachedBaselineInputNanos = tokensCostNanos(promptTokens, rates.input_per_1m_usd);
  const cacheSavingsNanos = uncachedBaselineInputNanos - (inputNanos + cachedNanos);

  return {
    model,
    tokens: {
      prompt: promptTokens,
      uncachedInput,
      cachedInput: effectiveCached,
      completion: completionTokens,
      total: promptTokens + completionTokens,
    },
    nanodollars: {
      input: inputNanos,
      cachedInput: cachedNanos,
      output: outputNanos,
      total: totalNanos,
      cacheSavings: cacheSavingsNanos,
    },
    usd: {
      input: Number(inputNanos) / 1e9,
      cachedInput: Number(cachedNanos) / 1e9,
      output: Number(outputNanos) / 1e9,
      total: Number(totalNanos) / 1e9,
      cacheSavings: Number(cacheSavingsNanos) / 1e9,
    },
  };
}

export function projectMonthlySpend(estimate, requestsPerDay, daysPerMonth = 30) {
  assertNonNegativeInt("requestsPerDay", requestsPerDay);
  assertNonNegativeInt("daysPerMonth", daysPerMonth);
  const totalRequests = BigInt(requestsPerDay) * BigInt(daysPerMonth);
  const monthlyNanos = estimate.nanodollars.total * totalRequests;
  return {
    requestsPerMonth: Number(totalRequests),
    monthlyNanos,
    monthlyUsd: Number(monthlyNanos) / 1e9,
  };
}

export function formatUsd(amount) {
  return `$${amount.toFixed(6)}`;
}
