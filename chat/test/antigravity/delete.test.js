// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Deleting an Antigravity conversation (src/antigravity/index.js deleteSession, deleteRefusal): from agy 1.5.19 on,
 * `agy conversations clean <id> --yes` after the channel's own arguments, the saved conversation's files gone from agy's
 * data folder afterwards; an agy before 1.5.19, or one whose version cannot be read, deletes nothing and says why,
 * asking for 1.5.19 or later. Only a conversation agy saved in its own data folder is asked about, and one agy left
 * because another process has it open is said so. The stand-in agy (test/fake-agy.js) runs as a program of its own:
 * `node test/fake-agy.js`, its conversations in a state file and one file each in the data folder. Ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { setup } = require('./helpers');

const FAKE = path.join(__dirname, '..', '..', '..', 'test', 'fake-agy.js');
const ID = '00000000-0000-4000-8000-000000000051';
const OTHER = '00000000-0000-4000-8000-000000000052';
const version = (text) => { const [major, minor, patch] = text.split('.').map(Number); return { major, minor, patch, text }; };

/* An engine whose channel runs the stand-in through node as agy `v` (null: one whose version could not be read), with
   two saved conversations in its data folder under the engine's home; `args` go before the stand-in's own, and `opts`
   to the engine. */
function saved(t, v, env = {}, args = [], opts = {}) {
  let ag, root;
  const made = setup(t, {
    channels: [{ name: 'Fake', program: process.execPath, args: [FAKE, ...args], env: { ...env } }],
    findAgy: () => ({ path: process.execPath, version: v ? version(v) : null }),
    ...opts,
  });
  ({ ag, root } = made);
  const data = path.join(root, '.gemini', 'antigravity-cli');
  const state = path.join(root, 'agy-state.json');
  made.channels[0].env = { ...made.channels[0].env, FAKE_AGY_STATE: state, FAKE_AGY_DATA: data };
  fs.mkdirSync(path.join(data, 'conversations'), { recursive: true });
  fs.writeFileSync(state, JSON.stringify({ [ID]: { id: ID, cwd: '/work/project', title: 'First', turns: [] }, [OTHER]: { id: OTHER, cwd: '/work/project', title: 'Second', turns: [] } }));
  for (const f of [`${ID}.db`, `${ID}.db-wal`, `${OTHER}.db`]) fs.writeFileSync(path.join(data, 'conversations', f), 'made up\n');
  const files = () => fs.readdirSync(path.join(data, 'conversations')).sort();
  const kept = () => Object.keys(JSON.parse(fs.readFileSync(state, 'utf8'))).sort();
  return { ag, files, kept, lines: made.lines };
}

test('agy 1.5.19 and later delete it with `conversations clean <id> --yes`: its files and its record are gone, the other stays', async (t) => {
  for (const v of ['1.5.19', '1.6.6']) {
    const { ag, files, kept, lines } = saved(t, v, { });
    assert.equal(ag.deleteRefusal(), '', `agy ${v} can delete`);
    assert.deepEqual(await ag.deleteSession(ID), {});
    assert.deepEqual(files(), [`${OTHER}.db`], `agy ${v}: the conversation's files are gone, the other conversation's stay`);
    assert.deepEqual(kept(), [OTHER]);
    assert.ok(lines.some((l) => l.startsWith(`agy conversations clean ${ID}: exited with code 0`)), 'the log says what agy did');
  }
});

test('an agy before 1.5.19 deletes nothing and says to update it; so does one whose version cannot be read', async (t) => {
  for (const [v, words] of [['1.5.18', 'Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later'],
    [null, 'Antigravity CLI deletes conversations only from 1.5.19 on, and the version of the one here could not be read']]) {
    const { ag, files, kept } = saved(t, v);
    assert.equal(ag.deleteRefusal(), words);
    await assert.rejects(ag.deleteSession(ID), (e) => e.code === 'unsupported' && e.message === `${words}.`);
    assert.deepEqual(files(), [`${ID}.db`, `${ID}.db-wal`, `${OTHER}.db`], `agy ${v}: nothing is deleted`);
    assert.deepEqual(kept(), [ID, OTHER].sort());
  }
});

