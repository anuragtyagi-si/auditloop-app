# AuditLoop v2.1

A guided website-audit tool that turns an auditor's own findings into a client-ready report: a plain-English verdict first, then scores, a tiered and revenue-ranked fix list, a receipt (evidence, source, method) for every score and finding, an A4 print dossier and a shareable 1200×630 verdict card.

Live preview: https://anuragtyagi-si.github.io/auditloop-app/

It is a static site: plain HTML, CSS and JavaScript, no build step, no frameworks, no CDNs, no trackers. Fonts (Inter, IBM Plex Mono) are self-hosted under `assets/fonts/` with their OFL 1.1 licences. A self-only Content Security Policy is set in `index.html`.

## Run locally

Serve the folder over http (ES modules do not load from `file://`):

```
python3 -m http.server 4173
```

Then open http://127.0.0.1:4173/. All paths are relative, so it also works from a subfolder.

## Honesty notes

- AuditLoop does not inspect any website. Every figure and finding is typed in by the auditor.
- Every score and finding is labelled **Measured** (teal, solid: the auditor supplied a figure from a named source) or **Assessed** (indigo, dashed: the auditor's judgement). The app cannot verify a "Measured" figure.
- The 6 built-in demo audits are invented businesses on reserved `.example` domains. They are labelled **Fictional demo** (ochre, dotted) wherever they appear: lists, reports, print and verdict cards.
- Currency figures are labelled **Estimate**. They are a simple model on the auditor's own inputs, used to order fixes. They are not forecasts, and there are no percentage-lift claims.
- Audits are stored only in your browser's localStorage, under keys starting `auditloop_`. Nothing is sent anywhere.

## Contact

Want the fixes done? Email [work@anuragtyagi.tech](mailto:work@anuragtyagi.tech). The buttons in the app open your own email app with a prefilled note; nothing is sent until you press send.

## What is in this repository

- `index.html`, `assets/` (css, js, fonts with licences, logo mark): the whole app.
- `BUILD_REPORT.md`: design rationale, acceptance checklist and test results for v2.1.
- Not included, to keep the repository small: the test suites (`tests/`) and the screenshot set (`screenshots/`) that `BUILD_REPORT.md` refers to.
