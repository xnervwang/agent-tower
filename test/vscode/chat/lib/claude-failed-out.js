// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a failed command printed, in its box on a Claude Code page about 742 pixels wide, for test/vscode/chat/run.js on
 * the stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-failed-out.js), as the Claude
 * Code panel's new look draws it (chat/media/claude-failed-out.js and .css): the turn runs three Bash calls and three
 * PowerShell calls that fail. In Dark 2026, Light 2026 and Default High Contrast:
 *
 *   missing   one line, not held, its closing "No such file or directory" in the error ink and the rest in the text's
 *   rows      five long lines held to six, four, four, two and four rows, each cut short, the last all in the error ink;
 *             Show more and Open in editor under them
 *   far       a short line on one row, then a long one held to eight rows, its "error:" 150 characters in the error ink
 *   get, copy a PowerShell record: "Exit code 1" first in the quiet ink, the message after the command's name in the
 *             error ink, on a second line too where it wraps; the record's other lines in the text colour
 *   git       one line all in the error ink, not held
 *
 * In Default High Contrast each failed command's box has the error ink for its edge, the line under its command
 * keeping its own colour. The error ink is compared with the colour the panel's own formula gives from the theme's
 * error colour, worked out in the page apart from the page's CSS (lib/claude-error-ink.js INK), a channel off by one
 * at most; heights within half a pixel of rows of the box's line height. Show more then shows the five lines whole,
 * none held, the last still in the error ink, and the same button says Show less.
 *
 * Then an OpenCode and a Codex page, of the same width draw a turn whose commands fail, as the view model gives it
 * (pages): on the OpenCode page, whose program ends a failed command's output with "Exit code: N", the five long lines
 * are held and the missing file's words are in the error ink as on the Claude Code page, its box edged in that ink in
 * Default High Contrast; the Codex page keeps its own box, with none of the Claude Code page's held or failed parts,
 * the output drawn a line at a time, as the other pages draw a failed command's output (chat.js ClaudeShellFailure).
 * Each page is sized to its width after the layout under it settles, the secondary side bar shown first, as a step
 * before may leave it, and closed while the pages are laid out (lib/editor-room.js). The theme, the layout, the side
 * bar and the tabs are put back as they were.
 */
const path = require('path');
const common = require('./t3-replies-common');
const cx = require('./cx-timeline-rows');
const { INK } = require('./claude-error-ink');
const { FAILED } = require('../helper/stand-in-turns/claude-failed-out');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { pointerAway } = require('./pointer-away');
const { sideBarAway, sideShown, widthTo } = require('./editor-room');

/* The chat view of the secondary side bar, whose focus command shows the side bar. */
const SIDE_VIEW = 'agentTower.chat.sidebarSecondary';

/* The chat's page this wide, as the panel's page in a window 1100 pixels wide with the side bar beside it. */
const WIDTH = 742;
const THEMES = Object.freeze([['Dark 2026', 'vscode-dark', 'dark'], ['Light 2026', 'vscode-light', 'light'], ['Default High Contrast', 'vscode-high-contrast', 'hc']]);
/* How far a measured size may be from the expected one. */
const SLACK = 0.5;
const call = (key) => FAILED.calls.find((c) => c.key === key);

/* In the page: each failed call's box, its lines with their sizes, held rows and error parts, its exit line and its
   foot; the colour of the error ink the panel's formulas `ink` give from the theme's error colour, the text colour and
   the quiet ink; colours [r, g, b, a] (0..255, a 0..1). */
