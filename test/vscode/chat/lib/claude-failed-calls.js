// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Failed calls' rows of every kind on a Claude Code page, drawn as in the Claude Code panel's new look
 * (chat/media/claude-edit-failure.js and .css), for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-failed-calls.js): a Read, a Glob, a Grep, a WebFetch, a WebSearch, a TodoWrite, an MCP
 * call, a Skill, an LSP call and a Bash command, each ending in an error.
 *
 * Each row but the Bash command's says Failed at the right of its head, in the same pill as a failed Read's row (the
 * same fill, word colour and ring), and its box shows the error's words. The boxes of the Glob, Grep, WebFetch,
 * WebSearch and Skill calls show those words alone, without the call's input, their OUT label for a screen reader only
 * and no rule over them, as the panel's card of one does, and the Read's box has no rule over its words either; the
 * TodoWrite's shows its list and, under a rule, the words; the LSP call's keeps its input above them, with both its IN
 * and OUT labels. The Bash command's row says its exit code instead, with no pill. In a high contrast theme, dark or
 * light, the box of each row that says Failed has its edge in the error text's colour. All of it in Dark Modern, Light
 * Modern, Default High Contrast and Default High Contrast Light. The theme, the tab and the channel setting are put
 * back as they were.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { CALLS, MCP, DONE } = require('../helper/stand-in-turns/claude-failed-calls');

const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'hc'], ['Default High Contrast Light', 'hcl']]);
/* The calls whose failed row shows only the error's words: the panel's card of such a call has no input. */
const ALONE = Object.freeze(['Glob', 'Grep', 'WebFetch', 'WebSearch', 'Skill']);
const NAMES = Object.freeze(CALLS.map((c) => c.name));

/* Each failed call's row: the words and pill of its state, its marks, its box's content and its box's edge. */
function readRows(names) {
  const log = document.getElementById('log');
  const probe = (prop, expr) => { const e = document.createElement('span'); e.style[prop] = expr; log.append(e); const v = getComputedStyle(e)[prop]; e.remove(); return v; };
  const shows = (el) => !!el && !el.hidden && el.getClientRects().length > 0;
  const rows = [...document.querySelectorAll('#log .tool.tl[data-tool]')].filter((r) => names.includes(r.dataset.tool)).map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head.querySelector('.tool-state');
    const exit = head.querySelector('.exit-code');
    const body = row.querySelector(':scope > .tool-body');
    const inBox = body && body.querySelector(':scope > .tool-in');
    const out = body && body.querySelector(':scope > .tool-out');
    const todos = body && body.querySelector(':scope > .todo-list');
    const label = (box) => { const l = box && box.querySelector(':scope > .tool-row-label'); if (!shows(l)) return 'none'; const b = l.getBoundingClientRect(); return getComputedStyle(l).clipPath !== 'none' || (b.width <= 1 && b.height <= 1) ? 'reader' : 'shown'; };
    const ps = getComputedStyle(state);
    return {
      tool: row.dataset.tool, state: state.textContent.trim(), pill: state.classList.contains('ef-word'), failedRow: row.classList.contains('ef-failed'),
      look: { colour: ps.color, fill: ps.backgroundColor, ring: ps.outlineColor, weight: ps.fontWeight },
      exit: shows(exit) ? exit.textContent.trim() : '',
      body: shows(body), edge: body ? getComputedStyle(body).borderTopColor : '',
      input: shows(inBox), inLabel: label(inBox), out: shows(out), outText: out ? out.textContent.replace(/\s+/g, ' ').trim() : '', outLabel: label(out),
      outRule: out ? parseFloat(getComputedStyle(out).borderTopWidth) || 0 : 0,
      todos: shows(todos) ? todos.textContent.replace(/\s+/g, ' ').trim() : '',
    };
  });
  return {
    theme: document.body.classList.contains('vscode-high-contrast-light') ? 'hcl' : document.body.classList.contains('vscode-high-contrast') ? 'hc' : document.body.classList.contains('vscode-light') ? 'light' : 'dark',
    errorText: probe('color', 'var(--cc-error-text)'), rows,
  };
}

/* Scrolls the log so that the first failed row after the Read's is at its top, its head clear of the message that
   stays above it. */
