// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning about an agy older than 1.5.20 (chat/src/host/agy-prune-notice.js), for test/vscode/chat/run.js on the
 * stand-in agy (lib/agy.js), whose channel argument --fake-version=<x.y.z> makes `--version` print that version
 * (test/fake-agy.js). The versions are made up for each run, as the window's global state keeps those told about.
 *
 *   AO1  on a version before 1.5.15, in a light theme, a new Antigravity conversation opens and a warning notification
 *        says the version deletes all but the 500 most recent saved conversations, with How to Update; the conversation
 *        answers while it is shown
 *   AO2  another conversation on the same version: it answers, and nothing is said again
 *   AO3  on another version before 1.5.15, in a dark theme: said once more
 *   AO4  on a version from 1.5.15 to 1.5.19, in the dark theme and then the light one: the other warning, that the
 *        version lists the Antigravity app's conversations, which fail when sent a message; once only
 *   AO5  on the stand-in's own version, 1.5.32: nothing is said
 * The channel, the theme, the tabs and the notifications are put back.
 */
const path = require('path');
const agy = require('./agy');

const TOAST = '.notifications-toasts .notification-toast';
const PRUNES = 'deletes all but your 500 most recent saved conversations';
const LISTS = "lists the Antigravity app's conversations along with its own";
const UPDATE = 'Update agy to 1.5.20 or later';
const BUTTON = 'How to Update';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const WORKBENCH = { light: 'vs', dark: 'vs-dark' };

