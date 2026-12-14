// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page of a Codex conversation that did not open, as Codex's own page has it (media/resume-failed.js): a red block
 * floating at the top in the middle, as wide as its words, with a close button after Retry that only puts it away, the
 * header's "New chat" and the placeholder of a conversation under way, "Ask for follow-up changes"; a message box that
 * takes words, a message from it that goes nowhere and stays in the box, and the model pill "Model unavailable", out
 * of use. A banner of another kind has none of this.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RF = require('../../media/resume-failed.js');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'resume-failed.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'resume-failed.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

test('the header and placeholder of such a page', () => {
  RF.decorate(null, true);
  assert.deepEqual(RF.head({ status: 'idle', title: '' }), { status: 'idle', title: 'New chat' });
  assert.deepEqual(RF.head(null), { status: 'idle', title: 'New chat' }, 'idle before the page has its head');
  assert.equal(RF.active(), true);
  assert.equal(CH.placeholderOf({ started: RF.active() }), 'Ask for follow-up changes', 'the placeholder Codex\'s page has there');
  RF.decorate(null, false);
  const h = { status: 'idle', title: 'Something' };
  assert.equal(RF.head(h), h, 'a banner of another kind leaves the header as it is');
  assert.equal(RF.active(), false);
});

test('chat.js draws them: the close button with each banner, the header through it, and the placeholder of a conversation under way', () => {
  const fn = PAGE.slice(PAGE.indexOf('function applyReadOnly(m)'), PAGE.indexOf('/* ---------- messages from the extension ---------- */'));
  assert.match(fn, /window\.ResumeFailed\.decorate\(heldBar, failed, icon\)/);
  assert.match(PAGE, /head: \(\) => \(window\.ResumeFailed \? window\.ResumeFailed\.head\(head\) : head\)/);
  assert.match(PAGE, /if \(CH && !goalMode && !childNote && window\.ResumeFailed && window\.ResumeFailed\.active\(\)\) input\.placeholder = CH\.placeholder\(\{ plan: T\.planOn\(lastOptions\), started: true \}\);/);
  assert.ok(PANEL.indexOf("media('resume-failed.js')") > 0 && PANEL.indexOf("media('resume-failed.js')") < PANEL.indexOf("media('chat.js')"));
  assert.match(PANEL, /media\('resume-failed\.css'\)/);
});

test('its close button puts the row away and does nothing else; the row is drawn in the theme\'s colours', () => {
  assert.match(OWN, /shut\.setAttribute\('aria-label', 'Close'\);/);
  assert.match(OWN, /shut\.addEventListener\('click', \(\) => \{ bar\.hidden = true; \}\);/);
  assert.doesNotMatch(OWN, /postMessage/, 'nothing goes to the extension');
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i);
  assert.match(CSS, /\.held-bar\[hidden\] \{\s*display: none;/);
});

/* A stand-in for an element: its attributes, the children querySelector finds by class, and what was removed. */
function stub(children = {}) {
  const attrs = { 'aria-disabled': 'true', title: 'This conversation is open elsewhere.' };
  return { inert: true, disabled: false, textContent: '', title: '', attrs, removed: [], children,
    removeAttribute(k) { delete attrs[k]; this.removed.push(k); }, setAttribute(k, v) { attrs[k] = String(v); },
    querySelector(sel) { return children[sel] || null; }, querySelectorAll(sel) { return children[sel] ? [children[sel]] : []; } };
}

test('such a page\'s box takes words, a message from it stays there, and the model pill says the model is unavailable', () => {
  RF.decorate(null, true);
  const form = stub();
  RF.composer(form);
  assert.equal(form.inert, false, 'the box takes words again');
  assert.deepEqual(form.removed.sort(), ['aria-disabled', 'title']);
  assert.equal(RF.refuse(), true, 'a message sent goes nowhere and stays in the box');
  const effort = { removed: false, remove() { this.removed = true; } };
  const name = { textContent: 'Default model' };
  const btn = stub({ '.model-name': name, '.model-effort': effort });
  RF.paintModel(btn);
  assert.deepEqual([name.textContent, effort.removed, btn.disabled, btn.attrs['aria-label']], ['Model unavailable', true, true, 'Model unavailable'],
    'the pill says "Model unavailable", without an effort, and is out of use');
  RF.decorate(null, false);
  const held = stub();
  RF.composer(held);
  assert.equal(held.inert, true, 'a banner of another kind leaves the box out of use');
  assert.equal(RF.refuse(), false);
  const other = stub({ '.model-name': { textContent: '5.5 High' } });
  RF.paintModel(other);
  assert.equal(other.children['.model-name'].textContent, '5.5 High');
});

