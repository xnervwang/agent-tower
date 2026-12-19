// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's Export session, opened as a Claude Code page's is (claude-export.js): the command menu's Export
 * session and /export open the dialog "Export session · Markdown, N characters" with Copy to clipboard and Save to file,
 * in the look of a Claude Code page's dialog, and /export <file> saves at once. The text is the conversation as
 * OpenCode's own export writes a session (exportMarkdown), made from the page's rows when the user asks for it, so that
 * everything the page shows is in it, in the page's order: each message of yours under "## User" with the files and
 * pictures that went with it, each of the agent's under "## Assistant" with its thinking, its calls with their input and
 * what they gave or the error they ended in, and the requests, questions, errors and other lines the page drew among
 * them. The host's side is chat/src/host/session-export.js. The page loads it as window.SessionExport; chat.js creates
 * it for an OpenCode page only.
 *
 * Messages in:  sessionExportOpen { name } (`name` the words typed after /export); sessionExportDone { seq, op, ok,
 *               error?, cancelled? }.
 * Messages out: sessionExportCopy { seq, text }; sessionExportSave { seq, text, typed: false } from the dialog, and
 *               { seq, text, typed: true, name } for /export <name>.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory();
  if (node) module.exports = api;
  else root.SessionExport = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* ---------- the text, as OpenCode's own export writes a session ---------- */

  /* What a request's and a question's row says of the answer, as the page words it (chat.js DECISION_WORDS). */
  const DECISIONS = Object.freeze({
    allowOnce: 'Allowed once',
    allowSession: 'Allowed in this project',
    deny: 'Denied',
    cancelled: 'The turn ended before an answer',
    answered: 'Answered',
    dismissed: 'Dismissed',
  });
  /* How a call that did not end with a result ended. */
  const ENDS = Object.freeze({ declined: 'Declined', interrupted: 'Interrupted', aborted: 'Stopped' });
  const RULE = '---';

  const lf = (s) => String(s == null ? '' : s).replace(/\r\n?/g, '\n');
  const oneLine = (s) => lf(s).replace(/\s+/g, ' ').trim();
  /* A fenced block of `body`, its fence longer than any run of backticks in it. */
  function fence(lang, body) {
    let n = 0;
    for (const m of lf(body).matchAll(/`+/g)) n = Math.max(n, m[0].length);
    const f = '`'.repeat(Math.max(3, n + 1));
    return `${f}${lang}\n${lf(body).replace(/\n+$/, '')}\n${f}`;
  }
  const code = (s) => {
    const t = oneLine(s);
    let n = 0;
    for (const m of t.matchAll(/`+/g)) n = Math.max(n, m[0].length);
    const f = '`'.repeat(n + 1);
    return n ? `${f} ${t} ${f}` : `${f}${t}${f}`;
  };
  /* A call's input as OpenCode writes it, its JSON laid out with two spaces; input that is not JSON as it is. */
  function inputBlock(raw) {
    if (raw == null || raw === '') return '';
    if (typeof raw === 'object') { try { return fence('json', JSON.stringify(raw, null, 2)); } catch (_) { return ''; } }
    const s = String(raw);
    try {
      const v = JSON.parse(s);
      if (v && typeof v === 'object' && !Object.keys(v).length) return '';
      return fence('json', JSON.stringify(v, null, 2));
    } catch (_) { return s.trim() ? fence('', s) : ''; }
  }

  /* What went with a message of yours: each picture, file, selection or paste on a line of its own. */
  function attachmentLines(list) {
    const out = [];
    for (const a of Array.isArray(list) ? list : []) {
      if (!a || typeof a !== 'object') continue;
      const name = oneLine(a.name || a.kind || 'attachment');
      const where = typeof a.path === 'string' && a.path && a.path !== a.name ? ` (${code(a.path)})` : '';
      const lines = a.kind === 'selection' && Number.isInteger(a.startLine)
        ? ` lines ${a.startLine}${Number.isInteger(a.endLine) && a.endLine !== a.startLine ? `–${a.endLine}` : ''}` : '';
      const kind = { image: 'Image', document: 'File', file: 'File', selection: 'Selection', paste: 'Pasted text' }[a.kind] || 'Attachment';
      out.push(`- ${kind}: ${code(name)}${where}${lines}`);
    }
    return out.length ? `**Attachments:**\n\n${out.join('\n')}` : '';
  }

  /* A call as OpenCode writes a tool part: "**Tool: name**", its input, then what it gave or the error it ended in. A
     call that ended without either says how it ended; one still running says so. */
  function callPart(it) {
    const parts = [`**Tool: ${oneLine(it.name || 'tool')}**`];
    const input = inputBlock(it.input);
    if (input) parts.push(`**Input:**\n${input}`);
    const result = lf(it.result || '').replace(/\n+$/, '');
    if (it.state === 'error') parts.push(`**Error:**\n${fence('', result || 'Error')}`);
    else if (result) parts.push(`**Output:**\n${fence('', result)}`);
    const end = ENDS[it.outcome] || (it.state === 'aborted' ? ENDS.aborted : it.state === 'running' ? 'Running…' : '');
    if (end) parts.push(`_${end}${typeof it.reason === 'string' && it.reason.trim() ? `: ${oneLine(it.reason)}` : ''}_`);
    if (Array.isArray(it.todos) && it.todos.length) {
      parts.push(it.todos.map((t) => `- [${t && (t.status === 'completed' || t.done === true) ? 'x' : ' '}] ${oneLine((t && (t.content || t.text)) || '')}`).join('\n'));
    }
    return parts.join('\n\n');
  }
  /* A request's row: what it asked to do and the answer. */
  function requestPart(it, words) {
    const r = it.request && typeof it.request === 'object' ? it.request : {};
    const what = oneLine(r.summary || r.title || r.command || r.path || r.tool || 'Permission');
    const tool = oneLine(r.tool || '');
    const said = words[it.decision] || (it.decision ? oneLine(it.decision) : 'Waiting for an answer');
    return `**Permission${tool ? `: ${tool}` : ''}** — ${what}\n\n_${said}_`;
  }
  /* A question's row: what it asked and the answer given. */
  function questionPart(it, words) {
    const out = [`**Question:** ${lf(it.message || '').trim()}`];
    const answer = it.answer && typeof it.answer === 'object' ? Object.entries(it.answer).map(([k, v]) => `- ${oneLine(k)}: ${oneLine(Array.isArray(v) ? v.join(', ') : typeof v === 'object' && v ? JSON.stringify(v) : v)}`) : [];
    if (answer.length) out.push(answer.join('\n'));
    out.push(`_${words[it.decision] || (it.decision ? oneLine(it.decision) : 'Waiting for an answer')}_`);
    return out.join('\n\n');
  }
  /* Who sent a message that is not yours: a subagent, another conversation, a scheduled prompt. */
  function fromLine(it) {
    const s = it.sender && typeof it.sender === 'object' ? it.sender : null;
    if (s) return `_Message from ${oneLine(s.title || s.name || s.kind || 'another conversation')}_`;
    if (it.wakeup === true) return '_Scheduled prompt_';
    return '';
  }

  /*
   * The conversation as OpenCode's own export writes a session, from the page's rows `items` (chat/src/ui/view-model.js)
   * in their order: "# <title>", then each message under "## User" or "## Assistant" with a rule after it. A message of
   * the agent's is one reply (its `replyId`); what the page drew between replies (a request, an error) goes with the reply
   * before it. Your messages carry their attachments; the agent's carry its thinking ("_Thinking:_"), its words and its
   * calls ("**Tool: name**" with "**Input:**" and "**Output:**" or "**Error:**"), and the page's requests, questions,
   * errors and other lines. What the page does not draw (`hidden`, a `quiet` text) is left out. `words` names the
   * answers of requests and questions (DECISIONS by default). '' for a conversation with nothing in it.
   */
  function exportMarkdown(items, { title = '', words = DECISIONS } = {}) {
    const sections = [];
    let cur = null;
    const open = (role, reply) => { cur = { role, reply: reply || '', parts: [] }; sections.push(cur); };
    const agentPart = (it, part) => {
      if (!part) return;
      const reply = typeof it.replyId === 'string' ? it.replyId : '';
      if (!cur || cur.role !== 'assistant' || (reply && cur.reply && reply !== cur.reply)) open('assistant', reply);
      else if (reply && !cur.reply) cur.reply = reply;
      cur.parts.push(part);
    };
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || typeof it !== 'object' || it.hidden === true) continue;
      switch (it.kind) {
        case 'user': {
          const text = lf(it.text || '').trim();
          const files = attachmentLines(it.attachments);
          if (!text && !files) break;
          open('user', '');
          const from = fromLine(it);
          if (from) cur.parts.push(from);
          if (text) cur.parts.push(text);
          if (files) cur.parts.push(files);
          cur = null;
          break;
        }
        case 'text':
          if (it.quiet !== true && lf(it.text || '').trim()) agentPart(it, lf(it.text).trim());
          break;
        case 'reasoning':
          if (lf(it.text || '').trim()) agentPart(it, `_Thinking:_\n\n${lf(it.text).trim()}`);
          break;
        case 'tool':
          agentPart(it, callPart(it));
          break;
        case 'permission':
          agentPart(it, requestPart(it, words));
          break;
        case 'question':
          agentPart(it, questionPart(it, words));
          break;
        case 'notice':
          if (lf(it.text || '').trim()) agentPart(it, it.level === 'error' ? `**Error:**\n${fence('', it.text)}` : `_${oneLine(it.text)}_`);
          break;
        case 'aside':
          if (lf(it.text || '').trim()) agentPart(it, `_${oneLine(it.label || 'Note')}_\n\n${lf(it.text).trim()}`);
          break;
        case 'subagent':
          agentPart(it, `**Subagent:** ${oneLine(it.title || 'subagent')}`);
          break;
        case 'compaction':
          agentPart(it, '_Conversation compacted_');
          break;
        case 'other': {
          const t = oneLine(it.title || it.text || '');
          if (t) agentPart(it, `_${t}_`);
          break;
        }
        default:
          break;
      }
    }
    const body = sections.filter((s) => s.parts.length).map((s) => `## ${s.role === 'user' ? 'User' : 'Assistant'}\n\n${s.parts.join('\n\n')}\n\n${RULE}\n`);
    if (!body.length) return '';
    const head = oneLine(title) || 'Conversation';
    return `# ${head}\n\n${RULE}\n\n${body.join('\n')}`;
  }

  /* ---------- the dialog ---------- */

  /* What the dialog says, as a Claude Code page's Export session words it, the text being Markdown here. */
  const WORDS = Object.freeze({
    title: 'Export session',
    size: (n) => `Markdown, ${n.toLocaleString('en-US')} ${n === 1 ? 'character' : 'characters'}`,
    earlier: 'Earlier turns are left out.',
    copied: 'Copied to clipboard',
    copyFailed: 'Couldn’t copy to clipboard',
    saveFailed: (m) => `Couldn’t save the file: ${m}`,
    copy: 'Copy to clipboard',
    save: 'Save to file',
  });

  /* The check and the cross a Claude Code page's dialog draws (claude-signs.js), which the page loads on every page. */
  const signs = () => (typeof module === 'object' && module.exports ? require('./claude-signs.js')
    : typeof self !== 'undefined' && self.ClaudeSigns ? self.ClaudeSigns : null);
  const sign = (name, el) => { const S = signs(); return S ? S.sign(name) : el('span', '', name === 'check' ? '✓' : '×'); };

  /*
   * deps: api (postMessage), el(tag, cls, text), items() the page's rows in order, head() the conversation's head (its
   * `title`, and `earlier` while the page holds only the latest turns), words() the answers' words, input (the message
   * box, focused again when the dialog closes).
   */
  function create(deps) {
    const { el, api } = deps;
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* the page is going */ } };
    let dialog = null;
    let seq = 0;
    const onKey = (e) => {
      if (!dialog || e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    function close() {
      if (!dialog) return;
      dialog.cover.remove();
      dialog = null;
      document.removeEventListener('keydown', onKey, true);
      if (deps.input && typeof deps.input.focus === 'function') deps.input.focus();
    }
    function status(text, failed) {
      if (!dialog) return;
      dialog.status.replaceChildren(...(failed ? [] : [sign('check', el)]), text);
      dialog.status.className = `cl-export-status${failed ? ' warn' : ''}`;
      dialog.status.setAttribute('role', failed ? 'alert' : 'status');
      dialog.size.hidden = !failed;
    }
    function open(text) {
      close();
      const cover = el('div', 'cl-cover cl-export-cover');
      const box = el('div', 'cl-dialog-box cl-export-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', WORDS.title);
      box.tabIndex = -1;
      const top = el('div', 'cl-dialog-head');
      const x = el('button', 'cl-icon-btn');
      x.type = 'button';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(sign('close', el));
      x.addEventListener('click', close);
      top.append(el('h2', 'cl-dialog-title', WORDS.title), x);
      const lines = el('div', 'cl-export-lines');
      const size = el('p', 'cl-dialog-message cl-export-size', WORDS.size(text.length));
      const st = el('p', 'cl-export-status');
      st.setAttribute('role', 'status');
      lines.append(size, st);
      const h = typeof deps.head === 'function' ? deps.head() : null;
      if (h && h.earlier) lines.append(el('p', 'cl-help cl-export-earlier', WORDS.earlier));
      const actions = el('div', 'cl-export-actions');
      const copy = el('button', 'cl-action primary', WORDS.copy);
      copy.type = 'button';
      const save = el('button', 'cl-action', WORDS.save);
      save.type = 'button';
      actions.append(copy, save);
      box.append(top, lines, actions);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) close(); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      const d = { cover, box, size, status: st, text, saving: false, asked: new Map() };
      dialog = d;
      copy.addEventListener('click', () => {
        const n = ++seq;
        d.asked.set(n, 'copy');
        post({ type: 'sessionExportCopy', seq: n, text });
      });
      save.addEventListener('click', () => {
        if (d.saving) return;
        d.saving = true;
        const n = ++seq;
        d.asked.set(n, 'save');
        post({ type: 'sessionExportSave', seq: n, text, typed: false });
      });
      copy.focus();
    }
    function done(m) {
      const d = dialog;
      const op = d ? d.asked.get(Number(m.seq)) : '';
      if (!op) return;
      d.asked.delete(Number(m.seq));
      if (op === 'copy') { status(m.ok === true ? WORDS.copied : WORDS.copyFailed, m.ok !== true); return; }
      d.saving = false;
      if (m.ok === true) { close(); return; }
      /* The save dialog closed without a file: the dialog stays as it was. */
      if (m.cancelled === true) return;
      const why = String((m.error && m.error.message) || m.error || 'failed').split('\n')[0];
      status(WORDS.saveFailed(why), true);
    }
    const textNow = () => {
      const h = typeof deps.head === 'function' ? deps.head() : null;
      const words = typeof deps.words === 'function' ? deps.words() || DECISIONS : DECISIONS;
      return exportMarkdown(typeof deps.items === 'function' ? deps.items() : [], { title: h && typeof h.title === 'string' ? h.title : '', words });
    };
    return {
      handles: (type) => type === 'sessionExportOpen' || type === 'sessionExportDone',
      onMessage(m) {
        if (m.type === 'sessionExportDone') { done(m); return; }
        if (m.type !== 'sessionExportOpen') return;
        const text = textNow();
        const name = typeof m.name === 'string' ? m.name.trim() : '';
        if (name) post({ type: 'sessionExportSave', seq: ++seq, text, typed: true, name });
        else open(text);
      },
      /* The command menu's Export session opens the dialog at once, as on a Claude Code page, rather than putting
         /export in the box for words to follow. */
      opensAtOnce: (it) => !!it && it.page === true && it.name === 'export' && it.action === 'export-conversation',
      dialogOpen: () => !!dialog,
      close,
    };
  }

  return { exportMarkdown, attachmentLines, callPart, WORDS, DECISIONS, create };
}));
