// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box where the box is narrow, on every agent's page. There the model's name and the
 * selection's pill take a line over the buttons (chat.css, @container composer). Where the buttons still do not fit on
 * their line, as in a side bar, this takes parts of it up to the model's line one at a time, as the Claude Code panel's
 * new look fits its footer:
 *
 *   countdown  the prompt cache's minutes, while it is warm, are left out; the model's tooltip still has them
 *   readings   the context ring, and the cache's watch, go after the model's name
 *   word       the selection's pill says "3 lines" for "3 lines selected"
 *   menu       the / button goes up too, the sub-agent filter and this extension's buttons still on the buttons'
 *              line with it
 *   agents-up  on a Claude Code page, the agent map's pill goes up after the model's name, its words whole
 *   agents     on a Claude Code page, the agent map's pill says its count alone after its diagram mark
 *   pills      on a Claude Code page, as agents-up, where the model's line has room for the pill though not for 8em
 *   icon1..4   on a Claude Code or OpenCode page, the first one, two, three or four of this extension's own buttons on
 *              the buttons' line (history, information, Focus view, sound, which the panel's footer has not) go up
 *              after what went up before them, the leftmost first, as OpenCode Agent Plus puts its information button
 *              on the line above, each where that line has room for it
 *   fold       this extension's own buttons left on the buttons' line go into the … button's menu, the … button in
 *              their place (data-folded, data-more)
 *   more-up    the … button goes up after what went up before it, where that line has room for it
 *   more-swap  where it has not, the … button takes the place of the last of this extension's buttons that went up,
 *              which goes into the menu too
 *   more-swap2..4  where the / button has no room on that line, the next of those buttons, from the last that went up,
 *              goes into the menu too, one at a time, to give it theirs
 *   slash-fold where the / button has no room on that line, none of those buttons is left to give it theirs and
 *              nothing else is left to go up, the / button goes into the menu too, once the … button has come
 *              (data-folded)
 *
 * After each step the row is measured again and the next step is picked from that measurement, as the panel does: the
 * agent map's pill goes up first, wherever the model's line has room for 8em, or gives up the words after its count
 * where it is itself wider than that room; then, while the send button is off its line or the mode's words are cut, the
 * cache's minutes go first; then the agent map's pill, still on the buttons' line, where it takes at least the room the
 * mode lacks and the ring and the watch take less than that: up where the model's line has room for it, or without the
 * words after its count where that alone makes the room; then the ring and the watch where the model's line has room
 * for them, or the pill's last word where leaving it out would make that room (not while the agent map's pill is on the
 * buttons' line); else the agent map's pill gives up the words after its count, or goes up where the model's line has
 * room for it and the mode would not lose too much of its words with it there. Where none of that applies and the send
 * button is off its line or the mode's words are cut at all (on a Codex page, cut by more than they show), on a Claude
 * Code or OpenCode page this extension's own buttons go up one at a time, the leftmost first, each where the line it
 * goes to has room for it, so that the buttons keep their order and the mode its words whole; the ones left, on every
 * page, go into the … button's menu, and the … button goes up where that line has room for it, or else takes the place
 * of the last of them that went up; then the / button and its neighbours go up, where that line has room for them,
 * the buttons that went up going into the menu one at a time, the last first, where it has not.
 * Only once none of those is left do the ring and the watch, or the agent map's pill, go up where the model's line has
 * no room for them, as they do where the mode would lose too much of its words; they then take a line over the model's
 * (chat.css draws the lines from the bottom), and the … button can still go up after them. Where the mode is still cut
 * then, the / button goes into the … button's menu, so that neither the mode nor the send button is. Else the pill's
 * last word goes where the pill is cut, or where, on a line of its own, it would fit after the model's name without it.
 * The room a part needs is its width, its margins and the gap before it, and the line it goes to is the topmost over
 * the buttons', past its last part. So no part goes up to a line it does not fit on, and no button is left out of the row
 * without a place in the … menu. On a Claude Code or OpenCode page the subagent filter's pill is on the model's line
 * in the narrow box, last there (chat.css), and is not counted in that line's room: its words change with what it shows,
 * and coming or going it moves nothing else. It stops at the first pick already taken. #tools's data-lowered lists the steps
 * taken, which chat.css draws; they are worked out again from none whenever the box's width or the row's parts change.
 *
 * On a Codex page the agent map's pill ("goal paused") goes up to the model's line last, once the steps are taken, where
 * that line has room left for it whole, as Codex's composer footer keeps the pill on a line with its other parts rather
 * than on one of its own (#tools data-map-up, which codex-chrome.css draws; without it the pill has a line of its own
 * under the buttons). It is read again from where it is without the mark, each time; and it stays up only where it lands
 * on that line with the model's name cut short no more than before and its own words whole. A pill there only for the
 * running turn's commands (#background data-turn-only, chat.js) that does not go up is left out of the row (#tools
 * data-map-off) rather than given a line of its own: it comes and goes with each of those commands, and a line of its
 * own would lift the buttons as each starts and drop them as it ends. A pill the host's map has of its own, whose words
 * those commands lengthen (its summary's .cx-pill-own, chat.js), is placed with its shorter words (#tools
 * data-turn-off), and gets its longer words back only if it lands in the same place with them and they are not cut. In
 * a wider box codex-chrome.js keeps the same marks.
 *
 * A wider box's row, on a Claude Code or OpenCode page, is fitted as the panel's new look picks its footer's fit stage:
 * as it is where its parts fit on its line; else squeezed (#tools data-fit="1", claude-composer-footer.css: no gaps,
 * the selection's pill without its mark and its last word, and cut short down to its least width), and where even that
 * does not fit, taking the squeezes the row has one at a time (data-squeeze): the warm cache's watch without its mark,
 * the agent map's pill without the words after its count, then the watch without its minutes, the pill cut short down
 * to its least width again before each next one, as the panel counts its chip at its least width at fit stage 1; else
 * the narrow box's lines (#composer data-fit="lines", to which chat.css's rules for the narrow box answer too), with
 * the steps above. Each is read from stage 0, with no mark, each time. The parts fit where none of them but the
 * squeezed pill is cut short and the last ends inside the row, to the fraction of a pixel. A box wider than the width
 * at which the row last needed those lines, with the same parts, keeps them until it is LINES_SLACK pixels wider than
 * that, as the narrow box's lines are kept until the box is that much wider than 400 pixels: dragged to and fro over
 * the width where the row fits on one line, it changes its lines once each way rather than back and forth (stays()). A
 * file's pill, unlike a selection's, fits only with its name whole: a row that would cut it short to stay squeezed onto
 * one line goes on to the next squeeze, and to the narrow box's lines, where the pill has a line of its own (chat.css).
 * A Codex page keeps Codex's footer and is never marked (codex-chrome.css).
 *
 * The logic that needs no DOM is exported for the tests (require) and is window.ComposerFit in the page.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ComposerFit = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* This extension's own buttons going up one at a time (look() marks the first of them data-up, chat.css). */
  const ICONS = Object.freeze(['icon1', 'icon2', 'icon3', 'icon4']);
  /* The buttons gone up that go into the menu again, the last first: the … button in the first one's place. */
  const SWAPS = Object.freeze(['more-swap', 'more-swap2', 'more-swap3', 'more-swap4']);
  const STEPS = Object.freeze(['countdown', 'readings', 'word', 'menu', 'fold', 'more-up', ...SWAPS, 'slash-fold', 'agents-up', 'agents', 'pills', ...ICONS]);

  /*
   * The step to take next in the row `m`, as look() reads it, with `taken` taken; null where there is none, or where
   * the one picked is taken already. `m`: { off, modeCut, modeShown, font, warm, readings, room, roomNoWord, wordCut }:
   * `off` while the send button is not on the buttons' line; `modeCut` and `modeShown` the pixels of the mode's words
   * cut and still shown, `font` the mode's font size; `warm` while the cache's watch shows its minutes; `readings` the
   * room the ring and the watch take on the buttons' line; `room` what the model's line has left, the pill's width over
   * 7em counted as room, and `roomNoWord` that with the pill's last word left out; `wordCut` while the pill's words are
   * cut short, or while it has a line of its own and would fit after the model's name without its last word (a Claude
   * Code or OpenCode page); on a Claude Code page, `agents` the room the agent map's pill takes on the buttons' line (0
   * once it went up), `em8` 8em of its words' size, `rest` while it still says words after its count, and `restWidth`
   * the room those words take; `icons` how many of this extension's own buttons are still on the buttons' line, and
   * `whole` where the mode keeps its words whole (a Claude Code or OpenCode page): there its words cut at all take
   * those buttons up and then the / button, where elsewhere only the mode cut by more than it shows takes the / button.
   * `spare` the room left on the line a part going up ends, the topmost over the buttons', the selection pill's, the
   * subagent filter's and the agent map pill's not counted (`room` where it is not read); `ownNext` the room the next of
   * this extension's own buttons on the buttons' line takes, `more` the … button's, `slash` the / button's, each with
   * its margins and the gap before it, or 0 where it is not shown. A part goes up only where `spare` holds it.
   */
  function next(m, taken) {
    const has = (s) => taken.includes(s);
    if (m.agents > 0 && m.em8 > 0 && m.em8 <= m.room) {
      const up = m.rest && m.agents > m.room ? 'agents' : 'agents-up';
      return has(up) ? null : up;
    }
    const cut = m.off ? Infinity : m.modeCut;
    const fits = (w) => w > 0 && w <= m.room;
    /* The mode loses too much of its words to stay as it is, once it is given `w` more pixels: (cut - w + font size) x
       3 > shown + w - font size. */
    const losesMuch = (w = 0) => m.off || (m.modeCut > w && (m.modeCut - w + m.font) * 3 > m.modeShown + w - m.font);
    const spare = typeof m.spare === 'number' ? m.spare : m.room;
    const goes = (w) => w > 0 && w <= spare;
    let pick = null;
    /* The ring and the watch, or the agent map's pill, with no room for them on the model's line: taken only once
       nothing else can make room (below). */
    let over = null;
    if (cut > 0) {
      const readings = has('readings') ? 0 : m.readings;
      /* The agent map's pill while it is on the buttons' line, and the room the words after its count take there. */
      const pill = m.agents > 0 ? m.agents : 0;
      const rest = pill > 0 && m.rest ? m.restWidth || 0 : 0;
      if (!has('countdown') && m.warm) pick = 'countdown';
      else if (pill > 0 && readings < cut && pill >= cut && fits(pill - rest)) pick = m.rest ? 'agents' : 'pills';
      else if (readings > 0 && fits(readings)) pick = 'readings';
      else if (pill === 0 && readings > 0 && readings >= cut && !has('word') && fits(Math.max(1, readings + m.room - m.roomNoWord))) pick = 'word';
      else if (pill > 0 && m.rest) pick = readings > 0 && losesMuch(rest) && !fits(pill - rest) ? 'readings' : 'agents';
      else if (pill > 0 && fits(pill) && !losesMuch(pill)) pick = 'pills';
      else if (losesMuch()) over = readings > 0 ? 'readings' : pill > 0 ? 'pills' : null;
    }
    const short = m.off || (m.whole ? m.modeCut > 0 : m.modeCut > m.modeShown);
    /* Room is made with this extension's own buttons, as they go up or into the menu, wherever the mode is cut short or
       would otherwise have the ring go up with no room for it. */
    const tight = short || !!over;
    const lifted = taken.filter((s) => ICONS.includes(s)).length;
    const swaps = taken.filter((s) => SWAPS.includes(s)).length;
    if (!pick && tight && (m.icons || 0) > 0 && !has('fold') && !has('menu')) pick = m.whole && lifted < ICONS.length && goes(m.ownNext) ? ICONS[lifted] : 'fold';
    if (!pick && tight && has('fold') && !has('more-up') && !swaps) pick = goes(m.more) ? 'more-up' : lifted > 0 ? 'more-swap' : null;
    if (!pick && short && !has('menu') && goes(m.slash)) pick = 'menu';
    /* The / button with no room on that line, where buttons went up there: they go into the menu, the last first, each
       giving it its room, the … button coming first if it has not, and taking the first one's place. */
    if (!pick && short && !has('menu') && (m.slash || 0) > 0 && lifted - swaps > 0 && swaps < SWAPS.length) {
      pick = !has('fold') ? 'fold' : !has('more-up') && !swaps ? 'more-swap' : SWAPS[swaps];
    }
    if (!pick && over && !has(over)) pick = over;
    /* Still no room for it there, none of those buttons left to give it theirs, and nothing left to go up: the / button
       goes into the menu too, the … button being shown already (the fold step), rather than the mode's words or the
       send button being cut. */
    if (!pick && short && !has('menu') && (m.slash || 0) > 0 && has('fold')) pick = 'slash-fold';
    if (!pick) pick = m.wordCut && !has('word') ? 'word' : null;
    return pick && !has(pick) ? pick : null;
  }

  /* How many pixels of words `need` pixels wide a box `width` pixels wide inside cuts short, as the page draws them: any
     overflow past half of the 64ths of a pixel the page is laid out in, since a select draws its ellipsis as soon as
     its words do not fit. The box's width is its drawn width, not a whole number of pixels: Ask before edits 0.2px
     short of its room shows "Ask before e…". */
  const CUT_SLACK = 1 / 128;
  function cutOf(need, width) {
    const d = need - width;
    return d > CUT_SLACK ? d : 0;
  }

  /* The steps to take. `look(steps)` lays the row out with `steps` taken and reads it (next()). */
  function lower(look) {
    const taken = [];
    for (let i = 0; i <= STEPS.length; i++) {
      const step = next(look(taken), taken);
      if (!step) break;
      taken.push(step);
    }
    return taken;
  }

  /* The squeezes of a row wider than the narrow box, in the panel's order: the watch's mark, then the agent map's
     pill's words after its count ('agents', claude-map-look.css), then the watch's minutes. */
  const SQUEEZES = Object.freeze(['clock', 'agents', 'countdown']);

  /*
   * How a row wider than the narrow box fits, as the panel's new look picks its footer's fit stage: stage 0 where its
   * parts fit on its line as they are; else stage 1, squeezed, where they fit with the squeezes taken so far, each
   * next one the first the row has (`has(s)`) not yet taken; else stage 2, the narrow box's lines, with no squeeze.
   * `fits(stage, squeeze)` lays the row out at that stage with those squeezes and says whether its parts fit on its
   * line. Returns { stage, squeeze }.
   */
  function wide(fits, has) {
    if (fits(0, [])) return { stage: 0, squeeze: [] };
    const squeeze = [];
    for (;;) {
      if (fits(1, squeeze.slice())) return { stage: 1, squeeze };
      const more = SQUEEZES.find((s) => !squeeze.includes(s) && has(s));
      if (!more) return { stage: 2, squeeze: [] };
      squeeze.push(more);
    }
  }

  /*
   * Whether wide() fit `a` takes more off the row than fit `b`: stage 2, the narrow box's lines, more than any
   * squeezing; stage 1 with more squeezes more than with fewer (they are taken in one order); stage 1 more than stage 0.
   * A row that fits one way fits every way that takes more off it.
   */
  const rank = (f) => (!f ? -1 : f.stage === 2 ? Infinity : f.stage === 1 ? 1 + f.squeeze.length : 0);
  function tighter(a, b) {
    return rank(a) > rank(b);
  }

  /* How long a box with the same parts keeps the narrow box's lines as it widens: until it is this many pixels wider
     than the width at which the row last needed them. */
  const LINES_SLACK = 16;
  /*
   * Whether a box `width` wide that fits on one line keeps the narrow box's lines. `parts` are its row's parts (rowKey
   * without the width); `last` is { width, parts }, the width at which the row last needed the lines and its parts then,
   * or null once it has left them. Only a box wider than that by less than LINES_SLACK keeps them; one no wider, which
   * fits on one line all the same, takes it.
   */
  function stays(last, width, parts) {
    return !!last && last.parts === parts && width > last.width && width < last.width + LINES_SLACK;
  }

  /*
   * Whether a Codex page's agent map pill goes up to the model's line: `need` the room it takes there (its width, its
   * margins and the gap before it, as the ring's is counted), `free` what that line has left past its last part once
   * the steps are taken, none of the selection pill's own room counted.
   */
  function mapFits(need, free) {
    return need > 0 && need <= free;
  }

  return { STEPS, ICONS, SWAPS, SQUEEZES, LINES_SLACK, next, lower, wide, tighter, stays, mapFits, cutOf };
}));

