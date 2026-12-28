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
    /* Pictured at the log's start, where the declined rows are, and at its end. */
    const scrolled = async (top) => {
      await c.f.evaluate((at) => { const log = document.getElementById('log'); log.scrollTop = at ? 0 : log.scrollHeight; }, top);
      await until(() => c.f.evaluate((at) => { const log = document.getElementById('log'); return at ? log.scrollTop === 0 : log.scrollTop + log.clientHeight >= log.scrollHeight - 2; }, top), 5000, 100);
    };
    const opts = (expect) => ({ features: ['claude-end-words'], part: common.EDITOR, expect });
    await scrolled(true);
    await shot('claude-end-words-01-start', opts(`A Claude Code conversation in Dark 2026, its log at its start. From the top: "${ROWS.opening}", then an Edit row of read.js ending in "Not applied" in a small rounded pill with a caret after it, the edit's two lines under it; a second Edit row of read.js ending in "Declined" in the same pill with a caret; a Write row of streaming.md ending in "Not applied" with a caret, the file's three lines under it; "Bash ${ROWS.push.description}" with nothing at its right end and a red dot; "Bash ${ROWS.pushAgain.description}" ending in "Declined" in the pill, its dot a hollow ring; a Read row of read.js with nothing at its end; under it, at the foot of the view, the tracker MCP row ending in a red "Failed" pill before "Request". Not: "Declined" on the first Edit, the first Write, the first Bash, the Read or the MCP row; an empty pill; words cut short or over one another.`));
    await scrolled(false);
    await shot('claude-end-words-02-end', opts(`The same conversation scrolled to its end, your message pinned at the top of the log over the rows before these (the tracker MCP row, in the picture of the log's start, among them): a Write row of streaming.md ends in "3 lines" with a caret and a Write row of made.md in "+3" with a caret, each over the file's three lines numbered 1 to 3; "Bash ${ROWS.lint.description}" ends in a red "Failed" pill and its output's last line is "Error: Exit code 1"; "Bash ${ROWS.test.description}" ends in "Exit code 2" in red, its output starting with "npm ERR!"; then the reply "${ROWS.done}". Not: "+3" on the streaming.md Write; "Exit code 1" at the end of the lint row; words cut short or over one another.`));
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
