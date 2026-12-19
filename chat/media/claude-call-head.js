// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, how a call is named by the head of its row, as the Claude Code panel's new look names it: the
 * tool's name and then what it worked on. The agent map's details name a subagent's calls so, and so do the subagent's
 * steps under its Agent call's row (claude-agent-steps.js); the rows of the main conversation take the words of a
 * command with no description and of a tool Claude Code does not have from here.
 *
 *   head(step, d)   { name, file, label, after, dir, words, mcp } for step `step` of a subagent's calls (view-model
 *                   childStep: `name`, `summary`, `path`, and `head`, the short fields of the call's input):
 *                     - a call on a file (Read, Write, Edit, NotebookEdit) names the file: `file` its path, `label` its
 *                       name (a notebook's with the cell after a colon), `after` what follows the name (a Read's
 *                       " (lines 10-14)"), and `dir` the folder it is in, relative to the conversation's folder, none
 *                       for a file right in it; such a call with no file is named alone ("Edit file", "Read");
 *                     - any other call has `words`: a command's description, or else the panel's words for a plain
 *                       command (commandWords), or nothing; a search's pattern in quotes, with the folder searched
 *                       when it is not the conversation's; a web fetch's address, a web search's query, a skill's
 *                       name, an MCP call's tool in words (`mcp`: the panel puts a dot between it and the server's name);
 *                       a todo list's update and a subagent's report are named
 *                       alone; a tool Claude Code does not have has its subject (unknownCall), its other fields
 *                       drawn under the row instead; any other tool's call has the step's own words;
 *                   or null for a step that is not a call. `d`: { name(tool, step) the name a call row shows for the
 *                   tool, relative(path) the path relative to the conversation's folder (as the row's words have it),
 *                   cwd(path) whether a path is the conversation's folder itself, parts(path) { name, dir },
 *                   mcpHead(name, input), notebookHead(input), readWords(item), known(tool) whether Claude Code
 *                   has the tool, under its name or an older one }.
 *   commandWords(command, shell)
 *                   the panel's words for a command run without a description, as it names the command's row: what
 *                   each plain part of it does ("List src", "Read a.txt", "Search for foo in src", "Run tests",
 *                   "Check for changes", "Read the diff", "Read the commit history"), two joined by "and", more by
 *                   commas and a count; '' for a command of parts that say nothing (cd into a plain folder, echo,
 *                   pwd), undefined for one the panel does not put in words. `shell` 'powershell' reads a PowerShell
 *                   command, as the panel names a PowerShell call's row.
 *   shellHead(name, input)
 *                   the words after the name of the row of a Bash or PowerShell call with no description, in the
 *                   main conversation as among a subagent's calls: commandWords', '' for none; undefined for a call
 *                   with a description, or for any other call.
 *   unknownCall(name, input, d)
 *                   the row of a call of a tool Claude Code does not have (d.known): { words, fields }, its subject
 *                   (subjectOf: the first of SUBJECT_KEYS whose value is one short line) after the name, and its
 *                   other fields, which the row's box lists; null for a tool it has and for an MCP tool.
 *   activityOf(entries, { toolUses, dropped })
 *                   what the details of a running subagent say it is at, by its steps: { label: 'Now', step } for a
 *                   call that has no result yet, { label: 'Last', step } for its last call but one that ran a
 *                   command it gave no description of, and none while fewer calls are known (the steps' calls and
 *                   `dropped`, the steps dropped from the list's start) than the program's progress has counted
 *                   (`toolUses`), or null.
 *
 * The functions read their arguments alone, so the tests can require this file; the page loads it as
 * window.ClaudeCallHead before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCallHead = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The longest command the panel puts in words. */
  const COMMAND_MAX = 2000;
  /* A plain argument: a short relative or absolute path of word characters, dots, slashes and hyphens, not an option,
     not under the system's own folders, with no hidden part; and nothing that looks like a secret. */
  const PLAIN = /^(?!-|\/\/)(?!.*(?:^|\/)(?:proc|sys|dev|etc|private)(?:\/|$))(?!.*(?:^|\/)\.(?!\.?(?:\/|$)))[\w./-]{1,64}$/i;
  const SECRET = /[A-Za-z0-9]{20,}|sk-|ghp_|gho_|xox|AKIA|eyJ|memory|secret|credential|token|passw|api.?key|id_rsa|id_dsa|id_ed25519|id_ecdsa|(?:^|[^a-z])id_mldsa|_netrc|private.?key|signing.?key|passphrase|cookie|^\/(?:private\/)?etc(?:\/|$)|~\d|\.(?:pem|key|p12|pfx|jks|ppk|env|keychain)(?:[._-]|$)/i;
  /* A folder too wide to name as where a recursive search or a cd goes: home, a parent, the root, system folders. */
  const WIDE = /^~|(?:^|\/)\.{1,2}(?:\/|$)|\/\/|^\/$|^\/(?:home|users|root|opt|mnt|media|volumes)(?:\/[^/]*)?\/?$|^\/(?:etc|var|private|tmp|srv|run|usr|boot|library|system)(?:\/|$)|^\/(?:[^/]+\/)*(?:home|users)\/[^/]+\/(?:library|appdata)\.*(?:\/|$)/i;
  const GREP_FLAGS = Object.freeze({ grep: /^-[nilHwscrEF]+$/, rg: /^-[nilHwsc]+$/ });
  const CONTEXT_FLAG = /^-[ABCm]\d*$/;
  const KIND_FILTER = /^--(?:include|exclude)=\*\.(?:py|ts|tsx|js|jsx|go|rb|rs|java|c|h|cpp|md|json|ya?ml|toml|txt|css|html)$/;
  const LS_FLAGS = /^-[adlhtrS1]+$/;
  const SED_PRINT = /^\d+(?:,(?:\d+|\$))?p$/;
  const TEST_RUN = /^(?:(?:npm|pnpm|yarn|bun) (?:run )?test|vitest run|jest|pytest|python3? -m pytest|go test|cargo test)(?: |$)/;
  const TEST_ARGS = new Set(['--', '-q', '-v', '-x']);
  /* What may follow a part after a pipe and leave it in words. */
  const PIPED = /^(?:(?:head|tail)(?: -n \d+| -\d+)?|wc -l|sort(?: -[nr]+)?|uniq(?: -c)?)$/;
  /* A part that says nothing of its own. */
  const QUIET = /^(?:echo(?: [\w./:=-]+)*|pwd)$/;

  const plain = (a) => a !== undefined && PLAIN.test(a) && !SECRET.test(a);
  /* The one plain argument of `args` but those `skip` matches, or undefined. */
  function onlyArg(args, skip) {
    const left = args.filter((a) => !skip.test(a));
    return left.length === 1 && plain(left[0]) ? left[0] : undefined;
  }
  /* The file a cat, head or tail reads: its one argument but a line count. */
  function readArg(cmd, args) {
    const left = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-n') {
        if (cmd !== 'cat' && !/^-?\d+$/.test(args[++i] || '')) return undefined;
      } else if (!/^-\d+$/.test(a)) left.push(a);
    }
    return left.length === 1 && plain(left[0]) ? left[0] : undefined;
  }
  /* A grep's or an rg's pattern and folder, [pattern, folder] with the folder undefined when none is given. */
  function searchArgs(cmd, args) {
    const left = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (KIND_FILTER.test(a) || GREP_FLAGS[cmd].test(a)) continue;
      if (CONTEXT_FLAG.test(a)) {
        if (!/\d$/.test(a)) {
          i++;
          if (!/^\d+$/.test(args[i] || '')) return undefined;
        }
      } else if (a.startsWith('-')) return undefined;
      else left.push(a);
    }
    const [pattern, folder, extra] = left;
    return pattern === undefined || extra !== undefined ? undefined : [pattern, folder];
  }
  /* The words for one part of a command, '' for a part that says nothing, undefined for one with none. */
  function partWords(part) {
    const t = part.replace(/ 2>(?:\/dev\/null|&1)$/, '');
    if (QUIET.test(t)) return '';
    const cd = /^cd (\S+)$/.exec(t);
    if (cd) return plain(cd[1]) && !WIDE.test(cd[1]) ? '' : undefined;
    const test = TEST_RUN.exec(t);
    if (test) {
      const ok = t.slice(test[0].length).split(' ').every((a) => {
        const p = a.replace(/\/\.\.\.$/, '');
        return a === '' || TEST_ARGS.has(a) || (plain(p) && !a.startsWith('/') && !p.includes('..'));
      });
      return ok ? 'Run tests' : undefined;
    }
    const [cmd, ...args] = t.split(/ +/);
    if (cmd === 'cat' || cmd === 'head' || cmd === 'tail' || cmd === 'wc') {
      const file = cmd === 'wc' ? onlyArg(args, /^-[lcw]+$/) : readArg(cmd, args);
      return file ? `Read ${file}` : undefined;
    }
    if (cmd === 'sed') {
      const file = args[0] === '-n' && SED_PRINT.test(args[1] || '') ? onlyArg(args.slice(2), /^$/) : undefined;
      return file ? `Read ${file}` : undefined;
    }
    if (cmd === 'ls') {
      if (args.every((a) => LS_FLAGS.test(a))) return 'List files';
      const folder = onlyArg(args, LS_FLAGS);
      return folder ? `List ${folder}` : undefined;
    }
    if (cmd === 'grep' || cmd === 'rg') {
      const s = searchArgs(cmd, args);
      if (!s) return undefined;
      const recursive = cmd === 'rg' || args.some((a) => /^-[^-]*[rR]/.test(a));
      if ((recursive && WIDE.test(s[1] || '')) || !plain(s[0]) || (s[1] !== undefined && !plain(s[1]))) return undefined;
      return s[1] === undefined ? `Search for ${s[0]}` : `Search for ${s[0]} in ${s[1]}`;
    }
    if (/^git status(?: -s| -sb| --short)?$/.test(t)) return 'Check for changes';
    const diff = /^git diff(?: --stat| --cached| --staged| --name-only)*(?: (\S+))?$/.exec(t);
    if (diff) return diff[1] === undefined || plain(diff[1]) ? 'Read the diff' : undefined;
    if (/^git log(?: --oneline| -\d+| --stat)*$/.test(t)) return 'Read the commit history';
    return undefined;
  }
  const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  /* Several parts' words in one line: the first two joined by "and", more by commas and how many more. */
  function joined(words) {
    const all = words.filter((w, i) => words.indexOf(w) === i);
    const [first, second] = all;
    if (first === undefined || second === undefined) return first;
    return all.length === 2 ? `${first} and ${lowerFirst(second)}` : `${first}, ${lowerFirst(second)}, and ${all.length - 2} more`;
  }
  function bashWords(command) {
    if (typeof command !== 'string' || command.length > COMMAND_MAX || /[^ -~]/.test(command) || /[`$\\()'"<{}]/.test(command) || command.includes('||')) return undefined;
    const said = [];
    for (const step of command.trim().split(/ *(?:;|&&) */)) {
      const [first, ...piped] = step.split(/ *\| */);
      if (first === undefined || /[>&]/.test(step.replace(/ 2>(?:\/dev\/null|&1)(?= |$)/g, ''))) return undefined;
      if (piped.some((p) => !PIPED.test(p))) return undefined;
      const w = partWords(first);
      if (w === undefined) return undefined;
      if (w !== '') said.push(w);
    }
    return joined(said);
  }
  /* A PowerShell path that is plain: relative, with no hidden part, with either slash. */
  const PS_PATH = /^(?![\\/])(?!.*(?:^|[\\/])\.)(?!.*\.(?:[\\/]|$))[\w./\\-]+$/;
  function psPath(p) {
    if (p === undefined || !PS_PATH.test(p)) return undefined;
    const t = p.replace(/\\/g, '/');
    return plain(t) ? t : undefined;
  }
  function psPart(part) {
    const [cmd = '', ...args] = part.trim().split(/ +/);
    const named = args.filter((a) => !/^-(?:path|file|directory|name|raw)$/i.test(a));
    if (/^(?:get-location|gl|pwd)$/i.test(cmd) && args.length === 0) return '';
    if (/^test-path$/i.test(cmd)) return named.length === 1 && psPath(named[0]) ? '' : undefined;
    if (/^(?:select-string|sls)$/i.test(cmd)) {
      const left = args.filter((a) => !/^-(?:pattern|path)$/i.test(a));
      const folder = psPath(left[1]);
      return left.length === 2 && plain(left[0]) && folder ? `Search for ${left[0]} in ${folder}` : undefined;
    }
    if (/^(?:get-childitem|gci|dir|ls)$/i.test(cmd)) {
      if (named.length === 0) return 'List files';
      const folder = named.length === 1 ? psPath(named[0]) : undefined;
      return folder ? `List ${folder}` : undefined;
    }
    if (/^(?:get-content|gc|cat|type)$/i.test(cmd)) {
      const file = named.length === 1 ? psPath(named[0]) : undefined;
      return file ? `Read ${file}` : undefined;
    }
    if (/^(?:git|npm|pnpm|yarn|bun|vitest|jest|pytest|python3?|go|cargo)$/i.test(cmd)) return partWords(part);
    return undefined;
  }
  function powershellWords(command) {
    if (typeof command !== 'string' || command.length > COMMAND_MAX || /[^\w .:;/\\-]/.test(command)) return undefined;
    const said = [];
    for (const step of command.trim().split(/ *; */)) {
      const w = psPart(step);
      if (w === undefined) return undefined;
      if (w !== '') said.push(w);
    }
    return joined(said);
  }
  const commandWords = (command, shell) => (shell === 'powershell' ? powershellWords(command) : bashWords(command));

  /* The words after the name of a Bash or PowerShell call's row that has no description, as the panel writes them
     (commandWords), '' where it writes none; undefined for a call that has a description or is no command. */
  function shellHead(name, input) {
    if ((name !== 'Bash' && name !== 'PowerShell') || !input || typeof input !== 'object' || typeof input.command !== 'string') return undefined;
    if (typeof input.description === 'string' && input.description.trim()) return undefined;
    return commandWords(input.command, name === 'PowerShell' ? 'powershell' : 'bash') || '';
  }

  /* The fields the panel looks in, in order, for the words after the name of a call of a tool it has no row of its
     own for, and the most characters they may have: the first of them that is one line, not blank, and that short. */
  const SUBJECT_KEYS = Object.freeze(['subject', 'summary', 'reason', 'description', 'name', 'operation', 'action', 'prompt', 'message']);
  const SUBJECT_MOST = 80;
  function subjectOf(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const key = SUBJECT_KEYS.find((k) => typeof input[k] === 'string' && input[k].trim() !== '' && !input[k].includes('\n') && input[k].length <= SUBJECT_MOST);
    return key ? { key, words: input[key] } : null;
  }
  /* A call of a tool Claude Code does not have, as the panel's new look heads its row and fills its box: { words,
     fields }, `words` its subject (subjectOf) or '', `fields` its input without the subject's field, which the row's
     box lists, null where none is left; null for a call of a tool it has (d.known) or of an MCP tool. */
  function unknownCall(name, input, d = {}) {
    const tool = String(name || '');
    if (!tool || /^mcp__/.test(tool) || (typeof d.known === 'function' ? d.known(tool) : true)) return null;
    const subject = subjectOf(input);
    const rest = input && typeof input === 'object' && !Array.isArray(input) ? Object.entries(input).filter(([k]) => !subject || k !== subject.key) : [];
    return { words: subject ? subject.words : '', fields: rest.length ? Object.fromEntries(rest) : null };
  }

  /*
   * What the details of a running subagent say it is at, as the panel's details say it: `entries` its steps (view-model
   * childStep). { label: 'Now', step } for its last call that has no result yet; else { label: 'Last', step } for its
   * last call, unless that call ran a command and gave no description of it; else null, where the details say in words
   * what it is at, or nothing.
   */
  function activityOf(entries, { toolUses = 0, dropped = 0 } = {}) {
    const calls = (Array.isArray(entries) ? entries : []).filter((e) => e && typeof e === 'object' && e.kind === 'tool');
    const running = calls.filter((c) => c.state === 'running').pop();
    if (running) return { label: 'Now', step: running };
    const last = calls[calls.length - 1];
    /* Fewer calls known than the program's progress has counted: the latest has not come yet, so the one known last
       is not the last, as the panel's lastCallOf has it. Steps dropped from the start of the list count as known. */
    if (!last || calls.length + (Number(dropped) || 0) < (Number(toolUses) || 0)) return null;
    const input = last.head && typeof last.head === 'object' ? last.head : {};
    return input.command && !input.description ? null : { label: 'Last', step: last };
  }

  /* The calls that work on a file, by the field that names it. */
  const FILE_FIELDS = Object.freeze({ Read: 'file_path', Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' });
  /* Where Claude Code keeps a plan, whose file the panel names "plan" on the row that writes it. */
  const PLAN_FILE = /[\\/]\.claude[\\/]plans[\\/][^\\/]+\.md$/;
  const text = (v) => (typeof v === 'string' ? v : '');

  function head(step, d = {}) {
    if (!step || step.kind !== 'tool') return null;
    const tool = String(step.name || '');
    const input = step.head && typeof step.head === 'object' ? step.head : {};
    const named = typeof d.name === 'function' ? d.name(tool, step) : '';
    const out = { name: named || tool || 'Tool', file: '', label: '', after: '', dir: '', words: '' };
    const field = FILE_FIELDS[tool];
    if (field) {
      const path = text(input[field]) || (tool === 'Read' ? text(step.path) : '');
      const nb = tool === 'NotebookEdit' && typeof d.notebookHead === 'function' ? d.notebookHead(input) : null;
      if (nb && nb.name) out.name = nb.name;
      if (!path) {
        if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') out.name = `${out.name} file`;
        return out;
      }
      if ((tool === 'Write' || tool === 'Edit') && PLAN_FILE.test(path)) return { ...out, words: 'plan' };
      const shown = typeof d.relative === 'function' ? d.relative(path) : path;
      const parts = typeof d.parts === 'function' ? d.parts(shown) : { name: shown, dir: '' };
      out.file = path;
      out.label = parts.name;
      out.dir = parts.dir;
      if (nb) {
        out.label = parts.name + (nb.cell || '');
        out.after = nb.after || '';
      } else if (tool === 'Read' && typeof d.readWords === 'function') {
        out.after = d.readWords({ kind: 'tool', name: 'Read', input });
      }
      return out;
    }
    const mcp = /^mcp__/.test(tool) && typeof d.mcpHead === 'function' ? d.mcpHead(tool, input) : null;
    if (mcp) return { ...out, name: mcp.name, words: [mcp.tool, mcp.about].filter(Boolean).join(' '), mcp: true };
    const where = (p) => {
      const s = text(p);
      if (!s || (typeof d.cwd === 'function' && d.cwd(s))) return '';
      return typeof d.relative === 'function' ? d.relative(s) : s;
    };
    switch (tool) {
      case 'Bash':
      case 'PowerShell':
        return { ...out, words: text(input.description).trim() || commandWords(text(input.command), tool === 'PowerShell' ? 'powershell' : 'bash') || '' };
      case 'Grep': {
        const about = [where(input.path) && `in\u00a0${where(input.path)}`, text(input.glob) && `glob:\u00a0${input.glob}`, text(input.type) && `type:\u00a0${input.type}`].filter(Boolean);
        return { ...out, words: `"${text(input.pattern)}"${about.length ? ` (${about.join(', ')})` : ''}` };
      }
      case 'Glob': {
        const folder = where(input.path);
        return { ...out, words: `"${text(input.pattern)}"${folder ? ` (in\u00a0${folder})` : ''}` };
      }
      case 'WebFetch': return { ...out, words: text(input.url) };
      case 'WebSearch': return { ...out, words: text(input.query) };
      case 'Skill': return { ...out, words: text(input.skill).replace(/^\//, '') };
      case 'ToolSearch': return { ...out, words: `"${text(input.query) || '\u2026'}"` };
      case 'TodoWrite':
      case 'SubagentHandback': return out;
      default: break;
    }
    const unknown = unknownCall(tool, input, d);
    return unknown ? { ...out, words: unknown.words } : { ...out, words: String(step.summary || '') };
  }

  return { head, commandWords, shellHead, subjectOf, unknownCall, activityOf, SUBJECT_KEYS };
}));
