// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A started Monitor's line on a Claude Code page as the Claude Code panel's new look draws it, for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/stand-in-turns/claude-monitor-started.js):
 *   while it runs  "Started in the background · 5m timeout · <task>" with Show output at the right of the line, in the
 *                  quiet ink, underlined in its colour at 75%, named "Show output: Beat three times"; the words not
 *                  underlined until the pointer is on them, when they take the primary ink; the task's id in the
 *                  editor's font; the box takes the focus and says that Enter opens the full text
 *   the words      open "Monitor output" in an editor: the input as JSON, a blank line and what the program said
 *   Show output    opens the agent map on the task's details
 *   themes         the same in Light 2026; in High Contrast both in the primary ink, the words underlined while Show
 *                  output runs, in their own colour
 *   once it ends   Show output hidden in its room and nameless, the words underlined
 *   a declined Edit  its Open diff, clicked with the pointer on a page this wide, opens its change beside the
 *                  conversation (helper/stand-in-turns/claude-call-rows.js "edit")
 * Colours are compared with the page's own variables as the page resolves them, inside the line's box. The channel
 * setting and the theme are put back.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { WATCH, STARTED } = require('../helper/stand-in-turns/claude-monitor-started');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-monitor-started] Watch the beats.';
/* Whether part `p` (readLine's look) is underlined clear of its words: by at least a pixel and at most a third of
   their size. */
const clearLine = (p) => !!p && parseFloat(p.offset) >= 1 && parseFloat(p.offset) <= p.size / 3;

/* In the page: the Monitor's line, its parts and how they are drawn, with the page's variables as the line's box
   resolves them. */
function readLine() {
  const row = [...document.querySelectorAll('#log .tool[data-tool="Monitor"]')].pop();
  const pre = row && row.querySelector('.tool-out.started-line pre');
  if (!pre) return { none: true, status: document.body.dataset.status || '', theme: document.body.className };
  const probe = (prop, value) => { const d = document.createElement('span'); d.style.setProperty(prop, value); pre.append(d); const v = getComputedStyle(d).getPropertyValue(prop); d.remove(); return v; };
  const s = (e) => getComputedStyle(e);
  const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right }; };
  const link = pre.querySelector(':scope > [data-output-link]');
  const a = link && link.querySelector('a');
  const words = pre.querySelector('.opens-said');
  const id = pre.querySelector('.notice-id');
  const look = (e) => ({ color: s(e).color, deco: s(e).textDecorationLine, decoColor: s(e).textDecorationColor, offset: s(e).textUnderlineOffset, cursor: s(e).cursor,
    size: parseFloat(s(e).fontSize) });
  const ps = s(pre);
  return {
    line: [...pre.childNodes].filter((n) => n !== link).map((n) => n.textContent).join(''),
    link: link && { state: link.getAttribute('data-output-link'), visibility: s(link).visibility, float: s(link).getPropertyValue('float'), ...box(link),
      a: a && { text: a.textContent, label: a.getAttribute('aria-label'), ...look(a) } },
    words: words && { text: words.textContent, ...look(words), mixed: probe('color', `color-mix(in srgb, ${s(words).color} 75%, transparent)`) },
    aMixed: a ? probe('color', `color-mix(in srgb, ${s(a).color} 75%, transparent)`) : '',
    id: id && { text: id.textContent, font: s(id).fontFamily },
    end: box(pre).right - parseFloat(ps.paddingRight) - parseFloat(ps.borderRightWidth),
    focus: pre.getAttribute('tabindex'), hint: pre.getAttribute('aria-description'),
    quiet: probe('color', 'var(--cc-quiet)'), primary: probe('color', 'var(--cc-primary)'), mono: probe('font-family', 'var(--vscode-editor-font-family, monospace)'),
    status: document.body.dataset.status || '', theme: document.body.className,
  };
}

