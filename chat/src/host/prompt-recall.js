// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages typed in Claude Code, OpenCode and Codex conversations, which Up brings back in the message box of a
 * conversation of the same kind: on a Claude Code or OpenCode page after the conversation's own (media/prompt-recall.js),
 * as each program's terminal UI brings back the prompts typed in its other sessions; on a Codex page while the
 * conversation has no message of its own (src/host/codex-chrome.js, media/codex-chrome.js), as Codex's new chat page
 * brings back the prompts sent in any of its chats. Each kind keeps a list of its own in the extension's global state, so
 * that a page never brings back what a page of another kind took, such as a slash command only that kind has:
 *
 *   claude    under KEYS.claude, each { text, folder }: a page is given those typed in its conversation's folder, as the
 *             claude program's terminal UI gives the prompts of the project it runs in. The program writes them to its
 *             history.jsonl only from that UI, not for messages it is given over stream-json, and Claude Code's panel
 *             does not read that file, so it is not read here either.
 *   opencode  under KEYS.opencode, the texts, after the prompts of OpenCode's own prompt history (openCodeFile): the file
 *             its terminal UI keeps of what is typed there, for every folder. `opencode acp` does not add to it, and it is
 *             only read, as a page asks for the list.
 *   codex     under KEYS.codex, the texts, for every folder. The list the extension kept before under OLD_KEYS.codex,
 *             written as each message was sent and with the messages of wake-ups and supervisors among them, is taken
 *             in without those whenever the list is read while that key is there, and the key removed (adopt).
 *
 * At most MAX of a kind are kept and SHOWN are given to a page; a message sent again is moved to the latest place rather
 * than kept twice. Only the user's own words are kept (ownWords): not a message another conversation or a supervisor
 * sent, a wake-up's, or one the extension added.
 *
 * The global state is written at most once every `flushMs` while something new was recorded, the new messages put
 * after what the state then holds (another window may have written it since), and on flush(), which the window calls as
 * it closes. Until then list() includes them, and for SENT_MS after a write it still puts in those of the write that the
 * state does not hold: for a moment after a window writes its global state, VS Code can give it back the state as it was
 * before, without the list just written.
 *
 * createPromptRecall({ memo, file, timers, flushMs, now }) gives
 *   record(kind, text, folder)  keeps a message typed in a conversation of `kind` working in `folder`
 *   recordEvent(kind, ev, folder)  the same for a conversation's event, when it is a message the user typed
 *   list(kind, folder)          Promise of the texts a page of `kind` in `folder` goes through, oldest first
 *   flush({ closing? })         writes what was recorded since the last write; Promise. As the window closes VS Code
 *                               has already stopped taking what the extension writes to its global state, so with
 *                               `closing`, a file's path (src/host/closing-writes.js), those messages are also written
 *                               there at once
 *   writes()                    how many times the global state has been written
 * `memo` is the global state, or null to keep nothing; `file` the path of OpenCode's prompt history (openCodeFile()).
 *
 * foldClosingPrompts(memo, dir), as a window opens, puts into the global state the messages such files in `dir` hold
 * that it does not hold, after what it holds, as flush() would have; every such file is taken out. Promise.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const brand = require('../brand');
const { realPath } = require('../../../src/folders');
const { keepClosing, takeClosing } = require('./closing-writes');
const KEYS = Object.freeze({ claude: `${brand.prefix}.claudePromptHistory`, opencode: `${brand.prefix}.openCodePromptHistory`,
  codex: `${brand.prefix}.codexPromptRecall` });
const OLD_KEYS = Object.freeze({ codex: `${brand.prefix}.codexPromptHistory` });
/* More for Claude Code, whose list is shared out among folders. */
const MAX = Object.freeze({ claude: 200, opencode: 100, codex: 100 });
const SHOWN = 100;
const MAX_TEXT = 20000;
const FLUSH_MS = 60000;
/* How long the messages of a write are put back into a list read without them. */
const SENT_MS = 30000;
/* OpenCode keeps its last 50 prompts; at most TAIL bytes of the end of its file are read. */
const OPENCODE_KEPT = 50;
const TAIL = 256 * 1024;

