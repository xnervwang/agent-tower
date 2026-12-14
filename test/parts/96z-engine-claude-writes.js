// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The writes of Claude Code's Plugins, Sandbox and Skills dialogs in the Claude engine (src/engines/claude/plugin-ops.js,
 * program-dialogs.js and extras.js): installing, uninstalling and turning plugins on and off by the program's command
 * line, then telling the programs that run to load them again; the sandbox's and the skills' edits by the program's
 * subcommands, then the dialog read again. The command line is a stand-in script run as a real process (fakeCli below),
 * shaped like Claude Code 2.1.346's; a conversation's program is a stand-in in this process. Ids and paths are made up.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');


/*
 * The stand-in for `claude` run as a command line: the state it reads and writes is the JSON file FAKE_STATE
 * ({ calls, plugins, sandbox, skills, behave }), every run is added to `calls` with its arguments, input, folder and
 * nonce, and it answers as the real program does: `plugin list --json` with the plugins, `plugin <verb> --json -- <id>`
 * with a result line, `edit-sandbox-settings` and `edit-skill-overrides` by changing the sandbox or the skills.
 * `behave` makes the next runs fail or stall.
 */
function fakeCli() {
  const fs = require('fs');
  const file = process.env.FAKE_STATE;
  const st = JSON.parse(fs.readFileSync(file, 'utf8'));
  const argv = process.argv.slice(2);
  let input = '';
  const handle = () => {
    st.calls.push({ argv, input, cwd: process.cwd(), nonce: process.env.CLAUDE_CODE_RESULT_NONCE || '', claudecode: process.env.CLAUDECODE || '' });
    const save = () => fs.writeFileSync(file, JSON.stringify(st));
    const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
    const behave = st.behave || '';
    if (behave === 'stall') { save(); setTimeout(() => {}, 600000); return; }
    const p = argv.indexOf('plugin');
    if (p >= 0) {
      const verb = argv[p + 1];
      if (verb === 'list') { out(st.plugins); save(); return; }
      if (verb === 'marketplace') { out([]); save(); return; }
      const id = argv[argv.indexOf('--') + 1];
      const json = argv.includes('--json');
      const scope = argv.includes('--scope') ? argv[argv.indexOf('--scope') + 1] : 'user';
      const nonce = process.env.CLAUDE_CODE_RESULT_NONCE;
      if (json && behave === 'no-json') { process.stderr.write("error: unknown option '--json'\n"); save(); process.exitCode = 1; return; }
      const fail = (code, message, more = {}) => {
        if (json) out({ command: verb, outcome: 'failed', plugin: id, scope, message, failureCode: code, nonce, ...more });
        process.stderr.write(`✘ Failed to ${verb} plugin "${id}": ${message}\n`);
        save(); process.exitCode = 1;
      };
      const row = st.plugins.find((x) => x.id === id);
      if (verb === 'install') {
        if (row) { if (json) out({ command: verb, outcome: 'ok', plugin: id, scope, message: 'already installed', nonce }); save(); return; }
        if (!/@demo-market$/.test(id)) return fail('not_found', `Plugin "${id.split('@')[0]}" not found in marketplace "${id.split('@')[1]}".`);
        st.plugins.push({ id, version: '1.0.0', scope, enabled: true });
        if (json) out({ command: verb, outcome: 'ok', plugin: id, scope, message: `Successfully installed plugin: ${id} (scope: ${scope})`, nonce });
        save(); return;
      }
      if (verb === 'enable' || verb === 'disable') {
        const on = verb === 'enable';
        if (!row) return fail('not_installed', `Plugin "${id}" is not installed`);
        if (row.scope !== scope && argv.includes('--scope')) return fail('not_installed_at_scope', `Plugin "${id}" is installed in ${row.scope} scope, not ${scope}.`, { installedScope: row.scope });
        if (row.enabled === on) return fail('already_in_goal_state', `Plugin "${id}" is already ${on ? 'enabled' : 'disabled'}`, { alreadyInGoalState: true });
        row.enabled = on;
        if (json) out({ command: verb, outcome: 'ok', plugin: id, scope, message: `Successfully ${on ? 'enabled' : 'disabled'} plugin`, nonce });
        save(); return;
      }
      if (verb === 'uninstall') {
        if (!row || row.scope !== scope) return fail('not_installed_at_scope', `Plugin "${id}" is not installed in ${scope} scope.`);
        st.plugins = st.plugins.filter((x) => x !== row);
        process.stdout.write(`✔ Successfully uninstalled plugin: ${id.split('@')[0]} (scope: ${scope})\n`);
        save(); return;
      }
    }
    const edit = (() => { try { return JSON.parse(input); } catch (_) { return null; } })();
    if (argv.includes('edit-sandbox-settings')) {
      if (behave === 'refuse') { process.stderr.write('Error: The sandbox cannot run on this machine yet: bubblewrap (bwrap) not installed\n'); save(); process.exitCode = 1; return; }
      if (behave !== 'ignore') {
        if (edit.mode !== undefined) st.sandbox.mode = edit.mode;
        if (edit.allowUnsandboxedCommands !== undefined) st.sandbox.unsandboxed_fallback = edit.allowUnsandboxedCommands;
        if (edit.excludeCommand !== undefined) st.sandbox.excluded_commands.push(edit.excludeCommand);
      }
      out({ ok: true, written: edit }); save(); return;
    }
    if (argv.includes('edit-skill-overrides')) {
      const s = st.skills.find((x) => x.name === edit.name);
      if (s && behave !== 'ignore') s.state = edit.state;
      out({ ok: true, written: { name: edit.name, state: edit.state }, changed: true }); save(); return;
    }
    process.stderr.write(`unknown command ${argv.join(' ')}\n`); save(); process.exitCode = 1;
  };
  /* Only the edit subcommands read their input, as the real program's do. */
  if (argv.includes('edit-sandbox-settings') || argv.includes('edit-skill-overrides')) {
    process.stdin.on('data', (d) => { input += d; });
    process.stdin.on('end', handle);
  } else handle();
}

