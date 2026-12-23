"""Deterministic UI checks; real API transport is checked separately during development."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import shutil
import tempfile
import threading
from urllib.parse import unquote, urlparse, parse_qs
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    config = json.loads((ROOT / "web/config.json").read_text())
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / "packagepulse")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=temporary))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
                page = browser.new_page(viewport={"width": 1280, "height": 1000})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                def npm(route):
                    name = parse_qs(urlparse(route.request.url).query)["name"][0] if "/api/package?" in route.request.url else unquote(route.request.url.split("registry.npmjs.org/")[1])
                    data = {"name": name, "description": '<img src=x onerror="alert(1)"> plain metadata',
                            "maintainers": [{"name": "publisher"}], "dist-tags": {"latest": "1.0.0"},
                            "time": {"created": "2020-01-01T00:00:00Z", "1.0.0": "2026-11-01T00:00:00Z", "2.0.0-beta.1": "2026-11-10T00:00:00Z"},
                            "versions": {"1.0.0": {"dependencies": {"dep-one": "^1"}, "license": "MIT"}, "2.0.0-beta.1": {"dependencies": {}}}}
                    route.fulfill(status=200, json=data, headers={"Access-Control-Allow-Origin": "*", "X-PackagePulse-Captured-At": "2026-11-22T12:00:00Z"})
                page.route("https://registry.npmjs.org/**", npm)
                page.route("https://data.jsdelivr.com/**", lambda route: route.fulfill(status=200, json={"hits": {"total": 0, "dates": {"2026-11-01": 0}}}, headers={"Access-Control-Allow-Origin": "*"}))
                page.goto(f"http://127.0.0.1:{server.server_port}/packagepulse/")
                page.locator(".package-card").first.wait_for()
                assert page.locator(".package-card").count() == len(config["defaultPackages"])
                assert "retained" in page.locator("#status").inner_text().lower()
                page.locator('#plot button').first.click()
                assert 'year=' in page.url
                page.locator('#metric').select_option('pre')
                assert 'metric=pre' in page.url
                page.locator('#metric').select_option('all')
                page.locator('#key button').first.click()
                page.locator('#drill details').first.locator('summary').click()
                page.locator('#drill details a').first.wait_for()
                page.locator('#after').select_option(index=0)
                assert 'package=' in page.url
                if page.locator('#after-older').is_enabled():
                    current=page.locator('#after').input_value()
                    page.locator('#after-older').click()
                    assert page.locator('#after').input_value()!=current
                    page.locator('#after-newer').click()
                    assert page.locator('#after').input_value()==current
                    if page.locator('#reverse').is_enabled():
                        page.locator('#reverse').click()
                        assert page.locator('#before').input_value()==current
                        page.locator('#reverse').click()
                saved_pair = page.url
                page.reload()
                page.wait_for_function("document.querySelector('#delta table')")
                assert page.url == saved_pair
                page.set_viewport_size({"width":320,"height":800})
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.set_viewport_size({"width":1280,"height":1000})
                if config.get('livePairs'):
                    page.locator('#live-pairs button').first.click()
                    page.wait_for_function("document.querySelector('#status').textContent.includes('Live lookup')")
                    assert page.locator('#package-a').input_value()==config['livePairs'][0][0]
                page.screenshot(path=str(screenshots / "desktop.png"), full_page=True)
                page.locator("#package-a").fill("brand-new-package")
                page.locator("#package-b").fill("@example/not-in-config")
                page.locator("#lookup").click()
                page.locator('.package-card[data-package="brand-new-package"]').wait_for()
                assert page.locator('.package-card[data-package="@example/not-in-config"]').count() == 1
                assert "brand-new-package" not in page.url
                page.locator('#metric').select_option('cdn')
                assert 'brand-new-package · 0' in page.locator('#reading').inner_text()
                page.locator('#metric').select_option('all')
                page.locator('#drill > div > button').first.click()
                assert 'Removed 1' in page.locator('#delta').inner_text()
                assert 'Not supplied' in page.locator('#delta').inner_text()
                assert "brand-new-package" not in page.url
                assert page.locator("img").count() == 0
                assert "2 of 2" in page.locator("#status").inner_text()
                assert page.locator("#dependency-table").inner_text().count("dep-one") == 1
                page.get_by_label("Release channel for brand-new-package", exact=True).select_option("prerelease")
                assert page.locator('.package-card[data-package="brand-new-package"] .release-list details').count() == 1
                page.locator('.package-card[data-package="brand-new-package"] .release-list summary').click()
                assert "None declared" in page.locator('.package-card[data-package="brand-new-package"] .release-list').inner_text()
                with page.expect_download() as info:
                    page.locator("#export-csv").click()
                assert info.value.suggested_filename.endswith(".csv")
                page.locator("#watch-name").fill("brand-new-package")
                page.locator("#watch-installed").fill("0.9.0")
                page.locator("#watch-form button").click()
                assert "Newer latest tag available" in page.locator("#watch-rows").inner_text()
                page.locator("#watch-save").click()
                page.reload()
                page.locator(".package-card").first.wait_for()
                assert "brand-new-package" in page.locator("#watch-rows").inner_text()
                assert "Not checked" in page.locator("#watch-rows").inner_text()
                page.locator("#watch-rows button").first.click()
                page.wait_for_function("document.querySelector('#watch-rows').textContent.includes('Newer latest tag available')")
                with page.expect_download() as watch_download:page.locator("#watch-export").click()
                assert watch_download.value.suggested_filename.endswith(".json")
                assert page.request.get(f"http://127.0.0.1:{server.server_port}/packagepulse/feed.xml").ok
                # The optional Worker changes transport, not lookup coverage.
                page.route("**/packagepulse/config.json", lambda route: route.fulfill(status=200, json={**config, "apiBase": "/api"}))
                page.route("**/api/package?*", npm)
                page.route("**/api/stats?*", lambda route: route.fulfill(status=200, json={"hits": {"total": 4, "dates": {"2026-11-01": 3}}}, headers={"X-PackagePulse-Captured-At": "2026-11-22T12:00:00Z"}))
                page.reload()
                page.locator(".package-card").first.wait_for()
                page.locator("#package-a").fill("@example/worker-package")
                page.locator("#package-b").fill("")
                page.locator("#lookup").click()
                card = page.locator('.package-card[data-package="@example/worker-package"]')
                card.wait_for()
                assert "shared cache" in card.inner_text().lower(), card.inner_text()
                assert "2026-11-22 12:00:00 UTC" in card.inner_text()
                assert "jsDelivr reports 4 for the period, 1 more than the daily sum" in card.inner_text()
                assert "Cloudflare Worker" in page.locator("#transport-note").text_content()
                page.set_viewport_size({"width": 390, "height": 844})
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                page.locator('a[href="./registries/"]').click()
                page.locator('#name-0').wait_for()
                page.route('https://hex.pm/api/packages**', lambda route:
                    route.fulfill(status=200, headers={'Access-Control-Allow-Origin':'*'},
                        json=[{'name':'extra_package'}] if '?' in route.request.url else
                        {'name':'extra_package','releases':[{'version':v,'inserted_at':'2023-10-05T13:00:00Z'}
                            for v in ['0.1.0','0.1.1','0.1.2-rc']]}))
                for width in [320,1280]:
                    page.set_viewport_size({"width":width,"height":890})
                    page.select_option('#registry-0','hex')
                    page.fill('#name-0','extra')
                    page.locator('.slot>button').first.click()
                    page.locator('.suggestions button').first.click()
                    page.fill('#name-1','')
                    page.click('#submit')
                    page.wait_for_function("document.querySelector('#notice').textContent.includes('Live results')")
                    assert '3 releases' in page.inner_text('#summary')
                    page.select_option('#metric','days')
                    assert '1 release day' in page.inner_text('#summary')
                    page.locator('#months button').nth(9).click()
                    assert 'Oct 2023' in page.inner_text('#lists')
                    page.select_option('#metric','releases')
                    page.select_option('#channel','main')
                    assert '2 releases' in page.inner_text('#summary')
                    page.select_option('#channel','all')
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                    with page.expect_download() as export:page.click('#export')
                    assert 'extra_package' in export.value.path().read_text()
                    if page.locator('#restore').is_enabled():page.click('#restore')
                assert not errors, errors
                browser.close()
            print("Browser checks passed: dynamic/scoped lookup, comparison, safe text, filters, export and mobile layout")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
