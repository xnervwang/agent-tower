// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The look of a long paste's card over a Codex page's message box (media/codex-messages.css), as Codex's own panel
 * draws its attachment card: 6px around and 24px kept on the right for the ×, the icon in a 40px rounded square,
 * the first words in the page's own size and colour cut at 144px, Show in text field in small grey type, and a
 * 16px round × in the top right corner that shows only while the pointer or the focus is on the card. The chip a
 * sent message carries for a paste is the page's own chip of a file (sentPaste), which none of these rules reaches.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-messages.css'), 'utf8');

/* The declarations of every top-level rule whose selector list holds `sel` exactly, merged in source order; rules
   inside an @media block are left out. */
function decls(sel) {
  const out = {};
  const body = CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(body))) {
    const sels = m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' '));
    if (!sels.includes(sel)) continue;
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
  }
  return out;
}

const CARD = 'body[data-agent="Codex"] #attachments .att-card.att-paste';

test('the message box\'s paste card is 6px around with 24px kept for the ×, 10px gaps and 13px type, at most 256px wide', () => {
  const c = decls(CARD);
  assert.equal(c.padding, '6px 24px 6px 6px');
  assert.equal(c.gap, '10px');
  assert.equal(c['font-size'], '13px');
  assert.equal(c['line-height'], '19.5px');
  assert.equal(c['max-width'], '256px');
  assert.equal(c.position, 'relative');
  assert.equal(c['border-radius'], '10px');
  assert.match(c.border || '', /^1px solid /);
});

test('its icon sits in a 40px rounded square with a 24px glyph, its title is the page\'s size and colour cut at 144px', () => {
  const i = decls(`${CARD} > .codicon`);
  assert.equal(i.width, '40px');
  assert.equal(i.height, '40px');
  assert.equal(i.display, 'flex');
  assert.equal(i['align-items'], 'center');
  assert.equal(i['justify-content'], 'center');
  assert.equal(i['font-size'], '24px');
  assert.ok(i.background && i['border-radius'], 'the square has a fill and round corners');
  const t = decls('body[data-agent="Codex"] #attachments .att-paste .att-name');
  assert.equal(t['max-width'], '144px');
  assert.equal(t['font-size'], 'inherit');
  assert.equal(t['font-weight'], '500');
  assert.equal(t.color, 'var(--vscode-foreground)');
  const s = decls('body[data-agent="Codex"] #attachments .att-paste .cx-paste-show');
  assert.equal(s['font-size'], '12px');
  assert.match(s.color || '', /descriptionForeground/);
});

test('its × is a 16px round button in the top right corner, hidden until the pointer or the focus is on the card', () => {
  const x = decls('body[data-agent="Codex"] #attachments .att-paste .att-remove');
  assert.equal(x.position, 'absolute');
  assert.equal(x.top, '4px');
  assert.equal(x.right, '4px');
  assert.equal(x.width, '16px');
  assert.equal(x.height, '16px');
  assert.equal(x['border-radius'], '50%');
  assert.equal(x.opacity, '0');
  assert.equal(decls(`${CARD}:hover .att-remove`).opacity, '1');
  assert.equal(decls(`${CARD}:focus-within .att-remove`).opacity, '1');
  assert.match(CSS, /@media \(hover: none\) \{\s*body\[data-agent="Codex"\] #attachments \.att-paste \.att-remove \{\s*opacity: 1;/);
});

test('the chip a sent message carries is the page\'s own: none of the message box\'s card rules reaches it', () => {
  const body = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of body.matchAll(/([^{}]+)\{/g)) {
    for (const s of m[1].split(',').map((v) => v.trim())) {
      if (/#attachments\b/.test(s) && /att-paste/.test(s)) assert.ok(!/\.msg\b|cx-sent-paste/.test(s), s);
    }
  }
  assert.ok(!/cx-sent-paste/.test(body), 'no rule of its own on the message');
});
