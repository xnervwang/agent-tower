// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step cx-cx101toolbar reads the row under a Codex page's message box and compares it with the footer of
 * Codex's composer. It runs in a page on the stand-in app-server that cx-composer opens its pages on, and for Plan on
 * the one cx-tl-plan uses:
 *
 *   IDE context, Plan, Goal  28px high with no fill at rest, 12px text in the description colour and Codex's own icons
 *                            (cx-icons.js ideContext, planMode, goalMode); under the pointer the round × takes the
 *                            icon's place. Goal is one button, Clear goal, with no separate × beside it
 *   the send button          with nothing to send, the green at 18% under a dimmed green mark, as on the Claude Code
 *                            and OpenCode pages in their own colours
 *   the / button             its hover "Show command menu (/)", as on the Claude Code panel
 *   the placeholder          drawn by the page's layer over the empty box in the quiet ink, on one line cut with an
 *                            ellipsis where the box is too narrow (goal mode's placeholder on a page 262px wide); the
 *                            box's own placeholder is not visible
 *   Work locally             shown alone over the box as Codex's rail with its one row: 5px in from the box's sides,
 *                            no visible edges, 16px corners, 40px of it over the box and the rest under the box's
 *                            corners
 */
const ICONS = require('./cx-icons');
const C = require('./cx-composer');
const TL = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';

/* Reads a button of the row (its size, look and icon cell), or returns null when it is not shown. */
function readButton(sel) {
  const b = document.querySelector(sel);
  if (!b || b.hidden || !b.getClientRects().length || getComputedStyle(b).display === 'none') return null;
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-descriptionForeground)';
  document.body.appendChild(probe);
  const grey = getComputedStyle(probe).color;
  probe.remove();
  const cs = getComputedStyle(b);
  const r = b.getBoundingClientRect();
  const own = b.querySelector('.cx-swap > .cx-swap-own');
  const x = b.querySelector('.cx-swap > .cx-swap-x');
  const words = [...b.children].find((c) => c.tagName === 'SPAN' && getComputedStyle(c).display !== 'none');
  return { width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10, background: cs.backgroundColor, color: cs.color, grey,
    font: words ? getComputedStyle(words).fontSize : '', words: words ? words.textContent.trim() : '',
    icon: own ? own.innerHTML : '', ownShown: own ? getComputedStyle(own).visibility : '', xShown: x ? getComputedStyle(x).visibility : '',
    xMark: x ? x.innerHTML : '', codicons: b.querySelectorAll(':scope > .codicon').length };
}

