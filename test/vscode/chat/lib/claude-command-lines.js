// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Shell commands of several lines folded by their lines in their boxes on a Claude Code page, as the Claude Code panel's
 * new look folds them (chat/media/claude-command-fold.js), for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-command-lines.js, on the background profile of lib/t7-bg-kit.js). In Dark Modern,
 * Light Modern and Default High Contrast: twelve echo lines show their first three, with no scroll bar, and 3px under
 * them a row in the quiet ink and the chat's text at .85 of its size, "9 more lines" where the words start and Open in
 * editor underlined at the right, in a high contrast theme in the text's colour; a script written with a
 * here-document and run shows its first three lines, then a row with "9 more lines", a line across the box in the
 * page's hairline and Open in editor, then the python3 line that runs it with a quiet "$" before it, and no row under
 * the box; three lines, one of them long, show two rows of the
 * long one with Show more under them; two hundred lines show three and count 197. In Dark Modern: the count of the
 * twelve shows them all under Show less, which keeps the focus, and Show less folds them, the focus back on the count;
 * the count of the two hundred shows forty more and still counts the others, with Show less after it; the count in
 * the script shows its lines, the row between them goes and Show less is under the box; Show more on the long line
 * shows all its rows; Open in editor opens the script alone in an editor tab labelled Command. On an OpenCode page, from a
 * turn posted to it: the commands are drawn as on a Claude Code page, the twelve lines and the script fold the same
 * way, and the count of the twelve lines shows them under Show less.
 * The theme is put back.
 */
const path = require('path');
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { frameWith } = require('./window');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { LINES } = require('../helper/stand-in-turns/claude-command-lines');
const SP = require('./screen-px');

const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']]);
const KEYS = Object.freeze(['twelve', 'script', 'wide', 'many']);
/* How far a measured size may be from the expected one. */
const SLACK = 0.5;
const near = (a, b, d = SLACK) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
/* The size of one screen pixel in page pixels: when the window is zoomed out, an edge is drawn on whole screen pixels
   (screen-px.js). */
let PX = 1;

/* In the page: each shell call's box by the words of its row, its rows, the row between them and the row under them;
   the theme and the inks resolved. */
function read({ names, firsts }) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { const b = e.getBoundingClientRect(); return { top: r2(b.top), bottom: r2(b.bottom), left: r2(b.left), right: r2(b.right), h: r2(b.height) }; };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const ink = (v) => {
    const p = document.createElement('span');
    p.style.color = v;
    document.body.append(p);
    const got = getComputedStyle(p).color;
    p.remove();
    return got;
  };
  const btn = (b) => (shown(b) ? { ...box(b), text: b.textContent, color: getComputedStyle(b).color, size: parseFloat(getComputedStyle(b).fontSize),
    deco: getComputedStyle(b).textDecorationLine, decoColor: getComputedStyle(b).textDecorationColor, focused: document.activeElement === b } : null);
  const bar = (e) => (shown(e) ? { ...box(e), padLeft: parseFloat(getComputedStyle(e).paddingLeft), padRight: parseFloat(getComputedStyle(e).paddingRight),
    words: [...e.children].filter(shown).map((b) => b.textContent), color: getComputedStyle(e).color, line: getComputedStyle(e, '::after').borderTopColor,
    lineBox: getComputedStyle(e, '::after').borderTopWidth,
    more: btn(e.querySelector('.cmd-more:not(.cmd-less)')), less: btn(e.querySelector('.cmd-less')), open: btn(e.querySelector('.cmd-open')) } : null);
  const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const rows = {};
  for (const t of document.querySelectorAll('#log .tool.cc-shell')) {
    const pre = t.querySelector('.tool-in pre');
    if (!pre) continue;
    const said = ((t.querySelector('.tool-summary') || {}).textContent || '').trim();
    const first = ((pre.querySelector(':scope > .cmd-row') || pre).textContent || '').split('\n')[0];
    const words = names.includes(said) ? said : (Object.entries(firsts).find(([line]) => first === line) || [])[1];
    if (!words) continue;
    const c = getComputedStyle(pre);
    const line = parseFloat(c.lineHeight);
    const all = [...pre.querySelectorAll(':scope > .cmd-row')];
    rows[words] = {
      lines: t.querySelector('.tool-in').classList.contains('cmd-lines'),
      pre: { ...box(pre), line, pad: [parseFloat(c.paddingTop), parseFloat(c.paddingBottom), parseFloat(c.paddingLeft)], overflowY: c.overflowY,
        scrolls: pre.scrollHeight - pre.clientHeight > 1 && c.overflowY !== 'hidden', sign: getComputedStyle(pre, '::before').content,
        signTop: parseFloat(getComputedStyle(pre, '::before').top),
        signLeft: r2(pre.getBoundingClientRect().left + 4) },
      count: all.length,
      shown: all.filter(shown).map((r) => ({ ...box(r), text: r.textContent, clamp: getComputedStyle(r).webkitLineClamp, starts: r.dataset.starts !== undefined,
        mark: getComputedStyle(r, '::before').content, full: Math.round(r.scrollHeight / line) })),
      mid: bar(pre.querySelector(':scope > .cmd-mid')),
      foot: bar(t.querySelector('.tool-in > .cmd-foot')),
    };
  }
  const t = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return {
    theme: t === 'high-contrast' ? 'hc' : t, chat, rows, quiet: ink('var(--cc-quiet)'), primary: ink('var(--cc-primary)'), hairline: ink('var(--at-hairline)'),
    underline: (() => {
      const p = document.createElement('span');
      p.style.cssText = 'color:var(--cc-quiet);text-decoration-color:color-mix(in srgb, currentColor 75%, transparent)';
      document.body.append(p);
      const got = getComputedStyle(p).textDecorationColor;
      p.remove();
      return got;
    })(),
  };
}

