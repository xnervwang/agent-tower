// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code WebSearch call's row reads the marks the program sends with a result (its tool_result_meta entry),
 * as the Claude Code panel 2.1.352 draws it (src/engines/claude/web-search-hits.js, chat/media/claude-web-search.js),
 * for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-web-search-marks.js, with
 * its transcript), in a dark theme, while the conversation runs and once its tab is closed and opened again from the
 * transcript:
 *   coded      a result not marked an error that ends on "Web search error: unavailable" is a failed call's row: the
 *              red dot, Failed at its right, its box the error alone, no input box
 *   rewritten  a result a plugin rewrote lists no page, though its account (tool_use_result) lists two: there is no
 *              count, and its box holds its text
 *   changed    a call whose query a hook changed lists no page either, and its box keeps the first line, which names
 *              the query that ran rather than the input's
 *   screened   a result a plugin screened that does not carry its pages lists none, and its box holds its words alone
 *   carried    one that still carries them ends in "2 results"
 *   unnamed    a call whose transcript names only a source of change the panel does not know is drawn as having run
 *              with its own input, as it was live: its two pages listed, "2 results"
 * The channel setting, the theme and the tab are put back as they were.
 */
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const LP = require('./log-place');
const { readSearches } = require('./claude-web-search');
const { LIST } = require('../helper/stand-in-turns/claude-web-search-marks');

const MESSAGE = '[turn:claude-web-search-marks] Look up the quay, the tides, the fees, the pilots, the lock and the buoys.';

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const c = await kit.conversation(t, 'web-search-marks', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(readSearches);
  const firstLine = `Web search results for query: "${LIST.changed.ran}"`;
  /* The page draws each search as the panel does. */
  const checks = async (tag) => {
    const r = await until(async () => {
      const x = await now().catch(() => null);
      return x && x.status === 'idle' && x.rows.length === 6 && x.rows[0].open && x.rows[1].open && x.rows[2].open && x.rows[3].open ? x : null;
    }, 60000, 200);
    if (!check(!!r, `${tag}: the turn ends with its six searches drawn, the first four open`, r || await now().catch(() => null))) return false;
    const [coded, rewritten, changed, screened, carried, unnamed] = r.rows;
    check(coded.failed && coded.words === 'Failed' && coded.outShown && !coded.inShown && coded.outText === `Web search error: ${LIST.coded.code}`,
      `${tag}: a search whose result ends on "Web search error: ${LIST.coded.code}" is a failed call's row, Failed at its right, its box the error alone with no input box`, coded);
    check(!rewritten.failed && rewritten.words === '' && rewritten.outShown && rewritten.outText === LIST.rewritten.text,
      `${tag}: a result a plugin rewrote lists no page, though its account lists two, and shows its text`, rewritten);
    check(!changed.failed && changed.words === '' && changed.outShown && changed.outText.startsWith(firstLine) && changed.outText.endsWith(LIST.REMINDER),
      `${tag}: a call whose query a hook changed lists no page, and its box keeps the first line naming the query that ran`, changed);
    check(!screened.failed && screened.words === '' && screened.outShown && screened.outText === LIST.screened.said,
      `${tag}: a result a plugin screened that no longer carries its pages lists none, its box its words alone`, screened);
    check(!carried.failed && carried.words === '2 results' && !carried.open, `${tag}: one that still carries its pages ends in "2 results", folded`, carried);
    check(!unnamed.failed && unnamed.words === '2 results' && !unnamed.open,
      `${tag}: a call whose transcript names only a source of a change the panel does not know lists its pages, "2 results", folded`, unnamed);
    return true;
  };
  try {
    check(await c.send(MESSAGE), 'the message goes to the stand-in program', await now().catch(() => null));
    if (await checks('live')) {
      await pointerAway(page, c.f, until);
      /* The rows from the first, which at the log's end is under the message pinned at its top. */
      await LP.logAt(c.f, 'top');
      await shot('claude-web-search-marks-01-live', { features: ['claude-web-search-marks'], part: kit.EDITOR,
        expect: `A Claude Code chat tab in a dark theme, its log at its top: your message, then the Web search rows: "Web search ${LIST.coded.query}" with a red dot, a red "Failed" pill at its right and a box reading only "Web search error: ${LIST.coded.code}"; "Web search ${LIST.rewritten.query}" with a box reading "${LIST.rewritten.text}"; "Web search ${LIST.changed.query}" with a box whose first line is "${firstLine}"; "Web search ${LIST.screened.query}" with a box reading "${LIST.screened.said}"; "Web search ${LIST.carried.query}" ending in "2 results" with a caret, folded, two sites under it; "Web search ${LIST.unnamed.query}" ending in "2 results" too. Not: a count at the right of the second, third or fourth row, an IN box, nor "Web search results for query" over the first box.` });
    }
    const uri = await call('const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg); return x ? x.input.uri.toString() : "";', c.id);
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', c.id).catch(() => false);
    await until(async () => ((await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);', c.id)) ? null : true), 15000, 300);
    if (uri) await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false, viewColumn: 1 }); return true;', uri);
    const f = uri ? await c.refind(30000) : null;
    if (check(!!f, 'the conversation opens again in a tab of its own, drawn from its transcript', { uri })) {
      if (await checks('opened again')) {
        await pointerAway(page, c.f, until);
        await LP.logAt(c.f, 'top');
        await shot('claude-web-search-marks-02-reopened', { features: ['claude-web-search-marks'], part: kit.EDITOR,
          expect: `The same Claude Code conversation opened again from its transcript, in a dark theme, its log at its top, drawn as before: the first Web search row failed with a red "Failed" pill and only "Web search error: ${LIST.coded.code}" in its box; the next three with their text in a box and no count; the last two ending in "2 results". Not: a count at the right of the second, third or fourth row.` });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run };
