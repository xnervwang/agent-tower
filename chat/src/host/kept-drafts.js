// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The text left unsent in a Codex conversation's message box when its last page in this window closes, kept for the
 * next page of it, as Codex's own panel keeps it. A page's own saved state goes with its tab, so the page tells its
 * panel the draft each time it saves it (media/chat.js saveDraft, 'draftKept', which src/ui/chat-panel.js keeps as
 * keptDraft), and when the page closes this puts that text with the drafts the window gives the next page of the
 * conversation it opens (index.js `drafts`, which that page's box takes through compose()). While another page of the
 * conversation stays open, that page has the box, and nothing is kept. Claude Code's and OpenCode's tabs keep none.
 *
 * The sidebar shows one conversation at a time in one view, whose page goes when the sidebar goes to another
 * conversation, as from its home page or Implement with Codex: there each agent's draft is kept, so that it is back in
 * its own box when the sidebar shows its conversation again, and no other conversation's box gets it (media/chat.js
 * keeps the draft it saves for its own conversation).
 *
 * keepClosedDraft({ chat, chats, drafts, engine, text }): chat is the closing ChatPanel, chats the window's pages, drafts
 * the window's Map of conversation id to draft, engine the conversation's engine, and text, when given, the draft in
 * place of the last one the page told its panel, as one the page sends after its panel closed (followDrafts). Returns
 * whether a draft was kept.
 *
 * The extension host can stop and start again while the window stays (Developer: Restart Extension Host, the window's
 * first folder added, a remote connection that drops): VS Code then keeps each chat tab's page but the new host cannot
 * answer it, so the tab is closed and opened again (src/host/orphan-tabs.js), and the new page has no saved state of its
 * own, while `drafts` went with the old host. Codex's own page keeps what its box held then. So the window also writes
 * the draft each page of a conversation last saved into the extension's global state, which outlives the extension
 * host (createDraftRecord), and a page of a conversation no other page here shows, whose box is empty once it has
 * loaded, gets that draft (followDrafts). Not the workspace state: adding the first folder to a window with none makes
 * it another workspace, with a workspace state of its own, as its extension host starts again; a conversation's id
 * names it alone, and one window at a time has it open. A page whose box keeps nothing when it closes, a tab of Claude
 * Code or OpenCode or an empty box, takes its draft out of the record, so the record only holds what an earlier
 * extension host would have kept or what was in a box when that host stopped: for every agent the restart then only
 * leaves the box as it was.
 */
/* Each conversation's draft is a key of its own, so that windows writing at the same time do not undo each other. */
const KEY = 'agentTower.chat.keptDraft:';
/* The conversations the record holds a draft for at most, the ones saved last, and the longest draft it holds. */
const MAX_KEPT = 50;
const MAX_TEXT = 200000;
/* How long a page that has loaded is given to say what its box holds. */
const ASK_MS = 1500;
/* How long the page of a panel that closed while its webview stays is listened to for its draft. The sidebar's page of
   the conversation it left stays on the screen until the next one's page is shown, which src/ui/page-rebuild.js makes
   happen within 3 seconds of that page's ask, built again twice at most. */
const LATE_MS = 10000;

function keepClosedDraft({ chat, chats, drafts, engine, text: given }) {
  const inSidebar = !!(chat && chat.panel && chat.panel.inSidebar === true);
  if ((engine !== 'codex' && !inSidebar) || !chat || !chat.conversation || !drafts) return false;
  const id = String(chat.conversation.id || '');
  if (!id) return false;
  for (const c of chats || []) if (c !== chat && !c.disposed && c.conversation && c.conversation.id === id) return false;
  const text = typeof given === 'string' ? given : typeof chat.keptDraft === 'string' ? chat.keptDraft : '';
  if (!text.trim()) { drafts.delete(id); return false; }
  drafts.set(id, text);
  return true;
}

/*
 * The drafts of the conversations in `memo`, the global state, a key `${KEY}<conversation id>` each holding
 * { text, at }. get(id) is the draft or ''; set(id, text) records it, a blank text taking it out. Only the MAX_KEPT saved
 * last are kept.
 */
