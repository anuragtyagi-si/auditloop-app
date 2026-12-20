# AuditLoop v3 — Build Report

Built 2026-12-20 on top of v2.1. Deployed to `anuragtyagi-si/auditloop-app` (`main`) and served by GitHub Pages at https://anuragtyagi-si.github.io/auditloop-app/.

The repository is kept lean: `tests/` and `screenshots/` are **not** in it. Test names, result files and screenshots cited below exist in the build workspace only. Part II is the v2.1 report, kept unchanged as the record of the design and of everything v3 inherits.

# Part I — v3

## 1. Competitor study: working models

Scope and method: a brief desk study of how 20 website-audit products work (what goes in, what comes out, where the work runs, how they convert). It is written from the products' publicly documented behaviour as known to the author; the sites were not re-crawled or re-tested in this session, so pricing and limits are deliberately left out. Only working-model patterns were taken. No copy, design or assets were copied.

| # | Product | Working model | What AuditLoop v3 adopted | What a static site cannot honestly do |
|---|---|---|---|---|
| 1 | Google PageSpeed Insights | URL in; Google's servers run Lighthouse and return lab scores, plus field data (CrUX) when the page has enough traffic | The measurement itself: v3 calls the PSI v5 API from the browser. URL-in/score-out, mobile/desktop switch, lab metrics | Run Lighthouse itself. v3 depends on Google answering; field data is not shown |
| 2 | Lighthouse (DevTools/CLI) | Local headless-Chrome audit; four weighted category scores; audits with estimated savings; JSON/HTML export | Category scores as returned; failing audits become findings; savings and weights drive the default impact; JSON report import | Launch a browser or throttle a network from a web page |
| 3 | GTmetrix | Hosted Lighthouse run from chosen test locations; grade, Web Vitals, waterfall, history, monitoring, PDF | Verdict first, then vitals, then a prioritised list; re-run and compare to the previous run; print to PDF | Waterfalls, test locations, video, scheduled monitoring |
| 4 | Pingdom Tools | Hosted page-load test from a region; grade, load time, request breakdown; uptime monitoring as the paid product | One-field start; plain-language grade band | Any server-side probe, uptime checks, alerts |
| 5 | WebPageTest | Real browsers/devices in many locations; multi-run, filmstrip, waterfall, deep diagnostics; test history | Stating the device and run conditions on every result; before/after only between real stored runs | Real devices, multiple runs, filmstrips, traces |
| 6 | Semrush Site Audit | Cloud crawler over a whole site; site-health score; issues split into errors/warnings/notices; scheduled re-crawls | Three-level severity and a single health number that is explained | Crawl more than the one page measured; site-wide issue counts |
| 7 | Ahrefs Site Audit | Cloud crawler; health score = share of URLs without errors; issue list with affected URLs; crawl comparison | A score whose formula is stated on its receipt; run-to-run comparison | Crawl, link graph, backlink data |
| 8 | Screaming Frog SEO Spider | Desktop crawler run by the auditor; raw tabular data; the auditor interprets and exports | The auditor stays in charge: every generated finding is editable, and the tool states what it measured versus what the auditor judged | Crawl from a browser tab (cross-origin pages are not readable) |
| 9 | SEOptimer | URL in; instant graded report across SEO, usability, performance, social; white-label PDF; embeddable lead form | Client-ready report and PDF as the deliverable; category grades; lead-gen CTA on the report | Fetch the page's HTML for on-page checks (blocked by CORS without a backend) |
| 10 | WooRank | URL in; score plus a prioritised checklist marked pass/improve/error; lead-gen tooling for agencies | Pass / partly / fail checklist feeding a score (used for the assessed conversion checks) | Automated on-page, social and backlink checks |
| 11 | Ubersuggest (Neil Patel) | URL in; SEO score, top issues ranked by "SEO impact" and "difficulty"; upsell to services | Impact and effort shown per fix; fixes ordered by expected value; service CTA | Keyword, traffic and backlink estimates |
| 12 | HubSpot Website Grader | URL (and email) in; four category scores, short advice per category; funnel into HubSpot | Small number of named categories, one headline score, a clear next step. No email gate was copied | Collect leads server-side; v3 uses a prefilled mailto instead |
| 13 | Dareboost (now part of Contentsquare) | Hosted test in a real browser; score, prioritised tips, comparison and monitoring | Prioritised tips with the evidence attached; comparison of two runs | Hosted browsers, monitoring, competitor benchmarks |
| 14 | Varvy | URL in; simple pass/fail against Google's guidelines with a plain explanation of each | Plain-English explanation next to every check | Fetch and inspect the page server-side |
| 15 | Sitebulb | Desktop/cloud crawler; "Hints" ranked by importance with explanations; audit-to-audit comparison; client-ready reports | Tiered fix list (Do first / Plan next / Tidy / Monitor); each fix explains why it matters | Crawl; site-wide visualisations |
| 16 | WAVE (WebAIM) | Page loaded through WebAIM's server or a browser extension; accessibility errors and alerts overlaid on the page; says human judgement is needed | Saying plainly what an automated check cannot judge; assessed items carry a different label from measured ones | Inject into or overlay another site's page |
| 17 | axe DevTools (Deque) | Extension/library that runs rules in the page; issues with impact levels (critical to minor); "needs review" bucket | Severity levels per finding; Lighthouse's accessibility score (which runs axe-core) is used as returned | Run axe on a third-party page from another origin |
| 18 | Yellow Lab Tools | URL in; server-side run; global score and per-category grades with the offending rules | Per-category score with drill-down to the evidence (receipts drawer) | Server-side page instrumentation |
| 19 | DebugBear | Scheduled lab tests plus real-user monitoring; trends; lab-versus-field shown side by side; free one-off test as acquisition | Labelling lab data as lab data, never as real-user data; a free instant test that leads to a service CTA | Real-user monitoring, scheduling, trends over many runs |
| 20 | Request Metrics | Real-user monitoring via a script on the customer's site; Core Web Vitals from real visits; free speed check as acquisition | Core Web Vitals named and shown first among metrics | Field data: v3 has no script on the audited site and shows none |

**Patterns adopted (the working model v3 implements):** (1) instant URL in, scores out, from a real measurement; (2) a few named category scores under one headline verdict; (3) prioritised issue list with severity, impact and effort; (4) Core Web Vitals / lab metrics shown with their conditions; (5) before/after between two real runs; (6) a shareable, printable client report; (7) a lead-generation CTA on every result.

**Deliberately not adopted:** email gates before results, invented benchmark or "lift" numbers, grades with no stated formula, and any wording that implies a crawl of the whole site.

**What a static page cannot do, stated once:** it cannot run a browser, crawl, read another origin's HTML, schedule anything, keep history outside this browser, or collect field data. v3 therefore measures one page per run through Google's API and labels everything else Assessed.

