// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of an OpenCode page's Review changes (media/opencode-changes.js), from the conversation's
 * showsChanges() and sessionChanges() (src/opencode/index.js):
 *
 *   - the page says it is up ('ocChangesReady'): it is told whether to show the button, which it does once the
 *     conversation has a turn, and the figures last read for the conversation in this window ('ocChanges');
 *   - its button ('ocReview'): the changes are read (one `opencode api session.diff` in a server of its own, as
 *     sessionChanges() reads them), the page is given their figures, and they open, as a Claude Code page's do
 *     (src/host/claude-extras.js), in a multi-file diff titled "Changes: <title>", each file as it was before the
 *     conversation first changed it on the left and as it is now on the right. With none, a notification says so, and
 *     why where OpenCode took no snapshots of the conversation's folder;
 *   - a turn that ends: the figures shown are marked as maybe out of date. Nothing is read until the user opens the
 *     changes again: each reading starts an OpenCode for a second or so, which is not done for every turn.
 */
const path = require('path');
const noticeTime = require('../../../src/notice-time');
const { unreachedNotice } = require('./background');
const { sidesOf, totalsOf } = require('../opencode/session-changes');

const CHANGES_SCHEME = 'agenttowerchat-oc-changes';
const CHANGES_LIST_SCHEME = 'agenttowerchat-oc-changes-list';
/* How many characters of a conversation's title its changes tab shows. */
const TITLE_MAX = 24;
/* The most text one multi-file diff holds; the files past it are named as not compared. */
const DIFF_BUDGET = 32 * 1024 * 1024;
/* The texts of this many opened sets of changes are kept; an older tab says it is out of date. */
const KEEP_SETS = 4;
/* How many conversations keep their last figures. */
const KEPT = 200;
const SKIPPED = Object.freeze({ tooLarge: ' because it’s too large', noText: ' because OpenCode gave no text of it' });
const MAX_ERROR = 300;

/* The texts of the changes tabs open now, by their documents' uri; the sets in the order they were opened. */
const docs = new Map();
const sets = [];
let registered = null;
let users = 0;
/* Conversation id -> { totals, at, stale, note }, the figures last read in this window. */
const lastRead = new Map();

function acquire(vscode) {
  if (!registered) {
    registered = vscode.workspace.registerTextDocumentContentProvider(CHANGES_SCHEME, {
      provideTextDocumentContent: (uri) => {
        const key = uri.toString();
        return docs.has(key) ? docs.get(key) : 'This tab is out of date. Close it and review the changes again.';
      },
    });
  }
  users++;
}
function release() {
  if (--users > 0 || !registered) return;
  registered.dispose();
  registered = null;
  docs.clear();
  sets.length = 0;
}

/* "Changes: <title>", the title cut at TITLE_MAX characters, as a Claude Code page names the tab. */
function changesTitle(title) {
  const chars = [...String(title || '').replace(/\s+/g, ' ').trim()];
  return chars.length ? `Changes: ${chars.slice(0, TITLE_MAX).join('')}${chars.length > TITLE_MAX ? '…' : ''}` : 'Conversation changes';
}
/* The information line for the files that could not be compared: "Couldn’t compare a.png because OpenCode gave no
   text of it." */
function skippedLine(skipped) {
  if (!skipped.length) return '';
  const [first, ...rest] = skipped;
  const more = rest.length ? ` and ${rest.length} more file${rest.length === 1 ? '' : 's'}` : '';
  const why = !rest.length ? SKIPPED[first.why] || '' : '';
  return `Couldn’t compare ${path.basename(first.file)}${more}${why}.`;
}
/* The sentence that says why reading `r` (sessionChanges()'s answer) found no file. */
function emptyNote(r) {
  if (r && r.snapshots === false) {
    return r.repository
      ? 'OpenCode took no snapshots of this conversation’s folder, so its changes can’t be shown. OpenCode takes none while its snapshot setting is false.'
      : 'OpenCode took no snapshots of this conversation’s folder, so its changes can’t be shown. OpenCode takes them only in a Git repository.';
  }
  return 'No changes to show for this conversation.';
}
const messageOf = (e) => String((e && e.message) || e || 'unknown').slice(0, MAX_ERROR);

/*
 * conversation  the page's OpenCode conversation: cwd, on(fn), showsChanges() and sessionChanges()
 * id            its id (the conversation's own when not given)
 * post(msg)     posts to the page
 * title()       the conversation's title now
 * hasTurns()    whether the page shows a message of the conversation's (the button waits for one)
 * now()         for checks
 * Returns { onMessage(msg), review(), dispose() }, or null for a conversation that cannot give its changes.
 */
