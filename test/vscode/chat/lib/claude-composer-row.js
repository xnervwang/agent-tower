// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's message box and its row of buttons as the Claude Code panel's new look has them, for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js, with its profile), in Dark Modern
 * and Light Modern:
 * the / button's tooltip is "Show command menu (/)"; with nothing to send, the send button is in Plan the theme's
 * accent at 18% with its arrow the accent 70% over the box's raised background, and in Accept edits the text's ink at
 * 10% (7% in a light theme) with its arrow the ink 40% over it, each unlike the orange of Manual; the mode button, with
 * the keyboard on its list, is ringed whole by a 1px solid line and the list in it is not; a recent session's row and
 * its time have no tooltip, its title does. With the / button's menu open and the keyboard in its filter the box keeps
 * its mode's colour on its edge (Dark Modern); with the model menu open from a click its edge is the contrast border with
 * no ring (Default High Contrast). While a turn runs (helper/stand-in-turns/t1-menu-hold.js) with the box empty only the
 * stop button shows; with words typed only the send button, and the working line says "Esc to stop", drawn and for a
 * screen reader; a message sent then waits in the queue with Remove from queue and Send now only. Colours are compared
 * as the page resolves them, against the same mixes of the theme's variables computed there. The theme and the
 * channel setting are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit } = require('./t1-menu');
const HOLD = require('../helper/stand-in-turns/t1-menu-hold');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const QUEUED = '[turn:echo] Queued behind the running turn.';

/* In the page: the send button's fill and ink and the fill of its arrow's mask, with the mode `mode` named on the body,
   and beside them the mixes the panel's new look gives them, worked out from the theme's variables, and the fill
   without the mode, as Manual has it. */
function sendIn(mode) {
  const send = document.getElementById('send');
  if (!send || send.hidden || !send.classList.contains('empty')) return { shown: false };
  const was = document.body.dataset.clMode;
  const probe = document.createElement('span');
  probe.style.cssText = 'position: absolute; width: 1px; height: 1px; visibility: hidden;';
  send.parentElement.append(probe);
  const light = document.body.classList.contains('vscode-light');
  const mix = mode === 'plan'
    ? ['color-mix(in srgb, var(--cc-theme-accent) 18%, transparent)', 'color-mix(in srgb, var(--cc-theme-accent) 70%, var(--box-raised, var(--at-raised)))']
    : [`color-mix(in srgb, var(--vscode-foreground) ${light ? 7 : 10}%, transparent)`, 'color-mix(in srgb, var(--vscode-foreground) 40%, var(--box-raised, var(--at-raised)))'];
  probe.style.backgroundColor = mix[0];
  probe.style.color = mix[1];
  delete document.body.dataset.clMode;
  const manual = getComputedStyle(send).backgroundColor;
  document.body.dataset.clMode = mode;
  const c = getComputedStyle(send), p = getComputedStyle(probe);
  const mark = send.querySelector('.codicon');
  const out = { shown: true, fill: c.backgroundColor, ink: c.color, arrow: mark ? getComputedStyle(mark).backgroundColor : null, wantFill: p.backgroundColor, wantInk: p.color, manual };
  probe.remove();
  if (was === undefined) delete document.body.dataset.clMode; else document.body.dataset.clMode = was;
  return out;
}
/* Whether `width`, a computed outline width, is the page's 1px line at device pixel ratio `dpr`: the browser rounds
   the line down to whole device pixels, at least one, so 1px reads back as that width in CSS pixels (1.44px at a ratio
   of about 0.69). */
function oneDevicePixel(width, dpr) {
  const w = parseFloat(width), r = Number(dpr) || 1;
  return w === 1 || Math.abs(w - Math.max(1, Math.floor(r)) / r) < 0.01;
}
/* In the page: the mode button's ring and its list's with the keyboard on the list, or null where the page lists no
   modes. */
