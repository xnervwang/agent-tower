// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Codex conversation's log reads, as Codex's own page draws it: each call's row in Codex's words (Ran <command>
 * with the shell's wrapper taken off, Running <command> for 3s, Started background terminal with <command>, Searched
 * the web for <query>, Listed files in <folder>, Viewed an image, Created file / Edited file), the command's card with
 * its `$ <command>` line, a turn's work folded under "Worked for 2m 6s" once the turn is over, the calls next to each
 * other under one line that says what they did ("Edited a file, read files, searched the web"), the calls to the same
 * tool of an MCP server one after another under "<tool> · 3 calls", the time between messages over the log ("Yesterday
 * 10:10 PM", "Tue, Nov 10 at 1:45 AM"), and the time under a turn's reply.
 *
 * The first part is logic only, no DOM: the tests require it. The page loads the file as window.CodexTimeline before
 * chat.js, which creates the page part (create) for a Codex page only and calls it as it draws: paintTool after each
 * call's row, paintOther after an other row, paintTimeline after the log's rows change, tick each second.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexTimeline = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* ---------- times ---------- */

  /* A span of milliseconds as Codex's page writes how long a turn worked: whole seconds, rounded down; "0s" under one
     second; "2m 6s", or "2m" on the minute; with hours or days, the units that are not zero ("1h 5s", "2d 3h"). */
  function durationText(ms) {
    const s = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
    if (s < 60) return `${s}s`;
    const d = Math.floor(s / 86400);
    const h = Math.floor(s / 3600) % 24;
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (d > 0 || h > 0) return [d && `${d}d`, h && `${h}h`, m && `${m}m`, sec && `${sec}s`].filter(Boolean).join(' ');
    return sec === 0 ? `${m}m` : `${m}m ${sec}s`;
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  /* The time of day as Codex's page writes it: "1:59 AM", "10:10 PM". */
  function timeOfDay(ms) {
    const d = new Date(ms);
    const h = d.getHours();
    return `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }
  /* Whole calendar days from `at` to `now`, in local time. */
  function daysBetween(at, now) {
    const a = new Date(at);
    const b = new Date(now);
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  }
  /*
   * The words of the line Codex's page puts between messages far apart in time: { day, rest }, the day in front, which
   * the line writes heavier, and the rest. Today and Yesterday with the time ("Yesterday", " 10:10 PM"); the weekday
   * within the week ("Monday", " 9:05 AM"); "Tue, Nov 10" with " at 1:45 AM" after that, and the year after a year.
   */
  function dayParts(at, now) {
    const n = Math.max(0, daysBetween(at, now));
    const d = new Date(at);
    const time = timeOfDay(at);
    if (n <= 1) return { day: n === 0 ? 'Today' : 'Yesterday', rest: ` ${time}` };
    if (n < 7) return { day: WEEKDAYS[d.getDay()], rest: ` ${time}` };
    const day = n <= 365 ? `${WEEKDAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()]} ${d.getDate()}` : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
    return { day, rest: ` at ${time}` };
  }
  /* The time under a turn's reply, as Codex's page writes it: "5:08 AM" today, "Nov 19, 6:03 PM" before, and the year
     after a year. */
  function replyTime(at, now) {
    const n = daysBetween(at, now);
    const d = new Date(at);
    if (n === 0) return timeOfDay(at);
    return `${MONTHS[d.getMonth()]} ${d.getDate()}${n > 365 ? `, ${d.getFullYear()}` : ''}, ${timeOfDay(at)}`;
  }
  /*
   * The messages that get the line over them, as Codex's page picks them: the first of yours when it is over an hour
   * old, and a message of yours over an hour, or a reply over ten minutes, after the reply before it. `items` are the
   * log's items in order; a Map of item id to dayParts' words.
   */
  const HOUR = 3600e3;
  function daySeparators(items, now) {
    const out = new Map();
    let prev = null;
    let sawUser = false;
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || !(it.kind === 'user' || (it.kind === 'text' && it.quiet !== true))) continue;
      const at = Number(it.at);
      if (!Number.isFinite(at) || at <= 0) continue;
      const user = it.kind === 'user';
      const first = user && !sawUser && now - at > HOUR;
      const late = prev && prev.kind === 'text' && at - prev.at > (user ? HOUR : 10 * 60e3);
      if (first || late) out.set(it.id, dayParts(at, now));
      sawUser = sawUser || user;
      prev = { kind: it.kind, at };
    }
    return out;
  }

  /* ---------- a call's row in Codex's words ---------- */

  const SHELLS = /^(bash|shell|exec_command|local_shell|run_terminal_cmd|terminal|command|exec)$/i;
  const isShell = (name) => SHELLS.test(String(name || ''));
  const inputOf = (raw) => {
    if (raw && typeof raw === 'object') return raw;
    try { const v = JSON.parse(String(raw || '')); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; }
  };
  /* A command line without the shell it was handed to: `/bin/bash -lc 'ls -la'` is `ls -la`; one that names no shell is
     left as it is. Codex's own parse (commandActions) is used before this. */
  const WRAPPER = /^\s*(?:(?:\/usr)?\/bin\/)?(?:env\s+)?(?:ba|z|da|k)?sh\s+-l?c\s+([\s\S]+)$/;
  function unwrapShell(command) {
    const s = String(command || '').trim();
    const m = WRAPPER.exec(s);
    if (!m) return s;
    const body = m[1].trim();
    if (/^'[\s\S]*'$/.test(body)) return body.slice(1, -1).replace(/'\\''/g, "'");
    if (/^"[\s\S]*"$/.test(body)) return body.slice(1, -1).replace(/\\(["\\$`])/g, '$1');
    return body;
  }
  /* The command a call ran as Codex's page names it: the commands Codex read out of the line (its input's
     commandActions), joined as Codex's page joins them, else the line without its shell. */
  function shellCommand(raw) {
    const input = inputOf(raw);
    const acts = Array.isArray(input.commandActions) ? input.commandActions.map((a) => (a && typeof a.command === 'string' ? a.command.trim() : '')).filter(Boolean) : [];
    if (acts.length) return acts.join(' && ');
    return unwrapShell(typeof input.command === 'string' ? input.command : Array.isArray(input.command) ? input.command.join(' ') : '');
  }

  /* What Codex read a command as reading, searching or listing ({ name, summary } in Codex's words), or null for one it
     ran as a command. */
  const VERBS = Object.freeze({ read: 'Read', search: 'Searched', listFiles: 'Listed' });
  /* A skill's definition, which Codex's page names by the skill: .../skills/<name>/SKILL.md is "Maintain skill". */
  const SKILL_FILE = /(?:^|[\\/])skills[\\/]([^\\/]+)[\\/]SKILL\.md$/i;
  const skillOf = (p) => { const m = SKILL_FILE.exec(String(p || '')); return m ? `${m[1].replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase())} skill` : ''; };
  /* Codex's own system skill that reads the workspace's internal knowledge, which Codex's page marks apart. */
  const KNOWLEDGE_FILE = /(?:^|[\\/])\.system[\\/]internal-knowledge[\\/]SKILL\.md$/i;
  function exploreWords(actions) {
    const acts = Array.isArray(actions) ? actions.filter((a) => a && VERBS[a.type]) : [];
    if (!acts.length || acts.length !== actions.length) return null;
    const words = (a) => {
      if (a.type === 'read') return skillOf(a.path) || a.path || a.name || 'a file';
      if (a.type === 'listFiles') return a.path ? `files in ${a.path}` : 'files';
      if (a.query) return `for ${a.query}${a.path ? ` in ${a.path}` : ''}`;
      return a.path ? `for files in ${a.path}` : 'for files';
    };
    if (acts.every((a) => a.type === acts[0].type)) return { name: VERBS[acts[0].type], summary: acts.map(words).join(', ') };
    return { name: 'Explored', summary: acts.map((a) => `${VERBS[a.type].toLowerCase()} ${words(a)}`).join(', ') };
  }

  /*
   * The codicons that stand for the icons Codex's page puts before a call's row and a group's line: a command (a
   * terminal), one that was stopped (a filled square), one that fetches a page from the web with curl (a globe), a read
   * (an open book), a skill's definition read (a wrench), Codex's internal knowledge read, a search of files or of the
   * web (a magnifying glass), a listing (a folder), a file change (a pencil), an MCP server's call (its generic
   * grid), a look at an image (a picture) and a sub-agent's call (a robot).
   */
  const ICONS = Object.freeze({ command: 'terminal', stopped: 'debug-stop', webCommand: 'globe', read: 'book', skill: 'tools', knowledge: 'library',
    search: 'search', list: 'folder', edit: 'edit', web: 'search', mcp: 'extensions', image: 'file-media', agent: 'hubot' });
  /* What a command Codex read as reading, searching or listing files is drawn with: the first thing it does, as Codex's
     page draws each of them a row of its own and the first row's icon is the first. */
  function exploreIcon(actions) {
    const a = (Array.isArray(actions) ? actions : []).find((x) => x && VERBS[x.type]);
    if (!a) return ICONS.read;
    if (a.type === 'search') return ICONS.search;
    if (a.type === 'listFiles') return ICONS.list;
    const p = String(a.path || a.name || '');
    return KNOWLEDGE_FILE.test(p) ? ICONS.knowledge : SKILL_FILE.test(p) ? ICONS.skill : ICONS.read;
  }
  /* Whether a command fetches a page from the web, which Codex's page counts as searching the web: curl of an http(s)
     address that is not this machine's, without sending anything (no POST, PUT, PATCH or DELETE, no data, form or
     upload). */
  const SENDS = [/(?:^|\s)(?:-X\s*|--request(?:=|\s+))(?:POST|PUT|PATCH|DELETE)\b/i, /(?:^|\s)(?:--data(?:-[^\s=]+)?|--json|--form|--upload-file)(?:=|\s|$)/, /(?:^|\s)-(?:d|F|T)(?:=|\s|$)/];
  function webCommand(command) {
    const c = String(command || '');
    if (!/^\s*curl(?:\s|$)/.test(c) || SENDS.some((re) => re.test(c))) return false;
    return (c.match(/\bhttps?:\/\/[^\s'"<>]+/gi) || []).some((u) => {
      try { const h = new URL(u).hostname.toLowerCase(); return h !== 'localhost' && !h.startsWith('127.'); } catch (_) { return false; }
    });
  }
  /*
   * A call's row in Codex's words: { name, summary, icon, after? }, the name in front, the rest after it, the codicon
   * that stands for the icon Codex's page puts before the row, and `after`, words that follow the rest however much of
   * it the row cuts off (how long a command has run); null leaves the row as it is. `item` is the log's item,
   * `background` whether the command runs on after its turn as a background terminal, `stopped` whether the user
   * stopped its turn, `now` the time to count a running command's time to.
   */
  function callWords(item, { background = false, stopped = false, now = Date.now() } = {}) {
    const it = item && typeof item === 'object' ? item : {};
    const name = String(it.name || '');
    if (it.mcp && typeof it.mcp === 'object' && it.mcp.serverTitle) return null;
    if (name === 'websearch') {
      const query = String(it.summary || '').trim();
      const verb = it.state === 'running' ? 'Searching the web' : 'Searched the web';
      return { name: verb, summary: query ? `for ${query}` : '', icon: ICONS.web };
    }
    if (name === 'apply_patch') {
      /* The patch Codex applied names each file it adds, updates or deletes (src/engines/codex/mapper.js patchTextOf).
         While it applies, Codex's page says Editing files, whatever the patch does. */
      if (it.state === 'running') return { name: 'Editing files', summary: '', icon: ICONS.edit };
      const patch = String(inputOf(it.input).patchText || '');
      const created = /^\*\*\* Add File:/m.test(patch) && !/^\*\*\* (?:Update|Delete) File:/m.test(patch);
      return { name: created ? 'Created file' : 'Edited file', summary: '', icon: ICONS.edit };
    }
    if (!isShell(name)) return null;
    const explored = exploreWords(it.actions);
    if (explored) return { ...explored, icon: exploreIcon(it.actions) };
    const command = shellCommand(it.input);
    const left = Math.max(0, now - (Number(it.at) || now));
    /* A command stopped part way is drawn with a stop; one that fetches from the web, with a globe. A command still
       running once the user stopped its turn is a background terminal whose end Codex has not confirmed, which Codex's
       page names so, without the command, until it ends. */
    if (it.state === 'aborted') return { name: 'Stopped', summary: command, icon: ICONS.stopped };
    if (it.state === 'running' && stopped) return { name: 'Background terminal status unknown', summary: '', icon: ICONS.stopped };
    const icon = webCommand(command) ? ICONS.webCommand : ICONS.command;
    if (it.state === 'running') {
      if (background) return { name: 'Started background terminal with', summary: command, icon };
      return { name: 'Running', summary: command, icon, after: `for ${durationText(left)}` };
    }
    return { name: 'Ran', summary: command, icon };
  }
  /*
   * The codicon before a call's row as Codex's page draws one, '' for a row it draws without an icon: a command, a
   * web search, a file change and an MCP call as callWords and the MCP grid say; a look at an image with a picture; a
   * sub-agent's call with the robot; an image Codex made only when it could not make it (one it made is the image
   * alone); and none for any other tool, whose call Codex's page draws by its words alone (it gives an icon only to
   * the tools of its own namespace), nor for a sleep or a plan update, which it does not draw.
   */
  function rowIcon(item, words, stopped) {
    const it = item && typeof item === 'object' ? item : {};
    const w = words === undefined ? callWords(it, { stopped: !!(stopped && stopped.has(it.turn)) }) : words;
    if (w) return w.icon;
    if (it.mcp && typeof it.mcp === 'object' && it.mcp.serverTitle) return ICONS.mcp;
    const name = String(it.name || '');
    if (name === 'read') return ICONS.image;
    if (name === 'imageGeneration') return it.state === 'error' ? ICONS.image : '';
    if (name === 'task') return ICONS.agent;
    return '';
  }
  /* The name the working line gives a call still running out of view: Codex's own name for a command. */
  const clockName = (name) => (isShell(name) ? 'exec_command' : String(name || 'tool'));

  /* A reasoning row's title as Codex's page writes it: the summary's own heading (its first bold line), else Thinking. */
  function reasoningTitle(text) {
    const first = String(text || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
    const m = /^\*\*(.+?)\*\*$/.exec(first) || /^#{1,6}\s+(.+)$/.exec(first);
    return m ? m[1].trim() : 'Thinking';
  }

  /* ---------- rows Codex's page does not draw ---------- */

  const isPlanUpdate = (it) => !!it && it.kind === 'tool' && it.name === 'todowrite';
  /* A wait of Codex's clock.sleep tool (Codex's sleep item), which Codex's page leaves out of the log altogether. */
  const isSleep = (it) => !!it && it.kind === 'tool' && it.name === 'sleep';
  /* The reasoning summary a turn still running is on, as Codex's page names it on its working line: the turn's last
     row, while no figures have ended the turn; its id, or ''. A sleep after it, which the page does not list, leaves it
     the last. */
  function liveReasoning(items) {
    const list = Array.isArray(items) ? items.filter((it) => it && it.id) : [];
    const last = [...list].reverse().find((it) => it.turn != null && !isPlanUpdate(it) && !isSleep(it) && !(it.kind === 'other' && it.otherKind === 'reasoning'));
    if (!last || last.kind !== 'reasoning') return '';
    return list.some((it) => it.kind === 'figures' && it.turn === last.turn) ? '' : last.id;
  }
  /*
   * Whether Codex's page draws no row for `it`. It lists neither a plan update (update_plan), a sleep nor a reasoning
   * summary in its log, whatever its settings: its conversation detail mode changes how calls group, not these, and
   * this build shows no plan above the message box either. While a turn runs, the summary it is on gives Codex's working
   * line its words, so that one row stays: `live` is its id (liveReasoning).
   */
  function unshown(it, live = '') {
    if (isPlanUpdate(it) || isSleep(it)) return true;
    return !!it && it.kind === 'reasoning' && it.id !== live;
  }

  /* ---------- a turn's work and the groups of calls ---------- */

  /* Rows of a turn that stay out of its Worked for: what the turn asks or proposes, what it changed, the lines across
     the log, and the notes the user is told of. A compaction is one of the turn's rows, as Codex's page lists it. */
  const KEPT_OTHER = new Set(['plan', 'forkedFrom', 'cwdMissing', 'enteredReviewMode', 'exitedReviewMode', 'cyberPolicy', 'misalignmentPolicyViolation', 'autoApprovalReview/nudge']);
  const REVIEW_KIND = /^item\/autoApprovalReview\//;
  const DENIED_TITLE = /^(Command|File change) declined by auto-review\b|^Auto-review denied\b/;
  function keptRow(it) {
    if (['user', 'figures', 'aside', 'notice'].includes(it.kind)) return true;
    if ((it.kind === 'permission' || it.kind === 'question') && !it.decision) return true;
    if (it.kind !== 'other') return false;
    const k = String(it.otherKind || '');
    if (KEPT_OTHER.has(k)) return true;
    if (k === 'turn/diff/updated' && Array.isArray(it.files) && it.files.length) return true;
    return k === 'agentMessage' && it.answered !== true;
  }
  /* The replies of each turn: the last text before each aside (a hook's feedback that made the turn go on, a notice the
     agent was sent) and at its end; a narration between calls (phase commentary) only when nothing else came. */
  function answers(items) {
    const out = new Set();
    const last = new Map();
    const answered = new Set();
    const settle = (turn) => { if (last.has(turn)) out.add(last.get(turn)); last.delete(turn); answered.delete(turn); };
    for (const it of items) {
      if (!it || it.turn == null) continue;
      if (it.kind === 'aside') { settle(it.turn); continue; }
      if (it.kind !== 'text') continue;
      if (it.phase === 'commentary' && answered.has(it.turn)) continue;
      last.set(it.turn, it.id);
      if (it.phase !== 'commentary') answered.add(it.turn);
    }
    for (const turn of [...last.keys()]) settle(turn);
    return out;
  }
  /*
   * Each ended turn's work, which folds under its Worked for line: by turn, { turn, before, ids, durationMs, denied },
   * `before` the id of its first row, `ids` the rows it holds, `durationMs` how long the turn took, `denied` how many
   * actions automatic review denied. A turn is ended once its figures came; one whose rows are all kept, or not drawn
   * (unshown), has none, as Codex's page draws no Worked for over nothing (a turn that only slept, for one). Nor has a
   * turn the user stopped: Codex's page writes nothing under it, its rows standing as they are.
   */
  function workFolds(items) {
    const list = Array.isArray(items) ? items.filter((it) => it && it.id) : [];
    const ended = new Map();
    for (const it of list) if (it.kind === 'figures' && it.turn != null && it.reason !== 'aborted') ended.set(it.turn, it);
    const kept = answers(list);
    const out = new Map();
    for (const it of list) {
      if (it.turn == null || !ended.has(it.turn) || kept.has(it.id) || keptRow(it) || unshown(it)) continue;
      let f = out.get(it.turn);
      if (!f) { f = { turn: it.turn, before: it.id, ids: [], durationMs: Math.max(0, Number(ended.get(it.turn).durationMs) || 0), denied: 0 }; out.set(it.turn, f); }
      f.ids.push(it.id);
      if (it.kind === 'other' && REVIEW_KIND.test(String(it.otherKind || '')) && it.state === 'error' && DENIED_TITLE.test(String(it.title || ''))) f.denied += 1;
    }
    return out;
  }
  /* A turn's time as the line over its reply writes it on Codex's page when the turn has no Worked for line (Codex
     Plus's own figures): whole seconds, rounded; "2m6s"; "1h5m". */
  function replyDuration(ms) {
    const s = Math.round(Math.max(0, Number(ms) || 0) / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m${s % 60 ? `${s % 60}s` : ''}`;
    return `${Math.floor(m / 60)}h${m % 60}m`;
  }
  /* The turns the user stopped: their figures say so. */
  function stoppedTurns(items) {
    return new Set((Array.isArray(items) ? items : []).filter((it) => it && it.kind === 'figures' && it.turn != null && it.reason === 'aborted').map((it) => it.turn));
  }
  /* Whether `it` is what this page writes under a turn the user stopped and Codex's page does not: the note that it
     stopped, and the turn's figures (time, context, model), which Codex's page writes over a reply only. `stopped` are
     stoppedTurns'. */
  const STOPPED_NOTE = 'Stopped.';
  function stopNote(it, stopped) {
    if (!it || !stopped || !stopped.has(it.turn)) return false;
    return (it.kind === 'notice' && String(it.text || '').trim() === STOPPED_NOTE) || it.kind === 'figures';
  }
  /* What a Worked for line says: the turn's time and how many actions automatic review denied, with its tooltip. */
  function workedWords(f) {
    const n = f.denied;
    return {
      label: `Worked for ${durationText(f.durationMs)}`,
      denied: n ? `${n} denied action${n === 1 ? '' : 's'}` : '',
      tip: !n ? '' : n === 1 ? 'Auto-review denied 1 action. View the action and why it was denied.'
        : `Auto-review denied ${n} actions. View the actions and why they were denied.`,
    };
  }

  /*
   * What a row is to the groups of calls: 'mcp', 'edit', 'explore', 'command', 'web' or 'tool' for a call the group
   * counts; 'skip' for one it holds without counting (a reasoning summary, a plan update, a sleep, a row that shows
   * nothing); 'break' for any other, which ends the group. A sleep is not in Codex's page's log, so the calls on either
   * side of it are one group there.
   */
  function groupRole(it) {
    if (!it) return 'break';
    if (it.hidden === true) return 'skip';
    if (it.kind === 'reasoning' || (it.kind === 'other' && it.otherKind === 'reasoning')) return 'skip';
    if (it.kind === 'permission' && it.decision) return 'skip';
    if (it.kind !== 'tool') return 'break';
    const name = String(it.name || '');
    if (it.questionItem || it.prompt != null || it.subagent) return 'break';
    if (name === 'todowrite' || name === 'sleep') return 'skip';
    if (it.mcp && typeof it.mcp === 'object' && it.mcp.serverTitle) return 'mcp';
    if (name === 'apply_patch') return 'edit';
    if (name === 'websearch') return 'web';
    if (isShell(name)) return exploreWords(it.actions) ? 'explore' : 'command';
    if (['read', 'imageGeneration', 'task'].includes(name)) return 'break';
    return 'tool';
  }
  const conjunction = (list) => (list.length <= 1 ? list.join('') : list.length === 2 ? `${list[0]} and ${list[1]}` : `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`);
  /* The files a file change's patch adds, updates or deletes, each once. */
  function patchFiles(it) {
    const patch = String(inputOf(it && it.input).patchText || '');
    const out = new Set();
    for (const m of patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)) out.add(m[1].trim());
    if (!out.size && it && it.file) out.add(String(it.file));
    return out;
  }
  /* The words of a group's line, in Codex's order and words: Used <servers> integration, called tools, edited files,
     read files, ran commands, searched the web; the first part as its own sentence's start. `calls` are the group's
     counted rows. Codex's page counts the files its changes touched, not the changes. */
  function groupLabel(calls) {
    const roles = calls.map((c) => ({ role: groupRole(c), item: c }));
    const count = (r) => roles.filter((x) => x.role === r).length;
    const sources = [...new Set(roles.filter((x) => x.role === 'mcp').map((x) => String(x.item.mcp.serverTitle)))];
    const parts = [];
    if (sources.length) parts.push([`Used ${conjunction(sources)} integration${sources.length === 1 ? '' : 's'}`, `used ${conjunction(sources)} integration${sources.length === 1 ? '' : 's'}`]);
    const plural = (n, one, other) => (n === 1 ? one : other);
    const files = new Set(roles.filter((x) => x.role === 'edit').flatMap((x) => [...patchFiles(x.item)]));
    if (count('tool')) parts.push(plural(count('tool'), ['Called a tool', 'called a tool'], ['Called tools', 'called tools']));
    if (count('edit')) parts.push(plural(Math.max(1, files.size), ['Edited a file', 'edited a file'], ['Edited files', 'edited files']));
    if (count('explore')) parts.push(['Read files', 'read files']);
    if (count('command')) parts.push(plural(count('command'), ['Ran a command', 'ran a command'], ['Ran commands', 'ran commands']));
    if (count('web')) parts.push(['Searched the web', 'searched the web']);
    return parts.map((p, i) => p[i === 0 ? 0 : 1]).join(', ');
  }
  /*
   * The call whose icon heads a group's line, as Codex's page picks it, or null. While the group runs, its last call
   * still running (the one the line speaks for); once done, the first call of the kind Codex's page names first in its
   * summary of the group, in its order: an MCP server's call, a skill's definition read (a tool loaded), a file
   * change, a read, search or listing of files, a command run, a web search (a web fetch with curl among them), any
   * other tool. The line then has that call's icon, or none (groupIcon; `stopped` the turns the user stopped,
   * stoppedTurns').
   */
  const HEAD_ORDER = ['mcp', 'skill', 'edit', 'explore', 'command', 'web', 'tool'];
  function headKind(it) {
    const role = groupRole(it);
    if (role === 'explore') return exploreIcon(it.actions) === ICONS.skill ? 'skill' : 'explore';
    if (role === 'command' && webCommand(shellCommand(it.input))) return 'web';
    return role;
  }
  function headCall(calls) {
    const list = (Array.isArray(calls) ? calls : []).filter(Boolean);
    const running = list.filter((c) => c.state === 'running');
    if (running.length) return running[running.length - 1];
    for (const kind of HEAD_ORDER) { const c = list.find((x) => headKind(x) === kind); if (c) return c; }
    return list[0] || null;
  }
  /* The codicon on a group's line: its heading call's (headCall), '' when that call's row has none. */
  function groupIcon(calls, stopped) {
    const c = headCall(calls);
    return c ? rowIcon(c, undefined, stopped) : '';
  }
  /* What a call still running says on the line of the group it is alone in, as Codex's page heads that group with
     the call itself: Searching the web for <query>, Editing files, the MCP tool's words (what it says it is doing, else
     its title or name, as the call's row says them), and a command that reads, searches or lists files in the present
     tense (Reading report.py, Searching for total, Listing files in src folder), named by the last thing it does. ''
     for a call whose row heads its group itself (a command), and for any other tool, whose group's line says what its
     row says (activityGroups' `ownWords`). */
  function runningLabel(item) {
    const it = item && typeof item === 'object' ? item : {};
    const role = groupRole(it);
    if (role === 'mcp') return String(it.mcp.invoking || it.mcp.toolTitle || it.mcp.tool || it.summary || it.name || 'tool');
    if (role === 'web' || role === 'edit') {
      const w = callWords({ ...it, state: 'running' });
      return w ? [w.name, w.summary].filter(Boolean).join(' ') : '';
    }
    if (role !== 'explore') return '';
    const a = it.actions.filter((x) => x && VERBS[x.type]).pop();
    if (a.type === 'read') return `Reading ${skillOf(a.path) || a.path || a.name || 'a file'}`;
    if (a.type === 'search') return a.query ? `Searching for ${a.query}` : a.path ? `Searching files in ${a.path} folder` : 'Searching files';
    return a.path ? `Listing files in ${a.path} folder` : 'Listing files';
  }
  /*
   * The groups of calls next to each other, as Codex's page draws them: [{ key, turn, before, ids, calls, label,
   * running, single, ownWords }], `before` the id of the group's first row, `ids` every row it holds, `calls` the ids of
   * the calls it counts. A group of one call that has ended is left out, its row standing by itself, as Codex's page
   * draws it once its line is no longer live, live or reopened alike, a call to an MCP server too; only a file change
   * that touches more than one file stays a group ("Edited files"). A call still running is a group of one (`single`),
   * its line the call's own words (runningLabel), except a command, whose own row heads its group there and so stands as
   * it is. A call of any other tool running alone (`ownWords`) is headed by the words its row says, as Codex's page
   * heads it with the words it gives the call's row; the page reads them from the row (rowWords). A look at an image, a
   * sub-agent's call and an image made end a group (groupRole), so each stands by itself while it runs too, as Codex's
   * page draws them.
   */
  const RUNNING_ALONE = new Set(['mcp', 'web', 'edit', 'explore', 'tool']);
  function activityGroups(items) {
    const out = [];
    let cur = null;
    const close = () => {
      if (!cur) return;
      while (cur.rows.length && groupRole(cur.rows[cur.rows.length - 1]) === 'skip') cur.rows.pop();
      const calls = cur.rows.filter((r) => groupRole(r) !== 'skip');
      const role = calls.length === 1 ? groupRole(calls[0]) : '';
      const single = calls.length === 1 && calls[0].state === 'running' && RUNNING_ALONE.has(role);
      const alone = calls.length === 1 && !single && !(role === 'edit' && patchFiles(calls[0]).size > 1);
      if (calls.length && !alone) {
        out.push({ key: `g:${calls[0].id}`, turn: cur.turn, before: cur.rows[0].id, ids: cur.rows.map((r) => r.id), calls: calls.map((c) => c.id),
          label: single ? runningLabel(calls[0]) : groupLabel(calls), running: calls.some((c) => c.state === 'running'), single,
          ownWords: single && role === 'tool' });
      }
      cur = null;
    };
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || !it.id) continue;
      const role = groupRole(it);
      if (role === 'break' || (cur && it.turn !== cur.turn)) { close(); if (role === 'break') continue; }
      if (role === 'skip' && !cur) continue;
      if (!cur) cur = { turn: it.turn, rows: [] };
      cur.rows.push(it);
    }
    close();
    return out;
  }
  /* What an MCP call is named by in its group: the tool's own words, as the row says them after the server's name. */
  const mcpWords = (it) => String((it.mcp && (it.mcp.toolTitle || it.mcp.tool)) || it.summary || it.name || 'tool');
  /*
   * The calls to the same tool of the same MCP server one after another (two or more), which Codex's page folds under
   * one line "<tool> · N calls": [{ key, before, ids, label, count }]. Rows a group holds without counting do not part
   * them.
   */
  function repeatRuns(items) {
    const out = [];
    let run = null;
    const close = () => { if (run && run.calls >= 2) out.push({ key: `r:${run.ids[0]}`, before: run.ids[0], ids: run.ids.slice(0, run.last + 1), label: run.label, count: run.calls }); run = null; };
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || !it.id) continue;
      const role = groupRole(it);
      if (role === 'skip') { if (run) run.ids.push(it.id); continue; }
      if (role !== 'mcp') { close(); continue; }
      const key = `${it.turn}\n${it.mcp.server || it.mcp.serverTitle}\n${it.mcp.tool || ''}`;
      if (run && run.key === key) { run.ids.push(it.id); run.calls += 1; run.last = run.ids.length - 1; continue; }
      close();
      run = { key, ids: [it.id], calls: 1, last: 0, label: mcpWords(it) };
    }
    close();
    return out;
  }

  /* A compaction's line in Codex's words: Compacting context while it runs, Context automatically compacted or Context
     compacted once done, Compaction interrupted when it did not finish. */
  function compactionWords(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.status === 'running') return 'Compacting context';
    if (it.status === 'completed') return it.trigger === 'manual' ? 'Context compacted' : 'Context automatically compacted';
    return 'Compaction interrupted';
  }
  /* A sub-agent's line, as Codex's page writes what it did: "Verify totals finished", "… started working", "… failed",
     "… stopped"; `child` is the view model's subagent ({ title, status, said }). Its words follow `said`: a sub-agent
     stopped once its parent's turn was over has no line of its own on Codex's page, so its line keeps what it said. */
  const CHILD_WORDS = Object.freeze({ running: 'started working', done: 'finished', failed: 'failed', stopped: 'stopped' });
  function childLine(child) {
    const c = child && typeof child === 'object' ? child : {};
    const name = String(c.title || '').trim() || 'Agent';
    return `${name} ${CHILD_WORDS[c.said || c.status] || 'updated'}`;
  }

  /* Whether an other row's detail is shown: automatic review's is the review's own record, which Codex's page does not
     show. */
  const otherDetailShown = (item) => !(item && REVIEW_KIND.test(String(item.otherKind || '')));

  /* The rows Codex's page draws as a line across the log with its words in the middle and an ⓘ, whose tip says more: a
     model changed between turns, and a request routed to another model (with Codex's warning when it says why). */
  const MODEL_CHANGE_TIP = 'Switching models mid-chat may affect response quality and compact context';
  function dividerOf(item) {
    const it = item && typeof item === 'object' ? item : {};
    const title = String(it.title || '').trim();
    if (it.otherKind === 'modelChanged') return { text: title, tip: MODEL_CHANGE_TIP };
    if (it.otherKind === 'model/rerouted') return { text: title, tip: String(it.text || '').trim() };
    return null;
  }

  /* ---------- requests, in the place of the message box ---------- */

  /* Answers of a permission request that deny it, the one Deny sends first. */
  const DENIES = ['decline', 'deny'];
  const STOPS = ['cancel'];
  /*
   * How Codex's page lays out a request's answers: { allow, deny, menu }, `allow` the answer of the main button (Allow
   * once), `deny` the one Deny sends (Esc), and `menu` every answer but Deny, numbered in Codex's order, which the
   * button's ⌄ lists. `choices` are [{ id, label }] in the request's order.
   */
  function requestButtons(choices) {
    const list = (Array.isArray(choices) ? choices : []).filter((c) => c && c.id);
    const deny = list.find((c) => DENIES.includes(c.id)) || null;
    const allow = list.find((c) => !DENIES.includes(c.id) && !STOPS.includes(c.id)) || null;
    const menu = list.filter((c) => c !== deny).map((c) => ({ ...c, key: String(list.indexOf(c) + 1) }));
    return { allow, deny, menu };
  }
  /* Whether a request is headed in Codex's words (its heading and its question), which then says all a summary would. */
  const headedRequest = (req) => !!(req && String(req.heading || '').trim() && String(req.title || '').trim() && !String(req.command || '').trim());

  /*
   * A form an MCP server asks the user to fill in (a question whose `server` names the server), as Codex's page lays it
   * out: { server, name, message, cancel }, or null for any other question. `name` is the server's own title
   * (`serverTitle`, which Codex lists as its serverInfo), else its name, as Codex's page names it. `message` is the
   * server's words without its name in front; they head the form, with a × that cancels it. A form without words has
   * Cancel in its row of buttons instead (`cancel`). The buttons are Cancel, Deny and Accept: Accept, which Enter
   * presses, sends the form's answers, Deny declines the form, and Cancel, the × or Esc cancel it; none of them stops
   * the turn. All of a form's fields are on one page: Codex's page pages through a form only for OpenAI's own forms,
   * whose groups come in their metadata.
   */
  function mcpForm(item) {
    if (!item || item.kind !== 'question' || item.approval || item.suggestion || typeof item.server !== 'string' || !item.server.trim()) return null;
    const server = item.server.trim();
    const name = typeof item.serverTitle === 'string' && item.serverTitle.trim() ? item.serverTitle.trim() : server;
    const raw = String(item.message || '').trim();
    const message = raw.startsWith(`${server}:`) ? raw.slice(server.length + 1).trim() : raw === server ? '' : raw;
    return { server, name, message, cancel: !message };
  }
  /* What a form says, as Codex's page words it: `title`, the words heading it while it waits (its own words, else
     "<name> requests information"); `line`, its row in the log, "<name> requests information" while it waits and
     "<name> requested information" once answered; and `result`, how it was answered: Accepted, Declined or Cancelled
     by the answer's action (`action`, the view model's, else what this page sent), Accepted for one answered with no
     action known, or Completed. `decision` is the view model's. */
  const FORM_ANSWERS = Object.freeze({ accept: 'Accepted', decline: 'Declined', cancel: 'Cancelled' });
  function formWords(form, { decision = null, action = '' } = {}) {
    if (!decision) return { title: form.message || `${form.name} requests information`, line: `${form.name} requests information`, result: '' };
    const result = FORM_ANSWERS[action] || (decision === 'answered' ? FORM_ANSWERS.accept : 'Completed');
    return { title: form.message, line: `${form.name} requested information`, result };
  }

  /* ---------- a file change's card ---------- */

  /*
   * A patch's rows (the view model's change rows: 'f' a file, '@' a hunk, '+', '-', ' ', '~' a folded run) by file, as
   * Codex's page draws a change: [{ path, name, added, removed, rows: [{ k, t, n }] }], each row with the line number
   * it has, the new file's for an added or kept line and the old file's for a removed one, counted from each hunk's
   * start. A change that names no file is one file at `path`.
   */
  function diffFiles(change) {
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    const out = [];
    let cur = null;
    let o = 1;
    let n = 1;
    const start = (p) => { cur = { path: p, name: String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p, added: 0, removed: 0, rows: [] }; out.push(cur); o = 1; n = 1; };
    for (const r of rows) {
      if (!r) continue;
      if (r.k === 'f') {
        const m = /^(?:Add|Update|Delete) (.+)$/.exec(String(r.t || ''));
        if (/^Move to /.test(String(r.t || ''))) { if (cur) cur.movedTo = String(r.t).slice(8); continue; }
        start(m ? m[1] : String(r.t || ''));
        continue;
      }
      if (!cur) start((change && change.path) || 'file');
      if (r.k === '@') {
        const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(String(r.t || ''));
        if (m) { o = Number(m[1]) || 1; n = Number(m[2]) || 1; }
        cur.rows.push({ k: '@', t: '' });
        continue;
      }
      if (r.k === '~') { cur.rows.push({ k: '~', count: r.count }); n += Number(r.count) || 0; o += Number(r.count) || 0; continue; }
      if (r.k === '+') { cur.rows.push({ k: '+', t: r.t, n: r.n || n }); n += 1; cur.added += 1; continue; }
      if (r.k === '-') { cur.rows.push({ k: '-', t: r.t, n: r.o || o }); o += 1; cur.removed += 1; continue; }
      cur.rows.push({ k: ' ', t: r.t, n: r.n || n });
      n += 1;
      o += 1;
    }
    for (const f of out) while (f.rows.length && f.rows[0].k === '@') f.rows.shift();
    return out;
  }
  /* The language highlight.js knows a file by, from its name; '' for one it is not told. */
  const LANGS = Object.freeze({ py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
    json: 'json', md: 'markdown', sh: 'bash', bash: 'bash', zsh: 'bash', css: 'css', scss: 'scss', html: 'xml', xml: 'xml', svg: 'xml', go: 'go', rs: 'rust',
    java: 'java', kt: 'kotlin', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp', cs: 'csharp', rb: 'ruby', php: 'php', swift: 'swift', yml: 'yaml',
    yaml: 'yaml', toml: 'ini', ini: 'ini', sql: 'sql', lua: 'lua', pl: 'perl', r: 'r', dockerfile: 'dockerfile', makefile: 'makefile' });
  function langOf(file) {
    const name = String(file || '').split(/[\\/]/).pop().toLowerCase();
    if (LANGS[name]) return LANGS[name];
    const ext = name.includes('.') ? name.split('.').pop() : '';
    return LANGS[ext] || '';
  }

  /* The words of Implement this plan?, as Codex's page writes them. */
  const IMPLEMENT_WORDS = Object.freeze({ question: 'Implement this plan?', yes: 'Yes, implement this plan', no: 'No, and tell ChatGPT what to do differently', skip: 'Skip' });

  /* ---------- the page part ---------- */

  /*
   * deps: { el(tag, cls, text), icon(name), entries() (the log's entries in order, each { item, el, ... }), head()
   * (the conversation's head, with `background`), now() (the host's time) }.
   */
  function create(deps) {
    const { el, icon } = deps;
    const now = () => (typeof deps.now === 'function' ? deps.now() : Date.now());
    const head = () => (typeof deps.head === 'function' ? deps.head() : null);
    if (typeof document !== 'undefined' && document.body) document.body.classList.add('cx-tl');

    /* The ids of the rows whose commands run on as background terminals. */
    const backgroundRows = () => {
      const h = head();
      return new Set((h && Array.isArray(h.background) ? h.background : []).filter((b) => b && b.kind === 'shell' && b.itemId).map((b) => b.itemId));
    };
    let bgRows = new Set();
    /* The turns the user stopped, as the last drawing of the log found them (stoppedTurns). */
    let stoppedNow = new Set();

    /* ---- a call's row ---- */

    const put = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
    /* The icon before a call's row, none for '' (the row's words then start where the icon would stand). */
    function markIcon(entry, name) {
      if (!entry.cxIcon) { entry.cxIcon = el('span', 'cx-row-icon'); entry.head.prepend(entry.cxIcon); }
      if (entry.cxIconName !== name) { entry.cxIconName = name; entry.cxIcon.replaceChildren(...(name ? [icon(name)] : [])); }
      entry.cxIcon.hidden = !name;
    }
    /* Draws `entry`, a call's row chat.js has just filled from `item`, in Codex's words. */
    function paintTool(entry, item) {
      if (!entry || !entry.head || !item) return;
      const mcp = item.mcp && typeof item.mcp === 'object' && item.mcp.serverTitle;
      const w = callWords(item, { background: bgRows.has(item.id), stopped: stoppedNow.has(item.turn), now: now() });
      entry.el.classList.add('cx-call');
      entry.el.classList.toggle('cx-mcp', !!mcp);
      const shell = isShell(item.name);
      const explored = shell && !!exploreWords(item.actions);
      entry.el.classList.toggle('cx-shell', shell && !explored);
      /* A command's card starts closed, as Codex's page draws it, also once the command failed; chat.js opens it then. */
      if (shell && (entry.cxState === undefined || (item.state === 'error' && entry.cxState !== 'error')) && entry.open) {
        entry.open = false;
        entry.el.classList.remove('open');
        entry.head.setAttribute('aria-expanded', 'false');
      }
      entry.cxState = item.state;
      markIcon(entry, rowIcon(item, w));
      if (!entry.cxAfter) { entry.cxAfter = el('span', 'cx-after'); entry.summary.after(entry.cxAfter); }
      put(entry.cxAfter, (w && w.after) || '');
      entry.cxAfter.hidden = !(w && w.after);
      if (w) {
        put(entry.name, w.name);
        put(entry.summary, typeof deps.inFolder === 'function' ? deps.inFolder(w.summary) : w.summary);
        if (entry.dir) entry.dir.hidden = true;
        if (entry.summary.title !== w.summary) entry.summary.title = w.summary;
      }
      if (item.name === 'read' && entry.madeBox && !entry.madeBox.hidden) { put(entry.name, 'Viewed an image'); put(entry.summary, ''); }
      /* A file change's card is drawn as Codex's page draws it, once for each change chat.js draws. */
      if (item.name === 'apply_patch' && item.change && entry.diffBox && entry.cxDiffFor !== item.change) {
        entry.cxDiffFor = item.change;
        drawDiff(entry.diffBox, item.change);
      }
      /* The row says what it does; its state word and line count are Codex's card's, not the row's. */
      if (entry.state && !entry.state.classList.contains('declined') && (!item.change || item.name === 'apply_patch')) entry.state.replaceChildren();
      if (entry.exit) entry.exit.hidden = true;
      /* The row's tips are drawn over the page, as Codex's page draws its own. */
      tip(entry.head, entry.head.getAttribute('title') || entry.head.dataset.tip || '');
      tip(entry.summary, entry.summary.getAttribute('title') || entry.summary.dataset.tip || '');
      /* A command's card opens on the line it ran, as Codex's Shell card: `$ <command>`. chat.js keeps the text it
         shows for the call's input by the input it came from, so the line goes there, and an open card shows it now. */
      if (shell && !explored && entry.inPre) {
        const line = `$ ${shellCommand(item.input)}`;
        entry.inputRaw = item.input;
        entry.inputText = line;
        if (entry.open && entry.inShown !== line) { entry.inShown = line; entry.inPre.textContent = line; }
      }
    }
    /* A file change's card, as Codex's page draws it: each file's name with the lines it added and removed and a copy
       button, then its lines, numbered and highlighted, the added ones green and the removed ones red. */
    function drawDiff(box, change) {
      const hl = typeof window !== 'undefined' && window.hljs && typeof window.hljs.highlight === 'function' ? window.hljs : null;
      const files = diffFiles(change);
      const lineOf = (text, lang) => {
        const span = el('span', 'cx-diff-t');
        const t = String(text == null ? '' : text);
        if (hl && lang && typeof hl.getLanguage === 'function' && hl.getLanguage(lang) && t.length <= 2000) {
          try { span.innerHTML = hl.highlight(t, { language: lang, ignoreIllegals: true }).value; return span; } catch (_) { /* plain */ }
        }
        span.textContent = t;
        return span;
      };
      const parts = files.map((f) => {
        const sec = el('div', 'cx-diff-file');
        const head = el('div', 'cx-diff-head');
        const counts = el('span', 'cx-diff-counts');
        counts.append(el('span', 'n-add', `+${f.added}`), document.createTextNode(' '), el('span', 'n-del', `-${f.removed}`));
        const copy = el('button', 'cx-diff-copy');
        copy.type = 'button';
        copy.setAttribute('aria-label', 'Copy');
        copy.append(icon('copy'));
        tip(copy, 'Copy');
        const text = f.rows.filter((r) => r.k === '+' || r.k === '-' || r.k === ' ').map((r) => `${r.k === ' ' ? ' ' : r.k}${r.t}`).join('\n');
        copy.addEventListener('click', (e) => {
          e.stopPropagation();
          if (deps.api) deps.api.postMessage({ type: 'copy', text });
          copy.replaceChildren(icon('check'));
          setTimeout(() => copy.replaceChildren(icon('copy')), 1500);
        });
        const name = el('span', 'cx-diff-name', f.movedTo ? `${f.name} \u2192 ${f.movedTo}` : f.name);
        tip(name, f.path);
        head.append(name, counts, copy);
        const lang = langOf(f.movedTo || f.path);
        const list = el('div', 'cx-diff-rows');
        for (const r of f.rows) {
          if (r.k === '@') { list.append(el('div', 'cx-diff-row cx-diff-gap', '\u22ef')); continue; }
          if (r.k === '~') { list.append(el('div', 'cx-diff-row cx-diff-gap', `${r.count} unmodified line${r.count === 1 ? '' : 's'}`)); continue; }
          const row = el('div', `cx-diff-row ${r.k === '+' ? 'cx-diff-add' : r.k === '-' ? 'cx-diff-del' : 'cx-diff-ctx'}`);
          row.append(el('span', 'cx-diff-n', String(r.n || '')), lineOf(r.t, lang));
          list.append(row);
        }
        sec.append(head, list);
        return sec;
      });
      box.replaceChildren(...parts);
      if (change && change.more) box.append(el('div', 'diff-more', `${change.more} more line${change.more === 1 ? '' : 's'} not shown`));
      box.classList.add('cx-diff');
    }

    /* An other row's detail, which chat.js shows as it is: none for automatic review. A model change or a rerouted
       request is a line across the log with an ⓘ. */
    function paintOther(entry, item) {
      if (!entry || !entry.el) return;
      if (entry.detailBox && !otherDetailShown(item)) entry.detailBox.hidden = true;
      if (entry.head) tip(entry.head, entry.head.getAttribute('title') || entry.head.dataset.tip || '');
      if (entry.summary) tip(entry.summary, entry.summary.getAttribute('title') || entry.summary.dataset.tip || '');
      const d = dividerOf(item);
      entry.el.classList.toggle('cx-divider', !!d);
      if (!d) { if (entry.cxDivider) entry.cxDivider.hidden = true; return; }
      if (entry.head) tip(entry.head, '');
      if (!entry.cxDivider) {
        entry.cxDivider = el('div', 'cx-divider-line');
        entry.cxDividerText = el('span', 'cx-divider-text');
        entry.cxDividerInfo = el('span', 'cx-divider-info');
        entry.cxDividerInfo.append(icon('info'));
        entry.cxDivider.append(entry.cxDividerText, entry.cxDividerInfo);
        entry.el.append(entry.cxDivider);
      }
      entry.cxDivider.hidden = false;
      put(entry.cxDividerText, d.text);
      entry.cxDividerInfo.hidden = !d.tip;
      tip(entry.cxDividerInfo, d.tip);
    }

    /* ---- requests, in the place of the message box ---- */

    function key(label, cls) {
      const k = el('kbd', `cx-key${cls ? ` ${cls}` : ''}`, label);
      k.setAttribute('aria-hidden', 'true');
      return k;
    }
    /* Draws an open permission request as Codex's page draws it in the message box's place: what it asks, then Deny
       (Esc) and Allow once (Enter) with ⌄, which lists every answer but Deny, numbered. The answers' buttons carry the
       same decisions as chat.js's own, so its click on the log answers them. */
    function paintPermission(entry, item) {
      const open = !item.decision && !entry.sent;
      const req = item.request || {};
      const choices = (entry.decide || []).filter((b) => b && b.dataset && b.dataset.decision).map((b) => ({ id: b.dataset.decision, label: b.textContent.trim(), title: b.title || '' }));
      const b = requestButtons(choices);
      if (!entry.cxActs) {
        entry.cxActs = el('div', 'cx-req-acts');
        entry.cxDeny = el('button', 'cx-req-deny secondary');
        entry.cxDeny.type = 'button';
        entry.cxAllow = el('button', 'cx-req-allow primary');
        entry.cxAllow.type = 'button';
        entry.cxMore = el('button', 'cx-req-more primary');
        entry.cxMore.type = 'button';
        entry.cxMore.setAttribute('aria-label', 'Approval options');
        entry.cxMore.setAttribute('aria-haspopup', 'menu');
        entry.cxMore.append(icon('chevron-down'));
        entry.cxMenu = el('div', 'cx-req-menu');
        entry.cxMenu.setAttribute('role', 'menu');
        entry.cxMenu.hidden = true;
        const split = el('span', 'cx-req-split');
        split.append(entry.cxAllow, entry.cxMore);
        entry.cxActs.append(entry.cxDeny, split, entry.cxMenu);
        entry.cxMore.addEventListener('click', (e) => {
          e.stopPropagation();
          entry.cxMenu.hidden = !entry.cxMenu.hidden;
          entry.cxMore.setAttribute('aria-expanded', entry.cxMenu.hidden ? 'false' : 'true');
        });
        (entry.actions || entry.el).after(entry.cxActs);
      }
      const label = (node, words, k) => { node.replaceChildren(el('span', 'cx-req-label', words), key(k)); };
      entry.cxDeny.hidden = !b.deny;
      if (b.deny) { entry.cxDeny.dataset.decision = b.deny.id; entry.cxDeny.dataset.request = item.requestId || ''; label(entry.cxDeny, 'Deny', 'Esc'); }
      entry.cxAllow.hidden = !b.allow;
      if (b.allow) { entry.cxAllow.dataset.decision = b.allow.id; entry.cxAllow.dataset.request = item.requestId || ''; label(entry.cxAllow, b.allow.label, '⏎'); }
      const menuKey = JSON.stringify(b.menu.map((c) => [c.id, c.label, c.key]));
      if (entry.cxMenuKey !== menuKey) {
        entry.cxMenuKey = menuKey;
        entry.cxMenu.replaceChildren(...b.menu.map((c) => {
          const row = el('button', 'cx-req-item');
          row.type = 'button';
          row.setAttribute('role', 'menuitem');
          row.dataset.decision = c.id;
          row.dataset.request = item.requestId || '';
          row.append(el('span', 'cx-req-n', c.key), el('span', 'cx-req-label', c.label));
          if (c.title) { const i = el('span', 'cx-req-info'); i.append(icon('info')); tip(i, c.title); row.append(i); }
          return row;
        }));
      }
      entry.cxMore.hidden = b.menu.length < 2;
      entry.cxActs.hidden = !open;
      if (!open) entry.cxMenu.hidden = true;
      entry.el.classList.toggle('cx-asking', open);
      if (entry.path && !req.path) entry.path.hidden = true;
      if (entry.what && headedRequest(req)) entry.what.hidden = true;
      if (entry.fold) entry.fold.removeAttribute('title');
    }
    /* Draws an open question as Codex's page draws it in the message box's place: its options numbered, and Skip (Esc),
       which answers it with nothing, in the place of Cancel, which would stop the turn. */
    function paintQuestion(entry, item) {
      const open = !item.decision && !entry.sent;
      entry.el.classList.toggle('cx-asking', open);
      if (!entry.cancel || !entry.actions) return;
      const form = mcpForm(item);
      if (form) { paintForm(entry, item, form, open); return; }
      if (!entry.cxSkip) {
        entry.cxSkip = el('button', 'cx-q-skip secondary');
        entry.cxSkip.type = 'button';
        entry.cxSkip.append(el('span', 'cx-req-label', 'Skip'), key('Esc'));
        entry.cxSkip.addEventListener('click', (e) => { e.stopPropagation(); skip(entry); });
        entry.actions.prepend(entry.cxSkip);
      }
      entry.cancel.hidden = true;
      entry.cxSkip.disabled = !open;
    }
    function skip(entry) {
      if (!entry || !entry.item || entry.item.decision || entry.sent || !deps.api) return;
      entry.sent = true;
      if (entry.submit) entry.submit.disabled = true;
      if (entry.cxSkip) entry.cxSkip.disabled = true;
      deps.api.postMessage({ type: 'question', requestId: entry.item.requestId, action: 'decline', values: {} });
    }
    /* Draws an MCP server's form as Codex's page draws it in the message box's place (mcpForm): the server's words with
       a × that cancels it, the fields, and Cancel (when there are no words), Deny and Accept ⏎, under a row in the log
       that says the server requests information. Accept and Cancel are chat.js's own Submit and Cancel, which send the
       answers and cancel; Deny declines. Once answered, the form is that row alone: the server requested information,
       and opened, the server's words and the answer (paintFormLine). */
    function paintForm(entry, item, form, open) {
      entry.cxForm = form;
      entry.el.classList.add('cx-form');
      paintFormLine(entry, item, form);
      if (!entry.cxFormHead) {
        entry.cxFormHead = el('div', 'cx-form-head');
        entry.cxFormTitle = el('span', 'cx-form-title');
        entry.cxFormClose = el('button', 'cx-form-close');
        entry.cxFormClose.type = 'button';
        entry.cxFormClose.setAttribute('aria-label', 'Cancel');
        entry.cxFormClose.append(icon('close'));
        entry.cxFormClose.addEventListener('click', (e) => { e.stopPropagation(); answerForm(entry, 'cancel'); });
        entry.cxFormHead.append(icon('extensions'), entry.cxFormTitle, entry.cxFormClose);
        if (entry.heading) entry.heading.replaceChildren(entry.cxFormHead);
        entry.cxFormDeny = el('button', 'cx-form-deny secondary', 'Deny');
        entry.cxFormDeny.type = 'button';
        entry.cxFormDeny.addEventListener('click', (e) => { e.stopPropagation(); answerForm(entry, 'decline'); });
        /* chat.js answers its Submit and Cancel from its click on the log; this notes which one it was. */
        entry.submit.addEventListener('click', () => { if (!entry.sent) entry.cxAction = 'accept'; });
        entry.cancel.addEventListener('click', () => { if (!entry.sent) entry.cxAction = 'cancel'; });
        entry.submit.replaceChildren(el('span', 'cx-req-label', 'Accept'), key('⏎'));
        entry.cancel.textContent = 'Cancel';
        entry.cancel.removeAttribute('title');
        entry.actions.replaceChildren(entry.cancel, entry.cxFormDeny, entry.submit);
        if (entry.hint) entry.hint.hidden = true;
      }
      const words = formWords(form, { decision: item.decision, action: item.action || entry.cxAction || '' });
      put(entry.cxFormTitle, words.title);
      entry.cxFormClose.hidden = !open || form.cancel;
      entry.cancel.hidden = !form.cancel;
      entry.cxFormDeny.disabled = !open;
    }
    /*
     * A form's row in the log, as Codex's page draws it. While the form waits, a line above it, "<name> requests
     * information" (entry.cxFormWait, the form's own neighbour, as the form takes the message box's place). Once
     * answered, the form is one row of its own, "<name> requested information" with the form's icon, folded; opened, the
     * server's words and under them the answer (formWords).
     */
    const formWaits = new Set();
    function paintFormLine(entry, item, form) {
      const words = formWords(form, { decision: item.decision, action: item.action || entry.cxAction || '' });
      const done = !!item.decision;
      if (!entry.cxFormRow) {
        entry.cxFormRow = el('div', 'cx-form-row');
        entry.cxFormRow.setAttribute('role', 'button');
        entry.cxFormRow.tabIndex = 0;
        entry.cxFormRowIcon = el('span', 'cx-row-icon');
        entry.cxFormRowIcon.append(icon('question'));
        entry.cxFormRowLabel = el('span', 'cx-line-label');
        entry.cxFormRow.append(entry.cxFormRowIcon, entry.cxFormRowLabel, el('span', 'chev'));
        entry.cxFormQa = el('div', 'cx-form-qa');
        entry.cxFormAsked = el('span', 'cx-form-asked');
        entry.cxFormAnswer = el('span', 'cx-form-answer');
        entry.cxFormQa.append(entry.cxFormAsked, entry.cxFormAnswer);
        const toggle = () => { entry.cxFormOpen = !entry.cxFormOpen; paintFormLine(entry, entry.item || item, entry.cxForm || form); };
        entry.cxFormRow.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        entry.cxFormRow.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
        entry.el.prepend(entry.cxFormRow, entry.cxFormQa);
      }
      entry.el.classList.toggle('cx-form-done', done);
      entry.cxFormRow.hidden = !done;
      put(entry.cxFormRowLabel, words.line);
      entry.cxFormRow.classList.toggle('open', !!entry.cxFormOpen);
      entry.cxFormRow.setAttribute('aria-expanded', entry.cxFormOpen ? 'true' : 'false');
      entry.cxFormQa.hidden = !done || !entry.cxFormOpen;
      put(entry.cxFormAsked, form.message);
      entry.cxFormAsked.hidden = !form.message;
      put(entry.cxFormAnswer, words.result);
      if (!entry.cxFormWait) { entry.cxFormWait = el('div', 'cx-form-wait'); entry.cxFormWait.append(el('span', 'cx-line-label')); }
      put(entry.cxFormWait.firstChild, words.line);
      formWaits.add(entry);
      placeFormWait(entry);
    }
    /* Keeps a waiting form's line right above it, and takes it away once the form is answered; while the form is not
       in the log, nor is its line. */
    function placeFormWait(entry) {
      const w = entry.cxFormWait;
      if (!w) return;
      if (entry.el.classList.contains('cx-form-done') || (entry.item && entry.item.decision)) { w.remove(); formWaits.delete(entry); return; }
      if (!entry.el.isConnected || entry.el.hidden) { w.remove(); return; }
      if (entry.el.previousElementSibling !== w) entry.el.before(w);
    }
    /* Answers form `entry` with `action`: 'accept' through chat.js's Submit, which sends its answers; 'decline' and
       'cancel' with nothing. */
    function answerForm(entry, action) {
      if (!entry || !entry.item || entry.item.decision || entry.sent) return;
      if (action === 'accept') { if (!entry.submit.disabled) entry.submit.click(); return; }
      if (action === 'cancel' && !entry.cancel.hidden) { entry.cancel.click(); return; }
      if (!deps.api) return;
      entry.sent = true;
      entry.cxAction = action;
      entry.submit.disabled = true;
      entry.cancel.disabled = true;
      entry.cxFormDeny.disabled = true;
      deps.api.postMessage({ type: 'question', requestId: entry.item.requestId, action, values: {} });
    }
    function paintRequest(entry, item) {
      if (!entry || !entry.el || !item) return;
      if ((item.kind === 'permission' || entry.approvalCard) && entry.decide) paintPermission(entry, item);
      else if (item.kind === 'question') paintQuestion(entry, item);
    }
    /* A compaction is a row of the turn in Codex's words, not a line across the log. */
    function paintCompaction(entry, item) {
      entry.el.classList.add('cx-compaction');
      if (entry.label) put(entry.label, compactionWords(item));
      if (!entry.cxIcon) { entry.cxIcon = el('span', 'cx-row-icon'); entry.cxIcon.append(icon('fold')); if (entry.label) entry.label.before(entry.cxIcon); }
    }
    /* A sub-agent is one line of what it did, its name first, as Codex's page writes it. */
    function paintChild(entry, child) {
      if (!entry.cxChild) {
        entry.cxChild = el('div', 'cx-child-line');
        entry.cxChildIcon = el('span', 'cx-row-icon');
        /* The sub-agent's dot, as Codex's page marks the line (media/codex-dots.js); without its id, the robot. */
        const D = typeof self !== 'undefined' ? self.CodexDots : null;
        entry.cxChildIcon.append(D && child && child.childId ? D.dotEl(document, child.childId, 14) : icon('hubot'));
        entry.cxChildWords = el('span', 'cx-child-words');
        entry.cxChild.append(entry.cxChildIcon, entry.cxChildWords);
        entry.el.prepend(entry.cxChild);
      }
      entry.el.classList.add('cx-child');
      put(entry.cxChildWords, childLine(child));
    }
    /* What a row is in Codex's words, after chat.js has filled it. */
    function paintItem(entry, item) {
      if (!entry || !entry.el || !item) return;
      if (item.kind === 'permission' || item.kind === 'question') paintRequest(entry, item);
      else if (item.kind === 'compaction') paintCompaction(entry, item);
      else if (item.kind === 'subagent') paintChild(entry, item);
      else if (item.kind === 'tool' && item.child && entry.childC) paintChild(entry, item.child);
    }
    /* A sub-agent's tab heads its log with a back arrow and the sub-agent's own name, as Codex's page does: the name
       from its agent path (`parent.agentName`, from the page's parent message), else its title. The arrow opens the
       conversation that started it, which its tip names. */
    let parentOwn = '';
    function paintParent(bar, parent) {
      if (parent && typeof parent === 'object') parentOwn = typeof parent.agentName === 'string' ? parent.agentName.trim() : '';
      const node = bar || (typeof document !== 'undefined' ? document.getElementById('parentBar') : null);
      if (!node || node.hidden) return;
      const h = head();
      const own = parentOwn || (h && typeof h.title === 'string' ? h.title.trim() : '');
      const label = node.querySelector('.parent-label');
      const title = node.querySelector('.parent-title');
      const back = node.querySelector('.parent-back');
      if (!own || !title) return;
      if (label) label.hidden = true;
      if (title.textContent !== own) { node.dataset.parentTitle = title.textContent; title.textContent = own; }
      if (back) tip(back, back.getAttribute('title') || back.dataset.tip || '');
    }
    /* The agent map's pill says its words, and what a click does in a tip drawn over the page. */
    function pillTip(node, words) { tip(node, words || ''); }
    /* The request waiting in the message box's place, the latest one shown. */
    function openRequest() {
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i];
        if (e && e.el && e.el.classList.contains('cx-asking') && e.el.isConnected && !e.el.hidden) return e;
      }
      return null;
    }
    /* Esc denies the request or skips the question, and Enter allows a request once, as on Codex's page; not while a
       list is open over the message box, and Enter not in a text box. On an MCP server's form Esc cancels it and Enter
       accepts it, but in a box of several lines or on a button, which Enter presses. */
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key !== 'Escape' && e.key !== 'Enter') return;
        if (typeof deps.menuOpen === 'function' && deps.menuOpen()) return;
        const entry = openRequest();
        if (!entry) return;
        const typing = !!(e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]'));
        if (entry.cxForm) {
          if (e.key === 'Enter' && (e.shiftKey || (e.target && e.target.closest && e.target.closest('textarea, select, button, a[href], [role="button"], [contenteditable="true"]')))) return;
          e.preventDefault();
          answerForm(entry, e.key === 'Escape' ? 'cancel' : 'accept');
          return;
        }
        if (e.key === 'Escape') {
          if (entry.cxMenu && !entry.cxMenu.hidden) { e.preventDefault(); entry.cxMenu.hidden = true; return; }
          if (entry.cxDeny && !entry.cxDeny.hidden) { e.preventDefault(); entry.cxDeny.click(); return; }
          if (entry.cxSkip) { e.preventDefault(); skip(entry); }
          return;
        }
        if (!typing && entry.cxAllow && !entry.cxAllow.hidden && !entry.cxActs.hidden) { e.preventDefault(); entry.cxAllow.click(); }
      }, true);
    }

    /* ---- a proposed plan's card and Implement this plan? ---- */

    /* Open on a plan's card, as Codex's page has it beside its download and copy: the plan in an editor tab. */
    function paintPlan(entry) {
      if (!entry || !entry.plan || !entry.copyBtn || entry.cxOpen) return;
      entry.cxOpen = el('button', 'plan-act cx-plan-open');
      entry.cxOpen.type = 'button';
      entry.cxOpen.append(el('span', null, 'Open'), icon('link-external'));
      tip(entry.cxOpen, 'Open the plan in an editor tab');
      entry.cxOpen.addEventListener('click', (e) => { e.stopPropagation(); if (deps.api) deps.api.postMessage({ type: 'openPlan', text: (entry.item && entry.item.text) || '' }); });
      (entry.foldBtn || entry.copyBtn).before(entry.cxOpen);
      for (const b of [entry.saveBtn, entry.copyBtn, entry.foldBtn]) if (b) tip(b, b.getAttribute('title') || '');
    }
    /* Once its turn has ended, a proposed plan goes after the turn's reply, and after the turn's change card when that
       follows the reply, as Codex's page puts it. */
    function placePlan(entry, entries, answersOf) {
      const it = entry.item;
      if (!it || it.turn == null || !answersOf.ended.has(it.turn)) return;
      const host = answersOf.last.get(it.turn);
      if (!host || !host.el || !host.el.parentNode) return;
      let after = host.el;
      if (after.nextElementSibling && after.nextElementSibling.classList.contains('changes-card')) after = after.nextElementSibling;
      if (after.nextElementSibling !== entry.el && after !== entry.el) after.after(entry.el);
    }
    /* Implement this plan? as Codex's page asks it: Yes, implement this plan; a box to tell Codex what to do instead,
       whose words go as the next message; and Skip. Each answers through the question's own Yes and No. */
    const IMPLEMENT_YES = IMPLEMENT_WORDS.yes;
    const IMPLEMENT_NO = IMPLEMENT_WORDS.no;
    function buildImplement() {
      const box = typeof document !== 'undefined' ? document.getElementById('implementAsk') : null;
      if (!box || box.querySelector('.cx-impl')) return;
      const yesOld = box.querySelector('.implement-yes');
      const noOld = box.querySelector('.implement-no');
      if (!yesOld || !noOld) return;
      const wrap = el('div', 'cx-impl');
      const head = el('div', 'cx-impl-head');
      const close = el('button', 'cx-impl-close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Dismiss');
      close.append(icon('close'));
      head.append(el('span', 'cx-impl-q', 'Implement this plan?'), close);
      const yes = el('button', 'cx-impl-yes');
      yes.type = 'button';
      yes.append(el('span', 'cx-impl-mark'), el('span', 'cx-impl-label', IMPLEMENT_YES), icon('arrow-right'));
      const no = el('div', 'cx-impl-no');
      const words = el('input', 'cx-impl-words');
      words.type = 'text';
      words.placeholder = IMPLEMENT_NO;
      words.setAttribute('aria-label', IMPLEMENT_NO);
      const skipBtn = el('button', 'cx-impl-skip secondary', 'Skip');
      skipBtn.type = 'button';
      no.append(icon('edit'), words, skipBtn);
      wrap.append(head, yes, no);
      box.append(wrap);
      yes.addEventListener('click', () => yesOld.click());
      const dismiss = () => { words.value = ''; noOld.click(); };
      close.addEventListener('click', dismiss);
      skipBtn.addEventListener('click', dismiss);
      words.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss(); return; }
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        const text = words.value.trim();
        if (!text) return;
        words.value = '';
        noOld.click();
        const input = document.getElementById('input');
        const form = document.getElementById('composer');
        if (!input || !form) return;
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof form.requestSubmit === 'function') form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      });
    }
    buildImplement();

    /* ---- a turn's change card ---- */

    /* View changes opens the turn's files in the editor's diff of several files, titled as Codex's page heads its own,
       rather than the diff under the card. */
    function paintChanges(entry) {
      if (!entry.viewBtn || entry.cxView) return;
      entry.cxView = true;
      entry.viewBtn.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        e.stopPropagation();
        if (deps.api && entry.item) deps.api.postMessage({ type: 'openChanges', itemId: entry.item.id });
      }, true);
      tip(entry.viewBtn, 'Open the changes in a diff tab');
    }

    /* ---- a code review's prompt and a hook's feedback ---- */

    /* A review's prompt, which Codex's page shows as the message of yours the review answers: once the review has one,
       its line across the log gives way to the prompt drawn as your message. */
    function paintReview(entry) {
      const prompt = String((entry.item && entry.item.text) || '').trim();
      entry.el.classList.toggle('cx-review-bubble', !!prompt);
      if (entry.details && prompt) entry.details.open = true;
    }
    /* A hook's feedback, which made the turn go on: its words on the right, as Codex's page draws a message from the
       user's side, and under them Hook feedback with its anchor. */
    function paintAside(entry) {
      const hook = String((entry.item && entry.item.label) || '') === 'Hook feedback';
      entry.el.classList.toggle('cx-hook', hook);
      if (!hook) return;
      entry.el.open = true;
      if (!entry.cxHookLabel) {
        entry.cxHookLabel = el('div', 'cx-hook-label');
        entry.cxHookLabel.append(el('span', 'cx-hook-anchor', '\u2693'), el('span', null, 'Hook feedback'));
        entry.el.append(entry.cxHookLabel);
      }
    }

    /* ---- tips drawn over the page, in place of the browser's own ---- */

    let tipBox = null;
    function tip(node, text) {
      if (!node) return;
      node.removeAttribute('title');
      if (text) node.dataset.tip = text; else delete node.dataset.tip;
    }
    function showTip(node) {
      if (!tipBox) { tipBox = el('div', 'cx-tip'); tipBox.setAttribute('role', 'tooltip'); document.body.append(tipBox); }
      tipBox.textContent = node.dataset.tip;
      tipBox.hidden = false;
      const at = node.getBoundingClientRect();
      const w = tipBox.offsetWidth;
      const h = tipBox.offsetHeight;
      tipBox.style.left = `${Math.max(6, Math.min(at.left, window.innerWidth - w - 6))}px`;
      tipBox.style.top = `${at.bottom + 6 + h > window.innerHeight - 6 ? Math.max(6, at.top - h - 6) : at.bottom + 6}px`;
    }
    const hideTip = () => { if (tipBox) tipBox.hidden = true; };
    if (typeof document !== 'undefined') {
      document.addEventListener('mouseover', (e) => {
        const node = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
        if (node && node.dataset.tip) showTip(node); else hideTip();
      });
      document.addEventListener('mouseleave', hideTip);
      document.addEventListener('scroll', hideTip, true);
    }
    /* A reasoning row's title. */
    function paintReasoning(entry, item) {
      const label = entry && entry.el && entry.el.querySelector('summary .label');
      if (label) put(label, reasoningTitle(item && item.text));
    }

    /* ---- the lines over the rows ---- */

    const workOpen = new Map();
    const groupOpen = new Map();
    const repOpen = new Map();
    const workRows = new Map();
    const groupRows = new Map();
    const repRows = new Map();
    const dayRows = new Map();
    const timeOf = new WeakMap();
    function lineRow(cls, onToggle) {
      const r = { el: el('div', cls) };
      r.el.setAttribute('role', 'button');
      r.el.tabIndex = 0;
      r.label = el('span', 'cx-line-label');
      r.chev = el('span', 'chev');
      r.el.append(r.label, r.chev);
      r.el.addEventListener('click', (e) => { e.stopPropagation(); onToggle(); });
      r.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); } });
      return r;
    }
    function workRow(turn) {
      const r = lineRow('cx-work-line', () => { workOpen.set(turn, !r.open); paintTimeline(); });
      r.denied = el('span', 'cx-work-denied');
      r.deniedWords = el('span', '');
      r.denied.append(icon('circle-slash'), r.deniedWords);
      r.el.append(r.denied);
      return r;
    }
    /* Puts `nodes` in front of `anchor`, in their order, moving only those not there already. */
    function placeBefore(anchor, nodes) {
      let at = anchor;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (at.previousElementSibling !== n) at.before(n);
        at = n;
      }
    }
    function drop(map, keep) {
      for (const [k, r] of map) if (!keep.has(k)) { if (r.label) shine(r.label, false); r.el.remove(); map.delete(k); }
    }
    /*
     * The shimmer over a running line's words, as Codex's page has it (codex-timeline.css .cx-shimmer): a light band
     * passes over them at once, then every 3 s. Each time the line comes into sight again (scrolled back to, or the
     * page shown again) the band passes at once, as Codex's page starts its sweep when the line is seen.
     */
    const shining = new Set();
    let sight = null;
    const restart = (node) => { if (typeof node.getAnimations === 'function') for (const a of node.getAnimations()) a.currentTime = 0; };
    function shine(node, on) {
      if (!node || !node.classList || node.classList.contains('cx-shimmer') === !!on) return;
      node.classList.toggle('cx-shimmer', !!on);
      if (!sight && typeof IntersectionObserver === 'function') {
        sight = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting && shining.has(s.target)) restart(s.target); });
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const n of shining) restart(n); });
      }
      if (on) { shining.add(node); if (sight) sight.observe(node); } else { shining.delete(node); if (sight) sight.unobserve(node); }
    }
    /* The words a call's row says as chat.js drew it: its name, what follows it, and the folder it shows in grey. */
    const rowWords = (entry) => (!entry ? '' : [entry.name, entry.summary, entry.dir && !entry.dir.hidden ? entry.dir : null]
      .map((n) => (n ? String(n.textContent || '').trim() : '')).filter(Boolean).join(' '));

    /* Draws the Worked for lines, the groups' lines and the MCP calls' lines, the lines between messages far apart in
       time, and the time under each turn's reply; hides what a closed line holds. */
    function paintTimeline() {
      const entries = (typeof deps.entries === 'function' ? deps.entries() : []).filter((e) => e && e.item && e.el);
      const items = entries.map((e) => e.item);
      const byId = new Map(entries.map((e) => [e.item.id, e]));
      bgRows = backgroundRows();
      stoppedNow = stoppedTurns(items);
      const endedTurns = new Set(items.filter((it) => it.kind === 'figures' && it.turn != null).map((it) => it.turn));
      const folds = workFolds(items);
      const groups = activityGroups(items);
      const reps = repeatRuns(items);
      const inWork = new Map();
      for (const f of folds.values()) for (const id of f.ids) inWork.set(id, f.turn);
      const closedWork = (turn) => turn != null && folds.has(turn) && !(workOpen.has(turn) ? workOpen.get(turn) : false);
      const out = { work: new Set(), group: new Set(), rep: new Set() };
      const lead = new Map();
      const addLead = (id, node) => { const l = lead.get(id) || []; l.push(node); lead.set(id, l); };

      drop(workRows, folds);
      for (const [turn, f] of folds) {
        let r = workRows.get(turn);
        if (!r) { r = workRow(turn); workRows.set(turn, r); }
        r.open = workOpen.has(turn) ? workOpen.get(turn) : false;
        const w = workedWords(f);
        r.el.className = `cx-work-line${r.open ? ' open' : ''}`;
        put(r.label, w.label);
        r.denied.hidden = !w.denied;
        put(r.deniedWords, w.denied);
        r.el.title = '';
        r.el.dataset.tip = w.tip || (r.open ? "Fold this turn's work" : "Show this turn's work");
        r.el.setAttribute('aria-expanded', r.open ? 'true' : 'false');
        addLead(f.before, r.el);
        if (!r.open) for (const id of f.ids) out.work.add(id);
      }

      const groupKeys = new Set(groups.map((g) => g.key));
      drop(groupRows, groupKeys);
      for (const g of groups) {
        let r = groupRows.get(g.key);
        if (!r) { r = lineRow('cx-group-line', () => { groupOpen.set(g.key, !r.open); paintTimeline(); }); groupRows.set(g.key, r); r.mark = el('span', 'cx-row-icon'); r.el.prepend(r.mark); }
        const first = byId.get(g.calls[0]);
        /* The line has the icon of the call Codex's page heads it with, or none (groupIcon). */
        const iconName = groupIcon(g.calls.map((id) => (byId.get(id) || {}).item), stoppedNow);
        if (r.markName !== iconName) { r.markName = iconName; r.mark.replaceChildren(...(iconName ? [icon(iconName)] : [])); }
        r.mark.hidden = !iconName;
        /* A call running alone starts folded, its line saying what it does, as on Codex's page. */
        r.open = groupOpen.has(g.key) ? groupOpen.get(g.key) : g.running && !g.single;
        r.el.className = `cx-group-line${r.open ? ' open' : ''}`;
        put(r.label, g.ownWords ? rowWords(first) : g.label);
        shine(r.label, g.running && !endedTurns.has(g.turn));
        r.el.setAttribute('aria-expanded', r.open ? 'true' : 'false');
        r.el.dataset.tip = r.open ? 'Fold these calls' : 'Show these calls';
        if (closedWork(inWork.get(g.before))) out.work.add(`line:${g.key}`);
        addLead(g.before, r.el);
        for (const id of g.ids) { const e = byId.get(id); if (e) e.el.classList.add('cx-in-group'); }
        if (!r.open) for (const id of g.ids) out.group.add(id);
      }
      for (const e of entries) if (!groups.some((g) => g.ids.includes(e.item.id))) e.el.classList.remove('cx-in-group');
      /* A command running by itself is its own row here; on Codex's page it heads a group of its own, whose line
         shimmers the same while its turn runs. */
      for (const e of entries) {
        const it = e.item;
        const lone = it.kind === 'tool' && it.state === 'running' && isShell(it.name) && !exploreWords(it.actions)
          && !e.el.classList.contains('cx-in-group') && !endedTurns.has(it.turn);
        if (e.head) shine(e.head, lone);
      }

      const repKeys = new Set(reps.map((x) => x.key));
      drop(repRows, repKeys);
      for (const x of reps) {
        let r = repRows.get(x.key);
        if (!r) { r = lineRow('cx-rep-line', () => { repOpen.set(x.key, !r.open); paintTimeline(); }); r.count = el('span', 'cx-rep-count'); r.label.after(r.count); r.mark = el('span', 'cx-row-icon'); r.el.prepend(r.mark); repRows.set(x.key, r); }
        /* The line of a run of calls has the icon of the tool they call, as Codex's page draws it. */
        const repIcon = rowIcon((byId.get(x.before) || {}).item);
        if (r.markName !== repIcon) { r.markName = repIcon; r.mark.replaceChildren(...(repIcon ? [icon(repIcon)] : [])); }
        r.mark.hidden = !repIcon;
        r.open = repOpen.has(x.key) ? repOpen.get(x.key) : false;
        r.el.className = `cx-rep-line${r.open ? ' open' : ''}`;
        put(r.label, x.label);
        put(r.count, `\u00b7 ${x.count} calls`);
        r.el.setAttribute('aria-expanded', r.open ? 'true' : 'false');
        if (closedWork(inWork.get(x.before))) out.work.add(`line:${x.key}`);
        const g = groups.find((y) => y.ids.includes(x.before));
        if (g && !(groupRows.get(g.key) || {}).open) out.group.add(`line:${x.key}`);
        addLead(x.before, r.el);
        if (!r.open) for (const id of x.ids) out.rep.add(id);
      }

      for (const [id, nodes] of lead) { const e = byId.get(id); if (e && e.el.parentNode) placeBefore(e.el, nodes); }
      const live = liveReasoning(items);
      const stopped = stoppedNow;
      for (const e of entries) {
        const id = e.item.id;
        /* A stopped turn's figures go only where no reply carries them (a row of their own). */
        const quiet = stopNote(e.item, stopped);
        if (e.item.kind === 'figures') {
          if (e.row) e.row.classList.toggle('cx-unshown', quiet);
          e.el.classList.toggle('cx-unshown', unshown(e.item, live));
          /* The turn's time stands over its reply when no Worked for line says it, in the words of Codex's page. */
          const own = !folds.has(e.item.turn);
          e.el.classList.toggle('cx-own-dur', own);
          const d = own && typeof e.el.querySelector === 'function' ? e.el.querySelector('.dur') : null;
          if (d) put(d, replyDuration(e.item.durationMs));
        }
        else e.el.classList.toggle('cx-unshown', unshown(e.item, live) || quiet);
        e.el.classList.toggle('cx-work-out', out.work.has(id));
        e.el.classList.toggle('cx-group-out', out.group.has(id));
        e.el.classList.toggle('cx-rep-out', out.rep.has(id));
      }
      for (const [k, r] of groupRows) { r.el.classList.toggle('cx-work-out', out.work.has(`line:${k}`)); }
      for (const [k, r] of repRows) {
        r.el.classList.toggle('cx-work-out', out.work.has(`line:${k}`));
        r.el.classList.toggle('cx-group-out', out.group.has(`line:${k}`));
      }

      const days = daySeparators(items, now());
      drop(dayRows, days);
      for (const [id, d] of days) {
        const e = byId.get(id);
        if (!e || !e.el.parentNode) continue;
        let r = dayRows.get(id);
        if (!r) { r = { el: el('div', 'cx-day') }; r.day = el('span', 'cx-day-day'); r.rest = el('span', 'cx-day-rest'); r.el.append(r.day, r.rest); dayRows.set(id, r); }
        put(r.day, d.day);
        put(r.rest, d.rest);
        const anchor = (lead.get(id) || [])[0] || e.el;
        if (anchor.previousElementSibling !== r.el) anchor.before(r.el);
      }

      const ended = new Set(items.filter((it) => it.kind === 'figures' && it.turn != null).map((it) => it.turn));
      const replies = answers(items);
      const last = new Map();
      for (const e of entries) if (e.item.kind === 'text' && replies.has(e.item.id)) last.set(e.item.turn, e);
      for (const e of entries) if (e.plan) { paintPlan(e); placePlan(e, entries, { ended, last }); }
      for (const e of entries) {
        if (e.review) paintReview(e);
        else if (e.item.kind === 'aside') paintAside(e);
        else if (e.changes) paintChanges(e);
      }

      const shown = new Set(entries);
      for (const e of [...formWaits]) {
        if (shown.has(e)) { placeFormWait(e); continue; }
        if (e.cxFormWait) e.cxFormWait.remove();
        formWaits.delete(e);
      }
      paintParent(null);
      /* While a request waits in its place, the message box is put away, as on Codex's page. */
      if (typeof document !== 'undefined' && document.body) document.body.classList.toggle('cx-request-open', !!openRequest());

      for (const e of entries) {
        if (!e.acts || !e.item || e.item.kind !== 'text') continue;
        let t = timeOf.get(e);
        if (!t) { t = el('span', 'cx-reply-time'); timeOf.set(e, t); }
        put(t, e.item.at ? replyTime(e.item.at, now()) : '');
        if (t.parentNode !== e.acts) e.acts.append(t);
      }
      /* Lines no longer on the page shimmer no more; this is done last, once the lines of this drawing are in place. */
      for (const n of [...shining]) if (!n.isConnected) shine(n, false);
    }

    /* Each second: the time on the rows of commands that run. */
    function tick() {
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      for (const e of entries) if (e && e.item && e.item.kind === 'tool' && e.item.state === 'running' && e.head) paintTool(e, e.item);
    }

    return { paintTool, paintOther, paintReasoning, paintRequest, paintItem, pillTip, paintParent, paintTimeline, tick, clockName };
  }

  return { durationText, timeOfDay, dayParts, replyTime, daySeparators, unwrapShell, shellCommand, exploreWords, callWords, webCommand, rowIcon, clockName, reasoningTitle,
    liveReasoning, unshown, workFolds, stoppedTurns, stopNote, replyDuration, workedWords, groupRole, patchFiles, groupLabel, groupIcon, runningLabel, activityGroups, repeatRuns, otherDetailShown, dividerOf, MODEL_CHANGE_TIP,
    requestButtons, headedRequest, mcpForm, formWords, IMPLEMENT_WORDS, compactionWords, childLine, diffFiles, langOf, create };
}));
