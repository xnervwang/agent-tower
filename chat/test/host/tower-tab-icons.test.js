// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons on Claude Code, Codex and OpenCode chat tabs. Each is a letter icon in the colour of that agent's block in
 * Agent Tower's own icon (images/icon.svg at the package's root, read from that file): the top block for Claude Code,
 * the bottom left for Codex and the bottom right for OpenCode, with the agent's letter, C, X or O. Its state shows in
 * how it is drawn, with no dot: a rounded frame and the letter in that colour once stopped, the square filled with it
 * and the letter white while a turn or only background work runs, and the square filled with the theme's charts.red
 * and the letter white while it waits for the user. No agent's official logo is drawn on a tab, and the icons are the
 * same whether or not Claude Code's and Codex's official extensions are installed (src/host/logo.js tabIcons and tabIconSets, index.js iconFor). An unread
 * reply is shown by the envelope after the tab's title, not by a mark on the icon.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const logo = require('../../src/host/logo');

const { tabIcons, tabDrawings, tabIconSets, towerBlocks, blocksOf, TAB_STATES, LETTERS } = logo;
const ROOT = path.join(__dirname, '..', '..');
const ICON = path.join(ROOT, '..', 'images', 'icon.svg');
const LOGOS = path.join(ROOT, 'images', 'logos');
const read = (f) => fs.readFileSync(f, 'utf8');
const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `agent-tower-${name}-`));
const ENGINES = ['claude', 'codex', 'opencode'];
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

/* What a tab icon must be: with `solid`, the rounded square filled with `fill` and `letter` on it in white; otherwise a
   frame `frame` wide inside the same square, and the letter, in `fill`. */
function expected(letter, fill, solid, frame = 2.2) {
  const square = solid ? `<rect x="1" y="1" width="22" height="22" rx="5" fill="${fill}"/>`
    : `<rect x="${1 + frame / 2}" y="${1 + frame / 2}" width="${22 - frame}" height="${22 - frame}" rx="${5 - frame / 2}" fill="none" stroke="${fill}" stroke-width="${frame}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${square}`
    + `<path d="${LETTERS[letter]}" fill="none" stroke="${solid ? '#FFFFFF' : fill}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
/* charts.red in the default light and dark themes. */
const RED = { light: '#E51400', dark: '#F14C4C' };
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

test("the tab icons take their colours from Agent Tower's icon's three blocks in images/icon.svg: the top block for Claude Code, the bottom left for Codex, the bottom right for OpenCode", () => {
  const figure = iconFigure();
  assert.strictEqual(figure.length, 3, 'three coloured blocks');
  const [top, ...low] = [...figure].sort((a, b) => mean(ys(a.d)) - mean(ys(b.d)));
  const [left, right] = low.sort((a, b) => mean(xs(a.d)) - mean(xs(b.d)));
  assert.deepStrictEqual(towerBlocks(ROOT), { top, left, right }, 'logo.js finds the same blocks in the same places');
  assert.strictEqual(new Set(figure.map((b) => b.fill.toLowerCase())).size, 3, 'three colours');
  const colour = { claude: top.fill, codex: left.fill, opencode: right.fill };
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    for (const state of TAB_STATES) {
      for (const theme of THEMES) {
        const fills = [...drawn[state][theme].matchAll(/<rect [^>]*(?:fill|stroke)="(#[^"]+)"/g)].map((m) => m[1]);
        assert.deepStrictEqual(fills, [state === 'waiting' ? RED[theme] : colour[engine]], `${engine}, ${state}, ${theme}: the square in ${state === 'waiting' ? "the theme's charts.red" : "its block's colour"}`);
      }
    }
  }
});

test('every tab icon is exactly its agent\'s letter: in a frame once stopped, on its colour while it runs, on charts.red while it waits, with no dot', () => {
  const blocks = towerBlocks(ROOT);
  const colour = { claude: blocks.top.fill, codex: blocks.left.fill, opencode: blocks.right.fill };
  const letter = { claude: 'C', codex: 'X', opencode: 'O' };
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    assert.deepStrictEqual(Object.keys(drawn), TAB_STATES);
    for (const theme of THEMES) {
      /* Codex's green frame is drawn wider on a light tab bar, where it is pale. */
      const frame = engine === 'codex' && theme === 'light' ? 2.8 : 2.2;
      assert.strictEqual(drawn.stopped[theme], expected(letter[engine], colour[engine], false, frame), `${engine}, stopped, ${theme}: a frame`);
      for (const state of ['working', 'background']) assert.strictEqual(drawn[state][theme], expected(letter[engine], colour[engine], true), `${engine}, ${state}, ${theme}: filled`);
      assert.strictEqual(drawn.waiting[theme], expected(letter[engine], RED[theme], true), `${engine}, waiting, ${theme}: filled with charts.red`);
      assert.doesNotMatch(TAB_STATES.map((st) => drawn[st][theme]).join(''), /<circle|<mask|#22c55e|#ef4444|#000000/i, `${engine}, ${theme}: no dot, ring or black edge`);
    }
    assert.strictEqual(drawn.working.light, drawn.working.dark, `${engine}: running looks the same in both themes`);
    assert.notStrictEqual(drawn.waiting.light, drawn.waiting.dark, `${engine}: waiting takes each theme's charts.red`);
  }
  /* Each letter stays inside the frame's inner edge. */
  for (const [l, d] of Object.entries(LETTERS)) {
    const pts = letterPoints(d);
    assert.ok(pts.length > 40 && pts.every(([x, y]) => x - 1.7 >= 3.8 && x + 1.7 <= 20.2 && y - 1.7 >= 3.8 && y + 1.7 <= 20.2), `${l}: its strokes stay inside the frame`);
  }
  assert.deepStrictEqual(Object.keys(LETTERS), ['C', 'X', 'O'], 'a letter for each agent');
  assert.deepStrictEqual(TAB_STATES, ['stopped', 'working', 'waiting', 'background'], 'four states, none of them a single agent\'s');
});

