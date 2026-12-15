// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The toolbar under the message box on a narrow page, as Codex's composer has it, on the sidebar's home page (src/host/
 * chat-sidebar.js, media/codex-home.js) and on a conversation's page (media/codex-chrome.js and .css): the approval
 * mode shows only its icon while the page is no wider than 494px on a conversation's page and 472px on the home page,
 * where Codex's composer footer is 440px; the model
 * and IDE context show only theirs once the row has no room for their words; the approval mode's hover is "Change
 * permissions" and the model's "Select model" ("Select effort" while the choice is explicit) with Ctrl+Shift+M.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const HOME = require('../../media/codex-home.js');
const sidebarMod = require('../../src/host/chat-sidebar');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

test('the hovers are Codex\'s, on both pages', () => {
  for (const m of [CH, HOME]) {
    assert.deepEqual(m.MODE_HOVER, ['Change permissions']);
    assert.deepEqual(m.modelHover(false), ['Select model', 'Ctrl+Shift+M']);
    assert.deepEqual(m.modelHover(true), ['Select effort', 'Ctrl+Shift+M']);
  }
  assert.deepEqual(HOME.MODE_ICONS, { ask: 'person', 'auto-review': 'shield', 'full-access': 'warning', custom: 'gear' });
});

test('the home page\'s model and IDE context each sit in a box that gives up its words once the row has no room for them', () => {
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(html, /<span id="homeModelFit" class="home-fit" hidden><span class="home-fit-slot"><span class="home-fit-in"><button id="homeModel" class="home-tool"/);
  assert.match(html, /<span id="homeIdeFit" class="home-fit home-fit-natural" hidden><span class="home-fit-slot"><span class="home-fit-in"><button id="homeIde" class="home-tool"/);
  assert.match(html, /<span class="home-fit-size" aria-hidden="true">IDE context<\/span>/, 'a hidden copy of the words keeps their room');
  assert.match(html, /#home\.codex #homeTools \{ flex-wrap: nowrap; \}/, 'one row, as Codex\'s');
  assert.match(html, /\.home-fit \{ position: relative; display: flex; flex-direction: row-reverse; align-items: center; min-width: 28px; flex: 1 1 fit-content; \}/, 'the model takes the room left');
  assert.match(html, /\.home-fit\.home-fit-natural \{ flex: 0 1 auto; \}/, 'IDE context keeps its own');
  assert.match(html, /\.home-fit-slot \{ container: home-fit \/ inline-size; height: 28px; width: 1px; min-width: 0; flex: 1 1 auto; \}/);
  assert.match(html, /@container home-fit \(width < 1px\) \{\n\s+\.home-tool \.home-words \{ display: none; \}\n\s+\.home-tool \.home-ico \{ display: inline-flex; \}/);
  assert.match(html, /@media \(max-width: 472px\) \{\n\s+#homeMode \.home-ico \{ display: inline-flex; \}\n\s+#homeMode \.home-words \{ display: none; \}/, 'the approval mode by the page\'s width, where the footer of Codex\'s home page composer is 440px');
  for (const name of ['person', 'shield', 'warning', 'gear', 'gauge', 'code']) assert.ok(html.includes(`"${name}":"<svg`), `the ${name} icon`);
});

test('the home page puts each button\'s icon before its words, keeps the boxes\' copies of the words, and opens the model box on Ctrl+Shift+M', () => {
  const own = read('media', 'codex-home.js');
  assert.match(own, /iconWords\(modeBtn, MODE_ICONS\[H\.mode\] \|\| 'gear', mode\);/);
  assert.match(own, /iconWords\(modelBtn, effortIcon\(H\.effort\), label\);\n\s+sizeTo\(modelBtn, label\);/, 'the gauge of its effort');
  assert.match(own, /if \(!ideBtn\.querySelector\('\.home-words'\)\) \{ iconWords\(ideBtn, 'code', 'IDE context'\); ideBtn\.querySelector\('\.home-ico'\)\.after\(clearMark\(\)\); \}\n\s+sizeTo\(ideBtn, 'IDE context'\);/);
  assert.match(own, /hover\(modeBtn, \(\) => MODE_HOVER, \{ center: true, gap: TIP_GAP_MENU \}\);/);
  assert.match(own, /const \[words, key\] = modelHover\(CH\.sliderOf\(\{ set, model: H\.model, effort: H\.effort, picked: H\.picked \|\| H\.explicit === true \}\)\.kind !== 'default'\);\n\s+return \[\[words, \{ kbd: key, variant: 'tooltip' \}\]\];\n\s+\}, \{ center: true, gap: TIP_GAP_MENU \}\);/);
  assert.match(own, /hover\(ideBtn, ideTip, \{ center: true, tight: true \}\);/);
  assert.match(own, /if \(!H\.codex \|\| modelBtn\.hidden \|\| !CH\.modelKey\(e\)\) return;\n\s+e\.preventDefault\(\);\n\s+openModel\(\);/);
});

test('a conversation\'s page shows only the icons at the widths where Codex\'s composer does', () => {
  const css = read('media', 'codex-chrome.css');
  const at = (q) => { const i = css.indexOf(`@media (max-width: ${q}px) {`); assert.ok(i >= 0, `@media ${q}`); return css.slice(i, css.indexOf('\n}\n', i)); };
  const mode = at(494);
  assert.match(mode, /body\.cx-chrome \.cx-mode \.codicon \{\n\s+display: inline-flex;/);
  assert.match(mode, /body\.cx-chrome \.cx-mode \.cx-mode-words \{\n\s+display: none;/);
  assert.match(mode, /body\.cx-chrome \.cx-mode:not\(\[hidden\]\) \{/, 'a hidden mode button stays hidden');
  const both = at(302);
  assert.match(both, /body\.cx-chrome #model \.cx-model-ico \{\n\s+display: inline-flex;/);
  assert.match(both, /body\.cx-chrome #model \.model-name, body\.cx-chrome #model \.model-effort, body\.cx-chrome #ideCtx > span:not\(\.codicon\) \{\n\s+display: none;/);
  assert.match(css, /body\.cx-chrome \.cx-mode \.codicon, body\.cx-chrome #model \.cx-model-ico \{\n\s+display: none;/, 'the icons only on a narrow page');
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /modeBtn\.replaceChildren\(icon\(MODE_ICONS\[now \? now\.value : ''\] \|\| KIND_ICONS\[kind\] \|\| 'circle-outline'\), el\('span', 'cx-mode-words', word\)\);/);
  assert.match(own, /tip\(modeBtn, \(\) => \(modeSel && autoCustom\(modeSel\.value\) \? MODE_HOVER_AUTO : MODE_HOVER\), \{ around: true \}\);/);
  assert.match(own, /if \(!btn\.querySelector\('\.cx-model-ico'\)\) \{ const ico = icon\('dashboard'\); ico\.classList\.add\('cx-model-ico'\); btn\.prepend\(ico\); \}\n\s+btn\.removeAttribute\('title'\);/,
    'the pill\'s icon, and Codex\'s hover in place of the title');
  assert.match(own, /if \(\$\('model'\)\) tip\(\$\('model'\), modelTip, \{ around: true \}\);/);
});
