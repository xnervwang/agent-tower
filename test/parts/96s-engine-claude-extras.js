// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation gives besides its chat (src/engines/claude/extras.js and the files it uses): the files
 * it changed with its file tools and the lines added and removed, how long its prompt cache stays warm, the program's
 * Status, Sandbox, Skills and Plugins dialogs, auto mode's offer to become the default, the dialog of auto mode's
 * built-in classifier and a call auto mode refused. The messages are shaped like those of Claude Code 2.1.346 run with
 * stream-json, with made-up ids and paths; the program is a stand-in in this process (scripted() below).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a99';

/*
 * A spawn that starts a stand-in program in this process: `script(api)` runs once per start, api.next(pred) resolves
 * with the next line the conversation writes that `pred` accepts, api.out(msg) writes one to it, api.args and api.env
 * are what it was started with. `answers` gives the response to a control request by its subtype; the others are
 * answered with success.
 */
function scripted(script, answers = {}) {
  const starts = [];
  const spawn = (command, args, o = {}) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 61000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args, env: o.env || {}, seen,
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
        if (sub) {
          const a = answers[sub];
          const r = typeof a === 'function' ? a(m.request) : a !== undefined ? a
            : sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: true }], current_permission_mode: 'default' }
              : sub === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
          answer(m.request_id, r);
        }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, ok, bad, tmp, wait, root }) => {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'line-diff.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'session-changes.js'));
  const P = require(path.join(root, 'src', 'engines', 'claude', 'prompt-cache.js'));
  const D = require(path.join(root, 'src', 'engines', 'claude', 'program-dialogs.js'));
  const X = require(path.join(root, 'src', 'engines', 'claude', 'extras.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const T0 = Date.parse('2026-12-10T09:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();

  /* ---------- the lines added and removed ---------- */
  eq(L.countLines('a\nb\nc\n', 'a\nB\nc\nd\n'), { added: 2, removed: 1, exact: true }, 'a changed line is one removed and one added, a new line one added');
  eq(L.countLines(null, 'x\ny'), { added: 2, removed: 0, exact: true }, 'a new file adds all its lines, the last one without a line end too');
  eq(L.countLines('x\r\ny\r\n', 'x\ny\n'), { added: 0, removed: 0, exact: true }, 'CRLF and LF line ends count as the same');
  {
    const a = Array.from({ length: 400 }, (_, i) => `l${i}`).join('\n');
    const b = Array.from({ length: 400 }, (_, i) => (i % 2 ? `m${i}` : `l${i}`)).join('\n');
    eq(L.countLines(a, b), { added: 200, removed: 200, exact: true }, 'every other line changed counts each change once');
    eq(L.countLines(a, b, { maxEdits: 10 }), { added: 200, removed: 200, exact: false }, 'past the edit limit the counts are those of an unordered comparison, marked as not exact');
  }

  /* ---------- the files a conversation changed ---------- */
  eq([S.changeOf({ filePath: '/w/a', oldString: 'x', newString: 'y', originalFile: 'x\n', structuredPatch: [] }), S.changeOf({ type: 'create', filePath: '/w/n', content: 'hi' }),
    S.changeOf({ type: 'update', filePath: '/w/u', content: 'hi', originalFile: null }), S.changeOf({ notebook_path: '/w/nb.ipynb', cell_id: 'c1', new_source: 'x', original_file: '{}' }),
    S.changeOf({ type: 'text', file: { filePath: '/w/a' } }), S.changeOf('Error: no')],
  [{ path: '/w/a', before: 'x\n' }, { path: '/w/n', before: null }, { path: '/w/u', before: undefined }, { path: '/w/nb.ipynb', before: '{}' }, null, null],
  'a file tool\'s account names the file and what it was: its text, no file for a Write that created it, unknown when the account leaves it out; a Read\'s account and an error are not changes');
  {
    const w = tmp('changes-work');
    const config = tmp('changes-config');
    const sid = SID;
    const proj = path.join(config, 'projects', 'p');
    fs.mkdirSync(proj, { recursive: true });
    const transcript = path.join(proj, `${sid}.jsonl`);
    const file = (n) => path.join(w, n);
    fs.writeFileSync(file('edited.txt'), 'one\nTWO\nthree\nfour\n');
    fs.writeFileSync(file('created.txt'), 'hello\n');
    fs.writeFileSync(file('backed.txt'), 'kept\nnew\n');
    fs.writeFileSync(file('named.txt'), 'b\n');
    fs.writeFileSync(file('big.txt'), 'same\n');
    fs.writeFileSync(file('sub.txt'), 'by a subagent, after\n');
    fs.writeFileSync(file('rel.txt'), 'relative after\n');
    const fh = path.join(config, 'file-history', sid);
    fs.mkdirSync(fh, { recursive: true });
    fs.writeFileSync(path.join(fh, 'aaaaaaaaaaaaaaaa@v1'), 'kept\nold\n');
    fs.writeFileSync(path.join(fh, `${S.backupStem(file('named.txt'))}@v2`), 'a later copy\n');
    fs.writeFileSync(path.join(fh, `${S.backupStem(file('named.txt'))}@v1`), 'a\n');
    fs.writeFileSync(path.join(fh, 'bbbbbbbbbbbbbbbb@v1'), 'relative before\n');
    const rec = (r) => JSON.stringify(r);
    fs.writeFileSync(transcript, [
      rec({ type: 'file-history-snapshot', messageId: 'u1', snapshot: { messageId: 'u1', trackedFileBackups: {
        [file('backed.txt')]: { backupFileName: 'aaaaaaaaaaaaaaaa@v1', version: 1, backupTime: iso(1) },
        'rel.txt': { backupFileName: 'bbbbbbbbbbbbbbbb@v1', version: 1, backupTime: iso(1) },
        [file('gone-new.txt')]: { backupFileName: null, version: 1, backupTime: iso(1) } }, timestamp: iso(1) }, isSnapshotUpdate: true, cwd: w }),
      rec({ type: 'user', timestamp: iso(2), cwd: w, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] }, toolUseResult: { filePath: file('backed.txt'), oldString: 'old', newString: 'new', originalFile: 'kept\nold\n', structuredPatch: [] } }),
      rec({ type: 'user', timestamp: iso(3), cwd: w, message: { role: 'user', content: [] }, toolUseResult: { filePath: file('named.txt'), oldString: 'a', newString: 'b', originalFile: null, structuredPatch: [] } }),
      rec({ type: 'user', timestamp: iso(4), cwd: w, message: { role: 'user', content: [] }, toolUseResult: { filePath: file('big.txt'), oldString: 'x', newString: 'y', originalFile: null, structuredPatch: [] } }),
      rec({ type: 'user', timestamp: iso(5), cwd: w, message: { role: 'user', content: [] }, toolUseResult: { type: 'create', filePath: file('gone-new.txt'), content: 'x', originalFile: null } }),
      '{"type":"user","toolUseResult": not json',
    ].join('\n') + '\n');
    const subs = path.join(proj, sid, 'subagents');
    fs.mkdirSync(subs, { recursive: true });
    fs.writeFileSync(path.join(subs, 'agent-x.jsonl'), rec({ type: 'user', isSidechain: true, timestamp: iso(6), cwd: w, message: { role: 'user', content: [] }, toolUseResult: { type: 'update', filePath: file('sub.txt'), content: 'x', originalFile: 'by a subagent, before\n' } }) + '\n');
    const heard = [];
    const sc = S.createSessionChanges({ sessionId: () => sid, transcript: () => transcript, configDir: () => config, cwd: w, onChange: (s) => heard.push(s) });
    sc.note({ type: 'user', timestamp: iso(10), tool_use_result: { filePath: file('edited.txt'), oldString: 'two', newString: 'TWO', originalFile: 'one\ntwo\nthree\n', structuredPatch: [] }, message: { content: [] } });
    sc.note({ type: 'user', timestamp: iso(11), tool_use_result: { filePath: file('edited.txt'), oldString: 'three', newString: 'three\nfour', originalFile: 'one\nTWO\nthree\n', structuredPatch: [] }, message: { content: [] } });
    sc.note({ type: 'user', timestamp: iso(12), tool_use_result: { type: 'create', filePath: file('created.txt'), content: 'hello\n', originalFile: null }, message: { content: [] } });
    sc.note({ type: 'user', timestamp: iso(13), tool_use_result: { filePath: file('big.txt'), oldString: 'x', newString: 'y', originalFile: 'not the first\n', structuredPatch: [] }, message: { content: [] } });
    sc.dispose();
    const s = await sc.count();
    const rows = Object.fromEntries(s.files.map((f) => [path.basename(f.path), [f.state, f.added, f.removed]]));
    eq(rows, { 'backed.txt': ['modified', 1, 1], 'big.txt': ['unknown', 0, 0], 'created.txt': ['created', 1, 0], 'edited.txt': ['modified', 2, 1], 'named.txt': ['modified', 1, 1], 'rel.txt': ['modified', 1, 1], 'sub.txt': ['modified', 1, 1] },
      'each file is compared with what it was before the conversation first changed it: its checkpoint (named in a snapshot record, by a path relative to the folder, or found by its name, the lowest version), else the first account that has its text; a file whose first account has no text is unknown, and one created and gone again is left out');
    eq([s.added, s.removed, heard.length], [7, 5, 1], 'the summary adds up the files\' lines, and is heard once');
    const again = await sc.count();
    eq(heard.length, 1, 'counting again with nothing changed is not heard again');
    fs.writeFileSync(file('created.txt'), 'hello\nworld\n');
    fs.unlinkSync(file('edited.txt'));
    const after = await sc.count();
    eq(after.files.filter((f) => /created|edited/.test(f.path)).map((f) => [path.basename(f.path), f.state, f.added, f.removed]), [['created.txt', 'created', 2, 0], ['edited.txt', 'deleted', 0, 3]],
      'the files are compared as they are on disk now: a file changed again counts its new lines, a deleted one all the lines it had');
    eq(heard.length, 2, 'a changed summary is heard');
    eq(again.files.length, 7, 'the summary lists the files that are not unchanged');
    const t = await sc.text(file('backed.txt'));
    eq([t.state, t.before, t.now], ['modified', 'kept\nold\n', 'kept\nnew\n'], 'a file\'s two sides for its diff: what it was and what it is now');
    eq(await sc.text(file('nothing.txt')), null, 'a file the conversation did not change has no sides');
    const c2 = await sc.text(file('edited.txt'));
    eq([c2.state, c2.before, c2.now], ['deleted', 'one\ntwo\nthree\n', null], 'a deleted file has no side now');
  }
  {
    const w = tmp('changes-big');
    const f = path.join(w, 'huge.bin');
    fs.writeFileSync(f, Buffer.from([1, 0, 2, 0]));
    const sc = S.createSessionChanges({ sessionId: () => SID, transcript: () => '', configDir: () => '', cwd: w });
    sc.note({ type: 'user', tool_use_result: { type: 'update', filePath: f, content: 'x', originalFile: 'text\n' }, message: { content: [] } });
    sc.dispose();
    eq((await sc.count()).files.map((x) => x.state), ['binary'], 'a file that is not text is not counted');
  }

  /* ---------- the prompt cache ---------- */
  {
    const heard = [];
    let now = T0;
    const pc = P.createPromptCache({ onChange: (r) => heard.push(r), now: () => now });
    eq([pc.record(), pc.stateAt(T0)], [null, { state: 'unknown' }], 'before any call the cache\'s state is unknown');
    pc.note({ type: 'system', subtype: 'status', status: 'requesting', written_at: iso(0) }, T0 + 50);
    pc.note({ type: 'stream_event', event: { type: 'message_start', message: { id: 'm1', usage: { input_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 500, cache_creation: { ephemeral_5m_input_tokens: 500, ephemeral_1h_input_tokens: 0 } } } } }, T0 + 2000);
    pc.note({ type: 'assistant', message: { id: 'm1', model: 'claude-fake-1', usage: { input_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 500, cache_creation: { ephemeral_5m_input_tokens: 500 } } } }, T0 + 3000);
    eq(pc.record(), { messageId: 'm1', anchorAt: T0, ttl: '5m', ttlMs: 300000, expiresAt: T0 + 300000, recacheTokens: 1502 },
      'a call that wrote the five-minute cache keeps it warm five minutes from when its request was made; the frames of one call keep the time of its first');
    eq(heard.length, 1, 'the record is heard once for the call');
    eq(pc.stateAt(T0 + 61000), { state: 'warm', ttl: '5m', msLeft: 239000, minutesLeft: 4, expiresAt: T0 + 300000 }, 'within its lifetime the cache is warm, with the minutes left');
    eq(pc.stateAt(T0 + 540000), { state: 'cold', reason: 'expired', idleMs: 540000, recacheTokens: 1502 }, 'after it the cache is cold: idle that long, and the next message writes the call\'s tokens again');
    pc.note({ type: 'assistant', parent_tool_use_id: 'tu-agent', message: { id: 's1', model: 'claude-fake-1', usage: { input_tokens: 9, cache_creation: { ephemeral_1h_input_tokens: 9 } } } }, T0 + 4000);
    pc.note({ type: 'assistant', message: { id: 'syn', model: '<synthetic>', usage: { input_tokens: 9 } } }, T0 + 4000);
    eq(pc.record().messageId, 'm1', 'a subagent\'s call and a reply the program made up are not the conversation\'s calls');
    pc.note({ type: 'user', timestamp: iso(10000), message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } }, T0 + 10000);
    pc.note({ type: 'assistant', message: { id: 'm2', model: 'claude-fake-1', usage: { input_tokens: 3, cache_read_input_tokens: 1500, cache_creation_input_tokens: 0 } } }, T0 + 12000);
    eq([pc.record().anchorAt, pc.record().ttl], [T0 + 10000, '5m'], 'a call that only read the cache keeps the lifetime the one before set, from when its request was made');
    pc.note({ type: 'assistant', message: { id: 'm3', model: 'claude-fake-1', usage: { input_tokens: 3, cache_read_input_tokens: 10, cache_creation_input_tokens: 40, cache_creation: { ephemeral_1h_input_tokens: 40 } } } }, T0 + 20000);
    eq([pc.record().ttl, pc.record().expiresAt], ['1h', T0 + 20000 + 3600000], 'a call that wrote the one-hour cache keeps it an hour');
    pc.note({ type: 'assistant', message: { id: 'm4', model: 'claude-fake-1', usage: { input_tokens: 3, output_tokens: 5 } } }, T0 + 30000);
    eq([pc.record().ttl, pc.stateAt(T0 + 31000).state], [undefined, 'unknown'], 'a call that neither read nor wrote the cache leaves its state unknown');
    pc.note({ type: 'system', subtype: 'compact_boundary' }, T0 + 40000);
    eq(pc.stateAt(T0 + 100000), { state: 'cold', reason: 'compacted', idleMs: 60000 }, 'a compaction leaves the cache cold');
    pc.note({ type: 'assistant', message: { id: 'm5', model: 'claude-fake-1', usage: { input_tokens: 3, cache_creation_input_tokens: 40, cache_creation: { ephemeral_5m_input_tokens: 40 } } } }, T0 + 50000);
    eq(pc.stateAt(T0 + 51000).state, 'warm', 'until the next call');
  }
  {
    const d = tmp('cache-transcript');
    const f = path.join(d, `${SID}.jsonl`);
    fs.writeFileSync(f, [
      { type: 'user', timestamp: iso(0), message: { role: 'user', content: 'hi' } },
      { type: 'assistant', timestamp: iso(4000), message: { id: 'a1', model: 'claude-fake-1', usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 100, cache_creation: { ephemeral_1h_input_tokens: 100 } } } },
      { type: 'assistant', isSidechain: true, timestamp: iso(5000), message: { id: 'a2', model: 'claude-fake-1', usage: { input_tokens: 1, cache_creation: { ephemeral_5m_input_tokens: 9 } } } },
    ].map((r) => JSON.stringify(r)).join('\n') + '\n');
    const pc = P.createPromptCache();
    pc.fromTranscript(f);
    eq(pc.record(), { messageId: 'a1', anchorAt: T0, ttl: '1h', ttlMs: 3600000, expiresAt: T0 + 3600000, recacheTokens: 101 }, 'a conversation opened again takes the record its transcript\'s last call of its own leaves');
  }

  /* ---------- the program's dialogs ---------- */
  eq(D.statusOf({ sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }, { label: 'cwd', value: '/w' }, { nope: 1 }] }, null] }),
    { sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }, { label: 'cwd', value: '/w' }] }] }, 'get_status\'s sections and rows as the program gives them');
  eq(D.skillsOf({ skills: [{ name: 'p:s', display_name: 'p:s', description: 'd', source: 'plugin', tokens: 22, state: 'on', locked_by: 'plugin', advertised: true, handles: { aliases: ['s'] } }, { name: 'u', source: 'user', tokens: 9 }] }),
    [{ name: 'p:s', displayName: 'p:s', description: 'd', source: 'plugin', tokens: 22, state: 'on', advertised: true, lockedBy: 'plugin', aliases: ['s'] },
      { name: 'u', displayName: 'u', description: '', source: 'user', tokens: 9, state: 'on', advertised: true }], 'each skill with its source, its size in tokens, whether it is on and what locks it');
  eq(D.sandboxOf({ supported: true, enabled: false, mode: 'disabled', unsandboxed_fallback: true, excluded_commands: ['docker'], restrictions: { network_allowed_domains: ['example.com'] }, dependencies: { errors: [], warnings: ['w'] } }),
    { supported: true, enabled: false, enabledInSettings: false, mode: 'disabled', locked: false, overridesLocked: false, policyOrigins: [], autoAllowAvailable: false, noSandboxAllowed: false, unsandboxedFallback: true,
      excludedCommands: ['docker'], dependencies: { errors: [], warnings: ['w'] },
      restrictions: { denyRead: [], allowRead: [], allowWrite: [], denyWrite: [], allowedDomains: ['example.com'], deniedDomains: [], networkManaged: false, unixSockets: [], allowAllUnixSockets: false } },
    'the sandbox\'s settings, named as the engine names its fields');
  eq(D.mcpOf({ mcpServers: [{ name: 'fs', status: 'connected', scope: 'user', tools: [{}, {}] }, { name: 'bad', status: 'failed', error: 'spawn ENOENT' }] }),
    [{ name: 'fs', status: 'connected', scope: 'user', tools: 2 }, { name: 'bad', status: 'failed', error: 'spawn ENOENT' }], 'each MCP server with its state');
  {
    const models = [{ value: 'default', resolvedModel: 'm1', supportsAutoMode: true }, { value: 'haiku', resolvedModel: 'm2', supportsAutoMode: false }];
    eq(D.autoModeOf({ models, auto_default_nudge: 'acceptEdits', auto_default_notice_seen: false, current_permission_mode: 'acceptEdits' }),
      { nudge: 'acceptEdits', noticeSeen: false, fromDefaultFallback: false, available: 'available' }, 'the program\'s offer to make auto mode the default names the mode the user is in');
    eq(D.autoModeOf({ models, bypass_auto_offer: { is_free: true, asks_reason: true }, current_permission_mode: 'bypassPermissions' }).nudge, 'bypassLaunch', 'its offer to use auto mode instead of bypassing permissions');
    eq(D.autoModeOf({ models, auto_default_nudge: 'default' }, { answered: true }).nudge, '', 'an offer the user answered is not made again');
    eq([D.autoModeOf({ models }, { effective: { permissions: { disableAutoMode: 'disable' } } }).available, D.autoModeOf({ models }, { model: 'm2' }).available, D.autoModeOf(null).available],
      ['settings', 'model', 'unknown'], 'auto mode is out when the settings turn it off or the model cannot run it');
    eq(D.autoModeOf({ models, permission_mode_from_default_fallback: true, current_permission_mode: 'auto' }).fromDefaultFallback, true, 'it says when the program fell back to auto mode as the default');
  }
  eq(D.dialogOf({ dialog_kind: 'auto_mode_server_fallback', payload: { title: '', paragraphs: [], helpUrl: 'https://evil.example/x' } }, 'r1'),
    { type: 'dialog', requestId: 'r1', kind: 'autoModeFallback', title: '', paragraphs: [D.FALLBACK_TEXT], choices: [{ id: 'continue', label: 'Continue' }, { id: 'interrupt', label: 'Stop', declines: true }] },
    'auto mode\'s built-in classifier asks Continue or Stop, in Claude Code\'s words when the program gives none, and only a Claude or Anthropic help link is kept');
  eq(D.dialogOf({ dialog_kind: 'fable_overage_consent_prompt' }, 'r2'), null, 'a dialog kind the engine cannot put is no card');
  eq(X.blockedReason('Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Data Exfiltration]. If you have other tasks that don\'t depend on this action, continue working on those. IMPORTANT: ...'),
    '[Data Exfiltration].', 'the reason auto mode\'s classifier gave for refusing a call is read from its result');
  eq(X.blockedReason('Exit code 1'), null, 'any other result is not a refusal');
  {
    const calls = [];
    const run = async (command, args) => {
      calls.push(args.join(' '));
      if (args.includes('--locked-off')) throw new Error("error: unknown option '--locked-off'");
      if (args.includes('marketplace')) return { stdout: JSON.stringify([{ name: 'demo-market', source: 'directory', path: '/m' }]) };
      return { stdout: JSON.stringify({ installed: [{ id: 'demo@demo-market', version: '1.0.0', scope: 'user', enabled: true }, { id: 'cc-plugin-verbs@builtin', version: 'unknown', scope: 'user', enabled: true, displayName: 'Spinner verbs', summary: 'The words', category: 'interface' }],
        available: [{ pluginId: 'other@demo-market', name: 'other', description: 'Another', marketplaceName: 'demo-market' }] }) };
    };
    const r = await D.listPlugins({ launch: (args) => ({ command: '/fake/claude', args: ['--wrapped', ...args], env: {} }), cwd: '/w', available: true, run });
    eq(r, { installed: [{ id: 'demo@demo-market', name: 'demo', marketplace: 'demo-market', version: '1.0.0', scope: 'user', enabled: true },
      { id: 'cc-plugin-verbs@builtin', name: 'cc-plugin-verbs', marketplace: 'builtin', version: 'unknown', scope: 'user', enabled: true, displayName: 'Spinner verbs', summary: 'The words', category: 'interface', builtin: true }],
    available: [{ id: 'other@demo-market', name: 'other', description: 'Another', marketplace: 'demo-market' }], marketplaces: [{ name: 'demo-market', source: 'directory', path: '/m' }] },
    'the plugins of the program\'s command line: the installed ones with whether each is on, the marketplaces\' others, and the marketplaces');
    eq(calls, ['--wrapped plugin list --json --available --locked-off', '--wrapped plugin list --json --available', '--wrapped plugin marketplace list --json'],
      'the list asks without the locked plugins first, as Claude Code\'s panel does, and again without that option for a program that does not know it, through the channel\'s program and arguments');
    const failed = await D.listPlugins({ launch: () => null, cwd: '/w', marketplaces: false });
    eq(failed.error, 'No Claude Code program was found.', 'without a program the list says so');
  }

  /* ---------- a conversation of the engine ---------- */
  const config = tmp('extras-config');
  const store = tmp('extras-store');
  const work = tmp('extras-work');
  const target = path.join(work, 'a.txt');
  fs.writeFileSync(target, 'one\nTWO\n');
  fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ model: 'x' }));
  const inits = [];
  const answers = {
    initialize: (req) => (inits.push(req), { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: true }], current_permission_mode: 'default', auto_default_nudge: 'default' }),
    get_status: { sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }] }] },
    export_conversation: { text: '\n❯ edit a.txt\n\n● Edited a.txt.', default_filename: '2026-12-10-090000-edit-atxt.txt' },
    mcp_status: { mcpServers: [{ name: 'fs', status: 'connected' }] },
    get_skills_dialog: { skills: [{ name: 'demo', source: 'user', tokens: 5, state: 'on' }] },
    get_sandbox_dialog: { supported: true, enabled: true, mode: 'auto-allow' },
    get_settings: { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {}, errors: [{ file: '/w/.claude/settings.json', path: 'permissions.allow', message: 'Expected array, but received string' }] },
  };
  const turn = async (api, msg) => {
    api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: work });
    api.out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: msg.message.content[0].text }] }, session_id: SID, uuid: msg.uuid, isReplay: true });
    api.out({ type: 'system', subtype: 'status', status: 'requesting', written_at: new Date().toISOString(), session_id: SID });
    api.out({ type: 'stream_event', event: { type: 'message_start', message: { id: 'msg-1', usage: { input_tokens: 3, cache_read_input_tokens: 100, cache_creation_input_tokens: 50, cache_creation: { ephemeral_1h_input_tokens: 50 } } } }, session_id: SID });
    api.out({ type: 'assistant', message: { id: 'msg-1', model: 'claude-fake-1', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-1', name: 'Edit', input: { file_path: target, old_string: 'two', new_string: 'TWO' } }], usage: { input_tokens: 3, cache_read_input_tokens: 100, cache_creation_input_tokens: 50, cache_creation: { ephemeral_1h_input_tokens: 50 } } }, parent_tool_use_id: null, session_id: SID });
    api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-1', content: 'The file was edited.' }] }, parent_tool_use_id: null, session_id: SID, timestamp: new Date().toISOString(),
      tool_use_result: { filePath: target, oldString: 'two', newString: 'TWO', originalFile: 'one\ntwo\n', structuredPatch: [{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: [' one', '-two', '+TWO'] }] } });
    api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-2', is_error: true, content: 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Undermining Oversight]. If you have other tasks that don\'t depend on this action, continue working on those. More words.' }] }, parent_tool_use_id: null, session_id: SID });
    api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
  };
  const fake = scripted(async (api) => {
    const msg = await api.next((m) => m.type === 'user');
    await turn(api, msg);
  }, answers);
  /* The program is a file that is there, which a conversation checks before a start; the fake spawn runs the turns. */
  /* The file checkpoints are off in the window's environment and in the channel's, which the program's start turns on
     again. */
  const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '0' }, storageDir: store,
    channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: { CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: 'false', KEPT: 'yes' } }], log: () => {}, spawn: fake.spawn });
  eq(['listPlugins', 'setUserDialogs'].map((n) => engine.remoteCalls.includes(n) && typeof engine[n] === 'function'), [true, true], 'the engine lets a window list the plugins and name the dialogs it draws');
  eq(await engine.setUserDialogs(['auto_mode_server_fallback', 'made_up']), ['auto_mode_server_fallback'], 'only the dialog kinds the engine can put are kept');
  const c = await engine.createSession(work, {});
  eq([X.FIELDS.every((n) => c.remoteFields.includes(n) && typeof c[n] === 'function'), X.CALLS.every((n) => c.remoteCalls.includes(n) && typeof c[n] === 'function')], [true, true],
    'a conversation\'s new fields and calls are named for the conversation host');
  const evs = [];
  c.on((ev) => evs.push(ev));
  await withTimeout(c.send('edit a.txt'), 5000, 'the turn');
  const api = fake.starts[0];
  eq([api.env.CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING, api.env.KEPT], ['true', 'yes'],
    'the program starts with its file checkpoints on, as Claude Code\'s panel starts it, though the environment and the channel turned them off; the channel\'s other variables are kept');
  const s = await c.readSessionChanges();
  eq([s.files.map((f) => [path.basename(f.path), f.state, f.added, f.removed]), s.added, s.removed], [[['a.txt', 'modified', 1, 1]], 1, 1],
    'the file the turn edited is counted against what it was before');
  await wait(400);
  const changes = evs.filter((e) => e.type === 'sessionChanges');
  eq(changes.length >= 1 && changes[changes.length - 1].added, 1, 'a sessionChanges event says the summary');
  eq(changes.every((e) => e.files.length > 0), true, 'a summary of no files, before the edit, is no event');
  eq([c.sessionChanges().count, c.sessionChanges().added, c.sessionChanges().removed], [1, 1, 1], 'sessionChanges() answers with the last totals at once');
  const pc = evs.filter((e) => e.type === 'promptCache');
  eq([pc.length, c.promptCache().ttl, c.promptCache().recacheTokens], [1, '1h', 153], 'the call\'s prompt cache record is a promptCache event and promptCache()');
  eq(evs.filter((e) => e.type === 'autoModeBlock').map((e) => [e.toolId, e.reason]), [['tu-2', '[Undermining Oversight].']], 'a call auto mode refused is an autoModeBlock event with the reason');
  eq(await c.statusInfo(), { sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }] }], mcpServers: [{ name: 'fs', status: 'connected' }],
    settingsErrors: [{ file: '/w/.claude/settings.json', path: 'permissions.allow', message: 'Expected array, but received string' }] }, 'the Status dialog\'s sections, MCP servers and the settings files\' errors, from the program');
  eq(await c.exportConversation(), { text: '\n❯ edit a.txt\n\n● Edited a.txt.', filename: '2026-12-10-090000-edit-atxt.txt' },
    'Export session\'s text is the whole conversation as the program\'s own export writes it, with the name it offers, as Claude Code\'s panel asks for it');
  eq(await c.skillsInfo(), { skills: [{ name: 'demo', displayName: 'demo', description: '', source: 'user', tokens: 5, state: 'on', advertised: true }] }, 'the Skills dialog\'s skills');
  eq((await c.sandboxInfo()).mode, 'auto-allow', 'the Sandbox dialog\'s settings');
  eq(c.autoMode().nudge, 'default', 'the program\'s offer to make auto mode the default');
  eq(inits.length ? inits[0].supportedDialogKinds : 'not seen', ['auto_mode_server_fallback'], 'the program is told the dialog kinds a page draws');
  /* auto mode's built-in classifier asks whether to go on. */
  {
    const asked = 'dlg-1';
    api.out({ type: 'control_request', request_id: asked, request: { subtype: 'request_user_dialog', dialog_kind: 'auto_mode_server_fallback', payload: { title: 'Auto mode', paragraphs: ['Billed.'], helpUrl: 'https://code.claude.com/docs/x' } } });
    await wait(50);
    const card = evs.find((e) => e.type === 'dialog');
    eq(card && [card.requestId, card.kind, card.title, card.paragraphs, card.helpUrl], [asked, 'autoModeFallback', 'Auto mode', ['Billed.'], 'https://code.claude.com/docs/x'], 'the dialog is a dialog event with the program\'s words');
    eq([c.respondDialog(asked, 'nonsense'), c.respondDialog(asked, 'continue'), c.respondDialog(asked, 'continue')], [false, true, false], 'it is answered once with one of its choices');
    const back = await withTimeout(api.next((m) => m.type === 'control_response' && m.response.request_id === asked), 2000, 'the answer');
    eq(back.response.response, { behavior: 'completed', result: 'continue' }, 'the program gets the choice');
    eq(evs.filter((e) => e.type === 'dialogSettled').map((e) => e.choice), ['continue'], 'and a dialogSettled event says it');
    api.out({ type: 'control_request', request_id: 'dlg-2', request: { subtype: 'request_user_dialog', dialog_kind: 'blocked_call', payload: {} } });
    const other = await withTimeout(api.next((m) => m.type === 'control_response' && m.response.request_id === 'dlg-2'), 2000, 'the other answer');
    eq(other.response.response, { behavior: 'cancelled' }, 'a dialog kind no page draws is cancelled at once');
  }
  /* Accepting the offer makes auto mode the conversation's mode and the default of the next ones. */
  {
    eq(await c.answerAutoDefault('accept'), true, 'the offer is accepted');
    const sw = await withTimeout(api.next((m) => m.type === 'control_request' && m.request.subtype === 'set_permission_mode'), 2000, 'the mode switch');
    eq(sw.request.mode, 'auto', 'the conversation switches to auto mode');
    eq(JSON.parse(fs.readFileSync(path.join(config, 'settings.json'), 'utf8')), { model: 'x', permissions: { defaultMode: 'auto' } }, 'auto mode is written as the default of the user settings, the rest of them kept');
    eq(c.autoMode().nudge, '', 'the offer is not made again');
    eq(JSON.parse(fs.readFileSync(path.join(store, 'claude-auto-mode.json'), 'utf8')).choice, 'accept', 'and the answer is kept in the engine\'s storage folder');
  }
  {
    const e = X.createExtras();
    const V = 'CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING';
    const given = { A: '1', [V]: 'false' };
    const out = e.envOf(given);
    eq([e.envOf({ A: '1' })[V], out[V], e.envOf({ [V]: '0' })[V], e.envOf({ [V]: '' })[V], out.A, given[V]], ['true', 'true', 'true', 'true', '1', 'false'],
      'the file checkpoints are always turned on, as Claude Code\'s panel turns them on, whatever the environment says; the rest of it is kept and the given one not changed');
    const ch = { name: 'Claude Code', program: '', args: [], env: { [V]: '0', B: '2' } };
    const plain = { name: 'Other', program: '', args: [], env: { B: '2' } };
    eq([e.channelOf(ch).env, ch.env[V], e.channelOf(ch).name, e.channelOf(plain) === plain, e.channelOf(null)], [{ [V]: 'true', B: '2' }, '0', 'Claude Code', true, null],
      'a channel whose environment turns the file checkpoints off has them on again, its other variables kept; a channel that does not name them is left as it is');
    eq(e.wire(() => ({})).initialize(), {}, 'without dialog kinds named, the initialize request has none');
  }
  await engine.dispose();
  ok('the engine with its extras disposes');

  /* ---------- through the conversation host ---------- */
  {
    const H = (f) => require(path.join(root, 'src', 'agent-host', f));
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const { createRunners } = H('runners.js');
    const remote = H('remote.js');
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const { fakeProgram } = require('./96b-engine-claude.js');
    const fakeFile = path.join(tmp('extras-host-fake'), 'fake-claude.js');
    fs.writeFileSync(fakeFile, `'use strict';\n(${fakeProgram.toString()})();\n`);
    const chan = { name: 'Fake', program: process.execPath, args: [fakeFile], env: { FAKE_CHANNEL: 'Fake' } };
    const henv = { ...process.env, CLAUDE_CONFIG_DIR: tmp('extras-host-config') };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete henv[k];
    const base = tmp('extras-host');
    const d = dirs(base);
    const logs = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => logs.push(l) });
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), runners, idleConversationMs: 300, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env: henv, storageDir: tmp('extras-host-store'), spawn: runners.spawn, log: () => {} } } }) });
    await host.listen();
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
    try {
      const hc = await w.createSession(tmp('extras-host-cwd'), {});
      await hc.history();
      await withTimeout(hc.send('hello'), 10000, 'the turn through the host');
      eq(X.FIELDS.concat(X.CALLS).map((n) => typeof hc[n]), X.FIELDS.concat(X.CALLS).map(() => 'function'), 'a window\'s copy of the conversation has its fields and calls');
      /* The files are counted SETTLE_MS after the conversation opens and after each turn, and the count reaches the window
         with the next snap, so the field is either not counted yet or a count of no files. */
      const sc = hc.sessionChanges();
      eq([sc === null || (sc.count === 0 && sc.added === 0 && sc.removed === 0), hc.promptCache()], [true, null],
        'its fields come with its snap: no files changed, whether counted yet or not, and no cached call yet');
      eq((await hc.readSessionChanges()).files, [], 'a call goes to the engine in the host and its answer comes back');
      eq(await hc.statusInfo(), { error: 'Unsupported: get_status' }, 'a program that does not answer get_status leaves the Status dialog with its error');
      eq(await hc.exportConversation(), { unavailable: true }, 'a program that does not know export_conversation says so, for the window to write the export itself');
      const view = w.engine('claude');
      eq([typeof view.listPlugins, await view.setUserDialogs(['auto_mode_server_fallback'])], ['function', ['auto_mode_server_fallback']], 'the engine\'s own calls reach it in the host');
      hc.dispose();
    } catch (e) {
      bad(`the extras through the host: ${(e && e.stack) || e}; host log: ${logs.slice(-6).join(' | ').slice(0, 1200)}`);
    } finally {
      await w.dispose();
      host.close({});
      await wait(300);
    }
  }
};
