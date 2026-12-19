// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page ends the row of a call that did not end because of the user's answer, and what its box says,
 * in the words the Claude Code panel's new look uses for what the program reports, for test/vscode/chat/run.js, on the
 * stand-in claude program (helper/stand-in-turns/claude-row-ends.js, on the background profile of lib/t7-bg-kit.js,
 * with its transcript; chat/media/claude-end-words.js, claude-refusal-words.js), in Dark 2026, while the conversation
 * runs and again once its tab is closed and opened from the transcript:
 *   a call whose request the stop interrupted   Stopped, in a declined call's pill
 *   a command killed, one that timed out         "Killed · exit 137", "Timed out · exit 124" in place of the exit code
 *   a PowerShell that failed                     its exit code at its end
 *   a Bash whose tests failed, ending with 0     Tests failed, styled as a failed call's word
 *   a grep that found nothing                    No matches found
 *   a long wait the program refused              Not run; its box "Claude Code: This long wait was refused…"
 *   a command whose result ends in a note for the model   that note not in its output
 *   a Read a hook refused                        Blocked as auto mode's; its box "Hook: …" with the hook's event and script
 *                                                under it, a press on it showing the program's words
 *   a command a deny rule refused                Blocked; its box "Deny rule: Matches this command."
 *   a call cancelled with another                Stopped
 * The theme and the tab are put back as they were.
 */
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { ROWS } = require('../helper/stand-in-turns/claude-row-ends');

const MESSAGE = '[turn:claude-row-ends] Run each check once.';

