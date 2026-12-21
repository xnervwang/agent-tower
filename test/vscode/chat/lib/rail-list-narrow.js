// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * rail-list-narrow: the rail of a narrow Claude Code and OpenCode page while the list of your messages is open
 * (claude-row-look.css, media/rail-peek.js), for test/vscode/chat/run.js. Each page is a new conversation in the chat's
 * side bar, dragged until the page is each of the WIDTHS in turn: all of them 400 pixels or narrower, where the page
 * keeps no room for the rail while the list is closed. Each page gets a made-up conversation, sent as the extension
 * sends one (chat/src/ui/view-model.js), long enough that the log scrolls, holding words that run on to the end of
 * their lines: a message of yours, a reply, a shell call's row (its description, and its command and output in the box
 * under it) and a block of code, each mostly words of one letter.
 *
 * With the list closed and the pointer away from the rail:
 *   RN1 the rail is not drawn and takes no clicks, as on any page that narrow at rest.
 * Then with the list opened by the rail's handle, and each of those parts (the shell call's three separately) brought
 * into the rail's height in turn:
 *   RN2 the rail is drawn and takes clicks while the list is open;
 *   RN3 none of the part's words runs past the log's column (the step notes how far its rightmost word in the rail's
 *       height ends from the column's end: a message of yours runs to its box's edge, so a rail over the column's end
 *       meets the message);
 *   RN4 no word of the log overlaps the rail's buttons by more than half a pixel. A word is each run of characters
 *       but spaces in the log's text, measured by the boxes of its drawn letters (without the font's room above the
 *       tallest and under the deepest) and clipped by the boxes around it that clip what they hold, such as a block
 *       of code that scrolls sideways; words that are not drawn, including a screen reader's own, do not count.
 * Then with the list closed by a click in the log:
 *   RN5 the log's column is back where it was before the list opened, and the rail is not drawn again.
 * Each time the list opens from its handle or that click closes it, with the log's lines wrapping again as its width
 * changes:
 *   RN6 the row being read (the first row that reaches below the log's top) keeps its distance from the top, within
 *       a pixel. The step also notes how far the first line of your message and of the block of code moved.
 *
 * In a window zoomed out (lib/screen-px.js), as a macOS runner's is, a page's width is a whole number of screen
 * pixels, so the side bar is dragged until the page is the widest it can be at each of the WIDTHS or under (fits()).
 *
 * The step leaves the side bar shown or closed and as wide as it found it, and puts back the agent of new
 * conversations, the stand-in claude program's channel and the rail's setting.
 */
const { NEW_IN_SIDEBAR } = require('./window');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const { sideLeftAsFound } = require('./editor-room');
const SP = require('./screen-px');

const STAND_IN = path.join(ROOT, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
/* The pages' widths: the side bar's usual width and narrower, and the widest a page can be and keep no room for the
   rail (rail-peek.js RAIL_NARROW) and a pixel short of it. */
const WIDTHS = [300, 360, 399, 400];

/* Whether a page `width` pixels wide, its width unrounded as its media queries read it, is the widest it can be at
   `want` pixels or under, where a screen pixel is `px` of its pixels (lib/screen-px.js screenPx): no wider than `want`
   and less than a screen pixel narrower. Where a screen pixel is a page pixel that is `want` itself. In a window zoomed
   out to level -2 a page is a whole number of 1.44px wide: 299.52 for 300, and 398.88 for both 399 and 400, where
   400.32 is wider than RAIL_NARROW. */
function fits(width, want, px = 1) {
  return typeof width === 'number' && width <= want + 0.01 && want - width < px - 0.01;
}

const LETTERS = 'a b c d e f g h i j k l m n o p q r s t u v w x y z';
const MINE = 'Check these rows one by one:';
const REPLY = 'Each row holds one letter:';
const CALL = 'Check the rows';
const COMMAND = 'rowcheck.js';
const OUTPUT = 'Rows passed:';
/* A word of its own, which the page's highlighting and its breaks keep in one run of text. */
const CODE = 'qzcheck';
/* Each part: the words it starts with (`mark`), the box of the log it is read in (`within`), and its name in the
   checks (`what`). */
const PARTS_READ = [
  { mark: MINE, within: '.msg.user', what: 'your message' },
  { mark: REPLY, within: '.md p', what: 'the reply' },
  { mark: CALL, within: '.tool-head', what: 'the words of a shell call\'s row' },
  { mark: COMMAND, within: '.tool-in', what: 'a shell call\'s command' },
  { mark: OUTPUT, within: '.tool-out', what: 'a shell call\'s output' },
  { mark: CODE, within: '.md pre', what: 'the block of code' },
];

/* The conversation posted to a page of `engine`: turns with long replies that make the log scroll, the parts, and
   turns after them, so that each part can be brought to the middle of the log. Ten messages of yours in all, so that
   the list of them ends above the rail. */
function viewFor(engine) {
  const t0 = Date.now() - 900000;
  const events = [{ type: 'ui.agent', engine }];
  let at = t0;
  const turn = (i, text, body) => {
    events.push({ type: 'userMessage', text, at }, { type: 'turnStart', turnId: `rn${i}`, at });
    body(at);
    events.push({ type: 'turnEnd', turnId: `rn${i}`, reason: 'endTurn', at: at + 4000 });
    at += 10000;
  };
  const say = (delta) => (t) => events.push({ type: 'text', delta, at: t + 2000 });
  const long = (i) => [1, 2, 3, 4].map((k) => `Part ${i + 1}, step ${k}, reads one line of the file at a time. It keeps the line's number for the errors it reports, and hands the line to the checker.`).join('\n\n');
  const filler = (i) => turn(i, `Look at part ${i + 1} of the parser and say what it does.`, say(long(i)));
  for (let i = 0; i < 3; i++) filler(i);
  turn(3, `${MINE} ${LETTERS} ${LETTERS}, then fix the ones that are off.`, say('Checked.'));
  turn(4, 'Say what each row holds.', say(`${REPLY} ${LETTERS} ${LETTERS}, in that order.`));
  const bash = engine === 'claude' ? 'Bash' : 'bash';
  turn(5, 'Run the check on the rows.', (t) => events.push(
    { type: 'toolCall', id: 'rn-call-1', name: bash, input: { command: `node ${COMMAND} ${LETTERS} ${LETTERS}`, description: `${CALL} ${LETTERS} in rows.txt` }, at: t + 1000 },
    { type: 'toolResult', id: 'rn-call-1', content: `${OUTPUT} ${LETTERS} ${LETTERS}`, isError: false, at: t + 2000 },
    { type: 'text', delta: 'All rows pass.', at: t + 3000 }));
  turn(6, 'Show the check as code.', say(`Here is the check:\n\n\`\`\`js\n// ${CODE} ${LETTERS} ${LETTERS}\nconst rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r'];\nfor (const r of rows) check(r);\n\`\`\``));
  for (let i = 7; i < 10; i++) filler(i);
  return vm.toView(vm.reduceAll(events, vm.initialState(), at + 30000));
}

/* In the page: the log scrolled so that the first line of the part whose words start with `mark`, in a box of the log
   that `within` matches, is a few pixels under the top of the rail's buttons, measured the same way as readRail().
   Returns whether the part was found. */
function alignPart({ mark, within }) {
  const log = document.getElementById('log');
  const rail = document.getElementById('rail');
  if (!log || !rail) return false;
  const btns = [...rail.querySelectorAll('.rail-btn')].filter((b) => !b.hidden && b.getClientRects().length > 0);
  if (!btns.length) return false;
  const top = Math.min(...btns.map((b) => b.getBoundingClientRect().top));
  const walk = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const i = n.data.indexOf(mark);
    if (i < 0 || !n.parentElement || !n.parentElement.closest(within)) continue;
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + mark.length);
    const first = r.getClientRects()[0];
    if (!first) continue;
    log.scrollTop += first.top - (top + 6);
    return true;
  }
  return false;
}