function modeRing() {
  const select = document.getElementById('mode');
  const pick = select && select.closest('.mode-pick');
  if (!pick || select.hidden || !pick.getClientRects().length) return null;
  select.focus({ focusVisible: true });
  const p = getComputedStyle(pick), s = getComputedStyle(select);
  const out = { focused: document.activeElement === select && select.matches(':focus-visible'), pick: [p.outlineStyle, p.outlineWidth], select: s.outlineStyle, dpr: devicePixelRatio };
  select.blur();
  return out;
}

/* In the page, while a turn may be running: which of the stop and send buttons shows, the working line's two copies
   of "Esc to stop" (one for a screen reader, one drawn with its key), and each queued message's buttons. */
function readRunning() {
  const text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const st = document.getElementById('status');
  const said = st && st.querySelector('.stop-said'), hint = st && st.querySelector('.stop-hint');
  return { status: document.body.dataset.status || '', working: !!st && !st.hidden && st.classList.contains('working'),
    stop: shown(document.getElementById('stop')), send: shown(document.getElementById('send')),
    said: said && !said.hidden && said.parentNode === st ? text(said) : null,
    hint: shown(hint) ? text(hint) : null, key: hint && shown(hint) ? text(hint.querySelector('kbd')) : null,
    queued: [...document.querySelectorAll('#queued .queued-msg')].map((r) => [...r.querySelectorAll('.queued-act')].map((b) => b.getAttribute('aria-label'))),
    input: document.getElementById('input').value, inInput: document.activeElement === document.getElementById('input'), pageFocus: document.hasFocus(),
    log: (document.getElementById('log') || {}).textContent || '' };
}

/* In the page: the colours of the message box's bottom and left edges, its outline and the ring drawn under the auto
   mode line, the box's mode colour and the contrast border as the page resolves them, which menu is open and where the
   focus is, and whether every transition in the box has finished. */
function readEdge() {
  const box = document.getElementById('composer');
  const s = getComputedStyle(box);
  const probe = document.createElement('span');
  box.append(probe);
  probe.style.color = 'var(--box-mode)';
  const mode = getComputedStyle(probe).color;
  probe.style.color = 'var(--at-hairline-strong)';
  const rest = getComputedStyle(probe).color;
  probe.remove();
  const open = (id) => { const m = document.getElementById(id); return !!m && !m.hidden; };
  const a = document.activeElement;
  return { bottom: s.borderBottomColor, left: s.borderLeftColor, outline: s.outlineStyle, ring: getComputedStyle(box, '::after').content, mode, rest,
    menu: open('menu'), models: open('modelMenu'), inFilter: !!a && a.classList.contains('menu-filter'), inInput: !!a && a.id === 'input',
    settled: box.getAnimations({ subtree: true }).every((x) => x.playState !== 'running') };
}

