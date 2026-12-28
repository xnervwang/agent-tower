// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Conversations view, a tab of its own in the panel: one row per conversation of this workspace, and under it its
 * questions and its `doing` rows. src/conversations.js builds the list.
 *
 * The host sets `source` ({ id, label }) on each row, `briefs` when that source lists 'brief' in its features, and `icon`:
 * the letter icon of the row's state when its source gives one for each state (rowIcon), with more than one source
 * registered or for a supervisor's row, or else, with more than one source, its logo when that can be drawn
 * (src/sourceicons.js).
 *
 * A conversation's row shows its activity as the row's icon and, while it has a reply the user has not read, an envelope
 * at the row's end. The envelope is a file decoration badge on the row's `resourceUri`, which VS Code
 * draws after the title and keeps in view when a long title is cut; `decorations` is the provider the host registers.
 * A conversation a scheduled task will send to (`alarm` on the row, which the host sets from
 * src/scheduled-tasks/alarms.js, as for the session list's rows) has the alarm clock in the same badge, before the
 * envelope when it has both: two characters, the most VS Code takes. The resource's scheme names the marks (MARK_SCHEMES),
 * so that each combination has an address of its own, the envelope alone keeping the one it had.
 *
 * Clicking a conversation shows its brief in the Answer view when its source supports briefs, and goes to the
 * conversation otherwise. The arrow at the row's end goes to the conversation either way.
 */
const vscode = require('vscode');
const { ageSince } = require('./workplan-view');
const { textFor } = require('./conversations-text');
const { envelope, onEnvelopeChange } = require('./envelope');
const { keyPart, stewardIconOf } = require('./sources');
const titleMarks = require('./title-marks');

/* The icon for each of the session list's dots (src/session-rules.js dotOf): red for a dialog or a question waiting for
   the user, green for a turn running, hollow green for background work only. A conversation with no dot has a blank of
   the same size, so its title stays where the others' are. The tooltip names the activity, for a reader who cannot tell
   the colours apart. */
const LOOK = {
  red: ['circle-filled', 'charts.red'],
  green: ['circle-filled', 'charts.green'],
  greenRing: ['circle', 'charts.green'],
  '': ['blank', ''],
};
const UNSEEN_SCHEME = 'agent-tower-unseen';
/* The scheme of a row's resource for each combination of its marks, and the marks each names. */
const MARK_SCHEMES = Object.freeze({ [UNSEEN_SCHEME]: { alarm: false, unseen: true }, 'agent-tower-alarm': { alarm: true, unseen: false },
  'agent-tower-alarm-unseen': { alarm: true, unseen: true }, 'agent-tower-wake': { alarm: true, unseen: false, command: true },
  'agent-tower-wake-unseen': { alarm: true, unseen: true, command: true } });
/* A conversation only a command's result wakes has marks of its own, whose hover says so (c.alarmWords). */
const schemeOf = (c) => (c.alarm === true ? `agent-tower-${c.alarmWords ? 'wake' : 'alarm'}${c.unseen === true ? '-unseen' : ''}` : UNSEEN_SCHEME);

/* The row icon states a dot stands for (src/sources.js ROW_ICON_STATES), as the session list's rows read them, and
   those of a conversation that is not running: the framed icon with the same dot, as the session list draws one that is
   not started (src/page/session-list-page.js rowLogo). */
const DOT_STATE = { '': 'stopped', green: 'working', red: 'waiting', greenRing: 'background' };
const NOT_RUNNING = { stopped: 'closed', working: 'closedWorking', background: 'closedWorking', waiting: 'closedWaiting' };
/*
 * Row `c`'s icon: its source's icon (`icons`, src/sources.js rowIconsOf) of the state its dot and whether it runs give
 * (`running`, and `alive` false for one whose program has stopped though its page is open),
 * the letter icon its chat tab and its session list row have, as { light, dark } of uri(file); a supervisor's row the
 * supervisor's icon of that state, or the plain one when the source gives no supervisor icons. Undefined for a source
 * with no such icons. A tree row's label is text, so this icon is the one place on the row where the supervisor's
 * gold icon (chat/src/host/logo.js) can go, as its tab and its session list row have it.
 */
function rowIcon(icons, c, uri) {
  if (!icons || !c) return undefined;
  const lit = DOT_STATE[c.dot] || 'stopped';
  const state = c.running === false || c.alive === false ? NOT_RUNNING[lit] : lit;
  const files = (c.steward === true && icons[stewardIconOf(state)]) || icons[state];
  return files ? { light: uri(files.light), dark: uri(files.dark) } : undefined;
}

/*
 * The question a row is asking, in the shape the Answer view is handed it in. Built in one place, so the question the
 * reader clicked and the one handed back on a later pass (AnswerView.revise) cannot differ in shape. `userAt`, when
 * the conversation last took a message from the user, and `activeAt`, when it was last active, tell the view when to
 * read the answers in its record again.
 */
function questionOf(c, q, from = (c.source && c.source.id) || c.sourceId || '') {
  return {
    sourceId: from, sessionId: c.sessionId, row: q.row, rowTitle: q.title, question: q.question, note: q.note,
    detail: q.detail, since: q.since, conversation: c.title, running: c.running, userAt: c.lastUserAt || 0, activeAt: c.since || 0,
    open: { sourceId: from, sessionId: c.sessionId, cwd: c.cwd, title: c.title },
  };
}

/* How a conversation's brief is named in the Answer view. Unlike a question's name it has two parts, so the two can
   never be the same. */
const briefKey = (sourceId, sessionId) => 'brief:' + keyPart(sourceId || '') + '/' + keyPart(sessionId);

/* The argument of showBrief for conversation `c`, built in one place so that the page opened by a click and the one
   revised on a later pass have the same shape. */
function briefOf(c, from = (c.source && c.source.id) || c.sourceId || '') {
  return {
    key: briefKey(from, c.sessionId), sourceId: from, sessionId: c.sessionId, title: c.title, state: c.state, turn: c.turn,
    running: c.running, lastActiveAt: c.since, hasPlan: c.hasPlan, brief: c.brief || null, top: c.top || [],
    doing: c.doing, questions: c.questions.map((q) => questionOf(c, q, from)),
    open: { sourceId: from, sessionId: c.sessionId, cwd: c.cwd, title: c.title },
  };
}

class ConversationsProvider {
  constructor() {
    this._emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._emitter.event;
    this.data = { running: [], stopped: [] };
    /* The conversation the Work plan view shows, which heads the list whether it runs or not. */
    this.front = { sourceId: '', sessionId: '' };
    this.problem = '';
    this.lang = 'en';
    this.signature = '';
    const badges = new vscode.EventEmitter();
    this._badges = badges;
    this.decorations = {
      onDidChangeFileDecorations: badges.event,
      provideFileDecoration: (uri) => {
        const m = uri && Object.prototype.hasOwnProperty.call(MARK_SCHEMES, uri.scheme) ? MARK_SCHEMES[uri.scheme] : null;
        if (!m) return undefined;
        const t = textFor(this.lang);
        return new vscode.FileDecoration((m.alarm ? titleMarks.ALARM : '') + (m.unseen ? envelope(vscode) : ''),
          [m.alarm ? (m.command ? t.alarmCommand : t.alarm) : '', m.unseen ? t.unseen : ''].filter(Boolean).join('\n'));
      },
    };
    this._theme = onEnvelopeChange(vscode, () => badges.fire(undefined));
  }

  dispose() {
    this._theme.dispose();
  }

  setFront(sourceId, sessionId) {
    const next = { sourceId: String(sourceId || ''), sessionId: String(sessionId || '') };
    if (next.sourceId === this.front.sourceId && next.sessionId === this.front.sessionId) return false;
    this.front = next;
    this._emitter.fire();
    return true;
  }

  isFront(c) {
    return !!this.front.sessionId && c.sessionId === this.front.sessionId
      && ((c.source && c.source.id) || c.sourceId || '') === this.front.sourceId;
  }

  /* Returns whether the tree changed; ages are part of the comparison. */
  set(data, problem = '', lang = 'en', now = Date.now()) {
    this.data = data || { running: [], stopped: [] };
    this.problem = problem || '';
    /* VS Code keeps a decoration until told it changed, and the badge's tooltip is in the view's language. */
    if (lang !== this.lang) { this.lang = lang; this._badges.fire(undefined); }
    const ages = [];
    for (const c of this.data.running.concat(this.data.stopped)) {
      ages.push(ageSince(c.since, now));
      for (const r of c.doing.concat(c.questions)) ages.push(ageSince(r.since, now));
    }
    const signature = JSON.stringify([this.problem, lang, this.data.running, this.data.stopped, ages]);
    if (signature === this.signature) return false;
    this.signature = signature;
    this._emitter.fire();
    return true;
  }

  getChildren(element) {
    const isFront = (c) => this.isFront(c);
    if (!element) {
      const first = this.data.running.find(isFront) || this.data.stopped.find(isFront);
      const rows = (first ? [first] : []).concat(this.data.running.filter((c) => c !== first)).map((c) => ({ kind: 'conversation', c }));
      if (this.data.stopped.some((c) => c !== first)) rows.push({ kind: 'stopped' });
      if (this.problem) rows.unshift({ kind: 'problem' });
      return rows;
    }
    if (element.kind === 'stopped') return this.data.stopped.filter((c) => !isFront(c)).map((c) => ({ kind: 'conversation', c }));
    if (element.kind === 'conversation') {
      const c = element.c;
      return c.questions.map((q) => ({ kind: 'question', c, q })).concat(c.doing.map((d) => ({ kind: 'doing', c, d })));
    }
    return [];
  }

  /* The element getChildren() puts `element` under, which TreeView.reveal() walks up; undefined for a top row. A
     conversation not running sits under the Stopped group unless it is the one in front. */
  getParent(element) {
    if (!element || (element.kind !== 'conversation' && element.kind !== 'question' && element.kind !== 'doing')) return undefined;
    if (element.kind !== 'conversation') return { kind: 'conversation', c: element.c };
    return !this.isFront(element.c) && this.data.stopped.includes(element.c) ? { kind: 'stopped' } : undefined;
  }

  /* The row of question `row` of conversation (`sourceId`, `sessionId`), as getChildren() gives it, or null while the
     tree does not list that question. */
  questionElement(sourceId, sessionId, row) {
    for (const c of this.data.running.concat(this.data.stopped)) {
      if (c.sessionId !== sessionId || ((c.source && c.source.id) || c.sourceId || '') !== sourceId) continue;
      const q = c.questions.find((x) => x.row === row);
      return q ? { kind: 'question', c, q } : null;
    }
    return null;
  }

  getTreeItem(element) {
    const t = textFor(this.lang);
    if (element.kind === 'problem') {
      const item = new vscode.TreeItem(t.problem);
      item.id = 'conversations/!problem';
      item.iconPath = new vscode.ThemeIcon('warning', new vscode.ThemeColor('charts.orange'));
      item.tooltip = this.problem;
      return item;
    }
    if (element.kind === 'stopped') {
      const item = new vscode.TreeItem(t.stopped(this.data.stopped.filter((c) => !this.isFront(c)).length), vscode.TreeItemCollapsibleState.Collapsed);
      item.id = 'conversations/!stopped';
      item.iconPath = new vscode.ThemeIcon('history');
      return item;
    }
    const c = element.c;
    const from = c.source && c.source.id ? c.source : null;
    const sourceId = from ? from.id : c.sourceId || '';
    const target = { sourceId, sessionId: c.sessionId, cwd: c.cwd, title: c.title };
    const open = { command: 'agentTower.openConversation', title: 'Go to the conversation', arguments: [target] };
    /* Encoded so that ('a', 'b/c') and ('a/b', 'c') give different ids. */
    const where = (c.running ? '' : 'stopped/') + keyPart(sourceId) + '/' + keyPart(c.sessionId);
    if (element.kind === 'conversation') {
      const kids = c.questions.length + c.doing.length;
      const expanded = c.running && (c.state === 'needs' || c.state === 'prompt' || c.state === 'working');
      const item = new vscode.TreeItem(titleMarks.withoutMarks(c.title) || c.title, !kids ? vscode.TreeItemCollapsibleState.None
        : expanded ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
      item.id = 'conversations/' + where;
      const activity = ['working', 'background', 'waiting'].includes(c.activity) ? c.activity : 'stopped';
      const [icon, color] = LOOK[LOOK[c.dot] ? c.dot : ''];
      item.iconPath = (from && c.icon) || new vscode.ThemeIcon(icon, color ? new vscode.ThemeColor(color) : undefined);
      if (c.unseen === true || c.alarm === true) item.resourceUri = vscode.Uri.from({ scheme: schemeOf(c), path: '/' + where });
      /* VS Code cuts a description from its end when the row is too narrow, so the counts come first: nothing else on
         the row shows them, and the icon and the envelope already show most of the state. */
      item.description = [c.questions.length ? t.questions(c.questions.length) : '', c.hasPlan ? t.open(c.open) : '',
        c.unknown ? t.unknown(c.unknown) : '', t.state[c.state], c.hasPlan ? '' : t.noPlan].filter(Boolean).join(' · ');
      item.tooltip = [c.title, from ? from.label : '', t.state[c.state], t.activity[activity], c.alarm === true ? c.alarmWords || t.alarm : '', c.unseen === true ? t.unseen : '',
        c.cwd ? t.folder(c.cwd) : '', c.unknown ? t.unknownTip(c.unknown) : ''].filter(Boolean).join('\n');
      item.contextValue = 'agentTowerConversation';
      item.command = c.briefs
        ? { command: 'agentTower.showBrief', title: 'Show where it stands', arguments: [briefOf(c, sourceId)] } : open;
      return item;
    }
    if (element.kind === 'question') {
      const q = element.q;
      const item = new vscode.TreeItem(`${q.row}. ${q.question}`);
      item.id = `conversations/${where}/?${q.row}`;
      item.iconPath = new vscode.ThemeIcon('question', new vscode.ThemeColor('charts.yellow'));
      item.description = t.asked(ageSince(q.since));
      item.tooltip = `${q.question}\n\n${q.row}. ${q.title}`;
      item.command = { command: 'agentTower.answerQuestion', title: 'Answer it', arguments: [questionOf(c, q, sourceId)] };
      return item;
    }
    const d = element.d;
    const item = new vscode.TreeItem(`${d.row}. ${d.title}`);
    item.id = `conversations/${where}/>${d.row}`;
    const busy = (c.turn || c.state) === 'working';
    item.iconPath = busy ? new vscode.ThemeIcon('play', new vscode.ThemeColor('charts.blue'))
      : new vscode.ThemeIcon('debug-pause', new vscode.ThemeColor('descriptionForeground'));
    item.description = busy ? t.doing(ageSince(d.since)) : t.lastWorked(ageSince(c.since));
    item.tooltip = `${d.row}. ${d.title}\n\n${item.description}`;
    item.command = open;
    return item;
  }
}

module.exports = { ConversationsProvider, questionOf, briefOf, briefKey, rowIcon, LOOK, UNSEEN_SCHEME, MARK_SCHEMES };
