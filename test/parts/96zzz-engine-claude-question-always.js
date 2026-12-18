// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The second answer of a Claude Code question's card, "Yes, and don't ask again" under Submit answer, which the Claude
 * Code panel offers on its question card under the same terms as on a permission request's card: only when the
 * program's request suggests something to keep (permission_suggestions) and does not ask to leave that answer out. The
 * question event then carries a `grant` (src/engines/claude/conversation.js askPermission, mapper.js grantOffer), the
 * page's question item keeps it (chat/src/ui/view-model.js), the host passes the answer on with whatever answers were
 * given so far, even none (chat/src/ui/chat-panel.js answerQuestion), and the program gets the answer the panel's card
 * gives: allow, the call's input with the answers (or as it was, with none), and the suggestions as the permission
 * updates, without a switch of mode when rules are suggested and kept where the card says. The program is a stand-in in
 * this process, with made-up ids.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = 'a1a1a1a1-0000-4000-8000-0000000000a1';

/* A spawn that starts a stand-in program in this process; `script(api)` runs once per start: api.next(pred) resolves
   with the next message from the conversation that `pred` accepts, api.out(msg) writes a line to the conversation. A
   control request the script does not take is answered with success. */
function scripted(script) {
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51001;
    const seen = [], waiting = [];
    const api = {
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const answer = (id, response) => api.out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') { answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub) answer(m.request_id, {});
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    Promise.resolve().then(() => script(api, args)).catch(() => {});
    return c;
  };
  return { spawn };
}

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { ChatPanel } = require(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  const questions = [
    { question: 'Which file name?', header: 'Name', multiSelect: false, options: [{ label: 'notes.txt', description: 'Plain notes' }, { label: 'todo.txt', description: 'A list of tasks' }] },
  ];
  /* What the stand-in claude program suggests keeping for a request whose suggestion names no rule
     (test/vscode/chat/helper/claude-stand-in.js UNNAMED), and a suggestion that names the tool and a switch of mode
     beside it. */
  const UNNAMED = [{ type: 'addRules', rules: [], behavior: 'allow', destination: 'session' }];
  const NAMED = [{ type: 'addRules', rules: [{ toolName: 'AskUserQuestion' }], behavior: 'allow', destination: 'localSettings' },
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' }];

  const config = tmp('claude-qa-always-config');
  const cwd = tmp('claude-qa-always-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  /* One turn whose only call is AskUserQuestion, its request carrying `extra` (permission_suggestions and the like),
     answered with `answer`: its events and the response the program was given. */
  const askTurn = async (extra, answer) => {
    let response = null;
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-a1', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-a1', name: 'AskUserQuestion', input: { questions } }] }, parent_tool_use_id: null, session_id: SID });
      api.out({ type: 'control_request', request_id: 'cr-a1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions }, tool_use_id: 'tu-a1', ...extra } });
      const got = await api.next((x) => x.type === 'control_response' && x.response.request_id === 'cr-a1');
      response = got.response.response;
      api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-a1', content: 'answered' }] }, parent_tool_use_id: null, session_id: SID });
      api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    });
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => { evs.push(ev); if (ev.type === 'question') c.respondQuestion(ev.requestId, answer); });
    await withTimeout(c.send('Go.'), 10000, 'the question turn');
    c.dispose();
    const question = evs.find((e) => e.type === 'question');
    return { evs, response, grant: question && 'grant' in question ? question.grant : undefined };
  };
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => Date.parse('2026-12-15T12:00:00.000Z'));
  const itemOf = (evs) => page(evs).items.find((it) => it.kind === 'question');
  const picked = { q0: 'todo.txt', q0_custom: '' };
  const answered = { questions, answers: { 'Which file name?': 'todo.txt' } };

  /* ---------- the stand-in's suggestion: the card's second answer names nothing ---------- */
  {
    const r = await askTurn({ permission_suggestions: UNNAMED }, { action: 'accept', content: picked, always: true });
    eq(r.grant, {}, 'a question whose request suggests a permission carries a grant; the grant is empty when the suggestion names nothing');
    const q = itemOf(r.evs);
    eq(q && q.grant, {}, 'and the page\'s question item keeps it, for the card to draw its second answer');
    eq(r.response, { behavior: 'allow', updatedInput: answered, updatedPermissions: UNNAMED },
      'the second answer tells the program what the panel\'s card does: allow, the input with the answers, the suggestions as the updates');
  }
  {
    const r = await askTurn({ permission_suggestions: UNNAMED }, { action: 'accept', content: {}, always: true });
    eq(r.response, { behavior: 'allow', updatedInput: { questions }, updatedPermissions: UNNAMED },
      'with no answer given it allows the call with its input as it was, as the panel\'s card does');
  }
  {
    const r = await askTurn({ permission_suggestions: UNNAMED }, { action: 'accept', content: picked });
    eq(r.response, { behavior: 'allow', updatedInput: answered }, 'Submit answer on the same card keeps nothing');
  }

  /* ---------- a suggestion that names rules: no switch of mode, kept where the card says ---------- */
  {
    const r = await askTurn({ permission_suggestions: NAMED }, { action: 'accept', content: picked, always: true, destination: 'userSettings' });
    eq([r.grant && r.grant.allowSession && r.grant.allowSession.label, r.grant && (r.grant.places || []).map((p) => p.destination)],
      ['AskUserQuestion for this project (just you)', ['localSettings', 'userSettings', 'projectSettings', 'session']],
      'a grant that names rules says what it allows and the places it may be kept in, as a request\'s does');
    eq(r.response, { behavior: 'allow', updatedInput: answered,
      updatedPermissions: [{ type: 'addRules', rules: [{ toolName: 'AskUserQuestion' }], behavior: 'allow', destination: 'userSettings' }] },
    'its rules go where the card says, without the switch of mode beside them, as the panel\'s card sends them');
  }
  {
    const r = await askTurn({ permission_suggestions: NAMED }, { action: 'accept', content: picked, always: true });
    eq(r.response.updatedPermissions, [{ type: 'addRules', rules: [{ toolName: 'AskUserQuestion' }], behavior: 'allow', destination: 'localSettings' }],
      'with no place named its rules go where the request suggests');
  }

  /* ---------- no second answer ---------- */
  {
    const r = await askTurn({}, { action: 'accept', content: picked, always: true });
    eq([r.grant, 'grant' in (itemOf(r.evs) || {})], [undefined, false],
      'a request with no suggestion, as Claude Code sends for its questions, carries no grant and its card no second answer');
    eq(r.response, { behavior: 'allow', updatedInput: answered }, 'a reply that asks to keep something anyway keeps no permission');
  }
  {
    const r = await askTurn({ permission_suggestions: UNNAMED, suppress_always_allow_rule: true }, { action: 'accept', content: picked });
    eq(r.grant, undefined, 'a request that asks to leave the second answer out carries no grant either');
  }

  /* ---------- the host passes the page's answer on ---------- */
  {
    const item = itemOf((await askTurn({ permission_suggestions: UNNAMED }, { action: 'cancel' })).evs);
    const open = { ...item, decision: null };
    const told = [];
    const posted = [];
    const panel = (it) => ({
      state: { items: [it] },
      conversation: { engine: 'claude', respondQuestion: (id, a) => { told.push([id, a]); return true; } },
      post: (m) => posted.push(m), dispatch: () => {}, showError: () => {},
    });
    const ask = (it, msg) => ChatPanel.prototype.answerQuestion.call(panel(it), { type: 'question', requestId: it.requestId, action: 'accept', ...msg });
    ask(open, { values: {}, always: true, destination: 'session' });
    ask(open, { values: { q0: 'todo.txt' }, always: true, destination: 'elsewhere' });
    ask(open, { values: {} });
    const { grant, ...plain } = open;
    ask(plain, { values: {}, always: true });
    await new Promise((r) => setTimeout(r, 20));
    eq(told.map(([, a]) => a), [{ action: 'accept', content: {}, always: true, destination: 'session' }, { action: 'accept', content: { q0: 'todo.txt' }, always: true }],
      'the second answer is passed on with whatever answers were given so far, even none, and with `destination` only when it is one of the places (\'session\' here, not \'elsewhere\')');
    eq(posted.map((m) => m.type), ['questionErrors', 'questionErrors'],
      'Submit answer with a question left unanswered still lists what is missing, and so does the second answer on a question that does not offer it');
  }
};
