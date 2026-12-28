// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 830,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await src('return src.removeOther() && src.removeThird();');
    await conversations([]);
    await src('return src.configure(arg);', { sessionsNotice: { text: 'Codex was not found on this machine.', actions: [{ label: 'Install Codex', command: 'agentTowerTest.installPlugin' }] } });
    await showSessions('agentTower.sessions');
    const empty = await until(() => sl.evaluate(() => { const e = [...document.querySelectorAll('.sl-empty')].find((x) => !x.classList.contains('sl-hidden')); const n = document.querySelector('.sl-notice'); return e && n && { empty: e.textContent, note: n.innerText }; }), 10000, 300);
    check(!!empty && empty.empty === 'No conversations yet' && /Codex was not found on this machine\./.test(empty.note) && /Install Codex/.test(empty.note),
      'with no conversation the list says so, and an agent\'s note is shown above it with its button', empty);
    /* The agent's logo stays beside the first line of its note's words, at the list's width and in lists narrower than
       its words and the logo fit beside each other with the words' usual room (session-list-page.css .sl-notice). */
    const logoBeside = await sl.evaluate(() => {
      const n = document.querySelector('.sl-notice');
      const img = n && n.querySelector('.sl-logo-img'), text = n && n.querySelector('.sl-note-text');
      if (!img || !text) return null;
      const at = (w) => {
        n.style.width = w ? `${w}px` : '';
        const i = img.getBoundingClientRect(), t = text.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(text);
        const first = range.getClientRects()[0] || t;
        return { width: Math.round(n.getBoundingClientRect().width), logo: [Math.round(i.left), Math.round(i.top), Math.round(i.right), Math.round(i.bottom)],
          firstLine: [Math.round(first.left), Math.round(first.top), Math.round(first.bottom)],
          beside: i.right <= first.left + 0.5 && i.top < first.bottom && i.bottom > first.top };
      };
      const r = [at(0), at(200), at(150)];
      n.style.width = '';
      return r;
    }).catch((e) => String(e));
    check(Array.isArray(logoBeside) && logoBeside.every((r) => r.beside),
      'the note\'s logo is beside the first line of its words, in this list and in ones 200 and 150 pixels wide, not on a line of its own above them', logoBeside);
    await look('sessions-empty', { expect: 'The list with no conversations: the New bar and no filter button under it, a note with the Codex logo saying "Codex was not found on this machine." with an Install Codex button, and No conversations yet below.' }, sidebarBox());
    await src('return src.configure(arg);', { sessionsNotice: null, ran: [] });
    await sl.locator('.sl-note-btn').filter({ hasText: 'Install Codex' }).click().catch(() => {});
    await src('return src.configure(arg);', { sessionsNotice: null });
  })(); },
};
