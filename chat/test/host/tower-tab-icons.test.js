// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons on Claude Code, Codex, OpenCode and Antigravity chat tabs. Each is a letter icon in the colour of that
 * agent's block in Agent Tower's own icon (images/icon.svg at the package's root, read from that file): the top block
 * for Claude Code, the bottom left for Codex and the bottom right for OpenCode; Antigravity's, which no block has, in its
 * magenta (palette.css); with the agent's letter, C, X, O or A. A started
 * conversation's icon, which every tab has, is the square filled with that colour, the whole icon, and the letter white
 * and large on it; one not started is a rounded frame with the letter in the colour. A green dot while a turn or only background work runs, or a red one
 * while it waits for the user, sits in a black ring on the top right corner of the square, inside the icon, the square
 * and the letter as they are with no dot; no dot otherwise. No agent's official logo is drawn on a tab, and the icons are the
 * same whether or not Claude Code's and Codex's official extensions are installed (src/host/logo.js tabIcons and tabIconSets, index.js iconFor). An unread
 * reply is shown on the icon, not after the tab's title: the session list's bell, white edged in black, on the bottom
 * right corner of each state's icon, in a set of files of its own, everything else as it was. A supervisor's icon of each state is
 * that state's square or frame and dot with a crown filled in bright gold in place of the letter, no other colour round
 * it (STEWARD_STATES), which its tab has in place of a crown after its title.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { colour } = require('../ui/palette');
const logo = require('../../src/host/logo');

const { tabIcons, tabDrawings, tabIconSets, towerBlocks, blocksOf, TAB_STATES, ICON_STATES, STEWARD_STATES, stewardOf, LETTERS, TAB_LETTER, TAB_DOT, TAB_UNREAD } = logo;
/* Every icon an agent has: each state's, then a supervisor's of each state. */
const ALL_STATES = [...ICON_STATES, ...STEWARD_STATES];
const ROOT = path.join(__dirname, '..', '..');
const ICON = path.join(ROOT, '..', 'images', 'icon.svg');
const LOGOS = path.join(ROOT, 'images', 'logos');
const read = (f) => fs.readFileSync(f, 'utf8');
const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `agent-tower-${name}-`));
const ENGINES = ['claude', 'codex', 'opencode', 'antigravity'];
/* Antigravity's colour, which its icon is given (logo.js TAB_BLOCKS) as palette.css has it. */
const MAGENTA = colour('antigravity', 'icon').toUpperCase();
const THEMES = ['light', 'dark'];

/* The coloured figure of images/icon.svg as the icon draws it: the paths of the group under its mask, in the order it
   draws them, each { d, fill }. Read here from the group, not as logo.js finds them, so that the two ways agree. */
function iconFigure() {
  const svg = read(ICON);
  const group = /<g mask="url\(#m\)"><g transform="[^"]+">([\s\S]*?)<\/g><\/g>/.exec(svg);
  assert.ok(group, 'images/icon.svg draws its coloured blocks in a group under its mask');
  return [...group[1].matchAll(/<path d="([^"]+)" fill="(#[0-9A-Fa-f]{6})"/g)].map((m) => ({ d: m[1], fill: m[2] }));
}
/* The middle of path data `d`: where it has only M and L, its numbers are read as x and y in turn; otherwise its H and
   V are read too. */
const ys = (d) => [...d.matchAll(/(?:[ML]\s*[\d.]+\s+|V\s*)([\d.]+)/g)].map((m) => Number(m[1]));
const xs = (d) => [...d.matchAll(/(?:[ML]|H)\s*([\d.]+)/g)].map((m) => Number(m[1]));
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

/* What a tab icon must be: with `solid`, the rounded square filled with `fill`, the whole 24-unit box, and `letter` on
   it in white; otherwise a frame `frame` wide inside the same square, and the letter, in `fill`; the letter drawn 1.45
   times its path's size round (12, 12.5), 4.2 wide as drawn; with a `dot` colour, the same square and letter with the
   dot in a black ring at the top right over them. */
