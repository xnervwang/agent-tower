// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's part of the folders' trust records (trust.js): while scheduled tasks are on
 * (agentTower.chat.scheduledTasks), the window writes whether the user trusts it, for each folder it has open on this
 * machine, when it starts, when its folders change, when the user grants trust, and when scheduled tasks are turned on.
 * VS Code trusts a window as a whole, so each of its folders gets the window's answer; a folder that another window,
 * trusted, opens alone is recorded as that window says, the last write standing.
 *
 * VS Code has no event for trust taken back: a window becomes untrusted again only when it reloads (Manage Workspace
 * Trust reloads it), which writes the record anew as it starts.
 */
const { writeTrust } = require('./trust');

/*
 * deps: vscode; setting (the full name of the switch, agentTower.chat.scheduledTasks); stamp() (the window's writer
 * stamp, src/schedules/format.js writerStamp()); base (the host's folder, dirs.js home(); a test seam); log(line).
 * Returns { dispose, record } (record() writes now, for the checks).
 */
function createTrustRecorder({ vscode, setting, stamp = () => null, base, log = () => {} }) {
  const ws = vscode.workspace;
  const dot = setting.lastIndexOf('.');
  const on = () => { try { return ws.getConfiguration(setting.slice(0, dot)).get(setting.slice(dot + 1), false) === true; } catch (_) { return false; } };
  let said = '';
  const record = () => {
    if (!on()) return [];
    const trusted = ws.isTrusted !== false;
    const out = [];
    for (const f of ws.workspaceFolders || []) {
      if (!f || !f.uri || f.uri.scheme !== 'file') continue;
      try {
        const r = writeTrust({ ...(base ? { base } : {}), folder: f.uri.fsPath, trusted, writer: stamp() });
        out.push(r);
        const line = r.written ? '' : `${r.why}:${f.uri.fsPath}`;
        if (line && line !== said) log(`the trust of ${f.uri.fsPath} is not recorded for scheduled tasks: ${r.why}`);
        said = line;
      } catch (e) { log(`recording the trust of ${f.uri.fsPath} for scheduled tasks: ${(e && e.message) || e}`); }
    }
    return out;
  };
  const subs = [];
  const keep = (d) => { if (d && typeof d.dispose === 'function') subs.push(d); };
  if (typeof ws.onDidGrantWorkspaceTrust === 'function') keep(ws.onDidGrantWorkspaceTrust(() => record()));
  if (typeof ws.onDidChangeWorkspaceFolders === 'function') keep(ws.onDidChangeWorkspaceFolders(() => record()));
  if (typeof ws.onDidChangeConfiguration === 'function') keep(ws.onDidChangeConfiguration((e) => { if (e && typeof e.affectsConfiguration === 'function' && e.affectsConfiguration(setting)) record(); }));
  record();
  return { record, dispose: () => { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { createTrustRecorder };
