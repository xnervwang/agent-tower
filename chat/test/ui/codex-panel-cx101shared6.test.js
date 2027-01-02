// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's request card answers, drawn the way the other pages draw theirs with the Claude Code panel's new
 * look (claude-look.css): 4px apart and 8px under the question (8px apart in a high contrast theme), each 28px high
 * with its number in the first 16px, medium weight, 6px corners, the lit one in the main button's colours inside a
 * ring of the page's accent, and Esc in the quiet ink at the right of the answer that declines; a high contrast theme
 * frames every answer and rings the one with the focus. The words on them are Codex's own (chat.js paintChoices).
 *
 * A Codex card that opens a link keeps its own side by side answers (codex-timeline.css): the shared rules leave out
 * `.cx-link`. The parts of a request card that a Codex card never has keep rules for the other pages only: the words
 * of the second of the three common answers, with its place and its arrow (chat.js putGrant, which a card of the
 * agent's own answers does not reach, and the arrow only with Claude Code's request card), the menu of places (only
 * Claude Code's request card opens it) and the deny message box (only an agent that takes a deny message has it, and
 * Codex takes none).
 *
 * On Claude Code and OpenCode pages the shared rules keep their specificity: `[data-agent]` weighs the same as
 * `[data-look="panel"]`, and `:not(.settled, .cx-link)` the same as `:not(.settled)`; no page but a Codex one
 * has `.cx-link`.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SRC = path.join(__dirname, '..', '..', 'src');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const NOT_CODEX = '[data-look="panel"]';

/* Every style rule in a sheet, including those inside @media and @container, as its selectors and its declarations. */
function rules(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const walk = (s) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const body = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(body);
      else out.push({ sels: head.split(/,\s*(?![^()]*\))/).map((x) => x.replace(/\s+/g, ' ').trim()), body });
      i = j;
    }
  };
  walk(text);
  return out;
}
const decl = (body, prop) => {
  const m = new RegExp('(?:^|;)\\s*' + prop.replace(/[-]/g, '\\-') + '\\s*:\\s*([^;]+)').exec(body);
  return m ? m[1].trim() : null;
};

/* A selector's weight [ids, classes and attributes and pseudo-classes, types and pseudo-elements]: :not(), :is() and
   :has() weigh as their heaviest argument, :where() nothing. Enough for the selectors of these sheets. */
function weight(sel) {
  const w = [0, 0, 0];
  const add = (x) => { for (let k = 0; k < 3; k++) w[k] += x[k]; };
  const heavier = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) >= 0 ? a : b;
  let i = 0;
  while (i < sel.length) {
    const c = sel[i];
    if (c === ':' && sel[i + 1] === ':') { i += 2; while (/[\w-]/.test(sel[i] || '')) i++; add([0, 0, 1]); continue; }
    if (c === ':') {
      let j = i + 1;
      while (/[\w-]/.test(sel[j] || '')) j++;
      const name = sel.slice(i + 1, j);
      if (sel[j] === '(') {
        let depth = 1, k = j + 1;
        while (k < sel.length && depth) { if (sel[k] === '(') depth++; else if (sel[k] === ')') depth--; k++; }
        const inner = sel.slice(j + 1, k - 1);
        if (['not', 'is', 'has'].includes(name)) add(inner.split(/,\s*(?![^()]*\))/).map((x) => weight(x.replace(/^\s*>\s*/, ''))).reduce(heavier));
        else if (name !== 'where') add([0, 1, 0]);
        i = k;
        continue;
      }
      add([0, 1, 0]);
      i = j;
      continue;
    }
    if (c === '#') { add([1, 0, 0]); i++; while (/[\w-]/.test(sel[i] || '')) i++; continue; }
    if (c === '.') { add([0, 1, 0]); i++; while (/[\w-]/.test(sel[i] || '')) i++; continue; }
    if (c === '[') { add([0, 1, 0]); i = sel.indexOf(']', i) + 1; continue; }
    if (/[a-zA-Z]/.test(c)) { add([0, 0, 1]); while (/[\w-]/.test(sel[i] || '')) i++; continue; }
    i++;
  }
  return w;
}