const LARGE = 'translate(12 12.5) scale(1.45) translate(-12 -12.5)';
/* A letter's stroke as its path draws it: 4.2 wide as drawn for C, X and O, 3.8 for A, whose three strokes would close its
   hole (src/host/logo.js TAB_LETTER.widths). */
const STROKE = { C: 2.897, X: 2.897, O: 2.897, A: 2.621 };
const letterPath = (letter, colour, width) => `<path d="${LETTERS[letter]}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const squareOf = (fill, solid, frame) => (solid ? `<rect x="0" y="0" width="24" height="24" rx="4" fill="${fill}"/>`
  : `<rect x="${frame / 2}" y="${frame / 2}" width="${24 - frame}" height="${24 - frame}" rx="${4 - frame / 2}" fill="none" stroke="${fill}" stroke-width="${frame}"/>`);
const DOT = (dot) => `<circle cx="18.4" cy="5.6" r="5" fill="${dot}" stroke="#000000" stroke-width="1.2"/>`;
function expected(letter, fill, solid, frame = 2.2, dot = '') {
  const figure = `${squareOf(fill, solid, frame)}<g transform="${LARGE}">${letterPath(letter, solid ? '#FFFFFF' : fill, STROKE[letter])}</g>`;
  const open = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">';
  if (!dot) return `${open}${figure}</svg>`;
  return `${open}${figure}${DOT(dot)}</svg>`;
}
const GREEN = '#22c55e', RED = '#ef4444', GOLD = '#FFD84A';
/* The bell of a reply nobody has read, as every icon with it ends: the session list's bell (src/page/session-list-page.js
   ICONS.mail) drawn 0.72 times its size from (13.08, 12.72), first in black 1.2 wider all round (3.333 at that size),
   then filled white. */
const BELL_STROKES = ['M4 11.5V7a4 4 0 0 1 8 0v4.5l1.5 1h-11z', 'M6.5 12.5a1.5 1.5 0 0 0 3 0', 'M8 1.5V3'];
const bellPass = (colour, more) => `<path d="${BELL_STROKES[0]}" fill="${colour}" stroke="${colour}" stroke-width="${more}" stroke-linejoin="round"/>`
  + `<path d="${BELL_STROKES[1]}" fill="${colour}" stroke="${colour}" stroke-width="${more}" stroke-linejoin="round"/>`
  + `<path d="${BELL_STROKES[2]}" fill="none" stroke="${colour}" stroke-width="${more ? 5.133 : 1.8}" stroke-linecap="round"/>`;
const BELL = `<g transform="translate(13.08 12.72) scale(0.72)">${bellPass('#000000', 3.333)}${bellPass('#FFFFFF', 0)}</g>`;
/* The crown, a band with three points, as a supervisor's icon draws it: filled with the gold, its corners rounded by a
   stroke of the same gold, drawn 0.78 times its size from (2.64, 3.92). */
const CROWN = 'M2 18 L2 7 L7 11.5 L12 4 L17 11.5 L22 7 L22 18 Z';
/* A supervisor's icon of a state: the state's square or frame, and the crown in place of the letter. */
function expectedSteward(letter, fill, solid, frame = 2.2, dot = '') {
  const open = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">';
  const figure = `${squareOf(fill, solid, frame)}<g transform="translate(2.64 3.92) scale(0.78)"><path d="${CROWN}" fill="${GOLD}" stroke="${GOLD}" stroke-width="2" stroke-linejoin="round"/></g>`;
  if (!dot) return `${open}${figure}</svg>`;
  return `${open}${figure}${DOT(dot)}</svg>`;
}
/* A point of a letter's path data where the icon draws it: 1.45 times as far from (12, 12.5). */
const large = ([x, y]) => [TAB_LETTER.cx + (x - TAB_LETTER.cx) * TAB_LETTER.scale, TAB_LETTER.cy + (y - TAB_LETTER.cy) * TAB_LETTER.scale];
/* Points along a letter's path data (M, L, H, Z and unrotated A), close together: the middle of its strokes. */
function letterPoints(d) {
  const out = [];
  const tokens = [...d.matchAll(/([MLAHZ])([^MLAHZ]*)/g)].map((m) => [m[1], m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number)]);
  let x = 0, y = 0, x0 = 0, y0 = 0;
  const line = (x1, y1) => { for (let i = 0; i <= 40; i++) out.push([x + (x1 - x) * i / 40, y + (y1 - y) * i / 40]); x = x1; y = y1; };
  for (const [c, a] of tokens) {
    if (c === 'M') { x = x0 = a[0]; y = y0 = a[1]; out.push([x, y]); }
    else if (c === 'L') line(a[0], a[1]);
    else if (c === 'H') line(a[0], y);
    else if (c === 'Z') line(x0, y0);
    else if (c === 'A') {
      /* The endpoint parameterisation of an arc turned to its centre (SVG 1.1, F.6.5), with no rotation. */
      let [rx, ry, , large, sweep, x1, y1] = a;
      const dx = (x - x1) / 2, dy = (y - y1) / 2;
      const k = Math.max(0, (rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx) / (rx * rx * dy * dy + ry * ry * dx * dx));
      const f = (large === sweep ? -1 : 1) * Math.sqrt(k);
      const cx = f * rx * dy / ry + (x + x1) / 2, cy = -f * ry * dx / rx + (y + y1) / 2;
      const t0 = Math.atan2((y - cy) / ry, (x - cx) / rx);
      let dt = Math.atan2((y1 - cy) / ry, (x1 - cx) / rx) - t0;
      if (sweep && dt < 0) dt += 2 * Math.PI;
      if (!sweep && dt > 0) dt -= 2 * Math.PI;
      for (let i = 0; i <= 80; i++) out.push([cx + rx * Math.cos(t0 + dt * i / 80), cy + ry * Math.sin(t0 + dt * i / 80)]);
      x = x1; y = y1;
    }
  }
  return out;
}

test("the tab icons take their colours from Agent Tower's icon's three blocks in images/icon.svg: the top block for Claude Code, the bottom left for Codex, the bottom right for OpenCode; Antigravity's is its magenta", () => {
  const figure = iconFigure();
  assert.strictEqual(figure.length, 3, 'three coloured blocks');
  const [top, ...low] = [...figure].sort((a, b) => mean(ys(a.d)) - mean(ys(b.d)));
  const [left, right] = low.sort((a, b) => mean(xs(a.d)) - mean(xs(b.d)));
  assert.deepStrictEqual(towerBlocks(ROOT), { top, left, right }, 'logo.js finds the same blocks in the same places');
  assert.strictEqual(new Set(figure.map((b) => b.fill.toLowerCase())).size, 3, 'three colours');
  const colour = { claude: top.fill, codex: left.fill, opencode: right.fill, antigravity: MAGENTA };
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    for (const state of ICON_STATES) {
      for (const theme of THEMES) {
        const fills = [...drawn[state][theme].matchAll(/<rect [^>]*(?:fill|stroke)="(#[^"]+)"/g)].map((m) => m[1]);
        assert.deepStrictEqual(fills, [colour[engine]], `${engine}, ${state}, ${theme}: the square in its block's colour`);
      }
    }
  }
});

