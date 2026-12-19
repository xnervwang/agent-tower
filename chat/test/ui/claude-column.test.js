// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The column of a Claude Code or OpenCode page as wide as the Claude Code panel's new look draws its own
 * (media/claude-row-look.css): its --chat-margin, max(16px, half of what is left of 1280px), at both sides of the log,
 * the log's scrollbar counted in the right one; the pinned message and the find bar over the same column; an open
 * request as wide as the message box. While the rail can show, the right side keeps at least the rail's room, 35px
 * beside the scrollbar, except on a page 400px wide or narrower (media/rail-peek.js RAIL_NARROW), whose column has the
 * panel's margins. The rail stands at the scrollbar's left and 4px over the topmost open request; where it has no room
 * there it is hidden while the request waits. On the narrow page it stands over the column's right end and is drawn
 * only while it is in use; while the list of your messages is open, which keeps it drawn, the column keeps the rail's
 * room again. The declarations are worked out here for pages of the widths the panel was measured at and held against
 * its readings.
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
const { RAIL_NARROW } = require('../../media/rail-peek.js');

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
/* The body of the sheet's block for the pages that keep no room for the rail, its comments taken out. */
function narrowBlock() {
  const flat = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  const at = flat.indexOf(`@media ${RAIL_NARROW} {`);
  assert.ok(at >= 0, `the sheet has a block for ${RAIL_NARROW}`);
  let i = flat.indexOf('{', at);
  const start = i + 1;
  for (let depth = 0; i < flat.length; i++) {
    if (flat[i] === '{') depth++;
    else if (flat[i] === '}' && --depth === 0) break;
  }
  return flat.slice(start, i);
}
const NARROW_RULES = rules(narrowBlock());
/* The widest page of RAIL_NARROW. */
const NARROW_W = Number((/max-width: (\d+)px/.exec(RAIL_NARROW) || [])[1]);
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

/* The selectors a rule of the narrow block may give the page's room for the rail by: every Claude Code or OpenCode
   page, or those whose list of your messages is closed. Whether such a selector applies to a page whose list is open
   (`open`) or closed. */
const NARROW_ROOM_SELECTORS = [PAGE, `${PAGE}:not(.outline-open)`];
const narrowApplies = (sel, open) => sel === PAGE || (sel === `${PAGE}:not(.outline-open)` && !open);

/* The page's custom properties for the column, as the sheets set them: navigation on or off, the scrollbar `sb` wide,
   the list of your messages open or not (`open`), on a page `W` wide (the narrow block's room for the rail on a page of
   RAIL_NARROW). */
