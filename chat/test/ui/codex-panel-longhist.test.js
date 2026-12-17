// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long Codex conversation on its page, as Codex's own page shows one: opened again it draws its newest turns, and the
 * older ones come by themselves, five turns at a time, as the reader scrolls to within 64 px of the log's top (or while
 * the rows do not reach that far past the log's height); the top of the log shows nothing while they are read, and a
 * read that failed is tried again when the reader scrolls up at the top. The other agents' pages keep Claude Code's
 * words and distances (media/chat.js earlierView, earlierDue). The panel over the Codex engine, against the stand-in
 * app-server with test/fake-codex/longhist.js, gets the turns in front of the ones it had until the first.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CT = require('../../media/codex-timeline.js');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const users = (items) => items.filter((i) => i.kind === 'user').map((i) => i.text);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `Message ${a + i}`);

test('a Codex page asks for the older turns within 64 px of the top, or while the rows do not reach 64 px past the log, as Codex\'s own page does', () => {
  const at = (o) => CT.olderDue({ offered: true, top: 900, height: 5000, view: 800, ...o });
  assert.equal(CT.OLDER_EDGE, 64);
  assert.equal(at({ top: 64 }), true, 'the reader within 64 px of the top');
  assert.equal(at({ top: 65 }), false, 'not further down, where Claude Code\'s panel asks a screen ahead');
  assert.equal(P.earlierDue, undefined, 'the other pages read them only on Show older messages, as Claude Code\'s panel does');
  assert.equal(at({ height: 864 }), true, 'rows that reach no further than 64 px past the log\'s height');
  assert.equal(at({ height: 865 }), false);
  for (const k of ['busy', 'none', 'staged', 'held']) assert.equal(at({ top: 0, [k]: true }), false, k);
  assert.equal(at({ top: 0, offered: false }), false, 'nothing before the turns shown');
  assert.equal(at({ top: 0, error: 'Codex could not read it' }), false, 'a failure is not tried again by itself');
  assert.equal(at({ top: 0, error: 'Codex could not read it', wheel: true }), true, 'but once the reader scrolls up at the top');
});

test('the top of a Codex page\'s log shows nothing while the older turns are read, none came or the read failed', () => {
  for (const s of [{}, { busy: true }, { none: true }, { error: 'Codex could not read it' }]) {
    assert.deepEqual(CT.olderView(s), { line: '', quiet: true, button: '', reason: '' }, JSON.stringify(s));
  }
  assert.equal(P.earlierView({ busy: true }).button, 'Loading older messages…', 'the other pages keep Claude Code\'s words');
});

test('the page takes those rules for a Codex conversation only, and a scroll up with the wheel says so', () => {
  assert.match(PAGE, /const OLDER = AGENT === 'Codex' && window\.CodexTimeline && window\.CodexTimeline\.olderDue\s*\? \{ view: window\.CodexTimeline\.olderView, due: window\.CodexTimeline\.olderDue \} : \{ view: P\.earlierView, due: null \};/);
  assert.match(PAGE, /const v = OLDER\.view\(earlierAsk\);/);
  assert.match(PAGE, /const wheel = wheelUp;\s*wheelUp = false;\s*if \(!OLDER\.due \|\| !OLDER\.due\(\{[\s\S]*?view: log\.clientHeight, wheel \}\)\) return;/);
  assert.match(PAGE, /log\.addEventListener\('wheel', \(e\) => \{ if \(e\.deltaY < 0\) wheelUp = true; \}, \{ passive: true \}\);\n\s*log\.addEventListener\('scroll', askEarlier/,
    'the wheel turned up is noted before the listener that asks hears it');
});

test('the panel over a long Codex conversation draws its newest five turns and gets the older ones in front, five at a time, to the first', async (t) => {
  const { createEngine } = require(path.join(REPO, 'src', 'engines', 'codex', 'index.js'));
  const extra = path.join(REPO, 'test', 'fake-codex', 'longhist.js');
  const { LONG } = require(extra);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-longhist-'));
  const engine = createEngine({ home, env: process.env,
    channels: () => [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')], env: { FAKE_CODEX_EXTRA: extra } }] });
  t.after(() => engine.dispose());
  const conversation = await engine.session(LONG, { cwd: '/w' });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, history: [] });
  t.after(() => { chat.dispose(); conversation.dispose(); });
  chat.replay(historyFor(await conversation.history()).events);
  panel.fromPage({ type: 'ready' });
  const resets = () => panel.posted.filter((m) => m.type === 'reset');
  let reset = resets().pop();
  assert.deepEqual([users(reset.items), reset.head.earlier, panel.posted.find((m) => m.type === 'caps').earlier], [range(19, 23), true, true],
    'opened, it draws the newest five turns and is offered the ones before them');
  const pages = [];
  for (let i = 0; i < 6 && reset.head.earlier; i++) {
    const had = chat.state.items.length;
    const shown = users(reset.items).length;
    panel.posted.length = 0;
    panel.fromPage({ type: 'loadEarlier' });
    await chat.loadingEarlier;
    reset = resets().pop();
    assert.equal(reset.shift, reset.items.length - had, 'each page comes in above the rows the page had');
    const now = users(reset.items);
    pages.push(now.slice(0, now.length - shown));
  }
  assert.deepEqual(pages, [range(14, 18), range(9, 13), range(4, 8), range(1, 3)], 'the turns before come five at a time');
  assert.deepEqual(users(reset.items), range(1, 23), 'every turn once, in order');
  assert.equal(reset.head.earlier, false, 'at the first turn nothing more is offered');
});
