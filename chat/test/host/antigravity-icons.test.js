// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity's letter icon, an A in its magenta (src/host/logo.js TAB_BLOCKS, LETTERS), wherever an agent's letter icon
 * is drawn: a chat tab's icon for each state (tabIconSets, as chat/index.js iconFor takes it), a session list row's and
 * the New bar's (the source's rowIcons, src/sources.js rowIconsOf, which chat/index.js gives each agent's source from the
 * same sets), and a supervisor's gold one. It is drawn as C, X and O are, its colour and its letter its own; none of
 * them is the grey disc with a letter a source with no icon gets (src/page/session-row.js letterLogo), which stays for
 * such a source. The packed logo beside its conversations is Antigravity's mark in its magenta.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const logo = require('../../src/host/logo');

const CHAT = path.join(__dirname, '..', '..');
const ROOT = path.join(CHAT, '..');
const MAGENTA = '#E25FCF';
const A = 'M7.2 17 L12 8 L16.8 17 M8.4 14.8 H15.6';
/* A's stroke as its path draws it (src/host/logo.js letterWidth). */
const stroked = (w) => String(Number((w / logo.TAB_LETTER.scale).toFixed(3)));
const A_STROKE = stroked(logo.letterWidth('A'));
const GREY = /#808080/i;

/* Each agent's icon sets as the window makes them, in a fresh storage folder, each file as a Uri with its path
   (chat/index.js gives vscode.Uri.file). */
function iconSets() {
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-icons-'));
  return { setOf: logo.tabIconSets({ extensionPath: CHAT, storageDir: storage, uri: (f) => ({ fsPath: f }) }), done: () => fs.rmSync(storage, { recursive: true, force: true }) };
}
const read = (f) => fs.readFileSync(f, 'utf8');

test("a chat tab of an Antigravity conversation has the A in its magenta for each state, a supervisor's a gold crown", () => {
  const { setOf, done } = iconSets();
  try {
    const set = setOf('antigravity');
    assert.ok(set, 'the tab has icons');
    assert.deepEqual(Object.keys(set).sort(), [...logo.ICON_STATES, ...logo.STEWARD_STATES].sort());
    for (const [state, files] of Object.entries(set)) {
      for (const theme of logo.THEMES) {
        const svg = read(files[theme].fsPath);
        assert.ok(svg.includes(`d="${logo.STEWARD_STATES.includes(state) ? logo.TAB_STEWARD.crown : A}"`), `${state}, ${theme}: the A, or a supervisor's crown`);
        assert.ok(svg.includes(MAGENTA), `${state}, ${theme}: in the magenta`);
        assert.doesNotMatch(svg, GREY, `${state}, ${theme}: no grey`);
      }
    }
    const big = `<g transform="${logo.letterTransform()}">`;
    assert.ok(read(set.stopped.dark.fsPath).includes(`<rect x="0" y="0" width="24" height="24" rx="4" fill="${MAGENTA}"/>${big}<path d="${A}" fill="none" stroke="#FFFFFF"`),
      'a started one: the square filling the icon, the A white and drawn large');
    assert.ok(read(set.closed.light.fsPath).includes(`<rect x="1.1" y="1.1" width="21.8" height="21.8" rx="2.9" fill="none" stroke="${MAGENTA}" stroke-width="2.2"/>${big}<path d="${A}" fill="none" stroke="${MAGENTA}"`),
      'one not started: the frame 2.2 wide, the A in the magenta, in a light theme too');
    const steward = read(set.stewardStopped.dark.fsPath);
    assert.ok(steward.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect x="0" y="0" width="24" height="24" rx="4" fill="${MAGENTA}"/><g transform="translate(`)
      && steward.includes(`<path d="${logo.TAB_STEWARD.crown}" fill="#FFD84A" stroke="#FFD84A"`) && !steward.includes(A),
      'a supervisor\'s: the magenta square with the gold crown in place of the A (TAB_STEWARD)');
    assert.equal(setOf('antigravity'), set, 'made once');
  } finally { done(); }
});