test('every icon is exactly its agent\'s letter, filled once started and in a frame otherwise, with a green or red dot in a black ring for a running or waiting conversation', () => {
  const blocks = towerBlocks(ROOT);
  const colour = { claude: blocks.top.fill, codex: blocks.left.fill, opencode: blocks.right.fill, antigravity: MAGENTA };
  const letter = { claude: 'C', codex: 'X', opencode: 'O', antigravity: 'A' };
  const want = { stopped: [true, ''], working: [true, GREEN], background: [true, GREEN], waiting: [true, RED],
    closed: [false, ''], closedWorking: [false, GREEN], closedWaiting: [false, RED] };
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    assert.deepStrictEqual(Object.keys(drawn), ALL_STATES);
    for (const theme of THEMES) {
      /* Codex's green frame is drawn wider on a light tab bar, where it is pale. */
      const frame = engine === 'codex' && theme === 'light' ? 2.8 : 2.2;
      for (const state of ICON_STATES) {
        const [solid, dot] = want[state];
        assert.strictEqual(drawn[state][theme], expected(letter[engine], colour[engine], solid, frame, dot), `${engine}, ${state}, ${theme}`);
      }
      assert.strictEqual(drawn.working[theme], drawn.background[theme], `${engine}, ${theme}: one green dot for a turn and for background work alone`);
    }
    for (const state of ICON_STATES) {
      if (engine === 'codex' && !want[state][0]) assert.notStrictEqual(drawn[state].light, drawn[state].dark, `codex, ${state}: its frame wider in a light theme`);
      else assert.strictEqual(drawn[state].light, drawn[state].dark, `${engine}, ${state}: the same in both themes`);
    }
  }
  /* Each letter, drawn large with its strokes 2.1 either side of their middle, stays inside the widest frame's inner
     edge, 2.8 from the box's; the dot and its ring, reaching 5.6 from (18.4, 5.6), reach the box's top and right edges
     and no further, and the square's top and right edges, straight from 4 to 20, go on past it. */
  assert.deepStrictEqual([TAB_LETTER.scale, TAB_LETTER.cx, TAB_LETTER.cy, TAB_LETTER.width], [1.45, 12, 12.5, 4.2], 'the letter 1.45 times its size round (12, 12.5), 4.2 wide');
  assert.deepStrictEqual(TAB_LETTER.widths, { A: 3.8 }, 'and A 3.8 wide');
  for (const [l, d] of Object.entries(LETTERS)) {
    const pts = letterPoints(d).map(large);
    assert.ok(pts.length > 40 && pts.every(([x, y]) => x - 2.1 >= 2.8 && x + 2.1 <= 21.2 && y - 2.1 >= 2.8 && y + 2.1 <= 21.2), `${l}: its strokes stay inside the frame`);
    const ys = pts.map(([, y]) => y);
    assert.ok(Math.max(...ys) - Math.min(...ys) + 4.2 > 17, `${l}: drawn about 18 units tall`);
  }
  assert.deepStrictEqual([TAB_DOT.cx, TAB_DOT.cy, TAB_DOT.r, TAB_DOT.edge], [18.4, 5.6, 5, 1.2], 'the dot 5 round with a ring 1.2 wide, at (18.4, 5.6)');
  const reach = TAB_DOT.r + TAB_DOT.edge / 2;
  assert.ok(Math.abs(TAB_DOT.cx + reach - 24) < 1e-9 && Math.abs(TAB_DOT.cy - reach) < 1e-9, 'the dot and its ring reach the icon\'s top and right edges, and no further');
  assert.ok(TAB_DOT.cx - reach > 4 && TAB_DOT.cy + reach < 20, 'and the square\'s top and right edges go on past the dot');
  assert.deepStrictEqual(Object.keys(LETTERS), ['C', 'X', 'O', 'A'], 'a letter for each agent');
  assert.deepStrictEqual(TAB_STATES, ['stopped', 'working', 'waiting', 'background'], 'a tab\'s four states, none of them a single agent\'s');
  assert.deepStrictEqual(ICON_STATES, [...TAB_STATES, 'closed', 'closedWorking', 'closedWaiting'], 'and three of a conversation not started');
});

