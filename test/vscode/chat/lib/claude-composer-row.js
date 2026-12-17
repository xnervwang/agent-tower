// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's message box and its row of buttons as the Claude Code panel's new look has them, for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js), in Dark Modern and Light Modern:
 * the / button's tooltip is "Show command menu (/)"; with nothing to send, the send button is in Plan the theme's
 * accent at 18% with its arrow the accent 70% over the box's raised background, and in Accept edits the text's ink at
 * 10% (7% in a light theme) with its arrow the ink 40% over it, each unlike the orange of Manual; the mode button, with
 * the keyboard on its list, is ringed whole by a 1px solid line and the list in it is not; a recent session's row and
 * its time have no tooltip, its title does. Colours are compared as the page resolves them, against the same mixes of
 * the theme's variables worked out in the page. The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);

/* In the page: the send button's fill and ink, and the fill of the mask its arrow is drawn with, with the mode `mode`
   named on the body, the mixes the panel's new look gives them worked out from the theme's variables beside it, and
   the fill without the mode, as Manual has it. */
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
/* In the page: the mode button's ring and its list's with the keyboard on the list, or null where the page lists no
   modes. */
function modeRing() {
  const select = document.getElementById('mode');
  const pick = select && select.closest('.mode-pick');
  if (!pick || select.hidden || !pick.getClientRects().length) return null;
  select.focus({ focusVisible: true });
  const p = getComputedStyle(pick), s = getComputedStyle(select);
  const out = { focused: document.activeElement === select && select.matches(':focus-visible'), pick: [p.outlineStyle, p.outlineWidth], select: s.outlineStyle };
  select.blur();
  return out;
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
    await k.standIn('Stand-in composer row', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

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
      const ring = await f.evaluate(modeRing);
      if (ring) check(ring.focused && ring.pick[0] === 'solid' && ring.pick[1] === '1px' && ring.select === 'none',
        `(${name}) with the keyboard on the mode's list the whole mode button is ringed, not the list in it`, ring);
      if (name === 'dark') {
        await f.evaluate(() => { document.body.dataset.clModeWas = document.body.dataset.clMode || ''; document.body.dataset.clMode = 'plan'; });
        await shot('claude-composer-row-01-plan-dark', { features: ['claude-composer-row'],
          expect: 'An empty Claude Code conversation in Dark Modern with the page marked as in plan mode. At the bottom right of the message box the send button is a faint blue square with a dimmer blue up arrow; it is not orange.',
          note: 'Only the page\'s mode mark is set, so the mode button may still name another mode.' });
        await f.evaluate(() => { const w = document.body.dataset.clModeWas; delete document.body.dataset.clModeWas; if (w) document.body.dataset.clMode = w; else delete document.body.dataset.clMode; });
      }
    }
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await setting('workbench.colorTheme', themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run };
