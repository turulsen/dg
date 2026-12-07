#!/usr/bin/env python3
"""Generate assets/acell-terminal.gen.css: A-Cell's own CSS recoloured for
the Walnut Terminal look (v3.34.0, the Handler's pick from the look lab).

Every rule in A-Cell's stylesheets that sets a colour is re-emitted under
`body.ac-term`, its colours mapped onto the Walnut palette by lightness:
paper becomes dark panels, dark ink becomes cream, light borders become
soft dark edges. Props keep their paper (post-its, the mat's map, marks,
uploaded pages): their rules are skipped. The hand-made frame (desk, bars,
tabs, the switch) is assets/acell-terminal.css, loaded after this file.

Run after changing any A-Cell stylesheet:
    python3 scripts/gen-terminal-css.py
"""
import re, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ['assets/theme-folder.css', 'a-cell.html', 'assets/acell-vault.css', 'assets/acell-shell.css',
         'assets/acell-play.css', 'assets/acell-mat.css', 'assets/acell-mobile.css']

# The Walnut palette.
PANEL, RAISED, WELL = '#24190f', '#2e2015', '#3a2a1c'
TXT, TXT2, TXT3 = '#efe2c2', '#c9b88a', '#a8966c'
EDGE, EDGE2, EDGE3 = '#3d2c1e', '#5a4630', '#8a7a5a'
RED_TXT, GREEN_TXT = '#f08a7c', '#a8d08a'

# Props and things that keep their own colours.
SKIP = re.compile(r'acell-gate|ac-gate|\.mt-board|\.mt-svg|\.mt-bg\b|\.mt-mth|\.mt-scale|\.mt-tg|acm-pi\b|acm-ip\b|\.c-(y|pk|bl|gr|or|pu)\b|acm-sticky|\.pd-q\b|\bmark\b|sn-viewer|iframe|'
                  r'folder-theme\b(?!\s)|\.stamp|plate|\.dg-tour|::selection|\.ev-thumb img|\.acm-ph img|\.mt-tok img|\.mt-lt img|\.mt-libr img|\.mt-look', re.I)

def lum(r, g, b):
    def ch(c):
        c = c / 255
        return c / 12.92 if c <= .03928 else ((c + .055) / 1.055) ** 2.4
    return .2126 * ch(r) + .7152 * ch(g) + .0722 * ch(b)

def parse(col):
    col = col.strip().lower()
    m = re.fullmatch(r'#([0-9a-f]{3}|[0-9a-f]{6})', col)
    if m:
        h = m.group(1)
        if len(h) == 3: h = ''.join(c * 2 for c in h)
        return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 1.0
    m = re.fullmatch(r'rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)', col)
    if m:
        return int(m.group(1)), int(m.group(2)), int(m.group(3)), float(m.group(4) or 1)
    if col == 'white': return 255, 255, 255, 1.0
    if col == 'black': return 0, 0, 0, 1.0
    return None

def hexa(h, a):
    if a >= .999: return h
    r, g, b = int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)
    return 'rgba(%d,%d,%d,%s)' % (r, g, b, ('%.2f' % a).rstrip('0').rstrip('.'))

def is_red(r, g, b): return r > 120 and r > g * 1.8 and r > b * 1.8
def is_green(r, g, b): return g > r * 1.2 and g > b * 1.2 and g < 140

def vivid(r, g, b): return max(r, g, b) - min(r, g, b) > 90   # a real colour (orange, purple, blue): keep it

def map_bg(c):
    r, g, b, a = c
    L = lum(r, g, b)
    if vivid(r, g, b): return None
    if is_red(r, g, b) or (r > 200 and g > 180 and b < 160 and L > .55 and r - b > 70): return None   # red, gold: keep
    if L >= .78: return hexa(PANEL, a)
    if L >= .5: return hexa(RAISED, a)
    if L >= .28: return hexa(WELL, a)
    if (r, g, b) in ((42, 36, 24), (28, 22, 8), (29, 26, 22)):
        # Dark ink: a solid chip inverts to cream; a faint tint on paper
        # becomes a faint light tint on the dark panel.
        return hexa('#e9dcb8', a) if a >= .9 else 'rgba(255,236,190,%s)' % ('%.2f' % min(.18, a * 1.3)).rstrip('0').rstrip('.')
    return None

def map_fg(c):
    r, g, b, a = c
    L = lum(r, g, b)
    if is_red(r, g, b): return hexa(RED_TXT, a) if L < .2 else None
    if is_green(r, g, b) and L < .1: return hexa(GREEN_TXT, a)
    if L < .06: return hexa(TXT, a)
    if L < .2: return hexa(TXT2, a)
    if L < .4: return hexa(TXT3, a)
    return None

def map_bd(c):
    r, g, b, a = c
    L = lum(r, g, b)
    if vivid(r, g, b): return None
    if is_red(r, g, b): return None
    if L >= .45: return hexa(EDGE, a)
    if L >= .2: return hexa(EDGE2, a)
    if L < .03: return hexa(EDGE3, a)
    return None

