# Package Pulse

[Open Package Pulse](https://coolcode.ca/packagepulse/) to inspect a public npm package’s release history, publisher tags, current maintainers, direct dependencies and dated jsDelivr CDN requests. Compare any two package names, including scoped names such as `@sveltejs/kit`. No registration, API key, package installation or backend is required.

<!-- coolcode:guide -->
Pick a year to see what shipped, compare two versions of one package or graph daily jsDelivr requests. The saved examples work immediately. Look up any other public npm package to use the same charts. One person can make many CDN requests. A watchlist stays temporary until you save it in your browser.
<!-- /coolcode:guide -->

## Start with a question

- [Who published more versions in 2016?](https://coolcode.ca/packagepulse/#year=2016) Select a year to inspect the dated versions behind each bar. Open the first and last releases together or browse the list. Missing years inside a package’s history have zero retained records. Dashes lie outside the dated history. An incomplete capture year can change.
- [What changed between Vue 2.0.0 and 3.0.0?](https://coolcode.ca/packagepulse/#package=vue&from=2.0.0&to=3.0.0) Pick any two versions of one package. Each added, removed or changed declaration counts once in its own category. Runtime counts refer to the dependencies field alone. Reported unpacked size excludes separately installed dependencies. Missing sizes remain unknown.
- [When did CDN requests peak?](https://coolcode.ca/packagepulse/#metric=cdn) Each day uses the provider’s reported count across versions. A dash means there was no figure. Use the peak buttons to jump to the first maximum.
- [Read the saved annual histories](https://coolcode.ca/packagepulse/release-history/) without JavaScript. The build generates this page and the project sitemap offline. Its bars scale to each individual package. The interactive comparison uses one shared scale.

The annual chart includes all dated versions by default. Its prerelease filter looks for a hyphen before any build metadata. Major shortcuts compare successive dated x.0.0 records present in this capture. Date ties follow the registry record’s normalized version ordering. Links in the chart and comparison reopen saved packages as their captures refresh. Live names stay out of these links. Changing the saved examples can make an older selection unavailable.

## Use the tool

The page begins with real, dated captures for the configured defaults. These let you explore immediately without upstream availability. They are explicitly labeled retained captures. Choose **Look up live** to fetch current metadata; a failed live request is shown as a failure, never replaced silently with an older result.

- Compare current `latest` tags, the number of retained version records, days since the latest-tag version was published and monthly stable/prerelease activity.
- Filter the complete release ledger by version text and release channel; **Show more releases** paginates the visible records without discarding older versions.
- Expand a version for its runtime, peer and optional dependencies, engines, license and unpacked size when supplied.
- Compare the latest-tag versions’ declared runtime dependencies. This is not a resolved dependency graph or bundle-size calculation.
- Save a timestamped JSON receipt, or export all loaded release records as CSV. CSV cells are protected against spreadsheet formula interpretation.

A package with few releases is not necessarily abandoned. The public npm record does not establish ownership history, support commitments, security or suitability. Use [Dependency X-Ray](https://coolcode.ca/dependencyxray/) for advisory investigation.

## Expand or customize

Edit **[`web/config.json`](web/config.json)**. No application logic or count constants need changing. Any valid public package remains searchable, whether or not it appears in this file.

```json
{
  "defaultPackages": ["express", "@sveltejs/kit"],
  "examplePackages": ["express", "@sveltejs/kit", "vue", "preact", "vite", "typescript", "fastify", "astro"],
  "livePairs": [["react", "vue"], ["express", "fastify"]],
  "statsPeriod": "month",
  "requestTimeoutMs": 30000,
  "maxResponseBytes": 40000000,
  "releasePageSize": 30,
  "timelineMonths": 18
}
```

- `defaultPackages`: one or two packages for the comparison desk. Two is the number of comparison columns, not an allowed-package list.
- `examplePackages`: any number of shortcut buttons. Buttons fill the first field; they do not automatically send requests.
- `livePairs`: optional one-click live comparisons. Clicking a pair sends its two public names to the same providers as the live form. These shortcuts do not change retained captures or RSS.
- `statsPeriod`: a jsDelivr period such as `month`, `week` or an available historical month. The returned coverage dates are shown. See the [period API](https://data.jsdelivr.com/v1/stats/periods) for availability.
- `releasePageSize`: displayed rows per pagination step, not a collection cap.
- `timelineMonths`: calendar months to chart. Other release records remain searchable and exportable.
- `requestTimeoutMs` and `maxResponseBytes`: explicit resource guards, not package eligibility rules. Increase them for an unusually large public record if needed.

**Publishing config edits:** commit to `main`. The workflow refreshes retained defaults, checks the app, and publishes GitHub Pages. Alternatively choose **Actions → Package Pulse · Check and publish → Run workflow**, with **Refresh retained default packages** enabled. The normal command-line build remains offline.

A new default can also be looked up immediately through the live form before refreshing its retained capture. To refresh locally:

```sh
node scripts/refresh.mjs
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
```

The refresh script reads the same config as the browser. It validates all npm records before atomically replacing `web/data/defaults.json`. A failed npm collection retains the previous file and fails publication. Optional missing jsDelivr statistics are preserved as unavailable, not fabricated as zero. Defaults refresh weekly on Tuesday at 08:17 UTC as well as successful main-branch updates; public-repository schedules can be disabled after inactivity. No historical database is claimed: download receipts to preserve your own comparisons.

## Sources, dates and limits

- [npm public package metadata](https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md): full metadata from `https://registry.npmjs.org/{package}`. Maintainers are the current public names; emails are excluded. Published timestamps come from `time[version]`; missing dates remain unknown. The publisher’s `latest` dist-tag may point to an older release. Unpublished versions can disappear from the provider record.
- [jsDelivr public API](https://github.com/jsdelivr/data.jsdelivr.com): `GET /v1/stats/packages/npm/{package}?period=month`. This is CDN request volume across the package, not npm installations or unique people. Available data are delayed; the API’s actual from/through dates are displayed. No usage report does not establish zero activity. The documented API is free; sustained 100+ requests per minute requires contacting jsDelivr. Package Pulse performs only explicit individual lookups and a tiny default refresh.

Both services support cross-origin browser requests. API availability and upstream data may change. No guarantee of complete historic versions or accurate publisher metadata is made. Source URLs and retrieval timestamps are included in each receipt. Repository/homepage links are restricted to HTTP(S); provider text is rendered as text, never HTML. Dependencies are metadata only: no tarballs, install scripts or package code run.

## Privacy

The initial view reads files from CoolCode only. **Look up live**, the live pair buttons and watchlist checks send public package names, your IP address and ordinary request metadata to npm and jsDelivr. Do not enter private package names if you do not want those names sent. There is no account, API secret or background polling. Results live in tab memory unless you download them. Installed-version watchlists are stored in this browser only after an explicit Save; Forget removes the saved copy. CoolCode’s shared counter records aggregate opens separately; package inputs are not sent to that counter.

## Optional Cloudflare Worker

[Follow the Workers setup guide](docs/cloudflare-workers.md) to deploy a second copy, for example at `packages.hackme.ca`, with a same-origin API and shared 15-minute cache. No key or database is needed. The existing GitHub Pages deployment remains a direct browser app.

The Worker only retrieves npm package metadata and jsDelivr statistics; it cannot proxy arbitrary URLs or run package code. Cached results preserve their provider retrieval timestamps and are labeled **Provider lookup · shared cache**. For this deployment, names are sent to Cloudflare, which contacts the providers on cache misses. Cloudflare diagnostics may retain public package request URLs. The guide explains cache/resource settings, exact dashboard fields, domain setup, tests and troubleshooting.

## Development

Source is in `web/`, pure transformations in `web/model.mjs` and `web/history.mjs`, the collector in `scripts/refresh.mjs`. The standard-library Python builder copies static assets and injects reviewed metadata and shared reporting links. `dist/` is generated and ignored.

Run the three check commands above. GitHub Actions additionally runs `tests/browser_smoke.py` in Chromium with deterministic mocked live APIs, exercises a package outside the configured defaults, exports CSV, checks text rendering and verifies a 390px viewport. Browser tests are test-only dependencies. The browser app has no framework or runtime dependency installation. The optional Worker uses pinned Wrangler build tooling; `npm run build` creates its separate ignored `dist-worker/` output.

<!-- schedule-reliability -->
## Schedule reliability

Public GitHub repositories can have scheduled workflows disabled after 60 days of inactivity. A separate weekly [schedule guard](.github/workflows/schedule-guard.yml) calls GitHub's enable-workflow API for an explicit list of refresh workflows and itself. It can restore workflows disabled for inactivity, preserves manually disabled workflows, and runs independently of collection failures.

This is an interim mitigation, not a scheduling guarantee: GitHub does not document active-workflow renewal as a permanent exemption, and scheduled runs can be delayed or dropped. The independent CoolCode watchdog supplements GitHub schedules and exposes collector failures separately from watchdog-service health. The guard does not collect data, create dummy commits, or change source/check timestamps; successful collection and published data freshness still need monitoring.
<!-- /schedule-reliability -->

## Installed versions and RSS
Add any public npm package and its exact installed version to the watchlist, then Check for a deliberate lookup. Save on this browser persists package names and installed versions under `coolcode:packagepulse:watchlist`; observations are temporary. Export/import JSON moves a private list manually. Forget removes the saved copy. A publisher’s latest tag can be behind another published version. Exact SemVer comparisons include prerelease precedence; ranges, tags and non-SemVer strings are left for review.

`feed.xml` is generated offline from the retained default captures and contains the newest 200 dated publication records across `web/config.json.defaultPackages`, with stable GUIDs and original publication dates. It includes prereleases. Its weekly schedule is unchanged. It does not subscribe to a visitor’s watchlist; add desired public packages to the repository defaults to change public feed coverage. No Worker or credentials change is required for Pages.
