// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of a Claude Code page's row that ended well, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-done-dot.js; chat/media/chat.css), as the Claude Code panel's
 * new look draws it, in Dark 2026, Light 2026 and the two high contrast themes:
 *   a command that ran without asking, one allowed from its card, the answered question, and in Focus view the lines
 *   the turn's calls fold into
 *                        Claude's green (--cc-success-mark): rgb(95, 185, 131) in Dark 2026 and Default High Contrast,
 *                        rgb(43, 148, 89) in Light 2026 and rgb(31, 122, 71) in Default High Contrast Light, as the
 *                        panel's window draws its dot; a filled 7px circle with no ring, drawn with nothing over it
 * Each colour is compared with what the page's variable gives on the page and with the panel's; lengths are allowed half
 * a pixel. The theme and Focus view are put back as they were.
 */
const common = require('./t3-replies-common');
const { DONE } = require('../helper/stand-in-turns/claude-done-dot');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* The dot of a row that ended well as the Claude Code panel's window draws it in each theme. */
const PANEL = { dark: 'rgb(95, 185, 131)', light: 'rgb(43, 148, 89)', 'high-contrast': 'rgb(95, 185, 131)', 'high-contrast-light': 'rgb(31, 122, 71)' };
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The page's theme, whether Focus view is on, Claude's green as the page's variable gives it, whether a card waits,
   and for each row of the log shown with a dot its classes, its words and how its dot is drawn. */
