// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The toolbar under the message box on a narrow page, as Codex's composer has it, on the sidebar's home page (src/host/
 * chat-sidebar.js, media/codex-home.js) and on a conversation's page (media/codex-chrome.js and .css): the approval
 * mode shows only its icon while the home page is no wider than 472px, where Codex's composer footer is 440px (on a
 * conversation's page it is drawn as the other pages' mode, with its name, codex-shared-chrome.test.js); the model
 * and IDE context show only theirs once the home page's row has no room for their words, and on a conversation's page
 * IDE context does on a narrow page, the model keeping its name; the approval mode's hover is "Change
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
  for (const m of ['ask', 'auto-review', 'full-access', 'custom']) assert.equal(HOME.modeMark(m), CH.modeButtonMark(m), `${m}: the approval mode's icon is Codex's, as on a conversation's page (codex-panel-cx101icon2.test.js)`);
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
  for (const name of ['gauge', 'code']) assert.ok(html.includes(`"${name}":"<svg`), `the ${name} icon`);
});

test('the home page puts each button\'s icon before its words, keeps the boxes\' copies of the words, and opens the model box on Ctrl+Shift+M', () => {
  const own = read('media', 'codex-home.js');
  assert.match(own, /iconWords\(modeBtn, '', mode, modeMark\(H\.mode\)\);/);
  assert.match(own, /iconWords\(modelBtn, effortIcon\(H\.effort\), label\);\n\s+if \(parts\) modelWordsOn\(parts\);\n\s+else sizeTo\(modelBtn, label\);/, 'the gauge of its effort');
  assert.match(own, /if \(!ideBtn\.querySelector\('\.home-words'\)\) \{ iconWords\(ideBtn, 'code', 'IDE context'\); ideBtn\.querySelector\('\.home-ico'\)\.after\(clearMark\(\)\); \}\n\s+sizeTo\(ideBtn, 'IDE context'\);/);
  assert.match(own, /hover\(modeBtn, \(\) => MODE_HOVER, \{ center: true, gap: TIP_GAP_MENU \}\);/);
  assert.match(own, /const \[words, key\] = modelHover\(CH\.sliderOf\(\{ set, model: H\.model, effort: H\.effort, picked: H\.picked \|\| H\.explicit === true \}\)\.kind !== 'default'\);[\s\S]{0,300}return \[\.\.\.\(own \? \[own\] : \[\]\), \[words, \{ kbd: key, variant: 'tooltip' \}\]\];\n\s+\}, \{ center: true, gap: TIP_GAP_MENU \}\);/);
  assert.match(own, /hover\(ideBtn, ideTip, \{ center: true, tight: true \}\);/);
  assert.match(own, /if \(!H\.codex \|\| modelBtn\.hidden \|\| !CH\.modelKey\(e\)\) return;\n\s+e\.preventDefault\(\);\n\s+e\.stopImmediatePropagation\(\);\n\s+openModel\(\);/);
});

test("a conversation's page shows only IDE context's icon where Codex's composer footer has no room for its words, and keeps the model's name, on its own line there as on the other pages", () => {
  const css = read('media', 'codex-chrome.css');
  assert.ok(!/@container tools \(max-width: \d+px\) \{\n\s+body\.cx-chrome #tools #ideCtx/.test(css), "no rule by the row's width for IDE context: the room Codex's footer would leave its words decides");
  assert.ok(read('media', 'codex-chrome.js').includes("mark(footerFits() ? [] : ['ide']);"), 'the narrow box marks IDE context by that room (footerFits)');
  assert.ok(!/@media \(max-width: \d+px\) \{\n\s+body\.cx-chrome #ideCtx/.test(css), "no rule by the window's width for IDE context's words, which the row's own width decides");
  assert.ok(!css.includes('cx-model-ico'), 'no icon of the model in place of its name');
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /mark\.innerHTML = modeButtonMark\(now \? now\.value : '', kind\);\n\s+modeBtn\.replaceChildren\(mark, el\('span', 'cx-mode-words', word\)\);/);
  assert.match(own, /tip\(modeBtn, \(\) => MODE_HOVER, \{ around: true \}\);/);
  assert.ok(!own.includes('cx-model-ico'), 'the pill has no icon of its own');
  assert.match(own, /\/\* The hover is Codex's \(modelTip\) rather than the page's title\. \*\/\n\s+btn\.removeAttribute\('title'\);/, "Codex's hover in place of the title");
  assert.match(own, /if \(\$\('model'\)\) tip\(\$\('model'\), modelTip, \{ around: true \}\);/);
});
