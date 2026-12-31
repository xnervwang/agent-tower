// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message a supervisor passed on for the user keeps the box of the user's own messages, with a purple bar down its
 * left edge in place of the blue one: #c084fc, or #7c3aed in a light theme, 3px wide,
 * whether or not agentTower.chat.userMessageEdge draws a bar on the user's own. The pinned copy and the queued row
 * take the box's bar from the same variable, so they have it too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const CSS = chatText.style();

/* Every rule of the stylesheet with no rule inside it, in order: its selectors and its declarations. */
function rules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    const head = m[1].trim();
    if (head.startsWith('@')) continue;
    const decls = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    /* Split at the commas between selectors, not at those of a list inside :not(). */
    out.push({ at: m.index, selectors: head.split(/,(?![^()]*\))/).map((s) => s.trim().replace(/\s+/g, ' ')), decls });
  }
  return out;
}
const ALL = rules(CSS);
const setting = (prop) => ALL.filter((r) => prop in r.decls);
const last = (list, sel) => list.filter((r) => r.selectors.includes(sel)).pop();

test("a supervisor's message has a purple bar, the light one in a light theme", () => {
  const bar = setting('--own-bar');
  const dark = last(bar, 'body .msg.user.supervisor');
  const light = last(bar, 'body.vscode-light .msg.user.supervisor');
  assert.ok(dark && light, 'rules give a supervisor\'s message a bar colour of its own');
  assert.equal(dark.decls['--own-bar'], '#c084fc');
  assert.equal(light.decls['--own-bar'], '#7c3aed');
  assert.ok(dark.selectors.includes('body #pinned.supervisor') && light.selectors.includes('body.vscode-light #pinned.supervisor'),
    'its pinned copy too');
  /* Those rules come after every other one that sets the variable on a message or its pinned copy, and none of those is
     more specific, so the purple holds with the setting off as well. */
  const others = bar.filter((r) => r !== dark && r !== light && r.selectors.some((s) => /(\.msg\.user|#pinned)(:where\([^{}]*\))?$/.test(s)));
  assert.ok(others.length >= 2, 'the blue bar and the one with the setting off are found');
  for (const r of others) {
    assert.ok(r.at < dark.at, `${r.selectors.join(', ')} comes before the supervisor's bar`);
    assert.ok(!r.selectors.some((s) => s.includes('vscode-light') && s.includes('userMessageEdge')), `${r.selectors.join(', ')} is no more specific`);
  }
  /* No high contrast theme has a rule of its own for it: the purple of a dark theme there. */
  assert.ok(!bar.some((r) => r.selectors.some((s) => /high-contrast/.test(s) && /supervisor/.test(s))));
});

test("its bar is the 3px one of the user's messages, and the setting that thins or removes theirs leaves it", () => {
  const box = ALL.filter((r) => r.selectors.includes('.msg.user .user-box') && r.decls['border-left']);
  assert.ok(box.some((r) => r.decls['border-left'] === '3px solid var(--own-bar)'), "the box's bar is 3px of --own-bar");
  const pinned = ALL.filter((r) => r.selectors.includes('#pinned') && r.decls['border-left']);
  assert.ok(pinned.some((r) => r.decls['border-left'] === '3px solid var(--own-bar)'), "and so is its pinned copy's");
  /* A rule that narrows the left edge of a box or of the pinned copy, its own or through border-width. */
  const narrows = (r) => r.decls['border-left-width'] !== undefined
    || (r.decls['border-width'] !== undefined && !/ 3px$/.test(r.decls['border-width']));
  const edgeOff = ALL.filter((r) => narrows(r) && r.selectors.some((s) => s.includes('userMessageEdge') && /(\.user-box|#pinned)$/.test(s)));
  assert.ok(edgeOff.length >= 3, 'the rules that thin the bar with the setting off are found');
  for (const r of edgeOff) {
    for (const s of r.selectors.filter((x) => /(\.user-box|#pinned)$/.test(x))) {
      assert.match(s, /(\.msg\.user|#pinned):not\(\.supervisor, \.peer\)/, `${s} leaves a supervisor's message its bar`);
    }
  }
});
