// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A shell call's box on a Claude Code or OpenCode page (media/claude-row-look.css, media/claude-shell-box.js), as the
 * Claude Code panel's new look draws a Bash row's box: a 1px edge, in a dark theme the page's background at a lightness
 * of .32 seen only on a page darker than .2, in a light theme the page's hairline, in a high contrast one the contrast
 * border; between the command and its output a 1px line, the panel's text colour at 14%, the contrast border in a high
 * contrast theme. Outside a high contrast theme a command of one line and 40 characters at most has no line under it
 * and its output starts 6px higher. The rules reach every agent's page (a Codex page sets the edge's colours on a
 * shell call's row) and win over chat.css's for the same parts; chat.js marks the command's row of such a command, but
 * not of a call auto mode refused. The edges the formulas give are worked out here in Oklab.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at: pageAt, ORDER } = require('./page-order');
const SB = require('../../media/claude-shell-box.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const ROW = read('claude-row-look.css');
const LOOK = read('claude-look.css');
const CHAT = chatText.style();
const CHAT_JS = chatText.script();

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The rules of style sheet `css` in order, { selector, decl } for each selector of each rule; the rules inside an
   at-rule are read as the others. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (s) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const inner = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(inner);
      else {
        const decl = {};
        for (const part of inner.split(';')) {
          const c = part.indexOf(':');
          if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((x) => x.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
      }
      i = j;
    }
  };
  walk(text);
  return out;
}
/* What the rules of `css` for `selector` set, the later over the earlier. */
const of = (css, selector) => Object.assign({}, ...rulesOf(css).filter((r) => r.selector === selector).map((r) => r.decl));

/* The specificity of a compound selector list item, [ids, classes, types]: :not() and :is() count their argument,
   :where() nothing. */
function specificity(sel) {
  let s = sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '');
  s = s.replace(/:(?:not|is)\(((?:[^()]|\([^()]*\))*)\)/g, ' $1');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const classes = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  const types = (s.replace(/\[[^\]]+\]/g, '').match(/(?:^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return [ids, classes, types];
}
const atLeast = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] >= b[2];

const NOT_CODEX = '[data-look="panel"]';
const BASE = `body${NOT_CODEX}`;
const LIGHT = `${BASE}.vscode-light`;
const HC = `${BASE}.vscode-high-contrast`;
/* claude-look.css names the kinds of theme first. */
const LOOK_HC = `body.vscode-high-contrast${NOT_CODEX}`;
/* The rules for the box itself apply on every agent's page. */
const EVERY = 'body[data-agent]';
const BOX = `${EVERY} .tool.cc-shell > .tool-body`;
const LINE = `${EVERY} .tool.cc-shell .tool-row + .tool-row`;
const ONE_ROW = `${EVERY}:not(.vscode-high-contrast) .tool.cc-shell:not(.cn-noted) .tool-in.one-row + .tool-row`;

/* ---------- Oklab, for the edge's colour ---------- */

