// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the row under a Claude Code page's message box folds while there is background work, as the Claude Code panel's
 * new look folds its footer, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-map-look.js on the background profile of lib/t7-bg-kit.js): two subagents that
 * finished, one in the background and one in the foreground, and a Monitor and a command left in the background, so
 * that the agent map's pill says "2 tasks" and the button that shows one subagent's messages "Agents · 2".
 * First, before the turn and once the page has opened, the page 262px wide in plan mode, as the panel's footer with
 * the information, Focus view and sound buttons lays out then: the mode's words keep the room of "Auto"
 * (media/claude-mode-pill.css) and the fitting counts how much of them is cut off from that room, as the panel counts
 * its held words: the / button and those three go up off the buttons' line exactly where more of that room is cut than
 * shows, the mode then saying "Plan" whole (with this computer's font the cut may be smaller, and then nothing more goes
 * up). Then, in Dark Modern, the chat's group narrowed so that its page is 346, 400 and 262px wide
 * (media/composer-fit.js, media/claude-map-look.css):
 *   lifted        the pill goes up to the model's line ('agents-up', or 'pills' where that line has room for the pill
 *                 though not for 8em), and the subagent button goes up with it: on its line right after it where
 *                 nothing else went up, as the panel takes that button up with its pill; never on the buttons' line
 *   room          no part of the row runs past its inner edge
 * The layout, the theme and the tab are put back as they were.
 */
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { widthTo } = require('./editor-room');
const { RUN } = require('../helper/stand-in-turns/claude-map-look');

const WIDTHS = Object.freeze([346, 400, 262]);

/* In the page: the row's shown parts by id, each { left, right, mid }, the middle of the buttons' line, the row's inner
   right edge and its fitting. */
function readRow() {
  const tools = document.getElementById('tools');
  if (!tools) return null;
  const box = (e) => {
    if (!e || e.hidden || !e.getClientRects().length || getComputedStyle(e).display === 'none') return null;
    const b = e.getBoundingClientRect();
    return b.width > 0 ? { left: b.left, right: b.right, mid: b.top + b.height / 2 } : null;
  };
  const parts = {};
  for (const e of tools.children) {
    if (e.classList.contains('spacer')) continue;
    const b = box(e);
    if (b) parts[e.id || [...e.classList].find((c) => ['model-pill', 'send-group', 'cl-cache'].includes(c)) || e.className] = b;
  }
  const s = getComputedStyle(tools);
  const sub = document.getElementById('subBtn');
  const bg = document.getElementById('background');
  return { width: innerWidth, lowered: tools.dataset.lowered || '', fit: tools.dataset.fit || '', parts, buttons: parts.attach ? parts.attach.mid : null,
    edge: tools.getBoundingClientRect().right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth),
    label: bg ? bg.querySelector('summary').textContent.replace(/\s+/g, ' ').trim() : '', sub: sub && !sub.hidden ? sub.textContent.trim() : '',
    status: document.body.dataset.status || '', log: (document.getElementById('log') || {}).textContent || '' };
}

/* In the page: true once its mode list is filled from the options the host sends after the first rows
   (src/ui/chat-panel.js sendReset); else null. The page's HTML has an empty mode list. lib/t7-bg-kit.js gives the page
   once those rows are drawn and the row of buttons under the box is in sight, which waits for the models the host
   sends after the options, but only for OPENING_MS (media/chat.js): a host that is slower than that leaves the row in
   sight before the options may have come. */
