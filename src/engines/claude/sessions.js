// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's conversations on disk: the list for a folder, the history of one, and whether another process has one
 * open now.
 *
 * Claude Code files each conversation as <session id>.jsonl in a folder of its projects folder named after the folder
 * the conversation started in, every character that is not a letter or a digit replaced by `-`; a name longer than 200
 * characters is cut there and followed by a hash. The projects folder is under CLAUDE_CONFIG_DIR when that is set,
 * and ~/.claude otherwise.
 *
 * A transcript's title is the last custom-title record (a rename), else the last ai-title record (the title Claude Code
 * gave it), else the conversation's first prompt. Records of subagents (isSidechain) and the ones Claude Code adds
 * for the model only (isMeta) are not part of the conversation shown.
 *
 * Every Claude Code process that has a conversation open keeps a file in the sessions folder, <pid>.json, naming its
 * session id. A conversation whose file names a live process is open there, in a terminal or Claude Code's own panel,
 * and is not started again here: two processes writing one transcript interleave their records.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { userText, resultText, usageOf, PROVIDER } = require('./mapper');

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME_MAX = 200;
const HEAD_BYTES = 65536;
const TAIL_BYTES = 256 * 1024;
const MAX_PROMPT = 200;
const INTERRUPTED = '[Request interrupted by user';

const claudeDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
/* claudeDir as an absolute path, to tell whether two environments keep their conversations in the same folder. */
const homeOf = (env) => path.resolve(claudeDir(env));
const projectsDir = (env) => path.join(claudeDir(env), 'projects');
const fold = (t, platform = process.platform) => (platform === 'win32' || platform === 'darwin' ? t.toLowerCase() : t);
const parse = (l) => { try { return JSON.parse(l); } catch (_) { return null; } };
const timeOf = (rec) => { const t = rec && Date.parse(rec.timestamp); return t > 0 ? t : 0; };
const isMessage = (rec) => !!rec && (rec.type === 'user' || rec.type === 'assistant') && rec.isSidechain !== true && !rec.isMeta;
const contentOf = (rec) => rec && rec.message ? rec.message.content : undefined;
const hasToolResult = (rec) => Array.isArray(contentOf(rec)) && contentOf(rec).some((b) => b && b.type === 'tool_result');
/* A message the user typed: a user record with text and no tool result, not the note an interrupted turn leaves. */
const isTyped = (rec) => isMessage(rec) && rec.type === 'user' && !hasToolResult(rec) && !!userText(contentOf(rec)).trim()
  && !userText(contentOf(rec)).startsWith(INTERRUPTED);

/* The name Claude Code gives the project folder of conversations started in `cwd`, without the hash a long one gets. */
function projectName(cwd) {
  return String(cwd || '').replace(/[^a-zA-Z0-9]/g, '-');
}

/* The project folders holding conversations started in `cwd`. */
function projectFolders(cwd, { env = process.env, platform = process.platform } = {}) {
  const name = fold(projectName(cwd), platform);
  if (!name) return [];
  const root = projectsDir(env);
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const e of entries) {
    const n = fold(e.name, platform);
    const match = name.length <= NAME_MAX ? n === name : n.startsWith(name.slice(0, NAME_MAX) + '-');
    if (match && (e.isDirectory() || e.isSymbolicLink())) out.push(path.join(root, e.name));
  }
  return out;
}

