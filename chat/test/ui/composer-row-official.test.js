// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the message box and its row of buttons on a Claude Code page, matching the Claude Code panel's new look:
 * the keys that focus the box, shown after the placeholder once a message has been sent; the tooltips of the / button,
 * the model pill and the recent sessions; a file pill's name cut before its extension; the queue row's buttons; the
 * send button shown alone, with "Esc to stop", while a turn runs and the box has text; the send button in Accept edits
 * and Plan; the mode button's hover and focus ring; "Esc to stop" for a screen reader; the cold clock drawn in lines;
 * the mode button's spacing and its width in Plan; and the warm clock kept whether or not the model's name has "[1m]".
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const FILES = require('../../src/ui/page-files');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, ...f.split('/')), 'utf8');
const PAGE = chatText.script();
const PANEL = read('src/ui/chat-panel.js');
const CSS = chatText.style();
const FOOTER = read('media/claude-composer-footer.css');
const MODES = read('media/claude-send-modes.css');
const PLAN = read('media/claude-plan-states.css');
const STOP = read('media/claude-stop-hint.css');
const LINE = read('media/claude-permission-mode.css');
const MARKS = read('media/claude-footer-marks.css');
const EXTRAS_CSS = read('media/claude-extras.css');
const X = require('../../media/claude-extras.js');

test('after a first message the idle box shows the keys that focus it while the page does not have keyboard focus', () => {
  assert.equal(C.focusHint({ sent: true, pageFocused: false, platform: 'Linux x86_64' }), 'Ctrl+Esc to focus');
  assert.equal(C.focusHint({ sent: true, pageFocused: false, platform: 'MacIntel' }), '⌘ Esc to focus');
  assert.equal(C.focusHint({ sent: true, pageFocused: false, platform: 'Win32' }), 'Alt+Y to focus');
  assert.equal(C.focusHint({ sent: true, pageFocused: true, platform: 'Linux x86_64' }), '', 'not while the page has keyboard focus');
  assert.equal(C.focusHint({ sent: false, pageFocused: false, platform: 'Linux x86_64' }), '', 'not before a message was sent');
  assert.equal(C.focusHint({ sent: true, selection: true, pageFocused: false, platform: 'Linux x86_64' }), 'Ctrl+Esc to mention selection',
    'a selection in the editor takes the place');
});

test('the page stores whether a message has been sent, records it when one is sent, and reads it for the hint', () => {
  assert.match(PAGE, /const SENT_KEY = 'agentTower\.sentOnce';/);
  assert.match(PAGE, /function submit\(how\) \{[\s\S]{0,600}?\n {4}noteSent\(\);/);
  assert.match(PAGE, /sent: sentOnce\(\) \}\)/);
});

test('the / button and the model pill have the panel\'s tooltips', () => {
  assert.match(PANEL, /id="slashBtn" class="tool-btn slash" type="button" title="\$\{engine === 'claude' \? 'Show command menu \(\/\)' : 'Commands \(\/\)'\}"/);
  assert.equal(C.modelPillTip('Opus 5.5', true), 'Switch model or effort (Opus 5.5)');
  assert.equal(C.modelPillTip('Opus 5.5', false), 'Switch model or effort');
  assert.equal(C.modelPillTip('', true), 'Switch model or effort');
  assert.equal(C.modelPillTip('Default', false, { effort: false }), 'Switch model', 'without an effort on the pill');
  assert.match(PAGE, /modelSel\.dataset\.tipBase = loading \? modelSel\.title : C\.modelPillTip\(name, pillOwnRow\(\), pillTipMore\);/);
  assert.match(PAGE, /modelSel\.addEventListener\('pointerenter', pillTipNow\);/);
});

test('a recent session has its tooltip on its title only', () => {
  const at = PAGE.indexOf('function paintRecent(items)');
  const body = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.doesNotMatch(body, /\bb\.title = /, 'not on the row');
  assert.doesNotMatch(body, /meta\.title = /, 'not on the time');
  assert.match(body, /if \(it\.title\) titleSpan\.title = String\(it\.title\);/);
});

