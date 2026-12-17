// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Export session's marks and answers as the Claude Code panel's new look draws them (media/claude-export.js,
 * claude-export.css, claude-look.css): the check before "Copied to clipboard" and the close button's cross drawn in
 * lines, the check in Claude's success green; the ring round the answer with the focus in the page's accent with
 * nothing showing through it; the main answer's edge taking its hover colour under the pointer; and in a high contrast
 * theme a 2px ring, the accent for the edge under the pointer and the main answer's hover fill. None of the rules
 * reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const E = require('../../media/claude-export.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const { topLevel } = require('./css-rules');
const SHELL_ROW = /^(:root\S* )?body\S*\[data-agent=\"Codex\"\]\S* (\.tool\.cc-shell|\.permission)$/;

/* The declarations of every rule in `css` by its exact selector (comments left out), later rules over earlier. */
function rules(css) {
  const out = new Map();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    const head = m[1].trim().replace(/\s+/g, ' ');
    /* On a Codex page the shell call row sets the page's tokens on itself (claude-shell-frame.test.js tests those). */
    const sel = topLevel(head).map((s) => s.trim()).filter((s) => !SHELL_ROW.test(s)).join(', ');
    if (!sel) continue;
    const decl = out.get(sel) || {};
    for (const part of m[2].split(';')) {
      const at = part.indexOf(':');
      if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
    }
    out.set(sel, decl);
  }
  return out;
}
const decl = (css, sel) => {
  const d = rules(css).get(sel);
  assert.ok(d, `a rule for ${sel}`);
  return d;
};

/* Just enough of a page for the dialog to open on, with SVG elements. */
function page() {
  class Node {
    constructor(tag, ns) { this.tagName = tag; this.namespaceURI = ns || null; this.className = ''; this.kids = []; this.attrs = {}; this.on = {}; this.text = ''; this.hidden = false; }
    get textContent() { return this.text + this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
    set textContent(v) { this.kids = []; this.text = String(v); }
    append(...ns) { for (const n of ns) { if (typeof n === 'object') n.parent = this; this.kids.push(n); } }
    replaceChildren(...ns) { this.kids = []; this.text = ''; this.append(...ns); }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(t, fn) { (this.on[t] = this.on[t] || []).push(fn); }
    remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); }
    focus() {}
    find(cls) {
      for (const k of this.kids) {
        if (typeof k !== 'object') continue;
        if (k.className.split(' ').includes(cls)) return k;
        const deep = k.find(cls);
        if (deep) return deep;
      }
      return null;
    }
  }
  const doc = { body: new Node('body'), addEventListener() {}, removeEventListener() {}, createElementNS: (ns, tag) => new Node(tag, ns) };
  const el = (tag, cls, text) => { const n = new Node(tag); if (cls) n.className = cls; if (text != null) n.text = text; return n; };
  const posted = [];
  const was = global.document;
  global.document = doc;
  const ex = E.create({ api: { postMessage: (m) => posted.push(m) }, el, input: el('textarea'), items: () => [{ kind: 'user', text: 'hi' }], head: () => ({}), now: () => 0 });
  return { doc, ex, posted, done: () => { global.document = was; } };
}

/* The points of an SVG path made only of moves and straight lines, as lists of [x, y] for each move. */
function strokes(d) {
  const out = [];
  for (const part of d.trim().split(/(?=M)/)) {
    const nums = part.slice(1).trim().split(/[\s,]+/).map(Number);
    assert.ok(nums.length >= 4 && nums.length % 2 === 0 && nums.every(Number.isFinite), `only numbers after M in ${part}`);
    const pts = [];
    for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    out.push(pts);
  }
  return out;
}