/* The view of an OpenCode conversation with one turn that runs the twelve lines and the script with its bash tool. */
function openCodeView(now) {
  const at = (s) => now - 60000 + s * 1000;
  const events = [
    { type: 'userMessage', text: 'Run the two commands.', at: at(1) },
    { type: 'turnStart', turnId: 'cl1', at: at(1) },
    ...['twelve', 'script'].flatMap((k, i) => [
      { type: 'toolCall', id: `cl-call-${i + 1}`, name: 'bash', input: { command: LINES[k].command, description: LINES[k].description }, at: at(2 + i * 2) },
      { type: 'toolResult', id: `cl-call-${i + 1}`, content: LINES.printed, at: at(3 + i * 2) },
    ]),
    { type: 'text', delta: LINES.done, at: at(7) },
    { type: 'turnEnd', turnId: 'cl1', reason: 'endTurn', at: at(8) },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const c = await kit.conversation(t, 'command-lines');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const names = KEYS.map((k) => LINES[k].description);
  const firsts = Object.fromEntries(KEYS.map((k) => [LINES[k].command.split('\n')[0], LINES[k].description]));
  let frame = c.f;
  const now = () => frame.evaluate(read, { names, firsts });
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 100);
  const all = (r) => names.every((n) => !!r.rows[n] && r.rows[n].lines);
  const row = (key) => (r) => r.rows[LINES[key].description];
  const into = (key) => frame.evaluate((w) => { const x = [...document.querySelectorAll('#log .tool.cc-shell')].find((e) => ((e.querySelector('.tool-summary') || {}).textContent || '').trim() === w); if (x) x.scrollIntoView({ block: 'center' }); }, LINES[key].description);
  const press = (key, sel) => frame.evaluate(({ words, first, sel: s }) => {
    const x = [...document.querySelectorAll('#log .tool.cc-shell')].find((e) => ((e.querySelector('.tool-summary') || {}).textContent || '').trim() === words
      || ((e.querySelector('.tool-in pre > .cmd-row') || {}).textContent || '') === first);
    const b = x && x.querySelector(s);
    if (!b) return false;
    b.scrollIntoView({ block: 'center' });
    b.click();
    return true;
  }, { words: LINES[key].description, first: LINES[key].command.split('\n')[0], sel });
  const FOOT = '.tool-in > .cmd-foot';
  const MID = '.tool-in pre > .cmd-mid';
  const text = (key) => LINES[key].command.split('\n');
  try {
    check(await c.send('[turn:claude-command-lines] Run the four commands.'), 'the message goes to the stand-in program', await c.state());
    const ended = await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && s.log.includes(LINES.done) ? s : null; }, 60000, 300);
    check(!!ended, 'the turn of the four commands ends', ended || await c.state());
    check(!!ended && !ended.broken.length && !ended.errors.length, 'the page drew it all and logged no error', ended && { broken: ended.broken, errors: ended.errors });

    for (const [tag, name] of THEMES) {
      await theme(name);
      await pointerAway(page, c.f, until);
      const v = await when((r) => r.theme === tag && all(r) && !!row('twelve')(r).foot && !!row('script')(r).mid, 30000) || await now();
      if (!check(v.theme === tag && all(v), `${tag}: the page is drawn in the theme with the four commands folded by their lines`, { theme: v.theme, rows: Object.keys(v.rows) })) continue;
      const quietRow = (what, bar) => {
        check(near(bar.more.size, 0.85 * v.chat) && near(bar.open.size, 0.85 * v.chat), `${what}: its words in the chat's text at .85 of its size`, { more: bar.more.size, open: bar.open.size, chat: v.chat });
        check(bar.more.color === v.quiet && bar.open.color === (tag === 'hc' ? v.primary : v.quiet), `${what}: in the quiet ink, ${v.quiet}, Open in editor in a high contrast theme in the text's colour`, { more: bar.more.color, open: bar.open.color, primary: v.primary });
        check(bar.open.deco === 'underline' && (tag === 'hc' ? bar.open.decoColor === bar.open.color : bar.open.decoColor === v.underline),
          `${what}: Open in editor underlined in ${tag === 'hc' ? 'its whole ink' : '75% of its ink'}`, { open: bar.open, underline: v.underline });
      };

      const tw = row('twelve')(v);
      check(tw.count === 12 && tw.shown.map((x) => x.text).join('|') === text('twelve').slice(0, 3).join('|'), `${tag}: the twelve lines show their first three, each a block of its own`, tw.shown.map((x) => x.text));
      check(!tw.pre.scrolls && tw.pre.overflowY === 'hidden', `${tag}: no scroll bar in the box`, tw.pre);
      check(near(tw.pre.h, 3 * tw.pre.line + tw.pre.pad[0] + tw.pre.pad[1]), `${tag}: the box is three of its lines tall`, tw.pre);
      check(/\$/.test(tw.pre.sign) && near(tw.pre.signTop, tw.pre.pad[0]), `${tag}: the box's "$ " is before the first line, level with it`, { sign: tw.pre.sign, top: tw.pre.signTop, pad: tw.pre.pad });
      if (check(!!tw.foot && tw.foot.words.join('|') === '9 more lines|Open in editor', `${tag}: under them "9 more lines" and Open in editor`, tw.foot)) {
        check(near(tw.foot.top, tw.pre.bottom - tw.pre.pad[1] + 3), `${tag}: the row starts 3px under the last line shown`, { foot: tw.foot.top, pre: tw.pre });
        check(near(tw.foot.more.left + 8, tw.pre.left + tw.pre.pad[2]), `${tag}: the count where the lines' words start`, { more: tw.foot.more, pre: tw.pre });
        check(near(tw.foot.open.right, tw.foot.right - tw.foot.padRight), `${tag}: Open in editor at the box's right`, tw.foot);
        quietRow(`${tag}: the row under the twelve lines`, tw.foot);
      }

      const sc = row('script')(v);
      const st = text('script');
      check(sc.shown.map((x) => x.text).join('|') === [...st.slice(0, 3), st[12]].join('|'), `${tag}: the script shows its first three lines and the python3 line that runs it`, sc.shown.map((x) => x.text));
      if (check(!!sc.mid && sc.mid.words.join('|') === '9 more lines|Open in editor', `${tag}: between them a row with "9 more lines" and Open in editor`, sc.mid)) {
        check(near(sc.mid.top, sc.shown[2].bottom + 1) && near(sc.shown[3].top, sc.mid.bottom + 2), `${tag}: the row 1px under the third line and 2px over the python3 line`, { mid: sc.mid, rows: sc.shown });
        check(sc.mid.line === v.hairline && SP.isEdge(sc.mid.lineBox, 1, PX), `${tag}: a line across the row in the page's hairline colour, ${v.hairline}`, { line: sc.mid.line, width: sc.mid.lineBox });
        check(near(sc.mid.more.left + 8, sc.pre.left + sc.pre.pad[2]), `${tag}: its count where the lines' words start`, { more: sc.mid.more, pre: sc.pre });
        check(near(sc.mid.open.right, sc.shown[0].right), `${tag}: its Open in editor at the box's right`, { open: sc.mid.open, row: sc.shown[0] });
        quietRow(`${tag}: the row between the script's lines`, sc.mid);
      }
      check(sc.shown[3].starts && /\$/.test(sc.shown[3].mark), `${tag}: the python3 line starts a statement, with a "$" before it`, sc.shown[3]);
      check(!sc.foot, `${tag}: no row under the script's box while lines are hidden between`, sc.foot);

      const wi = row('wide')(v);
      check(wi.shown.length === 3 && wi.shown[1].clamp === '2' && wi.shown[1].full > 3 && near(wi.shown[1].h, 2 * wi.pre.line), `${tag}: the long line shows two of its rows`, wi.shown);
      check(!!wi.foot && wi.foot.words.join('|') === 'Show more|Open in editor', `${tag}: under the three lines Show more and Open in editor`, wi.foot);

      const ma = row('many')(v);
      check(ma.count === 200 && ma.shown.length === 3 && !!ma.foot && ma.foot.words.join('|') === '197 more lines|Open in editor', `${tag}: two hundred lines show three and count the 197 others`, { count: ma.count, shown: ma.shown.length, foot: ma.foot });

      if (tag === 'dark') {
        await into('script');
        await shot('claude-command-lines-01-dark', { features: ['claude-command-lines'], part: kit.EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern. The box of "Bash Write and run a script" shows "$ cat > /tmp/check.py << \'EOF\'", "print(\'check 1\')", "print(\'check 2\')", then a row in small grey words "9 more lines" with a small down arrow, a faint line across the box and "Open in editor" underlined at the right, then "$ python3 /tmp/check.py". Over it the box of "Print twelve lines" shows echo line-1 to line-3 and under them "9 more lines" and "Open in editor". Not: a scroll bar in a box, print(\'check 3\') to print(\'check 10\'), the EOF line, a row under the script\'s box.' });
      } else if (tag === 'light') {
        await into('twelve');
        await shot('claude-command-lines-02-light', { features: ['claude-command-lines'], part: kit.EDITOR,
          expect: 'The same conversation in Light Modern: "Print twelve lines" shows echo line-1 to echo line-3 with "9 more lines" and "Open in editor" under them in grey; "Print a long line" shows three lines, the long one cut to two rows ending in "…", "Show more" under them. Not: a scroll bar, echo line-4.' });
      } else {
        await into('script');
        await shot('claude-command-lines-03-high-contrast', { features: ['claude-command-lines'], part: kit.EDITOR,
          expect: 'Default High Contrast: the script\'s box with its first three lines, the row "9 more lines" with a line across the box in the contrast border\'s colour and "Open in editor" underlined, and "$ python3 /tmp/check.py" under it. Not: the lines print(\'check 3\') to print(\'check 10\').' });
      }
    }

    // In Dark Modern: the counts, Show less, Show more on a long line and Open in editor.
    await theme(THEMES[0][1]);
    await when((r) => r.theme === 'dark' && all(r), 30000);
    check(await press('twelve', `${FOOT} .cmd-more:not(.cmd-less)`), 'the count of the twelve lines is pressed');
    const tw = await when((r) => { const x = row('twelve')(r); return !!x && x.shown.length === 12 && !!x.foot && !!x.foot.less; });
    const t1 = tw && row('twelve')(tw);
    check(!!t1 && near(t1.pre.h, 12 * t1.pre.line + t1.pre.pad[0] + t1.pre.pad[1]) && !t1.pre.scrolls, 'all twelve show, the box as tall as them', t1 && t1.pre);
    check(!!t1 && t1.foot.words.join('|') === 'Show less|Open in editor' && t1.foot.less.focused, 'Show less and Open in editor under them, Show less with the focus', t1 && t1.foot);
    check(await press('twelve', `${FOOT} .cmd-less`), 'Show less is pressed');
    const tb = await when((r) => { const x = row('twelve')(r); return !!x && x.shown.length === 3 && !!x.foot && !!x.foot.more; });
    check(!!tb && row('twelve')(tb).foot.more.focused && row('twelve')(tb).foot.more.text === '9 more lines', 'they fold to three again, the count back with the focus', tb && row('twelve')(tb).foot);

    check(await press('many', `${FOOT} .cmd-more:not(.cmd-less)`), 'the count of the two hundred lines is pressed');
    const mo = await when((r) => { const x = row('many')(r); return !!x && x.shown.length > 3; });
    const m1 = mo && row('many')(mo);
    check(!!m1 && m1.shown.length === 43 && m1.foot.words.join('|') === '157 more lines|Show less|Open in editor' && m1.foot.more.focused,
      'forty more show, the count says 157 and keeps the focus, Show less after it', m1 && { shown: m1.shown.length, foot: m1.foot });
    await shot('claude-command-lines-04-dark-open', { features: ['claude-command-lines'], part: kit.EDITOR,
      expect: 'Dark Modern: the box of "Print two hundred lines" shows echo row-1 down to echo row-43, each on a line of its own, and under them "157 more lines" with a down arrow, "Show less" with an up arrow, and "Open in editor" underlined at the right. Not: echo row-44, a scroll bar in the box.' });
    check(await press('many', `${FOOT} .cmd-less`), 'Show less is pressed on the two hundred');
    check(!!await when((r) => { const x = row('many')(r); return !!x && x.shown.length === 3; }), 'they fold to three again');

    check(await press('script', `${MID} .cmd-more:not(.cmd-less)`), 'the count between the script\'s lines is pressed');
    const so = await when((r) => { const x = row('script')(r); return !!x && x.shown.length === 13; });
    const s1 = so && row('script')(so);
    check(!!s1 && !s1.mid && !!s1.foot && s1.foot.words.join('|') === 'Show less|Open in editor' && s1.foot.less.focused,
      'all its lines show, the row between them goes, Show less under the box with the focus', s1 && { mid: s1.mid, foot: s1.foot });
    check(await press('script', `${FOOT} .cmd-less`), 'Show less is pressed under the script');
    const sb = await when((r) => { const x = row('script')(r); return !!x && x.shown.length === 4 && !!x.mid; });
    check(!!sb && row('script')(sb).mid.more.focused && !row('script')(sb).foot, 'the script folds again, the focus on its count between the lines', sb && row('script')(sb));

    check(await press('wide', `${FOOT} .cmd-more:not(.cmd-less)`), 'Show more is pressed under the long line');
    const wo = await when((r) => { const x = row('wide')(r); return !!x && x.shown.length === 3 && x.shown[1].clamp === '99999'; });
    const w1 = wo && row('wide')(wo);
    check(!!w1 && near(w1.shown[1].h, w1.shown[1].full * w1.pre.line) && w1.foot.words.join('|') === 'Show less|Open in editor', 'the long line shows all its rows, Show less under it', w1 && { row: w1.shown[1], foot: w1.foot });
    await press('wide', `${FOOT} .cmd-less`);

    // The script alone in a tab labelled Command, as the Claude Code panel's new look labels a folded command's tab
    // (src/host/open-content.js LABELS); tabs an earlier step left open are closed first.
    await call('for (const g of vscode.window.tabGroups.all) for (const x of g.tabs) if (x.input && x.input.uri && x.input.uri.scheme === "agent-tower-content") await vscode.window.tabGroups.close(x); return true;').catch(() => {});
    check(await press('script', `${MID} .cmd-open`), 'Open in editor between the script\'s lines is pressed');
    const tab = await until(() => call(`const e = vscode.window.activeTextEditor;
      const t = vscode.window.tabGroups.activeTabGroup.activeTab;
      return e && e.document.uri.scheme === "agent-tower-content" && t ? { label: t.label.trimEnd(), text: e.document.getText() } : null;`), 15000, 200);
    check(!!tab && tab.label === 'Command' && tab.text === LINES.script.command, 'it opens the script alone in an editor tab labelled Command', tab && { label: tab.label, text: tab.text.slice(0, 80) });
    if (tab) await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;');

    // On an OpenCode page, from a turn posted to it: the same folds.
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    const was = await activeId();
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => { const x = await activeId(); return x && x !== was ? x : null; }, 30000);
    const oc = id && await frameWith(page, '#input', 30000, id);
    if (check(!!oc, 'a new OpenCode conversation opens in a tab', { id })) {
      try {
        frame = oc;
        await oc.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), openCodeView(Date.now()));
        const o = await when((r) => !!row('twelve')(r) && !!row('script')(r) && !!row('twelve')(r).foot && !!row('script')(r).mid, 20000) || await now();
        const ot = row('twelve')(o);
        const os = row('script')(o);
        check(await oc.evaluate(() => document.body.dataset.agent) === 'OpenCode', 'the page is an OpenCode page');
        /* Its commands go through the Claude Code page's code (claude-shell-words.js), which sets data-words on each box it writes. */
        const painted = await oc.evaluate(() => [...document.querySelectorAll('#log .tool.cc-shell .tool-in pre')].map((p) => p.dataset.words !== undefined));
        check(painted.length >= 2 && painted.every(Boolean), 'OpenCode: each command is drawn as on a Claude Code page, its hyphenated words kept on one row', painted);
        check(!!ot && ot.lines && ot.shown.map((x) => x.text).join('|') === text('twelve').slice(0, 3).join('|') && !!ot.foot && ot.foot.words.join('|') === '9 more lines|Open in editor',
          'OpenCode: the twelve lines show their first three, "9 more lines" and Open in editor under them', ot && { shown: ot.shown.map((x) => x.text), foot: ot.foot });
        check(!!os && os.shown.map((x) => x.text).join('|') === [...text('script').slice(0, 3), text('script')[12]].join('|') && !!os.mid && os.mid.words.join('|') === '9 more lines|Open in editor' && os.shown[3].starts,
          'OpenCode: the script shows its first three lines, the count between them and the python3 line under it', os && { shown: os.shown.map((x) => x.text), mid: os.mid });
        await into('script');
        await shot('claude-command-lines-05-opencode', { features: ['claude-command-lines'], part: kit.EDITOR,
          expect: 'An OpenCode chat tab in Dark Modern: a shell call\'s box shows "$ cat > /tmp/check.py << \'EOF\'" and two print lines, then a row "9 more lines" with a faint line across the box and "Open in editor", then "$ python3 /tmp/check.py"; above it twelve echo lines folded to three with "9 more lines" under them. Not: a scroll bar in a box, all the lines of a command.' });
        check(await press('twelve', `${FOOT} .cmd-more:not(.cmd-less)`), 'OpenCode: the count of the twelve lines is pressed');
        const oo = await when((r) => { const x = row('twelve')(r); return !!x && x.shown.length === 12 && !!x.foot && !!x.foot.less; });
        check(!!oo && row('twelve')(oo).foot.words.join('|') === 'Show less|Open in editor' && row('twelve')(oo).foot.less.focused, 'OpenCode: all twelve show under Show less, which has the focus', oo && row('twelve')(oo).foot);
      } finally {
        await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read };
