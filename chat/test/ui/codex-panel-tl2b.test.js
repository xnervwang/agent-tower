// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A plan Codex proposes, opened as the Claude Code panel's new look opens a plan: its row's title opens the plan's tab
 * (src/host/plan-preview.js) through the Codex page's host part (src/host/codex-timeline.js detailPage), not an
 * untitled document; and while Implement this plan? asks about it, its row has the ringed dot of a row that waits for
 * your answer and the plan opens beside the conversation once (media/codex-turn.js opensPlanBeside, chat.js
 * paintImplement).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const H = require('../../src/host/codex-timeline');
const T = require('../../media/codex-turn');
const { PlanPreview, titleOf } = require('../../src/host/plan-preview');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PLAN = '# Import refunds\n\n1. Read the export\n2. Write the rows';

/* A host part with a vscode that records the untitled documents and the commands it is asked for. */
function hostPart(opts = {}) {
  const docs = [];
  const ran = [];
  const vscode = {
    workspace: { openTextDocument: async (o) => { docs.push(o); return { ...o, uri: `untitled:${docs.length}` }; },
      onDidChangeConfiguration: () => ({ dispose() {} }), getConfiguration: () => ({ get: () => undefined }) },
    window: { showTextDocument: async () => {} },
    commands: { executeCommand: async (...a) => { ran.push(a); } },
  };
  const part = { onMessage: () => false };
  H.detailPage(part, { vscode, post: () => {}, ...opts });
  return { part, docs, ran };
}
const turn = () => new Promise((r) => setImmediate(r));

test("a plan's row opens the plan's tab, named by the plan's title, with no untitled document", async () => {
  const views = [];
  const { part, docs, ran } = hostPart({ planTab: () => ({ view: (text, how) => views.push([text, how]) }) });
  assert.equal(part.onMessage({ type: 'cxShowPlan', text: PLAN }), true);
  await turn();
  assert.deepEqual(views, [[PLAN, { focus: true, untitled: H.PLAN_UNTITLED }]], 'the tab, with the focus');
  assert.deepEqual([docs.length, ran.length], [0, 0], 'no untitled document and no Markdown preview');
  assert.equal(H.PLAN_UNTITLED, 'Codex’s Plan');
  assert.equal(part.onMessage({ type: 'cxShowPlan', text: '  \n' }), true);
  await turn();
  assert.equal(views.length, 1, 'a plan with no words opens nothing');
  /* The Codex page's host part is given the page's plan tab, the one a Claude Code page's plan opens in. */
  assert.match(INDEX, /detailPage\(cxComposer, \{ vscode, post: \(m\) => chat\.post\(m\), conversation: conv, planTab: \(\) => chat\.planTab\(\) \}\);/);
});

test("the plan's tab is named Codex's Plan for a plan with no title of one #, and opens beside without the focus when asked", () => {
  assert.equal(titleOf('1. a', 'Codex’s Plan'), 'Codex’s Plan');
  assert.equal(titleOf('# Import refunds\n1. a', 'Codex’s Plan'), 'Import refunds');
  assert.equal(titleOf('1. a'), 'Claude’s Plan', "a Claude Code page's plan keeps its name");
  const vscode = createFakeVscode();
  vscode.ViewColumn = { Beside: -2 };
  const tabs = [];
  vscode.window.createWebviewPanel = (viewType, title, show) => {
    const p = createFakePanel();
    Object.assign(p, { title, show, revealed: [] });
    p.reveal = (col, keep) => { p.revealed.push(keep); };
    tabs.push(p);
    return p;
  };
  const tab = new PlanPreview({ vscode, extensionUri: Uri.file(ROOT) });
  tab.view('1. Read the export', { focus: false, untitled: 'Codex’s Plan' });
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].title, 'Codex’s Plan');
  assert.deepEqual(tabs[0].show, { viewColumn: -2, preserveFocus: true }, 'beside, the focus kept where it is');
  tab.view(PLAN, { untitled: 'Codex’s Plan' });
  assert.equal(tabs.length, 1, 'the same tab');
  assert.equal(tabs[0].title, 'Import refunds');
  assert.deepEqual(tabs[0].revealed, [false], 'brought to the front with the focus, as a row opens it');
  tab.dispose();
  tab.view(PLAN);
  assert.deepEqual(tabs[1].show, { viewColumn: -2, preserveFocus: false }, 'with the focus by default');
});

