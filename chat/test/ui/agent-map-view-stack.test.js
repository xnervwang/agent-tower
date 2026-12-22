// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the agent map view stands among the page's parts (media/agent-map-view.css, its wiring in media/chat.js): under
 * the bottom bar, so that what opens there (the map dialog its List button opens, the menus, the boxes) is over it and
 * takes the pointer; over the log and the welcome page, which stay in the layout and are made inert meanwhile, so that
 * nothing the page lays out from the log's size changes as the view comes and goes; with the rail, the outline and the
 * jump-to-latest button hidden, as the rail of a Claude Code page stands over the bottom bar; and with the bottom bar's
 * strip that fades the log out on the page's ground, so that the log does not show through it. The window step
 * agent-map-view, and the older steps that open the map dialog through the view, click what these rules leave on top.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
/* Comments taken out, since one may name a selector a rule elsewhere keys on. */
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const VIEW = bare(read('media', 'agent-map-view.css'));
const COMPOSER = bare(read('media', 'chat-composer.css'));
const PAGE_CSS = bare(chatText.style());
const PANEL_LOOK = bare(read('media', 'claude-menu-look.css'));
const PAGE = chatText.script();

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every top-level rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...css.matchAll(new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among the declarations `body`, the last one where it is declared again, or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].replace(/\s+/g, ' ').trim() : null;
}

test('the map view stands over the log and under the bottom bar, whose map dialog, menus and boxes open over it', () => {
  const view = Number(value(rule(VIEW, '#mapView'), 'z-index'));
  const bottom = Number(value(rule(COMPOSER, '#bottom'), 'z-index'));
  assert.ok(Number.isInteger(view) && view > 0, `the view has a z-index of its own: ${view}`);
  assert.ok(Number.isInteger(bottom), `the bottom bar has a z-index: ${bottom}`);
  assert.ok(view < bottom, `the view (${view}) is under the bottom bar (${bottom})`);
  assert.equal(value(rule(VIEW, '#mapView'), 'position'), 'absolute');
  assert.equal(value(rule(VIEW, '#mapView'), 'inset'), '0');
  assert.ok(value(rule(VIEW, '#mapView'), 'background'), 'the view has a ground of its own, which covers the log');
});

test('while the view shows, the rail, the outline and the jump-to-latest button are hidden, and the log and the welcome page stay in the layout', () => {
  const hidden = rule(VIEW, 'body.map-view #rail,\nbody.map-view #outline,\nbody.map-view #toBottom');
  assert.equal(value(hidden, 'visibility'), 'hidden !important');
  assert.equal(value(hidden, 'display'), null, 'they keep their room, so that nothing is laid out again');
  /* No rule anywhere in the page takes the log or the welcome page out of the layout for the view. */
  for (const id of ['log', 'welcome']) {
    const m = [...PAGE_CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)].find(([, sel, body]) =>
      sel.split(',').some((s) => /body\.map-view\b/.test(s) && new RegExp(`#${id}\\b`).test(s)) && /display:\s*none/.test(body));
    assert.equal(m, undefined, `#${id} is not display: none in the view: ${m && m[1].trim()}`);
  }
  /* The bottom bar's strip where it fades the log out takes the page's ground, so that the log does not show through
     it under the view's bottom edge. */
  assert.equal(value(rule(VIEW, 'body.map-view #bottom'), 'background'), 'var(--page-bg, var(--vscode-editor-background)) !important');
  /* The rail of a Claude Code page stands over the bottom bar, so over the view too, unless hidden. */
  const ccRail = Number(value(rule(PANEL_LOOK, 'body[data-look="panel"] #rail'), 'z-index'));
  const view = Number(value(rule(VIEW, '#mapView'), 'z-index'));
  assert.ok(ccRail > view, `the rule that hides the rail is needed: the panel look's rail (${ccRail}) is over the view (${view})`);
});

test('while the view shows, the log, the welcome page, the rail and the outline under it are inert', () => {
  const m = PAGE.match(/for \(const id of \[([^\]]*)\]\) \{ const n = \$\(id\); if \(n\) n\.inert = on; \}/);
  assert.ok(m, 'chat.js makes the parts under the view inert as it turns the view on, and back as it turns it off');
  assert.deepEqual(m[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort(), ['log', 'outline', 'rail', 'welcome']);
});