test('the close button holds a cross drawn in lines, not the icon font, and the check after a copy is drawn the same way', () => {
  const p = page();
  try {
    p.ex.onMessage({ type: 'claudeExportOpen' });
    const box = p.doc.body.find('cl-export-box');
    const x = box.find('cl-icon-btn');
    const cross = x.kids[0];
    assert.equal(cross.tagName, 'svg');
    assert.equal(cross.namespaceURI, 'http://www.w3.org/2000/svg');
    assert.deepEqual(cross.className.split(' '), ['cl-sign', 'cl-sign-close']);
    assert.equal(cross.getAttribute('viewBox'), '0 0 16 16');
    assert.equal(cross.getAttribute('aria-hidden'), 'true', 'the button has its own name, Close');
    assert.equal(x.getAttribute('aria-label'), 'Close');
    assert.equal(box.find('codicon'), null, 'no glyph of the icon font anywhere in the dialog');
    /* Two strokes corner to corner, 3.625 units in from each edge of the square. */
    const lines = strokes(cross.kids[0].getAttribute('d'));
    assert.deepEqual(lines, [[[3.625, 3.625], [12.375, 12.375]], [[12.375, 3.625], [3.625, 12.375]]]);
    const copy = box.find('cl-export-actions').kids[0];
    copy.on.click[0]();
    const ask = p.posted.pop();
    p.ex.onMessage({ type: 'claudeExportDone', seq: ask.seq, op: 'copy', ok: true });
    const status = box.find('cl-export-status');
    const check = status.kids[0];
    assert.equal(check.tagName, 'svg');
    assert.deepEqual(check.className.split(' '), ['cl-sign', 'cl-sign-check']);
    assert.equal(check.getAttribute('viewBox'), '0 0 16 16');
    assert.equal(status.kids[1], 'Copied to clipboard', 'the words right after the check');
    /* One stroke down to the bottom of the check and up to its top right. */
    const [tick] = strokes(check.kids[0].getAttribute('d'));
    assert.equal(tick.length, 3);
    assert.ok(tick[1][1] > tick[0][1] && tick[1][1] > tick[2][1], 'the middle point is the lowest');
    assert.ok(tick[0][0] < tick[1][0] && tick[1][0] < tick[2][0], 'left to right');
    assert.deepEqual(tick, [[2.625, 8], [6.75, 12.375], [13.375, 3.625]]);
    copy.on.click[0]();
    p.ex.onMessage({ type: 'claudeExportDone', seq: p.posted.pop().seq, op: 'copy', ok: false });
    assert.equal(status.find('cl-sign'), null, 'no check when the copy failed');
  } finally {
    p.done();
  }
});

test('a mark is the panel icon size, stroked 1.25 of its 16 units with round ends in the colour of the words; the check in Claude\'s green', () => {
  const ex = read('claude-export.css');
  const sign = decl(read('claude-look.css'), 'body:not([data-agent="Codex"]) .cl-sign');
  assert.equal(sign.width, 'var(--cc-icon)');
  assert.equal(sign.height, 'var(--cc-icon)');
  assert.equal(sign.fill, 'none');
  assert.equal(sign.stroke, 'currentColor');
  assert.equal(sign['stroke-width'], '1.25');
  assert.equal(sign['stroke-linecap'], 'round');
  assert.equal(sign['stroke-linejoin'], 'round');
  const check = decl(ex, '.cl-export-status > .cl-sign-check');
  assert.equal(check.color, 'var(--cc-success-mark)');
  assert.equal(check.margin, 'round(.5lh - var(--cc-icon, 16px) / 2, 1px) 4px 0 -1px', 'half the line less half the mark down, 1px left, 4px before the words');
  assert.equal(check['vertical-align'], 'top');
  const status = decl(ex, '.cl-export-status');
  assert.equal(status.display, undefined, 'the status line is a line of words, the check in it, not a row of boxes');
  assert.equal(status['line-height'], '1.5');
});

