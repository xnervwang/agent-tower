// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What an Antigravity supervisor gets done with steward-relay.js, each request followed the whole way. The Antigravity
 * plugin's steward-relay.js, run with ANTIGRAVITY_CONVERSATION_ID set, writes the request; the Antigravity
 * conversations' source (chat/src/host/engine-source.js) with the supervisor checks (chat/src/host/supervise.js), which
 * see the same command line as agy's run_command call, confirms it through Agent Tower's confirmRequest()
 * (src/confirm-request.js); and the supervisors service with its relay (src/supervisors/service.js, relay.js) carries
 * it out. What a window would do is a stand-in, except a rename and a temporary conversation, which the session list
 * (src/session-list.js) answers for the Antigravity source as it does in a window. The user's messages in the
 * supervisor conversation reach the relay as its chat page's userMessage events (src/supervisors/typed.js), and the
 * supervisor reads their times back with steward-peek.js --said from the reply file the chat page keeps beside its
 * plan (chat/src/host/reply-file.js).
 *
 * Done: send, a rename of a Claude Code conversation (also one the user asked for), close, open, resume, archive, a move
 * to a Claude Code conversation, a draft in the Answer view, a model change, and reading a conversation and its plan.
 * Refused, with the reason pinned: a rename of an Antigravity conversation and a move to a conversation that is not a
 * Claude Code one. --open --temp opens a temporary Antigravity conversation while the window's agy deletes
 * conversations (1.5.19 on), and is refused with the reason while it does not: the script writes the request either
 * way, and the window, as src/supervisors/window.js does, asks src/sources.js temporaryWhy() before it starts one. Last, a
 * Claude Code conversation that an Antigravity supervisor leads hands off to it, and the handoff reaches that
 * supervisor; so does an Antigravity conversation it leads, with the command its own plugin's steward.js gives it, run
 * as that command line, which starts the script with Agent Tower's Node launcher where plan_common.launcher() finds it
 * (.agent-tower/bin/run-node in the home folder; a stand-in that runs this Node here). The line is the one the note
 * tells it to write: the words in a here-document, run by /bin/sh, or on Windows, where agy's run_command uses Windows
 * PowerShell, in a here-string piped into the command after $OutputEncoding is set to UTF-8, run by powershell.exe. The
 * words hold Chinese, which Windows PowerShell 5.1 would otherwise pipe as question marks. A launcher path that has to
 * be quoted gets & in front on Windows, without which PowerShell cannot run it. The handoff runs once more from a copy
 * of the plugin, and with the launcher, under a home folder named with a straight and a curly apostrophe, which the
 * command quotes for the shell it runs in: '"'"' for /bin/sh, each written twice for PowerShell.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const AGID = 'e5f6a7b8-2c3d-4e4f-8a5b-6c7d8e9f0a1b', AG = `antigravity:${AGID}`;
const AGMID = 'f6a7b8c9-3d4e-4f5a-9b6c-7d8e9f0a1b2c', AGM = `antigravity:${AGMID}`;
const NEWID = 'a7b8c9d0-4e5f-4a6b-8c7d-8e9f0a1b2c3d';
const M = S(4), M2 = S(5), M3 = S(6), M4 = S(7), CLM = S(8), TARGET = S('b');
const NAMES = { [M]: 'Fix the build', [M2]: 'Docs pass', [M3]: 'Release notes', [M4]: 'Old branch', [AGM]: 'Port the parser', [CLM]: 'Triage the logs' };
const AGENV = 'ANTIGRAVITY_CONVERSATION_ID';

