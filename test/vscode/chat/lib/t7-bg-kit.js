// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the background steps of test/vscode/chat/run.js share (lib/t7-bg-ring.js, t7-bg-map.js, t7-bg-focus.js): a
 * Claude Code conversation in a tab of its own on a channel of agentTower.chat.claude.channels that starts the stand-in
 * claude program (helper/claude-stand-in.js) with its profile t7-bg-move, which answers Run in background, and a folder
 * of gates: a turn of helper/stand-in-turns/t7-bg-*.js waits at a gate until the step opens it (open()), so that the
 * step looks at the page while the turn's work is at that point. The workspace folder is marked trusted as Claude Code
 * records it, with the engine's own trustFolder(), since the page would otherwise ask first. The step gets the
 * conversation once its page has opened, as the user first sees it, not as soon as the page's HTML is there, and
 * refind() gives its page again the same way after a reload or once its tab is opened again. close() closes the tab
 * and puts the channel setting back.
 */
const fs = require('fs');
const path = require('path');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const BROKEN = /Something went wrong|Couldn't show this part|Error rendering content/;

/* Records, in the page, what it logs as an error and what it throws, from now on. */
function watchErrors() {
  if (window.__t7bgErrors) return;
  const seen = [];
  window.__t7bgErrors = seen;
  const said = (x) => (x && x.stack ? String(x.stack) : String(x));
  const error = console.error.bind(console);
  console.error = (...a) => { seen.push(a.map(said).join(' ').slice(0, 2000)); error(...a); };
  window.addEventListener('error', (e) => seen.push(`uncaught: ${said(e.error || e.message)}`.slice(0, 2000)));
  window.addEventListener('unhandledrejection', (e) => seen.push(`unhandled rejection: ${said(e.reason)}`.slice(0, 2000)));
}

/* How long conversation() waits for a page it has found to open: as long as it waits for the tab and for the page. */
const OPEN_MS = 30000;

/* In the page: { open, splash, opening }. `open` once the block the page shows over itself while it opens
   (src/ui/opening-splash.js) is gone or hidden, which media/chat.js does (dropSplash) once the conversation the host
   sent first is drawn and the row of buttons under the message box is in sight (wholeNow); `splash` the words the block
   shows until then, and `opening` the parts the page still holds back (body[data-opening]). The page's HTML has the
   message box, the conversation's id and its agent from its first frame, before its script runs and before the host has
   sent it anything, so a page found by them may not have drawn anything yet. */
function openState() {
  const s = document.getElementById('atSplash');
  const shown = !!s && !s.hidden && getComputedStyle(s).display !== 'none' && getComputedStyle(s).visibility !== 'hidden';
  return { open: !shown, splash: shown ? s.textContent.replace(/\s+/g, ' ').trim() : '', opening: document.body.dataset.opening || '' };
}

/* What the page says of itself: its state, the log's words, its errors and the cards of parts it could not show. */
function pageState() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return { agent: document.body.dataset.agent || '', status: document.body.dataset.status || '', log: text(document.getElementById('log')),
    broken: [...document.querySelectorAll('.part-broken')].map(text), errors: (window.__t7bgErrors || []).slice() };
}