const linear = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const gamma = (y) => { const c = y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, c)) * 255); };
/* A colour #rrggbb in Oklab, [L, a, b]. */
function oklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16)));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
/* An Oklab colour [L, a, b] in sRGB, [r, g, b] 0..255. */
function srgb([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(gamma);
}
/* The dark theme's edge for page background `bg` (#rrggbb), as the sheet's --cc-well-border works it out:
   { rgb, alpha }. */
function darkEdge(bg) {
  const decl = of(ROW, BASE)['--cc-well-border'];
  const m = /^oklab\(from var\(--at-bg\) \.32 a b \/ clamp\(0, \(\.2 - l\) \* 99, 1\)\)$/.exec(decl || '');
  assert.ok(m, `the dark edge is the page's background at .32, seen below .2: ${decl}`);
  const [L, A, B] = oklab(bg);
  return { rgb: srgb([0.32, A, B]), alpha: Math.max(0, Math.min(1, (0.2 - L) * 99)) };
}

/* ---------- which command takes one row ---------- */

test('a command takes one row when it is one line of 40 characters at most, as the panel counts it', () => {
  assert.equal(SB.ONE_ROW, 40);
  assert.equal(SB.oneRow('ls expenses'), true);
  assert.equal(SB.oneRow('ls src'), true);
  assert.equal(SB.oneRow('ls -la src && echo "src has been listed"'), true, '40 characters');
  assert.equal(SB.oneRow('ls -la src && echo "all of src is listed"'), false, '41 characters');
  assert.equal(SB.oneRow('ls expenses samples && echo "both folders are listed"'), false, '53 characters');
  assert.equal(SB.oneRow('echo one\necho two'), false, 'two lines');
  assert.equal(SB.oneRow('ls\n'), true, 'a line break at its end does not make a second line');
  assert.equal(SB.oneRow(`ls${' '.repeat(38)}\n`), false, 'its end counts toward the 40 characters');
  assert.equal(SB.oneRow('x'.repeat(40)), true);
  assert.equal(SB.oneRow('x'.repeat(41)), false);
  for (const none of ['', null, undefined, 42, {}]) assert.equal(SB.oneRow(none), false, `no command: ${JSON.stringify(none)}`);
});

test('the page loads claude-shell-box.js before chat.js, and chat.js marks a shell call\'s command row with it', () => {
  assert.ok(pageAt('claude-shell-box.js') >= 0 && pageAt('claude-shell-box.js') < pageAt('chat.js'), 'before chat.js, which reads window.ClaudeShellBox');
  assert.match(CHAT_JS, /function shellRefused\(item\) \{\n\s*return window\.ClaudeShellBox\.refused\(item\);/, "claude-chat.js's hook, a Claude Code page's alone");
  const lines = CHAT_JS.split('\n').filter((l) => l.includes('ClaudeShellBox') && !l.includes('return window.ClaudeShellBox.refused(item);'));
  assert.equal(lines.length, 1, 'one line of chat.js reads it');
  const line = lines[0].trim();
  assert.match(line, /^if \(window\.ClaudeShellBox\) entry\.inBox\.classList\.toggle\('one-row', /, 'on every agent\'s page, the input row\'s `one-row`');
  assert.match(line, /ccShell && !blocked && !\(!!refusedOf && refusedOf\(item\)\) && window\.ClaudeShellBox\.oneRow\(shownInput\(entry, item\.input\)\)\);$/,
    'for a shell call\'s row, not one auto mode refused, nor on a Claude Code page one a hook, a rule or Don\'t ask mode refused, from the command it shows');
  const at = CHAT_JS.indexOf(lines[0]);
  assert.ok(at > CHAT_JS.indexOf('const blocked = CL ? CL.blockOf(item) : null;') && at > CHAT_JS.indexOf('const ccShell = P.isShell(item.name) && prompt == null;'), 'after the row knows whether it is a shell call\'s and whether auto mode refused it');
});

/* ---------- the rules ---------- */

test('on every agent\'s page the box has a 1px edge in the panel\'s well colour, and the line above its output is the box\'s divider', () => {
  const framed = rulesOf(ROW).filter((r) => r.selector === BOX && Object.keys(r.decl).some((k) => /^border/.test(k)));
  assert.deepEqual(framed.map((r) => r.decl), [{ border: '1px solid var(--cc-well-border)' }], 'one rule gives the box its edge, and nothing else');
  assert.deepEqual(of(ROW, LINE), { 'border-top-color': 'var(--cc-box-divider)' });
  assert.deepEqual(of(ROW, ONE_ROW), { 'margin-top': '-6px', 'border-top': 'none' }, 'under a command of one row, outside a high contrast theme and where no note says why the call failed');
  for (const r of rulesOf(ROW).filter((x) => /--cc-(?:well-border|box-divider)|cc-shell > \.tool-body|tool-in\.one-row/.test(x.selector + JSON.stringify(x.decl)))) {
    if (/cc-live/.test(r.selector)) continue;
    /* The colours are set on the body of every page but a Codex one, which sets them on a shell call's row. */
    const colours = Object.keys(r.decl).some((k) => k.startsWith('--'));
    if (colours) assert.ok(r.selector.includes(NOT_CODEX) || /^body[.\w-]*\[data-look="codex"\] \.tool\.cc-shell$/.test(r.selector), `the colours: ${r.selector}`);
    else if (/\.cc-shell/.test(r.selector)) assert.ok(r.selector.startsWith(EVERY) && !r.selector.includes('Codex'), `every page: ${r.selector}`);
    /* Any other call's box keeps a Codex page's own edge. */
    else assert.ok(r.selector.includes(NOT_CODEX), `no Codex page: ${r.selector}`);
  }
  for (const [mine, codex] of [[BASE, 'body[data-look="codex"] .tool.cc-shell'], [LIGHT, 'body.vscode-light[data-look="codex"] .tool.cc-shell'], [HC, 'body.vscode-high-contrast[data-look="codex"] .tool.cc-shell']]) {
    const pick = (d) => ['--cc-well-border', '--cc-box-divider'].filter((k) => k in d).map((k) => [k, d[k]]);
    assert.deepEqual(pick(of(ROW, codex)), pick(of(ROW, mine)), `a Codex page's shell call's row has ${mine}'s colours`);
  }
});

test('the edge and the line take the panel\'s colours in each kind of theme', () => {
  assert.equal(of(ROW, BASE)['--cc-well-border'], 'oklab(from var(--at-bg) .32 a b / clamp(0, (.2 - l) * 99, 1))');
  assert.equal(of(ROW, LIGHT)['--cc-well-border'], 'var(--at-hairline)');
  assert.equal(of(ROW, HC)['--cc-well-border'], 'var(--vscode-contrastBorder)');
  assert.equal(of(ROW, BASE)['--cc-box-divider'], 'color-mix(in srgb, var(--cc-primary, var(--at-fg)) 14%, transparent)');
  assert.equal(of(ROW, HC)['--cc-box-divider'], 'var(--vscode-contrastBorder)');
  assert.equal(of(ROW, LIGHT)['--cc-box-divider'], undefined, 'a light theme keeps the 14% line');
  /* The hairline a light theme's edge takes: the panel's text colour at 11% (claude-look.css), the contrast border in a
     high contrast theme; --at-bg is the page's background, the editor's in a tab and the side bar's in the side bar. */
  assert.equal(of(LOOK, BASE)['--at-hairline'], 'color-mix(in srgb, var(--cc-primary) 11%, transparent)');
  assert.equal(of(LOOK, LOOK_HC)['--at-hairline'], 'var(--vscode-contrastBorder)');
  assert.equal(of(CHAT, ':root')['--at-bg'], 'var(--page-bg)');
});

test('Dark 2026\'s editor (#121314) gives the panel\'s edge, 50,51,52; its side bar (#191a1b) and Dark Modern\'s editor (#1f1f1f) none', () => {
  const editor = darkEdge('#121314');
  assert.deepEqual(editor.rgb, [50, 51, 52]);
  assert.equal(editor.alpha, 1);
  assert.equal(darkEdge('#191a1b').alpha, 0, 'the side bar is lighter than .2');
  assert.equal(darkEdge('#1f1f1f').alpha, 0);
  const black = darkEdge('#000000');
  assert.equal(black.alpha, 1);
  assert.deepEqual(black.rgb, [gamma(0.32 ** 3), gamma(0.32 ** 3), gamma(0.32 ** 3)], 'on black a grey of lightness .32');
  const edge = darkEdge('#151515');
  assert.ok(edge.alpha > 0 && edge.alpha < 1, `a page near .2 shows the edge in part: ${edge.alpha}`);
});

test('the rules win over chat.css\'s for the same parts, which come before them', () => {
  assert.ok(pageAt('chat.css') >= 0 && pageAt('chat.css') < pageAt('claude-row-look.css'));
  const frameless = 'body:not(.vscode-high-contrast) .tool.cc-shell > .tool-body';
  assert.equal(of(CHAT, frameless)['border-color'], 'transparent', 'under these rules, chat.css gives a shell call\'s box no edge');
  assert.ok(atLeast(specificity(BOX), specificity(frameless)), `${BOX} over ${frameless}`);
  assert.ok(atLeast(specificity(BOX), specificity('.tool-body')));
  const parted = 'body .tool.cc-shell .tool-row + .tool-row';
  assert.equal(of(CHAT, parted)['border-top'], '1px solid var(--at-box-border)');
  assert.ok(atLeast(specificity(LINE), specificity(parted)) && atLeast(specificity(ONE_ROW), specificity(LINE)));
});

test('no sheet after it draws a shell call\'s box\'s edge, or the line over its output, otherwise', () => {
  const after = ORDER.slice(pageAt('claude-row-look.css') + 1).filter((f) => f.endsWith('.css') && !/^codex-/.test(f));
  const over = [];
  for (const f of after) {
    for (const r of rulesOf(read(f))) {
      const edge = Object.keys(r.decl).some((k) => /^border(?:-(?:top|right|bottom|left))?(?:-(?:color|width|style))?$/.test(k));
      const margin = 'margin-top' in r.decl || 'margin' in r.decl;
      if ((edge && /\.cc-shell\b.*(?:> \.tool-body|\.tool-row)$/.test(r.selector)) || (margin && /\.cc-shell\b.*\.tool-row$/.test(r.selector))) over.push(`${f}: ${r.selector}`);
    }
  }
  assert.deepEqual(over, []);
});

test('outside a high contrast theme the line over a longer command\'s output is drawn: no rule that takes it away wins', () => {
  const DRAW = `${EVERY} .tool.cc-shell > .tool-body > .tool-row + .tool-row`;
  assert.equal(of(ROW, DRAW)['border-top'], '1px solid var(--cc-box-divider)');
  assert.ok(!atLeast(specificity(DRAW), specificity(ONE_ROW)), `${ONE_ROW} over ${DRAW}, which comes after it`);
  const drawAt = [pageAt('claude-row-look.css'), rulesOf(ROW).findIndex((r) => r.selector === DRAW)];
  const removes = (d) => ['border-top', 'border'].some((k) => /^(?:none|0(?:px)?)\b/.test(d[k] || ''))
    || /^(?:none|hidden)$/.test(d['border-top-style'] || '') || /^0(?:px)?$/.test(d['border-top-width'] || '');
  const beats = [];
  for (const f of ORDER.filter((x) => x.endsWith('.css') && !/^codex-/.test(x) && fs.existsSync(path.join(ROOT, 'media', x)))) {
    rulesOf(read(f)).forEach((r, i) => {
      if (!/\.cc-shell\b.*\.tool-row$/.test(r.selector) || /one-row|data-look="(?:codex|panel)"\]|\.cx-tl\b/.test(r.selector) || /^body\.vscode-high-contrast\b/.test(r.selector) || !removes(r.decl)) return;
      const a = specificity(r.selector), b = specificity(DRAW);
      const higher = atLeast(a, b) && !atLeast(b, a);
      const later = atLeast(a, b) && atLeast(b, a) && (pageAt(f) > drawAt[0] || (pageAt(f) === drawAt[0] && i > drawAt[1]));
      if (higher || later) beats.push(`${f}: ${r.selector}`);
    });
  }
  assert.deepEqual(beats, []);
});
