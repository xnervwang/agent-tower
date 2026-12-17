// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines across a Claude Code page's log on a switch of model, across a reload, for test/vscode/chat/run.js, on the
 * stand-in claude program (lib/t3-replies-common.js) with the profile stand-in-profiles/claude-switch-reload.js, which
 * lists models as Claude Code lists them when its settings name a model for each family (each family's row by its
 * alias, "sonnet") and says "Set model to `sonnet (claude-sonnet-5-5)`" after a switch to one, as the program does. The
 * conversation runs in the conversation host (agentTower.chat.runInBackground), which keeps its events across a reload:
 *   SR1  Sonnet 5.5 picked from the menu after a reply, then Default: the lines read "Switched to Sonnet 5.5" and
 *        "Switched to Opus 5.5", both plain words with no chevron after them, as words that fit on their line are
 *   SR2  after the window reloads, the page drawn again from the events the host kept reads the same two lines, not
 *        "Switched to sonnet": the page draws its log before the model list comes, and names the line by what the
 *        program said it set, then by the list once it comes
 *   SR3  after the page alone reloads, the same
 * in a dark theme and then a light one, the lines' words, colour and size the same before the reload and after it.
 * The channel setting, the host setting and the theme are put back as they were, and the host is stopped.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const PROFILE = 'claude-switch-reload';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DEFAULT = 'claude/default';
const SONNET = 'claude/sonnet';
const WANT = ['Switched to Sonnet 5.5', 'Switched to Opus 5.5'];

/* In the page: the model button, whether the model menu is open and its rows, and the lines across the log on a
   switch of model: their label's words as drawn (not the short words a line keeps hidden for a narrow page), its colour
   and size as the page resolves its theme's variables, and whether it is a button with a chevron and its full words
   fit in the room its waves leave them. */
function readLines() {
  const b = document.getElementById('model');
  const menu = document.getElementById('modelMenu');
  const open = !!menu && !menu.hidden;
  return {
    theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '',
    current: b ? b.dataset.current || '' : '', open,
    rows: open ? [...menu.querySelectorAll('.model-row')].filter((r) => r.getClientRects().length).map((r) => r.dataset.modelId || '') : [],
    lines: [...document.querySelectorAll('#log .switch-line')].filter((e) => e.getClientRects().length).map((e) => {
      const label = e.querySelector('.switch-label') || e;
      const cs = getComputedStyle(label);
      const full = document.createRange();
      full.selectNodeContents(label.querySelector('.switch-full') || label);
      const chevron = label.querySelector('.switch-chevron');
      return { words: label.innerText.replace(/\s+/g, ' ').trim(), color: cs.color, size: parseFloat(cs.fontSize),
        button: label.getAttribute('role') === 'button', chevron: !!chevron && chevron.getClientRects().length > 0,
        fits: full.getBoundingClientRect().width + 1 <= e.getBoundingClientRect().width - 2 * (32 + 10) };
    }),
  };
}