/* The rules of claude-look.css for a request card's answers themselves: not for the words, place and arrow of the
   second of the three common answers, not for the deny message box, not for a Claude Code page alone. */
const PARTS_NOT_ON_CODEX = /\.perm-words|\.perm-place|\.perm-more|allowSession|\.perm-deny-row|contenteditable|\[data-agent="Claude Code"\]/;
const answerRules = (css) => rules(css).flatMap((r) => r.sels.filter((s) => /\.permission\b/.test(s) && /\.perm-actions\b/.test(s)
  && !PARTS_NOT_ON_CODEX.test(s)).map((s) => ({ sel: s, body: r.body })));

test('claude-look.css draws a request card\'s answers on a Codex page too, except on a Codex card that opens a link', () => {
  const found = answerRules(read('claude-look.css'));
  assert.equal(found.length, 23, `the rules for the answers: ${found.map((x) => x.sel).join('\n')}`);
  for (const { sel } of found) {
    assert.ok(!sel.includes(NOT_CODEX), `leaves a Codex page out: ${sel}`);
    assert.match(sel, /^body(\.vscode-high-contrast)?\[data-agent\](:not\(\.vscode-high-contrast\))? \.permission:not\(\.settled, \.cx-link\) \.perm-actions/, sel);
  }
});

test('each shared rule for the answers weighs the same as its selector with [data-look="panel"] and :not(.settled)', () => {
  for (const { sel } of answerRules(read('claude-look.css'))) {
    const before = sel.replace(/^body\[data-agent\]/, `body${NOT_CODEX}`)
      .replace(/^body\.vscode-high-contrast\[data-agent\]/, `body.vscode-high-contrast${NOT_CODEX}`)
      .replace(':not(.settled, .cx-link)', ':not(.settled)');
    assert.notEqual(before, sel);
    assert.deepEqual(weight(sel), weight(before), sel);
  }
  assert.deepEqual(weight('body[data-agent] .permission:not(.settled, .cx-link) .perm-actions > button[data-decision]'), [0, 5, 2]);
});

test('the answers are drawn with the Claude Code panel\'s new look, on a Codex page too', () => {
  const all = rules(read('claude-look.css'));
  const body = (sel) => { const r = all.find((x) => x.sels.includes(sel)); assert.ok(r, sel); return r.body; };
  const P = 'body[data-agent] .permission:not(.settled, .cx-link) .perm-actions';
  assert.equal(decl(body(P), 'gap'), '4px');
  assert.equal(decl(body(P), 'margin-top'), '8px');
  assert.equal(decl(body('body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions'), 'gap'), '8px');
  const b = body(`${P} > button[data-decision]`);
  assert.equal(decl(b, 'padding'), '5px 8px');
  assert.equal(decl(b, 'border-radius'), '6px');
  assert.equal(decl(b, 'font-weight'), '500');
  assert.equal(decl(b, 'line-height'), 'calc(1em + 5px)');
  assert.equal(decl(b, 'color'), 'var(--at-ink-read)');
  assert.equal(decl(body(`${P} > button[data-decision]::before`), 'width'), '16px');
  assert.equal(decl(body(`${P} > button.primary[data-decision]`), 'box-shadow'), 'inset 0 0 0 1px var(--at-accent)');
  assert.equal(decl(body(`${P} > button[data-esc="Esc"]::after`), 'color'), 'var(--cc-quiet)');
  const hc = 'body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions';
  assert.equal(decl(body(`${hc} > button.primary[data-decision]`), '-webkit-text-stroke-width'), '.04em');
  assert.equal(decl(body(`${hc} > button[data-decision]:focus`), 'outline'), '2px solid var(--vscode-focusBorder)');
  assert.equal(decl(body('body[data-agent]:not(.vscode-high-contrast) .permission:not(.settled, .cx-link) .perm-actions > button[data-decision]:focus'), 'outline'), '1px solid var(--at-accent)');
});

