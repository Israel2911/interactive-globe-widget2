#!/usr/bin/env python3
"""Write a plain-HTML text version of the Insights data into public/insights/index.html
(between the PRERENDER markers) plus JSON-LD, so search engines and AI crawlers that
don't run JavaScript can read every figure and analysis. Runs in CI before deploy."""
import json, html, os, datetime
D = 'public/insights/data'
P = 'public/insights/index.html'
SITE = 'https://interactive-globe-widget.web.app/insights/'
ld = lambda o: json.dumps(o, ensure_ascii=False)
def load(n):
    try: return json.load(open(os.path.join(D, n + '.json')))
    except Exception: return []
e = lambda s: html.escape(str(s if s is not None else ''))
def link(name, url):
    return f'<a href="{e(url)}" rel="noopener">{e(name)}</a>' if str(url).startswith('http') else e(name)

policy, sw, cases, dest, sources = load('policy'), load('study_work'), load('cases'), load('destinations'), load('sources')
out = ['<section id="text-summary" class="gei-foot gei-note" aria-label="Text summary of these insights">',
       '<details><summary>Text summary of these insights</summary>']
if dest:
    out.append('<h2>International students by destination</h2><ul>')
    for r in sorted(dest, key=lambda r: -float(r.get('students') or 0)):
        ch = r.get('change_pct'); chs = '' if ch in (None, '') else f' ({float(ch):+.1f}% on the previous year)'
        out.append(f"<li>{e(r.get('country'))}: {int(float(r.get('students'))):,} international students, {e(r.get('period'))}{chs}. Source: {link(r.get('source',''), r.get('url',''))}</li>")
    out.append('</ul>')
if policy:
    out.append('<h2>World and policy watch</h2>')
    for c in sorted(policy, key=lambda c: c.get('date',''), reverse=True):
        out.append(f"<h3>{e(c['region'])}: {e(c['headline'])} ({e(c['date'])})</h3><p><strong>What happened:</strong> {e(c['fact'])} Source: {link(c['source'], c['url'])}.</p><p><strong>Our analysis:</strong> {e(c['analysis'])}</p><p><strong>What to look out for:</strong> {e('; '.join(c.get('lookout', [])))}.</p>")
if sw:
    out.append('<h2>Study to work, by country</h2>')
    for r in sorted(sw, key=lambda r: r.get('order', 0)):
        out.append(f"<h3>{e(r['country'])}</h3><p><strong>Work while studying:</strong> {e(r['during'])}</p><p><strong>After graduating:</strong> {e(r['after'])}</p><p><strong>Hiring signal:</strong> {e(r['demand'])}. <strong>Opportunity:</strong> {e(r['opportunity'])}</p><p><strong>What to plan for:</strong> {e(' '.join(r.get('plan', [])))}</p>")
if cases:
    out.append('<h2>Case studies</h2>')
    for c in cases:
        out.append(f"<h3>{e(c['title'])} ({e(c['type'])})</h3><p>{e(c['story'])} <strong>Lesson:</strong> {e(c['lesson'])}</p>")
out.append(f'<p>Updated {datetime.date.today().isoformat()}. Published by the Global Educare Alliance REAL Engine. General information, not immigration advice.</p></details></section>')
summary = '\n'.join(out)

faq = [{"@type": "Question", "name": f"What does the latest {c['region']} policy change mean for international students?",
        "acceptedAnswer": {"@type": "Answer", "text": f"{c['fact']} Our analysis: {c['analysis']}"}} for c in policy[:8]]
graph = {"@context": "https://schema.org", "@graph": [
    {"@type": "Organization", "@id": "https://rajaratnams.wixsite.com/global-educare-allia#org", "name": "Global Educare Alliance",
     "url": "https://rajaratnams.wixsite.com/global-educare-allia", "areaServed": ["Canada", "Malaysia", "Southeast Asia"],
     "description": "Canada-based international education advisory connecting students with partner universities, with a focus on Malaysia and Southeast Asia."},
    {"@type": "WebPage", "@id": SITE, "url": SITE, "name": "REAL Engine: Global Education Insights", "dateModified": datetime.date.today().isoformat(),
     "publisher": {"@id": "https://rajaratnams.wixsite.com/global-educare-allia#org"}, "inLanguage": "en"},
    {"@type": "Dataset", "name": "REAL Engine: international student mobility and study-to-work indicators",
     "description": "Latest official international student numbers by destination, study-to-work rules and policy changes, each with its source.",
     "url": SITE, "creator": {"@id": "https://rajaratnams.wixsite.com/global-educare-allia#org"}, "dateModified": datetime.date.today().isoformat(),
     "isBasedOn": [s['url'] for s in sources if s.get('tier', '').startswith('Official')][:25]},
    {"@type": "FAQPage", "mainEntity": faq}]}
ldtag = '<script type="application/ld+json">' + ld(graph).replace('</', '<\\/') + '</script>'

h = open(P).read()
for start, end, content in (('<!--PRERENDER-->', '<!--/PRERENDER-->', summary), ('<!--JSONLD-->', '<!--/JSONLD-->', ldtag)):
    if start in h:
        a = h.index(start) + len(start); b = h.index(end); h = h[:a] + '\n' + content + '\n' + h[b:]
open(P, 'w').write(h)
print('prerendered', len(policy), 'policy,', len(sw), 'countries,', len(cases), 'cases')
