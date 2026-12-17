// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three things of Codex's composer on a Codex conversation's page and the sidebar's home page:
 *   IDE context      drawn only while it is on, a click turning it off and /ide, in Codex's words, on again; the home
 *                    page has "/" with Goal, IDE context and Plan mode for it
 *   the effort       a model picked from the list takes its effort as Codex's composer gives it (media/codex-chrome.js
 *                    pickEffort, the same as the engine's src/engines/codex/effort-pick.js), and a model's slider has the
 *                    efforts Codex's model controls offer and the one in use, its arrow keys going on stepping
 *   the home page's  the information and chime buttons a conversation's page has, after the approval mode
 *   toolbar
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const HOME = require('../../media/codex-home.js');
const C = require('../../media/composer.js');
const ENGINE = require('../../../src/engines/codex/effort-pick.js');
const sidebarMod = require('../../src/host/chat-sidebar');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

/* Models as the home page and the effort box know them, and as model/list gives them to the engine. */
const PAGE = {
  astra: { id: 'codex/gpt-6.3-astra', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'], defaultEffort: 'low' },
  luna: { id: 'codex/gpt-6-luna', efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'medium' },
  sol: { id: 'codex/gpt-5.6-sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], defaultEffort: 'low' },
  five: { id: 'codex/gpt-5.5', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' },
  plain: { id: 'codex/gpt-plain', efforts: [], defaultEffort: 'low' },
};
const listed = (m) => (m ? { supportedReasoningEfforts: m.efforts.map((reasoningEffort) => ({ reasoningEffort })), defaultReasoningEffort: m.defaultEffort } : null);
const CASES = [
  [null, 'ultra', 'sol', 'medium'], [null, 'high', 'sol', 'high'], [null, '', 'sol', 'medium'], ['five', 'high', 'sol', 'high'],
  ['sol', 'ultra', 'five', 'medium'], ['sol', 'max', 'luna', 'medium'], ['luna', 'max', 'sol', 'low'], ['astra', 'persistent', 'sol', 'ultra'],
  ['astra', 'persistent', 'astra', 'persistent'], ['five', 'medium', 'plain', 'low'], ['five', 'xhigh', 'luna', 'xhigh'],
];

test('a model picked from the list takes the effort Codex\'s composer gives it, on the page as in the engine', () => {
  for (const [from, effort, to, want] of CASES) {
    const page = CH.pickEffort({ from: from ? PAGE[from] : null, effort, to: PAGE[to] });
    const engine = ENGINE.effortAfterPick({ from: listed(from ? PAGE[from] : null), effort, to: listed(PAGE[to]) });
    assert.deepEqual([page, engine], [want, want], `${from || 'a model Codex does not list'} at ${effort || 'no effort'} to ${to}`);
  }
  assert.deepEqual([...CH.OFFERED_EFFORTS], [...ENGINE.OFFERED], 'the efforts the model controls offer');
  assert.deepEqual(HOME.pickModel([PAGE.five, PAGE.sol], 'codex/gpt-5.6-sol', 'high', 'codex/gpt-5.5'), { model: 'codex/gpt-5.6-sol', effort: 'high' });
  assert.deepEqual(HOME.pickModel([PAGE.five, PAGE.sol], 'codex/gpt-5.5', 'ultra', 'codex/gpt-5.6-sol'), { model: 'codex/gpt-5.5', effort: 'medium' });
});

test('a model\'s slider has the efforts the model controls offer, and the one in use', () => {
  const at = (effort) => CH.sliderOf({ model: PAGE.sol.id, effort, picked: true, efforts: PAGE.sol.efforts });
  assert.deepEqual(at('medium').stops.map((s) => s.name), ['Light', 'Medium', 'High', 'Extra High', 'Ultra'], 'Max is not offered');
  assert.deepEqual([at('ultra').at, at('ultra').stops.length], [4, 5], 'Ultra the last of five');
  assert.deepEqual(at('max').stops.map((s) => s.effort), ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], 'Max while it is the one in use');
  assert.deepEqual(CH.sliderOf({ model: PAGE.five.id, effort: 'high', efforts: PAGE.five.efforts }).stops.length, 4);
});

test('a conversation\'s page: IDE context only while it is on, /ide in Codex\'s words', () => {
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /ideBtn\.classList\.toggle\('cx-off', !ideBtn\.classList\.contains\('on'\)\);\n\s+ideBtn\.setAttribute\('aria-label', IDE_OFF\);\n\s+ideBtn\.removeAttribute\('aria-pressed'\);/,
    'hidden by its class while off, so that /ide, which lists the button while it is not hidden, stays in the slash menu');
  assert.match(read('media', 'codex-chrome.css'), /body\.cx-chrome #planToggle\.cx-off, body\.cx-chrome #ideCtx\.cx-off, body\.cx-chrome \.reply-branch \{\n\s+display: none;/);
  assert.match(read('media', 'codex-chrome.css'), /body\.cx-chrome #tools #ideCtx\.on:not\(:hover, :focus-visible\) \{\n\s+background: transparent;/, 'drawn as a plain control, not a lit switch, with no fill at rest as Codex\'s (codex-panel-cx101toolbar.test.js)');
  assert.equal(CH.IDE_OFF, 'Turn off IDE context');
  assert.deepEqual([CH.ideSlashWords(true), CH.ideSlashWords(false)], ['Turn IDE context off', 'Include current selection, open files, and other context from your IDE']);
  assert.match(own, /const d = row\.querySelector\('\.menu-desc'\);\n[\s\S]*?if \(it\.name === 'ide' && d\) d\.textContent = ideSlashWords\(!!ideBtn && ideBtn\.classList\.contains\('on'\)\);/);
});

test('the home page: IDE context only while it is on, and "/" with Goal, IDE context and Plan mode among its rows', () => {
  const own = read('media', 'codex-home.js');
  assert.match(own, /ideBtn\.hidden = H\.ide !== true;/);
  assert.match(own, /ideBtn\.addEventListener\('click', \(\) => setIde\(false\)\);/, 'a click turns it off');
  assert.deepEqual(HOME.slashToken('/ide', 4), { start: 0, end: 4, query: 'ide' });
  assert.deepEqual([HOME.slashToken('/', 1), HOME.slashToken('say /ide', 8), HOME.slashToken('/ide now', 8)], [{ start: 0, end: 1, query: '' }, null, null], 'only at the start of the box, with no space');
  assert.deepEqual(HOME.slashRows('').filter((r) => ['goal', 'ide', 'plan'].includes(r.id)).map((r) => [r.name, r.description]), [['Goal', 'Set a goal to keep pursuing'], ['IDE context', 'Turn IDE context off'], ['Plan mode', 'Turn plan mode on']]);
  assert.deepEqual(HOME.slashRows('ide', { ide: false }).map((r) => [r.id, r.description]), [['ide', 'Include current selection, open files, and other context from your IDE']]);
  assert.deepEqual([HOME.slashRows('plan', { plan: true })[0].description, HOME.slashRows('nothing').length], ['Turn plan mode off', 0]);
  assert.match(own, /else if \(it\.id === 'ide'\) setIde\(H\.ide !== true\);/);
});

test('the home page\'s information and chime buttons, after the approval mode, as a conversation\'s page has them', () => {
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  const tag = `<button id="homeInfo" class="home-tool" type="button" title="${C.INFO_TITLE}" aria-label="${C.INFO_TITLE}" hidden>&#8505;</button>`;
  assert.ok(html.includes(`<button id="homeMode" class="home-tool" type="button" aria-haspopup="menu"></button>${tag}<button id="homeSound" class="home-tool" type="button" hidden>&#9834;</button>`),
    "Claude Code Plus's words on the information button");
  assert.match(html, /<div id="homeInfoBox" role="dialog" hidden><\/div><\/form>/);
  assert.match(html, /#homeSound\.muted \{ opacity: 0\.4; text-decoration: line-through; \}/);
  const kit = fs.readFileSync(path.join(ROOT, 'media', 'kit.js'), 'utf8');
  assert.ok(html.includes(`<script nonce="n0nce">${kit}</script>`), 'the kit, whose chime the chime button plays as the chimes come back on');
  assert.match(html, /kit: \(\) => window\.agentTowerKit \}\)/);
  assert.deepEqual(HOME.INFO_ROWS, [{ label: 'Session', value: 'no session id yet' }], "no conversation is started on the home page yet: Claude Code Plus's words for it");
  assert.equal(HOME.INFO_TITLE, C.INFO_TITLE);
  assert.deepEqual([HOME.chimeTitle(true), HOME.chimeTitle(false)], [C.chimeTitle(true, 'Codex'), C.chimeTitle(false, 'Codex')]);
  for (const [b, f, w, v] of [[{ left: 100, top: 860 }, { left: 20, bottom: 900 }, 422, 1200], [{ left: 200, top: 700 }, { left: 10, bottom: 760 }, 422, 300]]) {
    assert.deepEqual(HOME.infoPlace(b, f, w, v), C.infoPlace(b, f, w, v), "placed as a conversation's box");
  }
  assert.match(html, /#homeInfoBox \{ position: absolute; bottom: calc\(100% \+ 6px\); z-index: 10; width: 400px; max-width: calc\(100vw - 32px\); box-sizing: content-box; padding: 8px 10px; font-size: 11px; line-height: 1\.5;/);
  assert.match(html, /\.home-info-label \{ flex: 0 0 72px;/);
  assert.match(html, /\.home-info-value\.copied \{ opacity: 0\.6; \}/);
  assert.doesNotMatch(html, /home-info-all/, 'no Copy all');
  const own = read('media', 'codex-home.js');
  assert.match(own, /api\.postMessage\(\{ type: 'homeSound', on: s\.on \}\);/);
  assert.match(own, /if \(s\.on && kit && typeof kit\.chime === 'function'\) \{ try \{ kit\.chime\('done'\); \}/);
  assert.match(own, /api\.postMessage\(\{ type: 'homeCopy', text \}\);\n\s*b\.textContent = 'copied';\n\s*b\.classList\.add\('copied'\);\n\s*setTimeout\(\(\) => \{ b\.classList\.remove\('copied'\); b\.textContent = text; \}, INFO_COPIED_MS\);/,
    "a copied value says so in its place, as a conversation's box");
  assert.equal(HOME.INFO_COPIED_MS, C.INFO_COPIED_MS);
  assert.match(own, /if \(m\.type === 'homeTools' && H\.codex\) \{ toolsFrom\(m\); paint\(\); return true; \}/);
});

test('the two buttons stay in the toolbar\'s row only while it has room for them, else they go to a line of their own', () => {
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(html, /<div id="homeToolsLine" hidden><\/div><button id="start" /, 'the line under the row');
  assert.match(html, /#home\.codex\.home-two-lines #start \{ bottom: 35px; \}/, 'the send button staying on the row');
  assert.deepEqual([HOME.ROW_KEEP, HOME.ROW_AGAIN], [8, 16], 'the room Codex\'s composer keeps for them, and the more it wants to bring them back');
  const own = read('media', 'codex-home.js');
  assert.match(own, /if \(toolsAt === 'row'\) \{\n\s+intoRow\(\);\n\s+const left = room\(\);\n(\s+\/\*[^]*?\*\/\n)?\s+if \(left >= ROW_KEEP \+ TOOLS_GAP\) return;/, 'in the row while ROW_KEEP is left before the model');
  assert.match(own, /if \(free < 0 \|\| \(toolsNeed >= 0 && free < toolsNeed \+ ROW_KEEP \+ ROW_AGAIN\)\) return;/, 'back only with the room they took and ROW_AGAIN more, and not while the model shows only its icon');
  assert.match(own, /if \(w < 1\) return -1;/, 'no room once the model or IDE context shows only its icon');
  assert.match(own, /chips\.hidden = !list\.length;\n\s+placeTools\(\);/, 'placed again each time the toolbar is drawn');
});
