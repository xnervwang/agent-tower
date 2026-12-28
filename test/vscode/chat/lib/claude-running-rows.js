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
 *   the subagent    one line while it runs: named for its kind, "Explore agent", a dot in the quiet ink after the name,
 *                   and the title its input describes; a subagent the turn waits for has nothing at the right and no
 *                   icon, running or ended, and the filled dot of a call at work, as on the panel; no times under the
 *                   line, no box; the title is the row's button, the keyboard's focus a thin ring in the focus colour
 *                   drawn inside the button's edges, its corners round; once it ended, still nothing at the right and
 *                   no times under it, the success mark's dot
 *   the task's end  no line of it, nor of the turn the program takes its notice up in, while the conversation runs, as
 *                   on the panel; the command's row says Running no more and has the success mark's dot
 * Colours are compared with the page's own variables as it resolves them. Lengths that should match are within 0.5px;
 * a thin ring, frame or line is one screen pixel at least where the window is zoomed out (screen-px.js). The channel
 * setting and the theme are put back.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { RUN } = require('../helper/stand-in-turns/claude-running-rows');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-running-rows] Sleep and count.';
const THEMES = [['dark', 'Dark 2026', 'vscode-dark'], ['light', 'Light 2026', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']];
const near = (a, b) => SP.near(a, b, PX);
/* The size of a screen pixel in page pixels. When the window is zoomed out, edges and rings are drawn on whole screen
   pixels (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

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
  /* The line "Command “…” Finished", which the page draws only for a conversation it read back. */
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
    const name = head.querySelector('.tool-name');
    out.agent = { row: agent.classList.contains('agent-row'), runs: agent.classList.contains('agent-runs'), state: [...agent.classList].find((c) => c.startsWith('state-')) || '',
      name: name ? name.textContent : '', kind: agent.classList.contains('agent-kind'), nameColor: name ? s(name).color : '',
      dotAfter: name ? { content: s(name, '::after').content, color: s(name, '::after').color } : null,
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
  /* The log's text, and whether it shows a "started this turn on its own" line. */
  out.log = String((document.getElementById('log') || {}).innerText || '');
  out.own = [...document.querySelectorAll('#log > .notice')].some((n) => !n.hidden && n.getClientRects().length > 0 && /started this turn on its own/.test(n.textContent));
  if (out.bash && bash) out.bash.dot = s(bash, '::before').backgroundColor;
  if (out.bash && bash) out.bash.success = probe(bash, 'background-color', 'var(--cc-success-mark)');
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
    const both = (cls) => until(async () => { const x = await read(); return x.theme === cls && x.bash && x.bash.runs && x.bash.pill && x.bash.pill.shown && x.agent && x.agent.row && x.agent.state === 'state-running' ? x : null; }, 30000, 200);

    for (const [tag, name, cls] of THEMES) {
      await theme(name);
      await pointerAway(page, f, until);
      const r = await both(cls);
      if (!check(!!r, `${tag}: the command runs in the background and the subagent works, each row drawn`, r || await read())) return;
      const b = r.bash, a = r.agent;
      // RR1. The Running pill at the right end of the command's row, in the outcome pill's inks.
      const fill = tag === 'light' ? b.strongFill : tag === 'hc' ? 'rgba(0, 0, 0, 0)' : b.readFill;
      check(b.pill.text === 'Running' && near(b.pill.right, b.headEnd) && b.pill.size <= b.chat + tol(0.5) && b.pill.size >= b.chat * 0.75 && Number(b.pill.weight) >= 500 && !b.pill.cut
        && b.pill.color === (tag === 'light' ? b.strong : b.read) && b.pill.fill === fill && parseFloat(b.pill.radius) >= b.pill.h / 2 - tol(0.5),
        `${tag}: "Running" sits at the right end of the command's row, no bigger than the chat's text, at weight 500 or more, whole, in ${tag === 'light' ? 'the strong ink on 15%' : tag === 'hc' ? 'the primary ink, no fill' : 'the reading ink on 17%'} of itself, its ends round`, b);
      if (tag === 'hc') check(b.pill.outline === 'solid' && b.pill.edge === b.contrast && parseFloat(b.pill.padBlock) >= 0 && parseFloat(b.pill.padBlock) <= b.pill.size * 0.3,
        'hc: the pill is outlined in the contrast border, a little room above and below its words', b.pill);
      // RR2. The command's ring in the mark of work.
      /* The page's orange (its deeper orange in a light theme), which stays Claude's own orange in high contrast
         (claude-running-rows.css). */
      const want = palette.rgbText(palette.page('Claude Code', tag).mark);
      check(b.ring.color === b.mark && b.mark === want && b.ring.fill === 'rgba(0, 0, 0, 0)' && (tag !== 'hc' || (b.ring.width >= Math.min(1, PX) - 0.02 && b.ring.width <= 3)),
        `${tag}: the command's dot is a hollow ring in the mark of work, ${want}${tag === 'hc' ? ', thin' : ''}`, { ring: b.ring, mark: b.mark });
      // RR3. Its box says "Started in the background", the id in the words' hover.
      check(b.line === 'Started in the background' && /^ID: \S+$/.test(b.tip) && !/Command running in background/.test(b.said),
        `${tag}: the command's box says "Started in the background", the task's id in the hover of those words, not the program's sentence`, { line: b.line, tip: b.tip, said: b.said });
      // RR4. The subagent's call on one line.
      check(a.row && a.title === RUN.agent.description && (a.end === null || a.end.text === '') && !a.link && !a.runs,
        `${tag}: the subagent's call is "${RUN.agent.subagent_type} agent · ${RUN.agent.description}", nothing at its right and no icon while it runs in the foreground`, a);
      check(a.headH <= b.chat * 2.2 && a.times === '' && a.child === 'none', `${tag}: one line, no times under it, no box`, { h: a.headH, times: a.times, child: a.child, chat: b.chat });
      check(a.name === `${RUN.agent.subagent_type}\u00a0agent` && a.kind && !!a.dotAfter && a.dotAfter.content.includes('\u00b7') && a.dotAfter.color === a.quiet && a.nameColor === a.quiet,
        `${tag}: the row is named for the subagent's kind, "${RUN.agent.subagent_type} agent", a dot in the quiet ink after it, before the title`, { name: a.name, kind: a.kind, dot: a.dotAfter, color: a.nameColor, quiet: a.quiet });
      check(!/inset/.test(a.dot.shadow) && a.dot.fill !== 'rgba(0, 0, 0, 0)',
        `${tag}: it has a running call's filled dot, not a ring`, { dot: a.dot, mark: a.mark, rgb: a.markRgb });
      check(a.role === 'button' && a.tab === '0' && a.expanded === 'false' && a.headRole === null && a.headTab === null, `${tag}: the title is the row's button and the head is not`, a);
      // RR5. The keyboard's focus on the title: the page's ring inside its room, the arrow shown.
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
          expect: `A Claude Code chat tab in Dark 2026: the row "Bash  ${RUN.command.description}" with a grey "Running" pill at its right end and an orange hollow ring on the line down the left, its box holding "$ sleep 900" and under it "Started in the background" with "Show output" at the right of that line; then one line "${RUN.agent.subagent_type} agent · ${RUN.agent.description}" with nothing at its right, a filled orange dot, a thin blue focus ring round the title "${RUN.agent.description}" and its ">" arrow, and no time under the line, as the Claude Code panel's new look draws none. Not: the sentence "Command running in background with ID", a framed box under the Agent row, "Subagent:" or "Running…".` });
      }
      await f.evaluate(() => document.activeElement && document.activeElement.blur());
    }
    await theme('Dark 2026');
    await both('vscode-dark');

    // RR7. Once the subagent ended.
    fs.writeFileSync(path.join(gates, RUN.agentEnd), 'done');
    const ended = await until(async () => { const x = await read(); return x.agent && !x.agent.runs && x.agent.state === 'state-done' && x.status === 'idle' ? x : null; }, 30000, 200);
    check(!!ended && (ended.agent.end === null || ended.agent.end.text === '') && !ended.agent.link
      && ended.agent.times === '' && ended.agent.dot.fill === ended.agent.success && ended.agent.child === 'none',
      'after the subagent the turn waited for ended, its row still has nothing at its right and no icon', ended ? ended.agent : await read());

    // RR8. The command ends. As in Claude Code's panel while the conversation runs, the conversation gets no line for
    // that end and no line saying the agent began the turn that handles the notice; the command's row loses its pill.
    fs.writeFileSync(path.join(gates, RUN.commandEnd), 'completed');
    const done = await until(async () => { const x = await read(); return x.bash && !x.bash.runs && x.log.includes(RUN.noted) && x.status === 'idle' ? x : null; }, 30000, 200);
    if (check(!!done, 'once the command\'s task has ended, the program answers the task notice in a turn it starts itself', done || await read())) {
      check(!done.end && !done.own, 'the conversation has no "Command … Finished" line and no line saying the agent began that turn', { end: done.end || null, own: done.own });
      check(!done.bash.pill.shown && done.bash.line === 'Started in the background' && done.bash.dot === done.bash.success,
        'the command\'s row no longer says Running, its box keeps its line, and its dot is the success mark', done.bash);
      await shot('claude-running-rows-02-ended-dark', { features: ['claude-running-rows'], part: EDITOR,
        expect: `The same tab in Dark 2026 once both ended: "Bash  ${RUN.command.description}" with a green dot and no "Running" pill, its box still "Started in the background"; "${RUN.agent.subagent_type} agent · ${RUN.agent.description}" on one line with nothing at its right, a green dot, and no times under it; then the reply "${RUN.noted}". Not: a line "Command “${RUN.command.description}” Finished", a line saying Claude Code started the turn on its own, a time under the Agent row, a framed box under the Agent row.` });
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readRows };
