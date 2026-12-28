// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code and OpenCode pages follow the Claude Code panel's design for the mode button under the message box
 * and for the send and stop buttons when permissions are bypassed (media/claude-mode-pill.css,
 * media/claude-mode-hold.js, media/chat.js MODE_ICONS and DRAWN_ICONS). The model button shows the effort 4px after the
 * model's name (media/claude-model-pill.css). The mode icon uses the text colour and sits 5px from the button's leading
 * edge. The text starts 4px after the icon and ends 6px from the trailing edge. In plan mode, the button reserves the
 * width of "Auto" for the text. When permissions are bypassed, the words Bypass permissions are in the panel's error
 * label colour shifted to red, the icon is a struck-through shield, and the send and stop buttons are filled in the
 * mode's colour.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const PILL = css.rulesOf(read('claude-mode-pill.css'));
const CHAT = css.rulesOf(chatText.style());
const MODEL = css.rulesOf(read('claude-model-pill.css'));
const chatJs = chatText.script();
const H = require(path.join(ROOT, 'media', 'claude-mode-hold.js'));

const NC = 'body[data-look="panel"]';
const MODE_PICK = `${NC} #tools .send-group .mode-pick`;
const BYPASS = `${NC} #composer:has(#mode option[value="bypassPermissions"]:checked)`;

test('the sheet and the script load where the rules they replace and the select they measure are', () => {
  for (const before of ['chat.css', 'claude-composer-footer.css', 'claude-footer-marks.css', 'claude-plan-states.css', 'claude-model-pill.css']) {
    assert.ok(at('claude-mode-pill.css') > at(before), `after ${before}`);
  }
  assert.ok(at('claude-mode-pill.css') < at('claude-view-under.css'), 'before the sheet that has to be last');
  assert.ok(at('claude-mode-hold.js') > at('claude-permission-mode.js'));
});

test("the mode's icon is 5px in, its words 4px after it and 6px from the button's end, in the text colour", () => {
  const r = css.of(PILL, MODE_PICK);
  assert.deepEqual([r.padding, r.gap, r.color], ['0 6px 0 5px', '4px', 'var(--cc-primary)']);
  assert.deepEqual([css.of(CHAT, '.mode-pick').padding, css.of(CHAT, '.mode-pick').gap], ['0 8px 0 4px', '4px'], "chat.css's, which a Codex page keeps");
  assert.ok(css.compare(css.specificity(MODE_PICK), css.specificity('#tools .mode-pick')) > 0);
  assert.equal(css.of(CHAT, '.mode-pick .mode-icon').width, '16px', 'a 16px icon: 5 + 16 + 4 = 25px to the words, as in the panel');
});

test('in plan mode on a Claude Code page the words take the room claude-mode-hold.js measures, and give it up where the row has none', () => {
  const sel = 'body[data-agent="Claude Code"][data-cl-mode="plan"] #tools .send-group .mode-pick select';
  assert.equal(css.of(PILL, sel).width, 'var(--cl-plan-room, auto)', 'a width, which the button takes into its own, as a flex basis is not');
  assert.deepEqual([css.of(CHAT, '#tools .mode-pick select').flex, css.of(CHAT, '#tools .mode-pick select')['min-width']], ['0 1 auto', '0'], 'it can still shrink');
  assert.equal(H.VAR, '--cl-plan-room');
  assert.equal(H.HOLD, 'Auto');
});

test('room() is the wider of "Auto" and the plan mode\'s name, in ems of the font size', () => {
  const widths = { Auto: 25.656, Plan: 23.516, Planning: 40 };
  const width = (t) => widths[t] || 0;
  assert.equal(H.room(width, 11.05, 'Plan'), Math.ceil((25.656 / 11.05) * 1e6) / 1e6);
  assert.ok(H.room(width, 11.05, 'Plan') * 11.05 >= 25.656, 'never narrower than the words');
  assert.equal(H.room(width, 11.05, 'Planning'), Math.ceil((40 / 11.05) * 1e6) / 1e6, 'a longer name keeps its own room');
  assert.equal(H.room(width, 0, 'Plan'), null, 'no font size');
  assert.equal(H.room(() => 0, 11.05, 'Plan'), null, 'nothing measured');
});

