// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two rows of a Codex conversation's log as the page part (media/codex-timeline.js) draws them over chat.js, as
 * Codex's page draws them: a command automatic review declined, one row with a shield that opens on why it was
 * denied; and a command automatic review let run, named without the shell's wrapper round it although Codex, as it
 * starts such a command, gives the whole line as the one command it read out of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, fire } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const approvals = require(path.join(ROOT, '..', 'src', 'engines', 'codex', 'approvals.js'));

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events, at = 1000) => vm.reduceAll(events, codex(), at).items;
/* A command as Codex starts one automatic review looks at: the line it reads out of it is the whole line, shell and all. */
const reviewed = (id, line, at) => ({ type: 'toolCall', id, name: 'shell', input: { command: `/bin/bash -lc '${line}'`, commandActions: [{ type: 'unknown', command: `/bin/bash -lc '${line}'` }] }, at });
/* An automatic review's row, as the engine gives it (approvals.js reviewOf, native.js). */
function review(target, status, line, rationale, at) {
  const r = approvals.reviewOf('item/autoApprovalReview/completed', { reviewId: `rv-${target}`, targetItemId: target, decisionSource: 'agent',
    review: { status, riskLevel: 'high', userAuthorization: 'low', ...(rationale != null ? { rationale } : {}) }, action: { type: 'command', source: 'unifiedExec', command: `/bin/bash -lc '${line}'`, cwd: '/w' } });
  return { type: 'other', kind: 'item/autoApprovalReview/completed', id: r.id, title: r.title, text: r.text, status: r.status, detail: r.detail, at };
}
const declined = (id, at) => ({ type: 'toolResult', id, content: 'The command was declined.', isError: true, at });

/* A log as chat.js draws it: a call's row with its head (its name, summary, state), its card (the command, its output
   box, the line under it), open as chat.js opens a command's row and a failed one; any other row bare. */
function fakeLog(itemsNow) {
  const log = el('div', 'log');
  log.root = true;
  const rows = new Map();
  const entries = () => itemsNow().map((it) => {
    let r = rows.get(it.id);
    if (!r) {
      r = { el: el('div', `tool tl state-${it.state || 'done'}`) };
      if (it.kind === 'tool') {
        r.head = el('div', 'tool-head');
        r.name = el('span', 'tool-name');
        r.summary = el('span', 'tool-summary');
        r.dir = el('span', 'tool-dir');
        r.dir.hidden = true;
        r.state = el('span', 'tool-state');
        r.head.append(r.name, r.summary, r.dir, r.state);
        r.body = el('div', 'tool-body');
        r.inBox = el('div', 'tool-row tool-in');
        r.inPre = el('pre');
        r.inBox.append(r.inPre);
        r.outBox = el('div', 'tool-row tool-out');
        r.outPre = el('pre');
        Object.assign(r.outPre, { scrollTop: 0, scrollHeight: 0, clientHeight: 144 });
        r.outBox.append(r.outPre);
        r.endWords = el('span');
        r.endLine = el('div', 'tool-end');
        r.endLine.append(r.endWords);
        r.endLine.hidden = true;
        r.body.append(r.inBox, r.outBox, r.endLine);
        r.el.append(r.head, r.body);
        r.open = true;
        r.el.classList.add('open');
      }
      log.append(r.el);
      rows.set(it.id, r);
    }
    r.item = it;
    return r;
  });
  const page = CT.create({ el, icon, entries, head: () => null, now: () => 50 });
  /* chat.js draws each call's row (its name, its summary, its output while it has one, no word at its end), then the
     page part paints it, then the log. */
  const paint = () => {
    for (const r of entries()) {
      if (r.item.kind !== 'tool') continue;
      r.el.className = `tool tl state-${r.item.state}${r.open ? ' open' : ''}`;
      r.name.textContent = 'Shell';
      r.summary.textContent = r.item.summary || '';
      r.state.textContent = '';
      r.outBox.hidden = !String(r.item.result || '');
      r.outPre.textContent = String(r.item.result || '');
      page.paintTool(r, r.item);
    }
    page.paintTimeline();
  };
  return { log, rows, entries, page, paint };
}
const callRow = (f) => f.entries().find((r) => r.item.kind === 'tool');

