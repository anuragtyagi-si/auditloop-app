# AuditLoop v2.1 — Build Report

Built 2026-12-20. This report was written before deployment, when the deliverable was `auditloop-v2.1.zip`. The app was later published, with the owner's approval, as a preview at https://anuragtyagi-si.github.io/auditloop-app/. Two things differ in this repository: the header badge now reads "v2.1", and `tests/` and `screenshots/` (which this report cites as evidence) are not included.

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
- The original brief said "no web fonts"; the later spec's self-hosted Inter / IBM Plex Mono was followed instead (section 2).
