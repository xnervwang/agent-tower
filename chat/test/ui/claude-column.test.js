// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The column of a Claude Code or OpenCode page as wide as the Claude Code panel's new look draws its own
 * (media/claude-row-look.css): its --chat-margin, max(16px, half of what is left of 1280px), at both sides of the log,
 * the log's scrollbar counted in the right one; the pinned message and the find bar over the same column; an open
 * request as wide as the message box. While the rail can show, the right side keeps at least the rail's room, 35px
 * beside the scrollbar, and the rail stands at the scrollbar's left and 4px over the topmost open request; where it has
 * no room there it is hidden while the request waits. The declarations are worked out here for pages of the widths the
 * panel was measured at and held against its readings.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = 'body:not([data-agent="Codex"])';
const OFF = `${PAGE}[data-off~="conversationNavigation"]`;

/* Each rule of a sheet: its selectors and its declarations as a map. */
function rules(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    out.push({ selectors: m[1].trim().split(/,\s*(?![^()]*\))/).map((x) => x.trim()), decls });
  }
  return out;
}
const SHEET_RULES = rules(SHEET);
function decls(selector) {
  const r = SHEET_RULES.find((x) => x.selectors.includes(selector));
  assert.ok(r, `a rule for ${selector}`);
  return r.decls;
}