function readFailed(ink) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = (v) => { const s = document.createElement('span'); s.style.color = v; document.body.append(s); const c = s.style.color ? getComputedStyle(s).color : ''; s.remove(); return c ? rgba(c) : null; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const E0 = 'var(--vscode-errorForeground)', G = 'var(--vscode-editor-background)';
  const boxes = [...document.querySelectorAll('#log .tool')].map((row) => {
    const cmd = (row.querySelector('.tool-in pre') || {}).textContent || '';
    const out = row.querySelector('.tool-out');
    const pre = out && out.querySelector('pre');
    if (!pre || !shown(pre)) return { cmd };
    const pc = getComputedStyle(pre);
    const lh = parseFloat(pc.lineHeight);
    const width = pre.clientWidth - parseFloat(pc.paddingLeft) - parseFloat(pc.paddingRight);
    const exit = pre.querySelector(':scope > .out-exit');
    const lines = [...pre.children].filter((s) => s.classList.contains('out-fail')).map((s) => {
      const c = getComputedStyle(s);
      const h = s.getBoundingClientRect().height;
      return { cls: s.className, text: s.textContent.replace(/\n$/, ''), h: r2(h), rows: r2(h / lh), full: Math.round(s.scrollHeight / lh), clamp: c.webkitLineClamp,
        own: s.style.getPropertyValue('--out-rows'), cut: s.scrollHeight - s.clientHeight > 1, ws: c.whiteSpace, indent: c.textIndent, color: rgba(c.color),
        red: [...s.querySelectorAll('.out-error')].map((e) => ({ text: e.textContent, color: rgba(getComputedStyle(e).color) })) };
    });
    const body = row.querySelector(':scope > .tool-body');
    const edge = body ? getComputedStyle(body) : null;
    return { cmd, failed: out.classList.contains('out-failed'), held: out.classList.contains('out-held'), lh, width: r2(width), font: parseFloat(pc.fontSize),
      maxHeight: pc.maxHeight, text: pre.textContent, color: rgba(pc.color), shell: row.classList.contains('cc-shell'),
      edge: edge && parseFloat(edge.borderTopWidth) > 0 ? rgba(edge.borderTopColor) : null,
      parting: rgba(getComputedStyle(out).borderTopColor),
      exit: exit ? { text: exit.textContent.replace(/\n$/, ''), color: rgba(getComputedStyle(exit).color) } : null, lines,
      more: shown(row.querySelector('.out-more')) ? row.querySelector('.out-more').textContent : '', open: shown(row.querySelector('.out-open')) };
  });
  return { theme: document.body.dataset.vscodeThemeId || '', classes: [...document.body.classList], width: innerWidth, boxes,
    want: probe(ink.text.replace(/\$E/g, ink.E.replace(/\$E0/g, E0)).replace(/\$G/g, G)), themeError: probe(E0), quiet: probe('var(--cc-quiet)') };
}

/* Whether colours `a` and `b` are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const near = (a, b, d = SLACK) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
const box = (v, key) => (v && v.boxes || []).find((b) => b.cmd === call(key).command) || null;
/* Whether line `l` is `n` rows high, within half a pixel, `lh` the box's line height. */
const rowsHigh = (l, n, lh) => !!l && near(l.h, n * lh);
/* How many characters a row of box `b` holds, as the panel counts them: its width less four, none past a hundred. */
const columnsOf = (b) => { const n = b.width / (b.font * 0.6) - 4; return n < 100 ? Math.max(n, 10) : Infinity; };

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root }. The secondary side bar shown first, as a step
   before this one that opens a conversation there and closes only the conversation leaves it; closed while the pages
   are WIDTH wide, and shown again after them (lib/editor-room.js); then as it was before the step. */
async function run(t) {
  const { page, call, check, until } = t;
  const sideWas = await sideShown(page);
  if (!sideWas) await call(`await vscode.commands.executeCommand("${SIDE_VIEW}.focus"); return true;`).catch(() => {});
  const left = sideWas || !!(await until(async () => (await sideShown(page)) || null, 10000, 100));
  check(left, 'the secondary side bar is shown before the pages are laid out, as a step before this one may leave it', { sideWas });
  const putSide = await sideBarAway(t);
  check(!(await sideShown(page)), 'it is closed while the pages are laid out to their width', true);
  try { await claudePage(t); } finally {
    await putSide();
    check(!left || !!(await sideShown(page)), 'and shown again after them', left);
    if (!sideWas && await sideShown(page)) {
      await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
      await until(async () => !(await sideShown(page)) || null, 10000, 100);
    }
  }
}