test("a supervisor's icon of each state is that state's square or frame with a gold crown in place of the letter, the dot where it was", () => {
  const blocks = towerBlocks(ROOT);
  const colour = { claude: blocks.top.fill, codex: blocks.left.fill, opencode: blocks.right.fill, antigravity: MAGENTA };
  const letter = { claude: 'C', codex: 'X', opencode: 'O', antigravity: 'A' };
  const want = { stopped: [true, ''], working: [true, GREEN], background: [true, GREEN], waiting: [true, RED],
    closed: [false, ''], closedWorking: [false, GREEN], closedWaiting: [false, RED] };
  assert.deepStrictEqual(STEWARD_STATES, ['stewardStopped', 'stewardWorking', 'stewardWaiting', 'stewardBackground', 'stewardClosed', 'stewardClosedWorking', 'stewardClosedWaiting'],
    'one for each state, named after it');
  assert.deepStrictEqual(ICON_STATES.map(stewardOf), STEWARD_STATES);
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    for (const theme of THEMES) {
      const frame = engine === 'codex' && theme === 'light' ? 2.8 : 2.2;
      for (const state of ICON_STATES) {
        const [solid, dot] = want[state];
        const svg = drawn[stewardOf(state)][theme];
        assert.strictEqual(svg, expectedSteward(letter[engine], colour[engine], solid, frame, dot), `${engine}, ${stewardOf(state)}, ${theme}`);
        assert.notStrictEqual(svg, drawn[state][theme], `${engine}, ${state}, ${theme}: a supervisor's differs from anyone else's`);
        const lead = drawn[state][theme].split('<g ')[0];
        assert.ok(svg.startsWith(lead), `${engine}, ${state}, ${theme}: the same square or frame under it`);
      }
    }
  }
  /* No gold frame, no letter, and no colour but the gold on the crown. */
  for (const engine of ENGINES) {
    const svg = tabDrawings(ROOT, engine).stewardStopped.dark;
    assert.strictEqual((svg.match(/<rect /g) || []).length, 1, `${engine}: the square alone, no frame round it`);
    assert.ok(!svg.includes(LETTERS[letter[engine]]), `${engine}: no letter`);
    assert.ok(!/#FFC83D/i.test(svg), `${engine}: not the darker gold`);
  }
});