/* The length a declaration's value comes to, in pixels: `pct` is what 100% is there, `vars` the custom properties. */
function length(value, pct, vars) {
  let e = value;
  for (let i = 0; i < 20 && e.includes('var('); i++) {
    e = e.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (m, name, fallback) => {
      if (Object.prototype.hasOwnProperty.call(vars, name)) return vars[name];
      if (fallback !== undefined) return fallback;
      throw new Error(`${name} is not set`);
    });
  }
  const js = e.replace(/calc\(/g, '(').replace(/max\(/g, 'Math.max(').replace(/min\(/g, 'Math.min(')
    .replace(/(\d+(?:\.\d+)?)%/g, `(${pct} * $1 / 100)`).replace(/(\d+(?:\.\d+)?)px/g, '$1');
  assert.match(js, /^[\d\s.+\-*/(),]*(Math\.(max|min)[\d\s.+\-*/(),]*)*$/, `a length: ${value}`);
  return Function(`return (${js});`)();
}

/* The page's custom properties for the column, as the sheets set them: navigation on or off, the scrollbar `sb` wide. */
function varsOf({ nav, sb }) {
  const dock = CHAT_CSS.match(/\nbody \{\n\s*--dock: (\d+px);/);
  assert.ok(dock, "chat.css sets every agent's page's --dock");
  const page = decls(PAGE);
  return { '--dock': dock[1], '--chat-edge': page['--chat-edge'], '--rail-room': nav ? page['--rail-room'] : decls(OFF)['--rail-room'], '--sb': `${sb}px` };
}

/* The Claude Code panel's new look (2.1.347, Dark 2026, Linux, its standing scrollbar 10px wide), measured in an
   editor tab of each width: its transcript's column (left and right edge) and its message box, which an open request
   is as wide as. */
const PANEL = {
  463: { column: [16, 447], box: [16, 447] },
  800: { column: [16, 784], box: [16, 784] },
  1280: { column: [16, 1264], box: [16, 1264] },
  1542: { column: [131, 1411], box: [131, 1411] },
  1920: { column: [320, 1600], box: [320, 1600] },
};
/* The rail's room beside the scrollbar, as measured on the panel with a rail beside it: the panel's
   column ends 45px from the right of a 463px page, the 10px scrollbar among them. */
const RAIL_ROOM = 35;
const PLUS_RAIL = { 463: [16, 418] };

/* What the sheet makes of a page `W` wide: the log's column, the request's edges, the pinned message's and the find
   bar's. */
function laidOut(W, opts) {
  const vars = varsOf(opts);
  const log = decls(`${PAGE} #log`);
  const left = length(log['padding-left'], W, vars);
  const right = length(log['padding-right'], W, vars) + opts.sb;
  const column = [left, W - right];
  const ask = length(vars['--ask-w'] || decls(PAGE)['--ask-w'], column[1] - column[0], vars);
  const pin = decls(`${PAGE} #pinned`);
  const find = decls(`${PAGE} #claudeFind`);
  return {
    column,
    card: [column[0], column[0] + ask],
    pinned: [length(pin.left, W, vars), W - length(pin.right, W, vars)],
    find: [length(find['padding-left'], W, vars), W - length(find['padding-right'], W, vars)],
  };
}

test('the column is set on the log, the pinned message and the find bar of a Claude Code or OpenCode page, and the rail\'s room is 35px beside the scrollbar while it can show', () => {
  const page = decls(PAGE);
  assert.equal(page['--chat-edge'], '16px');
  assert.equal(page['--rail-room'], 'calc(35px + var(--sb, 0px))', 'the rail\'s 35px beside the scrollbar');
  assert.equal(decls(OFF)['--rail-room'], '0px', 'with agentTower.chat.conversationNavigation off');
  const margin = 'max(var(--chat-edge), calc((100% - var(--dock)) / 2))';
  const right = 'max(var(--chat-edge), calc((100% - var(--dock)) / 2), var(--rail-room))';
  assert.equal(decls(`${PAGE} #log`)['padding-left'], margin);
  assert.equal(decls(`${PAGE} #log`)['padding-right'], `max(0px, calc(${right} - var(--sb, 0px)))`, 'the scrollbar counted in the right margin');
  assert.deepEqual([decls(`${PAGE} #pinned`).left, decls(`${PAGE} #pinned`).right], [margin, right]);
  assert.deepEqual([decls(`${PAGE} #claudeFind`)['padding-left'], decls(`${PAGE} #claudeFind`)['padding-right']], [margin, right]);
  assert.equal(page['--ask-w'], 'min(var(--dock), calc(100% + max(0px, var(--rail-room) - var(--chat-edge))))');
});

for (const W of Object.keys(PANEL).map(Number)) {
  test(`a page ${W}px wide with the rail off has the panel's column, its rows, the pinned message and the find bar on it, and an open request as wide as the message box`, () => {
    for (const sb of [10, 0]) {
      const v = laidOut(W, { nav: false, sb });
      assert.deepEqual(v.column, PANEL[W].column, `the log's column, a scrollbar ${sb}px wide`);
      assert.deepEqual(v.pinned, PANEL[W].column, 'the pinned message');
      assert.deepEqual(v.find, PANEL[W].column, 'the find bar');
      assert.deepEqual(v.card, PANEL[W].box, 'an open request over the message box');
    }
  });
  test(`a page ${W}px wide with the rail keeps the rail's room at the right only where the panel's margin is narrower`, () => {
    const margin = PANEL[W].column[0];
    for (const sb of [10, 0]) {
      const end = W - Math.max(margin, RAIL_ROOM + sb);
      const v = laidOut(W, { nav: true, sb });
      assert.deepEqual(v.column, [margin, end], `the log's column, a scrollbar ${sb}px wide`);
      assert.deepEqual(v.pinned, [margin, end], 'the pinned message');
      assert.deepEqual(v.find, [margin, end], 'the find bar');
      assert.deepEqual(v.card, PANEL[W].box, 'an open request still over the message box');
    }
    if (margin >= RAIL_ROOM + 10) assert.deepEqual(laidOut(W, { nav: true, sb: 10 }).column, PANEL[W].column, 'the panel\'s own column');
    if (PLUS_RAIL[W]) assert.deepEqual(laidOut(W, { nav: true, sb: 10 }).column, PLUS_RAIL[W], 'the column the panel keeps beside a rail');
  });
}

test('in the pages between 1312 and 1370 pixels, whose margin is wider than 16px but narrower than the rail\'s room and a 10px scrollbar, an open request is still as wide as the message box', () => {
  for (const W of [1312, 1320, 1331, 1349, 1350, 1360, 1369]) {
    const margin = (W - 1280) / 2;
    const v = laidOut(W, { nav: true, sb: 10 });
    assert.deepEqual(v.column, [margin, W - RAIL_ROOM - 10]);
    assert.deepEqual(v.card, [margin, margin + 1280]);
  }
});

/* ---- the rail beside the scrollbar and over an open request (rail-over.js) ---- */

/* The declarations the sheet gives exactly `selector`, a later rule winning over an earlier one. */
function declsAll(selector) {
  const found = SHEET_RULES.filter((x) => x.selectors.includes(selector));
  assert.ok(found.length, `a rule for ${selector}`);
  return Object.assign({}, ...found.map((x) => x.decls));
}
/* The rail's buttons' width (chat.css .rail-btn). */
const RAIL_W = Number((CHAT_CSS.match(/\n\.rail-btn \{[^}]*\n\s*width: (\d+)px;/) || [])[1]);
const RAIL_H = 166;

test('the rail stands at the scrollbar\'s left, so that it covers no part of the scrollbar, and ends 8px from the log\'s column', () => {
  assert.equal(RAIL_W, 27, 'chat.css gives the rail\'s buttons their width');
  assert.equal(declsAll(`${PAGE} #rail`).right, 'var(--sb, 0px)');
  for (const W of [300, 463, 700, 1200]) {
    for (const sb of [10, 0]) {
      const v = laidOut(W, { nav: true, sb });
      const railLeft = W - sb - RAIL_W;
      assert.equal(railLeft - v.column[1], 8, `${W}px, a scrollbar ${sb}px wide: the column ends 8px short of the rail`);
    }
  }
});

test('with room for it the rail ends 4px over the topmost open request; with no request it stays where chat.css puts it', () => {
  const top = declsAll(`${PAGE} #rail`).top;
  assert.match(top, /var\(--rail-ask-top, 100%\) - 4px - var\(--rail-h\) \/ 2/, 'the rail reads where the topmost request starts');
  const at = (h, vars) => length(top, h, { '--rail-h': `${RAIL_H}px`, '--fade': '24px', '--float-h': '133px', '--mid-top': '0px', ...vars });
  const before = CHAT_CSS.match(/\nbody:not\(\[data-agent="Codex"\]\) #rail \{\n\s*top: ([^;]+);/);
  assert.ok(before, 'chat.css places the rail of a Claude Code or OpenCode page');
  const shared = (h) => length(before[1].replace(/\s+/g, ' '), h, { '--rail-h': `${RAIL_H}px`, '--fade': '24px', '--float-h': '133px', '--mid-top': '0px' });
  for (const h of [500, 760, 1000]) assert.equal(at(h, {}), shared(h), `${h}px: with no request the rail is where chat.css puts it`);
  for (const ask of [600, 420, 300, 180]) {
    const mid = at(760, { '--rail-ask-top': `${ask}px` });
    assert.ok(mid + RAIL_H / 2 <= ask - 4 + 1e-9, `a request starting ${ask}px down: the rail ends 4px over it at the most (its middle at ${mid})`);
    assert.ok(mid - RAIL_H / 2 >= 4 - 1e-9, 'and starts no higher than 4px under the log\'s top');
  }
});

test('with no room for the rail over it, the rail is hidden while the request waits, and the request keeps the message box\'s width', () => {
  assert.equal(declsAll('body #rail.rail-by').visibility, 'hidden', 'visibility: hidden, so that rail-over.js can still measure it, by the same rule on every agent\'s page');
  assert.ok(!SHEET_RULES.some((x) => x.selectors.some((sel) => /\.(permission|question)\.rail-by|#bottom\.rail-by/.test(sel))), 'no request or bar of the page leaves the rail\'s column');
  for (const W of [300, 700, 1200]) assert.deepEqual(laidOut(W, { nav: true, sb: 10 }).card, [16, W - 16], `${W}px: the request as wide as the message box`);
});