test('a Codex page\'s request card has the tokens the answers are drawn with', () => {
  const tokens = rules(read('claude-look.css')).filter((r) => r.sels.includes('body[data-look="codex"] .permission'));
  assert.ok(tokens.length >= 1);
  const all = tokens.map((r) => r.body).join(';');
  for (const t of ['--cc-quiet', '--cc-control-border']) assert.ok(new RegExp(`${t}\\s*:`).test(all), t);
  /* The ink, fills and accent come from the page (chat.css), the main button's on a Codex page in Codex's colours. */
  const chat = chatText.style();
  for (const t of ['--at-ink-read', '--at-fill-hover', '--at-accent', '--at-hairline-strong', '--at-main-button-fill']) assert.ok(new RegExp(`${t}\\s*:`).test(chat), t);
  assert.ok(rules(chat).some((r) => r.sels.includes('body[data-look="codex"]:not(.vscode-high-contrast)') && decl(r.body, '--at-main-button-fill')));
});

test('a Codex card that opens a link keeps its own answers, side by side', () => {
  const own = rules(read('codex-timeline.css')).find((r) => r.sels.includes('body.cx-tl .permission.cx-link:not(.settled) .perm-actions > button'));
  assert.ok(own);
  assert.equal(decl(own.body, 'padding'), '4px 14px');
  assert.equal(decl(own.body, 'min-width'), '90px');
  for (const r of rules(read('claude-look.css'))) {
    for (const s of r.sels) {
      if (!/\.permission\b/.test(s) || !/\.perm-actions\b/.test(s) || s.includes(NOT_CODEX) || /\[data-agent="Claude Code"\]/.test(s)) continue;
      assert.ok(s.includes(':not(.settled, .cx-link)'), `reaches a Codex card that opens a link: ${s}`);
    }
  }
});

test('the parts a Codex card never has keep rules for the other pages only, and chat.js makes none of them on a Codex page', () => {
  const css = read('claude-look.css');
  const kept = rules(css).flatMap((r) => r.sels).filter((s) => (/\.permission\b/.test(s) && /\.perm-words|\.perm-place|\.perm-more|\.perm-deny-row/.test(s)) || /^body[^ ]* \.cc-place-(menu|item|check)/.test(s));
  assert.ok(kept.length >= 30, `${kept.length}`);
  for (const s of kept) assert.ok(s.includes(NOT_CODEX) || s.includes('[data-agent="Claude Code"]'), s);
  const js = chatText.script();
  /* Only the three common answers get these, not an agent's own answers. */
  assert.match(js, /if \(!entry\.choiceKey\) \{\s*const placesOf = hook\('answerPlaces'\);\s*entry\.places = /);
  assert.match(js, /const more = places\.length > 1 && RC \? el\('span', 'perm-more opens-places'\)/);
  /* Claude Code's request card, which opens the menu of places, on a Claude Code page alone. */
  assert.match(js, /const RC = AGENT === 'Claude Code' && window\.ClaudeRequestCard/);
  /* The deny message box, shown only for an agent that takes a deny message, Codex among them. */
  assert.match(js, /entry\.denyBox\.hidden = !open \|\| !caps\.denyMessage;/);
  const panel = fs.readFileSync(path.join(SRC, 'ui', 'chat-panel.js'), 'utf8');
  assert.match(panel, /const DENY_MESSAGE_ENGINES = new Set\(\['claude', 'opencode', 'codex', 'antigravity'\]\);/);
});

test('a Codex card\'s Deny shows Esc at its right, drawn by the shared rule', () => {
  const js = chatText.script();
  assert.match(js, /\|\| \(AGENT === 'Codex' \? \(entry\.decide \|\| \[\]\)\.find\(\(b\) => b\.dataset\.decision === 'decline'\) : null\);\s*if \(no && \(NEW_LOOK \|\| LOOK === 'codex'\)\) no\.dataset\.esc = 'Esc';/);
});
