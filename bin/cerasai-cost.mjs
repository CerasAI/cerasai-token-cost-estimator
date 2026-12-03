#!/usr/bin/env node
import {
  DEFAULT_PRICING,
  estimateRequestCost,
  fetchLivePricing,
  formatUsd,
  projectMonthlySpend,
} from "../src/estimator.mjs";

const USAGE = "Usage: cerasai-cost --model <id> --prompt <n> [--cached <n>] --output <n> [--daily <n>] [--live] [--json]";

function parseNonNegativeIntFlag(flag, raw) {
  if (raw === undefined || !/^\d+$/.test(raw)) {
    throw new RangeError(`${flag} requires a non-negative integer, received '${raw ?? ""}'.`);
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${flag} is out of safe integer range.`);
  }
  return value;
}

function parseArgs(argv) {
  const args = {
    model: "deepseek-ai/DeepSeek-V4.1-Flash-1017",
    prompt: 10000,
    cached: 0,
    output: 1000,
    daily: 0,
    live: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--model") {
      const value = argv[++i];
      if (!value || value.startsWith("--")) {
        throw new RangeError("--model requires a model ID.");
      }
      args.model = value;
    } else if (flag === "--prompt") args.prompt = parseNonNegativeIntFlag(flag, argv[++i]);
    else if (flag === "--cached") args.cached = parseNonNegativeIntFlag(flag, argv[++i]);
    else if (flag === "--output") args.output = parseNonNegativeIntFlag(flag, argv[++i]);
    else if (flag === "--daily") args.daily = parseNonNegativeIntFlag(flag, argv[++i]);
    else if (flag === "--live") args.live = true;
    else if (flag === "--json") args.json = true;
    else if (flag === "--help" || flag === "-h") {
      console.log(USAGE);
      process.exit(0);
    } else {
      throw new RangeError(`Unknown argument: ${flag}\n${USAGE}`);
    }
  }
  return args;
}

try {
  const args = parseArgs(process.argv.slice(2));
  const pricingTable = args.live ? await fetchLivePricing() : DEFAULT_PRICING;
  const estimate = estimateRequestCost({
    model: args.model,
    promptTokens: args.prompt,
    cachedTokens: args.cached,
    completionTokens: args.output,
    pricingTable,
  });
  const monthly = args.daily > 0 ? projectMonthlySpend(estimate, args.daily) : null;

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          ...estimate,
          nanodollars: Object.fromEntries(
            Object.entries(estimate.nanodollars).map(([k, v]) => [k, v.toString()]),
          ),
          ...(monthly ? { monthly: { ...monthly, monthlyNanos: monthly.monthlyNanos.toString() } } : {}),
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`Model:          ${estimate.model}`);
    console.log(`Uncached input: ${estimate.tokens.uncachedInput} tok (${formatUsd(estimate.usd.input)})`);
    console.log(`Cached input:   ${estimate.tokens.cachedInput} tok (${formatUsd(estimate.usd.cachedInput)})`);
    console.log(`Output:         ${estimate.tokens.completion} tok (${formatUsd(estimate.usd.output)})`);
    console.log(`Total/request:  ${formatUsd(estimate.usd.total)} (${estimate.nanodollars.total} nanodollars)`);
    if (estimate.nanodollars.cacheSavings > 0n) {
      console.log(`Cache savings:  ${formatUsd(estimate.usd.cacheSavings)} per request`);
    }
    if (monthly) {
      console.log(`Monthly (30d):  $${monthly.monthlyUsd.toFixed(2)} across ${monthly.requestsPerMonth} requests`);
    }
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