test('chat.js asks it before sending, once the box is put out of use, and each time it names the model', () => {
  const submit = PAGE.slice(PAGE.indexOf('if (window.SendBlocked && window.SendBlocked.refuse()) return;'));
  assert.match(submit, /^if \(window\.SendBlocked && window\.SendBlocked\.refuse\(\)\) return;\n\s*if \(window\.ResumeFailed && window\.ResumeFailed\.refuse\(\)\) return;/);
  const ro = PAGE.slice(PAGE.indexOf('function applyReadOnly(m)'), PAGE.indexOf('function applyParent(m)'));
  assert.ok(ro.indexOf('form.inert = true;') < ro.indexOf('window.ResumeFailed.composer(form)'), 'after the box is put out of use');
  const pill = PAGE.slice(PAGE.indexOf('function paintModelBtn(loading)'), PAGE.indexOf('const effortBox ='));
  assert.match(pill, /if \(window\.ResumeFailed\) window\.ResumeFailed\.paintModel\(modelSel\);\n  \}/, 'last, after the pill is named');
});

test('the red block floats at the top in the middle, as wide as its words, as Codex\'s page draws it', () => {
  const block = (CSS.match(/\.held-bar\.held-error \{([^}]*)\}/) || [])[1] || '';
  for (const want of ['position: fixed;', 'top: 8px;', 'left: 50%;', 'transform: translateX(-50%);', 'width: max-content;', 'max-width: calc(100% - 16px);',
    'border-radius: 12px;', 'padding: 8px 12px;', 'font-size: 14px;']) {
    assert.ok(block.includes(want), want);
  }
  assert.match(CSS, /\.held-bar\.held-error \.held-retry \{[^}]*height: 24px;[^}]*border-radius: 10px;[^}]*font-size: 11px;/s, 'a small Retry');
  assert.match(CSS, /\.held-bar\.held-error \.held-close \{\s*border-radius: 50%;/, 'a round close button');
  assert.match(CSS, /body\.read-only\.cx-failed #composer \{\s*opacity: 1;/, 'the box not greyed');
  assert.match(CSS, /body\.cx-failed #slashBtn,\s*body\.cx-failed #ring \{\s*display: none;/, 'no commands button and no meter');
  /* Codex's page draws it from the theme's editor error colour: in a dark theme that red at 16% laid over the theme's
     dropdown background, its edge 84% over black, its words 25% over white, a light shadow, and Retry's edge the
     theme's words at 8%. */
  for (const want of ['background: var(--vscode-dropdown-background, var(--vscode-editor-background));',
    'border-color: color-mix(in srgb, var(--vscode-editorError-foreground) 84%, black);', 'color: color-mix(in srgb, var(--vscode-editorError-foreground) 25%, white);',
    'box-shadow: inset 0 0 0 100vmax color-mix(in srgb, var(--vscode-editorError-foreground) 16%, transparent), 0 4px 12px color-mix(in srgb, black 10%, transparent);'])
    assert.ok(block.includes(want), `dark: ${want}`);
  assert.doesNotMatch(CSS, /linear-gradient/, 'the red one plain colour over it, not a gradient, which the browser dithers');
  assert.doesNotMatch(CSS, /body\.vscode-dark \.held-bar\.held-error \{/, 'a dark theme takes the block as it is');
  assert.doesNotMatch(CSS, /--vscode-errorForeground\)/, 'nothing of it from the error colour');
  const retry = (CSS.match(/^\.held-bar\.held-error \.held-retry \{([^}]*)\}/m) || [])[1] || '';
  assert.ok(retry.includes('border-color: color-mix(in srgb, var(--vscode-foreground) 8%, transparent);'), "Retry's edge the theme's words at 8%");
  /* In a light theme and in the light high contrast one, 8% over the dropdown background and its words 52% over black;
     in the dark high contrast theme its words 75% over white. */
  const rule = (sel) => { const at = CSS.indexOf(`${sel} {`); return at < 0 ? '' : CSS.slice(at + sel.length + 2, CSS.indexOf('}', at)); };
  const light = rule('body.vscode-light .held-bar.held-error,\nbody.vscode-high-contrast-light .held-bar.held-error');
  for (const want of ['box-shadow: inset 0 0 0 100vmax color-mix(in srgb, var(--vscode-editorError-foreground) 8%, transparent), 0 4px 12px color-mix(in srgb, black 10%, transparent);',
    'color: color-mix(in srgb, var(--vscode-editorError-foreground) 52%, black);']) assert.ok(light.includes(want), `light: ${want}`);
  const hcDark = rule('body.vscode-high-contrast:not(.vscode-high-contrast-light) .held-bar.held-error');
  assert.ok(hcDark.includes('color: color-mix(in srgb, var(--vscode-editorError-foreground) 75%, white);'), 'dark high contrast: its words 75% over white');
  assert.doesNotMatch(CSS, /#send/, 'its send button lights up with words, as Codex\'s does');
});