/* In the page: the distance from the log's top to the first line of the part alignPart() would find, or null. */
function topOf({ mark, within }) {
  const log = document.getElementById('log');
  if (!log) return null;
  const walk = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const i = n.data.indexOf(mark);
    if (i < 0 || !n.parentElement || !n.parentElement.closest(within)) continue;
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + mark.length);
    const first = r.getClientRects()[0];
    return first ? Math.round((first.top - log.getBoundingClientRect().top) * 10) / 10 : null;
  }
  return null;
}

/* In the page: the row being read, the first of the log's rows that reaches below its top, as { id, offset }: its id
   and how far under the log's top it starts; or, given such a reading, where that row starts now. A row is an item's,
   its id with no "-" (not the row a call's or a turn's end adds under it), as the page reads it (chat.js readingAt). */
function readingNow(was) {
  const log = document.getElementById('log');
  if (!log) return null;
  const top = log.getBoundingClientRect().top;
  if (was) {
    const row = [...log.children].find((n) => n.dataset && n.dataset.id === was.id);
    return row ? { id: was.id, offset: Math.round((row.getBoundingClientRect().top - top) * 10) / 10 } : null;
  }
  for (const n of log.children) {
    if (!n.dataset || !n.dataset.id || n.dataset.id.includes('-') || !n.getClientRects().length) continue;
    const r = n.getBoundingClientRect();
    if (r.bottom - top > 0) return { id: n.dataset.id, offset: Math.round((r.top - top) * 10) / 10 };
  }
  return null;
}

