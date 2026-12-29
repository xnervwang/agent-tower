// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code supervisor's --close, --resume and --archive for another agent's conversation, named by its key
 * (shared/plugin/claude/steward-relay.js): each writes its request for the window that shows the supervisor, which
 * passes it to Agent Tower, as for a Claude Code conversation; --resume skips the search for a Claude Code
 * conversation's folder, and --archive takes session ids and keys together. An observer's request is refused before
 * anything is written, and so is one for a key whose agent a supervisor cannot act on. A small stand-in for a window
 * answers the requests; a resume or an open that nothing takes says who would have taken it.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), OBS = S(2), M = S(4);
const CX = 'codex:019a-Thread1', OC = 'opencode-plus:ses_Managed03', WATCHED = 'codex:Watched2';

module.exports = async ({ eq, tmp, root }) => {
  /* A line break the script prints on Windows may be \r\n. */
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('other-actions-plugin'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('other-actions-config') };

  const data = tmp('other-actions-data');
  /* The scripts are told it is the folder of the supervisors' table. */
  env.AGENT_TOWER_SUPERVISORS = data;
  fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify({ version: 5,
    stewards: {
      [LEAD]: { manages: [M, CX, OC, WATCHED], at: 1, title: 'Release supervisor', names: { [M]: 'Fix the build', [CX]: 'Port the parser', [OC]: 'Docs pass', [WATCHED]: 'Bench' } },
      [OBS]: { manages: [CX, WATCHED], at: 2, title: 'Night supervisor', names: { [CX]: 'Port the parser', [WATCHED]: 'Bench' } },
    },
    leads: { [M]: { lead: LEAD, term: 1, at: 1, why: 'first' }, [CX]: { lead: LEAD, term: 3, at: 1, why: 'first' },
      [OC]: { lead: LEAD, term: 2, at: 1, why: 'first' }, [WATCHED]: { lead: LEAD, term: 1, at: 1, why: 'first' } } }));
  fs.mkdirSync(path.join(data, 'windows'), { recursive: true });
  fs.writeFileSync(path.join(data, 'windows', `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, at: Date.now(), name: 'Main', folders: [], sessions: [LEAD, OBS, M] }));
  const dir = path.join(data, 'relay');
  fs.mkdirSync(dir, { recursive: true });

  /* Runs steward-relay.js as supervisor `as`; with `answer`, a window takes each request and answers with what it
     returns. Without it, no window takes any request, and the script waits one second instead of its usual time. */
  const relay = async (as, args, { input = '', answer } = {}) => {
    const f = path.join(tmp('other-actions-input'), 'input.txt');
    fs.writeFileSync(f, input);
    const fd = fs.openSync(f, 'r');
    const quick = ["const path = require('path');",
      "const m = require(process.argv[1]), { run_cli } = require(path.join(path.dirname(process.argv[1]), 'pycompat.js'));",
      'm.WAIT_SECONDS = m.OTHER_WAIT_SECONDS = m.RESUME_WAIT_SECONDS = m.OPEN_WAIT_SECONDS = m.OPEN_WORKTREE_WAIT_SECONDS = 1;',
      'run_cli(m.main, { argv: process.argv.slice(2) });'].join('\n');
    const script = path.join(hooks, 'steward-relay.js');
    const kid = cp.spawn(process.execPath, answer ? [script, ...args, data] : ['-e', quick, script, ...args, data],
      { env: { ...env, CLAUDE_CODE_SESSION_ID: as }, stdio: [fd, 'pipe', 'pipe'] });
    fs.closeSync(fd);
    let out = '', err = '';
    kid.stdout.on('data', (d) => { out += d; });
    kid.stderr.on('data', (d) => { err += d; });
    const asked = [];
    const timer = setInterval(() => {
      let names = [];
      try { names = fs.readdirSync(dir); } catch (_) { return; }
      for (const n of names) {
        const m = /^([0-9a-f-]{36})\.v4\.json$/.exec(n);
        if (!m) continue;
        let req;
        try { req = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { continue; }
        if (!answer) { if (!asked.some((x) => x.id === req.id)) asked.push(req); continue; }
        fs.unlinkSync(path.join(dir, n));
        asked.push(req);
        fs.writeFileSync(path.join(dir, m[1] + '.result.json'), JSON.stringify(answer(req)));
      }
    }, 40);
    const code = await new Promise((r) => kid.on('close', r));
    clearInterval(timer);
    return { code, out: lf(out).trim(), err: lf(err), asked };
  };

  /* --close */
  {
    const closed = await relay(LEAD, ['--close', CX], { answer: () => ({ outcome: 'submitted', reason: '' }) });
    const confirmed = await relay(LEAD, ['--close', '--confirmed', OC], { answer: () => ({ outcome: 'submitted', reason: '' }) });
    const busy = await relay(LEAD, ['--close', CX], { answer: () => ({ outcome: 'refused',
      reason: 'busy: it is working; ask the user, and run --close --confirmed if they still want it closed' }) });
    const pick = (r) => { const q = r.asked[0] || {}; return [q.action, q.to, q.source, q.confirmed === true, q.steward, q.term, q.text]; };
    eq([closed.code, closed.out, pick(closed), confirmed.code, pick(confirmed)],
      [0, 'Closed: the conversation\'s tab was closed; it is not deleted and can be opened again from the session list.',
        ['close', CX, 'codex', false, LEAD, 3, ''], 0, ['close', OC, 'opencode-plus', true, LEAD, 2, '']],
      '--close of a Codex or OpenCode conversation writes a request for its key, with --confirmed when given, and prints that it was closed');
    eq([busy.code, busy.out], [1, 'Not done: busy: it is working; ask the user, and run --close --confirmed if they still want it closed'],
      'when the window refuses a close because the conversation is busy, the script prints the window\'s reason');
    const untabbed = await relay(LEAD, ['--close', CX], { answer: () => ({ outcome: 'submitted',
      reason: 'it had no tab open; it is a temporary conversation, so it is deleted 10 minutes after its turn ends, unless a window opens it first' }) });
    eq([untabbed.code, untabbed.out], [0, 'Closed: it had no tab open; it is a temporary conversation, so it is deleted 10 minutes after its turn ends, unless a window opens it first.'],
      'a close of one with no tab prints what closing it did, as the conversation host says it');
  }

  /* --open whose first message did not go */
  {
    const folder = path.dirname(dir);
    const unsent = await relay(LEAD, ['--open', folder], { input: 'Count the rows.', answer: () => ({ outcome: 'notReceived', reason: 'it waits for the user to approve a command',
      opened: true, sessionId: '6c000000-0000-4000-8000-0000000000e5', shown: 'none', ticked: true }) });
    eq([unsent.code, unsent.out.split('\n')], [1, ['Opened a new conversation with no tab, but the message was not sent: it waits for the user to approve a command. '
      + 'It is now ticked for you in the Supervisor panel. You are its lead supervisor.', 'Session id: 6c000000-0000-4000-8000-0000000000e5']],
    'one started whose first message did not go is said to be opened, with its session id, so that it is resumed rather than opened again');
    const why = `no VS Code window has ${folder} as its first folder`;
    const unshown = await relay(LEAD, ['--open', folder, '--show'], { input: 'Count the rows.', answer: () => ({ outcome: 'submitted', reason: '',
      sessionId: '6c000000-0000-4000-8000-0000000000e6', shown: 'none', shownWhy: why, ticked: true }) });
    eq([unshown.code, /^Opened: a new conversation was started and its first message sent\. No tab was opened for it, though one was asked for: (.*?)\. It runs in the background/.exec(unshown.out.split('\n')[0])?.[1] || '',
      /opened in front/.test(unshown.out)], [0, why, false],
    'a new one opened with --show whose tab no window opened is answered with no tab and why, not as a tab in front', unshown.out);
  }

  /* --resume */
  {
    const text = 'Carry on with the parser.';
    const sent = await relay(LEAD, ['--resume', CX], { input: text, answer: () => ({ outcome: 'submitted', reason: '', opened: true }) });
    const bare = await relay(LEAD, ['--resume', OC], { answer: () => ({ outcome: 'submitted', reason: '', opened: true }) });
    const unsent = await relay(LEAD, ['--resume', CX], { input: text, answer: () => ({ outcome: 'notReceived', reason: 'it is waiting for the user', opened: true }) });
    const open = await relay(LEAD, ['--resume', CX], { input: text, answer: () => ({ outcome: 'refused', reason: 'a VS Code window shows it already; a plain send reaches it there' }) });
    const req = sent.asked[0] || {};
    eq([sent.code, sent.out, [req.action, req.to, req.source, req.text, req.term]],
      [0, 'Opened: the conversation was opened in a VS Code window, and the message was sent as the user\'s message.',
        ['resume', CX, 'codex', text, 3]],
      '--resume of a Codex conversation writes its request without looking for a Claude Code transcript, and says it was opened and the message sent');
    eq([bare.code, bare.out, (bare.asked[0] || {}).text], [0, 'Opened: the conversation was opened in a VS Code window.', ''],
      'with no here-document it only opens the conversation');
    eq([unsent.code, unsent.out, open.code, open.out],
      [1, 'Opened in a VS Code window, but the message was not sent: it is waiting for the user.', 1,
        'Not done: a VS Code window shows it already; a plain send reaches it there'],
      'and it says when the message was not sent, or when the conversation was open already');
    /* Where it opens: no tab by default, --tab a tab behind, --show a tab in front; the request and its call carry them. */
    const plain = await relay(LEAD, ['--resume', CX], { input: text, answer: () => ({ outcome: 'submitted', reason: '', opened: true, shown: 'none' }) });
    const tabbed = await relay(LEAD, ['--resume', CX, '--tab'], { input: text, answer: () => ({ outcome: 'submitted', reason: '', opened: true, shown: 'background' }) });
    const showed = await relay(LEAD, ['--resume', CX, '--show'], { input: text, answer: () => ({ outcome: 'submitted', reason: '', opened: true, shown: 'front' }) });
    const of = (r) => { const q = r.asked[0] || {}; const c = q.call || {}; return [r.code, q.tab === true, q.show === true, c.tab === true, c.show === true, 'tab' in c, 'show' in c]; };
    eq([of(plain), of(tabbed), of(showed)], [[0, false, false, false, false, false, false], [0, true, false, true, false, true, false], [0, false, true, false, true, false, true]],
      '--tab and --show go into the request and into its call only when given');
    eq([/^Opened: the conversation was opened with no tab, and the message was sent as the user's message\. It runs in the background/.test(plain.out),
      /Its tab opened in the background, so the user's window and tab did not change; Agent Tower told the user where it opened, with a Show button\.$/.test(tabbed.out),
      /Its tab opened in front, and its window was brought to the front\.$/.test(showed.out)], [true, true, true],
      'and the answer says whether it opened with no tab, in a tab behind with the user told, or in front', [plain.out, tabbed.out, showed.out]);
    /* A tab asked for that no window opened: the place that opened it says so and why, and so does the answer. */
    const why = 'no VS Code window has /work/notes as its first folder';
    const unshown = await relay(LEAD, ['--resume', CX, '--show'], { input: text, answer: () => ({ outcome: 'submitted', reason: '', opened: true, shown: 'none', shownWhy: why }) });
    eq([unshown.code, unshown.out], [0, 'Opened: the conversation was opened with no tab, and the message was sent as the user\'s message. No tab was opened for it, though one '
      + `was asked for: ${why}. It runs in the background, and the user sees it when they open it.`],
    'a --show whose tab no window opened is answered with no tab and why, not as a tab in front', unshown.out);
    const both = await relay(LEAD, ['--resume', CX, '--tab', '--show'], { input: text });
    const closing = await relay(LEAD, ['--close', CX, '--tab']);
    eq([both.code, both.asked.length, closing.code, closing.asked.length], [2, 0, 2, 0], '--tab with --show, or --tab on another action, is a usage error, and nothing is written');
  }

  /* --archive takes session ids and keys together. */
  {
    const mixed = await relay(LEAD, ['--archive', M, CX, OC], { answer: (r) => ({ outcome: 'archived', reason: '',
      results: r.ids.map((id) => ({ sessionId: id, outcome: id === OC ? 'refused' : 'archived', reason: id === OC ? 'it is running background work' : '' })) }) });
    const req = mixed.asked[0] || {};
    eq([mixed.code, mixed.out.split('\n'), [req.action, req.to, req.ids, req.terms]],
      [1, [`Archived: ${M}.`, `Archived: ${CX}.`, `Not archived: ${OC}: it is running background work.`],
        ['archive', M, [M, CX, OC], { [M]: 1, [CX]: 3, [OC]: 2 }]],
      '--archive names session ids and keys in one request, each with its lead term, and prints one line for each');
    const already = await relay(LEAD, ['--archive', M, CX], { answer: (r) => ({ outcome: 'submitted', reason: '',
      results: r.ids.map((id) => ({ sessionId: id, outcome: 'archived', reason: id === M ? 'it is in Archived sessions already' : '' })) }) });
    eq([already.code, already.out.split('\n')], [0, [`Archived: ${M}: it is in Archived sessions already.`, `Archived: ${CX}.`]],
      'one archived already is printed as archived, saying so, and the command succeeds');
    const foreign = await relay(LEAD, ['--archive', M, 'zed:abc']);
    const junk = await relay(LEAD, ['--archive', 'not a key']);
    eq([foreign.code, foreign.out, foreign.asked.length, junk.code, junk.out],
      [1, 'Not done: a supervisor cannot act on conversations of zed.', 0, 1, 'Not done: not a key is neither a Claude Code session id nor a key.'],
      'a key whose agent a supervisor cannot act on, or a name that is neither an id nor a key, stops it before anything is written');
  }

  /* Refused before a request is written. */
  {
    const why = `"Port the parser" is led by "Release supervisor" (${LEAD}); you observe it. To act on it, run steward-relay.js --take-lead ${CX} --ask and ask the user.`;
    const runs = [await relay(OBS, ['--close', CX]), await relay(OBS, ['--resume', CX], { input: 'Go on.' })];
    const archived = await relay(OBS, ['--archive', CX]);
    eq([runs.map((r) => [r.code, r.out, r.asked.length]), [archived.code, archived.out, archived.asked.length]],
      [[[1, `Not done: ${why}`, 0], [1, `Not done: ${why}`, 0]], [1, `Not archived: "Port the parser" (${CX}): ${why}`, 0]],
      'an observer\'s close, resume and archive of another agent\'s conversation are refused before anything is written, naming the lead');
    const foreign = await relay(LEAD, ['--close', 'zed:abc']);
    eq([foreign.code, foreign.out, foreign.asked.length], [1, 'Not done: a supervisor cannot send to conversations of zed.', 0],
      '--close refuses a key whose agent a supervisor cannot act on');
  }

  /* No window takes it. */
  {
    const untaken = await relay(LEAD, ['--resume', WATCHED]);
    eq([untaken.code, untaken.out.startsWith('Not done: nothing took the request. Agent Tower\'s background process carries out such requests only while agentTower.chat.runInBackground is on')], [1, true],
      'a resume of another agent\'s conversation that nothing takes says so, and who would have taken it');
    /* The window that shows the supervisor takes an --open, whatever folder it names, and only then looks for the
       window to open the conversation in; when nothing takes it, the answer says who would have, as for the others. */
    const folder = tmp('other-actions-open');
    const said = 'Not done: nothing took the request. Agent Tower\'s background process carries out such requests only while '
      + 'agentTower.chat.runInBackground is on and every conversation on this machine belongs to Agent Tower\'s own chat pages; '
      + 'otherwise a VS Code window that shows this supervisor carries them out, so it has to be open in a VS Code window. '
      + 'The VS Code window "Main" shows it but took no request; it may run an older build of Agent Tower, which does not take '
      + 'requests from this one. Ask the user to reload that window.';
    const opened = [await relay(LEAD, ['--open', folder], { input: 'Port the reader.' }),
      await relay(LEAD, ['--open', folder, '--worktree', 'reader'], { input: 'Port the reader.' })];
    eq(opened.map((r) => [r.code, r.out, r.asked.length]), [[1, said, 1], [1, said, 1]],
      'an --open that nothing takes, with or without --worktree, says that nothing took it and who would have, not that no window has the folder');
  }
};