function bringIn() {
  const row = document.querySelector('#log .tool.ef-failed[data-tool="Glob"]');
  if (!row) return false;
  row.scrollIntoView({ block: 'start' });
  let box = row.parentElement;
  while (box && box !== document.body && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
  (box && box !== document.body ? box : document.scrollingElement).scrollTop -= 48;
  return true;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'failed-calls');
  if (!c) return;
  try {
    await c.send('[turn:claude-failed-calls] Try each tool once.');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of failed calls ends with its reply', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the failed rows');
    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const read = () => c.f.evaluate(readRows, NAMES);
      const got = await until(async () => { const v = await read(); return v.theme === tag && v.rows.length >= NAMES.length ? v : null; }, 20000, 300) || await read();
      check(got.theme === tag, `${tag}: the page is in the ${tag} theme`, got.theme);
      const row = (tool) => got.rows.find((r) => r.tool === tool);
      const words = (tool) => CALLS.find((x) => x.name === tool).says;
      const failed = NAMES.filter((n) => n !== 'Bash');
      const read0 = row('Read');

      // FC1. Which rows say Failed.
      check(failed.every((n) => row(n) && row(n).state === 'Failed' && row(n).pill && row(n).failedRow),
        `${tag}: the failed Read, Glob, Grep, WebFetch, WebSearch, TodoWrite, MCP call, Skill and LSP call each say Failed in a pill at the right of their head`,
        failed.map((n) => row(n) && [n, row(n).state, row(n).pill, row(n).failedRow]));
      check(!!read0 && failed.every((n) => row(n) && row(n).look.fill === read0.look.fill && row(n).look.colour === read0.look.colour && row(n).look.ring === read0.look.ring && row(n).look.weight === read0.look.weight),
        `${tag}: each pill as a failed Read's: the same fill, word colour, ring and weight`, failed.map((n) => row(n) && [n, row(n).look]).concat([read0 && read0.look]));
      const bash = row('Bash');
      check(!!bash && bash.state !== 'Failed' && !bash.pill && !bash.failedRow && bash.exit === 'Exit code 1',
        `${tag}: the Bash command's row says its exit code, with no Failed`, bash && { state: bash.state, pill: bash.pill, exit: bash.exit });

      // FC2. What each failed row's box shows.
      check(failed.every((n) => row(n) && row(n).out && row(n).outText.includes(words(n))), `${tag}: each failed row's box shows the error's words`,
        failed.map((n) => row(n) && [n, row(n).out, row(n).outText.slice(0, 160), words(n)]));
      check(ALONE.every((n) => row(n) && !row(n).input && row(n).outLabel === 'reader'),
        `${tag}: a failed Glob's, Grep's, WebFetch's, WebSearch's and Skill's box shows the words alone, no input, their OUT label for a screen reader only`,
        ALONE.map((n) => row(n) && [n, row(n).input, row(n).outLabel]));
      check(['Read', ...ALONE].every((n) => row(n) && row(n).outRule === 0), `${tag}: no rule over the words of a box they are alone in, its own edge the only line above them`,
        ['Read', ...ALONE].map((n) => row(n) && [n, row(n).outRule]));
      const todo = row('TodoWrite');
      check(!!todo && todo.todos.includes('Stream large files') && todo.todos.includes('Update the docs') && !todo.input && todo.outRule > 0,
        `${tag}: the failed TodoWrite's box shows its list over the words, a rule between them`, todo && { todos: todo.todos, input: todo.input, rule: todo.outRule });
      const lsp = row('LSP');
      check(!!lsp && lsp.input && lsp.inLabel === 'shown' && lsp.outLabel === 'shown',
        `${tag}: the failed LSP call keeps its input above the words, with its IN and OUT`, lsp && { input: lsp.input, in: lsp.inLabel, out: lsp.outLabel });
      check(!!row(MCP) && row(MCP).out && !row(MCP).input, `${tag}: the failed MCP call shows the server's words, its input under Request`, row(MCP) && { out: row(MCP).out, input: row(MCP).input });

      // FC3. The box's edge in a high contrast theme.
      if (tag === 'hc' || tag === 'hcl') {
        check(failed.every((n) => row(n) && row(n).body && row(n).edge === got.errorText), `${tag}: each failed row's box has its edge in the error text's colour`,
          failed.map((n) => row(n) && [n, row(n).edge]).concat([got.errorText]));
      }

      await c.f.evaluate(bringIn);
      await pointerAway(t.page, c.f, t.until);
      const where = { dark: 'a dark', light: 'a light', hc: 'a high contrast', hcl: 'a high contrast light' }[tag];
      const opts = { features: ['claude-failed-calls'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${where} theme, failed calls' rows from the top: "Glob" with its pattern, "Failed" in a small rounded pill at the right of its head, and under it a box with only "Path does not exist: …/tests"; "Grep" with its pattern and "(in src)", Failed, a box with only "regex parse error: unclosed group"; "Web fetch" with its address as a link, Failed, a box with only "Request failed with status code 404"; "Web search" and its words, Failed, a box with only the search's error; then the todo list, the MCP call, the Skill, each with Failed${tag === 'hc' || tag === 'hcl' ? ', every failed row\'s box edged in the error colour' : ''}. Not: an IN or OUT label in the boxes of the Glob, the Grep, the fetch or the search, the call's input in them, or a row of those without Failed.` };
      if (tag === 'dark') await shot('claude-failed-calls-01-dark', opts);
      else if (tag === 'light') await shot('claude-failed-calls-02-light', opts);
      else if (tag === 'hc') await shot('claude-failed-calls-03-hc', opts);
      else await shot('claude-failed-calls-04-hcl', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows, ALONE };
