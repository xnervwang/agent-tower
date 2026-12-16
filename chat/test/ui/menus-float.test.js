// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The / and @ lists and the model menu float over the conversation, as the Claude Code panel's new look stands its
 * menus over its message box (media/chat.css, src/ui/chat-panel.js): out of the bottom bar's flow, their bottom on the
 * box's top through the box's anchor name, on every agent's page. Opening one leaves the bar as high as it was, so its
 * fade does not grow under the menu and the conversation beside the menu stays in view. Each keeps the gap to the box,
 * the width and the height of its own rules.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(MEDIA, 'claude-look.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const SHEETS = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css')).map((f) => [f, fs.readFileSync(path.join(MEDIA, f), 'utf8')]);

/* Every rule of `css` outside at-rules' own lines: { selectors, decls } with the comments taken out. */
function rules(css) {
  const out = [];
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(bare))) {
    const head = m[1].trim();
    if (head.startsWith('@')) continue;
    const decls = Object.fromEntries(m[2].split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
      const i = d.indexOf(':');
      return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
    }));
    out.push({ selectors: head.split(',').map((s) => s.trim()), decls });
  }
  return out;
}
/* The declarations of the rules of chat.css whose selector list is exactly `head`, the later ones over the earlier. */
function ruleOf(head) {
  const hit = rules(CSS).filter((r) => r.selectors.join(', ') === head);
  assert.ok(hit.length, `chat.css has a rule for ${head}`);
  return Object.assign({}, ...hit.map((r) => r.decls));
}
/* Whether the last compound of `selector` is the element with id `id`. */
const subjectIs = (selector, id) => new RegExp(`(^|[\\s>+~])[^\\s>+~]*#${id}(?![\\w-])[^\\s>+~]*$`).test(selector);
const PLACING = ['position', 'top', 'bottom', 'left', 'right', 'inset', 'inset-block', 'inset-inline', 'float'];

test("the message box is the menus' anchor, and the bar's dock the box they are placed in", () => {
  const box = rules(CSS).filter((r) => r.selectors.length === 1 && r.selectors[0] === '#composer');
  assert.ok(box.some((r) => r.decls['anchor-name'] === '--at-composer'), 'the box names itself --at-composer');
  const named = SHEETS.flatMap(([f, css]) => rules(css).filter((r) => r.decls['anchor-name'] && r.decls['anchor-name'].includes('--at-composer')).map((r) => `${f}: ${r.selectors.join(', ')}`));
  assert.deepEqual(named, ['chat.css: #composer'], 'and nothing else takes the name');
  assert.equal(ruleOf('#dock').position, 'relative', 'the dock places what it holds');
  const dock = PANEL.slice(PANEL.indexOf('<div id="dock">'), PANEL.indexOf('</form>'));
  const at = (id) => dock.indexOf(id);
  assert.ok(at('id="menu"') > 0 && at('id="modelMenu"') > 0, 'both menus are in the dock');
  assert.ok(at('id="menu"') < at('<form id="composer">') && at('id="modelMenu"') < at('<form id="composer">'), 'before the message box');
});

test('the / and @ lists and the model menu are out of the flow, their bottom on the top of the message box', () => {
  const both = ruleOf('#menu, #modelMenu');
  assert.equal(both.position, 'absolute');
  assert.equal(both.left, '0');
  assert.equal(both.bottom, 'anchor(--at-composer top, 100%)', 'on the top of the box, over the dock where no box is found');
  assert.equal(ruleOf('#menu').right, '0', 'the / and @ lists from the left end of the box to its right end, as wide as their own rules let them be');
  assert.equal(ruleOf('#modelMenu').right, undefined, 'the model menu as wide as its own rule, from the place chat.js gives it');
  const jump = Number(ruleOf('#toBottom')['z-index']);
  assert.ok(Number(both['z-index']) > jump, 'over the button that jumps to the latest message');
});

test("on every agent's page: no other rule puts either menu back in the flow or places it elsewhere", () => {
  const placing = [];
  for (const [file, css] of SHEETS) {
    for (const r of rules(css)) {
      const hits = r.selectors.filter((s) => subjectIs(s, 'menu') || subjectIs(s, 'modelMenu'));
      const placed = PLACING.filter((p) => p in r.decls);
      if (hits.length && placed.length) placing.push(`${file}: ${hits.join(', ')} { ${placed.join(', ')} }`);
    }
  }
  assert.deepEqual(placing, ['chat.css: #menu, #modelMenu { position, bottom, left }', 'chat.css: #menu { right }']);
});

test('each keeps the gap to the box it had over the box in the flow', () => {
  assert.equal(ruleOf('#menu')['margin-bottom'], '7px', 'the / and @ lists 7px over the box');
  assert.equal(ruleOf('#modelMenu')['margin-bottom'], '4px', "the model menu 4px over it on a Codex page");
  const cc = rules(LOOK).find((r) => r.selectors.join(', ') === 'body:not([data-agent="Codex"]) #modelMenu');
  assert.ok(cc, 'claude-look.css has the model menu of a Claude Code or OpenCode page');
  assert.equal(cc.decls['margin-bottom'], '8px', 'and 8px over it on a Claude Code or OpenCode page');
});
