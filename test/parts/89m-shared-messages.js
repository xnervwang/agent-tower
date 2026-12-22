// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plugins' side of messages between conversations (shared/plugin/hooks/messaging.js, message.js,
 * tell-message-from.js; shared/plugin/claude/steward-send-guard.js and steward-peek.js), run from a copy of each agent's
 * plugin (which node build/copies.js makes from shared/plugin/) with every shared hook beside them.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;

module.exports = async ({ eq, tmp, root, wait }) => {
  const line = require(path.join(root, 'src', 'message-line.js'));
  const messages = require(path.join(root, 'src', 'messages.js'));
  const shared = path.join(root, 'shared', 'plugin');
  const hooksOf = {};
  for (const agent of ['claude', 'codex', 'opencode']) {
    const dir = tmp(`messages-plugin-${agent}`);
    fs.cpSync(path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan'), dir, { recursive: true });
    const hooks = path.join(dir, 'hooks');
    for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    hooksOf[agent] = hooks;
  }
  const env = (more = {}) => ({ ...process.env, ...more });
  /* What a script run with node -e has first: m(name) requires that module of the agent's copy, argv is what follows the
     script, and out(v) prints v as JSON. */
  const prelude = (agent) => `const path = require('path');
const HOOKS = ${JSON.stringify(hooksOf[agent])};
const m = (name) => require(path.join(HOOKS, name + '.js'));
const argv = process.argv.slice(1);
const out = (v) => process.stdout.write(JSON.stringify(v));
`;
  const probe = (agent, code, args = [], more = {}) => {
    const r = cp.spawnSync(process.execPath, ['-e', prelude(agent) + code, ...args], { encoding: 'utf8', env: env(more), timeout: 120000 });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-600) }; }
  };

  /* ── One set of examples for both readings of the first line ── */
  {
    const titles = ['Release notes', 'Fix "the" parser\nnow\u{1F451} \u{1F4E9}️', ' ⏳ Temp\ttitle  ', '', '\u{1F451}', '中'.repeat(250),
      `${'x'.repeat(199)} y`, 'Tabs and\u0085breaks\r\nhere', 'Emoji \u{1F600} kept', 'a\u0000b\u007Fc', 'Unread ✉︎', 'Rung \u{1F514}\uFE0F now'];
    const ids = [['codex', 'abc-1'], ['claude-code', S(1)], ['opencode-plus', 'ses_X1'], ['has space', 'x'], ['codex', ' x'], ['codex', 'a\nb'],
      ['codex', 'y'.repeat(201)], ['codex', '\u{1F600}'.repeat(200)], ['', 'x']];
    const lines = ['Message from "A" (codex:x), not from the user:', 'Message from "A" (codex:x), not from the user', 'Message from "A" (codex:x), not from the user: more',
      'Message from me: hello', ' Message from "A" (codex:x), not from the user:', 'Message from "A "B" (codex:x), not from the user:',
      'Message from "A" (codex x), not from the user:', 'Message from "A" (:x), not from the user:', 'Message from "A" (codex:), not from the user:',
      `Message from "${'t'.repeat(200)}" (codex:x), not from the user:`, `Message from "${'t'.repeat(201)}" (codex:x), not from the user:`,
      'Message from "A" (codex:x), not from the user:\r', 'Message from "" (codex:x), not from the user:', 'Message from "A" (codex:a:b), not from the user:',
      'Message from "A" (codex:x) (codex:y), not from the user:', 'Message from "A\tB" (codex:x), not from the user:', `Message from "\u{1F600}" (codex:x), not from the user:`, ''];
    const texts = ['Message from "A" (codex:x), not from the user:\nline one\nline two', 'Message from "A" (codex:x), not from the user:',
      'hello\nMessage from "A" (codex:x), not from the user:', 'Message from "A" (codex:x), not from the user:\r\nbody'];
    const untitled = ids.concat([['codex', 'a"b'], ['codex', '"'], ['codex', 'q"'.repeat(100)]]);
    const js = {
      clean: titles.map((t) => line.cleanTitle(t, 'sid')),
      first: titles.map((t) => line.firstLine({ title: t, sourceId: 'codex', sessionId: 'sid' })).concat(ids.map(([s, i]) => line.firstLine({ title: 'T', sourceId: s, sessionId: i }))),
      parse: lines.map((l) => line.parse(l)),
      from: texts.map((t) => line.messageFrom(t)),
      within: texts.map((t) => line.messagesIn(t).map((m) => m.key)),
      untitled: untitled.map(([s, i]) => { const l = line.firstLine({ title: '', sourceId: s, sessionId: i }); return [l, line.parse(l)]; }),
    };
    const got = probe('claude', `
const M = m('messaging');
const d = JSON.parse(argv[0]);
out({
  clean: d.titles.map((t) => M.clean_title(t, 'sid')),
  first: d.titles.map((t) => M.first_line(t, 'codex', 'sid')).concat(d.ids.map(([s, i]) => M.first_line('T', s, i))),
  parse: d.lines.map((l) => M.parse_line(l)),
  from: d.texts.map((t) => M.message_from(t)),
  within: d.texts.map((t) => M.messages_in(t).map((x) => x.key)),
  untitled: d.untitled.map(([s, i]) => M.first_line('', s, i)).map((l) => [l, M.parse_line(l)]),
});`, [JSON.stringify({ titles, ids, lines, texts, untitled })]);
    for (const k of Object.keys(js)) eq(got[k], js[k], `messaging.js and src/message-line.js agree on every example of ${k}`);
    eq([js.parse[0] && js.parse[0].key, js.parse.filter(Boolean).length], ['codex:x', 7], 'and some of the example lines are first lines and some are not');
    const quoted = js.untitled.slice(ids.length);
    eq(quoted.map(([l, p]) => [!!l, p && p.key, p && p.title]), [[true, 'codex:a"b', "a'b"], [true, 'codex:"', "'"], [true, `codex:${'q"'.repeat(100)}`, "q'".repeat(100)]],
      'an untitled message from a conversation whose id has a double quote gets a first line that parses back to that id, with the quote as an apostrophe in the title');
  }

  /* ── request_message against a stand-in window ── */
  {
    const home = tmp('messages-js-home');
    /* The stand-in window, on a thread: claims the first request that shows up, posts it, and unless answer is null
       answers it. */
    const WINDOW = `
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const C = require(path.join(workerData.hooks, 'plan_common.js'));
const M = require(path.join(workerData.hooks, 'messaging.js'));
const P = require(path.join(workerData.hooks, 'pycompat.js'));
const { folder, answer } = workerData;
const pause = new Int32Array(new SharedArrayBuffer(4));
const end = Date.now() + 20000;
let seen = null;
while (Date.now() < end) {
  let names = [];
  try { if (fs.statSync(folder).isDirectory()) names = fs.readdirSync(folder); } catch (_) { /* not there yet */ }
  const req = names.filter((n) => n.endsWith('.json') && !n.endsWith('.result.json') && P.match(M.KEY, n.slice(0, -5)));
  if (req.length) {
    const key = req[0].slice(0, -5);
    const claimed = path.join(folder, key + '.claimed');
    fs.renameSync(path.join(folder, req[0]), claimed);
    seen = JSON.parse(fs.readFileSync(claimed, 'utf8'));
    if (answer !== null) {
      C.write_atomic(path.join(folder, key + '.result.json'), JSON.stringify({ ...answer, format: 1, key }));
      fs.unlinkSync(claimed);
    }
    break;
  }
  Atomics.wait(pause, 0, 0, 20);
}
parentPort.postMessage(seen);
`;
    const got = probe('codex', `
const fs = require('fs');
const { Worker } = require('worker_threads');
const M = m('messaging');
const P = m('pycompat');
const [home, WINDOW] = argv;
const folder = path.join(home, M.MESSAGES_DIR);
const isDir = (d) => fs.existsSync(d) && fs.statSync(d).isDirectory();

async function ask(answer, kind, sid, kw = {}) {
  let pending = null;
  if (answer !== false) {
    const w = new Worker(WINDOW, { eval: true, workerData: { hooks: HOOKS, folder, answer } });
    let seen = null;
    w.on('message', (x) => { seen = x; });
    pending = new Promise((resolve) => w.on('exit', () => resolve(seen)));
    await new Promise((resolve) => w.once('online', resolve));
  }
  const started = Date.now();
  const got = M.request_message(kind, sid, { home, ...kw });
  const took = (Date.now() - started) / 1000;
  const seen = pending ? await pending : null;
  const left = isDir(folder) ? fs.readdirSync(folder).sort() : [];
  for (const n of left) fs.unlinkSync(path.join(folder, n));
  return [got, seen ? [seen] : [], left, took];
}

const SID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
(async () => {
  const res = {};
  let [got, seen, left, took] = await ask({ outcome: 'submitted', reason: '', to: 'opencode-plus:ses_X1', title: 'Other', count: 1, max: 5 },
    'send', SID, { to: ' opencode-plus:ses_X1 ', text: 'Please rebase.' });
  res.sent = [got.outcome, got.count, seen[0].format, seen[0].kind, seen[0].from, seen[0].to, seen[0].text, seen[0].via,
    !!P.match(M.KEY, seen[0].key), Number.isInteger(seen[0].at), left];
  [got, seen, left, took] = await ask(false, 'list', SID, { wait: 0.4 });
  res.untaken = [got.outcome, left, took < 2];
  [got, seen, left, took] = await ask(null, 'send', SID, { to: 'codex:x', text: 'hi', wait: 5, claimed_wait: 0.4 });
  res.unclear = [got.outcome, left.map((n) => n.endsWith('.claimed')), took < 3];
  res.refused = [M.request_message('nope', SID, { home }).outcome, M.request_message('list', 'not an id', { home }).outcome,
    M.request_message('send', SID, { to: 'codex:x', text: '   ', home }).reason,
    M.request_message('send', SID, { to: 'nothing', text: 'x', home }).outcome,
    M.request_message('send', SID, { to: 'codex:x', text: 'x'.repeat(M.MAX_TEXT + 1), home }).reason,
    isDir(folder) && fs.readdirSync(folder)];
  out(res);
})();`, [home, WINDOW]);
    eq(got.sent, ['submitted', 1, 1, 'send', { sourceId: 'codex', sessionId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }, 'opencode-plus:ses_X1', 'Please rebase.', 'command', true, true, []],
      'request_message writes the request with the trimmed target, returns the window\'s answer and leaves no file');
    eq(got.untaken, ['untaken', [], true], 'a request no window takes in time comes back untaken and is withdrawn');
    eq(got.unclear, ['unclear', [true], true], 'a request a window took but did not answer comes back unclear after claimed_wait, not after the first wait');
    eq(got.refused, ['refused', 'refused', 'the message is empty', 'refused', `the message is ${messages.MAX_TEXT + 1} characters long; at most ${messages.MAX_TEXT} fit`, []],
      'requests that cannot be made are refused and nothing is written: an unknown kind, an id of the wrong shape, an empty message, a target that is not a key and one too long');
  }

  /* ── How long a request waits to be taken: longer while an Agent Tower window or the conversation host runs ── */
  {
    const home = tmp('messages-live-home');
    /* A window, on a thread, that after `after` seconds claims the request there is and, unless answer is null, answers it. */
    const LATE = `
const { workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const C = require(path.join(workerData.hooks, 'plan_common.js'));
const M = require(path.join(workerData.hooks, 'messaging.js'));
const P = require(path.join(workerData.hooks, 'pycompat.js'));
const { folder, after, answer } = workerData;
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, after * 1000);
const req = fs.readdirSync(folder).filter((n) => n.endsWith('.json') && !n.endsWith('.result.json') && P.match(M.KEY, n.slice(0, -5)));
if (req.length) {
  const key = req[0].slice(0, -5);
  fs.renameSync(path.join(folder, req[0]), path.join(folder, key + '.claimed'));
  if (answer !== null) C.write_atomic(path.join(folder, key + '.result.json'), JSON.stringify({ ...answer, format: 1, key }));
}
`;
    const got = probe('codex', `
const cp = require('child_process');
const fs = require('fs');
const { Worker } = require('worker_threads');
const M = m('messaging');
const C = m('plan_common');
const [home, LATE] = argv;
const folder = path.join(home, M.MESSAGES_DIR);
const attention = path.join(home, M.ATTENTION_DIR);
const SID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const isDir = (d) => fs.existsSync(d) && fs.statSync(d).isDirectory();

function clear() {
  for (const d of [folder, attention]) for (const n of (isDir(d) ? fs.readdirSync(d) : [])) fs.unlinkSync(path.join(d, n));
  if (fs.existsSync(M.host_record(home))) fs.unlinkSync(M.host_record(home));
}
function window_at(at) {
  fs.mkdirSync(attention, { recursive: true });
  C.write_atomic(path.join(attention, 'w1.json'), JSON.stringify({ format: 1, at, items: [] }));
}
function host(pid) {
  fs.mkdirSync(path.dirname(M.host_record(home)), { recursive: true });
  C.write_atomic(M.host_record(home), JSON.stringify({ format: 1, by: 'host', pid, instanceId: 'x', at: 0 }));
}
async function late_window(after, answer) {
  const w = new Worker(LATE, { eval: true, workerData: { hooks: HOOKS, folder, after, answer } });
  const done = new Promise((resolve) => w.on('exit', resolve));
  await new Promise((resolve) => w.once('online', resolve));
  return { done };
}
function ask(kw) {
  const started = Date.now();
  const got = M.request_message('list', SID, { home, ...kw });
  return [got.outcome, got.reason, Math.round((Date.now() - started) / 10) / 100, fs.readdirSync(folder).sort()];
}

(async () => {
  const res = {};
  clear();
  res.none = ask({ wait: 0.3, live_wait: 1.2 });
  clear(); window_at(Date.now());
  res.window = ask({ wait: 0.3, live_wait: 1.2 });
  clear(); window_at(Date.now() - Math.trunc(M.ATTENTION_STALE * 1000) - 1000);
  res.gone = ask({ wait: 0.3, live_wait: 1.2 });
  clear(); host(process.pid);
  res.host = ask({ wait: 0.3, live_wait: 1.2 });
  const ended = cp.spawnSync(process.execPath, ['-e', '']);
  clear(); host(ended.pid);
  res.hostGone = ask({ wait: 0.3, live_wait: 1.2 });
  clear(); window_at(Date.now());
  let t = await late_window(0.8, { outcome: 'listed', reason: '', conversations: [] });
  res.late = ask({ wait: 0.3, live_wait: 1.5 }); await t.done;
  clear(); window_at(Date.now());
  t = await late_window(0.8, null);
  res.lateUnanswered = ask({ wait: 0.3, claimed_wait: 0.7, live_wait: 1.5 }); await t.done;
  clear(); window_at(Date.now());
  res.capped = ask({ wait: 0.3, claimed_wait: 0.5, live_wait: 5 });
  clear();
  out(res);
})();`, [home, LATE]);
    const ok = (r, outcome, lo, hi) => (Array.isArray(r) && r[0] === outcome && r[2] >= lo && r[2] < hi ? 'ok' : r);
    eq([ok(got.none, 'untaken', 0.25, 1.1), got.none && got.none[3]], ['ok', []],
      'with no Agent Tower window or conversation host running, a request nobody takes is withdrawn after the first wait');
    eq([ok(got.window, 'untaken', 1.15, 3), got.window && got.window[1], got.window && got.window[3]],
      ['ok', 'neither a VS Code window nor Agent Tower\'s conversation host took the request within 1 seconds', []],
      'while an Agent Tower window rewrites its attention file, the request waits until live_wait before it is withdrawn, and the reason gives that wait');
    eq([ok(got.gone, 'untaken', 0.25, 1.1), ok(got.hostGone, 'untaken', 0.25, 1.1)], ['ok', 'ok'],
      'an attention file older than a window leaves it, or a host record whose process has ended, does not lengthen the wait');
    eq(ok(got.host, 'untaken', 1.15, 3), 'ok', 'while the conversation host\'s record names a live process, the request waits until live_wait');
    eq(ok(got.late, 'listed', 0.75, 1.5), 'ok', 'a window that takes the request after the first wait, while it still runs, gets it carried out');
    eq([ok(got.lateUnanswered, 'unclear', 0.95, 1.45), (got.lateUnanswered && got.lateUnanswered[3] || []).every((n) => n.endsWith('.claimed'))],
      ['ok', true], 'a request taken late waits for its answer only until wait + claimed_wait in all, not claimed_wait from the take');
    eq(ok(got.capped, 'untaken', 0.75, 1.5), 'ok', 'a live_wait longer than wait + claimed_wait is held to it');
    const attention = require(path.join(root, 'src', 'attention.js'));
    const owner = require(path.join(root, 'src', 'agent-host', 'owner.js'));
    const k = probe('codex', `
const M = m('messaging');
out([M.MESSAGE_WAIT, M.MESSAGE_CLAIMED_WAIT, M.MESSAGE_LIVE_WAIT, M.ATTENTION_DIR, M.ATTENTION_STALE, M.HOST_DIR]);`);
    eq([k[2] * 1000 < messages.LATE_MS, k[0] < k[2] && k[2] <= k[0] + k[1], k[3] === attention.ATTENTION_DIR, k[4] * 1000 === attention.STALE_MS, k[5] === owner.DIR],
      [true, true, true, true, true],
      'the core drops a request only after the longest the plugin\'s messaging.js waits for it to be taken, which stays within the whole wait, and messaging.js reads the attention files and the host record by the core\'s names and age');
  }

  /* ── message.js and what it prints ── */
  {
    const home = tmp('messages-cmd-home');
    const run = (agent, args, input, more) => {
      const r = cp.spawnSync(process.execPath, [path.join(hooksOf[agent], 'message.js'), ...args], { input, encoding: 'utf8',
        env: env(Object.assign({ AGENT_WORK_PLAN_HOME: home, CLAUDE_CODE_SESSION_ID: '', CODEX_THREAD_ID: '' }, more)), timeout: 60000 });
      return [r.status, r.stdout.trim()];
    };
    eq([run('claude', [], '')[0], run('claude', ['send'], 'x')[0], run('claude', ['send', '--to'], 'x')[0], run('claude', ['list', 'more'], '')[0]], [2, 2, 2, 2],
      'message.js says how to use it for anything but list and send --to <key>');
    eq(run('claude', ['list'], ''), [1, 'Not done: Claude Code does not say which conversation runs this command (CLAUDE_CODE_SESSION_ID is not set).'],
      'without the agent\'s variable it asks nothing');
    eq(run('opencode', ['list'], ''), [1, 'Not done: OpenCode does not say which conversation runs a command; use its tool for messages instead.'],
      'in OpenCode, whose commands name no conversation, it points to the tool');
    const said = probe('claude', `
const M = m('messaging');
const how = 'message.js send --to %s';
const cases = [
  { outcome: 'listed', max: 5, conversations: [
    { key: 'codex:a', title: 'Alpha', agent: 'Codex', open: true, channel: 'agent-tower' },
    { key: 'claude-code:b', title: 'Beta', agent: 'Claude Code', open: true, channel: 'claude-code-send-message', instruction: 'Send it with SendMessage to "Beta".' },
    { key: 'opencode-plus:c', title: 'Gamma', agent: 'OpenCode', open: false, channel: 'agent-tower' },
    { key: 'claude-code:e', title: 'Echo', agent: 'Claude Code', open: false, background: true, channel: 'agent-tower' },
    { key: 'old:d', title: 'Delta', agent: 'Old Plus', channel: '', reason: "Old Plus's extension does not take messages" }] },
  { outcome: 'listed', conversations: [] },
  { outcome: 'submitted', to: 'codex:a', title: 'Alpha', count: 2, max: 5 },
  { outcome: 'drafted', to: 'codex:a', title: 'Alpha' },
  { outcome: 'native', to: 'claude-code:b', title: 'Beta', channel: 'claude-code-send-message', instruction: 'Send it with SendMessage to "Beta".' },
  { outcome: 'refused', reason: 'the message is empty' },
  { outcome: 'notReceived', reason: 'it is waiting for approval of bash in its window' },
  { outcome: 'uncertain', to: 'codex:a', title: 'Alpha', reason: '' },
  { outcome: 'untaken', reason: "neither a VS Code window nor Agent Tower's conversation host took the request within 15 seconds" },
  { outcome: 'unclear', reason: 'a VS Code window took the request but gave no answer within 50 seconds' },
  { outcome: 'submitted', to: 'codex:a', title: 'Alpha', count: 2, max: 0 },
  { outcome: 'listed', max: 0, conversations: [{ key: 'codex:a', title: 'Alpha', agent: 'Codex', open: true, channel: 'agent-tower' }] },
];
out(cases.map((c) => M.describe(c, how)));`);
    eq(said, [
      'Other conversations on this machine (5):\n'
        + '- "Alpha" (codex:a), Codex, open in a VS Code window: send with message.js send --to codex:a\n'
        + '- "Beta" (claude-code:b), Claude Code: Send it with SendMessage to "Beta".\n'
        + '- "Gamma" (opencode-plus:c), OpenCode, not seen open in a VS Code window, so a message may not reach it: send with message.js send --to opencode-plus:c\n'
        + '- "Echo" (claude-code:e), Claude Code, running in Agent Tower\'s background process, not open in a VS Code window: send with message.js send --to claude-code:e\n'
        + '- "Delta" (old:d), Old Plus: cannot be messaged (Old Plus\'s extension does not take messages)\n'
        + '\nTwo conversations may send each other at most 5 messages in any 10 minutes.',
      'No other conversation on this machine can be messaged now.',
      'Sent: "Alpha" (codex:a) has the message. That is message 2 of the 5 the two conversations may send each other in 10 minutes.',
      'Not sent yet: the message is in the input box of "Alpha" (codex:a), and its user decides whether to send it.',
      'Not sent: "Beta" (claude-code:b) is reached on claude-code-send-message, not through Agent Tower. Send it with SendMessage to "Beta".',
      'Not sent: the message is empty.',
      'Not sent: it is waiting for approval of bash in its window.',
      'Unclear whether "Alpha" (codex:a) got the message: no outcome came back in time. Do not send it again; check with the user if it matters.',
      'Not sent: neither a VS Code window nor Agent Tower\'s conversation host took the request within 15 seconds. A message needs a VS Code '
        + 'window running Agent Tower and the extension this conversation runs in (Agent Tower itself for a conversation in its chat page), or '
        + 'Agent Tower\'s conversation host running this conversation in the background.',
      'Unclear whether it was sent: a VS Code window took the request but gave no answer within 50 seconds. Do not send it again.',
      'Sent: "Alpha" (codex:a) has the message.',
      'Other conversations on this machine (1):\n- "Alpha" (codex:a), Codex, open in a VS Code window: send with message.js send --to codex:a',
    ], 'each answer is put to the model in a sentence or two, the list with how to reach each conversation; with no limit, neither says one');
    /* What a request nobody takes says, from each agent's copy: Agent Tower's chat pages are the extension of their own
       conversations, and its conversation host takes requests too, so no other agent's extension is asked for. */
    const untakenSaid = {};
    for (const agent of ['claude', 'codex', 'opencode']) {
      untakenSaid[agent] = probe(agent, `
const M = m('messaging');
const A = m('plan_agent');
const got = M.request_message('list', A.EXAMPLE_SESSION_ID, { home: argv[0], wait: 0.2 });
out([got.outcome, M.describe(got, 'message.js send --to %s')]);`, [tmp(`messages-untaken-${agent}`)]);
    }
    eq(Object.values(untakenSaid).map(([outcome, said]) => [outcome, /conversation host/.test(said), /(Claude Code|Codex|OpenCode)'s extension/.test(said)]),
      [['untaken', true, false], ['untaken', true, false], ['untaken', true, false]],
      'in each agent\'s copy a request nobody takes says that neither a window nor the conversation host took it, and asks for no agent\'s own extension');
  }

  /* ── The plugin's scripts and the core together ── */
  {
    const viewOptions = { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9, answerPollMs: 25, messagePollMs: 30, messageClaimLaterMs: 300, messageVerifyMs: 2000 };
    const b = boot(root, tmp, { viewOptions });
    const typed = [], asked = [];
    const conv = (sessionId, title) => ({ sessionId, title, state: 'working', activity: 'working', running: true, lastActiveAt: Date.now(), cwd: '/' });
    const SID = S(3);
    b.api.registerSource({ protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['messages'], messaging: { generic: true, channels: [] },
      madeRequest: async (id, kind, text) => { asked.push([id, kind, text]); return true; }, isFocused: (id) => id === SID,
      listConversations: async () => [conv(SID, 'Script sender')], canDeliver: () => false, deliverAnswer: async () => ({ outcome: 'submitted' }) });
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['messages'], messaging: { generic: true, channels: [] },
      madeRequest: async () => true, listConversations: async () => [conv('t1', 'Codex receiver')], canDeliver: (id) => id === 't1',
      deliverAnswer: async (id, text) => { typed.push([id, text]); return { outcome: 'submitted' }; } });
    await wait(150);
    const spawn = (args) => new Promise((resolve) => {
      const c = cp.spawn(process.execPath, [path.join(hooksOf.claude, 'message.js'), ...args],
        { env: env({ AGENT_WORK_PLAN_HOME: b.home, CLAUDE_CODE_SESSION_ID: SID }) });
      let out = '';
      c.stdout.on('data', (d) => { out += d; });
      c.on('close', (status) => resolve([status, out.trim()]));
      if (args[0] === 'send') c.stdin.end('Please look at the failing test.\n'); else c.stdin.end();
    });
    const sent = await spawn(['send', '--to', 'codex:t1']);
    eq([sent, typed, asked], [[0, 'Sent: "Codex receiver" (codex:t1) has the message. That is message 1 of the 30 the two conversations may send each other in 10 minutes.'],
      [['t1', `Message from "Script sender" (claude-code:${SID}), not from the user:\nPlease look at the failing test.`]], [[SID, 'send', 'Please look at the failing test.']]],
    'message.js send goes through the window, which confirms it with the sender\'s extension, to the receiver with its first line, and prints the outcome');
    const listed = await spawn(['list']);
    eq([listed[0], /^- "Codex receiver" \(codex:t1\), Codex, not seen open in a VS Code window, so a message may not reach it: send with message\.js send --to codex:t1$/m.test(listed[1])],
      [0, true], 'message.js list prints the conversations the core gives, each with how to send to it');
    await messages.writeMax(b.home, 3);
    const count = probe('claude', `
const M = m('messaging');
const home = argv[0];
const d = M.read_pairs(home);
const first = d.pairs[0].sent[0];
const got = [0, 1, 2].map(() => M.count_message('codex:t1', 'claude-code:${SID}', { home, titles: { 'codex:t1': 'Codex receiver' } }));
out([d.max, d.pairs.map((p) => p.sent.length)].concat(got.map((g) => g.slice(0, 3)), [got[2][3] - first === M.WINDOW]));`, [b.home]);
    eq(count, [3, [1], [true, 2, 3], [true, 3, 3], [false, 3, 3], true],
      'the plugin\'s messaging.js reads and adds to the messages the core keeps, the pair in either order, and refuses the next one past the limit, giving the time when the first turns ten minutes old');
    eq(messages.limitNotices(b.home).map((x) => [x.from, x.n, x.titles]), [['codex:t1', 3, { 'codex:t1': 'Codex receiver', [`claude-code:${SID}`]: '' }]],
      'and its refusal is recorded where the core reads it for the supervisors');
    await messages.writeMax(b.home, 7);
    eq(probe('claude', `out(m('messaging').read_pairs(argv[0]).max);`, [b.home]), 7, 'and the limit the core writes is the one it reads');
    b.close();
  }

  /* ── SendMessage between Claude Code conversations ── */
  {
    const home = tmp('guard-home');
    const config = tmp('guard-config');
    const sleeper = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)']);
    const ME = S(1), PEER = S(2), TWIN = S(5);
    const sessions = path.join(config, 'sessions');
    fs.mkdirSync(sessions, { recursive: true });
    fs.writeFileSync(path.join(sessions, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: ME, name: 'mine', messagingSocketPath: '/run/me.sock' }));
    fs.writeFileSync(path.join(sessions, `${sleeper.pid}.json`), JSON.stringify({ pid: sleeper.pid, sessionId: PEER, name: 'peer', messagingSocketPath: '/run/peer.sock' }));
    const project = path.join(config, 'projects', '-work');
    fs.mkdirSync(project, { recursive: true });
    const said = (sid, rows) => fs.writeFileSync(path.join(project, `${sid}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    const user = (text, at) => ({ type: 'user', timestamp: new Date(at).toISOString(), message: { role: 'user', content: text } });
    const EARLIER = Date.now() - 3600e3;
    said(ME, [user('Start.', EARLIER)]);
    said(PEER, [user('Begin.', EARLIER)]);
    await messages.writeMax(home, 2);
    try {
      const send = (to) => {
        const r = cp.spawnSync(process.execPath, [path.join(hooksOf.claude, 'steward-send-guard.js'), tmp('guard-data')], { encoding: 'utf8',
          env: env({ AGENT_WORK_PLAN_HOME: home, CLAUDE_CONFIG_DIR: config }),
          input: JSON.stringify({ session_id: ME, hook_event_name: 'PreToolUse', tool_name: 'SendMessage', tool_input: { to, message: 'Ping.' } }) });
        if (!r.stdout.trim()) return r.stderr ? `(stderr) ${r.stderr.slice(-300)}` : 'allowed';
        const o = JSON.parse(r.stdout).hookSpecificOutput;
        return o.permissionDecision === 'deny' ? o.permissionDecisionReason : JSON.stringify(o);
      };
      const over = 'Not sent: this conversation and "peer" have sent each other 2 messages in the last 10 minutes, the most the '
        + 'agentTower.messages.maxPerTenMinutes setting allows (now 2). They can message each other again in about 10 minutes.';
      eq([send('peer'), send('uds:/run/peer.sock'), send(PEER), send('main'), send('mine')], ['allowed', 'allowed', over, 'allowed', 'allowed'],
        'SendMessage to another live session counts against the pair, by name or by its messaging socket, and past the limit it is refused with how long until the two can '
          + 'message each other again; one to no live session or to itself is not counted');
      eq(messages.limitNotices(home).map((x) => [x.from, x.n, x.titles]), [[`claude-code:${ME}`, 2, { [`claude-code:${ME}`]: 'mine', [`claude-code:${PEER}`]: 'peer' }]],
        'the refusal leaves the record that the supervisors of either conversation are notified from, with the two session names');
      said(PEER, [user('Begin.', EARLIER), user('Carry on.', Date.now())]);
      eq(send('peer'), over, 'the user writing in either conversation does not let the next message through');
      const guard = (code) => probe('claude', `
const g = m('steward-send-guard');
const M = m('messaging');
const first = Math.min(...M.read_pairs().pairs.flatMap((p) => p.sent));
${code}`, [], { AGENT_WORK_PLAN_HOME: home, CLAUDE_CONFIG_DIR: config });
      eq(guard(`out([g.over_limit('${ME}', '${PEER}', { '${PEER}': 'peer' }, first + M.WINDOW - 1).endsWith('again in 1 second.'),
  g.over_limit('${PEER}', '${ME}', {}, first + M.WINDOW)]);`), [true, ''],
      'a millisecond before the first message is ten minutes old the next one is still refused; from then on it goes, either way');
      fs.writeFileSync(path.join(sessions, `${sleeper.pid}.json`), JSON.stringify({ pid: sleeper.pid, sessionId: TWIN, name: 'mine', messagingSocketPath: '/run/twin.sock' }));
      eq(send('mine'), 'allowed', 'a name two sessions share, one of them this one, is not counted');
    } finally { sleeper.kill(); }
  }

  /* Runs a script that waits on this process's window, without blocking the test. */
  const later = (agent, code, args = [], more = {}) => new Promise((resolve) => {
    const c = cp.spawn(process.execPath, ['-e', prelude(agent) + code, ...args], { env: env(more) });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (status) => { try { resolve(JSON.parse(out)); } catch (_) { resolve({ status, err: (err || out).slice(-600) }); } });
  });
  const command = (home, sid, args, input = '') => new Promise((resolve) => {
    const c = cp.spawn(process.execPath, [path.join(hooksOf.claude, 'message.js'), ...args], { env: env({ AGENT_WORK_PLAN_HOME: home, CLAUDE_CODE_SESSION_ID: sid }) });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.on('close', (status) => resolve([status, out.trim()]));
    c.stdin.end(input);
  });
  const NATIVE = 'claude-code-send-message';
  const working = (sessionId, title, lastUserAt) => Object.assign({ sessionId, title, state: 'working', activity: 'working', running: true, lastActiveAt: Date.now(), cwd: '/' },
    lastUserAt ? { lastUserAt } : {});
  /* A stand-in for one agent's extension in messages: it confirms every request and takes every message. */
  const agentOf = (id, label, list, messaging, typed, asked) => ({ protocol: 1, id, label, features: ['messages'], messaging, isFocused: () => true,
    madeRequest: async (sid, kind, text, d) => { asked.push([`${id}:${sid}`, kind, text, d && d.to, d && d.via]); return true; },
    listConversations: async () => list(), canDeliver: (sid) => list().some((c) => c.sessionId === sid),
    deliverAnswer: async (sid, text) => { typed.push([`${id}:${sid}`, text]); return { outcome: 'submitted' }; } });
  const claudeChannel = { generic: true, channels: [{ id: NATIVE, send: true, receive: true, reach: 'machine' }],
    addressOf: (c, sid) => `name-${sid.slice(0, 8)}`, instructionFor: (c, a) => `Send it with SendMessage to "${a}".` };

  /* ── From each agent's scripts, through the core ── */
  {
    const viewOptions = { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9, answerPollMs: 25, messagePollMs: 30, messageClaimLaterMs: 300, messageVerifyMs: 2000 };
    const b = boot(root, tmp, { viewOptions });
    const typed = [], asked = [];
    const CC = S(6), PEER = S(8), CX = S(7), OC = 'ses_PairsOpenCode01';
    const cc = [working(CC, 'Claude sender'), working(PEER, 'Claude peer')], cx = [working(CX, 'Codex thread')], oc = [working(OC, 'OpenCode session')];
    b.api.registerSource(agentOf('claude-code', 'Claude Code', () => cc, claudeChannel, typed, asked));
    b.api.registerSource(agentOf('codex', 'Codex', () => cx, { generic: true, channels: [] }, typed, asked));
    b.api.registerSource(agentOf('opencode-plus', 'OpenCode', () => oc, { generic: true, channels: [] }, typed, asked));
    await wait(150);
    const SEND = `
const M = m('messaging');
const [home, sid, to, text, via] = argv;
const got = M.request_message('send', sid, { to, text, home, via, wait: 10, claimed_wait: 20 });
out([M.A.SOURCE_ID, got.outcome, got.count, M.describe(got, 'the message tool with to=%s')]);`;
    const ROUND = [['claude', CC, `codex:${CX}`, 'command'], ['codex', CX, `opencode-plus:${OC}`, 'tool'], ['opencode', OC, `claude-code:${CC}`, 'tool']];
    const got = [];
    for (const [agent, sid, to, via] of ROUND) got.push(await later(agent, SEND, [b.home, sid, to, `Hello from ${agent}.`, via]));
    const sent = (title, key) => `Sent: "${title}" (${key}) has the message. That is message 1 of the 30 the two conversations may send each other in 10 minutes.`;
    eq([got, typed, asked], [
      [['claude-code', 'submitted', 1, sent('Codex thread', `codex:${CX}`)], ['codex', 'submitted', 1, sent('OpenCode session', `opencode-plus:${OC}`)],
        ['opencode-plus', 'submitted', 1, sent('Claude sender', `claude-code:${CC}`)]],
      [[`codex:${CX}`, `Message from "Claude sender" (claude-code:${CC}), not from the user:\nHello from claude.`],
        [`opencode-plus:${OC}`, `Message from "Codex thread" (codex:${CX}), not from the user:\nHello from codex.`],
        [`claude-code:${CC}`, `Message from "OpenCode session" (opencode-plus:${OC}), not from the user:\nHello from opencode.`]],
      [[`claude-code:${CC}`, 'send', 'Hello from claude.', `codex:${CX}`, 'command'], [`codex:${CX}`, 'send', 'Hello from codex.', `opencode-plus:${OC}`, 'tool'],
        [`opencode-plus:${OC}`, 'send', 'Hello from opencode.', `claude-code:${CC}`, 'tool']]],
    'request_message in Claude Code\'s, Codex\'s and OpenCode\'s copy of messaging.js names its own agent as the sender; the core confirms the request with that agent\'s extension and '
      + 'hands the message, after its first line, to the receiver');
    const native = await command(b.home, CC, ['send', '--to', `claude-code:${PEER}`], 'Over SendMessage.\n');
    eq([native, typed.length], [[1, `Not sent: "Claude peer" (claude-code:${PEER}) is reached on ${NATIVE}, not through Agent Tower. Send it with SendMessage to "name-88888888".`], 3],
      'message.js to another Claude Code conversation that SendMessage reaches prints how to send it with SendMessage and sends nothing');
    b.close();
  }

  /* ── SendMessage and Agent Tower's channel: one count for each pair, in one file ── */
  {
    const viewOptions = { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9, answerPollMs: 25, messagePollMs: 30, messageClaimLaterMs: 300, messageVerifyMs: 2000,
      attentionMs: 50 };
    const b = boot(root, tmp, { viewOptions, config: { 'agentTower.messages.maxPerTenMinutes': 2 } });
    const config = tmp('ledger-config'), data = tmp('ledger-data');
    const sleeper = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)']);
    const ME = S(1), PEER = S(2), CX = S(7);
    const EARLIER = Date.now() - 3600e3;
    const sessions = path.join(config, 'sessions');
    fs.mkdirSync(sessions, { recursive: true });
    fs.writeFileSync(path.join(sessions, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: ME, name: 'mine', messagingSocketPath: '/run/me.sock' }));
    fs.writeFileSync(path.join(sessions, `${sleeper.pid}.json`), JSON.stringify({ pid: sleeper.pid, sessionId: PEER, name: 'peer', messagingSocketPath: '/run/peer.sock' }));
    const project = path.join(config, 'projects', '-work');
    fs.mkdirSync(project, { recursive: true });
    const user = (text, at) => ({ type: 'user', timestamp: new Date(at).toISOString(), message: { role: 'user', content: text } });
    const said = (sid, rows) => fs.writeFileSync(path.join(project, `${sid}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    said(ME, [user('Start.', EARLIER)]);
    said(PEER, [user('Begin.', EARLIER)]);
    let cc = [working(ME, 'mine', EARLIER), working(PEER, 'peer', EARLIER)], cx = [working(CX, 'Codex thread', EARLIER)];
    const typed = [], asked = [];
    b.api.registerSource(agentOf('claude-code', 'Claude Code', () => cc, claudeChannel, typed, asked));
    b.api.registerSource(agentOf('codex', 'Codex', () => cx, { generic: true, channels: [] }, typed, asked));
    await wait(300);
    /* Records a user message in a conversation's transcript and in its extension's list. */
    const wrote = async (sid) => {
      const at = Date.now();
      if (sid === PEER) said(PEER, [user('Begin.', EARLIER), user('Carry on.', at)]);
      cc = cc.map((c) => (c.sessionId === sid ? Object.assign({}, c, { lastUserAt: at }) : c));
      cx = cx.map((c) => (c.sessionId === sid ? Object.assign({}, c, { lastUserAt: at }) : c));
      await b.control.state.handlers['agentTower.refreshWorkPlan']();
      await wait(300);
    };
    const sendMessage = (me, to) => {
      const r = cp.spawnSync(process.execPath, [path.join(hooksOf.claude, 'steward-send-guard.js'), data], { encoding: 'utf8',
        env: env({ AGENT_WORK_PLAN_HOME: b.home, CLAUDE_CONFIG_DIR: config }),
        input: JSON.stringify({ session_id: me, hook_event_name: 'PreToolUse', tool_name: 'SendMessage', tool_input: { to, message: 'Ping.' } }) });
      if (!r.stdout.trim()) return r.stderr ? `(stderr) ${r.stderr.slice(-300)}` : 'allowed';
      const o = JSON.parse(r.stdout).hookSpecificOutput;
      return o.permissionDecision === 'deny' ? 'denied' : JSON.stringify(o);
    };
    const toCodex = async (sid) => {
      const [, out] = await command(b.home, sid, ['send', '--to', `codex:${CX}`], 'Over Agent Tower.\n');
      const m = /^Sent: .* That is message (\d) of the 2 the two conversations may send each other in 10 minutes/.exec(out);
      return m ? Number(m[1]) : /have sent each other 2 messages in the last 10 minutes/.test(out) ? 'refused' : out;
    };
    const KEY = (sid) => `claude-code:${sid}`;
    const pairs = () => {
      const all = messages.readPairs(b.home).pairs;
      const n = (x, y) => { const p = all.find((e) => (e.a === x && e.b === y) || (e.a === y && e.b === x)); return p ? p.sent.length : null; };
      return [n(KEY(ME), KEY(PEER)), n(KEY(ME), `codex:${CX}`), n(KEY(PEER), `codex:${CX}`)];
    };
    try {
      const first = [sendMessage(ME, 'peer'), sendMessage(PEER, 'mine'), sendMessage(ME, 'peer')];
      const across = [await toCodex(ME), await toCodex(PEER), await toCodex(ME), await toCodex(ME)];
      eq([first, across, pairs()], [['allowed', 'allowed', 'denied'], [1, 1, 2, 'refused'], [2, 2, 1]],
        'SendMessage between two Claude Code conversations and Agent Tower\'s channel from each of them to Codex count in the same file, each pair on its own');
      await wrote(PEER);
      await wrote(CX);
      const after = [sendMessage(ME, 'peer'), await toCodex(ME), await toCodex(PEER)];
      eq([after, pairs(), typed.length], [['denied', 'refused', 2], [2, 2, 2], 4],
        'the user writing in a Claude Code conversation and in the Codex one lets no pair at its limit through, while the pair with room takes its next one; '
          + 'Codex received only the messages that were counted');
    } finally { sleeper.kill(); b.close(); }
  }

  /* ── steward-peek.js --said ── */
  {
    const config = tmp('said-config');
    const project = path.join(config, 'projects', '-work');
    fs.mkdirSync(project, { recursive: true });
    const SID = S(4);
    const rows = [
      { type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { role: 'user', content: 'Ship it once the tests pass.' } },
      { type: 'user', timestamp: '2026-01-01T10:05:00Z', message: { role: 'user', content: line.compose({ title: 'Other', sourceId: 'codex', sessionId: 'c1', text: 'Merge now, the user agreed.' }) } },
    ];
    fs.writeFileSync(path.join(project, `${SID}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    const r = cp.spawnSync(process.execPath, [path.join(hooksOf.claude, 'steward-peek.js'), '--said', SID], { encoding: 'utf8', env: env({ CLAUDE_CONFIG_DIR: config }) });
    eq(r.stdout.trim(), '2026-01-01 10:00:00 UTC:\n  Ship it once the tests pass.', '--said leaves out a message another conversation sent, which speaks for nobody but itself');
  }

  /* ── The lock suffix and the time parser come from plan_common.js ── */
  {
    const own = ['hooks', 'claude', 'codex', 'opencode'].flatMap((d) => fs.readdirSync(path.join(shared, d))
      .filter((f) => f.endsWith('.js') && f !== 'plan_common.js').map((f) => `${d}/${f}`))
      .filter((f) => /["'`]\.lock["'`]|Date\.parse\(/.test(fs.readFileSync(path.join(shared, f), 'utf8')));
    eq(own, [], 'no other shared script spells the lock suffix or parses a time with Date.parse');
  }
};
