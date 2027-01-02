// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On every agent's page, a message that did not come from the user folds to one line, as the Claude Code panel's new
 * look draws a message another conversation or a subagent sent: small grey words in the middle of the log, like its
 * notices' lines, "Message from <name>: <its first words>" and a chevron; a click shows the whole message under the
 * line. A scheduled wake-up's prompt folds this way ("Scheduled wake-up", with what fired it in the line's hover)
 * except on a Claude Code page, and a scheduled task's message as well (`Scheduled task "<its name>"`, the item's
 * `scheduled`, which its hover names as what sent it), and so do a message from another conversation, one a subagent
 * of this conversation sent, and the report a subagent handed back. Your messages, those a supervisor passed on for you
 * among them, the messages Agent Tower passes on (from a group chat's members or a background session) and a hand-off,
 * the one Agent Tower brings and one another conversation passed on alike, keep their box. A wake-up's line begins a
 * turn of the log, as the Claude Code panel begins one at a prompt the program fired, which is never pinned; the other
 * lines sit inside the turn they come in (chat.js pinBegins). The page loads it as window.LineMsg before chat.js; the
 * tests require it.
 *
 * lineOf(item, zh, mark) gives what a user item's line shows: { kind, icon, label, preview, tip }, or null for one that
 * keeps its box; `zh` for a page whose badges are in Chinese, 'zh-tw' where they are in Traditional Chinese and true or
 * 'zh' where in Simplified. With `mark` (a Claude Code page) a scheduled prompt keeps
 * its box, headed by what fired it (chat.js paintFired); one the program fired without sending its text gets a line
 * with `mark` true and what fired it as its label ("Scheduled task started"): the Claude Code panel heads such a
 * prompt's box with those words alone, so there is nothing to open. paint(entry, item, { doc, zh, time, mark }) puts
 * that line in front of the row of user item `item` (`entry.el`, which holds the message's box after it), or takes it
 * off: the row is marked `line-msg` while it has one, `line-open` while the message shows under it; the line is a
 * button that Enter and Space press too, which says whether it is open. While the message is open, the line names only
 * who sent it: the first words are the message's own and show whole under it, as the Claude Code panel's row drops its
 * preview while it is open. A mark's line is no button and opens nothing, its row marked `line-mark` and its chevron
 * hidden. Returns whether the row has the line.
 *
 * taskLabel(name, zh) and taskTip(name, zh) are a scheduled task's words, for its line here and for the head and the
 * badge chat.js gives its box (paintWakeup): `Scheduled task "<name>"`, or "Scheduled task" for one with no name, and
 * that the task sent it, not the user.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LineMsg = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const oneLine = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  const WAKE = Object.freeze({ en: 'Scheduled wake-up', zh: '定时唤醒', 'zh-tw': '排程喚醒' });
  const FROM_PROGRAM = new Set(['peer', 'subagent-message', 'subagent-report']);
  const WAKE_TIP = Object.freeze({ en: 'Sent by the wake-up this conversation set, not by you', zh: '这条消息由这个对话设下的定时唤醒发出，不是你发的',
    'zh-tw': '這則訊息由這個對話設定的排程喚醒送出，不是你傳的' });
  const TASK = Object.freeze({ en: 'Scheduled task', zh: '定时任务', 'zh-tw': '排程任務' });
  /* The key of the words above for `zh`: 'zh-tw' for Traditional Chinese, 'zh' for any other Chinese, 'en' for none. */
  const keyOf = (zh) => (zh === 'zh-tw' ? 'zh-tw' : zh ? 'zh' : 'en');
  const taskLabel = (name, zh) => {
    const n = oneLine(name);
    if (zh === 'zh-tw') return n ? `${TASK['zh-tw']}「${n}」` : TASK['zh-tw'];
    if (zh) return n ? `${TASK.zh}“${n}”` : TASK.zh;
    return n ? `${TASK.en} "${n}"` : TASK.en;
  };
  const taskTip = (name, zh) => {
    const n = oneLine(name);
    if (zh === 'zh-tw') return n ? `這則訊息由排程任務「${n}」送出，不是你傳的` : '這則訊息由排程任務送出，不是你傳的';
    if (zh) return n ? `这条消息由定时任务“${n}”发出，不是你发的` : '这条消息由定时任务发出，不是你发的';
    return n ? `Sent by the scheduled task "${n}", not by you` : 'Sent by a scheduled task, not by you';
  };

  function lineOf(item, zh = false, mark = false) {
    if (!item || item.kind !== 'user') return null;
    if (item.wakeup === true) {
      const preview = oneLine(item.text);
      const task = typeof item.scheduled === 'string';
      const tip = task ? taskTip(item.scheduled, zh) : [oneLine(item.fired), WAKE_TIP[keyOf(zh)]].filter(Boolean).join(' · ');
      const named = task ? taskLabel(item.scheduled, zh) : WAKE[keyOf(zh)];
      if (mark && !preview) return { kind: 'wake', icon: 'clock', label: zh || task ? named : oneLine(item.fired) || WAKE.en, preview: '', tip, mark: true };
      if (mark) return null;
      return { kind: 'wake', icon: 'clock', label: named, preview, tip };
    }
    const s = item.sender && typeof item.sender === 'object' ? item.sender : null;
    if (!s || item.supervisor || s.handoff === true || !FROM_PROGRAM.has(item.origin)) return null;
    const sub = s.kind === 'subagent';
    const name = oneLine(s.title) || (sub ? 'Subagent' : 'another conversation');
    const report = item.origin === 'subagent-report';
    const label = `${report ? 'Report from' : 'Message from'} ${name}`;
    const what = sub ? (report ? 'The report a subagent of this conversation handed back' : 'A message a subagent of this conversation sent while it ran')
      : 'A message from another conversation';
    return { kind: sub ? 'subagent' : 'message', icon: sub ? 'hubot' : 'comment', label, preview: oneLine(item.text), tip: `${what}, not one you typed` };
  }

  const make = (doc, tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };

  function paint(entry, item, { doc, zh = false, time = '', mark = false } = {}) {
    const line = lineOf(item, zh, mark);
    const row = entry.el;
    if (!line) {
      if (entry.lineHead) { entry.lineHead.remove(); entry.lineHead = null; }
      entry.lineMark = false;
      row.classList.remove('line-msg', 'line-open', 'line-mark');
      delete row.dataset.line;
      return false;
    }
    if (!entry.lineHead) {
      const h = make(doc, 'div', 'line-head');
      h.icon = make(doc, 'i', 'codicon line-icon');
      h.icon.setAttribute('aria-hidden', 'true');
      h.time = make(doc, 'span', 'time line-time');
      /* Who sent it and its first words, cut together at the column's edge. */
      h.words = make(doc, 'span', 'line-words');
      h.label = make(doc, 'span', 'line-label');
      h.colon = doc.createTextNode('');
      h.preview = make(doc, 'span', 'line-preview');
      h.words.append(h.label, h.colon, h.preview);
      h.chev = make(doc, 'i', 'codicon codicon-chevron-right line-chev');
      h.chev.setAttribute('aria-hidden', 'true');
      h.append(h.icon, h.time, h.words, h.chev);
      const toggle = () => { if (entry.lineMark) return; entry.lineOpen = !entry.lineOpen; paintOpen(entry); };
      h.addEventListener('click', toggle);
      h.addEventListener('keydown', (e) => { if (!entry.lineMark && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } });
      entry.lineHead = h;
    }
    const h = entry.lineHead;
    if (row.firstChild !== h) row.prepend(h);
    entry.lineMark = line.mark === true;
    if (entry.lineMark) {
      entry.lineOpen = false;
      h.removeAttribute('role');
      h.tabIndex = -1;
    } else {
      h.setAttribute('role', 'button');
      h.tabIndex = 0;
    }
    h.chev.hidden = entry.lineMark;
    h.icon.className = `codicon codicon-${line.icon} line-icon`;
    put(h.time, time);
    h.time.hidden = !time;
    put(h.label, line.label);
    put(h.preview, line.preview);
    h.lang = line.kind === 'wake' && zh ? (zh === 'zh-tw' ? 'zh-TW' : 'zh-CN') : 'en';
    if (h.title !== line.tip) h.title = line.tip;
    row.classList.add('line-msg');
    row.classList.toggle('line-mark', entry.lineMark);
    row.dataset.line = line.kind;
    paintOpen(entry);
    return true;
  }
  function paintOpen(entry) {
    const open = entry.lineOpen === true;
    entry.el.classList.toggle('line-open', open);
    const h = entry.lineHead;
    if (!h) return;
    if (entry.lineMark) h.removeAttribute('aria-expanded');
    else h.setAttribute('aria-expanded', open ? 'true' : 'false');
    const colon = h.preview.textContent && !open ? ': ' : '';
    if (h.colon.textContent !== colon) h.colon.textContent = colon;
    h.preview.hidden = open;
  }

  return { lineOf, paint, taskLabel, taskTip, WAKE, WAKE_TIP, TASK };
}));
