// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Deleting Antigravity conversations from the session list, for test/vscode/chat/run.js on the stand-in agy
 * (lib/agy.js): from agy 1.5.19 on, `agy conversations clean <id> --yes` (test/fake-agy.js keeps each conversation in
 * its state file and one file in its data folder, which the clean takes out); before 1.5.19 nothing is deleted and the
 * list says why. The stand-in's own version is 1.5.32; its channel argument --fake-version=1.5.18 plays an older one.
 *
 *   AD1  agy 1.5.32: a conversation answered and closed; Delete... on its row asks first, and Delete deletes it: agy's
 *        record and file of it are gone, and so is its row
 *   AD2  agy 1.5.32: the New bar's hourglass, with Antigravity on the bar, starts a temporary Antigravity conversation in
 *        a tab; closed once its turn ended, its notification's Delete Now deletes it as agy keeps it
 *   AD3  agy 1.5.18: the hourglass is off and says why; Delete... on a conversation answered and closed asks nothing,
 *        deletes nothing and says why, in a light theme and in a dark one; archived, its hover says it is not deleted
 *        automatically and why, with no countdown
 *   AD4  back on agy 1.5.32: Delete... deletes that one too
 *   AD5  agy 1.6.7, which leaves a conversation its summary database still marks active, and whose agy acp keeps the
 *        mark a while after the tab closes (FAKE_AGY_RELEASE_MS): Delete... right after closing one deletes it all the
 *        same, once agy shows it idle, and says no error
 * The channel, the New bar's agent, the theme, the tabs and the notifications are put back.
 */
const fs = require('fs');
const path = require('path');
const agy = require('./agy');
const sessionList = require('./session-list');

const SOURCE = 'antigravity';
const OLD = '1.5.18';
const NEW = '1.6.7';
const WHY = `Antigravity CLI ${OLD} cannot delete conversations; update it to 1.5.19 or later`;
const TOAST = '.notifications-toasts .notification-toast';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const WORKBENCH = { light: 'vs', dark: 'vs-dark' };
const DIALOG = () => { const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return d ? d.innerText : null; };

