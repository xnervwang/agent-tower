// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step cx-cx101toolbar reads the row under a Codex page's message box and compares it with the footer of
 * Codex's composer. It runs in a page on the stand-in app-server that cx-composer opens its pages on, and for Plan on
 * the one cx-tl-plan uses:
 *
 *   IDE context, Plan, Goal  Codex's own icons (cx-icons.js ideContext, planMode, goalMode) before whole words, not
 *                            over them and level with them, inside the button, the button level with the row's other
 *                            buttons, another fill under the pointer and the round × in the icon's place; Goal one
 *                            button, Clear goal, with no separate × beside it, at 541px its word where the row has room
 *                            for it beside the words it keeps (a system's wider font can leave none) and else only its
 *                            icon, centred, and at 262px only its icon, centred;
 *                            IDE context at 541px only its icon, centred in a 28px button, the row kept to one line
 *                            (it is the first part to lose its words when the row has no room for all of them), and
 *                            its words at 786px, where every word fits
 *   the send button          with nothing to send, the green at 18% under a dimmed green mark, as the other pages'
 *   the / button             its hover "Show command menu (/)", the Claude Code panel's
 *   the placeholder          the page's layer over the empty box, in the quiet ink, one line cut with an ellipsis where
 *                            the box has no room for it (goal mode's, 262px wide), the box's own unseen
 *   Work locally             alone over the box, Codex's rail with its one row: as far in from the box's left side as
 *                            from its right, its words whole, running on under the box's corners so that no notch
 *                            shows there, the box drawn over it
 * However it ends, its two tabs are closed by their ids (lib/own-tabs.js).
 */
const ICONS = require('./cx-icons');
const C = require('./cx-composer');
const TL = require('./cx-timeline-rows');
const { ownTabsClosed } = require('./own-tabs');

const EDITOR = '#workbench\\.parts\\.editor';
/* Whether box `a` lies inside box `b`, to within a pixel. */
const inside = (a, b) => !!a && !!b && a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
/* Whether button `b` (readButton) is drawn without a rough edge: its icon and its words inside it, the words whole, the
   icon before the words and not over them, the two level, and the button level with the other parts of its line. */
function plain(b) {
  const d = Math.max(1, (b && b.px) || 1);
  return !!b && b.codicons === 0 && !!b.cell && !!b.wordsAt && !b.wordsCut && inside(b.cell, b.at) && inside(b.wordsAt, b.at)
    && b.cell.right <= b.wordsAt.left + 0.5 && Math.abs(b.cell.mid - b.wordsAt.mid) <= d && (b.level === null || b.level <= d);
}

/* The ids (or classes) of the row's visible parts, line by line from the top. A part starts a new
   line where its middle is more than 6px below the middle of the line before it. */
function rowLines() {
  const row = document.getElementById('tools');
  if (!row) return null;
  const parts = [...row.children].filter((e) => !e.hidden && e.getClientRects().length && !e.classList.contains('spacer')
    && getComputedStyle(e).display !== 'none' && !/^(absolute|fixed)$/.test(getComputedStyle(e).position) && e.getBoundingClientRect().width > 0)
    .map((e) => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, mid: r.top + r.height / 2, left: r.left }; })
    .sort((a, b) => a.mid - b.mid || a.left - b.left);
  const lines = [];
  for (const p of parts) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(p.mid - last.mid) <= 6) last.ids.push(p.id);
    else lines.push({ mid: p.mid, ids: [p.id] });
  }
  return lines.map((l) => l.ids);
}

/* A button of the row, or null where it is not shown. `level` is the largest gap between its middle and the middle of
   another part of its line. */
function readButton(sel) {
  const b = document.querySelector(sel);
  if (!b || b.hidden || !b.getClientRects().length || getComputedStyle(b).display === 'none') return null;
  const cs = getComputedStyle(b);
  const r = b.getBoundingClientRect();
  const own = b.querySelector('.cx-swap > .cx-swap-own');
  const x = b.querySelector('.cx-swap > .cx-swap-x');
  const words = [...b.children].find((c) => c.tagName === 'SPAN' && getComputedStyle(c).display !== 'none');
  const R = (n) => { if (!n || !n.getClientRects().length) return null; const q = n.getBoundingClientRect(); return { left: q.left, right: q.right, top: q.top, bottom: q.bottom, mid: q.top + q.height / 2 }; };
  const cell = b.querySelector('.cx-swap') || own;
  const mid = r.top + r.height / 2;
  const row = b.parentElement;
  const others = row ? [...row.children].filter((e) => e !== b && !e.classList.contains('spacer') && e.getClientRects().length && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0)
    .map((e) => { const q = e.getBoundingClientRect(); return q.top + q.height / 2 - mid; }).filter((d) => Math.abs(d) <= 6) : [];
  return { width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10, background: cs.backgroundColor, color: cs.color,
    at: R(b), cell: R(cell), wordsAt: words && words.textContent.trim() ? R(words) : null, wordsCut: !!words && words.scrollWidth > words.clientWidth + 1,
    level: others.length ? Math.max(...others.map(Math.abs)) : null, px: 1 / window.devicePixelRatio,
    font: words ? getComputedStyle(words).fontSize : '', words: words ? words.textContent.trim() : '',
    icon: own ? own.innerHTML : '', ownShown: own ? getComputedStyle(own).visibility : '', xShown: x ? getComputedStyle(x).visibility : '',
    xMark: x ? x.innerHTML : '', codicons: b.querySelectorAll(':scope > .codicon').length };
}

