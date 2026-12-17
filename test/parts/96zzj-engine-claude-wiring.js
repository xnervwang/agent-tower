// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What joins the Claude engine's parts to each other and to the window: the conversation's calls that the panel's own
 * slash commands and dialogs need, and the engine's plugin update and options, reach the window's wrapper and the
 * conversation host (extras.js, chat/src/host/model-choice.js); a `/effort` message's level is kept for the
 * conversation (index.js); Report a problem is offered, sent and its folder shown as Claude Code's panel does it
 * (extras.js with feedback.js, chat/src/host/claude-extras.js); the background work that ends with a process let go for
 * another window is kept for that window (conversation.js handOver(), mapper.js stoppedWork(), index.js, follow.js);
 * the Editor problems line of an edit replays as it showed while the turn ran (history.js with ide-tools.js); a window
 * that signed the program out has the account read again (index.js accountChanged()); the messages other sessions
 * hold, "always deliver", Switch to bypass permissions? and the MCP servers' switches go between the page and the
 * conversation (claude-extras.js); and the job states that end a `claude --bg` session's work are background.js's alone
 * (processes.js). The programs are stand-ins in this process, shaped like Claude Code 2.1.346 run with stream-json; the
 * ids, paths and names are made up.
 */
const fs = require('fs');
const path = require('path');
const url = require('url');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '6e5d4c3b-2a1f-4e0d-9c8b-7a6f5e4d3c2b';

/*
 * A spawn that starts a stand-in program in this process. It answers initialize and get_settings (with the effort it
 * applies); a message `/effort <level>` sets that effort as the program's own command does; any other message is a turn
 * that starts a background Bash command (task b1, from call tu1) and replies once it runs. Its input closing ends it.
 */
function stand() {
  let effort = 'medium';
  let n = 0;
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 63100 + (++n);
    const at = args.indexOf('--session-id');
    const sid = at >= 0 ? args[at + 1] : (args[args.indexOf('--resume') + 1] || SID);
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    let seq = 0;
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (m.type === 'control_request') {
          const sub = m.request.subtype;
          if (sub === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' });
          else if (sub === 'get_settings') answer(m.request_id, { applied: { model: 'claude-fake-1', effort }, effective: {} });
          else answer(m.request_id, {});
          continue;
        }
        if (m.type !== 'user') continue;
        const text = m.message.content.map((b) => b.text || '').join('');
        const reply = (content, stop) => out({ type: 'assistant', uuid: `7f000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
          message: { model: 'claude-fake-1', id: `m-${seq}`, role: 'assistant', content, stop_reason: stop }, parent_tool_use_id: null, session_id: sid });
        out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: sid });
        out({ type: 'system', subtype: 'init', session_id: sid, model: 'claude-fake-1', permissionMode: 'default', tools: ['Bash'] });
        const typed = /^\/effort\s+(\S+)/.exec(text);
        if (typed) {
          if (['low', 'medium', 'high', 'xhigh', 'max'].includes(typed[1])) effort = typed[1];
          out({ type: 'assistant', uuid: `syn-${++seq}`, message: { model: '<synthetic>', id: `s-${seq}`, role: 'assistant', content: [{ type: 'text', text: `Set effort level to ${typed[1]} (this session only)` }] }, parent_tool_use_id: null, session_id: sid });
          out({ type: 'user', message: { role: 'user', content: `<command-name>/effort</command-name>\n<command-args>${typed[1]}</command-args>` }, session_id: sid, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
          out({ type: 'result', subtype: 'success', is_error: false, result: 'Set', session_id: sid });
          continue;
        }
        out({ type: 'user', message: m.message, session_id: sid, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
        reply([{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'sleep 999', description: 'Wait for the deploy', run_in_background: true } }], 'tool_use');
        out({ type: 'system', subtype: 'task_started', task_id: 'b1', tool_use_id: 'tu1', description: 'Wait for the deploy', is_backgrounded: true, task_type: 'local_bash', session_id: sid });
        out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'Command running in background with ID: b1.' }] }, parent_tool_use_id: null, session_id: sid,
          uuid: `7f000000-0000-4000-9000-${String(++seq).padStart(12, '0')}`, tool_use_result: { backgroundTaskId: 'b1' } });
        reply([{ type: 'text', text: 'Started.' }], 'end_turn');
        out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: sid });
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    return c;
  };
  return { spawn };
}

module.exports = async ({ eq, bad, tmp, root }) => {
  const claude = (f) => path.join(root, 'src', 'engines', 'claude', f);
  const E = require(claude('extras.js'));
  const C = require(claude('conversation.js'));
  const H = require(claude('history.js'));
  const IT = require(claude('ide-tools.js'));
  const N = require(claude('notices.js'));
  const B = require(claude('background.js'));
  const P = require(claude('processes.js'));
  const { createEngine } = require(claude('index.js'));
  const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
  const { withModelChoice } = require(path.join(root, 'chat', 'src', 'host', 'model-choice.js'));
  const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await settle(10); return fn(); };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const wrap = (c) => withModelChoice(c, { needsChoice: false, choose: async () => null, tell: () => {} });
  const cleanEnv = (more) => { const env = { ...process.env, ...more }; for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EFFORT_LEVEL']) delete env[k]; return env; };
  const engines = [];

  try {
    /* ---------- the calls of the panel's commands and dialogs reach the wrapper and the host ---------- */
    {
      const own = ['readPlan', 'spendTags', 'setSpendTags', 'outputStyles', 'setOutputStyle', 'reloadOutputStyles'];
      const plugin = ['updatePlugin', 'pluginOptions', 'savePluginOptions'];
      eq([own.filter((n) => !E.CALLS.includes(n)), plugin.filter((n) => !E.ENGINE_CALLS.includes(n))], [[], []],
        'the conversation\'s calls of /plan, /tags and /output-style and the engine\'s plugin update and options are named for the conversation host');
      const inner = { on: () => () => {}, handOver: () => true, feedback: () => null, submitFeedback: async () => ({}), feedbackFolder: async () => ({}) };
      for (const n of own) inner[n] = async () => n;
      const f = wrap(inner);
      eq([...own, 'feedback', 'submitFeedback', 'feedbackFolder', 'handOver'].filter((n) => typeof f[n] !== 'function'), [], 'the window\'s wrapper passes them on, Report a problem\'s and handOver() too');
      eq(await f.readPlan(), 'readPlan', 'and calls the conversation\'s own');

      const config = tmp('wire-names-config');
      fs.writeFileSync(path.join(config, 'settings.json'), '{}');
      const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: tmp('wire-names-store'), log: () => {},
        channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], spawn: () => { throw new Error('no program in this check'); } });
      engines.push(engine);
      eq([...plugin, 'accountChanged'].map((n) => [engine.remoteCalls.includes(n), typeof engine[n]]), [...plugin, 'accountChanged'].map(() => [true, 'function']),
        'the engine has the plugin update and options and accountChanged(), named among its remoteCalls');
      const c = await engine.createSession(tmp('wire-names-work'), {});
      eq([[...own, 'submitFeedback', 'feedbackFolder'].filter((n) => !c.remoteCalls.includes(n)), c.remoteFields.includes('feedback'), c.feedback()], [[], true, null],
        'a conversation names its plan, tags, output styles and Report a problem for the host; no report is offered before its program answers');
      c.dispose();
    }

    /* ---------- the engine's plugin update and options ---------- */
    {
      const runs = [];
      const run = async (command, args, o) => {
        runs.push([...args]);
        if (args[1] === 'update') {
          return { code: 0, stdout: `${JSON.stringify({ command: 'update', plugin: 'p@m', outcome: 'ok', nonce: o.env.CLAUDE_CODE_RESULT_NONCE, updateOutcome: 'up_to_date', refreshFailed: true })}\n`, stderr: '' };
        }
        if (args[1] === 'configure') return { code: 0, stdout: args.includes('--values-stdin') ? '{"saved":["token"]}' : '{"options":[{"key":"token","set":false}]}', stderr: '' };
        return { code: 1, stdout: '', stderr: 'not this one' };
      };
      const x = E.createExtras({ run, channels: () => [{ name: 'Claude Code', program: path.join(tmp('wire-plugin-none'), 'claude'), args: [], env: {} }] });
      const cwd = tmp('wire-plugin-cwd');
      const up = await x.engineCalls.updatePlugin({ id: 'p@m', scope: 'managed', cwd, reload: false });
      eq([up.update, Array.isArray(up.installed)], [{ needsRestart: false, updateOutcome: 'up_to_date', refreshFailed: true }, true],
        'an update answers with the plugins listed after it and what the program said of the update');
      eq(runs[0], ['plugin', 'update', '--scope', 'managed', '--json', '--', 'p@m'], 'run as `claude plugin update --scope <scope> --json -- <id>`');
      eq(await x.engineCalls.pluginOptions({ id: 'p@m', cwd }), { options: [{ key: 'token', set: false }] }, 'a plugin\'s options are the program\'s');
      eq(await x.engineCalls.savePluginOptions({ id: 'p@m', values: { token: 'abc' } }), { saved: ['token'], needsRestart: true }, 'and saved, here in the extension host\'s folder');
      eq(runs.slice(1).map((a) => a.slice(0, 4)), [['plugin', 'configure', '--json', '--'], ['plugin', 'configure', '--json', '--values-stdin']], 'with `claude plugin configure`');
    }

    /* ---------- a /effort message's level is kept for the conversation ---------- */
    {
      const config = tmp('wire-effort-config');
      const storageDir = tmp('wire-effort-store');
      const engine = createEngine({ env: cleanEnv({ CLAUDE_CONFIG_DIR: config }), storageDir, log: () => {}, spawn: stand().spawn,
        channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }] });
      engines.push(engine);
      const kept = (id) => { try { return JSON.parse(fs.readFileSync(path.join(storageDir, 'claude-choices.json'), 'utf8'))[id] || {}; } catch (_) { return {}; } };
      const c = await engine.createSession(tmp('wire-effort-cwd'), {});
      await withTimeout(c.send('/effort low'), 5000, '/effort low');
      eq(await until(() => kept(c.id).effort === 'low'), true, 'the level a /effort message leaves the conversation on is kept for it, as one picked in the option is');
      await engine.setRemember({ model: true, effort: false });
      await withTimeout(c.send('/effort high'), 5000, '/effort high');
      await until(() => (c.options().find((o) => o.id === 'effort') || {}).value === 'high');
      await settle(50);
      eq(kept(c.id).effort, 'low', 'not while picks of the effort are not kept per conversation');
      c.dispose();
    }

    /* ---------- Report a problem in the engine ---------- */
    {
      const home = tmp('wire-feedback-home');
      const bundles = path.join(home, 'feedback-bundles');
      fs.mkdirSync(bundles);
      const zip = path.join(bundles, 'cc-20261201-000000-a1b2c3.zip');
      const x = E.createExtras({ homeOf: () => home });
      const asked = [];
      const proto = { closed: false, handle() {},
        request: async (subtype, fields, o) => { asked.push([subtype, fields, o && o.timeout]); return subtype === 'submit_feedback' ? { feedback_id: 'cc-20261201-000000-a1b2c3', bundle_path: zip } : {}; } };
      let info = null;
      let c = null;
      const wire = x.wire(() => c);
      c = { id: 'conv-feedback', cwd: home, channel: () => 'Claude Code', programInfo: () => info, emitOwn: () => {},
        start: async () => { info = { account: { apiProvider: 'bedrock' }, feedback_mode: { kind: 'bundle' } }; wire.onProtocol(proto); } };
      x.attach(c);
      eq([c.feedback(), c.remoteFields.includes('feedback'), ['submitFeedback', 'feedbackFolder'].every((n) => c.remoteCalls.includes(n))], [null, true, true],
        'a conversation has Report a problem among its fields and calls, offered once its program has answered initialize');
      const r = await c.submitFeedback('  The diff view stays empty. ');
      eq([r.feedbackId, r.bundlePath, r.notice.startsWith(`Saved your report to ${zip}.`)], ['cc-20261201-000000-a1b2c3', zip, true], 'a report asked for first starts the program, which saves it here under Bedrock');
      eq(asked.filter((a) => a[0] === 'submit_feedback'), [['submit_feedback', { description: 'The diff view stays empty.', surface: 'ide', save_locally: true }, 120000]],
        'as Claude Code\'s panel sends it, given the time a report may take');
      eq(c.feedback().offered, true, 'the report is offered then');
      wire.onMessage({ type: 'system', subtype: 'init', session_id: SID, product_feedback_disabled: true });
      eq(c.feedback().offered, false, 'a turn whose system/init says the organization refuses feedback takes the offer away');
      eq(await c.feedbackFolder(zip), { folder: bundles, file: zip }, 'a saved report\'s folder is the one of this conversation\'s Claude Code folder');
    }

    /* ---------- the host's parts: a page's commands and messages ---------- */
    const hostOf = ({ conv = {}, passesWords = true, remote = '', execFile, pick } = {}) => {
      const vscode = createFakeVscode();
      if (remote) vscode.env.remoteName = remote;
      const infos = [];
      vscode.window.showInformationMessage = async (m, ...buttons) => { infos.push([String(m).replace(/^\[[^\]]+\] /, ''), ...buttons]); return pick; };
      const c = { id: 'conv-host', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null,
        commands: () => [], options: () => [{ id: 'mode', value: 'default' }], ...conv };
      const posted = [];
      const x = X.createClaudeExtras({ vscode, conversation: c, post: (m) => posted.push(m), passesWords, ...(execFile ? { execFile } : {}) });
      const of = (type) => posted.filter((m) => m.type === type).map(({ type: t, ...m }) => m);
      return { x, c, vscode, posted, infos, of };
    };
    const hosts = [];
    const host = (o) => { const h = hostOf(o); hosts.push(h); return h; };

    /* Report a problem in the page. */
    {
      const field = { offered: true, savesLocally: true, title: 'Feedback', placeholder: 'Describe a problem or an idea (optional)', hint: 'Nothing is sent.', button: 'Save report' };
      const bundles = '/h/.claude/feedback-bundles';
      const zip = `${bundles}/cc-1.zip`;
      const submitted = [];
      let answer = { feedbackId: 'cc-1', bundlePath: zip, notice: `Saved your report to ${zip}. Nothing was sent.` };
      const conv = { feedback: () => field, submitFeedback: async (t) => { submitted.push(t); return answer; }, feedbackFolder: async (f) => (f === zip ? { folder: bundles, file: f } : { error: `The report is on the machine that runs Claude Code, at ${f}; this window can only show ${bundles}.` }) };
      const h = host({ conv, pick: 'Show folder' });
      eq(h.x.pageCommands().filter((c) => c.name === 'feedback' || c.name === 'bug'), [
        { name: 'feedback', description: 'Send feedback to Anthropic or report a bug', icon: 'feedback', over: true, args: true },
        { name: 'bug', description: 'Send feedback to Anthropic or report a bug', icon: 'feedback', over: true, args: true, filterOnly: true }],
      '/feedback, and /bug on a row of its own, are offered while the program accepts reports, and they take the words typed after them');
      eq([host({ conv: { ...conv, feedback: () => ({ ...field, offered: false }) } }).x.runs('feedback'), host({ conv: { ...conv, feedback: () => null } }).x.runs('bug'),
        host({ conv: { ...conv, feedback: () => ({ ...field, offered: false, turnedOff: true, productDisabled: true }) } }).x.runs('feedback'),
        host({ conv: { feedback: () => field } }).x.runs('feedback')], [true, true, false, false],
        'offered while the program refuses reports and before it says, as the panel lists Report a problem; not once a turn said the organization refuses feedback, or without the call');
      eq(h.x.run('bug', '  the diff stays empty '), true, '/bug runs here');
      eq(h.of('claudeOpenDialog'), [{ kind: 'feedback', report: 'the diff stays empty', feedback: field }], 'it opens the page\'s feedback box with the words typed after it, and the box\'s words');
      h.x.onMessage({ type: 'claudeDialog', kind: 'feedback', seq: 4 });
      await settle();
      eq(h.of('claudeDialog'), [{ kind: 'feedback', seq: 4, state: 'ready', data: field }], 'the page may read the box\'s words itself');

      h.x.onMessage({ type: 'claudeOp', seq: 7, kind: 'feedbackSubmit', text: 'it broke' });
      await until(() => h.vscode.rec.commands.length > 0);
      eq([submitted, h.of('claudeOpDone')], [['it broke'], [{ seq: 7, kind: 'feedbackSubmit', ok: true, data: answer }]], 'the box\'s words are sent as the report');
      eq(h.infos, [[answer.notice, 'Show folder']], 'a report saved here is said in a notification with Show folder, as the panel says it');
      const shown = h.vscode.rec.commands[0];
      eq([shown[0], shown[1] && shown[1].fsPath], ['revealFileInOS', bundles], 'Show folder reveals the folder of saved reports in a local window');

      answer = { feedbackId: 'f-2', notice: 'Thank you for your report! Feedback ID: f-2' };
      h.x.onMessage({ type: 'claudeOp', seq: 8, kind: 'feedbackSubmit', text: '' });
      await until(() => h.infos.length > 1);
      eq(h.infos[1], ['Thank you for your report! Feedback ID: f-2'], 'a report sent has the thanks with its id');
      answer = { error: "Couldn't save the report to this computer: nothing was written under /h/.claude/feedback-bundles" };
      h.x.onMessage({ type: 'claudeOp', seq: 9, kind: 'feedbackSubmit', text: 'again' });
      await until(() => h.of('claudeOpDone').length > 2);
      const failed = h.of('claudeOpDone')[2];
      eq([failed.ok, failed.error.message, failed.error.code, h.vscode.rec.errors], [false, answer.error, 'failed', [answer.error]], 'a report not taken says why, in an error notification too');
      h.x.onMessage({ type: 'claudeOp', seq: 10, kind: 'feedbackShow', bundlePath: '/elsewhere/x.zip' });
      await until(() => h.of('claudeOpDone').length > 3);
      eq(h.of('claudeOpDone')[3].error.message, `The report is on the machine that runs Claude Code, at /elsewhere/x.zip; this window can only show ${bundles}.`, 'a file that is no saved report is not shown');

      const calls = [];
      const r = host({ conv, remote: 'ssh-remote', execFile: (cmd, args, o, cb) => { calls.push([cmd, args.length, o.timeout > 0]); cb(new Error('no session bus')); } });
      r.x.onMessage({ type: 'claudeOp', seq: 1, kind: 'feedbackShow', bundlePath: zip });
      await until(() => r.of('claudeOpDone').length > 0);
      eq([r.of('claudeOpDone')[0].error.message, r.vscode.rec.commands.length, calls.length], [`Couldn’t show ${bundles} in a file manager on this machine.`, 0, 1],
        'in a remote window the file manager of the machine the extension runs on is asked, and one that is not there says so in the panel\'s words');
    }

    /* The file manager asked in a remote window. */
    {
      const p = '/h/a,b/feedback-bundles';
      eq(X.fileManagerCommand('linux', p), { command: 'dbus-send', args: ['--session', '--print-reply', '--dest=org.freedesktop.FileManager1', '--type=method_call', '/org/freedesktop/FileManager1',
        'org.freedesktop.FileManager1.ShowItems', `array:string:${url.pathToFileURL(p).href.replace(/,/g, '%2C')}`, 'string:'] }, 'on Linux the desktop\'s file manager over D-Bus, a comma in the path escaped');
      eq([X.fileManagerCommand('darwin', p), X.fileManagerCommand('win32', p)], [{ command: 'open', args: ['-R', '--', p] }, null], 'on macOS `open -R`; on Windows none for a path Explorer cannot be given');
      const remote = { env: { remoteName: 'ssh-remote' }, commands: { executeCommand: async () => { throw new Error('not here'); } } };
      let said = '';
      await X.showFolder(remote, 'C:\\h\\bundles', { platform: 'win32', execFile: (c, a, o, cb) => cb(Object.assign(new Error('exit 1'), { code: 1 })) }).then(() => { said = 'shown'; }, (e) => { said = e.message; });
      eq(said, 'shown', 'Explorer\'s exit code of its own is not a failure');
      await X.showFolder({ env: {}, commands: remote.commands, Uri: { file: (f) => ({ fsPath: f }) } }, '/h/b', {}).then(() => { said = 'shown'; }, (e) => { said = e.message; });
      eq(said, 'Couldn’t show /h/b in a file manager on this machine.', 'a local window that cannot reveal it says so too');
    }

    /* The messages other sessions hold, always deliver, Switch to bypass permissions? and the MCP servers. */
    {
      const card = { holdId: 'h1', state: 'held', sender: 'session "release notes"', canDeliver: true, preview: { text: 'Please look at the build.', isWhole: true, totalChars: 25 } };
      const calls = [];
      const conv = {
        heldMessages: async () => [card], alwaysDeliver: () => ({ scope: 'any-sender', paused: false }),
        answerHeldMessage: async (id, choice, o) => { calls.push(['held', id, choice, o]); return { result: 'answered', line: 'Delivered the held message.' }; },
        stopAlwaysDeliver: async () => { calls.push(['stop']); return true; },
        answerBypassSwitch: async (a) => { if (a !== 'stay') throw new Error(`Not an answer to Switch to bypass permissions?: ${a}`); return { outcome: 'unchanged', line: 'Stayed in auto mode.' }; },
        respondDialog: (id, choice, content) => { calls.push(['dialog', id, choice, content]); return true; },
        mcpToggle: async (name, enabled) => ({ mcpServers: [{ name, status: enabled ? 'connected' : 'disabled' }] }),
        mcpReconnect: async (name) => ({ mcpServers: [{ name, status: 'connected' }] }),
      };
      const h = host({ conv });
      h.x.onMessage({ type: 'claudeReady' });
      await settle();
      eq([h.of('claudeHeldMessages'), h.of('claudeAlwaysDeliver')], [[{ cards: [card] }], [{ scope: 'any-sender', paused: false }]],
        'a page that loads gets the held messages open now and what of always deliver is on');
      h.x.onEvent({ type: 'heldMessage', ...card, state: 'released' });
      h.x.onEvent({ type: 'alwaysDeliver', scope: '' });
      eq([h.of('claudeHeld'), h.of('claudeAlwaysDeliver').slice(1)], [[{ held: { ...card, state: 'released' } }], [{ scope: '' }]], 'and each change of them as it comes');
      h.x.onMessage({ type: 'claudeAnswerHeld', seq: 2, holdId: 'h1', choice: 'always-in-session', confirmed: ['h1', 5] });
      h.x.onMessage({ type: 'claudeAnswerHeld', seq: 3, holdId: 'h1', choice: 'deliver' });
      h.x.onMessage({ type: 'claudeStopAlwaysDeliver', seq: 4 });
      h.x.onMessage({ type: 'claudeBypassSwitch', seq: 5, answer: 'stay' });
      h.x.onMessage({ type: 'claudeBypassSwitch', seq: 6, answer: 'bypass_never' });
      await settle();
      eq(calls.slice(0, 3), [['held', 'h1', 'always-in-session', { confirmed: ['h1'] }], ['held', 'h1', 'deliver', {}], ['stop']], 'the answers go to the conversation, an always one with the holds confirmed');
      eq([h.of('claudeAnswerHeldDone'), h.of('claudeStopAlwaysDeliverDone')], [[{ seq: 2, ok: true, data: { result: 'answered', line: 'Delivered the held message.' } },
        { seq: 3, ok: true, data: { result: 'answered', line: 'Delivered the held message.' } }], [{ seq: 4, ok: true, data: true }]], 'each is answered under its seq');
      const sw = h.of('claudeBypassSwitchDone');
      eq([sw[0], sw[1].ok, sw[1].error.message], [{ seq: 5, ok: true, data: { outcome: 'unchanged', line: 'Stayed in auto mode.' } }, false, 'Not an answer to Switch to bypass permissions?: bypass_never'],
        'Switch to bypass permissions? answered, and an answer that is not one of its choices refused');
      h.x.onMessage({ type: 'claudeRespondDialog', requestId: 'd1', choice: '' });
      h.x.onMessage({ type: 'claudeRespondDialog', requestId: 'd2', choice: 'accept', content: { name: 'x', count: 2, tags: ['a'] } });
      await settle();
      eq(calls.slice(3), [['dialog', 'd1', '', undefined], ['dialog', 'd2', 'accept', { name: 'x', count: 2, tags: ['a'] }]], 'a card is closed with no choice, and an MCP form accepted with its fields');
      h.x.onMessage({ type: 'claudeOp', seq: 11, kind: 'mcpToggle', name: 'files', enabled: false });
      h.x.onMessage({ type: 'claudeOp', seq: 12, kind: 'mcpReconnect', name: 'files' });
      await settle();
      eq(h.of('claudeOpDone'), [{ seq: 11, kind: 'mcpToggle', ok: true, data: { mcpServers: [{ name: 'files', status: 'disabled' }] } },
        { seq: 12, kind: 'mcpReconnect', ok: true, data: { mcpServers: [{ name: 'files', status: 'connected' }] } }], 'an MCP server is turned off and connected again, with the servers after it');
      const bare = host({});
      bare.x.onMessage({ type: 'claudeAnswerHeld', seq: 1, holdId: 'h1', choice: 'deliver' });
      bare.x.onMessage({ type: 'claudeReady' });
      await settle();
      eq([bare.of('claudeAnswerHeldDone').map((m) => [m.ok, m.error.code]), bare.of('claudeHeldMessages')], [[[false, 'unavailable']], []], 'a conversation without them says so, and sends no cards');
    }
    for (const h of hosts) h.x.dispose();

    /* ---------- the background work that ends with a process let go for another window ---------- */
    {
      const config = tmp('wire-stop-config');
      const cwd = tmp('wire-stop-cwd');
      const worked = [];
      const conversation = (more) => C.createConversation({ ctx: { env: cleanEnv({ CLAUDE_CONFIG_DIR: config }), channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
        cwd, spawn: stand().spawn, program: async () => '/fake/claude', elsewhere: () => null, onWorkStopped: (...a) => worked.push(a), ...more });
      const c = conversation();
      eq(c.handOver(), false, 'with no process there is nothing to let go');
      await withTimeout(c.send('Start waiting for the deploy.'), 5000, 'the turn');
      await settle(50);
      const pid = c.pid();
      eq(c.handOver(), true, 'a process that runs is let go');
      c.dispose();
      await until(() => worked.length > 0);
      eq(worked, [[c.id, [{ id: 'b1', type: 'command', description: 'Wait for the deploy', command: 'sleep 999' }], pid]],
        'once it has exited, the background command that ended with it is told with the process\'s pid');
      const d = conversation();
      await withTimeout(d.send('Start waiting for the deploy.'), 5000, 'the turn');
      await settle(50);
      d.dispose();
      await d.stopped();
      await settle(50);
      eq(worked.length, 1, 'a process not let go for another window tells nothing');

      const storageDir = tmp('wire-stop-store');
      let settings = { windowName: 'release-train' };
      const engine = createEngine({ env: cleanEnv({ CLAUDE_CONFIG_DIR: tmp('wire-stop-config2') }), storageDir, log: () => {}, spawn: stand().spawn, claudeSettings: () => settings,
        channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }] });
      engines.push(engine);
      const folder = path.join(storageDir, N.STOPPED_DIR);
      const records = () => { try { return fs.readdirSync(folder).map((f) => JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8'))); } catch (_) { return []; } };
      const e1 = await engine.createSession(cwd, {});
      await withTimeout(e1.send('Start waiting for the deploy.'), 5000, 'the turn');
      await settle(50);
      const epid = e1.pid();
      e1.handOver();
      e1.dispose();
      await until(() => records().length > 0);
      const kept = records()[0] || {};
      eq([kept.session, kept.pid, kept.window, kept.host, kept.work], [e1.id.toLowerCase(), epid, 'release-train', process.pid, [{ id: 'b1', type: 'command', description: 'Wait for the deploy', command: 'sleep 999' }]],
        'the engine keeps it in its storage folder, with the window it ran in, for the follower of the window that takes the conversation up');
      settings = { detachedEndNotices: false };
      const e2 = await engine.createSession(cwd, {});
      await withTimeout(e2.send('Start waiting for the deploy.'), 5000, 'the turn');
      await settle(50);
      e2.handOver();
      e2.dispose();
      await e2.stopped();
      await settle(100);
      eq(records().filter((r) => r.session === e2.id.toLowerCase()).length, 0, 'nothing is kept while the end notices are off');
    }

    /* ---------- a window that signed the program out has the account read again ---------- */
    {
      const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: tmp('wire-account-config') }, storageDir: tmp('wire-account-store'), log: () => {},
        channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }] });
      engines.push(engine);
      let heard = 0;
      engine.onDidChangeAccountInfo(() => { heard += 1; });
      const before = heard;
      eq([await engine.accountChanged(), heard - before], [true, 1], 'accountChanged() has those that show the account read it again');
    }

    /* ---------- the Editor problems line of an edit replays as it showed ---------- */
    {
      const dir = path.join(tmp('wire-replay-config'), 'projects', '-w');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${SID}.jsonl`);
      const u = (n) => `8a000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
      const base = { isSidechain: false, cwd: '/w', sessionId: SID, version: '2.1.346', entrypoint: 'sdk-ts' };
      const problems = [{ filePath: '/w/a.py', line: 1, column: 8, message: 'Import "numpy" could not be resolved', code: 'reportMissingImports', severity: 'Warning' }];
      const context = (rows) => `<ide_diagnostics>${JSON.stringify(rows, null, 2)}</ide_diagnostics>`;
      const rec = [
        { ...base, parentUuid: null, type: 'user', uuid: u(1), timestamp: '2026-12-01T10:00:00.000Z', message: { role: 'user', content: 'Add the import.' }, origin: { kind: 'human' } },
        { ...base, parentUuid: u(1), type: 'assistant', uuid: u(2), timestamp: '2026-12-01T10:00:01.000Z', message: { role: 'assistant', model: 'claude-fake-1', id: 'm1', stop_reason: 'tool_use',
          content: [{ type: 'tool_use', id: 'tu-write', name: 'Write', input: { file_path: '/w/a.py', content: 'import numpy\n' } }] } },
        { ...base, parentUuid: u(2), type: 'user', uuid: u(3), timestamp: '2026-12-01T10:00:02.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-write', content: 'File created successfully at: /w/a.py' }] } },
        { ...base, parentUuid: u(3), type: 'attachment', uuid: u(4), timestamp: '2026-12-01T10:00:02.500Z',
          attachment: { type: 'hook_additional_context', content: [context(problems)], hookName: 'PostToolUse:Write', toolUseID: 'tu-write', hookEvent: 'PostToolUse' } },
        { ...base, parentUuid: u(4), type: 'attachment', uuid: u(5), timestamp: '2026-12-01T10:00:02.600Z',
          attachment: { type: 'hook_additional_context', content: ['The build passed.'], hookName: 'PostToolUse:Write', toolUseID: 'tu-write', hookEvent: 'PostToolUse' } },
        { ...base, parentUuid: u(5), type: 'attachment', isSidechain: true, uuid: u(6), timestamp: '2026-12-01T10:00:02.700Z',
          attachment: { type: 'hook_additional_context', content: [context(problems)], hookName: 'PostToolUse:Write', toolUseID: 'tu-side', hookEvent: 'PostToolUse' } },
        { ...base, parentUuid: u(6), type: 'assistant', uuid: u(7), timestamp: '2026-12-01T10:00:03.000Z', message: { role: 'assistant', model: 'claude-fake-1', id: 'm2', stop_reason: 'end_turn',
          content: [{ type: 'text', text: 'Added; the editor cannot resolve numpy.' }] } },
      ];
      fs.writeFileSync(file, rec.map((r) => `${JSON.stringify(r)}\n`).join(''));
      const evs = await H.historyOf(file);
      const lines = evs.filter((e) => e.type === 'other' && e.kind === 'ideDiagnostics');
      const live = IT.problemsFound(problems);
      eq(lines, [{ ...live, type: 'other', id: 'ideDiagnostics:tu-write', detail: { ...live.detail, toolId: 'tu-write' }, at: Date.parse('2026-12-01T10:00:02.500Z') }],
        'the problems a PostToolUse hook gave the model after an edit replay as the Editor problems line of that edit, as conversation.js gives it live; another hook\'s context and a subagent\'s do not');
      eq([lines[0].title, lines[0].text], ['Found 1 new problem', '/w/a.py:\n  ⚠ [Line 1:8] Import "numpy" could not be resolved [reportMissingImports] (Warning)\n'], 'in the words of Claude Code\'s panel');
      const order = evs.filter((e) => ['toolCall', 'toolResult', 'other', 'text'].includes(e.type)).map((e) => e.type);
      eq(order, ['toolCall', 'toolResult', 'other', 'text'], 'in the turn of the edit');
      eq([IT.problemsOfContext('no block here'), IT.problemsOfContext('<ide_diagnostics>not json</ide_diagnostics>'), IT.problemsOfContext(context([{ filePath: 1 }, ...problems])).length],
        [[], [], 1], 'a context without a block, or with one that is not a list of problems, gives none');
    }

    /* ---------- the job states that end a claude --bg session's work ---------- */
    {
      const config = tmp('wire-jobs-config');
      const job = (id, state) => { fs.mkdirSync(path.join(config, 'jobs', id), { recursive: true }); fs.writeFileSync(path.join(config, 'jobs', id, 'state.json'), JSON.stringify({ state, name: `job ${id}` })); };
      job('aaaa0101', 'running'); job('aaaa0102', 'stopped'); job('aaaa0103', 'failed'); job('aaaa0104', 'done');
      eq([[...B.ENDED_STATES].sort(), P.JOB_ENDED], [['done', 'failed', 'stopped'], undefined], 'background.js names the states that end a job; processes.js keeps no copy');
      eq(['aaaa0101', 'aaaa0102', 'aaaa0103', 'aaaa0104'].map((id) => P.runningJob(config, id)), [{ name: 'job aaaa0101' }, null, null, null], 'a job in one of them is not running');
    }
  } catch (e) {
    bad(`the wiring checks threw: ${(e && e.stack) || e}`);
  } finally {
    for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
  }
};
