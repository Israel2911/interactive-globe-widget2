#!/usr/bin/env python3
"""Give every Insights tab and every study-to-work country its own crawlable URL.

Runs in CI after prerender_insights.py. For each page it copies public/insights/index.html
into public/insights/<slug>/index.html with its own <title>, meta description, canonical,
Open Graph tags and JSON-LD, opens the right tab on load, and (for country pages) adds a
visible, server-rendered summary of that country. Then it rewrites public/sitemap.xml."""
import json, html, os, re, datetime

ROOT = 'public/insights'
SITE = 'https://interactive-globe-widget.web.app'
BASE = SITE + '/insights/'
ORG = 'https://rajaratnams.wixsite.com/global-educare-allia#org'
TODAY = datetime.date.today().isoformat()
# Set to True when the insights pages should be indexed by search engines.
PUBLIC = True
YEAR = TODAY[:4]
e = lambda s: html.escape(str(s if s is not None else ''), quote=True)


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


TABS = {
    'canada': ('Study in Canada: permits, caps and pathways',
               'Canada study permit caps, provincial attestation letters and the routes that stay open for international students, with official sources.'),
    'country-info': ('Country info: costs, housing and work rights by country',
                     'Student guides for Canada, the USA, the UK, Europe, Malaysia, Singapore, Thailand, India and more: costs, housing, work rights and settlement routes, with official sources.'),
    'study-work': ('Study to work: work rights and jobs by country',
                   'Can you work while studying and after graduating? Work rights, hiring industries and what to plan for in Canada and Southeast Asia, with sources.'),
    'policy': ('World and policy watch for international students',
               'Government decisions and global events that affect international students, each with the source, our analysis and what to look out for.'),
    'cases': ('Case studies: how students route around policy changes',
              'Real and example student decisions showing how to plan study abroad around new caps, visa rules and costs.'),
    'luct': ('Limkokwing University Malaysia: programs and entry routes',
             'Creative, technology and business programs at Limkokwing University in Cyberjaya, Malaysia, with entry routes and intakes.'),
    'usa': ('International students in the USA: latest numbers',
            'Latest official international student numbers for the United States, new enrolments and what is driving the change.'),
    'uk': ('International students in the UK: visas and enrolments',
           'UK sponsored study visas, international enrolments and transnational education, from official data.'),
    'europe': ('Study in Europe: Germany, France and Erasmus+',
               'International student growth in Germany and France, and Erasmus+ mobility, from official data.'),
    'south-asia': ('South Asia student mobility: India, Nepal, Bangladesh',
                   'Where students from India, Nepal, Bangladesh and the rest of South Asia go to study, from official data.'),
    'southeast-asia': ('Southeast Asia: study destinations and student flows',
                       'International students in Malaysia, Singapore, Thailand, Vietnam, Indonesia and the Philippines, with official sources.'),
    'east-asia': ('East Asia: Japan and South Korea student records',
                  'International student numbers in Japan and South Korea, which keep growing, from official data.'),
    'outlook': ('Economic outlook by sector for study choices',
                'Sector outlooks and hiring signals to guide course choices for international students.'),
    'insights': ('Insights and analysis on global education',
                 'Analysis from the Global Educare Alliance REAL Engine on student mobility, partnerships and skills.'),
    'research': ('Research articles on global education models',
                 'Global Educare Alliance research on micro-campuses, multidisciplinary Super Labs and cross-border curriculum.'),
    'sources': ('Sources behind the REAL Engine insights',
                'Every official and published source used across the REAL Engine insights, with links.'),
}


# Countries listed under Country info (the nations from the Wix country pages, plus those already covered).
FLAGS = [('Canada', 'ca'), ('United States', 'us'), ('United Kingdom', 'gb'), ('Europe', 'eu'), ('France', 'fr'),
         ('Germany', 'de'), ('Sweden', 'se'), ('Malaysia', 'my'), ('Singapore', 'sg'), ('Thailand', 'th'),
         ('India', 'in'), ('Vietnam', 'vn'), ('Indonesia', 'id'), ('Philippines', 'ph')]
# Flag images (Windows doesn't draw flag emojis)
def flag_img(code):
    return f'<img src="https://flagcdn.com/w40/{code}.png" width="20" height="15" alt="" loading="lazy" style="border-radius:2px;box-shadow:0 0 0 1px rgba(0,0,0,.08)">'


