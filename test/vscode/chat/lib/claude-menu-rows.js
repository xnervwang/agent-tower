// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows a Claude Code page's command menu lists for words typed after the slash, Report a problem, and the Slash
 * commands dialog that /skills opens, as Claude Code's panel has them, for test/vscode/chat/run.js on the stand-in claude
 * program (helper/claude-stand-in.js) with the profile claude-menu-rows, in Dark Modern and Light Modern:
 *   words      /code-review's line has the program's words for the menu (menuDescription), not its long description
 *   /co        the Slash commands section first, /copy lit at its top, and Enter runs /copy (the page says there is no
 *              assistant message to copy), nothing sent to the program
 *   /mo        the program's /model lit at the top of Slash commands, Switch model under Model
 *   /re        Session first, Rewind, Resume session and Bookmarks in that order
 *   Support    with the slash alone the section's last row is Report a problem; clicked, the program having said it
 *              refuses reports, a notification says Feedback is turned off by your organization's policy…; typed after
 *              the slash the row is not listed
 *   /feedback  with the slash alone /feedback is under Slash commands and /bug is not; "/bu" lists /bug; "/feedback"
 *              and one Enter runs it at once, the box emptied, and /bug with words and Enter, each saying the same in a
 *              notification, nothing sent to the program
 *   Thinking   with the slash alone, a row of Model with its switch on, the program's model leaving supportsThinkingOff
 *              out of its row
 *   /pl        Slash commands (/plan, /plugin) before Customize (Plugins), as the panel finds Plugins by Manage plugins
 *   /sign      Account has Sign out, Switch account, /login and /logout, nothing beside them
 *   /btw       its line in the panel's words; Switch model has Default at its right, the model menu's name for it, and
 *              the model button says Default too, as the panel's button names a Default row whose model is of no known
 *              family (the stand-in's is not)
 *   refused    once a turn says the organization refuses feedback, Report a problem is not listed, /feedback and /bug
 *              are, and /feedback with Enter says feedback is turned off
 *   /skills    Enter opens the Slash commands dialog with a Filter commands… field that has the keyboard, then the
 *              skill /release-notes under a Skills heading with its plugin's name before its words, then the other
 *              commands under Other commands; each heading at the dialog's font size on lines 1.5 high, at weight 600,
 *              in the strong ink, 8px over and 6px under its words, the second 8px under the list before it
 * Each length within half a pixel, each colour compared with the theme's variable resolved in the page. The channel
 * setting, the theme and the tab are put back as they were.
 */
const path = require('path');
const { kit, readMenu, litRow, sentIn, STAND_IN, EDITOR } = require('./t1-menu');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 0.5;
const OFF = "Feedback is turned off by your organization's policy or this environment's settings.";

/* In the page: the menu's rows as readMenu() gives them, with each row's words beside its name. */
const titles = (m) => (m && m.sections ? m.sections.map((s) => s.title) : []);
const namesIn = (m, title) => ((m && m.sections.find((s) => s.title === title)) || { rows: [] }).rows.map((r) => r.name);

/* In the page: the Slash commands dialog as it is drawn, its headings measured against the theme's variables. */
function readDialog() {
  const box = document.querySelector('.cl-dialog-box.cl-slash-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const probe = document.createElement('span');
  probe.style.cssText = 'font-size: 1em; color: var(--at-ink-strong)';
  box.append(probe);
  const want = getComputedStyle(probe);
  const exp = { size: parseFloat(want.fontSize), color: want.color };
  probe.remove();
  const heads = [...box.querySelectorAll('.cl-slash-heading')].map((h) => {
    const c = getComputedStyle(h);
    const prev = h.previousElementSibling;
    return { text: text(h), size: parseFloat(c.fontSize), lineHeight: parseFloat(c.lineHeight), weight: c.fontWeight, color: c.color, padTop: parseFloat(c.paddingTop), padBottom: parseFloat(c.paddingBottom),
      gapAbove: prev ? h.getBoundingClientRect().top - prev.getBoundingClientRect().bottom : null };
  });
  const lists = [...box.querySelectorAll('.cl-skill-list')].map((l) => ({ label: l.getAttribute('aria-label') || '',
    rows: [...l.querySelectorAll('.cl-skill')].map((r) => ({ name: text(r.querySelector('.cl-skill-name')), words: text(r.querySelector('.cl-skill-desc')) })) }));
  const filter = box.querySelector('.cl-search');
  return { open: true, title: text(box.querySelector('.cl-dialog-title')), placeholder: filter ? filter.placeholder : '', focused: !!filter && document.activeElement === filter,
    heads, lists, exp };
}

/* In the workbench: the notifications on screen, by their words. */
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-menu-rows.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in menu rows', 'claude-menu-rows', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page', c.id)) return;
    await theme(THEMES[0][1]);
    await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), THEMES[0][2])) || null, 15000, 200);

    /* The program's words for a command's line. */
    const review = await k.menuFor(f, '/code-r', (x) => x.open && namesIn(x, 'Slash commands').includes('/code-review'), 30000);
    if (!check(!!review, '"/code-r" lists the program\'s /code-review once the program has started', review || await f.evaluate(readMenu))) return;
    const line = ((review.sections.find((s) => s.title === 'Slash commands') || { rows: [] }).rows.find((r) => r.name === '/code-review') || {}).note;
    check(line === 'Review the current diff or a PR for bugs', "/code-review's line has the program's words for the menu, not its long description", line);

    /* /co, /mo and /re, as the panel lists them. */
    const co = await k.menuFor(f, '/co', (x) => x.open && !!litRow(x), 10000) || await f.evaluate(readMenu);
    check(titles(co)[0] === 'Slash commands' && (litRow(co) || {}).name === '/copy' && namesIn(co, 'Slash commands')[0] === '/copy',
      '"/co": the Slash commands section first, /copy lit at its top', { sections: titles(co), lit: litRow(co) });
    check(titles(co).indexOf('Session') > 0, '"/co": Session after the slash commands', titles(co));
    await shot('claude-menu-rows-01-co-dark', { features: ['claude-menu-rows'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern with "/co" in the box and the command menu open over it: the "Slash commands" heading at the top with "/copy" lit as its first row, other slash commands under it; a "Session" heading further down. No Session section above Slash commands. No red error card.' });
    const sent = sentIn(log).length;
    await f.press('#input', 'Enter');
    const said = await until(async () => { const x = await f.evaluate(readMenu); return !x.open && /No assistant message to copy/.test(x.note + x.log) ? x : null; }, 10000, 200);
    check(!!said && sentIn(log).length === sent, '"/co" and Enter runs /copy: the page says there is no assistant message to copy, and nothing goes to the program',
      { said: !!said, sent: sentIn(log).slice(sent), now: await f.evaluate(readMenu) });
    const mo = await k.menuFor(f, '/mo', (x) => x.open && !!litRow(x), 10000) || await f.evaluate(readMenu);
    check(titles(mo)[0] === 'Slash commands' && (litRow(mo) || {}).name === '/model' && namesIn(mo, 'Model').includes('Switch model'),
      "\"/mo\": the program's /model lit at the top of Slash commands, Switch model under Model", { sections: titles(mo), lit: litRow(mo), model: namesIn(mo, 'Model') });
    const re = await k.menuFor(f, '/re', (x) => x.open && x.sections.length > 0, 10000) || await f.evaluate(readMenu);
    check(titles(re)[0] === 'Session' && JSON.stringify(namesIn(re, 'Session').slice(0, 3)) === JSON.stringify(['Rewind', 'Resume session', 'Bookmarks']),
      '"/re": Session first, Rewind, Resume session and Bookmarks in that order', { sections: titles(re), session: namesIn(re, 'Session') });

    /* Report a problem. */
    const all = await k.menuFor(f, '/', (x) => x.open && namesIn(x, 'Support').length > 0, 10000) || await f.evaluate(readMenu);
    const support = namesIn(all, 'Support');
    check(support[support.length - 1] === 'Report a problem', 'with the slash alone, Support ends with Report a problem', support);
    await f.evaluate(() => { const list = document.getElementById('menu'); if (list) list.scrollTop = list.scrollHeight; });
    await shot('claude-menu-rows-02-support-dark', { features: ['claude-menu-rows'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern with "/" in the box and the command menu scrolled to its end: the "Support" section with Status, View help docs and Report a problem as its last row, the program\'s version under it. No red error card.' });
    await f.locator('#menu .menu-item', { hasText: 'Report a problem' }).first().click({ timeout: 5000 });
    const told = await until(async () => ((await notices(page)).some((n) => n.includes(OFF)) ? true : null), 10000, 200);
    check(!!told, 'Report a problem clicked, with the program refusing reports, says so in a notification in the panel\'s words', await notices(page));
    const typed = await k.menuFor(f, '/rep', (x) => x.open || !!x.empty, 10000) || await f.evaluate(readMenu);
    check(!namesIn(typed, 'Support').includes('Report a problem'), 'typed after the slash, Report a problem is not listed, as on the panel', titles(typed));

    /* /feedback and /bug, and Thinking. */
    const slashRows = namesIn(all, 'Slash commands');
    check(slashRows.includes('/feedback') && !slashRows.includes('/bug'), 'with the slash alone, /feedback is under Slash commands and /bug is not listed, as on the panel', slashRows);
    const shown = await k.menuFor(f, '/', (x) => x.open && namesIn(x, 'Model').includes('Thinking'), 10000) || await f.evaluate(readMenu);
    const thinkingOn = await f.evaluate(() => { const r = [...document.querySelectorAll('#menu .menu-item.menu-switch')].find((e) => /^Thinking/.test(e.textContent.trim())); return r ? r.getAttribute('aria-checked') : null; });
    check(namesIn(shown, 'Model').includes('Thinking') && thinkingOn === 'true',
      "Model lists Thinking with its switch on, the program's model leaving supportsThinkingOff out of its row, as on the panel", { model: namesIn(shown, 'Model'), thinkingOn });
    const bu = await k.menuFor(f, '/bu', (x) => x.open && namesIn(x, 'Slash commands').includes('/bug'), 10000) || await f.evaluate(readMenu);
    check(namesIn(bu, 'Slash commands').includes('/bug'), '"/bu" lists /bug under Slash commands', namesIn(bu, 'Slash commands'));
    const clearNotices = async () => {
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      await until(async () => (!(await notices(page)).some((n) => n.includes(OFF)) ? true : null), 5000, 200);
    };
    await clearNotices();
    const sentFb = sentIn(log).length;
    const fb = await k.menuFor(f, '/feedback', (x) => x.open && (litRow(x) || {}).name === '/feedback', 10000);
    check(!!fb, '"/feedback" lights /feedback under Slash commands', fb || await f.evaluate(readMenu));
    await f.press('#input', 'Enter');
    const fbTold = await until(async () => ((await notices(page)).some((n) => n.includes(OFF)) ? true : null), 10000, 200);
    const fbBox = await f.evaluate(() => document.getElementById('input').value);
    check(!!fbTold && fbBox === '' && sentIn(log).length === sentFb, '"/feedback" and one Enter runs it at once, as the panel does: the notification, the box emptied, nothing sent to the program',
      { notices: await notices(page), box: fbBox, sent: sentIn(log).slice(sentFb) });
    await clearNotices();
    const sentBug = sentIn(log).length;
    await f.fill('#input', '/bug the diff is empty');
    await f.press('#input', 'Enter');
    const bugTold = await until(async () => ((await notices(page)).some((n) => n.includes(OFF)) ? true : null), 10000, 200);
    check(!!bugTold && sentIn(log).length === sentBug, '/bug with words and Enter opens the same Report a problem as /feedback: with the program refusing reports, the same notification, nothing sent to the program',
      { notices: await notices(page), sent: sentIn(log).slice(sentBug) });
    await f.fill('#input', '');

    /* /pl, /sign and /btw, and Switch model's name, as the panel lists them. */
    const pl = await k.menuFor(f, '/pl', (x) => x.open && namesIn(x, 'Slash commands').includes('/plugin'), 10000) || await f.evaluate(readMenu);
    const at = (title) => titles(pl).indexOf(title);
    check(at('Slash commands') >= 0 && at('Slash commands') < at('Customize') && JSON.stringify(namesIn(pl, 'Slash commands').slice(0, 2)) === JSON.stringify(['/plan', '/plugin'])
      && namesIn(pl, 'Customize').includes('Plugins'),
    '"/pl": Slash commands with /plan and /plugin before Customize with Plugins, which the panel finds by its other name, Manage plugins', { sections: titles(pl), slash: namesIn(pl, 'Slash commands') });
    const sign = await k.menuFor(f, '/sign', (x) => x.open && namesIn(x, 'Account').length > 0, 10000) || await f.evaluate(readMenu);
    const signRows = ((sign.sections || []).find((x) => x.title === 'Account') || { rows: [] }).rows;
    check(JSON.stringify(signRows.map((r) => r.name)) === JSON.stringify(['Sign out', 'Switch account', '/login', '/logout']) && signRows.every((r) => !r.note),
      '"/sign": Account has Sign out, Switch account, /login and /logout, nothing beside them, as the panel lists them once words are typed', signRows);
    await shot('claude-menu-rows-05-sign-dark', { features: ['claude-menu-rows'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern with "/sign" in the box and the command menu open over it: the "Account" heading over four rows, "Sign out", "Switch account", "/login" and "/logout", with no grey words beside any of them. No red error card.' });
    const btw = await k.menuFor(f, '/btw', (x) => x.open && namesIn(x, 'Slash commands').includes('/btw'), 10000) || await f.evaluate(readMenu);
    const btwRow = ((btw.sections || []).find((x) => x.title === 'Slash commands') || { rows: [] }).rows.find((r) => r.name === '/btw');
    check(!!btwRow && btwRow.note === 'Ask a quick side question without interrupting Claude', "/btw's line is the panel's words", btwRow);
    const modelRow = ((all.sections || []).find((x) => x.title === 'Model') || { rows: [] }).rows.find((r) => r.name === 'Switch model');
    check(!!modelRow && modelRow.trail === 'Default' && all.pill.name === 'Default',
      "Switch model has the model menu's name for the model at its right, Default, as the panel's menu has it, and the model button says Default too, as the panel's does for a Default row whose model is of no known family", { row: modelRow, pill: all.pill });
    await f.fill('#input', '');

    /* Once a turn says the organization refuses feedback: /feedback and /bug stay, Report a problem goes. */
    const sentTurn = sentIn(log).length;
    await f.fill('#input', 'Reply with the single word Done.');
    await f.press('#input', 'Enter');
    const replied = await until(async () => { const x = await f.evaluate(readMenu); return sentIn(log).length > sentTurn && x.status === 'idle' && /\bDone\b/.test(x.log) ? x : null; }, 60000, 300);
    check(!!replied, 'a message goes to the program and its turn ends', replied || await f.evaluate(readMenu));
    const refused = await k.menuFor(f, '/', (x) => x.open && namesIn(x, 'Support').length > 0 && !namesIn(x, 'Support').includes('Report a problem'), 15000) || await f.evaluate(readMenu);
    check(!namesIn(refused, 'Support').includes('Report a problem') && namesIn(refused, 'Slash commands').includes('/feedback'),
      'once a turn said the organization refuses feedback, Report a problem leaves the menu and /feedback stays under Slash commands, as on the panel',
      { support: namesIn(refused, 'Support'), slash: namesIn(refused, 'Slash commands') });
    const buOff = await k.menuFor(f, '/bu', (x) => x.open && namesIn(x, 'Slash commands').includes('/bug'), 10000) || await f.evaluate(readMenu);
    check(namesIn(buOff, 'Slash commands').includes('/bug'), '"/bu" still lists /bug then', namesIn(buOff, 'Slash commands'));
    await clearNotices();
    const sentOff = sentIn(log).length;
    const fbOff = await k.menuFor(f, '/feedback', (x) => x.open && (litRow(x) || {}).name === '/feedback', 10000);
    check(!!fbOff, '"/feedback" lights /feedback then too', fbOff || await f.evaluate(readMenu));
    await f.press('#input', 'Enter');
    const offTold = await until(async () => ((await notices(page)).some((n) => n.includes(OFF)) ? true : null), 10000, 200);
    check(!!offTold && sentIn(log).length === sentOff, '"/feedback" and Enter then says feedback is turned off, nothing sent to the program', { notices: await notices(page), sent: sentIn(log).slice(sentOff) });
    await clearNotices();
    await f.fill('#input', '');

    /* /skills. */
    const sk = await k.menuFor(f, '/skills', (x) => x.open && (litRow(x) || {}).name === '/skills', 10000);
    if (!check(!!sk, '"/skills" lights /skills', sk || await f.evaluate(readMenu))) return;
    await f.press('#input', 'Enter');
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const d = await until(async () => { const x = await f.evaluate(readDialog); return x.open && x.heads.length === 2 && x.lists.length === 2 ? x : null; }, 15000, 200) || await f.evaluate(readDialog);
      if (!check(d.open && d.title === 'Slash commands' && d.placeholder === 'Filter commands…', `/skills opens the Slash commands dialog with its filter (${name})`, d)) return;
      if (name === 'dark') check(d.focused, 'its filter has the keyboard', d.focused);
      check(JSON.stringify(d.heads.map((h) => h.text)) === JSON.stringify(['Skills', 'Other commands']), `two parts, Skills then Other commands (${name})`, d.heads);
      const skills = (d.lists[0] || { rows: [] }).rows;
      check(skills.length === 1 && skills[0].name === '/release-notes' && skills[0].words.startsWith('(demo-plugin) '),
        `the skill under Skills, its plugin's name before its words (${name})`, skills);
      const others = (d.lists[1] || { rows: [] }).rows.map((r) => r.name);
      check(others.includes('/compact') && !others.includes('/release-notes'), `the other commands under Other commands (${name})`, others);
      for (const [i, h] of d.heads.entries()) {
        check(near(h.size, d.exp.size) && near(h.lineHeight, d.exp.size * 1.5) && h.weight === '600' && h.color === d.exp.color && near(h.padTop, 8) && near(h.padBottom, 6),
          `the heading "${h.text}" at the dialog's font size (${d.exp.size}px) on lines 1.5 high, at 600, in the strong ink, 8px over and 6px under its words (${name})`, { h, exp: d.exp });
        if (i === 1) check(near(h.gapAbove, 8), `the second heading 8px under the list before it (${name})`, h.gapAbove);
      }
      const look = { features: ['claude-menu-rows'], part: EDITOR,
        expect: `A Claude Code chat tab in ${name === 'dark' ? 'Dark Modern' : 'Light Modern'} with the "Slash commands" dialog over it: a "Filter commands…" field, a "Skills" heading with the row /release-notes whose words begin "(demo-plugin)", then an "Other commands" heading over /compact and the other commands. The headings are bold, the size of the rows' names and a little brighter than them. Not a dialog titled "Skills" with no field. No red error card.` };
      if (name === 'dark') await shot('claude-menu-rows-03-skills-dark', look);
      else await shot('claude-menu-rows-04-skills-light', look);
    }
    await f.press('.cl-slash-box .cl-search', 'Escape').catch(() => {});
  } finally {
    if (id) await k.close(id);
    await k.putBack(was);
    await theme(themeWas);
  }
}

module.exports = { run, readDialog };
