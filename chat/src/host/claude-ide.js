// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * This window's answers to the Claude Code engine's editor requests (src/engines/claude/ide-tools.js), for the
 * conversations it shows in a chat tab: the problems VS Code shows, from vscode.languages.getDiagnostics. A request for
 * a conversation this window does not show is left to the window that shows it.
 *
 * The engine may run in the conversation host, whose events reach a window once the host has said which ones its
 * engines have; until then this looks for onEditorRequest again every few seconds.
 */
const SEVERITIES = ['Error', 'Warning', 'Information', 'Hint'];
const RETRY_MS = 2000;

/* The diagnostics of `input.uri` (a URI or a path), or of every file that has some, as ide-tools.js takes them. */
function diagnosticsOf(vscode, input = {}) {
  const uriOf = (u) => (/^[a-z][\w+.-]*:/i.test(u) && !/^[a-z]:[\\/]/i.test(u) ? vscode.Uri.parse(u) : vscode.Uri.file(u));
  const pairs = input.uri ? [[uriOf(input.uri), vscode.languages.getDiagnostics(uriOf(input.uri))]] : vscode.languages.getDiagnostics();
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

/* engine() gives the Claude Code engine or null; shows(id) whether a chat tab of this window shows conversation `id`;
   retryMs, for the checks, how often to look for the engine again. */
function answerEditorRequests({ vscode, engine, shows, log = () => {}, retryMs = RETRY_MS }) {
  let sub = null;
  let timer = null;
  const attach = () => {
    let e = null;
    try { e = engine(); } catch (_) { e = null; }
    if (!e || typeof e.onEditorRequest !== 'function') return false;
    sub = e.onEditorRequest((req) => {
      if (!req || !shows(req.sessionId)) return;
      let answer;
      try {
        answer = req.tool === 'getDiagnostics' ? { diagnostics: diagnosticsOf(vscode, req.input || {}) } : { error: `This window has no ${req.tool} tool.` };
      } catch (err) {
        answer = { error: `The editor's problems could not be read: ${(err && err.message) || err}` };
      }
      Promise.resolve().then(() => e.answerEditor(req.id, answer)).catch((err) => log(`an editor request could not be answered: ${(err && err.message) || err}`));
    });
    return true;
  };
  if (!attach()) {
    timer = setInterval(() => { if (attach()) { clearInterval(timer); timer = null; } }, retryMs);
    if (timer.unref) timer.unref();
  }
  return { dispose() { if (timer) clearInterval(timer); if (sub && typeof sub.dispose === 'function') sub.dispose(); } };
}

module.exports = { answerEditorRequests, diagnosticsOf };
