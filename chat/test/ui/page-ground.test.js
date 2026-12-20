// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ground of a Claude Code or OpenCode page (media/page-ground.js, media/chat.css), as the Claude Code panel's new
 * look works it out: when the theme's editor or side bar background is on the other side of the theme's kind, the page
 * is drawn on the one on the kind's side ('editor' or 'side-bar'); when both are, by the other kind's rules ('both').
 * Visual Studio Code's own themes have none, nor has a high contrast theme, and a Codex page is left as it is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const G = require('../../media/page-ground.js');
const pageFiles = require('../../src/ui/page-files');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'media', 'page-ground.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const RULES = rulesOf(CSS);

/* Each theme as [what it is, the editor's background, the side bar's, the body's theme kind, the ground the panel
   gives its page]: Visual Studio Code's own, then backgrounds set on them in workbench.colorCustomizations. */
const THEMES = [
  ['Dark 2026', '#121314', '#191a1b', 'vscode-dark', null],
  ['Light 2026', '#ffffff', '#fafafd', 'vscode-light', null],
  ['Dark Modern', '#1f1f1f', '#181818', 'vscode-dark', null],
  ['Light Modern', '#ffffff', '#f8f8f8', 'vscode-light', null],
  ['Dark+', '#1e1e1e', '#252526', 'vscode-dark', null],
  ['Light+', '#ffffff', '#f3f3f3', 'vscode-light', null],
  ['Dark High Contrast', '#000000', '#000000', 'vscode-high-contrast', null],
  ['Light High Contrast', '#ffffff', '#ffffff', 'vscode-high-contrast-light', null],
  ['a dark theme with a light side bar', '#121314', '#f3f3f3', 'vscode-dark', 'editor'],
  ['a light theme with a dark side bar', '#ffffff', '#252526', 'vscode-light', 'editor'],
  ['a dark theme with a light editor', '#ffffff', '#191a1b', 'vscode-dark', 'side-bar'],
  ['a light theme with a dark editor', '#1e1e1e', '#f3f3f3', 'vscode-light', 'side-bar'],
  ['a dark theme with both light', '#f5f5f5', '#ffffff', 'vscode-dark', 'both'],
  ['a light theme with both dark', '#1e1e1e', '#252526', 'vscode-light', 'both'],
  ['a dark theme with both a middle grey, not twice as light as the line between dark and light', '#777777', '#777777', 'vscode-dark', null],
  ['a dark high contrast theme with a light side bar', '#000000', '#ffffff', 'vscode-high-contrast', null],
  ['a dark theme whose editor background is not opaque', 'rgba(30, 30, 30, 0.5)', '#191a1b', 'vscode-dark', null],
  ['a dark theme that gives no editor background', '', '#f3f3f3', 'vscode-dark', null],
];

test('the ground of a page in each theme is the one the panel gives its page', () => {
  for (const [what, editor, sideBar, kind, ground] of THEMES) assert.equal(G.groundOf({ editor, sideBar, kind }), ground, what);
  assert.equal(G.DARK_GROUND, 0.18, 'a background is light over a relative luminance of .18');
  assert.equal(G.BOTH, Math.LN2, 'and both are on the other side once more than twice as far from it');
  assert.ok(G.sideOf('#121314', 'vscode-dark') > 0 && G.sideOf('#121314', 'vscode-light') < 0, "a dark background is on a dark theme's side");
  assert.ok(Number.isNaN(G.sideOf('#12131480', 'vscode-dark')), 'one that is not opaque on neither');
  assert.deepEqual(G.channelsOf('#abc'), [0xaa / 255, 0xbb / 255, 0xcc / 255]);
  assert.deepEqual(G.channelsOf('rgba(30, 30, 30, 0.5)'), [30 / 255, 30 / 255, 30 / 255, 0.5]);
});

/* A page's document for follow: the root's style holding `colors`, a body of `kind` with its class, and an observer
   that hands back what it was given. */
function pageOf(colors, kind) {
  const set = new Set([kind, ...(kind === 'vscode-high-contrast-light' ? ['vscode-high-contrast'] : [])]);
  const classList = {
    contains: (c) => set.has(c),
    toggle: (c, on) => { if (on) set.add(c); else set.delete(c); return on; },
    get value() { return [...set].join(' '); },
  };
  const body = { dataset: { vscodeThemeKind: kind, vscodeThemeId: 'theme', agent: 'Claude Code' }, classList };
  const doc = { body, documentElement: { style: { getPropertyValue: (k) => colors[k] || '' } } };
  const watched = [];
  class Observer {
    constructor(fn) { this.fn = fn; }
    observe(target, opts) { watched.push({ target, opts, fn: this.fn }); }
    disconnect() { watched.length = 0; }
  }
  /* VS Code setting the theme on the page, as it does on every change of its colours: the root's colours, the body's
     kind and its class, then the body's theme attributes, which the observer sees. */
  const theme = (next, nextKind, keepClass) => {
    for (const k of Object.keys(colors)) delete colors[k];
    Object.assign(colors, next);
    if (!keepClass) { set.clear(); set.add(nextKind); }
    body.dataset.vscodeThemeKind = nextKind;
    for (const w of watched) w.fn([]);
  };
  return { doc, body, set, Observer, watched, theme };
}
const bg = (editor, sideBar) => ({ '--vscode-editor-background': editor, '--vscode-sideBar-background': sideBar });

