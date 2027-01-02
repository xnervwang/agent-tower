// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of an OpenCode page's Export session (media/session-export.js), opened as a Claude Code page's is
 * (src/host/claude-extras.js): /export, which the page's command menu runs for its Export session, writes the whole
 * conversation as OpenCode's own export does, from every turn of it (the chat panel's wholeItems(), the turns the page
 * no longer keeps too), only when the user asks for it, and hands the page the text ('sessionExportOpen' { name, text,
 * partial }, `name` the words typed after /export, `partial` when the turns before some point could not be read). The
 * dialog's Copy to clipboard ('sessionExportCopy' { seq, text }) and Save to
 * file ('sessionExportSave' { seq, text, typed: false }) are answered with 'sessionExportDone' { seq, op, ok, error?,
 * cancelled? }: Save to file asks where with VS Code's save dialog, starting in the conversation's folder with its title
 * as the file's name, and `cancelled` says the user closed that dialog. /export <file> saves at once
 * ('sessionExportSave' { seq, text, typed: true, name }): <file> in the conversation's folder, `.md` added when it has no
 * extension, asking first before it replaces a file; the page's note says how that went.
 *
 * deps: vscode, post(message) to the page, folder() the conversation's folder ('' for none), title() its title,
 * wholeItems() Promise of { items, whole }, the view's items from every turn of the conversation, note(text, level) a
 * line in the page's note, level 'success' for a conversation saved, log(line).
 */
const os = require('os');
const path = require('path');
const { exportPath } = require('./transcript');
const { exportMarkdown } = require('../../media/session-export.js');

/* The most text a page's export may hand over. */
const EXPORT_MAX = 64 * 1024 * 1024;
const NAME_MAX = 1000;

const messageOf = (e) => String((e && e.message) || e || 'failed').split('\n')[0];
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
/* The file's name Save to file offers: the conversation's title without the characters a file's name cannot hold. */
function fileNameOf(title) {
  const t = String(title || '').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  return `${t || 'conversation'}.md`;
}

function createSessionExport(deps) {
  const { vscode } = deps;
  const post = (m) => { try { deps.post(m); } catch (_) { /* the page is gone */ } };
  const note = (t, level) => { try { deps.note(t, level); } catch (_) { /* the page is gone */ } };
  const log = (l) => { try { if (deps.log) deps.log(l); } catch (_) { /* no log */ } };
  const folder = () => { try { return String(deps.folder() || ''); } catch (_) { return ''; } };

  async function write(target, text) {
    await vscode.workspace.fs.writeFile(vscode.Uri.file(target), Buffer.from(text, 'utf8'));
  }
  /* Where Save to file writes: the file the save dialog names, or '' when it was closed. */
  async function pickTarget() {
    const name = fileNameOf(typeof deps.title === 'function' ? deps.title() : '');
    const picked = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(path.join(folder() || os.homedir(), name)), filters: { Markdown: ['md'] } });
    return picked ? picked.fsPath : '';
  }
  /* Where /export <file> writes, once a file there may be replaced: '' when there is no such file to write or the user
     keeps the one there. */
  async function typedTarget(name) {
    const target = exportPath(name, folder());
    if (!target) return '';
    let there = false;
    try { await vscode.workspace.fs.stat(vscode.Uri.file(target)); there = true; } catch (_) { there = false; }
    if (!there) return target;
    const ok = await vscode.window.showWarningMessage(`${path.basename(target)} already exists. Replace it?`, { modal: true }, 'Replace');
    return ok === 'Replace' ? target : '';
  }
  async function save(msg) {
    const text = str(msg.text, EXPORT_MAX);
    if (msg.typed === true) {
      const target = await typedTarget(str(msg.name, NAME_MAX));
      if (!target) return { cancelled: true };
      await write(target, text);
      note(`Saved this conversation to ${target}.`, 'success');
      return {};
    }
    const target = await pickTarget();
    if (!target) return { cancelled: true };
    await write(target, text);
    note(`Saved this conversation to ${target}.`, 'success');
    return {};
  }
  function answer(op, msg) {
    const seq = Number(msg.seq) || 0;
    const run = op === 'copy' ? () => Promise.resolve(vscode.env.clipboard.writeText(str(msg.text, EXPORT_MAX))).then(() => ({})) : () => save(msg);
    Promise.resolve().then(run).then((r) => {
      post({ type: 'sessionExportDone', seq, op, ok: !r.cancelled, ...(r.cancelled ? { cancelled: true } : {}) });
    }, (e) => {
      log(`the session's export (${op}) failed: ${messageOf(e)}`);
      if (op === 'save' && msg.typed === true) note(`Couldn’t export the session: ${messageOf(e)}`);
      post({ type: 'sessionExportDone', seq, op, ok: false, error: { message: messageOf(e) } });
    });
  }
  /* The whole conversation as OpenCode's export writes it: { text, partial }. */
  async function wholeText() {
    const w = typeof deps.wholeItems === 'function' ? await deps.wholeItems() : { items: [], whole: false };
    const title = typeof deps.title === 'function' ? String(deps.title() || '') : '';
    return { text: exportMarkdown(w.items, { title }), partial: w.whole !== true };
  }
  return {
    /* /export [file]: the text of the whole conversation, which the page then opens its dialog with or, with a file,
       saves at once. */
    open(words) {
      const name = typeof words === 'string' ? words.trim().slice(0, NAME_MAX) : '';
      return wholeText().then(({ text, partial }) => { post({ type: 'sessionExportOpen', name, text, partial }); return true; }, (e) => {
        log(`the session's export failed: ${messageOf(e)}`);
        note(`Couldn’t export the session: ${messageOf(e)}`);
        return false;
      });
    },
    /* The page's answers; true for one of this part's. */
    onMessage(msg) {
      if (!msg || typeof msg !== 'object') return false;
      if (msg.type === 'sessionExportCopy') { answer('copy', msg); return true; }
      if (msg.type === 'sessionExportSave') { answer('save', msg); return true; }
      return false;
    },
  };
}

module.exports = { createSessionExport, fileNameOf, EXPORT_MAX };
