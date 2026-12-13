// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code Plus and Codex Plus list this extension in extensionDependencies, and VS Code starts neither until
 * this activate() has returned. So it returns the registration interface at once, waits for no other extension, and
 * never throws: anything that fails, loading the modules included, is logged and an interface still comes back,
 * refusing registrations with the reason.
 */
const vscode = require('vscode');

/*
 * Kept here rather than in src/ so that it exists even when a module under src/ fails to load. It carries every member
 * of the interface, `version` included: a dependent reads that to work out what to tell the user, and undefined there
 * would read as a version older than any release.
 */
function refusing(error) {
  const reason = 'Agent Plus could not start: ' + String((error && error.message) || error || 'unknown error');
  let version = '';
  try { version = String(require('./package.json').version || ''); } catch (_) { version = ''; }
  return Object.freeze({
    family: 'agent-plus', version, protocol: 1, accepts: [1], features: [],
    registerSource: () => Object.freeze({ accepted: false, code: 'failed', reason, registration: null }),
  });
}

/*
 * The chat pages (chat/index.js) start after the core, with their own folder as the extension's: their page, images and
 * plugin are under chat/. A failure there leaves the core running. Returns what their activate() returns, which is
 * something only for the window tests (AGENT_PLUS_CHAT_TEST_CONTROL).
 */
function startChat(context, agentPlus, log) {
  try {
    const chatContext = Object.create(context, {
      extensionPath: { value: require('path').join(context.extensionPath, 'chat') },
      extensionUri: { value: vscode.Uri.joinPath(context.extensionUri, 'chat') },
    });
    return require('./chat').activate(chatContext, { core: agentPlus });
  } catch (e) {
    if (log) log.appendLine(`the chat pages could not start: ${(e && e.stack) || e}`);
    return undefined;
  }
}

function activate(context) {
  let log = null;
  try {
    log = vscode.window.createOutputChannel('Agent Plus');
    context.subscriptions.push(log);
  } catch (_) { log = null; }
  try {
    const host = require('./src/host');
    const views = require('./src/views');
    /* The zone a page reported in an earlier session, for a notification shown before the views start; they hand over
       the fuller answer once they do. */
    require('./src/notice-time').setReaderZone(() => (context.globalState && context.globalState.get(views.ZONE_KEY, '')) || '');
    const limit = require('./src/request-limit');
    const tokenChoice = require('./src/token-choice');
    const agentPlus = host.start(context, log, { views: views.create, limit: limit.create, tokenMode: tokenChoice.create, chat: true });
    const chat = startChat(context, agentPlus, log);
    const adopt = () => require('./src/old-settings').adopt(vscode, context).then((written) => {
      for (const [key, scope, value] of written) if (log) log.appendLine(`took over ${key} = ${value} (${scope}) from the old Claude Code extension's setting`);
    }, (e) => { if (log) log.appendLine(`taking over old settings: ${(e && e.message) || e}`); });
    if (vscode.workspace.isTrusted !== false) adopt();
    else if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') {
      context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(() => adopt()));
    }
    /* `chat`: the chat pages' handle for the window tests, there only while they ask for it. */
    return chat === undefined ? { agentPlus } : { agentPlus, chat };
  } catch (e) {
    try { if (log) log.appendLine(`could not start: ${(e && e.stack) || e}`); } catch (_) { /* nothing left to report to */ }
    return { agentPlus: refusing(e) };
  }
}

function deactivate() {
  try { return require('./chat').deactivate(); } catch (_) { return undefined; }
}

module.exports = { activate, deactivate, refusing };