/* In the page: the rail, whether it is drawn and takes clicks and the box of its buttons; the log's column; the words of
   the log, each cut to its letters and to the boxes that clip it; those that overlap the rail's buttons; and given
   { mark, within }, the part alignPart() finds: its words in the rail's height and how far the rightmost of them ends
   from the column's right end. */
function readRail(arg) {
  const { mark, within } = arg || {};
  const log = document.getElementById('log');
  const rail = document.getElementById('rail');
  if (!log || !rail) return null;
  const r1 = (n) => Math.round(n * 10) / 10;
  const R = (b) => ({ left: r1(b.left), right: r1(b.right), top: r1(b.top), bottom: r1(b.bottom) });
  const cs = (e) => getComputedStyle(e);
  const laid = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && cs(e).display !== 'none';
  const railOn = laid(rail) && cs(rail).visibility !== 'hidden';
  const drawn = railOn && parseFloat(cs(rail).opacity) > 0.99;
  const clicks = railOn && cs(rail).pointerEvents !== 'none';
  const btns = railOn ? [...rail.querySelectorAll('.rail-btn')].filter(laid).map((b) => b.getBoundingClientRect()) : [];
  const rb = btns.length ? { left: Math.min(...btns.map((b) => b.left)), right: Math.max(...btns.map((b) => b.right)),
    top: Math.min(...btns.map((b) => b.top)), bottom: Math.max(...btns.map((b) => b.bottom)) } : null;
  const lb = log.getBoundingClientRect();
  const ls = cs(log);
  const column = { left: r1(lb.left + parseFloat(ls.paddingLeft)), right: r1(lb.left + log.clientLeft + log.clientWidth - parseFloat(ls.paddingRight)) };
  /* Where the box `e` clips what it holds: inside its borders. An inline box or one with no box of its own clips
     nothing, whatever its overflow says. */
  const clipOf = (e) => {
    const s = cs(e);
    if (s.display === 'inline' || s.display === 'contents') return null;
    if (s.overflowX === 'visible' && s.overflowY === 'visible' && s.clip === 'auto') return null;
    const b = e.getBoundingClientRect();
    const left = b.left + e.clientLeft, top = b.top + e.clientTop;
    return { left, top, right: left + e.clientWidth, bottom: top + e.clientHeight };
  };
  /* The boxes that clip `host`'s words, up to the log's own, or null where the words are not drawn at all. */
  const clipsOf = (host) => {
    const out = [];
    for (let e = host; e; e = e.parentElement) {
      const s = cs(e);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0 || /inset\(50%/.test(s.clipPath)) return null;
      const c = clipOf(e);
      if (c) out.push(c);
      if (e === log) return out;
    }
    return null;
  };
  const cut = (x, clips) => clips.reduce((a, c) => ({ left: Math.max(a.left, c.left), right: Math.min(a.right, c.right), top: Math.max(a.top, c.top), bottom: Math.min(a.bottom, c.bottom) }), x);
  const meets = (a, b) => !!a && !!b && a.right > b.left + 0.5 && a.left < b.right - 0.5 && a.bottom > b.top + 0.5 && a.top < b.bottom - 0.5;
  const pen = document.createElement('canvas').getContext('2d');
  /* The box of the part: the one `within` matches around its first text node holding `mark`. */
  let partRow = null;
  const words = [];
  const walk = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const host = n.parentElement;
    if (!host || !n.data.trim()) continue;
    if (mark && !partRow && n.data.includes(mark) && host.closest(within)) partRow = host.closest(within);
    const clips = clipsOf(host);
    if (!clips) continue;
    const hb = host.getBoundingClientRect();
    if (hb.width <= 1 || hb.height <= 1) continue;
    const s = cs(host);
    pen.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    for (const w of n.data.matchAll(/\S+/g)) {
      const mt = pen.measureText(w[0]);
      const up = Math.max(0, mt.fontBoundingBoxAscent - mt.actualBoundingBoxAscent), down = Math.max(0, mt.fontBoundingBoxDescent - mt.actualBoundingBoxDescent);
      const r = document.createRange();
      r.setStart(n, w.index);
      r.setEnd(n, w.index + w[0].length);
      for (const x of r.getClientRects()) {
        const q = cut({ left: x.left, right: x.right, top: x.top + up, bottom: x.bottom - down }, clips);
        if (q.right - q.left < 1 || q.bottom - q.top < 1) continue;
        words.push({ ...q, word: w[0], node: n });
      }
    }
  }
  const under = rb ? words.filter((w) => meets(w, rb)) : [];
  const named = (e) => (e ? `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).join('.')}` : ''}` : null);
  let part = null;
  if (mark) {
    const mine = partRow && rb ? words.filter((w) => partRow.contains(w.node) && w.bottom > rb.top + 0.5 && w.top < rb.bottom - 0.5) : [];
    const end = mine.length ? Math.max(...mine.map((w) => w.right)) : null;
    part = { found: !!partRow, row: named(partRow), inRail: mine.length, end: end === null ? null : r1(end), short: end === null ? null : r1(column.right - end),
      past: mine.filter((w) => w.right > column.right + 0.5).map((w) => ({ word: w.word, right: r1(w.right) })),
      /* Its rightmost words there, for the notes. */
      last: [...mine].sort((a, b) => b.right - a.right).slice(0, 4).map((w) => ({ word: w.word, in: named(w.node.parentElement), left: r1(w.left), right: r1(w.right), top: r1(w.top) })) };
  }
  const list = document.getElementById('outline');
  return { agent: document.body.dataset.agent || '', width: document.documentElement.clientWidth, sb: log.offsetWidth - log.clientWidth,
    listOpen: document.body.classList.contains('outline-open') && laid(list), list: laid(list) ? R(list.getBoundingClientRect()) : null,
    railOn, drawn, clicks, rail: rb ? R(rb) : null, column, words: words.length, part,
    under: under.slice(0, 8).map((w) => ({ word: w.word, in: named(w.node.parentElement), left: r1(w.left), right: r1(w.right), top: r1(w.top) })), underCount: under.length };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const where = await ext('return api.test.sidebar();').catch(() => null);
  const PART = where && PARTS[where.viewId];
  if (!check(!!PART, 'rail list narrow: the chat\'s view is in a side bar', where)) return;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key).catch(() => undefined);
  const engineWas = await was('agentTower.chat.engine');
  const claudeWas = await was('agentTower.chat.claude.channels');
  const navWas = await was('agentTower.chat.conversationNavigation');
  const bar = PART.includes('auxiliarybar') ? 'auxiliarybar' : 'sidebar';
  const barWidth = () => page.evaluate((id) => { const e = document.getElementById(`workbench.parts.${id}`); return e ? Math.round(e.getBoundingClientRect().width * 100) / 100 : 0; }, bar);
  /* Drags the side bar by its inner edge until it is within half a pixel of `want` pixels wide, and resolves to its
     width. */
  const barTo = async (want) => {
    for (let i = 0; i < 4; i++) {
      const edge = await page.evaluate((id) => {
        const e = document.getElementById(`workbench.parts.${id}`);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        const inner = id === 'auxiliarybar' ? b.left : b.right;
        const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((x) => x.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - inner) < 4);
        return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width, sign: id === 'auxiliarybar' ? -1 : 1 };
      }, bar);
      if (!edge) return 0;
      if (Math.abs(edge.width - want) < 0.5) break;
      await page.mouse.move(edge.x, edge.y);
      await page.mouse.down();
      await page.mouse.move(edge.x + edge.sign * (want - edge.width), edge.y, { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    }
    return barWidth();
  };
  /* The frame of `agent`'s page whose webview lies over the side bar. */
  const inSide = (agent, ms) => until(async () => {
    const area = await page.locator(PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== agent) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* The page's width once two reads 300 ms apart agree: its root's box, which keeps the part of a pixel that its
     clientWidth drops. */
  const pageWidth = async (fr) => {
    let last = 0;
    return await until(async () => { const v = await fr.evaluate(() => Math.round(document.documentElement.getBoundingClientRect().width * 100) / 100).catch(() => 0); const same = v > 0 && v === last; last = v; return same ? v : null; }, 10000, 300) || last;
  };
  const closeSide = () => call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => false);
  const picture = (key, opts) => {
    switch (key) {
      case 'claude 300 mine': return shot('rail-list-01-claude-300-message', opts);
      case 'claude 300 code': return shot('rail-list-02-claude-300-code', opts);
      case 'claude 400 mine': return shot('rail-list-03-claude-400-message', opts);
      case 'opencode 300 mine': return shot('rail-list-04-opencode-300-message', opts);
      case 'opencode 300 code': return shot('rail-list-05-opencode-300-code', opts);
      default: return shot('rail-list-06-opencode-400-message', opts);
    }
  };

  const pages = [
    { engine: 'claude', agent: 'Claude Code', name: 'Claude Code',
      open: async () => {
        await setting('agentTower.chat.claude.channels', [{ name: 'Rail list stand-in', program: process.execPath, args: [STAND_IN],
          env: { CLAUDE_STAND_IN_LOG: path.join(root, 'rail-list-stand-in.jsonl') } }]);
        await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
          return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder).catch(() => false);
        await setting('agentTower.chat.engine', 'claude');
        await call('await vscode.commands.executeCommand("notifications.clearAll"); ' + NEW_IN_SIDEBAR).catch(() => {});
      } },
    { engine: 'opencode', agent: 'OpenCode', name: 'OpenCode',
      open: async () => {
        await setting('agentTower.chat.engine', 'opencode');
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
      } },
  ];

  const readings = [];
  const widthBefore = await barWidth();
  await sideLeftAsFound(async () => {
    try {
      await setting('agentTower.chat.conversationNavigation', true);
      for (const p of pages) {
        await closeSide();
        await p.open();
        let chat = await inSide(p.agent, 45000);
        if (!check(!!chat, `rail list narrow: a new ${p.name} conversation shows in the side bar`, where)) continue;
        const signIn = chat.locator('.signin-root:visible');
        if (await until(async () => ((await signIn.count().catch(() => 0)) > 0) || null, 3000)) await signIn.getByRole('button', { name: 'Cancel', exact: true }).first().click().catch(() => {});
        let posted = false;
        for (const want of WIDTHS) {
          /* The frame is narrower than the side bar by about the same amount at every width. Where a screen pixel is
             more than a page pixel the drag aims half of one under `want`, the middle of the widths fits() takes, and
             moves the side bar a pixel at least: the page's width is laid on whole screen pixels, so a move of less
             than one can leave it where it was. */
          const px = await SP.screenPx(chat);
          let got = await pageWidth(chat);
          for (let i = 0; i < 6 && !fits(got, want, px); i++) {
            const b = await barWidth();
            const by = want - (px > 1 ? px / 2 : 0) - got;
            await barTo(b + (by > 0 ? Math.max(1, by) : Math.min(-1, by)));
            chat = (await inSide(p.agent, 10000)) || chat;
            got = await pageWidth(chat);
          }
          const at = `rail list narrow, ${p.name} page ${want}px wide`;
          if (!check(fits(got, want, px), `${at}: the side bar is dragged until the page is ${want} pixels wide`, { got, bar: await barWidth(), px: Math.round(px * 1000) / 1000 })) continue;
          if (!posted) {
            await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine));
            posted = true;
            /* Wait until every row is in: the log's height unchanged over three reads 300 ms apart. */
            let high = 0, same = 0;
            await until(async () => { const h = await chat.evaluate(() => (document.getElementById('log') || {}).scrollHeight || 0).catch(() => 0); same = h > 0 && h === high ? same + 1 : 0; high = h; return same >= 2 || null; }, 10000, 300);
          }
          const listTo = async (open) => {
            await chat.evaluate((o) => { const b = document.getElementById('navBtn'); if (b && !b.hidden && (b.getAttribute('aria-pressed') === 'true') !== o) b.click(); }, open).catch(() => {});
            return until(() => chat.evaluate((o) => document.body.classList.contains('outline-open') === o, open).catch(() => false), 5000, 100);
          };
          if (!check(!!(await until(async () => (await chat.evaluate(() => { const b = document.getElementById('navBtn'); return !!b && !b.hidden; }).catch(() => false)) || null, 10000)),
            `${at}: the conversation is drawn, with the rail's handle`)) continue;
          await listTo(false);
          await page.mouse.move(2, 450).catch(() => {});
          // RN1.
          const rest = await until(async () => { const x = await chat.evaluate(readRail, PARTS_READ[0]).catch(() => null); return x && !x.listOpen && !x.drawn ? x : null; }, 5000, 200)
            || await chat.evaluate(readRail, PARTS_READ[0]).catch(() => null);
          if (!check(!!rest && !rest.listOpen && rest.railOn, `${at}: with the list closed the page lays out its rail`, rest)) continue;
          check(!rest.drawn && !rest.clicks, `${at}: with the list closed and the pointer away, the rail is not drawn and takes no clicks`, { drawn: rest.drawn, clicks: rest.clicks, rail: rest.rail });
          // RN2.
          await chat.evaluate(alignPart, PARTS_READ[0]).catch(() => false);
          await sleep(300);
          const readBefore = await chat.evaluate(topOf, PARTS_READ[0]).catch(() => null);
          const rowBefore = await chat.evaluate(readingNow, null).catch(() => null);
          if (!check(!!(await listTo(true)), `${at}: the rail's handle opens the list of your messages`)) continue;
          await page.mouse.move(2, 450).catch(() => {});
          await sleep(300);
          const readOpen = await chat.evaluate(topOf, PARTS_READ[0]).catch(() => null);
          const rowOpen = rowBefore && await chat.evaluate(readingNow, rowBefore).catch(() => null);
          // RN6.
          check(!!rowBefore && !!rowOpen && Math.abs(rowOpen.offset - rowBefore.offset) <= 1,
            `${at}: as the list opens, the row being read keeps its distance from the log's top`, { before: rowBefore, after: rowOpen });
          for (const part of PARTS_READ) {
            const tag = `${at}, the list of your messages open, ${part.what} in the rail's height`;
            const aligned = await chat.evaluate(alignPart, { mark: part.mark, within: part.within }).catch(() => false);
            await sleep(300);
            const which = { mark: part.mark, within: part.within };
            const r = await until(async () => { const x = await chat.evaluate(readRail, which).catch(() => null); return x && x.listOpen && x.drawn && x.part && x.part.inRail > 0 ? x : null; }, 5000, 200)
              || await chat.evaluate(readRail, which).catch(() => null);
            readings.push({ page: p.name, want, part: part.what, r: r && { width: r.width, sb: r.sb, rail: r.rail, column: r.column, list: r.list, part: r.part, under: r.under, underCount: r.underCount } });
            if (!check(aligned && !!r && r.listOpen && !!r.part && r.part.found && r.part.inRail > 0, `${tag}: the list is open and ${part.what} is brought level with the rail`, r)) continue;
            check(r.drawn && r.clicks, `${tag}: the rail is drawn and takes clicks while the list is open`, { drawn: r.drawn, clicks: r.clicks });
            // RN3.
            check(r.part.past.length === 0, `${tag}: none of its words runs past the log's column`, { part: r.part, column: r.column });
            console.log(`  note  ${tag}: its rightmost word there ends ${r.part.short}px short of the column's end ${r.column.right}, the rail from ${r.rail && r.rail.left}; ${JSON.stringify(r.part.last)}`);
            // RN4.
            check(r.words > 0 && r.underCount === 0, `${tag}: no word of the log overlaps the rail by more than half a pixel`, { under: r.under, underCount: r.underCount, rail: r.rail, column: r.column });
            const key = `${p.engine} ${want} ${part.mark === MINE ? 'mine' : part.mark === CODE ? 'code' : ''}`;
            if ((want === 300 && (part.mark === MINE || part.mark === CODE)) || (want === 400 && part.mark === MINE)) {
              await picture(key, { features: ['rail list narrow'], part: PART,
                expect: `The chat side bar with a${p.engine === 'opencode' ? 'n OpenCode' : ' Claude Code'} conversation, the page ${want} pixels wide, the list of your messages open at the top of the log and the strip of five buttons (to the top, up, a tall one with a chevron, down, to the bottom) at the right edge, just left of the scrollbar. Level with the buttons, ${part.mark === MINE ? 'your message "Check these rows one by one: a b c d …" in its box' : 'a block of code starting "// qzcheck a b c …"'}; its lines end short of the buttons, so the buttons cover none of its letters. Not: a letter or a part of one hidden under the buttons, or the buttons gone.` });
            }
          }
          /* Closed by a click in the log, left of its column. */
          const before = await chat.evaluate(readRail, PARTS_READ[0]).catch(() => null);
          const last = PARTS_READ[PARTS_READ.length - 1];
          const readShut = await chat.evaluate(topOf, last).catch(() => null);
          const rowShut = await chat.evaluate(readingNow, null).catch(() => null);
          await chat.locator('#log').click({ position: { x: 4, y: 200 }, timeout: 5000 }).catch(() => {});
          await page.mouse.move(2, 450).catch(() => {});
          await sleep(300);
          const readShutAfter = await chat.evaluate(topOf, last).catch(() => null);
          const rowShutAfter = rowShut && await chat.evaluate(readingNow, rowShut).catch(() => null);
          const closed = await until(async () => { const x = await chat.evaluate(readRail, PARTS_READ[0]).catch(() => null); return x && !x.listOpen && !x.drawn ? x : null; }, 5000, 200)
            || await chat.evaluate(readRail, PARTS_READ[0]).catch(() => null);
          // RN5.
          if (check(!!closed && !closed.listOpen, `${at}: a click in the log closes the list`, closed && { listOpen: closed.listOpen })) {
            check(Math.abs(closed.column.left - rest.column.left) <= 0.5 && Math.abs(closed.column.right - rest.column.right) <= 0.5,
              `${at}: with the list closed again the log's column is back where it was before the list opened`, { before: rest.column, open: before && before.column, after: closed.column });
            check(!closed.drawn && !closed.clicks, `${at}: and the rail is not drawn and takes no clicks again`, { drawn: closed.drawn, clicks: closed.clicks });
            // RN6.
            check(!!rowShut && !!rowShutAfter && Math.abs(rowShutAfter.offset - rowShut.offset) <= 1,
              `${at}: as the click in the log closes the list, the row being read keeps its distance from the log's top`, { before: rowShut, after: rowShutAfter });
          }
          console.log(`  note  ${at}: column with the list closed ${JSON.stringify(rest.column)}, open ${JSON.stringify(before && before.column)}, closed again ${JSON.stringify(closed && closed.column)}`);
          console.log(`  note  ${at}: the first line of ${PARTS_READ[0].what} ${readBefore}px under the log's top before the list opened and ${readOpen}px after; the first line of ${last.what} ${readShut}px before a click in the log closed the list and ${readShutAfter}px after`);
        }
        await chat.evaluate(() => { const b = document.getElementById('navBtn'); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); }).catch(() => {});
      }
      console.log(`  note  rail-list-narrow readings ${JSON.stringify(readings)}`);
    } finally {
      await page.mouse.move(2, 450).catch(() => {});
      await closeSide();
      if (widthBefore) await barTo(widthBefore);
      await setting('agentTower.chat.engine', engineWas).catch(() => {});
      await setting('agentTower.chat.claude.channels', claudeWas).catch(() => {});
      await setting('agentTower.chat.conversationNavigation', navWas).catch(() => {});
    }
  })(t);
}

module.exports = { run, readRail, alignPart, topOf, readingNow, viewFor, fits, WIDTHS };