/* OpenCode's prompt history: prompt-history.jsonl in its state folder, under XDG_STATE_HOME or ~/.local/state on every
   system, as OpenCode places it. */
function openCodeFile(env = process.env) {
  const state = env.XDG_STATE_HOME || path.join(env.HOME || os.homedir(), '.local', 'state');
  return path.join(state, 'opencode', 'prompt-history.jsonl');
}

/* The text of a line of OpenCode's prompt history as it was sent: its text with each pasted block in place of the label
   that stood for it. Its terminal UI's shell commands (mode 'shell') are left out: a page sends no shell command. */
function promptOf(p) {
  if (!p || typeof p !== 'object' || typeof p.text !== 'string' || !Array.isArray(p.pasted) || p.mode === 'shell') return '';
  let t = p.text;
  const pasted = p.pasted.filter((x) => x && typeof x.text === 'string' && x.source && typeof x.source === 'object')
    .sort((a, b) => (Number(b.source.start) || 0) - (Number(a.source.start) || 0));
  for (const x of pasted) {
    const { start, end, text: label } = x.source;
    if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= end && end <= t.length && (typeof label !== 'string' || t.slice(start, end) === label)) {
      t = t.slice(0, start) + x.text + t.slice(end);
    } else if (typeof label === 'string' && label && t.includes(label)) {
      const at = t.indexOf(label);
      t = t.slice(0, at) + x.text + t.slice(at + label.length);
    }
  }
  return t.trim() ? t.slice(0, MAX_TEXT) : '';
}

/* The prompts of OpenCode's prompt history file's contents `text`, oldest first, the last OPENCODE_KEPT of the lines it
   would read. */
function openCodePrompts(text) {
  return String(text || '').split('\n').map((l) => { try { return JSON.parse(l); } catch (_) { return undefined; } })
    .filter((p) => p && typeof p === 'object' && typeof p.text === 'string' && Array.isArray(p.pasted))
    .slice(-OPENCODE_KEPT).map(promptOf).filter(Boolean);
}

const sameFolder = (a, b) => {
  const one = a ? path.resolve(a) : '';
  const two = b ? path.resolve(b) : '';
  return process.platform === 'win32' ? one.toLowerCase() === two.toLowerCase() : one === two;
};
const textOf = (e) => (typeof e === 'string' ? e : e.text);
function entryOf(kind, v) {
  if (kind === 'claude') {
    if (!v || typeof v !== 'object' || typeof v.text !== 'string' || !v.text.trim()) return null;
    return { text: v.text.slice(0, MAX_TEXT), folder: typeof v.folder === 'string' ? v.folder : '' };
  }
  return typeof v === 'string' && v.trim() ? v.slice(0, MAX_TEXT) : null;
}
const same = (kind, a, b) => textOf(a) === textOf(b) && (kind !== 'claude' || sameFolder(a.folder, b.folder));

/* `list` with `entry` last and no other entry equal to it, the latest MAX[kind] kept. */
function withEntry(kind, list, entry) {
  const kept = (Array.isArray(list) ? list : []).map((v) => entryOf(kind, v)).filter(Boolean);
  const e = entryOf(kind, entry);
  if (!e) return kept.slice(-MAX[kind]);
  return [...kept.filter((x) => !same(kind, x, e)), e].slice(-MAX[kind]);
}

/* The texts of `list` with only the last of those that are the same. */
const lastOfEach = (list) => list.filter((t, i) => list.indexOf(t, i + 1) < 0);

/* Whether event `ev` is a message sent in the conversation that no other conversation, supervisor or wake-up sent and the
   extension did not add, as far as its fields tell: a supervisor's and a wake-up's are told by their first line
   (ownWords). */
const typed = (ev) => !!ev && ev.type === 'userMessage' && typeof ev.text === 'string' && !ev.synthetic && !ev.sender && !ev.supervisor && !ev.wakeup;

/* The words of a message the user typed, as the conversation's page shows them, for event `ev`; '' for any other: one
   another conversation or a supervisor sent, a wake-up's, a background task's notice or one the extension added. */
