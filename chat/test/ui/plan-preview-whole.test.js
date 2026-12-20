// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The plan's tab shows the whole plan, however long, the page scrolling over it, as the Claude Code panel's plan
   preview does: the chat page's plan card holds a plan to its first 360px (chat.css .plan-md), and the tab, whose
   plan is drawn in the same .plan-md box, lifts that hold for itself only (media/plan-preview.css). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const CHAT = rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8'));
const TAB = rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.css'), 'utf8'));
const LIFT = 'body.plan-preview .plan-md';

const page = () => {
  const { PlanPreview } = require('../../src/host/plan-preview');
  return PlanPreview.prototype.html.call({ vscode: { Uri: { joinPath: (...a) => ({ path: a.map((x) => x.path || x).join('/') }) } }, extensionUri: { path: '/x' }, dirs: {} },
    { cspSource: 'https://w', asWebviewUri: (u) => u.path });
};

test("the chat page's plan card still holds a plan to its first 360px until it is shown whole", () => {
  assert.deepEqual([of(CHAT, '.plan-md')['max-height'], of(CHAT, '.plan-md').overflow], ['360px', 'hidden'], 'the folded card');
  assert.equal(of(CHAT, '.plan-card.plan-whole .plan-md')['max-height'], 'none', 'the card shown whole');
  assert.equal(TAB.filter((r) => /plan-card|plan-whole/.test(r.selector)).length, 0, "the tab's sheet sets nothing of the card's");
});

test("the plan's tab lifts the 360px hold on its plan, over the chat page's rule, whatever the order of the sheets", () => {
  assert.equal(of(TAB, LIFT)['max-height'], 'none');
  assert.ok(compare(specificity(LIFT), specificity('.plan-md')) > 0, `${LIFT} wins over .plan-md`);
  const held = (rules) => rules.filter((r) => /\.plan-md\b|#content|#holder/.test(r.selector) && r.decl['max-height']).map((r) => `${r.selector} ${r.decl['max-height']}`);
  assert.deepEqual(held(CHAT), ['.plan-md 360px', '.plan-card.plan-whole .plan-md none'], "the chat page's only heights for a plan: the card's");
  assert.deepEqual(held(TAB), [`${LIFT} none`], "the tab's only one: none");
  for (const s of ['#content', '#holder', 'body.plan-preview']) {
    assert.ok(!of(TAB, s)['max-height'] && [undefined, 'auto'].includes(of(TAB, s).height), `${s} has no height of its own`);
  }
});

test("the tab's page grows with its plan and scrolls over it: the plan in .plan-md under a body of class plan-preview", () => {
  const html = page();
  assert.match(html, /<body class="plan-preview" data-look="panel">/);
  assert.match(html, /<div id="holder"><div id="content" class="md plan-md"><\/div><\/div>/);
  assert.ok(html.indexOf('chat.css') < html.indexOf('plan-preview.css'), "the tab's sheet after the chat page's");
  assert.equal(of(TAB, 'html').height, 'auto', 'the root as tall as the page');
  assert.equal(of(TAB, 'body.plan-preview').height, 'auto', 'the body as tall as the plan');
  assert.equal(of(TAB, 'body.plan-preview').overflow, 'auto', 'and the page scrolls');
});