COL = re.compile(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b')

def recolour(val, fn):
    changed = [False]
    def sub(m):
        c = parse(m.group(0))
        if not c: return m.group(0)
        n = fn(c)
        if n is None: return m.group(0)
        changed[0] = True
        return n
    out = COL.sub(sub, val)
    return out if changed[0] else None

def kind(prop):
    if prop in ('background', 'background-color', 'background-image'): return 'bg'
    if prop in ('color', 'caret-color', '-webkit-text-fill-color'): return 'fg'
    if prop.startswith('border') or prop.startswith('outline') or prop == 'column-rule' or prop == 'text-decoration-color': return 'bd'
    return None

def strip_comments(s): return re.sub(r'/\*.*?\*/', '', s, flags=re.S)

def blocks(s):
    """Yield (prelude, body) pairs at the top level of s."""
    i, n = 0, len(s)
    while i < n:
        j = s.find('{', i)
        if j < 0: return
        pre = s[i:j].strip()
        depth, k = 1, j + 1
        while k < n and depth:
            if s[k] == '{': depth += 1
            elif s[k] == '}': depth -= 1
            k += 1
        yield pre, s[j + 1:k - 1]
        i = k

def scope(sel):
    out = []
    for part in sel.split(','):
        p = part.strip()
        if not p or p.startswith(':root') or p.startswith('@'): continue
        p2 = re.sub(r'^html\s+', '', p)
        m = re.match(r'^body((?:[.#:\[][^\s>+~]*)?)(.*)$', p2)
        if m: out.append('body.ac-term' + m.group(1) + m.group(2))
        else: out.append('body.ac-term ' + p2)
    return ', '.join(out)

def rules(css):
    out = []
    for pre, body in blocks(css):
        if pre.startswith('@media') or pre.startswith('@supports'):
            inner = rules(body)
            if inner: out.append(pre + '{\n' + inner + '\n}')
            continue
        if pre.startswith('@'): continue
        if SKIP.search(pre): continue
        decls, has_bg_light = [], False
        for d in body.split(';'):
            if ':' not in d: continue
            prop, val = d.split(':', 1)
            prop = prop.strip().lower()
            k = kind(prop)
            if not k and prop.startswith('--'):
                # A colour variable: mapped by what its name says it is.
                k = 'fg' if re.search(r'ink|txt|text|fg', prop) else 'bd' if re.search(r'line|rule|edge|border', prop) else 'bg' if re.search(r'paper|manila|bg|card|panel|surface|tab', prop) else None
            if not k: continue
            if 'var(' in val and not COL.search(val): continue
            n = recolour(val, {'bg': map_bg, 'fg': map_fg, 'bd': map_bd}[k])
            if n is not None:
                if k == 'bg' and '#e9dcb8' in n: has_bg_light = True
                decls.append('%s:%s' % (prop, n.strip()))
        # Ink-on-paper inverted with variables (background:var(--ink);
        # color:var(--paper)): the ink is now cream, so the text goes dark.
        bgv = re.search(r'background(?:-color)?\s*:\s*var\(--(?:ac-|acm-)?ink', body)
        fgv = re.search(r'(?<![-\w])color\s*:\s*var\(--(?:ac-|acm-)?(?:paper|manila)', body)
        fgl = re.search(r'(?<![-\w])color\s*:\s*(#[0-9a-fA-F]{3,6}|white|#fff\b)', body)
        if fgl and parse(fgl.group(1)) and lum(*parse(fgl.group(1))[:3]) > .6: fgv = fgv or fgl
        if bgv and fgv: has_bg_light = True
        if has_bg_light:
            decls = [d for d in decls if not d.startswith('color:')] + ['color:#1c120a' + (' !important' if 'important' in body else '')]
        sel = scope(pre)
        if decls and sel:
            out.append(sel + '{' + ';'.join(decls) + '}')
    return '\n'.join(out)

def main():
    parts = ['/* GENERATED by scripts/gen-terminal-css.py -- do not edit by hand.\n   A-Cell recoloured for the Walnut Terminal look under body.ac-term. */']
    for f in FILES:
        src = open(os.path.join(ROOT, f), encoding='utf-8').read()
        if f.endswith('.html'):
            src = '\n'.join(re.findall(r'<style[^>]*>(.*?)</style>', src, re.S))
        css = rules(strip_comments(src))
        if css: parts.append('/* ── ' + f + ' ── */\n' + css)
    out = '\n'.join(parts) + '\n'
    open(os.path.join(ROOT, 'assets/acell-terminal.gen.css'), 'w', encoding='utf-8').write(out)
    print('wrote assets/acell-terminal.gen.css', len(out), 'bytes,', out.count('{'), 'rules')

if __name__ == '__main__':
    main()
