// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * request_retitle in the shared plan_common.js and retitle.js around it, against a stand-in host on a thread of the same
 * Node process: a thread that claims a request by renaming it, as docs/protocol.md "Retitle requests" says a window
 * does, and answers it, or claims it and never answers. Each agent's scripts are a copy of its plugin (which node
 * build/copies.js makes from shared/plugin/) with every shared hook beside them, retitle.js among them.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const shared = path.join(root, 'shared', 'plugin');
  const hooksOf = {};
  for (const agent of ['claude', 'codex', 'opencode']) {
    const dir = tmp(`retitle-plugin-${agent}`);
    fs.cpSync(path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan'), dir, { recursive: true });
    const hooks = path.join(dir, 'hooks');
    for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    hooksOf[agent] = hooks;
  }
  const dir = tmp('retitle-plans');
  const SID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  /* The stand-in host: claims the first request that shows up and, unless answer is null, writes that answer for it;
     posts the request it read. */
  const HOST = `
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const C = require(path.join(workerData.hooks, 'plan_common.js'));
const P = require(path.join(workerData.hooks, 'pycompat.js'));
const { folder, answer } = workerData;
const pause = new Int32Array(new SharedArrayBuffer(4));
const end = Date.now() + 20000;
let seen = null;
while (Date.now() < end) {
  let names = [];
  try { if (fs.statSync(folder).isDirectory()) names = fs.readdirSync(folder); } catch (_) { /* not there yet */ }
  const req = names.filter((n) => n.endsWith('.json') && !n.endsWith('.result.json') && P.match(C.RETITLE_KEY, n.slice(0, -5)));
  if (req.length) {
    const key = req[0].slice(0, -5);
    const claimed = path.join(folder, key + '.claimed');
    fs.renameSync(path.join(folder, req[0]), claimed);
    seen = JSON.parse(fs.readFileSync(claimed, 'utf8'));
    if (answer !== null) {
      C.write_atomic(path.join(folder, key + '.result.json'), JSON.stringify({ ...answer, format: 1, key, at: 1 }));
      fs.unlinkSync(claimed);
    }
    break;
  }
  Atomics.wait(pause, 0, 0, 50);
}
parentPort.postMessage(seen);
`;
  const script = `
const { Worker } = require('worker_threads');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const hooksOf = JSON.parse(process.argv[1]);
const HOST = process.argv[2];
const C = require(path.join(hooksOf.claude, 'plan_common.js'));
const base = ${JSON.stringify(dir)};
const folder = path.join(base, C.RETITLE_DIR);
const WIDE = '\\u89e3\\u6790\\u5668\\u91cd\\u5199 \\u{1f4e9}';
/* The host on a thread, started before the call that blocks this one; resolves to the request it read. */
const host = async (answer) => {
  const w = new Worker(HOST, { eval: true, workerData: { hooks: hooksOf.claude, folder, answer } });
  let seen = null;
  w.on('message', (m) => { seen = m; });
  const done = new Promise((resolve) => w.on('exit', () => resolve(seen)));
  await new Promise((resolve) => w.once('online', resolve));
  return { done };
};
const leftover = () => {
  const left = fs.existsSync(folder) && fs.statSync(folder).isDirectory() ? fs.readdirSync(folder).sort() : [];
  for (const n of left) fs.unlinkSync(path.join(folder, n));
  return left;
};
async function ask(answer, title, kw = {}) {
  const pending = answer !== false ? (await host(answer)).done : null;
  const got = C.request_retitle(${JSON.stringify(SID)}, title, { directory: base, ...kw });
  const seen = pending ? await pending : null;
  return [got, seen ? [seen] : [], leftover()];
}
async function command(agent, env, title, answer) {
  const pending = answer !== false ? (await host(answer)).done : null;
  const e = { ...process.env };
  for (const k of ['CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID']) delete e[k];
  Object.assign(e, env);
  const r = cp.spawnSync(process.execPath, [path.join(hooksOf[agent], 'retitle.js'), base], { input: title, encoding: 'utf8', env: e, timeout: 60000 });
  const seen = pending ? await pending : null;
  return [r.status, r.stdout.trim(), seen ? seen.title : null, seen ? seen.via : null];
}
(async () => {
  const out = {};
  let [got, seen, left] = await ask({ outcome: 'done', reason: '', title: 'Parser rewrite' }, '  Parser   rewrite \\u{1f4e9} ');
  out.done = [got, seen[0].format, !!require(path.join(hooksOf.claude, 'pycompat.js')).match(C.RETITLE_KEY, seen[0].key), seen[0].agent,
    seen[0].sessionId, seen[0].title, seen[0].via, left, 'asked' in seen[0]];
  [got, seen, left] = await ask({ outcome: 'done', reason: '', title: 'Asked for' }, 'Asked for', { asked: true });
  out.asked = [got.outcome, seen[0].asked];
  [got, seen, left] = await ask(false, 'Nobody takes this', { wait: 0.4 });
  out.untaken = [got.outcome, left];
  [got, seen, left] = await ask(null, 'Taken, never answered', { wait: 0.4, claimed_wait: 0.4 });
  out.unclear = [got.outcome, left.map((n) => n.endsWith('.claimed'))];
  out.refused = [C.request_retitle('not an id', 'x', { directory: base }).outcome,
    C.request_retitle(${JSON.stringify(SID)}, '   ', { directory: base }).outcome,
    C.request_retitle(${JSON.stringify(SID)}, 'x'.repeat(C.TITLE_WIDTH + 1), { directory: base }),
    fs.existsSync(folder) && fs.statSync(folder).isDirectory() && fs.readdirSync(folder)];
  out.command = await command('claude', { CLAUDE_CODE_SESSION_ID: ${JSON.stringify(SID)} }, 'Release notes\\n',
    { outcome: 'done', reason: '', title: 'Release notes' });
  out.refusedBack = await command('claude', { CLAUDE_CODE_SESSION_ID: ${JSON.stringify(SID)} }, 'Release notes',
    { outcome: 'refused', reason: 'this conversation did not run that command', title: '' });
  out.noEnv = await command('claude', {}, 'Release notes', false);
  out.opencode = await command('opencode', {}, 'Release notes', false);
  out.wide = await command('claude', { CLAUDE_CODE_SESSION_ID: ${JSON.stringify(SID)} }, WIDE, { outcome: 'done', reason: '', title: WIDE });
  process.stdout.write(JSON.stringify(out));
})();
`;
  const r = cp.spawnSync(process.execPath, ['-e', script, JSON.stringify(hooksOf), HOST], { encoding: 'utf8', env: { ...process.env } });
  let got = null;
  try { got = JSON.parse(r.stdout); } catch (_) { got = { status: r.status, err: (r.stderr || '').slice(-600) }; }
  if (got.err !== undefined) bad(`the retitle script did not finish (status ${got.status}): ${got.err}`);
  eq(got.done, [{ outcome: 'done', reason: '', title: 'Parser rewrite' }, 1, true, 'Claude Code', SID, '  Parser   rewrite 📩 ', 'command', [], false],
    'request_retitle writes the agent, the conversation and the untouched title, returns the window\'s answer and leaves no file');
  eq(got.asked, ['done', true], 'a rename the user asked for carries "asked": true in the request');
  eq(got.untaken, ['untaken', []], 'a request no window takes is withdrawn when the wait ends');
  eq(got.unclear, ['unclear', [true]], 'a request that a window took and never answered comes back as unclear');
  eq(got.refused, ['refused', 'refused', { outcome: 'refused',
    reason: 'the title is 33 wide, over the limit of 32; shorten it. A CJK or full-width character or an emoji counts 2, any other character 1', title: '' }, []],
  'an id of the wrong shape, an empty title and one wider than 32 are refused without writing anything, and the wide one with its width');
  eq(got.command, [0, "Renamed: the conversation is now titled 'Release notes'.", 'Release notes', 'command'],
    'retitle.js reads the title from standard input and the conversation from the agent\'s variable, and says what came of it');
  eq(got.refusedBack && got.refusedBack.slice(0, 2), [1, 'Not renamed: this conversation did not run that command.'], 'a refusal is printed with its reason');
  eq(got.noEnv && got.noEnv.slice(0, 3), [1, 'Not renamed: Claude Code does not say which conversation runs this command (CLAUDE_CODE_SESSION_ID is not set).', null],
    'without the variable it asks nothing');
  eq(got.opencode && got.opencode.slice(0, 3), [1, 'Not renamed: OpenCode does not say which conversation runs a command; use the set_title tool instead.', null],
    'in OpenCode, which names no conversation in a command\'s environment, it asks nothing');
  const wide = '\u89e3\u6790\u5668\u91cd\u5199 \u{1f4e9}';
  eq(got.wide, [0, `Renamed: the conversation is now titled '${wide}'.`, wide, 'command'],
    'retitle.js prints a title outside ASCII in UTF-8, as it read it');
};
