// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long shell command of one line folded in its box, and a subagent's report in its details, on a Claude Code page,
 * as the Claude Code panel's new look draws them (chat/media/claude-command-fold.js, claude-report-view.js), for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-command-fold.js, on the
 * background profile of lib/t7-bg-kit.js). In Dark Modern, Light Modern and Default High Contrast, the command that ran
 * and the same command declined each show its first four rows and no scroll bar, the box as tall as four of its lines;
 * 3px under them a row of the chat's font at .85 of its size with Show more where the
 * command's words start and Open in editor underlined at the box's right, in the quiet ink, Open in editor in a high
 * contrast theme in the text's colour. In Dark Modern: Show more on
 * the declined one shows the whole command under Show less, which keeps the focus, and Show less folds it again; Open in
 * editor opens the command alone in an editor tab labelled Command; the subagent's details in the Agent map show its
 * report formatted (bold words, a list) under Show as written in a dialog's quiet ink, underlined, which shows the report as
 * written and says Show formatted. The theme is put back.
 */
const MAP_DIALOG = require('./map-dialog');
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { FOLD } = require('../helper/stand-in-turns/claude-command-fold');

const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']]);
/* How far a measured size may be from the expected one. */
const SLACK = 0.5;
const near = (a, b, d = SLACK) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* In the page: each shell call's box whose command is `command`, by the words of its row, what it shows and the row
   under it; the subagent's details when they are open; the theme and the inks resolved. */
