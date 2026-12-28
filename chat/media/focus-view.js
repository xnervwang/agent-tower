// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view's words and rows, on every agent's page. The page loads it as window.FocusView before chat.js; the tests
 * require it.
 *
 * Focus view puts one row in place of each run of calls it hides, worded as the Claude Code panel words its folded row:
 * while a call runs, what it does ("Running a command…"), and the number of calls once there is more than that one;
 * while the model thinks between two calls, "Thinking…" and the number of calls; once neither, what they did ("Read 2
 * files, ran a command" and the lines an edit added and removed, "Started a command" for one still running in the
 * background), then how many failed, were blocked by auto mode, were declined or were stopped. A turn with text between
 * its calls has one such row for each run. A click shows the run's calls under it, and a Collapse row after them folds
 * them again. While a call that can move to the background runs, a Run in background button stays under the row, as the
 * panel keeps one there; when a move did not happen, the reason is written above the button.
 *
 * The working line's right end says which call runs and since when (clockWords), and the Focus button says what is on
 * screen and what a click does (buttonLabel).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FocusView = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* What a call did, as the panel names it: the verb once done (`did`), while it runs (`does`) and when it did not get
     through (`tried`), what it worked on, one and many, and its place in the row (`rank`, lowest first). */
  const KINDS = Object.freeze({
    read: { did: 'read', does: 'Reading', tried: 'tried to read', one: 'a file', many: 'files', rank: 3 },
    code: { did: 'searched', does: 'Searching', one: 'code', rank: 5 },
    web: { did: 'searched', does: 'Searching', one: 'the web', rank: 6 },
    fetch: { did: 'fetched', does: 'Fetching', tried: 'tried to fetch', one: 'a page', many: 'pages', rank: 7 },
    command: { did: 'ran', does: 'Running', tried: 'tried to run', one: 'a command', many: 'commands', rank: 2 },
    agent: { did: 'ran', does: 'Running', one: 'an agent', many: 'agents', rank: 4 },
    question: { did: 'asked', one: 'a question', many: 'questions', rank: 9 },
    planMode: { did: 'entered', does: 'Entering', one: 'plan mode', rank: 10 },
    plan: { did: 'proposed', does: 'Proposing', one: 'a plan', rank: 8 },
    tool: { did: 'used', one: 'a tool', many: 'tools', rank: Infinity },
    created: { did: 'created', one: 'a file', many: 'files', rank: 1 },
    edited: { did: 'edited', does: 'Editing', tried: 'tried to edit', one: 'a file', many: 'files', rank: 0 },
    changed: { did: 'changed', one: 'a file', many: 'files', rank: 0 },
  });
  /* The order the kinds are written in. */
  const ORDER = Object.freeze(['read', 'code', 'web', 'fetch', 'command', 'agent', 'question', 'planMode', 'plan', 'tool', 'created', 'edited', 'changed']);
  /* At most this many kinds are named; past it the rest are counted as tools used. */
  const KINDS_NAMED = 4;
  /* The kinds whose calls go on in the background after their call ends: a command and an agent, which the row says
     were started while every one of them still runs there. */
  const GOES_ON = new Set(['command', 'agent']);
  /* Why Run in background did not move the calls, as the panel says it over the button, by the engine's answer
     (src/engines/contract.js runInBackground); only after 'failed' is the button there again. */
  const NOT_MOVED = Object.freeze({
    notFound: 'Couldn\u2019t move this to the background. It may have just finished or already be running in the background.',
    disabled: 'Moving to the background is turned off for this session.',
    failed: 'Couldn\u2019t move this to the background. Try again.',
  });
  /* Hands the keyboard's focus from `from`, a Run in background button or a Collapse row about to go, to `to`, without
     scrolling, when `from` holds it and the window has it, as the Claude Code panel moves it on once its button goes;
     Focus view hands it to the turn's row and a call's card to its head (media/chat.js). */
  function handFocus(doc, from, to) {
    if (!doc || !from || doc.activeElement !== from) return;
    if (typeof doc.hasFocus === 'function' && !doc.hasFocus()) return;
    if (to && typeof to.focus === 'function') to.focus({ preventScroll: true });
  }
  const SHELLS = /^(bash|shell|exec_command|local_shell|run_terminal_cmd|terminal|command|exec|powershell)$/i;
  const NAMES = Object.freeze({
    read: 'read', readcoalesced: 'read', view: 'read', notebookread: 'read',
    grep: 'code', glob: 'code', list: 'code', ls: 'code', codesearch: 'code',
    websearch: 'web', web_search: 'web',
    webfetch: 'fetch', web_fetch: 'fetch', fetch: 'fetch',
    agent: 'agent', task: 'agent',
    askuserquestion: 'question', question: 'question',
    enterplanmode: 'planMode', exitplanmode: 'plan',
    edit: 'edited', multiedit: 'edited', notebookedit: 'edited', apply_patch: 'edited', patch: 'edited', write: 'edited',
  });
  const TODOS = /^todo_?write$/i;
  const WRITES = /^write$/i;
  /* The file Claude Code keeps a plan in: writing it is not an edit the row counts. */
  const PLAN_FILE = /[\\/]\.claude[\\/]plans[\\/][^\\/]+\.md$/;
  /* How the words begin that Claude Code writes as a call's error when the user refused it: a failure the row counts,
     but not one of the run's own, as the panel tells them apart. So too a question's or a plan's error (the words a
     plan sent back to planning gets), unless it is the program's own error for the call (OWN_ERROR). */
  const REFUSAL = /^The user doesn't want to proceed with this tool use\./;
  const ASKS_USER = /^(askuserquestion|exitplanmode)$/i;
  const OWN_ERROR = /^<tool_use_error>/;

  const str = (v) => (typeof v === 'string' ? v : '');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);
  const counted = (n) => n.toLocaleString('en-US');

  /* The kind of call `it` is (a key of KINDS), or '' for one the row leaves out: a todo list's. A command Codex read as
     reading files is a read, and one it read as searching or listing them a search. */
  function kindOf(it) {
    const name = str(it && it.name);
    if (TODOS.test(name)) return '';
    if (SHELLS.test(name)) {
      const acts = Array.isArray(it.actions) ? it.actions : [];
      if (acts.length && acts.every((a) => a && a.type === 'read')) return 'read';
      if (acts.length && acts.every((a) => a && (a.type === 'search' || a.type === 'listFiles'))) return 'code';
      return 'command';
    }
    return NAMES[name.toLowerCase()] || 'tool';
  }
  /* What a call of kind `kind` worked on, which the row counts once however many calls worked on it: a file, a page,
     each question of a call that asks several (`questionCount`, src/ui/view-model.js), as the panel counts them, or
     else the call itself. */
  function targetsOf(it, kind) {
    if (kind === 'question' && Number.isInteger(it.questionCount) && it.questionCount > 1) return Array.from({ length: it.questionCount }, (_, i) => `${it.id}:${i}`);
    const k = KINDS[kind];
    if (k && k.one === 'a file') {
      if (kind === 'read' && Array.isArray(it.actions) && it.actions.length) return it.actions.map((a, i) => str(a.path) || `${it.id}:${i}`);
      const p = (it.file && str(it.file.path)) || (it.change && str(it.change.path));
      if (p) return [p];
    }
    if (kind === 'fetch') {
      try {
        const v = JSON.parse(str(it.input) || '{}');
        if (v && typeof v.url === 'string' && v.url) return [v.url];
      } catch (_) { /* not JSON */ }
    }
    return [String(it.id)];
  }
  /* An MCP tool's name as the panel writes it, the tool then its server: "search (Docs Server)". */
  function mcpName(it) {
    const m = it && it.mcp;
    if (m && (m.tool || m.toolTitle)) return `${m.toolTitle || m.tool}${m.serverTitle || m.server ? ` (${m.serverTitle || m.server})` : ''}`;
    const parts = /^mcp__([^_]+(?:_[^_]+)*?)__(.+)$/.exec(str(it && it.name));
    if (!parts) return '';
    const server = parts[1].split('_').map((w) => cap(w)).join(' ');
    return `${parts[2]} (${server})`;
  }
  /* A tool's own name as a phrase: words run together in its name are split ("TaskCreate" is "Task create"). */
  function toolPhrase(it) {
    const m = mcpName(it);
    if (m) return m;
    const name = str(it && it.name) || 'tool';
    if (!/^[A-Z][a-z]+(?:[A-Z][a-z]*)+$/.test(name)) return name;
    return cap(name.split(/(?=[A-Z])/).map((w) => w.toLowerCase()).join(' '));
  }
  /* What a running call does, in the panel's words: "Running a command…", "Reading a file…", "Writing a file…",
     "Update todos…", "Running Skill…". */
  function liveWords(it) {
    const name = str(it && it.name);
    if (TODOS.test(name)) return 'Update todos…';
    if (WRITES.test(name)) return 'Writing a file…';
    const kind = kindOf(it);
    const k = KINDS[kind];
    if (k && k.does) return `${k.does} ${k.one}…`;
    return `Running ${toolPhrase(it)}…`;
  }

  /* The outcome of a call that ended: '' when it succeeded, else 'failed', 'blocked', 'declined' or 'stopped'.
     `declined(it)` says whether you declined it, `blocked(it)` whether auto mode refused it. */
  function outcome(it, declined, blocked) {
    if (it.state === 'aborted' || it.outcome === 'interrupted') return 'stopped';
    if (it.outcome === 'declined' || (declined && declined(it))) return 'declined';
    if (it.state === 'error' && blocked && blocked(it)) return 'blocked';
    if (it.state === 'error') return 'failed';
    return '';
  }
  /* The ended calls' failures, refusals, declines and stops, as [count, word] in the panel's order, leaving out
     those with none. */
  function statesOf(calls, declined, blocked) {
    const n = { failed: 0, blocked: 0, declined: 0, stopped: 0 };
    for (const it of calls) {
      if (it.state === 'running') continue;
      const o = outcome(it, declined, blocked) || (it.backgroundOutcome === 'stopped' ? 'stopped' : '');
      if (o) n[o] += 1;
    }
    return ['failed', 'blocked', 'declined', 'stopped'].filter((w) => n[w] > 0).map((w) => [n[w], w]);
  }
  /* The lines `change` adds and removes, or null when it does not say. */
  function linesOf(change) {
    if (!change || typeof change !== 'object') return null;
    const count = (k) => (Array.isArray(change.rows) ? change.rows.filter((r) => r && r.k === k).length : 0);
    const added = Number.isInteger(change.added) ? change.added : count('+');
    const removed = Number.isInteger(change.removed) ? change.removed : count('-');
    return { added, removed };
  }
  /* The lines an edit added and removed as a screen reader hears them. */
  const spokenLines = ({ added, removed }) => `${counted(added)} ${plural(added, 'line')} added, ${counted(removed)} removed`;

  /*
   * What a turn's ended calls did, as the panel words its folded row: { parts, lines }, `parts` the phrases in order,
   * the first capitalised ("Read 2 files", "ran a command"), `lines` the lines its edits added and removed, or null
   * when no edit says. Each kind counts what it worked on: two reads of one file read a file. A call that did not get
   * through is a try ("tried to run a command") where the kind has one, and is left out where it has not; a command
   * that ran and failed with an exit code ran. Past four kinds, the three first in rank are named and the rest counted
   * as tools used. null when none of the calls says anything, for the count of calls in its place.
   *
   * `opts.declined(it)` says whether you declined a call, `opts.blocked(it)` whether auto mode refused it (a refused
   * call still counts as tried), `opts.exitCode(it)` whether a failed command gave an exit code, `opts.goOn` the ids of
   * the calls whose command or agent still runs in the background: a kind of those whose every call does was started,
   * not done ("Started a command"). With `opts.stopsUnsaid` a call stopped while it ran says nothing of what it did, as
   * the Claude Code panel leaves it to the row's count ("1 tool call · 1 stopped").
   */
  function foldWords(calls, opts = {}) {
    const did = new Map();
    const tried = new Map();
    let lines = { added: 0, removed: 0 };
    let anyLines = false;
    for (const it of calls || []) {
      if (!it || it.state === 'running') continue;
      let kind = kindOf(it);
      if (!kind) continue;
      if (kind === 'edited' && PLAN_FILE.test((it.file && str(it.file.path)) || '')) continue;
      if (kind === 'agent') lines = null;
      const o = outcome(it, opts.declined, opts.blocked);
      if (o === 'stopped' && opts.stopsUnsaid === true) continue;
      const notFetched = kind === 'fetch' && it.fetched === false;
      const through = o === '' ? !notFetched
        : o === 'failed' && kind === 'command' ? !!(opts.exitCode && opts.exitCode(it))
          : o === 'declined' && (kind === 'question' || kind === 'plan');
      const targets = targetsOf(it, kind);
      if (!through) {
        const t = tried.get(kind) || new Set();
        tried.set(kind, t);
        targets.forEach((x) => t.add(x));
        continue;
      }
      /* A write that made its file, and a later change to a file the turn made, are a file created; a file edited
         before stays edited. Claude Code's result says it created the file; OpenCode's says nothing of it, and its
         engine marks the result instead (src/opencode/mapper.js, display.created). */
      if (kind === 'edited') {
        const has = (k) => did.has(k) && did.get(k).targets.has(targets[0]);
        const marked = !!it.display && typeof it.display === 'object' && it.display.created === true;
        const made = WRITES.test(str(it.name)) && (marked || /\bcreated\b/i.test(str(it.result)));
        if ((made || has('created')) && !has('edited')) kind = 'created';
      }
      const d = did.get(kind) || { targets: new Set(), tools: new Set() };
      did.set(kind, d);
      targets.forEach((x) => d.targets.add(x));
      d.tools.add(str(it.name));
      if (kind === 'edited' || kind === 'created') {
        const l = linesOf(it.change);
        if (lines && l) { lines = { added: lines.added + l.added, removed: lines.removed + l.removed }; anyLines = true; }
      }
    }
    if (did.has('created')) tried.delete('edited');
    const listed = (k) => did.has(k) || (!!KINDS[k].tried && tried.has(k));
    const files = ['created', 'edited'].filter((k) => did.has(k));
    if (files.length > 1 && ORDER.filter(listed).length > KINDS_NAMED) {
      const all = new Set(files.flatMap((k) => [...did.get(k).targets]));
      did.delete('created');
      did.delete('edited');
      tried.delete('edited');
      did.set('changed', { targets: all, tools: new Set() });
    }
    const ranked = ORDER.filter((k) => k !== 'tool' && listed(k)).sort((a, b) => KINDS[a].rank - KINDS[b].rank);
    const shown = ORDER.filter(listed).filter((k, i, all) => all.length <= KINDS_NAMED || did.has(k) || ranked.indexOf(k) < KINDS_NAMED - 1);
    const named = ranked.filter((k) => shown.includes(k)).slice(0, shown.length > KINDS_NAMED ? KINDS_NAMED - 1 : undefined);
    const others = shown.filter((k) => !named.includes(k)).reduce((n, k) => n + (did.has(k) ? did.get(k).tools.size : 0), 0);
    const goOn = opts.goOn instanceof Set ? opts.goOn : null;
    const parts = ORDER.flatMap((k) => {
      const g = KINDS[k];
      const v = did.has(k) ? did.get(k).targets.size : 0;
      const x = k === 'tool' ? others : named.includes(k) ? v || (tried.has(k) ? tried.get(k).size : 0) : 0;
      if (!x) return [];
      const started = !!goOn && GOES_ON.has(k) && v > 0 && [...did.get(k).targets].every((t) => goOn.has(t));
      return [`${k === 'tool' || v ? (started ? 'started' : g.did) : g.tried} ${x > 1 && g.many ? `${counted(x)} ${g.many}` : g.one}`];
    });
    if (!parts.length) return null;
    const l = lines && anyLines && (lines.added || lines.removed) ? { ...lines, spoken: spokenLines(lines) } : null;
    return { parts: parts.map((p, i) => (i === 0 ? cap(p) : p)), lines: l };
  }

  /*
   * The row's words for run `calls` (the conversation's own calls), in parts. `opts.sub`, optional, holds the calls of
   * the subagents the run's calls started (a Claude Code page's, { id, name, state, outcome, at }),
   * which the Claude Code panel counts with the run's own, failed, stopped and running too, and whose call running last
   * it names; what the run did (`words`) counts only the run's own calls. With `opts.says` false the row does not say
   * what they did yet and has their count in its place, as the panel writes a fold that has not settled
   * (media/focus-folds.js words).
   *   live    what the call running now does ("Running a command…", "Waiting for permission…"), "Thinking…" with none
   *           running while `opts.thinking` says the model thinks, or '';
   *   rest    after `live`, the number of calls and how many failed, once there is more than the one call running, and
   *           with "Thinking…" always;
   *   words   with none running, what they did (foldWords), or null;
   *   lines   the lines its edits added and removed, or null;
   *   states  [count, word] of the calls that failed, were blocked, declined or stopped, each written after the words with
   *           " · ": the word alone when the run is that one call, else the count and the word;
   *   count   the number of calls, the row's words when there are no others;
   *   state   'running', 'error' or 'done', for the row's dot, and `waiting` while the call waits for you; with
   *           `opts.warns`, as the Claude Code panel's new look draws the dot of a folded row: 'error' only for a
   *           failure of the run's own, not one the user's answer wrote (REFUSAL, ASKS_USER: a plan sent back); 'warning' with
   *           none such for a run with a call blocked or such a refused failure; 'declined', drawn as a ring, for one
   *           whose only misses are calls declined or stopped; `softFail` then while every failure counted is such a
   *           refused one, whose count is not in the failure colour; `goesOn` while a command it started still runs in
   *           the background (`opts.goOn`), for a dot drawn as a ring;
   *   collapse the Collapse row's name for a screen reader;
   *   text    the whole row as one string.
   */
  function lineWords(calls, opts = {}) {
    const list = (calls || []).filter(Boolean);
    const sub = Array.isArray(opts.sub) ? opts.sub.filter(Boolean) : [];
    const all = sub.length ? [...list, ...sub] : list;
    const n = all.length;
    const count = `${counted(n)} ${plural(n, 'tool call')}`;
    const states = statesOf(all, opts.declined, opts.blocked);
    const running = all.filter((it) => it.state === 'running');
    const failed = states.some(([, w]) => w === 'failed');
    const has = (word) => states.some(([, w]) => w === word);
    /* The panel's dot (its dot(): a failure of the run's own red, else the warning colour for a call refused, else a
       ring for calls declined or stopped): a failure the user's refusal wrote is no failure of the run's. */
    const ownFail = failed && all.some((it) => it.state !== 'running' && outcome(it, opts.declined, opts.blocked) === 'failed'
      && (!ASKS_USER.test(str(it.name)) || OWN_ERROR.test(str(it.result))) && !REFUSAL.test(str(it.result)));
    const warns = opts.warns === true;
    const softFail = warns && failed && !ownFail;
    const state = running.length ? 'running'
      : !warns ? (failed ? 'error' : 'done')
        : ownFail ? 'error' : has('blocked') || softFail ? 'warning' : states.length ? 'declined' : 'done';
    const statesText = (sep, alone) => states.map(([a, w]) => `${sep}${alone && n === 1 && a === 1 ? w : `${counted(a)} ${w}`}`).join('');
    if (running.length) {
      const now = running.reduce((a, b) => (Number(b.at) >= Number(a.at) ? b : a));
      const waiting = running.some((it) => it.permissionItem);
      const live = waiting ? (running.length === 1 && kindOf(running[0]) === 'plan' ? 'Waiting for your review…' : 'Waiting for permission…')
        : kindOf(now) === 'question' ? 'Waiting for your answer…' : liveWords(now);
      const rest = n === 1 && !states.length ? '' : `${count}${statesText(' · ', false)}`;
      return { live, rest, words: null, lines: null, states, softFail, count, state, waiting: live.startsWith('Waiting'), goesOn: false, collapse: `Collapse ${count}${statesText(' · ', false)}`, text: rest ? `${live} ${rest}` : live };
    }
    /* The model thinks between two calls: the count follows, as the panel writes it while it thinks. */
    if (opts.thinking === true && n) {
      const rest = `${count}${statesText(' · ', false)}`;
      return { live: 'Thinking…', rest, words: null, lines: null, states, softFail, count, state: 'running', waiting: false, goesOn: false, collapse: `Collapse ${rest}`, text: `Thinking… ${rest}` };
    }
    const goesOn = opts.goOn instanceof Set && list.some((it) => kindOf(it) === 'command' && opts.goOn.has(String(it.id)));
    const fw = opts.says === false ? null : foldWords(list, opts);
    if (!fw) {
      const text = `${count}${statesText(' · ', false)}`;
      return { live: '', rest: '', words: null, lines: null, states, softFail, count, state, waiting: false, goesOn, collapse: `Collapse ${text}`, text };
    }
    const said = fw.parts.join(', ');
    const lineText = fw.lines ? `${fw.lines.added ? ` +${counted(fw.lines.added)}` : ''}${fw.lines.removed ? ` \u2212${counted(fw.lines.removed)}` : ''}` : '';
    const spoken = [fw.parts.join(', '), ...(fw.lines ? [fw.lines.spoken] : [])].join(', ').toLowerCase();
    return { live: '', rest: '', words: fw.parts, lines: fw.lines, states, softFail, count, state, waiting: false, goesOn,
      collapse: `Collapse ${spoken}${statesText(' · ', true)}`, text: `${said}${lineText}${statesText(' · ', true)}` };
  }

  /*
   * The working line's right end in Focus view: the call running, or how many, how long and since when; else the last
   * call and how long ago it ended; else that the turn has made none yet. { long, short }: the short for a line with no
   * room for the long. `calls` are the turn's own calls, `turnAt` when your message went, `dur` writes a span of
   * milliseconds, `clock` a time of day, `nameOf` a call's name.
   */
  function clockWords(calls, turnAt, now, dur, clock, nameOf = (it) => str(it.name) || 'tool') {
    const list = (calls || []).filter((it) => it && Number(it.at) > 0);
    const ago = (t) => dur(Math.max(0, now - t)) || '0s';
    const open = list.filter((it) => it.state === 'running');
    if (open.length) {
      const from = Math.min(...open.map((it) => Number(it.at)));
      const what = open.length > 1 ? `${open.length} tools` : nameOf(open[0]);
      return { long: `${what} running for ${ago(from)} (since ${clock(from)})`, short: `${what} ${ago(from)}` };
    }
    if (list.length) {
      const latest = list.reduce((a, b) => (Number(b.at) >= Number(a.at) ? b : a));
      const last = Math.max(...list.map((it) => Math.max(Number(it.at) || 0, Number(it.doneAt) || 0)));
      return { long: `last tool ${nameOf(latest)} finished ${ago(last)} ago (${clock(last)})`, short: `last tool ${ago(last)} ago` };
    }
    return { long: `no tool call yet this turn${turnAt > 0 ? ` (${ago(turnAt)} since your message)` : ''}`, short: 'no tool yet' };
  }

  /* The Focus button's name and hover: what is on screen, then what a click does. */
  const BUTTON = Object.freeze({
    off: 'Showing thinking and tool calls - click for Focus view: your messages and every reply, tool calls folded',
    on: 'Focus view is on: your messages and every reply, tool calls folded - click to show thinking and tool calls',
    opened: 'Focus view is on, with tool calls you opened - click to fold them again',
  });
  const buttonLabel = (on, opened) => (!on ? BUTTON.off : opened ? BUTTON.opened : BUTTON.on);

  /*
   * The rows Focus view puts in the log for the runs of calls it hides. `doc` makes elements, `entry(id)` gives a row's
   * { el, item } by its item's id, `isOpen(key)` whether the calls of the run under `key` are shown, `toggle(key)`
   * shows or folds them, `post(message)` sends the host a message; `declined`, `blocked` and `exitCode` as foldWords
   * takes them, `warns` as lineWords takes it and `stopsUnsaid` as foldWords does; `thinking(key)` whether the model thinks now on that run's row, and
   * `goOn()` the ids of the calls whose work still runs in the background, as lineWords takes them.
   *
   * place(lines) puts each run's row in front of the run's first row, a Run in background row under it while folded,
   * and a Collapse row after the run's last row while open; lines are the page's focusLines(), by key: { before, last,
   * ids }, `ids` the run's own calls. paint(key) redraws a run's row from its calls as they are now, for a call that
   * changed, and paintAll() every row, for what the turn in progress does that changed. answer(toolId, outcome) takes
   * the host's answer when the row's Run in background was pressed (the engine's 'moved', 'notFound', 'disabled' or
   * 'failed'), which the row then says over its button until its calls change. clear() takes them all out. `refused()`,
   * whether the session has turned moving to the background off (an answer 'disabled' to any call), keeps the Run in
   * background row away while the row has no answer of its own, as the Claude Code panel does; paintAll() once it
   * changes. A Run in background button that goes while it holds the keyboard's focus hands it to the run's row
   * (handFocus), as does a Collapse row that goes once its run folds, and a row place() moves keeps the focus it or its
   * button holds. `under(key)`, optional, names rows of its own that go between a run's row and its Run in background
   * row, folded or open (a Claude Code page's rows of the subagents that run, media/claude-focus-agents.js); place()
   * puts them there and takes out those no run names any more. `subCalls(key)`, optional, gives a run's subagent calls
   * as they are now, which the run's row counts with its own (lineWords `opts.sub`; a Claude Code page's, media/chat.js
   * focusSubCalls). `wordsOf(key, calls, opts)`, optional, gives a run's row its words in lineWords' shape in place of
   * lineWords(calls, opts), or null for lineWords' (a page that folds its thinking with its calls, media/focus-folds.js
   * words); `dot` false in them draws the row with no dot (`no-dot`). `stamp(key, box)`, optional, writes the run's one
   * time line into `box`, a .meta first in its row, each time the row is drawn.
   */
  function rows({ doc, entry, isOpen, toggle, post, declined, blocked, exitCode, warns = false, stopsUnsaid = false, thinking = () => false, goOn = () => null, refused = () => false, under = null, subCalls = null, wordsOf = null, stamp = null }) {
    const byKey = new Map();
    const make = (tag, cls, text) => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const press = (target, fn) => {
      target.addEventListener('click', fn);
      target.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
    };
    function row(key) {
      const r = { run: key, ids: [], before: null, last: null, key: '' };
      r.el = make('div', 'focus-line tl');
      r.el.setAttribute('role', 'button');
      r.el.tabIndex = 0;
      r.label = make('label', 'focus-words');
      r.rest = make('span', 'focus-rest');
      r.chev = make('span', 'chev');
      r.chev.setAttribute('aria-hidden', 'true');
      r.stamp = typeof stamp === 'function' ? make('div', 'meta focus-stamp') : null;
      r.el.append(...(r.stamp ? [r.stamp] : []), r.label, r.rest, r.chev);
      press(r.el, () => toggle(key));
      r.bg = make('div', 'focus-bg tl');
      r.bgNote = make('span', 'focus-bg-note');
      r.bgNote.setAttribute('role', 'status');
      r.bgBtn = make('button', 'focus-bg-btn', 'Run in background');
      r.bgBtn.type = 'button';
      r.bg.append(r.bgNote, r.bgBtn);
      r.bgAnswers = new Map();
      r.bgBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const ids = movable(r).map((it) => it.toolId).filter(Boolean);
        if (!ids.length || waiting(r)) return;
        r.bgFor = ids.join('\n');
        r.bgAnswers = new Map();
        for (const toolId of ids) post({ type: 'runInBackground', toolId, from: 'focus' });
        paintBg(r);
      });
      r.end = make('div', 'focus-end tl');
      r.end.setAttribute('role', 'button');
      r.end.setAttribute('aria-expanded', 'true');
      r.end.tabIndex = 0;
      r.endChev = make('span', 'chev');
      r.endChev.setAttribute('aria-hidden', 'true');
      r.end.append(make('label', 'focus-words', 'Collapse'), r.endChev);
      press(r.end, () => toggle(key));
      return r;
    }
    const calls = (r) => r.ids.map((id) => entry(id)).filter((e) => e && e.item && e.item.kind === 'tool').map((e) => e.item);
    const movable = (r) => calls(r).filter((it) => it.state === 'running' && it.movable === true);
    const asked = (r) => (r.bgFor ? r.bgFor.split('\n') : []);
    /* Whether a click on Run in background still waits for an answer for one of the calls it asked to move. */
    const waiting = (r) => asked(r).some((x) => !r.bgAnswers.has(x));
    /* The Run in background row as the panel draws its own: once every call asked about is answered and none moved,
       the first reason over the button, which stays only after 'failed'; no row once one moved, nor while the
       session refuses to move calls and the row has no reason to give; the button marked as busy, and not pressed
       again, until the answers come. */
    function paintBg(r, can = movable(r)) {
      const ids = asked(r);
      const done = ids.length > 0 && !waiting(r);
      const said = done ? ids.map((x) => r.bgAnswers.get(x)) : [];
      const moved = said.includes('moved');
      const why = done && !moved ? (said.find((o) => NOT_MOVED[o]) || 'failed') : '';
      const note = why ? NOT_MOVED[why] : '';
      if (r.bgNote.textContent !== note) r.bgNote.textContent = note;
      const btnGone = !!why && why !== 'failed';
      const rowGone = isOpen(r.run) || !can.length || moved || (!why && refused());
      if (btnGone || rowGone) handFocus(doc, r.bgBtn, r.el);
      r.bgBtn.hidden = btnGone;
      r.bg.hidden = rowGone;
      if (ids.length && !done) r.bgBtn.setAttribute('aria-disabled', 'true');
      else r.bgBtn.removeAttribute('aria-disabled');
    }
    function paint(r) {
      const list = calls(r);
      const sub = typeof subCalls === 'function' ? subCalls(r.run) : null;
      const o = { declined, blocked, exitCode, warns, stopsUnsaid, thinking: thinking(r.run) === true, goOn: goOn(), sub };
      const w = (typeof wordsOf === 'function' && wordsOf(r.run, list, o)) || lineWords(list, o);
      const open = isOpen(r.run);
      /* `has-subs` while the page puts rows of its own under the row (`under`). */
      const subs = typeof under === 'function' && (under(r.run) || []).length > 0;
      const cls = `focus-line tl state-${w.state}${w.waiting ? ' waiting' : ''}${open ? ' open' : ''}${w.live ? ' live' : ''}${w.goesOn ? ' goes-on' : ''}${subs ? ' has-subs' : ''}${w.dot === false ? ' no-dot' : ''}${r.stamp ? ' stamped' : ''}`;
      if (r.el.className !== cls) r.el.className = cls;
      const key = JSON.stringify([w.live, w.rest, w.words, w.lines, w.states, w.count, !!w.softFail]);
      if (r.key !== key) {
        r.key = key;
        r.label.textContent = '';
        r.label.classList.toggle('focus-live', !!w.live);
        if (w.live) r.label.textContent = w.live;
        else {
          /* A phrase does not break across lines; the row breaks between phrases. */
          r.label.append(doc.createTextNode(w.words ? w.words.map((p) => p.replace(/ /g, '\u00a0')).join(', ') : w.count));
          if (w.lines) {
            const lines = make('i', 'focus-lines');
            lines.setAttribute('role', 'img');
            lines.setAttribute('aria-label', `, ${w.lines.spoken}`);
            if (w.lines.added) lines.append(make('i', 'focus-added', `\u00a0+${counted(w.lines.added)}`));
            if (w.lines.removed) lines.append(make('i', 'focus-removed', `\u00a0\u2212${counted(w.lines.removed)}`));
            r.label.append(lines);
          }
          const alone = !!w.words && list.length + (Array.isArray(sub) ? sub.length : 0) === 1;
          for (const [a, word] of w.states) {
            r.label.append(doc.createTextNode(w.words ? '\u00a0· ' : ' · '));
            r.label.append(make('i', `focus-state ${word}${word === 'failed' && w.softFail ? ' soft' : ''}`, alone && a === 1 ? word : `${counted(a)} ${word}`));
          }
        }
        r.rest.textContent = w.rest;
        r.rest.hidden = !w.rest;
      }
      if (r.stamp) stamp(r.run, r.stamp);
      r.el.setAttribute('aria-expanded', open ? 'true' : 'false');
      r.end.setAttribute('aria-label', w.collapse);
      const endCls = `focus-end tl state-${w.state}`;
      if (r.end.className !== endCls) r.end.className = endCls;
      const can = movable(r);
      const canKey = can.map((it) => it.toolId).join('\n');
      if (r.bgFor && r.bgFor !== canKey) { r.bgFor = ''; r.bgAnswers = new Map(); }
      paintBg(r, can);
    }
    /* The host's answer for one of the calls a click on Run in background asked to move (paintBg). */
    function answer(toolId, outcome) {
      const id = String(toolId || '');
      const r = [...byKey.values()].find((x) => asked(x).includes(id));
      if (!r) return;
      r.bgAnswers.set(id, String(outcome || 'failed'));
      paintBg(r);
    }
    /* The page's own rows that place() last put under each run's row (`under`). */
    const placed = new Map();
    function place(lines) {
      for (const [key, r] of byKey) {
        if (lines.has(key)) continue;
        r.el.remove();
        r.bg.remove();
        r.end.remove();
        byKey.delete(key);
      }
      const wanted = new Map();
      if (typeof under === 'function') for (const key of lines.keys()) wanted.set(key, (under(key) || []).filter(Boolean));
      const kept = new Set([...wanted.values()].flat());
      for (const [key, els] of placed) {
        for (const x of els) if (!kept.has(x)) x.remove();
        if (!wanted.has(key)) placed.delete(key);
      }
      for (const [key, line] of lines) {
        const anchor = entry(line.before);
        if (!anchor || !anchor.el.parentNode) continue;
        let r = byKey.get(key);
        if (!r) { r = row(key); byKey.set(key, r); }
        r.ids = line.ids || [];
        r.before = line.before;
        r.last = line.last;
        paint(r);
        const own = wanted.get(key) || [];
        if (wanted.has(key)) placed.set(key, own);
        keepingFocus(r, () => {
          /* Moved only when out of place: a row taken out and put back loses the keyboard's focus. */
          if (r.bg.nextElementSibling !== anchor.el) anchor.el.before(r.bg);
          let at = r.bg;
          for (let i = own.length - 1; i >= 0; i--) {
            if (at.previousElementSibling !== own[i]) at.before(own[i]);
            at = own[i];
          }
          if (at.previousElementSibling !== r.el) at.before(r.el);
          const last = isOpen(key) ? entry(line.last) : null;
          if (last && last.el.parentNode) { if (last.el.nextElementSibling !== r.end) last.el.after(r.end); } else if (r.end.parentNode) {
            /* The Claude Code panel focuses the folded row once Collapse is pressed. */
            handFocus(doc, r.end, r.el);
            r.end.remove();
          }
        });
      }
    }
    /* Runs `move`, which puts the rows of r in place, and gives the keyboard's focus back to whichever of them held
       it: an element taken out and put back loses the focus, as a run's row does when the row before the run moves.
       Given back without scrolling, as the Claude Code panel's page gives the focus back once it has drawn the log
       again, and only while the window has the focus, so that the editor's is never taken (handFocus). */
    function keepingFocus(r, move) {
      const had = doc.activeElement;
      const ours = !!had && [r.el, r.bg, r.end].some((x) => x.contains(had));
      move();
      if (!ours || doc.activeElement === had || !had.isConnected || typeof had.focus !== 'function') return;
      if (typeof doc.hasFocus === 'function' && !doc.hasFocus()) return;
      had.focus({ preventScroll: true });
    }
    return {
      place,
      answer,
      paint(key) { const r = byKey.get(key); if (r) paint(r); },
      paintAll() { for (const r of byKey.values()) paint(r); },
      clear() {
        for (const r of byKey.values()) { r.el.remove(); r.bg.remove(); r.end.remove(); }
        byKey.clear();
        for (const els of placed.values()) for (const x of els) x.remove();
        placed.clear();
      },
    };
  }

  /* The working line's right end (`box`, holding a long and a short span): the long words where they fit between
     `floor` (the right edge of the line's words, plus room) and the line's right edge `right`, else the short, else
     nothing. */
  function fitClock(box, long, short, floor, right) {
    long.hidden = false;
    short.hidden = false;
    box.hidden = false;
    const widths = [long.offsetWidth, short.offsetWidth];
    const pick = widths.findIndex((w) => right - w >= floor);
    long.hidden = pick !== 0;
    short.hidden = pick !== 1;
    box.hidden = pick < 0;
  }

  return { KINDS, ORDER, GOES_ON, NOT_MOVED, handFocus, kindOf, liveWords, foldWords, lineWords, statesOf, spokenLines, clockWords, BUTTON, buttonLabel, rows, fitClock };
}));
