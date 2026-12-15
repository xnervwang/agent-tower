// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * This window's answers to the Claude Code engine's editor requests (src/engines/claude/ide-tools.js), for the
 * conversations it shows in a chat tab:
 *
 *   getDiagnostics     the problems VS Code shows, from vscode.languages.getDiagnostics
 *   awaitDiagnostics   the problems of a file just edited, once the editor has looked at it again, waited for as
 *                      Claude Code's panel waits: at least 750 ms, then 150 ms after each update of the file's problems
 *                      that brings nothing new, at most 1.5 s for a file in a visible editor and 1 s for another. A file
 *                      no editor or tab shows, of a kind whose problems the editor did not update the last time here,
 *                      is not waited for while it has none.
 *   executeCode        Python in the Jupyter kernel of the notebook in front, as Claude Code's panel runs it: the code
 *                      goes into a new raw cell at the end, shown in the middle of the notebook, and "Claude Code
 *                      Execution" asks Execute or Cancel. Execute makes the cell Python and runs it, and the answer has
 *                      its text, image and error output; on Cancel, or when the request is withdrawn, the cell is
 *                      removed unless the user has edited it. The request is taken at once ({ taken: true }), so the
 *                      engine waits for the user however long it takes.
 *   withdraw           the request is no longer waited for: its question is closed.
 *
 * A request for a conversation this window does not show is left to the window that shows it.
 *
 * The engine may run in the conversation host, whose events reach a window once the host has said which ones its
 * engines have; until then this looks for onEditorRequest again every few seconds.
 */
const crypto = require('crypto');
const path = require('path');
const { newDiagnostics, capContent } = require('../../../src/engines/claude/ide-tools');

const SEVERITIES = ['Error', 'Warning', 'Information', 'Hint'];
const RETRY_MS = 2000;
/* How long the problems of an edited file are waited for (see above). */
const WAIT = Object.freeze({ first: 750, quiet: 150, shown: 1500, hidden: 1000 });
const MAX_KINDS = 200;
const JUPYTER = 'ms-toolsai.jupyter';
const ERROR_MIME = 'application/vnd.code.notebook.error';
const PNG = 'image/png';

const uriOf = (vscode, u) => (/^[a-z][\w+.-]*:/i.test(u) && !/^[a-z]:[\\/]/i.test(u) ? vscode.Uri.parse(u) : vscode.Uri.file(u));

/* The diagnostics of `input.uri` (a URI or a path), or of every file that has some, as ide-tools.js takes them. */
function diagnosticsOf(vscode, input = {}) {
  const pairs = input.uri ? [[uriOf(vscode, input.uri), vscode.languages.getDiagnostics(uriOf(vscode, input.uri))]] : vscode.languages.getDiagnostics();
  const docs = new Map(vscode.workspace.textDocuments.map((d) => [d.uri.toString(), d]));
  const at = (p) => ({ line: p.line, character: p.character });
  return pairs.map(([uri, list]) => {
    const doc = docs.get(uri.toString());
    return {
      uri: uri.toString(true),
      ...(doc ? { linesInFile: doc.lineCount } : {}),
      diagnostics: list.map((d) => ({
        message: d.message, severity: SEVERITIES[d.severity] || 'Error', range: { start: at(d.range.start), end: at(d.range.end) },
        ...(d.source ? { source: d.source } : {}),
        ...(d.code !== undefined && d.code !== null ? { code: typeof d.code === 'object' ? d.code.value : d.code } : {}),
      })),
    };
  });
}

const empty = (files) => files.every((f) => !f || !Array.isArray(f.diagnostics) || !f.diagnostics.length);

/*
 * Waits for the editor to show the problems of `input.uri` after an edit, as described above, then resolves to
 * { stop } ('update', 'quiet', 'no-update', 'cap' or 'skipped'). `kinds` keeps the kinds of file whose problems the
 * editor did not update while it was waited for; setTimer and clearTimer for the checks.
 */
function awaitDiagnostics(vscode, input, { kinds = new Set(), setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now } = {}) {
  const uri = uriOf(vscode, input.uri);
  const key = uri.toString();
  const baseline = Array.isArray(input.baseline) ? input.baseline : [];
  const read = () => diagnosticsOf(vscode, { uri: input.uri });
  const shown = (vscode.window.visibleTextEditors || []).some((e) => e.document.uri.toString() === key);
  const inTab = () => {
    try {
      return (vscode.window.tabGroups.all || []).some((g) => (g.tabs || []).some((t) => t.input && Object.values(t.input).some((v) => v && typeof v.toString === 'function' && v.toString() === key)));
    } catch (_) { return false; }
  };
  let kind = '';
  if (!shown && !inTab()) {
    const folder = vscode.workspace.getWorkspaceFolder ? vscode.workspace.getWorkspaceFolder(uri) : null;
    const lower = uri.path.toLowerCase();
    kind = JSON.stringify([folder ? folder.uri.toString() : '', path.posix.extname(lower) || path.posix.basename(lower),
      (vscode.workspace.textDocuments || []).some((d) => d.uri.toString() === key)]);
  }
  if (kind && kinds.has(kind) && empty(baseline) && empty(read())) return Promise.resolve({ stop: 'skipped' });
  return new Promise((resolve) => {
    const until = now() + WAIT.first;
    let updated = false, timer = null, cap = null, sub = null, over = false;
    const finish = (stop) => {
      if (over) return;
      over = true;
      clearTimer(timer); clearTimer(cap);
      if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } }
      if (kind) {
        if (updated) kinds.delete(kind); else kinds.add(kind);
        while (kinds.size > MAX_KINDS) kinds.delete(kinds.values().next().value);
      }
      resolve({ stop });
    };
    const wait = (ms) => { clearTimer(timer); timer = setTimer(() => finish(updated ? 'quiet' : 'no-update'), ms); };
    sub = vscode.languages.onDidChangeDiagnostics((e) => {
      if (!e || !Array.isArray(e.uris) || !e.uris.some((u) => u.toString() === key)) return;
      updated = true;
      const left = until - now();
      if (!newDiagnostics(baseline, read()).length || left > 0) wait(Math.max(WAIT.quiet, left));
      else finish('update');
    });
    cap = setTimer(() => finish('cap'), shown ? WAIT.shown : WAIT.hidden);
    wait(WAIT.first);
  });
}

/* A cell's text as Claude Code's panel compares it, so that only an edit by the user keeps an unapproved cell. */
const textOf = (cell) => cell.document.getText().split('\n').map((l) => l.trimEnd()).join('\n').trimEnd();

/* Whether the user chose Execute; `token` closes the question when the request is withdrawn. */
async function approve(vscode, token) {
  if (token && token.isCancellationRequested) return false;
  const picked = await vscode.window.showQuickPick([{ label: 'Execute', description: 'Run the code in the notebook' }, { label: 'Cancel', description: 'Do not execute the code' }],
    { title: 'Claude Code Execution', placeHolder: 'Choose whether to execute the code', ignoreFocusOut: true }, token);
  return !!picked && picked.label === 'Execute';
}

/*
 * Runs `code` as described above and resolves to the answer: { content } of MCP items. What stops it is said in a text
 * item, as Claude Code's panel says it, so that the model asks the user how to go on. `removals` is { current } of the
 * window, the removal of unapproved cells, one after another; `jupyter()` resolves to the Jupyter extension's API.
 */
async function executeCode(vscode, code, { token, removals, jupyter, log = () => {} }) {
  const said = (t) => ({ content: [{ type: 'text', text: t }] });
  const ed = vscode.window.activeNotebookEditor;
  if (!ed) return said('No active notebook editor found.');
  let api;
  try { api = await jupyter(); } catch (_) { return said('The Jupyter extension could not be asked for the notebook\'s kernel: it is not installed or did not start.'); }
  const kernel = api && api.kernels && typeof api.kernels.getKernel === 'function' ? await api.kernels.getKernel(ed.notebook.uri) : null;
  if (!kernel) return said('No kernel found for the active notebook. Please connect to a kernel.');
  if (kernel.language !== 'python') return said(`Kernel language is ${kernel.language}, not python.`);
  const out = { content: [] };
  let unapproved = null, asked = '';
  try {
    const id = crypto.randomUUID().slice(0, 8);
    const data = new vscode.NotebookCellData(vscode.NotebookCellKind.Code, code, 'raw');
    data.metadata = { id };
    const add = new vscode.WorkspaceEdit();
    add.set(ed.notebook.uri, [vscode.NotebookEdit.insertCells(ed.notebook.cellCount, [data])]);
    await vscode.workspace.applyEdit(add);
    const cell = ed.notebook.getCells().find((c) => c.metadata && c.metadata.id === id);
    if (!cell) return said('No cell found in the notebook.');
    unapproved = cell;
    asked = textOf(cell);
    const gone = () => cell.index < 0 || cell.notebook.isClosed;
    const edited = () => (gone() || textOf(cell) === asked ? '' : ' The cell was edited, so it was left in the notebook as a raw cell.');
    ed.revealRange(new vscode.NotebookRange(cell.index, cell.index + 1), vscode.NotebookEditorRevealType.InCenter);
    if (!await approve(vscode, token)) return said(`Code execution cancelled by user.${edited()} Ask the user how they would like to proceed.`);
    await removals.current;
    if (!gone()) {
      try { await vscode.languages.setTextDocumentLanguage(cell.document, 'python'); } catch (_) {
        return said(`The editor could not set the cell to Python, so the code was not run.${edited()} Ask the user how they would like to proceed.`);
      }
    }
    if (gone()) return said('The user deleted the cell or closed the notebook, so the code was not run. Ask the user how they would like to proceed.');
    unapproved = null;
    await vscode.commands.executeCommand('notebook.cell.execute', { ranges: [{ start: cell.index, end: cell.index + 1 }], document: ed.notebook.uri });
    const decoder = new TextDecoder();
    for (const o of cell.outputs || []) {
      for (const item of o.items || []) {
        if (item.mime === ERROR_MIME) {
          let e = {};
          try { e = JSON.parse(decoder.decode(item.data)) || {}; } catch (_) { e = {}; }
          out.content.push({ type: 'text', text: `Error: ${e.name}: ${e.message}\n${e.stack}` });
        } else if (item.mime === PNG) out.content.push({ type: 'image', data: Buffer.from(item.data).toString('base64'), mimeType: PNG });
        else out.content.push({ type: 'text', text: decoder.decode(item.data) });
      }
    }
  } catch (err) {
    log(`notebook code did not run: ${(err && err.message) || err}`);
    out.content.push({ type: 'text', text: 'The editor reported an error, so the code may not have run. Ask the user how they would like to proceed.' });
  } finally {
    if (unapproved) {
      const cell = unapproved;
      removals.current = removals.current.then(() => removeUnapproved(vscode, cell, asked, log));
      await removals.current;
    }
  }
  return { content: capContent(out.content) };
}

/* Removes a cell the user did not approve, unless it has gone or the user edited it. */
async function removeUnapproved(vscode, cell, asked, log) {
  if (cell.index < 0 || cell.notebook.isClosed || textOf(cell) !== asked) return;
  try {
    const e = new vscode.WorkspaceEdit();
    e.set(cell.notebook.uri, [vscode.NotebookEdit.deleteCells(new vscode.NotebookRange(cell.index, cell.index + 1))]);
    await vscode.workspace.applyEdit(e);
  } catch (err) { log(`the unapproved code cell could not be removed: ${(err && err.message) || err}`); }
  if (cell.index >= 0) log('the unapproved code cell is still in the notebook; it can be deleted by hand');
}

/* engine() gives the Claude Code engine or null; shows(id) whether a chat tab of this window shows conversation `id`;
   retryMs, for the checks, how often to look for the engine again; wait, for the checks, awaitDiagnostics' options. */
function answerEditorRequests({ vscode, engine, shows, log = () => {}, retryMs = RETRY_MS, wait = {} }) {
  let sub = null;
  let timer = null;
  const kinds = new Set();
  const removals = { current: Promise.resolve() };
  /* The questions of executeCode requests still open, by request id, to close when one is withdrawn. */
  const asking = new Map();
  let api = null;
  const jupyter = () => {
    if (!api) {
      const ext = vscode.extensions.getExtension(JUPYTER);
      if (!ext) return Promise.reject(new Error('The Jupyter extension is not installed.'));
      api = Promise.resolve(ext.isActive ? ext.exports : ext.activate()).then((x) => x || ext.exports);
      api.catch(() => { api = null; });
    }
    return api;
  };
  const problems = async (fn) => { try { return { diagnostics: await fn() }; } catch (err) { return { error: `The editor's problems could not be read: ${(err && err.message) || err}` }; } };
  const answer = async (req) => {
    switch (req.tool) {
      case 'getDiagnostics': return problems(() => diagnosticsOf(vscode, req.input || {}));
      case 'awaitDiagnostics': {
        const input = req.input || {};
        if (typeof input.uri !== 'string' || !input.uri) return { error: 'No file was named.' };
        return problems(async () => { await awaitDiagnostics(vscode, input, { kinds, ...wait }); return diagnosticsOf(vscode, { uri: input.uri }); });
      }
      case 'executeCode': {
        const code = req.input && typeof req.input.code === 'string' ? req.input.code : '';
        const source = new vscode.CancellationTokenSource();
        asking.set(req.id, source);
        try { return await executeCode(vscode, code, { token: source.token, removals, jupyter, log }); } finally { asking.delete(req.id); try { source.dispose(); } catch (_) { /* gone */ } }
      }
      default: return { error: `This window has no ${req.tool} tool.` };
    }
  };
  const attach = () => {
    let e = null;
    try { e = engine(); } catch (_) { e = null; }
    if (!e || typeof e.onEditorRequest !== 'function') return false;
    const send = (id, a) => Promise.resolve().then(() => e.answerEditor(id, a)).catch((err) => log(`an editor request could not be answered: ${(err && err.message) || err}`));
    sub = e.onEditorRequest((req) => {
      if (!req || !shows(req.sessionId)) return;
      if (req.tool === 'withdraw') { const s = asking.get(req.id); if (s) s.cancel(); return; }
      if (req.tool === 'executeCode') send(req.id, { taken: true });
      Promise.resolve().then(() => answer(req)).then((a) => send(req.id, a), (err) => send(req.id, { error: `The editor could not answer: ${(err && err.message) || err}` }));
    });
    return true;
  };
  if (!attach()) {
    timer = setInterval(() => { if (attach()) { clearInterval(timer); timer = null; } }, retryMs);
    if (timer.unref) timer.unref();
  }
  return { dispose() { if (timer) clearInterval(timer); if (sub && typeof sub.dispose === 'function') sub.dispose(); for (const s of asking.values()) { try { s.cancel(); } catch (_) { /* gone */ } } } };
}

module.exports = { answerEditorRequests, diagnosticsOf, awaitDiagnostics, executeCode };
