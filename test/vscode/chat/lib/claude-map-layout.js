// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Agent map of a Claude Code conversation as the Claude Code panel's new look lays it out, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js) with nothing in the background:
 * /tasks opens the map, checked for being laid out cleanly rather than for the Claude Code panel's pixels: near the top
 * of the page, in the middle across it and inside it (in a high contrast theme the rows stay in line with the words);
 * its title no smaller than the chat's size and not much larger; under it "Agents and tasks show here while they run."
 * in the dialog's quiet ink, no larger than the chat's size; no section heading over this conversation's row, "This
 * session" in a semibold weight with a small grey dot and a chevron just inside its right edge, reaching a little out
 * to the left of the words but in a high contrast theme and to their right edge, its second line "Main agent", the
 * model and "0 tokens in context" in that same quiet ink and a size no larger. Read in a dark, a light and a high
 * contrast theme. After the row, while agentTower.chat.scheduledTasks is on, as by default, comes Agent Tower's own
 * Scheduled tasks section, which the Claude Code panel does not have, with only its entry (lib/map-schedule-entry.js).
 * A click on the row shows its details: Idle, the model and the context in use, under a back button and its title; the
 * back button goes back to the list.
 *
 * Then, in a conversation on the stand-in's background profile (lib/t7-bg-kit.js), its turn
 * (helper/stand-in-turns/claude-map-run.js) starts a subagent in the background and ends while the subagent runs, and
 * the map is read in the same three themes as the panel's new look draws it then: the dialog on the raised surface of
 * a dialog inside its edge, with its shadow (none in high contrast); its title and this conversation's title in the
 * strong ink, the subagent's in the read ink, × and the chevrons in the dialog's quiet ink; this conversation's dot,
 * on its row and before the title of its details, a ring about the chat's size across in the tab marks' green while
 * only the subagent runs; the subagent's dot the running mark, square and of that size, in that green; its time and
 * tokens ending before the chevron, which is just inside the row's right edge. The theme, the channel setting and the
 * tabs are put back.
 */
const common = require('./t3-replies-common');
const kit = require('./t7-bg-kit');
const SP = require('./screen-px');
const { RUN } = require('../helper/stand-in-turns/claude-map-run');
const { pointerAway } = require('./pointer-away');
const SE = require('./map-schedule-entry');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']];
const EMPTY = 'Agents and tasks show here while they run.';

/* In the page: the map's dialog and what is in it, where it stands, and the inks and sizes of its words. */
function readLayout() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, width: r.width }; };
  const cs = (n) => (n ? getComputedStyle(n) : {});
  const ink = (value) => {
    const probe = document.createElement('span');
    probe.style.color = value;
    document.body.append(probe);
    const got = getComputedStyle(probe).color;
    probe.remove();
    return got;
  };
  const partText = (p) => [...p.childNodes].filter((n) => !(n.classList && n.classList.contains('map-sep'))).map((n) => n.textContent).join('').trim();
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const q = (sel) => (dlg ? dlg.querySelector(sel) : null);
  const card = q('.map-section.map-me .map-card');
  const meta = card ? card.querySelector('.map-meta') : null;
  const name = card ? card.querySelector('.map-name') : null;
  const dot = card ? card.querySelector('.map-dot') : null;
  const intro = q('.map-body > .map-intro');
  const facts = q('.map-me-detail > .map-me-facts');
  const body = document.body;
  return {
    open: !!dlg && !!bg && bg.open, theme: (body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '',
    vw: innerWidth, vh: innerHeight, chat: parseFloat(cs(body).getPropertyValue('--vscode-chat-font-size')) || 13, quiet: ink('var(--cc-dialog-quiet)'),
    dialog: box(dlg), title: text(q('.map-top .map-title')), titleSize: parseFloat(cs(q('.map-top .map-title')).fontSize),
    /* The section headings but Agent Tower's Scheduled tasks one (map-schedule-entry.js), which the panel has not. */
    heads: dlg ? [...dlg.querySelectorAll('.map-head')].filter((h) => !h.closest('.map-sched')).map(text) : [],
    intro: text(intro), introBox: box(intro), introSize: parseFloat(cs(intro).fontSize), introInk: cs(intro).color,
    name: text(name), weight: cs(name).fontWeight, dot: dot ? { width: box(dot).width, fill: cs(dot).backgroundColor } : null,
    card: box(card), go: box(card ? card.querySelector(':scope > .map-go') : null),
    parts: meta ? [...meta.querySelectorAll(':scope > .map-part')].map(partText) : [], metaSize: parseFloat(cs(meta).fontSize), metaInk: cs(meta).color,
    back: !!q('.map-top > .map-back'), facts: facts ? [...facts.querySelectorAll(':scope > .map-part')].map(partText) : [],
    state: cs(q('.map-me-detail .map-state')).fontWeight || '',
  };
}