/* What the row needs for Goal to show its words, against the row's room: the widths of its shown parts as they are,
   the row's gap between each two, 8px between its two groups (codex-chrome.js ROW_KEEP), and Goal's word with the
   chip's gap before it, in the font the page draws it in. The word's width turns on the system's font, so on a page
   541 pixels wide it fits beside the approval mode's words on one system and not on another. */
function goalRoom() {
  const row = document.getElementById('tools');
  const chip = row && row.querySelector(':scope > .goal-chip');
  const label = chip && chip.querySelector('.goal-chip-text');
  if (!row || !chip || !label) return null;
  const parts = [...row.children].filter((e) => !e.hidden && e.getClientRects().length && !e.classList.contains('spacer')
    && getComputedStyle(e).display !== 'none' && !/^(absolute|fixed)$/.test(getComputedStyle(e).position) && e.getBoundingClientRect().width > 0)
    .map((e) => e.getBoundingClientRect().width);
  const st = getComputedStyle(row);
  const room = row.clientWidth - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0);
  const lc = getComputedStyle(label);
  const ruler = document.createElement('canvas').getContext('2d');
  ruler.font = `${lc.fontStyle} ${lc.fontWeight} ${lc.fontSize} ${lc.fontFamily}`;
  const word = Math.ceil(ruler.measureText(String(label.textContent || '').trim()).width);
  const shownWords = getComputedStyle(label).display !== 'none';
  const need = parts.reduce((a, b) => a + b, 0) + (parseFloat(st.columnGap) || 0) * Math.max(0, parts.length - 1) + 8
    + (shownWords ? 0 : word + (parseFloat(getComputedStyle(chip).columnGap) || 0));
  return { need: Math.round(need * 10) / 10, room: Math.round(room * 10) / 10, word };
}

