// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The log's part of the page (#middle in media/chat.css) is not a stacking context: the rail inside it stands over
 * the bottom bar outside it (claude-menu-look.css gives the rail a z-index over #bottom's), so a list or menu opened
 * over the message box goes under the rail where the two meet, as in Claude Code's panel. Layout or paint containment
 * on #middle, or a property that starts a stacking context there, would put everything inside it, the rail too, under
 * the bar. The window step claude-menu-words reads which of the two is drawn on top.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CHAT_CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const MENU_CSS = fs.readFileSync(path.join(MEDIA, 'claude-menu-look.css'), 'utf8');

/* The declarations of every rule whose selector list has `selector` as one of its selectors, comments dropped. */
function declsOf(css, selector) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    const sels = m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' '));
    if (!sels.includes(selector)) continue;
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out.push([d.slice(0, i).trim(), d.slice(i + 1).trim()]);
    }
  }
  return out;
}

test('#middle has no layout or paint containment and nothing else that makes it a stacking context', () => {
  const decls = declsOf(CHAT_CSS, '#middle');
  assert.ok(decls.length > 0, 'chat.css has a #middle rule');
  for (const [prop, value] of decls) {
    if (prop === 'contain') {
      assert.doesNotMatch(value, /\b(layout|paint|strict|content)\b/, `#middle contain: ${value}`);
    }
    assert.ok(!['z-index', 'isolation', 'transform', 'filter', 'opacity', 'will-change', 'mix-blend-mode', 'backdrop-filter', 'perspective', 'clip-path', 'mask', 'container-type', 'container'].includes(prop),
      `#middle sets ${prop}: ${value}`);
  }
});

test('the rail of a Claude Code or OpenCode page stands over the bottom bar', () => {
  const rail = declsOf(MENU_CSS, 'body:not([data-agent="Codex"]) #rail').find(([p]) => p === 'z-index');
  const bar = declsOf(CHAT_CSS, '#bottom').find(([p]) => p === 'z-index');
  assert.ok(rail && bar, 'both have a z-index');
  assert.ok(Number(rail[1]) > Number(bar[1]), `rail ${rail[1]} over bar ${bar[1]}`);
});