(function () {
  if (typeof window !== 'object' || !window || typeof document !== 'object' || typeof module === 'object') return;
  const F = window.ComposerFit;
  const tools = document.getElementById('tools');
  const composer = document.getElementById('composer');
  if (!F || !tools || !composer) return;

  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  /* A Claude Code or OpenCode page keeps the mode's words whole (next()), its own buttons going up first. */
  const whole = document.body.dataset.look !== 'codex';
  /* This extension's own buttons on the buttons' line, in the row's order; the panel's footer has none of them. */
  const OWN = Object.freeze(['historyBtn', 'infoBtn', 'focusBtn', 'mapBtn', 'sound']);
  const own = () => OWN.map((id) => document.getElementById(id)).filter((e) => e && e.parentElement === tools);
  const mark = (e, name, on) => { if (on) { if (!e.hasAttribute(name)) e.setAttribute(name, ''); } else if (e.hasAttribute(name)) e.removeAttribute(name); };

  /*
   * The … button and its menu: this extension's own buttons the row has no room for (the fold step, data-folded), the /
   * button where even it has none (the slash-fold step), and the ones it gives up where it is narrow (the history and
   * changes buttons, chat.css's --given-way), by name, in the row's order; a click on one, or Enter on it, clicks the
   * button. The button shows while the menu has any (#tools data-more), after this extension's own buttons, or up on
   * the model's line (the more-up and more-swap steps). The menu opens over it as the subagent filter's opens over its
   * pill, and closes on Esc, a click elsewhere or a resize (below, with the fitting's resize).
   */
  /* The names are short enough for the menu in a box 200px wide, its check after them. */
  const MORE_WORDS = 'More actions';
  const NAMES = Object.freeze({ historyBtn: 'Open another conversation', infoBtn: 'About this conversation', focusBtn: 'Focus view', mapBtn: 'Agent map', sound: 'Chime when done' });
  const more = document.createElement('button');
  more.id = 'toolsMore';
  more.className = 'tool-btn';
  more.type = 'button';
  more.title = MORE_WORDS;
  more.setAttribute('aria-label', MORE_WORDS);
  more.setAttribute('aria-haspopup', 'menu');
  more.setAttribute('aria-expanded', 'false');
  const dots = document.createElement('i');
  dots.className = 'codicon codicon-ellipsis';
  dots.setAttribute('aria-hidden', 'true');
  more.append(dots);
  const lastOwn = [...own()].pop();
  if (lastOwn) lastOwn.after(more);
  else tools.insertBefore(more, tools.querySelector(':scope > .send-group'));
  const menu = document.createElement('div');
  menu.id = 'toolsMenu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', MORE_WORDS);
  menu.tabIndex = -1;
  menu.hidden = true;
  const dock = document.getElementById('dock') || composer.parentElement || document.body;
  dock.append(menu);
  const givenWay = (e) => !e.hidden && !e.hasAttribute('data-folded') && getComputedStyle(e).getPropertyValue('--given-way').trim() === '1';
  const listed = () => [...tools.children].filter((e) => e !== more && (e.hasAttribute('data-folded') || ((e.id === 'historyBtn' || e.classList.contains('cl-review')) && givenWay(e))));
  let rows = [];
  let at = 0;
  const pickRow = (i) => { at = Math.max(0, Math.min(i, rows.length - 1)); rows.forEach((r, k) => r.classList.toggle('active', k === at)); };
  function closeMenu(refocus) {
    if (menu.hidden) return;
    menu.hidden = true;
    more.setAttribute('aria-expanded', 'false');
    if (refocus) more.focus();
  }
  /* Draws the menu's rows from what it lists now; false where it lists nothing. */
  function paintMenu() {
    const items = listed();
    rows = items.map((b, i) => {
      const r = document.createElement('div');
      const pressed = b.getAttribute('aria-pressed');
      r.className = 'menu-item';
      r.setAttribute('role', pressed === null ? 'menuitem' : 'menuitemcheckbox');
      if (pressed !== null) r.setAttribute('aria-checked', pressed === 'true' ? 'true' : 'false');
      r.dataset.i = String(i);
      const name = document.createElement('span');
      name.className = 'menu-name';
      name.textContent = NAMES[b.id] || b.getAttribute('aria-label') || b.title || b.textContent.trim();
      r.append(name);
      if (pressed === 'true') { const tick = document.createElement('i'); tick.className = 'codicon codicon-check'; tick.setAttribute('aria-hidden', 'true'); r.append(tick); }
      r._button = b;
      return r;
    });
    if (!rows.length) return false;
    menu.replaceChildren(...rows);
    pickRow(Math.min(at, rows.length - 1));
    return true;
  }
  function openMenu() {
    at = 0;
    if (!paintMenu()) return;
    menu.hidden = false;
    more.setAttribute('aria-expanded', 'true');
    /* Over the button, inside the dock, its left edge at the button's where the dock has room for it. */
    const d = dock.getBoundingClientRect(), b = more.getBoundingClientRect();
    menu.style.left = `${Math.round(Math.max(0, Math.min(b.left - d.left, d.width - menu.offsetWidth)))}px`;
    menu.style.bottom = `${Math.round(d.bottom - b.top + 4)}px`;
    menu.focus();
  }
  const choose = (r) => { const b = r && r._button; closeMenu(true); if (b) b.click(); };
  more.addEventListener('click', (e) => { e.stopPropagation(); if (menu.hidden) openMenu(); else closeMenu(false); });
  more.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (menu.hidden) openMenu(); } });
  menu.addEventListener('click', (e) => { e.stopPropagation(); choose(e.target.closest('.menu-item')); });
  menu.addEventListener('mousemove', (e) => { const r = e.target.closest('.menu-item'); if (r) pickRow(Number(r.dataset.i)); });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (rows.length) pickRow((at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(rows[at]); }
    else if (e.key === 'Tab') closeMenu(false);
  });
  /* Esc closes the menu before the page's own Esc (chat.js) can stop the turn. */
  if (typeof document.addEventListener === 'function') document.addEventListener('keydown', (e) => { if (!menu.hidden && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); } }, true);
  if (typeof document.addEventListener === 'function') document.addEventListener('mousedown', (e) => { if (!menu.hidden && !menu.contains(e.target) && !more.contains(e.target)) closeMenu(false); });

  const set = (steps) => {
    const v = steps.join(' ');
    if (v) { if (tools.dataset.lowered !== v) tools.dataset.lowered = v; } else if (tools.dataset.lowered !== undefined) delete tools.dataset.lowered;
    /* The first of the shown ones up, as many as the icon steps taken, less the one whose place the … button takes;
       with the fold step, the others go into the menu. Read with none of them in it. */
    const fold = steps.includes('fold');
    const swaps = steps.filter((s) => F.SWAPS.includes(s)).length;
    let up = steps.filter((s) => F.ICONS.includes(s)).length - swaps;
    const mine = own();
    for (const e of mine) mark(e, 'data-folded', false);
    const slash = document.getElementById('slashBtn');
    if (slash && slash.parentElement === tools) mark(slash, 'data-folded', steps.includes('slash-fold'));
    for (const e of mine) {
      const showing = shown(e);
      const on = up > 0 && showing;
      if (on) up--;
      mark(e, 'data-up', on);
      mark(e, 'data-folded', fold && showing && !on);
    }
    const menuHas = fold || listed().length > 0;
    if (menuHas) { if (tools.dataset.more === undefined) tools.dataset.more = ''; } else if (tools.dataset.more !== undefined) delete tools.dataset.more;
    mark(more, 'data-up', steps.includes('more-up') || swaps > 0);
  };
  /* Once a fitting is done, an open menu shows what the row now lists, or closes where it lists nothing. Not on each
     set(): a fitting starts from none of the steps, and the menu would close as the fitting began. */
  const menuAfterFit = () => {
    if (menu.hidden) return;
    if (tools.dataset.more === undefined || !paintMenu()) closeMenu(false);
  };
  const px = (v) => parseFloat(v) || 0;
  /* The width of the words `text` in the font of `e`, as the page lays them out: a span with `e`'s font, out of sight
     in a shadow root of its own, so that setting its words and font reaches none of the page's mutation observers. Its
     box is inert and goes on the page's root element, after the body, not in the body: Claude Code's sign-in page makes
     the body's other children inert as it comes up (claude-signin.js cover()), and a box first added after that would be
     the one child left in reach under it. Not a canvas's measure: a canvas measures words at their CSS size, while the page lays them
     out at their size on the screen, and in a window zoomed out to 0.69 screen pixels a CSS pixel (zoom level -2, as
     on a macOS runner) the mode's words read 0.02px to 0.14px wider on a canvas than the select laid out to fit them,
     so that they counted as cut where nothing was, and the row took step after step for them. */
  const FONT = ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'fontStretch', 'fontVariant', 'fontKerning', 'fontFeatureSettings',
    'fontVariationSettings', 'letterSpacing', 'wordSpacing', 'textTransform', 'textRendering'];
  let gauge = null;
  const wordsWidth = (e, text) => {
    try {
      if (!gauge || !gauge.isConnected) {
        const host = document.createElement('div');
        host.setAttribute('aria-hidden', 'true');
        host.inert = true;
        host.style.cssText = 'position: fixed; left: 0; top: 0; width: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none;';
        gauge = document.createElement('span');
        gauge.style.cssText = 'position: absolute; left: 0; top: 0; white-space: pre; padding: 0; border: 0; margin: 0;';
        host.attachShadow({ mode: 'open' }).append(gauge);
        (document.documentElement || document.body).append(host);
      }
      const s = getComputedStyle(e);
      for (const k of FONT) if (gauge.style[k] !== s[k]) gauge.style[k] = s[k];
      if (gauge.textContent !== text) gauge.textContent = text;
      return gauge.getBoundingClientRect().width;
    } catch (_) { return 0; }
  };
  /* The pixels of `e`'s words cut short. */
  const overflow = (e) => { const d = e ? e.scrollWidth - e.clientWidth : 0; return d > 1 ? d : 0; };
  /* The narrow box's rules are on: they put a break before the buttons' line. */
  const narrow = () => getComputedStyle(tools, '::before').content !== 'none';
  /* A Codex page keeps its own row in a wider box (codex-chrome.css). */
  const squeezes = document.body.dataset.look !== 'codex';
  const stageAt = (stage, squeeze) => {
    if (stage === 1) { if (tools.dataset.fit !== '1') tools.dataset.fit = '1'; } else if (tools.dataset.fit !== undefined) delete tools.dataset.fit;
    const v = stage === 1 ? squeeze.join(' ') : '';
    if (v) { if (tools.dataset.squeeze !== v) tools.dataset.squeeze = v; } else if (tools.dataset.squeeze !== undefined) delete tools.dataset.squeeze;
  };
  /* The pixels of `e`'s words cut short at most, in it or in anything inside it, as the panel counts them: none of what
     is placed out of the flow or set inline, nor inside something held to its own width in pixels (max-width), which
     is cut as it is meant to be. */
  function cutBy(e) {
    let most = 0;
    const held = (x) => {
      for (let y = x; y; y = y === e ? null : y.parentElement) {
        const c = getComputedStyle(y);
        if (y !== x && (c.position === 'absolute' || c.position === 'fixed')) return true;
        if (/px$/.test(c.maxWidth) && y.clientWidth >= parseFloat(c.maxWidth) - 1) return true;
      }
      return false;
    };
    for (const x of [e, ...e.querySelectorAll('*')]) {
      if (!(x instanceof HTMLElement)) continue;
      const c = getComputedStyle(x);
      if (c.position === 'absolute' || c.position === 'fixed' || c.display === 'inline' || c.display === 'none') continue;
      const d = x.scrollWidth - x.clientWidth;
      if (d > 1 && !held(x)) most = Math.max(most, d);
    }
    return most;
  }
  /* Whether the row's shown parts fit on its line as they are laid out: none of them cut short, except a selection's
     pill at stage 1, which is cut short there down to its least width with its × out of sight once it has no room (the
     panel counts its chip at that width at fit stage 1); a file's pill keeps its name whole. The last of them, with its
     margin, must end inside the row's padding, by its real edge rather than a whole pixel of slack. The page is laid
     out in 64ths of a device pixel and the row's padding is read as it is set, so the edge is allowed two of them: in a
     window zoomed out, as on a macOS runner, 5px of padding is laid out as 4.995px, and a send button flush with it
     would read 0.005px past it. */
  const GRAIN = 2 / 64;
  function lineFits(stage) {
    const s = getComputedStyle(tools);
    const edge = tools.getBoundingClientRect().right - px(s.borderRightWidth) - px(s.paddingRight);
    const chip = document.getElementById('ctxPill');
    const pill = chip && !chip.classList.contains('ctx-file') ? chip : null;
    let end = -Infinity;
    for (const e of tools.children) {
      if (!shown(e)) continue;
      const c = getComputedStyle(e);
      if (c.position === 'absolute' || c.position === 'fixed' || e.classList.contains('spacer')) continue;
      if (!(stage === 1 && e === pill) && cutBy(e) > 0) return false;
      end = Math.max(end, e.getBoundingClientRect().right + px(c.marginRight));
    }
    return end <= edge + GRAIN / (window.devicePixelRatio || 1);
  }
  const warmClock = () => shown(tools.querySelector('.cl-cache[data-cache-window="warm"]'));
  /* Whether squeeze `s` applies to the row: the warm watch for 'clock' and 'countdown', the words after the agent map
     pill's count for 'agents' (chat.js paintMap). */
  const hasSqueeze = (s) => (s === 'agents' ? [...tools.querySelectorAll('#background:not(.solo) > summary [data-pill-rest]')].some((e) => !!e.textContent && shown(e.closest('#background'))) : warmClock());

  function look(steps) {
    set(steps);
    const s = getComputedStyle(tools);
    const gap = px(s.columnGap);
    const group = tools.querySelector('.send-group');
    /* The buttons' line: the parts in the row's own order, the first of them where it starts. */
    const first = [...tools.children].find((e) => shown(e) && !e.classList.contains('spacer') && Number(getComputedStyle(e).order) === 0 && e !== group);
    let off = false;
    if (shown(group) && first) {
      const g = group.getBoundingClientRect(), f = first.getBoundingClientRect();
      off = g.top >= f.bottom - 1 || g.bottom <= f.top + 1;
    }
    const select = tools.querySelector('.send-group .mode-pick select');
    let modeCut = 0, modeShown = 0, font = 0;
    if (shown(select) && select.selectedIndex >= 0) {
      /* In plan mode on a Claude Code page the words keep the room of "Auto" (claude-mode-pill.css,
         claude-mode-hold.js), and what is cut of them is counted from that room, as the panel counts it. */
      const hold = document.body.dataset.agent === 'Claude Code' && document.body.dataset.clMode === 'plan' && window.ClaudeModeHold
        ? wordsWidth(select, window.ClaudeModeHold.HOLD) : 0;
      const need = Math.max(wordsWidth(select, select.options[select.selectedIndex].text), hold);
      const c = getComputedStyle(select);
      modeShown = select.getBoundingClientRect().width - px(c.paddingLeft) - px(c.paddingRight) - px(c.borderLeftWidth) - px(c.borderRightWidth);
      modeCut = F.cutOf(need, modeShown);
      font = px(c.fontSize);
    }
    const clock = tools.querySelector('.cl-cache');
    const warm = shown(clock) && clock.dataset.cacheWindow === 'warm';
    /* What a part takes on its line: its width, its margins and the gap after it. */
    const takes = (e) => { if (!shown(e)) return 0; const c = getComputedStyle(e); return e.getBoundingClientRect().width + px(c.marginLeft) + px(c.marginRight) + gap; };
    const readings = takes(document.getElementById('ring')) + takes(clock);
    /* The model's line: from the last part on it to the row's inner edge, and the pill on it giving way to 7em. */
    const pill = document.getElementById('ctxPill');
    const label = document.getElementById('addSelection');
    const word = label && label.querySelector('.sel-word');
    const model = tools.querySelector('.model-pill');
    let room = 0, roomNoWord = 0, free = 0, spare = 0;
    if (shown(model)) {
      const mb = model.getBoundingClientRect();
      const t = tools.getBoundingClientRect();
      let end = mb.right, give = 0, giveNoWord = 0;
      for (const e of tools.children) {
        if (!shown(e) || (whole && e.id === 'subBtn')) continue;
        const b = e.getBoundingClientRect();
        if (!(b.top < mb.bottom && b.bottom > mb.top)) continue;
        end = Math.max(end, b.right);
        if (e === pill) {
          give = Math.max(0, b.width - 7 * px(getComputedStyle(pill).fontSize));
          giveNoWord = Math.max(give, shown(word) ? word.getBoundingClientRect().width - overflow(label) - 1 : 0);
        }
      }
      const edge = t.right - px(s.paddingRight) - px(s.borderRightWidth);
      room = edge - end + give;
      roomNoWord = edge - end + giveNoWord;
      free = edge - end;
      /* The topmost of the lines over the buttons', where the next part to go up ends: the parts there, the model's
         name's line's (order -2) before any step and the lines from the model's up (order 2 and over) after, but the
         selection pill, the subagent filter and the agent map's pill, which go after what goes up. */
      const upper = [...tools.children].filter((e) => shown(e) && e !== pill && e.id !== 'subBtn' && e.id !== 'background' && !e.classList.contains('spacer')
        && Math.abs(Number(getComputedStyle(e).order) || 0) >= 2).map((e) => e.getBoundingClientRect());
      const top = upper.reduce((a, b) => (!a || b.top < a.top ? b : a), null);
      const last = top ? Math.max(...upper.filter((b) => b.top < top.bottom && b.bottom > top.top).map((b) => b.right)) : end;
      spare = edge - last;
    }
    /* On a Claude Code or OpenCode page, a selection's pill that has a line of its own (chat.css keeps its words whole
       there) and would sit after the model's name without its last word, counting its margins and the gap before it. */
    let wordUp = false;
    if (whole && shown(model) && shown(pill) && shown(word)) {
      const mb = model.getBoundingClientRect(), pb = pill.getBoundingClientRect();
      if (!(pb.top < mb.bottom && pb.bottom > mb.top)) {
        const c = getComputedStyle(pill);
        wordUp = pb.width - word.getBoundingClientRect().width + px(c.marginLeft) + px(c.marginRight) + gap <= free;
      }
    }
    /* On a Claude Code page, the agent map's pill, on the buttons' line until it goes up. */
    const bg = document.body.dataset.agent === 'Claude Code' ? document.getElementById('background') : null;
    const pillShown = !!bg && shown(bg) && !bg.classList.contains('solo');
    const agents = pillShown && !steps.includes('agents-up') && !steps.includes('pills') ? takes(bg) : 0;
    const em8 = pillShown ? 8 * px(getComputedStyle(bg).fontSize) : 0;
    const restWords = pillShown ? [...bg.querySelectorAll(':scope > summary [data-pill-rest]')].filter((e) => !!e.textContent) : [];
    const rest = !steps.includes('agents') && restWords.length > 0;
    /* The room the words after the count take, counted as the panel counts its pill's: their width and margins plus
       2px. */
    const restWidth = rest ? restWords.reduce((n, e) => { const c = getComputedStyle(e); return n + e.getBoundingClientRect().width + px(c.marginLeft) + px(c.marginRight) + 2; }, 0) : 0;
    /* This extension's own buttons still on the buttons' line, the room the next of them takes on the line it would go
       up to, and the … and / buttons' there. */
    const down = steps.includes('menu') ? [] : own().filter((e) => shown(e) && !e.hasAttribute('data-up'));
    const slashBtn = document.getElementById('slashBtn');
    return { off, modeCut, modeShown, font, warm, readings, room, roomNoWord, free, wordCut: shown(word) && (overflow(label) > 0 || wordUp), agents, em8, rest, restWidth,
      icons: down.length, whole, spare, ownNext: down.length ? takes(down[0]) : 0, more: more.hasAttribute('data-up') ? 0 : takes(more), slash: steps.includes('menu') ? 0 : takes(slashBtn) };
  }

  /* A Codex page's agent map pill, which goes up to the model's line last (data-map-up); none on another page. */
  const map = squeezes ? null : document.getElementById('background');
  const mapUp = (on) => {
    if (on) { if (tools.dataset.mapUp === undefined) tools.dataset.mapUp = ''; } else if (tools.dataset.mapUp !== undefined) delete tools.dataset.mapUp;
  };
  /* Takes the pill out of the row (codex-chrome.css). The mark is set and cleared here while the box is narrow and by
     codex-chrome.js while it is wider, so that each reads the row as the other left it only where the box's width
     changed between them. */
  const mapOff = (on) => {
    if (on) { if (tools.dataset.mapOff === undefined) tools.dataset.mapOff = ''; } else if (tools.dataset.mapOff !== undefined) delete tools.dataset.mapOff;
  };
  /* Shows the pill's shorter words, without the running turn's commands, instead of its whole ones (codex-chrome.css);
     set and cleared as data-map-off is. */
  const turnOff = (on) => {
    if (on) { if (tools.dataset.turnOff === undefined) tools.dataset.turnOff = ''; } else if (tools.dataset.turnOff !== undefined) delete tools.dataset.turnOff;
  };
  /* The pill up where the model's line, read again with the steps fit() took, has room left for it whole; back where it
     lands off that line, with the model's name cut short more than before or its own words cut. Returns whether it is
     up. */
  function liftMap() {
    const m = look((tools.dataset.lowered || '').split(' ').filter(Boolean));
    const c = getComputedStyle(map), b = map.getBoundingClientRect();
    if (!F.mapFits(b.width + px(c.marginLeft) + px(c.marginRight) + px(getComputedStyle(tools).columnGap), m.free)) return false;
    const model = tools.querySelector('.model-pill');
    const before = cutBy(model);
    mapUp(true);
    const mb = model.getBoundingClientRect(), pb = map.getBoundingClientRect();
    if (!(pb.top < mb.bottom && pb.bottom > mb.top) || cutBy(model) > before || overflow(map.querySelector('summary')) > 0) {
      mapUp(false);
      return false;
    }
    return true;
  }
  /* Places the pill (liftMap). A pill there only for the running turn's commands that does not go up is left out of the
     row. One whose words those commands lengthen is placed with its shorter words, and gets the longer ones back only
     if it lands in the same place with them and they are not cut. Neither happens while the pill is open or has the
     keyboard. */
  function raiseMap() {
    if (!shown(map) || map.classList.contains('solo')) return;
    const hold = !map.open && !map.contains(document.activeElement);
    const sum = map.querySelector('summary');
    const longer = hold && !!sum && !!sum.querySelector(':scope > .cx-pill-own');
    if (longer) turnOff(true);
    const up = liftMap();
    if (!up && hold && map.hasAttribute('data-turn-only')) mapOff(true);
    if (!longer) return;
    turnOff(false);
    mapUp(false);
    if (liftMap() === up && overflow(sum) === 0) return;
    mapUp(up);
    turnOff(true);
  }

  let queued = false;
  /* The wide box's last fit and the key it was made for: the box's width and the parts the row shows (rowKey). When
     only the parts' words changed, as when the selection's pill goes from a file's name to "N lines selected" and
     back, the tighter of the old and new fits is kept, so the row's other parts do not move each time the pill's words
     change back. */
  let held = null;
  /* The parts the row shows, and with them the box's width (rowKey). */
  const partsKey = () => {
    const parts = [...tools.children].filter(shown).map((e) => e.id || e.classList[0] || e.tagName);
    const cache = tools.querySelector('.cl-cache');
    return `${parts.join(',')}|${cache ? cache.dataset.cacheWindow || '' : ''}`;
  };
  const rowKey = () => `${composer.clientWidth}|${partsKey()}`;
  /* The width at which the row last needed the narrow box's lines, in the narrow box or as a wider box's fit, with its
     parts then (F.stays). */
  let linesAt = null;
  /* The width of the box when the row was last fitted. */
  let fittedAt = -1;
  /* The same to a 64th of a pixel, as laid out (0 where it cannot be read). The whole-pixel clientWidth hides a change
     of less than a pixel, which where a CSS pixel is not a whole number of the screen's (a window zoomed out, as a
     macOS runner's at zoom level -2) can be the fraction of a pixel the mode's words lacked when the row was fitted:
     the box widened by it would keep the steps it took for the narrower box, where working the row out afresh takes
     none. */
  let fittedExact = -1;
  const exactWidth = () => { try { const w = composer.getBoundingClientRect().width; return Number.isFinite(w) ? Math.round(w * 64) / 64 : 0; } catch (_) { return 0; } };
  function fit() {
    queued = false;
    fittedAt = composer.clientWidth;
    fittedExact = exactWidth();
    stageAt(0, []);
    if (composer.dataset.fit !== undefined) delete composer.dataset.fit;
    /* Reads the parts with no step taken, as for a wider box. */
    if (narrow()) { held = null; set([]); linesAt = { width: composer.clientWidth, parts: partsKey() }; set(F.lower(look)); return; }
    set([]);
    if (!squeezes) return;
    let got = F.wide((stage, squeeze) => { stageAt(stage, squeeze); return lineFits(stage); }, hasSqueeze);
    const key = rowKey();
    if (held && held.key === key && F.tighter(held.got, got)) got = held.got;
    held = { key, got };
    const parts = partsKey();
    if (got.stage === 2) linesAt = { width: composer.clientWidth, parts };
    else if (F.stays(linesAt, composer.clientWidth, parts)) got = { stage: 2, squeeze: [] };
    else linesAt = null;
    stageAt(got.stage, got.squeeze);
    if (got.stage === 2) {
      composer.dataset.fit = 'lines';
      set(F.lower(look));
    }
  }
  /* On a Codex page the box is out of the page, of no width, while an approval takes its place (codex-chrome.css). Its
     row is not fitted meanwhile: that would fit it to no room at all, and it would be drawn that way for a frame when
     the box returns. If the box comes back at the same width, the steps already taken are still right; a change it
     missed meanwhile (`missed`) is fitted on its return, before that frame is drawn. */
  const outOfPage = () => !!document.body && document.body.dataset.look === 'codex' && composer.getClientRects().length === 0;
  let missed = false;
  /* Whether the row waits for the next animation frame to be fitted to a width only the box took (the box's observer,
     below). A change to its parts or the page's looks meanwhile waits for that fitting rather than fitting the row at
     once: such a change is mostly made in the same round of the observers, as pick-room.js sets the mode picker's room
     in its own observer when the box squeezes the picker, and fitted there, the row would change the box's height after
     the bottom bar's and the log's observers were told of them for the frame. The fitting comes before the next frame
     is drawn, as the change's own would. */
  let boxWait = false;
  /* Fits the row starting with the pill off the model's line, then, on a Codex page in the narrow box, raises the pill
     where that line has room for it. */
  function fitRow() {
    boxWait = false;
    if (outOfPage()) { queued = false; missed = true; return; }
    missed = false;
    const box = !!map && narrow();
    if (map) mapUp(false);
    if (box) { mapOff(false); turnOff(false); }
    fit();
    if (box) raiseMap();
    menuAfterFit();
  }
  /* Each of the row's parts as it comes: a style can make one wider or narrower while the box keeps its width and the
     row's DOM stays as it was, as a theme or the editor's font does. Each is watched by its border box, its padding
     and border with it: a style that widens a part by its padding alone sends the pill after it to a line of its own,
     and nothing's own size changes then. A fitting starts with no steps taken and lands on the same steps for the same
     sizes, so the sizes it leaves behind do not start another fitting. */
  let sizes = null;
  const watched = new WeakSet();
  function watchParts() {
    if (!sizes) return;
    for (const e of tools.children) if (!watched.has(e)) { watched.add(e); sizes.observe(e, { box: 'border-box' }); }
  }
  /* F.fits counts the fittings, which the window tests read to tell a row at rest from one fitted over and over. */
  const later = () => {
    watchParts();
    if (queued) return;
    queued = true;
    F.fits = (F.fits || 0) + 1;
    (window.requestAnimationFrame || ((f) => setTimeout(f, 16)))(fitRow);
  };
  /* The row is fitted at once, in the microtask after its parts or the page's looks changed (the mutation observers'),
     so the first frame with the change already has the row fitted to it. A fitting put off to an animation frame comes
     a frame late when the change itself is made in an animation frame, as chat.js shows the sub-agent filter: for that
     frame the send button would be off its line or the row a line too many. While the row waits for a width only the
     box took (boxWait), the change is fitted with it on the next animation frame. */
  const now = () => {
    if (boxWait) { later(); return; }
    watchParts();
    F.fits = (F.fits || 0) + 1;
    fitRow();
  };
  /* For codex-chrome.js: the row fitted at once, as a change to its parts is, once a Codex page's IDE context has taken
     or given up its words in the narrow box (codex-chrome.js footerFits), which this hears of only by the part's size,
     a frame later. */
  F.fitNow = now;

  let width = -1;
  if (typeof ResizeObserver === 'function') {
    /* The box's observer hears of a new width once the frame has been laid out with it, before the frame is drawn. A
       page in a side bar that is dragged now and then gets a new width with no fitting on that frame, as when its
       resize event comes a frame late, and the frame would otherwise be drawn with the old width's steps. The browser
       tells a frame's observers in rounds: after a round it tells again only of sizes that changed deeper in the page
       than the shallowest element of that round, and leaves the others to the next frame, reporting "ResizeObserver
       loop completed with undelivered notifications". So the observer also watches the page's root, which is as wide
       as the page and never resized by the row. If the page itself took a width the row has not been fitted to yet
       (fittedAt), the root is among what the observer hears of in the frame's first round, and the row is fitted
       here, before that frame is drawn: the box's new height, and the bottom bar's and the log's under it (chat.js
       keeps the log at its end by them), lie deeper than the root and still reach their observers in this frame. If
       only the box took a new width, the row is fitted on the next animation frame: fitted here, it would resize the
       bottom bar and the log after their observers had been told of them for this frame, and a change made to its parts
       in this round waits for that fitting too (boxWait). A change the row missed while
       the box was out of the page is fitted here at once. */
    const root = document.documentElement;
    const widths = new ResizeObserver((seen) => {
      if (outOfPage() || (composer.clientWidth === width && !missed)) return;
      width = composer.clientWidth;
      if (missed) now();
      else if (width !== fittedAt) { if (seen.some((e) => e.target === root)) now(); else { boxWait = true; later(); } }
    });
    widths.observe(composer);
    widths.observe(root);
    /* A width the box took that differs from the one the row was fitted at by less than a pixel (fittedExact), which
       the observer above does not see in clientWidth, is fitted on the next animation frame, as a width only the box
       took is. */
    new ResizeObserver(() => {
      if (outOfPage() || missed || composer.clientWidth !== fittedAt || exactWidth() === fittedExact) return;
      boxWait = true;
      later();
    }).observe(composer);
    sizes = new ResizeObserver(later);
  }
  /* When the page is resized (its tab or the side bar changed width), the row is fitted to the new width in the same
     frame. The resize event comes before that frame's animation frame callbacks and its layout, as a rule; the fitting
     goes to the frame's animation frame callbacks rather than here, so that it reads the row as every listener of the
     resize left it, as codex-chrome.js lays out a Codex page's wider row. */
  if (typeof window.addEventListener === 'function') window.addEventListener('resize', () => { closeMenu(false); if (composer.clientWidth !== width) { width = composer.clientWidth; later(); } });
  /* Its parts shown or hidden, their words, the cache's state; not data-lowered, which this sets. */
  if (typeof MutationObserver === 'function') {
    new MutationObserver(now).observe(tools, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'data-cache-window', 'style'] });
    /* The theme's and the editor's font variables on the page's root, and the body's classes. */
    const looks = new MutationObserver(now);
    looks.observe(document.documentElement, { attributeFilter: ['style'] });
    if (document.body) looks.observe(document.body, { attributeFilter: ['class'] });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(later, () => {});
  /* A font that loads after the first ones did. */
  if (document.fonts && typeof document.fonts.addEventListener === 'function') document.fonts.addEventListener('loadingdone', later);
  later();
}());
