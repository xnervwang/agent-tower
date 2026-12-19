// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar home page's hovers go with their controls (media/codex-home.js hover, showTip, watchTip), as a Codex
 * conversation's page's do: a hover that shows while its control is hidden or taken out goes too, as Plan's pill hides
 * under the pointer once Backspace at the start of the box turns plan mode off, a resize that hides the control takes it away, and a hover whose wait ends
 * after its control went is not drawn. A control that stays keeps its hover through other changes to the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { homePage } = require('./home-dom.js');

const tip = (p) => p.doc.querySelector('.home-tip');
const pick = (p, sel, words) => p.$('homePop').querySelectorAll(sel).find((b) => b.textContent.startsWith(words));

/* The page's MutationObservers held for the test: changed(node) tells those that watch `node`, or a part it is in with
   subtree, that it changed. */
function observers() {
  const all = new Set();
  class Observer {
    constructor(fn) { this.fn = fn; this.target = null; this.opts = {}; }
    observe(target, opts) { this.target = target; this.opts = opts || {}; all.add(this); }
    disconnect() { all.delete(this); }
  }
  const saved = global.MutationObserver;
  global.MutationObserver = Observer;
  const changed = (node) => {
    for (const o of [...all]) if (o.target === node || (o.opts.subtree && o.target.contains(node))) o.fn([{ type: 'attributes', target: node }], o);
  };
  return { changed, restore: () => { global.MutationObserver = saved; } };
}
/* The home page with plan mode on, its Plan pill shown. */
function withPlan() {
  const p = homePage();
  p.codex();
  p.type('/');
  pick(p, '.home-item', 'Plan mode').click();
  p.type('');
  return p;
}

test('Plan\'s hover, up while the pointer rests on the pill, goes once Backspace at the start of the box turns plan mode off and hides it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = observers();
  try {
    const p = withPlan();
    const plan = p.$('homePlan');
    assert.ok(!plan.hidden, 'the Plan pill');
    p.hover(plan);
    t.mock.timers.tick(300);
    assert.equal(tip(p) && tip(p).textContent, 'Turn plan mode off', 'its hover shows after the pointer rests on it');
    p.type('', 0);
    p.key('Backspace');
    assert.ok(plan.hidden, 'Backspace at the start of the box turns plan mode off and hides the pill, the pointer still where it was');
    o.changed(plan);
    assert.equal(tip(p), null, 'and the pill hidden takes its hover away');
  } finally { o.restore(); }
});

test('Goal\'s hover goes once the pill hides, and a hover goes once a part its control is in hides', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = observers();
  try {
    const p = homePage();
    p.codex();
    p.type('/');
    pick(p, '.home-item', 'Goal').click();
    const goal = p.$('homeGoal');
    assert.ok(!goal.hidden);
    p.hover(goal);
    t.mock.timers.tick(300);
    assert.equal(tip(p) && tip(p).textContent, 'Clear goal');
    goal.hidden = true;
    o.changed(goal);
    assert.equal(tip(p), null, 'Goal hidden takes its hover away');
    const add = p.$('homeAdd');
    p.hover(add);
    t.mock.timers.tick(300);
    assert.ok(tip(p), '"+"\'s hover');
    add.parentNode.hidden = true;
    o.changed(add.parentNode);
    assert.equal(tip(p), null, 'the part "+" is in hidden takes its hover away');
  } finally { o.restore(); }
});

test('a resize that hides a hover\'s control takes the hover away', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = observers();
  try {
    const p = homePage();
    p.codex();
    const mode = p.$('homeMode');
    p.hover(mode);
    t.mock.timers.tick(300);
    assert.ok(tip(p), 'the approval mode\'s hover');
    mode.parentNode.hidden = true;
    p.win.fire('resize');
    assert.equal(tip(p), null);
  } finally { o.restore(); }
});

test('a hover whose wait ends after its control was hidden or taken out is not drawn', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = observers();
  try {
    const p = homePage();
    p.codex();
    const add = p.$('homeAdd');
    const part = add.parentNode;
    p.hover(add);
    part.hidden = true;
    t.mock.timers.tick(300);
    assert.equal(tip(p), null, 'not for a control in a hidden part');
    part.hidden = false;
    p.hover(add);
    add.remove();
    t.mock.timers.tick(300);
    assert.equal(tip(p), null, 'nor for one taken out');
  } finally { o.restore(); }
});

test('a hover whose control stays shown keeps through other changes to the page', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const o = observers();
  try {
    const p = withPlan();
    const add = p.$('homeAdd');
    p.hover(add);
    t.mock.timers.tick(300);
    assert.ok(tip(p));
    o.changed(p.doc.body);
    p.win.fire('resize');
    assert.ok(tip(p), 'a change to the page and a resize leave it');
    assert.equal(add.getAttribute('aria-describedby'), tip(p).id, 'still describing its control');
    p.leave(add);
    assert.equal(tip(p), null, 'it goes as the pointer leaves, as before');
  } finally { o.restore(); }
});
