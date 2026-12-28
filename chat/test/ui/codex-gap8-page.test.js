// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex page draws as Codex's own draws it, on a conversation's page and on the sidebar's home page:
 *   Share feedback   one dialog built and styled once for both pages, at Codex's sizes: 20px inside, the title at
 *                    16px, round 31px chips, the details at 12px, a 14px logs box, the line 16px from each side, and
 *                    Submit 28px high with room for its spinner. Like Codex's, the dialog is not modal: its keys work
 *                    only while the focus is in it
 *   the effort       a stop that is neither Ultra nor Persistent: a white 28px knob on a 24px track with 4px ticks,
 *                    no focus ring of its own, the effort's name at 14px in the chart blue's tint and the model under
 *                    it at 11px in the text colour at 65%
 *   the MCP list     two lines a server, 42px apart, the whole row dimmed to half
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const COMPOSER = require('../../media/codex-composer.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
/* codex-chrome.css and the model popup's sheet after it, as a conversation's page loads them. */
const CSS = read('media', 'codex-chrome.css') + read('media', 'codex-model-popup.css');
/* The Share feedback dialog's sheet and codex-composer.css after it, as a conversation's page loads them. */
const COMPOSER_CSS = read('media', 'codex-feedback-dialog.css') + read('media', 'codex-composer.css');
const rule = (css, sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return css.slice(i, css.indexOf('}', i)); };
const homeHtml = () => require('../../src/host/chat-sidebar').emptyPage('n0nce', { csp: 'x', head: '', tail: '' });

/* A page of elements enough for the dialog: children, classes, attributes, listeners, the fields it sets, the focus and
   the document's own listeners. */
function fakeDocument() {
  const doc = { activeElement: null, listeners: {} };
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn); };
  /* A key pressed where the focus is, sent to the document's keydown listeners. */
  doc.press = (key, more = {}) => {
    const ev = { key, target: doc.activeElement, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...more };
    for (const fn of [...(doc.listeners.keydown || [])]) fn(ev);
    return ev;
  };
  const make = (tag) => {
    const e = {
      tagName: tag.toUpperCase(), children: [], parent: null, attrs: {}, dataset: {}, listeners: {}, className: '', value: '', checked: false, disabled: false,
      text: '', html: '', focused: false,
      get textContent() { return this.text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
      set textContent(t) { this.text = String(t); this.children = []; },
      get innerHTML() { return this.html; },
      set innerHTML(h) { this.html = String(h); this.children = []; },
      get firstChild() { return this.children[0] || null; },
      classList: null,
      append(...xs) { for (const x of xs) { if (x && typeof x === 'object') x.parent = this; this.children.push(x); } },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
      fire(type, ev = {}) { const e2 = { target: this, preventDefault() {}, stopPropagation() {}, ...ev }; for (const fn of this.listeners[type] || []) fn(e2); },
      focus() { this.focused = true; doc.activeElement = this; },
      contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
      querySelectorAll() { return elements(this).slice(1).filter((x) => ['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(x.tagName) || 'tabindex' in x.attrs); },
    };
    e.classList = {
      contains: (c) => e.className.split(/\s+/).includes(c),
      toggle: (c, on) => { const set = new Set(e.className.split(/\s+/).filter(Boolean)); if (on) set.add(c); else set.delete(c); e.className = [...set].join(' '); },
    };
    return e;
  };
  doc.createElement = make;
  return doc;
}
const elements = (root) => [root, ...root.children.filter((c) => c && typeof c === 'object').flatMap(elements)];
const byClass = (root, cls) => elements(root).filter((e) => e.classList.contains(cls));

function openDialog(kinds = [{ id: 'bug', label: 'Bug' }, { id: 'other', label: 'Other' }]) {
  const was = global.document;
  const doc = fakeDocument();
  global.document = doc;
  const sent = [];
  const seen = { learn: 0, closed: 0 };
  try {
    const d = COMPOSER.feedbackDialog({ kinds, send: (o) => sent.push(o), learn: () => { seen.learn++; }, closed: () => { seen.closed++; } });
    return { d, sent, seen, doc };
  } finally { global.document = was; }
}

test('the Share feedback dialog is built once for both pages, in Codex\'s order, with its marks drawn inline', () => {
  const { d } = openDialog();
  const box = d.cover.children[0];
  assert.equal(d.cover.className, 'cx-fb-cover');
  assert.deepEqual([box.className, box.getAttribute('role'), box.getAttribute('aria-modal'), box.getAttribute('aria-label')], ['cx-fb', 'dialog', 'false', 'Share feedback'],
    'not modal, as Codex\'s');
  assert.deepEqual(box.children.map((c) => c.className), ['cx-fb-title', 'cx-fb-x', 'cx-fb-kinds', 'cx-fb-details', 'cx-fb-logs', 'cx-fb-rule', 'cx-fb-fine', 'cx-fb-error', 'cx-fb-foot']);
  assert.equal(box.children[0].tagName, 'H2', 'the title is the heading Codex\'s is');
  assert.equal(box.children[1].getAttribute('aria-label'), 'Close dialog');
  const kinds = byClass(box, 'cx-fb-kind');
  assert.deepEqual(kinds.map((k) => k.textContent), ['Bug', 'Other']);
  assert.match(kinds[0].firstChild.innerHTML, /^<svg width="12" height="12"/, 'a 12px mark before each kind');
  assert.equal(byClass(box, 'cx-fb-kinds')[0].getAttribute('aria-label'), 'Feedback options');
  const logs = byClass(box, 'cx-fb-logs')[0];
  assert.deepEqual(logs.children.map((c) => (c.tagName === 'INPUT' ? 'input' : c.className)), ['input', 'cx-fb-tick', ''], 'the box drawn after the real one, which stays for the keyboard');
  assert.equal(logs.children[0].checked, true, 'the logs go by default, as on Codex\'s');
  assert.equal(byClass(box, 'cx-fb-details')[0].rows, 5);
  assert.equal(byClass(box, 'cx-fb-submit')[0].textContent, 'Submit');
  const learn = byClass(box, 'cx-fb-learn')[0];
  assert.deepEqual([learn.tagName, learn.getAttribute('role'), learn.tabIndex], ['A', 'link', 0], 'Learn more a link in the words, as Codex\'s, which the keyboard reaches');
  assert.match(read('media', 'codex-composer.js'), /const d = feedbackDialog\(\{/, 'a conversation\'s page builds it here');
  assert.match(read('media', 'codex-home.js'), /const d = composerOf\(\)\.feedbackDialog\(\{/, 'the home page builds the same');
});

test('Submit sends once a kind is picked and details are given, and the dialog closes only once its answer went', () => {
  const { d, sent, seen, doc } = openDialog();
  const box = d.cover.children[0];
  const [bug] = byClass(box, 'cx-fb-kind');
  const text = byClass(box, 'cx-fb-details')[0];
  const submit = byClass(box, 'cx-fb-submit')[0];
  assert.equal(submit.disabled, true);
  bug.fire('click');
  assert.deepEqual([bug.getAttribute('aria-checked'), bug.classList.contains('on'), /M3\.5 8\.5/.test(bug.firstChild.innerHTML)], ['true', true, true], 'picked: on, with a check');
  bug.fire('click');
  assert.equal(bug.getAttribute('aria-checked'), 'true', 'a kind picked again stays picked, as on Codex\'s');
  assert.equal(submit.disabled, true, 'not without details');
  text.value = 'It broke.';
  text.fire('input');
  assert.equal(submit.disabled, false);
  submit.fire('click');
  assert.deepEqual(sent, [{ classification: 'bug', reason: 'It broke.', includeLogs: true }]);
  assert.equal(submit.disabled, true, 'busy while the host asks');
  submit.fire('click');
  text.focus();
  doc.press('Escape');
  assert.deepEqual([sent.length, seen.closed], [1, 0], 'neither sent twice nor closed while busy');
  d.done({ cancelled: true });
  assert.deepEqual([seen.closed, byClass(box, 'cx-fb-error')[0].textContent, submit.disabled], [0, '', false], 'a no to the host\'s question leaves it as it was');
  submit.fire('click');
  d.done({ error: 'Codex could not send it.' });
  assert.equal(byClass(box, 'cx-fb-error')[0].textContent, 'Codex could not send it.');
  submit.fire('click');
  d.done({ ok: true });
  assert.equal(seen.closed, 1, 'gone once sent');
  byClass(box, 'cx-fb-learn')[0].fire('click');
  byClass(box, 'cx-fb-learn')[0].fire('keydown', { key: 'Enter' });
  assert.equal(seen.learn, 2);
});

test('× and Escape close it; a click beside it does not, as Codex\'s is not modal', () => {
  for (const how of ['x', 'escape']) {
    const { d, seen, doc } = openDialog();
    const box = d.cover.children[0];
    if (how === 'x') byClass(box, 'cx-fb-x')[0].fire('click');
    else { d.focus(); doc.press('Escape'); }
    assert.equal(seen.closed, 1, how);
    d.close();
    assert.equal(seen.closed, 1, `${how}: once`);
  }
  const { d, seen } = openDialog();
  d.cover.fire('mousedown', { target: d.cover });
  d.cover.fire('click', { target: d.cover });
  assert.equal(seen.closed, 0, 'a click beside it leaves it open');
});

test('with the focus in it Tab and Shift+Tab go round its controls and Esc closes it; with the focus out of it, as Codex\'s, those keys are the page\'s', () => {
  const { d, seen, doc } = openDialog();
  const box = d.cover.children[0];
  const [x] = byClass(box, 'cx-fb-x');
  const [bug, other] = byClass(box, 'cx-fb-kind');
  const [text] = byClass(box, 'cx-fb-details');
  const tick = byClass(box, 'cx-fb-logs')[0].children[0];
  const [more] = byClass(box, 'cx-fb-learn');
  const names = new Map([[x, '×'], [bug, 'Bug'], [other, 'Other'], [text, 'details'], [tick, 'logs'], [more, 'Learn more']]);
  const went = (shiftKey) => { const ev = doc.press('Tab', { shiftKey }); return [names.get(doc.activeElement) || 'outside', ev.defaultPrevented]; };
  d.focus();
  assert.equal(doc.activeElement, text, 'the details have the focus as it opens, as on Codex\'s');
  assert.deepEqual([went(false), went(false), went(false), went(false)], [['logs', true], ['Learn more', true], ['×', true], ['Bug', true]],
    'Tab goes on round its controls, from its last (Submit waits for a kind and details) back to ×');
  assert.deepEqual([went(true), went(true), went(true)], [['×', true], ['Learn more', true], ['logs', true]], 'and Shift+Tab back round them, from × to its last');
  /* The page under it is usable: the focus goes out to the message box. */
  const input = doc.createElement('textarea');
  input.focus();
  assert.equal(doc.press('Tab').defaultPrevented, false, 'with the focus out of it Tab is the page\'s');
  assert.equal(doc.press('Escape').defaultPrevented, false, 'and so is Esc');
  assert.equal(seen.closed, 0, 'which leaves it open');
  more.focus();
  doc.press('Escape');
  assert.equal(seen.closed, 1, 'Esc with the focus in it closes it');
  input.focus();
  assert.equal(doc.press('Tab').defaultPrevented, false, 'once it is closed Tab is the page\'s');
});

test('Cmd+Enter in the details submits, as in Codex\'s', () => {
  const { d, sent } = openDialog();
  const box = d.cover.children[0];
  byClass(box, 'cx-fb-kind')[0].fire('click');
  const text = byClass(box, 'cx-fb-details')[0];
  text.value = 'It broke.';
  text.fire('input');
  const submit = byClass(box, 'cx-fb-submit')[0];
  submit.click = () => submit.fire('click');
  text.fire('keydown', { key: 'Enter', metaKey: false });
  assert.equal(sent.length, 0, 'Enter alone is a new line');
  text.fire('keydown', { key: 'Enter', metaKey: true });
  assert.deepEqual(sent, [{ classification: 'bug', reason: 'It broke.', includeLogs: true }]);
});

test('the dialog\'s rules are a sheet of the conversation page\'s style, which the home page embeds as it is', () => {
  const part = read('media', 'codex-feedback-dialog.css');
  assert.ok(homeHtml().includes(part), 'the home page has the same rules');
  assert.ok(!/var\(--(rule|muted|pill)\)/.test(part), 'only VS Code\'s colours, which the home page has too');
  assert.ok(!/\.home-dialog|\.home-kind|\.home-cover/.test(homeHtml()), 'no rules of its own');
  const cover = rule(part, '.cx-fb-cover');
  assert.match(cover, /background: transparent;/, 'nothing dims the page under it, as under Codex\'s');
  assert.doesNotMatch(cover, /backdrop-filter/);
  assert.match(cover, /pointer-events: none;/, 'and a click beside it reaches the page under it');
  const box = rule(part, '.cx-fb');
  for (const re of [/min-width: min\(16rem, 92%\);/, /min-height: min\(10rem, 100%\);/, /resize: both;/, /pointer-events: auto;/]) assert.match(box, re, 'its corner sizes it, down to Codex\'s least size');
  for (const re of [/width: min\(600px, 92vw\);/, /padding: 20px;/, /border: 0;/, /border-radius: 20px;/, /background: color-mix\(in srgb, var\(--vscode-input-background\) 90%, transparent\);/,
    /box-shadow: 0 0 0 0\.5px color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\), 0 4px 8px -2px color-mix\(in srgb, black 10%, transparent\);/, /backdrop-filter: blur\(24px\);/, /font-size: 14px;\s*line-height: 21px;/]) {
    assert.match(box, re);
  }
  assert.match(rule(part, '.cx-fb-title'), /margin: 0 0 20px;\s*font-size: 16px;\s*line-height: 28px;\s*font-weight: 600;/);
  assert.match(rule(part, '.cx-fb-x'), /top: 16px;\s*right: 16px;[\s\S]*width: 24px;\s*height: 24px;\s*padding: 4px;[\s\S]*border-radius: 4px;[\s\S]*color: color-mix\(in srgb, var\(--vscode-foreground\) 80%, transparent\);/);
  assert.match(rule(part, '.cx-fb-kinds'), /gap: 8px;\s*margin-bottom: 12px;/);
  assert.match(rule(part, '.cx-fb-kind'), /gap: 4px;[\s\S]*padding: 4px 12px;\s*border: 1px solid color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\);\s*border-radius: 9999px;[\s\S]*font-size: 14px;\s*line-height: 21px;/);
  assert.match(rule(part, '.cx-fb-kind.on'), /background: var\(--vscode-button-background\);\s*color: var\(--vscode-button-foreground\);/);
  assert.match(rule(part, '.cx-fb-details'), /min-height: 80px;[\s\S]*padding: 8px 12px;\s*border: 1px solid color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\);\s*border-radius: 12px;[\s\S]*font-size: 12px;\s*line-height: 1\.42857;/);
  assert.match(rule(part, '.cx-fb-details::placeholder'), /color: var\(--vscode-descriptionForeground\);/);
  assert.match(rule(part, '.cx-fb-logs'), /align-items: center;\s*gap: 8px;\s*margin: 12px 0 0;\s*color: var\(--vscode-descriptionForeground\);\s*font-size: 14px;\s*line-height: 21px;/);
  assert.match(rule(part, '.cx-fb-tick'), /width: 14px;\s*height: 14px;\s*border: 1px solid color-mix\(in srgb, var\(--vscode-foreground\) 12%, transparent\);\s*border-radius: 4px;\s*background: var\(--vscode-input-background\);/);
  assert.match(rule(part, '.cx-fb-logs input:where([type]):checked + .cx-fb-tick svg'), /visibility: visible;/);
  assert.match(rule(part, '.cx-fb-rule'), /margin: 16px 0;\s*border: 0;\s*border-top: 1px solid color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\);/);
  assert.match(rule(part, '.cx-fb-fine'), /color: var\(--vscode-descriptionForeground\);\s*font-size: 12px;\s*line-height: 1\.42857;/);
  assert.match(rule(part, '.cx-fb-learn'), /text-underline-offset: 2px;/);
  assert.match(rule(part, '.cx-fb-foot'), /justify-content: flex-end;\s*margin-top: 20px;/);
  assert.match(rule(part, '.cx-fb-submit'), /height: 28px;\s*margin: 0;\s*padding: 0 8px 0 24px;\s*border: 1px solid color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\);\s*border-radius: 10px;[\s\S]*font-size: 12px;\s*line-height: 18px;/);
  assert.match(rule(part, '.cx-fb-submit:disabled'), /opacity: 0\.4;/);
  /* Codex's height for six kinds in two rows: 20 + 28 + 20, the chips 2 × 31 + 8, 12, the details 5 × 12 × 1.42857 + 16 + 2, 12, the
     logs' line 21, 16 + 1 + 16, the fine print 12 × 1.42857, 20, Submit 28 and 20. */
  const tall = 20 + 28 + 20 + (2 * 31 + 8) + 12 + (5 * 12 * 1.42857 + 16 + 2) + 12 + 21 + 33 + 12 * 1.42857 + 20 + 28 + 20;
  assert.ok(Math.abs(tall - 404.8) < 0.2, `${tall}`);
});

test('a stop that is neither Ultra nor Persistent: Codex\'s white knob on its 24px track on the home page, ticks inset so the knob sits on it', () => {
  assert.equal(CH.STOP_INSET, 13);
  assert.equal(CH.stopPlace(0), 'calc(13px + (100% - 26px) * 0)');
  assert.equal(CH.stopPlace(0.25), 'calc(13px + (100% - 26px) * 0.25)');
  assert.equal(CH.stopPlace(1), 'calc(13px + (100% - 26px) * 1)');
  assert.equal(CH.stopPlace(2), 'calc(13px + (100% - 26px) * 1)', 'kept on the track');
  const own = read('media', 'codex-chrome.js');
  const home = read('media', 'codex-home.js');
  assert.match(home, /fill\.style\.width = n > 1 \? CH\.stopPlace\(at \/ \(n - 1\)\) : '100%';/);
  assert.match(home, /const b = node\('button', `home-effort-stop\$\{apart\.on \? '' : i === at \? ' current' : i < at \? ' filled' : ''\}`\);/);
  assert.match(home, /b\.style\.left = n > 1 \? CH\.stopPlace\(i \/ \(n - 1\)\) : '50%';/);
  /* Escape from anywhere in the home page's popup, the slider and Persistent's button too, is the popup's (codex-gap9-menu). */
  assert.match(own, /if \(e\.key === 'Escape'\) \{\n\s+e\.preventDefault\(\);\n\s+e\.stopImmediatePropagation\(\);\n\s+close\(true\);/, 'Escape closes the popup, as from anywhere in Codex\'s');
  /* A conversation's page has its efforts in the panel's row (codex-shared-menus.test.js), no knob or track of Codex's. */
  assert.doesNotMatch(CSS, /\n\.cx-effort-track \{|\n\.cx-effort-fill \{|\n\.model-effort-box\.cx-effort \.cx-effort-stop \{/);
  assert.match(rule(CSS, '.cx-effort-persistent'), /border: 1px solid color-mix\(in srgb, var\(--vscode-foreground\) 12%, transparent\);/, 'Persistent\'s button ringed as the knob, seen on a light theme too');
  assert.match(CSS, /body\.vscode-light \.cx-effort-persistent:not\(\.current\), body\.vscode-high-contrast-light \.cx-effort-persistent:not\(\.current\) \{\n\s+color: color-mix\(in srgb, var\(--vscode-foreground\) 60%, transparent\);/);
  const html = homeHtml();
  assert.match(html, /\.home-effort-track \{ position: relative; height: 24px; margin: 0; border-radius: 12px; background: color-mix\(in srgb, var\(--vscode-foreground\) 10%, transparent\); box-shadow: inset 0 0 0 0\.5px color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\); \}/);
  assert.match(html, /\.home-effort-track:focus, \.home-effort-track:focus-visible \{ outline: none; \}/);
  assert.match(html, /\.home-effort-stop \{[^}]*width: 4px; height: 4px;[^}]*background: color-mix\(in srgb, var\(--vscode-descriptionForeground\) 50%, transparent\); opacity: 1;/);
  assert.match(html, /\.home-effort-stop\.filled \{ background: rgb\(255 255 255 \/ 0\.3\); \}/);
  assert.match(html, /\.home-effort-persistent \{[^}]*border: 1px solid color-mix\(in srgb, var\(--vscode-foreground\) 12%, transparent\);/);
  assert.match(html, /body\.vscode-light \.home-effort-persistent:not\(\.current\), body\.vscode-high-contrast-light \.home-effort-persistent:not\(\.current\) \{ color: color-mix\(in srgb, var\(--vscode-foreground\) 60%, transparent\); \}/);
  assert.match(html, /\.home-effort-stop\.current \{ width: 28px; height: 28px; background: #fff; border: 0\.5px solid color-mix\(in oklab, var\(--vscode-foreground\) 12%, transparent\); box-shadow: 0 0 2px rgb\(0 0 0 \/ 0\.1\);/);
});

test('the effort\'s name at 14px in the chart blue\'s tint, the model under it at 11px in the text colour at 65%, on the home page', () => {
  /* The model under it, in the head of the model popup's part of the file. */
  assert.match(rule(CSS, '.cx-mp-top[data-explicit="true"] .cx-mp-model'), /font-size: 11px;\s*line-height: 14\.6667px;\s*font-weight: 400;\s*color: color-mix\(in srgb, var\(--vscode-foreground\) 65%, transparent\);/);
  assert.match(rule(CSS, '\n.cx-mp-chev'), /width: 12px;\s*height: 12px;\s*color: var\(--vscode-descriptionForeground\);/, 'the arrow in the description colour');
  const html = homeHtml();
  assert.match(html, /\.home-effort-name \{ font-size: 14px; line-height: 20px; font-weight: 500; color: var\(--home-effort-tint\); \}/);
  assert.match(html, /--home-effort-tint: color-mix\(in srgb, var\(--home-chart-blue\) 25%, white\);/);
  assert.match(html, /body\.vscode-light, body\.vscode-high-contrast-light \{[^}]*--home-effort-tint: color-mix\(in srgb, var\(--home-chart-blue\) 68%, black\);/);
  assert.match(html, /\.cx-mp-top\[data-explicit="true"\] \.cx-mp-model \{/, 'the home page has the same head');
  /* The home page's box, as Codex's: 254px wide, round, of the input's colour. */
  assert.match(html, /\.home-pop\.cx-mp-box \{[^}]*width: 254px;[^}]*border-radius: 16px;[^}]*background: color-mix\(in srgb, var\(--vscode-input-background\) 90%, transparent\);/);
  assert.match(html, /\.cx-mp-reset \{[^}]*top: 0;\n\s+right: 0;[^}]*width: 32px;\n\s+height: 32px;[^}]*border-radius: 8px;/);
});

test('the home page\'s MCP list as Codex\'s: two lines a server, 42px apart, dimmed to half', () => {
  const html = homeHtml();
  const list = /\.home-pop\.home-mcp \{([^}]*)\}/.exec(html)[1];
  for (const re of [/width: calc\(100vw - 26px\);/, /margin-top: 2px;/, /padding: 4px;/, /border: 1px solid color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\);/, /border-radius: 16px;/,
    /box-shadow: none;/, /font-size: 12px; line-height: 1\.42857;/]) assert.match(list, re);
  const row = /\.home-mcp-row \{([^}]*)\}/.exec(html)[1];
  assert.match(row, /padding: 4px 8px;/);
  assert.match(row, /color: var\(--vscode-descriptionForeground\);/);
  assert.match(row, /opacity: 0\.5;/);
  assert.match(html, /\.home-mcp-line \{ display: flex; gap: 8px;/);
  assert.match(html, /\.home-mcp-name \{ min-width: 0; max-width: 60%;/, 'the name in the row\'s colour, as Codex\'s');
  const auth = /\.home-mcp-auth \{([^}]*)\}/.exec(html)[1];
  assert.match(auth, /padding-top: 2px; font-size: 11px; line-height: 1\.33333;/);
  /* A row: 4 + 12 × 1.42857 + 2 + 11 × 1.33333 + 4, Codex's 41.8. */
  assert.ok(Math.abs(4 + 12 * 1.42857 + 2 + 11 * 1.33333 + 4 - 41.8) < 0.1);
});