function createOpenCodeChanges({ vscode, conversation, id: given = '', post, title = () => '', hasTurns = () => true, log = () => {}, now = Date.now }) {
  const conv = conversation;
  if (!conv || typeof conv.sessionChanges !== 'function') return null;
  const id = String(given || conv.id || '');
  const say = (m) => { try { post(m); } catch (_) { /* the page has gone */ } };
  let disposed = false;
  let reading = false;
  let turned = false;
  acquire(vscode);

  const shows = () => {
    try { return (typeof conv.showsChanges !== 'function' || conv.showsChanges() === true) && (turned || hasTurns() === true); } catch (_) { return false; }
  };
  function state() {
    const r = lastRead.get(id) || null;
    return { type: 'ocChanges', shown: shows(), totals: r ? r.totals : null, at: r ? r.at : 0, stale: !!(r && r.stale), reading, note: r ? r.note : '' };
  }
  const tell = () => { if (!disposed) say(state()); };
  function keep(rec) {
    lastRead.delete(id);
    lastRead.set(id, rec);
    while (lastRead.size > KEPT) lastRead.delete(lastRead.keys().next().value);
  }

  const off = typeof conv.on === 'function' ? conv.on((ev) => {
    if (!ev || ev.type !== 'turnEnd' || disposed) return;
    turned = true;
    const r = lastRead.get(id);
    if (r && !r.stale) keep({ ...r, stale: true });
    tell();
  }) : null;

  /* Reads the changes and opens them; resolves 'opened', 'partial', 'empty', 'busy' or 'failed'. */
  async function review() {
    if (reading) return 'busy';
    reading = true;
    tell();
    let r;
    try {
      r = await conv.sessionChanges();
    } catch (e) {
      reading = false;
      tell();
      log(`reading the changes of ${id} failed: ${messageOf(e)}`);
      Promise.resolve(noticeTime.warning(vscode, unreachedNotice(e) || `The conversation’s changes could not be read: ${messageOf(e)}`)).catch(() => {});
      return 'failed';
    }
    reading = false;
    const files = r && Array.isArray(r.files) ? r.files : [];
    const note = files.length ? '' : emptyNote(r);
    keep({ totals: totalsOf(files), at: now(), stale: false, note });
    tell();
    if (!files.length) {
      Promise.resolve(noticeTime.info(vscode, note)).catch(() => {});
      return 'empty';
    }
    const base = (r && typeof r.root === 'string' && r.root) || String(conv.cwd || '');
    const set = `${now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const uris = [];
    const resources = [];
    const skipped = [];
    let budget = DIFF_BUDGET;
    for (const f of files) {
      const sides = sidesOf(f.patch);
      const size = sides ? sides.before.length + sides.after.length : 0;
      if (!sides || size > budget) { skipped.push({ file: f.file, why: sides ? 'tooLarge' : 'noText' }); continue; }
      budget -= size;
      const file = path.resolve(base, f.file);
      /* Both sides keep the file's own path, which the diff names it by and takes its language from. */
      const side = (which, text) => {
        const uri = vscode.Uri.from({ scheme: CHANGES_SCHEME, path: vscode.Uri.file(file).path, query: `${set}/${which}` });
        docs.set(uri.toString(), text);
        uris.push(uri.toString());
        return uri;
      };
      resources.push({ originalUri: f.status === 'added' ? undefined : side('before', sides.before), modifiedUri: f.status === 'deleted' ? undefined : side('now', sides.after) });
    }
    if (resources.length) {
      const source = vscode.Uri.from({ scheme: CHANGES_LIST_SCHEME, path: `/${set}` });
      sets.push({ set, uris });
      while (sets.length > KEEP_SETS) for (const u of sets.shift().uris) docs.delete(u);
      await vscode.commands.executeCommand('_workbench.openMultiDiffEditor', { multiDiffSourceUri: source, title: changesTitle(title()), resources });
    }
    const line = skippedLine(skipped);
    if (line) Promise.resolve(noticeTime.info(vscode, line)).catch(() => {});
    return resources.length ? (skipped.length ? 'partial' : 'opened') : 'empty';
  }

  return {
    onMessage(msg) {
      if (!msg || disposed) return false;
      if (msg.type === 'ocChangesReady') { tell(); return true; }
      if (msg.type === 'ocReview') { review().catch((e) => log(`opening the changes of ${id} failed: ${messageOf(e)}`)); return true; }
      return false;
    },
    review,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof off === 'function') { try { off(); } catch (_) { /* gone */ } }
      release();
    },
  };
}

/* Test hook: forgets the figures read and the open sets. */
function resetForTests() {
  lastRead.clear();
  docs.clear();
  sets.length = 0;
}

module.exports = { createOpenCodeChanges, changesTitle, skippedLine, emptyNote, CHANGES_SCHEME, CHANGES_LIST_SCHEME, resetForTests, docsForTests: docs };