test('follow sets the ground on the body when it starts and again each time VS Code sets the theme on it', () => {
  const p = pageOf(bg('#121314', '#f3f3f3'), 'vscode-dark');
  const g = G.follow(p.doc, p.Observer);
  assert.equal(p.body.dataset.ground, 'editor', 'a dark theme with a light side bar: on the editor');
  assert.equal(g.ground(), 'editor');
  assert.equal(p.set.has('vscode-dark') && !p.set.has('vscode-light'), true, 'its class kept');
  assert.equal(p.watched.length, 1);
  assert.equal(p.watched[0].target, p.body, 'the body is watched');
  assert.deepEqual(p.watched[0].opts, { attributes: true, attributeFilter: ['data-vscode-theme-id', 'data-vscode-theme-kind'] }, 'for the theme VS Code sets on it');

  p.theme(bg('#ffffff', '#191a1b'), 'vscode-dark');
  assert.equal(p.body.dataset.ground, 'side-bar', 'a light editor: on the side bar');

  p.theme(bg('#f5f5f5', '#ffffff'), 'vscode-dark');
  assert.equal(p.body.dataset.ground, 'both', 'both light');
  assert.equal(p.set.has('vscode-light') && !p.set.has('vscode-dark'), true, 'and the body has the light class in place of the dark one');

  p.theme(bg('#121314', '#f3f3f3'), 'vscode-dark', true);
  assert.equal(p.body.dataset.ground, 'editor');
  assert.equal(p.set.has('vscode-dark') && !p.set.has('vscode-light'), true, 'its own class back once the ground is another, even before VS Code sets it again');

  p.theme(bg('#121314', '#191a1b'), 'vscode-dark');
  assert.equal('ground' in p.body.dataset, false, 'none in the theme as it is');
  assert.equal(p.set.has('vscode-dark') && !p.set.has('vscode-light'), true);

  p.theme(bg('#1e1e1e', '#252526'), 'vscode-light');
  assert.equal(p.body.dataset.ground, 'both', 'a light theme with both dark');
  assert.equal(p.set.has('vscode-dark') && !p.set.has('vscode-light'), true, 'the dark class in place of the light one');
  g.stop();
  assert.equal(p.watched.length, 0, 'stop lets the body go');
});

test('a high contrast theme keeps its page and its classes, whatever its backgrounds', () => {
  for (const kind of ['vscode-high-contrast', 'vscode-high-contrast-light']) {
    const p = pageOf(bg('#000000', '#ffffff'), kind);
    G.follow(p.doc, p.Observer);
    assert.equal('ground' in p.body.dataset, false, kind);
    assert.deepEqual([...p.set].sort(), kind === 'vscode-high-contrast' ? ['vscode-high-contrast'] : ['vscode-high-contrast', 'vscode-high-contrast-light'].sort(), kind);
  }
});

test('the page starts it as it loads the file, first of its scripts, on a Claude Code or OpenCode page and not on Codex\'s', () => {
  assert.deepEqual(pageFiles.SCRIPTS[0], ['media', 'page-ground.js'], 'the first script');
  for (const [agent, ground] of [['Claude Code', 'editor'], ['OpenCode', 'editor'], ['Codex', undefined]]) {
    const p = pageOf(bg('#121314', '#f3f3f3'), 'vscode-dark');
    p.body.dataset.agent = agent;
    p.body.dataset.look = agent === 'Codex' ? 'codex' : 'panel';
    const ctx = vm.createContext({ document: p.doc, MutationObserver: p.Observer });
    ctx.self = ctx;
    vm.runInContext(SOURCE, ctx);
    assert.equal(typeof ctx.PageGround.groundOf, 'function', `${agent}: window.PageGround`);
    assert.equal(p.body.dataset.ground, ground, `${agent}: its ground`);
    assert.equal(p.watched.length, agent === 'Codex' ? 0 : 1, `${agent}: the body watched`);
  }
});