THE = {'United States': 'the United States', 'United Kingdom': 'the United Kingdom', 'Philippines': 'the Philippines'}


def page(template, slug_, tab, title, desc, extra_ld, top_html=''):
    url = BASE + slug_ + '/'
    h = template
    h = re.sub(r'<title>.*?</title>', f'<title>{e(title)} | Global Educare Alliance</title>', h, count=1, flags=re.S)
    h = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc)}">', h, count=1)
    h = re.sub(r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{url}">', h, count=1)
    og = (f'<base href="/insights/">\n'
          f'<meta property="og:type" content="article">\n<meta property="og:title" content="{e(title)}">\n'
          f'<meta property="og:description" content="{e(desc)}">\n<meta property="og:url" content="{url}">\n'
          f'<meta name="twitter:card" content="summary">\n'
          f'<script>window.GEI_TAB={json.dumps(tab)};window.GEI_PATH={json.dumps("/insights/" + slug_ + "/")};</script>')
    if not PUBLIC:
        og = '<meta name="robots" content="noindex, nofollow">\n' + og
    h = h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + og, 1)
    graph = {"@context": "https://schema.org", "@graph": [
        {"@type": "WebPage", "@id": url, "url": url, "name": title, "description": desc, "dateModified": TODAY,
         "inLanguage": "en", "publisher": {"@id": ORG}, "isPartOf": {"@id": BASE}},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "REAL Engine Insights", "item": BASE},
            {"@type": "ListItem", "position": 2, "name": title, "item": url}]}] + extra_ld}
    tag = '<script type="application/ld+json">' + json.dumps(graph, ensure_ascii=False).replace('</', '<\\/') + '</script>'
    h = h.replace('<!--/JSONLD-->', tag + '\n<!--/JSONLD-->', 1)
    h = h.replace('<h1 class="gei-title">REAL Engine: Global Education Insights</h1>', f'<h1 class="gei-title">{e(title)}</h1>', 1)
    if top_html:
        h = re.sub(r'<!--COUNTRY-->.*?<!--/COUNTRY-->', lambda m: '<!--COUNTRY-->\n' + top_html + '\n<!--/COUNTRY-->', h, count=1, flags=re.S)
        h = h.replace(f'<a class="gei-flag" href="{slug_}/"', f'<a class="gei-flag" aria-current="page" href="{slug_}/"', 1)
    os.makedirs(os.path.join(ROOT, slug_), exist_ok=True)
    open(os.path.join(ROOT, slug_, 'index.html'), 'w').write(h)
    return url


