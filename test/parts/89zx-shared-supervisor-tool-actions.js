// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The six kinds a supervisor of another agent makes with its supervise_* tools, in the shared scripts
 * (shared/plugin/hooks/supervising.js request_open, request_resume, request_close, request_archive, request_transfer and
 * request_draft), against a stand-in window: the request each writes (its fields, the caller, `via` and the call as the
 * tool got it), what describe() says of the window's answer and whether succeeded() holds, and the checks that refuse
 * before anything is written: an effort with no model, an agent that is not one of the four, tab with show, a
 * conversation another supervisor leads, a move to a conversation of a source no supervisor can be and a row that is
 * not a row number. A
 * temporary Antigravity conversation is asked for as any other, and the window's refusal comes back with its reason.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), M = S(4), T = S(5), OTHER = S(6);
const CX = 'codex:019a-Thread1', CXM = 'codex:Managed2';

/* The stand-in window, a thread of its own while the call waits: it takes the first request it finds, keeps it in
   `seenFile` and answers it with `answer`. */
const WINDOW = `
const fs = require('fs'), path = require('path');
const { workerData: w } = require('worker_threads');
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const end = Date.now() + 20000;
let seen = null;
while (!seen && Date.now() < end) {
  let names = [];
  try { names = fs.readdirSync(w.relay); } catch (_) { names = []; }
  const n = names.find((x) => /\\.v4\\.json$/.test(x));
  if (n) {
    const id = n.slice(0, -'.v4.json'.length);
    const taken = path.join(w.relay, id + '.taken-123');
    fs.renameSync(path.join(w.relay, n), taken);
    seen = JSON.parse(fs.readFileSync(taken, 'utf8'));
    fs.writeFileSync(path.join(w.relay, id + '.result.json.tmp'), JSON.stringify(w.answer));
    fs.renameSync(path.join(w.relay, id + '.result.json.tmp'), path.join(w.relay, id + '.result.json'));
    fs.unlinkSync(taken);
  } else nap(20);
}
fs.writeFileSync(w.seenFile, JSON.stringify(seen));
`;

