// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity's part of the session list's Account & usage section (src/antigravity/usage.js, the engine's
 * accountInfo()): what `agy usage --json` prints, from agy 1.5.22 on, read into a bar for each limit with its name,
 * the share left and when it resets; nothing for an older agy, a failed or timed-out command, an answer that is not
 * SUCCESS or one with no limits. ANSWER has the shape agy 1.6.7 prints on Windows (one line) and macOS (laid out),
 * its reset time made up. The stand-in agy (test/fake-agy.js) runs as a program of its own for the engine's reads, its
 * version from --fake-version and its groups from FAKE_AGY_USAGE.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { CWD, setup, until, sleep } = require('./helpers');

const FAKE = path.join(__dirname, '..', '..', '..', 'test', 'fake-agy.js');
const U = () => require('../../src/antigravity/usage');
const version = (text) => { const [major, minor, patch] = text.split('.').map(Number); return { major, minor, patch, text }; };

const RESET = '2031-03-04T05:06:07Z';
const ANSWER = {
  conversation_id: '', status: 'SUCCESS', response: `Gemini Models\tWeekly Limit Remaining\t100%\t${RESET}\n`, duration_seconds: 0, num_turns: 0,
  usage: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cache_read_tokens: 0, total_tokens: 0 },
  command: { name: 'usage', data: { description: 'Within each group, models share a weekly limit. Quota is consumed proportionally to the cost of the tokens.',
    groups: [{ name: 'Gemini Models', description: 'Models within this group: Gemini Helium, Gemini Hydrogen',
      buckets: [{ id: 'gemini-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 1, reset_time: RESET }] }] } },
};
const answer = (groups, more = {}) => JSON.stringify({ ...ANSWER, ...more, command: { name: 'usage', data: { ...ANSWER.command.data, groups } } });
const bucket = (name, left, reset, window = 'weekly') => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, window, remaining_fraction: left, reset_time: reset });

/* An engine whose first channel runs the stand-in as agy `v` (null: unread), FAKE_AGY_USAGE_RUNS noting each run of
   `usage`. */
function engine(t, v, env = {}, opts = {}) {
  const runs = path.join(fs.mkdtempSync(path.join(require('os').tmpdir(), 'agent-tower-agy-usage-')), 'runs.jsonl');
  t.after(() => fs.rmSync(path.dirname(runs), { recursive: true, force: true }));
  const made = setup(t, {
    channels: [{ name: 'Fake', program: process.execPath, args: [FAKE, ...(v ? [`--fake-version=${v}`] : [])], env: { FAKE_AGY_USAGE_RUNS: runs, ...env } }],
    findAgy: () => ({ path: process.execPath, version: v ? version(v) : null }),
    ...opts,
  });
  const ran = () => { try { return fs.readFileSync(runs, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  let told = 0;
  made.ag.onDidChangeAccountInfo(() => { told += 1; });
  return { ...made, ran, told: () => told };
}

test('the answer agy 1.6.7 prints, on one line or laid out, gives a bar for its limit: the name, the share left and when it resets', () => {
  const want = { rows: [], links: [], bars: [{ label: 'Weekly Limit Remaining', percent: 100, resetsAt: Date.parse(RESET), level: 'normal',
    tooltip: 'Gemini Models\nModels within this group: Gemini Helium, Gemini Hydrogen\nWindow: weekly' }] };
  for (const text of [JSON.stringify(ANSWER), JSON.stringify(ANSWER, null, 2)]) assert.deepEqual(U().partOf(U().usageOf(text)), want);
  assert.deepEqual(U().partOf(U().usageOf(`agy 1.6.8 is available; run agy update\n${JSON.stringify(ANSWER)}\n`)), want, 'a line before the answer is passed over');
});

test('each group and each limit has a bar, named after its group when there are several, filled to the share left and graded by it', () => {
  const part = U().partOf(U().usageOf(answer([
    { name: 'Gemini Models', description: 'Models within this group: Gemini Pro, Gemini Flash',
      buckets: [bucket('Weekly Limit Remaining', 0.62, '2031-03-04T05:06:07Z'), bucket('Five-Hour Limit Remaining', 0.15, '2031-02-26T09:00:00Z', 'five_hour')] },
    { name: 'Claude and GPT Models', buckets: [bucket('Weekly Limit Remaining', 0, '2031-03-05T00:00:00Z'), bucket('Monthly Credits Remaining', 0.5, '2031-04-01T00:00:00Z', 'fortnightly')] },
  ])));
  assert.deepEqual(part.bars.map((b) => [b.label, b.percent, b.level, b.resetsAt]), [
    ['Gemini Models · Weekly Limit Remaining', 62, 'normal', Date.parse('2031-03-04T05:06:07Z')],
    ['Gemini Models · Five-Hour Limit Remaining', 15, 'high', Date.parse('2031-02-26T09:00:00Z')],
    ['Claude and GPT Models · Weekly Limit Remaining', 0, 'full', Date.parse('2031-03-05T00:00:00Z')],
    ['Claude and GPT Models · Monthly Credits Remaining', 50, 'normal', Date.parse('2031-04-01T00:00:00Z')],
  ]);
  assert.equal(part.bars[3].tooltip, 'Claude and GPT Models\nWindow: fortnightly', 'a window agy names otherwise is shown as it is');
  assert.deepEqual([part.rows, part.links], [[], []]);
  const edges = U().partOf(U().usageOf(answer([{ name: 'G', buckets: [bucket('Over', 1.4, RESET), bucket('Under', -0.2, RESET), bucket('Low', 0.2, RESET), bucket('Nearly none', 0.004, RESET)] }])));
  assert.deepEqual(edges.bars.map((b) => [b.label, b.percent, b.level]), [['Over', 100, 'normal'], ['Under', 0, 'full'], ['Low', 20, 'high'], ['Nearly none', 0, 'high']],
    'a share past either end is drawn at that end; 20% left or less is high, none left full');
});

test('a limit without its name, its share left or a reset time is left out, and a group without limits adds nothing', () => {
  const part = U().partOf(U().usageOf(answer([
    { name: 'Gemini Models', buckets: [{ id: 'a', window: 'weekly', remaining_fraction: 0.5, reset_time: RESET }, { id: 'b', name: 'No share', reset_time: RESET },
      { id: 'c', name: 'Share as text', remaining_fraction: '0.5', reset_time: RESET }, { id: 'd', name: 'No reset', remaining_fraction: 0.5 },
      { id: 'e', name: 'Bad reset', remaining_fraction: 0.5, reset_time: 'soon' }, bucket('Kept', 0.25, RESET)] },
    { name: 'Empty' }, { name: 'Not a list', buckets: {} }, null,
  ])));
  assert.deepEqual(part.bars.map((b) => [b.label, b.percent]), [['Kept', 25]], 'only the whole limit; a group with no limit does not count as one of several');
});

test('an answer whose status is not SUCCESS, with no groups or no whole limit, or that is not one, gives no part', () => {
  for (const [text, what] of [[answer(ANSWER.command.data.groups, { status: 'ERROR' }), 'status ERROR'], [answer(ANSWER.command.data.groups, { status: undefined }), 'no status'],
    [answer([]), 'no groups'], [answer([{ name: 'G', buckets: [] }]), 'a group with no limit'], [JSON.stringify({ ...ANSWER, command: { name: 'usage' } }), 'no data'],
    ['', 'nothing'], ['Error: not signed in', 'words'], ['[1, 2]', 'a list'], ['{"status":"SUCCESS"', 'cut off']]) {
    const buckets = U().usageOf(text);
    assert.equal(U().partOf(buckets), null, what);
  }
});

test("the session list wraps a bar's long name within its block, as Antigravity's limits named after their group need", () => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'page', 'session-list-page.css'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1); };
  const name = rule('.sl-bar .sl-kv-k');
  assert.deepEqual([/white-space: normal;/.test(name), /overflow-wrap: anywhere;/.test(name), /min-width: 0;/.test(name)], [true, true, true], name || 'no rule for .sl-bar .sl-kv-k');
  assert.match(rule('.sl-kv'), /flex-wrap: wrap;/, 'the share goes under a name that fills the line');
});

test('the engine reads agy usage --json on the channel, answers at once from the last reading, and says when that changes', async (t) => {
  let at = Date.parse('2030-06-01T00:00:00Z');
  const e = engine(t, '1.6.7', { FAKE_AGY_USAGE: JSON.stringify(ANSWER.command.data.groups) }, { now: () => at });
  assert.equal(e.ag.accountInfo(''), null, 'nothing before the first reading');
  await until(() => e.told() === 1, 'the first reading');
  const part = e.ag.accountInfo('');
  assert.deepEqual(part && part.bars.map((b) => [b.label, b.percent, b.resetsAt]), [['Weekly Limit Remaining', 100, Date.parse(RESET)]]);
  const runs = e.ran();
  assert.deepEqual(runs.map((r) => r.args), [['--json']], 'once, as `usage --json` after the channel\'s arguments');
  at += 59e3;
  assert.equal(e.ag.accountInfo(''), part, 'within a minute the same reading, with nothing run');
  await sleep(300);
  assert.equal(e.ran().length, 1);
  at += 1e3;
  e.ag.accountInfo('');
  await until(() => e.ran().length === 2, 'a minute on, a second reading');
  await sleep(200);
  assert.equal(e.told(), 1, 'the same figures: nothing to tell');
});

test('a change of the channels has the usage read again at once, of the agy they name now', async (t) => {
  const at = Date.parse('2030-06-01T00:00:00Z');
  const ofArgs = (args) => ((args || []).find((a) => a.startsWith('--fake-version=')) || '').split('=')[1];
  const e = engine(t, '1.6.7', { FAKE_AGY_USAGE: JSON.stringify(ANSWER.command.data.groups) },
    { now: () => at, findAgy: (o) => ({ path: process.execPath, version: version(ofArgs(o.args)) }) });
  e.ag.accountInfo('');
  await until(() => e.told() === 1 && e.ag.accountInfo(''), 'the first reading');
  e.channels[0] = { ...e.channels[0], args: [FAKE, '--fake-version=1.5.21'] };
  e.ag.accountChannelsChanged();
  assert.equal(e.told(), 2, 'the listeners are told at once');
  assert.equal(e.ag.accountInfo('').bars.length, 1, 'the last reading is shown until the next one, with no time gone by');
  await until(() => e.told() === 3, 'the reading of the agy the channels name now');
  assert.deepEqual([e.ag.accountInfo(''), e.ran().length], [null, 1], 'that agy is before 1.5.22: not asked, and no part');
});

test('agy before 1.5.22, or one whose version cannot be read, is not asked, and there is no part', async (t) => {
  for (const v of ['1.5.21', null]) {
    const e = engine(t, v);
    assert.equal(e.ag.accountInfo(''), null);
    await sleep(500);
    assert.deepEqual([e.ag.accountInfo(''), e.ran(), e.told()], [null, [], 0], `agy ${v}`);
  }
  const old = cp.spawnSync(process.execPath, [FAKE, '--fake-version=1.5.21', 'usage', '--json'], { encoding: 'utf8' });
  assert.deepEqual([old.status, old.stdout, old.stderr.trim()], [1, '', 'Error: unknown command "usage" for "agy"'], 'the stand-in before 1.5.22 has no such command, as agy then');
});

test('a command that fails, an answer that is not SUCCESS and one with no groups show nothing, say so once in the log, and throw nothing', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'agent-tower-agy-usage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  /* The not-SUCCESS answer's limits, whose reset time moves between the two readings, as agy's does by seconds. */
  const groups = path.join(dir, 'groups.json');
  const resetting = (reset) => fs.writeFileSync(groups, JSON.stringify([{ name: 'Gemini Models', buckets: [bucket('Weekly Limit Remaining', 1, reset)] }]));
  resetting(RESET);
  for (const [env, what] of [[{ FAKE_AGY_USAGE: 'fail' }, 'fails'], [{ FAKE_AGY_USAGE_STATUS: 'ERROR', FAKE_AGY_USAGE: `@${groups}` }, 'is not SUCCESS'], [{ FAKE_AGY_USAGE: '[]' }, 'has no groups']]) {
    let at = Date.parse('2030-06-01T00:00:00Z');
    const e = engine(t, '1.6.7', env, { now: () => at });
    assert.equal(e.ag.accountInfo(''), null);
    await until(() => e.ran().length === 1, `the reading of an answer that ${what}`);
    await sleep(300);
    resetting('2031-03-04T05:06:09Z');
    at += 61e3;
    assert.equal(e.ag.accountInfo(''), null, `an answer that ${what}: no part`);
    await until(() => e.ran().length === 2, 'a second reading');
    await sleep(300);
    assert.deepEqual([e.ag.accountInfo(''), e.told()], [null, 0], `an answer that ${what}: still none, and nothing told`);
    assert.equal(e.lines.filter((l) => l.startsWith('agy usage')).length, 1, `an answer that ${what} is logged once: ${e.lines.join(' | ')}`);
  }
});

test('a reading that fails after one that did takes the part away', async (t) => {
  let at = Date.parse('2030-06-01T00:00:00Z');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'agent-tower-agy-usage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const groups = path.join(dir, 'groups.json');
  fs.writeFileSync(groups, JSON.stringify(ANSWER.command.data.groups));
  const e = engine(t, '1.6.7', { FAKE_AGY_USAGE: `@${groups}` }, { now: () => at });
  e.ag.accountInfo('');
  await until(() => e.told() === 1 && e.ag.accountInfo(''), 'the first reading');
  fs.writeFileSync(groups, 'not a list');
  at += 61e3;
  e.ag.accountInfo('');
  await until(() => e.told() === 2, 'the second reading');
  assert.equal(e.ag.accountInfo(''), null);
});

test('a command that does not finish in time is stopped, and there is no part', async (t) => {
  const e = engine(t, '1.6.7', { FAKE_AGY_USAGE: 'hang' }, { usageMs: 400 });
  e.ag.accountInfo('');
  await until(() => e.ran().length === 1, 'the run');
  const { pid } = e.ran()[0];
  await until(() => { try { process.kill(pid, 0); return false; } catch (_) { return true; } }, 'the run to be stopped');
  await sleep(100);
  assert.deepEqual([e.ag.accountInfo(''), e.told()], [null, 0]);
  assert.equal(e.lines.some((l) => /agy usage .*did not finish within 0\.4 seconds/.test(l)), true, e.lines.join(' | '));
});

test('a turn that ends has the usage read again, no sooner than the wait after the last reading, and the part follows it', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'agent-tower-agy-usage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const groups = path.join(dir, 'groups.json');
  fs.writeFileSync(groups, JSON.stringify([{ name: 'Gemini Models', buckets: [bucket('Weekly Limit Remaining', 1, RESET)] }]));
  const e = engine(t, '1.6.7', { FAKE_AGY_USAGE: `@${groups}` }, { usageDirtyMs: 600 });
  const conv = await e.ag.createSession(CWD);
  await sleep(300);
  assert.equal(e.ran().length, 0, 'no reading before anything asks for the part');
  await conv.send('text before the list asks');
  await sleep(800);
  assert.equal(e.ran().length, 0, 'nor after a turn, while nothing has asked');
  e.ag.accountInfo(conv.id);
  await until(() => e.told() === 1, 'the first reading');
  assert.equal(e.ag.accountInfo(conv.id).bars[0].percent, 100);
  fs.writeFileSync(groups, JSON.stringify([{ name: 'Gemini Models', buckets: [bucket('Weekly Limit Remaining', 0.73, RESET)] }]));
  const ended = Date.now();
  await conv.send('text that uses quota');
  await until(() => e.told() === 2, 'the reading after the turn');
  assert.equal(Date.now() - ended >= 400, true, 'not before the wait after the last reading is over');
  assert.deepEqual([e.ag.accountInfo(conv.id).bars[0].percent, e.ran().length], [73, 2], 'the part has the figures read after the turn');
});
