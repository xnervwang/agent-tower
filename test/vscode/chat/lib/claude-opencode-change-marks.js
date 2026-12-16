// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The counts and marks of an OpenCode page's call rows as the Claude Code panel's new look writes them, for
 * test/vscode/chat/run.js, in Dark Modern and Light Modern: an edit's row counts "+1 −1" with a minus sign (U+2212),
 * a large one "+1,204 −31" with its thousands grouped, a new file's "+3", and a removed line of a row is marked with
 * the minus sign; the counts in the page's green and red (--cc-added-text, --cc-removed-text, as the theme resolves
 * them), at 12/13 of the chat's text within half a pixel. No row writes a hyphen for a line removed. The conversation
 * is a new one of the run's OpenCode, with a made-up turn posted to its page the way the extension posts one. The
 * theme is put back as it was.
 */
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));

const EDITOR = '#workbench\\.parts\\.editor';
const MINUS = '−';
const lines = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`).join('\n');
/* The rows of the turn: what each changes, the text of a line it adds, and the counts it should show. */
const ROWS = Object.freeze([
  { file: 'limits.js', name: 'edit', input: { filePath: '/work/app/limits.js', oldString: 'const LIMIT = 10;', newString: 'const LIMIT = 12;' },
    has: 'const LIMIT = 12;', counts: `+1 ${MINUS}1`, add: '+1', del: `${MINUS}1` },
  { file: 'total.js', name: 'write', input: { filePath: '/work/app/total.js', content: 'const a = 1;\nconst b = 2;\nmodule.exports = a + b;\n' },
    has: 'module.exports = a + b;', counts: '+3', add: '+3', del: null },
  { file: 'table.js', name: 'edit', input: { filePath: '/work/app/table.js', oldString: lines(31, 'old row'), newString: lines(1204, 'new row') },
    has: 'new row 1', counts: `+1,204 ${MINUS}31`, add: '+1,204', del: `${MINUS}31` },
]);

/* The view of an OpenCode conversation with one turn that makes the calls of ROWS. */
function viewOf(now) {
  const at = (s) => now - 60000 + s * 1000;
  const events = [
    { type: 'userMessage', text: 'Raise the limit, add the total and fill the table.', at: at(1) },
    { type: 'turnStart', turnId: 'cm1', at: at(1) },
    ...ROWS.flatMap((r, i) => [
      { type: 'toolCall', id: `cm-call-${i + 1}`, name: r.name, input: r.input, at: at(2 + i * 2) },
      { type: 'toolResult', id: `cm-call-${i + 1}`, content: 'Done.', at: at(3 + i * 2) },
    ]),
    { type: 'text', delta: 'The limit is 12, the total is written and the table is filled.', at: at(9) },
    { type: 'turnEnd', turnId: 'cm1', reason: 'endTurn', at: at(10) },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* In the page: for each row of `rows` (the text of a line it adds), its counts and the marks of its lines; each colour
   [r, g, b, a] (0..255, a 0..1), and the colours the theme gives --cc-added-text and --cc-removed-text there. */
function readRows(rows) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const body = document.body;
  const text = parseFloat(getComputedStyle(body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const part = (e) => { if (!e) return null; const c = getComputedStyle(e); return { text: e.textContent, color: rgba(c.color), size: parseFloat(c.fontSize) }; };
  const out = rows.map((has) => {
    const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && [...d.querySelectorAll('.diff-text')].some((t) => t.textContent === has));
    if (!diff) return null;
    const tool = diff.closest('.tool');
    const state = tool.querySelector('.tool-state');
    const probe = (v) => { const p = document.createElement('span'); p.style.color = `var(${v})`; tool.append(p); const c = rgba(getComputedStyle(p).color); p.remove(); return c; };
    const signs = [...diff.querySelectorAll('.d-add .diff-sign, .d-del .diff-sign')].map((s) => ({ k: s.closest('.d-add') ? 'add' : 'del', t: s.textContent }));
    return { counts: state && { ...part(state), add: part(state.querySelector('.n-add')), del: part(state.querySelector('.n-del')) },
      signs, green: probe('--cc-added-text'), red: probe('--cc-removed-text') };
  });
  return { rows: out, agent: body.dataset.agent || '', theme: body.dataset.vscodeThemeId || '', text,
    kind: body.classList.contains('vscode-high-contrast') ? 'hc' : body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* Whether colours `a` and `b` are the same within one of a channel and .01 of alpha. */
function same(a, b) {
  return !!a && !!b && a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { call } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  try {
    await steps(t, setTheme);
  } finally {
    await setTheme(themeWas).catch(() => {});
  }
}

async function steps(t, setTheme) {
  const { page, call, check, shot, until, frameWith } = t;
  const themes = await call(`const all = vscode.extensions.all.flatMap((x) => (x.packageJSON.contributes && x.packageJSON.contributes.themes) || []);
    const pick = (ui, re) => { const x = all.find((y) => y.uiTheme === ui && re.test(y.path || "")); return x ? (x.id || x.label) : null; };
    return { dark: pick("vs-dark", /dark_modern/), light: pick("vs", /light_modern/) };`);
  if (!check(!!themes && !!themes.dark && !!themes.light, 'VS Code has its Dark Modern and Light Modern themes to pick', themes)) return;

  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => (await activeId()) || null, 30000);
  if (!check(!!id, 'a new OpenCode conversation opens in a tab')) return;
  const chat = await frameWith(page, '#input', 30000, id);
  if (!check(!!chat, 'its page loads')) return;
  try {
    await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now()));
    const has = ROWS.map((r) => r.has);
    const drawn = await until(async () => { const x = await chat.evaluate(readRows, has); return x.rows.every((r) => r && r.counts) ? x : null; }, 15000, 300);
    if (!check(!!drawn && drawn.agent === 'OpenCode', 'the OpenCode page draws the three rows of the turn, each with its counts', drawn)) return;

    for (const kind of ['dark', 'light']) {
      await setTheme(themes[kind]);
      const x = await until(async () => { const y = await chat.evaluate(readRows, has); return y.kind === kind && y.theme === themes[kind] && y.rows.every((r) => r && r.counts) ? y : null; }, 20000, 300);
      if (!check(!!x, `the page follows ${kind === 'dark' ? 'Dark Modern' : 'Light Modern'}`, x)) continue;
      const size = x.text * 12 / 13;
      ROWS.forEach((r, i) => {
        const row = x.rows[i];
        const c = row.counts;
        check(c.text === r.counts && !!c.add && c.add.text === r.add && (r.del ? !!c.del && c.del.text === r.del : !c.del),
          `in ${kind} the row of ${r.file} counts "${r.counts}"${r.del ? ', its lines removed after a minus sign' : ''}`, c);
        check(!!c.add && same(c.add.color, row.green) && (!r.del || (!!c.del && same(c.del.color, row.red))),
          `in ${kind} the row of ${r.file} writes its counts in the page's green${r.del ? ' and red' : ''}`, { add: c.add && c.add.color, del: c.del && c.del.color, want: [row.green, row.red] });
        check(Math.abs(c.size - size) <= 0.5 && !!c.add && Math.abs(c.add.size - size) <= 0.5 && (!c.del || Math.abs(c.del.size - size) <= 0.5),
          `in ${kind} the row of ${r.file} writes its counts at 12/13 of the chat's text, ${size.toFixed(2)}px`, { size: c.size, add: c.add && c.add.size, del: c.del && c.del.size, want: size });
        /* A new file's row draws the file whole, its marks hidden (claude-whole-file.css); it has no line removed. */
        const dels = row.signs.filter((s) => s.k === 'del');
        if (r.del) {
          check(row.signs.some((s) => s.k === 'add' && s.t === '+') && dels.length > 0 && dels.every((s) => s.t === MINUS),
            `in ${kind} the row of ${r.file} marks a line removed with the minus sign, one added with +`, row.signs.slice(0, 6));
        } else check(!dels.length, `in ${kind} the row of ${r.file} has no line removed`, row.signs.slice(0, 6));
      });
      check(x.rows.every((row) => !row.counts.text.includes('-') && row.signs.every((s) => s.t !== '-')), `in ${kind} no row writes a hyphen for a line removed`, x.rows.map((row) => row.counts.text));
      await chat.evaluate((h) => { const d = [...document.querySelectorAll('#log .tool .tool-diff')].find((e) => !e.hidden && e.textContent.includes(h)); if (d) d.closest('.tool').scrollIntoView({ block: 'center' }); }, ROWS[0].has);
      if (kind === 'dark') {
        await shot('opencode-change-marks-01-dark', { features: ['claude-opencode-change-marks'], part: EDITOR,
          expect: 'An OpenCode conversation in Dark Modern: the Edit row of limits.js open, "+1 −1" at its right end in green and red, the minus a long minus sign; its removed line "const LIMIT = 10;" marked with a minus sign as long as the +, the added "const LIMIT = 12;" with a +; under it the Write row of total.js with "+3" at its right end, then the Edit row of table.js with "+1,204 −31" and its removed lines "old row 1", "old row 2"… each after a long minus sign. Not: "+1 -1" with a short hyphen, a short hyphen before the removed line, or "3 lines".' });
      } else {
        await shot('opencode-change-marks-02-light', { features: ['claude-opencode-change-marks'], part: EDITOR,
          expect: 'The same OpenCode conversation in Light Modern: "+1 −1" at the right end of the Edit row of limits.js in a dark green and a dark red, its removed line marked with a long minus sign; the Write row of total.js counting "+3", the Edit row of table.js "+1,204 −31". Not: a short hyphen in the counts or before the removed line, light-coloured counts, or "3 lines".' });
      }
    }
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  }
}

module.exports = { run, viewOf, readRows, ROWS };