test("a conversation agy did not save in its own data folder is not asked about, as the Antigravity app's that an agy before 1.5.20 lists", async (t) => {
  const { ag, files } = saved(t, '1.5.19');
  const app = '00000000-0000-4000-8000-000000000053';
  await assert.rejects(ag.deleteSession(app), (e) => e.code === 'noConversation' && /^Not found among the conversations Antigravity CLI saved in /.test(e.message));
  assert.deepEqual(files(), [`${ID}.db`, `${ID}.db-wal`, `${OTHER}.db`]);
});

test('one agy leaves because another Antigravity process has it open is refused as open elsewhere, and its files stay', async (t) => {
  const { ag, files } = saved(t, '1.6.6', { FAKE_AGY_ACTIVE: ID });
  await assert.rejects(ag.deleteSession(ID), (e) => e.code === 'elsewhere' && /^Antigravity CLI left it in place, as it leaves a conversation another Antigravity CLI or app process has open: /.test(e.message));
  assert.deepEqual(files(), [`${ID}.db`, `${ID}.db-wal`, `${OTHER}.db`]);
});

test("the registry names agy 1.5.19 as the first that deletes, and refuses a version from which a program that never deletes would", () => {
  const registry = require('../../../src/engines/registry');
  const agy = registry.byId('antigravity');
  assert.deepEqual([agy.deletes, agy.deletesFrom, registry.byId('claude').deletesFrom, registry.byId('codex').deletesFrom, registry.byId('opencode').deletesFrom],
    [true, '1.5.19', '', '', '']);
  const given = registry.ENGINES.map((d) => ({ ...d, sourceIds: [...d.sourceIds], install: { ...d.install } }));
  const withAgy = (over) => given.map((d) => (d.id === 'antigravity' ? { ...d, ...over } : d));
  assert.throws(() => registry.check(withAgy({ deletes: false })), /engine antigravity names the version its program deletes conversations from, but its program does not delete any/);
  assert.throws(() => registry.check(withAgy({ deletesFrom: '1.5' })), /the deletesFrom of engine antigravity is not '' or a version x\.y\.z/);
  assert.equal(registry.check(withAgy({ deletesFrom: '' })).find((d) => d.id === 'antigravity').deletesFrom, '');
});

/* agy 1.6.7 and later leave a conversation the summary database still marks active (Antigravity's CLI changelog,
   1.6.7); the stand-in's agy acp keeps the mark FAKE_AGY_RELEASE_MS after session/close. A conversation opened and
   closed here (its tab closed) is what the session list's Delete and a temporary conversation's removal delete. */
async function openedAndClosed(ag) {
  const conv = await ag.openSession(ID, { cwd: '/work/project' });
  conv.dispose();
}
const NEW = ['--fake-version=1.6.7'];

test('agy 1.6.7: a conversation just closed here, still marked active, is deleted once agy shows it idle', async (t) => {
  const { ag, files, kept, lines } = saved(t, '1.6.7', { FAKE_AGY_RELEASE_MS: '1500' }, NEW);
  await openedAndClosed(ag);
  const at = Date.now();
  assert.deepEqual(await ag.deleteSession(ID), {});
  assert.deepEqual([files(), kept()], [[`${OTHER}.db`], [OTHER]], 'its files and its record are gone, the other conversation\'s stay');
  assert.ok(Date.now() - at >= 1000, 'it waited for agy to let go of it');
  assert.ok(lines.some((l) => l.startsWith(`agy conversations list: ${ID} is active`)), lines.join('\n'));
});

test('agy 1.6.7: the same when its clean exits with an error for the one it skipped', async (t) => {
  const { ag, files } = saved(t, '1.6.7', { FAKE_AGY_RELEASE_MS: '800', FAKE_AGY_SKIP_EXIT: '1' }, NEW);
  await openedAndClosed(ag);
  assert.deepEqual(await ag.deleteSession(ID), {});
  assert.deepEqual(files(), [`${OTHER}.db`]);
});

