// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Deleting Antigravity conversations from the session list, for test/vscode/chat/run.js on the stand-in agy
 * (lib/agy.js): from agy 1.5.19 on, `agy conversations clean --yes <id>` (test/fake-agy.js keeps each conversation in
 * its state file and one file in its data folder, which the clean takes out, and takes a flag after an id as another
 * id, as agy does); before 1.5.19 nothing is deleted and the list says why. The stand-in's own version is 1.5.32; its
 * channel argument --fake-version=1.5.18 plays an older one.
 *
 *   AD1  agy 1.5.32: a conversation answered and closed; Delete... on its row asks first, and Delete deletes it: agy's
 *        record and file of it are gone, and so is its row
 *   AD2  agy 1.5.32: the New bar's hourglass, with Antigravity on the bar, starts a temporary Antigravity conversation in
 *        a tab; closed once its turn ended, its notification's Delete Now deletes it as agy keeps it
 *   AD3  agy 1.5.18: the hourglass is off and says why; Delete... on a conversation answered and closed asks nothing,
 *        deletes nothing and says why, with How to Update, in a light theme and in a dark one; archived, its hover says
 *        it is not deleted automatically and why, with no countdown
 *   AD4  back on agy 1.5.32: Delete... deletes that one too
 *   AD5  agy 1.6.7, which lists a conversation its own agy acp has open as idle and one another agy process has open as
 *        active, and leaves the latter: Delete... right after closing one deletes it at once and says no error; one
 *        another process has open (FAKE_AGY_ACTIVE) is refused at once with agy's words, not as one Agent Tower just
 *        closed, and is deleted once nothing else has it
 *   AD6  agy 1.6.7 whose clean fails (FAKE_AGY_CLEAN=fail): a temporary conversation's Delete Now says so once, with
 *        agy's words, its line above the list says it was not deleted, and nothing is tried again by itself; once the
 *        clean works, the line's Delete Now deletes it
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
const SIDEBAR = '#workbench\\.parts\\.sidebar';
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
  /* The buttons of the notification shown that has `text`, by their words; null while there is none. */
  const toastButtons = (text) => page.evaluate(([sel, text]) => {
    const n = [...document.querySelectorAll(sel)].find((x) => x.offsetParent && x.textContent.includes(text));
    return n ? [...n.querySelectorAll('.monaco-button')].map((b) => b.textContent.trim()).filter(Boolean) : null;
  }, [TOAST, text]).catch(() => null);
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
  /* The lines above the list of the temporary conversations counting down: their words. */
  const countdowns = () => sl.sl.evaluate(() => [...document.querySelectorAll('.sl-countdown')].filter((n) => n.offsetParent).map((n) => n.querySelector('.sl-note-text').textContent)).catch(() => []);
  /* With Antigravity on the New bar and its hourglass on, a temporary conversation New in tab opens, that answered
     `words` and was closed: { id, ok } once its notification says it was closed, null when one of those did not come. */
  const newTemp = async (v, words) => {
    await sl.show();
    const on = await until(async () => ((await sl.newAgent()) === 'Antigravity' ? hourglass() : null), 10000);
    check(!!on && on.disabled === false && /^Temporary conversation: off\./.test(on.label), `agy ${v}: with Antigravity on the New bar, the hourglass can be turned on`, on);
    if (!on || on.disabled) return null;
    await sl.sl.locator('.sl-new-temp').click();
    const before = (await k.tabs()).map((x) => x.id);
    await sl.sl.locator('.sl-new-half[data-where="tab"]').click();
    const tid = await until(async () => { const x = (await k.tabs()).find((y) => y.active && !before.includes(y.id)); return x ? x.id : null; }, 30000);
    const tf = tid ? await until(() => k.pageOf(tid), 30000) : null;
    check(!!tid && !!tf, `agy ${v}: New in tab with the hourglass on opens a new Antigravity conversation in a tab`, await k.tabs());
    if (!tid || !tf) return null;
    made.push(tid);
    const temp = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower; return ap.isTemporary("antigravity", arg);', tid).catch(() => null);
    check(temp === true, `agy ${v}: Agent Tower has it as a temporary conversation`, temp);
    await k.send(tf, words);
    const ok = await answered(tid);
    await k.close(tid);
    const toast = await until(async () => ((await toasts()).find((x) => x.includes('Temporary conversation')) || null), 15000, 300);
    check(!!ok && !!toast && toast.includes('Delete Now'), `agy ${v}: closed once its turn ended, it says it will be deleted, with Delete Now`, { toast, toasts: await toasts() });
    return toast ? { id: tid } : null;
  };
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
    const t1 = await newTemp('1.5.32', 'a temporary one');
    if (t1) {
      await clickToast('Temporary conversation', 'Delete Now');
      const tgone = await until(() => (gone(t1.id) ? true : null), 20000, 300);
      check(!!tgone, 'agy 1.5.32: Delete Now deletes it as agy keeps it: its record and file are gone', { kept: kept(), file: fs.existsSync(fileOf(t1.id)) });
      if (tgone) made.splice(made.indexOf(t1.id), 1);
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
        const buttons = said.length ? await toastButtons('Couldn’t delete “one an old agy keeps”') : null;
        check(JSON.stringify(buttons) === JSON.stringify(['How to Update']), `agy ${OLD}, ${which} theme: the notification has How to Update, as the warning about an old agy does`, buttons);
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
          const expect = `An error notification at the bottom right, in a ${which} theme: "Couldn’t delete “one an old agy keeps”: ${WHY}", and under it one button, How to Update. Its words readable ${which === 'light' ? 'dark on light' : 'light on dark'}, none cut off. Not: a dialog, a Delete button, or two such notifications.`;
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

    // AD5. agy 1.6.7: one closed here is deleted at once; one another agy process has open is refused at once.
    await clear();
    await channel(NEW);
    const c = await answeredAndClosed('one agy 1.6.7 lists as idle');
    check(!!c && kept().includes(c) && fs.existsSync(fileOf(c)), `agy ${NEW}: a conversation answered and closed`, { id: c, kept: kept() });
    if (c) {
      await sl.show();
      check(!!await listed(c), `agy ${NEW}: the list has its row`, await sl.rows().catch(() => null));
      const d = await deleteRow(c);
      const at = Date.now();
      if (d.asked) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click().catch(() => {});
      const cgone = await until(() => (gone(c) ? true : null), 30000, 300);
      const took = Date.now() - at;
      const errors = (await toasts()).filter((x) => x.includes('Couldn’t delete'));
      check(!!d.asked && !!cgone && took < 10000 && !!await unlisted(c) && !errors.length, `agy ${NEW}: Delete... right after closing it deletes it at once, its row too, and says no error`,
        { d, took, kept: kept(), file: fs.existsSync(fileOf(c)), errors });
      if (cgone) made.splice(made.indexOf(c), 1);
    }
    const e = await answeredAndClosed('one another agy has open');
    check(!!e && kept().includes(e), `agy ${NEW}: another conversation answered and closed`, { id: e, kept: kept() });
    if (e) {
      await clear();
      await channel(NEW, { FAKE_AGY_ACTIVE: e });
      await sl.show();
      check(!!await listed(e), `agy ${NEW}: the list has its row`, await sl.rows().catch(() => null));
      const d = await deleteRow(e);
      const at = Date.now();
      if (d.asked) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click().catch(() => {});
      const said = await until(async () => { const x = (await toasts()).filter((y) => y.includes('Couldn’t delete “one another agy has open”')); return x.length ? x : null; }, 30000, 300) || [];
      const took = Date.now() - at;
      check(said.length === 1 && took < 10000 && /Antigravity CLI left it in place, as it leaves a conversation another Antigravity CLI or app process has open: No conversations matched\. Skipped 1 conversation\(s\) locked or marked active in summaries\./.test(said[0])
        && !said[0].includes('after Agent Tower closed it') && kept().includes(e) && fs.existsSync(fileOf(e)),
      `agy ${NEW}: one another agy process has open is refused at once with agy's words, not as one Agent Tower just closed, and stays`, { d, said, took, toasts: await toasts(), kept: kept() });
      await clear();
      await channel(NEW);
      await sl.show();
      const d2 = await deleteRow(e);
      if (d2.asked) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click().catch(() => {});
      const egone = await until(() => (gone(e) ? true : null), 20000, 300);
      check(!!d2.asked && !!egone, `agy ${NEW}: once nothing else has it open, Delete... deletes it`, { d2, kept: kept() });
      if (egone) made.splice(made.indexOf(e), 1);
    }

    // AD6. agy 1.6.7 whose clean fails: Delete Now on a temporary conversation says so once and does not try again.
    await clear();
    await channel(NEW, { FAKE_AGY_CLEAN: 'fail' });
    const t2 = await newTemp(NEW, 'a temporary one that fails');
    if (t2) {
      await clickToast('Temporary conversation', 'Delete Now');
      const failed = () => toasts().then((x) => x.filter((y) => y.includes('Couldn’t delete “a temporary one that fails”')));
      const said = await until(async () => { const x = await failed(); return x.length ? x : null; }, 20000, 300) || [];
      await sl.show();
      const line = await until(async () => ((await countdowns()).find((x) => x.includes('a temporary one that fails')) || null), 10000, 300);
      check(said.length === 1 && said[0].includes('Antigravity CLI could not delete it: it exited with code 1: Error: the conversation database could not be opened')
        && line === '"a temporary one that fails" couldn’t be deleted.' && kept().includes(t2.id) && fs.existsSync(fileOf(t2.id)),
      `agy ${NEW}: Delete Now on a temporary conversation whose clean fails says so once, with agy's words, and its line above the list says it was not deleted`, { said, line, lines: await countdowns(), toasts: await toasts() });
      if (line) {
        await page.mouse.move(2, 450);
        await shot('antigravity-delete-03-temp-not-deleted', { on: page, part: SIDEBAR, features: ['antigravity-delete'],
          expect: 'Agent Tower\'s session list in the side bar, with a line above the list reading "a temporary one that fails" couldn\u2019t be deleted., the title in double quotes, and its Keep, Delete Now and Open buttons after it. No minutes counting down on that line, no words cut off, nothing overlapping.' });
      }
      await sleep(12000);
      const later = await failed();
      check(later.length <= 1 && kept().includes(t2.id) && ((await countdowns()).some((x) => x === '"a temporary one that fails" couldn’t be deleted.')),
        `agy ${NEW}: nothing is tried again by itself: no second notice, the conversation and its line stay`, { later, lines: await countdowns() });
      await clear();
      await channel(NEW);
      await sl.show();
      const pressed = await sl.sl.evaluate((key) => { const b = [...document.querySelectorAll('.sl-countdown .sl-note-btn')].find((x) => x.dataset.tempKey === key && x.dataset.tempAct === 'deleteNow'); if (b) { b.click(); return true; } return false; }, JSON.stringify([SOURCE, t2.id])).catch(() => false);
      const t2gone = await until(() => (gone(t2.id) ? true : null), 20000, 300);
      const after = await until(async () => (!(await countdowns()).some((x) => x.includes('a temporary one that fails')) ? true : null), 10000, 300);
      check(pressed && !!t2gone && !!after, `agy ${NEW}: once the clean works, the line's Delete Now deletes it, and the line goes`, { pressed, kept: kept(), lines: await countdowns() });
      if (t2gone) made.splice(made.indexOf(t2.id), 1);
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