/* In the page: for each call row, its tool, its words, the word at its end with its classes, and its box. */
function read() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const rows = [...document.querySelectorAll('#log .tool.tl')].map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head && head.querySelector(':scope > .tool-state');
    const exit = head && head.querySelector(':scope > .exit-code');
    const out = row.querySelector('.tool-out');
    const pre = out && out.querySelector('.out-wrap > pre:not(.rw-said)');
    const said = out && out.querySelector('.out-wrap > .rw-said');
    const foot = out && out.querySelector('.out-wrap > .rw-foot');
    const chev = pre && pre.querySelector(':scope > .rw-chev');
    const lead = pre && pre.querySelector(':scope > .rw-lead');
    return { tool: row.dataset.tool || '', words: text(head && head.querySelector('.tool-summary')), end: state ? text(state) : '', exit: shown(exit) ? text(exit) : '',
      endClasses: state ? [...state.classList] : [], rowClasses: [...row.classList], open: row.classList.contains('open'),
      out: shown(out) ? text(pre) : '', lead: lead ? text(lead) : '', leadWeight: lead ? getComputedStyle(lead).fontWeight : '',
      font: pre ? getComputedStyle(pre).fontFamily : '', arrow: !!chev && getComputedStyle(chev, '::before').content !== 'none',
      footBelow: shown(foot) && !!pre && foot.getBoundingClientRect().top >= pre.getBoundingClientRect().bottom - 1,
      folds: !!pre && pre.classList.contains('rw-folds'), expanded: pre ? pre.getAttribute('aria-expanded') : null,
      said: shown(said) ? text(said) : '', foot: shown(foot) ? text(foot) : '', refusal: !!out && out.classList.contains('rw-refusal') };
  });
  return { status: document.body.dataset.status || '', log: text(document.getElementById('log')), rows };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Dark 2026');
  const c = await kit.conversation(t, 'row-ends', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const rowOf = (r, words, tool) => (r ? r.rows.find((x) => (!tool || x.tool === tool) && x.words.includes(words)) || null : null);
  /* The row of each call, run on the live page and again on the page drawn from the transcript. */
  const checks = async (tag) => {
    const r = await when((x) => x.status === 'idle' && x.log.includes(ROWS.done) && x.rows.length >= 11, 60000);
    if (!check(!!r, `${tag}: the turn of eleven calls ends with all of them drawn`, r || await now())) return false;
    const row = (k, tool) => rowOf(r, ROWS[k].description || ROWS[k].file_path, tool);
    const stop = row('stop');
    check(!!stop && stop.end === 'Stopped' && stop.endClasses.includes('declined'), `${tag}: a call whose permission request was cut off by the stop says Stopped in a declined call's pill, not Declined`, stop);
    const killed = row('killed');
    check(!!killed && killed.exit === 'Killed \u00b7 exit 137' && killed.end === '', `${tag}: a command killed says "Killed \u00b7 exit 137" in place of its exit code`, killed);
    const slow = row('slow');
    check(!!slow && slow.exit === 'Timed out \u00b7 exit 124', `${tag}: a command run under timeout that ran out of time says "Timed out \u00b7 exit 124"`, slow);
    const ps = row('ps', 'PowerShell');
    check(!!ps && ps.exit === 'Exit code 1', `${tag}: a PowerShell that failed says "Exit code 1" at its end`, ps);
    const tests = row('tests');
    check(!!tests && tests.end === 'Tests failed' && tests.endClasses.includes('ef-word'), `${tag}: a Bash whose tests failed though it ended with 0 says Tests failed, styled as a failed call's word`, tests);
    const grep = row('grep');
    check(!!grep && grep.end === 'No matches found', `${tag}: a grep that found nothing says No matches found, not No output`, grep);
    const sleep = row('sleep');
    check(!!sleep && sleep.end === 'Not run' && sleep.endClasses.includes('declined'), `${tag}: a long wait the program refused says Not run`, sleep);
    check(!!sleep && sleep.refusal && sleep.lead === 'Claude Code:' && sleep.out.startsWith('Claude Code: This long wait was refused. Claude can wait in the background instead.') && sleep.folds,
      `${tag}: its box says "Claude Code: This long wait was refused…", the label in bold, folding the program's words`, sleep);
    const lint = row('lint');
    check(!!lint && lint.exit === 'Exit code 2' && !r.log.includes('run the linter with --fix'), `${tag}: the note written for the model alone is not in a failed command's output`, lint);
    const hook = rowOf(r, ROWS.hook.file_path, 'Read');
    const rule = row('rule');
    check(!!hook && hook.end === 'Blocked' && hook.rowClasses.includes('auto-blocked'), `${tag}: a Read refused by a hook says Blocked, like a call refused by auto mode`, hook);
    check(!!hook && hook.lead === 'Hook:' && Number(hook.leadWeight) >= 600 && hook.out.startsWith('Hook: Reading the secrets file is not allowed.') && hook.foot === 'PreToolUse \u00b7 /w/hooks/guard.sh' && hook.footBelow && hook.folds && hook.arrow && hook.said === '',
      `${tag}: its box says "Hook: Reading the secrets file is not allowed.", the label in bold, an arrow after it, the hook's event and script under it, the program's words folded`, hook);
    check(!!hook && !!rule && !/mono/i.test(hook.font) && hook.font === rule.font, `${tag}: the sentence is in the page's font, not the code's`, { hook: hook && hook.font, rule: rule && rule.font });
    check(!!rule && rule.end === 'Blocked' && rule.out.startsWith('Deny rule: Matches this command.'), `${tag}: a command a deny rule refused says Blocked, its box "Deny rule: Matches this command."`, rule);
    const cancel = row('cancel');
    check(!!cancel && cancel.end === 'Stopped', `${tag}: a call cancelled because a parallel call failed says Stopped`, cancel);
    /* A press on the hook's sentence shows the program's words under it, and a second folds them again. */
    if (hook && !hook.open) await c.f.evaluate((f) => { const x = [...document.querySelectorAll('#log .tool.tl[data-tool="Read"]')].find((y) => y.textContent.includes(f)); if (x) x.querySelector('.tool-summary').click(); }, ROWS.hook.file_path);
    await c.f.evaluate((f) => { const x = [...document.querySelectorAll('#log .tool.tl[data-tool="Read"]')].find((y) => y.textContent.includes(f)); const p = x && x.querySelector('.tool-out .out-wrap > pre.rw-folds'); if (p) p.click(); }, ROWS.hook.file_path);
    const opened = await when((x) => { const h = rowOf(x, ROWS.hook.file_path, 'Read'); return !!h && h.expanded === 'true' && !!h.said; }, 5000) || await now();
    const h2 = rowOf(opened, ROWS.hook.file_path, 'Read');
    check(!!h2 && h2.said === ROWS.hookOut, `${tag}: pressed, the hook's sentence shows the program's words under it`, h2);
    await c.f.evaluate((f) => { const x = [...document.querySelectorAll('#log .tool.tl[data-tool="Read"]')].find((y) => y.textContent.includes(f)); const p = x && x.querySelector('.tool-out .out-wrap > pre.rw-folds'); if (p) p.click(); }, ROWS.hook.file_path);
    const folded = await when((x) => { const h = rowOf(x, ROWS.hook.file_path, 'Read'); return !!h && h.expanded === 'false' && !h.said; }, 5000);
    check(!!folded, `${tag}: pressed again, they fold`, folded ? rowOf(folded, ROWS.hook.file_path, 'Read') : await now());
    return true;
  };
  const scrolled = async (top) => {
    await c.f.evaluate((at) => { const log = document.getElementById('log'); log.scrollTop = at ? 0 : log.scrollHeight; }, top);
    await until(() => c.f.evaluate((at) => { const log = document.getElementById('log'); return at ? log.scrollTop === 0 : log.scrollTop + log.clientHeight >= log.scrollHeight - 2; }, top), 5000, 100);
  };
  const opts = (expect) => ({ features: ['claude-row-ends'], part: kit.EDITOR, expect });
  try {
    check(await c.send(MESSAGE), 'the message goes to the stand-in program', await now());
    if (await checks('live')) {
      await pointerAway(page, c.f, until);
      await scrolled(true);
      await shot('claude-row-ends-01-start', opts(`A Claude Code conversation in Dark 2026, its log at its start: "${ROWS.opening}", then "Bash ${ROWS.stop.description}" with "Stopped" in a small grey pill at its right; "Bash ${ROWS.killed.description}" ending in "Killed \u00b7 exit 137" in red; "Bash ${ROWS.slow.description}" ending in "Timed out \u00b7 exit 124" in red; "PowerShell ${ROWS.ps.description}" ending in "Exit code 1" in red; "Bash ${ROWS.tests.description}" with a red "Tests failed" pill; "Bash ${ROWS.grep.description}" with "No matches found" at its right. Not: "Declined" on the first row, "Exit code 137" or "Exit code 124", "No output" on the grep row, words cut short or over one another.`));
      await scrolled(false);
      await shot('claude-row-ends-02-end', opts(`The same conversation scrolled to its end: "Bash ${ROWS.sleep.description}" with "Not run" in a grey pill and under its command a box "Claude Code: This long wait was refused. Claude can wait in the background instead." with "Claude Code:" in bold and a small arrow after the sentence; "Bash ${ROWS.lint.description}" ending in "Exit code 2"; a Read row of ${ROWS.hook.file_path} with an amber "Blocked" pill and a box "Hook: Reading the secrets file is not allowed." with "Hook:" in bold, an arrow after it and under it in grey "PreToolUse \u00b7 /w/hooks/guard.sh"; "Bash ${ROWS.rule.description}" with an amber "Blocked" pill and "Deny rule: Matches this command." under its command; "Bash ${ROWS.cancel.description}" with "Stopped" in a grey pill; then the reply "${ROWS.done}". Not: the raw words "PreToolUse:Read hook error" or "Permission to use Bash" in a box, "Failed" on a refused row, the note "run the linter with --fix", words cut short or over one another.`));
    }
    const uri = await call('const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg); return x ? x.input.uri.toString() : "";', c.id);
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', c.id).catch(() => false);
    await until(async () => ((await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);', c.id)) ? null : true), 15000, 300);
    if (uri) await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false, viewColumn: 1 }); return true;', uri);
    const f = uri ? await c.refind(30000) : null;
    if (check(!!f, 'the conversation opens again in a tab of its own, drawn from its transcript', { uri })) {
      if (await checks('opened again')) {
        await pointerAway(page, c.f, until);
        await scrolled(false);
        await shot('claude-row-ends-03-reopened', opts(`The same Claude Code conversation opened again from its transcript, scrolled to its end, drawn as before: "Not run" on "Bash ${ROWS.sleep.description}" over the box "Claude Code: This long wait was refused…"; "Exit code 2" on "Bash ${ROWS.lint.description}"; an amber "Blocked" on the Read of ${ROWS.hook.file_path} over "Hook: Reading the secrets file is not allowed." and the grey line "PreToolUse \u00b7 /w/hooks/guard.sh"; "Blocked" over "Deny rule: Matches this command."; "Stopped" on "Bash ${ROWS.cancel.description}"; the reply "${ROWS.done}". Not: the note "run the linter with --fix", "Failed" on a refused row, words cut short or over one another.`));
      }
    }
    await kit.clean(t, c, 'row-ends');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read };
