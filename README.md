# AuditLoop v3

A website-audit tool that produces a client-ready report: a plain-English verdict first, then scores, a tiered and revenue-ranked fix list, a receipt (evidence, source, method) for every score and finding, an A4 print dossier and a shareable 1200×630 verdict card.

Live: https://anuragtyagi-si.github.io/auditloop-app/

New in v3: it can measure a real page. Enter a URL and the browser asks the Google PageSpeed Insights API for a Lighthouse run; the returned scores, lab metrics and failing audits become a Measured audit. It can also look up the domain's SPF, DMARC and MX records through Google Public DNS. Sixteen guided checks add the part no tool can measure, labelled Assessed. The result is two separate scores, an Automated track and a Guided track, which are never combined into one number.

It is a static site: plain HTML, CSS and JavaScript, no build step, no backend, no API key in the code, no frameworks, no CDNs, no trackers. Fonts (Inter, IBM Plex Mono) are self-hosted under `assets/fonts/` with their OFL 1.1 licences.

## What v3 does

- **Measure a live page.** `GET https://www.googleapis.com/pagespeedonline/v5/runPagespeed` with `url`, `strategy` (mobile by default, or desktop) and the four categories performance, accessibility, seo and best-practices. The request is always tried without a key first.
- **Shows what came back, and only that.** Four category scores, the lab metrics Lighthouse returned (LCP, CLS, TBT, FCP, Speed Index; INP only if the response contains it), and up to 10 failing audits as editable findings. A category Google did not return stays "Not measured"; nothing is filled in.
- **Transparent defaults.** Each generated finding's impact comes from Lighthouse's own numbers (estimated milliseconds saved for performance audits, the audit's weight in its category otherwise). Effort is AuditLoop's own lookup per audit type, because Lighthouse does not rate effort. The rule used is printed on the finding's receipt. Both are editable.
- **Two tracks, never blended.** Automated (PageSpeed/Lighthouse, with DNS in its coverage) and Guided (assessed) are shown side by side, each with its own score, band, coverage (e.g. 4/5, 12/16), confidence with the reason stated, and receipt. There is no overall number.
- **DNS checks (Measured).** SPF, DMARC and MX via `https://dns.google/resolve`, source "Google Public DNS (dns.google)", with time and raw records on the receipt. A missing record is a finding only if the lookup succeeded; a failed lookup says "could not check" and creates no finding. DNS results do not change the Automated score.
- **16 guided checks (Assessed).** Pass / partial / fail / not applicable, each with a note. Failed and partial checks become editable findings. The Guided score is the weighted share of answered checks.
- **Findings register.** Owner, status (open, in progress, done, won't fix), impact, effort, category, provenance and source; add, edit, delete, reorder; filter by status, tier and provenance.
- **Share link.** The audit is compressed into the URL hash (`#/s/...`) and opens as a labelled read-only view. Your API key, private notes, traffic and revenue figures and the previous run are removed first. If the link would exceed 8,000 characters the app says so and offers a JSON export. Client JSON exports also include sanitised finalised revisions and rechecks; share links show the current audit only.
- **Re-run and compare.** The last result per address and device is cached in this browser with its age. Re-running shows the change from the previous stored run. A comparison is only shown between two real stored runs of the same address and device.
- **Your own Google API key (optional).** Google's keyless quota is shared by everyone and is often used up. You can save a free key of your own: Google Cloud Console → enable "PageSpeed Insights API" for a project → Credentials → Create API key. The key is used for one second attempt, and only after Google refuses the keyless request with HTTP 429. Do not share it.
- **Import instead of fetch.** Drop or choose a PageSpeed Insights or Lighthouse JSON report file. It is parsed in the browser, not uploaded, and labelled Measured with the file name as its source; the run time and address are read from inside the file. A file that is not a Lighthouse report, or that lacks a run time or an address, is rejected with the reason. Categories missing from the file stay missing.
- **A refused measurement is a designed screen, not an error dump.** On HTTP 429 the app explains the shared quota and offers, in order: try again later, add your own key, import a JSON report, or continue with the guided assessed audit. None of them produces a score that was not measured.
- **Everything from v2.1:** guided assessed audit, editable findings, receipts drawer, tiered fixes, report and A4 print, verdict card PNG (1200×630 and 2×), Cmd/Ctrl+K palette, six fictional demos, prefilled mailto CTAs.

## Privacy and the Content Security Policy

- The URL you enter is sent to Google PageSpeed Insights, which loads that page and returns the result to your browser. The app says so next to the button, before anything is sent.
- The audited domain is sent to Google Public DNS only when you press the DNS check button.
- Those are the only requests that leave the browser. No account, cookie, referrer or tracking is sent by the app.
- If you save your own API key, it is kept in this browser's localStorage as `auditloop_psi_key` and sent only to Google PageSpeed Insights as the `key` parameter. It is never written into an audit, the result cache, a report, a print, a verdict card, a copied summary, an email, a share link or a JSON export, and it is not in this repository. The field is masked, with Show/Hide and a Clear key button. "Clear data" removes it too. Anyone with access to the browser profile can read it, so clear it on a shared computer.
- The CSP in `index.html` changed in one place from v2.1: `connect-src 'self' https://www.googleapis.com https://dns.google`. Scripts, styles, fonts, images, forms, objects and base URI remain self-only.
- Audits, checklist answers and cached measurements live in this browser's localStorage under keys starting `auditloop_` (the cache is `auditloop_psi_cache`, newest 20 results). "Clear data" removes them.

## Honesty notes

- **Measured** (teal, solid) on a PageSpeed result means: returned by Google PageSpeed Insights for the stated address, device and time. The receipt shows source, time, device, requested URL, final URL after redirects, Lighthouse version, metric values and a link to open the same test on pagespeed.web.dev.
- It is **lab data**: one simulated page load. It is not field data from real visitors, and scores move a few points between runs.
- **Assessed** (indigo, dashed) means the auditor's judgement: the guided checks and any finding the auditor wrote.
- If you change the title, description or evidence of a measured finding, it becomes Assessed, because the words are no longer Lighthouse's. Changing only impact, effort, severity or category keeps it Measured.
- In the guided flow an auditor can still type a figure and name its source. That is also labelled Measured, and the app cannot verify it.
- **If a measurement fails, the app says it failed and why, and records no score.** Handled: invalid address, network or CORS failure, HTTP errors, HTTP 429 quota (keyless and with a key), a key Google rejects, 60-second timeout, cancel, page unreachable by Google, unreadable response, response with no scores, a file that is not a Lighthouse report. Each failure offers the guided assessed audit instead.
- **Quota caveat.** Requests without an API key share one Google quota across everyone. When this version was built, every keyless request from the build machine was refused with HTTP 429 ("Quota exceeded ... Queries per day"). Expect the keyless measurement to be refused at times, possibly often. Your own key or an imported JSON file does not depend on that shared quota. The own-key path was tested only against a mocked Google response, because no real key was available during the build.
- The 6 built-in demos are invented businesses on reserved `.example` domains, labelled **Fictional demo** (ochre, dotted) everywhere. They carry no measurement.
- Currency figures are labelled **Estimate**: a simple model on the auditor's inputs, used to order fixes. Not forecasts. There are no percentage-lift claims.

## Run locally

Serve the folder over http (ES modules do not load from `file://`):

```
python3 -m http.server 4173
```

Then open http://127.0.0.1:4173/. All paths are relative, so it also works from a subfolder.

To get a report file to import: Chrome DevTools → Lighthouse → Analyze page load → menu → Save as JSON.

## Contact

Want the fixes done? Email [work@anuragtyagi.tech](mailto:work@anuragtyagi.tech). The buttons in the app open your own email app with a prefilled note; nothing is sent until you press send.

## What is in this repository

- `index.html`, `assets/` (css, js, fonts with licences, logo mark): the whole app.
- `BUILD_REPORT.md`: competitor study, what v3 changed, test results, deployment and caveats.
- Not included, to keep the repository small: the test suites (`tests/`) and screenshots (`screenshots/`) that `BUILD_REPORT.md` refers to.