function varsOf({ nav, sb, open = false }, W) {
  const dock = CHAT_CSS.match(/\nbody \{\n\s*--dock: (\d+px);/);
  assert.ok(dock, "chat.css sets every agent's page's --dock");
  const page = decls(PAGE);
  const roomRules = NARROW_RULES.filter((x) => x.decls['--rail-room'] !== undefined);
  assert.deepEqual(roomRules.flatMap((x) => x.selectors).filter((sel) => !NARROW_ROOM_SELECTORS.includes(sel)), [], 'the narrow block gives the room by a selector worked out here');
  const narrow = W <= NARROW_W ? (roomRules.find((x) => x.selectors.some((sel) => narrowApplies(sel, open))) || { decls: {} }).decls : {};
  const room = !nav ? decls(OFF)['--rail-room'] : narrow['--rail-room'] || page['--rail-room'];
  return { '--dock': dock[1], '--chat-edge': page['--chat-edge'], '--rail-room': room, '--sb': `${sb}px` };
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
  const vars = varsOf(opts, W);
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

/* The declarations the sheet gives exactly `selector`. */
function declsAll(selector) {
  const found = SHEET_RULES.filter((x) => x.selectors.includes(selector));
  assert.ok(found.length, `a rule for ${selector}`);
  return Object.assign({}, ...found.map((x) => x.decls));
}
/* The rail's buttons' width (chat.css .rail-btn). */
const RAIL_W = Number((CHAT_CSS.match(/\n\.rail-btn \{[^}]*\n\s*width: (\d+)px;/) || [])[1]);
const RAIL_H = 166;

test('the rail stands at the scrollbar\'s left, so that it covers no part of the scrollbar, and ends 8px from the log\'s column on a page wider than 400px', () => {
  assert.equal(RAIL_W, 27, 'chat.css gives the rail\'s buttons their width');
  assert.equal(declsAll(`${PAGE} #rail`).right, 'var(--sb, 0px)');
  for (const W of [401, 463, 700, 1200]) {
    for (const sb of [10, 0]) {
      const v = laidOut(W, { nav: true, sb });
      const railLeft = W - sb - RAIL_W;
      assert.equal(railLeft - v.column[1], 8, `${W}px, a scrollbar ${sb}px wide: the column ends 8px short of the rail`);
    }
  }
});

test('a page 400px wide or narrower keeps no room for the rail, as the Claude Code panel\'s column there has its 16px margin at both sides: the log\'s column, the pinned message and the find bar are the panel\'s, and an open request is as wide as the message box', () => {
  assert.equal(RAIL_NARROW, '(max-width: 400px)', 'rail-peek.js and the sheet name the same pages');
  assert.equal(NARROW_W, 400);
  for (const W of [280, 297, 300, 360, 400]) {
    for (const sb of [10, 0]) {
      const v = laidOut(W, { nav: true, sb });
      assert.deepEqual(v.column, [16, W - 16], `${W}px, a scrollbar ${sb}px wide: the log's column`);
      assert.deepEqual(v.pinned, [16, W - 16], 'the pinned message');
      assert.deepEqual(v.find, [16, W - 16], 'the find bar');
      assert.deepEqual(v.card, [16, W - 16], 'an open request as wide as the message box');
      const railLeft = W - sb - RAIL_W;
      assert.ok(railLeft < v.column[1], 'the rail stands over the column\'s right end');
    }
  }
  assert.deepEqual(laidOut(401, { nav: true, sb: 10 }).column, [16, 401 - RAIL_ROOM - 10], 'a page a pixel wider keeps the rail\'s room');
  assert.deepEqual(laidOut(300, { nav: false, sb: 10 }).column, [16, 284], 'and with the rail off the same column');
});

test('on such a page with the list of your messages open, which keeps the rail drawn, the log\'s column, the pinned message and the find bar keep the rail\'s room again and end 8px short of the rail, as on a wider page, so that it stands over none of their words; an open request is still as wide as the message box, and with the list closed the column is the panel\'s', () => {
  for (const W of [280, 297, 300, 360, 399, 400]) {
    for (const sb of [10, 0]) {
      const v = laidOut(W, { nav: true, sb, open: true });
      const railLeft = W - sb - RAIL_W;
      assert.equal(railLeft - v.column[1], 8, `${W}px, a scrollbar ${sb}px wide, the list open: the column ends 8px short of the rail`);
      assert.deepEqual(v.pinned, v.column, 'the pinned message');
      assert.deepEqual(v.find, v.column, 'the find bar');
      assert.deepEqual(v.card, [16, W - 16], 'an open request as wide as the message box');
      assert.deepEqual(laidOut(W, { nav: true, sb }).column, [16, W - 16], 'the list closed: the panel\'s column');
    }
  }
  assert.deepEqual(laidOut(300, { nav: false, sb: 10, open: true }).column, [16, 284], 'with the rail off, no room for it');
});

test('as the list of your messages opens or closes, and a narrow page\'s log gains or gives back the rail\'s room so that its lines wrap again, chat.js keeps the row being read where it is, on a Claude Code or OpenCode page that is not following the log\'s end', () => {
  const js = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  const at = js.indexOf("document.body.classList.toggle('outline-open'");
  assert.ok(at > 0, 'chat.js marks the page while the list is open');
  const around = js.slice(js.lastIndexOf('\n', js.lastIndexOf('if (', at)), js.indexOf('\n    }\n', at) + 6);
  assert.match(around, /if \(document\.body\.classList\.contains\('outline-open'\) !== (\w+)\) \{/, 'only as the mark changes');
  assert.match(around, /const reading = AGENT !== 'Codex' && !stick \? readingAt\(\) : null;\s*document\.body\.classList\.toggle\('outline-open', \w+\);/, 'the row being read, taken before the mark changes');
  assert.match(around, /const entry = reading && nodes\.get\(reading\.id\);\s*if \(entry\) placeRow\(entry, reading\.offset\);/, 'and put back as far under the log\'s top after');
});

test('on such a page the rail is not drawn at rest and takes no clicks: it shows while rail-peek.js has rail-peek on it, while one of its buttons has the keyboard\'s focus and while its list is open', () => {
  const block = narrowBlock().replace(/\s+/g, ' ');
  assert.match(block, /body:not\(\[data-agent="Codex"\]\) #rail:not\(\.rail-peek, :focus-within, :has\(> #navBtn\[aria-pressed="true"\]\)\) \{ opacity: 0; pointer-events: none; transition: opacity 0\.2s; \}/);
  assert.doesNotMatch(SHEET.replace(/\/\*[\s\S]*?\*\//g, '').replace(narrowBlock(), ''), /#rail:not\(\.rail-peek/, 'only on those pages');
});

test('the rail\'s place over the topmost open request, and without one', () => {
  const top = declsAll(`${PAGE} #rail`).top;
  assert.match(top, /var\(--rail-ask-top, 100%\) - 4px - var\(--rail-h\) \/ 2/, 'the rail\'s top uses where the topmost request starts');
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

test('with no room for the rail over the topmost request, the rail hides while the request waits', () => {
  assert.equal(declsAll('body #rail.rail-by').visibility, 'hidden', 'visibility: hidden, so that rail-over.js can still measure it, by the same rule on every agent\'s page');
  assert.ok(!SHEET_RULES.some((x) => x.selectors.some((sel) => /\.(permission|question)\.rail-by|#bottom\.rail-by/.test(sel))), 'no rule narrows a request or the bottom bar to make room for the rail');
  for (const W of [300, 700, 1200]) assert.deepEqual(laidOut(W, { nav: true, sb: 10 }).card, [16, W - 16], `${W}px: the request as wide as the message box`);
});
