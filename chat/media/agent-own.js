// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the chat page draws what is an agent's own (the view model's `other` items, src/ui/view-model.js), the asides it
 * folds to a line (a hook's feedback, a notice Agent Tower sent), and the answers a permission request offers beyond the
 * common three. Logic only, no DOM: the tests require it, and the page loads it as window.ChatOwn before chat.js.
 *
 * An other row is drawn as a tool call is: a name, then the rest of its line in grey, a dot for its state, and a body
 * that opens to its text and its detail. Two kinds are drawn as Codex's own page draws them (otherStyle): a plan Codex
 * proposes is a card of its Markdown, and the start of a code review is a line across the log, with the prompt Codex
 * wrote for the review folded under it when the event carries it as its text. The kinds below are Codex's names
 * (src/engines/codex/native.js).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatOwn = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Kinds whose title is a message of its own, with no name in front: the row's name says what it is. */
  const NAMED = Object.freeze({
    warning: 'Warning',
    guardianWarning: 'Warning',
    'modelProvider/authRecoveryStarted': 'Signing in',
    'modelProvider/authRecoveryCompleted': 'Signing in',
  });
  /* Kinds drawn with the warning colour. */
  const WARN = new Set(['warning', 'guardianWarning', 'autoApprovalReview/strictReviewRequired', 'model/rerouted']);
  /* Kinds whose text is Markdown the agent wrote for the user: a proposed plan, questions in a reply. */
  const MARKDOWN = new Set(['plan', 'agentMessage']);
  /* Kinds open from the start, as they ask something of the user or are read at once. */
  const OPEN = new Set(['plan', 'agentMessage']);
  /* A name in front of ': ' is the row's name when it is no longer than this. */
  const NAME_MAX = 48;
  /* Keys 1 to 9 answer a request, so it offers at most nine. */
  const MAX_CHOICES = 9;

  const line = (s) => String(s == null ? '' : s).split('\n').map((l) => l.trim()).find(Boolean) || '';

  /* { name, summary, warn } of an other row: `name` in the tool name's place and `summary` after it. A whole turn's diff
     leaves its counts to the change label, which colours them. */
  function otherHead(item) {
    const it = item && typeof item === 'object' ? item : {};
    const kind = String(it.otherKind || '');
    const title = line(it.title) || kind || 'Event';
    const warn = WARN.has(kind);
    if (NAMED[kind]) return { name: NAMED[kind], summary: title, warn };
    if (kind === 'turn/diff/updated' && it.change) return { name: title.replace(/\s*\(\+\d+ -\d+\)$/, ''), summary: '', warn };
    const cut = title.indexOf(': ');
    if (cut > 0 && cut <= NAME_MAX) return { name: title.slice(0, cut), summary: title.slice(cut + 2), warn };
    return { name: title, summary: '', warn };
  }

  /* Whether the row's text is drawn as Markdown rather than as it is. */
  const otherMarkdown = (item) => !!item && MARKDOWN.has(String(item.otherKind || ''));
  /* Whether the row starts open. */
  const otherOpens = (item) => !!item && OPEN.has(String(item.otherKind || '')) && !!otherText(item);
  /* The text opening the row shows: none when it only repeats the title, as a warning's does. */
  const otherText = (item) => {
    const text = item && typeof item.text === 'string' ? item.text : '';
    return text.trim() && text.trim() !== String((item && item.title) || '').trim() ? text : '';
  };
  /* Whether opening the row shows anything. A whole turn's diff shows its change, which names its files, so its
     detail (the same files with their counts) is left out. */
  const otherDetail = (item) => (item && item.detail && !item.change ? String(item.detail) : '');
  const otherHasBody = (item) => !!item && !!(otherText(item) || otherDetail(item) || item.change);

  /* The answers a request offers in the agent's order, [{ id, label, description }], or null for the common three. */
  function choicesOf(req) {
    const list = req && Array.isArray(req.choices) ? req.choices : null;
    if (!list) return null;
    const out = [];
    for (const c of list) {
      if (!c || typeof c.id !== 'string' || !c.id || out.some((x) => x.id === c.id)) continue;
      const label = line(c.label) || c.id;
      out.push({ id: c.id, label, description: typeof c.description === 'string' ? line(c.description) : '' });
      if (out.length === MAX_CHOICES) break;
    }
    return out.length ? out : null;
  }

  /* How an other row is drawn: 'raw' for raw reasoning, folded as Thinking is; 'plan' for a plan Codex proposes, a card
     of its Markdown; 'review' for the start of a code review, which its end replaces, a line across the log; 'line' for
     a grey line of its title, as Claude Code's panel draws what a command of its own said and its line once the code
     of a rewind went back (Claude Code's codeRewind); 'row' for any other, a row as a tool call's. */
  const STYLES = Object.freeze({ reasoning: 'raw', plan: 'plan', enteredReviewMode: 'review', exitedReviewMode: 'review', localCommand: 'line', codeRewind: 'line', promptBlocked: 'blocked' });
  /* A whole turn's diff that names its files is a card of them ('changes'), as Codex's own page closes a turn; the
     model the model box switched to between turns ('switch', `switchedTo`) a line across the log naming it. What a
     command typed in a message printed (`commandResult`) is drawn as the Claude Code panel draws a command's result:
     one line goes across the log like the switch line, more lines or an error go in a box ('result'). */
  const saidOneLine = (item) => item.commandResult === true && item.state !== 'error' && !String(item.text || item.title || '').trim().includes('\n');
  const otherStyle = (item) => (item && item.otherKind === 'turn/diff/updated' && Array.isArray(item.files) && item.files.length ? 'changes'
    : item && item.otherKind === 'localCommand' && (item.switchedTo || saidOneLine(item)) ? 'switch'
    : item && item.otherKind === 'localCommand' && item.commandResult === true ? 'result'
    : item && item.otherKind === 'forkedFrom' ? 'forked'
      : item && item.otherKind === 'ideDiagnostics' ? 'problems'
      : item && item.otherKind === 'cwdMissing' ? 'cwd'
      : STYLES[String((item && item.otherKind) || '')] || 'row');

  /* Hook stats of one turn, as Codex's own page has them: how many of the turn's hook runs finished, how many a hook
     blocked and how many failed, and each run in order, with its status, event and source, the status message it was
     set up with and what it said (Message for a warning, Feedback, Error, Stop reason; the context it gave the model is
     left out), or why it said nothing when it did not complete. `runs` is a figures item's hookRuns; null without any. */
  const HOOK_STATES = Object.freeze({ completed: 'Completed', blocked: 'Blocked', failed: 'Failed', stopped: 'Stopped' });
  const HOOK_EVENTS = Object.freeze({ preModelRequest: 'PreModelRequest', postModelRequest: 'PostModelRequest', preToolUse: 'PreToolUse',
    permissionRequest: 'PermissionRequest', postToolUse: 'PostToolUse', preCompact: 'PreCompact', postCompact: 'PostCompact',
    sessionStart: 'SessionStart', sessionEnd: 'SessionEnd', userPromptSubmit: 'UserPromptSubmit', subagentStart: 'SubagentStart',
    subagentStop: 'SubagentStop', stop: 'Stop', interrupt: 'Interrupt' });
  const HOOK_SOURCES = Object.freeze({ plugin: 'Plugin', user: 'User', system: 'Admin', mdm: 'Admin', cloudRequirements: 'Admin',
    cloudManagedConfig: 'Admin', legacyManagedConfigFile: 'Admin', legacyManagedConfigMdm: 'Admin', project: 'Project', sessionFlags: 'Session' });
  const HOOK_OUTPUT = Object.freeze({ warning: 'Message', feedback: 'Feedback', error: 'Error', stop: 'Stop reason' });
  const HOOK_SILENT = Object.freeze({ blocked: 'The hook did not provide a reason', failed: 'The hook did not provide error details' });
  const hookEvent = (name) => { const s = String(name || ''); return HOOK_EVENTS[s] || (s ? s[0].toUpperCase() + s.slice(1) : 'Hook'); };
  function hookStats(runs) {
    const done = (Array.isArray(runs) ? runs : []).filter((r) => r && typeof r === 'object' && r.status !== 'running');
    if (!done.length) return null;
    const rows = done.map((r) => {
      const said = (Array.isArray(r.entries) ? r.entries : []).filter((e) => e && HOOK_OUTPUT[e.kind] && typeof e.text === 'string')
        .map((e) => ({ kind: HOOK_OUTPUT[e.kind], text: e.text, error: e.kind === 'error' }));
      const state = HOOK_STATES[r.status] ? r.status : 'completed';
      return {
        status: HOOK_STATES[state], state, eventName: hookEvent(r.eventName), source: HOOK_SOURCES[r.source] || 'Unknown',
        statusMessage: typeof r.statusMessage === 'string' && r.statusMessage.trim() ? r.statusMessage.trim() : '',
        said, silent: !said.length && state !== 'completed' ? HOOK_SILENT[state] || 'The hook did not provide a stop reason' : '',
      };
    });
    return { runs: rows.length, blocked: rows.filter((r) => r.state === 'blocked').length, failed: rows.filter((r) => r.state === 'failed').length, rows };
  }
  /* The warnings a turn's hooks gave, which Codex's own page shows above the message box once the turn has ended: each
     different one once, as the hook wrote it; [] when none warned. */
  function hookWarnings(runs) {
    const out = [];
    for (const r of Array.isArray(runs) ? runs : []) {
      if (!r || r.status === 'running') continue;
      for (const e of Array.isArray(r.entries) ? r.entries : []) {
        const text = e && e.kind === 'warning' && typeof e.text === 'string' ? e.text.trim() : '';
        if (text && !out.includes(text)) out.push(text);
      }
    }
    return out;
  }

  /* The notice of a Codex conversation whose working folder is gone (cwdMissing): its title, whether it is a warning
     (Codex could not move on to another folder), and its text in parts, the folders as `path` parts the page lets you
     copy. The detail's JSON is not shown. */
  function cwdNotice(item) {
    const it = item && typeof item === 'object' ? item : {};
    let d = null;
    try { d = typeof it.detail === 'string' && it.detail ? JSON.parse(it.detail) : it.detail; } catch (_) { d = null; }
    const paths = [d && d.from, d && d.to].filter((p) => typeof p === 'string' && p && p.length <= 1024);
    const text = String(it.text || '');
    const parts = [];
    let rest = text;
    while (rest) {
      let at = -1;
      let hit = '';
      for (const p of paths) { const i = rest.indexOf(p); if (i >= 0 && (at < 0 || i < at || (i === at && p.length > hit.length))) { at = i; hit = p; } }
      if (at < 0) { parts.push({ text: rest }); break; }
      if (at > 0) parts.push({ text: rest.slice(0, at) });
      parts.push({ path: hit });
      rest = rest.slice(at + hit.length);
    }
    return { title: line(it.title) || 'Working folder changed', warn: it.state === 'error', parts };
  }

  /* The line at the start of a conversation forked from another, as Codex's own page draws it: Continued from chat,
     with the other conversation's title, which a click opens (`sessionId`, its id, '' when the event names none). */
  function forkedLine(item) {
    const it = item && typeof item === 'object' ? item : {};
    let d = null;
    try { d = typeof it.detail === 'string' && it.detail ? JSON.parse(it.detail) : it.detail; } catch (_) { d = null; }
    const id = d && typeof d.sourceId === 'string' ? d.sourceId : '';
    const title = line(it.text) || (d && typeof d.sourceTitle === 'string' ? line(d.sourceTitle) : '');
    return { label: line(it.title) || 'Continued from chat', title, sessionId: id.length <= 200 && !/[\0\n]/.test(id) ? id : '' };
  }

  /* The words of a turn's change card, as Codex's own page writes them: `title` (Edited budget.py, Edited 3 files), the
     counts of lines added and removed in all, and the files a row each in the order Codex gives them, of which the first
     FILES_SHOWN show until Show N more files; `list` is false for one file, which the title names. */
  const FILES_SHOWN = 3;
  function changesCard(item, whole) {
    const files = (item && Array.isArray(item.files) ? item.files : []).filter((f) => f && typeof f.path === 'string' && f.path);
    const base = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
    const rows = files.map((f) => {
      const i = Math.max(f.path.lastIndexOf('/'), f.path.lastIndexOf('\\'));
      return { path: f.path, name: base(f.path), dir: i > 0 ? f.path.slice(0, i) : '', kind: f.kind || 'update', added: n(f.added), removed: n(f.removed) };
    });
    const added = rows.reduce((a, r) => a + r.added, 0);
    const removed = rows.reduce((a, r) => a + r.removed, 0);
    const title = rows.length === 1 ? `Edited ${rows[0].name}` : `Edited ${rows.length} files`;
    const shown = whole ? rows : rows.slice(0, FILES_SHOWN);
    return { title, added, removed, list: rows.length > 1, rows: shown, more: rows.length - shown.length };
  }

  /* The words of a plan's card, as Codex's page heads it: Writing plan while Codex still writes it (`writing`, which
     the page draws with its shimmer), Plan once it is written, with Stopped after one that was stopped. */
  function planHead(item) {
    const writing = !!item && item.state === 'running';
    return { title: writing ? 'Writing plan' : 'Plan', state: item && item.state === 'aborted' ? 'Stopped' : '', writing };
  }

  /* The words of a review's line: what is reviewed, as the title Codex's start of a review gives it ("Code review:
     current changes"), and `prompt`, the review's instructions when the event carries them as its text. */
  function reviewLine(item) {
    const title = line(item && item.title);
    const m = /^Code review(?::\s*(.*))?$/.exec(title);
    const target = m ? (m[1] || '').trim() : title;
    const state = item && item.state;
    const label = state === 'error' ? 'Code review failed' : state === 'aborted' ? 'Code review stopped' : 'Code review';
    const prompt = item && typeof item.text === 'string' && item.text.trim() ? item.text.trim() : '';
    return { label: target ? `${label}: ${target}` : label, prompt, promptLine: prompt ? `Review prompt: ${line(prompt)}` : '' };
  }

  /* A message a hook stopped before the model saw it (Claude Code's 'promptBlocked'), as Claude Code's panel words it:
     `reason` what follows "A hook blocked the prompt:", and `source` the hook's event and, when one script blocked it,
     that script ("UserPromptSubmit · ~/hooks/check.sh"). Read from what the program told the user; without its words,
     the reason is the row's title after its first colon. */
  const BLOCKED_HEAD = /^(UserPromptSubmit|UserPromptExpansion) operation blocked by hook:\n\s*(?=\S)/;
  const BLOCKED_SCRIPT = /^\[((?:[^[\]]|\[[^[\]]*\])*)\]: \s*(?=\S)/;
  const BLOCKED_PROMPT = /\n\nOriginal prompt: /;
  function blockedPrompt(item) {
    const text = String((item && item.text) || '');
    const head = BLOCKED_HEAD.exec(text);
    if (!head) {
      const title = String((item && item.title) || '');
      const at = title.indexOf(': ');
      return { reason: at >= 0 ? title.slice(at + 2).trim() : '', source: '' };
    }
    const rest = text.slice(head[0].length);
    const cut = rest.search(BLOCKED_PROMPT);
    const said = cut < 0 ? rest : rest.slice(0, cut);
    const script = BLOCKED_SCRIPT.exec(said);
    const one = !!script && !said.includes(']: ', script[0].length);
    return { reason: said.slice(one ? script[0].length : 0).trimEnd(), source: one ? `${head[1]} \u00b7 ${script[1]}` : head[1] };
  }

  /* The label of the answer a settled request took, '' when it took one of the common three. */
  function choiceWords(req, choice) {
    const list = choicesOf(req);
    const c = list && typeof choice === 'string' ? list.find((x) => x.id === choice) : null;
    return c ? c.label : '';
  }

  /* The line a folded aside shows: its label, then its first line cut at 200 characters, or the whole of it on one line
     where the page has that (`line`, chat/src/notices.js noticeParts), which a Codex page cuts by its width. */
  function asideLine(item) {
    const whole = item && typeof item.line === 'string' && item.line ? item.line : '';
    const first = whole || line(item && item.text);
    const label = String((item && item.label) || 'Note');
    return first ? `${label}: ${!whole && first.length > 200 ? `${first.slice(0, 200)}…` : first}` : label;
  }

  /* The agents whose pages name a look at an image as Codex's page does (viewedImage). */
  const VIEWING_AGENTS = new Set(['Codex']);
  /* The exit code a failed command's row names at its end: the one its result gives, else none. */
  function failedCode(display) {
    const code = display && typeof display === 'object' && Number.isInteger(display.exitCode) ? display.exitCode : null;
    return code !== null && code !== 0 ? code : null;
  }

  /* A call of an MCP tool (mcp__<server>__<tool>) named as Claude Code's panel names its row, or null for any other
     call: { name, summary, tool, about }. `name` is the server's and "MCP": each of its parts between underscores starts
     with a capital, a few written as their makers write them (GitHub); a claude.ai connector's (claude_ai_<name>) is
     "claude.ai <name>", and a plugin's server (plugin_<name>_<name>) is the plugin's name and "plugin MCP". `tool` is
     the tool's name in words ("import details"), `about` what the call works on where its input says it (mcpAbout),
     and `summary` the two, which the page draws after a dot. `input` is the call's input, as an object or its JSON. */
  const MCP_WORDS = Object.freeze({ Github: 'GitHub', Pubmed: 'PubMed', Ai: 'AI', 'Claude-in-chrome': 'Claude in Chrome' });
  const PLUGIN_SERVER = /^plugin_([^_]+)_\1$/;
  /* A plugin's name that is one of Claude's own servers keeps the server's name and plain "MCP". */
  const NOT_A_PLUGIN = /^(claude|anthropic|org_?connector|client_|(chrome|ide|computer_use|workspace)$)/;
  const serverWords = (s) => (s.startsWith('claude_ai_') ? s.replace('_', '.').replace(/_/g, ' ')
    : s.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).map((w) => MCP_WORDS[w] || w).join(' '));
  const toolWords = (t) => t.split(/[_-]/.test(t) ? /[_-]+/ : /(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z]{2})(?=[A-Z][a-z]{2})/)
    .filter(Boolean).map((w) => (/.[A-Z]/.test(w) ? w : w.toLowerCase())).join(' ') || t;
  function mcpHead(name, input) {
    const s = String(name || '');
    if (!s.startsWith('mcp__')) return null;
    const [server, ...rest] = s.slice(5).split('__');
    if (!server) return null;
    const tool = rest.join('__');
    const plugin = (PLUGIN_SERVER.exec(server) || [])[1];
    const key = plugin ? plugin.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase().replace(/[-_]+/g, '_').replace(/^_|_$/g, '') : '';
    const own = plugin && !NOT_A_PLUGIN.test(key) ? plugin : '';
    const words = tool ? toolWords(tool) : '';
    const about = mcpAbout(input);
    return { name: `${serverWords(own || server)} ${own ? 'plugin MCP' : 'MCP'}`, summary: [words, about].filter(Boolean).join(' '), tool: words, about };
  }
  /* The tool and the server a Claude Code permission request for MCP tool `name` (mcp__<server>__<tool>) names in the
     question Claude Code's panel asks in its new look, "Allow MCP tool <tool> from <server>?": { tool, server }, or
     null for any other name, which that panel asks about by the whole name. Each of the two is one or more words joined
     by single underscores, and a tool's name longer than ASK_TOOL_MAX is not taken apart either. */
  const MCP_ASKED = /^mcp__([^_]+(?:_[^_]+)*)__([^_]+(?:_[^_]+)*)$/;
  const ASK_TOOL_MAX = 40;
  function mcpAsk(name) {
    const m = MCP_ASKED.exec(String(name || ''));
    return m && m[2].length <= ASK_TOOL_MAX ? { tool: m[2], server: m[1] } : null;
  }
  /* What an MCP call works on, from its input as Claude Code's panel finds it, or '': the first of a few fields it
     names (a channel as #name, an address by its host, a message's first words), else the first of the fields a tool
     names its subject by, a number of an issue with #, a field ending in key only for an issue's key (ABC-12), cut to
     ABOUT_MAX with an ellipsis (a path at its start). A file:// address is its path. */
  const ABOUT_FIRST = ['query', 'message', 'channel', 'repo', 'url', 'path', 'title', 'search', 'text'];
  const ABOUT_AS_IS = new Set(['query', 'repo', 'path', 'title', 'search']);
  const ABOUT_THEN = ['element', 'selector', 'sql', 'command', 'file_path', 'filePath', 'file', 'filename', 'uri', 'name', 'subject', 'summary',
    'description', 'pullNumber', 'pull_number', 'issueNumber', 'issue_number', 'number', 'issueId', 'issue_id', 'issueKey', 'issue_key', 'issueIdOrKey', 'key', 'id'];
  const ISSUE_NUMBERS = ['pullNumber', 'pull_number', 'issueNumber', 'issue_number'];
  const ISSUE_KEY = /^[A-Z][A-Z\d]{1,9}-\d{1,7}$/;
  const ABOUT_MAX = 80;
  const cut = (v, n) => (v.length > n ? `${v.slice(0, n)}…` : v);
  function mcpAbout(input) {
    let i = input;
    try { i = typeof input === 'string' ? (input.trim() ? JSON.parse(input) : {}) : input; } catch (_) { i = {}; }
    if (!i || typeof i !== 'object' || Array.isArray(i)) return '';
    const first = ABOUT_FIRST.find((k) => typeof i[k] === 'string' && i[k]);
    if (first && !ABOUT_AS_IS.has(first)) {
      const v = i[first];
      if (first === 'channel') return `#${v}`;
      if (first === 'url') { try { return new URL(v).hostname; } catch (_) { return cut(v, 30); } }
      return cut(v, 40);
    }
    for (const k of first ? [first] : ABOUT_THEN) {
      const v = i[k];
      if (/key$/i.test(k) && !(typeof v === 'string' && ISSUE_KEY.test(v))) continue;
      const said = typeof v === 'number' ? `${/number$/i.test(k) ? '#' : ''}${v}` : typeof v === 'string' && !/[\r\n]/.test(v.trim()) ? pathOfUri(v.trim().replace(/\s+/g, ' ')) : '';
      if (!said) continue;
      if (k === 'repo' && /^(?=.{1,60}$)[\w.-]+(\/[\w.-]+)?$/.test(said)) {
        const n = ISSUE_NUMBERS.map((x) => i[x]).find((x) => typeof x !== 'object' && /^[1-9]\d{0,8}$/.test(String(x)));
        if (n !== undefined) return `${said}#${n}`;
      }
      if (said.length <= ABOUT_MAX) return said;
      return /^file|uri|path/.test(k) ? `…${said.slice(-ABOUT_MAX)}` : `${said.slice(0, ABOUT_MAX)}…`;
    }
    return '';
  }

  /* ---------- the skill a read loads ---------- */

  /* A path's folders and file in order, with forward slashes; a relative one put under folder `cwd` first, with its
     "." and ".." parts worked out, as Codex's page reads the path of a read before it asks which skill it is. */
  function pathParts(p, cwd) {
    const slashed = (s) => String(s || '').replace(/\\/g, '/');
    let s = slashed(p).trim();
    if (!s) return [];
    if (cwd && !/^(?:\/|~(?:\/|$)|[A-Za-z]:\/)/.test(s)) s = `${slashed(cwd).replace(/\/+$/, '')}/${s}`;
    const out = [];
    for (const part of s.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') out.pop(); else out.push(part);
    }
    return out;
  }
  const lower = (s) => String(s == null ? '' : s).toLowerCase();
  const SKILL_FILE = 'skill.md';

  /*
   * The skill a file Codex reads belongs to, as Codex's page finds it: { id, plugin, system, definition } of a file in
   * a skill's folder, or null. A skill's folder is <id> in a skills folder of a .codex or .agents folder (in its _import
   * or .system folder for an imported or a system skill), or in a plugin's skills folder (plugins/<plugin>/..., or
   * plugins/cache/<marketplace>/<plugin>/<version>/...); a plugin with no skills folder whose SKILL.md is right in its
   * folder is a skill named for the plugin. Where the path ends in SKILL.md the skill is the folder holding it, so a
   * skill kept in a folder of skills is named by its own folder. `definition`: the file is the skill's own SKILL.md.
   */
  function codexSkillOf(p, cwd) {
    const seg = pathParts(p, cwd);
    if (!seg.length) return null;
    const endsInSkill = lower(seg[seg.length - 1]) === SKILL_FILE;
    const made = (id, plugin, system, rest) => ({ id, plugin, system, definition: rest.length === 1 && lower(rest[0]) === SKILL_FILE });
    for (let n = 0; n < seg.length; n++) {
      if (!['.codex', '.agents'].includes(lower(seg[n])) || lower(seg[n + 1]) !== 'skills') continue;
      const sub = lower(seg[n + 2]);
      const first = n + (sub === '_import' || sub === '.system' ? 3 : 2);
      const at = endsInSkill && seg.length - 2 >= first ? seg.length - 2 : first;
      if (seg[at]) return made(seg[at], null, sub === '.system' && at === first, seg.slice(at + 1));
    }
    for (let n = 0; n < seg.length; n++) {
      if (lower(seg[n]) !== 'plugins') continue;
      const cached = lower(seg[n + 1]) === 'cache';
      const at = n + (cached ? 3 : 1);
      const plugin = seg[at];
      if (plugin === undefined) continue;
      const from = at + (cached ? 1 : 0);
      const skills = seg.findIndex((s, i) => i > from && lower(s) === 'skills');
      const folder = skills < 0 ? from : skills + 1;
      const id = skills < 0 ? plugin : seg[folder];
      const rest = seg.slice(folder + 1);
      if (id !== undefined && (skills >= 0 || (rest.length === 1 && lower(rest[0]) === SKILL_FILE))) return made(id, plugin, false, rest);
    }
    return null;
  }

  /* A skill's id in Codex's words for it: its parts at hyphens, underscores and spaces each capitalised, a few short
     forms in capitals and a few names as their makers write them, the small words after the first part in lower case,
     and the parts of an id before and after a colon each worded so ("vscode-plus-plugins-workflow" is "Vscode Plus
     Plugins Workflow", "gh_cli_tools" "GH CLI Tools"). */
  const SKILL_CAPITALS = new Set(['GH', 'IA', 'MCP', 'API', 'CI', 'CLI', 'LLM', 'PDF', 'PR', 'RCS', 'UI', 'URL', 'SQL', 'TW', 'GPU', 'CPU']);
  const SKILL_BRANDS = Object.freeze({ openai: 'OpenAI', openaideveloperdocs: 'OpenAI Developer Docs', openapi: 'OpenAPI', github: 'GitHub',
    imessage: 'iMessage', pagerduty: 'PagerDuty', datadog: 'DataDog', sharepoint: 'SharePoint', sqlite: 'SQLite', fastapi: 'FastAPI' });
  const SKILL_SMALL = new Set(['and', 'or', 'to', 'up', 'with']);
  function skillWord(word, i) {
    const up = word.toUpperCase();
    if (SKILL_CAPITALS.has(up)) return up;
    if (/s$/i.test(word) && SKILL_CAPITALS.has(up.slice(0, -1))) return `${up.slice(0, -1)}s`;
    const low = word.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(SKILL_BRANDS, low)) return SKILL_BRANDS[low];
    return i > 0 && SKILL_SMALL.has(low) ? low : low.charAt(0).toUpperCase() + low.slice(1);
  }
  const codexSkillName = (id) => String(id || '').replaceAll('_', '-').split(':')
    .map((part) => part.replace(/[_-]+/g, ' ').split(/\s+/).filter(Boolean).map(skillWord).join(' ')).join(': ');

  /* The words a read of skill `skill` (codexSkillOf) has on Codex's page, while it runs and once done: Reading Internal
     Knowledge for Codex's own internal-knowledge skill, else "Reading <name> skill" and "Read <name> skill". */
  function codexSkillWords(skill) {
    const name = codexSkillName(skill.id);
    const knowledge = skill.system && !skill.plugin && skill.id === 'internal-knowledge';
    return { live: knowledge ? 'Reading Internal Knowledge' : `Reading ${name} skill`, done: `Read ${name} skill`, name };
  }
  /* The words of Codex read action `a` of a command run in folder `cwd` when it reads a skill's SKILL.md, or null. */
  function codexSkillRead(a, cwd) {
    if (!a || a.type !== 'read') return null;
    const skill = codexSkillOf(a.path || a.name, cwd);
    return skill && skill.definition ? codexSkillWords(skill) : null;
  }

  /*
   * The skill whose SKILL.md an Antigravity call reads: its folder's name, or ''. agy reads a skill's SKILL.md when a
   * task matches it, and has no call of its own for a skill. A skill is a folder in one of the skills folders
   * Antigravity's documentation lists (skills, Where skills live, and Extra CLI paths): .agents/skills, or .agent/skills
   * as before, in a workspace or the home folder; ~/.gemini/config/skills; ~/.gemini/config/plugins/<plugin>/skills; and
   * the CLI's own ~/.gemini/antigravity-cli/skills and ~/.gemini/skills. Its SKILL.md is in that folder, or in a version
   * folder in it (1.0.0, v2.1.0).
   */
  const SKILL_VERSION = /^v?\d+\.\d+\.\d+(?:[-+][\w.-]*)?$/i;
  function agySkillOf(p) {
    const parts = pathParts(p);
    const seg = parts.map(lower);
    const n = seg.length;
    if (n < 3 || seg[n - 1] !== SKILL_FILE) return '';
    /* The skills folder before <skill>/<version>/SKILL.md, then before <skill>/SKILL.md. */
    for (const at of [...(SKILL_VERSION.test(seg[n - 2]) ? [n - 4] : []), n - 3]) {
      if (at < 1 || seg[at] !== 'skills') continue;
      const up = (k) => seg[at - k];
      const known = ['.agents', '.agent', '.gemini'].includes(up(1))
        || (['config', 'antigravity-cli'].includes(up(1)) && up(2) === '.gemini')
        || (up(2) === 'plugins' && up(3) === 'config' && up(4) === '.gemini');
      if (known) return parts[at + 1];
    }
    return '';
  }
  /* The calls of Antigravity's that read a file, by their names: the protocol's kind of a read call, and agy's own. */
  const AGY_READS = new Set(['read', 'read_file', 'view_file']);
  const AGY_PATH_KEYS = ['filePath', 'file_path', 'filepath', 'path', 'AbsolutePath', 'absolutePath'];
  /* A call's input as an object, from the object or the JSON text the row keeps; {} for none. */
  const inputOf = (it) => {
    let v = {};
    try { v = typeof it.input === 'string' && it.input.trim() ? JSON.parse(it.input) : it.input; } catch (_) { v = {}; }
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  };
  /* The skill an Antigravity call reads the SKILL.md of (agySkillOf) and that file's path, { skill, path }; null for
     any other call. */
  function agySkillRead(item) {
    const it = item && typeof item === 'object' ? item : {};
    const read = AGY_READS.has(String(it.name || '')) || (!!it.display && it.display.kind === 'read');
    if (it.kind !== 'tool' || !read || it.change) return null;
    const input = inputOf(it);
    const path = (it.file && typeof it.file.path === 'string' && it.file.path) || AGY_PATH_KEYS.map((k) => input[k]).find((v) => typeof v === 'string' && v) || '';
    const skill = agySkillOf(path);
    return skill ? { skill, path } : null;
  }
  /* The row of an Antigravity call that reads a skill's SKILL.md (agySkillOf): "Skill" and the skill's name, as a
     Claude Code page heads a call of its Skill tool, { name, summary, skill }; null for any other call. */
  function agySkillRow(item) {
    const read = agySkillRead(item);
    return read ? { name: 'Skill', summary: read.skill, skill: read.skill } : null;
  }

  /* Path `p` of a file read in folder `cwd` as a whole path, its "." and ".." parts worked out (pathParts): from the
     root, the home folder (~) or a drive as `p` is, or else from `cwd`; '' for none. */
  function wholePath(p, cwd) {
    const s = String(p || '').replace(/\\/g, '/').trim();
    if (!s) return '';
    const from = /^(?:\/|~(?:\/|$)|[A-Za-z]:\/)/.test(s) ? s : cwd ? String(cwd).replace(/\\/g, '/') : '';
    const parts = pathParts(s, cwd);
    return from.startsWith('/') ? `/${parts.join('/')}` : parts.join('/');
  }
  /* The skill whose SKILL.md a Claude Code Read reads, { name, file }, or null: a file named SKILL.md in a skill's folder
     of a folder named skills, the shape of every place Claude Code loads skills from (.claude/skills/<skill>/SKILL.md
     of the home or configuration folder and of a project, skills/<skill>/SKILL.md of a plugin), named by the skill's
     folder; one whose name starts with a dot is no skill's. */
  function claudeSkillRead(p) {
    const parts = pathParts(p);
    const n = parts.length;
    if (n < 3 || lower(parts[n - 1]) !== SKILL_FILE || lower(parts[n - 3]) !== 'skills' || parts[n - 2].startsWith('.')) return null;
    return { name: parts[n - 2], file: wholePath(p, '') };
  }
  /*
   * The skills a turn read, from its rows `items` in their order, for the line after the turn's Copy and Bookmark:
   * [{ name, file }], each skill once, in the order the turn first read it, `file` its SKILL.md ('' where the page does
   * not know it); a skill read again under another name, by the SKILL.md named already, is not named again. `agent` is
   * the page's agent. A Claude Code page counts the skill you loaded by typing its slash command (your message's
   * `skill`, view-model.js userSkill), its Skill calls (the skill without a leading "/", its SKILL.md the one the
   * program loaded, `skillFile`), its Read calls of a skill's SKILL.md (claudeSkillRead) and those of the subagents its
   * calls started, as its folded rows count a subagent's calls with the turn's; an OpenCode page its skill tool's calls
   * (the skill and the file its result names, `display.skill`, else the skill its input names); a Codex page each read
   * of a skill's own SKILL.md (codexSkillOf), named by the skill's folder; an Antigravity page each read of one
   * (agySkillRead). A call that failed or still runs read none.
   */
  function turnSkills(items, agent) {
    const out = [];
    const add = (name, file) => {
      const n = String(name || '').trim();
      if (!n || (file && out.some((x) => x.file === file && x.name !== n))) return;
      const had = out.find((x) => x.name === n);
      if (!had) out.push({ name: n, file: file || '' });
      else if (!had.file && file) had.file = file;
    };
    const string = (v) => (typeof v === 'string' ? v : '');
    const readSkill = (p) => { const r = claudeSkillRead(p); if (r) add(r.name, r.file); };
    for (const it of Array.isArray(items) ? items : []) {
      if (agent === 'Claude Code' && it && it.kind === 'user' && it.skill && typeof it.skill === 'object') { add(string(it.skill.name), string(it.skill.file)); continue; }
      if (!it || it.kind !== 'tool' || it.state !== 'done') continue;
      if (agent === 'Claude Code') {
        if (it.name === 'Skill') add(string(inputOf(it).skill).trim().replace(/^\//, ''), string(it.skillFile));
        if (it.name === 'Read') readSkill(string(inputOf(it).file_path));
        const steps = it.child && Array.isArray(it.child.entries) ? it.child.entries : [];
        for (const e of steps) {
          if (!e || e.kind !== 'tool' || e.state !== 'done') continue;
          if (e.name === 'Skill' && e.head) add(string(e.head.skill).trim().replace(/^\//, ''), '');
          if (e.name === 'Read') readSkill(string(e.path) || (e.head ? string(e.head.file_path) : ''));
        }
      } else if (agent === 'OpenCode') {
        const loaded = it.display && it.display.skill && typeof it.display.skill === 'object' ? it.display.skill : null;
        if (loaded) add(string(loaded.name), string(loaded.file));
        else if (it.name === 'skill') { const i = inputOf(it); add(string(i.name) || string(i.id), ''); }
      } else if (agent === 'Codex') {
        const cwd = commandCwd(it.input);
        for (const a of Array.isArray(it.actions) ? it.actions : []) {
          if (!a || a.type !== 'read') continue;
          const skill = codexSkillOf(a.path || a.name, cwd);
          if (skill && skill.definition) add(skill.id, wholePath(a.path || a.name, cwd));
        }
      } else if (agent === 'Antigravity') {
        const read = agySkillRead(it);
        if (read) add(read.skill, wholePath(read.path, ''));
      }
    }
    return out;
  }

  /* The name and summary a call's row shows in Codex's words, or null for the call's own: a command Codex read as
     reading, listing or searching files says so (Read report.py, Searched for total in src, Listed src; one that did
     more than one kind of these, Explored with each), a read of a skill's SKILL.md by the skill (Read Vscode Plus
     Plugins Workflow skill, codexSkillRead), and an MCP call names its server by its title and the tool by what Codex
     says it is doing or did, else by its title or its name. */
  const VERBS = Object.freeze({ read: 'Read', search: 'Searched', listFiles: 'Listed' });
  function actionWords(a, cwd) {
    if (a.type === 'read') { const skill = codexSkillRead(a, cwd); return skill ? `${skill.name} skill` : a.path || a.name || ''; }
    if (a.type === 'search') return [a.query ? `for ${a.query}` : '', a.path ? `in ${a.path}` : ''].filter(Boolean).join(' ');
    return a.path || 'files';
  }
  /* The folder a Codex command ran in, from its input. */
  function commandCwd(input) {
    try {
      const v = typeof input === 'string' && input.trim() ? JSON.parse(input) : input;
      return v && typeof v === 'object' && typeof v.cwd === 'string' ? v.cwd : '';
    } catch (_) { return ''; }
  }
  function callHead(item) {
    const it = item && typeof item === 'object' ? item : {};
    const m = it.mcp;
    if (m && typeof m === 'object' && m.serverTitle) {
      const said = it.state === 'running' ? m.invoking : it.state === 'done' ? m.invoked : '';
      return { name: String(m.serverTitle), summary: String(said || m.toolTitle || m.tool || '') };
    }
    const acts = Array.isArray(it.actions) ? it.actions.filter((a) => a && VERBS[a.type]) : [];
    if (!acts.length || acts.length !== it.actions.length) return null;
    const cwd = commandCwd(it.input);
    const words = (a) => actionWords(a, cwd);
    if (acts.every((a) => a.type === acts[0].type)) return { name: VERBS[acts[0].type], summary: acts.map(words).filter(Boolean).join(', ') };
    return { name: 'Explored', summary: acts.map((a) => `${VERBS[a.type].toLowerCase()} ${words(a)}`.trim()).join(', ') };
  }

  /* A Claude Code call of the editor's getDiagnostics tool (mcp__claude-vscode__getDiagnostics, as Claude Code's panel
     and this extension name it, or mcp__ide__getDiagnostics, as a terminal's claude connected to VS Code names it),
     read for its row as that panel draws it:
     { head: { name, summary, about }, label, rows, more }, or null for any other call. The head is the server's name
     with "MCP", then "get diagnostics", which the page sets after a dot, and `about` the file asked about, which the
     page writes after them in a part of its own (claude-call-heads.js); a head asked about no file has no `about`. Once the call is done and
     its result is the tool's JSON, `label` is "No problems reported" for a file or a whole editor without any, else the
     count, and `rows` the problems at most PROBLEMS_SHOWN: { line, column, severity, message, source } after a { file }
     row for each file other than the one asked about; `more` is how many are left out. `none` is whether the label is
     "No problems reported", which the page draws as a link at the end of a row with nothing under it. */
  const DIAGNOSTICS = /^mcp__(ide|claude-vscode)__getDiagnostics$/;
  /* A server's name as Claude Code's panel writes it on a row: the first letter of each part between underscores in
     capitals, so the editor server this extension gives the program, `claude-vscode`, is "Claude-vscode". */
  const SERVER_NAMES = Object.freeze({ ide: 'Ide', 'claude-vscode': 'Claude-vscode' });
  const SEVERITY_WORDS = new Set(['Error', 'Warning', 'Information', 'Hint']);
  const PROBLEMS_SHOWN = 60;
  const pathOfUri = (u) => {
    const s = String(u || '');
    if (!/^file:\/\//i.test(s)) return s;
    try { return decodeURIComponent(s.replace(/^file:\/\/(localhost)?/i, '')).replace(/^\/([A-Za-z]:)/, '$1'); } catch (_) { return s; }
  };
  function diagnosticsView(item) {
    const it = item && typeof item === 'object' ? item : {};
    const m = DIAGNOSTICS.exec(String(it.name || ''));
    if (!m) return null;
    let input = {};
    try { input = typeof it.input === 'string' && it.input.trim() ? JSON.parse(it.input) : (it.input && typeof it.input === 'object' ? it.input : {}); } catch (_) { input = {}; }
    if (!input || typeof input !== 'object' || Array.isArray(input)) input = {};
    const asked = typeof input.uri === 'string' ? pathOfUri(input.uri) : '';
    const head = { name: `${SERVER_NAMES[m[1]]} MCP`, summary: 'get diagnostics' };
    const view = { head: asked ? { ...head, about: asked } : head, label: '', rows: [], more: 0, none: false };
    if (it.state !== 'done') return view;
    let files = null;
    try { files = JSON.parse(String(it.result || '')); } catch (_) { files = null; }
    if (!Array.isArray(files) || !files.every((f) => f && typeof f.uri === 'string' && Array.isArray(f.diagnostics))) return view;
    const all = [];
    for (const f of files) {
      const where = pathOfUri(f.uri);
      const shown = f.diagnostics.filter((d) => d && typeof d.message === 'string' && d.range && d.range.start);
      if (shown.length && where !== asked) all.push({ file: where });
      for (const d of shown) {
        all.push({ line: (Number(d.range.start.line) || 0) + 1, column: (Number(d.range.start.character) || 0) + 1,
          severity: SEVERITY_WORDS.has(d.severity) ? d.severity : 'Error', message: d.message,
          source: [d.source, d.code].filter((x) => x !== undefined && x !== null && x !== '').join(' ') });
      }
    }
    const count = all.filter((r) => !r.file).length;
    const onlyUri = Object.keys(input).every((k) => k === 'uri');
    view.none = !count && onlyUri;
    view.label = view.none ? 'No problems reported' : `${count} problem${count === 1 ? '' : 's'}`;
    view.rows = all.slice(0, PROBLEMS_SHOWN);
    view.more = all.length - view.rows.length;
    return view;
  }

  /* The hover of an effort an environment variable fixes (the option's fixedBy, CLAUDE_CODE_EFFORT_LEVEL from the
     Claude Code engine), or '' for one picked on the page. */
  function effortFixedNote(by) {
    const name = typeof by === 'string' ? by.trim() : '';
    return name ? `Set by ${name}: every turn runs at this effort. Remove the variable to pick one here.` : '';
  }

  /* The image a call looked at, which its row shows small: Codex's image view is a read call on an image file. */
  const VIEWED = /\.(?:png|jpe?g|gif|webp|svg)$/i;
  function viewedImage(agent, name, file) {
    if (!VIEWING_AGENTS.has(String(agent || '')) || String(name || '') !== 'read') return '';
    const p = file && typeof file.path === 'string' ? file.path : '';
    return p && VIEWED.test(p) && (/^(?:\/|[A-Za-z]:[\\/]|file:\/\/)/.test(p)) ? p : '';
  }

  /* The image a call made, by the path its result gives first: Codex's image generation saves the image and names its
     path ('' for any other call, one still running or failed, or a result that names no image file). */
  const IMAGE_FILE = /^(?:\/|[A-Za-z]:[\\/]|file:\/\/).+\.(?:png|jpe?g|gif|webp)$/i;
  function generatedImage(name, state, result, display) {
    if (String(name || '') !== 'imageGeneration' || state !== 'done') return '';
    /* The image as Codex gives it (toolResult.display.image): its inline data, or the file it saved. */
    const shown = display && typeof display === 'object' && display.image && typeof display.image === 'object' ? display.image : null;
    if (shown && typeof shown.url === 'string' && /^data:image\/(?:png|jpeg|gif|webp)[;,]/i.test(shown.url)) return shown.url;
    if (shown && typeof shown.path === 'string' && IMAGE_FILE.test(shown.path)) return shown.path;
    const first = String(result || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
    return IMAGE_FILE.test(first) ? first : '';
  }
  /* Why an image Codex was to make is not there, as the engine words it after the file it was to be saved to, the
     words of Codex's own page (src/engines/codex/items.js imageFailureOf), or '' for any other call. */
  function imageFailure(name, state, result) {
    if (String(name || '') !== 'imageGeneration' || state !== 'error') return '';
    const lines = String(result || '').split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1 && IMAGE_FILE.test(lines[0])) lines.shift();
    return lines[0] || 'Image generation failed';
  }

  return { otherHead, otherMarkdown, otherOpens, otherHasBody, otherText, otherDetail, forkedLine, cwdNotice, hookStats, hookWarnings, changesCard, FILES_SHOWN, choicesOf, choiceWords, asideLine, failedCode, callHead, codexSkillOf, codexSkillName, codexSkillRead, agySkillOf, agySkillRow, agySkillRead, turnSkills, wholePath, diagnosticsView, effortFixedNote, viewedImage, generatedImage, imageFailure, otherStyle, planHead, reviewLine, MAX_CHOICES, PROBLEMS_SHOWN, blockedPrompt, mcpHead, mcpAbout, mcpAsk };
}));