test("a reply nobody has read adds the session list's bell, white edged in black, on the bottom right corner of each icon, and changes nothing else", () => {
  for (const engine of ENGINES) {
    const plain = tabDrawings(ROOT, engine), unread = tabDrawings(ROOT, engine, { unread: true });
    assert.deepStrictEqual(Object.keys(unread), ALL_STATES, `${engine}: an icon with the bell for every state, a supervisor's too`);
    for (const state of ALL_STATES) {
      for (const theme of THEMES) {
        assert.strictEqual(unread[state][theme], plain[state][theme].replace(/<\/svg>$/, `${BELL}</svg>`), `${engine}, ${state}, ${theme}: the icon as it is, with the bell last`);
      }
    }
  }
  const list = (/mail: \[([^\]]*)\]/.exec(read(path.join(ROOT, '..', 'src', 'page', 'session-list-page.js'))) || ['', ''])[1];
  assert.deepStrictEqual([...list.matchAll(/'([^']+)'/g)].map((m) => m[1]), BELL_STROKES, "its strokes are the session list's bell's");
  assert.deepStrictEqual([TAB_UNREAD.body, TAB_UNREAD.clapper, TAB_UNREAD.stem], BELL_STROKES);
});

test('the bell reaches the bottom and right edges of the icon with its black edge, as the dot\'s ring reaches the top and right, and stays clear of the dot', () => {
  const { right, bottom, scale, edge, stemWidth } = TAB_UNREAD;
  const [tx, ty] = [13.08, 12.72];
  assert.deepStrictEqual([Number((tx + right * scale + edge).toFixed(6)), Number((ty + bottom * scale + edge).toFixed(6))], [24, 24], 'its edge ends at the box\'s right and bottom');
  assert.strictEqual(Number((TAB_DOT.cx + TAB_DOT.r + TAB_DOT.edge / 2).toFixed(6)), 24, "as the dot's ring ends at the right");
  /* The top of its edge: the stem's round cap above the stem's top, and the edge round that. */
  const top = ty + (1.5 - stemWidth / 2) * scale - edge;
  const dotBottom = TAB_DOT.cy + TAB_DOT.r + TAB_DOT.edge / 2;
  assert.ok(top - dotBottom >= 0.7, `a gap of ${(top - dotBottom).toFixed(2)} units between the dot's ring and the bell's edge`);
  /* Its figure is about 9.7 units tall, 6.5px at 16px. */
  assert.ok(Math.abs((bottom - (1.5 - stemWidth / 2)) * scale - 9.65) < 0.05);
});

