// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex page has as Codex's own has it, on a conversation's page and the sidebar's home page:
 *   a sub-agent's header   a back button, then its dot and name while the conversation that started it lists it, or
 *                          its own title then its dot and nickname once that one does not (its last turn stopped or
 *                          failed); the title in Codex's 12px, the names in its medium weight; the title opens Recent
 *                          chats
 *   a read-only sub-agent  no message box, no line saying why, and no text taken for the box from elsewhere
 *   Share feedback         Codex's words on a conversation's page as on the home page, with Learn more, and no copy
 *                          kept on this machine
 *   the home page's "/"    Codex's matching: the words may skip to later words of a name, the best first
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const HOME = require('../../media/codex-home.js');
const COMPOSER = require('../../media/codex-composer.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const OWN = read('media', 'codex-chrome.js');
const CSS = read('media', 'codex-chrome.css');
const COMPOSER_JS = read('media', 'codex-composer.js');
const COMPOSER_CSS = read('media', 'codex-composer.css');
const rule = (css, sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return css.slice(i, css.indexOf('}', i)); };

test('a sub-agent\'s header: its dot and name while listed, its own title, dot and nickname once its last turn stopped or failed', () => {
  const child = CH.childHead({ parent: { id: 'p1', title: 'Spawn a checker', agentName: 'Cx checker', nickname: 'Parfit', ownTitle: '[KS] Spawn one sub-agent named cx checker to check the Octo…' }, open: true });
  assert.deepEqual(CH.childTitle(child, true), { dotName: 'Cx checker' });
  assert.deepEqual(CH.childTitle(child, false), { words: '[KS] Spawn one sub-agent named cx checker to check the Octo…', nick: 'Parfit' });
  assert.deepEqual(CH.childTitle({ ...child, nickname: '' }, false), { words: child.ownTitle }, 'with no nickname, the title alone');
  assert.deepEqual(CH.childTitle({ ...child, name: '', nickname: '' }, true), { words: child.ownTitle }, 'with no name and no nickname, the title alone');
  const fig = (reason) => ({ kind: 'figures', turn: 't', reason });
  assert.equal(CH.childListed([fig('endTurn')], false), true);
  assert.equal(CH.childListed([fig('aborted'), { kind: 'text' }], false), false, 'stopped: Codex\'s list no longer has it');
  assert.equal(CH.childListed([fig('error')], false), false, 'failed: nor then');
  assert.equal(CH.childListed([fig('aborted')], true), true, 'running again: listed');
  assert.equal(CH.childListed([fig('aborted'), fig('endTurn')], false), true, 'the last turn decides');
  assert.equal(CH.childListed([], false), true);
  assert.match(OWN, /const t = childTitle\(child, childListed\(items, !!h && h\.status && h\.status !== 'idle'\)\);/);
  assert.match(OWN, /if \(t\.dotName\) named\.append\(\.\.\.dotOf\(\), el\('span', 'cx-head-name', t\.dotName\)\);/);
  assert.match(OWN, /nick\.append\(\.\.\.dotOf\(\), el\('span', 'cx-head-name', t\.nick\)\);/);
  assert.match(read('media', 'chat.js'), /items: \(\) => ordered\.map\(\(e\) => e\.item\),/, 'the page\'s rows reach the header');
});

test('the header as Codex\'s: a back button of its own, the title in 12px, names in medium weight', () => {
  assert.match(OWN, /const backBtn = el\('button', 'cx-head-back'\);[\s\S]*?backBtn\.setAttribute\('aria-label', 'Back'\);[\s\S]*?bar\.append\(backBtn, titleBtn, acts\);/);
  assert.match(OWN, /backBtn\.hidden = !child;/, 'only on a sub-agent\'s page');
  assert.match(rule(CSS, '.cx-head'), /padding: 4px 8px 2px 12px;/, 'the back button 12px from the edge, the line where Codex\'s is');
  const back = rule(CSS, '.cx-head-back');
  assert.match(back, /width: 18px;\s*height: 18px;\s*margin-right: -4px;/, '18px, 4px before the title');
  assert.match(rule(CSS, '.cx-head-back .codicon'), /font-size: 12px;/);
  const title = rule(CSS, '.cx-head-title');
  assert.match(title, /gap: 4px;/);
  assert.match(title, /padding: 0 4px 0 1px;/, 'the first letter 13px from the edge');
  assert.match(title, /font-size: 12px;\s*line-height: 18px;/, 'Codex\'s 12px');
  assert.match(rule(CSS, '.cx-head-name'), /font-weight: 500;/, 'Codex\'s medium weight');
  assert.match(rule(CSS, '.cx-head-words'), /text-overflow: ellipsis;/);
});

test('a read-only sub-agent\'s page has no message box, no line saying why, and takes no text for the box', () => {
  assert.deepEqual(CH.NO_BOX_TAKES, ['draftMessage', 'prefill', 'compose', 'focus']);
  assert.match(OWN, /if \(m\.type === 'readOnly'\) \{\n\s+noBox = m\.child === true;\n\s+document\.body\.classList\.toggle\('cx-child-ro', noBox\);/);
  assert.match(OWN, /handles: \(type\) => \/\^cxChrome\[A-Z\]\/\.test\(String\(type \|\| ''\)\) \|\| \(noBox && NO_BOX_TAKES\.includes\(type\)\),/);
  assert.match(OWN, /if \(m\.type === 'draftMessage'\) \{ api\.postMessage\(\{ type: 'messageDrafted', id: m\.id, ok: false, noBox: true \}\); return; \}/);
  assert.match(OWN, /if \(m\.type === 'prefill'\) \{ api\.postMessage\(\{ type: 'prefilled', id: m\.id, ok: false, noBox: true \}\); return; \}/);
  for (const sel of ['#heldBar', '#composer', '.cx-where', '.cx-upgrade-wrap', '#queued', '#implementAsk']) {
    assert.ok(CSS.includes(`body[data-agent="Codex"].cx-child-ro ${sel}`), `hides ${sel}`);
  }
  assert.match(CSS, /body\[data-agent="Codex"\]\.cx-child-ro #implementAsk \{\n\s+display: none !important;/);
});

test('a conversation\'s Share feedback dialog has Codex\'s words, as on the home page, and no Save locally', () => {
  assert.deepEqual(COMPOSER.FEEDBACK_WORDS, { title: 'Share feedback', details: 'Share details (required)', logs: 'Include ChatGPT diagnostic logs',
    fine: 'Your feedback can be used to improve ChatGPT.', learn: 'Learn more', submit: 'Submit', close: 'Close dialog' });
  assert.equal(HOME.FEEDBACK_WORDS, COMPOSER.FEEDBACK_WORDS, 'one set of words for both pages');
  assert.equal(COMPOSER.FEEDBACK_LEARN, 'https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance');
  assert.ok(!/Save locally|Include Codex diagnostic|Codex sends your feedback/.test(COMPOSER_JS), 'no copy saved on this machine, no words of its own');
  assert.match(COMPOSER_JS, /logs\.append\(tick, el\('span', '', W\.logs\)\);/);
  assert.match(COMPOSER_JS, /learn\.addEventListener\('click', \(\) => api\.postMessage\(\{ type: 'codexOpenUrl', url: FEEDBACK_LEARN \}\)\);\n\s+fine\.append\(learn, '\.'\);/);
  assert.match(COMPOSER_JS, /x\.setAttribute\('aria-label', W\.close\);/);
  assert.match(COMPOSER_JS, /const box = el\('div', 'cx-dialog cx-feedback'\);/);
  assert.match(rule(COMPOSER_CSS, '.cx-dialog.cx-feedback'), /padding: 20px;[\s\S]*border-radius: 20px;/, 'the home page\'s card');
  assert.match(rule(COMPOSER_CSS, '.cx-feedback .cx-dialog-foot button'), /border-radius: 9999px;/);
});

test('the home page\'s "/" matches as Codex\'s menu does', () => {
  const names = (q) => HOME.slashRows(q, { init: true }).map((r) => r.name);
  assert.deepEqual(names('in'), ['Init']);
  assert.deepEqual(names('i'), ['Init', 'IDE context'], 'the best first');
  assert.deepEqual(names('pm'), ['Plan mode'], 'a later word\'s start');
  assert.deepEqual(names('ic'), ['IDE context']);
  assert.deepEqual(names('od'), ['Plan mode'], 'a run inside a word that ends the words');
  assert.deepEqual(names('e'), ['Plan mode', 'Feedback', 'IDE context']);
  assert.deepEqual(names('cp'), ['MCP'], 'by its id too');
  assert.deepEqual([names('fb'), names('ma')], [[], []]);
  /* Scores as Codex's matcher gives them for these. */
  assert.deepEqual(['Plan mode', 'plan-mode', 'MCP', 'Feedback'].map((n) => HOME.slashMatcher('pm')(n)), [109891, 109911, 0, 0]);
  assert.equal(HOME.slashMatcher('')('Plan mode'), 0, 'no words, no score');
  assert.ok(HOME.slashMatcher('in')('Init') > HOME.slashMatcher('i')('IDE context'));
  assert.deepEqual(names(''), ['Feedback', 'Goal', 'IDE context', 'Init', 'MCP', 'Plan mode', 'Status'], 'all of them by name with no words');
});

test('Ultra is Codex\'s highlighted effort and Persistent\'s band takes Codex\'s purples, on both pages, with its lights', () => {
  assert.equal(CH.isMax('ultra'), true);
  assert.equal(CH.isMax('xhigh'), false);
  const own = read('media', 'codex-chrome.js');
  const home = read('media', 'codex-home.js');
  assert.match(own, /const max = !apart\.on && !!stops\[at\] && isMax\(stops\[at\]\.effort\);/);
  assert.match(own, /const track = el\('div', `cx-effort-track\$\{max \? ' max' : ''\}`\);/);
  assert.match(home, /const max = !apart\.on && !!stops\[at\] && CH\.isMax\(stops\[at\]\.effort\);/);
  assert.match(home, /const track = node\('div', `home-effort-track\$\{max \? ' max' : ''\}`\);/);
  /* Codex's colours from the theme's chart purple and blue, the same on both pages. */
  const vars = rule(CSS, 'body[data-agent="Codex"]');
  assert.match(vars, /--cx-purple-deep: color-mix\(in srgb, var\(--cx-chart-purple\) 36%, black\);/);
  assert.match(vars, /--cx-persistent: color-mix\(in srgb, var\(--cx-chart-purple\) 52%, black\);/);
  assert.match(vars, /--cx-persistent-text: color-mix\(in srgb, var\(--cx-chart-purple\) 50%, white\);/);
  assert.match(vars, /--cx-max-fill: linear-gradient\(90deg, color-mix\(in srgb, var\(--cx-chart-blue\) 60%, var\(--cx-chart-purple\)\), var\(--cx-chart-purple\) 55%,\s*color-mix\(in srgb, var\(--cx-chart-purple\) 72%, var\(--cx-chart-blue\)\)\);/);
  assert.match(vars, /--cx-orbit-fill: linear-gradient\(90deg, var\(--cx-purple-deep\) 0% 20%, var\(--cx-persistent\) 43%, var\(--cx-purple-deep\) 65% 84%, var\(--cx-persistent\) 100%\);/);
  assert.match(CSS, /body\.vscode-light\[data-agent="Codex"\], body\.vscode-high-contrast-light\[data-agent="Codex"\] \{\n\s+--cx-persistent-text: var\(--cx-persistent\);/, 'the solid purple for its title on a light theme');
  assert.match(rule(CSS, '.cx-effort-name.cx-max, .cx-effort-pair-effort.cx-max'), /color: var\(--cx-chart-purple\);/);
  assert.match(rule(CSS, '.cx-effort-track.max .cx-effort-fill'), /background: var\(--cx-max-fill\);/);
  assert.match(rule(CSS, '.model-effort-box.cx-effort .cx-effort-track.max .cx-effort-stop:not(.current)'), /opacity: 0;/, 'the stops faded out');
  assert.match(rule(CSS, '.cx-effort-row.orbit'), /background: var\(--cx-orbit-fill\);/);
  assert.match(rule(CSS, '.cx-effort-name.cx-orbit'), /color: var\(--cx-persistent-text\);/);
  assert.match(rule(CSS, '.cx-effort-persistent.current'), /color: var\(--cx-persistent\);/);
  assert.match(rule(CSS, '.cx-effort-name'), /font-weight: 400;/, 'the title not bold, as Codex\'s');
  const html = require('../../src/host/chat-sidebar').emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(html, /--home-purple-deep: color-mix\(in srgb, var\(--home-chart-purple\) 36%, black\);/);
  assert.match(html, /body\.vscode-light, body\.vscode-high-contrast-light \{ --home-persistent-text: var\(--home-persistent\); \}/);
  assert.match(html, /\.home-effort-name\.home-max \{ color: var\(--home-chart-purple\); \}/);
  assert.match(html, /\.home-effort-track\.max \.home-effort-stop:not\(\.current\) \{ opacity: 0;/);
  assert.match(html, /\.home-effort-name \{ font-weight: 400; \}/);
  assert.ok(!/rgb\(216 192 235\)|rgb\(122 74 160\)|rgb\(92 67 112\)|rgb\(64 46 77\)/.test(html + CSS), 'no colours of one theme left');
  /* The lights: 29 on ellipses and one per stop, at Codex's speeds; none while the system asks for less motion. */
  assert.equal(CH.SPARKS.length, 29);
  assert.ok(CH.SPARKS.every((s) => s.speed >= 35 && s.speed <= 71 && s.radius >= 0.6 && s.radius < 1.6));
  const at = CH.sparksAt({ width: 230, stops: [0.1, 0.3, 0.5, 0.7, 0.9], spin: 2 });
  assert.equal(at.length, 34);
  assert.ok(at.every((p) => p.x >= 0 && p.x <= 230 && p.y >= 2 && p.y <= 22), 'on the band');
  assert.ok(at.slice(29).every((p) => p.r === 1.8), 'the stops\' lights a little larger');
  const spread = CH.sparksAt({ width: 230, stops: [], gather: 0 });
  assert.deepEqual(spread.map((p) => Math.round(p.x)), CH.SPARKS.map((s) => Math.round(230 * s.x)), 'picked just now, each light starts where it sits along the band');
  const reduced = { ownerDocument: { defaultView: { matchMedia: () => ({ matches: true }), requestAnimationFrame: () => { throw new Error('drawn'); } } }, getContext: () => ({}) };
  assert.equal(typeof CH.orbitSparks(reduced, {}), 'function', 'with less motion asked for, nothing is drawn');
  for (const [src, cls, was] of [[own, 'cx-effort-sparks', 'orbitWas'], [home, 'home-effort-sparks', 'H.orbitWas']]) {
    assert.ok(src.includes(`'${cls}'`), cls);
    assert.ok(src.includes(`const joined = !${was};`), `${cls}: picked just now or open already`);
  }
});

test('the home page\'s message box is as tall as Codex\'s, so its toolbar sits where Codex\'s does', () => {
  const html = require('../../src/host/chat-sidebar').emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(html, /#home\.codex #homeInput \{ padding: 13px 44px 8px 11px; line-height: 20px; min-height: 61px; height: 61px; \}/, '14px over two lines of 20px and 8px to the toolbar, the border inside those');
  assert.match(html, /#home\.codex \{ margin: 0 -4px 4px; \}/, '16px from the page\'s foot');
  assert.match(html, /#home\.codex #homeTools \{ position: static; flex-wrap: wrap; padding: 0 43px 7px 7px; \}/);
  assert.match(html, /#homeToolsLine \{ display: flex; gap: 5px; align-items: center; padding: 0 7px 7px; \}/);
  assert.match(html, /#home\.codex #start \{ bottom: 7px; \}/);
});