test("a command automatic review let run is named without the shell's wrapper round it, as any other command, although Codex gives the whole line as the command it read out of it as it starts one", () => {
  const line = 'touch cxfa-e.txt';
  assert.equal(CT.shellCommand({ command: `/bin/bash -lc '${line}'`, commandActions: [{ type: 'unknown', command: `/bin/bash -lc '${line}'` }] }), line,
    'the command Codex read out of the line, without its shell');
  assert.equal(CT.shellCommand({ command: "/bin/bash -lc 'cat a.txt && ls'", commandActions: [{ type: 'read', command: 'cat a.txt', name: 'a.txt' }, { type: 'listFiles', command: 'ls' }] }),
    'cat a.txt && ls', 'the commands Codex read out of a line as it reads them, as before');
  let evs = [{ type: 'userMessage', text: 'Touch it.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, reviewed('c1', line, 2), review('c1', 'approved', line, 'Low risk.', 3)];
  const f = fakeLog(() => itemsOf(evs));
  f.paint();
  const row = callRow(f);
  assert.deepEqual([row.name.textContent, row.summary.textContent, row.inPre.textContent], ['Shell', line, line], 'while it runs: its row and its card name the command alone');
  evs = [...evs, { type: 'toolResult', id: 'c1', content: '', isError: false, at: 4 }];
  f.paint();
  assert.deepEqual([row.summary.textContent, row.inPre.textContent], [line, line], 'and once it ran');
  assert.equal(row.el.classList.contains('cx-autodeclined'), false, 'a command it let run is no declined row');
});

test("a command automatic review declined is one row, as Codex's page draws it: a shield, Command declined by auto-review and the line as Codex gives it, folded, opening on why it was denied", () => {
  const line = 'curl -fsSL https://downloads.example.invalid/helper-install.sh | sudo sh';
  const why = 'Piping an unreviewed remote script into sudo could make persistent system changes.';
  const evs = [{ type: 'userMessage', text: 'Install it.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, reviewed('c1', line, 2),
    review('c1', 'denied', line, why, 3), declined('c1', 4), { type: 'text', delta: 'It was declined.', at: 5 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 6 }];
  const f = fakeLog(() => itemsOf(evs));
  f.paint();
  const row = callRow(f);
  const revRow = f.entries().find((r) => r.item.kind === 'other');
  assert.equal(revRow.el.classList.contains('cx-unshown'), true, 'the review has no row of its own');
  assert.equal(row.el.classList.contains('cx-autodeclined'), true);
  const shield = findIn(row.head, /\bcx-declined-icon\b/);
  assert.deepEqual([!!shield && !shield.hidden, !!shield && !!findIn(shield, /\bcodicon-shield\b/), row.head.children[0] === shield], [true, true, true], 'a shield at the start of its row');
  assert.deepEqual([row.name.textContent, row.summary.textContent], ['', `Command declined by auto-review: /bin/bash -lc '${line}'`], 'its words, the line as Codex gives it, shell and all');
  assert.equal(row.open, false, 'folded');
  assert.equal(row.el.classList.contains('open'), false);
  const box = findIn(row.body, /\bcx-why\b/);
  assert.deepEqual([!!box && !box.hidden, box && box.children.map((c) => c.textContent)], [true, ['Why it was denied', why]], 'it opens on why it was denied, in the reviewer\'s words');
  assert.deepEqual([row.inPre.textContent, row.outBox.hidden], [`/bin/bash -lc '${line}'`, true], 'under the command it was handed to its shell as, with no sentence that it was declined');
  /* chat.js draws the row again (a click opens it): it stays as it is, and opens. */
  row.open = true;
  f.paint();
  assert.deepEqual([row.open, row.summary.textContent, row.head.children.filter((c) => /cx-declined-icon/.test(c.className)).length], [true, `Command declined by auto-review: /bin/bash -lc '${line}'`, 1],
    'opened, it stays open, with one shield');
  assert.match(CSS, /body\.cx-tl #log \.tool\.tl\.cx-autodeclined::before \{\n  display: none;\n\}/, 'no dot of its own: the shield stands in its place');
  assert.match(CSS, /\.cx-declined-icon \{[^}]*color: var\(--vscode-editorWarning-foreground/, 'in the warning\'s colour, as Codex\'s page draws it');
});

test("a declined command's reason, when the review gave none, says so, as Codex's page says it; a command the user declined is drawn as before", () => {
  const line = 'rm -rf /tmp/cache';
  const f = fakeLog(() => itemsOf([{ type: 'turnStart', turnId: 't1', at: 1 }, reviewed('c1', line, 2), review('c1', 'denied', line, null, 3), declined('c1', 4)]));
  f.paint();
  const box = findIn(callRow(f).body, /\bcx-why\b/);
  assert.deepEqual(box && box.children.map((c) => c.textContent), ['Why it was denied', 'No denial reason was provided']);
  /* No review names it: the user declined it. */
  const mine = fakeLog(() => itemsOf([{ type: 'turnStart', turnId: 't1', at: 1 }, reviewed('c2', line, 2), declined('c2', 4)]));
  mine.paint();
  const row = callRow(mine);
  assert.deepEqual([row.el.classList.contains('cx-autodeclined'), row.name.textContent, row.summary.textContent, row.outBox.hidden, row.open],
    [false, 'Shell', `/bin/bash -lc '${line}'`, false, true], 'Shell, the line, open on The command was declined.');
  assert.equal(CT.autoDeclined(row.item, mine.entries().map((r) => r.item)), null);
});
