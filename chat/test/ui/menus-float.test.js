// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The / and @ lists and the model menu float over the conversation, as the Claude Code panel's new look stands its
 * menus over its message box (media/chat.css, media/chat.js floatH, src/ui/chat-panel.js): out of the bottom bar's
 * flow, their bottom on the top of the box's panel, on every agent's page. The panel is the box, and on a Codex page
 * Work locally and the goal bar over it while they show (boxPanelTop). Opening one leaves the bar as high as it was,
 * so its fade does not grow under the menu and the conversation beside the menu stays in view. Each keeps the gap to
 * the panel, the width and the height of its own rules.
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
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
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

/* boxPanelTop of chat.js, run on `nodes` in the dock's order, the last being the box; a node is [class, shown]. */
function panelTopOf(nodes) {
  const from = PAGE.indexOf('  function boxPanelTop(box) {');
  assert.ok(from >= 0, 'chat.js has boxPanelTop');
  const to = PAGE.indexOf('\n  }\n', from) + 4;
  const fn = new Function(`${PAGE.slice(from, to)}\nreturn boxPanelTop;`)();
  const made = nodes.map(([cls, shown]) => ({ cls, classList: { contains: (c) => cls.split(' ').includes(c) }, getClientRects: () => (shown ? [{}] : []) }));
  made.forEach((n, i) => { n.previousElementSibling = made[i - 1] || null; });
  return fn(made[made.length - 1]).cls;
}

test("the top of the box's panel: the box, or on a Codex page Work locally and the goal bar over it while they show", () => {
  const box = ['composer', true];
  assert.equal(panelTopOf([['menu', false], ['model-menu', false], box]), 'composer', "a Claude Code or OpenCode page's box alone");
  assert.equal(panelTopOf([['plan-bar', true], ['model-menu', false], box]), 'composer', 'a bar over the menus is not part of the panel');
  assert.equal(panelTopOf([['model-menu', false], ['cx-where', true], box]), 'cx-where', 'Work locally joined to the box');
  assert.equal(panelTopOf([['model-menu', false], ['goal-bar', true], ['cx-where', true], box]), 'goal-bar', 'and the goal bar over it');
  assert.equal(panelTopOf([['model-menu', false], ['goal-bar', false], ['cx-where', true], box]), 'cx-where', 'a hidden goal bar left out');
  assert.equal(panelTopOf([['model-menu', false], ['goal-bar', true], ['cx-where', false], box]), 'goal-bar', 'the goal bar joined to the box with Work locally hidden');
  assert.equal(panelTopOf([['goal-bar', true], ['card', true], ['cx-where', true], box]), 'cx-where', 'a card over Work locally ends the panel');
});

test("chat.js keeps on the dock how high over its foot the box's panel starts, whenever the bottom bar is resized", () => {
  const at = PAGE.indexOf('  const floatH = () => {');
  const body = PAGE.slice(at, PAGE.indexOf('\n  };\n', at));
  assert.match(body, /if \(f\.height\) putVar\(dock, '--over-box', `\$\{dock\.getBoundingClientRect\(\)\.bottom - boxPanelTop\(form\)\.getBoundingClientRect\(\)\.top\}px`\);/);
  const sized = PAGE.slice(PAGE.indexOf('const sized = new ResizeObserver('), PAGE.indexOf('sized.observe(statusEl);'));
  assert.ok(sized.includes('floatH();') && sized.includes('sized.observe(bottom);'), 'floatH runs as the bar changes size');
});

test("the bar's dock is the box the menus are placed in", () => {
  assert.equal(ruleOf('#dock').position, 'relative', 'the dock places what it holds');
  const dock = PANEL.slice(PANEL.indexOf('<div id="dock">'), PANEL.indexOf('</form>'));
  const at = (id) => dock.indexOf(id);
  assert.ok(at('id="menu"') > 0 && at('id="modelMenu"') > 0, 'both menus are in the dock');
  assert.ok(at('id="menu"') < at('<form id="composer">') && at('id="modelMenu"') < at('<form id="composer">'), 'before the message box');
});

test("the / and @ lists and the model menu are out of the flow, their bottom on the top of the box's panel", () => {
  const both = ruleOf('#menu, #modelMenu');
  assert.equal(both.position, 'absolute');
  assert.equal(both.left, '0');
  assert.equal(both.bottom, 'var(--over-box, 100%)', "on the top of the box's panel, over the dock until chat.js has measured it");
  assert.equal(ruleOf('#menu').right, '0', 'the / and @ lists from the left end of the box to its right end, as wide as their own rules let them be');
  assert.equal(ruleOf('#modelMenu').right, undefined, 'the model menu as wide as its own rule, from the place chat.js gives it');
  const jump = Number(ruleOf('#toBottom')['z-index']);
  assert.ok(Number(both['z-index']) > jump, 'over the button that jumps to the latest message');
});

test("on every agent's page: no other rule puts either menu back in the flow or places it elsewhere", () => {
  const placing = [];
  for (const [file, css] of SHEETS) {
    for (const r of rules(css)) {
      /* A layer a menu draws of its own (::before, ::after) is not the menu. */
      const hits = r.selectors.filter((s) => !/::[\w-]+$/.test(s) && (subjectIs(s, 'menu') || subjectIs(s, 'modelMenu')));
      const placed = PLACING.filter((p) => p in r.decls);
      if (hits.length && placed.length) placing.push(`${file}: ${hits.join(', ')} { ${placed.join(', ')} }`);
    }
  }
  assert.deepEqual(placing, ['chat.css: #menu, #modelMenu { position, bottom, left }', 'chat.css: #menu { right }']);
});

test("each keeps the gap to the box's panel it had over it in the flow", () => {
  assert.equal(ruleOf('#menu')['margin-bottom'], '7px', 'the / and @ lists 7px over the box');
  assert.equal(ruleOf('#modelMenu')['margin-bottom'], '4px', "the model menu 4px over it on a Codex page");
  const cc = rules(LOOK).find((r) => r.selectors.join(', ') === 'body:not([data-agent="Codex"]) #modelMenu');
  assert.ok(cc, 'claude-look.css has the model menu of a Claude Code or OpenCode page');
  assert.equal(cc.decls['margin-bottom'], '8px', 'and 8px over it on a Claude Code or OpenCode page');
});