function modesIn() {
  const mode = document.getElementById('mode');
  return !!mode && mode.options.length > 0 ? true : null;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const c = await kit.conversation(t, 'row-pills');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(readRow);
  const when = async (ok, ms = 20000) => (await until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200)) || null;
  /* Sets the chat's group to the share of the editor area that leaves its page about `px` wide, with an empty group
     beside it, and reads once the layout under the page settles (lib/editor-room.js). */
  const sizeTo = async (px) => (await widthTo({ page, call, until }, () => c.f, px, { most: 0.8, least: 0.1, tries: 6,
    hit: (w) => Math.abs(w - px) <= 2 })).width;
  try {
    // Plan mode at 262px, before any background work, once the page has its modes.
    const came = await until(() => c.f.evaluate(modesIn).catch(() => null), 30000, 100);
    const was = await c.f.evaluate(() => document.getElementById('mode').value);
    const modes = await c.f.evaluate(() => [...document.getElementById('mode').options].map((o) => o.value));
    const hasPlan = await c.f.evaluate(() => { const s = document.getElementById('mode'); if (![...s.options].some((o) => o.value === 'plan')) return false; s.value = 'plan'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; });
    if (check(hasPlan, 'the mode list has Plan', { modesCame: !!came, modes })) {
      const w = await sizeTo(262);
      /* The row has settled: the fitting's steps no longer change. */
      let last = '';
      const plan = await until(async () => { const x = await now(); const k = x && x.width === w ? x.lowered : null; if (k !== null && k === last) return x; last = k; return null; }, 15000, 400) || await now();
      const words = await c.f.evaluate(() => { const s = document.getElementById('mode'), cs = getComputedStyle(s); const x = document.createElement('canvas').getContext('2d');
        x.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; return { shown: s.clientWidth, auto: x.measureText('Auto').width, mode: document.body.dataset.clMode || '' }; });
      const off = (id) => !!plan.parts[id] && Math.abs(plan.parts[id].mid - plan.buttons) > 3;
      /* Gone up, or into the … button's menu (composer-fit.js), so not in the row. */
      const away = (id) => !plan.parts[id] || off(id);
      const menu = /\bmenu\b/.test(plan.lowered);
      /* As the panel picks its menu step: more of the held room cut than shows (composer-fit.js counts 1px less). */
      const cutHeld = words.auto - words.shown - 1;
      /* Settled: once they went up the mode has its room; where they stay, no more of the held room is cut than shows. */
      check(words.mode === 'plan' && (menu ? words.shown >= words.auto - 0.5 : cutHeld <= words.shown),
        `${w}px in plan mode: the / button and its neighbours stay only where no more of the room of "Auto" (${Math.round(words.auto * 100) / 100}px) is cut than shows (data-lowered "${plan.lowered}")`,
        { lowered: plan.lowered, words, cutHeld: Math.round(cutHeld * 100) / 100 });
      if (menu) {
        check(off('slashBtn') && ['infoBtn', 'focusBtn', 'sound'].every(away) && words.shown >= words.auto - 0.5,
          `${w}px in plan mode: with them gone up or in the … button's menu the mode says "Plan" whole, its words as wide as "Auto"`, { words, parts: plan.parts, buttons: plan.buttons });
      }
      await shot('claude-row-pills-00-plan-262', { features: ['claude-row-pills'], part: kit.EDITOR,
        expect: 'A Claude Code chat tab narrowed to a strip about 262px wide in a dark theme, an empty group beside it, no message yet. Under the message box two lines: the model\'s name with the ring after it, and maybe the information button and a … button, over +, / and the information, Focus view and sound buttons that did not go up or into the … button\'s menu, the mode "Plan" and the send button. Not: a third line over the model\'s name, the / button away from +, the mode cut short while the / button has gone up, or anything past the box\'s right edge.' });
      await c.f.evaluate((v) => { const s = document.getElementById('mode'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, was);
    }
    check(await c.send('[turn:claude-map-look] List the expense files, then watch the log and wait in the background.'), 'the message goes to the stand-in program', await now());
    const left = await when((r) => r.status === 'idle' && r.log.includes(RUN.closing) && r.label === '2 tasks' && /^Agents · 2$/.test(r.sub), 60000);
    if (!check(!!left, 'the turn ends with the agent map\'s pill saying "2 tasks" and the subagent button "Agents · 2"', left || await now())) return;
    await pointerAway(page, c.f, until);
    for (const px of WIDTHS) {
      const w = await sizeTo(px);
      check(w > 0 && Math.abs(w - px) <= 2, `the chat's group narrowed, its page ${w}px wide (${px}px wanted)`, { w });
      const r = await when((x) => x.width === w && /\b(agents-up|pills)\b/.test(x.lowered), 15000) || await now();
      const bg = r.parts.background, sub = r.parts.subBtn, model = r.parts['model-pill'];
      const onLine = (a, b) => !!a && !!b && Math.abs(a.mid - b.mid) <= 3;
      const lifted = !!bg && r.buttons !== null && !onLine(bg, { mid: r.buttons });
      check(/\b(agents-up|pills)\b/.test(r.lowered) && lifted, `${w}px: the agent map's pill goes up off the buttons' line (data-lowered "${r.lowered}")`, r);
      check(!!sub && !onLine(sub, { mid: r.buttons }) && (sub.mid < bg.mid - 3 || (onLine(sub, bg) && sub.left >= bg.right - 0.5)),
        `${w}px: the subagent button goes up with the pill, after it, not left on the buttons' line`, { sub, bg, buttons: r.buttons });
      if (!/\b(readings|menu)\b/.test(r.lowered)) {
        check(onLine(bg, model) && onLine(sub, bg) && bg.left >= model.right - 0.5 && sub.left - bg.right <= 8,
          `${w}px: with nothing else gone up, the pill right after the model's name and the subagent button right after the pill`, { model, bg, sub });
      }
      const over = Object.entries(r.parts).filter(([, b]) => b.right > r.edge + 0.5).map(([k, b]) => `${k} ${Math.round(b.right * 10) / 10}`);
      check(!over.length, `${w}px: no part of the row runs past its inner edge (${Math.round(r.edge * 10) / 10})`, over);
      if (px === 346) {
        await shot('claude-row-pills-01-346', { features: ['claude-row-pills'], part: kit.EDITOR,
          expect: 'A Claude Code chat tab narrowed to a strip about 346px wide in a dark theme, an empty group beside it. Under the message box two lines: on the upper one the model\'s name, the agent map\'s pill "2 tasks" after a green dot, and right after it the button "Agents · 2"; on the lower one +, the other buttons, the mode and the send button. Not: "Agents · 2" on the lower line, or anything cut off at the box\'s right edge.' });
      } else if (px === 262) {
        await shot('claude-row-pills-02-262', { features: ['claude-row-pills'], part: kit.EDITOR,
          expect: 'The same tab narrowed to about 262px: the agent map\'s pill on the line of the model\'s name or squeezed to a diagram mark, its dot and "2", and the button "Agents · 2" on that line or the one over it, never on the lowest line with + and the send button. Nothing runs past the box\'s right edge.' });
      }
    }
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    c.open(RUN.end, 'completed');
    await pointerAway(page, c.f, until).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRow };
