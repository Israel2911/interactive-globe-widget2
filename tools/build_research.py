#!/usr/bin/env python3
"""Build REAL Engine research articles from content/research/*.md.

Each article becomes public/insights/research/<slug>/index.html (styled like the insights
dashboard, with Article + Breadcrumb JSON-LD), and the article cards are written into the
Research tab of public/insights/index.html between the RESEARCH markers.
Runs in CI before build_insight_pages.py, which copies the tab pages and writes the sitemap.
Markdown supported: ## headings, paragraphs, - and 1. lists, **bold**, [links](url), ![alt](src)."""
import glob, html, json, os, re

SITE = 'https://interactive-globe-widget.web.app'
ORG = 'https://rajaratnams.wixsite.com/global-educare-allia#org'
OUT = 'public/insights/research'
e = lambda s: html.escape(str(s), quote=True)


def inline(s):
    out, last = [], 0
    for m in re.finditer(r'\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)', s):
        out.append(e(s[last:m.start()]))
        if m.group(1):
            out.append(f'<strong>{inline(m.group(1))}</strong>')
        else:
            url = m.group(3)
            ext = ' target="_blank" rel="noopener"' if url.startswith('http') else ''
            out.append(f'<a href="{e(url)}"{ext}>{e(m.group(2))}</a>')
        last = m.end()
    out.append(e(s[last:]))
    return ''.join(out)


def to_html(md):
    out, lst = [], None
    for line in md.split('\n'):
        line = line.rstrip()
        b, o = re.match(r'^- (.*)$', line), re.match(r'^\d+\. (.*)$', line)
        if b or o:
            kind = 'ul' if b else 'ol'
            if lst != kind:
                if lst:
                    out.append(f'</{lst}>')
                out.append(f'<{kind}>')
                lst = kind
            out.append(f'<li>{inline((b or o).group(1))}</li>')
            continue
        if lst:
            out.append(f'</{lst}>')
            lst = None
        if not line:
            continue
        h = re.match(r'^## (.*)$', line)
        img = re.match(r'^!\[([^\]]*)\]\(([^)]+)\)$', line)
        if h:
            out.append(f'<h2 id="{re.sub(r"[^a-z0-9]+", "-", h.group(1).lower()).strip("-")}">{inline(h.group(1))}</h2>')
        elif img:
            out.append(f'<figure><img src="{e(img.group(2))}" alt="{e(img.group(1))}" loading="lazy"><figcaption>{e(img.group(1))}</figcaption></figure>')
        else:
            out.append(f'<p>{inline(line)}</p>')
    if lst:
        out.append(f'</{lst}>')
    return '\n'.join(out)


def parse(path):
    raw = open(path).read()
    m = re.match(r'^---\n(.*?)\n---\n', raw, re.S)
    meta = dict(l.split(': ', 1) for l in m.group(1).split('\n') if ': ' in l)
    meta['slug'] = os.path.splitext(os.path.basename(path))[0]
    meta['body'] = raw[m.end():]
    return meta


CSS = """
:root{--fg:#0f172a;--muted:#5b6578;--bg:#f5f7fb;--panel:#fff;--line:#e3e8f0;--accent:#2563eb;
--sans:Inter,system-ui,-apple-system,Segoe UI,Arial,sans-serif;--serif:"Source Serif 4",Georgia,serif}
html,body{margin:0;background:var(--bg);color:var(--fg);font-family:var(--sans)}
body{padding:24px clamp(12px,3vw,40px) 48px}
.wrap{max-width:780px;margin:0 auto}
.crumbs{font-size:13px;color:var(--muted);margin-bottom:18px}.crumbs a{color:var(--muted)}
.kicker{font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin:0 0 8px}
h1{font-family:var(--serif);font-weight:400;font-size:clamp(28px,4vw,38px);line-height:1.2;margin:0 0 12px}
.lede{font-size:18px;line-height:1.55;color:var(--muted);margin:0 0 20px}
.meta{font-size:13px;color:var(--muted);margin:0 0 24px}
.cover{width:100%;border-radius:12px;border:1px solid var(--line);display:block;margin:0 0 28px}
article{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:clamp(18px,4vw,36px)}
article h2{font-family:var(--serif);font-weight:400;font-size:24px;margin:32px 0 10px;line-height:1.25}
article h2:first-child{margin-top:0}
article p,article li{font-size:16px;line-height:1.65}
article ul,article ol{padding-left:1.3em}
article li{margin:4px 0}
article a{color:var(--accent)}
figure{margin:24px 0}figure img{width:100%;border-radius:10px;border:1px solid var(--line);display:block}
figcaption{font-size:13px;color:var(--muted);margin-top:6px}
.back{display:inline-block;margin-top:28px;font-weight:600;color:var(--accent);text-decoration:none}
.foot{font-size:13px;color:var(--muted);margin-top:24px;line-height:1.5}
"""


def page(a, others):
    url = f'{SITE}/insights/research/{a["slug"]}/'
    body = to_html(a['body'])
    # The first paragraph is the lede; drop it from the body.
    first = re.search(r'<p>(.*?)</p>', body, re.S)
    lede = first.group(1) if first else ''
    if first:
        body = body[:first.start()] + body[first.end():]
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "Article", "headline": a['title'], "description": a['description'], "datePublished": a['date'],
         "dateModified": a['date'], "image": SITE + a['cover'], "author": {"@id": ORG}, "publisher": {"@id": ORG},
         "mainEntityOfPage": url, "articleSection": "Research"},
        {"@type": "Organization", "@id": ORG, "name": "Global Educare Alliance", "url": "https://rajaratnams.wixsite.com/global-educare-allia"},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "REAL Engine Insights", "item": SITE + '/insights/'},
            {"@type": "ListItem", "position": 2, "name": "Research", "item": SITE + '/insights/research/'},
            {"@type": "ListItem", "position": 3, "name": a['title'], "item": url}]}]}
    more = ''.join(f'<li><a href="/insights/research/{o["slug"]}/">{e(o["title"])}</a></li>' for o in others if o['slug'] != a['slug'])
    more = f'<h2>More research</h2><ul>{more}</ul>' if more else ''
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(a['title'])} | Global Educare Alliance</title>
<meta name="description" content="{e(a['description'])}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article"><meta property="og:title" content="{e(a['title'])}">
<meta property="og:description" content="{e(a['description'])}"><meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}{e(a['cover'])}"><meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:wght@400;600&display=swap" rel="stylesheet">
<style>{CSS}</style>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False).replace('</', '<\\/')}</script>
</head>
<body><div class="wrap">
<nav class="crumbs"><a href="/insights/">REAL Engine Insights</a> › <a href="/insights/research/">Research</a></nav>
<p class="kicker">{e(a.get('topic', 'Research'))}</p>
<h1>{e(a['title'])}</h1>
<p class="lede">{lede}</p>
<p class="meta">Global Educare Alliance · {e(a['date'])}</p>
<img class="cover" src="{e(a['cover'])}" alt="">
<article>
{body}
{more}
</article>
<a class="back" href="/insights/research/">← All research articles</a>
<p class="foot">REAL Engine by Global Educare Alliance. Research and analysis for universities, partners and students.</p>
</div></body>
</html>
"""


def main():
    arts = sorted((parse(p) for p in glob.glob('content/research/*.md')), key=lambda a: int(a.get('order', 99)))
    for a in arts:
        os.makedirs(os.path.join(OUT, a['slug']), exist_ok=True)
        open(os.path.join(OUT, a['slug'], 'index.html'), 'w').write(page(a, arts))
    cards = '\n'.join(
        f'      <article class="gei-card gei-article">\n'
        f'        <img src="{e(a["cover"])}" alt="" loading="lazy" style="width:100%;border-radius:8px;margin-bottom:10px;display:block">\n'
        f'        <span class="gei-meta">{e(a.get("topic", "Research"))} · {e(a["date"])}</span>\n'
        f'        <h3><a href="/insights/research/{a["slug"]}/" style="color:inherit;text-decoration:none">{e(a["title"])}</a></h3>\n'
        f'        <p>{e(a["description"])}</p>\n'
        f'        <p><a href="/insights/research/{a["slug"]}/"><strong>Read the article →</strong></a></p>\n'
        f'      </article>' for a in arts)
    p = 'public/insights/index.html'
    h = open(p).read()
    s, t = '<!--RESEARCH-->', '<!--/RESEARCH-->'
    if s in h:
        h = h[:h.index(s) + len(s)] + '\n' + cards + '\n' + h[h.index(t):]
        open(p, 'w').write(h)
    json.dump([{k: a[k] for k in ('slug', 'title', 'date')} for a in arts], open(os.path.join(OUT, 'articles.json'), 'w'))
    print(f'{len(arts)} research articles built')


if __name__ == '__main__':
    main()