/* A page with #tools and the #mode select, a canvas that measures 2px a letter and MutationObservers run by hand. */
function fakePage(options) {
  const props = new Map();
  const tools = { style: { getPropertyValue: (k) => props.get(k) || '', setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) } };
  const select = { options };
  const observers = [];
  const doc = {
    body: {},
    getElementById: (id) => ({ tools, mode: select }[id] || null),
    createElement: () => ({ getContext: () => ({ font: '', measureText: (t) => ({ width: t.length * 2 }) }) }),
  };
  const win = {
    getComputedStyle: () => ({ fontStyle: 'normal', fontWeight: '400', fontSize: '10px', fontFamily: 'sans-serif' }),
    MutationObserver: class { constructor(cb) { this.cb = cb; } observe(target, opts) { observers.push({ target, opts, cb: this.cb }); } },
  };
  return { doc, win, props, select, observers };
}

test('follow() sets the room on #tools now and again when the mode or the list of modes changes', () => {
  const p = fakePage([{ value: 'default', textContent: 'Manual' }, { value: 'plan', textContent: 'Plan' }]);
  assert.equal(typeof H.follow(p.doc, p.win), 'function');
  assert.equal(p.props.get('--cl-plan-room'), 'calc(0.8 * 1em)', '"Auto" is 8px in 10px letters');
  const mode = p.observers.find((o) => o.target === p.doc.body);
  assert.deepEqual(mode && mode.opts.attributeFilter, ['data-cl-mode'], 'the body names the mode in use (chat.js paintModePill)');
  const list = p.observers.find((o) => o.target === p.select);
  assert.ok(list && list.opts.childList, 'and the select\'s options');
  p.select.options = [{ value: 'plan', textContent: 'Plan it out' }];
  list.cb();
  assert.equal(p.props.get('--cl-plan-room'), 'calc(2.2 * 1em)', 'a longer name than "Auto" keeps its own room');
  assert.equal(H.follow({ getElementById: () => null }, p.win), null, 'nothing to do on a page without the row');
});

test('while permissions are bypassed the words and the icon are in the panel\'s error label, turned from orange to red', () => {
  assert.equal(css.of(PILL, `${NC} #tools`)['--cl-error-label'], 'color-mix(in oklab, var(--cc-error-text) 75%, var(--cc-primary))');
  assert.equal(css.of(PILL, `body.vscode-dark${NC.slice(4)} #tools`)['--cl-error-label'], 'oklch(from var(--cc-error-text) .85 min(c, .11) h)');
  assert.equal(css.of(PILL, `${BYPASS} #tools .send-group .mode-pick`).color,
    'oklch(from var(--cl-error-label) l c calc(h - clamp(0, h - 20, 40) * clamp(0, 61 - h, 1)))');
  /* The same turn that chat.css gives the box's mode colour, which the send button takes. */
  assert.match(css.of(CHAT, `${NC} #composer:has(#mode option[value="bypassPermissions"]:checked)`)['--box-mode'],
    /calc\(h - clamp\(0, h - 20, 40\) \* clamp\(0, 61 - h, 1\)\)/);
});

