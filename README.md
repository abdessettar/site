# abdessettar.xyz

Source of [abdessettar.xyz](https://abdessettar.xyz): a static [Astro](https://astro.build) site served from
a Raspberry Pi through a Cloudflare Tunnel, with a Cloudflare Pages copy as the fallback.

| Folder | What |
|---|---|
| `site/` | The Astro site. Posts are in `site/src/content/posts/`. |
| `infra/pi/` | The Pi: Docker Compose stack (Caddy, Umami, Postgres, cloudflared), `setup.sh`, deploy scripts. |
| `infra/homelab/` | Monitoring checks. |
| `tools/` | One-off and helper scripts (Bear Blog import, chart data, local preview server). |

```sh
cd site
npm ci
npm run dev      # local preview
npm run build    # dist/ + feeds + CSP + search index
npm run budgets  # JavaScript per page, gzipped
```

The interactive charts' data is published under `/data/` (JSON, CSV, Parquet).
No secrets live in this repository.