/* t: { page, call, ext, check, shot, until, reload, home, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, reload, home } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const log = path.join(t.root, 'claude-switch-reload-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);

  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  if (!check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, after a reload the chat pages use the conversation host')) {
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
    return;
  }
  await theme(DARK);
  const c = await common.open(t, 'switch-reload', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_SWITCH_RELOAD_LOG: log });
  const read = () => c.f.evaluate(readLines);
  /* The page's state once `ok` holds for it, or null after `ms`. */
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const words = (r) => (r ? r.lines.map((l) => l.words) : []);
  const reads = (r, tag) => !!r && r.theme === tag && !r.open && words(r).join('|') === WANT.join('|');
  /* The page found again after a reload: its tab opened again where VS Code did not draw it. */
  const again = async () => {
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    return f;
  };
  try {
    if (!c) return;
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));

    // SR1. Sonnet 5.5 picked, then Default.
    const pick = async (id, n) => {
      await pointerAway(page, c.f, until);
      await c.f.click('#model');
      await when((r) => r.open && r.rows.includes(DEFAULT) && r.rows.includes(SONNET));
      const before = moved().length;
      await c.f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
      await until(() => (moved().slice(before).includes(id.replace(/^claude\//, '')) ? true : null), 15000, 200);
      return when((r) => !r.open && r.current === id && r.lines.length === n);
    };
    const onSonnet = await pick(SONNET, 1);
    check(!!onSonnet && words(onSonnet)[0] === WANT[0], `Sonnet 5.5 picked from the menu, listed by its alias "sonnet", draws a line that reads "${WANT[0]}"`,
      { state: onSonnet || await read(), moved: moved() });
    const back = await pick(DEFAULT, 2);
    check(!!back && words(back)[1] === WANT[1], `Default picked again draws a line that reads "${WANT[1]}"`, { state: back || await read(), moved: moved() });
    const before = await when((r) => reads(r, 'dark'));
    check(!!before, `dark: before the reload the two lines read "${WANT.join('" and "')}"`, before || await read());
    const lines = (before || await read()).lines;
    check(lines.length === 2 && lines.every((l) => l.fits && !l.button && !l.chevron),
      'both lines\' words fit on their lines, so both are plain words, with no chevron after them and no button', lines);
    await c.f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; });
    await shot('claude-switch-reload-01-before-dark', { features: ['claude-switch-reload'], part: common.EDITOR,
      expect: `A Claude Code chat tab in a dark theme: the first message and its one-word reply READY, then two lines across the log, each a short grey name between two grey wavy lines: "${WANT[0]}" and under it "${WANT[1]}". The message box at the foot is empty and no menu is open.` });

    // SR2. The window reloads: the page drawn again from the events the host kept.
    await reloaded();
    if (!check(!!(await again()), 'after the window reloads the conversation\'s tab has its page again')) return;
    const after = await when((r) => reads(r, 'dark'), 30000);
    const now = after || await read();
    check(!!after, `dark: after the window reloads the two lines read "${WANT.join('" and "')}" again, not "Switched to sonnet"`, now);
    check(!words(now).some((w) => /^Switched to sonnet\b/.test(w)), 'no line names the model by its alias "sonnet"', words(now));
    const same = (a, b) => !!a && !!b && a.lines.length === b.lines.length && a.lines.every((l, i) => l.color === b.lines[i].color && Math.abs(l.size - b.lines[i].size) <= 0.5);
    check(same(before, after), 'and each line\'s colour and size are what they were before the reload', { before: before && before.lines, after: after && after.lines });
    await c.f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; });
    await shot('claude-switch-reload-02-after-dark', { features: ['claude-switch-reload'], part: common.EDITOR,
      unchanged: 'The two lines across the log and their words, which must read the same as before the reload.',
      expect: `The same chat tab after a window reload, in a dark theme: READY, then the two lines "${WANT[0]}" and "${WANT[1]}", each between two wavy lines, as before the reload. Not: a line that reads "Switched to sonnet" with the model's alias in lower case.` });

    // SR3. The page alone reloads, in a light theme.
    await theme(LIGHT);
    const light = await when((r) => reads(r, 'light'));
    check(!!light, `light: the two lines read "${WANT.join('" and "')}"`, light || await read());
    /* The page before the reload can stay a while after it: the mark tells it apart from the reloaded page. */
    await c.f.evaluate(() => { window.__switchReloadMark = true; });
    await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
    const fresh = await until(async () => {
      const f = await c.again(5000);
      return f && !(await f.evaluate(() => !!window.__switchReloadMark).catch(() => true)) ? f : null;
    }, 30000, 300);
    if (!check(!!fresh, 'after the page reloads the conversation\'s tab has its page again')) return;
    const redrawn = await when((r) => reads(r, 'light'), 30000);
    check(!!redrawn && !words(redrawn).some((w) => /^Switched to sonnet\b/.test(w)), `light: after the page reloads the two lines read "${WANT.join('" and "')}" again`, redrawn || await read());
    check(same(light, redrawn), 'and each line\'s colour and size are what they were before', { before: light && light.lines, after: redrawn && redrawn.lines });
    await c.f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; });
    await shot('claude-switch-reload-03-after-light', { features: ['claude-switch-reload'], part: common.EDITOR,
      unchanged: 'The two lines across the log and their words, which must read the same as before the page reloaded.',
      expect: `The same chat tab in a light theme after its page reloaded: READY, then the two lines "${WANT[0]}" and "${WANT[1]}" in grey between wavy lines. Not: "Switched to sonnet".` });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (c) await c.close();
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
    check(await ext('return api.test.usesHost();') === false, 'with the setting back off, the chat pages run their engines in the window again');
    /* The host goes, stopped the way a window hands a host over, and leaves no mark that would keep a later window from
       starting one. */
    await askHost('stop', { d }).catch(() => null);
    await until(async () => ((await askHost('conversations', { d }).catch(() => null)) === null ? true : null), 20000);
    try { fs.rmSync(d.stopped, { force: true }); } catch (_) { /* gone */ }
  }
}

module.exports = { run, readLines };
