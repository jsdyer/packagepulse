"""Generate a readable, linked release history from the same retained snapshots."""
from collections import Counter
from html import escape
import json
import re
from urllib.parse import quote, urlencode


def history(stage, slug, counter, report):
    names = json.loads((stage / 'config.json').read_text())['defaultPackages']
    records = json.loads((stage / 'data/defaults.json').read_text())['packages']
    packages = [r['pkg'] for r in records if r['pkg']['name'] in names]
    base = f'https://coolcode.ca/{slug}/'
    title = 'npm release history by year'
    sections = []
    for pkg in packages:
        name = pkg['name']
        dated = sorted((v for v in pkg['versions'] if v['publishedAt']), key=lambda v: v['publishedAt'])
        captured = pkg['capturedAt'][:10]
        counts = Counter(v['publishedAt'][:4] for v in dated)
        major = [v['version'] for v in dated if re.fullmatch(r'v?\d+\.0\.0', v['version'])]
        npm = 'https://www.npmjs.com/package/' + quote(name, safe='@/')
        sections.append(f'<section><h2>{escape(name)}</h2><p>{len(dated):,} dated versions in the '
                        f'<a href="{npm}">npm record</a> saved {captured}. '
                        f'{len(pkg["versions"])-len(dated):,} undated versions excluded.</p>')
        if counts:
            peak = max(counts, key=counts.get)
            sections.append(f'<p>The highest count first appeared in <a href="../#year={peak}">'
                            f'{peak}, with {counts[peak]:,} publications</a>.</p>')
            sections.append('<details open><summary>Open a year in the comparison chart</summary>'
                            '<ul class="year-list">')
            for year in range(int(min(counts)), int(captured[:4])+1):
                n = counts[str(year)]
                sections.append(f'<li><a href="../#year={year}">{year}</a>'
                                f'<span aria-hidden="true" style="width:{100*n/counts[peak]:.4f}%"></span>'
                                f'<strong>{n:,}</strong></li>')
            sections.append('</ul></details>')
        if len(major)>1:
            sections.append('<h3>What changed at a major release?</h3><p>Compare two published versions '
                            'ending in .0.0. Inspect the declared dependencies, licence and reported unpacked size.</p><ul>')
            for a,b in zip(major,major[1:]):
                query = escape(urlencode(dict(package=name, **{'from':a,'to':b})))
                sections.append(f'<li><a href="../#{query}">{escape(name)} {a} to {b}</a></li>')
            sections.append('</ul>')
        sections.append('</section>')
    summary = 'Browse annual npm publication counts, find the busiest years and compare changes between major versions in saved package histories.'
    page = f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · Package Pulse · CoolCode</title><meta name="description" content="{summary}">
<link rel="canonical" href="{base}release-history/"><link rel="stylesheet" href="../style.css">
<link rel="alternate" type="application/rss+xml" title="Package Pulse releases" href="../feed.xml">{counter}</head>
<body><header><a class="brand" href="../">Package Pulse</a><a href="https://coolcode.ca/">CoolCode</a></header>
<main class="history-guide"><nav class="pp-tabs" aria-label="Package Pulse views"><a href="../">npm details</a><a href="../registries/">Compare registries</a><a href="./" aria-current="page">Saved histories</a></nav><p class="eyebrow">SAVED PACKAGE HISTORIES</p><h1>{title}</h1>
<p>How often do the teams behind these packages publish a version? Pick a year to put their counts on the same scale,
or compare two releases to see which dependencies changed.</p>
<p>Each bar counts dated versions still present in the public npm record, including prereleases. Dates use UTC.
Each package here has its own scale. The last year can be incomplete. Zero means no retained publication in that year.
The counts cannot establish how many people installed a package or whether it is maintained.</p>
<a href="../#workbench">Look up a different package</a>
{''.join(sections) or '<p>No saved packages match the current defaults.</p>'}
</main><footer><a href="../">Interactive charts and version comparisons</a><a href="../feed.xml">Release RSS</a>{report}</footer></body></html>'''
    folder = stage / 'release-history'
    folder.mkdir()
    (folder / 'index.html').write_text(page,encoding='utf-8')
    (stage / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        f'<url><loc>{base}</loc></url><url><loc>{base}release-history/</loc></url><url><loc>{base}registries/</loc></url></urlset>\n')
