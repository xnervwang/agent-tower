// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Agent map of a Claude Code conversation as the Claude Code panel's new look lays it out, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js) with nothing in the background:
 * /tasks opens the map, which stands 43px under the top of the page in a view at least 600px high (8px in a lower one),
 * in the middle across it, 520px wide (528px in a high contrast theme, where the rows stay in line with the words);
 * its title is 2px over the chat's size; under it "Agents and tasks show here while they run." in the dialog's quiet
 * ink at 12/13 of the chat's size; no section heading; this conversation's row, "This session" in a semibold weight
 * with a grey dot and a chevron 7px from its right edge, 8px out to the left of the words but in a high contrast
 * theme, its second line "Main agent", the model and "0 tokens in context" in that same quiet ink and size. Read in a
 * dark, a light and a high contrast theme. A click on the row shows its details: Idle, the model and the context in
 * use, under a back button and its title; the back button goes back to the list. The theme and the tab are put back.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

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
    heads: dlg ? [...dlg.querySelectorAll('.map-head')].map(text) : [],
    intro: text(intro), introBox: box(intro), introSize: parseFloat(cs(intro).fontSize), introInk: cs(intro).color,
    name: text(name), weight: cs(name).fontWeight, dot: dot ? { width: box(dot).width, fill: cs(dot).backgroundColor } : null,
    card: box(card), go: box(card ? card.querySelector(':scope > .map-go') : null),
    parts: meta ? [...meta.querySelectorAll(':scope > .map-part')].map(partText) : [], metaSize: parseFloat(cs(meta).fontSize), metaInk: cs(meta).color,
    back: !!q('.map-top > .map-back'), facts: facts ? [...facts.querySelectorAll(':scope > .map-part')].map(partText) : [],
    state: cs(q('.map-me-detail .map-state')).fontWeight || '',
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'map-layout');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readLayout);
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const near = (a, b, by = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= by;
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
      const width = Math.min(hc ? 528 : 520, s.vw - 32);
      check(near(s.dialog.top, s.vh >= 600 ? 43 : 8) && near(s.dialog.width, width) && near(s.dialog.left, (s.vw - s.dialog.width) / 2, 1),
        `${tag}: the dialog stands ${s.vh >= 600 ? 43 : 8}px under the top of the page, ${width}px wide, in the middle across it, as the Claude Code panel's new look has it`,
        { dialog: s.dialog, vw: s.vw, vh: s.vh });
      check(near(s.titleSize, s.chat + 2), `${tag}: its title is 2px over the chat's size`, { title: s.titleSize, chat: s.chat });
      check(s.intro === EMPTY && near(s.introSize, (s.chat * 12) / 13, 0.05) && s.introInk === s.quiet && !s.heads.length,
        `${tag}: under the title "${EMPTY}" in the dialog's quiet ink at 12/13 of the chat's size, and no section heading`,
        { intro: s.intro, size: s.introSize, ink: s.introInk, quiet: s.quiet, heads: s.heads });
      check(s.name === 'This session' && s.weight === '600' && !!s.dot && near(s.dot.width, 7) && !/^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(s.dot.fill)
        && !!s.go && near(s.go.right, s.card.right - 8, 0.5),
      `${tag}: this conversation's row reads "This session" in a semibold weight, after a dot drawn 7px wide, with a chevron 7px from its edge`,
      { name: s.name, weight: s.weight, dot: s.dot, card: s.card, go: s.go });
      check(!!s.introBox && near(s.card.left, s.introBox.left - (hc ? 0 : 8)) && near(s.card.width, s.introBox.width + (hc ? 0 : 8)),
        hc ? `${tag}: the row is in line with the words and as wide as them` : `${tag}: the row reaches 8px out to the left of the words, and to their right edge`,
        { card: s.card, intro: s.introBox });
      check(s.parts[0] === 'Main agent' && !!s.parts[1] && s.parts[2] === '0 tokens in context' && near(s.metaSize, (s.chat * 12) / 13, 0.05) && s.metaInk === s.quiet,
        `${tag}: its second line reads "Main agent", the model and "0 tokens in context" before the first reply, in that quiet ink and size`,
        { parts: s.parts, size: s.metaSize, ink: s.metaInk, quiet: s.quiet });
      inks[tag] = s.quiet;
      const expect = `A Claude Code chat tab in a ${tag} theme, dimmed, with the Agent map near the top of the page, in the middle across it: the title "Agent map" and a close cross; under it a quiet line "${EMPTY}"; then, with no section heading, one unframed row${hc ? ' framed by the theme\'s contrast border' : ''}: a grey dot, "This session" in bold, a chevron at the row's right, and under the title the quieter, smaller line "Main agent · ${s.parts[1]} · 0 tokens in context".`;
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
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readLayout };