function read(command) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { const b = e.getBoundingClientRect(); return { top: r2(b.top), bottom: r2(b.bottom), left: r2(b.left), right: r2(b.right), h: r2(b.height) }; };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const ink = (v, prop = 'color') => {
    const p = document.createElement('span');
    p.style[prop] = v;
    document.body.append(p);
    const got = getComputedStyle(p)[prop];
    p.remove();
    return got;
  };
  const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const rows = {};
  for (const t of document.querySelectorAll('#log .tool.cc-shell')) {
    const pre = t.querySelector('.tool-in pre');
    if (!pre || pre.textContent.replace(/^\$ /, '') !== command) continue;
    const words = ((t.querySelector('.tool-summary') || {}).textContent || '').trim();
    const c = getComputedStyle(pre);
    const line = parseFloat(c.lineHeight);
    const pad = [parseFloat(c.paddingTop), parseFloat(c.paddingBottom), parseFloat(c.paddingLeft)];
    const foot = t.querySelector('.tool-in > .cmd-foot');
    const btn = (sel) => { const b = foot && foot.querySelector(sel); return shown(b) ? { ...box(b), color: getComputedStyle(b).color, size: parseFloat(getComputedStyle(b).fontSize),
      deco: getComputedStyle(b).textDecorationLine, decoColor: getComputedStyle(b).textDecorationColor, focused: document.activeElement === b } : null; };
    rows[words] = {
      state: (t.querySelector('.tool-state') || {}).textContent || '',
      pre: { ...box(pre), line, pad, clamp: c.webkitLineClamp, overflowY: c.overflowY, scrolls: pre.scrollHeight - pre.clientHeight > 1 && c.overflowY !== 'hidden',
        rows: Math.round((pre.scrollHeight - pad[0] - pad[1]) / line), client: pre.clientHeight },
      foot: shown(foot) ? { ...box(foot), padLeft: parseFloat(getComputedStyle(foot).paddingLeft), padRight: parseFloat(getComputedStyle(foot).paddingRight),
        words: [...foot.children].filter(shown).map((b) => b.textContent), color: getComputedStyle(foot).color } : null,
      more: btn('.cmd-more:not(.cmd-less)'), less: btn('.cmd-less'), open: btn('.cmd-open'),
    };
  }
  const report = document.querySelector('#background .map-sub .map-report');
  const view = report && report.querySelector('.map-report-view > button');
  const body = report && report.querySelector('.map-report-body');
  const t = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return {
    theme: t === 'high-contrast' ? 'hc' : t, chat, rows,
    quiet: ink('var(--cc-quiet)'), primary: ink('var(--cc-primary)'), dialogQuiet: ink('var(--cc-dialog-quiet)'), read: ink('var(--cc-ink-read)'), underline: (() => {
      const p = document.createElement('span');
      p.style.cssText = 'color:var(--cc-quiet);text-decoration-color:color-mix(in srgb, currentColor 75%, transparent)';
      document.body.append(p);
      const got = getComputedStyle(p).textDecorationColor;
      p.remove();
      return got;
    })(),
    report: report && shown(report) ? {
      button: view ? { text: view.textContent, color: getComputedStyle(view).color, size: parseFloat(getComputedStyle(view).fontSize), deco: getComputedStyle(view).textDecorationLine } : null,
      text: body ? body.textContent : '', whiteSpace: body ? getComputedStyle(body).whiteSpace : '', color: body ? getComputedStyle(body).color : '',
      strong: body ? body.querySelectorAll('strong').length : 0, items: body ? body.querySelectorAll('li').length : 0,
    } : null,
    map: (() => { const bg = document.getElementById('background'); return { shown: !!bg && !bg.hidden, open: !!bg && !bg.hidden && bg.open,
      cards: bg ? [...bg.querySelectorAll('.map-card .map-name')].map((n) => n.textContent.trim()) : [] }; })(),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const c = await kit.conversation(t, 'command-fold');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(read, FOLD.command);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 100);
  const both = (r) => !!r.rows[FOLD.ran] && !!r.rows[FOLD.declined];
  const press = (words, sel) => c.f.evaluate(({ words: w, sel: s }) => {
    const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => ((x.querySelector('.tool-summary') || {}).textContent || '').trim() === w);
    const b = row && row.querySelector(`.tool-in > .cmd-foot ${s}`);
    if (!b) return false;
    b.scrollIntoView({ block: 'center' });
    b.click();
    return true;
  }, { words, sel });
  try {
    check(await c.send('[turn:claude-command-fold] Print the twenty lines.'), 'the message goes to the stand-in program', await c.state());
    const ended = await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && s.log.includes(FOLD.done) ? s : null; }, 60000, 300);
    check(!!ended, 'the turn of the two commands and the subagent ends', ended || await c.state());
    check(!!ended && !ended.broken.length && !ended.errors.length, 'the page drew it all and logged no error', ended && { broken: ended.broken, errors: ended.errors });

    for (const [tag, name] of THEMES) {
      await theme(name);
      await pointerAway(page, c.f, until);
      const v = await when((r) => r.theme === tag && both(r) && Object.values(r.rows).every((x) => !!x.foot), 30000) || await now();
      if (!check(v.theme === tag && both(v), `${tag}: the page is drawn in the theme with both commands' boxes`, { theme: v.theme, rows: Object.keys(v.rows) })) continue;
      for (const words of [FOLD.ran, FOLD.declined]) {
        const x = v.rows[words];
        const what = `${tag}: the command ${words === FOLD.declined ? 'declined' : 'that ran'}`;
        if (words === FOLD.declined) check(/^Declined\b/.test(x.state.trim()), `${what} says Declined on its row`, x.state);
        if (!check(x.pre.rows > 5, `${what} takes more than five rows of its box, so that it folds with a row under it`, x.pre)) continue;
        check(x.pre.clamp === '4' && x.pre.overflowY === 'hidden' && !x.pre.scrolls, `${what} shows its first four rows, with no scroll bar of its own`, x.pre);
        check(near(x.pre.h, 4 * x.pre.line + x.pre.pad[0] + x.pre.pad[1]), `${what}: its box is four of its lines tall`, x.pre);
        if (!check(!!x.foot && x.foot.words.join('|') === 'Show more|Open in editor', `${what}: under it Show more and Open in editor`, x.foot)) continue;
        check(near(x.foot.top, x.pre.bottom - x.pre.pad[1] + 3), `${what}: the row starts 3px under the command's last line`, { foot: x.foot.top, pre: x.pre.bottom, pad: x.pre.pad });
        check(!!x.more && near(x.more.left + 8, x.foot.left + x.foot.padLeft) && near(x.foot.padLeft, x.pre.pad[2]),
          `${what}: Show more where the command's words start, past "$ "`, { more: x.more, foot: x.foot, pre: x.pre.pad });
        check(!!x.open && near(x.open.right, x.foot.right - x.foot.padRight), `${what}: Open in editor at the box's right`, { open: x.open, foot: x.foot });
        check(near(x.more.size, 0.85 * v.chat) && near(x.open.size, 0.85 * v.chat), `${what}: both in the chat's text at .85 of its size`, { more: x.more.size, open: x.open.size, chat: v.chat });
        check(x.more.color === v.quiet && x.open.color === (tag === 'hc' ? v.primary : v.quiet), `${what}: in the quiet ink, ${v.quiet}, Open in editor in a high contrast theme in the text's colour`, { more: x.more.color, open: x.open.color, primary: v.primary });
        check(x.open.deco === 'underline' && (tag === 'hc' ? x.open.decoColor === x.open.color : x.open.decoColor === v.underline),
          `${what}: Open in editor underlined in ${tag === 'hc' ? 'its whole ink' : '75% of its ink'}`, { open: x.open, underline: v.underline });
      }
      if (tag === 'dark') {
        await c.f.evaluate((w) => { const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => ((x.querySelector('.tool-summary') || {}).textContent || '').trim() === w); if (row) row.scrollIntoView({ block: 'center' }); }, FOLD.declined);
        await shot('claude-command-fold-01-dark', { features: ['claude-command-fold'], part: kit.EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern. The row "Bash Print twenty long lines again" says Declined; its box shows "$ python3 -c "print(\'alpha-beta-gamma…" in four rows, the rows after the first starting with a small arrow, the fourth ending in "…"; under it "Show more" with a small down arrow at the left and "Open in editor" underlined at the right, both small and grey. Not: the whole command, a scroll bar in the box, the box taller than four lines and the row under them.' });
      } else if (tag === 'light') {
        await shot('claude-command-fold-02-light', { features: ['claude-command-fold'], part: kit.EDITOR,
          expect: 'The same conversation in Light Modern: the declined command folded to four rows with "Show more" and "Open in editor" under them in grey on the light page. Not: a scroll bar, the whole command.' });
      }
    }

    // In Dark Modern: Show more and Show less on the declined command.
    await theme(THEMES[0][1]);
    await when((r) => r.theme === 'dark' && both(r), 30000);
    check(await press(FOLD.declined, '.cmd-more:not(.cmd-less)'), 'Show more is pressed on the declined command');
    const open = await when((r) => { const x = r.rows[FOLD.declined]; return !!x && x.pre.clamp === '99999' && !!x.less; });
    const o = open && open.rows[FOLD.declined];
    check(!!o && near(o.pre.h, o.pre.rows * o.pre.line + o.pre.pad[0] + o.pre.pad[1]) && !o.pre.scrolls, 'the whole command shows, the box as tall as all its rows', o && o.pre);
    check(!!o && !!o.foot && o.foot.words.join('|') === 'Show less|Open in editor' && o.less.focused, 'Show less and Open in editor under it, Show less with the focus', o && { foot: o.foot, less: o.less });
    await shot('claude-command-fold-03-dark-open', { features: ['claude-command-fold'], part: kit.EDITOR,
      expect: 'Dark Modern: the declined command\'s box now shows the whole python3 command, all twenty prints, the rows after the first starting with a small arrow; under it "Show less" with a small up arrow and "Open in editor" at the right. Not: "Show more", a scroll bar, an ellipsis at the end.' });
    check(await press(FOLD.declined, '.cmd-less'), 'Show less is pressed');
    const shut = await when((r) => { const x = r.rows[FOLD.declined]; return !!x && x.pre.clamp === '4' && !!x.more && !x.less; });
    check(!!shut && shut.rows[FOLD.declined].more.focused, 'it folds to four rows again, Show more back with the focus', shut && shut.rows[FOLD.declined]);

    // Open in editor: the command alone in a tab labelled Command, as the Claude Code panel's new look labels a folded
    // command's tab (src/host/open-content.js LABELS). Tabs an earlier step left open are closed first, so that the
    // label is not numbered after one of theirs.
    await call('for (const g of vscode.window.tabGroups.all) for (const x of g.tabs) if (x.input && x.input.uri && x.input.uri.scheme === "agent-tower-content") await vscode.window.tabGroups.close(x); return true;').catch(() => {});
    check(await press(FOLD.declined, '.cmd-open'), 'Open in editor is pressed');
    const tab = await until(() => call(`const e = vscode.window.activeTextEditor;
      const t = vscode.window.tabGroups.activeTabGroup.activeTab;
      return e && e.document.uri.scheme === "agent-tower-content" && t ? { label: t.label.trimEnd(), text: e.document.getText() } : null;`), 15000, 200);
    check(!!tab && tab.label === 'Command' && tab.text === FOLD.command, 'Open in editor opens the command alone in an editor tab labelled Command', tab && { label: tab.label, text: tab.text.slice(0, 80) });
    if (tab) await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;');

    // The subagent's report in its details.
    await MAP_DIALOG.open(c.f);
    const m = await when((r) => r.map.open && r.map.cards.includes(FOLD.agent.description));
    if (check(!!m, 'the Agent map opens with the subagent that ended', m || await now())) {
      await c.f.evaluate((name) => { const n = [...document.querySelectorAll('#background .map-card .map-name')].find((x) => x.textContent.trim() === name); if (n) n.closest('.map-card').click(); }, FOLD.agent.description);
      const d = await when((r) => !!r.report && !!r.report.button);
      check(!!d && d.report.button.text === 'Show as written' && d.report.strong === 1 && d.report.items === 2 && d.report.whiteSpace === 'normal',
        'its details show the report formatted, bold words and a list, under Show as written', d && d.report);
      check(!!d && d.report.button.color === d.dialogQuiet && d.report.button.deco === 'underline' && near(d.report.button.size, 0.85 * d.chat),
        `the button in a dialog's quiet ink, ${d && d.dialogQuiet}, underlined, in the chat's text at .85 of its size`, d && d.report.button);
      check(!!d && d.report.color === d.read, `the report in the reading ink, ${d && d.read}`, d && d.report.color);
      await shot('claude-command-fold-04-report', { features: ['claude-command-fold'], part: kit.EDITOR,
        expect: 'The Agent map open on the details of "Report the files": over its report a small grey underlined "Show as written", then "Two files are here:" with "Two files" in bold and a list of two items, a.txt and b.txt in code. Not: the report in a box of monospace text, the asterisks or dashes of the markdown.' });
      await c.f.click('#background .map-report-view > button');
      const w = await when((r) => !!r.report && !!r.report.button && r.report.button.text === 'Show formatted');
      check(!!w && w.report.text === FOLD.agent.report && w.report.strong === 0 && w.report.items === 0 && w.report.whiteSpace === 'pre-wrap',
        'a press shows it as written, its marks and line breaks kept, and the button says Show formatted', w && w.report);
      await c.f.click('#background .map-report-view > button');
      const back = await when((r) => !!r.report && !!r.report.button && r.report.button.text === 'Show as written');
      check(!!back && back.report.strong === 1 && back.report.items === 2, 'another press shows it formatted again', back && back.report);
      await c.f.click('#background .map-close').catch(() => {});
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read };
