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
  /* How long a command ran, as Codex's page writes it on the command's row: '' under one second; "5s"; "2m 0s", a
     minute and its seconds, the seconds written when they are none; with hours or days, the hours, minutes and seconds
     each, the days only when there are any ("1h 0m 5s"). */
  function elapsedText(ms) {
    const s = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
    if (s < 1) return '';
    if (s < 60) return `${s}s`;
    const d = Math.floor(s / 86400);
    const h = Math.floor(s / 3600) % 24;
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (d > 0 || h > 0) return [d > 0 ? `${d}d` : '', `${h}h`, `${m}m`, `${sec}s`].filter(Boolean).join(' ');
    return `${m}m ${sec}s`;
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
   * log's items in order; a Map of item id to dayParts' words. A quiet reply (one that says only "-", which the page
   * draws as any reply) is a reply here as well, as Codex's page knows no quiet replies.
   */
  const HOUR = 3600e3;
  function daySeparators(items, now) {
    const out = new Map();
    let prev = null;
    let sawUser = false;
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || !(it.kind === 'user' || it.kind === 'text')) continue;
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
  const commandLine = (input) => unwrapShell(typeof input.command === 'string' ? input.command : Array.isArray(input.command) ? input.command.join(' ') : '');
  function shellCommand(raw) {
    const input = inputOf(raw);
    const acts = Array.isArray(input.commandActions) ? input.commandActions.map((a) => (a && typeof a.command === 'string' ? a.command.trim() : '')).filter(Boolean) : [];
    if (acts.length) return acts.join(' && ');
    return commandLine(input);
  }
  /* The line a command was handed to its shell as, as Codex gives it (`/bin/bash -lc 'touch a'`). */
  const rawCommand = (input) => (typeof input.command === 'string' ? input.command.trim() : Array.isArray(input.command) ? input.command.join(' ') : '');
  /* Whether a command was declined: the engine ends its output with these words (src/engines/codex/mapper.js). Codex's
     page names such a command by that line as it is, whatever Codex read it as. */
  const DECLINED_NOTE = 'The command was declined.';
  function declinedCommand(it) {
    if (!it || it.state !== 'error' || !isShell(it.name)) return false;
    const lines = String(it.result || '').split('\n').map((l) => l.trim()).filter(Boolean);
    return lines[lines.length - 1] === DECLINED_NOTE;
  }
  /* What a command printed: its result without the line the engine adds after the output, its exit code or that it was
     declined (src/engines/codex/mapper.js). */
  function commandOutput(it) {
    const lines = String((it && it.result) || '').split('\n');
    const last = String(lines[lines.length - 1] || '').trim();
    if (/^Exit code -?\d+$/.test(last) || last === DECLINED_NOTE) lines.pop();
    return lines.join('\n');
  }
  /* What Codex read a call's command as doing (the view model's actions), none for one that was declined. */
  const actionsOf = (it) => (it && !declinedCommand(it) && Array.isArray(it.actions) ? it.actions : null);

  /*
   * The rows Codex's page draws for one call: a command Codex read as doing several things (several commandActions) is
   * a row for each, as Codex's page makes each of them an item of its own (`<id>:<n>`), each with its own words and
   * icon; any other call is itself. A part is the call with that one action: `cxOf` the call's id, `cxPart` its place.
   * A declined command is one row, named by its line. A file change that touches several files is a row for each file
   * too, in either detail mode, as Codex's page draws each file of a change as a line of its own, with that file's diff
   * under it where its diff shows: the part has the file (`cxFile`, { path, kind }).
   */
  function callParts(it) {
    if (it && it.kind === 'tool' && it.name === 'apply_patch') {
      const files = patchChanges(it);
      if (files.length < 2) return null;
      return files.map((f, n) => ({ ...it, id: `${it.id}:${n}`, cxOf: it.id, cxPart: n, cxFile: f }));
    }
    if (!it || it.kind !== 'tool' || !isShell(it.name) || declinedCommand(it)) return null;
    const input = inputOf(it.input);
    const acts = (Array.isArray(input.commandActions) ? input.commandActions : []).filter((a) => a && typeof a === 'object');
    if (acts.length < 2) return null;
    return acts.map((a, n) => {
      const one = { ...it, id: `${it.id}:${n}`, input: { ...input, commandActions: [a] }, cxOf: it.id, cxPart: n };
      if (VERBS[a.type]) one.actions = [a]; else delete one.actions;
      return one;
    });
  }
  /* The log's items with each call as the rows Codex's page draws for it (callParts). */
  const expandCalls = (items, o = {}) => (Array.isArray(items) ? items : []).flatMap((it) => callParts(it, o) || [it]);
  /* The files a file change's patch touches, in its order, each once: [{ path, kind: 'add' | 'update' | 'delete' }]. */
  function patchChanges(it) {
    const patch = String(inputOf(it && it.input).patchText || '');
    const out = [];
    const seen = new Set();
    for (const m of patch.matchAll(/^\*\*\* (Add|Update|Delete) File: (.+)$/gm)) {
      const p = m[2].trim();
      if (seen.has(p)) continue;
      seen.add(p);
      out.push({ path: p, kind: m[1] === 'Add' ? 'add' : m[1] === 'Delete' ? 'delete' : 'update' });
    }
    if (!out.length && it && it.file) out.push({ path: String(it.file), kind: 'update' });
    return out;
  }
  /* A file change's row, as Codex's page writes a file of it: what was done to the file, then its name as a link to it
     (fileLink): Created notes.txt, Edited report.py, Deleted old.txt; Creating … while it applies, Rejected … once
     refused, Stopped creating … once stopped part way. Once the change went through and its diff shows under the row
     (`open`, in the default detail mode), the row says Created file, Edited file or Deleted file, without the name, which
     heads the diff. */
  const FILE_WORDS = Object.freeze({
    add: { running: 'Creating', done: 'Created', error: 'Rejected', aborted: 'Stopped creating', open: 'Created file' },
    update: { running: 'Editing', done: 'Edited', error: 'Rejected', aborted: 'Stopped editing', open: 'Edited file' },
    delete: { running: 'Deleting', done: 'Deleted', error: 'Rejected', aborted: 'Stopped deleting', open: 'Deleted file' },
  });
  const baseName = (p) => String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p);
  /* A path as one to open: a relative one read against the folder `cwd` the call ran in. */
  const isAbsolute = (p) => /^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(String(p || ''));
  function pathIn(p, cwd) {
    const s = String(p || '').trim();
    if (!s || isAbsolute(s) || !cwd) return s;
    return `${String(cwd).replace(/[\\/]+$/, '')}/${s.replace(/^\.\/+/, '')}`;
  }
  /* The link a row puts on a file's name, as Codex's page does: { text, path, tip, line? }, `text` the name the row
     shows, `path` the file to open, `tip` the path as the call names it, which its tip shows. */
  const fileLink = (text, p, cwd, line) => ({ text: String(text), path: pathIn(p, cwd), tip: String(p).trim(), ...(line > 0 ? { line } : {}) });
  function fileWords(it, { open = false } = {}) {
    const f = (it && it.cxFile) || patchChanges(it)[0];
    if (!f) return null;
    const words = FILE_WORDS[f.kind] || FILE_WORDS.update;
    if (open && it.state === 'done') return { name: words.open, summary: '', icon: ICONS.edit };
    const name = baseName(f.path);
    return { name: words[it.state] || words.done, summary: name, icon: ICONS.edit, link: fileLink(name, f.path, cwdOf(it), firstLine(it.change, f, it.cxPart)) };
  }

  /* What Codex read a command as reading, searching or listing ({ name, summary } in Codex's words), or null for one it
     ran as a command. */
  const VERBS = Object.freeze({ read: 'Read', search: 'Searched', listFiles: 'Listed' });
  /*
   * The skill a file belongs to, as Codex's page finds it in the file's path (relative to `cwd` when it is not
   * absolute): { skillId, pluginId, marketplace, isSystem, definition }, or null for a file of no skill. A skill is a
   * folder under .codex/skills or .agents/skills (also under their .system or _import folder; the folder holding the
   * SKILL.md when it lies deeper), under a plugin's skills folder (plugins/<plugin>/skills/<skill>, and in Codex's
   * cache plugins/cache/<marketplace>/<plugin>/<version>/skills/<skill>), or a plugin whose own folder holds SKILL.md.
   * `definition` says the file is the skill's SKILL.md, which Codex's page counts as a skill loaded.
   */
  function skillInfo(file, cwd) {
    let p = String(file || '').trim().replace(/^\.\/+/, '').replace(/\\/g, '/');
    if (!p) return null;
    if (!p.startsWith('/') && !/^[A-Za-z]:\//.test(p) && cwd) p = `${String(cwd).replace(/\\/g, '/').replace(/\/+$/, '')}/${p}`;
    const seg = p.replace(/\/+$/, '').split('/').filter(Boolean);
    const low = (s) => (s == null ? undefined : String(s).toLowerCase());
    const make = (skillId, pluginId, marketplace, isSystem, rest) => ({ skillId, pluginId, marketplace, isSystem, definition: rest.length === 1 && low(rest[0]) === 'skill.md',
      scripts: low(rest[0]) === 'scripts' });
    for (let n = 0; n < seg.length; n++) {
      if ((low(seg[n]) !== '.codex' && low(seg[n]) !== '.agents') || low(seg[n + 1]) !== 'skills') continue;
      const u = low(seg[n + 2]);
      const c = n + (u === '_import' || u === '.system' ? 3 : 2);
      const at = low(seg[seg.length - 1]) === 'skill.md' && seg.length - 2 >= c ? seg.length - 2 : c;
      if (seg[at]) return make(seg[at], null, null, u === '.system' && at === c, seg.slice(at + 1));
    }
    for (let n = 0; n < seg.length; n++) {
      if (low(seg[n]) !== 'plugins') continue;
      const cache = low(seg[n + 1]) === 'cache';
      const i = n + (cache ? 3 : 1);
      const plugin = seg[i];
      if (plugin == null) continue;
      const o = i + (cache ? 1 : 0);
      const skills = seg.findIndex((s, k) => k > o && low(s) === 'skills');
      const at = skills < 0 ? o : skills + 1;
      const id = skills < 0 ? plugin : seg[at];
      const rest = seg.slice(at + 1);
      if (id && (skills >= 0 || (rest.length === 1 && low(rest[0]) === 'skill.md'))) return make(id, plugin, cache ? seg[n + 2] || null : null, false, rest);
    }
    return null;
  }
  /* A skill's name as Codex's page writes it, its words each with a capital but the small ones after the first (and,
     or, to, up, with), the acronyms it knows in capitals: demo-notes is "Demo Notes". */
  const ACRONYMS = new Set(['GH', 'IA', 'MCP', 'API', 'CI', 'CLI', 'LLM', 'PDF', 'PR', 'RCS', 'UI', 'URL', 'SQL', 'TW', 'GPU', 'CPU']);
  const NAMES = Object.freeze({ openai: 'OpenAI', openaideveloperdocs: 'OpenAI Developer Docs', openapi: 'OpenAPI', github: 'GitHub', imessage: 'iMessage',
    pagerduty: 'PagerDuty', datadog: 'DataDog', sharepoint: 'SharePoint', sqlite: 'SQLite', fastapi: 'FastAPI' });
  const SMALL = new Set(['and', 'or', 'to', 'up', 'with']);
  function skillTitle(id) {
    return String(id || '').split(':').map((part) => part.replace(/[_-]+/g, ' ').split(/\s+/).filter(Boolean).map((w, i) => {
      const up = w.toUpperCase();
      if (ACRONYMS.has(up)) return up;
      if (/s$/i.test(w) && ACRONYMS.has(up.slice(0, -1))) return `${up.slice(0, -1)}s`;
      const low = w.toLowerCase();
      if (NAMES[low]) return NAMES[low];
      return i > 0 && SMALL.has(low) ? low : low[0].toUpperCase() + low.slice(1);
    }).join(' ')).join(': ');
  }
  /* A skill's name: Codex's page names one of its own plugins' skills by the plugin. */
  const DEFENSE = new Set(['codex-security-cloud', 'open-defense-factory']);
  const CURATED = new Set(['openai-curated', 'openai-curated-remote', 'openai-workspace']);
  const skillName = (s) => (s.pluginId === 'defense-factory' && DEFENSE.has(s.skillId) && (s.marketplace == null || CURATED.has(s.marketplace))
    ? 'Daybreak Defense Factory' : skillTitle(String(s.skillId).replace(/_/g, '-')));
  /* The skill whose definition (its SKILL.md) a read is of, as Codex's page finds it (skillInfo), or null. */
  const skillDefinition = (p, cwd) => { const s = skillInfo(p, cwd); return s && s.definition ? s : null; };
  /* How a read of a skill's definition is named: "<skill> skill". */
  const skillOf = (p, cwd) => { const s = skillDefinition(p, cwd); return s ? `${skillName(s)} skill` : ''; };
  /* Codex's own system skill that reads the workspace's internal knowledge, which Codex's page marks apart: while the
     read of its definition runs, the line it heads says Reading Internal Knowledge, not "… skill" (runningLabel); once
     done, its row says Read Internal Knowledge skill, as any skill's. */
  const knowledgeRead = (p, cwd) => { const s = skillDefinition(p, cwd); return !!s && s.isSystem && s.pluginId == null && s.skillId === 'internal-knowledge'; };
  const KNOWLEDGE = 'Internal Knowledge';
  /* `running` is whether the command still runs, which Codex's page says of a search and a listing (Searching for
     total, Listing files in src); a search for nothing in particular is Searched for files, in a folder or not. */
  const RUNNING_VERBS = Object.freeze({ read: 'Read', search: 'Searching', listFiles: 'Listing' });
  function exploreWords(actions, cwd, running = false) {
    const acts = Array.isArray(actions) ? actions.filter((a) => a && VERBS[a.type]) : [];
    if (!acts.length || acts.length !== actions.length) return null;
    const words = (a) => {
      if (a.type === 'read') return skillOf(a.path || a.name, cwd) || a.name || a.path || 'a file';
      if (a.type === 'listFiles') return a.path ? `files in ${a.path}` : 'files';
      if (a.query) return `for ${a.query}${a.path ? ` in ${a.path}` : ''}`;
      return 'for files';
    };
    if (acts.every((a) => a.type === acts[0].type)) return { name: (running ? RUNNING_VERBS : VERBS)[acts[0].type], summary: acts.map(words).join(', ') };
    return { name: 'Explored', summary: acts.map((a) => `${VERBS[a.type].toLowerCase()} ${words(a)}`).join(', ') };
  }

  /*
   * The codicons that stand for the icons Codex's page puts before a call's row and a group's line: a command (a
   * terminal), one that was stopped (a filled square), one that fetches a page from the web with curl (a globe), a read
   * (an open book), a skill's definition read (a wrench), Codex's internal knowledge read, a search of files or of the
   * web (a magnifying glass), a listing (a folder), a file change (a pencil), an MCP server's call (its generic
   * grid), a look at an image (a photo over a tilted card, PHOTOS, which this page draws itself: no codicon is one)
   * and a sub-agent's call (a robot).
   */
  const PHOTOS = 'cx-photos';
  const ICONS = Object.freeze({ command: 'terminal', stopped: 'debug-stop', webCommand: 'globe', read: 'book', skill: 'tools', knowledge: 'library',
    search: 'search', list: 'folder', edit: 'edit', web: 'search', mcp: 'extensions', image: PHOTOS, agent: 'hubot' });
  /* The icon Codex's page puts before a row of images looked at, one or several alike, and before an image Codex could
     not make: a photo, with a sun and a hill in it, over a card tilted the other way, in a 16px frame, as Codex's page
     draws its icons. */
  const PHOTOS_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round">'
    + '<path transform="translate(10.75 6.45) rotate(8)" d="M-4.1-1.06V-2A2.1 2.1 0 0 1-2-4.1H2A2.1 2.1 0 0 1 4.1-2V2A2.1 2.1 0 0 1 2 4.1H1.25"/>'
    + '<g transform="translate(6.2 10.05) rotate(-8)"><rect x="-4.1" y="-4.1" width="8.2" height="8.2" rx="2.1"/><path d="M-4.1 1.9-2.6 0.25A1.4 1.4 0 0 1-0.6 0.15L3.35 3.61"/>'
    + '<circle cx="1.35" cy="-2" r="1.1" fill="currentColor" stroke="none"/></g></g></svg>';
  /* What a command Codex read as reading, searching or listing files is drawn with: the first thing it does, as Codex's
     page draws each of them a row of its own and the first row's icon is the first. */
  function exploreIcon(actions, cwd) {
    const a = (Array.isArray(actions) ? actions : []).find((x) => x && VERBS[x.type]);
    if (!a) return ICONS.read;
    if (a.type === 'search') return ICONS.search;
    if (a.type === 'listFiles') return ICONS.list;
    const p = String(a.path || a.name || '');
    return knowledgeRead(p, cwd) ? ICONS.knowledge : skillDefinition(p, cwd) ? ICONS.skill : ICONS.read;
  }
  /* The folder a call ran in, which a relative path in it is read against. */
  const cwdOf = (it) => { const c = inputOf(it && it.input).cwd; return typeof c === 'string' ? c : ''; };
  /* The link on the name of the file a read is of (fileLink), as Codex's page draws the file a Read row names: a read of
     one file Codex gave the path of, not of a skill's definition, which the row names as the skill. */
  function readLink(it) {
    const acts = actionsOf(it);
    const a = acts && acts.length === 1 && acts[0] && acts[0].type === 'read' ? acts[0] : null;
    if (!a || typeof a.path !== 'string' || !a.path.trim() || skillDefinition(a.path, cwdOf(it))) return null;
    return fileLink(a.name || a.path, a.path, cwdOf(it));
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
  /* What Codex's page says of a command still running once its turn was stopped, its end not known: on its row and
     under its card. */
  const UNKNOWN_END = 'Background terminal status unknown';
  /* A command's words as its shell reads them, quotes taken off; null for a line with more than one command in it or
     anything the shell would read otherwise (a pipe, a redirection, a substitution). */
  function shellWords(command) {
    const out = [];
    let cur = null;
    let quote = '';
    const s = String(command || '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quote) {
        if (c === quote) quote = '';
        else if (c === '\\' && quote === '"' && i + 1 < s.length) cur += s[++i];
        else cur += c;
        continue;
      }
      if (c === "'" || c === '"') { quote = c; cur = cur == null ? '' : cur; continue; }
      if (c === '\\' && i + 1 < s.length) { cur = (cur == null ? '' : cur) + s[++i]; continue; }
      if (/\s/.test(c)) { if (cur != null) out.push(cur); cur = null; continue; }
      if (';&|<>()`$'.includes(c)) return null;
      cur = (cur == null ? '' : cur) + c;
    }
    if (quote) return null;
    if (cur != null) out.push(cur);
    return out;
  }
  /* Whether a command only reads the current date and time, which Codex's page says so of: `date`, with nothing but a
     format (+…) or the flags that choose how it is written. */
  const DATE_FLAGS = new Set(['-u', '--utc', '--universal', '-R', '--rfc-email', '-I']);
  function dateCommand(command) {
    const w = shellWords(command);
    if (!w || !w.length || String(w[0]).split('/').pop() !== 'date') return false;
    return w.slice(1).every((a) => a.startsWith('+') || DATE_FLAGS.has(a) || a.startsWith('-I=') || a.startsWith('--iso-8601') || a.startsWith('--rfc-3339'));
  }
  /* A file's last name, as Codex's page names a script: '' for none, or for the scripts folder itself. */
  const lastName = (p) => { const n = String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || ''; return n === 'scripts' ? '' : n; };
  /* The script of a skill a command runs, as Codex's page finds it: python, python3, bash or sh with, as its first word
     that is not a flag, a file in a skill's scripts folder (skillInfo); { fileName, skillName } or null. */
  const SCRIPT_RUNNERS = new Set(['python', 'python3', 'bash', 'sh']);
  function skillScript(command) {
    const w = shellWords(command);
    if (!w || !w.length || !SCRIPT_RUNNERS.has(lastName(w[0]))) return null;
    const file = w.slice(1).find((a) => a && !a.startsWith('-'));
    if (!file) return null;
    const s = skillInfo(file);
    if (!s || !s.scripts) return null;
    const fileName = lastName(file);
    return fileName ? { fileName, skillName: skillName(s) } : null;
  }
  /* What a web search's row names after "Searched the web for", as Codex's page words it: the page it opened, "'tax' in
     <page>" for a search in a page, else the search's words, their site: filters written after a bar ("rates |
     irs.gov"), the first of several searches with " ..." after it; else the query Codex gave. */
  function siteWords(q) {
    const sites = [];
    const rest = String(q).replace(/\bsite:([^\s]+)/giu, (all, host) => {
      let h = null;
      try { h = new URL(`https://${host}`).hostname.replace(/^www\./u, ''); } catch (_) { h = null; }
      if (h == null) return all;
      if (!sites.includes(h)) sites.push(h);
      return '';
    });
    if (!sites.length) return q;
    const words = rest.replace(/\bOR\b/gu, ' ').replace(/\s+/gu, ' ').trim();
    return words ? `${words} | ${sites.join(' · ')}` : q;
  }
  function webDetail(it) {
    const input = inputOf(it.input);
    const str = (v) => (typeof v === 'string' ? v : '');
    let d = '';
    if (str(input.pattern)) d = str(input.url) ? `'${input.pattern}' in ${input.url}` : `'${input.pattern}'`;
    else if (str(input.url)) d = input.url;
    else {
      const q = str(input.query).trim();
      const all = (Array.isArray(input.queries) ? input.queries : []).map((x) => String(x || '').trim());
      const first = all.find(Boolean) || '';
      d = q ? siteWords(q) : all.length > 1 && first ? `${siteWords(first)} ...` : siteWords(first);
    }
    d = String(d).trim() || str(input.query).trim();
    return d || (Object.keys(input).length ? '' : String(it.summary || '').trim());
  }

  /*
   * How much of a turn's detail the log shows, as Codex's page has it by its conversation detail mode (its setting
   * conversationDetailMode; agentTower.chat.codex.conversationDetailMode here): STEPS_COMMANDS, the default, names each
   * command and opens its card; STEPS_PROSE, the "everyday" one, says only that a command ran ("Ran command", "Running
   * command"), as it says the same of one that failed or was declined, and opens neither a command's card nor a file
   * change's diff, nor draws a turn's change card. Reads, searches, listings, web searches, MCP and other tools'
   * calls, and the groups' lines, say the same in both. STEPS_EXECUTION is drawn as STEPS_COMMANDS, as Codex's page
   * reads it; any other value is the default.
   */
  const DETAIL_MODES = Object.freeze(['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION']);
  const PROSE = 'STEPS_PROSE';
  const detailLevel = (v) => (v === PROSE ? PROSE : 'STEPS_COMMANDS');
  /* A search's words in the everyday mode, as Codex's page writes them while it runs: each word it searches for in
     quotes, those of a pattern that is only words joined by | listed with "and" ("“total” and “rent”"), any other
     pattern quoted as it is. */
  function literalPattern(p) {
    let out = '';
    let esc = false;
    for (const c of String(p)) {
      if (esc) { if (/^[A-Za-z0-9]$/.test(c)) return null; out += c; esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if ('.*+?^${}()|[]'.includes(c)) return null;
      out += c;
    }
    return esc ? null : out;
  }
  function quotedTerms(query) {
    const q = String(query || '');
    const parts = [];
    let from = 0;
    let esc = false;
    for (let i = 0; i < q.length; i++) {
      if (esc) { esc = false; continue; }
      if (q[i] === '\\') { esc = true; continue; }
      if (q[i] === '|') { parts.push(q.slice(from, i)); from = i + 1; }
    }
    const quote = (t) => `“${String(t).replace(/^["']+/, '').replace(/["']+$/, '')}”`;
    if (parts.length) {
      parts.push(q.slice(from));
      const terms = parts.map(literalPattern);
      if (terms.every((t) => t)) return conjunction(terms.map(quote));
    }
    const one = literalPattern(q);
    return quote(one == null ? q : one);
  }
  /*
   * A call's row in Codex's words: { name, summary, icon, after? }, the name in front, the rest after it, the codicon
   * that stands for the icon Codex's page puts before the row, and `after`, words that follow the rest however much of
   * it the row cuts off (how long a command has run); null leaves the row as it is. `item` is the log's item,
   * `background` whether the command runs on after its turn as a background terminal, `stopped` whether the user
   * stopped its turn, `now` the time to count a running command's time to. A command that failed or was declined says
   * so, as Codex's page names a command in its log, in a group or by itself: Command failed (<command>), Declined
   * <the line it was handed to its shell as>. `exploring` is set for a read, search or listing still running in a
   * group while its turn runs, which Codex's page writes as the command it runs (exploringWords). With `prose` (the
   * everyday detail mode, DETAIL_MODES) a command is named only as one, whatever its line and however it ended: Ran
   * command, Running command, Started background terminal, Stopped command; and such a read, search or listing says
   * what it does, as its group's line does (runningLabel). `open` is whether the row is open, which a file change's row
   * is once it went through, as on Codex's page (fileWords). A row that names a file it read or changed has `link`, the
   * file's name as a link to it (fileLink), the name being the rest of its words.
   *
   * How long a command ran follows it as Codex's page writes it (elapsedText, in `after`): Running <command> for 3s while
   * its turn runs, from its start to `now`, else from the time Codex measured (its result's `display.durationMs`): Ran
   * <command> in 2s, Stopped <command> after 2s; nothing under a second. `turnOver` is whether the command's turn has
   * ended, `stopAt` when the user stopped it (0 when not). A command that has ended once its turn is over and that Codex
   * ran in a terminal of its own (its `display.processId`, or one the head lists as a background terminal) is a
   * background terminal, written without its time: Ran <command>, Background terminal finished, or, when the user's
   * stop interrupted it, Background terminal stopped with <command>. A command still running after its turn is over is
   * one too: Started background terminal with <command>. A command that only reads the date and time says so (Checked
   * the current date and time), and one that runs a script of a skill names the script and the skill (Ran script run.py
   * from Fmt skill, Started background terminal running run.py from Fmt skill). A command without a line of its own is
   * named only as one: Ran command, Stopped command.
   */
  function callWords(item, { background = false, stopped = false, now = Date.now(), exploring = false, prose = false, open = true, turnOver = false, stopAt = 0 } = {}) {
    const it = item && typeof item === 'object' ? item : {};
    const name = String(it.name || '');
    if (it.mcp && typeof it.mcp === 'object' && it.mcp.serverTitle) return null;
    if (name === 'websearch') {
      const detail = webDetail(it);
      const verb = it.state === 'running' ? 'Searching the web' : 'Searched the web';
      return { name: verb, summary: detail ? `for ${detail}` : '', icon: ICONS.web };
    }
    if (name === 'apply_patch') {
      /* The patch Codex applied names each file it adds, updates or deletes (src/engines/codex/mapper.js patchTextOf);
         each file is a row (callParts), in the words of fileWords. Its diff shows under it only in the default detail
         mode, so in the everyday one the row always names the file. */
      const fw = fileWords(it, { open: open && !prose });
      if (fw) return fw;
      if (it.state === 'running') return { name: 'Editing files', summary: '', icon: ICONS.edit };
      return { name: 'Edited file', summary: '', icon: ICONS.edit };
    }
    if (!isShell(name)) return toolWords(it);
    const declined = declinedCommand(it);
    const explored = exploreWords(actionsOf(it), cwdOf(it), it.state === 'running');
    if (explored && exploring && it.state === 'running') return { name: prose ? runningLabel(it, { prose }) : exploringWords(it), summary: '', icon: exploreIcon(it.actions, cwdOf(it)) };
    if (explored) { const link = readLink(it); return { ...explored, icon: exploreIcon(it.actions, cwdOf(it)), ...(link ? { link } : {}) }; }
    const command = declined ? rawCommand(inputOf(it.input)) : shellCommand(it.input);
    const shown = (it.display && typeof it.display === 'object') ? it.display : {};
    const running = it.state === 'running';
    const pid = shown.processId != null && shown.processId !== '';
    const exit = Number.isInteger(shown.exitCode) ? shown.exitCode : null;
    /* Stopped part way: stopped where it ran, or still running when the user stopped its turn and ended since. */
    const interrupted = it.state === 'aborted' || (!!stopped && !running && Number(stopAt) > 0 && Number(it.doneAt) > Number(stopAt));
    /* A command still running once the user stopped its turn, or stopped with no exit code once it ran in a terminal of
       its own, is a background terminal whose end Codex has not confirmed, which Codex's page names so, without the
       command, until it ends. */
    if ((running && stopped) || (interrupted && pid && exit == null && it.state !== 'aborted')) return { name: UNKNOWN_END, summary: '', icon: ICONS.stopped };
    const bgRunning = running && (background || turnOver);
    /* In the everyday detail mode Codex's page tells no finished background terminal apart. */
    const bgDone = !prose && !running && turnOver && (pid || background);
    const elapsed = prose ? '' : elapsedText(running && !turnOver ? now - (Number(it.at) || now) : shown.durationMs);
    const time = (word) => (elapsed ? { after: `${word} ${elapsed}` } : {});
    /* A command stopped part way is drawn with a stop; one that fetches from the web, with a globe. */
    const icon = interrupted ? ICONS.stopped : webCommand(command) ? ICONS.webCommand : ICONS.command;
    if (!prose && command && !interrupted) {
      if (it.state === 'error') return declined ? { name: 'Declined', summary: command, icon } : { name: 'Command failed', summary: `(${command})`, icon };
      if (running && !bgRunning) return { name: 'Running', summary: command, icon, ...time('for') };
    }
    if (!declined && dateCommand(command)) {
      if (interrupted) return { name: 'Stopped checking the current date and time', summary: '', icon, ...time('after') };
      if (running) return { name: 'Checking the current date and time', summary: '', icon, ...time('for') };
      return { name: 'Checked the current date and time', summary: '', icon, ...time('in') };
    }
    const script = skillScript(command);
    const said = prose ? '' : script ? `script ${script.fileName} from ${script.skillName} skill` : command;
    if (bgDone && interrupted) return said ? { name: 'Background terminal stopped with', summary: said, icon } : { name: 'Background terminal stopped', summary: '', icon };
    if (bgRunning || bgDone) {
      if (script) return { name: bgRunning ? 'Started background terminal running' : 'Background terminal finished running', summary: `${script.fileName} from ${script.skillName} skill`, icon };
      if (said) return bgRunning ? { name: 'Started background terminal with', summary: said, icon } : { name: 'Ran', summary: said, icon };
      return { name: bgRunning ? 'Started background terminal' : 'Background terminal finished', summary: '', icon };
    }
    if (prose && running) return { name: 'Running command', summary: '', icon };
    if (said) return interrupted ? { name: 'Stopped', summary: said, icon, ...time('after') } : { name: 'Ran', summary: said, icon, ...time('in') };
    if (running) return { name: 'Running command', summary: '', icon, ...time('for') };
    return interrupted ? { name: 'Stopped command', summary: '', icon, ...time('after') } : { name: 'Ran command', summary: '', icon, ...time('in') };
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
  /* The words of a read, search or listing still running in a group while its turn runs, as Codex's page writes the
     row (its running exploration label): the command Codex read the thing out of, trimmed, cut at 500 characters. */
  function exploringWords(it) {
    const a = (Array.isArray(inputOf(it && it.input).commandActions) ? inputOf(it.input).commandActions : []).find((x) => x && typeof x.command === 'string');
    const t = (a ? a.command : shellCommand(it && it.input)).trim();
    return t.length <= 500 ? t : `${t.slice(0, 499)}\u2026`;
  }
  /* A tool's name in the words Codex's page gives a tool it has no words of its own for: lower-case words, split where
     its name changes case, has a digit or anything but a letter or digit ("lookup_order" and "lookupOrder" are
     "lookup order"); `leading` with its first letter a capital, as the first words of a line. */
  function toolName(name, leading = true) {
    const w = String(name || '').replace(/['’]/g, '').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2').split(/[^A-Za-z\d]+/).filter(Boolean).join(' ').toLowerCase();
    return leading && w ? w[0].toUpperCase() + w.slice(1) : w;
  }
  /* The row of a call of any other tool (a dynamic tool's), as Codex's page draws it: the tool's name in those words,
     nothing after it, no icon. null for a call of a tool this page names otherwise. */
  function toolWords(it) {
    return groupRole(it) === 'tool' ? { name: toolName(it.name) || 'Tool', summary: '', icon: '' } : null;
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
  /* The heading of the summary of reasoning that heads what a running turn does now, as Codex's page heads its live
     line with it: the last summary with a heading of its own since the turn's last message (yours or its own), calls
     after it or not; '' for none. `items` are the turn's rows after your last message. A quiet reply is a message of its
     own too. */
  function liveHeading(items) {
    const list = Array.isArray(items) ? items : [];
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      if (!it) continue;
      if (it.kind === 'user' || it.kind === 'text') break;
      if (it.kind !== 'reasoning') continue;
      const title = reasoningTitle(it.text);
      if (title && title !== 'Thinking') return title;
    }
    return '';
  }
  /*
   * Whether Codex's page draws no row for `it`. It lists neither a plan update (update_plan), a sleep nor a reasoning
   * summary in its log, whatever its settings: its conversation detail mode changes how calls read, not these, and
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
   * nothing); 'image' for a look at an image, which neither ends the group nor goes in it, as Codex's page shows the
   * images a turn looked at after the group (imageGalleries); 'card' for the turn's change card (Codex's
   * turn/diff/updated), which comes in where the turn first changed a file and neither ends the group nor goes in it,
   * as Codex's page keeps it out of the turn's calls and draws it after the reply; 'break' for any other, which ends the
   * group. A sleep is not in Codex's page's log, so the calls on either side of it are one group there.
   */
  function groupRole(it) {
    if (!it) return 'break';
    if (it.hidden === true) return 'skip';
    if (it.kind === 'reasoning' || (it.kind === 'other' && it.otherKind === 'reasoning')) return 'skip';
    if (it.kind === 'other' && it.otherKind === 'turn/diff/updated') return 'card';
    if (it.kind === 'permission' && it.decision) return 'skip';
    if (it.kind !== 'tool') return 'break';
    const name = String(it.name || '');
    if (it.questionItem || it.prompt != null || it.subagent) return 'break';
    if (name === 'todowrite' || name === 'sleep') return 'skip';
    if (it.mcp && typeof it.mcp === 'object' && it.mcp.serverTitle) return 'mcp';
    if (name === 'apply_patch') return 'edit';
    if (name === 'websearch') return 'web';
    if (isShell(name)) return exploreWords(actionsOf(it), cwdOf(it)) ? 'explore' : 'command';
    if (name === 'read') return 'image';
    if (['imageGeneration', 'task'].includes(name)) return 'break';
    return 'tool';
  }
  const conjunction = (list) => (list.length <= 1 ? list.join('') : list.length === 2 ? `${list[0]} and ${list[1]}` : `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`);
  /* The files a file change's patch adds, updates or deletes, each once. */
  function patchFiles(it) {
    if (it && it.cxFile) return new Set([it.cxFile.path]);
    const patch = String(inputOf(it && it.input).patchText || '');
    const out = new Set();
    for (const m of patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)) out.add(m[1].trim());
    if (!out.size && it && it.file) out.add(String(it.file));
    return out;
  }
  /* The skill a call read the definition of (a skill loaded, as Codex's page counts it), as a key naming it, or ''. */
  const skillRead = (it) => {
    const acts = groupRole(it) === 'explore' ? actionsOf(it) : null;
    const a = acts && acts.length === 1 && acts[0].type === 'read' ? acts[0] : null;
    const s = a ? skillDefinition(a.path || a.name, cwdOf(it)) : null;
    return s ? `${s.pluginId || ''}\n${s.skillId}` : '';
  };
  /*
   * The words of a group's line, in Codex's order and words: Used <servers> integration, loaded tools (a skill's
   * definition read), edited files, stopped creating files (the files a change stopped part way was adding), read files
   * (reads, searches and listings), ran commands, searched the web (a command fetching a page from the web among it), and then
   * each other tool the group called by its name (toolName), once for each namespace and name; the first part as its
   * own sentence's start.
   * `calls` are the group's counted rows. Codex's page counts the files its changes touched, not the changes, and the
   * skills loaded, not the reads.
   */
  function groupLabel(calls) {
    const roles = calls.map((c) => ({ role: groupRole(c), item: c }));
    const count = (r) => roles.filter((x) => x.role === r).length;
    const sources = [...new Set(roles.filter((x) => x.role === 'mcp').map((x) => String(x.item.mcp.serverTitle)))];
    const parts = [];
    if (sources.length) parts.push([`Used ${conjunction(sources)} integration${sources.length === 1 ? '' : 's'}`, `used ${conjunction(sources)} integration${sources.length === 1 ? '' : 's'}`]);
    const plural = (n, one, other) => (n === 1 ? one : other);
    const skills = new Set(roles.map((x) => skillRead(x.item)).filter(Boolean));
    if (skills.size) parts.push(plural(skills.size, ['Loaded a tool', 'loaded a tool'], ['Loaded tools', 'loaded tools']));
    const files = new Set(roles.filter((x) => x.role === 'edit').flatMap((x) => [...patchFiles(x.item)]));
    /* The files a change stopped part way was creating, which Codex's page says it stopped creating, not edited. */
    const stoppedNew = new Set(roles.filter((x) => x.role === 'edit' && x.item.state === 'aborted')
      .flatMap((x) => (x.item.cxFile ? [x.item.cxFile] : patchChanges(x.item)).filter((f) => f.kind === 'add').map((f) => f.path)));
    const edited = files.size - stoppedNew.size;
    if (count('edit') && (edited > 0 || !files.size)) parts.push(plural(Math.max(1, edited), ['Edited a file', 'edited a file'], ['Edited files', 'edited files']));
    if (stoppedNew.size) parts.push(plural(stoppedNew.size, ['Stopped creating a file', 'stopped creating a file'], ['Stopped creating files', 'stopped creating files']));
    if (roles.some((x) => x.role === 'explore' && !skillRead(x.item))) parts.push(['Read files', 'read files']);
    /* A command that fetches a page from the web, running or ended with exit code 0, counts as searching the web. */
    const fetches = roles.filter((x) => x.role === 'command' && webCommand(shellCommand(x.item.input))
      && (x.item.state === 'running' || (x.item.display && x.item.display.exitCode === 0))).length;
    const commands = count('command') - fetches;
    if (commands > 0) parts.push(plural(commands, ['Ran a command', 'ran a command'], ['Ran commands', 'ran commands']));
    if (count('web') || fetches) parts.push(['Searched the web', 'searched the web']);
    /* Each tool once, by its namespace and its name (the engine gives the two apart: name the tool's own, namespace
       beside it), named by its name alone. */
    const named = new Map(roles.filter((x) => x.role === 'tool').map((x) => [`${String(x.item.namespace || '')}\n${String(x.item.name || '')}`, String(x.item.name || '')]));
    for (const n of named.values()) parts.push([toolName(n) || 'Tool', toolName(n, false) || 'tool']);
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
    if (role === 'explore') return exploreIcon(it.actions, cwdOf(it)) === ICONS.skill ? 'skill' : 'explore';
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
  /* What a call still running says on the line of its group, as Codex's page heads a running group with the call
     running last: Searching the web for <query>, Editing files, the MCP tool's words (what it says it is doing, else
     its title or name, as the call's row says them), a command that reads, searches or lists files in the present
     tense (Reading report.py, Searching for total, Listing files in src folder, Reading Internal Knowledge for Codex's
     own skill of that name, knowledgeRead), named by the last thing it does, any other command Running <command>, and
     any other tool its name (toolName). A command alone heads its group with its
     own row (activityGroups). With `prose` (the everyday detail mode) any other command is Running command, and a
     search names what it looks for in quotes (quotedTerms). */
  function runningLabel(item, { prose = false } = {}) {
    const it = item && typeof item === 'object' ? item : {};
    const role = groupRole(it);
    if (role === 'mcp') return String(it.mcp.invoking || it.mcp.toolTitle || it.mcp.tool || it.summary || it.name || 'tool');
    if (role === 'edit') return 'Editing files';
    if (role === 'web') {
      const w = callWords({ ...it, state: 'running' });
      return w ? [w.name, w.summary].filter(Boolean).join(' ') : '';
    }
    if (role === 'command') { const c = shellCommand(it.input).trim(); return prose || !c ? 'Running command' : `Running ${c}`; }
    if (role === 'tool') return toolName(it.name) || 'Tool';
    if (role !== 'explore') return '';
    const a = it.actions.filter((x) => x && VERBS[x.type]).pop();
    if (a.type === 'read') return `Reading ${knowledgeRead(a.path || a.name, cwdOf(it)) ? KNOWLEDGE : skillOf(a.path || a.name, cwdOf(it)) || a.name || a.path || 'a file'}`;
    /* A search in a folder names the folder before what it looks for, as Codex's page does, whatever the path names; the
       folder it runs in (".", "./") names none. */
    const folder = a.type === 'search' ? String(a.path || '').trim().replace(/^\.\/+/, '').replace(/\\/g, '/') : '';
    if (folder && folder !== '.') return `Searching files in ${folder} folder`;
    if (a.type === 'search') return a.query ? `Searching for ${prose ? quotedTerms(a.query) : a.query}` : 'Searching files';
    return a.path ? `Listing files in ${a.path} folder` : 'Listing files';
  }
  /* What kind of thing a running group's line says, which decides how its words change (the page's handoff): a
     command's, a read's, a search's or a listing's, a file change's and a web search's words have one each, as Codex's
     page gives them an action; an MCP call's and another tool's have none. */
  const ACTION_ROLES = new Set(['command', 'explore', 'edit', 'web']);
  const actionOf = (it) => (it && ACTION_ROLES.has(groupRole(it)) ? `${groupRole(it)}:${rowIcon(it)}` : '');
  /*
   * The groups of calls next to each other, as Codex's page draws them: [{ key, turn, before, ids, calls, label,
   * action, running, live, single, ownWords }], `before` the id of the group's first row, `ids` every row it holds,
   * `calls` the ids of the calls it counts. A group of one call that has ended is left out, its row standing by itself,
   * as Codex's page draws it once its line is no longer live, live or reopened alike, a call to an MCP server too; only
   * a file change that touches more than one file stays a group ("Edited files"). A call still running is a group of
   * one (`single`), except a command, whose own row heads its group there and so stands as it is. While a group runs its
   * line says what the call running last does (runningLabel, `action` the kind of thing that is, actionOf); once done,
   * what the group did (groupLabel). A call of any other tool running alone (`ownWords`) is headed by the words its row
   * says; the page reads them from the row (rowWords). A sub-agent's call and an image made end a group (groupRole), so
   * each stands by itself while it runs too, as Codex's page draws them; a look at an image is in no group and parts
   * none.
   *
   * `live` is the turn still running, whose last group Codex's page keeps live between its calls: a group still, one of
   * one call too (but a command's), its line saying what it said last (`label` '', which the page keeps) until a call in
   * it runs again, something else comes after it, or the turn ends. `prose` is the everyday detail mode, in which a
   * running line speaks of a command only as one (runningLabel).
   */
  const RUNNING_ALONE = new Set(['mcp', 'web', 'edit', 'explore', 'tool']);
  function activityGroups(items, { live = null, prose = false } = {}) {
    const out = [];
    let cur = null;
    const close = (last) => {
      if (!cur) return;
      while (cur.rows.length && groupRole(cur.rows[cur.rows.length - 1]) === 'skip') cur.rows.pop();
      const calls = cur.rows.filter((r) => groupRole(r) !== 'skip');
      const role = calls.length === 1 ? groupRole(calls[0]) : '';
      const lastRun = [...calls].reverse().find((c) => c.state === 'running') || null;
      const liveHere = !!last && live != null && cur.turn === live && !(calls.length === 1 && role === 'command');
      const single = calls.length === 1 && (!!lastRun || liveHere) && RUNNING_ALONE.has(role);
      const alone = calls.length === 1 && !single && !(role === 'edit' && patchFiles(calls[0]).size > 1);
      if (calls.length && !alone) {
        out.push({ key: `g:${calls[0].id}`, turn: cur.turn, before: cur.rows[0].id, ids: cur.rows.map((r) => r.id), calls: calls.map((c) => c.id),
          label: lastRun ? runningLabel(lastRun, { prose }) : liveHere ? '' : groupLabel(calls), action: lastRun ? actionOf(lastRun) : '',
          running: !!lastRun, live: liveHere, single, ownWords: single && !!lastRun && role === 'tool' });
      }
      cur = null;
    };
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || !it.id) continue;
      const role = groupRole(it);
      if (role === 'image' || role === 'card') { if (cur && it.turn !== cur.turn) close(false); continue; }
      if (role === 'break' || (cur && it.turn !== cur.turn)) { close(false); if (role === 'break') continue; }
      if (role === 'skip' && !cur) continue;
      if (!cur) cur = { turn: it.turn, rows: [] };
      cur.rows.push(it);
    }
    close(true);
    return out;
  }
  /*
   * The images a turn looked at, as Codex's page shows them: one gallery of all the images the turn looked at since
   * your message, where the first of them was looked at, after the group of calls under way then, which goes on past
   * it as one group: [{ key, ids, after }], `ids` the rows of the images in order, `after` the id of the last row of
   * that group ('' when none was under way), the gallery following it. `items` as activityGroups'.
   */
  function imageGalleries(items) {
    const out = [];
    let run = null;
    let gallery = null;
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || !it.id) continue;
      if (it.kind === 'user' || (gallery && it.turn !== gallery.turn)) gallery = null;
      const role = groupRole(it);
      if (role === 'card') continue;
      if (role === 'image') {
        if (run && it.turn !== run.turn) run = null;
        if (gallery) { gallery.ids.push(it.id); continue; }
        gallery = { key: `i:${it.id}`, turn: it.turn, ids: [it.id], run };
        out.push(gallery);
        continue;
      }
      if (role === 'break' || (run && it.turn !== run.turn)) { run = null; if (role === 'break') continue; }
      if (role === 'skip' && !run) continue;
      if (!run) run = { turn: it.turn, ids: [] };
      if (role !== 'skip') run.ids.push(it.id);
    }
    return out.map((g) => ({ key: g.key, ids: g.ids, after: g.run && g.run.ids.length ? g.run.ids[g.run.ids.length - 1] : '' }));
  }
  /* The words of a gallery's row: Viewed an image, Viewed N images. */
  const galleryWords = (n) => (n === 1 ? 'Viewed an image' : `Viewed ${n} images`);
  /* What an MCP call is named by in its group: the tool's own words, as the row says them after the server's name. */
  const mcpWords = (it) => String((it.mcp && (it.mcp.toolTitle || it.mcp.tool)) || it.summary || it.name || 'tool');
  /* What joins a call to the run of calls before it, as Codex's page joins them inside a group: a call to an MCP
     server's tool that ended well, by server and tool; a command that ran to exit code 0 without being asked about, by
     its folder and its line. '' for a call that joins none, and parts any run it falls in: one still running, one that
     failed, any other. */
  function runKey(it) {
    if (!it || it.state !== 'done') return '';
    const role = groupRole(it);
    if (role === 'mcp') return `mcp\n${it.mcp.server || it.mcp.serverTitle}\n${it.mcp.tool || ''}`;
    if (role !== 'command' || it.permissionItem || !(it.display && it.display.exitCode === 0)) return '';
    const command = shellCommand(it.input);
    return command ? `run\n${String(inputOf(it.input).cwd || '')}\n${command}` : '';
  }
  /*
   * The calls of a group one after another that Codex's page folds under one line (two or more): calls to the same tool
   * of an MCP server, "<tool> · N calls", and runs of the same command, "<command> · N runs": [{ key, before, ids, label,
   * count, unit }]. Only a group's calls fold so; rows it holds without counting do not part them. `items` are the log's
   * items, each call as the rows Codex's page draws for it (expandCalls). With `prose` (the everyday detail mode) a run
   * of a command is "Ran command · N runs", as its rows name it.
   */
  function repeatRuns(items, { prose = false } = {}) {
    const list = Array.isArray(items) ? items.filter((it) => it && it.id) : [];
    const byId = new Map(list.map((it) => [it.id, it]));
    const out = [];
    for (const g of activityGroups(list)) {
      let run = null;
      const close = () => { if (run && run.calls >= 2) out.push({ key: `r:${run.ids[0]}`, before: run.ids[0], ids: run.ids.slice(0, run.last + 1), label: run.label, count: run.calls, unit: run.unit }); run = null; };
      for (const id of g.ids) {
        const it = byId.get(id);
        if (!it) continue;
        if (groupRole(it) === 'skip') { if (run) run.ids.push(id); continue; }
        const key = runKey(it);
        if (run && key && run.key === key) { run.ids.push(id); run.calls += 1; run.last = run.ids.length - 1; continue; }
        close();
        if (key) run = { key, ids: [id], calls: 1, last: 0, label: key.startsWith('mcp\n') ? mcpWords(it) : prose ? 'Ran command' : shellCommand(it.input), unit: key.startsWith('mcp\n') ? 'calls' : 'runs' };
      }
      close();
    }
    return out;
  }

  /* A compaction's line in Codex's words: Compacting context while it runs, Context automatically compacted or Context
     compacted once done, Compaction interrupted when it did not finish. In the everyday detail mode (`prose`) Codex's
     page speaks of optimizing the conversation: Optimizing the conversation, Optimized the conversation, Optimization
     interrupted; one asked for is Context compacted in both. One that has run LONG_COMPACTION ms (from the item's time,
     when it started, to `now`) says so after its words, " · This can take a few minutes", as Codex's page reassures
     the user then. */
  const LONG_COMPACTION = 10000;
  const LONG_WORDS = ' \u00b7 This can take a few minutes';
  const longCompaction = (it, now) => it.status === 'running' && Number(it.at) > 0 && Number(now) - Number(it.at) >= LONG_COMPACTION;
  function compactionWords(item, { prose = false, now = Date.now() } = {}) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.status === 'running') return `${prose ? 'Optimizing the conversation' : 'Compacting context'}${longCompaction(it, now) ? LONG_WORDS : ''}`;
    if (it.status === 'completed') return it.trigger === 'manual' ? 'Context compacted' : prose ? 'Optimized the conversation' : 'Context automatically compacted';
    return prose ? 'Optimization interrupted' : 'Compaction interrupted';
  }
  /* A sub-agent's line, as Codex's page writes what it did: "Verify totals finished", "… started working", "… failed",
     "… stopped"; `child` is the view model's subagent ({ title, status, said }). Its words follow `said`: a sub-agent
     stopped once its parent's turn was over has no line of its own on Codex's page, so its line keeps what it said. */
  /* Interrupted and unavailable (one Codex could not find) are words of their own, as Codex's page has them; a message
     a sub-agent sent (`said` 'message') is a line of its own: Sent message to <its name>, Sent message to parent for
     one without a name. */
  const CHILD_WORDS = Object.freeze({ running: 'started working', done: 'finished', failed: 'failed', stopped: 'stopped', interrupted: 'interrupted',
    unavailable: 'unavailable', updated: 'updated' });
  function childLine(child) {
    const c = child && typeof child === 'object' ? child : {};
    const title = String(c.title || '').trim();
    if (c.said === 'message') return title ? `Sent message to ${title}` : 'Sent message to parent';
    return `${title || 'Agent'} ${CHILD_WORDS[c.said || c.status] || 'updated'}`;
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
  /* A request routed to another model to reduce the risk of cyber abuse ends its line with a button, whose tip says so
     and where to ask for a review, the address a link, as Codex's page has it: { label, lines: [[text | { link, href }]] },
     `label` the button's name (the tip's first line), or null for a line without that warning. */
  const REVIEW_LINK = 'chatgpt.com/cyber';
  function reroutedWarning(item) {
    const it = item && typeof item === 'object' ? item : {};
    const text = it.otherKind === 'model/rerouted' ? String(it.text || '').trim() : '';
    if (!text) return null;
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    return {
      label: lines[0],
      lines: lines.map((l) => {
        const at = l.indexOf(REVIEW_LINK);
        return at < 0 ? [l] : [l.slice(0, at), { link: REVIEW_LINK, href: `https://${REVIEW_LINK}` }, l.slice(at + REVIEW_LINK.length)].filter((p) => p !== '');
      }),
    };
  }

  /* The line a turn draws while Codex reconnects to the model, as Codex's page draws it in the log: Reconnecting 2/5,
     Server is busy, reconnecting 2/5 when the server is overloaded, else Codex's message as it is; the next reconnect
     of the turn takes the same line. `retry` is the head's (the view model's retry: attempt, error, and, when the engine
     gives them, maxAttempts, serverBusy, details, message). { text, details } or null. Without maxAttempts the count is
     read from Codex's message, as Codex's page reads it. */
  const RECONNECT = /Reconnecting(?:\.\.\.)?\s+(\d+)\/(\d+)/;
  function reconnectWords(retry) {
    const r = retry && typeof retry === 'object' ? retry : null;
    if (!r || !(Number(r.attempt) > 0)) return null;
    const said = String(r.message || '').trim();
    const error = String(r.error || '').trim();
    const read = RECONNECT.exec(said || error);
    const n = Number(r.maxAttempts) > 0 ? Number(r.attempt) : read ? Number(read[1]) : null;
    const m = Number(r.maxAttempts) > 0 ? Number(r.maxAttempts) : read ? Number(read[2]) : null;
    const progress = n != null && m != null ? `${n}/${m}` : '';
    const text = r.serverBusy === true ? `Server is busy, reconnecting${progress ? ` ${progress}` : ''}`
      : progress ? `Reconnecting ${progress}` : said || error.split('\n')[0];
    const details = typeof r.details === 'string' ? r.details.trim() : '';
    return text ? { text, details } : null;
  }
  /* Whether a notice is the error a turn ended with because the server was busy (the view model's errorKind
     serverBusy), under which Codex's page offers to retry the turn while it is the conversation's last. */
  const busyNotice = (item) => !!item && item.kind === 'notice' && item.errorKind === 'serverBusy';

  /*
   * What a folded aside says on its one line, as Codex's page folds a hook's feedback and a notice Agent Tower sent
   * (codex-timeline.css): a notice as "Agent Tower notice: " and its lines, a hook's feedback its lines alone, each line
   * without a list's mark, the empty ones left out, the sessions' keys in brackets taken out, joined by " · ". null
   * for an aside folded otherwise.
   */
  const NOTICE_LABEL = 'Agent Tower notice';
  const SESSION_KEY = /\s\((?:codex:|opencode(?:-plus)?:|claude:)?(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ses_[0-9A-Za-z]+)\)/g;
  function asideFold(item) {
    const label = String((item && item.label) || '');
    if (label !== 'Hook feedback' && label !== NOTICE_LABEL) return null;
    const kept = String((item && item.text) || '').replace(SESSION_KEY, '').split(/\r?\n/).map((l) => l.trim().replace(/^[-*]\s+/, '')).filter(Boolean);
    return `${label === NOTICE_LABEL ? `${NOTICE_LABEL}: ` : ''}${kept.join(' · ')}`;
  }

  /* A time in full, as Codex's page writes it in the tip of the time under a reply: "Tuesday, November 10, 2026 at
     2:05:33 AM UTC". */
  function fullTime(ms) {
    const t = Number(ms);
    if (!Number.isFinite(t) || t <= 0) return '';
    try { return new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'long' }).format(new Date(t)); } catch (_) { return new Date(t).toString(); }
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
  /* What the everyday detail mode (`prose`) changes in a request, as Codex's page draws it there: { command, reason,
     edit }. `command` for a command's (headed Terminal by the engine), headed ASK_PERMISSION and offered no rule for
     similar commands; `reason` when its question is a reason Codex gave, not the engine's own question, which then
     stands without the command; `edit` for a file change's, which shows no diff. */
  const ASK_PERMISSION = 'Ask permission';
  const OWN_QUESTION = /^(?:Allow Codex to run this command\?|Do you want .+ to run this command\?)$/;
  function everydayRequest(req, prose) {
    const r = req && typeof req === 'object' ? req : {};
    const heading = String(r.heading || '').trim();
    const title = String(r.title || '').trim();
    const command = !!prose && heading === 'Terminal';
    return { command, reason: command && !!title && !OWN_QUESTION.test(title), edit: !!prose && heading === 'Edit files' };
  }
  /*
   * The icon before the words that head a request while it waits, as Codex's page heads its own: a terminal for a
   * command's (Terminal), a hand for one in the everyday detail mode (Ask permission), a pencil for a file change's
   * (Edit files); '' for any other. HAND is drawn by this page (no codicon is a hand): an open hand, its four fingers up
   * and its thumb out, in lines, on a 16px grid that its cell scales (codex-timeline.css).
   */
  const HAND = 'cx-hand';
  const HAND_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M5.4 8.4V4.3a.85.85 0 0 1 1.7 0v3.3M7.1 7.3V3.1a.85.85 0 0 1 1.7 0v4.2M8.8 7.3V3.7a.85.85 0 0 1 1.7 0v3.9"/>'
    + '<path d="M10.5 7.6V5.3a.85.85 0 0 1 1.7 0v4.6a4.2 4.2 0 0 1-4.2 4.2h-.4c-1.4 0-2.4-.6-3.2-1.8L2.9 9.8a.9.9 0 0 1 1.45-1.05L5.4 10"/></g></svg>';
  function requestIcon(req, prose) {
    const heading = String((req && req.heading) || '').trim();
    if (heading === 'Terminal') return prose ? HAND : 'terminal';
    if (heading === 'Edit files') return 'edit';
    return '';
  }
  /* Whether a notice is the line Codex's page draws across the log when the account's usage limit stops a turn (the view
     model gives it errorKind usageLimit): centred words after an ⓘ, a rule on either side. */
  const usageLimitNotice = (item) => !!item && item.kind === 'notice' && item.errorKind === 'usageLimit';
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
  /* A question Codex asked, once answered, as Codex's page lists it under its row: [{ question, answer }] for each of
     its questions (a field, not the box for an answer of one's own), the question's words (the field's description,
     else its title) and its answer, the label of the option picked or the words typed in its own box, null when it got
     none (a question skipped), undefined when it was answered with answers not known here (a conversation reopened
     whose history does not give them). `values` are the answers by field key, as the form gives them. */
  function askedAnswers(item, values) {
    const fields = (item && Array.isArray(item.fields) ? item.fields : []).filter((f) => f && f.key != null && !f.otherOf);
    if (!(values && typeof values === 'object') && item && item.decision === 'answered') return fields.map((f) => ({ question: String(f.description || f.title || ''), answer: undefined }));
    const v = values && typeof values === 'object' ? values : {};
    const label = (f, x) => ((Array.isArray(f.options) ? f.options : []).find((o) => o && o.value === x) || { label: String(x) }).label;
    return fields.map((f) => {
      const own = f.otherKey && typeof v[f.otherKey] === 'string' ? v[f.otherKey].trim() : '';
      const raw = v[f.key];
      let answer = own || null;
      if (!answer && Array.isArray(raw) && raw.length) answer = raw.map((x) => label(f, x)).join(', ');
      else if (!answer && f.type === 'boolean' && typeof raw === 'boolean') answer = raw ? 'Yes' : 'No';
      else if (!answer && raw != null && !Array.isArray(raw) && String(raw).trim()) answer = label(f, raw);
      return { question: String(f.description || f.title || ''), answer };
    });
  }
  /* The row of a question Codex asked once it is answered, in the words of Codex's page. */
  const askedWords = (n) => `Asked ${n} question${n === 1 ? '' : 's'}`;
  /* The words of a question that got no answer, as Codex's page writes them in its place. */
  const NO_ANSWER = 'No answer provided';
  /* The calls an MCP server's form waits on, as a Set of their ids: while a form is not answered, the call still running
     that asked for it (the one whose question it is, `questionItem`), or where no call names it, each call of the form's
     server still running in the form's turn. Codex's page draws none of them while the form waits, only the form's own
     line, and the call once the form is answered. */
  function heldCalls(items) {
    const out = new Set();
    const list = Array.isArray(items) ? items : [];
    for (const q of list) {
      const form = q && !q.decision ? mcpForm(q) : null;
      if (!form) continue;
      const named = list.filter((it) => it && it.kind === 'tool' && it.questionItem === q.id);
      const calls = named.length ? named : list.filter((it) => it && it.kind === 'tool' && it.turn === q.turn && it.mcp && it.mcp.server === form.server);
      for (const it of calls) if (it.state === 'running') out.add(it.id);
    }
    return out;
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
  /*
   * The part of a change (the view model's, with its rows) that is of one file, `file` ({ path }, a part's cxFile) the
   * `n`-th the change names: its rows from the row that names it to the next file's, as Codex's page draws each file of a
   * change under its own row. The whole change when it names no file so.
   */
  function fileChange(change, file, n) {
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    const heads = [];
    rows.forEach((r, i) => { if (r && r.k === 'f' && !/^Move to /.test(String(r.t || ''))) heads.push(i); });
    if (!heads.length) return change;
    const named = heads.findIndex((i) => { const m = /^(?:Add|Update|Delete) (.+)$/.exec(String(rows[i].t || '')); return !!m && !!file && m[1].trim() === String(file.path).trim(); });
    const at = named >= 0 ? named : Number.isInteger(n) && n >= 0 && n < heads.length ? n : -1;
    if (at < 0) return change;
    const last = at === heads.length - 1;
    return { ...change, rows: rows.slice(heads[at], last ? rows.length : heads[at + 1]), more: last ? change.more : 0 };
  }
  /* The line a link to a file a change touched opens it at, as Codex's page opens it: the first line it added, else the
     first it removed, else the first. */
  function firstLine(change, file, n) {
    if (!change) return 0;
    const rows = diffFiles(fileChange(change, file, n)).flatMap((f) => f.rows);
    const added = rows.find((r) => r.k === '+');
    const removed = rows.find((r) => r.k === '-');
    return Number((added || removed || { n: 1 }).n) || 1;
  }
  /* The lines a change added to and removed from one of its files (fileChange), as the file's row counts them. */
  function fileCounts(change, file, n) {
    const files = diffFiles(fileChange(change, file, n));
    return files.reduce((t, f) => ({ added: t.added + f.added, removed: t.removed + f.removed }), { added: 0, removed: 0 });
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
   * (the conversation's head, with `status` and `background`), now() (the host's time), clock() (the time animations go
   * by, the page's own when not given) }.
   */
  function create(deps) {
    const { el } = deps;
    /* A codicon by its name (deps.icon), and PHOTOS as this page draws it. */
    const icon = (name) => {
      if (name !== PHOTOS && name !== HAND) return deps.icon(name);
      const s = el('span', name);
      s.setAttribute('aria-hidden', 'true');
      s.innerHTML = name === HAND ? HAND_SVG : PHOTOS_SVG;
      return s;
    };
    const now = () => (typeof deps.now === 'function' ? deps.now() : Date.now());
    const head = () => (typeof deps.head === 'function' ? deps.head() : null);
    if (typeof document !== 'undefined' && document.body) document.body.classList.add('cx-tl');
    /* Codex's page has no line over its message box saying a turn works and for how long, nor which calls run out of
       view: on a Codex page chat.js's status line is put away while it says so (codex-timeline.css), the log's
       Thinking line and running group's line saying what the turn does. It stays for what Codex's page does write
       there, Sleeping in a Persistent turn (media/codex-cmds.js), which this marks cx-sleeping, and for a retry or a
       wait, which are not a working line. */
    if (typeof document !== 'undefined' && typeof MutationObserver === 'function' && typeof document.getElementById === 'function') {
      const status = document.getElementById('status');
      if (status) {
        const mark = () => status.classList.toggle('cx-sleeping', /^Sleeping\b/.test(String(status.textContent || '')));
        new MutationObserver(mark).observe(status, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        mark();
      }
    }

    /* The ids of the rows whose commands run on as background terminals. */
    const backgroundRows = () => {
      const h = head();
      return new Set((h && Array.isArray(h.background) ? h.background : []).filter((b) => b && b.kind === 'shell' && b.itemId).map((b) => b.itemId));
    };
    let bgRows = new Set();
    /* The turns the user stopped, as the last drawing of the log found them (stoppedTurns), with the time each was
       stopped; and the turns that have ended. */
    let stoppedNow = new Set();
    let stopAtNow = new Map();
    let endedNow = new Set();
    /* What callWords is told of a row's turn: stopped, when, and over. */
    const turnOf = (it) => ({ stopped: stoppedNow.has(it.turn), stopAt: stopAtNow.get(it.turn) || 0, turnOver: endedNow.has(it.turn) });
    /* The rows (calls or their parts) of reads, searches and listings still running in a group while their turn runs,
       as the last drawing of the log found them; they say the command they run (callWords' `exploring`). */
    let exploringNow = new Set();
    /* How many images the gallery a row of an image heads holds, as the last drawing of the log found them. */
    let galleryCounts = new Map();
    /* The conversation detail mode the log is drawn in (DETAIL_MODES), which the host sends ('cxTimelineDetail',
       chat/src/host/codex-timeline.js) once this page says it is there ('cxTimelineReady') and whenever the setting
       changes; the default until then. A change draws the log again, its rows drawn so far as well, as Codex's page
       draws its conversations anew in the mode chosen. The page is marked cx-prose in the everyday mode. */
    let detail = 'STEPS_COMMANDS';
    const prose = () => detail === PROSE;
    function setDetail(mode) {
      const next = detailLevel(mode);
      if (next === detail) return false;
      detail = next;
      if (typeof document !== 'undefined' && document.body) document.body.classList.toggle('cx-prose', prose());
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      for (const e of entries) {
        if (!e || !e.item || !e.el) continue;
        if (e.item.kind === 'tool' && e.head) paintTool(e, e.item);
        else if (e.item.kind === 'compaction') paintCompaction(e, e.item);
        else if (e.item.kind === 'permission') paintRequest(e, e.item);
      }
      paintTimeline();
      return true;
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('message', (ev) => { const m = ev && ev.data; if (m && m.type === 'cxTimelineDetail') setDetail(m.mode); });
    }
    if (deps.api && typeof deps.api.postMessage === 'function') deps.api.postMessage({ type: 'cxTimelineReady' });

    /* ---- a call's row ---- */

    const put = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
    /* The icon before a call's row, none for '' (the row's words then start where the icon would stand). */
    function markIcon(entry, name) {
      if (!entry.cxIcon) { entry.cxIcon = el('span', 'cx-row-icon'); entry.head.prepend(entry.cxIcon); }
      if (entry.cxIconName !== name) { entry.cxIconName = name; entry.cxIcon.replaceChildren(...(name ? [icon(name)] : [])); }
      entry.cxIcon.hidden = !name;
    }
    /* The part of a call whose row is chat.js's own, when Codex's page draws the call as several rows (callParts): the
       first that runs a command, whose card the row keeps, else the first; the others are rows of this page's
       (partRow). { parts, host }, or null for a call drawn as one row. */
    function partsOf(item) {
      const parts = callParts(item);
      if (!parts) return null;
      const n = parts.findIndex((p) => !p.actions);
      return { parts, host: n >= 0 ? n : 0 };
    }
    /* A class the drawing of the log gives a row (in a group, folded away, not drawn), kept on the row as well: chat.js
       writes a row's classes anew whenever it draws the row, as on a click that opens or folds it, and paintTool puts
       these back then, before the log is drawn again. */
    function mark(node, cls, on) {
      node.classList.toggle(cls, !!on);
      (node.cxMarks || (node.cxMarks = {}))[cls] = !!on;
    }
    const marksBack = (node) => { for (const [cls, on] of Object.entries(node.cxMarks || {})) node.classList.toggle(cls, on); };

    /* ---- a file's name as a link ---- */

    /* Whether an event is on a file's link in a row, which opens the file and nothing else. */
    const onLink = (e) => !!(e && e.target && typeof e.target.closest === 'function' && e.target.closest('.cx-file-link'));
    /* A file's name as Codex's page links it in a row (callWords' `link`): grey words with a dotted line under them,
       which turn the text's colour under the pointer or with the focus, a tip with the path in the editor's font, and a
       click, Enter or Space that opens the file (at its line, for a change), as a link in a reply opens one, and does
       not open or fold the row. */
    function linkEl(link) {
      const a = el('span', 'cx-file-link', link.text);
      a.setAttribute('role', 'link');
      a.tabIndex = 0;
      a.dataset.path = link.path;
      if (link.line) a.dataset.line = String(link.line);
      a.dataset.tipMono = 'true';
      tip(a, link.tip);
      const open = (e) => {
        e.stopPropagation();
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (deps.api) deps.api.postMessage({ type: 'openFile', path: link.path, line: link.line || 0, col: 0 });
      };
      a.addEventListener('click', open);
      a.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
      return a;
    }
    /* A row's words after its name (`node`): the link to a file when `w` has one (the words being its name), else the
       words; a link already there for the same file stays. */
    function putSummary(node, w) {
      const text = typeof deps.inFolder === 'function' ? deps.inFolder(w.summary) : w.summary;
      if (!w.link) {
        if (node.cxLink) { node.cxLink = null; node.cxLinkKey = ''; node.textContent = text; } else put(node, text);
        return;
      }
      const key = `${w.link.text}\n${w.link.path}\n${w.link.line || ''}\n${w.link.tip}`;
      if (node.cxLink && node.cxLink.parentNode === node && node.cxLinkKey === key && node.textContent === w.link.text) return;
      node.cxLinkKey = key;
      node.cxLink = linkEl(w.link);
      node.textContent = '';
      node.append(node.cxLink);
    }
    /* What a folded row of a file Codex changed says at its end, as Codex's page has it while the file's diff does not
       show: the lines added and removed, then a blue dot for a file it created, a red one for a file it deleted. Only
       once the change went through, in the default detail mode (`on`), and for a file with lines added or removed, or
       one deleted. */
    function paintStats(r, part, on) {
      const anchor = r.cxAfter || r.after || r.summary;
      const f = part && part.name === 'apply_patch' ? (part.cxFile || patchChanges(part)[0]) : null;
      const counts = on && f && part.state === 'done' && part.change ? fileCounts(part.change, f, part.cxPart) : null;
      const show = !!counts && (f.kind === 'delete' || counts.added > 0 || counts.removed > 0);
      if (!show) { if (r.cxStats) r.cxStats.hidden = true; return; }
      if (!r.cxStats) {
        r.cxStats = el('span', 'cx-file-stats');
        r.cxStatsAdd = el('span', 'n-add');
        r.cxStatsDel = el('span', 'n-del');
        r.cxStatsDot = el('span', 'cx-file-dot');
        r.cxStats.append(r.cxStatsAdd, r.cxStatsDel, r.cxStatsDot);
        if (anchor && typeof anchor.after === 'function') anchor.after(r.cxStats);
      }
      r.cxStats.hidden = false;
      put(r.cxStatsAdd, `+${counts.added}`);
      put(r.cxStatsDel, `-${counts.removed}`);
      r.cxStatsDot.className = `cx-file-dot${f.kind === 'add' ? ' cx-file-added' : f.kind === 'delete' ? ' cx-file-deleted' : ''}`;
      r.cxStatsDot.hidden = f.kind !== 'add' && f.kind !== 'delete';
    }
    /* The Copy output button over a command's output (`entry.outBox`), shown while the pointer is over the output or the
       button has the focus, which copies what the command printed, without the line the engine adds after it (its exit
       code, or that it was declined), as Codex's Shell card copies its output. */
    function copyOutput(entry, item) {
      if (!entry.cxCopyOut) {
        const b = el('button', 'cx-copy-out');
        b.type = 'button';
        b.setAttribute('aria-label', 'Copy output');
        tip(b, 'Copy output');
        b.append(icon('copy'));
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (deps.api) deps.api.postMessage({ type: 'copy', text: commandOutput(entry.item || item) });
          b.replaceChildren(icon('check'));
          setTimeout(() => b.replaceChildren(icon('copy')), 1500);
        });
        entry.cxCopyOut = b;
      }
      if (entry.cxCopyOut.parentNode !== entry.outBox) entry.outBox.append(entry.cxCopyOut);
      entry.cxCopyOut.hidden = declinedCommand(item);
    }
    /* Draws `entry`, a call's row chat.js has just filled from `item`, in Codex's words: for a call drawn as several
       rows, the words of the part it is. */
    function paintTool(entry, item) {
      if (!entry || !entry.head || !item) return;
      const split = partsOf(item);
      const one = split ? split.parts[split.host] : item;
      const mcp = item.mcp && typeof item.mcp === 'object' && item.mcp.serverTitle;
      entry.el.classList.add('cx-call');
      marksBack(entry.el);
      entry.el.classList.toggle('cx-mcp', !!mcp);
      const shell = isShell(item.name);
      const explored = shell && !!exploreWords(actionsOf(one), cwdOf(one));
      entry.el.classList.toggle('cx-shell', shell && !explored);
      const shut = () => { entry.open = false; entry.el.classList.remove('open'); entry.head.setAttribute('aria-expanded', 'false'); };
      /* A command's card starts closed, as Codex's page draws it, also once the command failed; chat.js opens it then. */
      if (shell && (entry.cxState === undefined || (item.state === 'error' && entry.cxState !== 'error')) && entry.open) shut();
      /* In the everyday detail mode neither a command's card nor a file change's diff opens, as Codex's page draws
         those rows there: the row is a line with nothing under it (cx-noopen), its clicks kept from chat.js, which
         would open it. */
      /* A read, a search or a listing is a line with nothing to open in either mode, as Codex's page draws it: an icon
         and its words, no tip, nothing for a screen reader to expand. */
      const noOpen = (prose() && ((shell && !explored) || item.name === 'apply_patch')) || explored;
      entry.el.classList.toggle('cx-noopen', noOpen);
      entry.el.classList.toggle('cx-explore', explored);
      /* A row it closed opens again once the default mode is back, as Codex's page keeps each row's fold across the
         modes. */
      if (noOpen && entry.open) { entry.cxProseShut = true; shut(); }
      if (!noOpen && entry.cxProseShut) {
        entry.cxProseShut = false;
        entry.open = true;
        entry.el.classList.add('open');
        entry.head.setAttribute('aria-expanded', 'true');
      }
      if (noOpen && !entry.cxNoOpen) {
        entry.cxNoOpen = true;
        const keep = (e) => {
          if (onLink(e)) return;
          if (entry.el.classList.contains('cx-noopen') && (e.type === 'click' || e.key === 'Enter' || e.key === ' ')) { e.stopPropagation(); if (e.type === 'keydown') e.preventDefault(); }
        };
        entry.head.addEventListener('click', keep, true);
        entry.head.addEventListener('keydown', keep, true);
      }
      entry.cxState = item.state;
      const w = callWords(one, { background: bgRows.has(item.id), ...turnOf(item), now: now(), exploring: exploringNow.has(one.id), prose: prose(), open: !!entry.open });
      markIcon(entry, rowIcon(one, w));
      /* How long a command ran is part of its sentence, as on Codex's page: it follows the command in the same words,
         which the row cuts off at its end, so that a long command's time goes with the end of it. */
      if (!entry.cxAfter) { entry.cxAfter = el('span', 'cx-after'); entry.summary.after(entry.cxAfter); }
      put(entry.cxAfter, '');
      entry.cxAfter.hidden = true;
      if (w) {
        put(entry.name, w.name);
        putSummary(entry.summary, w.after ? { ...w, summary: [w.summary, w.after].filter(Boolean).join(' ') } : w);
        if (entry.dir) entry.dir.hidden = true;
        /* chat.js links a row's words to the file it knows the row is of; here the file's name alone is the link. */
        entry.summary.classList.remove('file-link');
        delete entry.summary.dataset.path;
        delete entry.summary.dataset.line;
        const said = w.link ? '' : w.summary;
        if (entry.summary.title !== said) entry.summary.title = said;
      }
      if (item.name === 'read' && entry.madeBox && !entry.madeBox.hidden) { paintCount(entry, galleryCounts.get(item.id) || 1); put(entry.summary, ''); }
      /* A file change's card is drawn as Codex's page draws it, once for each change chat.js draws: for a change to
         several files, the file of the row's own part (callParts), the others' under their own rows (paintPart). */
      if (item.name === 'apply_patch' && item.change && entry.diffBox) {
        const part = one.cxFile ? String(one.cxPart) : '';
        if (entry.cxDiffFor !== item.change || entry.cxDiffPart !== part) {
          entry.cxDiffFor = item.change;
          entry.cxDiffPart = part;
          drawDiff(entry.diffBox, one.cxFile ? fileChange(item.change, one.cxFile, one.cxPart) : item.change);
        }
      }
      paintStats(entry, one, item.name === 'apply_patch' && !prose() && !entry.open);
      /* A command still running once the user stopped its turn ends its card as Codex's page ends the card of a command
         whose turn was stopped before its end was known: its output, else No output, and under it Background terminal
         status unknown in place of how it ended. Once Codex says it ended, the card ends as chat.js ends it. */
      if (shell && !explored && entry.outBox && entry.outPre && entry.endLine && entry.endWords) {
        const unknown = item.state === 'running' && stoppedNow.has(item.turn);
        entry.endLine.classList.toggle('cx-unknown', unknown);
        if (unknown) {
          if (!String(item.result || '').trim()) {
            entry.outBox.hidden = false;
            entry.outBox.classList.add('no-output');
            put(entry.outPre, 'No output');
          }
          entry.endLine.hidden = false;
          const tickMark = entry.endLine.children && entry.endLine.children[0];
          if (tickMark && tickMark !== entry.endWords) tickMark.hidden = true;
          put(entry.endWords, UNKNOWN_END);
        }
      }
      /* The row says what it does; its state word and line count are Codex's card's, not the row's. */
      if (entry.state && !entry.state.classList.contains('declined') && (!item.change || item.name === 'apply_patch')) entry.state.replaceChildren();
      if (entry.exit) entry.exit.hidden = true;
      /* The row's tips are drawn over the page, as Codex's page draws its own. */
      tip(entry.head, entry.head.getAttribute('title') || entry.head.dataset.tip || '');
      tip(entry.summary, entry.summary.getAttribute('title') || entry.summary.dataset.tip || '');
      if (w && w.link) tip(entry.summary, '');
      if (explored) {
        tip(entry.head, '');
        entry.head.removeAttribute('aria-expanded');
        entry.head.removeAttribute('role');
        entry.head.tabIndex = -1;
      }
      /* A command's card has Copy output over its output while the pointer is over it, as Codex's Shell card. */
      if (shell && !explored && entry.outBox) copyOutput(entry, item);
      /* A command's card opens on the line it ran, as Codex's Shell card: `$ <command>`. chat.js keeps the text it
         shows for the call's input by the input it came from, so the line goes there, and an open card shows it now. */
      if (shell && !explored && entry.inPre) {
        const line = `$ ${declinedCommand(one) ? rawCommand(inputOf(one.input)) : shellCommand(one.input)}`;
        entry.inputRaw = item.input;
        entry.inputText = line;
        if (entry.open && entry.inShown !== line) { entry.inShown = line; entry.inPre.textContent = line; }
      }
    }
    /*
     * The words of a gallery's row (`entry`, the first image's) for `n` images, as Codex's page writes them: "Viewed an
     * image" for one, else "Viewed " and the count in a box of its own (cx-num, its digits of even width, the box
     * read out as the count), then the rest. While the gallery's turn runs (`entry.cxGalleryLive`) its count rolls as it
     * grows, as Codex's page rolls it: each digit stands in a place of its own (cx-place), and one that changes comes in
     * from below while the one it replaces (its data-from, drawn by its ::before) leaves upwards, blurring as they
     * cross; the first count takes the place of "an" (data-word), which narrows to a digit's width as it leaves. A row
     * that first said "Viewed an image" keeps the words it said, " image", and gains the plural's ending (cx-ending),
     * which grows from nothing and fades in (codex-timeline.css). A digit that stays in its place does not move. Where
     * motion is reduced or the page reads from right to left the words simply change, as on Codex's page.
     *
     * chat.js writes the row's name again whenever it draws the row, and calls paintTool just after: the words are
     * then put back as they stood, with nothing moving unless the count changed.
     */
    const rightToLeft = (node) => typeof document !== 'undefined' && ((document.documentElement && document.documentElement.dir === 'rtl')
      || (typeof getComputedStyle === 'function' && !!node.isConnected && getComputedStyle(node).direction === 'rtl'));
    const DIGIT = /\p{Nd}/u;
    /* Makes `kids` the children of `parent`, in order, leaving in place those already there: a part taken out and put
       back would start its animation again. */
    function arrange(parent, kids) {
      for (const c of [...parent.children]) if (!kids.includes(c)) c.remove();
      kids.forEach((k, i) => {
        const at = parent.children[i];
        if (at === k) return;
        if (at) at.before(k); else parent.append(k);
      });
    }
    function paintCount(entry, n) {
      const node = entry.name;
      const label = galleryWords(n);
      const r = entry.cxCount || (entry.cxCount = { first: n === 1 ? label : null, n: null, kids: [], text: null, places: new Map(), ending: null });
      const plain = () => { node.textContent = label; r.kids = []; r.text = label; r.places = new Map(); r.ending = null; r.n = n; };
      /* Drawn as plain words, the row starts over as Codex's page draws it anew: for one image or for several. */
      if (reducedMotion() || rightToLeft(node)) { if (node.textContent !== label || node.children.length) plain(); r.n = n; r.first = n === 1 ? label : null; return; }
      const kids = [...node.children];
      const intact = r.text === node.textContent && kids.length === r.kids.length && kids.every((k, i) => k === r.kids[i]);
      if (intact && r.n === n) return;
      const live = intact && !!entry.cxGalleryLive && r.n != null;
      const count = String(n);
      const parts = label.split(count);
      /* One image, or words in which the count cannot be told apart: the words as they are. */
      if (parts.length !== 2) { plain(); return; }
      const [lead, tail] = parts;
      /* What the row said for one image stays: its word where the count now stands ("an"), and the rest of its words. */
      const once = r.first && r.first.startsWith(lead) ? /^(\S+)(\s.+)$/u.exec(r.first.slice(lead.length)) : null;
      const rest = once && tail.startsWith(once[2]) ? once[2] : tail;
      /* The digits the count rolls from: the last count's, or, the first time the count shows, the word it replaces. */
      const before = r.n != null && r.places.size ? [...String(r.n)].filter((c) => DIGIT.test(c)) : (once && rest !== tail ? [once[1]] : null);
      const roll = live ? before : null;
      const digits = [...count];
      let left = digits.filter((c) => DIGIT.test(c)).length;
      const places = new Map();
      const num = intact && r.kids[1] && /\bcx-num\b/.test(r.kids[1].className) ? r.kids[1] : el('span', 'cx-num');
      const inNum = digits.map((c) => {
        if (!DIGIT.test(c)) { const s = el('span', '', c); s.setAttribute('aria-hidden', 'true'); return s; }
        const key = `${left}-${c}`;
        const from = roll ? (roll[roll.length - left] != null ? roll[roll.length - left] : '') : c;
        left -= 1;
        const kept = r.places.get(key);
        if (kept && intact) { places.set(key, kept); return kept; }
        const place = el('span', 'cx-place');
        place.setAttribute('aria-hidden', 'true');
        if (from !== c) {
          place.setAttribute('data-from', from);
          if (from !== '' && !DIGIT.test(from)) place.setAttribute('data-word', 'true');
        }
        place.append(el('span', 'cx-digit', c));
        places.set(key, place);
        return place;
      });
      num.setAttribute('aria-label', count);
      arrange(num, inNum);
      const leadEl = intact && r.kids[0] ? r.kids[0] : el('span', 'cx-count-lead');
      const restEl = intact && r.kids[2] ? r.kids[2] : el('span', 'cx-count-rest');
      put(leadEl, lead);
      put(restEl, rest);
      const kids2 = [leadEl, num, restEl];
      if (rest !== tail) {
        /* The ending grows in when it first comes while the turn runs; drawn again, it simply stands. */
        if (!(intact && r.ending)) { r.ending = el('span', live ? 'cx-ending cx-arrive' : 'cx-ending'); }
        put(r.ending, tail.slice(rest.length));
        kids2.push(r.ending);
      } else r.ending = null;
      if (!intact || !r.kids.length) { node.textContent = ''; node.append(...kids2); }
      else arrange(node, kids2);
      r.kids = kids2;
      r.places = places;
      r.text = node.textContent;
      r.n = n;
    }

    /* A row of this page's for a part of a call that is not chat.js's row's (partsOf): an icon and the part's words,
       a line with nothing to open, as Codex's page draws a read, a search or a listing; for a file of a change to
       several files, a row that opens on that file's diff in the default detail mode, as chat.js's row of the change
       does, its own fold apart from the others' (paintPart). */
    const partRows = new Map();
    function partRow() {
      const r = { el: el('div', 'tool tl cx-call cx-part') };
      /* Not chat.js's tool-head: its clicks on a row's head go to chat.js's own rows. */
      r.head = el('div', 'cx-part-head');
      r.icon = el('span', 'cx-row-icon');
      r.name = el('span', 'tool-name');
      r.summary = el('span', 'tool-summary');
      r.after = el('span', 'cx-after');
      r.chev = el('span', 'chev');
      r.chev.hidden = true;
      r.head.append(r.icon, r.name, r.summary, r.after, r.chev);
      r.el.append(r.head);
      const toggle = (e) => {
        if (!r.canOpen || onLink(e)) return;
        e.stopPropagation();
        r.open = !r.open;
        if (r.part) paintPart(r, r.part);
      };
      r.head.addEventListener('click', toggle);
      r.head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { if (typeof e.preventDefault === 'function') e.preventDefault(); toggle(e); } });
      return r;
    }
    function paintPart(r, part) {
      /* A file of a change opens on its diff once the change went through, as chat.js opens a change's row. */
      const file = part.name === 'apply_patch' && !!part.cxFile;
      r.canOpen = file && !prose() && !!part.change;
      if (r.canOpen && r.open === undefined && part.state !== 'running') r.open = true;
      const open = !!r.canOpen && !!r.open;
      const w = callWords(part, { background: bgRows.has(part.cxOf), ...turnOf(part), now: now(), exploring: exploringNow.has(part.id), prose: prose(), open });
      for (const c of String(r.el.className).split(/\s+/)) if (/^state-/.test(c) && c !== `state-${part.state}`) r.el.classList.remove(c);
      r.el.classList.add(`state-${part.state}`);
      const name = rowIcon(part, w);
      if (r.iconName !== name) { r.iconName = name; r.icon.replaceChildren(...(name ? [icon(name)] : [])); }
      r.icon.hidden = !name;
      put(r.name, w ? w.name : '');
      /* How long it ran is part of the same words, as on chat.js's rows (paintTool). */
      if (w) putSummary(r.summary, w.after ? { ...w, summary: [w.summary, w.after].filter(Boolean).join(' ') } : w); else put(r.summary, '');
      tip(r.summary, w && !w.link ? w.summary : '');
      put(r.after, '');
      r.after.hidden = true;
      r.chev.hidden = !r.canOpen;
      r.el.classList.toggle('open', open);
      if (r.canOpen) {
        r.head.setAttribute('role', 'button');
        r.head.tabIndex = 0;
        r.head.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (!r.body) {
          r.body = el('div', 'tool-body');
          r.diffBox = el('div', 'tool-diff');
          r.body.append(r.diffBox);
          r.el.append(r.body);
        }
        if (r.diffFor !== part.change || r.diffPart !== part.cxPart) {
          r.diffFor = part.change;
          r.diffPart = part.cxPart;
          drawDiff(r.diffBox, fileChange(part.change, part.cxFile, part.cxPart));
        }
      }
      paintStats(r, part, !!r.canOpen && !open);
    }
    /*
     * The log's entries with each call as the rows Codex's page draws for it: chat.js's row stands for one part of a
     * call drawn as several, and this page's rows for the others go in beside it, in the call's order. Each is { el,
     * head, name, summary, item }, the item the part's.
     */
    function expandEntries(entries) {
      const out = [];
      const live = new Set();
      for (const e of entries) {
        const split = e.item.kind === 'tool' ? partsOf(e.item) : null;
        if (!split) { out.push(e); continue; }
        live.add(e.item.id);
        let rows = partRows.get(e.item.id);
        if (!rows) { rows = new Map(); partRows.set(e.item.id, rows); }
        const els = [];
        split.parts.forEach((p, n) => {
          if (n === split.host) { out.push({ ...e, item: p, cxEntry: e }); els.push(e.el); return; }
          let r = rows.get(n);
          if (!r) { r = partRow(); rows.set(n, r); }
          r.part = p;
          out.push({ el: r.el, head: r.head, name: r.name, summary: r.summary, item: p, cxPart: r });
          els.push(r.el);
        });
        for (const [n, r] of rows) if (n >= split.parts.length || n === split.host) { r.el.remove(); rows.delete(n); }
        if (!e.el.parentNode) { for (const r of rows.values()) r.el.remove(); continue; }
        placeBefore(e.el, els.slice(0, split.host));
        let at = e.el;
        for (const n of els.slice(split.host + 1)) { if (at.nextElementSibling !== n) at.after(n); at = n; }
      }
      for (const [id, rows] of partRows) if (!live.has(id)) { for (const r of rows.values()) r.el.remove(); partRows.delete(id); }
      return out;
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
        /* The file's name heads its diff as a link to it, as on Codex's page: its path in the tip, a click opening it at the
           first line the change added or removed. */
        const name = el('span', 'cx-diff-name', f.movedTo ? `${f.name} \u2192 ${f.movedTo}` : f.name);
        name.dataset.tipMono = 'true';
        tip(name, f.path);
        const at = f.rows.find((r) => r.k === '+') || f.rows.find((r) => r.k === '-');
        if (f.path && f.rows.length) {
          name.setAttribute('role', 'link');
          name.tabIndex = 0;
          const open = (e) => {
            e.stopPropagation();
            if (typeof e.preventDefault === 'function') e.preventDefault();
            if (deps.api) deps.api.postMessage({ type: 'openFile', path: f.movedTo || f.path, line: (at && at.n) || 1, col: 0 });
          };
          name.addEventListener('click', open);
          name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
        }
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
        /* A model change has an icon before its words, as on Codex's page. */
        entry.cxDividerMark = el('span', 'cx-divider-mark');
        entry.cxDividerMark.setAttribute('aria-hidden', 'true');
        entry.cxDividerMark.append(icon('arrow-swap'));
        entry.cxDividerText = el('span', 'cx-divider-text');
        /* The ⓘ is a picture with a name a screen reader says, which takes the focus and shows its tip then, as Codex's
           page has it beside a model change. */
        entry.cxDividerInfo = el('span', 'cx-divider-info');
        entry.cxDividerInfo.append(icon('info'));
        entry.cxDivider.append(entry.cxDividerMark, entry.cxDividerText, entry.cxDividerInfo);
        entry.el.append(entry.cxDivider);
      }
      entry.cxDivider.hidden = false;
      const changed = item.otherKind === 'modelChanged';
      entry.cxDividerMark.hidden = !changed;
      put(entry.cxDividerText, d.text);
      const warn = reroutedWarning(item);
      entry.cxDividerInfo.hidden = !d.tip || !!warn;
      tip(entry.cxDividerInfo, warn ? '' : d.tip);
      if (changed) {
        entry.cxDividerInfo.setAttribute('role', 'img');
        entry.cxDividerInfo.setAttribute('aria-label', 'Model change warning');
        entry.cxDividerInfo.tabIndex = 0;
        entry.cxDividerInfo.dataset.tipFocus = 'true';
      }
      paintReroute(entry, warn);
    }
    /* A request rerouted to reduce the risk of cyber abuse ends its line with a button, whose tip holds the warning and
       stays while the pointer moves into it, so that its link can be clicked: chatgpt.com/cyber, which opens in the
       browser (reroutedWarning). */
    function paintReroute(entry, warn) {
      if (!warn) { if (entry.cxReroute) entry.cxReroute.hidden = true; return; }
      if (!entry.cxReroute) {
        const box = el('span', 'cx-reroute');
        const btn = el('button', 'cx-reroute-btn');
        btn.type = 'button';
        btn.append(icon('info'));
        const pop = el('span', 'cx-reroute-tip');
        pop.setAttribute('role', 'tooltip');
        box.append(btn, pop);
        entry.cxDivider.append(box);
        entry.cxReroute = box;
        entry.cxRerouteBtn = btn;
        entry.cxRerouteTip = pop;
      }
      entry.cxReroute.hidden = false;
      entry.cxRerouteBtn.setAttribute('aria-label', warn.label);
      const key = JSON.stringify(warn.lines);
      if (entry.cxRerouteKey === key) return;
      entry.cxRerouteKey = key;
      entry.cxRerouteTip.replaceChildren(...warn.lines.map((parts) => {
        const line = el('span', 'cx-reroute-line');
        for (const p of parts) {
          if (typeof p === 'string') { line.append(el('span', null, p)); continue; }
          const a = el('a', 'cx-reroute-link', p.link);
          a.setAttribute('href', p.href);
          a.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof e.preventDefault === 'function') e.preventDefault();
            if (deps.api) deps.api.postMessage({ type: 'openLink', href: p.href });
          });
          line.append(a);
        }
        return line;
      }));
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
      /* In the everyday detail mode a command's request is headed Ask permission, as Codex's page heads it there; when
         Codex gave a reason of its own, the reason says what it asks, without the command under it; it offers no rule
         for similar commands; and a file change's request shows no diff (everydayRequest). */
      const asks = everydayRequest(req, prose());
      const choices = (entry.decide || []).filter((b) => b && b.dataset && b.dataset.decision).map((b) => ({ id: b.dataset.decision, label: b.textContent.trim(), title: b.title || '' }))
        .filter((c) => !(asks.command && c.id === 'acceptWithExecpolicyAmendment'));
      const kind = entry.heading && typeof entry.heading.querySelector === 'function' ? entry.heading.querySelector('.perm-label') : null;
      if (kind) {
        if (kind.cxWord === undefined) kind.cxWord = kind.textContent;
        /* Its words after the icon Codex's page heads it with while it waits (requestIcon). */
        const word = asks.command ? ASK_PERMISSION : kind.cxWord;
        const mark = open ? requestIcon(req, prose()) : '';
        if (kind.cxShown !== word || kind.cxMark !== mark || kind.textContent !== word) {
          kind.cxShown = word;
          kind.cxMark = mark;
          const kids = [];
          if (mark) { const m = el('span', 'cx-req-icon'); m.append(icon(mark)); kids.push(m); }
          kids.push(el('span', 'cx-req-kind', word));
          kind.textContent = '';
          kind.append(...kids);
        }
      }
      /* Shows again only what this put away and still has something to show: chat.js hides what it has nothing for. */
      const hide = (node, on, flag) => {
        if (!node) return;
        if (on) { if (!node.hidden) { node.hidden = true; entry[flag] = true; } return; }
        if (entry[flag]) { if (String(node.textContent || '').trim() || (node.children && node.children.length)) node.hidden = false; entry[flag] = false; }
      };
      hide(entry.what, asks.command && asks.reason, 'cxWhatHid');
      hide(entry.cardDiff, asks.edit, 'cxDiffHid');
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
      paintAsked(entry, item);
    }
    /*
     * A question Codex asked, once answered, as Codex's page draws it among the turn's work: one folded row, its icon and
     * "Asked N questions"; opened, each question in grey and its answer under it, or "No answer provided" in grey for
     * one skipped (askedAnswers). The answers are those the question came with, else those its form was sent with.
     * chat.js's card is put away under the row (codex-timeline.css).
     */
    function paintAsked(entry, item) {
      const done = !!item.decision && !item.approval && !item.suggestion && !entry.approvalCard && !entry.suggestionCard;
      entry.el.classList.toggle('cx-asked', done);
      if (!done) { if (entry.cxAskedRow) { entry.cxAskedRow.hidden = true; entry.cxAskedQa.hidden = true; } return; }
      if (!entry.cxAskedRow) {
        entry.cxAskedRow = el('div', 'cx-form-row cx-asked-row');
        entry.cxAskedRow.setAttribute('role', 'button');
        entry.cxAskedRow.tabIndex = 0;
        const mark = el('span', 'cx-row-icon');
        mark.append(icon('question'));
        entry.cxAskedLabel = el('span', 'cx-line-label');
        entry.cxAskedRow.append(mark, entry.cxAskedLabel, el('span', 'chev'));
        entry.cxAskedQa = el('div', 'cx-asked-qa');
        const toggle = () => { entry.cxAskedOpen = !entry.cxAskedOpen; paintAsked(entry, entry.item || item); };
        entry.cxAskedRow.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        entry.cxAskedRow.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
        entry.el.prepend(entry.cxAskedQa);
        entry.el.prepend(entry.cxAskedRow);
      }
      /* The answers the question came with, else those this page sent with its form (chat.js keeps their words once it
         sent them); a form drawn again for a question answered before holds none. */
      const values = item.answer && typeof item.answer === 'object' ? item.answer
        : item.decision === 'answered' && entry.answerText && typeof entry.values === 'function' ? entry.values() : null;
      const list = askedAnswers(item, values);
      put(entry.cxAskedLabel, askedWords(list.length));
      entry.cxAskedRow.hidden = false;
      entry.cxAskedRow.classList.toggle('open', !!entry.cxAskedOpen);
      entry.cxAskedRow.setAttribute('aria-expanded', entry.cxAskedOpen ? 'true' : 'false');
      entry.cxAskedQa.hidden = !entry.cxAskedOpen;
      const key = JSON.stringify(list);
      if (entry.cxAskedKey !== key) {
        entry.cxAskedKey = key;
        entry.cxAskedQa.replaceChildren(...list.map((x) => {
          const pair = el('div', 'cx-asked-pair');
          pair.append(el('span', 'cx-asked-q', x.question));
          if (x.answer !== undefined) pair.append(el('span', x.answer === null ? 'cx-asked-a cx-asked-none' : 'cx-asked-a', x.answer === null ? NO_ANSWER : x.answer));
          return pair;
        }));
      }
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
    /* A compaction is a row of the turn in Codex's words, not a line across the log. One still running shimmers, and
       says it can take a few minutes once it has run LONG_COMPACTION ms (by the host's time), drawn again then (and each
       second while the turn runs, tick). */
    function paintCompaction(entry, item) {
      entry.el.classList.add('cx-compaction');
      if (entry.label) put(entry.label, compactionWords(item, { prose: prose(), now: now() }));
      if (!entry.cxIcon) { entry.cxIcon = el('span', 'cx-row-icon'); entry.cxIcon.append(icon('fold')); if (entry.label) entry.label.before(entry.cxIcon); }
      /* Its words shimmer while it runs, as Codex's page has the line of a compaction under way. */
      if (entry.label) shine(entry.label, item.status === 'running');
      clearTimeout(entry.cxLongTimer);
      const left = item.status === 'running' && Number(item.at) > 0 ? Number(item.at) + LONG_COMPACTION - now() : 0;
      if (left > 0) entry.cxLongTimer = later(() => { const it = entry.item || item; if (it.kind === 'compaction') paintCompaction(entry, it); }, left + 20);
    }
    /* The line Codex's page draws across the log when the account's usage limit stopped a turn (usageLimitNotice): its
       words in the middle after an ⓘ, a rule on either side, which go, with the ⓘ, where the log is narrow
       (codex-timeline.css). chat.js writes the notice's words again as it draws it; they stay the line's words. */
    function paintNotice(entry, item) {
      const limit = usageLimitNotice(item);
      entry.el.classList.toggle('cx-limit', limit);
      const words = String(item.text || '');
      if (!limit) {
        if (entry.cxLimit) { entry.cxLimit = null; entry.el.textContent = words; }
        return;
      }
      if (entry.cxLimit && entry.cxLimit.text.parentNode && entry.cxLimit.words === words && entry.el.textContent === words) return;
      const rule = () => { const r = el('span', 'cx-limit-rule'); r.setAttribute('aria-hidden', 'true'); return r; };
      const mark = el('span', 'cx-limit-icon');
      mark.append(icon('info'));
      const text = el('span', 'cx-limit-text', words);
      const label = el('span', 'cx-limit-label');
      label.append(mark, text);
      entry.el.textContent = '';
      entry.el.append(rule(), label, rule());
      entry.el.setAttribute('role', 'note');
      entry.cxLimit = { text, words };
    }
    /* Retry under the error a turn ended with because the server was busy (busyNotice), while that turn is the
       conversation's last and nothing runs, as Codex's page offers it; with this Codex it neither counts down nor
       retries by itself (Codex retries a busy server itself, its capacityErrorRetries). A click asks the host to start
       the turn again ('cxRetryCapacity'), once. */
    function paintRetry(entry, on) {
      if (!on) { if (entry.cxRetry) entry.cxRetry.hidden = true; return; }
      if (!entry.cxRetry) {
        const b = el('button', 'cx-retry', 'Retry');
        b.type = 'button';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (b.disabled) return;
          b.disabled = true;
          if (deps.api) deps.api.postMessage({ type: 'cxRetryCapacity' });
        });
        entry.cxRetry = b;
      }
      if (entry.cxRetry.parentNode !== entry.el) entry.el.append(entry.cxRetry);
      entry.cxRetry.hidden = false;
    }
    /*
     * The lines a turn draws while Codex reconnects to the model (reconnectWords), from the head's retry: one for each
     * run of reconnects, which the next reconnect takes over while nothing came after it; it stays once the turn goes
     * on, after the row that was last when it came. One with details opens on them, as Codex's page has it.
     */
    let reconnects = [];
    let lastRetryAt = null;
    function reconnectRow() {
      const r = { el: el('div', 'cx-reconnect') };
      r.head = el('div', 'cx-reconnect-head');
      r.words = el('span', 'cx-reconnect-words');
      r.chev = el('span', 'chev');
      r.head.append(r.words, r.chev);
      r.details = el('div', 'cx-reconnect-details');
      r.el.append(r.head, r.details);
      const toggle = () => { if (!r.details.textContent) return; r.open = !r.open; r.el.classList.toggle('open', r.open); r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false'); };
      r.head.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
      r.head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { if (typeof e.preventDefault === 'function') e.preventDefault(); toggle(); } });
      return r;
    }
    function paintReconnects(entries, byId, retry, turn) {
      const words = reconnectWords(retry);
      const lastEntry = [...entries].reverse().find((e) => e.el && e.el.parentNode) || null;
      if (words && retry.at !== lastRetryAt) {
        lastRetryAt = retry.at;
        const prev = reconnects[reconnects.length - 1];
        const r = prev && prev.turn === turn && lastEntry && prev.anchor === lastEntry.item.id ? prev : null;
        if (r) r.words = words;
        else if (lastEntry) reconnects.push({ turn, anchor: lastEntry.item.id, words, row: reconnectRow() });
      }
      reconnects = reconnects.filter((x) => { const a = byId.get(x.anchor); if (a && a.el.parentNode) return true; x.row.el.remove(); return false; });
      for (const x of reconnects) {
        const r = x.row;
        put(r.words, x.words.text);
        put(r.details, x.words.details);
        const more = !!x.words.details;
        r.chev.hidden = !more;
        r.el.classList.toggle('cx-reconnect-more', more);
        if (more) { r.head.setAttribute('role', 'button'); r.head.tabIndex = 0; r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false'); } else { r.head.removeAttribute('role'); r.head.removeAttribute('aria-expanded'); }
        const a = byId.get(x.anchor).el;
        if (a.nextElementSibling !== r.el) a.after(r.el);
      }
    }
    /* A sub-agent is one line of what it did, its name first, as Codex's page writes it. A sub-agent whose id is known
       is a button that opens its conversation in a tab of its own, as the agent map's card opens it, named Open <name>
       subagent; a message one sent is a line of its own with nothing to open. */
    function paintChild(entry, child) {
      const c = child && typeof child === 'object' ? child : {};
      const message = c.said === 'message';
      const canOpen = !!c.childId && !message;
      if (entry.cxChild && entry.cxChildOpen !== canOpen) { entry.cxChild.remove(); entry.cxChild = null; }
      if (!entry.cxChild) {
        entry.cxChild = el(canOpen ? 'button' : 'div', 'cx-child-line');
        entry.cxChildOpen = canOpen;
        entry.cxChildIcon = el('span', 'cx-row-icon');
        /* The sub-agent's dot, as Codex's page marks the line (media/codex-dots.js); without its id, the robot. */
        const D = typeof self !== 'undefined' ? self.CodexDots : null;
        entry.cxChildIcon.append(message ? icon('comment') : D && c.childId ? D.dotEl(document, c.childId, 14) : icon('hubot'));
        entry.cxChildWords = el('span', 'cx-child-words');
        entry.cxChild.append(entry.cxChildIcon, entry.cxChildWords);
        if (canOpen) {
          entry.cxChild.type = 'button';
          entry.cxChild.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = entry.cxChildId;
            if (id && deps.api) deps.api.postMessage({ type: 'openConversation', sourceId: 'codex', sessionId: id });
          });
        }
        entry.el.prepend(entry.cxChild);
      }
      entry.cxChildId = c.childId || '';
      entry.el.classList.add('cx-child');
      if (canOpen) entry.cxChild.setAttribute('aria-label', `Open ${String(c.title || '').trim() || 'Agent'} subagent`);
      put(entry.cxChildWords, childLine(c));
    }
    /* What a row is in Codex's words, after chat.js has filled it. */
    function paintItem(entry, item) {
      if (!entry || !entry.el || !item) return;
      if (item.kind === 'permission' || item.kind === 'question') paintRequest(entry, item);
      else if (item.kind === 'compaction') paintCompaction(entry, item);
      else if (item.kind === 'notice') paintNotice(entry, item);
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
    /* A hook's feedback, which made the turn go on, and a notice Agent Tower sent the agent: their words on the right, as
       Codex's page draws a message from the user's side, folded to one dim line (asideFold) that a click opens on all of
       them and folds again, a click that selects words aside; a hook's feedback has Hook feedback with its anchor under
       it. */
    function paintAside(entry) {
      const item = entry.item || {};
      const line = asideFold(item);
      const hook = String(item.label || '') === 'Hook feedback';
      entry.el.classList.toggle('cx-hook', line != null);
      entry.el.classList.toggle('cx-notice', line != null && !hook);
      if (line == null) return;
      entry.el.open = true;
      if (!entry.cxFoldLine) {
        entry.cxFoldLine = el('div', 'cx-fold-line');
        if (entry.body && entry.body.parentNode === entry.el) entry.body.before(entry.cxFoldLine); else entry.el.append(entry.cxFoldLine);
        entry.cxFolded = true;
        entry.el.addEventListener('click', (e) => {
          if (e.target && typeof e.target.closest === 'function' && e.target.closest('summary')) return;
          try { const sel = typeof getSelection === 'function' ? getSelection() : null; if (sel && !sel.isCollapsed) return; } catch (_) { /* none */ }
          entry.cxFolded = !entry.cxFolded;
          entry.el.classList.toggle('cx-folded', entry.cxFolded);
        });
      }
      put(entry.cxFoldLine, line);
      entry.el.classList.toggle('cx-folded', entry.cxFolded !== false);
      if (hook && !entry.cxHookLabel) {
        entry.cxHookLabel = el('div', 'cx-hook-label');
        entry.cxHookLabel.append(el('span', 'cx-hook-anchor', '\u2693'), el('span', null, 'Hook feedback'));
        entry.el.append(entry.cxHookLabel);
      }
      if (entry.cxHookLabel) entry.cxHookLabel.hidden = !hook;
    }

    /* ---- tips drawn over the page, in place of the browser's own ---- */

    let tipBox = null;
    function tip(node, text) {
      if (!node) return;
      node.removeAttribute('title');
      if (text) node.dataset.tip = text; else delete node.dataset.tip;
    }
    /* A file's path (data-tip-mono, linkEl) is written in the editor's font, centred over the link as Codex's page
       puts the tip of a file's link, under it where there is no room above. */
    function showTip(node) {
      if (!tipBox) { tipBox = el('div', 'cx-tip'); tipBox.setAttribute('role', 'tooltip'); document.body.append(tipBox); }
      const mono = node.dataset.tipMono === 'true';
      tipBox.classList.toggle('cx-tip-mono', mono);
      tipBox.textContent = node.dataset.tip;
      tipBox.hidden = false;
      const at = node.getBoundingClientRect();
      const w = tipBox.offsetWidth;
      const h = tipBox.offsetHeight;
      const left = mono ? at.left + at.width / 2 - w / 2 : at.left;
      tipBox.style.left = `${Math.max(6, Math.min(left, window.innerWidth - w - 6))}px`;
      const gap = mono ? 4 : 6;
      const above = Math.max(6, at.top - h - gap);
      const below = at.bottom + gap;
      tipBox.style.top = `${mono ? (at.top - h - gap >= 6 ? above : below) : below + h > window.innerHeight - 6 ? above : below}px`;
    }
    const hideTip = () => { if (tipBox) tipBox.hidden = true; };
    if (typeof document !== 'undefined') {
      document.addEventListener('mouseover', (e) => {
        const node = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
        if (node && node.dataset.tip) showTip(node); else hideTip();
      });
      document.addEventListener('mouseleave', hideTip);
      document.addEventListener('scroll', hideTip, true);
      /* One that takes the focus to show its tip (data-tip-focus) shows it with the focus, as Codex's page does. */
      document.addEventListener('focusin', (e) => {
        const node = e.target && e.target.closest ? e.target.closest('[data-tip-focus][data-tip]') : null;
        if (node) showTip(node);
      });
      document.addEventListener('focusout', (e) => { if (e.target && e.target.dataset && e.target.dataset.tipFocus) hideTip(); });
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
    /* The row of buttons of your message (chat.js's .user-actions). */
    const userActs = (e) => {
      if (e.cxUserActs && e.cxUserActs.parentNode === e.el) return e.cxUserActs;
      const kids = e.el && e.el.children ? [...e.el.children] : [];
      e.cxUserActs = kids.find((k) => /\buser-actions\b/.test(String(k.className || ''))) || null;
      return e.cxUserActs;
    };
    /* A line's words, in a slot that can hold the words they replace while new ones come in (handoff): the words going
       (cx-outgoing) and, over them, the words (cx-line-label) in a window that opens from the left (cx-view). */
    function wordsSlot(r) {
      r.slot = el('span', 'cx-slot');
      r.out = el('span', 'cx-outgoing');
      r.out.hidden = true;
      r.out.setAttribute('aria-hidden', 'true');
      r.view = el('span', 'cx-view');
      r.label = el('span', 'cx-line-label');
      r.view.append(r.label);
      r.slot.append(r.out, r.view);
      return r.slot;
    }
    function lineRow(cls, onToggle) {
      const r = { el: el('div', cls) };
      r.el.setAttribute('role', 'button');
      r.el.tabIndex = 0;
      r.chev = el('span', 'chev');
      r.el.append(wordsSlot(r), r.chev);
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
      for (const [k, r] of map) if (!keep.has(k)) { if (r.label) shine(r.label, false); clearTimeout(r.wantTimer); clearTimeout(r.handTimer); r.el.remove(); map.delete(k); }
    }
    /*
     * The shimmer over a running line's words, as Codex's page has it (codex-timeline.css .cx-shimmer): a light band
     * passes over them at once, then every 3 s. Each time the line comes into sight again (scrolled back to, or the
     * page shown again) the band passes at once, as Codex's page starts its sweep when the line is seen.
     */
    const shining = new Set();
    let sight = null;
    /* The time the page's animations go by (deps.clock, else the page's own). */
    const clock = () => (typeof deps.clock === 'function' ? deps.clock() : typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
    /* The band's own animation on `node`, not the handoff's, which moves the same words. */
    const sweeps = (node) => (typeof node.getAnimations === 'function' ? node.getAnimations().filter((a) => !a.animationName || a.animationName === 'cx-sweep') : []);
    const restart = (node) => { node.cxShineAt = clock(); for (const a of sweeps(node)) a.currentTime = 0; };
    function shine(node, on) {
      if (!node || !node.classList || node.classList.contains('cx-shimmer') === !!on) return;
      node.classList.toggle('cx-shimmer', !!on);
      if (on) node.cxShineAt = clock();
      if (!sight && typeof IntersectionObserver === 'function') {
        sight = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting && shining.has(s.target)) restart(s.target); });
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const n of shining) restart(n); });
      }
      if (on) { shining.add(node); if (sight) sight.observe(node); } else { shining.delete(node); if (sight) sight.unobserve(node); }
    }
    /* The words a call's row says as chat.js drew it: its name, what follows it, and the folder it shows in grey. */
    const rowWords = (entry) => (!entry ? '' : [entry.name, entry.summary, entry.dir && !entry.dir.hidden ? entry.dir : null]
      .map((n) => (n ? String(n.textContent || '').trim() : '')).filter(Boolean).join(' '));

    /*
     * The line a running turn is on, as Codex's page heads it (its live line): the turn's last group's line while the
     * turn runs, else, while nothing of the turn shows yet, a line of its own (thinkLine) saying Thinking, from the
     * moment it starts (paintThink). The heading of the summary of reasoning that heads what the turn does now
     * (liveHeading) is what that line says while there is one, over the words of the call running, and the summary the
     * turn is on is not drawn as a row as well.
     *
     * New words come in as on Codex's page. A group's line that takes over from the line before it (the Thinking line,
     * or the words the summary gave) holds those words fading out while its own come in from the left, its icon fading
     * in (handoff). A running line's words change only once the band of its shimmer has passed; then words of another
     * kind (another action, actionOf) come in that way too, and the band passes over them at once, while words of the
     * same kind simply replace the old. Where motion is reduced, the words change at once.
     */
    const SWEEP_MS = 1000;
    const CYCLE_MS = 3000;
    const reducedMotion = () => typeof window !== 'undefined' && (!!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      || !!(document.body && document.body.classList.contains('vscode-reduce-motion')));
    /* How long the band of `node`'s shimmer still takes to pass, 0 when it is not passing. */
    function sweepLeft(node) {
      if (!node || !node.classList || !node.classList.contains('cx-shimmer') || reducedMotion()) return 0;
      const phase = (clock() - (node.cxShineAt || 0)) % CYCLE_MS;
      return phase < SWEEP_MS ? SWEEP_MS - phase : 0;
    }
    const later = (fn, ms) => { const t = setTimeout(fn, ms); if (t && typeof t.unref === 'function') t.unref(); return t; };
    function restartClass(node, cls) {
      node.classList.remove(cls);
      void node.offsetWidth;
      node.classList.add(cls);
    }
    /* `r`'s words `from` fade out while its own come in from the left; with `withIcon`, its icon fades in and its words
       make room for it. */
    function handoff(r, from, withIcon) {
      if (!from || reducedMotion()) return;
      r.out.textContent = from;
      r.out.hidden = false;
      restartClass(r.slot, 'cx-handoff');
      if (withIcon && r.mark && !r.mark.hidden) { restartClass(r.mark, 'cx-receive'); restartClass(r.slot, 'cx-make-room'); }
      /* The band passes with the handoff, as on Codex's page (codex-timeline.css starts it with the words coming in);
         once they are in, the band goes on from there. */
      r.label.cxShineAt = clock();
      clearTimeout(r.handTimer);
      r.handTimer = later(() => {
        r.out.hidden = true;
        r.out.textContent = '';
        r.slot.classList.remove('cx-handoff', 'cx-make-room');
        if (r.mark) r.mark.classList.remove('cx-receive');
        if (r.label.classList.contains('cx-shimmer')) for (const a of sweeps(r.label)) a.currentTime = clock() - r.label.cxShineAt;
      }, SWEEP_MS);
    }
    /* Puts `text` on a line's words: at once on a line that does not run (`live` false), else as a running line's words
       change. `action` is the kind of words they are: a running call's (actionOf, '' for a call of a kind without
       one), or null for words of the turn's own (a summary's, Working). New words come in as a handoff unless both are
       a running call's and not both of a kind with an action of its own that differs, as Codex's page decides it. */
    function setWords(r, text, action, live, apply) {
      clearTimeout(r.wantTimer);
      const done = () => { if (apply) apply(); };
      if (!live || r.shown === undefined || reducedMotion()) { r.shown = text; r.shownAction = action; put(r.label, text); done(); return; }
      if (text === r.shown) { r.shownAction = action; done(); return; }
      const wait = sweepLeft(r.label);
      if (wait > 0) { r.wantTimer = later(() => { if (r.el.isConnected) setWords(r, text, action, true, apply); }, wait + 20); return; }
      done();
      const from = r.shown;
      const calls = action != null && r.shownAction != null;
      const kinds = calls ? !!action && !!r.shownAction && action !== r.shownAction : true;
      r.shown = text;
      r.shownAction = action;
      put(r.label, text);
      if (kinds) handoff(r, from, false);
    }
    const STARTING = 'Starting chat';
    let thinkLine = null;
    let thinkTimer = null;
    let lastHead = null;
    function thinkRow() {
      const r = { el: el('div', 'cx-think-line') };
      r.el.setAttribute('role', 'status');
      r.el.append(wordsSlot(r));
      return r;
    }

    /* How long a conversation's first turn says Starting chat at least, from the moment its message shows, before
       Thinking: as long as Codex's page takes from showing that message to its turn being in progress, which is when it
       says Thinking in its place (337-566 ms over ten first turns on the page, 424 in the middle). */
    const STARTING_MS = 425;
    /* How long a first message that waits for its turn says Starting chat at most: one whose turn ended before it began
       without an error (stopped at once) stays the log's last row, in no turn, and would say it for good. */
    const WAIT_MAX_MS = 60000;
    /* The Thinking line (thinkLine): at the end of the log while the turn runs and nothing of it shows yet, shimmering.
       It is there as soon as the turn runs (the head says working from the turn's turnStart, Codex's turn/started, on),
       as Codex's page shows its Thinking once its turn is in progress, with no time of its own; with the words of the
       summary the turn is on when there is one. The conversation's first turn (`first`) says Starting chat instead,
       from the moment its message shows (`firstAt`, the message's time, so that a log drawn again keeps it), while the
       message waits for its turn (`waiting`) and STARTING_MS on from the message, then Thinking in its place, as Codex's
       page says Starting chat with the message while it creates the chat and Thinking once the turn is in progress.
       Words of a summary that take over from Thinking or Starting chat come in as a handoff. */
    /* When this page first drew the line for the conversation's first message: { id, since }. */
    let firstStart = null;
    /* While the line says Starting chat, each frame looks whether its time is up, and draws the log again then: the
       browser may hold a page's timers back to once a second while it still draws every frame. The timer stays for a
       page not drawn. */
    let thinkFrame = 0;
    function watchStarting() {
      thinkFrame = 0;
      if (!thinkLine || thinkLine.shown !== STARTING) return;
      if (clock() - thinkLine.since >= STARTING_MS) { paintTimeline(); return; }
      thinkFrame = requestAnimationFrame(watchStarting);
    }
    function paintThink(entries, { thinking, liveTitle, first, firstAt, firstId, waiting }) {
      clearTimeout(thinkTimer);
      if (!thinking) {
        if (thinkFrame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(thinkFrame);
        thinkFrame = 0;
        if (thinkLine) { shine(thinkLine.label, false); thinkLine.el.remove(); thinkLine = null; }
        return;
      }
      const fresh = !thinkLine;
      /* The time the line counts from, on the page's own clock: the first time this page drew the line for the
         conversation's first message (`firstId`), kept, so that a line drawn again does not start over; else the
         message's, as long ago as the host's time says it was sent (a page opened since). The page's estimate of the
         host's time moves with each message the host sends, so it only says how long ago, once. */
      if (fresh) {
        thinkLine = thinkRow();
        if (first && firstId != null && firstStart && firstStart.id === firstId) thinkLine.since = firstStart.since;
        else {
          const ago = first && typeof firstAt === 'number' ? Math.max(0, now() - firstAt) : 0;
          thinkLine.since = clock() - ago;
          if (first && firstId != null) firstStart = { id: firstId, since: thinkLine.since };
        }
        thinkLine.first = !!first;
      }
      let lastEl = [...entries].reverse().map((e) => e.el).find((n) => n.parentNode);
      /* After the lines of reconnects that follow the last row (paintReconnects). */
      while (lastEl && lastEl.nextElementSibling && lastEl.nextElementSibling !== thinkLine.el && /\bcx-reconnect\b/.test(String(lastEl.nextElementSibling.className || ''))) lastEl = lastEl.nextElementSibling;
      if (lastEl && lastEl.nextElementSibling !== thinkLine.el) lastEl.after(thinkLine.el);
      shine(thinkLine.label, true);
      const starting = thinkLine.first && (!!waiting || clock() - thinkLine.since < STARTING_MS);
      /* While the message waits, the line looks again once Starting chat would give way: the turn may have started with
         nothing drawn since, which says Thinking then; still waiting, it looks again at the most it says Starting chat. */
      if (waiting) thinkTimer = later(paintTimeline, (clock() - thinkLine.since < STARTING_MS ? thinkLine.since + STARTING_MS : thinkLine.since + WAIT_MAX_MS) - clock() + 20);
      else if (starting && !liveTitle) thinkTimer = later(paintTimeline, thinkLine.since + STARTING_MS - clock() + 20);
      if (starting && !liveTitle && clock() - thinkLine.since < STARTING_MS && !thinkFrame && typeof requestAnimationFrame === 'function') thinkFrame = requestAnimationFrame(watchStarting);
      const words = liveTitle || (starting ? STARTING : 'Thinking');
      if (thinkLine.shown === words) return;
      const from = thinkLine.shown;
      thinkLine.shown = words;
      put(thinkLine.label, words);
      if ((from === 'Thinking' || from === STARTING) && words !== 'Thinking') handoff(thinkLine, from, false);
    }

    /*
     * A gallery's row (`first`, the first image's) as Codex's page draws it: under its words, a strip of the images of
     * `rows` side by side under a line down their left, each row's image moved into it; open until a click on the row
     * folds it (a click that does not reach chat.js, which would open the row's input and result instead). The strip
     * folds and unfolds in 0.2 s (codex-timeline.css), hidden at once as it folds, as Codex's page has it: its box
     * (cx-gallery-disc) keeps it, `aria-hidden` while folded.
     *
     * An image shows once it has loaded (settleImage). While the gallery's turn runs (`live`) and the gallery is open,
     * each new image comes in from its top left over 0.58 s and the line grows down with the first, and the
     * strip keeps its latest image in view until the user scrolls it, touches it or moves into it, as Codex's page
     * follows a gallery that grows. A gallery drawn once its turn is over (one reopened) shows its images at once.
     */
    const galleryOpen = new Map();
    function galleryRow(first, key, rows, live) {
      if (!first.cxStrip) {
        first.cxDisc = el('div', 'cx-gallery-disc');
        const clip = el('div', 'cx-gallery-clip');
        first.cxLine = el('div', 'cx-gallery-line');
        first.cxStrip = el('div', 'cx-gallery-strip');
        first.cxLine.append(first.cxStrip);
        clip.append(first.cxLine);
        first.cxDisc.append(clip);
        first.el.append(first.cxDisc);
        first.cxFollow = true;
        const stay = () => { first.cxFollow = false; };
        first.cxStrip.addEventListener('pointerdown', stay);
        first.cxStrip.addEventListener('focusin', stay);
        first.cxStrip.addEventListener('wheel', (ev) => { if (ev.deltaX || ev.shiftKey) stay(); });
      }
      first.cxGallery = key;
      if (first.head && !first.cxGalleryClick) {
        first.cxGalleryClick = true;
        first.head.addEventListener('click', (ev) => {
          if (!first.el.classList.contains('cx-gallery')) return;
          ev.stopPropagation();
          galleryOpen.set(first.cxGallery, !(galleryOpen.has(first.cxGallery) ? galleryOpen.get(first.cxGallery) : true));
          paintTimeline();
        }, true);
      }
      const strip = first.cxStrip;
      const open = galleryOpen.has(key) ? galleryOpen.get(key) : true;
      const disc = first.cxDisc;
      disc.hidden = false;
      disc.setAttribute('aria-hidden', open ? 'false' : 'true');
      if (open) disc.removeAttribute('inert'); else disc.setAttribute('inert', '');
      /* Images come in so only while the gallery runs and is open; one drawn otherwise shows at once. */
      if (live && open && !first.cxShown) disc.classList.add('cx-reveal');
      let at = null;
      let added = false;
      for (const r of rows) {
        if (!r.madeBox) continue;
        if (at ? at.nextElementSibling !== r.madeBox : strip.children[0] !== r.madeBox) { if (at) at.after(r.madeBox); else strip.prepend(r.madeBox); }
        at = r.madeBox;
        added = settleImage(first, r.madeBox) || added;
      }
      first.cxShown = true;
      if (added && live && first.cxFollow && typeof strip.scrollTo === 'function') strip.scrollTo({ left: strip.scrollWidth, behavior: reducedMotion() ? 'auto' : 'smooth' });
      first.el.classList.toggle('cx-gallery-open', open);
      if (first.head) first.head.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    /* Marks `box`, an image in `first`'s gallery, ready once it shows and its picture has loaded (cx-ready), which
       gives it its room and the gallery its own once it is the first (codex-timeline.css), and starts it coming in
       where the gallery reveals its images (cx-reveal), the gallery's line with the first; true when it starts waiting
       for that now. One that could not load stays out of the way (chat.js puts a blank in its place, or the picture
       fails), as Codex's page keeps an image it could not load out of its gallery; a box with words in place of its
       picture (images turned off) shows them. chat.js may draw the picture again: it is waited for again. */
    function settleImage(first, box) {
      if (box.hidden || box.classList.contains('cx-ready')) return false;
      const img = typeof box.querySelector === 'function' ? box.querySelector('img') : null;
      const blank = typeof box.querySelector === 'function' ? box.querySelector('.image-blank') : null;
      if (box.cxSettled && box.cxSettled === (img || blank || true)) return false;
      box.cxSettled = img || blank || true;
      const ready = () => {
        if (box.cxSettled !== img) return;
        if (typeof box.getBoundingClientRect === 'function') box.getBoundingClientRect();
        box.classList.add('cx-ready');
        first.cxDisc.classList.add('cx-ready');
      };
      if (img && img.complete && img.naturalWidth > 0) ready();
      else if (img) img.addEventListener('load', ready, { once: true });
      else if (!blank) { box.classList.add('cx-ready'); first.cxDisc.classList.add('cx-ready'); }
      return true;
    }

    /* Draws the Worked for lines, the groups' lines and the MCP calls' lines, the lines between messages far apart in
       time, and the time under each turn's reply; hides what a closed line holds. */
    function paintTimeline() {
      const entries = expandEntries((typeof deps.entries === 'function' ? deps.entries() : []).filter((e) => e && e.item && e.el));
      const items = entries.map((e) => e.item);
      const byId = new Map(entries.map((e) => [e.item.id, e]));
      bgRows = backgroundRows();
      const stoppedBefore = stoppedNow;
      stoppedNow = stoppedTurns(items);
      stopAtNow = new Map(items.filter((it) => it.kind === 'figures' && it.turn != null && stoppedNow.has(it.turn)).map((it) => [it.turn, Number(it.at) || 0]));
      const endedTurns = new Set(items.filter((it) => it.kind === 'figures' && it.turn != null).map((it) => it.turn));
      const endedBefore = endedNow;
      endedNow = endedTurns;
      const folds = workFolds(items);
      /* The turn still running, and what of it shows: its rows after your last message. */
      const h = head();
      let lastUser = -1;
      items.forEach((it, i) => { if (it.kind === 'user') lastUser = i; });
      const tail = items.slice(lastUser + 1);
      const working = !!h && h.status === 'working' && !tail.some((it) => it.kind === 'figures');
      const liveTurn = working ? ([...tail].reverse().find((it) => it.turn != null) || {}).turn : null;
      /* While an MCP server's form waits, the call that asked for it is not drawn, neither in a group nor as a row: Codex's
         page shows the form's line alone, and the call once the form is answered (heldCalls). */
      const held = heldCalls(items);
      const drawn = held.size ? items.filter((it) => !held.has(it.id)) : items;
      const groups = activityGroups(drawn, { live: liveTurn == null ? null : liveTurn, prose: prose() });
      const reps = repeatRuns(drawn, { prose: prose() });
      const live = liveReasoning(items);
      const liveTitle = working ? liveHeading(tail) : '';
      const liveGroup = working ? groups.find((g) => g.live) || null : null;
      /* A quiet reply shows as any reply does on this page, so it too is something of the turn that shows. */
      const shownInTail = tail.some((it) => it.id !== live && !unshown(it, live) && it.hidden !== true
        && (it.kind === 'tool' || (it.kind === 'other' && it.otherKind !== 'reasoning') || (it.kind === 'text' && it.phase !== 'commentary')));
      /* The conversation's first message, sent and waiting for its turn to start: the last row of the log, in no turn
         yet, the conversation not running, nothing ended before it. */
      const users = items.filter((it) => it.kind === 'user');
      const lastItem = items[items.length - 1];
      const waiting = !working && (!h || h.status === 'idle') && users.length === 1 && !!lastItem && lastItem === users[0] && lastItem.turn == null
        && !items.some((it) => it.kind === 'figures') && !(typeof lastItem.at === 'number' && now() - lastItem.at >= WAIT_MAX_MS);
      const thinking = (working && !liveGroup && !shownInTail) || waiting;
      /* The conversation's first turn: one message of yours at most, and no turn ended before it. */
      const first = waiting || (working && users.length <= 1 && !items.some((it) => it.kind === 'figures' && it.turn !== liveTurn));
      const firstAt = first && users[0] && typeof users[0].at === 'number' ? users[0].at : null;
      /* A read, search or listing still running in a group while the turn runs says the command it runs, as on Codex's
         page; a row of chat.js's whose words change so is drawn again (this page's own rows are drawn just below). */
      const grouped = new Set(groups.flatMap((g) => g.ids));
      const exploring = new Set(working ? items.filter((it) => it.kind === 'tool' && it.state === 'running' && grouped.has(it.id) && groupRole(it) === 'explore').map((it) => it.id) : []);
      const turned = new Set([...exploring].filter((id) => !exploringNow.has(id)).concat([...exploringNow].filter((id) => !exploring.has(id))));
      exploringNow = exploring;
      for (const e of entries) if (!e.cxPart && turned.has(e.item.id)) { const own = e.cxEntry || e; paintTool(own, own.item); }
      /* A call still running whose turn the user has just stopped is drawn again at once (its words and card, paintTool). */
      for (const e of entries) {
        const it = e.item;
        if (!e.cxPart && it.kind === 'tool' && it.state === 'running' && stoppedNow.has(it.turn) !== stoppedBefore.has(it.turn) && !turned.has(it.id)) { const own = e.cxEntry || e; paintTool(own, own.item); }
        /* So is a command whose turn has just ended, which then reads as a background terminal or without its time. */
        else if (!e.cxPart && it.kind === 'tool' && isShell(it.name) && endedNow.has(it.turn) !== endedBefore.has(it.turn) && !turned.has(it.id)) { const own = e.cxEntry || e; paintTool(own, own.item); }
      }
      for (const e of entries) if (e.cxPart) paintPart(e.cxPart, e.item);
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
        /* The line has the icon of the call Codex's page heads it with, or none (groupIcon), which changes with its
           words. */
        const iconName = groupIcon(g.calls.map((id) => (byId.get(id) || {}).item), stoppedNow);
        const runs = (g.running || g.live) && !endedTurns.has(g.turn);
        /* On a running line, as Codex's page swaps its icon: the new one fades in while the one it replaces fades out
           over it, both in 0.2 s; an icon coming where there was none fades in as the words make room for it, and one
           going with none after it fades out first. Where motion is reduced, the icon simply changes. */
        const markIt = () => {
          if (r.markName !== iconName) {
            const was = r.markName;
            const going = runs && r.shown !== undefined && was && !reducedMotion() ? [...r.mark.children].find((c) => !c.classList.contains('cx-icon-out')) || null : null;
            const coming = iconName ? icon(iconName) : null;
            r.markName = iconName;
            r.mark.replaceChildren(...(coming ? [coming] : []));
            clearTimeout(r.iconTimer);
            if (going) {
              going.classList.add('cx-icon-out');
              r.mark.prepend(going);
              if (coming) restartClass(coming, 'cx-receive');
              r.iconTimer = later(() => { going.remove(); r.mark.hidden = !r.markName; }, 200);
            } else if (iconName && !was && runs && r.shown !== undefined && !reducedMotion()) {
              restartClass(r.mark, 'cx-receive');
              restartClass(r.slot, 'cx-make-room');
            }
            if (going && !iconName) return;
          }
          r.mark.hidden = !iconName;
        };
        if (r.shown === undefined) markIt();
        /* A group starts folded, running or not, its line saying what it does, as on Codex's page. */
        r.open = groupOpen.has(g.key) ? groupOpen.get(g.key) : false;
        r.el.className = `cx-group-line${r.open ? ' open' : ''}`;
        /* The turn's live line says the summary it is on, else what the call running last does, else what it said
           last (between calls), as Codex's page heads it. */
        const isHead = g === liveGroup;
        const words = isHead && liveTitle ? liveTitle : g.label ? (g.ownWords ? rowWords(first) : g.label) : (r.shown || 'Working');
        const action = isHead && liveTitle ? null : g.label ? g.action : r.shown ? r.shownAction : null;
        const fresh = r.shown === undefined;
        shine(r.label, runs);
        setWords(r, words, action, runs, markIt);
        /* The turn's first group's line takes over from the Thinking line, when it has an icon; a live line that comes
           after a row has its icon fade in. */
        if (fresh && isHead && lastHead && lastHead.key === 'think' && lastHead.text && !r.mark.hidden) handoff(r, lastHead.text, true);
        else if (fresh && isHead && !r.mark.hidden && !reducedMotion()) restartClass(r.mark, 'cx-receive');
        r.el.setAttribute('aria-expanded', r.open ? 'true' : 'false');
        r.el.dataset.tip = r.open ? 'Fold these calls' : 'Show these calls';
        if (closedWork(inWork.get(g.before))) out.work.add(`line:${g.key}`);
        addLead(g.before, r.el);
        for (const id of g.ids) { const e = byId.get(id); if (e) mark(e.el, 'cx-in-group', true); }
        if (!r.open) for (const id of g.ids) out.group.add(id);
      }
      for (const e of entries) if (!groups.some((g) => g.ids.includes(e.item.id))) mark(e.el, 'cx-in-group', false);
      /* A command running by itself is its own row here; on Codex's page it heads a group of its own, whose line
         shimmers the same while its turn runs. */
      for (const e of entries) {
        const it = e.item;
        const lone = it.kind === 'tool' && it.state === 'running' && isShell(it.name) && !exploreWords(actionsOf(it), cwdOf(it))
          && !e.el.classList.contains('cx-in-group') && !endedTurns.has(it.turn);
        if (e.head) shine(e.head, lone);
      }

      const repKeys = new Set(reps.map((x) => x.key));
      drop(repRows, repKeys);
      for (const x of reps) {
        let r = repRows.get(x.key);
        if (!r) { r = lineRow('cx-rep-line', () => { repOpen.set(x.key, !r.open); paintTimeline(); }); r.count = el('span', 'cx-rep-count'); r.slot.after(r.count); r.mark = el('span', 'cx-row-icon'); r.el.prepend(r.mark); repRows.set(x.key, r); }
        /* The line of a run of calls has the icon of the tool they call, as Codex's page draws it. */
        const repIcon = rowIcon((byId.get(x.before) || {}).item);
        if (r.markName !== repIcon) { r.markName = repIcon; r.mark.replaceChildren(...(repIcon ? [icon(repIcon)] : [])); }
        r.mark.hidden = !repIcon;
        r.open = repOpen.has(x.key) ? repOpen.get(x.key) : false;
        r.el.className = `cx-rep-line${r.open ? ' open' : ''}`;
        put(r.label, x.label);
        put(r.count, `\u00b7 ${x.count} ${x.unit || 'calls'}`);
        r.el.setAttribute('aria-expanded', r.open ? 'true' : 'false');
        if (closedWork(inWork.get(x.before))) out.work.add(`line:${x.key}`);
        const g = groups.find((y) => y.ids.includes(x.before));
        if (g && !(groupRows.get(g.key) || {}).open) out.group.add(`line:${x.key}`);
        addLead(x.before, r.el);
        if (!r.open) for (const id of x.ids) out.rep.add(id);
      }

      for (const [id, nodes] of lead) { const e = byId.get(id); if (e && e.el.parentNode) placeBefore(e.el, nodes); }
      /* The images a turn looked at are one gallery after the group they came in (imageGalleries), as on Codex's page:
         the first image's row says how many there are, and under it, open until a click on it folds it, the images side
         by side; the other images' rows are put away, their images moved into it (galleryRow). */
      const counts = new Map();
      const inGallery = new Set();
      for (const gal of imageGalleries(items)) {
        const shown = gal.ids.map((id) => byId.get(id)).filter((e) => e && e.el.parentNode);
        if (!shown.length) continue;
        const after = gal.after ? byId.get(gal.after) : null;
        let at = after && after.el.parentNode ? after.el : null;
        shown.forEach((e, n) => {
          e.el.classList.toggle('cx-gallery-more', n > 0);
          e.el.classList.toggle('cx-gallery', n === 0);
          if (at && at.nextElementSibling !== e.el) at.after(e.el);
          at = e.el;
          inGallery.add(e);
        });
        /* Its images come in as they come while its turn runs. */
        const galTurn = shown[0].item.turn;
        const galLive = working && galTurn != null && galTurn === liveTurn && !endedTurns.has(galTurn);
        galleryRow(shown[0], gal.key, shown, galLive);
        /* Its count rolls as it grows while its turn runs (paintCount). */
        shown[0].cxGalleryLive = galLive;
        counts.set(shown[0].item.id, shown.length);
      }
      for (const e of entries) {
        if (inGallery.has(e) || !e.madeBox) continue;
        e.el.classList.remove('cx-gallery', 'cx-gallery-more');
        if (e.madeBox.parentNode !== e.el && e.head) e.head.after(e.madeBox);
        if (e.cxDisc) e.cxDisc.hidden = true;
      }
      const recount = [...counts].filter(([id, n]) => (galleryCounts.get(id) || 1) !== n).map(([id]) => id);
      galleryCounts = counts;
      for (const id of recount) { const e = byId.get(id); if (e && e.head) paintTool(e, e.item); }
      paintReconnects(entries, byId, h && h.retry, liveTurn);
      /* Retry stands under the busy server's error of the conversation's last turn, while nothing runs. */
      const lastTurn = ([...items].reverse().find((it) => it.turn != null) || {}).turn;
      const idle = !h || h.status === 'idle';
      for (const e of entries) if (busyNotice(e.item) || e.cxRetry) paintRetry(e, busyNotice(e.item) && idle && e.item.turn === lastTurn && !items.slice(items.indexOf(e.item) + 1).some((it) => it.kind === 'user'));
      paintThink(entries, { thinking, liveTitle, first, firstAt, firstId: first && users[0] ? users[0].id : null, waiting });
      /* The summary of reasoning the live line says is not drawn as a row as well. */
      const kept = (liveGroup || thinking) ? '' : live;
      lastHead = liveGroup ? { key: liveGroup.key, text: (groupRows.get(liveGroup.key) || {}).shown || '' }
        : thinking && thinkLine && !thinkLine.el.hidden ? { key: 'think', text: thinkLine.shown || '' } : null;
      const stopped = stoppedNow;
      for (const e of entries) {
        const id = e.item.id;
        /* A stopped turn's figures go only where no reply carries them (a row of their own). */
        const quiet = stopNote(e.item, stopped);
        if (e.item.kind === 'figures') {
          if (e.row) e.row.classList.toggle('cx-unshown', quiet);
          mark(e.el, 'cx-unshown', unshown(e.item, kept));
          /* The turn's time stands over its reply when no Worked for line says it, in the words of Codex's page. */
          const own = !folds.has(e.item.turn);
          e.el.classList.toggle('cx-own-dur', own);
          const d = own && typeof e.el.querySelector === 'function' ? e.el.querySelector('.dur') : null;
          if (d) put(d, replyDuration(e.item.durationMs));
        }
        else mark(e.el, 'cx-unshown', unshown(e.item, kept) || quiet || held.has(id));
        mark(e.el, 'cx-work-out', out.work.has(id));
        mark(e.el, 'cx-group-out', out.group.has(id));
        mark(e.el, 'cx-rep-out', out.rep.has(id));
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
        /* A separator named by its whole words, the time in a <time> with its moment, as on Codex's page. */
        if (!r) {
          r = { el: el('div', 'cx-day') };
          r.el.setAttribute('role', 'separator');
          r.time = el('time', 'cx-day-time');
          r.day = el('span', 'cx-day-day');
          r.rest = el('span', 'cx-day-rest');
          r.time.append(r.day, r.rest);
          r.el.append(r.time);
          dayRows.set(id, r);
        }
        put(r.day, d.day);
        put(r.rest, d.rest);
        r.el.setAttribute('aria-label', `${d.day}${d.rest}`);
        const at = Number(e.item.at);
        if (Number.isFinite(at) && at > 0) r.time.setAttribute('datetime', new Date(at).toISOString());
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
        /* A turn's change card is not drawn in the everyday detail mode, as on Codex's page. */
        if (e.changes) e.el.classList.toggle('cx-prose-out', prose());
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

      /* The time under a reply, and where the page's own times are turned off (agentTower.chat.timestamps) the time among
         your message's buttons, both shown while the pointer is over the message, the time in full in their tip, as
         Codex's page has them (codex-timeline.css). */
      for (const e of entries) {
        if (!e.item) continue;
        const user = e.item.kind === 'user';
        const host = user ? userActs(e) : e.item.kind === 'text' ? e.acts : null;
        if (!host) continue;
        let t = timeOf.get(e);
        if (!t) { t = el('span', user ? 'cx-user-time' : 'cx-reply-time'); timeOf.set(e, t); }
        put(t, e.item.at ? replyTime(e.item.at, now()) : '');
        const full = e.item.at ? fullTime(e.item.at) : '';
        if (t.getAttribute('title') !== full) { if (full) t.setAttribute('title', full); else t.removeAttribute('title'); }
        if (t.parentNode !== host) host.append(t);
      }
      /* Lines no longer on the page shimmer no more; this is done last, once the lines of this drawing are in place. */
      for (const n of [...shining]) if (!n.isConnected) shine(n, false);
    }

    /* Each second: the time on the rows of commands that run, and the words of a compaction that runs. */
    function tick() {
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      for (const e of entries) if (e && e.item && e.item.kind === 'tool' && e.item.state === 'running' && e.head) paintTool(e, e.item);
      for (const e of entries) if (e && e.item && e.item.kind === 'compaction' && e.item.status === 'running' && e.el) paintCompaction(e, e.item);
      for (const rows of partRows.values()) for (const r of rows.values()) if (r.part && r.part.state === 'running') paintPart(r, r.part);
    }

    return { paintTool, paintOther, paintReasoning, paintRequest, paintItem, pillTip, paintParent, paintTimeline, tick, clockName, setDetail, detail: () => detail };
  }

  return { durationText, timeOfDay, dayParts, replyTime, daySeparators, unwrapShell, shellCommand, declinedCommand, callParts, expandCalls, exploreWords, skillInfo, callWords, toolName, webCommand, rowIcon, PHOTOS, UNKNOWN_END, clockName, reasoningTitle,
    DETAIL_MODES, detailLevel, quotedTerms, everydayRequest, ASK_PERMISSION,
    liveReasoning, liveHeading, unshown, workFolds, stoppedTurns, stopNote, replyDuration, workedWords, groupRole, patchFiles, groupLabel, groupIcon, runningLabel, activityGroups, imageGalleries, repeatRuns, otherDetailShown, dividerOf, MODEL_CHANGE_TIP,
    requestButtons, headedRequest, mcpForm, formWords, heldCalls, askedAnswers, askedWords, NO_ANSWER, IMPLEMENT_WORDS, compactionWords, LONG_COMPACTION, childLine, diffFiles, fileChange, fileCounts, langOf,
    requestIcon, HAND, usageLimitNotice, elapsedText, shellWords, dateCommand, skillScript, commandOutput, reroutedWarning, reconnectWords, busyNotice, asideFold, fullTime,
    create };
}));