/* t: { page, call, ext, check, shot, until, sleep, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const log = path.join(root, 'antigravity-old-agy.jsonl');
  const n = Date.now() % 100000;
  const OLD = `1.4.${n}`;
  const OTHER = `1.3.${n}`;
  const LISTING = `1.5.${15 + (n % 5)}`;
  /* The stand-in's channel playing version `v` (its own when none), with a first conversation number of its own. */
  const channel = (v) => k.setting(agy.SETTING, [{ name: 'Stand-in agy', program: process.execPath, args: v ? [agy.FAKE_AGY, `--fake-version=${v}`] : [agy.FAKE_AGY],
    env: { FAKE_AGY_FIRST: String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1), FAKE_AGY_LOG: log } }]);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const toasts = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), TOAST).catch(() => []);
  /* The warnings shown about version `v`, and any shown about another agy. */
  const told = async (v) => (await toasts()).filter((x) => (x.includes(PRUNES) || x.includes(LISTS)) && x.includes(`(agy) ${v} `));
  const anyTold = async () => (await toasts()).filter((x) => x.includes(PRUNES) || x.includes(LISTS));
  const setTheme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const snap = (id) => ext('return api.test.snapshot(arg);', id).catch(() => null);
  /* A new conversation's tab and page, and whether agy answered `words` sent there. */
  const openAndAsk = async (words) => {
    const o = await k.open();
    if (!o.f) return { ...o, answered: false };
    await k.send(o.f, words);
    const done = await until(async () => { const s = await snap(o.id); return s && s.activity === 'stopped' && s.lastReplyAt ? s : null; }, 30000, 300);
    return { ...o, answered: !!done };
  };
  const made = [];
  try {
    await clear();

    // AO1. A version before 1.5.15, in a light theme: one warning, and the conversation answers meanwhile.
    await setTheme('light');
    await channel(OLD);
    const a = await openAndAsk('text on an old agy');
    if (a.id) made.push(a.id);
    const one = await until(async () => { const x = await told(OLD); return x.length ? x : null; }, 20000, 300) || [];
    check(one.length === 1 && one[0].includes(PRUNES) && one[0].includes(BUTTON) && one[0].includes(UPDATE),
      `old agy ${OLD}: opening an Antigravity conversation shows one warning that it ${PRUNES}, asking for 1.5.20, with ${BUTTON}`, { toasts: await toasts() });
    check(!!a.f && a.answered, `old agy ${OLD}: the conversation opens and agy answers while the warning is shown`, { id: a.id, snapshot: a.id ? await snap(a.id) : null });
    if (one.length) {
      await page.mouse.move(2, 450);
      await shot('antigravity-old-agy-01-light', { on: page, part: '.notifications-toasts', features: ['antigravity-old-agy'], expect: `A warning notification at the bottom right, in a light theme, with the time in square brackets first: "Antigravity CLI (agy) ${OLD} ${PRUNES} each time it starts, including conversations pinned or archived in Agent Tower. ${UPDATE}." and a "${BUTTON}" button. Not: a modal dialog, cut-off words, or two such notifications.` });
    }
    await k.close(a.id);
    await clear();

    // AO2. The same version again: nothing is said.
    const b = await openAndAsk('text on the same old agy');
    if (b.id) made.push(b.id);
    check(!!b.f && b.answered && (await told(OLD)).length === 0, `old agy ${OLD} again: the next conversation answers and nothing is said about the version again`, { toasts: await toasts() });
    await k.close(b.id);
    await clear();

    // AO3. Another version before 1.5.15, in a dark theme: said once more.
    await setTheme('dark');
    await channel(OTHER);
    const c = await openAndAsk('text on another old agy');
    if (c.id) made.push(c.id);
    const two = await until(async () => { const x = await told(OTHER); return x.length ? x : null; }, 20000, 300) || [];
    check(two.length === 1 && two[0].includes(PRUNES) && c.answered, `another old agy ${OTHER}: the warning is shown once more, for that version, and the conversation answers`, { toasts: await toasts() });
    if (two.length) {
      await page.mouse.move(2, 450);
      await shot('antigravity-old-agy-02-dark', { on: page, part: '.notifications-toasts', features: ['antigravity-old-agy'], expect: `The same warning notification in a dark theme, naming agy ${OTHER}, with its "${BUTTON}" button, its words readable light on dark. Not: a modal dialog or cut-off words.` });
    }
    await k.close(c.id);
    await clear();

    // AO4. A version from 1.5.15 to 1.5.19: the other warning, once.
    await channel(LISTING);
    const d = await openAndAsk('text on a listing agy');
    if (d.id) made.push(d.id);
    const three = await until(async () => { const x = await told(LISTING); return x.length ? x : null; }, 20000, 300) || [];
    check(three.length === 1 && three[0].includes(LISTS) && three[0].includes('trajectory not found') && !three[0].includes(PRUNES) && three[0].includes(UPDATE) && three[0].includes(BUTTON) && d.answered,
      `agy ${LISTING}: the warning says it ${LISTS}, which fail with "trajectory not found", asks for 1.5.20, and the conversation answers`, { toasts: await toasts() });
    if (three.length) {
      await page.mouse.move(2, 450);
      await shot('antigravity-old-agy-03-listing-dark', { on: page, part: '.notifications-toasts', features: ['antigravity-old-agy'], expect: `A warning notification at the bottom right, in a dark theme: "Antigravity CLI (agy) ${LISTING} ${LISTS}, and they appear in Agent Tower but fail with "trajectory not found" when you send a message. ${UPDATE}." and a "${BUTTON}" button. Not: the words about deleting conversations, a modal dialog or cut-off words.` });
      await setTheme('light');
      if ((await told(LISTING)).length === 1) {
        await page.mouse.move(2, 450);
        await shot('antigravity-old-agy-04-listing-light', { on: page, part: '.notifications-toasts', features: ['antigravity-old-agy'], expect: `The same notification about agy ${LISTING} in a light theme, its words dark on light, with its "${BUTTON}" button. Not: cut-off words.` });
      }
    }
    await k.close(d.id);
    await clear();
    const e = await openAndAsk('text on the same listing agy');
    if (e.id) made.push(e.id);
    check(!!e.f && e.answered && (await told(LISTING)).length === 0, `agy ${LISTING} again: the next conversation answers and nothing is said about the version again`, { toasts: await toasts() });
    await k.close(e.id);
    await clear();

    // AO5. The stand-in's own version, 1.5.32: nothing is said.
    await channel('');
    const f = await openAndAsk('text on a current agy');
    if (f.id) made.push(f.id);
    check(!!f.f && f.answered && !(await anyTold()).length, 'agy 1.5.32: the conversation answers and no warning about agy is shown', { toasts: await toasts() });
  } finally {
    for (const id of made) await k.close(id);
    await clear();
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