test('it is drawn as the other agents\' letter icons are, its colour and its letter its own', () => {
  const oc = logo.tabDrawings(CHAT, 'opencode');
  const ag = logo.tabDrawings(CHAT, 'antigravity');
  const blue = logo.blocksOf(read(path.join(ROOT, 'images', 'icon.svg'))).right.fill;
  for (const name of Object.keys(oc)) {
    const o = stroked(logo.letterWidth('O'));
    for (const theme of logo.THEMES) {
      assert.equal(ag[name][theme], oc[name][theme].split(blue).join(MAGENTA).split(logo.LETTERS.O).join(A)
        .split(`stroke-width="${o}"`).join(`stroke-width="${A_STROKE}"`), `${name}, ${theme}`);
    }
  }
  assert.deepEqual([logo.LETTERS.A, logo.TAB_BLOCKS.antigravity], [A, { colour: MAGENTA, letter: 'A' }], 'Agent Tower\'s icon has no block of its colour, so its colour is given');
});

test("a session list row of an Antigravity conversation draws the A in its magenta, its source's icon for each state", () => {
  const sources = require('../../../src/sources');
  const { setOf, done } = iconSets();
  try {
    const icons = sources.rowIconsOf({ rowIcons: setOf('antigravity') });
    assert.ok(icons, 'the source gives its rows an icon for each state, so the row draws no logo and no grey letter');
    for (const state of ['stopped', 'working', 'waiting', 'background', 'closed', 'closedWorking', 'closedWaiting', 'stewardStopped']) {
      const svg = read(icons[state].dark);
      assert.ok(svg.includes(MAGENTA) && svg.includes(`d="${state === 'stewardStopped' ? logo.TAB_STEWARD.crown : A}"`) && !GREY.test(svg), state);
    }
    assert.equal(sources.rowIconsOf({ rowIcons: setOf('nope') }), null, 'a source with none draws its logo, or else the grey letter');
  } finally { done(); }
});

test("the New bar's agent button and its menu draw Antigravity's framed A in its magenta, not the grey letter", () => {
  const sources = require('../../../src/sources');
  const { setOf, done } = iconSets();
  try {
    const closed = sources.rowIconsOf({ rowIcons: setOf('antigravity') }).closed;
    for (const theme of logo.THEMES) {
      const svg = read(closed[theme]);
      assert.ok(svg.includes(`stroke="${MAGENTA}" stroke-width="2.2"`) && !/<circle/.test(svg), `${theme}: the frame with no dot`);
    }
    const page = vm.createContext({ document: { createElement: () => ({}), createElementNS: () => ({}), createTextNode: (t) => t } });
    vm.runInContext(read(path.join(ROOT, 'src', 'page', 'session-row.js')), page);
    assert.match(decodeURIComponent(page.agentTowerSessionRow.letterLogo('Antigravity')), GREY, 'the grey letter stays for a source that gives no icon');
  } finally { done(); }
});

test("Antigravity's packed logo is its mark, its path as the official one has it, in its magenta", () => {
  const files = logo.logoFiles(CHAT, 'antigravity');
  assert.ok(files, 'a file beside its conversations');
  assert.equal(files.light, files.dark, 'one for both themes');
  const svg = read(files.dark);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 113 113" width="24" height="24">/, 'no fill on the root, which the page drops');
  assert.match(svg, new RegExp(`<path d="M89\\.6992 93\\.695C[^"]+Z" fill="${MAGENTA}"/>`), 'the colour on the path');
});

test('the hole above A\'s bar stays open once its strokes are drawn: at the bar\'s top edge the legs are at least 2 apart', () => {
  const n = logo.LETTERS.A.match(/-?\d+(?:\.\d+)?/g).map(Number);
  /* M x1 yFoot L xTop yTop L x2 yFoot M barX barY H barEnd */
  const [x1, yFoot, xTop, yTop, , , barX, barY] = n;
  const half = logo.letterWidth('A') / logo.TAB_LETTER.scale / 2;
  const slope = (xTop - x1) / (yFoot - yTop);
  const barTop = barY - half;
  const gap = 2 * ((barTop - yTop) * slope - half * Math.sqrt(1 + slope * slope));
  assert.ok(barX > x1 && Number.isFinite(barY), 'a bar between the legs');
  assert.ok(gap >= 2, `the hole is ${gap.toFixed(2)} wide at the bar's top edge, in the 24-unit box before the icon draws it larger`);
  assert.ok(logo.letterWidth('A') < logo.TAB_LETTER.width && logo.letterWidth('C') === logo.TAB_LETTER.width, 'A a little thinner than the others, which keep theirs');
});
