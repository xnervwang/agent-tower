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
 * keepClosedDraft({ chat, chats, drafts, engine }): chat is the closing ChatPanel, chats the window's pages, drafts the
 * window's Map of conversation id to draft, engine the conversation's engine. Returns whether a draft was kept.
 *
 * The extension host can stop and start again while the window stays (Developer: Restart Extension Host, the window's
 * first folder added, a remote connection that drops): VS Code then keeps each chat tab's page but the new host cannot
 * answer it, so the tab is closed and opened again (src/host/orphan-tabs.js), and the new page has no saved state of its
 * own, while `drafts` went with the old host. Codex's own page keeps what its box held then. So the window also writes
 * the draft each page of a conversation last saved into its workspace state, which outlives the extension host
 * (createDraftRecord), and a page of a conversation no other page here shows, whose box is empty once it has loaded,
 * gets that draft (followDrafts). A page whose box keeps nothing when it closes, a tab of Claude Code or OpenCode or an
 * empty box, takes its draft out of the record, so the record only holds what an earlier extension host would have kept
 * or what was in a box when that host stopped: for every agent the restart then only leaves the box as it was.
 */
const KEY = 'agentTower.chat.keptDrafts';
/* The conversations the record holds a draft for at most, the ones saved last, and the longest draft it holds. */
const MAX_KEPT = 50;
const MAX_TEXT = 200000;
/* How long a page that has loaded is given to say what its box holds. */
const ASK_MS = 1500;

function keepClosedDraft({ chat, chats, drafts, engine }) {
  const inSidebar = !!(chat && chat.panel && chat.panel.inSidebar === true);
  if ((engine !== 'codex' && !inSidebar) || !chat || !chat.conversation || !drafts) return false;
  const id = String(chat.conversation.id || '');
  if (!id) return false;
  for (const c of chats || []) if (c !== chat && !c.disposed && c.conversation && c.conversation.id === id) return false;
  const text = typeof chat.keptDraft === 'string' ? chat.keptDraft : '';
  if (!text.trim()) { drafts.delete(id); return false; }
  drafts.set(id, text);
  return true;
}

/*
 * The drafts of this window's conversations in `memo`, the workspace state: { [conversation id]: { text, at } }.
 * get(id) is the draft or ''; set(id, text) records it, a blank text taking it out. Only the MAX_KEPT saved last are
 * kept.
 */
function createDraftRecord({ memo, max = MAX_KEPT, now = Date.now } = {}) {
  const usable = !!memo && typeof memo.get === 'function' && typeof memo.update === 'function';
  const read = () => {
    let v = null;
    try { v = usable ? memo.get(KEY) : null; } catch (_) { v = null; }
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  };
  const write = (all) => {
    if (!usable) return;
    try { Promise.resolve(memo.update(KEY, Object.keys(all).length ? all : undefined)).catch(() => {}); } catch (_) { /* not kept */ }
  };
  return {
    get(id) {
      const e = read()[String(id || '')];
      return e && typeof e.text === 'string' ? e.text : '';
    },
    set(id, text) {
      const k = String(id || '');
      if (!k) return;
      const all = { ...read() };
      if (typeof text !== 'string' || !text.trim()) {
        if (!Object.prototype.hasOwnProperty.call(all, k)) return;
        delete all[k];
        write(all);
        return;
      }
      const t = text.slice(0, MAX_TEXT);
      if (all[k] && all[k].text === t) return;
      all[k] = { text: t, at: now() };
      const ids = Object.keys(all);
      if (ids.length > max) {
        ids.sort((a, b) => (Number(all[a] && all[a].at) || 0) - (Number(all[b] && all[b].at) || 0));
        for (const old of ids.slice(0, ids.length - max)) delete all[old];
      }
      write(all);
    },
  };
}

/*
 * Follows the drafts of `chat`'s page in `record`: what the page saves goes into the record, and once the page has
 * loaded with an empty box, while no other page of the conversation is open in `chats`, the record's draft goes into
 * it. close(kept) is for when the page closes, with what keepClosedDraft answered for it: a draft not kept is taken out
 * of the record, unless another page of the conversation stays open.
 */
function followDrafts({ chat, panel, record, chats, askMs = ASK_MS }) {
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
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'draftKept') record.set(id, typeof m.text === 'string' ? m.text : '');
      else if (m.type === 'ready') restore();
    });
  }
  return {
    close(kept) {
      if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } sub = null; }
      if (record && id && kept !== true && !others()) record.set(id, '');
    },
  };
}

module.exports = { keepClosedDraft, createDraftRecord, followDrafts, KEY, MAX_KEPT };