test('agy 1.6.7: one agy still marks active when the wait is over is refused as open elsewhere, saying so, and its files stay', async (t) => {
  const { ag, files } = saved(t, '1.6.7', { FAKE_AGY_RELEASE_MS: '-1' }, NEW, { releaseMs: 600, releasePollMs: 100 });
  await openedAndClosed(ag);
  await assert.rejects(ag.deleteSession(ID), (e) => e.code === 'elsewhere'
    && /^Antigravity CLI left it in place: 0\.6 seconds after it was closed here, it still counted it as active, as it does while an Antigravity CLI or app process has it open: /.test(e.message));
  assert.deepEqual(files(), [`${ID}.db`, `${ID}.db-wal`, `${OTHER}.db`]);
});

test('agy 1.6.7: one another Antigravity process has open, never open here, is refused at once with no wait', async (t) => {
  const { ag, files, lines } = saved(t, '1.6.7', { FAKE_AGY_ACTIVE: ID }, NEW);
  const at = Date.now();
  await assert.rejects(ag.deleteSession(ID), (e) => e.code === 'elsewhere' && /^Antigravity CLI left it in place, as it leaves a conversation another Antigravity CLI or app process has open: /.test(e.message));
  assert.ok(Date.now() - at < 5000, 'no wait');
  assert.deepEqual(files(), [`${ID}.db`, `${ID}.db-wal`, `${OTHER}.db`]);
  assert.equal(lines.filter((l) => l.startsWith('agy conversations list')).length, 0, lines.join('\n'));
});

test('agy 1.6.7: a conversation agy does not mark active is deleted at once, with no look at the list', async (t) => {
  const { ag, files, lines } = saved(t, '1.6.7', {}, NEW);
  assert.deepEqual(await ag.deleteSession(ID), {});
  assert.deepEqual(files(), [`${OTHER}.db`]);
  assert.equal(lines.filter((l) => l.startsWith('agy conversations list')).length, 0, lines.join('\n'));
});

test('agy 1.6.6 does not skip a marked conversation, and a delete there neither waits nor looks at the list', async (t) => {
  const { ag, files, lines } = saved(t, '1.6.6', { FAKE_AGY_RELEASE_MS: '-1' }, ['--fake-version=1.6.6']);
  await openedAndClosed(ag);
  assert.deepEqual(await ag.deleteSession(ID), {});
  assert.deepEqual(files(), [`${OTHER}.db`]);
  assert.equal(lines.filter((l) => l.startsWith('agy conversations list')).length, 0, lines.join('\n'));
});

test('the list\'s STATUS of a conversation is read from its row, whatever its title says', () => {
  const { statusIn } = require('../../src/antigravity');
  const table = ['Saved conversations: 2 (total 35.8 MB)', '', 'ID                                    SIZE     MODIFIED          STATUS  TITLE',
    `${ID}  21.6 MB  2026-11-20 14:32  idle    active work`, `${OTHER}  14.2 MB  2026-11-27 09:15  active  idle talk`].join('\n');
  assert.deepEqual([statusIn(table, ID), statusIn(table, OTHER), statusIn(table, '00000000-0000-4000-8000-000000000053'), statusIn(`\x1b[1m${OTHER}\x1b[0m  1 MB  2026-11-27 09:15  active  x`, OTHER)],
    ['idle', 'active', '', 'active']);
});

test('a command that fails is said with what agy printed, and nothing is taken as deleted', async (t) => {
  /* The version read says 1.6.6, while the program the channel runs has no `conversations` command. */
  const { ag, files } = saved(t, '1.6.6', {}, ['--fake-version=1.5.18']);
  await assert.rejects(ag.deleteSession(ID), (e) => e.code === 'deleteFailed'
    && e.message === 'Antigravity CLI could not delete it: it exited with code 1: Error: unknown command "conversations" for "agy"');
  assert.deepEqual(files(), [`${ID}.db`, `${ID}.db-wal`, `${OTHER}.db`]);
});
