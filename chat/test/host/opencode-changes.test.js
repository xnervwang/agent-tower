// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of an OpenCode page's Review changes (src/host/opencode-changes.js): what the page is told, the
 * multi-file diff a click opens, the figures marked as maybe out of date once a turn ends, that nothing is read but on a
 * click, the notices for no changes and for no snapshots; and how the extension and the panel wire it in.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const O = require('../../src/host/opencode-changes');
const { createFakeVscode } = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = () => new Promise((r) => setTimeout(r, 20));
const ADDED = '--- /dev/null\n+++ b/app/a.txt\n@@ -0,0 +1,2 @@\n+alpha\n+beta\n';
const CHANGED = '--- a/app/c.txt\n+++ b/app/c.txt\n@@ -1,2 +1,2 @@\n one\n-two\n+TWO\n';
const DELETED = '--- a/app/d.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-gone\n';

/* An OpenCode conversation whose sessionChanges() answers with `answer` (or throws it, an Error). */
function conversation(answer, { shows = true } = {}) {
  const subs = new Set();
  const c = { engine: 'opencode', id: 'ses_fake01', cwd: '/w/app', reads: 0, subs,
    on: (fn) => { subs.add(fn); return () => subs.delete(fn); },
    showsChanges: () => shows,
    sessionChanges: async () => { c.reads++; if (answer instanceof Error) throw answer; return typeof answer === 'function' ? answer() : answer; },
    emit: (ev) => { for (const fn of [...subs]) fn(ev); } };
  return c;
}
function setup(t, answer, opts = {}) {
  O.resetForTests();
  const vscode = createFakeVscode();
  const posted = [];
  const conv = conversation(answer, opts);
  let rows = opts.rows !== undefined ? opts.rows : true;
  let clock = 1765000000000;
  const part = O.createOpenCodeChanges({ vscode, conversation: conv, post: (m) => posted.push(m), title: () => 'Write the exporter', hasTurns: () => rows, now: () => clock });
  t.after(() => part && part.dispose());
  return { vscode, posted, conv, part, noRows: () => { rows = false; }, tick: (ms) => { clock += ms; }, last: () => posted.filter((m) => m.type === 'ocChanges').pop() };
}
const THREE = { files: [
  { file: 'app/a.txt', status: 'added', additions: 2, deletions: 0, patch: ADDED },
  { file: 'app/c.txt', status: 'modified', additions: 1, deletions: 1, patch: CHANGED },
  { file: 'app/d.txt', status: 'deleted', additions: 0, deletions: 1, patch: DELETED },
], root: '/w', repository: true, snapshots: true };

test('the page is told to show the button once the conversation has a turn, with nothing counted yet', async (t) => {
  const s = setup(t, THREE, { rows: false });
  s.part.onMessage({ type: 'ocChangesReady' });
  assert.deepEqual(s.last(), { type: 'ocChanges', shown: false, totals: null, at: 0, stale: false, reading: false, note: '' });
  s.conv.emit({ type: 'turnEnd' });
  assert.equal(s.last().shown, true, 'the button shows once a turn ends');
  assert.equal(s.conv.reads, 0, 'nothing was read');
});

test('a conversation whose OpenCode cannot give its changes has no button; for one with no sessionChanges() the part is not made at all', (t) => {
  const s = setup(t, THREE, { shows: false });
  s.part.onMessage({ type: 'ocChangesReady' });
  assert.equal(s.last().shown, false);
  assert.equal(O.createOpenCodeChanges({ vscode: createFakeVscode(), conversation: { on: () => () => {} }, post: () => {} }), null);
});

test('a click reads the changes once and opens them in a multi-file diff, each file as it was and as it is', async (t) => {
  const s = setup(t, THREE);
  s.part.onMessage({ type: 'ocChangesReady' });
  assert.equal(s.part.onMessage({ type: 'ocReview' }), true);
  await settle();
  assert.equal(s.conv.reads, 1);
  const open = s.vscode.rec.commands.find((c) => c[0] === '_workbench.openMultiDiffEditor');
  assert.ok(open, 'the multi-file diff opened');
  const arg = open[1];
  assert.equal(arg.title, 'Changes: Write the exporter');
  assert.equal(arg.resources.length, 3);
  const [added, changed, deleted] = arg.resources;
  assert.equal(added.originalUri, undefined, 'an added file has no left side');
  assert.equal(deleted.modifiedUri, undefined, 'a deleted file has no right side');
  /* From the root '/w', not the conversation's folder '/w/app'; resolved as this platform resolves it, so on Windows
     with the current drive in front. */
  const fromRoot = s.vscode.Uri.file(path.resolve(THREE.root, 'app', 'c.txt')).path;
  assert.equal(changed.modifiedUri.path, fromRoot, 'files are named from the repository\'s root, by their own path');
  assert.equal(changed.modifiedUri.scheme, O.CHANGES_SCHEME);
  const provider = s.vscode.rec.providers.get(O.CHANGES_SCHEME);
  assert.equal(provider.provideTextDocumentContent(changed.originalUri), 'one\ntwo\n');
  assert.equal(provider.provideTextDocumentContent(changed.modifiedUri), 'one\nTWO\n');
  assert.equal(provider.provideTextDocumentContent(added.modifiedUri), 'alpha\nbeta\n');
  assert.equal(provider.provideTextDocumentContent(deleted.originalUri), 'gone\n');
  const told = s.last();
  assert.deepEqual([told.shown, told.totals, told.stale, told.reading, told.at], [true, { count: 3, added: 3, removed: 2 }, false, false, 1765000000000]);
  const busy = s.posted.filter((m) => m.type === 'ocChanges' && m.reading === true);
  assert.equal(busy.length, 1, 'the page was told a reading was running');
});