async function claudePage(t) {
  const { page, call: api, check, shot, until } = t;
  const themeWas = await api('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => api('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'failed-out');
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const sized = await widthTo(t, c.f, WIDTH);
    if (Math.abs(sized.width - WIDTH) > 1) console.log(`  note  claude failed out: the page laid out ${sized.width}px wide of ${WIDTH} ${JSON.stringify(sized)}`);
    await c.again();

    // FO1. The turn's six calls, each failing with its output.
    await c.send('[turn:claude-failed-out] Run the six commands.');
    const ended = await c.ended(FAILED.done);
    check(!!ended, 'the turn of six failing calls ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of six failed calls');

    for (const [name, cls, kind] of THEMES) {
      await theme(name);
      /* The page in the theme once VS Code has given it the theme's class, and each box once it is measured: the far
         line held to eight rows and Show more under the five long lines. */
      const ready = (x) => x && x.classes.includes(cls) && FAILED.calls.every((k) => box(x, k.key) && box(x, k.key).failed)
        && box(x, 'rows').more && (columnsOf(box(x, 'far')) === Infinity || box(x, 'far').lines[1].own === '8');
      const v = await until(async () => { const x = await c.f.evaluate(readFailed, INK[kind]).catch(() => null); return ready(x) ? x : null; }, 20000, 200)
        || await c.f.evaluate(readFailed, INK[kind]);
      if (!check(v.classes.includes(cls) && Math.abs(v.width - WIDTH) <= 2, `${name}: the page is drawn in the theme, about ${WIDTH} pixels wide`, { classes: v.classes, width: v.width })) continue;
      check(!!v.want && (kind !== 'dark' || !same(v.want, v.themeError)), `${name}: the panel's error ink is worked out${kind === 'dark' ? ', not the theme\'s own error colour' : ''}`,
        { want: v.want, themeError: v.themeError });
      const inked = (parts) => parts.every((p) => same(p.color, v.want));

      // FO2. A missing file's one line: not held, its closing words in the error ink.
      const missing = box(v, 'missing');
      if (check(!!missing && missing.failed && missing.lines.length === 1, `${name}: the missing file's box draws its one line`, missing)) {
        const l = missing.lines[0];
        check(!missing.held && l.clamp === 'none' && l.ws === 'pre-wrap', `${name}: a short output's line is not held and wraps`, l);
        check(l.red.length === 1 && l.red[0].text === 'No such file or directory' && inked(l.red), `${name}: "No such file or directory" is in the panel's error ink`, { red: l.red, want: v.want });
        check(same(l.color, missing.color) && !same(l.color, v.want), `${name}: the rest of the line is in the box's text colour`, { line: l.color, box: missing.color });
        check(!missing.more && !missing.open, `${name}: no Show more under it`, { more: missing.more, open: missing.open });
      }
      /* In a high contrast theme each failed command's box has the error ink for its edge, the line under its command
         keeping its own colour; in the other themes no edge is in that ink. */
      const shells = FAILED.calls.filter((k) => k.tool === 'Bash').map((k) => box(v, k.key));
      if (kind === 'hc') {
        check(shells.every((b) => !!b && same(b.edge, v.want) && !same(b.parting, v.want)), `${name}: each failed command's box has the error ink for its edge, the line under the command its own`,
          shells.map((b) => b && { edge: b.edge, parting: b.parting, want: v.want }));
      } else check(shells.every((b) => !!b && !same(b.edge, v.want)), `${name}: no failed command's box has an edge in the error ink`, shells.map((b) => b && b.edge));

      // FO3. Five long lines held to six, four, four, two and four rows, the last in the error ink, Show more under them.
      const rows = box(v, 'rows');
      if (check(!!rows && rows.failed && rows.held && rows.lines.length === 5, `${name}: the five long lines are drawn and held`, rows)) {
        const want = [6, 4, 4, 2, 4];
        check(rows.lines.every((l, i) => rowsHigh(l, want[i], rows.lh) && l.cut && l.clamp === String(want[i])),
          `${name}: they are ${want.join(', ')} rows high, each cut short (line height ${rows.lh}px)`, rows.lines.map((l) => [l.rows, l.clamp, l.cut, l.full]));
        check(rows.lines.every((l) => /hanging/.test(l.indent) && l.ws === 'pre-wrap'), `${name}: each wraps, its rows after the first set in`, rows.lines.map((l) => l.indent));
        check(rows.lines.slice(0, 4).every((l) => !l.red.length) && rows.lines[4].red.length === 1 && rows.lines[4].red[0].text === call('rows').lines[4] && inked(rows.lines[4].red),
          `${name}: the line that opens with "error:" is all in the error ink, the others in none`, rows.lines.map((l) => l.red.map((p) => [p.text.slice(0, 20), p.color])));
        check(rows.more === 'Show more' && rows.open, `${name}: Show more and Open in editor under them`, { more: rows.more, open: rows.open });
        check(rows.maxHeight === 'none', `${name}: the box is as tall as its lines`, rows.maxHeight);
      }

      // FO4. A line whose error starts past the first row is held to eight rows.
      const far = box(v, 'far');
      if (check(!!far && far.held && far.lines.length === 2, `${name}: the far error's two lines are drawn and held`, far)) {
        const cols = columnsOf(far);
        check(cols < 150, `${name}: a row of the box holds fewer than 150 characters (${cols.toFixed(1)})`, { width: far.width, font: far.font });
        check(rowsHigh(far.lines[0], 1, far.lh), `${name}: the short line is on one row`, far.lines[0]);
        const l = far.lines[1];
        check(l.own === '8' && rowsHigh(l, 8, far.lh) && l.cut, `${name}: the long line is held to eight rows`, { own: l.own, rows: l.rows, full: l.full, cut: l.cut });
        check(l.red.length === 1 && l.red[0].text === 'error:' && inked(l.red), `${name}: only its "error:" is in the error ink`, l.red);
      }

      // FO5. PowerShell's records: the exit code first in the quiet ink, the message in the error ink.
      for (const [key, parts] of [['get', [['Cannot find path \'C:\\missing-dir\' because it does not exist.']]],
        ['copy', [[call('copy').lines[0].slice('Copy-Item : '.length)], ['notes.txt\'.']]]]) {
        const b = box(v, key);
        if (!check(!!b && b.failed && b.held && b.lines.length === call(key).lines.length, `${name}: the PowerShell record of ${key} is drawn line by line`, b)) continue;
        check(!!b.exit && b.exit.text === 'Exit code 1' && same(b.exit.color, v.quiet) && !same(b.exit.color, b.color), `${name}: "Exit code 1" comes first, in the quiet ink`, { exit: b.exit, quiet: v.quiet });
        const got = b.lines.map((l) => l.red.map((p) => p.text));
        const want = call(key).lines.map((_, i) => parts[i] || []);
        check(JSON.stringify(got) === JSON.stringify(want) && b.lines.every((l) => inked(l.red)), `${name}: the message after the command's name is in the error ink, nothing else`, { got, colors: b.lines.map((l) => l.red.map((p) => p.color)) });
        check(rowsHigh(b.lines[0], key === 'copy' ? 2 : 1, b.lh), `${name}: the message line wraps onto the rows it needs`, b.lines[0]);
      }

      // FO6. git's fatal line, all in the error ink, not held.
      const git = box(v, 'git');
      check(!!git && git.failed && !git.held && git.lines.length === 1 && git.lines[0].red.length === 1 && git.lines[0].red[0].text === call('git').lines[0] && inked(git.lines[0].red),
        `${name}: git's fatal line is all in the error ink`, git);

      const opts = { features: ['claude-failed-out'], part: common.EDITOR };
      await c.f.evaluate((cmd) => {
        const row = [...document.querySelectorAll('#log .tool')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
        if (row) row.scrollIntoView({ block: 'start' });
      }, call('rows').command);
      await pointerAway(page, c.f, until);
      const look = kind === 'dark' ? 'a dark page' : kind === 'light' ? 'a white page' : 'a black page with its bright edges';
      const take = { dark: (o) => shot('claude-failed-out-01-dark', o), light: (o) => shot('claude-failed-out-03-light', o), hc: (o) => shot('claude-failed-out-04-high-contrast', o) }[kind];
      await take({ ...opts,
        expect: `A Claude Code conversation in ${name}, ${look}, its page about ${WIDTH} pixels wide. The row "Bash Run the fail-rows script" with "Exit code 1" at its right and its box: "step one: the quick brown fox…" on six rows, "step two…" and "step three…" on four each, "step four…" on two, then "error: the build stopped…" on four rows in red, each block's last row ending in "…" and its rows after the first set in by two characters; "Show more" and "Open in editor" under them. Under it "Bash Run the fail-far script": "running the checks", then a line on eight rows ending in "…" with only "error:" in red on its second row.${kind === 'hc' ? ' Each of the two boxes has a red edge, the line under its command in the bright blue of the theme\'s edges.' : ''} Not: a line running on without "…", all lines on two rows, red outside the words named${kind === 'hc' ? ', a box edged in blue' : ''}.` });
      if (kind === 'dark') {
        await c.f.evaluate((cmd) => {
          const row = [...document.querySelectorAll('#log .tool')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
          if (row) row.scrollIntoView({ block: 'start' });
        }, call('get').command);
        await shot('claude-failed-out-02-dark-powershell', { ...opts,
          expect: 'The same conversation in Dark 2026 at the PowerShell rows. Each box starts with "Exit code 1" in a dim grey, then "Get-Item : " in the text colour and "Cannot find path \'C:\\missing-dir\' because it does not exist." in red, then "At line:1 char:1", the "+ " lines and the CategoryInfo and FullyQualifiedErrorId lines in the text colour. The Copy-Item box has its message in red from "Could not find a part of the path" to the end of the next line "notes.txt\'.". The last box, "git status", has "fatal: not a git repository (or any of the parent directories): .git" all in red. Not: "Get-Item : " in red, red on the record\'s other lines.' });
      }
    }

    // FO7. Show more shows the five lines whole, none held, the last still in the error ink.
    const clicked = await c.f.evaluate((cmd) => {
      const row = [...document.querySelectorAll('#log .tool')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
      const more = row && row.querySelector('.out-more');
      if (!more || more.hidden) return false;
      row.scrollIntoView({ block: 'start' });
      more.click();
      return true;
    }, call('rows').command);
    check(clicked, 'Show more is there to click under the five long lines', clicked);
    const kind = THEMES[THEMES.length - 1][2];
    const whole = await until(async () => {
      const x = await c.f.evaluate(readFailed, INK[kind]).catch(() => null);
      const b = box(x, 'rows');
      return b && !b.held && b.lines.length === 5 ? { v: x, b } : null;
    }, 10000, 100);
    if (check(!!whole, 'Show more: the box holds none of its lines', whole && whole.b)) {
      const { v, b } = whole;
      check(b.lines.every((l) => l.clamp === 'none' && !l.cut && near(l.h, l.full * b.lh, 1)), 'Show more: every line has all its rows', b.lines.map((l) => [l.rows, l.full, l.clamp, l.cut]));
      check(b.lines[4].red.length === 1 && same(b.lines[4].red[0].color, v.want), 'Show more: the line that opens with "error:" is still in the error ink', b.lines[4].red);
      check(b.more === 'Show less', 'Show more: the same button says Show less once the whole output shows', b.more);
    }
    await pointerAway(page, c.f, until);
    await shot('claude-failed-out-05-shown', { features: ['claude-failed-out'], part: common.EDITOR,
      expect: 'The Default High Contrast conversation after Show more under the five long lines: each of them whole, wrapping onto all the rows it needs (seven each), none ending in "…", the last one in red; Show less under the box where Show more was. Not: a line cut short, the wrapped rows starting at the box\'s left edge.' });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await api('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
  await pages(t);
}

/* The calls of the turn an OpenCode or a Codex page is drawn, each failing, as that agent's program reports them: the
   missing file and the five long lines, the exit code at the output's end. */
function failingCalls(engine) {
  const out = (k) => `${call(k).lines.join('\n')}\nExit code${engine === 'opencode' ? ':' : ''} ${call(k).code}`;
  if (engine === 'codex') {
    return ['missing', 'rows'].map((k) => ({ key: k, name: 'shell', input: { command: `/bin/bash -lc '${call(k).command}'`, commandActions: [{ type: 'unknown', command: call(k).command }] },
      out: out(k), isError: true }));
  }
  return ['missing', 'rows'].map((k) => ({ key: k, name: 'bash', input: { command: call(k).command, description: call(k).description }, out: out(k), isError: false }));
}

/* The turn each page is drawn, as the view model gives it for `engine`, its times just past. */
function failingView(engine) {
  const t0 = Date.now() - 30000;
  const events = [{ type: 'ui.agent', engine }, { type: 'userMessage', text: 'Run the two commands.', at: t0 },
    { type: 'turnStart', turnId: 'fo1', at: t0, effort: 'medium' }];
  failingCalls(engine).forEach((c, i) => {
    const id = `call_fo${i}`;
    events.push({ type: 'toolCall', id, name: c.name, input: c.input, at: t0 + 2000 + i * 2000 });
    events.push({ type: 'toolResult', id, content: c.out, isError: c.isError, at: t0 + 3000 + i * 2000 });
  });
  events.push({ type: 'text', delta: 'Both commands failed.', at: t0 + 8000 }, { type: 'turnEnd', turnId: 'fo1', reason: 'endTurn', at: t0 + 9000 });
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 10000));
}

/* t: { page, call, check, shot, until, frameWith } */
async function pages(t) {
  const { page, call: api, check, shot, until, frameWith } = t;
  const themeWas = await api('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => api('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const chatTabs = () => api(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => api('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const list = [
    { engine: 'opencode', agent: 'OpenCode',
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        await api('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
        const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
        return id ? { id, done: () => closeChat(id) } : null;
      } },
    { engine: 'codex', agent: 'Codex',
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        const got = await cx.codexPage(t);
        const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
        return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(api); } } : null;
      } },
  ];
  try {
    for (const p of list) {
      await api('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `${p.agent}: a new conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
        const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        const sized = chat ? await widthTo(t, chat, WIDTH) : null;
        const vw = sized ? sized.width : 0;
        if (!check(!!chat && Math.abs(vw - WIDTH) <= 2, `${p.agent}: the page is about ${WIDTH} pixels wide`, { vw, sized })) continue;
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), failingView(p.engine));
        for (const [name, cls, kind] of [THEMES[0], THEMES[2]]) {
          await theme(name);
          if (p.engine === 'codex') {
            /* The log's command rows, the boxes of this drawing in it, and the output boxes shown with their text, how
               high each may grow (in rem) and whether it runs on past its height and is scrolled to its end. */
            const readCodex = () => {
              const outs = [...document.querySelectorAll('#log .tool-out pre')].filter((e) => e.getClientRects().length > 0);
              const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
              return { classes: [...document.body.classList], rows: document.querySelectorAll('#log .tool').length,
                drawn: document.querySelectorAll('#log .out-failed, #log .out-held, #log .out-fail, #log .out-error').length,
                outs: outs.map((e) => ({ text: e.textContent.slice(0, 80), kids: e.children.length, lines: e.querySelectorAll(':scope > .fail-line').length,
                  maxRem: (parseFloat(getComputedStyle(e).maxHeight) || Infinity) / rem, over: e.scrollHeight > e.clientHeight + 4,
                  atEnd: e.scrollHeight - e.clientHeight - e.scrollTop <= 4 })) };
            };
            const x = await until(async () => { const r = await chat.evaluate(readCodex).catch(() => null); return r && r.classes.includes(cls) && r.rows >= 2 ? r : null; }, 20000, 200)
              || await chat.evaluate(readCodex).catch(() => null);
            check(!!x && x.classes.includes(cls) && x.rows >= 2 && x.drawn === 0 && x.outs.every((o) => o.kids > 0 && o.kids === o.lines),
              `${p.agent}, ${name}: the page keeps its own box, none of the Claude Code page's held or failed parts, the output a line at a time as the other pages draw a failed command's`, x);
            /* As on Codex's page, a command's output stays in a box at most 9rem high once it has ended, at its last
               line: the error a failed command ends with is in sight. */
            check(!!x && x.outs.length >= 1 && x.outs.some((o) => o.over) && x.outs.every((o) => o.maxRem <= 9.05 && (!o.over || o.atEnd)),
              `${p.agent}, ${name}: each output box is at most 9rem high, one running on past it, and each that does is at its last line`, x && x.outs);
            if (kind === 'dark') {
              await pointerAway(page, chat, until);
              await shot('claude-failed-out-07-codex', { features: ['claude-failed-out'], part: common.EDITOR,
                expect: `A Codex conversation in Dark 2026, its page about ${WIDTH} pixels wide, with the two failed commands in Codex's own boxes, each with Exit code at the right of its row; their output drawn a line at a time in the red of a failed command's lines, as the other pages draw it, each box at most 9rem high showing its last lines, the longer one's line starting "error:" in sight near its top edge, which fades. Not: lines cut short with "…", "Show more" under a box, a box showing its first lines with the error below them out of sight.` });
            }
            continue;
          }
          const v = await until(async () => {
            const x = await chat.evaluate(readFailed, INK[kind]).catch(() => null);
            const rows = x && x.boxes.find((b) => b.cmd.includes(call('rows').command));
            return x && x.classes.includes(cls) && rows && rows.more ? x : null;
          }, 20000, 200) || await chat.evaluate(readFailed, INK[kind]).catch(() => null);
          const find = (k) => (v && v.boxes || []).find((b) => (b.cmd || '').includes(call(k).command)) || null;
          const missing = find('missing');
          const rows = find('rows');
          if (!check(!!v && v.classes.includes(cls) && !!missing && !!rows, `${p.agent}, ${name}: the two failed commands' boxes are drawn`, v && v.boxes.map((b) => b.cmd))) continue;
          {
            const want = [6, 4, 4, 2, 4];
            check(rows.held && rows.lines.length === 5 && rows.lines.every((l, i) => rowsHigh(l, want[i], rows.lh) && l.cut),
              `${p.agent}, ${name}: the five long lines are held to ${want.join(', ')} rows, each cut short`, rows.lines.map((l) => [l.rows, l.clamp, l.cut]));
            check(rows.lines[4].red.length === 1 && same(rows.lines[4].red[0].color, v.want) && rows.more === 'Show more' && rows.open,
              `${p.agent}, ${name}: the "error:" line is in the error ink, Show more and Open in editor under the box`, { red: rows.lines[4].red, want: v.want, more: rows.more, open: rows.open });
            check(!missing.held && missing.lines.length === 1 && missing.lines[0].red.length === 1 && missing.lines[0].red[0].text === 'No such file or directory' && same(missing.lines[0].red[0].color, v.want),
              `${p.agent}, ${name}: the missing file's line is not held, "No such file or directory" in the error ink`, missing.lines);
            check(!rows.lines.some((l) => /^Exit code/.test(l.text)) && !rows.exit, `${p.agent}, ${name}: the exit code at the output's end is not one of its lines`, rows.lines.map((l) => l.text.slice(0, 20)));
            if (kind === 'hc') check(same(rows.edge, v.want) && same(missing.edge, v.want), `${p.agent}, ${name}: each failed command's box has the error ink for its edge`, { rows: rows.edge, missing: missing.edge, want: v.want });
          }
          if (kind === 'dark') {
            await chat.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = 0; }).catch(() => {});
            await pointerAway(page, chat, until);
            await shot('claude-failed-out-06-opencode', { features: ['claude-failed-out'], part: common.EDITOR,
              expect: `An OpenCode conversation in Dark 2026, its page about ${WIDTH} pixels wide. The row "bash List a missing path" with its exit code at the right: its box has "ls: cannot access missing-dir: " and then "No such file or directory" in red. Under it "bash Run the fail-rows script": "step one…" on six rows, "step two…" and "step three…" on four, "step four…" on two, "error: the build stopped…" on four rows in red, each ending in "…", "Show more" and "Open in editor" under them. Not: an "Exit code: 1" line in the box, the lines wrapping whole, red outside those words.` });
          }
        }
      } finally {
        await opened.done();
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await api('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  }
}

module.exports = { run, pages, readFailed, failingView };
