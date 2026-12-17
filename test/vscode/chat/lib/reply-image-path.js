// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's image named by a path relative to the conversation's folder, for test/vscode/chat/run.js, on a page of any
 * agent (chat.js imageLink): a link that opens the file in the editor, as the Claude Code panel opens it. On a Claude
 * Code page it reads "[Image: <its words>]" with no hover, as the panel's new look draws it; on an OpenCode or Codex
 * page its words, its path the hover, as OpenCode Agent Plus has it; on none the hover that web images are not loaded.
 * The reply is a made-up turn posted to the page the way the extension posts one, after the page's own checks.
 */
const fs = require('fs');
const path = require('path');
const cx = require('./cx-timeline-rows');

const NAME = 'reply-image-path.png';
const ALT = 'rel chart';
/* An 8x8 red PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC', 'base64');
const WEB_TIP = 'Web images are not loaded here. Click to open in the browser.';

/* What the page `agent` shows for the image: its link's words and its hover. */
const wanted = (agent) => (agent === 'Claude Code' ? { text: `[Image: ${ALT}]`, title: '' } : { text: ALT, title: NAME });

/* Whether the link `x` (readLink()) is drawn as on page `agent`. */
const linkShown = (x, agent) => !!x && x.text === wanted(agent).text && x.title === wanted(agent).title && x.href === NAME && x.file;

function readLink() {
  const r = [...document.querySelectorAll('#log .msg.reply')].pop();
  const a = r && r.querySelector('a.image-link');
  return a ? { text: a.textContent, title: a.getAttribute('title') || '', href: a.getAttribute('href') || '', file: a.classList.contains('image-file') } : null;
}

/* t: { call, check, until }; `f` the page, `who` its agent's name as the page has it (body[data-agent]), `folder` the
   conversation's folder. */
async function check(t, f, who, folder) {
  const { call, check: ok, until } = t;
  fs.writeFileSync(path.join(folder, NAME), PNG);
  const now = Date.now();
  const at = (s) => now - 60000 + s * 1000;
  const v = cx.viewOf([
    { type: 'userMessage', text: 'Show me the chart.', at: at(1) },
    { type: 'turnStart', turnId: 'rip1', at: at(1) },
    { type: 'text', delta: `The chart:\n\n![${ALT}](${NAME})\n`, at: at(2) },
    { type: 'turnEnd', turnId: 'rip1', reason: 'endTurn', at: at(3) },
  ], now);
  await f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  const link = await until(async () => { const x = await f.evaluate(readLink); return x && x.href === NAME ? x : null; }, 15000, 200) || await f.evaluate(readLink);
  ok(linkShown(link, who), `${who}: a reply's image at a relative path is a link "${wanted(who).text}"${wanted(who).title ? ' with its path as the hover' : ' with no hover'}, not one that says web images are not loaded`, link);
  ok(!!link && link.title !== WEB_TIP, `${who}: its hover does not say web images are not loaded here`, link);
  const tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => (x.input && x.input.uri ? x.input.uri.path : ""));');
  await f.click('#log .msg.reply a.image-link', { timeout: 8000 }).catch(() => {});
  const opened = await until(async () => { const x = await tabs(); return x.some((p) => p.endsWith(`/${NAME}`)) ? x : null; }, 15000, 300);
  ok(!!opened, `${who}: a click on it opens ${NAME} from the conversation's folder in the editor`, opened || await tabs());
  await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input && x.input.uri && x.input.uri.path.endsWith(arg)); if (t.length) await vscode.window.tabGroups.close(t); return t.length;', `/${NAME}`).catch(() => {});
}

module.exports = { check, readLink, linkShown, wanted, NAME, ALT };