test('while permissions are bypassed the send and stop buttons are filled in the mode\'s colour, the empty send button its tint', () => {
  const fill = css.of(PILL, `${BYPASS} .send-btn`);
  assert.deepEqual([fill.background, fill.color], ['var(--box-mode)', 'var(--box-raised)']);
  assert.equal(css.of(PILL, `${BYPASS} .send-btn:not(.empty):hover`).filter, 'brightness(1.1)');
  const empty = css.of(PILL, `${BYPASS} #send.empty`);
  assert.deepEqual([empty.opacity, empty.background, empty.color],
    ['1', 'color-mix(in srgb, var(--box-mode) 16%, transparent)', 'color-mix(in srgb, var(--box-mode) 70%, var(--box-raised))']);
  const hc = css.of(PILL, `body.vscode-high-contrast${NC.slice(4)} #composer:has(#mode option[value="bypassPermissions"]:checked) #send.empty`);
  assert.deepEqual([hc['border-style'], hc.background, hc.color], ['dashed', 'transparent', 'color-mix(in srgb, var(--vscode-disabledForeground) 60%, var(--box-raised))']);
  for (const other of ['body[data-agent="Claude Code"]:not(.vscode-high-contrast) .send-btn', 'body[data-agent="Claude Code"]:not(.vscode-high-contrast) #send.empty',
    'body.vscode-high-contrast[data-agent="Claude Code"] #stop', 'body.vscode-high-contrast[data-look="panel"] #send.empty']) {
    assert.ok(css.compare(css.specificity(`${BYPASS} #send.empty`), css.specificity(other)) > 0, `outranks ${other}`);
    assert.ok(css.compare(css.specificity(`${BYPASS} .send-btn`), css.specificity(other.replace('#send.empty', '.send-btn'))) > 0, `outranks ${other} for a filled button`);
  }
});

test("an OpenCode page's Bypass permissions, its build mode under OpenCode's own rules, keeps the page's blue: no rule turns the box, its send and stop buttons or the mode's words red for it", () => {
  for (const [name, text] of [["the page's sheets", chatText.style()], ['claude-mode-pill.css', read('claude-mode-pill.css')]]) {
    const named = text.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{').slice(-2, -1)[0] || '').filter((s) => /build:bypass/.test(s));
    assert.deepEqual(named.map((s) => s.trim()), [], `${name} have no rule for build:bypass`);
  }
});

test("Bypass permissions has the panel's struck-through shield in place of the warning sign, its source named", () => {
  assert.match(chatJs, /bypassPermissions: 'shield-off', 'build:bypass': 'shield-off',/);
  assert.doesNotMatch(chatJs, /bypassPermissions: 'warning'/);
  const m = /\n {4}'shield-off': \['([^']+)'\],\n/.exec(chatJs);
  assert.ok(m, 'no drawn shield');
  assert.equal(m[1], 'M5.9 3.05c.75-.25 1.45-.6 2.1-1.05 1.4 1 3 1.5 5 1.6v4.1c0 .9-.18 1.72-.52 2.47M10.95 12.2C10.13 12.95 9.13 13.56 8 14c-3-1.1-5-3.3-5-6.3V4.3M2.25 2.25l11.5 11.5', "the panel's ShieldSlash path as it is");
  const notices = fs.readFileSync(path.join(ROOT, '..', 'ThirdPartyNotices.txt'), 'utf8');
  assert.match(notices, /Claude Code shield icon\n\nThe struck-through shield that chat\/media\/chat\.js draws for Bypass permissions/);
});

test("the model button's effort is 4px after the name, the space its words start with left out of the drawing", () => {
  const r = css.of(MODEL, `${NC} #tools .model-pill #model .model-effort`);
  assert.deepEqual([r.display, r['margin-left'], r.color], ['inline-block', '4px', 'var(--cc-quiet)']);
  assert.match(chatJs, /el\('span', 'model-effort', ` \$\{effort\.name\}`\)/, "the button's text keeps the space");
});

test("the fitting counts what is cut of plan mode's words from the room of \"Auto\" they keep, as the panel counts its held words", () => {
  const fit = read('composer-fit.js');
  assert.match(fit, /const hold = document\.body\.dataset\.agent === 'Claude Code' && document\.body\.dataset\.clMode === 'plan' && window\.ClaudeModeHold\n\s*\? wordsWidth\(select, window\.ClaudeModeHold\.HOLD\) : 0;/);
  assert.match(fit, /const need = Math\.max\(wordsWidth\(select, select\.options\[select\.selectedIndex\]\.text\), hold\);/);
  assert.ok(at('claude-mode-hold.js') < at('composer-fit.js'), 'the room is known to the page before the fitting reads it');
});
