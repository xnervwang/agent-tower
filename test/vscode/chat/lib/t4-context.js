// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the context steps of the chat window test share (lib/t4-context-ring.js, lib/t4-context-switch.js,
 * lib/t4-context-quiet.js): a Claude Code conversation on the stand-in claude program (helper/claude-stand-in.js),
 * started as lib/claude-bash.js starts one, on a channel of agentTower.chat.claude.channels with variables of the
 * step's own (a profile of helper/stand-in-profiles/ among them); its chat page; a message sent from its box and the
 * end of its turn; what the page shows of the context ring and the box over it; and the conversation's tab closed and
 * the channel setting put back at the end.
 */
const fs = require('fs');
const path = require('path');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: the ring's name and fill, the box over it as its lines read, and the Context usage dialog when it is
   open, with its head, its bar's segments, its table's rows, its sections and its Compact button. */
function readContext() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const ring = document.getElementById('ring');
  const fill = ring ? ring.querySelector('.fill') : null;
  const box = document.getElementById('ctxBox');
  const dialog = document.querySelector('.cu-box');
  const figures = [...document.querySelectorAll('#log .figures')].map(text);
  return {
    status: document.body.dataset.status || '',
    /* `dash` is the arc's length without its round caps, 0 for a share so small that the caps alone draw it. */
    ring: ring ? { label: ring.getAttribute('aria-label') || '', dash: fill ? parseFloat(fill.getAttribute('stroke-dasharray') || '0') || 0 : 0,
      filled: !!fill && fill.style.visibility !== 'hidden', shown: ring.getClientRects().length > 0, empty: ring.classList.contains('empty') } : null,
    box: box && !box.hidden ? { lines: [...box.children].map((c) => text(c)), remaining: [...box.querySelectorAll('.ctx-remaining')].map(text),
      model: text(box.querySelector('.ctx-model')), figures: text(box.querySelector('.ctx-figures')), rows: [...box.querySelectorAll('.ctx-row')].map((r) => text(r.querySelector('.ctx-name'))),
      buttons: [...box.querySelectorAll('button')].map(text), text: text(box) } : null,
    dialog: dialog ? { title: text(dialog.querySelector('.cl-dialog-title')), model: text(dialog.querySelector('.cu-model')), modelTitle: (dialog.querySelector('.cu-model') || {}).title || '',
      figures: text(dialog.querySelector('.cu-figures')), segments: dialog.querySelectorAll('.cu-seg').length,
      head: [...dialog.querySelectorAll('.cu-row.cu-head [role="columnheader"]')].map(text),
      rows: [...dialog.querySelectorAll('.cu-row:not(.cu-head)')].map((r) => ({ name: text(r.querySelector('.cu-name')), tokens: text(r.querySelector('.cu-tokens')),
        pct: text(r.querySelector('.cu-pct')), free: r.classList.contains('free'), swatch: (r.querySelector('.cu-sw') || { className: '' }).className })),
      sections: [...dialog.querySelectorAll('.cu-section-title')].map(text), details: [...dialog.querySelectorAll('.cu-detail-name')].map(text),
      compact: text(dialog.querySelector('.cu-compact')), message: text(dialog.querySelector('.cu-message')), focus: dialog.contains(document.activeElement) } : null,
    figures, last: figures.length ? figures[figures.length - 1] : '', log: text(document.getElementById('log')),
    focus: document.activeElement ? document.activeElement.id || document.activeElement.className || document.activeElement.tagName : '',
  };
}

/*
 * Starts a Claude Code conversation on the stand-in with the channel variables `env` and returns { id, f, type, send,
 * read, received, close }: its id, its chat page's frame, type(text) sending `text` from the box and resolving whether
 * the program read it, send(text, done) sending it and resolving, once the turn has ended and done(page) holds, what
 * readContext() reads then (null when it did not), read() reading the page
 * now, received() the messages the stand-in has read, and close() closing the tab and putting the channel setting
 * back. Null, with a failed check, when the tab or its page does not come.
 */