test('a file name splits before its extension so that a narrow pill cuts the first part', () => {
  assert.deepEqual(C.nameParts('rules.py'), ['rules.', 'py']);
  assert.deepEqual(C.nameParts('archive.tar.gz'), ['archive.', 'tar.gz']);
  assert.deepEqual(C.nameParts('a.py'), ['a.py', ''], 'too short a first part keeps the name whole');
  assert.deepEqual(C.nameParts('Makefile'), ['Makefile', '']);
  assert.deepEqual(C.nameParts(''), ['', '']);
  assert.match(PAGE, /else if \(item\.kind === 'file' && LOOK === 'panel'\) \{\n\s*const \[start, end\] = C\.nameParts\(item\.label\);/);
  assert.match(CSS, /\.ctx-pill #addSelection > \.ctx-name-start \{\n {2}min-width: 0;\n {2}overflow: hidden;\n {2}text-overflow: ellipsis;/);
  assert.match(CSS, /\.ctx-pill #addSelection > \.ctx-name-end \{\n {2}flex: none;/);
});

test('a Claude Code page queue row has Remove from queue, Edit on a message you typed, and its send button, as the panel\'s', () => {
  assert.match(PAGE, /acts\.append\(act\('remove', 'trash', 'Remove from queue', 'Remove from queue'\)\);\n(?:\s*\/\*[^]*?\*\/\n)?\s*if \(it\.typed\) acts\.append\(act\('edit', 'edit', 'Edit', 'Edit'\)\);\n\s*if \(one\) acts\.append\(act\('send'/);
});

test('while a turn runs and the Claude Code box has text, the box shows only the send button and the line says Esc stops the turn', () => {
  assert.match(PAGE, /const stopHidden = !busy \|\| \(typed && \(AGENT === 'Claude Code' \|\| AGENT === 'Codex'\)\);\n\s*if \(stopBtn\.hidden !== stopHidden\) stopBtn\.hidden = stopHidden;/);
  assert.match(PAGE, /words\.append\(el\('kbd', null, 'Esc'\), ' to stop'\);/);
  assert.match(PAGE, /document\.hasFocus\(\) && document\.activeElement === input;/);
  const styles = FILES.STYLES ? FILES.STYLES.map((e) => e[1]) : null;
  if (styles) assert.ok(styles.includes('claude-stop-hint.css') && styles.includes('claude-send-modes.css'), 'the sheets load');
  assert.match(STOP, /#status\.working \.stop-hint \{[\s\S]*?text-align: end;/);
});

test('the send button follows Accept edits and Plan', () => {
  assert.match(MODES, /\[data-cl-mode="acceptEdits"\] \{\n {2}--cl-send-mode: var\(--vscode-foreground\);\n {2}--cl-send-tint: color-mix\(in srgb, var\(--vscode-foreground\) 10%, transparent\);\n {2}--cl-send-arrow: 40%;/);
  assert.match(MODES, /\[data-cl-mode="plan"\] \{\n {2}--cl-send-mode: var\(--cc-theme-accent\);\n {2}--cl-send-tint: color-mix\(in srgb, var\(--cc-theme-accent\) 18%, transparent\);\n {2}--cl-send-arrow: 70%;/);
  /* The arrow is a mask that claude-footer-marks.css fills with --send-mark, so a mode colours its arrow through
     --send-mark. */
  assert.match(MODES, /#send\.send-btn\.empty \{\n {2}--send-mark: color-mix\(in srgb, var\(--cl-send-mode\) var\(--cl-send-arrow\), var\(--box-raised, var\(--at-raised\)\)\);\n {2}background: var\(--cl-send-tint\);\n {2}color: var\(--send-mark\);/);
  assert.match(MARKS, /#send > \.codicon \{\n {2}--mark: var\(--mark-arrow\);\n {2}background: var\(--send-mark, currentColor\);/);
  assert.match(PLAN, /\[data-cl-mode="plan"\] #stop\.send-btn:hover \{\n {2}background: var\(--vscode-textLink-foreground\);\n {2}border-color: transparent;/);
  assert.match(PLAN, /\[data-cl-mode="plan"\] #status\.working \{\n {2}--st-dots: var\(--cc-theme-accent\);/);
});

test('the mode button has the other buttons\' hover and a focus ring round all of it; a recent row gets a ring, not a fill', () => {
  assert.match(FOOTER, /#tools \.mode-pick:hover \{\n {2}background: var\(--at-fill-hover\);/);
  assert.match(FOOTER, /#tools \.mode-pick:has\(select:focus-visible\) \{\n {2}outline: var\(--at-focus-outline/);
  assert.match(CSS, /#recent \.recent-row:focus-visible \{\n {2}outline: var\(--at-focus-outline, 1px solid var\(--vscode-focusBorder\)\);\n {2}outline-offset: -1px;\n\}/);
  assert.doesNotMatch(CSS, /#recent \.recent-row:hover, #recent \.recent-row:focus-visible/);
});

test('the mode line has Learn more ringed on its edge and a dashed outline on the hovered close in high contrast', () => {
  assert.match(LINE, /\.cl-mode-line-more:focus-visible \{\n {2}outline-offset: 0;\n\}/);
  assert.match(LINE, /body\.vscode-high-contrast \.cl-mode-line-close:hover:not\(:focus-visible\) \{\n {2}outline: 1px dashed var\(--at-accent\);/);
});

test('a screen reader hears that Esc stops the turn while the working line shows and Esc would stop it, whether or not the box has keyboard focus', () => {
  assert.match(PAGE, /const escStopsTurn = \(\) => !openPermission\(\) && !dockedAsk\(\) && C\.escapeAction\(\{ box: !infoBox\.hidden \|\| bgEl\.open \|\| !subMenu\.hidden \|\| !ctxBox\.hidden,\n\s*menu: !!menu, outline: outlineOpen && !outlineEl\.hidden, status: running\(\) \? 'running' : 'idle', stops: composerSet\.escapeStops !== false \}\) === 'abort';/);
  assert.match(PAGE, /const said = typed && running\(\) && !!workingParts && workingParts\.dots\.parentNode === statusEl\n\s*&& statusEl\.classList\.contains\('working'\) && !statusEl\.hidden && escStopsTurn\(\);/);
  assert.match(PAGE, /stopSaid = el\('span', 'stop-said', 'Esc to stop'\);/);
  assert.match(PAGE, /const shows = said && !composingInBox && workingParts\.word\.textContent !== 'Compacting…'\n\s*&& document\.hasFocus\(\) && document\.activeElement === input;/, 'the drawn words also need keyboard focus in the box');
  assert.match(STOP, /#status \.stop-said \{\n {2}position: absolute;\n {2}width: 1px;\n {2}height: 1px;\n {2}overflow: hidden;\n {2}clip-path: inset\(50%\);/);
  assert.match(STOP, /#status \.stop-said\[hidden\] \{\n {2}display: none;/);
});

test('the cold clock is the panel\'s 16px line clock, a 12.75px ring drawn in a 1.25px line, and the warm clock keeps its small face', () => {
  const rule = EXTRAS_CSS.match(/body\[data-look="panel"\] \.cl-cache\.cold > \.codicon-watch::before \{([\s\S]*?)\}/);
  assert.ok(rule, 'a rule for the cold clock');
  for (const mask of rule[1].match(/mask: url\("([^"]+)"\) center \/ 16px 16px no-repeat;/g)) {
    const svg = decodeURIComponent(mask.match(/url\("data:image\/svg\+xml,([^"]+)"\)/)[1]);
    assert.match(svg, /viewBox='0 0 16 16'/);
    assert.match(svg, /stroke-width='1\.25'/);
    assert.match(svg, /<circle cx='8' cy='8' r='6\.375'\/>/);
    assert.match(svg, /<path d='M8 4\.625V8l2 1\.25'\/>/);
  }
  assert.equal(rule[1].match(/mask: url/g).length, 2, 'both the prefixed and the plain mask');
  assert.match(EXTRAS_CSS, /\.cl-cache > \.codicon-watch::before \{[\s\S]*?r='4\.06'/, 'the warm face');
});

test('the mode button has the panel\'s spacing and in Plan takes the width it has in Auto', () => {
  assert.match(FOOTER, /body\[data-look="panel"\] #tools \.send-group > \.mode-pick \{\n {2}padding: 0 6px 0 5px;\n\}/);
  assert.match(FOOTER, /\[data-cl-mode="plan"\] #tools \.send-group > \.mode-pick:not\(:has\(> #mode\[hidden\]\)\) \{\n {2}display: inline-grid;\n {2}grid-template-columns: auto auto;\n {2}justify-content: start;\n {2}column-gap: 4px;/);
  assert.match(FOOTER, /\[data-cl-mode="plan"\] #tools \.send-group > \.mode-pick > #mode \{\n {2}grid-area: 1 \/ 2;/);
  assert.match(FOOTER, /\[data-cl-mode="plan"\] #tools \.send-group > \.mode-pick::after \{\n {2}content: "Auto";\n {2}grid-area: 1 \/ 2;\n {2}height: 0;\n {2}overflow: hidden;\n {2}visibility: hidden;/);
  assert.match(CSS, /\.mode-pick:has\(#mode\[hidden\]\) \{\n {2}display: none;/, 'a hidden mode keeps its button out');
});

/* Just enough of a document for the prompt cache's clock, built as in test/ui/claude-extras.test.js. */
function clockPage(now) {
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.listeners = {};
      this.className = ''; this.hidden = false; this.title = ''; this.disabled = false; this.value = ''; this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    appendChild(n) { this.append(n); return n; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    setSelectionRange() {}
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const doc = { createElement: (t) => new Node(t), createElementNS: (ns, t) => new Node(t), createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener() {}, removeEventListener() {}, activeElement: null };
  doc.body = new Node('body');
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const tools = el('div'), spacer = el('span', 'spacer'), info = el('button', 'tool-btn'), dock = el('div'), form = el('form');
  tools.append(spacer, info);
  dock.append(form);
  doc.body.append(dock);
  doc.body.dataset.cwd = '/w';
  const modelBtn = el('button');
  modelBtn.title = 'Model: opus';
  modelBtn.dataset.tip = 'Model: opus';
  const cl = X.create({ api: { postMessage() {} }, el, icon: (name) => el('i', `codicon codicon-${name}`), tools, spacer, dock, form, input: el('textarea'), modelBtn, now,
    mode: () => 'default', openLink() {}, notice() {} });
  return { cl, clock: tools.querySelector('.cl-cache') };
}

test('the warm clock stays when the model is named with its "[1m]" while the turn runs and without it after, as the panel\'s does', () => {
  let now = 60000;
  const { cl, clock } = clockPage(() => now);
  cl.paintModel({ key: 'claude/opus-x\nmedium\n', picked: false });
  now = 70000;
  cl.paintModel({ key: 'claude/opus-x[1m]\nmedium\n', picked: false });
  cl.onMessage({ type: 'claudeCache', record: { messageId: 'm1', anchorAt: 65000, ttl: '5m', ttlMs: 300000 } });
  now = 80000;
  cl.paintModel({ key: 'claude/opus-x\nmedium\n', picked: false });
  assert.equal(clock.hidden, false, 'the same model either way');
  assert.equal(clock.dataset.cacheWindow, 'warm');
  cl.paintModel({ key: 'claude/sonnet-x\nmedium\n', picked: false });
  assert.equal(clock.hidden, true, 'another model is still a change');
});

test('with the / menu open and the keyboard in its filter the box keeps its mode\'s edge colour; in high contrast an open menu takes the mode\'s edge colour and the ring off the box', () => {
  const rule = (sel) => {
    const at = MARKS.indexOf(`${sel} {`);
    assert.ok(at >= 0, `claude-footer-marks.css has ${sel}`);
    return MARKS.slice(at, MARKS.indexOf('}', at));
  };
  assert.match(rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) #menu:not([hidden]):focus-within ~ #composer'),
    /border-color: var\(--box-mode\);/, 'the menu comes before the box in the page, not inside it, so the rule checks focus on the menu itself');
  const hc = 'body.vscode-high-contrast[data-agent="Claude Code"] :is(#menu, #modelMenu):not([hidden]) ~ #composer:not(:has(#input:focus))';
  const edge = rule(hc);
  assert.match(edge, /border-color: var\(--at-hairline-strong\);/);
  assert.match(edge, /outline: none;/);
  assert.match(rule(`${hc}::after`), /content: none;/, 'and the ring drawn under the auto mode line');
  assert.ok(PANEL.indexOf('<div id="menu"') < PANEL.indexOf('<form id="composer">') && PANEL.indexOf('<div id="modelMenu"') < PANEL.indexOf('<form id="composer">'),
    'both menus come before the box in the page, which the ~ rules need');
});
