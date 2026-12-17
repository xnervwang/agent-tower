// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's report in its details on a Claude Code or OpenCode page (media/claude-report-view.js and its sheet), as
 * the Claude Code panel's new look shows it: formatted under Show as written, which shows it as written and then says
 * Show formatted; the page keeps which way it shows across redraws, and a Codex page keeps its box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RV = require('../../media/claude-report-view.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-report-view.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const DETAIL = PAGE.slice(PAGE.indexOf('  function subDetail(e) {'), PAGE.indexOf('  function subFold('));
const rule = (sel) => {
  const i = CSS.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return CSS.slice(CSS.indexOf('{', i) + 1, CSS.indexOf('}', i));
};

/* Just enough of a document for the module: elements with a class list, a dataset, children, text and click
   listeners. */
function fakeDoc() {
  const make = (tag) => {
    const kids = [];
    const listeners = {};
    const classes = new Set();
    const e = {
      tagName: tag.toUpperCase(),
      dataset: {},
      children: kids,
      type: '',
      get className() { return [...classes].join(' '); },
      set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: {
        toggle: (c, on) => { if (on === undefined ? !classes.has(c) : on) classes.add(c); else classes.delete(c); },
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      text: '',
      html: '',
      get textContent() { return e.text + kids.map((k) => k.textContent).join(''); },
      set textContent(v) { kids.length = 0; e.text = String(v); e.html = ''; },
      append: (...n) => kids.push(...n),
      replaceChildren: (...n) => { kids.length = 0; e.text = ''; e.html = ''; kids.push(...n); },
      addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
      click: () => { for (const fn of listeners.click || []) fn({ stopPropagation() {} }); },
    };
    return e;
  };
  return { createElement: make };
}

const md = (target, text) => { target.html = `<p>${text}</p>`; };

test('a report shows formatted first, under Show as written', () => {
  const box = RV.report(fakeDoc(), '**Done.**\n- a\n- b', { render: md });
  assert.equal(box.className, 'map-report');
  const [view, body] = box.children;
  assert.equal(view.className, 'map-report-view');
  assert.equal(view.dataset.reportView, '', 'the panel marks the button\'s row data-report-view');
  const [button] = view.children;
  assert.equal(button.tagName, 'BUTTON');
  assert.equal(button.type, 'button');
  assert.equal(button.textContent, 'Show as written');
  assert.equal(body.className, 'map-report-body md');
  assert.equal(body.html, '<p>**Done.**\n- a\n- b</p>', 'formatted by the page\'s markdown');
});

test('its button shows it as written, then formatted again, and says which way it would show it', () => {
  const seen = [];
  const box = RV.report(fakeDoc(), 'line one\n\n  line two', { render: md, toggled: (w) => seen.push(w) });
  const [view, body] = box.children;
  const [button] = view.children;
  button.click();
  assert.equal(button.textContent, 'Show formatted');
  assert.equal(body.className, 'map-report-body as-written');
  assert.equal(body.textContent, 'line one\n\n  line two', 'its words as written, spaces and breaks kept');
  assert.equal(body.html, '');
  button.click();
  assert.equal(button.textContent, 'Show as written');
  assert.equal(body.className, 'map-report-body md');
  assert.equal(body.html, '<p>line one\n\n  line two</p>');
  assert.deepEqual(seen, [true, false], 'the page is told each way it now shows');
});

test('a report drawn again as written starts as written', () => {
  const box = RV.report(fakeDoc(), 'x', { written: true, render: md });
  assert.equal(box.children[0].children[0].textContent, 'Show formatted');
  assert.equal(box.children[1].textContent, 'x');
  assert.deepEqual([RV.words(false), RV.words(true)], ['Show as written', 'Show formatted']);
});

test("a subagent's details draw its report so on a Claude Code or OpenCode page, keeping which way across redraws", () => {
  assert.match(DETAIL, /const RVW = AGENT !== 'Codex' \? window\.ClaudeReportView : null;/, 'not on a Codex page');
  assert.match(DETAIL, /RVW\.report\(document, String\(e\.summary\), \{ written: unfolded\.has\(writtenKey\), render: \(t, s\) => renderMarkdown\(t, s\),/);
  assert.match(DETAIL, /toggled: \(w\) => \{ if \(w\) unfolded\.add\(writtenKey\); else unfolded\.delete\(writtenKey\); \}/);
  assert.match(DETAIL, /\} else if \(e\.ended && e\.summary\) out\.push\(el\('pre', 'map-full', String\(e\.summary\)\)\);/, 'a Codex page keeps its box');
  assert.ok(DETAIL.indexOf('RVW.report(') < DETAIL.indexOf('subFold(`${e.key}:prompt`'), 'the report before the prompt');
});

test("the report and its button take the Claude Code panel's look", () => {
  const box = rule('body:not([data-agent="Codex"]) .map-report');
  assert.match(box, /margin-top: 4px;/, '12px under what is over it with the details\' 8px gap');
  assert.match(box, /color: var\(--cc-ink-read, inherit\);/);
  assert.match(box, /line-height: 1\.5;/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-report-body.as-written'), /white-space: pre-wrap;\s*word-break: break-word;/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-report-body.md'), /white-space: normal;/, 'formatted, its blocks laid out as a reply\'s');
  const view = rule('body:not([data-agent="Codex"]) .map-report-view');
  assert.match(view, /color: var\(--cc-dialog-quiet, var\(--vscode-descriptionForeground\)\);/, 'a dialog\'s quiet ink');
  assert.match(view, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 0\.85\);/);
  assert.match(view, /user-select: none;/);
  const button = rule('body:not([data-agent="Codex"]) .map-report-view > button');
  for (const d of ['min-height: 24px;', 'padding: 0 2px;', 'border: none;', 'border-radius: 4px;', 'outline-offset: -2px;', 'background: none;',
    'color: inherit;', 'font: inherit;', 'text-decoration: underline color-mix(in srgb, currentColor 75%, transparent);', 'cursor: pointer;']) {
    assert.ok(button.includes(d), d);
  }
  assert.match(rule('body:not([data-agent="Codex"]).vscode-high-contrast .map-report-view > button'), /text-decoration-color: currentColor;/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-report-view > button:hover'), /color: var\(--cc-ink-strong, var\(--vscode-foreground\)\);/);
});

test('the page loads the module before chat.js and its sheet after the reply prose', () => {
  assert.ok(at('claude-report-view.js') >= 0 && at('claude-report-view.js') < at('chat.js'));
  assert.ok(at('claude-report-view.css') > at('claude-reply-prose.css') && at('claude-report-view.css') > at('chat.css'));
});