test('a click during a reading starts no other reading', async (t) => {
  let release;
  const s = setup(t, () => new Promise((r) => { release = () => r(THREE); }));
  s.part.onMessage({ type: 'ocReview' });
  s.part.onMessage({ type: 'ocReview' });
  assert.equal(await s.part.review(), 'busy');
  release();
  await settle();
  assert.equal(s.conv.reads, 1);
});

test('a turn that ends after a reading marks the figures as maybe out of date, and reads nothing; the next click counts again', async (t) => {
  let answer = THREE;
  const s = setup(t, () => answer);
  await s.part.review();
  s.conv.emit({ type: 'turnStart' });
  s.conv.emit({ type: 'turnEnd' });
  assert.equal(s.last().stale, true);
  assert.deepEqual(s.last().totals, { count: 3, added: 3, removed: 2 }, 'the figures stay');
  assert.equal(s.conv.reads, 1, 'the turn read nothing');
  answer = { ...THREE, files: THREE.files.slice(0, 1) };
  s.tick(60000);
  await s.part.review();
  assert.deepEqual([s.last().stale, s.last().totals, s.last().at], [false, { count: 1, added: 2, removed: 0 }, 1765000060000]);
  assert.equal(s.conv.reads, 2);
});

test('another page of the same conversation in the window starts from the figures last read', async (t) => {
  const s = setup(t, THREE);
  await s.part.review();
  const posted = [];
  const twin = O.createOpenCodeChanges({ vscode: s.vscode, conversation: s.conv, post: (m) => posted.push(m), hasTurns: () => true });
  t.after(() => twin.dispose());
  twin.onMessage({ type: 'ocChangesReady' });
  assert.deepEqual(posted.pop().totals, { count: 3, added: 3, removed: 2 });
});

test('no changes: a notice says so, and the button stays to count again', async (t) => {
  const s = setup(t, { files: [], root: '/w', repository: true, snapshots: true });
  assert.equal(await s.part.review(), 'empty');
  assert.deepEqual(s.vscode.rec.infos, ['No changes to show for this conversation.']);
  assert.deepEqual([s.last().shown, s.last().totals], [true, { count: 0, added: 0, removed: 0 }]);
  assert.equal(s.vscode.rec.commands.some((c) => c[0] === '_workbench.openMultiDiffEditor'), false);
});

test('without snapshots, the notice says why: a folder in no Git repository, or the snapshot setting false', async (t) => {
  const noGit = setup(t, { files: [], root: '/x/app', repository: false, snapshots: false });
  await noGit.part.review();
  assert.match(noGit.vscode.rec.infos[0], /took no snapshots of this conversation’s folder, so its changes can’t be shown\. OpenCode takes them only in a Git repository\.$/);
  assert.match(noGit.last().note, /only in a Git repository/);
  const off = setup(t, { files: [], root: '/w', repository: true, snapshots: false });
  await off.part.review();
  assert.match(off.vscode.rec.infos[0], /OpenCode takes none while its snapshot setting is false\.$/);
});

test('a reading that fails is shown as a warning with OpenCode\'s words', async (t) => {
  const s = setup(t, Object.assign(new Error('Turn range spans a location change'), { code: 'changesFailed' }));
  assert.equal(await s.part.review(), 'failed');
  assert.match(s.vscode.rec.warnings[0][0], /^The conversation’s changes could not be read: Turn range spans a location change$/);
  assert.equal(s.last().reading, false);
});

test('a file whose patch has no text is listed as not compared; the others open', async (t) => {
  const s = setup(t, { ...THREE, files: [THREE.files[1], { file: 'app/logo.png', status: 'modified', additions: 0, deletions: 0, patch: 'Binary files differ\n' }] });
  assert.equal(await s.part.review(), 'partial');
  assert.deepEqual(s.vscode.rec.infos, ['Couldn’t compare logo.png because OpenCode gave no text of it.']);
  assert.equal(s.vscode.rec.commands.find((c) => c[0] === '_workbench.openMultiDiffEditor')[1].resources.length, 1);
});

test('after the page has gone, events and messages do nothing', async (t) => {
  const s = setup(t, THREE);
  s.part.dispose();
  const n = s.posted.length;
  s.conv.emit({ type: 'turnEnd' });
  assert.equal(s.part.onMessage({ type: 'ocReview' }), false);
  await settle();
  assert.equal(s.posted.length, n);
  assert.equal(s.conv.subs.size, 0, 'it stopped listening');
  assert.equal(s.vscode.rec.providers.has(O.CHANGES_SCHEME), false, 'the documents went with the last page');
});

test('the extension makes the part for an OpenCode page and the panel hands it the page\'s messages', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /=== 'opencode' \? require\('\.\/src\/host\/opencode-changes'\)\.createOpenCodeChanges\(/);
  assert.match(index, /ocChanges: ocChanges \|\| undefined,/);
  assert.match(index, /if \(ocChanges\) panel\.onDidDispose\(\(\) => ocChanges\.dispose\(\)\);/);
  const panel = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(panel, /if \(this\.ocChanges\) this\.ocChanges\.onMessage\(msg\);/);
  const files = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'page-files.js'), 'utf8');
  const at = (name) => files.indexOf(`['media', '${name}']`);
  assert.ok(at('opencode-changes.js') > 0 && at('opencode-changes.js') < at('chat.js'), 'the page loads opencode-changes.js before chat.js');
  assert.ok(files.indexOf("'opencode-changes.css'") > files.indexOf("'claude-page-head.css'"), 'its style comes after the header\'s, which it adds to');
});