let viewModel = null;
function ownWords(ev) {
  if (!typed(ev) || !ev.text.trim()) return '';
  try {
    viewModel = viewModel || require('../ui/view-model');
    const items = viewModel.reduce(viewModel.initialState(), ev).items || [];
    const own = items.filter((i) => i && i.kind === 'user');
    if (own.length !== 1 || items.length !== 1) return '';
    const u = own[0];
    return !u.sender && !u.supervisor && !u.wakeup && !u.synthetic && typeof u.text === 'string' ? u.text : '';
  } catch (_) { return ''; }
}

function createPromptRecall({ memo = null, file = openCodeFile(), timers = { setTimeout, clearTimeout }, flushMs = FLUSH_MS, now = Date.now } = {}) {
  const pending = { claude: [], opencode: [], codex: [] };
  /* The messages of each kind written in the last SENT_MS, and when the last of those writes was. */
  const sent = { claude: { entries: [], at: 0 }, opencode: { entries: [], at: 0 }, codex: { entries: [], at: 0 } };
  let timer = null;
  let written = 0;
  /* VS Code's global state holds a value written at once, and stores it in the background. */
  const write = (key, value) => {
    written += 1;
    try { return Promise.resolve(memo.update(key, value)).then(() => undefined, () => undefined); } catch (_) { return Promise.resolve(); }
  };
  const stored = (kind) => {
    try {
      const v = memo && typeof memo.get === 'function' ? memo.get(KEYS[kind], []) : [];
      return (Array.isArray(v) ? v : []).map((x) => entryOf(kind, x)).filter(Boolean);
    } catch (_) { return []; }
  };
  /* The list kept under OLD_KEYS[kind], while that key is there: its user's own words put before the list of KEYS[kind]
     and written there, and the old key removed; the list then, or null while there is no such key. A window not yet
     reloaded onto this version may write the old key again, so it is looked at on each read. */
  const adopt = (kind) => {
    const old = OLD_KEYS[kind];
    if (!old || !memo || typeof memo.get !== 'function' || typeof memo.update !== 'function') return null;
    let v;
    try { v = memo.get(old, undefined); } catch (_) { return null; }
    if (v === undefined) return null;
    const kept = (Array.isArray(v) ? v : []).filter((t) => typeof t === 'string')
      .map((t) => ownWords({ type: 'userMessage', text: t, at: 0 })).filter(Boolean);
    const now = stored(kind);
    const next = [...kept, ...now].reduce((l, e) => withEntry(kind, l, e), []);
    if (JSON.stringify(next) !== JSON.stringify(now)) write(KEYS[kind], next);
    write(old, undefined);
    return next;
  };
  /* The stored list with the messages written here in the last SENT_MS that it does not hold put after it; once it holds
     them all, or SENT_MS has gone by, it is taken as it is. */
  const read = (kind) => {
    const held = adopt(kind) || stored(kind);
    const s = sent[kind];
    if (!s.entries.length) return held;
    const missing = now() - s.at <= SENT_MS ? s.entries.filter((e) => !held.some((x) => same(kind, x, e))) : [];
    if (!missing.length) { sent[kind] = { entries: [], at: 0 }; return held; }
    return missing.reduce((l, e) => withEntry(kind, l, e), held);
  };
  const all = (kind) => pending[kind].reduce((l, e) => withEntry(kind, l, e), read(kind));

  /* OpenCode's prompt history as last read, read again only when the file changed. */
  let theirs = null;
  let reading = null;
  async function openCodeHistory() {
    if (!file) return [];
    if (reading) return reading;
    reading = (async () => {
      let st = null;
      try { st = await fs.promises.stat(file); } catch (_) { st = null; }
      if (!st || !st.isFile()) { theirs = null; return []; }
      if (theirs && theirs.mtimeMs === st.mtimeMs && theirs.size === st.size) return theirs.texts;
      let text = '';
      let fh = null;
      try {
        fh = await fs.promises.open(file, 'r');
        const n = Math.min(st.size, TAIL);
        const buf = Buffer.alloc(n);
        const { bytesRead } = await fh.read(buf, 0, n, st.size - n);
        text = buf.toString('utf8', 0, bytesRead);
        if (n < st.size) text = text.slice(text.indexOf('\n') + 1);
      } catch (_) { text = ''; } finally { if (fh) await fh.close().catch(() => {}); }
      theirs = { mtimeMs: st.mtimeMs, size: st.size, texts: openCodePrompts(text) };
      return theirs.texts;
    })().finally(() => { reading = null; });
    return reading;
  }

  function flush({ closing = '' } = {}) {
    if (timer) { timers.clearTimeout(timer); timer = null; }
    const writes = [];
    const waiting = {};
    for (const kind of Object.keys(pending)) {
      if (!pending[kind].length) continue;
      waiting[kind] = pending[kind];
      const before = read(kind);
      const next = pending[kind].reduce((l, e) => withEntry(kind, l, e), before);
      sent[kind] = { entries: [...sent[kind].entries, ...pending[kind]], at: now() };
      pending[kind] = [];
      if (!memo || typeof memo.update !== 'function' || JSON.stringify(next) === JSON.stringify(before)) continue;
      writes.push(write(KEYS[kind], next));
    }
    if (closing && memo && Object.keys(waiting).length) keepClosing(closing, { pending: waiting });
    return Promise.all(writes).then(() => undefined);
  }

  function record(kind, text, folder) {
    if (!KEYS[kind] || !memo) return;
    const e = entryOf(kind, kind === 'claude' ? { text, folder: folder ? path.resolve(String(folder)) : '' } : text);
    if (!e) return;
    pending[kind].push(e);
    if (!timer) {
      timer = timers.setTimeout(() => { timer = null; flush(); }, flushMs);
      if (timer && typeof timer.unref === 'function') timer.unref();
    }
  }

  return {
    record,
    recordEvent(kind, ev, folder) { const words = ownWords(ev); if (words) record(kind, words, folder); },
    async list(kind, folder) {
      if (!KEYS[kind]) return [];
      let mine = all(kind);
      if (kind === 'claude') {
        /* A folder named through a symbolic link is the folder it leads to: a conversation started here has the window's
           name for its folder, one opened from the session list the folder's real path. Each folder is resolved once. */
        const real = new Map();
        const realOf = (p) => { if (!real.has(p)) real.set(p, realPath(p)); return real.get(p); };
        mine = mine.filter((e) => sameFolder(e.folder, folder) || (!!e.folder && !!folder && sameFolder(realOf(e.folder), realOf(folder))));
      }
      let texts = mine.map(textOf);
      if (kind === 'opencode') texts = [...await openCodeHistory().catch(() => []), ...texts];
      return lastOfEach(texts).slice(-SHOWN);
    },
    flush,
    writes: () => written,
  };
}