function createDraftRecord({ memo, max = MAX_KEPT, now = Date.now } = {}) {
  const usable = !!memo && typeof memo.get === 'function' && typeof memo.update === 'function';
  const read = (k) => {
    let v = null;
    try { v = usable ? memo.get(k) : null; } catch (_) { v = null; }
    return v && typeof v === 'object' && !Array.isArray(v) && typeof v.text === 'string' ? v : null;
  };
  const write = (k, v) => {
    try { Promise.resolve(memo.update(k, v)).catch(() => {}); } catch (_) { /* not kept */ }
  };
  /* Drops the drafts saved first beyond `max`. */
  const trim = () => {
    let keys = [];
    try { keys = typeof memo.keys === 'function' ? memo.keys().filter((k) => typeof k === 'string' && k.startsWith(KEY)) : []; } catch (_) { keys = []; }
    if (keys.length <= max) return;
    const at = (k) => Number((read(k) || {}).at) || 0;
    keys.sort((a, b) => at(a) - at(b));
    for (const k of keys.slice(0, keys.length - max)) write(k, undefined);
  };
  return {
    get(id) {
      const e = id ? read(KEY + String(id)) : null;
      return e ? e.text : '';
    },
    set(id, text) {
      if (!usable || !id) return;
      const k = KEY + String(id);
      const was = read(k);
      if (typeof text !== 'string' || !text.trim()) {
        if (was) write(k, undefined);
        return;
      }
      const t = text.slice(0, MAX_TEXT);
      if (was && was.text === t) return;
      write(k, { text: t, at: now() });
      if (!was) trim();
    },
  };
}

/*
 * Follows the drafts of `chat`'s page in `record`: what the page saves goes into the record, and once the page has
 * loaded with an empty box, while no other page of the conversation is open in `chats`, the record's draft goes into
 * it. close(kept, keep) is for when the page closes, with what keepClosedDraft answered for it: a draft not kept is
 * taken out of the record, unless another page of the conversation stays open.
 *
 * The panel asks its page to save its draft as it closes (src/ui/chat-panel.js dispose), and where the webview stays,
 * as the sidebar's does when it goes to another conversation, the page is still there a while and may be typed into:
 * for `lateMs` the drafts that page sends, by its own id (chat.pageId), are taken as keepClosedDraft would take them as
 * it closes, keep(text) saying whether the draft is kept, and go into this conversation's record, never another's.
 */
function followDrafts({ chat, panel, record, chats, askMs = ASK_MS, lateMs = LATE_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const id = String((chat && chat.conversation && chat.conversation.id) || '');
  const others = () => [...(chats || [])].some((c) => c !== chat && !c.disposed && c.conversation && c.conversation.id === id);
  let asking = false;
  function restore() {
    if (!id || !record || asking || chat.disposed || others()) return;
    const text = record.get(id);
    if (!text || typeof chat.draftText !== 'function') return;
    asking = true;
    Promise.resolve(chat.draftText(askMs)).catch(() => '').then((now) => {
      asking = false;
      if (chat.disposed || others() || String(now || '').trim() || record.get(id) !== text) return;
      chat.compose({ draft: text });
    });
  }
  let sub = null;
  if (id && record && panel && panel.webview && typeof panel.webview.onDidReceiveMessage === 'function') {
    sub = panel.webview.onDidReceiveMessage((m) => {
      /* Not the draft of a page another panel built in the same webview, as the sidebar's page of the conversation shown
         before (src/ui/chat-panel.js ownsMessage). */
      if (!m || typeof m.type !== 'string' || (typeof chat.ownsMessage === 'function' && !chat.ownsMessage(m))) return;
      if (m.type === 'draftKept') record.set(id, typeof m.text === 'string' ? m.text : '');
      else if (m.type === 'ready') restore();
    });
  }
  let late = null, lateTimer = null;
  const offLate = () => {
    if (lateTimer) clearTimer(lateTimer);
    lateTimer = null;
    if (late) { try { late.dispose(); } catch (_) { /* gone */ } late = null; }
  };
  return {
    close(kept, keep) {
      if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } sub = null; }
      if (record && id && kept !== true && !others()) record.set(id, '');
      const own = chat && typeof chat.pageId === 'string' ? chat.pageId : '';
      if (!record || !id || !own || typeof keep !== 'function' || late) return;
      /* A tab's webview has gone with the tab. */
      try {
        late = panel.webview.onDidReceiveMessage((m) => {
          if (!m || m.type !== 'draftKept' || m.pageId !== own || others()) return;
          const text = typeof m.text === 'string' ? m.text : '';
          let k = false;
          try { k = keep(text) === true; } catch (_) { k = false; }
          record.set(id, k ? text : '');
        });
      } catch (_) { late = null; return; }
      lateTimer = setTimer(offLate, lateMs);
      if (lateTimer && typeof lateTimer.unref === 'function') lateTimer.unref();
    },
  };
}

module.exports = { keepClosedDraft, createDraftRecord, followDrafts, KEY, MAX_KEPT, LATE_MS };