async function openClaude(t, env, name) {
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
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const log = path.join(root, `${name}-stand-in.jsonl`);
  let id = '';
  const close = async () => {
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  };
  await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log, ...env } }]);
  const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
    return { trusted: t.trusted };`, folder);
  check(!!trust && trust.trusted, `${name}: the workspace folder is trusted for Claude Code, as Claude Code records it`, trust);
  const known = ((await tabs()) || []).map((x) => x.id);
  await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
  id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
  const f = id ? await until(() => pageOf(id), 30000) : null;
  const agent = f ? await f.evaluate(() => document.body.dataset.agent || '') : '';
  if (!check(!!f && agent === 'Claude Code', `${name}: New Claude Code Conversation opens a tab with a Claude Code chat page`, { id, agent })) { await close(); return null; }
  const read = () => f.evaluate(readContext);
  const received = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => typeof l.received === 'string').map((l) => l.received); } catch (_) { return []; } };
  /* Types `text` in the box and presses Enter; whether the program read a message since. Enter is pressed again while the
     box still holds the words and the program has read nothing, at most three times, since a page that has just opened
     can let the first one go by. */
  const type = async (text) => {
    const before = received().length;
    await f.fill('#input', text);
    for (let i = 0; i < 3; i++) {
      await f.press('#input', 'Enter');
      const went = await until(async () => (received().length > before ? 'read'
        : (await f.evaluate(() => document.getElementById('input').value)) !== text ? 'taken' : null), 5000, 200);
      if (went === 'read') return true;
      if (went === 'taken') return !!await until(() => (received().length > before ? true : null), 15000);
    }
    return false;
  };
  /* For a failed check: what the page and the stand-in show of a message that did not go. */
  const seen = async () => ({
    page: await f.evaluate(() => ({ input: document.getElementById('input').value, focus: document.activeElement ? `${document.activeElement.tagName}#${document.activeElement.id}.${document.activeElement.className}` : '',
      conversation: document.body.dataset.conversation || '', status: document.body.dataset.status || '', agent: document.body.dataset.agent || '',
      menu: (() => { const m = document.getElementById('menu'); return m && !m.hidden ? m.textContent.slice(0, 300) : ''; })(),
      dialogs: [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], .cl-cover')].filter((d) => !d.hidden && d.getClientRects().length).map((d) => d.textContent.replace(/\s+/g, ' ').slice(0, 300)),
      send: (() => { const b = document.getElementById('send'); return b ? { disabled: b.disabled, label: b.getAttribute('aria-label') || '' } : null; })() })).catch((e) => `not read: ${e.message}`),
    tabs: await tabs().catch(() => null),
    standIn: (() => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').slice(-8); } catch (e) { return `not read: ${e.message}`; } })(),
  });
  const send = async (text, done = () => true, ms = 60000) => {
    const before = received().length;
    if (!await type(text)) { check(false, `${name}: the message typed in the box goes to the stand-in`, await seen()); return null; }
    return until(async () => {
      if (received().length <= before) return null;
      const r = await read();
      return r.status === 'idle' && done(r) ? r : null;
    }, ms, 300);
  };
  return { id, f, type, send, read, received, seen, close };
}

/* The box over the ring once `fn(box)` holds, the pointer on the ring; null when it does not within `ms`. */
async function hoverRing(t, f, fn, ms = 15000) {
  await t.page.mouse.move(2, 2);
  await f.hover('#ring');
  return t.until(async () => { const r = await f.evaluate(readContext); return r.box && fn(r.box) ? r.box : null; }, ms, 200);
}

/* The dialog once `fn(dialog)` holds, after a click on the ring; null when it does not within `ms`. */
async function openDialog(t, f, fn, ms = 15000) {
  await f.click('#ring');
  return t.until(async () => { const r = await f.evaluate(readContext); return r.dialog && fn(r.dialog) ? r.dialog : null; }, ms, 200);
}

/* Esc in the dialog; whether it closed. */
async function closeDialog(t, f) {
  await f.press('.cu-box', 'Escape').catch(() => {});
  return !!await t.until(() => f.evaluate(() => !document.querySelector('.cu-box') || null), 5000);
}

module.exports = { readContext, openClaude, hoverRing, openDialog, closeDialog, EDITOR, STAND_IN };