/* In the page: the agent map as it shows now. */
function readMap() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  return { open: !!bg && !bg.hidden && bg.open, title: dlg ? text(dlg.querySelector('.map-top .map-title')) : '', detail: dlg ? text(dlg.querySelector('.map-task-detail')) : '',
    cmdline: dlg ? text(dlg.querySelector('.map-cmdline')) : '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (idOf) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', idOf);
  const gates = path.join(root, 'claude-monitor-started-gates');
  fs.mkdirSync(gates, { recursive: true });
  const log = path.join(gates, 'stand-in.jsonl');
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in monitor', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: '', T7_BG_GATES: gates } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await theme('Dark 2026');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const went = await k.send(f, log, TURN);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-monitor-started]'))), 'the message goes to the stand-in program', sentIn(log));
    const read = () => f.evaluate(readLine);
    const liveIn = (kind) => until(async () => { const x = await read(); return !x.none && x.theme.split(/\s+/).includes(kind) && x.link && x.link.state === '' && /^Started/.test(x.line) ? x : null; }, 30000, 200);

    // MS1. While the watch runs: Show output at the right of the line, the words without their underline, the id in the editor's font.
    await pointerAway(page, f, until);
    const live = await liveIn('vscode-dark');
    if (!check(!!live, 'once the Monitor started and runs in the background its line has Show output', live || await read())) return;
    check(live.line === `Started in the background · 5m timeout · ${WATCH.task}`, 'the line reads "Started in the background · 5m timeout · <task>"', live.line);
    check(live.link.visibility === 'visible' && live.link.float === 'right' && Math.abs(live.link.right - live.end) <= 0.5,
      'Show output shows at the right end of the line', { link: live.link, end: live.end });
    check(live.link.a.text === 'Show output' && live.link.a.label === `Show output: ${WATCH.input.description}`, 'a link named "Show output: Beat three times" for a screen reader', live.link.a);
    check(live.link.a.color === live.quiet && live.link.a.deco === 'underline' && live.link.a.decoColor === live.aMixed && clearLine(live.link.a),
      'in the quiet ink, underlined a little under its words in its colour at 75%', { a: live.link.a, quiet: live.quiet, mixed: live.aMixed });
    check(live.words.deco === 'none' && live.words.cursor === 'pointer', 'the words are not underlined while it runs, and the pointer is a hand on them', live.words);
    check(live.id.text === WATCH.task && live.id.font === live.mono, 'the task\'s id is in the editor\'s font', { id: live.id, mono: live.mono });
    check(live.focus === '0' && live.hint === 'Press Enter to open the full text in an editor tab', 'the box takes the focus and says Enter opens the full text', { focus: live.focus, hint: live.hint });
    await shot('claude-monitor-started-01-runs-dark', { features: ['claude-monitor-started'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026: the row "Monitor  Beat three times" with its box holding "$ for i in 1 2 3; do echo beat $i; sleep 30; done" and under it "Started in the background · 5m timeout · u7m3x9kq2", the id in a fixed-width font, and "Show output" underlined in grey at the right end of that line. Not: "Started in the background" underlined, nor Show output on a line of its own.' });

    // MS2. The pointer on the words: underlined, in the primary ink.
    await f.locator('#log .tool[data-tool="Monitor"] .opens-said').last().hover();
    const hover = await until(async () => { const x = await read(); return x.words && x.words.deco === 'underline' ? x : null; }, 3000, 100);
    check(!!hover && hover.words.color === hover.primary && hover.words.decoColor === hover.words.mixed && clearLine(hover.words),
      'with the pointer on them the words are underlined in their colour at 75%, in the primary ink', hover && { words: hover.words, primary: hover.primary });

    // MS3. A click on the words opens the call's input and what the program said in an editor.
    const want = `${JSON.stringify(WATCH.input, null, 2)}\n\n${STARTED}`;
    const editorText = () => call('return vscode.window.visibleTextEditors.map((e) => e.document.getText());');
    await f.locator('#log .tool[data-tool="Monitor"] .opens-said').last().click();
    const opened = await until(async () => ((await editorText()) || []).includes(want) || null, 15000, 200);
    const tabs = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
    check(!!opened && (tabs || []).some((l) => l.trim() === 'Monitor output'), 'a click on the words opens a tab labelled "Monitor output": the input as JSON, a blank line and what the program said', { tabs, editors: await editorText() });
    await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^Monitor output/.test(x.label)); await vscode.window.tabGroups.close(tabs); return tabs.length;');
    await call('return vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");');
    await pointerAway(page, f, until);

    // MS4. Show output opens the agent map on the task's details.
    await f.locator('#log .tool[data-tool="Monitor"] [data-output-link] > a').last().click();
    const map = await until(async () => { const m = await f.evaluate(readMap); return m.open && m.title === WATCH.input.description && /^Running\b/.test(m.detail) && m.detail.includes(WATCH.printed.trim()) ? m : null; }, 10000, 200);
    check(!!map, 'a click on Show output opens the agent map on the task\'s details: its title, Running and what it printed so far', map || await f.evaluate(readMap));
    await shot('claude-monitor-started-02-show-output', { features: ['claude-monitor-started'], part: EDITOR,
      expect: 'The agent map over the Claude Code chat tab, on the details of the task "Beat three times": Running, its kind and time, its Output holding "beat 1", Show in conversation and Stop. Not: the map\'s list of tasks, nor an editor tab opened.' });
    await f.click('#background .map-close').catch(() => {});
    await until(async () => !(await f.evaluate(readMap)).open || null, 5000, 100);
    await pointerAway(page, f, until);

    // MS5. The same in Light 2026, in its inks; in High Contrast in the primary ink, the words underlined in their own colour.
    await theme('Light 2026');
    const light = await liveIn('vscode-light');
    check(!!light && light.link.a.color === light.quiet && light.link.a.decoColor === light.aMixed && light.words.deco === 'none',
      '(Light 2026) Show output in the quiet ink, underlined at 75%; the words not underlined', light && { a: light.link.a, quiet: light.quiet, words: light.words });
    await shot('claude-monitor-started-03-runs-light', { features: ['claude-monitor-started'], part: EDITOR,
      expect: 'The same line in Light 2026: "Started in the background · 5m timeout · u7m3x9kq2" in dark grey, the id in a fixed-width font, and "Show output" underlined in a mid grey at the right. Not: the words underlined.' });
    await theme('Default High Contrast');
    const hc = await liveIn('vscode-high-contrast');
    check(!!hc && hc.link.a.color === hc.primary && hc.link.a.decoColor === hc.link.a.color && hc.words.color === hc.primary && hc.words.deco === 'underline' && hc.words.decoColor === hc.words.color,
      '(High Contrast) Show output and the words in the primary ink, both underlined in their own colour, the words too while it runs', hc && { a: hc.link.a, words: hc.words, primary: hc.primary });
    await theme('Dark 2026');
    await liveIn('vscode-dark');

    // MS6. Once the watch ends: Show output hidden in its room, nameless; the words underlined.
    fs.writeFileSync(path.join(gates, WATCH.end), 'completed');
    const ended = await until(async () => { const x = await read(); return x.link && x.link.state === 'gone' ? x : null; }, 30000, 200);
    check(!!ended && ended.link.visibility === 'hidden' && ended.link.w > 0 && ended.link.a.label === null,
      'once the watch ends Show output is hidden, keeps its room and has no name', ended ? ended.link : await read());
    check(!!ended && ended.words.deco === 'underline' && ended.words.decoColor === ended.words.mixed, 'and the words are underlined', ended && ended.words);
    await shot('claude-monitor-started-04-ended-dark', { features: ['claude-monitor-started'], part: EDITOR,
      expect: 'The same tab in Dark 2026 once the watch ended: "Started in the background" underlined, then " · 5m timeout · u7m3x9kq2". Not: "Show output" anywhere on the line.' });

    // MS7. A declined Edit's Open diff, clicked with the pointer on a page this wide, opens its change beside the conversation.
    await pointerAway(page, f, until);
    const asked = await k.send(f, log, '[turn:claude-call-rows] edit');
    check(asked, 'the message asking for an edit goes to the stand-in program', sentIn(log));
    const deny = '.permission:not(.settled) .perm-actions > button[data-decision="deny"]';
    if (check(!!(await until(async () => (await f.evaluate((s) => !!document.querySelector(s), deny)) || null, 30000, 200)), 'the Edit asks with its card')) {
      await f.locator(deny).first().click();
      const declined = await until(async () => (await f.evaluate(() => {
        const r = [...document.querySelectorAll('#log .tool[data-tool="Edit"]')].pop();
        const b = r && r.querySelector(':scope > .tool-head > .tool-open-diff');
        return !!b && !b.hidden && document.body.dataset.status === 'idle';
      })) || null, 30000, 200);
      if (check(!!declined, 'the declined Edit\'s row has Open diff', await f.evaluate(() => document.body.innerText.slice(-300)))) {
        const labels = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
        await f.locator('#log .tool[data-tool="Edit"] > .tool-head').last().hover({ position: { x: 40, y: 8 } });
        const hit = await f.evaluate(() => {
          const r = [...document.querySelectorAll('#log .tool[data-tool="Edit"]')].pop();
          const head = r.querySelector(':scope > .tool-head');
          const b = head.querySelector(':scope > .tool-open-diff');
          const bb = b.getBoundingClientRect(), hb = head.getBoundingClientRect();
          const at = document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2);
          const name = (e) => `${e.tagName}.${e.className}${e === b ? '(button)' : ''}${b.contains(e) && e !== b ? '(in button)' : ''}${e.closest('.tool-dir') ? '(in folder)' : ''}`;
          const stack = document.elementsFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2).slice(0, 6).map(name);
          const cs = getComputedStyle(b);
          const pseudo = (w) => { const p = getComputedStyle(head, w); return { content: p.content, position: p.position, inset: [p.top, p.right, p.bottom, p.left].join(' '), z: p.zIndex, pe: p.pointerEvents }; };
          return { button: [bb.left, bb.top, bb.width, bb.height].map((v) => Math.round(v * 10) / 10), head: [hb.left, hb.top, hb.width, hb.height].map((v) => Math.round(v * 10) / 10),
            at: at ? name(at) : null, stack, pv: cs.getPropertyValue('position-visibility'), anchor: cs.getPropertyValue('position-anchor'), style: { position: cs.position, left: cs.left, right: cs.right, top: cs.top, z: cs.zIndex, pe: cs.pointerEvents, opacity: cs.opacity, vis: cs.visibility },
            kids: [...head.children].map((c) => { const x = c.getBoundingClientRect(); return `${c.className}:${Math.round(x.left)}-${Math.round(x.right)} z${getComputedStyle(c).zIndex} ${getComputedStyle(c).position}`; }),
            before: pseudo('::before'), after: pseudo('::after') };
        });
        const clicked = await f.locator('#log .tool[data-tool="Edit"] > .tool-head > .tool-open-diff').last().click({ timeout: 5000 }).then(() => true, (e) => String(e.message).split('\n').slice(0, 8).join(' '));
        const tab = await until(async () => ((await labels()) || []).find((l) => /^other\.py \(Claude\u2019s edit/.test(l)) || null, 10000, 200);
        check(clicked === true && !!tab, 'a click with the pointer on the declined Edit\'s Open diff opens its change in a diff beside the conversation', { clicked, tabs: await labels(), width: await f.evaluate(() => innerWidth), hit });
        await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^other\\.py \\(/.test(x.label)); await vscode.window.tabGroups.close(t); return t.length;').catch(() => 0);
      }
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readLine };