module.exports = async ({ eq, tmp, root }) => {
  /* What a window with an agy before 1.5.19 answers a temporary Antigravity conversation (src/supervisors/window.js open). */
  const AGY_TEMP_NO = 'Antigravity cannot start temporary conversations here (Antigravity CLI 1.5.18 cannot delete conversations; '
    + 'update it to 1.5.19 or later), so nothing was started; tell the user, and open an ordinary conversation only if they want one';
  /* The Codex plugin's copy (build/copies.js), which has the agent's own plan_agent.js beside it. */
  const sup = require(path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', 'supervising.js'));
  const data = tmp('tool-actions-table');
  const relay = path.join(data, 'relay');
  const folder = tmp('tool-actions-folder');
  const windowFile = path.join(tmp('tool-actions-window'), 'window.js');
  fs.writeFileSync(windowFile, WINDOW);
  fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify({ version: 5,
    stewards: { [CX]: { manages: [M, CXM, OTHER], at: 3, title: 'Codex supervisor', names: { [M]: 'Fix the build', [CXM]: 'Port the parser', [OTHER]: 'Docs pass' } },
      [LEAD]: { manages: [OTHER], at: 1, title: 'Release supervisor', names: { [OTHER]: 'Docs pass' } } },
    leads: { [M]: { lead: CX, term: 3, at: 1, why: 'first' }, [CXM]: { lead: CX, term: 2, at: 1, why: 'first' }, [OTHER]: { lead: LEAD, term: 1, at: 1, why: 'first' } },
    tickets: {} }));
  const was = process.env.AGENT_TOWER_SUPERVISORS;
  process.env.AGENT_TOWER_SUPERVISORS = data;
  let n = 0;
  /* The result of `fn(...args)` with the window answering `answer` (none when `answer` is false), and the request it saw. */
  const ask = async (answer, fn, args) => {
    const seenFile = path.join(path.dirname(windowFile), `seen-${++n}.json`);
    const worker = answer === false ? null : new Worker(WINDOW, { eval: true, workerData: { relay, answer, seenFile } });
    const result = fn(...args);
    if (worker) await new Promise((r) => worker.on('exit', r));
    const seen = worker ? JSON.parse(fs.readFileSync(seenFile, 'utf8')) : null;
    try { for (const f of fs.readdirSync(relay)) fs.unlinkSync(path.join(relay, f)); } catch (_) { /* none */ }
    return [result, seen];
  };
  /* The request without what changes each time. */
  const shape = (r) => { if (!r) return r; const o = Object.assign({}, r); delete o.id; delete o.at; delete o.seq; return o; };
  const quick = { wait: 5, claimed_wait: 5 };
  try {
    /* open */
    const [opened, openReq] = await ask({ outcome: 'submitted', reason: '', sessionId: 'Thread9', key: 'codex:Thread9', shown: 'background', ticked: true, agent: 'codex', model: 'gpt-5.1', effort: 'high' },
      sup.request_open, [CX, folder, ' Port the lexer. ', Object.assign({ agent: 'codex', model: 'gpt-5.1', effort: 'high', tab: true }, quick)]);
    eq(shape(openReq), { action: 'open', to: folder, text: 'Port the lexer.', steward: CX, tab: true, agent: 'codex', model: 'gpt-5.1', effort: 'high', caller: CX, via: 'tool',
      call: { tool: 'supervise_open', text: ' Port the lexer. ', folder, temp: false, agent: 'codex', model: 'gpt-5.1', effort: 'high', tab: true } },
    'supervise_open writes an open request with the agent, model, effort and tab, and the call as the tool got it');
    eq([sup.describe(opened, 'open').split('\n'), sup.succeeded(opened, 'open')], [[
      'Opened: a new conversation was started and its first message sent. It is a Codex conversation, started with gpt-5.1, effort high. '
        + "Its tab opened in the background, so the user's window and tab did not change; Agent Tower told the user where it opened, with a Show button. "
        + 'It is now ticked for you in the Supervisor panel. You are its lead supervisor.',
      'Its key: codex:Thread9'], true], 'and says what it started, with what, where its tab is, and its key');
    const refusals = [];
    for (const [why, args] of [['effort', [CX, folder, 'Go.', { effort: 'high' }]], ['agent', [CX, folder, 'Go.', { agent: 'nobody' }]],
      ['show', [CX, folder, 'Go.', { tab: true, show: true }]],
      ['folder', [CX, 'relative', 'Go.', {}]], ['text', [CX, folder, '  ', {}]]]) {
      const [r, seen] = await ask(false, sup.request_open, args);
      refusals.push([why, r.outcome, r.local.check, seen, /^Not done: /.test(sup.describe(r, 'open'))]);
    }
    eq(refusals, [['effort', 'refused', 'effort', null, true], ['agent', 'refused', 'agent', null, true], ['show', 'refused', 'show', null, true],
      ['folder', 'refused', 'folder', null, true], ['text', 'refused', 'text', null, true]],
    'an effort with no model, an agent that is not one of the four, tab with show, a relative folder and no text are refused before anything is written');
    /* A temporary Antigravity conversation is the window's to judge, by the agy it runs: the request goes, and the
       window's refusal comes back with its reason. */
    const [agyTempOpen, agyTempReq] = await ask({ outcome: 'refused', reason: AGY_TEMP_NO }, sup.request_open, [CX, folder, 'Go.', Object.assign({ agent: 'antigravity', temp: true }, quick)]);
    eq([agyTempReq && [agyTempReq.action, agyTempReq.agent, agyTempReq.temp, agyTempReq.call.temp], sup.describe(agyTempOpen, 'open'), sup.succeeded(agyTempOpen, 'open')],
      [['open', 'antigravity', true, true], `Not done: ${AGY_TEMP_NO}.`, false],
      'supervise_open with temp and agent antigravity writes the request, and says the window\'s reason when the agy there is too old');

    /* resume, close, draft */
    const [resumed, resumeReq] = await ask({ outcome: 'submitted', reason: '', opened: true, shown: 'front' }, sup.request_resume, [CX, CXM, '', Object.assign({ show: true }, quick)]);
    const [closed, closeReq] = await ask({ outcome: 'submitted', reason: '' }, sup.request_close, [CX, CXM, Object.assign({ confirmed: true }, quick)]);
    const [drafted, draftReq] = await ask({ outcome: 'drafted', reason: '' }, sup.request_draft, [CX, CXM, '2.1', 'Yes, go on.', quick]);
    eq([shape(resumeReq), shape(closeReq), shape(draftReq)], [
      { action: 'resume', to: CXM, text: '', steward: CX, term: 2, source: 'codex', show: true, caller: CX, via: 'tool', call: { tool: 'supervise_resume', text: '', to: CXM, show: true } },
      { action: 'close', to: CXM, text: '', steward: CX, term: 2, source: 'codex', confirmed: true, caller: CX, via: 'tool', call: { tool: 'supervise_close', text: '', to: CXM, confirmed: true } },
      { action: 'draft', to: CXM, text: 'Yes, go on.', steward: CX, term: 2, row: '2.1', caller: CX, via: 'tool', call: { tool: 'supervise_draft', text: 'Yes, go on.', to: CXM, row: '2.1' } }],
    'supervise_resume, supervise_close and supervise_draft write the requests the script writes, with the call as the tool got it');
    eq([[sup.describe(resumed, 'resume'), sup.succeeded(resumed, 'resume')], [sup.describe(closed, 'close'), sup.succeeded(closed, 'close')], sup.succeeded(drafted, 'draft')],
      [['Opened: the conversation was opened in a VS Code window. Its tab opened in front, and its window was brought to the front.', true],
        ["Closed: the conversation's tab was closed; it is not deleted and can be opened again from the session list.", true], true], 'and each says what was done');
    /* A new conversation started whose first message did not go, a resume whose message did not go, a close of one with no tab. */
    const answered = { local: { answered: true } };
    const unsent = Object.assign({ outcome: 'notReceived', reason: 'it waits for the user to approve a command', opened: true, sessionId: 'Thread7', key: 'codex:Thread7', shown: 'none', ticked: true }, answered);
    const unsentResume = Object.assign({ outcome: 'notReceived', reason: 'it is waiting for the user', opened: true, shown: 'none' }, answered);
    const closedUntabbed = Object.assign({ outcome: 'submitted', reason: 'it had no tab open; it is a temporary conversation, so its countdown has started, and it is deleted in 10 minutes unless a window opens it first' }, answered);
    eq([[sup.describe(unsent, 'open').split('\n'), sup.succeeded(unsent, 'open')], [sup.describe(unsentResume, 'resume'), sup.succeeded(unsentResume, 'resume')],
      [sup.describe(closedUntabbed, 'close'), sup.succeeded(closedUntabbed, 'close')]],
    [[['Opened a new conversation with no tab, but the message was not sent: it waits for the user to approve a command. It is now ticked for you in the Supervisor panel. You are its lead supervisor.',
      'Its key: codex:Thread7'], false],
    ['Opened with no tab, but the message was not sent: it is waiting for the user.', false],
    ['Closed: it had no tab open; it is a temporary conversation, so its countdown has started, and it is deleted in 10 minutes unless a window opens it first.', true]],
    'one started whose first message did not go says it was opened, with its key, so that it is resumed rather than opened again; a resume\'s says the message was not sent; a close of one with no tab says what it did');
    {
      const [there] = await ask({ outcome: 'drafted', reason: '', where: 'conversation' }, sup.request_draft, [CX, CXM, '2.1', 'Yes, go on.', quick]);
      const [elsewhere] = await ask({ outcome: 'drafted', reason: '', where: 'other' }, sup.request_draft, [CX, CXM, '2.1', 'Yes, go on.', quick]);
      const [here] = await ask({ outcome: 'drafted', reason: '', where: 'steward' }, sup.request_draft, [CX, CXM, '2.1', 'Yes, go on.', quick]);
      eq([/in the VS Code window that shows that conversation, since no VS Code window shows you\./.test(sup.describe(there, 'draft')), sup.succeeded(there, 'draft'),
        /in a VS Code window that shows neither you nor that conversation/.test(sup.describe(elsewhere, 'draft')), / in the VS Code window that shows you\./.test(sup.describe(here, 'draft'))],
      [true, true, true, true], 'supervise_draft says which window took the draft when the conversation host put it in one that does not show the supervisor');
    }
    const [observed, none1] = await ask(false, sup.request_close, [CX, OTHER, {}]);
    const [badRow, none2] = await ask(false, sup.request_draft, [CX, CXM, 'two', 'Yes.', {}]);
    eq([observed.outcome, /is led by "Release supervisor" .*; you observe it\. To act on it, call supervise_take_lead/.test(observed.reason), none1, badRow.outcome, badRow.local.check, none2],
      ['refused', true, null, 'refused', 'row', null], 'a conversation another supervisor leads, and a row that is not a row number, are refused before anything is written');

    /* archive */
    const [archived, archiveReq] = await ask({ outcome: 'submitted', reason: '', results: [{ sessionId: M, outcome: 'archived', reason: '', title: 'Fix the build' }] },
      sup.request_archive, [CX, `${M}  ${OTHER}`, quick]);
    eq(shape(archiveReq), { action: 'archive', to: M, text: '', steward: CX, ids: [M], named: [M, OTHER], terms: { [M]: 3 }, term: 3, caller: CX, via: 'tool',
      call: { tool: 'supervise_archive', text: '', ids: `${M}  ${OTHER}` } }, 'supervise_archive writes the ones it leads, and the call names them as given');
    eq([sup.describe(archived, 'archive').split('\n'), sup.succeeded(archived, 'archive')], [[`Archived: "Fix the build" (${M}).`,
      `Not archived: "Docs pass" (${OTHER}): "Docs pass" is led by "Release supervisor" (${LEAD}); you observe it. To act on it, call supervise_take_lead with key ${OTHER} and ask true.`], false],
    'a line for each, and not all were archived');
    /* The same call, with the one it leads answered as archived already and no other named. */
    const already = Object.assign({}, archived, { results: [{ sessionId: M, outcome: 'archived', reason: 'it is in Archived sessions already', title: 'Fix the build' }],
      local: Object.assign({}, archived.local, { skipped: [] }) });
    eq([sup.describe(already, 'archive'), sup.succeeded(already, 'archive')], [`Archived: "Fix the build" (${M}): it is in Archived sessions already.`, true],
      'one archived already is said to be archived, and that it was already, and the call succeeds');

    /* transfer */
    const [moved, moveReq] = await ask({ outcome: 'submitted', reason: '', results: [{ key: CXM, title: 'Port the parser', outcome: 'moved', reason: '' }], targetLine: 'It leads it.' },
      sup.request_transfer, [CX, T, CXM, quick]);
    eq(shape(moveReq), { action: 'transfer', to: T, text: '', steward: CX, ids: [CXM], named: [CXM], saidAt: 0, terms: { [CXM]: 2 }, caller: CX, via: 'tool',
      call: { tool: 'supervise_transfer', text: '', to: T, ids: CXM, auto: false } }, 'supervise_transfer writes a move to a Claude Code conversation');
    eq([sup.describe(moved, 'transfer').split('\n'), sup.succeeded(moved, 'transfer')], [[`Moved: "Port the parser" (${CXM}).`, 'It leads it.'], true], 'and says what moved');
    const AGT = 'antigravity:64ab-Other9';
    const [toAgent, agentReq] = await ask({ outcome: 'submitted', reason: '', results: [{ key: CXM, title: 'Port the parser', outcome: 'moved', reason: '' }], targetLine: 'It leads it.' },
      sup.request_transfer, [CX, AGT, CXM, quick]);
    eq([sup.succeeded(toAgent, 'transfer'), agentReq && agentReq.to, agentReq && agentReq.call], [true, AGT, { tool: 'supervise_transfer', text: '', to: AGT, ids: CXM, auto: false }],
      'supervise_transfer writes a move to another agent\'s conversation as to a Claude Code one');
    const [toUnknown, none3] = await ask(false, sup.request_transfer, [CX, 'gemini-cli:Other', CXM, {}]);
    const [autoNoReason, none4] = await ask(false, sup.request_transfer, [CX, T, CXM, { auto: true }]);
    eq([toUnknown.local.check, sup.describe(toUnknown, 'transfer'), none3, autoNoReason.local.check, none4],
      ['to', 'Not done: a gemini-cli conversation cannot be a supervisor.', null, 'text', null],
      'a move to a conversation of a source no supervisor can be, or with auto and no reason, is refused before anything is written');

    /* steward-relay.js --open with --agent, --model and --effort, run as a Claude Code supervisor runs it. */
    const script = path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'steward-relay.js');
    const env = { ...process.env, CLAUDE_CODE_SESSION_ID: LEAD };
    const command = async (answer, args) => {
      const seenFile = path.join(path.dirname(windowFile), `seen-${++n}.json`);
      const worker = answer === false ? null : new Worker(WINDOW, { eval: true, workerData: { relay, answer, seenFile } });
      /* A here-document reaches the script as a file, not as the socket Node gives a child for `input`, which it does
         not read. */
      const inputFile = path.join(path.dirname(windowFile), `input-${n}.txt`);
      fs.writeFileSync(inputFile, 'Port the lexer.\n');
      const fd = fs.openSync(inputFile, 'r');
      let r;
      try { r = cp.spawnSync(process.execPath, [script, ...args], { stdio: [fd, 'pipe', 'pipe'], env, encoding: 'utf8', timeout: 120000 }); } finally { fs.closeSync(fd); }
      if (worker) await new Promise((res) => worker.on('exit', res));
      const seen = worker ? JSON.parse(fs.readFileSync(seenFile, 'utf8')) : null;
      try { for (const f of fs.readdirSync(relay)) fs.unlinkSync(path.join(relay, f)); } catch (_) { /* none */ }
      return [r.status, (r.stdout || '').trim(), seen];
    };
    const named = ['--open', folder, '--agent', 'codex', '--model', 'gpt-5.1', '--effort', 'high', '--tab'];
    const [code, out, req] = await command({ outcome: 'submitted', reason: '', sessionId: 'Thread9', key: 'codex:Thread9', shown: 'background', ticked: true,
      agent: 'codex', model: 'gpt-5.1', effort: 'high' }, named);
    const { relayRequest } = require(path.join(root, 'chat', 'src', 'host', 'shell-calls.js'));
    eq([code, req && [req.action, req.to, req.agent, req.model, req.effort, req.tab], req && req.call,
      relayRequest(named, 'Port the lexer.\n').fields], [0, ['open', folder, 'codex', 'gpt-5.1', 'high', true],
      { tool: 'steward-relay.js', text: 'Port the lexer.', folder, temp: false, agent: 'codex', model: 'gpt-5.1', effort: 'high', tab: true },
      { folder, temp: false, agent: 'codex', model: 'gpt-5.1', effort: 'high', tab: true }],
    '--open writes the agent, model and effort it names into the request and its call, as its command line reads back');
    eq(out.split('\n'), ['Opened: a new conversation was started and its first message sent. It is a Codex conversation, started with gpt-5.1, effort high. '
      + "Its tab opened in the background, so the user's window and tab did not change; Agent Tower told the user where it opened, with a Show button. "
      + 'It is now ticked for you in the Supervisor panel. You are its lead supervisor.', 'Its key: codex:Thread9'],
    'and says what it started with, and the new conversation\'s key');
    const choices = 'Codex cannot start a conversation with gpt-9; it can start with: GPT-5.1 (gpt-5.1; low/medium/high)';
    const refusedOut = await command({ outcome: 'refused', reason: choices }, ['--open', folder, '--agent', 'codex', '--model', 'gpt-9']);
    const effortOnly = await command(false, ['--open', folder, '--effort', 'high']);
    const agyTemp = await command({ outcome: 'refused', reason: AGY_TEMP_NO }, ['--open', folder, '--agent', 'antigravity', '--temp']);
    const noValue = await command(false, ['--open', folder, '--model']);
    const elsewhere = await command(false, ['--close', M, '--agent', 'codex']);
    eq([refusedOut.slice(0, 2), effortOnly.slice(0, 2), noValue[0], elsewhere[0], [effortOnly[2], noValue[2], elsewhere[2]]],
      [[1, `Not done: ${choices}`], [1, 'Not done: --effort needs --model: the efforts depend on the model.'], 2, 2, [null, null, null]],
    'a model the agent does not list is Not done with the choices; an effort alone, --model with no value and --agent without --open write nothing');
    eq([agyTemp[0], agyTemp[1], agyTemp[2] && [agyTemp[2].agent, agyTemp[2].temp]], [1, `Not done: ${AGY_TEMP_NO}`, ['antigravity', true]],
      '--open --agent antigravity --temp writes the request, and prints the window\'s reason when the agy there is too old');
  } finally {
    if (was === undefined) delete process.env.AGENT_TOWER_SUPERVISORS; else process.env.AGENT_TOWER_SUPERVISORS = was;
  }
};