/* A spawn that starts a stand-in conversation program in this process; `answer(subtype, request)` answers its control
   requests, and every request it gets is kept in `asked` in order. */
function standIn(answer) {
  const starts = [];
  const asked = [];
  const spawn = (command, args, o = {}) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + starts.length;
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
        if (r instanceof Error) out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: r.message } });
        else out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r || {} } });
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args, env: o.env || {} });
    return c;
  };
  return { spawn, starts, asked };
}

module.exports = async ({ eq, ok, bad, tmp, wait, root }) => {
  const O = require(path.join(root, 'src', 'engines', 'claude', 'plugin-ops.js'));
  const D = require(path.join(root, 'src', 'engines', 'claude', 'program-dialogs.js'));
  const X = require(path.join(root, 'src', 'engines', 'claude', 'extras.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const rejection = async (p) => { try { await p; return null; } catch (e) { return e; } };

  /* ---------- the plugins' command lines ---------- */
  {
    const calls = [];
    const fake = (reply) => async (command, args, o) => { calls.push({ command, args, env: o.env, timeout: o.timeout, stdin: o.stdin }); return reply(args, o.env); };
    const launch = (args) => ({ command: '/fake/claude', args: ['--wrapped', ...args], env: { BASE: '1' } });
    const okLine = (verb, id) => (args, env) => ({ code: 0, stdout: `noise\n${JSON.stringify({ command: verb, outcome: 'ok', plugin: id, nonce: env[O.NONCE_VAR] })}\n`, stderr: '' });
    const r = await O.installPlugin({ launch, run: fake(okLine('install', 'demo@demo-market')), cwd: '/w', id: 'demo@demo-market', scope: 'project' });
    eq([calls[0].args, typeof calls[0].env[O.NONCE_VAR], calls[0].env[O.NONCE_VAR].length, calls[0].env.BASE, r.outcome],
      [['--wrapped', 'plugin', 'install', '--scope', 'project', '--json', '--', 'demo@demo-market'], 'string', 32, '1', 'ok'],
      'an install runs `plugin install --scope <scope> --json -- <id>` through the channel, with a nonce for its result line, as Claude Code\'s panel runs it');
    eq(O.resultOf(`${JSON.stringify({ command: 'install', outcome: 'ok', plugin: 'demo@demo-market', nonce: 'other' })}\n`, { command: 'install', plugin: 'demo@demo-market', nonce: 'mine' }), null,
      'a result line with another nonce is not this run\'s');
    calls.length = 0;
    const failedLine = (code, more = {}) => (args, env) => ({ code: 1, stdout: `${JSON.stringify({ command: args[2], outcome: 'failed', plugin: args[args.length - 1], failureCode: code, message: 'Plugin "demo@demo-market" is already disabled at user scope', nonce: env[O.NONCE_VAR], ...more })}\n`, stderr: '✘ Failed to disable plugin' });
    const e1 = await rejection(O.setPluginEnabled({ launch, run: fake(failedLine('already_in_goal_state')), cwd: '/w', id: 'demo@demo-market', enabled: false, scope: 'user' }));
    eq([e1 && e1.message, e1 && e1.code], ['This plugin is already off. The list was out of date.\nPlugin "demo@demo-market" is already disabled at user scope', 'already_in_goal_state'],
      'a plugin already off is refused in Claude Code\'s panel\'s words, the program\'s own on the next line, its failure code as the code');
    const e2 = await rejection(O.setPluginEnabled({ launch, run: fake(failedLine('not_installed_at_scope', { installedScope: 'local' })), cwd: '/w', id: 'demo@demo-market', enabled: true, scope: 'user' }));
    eq([e2.message.split('\n')[0], e2.failure.installedScope], ['This plugin is set in .claude/settings.local.json, which is just yours. Turn it on there instead.', 'local'],
      'a plugin set in another scope says where, as the panel does');
    eq([O.toggleWords({ failureCode: 'governed_elsewhere', governingScope: 'project' }, false), O.toggleWords({ failureCode: 'required_by_dependents', disableFirst: ['b@m'] }, false),
      O.toggleWords({ failureCode: 'dependency_missing', dependencies: ['x@m', 'y@m'] }, true), O.toggleWords({ failureCode: 'plugin_policy_blocked' }, true)],
    [['This plugin is set in .claude/settings.json, which your team shares, and that setting wins.', 'Turn it off there instead.'],
      ['Other plugins still use this plugin.', '"b" needs this plugin. Turn "b" off too?'],
      ["This plugin needs plugins that aren't installed.", 'It needs "x" and "y". Install them first, then turn this plugin on.'],
      ["This plugin can't be turned on here.", "Your organization's settings decide this plugin."]],
    'the other reasons a plugin cannot be turned on or off are said as the panel says them');
    calls.length = 0;
    const e3 = await rejection(O.installPlugin({ launch, run: fake(failedLine('installed_from_other_marketplace')), cwd: '/w', id: 'demo@demo-market', scope: 'user' }));
    eq(e3.message.split('\n')[0], 'This plugin is already installed from another marketplace. Uninstall the copy in your Installed list first.', 'an install refused for a reason the panel names says it in its words');
    calls.length = 0;
    const old = async (command, args, o) => { calls.push(args.join(' ')); return args.includes('--json') ? { code: 1, stdout: '', stderr: "error: unknown option '--json'" } : { code: 0, stdout: 'Enabled\n', stderr: '' }; };
    eq(await O.setPluginEnabled({ launch, run: old, cwd: '/w', id: 'demo@demo-market', enabled: true }), null, 'a program that does not know --json is run again without it');
    eq(calls, ['--wrapped plugin enable --json -- demo@demo-market', '--wrapped plugin enable -- demo@demo-market'], 'with no scope named, none is given');
    calls.length = 0;
    await O.uninstallPlugin({ launch, run: fake(() => ({ code: 0, stdout: 'Uninstalled\n', stderr: '' })), cwd: '/w', id: 'demo@demo-market', scope: 'local', keepData: true });
    eq(calls[0].args, ['--wrapped', 'plugin', 'uninstall', '--scope', 'local', '--keep-data', '--', 'demo@demo-market'], 'an uninstall runs without --json, as the panel runs it, and keeps the data when asked');
    const e4 = await rejection(O.uninstallPlugin({ launch, run: fake(() => ({ code: 1, stdout: '', stderr: 'Error: Plugin "demo@demo-market" is not installed in user scope.' })), cwd: '/w', id: 'demo@demo-market', scope: 'user' }));
    eq([e4.message, e4.code], ['This plugin wasn\'t uninstalled. Try again, or copy the error to see what happened.\nPlugin "demo@demo-market" is not installed in user scope.', 'failed'], 'a failed uninstall says so with the program\'s words');
    const e5 = await rejection(O.uninstallPlugin({ launch, run: fake(() => ({ code: 0 })), cwd: '/w', id: O.WORK_PLAN, scope: 'user' }));
    eq([e5.code, /deletes your plans/.test(e5.message)], ['refused', true], 'Agent Tower\'s own work plan plugin is not uninstalled: that would delete the plans, and Agent Tower installs it again');
    const e6 = await rejection(O.uninstallPlugin({ launch, run: fake(() => ({ code: 0 })), cwd: '/w', id: 'demo@demo-market', scope: 'managed' }));
    const e7 = await rejection(O.installPlugin({ launch, run: fake(() => ({ code: 0 })), cwd: '/w', id: '--help', scope: 'user' }));
    eq([e6.code, e7.code], ['invalid', 'invalid'], 'a scope the panel does not offer, or an option given as a plugin id, is refused before any run');
    const e8 = await rejection(O.installPlugin({ launch, run: async () => ({ code: null, timedOut: true, stdout: '', stderr: '' }), cwd: '/w', id: 'demo@demo-market', scope: 'user' }));
    const e9 = await rejection(O.installPlugin({ launch, run: async () => { throw Object.assign(new Error('spawn /fake/claude ENOENT'), { code: 'ENOENT' }); }, cwd: '/w', id: 'demo@demo-market', scope: 'user' }));
    const e10 = await rejection(O.installPlugin({ launch: () => null, cwd: '/w', id: 'demo@demo-market', scope: 'user' }));
    eq([e8.code, e8.message.split('\n')[0], e9.code, e9.message.split('\n')[0], e10.code],
      ['timeout', 'Installing this plugin took too long. It was stopped. Try again, or copy the error to see what happened.', 'unavailable', "Claude Code couldn't be started. Try again, or copy the error to see what happened.", 'unavailable'],
      'a run that timed out or could not start says so in the panel\'s words');
    const seen = [];
    const back = await O.reloadProgram(async (sub) => { seen.push(sub); return sub === 'reload_plugins' ? { plugins: [{ name: 'demo', source: 'demo@demo-market' }, { name: 'cc-plugin-privacy', source: 'cc-plugin-privacy@builtin' }], error_count: 1 } : {}; });
    eq([seen, back], [['get_settings', 'reload_plugins'], { plugins: ['demo@demo-market', 'cc-plugin-privacy@builtin'], errors: 1 }],
      'a running program reads its settings again, then loads its plugins again');
    /* The Marketplaces tab: adding one the user typed or a link named, removing one. */
    calls.length = 0;
    const mkOk = (args, env) => ({ code: 0, stdout: `${JSON.stringify({ command: 'marketplace-add', outcome: 'ok', marketplace: 'fake-market', nonce: env[O.NONCE_VAR] })}\n`, stderr: '' });
    const added = await O.addMarketplace({ launch, run: fake(mkOk), cwd: '/w', source: ' example/fake-market ' });
    await O.addMarketplace({ launch, run: fake(() => ({ code: 0, stdout: 'Added\n', stderr: '' })), cwd: '/w', source: 'https://example.com/marketplace.json', fromLink: true });
    eq([calls[0].args, added.marketplace, calls[1].args, calls[1].env[O.NONCE_VAR]],
      [['--wrapped', 'plugin', 'marketplace', 'add', '--json', '--', 'example/fake-market'], 'fake-market', ['--wrapped', 'plugin', 'marketplace', 'add', '--from-link', '--', 'https://example.com/marketplace.json'], undefined],
      'a marketplace the user typed is added by `plugin marketplace add --json -- <source>`, one a link named with --from-link and without --json, as Claude Code\'s panel adds them');
    calls.length = 0;
    const mkFailed = (code) => (args, env) => ({ code: 1, stdout: `${JSON.stringify({ command: `marketplace-${args[3]}`, outcome: 'failed', failureCode: code, message: 'What the program says.', nonce: env[O.NONCE_VAR] })}\n`, stderr: '' });
    const m1 = await rejection(O.addMarketplace({ launch, run: fake(mkFailed('invalid_source')), cwd: '/w', source: '/nowhere' }));
    const m2 = await rejection(O.removeMarketplace({ launch, run: fake(mkFailed('not_configured')), cwd: '/w', name: 'fake-market' }));
    const m3 = await rejection(O.addMarketplace({ launch, run: fake(mkFailed('manifest_missing')), cwd: '/w', source: 'example/empty' }));
    const m4 = await rejection(O.removeMarketplace({ launch, run: fake(mkFailed('managed')), cwd: '/w', name: 'company' }));
    const m5 = await rejection(O.addMarketplace({ launch, run: fake(() => ({ code: 1, stdout: '', stderr: 'Error: boom' })), cwd: '/w', source: 'example/other' }));
    const m6 = await rejection(O.removeMarketplace({ launch, run: fake(() => ({ code: 0 })), cwd: '/w', name: '--all' }));
    eq([m1.code, m1.message, m2.message.split('\n')[0], calls[1].args, m3.message.split('\n')[0], m4.message.split('\n')[0], m5.message, m6.code, calls.length],
      ['invalid_source', "This source can't be used. Check that it's a GitHub owner/repo, a git URL, a URL or path to a marketplace.json file, or a folder that exists. Copy the error to see why.\nWhat the program says.",
        'This marketplace is no longer added. The list was out of date.', ['--wrapped', 'plugin', 'marketplace', 'remove', '--json', '--', 'fake-market'],
        "This source has no marketplace file. A folder or repository needs a .claude-plugin/marketplace.json file. This marketplace wasn't added. Copy the error to see why.",
        "This marketplace can't be removed here. Your organization provides it.",
        'Something went wrong while adding this marketplace. Check the source, then try again, or copy the error to see what happened.\nboom', 'invalid', 5],
      'a marketplace that is not added or removed says why in the panel\'s words, the program\'s own on the next line; a name that is an option is refused before any run');
    calls.length = 0;
    const upOk = (args, env) => ({ code: 0, stdout: `${JSON.stringify({ command: 'marketplace-update', outcome: 'ok', marketplace: 'fake-market', nonce: env[O.NONCE_VAR] })}\n`, stderr: '' });
    const up = await O.refreshMarketplace({ launch, run: fake(upOk), cwd: '/w', name: 'fake-market' });
    const u1 = await rejection(O.refreshMarketplace({ launch, run: fake(mkFailed('managed')), cwd: '/w', name: 'company' }));
    const u2 = await rejection(O.refreshMarketplace({ launch, run: async () => ({ code: null, timedOut: true, stdout: '', stderr: '' }), cwd: '/w', name: 'fake-market' }));
    const own = await rejection(O.removeMarketplace({ launch, run: fake(() => ({ code: 0 })), cwd: '/w', name: O.WORK_PLAN_MARKET }));
    eq([calls[0].args, up.outcome, u1.message.split('\n')[0], u2.message.split('\n')[0], own.code, /deletes your plans/.test(own.message), calls.length],
      [['--wrapped', 'plugin', 'marketplace', 'update', '--json', '--', 'fake-market'], 'ok', "This marketplace can't be refreshed here. Your organization provides it.",
        'Refreshing this marketplace took too long. It was stopped. Try again, or copy the error to see what happened.', 'refused', true, 2],
      'a marketplace is refreshed by `plugin marketplace update --json -- <name>`, as the Marketplaces tab refreshes one; the marketplace of Agent Tower\'s work plan plugin is not removed, as that would uninstall the plugin and delete the plans');
    const echo = await O.runCommand(process.execPath, ['-e', 'let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{process.stdout.write(s.toUpperCase());process.stderr.write("e");process.exit(3)})'], { stdin: 'abc', timeout: 10000 });
    eq([echo.code, echo.stdout, echo.stderr, echo.timedOut], [3, 'ABC', 'e', false], 'a command line gets its input and its exit code and both outputs come back');
    const slow = await O.runCommand(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { timeout: 300 });
    eq([slow.timedOut, slow.code === 0], [true, false], 'a command line past its time is stopped');
  }

  /* ---------- the Sandbox and Skills dialogs' edits ---------- */
  {
    eq([D.sandboxEditOf({ mode: 'regular' }), D.sandboxEditOf({ excludeCommand: '  npm test ' }), D.sandboxEditOf({ allowUnsandboxedCommands: 'yes' }), D.sandboxEditOf({ allowedDomains: ['x'] }), D.sandboxEditOf({})],
      [{ mode: 'regular' }, { excludeCommand: 'npm test' }, null, null, null], 'a sandbox edit is a mode, the unsandboxed fallback or a command to exclude, and nothing else');
    const base = { supported: true, enabled: true, enabled_in_settings: true, mode: 'auto-allow', locked: false, overrides_locked: false, auto_allow_available: true, no_sandbox_allowed: true,
      unsandboxed_fallback: true, dependencies: { errors: [], warnings: [] }, excluded_commands: [], setting_sources: 'user,project,local', restrictions: {} };
    const e = (over) => D.sandboxEditsOf({ ...base, ...over });
    eq([e({}).modes.map((m) => m.value), e({ auto_allow_available: false, no_sandbox_allowed: false }).modes.map((m) => [m.value, m.label]), e({ no_sandbox_allowed: false, mode: 'disabled' }).current],
      [['auto-allow', 'regular', 'disabled'], [['regular', 'Sandbox commands']], 'regular'], 'the Mode buttons are those the program offers, labelled as the panel labels them');
    eq(e({ locked: true }), { modes: e({ locked: true }).modes, current: 'auto-allow', reason: 'These settings are set by a higher-priority configuration and cannot be changed here.', notice: '',
      locked: { mode: 'These settings are set by a higher-priority configuration and cannot be changed here.', allowUnsandboxedCommands: '', excludeCommand: 'These settings are set by a higher-priority configuration and cannot be changed here.' } },
    'a sandbox the policy locks cannot have its mode changed nor commands excluded');
    eq([e({ setting_sources: 'user' }).locked, e({ overrides_locked: true }).locked.allowUnsandboxedCommands, e({ enabled_in_settings: false, enabled: false }).locked.allowUnsandboxedCommands,
      e({ supported: false, unsupported_reason: 'wsl1' }).reason, e({ enabled: false }).notice],
    [{ mode: "This session doesn't read this folder's settings, so changes here wouldn't apply. You can set them in your own settings (~/.claude/settings.json). If you trust this folder later, start a new session.",
      allowUnsandboxedCommands: "This session doesn't read this folder's settings, so changes here wouldn't apply. You can set them in your own settings (~/.claude/settings.json). If you trust this folder later, start a new session.",
      excludeCommand: "This session doesn't read this folder's settings, so changes here wouldn't apply. You can set them in your own settings (~/.claude/settings.json). If you trust this folder later, start a new session." },
    'Set by a higher-priority configuration.', 'Turn the sandbox on to change this.', 'Sandboxing needs WSL2; it is not available on WSL1.',
    'The sandbox is on in the settings but did not start in this session; start a new session to try again.'],
    'what else keeps an edit from being offered is said in the panel\'s words');
    eq([D.sandboxRefusal({ ...base, no_sandbox_allowed: false }, { mode: 'disabled' }), D.sandboxRefusal(base, { mode: 'disabled' }), D.sandboxShows({ ...base, excluded_commands: ['npm test'] }, { excludeCommand: '"npm test"' })],
      ['This mode is not offered in this session.', '', true], 'a mode not offered is refused, and an excluded command counts as shown without its quotes');
    eq([D.skillHandlesOf(undefined), D.skillHandlesOf({}), D.skillHandlesOf({ aliases: ['a'], unqualified_name: 'x', bare_name_reserved: false }), D.skillHandlesOf({ other: 1 })],
      [undefined, {}, { aliases: ['a'], unqualified_name: 'x', bare_name_reserved: false }, null], 'a skill\'s handles go back to the program as it gave them');
    eq([D.skillLockOf({ locked_by: 'plugin' }), D.skillLockOf({ locked_by: 'reserved-name' }), D.skillLockOf({})],
      ['Managed with its plugin', "Settings can't store an entry with this name; rename the skill's folder or file to configure it", ''], 'a locked skill says why, as the panel does');
    const runs = [];
    const run = (reply) => async (command, args, o) => { runs.push({ args, env: o.env, stdin: o.stdin, timeout: o.timeout }); return reply; };
    const launch = (args) => ({ command: '/fake/claude', args, env: { CLAUDECODE: '1', TRACEPARENT: 't', KEEP: 'k' } });
    eq(await D.runEdit({ launch, run: run({ code: 0, stdout: '{"ok":true}' }), cwd: '/w', rootArgs: ['--setting-sources=user,local'], subcommand: 'edit-sandbox-settings', input: { mode: 'regular' }, what: 'the sandbox setting' }), {},
      'a saved edit');
    eq([runs[0].args, runs[0].stdin, runs[0].env, runs[0].timeout], [['--setting-sources=user,local', 'edit-sandbox-settings', '--json'], '{"mode":"regular"}', { KEEP: 'k' }, 30000],
      'the edit goes to the subcommand as JSON, the program\'s setting sources first and the markers of a parent session left out');
    const bad1 = await rejection(D.runEdit({ launch, run: run({ code: 1, stdout: '', stderr: '\u001B[31mError: The sandbox cannot run on this machine yet\u001B[0m\n' }), cwd: '/w', subcommand: 'edit-sandbox-settings', input: {}, what: 'the sandbox setting' }));
    const bad2 = await rejection(D.runEdit({ launch, run: run({ code: 2, stdout: '', stderr: '' }), cwd: '/w', subcommand: 'edit-skill-overrides', input: {}, what: 'the skill state' }));
    eq([bad1.message, bad2.message], ['The sandbox cannot run on this machine yet', 'Claude Code could not save the skill state (exit code 2).'], 'a refused edit says the program\'s words, or the panel\'s when it said none');
    eq([await D.runEdit({ launch, run: run({ code: null, timedOut: true }), cwd: '/w', subcommand: 'x', input: {}, what: 'w' }), await D.runEdit({ launch, run: run({ code: null, tooLarge: true }), cwd: '/w', subcommand: 'x', input: {}, what: 'w' })],
      [{ unconfirmed: 'timeout' }, { unconfirmed: 'output' }], 'an edit stopped before it said is unconfirmed, and the dialog is read anyway');
    let n = 0;
    const read = await D.readUntil(async () => ++n, (v) => v >= 3, { every: 1 });
    eq([read, n], [{ value: 3, shown: true }, 3], 'the dialog is read again until it shows the edit');
    eq([D.settled({ a: 1 }, { shown: true }, 'value'), D.settled({ a: 1 }, { shown: false }, 'state'), D.settled({ a: 1 }, { shown: false, unconfirmed: 'timeout' }, 'value').notice],
      [{ a: 1 }, { a: 1, pending: true, notice: 'Saved, but this session still shows the previous state. It may not have picked the change up yet; reopen this dialog to check.' },
        'Claude Code took too long to confirm the change, and this session still shows the previous value. Try again, or reopen this dialog to check.'],
      'an edit the dialog does not show yet is marked pending, in the panel\'s words');
    const listed = [];
    const lr = await D.listPlugins({ launch: (args) => ({ command: '/c', args, env: {} }), cwd: '/w', marketplaces: false, dataSizeOf: 'demo@demo-market', run: async (c, args) => {
      listed.push(args.join(' '));
      return { stdout: JSON.stringify([{ id: 'demo@demo-market', version: '1', scope: 'local', enabled: true, projectPath: '/w', dataDirSize: { bytes: 2048, human: '2.0 KB' } },
        { id: 'org@m', version: '1', scope: 'managed', enabled: true }, { id: 'cc-plugin-privacy@builtin', version: 'unknown', scope: 'user', enabled: true, lock: 'on' }]) };
    } });
    eq([listed[0], lr.installed.map((p) => [p.id, p.lock || '', p.projectPath || '', p.dataSize ? p.dataSize.human : ''])],
      ['plugin list --json --data-size=demo@demo-market --locked-off', [['demo@demo-market', '', '/w', '2.0 KB'], ['org@m', 'on', '', ''], ['cc-plugin-privacy@builtin', 'on', '', '']]],
      'the list says a plugin\'s saved data when asked, the folder a project install is for, and which plugins cannot be turned on or off');
  }

  /* ---------- the engine and a conversation ---------- */
  const config = tmp('writes-config');
  const store = tmp('writes-store');
  const work = tmp('writes-work');
  const cli = path.join(tmp('writes-cli'), 'fake-claude-cli.js');
  fs.writeFileSync(cli, `'use strict';\n(${fakeCli.toString()})();\n`);
  const stateFile = path.join(tmp('writes-state'), 'state.json');
  const initial = { calls: [], behave: '',
    plugins: [{ id: O.WORK_PLAN, version: '1.0.0', scope: 'user', enabled: true }],
    sandbox: { supported: true, enabled: true, enabled_in_settings: true, mode: 'auto-allow', locked: false, overrides_locked: false, policy_origins: [], auto_allow_available: true, no_sandbox_allowed: true,
      unsandboxed_fallback: true, dependencies: { errors: [], warnings: [] }, excluded_commands: [], setting_sources: 'user,project,local', restrictions: { fs_deny_read: [], network_allowed_domains: ['example.com'] } },
    skills: [{ name: 'demo', display_name: 'demo', description: 'A demo', source: 'user', tokens: 5, state: 'on', advertised: true, handles: {} },
      { name: 'p:skill', display_name: 'p:skill', description: 'Of a plugin', source: 'plugin', tokens: 7, state: 'on', locked_by: 'plugin', advertised: true, handles: { aliases: ['skill'] } }] };
  fs.writeFileSync(stateFile, JSON.stringify(initial));
  const state = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const setState = (f) => { const s = state(); f(s); fs.writeFileSync(stateFile, JSON.stringify(s)); };
  const prog = standIn((sub) => {
    const s = state();
    if (sub === 'get_sandbox_dialog') return s.sandbox;
    if (sub === 'get_skills_dialog') return { skills: s.skills };
    if (sub === 'reload_plugins') return { commands: [], plugins: s.plugins.filter((p) => p.enabled).map((p) => ({ name: p.id.split('@')[0], source: p.id })), error_count: 0 };
    if (sub === 'get_settings') return { applied: {}, effective: {} };
    return {};
  });
  const chan = { name: 'Claude Code', program: process.execPath, args: [cli], env: { FAKE_STATE: stateFile } };
  const engine = createEngine({ env: { PATH: process.env.PATH, CLAUDE_CONFIG_DIR: config, CLAUDECODE: '1' }, storageDir: store, channels: () => [chan], log: () => {}, spawn: prog.spawn });
  try {
    eq(X.ENGINE_CALLS.map((n) => engine.remoteCalls.includes(n) && typeof engine[n] === 'function'), X.ENGINE_CALLS.map(() => true), 'the engine names its plugin calls for a window');
    const c = await engine.createSession(work, {});
    eq(['setSandboxSetting', 'setSkillState', 'restartProgram', 'mcpStatus'].map((n) => c.remoteCalls.includes(n) && typeof c[n] === 'function'), [true, true, true, true],
      'and a conversation its sandbox, skill, restart and MCP status calls');
    eq([await c.mcpStatus(), c.running()], [{ mcpServers: [] }, false], 'mcpStatus() of a conversation whose program does not run answers no servers and starts none');
    const list0 = await engine.listPlugins({ cwd: work });
    eq(list0.installed.map((p) => [p.id, p.workPlan === true]), [[O.WORK_PLAN, true]], 'Agent Tower\'s work plan plugin is listed as a user plugin and marked as Agent Tower\'s');
    const none = await engine.installPlugin({ id: 'demo@demo-market', scope: 'project', cwd: work });
    eq([none.installed.map((p) => [p.id, p.scope, p.enabled]), none.reload], [[[O.WORK_PLAN, 'user', true], ['demo@demo-market', 'project', true]], { told: 0, failed: 0 }],
      'an install answers with the list read again; with no program running there is none to tell');
    const call = state().calls.find((x) => x.argv.includes('install'));
    eq([call.argv, call.cwd, call.nonce.length, call.claudecode], [['plugin', 'install', '--scope', 'project', '--json', '--', 'demo@demo-market'], fs.realpathSync(work), 32, ''],
      'it ran the channel\'s program in the conversation\'s folder, without the marker of a parent Claude Code session');
    await withTimeout(c.start(), 5000, 'the program start');
    prog.asked.length = 0;
    eq([Array.isArray((await c.mcpStatus()).mcpServers), prog.asked], [true, ['mcp_status']], 'while it runs, mcpStatus() asks the program its mcp_status alone');
    prog.asked.length = 0;
    const off = await engine.setPluginEnabled({ id: 'demo@demo-market', enabled: false, scope: 'project', cwd: work });
    eq([off.installed.find((p) => p.id === 'demo@demo-market').enabled, off.reload, prog.asked], [false, { told: 1, failed: 0 }, ['get_settings', 'reload_plugins']],
      'turning a plugin off tells the running program to read its settings and load its plugins again, as Claude Code\'s panel does');
    const again = await rejection(engine.setPluginEnabled({ id: 'demo@demo-market', enabled: false, scope: 'project', cwd: work }));
    eq([again && again.code, again && again.message.split('\n')[0]], ['already_in_goal_state', 'This plugin is already off. The list was out of date.'], 'a second turn-off is refused with the panel\'s words');
    const wrong = await rejection(engine.setPluginEnabled({ id: 'demo@demo-market', enabled: true, scope: 'user', cwd: work }));
    eq([wrong.code, wrong.message.split('\n')[0]], ['not_installed_at_scope', 'This plugin is set in .claude/settings.json, which your team shares. Turn it on there instead.'], 'and so is one in the wrong scope');
    const missing = await rejection(engine.installPlugin({ id: 'nope@other', scope: 'user', cwd: work }));
    eq([missing.code, missing.message], ['not_found', 'Something went wrong while installing this plugin. Try again, or copy the error to see what happened.\nPlugin "nope" not found in marketplace "other".'],
      'an install the program refuses for a reason the panel does not name says the program\'s words');
    const plan = await rejection(engine.uninstallPlugin({ id: O.WORK_PLAN, scope: 'user', cwd: work }));
    eq([plan.code, state().plugins.some((p) => p.id === O.WORK_PLAN)], ['refused', true], 'the work plan plugin stays installed');
    const planOff = await engine.setPluginEnabled({ id: O.WORK_PLAN, enabled: false, scope: 'user', cwd: work, reload: false });
    eq([planOff.installed.find((p) => p.id === O.WORK_PLAN).enabled, planOff.reload], [false, null], 'it can be turned off, as the panel lets it, and a call may leave the programs untold');
    const gone = await engine.uninstallPlugin({ id: 'demo@demo-market', scope: 'project', keepData: true, cwd: work });
    eq([gone.installed.map((p) => p.id), state().calls.filter((x) => x.argv.includes('uninstall')).pop().argv],
      [[O.WORK_PLAN], ['plugin', 'uninstall', '--scope', 'project', '--keep-data', '--', 'demo@demo-market']], 'an uninstall keeps the data when asked, and the list no longer has the plugin');
    eq(await engine.reloadPlugins(), { told: 1, failed: 0 }, 'reloadPlugins() tells every running program, for the panel\'s Try again');

    /* The sandbox. */
    const sb = await c.setSandboxSetting({ excludeCommand: 'npm test' });
    const edit = state().calls.filter((x) => x.argv.includes('edit-sandbox-settings')).pop();
    eq([sb.excludedCommands, sb.restrictions.allowedDomains, sb.pending, edit.argv, JSON.parse(edit.input), edit.cwd],
      [['npm test'], ['example.com'], undefined, ['--setting-sources=user,project,local', 'edit-sandbox-settings', '--json'], { excludeCommand: 'npm test' }, fs.realpathSync(work)],
      'a command excluded from the sandbox is written by the program\'s subcommand in the conversation\'s folder, and the dialog read again shows it');
    eq((await c.setSandboxSetting({ allowUnsandboxedCommands: false })).unsandboxedFallback, false, 'the unsandboxed fallback is turned off');
    const before = state().calls.length;
    const bad = await rejection(c.setSandboxSetting({ allowedDomains: ['x.com'] }));
    setState((s) => { s.sandbox.locked = true; });
    const locked = await rejection(c.setSandboxSetting({ mode: 'regular' }));
    eq([bad.code, bad.message, locked.code, locked.message, state().calls.length === before], ['invalid', 'Not a sandbox settings edit.', 'locked', 'These settings are set by a higher-priority configuration and cannot be changed here.', true],
      'an edit the panel does not offer, or one of a sandbox the policy locks, is refused without running anything');
    eq((await c.sandboxInfo()).edits.locked.mode, 'These settings are set by a higher-priority configuration and cannot be changed here.', 'sandboxInfo() says so too, for the page to draw');
    setState((s) => { s.sandbox.locked = false; s.behave = 'refuse'; });
    const refusedEdit = await rejection(c.setSandboxSetting({ mode: 'regular' }));
    eq([refusedEdit.code, refusedEdit.message], ['failed', 'The sandbox cannot run on this machine yet: bubblewrap (bwrap) not installed'], 'an edit the program refuses says the program\'s words');
    setState((s) => { s.behave = 'ignore'; });
    const t0 = Date.now();
    const pend = await c.setSandboxSetting({ mode: 'regular' });
    eq([pend.pending, pend.notice, pend.mode, Date.now() - t0 >= 3000], [true, "Saved, but this session still shows the previous value. A higher-priority setting may be overriding it, or the session hasn't picked the change up yet.", 'auto-allow', true],
      'an edit the dialog still does not show after the panel\'s reads is pending, with its words');

    /* The skills. */
    setState((s) => { s.behave = ''; });
    const sk = await c.setSkillState('demo', 'name-only');
    const skEdit = state().calls.filter((x) => x.argv.includes('edit-skill-overrides')).pop();
    eq([sk.skills.map((x) => [x.name, x.state]), skEdit.argv, JSON.parse(skEdit.input)], [[['demo', 'name-only'], ['p:skill', 'on']], ['edit-skill-overrides', '--json'], { name: 'demo', state: 'name-only', handles: {} }],
      'a skill\'s state is written by the program\'s subcommand with the handles the dialog gave, and the dialog read again shows it');
    const lockedSkill = await rejection(c.setSkillState('p:skill', 'off'));
    const noSkill = await rejection(c.setSkillState('ghost', 'off'));
    const badState = await rejection(c.setSkillState('demo', 'sometimes'));
    eq([lockedSkill.code, lockedSkill.message, noSkill.code, badState.message], ['locked', 'Managed with its plugin', 'invalid', 'Not a skill state edit.'], 'a locked skill, one the session does not have, and a state the panel does not offer are refused');
    const both = await Promise.all([c.setSkillState('demo', 'off'), c.setSkillState('demo', 'user-invocable-only')]);
    eq([both.map((r) => r.skills[0].state), state().skills[0].state], [['off', 'user-invocable-only'], 'user-invocable-only'], 'two edits run one after the other, as the panel queues them');

    /* Restart. */
    const startsBefore = prog.starts.length;
    eq(await withTimeout(c.restartProgram(), 8000, 'the restart'), true, 'the program is restarted');
    eq(prog.starts.length, startsBefore + 1, 'a new program was started');
  } catch (e) {
    bad(`the engine's writes: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
  ok('the engine with its writes disposes');

  /* ---------- through the conversation host ---------- */
  {
    const H = (f) => require(path.join(root, 'src', 'agent-host', f));
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const { createRunners } = H('runners.js');
    const remote = H('remote.js');
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const { fakeProgram } = require('./96b-engine-claude.js');
    const fakeFile = path.join(tmp('writes-host-fake'), 'fake-claude.js');
    fs.writeFileSync(fakeFile, `'use strict';\n(${fakeProgram.toString()})();\n`);
    const hchan = { name: 'Fake', program: process.execPath, args: [fakeFile], env: { FAKE_CHANNEL: 'Fake' } };
    const henv = { ...process.env, CLAUDE_CONFIG_DIR: tmp('writes-host-config') };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete henv[k];
    const base = tmp('writes-host');
    const d = dirs(base);
    const logs = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => logs.push(l) });
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), runners, descendants: async () => 0, idleConversationMs: 300, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: { claude: { channels: () => [hchan], env: henv, storageDir: tmp('writes-host-store'), spawn: runners.spawn, log: () => {} } } }) });
    await host.listen();
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [hchan], storageDir: base } } });
    try {
      const hc = await w.createSession(tmp('writes-host-cwd'), {});
      await hc.history();
      eq(['setSandboxSetting', 'setSkillState', 'restartProgram'].map((n) => typeof hc[n]), ['function', 'function', 'function'], 'a window\'s copy of the conversation has the write calls');
      const e1 = await rejection(hc.setSkillState('demo', 'sometimes'));
      eq([e1 && e1.code, e1 && e1.message], ['invalid', 'Not a skill state edit.'], 'a refusal comes back to the window with its code and words');
      const view = w.engine('claude');
      eq(X.ENGINE_CALLS.map((n) => typeof view[n]), X.ENGINE_CALLS.map(() => 'function'), 'the engine\'s plugin calls reach it in the host');
      const e2 = await rejection(view.uninstallPlugin({ id: O.WORK_PLAN, scope: 'user' }));
      eq(e2 && e2.code, 'refused', 'and their refusals come back with their code');
      eq(await view.reloadPlugins(), { told: 0, failed: 0 }, 'reloadPlugins() answers through the host');
      hc.dispose();
    } catch (e) {
      bad(`the writes through the host: ${(e && e.stack) || e}; host log: ${logs.slice(-6).join(' | ').slice(0, 1200)}`);
    } finally {
      await w.dispose();
      host.close({});
      await wait(300);
    }
  }
};
