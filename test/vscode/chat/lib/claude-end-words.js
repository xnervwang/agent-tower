// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words a Claude Code page's call rows end in where the Claude Code panel's new look words them by what the
 * program says of the call, for test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js,
 * helper/stand-in-turns/claude-end-words.js; chat/media/claude-end-words.js), in Dark 2026:
 *   declined, the program not saying why   an Edit's and a Write's row "Not applied" in a declined call's pill with
 *                                          the caret after it, one button named "Not applied, diff"; a Bash's and a
 *                                          Read's row nothing, its dot a failed call's; an MCP call's "Failed" as a
 *                                          failed call's, before its Request
 *   declined, the program saying so        "Declined", an Edit's named "Declined, diff"
 *   a Write                                "3 lines" with the caret, named "3 lines, diff", where its result tells no
 *                                          lines it added; "+3" where its result says it made the file
 *   a Bash that failed                     "Failed" where its result names its exit code on its last line, that line
 *                                          still in its output; "Exit code 2" where its first line names it, not
 *                                          written again in its output
 * The theme and the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { ROWS } = require('../helper/stand-in-turns/claude-end-words');

/* For each call row, in order: its tool, its words at its end and what they are drawn as, and its output's text. */
function readRows() {
  return [...document.querySelectorAll('#log .tool.tl')].map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head && head.querySelector(':scope > .tool-state');
    const exit = head && head.querySelector(':scope > .exit-code');
    const out = row.querySelector('.tool-out');
    const dot = getComputedStyle(row, '::before');
    return { tool: row.dataset.tool || '', text: state ? state.textContent.trim() : '', role: state && state.getAttribute('role'), label: state && state.getAttribute('aria-label'),
      caret: !!(state && state.querySelector(':scope > .ended-caret')), classes: state ? [...state.classList] : [], rowClasses: [...row.classList],
      pill: state ? getComputedStyle(state).backgroundColor : '', exit: exit && !exit.hidden ? exit.textContent : '',
      out: out && !out.hidden ? out.textContent.replace(/\s+/g, ' ').trim() : '', dot: { border: dot.borderTopWidth, bg: dot.backgroundColor } };
  });
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'end-words');
  if (!c) return;
  try {
    await theme('Dark 2026');
    await c.send('[turn:claude-end-words]');
    const ended = await c.ended(ROWS.done);
    check(!!ended, 'the turn of declined, written and failed calls ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows and their words');
    await c.again();
    const rows = await until(async () => { const v = await c.f.evaluate(readRows); return v.length >= 11 ? v : null; }, 20000, 300) || await c.f.evaluate(readRows);
    check(rows.length === 11, 'eleven call rows', rows.map((r) => [r.tool, r.text]));
    const [edit, editSaid, write, push, pushSaid, read, mcp, wrote, made, lint, test] = rows;
    const button = (r, words) => !!r && r.text === words && r.role === 'button' && r.label === `${words}, diff` && r.caret;
    check(!!edit && edit.tool === 'Edit' && button(edit, 'Not applied') && edit.classes.includes('declined') && !edit.classes.includes('ef-word'),
      'an Edit declined where the program did not say why ends in "Not applied" with the caret, one button named "Not applied, diff", in a declined call\'s pill', edit);
    check(!!editSaid && button(editSaid, 'Declined'), 'one the program says was declined ends in "Declined", named "Declined, diff"', editSaid);
    check(!!write && write.tool === 'Write' && button(write, 'Not applied'), 'a Write declined so ends in "Not applied" too', write);
    check(!!push && push.tool === 'Bash' && push.text === '' && push.exit === '' && push.pill === 'rgba(0, 0, 0, 0)', 'a Bash declined so says nothing at its end, no pill', push);
    check(!!push && !!pushSaid && push.dot.border !== pushSaid.dot.border, 'its dot is not the ring of a declined call\'s', { push: push && push.dot, said: pushSaid && pushSaid.dot });
    check(!!pushSaid && pushSaid.text === 'Declined', 'one the program says was declined says "Declined"', pushSaid);
    check(!!read && read.tool === 'Read' && read.text === '', 'a Read declined so says nothing at its end', read);
    check(!!mcp && mcp.text === 'Failed' && mcp.classes.includes('ef-word') && !mcp.classes.includes('declined'), 'an MCP call declined so says "Failed", drawn as a failed call\'s', mcp);
    check(!!wrote && wrote.tool === 'Write' && button(wrote, '3 lines'), 'a Write whose result tells no lines it added ends in "3 lines" with the caret, named "3 lines, diff"', wrote);
    check(!!made && made.tool === 'Write' && made.text === '+3', 'one whose result says it made the file ends in "+3"', made);
    check(!!lint && lint.tool === 'Bash' && lint.text === 'Failed' && lint.classes.includes('ef-word') && lint.exit === '' && lint.out.includes('Error: Exit code 1'),
      'a Bash that failed naming its exit code on its last line says "Failed", that line still in its output', lint);
    check(!!test && test.tool === 'Bash' && test.exit === 'Exit code 2' && test.text === '' && !test.out.includes('Exit code 2'),
      'one naming it on its first line says "Exit code 2", not written again in its output', test);
    await shot('claude-end-words-01-dark', { features: ['claude-end-words'], part: common.EDITOR,
      expect: `A Claude Code conversation in Dark 2026 with eleven call rows. Two Edit rows end in "Not applied" and "Declined", each a small rounded pill with a caret after it and the edit's lines under it; a Write row ends in "Not applied" with a caret; "Bash ${ROWS.push.description}" has nothing at its right end and a red dot; "Bash ${ROWS.pushAgain.description}" ends in "Declined"; a Read row has nothing at its end; the tracker MCP row ends in a red "Failed" before "Request"; a Write row ends in "3 lines" with a caret and one ends in "+3", each over the file's three lines; "Bash ${ROWS.lint.description}" ends in a red "Failed" and its output's last line is "Error: Exit code 1"; "Bash ${ROWS.test.description}" ends in "Exit code 2" in red. Not: "Declined" on the first Edit, the Write, the first Bash or the Read; "+3" on the first written Write; "Exit code 1" at the end of the lint row; words cut short or over one another.` });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
