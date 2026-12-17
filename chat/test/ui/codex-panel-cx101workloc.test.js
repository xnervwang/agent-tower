// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Under the pointer the goal bar's buttons (media/goal-bar.js) look like Codex's own ghost icon buttons: they take the
 * theme's list hover fill (Codex's secondary ghost hover, which its panel in VS Code takes from list.hoverBackground),
 * and a disabled button takes no fill at all, since Codex fills its ghost buttons only while they are enabled.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const GB = require('../../media/goal-bar');

/* The goal bar's style sheet, as ensureStyle puts it in a page's head. */
function styleOf() {
  const make = (tag) => ({
    tagName: tag.toUpperCase(), children: [], attrs: {}, id: '', _text: '',
    get textContent() { return this._text; },
    set textContent(v) { this._text = String(v); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(x) { this.children.push(x); return x; },
  });
  const head = make('head');
  const doc = { head, documentElement: make('html'), createElement: make, getElementById: () => null };
  GB.ensureStyle(doc);
  assert.equal(head.children.length, 1, 'one style element');
  return head.children[0].textContent;
}

/* The style sheet's rules, innermost first where one is nested in an at-rule, as one entry per selector with the
   rule's declarations. */
function rules(css) {
  const out = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const sel of m[1].split(',')) out.push({ sel: sel.trim(), body: m[2] });
  }
  return out;
}

/* The rules that give a goal bar button a fill under the pointer. */
function hoverFills() {
  return rules(styleOf()).filter((r) => /^\.goal-bar\b.*\bbutton\b.*:hover/.test(r.sel) && /(^|;)\s*background(-color)?\s*:/.test(r.body));
}

test("the goal bar's buttons take the theme's list hover fill under the pointer, as Codex's ghost buttons do", () => {
  const fills = hoverFills();
  assert.ok(fills.length > 0, 'a rule fills a goal bar button under the pointer');
  for (const r of fills) {
    assert.match(r.body, /(^|;)\s*background: var\(--vscode-list-hoverBackground\);/, `${r.sel} fills with the list hover colour`);
    assert.doesNotMatch(r.body, /8%/, `${r.sel} is not the text colour at 8%`);
  }
});

test('a disabled goal bar button takes no fill under the pointer, since Codex fills its ghost buttons only while they are enabled', () => {
  const fills = hoverFills();
  assert.ok(fills.length > 0, 'a rule fills a goal bar button under the pointer');
  for (const r of fills) {
    const button = r.sel.slice(r.sel.search(/\bbutton\b/));
    assert.match(button, /^button(\[[^\]]*\]|\.[\w-]+)*(:not\(:disabled\)|:enabled)/, `${r.sel} leaves a disabled button out`);
  }
});
