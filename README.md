# CerasAI Token Cost Estimator

Nanodollar-accurate token cost calculator, prompt-cache savings estimator, and CLI for the [CerasAI Inference API](https://docs.cerasai.com/billing).

---

## English

### Why Nanodollars?
CerasAI meters every completed request to the exact token in nanodollars (`1 USD = 1,000,000,000 nanodollars`) directly at each model's published rate, where `cached_tokens` is a subset of `prompt_tokens`.

### CLI Usage
```bash
node bin/cerasai-cost.mjs \
  --model deepseek-ai/DeepSeek-V4.1-Flash-1017 \
  --prompt 50000 --cached 40000 --output 2000 --daily 500
```

Pass `--live` to fetch real-time pricing directly from `GET https://api.cerasai.cloud/v1/models` (no API key required).

### Active Models
<!-- CERASAI_MODELS_START -->
| Model ID | Maker | Input / 1M | Cached Input / 1M | Output / 1M |
| --- | --- | ---: | ---: | ---: |
| `zai-org/GLM-5.3-Flash` | Z.ai | $0.15 | $0.03 | $0.50 |
| `deepseek-ai/DeepSeek-V4.1-Flash-1017` | DeepSeek | $0.30 | $0.006 | $1.20 |
| `zai-org/GLM-5.3` | Z.ai | $1.40 | $0.26 | $4.40 |
| `deepseek-ai/DeepSeek-V4.1-Flash-1017-Fast` | DeepSeek | $0.33 | $0.0066 | $1.32 |
| `zai-org/GLM-5.3-Fast` | Z.ai | $1.54 | $0.286 | $4.84 |
| `zai-org/GLM-5.3-Flash-Fast` | Z.ai | $0.165 | $0.033 | $0.55 |
| `moonshotai/Kimi-K3.1-Pro` | Moonshot ai | $6.00 | $0.30 | $30.00 |

_Auto-synced from [`GET https://api.cerasai.cloud/v1/models`](https://api.cerasai.cloud/v1/models)._
<!-- CERASAI_MODELS_END -->

### Run Tests
```bash
npm test
```

---

## Bahasa Indonesia

Kalkulator biaya token presisi nanodollar (`1 USD = 1.000.000.000 nanodollar`), penghematan prompt caching, dan CLI untuk [API Inferensi CerasAI](https://docs.cerasai.com/id/billing).

### Penggunaan & Pengujian
```bash
npm test
node bin/cerasai-cost.mjs --model moonshotai/Kimi-K3.1-Pro --prompt 20000 --cached 10000 --output 1500
```

Tambahkan flag `--live` untuk mengambil tarif terbaru langsung dari `GET https://api.cerasai.cloud/v1/models`.

## License
MIT — see [LICENSE](./LICENSE).
