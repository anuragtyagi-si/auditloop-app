# Test fixtures

- `psi-429-recorded.json`: the real response body Google PageSpeed Insights v5 returned to this VM on 2026-12-20 for a keyless request (HTTP 429, quota exceeded). Recorded, unmodified.
- `psi-success.json`, `psi-example.json`: NOT recorded PSI responses (PSI refused every keyless request with 429). They are real Lighthouse 12.8.2 results produced on this VM with the Lighthouse CLI (mobile emulation) for https://www.w3.org/WAI/demos/bad/before/home.html and https://example.com/, with screenshots and per-audit detail tables stripped, wrapped in the documented PSI v5 envelope (`id`, `loadingExperience`, `lighthouseResult`, `analysisUTCTimestamp`). PSI serves a newer Lighthouse version, so audit ids may differ from live responses.