/* The transcript of `sessionId`, searched for in the folders of `cwd` first and then everywhere; '' when none. */
function transcriptOf(sessionId, { cwd = '', env = process.env, platform = process.platform } = {}) {
  if (!SESSION_ID.test(String(sessionId || ''))) return '';
  const file = `${sessionId}.jsonl`;
  for (const dir of cwd ? projectFolders(cwd, { env, platform }) : []) {
    if (fs.existsSync(path.join(dir, file))) return path.join(dir, file);
  }
  let entries;
  try { entries = fs.readdirSync(projectsDir(env)); } catch (_) { return ''; }
  for (const n of entries) {
    const p = path.join(projectsDir(env), n, file);
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function promptOf(rec) {
  const line = userText(contentOf(rec)).replace(/<[^>]+>[^<]*<\/[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return line.length > MAX_PROMPT ? line.slice(0, MAX_PROMPT - 1) + '…' : line;
}

/* { id, title, createdAt, lastActiveAt, lastUserAt, lastReplyAt, cwd } of one transcript, read at its head and tail, or
   null without messages. */
function summarize(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const read = (at, len) => { const b = Buffer.alloc(len); const n = fs.readSync(fd, b, 0, len, at); return b.toString('utf8', 0, n); };
    const out = { id: path.basename(file, '.jsonl'), title: '', createdAt: 0, lastActiveAt: 0, lastUserAt: 0, lastReplyAt: 0, cwd: '' };
    let first = '', custom = '', ai = '', messages = false, headTyped = 0;
    const headLen = Math.min(size, HEAD_BYTES);
    const head = read(0, headLen).split('\n');
    if (headLen < size) head.pop();
    for (const l of head) {
      const r = l && l[0] === '{' ? parse(l) : null;
      if (!r) continue;
      if (!out.createdAt && timeOf(r)) out.createdAt = timeOf(r);
      if (!out.cwd && typeof r.cwd === 'string') out.cwd = r.cwd;
      if (isMessage(r)) messages = true;
      if (isTyped(r)) { if (!first) first = promptOf(r); headTyped = timeOf(r) || headTyped; }
    }
    const tailLen = Math.min(size, TAIL_BYTES);
    const tail = read(size - tailLen, tailLen).split('\n');
    if (tailLen < size) tail.shift();
    for (let i = tail.length - 1; i >= 0; i--) {
      const l = tail[i];
      if (!l || l[0] !== '{') continue;
      if (!custom && l.includes('"type":"custom-title"')) { const r = parse(l); if (r && typeof r.customTitle === 'string') custom = r.customTitle.trim(); continue; }
      if (!ai && l.includes('"type":"ai-title"')) { const r = parse(l); if (r && typeof r.aiTitle === 'string') ai = r.aiTitle.trim(); continue; }
      const isUser = l.includes('"type":"user"'), isReply = l.includes('"type":"assistant"');
      if ((isUser || isReply) && (!out.lastActiveAt || (isUser && !out.lastUserAt) || (isReply && !out.lastReplyAt))) {
        const r = parse(l);
        if (!isMessage(r)) continue;
        messages = true;
        if (!out.lastActiveAt) { out.lastActiveAt = timeOf(r); if (typeof r.cwd === 'string' && r.cwd) out.cwd = r.cwd; }
        if (r.type === 'assistant' && !out.lastReplyAt) out.lastReplyAt = timeOf(r);
        if (!out.lastUserAt && isTyped(r)) out.lastUserAt = timeOf(r);
      }
    }
    if (!messages) return null;
    /* A transcript's records of requests can be long enough that its tail holds no typed message; the head's last one
       is then the latest known. */
    if (!out.lastUserAt) out.lastUserAt = headTyped;
    out.title = custom || ai || first;
    if (!out.lastActiveAt) out.lastActiveAt = out.createdAt;
    return out;
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

/* The conversations started in `cwd`, the one active last first. */
function list(cwd, opts = {}) {
  const out = [];
  for (const dir of projectFolders(cwd, opts)) {
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { continue; }
    for (const n of names) {
      if (!n.endsWith('.jsonl') || !SESSION_ID.test(n.slice(0, -6))) continue;
      const s = summarize(path.join(dir, n));
      if (s) out.push(s);
    }
  }
  return out.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
}

/*
 * The transcripts of every project folder, the one written last first, at most `limit`: [{ id, file, mtimeMs, size }].
 * Only the folders' listings and the files' stats are read.
 */
function recentTranscripts({ env = process.env, limit = 200 } = {}) {
  const root = projectsDir(env);
  let dirs;
  try { dirs = fs.readdirSync(root, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const d of dirs) {
    if (!d.isDirectory() && !d.isSymbolicLink()) continue;
    const dir = path.join(root, d.name);
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { continue; }
    for (const n of names) {
      if (!n.endsWith('.jsonl') || !SESSION_ID.test(n.slice(0, -6))) continue;
      const file = path.join(dir, n);
      try { const st = fs.statSync(file); out.push({ id: n.slice(0, -6), file, mtimeMs: st.mtimeMs, size: st.size }); } catch (_) { /* gone */ }
    }
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, limit);
}

/* What a typed user record shows: a slash command as `/name args`, the program's own output of one as nothing. */
function shownText(text) {
  const t = String(text || '');
  if (/^\s*<local-command-(?:stdout|stderr|caveat)>/.test(t)) return '';
  const name = /<command-name>([^<]*)<\/command-name>/.exec(t);
  if (name) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(t);
    const cmd = name[1].trim().replace(/^\/?/, '/');
    return args && args[1].trim() ? `${cmd} ${args[1].trim()}` : cmd;
  }
  return t;
}

/* The attachments of a user record: its images, which the chat page names. */
function imagesOf(rec) {
  const c = contentOf(rec);
  return Array.isArray(c) ? c.filter((b) => b && b.type === 'image').map((b, i) => ({ kind: 'image', name: `image ${i + 1}` })) : [];
}

/*
 * The agent events of a transcript's conversation, as a replay: each typed message starts a turn, which ends before the
 * next one, with the replies, reasoning, tool calls and results between them. A turn the user stopped ends as aborted,
 * a compaction shows its summary where it happened, and the last model call's usage closes the replay, so the share
 * of the context in use shows on opening it. Records of subagents and the ones for the model only are left out.
 */
function historyOf(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return []; }
  const out = [];
  let turn = 0, open = null, lastAt = 0, lastUsage = null, title = '', custom = '';
  const end = (reason = 'endTurn') => { if (open) out.push({ type: 'turnEnd', turnId: open.turnId, reason, at: lastAt }); open = null; };
  const start = (at, unsolicited) => {
    turn += 1;
    open = { type: 'turnStart', turnId: `replay-${turn}`, at };
    if (unsolicited) open.unsolicited = true;
    out.push(open);
  };
  for (const l of text.split('\n')) {
    const r = l && l[0] === '{' ? parse(l) : null;
    if (!r) continue;
    const at = timeOf(r) || lastAt;
    if (r.type === 'custom-title' && typeof r.customTitle === 'string') { custom = r.customTitle.trim(); continue; }
    if (r.type === 'ai-title' && typeof r.aiTitle === 'string') { title = r.aiTitle.trim(); continue; }
    if (r.type === 'system' && r.subtype === 'compact_boundary') { out.push({ type: 'compaction', status: 'completed', id: r.uuid || undefined }); continue; }
    if (r.type === 'user' && r.isCompactSummary === true && r.isSidechain !== true) {
      const last = out[out.length - 1];
      const summary = userText(contentOf(r));
      if (last && last.type === 'compaction' && !last.summary) last.summary = summary;
      else out.push({ type: 'compaction', status: 'completed', summary });
      continue;
    }
    if (!isMessage(r)) continue;
    lastAt = at;
    if (r.type === 'user' && !hasToolResult(r)) {
      const words = userText(contentOf(r));
      if (words.startsWith(INTERRUPTED)) { end('aborted'); continue; }
      const shown = shownText(words);
      if (!shown.trim() && !imagesOf(r).length) continue;
      end();
      start(at, false);
      const ev = { type: 'userMessage', text: shown, at, messageId: r.uuid || undefined };
      const images = imagesOf(r);
      if (images.length) ev.attachments = images;
      out.push(ev);
      continue;
    }
    const content = contentOf(r);
    if (!Array.isArray(content)) continue;
    if (!open) start(at, true);
    if (r.type === 'assistant') {
      const model = r.message && typeof r.message.model === 'string' ? r.message.model : '';
      if (model && !open.modelId) open.modelId = `${PROVIDER}/${model}`;
      if (typeof r.effort === 'string' && r.effort && !open.effort) open.effort = r.effort;
      if (r.message && r.message.usage) lastUsage = r.message.usage;
      for (const b of content) {
        if (!b) continue;
        if (b.type === 'text' && b.text) out.push({ type: 'text', delta: String(b.text), at });
        else if (b.type === 'thinking' && b.thinking) out.push({ type: 'reasoning', delta: String(b.thinking), at });
        else if (b.type === 'tool_use') out.push({ type: 'toolCall', id: String(b.id), name: String(b.name), input: b.input || {}, at });
      }
    } else {
      for (const b of content) {
        if (b && b.type === 'tool_result') {
          out.push({ type: 'toolResult', id: String(b.tool_use_id || ''), content: resultText(b.content), isError: b.is_error === true, at });
        }
      }
    }
  }
  end();
  if (lastUsage) out.push({ type: 'usage', ...usageOf(lastUsage) });
  if (custom || title) out.push({ type: 'title', title: custom || title });
  return out;
}

/* The messages the user typed in a transcript, first to last: [{ messageId, text, at }]. */
function userMessagesOf(file) {
  return historyOf(file).filter((e) => e.type === 'userMessage').map((e) => ({ messageId: e.messageId || '', text: e.text, at: e.at }));
}

/*
 * Gives a conversation that no process has open the title `title`, as Claude Code's own rename does: a custom-title
 * record at the end of its transcript, on a line of its own.
 */
function appendTitle(file, sessionId, title) {
  let fd;
  try {
    fd = fs.openSync(file, 'r+');
    const size = fs.fstatSync(fd).size;
    let lead = '';
    if (size > 0) {
      const b = Buffer.alloc(1);
      fs.readSync(fd, b, 0, 1, size - 1);
      if (b[0] !== 0x0a) lead = '\n';
    }
    fs.writeSync(fd, lead + JSON.stringify({ type: 'custom-title', customTitle: title, sessionId }) + '\n', size);
    return true;
  } catch (_) {
    return false;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

/* Deletes a conversation's transcript and the folder beside it that holds its subagents' and tools' files. */
function removeTranscript(file) {
  fs.rmSync(file, { force: true });
  const dir = file.replace(/\.jsonl$/, '');
  if (dir !== file && SESSION_ID.test(path.basename(dir))) fs.rmSync(dir, { recursive: true, force: true });
}

/*
 * The process that has `sessionId` open now, { pid, kind, entrypoint }, or null. `alive(pid)` says whether a process
 * runs; `ownPids` are the processes started here, which do not count.
 */
function openElsewhere(sessionId, { env = process.env, alive = isAlive, ownPids = [] } = {}) {
  const dir = path.join(claudeDir(env), 'sessions');
  let names;
  try { names = fs.readdirSync(dir); } catch (_) { return null; }
  for (const n of names) {
    if (!/^\d+\.json$/.test(n)) continue;
    const rec = parse((() => { try { return fs.readFileSync(path.join(dir, n), 'utf8'); } catch (_) { return ''; } })());
    if (!rec || rec.sessionId !== sessionId) continue;
    const pid = Number(rec.pid || n.slice(0, -5));
    if (!pid || ownPids.includes(pid) || !alive(pid)) continue;
    return { pid, kind: String(rec.kind || ''), entrypoint: String(rec.entrypoint || '') };
  }
  return null;
}

function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === 'EPERM'; }
}

module.exports = { SESSION_ID, claudeDir, homeOf, projectsDir, projectName, projectFolders, transcriptOf, summarize, list, recentTranscripts, historyOf, userMessagesOf, shownText, appendTitle, removeTranscript, openElsewhere, isAlive };