/* In the page: the map while a subagent runs, its dialog's and rows' colours and the places of the subagent row's marks,
   and the colours they are compared with, as the page resolves them. */
function readRun() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, width: r.width, height: r.height }; };
  const unionBox = (list) => { const bs = list.map(box).filter((b) => b && b.width > 0); if (!bs.length) return null;
    const left = Math.min(...bs.map((b) => b.left)), top = Math.min(...bs.map((b) => b.top)), right = Math.max(...bs.map((b) => b.right)), bottom = Math.max(...bs.map((b) => b.top + b.height));
    return { left, top, right, width: right - left, height: bottom - top }; };
  const cs = (n) => (n ? getComputedStyle(n) : null);
  const probe = document.createElement('span');
  document.body.append(probe);
  const ink = (v) => { probe.style.color = ''; probe.style.color = v; return getComputedStyle(probe).color; };
  const fill = (v) => { probe.style.backgroundColor = ''; probe.style.backgroundColor = v; return getComputedStyle(probe).backgroundColor; };
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const q = (sel) => (dlg ? dlg.querySelector(sel) : null);
  const main = q('.map-tree > .map-card.map-main');
  const sub = q('.map-children .map-card.map-row');
  /* A dot's ring: an inset shadow (as claude-map-states.css draws this conversation's ring), or else its border. */
  const ringOf = (c) => { const m = c && /^(.+?)\s+0px\s+0px\s+0px\s+([\d.]+)px\s+inset$/.exec(c.boxShadow);
    return m ? { border: `${m[2]}px`, ring: m[1] } : { border: c ? c.borderTopWidth : '', ring: c ? c.borderTopColor : '' }; };
  const dot = (row) => { const d = row ? row.querySelector('.map-line > .map-dot') : null; const c = cs(d);
    return d ? { cls: [...d.classList].find((x) => x.startsWith('dot-')) || '', box: box(d), fill: c.backgroundColor, opacity: c.opacity, mask: c.maskImage || c.webkitMaskImage || '',
      ...ringOf(c) } : null; };
  const headDot = q('.map-top > .map-dot');
  const hc = cs(headDot);
  const dc = cs(dlg);
  const out = {
    open: !!dlg && !!bg && bg.open, theme: (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '', back: !!q('.map-top > .map-back'),
    title: text(q('.map-top .map-title')), titleInk: (cs(q('.map-top .map-title')) || {}).color,
    dialog: dlg ? { fill: dc.backgroundColor, edge: dc.borderTopColor, edgeWidth: dc.borderTopWidth, shadow: dc.boxShadow } : null,
    close: (cs(q('.map-top > .map-close')) || {}).color,
    main: main ? { name: text(main.querySelector('.map-name')), ink: cs(main.querySelector('.map-name')).color, dot: dot(main), go: (cs(main.querySelector(':scope > .map-go')) || {}).color } : null,
    /* The time and the tokens as one box: on a Claude Code page they sit on the row's two lines, and their holder draws
       no box of its own (claude-sub-rows.css). */
    sub: sub ? { name: text(sub.querySelector('.map-name')), ink: cs(sub.querySelector('.map-name')).color, dot: dot(sub), card: box(sub), nums: unionBox([...sub.querySelectorAll('.map-nums > .map-part')]),
      numsText: text(sub.querySelector('.map-nums')), step: text(sub.querySelector('.map-meta:not(.map-nums)')), go: box(sub.querySelector(':scope > .map-go')),
      goInk: (cs(sub.querySelector(':scope > .map-go')) || {}).color } : null,
    /* The subagent filter's button under the message box while the subagent runs. */
    filter: (() => { const b = document.getElementById('subBtn'); if (!b || b.hidden) return null; const r = b.getBoundingClientRect(), s = getComputedStyle(b);
      return { label: text(b), runs: b.classList.contains('runs'), h: r.height, fill: s.backgroundColor, margin: s.margin }; })(),
    headDot: headDot ? { cls: [...headDot.classList].find((x) => x.startsWith('dot-')) || '', fill: hc.backgroundColor, opacity: hc.opacity,
      ...ringOf(hc) } : null,
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    want: { raised: fill('var(--at-raised)'), edge: ink('var(--at-float-border)'), strong: ink('var(--cc-ink-strong)'), read: ink('var(--cc-ink-read)'), quiet: ink('var(--cc-dialog-quiet)'),
      icon: parseFloat(getComputedStyle(document.body).getPropertyValue('--cc-icon')) || 16 },
  };
  probe.remove();
  return out;
}