test("the tokens for the marks and the answers are the panel's: icon size, success green, opaque accent, high contrast hover", () => {
  const look = read('claude-look.css');
  const base = decl(look, 'body:not([data-agent="Codex"])');
  assert.equal(base['--cc-icon'], 'clamp(16px, round(down, var(--vscode-chat-font-size, 13px) + 3px, 2px), 20px)');
  assert.equal(base['--cc-theme-accent'], 'oklab(from var(--at-accent) l a b / 1)', 'the accent with no see-through left');
  assert.equal(base['--cc-success-mark'], '#5fb983');
  assert.equal(decl(look, 'body.vscode-light:not([data-agent="Codex"])')['--cc-success-mark'], '#2b9459');
  const hc = decl(look, 'body.vscode-high-contrast:not([data-agent="Codex"])');
  assert.equal(hc['--cc-main-hover'], 'color-mix(in srgb, var(--cc-main-text) 14%, var(--cc-main-fill))');
  const hcl = decl(look, 'body.vscode-high-contrast-light:not([data-agent="Codex"])');
  assert.equal(hcl['--cc-main-hover'], 'color-mix(in srgb, var(--vscode-button-foreground) 12%, var(--vscode-button-background))');
  assert.equal(hcl['--cc-success-mark'], '#1f7a47');
  /* The light high contrast rule comes after the one for both high contrast themes, which the light one also has. */
  assert.ok(look.indexOf('body.vscode-high-contrast-light:not([data-agent="Codex"]) {') > look.indexOf('body.vscode-high-contrast:not([data-agent="Codex"]) {'));
  /* The accent the opaque one is made from: the focus colour held to a lightness the panel's is held to. */
  const chat = read('chat.css');
  assert.match(chat, /\n {2}--at-accent: oklab\(from var\(--vscode-focusBorder, var\(--vscode-button-background\)\) clamp\(0\.64, l, 0\.8\) a b \/ var\(--at-accent-alpha\)\);/);
  assert.match(chat, /\n {2}--at-accent: oklab\(from var\(--vscode-focusBorder, var\(--vscode-button-background\)\) clamp\(0\.4, l, 0\.56\) a b \/ var\(--at-accent-alpha\)\);/);
});

test("a dialog's answers: the focus ring in the opaque accent, the main one's edge in its hover colour; 2px and accent edges in high contrast", () => {
  const look = read('claude-look.css');
  const answers = ':is(.cl-export-actions, .cl-switch-choices) > button';
  const focus = decl(look, `body:not([data-agent="Codex"]) .cl-cover ${answers}:focus`);
  assert.equal(focus.outline, '1px solid var(--cc-theme-accent)');
  assert.equal(focus['outline-offset'], '1px');
  const hover = decl(look, `body:not(.vscode-high-contrast):not([data-agent="Codex"]) .cl-cover ${answers}.primary:hover:not(:disabled)`);
  assert.equal(hover['box-shadow'], 'inset 0 0 0 1px var(--at-main-button-hover)', 'the edge takes the hover fill');
  const hc = 'body.vscode-high-contrast:not([data-agent="Codex"]) .cl-cover';
  assert.equal(decl(look, hc)['--at-main-button-hover'], 'var(--cc-main-hover)');
  assert.equal(decl(look, `${hc} ${answers}:focus-visible`)['outline-width'], '2px');
  assert.equal(decl(look, `${hc} ${answers}:hover:not(:disabled)`)['box-shadow'], 'inset 0 0 0 1px var(--cc-theme-accent)');
  assert.equal(decl(look, `${hc} ${answers}:not(.primary):hover:not(:disabled)`).background, 'var(--at-quiet-button-fill)', 'the other answer is not filled under the pointer');
  /* The edge at rest stays the theme's button edge. */
  assert.equal(decl(look, `body:not([data-agent="Codex"]) .cl-cover ${answers.replace('> button', '> button.primary')}`)['box-shadow'], 'inset 0 0 0 1px var(--cc-main-button-border)');
});

test('none of these rules reaches a Codex page', () => {
  const look = read('claude-look.css');
  for (const [sel] of rules(look)) {
    if (!/cl-sign(?![\w-])|cl-sign-|cc-icon|cc-theme-accent|cc-success-mark|cc-main-hover|cl-export-actions|cl-switch-choices/.test(sel + JSON.stringify(rules(look).get(sel)))) continue;
    for (const one of sel.split(/,(?![^(]*\))/)) assert.match(one, /:not\(\[data-agent="Codex"\]\)/, one);
  }
  /* Export session is created on a Claude Code page only, so its own sheet's marks are on no Codex page either. */
  assert.match(read('chat.js'), /const EX = AGENT === 'Claude Code' && window\.ClaudeExport \? window\.ClaudeExport\.create\(/);
});
