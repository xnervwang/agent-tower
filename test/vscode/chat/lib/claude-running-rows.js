// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A background command's row, a subagent's call row and a background task's end on a Claude Code page as the Claude
 * Code panel's new look draws them (media/claude-running-rows.js and its sheet), for test/vscode/chat/run.js, on the
 * stand-in claude program (helper/stand-in-turns/claude-running-rows.js), in Dark 2026, Light 2026 and Default High
 * Contrast:
 *   the command     while it runs, Running at the right end of its row, a pill in the reading ink on 17% of itself (the
 *                   strong ink on 15% in a light theme, the contrast border and no fill in high contrast), no bigger
 *                   than the chat's text, weight 500 or more, its ends round, its words whole; its ring in the mark of
 *                   work (Claude's orange, its clay in a light theme, the orange in high contrast, thin there); its box
 *                   "Started in the background" with the task's id in the words' hover, not the program's sentence
 *   the subagent    one line while it runs: Agent and the title its input describes, at the right what it is at
 *                   ("Bash · Sleep for 60 seconds") and the icon that opens its details on the agent map, square, at
 *                   the row's end inside it and not over those words, no times under the line, no box; its dot a thin
 *                   ring in the mark of work; the title is the row's button, the keyboard's focus a thin ring in the
 *                   focus colour drawn inside its room, its corners round;
 *                   once it ended, how long it took at the right, still no times under it, the success mark's dot
 *   the task's end  "Command “…” Finished" a little in from the column's left with a short thin line in front, inside
 *                   that room and on the words' middle line, its end at the right, without the time
 * Colours are compared with the page's own variables as it resolves them. Lengths that should match are within 0.5px;
 * a thin ring, frame or line is one screen pixel at least where the window is zoomed out (screen-px.js). The channel setting and the theme are put back.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { RUN } = require('../helper/stand-in-turns/claude-running-rows');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-running-rows] Sleep and count.';