/* The map of a conversation whose turn has ended while a subagent it started in the background runs, in each theme.
   t: { page, call, check, shot, until, sleep, folder, root }; `theme(name)` sets the theme. */
async function whileRuns(t, theme) {
  const { page, check, shot, until } = t;
  /* One screen pixel in page pixels: the dialog's 1px edge is drawn on whole screen pixels where the window is zoomed out (screen-px.js). */
  PX = await SP.screenPx(page);
  const c = await kit.conversation(t, 'map-run');
  if (!c) return;
  const read = () => c.f.evaluate(readRun);
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const near = (a, b, by = 0.5) => SP.near(a, b, PX, by);
  const MARK = { dark: [34, 197, 94], light: [34, 197, 94], 'high-contrast': [34, 197, 94] };
  /* The red, green and blue, 0 to 255, of a colour as getComputedStyle gives it: rgb() or color(srgb). */
  const channels = (c) => {
    const m = /^rgba?\((\d+), (\d+), (\d+)/.exec(String(c || ''));
    if (m) return m.slice(1, 4).map(Number);
    const x = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(String(c || ''));
    return x ? x.slice(1, 4).map((v) => Math.round(Number(v) * 255)) : null;
  };
  const sameRgb = (c, want) => { const got = channels(c); return !!got && got.every((v, i) => Math.abs(v - want[i]) <= 1); };
  try {
    check(await c.send(`[turn:claude-map-run] Check the nap in the background.`), 'map while a subagent runs: the message goes to the stand-in program', await c.state());
    const ended = await until(async () => { const s = await c.state(); return s.status !== 'working' && s.log.includes(RUN.closing) ? s : null; }, 30000, 300);
    check(!!ended, 'map while a subagent runs: the turn ends after starting the subagent in the background', await c.state());
    for (const [name, tag] of THEMES) {
      const hc = tag === 'high-contrast';
      await theme(name);
      await pointerAway(page, c.f, until);
      await c.f.fill('#input', '/tasks');
      await c.f.press('#input', 'Enter');
      const m = await when((r) => r.open && r.theme === tag && !r.back && !!r.main && !!r.sub && r.sub.step.includes(RUN.step.description) && /\d/.test(r.sub.numsText));
      const s = m || await read();
      if (!check(!!m, `${tag}: /tasks opens the map with this conversation's row and the subagent's, which runs ${RUN.step.description}`, s)) continue;
      check(s.dialog.fill === s.want.raised && s.dialog.edge === s.want.edge && SP.isEdge(s.dialog.edgeWidth, 1, PX) && (hc ? s.dialog.shadow === 'none' : s.dialog.shadow !== 'none'),
        `${tag}: the dialog is on the raised surface of a dialog inside its edge, ${hc ? 'with no shadow in high contrast' : 'with its shadow'}`, { dialog: s.dialog, want: s.want });
      check(s.titleInk === s.want.strong && s.main.ink === s.want.strong && s.sub.ink === s.want.read,
        `${tag}: the title and this conversation's title in the strong ink, the subagent's in the read ink`, { title: s.titleInk, main: s.main.ink, sub: s.sub.ink, want: s.want });
      check(s.close === s.want.quiet && s.main.go === s.want.quiet && s.sub.goInk === s.want.quiet, `${tag}: × and the chevrons in the dialog's quiet ink`,
        { close: s.close, main: s.main.go, sub: s.sub.goInk, quiet: s.want.quiet });
      const md = s.main.dot;
      /* A dot half the chat's size to one and a quarter across. */
      const dotSize = (b) => b.width >= s.chat / 2 && b.width <= s.chat * 1.25;
      check(!!md && md.cls === 'dot-background' && sameRgb(md.ring, MARK[tag]) && dotSize(md.box),
        `${tag}: with its turn over and a subagent running, this conversation's dot is a ring in rgb(${MARK[tag].join(', ')})`, { dot: md, mark: MARK[tag], chat: s.chat });
      const sd = s.sub.dot;
      check(!!sd && sd.cls === 'dot-working' && sameRgb(sd.fill, MARK[tag]) && /^url\(/.test(sd.mask) && near(sd.box.width, sd.box.height, 0.1) && dotSize(sd.box),
        `${tag}: the subagent's dot is the running mark, square, in rgb(${MARK[tag].join(', ')})`, { dot: sd, mark: MARK[tag], got: channels(sd && sd.fill) });
      /* The chevron inside the row, no further in than the chat's size; the time and tokens ending before it. */
      const goIn = s.sub.card.right - s.sub.go.right;
      check(goIn >= -tol(0.5) && goIn <= s.chat && s.sub.nums.right <= s.sub.go.left + tol(0.5),
        `${tag}: the subagent's time and tokens end before the chevron, which is just inside the row's right edge`, { card: s.sub.card, nums: s.sub.nums, go: s.sub.go });
      const fb = s.filter;
      /* Its height 1.2 to 2.2 times the chat's size. */
      check(!!fb && fb.label === 'Show: All' && fb.runs && fb.h >= s.chat * 1.2 && fb.h <= s.chat * 2.2 && (hc || fb.fill !== 'rgba(0, 0, 0, 0)') && fb.margin === '0px',
        `${tag}: while the subagent runs the filter's button "Show: All" has its fill, holds its words, and no margin of its own`, { ...fb, chat: s.chat });
      if (tag === 'dark') {
        await shot('claude-map-layout-05-running', { features: ['claude-map-layout', 'claude-filter-running'], part: common.EDITOR,
          expect: `A Claude Code chat tab in a dark theme with the Agent map near the top: the title "Agent map" and a grey close cross; "1 agent"; this conversation's row with a small green ring (not a solid grey dot) and a grey chevron; under it, joined by a bent line, the row "${RUN.description}" with a small green mark of three dots in a row, the middle one larger, before it, "${RUN.step.description}" under it, its time and tokens at the right just before a grey chevron. The dialog is a little lighter than the page and has a soft shadow.` });
        await c.f.click('#background .map-card.map-main');
        const d = await when((r) => r.back && !!r.headDot);
        check(!!d && d.headDot.cls === 'dot-background' && sameRgb(d.headDot.ring, MARK.dark),
          "dark: before the title of this conversation's details the same green ring", d || await read());
        await c.f.click('#background .map-back');
        await when((r) => !r.back && !!r.main);
      }
      /* Esc, not ×: the pointer left on × would have it drawn as under the pointer when the map opens again. */
      await page.keyboard.press('Escape');
      if (!(await when((r) => !r.open, 5000))) await c.f.click('#background .map-close').catch(() => {});
      await when((r) => !r.open, 10000);
    }
  } finally {
    c.open(RUN.end, 'done');
    await c.close();
  }
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const sched = await SE.scheduledOn(call).catch(() => null);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'map-layout');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readLayout);
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const near = (a, b, by = 0.5) => SP.near(a, b, PX, by);
  try {
    const inks = {};
    for (const [name, tag] of THEMES) {
      const hc = tag === 'high-contrast';
      await theme(name);
      await pointerAway(page, c.f, until);
      await c.f.fill('#input', '/tasks');
      await c.f.press('#input', 'Enter');
      const m = await when((r) => r.open && r.theme === tag && r.title === 'Agent map' && r.parts.length === 3 && !!r.quiet);
      const s = m || await read();
      if (!check(!!m, `${tag}: /tasks opens the Agent map over a new Claude Code conversation`, s)) continue;
      /* Near the top: in the top quarter of the page; inside it, wide enough for its rows: 30 of the chat's size or most
         of a narrower page. */
      check(s.dialog.top >= 0 && s.dialog.top <= s.vh / 4 && s.dialog.left >= 0 && s.dialog.right <= s.vw && s.dialog.width >= Math.min(30 * s.chat, s.vw * 0.8)
        && near(s.dialog.left, (s.vw - s.dialog.width) / 2, 1),
        `${tag}: the dialog stands near the top of the page, inside it, in the middle across it`,
        { dialog: s.dialog, vw: s.vw, vh: s.vh });
      /* Words no larger than the chat's and no smaller than three quarters of them. */
      const small = (v) => v <= s.chat && v >= s.chat * 0.75;
      check(s.titleSize >= s.chat && s.titleSize <= s.chat * 1.5, `${tag}: its title is no smaller than the chat's size and not much larger`, { title: s.titleSize, chat: s.chat });
      check(s.intro === EMPTY && small(s.introSize) && s.introInk === s.quiet && !s.heads.length,
        `${tag}: under the title "${EMPTY}" in the dialog's quiet ink no larger than the chat's size, and no section heading over this conversation's row`,
        { intro: s.intro, size: s.introSize, ink: s.introInk, quiet: s.quiet, heads: s.heads });
      const tail = await until(async () => { const x = await c.f.evaluate(SE.readSchedule).catch(() => null); return SE.bare(x, sched) ? x : null; }, 5000, 200);
      check(!!tail, sched ? `${tag}: after the row, as ${SE.SETTING} is on, Agent Tower's Scheduled tasks section with no count and no card, only "${SE.ENTRY}"`
        : `${tag}: and, as ${SE.SETTING} is off, no Scheduled tasks section`, tail || { on: sched, sections: await c.f.evaluate(SE.readSchedule).catch(() => null) });
      /* A dot a quarter of the chat's size to one across; the chevron inside the row, no further in than that size. */
      check(s.name === 'This session' && s.weight === '600' && !!s.dot && s.dot.width >= s.chat / 4 && s.dot.width <= s.chat && !/^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(s.dot.fill)
        && !!s.go && s.go.right <= s.card.right + tol(0.5) && s.card.right - s.go.right <= s.chat,
      `${tag}: this conversation's row reads "This session" in a semibold weight, after a small dot, with a chevron just inside its edge`,
      { name: s.name, weight: s.weight, dot: s.dot, card: s.card, go: s.go });
      /* Ending at the words' right edge; at their left edge in a high contrast theme, a little out to the left of it, by
         no more than the chat's size, in the others. */
      const out = s.introBox ? s.introBox.left - s.card.left : null;
      check(!!s.introBox && near(s.card.left + s.card.width, s.introBox.left + s.introBox.width) && (hc ? near(out, 0) : out > 0.5 && out <= s.chat),
        hc ? `${tag}: the row is in line with the words and as wide as them` : `${tag}: the row reaches a little out to the left of the words, and to their right edge`,
        { card: s.card, intro: s.introBox });
      check(s.parts[0] === 'Main agent' && !!s.parts[1] && s.parts[2] === '0 tokens in context' && small(s.metaSize) && s.metaInk === s.quiet,
        `${tag}: its second line reads "Main agent", the model and "0 tokens in context" before the first reply, in that quiet ink and size`,
        { parts: s.parts, size: s.metaSize, ink: s.metaInk, quiet: s.quiet });
      inks[tag] = s.quiet;
      const expect = `A Claude Code chat tab in a ${tag} theme, dimmed, with the Agent map near the top of the page, in the middle across it: the title "Agent map" and a close cross; under it a quiet line "${EMPTY}"; then, with no section heading, one unframed row${hc ? ' framed by the theme\'s contrast border' : ''}: a grey dot, "This session" in bold, a chevron at the row's right, and under the title the quieter, smaller line "Main agent · ${s.parts[1]} · 0 tokens in context".${sched ? ` Under the row a section headed "SCHEDULED TASKS" with no count, holding only a "${SE.ENTRY}" button.` : ''}`;
      const opts = { features: ['claude-map-layout'], part: common.EDITOR, expect };
      if (tag === 'dark') await shot('claude-map-layout-01-dark', opts);
      else if (tag === 'light') await shot('claude-map-layout-02-light', opts);
      else await shot('claude-map-layout-03-high-contrast', opts);

      if (tag === 'dark') {
        await c.f.click('#background .map-card.map-main');
        const d = await when((r) => r.back && r.facts.length === 3);
        check(!!d && d.title === 'This session' && d.facts[0] === 'Idle' && d.facts[2] === '0 tokens in context' && d.state === '600',
          'a click on the row shows this conversation\'s details: a back button, its title, and "Idle", the model and the context in use, Idle in a semibold weight', d || await read());
        await shot('claude-map-layout-04-details', { features: ['claude-map-layout'], part: common.EDITOR,
          expect: 'The Agent map near the top of the page now shows this conversation\'s details: a back arrow, a grey dot and the title "This session", a close cross; under them "Idle" in bold followed by the model and "0 tokens in context" in quieter words. No list of rows.' });
        await c.f.click('#background .map-back');
        check(!!(await when((r) => !r.back && r.name === 'This session')), 'the back button goes back to the list', await read());
      }
      await c.f.click('#background .map-close').catch(() => {});
      await when((r) => !r.open, 10000);
    }
    check(!!inks.dark && !!inks.light && inks.dark !== inks.light, 'the quiet ink follows the theme: the dark and the light one differ', inks);
  } finally {
    await c.close();
  }
  try {
    await whileRuns(t, theme);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readLayout, readRun };