async function run(t) {
  const { page, check, shot, until, sleep } = t;
  await C.standIn(t);
  const { id, chat } = await C.openCodex(t);
  if (!check(!!chat, 'a Codex page opens on the stand-in app-server')) { await C.leave(t, id, chat); return; }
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

  /* IDE context, where the stand-in has it on. On a page 541 pixels wide the row has no room on one line for every
     part's words, and IDE context's are the first to go, so that the row stays on one line and the message box keeps
     its height (codex-chrome.js rowLayout; codex-panel-idewidth.test.js works out the same row): its icon alone, in
     the middle of its 28px button. */
  const shown = await until(() => chat.evaluate(readButton, '#ideCtx'), 5000);
  if (check(!!shown, 'IDE context shows in the row while it is on', shown)) {
    const bare = await until(async () => { const b = await chat.evaluate(readButton, '#ideCtx'); return b && !b.words ? b : null; }, 3000) || await chat.evaluate(readButton, '#ideCtx');
    const lines = await chat.evaluate(rowLines);
    const d = Math.max(1, (bare && bare.px) || 1);
    check(!!bare && !bare.words && bare.codicons === 0 && Math.abs(bare.width - 28) < 0.5 && !!bare.cell && inside(bare.cell, bare.at)
      && Math.abs((bare.cell.left - bare.at.left) - (bare.at.right - bare.cell.right)) <= d && Math.abs(bare.cell.mid - bare.at.mid) <= d
      && (bare.level === null || bare.level <= d) && !!lines && lines.length === 1,
    'on a page 541 pixels wide, with no room on one line for every word, IDE context gives up its words and the row stays on one line: its icon alone in the middle of a 28px button, level with the row\'s other buttons', { ...bare, lines });
    await width(786);
    const ide = await until(async () => { const b = await chat.evaluate(readButton, '#ideCtx'); return b && b.words ? b : null; }, 3000) || await chat.evaluate(readButton, '#ideCtx');
    check(plain(ide) && ide.words === 'IDE context',
      'on a page 786 pixels wide, with room for every word, IDE context\'s icon and then its full label sit inside the button at the same height, and the button lines up with the row\'s other buttons', { ...ide, lines: await chat.evaluate(rowLines) });
    check(!!ide && ICONS.against(ide.icon, 'ideContext').same && ide.ownShown === 'visible' && ide.xShown === 'hidden',
      'IDE context\'s icon is Codex\'s pointer with the rays of a click, and the round × is hidden', ide && { ...ide, icon: ICONS.against(ide.icon, 'ideContext') });
    await chat.hover('#ideCtx', { timeout: 5000 }).catch(() => {});
    const hot = await until(async () => { const b = await chat.evaluate(readButton, '#ideCtx'); return b && b.xShown === 'visible' ? b : null; }, 3000) || await chat.evaluate(readButton, '#ideCtx');
    check(!!hot && !!ide && hot.ownShown === 'hidden' && hot.xShown === 'visible' && hot.background !== ide.background && !/^rgba\(\d+, \d+, \d+, 0\)$/.test(hot.background) && Math.abs(hot.width - ide.width) < 0.5,
      'under the pointer IDE context shows the round × in place of its icon and a visible fill different from its resting fill, without changing width', { rest: ide && ide.background, hot });
    await shot('cxtb-ide-hover', { part: EDITOR, expect: 'A Codex conversation 786 pixels wide, the pointer on IDE context in the row under the message box: the button has a faint round fill and a round × in place of its icon, then the words "IDE context".' });
    await off();
    await width(541);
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
    /* Goal's word goes with Plan's where the row has no room for every word (codex-chrome.js wordsOff): it shows whole
       where the row has room for it beside the words kept, and else the target alone in the middle of the button, never
       the word cut short. */
    const room = await chat.evaluate(goalRoom);
    const d = Math.max(1, goal.px || 1);
    const shape = goal.words === 'Goal' ? plain(goal)
      : goal.words === '' && !!room && room.need > room.room + 0.5 && goal.codicons === 0 && !!goal.cell && inside(goal.cell, goal.at)
        && Math.abs((goal.cell.left - goal.at.left) - (goal.at.right - goal.cell.right)) <= d && (goal.level === null || goal.level <= d);
    check(shape && ICONS.against(goal.icon, 'goalMode').same && parts.over && !parts.crossShown && parts.label === 'Clear goal',
      'Goal is a single Clear goal button, as on Codex\'s page, with Codex\'s target inside it and "Goal" after it, whole, level and not over it, where the row has room for the word beside the words it keeps, else the target alone in the middle of the button, and no × of its own beside it', { goal: { ...goal, icon: ICONS.against(goal.icon, 'goalMode') }, parts, room });
    console.log(`  note  cx-cx101toolbar: at 541 pixels in goal mode Goal shows ${goal.words ? 'its word' : 'its target alone'}; the row needs ${room ? room.need : '?'}px of ${room ? room.room : '?'}px for the word (${room ? room.word : '?'}px)`);
    await chat.hover('#tools > .goal-chip', { timeout: 5000 }).catch(() => {});
    const hot = await until(async () => { const b = await chat.evaluate(readButton, '#tools > .goal-chip'); return b && b.xShown === 'visible' ? b : null; }, 3000);
    check(!!hot && hot.ownShown === 'hidden' && hot.background !== goal.background && !/^rgba\(\d+, \d+, \d+, 0\)$/.test(hot.background),
      'under the pointer Goal shows the round × in its icon\'s place and a visible fill other than its fill at rest', { rest: goal.background, hot });
    await shot('cxtb-goal-hover', { part: EDITOR, expect: 'A Codex conversation in goal mode, the pointer on Goal in the row under the message box: a faint round fill, a round × in place of the target, then "Goal"; no separate × beside it. The box\'s placeholder asks to describe the goal.' });
    await off();
    /* At 262 pixels Goal shows only its icon, and the goal mode's placeholder is cut with an ellipsis. */
    await width(262);
    const narrow = await chat.evaluate(readButton, '#tools > .goal-chip');
    const cut = await hintNow();
    check(!!narrow && !narrow.words && !!narrow.cell && inside(narrow.cell, narrow.at)
      && Math.abs((narrow.cell.left - narrow.at.left) - (narrow.at.right - narrow.cell.right)) <= Math.max(1, narrow.px),
      'at 262 pixels Goal has no words, and its icon is in the middle of the button', narrow);
    check(cut.hint && cut.shown && cut.cut && cut.ellipsis === 'ellipsis' && cut.text === cut.placeholder,
      'at 262 pixels the goal mode\'s placeholder is cut with an ellipsis on its one line, not mid-letter at the box\'s edge', cut);
    await shot('cxtb-goal-262', { part: EDITOR, expect: 'A Codex conversation 262 pixels wide in goal mode: the placeholder on one line ending in an ellipsis; Goal in the row as its target icon alone.' });
    await width(0);
    /* Clear goal leaves goal mode. */
    await chat.click('#tools > .goal-chip', { timeout: 5000 }).catch(() => {});
    const left = await until(() => chat.evaluate(() => { const g = document.querySelector('#tools > .goal-chip'); return !g || g.hidden ? true : null; }), 5000);
    check(!!left, 'a click on Goal clears the goal and takes the box out of goal mode');
  }
  /* Work locally alone over the box. The page draws it over a conversation outside a git repository only once the
     conversation has begun (codex-chrome.js whereShown), so a message goes first and the stand-in's turn runs to its
     end. */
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
    const words = w.querySelector('.cx-where-btn > span:not(.codicon)');
    return { goal: !!goal, inLeft: n(W.left - B.left), inRight: n(B.right - W.right), over: n(B.top - W.top), under: n(W.bottom - B.top),
      edges: [s.borderTopColor, s.borderLeftColor, s.borderRightColor], radius: [s.borderTopLeftRadius, s.borderTopRightRadius],
      corner: Math.max(parseFloat(getComputedStyle(box).borderTopLeftRadius) || 0, parseFloat(getComputedStyle(box).borderTopRightRadius) || 0),
      wordsCut: !!words && words.scrollWidth > words.clientWidth + 1, px: 1 / window.devicePixelRatio,
      boxOnTop: !!hit && !!hit.closest && !!hit.closest('#composer') };
  }), 8000);
  check(!!lone && !lone.goal, 'once the goal is cleared, Work locally is alone over the box', lone);
  check(!!lone && lone.inLeft >= 0 && lone.inRight >= 0 && Math.abs(lone.inLeft - lone.inRight) <= Math.max(1, lone.px) && !lone.wordsCut
    && lone.under >= lone.corner - 0.5 && lone.boxOnTop,
    'Work locally over the box is as far in from the box\'s left side as from its right, has its words whole and runs on under the box\'s round top corners, with the box drawn over it', lone);
  await shot('cxtb-where-alone', { part: EDITOR, expect: 'A Codex conversation 541 pixels wide: over the message box, "Work locally" with its icon in a panel a little narrower than the box, as far in at the left as at the right, with no visible edge, only its fill, and round top corners; where it meets the box\'s top corners there is no notch.' });
  if (begun) await begun.evaluate(() => { document.documentElement.style.width = ''; document.documentElement.style.overflowX = ''; }).catch(() => {});

  if (!begun) await width(0).catch(() => {});
  await C.leave(t, id, begun || chat);

  /* The step uses cx-tl-plan's stand-in, which offers Codex's two collaboration modes, and turns plan mode on the
     same way cx-tl-plan does. */
  const opened = await TL.codexPage(t);
  const pc = opened && opened.chat;
  const offered = pc ? await until(() => pc.evaluate(() => { const b = document.getElementById('planToggle'); return b && !b.hidden ? true : null; }), 15000) : null;
  if (check(!!offered, 'the Codex page offers plan mode, on a stand-in with Codex\'s collaboration modes')) {
    await pc.evaluate(() => document.getElementById('planToggle').click());
    const plan = await until(() => pc.evaluate(readButton, '#planToggle'), 8000);
    check(plain(plan) && plan.words === 'Plan' && ICONS.against(plan.icon, 'planMode').same && plan.ownShown === 'visible' && plan.xShown === 'hidden',
      'Plan is Codex\'s light bulb with rays and "Plan" inside the button, whole, level and not over each other, and the button is level with the row\'s other buttons', plan && { ...plan, icon: ICONS.against(plan.icon, 'planMode') });
    await pc.hover('#planToggle', { timeout: 5000 }).catch(() => {});
    const hot = await until(async () => { const b = await pc.evaluate(readButton, '#planToggle'); return b && b.xShown === 'visible' ? b : null; }, 3000);
    check(!!hot && !!plan && hot.ownShown === 'hidden' && hot.background !== plan.background && !/^rgba\(\d+, \d+, \d+, 0\)$/.test(hot.background),
      'under the pointer Plan shows the round × in its icon\'s place and a visible fill other than its fill at rest', { rest: plan && plan.background, hot });
    await shot('cxtb-plan-hover', { part: EDITOR, expect: 'A Codex conversation in plan mode, the pointer on Plan in the row under the message box: a faint round fill, a round × in place of the light bulb, then "Plan".' });
    await pc.hover('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).catch(() => {});
  }
  if (opened) await TL.closeTab(t.call, opened.uri);
  await TL.dropStandIn(t.call);
}

module.exports = { run: ownTabsClosed(run) };