module.exports = async ({ eq, tmp, root, claudeData }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const { createLastTyped } = require(path.join(root, 'src', 'supervisors', 'typed.js'));
  const confirmRequest = require(path.join(root, 'src', 'confirm-request.js'));
  const sessionList = require(path.join(root, 'src', 'session-list.js'));
  const engines = require(path.join(root, 'src', 'engines', 'registry.js'));
  const sources = require(path.join(root, 'src', 'sources.js'));
  const { createSuperviseChecks } = require(path.join(root, 'chat', 'src', 'host', 'supervise.js'));
  const { createEngineSource, AGENTS } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const lf = (s) => String(s).replace(/\r\n/g, '\n');

  /* The plugins as installed: Antigravity's in <gemini>/config/plugins/, so that its plans folder is in <gemini>. */
  const gemini = tmp('agy-scope-gemini');
  const copy = (from, to) => { fs.cpSync(from, to, { recursive: true }); return to; };
  const hooks = {
    agy: copy(path.join(root, 'chat', 'antigravity-plugin', 'agent-work-plan', 'hooks'), path.join(gemini, 'config', 'plugins', 'agent-work-plan', 'hooks')),
    claude: copy(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks'), path.join(tmp('agy-scope-claude-plugin'), 'hooks')),
  };
  const agyPlans = path.join(gemini, 'plugins', 'data', 'agent-work-plan-agent-tower');
  fs.mkdirSync(agyPlans, { recursive: true });
  const config = tmp('agy-scope-config');
  const plans = claudeData(config);
  const sup = tmp('agy-scope-supervisors');
  const folder = tmp('agy-scope-project');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, AGENT_TOWER_SUPERVISORS: sup,
    CLAUDE_CODE_SESSION_ID: '', [AGENV]: '', CLAUDE_PLUGIN_DATA: '', PLUGIN_DATA: '' };

  table.setManaged(AG, [M, M2, M3, M4, AGM, CLM], NAMES,
    { dir: sup, title: 'Antigravity lead', now: Date.now() - 60000, paths: { [AGM]: path.join(agyPlans, `${AGMID}.json`) } });
  const shown = [AG, M, M2, M4, AGM, CLM];
  fs.mkdirSync(path.join(sup, 'windows'), { recursive: true });
  fs.writeFileSync(path.join(sup, 'windows', `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, at: Date.now(), name: 'Main', folders: [folder], sessions: shown }));
  fs.writeFileSync(path.join(plans, `${M}.json`), JSON.stringify({ nodes: [{ title: 'Fix the flaky test', state: 'doing' }] }));
  fs.writeFileSync(path.join(agyPlans, `${AGMID}.json`), JSON.stringify({ nodes: [{ title: 'Port the lexer', state: 'doing' }] }));
  const relayDir = path.join(sup, 'relay');
  fs.mkdirSync(relayDir, { recursive: true });

  /* ── The window: the Antigravity and Claude Code sources with their supervisor checks, and the session list ── */
  const vs = { Uri: { file: (p) => ({ fsPath: p }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const created = [];
  /* The agy the window reads at a listing (deps.deleteRefusal, as chat/index.js gives it). */
  let agyVersion = '1.5.19';
  const sourceOf = (engine) => {
    const checks = createSuperviseChecks({ engineOf: () => engine, isOpen: () => true });
    const listeners = new Set();
    const s = createEngineSource(AGENTS.find((a) => a.engine === engine), {
      vscode: vs, log: () => {}, isChatTab: () => false, sessionOfUri: () => '', folders: () => [folder],
      backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => engine },
      manager: { has: () => false, snapshot: () => null, list: () => [], onDidChange: () => ({ dispose() {} }) },
      supervise: checks, supervises: () => true, planOn: () => true,
      temporary: () => ({ supported: () => true, registered: () => false, answered: () => {} }),
      deleteRefusal: (e) => engines.deleteRefusal(e, agyVersion),
      create: async (e, where, how) => { created.push([e, where, how || null]); return NEWID; },
    });
    return { s, checks, emit: (ev) => { for (const fn of listeners) fn(ev); }, conversation: { on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } } };
  };
  const agy = sourceOf('antigravity'), claude = sourceOf('claude');
  const stopAgy = agy.checks.track(AGID, agy.conversation), stopClaude = claude.checks.track(CLM, claude.conversation);
  const entries = [{ id: 'antigravity', source: agy.s.source }, { id: 'claude-code', source: claude.s.source }];
  const registry = { entries, list: () => entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null,
    entry: (id) => entries.find((e) => e.id === id) || null };
  const { vscode } = fake.create({ trusted: true });
  const list = sessionList.createSessionList({ vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (name) => path.join(tmp('agy-scope-list'), name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) }, {});
  const confirm = confirmRequest.create({ registry, trusted: () => true, closing: () => false });

  /* The supervisor conversation's chat page: its userMessage events, and its reply file beside its plan. */
  const typedListeners = new Set();
  const typedLast = createLastTyped({ onEvent: (fn) => { typedListeners.add(fn); return { dispose: () => typedListeners.delete(fn) }; }, dir: sup });
  const said = [];
  const userTyped = (text) => {
    const at = Date.now() - 1500;
    for (const fn of typedListeners) fn({ key: AG, ev: { type: 'userMessage', text, at } });
    said.push({ text, at });
    fs.writeFileSync(path.join(agyPlans, `${AGID}.reply.json`), JSON.stringify({ format: 1, at, lastUserAt: at, said: said.slice(-5), reply: '' }));
    sessions[0].lastUserAt = at;
  };
  for (const fn of typedListeners) fn({ key: AG, ev: { type: 'userMessage', text: 'Look after these for me.', at: Date.now() - 50000 } });

  const sessions = [{ key: AG, sourceId: 'antigravity', sessionId: AGID, title: 'Antigravity lead', cwd: folder, activity: 'stopped', running: true, open: true, lastUserAt: 0 },
    ...[M, M2, M3, M4, AGM, CLM, TARGET].map((k) => {
      const p = keys.parse(k);
      return { key: k, sourceId: p.sourceId, sessionId: p.sessionId, title: NAMES[k] || 'Night shift', cwd: folder, activity: 'stopped',
        running: k !== M3, open: shown.includes(k) || k === TARGET, lastUserAt: 0 };
    })];
  const did = [];
  const delivered = [];
  const svc = service.create({ dir: sup, pid: process.pid, sessions: () => sessions, actsFor: () => true, confirm,
    lastTyped: (k) => typedLast.of(k), latestOf: (k, before) => typedLast.latest(k, before), typedAt: (k, at) => typedLast.typedAt(k, at),
    knows: (k, at) => typedLast.knows(k, at),
    deliver: async (k, text) => { delivered.push([k, text]); return { outcome: 'submitted', reason: '' }; },
    rename: async (k, title, by) => { did.push(['rename', k, title]); const p = keys.parse(k); return p.sourceId === 'antigravity' ? list.renameFor(p.sourceId, p.sessionId, title, by) : { outcome: 'done', reason: '' }; },
    close: async (k, confirmed) => { did.push(['close', k, confirmed]); return { outcome: 'closed', reason: '' }; },
    resume: async (k, text, o) => { did.push(['resume', k, text, o.open]); return { outcome: 'opened', reason: '', opened: true }; },
    /* As src/supervisors/window.js open(): for --temp, none from a source that cannot have one now, with the session
       list's reason; then a new conversation of the supervisor's own agent, the first message, and for --temp the
       session list's addTemporary(). */
    open: async (asker, dir, text, o) => {
      const p = keys.parse(asker), source = registry.get(p.sourceId);
      const why = o.temp && typeof sources.temporaryWhy === 'function' ? sources.temporaryWhy(source) : '';
      if (why) return { outcome: 'refused', reason: engines.noTemporary(source.label, why) };
      const r = await source.runSessionAction('create', [], { where: 'tab', unshown: true });
      const sid = r.results[0].sessionId;
      did.push(['open', asker, dir, text, o.open]);
      const out = { outcome: 'submitted', reason: '', sessionId: sid, sessionKey: keys.keyOf(p.sourceId, sid) };
      if (o.temp) {
        const t = list.addTemporary(p.sourceId, sid, { by: 'supervisor' });
        out.temporary = t.ok === true;
        if (!out.temporary) out.temporaryReason = t.reason;
      }
      return out;
    },
    setModel: async (k, a) => { did.push(['model', k, a.model, a.effort]); return { outcome: 'set', reason: '' }; },
    draft: async (k, row, text) => { did.push(['draft', k, row, text]); return { outcome: 'drafted', reason: '' }; },
    archive: async (asker, ks) => { did.push(['archive', ...ks]); return ks.map((k) => ({ sessionId: k, outcome: 'archived', reason: '' })); },
  });

  /* Runs `script` of plugin `agent` as the conversation `as` (its key) would from its shell tool: the command line the
     source sees is the one the script runs with, and `input` comes in a here-document, or on Windows, where agy's
     run_command uses PowerShell (shell-calls.js shellDialect()), in a single-quoted here-string piped into the script,
     as the Antigravity plugin's skills have it there, with & in front of a program that has to be quoted. Each request
     the script writes is carried out by one pass of the service once the call has reached the source. */
  let calls = 0;
  const run = async (agent, as, script, args, input = null) => {
    const file = path.join(hooks[agent], script);
    const words = [process.execPath, file, ...args];
    const bare = (w) => /^[\w@%+=:,./-]+$/.test(w);
    const line = agent === 'agy' && process.platform === 'win32'
      ? (input === null ? '' : `@'\n${input}\n'@ | `) + (bare(process.execPath) ? '' : '& ')
        + words.map((w) => (bare(w) ? w : `'${w.replace(/'/g, "''")}'`)).join(' ')
      : words.map((w) => (bare(w) ? w : `'${w.replace(/'/g, "'\\''")}'`)).join(' ')
        + (input === null ? '' : ` <<'EOF'\n${input}\nEOF`);
    const inputFile = path.join(tmp('agy-scope-input'), 'input.txt');
    fs.writeFileSync(inputFile, input === null ? '' : `${input}\n`);
    const fd = fs.openSync(inputFile, 'r');
    const vars = agent === 'agy' ? { [AGENV]: keys.parse(as).sessionId } : { CLAUDE_CODE_SESSION_ID: as };
    const kid = cp.spawn(process.execPath, [file, ...args], { env: { ...env, ...vars }, stdio: [fd, 'pipe', 'pipe'] });
    fs.closeSync(fd);
    let out = '', err = '';
    kid.stdout.on('data', (d) => { out += d; });
    kid.stderr.on('data', (d) => { err += d; });
    let done = false, busy = false;
    const seen = new Set();
    const timer = setInterval(async () => {
      if (busy || done) return;
      busy = true;
      try {
        let names = [];
        try { names = fs.readdirSync(relayDir); } catch (_) { names = []; }
        const fresh = names.filter((n) => /^[0-9a-f-]{36}\.v4\.json$/.test(n) && !seen.has(n));
        if (fresh.length) {
          for (const n of fresh) seen.add(n);
          const id = `call-${++calls}`;
          if (agent === 'agy') agy.emit({ type: 'toolCall', name: 'run_command', id, input: { CommandLine: line } });
          else claude.emit({ type: 'toolCall', name: 'Bash', id, input: { command: line } });
          await svc.pass();
        }
      } finally { busy = false; }
    }, 50);
    const code = await new Promise((r) => kid.on('close', r));
    done = true;
    clearInterval(timer);
    while (busy) await new Promise((r) => setTimeout(r, 20));
    return { code, out: lf(out).trim(), err: lf(err).trim() };
  };
  const relay = (args, input) => run('agy', AG, 'steward-relay.js', args, input);
  const peek = (args) => run('agy', AG, 'steward-peek.js', args);
  const said1 = (r) => r.out.split('\n')[0];
  /* The time steward-peek.js --said prints for the latest message, as --said-at takes it. */
  const latestTime = async () => {
    const r = await peek(['--said', AG]);
    const times = r.out.split('\n').map((l) => /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC)/.exec(l)).filter(Boolean);
    return { text: r.out, at: times.length ? times[times.length - 1][1] : '' };
  };

  try {
    /* ── Send ── */
    {
      const r = await relay([M], 'Run the tests again.');
      eq([r.code, said1(r), delivered.filter(([k]) => k === M).length], [0, 'Sent: it reached the conversation as the user\'s message.', 1],
        'an Antigravity supervisor\'s message to a Claude Code conversation it leads is confirmed from its run_command call and delivered');
    }

    /* ── Rename ── */
    {
      const r = await relay(['--rename', M], 'Flaky build test');
      eq([r.code, did.filter((d) => d[0] === 'rename' && d[1] === M).length], [0, 1], 'it renames a Claude Code conversation it leads');
      userTyped('Call "Fix the build" "Build fixes" instead.');
      const t = await latestTime();
      eq([t.at !== '', t.text.includes('Call "Fix the build" "Build fixes" instead.')], [true, true],
        'steward-peek.js --said with its own key prints the user\'s message to it, with the time --said-at takes');
      const asked = await relay(['--rename', M, '--said-at', t.at], 'Build fixes');
      eq([asked.code, did.filter((d) => d[0] === 'rename' && d[1] === M).pop()], [0, ['rename', M, 'Build fixes']],
        'and renames it as the user asked, with --said-at set to that time');
      const agyRename = await relay(['--rename', AGM], 'Parser port');
      eq([agyRename.code, agyRename.out.split('\n').pop()], [1, 'Not done: Antigravity cannot rename conversations from here'],
        'a rename of an Antigravity conversation is refused: the session list cannot rename one');
    }

    /* ── Close, resume, open ── */
    {
      const closed = await relay(['--close', M]);
      eq([closed.code, closed.out, did.filter((d) => d[0] === 'close').pop()],
        [0, 'Closed: the conversation\'s tab was closed; it is not deleted and can be opened again from the session list.', ['close', M, false]],
        'it closes the tab of a conversation it leads');
      const resumed = await relay(['--resume', M3], 'Pick the release notes up again.');
      const back = did.filter((d) => d[0] === 'resume').pop() || [];
      eq([resumed.code, said1(resumed).startsWith('Opened: the conversation was opened'), back[1], String(back[2]).endsWith('Pick the release notes up again.'), back[3]],
        [0, true, M3, true, 'none'], 'it resumes a conversation that is not running, with no tab');
      const opened = await relay(['--open', folder], 'Write the changelog.');
      eq([opened.code, said1(opened).startsWith('Opened: a new conversation was started and its first message sent.'), opened.out.split('\n').pop(), created.pop()],
        [0, true, `Its key: antigravity:${NEWID}`, ['antigravity', 'tab', { unshown: true }]],
        'it opens a new conversation of its own agent, an Antigravity one, started through the Antigravity source, and names it by its key');
      const shownOpen = await relay(['--open', '--show', folder], 'Read the release checklist.');
      const shownResume = await relay(['--resume', '--tab', M3], 'Pick the release notes up again.');
      eq([shownOpen.code, (did.filter((d) => d[0] === 'open').pop() || [])[4], shownResume.code, (did.filter((d) => d[0] === 'resume').pop() || [])[3]],
        [0, 'show', 0, 'tab'], 'an --open with --show opens the new conversation in front, and a --resume with --tab opens it in a tab behind');
      /* The window reads its agy at a listing of the Antigravity conversations. */
      const listed = async (version) => { agyVersion = version; await agy.s.source.listSessions({ folders: [folder] }); };
      await listed('1.5.19');
      const temp = await relay(['--open', folder, '--temp'], 'A one-off check.');
      eq([temp.code, said1(temp).startsWith('Opened: a new conversation was started'), said1(temp).endsWith(
        'It is a temporary conversation: the session list does not show it, and it is deleted from disk a while after it is closed.'),
      list.isTemporary('antigravity', NEWID)], [0, true, true, true],
      'with agy 1.5.19 in the window, an --open --temp from an Antigravity supervisor opens a temporary Antigravity conversation');
      await listed('1.5.18');
      const before = { did: did.length, created: created.length };
      const old = await relay(['--open', folder, '--temp'], 'A one-off check.');
      eq([old.code, old.out, did.length - before.did, created.length - before.created],
        [1, 'Not done: Antigravity cannot start temporary conversations here (Antigravity CLI 1.5.18 cannot delete conversations; update it to '
          + '1.5.19 or later), so nothing was started; tell the user, and open an ordinary conversation only if they want one', 0, 0],
        'with agy 1.5.18 there, the request is written and the window turns it down with the reason: no conversation is started, ordinary or not');
      await listed('1.5.19');
    }

    /* ── Archive ── */
    {
      userTyped('Archive "Docs pass".');
      const r = await relay(['--archive', M2]);
      eq([r.code, r.out, did.filter((d) => d[0] === 'archive').pop()], [0, `Archived: "Docs pass" (${M2}).`, ['archive', M2]],
        'it archives a conversation it leads when the user asked for it in the turn, the user\'s message read from its chat page');
    }

    /* ── Move to another supervisor ── */
    {
      userTyped('Give "Old branch" to the night shift conversation.');
      const r = await relay(['--transfer', TARGET, M4]);
      eq([r.code, r.out.includes(`Moved: "Old branch" (${M4}).`), table.state(sup).leads[M4] && table.state(sup).leads[M4].lead],
        [0, true, TARGET], 'it moves a conversation it leads to a Claude Code conversation at the user\'s request');
      const toAgy = await relay(['--transfer', AGM, M]);
      eq([toAgy.code, toAgy.out], [1, `Not done: ${AGM} is not a Claude Code session id; only a Claude Code conversation can be a supervisor.`],
        'a move to a conversation that is not a Claude Code one is refused before a request is written');
    }

    /* ── Draft, model ── */
    {
      const drafted = await relay(['--draft', M, '2'], 'Yes, ship it on Friday.');
      eq([drafted.code, said1(drafted), did.filter((d) => d[0] === 'draft').pop()],
        [0, 'Drafted: it is now the draft of that question in Agent Tower\'s Answer view, in the VS Code window that shows you. Nothing was sent; '
          + 'the user may change it and send it as their own answer. Tell the user in one line that it is there.', ['draft', M, '2', 'Yes, ship it on Friday.']],
        'it puts a suggested answer to a question of a conversation it leads in the Answer view');
      userTyped('Use claude-sonnet-x for "Build fixes".');
      const t = await latestTime();
      const model = await relay(['--model', M, 'claude-sonnet-x', '--said-at', t.at]);
      eq([model.code, did.filter((d) => d[0] === 'model').pop()], [0, ['model', M, 'claude-sonnet-x', '']],
        'it changes a conversation\'s model as the user asked, --said-at read from steward-peek.js --said');
    }

    /* ── Reading ── */
    {
      const claudeOne = await peek([M]);
      const agyOne = await peek([AGM]);
      eq([claudeOne.code, claudeOne.out.includes('Fix the flaky test'), agyOne.code, agyOne.out.includes('Port the lexer')], [0, true, 0, true],
        'it reads a Claude Code and an Antigravity conversation with their plans');
    }

    /* ── A handoff to it ── */
    {
      const r = await run('claude', CLM, 'steward-relay.js', ['--handoff'], 'The user asked here for a release note; that belongs to the release conversation.');
      const got = delivered.filter(([k, text]) => k === AG && text.startsWith('Handoff from')).pop();
      eq([r.code, said1(r).startsWith(`Handed off to your lead supervisor "Antigravity lead" (${AG})`), !!got && got[1].includes(`(${CLM})`)], [0, true, true],
        'a Claude Code conversation that an Antigravity supervisor leads hands off to it, and the handoff reaches that supervisor');
    }

    /* ── A handoff from an Antigravity conversation it leads ── */
    {
      const windows = process.platform === 'win32';
      /* A word as steward.js quotes it: bare when shlex.quote() leaves it so, else in single quotes, with a single quote
         inside written for a POSIX shell ('"'"'), or on Windows as PowerShell reads it, each one written twice. */
      const quote = (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w
        : windows ? `'${w.replace(/(['\u2018\u2019\u201a\u201b])/g, '$1$1')}'` : `'${w.replace(/'/g, `'"'"'`)}'`);
      /* Agent Tower's Node launcher in home folder `home`, where plan_common.launcher() looks for it: a stand-in that
         runs this Node with the words it is given. On Windows its path holds backslashes and so is quoted in the
         command, and PowerShell runs a quoted program after a pipe only with & in front. */
      const launcherIn = (home) => {
        const bin = path.join(home, '.agent-tower', 'bin');
        fs.mkdirSync(bin, { recursive: true });
        const file = path.join(bin, windows ? 'run-node.cmd' : 'run-node');
        fs.writeFileSync(file, windows ? `@"${process.execPath}" %*\r\n` : `#!/bin/sh\nexec '${process.execPath.replace(/'/g, "'\\''")}' "$@"\n`);
        if (!windows) fs.chmodSync(file, 0o755);
        return file;
      };
      const agmListeners = new Set();
      const stopAgm = agy.checks.track(AGMID, { on: (fn) => { agmListeners.add(fn); return () => agmListeners.delete(fn); } });
      /* steward.js of the Antigravity plugin in `dir`, run with `home` as the home folder, gives the note, and the
         handoff runs as it says. */
      const handoff = async (dir, home, where) => {
        const launcher = launcherIn(home);
        const homeEnv = { ...env, HOME: home, USERPROFILE: home };
        const note1 = lf(cp.spawnSync(process.execPath, [path.join(dir, 'steward.js'), '--key', AGM, '--list'], { env: homeEnv, encoding: 'utf8' }).stdout);
        const m = /do not start background work for it here: run (.+? --handoff) with (.+?) holding the user's words/.exec(note1);
        const [command, how] = m ? [m[1], m[2]] : ['', ''];
        const program = quote(launcher);
        eq([how, command],
          [windows ? 'a single-quoted here-string piped into it (set $OutputEncoding = [Text.UTF8Encoding]::new($false) first; the closing \'@ in column 1)'
            : 'a here-document', `${windows && program !== launcher ? '& ' : ''}${program} ${quote(path.join(dir, 'steward-relay.js'))} --handoff`],
          `an Antigravity conversation an Antigravity supervisor leads${where} is given the handoff command of its own plugin, with Agent Tower's `
            + 'Node launcher in the home folder, the words to go in a here-document, or on Windows in a here-string piped into it after $OutputEncoding '
            + 'is set to UTF-8, each quoted word in single quotes as PowerShell reads them and the quoted program with & in front');
        /* The line as the note says to write it, the encoding set only when the note asks for it. */
        const handed = 'The user asked here for the release dates (发版日期); that is the release conversation\'s work.';
        const encoding = how.includes('$OutputEncoding = [Text.UTF8Encoding]::new($false)') ? '$OutputEncoding = [Text.UTF8Encoding]::new($false)\n' : '';
        const line = windows ? `${encoding}@'\n${handed}\n'@ | ${command}` : `${command} <<'EOF'\n${handed}\nEOF`;
        const before = delivered.length;
        const kid = windows
          ? cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(line, 'utf16le').toString('base64')],
            { env: { ...homeEnv, [AGENV]: AGMID }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
          : cp.spawn('/bin/sh', ['-c', line], { env: { ...homeEnv, [AGENV]: AGMID }, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        kid.stdout.on('data', (d) => { out += d; });
        let busy = false;
        const seen = new Set();
        const timer = setInterval(async () => {
          if (busy) return;
          busy = true;
          try {
            let names = [];
            try { names = fs.readdirSync(relayDir); } catch (_) { names = []; }
            const fresh = names.filter((n) => /^[0-9a-f-]{36}\.v4\.json$/.test(n) && !seen.has(n));
            if (fresh.length) {
              for (const n of fresh) seen.add(n);
              const ev = { type: 'toolCall', name: 'run_command', id: `call-${++calls}`, input: { CommandLine: line } };
              for (const fn of agmListeners) fn(ev);
              await svc.pass();
            }
          } finally { busy = false; }
        }, 50);
        const code = await new Promise((r) => kid.on('close', r));
        clearInterval(timer);
        while (busy) await new Promise((r) => setTimeout(r, 20));
        const got = delivered.slice(before).filter(([k, text]) => k === AG && text.startsWith('Handoff from') && text.includes(`(${AGM})`)).pop();
        eq([code, lf(out).trim().split('\n')[0].startsWith(`Handed off to your lead supervisor "Antigravity lead" (${AG})`), !!got && got[1].includes(handed)],
          [0, true, true], `run as its run_command call${where}, that command writes a handoff the window confirms, and the handoff reaches the lead `
            + 'with the words as written');
      };
      try {
        await handoff(hooks.agy, tmp('agy-scope-node-home'), '');
        /* The plugin and the launcher under a home folder whose name holds a straight and a curly apostrophe. */
        const odd = path.join(tmp('agy-scope-home'), 'O\'Brien\u2019s');
        await handoff(copy(path.join(root, 'chat', 'antigravity-plugin', 'agent-work-plan', 'hooks'),
          path.join(odd, '.gemini', 'config', 'plugins', 'agent-work-plan', 'hooks')), odd, ' from a home folder named O\'Brien\u2019s');
      } finally {
        stopAgm();
      }
    }
  } finally {
    stopAgy(); stopClaude();
    svc.dispose();
    typedLast.dispose();
    agy.s.dispose(); claude.s.dispose();
    if (typeof list.dispose === 'function') list.dispose();
  }
};
