# CerasAI Token Cost Estimator

Nanodollar-accurate token cost calculator, prompt-cache savings estimator, and CLI for the [CerasAI Inference API](https://docs.cerasai.com/billing).

---

## English

### Why Nanodollars?
CerasAI meters every completed request to the exact token in nanodollars (`1 USD = 1,000,000,000 nanodollars`) using a single standard serving mode per model, where `cached_tokens` is a subset of `prompt_tokens`.

### CLI Usage
```bash
node bin/cerasai-cost.mjs \
  --model deepseek-ai/DeepSeek-V4.1-Flash-1017 \
  --prompt 50000 --cached 40000 --output 2000 --daily 500
```

Pass `--live` to fetch real-time pricing directly from `GET https://api.cerasai.cloud/v1/models` (no API key required).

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
