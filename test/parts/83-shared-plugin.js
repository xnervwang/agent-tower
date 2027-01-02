// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin's shared scripts (shared/plugin/hooks/) with each agent's plan_agent.js, laid out as each
 * extension ships them: a copy of each agent's plugin (which node build/copies.js makes from shared/plugin/), with every
 * shared hook beside them. Each name a shared hook takes from plan_path or plan_agent must exist for every agent. The
 * self-tests run with each agent's input shapes, the other hooks must answer in their agent's output shape, and each
 * agent that ships the skill has it rendered from the template with every block used.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const AGENTS = ['claude', 'codex', 'opencode', 'antigravity'];
/* Hooks not every agent's part ships: file name -> the agents whose part has it. */
const ONLY = { 'skill-search.js': ['claude', 'codex', 'opencode'], 'tell-skill-search.js': ['claude', 'codex', 'opencode'] };
/* A session id in each agent's format. */
const SIDS = { claude: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', codex: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  opencode: 'ses_df3c20000ffeFakeSession016', antigravity: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' };
/* Agents whose Stop hook keeps the turn going with a block and a reason; the others add context for later. */
const BLOCKS = ['codex', 'antigravity'];
/* Agents whose plugin writes its own short turn record, in OpenCode's line shapes, for a hook to read as the transcript. */
const RECORDS = ['opencode', 'antigravity'];

