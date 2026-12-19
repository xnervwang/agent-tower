// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar home page's hovers go away with their controls (media/codex-home.js hover, showTip, watchTip), as on a
 * Codex conversation's page. A hover goes when its control is hidden or removed, for example when Backspace at the
 * start of the box turns plan mode off and hides the Plan pill under the pointer, or when a resize hides the control.
 * A hover whose delay ends after its control has gone is not drawn. A control that stays keeps its hover through
 * other changes to the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { homePage } = require('./home-dom.js');

const tip = (p) => p.doc.querySelector('.home-tip');
const pick = (p, sel, words) => p.$('homePop').querySelectorAll(sel).find((b) => b.textContent.startsWith(words));

/* The page's MutationObservers, kept by the test: changed(node) notifies the ones that watch `node`, or watch one of
   its ancestors with subtree set. */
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

test('Plan\'s hover, shown while the pointer rests on the pill, goes away when Backspace at the start of the box turns plan mode off and hides the pill', (t) => {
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
    assert.equal(tip(p), null, 'and hiding the pill removes its hover');
  } finally { o.restore(); }
});

test('Goal\'s hover goes away when the pill hides, and any hover goes away when a part containing its control hides', (t) => {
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
    assert.equal(tip(p), null, 'hiding Goal removes its hover');
    const add = p.$('homeAdd');
    p.hover(add);
    t.mock.timers.tick(300);
    assert.ok(tip(p), '"+"\'s hover');
    add.parentNode.hidden = true;
    o.changed(add.parentNode);
    assert.equal(tip(p), null, 'hiding the part that "+" is in removes its hover');
  } finally { o.restore(); }
});

test('a resize that hides a hover\'s control removes the hover', (t) => {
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

test('a hover whose delay ends after its control was hidden or removed is not drawn', (t) => {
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
    assert.equal(tip(p), null, 'nor for one removed');
  } finally { o.restore(); }
});

test('a hover whose control stays shown survives other changes to the page', (t) => {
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
    assert.equal(add.getAttribute('aria-describedby'), tip(p).id, 'and the control still points to it with aria-describedby');
    p.leave(add);
    assert.equal(tip(p), null, 'and it still goes when the pointer leaves');
  } finally { o.restore(); }
});
