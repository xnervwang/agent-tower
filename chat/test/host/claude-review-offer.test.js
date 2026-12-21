// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of Review PR #N on a Claude Code page's empty page (chat/src/host/claude-review-offer.js and its
 * wiring in chat-panel.js): when it looks, what it runs, what it answers and how long an answer is kept.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../../src/host/claude-review-offer');

const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
const ROOT = path.resolve(os.tmpdir(), 'review-offer-ws');
const CWD = path.join(ROOT, 'app');

/* A runner that answers git with `branch` and gh with `gh`, and records what it was asked to run. */
function runner({ branch = 'feature/login\n', gh = '{"number":42,"state":"OPEN"}\n' } = {}) {
  const calls = [];
  const run = (cmd, args, cwd, opts) => {
    calls.push({ cmd, args, cwd, opts });
    if (cmd === 'git') return Promise.resolve(typeof branch === 'function' ? branch() : branch);
    return Promise.resolve(typeof gh === 'function' ? gh() : gh);
  };
  return { run, calls, gh: () => calls.filter((c) => c.cmd === 'gh') };
}
const asked = { cwd: CWD, trusted: true, folders: [ROOT] };

test("the number is that of an open pull request in gh's answer", () => {
  assert.equal(R.numberOf('{"number":42,"state":"OPEN"}'), 42);
  assert.equal(R.numberOf('{"number":42,"state":"MERGED"}'), null);
  assert.equal(R.numberOf('{"number":42,"state":"CLOSED"}'), null);
  assert.equal(R.numberOf('{"number":0,"state":"OPEN"}'), null);
  assert.equal(R.numberOf('{"number":"42","state":"OPEN"}'), null);
  assert.equal(R.numberOf('no pull requests found for branch "main"'), null);
  assert.equal(R.numberOf(null), null);
});

test("it asks git for the folder's branch, then gh for that branch's pull request, in the conversation's folder", async () => {
  const r = runner();
  const n = await R.create({ run: r.run }).ask(asked);
  assert.equal(n, 42);
  assert.deepEqual(r.calls.map((c) => [c.cmd, c.args, c.cwd]), [
    ['git', ['rev-parse', '--abbrev-ref', 'HEAD'], CWD],
    ['gh', ['pr', 'view', '--json', 'number,state'], CWD],
  ]);
  /* gh asks nothing on the terminal and looks for no release of its own. */
  assert.equal(r.calls[1].opts.env.GH_PROMPT_DISABLED, '1');
  assert.equal(r.calls[1].opts.env.GH_NO_UPDATE_NOTIFIER, '1');
  assert.ok(r.calls[0].opts.timeout > 0 && r.calls[1].opts.timeout > 0);
});

test('nothing is run for a workspace not trusted, a folder outside the workspace or a path that is not absolute', async () => {
  for (const ask of [{ ...asked, trusted: false }, { ...asked, trusted: undefined }, { ...asked, folders: [path.join(os.tmpdir(), 'elsewhere')] },
    { ...asked, folders: [] }, { ...asked, cwd: 'app' }, { ...asked, cwd: '' }, {}]) {
    const r = runner();
    assert.equal(await R.create({ run: r.run }).ask(ask), null);
    assert.equal(r.calls.length, 0, JSON.stringify(ask));
  }
  /* A workspace folder that is the conversation's folder itself counts. */
  const r = runner();
  assert.equal(await R.create({ run: r.run }).ask({ ...asked, folders: [CWD] }), 42);
});

test('a conversation in the real path of a workspace folder named through a symbolic link is in the workspace', async (t) => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'review-offer-linked-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(base, 'real', 'proj'), { recursive: true });
  fs.symlinkSync(path.join(base, 'real'), path.join(base, 'link'), 'dir');
  const real = path.join(base, 'real', 'proj'), link = path.join(base, 'link', 'proj');
  for (const [cwd, folders] of [[real, [link]], [link, [real]]]) {
    const r = runner();
    assert.equal(await R.create({ run: r.run }).ask({ cwd, trusted: true, folders }), 42, `${cwd} in ${folders[0]}`);
    assert.deepEqual(r.calls.map((c) => c.cwd), [cwd, cwd], 'git and gh run in the conversation\'s folder');
  }
});

test('no branch checked out, git failing, or gh failing or not there: null', async () => {
  for (const [branch, gh] of [['HEAD\n', '{}'], [null, '{}'], ['', '{}']]) {
    const r = runner({ branch, gh });
    assert.equal(await R.create({ run: r.run }).ask(asked), null);
    assert.equal(r.gh().length, 0, 'gh is not asked without a branch');
  }
  const r = runner({ gh: null });
  assert.equal(await R.create({ run: r.run }).ask(asked), null);
});

test('an answer is kept for ten minutes for that folder and branch; another branch is looked up afresh', async () => {
  let t = 1000;
  let branch = 'feature/login\n';
  const r = runner({ branch: () => branch });
  const offers = R.create({ run: r.run, now: () => t });
  assert.equal(await offers.ask(asked), 42);
  t += R.ANSWER_MS - 1;
  assert.equal(await offers.ask(asked), 42);
  assert.equal(r.gh().length, 1, 'kept');
  branch = 'main\n';
  await offers.ask(asked);
  assert.equal(r.gh().length, 2, 'a branch checked out since is looked up');
  branch = 'feature/login\n';
  t += 1;
  await offers.ask(asked);
  assert.equal(r.gh().length, 3, 'looked up again after ten minutes');
  assert.equal(R.ANSWER_MS, 10 * 60 * 1000);
});

test("a null answer is kept too, and asks made while gh answers share gh's one answer", async () => {
  let release;
  const r = runner({ gh: () => new Promise((resolve) => { release = resolve; }) });
  const offers = R.create({ run: r.run, now: () => 5 });
  const a = offers.ask(asked);
  const b = offers.ask(asked);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(r.gh().length, 1);
  release('{"number":7,"state":"OPEN"}');
  assert.deepEqual(await Promise.all([a, b]), [7, 7]);
  const none = runner({ gh: '' });
  const quiet = R.create({ run: none.run, now: () => 5 });
  assert.equal(await quiet.ask(asked), null);
  assert.equal(await quiet.ask(asked), null);
  assert.equal(none.gh().length, 1);
});

test('a program that is not there answers null', async () => {
  assert.equal(await R.runIn(path.join(os.tmpdir(), 'no-such-program-for-review-offer'), [], os.tmpdir(), { timeout: 2000 }), null);
});

test("chat-panel.js answers a Claude Code page's ask with the workspace's trust and folders, and null when it fails", () => {
  assert.match(PANEL, /const reviewOffers = require\('\.\.\/host\/claude-review-offer'\)\.create\(\);/);
  const at = PANEL.indexOf("      case 'claudeReviewOffer': {");
  assert.ok(at > 0);
  const body = PANEL.slice(at, PANEL.indexOf('        break;\n      }', at));
  assert.match(body, /if \(!\(this\.conversation && this\.conversation\.engine === 'claude'\)\) break;/);
  assert.match(body, /\.filter\(\(f\) => f && f\.uri && f\.uri\.scheme === 'file'\)\.map\(\(f\) => f\.uri\.fsPath\)/);
  assert.match(body, /reviewOffers\.ask\(\{ cwd: this\.conversation\.cwd, trusted: ws\.isTrusted !== false, folders \}\)/);
  assert.match(body, /\.then\(\(number\) => this\.post\(\{ type: 'claudeReviewOffer', number \}\), \(\) => this\.post\(\{ type: 'claudeReviewOffer', number: null \}\)\);/);
});