module.exports = async ({ ok, bad, eq, tmp, root }) => {
  const shared = path.join(root, 'shared', 'plugin');
  const hooksOf = {};
  for (const agent of AGENTS) {
    const dir = tmp(`plugin-${agent}`);
    fs.cpSync(path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan'), dir, { recursive: true });
    const hooks = path.join(dir, 'hooks');
    for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    hooksOf[agent] = hooks;
  }

  {
    const sync = require(path.join(root, 'shared', 'build', 'sync-shared.js'));
    for (const skill of ['maintain', 'retitle', 'messages', 'supervisor', 'skill-search', 'resources']) {
      const template = fs.readFileSync(path.join(shared, 'skills', skill, 'SKILL.md'), 'utf8');
      for (const agent of AGENTS.filter((a) => fs.existsSync(path.join(shared, a, `${skill}-skill.txt`)))) {
        let out = '', err = '';
        try { out = sync.render(template, fs.readFileSync(path.join(shared, agent, `${skill}-skill.txt`), 'utf8')); } catch (e) { err = e.message; }
        eq([err, new RegExp(`^---\\nname: ${skill}\\ndescription: .+\\n`).test(out), /\{\{[\w-]+\}\}/.test(out)], ['', true, false],
          `the ${agent} ${skill} skill is made from the template, every block used and every line filled`);
      }
    }
  }

  /* The supervisor skill. Claude Code's version works through the relay and peek scripts and Claude Code's own tools;
     Codex's and OpenCode's name the seven supervise tools instead and say what only a Claude Code or an Antigravity
     supervisor can do.
     Codex's and OpenCode's, which Agent Tower's chat pages ship, say that the supervisor has to be open in Agent Tower
     and name no other extension. Each keeps one
     description line, the same version and the same sections in the same order. */
  {
    const sync = require(path.join(root, 'shared', 'build', 'sync-shared.js'));
    const template = fs.readFileSync(path.join(shared, 'skills', 'supervisor', 'SKILL.md'), 'utf8');
    const made = {};
    for (const agent of AGENTS) {
      try { made[agent] = sync.render(template, fs.readFileSync(path.join(shared, agent, 'supervisor-skill.txt'), 'utf8')); } catch (e) { made[agent] = ''; }
    }
    const TOOLS = ['supervise_list', 'supervise_peek', 'supervise_relay', 'supervise_manage', 'supervise_take_lead', 'supervise_hand_over', 'supervise_model',
      'supervise_open', 'supervise_resume', 'supervise_close', 'supervise_archive', 'supervise_transfer', 'supervise_draft'];
    const CLAUDE_ONLY = ['steward-relay.js', 'steward-peek.js', 'SendMessage', 'CronCreate', 'run_in_background', '--resume', '--open',
      '--close', '--archive', '--transfer', '--draft', '--suggest-title'];
    const front = (s) => /^---\nname: supervisor\ndescription: ([^\n]+)\nversion: (\S+)\ntags: \[[^\]\n]*\]\n---\n/.exec(s) || [];
    const sections = (s) => s.split('\n').filter((l) => /^## /.test(l));
    /* The words that are not in `s`, which wraps its lines. */
    const missing = (s, words) => words.filter((w) => !s.replace(/\s+/g, ' ').includes(w));
    const relayed = ['--rename', '--said-at', '--suggest-title', '--close', '--confirmed', '--open', '--temp', '--resume', '--windows',
      '--take', '--drop', '--all', '--new', '--archive', '--take-lead', '--hand-over', '--transfer', '--draft'];
    eq([!!front(made.claude)[1], TOOLS.filter((t) => made.claude.includes(t)), missing(made.claude, ['steward-relay.js', 'steward-peek.js', 'SendMessage', 'CronCreate']), ['.py', 'python3'].filter((w) => made.claude.includes(w)),
      relayed.filter((o) => !new RegExp(`(^|[^\\w-])${o}(?![\\w-])`).test(made.claude)),
      missing(made.claude, ['Claude Code, Codex, OpenCode or Antigravity conversations', '`codex:` followed by its thread id', '(codex:', 'Codex)',
        '`antigravity:` followed by its conversation id', '(antigravity:', 'Antigravity)',
        '`--close`, `--resume` and `--archive` take the key and work as they do for a Claude Code conversation',
        'does not reach a Codex, OpenCode or Antigravity conversation', 'A Codex conversation you lead cannot hand you a message this way',
        'turns a conversation\'s title or session id in your reply into a link']),
      made.claude.includes('source=opencode-plus&session')],
    [true, [], [], [], [], [], false],
    'Claude Code\'s supervisor skill works through steward-relay.js and steward-peek.js, names no Python script, names none of the supervise tools, still covers every '
      + 'relay option a supervisor runs, and treats Codex and Antigravity conversations as it treats OpenCode ones: the codex: and antigravity: keys, '
      + 'the list lines, --close, --resume and --archive by key, no SendMessage, and the chat page\'s own link to a title or session '
      + 'id; of those it leads, Antigravity and OpenCode ones hand off and Codex ones do not');
    /* Claude Code's skill has the supervisor move conversations itself with steward-relay.js --transfer, as the script
       and Agent Tower do, and nowhere tells it not to or says that only the user can. */
    const flat = made.claude.replace(/\s+/g, ' ');
    const FORBIDS = ['Do not run `steward-relay.js --transfer`', 'does not move conversations from one supervisor to another',
      'you cannot move one yourself', 'Untick those conversations in my Supervisor panel'];
    /* Nor does any agent's skill say that a move goes only to a Claude Code conversation: Agent Tower moves them to a
       conversation of any agent a supervisor can be (src/supervisors/relay.js). */
    const MOVES_ONLY_TO_CLAUDE = ['refuses a move to a Codex, OpenCode or Antigravity conversation', 'moves conversations only to a Claude Code conversation',
      'make the move in the Supervisor panels', 'is already a Claude Code supervisor', 'to a Claude Code conversation, handle the move yourself'];
    const TARGET = { claude: 'steward-relay.js --transfer <session id or key> <session id or key>', codex: "with `to` set to the target's session id or key",
      antigravity: 'steward-relay.js --transfer <session id or key> <session id or key>' };
    TARGET.opencode = TARGET.codex;
    eq(AGENTS.map((a) => [a, MOVES_ONLY_TO_CLAUDE.filter((w) => (made[a] || '').replace(/\s+/g, ' ').includes(w)), (made[a] || '').replace(/\s+/g, ' ').includes(TARGET[a])]),
      AGENTS.map((a) => [a, [], true]), 'no supervisor skill says conversations move only to a Claude Code conversation, and each names the target by its session id or key');
    eq([FORBIDS.filter((w) => flat.includes(w)),
      missing(made.claude, ['handle the move yourself', 'steward-relay.js --transfer <session id or key> <session id or key>',
        'steward-relay.js --transfer <session id or key> --said-at "<time>"', 'steward-relay.js --transfer <target session id or key> --auto <session id or key>',
        'Moved: ...', 'Not moved: ...: <reason>', 'If the target was not a supervisor, it becomes one and leaves every list it was on'])],
    [[], []], 'Claude Code\'s supervisor skill tells it to move conversations itself with --transfer, with --said-at and with --auto, '
      + 'and nowhere tells it not to run --transfer or that only the user can move them');
    {
      /* The script's own account of itself: the comment at its head, without the " * " each of its lines starts with. */
      const head = (/^\/\*\n([\s\S]*?)\n \*\//m.exec(fs.readFileSync(path.join(shared, 'claude', 'steward-relay.js'), 'utf8')) || [])[1] || '';
      const doc = head.split('\n').map((l) => l.replace(/^ \*(?: |$)/, '')).join('\n');
      const para = (doc.split('\n\n').find((p) => p.startsWith('--transfer <target session id or key> <session id or key>')) || '').replace(/\s+/g, ' ');
      eq([!!para, /refuses both|does not move conversations from one supervisor/.test(doc), missing(para, ['asks Agent Tower to move up to 100 conversations',
        'The script exits 0 only if all were moved'])], [true, false, []],
      'steward-relay.js says --transfer asks Agent Tower to move the conversations, not that Agent Tower refuses it');
    }
    /* The Claude Code plugin the chat pages install is made from these files (shared/copies.json, build/copies.js):
       every made file, this skill and steward-relay.js among them, is what the build would write. */
    eq(require(path.join(root, 'build', 'copies.js')).check(root).filter((p) => p.startsWith('chat/claude-plugin/')), [],
      'every file of the Claude Code plugin that shared/copies.json lists is what node build/copies.js makes from the shared files');
    /* What each says has to be open for a request to be carried out, and the extensions it must not name. */
    const OPEN = { codex: 'this conversation open in Agent Tower in a VS Code window', opencode: 'this conversation open in Agent Tower in a VS Code window' };
    const UNNAMED = ['Claude Code Plus', 'Codex Plus', 'claude-code-plus'];
    for (const agent of ['codex', 'opencode']) {
      const s = made[agent];
      const [, description, version] = front(s);
      eq([!!description && description.length <= 1024, version === front(made.claude)[2], sections(s).join('|') === sections(made.claude).join('|'),
        missing(s, TOOLS), CLAUDE_ONLY.filter((w) => s.includes(w)), /`thread`/.test(s),
        missing(s, ['open a new conversation', 'archive conversations', 'moves conversations to another supervisor', 'suggested answer',
          'The new conversation is a', 'unless you set `agent`', '`effort` needs `model`', 'with the models and efforts the agent can start with',
          'Use `supervise_resume` with the message only when a plain send says the conversation is not open',
          'You decide whether to reopen a conversation you lead with `supervise_resume` without asking the user', OPEN[agent],
          'no window took it', 'it is unclear whether it was done',
          'and an OpenCode one can also hand you a message', 'that are not OpenCode ones cannot hand you a message this way']),
        UNNAMED.filter((w) => s.includes(w)), ['Only a Claude Code or an Antigravity supervisor can', 'only a Claude Code or an Antigravity supervisor can'].filter((w) => s.includes(w))],
      [true, true, true, [], [], agent === 'codex', [], [], []],
      `the ${agent} supervisor skill has one description line, Claude Code's version and sections, names the thirteen supervise tools`
        + `${agent === 'codex' ? ' with the thread argument' : ' with no id argument'} and none of Claude Code's scripts or tools, `
        + 'says how it opens a conversation of any agent with a model and an effort, resumes, closes, archives, moves and drafts with them, '
        + 'that the supervisor has to be open in Agent Tower and that only '
        + 'an OpenCode conversation hands off to it, naming no other extension, and no longer that only a Claude Code or an Antigravity supervisor does those');
    }
    /* Antigravity's works through the same scripts as Claude Code's, run with run_command from the plugin's folder, and
       covers the relay options a Claude Code supervisor has; it says a temporary Antigravity conversation needs agy 1.5.19
       or later where it starts, and that --temp otherwise comes back Not done with the reason, which is no longer the
       script's own refusal. It names none of the supervise tools and none of Claude Code's own tools, and does not
       say that only a Claude Code supervisor can open, close or archive conversations. Every command names a script by
       its full path and starts its .js with Agent Tower's Node launcher; on Windows, where run_command's PowerShell would
       pass the launcher's words through cmd.exe, the command starts the Node the row command names, set to run as Node. */
    {
      const s = made.antigravity || '';
      const [, description, version] = front(s);
      const lines = s.split('\n').map((l) => l.trim());
      const commands = lines.filter((l) => /^\S*run-node \S*steward/.test(l));
      const piped = lines.filter((l) => l.startsWith("'@ |"));
      const flatS = s.replace(/\s+/g, ' ');
      const tempSentences = flatS.split(/(?<=\.) /).filter((x) => x.includes('--temp'));
      eq([!!description && description.length <= 1024, version === front(made.claude)[2], sections(s).join('|') === sections(made.claude).join('|'),
        TOOLS.filter((t) => s.includes(t)), ['SendMessage', 'CronCreate', 'run_in_background', 'Only a Claude Code supervisor',
          'only a Claude Code supervisor'].filter((w) => s.includes(w)),
        relayed.filter((o) => !new RegExp(`(^|[^\\w-])${o}(?![\\w-])`).test(s)),
        [tempSentences.some((x) => x.includes('`agy` 1.5.19 or later') && x.includes('`Not done:` with the reason')), tempSentences.some((x) => /\brefuses\b/.test(x))],
        missing(s, ['steward-relay.js', 'steward-peek.js', '~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --list', 'run_command',
          OPEN.codex, 'Not done: nothing took the request', 'it is unclear whether it was done', 'steward-peek.js --said antigravity:$ANTIGRAVITY_CONVERSATION_ID',
          'starts a new Antigravity conversation', 'If you lead a Claude Code, an OpenCode or an Antigravity conversation, it can hand you a message',
          'The Codex conversations you lead cannot hand you a message this way',
          '~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --suggest-title <session id or key>']),
        commands.length >= 10 && commands.every((l) => l.startsWith('~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/')),
        ['.py', 'python3 '].filter((w) => s.includes(w)),
        [piped.length, piped.every((l) => /^'@ \| & '<the Node program>' "\$HOME\\\.gemini\\config\\plugins\\agent-work-plan\\hooks\\steward-relay\.js" /.test(l)),
          lines.filter((l) => l === "$env:ELECTRON_RUN_AS_NODE = '1'").length],
        UNNAMED.filter((w) => s.includes(w))],
      [true, true, true, [], [], [], [true, false], [], true, [], [1, true, 1], []],
      'the antigravity supervisor skill has one description line, Claude Code\'s version and sections, works through steward.js, steward-peek.js and '
        + 'steward-relay.js, its whole list from steward-relay.js --list, by their full path in the plugin\'s folder, started by Agent Tower\'s Node launcher, or in PowerShell by the Node the row '
        + 'command names, run as Node, and names no Python, names no supervise tool and no tool of Claude Code\'s, covers opening, closing, '
        + 'resuming, archiving, moving, drafting and suggesting a title as a Claude Code supervisor does, says --temp needs agy 1.5.19 or later and '
        + 'otherwise comes back Not done with the reason, and takes '
        + 'a handoff from a Claude Code, an OpenCode or an Antigravity conversation it leads');
    }
    /* Antigravity's messages skill sends in the same two forms: message.js by the launcher, or in PowerShell by the Node
       the row command names, run as Node. */
    {
      const s = sync.render(fs.readFileSync(path.join(shared, 'skills', 'messages', 'SKILL.md'), 'utf8'),
        fs.readFileSync(path.join(shared, 'antigravity', 'messages-skill.txt'), 'utf8'));
      const lines = s.split('\n').map((l) => l.trim());
      eq([lines.includes("~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/message.js send --to <key> <<'EOF'"),
        lines.filter((l) => l.startsWith("'@ |")), lines.filter((l) => l === "$env:ELECTRON_RUN_AS_NODE = '1'").length,
        ['.py', 'python3 '].filter((w) => s.includes(w))],
      [true, ["'@ | & '<the Node program>' \"$HOME\\.gemini\\config\\plugins\\agent-work-plan\\hooks\\message.js\" send --to <key>"], 1, []],
      'the antigravity messages skill sends with message.js started by Agent Tower\'s Node launcher, or in PowerShell by the Node the row command '
        + 'names, run as Node, and names no Python');
    }
    /* Codex's and OpenCode's know Antigravity conversations as Claude Code's does: the key, the list line and the refused
       rename. In every skill a sentence names what it refers to: the conversation a prompt waits in, which may have no
       window; the script or tool that refuses a rename, not the peek just before it; a close-and-reopen only for a
       conversation that has a tab, since --open and --resume open none by default; the command that prints the new
       session id; and who leads a dropped conversation. */
    {
      const ANTIGRAVITY = ['Claude Code, Codex, OpenCode or Antigravity conversations', 'four agents: Claude Code, Codex, OpenCode and Antigravity',
        '`codex`, `antigravity`, or `opencode`', '(antigravity:0f3c9b62-7d41-4e8a-9c55-2b6e1d8a4f17, Antigravity): idle, or not open in any window',
        'Agent Tower refuses to rename an Antigravity conversation, and `supervise_relay` answers `Not done: Antigravity cannot rename conversations from here`'];
      const LEAD = 'another supervisor that manages it becomes its lead: one that is open, if any, otherwise one that was open in the past 10 minutes';
      const TAB = 'and the conversation has a tab (you added `--tab` or `--show`), close the tab with';
      const want = {
        claude: [['`steward-relay.js` refuses a rename', 'It does not count toward the 30 minutes after your own last rename or title suggestion',
          'When `--open` succeeds, it prints the new conversation\'s ID as `Session id: <session id>`', TAB, 'If it has no tab, or it still does not load',
          'You decide whether to reopen a conversation you lead with `--resume` without asking the user', 'the prompt is waiting in that conversation', LEAD],
        ['The script refuses a rename', 'The rename does not count toward the 30-minute interval', 'On success, use the ID printed',
          'Open a conversation only if the user named it', 'waiting in that window', 'if there is none, it has no lead']],
        codex: [[...ANTIGRAVITY, '`supervise_relay` refuses a rename', 'and `supervise_relay` gives the reason', 'the prompt is waiting in that conversation', LEAD],
          ['three agents', 'The tool refuses a rename', 'does not accept your message, and the tool gives the reason', 'waiting in that window',
            'if there is none, it has no lead']],
        antigravity: [['`steward-relay.js` refuses a rename', TAB, 'If it has no tab, or it still does not load',
          'You decide whether to reopen a conversation you lead with `--resume` without asking the user', 'the prompt is waiting in that conversation',
          '(antigravity:0f3c9b62-7d41-4e8a-9c55-2b6e1d8a4f17, Antigravity)', 'open a conversation in the project folder they named with `--open <folder>`, adding `--agent <agent>` if they named an agent',
          'Close your rows for the moved conversations as dropped', LEAD],
        ['The script refuses a rename', 'Open a conversation only if the user named it', 'waiting in that window', 'For either target',
          'You may give a conversation you have just opened', 'if there is none, it has no lead']],
      };
      want.opencode = want.codex;
      const flatOf = (s) => (s || '').replace(/\s+/g, ' ');
      eq(AGENTS.map((a) => [a, missing(made[a] || '', want[a][0]), want[a][1].filter((w) => flatOf(made[a]).includes(w))]),
        AGENTS.map((a) => [a, [], []]),
        'Codex\'s and OpenCode\'s supervisor skills name Antigravity conversations, their key and list line and the refused rename, and every '
          + 'supervisor skill names what each changed sentence refers to');
    }
  }

  const run = (args, input, env) => cp.spawnSync(process.execPath, args, { input, encoding: 'utf8', env: { ...process.env, ...env } });
  /* Runs `code` with node -e, after a start that gives it m(name), that module of the copy in `hooks`; argv, what follows
     the script; and out(v), which prints v as JSON. */
  const probe = (hooks, code, args = [], env = {}) => run(['-e', `const path = require('path');
const HOOKS = ${JSON.stringify(hooks)};
const m = (name) => require(path.join(HOOKS, name + '.js'));
const argv = process.argv.slice(1);
const out = (v) => process.stdout.write(JSON.stringify(v));
${code}`, ...args], '', env);

  /* The names each shared hook takes from plan_path or plan_agent: what it unpacks from either module, or from a name
     it gave one, and what it lists for imported() or importFrom() to check. */
  {
    const r = probe(hooksOf.claude, `
const fs = require('fs');
const hooksOf = JSON.parse(argv[0]);
const res = {};
for (const [a, h] of Object.entries(hooksOf)) {
  res[a] = { common: Object.keys(require(path.join(h, 'plan_common.js'))), agent: Object.keys(require(path.join(h, 'plan_agent.js'))) };
}
out(res);`, [JSON.stringify(hooksOf)]);
    let names = {};
    try { names = JSON.parse(r.stdout); } catch (_) { names = {}; }
    const takes = (src) => {
      const got = [];
      const bound = {};
      for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*require\('\.\/(plan_path|plan_agent)'\)/g)) bound[m[1]] = m[2];
      const unpacked = (list, from) => {
        for (const part of list.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').split(',')) {
          const name = part.trim().split(/\s*[:=]\s*/)[0];
          if (/^[A-Za-z_$][\w$]*$/.test(name)) got.push([from, name]);
        }
      };
      for (const m of src.matchAll(/(?:const|let|var)\s*\{([^{}]*)\}\s*=\s*(?:require\('\.\/(plan_path|plan_agent)'\)|(\w+))\s*(?=[;,\n])/g)) {
        const from = m[2] || bound[m[3]];
        if (from) unpacked(m[1], from);
      }
      for (const m of src.matchAll(/(?:imported|importFrom)\(\s*(?:require\('\.\/(?:plan_path|plan_agent)'\)|\w+)\s*,\s*'(plan_path|plan_agent)'\s*,\s*\[([^\]]*)\]/g)) {
        for (const q of m[2].matchAll(/'([^']+)'/g)) got.push([m[1], q[1]]);
      }
      return got;
    };
    const missing = {};
    for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js')).sort()) {
      const seen = new Set();
      for (const [from, name] of takes(fs.readFileSync(path.join(shared, 'hooks', f), 'utf8'))) {
        if (seen.has(`${from}:${name}`)) continue;
        seen.add(`${from}:${name}`);
        const lacking = AGENTS.filter((ag) => (!ONLY[f] || ONLY[f].includes(ag)) && !(names[ag] && (from === 'plan_agent'
          ? names[ag].agent.includes(name)
          : !name.startsWith('_') && (names[ag].common.includes(name) || names[ag].agent.includes(name)))));
        if (lacking.length) (missing[f] = missing[f] || []).push(`${name} (${lacking.join(', ')})`);
      }
    }
    eq([r.status, r.status === 0 ? missing : r.stderr.slice(-300)], [0, {}],
      'every name a shared hook takes from plan_path is in plan_common.js or in every agent\'s plan_agent.js, and every one it takes from plan_agent is in every agent\'s plan_agent.js');
  }

  const imageTests = {};
  for (const agent of AGENTS) {
    for (const hook of ['changes.js', 'resume-work-plan.js', 'tell-time-zone.js', 'tell-reply-images.js', 'tell-message-from.js', 'tell-skill-search.js',
      'hook_runner.js']
      .filter((h) => !ONLY[h] || ONLY[h].includes(agent))) {
      const r = run([path.join(hooksOf[agent], hook), '--selftest'], '', { TZ: 'UTC' });
      if (hook === 'tell-reply-images.js') imageTests[agent] = r.stdout.split('\n');
      if (r.status === 0 && /all checks pass/.test(r.stdout)) ok(`${hook} passes its self-test with ${agent}'s input shapes`);
      else bad(`${hook} --selftest with ${agent}: ${(r.stdout + r.stderr).split('\n').filter((l) => /FAIL|Error/.test(l)).slice(0, 3).join(' | ') || r.status}`);
    }
  }
  /* build/plan-injection-stats.js ports changes.js: it counts Claude Code's PowerShell calls and PowerShell's cmdlets as
     changes.js does, and a plan-row.py command run from PowerShell, as transcripts hold them, as a row written. */
  {
    const stats = require(path.join(root, 'build', 'plan-injection-stats.js'));
    const plan = "& 'C:\\Python\\python.exe' 'C:\\u\\plan-row.py' 'C:\\Users\\u\\.claude\\plugins\\data\\agent-work-plan-agent-tower\\c1a0d000-2222-4333-8444-5555666677aa.json' set 3 done";
    eq([stats.changes('PowerShell', { command: 'Remove-Item -Recurse build' }), stats.changes('PowerShell', { command: 'Get-Content a.txt' }),
      stats.changes('exec_command', JSON.stringify({ cmd: "Set-Content notes.txt 'x'" })), stats.changes('Bash', { command: "Select-String -Pattern 'Remove-Item' x.ps1" }),
      stats.planCall('PowerShell', { command: plan })],
    [true, false, true, false, 'row'], 'the injection statistics read PowerShell calls and cmdlets as changes.js does');
    eq([stats.changes('shell_command', JSON.stringify({ command: 'git commit -m x', workdir: '/w' })), stats.changes('shell_command', JSON.stringify({ command: 'git status --short' }))],
      [true, false], 'and Codex\'s shell_command calls, as changes.js reads them for Codex');
  }
  for (const agent of AGENTS) {
    const lines = imageTests[agent] || [];
    eq(['PASS with the setting on, in the panel, the first message is told', "PASS   naming the conversation's own folder"]
      .map((l) => lines.includes(l)), [true, true],
    `with ${agent}'s plan_agent.js the image note is said in the panel and names the conversation's own folder`);
  }

  /* A Claude Code conversation a chat page starts is in the panel when the page names it in AGENT_WORK_PLAN_PANEL_SESSION:
     that conversation only, not a `claude -p` it runs, which inherits the variable. */
  {
    const r = probe(hooksOf.claude, `
const A = m('plan_agent');
delete process.env.CLAUDE_CODE_ENTRYPOINT;
const res = [A.in_panel({ session_id: 's-1' })];
process.env.AGENT_WORK_PLAN_PANEL_SESSION = 's-1';
res.push(A.in_panel({ session_id: 's-1' }), A.in_panel({ session_id: 's-2' }), A.in_panel({}));
delete process.env.AGENT_WORK_PLAN_PANEL_SESSION;
process.env.CLAUDE_CODE_ENTRYPOINT = 'claude-vscode';
res.push(A.in_panel({ session_id: 's-2' }));
out(res);`);
    eq(r.status === 0 ? JSON.parse(r.stdout) : r.stderr.slice(-300), [false, true, false, false, true],
      "Claude Code's in_panel() takes the conversation a chat page names, and only that one, as well as the VS Code panel's");
  }

  /* OpenCode's folder: <AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat>/scratch/<session id>, and none for an id of another
     shape, such as one with ../ in it. */
  {
    const code = `
const A = m('plan_agent');
out(JSON.parse(argv[0]).map((s) => A.scratch_dir(s !== null ? { session_id: s } : {})));`;
    const SES = SIDS.opencode;
    const ids = [SES, `${SES}/../x`, 'ses_../../x', SIDS.claude, '', null];
    const where = (env) => {
      const r = probe(hooksOf.opencode, code, [JSON.stringify(ids)], env);
      try { return JSON.parse(r.stdout); } catch (_) { return r.stderr || r.stdout; }
    };
    const home = tmp('agent-tower-chat-home');
    eq(where({ AGENT_TOWER_CHAT_HOME: home }), [path.join(home, 'scratch', SES), null, null, null, null, null],
      "opencode's scratch_dir is AGENT_TOWER_CHAT_HOME/scratch/<session id>, and none for an id not of OpenCode's shape");
    const user = tmp('opencode-user');
    eq(where({ AGENT_TOWER_CHAT_HOME: '', HOME: user, USERPROFILE: user })[0], path.join(user, '.agent-tower-chat', 'scratch', SES),
      'and ~/.agent-tower-chat/scratch/<session id> without AGENT_TOWER_CHAT_HOME');
  }

  /* Antigravity's plans are in <Antigravity's folder>/plugins/data/agent-work-plan-agent-tower: the folder the copy is
     installed in (<folder>/config/plugins/<plugin>/hooks/), else ~/.gemini. Its own folder for a conversation is
     AGENT_TOWER_CHAT_HOME/scratch/<conversation id>, and none for an id not of a conversation's shape. */
  {
    const code = `
const A = m('plan_agent');
out([A.FALLBACK, A.DATA_ENV, A.SOURCE_ID, A.SELF_ENV, A.TURN_FIELD, A.STOP_REENTERS, A.BRIEF_AFTER_MOVES,
  A.stop_output({}, 'R'), JSON.parse(argv[0]).map((s) => A.scratch_dir({ session_id: s }))]);`;
    const user = tmp('antigravity-user');
    const installed = path.join(tmp('antigravity-installed'), '.gemini');
    const hooks = path.join(installed, 'config', 'plugins', 'agent-work-plan', 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    fs.cpSync(hooksOf.antigravity, hooks, { recursive: true });
    const chat = tmp('antigravity-chat-home');
    const ids = [SIDS.antigravity, `${SIDS.antigravity}/../x`, 'ses_df3c20000ffeFakeSession016'];
    const where = (dir) => {
      const r = probe(dir, code, [JSON.stringify(ids)], { HOME: user, USERPROFILE: user, AGENT_TOWER_CHAT_HOME: chat });
      try { return JSON.parse(r.stdout); } catch (_) { return r.stderr || r.stdout; }
    };
    const loose = where(hooksOf.antigravity);
    eq(loose, [path.join(user, '.gemini', 'plugins', 'data', 'agent-work-plan-agent-tower'), [], 'antigravity', 'ANTIGRAVITY_CONVERSATION_ID', 'turn_id',
      true, true, { decision: 'block', reason: 'R' }, [path.join(chat, 'scratch', SIDS.antigravity), null, null]],
    "antigravity's plan_agent.js keeps the plans in ~/.gemini/plugins/data/agent-work-plan-agent-tower, names its sender by ANTIGRAVITY_CONVERSATION_ID, "
      + 'stops with a block, and gives a conversation its own folder under AGENT_TOWER_CHAT_HOME/scratch only for an id of a conversation\'s shape');
    eq(where(hooks)[0], path.join(installed, 'plugins', 'data', 'agent-work-plan-agent-tower'),
      'and a copy installed in <folder>/config/plugins/<plugin>/hooks/ keeps them in that folder\'s plugins/data/');
  }

  for (const agent of AGENTS) {
    const SID = SIDS[agent];
    const fields = agent === 'claude'
      ? { turn: 'prompt_id', remind: { hook_event_name: 'PostToolBatch', tool_calls: [{ tool_name: 'Bash', tool_input: { command: 'echo a > b' } }] } }
      : { turn: 'turn_id', remind: { hook_event_name: 'PostToolUse', tool_name: { opencode: 'bash', antigravity: 'run_command' }[agent] || 'Bash', tool_input: { command: 'echo a > b' } } };
    const data = tmp(`data-${agent}`);
    const plan = path.join(data, SID + '.json');
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'A', state: 'todo' }] }));
    fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ remindMinCalls: 1 }));
    /* The user's message, then the reply the Stop hook reads it from. */
    const transcript = path.join(data, 't.jsonl');
    fs.writeFileSync(transcript, ({
      claude: [{ type: 'user', timestamp: '2026-01-01T00:00:00Z', message: { role: 'user', content: 'merge it' } }],
      codex: [{ timestamp: '2026-01-01T00:00:00Z', type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage' } } }],
      opencode: [{ type: 'user_message', timestamp: '2026-01-01T00:00:00Z', text: 'merge it' }],
    })[RECORDS.includes(agent) ? 'opencode' : agent]
      .map((l) => JSON.stringify(l)).join('\n') + '\n');
    const say = (hook, payload) => {
      const r = run([path.join(hooksOf[agent], hook), data], JSON.stringify({ session_id: SID, [fields.turn]: 't1', ...payload }));
      try { return r.status === 0 && r.stdout.trim() ? JSON.parse(r.stdout) : { status: r.status, err: r.stderr.slice(-200) }; } catch (e) { return { out: r.stdout }; }
    };
    const injected = say('inject-work-plan.js', { hook_event_name: 'UserPromptSubmit' });
    const reminded = say('remind-work-plan.js', fields.remind);
    const stopped = say('nudge-work-plan.js', { hook_event_name: 'Stop', transcript_path: transcript, last_assistant_message: 'Should I merge it?' });
    const said = (o) => (o.hookSpecificOutput ? o.hookSpecificOutput.additionalContext : o.reason) || '';
    eq([/work plan \(1 todo\)/.test(said(injected)), /no row of the work plan is `doing`/.test(said(reminded)),
      BLOCKS.includes(agent) ? stopped.decision : stopped.hookSpecificOutput && stopped.hookSpecificOutput.hookEventName,
      /asking the user something/.test(said(stopped))],
    [true, true, BLOCKS.includes(agent) ? 'block' : 'Stop', true],
    `with ${agent}'s inputs the plan is injected, the reminder speaks, and the Stop hook answers in ${agent}'s shape`);
    const NOTE = 'write it in the language you have been using with them, even though this note is in English.';
    const asks = (nodes) => {
      fs.writeFileSync(plan, JSON.stringify({ nodes }));
      return /asking the user something/.test(said(say('nudge-work-plan.js', { hook_event_name: 'Stop', transcript_path: transcript, last_assistant_message: 'Should I merge it?' })));
    };
    eq([said(stopped).endsWith(NOTE), asks([{ title: 'A', state: 'todo' }, { title: 'Pick', state: 'waiting', waitingOn: 'user', question: 'Main or hotfix?' }]),
      asks([{ title: 'A', state: 'todo', children: [{ title: 'Pick', state: 'discussing', waitingOn: 'user' }] }]),
      asks([{ title: 'A', state: 'todo' }, { title: 'Pick', state: 'done', waitingOn: 'user', question: 'Main or hotfix?' }]),
      asks([{ title: 'A', state: 'waiting', waitingOn: 'build' }])],
    [true, false, false, true, true],
    `${agent}: the Stop hook's note ends by asking for the user's language; a reply ending in a question gets no reminder while any row, at any depth, waits on the user, and gets one once that row is closed or waits on someone else`);

    /* No plan yet: the hook's one offer of a plan also ends by asking for the user's language. */
    const bare = tmp(`bare-${agent}`);
    fs.writeFileSync(path.join(bare, 'config.json'), JSON.stringify({ offerMinToolCalls: 1, offerMinTurns: 1 }));
    const worked = path.join(bare, 't.jsonl');
    fs.writeFileSync(worked, ({
      claude: [{ type: 'user', timestamp: '2026-01-01T00:00:00Z', message: { role: 'user', content: 'merge it' } },
        { type: 'assistant', timestamp: '2026-01-01T00:00:01Z', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input: { command: 'ls' } }] } }],
      codex: [{ timestamp: '2026-01-01T00:00:00Z', type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage' } } },
        { timestamp: '2026-01-01T00:00:01Z', type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{"command":["ls"]}' } }],
      opencode: [{ type: 'user_message', timestamp: '2026-01-01T00:00:00Z', text: 'merge it' },
        { type: 'tool_call', timestamp: '2026-01-01T00:00:01Z', name: 'bash', input: { command: 'ls' } }],
    })[RECORDS.includes(agent) ? 'opencode' : agent].map((l) => JSON.stringify(l)).join('\n') + '\n');
    const r = run([path.join(hooksOf[agent], 'nudge-work-plan.js'), bare],
      JSON.stringify({ session_id: SID, [fields.turn]: 't1', hook_event_name: 'Stop', transcript_path: worked, last_assistant_message: 'Done.' }));
    let offer = '';
    try { offer = said(JSON.parse(r.stdout)); } catch (_) { offer = r.stdout || r.stderr; }
    eq([/keeping no work plan/.test(offer), offer.endsWith(NOTE)], [true, true], `${agent}: the one offer of a plan ends by asking for the user's language too`);
    const ships = fs.existsSync(path.join(shared, agent, 'maintain-skill.txt'));
    /* Antigravity lists a plugin's skills by their own names. */
    eq([offer.includes(agent === 'antigravity' ? 'the skill maintain says' : 'agent-work-plan:maintain'), /\.\.|  /.test(offer)], [ships, false],
      `${agent}: the offer names the maintain skill only where the agent's part ships it, and reads as whole sentences either way`);

    /* The walk for the offer stops early and gives the same result as a walk through the whole tail: at the turn's
       start when the turn has too few tool calls, otherwise as soon as enough user turns are counted. */
    {
      const [userLine, toolLine] = ({
        claude: [{ type: 'user', timestamp: '2026-01-01T00:00:00Z', message: { role: 'user', content: 'go on' } },
          { type: 'assistant', timestamp: '2026-01-01T00:00:01Z', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input: { command: 'ls' } }] } }],
        codex: [{ timestamp: '2026-01-01T00:00:00Z', type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage' } } },
          { timestamp: '2026-01-01T00:00:01Z', type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{"command":["ls"]}' } }],
        opencode: [{ type: 'user_message', timestamp: '2026-01-01T00:00:00Z', text: 'go on' },
          { type: 'tool_call', timestamp: '2026-01-01T00:00:01Z', name: 'bash', input: { command: 'ls' } }],
      })[RECORDS.includes(agent) ? 'opencode' : agent].map((l) => JSON.stringify(l));
      /* Each case lists the tool calls after each user message, oldest first. */
      const shapes = [[3, 3, 1], [0, 0, 0, 4], [2, 2, 2, 2, 2], [5], [1, 1], [0, 2, 0, 3], [4, 0, 0, 0, 0, 0, 0, 2]];
      const cases = shapes.map((turns) => turns.flatMap((n) => [userLine, ...Array(n).fill(toolLine)]));
      const walk = probe(hooksOf[agent], `
const N = m('nudge-work-plan');
/* The tail of a transcript, newest line first, counting the lines read. */
class Lines {
  constructor(all) { this.all = all; this.read = 0; }
  *lines() {
    for (let i = this.all.length - 1; i >= 0; i -= 1) {
      this.read += 1;
      yield this.all[i];
    }
  }
}
const needTools = Number(argv[1]), needTurns = Number(argv[2]);
const offered = (s) => s[0] !== null && s[1] >= needTools && s[3] >= needTurns;
out(JSON.parse(argv[0]).map((lines) => {
  const quick = new Lines(lines);
  return [offered(N.turn_shape(new Lines(lines))), offered(N.turn_shape(quick, { enough: [needTools, needTurns] })), quick.read];
}));`, [JSON.stringify(cases), '2', '3']);
      let got = [];
      try { got = JSON.parse(walk.stdout); } catch (_) { got = walk.stderr || walk.stdout; }
      eq(Array.isArray(got) && got.map(([full, quick]) => full === quick), shapes.map(() => true),
        `${agent}: the offer's walk stops early and gives the same result as a walk through the whole tail`);
      eq(Array.isArray(got) && [got[0][2], got[4][2], got[2][2]], [2, 2, 9],
        `${agent}: with too few tool calls it stops at the turn's start, and otherwise once enough user turns are counted`);
    }
  }

  /* plan_agent.SESSION_ID has to stay narrow enough that no other file in the data directory passes for a plan. */
  {
    const code = `
const C = m('plan_common');
const P = m('pycompat');
const ids = JSON.parse(argv[0]);
out(ids.map((i) => !!P.match(C.SESSION_NAME, i)).concat([!!P.match(C.PLAN_NAME, 'client-time-zone.json')],
  [C.plan_file({ session_id: ids[0] }, '/d') !== null]));`;
    const UUID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61', SES = 'ses_df3c20000ffeFakeSession016';
    for (const agent of AGENTS) {
      const [own, other] = agent === 'opencode' ? [SES, UUID] : [UUID, SES];
      const r = probe(hooksOf[agent], code, [JSON.stringify([own, other, 'client-time-zone'])]);
      let got = null;
      try { got = JSON.parse(r.stdout); } catch (_) { got = r.stderr || r.stdout; }
      eq(got, [true, false, false, false, true], agent === 'opencode'
        ? `${agent}'s plan_agent.js gives the session id shape: an OpenCode id names a plan, a UUID and the time-zone file do not`
        : `${agent}'s plan_agent.js gives the session id shape: a UUID names a plan, an OpenCode id and the time-zone file do not`);
    }
    const dir = path.join(tmp('hooks-ses'), 'hooks');
    fs.cpSync(hooksOf.codex, dir, { recursive: true });
    const agentFile = path.join(dir, 'plan_agent.js');
    const text = fs.readFileSync(agentFile, 'utf8');
    fs.writeFileSync(agentFile, text.replace(/^const SESSION_ID = .*$/m, "const SESSION_ID = 'ses_[0-9A-Za-z]{26}';"));
    const r = probe(dir, code, [JSON.stringify([SES, UUID, 'client-time-zone'])]);
    let got = null;
    try { got = JSON.parse(r.stdout); } catch (_) { got = r.stderr || r.stdout; }
    eq(got, [true, false, false, false, true], 'an agent that gives ses_ ids as its shape has them name plans, and only them');
  }
};
