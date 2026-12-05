import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cliPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "cerasai-cost.mjs");
import {
  DEFAULT_PRICING,
  estimateRequestCost,
  fetchLivePricing,
  projectMonthlySpend,
} from "../src/estimator.mjs";

test("active CerasAI models are present in DEFAULT_PRICING without retired models", () => {
  assert.ok(Object.keys(DEFAULT_PRICING).length >= 7);
  assert.equal(Object.hasOwn(DEFAULT_PRICING, "Qwen/Qwen3.8-27B"), false);
  assert.equal(Object.hasOwn(DEFAULT_PRICING, "nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B"), false);
  for (const id of [
    "zai-org/GLM-5.3-Flash",
    "deepseek-ai/DeepSeek-V4.1-Flash-1017",
    "zai-org/GLM-5.3",
    "deepseek-ai/DeepSeek-V4.1-Flash-1017-Fast",
    "zai-org/GLM-5.3-Fast",
    "zai-org/GLM-5.3-Flash-Fast",
    "moonshotai/Kimi-K3.1-Pro",
  ]) {
    assert.equal(Object.hasOwn(DEFAULT_PRICING, id), true, `missing ${id}`);
  }
  for (const [id, rates] of Object.entries(DEFAULT_PRICING)) {
    assert.ok(rates.input_per_1m_usd > 0, id);
    assert.ok(rates.cached_input_per_1m_usd > 0, id);
    assert.ok(rates.output_per_1m_usd > 0, id);
  }
});

test("exact nanodollar calculation with prompt caching on DeepSeek-V4.1-Flash-1017", () => {
  // 1M uncached = $0.30 (300 nanos/tok), 1M cached = $0.006 (6 nanos/tok), 1M output = $1.20 (1200 nanos/tok)
  const est = estimateRequestCost({
    model: "deepseek-ai/DeepSeek-V4.1-Flash-1017",
    promptTokens: 100_000,
    cachedTokens: 80_000,
    completionTokens: 2_000,
  });
  // Uncached: 20,000 * 300 = 6,000,000
  // Cached:   80,000 * 6   =   480,000
  // Output:    2,000 * 1200 = 2,400,000
  assert.equal(est.tokens.uncachedInput, 20_000);
  assert.equal(est.tokens.cachedInput, 80_000);
  assert.equal(est.nanodollars.input, 6_000_000n);
  assert.equal(est.nanodollars.cachedInput, 480_000n);
  assert.equal(est.nanodollars.output, 2_400_000n);
  assert.equal(est.nanodollars.total, 8_880_000n);
  assert.equal(est.nanodollars.cacheSavings, 23_520_000n);
});

test("sub-nanodollar per-token rates ($0.0066/1M) calculate exact nanodollars without rounding drift", () => {
  const est = estimateRequestCost({
    model: "deepseek-ai/DeepSeek-V4.1-Flash-1017-Fast",
    promptTokens: 1_000_000,
    cachedTokens: 1_000_000,
    completionTokens: 0,
    pricingTable: {
      "deepseek-ai/DeepSeek-V4.1-Flash-1017-Fast": {
        input_per_1m_usd: 0.33,
        cached_input_per_1m_usd: 0.0066,
        output_per_1m_usd: 1.32,
      },
    },
  });
  assert.equal(est.nanodollars.cachedInput, 6_600_000n);
  assert.equal(est.nanodollars.total, 6_600_000n);
  assert.equal(est.usd.total, 0.0066);
});

test("boundary values: zero tokens and cachedTokens > promptTokens clamping", () => {
  const zero = estimateRequestCost({
    model: "moonshotai/Kimi-K3.1-Pro",
    promptTokens: 0,
    cachedTokens: 0,
    completionTokens: 0,
  });
  assert.equal(zero.nanodollars.total, 0n);

  const clamped = estimateRequestCost({
    model: "zai-org/GLM-5.3-Flash",
    promptTokens: 500,
    cachedTokens: 9999,
    completionTokens: 100,
  });
  assert.equal(clamped.tokens.cachedInput, 500);
  assert.equal(clamped.tokens.uncachedInput, 0);
});

test("projectMonthlySpend scales exact nanodollars across 30 days", () => {
  const est = estimateRequestCost({
    model: "zai-org/GLM-5.3-Flash-Fast",
    promptTokens: 10_000,
    cachedTokens: 0,
    completionTokens: 1_000,
  });
  const monthly = projectMonthlySpend(est, 1_000, 30);
  assert.equal(monthly.requestsPerMonth, 30_000);
  assert.equal(monthly.monthlyNanos, est.nanodollars.total * 30_000n);
});

test("rejects negative tokens and unknown model IDs", () => {
  assert.throws(
    () => estimateRequestCost({ model: "unknown/model", promptTokens: 10, completionTokens: 10 }),
    /Unknown model/,
  );
  assert.throws(
    () => estimateRequestCost({ model: "zai-org/GLM-5.3", promptTokens: -1, completionTokens: 10 }),
    RangeError,
  );
});

test("fetchLivePricing parses GET /v1/models payload and falls back safely on null cached rate", async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      object: "list",
      data: [
        {
          id: "moonshotai/Kimi-K3.1-Pro",
          pricing: { input_per_1m_usd: 6, cached_input_per_1m_usd: 0.3, output_per_1m_usd: 30 },
        },
        {
          id: "example/No-Cache-Model",
          pricing: { input_per_1m_usd: 1.5, cached_input_per_1m_usd: null, output_per_1m_usd: 4.5 },
        },
      ],
    }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const live = await fetchLivePricing({ url: `http://127.0.0.1:${port}/v1/models` });
    assert.equal(live["moonshotai/Kimi-K3.1-Pro"].output_per_1m_usd, 30);
    assert.equal(live["example/No-Cache-Model"].cached_input_per_1m_usd, 1.5);
  } finally {
    server.close();
  }
});

test("CLI rejects invalid flags/numbers and outputs valid JSON", () => {
  const badDaily = spawnSync(process.execPath, [cliPath, "--daily", "-5"], { encoding: "utf8" });
  assert.equal(badDaily.status, 1);
  assert.match(badDaily.stderr, /--daily requires a non-negative integer/);

  const badPrompt = spawnSync(process.execPath, [cliPath, "--prompt", "abc"], { encoding: "utf8" });
  assert.equal(badPrompt.status, 1);
  assert.match(badPrompt.stderr, /--prompt requires a non-negative integer/);

  const unknownFlag = spawnSync(process.execPath, [cliPath, "--unknown"], { encoding: "utf8" });
  assert.equal(unknownFlag.status, 1);
  assert.match(unknownFlag.stderr, /Unknown argument/);

  const okJson = spawnSync(
    process.execPath,
    [cliPath, "--model", "moonshotai/Kimi-K3.1-Pro", "--prompt", "1000", "--cached", "500", "--output", "100", "--json"],
    { encoding: "utf8" },
  );
  assert.equal(okJson.status, 0, okJson.stderr);
  const parsed = JSON.parse(okJson.stdout);
  assert.equal(parsed.model, "moonshotai/Kimi-K3.1-Pro");
  assert.equal(parsed.nanodollars.total, "6150000");
});