/* The rule of chat.css for `selector`, and whether it comes after and wins over the rule for `over`. */
const ruleFor = (selector) => of(RULES, selector);
const wins = (selector, over) => {
  const at = (s) => RULES.findIndex((r) => r.selector === s);
  const c = compare(specificity(selector), specificity(over));
  return at(selector) >= 0 && at(over) >= 0 && (c > 0 || (c === 0 && at(selector) > at(over)));
};

test("chat.css draws a page with a ground as the panel draws its page: its background, its ink and its well", () => {
  const TAB = ':root[data-place="tab"]:has(> body:not([data-agent="Codex"]))';
  const ON_EDITOR = ':root:has(> body[data-ground="editor"]:not([data-agent="Codex"]))';
  const ON_SIDE = ':root:has(> body[data-ground="side-bar"]:not([data-agent="Codex"]))';
  assert.equal(ruleFor(ON_EDITOR)['--page-bg'], 'var(--vscode-editor-background, var(--vscode-sideBar-background))', "'editor': on the editor's background");
  assert.equal(ruleFor(ON_SIDE)['--page-bg'], 'var(--vscode-sideBar-background, var(--vscode-editor-background))', "'side-bar': on the side bar's");
  assert.ok(wins(ON_EDITOR, ':root') && wins(ON_SIDE, ':root') && wins(ON_SIDE, TAB), 'wherever the page is, in a tab too');

  const DARK_INK = ':root:has(> body.vscode-dark[data-ground]:not([data-agent="Codex"]))';
  const LIGHT_INK = ':root:has(> body.vscode-light[data-ground]:not([data-agent="Codex"]))';
  assert.equal(ruleFor(DARK_INK)['--at-fg'], 'oklab(from var(--vscode-foreground) max(l, 0.79) a b)', 'the ink at a lightness of at least .79 in a dark theme');
  assert.equal(ruleFor(LIGHT_INK)['--at-fg'], 'oklab(from var(--vscode-foreground) min(l, 0.5) a b)', 'and at most .5 in a light one');
  assert.ok(wins(DARK_INK, ':root') && wins(LIGHT_INK, ':root'), 'over the theme\'s own');

  assert.deepEqual(ruleFor('body[data-ground]:not([data-agent="Codex"])'), { '--vscode-foreground': 'var(--at-fg)', '--vscode-icon-foreground': 'var(--at-fg)' },
    "the page's text and its icons in that ink");
  assert.deepEqual(ruleFor('body[data-ground="side-bar"]:not([data-agent="Codex"])'), { '--vscode-editor-background': 'var(--vscode-sideBar-background)', '--vscode-editor-foreground': 'var(--at-fg)' },
    "'side-bar': the side bar's background stands in for the editor's, the text of code in the page's ink");
  assert.deepEqual(ruleFor('body[data-ground="both"]:not([data-agent="Codex"])'), { '--vscode-editor-foreground': 'var(--at-ink-strong)', '--cc-code-foreground': 'var(--at-fg)' },
    "'both': the editor's text in the strong ink, the text of code in a call's box and a code block in the page's ink");
  assert.equal(ruleFor('body:is([data-ground="side-bar"], [data-ground="both"]):not([data-agent="Codex"])').color, 'var(--vscode-editor-foreground)', 'and the page\'s text in that of code');
  assert.ok(wins('body:is([data-ground="side-bar"], [data-ground="both"]):not([data-agent="Codex"])', 'body'));

  const LIGHT_WELL = 'body.vscode-light[data-ground]:not([data-agent="Codex"])';
  assert.equal(ruleFor(LIGHT_WELL)['--at-well'], '#00000008', "a light page's well is the faint one");
  assert.ok(wins(LIGHT_WELL, 'body.vscode-light'), "over a light theme's own");

  const BOXES = ':root:not([data-place="tab"]) body[data-ground]:not([data-agent="Codex"]) :is(.tool-body, .changes-box, .child:not(.tool.has-prompt > .child), .question.settled .q-form:not(.q-box > .q-form), .plan-box, .md pre)';
  assert.equal(ruleFor(BOXES).background, 'var(--at-well)', "in the side bar the boxes that take the editor's background take the page's well, on any ground");
  for (const box of ['.tool-body', '.changes-box', '.child', '.plan-box', '.md pre']) assert.ok(wins(BOXES, box), `over ${box}'s own`);

  const grounds = RULES.filter((r) => r.selector.includes('data-ground'));
  assert.ok(grounds.length >= 10);
  /* A shell call's box has its well on a Codex page as on the other pages; none of the other rules reaches a Codex
     page. */
  const shellBox = (sel) => / \.tool\.cc-shell > \.tool-body$/.test(sel);
  assert.deepEqual(grounds.filter((r) => !r.selector.includes(':not([data-agent="Codex"])') && !shellBox(r.selector)).map((r) => r.selector), [],
    "none of these rules reaches a Codex page except the one for a shell call's box");
});