test('Implement this plan? opens the plan beside the conversation once, for a plan a turn proposed while the page was open', async () => {
  assert.equal(T.opensPlanBeside('p1', { live: true, opened: new Set() }), true);
  assert.equal(T.opensPlanBeside('p1', { live: true, opened: new Set(['p1']) }), false, 'once for each plan');
  assert.equal(T.opensPlanBeside('p1', { live: false, opened: new Set() }), false, 'not for a plan from before the page was loaded');
  assert.equal(T.opensPlanBeside('', { live: true, opened: new Set() }), false, 'nothing asked');
  const views = [];
  const { part, docs } = hostPart({ planTab: () => ({ view: (text, how) => views.push([text, how]) }) });
  part.onMessage({ type: 'cxShowPlan', text: PLAN, beside: true });
  await turn();
  assert.deepEqual(views, [[PLAN, { focus: false, untitled: H.PLAN_UNTITLED }]], 'beside, the focus left in the conversation');
  assert.equal(docs.length, 0);
  /* A host with no plan tab opens nothing by itself: an untitled document is opened only for a click on the row. */
  const bare = hostPart();
  assert.equal(bare.part.onMessage({ type: 'cxShowPlan', text: PLAN, beside: true }), true);
  await turn();
  assert.deepEqual([bare.docs.length, bare.ran.length], [0, 0]);
});

test("while Implement this plan? asks, the plan's row is marked as waiting for the answer, and the plan opens beside once", () => {
  const fn = /\n  function paintImplement\(\) \{\n[\s\S]*?\n  \}\n/.exec(PAGE);
  assert.ok(fn, 'paintImplement');
  const body = fn[0];
  assert.match(body, /if \(head && head\.status !== 'idle'\) implementSawWork = true;/, 'the page saw a turn at work');
  assert.match(body, /const row = id && !document\.body\.classList\.contains\('cx-child-ro'\) \? nodes\.get\(id\) : null;\n\s*const rowEl = row && row\.planRow \? row\.el : null;/,
    "the plan's row, on a page that shows the question");
  assert.match(body, /if \(askedPlanRow && askedPlanRow !== rowEl\) delete askedPlanRow\.dataset\.asked;\n\s*if \(rowEl\) rowEl\.dataset\.asked = 'true';\n\s*askedPlanRow = rowEl;/,
    'marked while asked, the mark taken off once it is not');
  assert.match(body, /if \(rowEl && T\.opensPlanBeside\(id, \{ live: implementSawWork, opened: plansOpened \}\)\) \{\n\s*plansOpened\.add\(id\);\n\s*if \(row\.item && row\.item\.text\) api\.postMessage\(\{ type: 'cxShowPlan', text: row\.item\.text, beside: true \}\);/,
    'opened beside once');
  assert.ok(body.indexOf('askedPlanRow = rowEl') < body.indexOf('if (implementBox.dataset.plan === id'), 'before the question returns unchanged');
  assert.match(PAGE, /let askedPlanRow = null;\n\s*let implementSawWork = false;\n\s*const plansOpened = new Set\(\);\n\s*function paintImplement\(\) \{/);
  /* fillPlanRow sets the row's class anew each time it is drawn; the mark is an attribute, which that leaves. */
  assert.match(PAGE, /entry\.el\.className = `tool tl bare-row plan-row state-\$\{item\.state \|\| 'done'\}`;/);
});