function readDone() {
  const probe = (css) => { const p = document.createElement('span'); p.style.cssText = css; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; };
  const rows = [...document.querySelectorAll('#log .tl')].filter((row) => !row.hidden && row.getClientRects().length && !row.classList.contains('msg')).map((row) => {
    const d = getComputedStyle(row, '::before');
    const box = row.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + parseFloat(d.left) + parseFloat(d.width) / 2, box.top + parseFloat(d.top) + parseFloat(d.height) / 2);
    return { tool: row.dataset.tool || '', classes: [...row.classList], words: row.textContent.replace(/\s+/g, ' ').trim().slice(0, 160),
      dot: { width: parseFloat(d.width), height: parseFloat(d.height), radius: d.borderRadius, bg: d.backgroundColor, shadow: d.boxShadow,
        border: parseFloat(d.borderTopWidth) || 0, shown: !!hit && hit.closest('.tl') === row } };
  });
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    focus: cls.contains('focus-view'), mark: probe('background: var(--cc-success-mark)'), rows,
    permission: !!document.querySelector('#log .permission:not(.settled) button[data-decision="allowOnce"]'),
    question: !!document.querySelector('.question.cc-ask:not(.settled) label.q-option') };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value === null ? undefined : arg.value, vscode.ConfigurationTarget.Global); return true;',
    { key, value: value === undefined ? null : value });
  const c = await common.open(t, 'done-dot');
  if (!c) return;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
  /* The page in theme `tag`, its log at its top, once `ready` holds for what it reads. */
  const inTheme = async (name, tag, ready) => {
    await setting('workbench.colorTheme', name);
    await c.again();
    await c.f.evaluate(() => { document.getElementById('log').scrollTop = 0; });
    await until(() => c.f.evaluate(() => document.getElementById('log').scrollTop === 0 && (document.getElementById('pinned') || {}).hidden !== false), 5000, 100);
    return await until(async () => { const v = await c.f.evaluate(readDone); return v.theme === tag && ready(v) ? v : null; }, 20000, 300) || await c.f.evaluate(readDone);
  };
  /* The checks of a row's dot in one theme: `r` the row, `got` what readDone read. */
  const greenDot = (name, tag, got, r, what) => {
    const d = r && r.dot;
    check(!!d && d.bg === got.mark && d.bg === PANEL[tag], `${name}: ${what}'s dot is Claude's green, ${PANEL[tag]} as the panel draws it`,
      d ? { bg: d.bg, mark: got.mark, panel: PANEL[tag], classes: r.classes } : { rows: got.rows.map((x) => [x.classes.join(' '), x.words.slice(0, 60)]) });
    check(!!d && near(d.width, 7) && near(d.height, 7) && d.radius === '50%' && d.border === 0 && d.shadow === 'none',
      `${name}: ${what}'s dot is a filled 7px circle with no ring`, d);
    check(!!d && d.shown, `${name}: ${what}'s dot is drawn with nothing over it`, d);
  };
  try {
    await setting('agentTower.chat.focusView', false);
    await c.send('[turn:claude-done-dot] Run them, then ask.');

    // DD1. The turn: the first command runs, the second is allowed from its card, the question is answered.
    const card = await until(async () => { const v = await c.f.evaluate(readDone); return v.permission ? v : null; }, 30000, 300);
    check(!!card, `the card asking to run "${DONE.asked.command}" opens`, card || await c.state().catch(() => null));
    await c.f.click('#log .permission:not(.settled) button[data-decision="allowOnce"]', { timeout: 10000 }).catch(() => {});
    const asked = await until(async () => { const v = await c.f.evaluate(readDone); return v.question ? v : null; }, 30000, 300);
    check(!!asked, `the question "${DONE.question.question}" waits for its answer`, asked || await c.state().catch(() => null));
    await c.f.locator('.question.cc-ask:not(.settled) label.q-option', { hasText: DONE.question.options[0].label }).first().click({ timeout: 10000 }).catch(() => {});
    const submit = c.f.locator('.question.cc-ask:not(.settled) button.q-submit').first();
    if (await submit.count().catch(() => 0)) await submit.click({ timeout: 5000 }).catch(() => {});
    const ended = await c.ended(DONE.done);
    check(!!ended, `the turn ends with "${DONE.done}" once both are answered`, ended || await c.state().catch(() => null));
    common.drewCleanly(check, ended, 'the rows that ended well and their dots');

    // DD2. In each theme the three rows' dots are Claude's green.
    for (const [name, tag] of THEMES) {
      const got = await inTheme(name, tag, (v) => v.rows.filter((r) => r.classes.includes('state-done') || r.classes.includes('decision-answered')).length >= 3);
      check(got.theme === tag, `${name}: the page is in the theme`, got.theme);
      const bash = (words) => got.rows.find((r) => r.tool === 'Bash' && r.classes.includes('state-done') && r.words.includes(words)) || null;
      const question = got.rows.find((r) => r.classes.includes('question') && r.classes.includes('decision-answered'))
        || got.rows.find((r) => r.tool === 'AskUserQuestion' && r.classes.includes('state-done')) || null;
      greenDot(name, tag, got, bash(DONE.plain.description), 'the command that ran without asking');
      greenDot(name, tag, got, bash(DONE.asked.description), 'the command allowed from its card');
      greenDot(name, tag, got, question, 'the answered question');
      const opts = { features: ['claude-done-dot'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. In the log, each with a small filled dot at its left on the line down the rows: the row "Bash ${DONE.plain.description}", the row "Bash ${DONE.asked.description}", then the answered question "${DONE.question.question}" with its answer ${DONE.question.options[0].label}; the three dots the same ${tag.endsWith('light') ? (tag === 'light' ? 'mid green' : 'deep green') : 'soft light green'}; then the reply "${DONE.done}". Not: a dot with a ring, a hollow, grey, blue or red dot on those rows, nor a request card still open.` };
      if (tag === 'dark') await shot('claude-done-dot-01-dark', opts);
      else if (tag === 'light') await shot('claude-done-dot-02-light', opts);
      else if (tag === 'high-contrast') await shot('claude-done-dot-03-high-contrast', opts);
      else await shot('claude-done-dot-04-high-contrast-light', opts);
    }

    // DD3. Focus view: the lines the turn's calls fold into have the same green dot.
    await setting('agentTower.chat.focusView', true);
    for (const [name, tag] of THEMES) {
      const got = await inTheme(name, tag, (v) => v.focus && v.rows.some((r) => r.classes.includes('focus-line') && r.classes.includes('state-done')));
      check(got.focus, `${name}: Focus view is on`, got.focus);
      const lines = got.rows.filter((r) => r.classes.includes('focus-line'));
      check(lines.length >= 1 && lines.every((r) => r.classes.includes('state-done')), `${name}: Focus view folds the turn's calls into lines that ended well`,
        lines.map((r) => [r.classes.join(' '), r.words.slice(0, 60)]));
      for (const [i, r] of lines.entries()) greenDot(name, tag, got, r, `Focus view's line ${i + 1} ("${r.words.slice(0, 40)}")`);
      if (tag === 'dark') {
        await shot('claude-done-dot-05-focus-dark', { features: ['claude-done-dot'], part: common.EDITOR,
          expect: `A Claude Code conversation in ${name} in Focus view: under the message, the lines the turn's calls fold into (one saying it ran commands, one that it asked a question), each with a small filled soft light green dot at its left; then the reply "${DONE.done}". Not: the rows of the calls themselves, a ringed, hollow, grey or blue dot on those lines.` });
      }
    }
  } finally {
    await setting('agentTower.chat.focusView', focusWas).catch(() => {});
    await setting('workbench.colorTheme', themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readDone, PANEL };