def main():
    template = open(os.path.join(ROOT, 'index.html')).read()
    sw_names = {r['country'] for r in json.load(open(os.path.join(ROOT, 'data', 'study_work.json')))}
    try:
        sw_names |= {k for k, v in json.load(open(os.path.join(ROOT, 'data', 'country_guides.json')))['guides'].items() if v.get('summary')}
    except FileNotFoundError:
        pass
    chips = []
    for name, flag in FLAGS:
        if name in sw_names:
            chips.append(f'      <a class="gei-flag" href="/insights/study-in-{slug(name)}/">{flag_img(flag)} {e(name)}</a>')
        else:
            chips.append(f'      <span class="gei-flag soon" title="Guide being updated">{flag_img(flag)} {e(name)} <small>soon</small></span>')
    template = re.sub(r'<!--FLAGS-->.*?<!--/FLAGS-->', lambda m: '<!--FLAGS-->\n' + '\n'.join(chips) + '\n<!--/FLAGS-->', template, count=1, flags=re.S)
    open(os.path.join(ROOT, 'index.html'), 'w').write(template)
    if not PUBLIC:
        main_page = template.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex, nofollow">', 1)
        open(os.path.join(ROOT, 'index.html'), 'w').write(main_page)
    urls = [BASE]
    for tab, (title, desc) in TABS.items():
        urls.append(page(template, tab, tab, title, desc, []))

    sw = json.load(open(os.path.join(ROOT, 'data', 'study_work.json')))
    try:
        guides = json.load(open(os.path.join(ROOT, 'data', 'country_guides.json')))
    except FileNotFoundError:
        guides = {'guides': {}, 'checked': TODAY}
    have = {r['country'] for r in sw}
    for name, gv in guides['guides'].items():
        if name not in have and gv.get('summary'):
            sm_ = gv['summary']
            sw.append({'country': name, 'order': 100, 'role': sm_.get('role', ''), 'opportunity': sm_.get('opportunity', ''),
                       'during': sm_['during'], 'after': sm_['after'], 'industries': sm_.get('industries', ''), 'demand': sm_.get('demand', ''),
                       'plan': sm_.get('plan', []), 'route': sm_.get('route', ''), 'sources': sm_.get('sources', [])})
    for r in sorted(sw, key=lambda r: r.get('order', 0)):
        c = r['country']
        cn = THE.get(c, c)  # 'the United States' in running text
        s = 'study-in-' + slug(c)
        title = f'Study in {cn} {YEAR}: work rights, jobs and what to plan for'
        desc = f"Can international students work in {cn}? {r['during']} After graduating: {r['after']}"[:300]
        plan = ''.join(f'<li>{e(p)}</li>' for p in r.get('plan', []))
        srcs = ''.join(f'<li><a href="{e(u)}" rel="noopener">{e(n)}</a></li>' for n, u in r.get('sources', []))
        top = (f'  <article class="gei-hub" id="country-summary" style="margin-bottom:var(--cds-gap-lg)">\n'
               f'    <p class="gei-kicker">{e(r.get("role", ""))}</p>\n'
               f'    <h2>{e(c)} at a glance</h2>\n'
               f'    <p class="gei-sec-intro">{e(r["opportunity"])}</p>\n'
               f'    <p><strong>Work while studying:</strong> {e(r["during"])}</p>\n'
               f'    <p><strong>After you graduate:</strong> {e(r["after"])}</p>\n'
               + (f'    <p><strong>Industries hiring:</strong> {e(r["industries"])}. <strong>Hiring signal:</strong> {e(r["demand"])}.</p>\n' if r.get('industries') else '') +
               f'    <p><strong>What to plan for:</strong></p><ul>{plan}</ul>\n'
               f'    <p><strong>Our suggested route now:</strong> {e(r["route"])}</p>\n'
               f'    <p class="gei-note">Sources:</p><ul class="gei-note">{srcs}</ul>\n'
               f'    <p class="gei-note">Updated {TODAY}. General information, not immigration advice: confirm with the official source before applying.</p>\n'
               f'  </article>')
        gd = guides['guides'].get(c)
        if gd:
            def rows(items):
                return ''.join(f'<li><strong>{e(i["label"])}:</strong> {e(i["value"])}. {e(i["note"])} <a href="{e(i["url"])}" rel="noopener">{e(i["source"])}</a></li>' for i in items)
            living = ''.join(f'<li><strong>{e(i["title"])}:</strong> {e(i["text"])}' + (f' <a href="{e(i["url"])}" rel="noopener">{e(i["source"])}</a>' if i.get('url') else '') + '</li>' for i in gd.get('living', []))
            gpath = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'guides', c.lower().replace(' ', '-') + '.html')
            if os.path.exists(gpath):
                top += ('\n  <article class="gea-guide" id="country-guide">\n' + open(gpath, encoding='utf-8').read() + '\n')
                if gd.get('costs') or gd.get('housing'):
                    top += (f'    <h2>Latest costs near our partners ({e(gd["currency"])})</h2><ul>{rows(gd.get("costs", []))}{rows(gd.get("housing", []))}</ul>\n'
                            f'    <p class="gei-note">Checked {e(guides.get("checked", TODAY))} against the sources linked.</p>\n')
                top += '  </article>'
            else:
              top += (f'\n  <article class="gei-hub" id="country-guide" style="margin-bottom:var(--cds-gap-lg)">\n'
                      f'    <p class="gei-kicker">Student guide</p>\n'
                      f'    <h2>Costs and housing in {e(cn)}</h2>\n'
                      f'    <h3>What it costs ({e(gd["currency"])})</h3><ul>{rows(gd.get("costs", []))}</ul>\n'
                      + (f'    <h3>{e(gd.get("housingTitle") or "Housing near our partners in " + gd.get("partnerCities", c))}</h3><ul>{rows(gd.get("housing", []))}</ul>\n' if gd.get('housing') else '') +
                      f'    <h3>Living in {e(cn)}</h3><ul>{living}</ul>\n'
                      f'    <p class="gei-note">Figures checked {e(guides.get("checked", TODAY))} against the sources linked. Costs change: confirm before you budget.</p>\n'
                      f'  </article>')
        faq = {"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": f"Can international students work while studying in {cn}?",
             "acceptedAnswer": {"@type": "Answer", "text": r['during']}},
            {"@type": "Question", "name": f"Can international students work in {cn} after graduating?",
             "acceptedAnswer": {"@type": "Answer", "text": r['after']}}] + ([
            {"@type": "Question", "name": f"Which industries are hiring in {cn}?",
             "acceptedAnswer": {"@type": "Answer", "text": f"{r['industries']}. {r['demand']}."}}] if r.get('industries') else [])}
        art = {"@type": "Article", "headline": title, "description": desc, "dateModified": TODAY,
               "author": {"@id": ORG}, "publisher": {"@id": ORG}, "mainEntityOfPage": BASE + s + '/'}
        urls.append(page(template, s, 'country-info', title, desc, [faq, art], top))

    try:
        for a in json.load(open(os.path.join(ROOT, 'research', 'articles.json'))):
            urls.append(BASE + 'research/' + a['slug'] + '/')
    except FileNotFoundError:
        pass

    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          f'  <url><loc>{SITE}/</loc><lastmod>{TODAY}</lastmod><changefreq>weekly</changefreq></url>']
    for u in (urls if PUBLIC else []):
        sm.append(f'  <url><loc>{u}</loc><lastmod>{TODAY}</lastmod><changefreq>weekly</changefreq></url>')
    sm.append('</urlset>')
    open('public/sitemap.xml', 'w').write('\n'.join(sm) + '\n')
    print(f'{len(urls)} insight URLs written')