const THEMES = [['dark', 'Dark 2026', 'vscode-dark'], ['light', 'Light 2026', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']];
const near = (a, b) => Math.abs(a - b) <= 0.5;
/* The size of a screen pixel in page pixels. When the window is zoomed out, edges and rings are drawn on whole screen
   pixels (screen-px.js). */
let PX = 1;

/* In the page: the background command's row, the subagent's call row and the task's end, and the page's variables as
   they resolve there. */
function readRows() {
  const s = (e, p) => getComputedStyle(e, p);
  const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right }; };
  const probe = (host, prop, value) => { const d = document.createElement('span'); d.style.setProperty(prop, value); host.append(d); const v = getComputedStyle(d).getPropertyValue(prop); d.remove(); return v; };
  /* A colour as rgb(r, g, b), however the page writes it (a colour worked out from another is written color(srgb …)). */
  const cv = document.createElement('canvas');
  cv.width = 1;
  cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; };
  const theme = (document.body.className.match(/vscode-(high-contrast-light|high-contrast|dark|light)/) || [])[0] || '';
  const bash = [...document.querySelectorAll('#log > .tool[data-tool="Bash"]')].find((r) => r.querySelector('.tool-summary') && r.querySelector('.tool-summary').textContent.includes('fifteen minutes'));
  const agent = [...document.querySelectorAll('#log > .tool[data-tool="Agent"]')].pop();
  /* The command's end; the subagent's has a line of its own too (Agent “…” Finished). */
  const end = [...document.querySelectorAll('#log > .notice.sys-line')].find((n) => { const k = n.querySelector('.task-line > .task-kind'); return !!k && k.textContent === 'Command'; });
  const out = { theme, status: document.body.dataset.status || '' };
  if (bash) {
    const head = bash.querySelector(':scope > .tool-head');
    const pill = head.querySelector('.bg-word');
    const hs = s(head);
    const pre = bash.querySelector('.tool-out.started-line pre');
    const words = pre && pre.querySelector('.opens-said');
    /* What the box shows: not the id kept for the words' hover, the program's sentence kept for a screen reader, or
       Show output at the line's right (claude-bg-started.js). */
    const seen = (n) => (n.nodeType === 3 ? n.data : n.hidden || n.matches('.notice-said, [data-output-link]') ? '' : [...n.childNodes].map(seen).join(''));
    const ps = pill && s(pill);
    const ring = s(bash, '::before');
    out.bash = { runs: bash.classList.contains('bg-runs'),
      pill: pill && { text: pill.textContent, shown: ps.display !== 'none', ...box(pill), size: parseFloat(ps.fontSize), weight: ps.fontWeight, color: ps.color, fill: ps.backgroundColor,
        outline: ps.outlineStyle, edge: ps.outlineColor, radius: ps.borderTopLeftRadius, padBlock: ps.paddingTop, cut: pill.scrollWidth > pill.clientWidth + 1 },
      chat: parseFloat(probe(bash, 'font-size', 'var(--vscode-chat-font-size, 13px)')),
      headEnd: box(head).right - parseFloat(hs.paddingRight),
      ring: { color: rgb(ring.borderTopColor), width: parseFloat(ring.borderTopWidth), fill: ring.backgroundColor },
      line: pre ? [...pre.childNodes].map(seen).join('') : '', tip: words ? words.title : '', said: bash.querySelector('.tool-out') ? seen(bash.querySelector('.tool-out')) : '',
      read: probe(bash, 'color', 'var(--cc-ink-read)'), strong: probe(bash, 'color', 'var(--cc-ink-strong)'),
      readFill: probe(bash, 'background-color', 'color-mix(in srgb, var(--cc-ink-read) 17%, transparent)'),
      strongFill: probe(bash, 'background-color', 'color-mix(in srgb, var(--cc-ink-strong) 15%, transparent)'),
      contrast: probe(bash, 'color', 'var(--vscode-contrastBorder)'), mark: rgb(probe(bash, 'color', 'var(--cc-working-mark)')),
      small: parseFloat(probe(bash, 'font-size', 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)')) };
  }
  if (agent) {
    const head = agent.querySelector(':scope > .tool-head');
    const summary = head.querySelector('.tool-summary');
    const endWords = head.querySelector('.agent-end');
    const link = head.querySelector('.agent-report');
    const times = agent.querySelector(':scope > .agent-times');
    const child = agent.querySelector(':scope > .child');
    const dot = s(agent, '::before');
    const ss = s(summary);
    const caret = summary.querySelector('.agent-caret');
    out.agent = { row: agent.classList.contains('agent-row'), runs: agent.classList.contains('agent-runs'), state: [...agent.classList].find((c) => c.startsWith('state-')) || '',
      title: summary.childNodes[0] ? summary.childNodes[0].textContent : '', role: summary.getAttribute('role'), tab: summary.getAttribute('tabindex'), expanded: summary.getAttribute('aria-expanded'),
      headRole: head.getAttribute('role'), headTab: head.getAttribute('tabindex'),
      end: endWords && !endWords.hidden ? { text: endWords.textContent, ...box(endWords), size: parseFloat(s(endWords).fontSize), color: s(endWords).color } : null,
      link: link && !link.hidden ? { ...box(link), label: link.getAttribute('aria-label'), title: link.title } : null,
      headEnd: box(head).right - parseFloat(s(head).paddingRight), headRight: box(head).right, headH: box(head).h,
      times: times && !times.hidden && s(times).display !== 'none' ? times.textContent : '', child: child ? s(child).display : 'none',
      dot: { shadow: dot.boxShadow, fill: dot.backgroundColor },
      focus: { active: document.activeElement === summary, visible: summary.matches(':focus-visible'), outline: `${ss.outlineStyle} ${ss.outlineWidth} ${ss.outlineColor}`, offset: ss.outlineOffset, radius: ss.borderTopLeftRadius,
        h: box(summary).h, padBlock: Math.min(parseFloat(ss.paddingTop), parseFloat(ss.paddingBottom)), padInline: Math.min(parseFloat(ss.paddingLeft), parseFloat(ss.paddingRight)),
        caret: caret ? s(caret).visibility : '', style: ss.outlineStyle, width: parseFloat(ss.outlineWidth), color: ss.outlineColor },
      accent: probe(agent, 'color', 'var(--at-accent)'), mark: probe(agent, 'color', 'var(--cc-working-mark)'), markRgb: rgb(probe(agent, 'color', 'var(--cc-working-mark)')),
      success: probe(agent, 'background-color', 'var(--cc-success-mark)'),
      quiet: probe(agent, 'color', 'var(--cc-quiet)') };
  }
  if (end) {
    const ns = s(end);
    const dash = s(end, '::before');
    const q = (c) => end.querySelector(c);
    const time = q('.sys-words > .time');
    out.end = { text: q('.task-line').textContent, padLeft: ns.paddingLeft, padTop: ns.paddingTop, padBottom: ns.paddingBottom, align: ns.textAlign, size: parseFloat(ns.fontSize), x: box(end).x,
      line: parseFloat(s(q('.task-line')).lineHeight) || parseFloat(ns.lineHeight) || parseFloat(ns.fontSize) * 1.2, chat: parseFloat(probe(end, 'font-size', 'var(--vscode-chat-font-size, 13px)')),
      dash: { display: dash.display, w: parseFloat(dash.width), border: `${dash.borderTopStyle} ${dash.borderTopWidth} ${dash.borderTopColor}`, left: dash.left, top: dash.top,
        style: dash.borderTopStyle, width: parseFloat(dash.borderTopWidth), color: dash.borderTopColor },
      time: time ? s(time).display : 'none', kind: { weight: s(q('.task-kind')).fontWeight, color: s(q('.task-kind')).color },
      name: s(q('.task-name')).color, endFloat: s(q('.task-end')).getPropertyValue('float'), endRight: box(q('.task-end')).right, right: box(end).right - parseFloat(ns.paddingRight),
      quiet: probe(end, 'color', 'var(--cc-quiet)'), primary: probe(end, 'color', 'var(--cc-primary)'), small: parseFloat(probe(end, 'font-size', 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)')) };
  }
  return out;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const gates = path.join(root, 'claude-running-rows-gates');
  fs.mkdirSync(gates, { recursive: true });
  const log = path.join(gates, 'stand-in.jsonl');
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in running rows', program: process.execPath, args: [STAND_IN],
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
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-running-rows]'))), 'the message goes to the stand-in program', sentIn(log));
    const read = () => f.evaluate(readRows);
    const both = (cls) => until(async () => { const x = await read(); return x.theme === cls && x.bash && x.bash.runs && x.bash.pill && x.bash.pill.shown && x.agent && x.agent.runs && x.agent.end && /^Bash · /.test(x.agent.end.text) && x.agent.link ? x : null; }, 30000, 200);

    for (const [tag, name, cls] of THEMES) {
      await theme(name);
      await pointerAway(page, f, until);
      const r = await both(cls);
      if (!check(!!r, `${tag}: the command runs in the background and the subagent works, each row drawn`, r || await read())) return;
      const b = r.bash, a = r.agent;
      // RR1. The Running pill at the right end of the command's row, in the outcome pill's inks.
      const fill = tag === 'light' ? b.strongFill : tag === 'hc' ? 'rgba(0, 0, 0, 0)' : b.readFill;
      check(b.pill.text === 'Running' && near(b.pill.right, b.headEnd) && b.pill.size <= b.chat + 0.5 && b.pill.size >= b.chat * 0.75 && Number(b.pill.weight) >= 500 && !b.pill.cut
        && b.pill.color === (tag === 'light' ? b.strong : b.read) && b.pill.fill === fill && parseFloat(b.pill.radius) >= b.pill.h / 2 - 0.5,
        `${tag}: "Running" sits at the right end of the command's row, no bigger than the chat's text, at weight 500 or more, whole, in ${tag === 'light' ? 'the strong ink on 15%' : tag === 'hc' ? 'the primary ink, no fill' : 'the reading ink on 17%'} of itself, its ends round`, b);
      if (tag === 'hc') check(b.pill.outline === 'solid' && b.pill.edge === b.contrast && parseFloat(b.pill.padBlock) >= 0 && parseFloat(b.pill.padBlock) <= b.pill.size * 0.3,
        'hc: the pill is outlined in the contrast border, a little room above and below its words', b.pill);
      // RR2. The command's ring in the mark of work.
      /* The page's orange, its deeper orange in a light theme; in high contrast Claude's own orange still
         (claude-running-rows.css). */
      const want = { dark: 'rgb(255, 138, 91)', light: 'rgb(195, 84, 34)', hc: 'rgb(255, 138, 91)' }[tag];
      check(b.ring.color === b.mark && b.mark === want && b.ring.fill === 'rgba(0, 0, 0, 0)' && (tag !== 'hc' || (b.ring.width >= Math.min(1, PX) - 0.02 && b.ring.width <= 3)),
        `${tag}: the command's dot is a hollow ring in the mark of work, ${want}${tag === 'hc' ? ', thin' : ''}`, { ring: b.ring, mark: b.mark });
      // RR3. Its box says "Started in the background", the id in the words' hover.
      check(b.line === 'Started in the background' && /^ID: \S+$/.test(b.tip) && !/Command running in background/.test(b.said),
        `${tag}: the command's box says "Started in the background", the task's id in the hover of those words, not the program's sentence`, { line: b.line, tip: b.tip, said: b.said });
      // RR4. The subagent's call on one line: its title, its current step and its icon at the right, no times under
      // it.
      check(a.row && a.title === RUN.agent.description && a.end.text === `Bash · ${RUN.step.description}` && a.end.size <= b.chat + 0.5 && a.end.size >= b.chat * 0.75 && a.end.color === a.quiet
        && !!a.link && a.link.right >= a.headEnd - 0.5 && a.link.right <= a.headRight + 0.5 && Math.abs(a.link.w - a.link.h) <= 1 && a.link.w >= b.chat && a.link.w <= b.chat * 2.5
        && a.end.right <= a.link.x + 0.5 && a.link.label === `Open transcript: ${RUN.agent.description}`,
        `${tag}: the subagent's call is "Agent ${RUN.agent.description}", "Bash · ${RUN.step.description}" at its right in the quiet ink, then a square icon at the row's end, not over those words, named for opening its transcript`, a);
      check(a.headH <= b.chat * 2.2 && a.times === '' && a.child === 'none', `${tag}: one line, no times under it, no box`, { h: a.headH, times: a.times, child: a.child });
      /* The ring's width: the inset shadow's spread. */
      const spread = Math.max(...(a.dot.shadow.match(/[\d.]+px/g) || ['0px']).map(parseFloat));
      check(a.dot.shadow.includes(a.mark) && a.markRgb === want && /inset/.test(a.dot.shadow) && spread >= 1 && spread <= 3 && a.dot.fill === 'rgba(0, 0, 0, 0)',
        `${tag}: while it works its dot is a thin ring in the mark of work, ${want}`, { dot: a.dot, mark: a.mark, rgb: a.markRgb });
      check(a.role === 'button' && a.tab === '0' && a.expanded === 'false' && a.headRole === null && a.headTab === null, `${tag}: the title is the row's button and the head is not`, a);
      // RR5. The keyboard's focus on the title: the page's ring 2px inside its room, the arrow shown.
      await page.keyboard.press('Shift');
      await f.evaluate(() => { const r = [...document.querySelectorAll('#log > .tool[data-tool="Agent"]')].pop(); r.querySelector('.tool-summary').focus(); });
      const fo = await until(async () => { const x = await read(); return x.agent && x.agent.focus.active ? x.agent : null; }, 5000, 100);
      /* Drawn inside the title's room: not out over the row, and leaving the words their room. */
      const offset = fo ? parseFloat(fo.focus.offset) : NaN, radius = fo ? parseFloat(fo.focus.radius) : NaN;
      check(!!fo && fo.focus.visible && fo.focus.style === 'solid' && fo.focus.width >= Math.min(1, PX) - 0.02 && fo.focus.width <= 3 && fo.focus.color === fo.accent
        && offset <= 0.02 && -offset <= Math.min(fo.focus.padBlock, fo.focus.padInline) + PX && radius > 0 && radius <= fo.focus.h / 2 && fo.focus.caret === 'visible',
        `${tag}: Tab's focus on the title rings it in the focus colour, thin, inside its room, its corners round, with its arrow`, fo || await read());
      if (tag === 'dark') {
        await shot('claude-running-rows-01-running-dark', { features: ['claude-running-rows'], part: EDITOR,
          expect: `A Claude Code chat tab in Dark 2026: the row "Bash  ${RUN.command.description}" with a grey "Running" pill at its right end and an orange hollow ring on the line down the left, its box holding "$ sleep 900" and under it "Started in the background" with "Show output" at the right of that line; then one line "Agent  ${RUN.agent.description}" with "Bash · ${RUN.step.description}" and a small scroll icon at its right, an orange ring as its dot, a thin blue focus ring round the title "${RUN.agent.description}" and its ">" arrow, and a time under the line. Not: the sentence "Command running in background with ID", a framed box under the Agent row, "Subagent:" or "Running…".` });
      }
      await f.evaluate(() => document.activeElement && document.activeElement.blur());
    }
    await theme('Dark 2026');
    await both('vscode-dark');

    // RR6. The icon opens the subagent's details on the agent map.
    await f.locator('#log > .tool[data-tool="Agent"] .agent-report').last().click();
    const map = await until(async () => (await f.evaluate((title) => { const bg = document.getElementById('background'); const d = bg && bg.open ? bg.querySelector('.map-dialog') : null; return !!d && d.textContent.includes(title); }, RUN.agent.description)) || null, 10000, 200);
    check(!!map, 'a click on the icon opens the agent map on the subagent\'s details', await f.evaluate(() => { const bg = document.getElementById('background'); return bg ? { open: bg.open, text: (bg.textContent || '').slice(0, 300) } : null; }));
    await f.click('#background .map-close').catch(() => {});
    await pointerAway(page, f, until);

    // RR7. Once the subagent ended: how long it took, no times under it, the success mark's dot.
    fs.writeFileSync(path.join(gates, RUN.agentEnd), 'done');
    const ended = await until(async () => { const x = await read(); return x.agent && !x.agent.runs && x.agent.state === 'state-done' && x.agent.end && x.status === 'idle' ? x : null; }, 30000, 200);
    check(!!ended && /^(\d+s|Finished)$/.test(ended.agent.end.text) && ended.agent.times === '' && ended.agent.dot.fill === ended.agent.success && ended.agent.child === 'none',
      'once the subagent ended its row says how long it took at the right, once, with no times under it, its dot in the success mark, still no box', ended ? ended.agent : await read());

    // RR8. The command's end: left in the column with a short line in front, its end at the right, no time; its row's pill gone.
    fs.writeFileSync(path.join(gates, RUN.commandEnd), 'completed');
    const done = await until(async () => { const x = await read(); return x.end && x.bash && !x.bash.runs ? x : null; }, 30000, 200);
    if (check(!!done, 'once the command\'s task ended the conversation says so in a line of its own', done || await read())) {
      const e = done.end;
      const [pl, pt, pb] = [e.padLeft, e.padTop, e.padBottom].map(parseFloat);
      check(e.text === `Command“${RUN.command.description}”Finished` && pl > 0 && pl <= e.chat * 3 && pt >= 0 && pt <= e.line && pb >= 0 && pb <= e.line && e.align === 'left'
        && e.size <= e.chat + 0.5 && e.size >= e.chat * 0.75,
        'the line "Command “…” Finished" is a little in from the column\'s left, with no more than a line of room over and under it, no bigger than the chat\'s text', e);
      const dl = parseFloat(e.dash.left), dt = parseFloat(e.dash.top);
      check(e.dash.display === 'block' && e.dash.w > 0 && dl >= 0 && dl + e.dash.w <= pl + 0.5 && e.dash.style === 'solid' && e.dash.width >= Math.min(1, PX) - 0.02 && e.dash.width <= 2
        && e.dash.color === e.quiet && Math.abs(dt + e.dash.width / 2 - (pt + e.line / 2)) <= 2,
        'a short thin line in the quiet ink stands in front of it, inside the room before the words, on their middle line', e.dash);
      check(e.time === 'none' && Number(e.kind.weight) >= 500 && e.kind.color === e.quiet && e.name === e.primary && e.endFloat === 'right' && near(e.endRight, e.right),
        'no time; Command at weight 500 or more in the quiet ink, the name in the primary ink, Finished at the line\'s right end', e);
      check(!done.bash.pill.shown && done.bash.line === 'Started in the background', 'the command\'s row no longer says Running, and its box keeps its line', done.bash);
      await shot('claude-running-rows-02-ended-dark', { features: ['claude-running-rows'], part: EDITOR,
        expect: `The same tab in Dark 2026 once both ended: "Bash  ${RUN.command.description}" with a green dot and no "Running" pill, its box still "Started in the background"; "Agent  ${RUN.agent.description}" on one line with how long it took (a number of seconds) and the scroll icon at its right, a green dot, and no times under it; further down a grey line "— Command “${RUN.command.description}” Finished" starting near the left edge, "Finished" at the right end. Not: a time in front of "Command" or under the Agent row, the line centred, a framed box under the Agent row.` });
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readRows };
