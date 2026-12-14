// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Hooks, Permission rules and Memory dialogs of Claude Code's panel in the Claude engine
 * (src/engines/claude/config-dialogs.js): what a page draws from get_hooks_listing, list_permission_rules and
 * get_memory_dialog; the edits by the program's subcommands edit-hook, edit-permission-rules and edit-memory-settings,
 * then the dialog read again; the memories read, written and deleted, and the files and folders a page opens. The
 * answers are shaped like Claude Code 2.1.346's; the command line is a stand-in script run as a real process and a
 * conversation's program a stand-in in this process. Ids and paths are made up.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/*
 * The stand-in for `claude` run as a command line. Its state is the JSON file FAKE_STATE ({ calls, hooks, rules,
 * memory, behave }); it answers edit-hook, edit-permission-rules and edit-memory-settings as the real program does,
 * with its last line and, on a failure, its words on stderr.
 */
function fakeCli() {
  const fs = require('fs');
  const file = process.env.FAKE_STATE;
  const st = JSON.parse(fs.readFileSync(file, 'utf8'));
  const argv = process.argv.slice(2);
  let input = '';
  process.stdin.on('data', (d) => { input += d; });
  process.stdin.on('end', () => {
    st.calls.push({ argv, input, cwd: process.cwd(), claudecode: process.env.CLAUDECODE || '' });
    const save = () => fs.writeFileSync(file, JSON.stringify(st));
    const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
    const e = JSON.parse(input);
    const failWith = (o, words) => { out(o); process.stderr.write(`${words}\n`); save(); process.exitCode = 1; };
    if (argv[0] === 'edit-hook') {
      if (st.behave === 'twins') return failWith({ ok: false, error: `edit_hook: more than one identical hook is configured for Stop in ${e.source}; edit the file by hand`, code: 'target_ambiguous',
        refusal: { code: 'twins', file: '/w/.claude/settings.local.json' } }, `edit_hook: more than one identical hook is configured for Stop in ${e.source}; edit the file by hand`);
      const key = (h) => JSON.stringify(h);
      const at = (t) => st.hooks.findIndex((h) => h.event === t.event && h.matcher === (t.matcher || '') && h.source === e.source && key(h.config) === key(t.hook));
      if (e.op !== 'add' && at(e.target) < 0) return failWith({ ok: false, error: `edit_hook: that hook is no longer in ${e.source}; it may have been changed outside this dialog`, code: 'target_missing' },
        `edit_hook: that hook is no longer in ${e.source}; it may have been changed outside this dialog`);
      if (e.op !== 'add') st.hooks.splice(at(e.target), 1);
      if (e.op !== 'remove') st.hooks.push({ event: e.event, matcher: e.matcher || '', source: e.source, config: e.hook });
      out({ ok: true }); save(); return;
    }
    if (argv[0] === 'edit-permission-rules') {
      if (e.op === 'add') {
        if (e.rules.some((r) => r.endsWith('('))) return failWith({ ok: false, refusal: 'invalid_rule', detail: 'Malformed Tool(content) rule' }, 'Malformed Tool(content) rule');
        for (const rule of e.rules) st.rules.push({ behavior: e.behavior, source: e.destination, rule, editability: 'persistent' });
        out({ ok: true, warnings: st.behave === 'warn' ? ['Bash(*) allows every command'] : [], stored: e.rules }); save(); return;
      }
      const i = st.rules.findIndex((r) => r.rule === e.rule && r.behavior === e.behavior && r.source === e.source);
      if (i < 0) return failWith({ ok: false, refusal: 'not_found' }, 'The project local settings file has no allow rule with this text.');
      st.rules.splice(i, 1);
      out({ ok: true, warnings: [], stored: [] }); save(); return;
    }
    if (argv[0] === 'edit-memory-settings') {
      if (st.behave !== 'ignore') for (const [k, v] of Object.entries(e)) st.memory[k] = v;
      out({ ok: true, written: e }); save(); return;
    }
    process.stderr.write(`unknown command ${argv.join(' ')}\n`); save(); process.exitCode = 1;
  });
}

/* A spawn that starts a stand-in conversation program in this process; `answer(subtype, request)` answers its control requests. */
function standIn(answer) {
  const asked = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 63000;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (m.type !== 'control_request') continue;
        asked.push(m.request.subtype);
        const r = m.request.subtype === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: true }], current_permission_mode: 'default' }
          : answer(m.request.subtype, m.request);
        out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r || {} } });
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    return c;
  };
  return { spawn, asked };
}

