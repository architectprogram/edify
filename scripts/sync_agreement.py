"""Sync site/legal/agreement/index.html with the DocuSign agreement source (make_agreement.py).

Usage: python3 scripts/sync_agreement.py /mnt/project-files/client-docs/source
Needs reportlab. Rewrites the page body (short version, summary, all sections) and the version line,
so the website always says exactly what the signed PDF says.
"""
import sys, os, re, html
sys.dont_write_bytecode = True
SITE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'site', 'legal', 'agreement', 'index.html'))
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/client-docs/source')
from reportlab.platypus import Paragraph, KeepTogether, Table

def flat(items):
    for f in items:
        if isinstance(f, KeepTogether): yield from flat(f._content)
        elif isinstance(f, list): yield from flat(f)
        else: yield f

def txt(p):
    t = p.text
    t = re.sub(r'<br\s*/?>', '<br>', t)
    t = t.replace('<font', '<span').replace('</font>', '</span>')
    return t

def render(A, src):
    """Page body (short version, summary, sections) for the agreement module A, whose source text is src."""
    out, mode, sec = [], None, 0
    toc = []
    def close():
        nonlocal mode
        if mode: out.append('</ol>' if mode == 'ol' else '</ul>'); mode = None

    for f in flat(A.body()):
        if not isinstance(f, Paragraph): continue
        style = f.style.name; b = getattr(f, 'bulletText', None)
        t = txt(f)
        if style == 'h':
            close()
            m = re.match(r'(\d+)\.\s*(.*)', t)
            if m:
                sec = int(m.group(1)); toc.append((sec, m.group(2)))
                out.append(f'<h2 id="s{sec}">{t}</h2>')
            else:
                out.append(f'<h2>{t}</h2>')
        elif style == 'li' and b:
            want = 'ol' if re.match(r'\(\w\)', b) else 'ul'
            if mode != want:
                close(); out.append('<ol class="legal" type="a">' if want == 'ol' else '<ul>'); mode = want
            out.append(f'<li>{t}</li>')
        else:
            close()
            if 'By signing below' in t or style in ('lab', 'small'): continue
            out.append(f'<p>{t}</p>')
    close()
    short = A.short_version()._cellvalues[0][0].text
    m = re.search(r'terms = \[(.*?)\n    \]', src, re.S)
    rows = re.findall(r'\["([^"]+)", "([^"]+)"\]', m.group(1))
    summary = '<table class="sum">' + ''.join(f'<tr><th>{html.escape(a)}</th><td>{html.escape(b)}</td></tr>' for a, b in rows) + '</table>'
    tocs = '<ol class="toc">' + ''.join(f'<li><a href="#s{n}">{h}</a></li>' for n, h in toc) + '</ol>'
    body = '\n'.join(out)
    # put the TOC after the opening paragraph
    first_h = body.index('<h2')
    body = body[:first_h] + tocs + '\n\n' + body[first_h:]
    res = f'<div class="box">\n<p>{short}</p>\n</div>\n{summary}\n\n{body}\n'
    res = res.replace('<h2 id="s17">17. Signatures</h2>\n', '').replace('<li><a href="#s17">Signatures</a></li>', '')
    res = res.replace('the Program summary on page 1', 'the Program summary at the top of this Agreement')
    res = res.replace('<table class="sum">', '<table class="sum" style="width:100%;border-collapse:collapse;margin:1.2em 0;font-size:15px">')
    res = res.replace('<th>', '<th style="text-align:left;padding:8px 12px 8px 0;border-bottom:1px solid #dfe1e5;color:#5d6169;font-weight:600;white-space:nowrap;vertical-align:top">')
    res = res.replace('<td>', '<td style="padding:8px 0;border-bottom:1px solid #dfe1e5">')
    return res, toc


def main():
    sys.path.insert(0, SRC); os.chdir(SRC)
    import make_agreement as A
    res, toc = render(A, open(os.path.join(SRC, 'make_agreement.py')).read())
    page = open(SITE).read()
    a = page.index('<div class="box">'); z = page.index('<p class="muted">Questions about this Agreement?')
    page = page[:a] + res + '\n' + page[z:]
    m = re.match(r'Version ([\d.]+) · (.+)', A.VERSION)
    if m: page = re.sub(r'Version [\d.]+ · Effective [^<]+', f'Version {m.group(1)} · Effective {m.group(2)}', page)
    open(SITE, 'w').write(page)
    print(f'Synced {SITE} to {A.VERSION} ({len(toc)} sections)')


if __name__ == '__main__':
    main()
