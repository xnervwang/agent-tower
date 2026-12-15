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
   * ended. A command that has ended once its turn is over and that Codex ran in a terminal of its own (its
   * `display.processId`, or one the head lists as a background terminal) is a background terminal, written without its
   * time: Ran <command>, Background terminal finished, or, where it was stopped part way (state aborted), Background
   * terminal stopped with <command>; one that ended after the user stopped its turn is named by how it ended, as any
   * other. A command still running after its turn is over is
   * one too: Started background terminal with <command>. A command that only reads the date and time says so (Checked
   * the current date and time), and one that runs a script of a skill names the script and the skill (Ran script run.py
   * from Fmt skill, Started background terminal running run.py from Fmt skill). A command without a line of its own is
   * named only as one: Ran command, Stopped command.
   */
  function callWords(item, { background = false, stopped = false, now = Date.now(), exploring = false, prose = false, open = true, turnOver = false } = {}) {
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
    /* Stopped part way where it ran. One that ended after the user stopped its turn is named by how it ended, as
       Codex's page names a command once Codex says it ended, whenever that was. */
    const interrupted = it.state === 'aborted';
    /* A command still running once the user stopped its turn is a background terminal whose end Codex has not
       confirmed, which Codex's page names so, without the command, until it ends. */
    if (running && stopped) return { name: UNKNOWN_END, summary: '', icon: ICONS.stopped };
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
   * turn the user stopped: Codex's page writes nothing under it, its rows standing as they are. Nor has a turn whose
   * only rows to fold are the model's questions the user answered: Codex's page leaves them standing in the log then,
   * and folds them only with the turn's other work.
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
    const byId = new Map(list.map((it) => [it.id, it]));
    const answeredAsk = (id) => { const it = byId.get(id); return !!it && it.kind === 'other' && String(it.otherKind || '') === 'agentMessage' && it.answered === true; };
    for (const [turn, f] of [...out]) if (f.ids.every(answeredAsk)) out.delete(turn);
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
  /* What an MCP call is named by in its group, as its row says it after the server's name (agent-own.js callHead): what
     Codex says it is doing while it runs or did once done (invoking, invoked), else the tool's title or name. */
  function mcpWords(it) {
    const m = (it && it.mcp) || {};
    const said = it && it.state === 'running' ? m.invoking : it && it.state === 'done' ? m.invoked : '';
    return String(said || m.toolTitle || m.tool || (it && (it.summary || it.name)) || 'tool');
  }
  /* Whether a run of calls to one MCP tool reads pages of one thing, which Codex's page counts as pages: each call's
     arguments the same but for its cursor (cursor, itemCursor, words of their own), every call after the first with
     one, no two with the same. */
  function pagedRun(items) {
    let rest = null;
    const seen = new Set();
    for (const it of items) {
      const args = inputOf(it && it.input);
      const { cursor, itemCursor, ...others } = args;
      if ((cursor != null && !(typeof cursor === 'string' && cursor)) || (itemCursor != null && !(typeof itemCursor === 'string' && itemCursor))) return false;
      if (rest != null && (JSON.stringify(sortedKeys(rest)) !== JSON.stringify(sortedKeys(others)) || (cursor == null && itemCursor == null))) return false;
      const key = JSON.stringify([cursor == null ? null : cursor, itemCursor == null ? null : itemCursor]);
      if (seen.has(key)) return false;
      seen.add(key);
      rest = others;
    }
    return items.length > 1;
  }
  /* A value with its objects' keys in order, so that two equal values write the same JSON. */
  function sortedKeys(v) {
    if (Array.isArray(v)) return v.map(sortedKeys);
    if (!v || typeof v !== 'object') return v;
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortedKeys(v[k]);
    return out;
  }
  /* Whether an MCP call ended because it ran out of time, as Codex's page tells it from the call's error: Codex's
     "timed out awaiting tools/call after <time>", alone or as the cause of its "tool call failed" for the call's
     server and tool; its row then says " · Timed out" after its words. */
  function mcpTimedOut(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.state !== 'error' || !it.mcp) return false;
    const lead = 'tool call error: ';
    let s = String(it.result || '').trim();
    if (!s.startsWith(lead)) return false;
    s = s.slice(lead.length);
    const failed = `tool call failed for \`${it.mcp.server}/${it.mcp.tool}\`\n\nCaused by:\n    `;
    if (s.startsWith(failed)) {
      s = s.slice(failed.length);
      const tail = '\n    1: deadline has elapsed';
      if (s.startsWith('0: ') && s.endsWith(tail)) s = s.slice(3, -tail.length);
    }
    return /^timed out awaiting tools\/call after \d+(?:s|ms|µs|ns)$/.test(s);
  }
  const TIMED_OUT = '\u00b7 Timed out';
  /* A value as JSON laid out with two spaces, as Codex's page shows a tool's structured result. */
  const prettyJson = (v) => { try { return JSON.stringify(v, null, 2) || 'null'; } catch (_) { return ''; } };
  /* A content block's annotations as Codex's page lists them under it: "Annotations: audience=user; priority=0.5". */
  function annotationsLine(a) {
    if (!a || typeof a !== 'object') return '';
    const parts = [];
    if (Array.isArray(a.audience) && a.audience.length) parts.push(`audience=${a.audience.join(', ')}`);
    if (a.priority != null) parts.push(`priority=${String(a.priority)}`);
    if (a.lastModified != null) parts.push(`lastModified=${a.lastModified}`);
    return parts.length ? `Annotations: ${parts.join('; ')}` : '';
  }
  /*
   * An MCP call's result as Codex's page shows it under the call (its content blocks, display.mcp, from the engine):
   * { error } for one that failed, its error's words; else { blocks, json, empty }: `blocks` each a block of its own
   * kind ({ kind: 'text', text } with its annotations' line after the words; 'image' with its picture's data address;
   * 'audio', which this page cannot play; 'link', "Read <its name>"; 'resource', its URI, MIME type and content;
   * 'other', the block as JSON), `json` the structured result laid out, or the one text block when it is JSON (which
   * then stands for it), `empty` when there is neither: "Tool returned no content". Null for a call whose blocks the
   * engine did not give, whose output chat.js shows as it is.
   */
  const NO_CONTENT = 'Tool returned no content';
  const IMAGE_ALT = 'Image returned by tool';
  const AUDIO_UNAVAILABLE = 'Audio unavailable';
  function mcpResult(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (!it.mcp || it.state === 'running') return null;
    if (it.state === 'error') return { error: String(it.result || '') };
    const d = it.display && it.display.mcp && typeof it.display.mcp === 'object' ? it.display.mcp : null;
    if (!d) return null;
    const content = (Array.isArray(d.content) ? d.content : []).filter((b) => b && typeof b === 'object');
    const structured = d.structuredContent != null ? prettyJson(d.structuredContent) : null;
    let single = null;
    if (content.length === 1 && content[0].type === 'text' && content[0].annotations == null) {
      const t = String(content[0].text || '').trim();
      if (t[0] === '{' || t[0] === '[') { try { single = prettyJson(JSON.parse(t)); } catch (_) { single = null; } }
    }
    const json = structured != null ? structured : single;
    const shown = single != null && single === json ? [] : content;
    const blocks = shown.map((b) => {
      const ann = annotationsLine(b.type === 'resource' ? b.resource && b.resource.annotations : b.annotations);
      switch (b.type) {
        case 'text': return { kind: 'text', text: ann ? `${String(b.text || '')}\n${ann}` : String(b.text || '') };
        case 'image': return { kind: 'image', src: typeof b.data === 'string' && b.data ? `data:${b.mimeType || 'image/png'};base64,${b.data}` : '', alt: IMAGE_ALT, note: ann };
        case 'audio': return { kind: 'audio', text: AUDIO_UNAVAILABLE, note: ann };
        case 'resource_link': return { kind: 'link', text: `Read ${b.title || b.name || b.uri || ''}`.trim(), note: ann };
        case 'resource': {
          const r = b.resource && typeof b.resource === 'object' ? b.resource : {};
          return { kind: 'resource', uri: String(r.uri || ''), mimeType: r.mimeType ? String(r.mimeType) : '', content: r.text != null ? String(r.text) : r.blob != null ? String(r.blob) : '', note: ann };
        }
        default: return { kind: 'other', text: prettyJson(b) };
      }
    });
    return { blocks, json, empty: !blocks.length && json == null };
  }
  /* The raw output of an MCP call, as Codex's page opens it from the button at its result's foot: its heading, "Raw
     <server>.<tool> tool call output", and the call's id, invocation, time and result as JSON. */
  function rawOutput(item) {
    const it = item && typeof item === 'object' ? item : {};
    const m = it.mcp || {};
    const d = it.display && it.display.mcp && typeof it.display.mcp === 'object' ? it.display.mcp : null;
    const args = inputOf(it.input);
    const result = it.state === 'error' ? { type: 'error', error: String(it.result || '') }
      : { type: 'success', content: d && Array.isArray(d.content) ? d.content : [{ type: 'text', text: String(it.result || '') }], ...(d && d.structuredContent != null ? { structuredContent: d.structuredContent } : {}) };
    const durationMs = Number(it.doneAt) > 0 && Number(it.at) > 0 ? Math.max(0, Number(it.doneAt) - Number(it.at)) : null;
    return { heading: `Raw ${m.server || ''}.${m.tool || ''} tool call output`,
      json: prettyJson({ callId: it.toolId || it.id || '', invocation: { server: m.server || '', tool: m.tool || '', arguments: args }, durationMs, result }) };
  }
  /* What joins a call to the run of calls before it, as Codex's page joins them inside a group: a call to an MCP
     server's tool that ended well, by server and tool; a command that ran to exit code 0 without being asked about, by
     its folder and its line. '' for a call that joins none, and parts any run it falls in: one still running, one that
     failed, any other. `asked` are the ids of the calls a request asked about, which Codex's page keeps apart once the
     request is answered as well (it goes by the call's approval request, which stays on the call): the call's own mark
     of its request (permissionItem) goes once the request is answered, the request's of its call stays. */
  function runKey(it, asked) {
    if (!it || it.state !== 'done') return '';
    const role = groupRole(it);
    if (role === 'mcp') return `mcp\n${it.mcp.server || it.mcp.serverTitle}\n${it.mcp.tool || ''}`;
    if (role !== 'command' || it.permissionItem || (asked && asked.has(it.cxOf || it.id)) || !(it.display && it.display.exitCode === 0)) return '';
    const command = shellCommand(it.input);
    return command ? `run\n${String(inputOf(it.input).cwd || '')}\n${command}` : '';
  }
  /*
   * The calls of a group one after another that Codex's page folds under one line (two or more): calls to the same tool
   * of an MCP server, "<tool> · N calls", or "· N pages" for calls that read one thing page by page (pagedRun), and runs
   * of the same command, "<command> · N runs": [{ key, before, ids, label, count, unit }]. Only a group's calls fold so; rows it holds without counting do not part them. `items` are the log's
   * items, each call as the rows Codex's page draws for it (expandCalls). With `prose` (the everyday detail mode) a run
   * of a command is "Ran command · N runs", as its rows name it.
   */
  function repeatRuns(items, { prose = false } = {}) {
    const list = Array.isArray(items) ? items.filter((it) => it && it.id) : [];
    const byId = new Map(list.map((it) => [it.id, it]));
    /* The calls a request of the log asked about: its `toolItem`, which the view model gives it when it is made. */
    const asked = new Set(list.filter((it) => it.kind === 'permission' && it.toolItem).map((it) => it.toolItem));
    const out = [];
    for (const g of activityGroups(list)) {
      let run = null;
      const close = () => {
        if (run && run.calls >= 2) {
          const ids = run.ids.slice(0, run.last + 1);
          const unit = run.unit === 'calls' && pagedRun(ids.map((id) => byId.get(id)).filter((it) => it && groupRole(it) !== 'skip')) ? 'pages' : run.unit;
          out.push({ key: `r:${run.ids[0]}`, before: run.ids[0], ids, label: run.label, count: run.calls, unit });
        }
        run = null;
      };
      for (const id of g.ids) {
        const it = byId.get(id);
        if (!it) continue;
        if (groupRole(it) === 'skip') { if (run) run.ids.push(id); continue; }
        const key = runKey(it, asked);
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
  /*
   * An automatic review's row as Codex's page draws it: { action, sub, warn, running, explain, command, denied }. The
   * row says the action reviewed (`action`); under it the review's verdict (`sub`, "Auto-review approved"), which
   * opens on what explains it (`explain`, the reviewer's rationale, else the outcome's sentence), its words in the
   * warning's colour for a high risk denied (`warn`) and shimmering while it runs; for a command or a file change the
   * review denied (the engine titles it "Command declined by auto-review: …"), "Requires explicit authorization", with
   * "because this action is considered high risk" for a high risk one, which opens on why it was denied; and for a
   * command, the command in a box (`command`). The engine gives the action as the first line of the row's words and
   * the explanation after it; the review's record (detail) says its risk and the command.
   */
  const DECLINED_ROW = /^(?:Command|File change) declined by auto-review:\s*/;
  const AUTHORIZATION = 'Requires explicit authorization';
  const AUTHORIZATION_HIGH = 'Requires explicit authorization because this action is considered high risk';
  function reviewView(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (!REVIEW_KIND.test(String(it.otherKind || ''))) return null;
    let record = null;
    try { record = typeof it.detail === 'string' && it.detail.trim() ? JSON.parse(it.detail) : it.detail && typeof it.detail === 'object' ? it.detail : null; } catch (_) { record = null; }
    const action = record && record.action && typeof record.action === 'object' ? record.action : {};
    const review = record && record.review && typeof record.review === 'object' ? record.review : {};
    const title = String(it.title || '').trim();
    const lines = String(it.text || '').split('\n');
    const high = String(review.riskLevel || '').toLowerCase() === 'high';
    const command = action.type === 'command' ? String(action.command || '') : action.type === 'execve'
      ? [action.program, ...(Array.isArray(action.argv) ? action.argv.slice(1) : [])].filter(Boolean).join(' ') : '';
    if (DECLINED_ROW.test(title)) {
      return { action: title.replace(DECLINED_ROW, '') || title, sub: high ? AUTHORIZATION_HIGH : AUTHORIZATION, warn: false, running: false,
        explain: lines.join('\n').trim(), command, denied: true };
    }
    const first = lines[0] && lines[0].trim() ? lines[0].trim() : title;
    return { action: first, sub: title, warn: high && (review.status === 'denied' || /^Auto-review denied/.test(title)), running: it.state === 'running',
      explain: lines.slice(1).join('\n').trim(), command, denied: false };
  }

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
  /* A rule Codex keeps for a host (a network policy amendment), and the first of them that allows: the answer Codex's
     page puts on its own button at the card's left, Always allow. An MCP tool's approval has its own (persist always). */
  const NETWORK_RULE = /^applyNetworkPolicyAmendment:/;
  const ALWAYS_ALLOW = /^applyNetworkPolicyAmendment:allow:|^always$/;
  /* The answers Codex's page offers under Allow once's ⌄ for a request of each kind (by its heading), the first that
     the request has: Allow similar commands for a command, Allow all edits for a file change, and Allow this
     conversation for any other (an internet access, a permissions request, an MCP tool's call). */
  const SCOPED = Object.freeze({ Terminal: ['acceptWithExecpolicyAmendment'], 'Edit files': ['acceptForSession'] });
  const SCOPED_ANY = ['acceptForSession', 'allowSession', 'session'];
  /*
   * How Codex's page lays out a request's answers: { allow, deny, lead, scoped, stop, menu }. `allow` is the main
   * button's answer (Allow once, Enter), `deny` the one Deny sends (Esc), `lead` the answer of the outline button at
   * the card's left (Always allow), `scoped` the one answer of the request's own kind that Codex's page lists under
   * the main button's ⌄ (SCOPED), and `menu` what that ⌄ lists, unnumbered: Allow once and `scoped`, then `stop`, Deny
   * and stop the turn, which this page keeps where Codex's page has none; no ⌄ when there is neither. Other answers a
   * request carries (a rule for another host, one that denies a host) are not drawn, as on Codex's page. `choices` are
   * [{ id, label }] in the request's order; `heading` the request's heading; `prose` the everyday detail mode, where a
   * permissions request has no Allow this conversation.
   */
  function requestButtons(choices, { heading = '', prose = false } = {}) {
    const list = (Array.isArray(choices) ? choices : []).filter((c) => c && c.id);
    const deny = list.find((c) => DENIES.includes(c.id)) || null;
    const stop = list.find((c) => STOPS.includes(c.id)) || null;
    const lead = list.find((c) => ALWAYS_ALLOW.test(c.id)) || null;
    const kinds = SCOPED[String(heading || '').trim()] || SCOPED_ANY.filter((id) => !(prose && id === 'allowSession'));
    const scoped = kinds.map((id) => list.find((c) => c.id === id)).find(Boolean) || null;
    const allow = list.find((c) => c !== deny && c !== stop && c !== lead && c !== scoped && !NETWORK_RULE.test(c.id) && !SCOPED_ANY.includes(c.id)
      && c.id !== 'acceptWithExecpolicyAmendment') || null;
    const menu = scoped || stop ? [allow, scoped, stop].filter(Boolean) : [];
    return { allow, deny, lead, scoped, stop, menu };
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
  /* The signal before a line of reconnects, as Codex's page draws it, which this page draws itself (no codicon is one):
     a dot under three arcs widening upwards, in lines, on a 16px grid. */
  const SIGNAL = 'cx-signal';
  const SIGNAL_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round">'
    + '<path d="M6.16 11.66A2.6 2.6 0 0 1 9.84 11.66M4.32 9.82A5.2 5.2 0 0 1 11.68 9.82M2.48 7.98A7.8 7.8 0 0 1 13.52 7.98"/>'
    + '<circle cx="8" cy="13.5" r="0.9" fill="currentColor" stroke="none"/></g></svg>';
  function requestIcon(req, prose) {
    const heading = String((req && req.heading) || '').trim();
    if (heading === 'Terminal') return prose ? HAND : 'terminal';
    if (heading === 'Edit files') return 'edit';
    /* An MCP tool's, by the server's name: the grid this page draws an MCP call with, where Codex's page has the
       connector's own icon, which it knows only from ChatGPT's list of connectors. */
    if (mcpApproval(req)) return ICONS.mcp;
    return '';
  }
  /* Whether a notice is the line Codex's page draws across the log when the account's usage limit stops a turn (the view
     model gives it errorKind usageLimit): centred words after an ⓘ, a rule on either side. */
  const usageLimitNotice = (item) => !!item && item.kind === 'notice' && item.errorKind === 'usageLimit';
  /* Whether a request is headed in Codex's words (its heading and its question), which then says all a summary would. */
  const headedRequest = (req) => !!(req && String(req.heading || '').trim() && String(req.title || '').trim() && !String(req.command || '').trim());
  /* Whether a request is Codex asking to approve an MCP tool's call (src/engines/codex/approvals.js names its tool as
     Codex's hooks do, mcp__<server>__<tool>). */
  const mcpApproval = (req) => !!req && /^mcp__/.test(String(req.tool || ''));
  /* Whether an MCP tool's approval is one Codex rates of elevated risk, which Codex's page heads Elevated Risk. */
  const highRisk = (req) => mcpApproval(req) && String((req && req.riskLevel) || '').toLowerCase() === 'high';
  /*
   * A request's question as Codex's page draws it, in parts: [{ text } | { link } | { path } | { bold }], in order. The
   * address an internet access connects to is a link when it is an http or https one (`destinationUrl`, else the first
   * such address in the question of a request headed Internet access); each path a permissions request names
   * (`paths`) is a small chip of its own; an MCP tool's name in its question (`toolName`) is in heavier type.
   */
  function titleParts(req) {
    const r = req && typeof req === 'object' ? req : {};
    const title = String(r.title || '');
    const marks = [];
    const given = typeof r.destinationUrl === 'string' && /^https?:\/\//i.test(r.destinationUrl) ? r.destinationUrl : '';
    const found = !given && String(r.heading || '').trim() === 'Internet access' ? (/\bhttps?:\/\/[^\s?"'<>]+/i.exec(title) || [''])[0].replace(/[.,;:)]+$/, '') : '';
    if (given || found) marks.push({ kind: 'link', text: given || found });
    for (const p of Array.isArray(r.paths) ? r.paths : []) if (typeof p === 'string' && p.trim()) marks.push({ kind: 'path', text: p });
    if (typeof r.toolName === 'string' && r.toolName.trim()) marks.push({ kind: 'bold', text: r.toolName });
    const out = [];
    let at = 0;
    while (at < title.length) {
      let best = null;
      for (const m of marks) {
        const i = title.indexOf(m.text, at);
        if (i >= 0 && (!best || i < best.i || (i === best.i && m.text.length > best.m.text.length))) best = { i, m };
      }
      if (!best) break;
      if (best.i > at) out.push({ text: title.slice(at, best.i) });
      out.push({ [best.m.kind]: best.m.text });
      at = best.i + best.m.text.length;
    }
    if (at < title.length) out.push({ text: title.slice(at) });
    return out;
  }
  /* Whether a path a permissions request names is a folder, as Codex's page picks its chip's icon: one whose last part
     has no dot. */
  const folderPath = (p) => { const name = baseName(p); return !name.includes('.'); };
  /*
   * An MCP tool's parameters as Codex's page lists them on its approval (`params`, [{ name, label, value }]): [{ label,
   * kind, text, more, items }]. `kind` is 'list' for a list of words, each a line of its own (`items`, four shown
   * folded); 'json' for an object or a list of anything else, written as JSON on one line, cut at 47 characters while
   * folded (`text`) and laid out in full once open (`more`); 'text' for any other value, four lines shown folded.
   * `long` says it folds: a list of more than four, JSON longer than 48 characters, words of more than four lines.
   */
  const TEXT_LINES = 4;
  function paramList(req) {
    const list = req && Array.isArray(req.params) ? req.params : [];
    return list.filter((p) => p && (p.name != null || p.label != null)).map((p) => {
      const label = String(p.label != null && String(p.label).trim() ? p.label : p.name);
      const v = p.value;
      if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string' && x.length && x.trim() === x && !/\p{Cc}/u.test(x))) {
        return { label, kind: 'list', items: v.slice(), long: v.length > 4 };
      }
      if (v != null && typeof v === 'object') {
        let one = '';
        let all = '';
        try { one = JSON.stringify(v); all = JSON.stringify(v, null, 2); } catch (_) { one = String(v); all = one; }
        const long = one.length > 48;
        return { label, kind: 'json', text: long ? `${one.slice(0, 47)}…` : one, more: long ? all : one, long };
      }
      const text = String(v == null ? '' : v);
      return { label, kind: 'text', text, long: text.split('\n').length > TEXT_LINES };
    });
  }
  /* The files a file change's request asks to change, as Codex's page lists them on it: [{ path, dir, name, added,
     removed, tooLarge }], from the request's own (`files`) or else from the change it asks for (diffFiles). */
  function requestFiles(req, change) {
    const own = req && Array.isArray(req.files) ? req.files.filter((f) => f && typeof f.path === 'string' && f.path) : null;
    const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
    const list = own && own.length ? own.map((f) => ({ path: f.path, added: n(f.added), removed: n(f.removed), tooLarge: f.tooLarge === true }))
      : diffFiles(change).filter((f) => f.path && f.path !== 'file').map((f) => ({ path: f.path, added: f.added, removed: f.removed, tooLarge: false }));
    return list.map((f) => {
      const parts = String(f.path).replace(/\\/g, '/').split('/');
      const name = parts.pop() || f.path;
      return { ...f, dir: parts.join('/'), name };
    });
  }
  /* How an MCP tool's approval was answered, as Codex's page says it under its Requested permission row: Accepted,
     Declined, Cancelled (the turn ended before an answer, or one that stops the turn), else Completed. */
  function permissionAnswer(item) {
    const d = item && item.decision;
    if (d === 'allowOnce' || d === 'allowSession') return 'Accepted';
    if (d === 'cancelled' || (item && item.choice === 'cancel')) return 'Cancelled';
    if (d === 'deny') return 'Declined';
    return 'Completed';
  }
  const REQUESTED_PERMISSION = 'Requested permission';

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
  /* The line of a question still waiting, as Codex's page writes it in the log: Asking question, Asking questions. */
  const askingWords = (n) => `Asking ${n === 1 ? 'question' : 'questions'}`;
  /* What a question's only box for an answer of one's own says while empty, as on Codex's page. */
  const TYPE_HERE = 'Type here';
  /* An option's words as Codex's page shows them: one that ends with " (Recommended)" without it, and a Recommended
     badge after it: { text, badge }. */
  const RECOMMENDED = ' (Recommended)';
  function recommendedOption(words) {
    const w = String(words == null ? '' : words);
    return w.endsWith(RECOMMENDED) && w.length > RECOMMENDED.length ? { text: w.slice(0, -RECOMMENDED.length), badge: true } : { text: w, badge: false };
  }
  /* The word on a question's one button, as Codex's page writes it: Skip while nothing is typed or picked among
     several (`answered`), then Next, or Submit on the last question (`last`). */
  const questionAction = ({ answered = false, last = true } = {}) => (!answered ? 'Skip' : last ? 'Submit' : 'Next');
  /* What a question's × says of the time before Codex answers it by itself (an input request that is not isBlocking:
     the view model's `blocking: false` and `autoResolveMs`, from the question's time): { shown, seconds, label }, the
     seconds left shown once a minute or less is left, as Codex's page shows them; its label Dismiss, or Dismiss, N
     seconds remaining. */
  const COUNTDOWN_SHOWN_MS = 60000;
  function countdownWords(item, now) {
    const it = item && typeof item === 'object' ? item : {};
    const ms = Number(it.autoResolveMs);
    const at = Number(it.at);
    if (it.blocking !== false || !(ms > 0) || !(at > 0)) return { shown: false, seconds: 0, label: 'Dismiss' };
    const left = at + ms - Number(now);
    if (!(left > 0)) return { shown: false, seconds: 0, label: 'Dismiss' };
    const seconds = Math.ceil(left / 1000);
    return { shown: left <= COUNTDOWN_SHOWN_MS, seconds, label: `Dismiss, ${seconds} second${seconds === 1 ? '' : 's'} remaining` };
  }
  /*
   * Codex's suggestion of settings for the task (its codex_settings server's form, as Codex's page knows it), or null:
   * the form's words "Update my settings?", then a blank line and a line for each setting it would change, "<setting> ·
   * <what it is now> → <what to change it to>"; its fields where to keep them (`scope`: now, or save as well, or no),
   * the reasoning effort and the number of sub-agents that may run at once, each a setting of those lines. { canSave,
   * effort: { previous, options } | null, limit: { previous, minimum, maximum } | null, legacySummary, values }, where
   * `legacySummary` stands for a suggestion of where to keep the settings alone (its second paragraph) and `values` are
   * the fields' answers to start from.
   */
  const SETTINGS_KEYS = ['scope', 'reasoning_effort', 'max_concurrent_subagents'];
  function settingsRequest(item) {
    if (!item || item.kind !== 'question' || item.server !== 'codex_settings') return null;
    /* Its words as Codex gives them, without the server's name the engine may put in front of a form's. */
    const said = String(item.message || '');
    const [head, summary, rest] = (said.startsWith('codex_settings: ') ? said.slice('codex_settings: '.length) : said).split('\n\n');
    const fields = Array.isArray(item.fields) ? item.fields : [];
    const by = new Map(fields.map((f) => [f.key, f]));
    if (head !== 'Update my settings?' || !summary || rest !== undefined || !fields.length || fields.some((f) => !SETTINGS_KEYS.includes(f.key) || !f.required)) return null;
    const scope = by.get('scope');
    const scopes = scope && scope.type === 'choice' ? scope.options.map((o) => o.value) : null;
    if (!scopes) return null;
    const canSave = scopes.includes('save');
    const want = canSave ? ['now', 'save', 'no'] : ['now', 'no'];
    if (scopes.length !== want.length || !want.every((v) => scopes.includes(v))) return null;
    const effort = by.get('reasoning_effort');
    const limit = by.get('max_concurrent_subagents');
    const values = { scope: canSave && scope.default === 'save' ? 'save' : 'now' };
    if (!effort && !limit) return { canSave, effort: null, limit: null, legacySummary: summary, values };
    const lines = summary.split('\n');
    const previous = (title, to) => {
      const line = lines.shift();
      const lead = `${title} · `;
      const tail = ` → ${to}`;
      return line && line.startsWith(lead) && line.endsWith(tail) ? line.slice(lead.length, -tail.length) : null;
    };
    const out = { canSave, effort: null, limit: null, legacySummary: null, values };
    if (effort) {
      if (effort.type !== 'choice' || effort.default == null || !effort.options.some((o) => o.value === String(effort.default))) return null;
      const was = previous(effort.title, effort.default);
      if (!was) return null;
      out.effort = { previous: was, options: effort.options.map((o) => ({ value: o.value, label: o.label })) };
      values.reasoning_effort = String(effort.default);
    }
    if (limit) {
      if (limit.type !== 'integer' || limit.default == null) return null;
      const was = previous(limit.title, limit.default);
      if (!was) return null;
      out.limit = { previous: was, minimum: typeof limit.minimum === 'number' ? limit.minimum : null, maximum: typeof limit.maximum === 'number' ? limit.maximum : null };
      values.max_concurrent_subagents = limit.default;
    }
    return lines.length === 0 ? out : null;
  }
  /* Whether the number of sub-agents asked for is below those already loaded or starting (the field's minimum, above
     one), which Codex's page says under its box and does not send. */
  function settingsTooLow(s, value) {
    const min = s && s.limit && typeof s.limit.minimum === 'number' ? s.limit.minimum : 1;
    const n = Number(value);
    return min > 1 && String(value == null ? '' : value) !== '' && Number.isInteger(n) && n < min;
  }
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
   * Codex's page draws a change: [{ path, name, kind, added, removed, rows: [{ k, t, n }] }], `kind` what the patch does
   * to the file ('add', 'update' or 'delete'), each row with the line number
   * it has, the new file's for an added or kept line and the old file's for a removed one, counted from each hunk's
   * start. A change that names no file is one file at `path`.
   */
  function diffFiles(change) {
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    const out = [];
    let cur = null;
    let o = 1;
    let n = 1;
    const start = (p, kind = 'update') => { cur = { path: p, name: String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p, kind, added: 0, removed: 0, rows: [] }; out.push(cur); o = 1; n = 1; };
    for (const r of rows) {
      if (!r) continue;
      if (r.k === 'f') {
        const m = /^(Add|Update|Delete) (.+)$/.exec(String(r.t || ''));
        if (/^Move to /.test(String(r.t || ''))) { if (cur) cur.movedTo = String(r.t).slice(8); continue; }
        start(m ? m[2] : String(r.t || ''), m ? m[1].toLowerCase() === 'add' ? 'add' : m[1].toLowerCase() === 'delete' ? 'delete' : 'update' : 'update');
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
   * change under its own row. The whole change when it names no file so; null for a file the change's rows were cut
   * before, which has none.
   */
  function fileChange(change, file, n) {
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    const heads = [];
    rows.forEach((r, i) => { if (r && r.k === 'f' && !/^Move to /.test(String(r.t || ''))) heads.push(i); });
    if (!heads.length) return change;
    /* A row names its file after what was done to it (a patch's, "Update a.txt"), or as its path alone (a turn's diff). */
    const named = heads.findIndex((i) => { const t = String(rows[i].t || ''); const m = /^(?:Add|Update|Delete) (.+)$/.exec(t); return !!file && (m ? m[1] : t).trim() === String(file.path).trim(); });
    const at = named >= 0 ? named : Number.isInteger(n) && n >= 0 && n < heads.length ? n : -1;
    /* A file the change's rows were cut before has no diff to show (its rows are past those kept). */
    if (at < 0) return file && change && change.more > 0 ? null : change;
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
  /* What a file change's card says in place of a diff, as Codex's page writes it: for a change with no diff to show,
     for a file it deleted with no lines, and for one with none otherwise. */
  const DIFF_EMPTY = Object.freeze({ tooLarge: 'Diff too large to preview', deleted: 'Contents deleted', none: 'No changes' });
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
  /* The word on the Implement card's button, as Codex's page writes it: Skip, Submit once the box has words. */
  const implementAction = (words) => (String(words == null ? '' : words).trim() ? 'Submit' : IMPLEMENT_WORDS.skip);

  /* ---------- the page part ---------- */

  /*
   * deps: { el(tag, cls, text), icon(name), entries() (the log's entries in order, each { item, el, ... }), head()
   * (the conversation's head, with `status` and `background`), now() (the host's time), clock() (the time animations go
   * by, the page's own when not given) }.
   */
  function create(deps) {
    const { el } = deps;
    /* A codicon by its name (deps.icon), and PHOTOS, HAND and SIGNAL as this page draws them. */
    const icon = (name) => {
      if (name !== PHOTOS && name !== HAND && name !== SIGNAL) return deps.icon(name);
      const s = el('span', name);
      s.setAttribute('aria-hidden', 'true');
      s.innerHTML = name === HAND ? HAND_SVG : name === SIGNAL ? SIGNAL_SVG : PHOTOS_SVG;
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
    /* The turns the user stopped, as the last drawing of the log found them (stoppedTurns); the turns that have ended;
       and those that ended in error. */
    let stoppedNow = new Set();
    let endedNow = new Set();
    let failedNow = new Set();
    /* What callWords is told of a row's turn: stopped, and over. */
    const turnOf = (it) => ({ stopped: stoppedNow.has(it.turn), turnOver: endedNow.has(it.turn) });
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
      /* An MCP call that ran out of time says so after its words, as Codex's page writes it (mcpTimedOut). */
      const after = mcp && mcpTimedOut(item) ? TIMED_OUT : '';
      put(entry.cxAfter, after);
      entry.cxAfter.hidden = !after;
      if (mcp) paintMcpResult(entry, item);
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
      /* A change that went through with no diff to show says so under its row (drawDiff). */
      if (item.name === 'apply_patch' && !item.change && item.state === 'done' && entry.diffBox && !prose()) {
        if (entry.cxDiffFor !== null) { entry.cxDiffFor = null; entry.cxDiffPart = ''; drawDiff(entry.diffBox, null); }
        entry.diffBox.hidden = false;
      }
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
       button, then its lines, numbered and highlighted, the added ones green and the removed ones red; for a file with
       no lines, Contents deleted for one deleted and No changes for any other; for a change with no diff to show (none,
       or one cut before its file), Diff too large to preview (DIFF_EMPTY). */
    function drawDiff(box, change) {
      const hl = typeof window !== 'undefined' && window.hljs && typeof window.hljs.highlight === 'function' ? window.hljs : null;
      box.classList.add('cx-diff');
      if (!change) { box.replaceChildren(el('div', 'cx-diff-empty', DIFF_EMPTY.tooLarge)); return; }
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
        if (!f.rows.some((r) => r.k !== '@')) list.append(el('div', 'cx-diff-empty', f.kind === 'delete' ? DIFF_EMPTY.deleted : DIFF_EMPTY.none));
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
    /*
     * A file's diff in a box over the page once the pointer has stayed on `node` PREVIEW_MS, as Codex's page previews a
     * file of a change from its row (and from a change card of one file, from the whole card): drawn as the change's
     * card is (drawDiff), above the row and 64px narrower than it, or under it where there is no room above; gone once
     * the pointer leaves the row without going into the box, or leaves the box. `changeOf()` gives the change to show,
     * null for none, when the box opens.
     */
    const PREVIEW_MS = 800;
    let previewBox = null;
    let previewTimer = null;
    function hidePreview() {
      clearTimeout(previewTimer);
      previewTimer = null;
      if (previewBox) previewBox.hidden = true;
    }
    function showPreview(node) {
      const change = typeof node.cxPreview === 'function' ? node.cxPreview() : null;
      const host = typeof document !== 'undefined' && document.body ? document.body : null;
      if (!change || !host || !node.isConnected) return;
      if (!previewBox) {
        previewBox = el('div', 'cx-diff-preview');
        previewBox.setAttribute('role', 'dialog');
        previewBox.addEventListener('mouseleave', hidePreview);
        host.append(previewBox);
      }
      drawDiff(previewBox, change);
      previewBox.setAttribute('aria-label', (diffFiles(change)[0] || {}).path || '');
      previewBox.hidden = false;
      previewBox.cxFor = node;
      if (typeof node.getBoundingClientRect !== 'function' || !previewBox.style) return;
      const at = node.getBoundingClientRect();
      const width = Math.max(200, at.width - 64);
      previewBox.style.width = `${width}px`;
      previewBox.style.left = `${Math.max(6, at.left + (at.width - width) / 2)}px`;
      const h = previewBox.offsetHeight || 0;
      previewBox.style.top = `${at.top - h >= 6 ? at.top - h : at.bottom}px`;
    }
    function previewOn(node, changeOf) {
      if (!node) return;
      node.cxPreview = changeOf;
      if (node.cxPreviewOn) return;
      node.cxPreviewOn = true;
      node.addEventListener('mouseenter', () => {
        clearTimeout(previewTimer);
        previewTimer = later(() => { previewTimer = null; showPreview(node); }, PREVIEW_MS);
      });
      node.addEventListener('mouseleave', (e) => {
        const to = e && e.relatedTarget;
        if (previewBox && to && typeof previewBox.contains === 'function' && previewBox.contains(to)) return;
        hidePreview();
      });
    }

    /*
     * An MCP call's result under its row, as Codex's page shows it (mcpResult): each content block of its own kind (the
     * words in a box headed plaintext, an image, Audio unavailable, Read <its name>, a resource's URI, MIME type and
     * content), the structured result as JSON, or Tool returned no content; for a call that failed, its error in a red
     * box; and at its foot a button that shows the call's raw output (rawOutput). It stands in the place of chat.js's
     * input and output, which Codex's page does not show; a call whose blocks the engine did not give keeps them.
     */
    function paintMcpResult(entry, item) {
      const view = mcpResult(item);
      if (!view) { if (entry.cxMcp) entry.cxMcp.hidden = true; if (entry.cxMcpHid) { entry.cxMcpHid = false; } return; }
      for (const box of [entry.inBox, entry.outBox]) if (box) box.hidden = true;
      entry.cxMcpHid = true;
      if (!entry.cxMcp) {
        entry.cxMcp = el('div', 'cx-mcp-out');
        (entry.bodyBox || entry.el).append(entry.cxMcp);
      }
      entry.cxMcp.hidden = false;
      const key = JSON.stringify([view, item.result]);
      if (entry.cxMcpKey === key) return;
      entry.cxMcpKey = key;
      const kids = [];
      const note = (words) => (words ? [el('p', 'cx-mcp-note', words)] : []);
      if (view.error != null) kids.push(el('div', 'cx-mcp-error', view.error));
      for (const b of view.blocks || []) {
        if (b.kind === 'text') {
          const box = el('div', 'cx-mcp-code');
          box.append(el('div', 'cx-mcp-code-head', 'plaintext'), el('pre', 'cx-mcp-pre', b.text));
          kids.push(box);
        } else if (b.kind === 'image') {
          if (b.src) { const img = el('img', 'cx-mcp-img'); img.setAttribute('alt', b.alt); img.setAttribute('src', b.src); kids.push(img); }
          kids.push(...note(b.note));
        } else if (b.kind === 'audio' || b.kind === 'link') {
          kids.push(el('div', `cx-mcp-${b.kind}`, b.text), ...note(b.note));
        } else if (b.kind === 'resource') {
          const dl = el('dl', 'cx-mcp-res');
          dl.append(el('dt', null, 'URI'), el('dd', null, b.uri));
          if (b.mimeType) dl.append(el('dt', null, 'MIME type'), el('dd', null, b.mimeType));
          kids.push(dl, ...note(b.note));
          if (b.content) { const box = el('div', 'cx-mcp-code'); box.append(el('div', 'cx-mcp-code-head', 'Content'), el('pre', 'cx-mcp-pre', b.content)); kids.push(box); }
        } else kids.push(el('pre', 'cx-mcp-pre cx-mcp-json', b.text));
      }
      if (view.json != null) kids.push(el('pre', 'cx-mcp-pre cx-mcp-json', view.json));
      if (view.empty) kids.push(el('p', 'cx-mcp-empty', NO_CONTENT));
      const raw = el('button', 'cx-mcp-raw');
      raw.type = 'button';
      raw.setAttribute('aria-label', 'Show raw tool call output');
      tip(raw, 'Show raw tool call output');
      raw.append(icon('json'));
      raw.addEventListener('click', (e) => { e.stopPropagation(); showRaw(entry.item || item); });
      kids.push(raw);
      entry.cxMcp.replaceChildren(...kids);
    }
    /* The raw output of an MCP call in a box over the page, as Codex's page opens it: its heading and the JSON, closed by
       its × , Esc or a click outside it. */
    let rawBox = null;
    function showRaw(item) {
      const host = typeof document !== 'undefined' && document.body ? document.body : null;
      if (!host) return;
      const r = rawOutput(item);
      if (!rawBox) {
        rawBox = el('div', 'cx-raw');
        rawBox.setAttribute('role', 'dialog');
        rawBox.setAttribute('aria-modal', 'true');
        rawBox.addEventListener('click', (e) => { if (e.target === rawBox) rawBox.hidden = true; });
        rawBox.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); rawBox.hidden = true; } });
        host.append(rawBox);
      }
      const panel = el('div', 'cx-raw-panel');
      const head = el('div', 'cx-raw-head');
      const close = el('button', 'cx-raw-close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close');
      close.append(icon('close'));
      close.addEventListener('click', () => { rawBox.hidden = true; });
      head.append(el('span', 'cx-raw-title', r.heading), close);
      panel.append(head, el('pre', 'cx-raw-json', r.json));
      rawBox.replaceChildren(panel);
      rawBox.setAttribute('aria-label', r.heading);
      rawBox.hidden = false;
      if (typeof close.focus === 'function') close.focus();
    }

    /* An automatic review's row, as Codex's page draws it (reviewView): the action reviewed in its words, and under it
       the verdict, or why it needs the user, a line that opens on what explains it; a command in its box. chat.js's own
       words of the review are put away under the row (codex-timeline.css). */
    function paintAutoReview(entry, item) {
      const v = reviewView(item);
      entry.el.classList.toggle('cx-review', !!v);
      if (!v) { if (entry.cxRev) entry.cxRev.hidden = true; return; }
      if (entry.name) put(entry.name, v.action);
      if (entry.summary) put(entry.summary, '');
      if (!entry.cxRev) {
        const r = { box: el('div', 'cx-review-box') };
        entry.cxRev = r.box;
        entry.cxRevParts = r;
        r.sub = el('div', 'cx-review-sub');
        r.sub.setAttribute('role', 'button');
        r.sub.tabIndex = 0;
        r.words = el('span', 'cx-review-words');
        r.sub.append(r.words, el('span', 'chev'));
        r.explain = el('p', 'cx-review-explain');
        r.cmd = el('div', 'cx-review-cmd');
        const toggle = () => { entry.cxRevOpen = !entry.cxRevOpen; paintAutoReview(entry, entry.item || item); };
        r.sub.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        r.sub.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
        r.box.append(r.sub, r.explain, r.cmd);
        (entry.head || entry.el).after(r.box);
      }
      const r = entry.cxRevParts;
      r.box.hidden = false;
      put(r.words, v.sub);
      r.words.classList.toggle('cx-review-warn', v.warn);
      shine(r.words, v.running);
      const canOpen = !!v.explain;
      r.sub.classList.toggle('cx-review-opens', canOpen);
      r.sub.classList.toggle('open', canOpen && !!entry.cxRevOpen);
      r.sub.setAttribute('aria-expanded', canOpen && entry.cxRevOpen ? 'true' : 'false');
      put(r.explain, v.explain);
      r.explain.hidden = !canOpen || !entry.cxRevOpen;
      put(r.cmd, v.command);
      r.cmd.hidden = !v.command;
    }
    /* An other row's detail, which chat.js shows as it is: none for automatic review. A model change or a rerouted
       request is a line across the log with an ⓘ. */
    function paintOther(entry, item) {
      if (!entry || !entry.el) return;
      if (entry.detailBox && !otherDetailShown(item)) entry.detailBox.hidden = true;
      paintAutoReview(entry, item);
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
    /* The first element under `node` whose classes hold `cls`. */
    function childOf(node, cls) {
      if (!node) return null;
      const q = typeof node.querySelector === 'function' ? node.querySelector(`.${cls}`) : null;
      if (q) return q;
      for (const c of node.children || []) {
        if (c && c.classList && c.classList.contains(cls)) return c;
        const f = childOf(c, cls);
        if (f) return f;
      }
      return null;
    }
    /* A request's question in the parts Codex's page draws it in (titleParts): an internet address as a link, which
       chat.js's click on the log opens; a path as a chip, its icon a folder's or a file's, its last part's name, the
       whole path in its tip; an MCP tool's name in heavier type. chat.js writes the question anew whenever it draws
       the request; a question of plain words stays as chat.js wrote it. */
    function paintTitle(entry, req) {
      const node = childOf(entry.heading, 'tool-name');
      if (!node) return;
      const parts = titleParts(req);
      if (!parts.some((p) => p.text === undefined)) return;
      node.textContent = '';
      for (const p of parts) {
        if (p.link) { const a = el('a', 'cx-req-link', p.link); a.setAttribute('href', p.link); node.append(a); continue; }
        if (p.path) {
          const chip = el('span', 'cx-path-chip');
          chip.append(icon(folderPath(p.path) ? 'folder' : 'file'), el('span', 'cx-path-name', baseName(p.path)));
          tip(chip, p.path);
          node.append(chip);
          continue;
        }
        node.append(p.bold ? el('span', 'cx-req-tool', p.bold) : el('span', null, p.text));
      }
    }
    /* A command's box on its request, as Codex's page draws it: three lines while folded, and at its foot Expand or
       Collapse for a command longer than that (more lines, or one that wraps past three, as the box measures it), at
       most 320px open with the rest scrolled. */
    const COMMAND_LINES = 3;
    function paintCommand(entry, open) {
      const what = entry.what;
      if (!what) return;
      const shown = open && !what.hidden && what.classList.contains('mono');
      if (!entry.cxCmd && !shown) return;
      if (!entry.cxCmd) {
        entry.cxCmd = el('div', 'cx-cmd');
        what.before(entry.cxCmd);
        entry.cxCmd.append(what);
        entry.cxCmdBar = el('div', 'cx-cmd-bar');
        entry.cxCmdBtn = el('button', 'cx-cmd-toggle');
        entry.cxCmdBtn.type = 'button';
        entry.cxCmdBtn.addEventListener('click', (e) => { e.stopPropagation(); entry.cxCmdOpen = !entry.cxCmdOpen; paintCommand(entry, true); });
        entry.cxCmdBar.append(entry.cxCmdBtn);
        entry.cxCmd.append(entry.cxCmdBar);
      }
      entry.cxCmd.hidden = !shown;
      if (!shown) return;
      const text = String(what.textContent || '');
      if (entry.cxCmdText !== text) { entry.cxCmdText = text; entry.cxCmdOpen = false; entry.cxCmdLong = text.split('\n').length > COMMAND_LINES; }
      entry.cxCmd.classList.toggle('cx-cmd-folded', !entry.cxCmdOpen);
      /* One line that wraps past three is long as well, as the box measures it while folded. */
      if (!entry.cxCmdOpen && !entry.cxCmdLong && what.isConnected && Number(what.clientHeight) > 0 && Number(what.scrollHeight) > Number(what.clientHeight) + 1) entry.cxCmdLong = true;
      entry.cxCmdBar.hidden = !entry.cxCmdLong;
      put(entry.cxCmdBtn, entry.cxCmdOpen ? 'Collapse' : 'Expand');
    }
    /* An MCP tool's parameters on its approval, as Codex's page lists them (paramList): each one's name over its value,
       the first four shown and Show N more items under them (Show fewer items once open), a long value folded with
       Expand under it (Collapse once open), a list of words a bulleted list. They stand in the place of the lines
       chat.js writes from the request's detail. */
    function paintParams(entry, req, open) {
      const list = open ? paramList(req) : [];
      if (entry.detail) {
        if (list.length) { if (!entry.detail.hidden) { entry.detail.hidden = true; entry.cxDetailHid = true; } }
        else if (entry.cxDetailHid) { entry.cxDetailHid = false; if (String(entry.detail.textContent || '').trim()) entry.detail.hidden = false; }
      }
      if (!list.length) { if (entry.cxParams) entry.cxParams.hidden = true; return; }
      if (!entry.cxParams) {
        entry.cxParams = el('div', 'cx-params');
        entry.cxParamOpen = new Set();
        (entry.detail || entry.heading).after(entry.cxParams);
      }
      entry.cxParams.hidden = false;
      const toggle = (words, on, fn) => {
        const t = el('button', `cx-param-toggle${on ? ' open' : ''}`);
        t.type = 'button';
        t.setAttribute('aria-expanded', on ? 'true' : 'false');
        t.append(el('span', null, words), icon('chevron-down'));
        t.addEventListener('click', (e) => { e.stopPropagation(); fn(); paintParams(entry, entry.item ? entry.item.request || req : req, true); });
        return t;
      };
      const all = !!entry.cxParamsAll;
      const rows = (all ? list : list.slice(0, 4)).map((p, n) => {
        const row = el('div', 'cx-param');
        row.append(el('div', 'cx-param-label', p.label));
        const on = entry.cxParamOpen.has(n);
        const value = el('div', `cx-param-value cx-param-${p.kind}${p.long && !on ? ' cx-param-folded' : ''}`);
        if (p.kind === 'list') {
          const ul = el('ul', p.items.length > 1 ? 'cx-param-bullets' : '');
          for (const x of (on ? p.items : p.items.slice(0, 4))) ul.append(el('li', null, x));
          value.append(ul);
        } else value.textContent = p.kind === 'json' && on ? p.more : p.text;
        row.append(value);
        if (p.long) {
          const t = toggle(on ? 'Collapse' : 'Expand', on, () => { if (entry.cxParamOpen.has(n)) entry.cxParamOpen.delete(n); else entry.cxParamOpen.add(n); });
          t.setAttribute('aria-label', `${on ? 'Collapse' : 'Expand'} ${p.label}`);
          t.classList.add('cx-param-more');
          row.append(t);
        }
        return row;
      });
      if (list.length > 4) rows.push(toggle(all ? 'Show fewer items' : `Show ${list.length - 4} more items`, all, () => { entry.cxParamsAll = !entry.cxParamsAll; }));
      entry.cxParams.replaceChildren(...rows);
    }
    /* A file change's request, as Codex's page lists its files: each a row of its own, its folder grey and then its
       name, the path in its tip, the lines added and removed at its end, and its diff in a box over the row once the
       pointer has stayed on it (previewOn); Diff too large to preview under a file too large to show. In the everyday
       detail mode neither the counts nor the diff. The list stands in the place of the change chat.js draws whole. */
    function paintFiles(entry, item, req, open) {
      const files = open && String(req.heading || '').trim() === 'Edit files' ? requestFiles(req, item.change) : [];
      if (!files.length) { if (entry.cxFiles) entry.cxFiles.hidden = true; return false; }
      if (!entry.cxFiles) {
        entry.cxFiles = el('div', 'cx-req-files');
        (entry.cardDiff || entry.what || entry.heading).before(entry.cxFiles);
      }
      entry.cxFiles.hidden = false;
      const details = !prose();
      const key = JSON.stringify([files, details]);
      if (entry.cxFilesKey === key) return true;
      entry.cxFilesKey = key;
      entry.cxFiles.replaceChildren(...files.map((f) => {
        const row = el('div', 'cx-req-file');
        const name = el('span', 'cx-req-fname');
        if (f.dir) name.append(el('span', 'cx-req-dir', `${f.dir}/`));
        name.append(el('span', 'cx-req-base', f.name));
        row.append(name);
        if (details && f.tooLarge) row.append(el('span', 'cx-req-big', 'Diff too large to preview'));
        if (details) {
          const counts = el('span', 'cx-req-stats');
          counts.append(el('span', 'n-add', `+${f.added}`), el('span', 'n-del', `-${f.removed}`));
          row.append(counts);
        }
        tip(row, f.path);
        if (details && !f.tooLarge) previewOn(row, () => { const c = entry.item && entry.item.change; const part = c ? fileChange(c, { path: f.path }, -1) : null; return part && part !== c ? part : diffFiles(c).length === 1 ? c : null; });
        return row;
      }));
      return true;
    }
    /* An MCP tool's approval once answered, as Codex's page leaves it in the log: one folded row, Requested permission;
       opened, its question in grey and how it was answered (permissionAnswer). chat.js's card is put away under it, and
       the row stays whether the call was allowed or not. */
    function paintAnswered(entry, item, req) {
      const done = !!item.decision && mcpApproval(req);
      entry.el.classList.toggle('cx-perm-done', done);
      if (!done) { if (entry.cxPermRow) { entry.cxPermRow.hidden = true; entry.cxPermQa.hidden = true; } return; }
      entry.el.hidden = false;
      if (!entry.cxPermRow) {
        entry.cxPermRow = el('div', 'cx-form-row cx-perm-row');
        entry.cxPermRow.setAttribute('role', 'button');
        entry.cxPermRow.tabIndex = 0;
        const mark = el('span', 'cx-row-icon');
        mark.append(icon('extensions'));
        entry.cxPermLabel = el('span', 'cx-line-label', REQUESTED_PERMISSION);
        entry.cxPermRow.append(mark, entry.cxPermLabel, el('span', 'chev'));
        entry.cxPermQa = el('div', 'cx-form-qa cx-perm-qa');
        entry.cxPermAsked = el('span', 'cx-form-asked');
        entry.cxPermAnswer = el('span', 'cx-form-answer');
        entry.cxPermQa.append(entry.cxPermAsked, entry.cxPermAnswer);
        const toggle = () => { entry.cxPermOpen = !entry.cxPermOpen; paintAnswered(entry, entry.item || item, (entry.item || item).request || req); };
        entry.cxPermRow.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        entry.cxPermRow.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
        entry.el.prepend(entry.cxPermRow, entry.cxPermQa);
      }
      entry.cxPermRow.hidden = false;
      entry.cxPermRow.classList.toggle('open', !!entry.cxPermOpen);
      entry.cxPermRow.setAttribute('aria-expanded', entry.cxPermOpen ? 'true' : 'false');
      entry.cxPermQa.hidden = !entry.cxPermOpen;
      put(entry.cxPermAsked, String(req.title || ''));
      entry.cxPermAsked.hidden = !String(req.title || '').trim();
      put(entry.cxPermAnswer, permissionAnswer(item));
    }
    /* Draws an open permission request as Codex's page draws it in the message box's place: what it asks, then at the
       right Deny (Esc) and Allow once (Enter), whose ⌄ lists Allow once and the one answer of the request's own kind
       (and Deny and stop the turn), and at the left Always allow where the request offers it (requestButtons). The
       answers' buttons carry the same decisions as chat.js's own, so its click on the log answers them. */
    function paintPermission(entry, item) {
      const open = !item.decision && !entry.sent;
      const req = item.request || {};
      /* In the everyday detail mode a command's request is headed Ask permission, as Codex's page heads it there; when
         Codex gave a reason of its own, the reason says what it asks, without the command under it; it offers no rule
         for similar commands; and a file change's request shows no diff (everydayRequest). */
      const asks = everydayRequest(req, prose());
      const choices = (entry.decide || []).filter((b) => b && b.dataset && b.dataset.decision).map((b) => ({ id: b.dataset.decision, label: b.textContent.trim(), title: b.title || '' }))
        .filter((c) => !(asks.command && c.id === 'acceptWithExecpolicyAmendment'));
      const kind = childOf(entry.heading, 'perm-label');
      /* An MCP tool's call Codex rates of elevated risk is headed Elevated Risk after a warning, in the warning's
         colour, as Codex's page heads it. */
      const risk = open && highRisk(req);
      if (kind) {
        if (kind.cxWord === undefined) kind.cxWord = kind.textContent;
        /* Its words after the icon Codex's page heads it with while it waits (requestIcon). */
        const word = risk ? 'Elevated Risk' : asks.command ? ASK_PERMISSION : kind.cxWord;
        const mark = risk ? 'warning' : open ? requestIcon(req, prose()) : '';
        kind.classList.toggle('cx-risk', risk);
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
      if (open) paintTitle(entry, req);
      /* An MCP tool's approval's own words under its question (its _meta subtitle), as Codex's page writes them. */
      const sub = open ? String(req.subtitle || '').trim() : '';
      if (sub && !entry.cxSub && entry.heading) { entry.cxSub = el('div', 'cx-req-sub'); entry.heading.after(entry.cxSub); }
      if (entry.cxSub) { entry.cxSub.hidden = !sub; put(entry.cxSub, sub); }
      /* Shows again only what this put away and still has something to show: chat.js hides what it has nothing for. */
      const hide = (node, on, flag) => {
        if (!node) return;
        if (on) { if (!node.hidden) { node.hidden = true; entry[flag] = true; } return; }
        if (entry[flag]) { if (String(node.textContent || '').trim() || (node.children && node.children.length)) node.hidden = false; entry[flag] = false; }
      };
      hide(entry.what, asks.command && asks.reason, 'cxWhatHid');
      const listed = paintFiles(entry, item, req, open);
      hide(entry.cardDiff, asks.edit || listed, 'cxDiffHid');
      paintParams(entry, req, open);
      const b = requestButtons(choices, { heading: req.heading, prose: prose() });
      if (!entry.cxActs) {
        entry.cxActs = el('div', 'cx-req-acts');
        entry.cxLead = el('button', 'cx-req-lead secondary');
        entry.cxLead.type = 'button';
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
        entry.cxActs.append(entry.cxLead, entry.cxDeny, split, entry.cxMenu);
        entry.cxMore.addEventListener('click', (e) => {
          e.stopPropagation();
          entry.cxMenu.hidden = !entry.cxMenu.hidden;
          entry.cxMore.setAttribute('aria-expanded', entry.cxMenu.hidden ? 'false' : 'true');
        });
        (entry.actions || entry.el).after(entry.cxActs);
      }
      const label = (node, words, k) => { node.replaceChildren(el('span', 'cx-req-label', words), key(k)); };
      /* Always allow, an outline button of its own at the card's left, in Codex's page's words whatever the answer's. */
      entry.cxLead.hidden = !b.lead;
      if (b.lead) { entry.cxLead.dataset.decision = b.lead.id; entry.cxLead.dataset.request = item.requestId || ''; put(entry.cxLead, 'Always allow'); }
      entry.cxDeny.hidden = !b.deny;
      if (b.deny) { entry.cxDeny.dataset.decision = b.deny.id; entry.cxDeny.dataset.request = item.requestId || ''; label(entry.cxDeny, 'Deny', 'Esc'); }
      entry.cxAllow.hidden = !b.allow;
      if (b.allow) { entry.cxAllow.dataset.decision = b.allow.id; entry.cxAllow.dataset.request = item.requestId || ''; label(entry.cxAllow, b.allow.label, '⏎'); }
      const menuKey = JSON.stringify(b.menu.map((c) => [c.id, c.label, c.title]));
      if (entry.cxMenuKey !== menuKey) {
        entry.cxMenuKey = menuKey;
        entry.cxMenu.replaceChildren(...b.menu.map((c) => {
          const row = el('button', 'cx-req-item');
          row.type = 'button';
          row.setAttribute('role', 'menuitem');
          row.dataset.decision = c.id;
          row.dataset.request = item.requestId || '';
          row.append(el('span', 'cx-req-label', c.label));
          if (c.title) { const i = el('span', 'cx-req-info'); i.append(icon('info')); tip(i, c.title); row.append(i); }
          return row;
        }));
      }
      entry.cxMore.hidden = b.menu.length < 2;
      entry.cxActs.hidden = !open;
      if (!open) entry.cxMenu.hidden = true;
      entry.el.classList.toggle('cx-asking', open);
      if (entry.path && (!req.path || listed)) entry.path.hidden = true;
      if (entry.what && headedRequest(req)) entry.what.hidden = true;
      paintCommand(entry, open);
      if (entry.fold) entry.fold.removeAttribute('title');
      paintAnswered(entry, item, req);
    }
    /* Draws an open question as Codex's page draws it in the message box's place (an MCP server's form apart,
       paintForm): one question at a time under its own words, with "1 of 2" and its arrows at the top right when there
       are more, the seconds left before Codex answers it by itself (countdownWords), and a × that dismisses it, as Esc
       does; its options numbered, Recommended on the one whose words say so, and one button at the bottom right, Skip
       until something is typed or picked among several, then Next, or Submit on the last (questionAction). An option
       picked answers its question 180 ms later: the next comes, or the answers go on the last. In the log, while it
       waits, a line Asking question(s) (paintAsking); once answered, Asked N questions (paintAsked). */
    function paintQuestion(entry, item) {
      const open = !item.decision && !entry.sent;
      entry.el.classList.toggle('cx-asking', open);
      if (!entry.cancel || !entry.actions) return;
      /* Codex's suggestion of settings is a card of its own while it waits (settingsRequest), and once answered the
         form's row, as an MCP server's form is. */
      const settings = open ? settingsRequest(item) : null;
      if (settings) { paintSettings(entry, item, settings); return; }
      if (entry.cxSettings) { entry.cxSettings.hidden = true; entry.el.classList.remove('cx-settings'); }
      const form = mcpForm(item);
      if (form) { paintForm(entry, item, form, open); return; }
      entry.cxAsk = true;
      entry.el.classList.add('cx-ask');
      const fields = Array.isArray(item.fields) ? item.fields : [];
      const boxes = (entry.form && entry.form.children ? [...entry.form.children] : []).filter((c) => c && c.classList && c.classList.contains('q-field'));
      const count = Math.max(1, fields.length);
      const page = Math.min(Math.max(0, entry.cxPage || 0), count - 1);
      entry.cxPage = page;
      if (!entry.cxQHead) {
        entry.cxQHead = el('div', 'cx-q-head');
        entry.cxQTitle = el('span', 'cx-q-title');
        const side = el('span', 'cx-q-side');
        entry.cxQCount = el('span', 'cx-q-count');
        entry.cxQPages = el('span', 'cx-q-pages');
        const arrow = (words, name, step) => {
          const b = el('button', 'cx-q-page');
          b.type = 'button';
          b.setAttribute('aria-label', words);
          tip(b, words);
          b.append(icon(name));
          b.addEventListener('click', (e) => { e.stopPropagation(); turnPage(entry, step); });
          return b;
        };
        entry.cxQPrev = arrow('Previous question', 'arrow-left', -1);
        entry.cxQOf = el('span', 'cx-q-of');
        entry.cxQNext = arrow('Next question', 'arrow-right', 1);
        entry.cxQPages.append(entry.cxQPrev, entry.cxQOf, entry.cxQNext);
        entry.cxQClose = el('button', 'cx-q-close');
        entry.cxQClose.type = 'button';
        entry.cxQClose.append(icon('close'));
        entry.cxQClose.addEventListener('click', (e) => { e.stopPropagation(); dismissQuestion(entry); });
        side.append(entry.cxQCount, entry.cxQPages, entry.cxQClose);
        entry.cxQHead.append(entry.cxQTitle, side);
        (entry.form || entry.actions).before(entry.cxQHead);
        entry.cxAct = el('button', 'cx-q-act');
        entry.cxAct.type = 'button';
        entry.cxAct.addEventListener('click', (e) => { e.stopPropagation(); actQuestion(entry); });
        entry.actions.prepend(entry.cxAct);
        if (entry.form && typeof entry.form.addEventListener === 'function') {
          entry.form.addEventListener('input', () => paintQuestion(entry, entry.item || item));
          entry.form.addEventListener('change', (e) => pickedOption(entry, e && e.target));
        }
      }
      const f = fields[page] || {};
      put(entry.cxQTitle, String(f.description || f.title || item.message || ''));
      entry.cxQPages.hidden = count < 2;
      put(entry.cxQOf, `${page + 1} of ${count}`);
      entry.cxQPrev.disabled = page === 0;
      entry.cxQNext.disabled = page >= count - 1;
      const left = countdownWords(item, now());
      entry.cxQCount.hidden = !left.shown;
      put(entry.cxQCount, left.shown ? `${left.seconds}s` : '');
      entry.cxQClose.setAttribute('aria-label', left.label);
      tip(entry.cxQClose, left.label);
      boxes.forEach((b, n) => b.classList.toggle('cx-q-off', n !== page));
      /* The words of each option, Recommended taken off its end and shown as a badge (recommendedOption); a question
         with only a box for an answer of one's own says Type here in it. */
      for (const b of boxes) {
        for (const opt of (b.children || [])) {
          if (!opt.classList || !opt.classList.contains('q-option')) continue;
          const words = (opt.children || []).find((c) => c.tagName === 'SPAN' && !c.className);
          if (!words || words.cxRec) continue;
          const r = recommendedOption(words.textContent);
          if (!r.badge) continue;
          words.cxRec = true;
          words.textContent = r.text;
          words.after(el('span', 'cx-q-rec', 'Recommended'));
        }
      }
      for (const i of entry.inputs || []) if (i && i.classList && i.classList.contains('q-text') && !i.placeholder) i.placeholder = TYPE_HERE;
      highlightOption(entry);
      const act = questionAction({ answered: fieldAnswered(entry, item, page), last: page >= count - 1 });
      put(entry.cxAct, act);
      entry.cxAct.className = `cx-q-act ${act === 'Skip' ? 'secondary' : 'primary'}`;
      entry.cxAct.disabled = !open;
      entry.cancel.hidden = true;
      if (entry.submit) entry.submit.hidden = true;
      paintAsking(entry, item, open);
      paintAsked(entry, item);
    }
    /* The inputs of the question's `n`-th field as chat.js named them (`<request>:<key>`, its own-answer box by its key). */
    function fieldInputs(entry, item, n) {
      const f = (Array.isArray(item.fields) ? item.fields : [])[n];
      if (!f) return { own: [], other: null };
      const at = `${item.requestId}:`;
      const all = (entry.inputs || []).filter(Boolean);
      return { field: f, own: all.filter((i) => i.name === `${at}${f.key}`), other: f.otherKey ? all.find((i) => i.name === `${at}${f.otherKey}`) || null : null };
    }
    /* Whether the question's `n`-th field holds what its button sends on, as Codex's page has it: words typed (in its
       own-answer box, or as its answer), or options picked among several. An option picked of one takes the question on
       by itself. */
    function fieldAnswered(entry, item, n) {
      const { field, own, other } = fieldInputs(entry, item, n);
      if (!field) return false;
      if (other && String(other.value || '').trim()) return true;
      if (field.type === 'multi') return own.some((i) => i.checked && i.value);
      if (field.type === 'choice' || field.type === 'boolean') return false;
      return own.some((i) => String(i.value || '').trim());
    }
    /* Whether any of the question's fields has an answer, to send. */
    function anyAnswered(entry, item) {
      return (Array.isArray(item.fields) ? item.fields : []).some((f, n) => {
        const { own, other } = fieldInputs(entry, item, n);
        return (other && String(other.value || '').trim()) || own.some((i) => (i.type === 'radio' || i.type === 'checkbox' ? i.checked && i.value : String(i.value || '').trim()));
      });
    }
    /* The option marked in the question's field shown (cx-q-hi): the one picked, else the first, which Enter picks. */
    function highlightOption(entry) {
      const item = entry.item || {};
      const { own } = fieldInputs(entry, item, entry.cxPage || 0);
      const radios = own.filter((i) => i.type === 'radio');
      const at = radios.findIndex((i) => i.checked);
      if (entry.cxHi == null || entry.cxHiPage !== entry.cxPage) { entry.cxHi = at >= 0 ? at : 0; entry.cxHiPage = entry.cxPage; }
      if (at >= 0) entry.cxHi = at;
      radios.forEach((i, n) => { const row = i.parentNode; if (row && row.classList) row.classList.toggle('cx-q-hi', n === entry.cxHi); });
      return radios;
    }
    function turnPage(entry, step) {
      const item = entry.item;
      if (!item || item.decision || entry.sent) return;
      const count = Math.max(1, (item.fields || []).length);
      const next = Math.min(Math.max(0, (entry.cxPage || 0) + step), count - 1);
      if (next === entry.cxPage) return;
      clearTimeout(entry.cxPickTimer);
      entry.cxPickTimer = null;
      entry.cxPage = next;
      paintQuestion(entry, item);
    }
    /* The question's button: on with what it holds, the next question or the answers on the last; Skip empties the
       question shown first. Answers with none at all go as a decline, as nothing to send. */
    function actQuestion(entry) {
      const item = entry.item;
      if (!item || item.decision || entry.sent) return;
      clearTimeout(entry.cxPickTimer);
      entry.cxPickTimer = null;
      const page = entry.cxPage || 0;
      if (!fieldAnswered(entry, item, page)) {
        const { own, other } = fieldInputs(entry, item, page);
        for (const i of own) { if (i.type === 'radio' || i.type === 'checkbox') i.checked = false; else i.value = ''; }
        if (other) other.value = '';
      }
      if (page < (item.fields || []).length - 1) { turnPage(entry, 1); return; }
      sendQuestion(entry);
    }
    function sendQuestion(entry) {
      const item = entry.item;
      if (!item || item.decision || entry.sent || !deps.api) return;
      if (!anyAnswered(entry, item)) { skip(entry); return; }
      if (entry.submit && typeof entry.submit.click === 'function' && entry.submit.isConnected) { entry.submit.hidden = false; entry.submit.click(); entry.submit.hidden = true; if (entry.sent) return; }
      entry.sent = true;
      const values = typeof entry.values === 'function' ? entry.values() : {};
      entry.answerText = entry.answerText || 'answered';
      if (entry.cxAct) entry.cxAct.disabled = true;
      deps.api.postMessage({ type: 'question', requestId: item.requestId, action: 'accept', values });
    }
    /* An option picked of a question of one answer: 180 ms later the question goes on, as on Codex's page. */
    const PICK_MS = 180;
    function pickedOption(entry, input) {
      const item = entry.item;
      if (!item || item.decision || entry.sent || !input || input.type !== 'radio' || !input.checked || entry.cxPickTimer) { if (item) paintQuestion(entry, item); return; }
      const { own } = fieldInputs(entry, item, entry.cxPage || 0);
      if (!own.includes(input)) return;
      paintQuestion(entry, item);
      entry.cxPickTimer = later(() => { entry.cxPickTimer = null; if (entry.item && !entry.item.decision && !entry.sent) advanceFrom(entry); }, PICK_MS);
    }
    function advanceFrom(entry) {
      const item = entry.item;
      if ((entry.cxPage || 0) < (item.fields || []).length - 1) turnPage(entry, 1);
      else sendQuestion(entry);
    }
    /* Picks the question's `n`-th option, as a click on it does. */
    function pickOption(entry, n) {
      const radios = highlightOption(entry);
      const { own } = fieldInputs(entry, entry.item, entry.cxPage || 0);
      const list = radios.length ? radios : own.filter((i) => i.type === 'checkbox');
      const i = list[n];
      if (!i) return false;
      if (i.type === 'checkbox') { i.checked = !i.checked; paintQuestion(entry, entry.item); return true; }
      for (const r of radios) r.checked = r === i;
      pickedOption(entry, i);
      return true;
    }
    /* The × and Esc: Codex's page interrupts the turn for a question that waits for the user, and answers with nothing
       one it answers by itself (the engine tells them apart: a cancel, src/engines/codex/native.js). */
    function dismissQuestion(entry) {
      if (!entry || !entry.item || entry.item.decision || entry.sent || !deps.api) return;
      clearTimeout(entry.cxPickTimer);
      entry.sent = true;
      if (entry.cxAct) entry.cxAct.disabled = true;
      deps.api.postMessage({ type: 'question', requestId: entry.item.requestId, action: 'cancel', values: {} });
    }
    /* While a question waits, the log says so where its row will be, as Codex's page does: its icon and Asking question
       (Asking questions for several), shimmering; once answered the line goes and the row is Asked N questions. */
    function paintAsking(entry, item, open) {
      if (!open) { if (entry.cxFormWait) placeFormWait(entry); return; }
      if (!entry.cxFormWait) {
        entry.cxFormWait = el('div', 'cx-form-wait cx-asking-line');
        const mark = el('span', 'cx-row-icon');
        mark.append(icon('question'));
        entry.cxAskingLabel = el('span', 'cx-line-label');
        entry.cxFormWait.append(mark, entry.cxAskingLabel);
      }
      put(entry.cxAskingLabel, askingWords((item.fields || []).length));
      shine(entry.cxAskingLabel, true);
      formWaits.add(entry);
      placeFormWait(entry);
    }
    /* Codex's suggestion of settings for the task (settingsRequest), as Codex's page draws it in the message box's
       place: Update settings for better results?, Codex suggested these changes based on your request., a × that
       cancels it; each setting's name, what it is now, an arrow and what to change it to (a menu of the reasoning
       efforts, a box for the number of sub-agents, which says so when it is below those already loaded or starting);
       Make this my default where the settings can be kept; Cancel, and Update for this session, Update my defaults
       once that is ticked. */
    const SETTINGS_WORDS = Object.freeze({ title: 'Update settings for better results?', subtitle: 'Codex suggested these changes based on your request.',
      effort: 'Reasoning effort', limit: 'Subagent limit', save: 'Make this my default', cancel: 'Cancel', session: 'Update for this session', defaults: 'Update my defaults' });
    function paintSettings(entry, item, s) {
      entry.el.classList.add('cx-settings');
      if (!entry.cxSettings) {
        const c = { box: el('div', 'cx-settings-card') };
        entry.cxSettings = c.box;
        entry.cxSet = c;
        c.values = { ...s.values };
        const head = el('div', 'cx-settings-head');
        const words = el('div', 'cx-settings-words');
        words.append(el('div', 'cx-settings-title', SETTINGS_WORDS.title), el('div', 'cx-settings-sub', SETTINGS_WORDS.subtitle));
        c.close = el('button', 'cx-q-close');
        c.close.type = 'button';
        c.close.setAttribute('aria-label', 'Dismiss');
        c.close.append(icon('close'));
        c.close.addEventListener('click', (e) => { e.stopPropagation(); answerSettings(entry, false); });
        head.append(words, c.close);
        c.body = el('div', 'cx-settings-body');
        if (s.legacySummary) c.body.append(el('div', 'cx-settings-summary', s.legacySummary));
        const row = (label, previous, control) => {
          const r = el('div', 'cx-settings-row');
          r.append(el('span', 'cx-settings-name', label), el('span', 'cx-settings-was', previous), icon('arrow-right'), control);
          return r;
        };
        if (s.effort) {
          c.effort = el('select', 'cx-settings-effort');
          c.effort.setAttribute('aria-label', SETTINGS_WORDS.effort);
          for (const o of s.effort.options) { const opt = el('option', null, o.label); opt.value = o.value; c.effort.append(opt); }
          c.effort.value = c.values.reasoning_effort;
          c.effort.addEventListener('change', () => { c.values.reasoning_effort = c.effort.value; });
          c.body.append(row(SETTINGS_WORDS.effort, s.effort.previous, c.effort));
        }
        if (s.limit) {
          c.limit = el('input', 'cx-settings-limit');
          c.limit.type = 'number';
          c.limit.setAttribute('aria-label', SETTINGS_WORDS.limit);
          if (s.limit.minimum != null) c.limit.min = String(s.limit.minimum);
          if (s.limit.maximum != null) c.limit.max = String(s.limit.maximum);
          c.limit.step = '1';
          c.limit.value = String(c.values.max_concurrent_subagents == null ? '' : c.values.max_concurrent_subagents);
          c.limitError = el('div', 'cx-settings-error');
          c.limitError.setAttribute('role', 'alert');
          c.limit.addEventListener('input', () => { c.values.max_concurrent_subagents = c.limit.value; paintSettings(entry, entry.item || item, s); });
          c.body.append(row(SETTINGS_WORDS.limit, s.limit.previous, c.limit), c.limitError);
        }
        const foot = el('div', 'cx-settings-foot');
        if (s.canSave) {
          c.saveBox = el('input', 'cx-settings-save');
          c.saveBox.type = 'checkbox';
          c.saveBox.addEventListener('change', () => { c.values.scope = c.saveBox.checked ? 'save' : 'now'; paintSettings(entry, entry.item || item, s); });
          const label = el('label', 'cx-settings-default');
          label.append(c.saveBox, el('span', null, SETTINGS_WORDS.save));
          foot.append(label);
        }
        const buttons = el('span', 'cx-settings-buttons');
        c.cancel = el('button', 'cx-settings-cancel secondary', SETTINGS_WORDS.cancel);
        c.cancel.type = 'button';
        c.cancel.addEventListener('click', (e) => { e.stopPropagation(); answerSettings(entry, false); });
        c.update = el('button', 'cx-settings-update primary');
        c.update.type = 'button';
        c.update.addEventListener('click', (e) => { e.stopPropagation(); answerSettings(entry, true); });
        buttons.append(c.cancel, c.update);
        foot.append(buttons);
        c.box.append(head, c.body, foot);
        entry.el.append(c.box);
      }
      const c = entry.cxSet;
      c.spec = s;
      c.box.hidden = false;
      put(c.update, c.values.scope === 'save' ? SETTINGS_WORDS.defaults : SETTINGS_WORDS.session);
      if (c.saveBox) c.saveBox.checked = c.values.scope === 'save';
      const low = settingsTooLow(s, c.values.max_concurrent_subagents);
      if (c.limitError) { c.limitError.hidden = !low; put(c.limitError, low ? `Enter ${s.limit.minimum} or more to cover the subagents already loaded or starting.` : ''); }
      for (const b of [c.cancel, c.update, c.close]) b.disabled = !!entry.sent;
      if (c.update) c.update.disabled = !!entry.sent || low;
    }
    /* Answers the suggestion: Update with the settings chosen; Cancel, and the ×, with no change: a decline, or for
       the suggestion of where to keep them alone, its own answer "no", as Codex's page answers. */
    function answerSettings(entry, update) {
      const item = entry.item;
      const c = entry.cxSet;
      if (!item || item.decision || entry.sent || !deps.api || !c) return;
      if (update && settingsTooLow(c.spec, c.values.max_concurrent_subagents)) return;
      entry.sent = true;
      const values = {};
      if (update) {
        values.scope = c.values.scope === 'save' && c.spec.canSave ? 'save' : 'now';
        if (c.spec.effort) values.reasoning_effort = c.values.reasoning_effort;
        if (c.spec.limit) values.max_concurrent_subagents = String(c.values.max_concurrent_subagents);
      } else if (c.spec.legacySummary != null) values.scope = 'no';
      const action = update || c.spec.legacySummary != null ? 'accept' : 'decline';
      entry.cxAction = action;
      paintSettings(entry, item, c.spec);
      deps.api.postMessage({ type: 'question', requestId: item.requestId, action, values });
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
      if (entry.cxAct) entry.cxAct.disabled = true;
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
      /* The error a turn failed with is a card across the log with an ⓘ before its words, as Codex's page draws it
         (codex-timeline.css), not a red line. chat.js keeps its words as they are while they do not change. */
      const card = !limit && item.turnError === true;
      entry.el.classList.toggle('cx-error-card', card);
      if (card) {
        if (!entry.cxErrorIcon) { entry.cxErrorIcon = el('span', 'cx-error-icon'); entry.cxErrorIcon.setAttribute('aria-hidden', 'true'); entry.cxErrorIcon.append(icon('info')); }
        if (entry.cxErrorIcon.parentNode !== entry.el || (entry.el.firstChild && entry.el.firstChild !== entry.cxErrorIcon)) entry.el.prepend(entry.cxErrorIcon);
      } else if (entry.cxErrorIcon) entry.cxErrorIcon.remove();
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
     * The lines a turn draws while Codex reconnects to the model (reconnectWords), from the head's retry, after the
     * signal Codex's page puts before them: one for each run of reconnects, which the next reconnect takes over while
     * nothing came after it; it stays once the turn goes on, after the row that was last when it came, as part of the
     * turn's work (under its Worked for line, hidden while that is closed). The error a turn then failed with takes the
     * place of its last line when nothing of the turn came between them, as Codex's page puts the error where the line
     * was. One with details opens on them, as Codex's page has it.
     */
    let reconnects = [];
    let lastRetryAt = null;
    /* The head's retry the log was last drawn for (paintTimeline), which tick compares with the head's. */
    let paintedRetryAt = null;
    function reconnectRow() {
      const r = { el: el('div', 'cx-reconnect') };
      r.head = el('div', 'cx-reconnect-head');
      r.mark = el('span', 'cx-row-icon');
      r.mark.append(icon(SIGNAL));
      r.words = el('span', 'cx-reconnect-words');
      r.chev = el('span', 'chev');
      r.head.append(r.mark, r.words, r.chev);
      r.details = el('div', 'cx-reconnect-details');
      r.el.append(r.head, r.details);
      const toggle = () => { if (!r.details.textContent) return; r.open = !r.open; r.el.classList.toggle('open', r.open); r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false'); };
      r.head.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
      r.head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { if (typeof e.preventDefault === 'function') e.preventDefault(); toggle(); } });
      return r;
    }
    /* `closed(turn)` is whether the turn's Worked for line is closed; `items` the log's items in order. */
    function paintReconnects(entries, byId, retry, turn, { closed = () => false, items = [] } = {}) {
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
      const order = new Map(items.map((it, i) => [it.id, i]));
      const lastOf = new Map(reconnects.map((x) => [x.turn, x]));
      /* Whether the error of the turn `x` belongs to took its line's place: the turn failed, this is its last line, and
         nothing but the turn's error and its end came after the row it follows. */
      const replaced = (x) => x.turn != null && failedNow.has(x.turn) && lastOf.get(x.turn) === x
        && !items.slice((order.has(x.anchor) ? order.get(x.anchor) : items.length) + 1).some((it) => it.turn === x.turn && it.kind !== 'notice' && it.kind !== 'figures');
      for (const x of reconnects) {
        const r = x.row;
        if (replaced(x)) { r.el.remove(); continue; }
        r.el.classList.toggle('cx-work-out', closed(x.turn));
        put(r.words, x.words.text);
        put(r.details, x.words.details);
        const more = !!x.words.details;
        r.chev.hidden = !more;
        r.el.classList.toggle('cx-reconnect-more', more);
        if (more) { r.head.setAttribute('role', 'button'); r.head.tabIndex = 0; r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false'); } else { r.head.removeAttribute('role'); r.head.removeAttribute('aria-expanded'); }
        /* Under the turn's Worked for line where that follows the same row. */
        let a = byId.get(x.anchor).el;
        const w = workRows.get(x.turn);
        if (w && a.nextElementSibling === w.el) a = w.el;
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
    /* The keys of a request, as on Codex's page; none while a list is open over the message box. On a request Esc
       denies it and Enter, not in a text box, allows it once. On an MCP server's form Esc cancels it and Enter accepts
       it, but in a box of several lines or on a button, which Enter presses. On Codex's suggestion of settings Esc
       cancels it. On a question (questionKey) Esc dismisses it, as its × does. */
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
        if (typeof deps.menuOpen === 'function' && deps.menuOpen()) return;
        const entry = openRequest();
        if (!entry) return;
        const typing = !!(e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]'));
        if (entry.cxAsk && !entry.cxForm && !(entry.el && entry.el.classList.contains('cx-settings'))) { if (questionKey(entry, e, typing)) e.preventDefault(); return; }
        if (e.key !== 'Escape' && e.key !== 'Enter') return;
        if (entry.el && entry.el.classList.contains('cx-settings')) { if (e.key === 'Escape') { e.preventDefault(); answerSettings(entry, false); } return; }
        if (entry.cxForm) {
          if (e.key === 'Enter' && (e.shiftKey || (e.target && e.target.closest && e.target.closest('textarea, select, button, a[href], [role="button"], [contenteditable="true"]')))) return;
          e.preventDefault();
          answerForm(entry, e.key === 'Escape' ? 'cancel' : 'accept');
          return;
        }
        if (e.key === 'Escape') {
          if (entry.cxMenu && !entry.cxMenu.hidden) { e.preventDefault(); entry.cxMenu.hidden = true; return; }
          if (entry.cxDeny && !entry.cxDeny.hidden) { e.preventDefault(); entry.cxDeny.click(); return; }
          return;
        }
        if (!typing && entry.cxAllow && !entry.cxAllow.hidden && !entry.cxActs.hidden) { e.preventDefault(); entry.cxAllow.click(); }
      }, true);
    }
    /* A key on a question waiting, as Codex's page takes it: Esc dismisses it; 1 to 9 pick that option; ← and → go to
       the question before and after; ↑ and ↓ move the mark through the options; Enter picks the option marked, or in a
       box with words in it goes on as the button does. None but Esc and Enter in a text box. True for a key taken. */
    function questionKey(entry, e, typing) {
      const k = e.key;
      if (k === 'Escape') { dismissQuestion(entry); return true; }
      if (k === 'Enter') {
        if (e.shiftKey) return false;
        if (typing || !highlightOption(entry).length) { if (fieldAnswered(entry, entry.item, entry.cxPage || 0)) { actQuestion(entry); return true; } return false; }
        const t = e.target && e.target.closest ? e.target.closest('button') : null;
        if (t) return false;
        return pickOption(entry, entry.cxHi || 0);
      }
      if (typing) return false;
      if (/^[1-9]$/.test(k)) return pickOption(entry, Number(k) - 1);
      if (k === 'ArrowLeft' || k === 'ArrowRight') { turnPage(entry, k === 'ArrowRight' ? 1 : -1); return true; }
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        const radios = highlightOption(entry);
        if (!radios.length) return false;
        entry.cxHi = Math.min(Math.max(0, (entry.cxHi || 0) + (k === 'ArrowDown' ? 1 : -1)), radios.length - 1);
        radios.forEach((i, n) => { const row = i.parentNode; if (row && row.classList) row.classList.toggle('cx-q-hi', n === entry.cxHi); });
        return true;
      }
      return false;
    }

    /* ---- a proposed plan's card and Implement this plan? ---- */

    /*
     * A proposed plan's card, as Codex's page draws it. Open, with its arrow, among its buttons once the plan is written
     * (not while it is written), its tip Open in new window: the plan rendered in a tab of its own
     * (chat/src/host/codex-timeline.js showPlan, by 'cxShowPlan'). Folded at first, 320px high whatever its length, a fade at its foot and
     * Expand plan over the fade, which opens it; open, nothing under it. The chevron at the top right folds and opens it,
     * named Collapse plan summary or Expand plan summary, its tip Collapse or Expand. chat.js's own fold of the plan to
     * its title, and its Expand plan and Collapse plan under the plan, give way to these (codex-timeline.css).
     */
    const PLAN_FOLD = Object.freeze({ open: { label: 'Collapse plan summary', tip: 'Collapse', icon: 'chevron-up' }, shut: { label: 'Expand plan summary', tip: 'Expand', icon: 'chevron-down' } });
    function paintPlan(entry) {
      if (!entry || !entry.plan || !entry.copyBtn) return;
      if (!entry.cxOpen) {
        entry.cxOpen = el('button', 'plan-act cx-plan-open');
        entry.cxOpen.type = 'button';
        entry.cxOpen.append(el('span', null, 'Open'), icon('link-external'));
        tip(entry.cxOpen, 'Open in new window');
        entry.cxOpen.addEventListener('click', (e) => { e.stopPropagation(); if (deps.api) deps.api.postMessage({ type: 'cxShowPlan', text: (entry.item && entry.item.text) || '' }); });
        (entry.foldBtn || entry.copyBtn).before(entry.cxOpen);
        const own = (node, fn) => node && node.addEventListener('click', (e) => { e.stopImmediatePropagation(); e.stopPropagation(); fn(); paintPlan(entry); }, true);
        own(entry.foldBtn, () => { entry.cxPlanOpen = !entry.cxPlanOpen; });
        own(entry.moreBtn, () => { entry.cxPlanOpen = true; });
      }
      entry.cxOpen.hidden = !!(entry.item && entry.item.state === 'running');
      for (const b of [entry.saveBtn, entry.copyBtn]) if (b) liveTip(b);
      const open = !!entry.cxPlanOpen;
      entry.el.classList.add('cx-plan');
      entry.el.classList.toggle('cx-plan-shut', !open);
      entry.el.classList.toggle('cx-plan-open', open);
      if (entry.foldBtn) {
        const w = open ? PLAN_FOLD.open : PLAN_FOLD.shut;
        if (entry.foldBtn.cxIcon !== w.icon || !entry.foldBtn.children || !entry.foldBtn.children.length) { entry.foldBtn.cxIcon = w.icon; entry.foldBtn.replaceChildren(icon(w.icon)); }
        entry.foldBtn.setAttribute('aria-label', w.label);
        entry.foldBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        tip(entry.foldBtn, w.tip);
      }
      if (entry.moreBtn) put(entry.moreBtn, 'Expand plan');
    }
    /* A plan's Download and Copy keep their words in their title, which chat.js changes as Codex's page changes them
       (Copy, then Copied for two seconds after a click): the button's tip is the title it has now, taken each time it
       changes, and a tip showing for it says the new words at once. */
    function liveTip(b) {
      tip(b, b.getAttribute('title') || b.dataset.tip || '');
      if (b.cxTitleWatch || typeof MutationObserver !== 'function') return;
      b.cxTitleWatch = new MutationObserver(() => {
        const now = b.getAttribute('title');
        if (now === null) return;
        tip(b, now);
        if (tipBox && !tipBox.hidden && tipBox.cxFor === b && now) showTip(b);
      });
      b.cxTitleWatch.observe(b, { attributes: true, attributeFilter: ['title'] });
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
       whose words go as the next message; and one button, Skip while the box is empty and Submit once it has words,
       which sends them as Enter does. Skip dismisses the question and stays in plan mode; the × and Esc (anywhere on the
       card) dismiss it and leave plan mode, as Codex's page sets the next turn's mode back to the default. Each answers
       through the question's own Yes and No; plan mode goes off through the page's own plan switch. */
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
      const dismiss = () => { words.value = ''; paintSkip(); noOld.click(); };
      /* Leaves plan mode: the page's plan switch, pressed while it is on. */
      const leavePlan = () => {
        const plan = document.getElementById('planToggle');
        if (plan && !plan.hidden && plan.classList.contains('on')) plan.click();
      };
      const close_ = () => { leavePlan(); dismiss(); };
      const send = () => {
        const text = words.value.trim();
        if (!text) return;
        words.value = '';
        paintSkip();
        noOld.click();
        const input = document.getElementById('input');
        const form = document.getElementById('composer');
        if (!input || !form) return;
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof form.requestSubmit === 'function') form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      };
      function paintSkip() {
        const act = implementAction(words.value);
        if (skipBtn.textContent !== act) skipBtn.textContent = act;
        skipBtn.classList.toggle('primary', act !== IMPLEMENT_WORDS.skip);
        skipBtn.classList.toggle('secondary', act === IMPLEMENT_WORDS.skip);
      }
      close.addEventListener('click', close_);
      skipBtn.addEventListener('click', () => { if (words.value.trim()) send(); else dismiss(); });
      words.addEventListener('input', paintSkip);
      words.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        send();
      });
      wrap.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || e.isComposing || box.hidden) return;
        e.preventDefault();
        e.stopPropagation();
        close_();
      });
    }
    buildImplement();

    /* ---- a turn's change card ---- */

    /*
     * A turn's change card, as Codex's page draws it. View changes opens the turn's files in the editor's diff of several
     * files, titled as Codex's page heads its own, rather than the diff under the card; so does a click anywhere on the
     * card's head (a button over the whole of it, View changed files), and while the pointer is on the head or the focus
     * in it, its counts give way to View changes with an arrow out (codex-timeline.css). Each file's row, and the card
     * of a change to one file as a whole, shows its diff in a box over the page once the pointer has stayed on it
     * (previewOn).
     */
    function mountChanges(entry) {
      entry.cxView = true;
      entry.viewBtn.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        e.stopPropagation();
        if (deps.api && entry.item) deps.api.postMessage({ type: 'openChanges', itemId: entry.item.id });
      }, true);
      tip(entry.viewBtn, 'Open the changes in a diff tab');
      const head = entry.viewBtn.parentNode;
      if (head) {
        entry.cxHit = el('button', 'cx-changes-hit');
        entry.cxHit.type = 'button';
        entry.cxHit.setAttribute('aria-label', 'View changed files');
        entry.cxHit.addEventListener('click', (e) => { e.stopPropagation(); if (deps.api && entry.item) deps.api.postMessage({ type: 'openChanges', itemId: entry.item.id }); });
        head.classList.add('cx-changes-head');
        head.prepend(entry.cxHit);
      }
      if (entry.counts) {
        entry.cxHover = el('span', 'cx-changes-hover');
        entry.cxHover.setAttribute('aria-hidden', 'true');
        entry.cxHover.append(el('span', null, 'View changes'), icon('link-external'));
        entry.counts.after(entry.cxHover);
      }
    }
    function paintChanges(entry) {
      if (!entry.viewBtn) return;
      if (!entry.cxView) mountChanges(entry);
      const change = () => (entry.item && entry.item.change) || null;
      const ofFile = (p) => {
        const c = change();
        const part = c ? fileChange(c, { path: p }, -1) : null;
        return part && part !== c ? part : diffFiles(c).length === 1 ? c : null;
      };
      const rows = entry.files && !entry.files.hidden ? [...(entry.files.children || [])] : [];
      for (const row of rows) if (row && row.dataset && row.dataset.path) previewOn(row, () => ofFile(row.dataset.path));
      previewOn(entry.el, () => (rows.length || diffFiles(change()).length !== 1 ? null : change()));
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
      tipBox.cxFor = node;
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
    /* Whether a turn's Worked for line is open: as the user left it, else closed, but for a turn that failed, whose work
       Codex's page leaves open over its error. */
    const workShown = (turn) => (workOpen.has(turn) ? workOpen.get(turn) === true : failedNow.has(turn));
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

    /* The turns' work, the groups and the runs of calls as the log was last drawn (paintTimeline), for reveal. */
    let shownLayout = { folds: new Map(), groups: [], reps: [] };
    /*
     * Opens what holds the row of the call `id` folded away: its turn's Worked for line, its group's line and its run of
     * calls' line, as a click on each would, and draws the log again; true when one of them was closed. A row split into
     * parts (a file of a change, a command of a line) is held by its parts' lines.
     */
    function reveal(id) {
      if (!id) return false;
      const holds = (ids) => ids.some((x) => x === id || String(x).startsWith(`${id}:`));
      let opened = false;
      for (const [turn, f] of shownLayout.folds) if (holds(f.ids) && !workShown(turn)) { workOpen.set(turn, true); opened = true; }
      for (const g of shownLayout.groups) if (holds(g.ids) && groupOpen.get(g.key) !== true) { groupOpen.set(g.key, true); opened = true; }
      for (const x of shownLayout.reps) if (holds(x.ids) && repOpen.get(x.key) !== true) { repOpen.set(x.key, true); opened = true; }
      if (opened) paintTimeline();
      return opened;
    }
    /* A card of the agent map that takes the user to the call that started its command or sub-agent (chat.js gives it the
       call's row as data-item) first opens what holds that row folded, so that the row is in sight once the log scrolls
       to it; this runs before chat.js's own click on the map, which scrolls. */
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('click', (e) => {
        const card = e.target && e.target.closest ? e.target.closest('#background .map-card[data-item], #background .map-show[data-item]') : null;
        if (card && card.dataset && card.dataset.item) reveal(card.dataset.item);
      }, true);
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
      failedNow = new Set(items.filter((it) => it.kind === 'figures' && it.turn != null && it.reason === 'error').map((it) => it.turn));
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
      /* A turn's reconnects are part of its work, as Codex's page lists them: they fold under its Worked for line, which a
         turn that ended after reconnecting has even when nothing else of it folds. Where they came before the rest of
         the turn's work, the line comes after the row they came after (`after`), and they under it. */
      const order = new Map(items.map((it, i) => [it.id, i]));
      const at = (id) => (order.has(id) ? order.get(id) : Infinity);
      for (const x of reconnects) {
        if (x.turn == null || !byId.has(x.anchor)) continue;
        const f = folds.get(x.turn);
        if (f) { if (!f.after && at(x.anchor) < at(f.before)) f.after = x.anchor; continue; }
        const end = items.find((it) => it.kind === 'figures' && it.turn === x.turn && it.reason !== 'aborted');
        if (end) folds.set(x.turn, { turn: x.turn, before: null, after: x.anchor, ids: [], durationMs: Math.max(0, Number(end.durationMs) || 0), denied: 0 });
      }
      shownLayout = { folds, groups, reps };
      const live = liveReasoning(items);
      const liveTitle = working ? liveHeading(tail) : '';
      const liveGroup = working ? groups.find((g) => g.live) || null : null;
      /* A quiet reply shows as any reply does on this page, so it too is something of the turn that shows. */
      const shownInTail = tail.some((it) => it.id !== live && !unshown(it, live) && it.hidden !== true
        && (it.kind === 'tool' || (it.kind === 'other' && it.otherKind !== 'reasoning') || (it.kind === 'text' && it.phase !== 'commentary')));
      /* The conversation's first message, sent and waiting for its turn to start: the last row of the log, in no turn
         yet, the conversation not running, nothing ended before it. The row the page draws as it sends a new
         conversation's first message (view-model ui.sending) is that message, from that moment: Codex's giving it back
         keeps its row and its time. One the page could not send (ui.unsent) is hidden and is none. */
      const users = items.filter((it) => it.kind === 'user' && it.hidden !== true);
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
      const closedWork = (turn) => turn != null && folds.has(turn) && !workShown(turn);
      const out = { work: new Set(), group: new Set(), rep: new Set() };
      const lead = new Map();
      const addLead = (id, node) => { const l = lead.get(id) || []; l.push(node); lead.set(id, l); };
      /* Lines that go after a row rather than before one (a Worked for line after the row its reconnects came after). */
      const trail = [];

      drop(workRows, folds);
      for (const [turn, f] of folds) {
        let r = workRows.get(turn);
        if (!r) { r = workRow(turn); workRows.set(turn, r); }
        r.open = workShown(turn);
        const w = workedWords(f);
        r.el.className = `cx-work-line${r.open ? ' open' : ''}`;
        put(r.label, w.label);
        r.denied.hidden = !w.denied;
        put(r.deniedWords, w.denied);
        r.el.title = '';
        r.el.dataset.tip = w.tip || (r.open ? "Fold this turn's work" : "Show this turn's work");
        r.el.setAttribute('aria-expanded', r.open ? 'true' : 'false');
        if (f.after) trail.push([f.after, r.el]); else addLead(f.before, r.el);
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
      for (const [id, node] of trail) { const e = byId.get(id); if (e && e.el.parentNode && e.el.nextElementSibling !== node) e.el.after(node); }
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
      /* A reconnect that comes before anything else of its turn belongs to the turn of your message it came after. */
      const retryTurn = liveTurn != null ? liveTurn : lastUser >= 0 ? items[lastUser].turn : null;
      paintReconnects(entries, byId, h && h.retry, retryTurn, { closed: closedWork, items });
      paintedRetryAt = h && h.retry ? h.retry.at : null;
      /* Retry stands under the busy server's error of the conversation's last turn, while nothing runs. */
      const lastTurn = ([...items].reverse().find((it) => it.turn != null) || {}).turn;
      const idle = !h || h.status === 'idle';
      for (const e of entries) if (busyNotice(e.item) || e.cxRetry) paintRetry(e, busyNotice(e.item) && idle && e.item.turn === lastTurn && !items.slice(items.indexOf(e.item) + 1).some((it) => it.kind === 'user'));
      /* While Codex reconnects, its line is what the running turn shows, as on Codex's page: no Thinking line under it. */
      const reconnecting = working && !!(h && h.retry) && reconnects.some((x) => x.turn === retryTurn && x.row.el.parentNode);
      const thinkNow = thinking && !reconnecting;
      paintThink(entries, { thinking: thinkNow, liveTitle, first, firstAt, firstId: first && users[0] ? users[0].id : null, waiting });
      /* The summary of reasoning the live line says is not drawn as a row as well. */
      const kept = (liveGroup || thinkNow) ? '' : live;
      lastHead = liveGroup ? { key: liveGroup.key, text: (groupRows.get(liveGroup.key) || {}).shown || '' }
        : thinkNow && thinkLine && !thinkLine.el.hidden ? { key: 'think', text: thinkLine.shown || '' } : null;
      const stopped = stoppedNow;
      for (const e of entries) {
        const id = e.item.id;
        /* A stopped turn's figures go only where no reply carries them (a row of their own). */
        const quiet = stopNote(e.item, stopped);
        if (e.item.kind === 'figures') {
          /* Nor does a turn that failed write them: Codex's page shows its Worked for line and the error alone. */
          if (e.row) e.row.classList.toggle('cx-unshown', quiet || failedNow.has(e.item.turn));
          mark(e.el, 'cx-unshown', unshown(e.item, kept));
          /* The turn's time stands over its reply when no Worked for line says it, in the words of Codex's page. */
          const own = !folds.has(e.item.turn);
          e.el.classList.toggle('cx-own-dur', own);
          const d = own && typeof e.el.querySelector === 'function' ? e.el.querySelector('.dur') : null;
          if (d) put(d, replyDuration(e.item.durationMs));
        }
        /* A call of a turn that ended with a quiet reply is hidden with it (view-model hushTurn). */
        else mark(e.el, 'cx-unshown', unshown(e.item, kept) || quiet || held.has(id) || e.item.quietTurn === true);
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
      /* A reconnect changes the head alone, which draws no row of the log: the log is drawn again for its line, each
         reconnect as it comes, as Codex's page counts them. */
      const h = head();
      const retry = h && h.retry && typeof h.retry === 'object' ? h.retry : null;
      if (retry && retry.at !== paintedRetryAt) paintTimeline();
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      for (const e of entries) if (e && e.item && e.item.kind === 'tool' && e.item.state === 'running' && e.head) paintTool(e, e.item);
      for (const e of entries) if (e && e.item && e.item.kind === 'compaction' && e.item.status === 'running' && e.el) paintCompaction(e, e.item);
      /* The seconds left on a question Codex answers by itself. */
      for (const e of entries) if (e && e.cxAsk && e.item && e.item.kind === 'question' && !e.item.decision && e.item.blocking === false && e.el) paintQuestion(e, e.item);
      for (const rows of partRows.values()) for (const r of rows.values()) if (r.part && r.part.state === 'running') paintPart(r, r.part);
    }

    return { paintTool, paintOther, paintReasoning, paintRequest, paintItem, pillTip, paintParent, paintTimeline, tick, reveal, clockName, setDetail, detail: () => detail };
  }

  return { durationText, timeOfDay, dayParts, replyTime, daySeparators, unwrapShell, shellCommand, declinedCommand, callParts, expandCalls, exploreWords, skillInfo, callWords, toolName, webCommand, rowIcon, PHOTOS, UNKNOWN_END, clockName, reasoningTitle,
    DETAIL_MODES, detailLevel, quotedTerms, everydayRequest, ASK_PERMISSION,
    liveReasoning, liveHeading, unshown, workFolds, stoppedTurns, stopNote, replyDuration, workedWords, groupRole, patchFiles, groupLabel, groupIcon, runningLabel, activityGroups, imageGalleries, repeatRuns, otherDetailShown, dividerOf, MODEL_CHANGE_TIP,
    requestButtons, headedRequest, mcpForm, formWords, heldCalls, askedAnswers, askedWords, NO_ANSWER, IMPLEMENT_WORDS, compactionWords, LONG_COMPACTION, childLine, diffFiles, fileChange, fileCounts, langOf,
    requestIcon, HAND, usageLimitNotice, elapsedText, shellWords, dateCommand, skillScript, commandOutput, reroutedWarning, reconnectWords, busyNotice, asideFold, fullTime,
    reviewView, DIFF_EMPTY, mcpTimedOut, mcpResult, rawOutput, NO_CONTENT, implementAction, askingWords, TYPE_HERE, recommendedOption, questionAction, countdownWords, settingsRequest, settingsTooLow, titleParts, mcpApproval, highRisk, folderPath, paramList, requestFiles, permissionAnswer, REQUESTED_PERMISSION,
    create };
}));
