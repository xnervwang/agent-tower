// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the t3-replies steps of test/vscode/chat/run.js share (lib/t3-replies-markdown.js, -rows.js, -paste.js,
 * -reload.js): a Claude Code conversation on the stand-in claude program (helper/claude-stand-in.js), as
 * lib/claude-bash.js opens one. open() sets agentTower.chat.claude.channels to one channel that starts the stand-in
 * with this run's Node and a log of its own, marks the workspace folder trusted as Claude Code records it, runs New
 * Claude Code Conversation and finds the chat page of the tab it opens; the page then records what it logs as an error.
 * The conversation it gives sends a message, waits for its turn to end, finds its page again after a reload, reads the
 * stand-in's log and the page's errors, and close() closes its tab and puts the channel setting back.
 */
const fs = require('fs');
const path = require('path');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const BROKEN = /Something went wrong|Couldn't show this part|Error rendering content/;
const EDITOR = '#workbench\\.parts\\.editor';

/* Records, in the page, what it logs as an error and what it throws, from now on. */
function watchErrors() {
  if (window.__t3Errors) return;
  const seen = [];
  window.__t3Errors = seen;
  const said = (x) => (x && x.stack ? String(x.stack) : String(x));
  const error = console.error.bind(console);
  console.error = (...a) => { seen.push(a.map(said).join(' ').slice(0, 2000)); error(...a); };
  window.addEventListener('error', (e) => seen.push(`uncaught: ${said(e.error || e.message)}`.slice(0, 2000)));
  window.addEventListener('unhandledrejection', (e) => seen.push(`unhandled rejection: ${said(e.reason)}`.slice(0, 2000)));
}

/* The page's state, the text of its log, the cards of parts it could not show and the errors watchErrors() saw. */
function pageState() {
  const log = document.getElementById('log');
  return { status: document.body.dataset.status || '', agent: document.body.dataset.agent || '',
    log: log ? log.textContent.replace(/\s+/g, ' ').trim() : '', broken: [...document.querySelectorAll('.part-broken')].map((n) => n.textContent.trim()),
    errors: (window.__t3Errors || []).slice() };
}

/* t: { page, call, check, until, sleep, folder, root }; `name` names the stand-in's log, `env` adds to the channel's. A
   conversation, or null when its tab or page did not open (a failed check says which). */
async function open(t, name, env = {}) {
  const { page, call, check, until, folder, root } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const log = path.join(root, `t3-replies-${name}-stand-in.jsonl`);
  let id = '';
  const close = async () => {
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
  };
  await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log, ...env } }]);
  const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
    return { trusted: t.trusted };`, folder);
  check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
  const known = ((await tabs()) || []).map((x) => x.id);
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
  id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
  if (!check(!!id, 'New Claude Code Conversation opens a tab of its own', await tabs())) { await close(); return null; }

  /* The chat page of the conversation, whichever frame it is in. */
  const pageOf = async () => {
    for (const fr of page.frames()) {
      try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const c = {
    id, log, close, EDITOR,
    f: await until(pageOf, 30000),
    /* Finds the page again, as after a reload, and has it record its errors. */
    async again(ms = 30000) {
      c.f = await until(pageOf, ms);
      if (c.f) await c.f.evaluate(watchErrors).catch(() => {});
      return c.f;
    },
    /* Types `words` in the box and sends them with Enter. */
    async send(words) {
      await c.f.fill('#input', words);
      await c.f.press('#input', 'Enter');
    },
    /* Waits for the page to be idle with `last` in its log: its state, or null after `ms`. */
    ended: (last, ms = 60000) => until(async () => { const s = await c.f.evaluate(pageState).catch(() => null); return s && s.status === 'idle' && s.log.includes(last) ? s : null; }, ms, 300),
    state: () => c.f.evaluate(pageState),
    /* What the stand-in logged: a line for its start and one for each message it read ({ received }). */
    received: () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } },
  };
  const agent = c.f ? await c.f.evaluate(() => document.body.dataset.agent || '') : '';
  if (!check(!!c.f && agent === 'Claude Code', "its chat page is a Claude Code conversation's", { page: !!c.f, agent })) { await close(); return null; }
  await c.f.evaluate(watchErrors);
  return c;
}

/* Checks that the page drew no part as one it could not show and logged no error: `s` its state (pageState). */
function drewCleanly(check, s, what) {
  check(!!s && !s.broken.length && !BROKEN.test(s.log), `${what}: no part is drawn as one that could not be shown (Something went wrong, Couldn't show this part.)`,
    s && { broken: s.broken, log: s.log.slice(0, 1500) });
  check(!!s && !s.errors.length, `${what}: the page logs no error and throws nothing`, s && s.errors);
}

module.exports = { open, drewCleanly, pageState, watchErrors, STAND_IN, EDITOR };