/* t: { page, call, ext, check, shot, until, sleep, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const sl = sessionList.create({ page, call, until, sleep });
  const was = await k.was();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const stamp = Date.now();
  const log = path.join(root, `antigravity-delete-${stamp}.jsonl`);
  const state = path.join(root, `antigravity-delete-${stamp}-state.json`);
  /* agy's data folder, where the engine looks for a conversation's file before it asks agy to delete it. */
  const data = path.join(await call('return require("os").homedir();'), '.gemini', 'antigravity-cli');
  const fileOf = (id) => path.join(data, 'conversations', `${id}.db`);
  const kept = () => { try { return Object.keys(JSON.parse(fs.readFileSync(state, 'utf8'))); } catch (_) { return []; } };
  const gone = (id) => !kept().includes(id) && !fs.existsSync(fileOf(id));
  /* The stand-in's channel playing version `v` (its own when none), with `more` among its variables. */
  const channel = (v, more = {}) => k.setting(agy.SETTING, [{ name: 'Stand-in agy', program: process.execPath, args: v ? [agy.FAKE_AGY, `--fake-version=${v}`] : [agy.FAKE_AGY],
    env: { FAKE_AGY_FIRST: String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1), FAKE_AGY_LOG: log, FAKE_AGY_STATE: state, FAKE_AGY_DATA: data, FAKE_AGY_CLOCK: '1', ...more } }]);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const toasts = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), TOAST).catch(() => []);
  const clickToast = (text, button) => page.evaluate(([sel, text, button]) => {
    for (const n of document.querySelectorAll(sel)) {
      if (!n.offsetParent || !n.textContent.includes(text)) continue;
      const b = [...n.querySelectorAll('.monaco-button')].find((x) => x.textContent.trim() === button);
      if (b) { b.click(); return true; }
    }
    return false;
  }, [TOAST, text, button]).catch(() => false);
  const setTheme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
  };
  const snap = (id) => ext('return api.test.snapshot(arg);', id).catch(() => null);
  /* Waits for conversation `id` to have answered, its turn over. */
  const answered = (id) => until(async () => { const s = await snap(id); return s && s.activity === 'stopped' && s.lastReplyAt ? s : null; }, 30000, 300);
  /* A new Antigravity conversation that answered `words` and was closed: its id, '' when none. */
  const made = [];
  const answeredAndClosed = async (words) => {
    const o = await k.open();
    if (!o.f) return '';
    made.push(o.id);
    await k.send(o.f, words);
    const ok = await answered(o.id);
    await k.close(o.id);
    return ok ? o.id : '';
  };
  /* Row `id` of the list outside Recently closed, and in `section` when given. */
  const rowOf = (id, section) => sl.sl.locator(`${section ? `.sl-section[data-key="${section}"]` : '.sl-section:not([data-key="closed"])'} .sl-row[data-key='${JSON.stringify([SOURCE, id])}']`).first();
  const listed = (id, section) => sl.wait((r) => r.some((x) => x.source === SOURCE && x.id === id && (section ? x.section === section : x.section !== 'closed')), 30000);
  const unlisted = (id) => sl.wait((r) => !r.some((x) => x.source === SOURCE && x.id === id), 30000);
  /* Delete... on row `id`: what it asked, as the dialog's words, or null when it asked nothing. */
  const deleteRow = async (id, section) => {
    await rowOf(id, section).click({ button: 'right' });
    const items = await sl.menu();
    if (!items || !items.includes('Delete...')) { await page.keyboard.press('Escape'); return { items, asked: null }; }
    await sl.item('Delete...').click();
    const asked = await until(() => page.evaluate(DIALOG), 4000, 200);
    return { items, asked: asked || null };
  };
  /* The New bar's hourglass with Antigravity on the bar: { disabled, label }. */
  const hourglass = () => sl.sl.evaluate(() => { const b = document.querySelector('.sl-new-temp'); return b ? { disabled: b.disabled === true, label: b.getAttribute('aria-label') || '' } : null; }).catch(() => null);
  let agentWas = '';
  try {
    await clear();
    await setTheme('light');
    await channel('');

    // AD1. agy 1.5.32: Delete... asks first, and Delete deletes it in agy.
    const a = await answeredAndClosed('a conversation agy keeps');
    check(!!a && kept().includes(a) && fs.existsSync(fileOf(a)), 'agy 1.5.32: a new Antigravity conversation answered and closed, kept in agy\'s record and its data folder', { id: a, kept: kept() });
    if (a) {
      await sl.show();
      check(!!await listed(a), 'agy 1.5.32: the list has its row', await sl.rows().catch(() => null));
      const d = await deleteRow(a);
      check(!!d.items && d.items.includes('Delete...') && !!d.asked && /Delete “a conversation agy keeps”\?/.test(d.asked),
        'agy 1.5.32: its menu has Delete..., which asks first, naming it', d);
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click().catch(() => {});
      const done = await until(() => (gone(a) ? true : null), 20000, 300);
      check(!!done && !!await unlisted(a), 'agy 1.5.32: Delete deletes it: agy\'s record and file of it are gone, and its row', { kept: kept(), file: fs.existsSync(fileOf(a)) });
      if (done) made.splice(made.indexOf(a), 1);
    }

    // AD2. agy 1.5.32: a temporary Antigravity conversation from the hourglass, deleted with Delete Now.
    await sl.show();
    agentWas = await sl.newAgent();
    if (agentWas !== 'Antigravity') {
      await sl.sl.locator('.sl-new-agent').click();
      const agents = await sl.menu();
      if (agents && agents.includes('Antigravity')) await sl.item('Antigravity').click(); else await page.keyboard.press('Escape');
    }
    const on = await until(async () => ((await sl.newAgent()) === 'Antigravity' ? hourglass() : null), 10000);
    check(!!on && on.disabled === false && /^Temporary conversation: off\./.test(on.label), 'agy 1.5.32: with Antigravity on the New bar, the hourglass can be turned on', on);
    if (on && !on.disabled) {
      await sl.sl.locator('.sl-new-temp').click();
      const before = (await k.tabs()).map((x) => x.id);
      await sl.sl.locator('.sl-new-half[data-where="tab"]').click();
      const tid = await until(async () => { const x = (await k.tabs()).find((y) => y.active && !before.includes(y.id)); return x ? x.id : null; }, 30000);
      const tf = tid ? await until(() => k.pageOf(tid), 30000) : null;
      check(!!tid && !!tf, 'agy 1.5.32: New in tab with the hourglass on opens a new Antigravity conversation in a tab', await k.tabs());
      if (tid && tf) {
        made.push(tid);
        const temp = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower; return ap.isTemporary("antigravity", arg);', tid).catch(() => null);
        check(temp === true, 'agy 1.5.32: Agent Tower has it as a temporary conversation', temp);
        await k.send(tf, 'a temporary one');
        const ok = await answered(tid);
        await k.close(tid);
        const toast = await until(async () => ((await toasts()).find((x) => x.includes('Temporary conversation')) || null), 15000, 300);
        check(!!ok && !!toast && toast.includes('Delete Now'), 'agy 1.5.32: closed once its turn ended, it says it will be deleted, with Delete Now', { toast, toasts: await toasts() });
        if (toast) await clickToast('Temporary conversation', 'Delete Now');
        const tgone = await until(() => (gone(tid) ? true : null), 20000, 300);
        check(!!tgone, 'agy 1.5.32: Delete Now deletes it as agy keeps it: its record and file are gone', { kept: kept(), file: fs.existsSync(fileOf(tid)) });
        if (tgone) made.splice(made.indexOf(tid), 1);
      }
    }
    await clear();

    // AD3. agy 1.5.18: nothing is deleted, and the list says why.
    await channel(OLD);
    const b = await answeredAndClosed('one an old agy keeps');
    check(!!b && kept().includes(b), `agy ${OLD}: a conversation answered and closed`, { id: b, kept: kept() });
    await sl.show();
    const off = await until(async () => { const h = await hourglass(); return h && h.disabled && h.label.includes(WHY) ? h : null; }, 30000, 500);
    check(!!off && off.label === `Antigravity cannot start temporary conversations: ${WHY}`, `agy ${OLD}: the hourglass is off and says why`, off || await hourglass());
    if (b) {
      check(!!await listed(b), `agy ${OLD}: the list has its row`, await sl.rows().catch(() => null));
      const told = async () => (await toasts()).filter((x) => x.includes(`Couldn’t delete “one an old agy keeps”: ${WHY}`));
      for (const which of ['light', 'dark']) {
        await setTheme(which);
        await clear();
        await sl.show();
        const d = await deleteRow(b);
        const said = await until(async () => { const x = await told(); return x.length ? x : null; }, 10000, 300) || [];
        check(!!d.items && d.items.includes('Delete...') && d.asked === null && said.length === 1 && kept().includes(b) && fs.existsSync(fileOf(b)),
          `agy ${OLD}, ${which} theme: Delete... stays in its menu, asks nothing, deletes nothing, and says why`, { d, said, toasts: await toasts(), kept: kept() });
        if (said.length) {
          /* VS Code shows a long notification on one line until it is expanded: the picture is of it expanded, all its
             words there. */
          const opened = await page.evaluate((sel) => {
            for (const n of document.querySelectorAll(sel)) {
              if (!n.offsetParent || !n.textContent.includes('Couldn’t delete')) continue;
              const b = n.querySelector('.codicon-notifications-expand');
              if (b) { b.click(); return true; }
            }
            return false;
          }, TOAST).catch(() => false);
          if (opened) await until(() => page.evaluate((sel) => [...document.querySelectorAll(sel)].some((n) => n.offsetParent && n.querySelector('.notification-list-item.expanded')), TOAST).catch(() => false), 3000, 100);
          await page.mouse.move(2, 450);
          const expect = `An error notification at the bottom right, in a ${which} theme: "Couldn’t delete “one an old agy keeps”: ${WHY}". Its words readable ${which === 'light' ? 'dark on light' : 'light on dark'}, none cut off. Not: a dialog, a Delete button, or two such notifications.`;
          if (which === 'light') await shot('antigravity-delete-01-old-light', { on: page, part: '.notifications-toasts', features: ['antigravity-delete'], expect });
          else await shot('antigravity-delete-02-old-dark', { on: page, part: '.notifications-toasts', features: ['antigravity-delete'], expect });
        }
      }
      await setTheme('light');
      await clear();
      await sl.show();
      await rowOf(b).click({ button: 'right' });
      const items = await sl.menu();
      if (items && items.includes('Archive')) await sl.item('Archive').click(); else await page.keyboard.press('Escape');
      check(!!await listed(b, 'archived'), `agy ${OLD}: archived, it moves to Archived`, await sl.rows().catch(() => null));
      await sl.expand('Archived sessions').catch(() => {});
      await rowOf(b, 'archived').hover().catch(() => {});
      const hover = await until(async () => { const x = await sl.hover(); return x.includes('Not deleted automatically') ? x : null; }, 10000, 300);
      const row = ((await sl.rows().catch(() => [])) || []).find((x) => x.source === SOURCE && x.id === b && x.section === 'archived');
      check(!!hover && hover.includes(`Not deleted automatically: ${WHY}`) && !!row && !/left$/.test(row.time),
        `agy ${OLD}: its hover says it is not deleted automatically and why, and it counts nothing down`, { hover, row });
      await sl.away();

      // AD4. Back on agy 1.5.32: Delete... deletes it.
      await channel('');
      const can = await until(async () => { const h = await hourglass(); return h && !h.disabled ? h : null; }, 30000, 500);
      check(!!can, 'agy 1.5.32 again: the hourglass can be turned on again', await hourglass());
      await sl.expand('Archived sessions').catch(() => {});
      const d = await deleteRow(b, 'archived');
      if (d.asked) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click().catch(() => {});
      const bgone = await until(() => (gone(b) ? true : null), 20000, 300);
      check(!!d.asked && !!bgone, 'agy 1.5.32 again: Delete... asks first and then deletes it', { d, kept: kept() });
      if (bgone) made.splice(made.indexOf(b), 1);
    }

    // AD5. agy 1.6.7: one still marked active a while after its tab closed is deleted once agy shows it idle.
    await clear();
    /* Long enough for the mark to outlast the clicks from closing the tab to Delete, and well inside the 15 seconds
       Agent Tower waits. */
    await channel(NEW, { FAKE_AGY_RELEASE_MS: '6000' });
    const c = await answeredAndClosed('one agy 1.6.7 still marks');
    check(!!c && kept().includes(c) && fs.existsSync(fileOf(c)), `agy ${NEW}: a conversation answered and closed`, { id: c, kept: kept() });
    if (c) {
      await sl.show();
      check(!!await listed(c), `agy ${NEW}: the list has its row`, await sl.rows().catch(() => null));
      const d = await deleteRow(c);
      if (d.asked) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click().catch(() => {});
      const cgone = await until(() => (gone(c) ? true : null), 30000, 300);
      const errors = (await toasts()).filter((x) => x.includes('Couldn’t delete'));
      check(!!d.asked && !!cgone && !!await unlisted(c) && !errors.length, `agy ${NEW}: Delete... right after closing it deletes it once agy lets go of it, its row too, and says no error`,
        { d, kept: kept(), file: fs.existsSync(fileOf(c)), errors });
      if (cgone) made.splice(made.indexOf(c), 1);
    }
  } finally {
    for (const id of made) await k.close(id);
    await clear();
    if (agentWas && agentWas !== 'Antigravity') {
      try {
        await sl.show();
        await sl.sl.locator('.sl-new-agent').click();
        const agents = await sl.menu();
        if (agents && agents.includes(agentWas)) await sl.item(agentWas).click(); else await page.keyboard.press('Escape');
      } catch (_) { /* left as it is */ }
    }
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
