// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin Agent Tower puts into Antigravity, chat/antigravity-plugin/agent-work-plan: a plugin folder that
 * Antigravity loads from ~/.gemini/config/plugins/. Its shared scripts are copied from shared/ (shared/copies.json, node
 * build/copies.js), its skills are the shared templates filled from shared/plugin/antigravity/, and the files in OWN
 * are its own: the manifest, hooks.json, mcp_config.json, and the scripts that translate between Antigravity's hooks
 * and the shared ones (hooks/run-event.js), serve the row tools (hooks/plan-mcp.js) and add the supervisor note
 * (hooks/tell-supervisor.js).
 *
 * run-event.js is run here as Antigravity runs it: with node from the plugin's folder, laid out as installed under a
 * .gemini folder, with an event in Antigravity's own fields on standard input. What it prints has only keys Antigravity
 * reads for that event: injectSteps, overwriteResult, decision and reason.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = 'chat/antigravity-plugin/agent-work-plan';
const OWN = Object.freeze([
  `${ROOT}/plugin.json`,
  `${ROOT}/hooks.json`,
  `${ROOT}/mcp_config.json`,
  `${ROOT}/hooks/run-event.js`,
  `${ROOT}/hooks/plan-mcp.js`,
  `${ROOT}/hooks/tell-supervisor.js`,
]);
/* No retitle skill: Antigravity cannot rename a conversation over ACP, and the chat pages take no rename request from one
   (chat/src/host/retitle.js). No skill-search skill either: agy loads skills by their descriptions itself, and the
   extension writes no skill list for an Antigravity conversation, so a search there could find nothing. */
const SKILLS = Object.freeze(['maintain', 'messages', 'supervisor']);
/* The keys of plugin.json that Antigravity's schema allows (https://antigravity.google/schemas/v1/plugin.json). */
const MANIFEST_KEYS = ['$schema', 'name', 'displayName', 'description', 'version', 'disabled', 'logo', 'suggestedPrompts', 'skills', 'author',
  'homepage', 'repository', 'license', 'keywords', 'extensions'];
/* The keys of a hook's answer that Antigravity reads, by event; any other key makes it drop the whole answer. */
const ANSWER_KEYS = { SessionStart: ['injectSteps'], PreInvocation: ['injectSteps'], PostToolUse: ['overwriteResult'], Stop: ['decision', 'reason'] };
const CONV = 'c0ffee00-0000-4000-8000-0000000000a1';
const OTHER = 'c0ffee00-0000-4000-8000-0000000000b2';

