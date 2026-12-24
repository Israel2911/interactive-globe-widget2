"""Build the Educator insights preview page from the generated research page shell
and tools/educators_body.html. Runs after build_insight_pages.py."""
import os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'public/insights/research/index.html'), encoding='utf-8').read()
head_end = src.index('</head>')
head = src[:head_end]
head = re.sub(r'<title>.*?</title>', '<title>Educator insights | Global Educare Alliance</title>', head, flags=re.S)
head = re.sub(r'<meta name="description" content="[^"]*">', '<meta name="description" content="Market intelligence for university leaders and international offices: source markets, recruitment costs and openings.">', head)
head = re.sub(r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="Educator insights">', head)
head = re.sub(r'<meta property="og:description" content="[^"]*">', '<meta property="og:description" content="Market intelligence for university leaders and international offices.">', head)
head = re.sub(r'<meta property="og:url" content="[^"]*">', '<meta property="og:url" content="https://interactive-globe-widget.web.app/insights/educators/">', head)
head = re.sub(r'<script>window\.GEI_TAB=.*?</script>', '', head)
head = re.sub(r'<script type="application/ld\+json">.*?</script>', '', head, flags=re.S)
head = re.sub(r'<link rel="canonical"[^>]*>', '', head)
head = head.replace('<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="viewport"', 1)
body_start = src.index('<body>') + len('<body>')
m = re.search(r'<style>.*?</style>', src[body_start:], flags=re.S)
styles = m.group(0)
body = open(os.path.join(ROOT, 'tools/educators_body.html'), encoding='utf-8').read()
out = os.path.join(ROOT, 'public/insights/educators')
os.makedirs(out, exist_ok=True)
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(head + '</head>\n<body>\n' + styles + '\n' + body + '\n</body>\n</html>\n')
print('Built /insights/educators/')
