// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the steps of the line naming the skills a turn read share (steps/turn-skills-*.js): readLines(), run in a chat
 * page, reads each such line under a turn's last reply as drawn, and checkLine() checks the last one against the
 * skills a step's turn read. The line (chat/media/chat.js paintSkills) follows the reply's Copy and Bookmark: "Skills:",
 * then each skill once in the order the turn read it, its name a link to its SKILL.md in the page's link colour, a dot
 * after each but the last; it stays in the reply's width and clear of the buttons, its names whole and apart, going on
 * onto more lines where the row is narrow.
 */

/* In the page: each line of skills in the log, first to last, as drawn. */
function readLines() {
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const probe = document.createElement('a');
  probe.style.color = 'var(--vscode-textLink-foreground)';
  document.body.append(probe);
  const linkInk = getComputedStyle(probe).color;
  probe.remove();
  const log = document.getElementById('log');
  const inLog = log ? box(log) : null;
  return [...document.querySelectorAll('#log .reply-skills')].map((line) => {
    const acts = line.closest('.reply-acts');
    const reply = line.closest('.msg.reply');
    const buttons = acts ? [...acts.querySelectorAll(':scope > .reply-act')].filter((b) => b.getClientRects().length) : [];
    const names = [...line.querySelectorAll('.reply-skill-name')].map((n) => ({ text: flat(n.textContent), tag: n.tagName, path: n.dataset.path || '',
      ink: getComputedStyle(n).color, box: box(n), rects: n.getClientRects().length, cut: n.scrollWidth > n.clientWidth + 1 }));
    const l = box(line);
    const r = reply ? box(reply) : null;
    const lastButton = buttons.length ? Math.max(...buttons.map((b) => box(b).right)) : -Infinity;
    const apart = names.every((a, i) => names.every((b, j) => i === j || a.box.right <= b.box.left + 0.5 || b.box.right <= a.box.left + 0.5 || a.box.bottom <= b.box.top + 0.5 || b.box.bottom <= a.box.top + 0.5));
    return {
      text: flat(line.textContent), label: flat((line.querySelector('.reply-skills-label') || {}).textContent), names, linkInk,
      shown: line.getClientRects().length > 0 && getComputedStyle(line).visibility !== 'hidden' && Number(getComputedStyle(line).opacity) > 0.5,
      lines: Math.round(l.height / parseFloat(getComputedStyle(line).lineHeight || '18')), box: l,
      inside: !!r && l.left >= r.left - 0.5 && l.right <= r.right + 0.5 && (!inLog || l.right <= inLog.right + 0.5),
      beside: l.left >= lastButton + 0.5, buttons: buttons.length, apart,
      within: names.every((n) => n.box.left >= l.left - 0.5 && n.box.right <= l.right + 0.5),
      tail: !!reply && reply.classList.contains('turn-tail'),
    };
  });
}

/*
 * Checks the last line of `lines` (readLines) against `want`, the skills of the step's turn as [name, path] in the
 * order the turn read them (a link's path ends with that path), `what` naming the page in the checks' words.
 */
function checkLine(check, lines, want, what) {
  const line = lines[lines.length - 1];
  if (!check(!!line && line.shown, `${what}: under the turn's last reply, after Copy and Bookmark, a line names the skills it read`, lines)) return null;
  check(line.label === 'Skills:' && line.names.map((n) => n.text).join(',') === want.map((w) => w[0]).join(','),
    `${what}: "Skills:", then each skill the turn read once, in the order it first read it: ${want.map((w) => w[0]).join(', ')}`, { label: line.label, names: line.names.map((n) => n.text), text: line.text });
  const samePath = (got, end) => String(got || '').replace(/\\/g, '/').endsWith(String(end).replace(/\\/g, '/'));
  check(line.names.every((n, i) => n.tag === 'A' && !!want[i] && samePath(n.path, want[i][1]) && n.ink === line.linkInk),
    `${what}: each name a link to its SKILL.md, in the page's link colour`, line.names.map((n) => ({ text: n.text, tag: n.tag, path: n.path, ink: n.ink, link: line.linkInk })));
  check(line.tail && line.buttons >= 2 && line.beside && line.inside && line.within && line.apart && line.names.every((n) => !n.cut),
    `${what}: the line is to the right of the buttons, inside the reply, its names whole and clear of each other`, line);
  return line;
}

module.exports = { readLines, checkLine };