test("no tab icon draws an agent's official logo", () => {
  const official = fs.readdirSync(LOGOS).map((f) => read(path.join(LOGOS, f)));
  const paths = official.flatMap((svg) => [...svg.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]));
  assert.ok(paths.length >= 4);
  const letter = { claude: 'C', codex: 'X', opencode: 'O', antigravity: 'A' };
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    for (const state of ALL_STATES) for (const theme of THEMES) {
      const svg = drawn[state][theme];
      assert.deepStrictEqual([...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]), [STEWARD_STATES.includes(state) ? CROWN : LETTERS[letter[engine]]],
        `${engine}, ${state}, ${theme}: only its letter, or a supervisor's crown`);
      assert.ok(paths.every((d) => !svg.includes(d)), `${engine}, ${state}, ${theme}: no path of a packed official logo`);
      assert.doesNotMatch(svg, /viewBox="0 0 240 300"|<title>|fill="(black|white)"|#D97757|#1F1F1F|#EEEEEE/i, `${engine}, ${state}, ${theme}: no part of an official logo`);
    }
  }
});

test('the icons are written once into the extension\'s storage, under names that carry their drawing\'s hash, each agent\'s own', () => {
  const store = temp('tower-tabs');
  try {
    for (const engine of ENGINES) {
      const files = tabIcons(ROOT, store, engine);
      const drawn = tabDrawings(ROOT, engine);
      const prefix = engine === 'opencode' ? '' : `${engine}-`;
      assert.deepStrictEqual(Object.keys(files), ALL_STATES);
      for (const state of ALL_STATES) for (const theme of THEMES) {
        assert.match(path.basename(files[state][theme]), new RegExp(`^${prefix}tab-${state}-${theme}-[0-9a-f]{10}\\.svg$`));
        assert.strictEqual(path.dirname(files[state][theme]), store, "written into the extension's storage");
        assert.strictEqual(read(files[state][theme]), drawn[state][theme]);
      }
      const before = fs.statSync(files.working.dark).mtimeMs;
      assert.deepStrictEqual(tabIcons(ROOT, store, engine), files, `${engine}: the same files the next time`);
      assert.strictEqual(fs.statSync(files.working.dark).mtimeMs, before, 'and not written again');
    }
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test('the tab icons read only Agent Tower\'s icon, packed with it, so whether the official extensions are installed changes nothing', () => {
  const store = temp('tabs-read');
  const opened = [];
  const was = fs.readFileSync;
  fs.readFileSync = function readFileSync(f, ...rest) { opened.push(path.resolve(String(f))); return was.call(this, f, ...rest); };
  let drawn;
  try {
    drawn = ENGINES.map((e) => tabIcons(ROOT, store, e));
  } finally {
    fs.readFileSync = was;
    fs.rmSync(store, { recursive: true, force: true });
  }
  assert.ok(drawn.every(Boolean));
  assert.deepStrictEqual([...new Set(opened.filter((f) => !f.startsWith(store + path.sep)))], [ICON], 'nothing read but images/icon.svg and the storage it writes');
  const SRC = read(path.join(ROOT, 'src', 'host', 'logo.js'));
  assert.doesNotMatch(SRC, /vscode|getExtension|anthropic\.claude-code|openai\.chatgpt/, 'logo.js asks VS Code for no extension');
  assert.doesNotMatch(SRC, /claude-pending|claude-done|badges|CLAUDE_RING|claudeRunning/, "logo.js keeps no badges of a single agent");
  assert.doesNotMatch(SRC, new RegExp(['claude-code', 'codex', 'opencode'].map((a) => colour(a, 'icon')).join('|'), 'i'), "logo.js keeps no copy of the icon's colours");
});

test("an icon.svg in which logo.js cannot find three blocks gives no tab icons", () => {
  const svg = read(ICON);
  assert.ok(blocksOf(svg));
  const figure = iconFigure();
  /* With one coloured block taken out, or a fourth added, or a block drawn with a curve. */
  const without = svg.replace(`<path d="${figure[2].d}" fill="${figure[2].fill}"`, `<path d="${figure[2].d}" fill="none"`);
  const fourth = svg.replace('</svg>', '<path d="M0 0 H1 V1 Z" fill="#123456"/></svg>');
  const curved = svg.replace(`d="${figure[0].d}" fill="${figure[0].fill}"`, `d="M6.6 2.7 C10 1 14 1 17.4 2.7 V8.5 Z" fill="${figure[0].fill}"`);
  for (const [why, text] of [['two blocks', without], ['four', fourth], ['a curve', curved], ['no file', '']]) assert.strictEqual(blocksOf(text), null, why);
  const dir = temp('no-icon');
  try {
    fs.mkdirSync(path.join(dir, 'chat'));
    assert.strictEqual(tabDrawings(path.join(dir, 'chat'), 'claude'), null, 'no images/icon.svg beside the chat pages');
    fs.mkdirSync(path.join(dir, 'images'));
    fs.writeFileSync(path.join(dir, 'images', 'icon.svg'), without);
    assert.strictEqual(tabIcons(path.join(dir, 'chat'), path.join(dir, 'store'), 'codex'), null);
    fs.writeFileSync(path.join(dir, 'images', 'icon.svg'), svg);
    assert.ok(tabIcons(path.join(dir, 'chat'), path.join(dir, 'store'), 'codex'), 'drawn once the icon has its three blocks');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.strictEqual(tabDrawings(ROOT, 'nobody'), null, 'an agent with no block of its own');
});

test('the icons with the bell are written to files of their own, named unread, beside the plain ones, which stay as they were', () => {
  const store = temp('tab-unread');
  try {
    const plain = tabIcons(ROOT, store, 'claude');
    const unread = tabIcons(ROOT, store, 'claude', { unread: true });
    assert.deepStrictEqual(Object.keys(unread), ALL_STATES);
    for (const state of ALL_STATES) {
      for (const theme of THEMES) {
        assert.match(path.basename(unread[state][theme]), new RegExp(`^claude-tab-${state}-unread-${theme}-[0-9a-f]{10}\\.svg$`));
        assert.match(path.basename(plain[state][theme]), new RegExp(`^claude-tab-${state}-${theme}-[0-9a-f]{10}\\.svg$`));
        assert.ok(read(unread[state][theme]).endsWith(`${BELL}</svg>`) && !read(plain[state][theme]).includes(BELL), `${state}, ${theme}`);
      }
    }
    const setOf = tabIconSets({ extensionPath: ROOT, storageDir: store, uri: (f) => ({ fsPath: f }), unread: true });
    assert.match(path.basename(setOf('codex').stopped.dark.fsPath), /^codex-tab-stopped-unread-dark-/, 'tabIconSets with unread gives those');
    assert.match(path.basename(setOf('codex').stewardWaiting.light.fsPath), /^codex-tab-stewardWaiting-unread-light-/);
    assert.strictEqual(setOf('codex'), setOf('codex'), 'made once');
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test("an agent's set is made the first time it is asked for and kept the same after that", () => {
  const store = temp('tab-sets');
  try {
    const setOf = tabIconSets({ extensionPath: ROOT, storageDir: store, uri: (f) => ({ fsPath: f }) });
    const claude = setOf('claude');
    assert.deepStrictEqual(Object.keys(claude), ALL_STATES);
    assert.deepStrictEqual(Object.keys(setOf('codex')), ALL_STATES, 'every agent has the same states');
    assert.match(path.basename(claude.stewardWaiting.dark.fsPath), /^claude-tab-stewardWaiting-dark-/, "and a supervisor's of each");
    assert.match(path.basename(claude.working.dark.fsPath), /^claude-tab-working-dark-/);
    assert.strictEqual(setOf('claude'), claude, 'the same objects, so a tab is not given a new icon for the same state');
    assert.match(path.basename(setOf('codex').waiting.light.fsPath), /^codex-tab-waiting-light-/);
    assert.match(path.basename(setOf().stopped.light.fsPath), /^tab-stopped-light-/, 'OpenCode by default');
    assert.strictEqual(tabIconSets({ extensionPath: '/no/such/extension', storageDir: store, uri: (f) => f })('claude'), null);
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test("index.js gives each tab its agent's set, with no folder of an official extension and no redraw when extensions change", () => {
  const INDEX = read(path.join(ROOT, 'index.js'));
  assert.match(INDEX, /const iconSetOf = tabIconSets\(\{ extensionPath: context\.extensionPath, storageDir: context\.globalStorageUri\.fsPath, uri: \(f\) => vscode\.Uri\.file\(f\) \}\);/);
  assert.match(INDEX, /const unreadIconSetOf = tabIconSets\(\{ extensionPath: context\.extensionPath, storageDir: context\.globalStorageUri\.fsPath, uri: \(f\) => vscode\.Uri\.file\(f\), unread: true \}\);/);
  /* The router's agent first; a tab whose conversation the router has not given out (held by the background process
     after a reload, or one whose resume failed) is drawn as the agent its snapshot names (extension-held-tab-icon.test.js).
     An unread reply or a conversation marked unread takes the set with the bell, for every agent alike; a snapshot with
     no unseen of its own, as those tabs give, takes the plain set. */
  assert.match(INDEX, /const unread = !!s && typeof s\.unseen === 'boolean' && \(s\.unseen \|\| \(!!id && unreadMarks\.has\(id\)\)\);\n\s*const set = \(unread \? unreadIconSetOf : iconSetOf\)\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| \(s && typeof s\.engine === 'string' && s\.engine\) \|\| ''\);\n\s*if \(!set\) return undefined;\n/);
  /* Every conversation's tab takes its state's icon, a supervisor's tab the supervisor's of that state; the title has
     no mark of an unread reply (label). */
  assert.match(INDEX, /if \(!set\) return undefined;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*const state = tabStateOf\(dotOf\(activity, planAsks\.asks\(s\)\), \{ running: s && s\.running, programRuns: id \? programRunsHere\(id\) : null \}\);\n\s*return set\[id && supervisorMarks\.has\(id\) \? stewardOf\(state\) : state\];\n\s*\};/);
  assert.match(INDEX, /const \{ logoFiles, tabIconSets, missingIconSets, stewardOf \} = require\('\.\/src\/host\/logo'\);/);
  assert.doesNotMatch(INDEX, /set\.done|\? 'done'/);
  const label = /\n {4}label: \(s\) => \{\n([\s\S]*?)\n {4}\},\n/.exec(INDEX);
  assert.ok(label, 'the window gives the editor its tabs\' titles');
  assert.match(label[1], /const t = marks\.withoutMarks\(s\.title\);/);
  assert.doesNotMatch(label[1], /envelope|unseen|unreadMarks/, 'the title has no mark of an unread reply');
  assert.doesNotMatch(INDEX, /steward: (?:true|crowns|supervisorMarks)[^\n]*\}\)/, 'no title is given a supervisor\'s mark');
  assert.doesNotMatch(INDEX, /\bcrown(?:s|ed)\b/, 'and nothing in the window is named after a crown any more');
  assert.doesNotMatch(label[1], /engine/i, 'a title is drawn the same for every agent');
  assert.doesNotMatch(INDEX, /extensionFolder|vscode\.extensions\.onDidChange/);
  /* tabsDrawnAs, the tabs drawn as another agent's, is filled only through the test handle the window tests get. */
  assert.deepStrictEqual([...INDEX.matchAll(/tabsDrawnAs\.(set|delete)\(/g)].length, 2);
  assert.match(INDEX, /drawTabAs: \(id, engine\) => \{ if \(engine === 'claude' \|\| engine === 'codex'\) tabsDrawnAs\.set/);
});