if __name__ == '__main__':
    main()


def export_guides_for_agents():
    """Turn each ported country guide (tools/guides/<country>.html) into structured data the
    advisor agents read: sections with plain-text items and links, plus the change log."""
    from html.parser import HTMLParser
    gdir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'guides')
    changes = json.load(open(os.path.join(gdir, 'changes.json'), encoding='utf-8'))

    class P(HTMLParser):
        def __init__(self):
            super().__init__(); self.secs = []; self.cur = None; self.buf = None; self.links = []; self.title = ''; self.tag = None; self.row = None
        def handle_starttag(self, t, a):
            a = dict(a)
            if t in ('h1', 'h2', 'h3', 'li', 'p', 'summary', 'tr'):
                self.tag = t; self.buf = []; self.links = []
                if t == 'tr': self.row = []
            if t in ('td', 'th') and self.row is not None: self.buf = []
            if t == 'a' and a.get('href'): self.links.append(a['href'])
            if t == 'iframe' and a.get('src') and self.cur is not None: self.cur['map'] = a['src']
        def handle_data(self, d):
            if self.buf is not None: self.buf.append(d)
        def handle_endtag(self, t):
            txt = ' '.join(''.join(self.buf or []).split())
            if t in ('td', 'th') and self.row is not None: self.row.append(txt); self.buf = []; return
            if t != self.tag and not (t == 'tr' and self.row is not None): return
            if t == 'h1': self.title = txt
            elif t == 'h2': self.cur = {'title': txt, 'items': []}; self.secs.append(self.cur)
            elif t == 'tr':
                if self.cur is not None and self.row: self.cur.setdefault('table', []).append(self.row)
                self.row = None
            elif txt and self.cur is not None:
                item = {'text': txt}
                if self.links: item['links'] = list(self.links)
                if t == 'h3': item['subheading'] = True
                self.cur['items'].append(item)
            elif txt and self.cur is None and t == 'p':
                pass
            self.buf = None; self.tag = None

    out = {'checked': TODAY, 'about': changes.get('_about'), 'guides': {}}
    for f in sorted(os.listdir(gdir)):
        if not f.endswith('.html'): continue
        key = f[:-5].replace('-', ' ').title()
        key = {'Uk': 'United Kingdom', 'Usa': 'United States'}.get(key, key)
        p = P(); p.feed(open(os.path.join(gdir, f), encoding='utf-8').read())
        out['guides'][key] = {'title': p.title, 'page': f'https://interactive-globe-widget.web.app/insights/study-in-{f[:-5]}/',
                              'sections': p.secs, 'updates': changes.get(key, [])}
    json.dump(out, open(os.path.join(ROOT, 'data', 'country_guides_full.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('agent guides:', ', '.join(out['guides']))


if __name__ == '__main__':
    export_guides_for_agents()