test("no tab icon draws an agent's official logo", () => {
  const official = fs.readdirSync(LOGOS).map((f) => read(path.join(LOGOS, f)));
  const paths = official.flatMap((svg) => [...svg.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]));
  assert.ok(paths.length >= 4);
  const letter = { claude: 'C', codex: 'X', opencode: 'O' };
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    for (const state of TAB_STATES) for (const theme of THEMES) {
      const svg = drawn[state][theme];
      assert.deepStrictEqual([...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]), [LETTERS[letter[engine]]], `${engine}, ${state}, ${theme}: only its letter`);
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
      assert.deepStrictEqual(Object.keys(files), TAB_STATES);
      for (const state of TAB_STATES) for (const theme of THEMES) {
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
  assert.doesNotMatch(SRC, /#ff8a5b|#3dd68c|#5aa9ff/i, "logo.js keeps no copy of the icon's colours");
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

test("an agent's set is made the first time it is asked for and kept the same after that", () => {
  const store = temp('tab-sets');
  try {
    const setOf = tabIconSets({ extensionPath: ROOT, storageDir: store, uri: (f) => ({ fsPath: f }) });
    const claude = setOf('claude');
    assert.deepStrictEqual(Object.keys(claude), TAB_STATES);
    assert.deepStrictEqual(Object.keys(setOf('codex')), TAB_STATES, 'every agent has the same four states');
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
  assert.match(INDEX, /const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);\n\s*if \(!set\) return undefined;\n/);
  /* Every conversation's tab takes its state's icon; an unread reply or a conversation marked unread changes only its
     title, where the window adds the envelope for every agent alike (label). */
  assert.match(INDEX, /if \(!set\) return undefined;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*return set\[dotOf\(activity, planAsks\.asks\(s\)\)\];\n\s*\};/);
  assert.doesNotMatch(INDEX, /set\.done|\? 'done'/);
  const label = /\n {4}label: \(s\) => \{\n([\s\S]*?)\n {4}\},\n/.exec(INDEX);
  assert.ok(label, 'the window gives the editor its tabs\' titles');
  assert.match(label[1], /marks\.withMarks\(s\.title, \{ steward: crowns\.has\(s\.sessionId\), unseen: s\.unseen \|\| unreadMarks\.has\(s\.sessionId\), envelope: envelope\.envelope\(vscode\) \}\)/);
  assert.doesNotMatch(label[1], /engine/i, "the envelope after a title is the same for every agent");
  assert.doesNotMatch(INDEX, /extensionFolder|vscode\.extensions\.onDidChange/);
  /* tabsDrawnAs, the tabs drawn as another agent's, is filled only through the test handle the window tests get. */
  assert.deepStrictEqual([...INDEX.matchAll(/tabsDrawnAs\.(set|delete)\(/g)].length, 2);
  assert.match(INDEX, /drawTabAs: \(id, engine\) => \{ if \(engine === 'claude' \|\| engine === 'codex'\) tabsDrawnAs\.set/);
});