## 2. What v3 does

| Area | What was built | Honesty rule it enforces |
|---|---|---|
| Live measurement | The browser calls Google PageSpeed Insights v5 (`/pagespeedonline/v5/runPagespeed`) for the entered address. Mobile (default) or desktop. Categories requested: performance, accessibility, seo, best-practices | Scores are shown exactly as returned (0–1 × 100, rounded). A category Google does not return stays unscored |
| Lab metrics | LCP, CLS, TBT, FCP, Speed Index, and INP when the response contains it | Labelled lab data, not data from real visitors. A metric that is absent is not shown |
| Provenance | Every PSI figure is Measured (teal, solid), source "Google PageSpeed Insights (Lighthouse lab data)", with fetched-at time, device, requested and final address after redirects, Lighthouse version and a link to the PSI report, all on the receipt | Nothing is labelled Measured unless it came from a response or an imported report |
| Findings | Failing Lighthouse audits (up to 10) become editable findings | Changing a measured finding's wording or evidence relabels it Assessed. Changing only impact, effort, severity or category does not |
| Impact/effort defaults | Impact: from the audit's estimated time saving or layout-shift saving for performance, from the Lighthouse audit weight otherwise. Effort: from a fixed AuditLoop table per audit type | The receipt states the rule. Effort is called an AuditLoop default, because Lighthouse does not rate effort |
| Guided checks | Exactly 16 checks across conversion, trust, UX, contact, checkout, mobile and content. Each is Pass / Partial / Fail / Not applicable with a note field. Failed and partial checks generate editable findings. The Guided score is the weighted share of answered checks; coverage is shown as answered/16 | Always Assessed (indigo, dashed). Unanswered checks do not count for or against |
| Dual-track scoring | Two separate scores side by side: **Automated track** (PageSpeed/Lighthouse categories, with DNS counted in coverage) and **Guided track** (assessed checks and findings). Each has its own band, coverage (e.g. 4/5, 12/16), confidence (high / medium / low / none) with the reason stated, provenance tag and receipt | There is no combined number anywhere: not in the model (`scoreAudit` has no `overall`), UI, report, print, card, summary or email. The verdict sentence names both tracks in words |
| DNS checks | SPF, DMARC and MX for the audited domain via `https://dns.google/resolve`, fetched from the browser. Raw records, queried name and time are on the receipt | Measured, source "Google Public DNS (dns.google)". A missing record is a finding only when the query succeeded. A failed query (HTTP error, timeout, network, non-zero DNS status) says "could not check" and creates no finding. DNS results count toward Automated coverage but do not alter the Automated score, which is the Lighthouse categories only |
| Findings register | Table with order, finding, tier, category, impact, effort, provenance, source, owner and status (open / in progress / done / won't fix). Add, edit, delete, reorder; filters by status, tier and provenance; status changes persist | The tiered fix list is derived from the register. Private notes stay in the browser |
| Share link | `#/s/<payload>`: the audit compressed (deflate-raw) and base64url-encoded in the URL hash, so it never reaches a server. Opens a clearly labelled read-only view with "Save an editable copy". Copy-link button and native share with fallback. Above 8,000 characters the app warns and offers JSON export instead | Stripped before encoding: API key, private notes, visitor / conversion-rate / order-value figures (and so revenue estimates) and the previous run. Tested by searching the decoded payload |
| Print / card | A4 dossier and 1200×630 card show both tracks with coverage and confidence, DNS table and receipts, register with owner and status, receipts appendix | No key or private note in any artefact (tested in report HTML, PDF, card text, summary, mailto, share link, JSON export) |
| Cache and compare | Last result per address and device is kept in `auditloop_psi_cache`; the cache age is shown; re-run is one click; a delta is shown against the previous stored run | Deltas only between two real stored runs of the same address and device |
| Failure handling | Invalid address, network/CORS, HTTP error, HTTP 429, 60 s timeout with elapsed time and Cancel, page unreachable by Google, unreadable response, response without scores | Every failure says the measurement failed and why, records no score, and offers the guided assessed audit |
| 429 screen | Explains that the shared keyless quota is used up, then four routes in order: try again later, add your own key, import a JSON report, continue with the guided assessed audit | No route produces a number that was not measured |
| Own API key (optional) | Masked field with Show/Hide, Save and Clear; help text for getting a free key; warning not to share it. Stored only in this browser as `auditloop_psi_key`. The keyless request is always tried first; the key is used for one retry only after a keyless 429 | The key is sent only to Google as the `key` parameter. It is never in an audit, the cache, a report, print, verdict card, copied summary, email or this repository. The saved key is never rendered back into the page; only its last four characters are shown |
| JSON import | Drop or choose a PageSpeed/Lighthouse JSON file; parsed in the browser, not uploaded | Measured, source = the file name; run time and address come from inside the file. Non-Lighthouse JSON, or a report without a run time or address, is rejected with the reason. Missing categories stay missing |
| Inherited from v2.1 | Verdict-first layout, receipts drawer, tiered revenue-ranked fixes, report and A4 print with receipts appendix, 1200×630 verdict card (+2×), tier and main CTAs to work@anuragtyagi.tech, Cmd/Ctrl+K, six labelled fictional demos, mobile action bar | Unchanged; see Part II |

## 3. CSP and privacy change

- `connect-src` is now `'self' https://www.googleapis.com https://dns.google`. Every other directive is unchanged and self-only.
- The audited **domain** goes to Google Public DNS only when the user presses the DNS check button; the UI says so beforehand.
- The page **URL** leaves the browser only when the user presses Measure: the page address (and the user's own key, if one is saved and the keyless attempt was refused) goes to Google PageSpeed Insights. The UI says so before the request.
- No key is in the code, no account, no tracking.
- The CSP is a `<meta>` tag; GitHub Pages cannot send it as a header.

## 4. Tests

Final run after the last code change. Google is never contacted by these suites: PSI and DNS requests are intercepted and answered from fixtures.

| Suite | Width | Passed | Console errors | CSP violations | External requests | Overflow |
|---|---|---|---|---|---|---|
| Unit (`unit.test.mjs`, `v3.unit.test.mjs`) | n/a | 57 / 57 | n/a | n/a | n/a | n/a |
| v3 / P0 (`v3.mjs`) | 1920 | 166 / 166 | 0 | 0 | 37, all mocked (PSI 19, DNS 18) | none |
| v3 / P0 | 390 | 163 / 163 | 0 | 0 | 33, all mocked (PSI 18, DNS 15) | none |
| v3 / P0 | 320 | 163 / 163 | 0 | 0 | 33, all mocked (PSI 18, DNS 15) | none |
| Flows (`e2e.mjs`) | 1920 / 390 / 320 | 154 / 162 / 162, all passed | 0 | 0 | 0 | none |
| v2.1 checks (`v21.mjs`) | 1920 / 390 / 320 | 55 / 59 / 59, all passed | 0 | 0 | 0 | none |
| Click-test | 1920 | 724 activated, 0 dead; flows 57 / 57; focus ring 522 / 522 | 0 | 0 | 0 besides mocked PSI/DNS | none |
| Click-test | 390 | 760 activated, 0 dead; flows 59 / 59; focus ring 545 / 545 | 0 | 0 | 0 besides mocked PSI/DNS | none |
| Click-test | 320 (key states) | 381 activated, 0 dead; flows 59 / 59; focus ring 274 / 274 | 0 | 0 | 0 besides mocked PSI/DNS | none |

"Console errors 0" excludes the browser's own log lines for mocked failed requests (16 per v3 run), which the suite counts separately.

What the v3 suite covers: PSI success, 429, keyed retry, rejected key, timeout, cancel, cache and compare; JSON import valid and invalid; DNS found, no record, NXDOMAIN, HTTP 500, network failure and timeout; exactly 16 checks with notes; two tracks with separate score, coverage and confidence and no blended number; register add / edit / delete / reorder / filter / status persistence; key scrubbing in report, print, card, summary, mailto, share link and JSON export; share-link round trip, broken link and oversized payload.

One slip to record: an earlier click-test run, before DNS was added to its mock list, sent three real lookups to dns.google for the test's own made-up client domain. The final runs above are fully mocked.

Fixtures: `psi-429-recorded.json` is the real body Google returned to the build machine. The success fixtures are **not** recorded PSI responses, because Google refused every keyless request. They are real Lighthouse 12.8.2 results produced with the Lighthouse CLI for `https://example.com/` and the W3C "Before and After" demo page, wrapped in the PSI v5 envelope. PSI runs a newer Lighthouse, so live audit ids may differ.

## 5. Real PageSpeed Insights smoke test

One real keyless request was made from the build machine to `runPagespeed?url=https://example.com`. Google answered **HTTP 429**, "Quota exceeded for quota metric 'Queries' and limit 'Queries per day'". No real PSI success was observed. The body is kept as the 429 fixture.

## 6. Deployment and live verification

- Commit `296a5f6e4d3a82949d447e2d7d86f8e1b959c2ef` on `main` (app). A later docs-only commit adds this section. No force-push.
- Pages served the new build about 40 seconds after the push; HTTP 200; `index.html`, `app.js`, `core.js` and `app.css` are byte-identical to the commit.
- The v3 suite pointed at the live URL (PSI and DNS mocked): 166 / 166 at 1920, 163 / 163 at 390 and 320; console errors 0, CSP violations 0, no unmocked external request, no overflow.
- Real requests from the live origin in headless Chrome, not mocked:
  - PageSpeed Insights, keyless, `https://example.com`: **HTTP 429**, "Quota exceeded ... Queries per day". The reply was readable by the page (CORS allowed), so the app shows its 429 screen. No live PSI success has been observed.
  - Google Public DNS for `w3.org`: SPF, DMARC and MX all answered HTTP 200, Status 0, with real records, and the CSP allowed the requests.
- The flow, v2.1 and click-test suites were run on the same files locally, not against the live URL.

## 7. P0 landed, and what is deferred

All seven P0 items of the Gemini plan landed: (1) own-key vault, scrubbing, JSON import, 429 screen; (2) DNS checks; (3) dual-track scoring; (4) 16 guided checks; (5) findings register; (6) sanitised share link; (7) print update.

Deferred (not built):
- CrUX field data, multi-page or scheduled runs, and trend history beyond one previous run.
- DKIM, BIMI, DNSSEC, CAA and SPF-syntax depth checks (only presence of SPF, DMARC, MX).
- Owner as a pick-list, due dates, bulk edit and CSV export for the register.
- Importing an exported AuditLoop JSON back in (export is one-way today; the share link is the restore path).
- Short-link service for oversized share payloads (needs a backend).
- Real-device, cross-browser and screen-reader testing.

## 8. Caveats

- **DNS.** Checks record presence and the raw record only; they do not judge whether an SPF or DMARC policy is well configured. A domain's `www.` prefix is dropped before lookup. Real DNS answers were not part of the automated suites.
- **Share links** put the audit content in the URL; anyone with the link can read it. Browsers without CompressionStream fall back to uncompressed links.

- **Quota.** Google's keyless quota is shared and was exhausted for every real attempt during this build. Until Google answers, the live keyless path ends on the 429 screen. A successful live PSI response has therefore **not** been observed by this build; the success path is verified only against the Lighthouse-derived fixtures.
- **Own key untested against Google.** No real key was available, so the keyed retry, the rejected-key state and the keyed-429 state are verified only against mocked responses.
- **Lab, not field.** All measured figures are one Lighthouse lab run on Google's servers. They vary between runs and are not real-visitor data. CrUX field data is not shown.
- **CORS.** Google's API returned an `Access-Control-Allow-Origin` header for the Pages origin even on the 429, so the browser can read the reply. Other network failures are indistinguishable from CORS in a browser and are reported as "network or CORS".
- **One page per run.** No crawl, no site-wide figures.
- **Key storage.** localStorage is readable by anyone using the same browser profile. The UI says to clear the key on a shared computer.
- **Test environment.** Headless Chrome on Linux only. No real phones, other browsers or screen readers. Sign-offs are self-review by one session.
- **Competitor study** is a desk study from publicly documented behaviour; the products were not re-tested.

# Part II — v2.1 report (unchanged)

# AuditLoop v2.1 — Build Report

Built 2026-12-20. Nothing was pushed, deployed, published, or opened as a PR. The project folder is not a git repository. Deliverable: `auditloop-v2.1.zip` plus this report.

Every result below comes from the final run after the last code change. Raw output: `tests/unit-results.txt`, `tests/e2e-results.txt`, `tests/e2e-results.json`, `tests/v21-results.txt`, `tests/v21-results.json`, `tests/clicktest-results-{1920,390,320}.txt|json`, and the per-element logs `tests/clicktest-log-{1920,390,320}.txt`.

Sections A to E are new in v2.1. Sections 1 to 6 describe the v2 build and still apply, except where A says otherwise.

## A. What changed in 2.1

### Gemini critique: what landed

All 12 items landed. None was dropped. Two have a stated limit (items 1 and 5).

| # | Item | Status | What was done | Evidence |
|---|---|---|---|---|
| P0-1 | Deterministic tests | Landed, with a limit | `tests/cdp.mjs` now awaits `document.fonts.ready` plus two animation frames after every navigation (`page.settle`), and `page.idle` waits on conditions (no running animations, no pending reveal, dials finished) before screenshots and measurements. The two timing-dependent waits in `e2e.mjs` (2.3 s settle, 2.4 s reveal) are now condition waits. Limit: short fixed pauses after key presses remain (32 in `e2e.mjs`, 23 in `clicktest.mjs`, 0 in `v21.mjs`); no assertion depends on font timing. | `v21.mjs` "P0-1 fonts"; 3 consecutive identical 1920px runs after the last fix |
| P0-2 | Verdict PNG | Landed | Drawn on a 2400×1260 backing canvas (2x). "Download PNG" exports exactly **1200×630** (high-quality downsample of the 2x canvas); "Download 2× PNG" exports exactly **2400×1260**. All text is clamped: verdict to 3 lines with ellipsis, name/host, fix titles, metadata and labels to one line with ellipsis. New provenance bar: Measured teal solid, Assessed indigo dashed, Demo ochre dotted, each labelled, sized by how many scores and findings carry each label. Demo stamp kept. Dial label spacing fixed (section B). | `v21.mjs` "P0-2" (7 checks per width, with a 112-character name and a 136-character unbroken fix title); unit "v2.1 verdict card spec"; `screenshots/verdict-card-export-*.png` |
| P0-3 | Mobile receipts drawer | Landed | Bottom sheet, `max-height: 88dvh` (88vh fallback), receipt scrolls inside the sheet, page scroll locked while open, header with the Close button stays pinned, focus trap, Esc, focus restore. Desktop stays a right slide-over. | `v21.mjs` "P0-3" (8 checks at 390 and 320, 7 at 1920); `{w}-receipts-drawer.png` |
| P0-4 | Tier CTAs | Landed | Every tier that has fixes gets a `mailto:work@anuragtyagi.tech` link. Subject names the tier; body has the verdict, the tier name and its top 3 fixes. Clicks are intercepted in tests; nothing is sent. | `v21.mjs` "P0-4" (5 checks); unit "v2.1 tier CTA" |
| P1-5 | Print pagination | Landed, with a limit | Fix cards, score cards, receipts, the CTA block and the colophon use `break-inside: avoid`; headings and tier heads use `break-after: avoid`; orphans/widows 3; appendix starts on a new page; `@page` footer with the CTA address and "Page n of N". Limit: the footer rule is asserted in the CSS, but its rendering inside the PDF was not inspected (no PDF text tool in this environment). | `v21.mjs` "P1-5" (5 checks); `{w}-report-print.pdf`, `{w}-long-strings-report-print.pdf` |
| P1-6 | tabular-nums | Landed | Applied to every element. It needed `!important` because the `font` shorthand resets it; that was a real miss found by the new check. | `v21.mjs` "P1-6" |
| P1-7 | Provenance colophon | Landed | "How to read the labels" block (colour, line style, meaning) on the report, in print, and on the verdict view. Demo row only on demos. | `v21.mjs` "P1-7" (3 checks) |
| P1-8 | 3-action bar | Landed | Email ("Get these fixed"), Share verdict, Print/PDF in the same order on overview, report and verdict view; the mobile sticky bar carries the same three inside an audit and the single email CTA elsewhere. 44px+ targets; the bar does not cover the end of the page. | `v21.mjs` "P1-8" (up to 6 checks) |
| P1-9 | Motion tokens | Landed | `--dur-fast/base/slow/loop` and `--ease`; every transition and animation uses them; only transform and opacity animate; reduced motion sets every token to .001ms; reveal threshold 0 kept. | `v21.mjs` "P1-9" (6 checks) |
| P2-10 | Receipt ↔ fix crosslink | Landed | Each fix opens its receipt; the receipt has "Show this fix in the list", which closes the drawer, scrolls to the fix, moves focus to it and outlines it (the pulse is off under reduced motion). | `v21.mjs` "P2-10" (2 checks); `{w}-crosslink-highlight.png` |
| P2-11 | navigator.share | Landed | Uses the native share sheet when present; a cancelled share shows a quiet status line and no error; without it, falls back to copying the verdict text. | `v21.mjs` "P2-11" (3 checks) |
| P2-12 | Copy summary | Landed | One click copies verdict, every score with provenance, top 3 fixes per tier and the CTA; success shown in a status line and toast. | `v21.mjs` "P2-12" (2 checks); unit "v2.1 copy summary" |

### Conversion and visual polish

- New "Next step" block after the fix list, at the end of the report (and in print) and beside the verdict card: email button, the address in plain text, a three-step "What happens next", and a trust line (Assessed/Measured tags, or the Fictional demo stamp on demos).
- "Get these fixed" is now the primary (cobalt) button next to the verdict, with a line saying nothing is sent until the user presses send.
- Demo mailto bodies now quote the demo verdict.
- Copy and download give a status line ("Saved … 1200 × 630 PNG").
- No testimonials, logos, statistics or percentage claims were added.

### Defects found by the new tests and fixed

| Found by | Defect | Fix |
|---|---|---|
| `v21.mjs` long strings | A long unbroken word pushed the 390px overview 271px and the report 948px past the viewport | `overflow-wrap: anywhere` on the body |
| `v21.mjs` P1-6 | Tabular figures were not applied to prices and tier counts | see P1-6 |
| `v21.mjs` P0-3 | Scroll lock could stay on for a moment after Esc on desktop (seen in 1 of 2 runs) | lock is released on the dialog's `cancel` event as well as `close`; 3 clean runs after |
| click-test | The date field's calendar button had no visible focus ring on the last Tab stop | `input:focus-within` ring |
| self-review | Drawer height was 86vh, not the 88dvh in the brief; no scroll lock | see P0-3 |
| self-review | PNG dial label sat close to the divider | section B |

## B. PNG label spacing

Layout in 1200×630 units: the dial ring ends at y 308, the band label sits at y 344, the "SCORE: …" provenance label at y 372, and the divider at y 400, so there are 28 units between the last label baseline and the divider (v2 had about 2). Fix rows start at y 438; the provenance bar is at y 548 with labels at y 572; the CTA baseline is y 606.

Checked by eye on the exported files `screenshots/verdict-card-export-demo-fernbrook-1200x630.png` and `screenshots/verdict-card-export-long-strings-390w-1200x630.png`: stamp, labels, bar and CTA are separate and legible, and long strings end in an ellipsis inside the margins.

## C. Acceptance checklist

**41 / 41 pass** after the fixes in this pass. "e2e" means `tests/e2e.mjs`, "v21" means `tests/v21.mjs`, "unit" means `tests/unit.test.mjs`; `{w}` is 1920, 390 or 320.

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Palette: canvas #F7F6F2, ink #111315, cobalt #1D4ED8 | Pass | tokens `--paper: #F7F6F2`, `--ink: #111315`, `--accent: #1D4ED8` in `assets/css/app.css` (read, no dedicated test); e2e palette-contrast output; `1920-home.png` |
| 2 | Inter + IBM Plex Mono self-hosted, no font requests off-origin | Pass | v21 "P0-1 fonts"; e2e external requests 0 |
| 3 | Verdict-first hero: sentence before any number in DOM order | Pass | e2e "verdict before numbers"; `{w}-overview.png` |
| 4 | Receipts drawer: right slide-over on desktop | Pass | v21 "P0-3 drawer: right slide-over"; `1920-receipts-drawer.png` |
| 5 | Receipts drawer: bottom sheet on mobile, 88dvh, inner scroll, scroll lock, pinned Close | Pass (fixed in 2.1) | v21 "P0-3" at 390 and 320; `390-receipts-drawer.png` |
| 6 | Drawer semantics: dialog, aria-modal, focus trap, Esc, focus restored | Pass | v21 "P0-3"; click-test flow "receipt drawer" |
| 7 | Every score and finding has a receipt | Pass | unit "receipts"; e2e receipts checks |
| 8 | Provenance: Measured teal solid / Assessed indigo dashed / Demo ochre dotted, each with a text label | Pass | e2e "provenance" checks; v21 "P1-7 colophon" |
| 9 | Provenance survives print | Pass | v21 "P1-7 colophon survives print"; e2e print checks; `print-a4-dossier-demo.png` |
| 10 | Provenance colophon on report, print and verdict view | Pass (new in 2.1) | v21 "P1-7" |
| 11 | Verdict PNG exported at exactly 1200×630 (2400×1260 backing canvas; 2x file also offered) | Pass (fixed in 2.1) | v21 "P0-2"; e2e "verdict PNG"; exported PNGs |
| 12 | PNG demo stamp on demos, none on client audits | Pass | e2e "verdict PNG … stamp"; v21 "P0-2 … (demo)" |
| 13 | PNG text clamped with long strings; provenance bar; dial label spacing | Pass (fixed in 2.1) | v21 "P0-2"; `verdict-card-export-long-strings-*.png` |
| 14 | Copyable verdict text | Pass | e2e verdict text check; click-test flow "verdict card: copy" |
| 15 | Tiered fixes: Do first / Plan next / Tidy / Monitor, revenue-ranked inside tiers | Pass | unit "tiers"; e2e tier checks |
| 16 | Tier CTAs with tier, top fixes and verdict prefilled | Pass (new in 2.1) | v21 "P0-4"; unit "v2.1 tier CTA" |
| 17 | No fake percentage-lift claims anywhere | Pass | unit "honesty" (2 tests); e2e "no fake % lift" per screen; v21 "P2-12 … no percentage-lift" |
| 18 | Motion: transform/opacity only, tokenised durations | Pass (fixed in 2.1) | v21 "P1-9" |
| 19 | prefers-reduced-motion honoured | Pass | e2e reduced-motion checks; v21 "P1-9 … reduced-motion" |
| 20 | Reveal fail-safe: threshold 0, content visible without observer | Pass | e2e reveal and no-IntersectionObserver checks; v21 "P1-9 reveal" |
| 21 | Mobile sticky CTA / 3-action bar | Pass (extended in 2.1) | v21 "P1-8"; e2e "sticky CTA"; click-test flow "sticky mobile CTA" |
| 22 | Touch targets at least 44px | Pass | e2e target-size checks; v21 "P0-4 … 44px", "P1-8 … 44px" |
| 23 | No horizontal overflow at 320px, including long strings | Pass (fixed in 2.1) | e2e overflow checks; v21 "no horizontal overflow" (5 screens); click-test overflow 0 |
| 24 | WCAG AA contrast on the palette | Pass | e2e contrast audit, minimum 5.52:1 |
| 25 | Visible focus everywhere, focus restored after dialogs | Pass (fixed in 2.1) | click-test focus ring 411/411, 436/436, 183/183 |
| 26 | Print: A4 dossier, verdict first, scores, tiered fixes, receipts appendix | Pass | e2e print checks; `{w}-report-print.pdf` |
| 27 | Print pagination: no split cards, no orphaned headings, appendix on a new page, page-number footer rule | Pass (new in 2.1; footer rendering not inspected) | v21 "P1-5" |
| 28 | CTA work@anuragtyagi.tech, mailto prefilled with the verdict | Pass | unit "verdict: mailto"; e2e CTA checks; click-test mailto assertions |
| 29 | CTA prominent at verdict, after fix list, in report/print, in sticky bar; "what happens next"; trust cues | Pass (new in 2.1) | `{w}-overview-full.png`, `{w}-report-full.png`, `{w}-verdict-card.png`; e2e report CTA check |
| 30 | Honesty: no scan/crawl/fetch wording | Pass | unit "honesty: source files"; e2e wording check per screen |
| 31 | Real-client mode: Measured vs Assessed labelled, no invented scores | Pass | unit "measured/assessed" (3 tests); e2e real-client checks |
| 32 | Exactly 6 fictional demos, labelled wherever shown | Pass | unit "demos"; e2e demo checks; click-test "all 6 demo cards" |
| 33 | Guided inputs: multi-step, validated, forgiving, nothing lost | Pass | unit "validation" (4 tests); e2e keyboard-only wizard; click-test invalid/valid and reload |
| 34 | Score rings: animated, readable without colour | Pass | e2e "scores" and "score rings" checks; `{w}-overview.png` |
| 35 | Editable findings with live recompute | Pass | e2e findings checks; click-test edit/add/delete/reorder |
| 36 | localStorage, auditloop_* keys only, restore, safe clear | Pass | unit "localStorage" (2 tests); e2e persistence; click-test clear and reload |
| 37 | Cmd+K / Ctrl+K palette, every command works | Pass | click-test "all 21 commands"; e2e palette checks |
| 38 | Share with fallback; copy summary; receipt ↔ fix crosslink | Pass (new in 2.1) | v21 "P2-10", "P2-11", "P2-12" |
| 39 | Tabular figures | Pass (fixed in 2.1) | v21 "P1-6" |
| 40 | Deterministic tests: fonts ready before assertions | Pass (new in 2.1; fixed key-press pauses remain) | v21 "P0-1"; `tests/cdp.mjs` `settle`/`idle` |
| 41 | Static, strict self-only CSP, zero external requests, zero console errors | Pass | all browser suites: 0 / 0 / 0 at every width |

Items marked "fixed in 2.1" failed or were partial at the start of this pass.

## D. Click-test summary

`node tests/clicktest.mjs` uses real mouse events at the element's centre. For each state it reloads a saved snapshot, clicks one visible interactive element (links, buttons, inputs, selects, textareas, summaries, palette options), records what happened, and restores the state. An element is "dead" if nothing happens: no navigation, dialog, saved-data change, focus change, DOM change, mailto, download or print request. It then Tabs through the state and requires a visible focus ring at every stop.

| Width | Coverage | States | Elements / commands activated | Dead | Covered by another element | Flow checks | Focus ring at Tab stops | Console errors | CSP violations | External requests | Overflow |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1920px | every screen and state | 21 | 485 | 0 | 0 | 57 / 57 | 411 / 411 | 0 | 0 | 0 | 0 |
| 390px | every screen and state | 21 | 517 | 0 | 0 | 59 / 59 | 436 / 436 | 0 | 0 | 0 | 0 |
| 320px | key screens | 8 | 210 | 0 | 0 | 59 / 59 | 183 / 183 | 0 | 0 | 0 | 0 |

- "Disabled-by-design skipped": 16 at 1920 and 390, 7 at 320. These are wizard step buttons for steps not reached yet.
- Flow checks cover: invalid then valid wizard input, draft survives reload, real-client audit end to end, receipts drawer (open, Tab trap, Esc, focus restore), edit/add/delete/reorder findings, print request, verdict copy and PNG download, all 6 demo cards, every command-palette command via Ctrl+K and Cmd+K, mailto hrefs (asserted, never sent), clear data (cancel and confirm), persistence after reload, not-found page. 1920 has 2 fewer because the two sticky-mobile-bar checks do not apply there.
- 320 runs all the flow checks but crawls only the 8 key states (home, wizard steps 1 and 4, client overview, report, verdict card, receipts drawer, command palette), as briefed.
- The palette has 21 commands inside an audit. Two ("Overview", "Open audit") target the page the test starts on, so they are re-run from the Findings tab and must navigate.
- Test accommodations, stated plainly: the skip link is reached by keyboard focus (it is off-screen until focused); a toast left by the previous click is removed before the next click (toasts fade by themselves).
- Every click is logged in `tests/clicktest-log-{width}.txt` (1476 lines in total).

## E. Tests

Environment: Node v24.24.0, headless Chrome 156 (Linux), driven over the DevTools Protocol by `tests/cdp.mjs`. No test dependency is installed.

```
node --test tests/unit.test.mjs
node tests/e2e.mjs
node tests/v21.mjs
node tests/clicktest.mjs        # WIDTHS=390 to run one width
node tests/export-extras.mjs    # exported PNGs and the A4 print capture
```

`npm test` runs the first four. Set `CHROME_BIN` if Chrome is not found. The click-test takes several minutes per full width; in this run the three widths ran as separate processes, each under a 540 s timeout.

### Results (final run)

| Suite | Width | Passed | Console errors | CSP violations | External requests | Overflow | Min contrast | PNG |
|---|---|---|---|---|---|---|---|---|
| Unit | n/a | 27 / 27 | n/a | n/a | n/a | n/a | n/a | n/a |
| Headless flows (`e2e.mjs`) | 1920px | 154 / 154 | 0 | 0 | 0 | none | 5.52:1 | 1200×630 |
| Headless flows (`e2e.mjs`) | 390px | 162 / 162 | 0 | 0 | 0 | none | 5.52:1 | 1200×630 |
| Headless flows (`e2e.mjs`) | 320px | 162 / 162 | 0 | 0 | 0 | none | 5.52:1 | 1200×630 |
| v2.1 checks (`v21.mjs`) | 1920px | 55 / 55 | 0 | 0 | 0 | none | n/a | 1200×630 and 2400×1260 |
| v2.1 checks (`v21.mjs`) | 390px | 59 / 59 | 0 | 0 | 0 | none | n/a | 1200×630 and 2400×1260 |
| v2.1 checks (`v21.mjs`) | 320px | 59 / 59 | 0 | 0 | 0 | none | n/a | 1200×630 and 2400×1260 |
| Click-test | 1920px | 485 activated, 0 dead; flows 57 / 57 | 0 | 0 | 0 | none | n/a | n/a |
| Click-test | 390px | 517 activated, 0 dead; flows 59 / 59 | 0 | 0 | 0 | none | n/a | n/a |
| Click-test | 320px | 210 activated, 0 dead; flows 59 / 59 | 0 | 0 | 0 | none | n/a | n/a |

Contrast audit (`e2e.mjs`): lowest sampled text contrast 5.52:1 at every width; palette on `#F7F6F2`: cobalt 6.2, teal 5.89, indigo 7.31, ochre 5.64, cobalt text 7.38, ink 17.22. The new action bar, tier CTAs, "Next step" block and colophon were added to the sampled selectors.

## 1. What was built

AuditLoop v2 is a static, single-page website-audit tool. An auditor enters a client's site, optional traffic figures, optional measured scores (with a named source) and their own findings. The app turns that into:

- a plain-English verdict, shown before any number
- an overall score and five category scores (Conversion, Performance, SEO, Accessibility, Trust & content), each with a receipt
- a fix list in four tiers (Do first / Plan next / Tidy / Monitor), ordered inside each tier by the estimated revenue at stake
- a client-ready report that prints as an A4 dossier with a receipts appendix
- a shareable verdict card: copyable text plus a canvas-generated 1200 × 630 PNG

The app never contacts the audited site. Every figure is typed in by the auditor and labelled Assessed or Measured. Six fictional demo audits are included and labelled.

## 2. Design rationale

**Light, not dark (one line):** the product's output is a printed/PDF dossier a client reads, so the screen uses the same paper-and-ink surface as the page it produces.

- Identity: "Paper & Ink" per the Gemini Design Lead spec. Canvas `#F7F6F2`, ink `#111315`, cobalt `#1D4ED8`. Logo mark: an open loop closed by a tick (`assets/img/mark.svg`); wordmark "Audit" in ink, "Loop" in cobalt.
- Type: Inter (variable) for text, IBM Plex Mono for labels, figures and provenance tags.
- Scores are drawn as a tick-mark dial rather than a filled ring; the number is always printed as text in the centre with "/ 100" and a band word (Strong / Solid / Leaking / Critical), so the value never depends on colour.
- Provenance is the main visual system: teal solid = Measured, indigo dashed = Assessed, ochre dotted = Fictional demo. Each always carries its text label.
- Motion: transform and opacity only, short durations; dial ticks light up in sequence, sections fade up once, drawer slides in. All of it is switched off under `prefers-reduced-motion`.

### Colours darkened for text (AA on `#F7F6F2`)

Contrast ratios computed in the E2E run:

| Colour | Hex | Ratio on #F7F6F2 | Note |
|---|---|---|---|
| Ink | #111315 | 17.22:1 | |
| Cobalt | #1D4ED8 | 6.2:1 | spec value, passes as is |
| Cobalt text | #1A44C0 | 7.38:1 | slightly darker variant used for small text links |
| Teal (Measured) | #0B6B63 | 5.89:1 | |
| Indigo (Assessed) | #4338CA | 7.31:1 | |
| Ochre (Demo) | #8A5700 | 5.64:1 | darkened: a typical ochre such as #B7791F is only 3.37:1 and is not used for text |

Lowest contrast found across all sampled text in the app, at every width: **5.52:1** (AA needs 4.5:1).

### Fonts: route taken

**Self-hosted.** Inter and IBM Plex Mono woff2 files (Latin subset) are inside the zip under `assets/fonts/`, taken from the npm packages `@fontsource-variable/inter` and `@fontsource/ibm-plex-mono`, both under the SIL Open Font License 1.1. The licence texts are next to the files. They are loaded with `@font-face` from the same origin; the app makes no font request to any other host. A system stack follows as fallback.

This differs from the original brief's "no web fonts / system font stack" line; the later design spec asked for Inter + IBM Plex Mono self-hosted where legitimately obtainable, and that later instruction was followed. No external request is made either way (verified: 0 external requests in the E2E run).

## 3. Architecture

No build step, no dependencies, no framework. Total source is about 150 KB before fonts.

| File | Role |
|---|---|
| `index.html` | Shell: CSP meta tag, header, `<main>`, footer, three `<dialog>`s (command palette, confirm, receipt drawer), sticky mobile CTA |
| `assets/js/core.js` | Pure logic with no DOM: scoring, tiers, ranking, validation, verdict text, receipts, card spec, mailto, storage wrapper. This is what the unit tests import |
| `assets/js/demos.js` | The six fictional demo audits |
| `assets/js/app.js` | UI: hash router, views, wizard, findings editor, palette, drawer, canvas card, persistence |
| `assets/js/boot.js` | Fail-safe: shows an error state with the CTA if the app module never starts |
| `assets/css/app.css` | Design tokens and all screen styles |
| `assets/css/print.css` | A4 print stylesheet (`media="print"`) |
| `assets/fonts/` | Self-hosted woff2 + licences |
| `tests/` | Unit tests, a small Chrome DevTools Protocol driver, a static server, the E2E suite |

Routes: `#/`, `#/new`, `#/audit/:id`, `#/audit/:id/findings`, `#/audit/:id/report`, `#/audit/:id/verdict`.

How scores work (also printed in every receipt):

- Assessed category score = 100 minus a deduction per finding by severity, floor 0.
- Measured category score = the number the auditor typed, accepted only with a named source.
- A category with no findings and no measured score is "Not assessed" (N/A) and is left out of the overall score, not counted as perfect.
- Overall = weighted average of the categories that have a score.
- Revenue at stake per fix = baseline monthly revenue (visitors × conversion rate × order value, all entered by the auditor) × a fixed model weight per impact rating × a severity multiplier. It is shown as a currency figure tagged "Estimate". No percentage lift is shown anywhere. If the three figures are missing, fixes are still tiered and ordered, with no currency figure.

## 4. The 14 original requirements, mapped 1:1

| # | Requirement | How it is met | Evidence |
|---|---|---|---|
| 1 | Guided, validated, forgiving inputs; never lose data | 5-step wizard (Site, Traffic, Measured scores, Findings, Review). URL accepts input without a scheme; numbers accept common formats. Errors are shown inline and input is kept. The draft is saved on every change | Unit: 4 validation tests. E2E: "persistence: draft restored after reload at the same step" |
| 2 | Animated, accessible score rings, readable without colour | Tick dial with number, "/ 100", band word and provenance tag as text; accessible label on each dial | E2E: reduced motion "rings at final value"; screenshots `*-overview.png` |
| 3 | Impact/effort fix list, revenue-ranked | Each fix shows impact n/5, effort n/5 and the estimate; ordered by estimated revenue inside each tier | Unit: 2 revenue-ranking tests + tiers test. E2E: "tiers: revenue-ranked (descending) inside each tier" |
| 4 | Report preview + print/PDF, A4 | Report view is an on-screen A4 sheet; `print.css` sets `@page A4`, hides app chrome | E2E: "print: produces an A4 PDF", "print: app chrome hidden, dossier visible"; `*-report-print.pdf` |
| 5 | Editable findings, live recompute | Edit title, detail, category, severity, impact, effort, provenance, source, evidence; add, delete, move up/down; score bar and ranking update as you type | E2E edit-findings checks incl. reorder; "persistence: edits survive reload" |
| 6 | Real-client mode, no fabricated data, Measured vs Assessed | No request is ever made to the audited site. A score is Measured only if the auditor typed a number and a source; everything else is Assessed. Report states it was entered by hand | Unit: 3 measured/assessed tests, "honesty: source files make no scanning claims". E2E: "no scan/crawl/fetch wording" on every screen; 0 external requests |
| 7 | Shareable verdict card | Verdict, score, top 3 fixes, CTA; copy-text button and PNG download | E2E verdict PNG checks; `verdict-card-export-*.png` |
| 8 | CTA to work@anuragtyagi.tech | Header-level actions, overview, report, verdict card, footer, sticky mobile bar, error state; mailto prefilled with the verdict | Unit: "verdict: mailto is prefilled with the verdict". E2E: CTA mailto checks |
| 9 | Exactly 6 fictional demos, labelled everywhere | Six demos on reserved `.example` domains; "Fictional demo" stamp on list, overview, report, verdict card, PNG, print | Unit: "demos: exactly six". E2E: "home: exactly 6 demo cards", "demo: label and dotted treatment survive print", PNG stamp check |
| 10 | localStorage, `auditloop_*` only, restore, safe clear | Keys used: `auditloop_version`, `auditloop_audits`, `auditloop_draft` (plus `auditloop_corrupt_backup` if stored data cannot be read). Clear asks for confirmation and removes only these keys | Unit: 2 localStorage tests. E2E: "persistence: only auditloop_* keys written", four "clear:" checks |
| 11 | Cmd+K / Ctrl+K palette | Native `<dialog>`; type to filter, arrows, Enter, Esc; navigate, new audit, demos, report, print, verdict card, receipts | E2E: "palette: focus is trapped", "palette: Esc closes and restores focus", "palette: Print opens the report and calls print" |
| 12 | Mobile-first, AA, focus, reduced motion, 44px targets, no overflow at 320 | See test table | E2E: "no horizontal overflow" on every screen at 320/390/1920; "touch targets >= 44px"; AA contrast samples per screen; keyboard-only wizard completion |
| 13 | Reveal fail-safe | Content is hidden only after JS marks it; observer uses threshold 0; a 1.6 s timer reveals anything still hidden; no observer or reduced motion means everything is visible at once | E2E: "reveal: IntersectionObserver uses threshold 0", "reveal fail-safe: without IntersectionObserver nothing is hidden", "...becomes visible without scrolling" |
| 14 | Static, strict self-only CSP, zero external dependencies | CSP: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`. No inline script or style, no eval, no CDN, no tracker | E2E: 0 CSP violations, 0 console errors, 0 external requests at every width |

## 5. Gemini Design Lead spec, point by point

| # | Spec point | Status | Evidence |
|---|---|---|---|
| — | Paper & Ink palette | Done: `#F7F6F2`, `#111315`, `#1D4ED8` as tokens | `app.css` `:root`; screenshots |
| — | Inter + IBM Plex Mono, no CDN | Done, self-hosted (section 2) | 0 external requests |
| 1 | Verdict-first hero | The verdict sentence comes before every score in DOM order on overview, report and verdict card | E2E verdict-before-numbers DOM-order checks |
| 2 | Receipts drawer | Every score and finding has a Receipt button showing evidence, source and method. Right slide-over from 720px up, bottom sheet below. `<dialog aria-modal="true">` | E2E: "receipts drawer: Tab and Shift+Tab stay trapped inside", "Esc closes it", bottom-sheet/slide-over position checks, focus restore; `*-receipts-drawer.png` |
| 3 | Provenance system | Teal solid / indigo dashed / ochre dotted, each with a text label, in UI, report, print and card | E2E: three "provenance:" checks, "print: provenance labels and line styles survive", "demo: label and dotted treatment survive print" |
| 4 | Verdict card PNG 1200 × 630 + text | Drawn with Canvas 2D only; demo stamp drawn in ochre dotted for demos; text version copyable | E2E: "verdict PNG (client/demo): real PNG, exactly 1200 x 630", "visible demo stamp drawn in ochre", "no demo stamp on a client audit" |
| 5 | Tiered fix list, no fake % lift | Four tiers, revenue-ranked inside each; only impact/effort ratings and currency figures tagged Estimate | Unit: "honesty: no fake percentage-lift strings". E2E: "no fake % lift strings" on every screen |
| 6 | Restrained motion | Transform/opacity only; reduced motion disables it | E2E: three "reduced motion:" checks |
| 7 | Mobile | Sticky CTA bar, 44px targets, no overflow at 320, AA verified | E2E: three "mobile: sticky CTA" checks, overflow and touch-target checks |
| 8 | Print dossier | Verdict, scores, tiered fixes, then a receipts appendix on a new page with every receipt in full | E2E: "report: appendix prints every receipt in full", "print: receipts appendix starts on a new page"; `print-a4-dossier-demo.png` |
| 9 | CTA mailto prefilled | Subject and body carry the business name and verdict | Unit mailto test |
| 10 | Honesty | No scan/crawl/fetch wording; real-client stays labelled; six demos labelled | Unit honesty tests; E2E wording checks |

## 6. Team / bots

No named bots were invoked. Developer v4, Animation v3, the principal designer and QA were **not run as separate bots or child sessions** in this session; a single Devin session adopted the four roles in sequence:

| Role | Run as | What it did |
|---|---|---|
| Developer v4 | adopted by this session | Architecture, core logic, UI, persistence, CSP |
| Animation v3 | adopted by this session | Dial tick animation, reveal with fail-safe, drawer/palette transitions, reduced-motion path |
| Principal designer | adopted by this session | Identity, tokens, type, layout; applied the Paper & Ink spec |
| QA | adopted by this session | Unit suite, CDP browser harness, E2E suite, screenshots |

**Designer sign-off:** given from screenshots. Reviewed after the final run: `1920-overview-full.png`, `320-home.png`, `verdict-card-export-demo-fernbrook.png`, `print-a4-dossier-demo.png`; earlier in the build, before the last CSS adjustments: overview, receipts drawer, audit flow, report and verdict card at 1920/390/320. The cosmetic PNG note from v2 is fixed in v2.1 (section B).

**QA sign-off:** given from the test evidence in section 7.

Because all four roles were one session, these sign-offs are self-review, not independent review.

## 7. Screenshots (`screenshots/`)

All files were regenerated in the final run.

For each of 1920, 390, 320:

- `{w}-home.png`, `{w}-home-full.png`
- `{w}-audit-flow.png`
- `{w}-overview.png`, `{w}-overview-full.png`
- `{w}-receipts-drawer.png`
- `{w}-crosslink-highlight.png` (fix highlighted after "Show this fix in the list", long-string audit)
- `{w}-report.png`, `{w}-report-full.png`
- `{w}-report-print.pdf` (A4 PDF from the print stylesheet)
- `{w}-long-strings-report-print.pdf` (same, for the long-string audit)
- `{w}-verdict-card.png`
- `{w}-command-palette.png`

Exported verdict PNGs (the actual downloaded bytes):

- `verdict-card-export-demo-fernbrook-1200x630.png`, `verdict-card-export-demo-fernbrook-2400x1260.png`, `verdict-card-export-demo-tallyhand-1200x630.png`
- `verdict-card-export-long-strings-{1920,390,320}w-1200x630.png` and `…-2400x1260.png`

Print:

- `print-a4-dossier-demo.png` — the full report under print media at A4 width

## 8. Run locally

```
unzip auditloop-v2.1.zip && cd auditloop-v2.1
node tests/serve.mjs        # prints the local address
```

Any static server works (`python3 -m http.server`). It must be served over http, not opened as `file://`, because browsers block ES modules on `file://`.

## 9. Known limitations

- Tested only in headless Chrome 156 on Linux. Firefox, Safari and real phones were not tested. `dvh`, `navigator.share` and `@page` margin boxes behave differently across browsers; each has a fallback (88vh, copy text, no footer).
- The native share sheet was tested with a stand-in `navigator.share` (success, cancel, missing), not a real OS share sheet.
- The print page-number footer is asserted as a CSS rule only; its rendering in the PDF was not inspected.
- Body scroll lock was tested with mouse-wheel events; touch-drag scrolling on a real phone was not.
- The tests still contain short fixed pauses after key presses (section A, P0-1).
- No screen-reader testing was done; accessibility evidence is automated only.
- Contrast is sampled per screen, not exhaustively.
- Sign-offs are self-review by one session (section 6).
- Revenue figures are a simple model on the auditor's own inputs, labelled Estimate. They are for ordering, not forecasting.
- "Measured" means the auditor says a named source produced the number. The app cannot verify it.
- Data lives in one browser's localStorage: no sync, export or import.
- The CSP is delivered by `<meta>` tag. `frame-ancestors` and other header-only directives need the host to send a real header.
- Fonts are the Latin subset only.
- The header badge still reads "v2".
- The original brief said "no web fonts"; the later spec's self-hosted Inter / IBM Plex Mono was followed instead (section 2).