function foldClosingPrompts(memo, dir) {
  if (!memo || typeof memo.get !== 'function' || typeof memo.update !== 'function' || !dir) return Promise.resolve();
  const writes = [];
  for (const d of takeClosing(dir)) {
    const kept = d.pending && typeof d.pending === 'object' ? d.pending : {};
    for (const kind of Object.keys(KEYS)) {
      const entries = (Array.isArray(kept[kind]) ? kept[kind] : []).map((e) => entryOf(kind, e)).filter(Boolean);
      if (!entries.length) continue;
      let held = [];
      try { const v = memo.get(KEYS[kind], []); held = (Array.isArray(v) ? v : []).map((x) => entryOf(kind, x)).filter(Boolean); } catch (_) { held = []; }
      const missing = entries.filter((e) => !held.some((x) => same(kind, x, e)));
      if (!missing.length) continue;
      try { writes.push(Promise.resolve(memo.update(KEYS[kind], missing.reduce((l, e) => withEntry(kind, l, e), held))).catch(() => {})); } catch (_) { /* not kept */ }
    }
  }
  return Promise.all(writes).then(() => undefined);
}

module.exports = { createPromptRecall, foldClosingPrompts, openCodeFile, openCodePrompts, promptOf, withEntry, typed, ownWords, KEYS, OLD_KEYS, MAX, SHOWN, FLUSH_MS, SENT_MS, OPENCODE_KEPT, TAIL };