/* In the page: the / button's tooltip and the first recent session's tooltips, the row's, its title's and its time's. */
function tips() {
  const row = document.querySelector('#recent .recent-row');
  const t = (e) => (e ? e.getAttribute('title') : undefined);
  return { slash: t(document.getElementById('slashBtn')), recent: row ? { row: t(row), title: t(row.querySelector('.recent-title')), time: t(row.querySelector('.recent-meta')) } : null };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg[0], arg[1], vscode.ConfigurationTarget.Global); return true;', [key, value]);
  const log = path.join(root, 'claude-composer-row.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in composer row', 'claude-composer-row', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* Whether the page has the focus, the editor group focused again where it has not, once more where VS Code kept the
       focus on the webview's outer frame. */
    const pageFocused = async () => {
      const has = () => f.evaluate(() => document.hasFocus()).catch(() => false);
      for (let i = 0; i < 3; i++) {
        if (i) await call('await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup"); return true;').catch(() => {});
        if (await until(async () => ((await has()) ? true : null), i ? 5000 : 300, 100)) return true;
      }
      return false;
    };
    const tip = await f.evaluate(tips);
    check(tip.slash === 'Show command menu (/)', 'the / button\'s tooltip is "Show command menu (/)", as the panel\'s', tip);
    if (tip.recent) check(tip.recent.row === null && tip.recent.time === null && !!tip.recent.title, 'a recent session has a tooltip on its title only, not on its row or its time', tip.recent);

    for (const [name, idOf, kind] of THEMES) {
      await setting('workbench.colorTheme', idOf);
      const shown = await until(async () => (await f.evaluate((k1) => document.body.classList.contains(k1), kind)) || null, 15000, 200);
      if (!check(!!shown, `(${name}) the page is drawn in ${idOf}`, await f.evaluate(() => document.body.className))) continue;
      for (const mode of ['plan', 'acceptEdits']) {
        const s = await f.evaluate(sendIn, mode);
        check(s.shown && s.fill === s.wantFill && s.ink === s.wantInk && s.arrow === s.wantInk && s.fill !== s.manual,
          `(${name}) with nothing to send in ${mode === 'plan' ? 'Plan' : 'Accept edits'} the send button takes the mode's tint and its drawn arrow the mode's colour, as the panel's, not Manual's orange`, s);
      }
      /* The keyboard can be on the mode's list only while the page has the focus: VS Code hands the focus to a webview in
         two parts and now and then drops the second, leaving it on the webview's outer frame (lib/focus-back.js), so the
         editor group is focused again until the page has it, twice at most. */
      const focused = await pageFocused();
      check(focused, `(${name}) the page has the focus before the keyboard goes on the mode's list`, await f.evaluate(() => document.hasFocus()).catch(() => null));
      const ring = focused ? await f.evaluate(modeRing) : null;
      if (ring) check(ring.focused && ring.pick[0] === 'solid' && oneDevicePixel(ring.pick[1], ring.dpr) && ring.select === 'none',
        `(${name}) with the keyboard on the mode's list the whole mode button is ringed, not the list in it`, ring);
      if (name === 'dark') {
        await f.evaluate(() => { document.body.dataset.clModeWas = document.body.dataset.clMode || ''; document.body.dataset.clMode = 'plan'; });
        await shot('claude-composer-row-01-plan-dark', { features: ['claude-composer-row'],
          expect: 'An empty Claude Code conversation in Dark Modern with the page marked as in plan mode. At the bottom right of the message box the send button is a faint blue square with a dimmer blue up arrow; it is not orange.',
          note: 'Only the page\'s mode mark is set, so the mode button may still name another mode.' });
        await f.evaluate(() => { const w = document.body.dataset.clModeWas; delete document.body.dataset.clModeWas; if (w) document.body.dataset.clMode = w; else delete document.body.dataset.clMode; });
      }
    }

    /* The message box's edge while one of its menus is open. */
    const themed = async (idOf, test) => { await setting('workbench.colorTheme', idOf); return !!await until(async () => (await f.evaluate(test)) || null, 15000, 200); };
    const edgeWhen = (pred) => until(async () => { const x = await f.evaluate(readEdge); return x.settled && pred(x) ? x : null; }, 5000, 100);
    const closed = (key) => until(async () => { const x = await f.evaluate(readEdge); return !x[key] ? x : null; }, 5000, 100);
    if (await themed('Default Dark Modern', () => document.body.classList.contains('vscode-dark') && !document.body.classList.contains('vscode-high-contrast'))) {
      await f.click('#input');
      await f.click('#slashBtn');
      const e = await edgeWhen((x) => x.menu && x.inFilter);
      check(!!e && e.bottom === e.mode && e.left === e.mode && e.mode !== e.rest,
        "(dark) with the / button's menu open and the keyboard in its filter, the message box keeps its mode's colour on its edge, as in the panel", e || await f.evaluate(readEdge));
      await shot('claude-composer-row-02-menu-edge-dark', { features: ['claude-composer-row'],
        expect: 'A Claude Code conversation in Dark Modern with the command menu open over the message box and its filter field at the top of the menu holding the keyboard. The message box under the menu keeps the orange edge it has while it is being typed in; it is not the faint grey edge of a box at rest.' });
      await f.press('#menu .menu-filter', 'Escape').catch(() => {});
      if (!await closed('menu')) await f.click('#input');
    }
    if (await themed('Default High Contrast', () => document.body.classList.contains('vscode-high-contrast') && !document.body.classList.contains('vscode-high-contrast-light'))) {
      await f.click('#input');
      await f.click('#model');
      const e = await edgeWhen((x) => x.models);
      check(!!e && e.bottom === e.rest && e.left === e.rest && e.outline === 'none' && e.ring === 'none',
        '(high contrast) with the model menu open from a click, the message box has the contrast border for its edge and no focus ring, as in the panel', e || await f.evaluate(readEdge));
      await f.press('#model', 'Escape').catch(() => {});
      if (!await closed('models')) await f.click('#input');
    }

    /* While a turn runs: which button takes the send button's place, "Esc to stop", and the queued message's buttons. */
    if (await themed('Default Dark Modern', () => document.body.classList.contains('vscode-dark') && !document.body.classList.contains('vscode-high-contrast'))) {
      const release = path.join(root, 'claude-composer-row-release');
      const sent = await k.send(f, log, `[turn:t1-menu-hold] ${release}`);
      const holding = await until(async () => { const x = await f.evaluate(readRunning); return x.working && x.log.includes(HOLD.HOLDING) ? x : null; }, 30000, 200);
      if (check(sent && !!holding, "a message starts the stand-in's turn that runs until the step releases it", holding || await f.evaluate(readRunning))) {
        check(holding.stop && !holding.send && holding.said === null && holding.hint === null,
          'while the turn runs with the box empty only the stop button shows, and the working line has no "Esc to stop"', holding);
        await f.fill('#input', QUEUED);
        const typed = await until(async () => { const x = await f.evaluate(readRunning); return x.input === QUEUED && !x.stop && x.send && x.said && x.hint ? x : null; }, 5000, 100);
        check(!!typed && typed.said === 'Esc to stop' && typed.hint === 'Esc to stop' && typed.key === 'Esc',
          'with words typed while the turn runs only the send button shows, and the working line says "Esc to stop" (Esc drawn as a key) and tells a screen reader the same, as in the panel', typed || await f.evaluate(readRunning));
        await shot('claude-composer-row-03-typed-running', { features: ['claude-composer-row'],
          expect: `A Claude Code conversation in Dark Modern with a turn running: the reply "${HOLD.HOLDING}", under it the working line with its three dots and a verb, and at that line's right end, in small grey words, "Esc to stop" with Esc drawn as a key. The message box holds "${QUEUED}" and has one button in the send button's place, the up arrow; there is no square stop button beside it.` });
        await f.press('#input', 'Enter');
        const queued = await until(async () => { const x = await f.evaluate(readRunning); return x.queued.length === 1 && x.queued[0].length > 0 && !x.input ? x : null; }, 10000, 200);
        check(!!queued && JSON.stringify(queued.queued[0]) === JSON.stringify(['Remove from queue', 'Send now']) && queued.stop && !queued.send && queued.hint === null && queued.said === null,
          'the message sent while the turn runs waits in the queue with two buttons, Remove from queue and Send now, as in the panel, not Edit; with the box empty again the stop button is back and "Esc to stop" is gone', queued || await f.evaluate(readRunning));
        await f.hover('#queued .queued-msg').catch(() => {});
        await shot('claude-composer-row-04-queued', { features: ['claude-composer-row'],
          expect: `The same conversation, its turn still running, with the pointer over the queued message "${QUEUED}" at the end of the conversation: at the queued row's right there are exactly two small buttons, a bin (Remove from queue) and an up arrow (Send now); no pencil (Edit). The message box is empty and the square stop button is back in the send button's place; the working line has no "Esc to stop".` });
      }
      fs.writeFileSync(release, '');
      const done = await until(async () => {
        const x = await f.evaluate(readRunning);
        return x.status === 'idle' && x.queued.length === 0 && x.log.includes(HOLD.RELEASED) && x.log.split('Queued behind the running turn.').length > 2 ? x : null;
      }, 30000, 300);
      check(!!done, 'once the step lets the turn go it ends, and the queued message is sent and answered', done || await f.evaluate(readRunning));
    }
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await setting('workbench.colorTheme', themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run };
