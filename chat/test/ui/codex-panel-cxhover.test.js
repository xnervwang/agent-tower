// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Under the pointer on a Codex conversation's page (media/codex-timeline.js, media/codex-timeline.css), as Codex's own
 * page draws it: Hook feedback under a hook's feedback is a link whose dim words light up to the page's colour, and
 * a change card's View changes has no tip of its own, the theme's colour of a list row under the pointer and the same
 * 8% edge it has at rest.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');

/* The declarations of the first rule whose selector list holds `selector`. */
function rule(selector) {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(CSS))) {
    const sels = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim());
    if (sels.includes(selector)) return m[2];
  }
  return null;
}

test("Hook feedback's words light up to the page's own colour under the pointer", () => {
  const hover = rule('.cx-hook-link:hover');
  assert.ok(hover, 'a hover rule for the Hook feedback block');
  assert.match(hover, /color:\s*var\(--vscode-foreground\)/);
  assert.match(rule('.cx-hook-label'), /color:\s*var\(--muted\)/, 'dim at rest');
});

test('View changes has no tip of its own', () => {
  assert.doesNotMatch(SRC, /Open the changes in a diff tab/);
  const mount = SRC.slice(SRC.indexOf('function mountChanges('), SRC.indexOf('function paintChanges('));
  assert.match(mount, /tip\(entry\.viewBtn, ''\);/, 'its title and tip are taken off');
});

/* A turn's change as Codex's replay gives it for a file it added: git's new file mode line comes before the file's name. */
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, findAll, fire, fakeDocument } = require('./codex-fake-page');
const ADDED = 'diff --git a/budget.py b/budget.py\nnew file mode 100644\n--- /dev/null\n+++ b/budget.py\n@@ -0,0 +1,2 @@\n+def over_budget(total):\n+    return total > 100\n';
const TWO = `${ADDED}diff --git a/c.py b/c.py\nindex 1111111..2222222 100644\n--- a/c.py\n+++ b/c.py\n@@ -1 +1 @@\n-a\n+b\n`;
const turnDiff = (text, files) => vm.reduceAll([{ type: 'turnStart', turnId: 't', at: 1 },
  { type: 'other', kind: 'turn/diff/updated', id: 'd1', title: 'Changes', text, detail: { files }, at: 3 }], vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1000)
  .items.find((it) => it.kind === 'other');

test('a diff of a file added is one file, added, its git lines before the name not among its lines', () => {
  const item = turnDiff(ADDED, [{ path: 'budget.py', kind: 'add', added: 2, removed: 0 }]);
  const files = CT.diffFiles(item.change);
  assert.deepEqual(files.map((f) => [f.path, f.kind, f.added, f.removed]), [['budget.py', 'add', 2, 0]]);
  assert.ok(files[0].rows.every((r) => !/file mode/.test(String(r.t || ''))));
  const two = CT.diffFiles(turnDiff(TWO, []).change);
  assert.deepEqual(two.map((f) => [f.path, f.kind, f.added, f.removed]), [['budget.py', 'add', 2, 0], ['c.py', 'update', 1, 1]], 'the next file\'s git lines end neither file');
  assert.ok(two[0].rows.every((r) => !/^index /.test(String(r.t || ''))), 'no index line at the end of the first');
  const part = CT.fileChange(turnDiff(TWO, []).change, { path: 'c.py' }, 1);
  assert.deepEqual(CT.diffFiles(part).map((f) => [f.path, f.kind]), [['c.py', 'update']], 'a file of several is found by its name');
  const plain = { kind: 'patch', path: 'a.txt', rows: [{ k: '@', t: '@@ -1 +1 @@' }, { k: ' ', t: 'index abc..def' }, { k: '+', t: 'b' }] };
  assert.equal(CT.diffFiles(plain)[0].rows.filter((r) => r.k === ' ').length, 1, 'a kept line that reads like git\'s, with no file after it, stays');
});

test("a card of one file added shows the file's diff over the page once the pointer has stayed on it", (t) => {
  const saved = global.document;
  global.document = fakeDocument();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const item = turnDiff(ADDED, [{ path: 'budget.py', kind: 'add', added: 2, removed: 0 }]);
    const entry = { changes: true, el: el('div', 'changes-card tl'), viewBtn: el('button', 'changes-view secondary', 'View changes'), counts: el('span', 'changes-counts', '+2 -0'), files: el('div', 'changes-files'), item };
    entry.files.hidden = true;
    const head = el('div', 'changes-head');
    head.append(el('span', 'changes-icon'), entry.counts, entry.viewBtn);
    entry.el.append(head, entry.files);
    global.document.body.append(entry.el);
    CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0, api: { postMessage() {} } }).paintTimeline();
    fire(entry.el, 'mouseenter');
    t.mock.timers.tick(800);
    const box = findIn(global.document.body, /\bcx-diff-preview\b/);
    assert.ok(box && !box.hidden, 'its diff over the page');
    assert.deepEqual(findAll(box, /\bcx-diff-name\b/).map((n) => n.textContent), ['budget.py']);
    assert.equal(box.getAttribute('aria-label'), 'budget.py');
  } finally { t.mock.timers.reset(); global.document = saved; }
});

test('the box is 64px narrower than the row edge to edge, rounded 12px, on the drop-downs\' colour', () => {
  const box = rule('.cx-diff-preview');
  assert.match(box, /box-sizing:\s*border-box/);
  assert.match(box, /border-radius:\s*12px/);
  assert.match(box, /background:\s*var\(--vscode-dropdown-background,/);
});

test('View changes under the pointer: the theme\'s colour of a list row under the pointer (8% white in Dark 2026), its 8% edge kept', () => {
  const hover = rule('body.cx-tl #log .changes-card .changes-view:hover');
  assert.ok(hover, 'a hover rule');
  assert.match(hover, /background:\s*var\(--vscode-list-hoverBackground\)/);
  assert.match(hover, /border-color:\s*color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\)/);
  assert.doesNotMatch(hover, /toolbar-hoverBackground/);
  assert.equal(rule('body.vscode-light.cx-tl #log .changes-card .changes-view:hover'), null, 'the same colour in a light theme, the theme\'s own');
});