async function run(t) {
  const { page, check, shot, until, sleep } = t;
  await C.standIn(t);
  const { chat } = await C.openCodex(t);
  if (!check(!!chat, 'a Codex page opens on the stand-in app-server')) { await C.leave(t, 1); return; }
  const width = (w) => chat.evaluate(async (px) => {
    document.documentElement.style.width = px ? `${px}px` : '';
    document.documentElement.style.overflowX = px ? 'hidden' : '';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, w);
  const off = () => chat.hover('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).catch(() => {});
  await width(541);
  await off();

  /* Reads the / button's hover, and the send button while there is nothing to send. */
  const send = await chat.evaluate(() => {
    const s = document.getElementById('send');
    const probe = document.createElement('span');
    probe.style.background = 'color-mix(in srgb, var(--cx-green) 18%, transparent)';
    probe.style.color = 'color-mix(in srgb, var(--cx-green) 64%, transparent)';
    document.body.appendChild(probe);
    const want = { background: getComputedStyle(probe).backgroundColor, color: getComputedStyle(probe).color };
    probe.remove();
    const cs = getComputedStyle(s);
    return { empty: s.classList.contains('empty'), opacity: cs.opacity, background: cs.backgroundColor, color: cs.color, want,
      slash: document.getElementById('slashBtn').title };
  });
  check(send.slash === 'Show command menu (/)', 'the / button\'s hover is the Claude Code panel\'s, "Show command menu (/)"', send);
  check(send.empty && send.opacity === '1' && send.background === send.want.background && send.color === send.want.color,
    'with nothing to send, the send button is the green at 18% under a dimmed green mark, like the other pages\' send button in their own colours', send);

  const hintNow = () => chat.evaluate(() => {
    const box = document.getElementById('input');
    const h = box.nextElementSibling && box.nextElementSibling.classList.contains('cx-input-hint') ? box.nextElementSibling : null;
    const probe = document.createElement('span');
    probe.style.color = 'var(--at-ink-quiet)';
    document.body.appendChild(probe);
    const quiet = getComputedStyle(probe).color;
    probe.remove();
    if (!h) return { hint: false };
    const cs = getComputedStyle(h);
    return { hint: true, shown: cs.display !== 'none', text: h.textContent, placeholder: box.placeholder, color: cs.color, quiet,
      ellipsis: cs.textOverflow, wrap: cs.whiteSpace, cut: h.scrollWidth > h.clientWidth, own: getComputedStyle(box, '::placeholder').color };
  });
  const idle = await until(async () => { const h = await hintNow(); return h.hint && h.shown && h.text === h.placeholder ? h : null; }, 5000) || await hintNow();
  check(idle.hint && idle.shown && idle.text === idle.placeholder && idle.color === idle.quiet && idle.ellipsis === 'ellipsis' && idle.wrap === 'nowrap'
    && idle.own === 'rgba(0, 0, 0, 0)', 'the empty box\'s placeholder is drawn by the page\'s layer over it, in the quiet ink on one line, and the box\'s own placeholder is not visible', idle);

  /* IDE context, where the stand-in has it on. */
  const ide = await until(() => chat.evaluate(readButton, '#ideCtx'), 5000);
  if (check(!!ide, 'IDE context shows in the row while it is on', ide)) {
    check(Math.abs(ide.height - 28) <= 0.5 && ide.background === 'rgba(0, 0, 0, 0)' && ide.font === '12px' && ide.color === ide.grey && ide.codicons === 0,
      'IDE context is Codex\'s plain button: 28px high, no fill, 12px text in the description colour', ide);
    check(ICONS.against(ide.icon, 'ideContext').same && ide.ownShown === 'visible' && ide.xShown === 'hidden',
      'IDE context\'s icon is Codex\'s pointer with the rays of a click, and the round × is hidden', { ...ide, icon: ICONS.against(ide.icon, 'ideContext') });
    await chat.hover('#ideCtx', { timeout: 5000 }).catch(() => {});
    const hot = await until(async () => { const b = await chat.evaluate(readButton, '#ideCtx'); return b && b.xShown === 'visible' ? b : null; }, 3000) || await chat.evaluate(readButton, '#ideCtx');
    check(!!hot && hot.ownShown === 'hidden' && hot.xShown === 'visible' && hot.background !== 'rgba(0, 0, 0, 0)' && Math.abs(hot.width - ide.width) < 0.5,
      'under the pointer IDE context shows the round × in place of its icon and a faint fill, and keeps its width, as in Codex', hot);
    await shot('cxtb-ide-hover', { part: EDITOR, expect: 'A Codex conversation, the pointer on IDE context in the row under the message box: the button has a faint round fill and a round × in place of its icon, then the words "IDE context".' });
    await off();
  }

  /* Turn on goal mode the way /goal with nothing after it does. */
  await chat.fill('#input', '');
  await chat.click('#input');
  await page.keyboard.type('/goal', { delay: 30 });
  await sleep(400);
  await until(() => chat.evaluate(() => { const m = document.getElementById('menu'); return m && !m.hidden ? true : null; }), 5000);
  await page.keyboard.press('Enter');
  const goal = await until(() => chat.evaluate(readButton, '#tools > .goal-chip'), 8000);
  if (check(!!goal, 'the box goes into goal mode, its Goal mark in the row', await chat.evaluate(() => (document.querySelector('#tools > .goal-chip') || {}).outerHTML || ''))) {
    const parts = await chat.evaluate(() => {
      const chip = document.querySelector('#tools > .goal-chip');
      const offBtn = chip.querySelector('.goal-off');
      const c = chip.getBoundingClientRect(), o = offBtn.getBoundingClientRect();
      const x = offBtn.querySelector('.codicon');
      return { over: Math.abs(c.left - o.left) <= 1.5 && Math.abs(c.right - o.right) <= 1.5 && Math.abs(c.top - o.top) <= 1.5 && Math.abs(c.bottom - o.bottom) <= 1.5,
        crossShown: !!x && getComputedStyle(x).display !== 'none', label: offBtn.getAttribute('aria-label') };
    });
    check(Math.abs(goal.height - 28) <= 0.5 && goal.background === 'rgba(0, 0, 0, 0)' && goal.font === '12px' && goal.color === goal.grey && goal.words === 'Goal'
      && ICONS.against(goal.icon, 'goalMode').same && goal.codicons === 0 && parts.over && !parts.crossShown && parts.label === 'Clear goal',
      'Goal is a single Clear goal button, as in Codex: 28px high, no fill, Codex\'s target and "Goal" in 12px text, with no separate × beside it', { goal: { ...goal, icon: ICONS.against(goal.icon, 'goalMode') }, parts });
    await chat.hover('#tools > .goal-chip', { timeout: 5000 }).catch(() => {});
    const hot = await until(async () => { const b = await chat.evaluate(readButton, '#tools > .goal-chip'); return b && b.xShown === 'visible' ? b : null; }, 3000);
    check(!!hot && hot.ownShown === 'hidden' && hot.background !== 'rgba(0, 0, 0, 0)', 'under the pointer Goal shows the round × in its icon\'s place and a faint fill', hot);
    await shot('cxtb-goal-hover', { part: EDITOR, expect: 'A Codex conversation in goal mode, the pointer on Goal in the row under the message box: a faint round fill, a round × in place of the target, then "Goal"; no separate × beside it. The box\'s placeholder asks to describe the goal.' });
    await off();
    /* At 262 pixels Goal shows only its icon, and the goal mode's placeholder is cut with an ellipsis. */
    await width(262);
    const narrow = await chat.evaluate(readButton, '#tools > .goal-chip');
    const cut = await hintNow();
    check(!!narrow && !narrow.words && Math.abs(narrow.width - 34) <= 1, 'at 262 pixels the Goal button is 34px wide and shows only its icon, as Codex\'s', narrow);
    check(cut.hint && cut.shown && cut.cut && cut.ellipsis === 'ellipsis' && cut.text === cut.placeholder,
      'at 262 pixels the goal mode\'s placeholder is cut with an ellipsis on its one line, not mid-letter at the box\'s edge', cut);
    await shot('cxtb-goal-262', { part: EDITOR, expect: 'A Codex conversation 262 pixels wide in goal mode: the placeholder on one line ending in an ellipsis; Goal in the row as its target icon alone.' });
    await width(0);
    /* Clear goal leaves goal mode. */
    await chat.click('#tools > .goal-chip', { timeout: 5000 }).catch(() => {});
    const left = await until(() => chat.evaluate(() => { const g = document.querySelector('#tools > .goal-chip'); return !g || g.hidden ? true : null; }), 5000);
    check(!!left, 'a click on Goal clears the goal and takes the box out of goal mode');
  }
  /* Work locally alone over the box. The page shows it for a conversation outside a git repository only once the
     conversation has begun (codex-chrome.js whereShown), so the step first sends a message and lets the stand-in's
     turn run to its end. */
  await chat.fill('#input', 'Hello');
  await chat.press('#input', 'Enter');
  await sleep(1500);
  /* The page is redrawn once the conversation has begun, so its frame has to be found again. */
  const begun = await until(async () => {
    const f = await t.frameWith(page, 'body[data-agent="Codex"] #input', 20000);
    if (!f) return null;
    return (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.querySelector('#log .msg.user')).catch(() => false)) ? f : null;
  }, 30000);
  if (begun) {
    await begun.evaluate(async () => {
      document.documentElement.style.width = '541px';
      document.documentElement.style.overflowX = 'hidden';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }).catch(() => {});
    await begun.hover('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).catch(() => {});
  }
  const lone = !begun ? null : await until(() => begun.evaluate(() => {
    const w = document.querySelector('#dock > .cx-where'), box = document.getElementById('composer');
    if (!w || !box || !w.getClientRects().length || getComputedStyle(w).display === 'none') return null;
    const W = w.getBoundingClientRect(), B = box.getBoundingClientRect(), s = getComputedStyle(w);
    const n = (v) => Math.round(v * 10) / 10;
    const hit = document.elementFromPoint(B.left + 6, B.top + 6);
    const goal = document.querySelector('.goal-bar:not([hidden])');
    return { goal: !!goal, inLeft: n(W.left - B.left), inRight: n(B.right - W.right), over: n(B.top - W.top), under: n(W.bottom - B.top),
      edges: [s.borderTopColor, s.borderLeftColor, s.borderRightColor], radius: [s.borderTopLeftRadius, s.borderTopRightRadius],
      boxOnTop: !!hit && !!hit.closest && !!hit.closest('#composer') };
  }), 8000);
  const clear = (c) => /^rgba\(\d+, \d+, \d+, 0\)$/.test(String(c)) || c === 'transparent';
  check(!!lone && !lone.goal && Math.abs(lone.inLeft - 5) <= 0.6 && Math.abs(lone.inRight - 5) <= 0.6 && lone.edges.every(clear)
    && lone.radius.every((r) => r === '16px') && Math.abs(lone.over - 40) <= 0.6 && Math.abs(lone.under - 13) <= 0.6 && lone.boxOnTop,
    'Work locally alone over the box is Codex\'s rail with its one row: 5px in from the sides, no visible edges, 16px corners, 40px over the box and 13px under it, with the box drawn over it', lone);
  await shot('cxtb-where-alone', { part: EDITOR, expect: 'A Codex conversation 541 pixels wide: over the message box, "Work locally" with its icon in a panel a little narrower than the box (5px in at each side), no visible edge, only its fill, its top corners round, meeting the box with no notch at the box\'s top corners.' });
  if (begun) await begun.evaluate(() => { document.documentElement.style.width = ''; document.documentElement.style.overflowX = ''; }).catch(() => {});

  if (!begun) await width(0).catch(() => {});
  await C.leave(t, 1);

  /* The step uses cx-tl-plan's stand-in, which offers Codex's two collaboration modes, and turns plan mode on the
     same way cx-tl-plan does. */
  const opened = await TL.codexPage(t);
  const pc = opened && opened.chat;
  const offered = pc ? await until(() => pc.evaluate(() => { const b = document.getElementById('planToggle'); return b && !b.hidden ? true : null; }), 15000) : null;
  if (check(!!offered, 'the Codex page offers plan mode, on a stand-in with Codex\'s collaboration modes')) {
    await pc.evaluate(() => document.getElementById('planToggle').click());
    const plan = await until(() => pc.evaluate(readButton, '#planToggle'), 8000);
    check(!!plan && Math.abs(plan.height - 28) <= 0.5 && plan.background === 'rgba(0, 0, 0, 0)' && plan.font === '12px' && plan.color === plan.grey
      && plan.words === 'Plan' && ICONS.against(plan.icon, 'planMode').same && plan.ownShown === 'visible' && plan.xShown === 'hidden' && plan.codicons === 0,
      'Plan is Codex\'s plain button: its light bulb with rays and "Plan" in 12px text in the description colour, 28px high, no fill', plan && { ...plan, icon: ICONS.against(plan.icon, 'planMode') });
    await pc.hover('#planToggle', { timeout: 5000 }).catch(() => {});
    const hot = await until(async () => { const b = await pc.evaluate(readButton, '#planToggle'); return b && b.xShown === 'visible' ? b : null; }, 3000);
    check(!!hot && hot.ownShown === 'hidden' && hot.background !== 'rgba(0, 0, 0, 0)', 'under the pointer Plan shows the round × in its icon\'s place and a faint fill', hot);
    await shot('cxtb-plan-hover', { part: EDITOR, expect: 'A Codex conversation in plan mode, the pointer on Plan in the row under the message box: a faint round fill, a round × in place of the light bulb, then "Plan".' });
    await pc.hover('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).catch(() => {});
  }
  if (opened) await t.call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  await TL.dropStandIn(t.call);
}

module.exports = { run };
