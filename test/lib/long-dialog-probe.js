// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The modal dialogs of a test's VS Code stand-in (test/fake-vscode.js, or a test's own object), for the checks of the
 * dialogs whose words can be long (src/long-dialog.js): every modal message is recorded and answered with the next
 * answer a test scripted, and the documents opened from one are read through the provider the code registered, as
 * the user would read them.
 *
 *   probe(vscode)            installs it on `vscode`; gives { calls, docs, script(...answers), restore() }. `calls` are
 *                            { kind, message, detail, buttons }, `docs` { scheme, text } of each document shown. An
 *                            answer is a button's label, or undefined for Cancel or Escape; once the script is used
 *                            up every dialog is cancelled. Non-modal messages go to what was there before.
 *   lines(n, chars, word)    `n` numbered lines of about `chars` characters each, for a text no dialog can hold
 *   problems(call)           what of dialog `call` exceeds the limits of src/long-dialog.js, as lines; [] when none
 *   longAsked(eq, p, opts)   the checks every such dialog has to pass, in a test's eq(): its first dialog within the
 *                            limits with Show Details among its buttons, the document it opened holding opts.whole
 *                            (all of the strings in it) and read only, and the same dialog asked again after it.
 *                            opts { label, at } names the check and the index in p.calls of the first dialog.
 */
const path = require('path');

const L = require(path.join(__dirname, '..', '..', 'src', 'long-dialog.js'));

function probe(vscode) {
  const w = vscode.window;
  const ws = vscode.workspace;
  const calls = [];
  const docs = [];
  const providers = new Map();
  let answers = [];
  const saved = { showInformationMessage: w.showInformationMessage, showWarningMessage: w.showWarningMessage, showErrorMessage: w.showErrorMessage,
    showTextDocument: w.showTextDocument, openTextDocument: ws.openTextDocument, registerTextDocumentContentProvider: ws.registerTextDocumentContentProvider };
  const asker = (kind, before) => function asked(message, ...rest) {
    const o = rest[0] && typeof rest[0] === 'object' && !('title' in rest[0]) ? rest[0] : null;
    if (!o || o.modal !== true) return before.call(w, message, ...rest);
    const items = rest.slice(1);
    const buttons = items.map((b) => (typeof b === 'string' ? b : b && b.title));
    calls.push({ kind, message: String(message), detail: o.detail === undefined ? '' : String(o.detail), buttons });
    const want = answers.length ? answers.shift() : undefined;
    const at = want === undefined ? -1 : buttons.indexOf(want);
    return Promise.resolve(at < 0 ? undefined : items[at]);
  };
  w.showInformationMessage = asker('info', saved.showInformationMessage);
  w.showWarningMessage = asker('warning', saved.showWarningMessage);
  w.showErrorMessage = asker('error', saved.showErrorMessage);
  ws.registerTextDocumentContentProvider = (scheme, provider) => {
    providers.set(scheme, provider);
    return { dispose() { if (providers.get(scheme) === provider) providers.delete(scheme); } };
  };
  ws.openTextDocument = async (uri) => {
    const p = uri && providers.get(uri.scheme);
    if (!p) return saved.openTextDocument.call(ws, uri);
    const text = String(await p.provideTextDocumentContent(uri));
    return { uri, languageId: 'plaintext', isUntitled: false, getText: () => text };
  };
  w.showTextDocument = async (doc, opts) => {
    if (doc && doc.uri && providers.has(doc.uri.scheme)) {
      docs.push({ scheme: doc.uri.scheme, text: doc.getText() });
      return { document: doc, options: opts };
    }
    return saved.showTextDocument.call(w, doc, opts);
  };
  return {
    calls,
    docs,
    script(...list) { answers = list; },
    restore() { Object.assign(w, { showInformationMessage: saved.showInformationMessage, showWarningMessage: saved.showWarningMessage, showErrorMessage: saved.showErrorMessage, showTextDocument: saved.showTextDocument });
      Object.assign(ws, { openTextDocument: saved.openTextDocument, registerTextDocumentContentProvider: saved.registerTextDocumentContentProvider }); },
  };
}

function lines(n, chars = 200, word = 'line') {
  return Array.from({ length: n }, (_, i) => {
    const start = `${word} ${i + 1}: `;
    return start + 'abcdefghij '.repeat(Math.ceil(chars / 11)).slice(0, Math.max(0, chars - start.length));
  }).join('\n');
}

function problems(call) {
  const out = [];
  if (L.width(call.message) > L.MESSAGE_WIDTH) out.push(`its message is ${L.width(call.message)} characters wide, over ${L.MESSAGE_WIDTH}`);
  const rows = call.detail.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(L.width(l) / L.WRAP)), 0);
  if (rows > L.DETAIL_LINES) out.push(`its detail takes ${rows} rows of ${L.WRAP} characters, over ${L.DETAIL_LINES}`);
  if (L.width(call.detail.replace(/\n/g, '')) > L.DETAIL_WIDTH + 40) out.push(`its detail is ${L.width(call.detail)} characters wide, over ${L.DETAIL_WIDTH}`);
  return out;
}

function longAsked(eq, p, { label, whole = [], at = 0, scheme = 'agent-tower-content' }) {
  const first = p.calls[at], again = p.calls[at + 1];
  eq(first ? problems(first) : ['no dialog'], [], `${label}: the dialog keeps to what fits on the screen`);
  eq(!!first && first.buttons.includes(L.MORE), true, `${label}: and has ${L.MORE}`);
  const doc = p.docs[p.docs.length - 1];
  eq(!!doc && doc.scheme === scheme && whole.every((x) => doc.text.includes(x)), true, `${label}: ${L.MORE} opens the whole text, in a read-only document`);
  eq(!!again && !!first && [again.message, again.detail, again.buttons.join('|')].join('\n') === [first.message, first.detail, first.buttons.join('|')].join('\n'), true,
    `${label}: then the same dialog is asked again`);
}

module.exports = { probe, lines, problems, longAsked };