module.exports = async ({ eq, ok, bad, tmp, wait, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'config-dialogs.js'));
  const X = require(path.join(root, 'src', 'engines', 'claude', 'extras.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const wire = require(path.join(root, 'src', 'agent-host', 'wire.js'));
  const rejection = async (p) => { try { await p; return null; } catch (e) { return e; } };
  const words = (e) => (e ? [e.code, e.message] : null);

  /* ---------- Hooks: the listing, the edits, the words ---------- */
  const hookRow = (over) => ({ event: 'PreToolUse', matcher: 'Bash', source: 'userSettings', sourceLabel: 'User settings (~/.claude/settings.json)', type: 'command', displayText: 'echo a',
    commandText: 'echo a', contentLabel: 'Command', editable: { matcher: 'Bash', config: { type: 'command', command: 'echo a' } }, ...over });
  const policy = { disabledByPolicy: false, managedOnly: false, pluginOnly: false, allDisabled: false, policyHookCount: 0 };
  const catalog = [{ name: 'PreToolUse', summary: 'Before tool execution', supportsMatcher: true }, { name: 'Stop', summary: 'Right before Claude concludes its response', supportsMatcher: false }];
  {
    const l = C.hooksOf({ events: [{ name: 'PreToolUse', summary: 'Before tool execution', supportsMatcher: true, hookCount: 3 }], eventCatalog: catalog, policy,
      hooks: [hookRow({}), hookRow({ source: 'pluginHook', pluginName: 'demo', editable: undefined, displayText: 'python3 hook.py' }), hookRow({ source: 'sessionHook', editable: undefined }),
        hookRow({ type: 'script', source: 'localSettings', editable: { matcher: '', config: { type: 'script', file: 'x.sh' } } })] });
    eq(l.hooks.map((h) => [h.source, h.sourceBadge, h.editableHere, h.readOnly]), [['userSettings', 'User', true, ''], ['pluginHook', 'Plugin', false, 'Defined by the demo plugin; change it in the plugin.'],
      ['sessionHook', 'Session', false, 'Registered for this session by a skill, an agent, or a goal.'], ['localSettings', 'Local', false, 'This hook type cannot be edited here.']],
    'each hook says its source as the panel badges it, whether the panel offers to edit it and why not');
    eq([l.canEdit, l.events, l.eventCatalog.length, l.hooks[0].editable, l.notices], [true, [{ name: 'PreToolUse', summary: 'Before tool execution', supportsMatcher: true, hookCount: 3 }], 2,
      { matcher: 'Bash', config: { type: 'command', command: 'echo a' } }, []], 'the events, the catalog for the Add hook form and an editable hook\'s own settings come with it');
    const locked = C.hooksOf({ hooks: [hookRow({})], eventCatalog: catalog, policy: { ...policy, managedOnly: true } });
    eq([locked.canEdit, locked.hooks[0].editableHere, locked.hooks[0].readOnly, locked.notices],
      [false, false, 'Hooks are locked by a managed settings file, so this one cannot be edited here.',
        ['Only hooks from managed settings can run. Hooks from user, project, local, and flag settings are blocked, and managed hooks are not shown here.']],
      'a policy that allows only managed hooks locks every hook, as the panel says');
    const off = C.hooksOf({ hooks: [hookRow({ disabled: true }), hookRow({ disabled: true, matcher: 'Read' })], eventCatalog: catalog, policy: { ...policy, allDisabled: true, policyHookCount: 1 },
      errors: [{ file: '/w/.claude/settings.local.json', path: '', message: 'Invalid or malformed JSON' }] });
    eq(off.notices, ['A settings file could not be parsed, so hooks defined there are not shown and will not run.',
      'All hooks are currently disabled by the disableAllHooks setting. You have 2 hooks configured that will not run. Hooks from managed settings still run — 1 hook.'],
    'a settings file that did not parse and disableAllHooks are said above the list');
    eq(C.hooksOf({ hooks: [], eventCatalog: catalog, policy: { ...policy, disabledByPolicy: true } }).notices, ['All hooks are currently disabled by a managed settings file. You have 0 hooks configured that will not run.'],
      'hooks a managed settings file turns off');
    eq(C.hooksOf({ hooks: [], eventCatalog: catalog, policy, safeMode: { managedHooksStillApply: true, exitHint: 'restart without --safe' } }).notices,
      ['Safe mode: hooks from settings files are suspended and will not run this session (managed policy hooks still apply); session hooks created by /goal, agents, and skills still run. Settings edits save but don\'t load until safe mode is off. Restart without --safe to re-enable.'],
      'safe mode');
    eq([C.hooksOf(null), C.hooksOf({}), C.hooksOf({ hooks: [] }).canEdit], [null, null, false], 'an answer that is not a listing, or one without a policy, offers no edits');

    const add = { op: 'add', source: 'localSettings', event: 'Stop', matcher: '', hook: { type: 'command', command: 'echo b' } };
    eq([C.hookEditOf(add), C.hookEditOf({ ...add, source: 'policySettings' }), C.hookEditOf({ ...add, op: 'move' }), C.hookEditOf({ ...add, hook: 'echo' }),
      C.hookEditOf({ op: 'remove', source: 'userSettings', event: 'Stop' }), C.hookEditOf({ op: 'remove', source: 'userSettings', event: 'Stop', target: { event: 'Stop', hook: { type: 'command', command: 'x' } } })],
    [add, null, null, null, null, { op: 'remove', source: 'userSettings', event: 'Stop', target: { event: 'Stop', matcher: '', hook: { type: 'command', command: 'x' } } }],
    'an edit adds, replaces or removes one hook of the user, project or local settings, a replace or a removal naming its target');
    const listing = (rows) => ({ hooks: rows.map((r) => ({ event: r.event, matcher: r.matcher, source: r.source, editable: { matcher: r.matcher, config: r.config } })) });
    const a = { type: 'command', command: 'echo a' };
    const b = { type: 'command', command: 'echo b' };
    const rep = { op: 'replace', source: 'userSettings', event: 'PreToolUse', matcher: 'Bash', hook: b, target: { event: 'PreToolUse', matcher: 'Bash', hook: a } };
    const was = listing([{ event: 'PreToolUse', matcher: 'Bash', source: 'userSettings', config: a }]);
    const now = listing([{ event: 'PreToolUse', matcher: 'Bash', source: 'userSettings', config: b }]);
    eq([C.hookShows(was, rep), C.hookShows(now, rep), C.hookShows(listing([]), { op: 'remove', source: 'userSettings', event: 'PreToolUse', target: rep.target }),
      C.hookShows(was, { op: 'remove', source: 'userSettings', event: 'PreToolUse', target: rep.target }), C.hookShows(now, { ...add, source: 'userSettings', event: 'PreToolUse', matcher: 'Bash', hook: b })],
    [false, true, true, false, true], 'the listing shows a replace once the new hook is there and the old one gone, a removal once it is gone, an add once it is there');
    eq([C.hookUnchanged({ ...rep, hook: a }), C.hookUnchanged(rep), C.hookShows(listing([{ event: 'PreToolUse', matcher: 'Bash', source: 'userSettings', config: { command: 'echo a', type: 'command' } }]), { ...rep, hook: a })],
      [true, false, true], 'a replace that changes nothing is shown by the listing as it was; keys compare in any order');
    const http = { type: 'http', url: 'https://example.com/h', headers: { Authorization: 'secret' } };
    eq([C.hookKey(http) === C.hookKey({ ...http, headers: { Authorization: '' } }), C.hookWritten({ op: 'replace', hook: { type: 'http', url: 'https://example.com/h2' }, target: { hook: http } }).headers],
      [true, { Authorization: 'secret' }], 'an HTTP hook\'s header values are not compared, and a replace that does not retype them keeps them');
    eq([C.hookWords('edit_hook: that hook is no longer in localSettings; it may have been changed outside this dialog'), C.hookWords('edit_hook: source must be userSettings, projectSettings, or localSettings'), C.hookWords('')],
      ['That hook is no longer in local settings; it may have been changed outside this dialog', 'Source must be user settings, project settings, or local settings', 'Couldn’t save the hook'],
      'the program\'s words for a failed hook edit are shown as the panel shows them');
    eq(['unloadable', 'legacy', 'twins', 'not-a-list'].map((code) => C.hookRefusalWords({ code }, { op: 'add', source: 'projectSettings', event: 'Stop' })),
      ['The project settings file could not be loaded, so the hook could not be saved.', "This hook lives in this folder's own settings.local.json, which the dialog cannot edit.",
        'More than one identical hook is in the project settings file, so the dialog cannot tell which one to change.', 'The Stop entry in the project settings file is not a list, so the hook could not be saved.'],
      'a settings file the program will not change is said in the panel\'s words');
    eq([C.hookRefusalOf('{"ok":false,"refusal":{"code":"twins","file":"/w/s.json"}}\n'), C.hookRefusalOf('{"ok":false,"refusal":{"code":"other","file":"/w/s.json"}}'), C.hookRefusalOf('not json')],
      [{ code: 'twins', file: '/w/s.json' }, null, null], 'the refusal is read from the subcommand\'s last line');
    eq([C.hookSettled({ hooks: [] }, add, { shown: false }).notice, C.hookSettled({ hooks: [] }, { ...add, op: 'remove' }, { shown: false, unconfirmed: 'timeout' }).notice, C.hookSettled({ hooks: [] }, add, { shown: true })],
      ['Saved to local settings. If the change isn’t shown yet, Claude Code is still re-reading its settings. Reopen this dialog to check.',
        'Claude Code took too long to confirm the removal. Try again, or go back to the list to see whether the hook was removed.', { hooks: [] }],
      'a hook edit the listing does not show yet is pending, in the panel\'s words');
  }

  /* ---------- Permission rules ---------- */
  {
    const state = { rules: [{ behavior: 'allow', source: 'userSettings', rule: 'Bash(ls *)', description: { prefix: 'Any Bash command starting with ', emphasis: 'ls' }, editability: 'persistent' },
      { behavior: 'allow', source: 'session', rule: 'Read', editability: 'session' }, { behavior: 'deny', source: 'policySettings', rule: 'WebFetch', editability: 'managed' },
      { behavior: 'ask', source: 'localSettings', rule: 'Bash(git push *)', editability: 'persistent', notInEffect: true }],
    offInAutoMode: [{ behavior: 'allow', source: 'localSettings', rule: 'Bash(rm *)', editability: 'persistent' }],
    workspaceDirectories: [{ path: '/srv/extra', source: 'projectSettings' }], originalCwd: '/w', managedOnly: false, fileReach: {} };
    const s = C.rulesOf(state);
    eq(s.rules.map((r) => [r.behavior, r.sourceLabel, r.removable, r.readOnly]), [['allow', 'user settings', true, ''], ['allow', 'current session', false, 'Approved for this session only; not saved in a settings file.'],
      ['deny', 'enterprise managed settings', false, 'Managed by enterprise settings.'], ['ask', 'project local settings', false, '']],
    'each rule says where it comes from, whether the panel offers Remove and why not');
    eq([s.offInAutoMode.map((r) => [r.rule, r.removable]), s.workspaceDirectories, s.originalCwd, s.canEdit, s.rules[0].description],
      [[['Bash(rm *)', true]], [{ path: '/srv/extra', source: 'projectSettings', sourceLabel: 'shared project settings' }], '/w', true, { prefix: 'Any Bash command starting with ', emphasis: 'ls' }],
      'the rules auto mode leaves off, the workspace directories after the original folder, and the program\'s reading of a rule come with them');
    eq([C.rulesOf({ ...state, managedOnly: true }).rules[0].removable, C.rulesOf({ ...state, managedOnly: true }).canEdit, C.rulesOf(null)], [false, false, null], 'managed-only rules offer no edits');
    eq([C.ruleAddOf(['Bash(npm test)'], 'allow', 'localSettings'), C.ruleAddOf([], 'allow', 'localSettings'), C.ruleAddOf(['x'], 'maybe', 'localSettings'), C.ruleAddOf(['x'], 'allow', 'session'),
      C.ruleRemoveOf('x', 'deny', 'userSettings'), C.ruleRemoveOf('', 'deny', 'userSettings')],
    [{ rules: ['Bash(npm test)'], behavior: 'allow', destination: 'localSettings' }, null, null, null, { rule: 'x', behavior: 'deny', source: 'userSettings' }, null],
    'a rule is added to and removed from the user, project or local settings only, as the panel\'s host takes them');
    const before = { rules: [] };
    const after = { rules: [{ behavior: 'allow', source: 'localSettings', rule: 'Bash(make *)' }] };
    eq([C.rulesAdded(after, before, ['Bash(make *)'], 'allow', 'localSettings'), C.rulesAdded(before, before, ['Bash(make *)'], 'allow', 'localSettings'), C.rulesAdded(after, before, [], 'allow', 'localSettings'),
      C.storedOf('{"ok":true,"warnings":["w"],"stored":["Bash(make *)"]}\n'), C.storedOf('')],
    [true, false, true, { warnings: ['w'], stored: ['Bash(make *)'] }, { warnings: [], stored: [] }], 'an add is shown once every rule the program stored is listed');
    const pend = (o) => C.rulesSettled({ rules: [] }, { shown: false, ...o }).notice;
    eq([pend({ op: 'add', behavior: 'allow', where: 'localSettings' }), pend({ op: 'add', behavior: 'deny', where: 'userSettings' }), pend({ op: 'remove', behavior: 'deny', where: 'userSettings' }),
      pend({ op: 'add', behavior: 'allow', where: 'localSettings', unconfirmed: 'output' }), C.rulesSettled({ rules: [], offInAutoMode: [] }, { shown: false, op: 'add', behavior: 'allow', where: 'userSettings' }).notice],
    ['Saved to project local settings. Not listed yet: this session is still re-reading its settings (reopen this dialog to check), or it ignores this rule (in auto permission mode, allow rules for risky commands are not applied).',
      'Saved to user settings. Not listed yet: this session is still re-reading its settings (reopen this dialog to check).',
      'Removed from user settings. If the rule is still shown, Claude Code is still re-reading its settings; reopen this dialog to check.',
      "Claude Code's reply was too large to confirm the save. If the rule is not shown after you reopen this dialog, try again.",
      'Saved to user settings. Not listed yet: this session is still re-reading its settings (reopen this dialog to check), or it ignores this rule.'],
    'a rule the list does not show yet is pending, in the panel\'s words');
  }

  /* ---------- Memory: the dialog and the front matter ---------- */
  {
    const d = C.memoryOf({ files: [{ kind: 'user', path: '/c/CLAUDE.md', label: 'User instructions', description: 'Saved in ~/.claude/CLAUDE.md', exists: false },
      { kind: 'project', path: '/w/CLAUDE.md', label: 'Project instructions', description: 'Saved in ./CLAUDE.md', exists: false },
      { kind: 'local', path: '/w/CLAUDE.local.md', label: 'Local', description: 'x', exists: true }, { kind: 'project-alt', path: '/w/.claude/CLAUDE.md', label: 'Alt', description: 'x', exists: true }],
    folders: [{ kind: 'auto', path: '/c/projects/w/memory/', label: 'Open auto-memory folder', description: '' }],
    memories: [{ name: 'MEMORY.md', path: '/c/projects/w/memory/MEMORY.md', description: 'Index of saved memories', type: null, modified_ms: 5 },
      { name: 'team/style.md', path: '/c/projects/w/memory/team/style.md', description: null, type: 'feedback', modified_ms: 6 }, { name: 'a.md', path: '/c/projects/w/memory/a.md', description: 'A', type: 'user', modified_ms: 7 }],
    auto_memory: { enabled: true, toggleable: true, status: 'on' }, auto_dream: { shown: false, enabled: false, toggleable: true, status: 'off', detail: '' } });
    eq(d.files.map((f) => [f.kind, f.exists, f.shownDescription]), [['user', false, 'Create /c/CLAUDE.md'], ['project', false, 'Create ./CLAUDE.md'], ['local', true, 'Local, not checked in'], ['project-alt', true, 'Alternate project file']],
      'each CLAUDE.md says what the panel writes under it, a missing one that it is created');
    eq([d.memories.map((m) => [m.name, m.index === true, m.team === true, m.deletable, m.modifiedMs]), d.autoMemory, d.autoDream, d.chatMemory],
      [[['MEMORY.md', true, false, false, 5], ['team/style.md', false, true, false, 6], ['a.md', false, false, true, 7]], { enabled: true, toggleable: true, status: 'on', folderState: 'active' },
        { shown: false, enabled: false, toggleable: true, status: 'off', detail: '' }, null],
      'the memories say which the panel lets be deleted, and the two switches what the program says of them');
    eq([C.memoryOf({ files: [], folders: [], auto_memory: { enabled: false }, auto_dream: {} }).memories, C.memoryOf({ files: [] })], [null, null], 'auto-memory off lists no memories; an answer of another shape is none');
    const fm = '---\nname: A\nmetadata:\n  modified: 2026-01-02T03:04:05Z\n---\n\nText.\n';
    eq([C.stampModified(fm, '2026-12-14T00:00:00.000Z'), C.stampModified('---\nmodified: x\n---\nT', 'NOW'), C.stampModified('---\nmodified: x\nother:\n  modified: y\n---\n', 'NOW'),
      C.stampModified('---\nmodified: x\nmetadata:\n  modified: y\n---\n', 'NOW'), C.stampModified('No front matter. modified: x', 'NOW'), C.stampModified('---\r\nmodified: x\r\n---\r\nT', 'NOW')],
    ['---\nname: A\nmetadata:\n  modified: 2026-12-14T00:00:00.000Z\n---\n\nText.\n', '---\nmodified: NOW\n---\nT', '---\nmodified: NOW\nother:\n  modified: y\n---\n',
      '---\nmodified: x\nmetadata:\n  modified: y\n---\n', 'No front matter. modified: x', '---\r\nmodified: NOW\r\n---\r\nT'],
    'a saved memory has the one modified: line of its front matter set to now, at its top or under metadata:, and is left as it is when there are two');
    eq(C.indexLinks('- [A](a.md) and [B](sub/b.md), [C](../c.md), [D](https://x/d.md), [E](/abs/e.md)', '/m'), ['/m/a.md', '/m/sub/b.md'], 'MEMORY.md\'s links count when they are relative and stay in the folder');
  }

  /* ---------- Memory: the files on disk ---------- */
  const config = tmp('dialogs-config');
  const work = tmp('dialogs-work');
  const mem = path.join(config, 'projects', 'w', 'memory');
  fs.mkdirSync(path.join(mem, 'team'), { recursive: true });
  fs.writeFileSync(path.join(mem, 'MEMORY.md'), '- [A](a.md) — a\n- [B](b.md) — b\n- [A and B](a.md), [B](b.md)\n');
  fs.writeFileSync(path.join(mem, 'a.md'), '---\nname: A\ntype: user\nmodified: 2026-01-01T00:00:00Z\n---\n\nAlpha.\n');
  fs.writeFileSync(path.join(mem, 'b.md'), 'Beta.\n');
  fs.writeFileSync(path.join(mem, 'team', 'c.md'), 'Shared.\n');
  fs.writeFileSync(path.join(mem, 'bin.md'), Buffer.from([0xff, 0xfe, 0x41]));
  fs.writeFileSync(path.join(work, 'outside.md'), 'Elsewhere.\n');
  fs.symlinkSync(path.join(work, 'outside.md'), path.join(mem, 'link.md'));
  const opts = { cwd: work, configHome: config };
  const listed = (name) => ({ name, path: path.join(mem, name) });
  const dialog = (over = {}) => ({ files: [], folders: [{ kind: 'auto', path: `${mem}/`, label: 'Open auto-memory folder', description: '' }],
    memories: ['MEMORY.md', 'a.md', 'b.md', 'team/c.md', 'bin.md', 'link.md'].map((n) => ({ ...listed(n), description: null, type: null, modified_ms: 1 })), auto_memory: { enabled: true, toggleable: true, status: 'on' },
    auto_dream: { shown: false, enabled: false, toggleable: true, status: 'off', detail: '' }, ...over });
  try {
    const a = await C.readMemory(dialog(), listed('a.md'), opts);
    eq([a.content, a.editable, Object.keys(a.version)], ['---\nname: A\ntype: user\nmodified: 2026-01-01T00:00:00Z\n---\n\nAlpha.\n', true, ['dev', 'ino', 'mtimeNs', 'size']], 'a memory is read with its version');
    const bin = await C.readMemory(dialog(), listed('bin.md'), opts);
    eq(bin.editable, false, 'a memory that is not UTF-8 is shown but not offered for editing');
    eq([words(await rejection(C.readMemory(dialog(), listed('link.md'), opts))), words(await rejection(C.readMemory(dialog(), { name: 'x.md', path: path.join(mem, 'x.md') }, opts))),
      words(await rejection(C.readMemory(dialog({ auto_memory: { enabled: true, folder_state: 'moved' } }), listed('a.md'), opts))),
      words(await rejection(C.readMemory(dialog({ folders: [{ kind: 'auto', path: `${work}/` }] }), listed('a.md'), opts)))],
    [['outside', 'This memory is not inside the memory folder, so it cannot be shown or changed here.'],
      ['unlisted', "This memory is no longer in Claude's list. Close and reopen the dialog to see the current memories."],
      ['unchecked', 'This memory could not be checked, so nothing was done. Reload the session and try again.'],
      ['outside', 'This memory is not inside the memory folder, so it cannot be shown or changed here.']],
    'a link out of the folder, a memory the dialog does not list, a folder no longer used and a memory outside the folder are refused in the panel\'s words');
    const saved = await C.writeMemory(dialog(), listed('a.md'), a.content.replace('Alpha.', 'Alpha, again.'), a.version, opts, new Date('2026-12-14T01:02:03.000Z'));
    eq([saved.content, fs.readFileSync(path.join(mem, 'a.md'), 'utf8') === saved.content, fs.readdirSync(mem).filter((n) => n.endsWith('.tmp'))],
      ['---\nname: A\ntype: user\nmodified: 2026-12-14T01:02:03.000Z\n---\n\nAlpha, again.\n', true, []], 'a memory is saved with its modified: line set to now, through a file renamed over it');
    eq([words(await rejection(C.writeMemory(dialog(), listed('a.md'), 'x', a.version, opts))), words(await rejection(C.writeMemory(dialog(), listed('a.md'), 'x'.repeat(1024 * 1024 + 1), saved.version, opts))),
      words(await rejection(C.writeMemory(dialog(), listed('a.md'), 'x', { dev: '1' }, opts)))],
    [['changed', 'This memory changed after you opened it, so nothing was done.'], ['too-large', 'The memory is larger than 1 MB, so it was not saved. Shorten it.'],
      ['invalid', 'Something went wrong with this memory. Close and reopen the dialog.']], 'a memory changed since it was read, one too large, or a version of another shape is not saved');
    const b = await C.readMemory(dialog(), listed('b.md'), opts);
    const gone = await C.deleteMemory(dialog(), listed('b.md'), b.version, opts);
    eq([fs.existsSync(path.join(mem, 'b.md')), fs.readFileSync(path.join(mem, 'MEMORY.md'), 'utf8'), gone.indexError],
      [false, '- [A](a.md) — a\n- [A and B](a.md), [B](b.md)\n', 'The memory was deleted, but MEMORY.md could not be fully updated, so open MEMORY.md and remove what it still says about "b.md".'],
      'a deleted memory leaves MEMORY.md without the lines that link to it alone, and says what is left there');
    const idx = await C.readMemory(dialog(), listed('MEMORY.md'), opts);
    const team = await C.readMemory(dialog(), listed('team/c.md'), opts);
    eq([words(await rejection(C.deleteMemory(dialog(), listed('MEMORY.md'), idx.version, opts))), words(await rejection(C.deleteMemory(dialog(), listed('team/c.md'), team.version, opts)))],
      [['index', 'MEMORY.md is the index of your memories, not a memory, so it cannot be deleted here.'], ['team', 'This memory is shared with your team, so it cannot be deleted here.']],
      'MEMORY.md and the team\'s memories are not deleted');
    fs.writeFileSync(path.join(mem, 'big.md'), 'x'.repeat(1024 * 1024 + 1));
    eq(words(await rejection(C.readMemory(dialog({ memories: [{ ...listed('big.md') }] }), listed('big.md'), opts))), ['too-large', 'This memory is larger than 1 MB, so it is not shown here. Open in editor shows it.'],
      'a memory over 1 MB is not shown');

    const user = await C.instructionsFileOf({ kind: 'user', path: path.join(config, 'CLAUDE.md') }, opts);
    const project = await C.instructionsFileOf({ kind: 'project', path: path.join(work, 'CLAUDE.md') }, opts);
    const again = await C.instructionsFileOf({ kind: 'project', path: path.join(work, 'CLAUDE.md') }, opts);
    eq([user.created, fs.existsSync(path.join(config, 'CLAUDE.md')), project.created, again.created, project.path === fs.realpathSync(path.join(work, 'CLAUDE.md'))], [true, true, true, false, true],
      'the user\'s and the project\'s CLAUDE.md are created empty for a page to open when they do not exist yet');
    fs.writeFileSync(path.join(work, 'linked.md'), 'Linked.\n');
    fs.linkSync(path.join(work, 'linked.md'), path.join(work, 'CLAUDE.local.md'));
    eq([words(await rejection(C.instructionsFileOf({ kind: 'user', path: path.join(work, 'CLAUDE.md') }, opts))), words(await rejection(C.instructionsFileOf({ kind: 'local', path: path.join(work, 'CLAUDE.local.md') }, opts))),
      words(await rejection(C.instructionsFileOf({ kind: 'other', path: 'rel.md' }, opts))), (await C.instructionsFileOf({ kind: 'other', path: path.join(work, 'outside.md') }, opts)).path === fs.realpathSync(path.join(work, 'outside.md'))],
    [['misplaced', 'The memory file the session reported is not where this workspace keeps it, so no file was created. Reload the session and try again.'],
      ['not-a-file', `${path.join(work, 'CLAUDE.local.md')} is not an openable memory file (symlink outside the workspace, hardlink, or non-file)`], ['invalid', 'rel.md is not an absolute memory file path'], true],
    'a CLAUDE.md not where the program keeps it, a hard link in the folder and a relative path are refused');
    eq([await C.memoryFolderToOpen({ kind: 'auto', path: `${mem}/` }, opts), await C.memoryFolderToOpen({ kind: 'auto', path: path.join(config, 'projects', 'new', 'memory') }, opts),
      words(await rejection(C.memoryFolderToOpen({ kind: 'auto', path: path.dirname(config) }, opts)))],
    [{ path: fs.realpathSync(mem) }, { path: path.join(config, 'projects', 'new', 'memory'), missing: true, notice: 'The auto-memory folder doesn’t exist yet. Claude creates it on first use.' },
      ['not-a-folder', `${path.dirname(config)} is not a memory folder this host can show (network path, or not a directory)`]],
    'a memory folder is opened at its real path, one not made yet is said so, and one outside the Claude Code folder and the conversation\'s is refused');
  } catch (e) { bad(`the memory files: ${(e && e.stack) || e}`); }
  {
    const linked = path.join(tmp('dialogs-moved'), 'link');
    fs.symlinkSync(work, linked);
    eq([await C.folderMoved({ source: 'userSettings', cwd: '/a', original: '/b' }), await C.folderMoved({ source: 'localSettings', cwd: work, original: work }),
      await C.folderMoved({ source: 'localSettings', cwd: linked, original: work }), await C.folderMoved({ source: 'projectSettings', cwd: work, original: config })],
    [false, false, false, true], 'a session whose folder is not the one it started in is said to have moved, unless it changes the user\'s settings or reaches the same folder');
  }

  /* ---------- attach(): the calls against a stand-in program and command line ---------- */
  {
    const st = { hooks: [], rules: [], memory: { auto_memory: { enabled: true, toggleable: true, status: 'on' }, auto_dream: { shown: true, enabled: false, toggleable: true, status: 'off', detail: '' } }, origin: work, lag: 0, sources: 'user,project,local' };
    let reads = 0;
    const asks = [];
    const ask = async (sub) => {
      asks.push(sub);
      if (sub === 'get_hooks_listing') { reads++; return { hooks: reads > st.lag ? st.hooks.map((h) => ({ ...h, type: h.config.type, editable: { matcher: h.matcher, config: h.config } })) : [], events: [], eventCatalog: catalog, policy }; }
      if (sub === 'list_permission_rules') return { state: { rules: st.rules.slice(), workspaceDirectories: [], originalCwd: st.origin, managedOnly: false } };
      if (sub === 'get_memory_dialog') return { files: [], folders: [], ...JSON.parse(JSON.stringify(st.memory)) };
      if (sub === 'get_sandbox_dialog') return { setting_sources: st.sources };
      return {};
    };
    const runs = [];
    let reply = null;
    const run = async (command, args, o) => {
      runs.push({ command, args, stdin: o.stdin, env: o.env, cwd: o.cwd, timeout: o.timeout });
      const e = JSON.parse(o.stdin);
      const sub = args[1];
      if (reply) { const r = reply; reply = null; return r; }
      if (sub === 'edit-hook') { if (e.op !== 'add') st.hooks = []; if (e.op !== 'remove') st.hooks.push({ event: e.event, matcher: e.matcher, source: e.source, config: e.hook }); return { code: 0, stdout: '{"ok":true}\n', stderr: '' }; }
      if (sub === 'edit-permission-rules') {
        if (e.op === 'add') e.rules.forEach((rule) => st.rules.push({ behavior: e.behavior, source: e.destination, rule, editability: 'persistent' }));
        else st.rules = st.rules.filter((r) => r.rule !== e.rule);
        return { code: 0, stdout: JSON.stringify({ ok: true, warnings: e.op === 'add' ? ['w1'] : [], stored: e.op === 'add' ? e.rules : [] }), stderr: '' };
      }
      if (sub === 'edit-memory-settings') { if (e.autoMemoryEnabled !== undefined) st.memory.auto_memory.enabled = e.autoMemoryEnabled; return { code: 0, stdout: '{"ok":true}', stderr: '' }; }
      return { code: 1, stdout: '', stderr: 'unknown' };
    };
    const c = { cwd: work };
    const chain = { p: Promise.resolve() };
    C.attach(c, { ask, run, queued: (fn) => { const n = chain.p.then(fn, fn); chain.p = n.catch(() => {}); return n; }, launch: async () => (args) => ({ command: '/fake/claude', args: ['--w', ...args], env: { CLAUDECODE: '1', KEEP: 'k' } }),
      configHome: () => config, tries: 3, every: 1 });
    eq(C.CALLS.filter((n) => typeof c[n] !== 'function'), [], 'a conversation gets every call');
    const hook = { type: 'command', command: 'echo z' };
    const added = await c.editHook({ op: 'add', source: 'localSettings', event: 'Stop', matcher: '', hook });
    eq([added.hooks.map((h) => [h.event, h.source, h.editableHere]), runs[0].args, JSON.parse(runs[0].stdin), runs[0].env, runs[0].cwd, runs[0].timeout],
      [[['Stop', 'localSettings', true]], ['--w', 'edit-hook', '--json'], { op: 'add', source: 'localSettings', event: 'Stop', matcher: '', hook }, { KEEP: 'k' }, work, 30000],
      'a hook is added by edit-hook in the conversation\'s folder, the markers of a parent session left out, and the listing read again shows it');
    asks.length = 0;
    const same = await c.editHook({ op: 'replace', source: 'localSettings', event: 'Stop', matcher: '', hook, target: { event: 'Stop', matcher: '', hook } });
    eq([same.pending, asks.filter((x) => x === 'get_hooks_listing').length], [undefined, 1], 'a replace that changes nothing is not read again');
    st.lag = reads + 10;
    const late = await c.editHook({ op: 'add', source: 'userSettings', event: 'Stop', matcher: '', hook: { type: 'command', command: 'echo late' } });
    eq([late.pending, late.notice], [true, 'Saved to user settings. If the change isn’t shown yet, Claude Code is still re-reading its settings. Reopen this dialog to check.'], 'a hook the listing does not show yet is pending');
    st.lag = 0;
    reply = { code: 1, stdout: '{"ok":false,"error":"edit_hook: more than one identical hook is configured for Stop in localSettings; edit the file by hand","code":"target_ambiguous","refusal":{"code":"twins","file":"/w/.claude/settings.local.json"}}\n',
      stderr: 'edit_hook: more than one identical hook is configured for Stop in localSettings; edit the file by hand\n' };
    const twins = await rejection(c.editHook({ op: 'remove', source: 'localSettings', event: 'Stop', target: { event: 'Stop', matcher: '', hook } }));
    eq([twins.code, twins.message, twins.detail, twins.result], ['target_ambiguous', 'More than one identical hook is in the local settings file, so the dialog cannot tell which one to change.',
      'edit_hook: more than one identical hook is configured for Stop in localSettings; edit the file by hand', { refusal: { code: 'twins', file: '/w/.claude/settings.local.json' } }],
    'a settings file the program will not change comes back with the panel\'s words, the program\'s own and the file to open');
    reply = { code: 1, stdout: '{"ok":false,"error":"x","code":"target_missing"}', stderr: 'Error: edit_hook: that hook is no longer in projectSettings; it may have been changed outside this dialog' };
    const missing = await rejection(c.editHook({ op: 'remove', source: 'projectSettings', event: 'Stop', target: { event: 'Stop', matcher: '', hook } }));
    eq(words(missing), ['target_missing', 'That hook is no longer in project settings; it may have been changed outside this dialog'], 'a failed edit says the program\'s words as the panel shows them, with its code');
    reply = { code: null, timedOut: true, stdout: '' };
    st.lag = reads + 10;
    const slow = await c.editHook({ op: 'add', source: 'localSettings', event: 'Stop', matcher: 'x', hook });
    eq([slow.pending, slow.unconfirmed, slow.notice], [true, 'timeout', 'Claude Code took too long to confirm the save. Try again, or go back to the list to see whether the hook was saved.'],
      'an edit stopped before it said, which the listing does not show, says so');
    st.lag = 0;
    eq([words(await rejection(c.editHook({ op: 'add', source: 'flagSettings', event: 'Stop', hook }))), runs.length], [['invalid', 'Not a hook edit.'], 6], 'an edit the panel would not send runs nothing');
    st.origin = config;
    const moved = await rejection(c.editHook({ op: 'add', source: 'localSettings', event: 'Stop', matcher: '', hook }));
    const user = await c.editHook({ op: 'add', source: 'userSettings', event: 'PreToolUse', matcher: 'Bash', hook });
    eq([words(moved), user.hooks.length > 0, runs.length], [['moved', 'This session moved to another folder, like a worktree, so nothing changed. Start a new session in the folder whose hooks you want to change.'], true, 7],
      'a session that moved to another folder changes no project or local hooks, but still the user\'s');
    const movedRule = await rejection(c.addPermissionRules(['Read'], 'allow', 'projectSettings'));
    eq(words(movedRule), ['moved', 'This session moved to another folder, like a worktree, so nothing changed. Start a new session in the folder whose rules you want to change.'], 'nor project or local rules');
    st.origin = work;
    st.sources = 'user';
    const runsBefore = runs.length;
    const notRead = await rejection(c.editHook({ op: 'add', source: 'localSettings', event: 'Stop', matcher: '', hook }));
    const notReadRule = await rejection(c.removePermissionRule('Read', 'allow', 'projectSettings'));
    const userStill = await c.editHook({ op: 'add', source: 'userSettings', event: 'Stop', matcher: 'u', hook });
    eq([words(notRead), words(notReadRule), runs.length - runsBefore, userStill.hooks.some((x) => x.matcher === 'u')], [['not-read', C.NOT_READ], ['not-read', C.NOT_READ], 1, true],
      'a session that reads the user\'s settings alone changes no project or local hooks or rules, in the words of the panel\'s Sandbox dialog, but still the user\'s');
    st.sources = 'user,project,local';

    const r1 = await c.addPermissionRules(['Bash(make *)'], 'allow', 'localSettings');
    const ruleRun = runs[runs.length - 1];
    eq([r1.rules.map((r) => [r.behavior, r.source, r.rule, r.removable]), r1.warnings, ruleRun.args, JSON.parse(ruleRun.stdin)],
      [[['allow', 'localSettings', 'Bash(make *)', true]], ['w1'], ['--w', 'edit-permission-rules', '--json'], { op: 'add', rules: ['Bash(make *)'], behavior: 'allow', destination: 'localSettings' }],
      'a rule is added by edit-permission-rules, the list read again shows it, and the program\'s warnings come with it');
    reply = { code: 1, stdout: '{"ok":false,"refusal":"invalid_rule","detail":"Malformed"}', stderr: 'Malformed Tool(content) rule — Rules take the form Tool or Tool(content)\n' };
    eq(words(await rejection(c.addPermissionRules(['Bash('], 'deny', 'userSettings'))), ['invalid_rule', 'Malformed Tool(content) rule — Rules take the form Tool or Tool(content)'], 'a rule the program refuses says its words');
    const r2 = await c.removePermissionRule('Bash(make *)', 'allow', 'localSettings');
    eq([r2.rules, JSON.parse(runs[runs.length - 1].stdin)], [[], { op: 'remove', rule: 'Bash(make *)', behavior: 'allow', source: 'localSettings' }], 'a rule is removed and the list read again lacks it');
    eq([words(await rejection(c.addPermissionRules('Read', 'allow', 'localSettings'))), words(await rejection(c.removePermissionRule('Read', 'allow', 'cliArg')))],
      [['invalid', 'invalid request'], ['invalid', 'invalid request']], 'a request of another shape is refused in the words of the panel\'s host');

    const m1 = await c.setMemorySetting('autoMemoryEnabled', false);
    eq([m1.autoMemory.enabled, JSON.parse(runs[runs.length - 1].stdin), runs[runs.length - 1].args], [false, { autoMemoryEnabled: false }, ['--w', 'edit-memory-settings', '--json']], 'Auto-memory is switched by edit-memory-settings');
    const m2 = await c.setMemorySetting('autoDreamEnabled', true);
    eq([m2.pending, m2.notice], [true, C.MEMORY_PENDING], 'a switch the session still shows as it was is pending, in the panel\'s words');
    st.memory.auto_dream.shown = false;
    st.memory.auto_memory.toggleable = false;
    st.memory.auto_memory.status = 'off, set by shared project settings';
    eq([words(await rejection(c.setMemorySetting('autoDreamEnabled', true))), words(await rejection(c.setMemorySetting('autoMemoryEnabled', true))), words(await rejection(c.setMemorySetting('autoMemoryEnabled', 'yes')))],
      [['locked', 'Auto-dream is not offered in this session.'], ['locked', 'Auto-memory is off, set by shared project settings.'], ['invalid', 'Not a memory setting toggle.']],
      'a switch the panel does not offer is refused');
    const info = await c.memoryInfo();
    eq([info.autoMemory.toggleable, (await c.hooksInfo()).canEdit, (await c.permissionRulesInfo()).originalCwd], [false, true, work], 'the three dialogs are read from the program');
    const failing = { cwd: work };
    C.attach(failing, { ask: async () => { throw new Error('Claude Code is not running.'); }, run, queued: (fn) => fn(), launch: async () => () => null });
    eq([await failing.hooksInfo(), await failing.permissionRulesInfo(), await failing.memoryInfo()], [{ error: 'Claude Code is not running.' }, { error: 'Claude Code is not running.' }, { error: 'Claude Code is not running.' }],
      'a dialog whose program does not answer says why');
  }

  /* ---------- the engine, with a command line run as a process ---------- */
  const cli = path.join(tmp('dialogs-cli'), 'fake-claude-cli.js');
  fs.writeFileSync(cli, `'use strict';\n(${fakeCli.toString()})();\n`);
  const stateFile = path.join(tmp('dialogs-state'), 'state.json');
  fs.writeFileSync(stateFile, JSON.stringify({ calls: [], hooks: [], rules: [], memory: { autoMemoryEnabled: true }, behave: '' }));
  const state = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const setState = (f) => { const s = state(); f(s); fs.writeFileSync(stateFile, JSON.stringify(s)); };
  const ework = tmp('dialogs-engine-work');
  const prog = standIn((sub) => {
    const s = state();
    if (sub === 'get_hooks_listing') return { hooks: s.hooks.map((h) => ({ ...h, type: h.config.type, displayText: h.config.command, editable: { matcher: h.matcher, config: h.config } })), events: [], eventCatalog: catalog, policy };
    if (sub === 'list_permission_rules') return { state: { rules: s.rules, workspaceDirectories: [], originalCwd: ework, managedOnly: false } };
    if (sub === 'get_memory_dialog') return { files: [], folders: [], auto_memory: { enabled: s.memory.autoMemoryEnabled, toggleable: true, status: s.memory.autoMemoryEnabled ? 'on' : 'off' }, auto_dream: { shown: false, enabled: false, toggleable: false, status: 'off', detail: '' } };
    return {};
  });
  const chan = { name: 'Claude Code', program: process.execPath, args: [cli], env: { FAKE_STATE: stateFile } };
  const engine = createEngine({ env: { PATH: process.env.PATH, CLAUDE_CONFIG_DIR: tmp('dialogs-engine-config'), CLAUDECODE: '1' }, storageDir: tmp('dialogs-store'), channels: () => [chan], log: () => {}, spawn: prog.spawn });
  try {
    const c = await engine.createSession(ework, {});
    eq([C.CALLS.every((n) => X.CALLS.includes(n)), C.CALLS.filter((n) => !(c.remoteCalls.includes(n) && typeof c[n] === 'function'))], [true, []], 'a conversation names the dialogs\' calls for a window');
    const h = await c.editHook({ op: 'add', source: 'projectSettings', event: 'Stop', matcher: '', hook: { type: 'command', command: 'echo e' } });
    const call = state().calls[0];
    eq([h.hooks.map((x) => [x.event, x.source, x.displayText]), call.argv, call.cwd === fs.realpathSync(ework), call.claudecode], [[['Stop', 'projectSettings', 'echo e']], ['edit-hook', '--json'], true, ''],
      'a hook added through the engine runs the channel\'s command line in the conversation\'s folder, and the listing read again shows it');
    setState((s) => { s.behave = 'twins'; });
    const t = await rejection(c.editHook({ op: 'remove', source: 'localSettings', event: 'Stop', target: { event: 'Stop', matcher: '', hook: { type: 'command', command: 'echo e' } } }));
    eq([t && t.code, t && t.result], ['target_ambiguous', { refusal: { code: 'twins', file: '/w/.claude/settings.local.json' } }], 'and a refusal comes back with the file');
    setState((s) => { s.behave = 'warn'; });
    const r = await c.addPermissionRules(['Bash(*)'], 'allow', 'localSettings');
    eq([r.rules.map((x) => x.rule), r.warnings], [['Bash(*)'], ['Bash(*) allows every command']], 'a rule added through the engine, with the program\'s warning');
    setState((s) => { s.behave = ''; });
    const m = await c.setMemorySetting('autoMemoryEnabled', false);
    eq([m.autoMemory.enabled, state().memory.autoMemoryEnabled], [false, false], 'and Auto-memory switched off');
  } catch (e) {
    bad(`the dialogs through the engine: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
  ok('the engine with the dialogs\' calls disposes');

  /* ---------- across the conversation host ---------- */
  {
    const e = Object.assign(new Error('More than one identical hook is in the local settings file, so the dialog cannot tell which one to change.'),
      { code: 'target_ambiguous', detail: 'edit_hook: more than one identical hook…', result: { refusal: { code: 'twins', file: '/w/.claude/settings.local.json' } } });
    const back = wire.errorIn(JSON.parse(JSON.stringify(wire.errorOut(e))));
    eq([back.message, back.code, back.detail, back.result], [e.message, e.code, e.detail, e.result], 'a refused hook edit crosses to a window with its words, code, the program\'s words and the file');
  }
};