/* The dot a row draws before it (its ::before), as the window paints it. */
function dotOf(el) {
  if (!el) return null;
  const s = getComputedStyle(el, '::before');
  return { content: s.content, width: s.width, borderWidth: s.borderTopWidth, borderStyle: s.borderTopStyle, borderColor: s.borderTopColor,
    background: s.backgroundColor, animation: s.animationName };
}
/* Whether dot `d` is a hollow ring: an edge drawn, nothing inside. */
const hollow = (d) => !!d && parseFloat(d.borderWidth) > 0 && d.borderStyle !== 'none' && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(d.background);
/* Whether dot `d` is filled in. */
const filled = (d) => !!d && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(d.background);
/* The red, green and blue of a CSS colour as getComputedStyle gives it, or null. */
const rgb = (c) => { const m = /^rgba?\((\d+), (\d+), (\d+)/.exec(String(c || '')); return m ? m.slice(1, 4).map(Number) : null; };
/* Whether colour `c` is a red (a failed call's dot), and whether it is a grey, its three parts close together. */
const reddish = (c) => { const x = rgb(c); return !!x && x[0] > x[1] + 60 && x[0] > x[2] + 60; };
const greyish = (c) => { const x = rgb(c); return !!x && Math.max(...x) - Math.min(...x) <= 40; };

/*
 * A new Claude Code conversation for step `name`: { f, id, gates, open(gate, words), wrote(name), send(text), state(),
 * refind(), received(), close() },
 * once its page has opened (openState()), or null after a failed check that says why. t: { page, call, check, until,
 * sleep, folder, root }. `env` is added to the stand-in's environment (CLAUDE_STAND_IN_TRANSCRIPT: '1' has it write the
 * transcript Claude Code writes).
 */
async function conversation(t, name, env = {}) {
  const { page, call, check, until, sleep, folder, root } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const pageOf = async (id) => {
    for (const fr of page.frames()) {
      try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const gates = path.join(root, `t7-bg-gates-${name}`);
  fs.mkdirSync(gates, { recursive: true });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  let id = '';
  const close = async () => {
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_PROFILE: 't7-bg-move', T7_BG_GATES: gates, CLAUDE_STAND_IN_LOG: path.join(gates, 'stand-in.jsonl'), ...env } }]);
  const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
    return { trusted: t.trusted };`, folder);
  if (!check(!!trust && trust.trusted, `${name}: the workspace folder is trusted for Claude Code, as Claude Code records it`, trust)) { await close(); return null; }
  const known = ((await tabs()) || []).map((x) => x.id);
  await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
  id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
  const f = id ? await until(() => pageOf(id), 30000) : null;
  const agent = f ? await f.evaluate(() => document.body.dataset.agent || '') : '';
  if (!check(!!f && agent === 'Claude Code', `${name}: New Claude Code Conversation opens a Claude Code chat page in a tab of its own`, { id, page: !!f, agent })) { await close(); return null; }
  /* Waits for page `fr`, just found, to open (openState()), for OPEN_MS: true once it has, with a note of how long that
     took; false after a failed check that says what it waited for. `which` names the page in the check and the note. */
  const opens = async (fr, which) => {
    const found = Date.now();
    const opened = await until(async () => { const s = await fr.evaluate(openState).catch(() => null); return s && s.open ? s : null; }, OPEN_MS, 100);
    const waited = Date.now() - found;
    if (!check(!!opened, `${name}: ${which} opens, the block it shows while it opens taken away`,
      { waitedFor: `#atSplash gone or hidden (media/chat.js dropSplash), ${OPEN_MS} ms from when the page was found`, waitedMs: waited,
        detached: fr.isDetached(), now: await fr.evaluate(openState).catch((e) => `not read: ${e.message}`) })) return false;
    console.log(`  note  ${name}: ${which} had opened ${waited} ms after it was found (lib/t7-bg-kit.js)`);
    return true;
  };
  await f.evaluate(watchErrors);
  if (!(await opens(f, 'the chat page'))) { await close(); return null; }
  const c = {
    f, id, gates, close,
    /* Opens gate `gate` of the stand-in's turn, with `words` for it to read. */
    open: (gate, words = '') => fs.writeFileSync(path.join(gates, gate), words),
    /* Whether the stand-in's turn has written file `name` beside the gates, and its words. */
    wrote: (name) => { try { return fs.readFileSync(path.join(gates, name), 'utf8'); } catch (_) { return null; } },
    /* Types `text` and sends it with Enter. Resolves to whether the box let the words go. */
    send: async (text) => {
      await c.f.fill('#input', text);
      await c.f.press('#input', 'Enter');
      return !!await until(() => c.f.evaluate((w) => (document.getElementById('input').value !== w ? true : null), text).catch(() => null), 15000, 200);
    },
    state: () => c.f.evaluate(pageState),
    /* The conversation's chat page again, as after a reload of the window, found within `ms` and then given as
       conversation() gives it, once it has opened: c.f, or null when it does not come, and null after a failed check
       that says why when it comes and does not open (c.f is then the page that came). */
    refind: async (ms = 60000) => {
      c.f = await until(() => pageOf(id), ms);
      if (!c.f) return null;
      await c.f.evaluate(watchErrors).catch(() => {});
      return (await opens(c.f, 'the chat page found again')) ? c.f : null;
    },
    /* What the stand-in read, line by line ({ received }), from its log. */
    received: () => { try { return fs.readFileSync(path.join(gates, 'stand-in.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => 'received' in l).map((l) => l.received); } catch (_) { return []; } },
  };
  return c;
}

/* Checks that nothing on the page was drawn as a part that could not be shown and that it logged no error. */
async function clean(t, c, name) {
  const s = await c.state();
  t.check(!s.broken.length && !BROKEN.test(s.log) && !s.errors.length, `${name}: no part of the conversation is drawn as one that could not be shown, and the page logs no error`,
    { broken: s.broken, errors: s.errors });
}

module.exports = { conversation, clean, dotOf, hollow, filled, reddish, greyish, EDITOR };