module.exports = async ({ eq, note, tmp, root }) => {
  const copies = require(path.join(root, 'build', 'copies.js'));
  const listed = copies.list(root).filter((c) => c.path.startsWith(`${ROOT}/`));
  const off = copies.check(root).filter((p) => p.startsWith(`${ROOT}/`));
  eq([listed.filter((c) => !c.fill).length > 0, off], [true, []], 'each copy in the Antigravity plugin is what node build/copies.js makes from shared/');
  eq(listed.filter((c) => c.fill && c.path.endsWith('/SKILL.md')).map((c) => [c.path.split('/').slice(-2)[0], c.fill]), SKILLS.map((n) => [n, `shared/plugin/antigravity/${n}-skill.txt`]),
    'each of its skills is its shared template filled from shared/plugin/antigravity');
  {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'copies.json'), 'utf8')).plugins.antigravity;
    eq([manifest.skills.includes('retitle'), fs.existsSync(path.join(root, 'shared', 'plugin', 'antigravity', 'retitle-skill.txt')),
      fs.existsSync(path.join(root, ROOT, 'skills', 'retitle')), listed.some((c) => c.path.includes('/skills/retitle/'))], [false, false, false, false],
    'it has no retitle skill: none in shared/copies.json, no fill for one, and no copy of one in the plugin');
    eq([manifest.skills.includes('skill-search'), fs.existsSync(path.join(root, 'shared', 'plugin', 'antigravity', 'skill-search-skill.txt')),
      fs.existsSync(path.join(root, ROOT, 'skills', 'skill-search')), listed.some((c) => c.path.includes('/skills/skill-search/'))], [false, false, false, false],
    'nor a skill-search skill: none in shared/copies.json, no fill for one, and no copy of one in the plugin');
    const plugins = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'copies.json'), 'utf8')).plugins;
    eq(['claude', 'codex', 'opencode'].filter((a) => !plugins[a].skills.includes('skill-search')), [],
      'the Claude Code, Codex and OpenCode plugins still carry the skill-search skill');
  }
  const plain = (rel) => listed.filter((c) => !c.fill).map((c) => path.posix.basename(c.path)).includes(rel);
  eq(['plan_agent.js', 'inject-work-plan.js', 'nudge-work-plan.js', 'remind-work-plan.js', 'plan-row.js', 'message.js', 'steward.js',
    'steward-relay.js', 'steward-peek.js', 'steward_table.js', 'agent_states.js', 'proc_alive.js', 'supervising.js', 'peeking.js', 'pyextra.js']
    .filter((f) => !plain(f)), [], 'it carries the hooks, the row and message commands, the supervisor\'s scripts and what they import');
  eq([plain('run-python.sh'), fs.existsSync(path.join(root, ROOT, 'hooks', 'run-python.sh'))], [false, false],
    'it does not carry run-python.sh: its scripts run with the Node launcher');
  /* Nor the rename command: nothing in the plugin tells the model to run it, and it could only answer that Antigravity
     conversations are not renamed. */
  eq([plain('retitle.js'), fs.existsSync(path.join(root, ROOT, 'hooks', 'retitle.js'))], [false, false],
    'it does not carry retitle.js, neither as a listed copy nor as a file left in the plugin');

  const all = [];
  const walk = (rel) => {
    let entries = [];
    try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      if (e.name === '__pycache__') continue;
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r); else all.push(r);
    }
  };
  walk(ROOT);
  const known = new Set([...listed.map((c) => c.path), ...OWN]);
  eq([all.filter((f) => !known.has(f)), OWN.filter((f) => !all.includes(f))], [[], []], 'every file of the plugin is a listed copy or one of its own, and each of its own is there');

  const json = (f) => { try { return JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); } catch (e) { return { unreadable: e.message }; } };
  {
    const m = json(`${ROOT}/plugin.json`);
    eq([m.name, Object.keys(m).filter((k) => !MANIFEST_KEYS.includes(k)), /^\d+\.\d+\.\d+$/.test(String(m.version)), typeof m.description, m.disabled],
      ['agent-work-plan', [], true, 'string', undefined],
      'plugin.json names the plugin agent-work-plan, a version and a description, with only keys Antigravity\'s schema allows, and starts it enabled');
  }
  {
    const h = json(`${ROOT}/hooks.json`);
    const groups = Object.keys(h);
    const g = h[groups[0]] || {};
    const flat = (e) => (Array.isArray(g[e]) ? g[e].map((x) => x.command) : null);
    const wrapped = Array.isArray(g.PostToolUse) ? g.PostToolUse.map((x) => [x.matcher, (x.hooks || []).map((y) => y.command)]) : null;
    const RUN = 'node ./hooks/run-event.js';
    eq([groups, Object.keys(g).sort(), flat('SessionStart'), flat('PreInvocation'), flat('Stop'), wrapped],
      [['agent-work-plan'], ['PostToolUse', 'PreInvocation', 'SessionStart', 'Stop'], [RUN], [RUN], [RUN], [['', [RUN]]]],
      'hooks.json has one named group that runs run-event.js with node from the plugin\'s folder on SessionStart, PreInvocation and Stop, and on PostToolUse for every tool');
    const timeouts = ['SessionStart', 'PreInvocation', 'Stop'].map((e) => (g[e] || [])[0] && g[e][0].timeout).concat([((g.PostToolUse || [])[0] || { hooks: [{}] }).hooks[0].timeout]);
    eq(timeouts.every((t) => Number.isInteger(t) && t > 0 && t <= 60), true, 'each handler has a timeout of a minute or less');
  }
  {
    const m = json(`${ROOT}/mcp_config.json`);
    eq([Object.keys(m.mcpServers || {}), m.mcpServers && m.mcpServers.work_plan && m.mcpServers.work_plan.command, m.mcpServers && m.mcpServers.work_plan && m.mcpServers.work_plan.args],
      [['work_plan'], 'node', ['${PLUGIN_ROOT}/hooks/plan-mcp.js']], 'mcp_config.json runs one server, work_plan, as plan-mcp.js in the plugin\'s folder with node');
  }

  /* The plugin as Antigravity holds it: <home>/.gemini/config/plugins/agent-work-plan, its plans in
     <home>/.gemini/plugins/data/agent-work-plan-agent-tower. */
  const home = tmp('agy-plugin-home');
  const gemini = path.join(home, '.gemini');
  const plugin = path.join(gemini, 'config', 'plugins', 'agent-work-plan');
  fs.cpSync(path.join(root, ROOT), plugin, { recursive: true });
  const data = path.join(gemini, 'plugins', 'data', 'agent-work-plan-agent-tower');
  fs.mkdirSync(data, { recursive: true });
  const chatHome = path.join(home, '.agent-tower-chat');
  const baseEnv = { ...process.env, HOME: home, USERPROFILE: home, AGENT_TOWER_CHAT_HOME: chatHome, AGENT_WORK_PLAN_HOME: path.join(home, '.agent-work-plan') };
  delete baseEnv.AGENT_TOWER_ANTIGRAVITY_PANEL;
  const event = (name, more = {}) => ({ hookEventName: name, conversationId: CONV, rootConversationId: CONV, cwd: '/work/repo', workspacePaths: ['/work/repo'],
    transcriptPath: path.join(home, 'transcript.jsonl'), modelName: 'gemini-test', lastUserInput: 'fix the parser', ...more });
  const hook = (input, env = {}) => {
    const r = cp.spawnSync(process.execPath, [path.join('hooks', 'run-event.js')], { cwd: plugin, input: typeof input === 'string' ? input : JSON.stringify(input),
      encoding: 'utf8', env: { ...baseEnv, ...env }, timeout: 60000 });
    let out = null;
    try { out = JSON.parse(r.stdout); } catch (_) { out = { unparsed: r.stdout, err: (r.stderr || '').slice(-300) }; }
    return { status: r.status, out };
  };
  const strange = (name, out) => Object.keys(out).filter((k) => !ANSWER_KEYS[name].includes(k));
  const steps = (out) => (Array.isArray(out.injectSteps) ? out.injectSteps.map((s) => s && s.systemMessage && s.systemMessage.systemMessage) : []);
  const writeConfig = (v) => fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify(v));
  const plan = path.join(data, `${CONV}.json`);

  /* SessionStart: the note on reply images, in a process a chat page started, as a system message. */
  writeConfig({ replyImages: true });
  {
    const outside = hook(event('SessionStart'));
    const inside = hook(event('SessionStart', { conversationId: OTHER, rootConversationId: OTHER }), { AGENT_TOWER_ANTIGRAVITY_PANEL: '1' });
    eq([outside.status, outside.out, inside.status, strange('SessionStart', inside.out), steps(inside.out).some((t) => /^This panel shows images/.test(t || '')),
      steps(inside.out).some((t) => (t || '').includes(path.join(chatHome, 'scratch', OTHER).split(path.sep).join('/')))],
    [0, {}, 0, [], true, true],
    'SessionStart says nothing outside a chat page, and in one tells the model, as a system message, that the page shows images saved in the conversation\'s own folder');
  }

  /* PreInvocation: the first model call of a turn gets the plan, as UserPromptSubmit would; the next calls of the turn
     get nothing; after a Stop, the next call is a new turn even with the same words. */
  fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Fix the parser', state: 'todo' }] }));
  writeConfig({ remindMinCalls: 1, offerMinToolCalls: 1, offerMinTurns: 1 });
  {
    const first = hook(event('PreInvocation', { invocationNum: 0, initialNumSteps: 1 }));
    const again = hook(event('PreInvocation', { invocationNum: 1, initialNumSteps: 3 }));
    const said = steps(first.out).join('\n');
    eq([first.status, strange('PreInvocation', first.out), /work plan \(1 todo\)/.test(said), said.includes(plan), /agent-work-plan_work_plan/.test(said), again.out],
      [0, [], true, true, true, {}],
      'the first PreInvocation of a turn injects the plan, naming its file and the row tools of the agent-work-plan_work_plan server, and the next one of the turn adds nothing');
  }

  /* Skill search: no note on it, even with config.json's skillSearch on, at a session start or on a turn's first model
     call, and run-event.js runs no tell-skill-search.js for any event. */
  {
    const conv = 'c0ffee00-0000-4000-8000-0000000000e5';
    const at = (more) => event(more.hookEventName, { conversationId: conv, rootConversationId: conv, ...more });
    writeConfig({ skillSearch: 'on' });
    const said = [hook(at({ hookEventName: 'SessionStart' }), { AGENT_TOWER_ANTIGRAVITY_PANEL: '1' }), hook(at({ hookEventName: 'PreInvocation', invocationNum: 0 }))]
      .map((r) => JSON.stringify(r.out));
    const table = fs.readFileSync(path.join(root, ROOT, 'hooks', 'run-event.js'), 'utf8');
    const listed = table.slice(table.indexOf('const TABLE = {'), table.indexOf('const TIMEOUTS ='));
    eq([said.filter((t) => /To find a skill|skill-search\.(py|js)/.test(t)), /\['inject-work-plan\.js', \d+\]/.test(listed), /tell-skill-search/.test(listed)], [[], true, false],
      'an Antigravity conversation is never told to run skill-search.js, even with skillSearch on, and run-event.js runs no tell-skill-search.js');
    writeConfig({ remindMinCalls: 1, offerMinToolCalls: 1, offerMinTurns: 1 });
  }

  /* PostToolUse: the reminder that no row is `doing` goes after the tool's output, only when the event carries it. */
  {
    const call = { id: 'call-1', name: 'run_command', args: { CommandLine: 'echo a > b', WaitMsBeforeAsync: 500 } };
    const bare = hook(event('PostToolUse', { toolCall: call, stepIdx: 3 }));
    const r = hook(event('PostToolUse', { toolCall: { ...call, id: 'call-2' }, stepIdx: 4, result: 'Command exited with code 0.' }));
    const text = String(r.out.overwriteResult || '');
    eq([bare.out, r.status, strange('PostToolUse', r.out), text.startsWith('Command exited with code 0.\n\n'), /no row of the work plan is `doing`/.test(text)],
      [{}, 0, [], true, true],
      'PostToolUse leaves a call alone when the event has no result, and otherwise puts the reminder after the tool\'s own output');
  }

  /* Stop: a block becomes Antigravity's continue with the reason; the Stop that follows its own continue says nothing. */
  {
    fs.rmSync(plan, { force: true });
    const conv = 'c0ffee00-0000-4000-8000-0000000000c3';
    const at = (more) => event(more.hookEventName, { conversationId: conv, rootConversationId: conv, ...more });
    hook(at({ hookEventName: 'PreInvocation', invocationNum: 0, lastUserInput: 'look into the flaky test' }));
    hook(at({ hookEventName: 'PostToolUse', toolCall: { id: 'c1', name: 'run_command', args: { CommandLine: 'ls' } }, result: 'a b' }));
    const stop = hook(at({ hookEventName: 'Stop', executionNum: 0, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false }));
    const after = hook(at({ hookEventName: 'Stop', executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: true }));
    eq([stop.status, strange('Stop', stop.out), stop.out.decision, /keeping no work plan/.test(String(stop.out.reason || '')), after.out],
      [0, [], 'continue', true, {}],
      'the Stop hook\'s offer of a plan keeps the loop going as decision continue with the offer as its reason, and the Stop after it says nothing');
    const next = hook(at({ hookEventName: 'PreInvocation', invocationNum: 0, lastUserInput: 'look into the flaky test' }));
    fs.writeFileSync(path.join(data, `${conv}.json`), JSON.stringify({ nodes: [{ title: 'Look into the flaky test', state: 'doing' }] }));
    const later = hook(at({ hookEventName: 'PreInvocation', invocationNum: 0, lastUserInput: 'look into the flaky test' }));
    const turnNew = hook(at({ hookEventName: 'Stop', executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: true }));
    const third = hook(at({ hookEventName: 'PreInvocation', invocationNum: 0, lastUserInput: 'look into the flaky test' }));
    eq([next.status, later.out, /work plan \(1 doing\)/.test(steps(third.out).join('\n')), turnNew.status],
      [0, {}, true, 0], 'after a Stop that ends the turn, the next PreInvocation starts a new turn even with the same words, and one within the turn adds nothing');
  }

  /* Before the first row there is no injected block, so the offer of a plan carries the row command for when the MCP
     server is unavailable, starting Agent Tower's Node launcher in the home folder (plan_common.launcher()) where this
     machine has no record of its Node, and the maintain skill sends the model to that command rather than to a python3
     of its own. */
  {
    const conv = 'c0ffee00-0000-4000-8000-0000000000d4';
    const at = (more) => event(more.hookEventName, { conversationId: conv, rootConversationId: conv, ...more });
    hook(at({ hookEventName: 'PreInvocation', invocationNum: 0, lastUserInput: 'sort out the release notes' }));
    hook(at({ hookEventName: 'PostToolUse', toolCall: { id: 'd1', name: 'run_command', args: { CommandLine: 'ls' } }, result: 'a b' }));
    const stop = hook(at({ hookEventName: 'Stop', executionNum: 0, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false }));
    const reason = String(stop.out.reason || '');
    /* Each path is one word, quoted for the shell: elsewhere as shlex.quote() quotes it, bare when it holds only
       characters that need no quoting, as under a Linux or macOS temporary folder, and otherwise in single quotes; on
       Windows, where run_command may use Windows PowerShell, PowerShell 7 or cmd.exe, bare or in double quotes, which
       all three read alike (plan_agent.windows_line(), run in each of them below). */
    const word = process.platform === 'win32' ? (tail) => `(?:[^\\s'"$\`]*${tail}|"[^"$\`]*${tail}")` : (tail) => `(?:[^\\s']*${tail}|'[^']*${tail}')`;
    const launcher = process.platform === 'win32' ? '/\\.agent-tower/bin/run-node\\.cmd' : '/\\.agent-tower/bin/run-node';
    const fallback = new RegExp(`unavailable, use run_command with ${word(launcher)} ${word('/hooks/plan-row\\.js')} ${word(`${conv}\\.json`)} add <state> TITLE`);
    eq([/keeping no work plan/.test(reason), reason.includes(`plan=${path.join(data, `${conv}.json`)}`), fallback.test(reason.split(path.sep).join('/'))],
      [true, true, true], 'the offer of a plan names the row tools with the plan file, and for an unavailable server the row command with the Node launcher');
    const skill = fs.readFileSync(path.join(root, ROOT, 'skills', 'maintain', 'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
    eq([skill.includes('python3 ~/.gemini/config/plugins/agent-work-plan/hooks/plan-row.py'), /the first row.{0,200}note the plugin added once[^.]*to offer one/.test(skill)],
      [false, true], 'the maintain skill gives no python3 command of its own for the first row, and points to the command in the offer of a plan');
  }

  /* The line the row command is on Windows (plan_agent.windows_line()), the same on every system: a word that needs
     quoting in double quotes, the program's from its second character, and, for a word with $ or a backquote, the line
     for PowerShell alone. */
  {
    const cases = [
      [['py', '-3', 'C:\\h\\plan-row.py', 'C:\\d\\c.json'], 'py -3 C:\\h\\plan-row.py C:\\d\\c.json'],
      [['python', 'C:\\a b\\plan-row.py', 'C:\\a b\\c.json'], 'python "C:\\a b\\plan-row.py" "C:\\a b\\c.json"'],
      [['C:/a b/python.exe', 'C:\\a b\\plan-row.py', 'C:\\d\\c.json'], 'C":/a b/python.exe" "C:\\a b\\plan-row.py" C:\\d\\c.json'],
      [['python', "C:\\o'b & 100% (x86)\\plan-row.py", 'C:\\d\\c.json'], "python \"C:\\o'b & 100% (x86)\\plan-row.py\" C:\\d\\c.json"],
      [['python', 'C:\\a$b\\plan-row.py', 'C:\\d\\c.json'], "python 'C:\\a$b\\plan-row.py' C:\\d\\c.json"],
      [['C:/a b/python.exe', "C:\\o'b `x\\plan-row.py", 'C:\\d\\c.json'], "& 'C:/a b/python.exe' 'C:\\o''b `x\\plan-row.py' C:\\d\\c.json"],
      [['python', 'C:\\O\u2019B \u201cx\u201d\\plan-row.py', 'C:\\d\\c.json'], "python 'C:\\O\u2019\u2019B \u201cx\u201d\\plan-row.py' C:\\d\\c.json"],
      [['//srv/a b/python.exe', 'C:\\d\\plan-row.py', 'C:\\d\\c.json'], "& '//srv/a b/python.exe' C:\\d\\plan-row.py C:\\d\\c.json"],
    ];
    const r = cp.spawnSync(process.execPath, ['-e', 'const a = require(require("path").join(process.argv[1], "plan_agent.js")); '
      + 'process.stdout.write(JSON.stringify(JSON.parse(require("fs").readFileSync(0, "utf8")).map((w) => a.windows_line(w))))', path.join(root, ROOT, 'hooks')],
    { input: JSON.stringify(cases.map(([w]) => w)), encoding: 'utf8', env: baseEnv });
    let lines = null;
    try { lines = JSON.parse(r.stdout); } catch (_) { lines = { unparsed: r.stdout, err: (r.stderr || '').slice(-300) }; }
    eq(lines, cases.map(([, line]) => line),
      'on Windows the row command is one line Windows PowerShell, PowerShell 7 and cmd.exe read alike, and for a path with $ or a backquote the line for PowerShell');
  }

  /* plan_agent finds Antigravity's folder: the one the plugin is installed in (<folder>/config/plugins/<plugin>/hooks/),
     also when it is reached through a link, and else ~/.gemini. test/py-js/compare.js loads the module from this
     repository, which is not laid out so. */
  {
    const h = tmp('agy-plan-agent-home');
    const g = path.join(h, 'g dir');
    const installed = path.join(g, 'config', 'plugins', 'agent-work-plan');
    const loose = path.join(h, 'loose', 'agent-work-plan');
    for (const dir of [installed, loose]) {
      fs.mkdirSync(path.join(dir, 'hooks'), { recursive: true });
      for (const f of ['plan_agent.js', 'pycompat.js', 'pyextra.js']) fs.copyFileSync(path.join(root, ROOT, 'hooks', f), path.join(dir, 'hooks', f));
    }
    const link = path.join(h, 'link');
    fs.symlinkSync(installed, link, 'junction');
    const env = { ...baseEnv, HOME: h, USERPROFILE: h };
    const ask = (hooks) => {
      const js = cp.spawnSync(process.execPath, ['-e', 'const a = require(require("path").join(process.argv[1], "plan_agent.js")); '
        + 'process.stdout.write(JSON.stringify([a.gemini_home(), a.FALLBACK]))', hooks], { encoding: 'utf8', env });
      try { return JSON.parse(js.stdout); } catch (_) { return { unparsed: js.stdout, err: (js.stderr || '').slice(-300) }; }
    };
    const data = (dir) => path.join(dir, 'plugins', 'data', 'agent-work-plan-agent-tower');
    const real = fs.realpathSync.native(g);
    eq([ask(path.join(installed, 'hooks')), ask(path.join(link, 'hooks')), ask(path.join(loose, 'hooks'))],
      [[real, data(real)], [real, data(real)], [path.join(h, '.gemini'), data(path.join(h, '.gemini'))]],
      'plan_agent.js finds Antigravity\'s folder: the one the plugin is installed in, also through a link, else ~/.gemini');
  }

  /* On Windows the row command of plan_agent.js starts the Node the launcher recorded for the machine itself, not the
     launcher's .cmd, through which cmd.exe would read &, |, ^, < and %NAME% in the model's arguments: recorded_node()
     reads the record src/node-launcher.js writes, and electron_line() is the PowerShell line for VS Code's program. */
  {
    const L = require(path.join(root, 'src', 'node-launcher.js'));
    const h = tmp('agy-recorded-node');
    const program = path.join(h, 'Code.exe');
    fs.writeFileSync(program, '');
    const recorded = (env) => {
      const r = cp.spawnSync(process.execPath, ['-e', 'const a = require(process.argv[1]); process.stdout.write(JSON.stringify(a.recorded_node()))',
        path.join(root, ROOT, 'hooks', 'plan_agent.js')], { encoding: 'utf8', env: { ...baseEnv, HOME: h, USERPROFILE: h, COMPUTERNAME: 'Build-PC7', ...env } });
      try { return JSON.parse(r.stdout); } catch (_) { return { unparsed: r.stdout, err: (r.stderr || '').slice(-300) }; }
    };
    const none = recorded();
    L.write({ home: h, platform: 'win32', env: { COMPUTERNAME: 'Build-PC7' }, execPath: program, electron: true });
    const electron = recorded();
    const other = recorded({ COMPUTERNAME: 'other-pc' });
    L.write({ home: h, platform: 'win32', env: { COMPUTERNAME: 'Build-PC7' }, execPath: path.join(h, 'gone', 'node.exe'), electron: false });
    const gone = recorded();
    const A = require(path.join(root, ROOT, 'hooks', 'plan_agent.js'));
    eq([none, electron, other, gone, A.electron_line(['C:\\a b\\Code.exe', "C:\\o'b\u2019\\plan-row.js", 'C:\\d\\c.json'])],
      [null, { program, electron: true }, null, null, "$env:ELECTRON_RUN_AS_NODE='1'; & 'C:\\a b\\Code.exe' 'C:\\o''b\u2019\u2019\\plan-row.js' 'C:\\d\\c.json'"],
      'recorded_node() reads the program and its kind the launcher recorded for this machine, and nothing for another machine or a program that is gone; '
      + 'electron_line() sets ELECTRON_RUN_AS_NODE and runs VS Code\'s program, each word in single quotes');

    /* Every turn a supervisor or a conversation it leads is told, tell-supervisor.js says on Windows what to start the
       supervisor scripts with: the recorded Node, else the one running the hook, never run-node.cmd. */
    const sup = tmp('agy-launch-sup');
    const LEAD = 'antigravity:c0ffee00-0000-4000-8000-0000000000c3';
    fs.writeFileSync(path.join(sup, 'stewards.json'), JSON.stringify({ version: 5, stewards: { [LEAD]: { manages: [`antigravity:${CONV}`], at: 1, title: 'Release supervisor',
      names: { [`antigravity:${CONV}`]: 'Fix the parser' } } }, leads: { [`antigravity:${CONV}`]: { lead: LEAD, term: 1, at: 1, why: 'first' } } }));
    const launched = (env) => {
      const r = cp.spawnSync(process.execPath, ['-e', `const a = require(process.argv[1]); const t = require(process.argv[2]);
const said = (w) => t.respond({ hook_event_name: 'UserPromptSubmit', session_id: '${CONV}' }, { own: process.argv[3], windows: w });
process.stdout.write(JSON.stringify([a.script_launch({ windows: true }), a.script_launch({ windows: false }), said(true).split('\\n').pop(), said(false).split('\\n').pop(), process.execPath]))`,
      path.join(root, ROOT, 'hooks', 'plan_agent.js'), path.join(root, ROOT, 'hooks', 'tell-supervisor.js'), tmp('agy-launch-own')],
      { encoding: 'utf8', env: { ...baseEnv, HOME: h, USERPROFILE: h, COMPUTERNAME: 'Build-PC7', AGENT_TOWER_SUPERVISORS: sup, ...env } });
      try { return JSON.parse(r.stdout); } catch (_) { return { unparsed: r.stdout, err: (r.stderr || '').slice(-300) }; }
    };
    const T = require(path.join(root, ROOT, 'hooks', 'tell-supervisor.js'));
    const withoutRecord = launched({});
    if (!Array.isArray(withoutRecord)) throw new Error(`the launch check could not run: ${JSON.stringify(withoutRecord).slice(0, 600)}`);
    L.write({ home: h, platform: 'win32', env: { COMPUTERNAME: 'Build-PC7' }, execPath: program, electron: true });
    const withRecord = launched({});
    const line = (p) => T.LAUNCH.replace('%s', `& '${p}'`);
    eq([withoutRecord.slice(0, 3), withRecord.slice(0, 3), withRecord[1], /^It watches|lead supervisor/.test(withRecord[3]) || !withRecord[3].startsWith('On this machine')],
      [[`& '${withoutRecord[4]}'`, '', line(withoutRecord[4])], [`& '${program}'`, '', line(program)], '', true],
      'on Windows the supervisor note ends with the Node program to start the supervisor scripts with in PowerShell: the recorded one, else the one '
        + 'running the hook; elsewhere the launcher is run as the skill writes it, and the note says nothing of it');
  }

  /* The row command of the offer run as the model runs it, typed into the shell: on Windows into Windows PowerShell,
     PowerShell 7 and cmd.exe (with /s and without), each of which run_command may use there, and elsewhere into sh. It
     starts Agent Tower's Node launcher in the home folder, which src/node-launcher.js writes there with this machine's
     record of the Node running this check; on Windows the row command starts that recorded Node itself. The plugin is
     under a home folder with no space, one with a space, where on Windows the recorded Node is started by its path
     there, one with characters those shells read outside quotes, and one with a $, which on Windows only PowerShell
     takes. Each run adds a row, which must then be in the plan file. */
  {
    const L = require(path.join(root, 'src', 'node-launcher.js'));
    const { shlex_quote: shlexQuote } = require(path.join(root, ROOT, 'hooks', 'pycompat.js'));
    const win = process.platform === 'win32';
    const ps = (exe) => (line, env) => cp.spawnSync(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(line, 'utf16le').toString('base64')],
      { encoding: 'utf8', env, windowsHide: true, timeout: 60000 });
    const cmd = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
    const shells = [];
    if (win) {
      shells.push(['Windows PowerShell', ps(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')), true]);
      if (cp.spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0'], { windowsHide: true, timeout: 60000 }).status === 0) shells.push(['PowerShell 7', ps('pwsh'), true]);
      else note('no PowerShell 7 (pwsh) here: the row command was run in Windows PowerShell and cmd.exe only');
      shells.push(['cmd.exe /s /c', (line, env) => cp.spawnSync(cmd, ['/d', '/s', '/c', `"${line}"`], { encoding: 'utf8', env, windowsHide: true, windowsVerbatimArguments: true, timeout: 60000 }), false]);
      shells.push(['cmd.exe /c', (line, env) => cp.spawnSync(cmd, ['/d', '/c', line], { encoding: 'utf8', env, windowsHide: true, windowsVerbatimArguments: true, timeout: 60000 }), false]);
    } else {
      shells.push(['sh', (line, env) => cp.spawnSync('/bin/sh', ['-c', line], { encoding: 'utf8', env, timeout: 60000 }), true]);
    }
    const exe = process.execPath;
    const homes = [['agy-row-home', false, false], ['agy row home', true, false], ["agy o'b & 100% (x86) ^!", false, false], ['agy a$b', false, true]];
    const got = [];
    const forms = [];
    const links = [];
    try {
      for (const [name, byPath, onlyPs] of homes) {
        const h = tmp(name);
        const g = path.join(h, '.gemini');
        const pl = path.join(g, 'config', 'plugins', 'agent-work-plan');
        fs.cpSync(path.join(root, ROOT), pl, { recursive: true });
        const d = path.join(g, 'plugins', 'data', 'agent-work-plan-agent-tower');
        fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ remindMinCalls: 1, offerMinToolCalls: 1, offerMinTurns: 1 }));
        let node = exe;
        if (win && byPath) {
          /* The Node recorded for this machine is started by its path in the home folder, which then holds a space. */
          const link = path.join(h, 'node dir');
          fs.symlinkSync(path.dirname(exe), link, 'junction');
          links.push(link);
          node = path.join(link, path.basename(exe));
        }
        L.write({ home: h, execPath: node, electron: false });
        /* The first word of the row command: the launcher elsewhere, the recorded Node on Windows. */
        const program = win ? node : shlexQuote(L.launcherPath({ home: h }));
        const conv = 'c0ffee00-0000-4000-8000-0000000000f' + homes.findIndex(([n]) => n === name);
        const run = (ev, more) => cp.spawnSync(process.execPath, [path.join('hooks', 'run-event.js')], { cwd: pl, encoding: 'utf8', timeout: 60000,
          input: JSON.stringify({ ...event(ev, { conversationId: conv, rootConversationId: conv, transcriptPath: path.join(h, 'transcript.jsonl'), ...more }) }),
          env: { ...baseEnv, HOME: h, USERPROFILE: h } });
        run('PreInvocation', { invocationNum: 0, lastUserInput: 'sort out the release notes' });
        run('PostToolUse', { toolCall: { id: 'e1', name: 'run_command', args: { CommandLine: 'ls' } }, result: 'a b' });
        let reason = '';
        try { reason = String(JSON.parse(run('Stop', { executionNum: 0, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false }).stdout).reason || ''); } catch (_) { reason = ''; }
        const m = /use run_command with (.+) add <state> TITLE/.exec(reason);
        const command = m ? m[1] : '';
        const plan = path.join(d, `${conv}.json`);
        forms.push([name, win ? (onlyPs ? command.startsWith(`${program} '`) : !/'/.test(command.replace(/"[^"]*"/g, ''))) : command.startsWith(`${program} `)]);
        for (const [shell, start, takesDollar] of shells) {
          if (onlyPs && win && !takesDollar) continue;
          const title = `by-${shell.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '')}`;
          const r = start(`${command} add todo ${title}`, { ...baseEnv, HOME: h, USERPROFILE: h });
          let titles = [];
          try { titles = (JSON.parse(fs.readFileSync(plan, 'utf8')).nodes || []).map((n) => n.title); } catch (_) { titles = []; }
          got.push([name, shell, r.status, titles.includes(title) ? 'added' : `not added: ${(r.stderr || r.stdout || String(r.error || '')).trim().slice(-200)}`]);
        }
        /* The block injected once the plan has a row gives the same command. */
        const block = run('PreInvocation', { invocationNum: 0, lastUserInput: 'next turn' });
        let said = '';
        try { said = steps(JSON.parse(block.stdout)).join('\n'); } catch (_) { said = ''; }
        forms.push([`${name}: block`, !!command && said.includes(`use run_command with ${command} set|add`)]);
      }
    } finally {
      /* The junction alone, not the folder it points to. */
      for (const link of links) { try { fs.rmdirSync(link); } catch (_) { fs.unlinkSync(link); } }
    }
    eq(forms, homes.flatMap(([name]) => [[name, true], [`${name}: block`, true]]),
      `the offer and the injected block give the row command ${win ? 'in double quotes, and for a path with $ the line for PowerShell' : 'quoted as shlex.quote() quotes it'}`);
    eq(got, got.map(([name, shell]) => [name, shell, 0, 'added']),
      `the row command adds the row when typed into ${shells.map(([s]) => s).join(', ')}, under a home folder with no space, with a space, with ' & % ( ) ^ ! and with $`);
  }

  /* Events it does not answer, a subagent's events, and input it cannot read all give {}. */
  {
    const r = [hook(event('PostInvocation', { invocationNum: 0 })), hook(event('PreInvocation', { conversationId: OTHER, rootConversationId: CONV })),
      hook('not json'), hook(event('Stop', { conversationId: 'x/../y' }))];
    eq(r.map((x) => [x.status, x.out]), [[0, {}], [0, {}], [0, {}], [0, {}]],
      'PostInvocation, a subagent\'s event, input that is not JSON and an id not of a conversation\'s shape each get {} and exit 0');
  }

  /* plan-mcp.js: the four row tools change the plan file of the data folder it belongs to, and nothing elsewhere. */
  {
    const mine = path.join(data, `${OTHER}.json`);
    fs.writeFileSync(mine, JSON.stringify({ nodes: [{ title: 'A', state: 'todo' }] }));
    const outside = path.join(home, `${OTHER}.json`);
    fs.writeFileSync(outside, JSON.stringify({ nodes: [{ title: 'A', state: 'todo' }] }));
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'set_row', arguments: { plan: mine, row: '1', state: 'doing' } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'add_row', arguments: { plan: mine, state: 'todo', title: 'B', under: '1' } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'set_summary', arguments: { plan: mine, text: 'Fixing the parser.' } } },
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'set_status', arguments: { plan: mine, doing: 'the parser', progress: 'none', next: 'tests' } } },
      { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'set_row', arguments: { plan: outside, row: '1', state: 'done' } } },
      { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'set_title', arguments: { plan: mine, title: 'x' } } },
    ];
    const r = cp.spawnSync(process.execPath, [path.join(plugin, 'hooks', 'plan-mcp.js')], { cwd: plugin, input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n',
      encoding: 'utf8', env: { ...baseEnv, PLUGIN_ROOT: plugin }, timeout: 60000 });
    const replies = new Map();
    for (const line of String(r.stdout || '').split('\n').filter(Boolean)) { try { const v = JSON.parse(line); replies.set(v.id, v); } catch (_) { /* skipped */ } }
    const tools = ((replies.get(2) || {}).result || {}).tools || [];
    const errorOf = (id) => ((replies.get(id) || {}).result || {}).isError;
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(mine, 'utf8')); } catch (_) { saved = {}; }
    const top = (saved.nodes || [])[0] || {};
    eq([r.status, tools.map((t) => t.name), tools.every((t) => t._meta && t._meta['antigravity/alwaysLoad'] === true), [3, 4, 5, 6].map(errorOf), errorOf(7), errorOf(8)],
      [0, ['set_row', 'add_row', 'set_summary', 'set_status'], true, [false, false, false, false], true, true],
      'plan-mcp.js offers set_row, add_row, set_summary and set_status, asks Antigravity to list them with the other tools, carries out each on a plan in its data folder, '
        + 'and refuses a plan elsewhere and a tool it does not have');
    eq([top.state, ((top.children || [])[0] || {}).title, JSON.parse(fs.readFileSync(outside, 'utf8')).nodes[0].state],
      ['doing', 'B', 'todo'], 'the plan in the data folder has the changes, and the file outside it is as it was');
  }

  /* A SessionStart clears the turn records nothing wrote for SWEEP_DAYS, but those of the conversation it is for:
     run-event.js sweeps a folder laid out with files 31 days old and new ones. test/py-js/compare.js cannot give a file
     an old time. */
  {
    const old = (Date.now() - 31 * 86400 * 1000) / 1000;
    const folder = tmp('agy-sweep-js');
    const files = [`${CONV}.jsonl`, `${CONV}.turn.json`, `${OTHER}.jsonl`, `${OTHER}.turn.json`, 'c0ffee00-0000-4000-8000-0000000000c3.jsonl'];
    for (const f of files) fs.writeFileSync(path.join(folder, f), '{}\n');
    fs.mkdirSync(path.join(folder, 'a folder'));
    for (const f of [`${CONV}.jsonl`, `${CONV}.turn.json`, `${OTHER}.jsonl`, `${OTHER}.turn.json`, 'a folder']) fs.utimesSync(path.join(folder, f), old, old);
    const hooks = path.join(root, ROOT, 'hooks');
    const js = cp.spawnSync(process.execPath, ['-e', 'require(require("path").join(process.argv[1], "run-event.js")).sweep(process.argv[2], process.argv[3])',
      hooks, folder, CONV], { encoding: 'utf8', env: baseEnv });
    const want = [`${CONV}.jsonl`, `${CONV}.turn.json`, 'a folder', 'c0ffee00-0000-4000-8000-0000000000c3.jsonl'].sort();
    eq([js.status, fs.readdirSync(folder).sort()], [0, want],
      'run-event.js sweeps away the turn records of other conversations 31 days old, and keeps this conversation\'s, the new ones and a folder');
  }
};
