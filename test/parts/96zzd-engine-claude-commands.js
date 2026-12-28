// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The slash commands of a Claude Code conversation that Claude Code's panel runs itself, and what goes with a message,
 * as the panel has them: a file sent with a message is mentioned as the panel writes a mention, quoted where the path
 * has a space (conversation.js contentOf); /effort <level> leaves the effort option at the level the program then
 * applies, and a turn ends with the effort the transcript says its last reply was sent with, perTurnEffort first, as
 * the replay reads it too (history.js); the commands the page's host runs (chat/src/host/claude-extras.js) with their
 * aliases, /tasks, the bare /model, /effort, /context and /output-style, /plan, /sandbox exclude, /tags and the Output
 * styles dialog; and the plugin update and options of the command line (plugin-ops.js). The messages are shaped like
 * those of Claude Code 2.1.346 run with stream-json, with made-up ids; the program is a stand-in in this process.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';

/*
 * A spawn that starts a stand-in program in this process. It answers initialize (with `commands`, its output styles and
 * their folder), get_settings (with the effort it applies and the output style), get_plan, get_spend_tags (an error
 * while `tags` is false), set_spend_tags, update_settings and reload_output_styles, and keeps what it was asked in
 * `asked`. `/effort <level>` sets the effort it applies, as the program's own command does; any other message is a
 * turn that replies "ok", whose reply it first writes to the transcript in `configDir` with `transcriptEffort`. Its
 * system init message and its results say `fast.init` and `fast.result` as their fast_mode_state, when given.
 */
function stand({ configDir, cwd, commands = [], transcriptEffort = null, tags = false, plan = null, fast = {} }) {
  const asked = [];
  let effort = 'medium';
  let style = '';
  let styles = ['default', 'Concise'];
  let seq = 0;
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + seq;
    const at = args.indexOf('--session-id');
    const sid = at >= 0 ? args[at + 1] : (args[args.indexOf('--resume') + 1] || SID);
    if (args.includes('--effort')) effort = args[args.indexOf('--effort') + 1];
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const fail = (id, error) => out({ type: 'control_response', response: { subtype: 'error', request_id: id, error } });
    const transcript = path.join(configDir, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${sid}.jsonl`);
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub) asked.push(m.request);
        if (sub === 'initialize') {
          answer(m.request_id, { commands, models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsEffort: true }], current_permission_mode: 'default',
            available_output_styles: styles, user_output_styles_dir: path.join(configDir, 'output-styles'), output_style: 'default' });
        } else if (sub === 'get_settings') answer(m.request_id, { applied: { model: 'claude-fake-1', effort }, effective: style ? { outputStyle: style } : {} });
        else if (sub === 'get_plan') answer(m.request_id, plan || { exists: false });
        else if (sub === 'get_spend_tags') { if (tags) answer(m.request_id, { keys: [{ key_id: 'k1', name: 'team' }], can_clear: true }); else fail(m.request_id, 'get_spend_tags: this session does not offer tags'); }
        else if (sub === 'update_settings') { style = m.request.settings.outputStyle; answer(m.request_id, {}); }
        else if (sub === 'reload_output_styles') { styles = [...styles, 'Mine']; answer(m.request_id, { available_output_styles: styles }); }
        else if (sub) answer(m.request_id, {});
        else if (m.type === 'user') {
          const text = m.message.content.map((b) => b.text || '').join('');
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: sid });
          out({ type: 'system', subtype: 'init', session_id: sid, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd, ...(fast.init ? { fast_mode_state: fast.init } : {}) });
          const typed = /^\/effort\s+(\S+)/.exec(text);
          if (typed) {
            const word = typed[1];
            if (['low', 'medium', 'high', 'xhigh', 'max'].includes(word)) effort = word;
            else if (word === 'auto') effort = 'medium';
            out({ type: 'assistant', uuid: `syn-${++seq}`, message: { model: '<synthetic>', id: `s-${seq}`, role: 'assistant', content: [{ type: 'text', text: `Set effort level to ${word} (this session only)` }] }, parent_tool_use_id: null, session_id: sid });
            out({ type: 'user', message: { role: 'user', content: `<command-name>/effort</command-name>\n<command-args>${word}</command-args>` }, session_id: sid, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
            out({ type: 'result', subtype: 'success', is_error: false, result: 'Set', session_id: sid });
            continue;
          }
          out({ type: 'user', message: m.message, session_id: sid, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
          const reply = `0a1b2c3d-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
          if (transcriptEffort) {
            fs.mkdirSync(path.dirname(transcript), { recursive: true });
            const rec = { type: 'assistant', uuid: reply, isSidechain: false, message: { model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, ...transcriptEffort };
            fs.appendFileSync(transcript, `${JSON.stringify({ type: 'user', uuid: m.uuid, message: m.message })}\n${JSON.stringify(rec)}\n`);
          }
          out({ type: 'assistant', uuid: reply, message: { model: 'claude-fake-1', id: `m-${seq}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: sid });
          out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: sid, ...(fast.result ? { fast_mode_state: fast.result } : {}) });
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    return c;
  };
  return { spawn, asked };
}

module.exports = async ({ eq, bad, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
  const ops = require(path.join(root, 'src', 'engines', 'claude', 'plugin-ops.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

  /* ---------- a file sent with a message is mentioned as Claude Code's panel mentions it ---------- */
  {
    const textOf = (p) => C.contentOf('Look.', { files: [{ path: p, name: path.basename(p) }] }).blocks[0].text;
    eq(['/w/a.js', '/w/My File.txt', '/w/src/', 'C:\\w\\a.js', '/w/end.', '/w/a"b.txt', '/w/a#1.txt', '/w/x @y.txt'].map(textOf), [
      'Look.\n\n@/w/a.js', 'Look.\n\n@"/w/My File.txt"', 'Look.\n\n@"/w/src/"', 'Look.\n\n@"C:\\w\\a.js"', 'Look.\n\n@"/w/end."',
      'Look.\n\n/w/a"b.txt', 'Look.\n\n/w/a#1.txt', 'Look.\n\n/w/x @y.txt',
    ], 'a path the program reads to its end goes as @<path>, one with a space, a colon, a trailing folder slash or a last non-word character as @"<path>", and one no mention can name as its path alone');
  }

  const config = tmp('claude-commands-config');
  const cwd = tmp('claude-commands-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const conversation = (fake, more = {}) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...more });
  const effortShown = (c) => (c.options().find((o) => o.id === 'effort') || {}).value;
  const settleUntil = async (fn, ms = 2000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await settle(10); return fn(); };

  /* ---------- /effort <level> leaves the effort option at the level the program applies ---------- */
  {
    const fake = stand({ configDir: config, cwd });
    const told = [];
    const c = conversation(fake, { effort: 'high', onEffortCommand: (e) => told.push(e) });
    await withTimeout(c.send('Hello.'), 5000, 'the first message');
    eq(effortShown(c), 'high', 'the level chosen here shows before the command');
    await withTimeout(c.send('/effort low'), 5000, '/effort low');
    eq(await settleUntil(() => effortShown(c) === 'low'), true, 'after /effort low the effort option shows low, the level the program then applies');
    await withTimeout(c.send('/effort auto'), 5000, '/effort auto');
    await settleUntil(() => told.length === 2);
    eq([effortShown(c), told], ['medium', ['low', '']], 'after /effort auto none is chosen here and the program\'s own shows; each change is told to onEffortCommand');
    await withTimeout(c.send('/effort bogus'), 5000, '/effort bogus');
    await settle(60);
    eq([effortShown(c), told.length], ['medium', 2], 'a word the program does not take changes nothing');
    c.dispose();
  }

  /* ---------- a turn ends with the effort the transcript says its last reply was sent with ---------- */
  {
    const fake = stand({ configDir: config, cwd, transcriptEffort: { effort: 'high', perTurnEffort: 'low' } });
    const c = conversation(fake, { effort: 'high' });
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.send('Think.'), 5000, 'the message');
    const start = evs.find((e) => e.type === 'turnStart');
    const end = evs.find((e) => e.type === 'turnEnd');
    eq([start && start.effort, end && end.effort], ['high', 'low'], 'the turn began at the level chosen here and ends with the perTurnEffort its reply was sent with');
    c.dispose();
    const fake2 = stand({ configDir: config, cwd });
    const c2 = conversation(fake2, { effort: 'high' });
    const evs2 = [];
    c2.on((ev) => evs2.push(ev));
    await withTimeout(c2.send('Think.'), 5000, 'the message');
    eq((evs2.find((e) => e.type === 'turnEnd') || {}).effort, undefined, 'without a record of the reply the turn ends naming none');
    c2.dispose();
  }

  /* ---------- a reply's figures say when it was made in fast mode ---------- */
  {
    const fastOf = async (fast) => {
      const c = conversation(stand({ configDir: config, cwd, fast }));
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.send('Go.'), 5000, 'the message');
      await withTimeout(c.send('Again.'), 5000, 'the second message');
      c.dispose();
      return evs.filter((e) => e.type === 'usage').map((e) => e.fast === true);
    };
    eq(await fastOf({ init: 'on' }), [true, true], 'with fast mode on, as the program\'s init says, each reply\'s usage event says fast');
    eq(await fastOf({ init: 'off' }), [false, false], 'with it off they do not');
    eq(await fastOf({}), [false, false], 'nor when the program does not say');
    eq(await fastOf({ init: 'on', result: 'off' }), [false, false], 'the state a result says counts for the reply it ends');
    eq(await fastOf({ init: 'off', result: 'cooldown' }), [true, true], 'cooldown counting as on');
    const dir = tmp('claude-commands-fast');
    const file = path.join(dir, `${SID}.jsonl`);
    const row = (uuid, speed) => ({ type: 'assistant', uuid, timestamp: '2026-12-14T08:00:02.000Z', message: { model: 'claude-fake-1', id: `m-${uuid}`, role: 'assistant', stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'Done.' }], usage: { input_tokens: 5, output_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, speed } } });
    const user = (uuid) => ({ type: 'user', uuid, timestamp: '2026-12-14T08:00:01.000Z', message: { role: 'user', content: 'Go.' } });
    fs.writeFileSync(file, [user('44444444-4444-4444-8444-444444444444'), row('55555555-5555-4555-8555-555555555555', 'fast')].map((r) => JSON.stringify(r)).join('\n') + '\n');
    eq((await H.historyOf(file)).filter((e) => e.type === 'usage' && e.contextUsed > 0).map((e) => e.fast === true), [true], 'a replayed reply whose call ran at fast speed says fast');
    fs.writeFileSync(file, [user('44444444-4444-4444-8444-444444444444'), row('55555555-5555-4555-8555-555555555555', 'standard')].map((r) => JSON.stringify(r)).join('\n') + '\n');
    eq((await H.historyOf(file)).filter((e) => e.type === 'usage' && e.contextUsed > 0).map((e) => 'fast' in e), [false], 'one at standard speed does not');
  }

  /* ---------- the replay and the reading of one reply take perTurnEffort first ---------- */
  {
    eq([H.effortOfRecord({ effort: 'high', perTurnEffort: 'low' }), H.effortOfRecord({ effort: 'xhigh', perTurnEffort: null }), H.effortOfRecord({}), H.effortOfRecord(null)],
      ['low', 'xhigh', '', ''], 'a record\'s effort is its perTurnEffort, else its effort');
    const dir = tmp('claude-commands-replay');
    const file = path.join(dir, `${SID}.jsonl`);
    const at = (s) => `2026-12-14T08:00:${String(s).padStart(2, '0')}.000Z`;
    const rows = [
      { type: 'user', uuid: '11111111-1111-4111-8111-111111111111', timestamp: at(1), message: { role: 'user', content: 'One.' } },
      { type: 'assistant', uuid: '22222222-2222-4222-8222-222222222222', timestamp: at(2), effort: 'high', perTurnEffort: null, message: { model: 'claude-fake-1', role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'text', text: 'Looking.' }] } },
      { type: 'assistant', uuid: '33333333-3333-4333-8333-333333333333', timestamp: at(3), effort: 'high', perTurnEffort: 'low', message: { model: 'claude-fake-1', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] } },
    ];
    fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    const replay = await H.historyOf(file);
    eq(replay.filter((e) => e.type === 'turnStart').map((e) => e.effort), ['low'], 'a replayed turn names the effort its last reply was sent with, perTurnEffort first');
    eq([H.replyEffortOf(file, '33333333-3333-4333-8333-333333333333'), H.replyEffortOf(file, '22222222-2222-4222-8222-222222222222'), H.replyEffortOf(file, '11111111-1111-4111-8111-111111111111'), H.replyEffortOf(file, 'nope')],
      ['low', 'high', '', ''], 'one reply\'s effort is read from the end of the transcript; a user record or an unknown uuid names none');
    const tail = Buffer.byteLength(`${JSON.stringify(rows[2])}\n`) + 10;
    eq([H.replyEffortOf(file, '33333333-3333-4333-8333-333333333333', tail), H.replyEffortOf(file, '22222222-2222-4222-8222-222222222222', tail)], ['low', ''],
      'a record before the part read, or cut by it, names none');
    eq(H.replyEffortOf(path.join(dir, 'missing.jsonl'), '33333333-3333-4333-8333-333333333333'), '', 'a missing transcript names none');
  }

  /* ---------- what the panel's own commands ask the program ---------- */
  {
    const fake = stand({ configDir: config, cwd, tags: false, plan: { exists: true, content: '# Plan\n', path: '/plans/p.md' } });
    const c = conversation(fake);
    eq(await c.readPlan(), { exists: true, content: '# Plan\n', path: '/plans/p.md' }, 'readPlan starts the program and gives its plan');
    let tagsError = '';
    try { await c.spendTags(); } catch (e) { tagsError = e.message; }
    eq(tagsError, 'get_spend_tags: this session does not offer tags', 'a session that offers no tags rejects with the program\'s words');
    await c.spendTags({ search: 'pla', keys: [{ key_id: 'k1', name: 'team', extra: 1 }, { nope: 1 }] }).catch(() => null);
    await c.spendTags({ owed: true }).catch(() => null);
    eq(await c.setSpendTags('k1:v1'), true, 'setSpendTags resolves once the program took it');
    await c.setSpendTags('');
    const asked = (sub) => fake.asked.filter((r) => r.subtype === sub).map(({ subtype, ...r }) => r);
    eq(asked('get_spend_tags'), [{}, { search: 'pla', keys: [{ key_id: 'k1', name: 'team' }] }, { owed: true }], 'get_spend_tags is asked as the panel asks it');
    eq(asked('set_spend_tags'), [{ spend_tags: 'k1:v1' }, { spend_tags: null }], 'set_spend_tags sends the wire form, and null to clear');
    eq(await c.outputStyles(), { outputStyle: '', availableStyles: ['default', 'Concise'], userDir: path.join(config, 'output-styles') },
      'the output styles are the program\'s list, the style the settings name and the user\'s folder the program named');
    eq((await c.setOutputStyle('Concise')).outputStyle, 'Concise', 'a style picked is written to the local settings and read back');
    eq(asked('update_settings'), [{ source: 'localSettings', settings: { outputStyle: 'Concise' } }], 'as the panel writes it');
    eq(await c.reloadOutputStyles(), ['default', 'Concise', 'Mine'], 'reloading gives the styles the program then offers');
    eq((await c.outputStyles()).availableStyles, ['default', 'Concise', 'Mine'], 'and they are the list from then on');
    c.dispose();
  }

  /* ---------- the host's commands ---------- */
  const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const hostOf = ({ conv = {}, program = [], mode = 'default', passesWords = true, send, engine } = {}) => {
    const vscode = createFakeVscode();
    vscode.rec.shown = [];
    vscode.window.showTextDocument = async (d, o) => { vscode.rec.shown.push([d && d.fsPath ? d.fsPath : d && d.content !== undefined ? `untitled:${d.content}` : String(d), o]); return {}; };
    vscode.workspace.openTextDocument = async (o) => ({ content: o.content, language: o.language });
    const calls = [];
    const c = {
      id: 'conv-x', engine: 'claude', cwd: conv.cwd || '/w',
      readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null,
      commands: () => program.map((name) => ({ name, description: '' })),
      options: () => [{ id: 'mode', value: mode }],
      ...conv,
    };
    const posted = [];
    const sent = [];
    const x = X.createClaudeExtras({ vscode, conversation: c, engine: () => engine || null, post: (m) => posted.push(m), passesWords,
      ...(send === false ? {} : { send: send || ((t) => { sent.push(t); }) }) });
    return { x, c, posted, sent, calls, vscode, opened: () => posted.filter((m) => m.type === 'claudeOpenDialog').map(({ type, ...m }) => m), notes: () => posted.filter((m) => m.type === 'note').map((m) => m.text) };
  };

  /* Aliases, /tasks, and the bare commands that stand in for the program's only while it lists them. */
  {
    const h = hostOf({ conv: { permissionRulesInfo: async () => ({}) }, program: ['model', 'effort', 'context'] });
    const cmds = h.x.pageCommands();
    eq(cmds.map((c) => [c.name, c.aliases || [], !!c.bare, !!c.args]), [
      ['permissions', ['allowed-tools'], false, false], ['plugin', ['plugins', 'marketplace'], false, true], ['rewind', ['checkpoint', 'undo'], false, false],
      ['tasks', ['bashes'], false, false], ['model', [], true, false], ['effort', [], true, false], ['context', [], true, false], ['terminal', [], false, false],
    ], 'the commands carry the panel\'s aliases; /model, /effort and /context stand in for the program\'s, typed alone; /plugin takes the words after it (/plugin install)');
    eq(cmds.every((c) => c.over === true), true, 'each stands in for the program\'s command of its name');
    eq(cmds.find((c) => c.name === 'tasks').description, "View and manage this session's background work", '/tasks in the panel\'s words');
    eq(['checkpoint', 'undo', 'allowed-tools', 'plugins', 'marketplace', 'bashes', 'rewind', 'nope'].map((n) => h.x.runs(n)), [true, true, true, true, true, true, true, false],
      'an alias runs as its command does');
    for (const n of ['undo', 'allowed-tools', 'marketplace', 'bashes', 'model', 'effort', 'context']) h.x.run(n);
    eq(h.opened(), [{ kind: 'rewind' }, { kind: 'permissions' }, { kind: 'plugins' }, { kind: 'tasks' }, { kind: 'model' }, { kind: 'model', page: 'effort' }, { kind: 'context' }],
      'each opens what the panel opens: /effort the model menu at its effort');
    eq(await h.x.run('model', 'claude-fake-2'), true, 'a bare command with words is sent on');
    eq(h.sent, ['/model claude-fake-2'], 'a bare command typed with words goes to the program as typed');
    eq(hostOf({ program: [] }).x.pageCommands().map((c) => c.name), ['plugin', 'rewind', 'tasks', 'terminal'], 'without the program\'s commands only the ones of the page\'s own stand');
    eq(hostOf({}).x.runs('model'), false, 'and /model is the program\'s');
  }

  /* /plan, as the panel runs it. */
  {
    const modes = [];
    const plan = { exists: false };
    const h = hostOf({ conv: { setOption: async (id, v) => { modes.push([id, v]); }, readPlan: async () => plan } });
    eq(h.x.pageCommands().find((c) => c.name === 'plan'), { name: 'plan', description: 'Turn on plan mode or view the plan', icon: 'checklist', over: true, args: true },
      '/plan takes words where the page hands them over');
    eq(hostOf({ conv: { setOption: async () => {} }, passesWords: false }).x.pageCommands().find((c) => c.name === 'plan').args, undefined, 'and only there');
    await h.x.run('plan', '');
    await h.x.run('plan', 'add a README');
    eq([modes, h.sent, h.notes()], [[['mode', 'plan'], ['mode', 'plan']], ['add a README'], []], 'outside plan mode /plan turns it on, and sends the description');
    const p = hostOf({ mode: 'plan', conv: { setOption: async () => { throw new Error('no'); }, readPlan: async () => plan } });
    await p.x.run('plan', '');
    eq(p.notes(), ['Already in plan mode. No plan written yet.'], 'in plan mode with no plan yet it says so');
    plan.exists = true; plan.content = '# The plan\n'; plan.path = '/plans/the-plan.md';
    await p.x.run('plan', 'open');
    await p.x.run('plan', '');
    eq(p.vscode.rec.shown.map((s) => s[0]), ['/plans/the-plan.md', 'untitled:# The plan\n'], '/plan open shows the plan\'s file, /plan its text');
    await p.x.run('plan', 'also test it');
    eq(p.posted.filter((m) => m.type === 'draft').map((m) => m.text), ['also test it'], 'in plan mode a description stays in the message box');
    const q = hostOf({ conv: { setOption: async () => { throw new Error('refused'); }, readPlan: async () => plan } });
    await q.x.run('plan', 'do it');
    eq([q.notes(), q.sent], [["Couldn't switch to plan mode; not sent: do it"], []], 'a switch that fails says what was not sent');
    const r = hostOf({ conv: { setOption: async () => {} }, send: false });
    await r.x.run('plan', 'draft it');
    eq(r.posted.filter((m) => m.type === 'draft').map((m) => m.text), ['draft it'], 'without a way to send, the description goes back to the box');
  }

  /* /sandbox exclude <pattern>. */
  {
    const edits = [];
    let answer = {};
    const h = hostOf({ conv: { sandboxInfo: async () => ({}), setSandboxSetting: async (e) => { edits.push(e); if (answer instanceof Error) throw answer; return answer; } } });
    eq(h.x.pageCommands().find((c) => c.name === 'sandbox').args, true, '/sandbox takes words');
    h.x.run('sandbox', 'exclude "npm test"');
    await settle();
    answer = { pending: true };
    h.x.run('sandbox', 'exclude docker *');
    await settle();
    answer = { pending: true, unconfirmed: 'timeout' };
    h.x.run('sandbox', "exclude 'make'");
    await settle();
    answer = new Error('locked');
    h.x.run('sandbox', 'exclude rm');
    await settle();
    eq(edits, [{ excludeCommand: 'npm test' }, { excludeCommand: 'docker *' }, { excludeCommand: 'make' }, { excludeCommand: 'rm' }], 'the pattern, without one pair of quotes, is excluded');
    eq(h.notes(), ['Added "npm test" to the excluded commands', 'Added "docker *" to the excluded commands; this session has not picked the change up yet',
      'Claude Code took too long to confirm that "make" was added to the excluded commands; check the Sandbox dialog', 'Couldn\'t exclude "rm": locked'], 'in the panel\'s words');
    h.x.run('sandbox', '');
    h.x.run('sandbox', 'status');
    await settle();
    eq([h.opened(), h.sent], [[{ kind: 'sandbox' }], ['/sandbox status']], 'with no words it opens the dialog, and other words go to the program');
  }

  /* /tags, /output-style and their dialogs. */
  {
    const calls = [];
    const dir = tmp('claude-commands-styles');
    const userDir = path.join(dir, 'user', 'output-styles');
    const conv = {
      cwd: dir,
      spendTags: async (f) => { calls.push(['spendTags', f]); return { keys: [] }; },
      setSpendTags: async (w) => { calls.push(['setSpendTags', w]); return true; },
      outputStyles: async () => ({ outputStyle: '', availableStyles: ['default'], userDir }),
      setOutputStyle: async (n) => { calls.push(['setOutputStyle', n]); return { outputStyle: n }; },
      reloadOutputStyles: async () => { calls.push(['reload']); return ['default', 'Terse']; },
    };
    eq(hostOf({ conv }).x.pageCommands().filter((c) => ['tags', 'output-style'].includes(c.name)).map((c) => [c.name, !!c.bare]), [['output-style', true]],
      'while the program lists neither, /output-style is still offered, as Claude Code\'s panel always offers Output styles, and /tags is not');
    {
      const quiet = hostOf({ conv });
      quiet.x.run('output-style', '');
      eq([quiet.opened(), quiet.sent], [[{ kind: 'outputStyle' }], []], '/output-style typed alone opens the Output styles menu and sends nothing to the program');
      quiet.x.dispose();
    }
    const h = hostOf({ conv, program: ['tags', 'output-style'] });
    eq(h.x.pageCommands().filter((c) => ['tags', 'output-style'].includes(c.name)).map((c) => [c.name, !!c.bare]), [['output-style', true], ['tags', false]], 'both once it does');
    h.x.run('tags');
    h.x.run('output-style');
    eq(h.opened(), [{ kind: 'tags' }, { kind: 'outputStyle' }], 'each opens its dialog');
    h.x.onMessage({ type: 'claudeDialog', kind: 'tags', seq: 3 });
    h.x.onMessage({ type: 'claudeDialog', kind: 'outputStyle', seq: 4 });
    await settle();
    eq(h.posted.filter((m) => m.type === 'claudeDialog').map((m) => [m.kind, m.seq, m.data]), [['tags', 3, { keys: [] }], ['outputStyle', 4, { outputStyle: '', availableStyles: ['default'], userDir }]],
      'the dialogs are filled from the conversation');
    const op = async (m) => { h.x.onMessage({ type: 'claudeOp', seq: 9, ...m }); await settle(60); return h.posted.filter((x) => x.type === 'claudeOpDone').pop(); };
    await op({ kind: 'tagsFind', find: { search: 'pl' } });
    await op({ kind: 'tagsSet', wire: 'k1:v1' });
    await op({ kind: 'outputStyleSet', name: 'Terse' });
    eq(calls, [['spendTags', undefined], ['spendTags', { search: 'pl' }], ['setSpendTags', 'k1:v1'], ['setOutputStyle', 'Terse']], 'the dialog asks for what it first shows, and its changes go to the conversation');
    const draft = { name: 'Terse', description: 'Short answers', instructions: '  Answer in one line.  ', keepCodingInstructions: true };
    const saved = await op({ kind: 'outputStyleCreate', draft, level: 'project' });
    const file = path.join(dir, '.claude', 'output-styles', 'Terse.md');
    eq([saved.ok, saved.data, fs.readFileSync(file, 'utf8')], [true, { kind: 'saved', filePath: file, availableStyles: ['default', 'Terse'] },
      '---\nname: Terse\ndescription: Short answers\nkeep-coding-instructions: true\n---\n\nAnswer in one line.\n'], 'a custom style is saved in the project\'s folder and the program reads the styles again');
    eq((await op({ kind: 'outputStyleCreate', draft, level: 'project' })).data, { kind: 'exists' }, 'a style of that name is kept');
    await op({ kind: 'outputStyleCreate', draft: { ...draft, instructions: 'Two lines.' }, level: 'project', replace: true });
    eq(fs.readFileSync(file, 'utf8').endsWith('\n\nTwo lines.\n'), true, 'unless it is replaced');
    await op({ kind: 'outputStyleCreate', draft: { name: 'Mine', description: 'yes', instructions: 'x' }, level: 'user' });
    eq(fs.readFileSync(path.join(userDir, 'Mine.md'), 'utf8'), '---\nname: Mine\ndescription: "yes"\n---\n\nx\n', 'at the user level in the user\'s folder, a YAML word quoted');
    eq([(await op({ kind: 'outputStyleCreate', draft: { name: 'a/b' }, level: 'user' })).error.message, (await op({ kind: 'outputStyleCreate', draft: { name: 'ok', description: 'x --- y' }, level: 'user' })).error.message,
      (await op({ kind: 'outputStyleCreate', draft: { name: 'ok' }, level: 'team' })).error.message], ['Invalid output style name', 'Invalid output style description', 'Invalid output style level'],
    'a name, a description or a level the panel refuses is refused');
    const linkDir = tmp('claude-commands-linked');
    fs.mkdirSync(path.join(linkDir, 'elsewhere'));
    fs.symlinkSync(path.join(linkDir, 'elsewhere'), path.join(linkDir, '.claude'));
    const l = hostOf({ conv: { ...conv, cwd: linkDir } });
    l.x.onMessage({ type: 'claudeOp', seq: 1, kind: 'outputStyleCreate', draft, level: 'project' });
    await settle(60);
    eq(l.posted.filter((x) => x.type === 'claudeOpDone').pop().error.message, "This project's output styles folder is a link to another location. Save at the User level instead.",
      'a project whose .claude is a link is not written through');
  }

  /* The Plugins dialog's update and options go to the engine. */
  {
    const calls = [];
    const engine = {
      updatePlugin: async (o) => { calls.push(['updatePlugin', o.id, o.scope]); return { needsRestart: true }; },
      pluginOptions: async (o) => { calls.push(['pluginOptions', o.id]); return { options: [] }; },
      savePluginOptions: async (o) => { calls.push(['savePluginOptions', o.id, o.values]); if (o.values.port) throw Object.assign(new Error('not saved'), { refused: { option: 'port', message: 'Not a number' } }); return { saved: ['k'], needsRestart: true }; },
    };
    const h = hostOf({ engine });
    for (const m of [{ kind: 'pluginUpdate', id: 'p@m', scope: 'managed' }, { kind: 'pluginUpdate', id: 'p@m', scope: 'nope' }, { kind: 'pluginOptions', id: 'p@m' },
      { kind: 'pluginOptionsSave', id: 'p@m', values: { k: 'v' } }]) h.x.onMessage({ type: 'claudeOp', seq: 1, ...m });
    await settle(60);
    eq(calls, [['updatePlugin', 'p@m', 'managed'], ['updatePlugin', 'p@m', undefined], ['pluginOptions', 'p@m'], ['savePluginOptions', 'p@m', { k: 'v' }]], 'each with its plugin, an update with its scope when it is one');
    h.x.onMessage({ type: 'claudeOp', seq: 5, kind: 'pluginOptionsSave', id: 'p@m', values: { port: 'x' } });
    await settle(60);
    eq(h.posted.filter((m) => m.type === 'claudeOpDone' && m.seq === 5).map((m) => m.error.refused), [{ option: 'port', message: 'Not a number' }], 'a refused save names the option for the page');
    const none = hostOf({});
    none.x.onMessage({ type: 'claudeOp', seq: 2, kind: 'pluginUpdate', id: 'p@m' });
    await settle(60);
    eq(none.posted.filter((m) => m.type === 'claudeOpDone').map((m) => [m.ok, m.error.code]), [[false, 'unavailable']], 'an engine without them says so, and nothing stops');
  }

  /* ---------- plugin update and options on the command line ---------- */
  {
    const runs = [];
    const launch = (args) => ({ command: '/fake/claude', args, env: { HOME: '/h' } });
    const runWith = (reply) => async (command, args, o) => {
      runs.push({ args, stdin: o.stdin, nonce: o.env.CLAUDE_CODE_RESULT_NONCE });
      return typeof reply === 'function' ? reply(args, o) : reply;
    };
    const line = (fields) => (args, o) => ({ code: 0, stdout: `${JSON.stringify({ command: 'update', plugin: 'p@m', outcome: 'ok', nonce: o.env.CLAUDE_CODE_RESULT_NONCE, ...fields })}\n`, stderr: '' });
    eq(await ops.updatePlugin({ launch, run: runWith(line({ updateOutcome: 'updated' })), cwd: '/w', id: 'p@m', scope: 'user' }), { needsRestart: true, updateOutcome: 'updated' },
      'a plugin brought to a new version needs the program restarted');
    eq(runs[0].args, ['plugin', 'update', '--scope', 'user', '--json', '--', 'p@m'], 'as `claude plugin update --scope <scope> --json -- <id>`');
    eq(await ops.updatePlugin({ launch, run: runWith(line({ updateOutcome: 'skipped', skipReason: 'pinner_blocked' })), cwd: '/w', id: 'p@m' }),
      { needsRestart: false, updateOutcome: 'skipped', skippedBecause: 'pinned' }, 'a skipped one says why');
    eq(await ops.updatePlugin({ launch, run: runWith(line({ updateOutcome: 'up_to_date', refreshFailed: true })), cwd: '/w', id: 'p@m', scope: 'managed' }),
      { needsRestart: false, updateOutcome: 'up_to_date', refreshFailed: true }, 'one already at the latest says when the marketplace could not be checked');
    eq(runs[2].args.slice(2, 4), ['--scope', 'managed'], 'an update may name the managed scope');
    let refusedScope = '';
    try { await ops.updatePlugin({ launch, run: runWith(line({})), cwd: '/w', id: 'p@m', scope: 'team' }); } catch (e) { refusedScope = e.code; }
    eq(refusedScope, 'invalid', 'and no other');
    let failed = null;
    try { await ops.updatePlugin({ launch, run: runWith((a, o) => ({ code: 1, stdout: `${JSON.stringify({ command: 'update', plugin: 'p@m', outcome: 'failed', failureCode: 'not_found', message: 'Plugin "p" not found', nonce: o.env.CLAUDE_CODE_RESULT_NONCE })}\n`, stderr: '' })), cwd: '/w', id: 'p@m' }); } catch (e) { failed = e; }
    eq([failed && failed.message, failed && failed.code], ['Something went wrong while updating this plugin. Try again, or copy the error to see what happened.\nPlugin "p" not found', 'not_found'],
      'a failed update says so in the panel\'s words, then the program\'s');

    runs.length = 0;
    eq(await ops.pluginOptions({ launch, run: runWith({ code: 0, stdout: '{"options":[{"key":"token","set":false}]}\n', stderr: '' }), cwd: '/w', id: 'p@m' }),
      { options: [{ key: 'token', set: false }] }, 'the options are the program\'s JSON');
    eq(runs[0].args, ['plugin', 'configure', '--json', '--', 'p@m'], 'as `claude plugin configure --json -- <id>`');
    let notJson = null;
    try { await ops.pluginOptions({ launch, run: runWith({ code: 0, stdout: 'No installed plugin has the id "p@m".\n', stderr: '' }), cwd: '/w', id: 'p@m' }); } catch (e) { notJson = e; }
    eq(notJson && notJson.message, 'This plugin\'s options couldn\'t be loaded. Try again, or copy the error to see what happened.\nNo installed plugin has the id "p@m".', 'an answer that is not JSON says what the program printed');
    eq(await ops.savePluginOptions({ launch, run: runWith({ code: 0, stdout: '{"saved":["token"]}', stderr: '' }), cwd: '/w', id: 'p@m', values: { token: 'abc' } }),
      { saved: ['token'], needsRestart: true }, 'a save gives the options it changed');
    eq([runs[2].args, runs[2].stdin], [['plugin', 'configure', '--json', '--values-stdin', '--', 'p@m'], '{"token":"abc"}'], 'with the values on the program\'s input');
    eq(await ops.savePluginOptions({ launch, run: runWith({ code: 0, stdout: '{"saved":[]}', stderr: '' }), cwd: '/w', id: 'p@m', values: {} }), { saved: [], needsRestart: false }, 'a save that changes nothing needs no restart');
    let multi = '';
    try { await ops.savePluginOptions({ launch, run: runWith({ code: 0, stdout: '{}' }), cwd: '/w', id: 'p@m', values: { a: 'one\ntwo' } }); } catch (e) { multi = e.code; }
    eq(multi, 'invalid', 'a value of more than one line is refused');
    let refusedSave = null;
    try { await ops.savePluginOptions({ launch, run: runWith({ code: 1, stdout: '{"refused":{"option":"port","message":"Not a number"}}', stderr: '' }), cwd: '/w', id: 'p@m', values: { port: 'x' } }); } catch (e) { refusedSave = e; }
    eq([refusedSave && refusedSave.message.split('\n')[0], refusedSave && refusedSave.refused], ["This plugin's options weren't saved. Try again, or copy the error to see what happened.", { option: 'port', message: 'Not a number' }],
      'a save the program refuses names the option and why');
  }

  void bad;
};
