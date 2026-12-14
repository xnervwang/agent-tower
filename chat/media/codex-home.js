// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's part of the chat sidebar's home page (chat/src/host/chat-sidebar.js draws the page, which embeds this file
 * with codex-composer.js and codex-chrome.js, whose menus and words it shares with a conversation's page). While Codex
 * is the agent of new conversations (homeCodex) the page has what Codex's own sidebar has around its message box:
 *
 *   the settings button   at the top: Codex settings, Keyboard shortcuts
 *   "+" and "@"            one menu, as on a conversation's page: Add (Files and folders, Goal, Plan mode), Plugins
 *                          (Codex's for the window's folder, asked of the host the first time, homePlugins), and Files,
 *                          whose row puts an @ in the box; with words after an @, the rows whose name holds them and the
 *                          files found for them (homeFiles), a file picked going in as @<path>
 *   the approval mode      its menu with Codex's question and Learn more
 *   Goal                   the words of the message become the new conversation's goal: a Goal chip, the goal
 *                          placeholder, and Clear goal in the toolbar
 *   the model button       "5.5 High", the model and effort the new conversation runs; its popup is Codex's effort box:
 *                          the effort's name, the model under it (which opens the list of models Codex lists, a model
 *                          picked there taking its effort as Codex's composer gives it, codex-chrome.js pickEffort),
 *                          Reset to default while the choice is explicit, and a stop per effort Codex's model controls
 *                          offer; while the model and effort are a
 *                          pair of Codex's default slider and the choice is not explicit, the pair in one line and a
 *                          stop per pair of that slider (codex-chrome.js sliderOf); Persistent, for a model that takes
 *                          it, a round button after the track, which goes back to the effort it came from when clicked
 *                          again (codex-chrome.js persistentApart); Ultra or Persistent picked while the choice is
 *                          explicit, Codex's "Consumes usage limits faster" in the model's place for a while
 *                          (codex-chrome.js usageNote); the slider dragged and pulled towards Persistent
 *                          (pickerDrag), the speeds of the model at the head's left (homeSpeeds), the experimental
 *                          models in a section of the list; while Codex lists its models the button loads, and once
 *                          they could not be listed it is Retry loading models (codex-chrome.js modelPillState)
 *   IDE context            what every chat page shares (homeIde), drawn only while it is on, as on Codex's home page:
 *                          a click turns it off and /ide on again; Codex's two-line hover; turned on or off on another
 *                          chat page, it follows at once (homeIdeState)
 *   "/"                    at the start of the box, the rows of Codex's home page's slash menu, with its words, the ones
 *                          whose name holds the words after the "/": Feedback (the Share feedback dialog, sent by the
 *                          host once the user says yes, homeFeedback), Goal, IDE context, Init where the host says the
 *                          folder takes one and no goal is set (homeInit: the host says AGENTS.md is there already, or
 *                          starts a conversation with Codex's request to write it, with what the page picked), MCP (the
 *                          servers' list, homeMcp), Plan mode and Status (Codex's /status box without a conversation,
 *                          homeStatus); a note the host gives shows at the top of the page (homeToast)
 *   the information and    after the approval mode, as on a conversation's page: the information button opens a box
 *   chime buttons          saying no conversation is started in the page yet, its rows copied with a click
 *                          (homeCopy); the chime button mutes and unmutes the chimes every chat page shares
 *                          (homeSound), with a chime as they come back on, and follows them changed elsewhere
 *                          (homeTools); each is left out where its agentTower.chat setting turns it off. They stay
 *                          in the toolbar's row while the row keeps ROW_KEEP px between them and the model, so that the
 *                          model and IDE context never give up their words for them, else they go to a line of their own
 *                          under the row, coming back once the row has the room they took plus ROW_AGAIN (placeTools)
 *   a narrow toolbar       as Codex's composer: the approval mode only its icon while the page is no wider than 472px,
 *                          the model and IDE context only theirs once the row has no room for their words (the
 *                          page's CSS); the approval mode's hover "Change permissions", the model's "Select model" or,
 *                          while the choice is explicit, "Select effort", with Ctrl+Shift+M, which opens its box
 *
 * What was picked goes with the message (picks()): the mode, plan mode, goal, model, effort, IDE context, the files
 * picked and those named by an @ still in the text, and the plugins named by an @ still in it.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => require('./codex-composer.js') : () => root.CodexComposer, node ? () => require('./codex-chrome.js') : () => root.CodexChrome);
  if (node) module.exports = api;
  else root.CodexHome = api;
}(typeof self !== 'undefined' ? self : this, (composerOf, chromeOf) => {
  const MAX_PICKED = 50;
  const SETTINGS_ROWS = Object.freeze([{ id: 'settings', label: 'Codex settings' }, { id: 'shortcuts', label: 'Keyboard shortcuts' }]);
  const PLACEHOLDER = 'Do anything';
  /* The icon each approval mode shows when the toolbar has room for no words, as its menu draws it (codex-chrome.js
     MODE_ICONS, drawn in the page's own icons). */
  const MODE_ICONS = Object.freeze({ ask: 'person', 'auto-review': 'shield', 'full-access': 'warning', custom: 'gear' });
  /* The hovers of the toolbar's buttons, in Codex's words: the approval mode's, and the model's with its key. */
  const MODE_HOVER = Object.freeze(['Change permissions']);
  const MODEL_KEY = 'Ctrl+Shift+M';
  const modelHover = (explicit) => [explicit ? 'Select effort' : 'Select model', MODEL_KEY];

  /* The "+" menu's rows: Add's three, the plugins, then Files. */
  function plusRows({ plan = false, plugins = [] } = {}) {
    return composerOf().plusItems({ plugins, adds: { files: true, goal: true, plan: true, planOn: plan } });
  }
  /* The "@" being typed: at the start or after a space, then no space up to the caret. */
  function atToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /(^|\s)@([^\s@]*)$/.exec(t.slice(0, at));
    return m ? { start: at - m[2].length - 1, end: at, query: m[2] } : null;
  }
  /* The picked files and plugins whose @ token is still in `text`. */
  function namedIn(text, refs) {
    const has = composerOf().hasToken;
    return (Array.isArray(refs) ? refs : []).filter((r) => r && r.token && has(text, r.token));
  }
  /* The model a new conversation runs after `id` was picked while `from` ran at `effort`: its effort as Codex's
     composer gives it (codex-chrome.js pickEffort). */
  function pickModel(models, id, effort, from) {
    const list = Array.isArray(models) ? models : [];
    const m = list.find((x) => x && x.id === id);
    if (!m) return null;
    const was = list.find((x) => x && x.id === from) || null;
    return { model: m.id, effort: chromeOf().pickEffort({ from: was, effort, to: m }) };
  }
  /*
   * How well a name answers the words typed after the "/", as Codex's slash menu scores its commands: the words are a
   * pattern that may start anywhere in the name, each later letter of it either going on from the one before or
   * starting a later word of the name ("pm" is Plan mode, "ic" IDE context), a run started inside a word only when it
   * is three letters long or ends the pattern; a space or * in the words matches any run of letters. score(name) is 0
   * for a name that does not answer; else at least 1, the more for a match at the name's start, at a word's start, in
   * the same case and with fewer runs and skipped words, the less the longer the name.
   */
  const SEPARATORS = ' _-:+./\\';
  const isAlnum = (c) => /[a-z0-9]/i.test(c || '');
  const isUpper = (c) => !!c && c.toUpperCase() === c && c.toLowerCase() !== c;
  const isLower = (c) => !!c && c.toLowerCase() === c && c.toUpperCase() !== c;
  const isDigit = (c) => !!c && c >= '0' && c <= '9';
  const isAny = (c) => c === ' ' || c === '*';
  /* Whether name[i] starts a word: a letter or digit after one that is not, a capital after a small letter (or the last
     capital of a run before a small letter), or a digit after a letter. */
  function wordStart(name, i) {
    if (i < 0 || i >= name.length || !isAlnum(name[i])) return false;
    if (i === 0) return true;
    const before = name[i - 1];
    if (!isAlnum(before)) return true;
    return isUpper(name[i]) ? !isUpper(before) || (i + 1 < name.length && isLower(name[i + 1])) : isDigit(name[i]);
  }
  /* Where the degree counts a word as starting: wordStart, the name's start, or after a digit. */
  const startsHere = (name, i) => i === 0 || isDigit(name[i - 1]) || wordStart(name, i);

  function slashMatcher(words) {
    const pat = `*${String(words || '').trim()}`.split('');
    const n = pat.length;
    const upper = pat.map(isUpper);
    const lower = pat.map(isLower);
    const separator = pat.map((c) => SEPARATORS.includes(c));
    const key = [];
    let anyLetter = false;
    let capitalAfter = false;
    let smallLetter = false;
    pat.forEach((c, i) => {
      if (lower[i]) smallLetter = true;
      if (anyLetter && upper[i]) capitalAfter = true;
      if (!isAny(c)) { anyLetter = true; key.push(c.toLowerCase(), c.toUpperCase()); }
    });
    const mixed = smallLetter && capitalAfter;
    const hasDot = pat.includes('.');
    const any = (i) => i >= 0 && i < n && isAny(pat[i]);
    const is = (i, c) => i >= 0 && i < n && pat[i] === c;
    const same = (i, c) => pat[i] === c || pat[i].toLowerCase() === c || pat[i].toUpperCase() === c;
    const indexOf = (name, from, i) => {
      for (let k = from; k < name.length; k++) if (name[k] === pat[i].toUpperCase() || name[k] === pat[i].toLowerCase()) return k;
      return -1;
    };
    function wordStartOf(name, i, from) {
      if (from >= name.length || (mixed && lower[i] && !(i > 0 && separator[i - 1]))) return -1;
      const plain = !isAlnum(pat[i]);
      for (let k = from; ;) {
        k = indexOf(name, k, i);
        if (k < 0) return -1;
        if (plain || wordStart(name, k)) return k;
        k += 1;
      }
    }
    const nextOf = (name, from, i) => (is(i - 1, '*') || separator[i] ? indexOf(name, from, i) : wordStartOf(name, i, from));
    const noDotBetween = (name, from, to, i) => {
      if (to < 0) return -1;
      if (hasDot && !is(i - 1, '.')) for (let k = from; k < to; k++) if (name[k] === '.') return -1;
      return to;
    };
    const longest = (name, i, at) => {
      if (at >= name.length || !same(i, name[at])) return 0;
      let len = 1;
      while (at + len < name.length && i + len < n) {
        const c = name[at + len];
        if (!same(i + len, c)) { if (isDigit(pat[i + len]) && isDigit(pat[i + len - 1]) && isDigit(c)) return 0; break; }
        len += 1;
      }
      return len;
    };
    const inWord = (name, i, at) => is(i - 1, '*') && !any(i + 1) && isAlnum(name[at]) && !wordStart(name, at);
    /* The runs are kept last first; a run that ends where the next begins becomes one with it. */
    const prepend = (runs, at, len) => {
      if (!runs.length) return [{ start: at, end: at + len }];
      const last = runs[runs.length - 1];
      if (last.start === at + len) runs[runs.length - 1] = { start: at, end: last.end };
      else runs.push({ start: at, end: at + len });
      return runs;
    };
    let failed = null;
    function wildcards(name, i, at) {
      if (at < 0) return null;
      if (!any(i)) return i === n ? [] : fragment(name, i, at);
      let k = i;
      do k += 1; while (any(k));
      return k === n ? [] : skipping(name, k, nextOf(name, at, k), true);
    }
    function skipping(name, i, at, loose) {
      if (at < 0) return null;
      const memo = (i * (name.length + 1) + at) * 2 + (loose ? 1 : 0);
      if (failed && failed.has(memo)) return null;
      let best = 0;
      for (let k = at; k >= 0;) {
        const len = !upper[i] || isUpper(name[k]) || wordStart(name, k) || !mixed ? longest(name, i, k) : 0;
        if (len > best) {
          if (!inWord(name, i, k)) best = len;
          const found = inside(name, i, k, len);
          if (found) return found;
        }
        const next = nextOf(name, k + 1, i);
        k = loose ? next : noDotBetween(name, k + 1, next, i);
      }
      (failed || (failed = new Set())).add(memo);
      return null;
    }
    function fragment(name, i, at) {
      const len = longest(name, i, at);
      return len ? inside(name, i, at, len) : null;
    }
    function inside(name, i, at, len) {
      const least = inWord(name, i, at) ? 3 : 1;
      for (let k = least; k < len; k++) {
        if (upper[i + k] && pat[i + k] !== name[at + k]) {
          const found = wildcards(name, i + k, wordStartOf(name, i + k, at + k));
          if (found) return prepend(found, at, k);
        }
      }
      if (i + len >= n) return [{ start: at, end: at + len }];
      for (let k = len; k >= least || (k > 0 && any(i + k)); k--) {
        let found = null;
        if (any(i + k)) found = wildcards(name, i + k, at + k);
        else {
          const next = noDotBetween(name, at + k, nextOf(name, at + k + 1, i + k), i + k);
          if (next >= 0) found = skipping(name, i + k, next, false);
        }
        if (found) return prepend(found, at, k);
      }
      return null;
    }
    function runs(name) {
      if (name.length < key.length / 2) return null;
      const lastPair = key.length - 2;
      if (lastPair >= 0 && !name.includes(key[lastPair]) && !name.includes(key[lastPair + 1])) return null;
      let got = 0;
      for (let k = 0; k < name.length && got < key.length; k++) {
        if (name[k] !== key[got] && name[k] !== key[got + 1]) continue;
        const before = n - 2;
        if (got === lastPair && before >= 0 && isAlnum(pat[before + 1]) && !any(before) && (k === 0 || !same(before, name[k - 1])) && !wordStart(name, k)) continue;
        got += 2;
      }
      if (got < key.length) return null;
      failed = null;
      return wildcards(name, 0, 0);
    }
    function caseScore(i, sawCapital, runStart, atWord, c) {
      if (runStart && atWord && lower[i]) return -10;
      if (c === pat[i]) return upper[i] ? 50 : atWord ? 1 : 0;
      return atWord || (lower[i] && sawCapital) ? -1 : 0;
    }
    function degree(name) {
      const found = runs(name);
      if (!found) return null;
      if (!found.length) return 0;
      const first = found[found.length - 1];
      let cases = 0;
      let at = -1;
      let skipped = 0;
      let pos = first.start;
      let sawCapital = false;
      for (let r = found.length - 1; r >= 0; r--) {
        const run = found[r];
        for (let k = pos; k < run.start; k++) skipped += startsHere(name, k) ? 1 : 0;
        for (let k = run.start; k < run.end; k++) {
          pos = k + 1;
          const c = name[k];
          at = pat.findIndex((p, j) => j > at && (p === c.toLowerCase() || p === c.toUpperCase()));
          if (at < 0) break;
          const word = startsHere(name, k);
          if (word) sawCapital = c === pat[at] && upper[at];
          cases += caseScore(at, sawCapital, k === run.start && run !== first, word, c);
        }
      }
      const s = first.start;
      const pathBefore = /[/\\]/.test(name.slice(0, s));
      const atWordStart = s === 0 || (wordStart(name, s) && !wordStart(name, s - 1));
      return (atWordStart ? 1000 : 0) + cases - found.length - 10 * skipped + (pathBefore ? 0 : 2) + (s === 0 ? 10001 : 0) + (found[0].end === name.length ? 1 : 0);
    }
    return (name) => {
      if (!String(words || '').trim()) return 0;
      const d = degree(String(name || ''));
      return d == null ? 0 : Math.max(1, 10 * d - String(name || '').length);
    };
  }
  /* A command's score: the best of its title's and its id's (Codex's ids, which `match` keeps for the rows here). */
  function slashScore(words, row) {
    const score = slashMatcher(words);
    return Math.max(score(row.name), score(row.match || row.id));
  }

  /*
   * The rows of Codex's slash menu the home page has, in its words and its order, for the words after the "/": all of
   * them by name with none, else those that answer the words (slashScore), the best first and then by name, as Codex's
   * menu orders its one group. Init only where Codex's home page offers it: in a folder of a project (`init`, as the
   * host says) and without a goal. MCP opens a list of its own.
   */
  function slashRows(query, { ide = true, plan = false, goal = false, init = false } = {}) {
    const q = String(query || '').trim();
    const rows = [
      { id: 'feedback', name: 'Feedback', description: 'Send feedback about this chat', icon: 'feedback' },
      { id: 'goal', name: 'Goal', description: 'Set a goal to keep pursuing', icon: 'target' },
      { id: 'ide', match: 'ide-context', name: 'IDE context', description: chromeOf().ideSlashWords(ide), icon: 'code' },
      ...(init && !goal ? [{ id: 'init', name: 'Init', description: 'Create an AGENTS.md file with instructions for Codex', icon: 'doc' }] : []),
      { id: 'mcp', name: 'MCP', description: 'Show MCP server status', icon: 'server', submenu: true },
      { id: 'plan', match: 'plan-mode', name: 'Plan mode', description: plan ? 'Turn plan mode off' : 'Turn plan mode on', icon: 'bulb' },
      { id: 'status', name: 'Status', description: 'Show chat ID, context usage, and rate limits', icon: 'status' },
    ];
    const picked = !q ? rows : rows.map((r) => ({ r, s: slashScore(q, r) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || (a.r.name < b.r.name ? -1 : a.r.name > b.r.name ? 1 : 0)).map((x) => x.r);
    return picked.map(({ match, ...r }) => ({ ...r, kind: 'slash', group: '' }));
  }
  /* The MCP list's rows, as Codex's home page lists its servers: each by name, on or off, and how it signs in, none to
     pick; a row saying it is loading, could not load or there are none. */
  function mcpRows(m) {
    if (!m) return [{ id: 'loading', label: 'Loading MCP status…' }];
    if (m.error) return [{ id: 'error', label: 'Unable to load MCP status' }];
    const list = (Array.isArray(m.servers) ? m.servers : []).filter((s) => s && s.name);
    if (!list.length) return [{ id: 'empty', label: 'No MCP servers configured' }];
    return list.map((s) => ({ id: `mcp-server:${s.name}`, label: String(s.name), description: String(s.state || ''), secondary: String(s.how || '') }));
  }
  /* The home page's /status rows: Codex's /status without the conversation's, as Codex's home page shows it. */
  function homeStatusRows(st, now) {
    return composerOf().statusRows(st, now).filter((r) => !(r.kind === 'text' && /^Session/.test(r.label) && !r.value));
  }
  /* How long a note stays at the top of the page, as Codex's notes stay. */
  const TOAST_MS = 4000;
  /* The Share feedback dialog's words, the same on a conversation's page (codex-composer.js). */
  const FEEDBACK_WORDS = composerOf().FEEDBACK_WORDS;
  /* The "/" being typed at the start of the box, up to the caret with no space. */
  function slashToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /^\/([^\s/]*)$/.exec(t.slice(0, at));
    return m ? { start: 0, end: at, query: m[1] } : null;
  }
  /* The information button's box on the home page, where no conversation is started yet. */
  const INFO_ROWS = Object.freeze([Object.freeze({ label: 'Thread', value: 'no conversation started in this page yet' })]);
  /* The information and chime buttons' names, as on a conversation's page. */
  const INFO_TITLE = 'About this conversation';
  const chimeTitle = (on) => (on ? 'Chimes when a turn ends or Codex waits for you. Click to mute.' : 'Chimes are muted. Click to turn them on.');
  /* The room the information and chime buttons leave in the toolbar's row to stay there, and the more they want to come
     back to it once they are on their own line. */
  const ROW_KEEP = 8;
  const ROW_AGAIN = 16;
  /* The room between the information and chime buttons, as between Codex's controls (the page's CSS). */
  const TOOLS_GAP = 5;
  /* The model button's words, as a conversation's pill has them: "5.5 High". */
  function modelLabel(info, model, effort) {
    const known = ((info && info.models) || []).find((x) => x && x.id === model) || null;
    const w = chromeOf().modelWords(model, known, effort);
    return [w.model, w.effort].filter(Boolean).join(' ');
  }
  /* What goes with the message from what was picked. */
  function picksOf(H, text) {
    if (!H.codex) return {};
    const refs = namedIn(text, H.refs);
    const files = [...H.files.map((f) => f.path), ...refs.filter((r) => r.path && !r.mention).map((r) => r.path)];
    const mentions = refs.filter((r) => r.mention).map((r) => ({ ...r.mention }));
    return {
      mode: H.mode, plan: H.plan, files: [...new Set(files)].slice(0, MAX_PICKED),
      ...(H.goal ? { goal: true } : {}),
      ...(H.model ? { model: H.model, effort: H.effort } : {}),
      ...(H.ide !== null ? { ide: H.ide } : {}),
      ...(mentions.length ? { mentions } : {}),
    };
  }

  /* ---------- the page ---------- */

  function create(deps) {
    const { api, box } = deps;
    if (typeof document !== 'object' || !document) return null;
    const $ = (id) => document.getElementById(id);
    const CH = chromeOf();
    const CC = composerOf();
    const H = { codex: null, mode: '', plan: false, goal: false, files: [], refs: [], model: '', effort: '', picked: false, explicit: null, ide: null, plugins: null, found: [], foundFor: null, speeds: null,
      tools: { info: false, sound: { shown: false, on: true } } };
    const form = $('home'), tools = $('homeTools'), gear = $('homeSettings'), chips = $('homeChips'), pop = $('homePop');
    const addBtn = $('homeAdd'), modeBtn = $('homeMode'), goalBtn = $('homeGoal'), modelBtn = $('homeModel'), ideBtn = $('homeIde');
    const infoBtn = $('homeInfo'), soundBtn = $('homeSound'), infoBox = $('homeInfoBox'), line = $('homeToolsLine'), gapEl = tools ? tools.querySelector('.home-tools-gap') : null;
    const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ICONS = deps.icons || {};
    const svg = (name) => { const s = node('span', 'home-glyph'); s.innerHTML = ICONS[name] || ''; return s; };
    let seq = 0;

    const modeName = (v) => { const m = ((H.codex && H.codex.modes) || []).find((x) => x.value === v); return m ? CH.approvalWord(m.name) : ''; };
    /* 'loading' or 'failed' while Codex has not listed its models (the host's modelState), '' once it has. */
    const modelState = () => (H.codex && !H.codex.model && ['loading', 'failed'].includes(H.codex.modelState) ? H.codex.modelState : '');
    const modelInfo = () => (H.codex && H.codex.model) || null;
    /* A toolbar button's icon, shown when the row has no room for its words, then its words. */
    const iconWords = (btn, iconName, words) => {
      const ico = svg(iconName);
      ico.classList.add('home-ico');
      btn.replaceChildren(ico, node('span', 'home-words', words));
    };
    const fitOf = (btn) => btn.closest('.home-fit');
    const sizeTo = (btn, words) => { const f = fitOf(btn); if (!f) return; f.hidden = btn.hidden; const z = f.querySelector('.home-fit-size'); if (z && z.textContent !== words) z.textContent = words; };
    function paint() {
      const on = !!H.codex;
      gear.hidden = !on; tools.hidden = !on; form.classList.toggle('codex', on);
      if (!on) { box.placeholder = PLACEHOLDER; closeInfo(); return; }
      const mode = modeName(H.mode);
      iconWords(modeBtn, MODE_ICONS[H.mode] || 'gear', mode);
      modeBtn.hidden = !mode;
      modeBtn.classList.toggle('warn', H.mode === 'full-access');
      modeBtn.setAttribute('aria-label', 'Approval mode: ' + mode);
      goalBtn.hidden = !H.goal;
      const label = H.model ? modelLabel(modelInfo(), H.model, H.effort) : '';
      /* While Codex has not listed its models the button says so, as Codex's composer (codex-chrome.js modelPillState). */
      const state = modelState();
      modelBtn.hidden = !label && !state;
      /* Codex's loading bar keeps its width while the row is short, the IDE context giving up its words first. */
      if (fitOf(modelBtn)) fitOf(modelBtn).classList.toggle('home-fit-loading', state === 'loading');
      if (state) {
        const ico = svg('gauge');
        ico.classList.add('home-ico');
        CH.modelPillState(modelBtn, state, { icon: ico, words: 'home-words' });
        sizeTo(modelBtn, state === 'failed' ? CH.MODEL_STATE_WORDS.retry : '');
      } else {
        CH.modelPillState(modelBtn, 'ready');
        iconWords(modelBtn, 'gauge', label);
        sizeTo(modelBtn, label);
        /* Named by its words, as Codex's is, which names its popup too; also when a narrow page shows only its icon. */
        modelBtn.setAttribute('aria-label', label || 'Model');
      }
      /* IDE context only while it is on, as on Codex's home page. */
      ideBtn.hidden = H.ide !== true;
      if (!ideBtn.querySelector('.home-words')) iconWords(ideBtn, 'code', 'IDE context');
      sizeTo(ideBtn, 'IDE context');
      ideBtn.removeAttribute('aria-pressed');
      ideBtn.setAttribute('aria-label', CH.IDE_OFF);
      if (infoBtn) { infoBtn.hidden = !H.tools.info; if (infoBtn.hidden) closeInfo(); }
      if (soundBtn) {
        const s = H.tools.sound;
        soundBtn.hidden = !s.shown;
        soundBtn.classList.toggle('muted', !s.on);
        soundBtn.title = chimeTitle(s.on);
        soundBtn.setAttribute('aria-label', chimeTitle(s.on));
        soundBtn.setAttribute('aria-pressed', s.on ? 'true' : 'false');
      }
      box.placeholder = H.goal ? CH.placeholderOf({ goal: true }) : PLACEHOLDER;
      const list = [...(H.goal ? [{ key: 'goal', label: 'Goal' }] : []), ...(H.plan ? [{ key: 'plan', label: 'Plan mode' }] : []), ...H.files.map((f, i) => ({ key: 'f' + i, label: f.name, title: f.path }))];
      chips.replaceChildren(...list.map((c) => {
        const chip = node('span', 'home-chip');
        if (c.title) chip.title = c.title;
        const x = node('button', '', '×');
        x.type = 'button';
        x.setAttribute('aria-label', 'Remove ' + c.label);
        x.addEventListener('click', () => { if (c.key === 'plan') H.plan = false; else if (c.key === 'goal') H.goal = false; else H.files.splice(Number(c.key.slice(1)), 1); paint(); box.focus(); });
        chip.append(node('span', '', c.label), x);
        return chip;
      }));
      chips.hidden = !list.length;
      placeTools();
    }

    /* ---- the information and chime buttons: in the row while it has room for them, else on a line of their own ---- */
    let toolsAt = '';
    let toolsNeed = -1;
    function intoRow() {
      if (!infoBtn || !soundBtn) return;
      if (infoBtn.parentElement !== tools) { modeBtn.after(infoBtn, soundBtn); }
      if (line) line.hidden = true;
      form.classList.remove('home-two-lines');
    }
    function intoLine() {
      if (!infoBtn || !soundBtn || !line) return;
      if (infoBtn.parentElement !== line) line.append(infoBtn, soundBtn);
      line.hidden = false;
      form.classList.add('home-two-lines');
    }
    function placeTools() {
      if (!infoBtn || !soundBtn || !line || !gapEl) return;
      if (!H.codex || (infoBtn.hidden && soundBtn.hidden)) { intoRow(); toolsAt = ''; return; }
      /* The room left between the row's buttons on the left and the model and IDE context on the right, as Codex's
         composer measures it between its two groups: the gap, and what the model's box has beyond its words (its slot
         past 1px); none once either shows only its icon. */
      const room = () => {
        /* The TOOLS_GAP between the two buttons in the row is not counted against it, so that they go to their line and
           come back at the widths Codex's composer moves them. */
        let n = gapEl.getBoundingClientRect().width + (soundBtn.parentElement === tools && !infoBtn.hidden && !soundBtn.hidden ? TOOLS_GAP : 0);
        for (const b of [modelBtn, ideBtn]) {
          const fit = b && !b.hidden ? fitOf(b) : null;
          const slot = fit ? fit.querySelector('.home-fit-slot') : null;
          if (!slot) continue;
          const w = slot.getBoundingClientRect().width;
          if (w < 1) return -1;
          n += w - 1;
        }
        return n;
      };
      const theirs = () => [infoBtn, soundBtn].reduce((n, b) => n + (b.hidden ? 0 : b.getBoundingClientRect().width + 4), 0);
      if (toolsAt === 'row') {
        intoRow();
        const left = room();
        if (left >= ROW_KEEP) return;
        intoLine();
        toolsAt = 'line';
        const out = room();
        toolsNeed = Math.max(0, out - left, out - ROW_KEEP + 1);
        return;
      }
      intoLine();
      toolsAt = 'line';
      const free = room();
      /* Not while the model shows only its icon even without them, nor before the row has the room they took. */
      if (free < 0 || (toolsNeed >= 0 && free < toolsNeed + ROW_KEEP + ROW_AGAIN)) return;
      intoRow();
      const after = room();
      if (after >= ROW_KEEP) { toolsAt = 'row'; toolsNeed = Math.max(0, free - after); return; }
      intoLine();
      toolsNeed = Math.max(0, free - after, free - ROW_KEEP + 1, theirs() - ROW_KEEP - ROW_AGAIN);
    }
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => placeTools()).observe(form);
    else window.addEventListener('resize', () => placeTools());

    /* ---- popups: one at a time ---- */
    let popFor = null;
    let menu = null;
    function closePop(refocus) {
      if (pop.hidden) return;
      pop.hidden = true;
      pop.replaceChildren();
      pop.className = 'home-pop';
      /* What the model popup (pickerShell) put on the box, for the next popup. */
      pop.removeAttribute('role');
      pop.removeAttribute('tabindex');
      pop.removeAttribute('aria-labelledby');
      for (const k of ['cxView', 'cxSide']) delete pop.dataset[k];
      for (const k of ['left', 'top', 'right', 'bottom']) pop.style[k] = '';
      menu = null;
      const a = popFor;
      popFor = null;
      if (a) a.setAttribute('aria-expanded', 'false');
      if (refocus && a) a.focus();
    }
    function place(anchor, above) {
      const a = anchor.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(above ? a.left : a.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)) + 'px';
      pop.style.top = Math.max(8, above ? a.top - pop.offsetHeight - 6 : a.bottom + 4) + 'px';
    }
    function show(anchor, cls, above, focusFirst) {
      popFor = anchor;
      if (anchor) anchor.setAttribute('aria-expanded', 'true');
      pop.className = `home-pop${cls ? ' ' + cls : ''}`;
      pop.hidden = false;
      place(anchor || box, above);
      const first = pop.querySelector('.home-item:not(:disabled)');
      if (first && focusFirst) first.focus();
    }
    /* rows: [{ id, label, description?, current? }]; head: { text, learn } of the mode menu. */
    function openList(anchor, rows, onPick, { above = false, head = null } = {}) {
      const again = popFor === anchor;
      closePop(false);
      if (again) return;
      if (head) {
        const t = node('div', 'home-pop-title');
        t.append(node('span', '', head.text));
        if (head.learn) { const l = node('button', '', 'Learn more'); l.type = 'button'; l.addEventListener('click', () => { closePop(false); api.postMessage({ type: 'homeLearn' }); }); t.append(l); }
        pop.append(t);
      }
      for (const r of rows) {
        const b = node('button', 'home-item');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        const words = node('span', 'home-words');
        words.append(node('span', 'home-name', r.label));
        if (r.description) words.append(node('span', 'home-desc', r.description));
        b.append(words, node('span', 'home-check', r.current ? '✓' : ''));
        b.addEventListener('click', () => { closePop(true); onPick(r); });
        pop.append(b);
      }
      show(anchor, '', above, true);
    }

    /* ---- the slash menu's MCP, Status, Feedback, and the page's notes ---- */
    let mcpSeq = 0;
    /* MCP's list over the message box: `m` the host's answer, or null while it loads; nothing in it to pick. */
    function openMcp(m) {
      closePop(false);
      for (const r of mcpRows(m)) {
        const row = node('div', `home-mcp-row${r.description || r.secondary ? '' : ' home-mcp-note'}`);
        row.setAttribute('role', 'menuitem');
        row.setAttribute('aria-disabled', 'true');
        const line = node('div', 'home-mcp-line');
        line.append(node('span', 'home-mcp-name', r.label));
        if (r.description) line.append(node('span', 'home-mcp-state', r.description));
        row.append(line);
        if (r.secondary) row.append(node('div', 'home-mcp-auth', r.secondary));
        pop.append(row);
      }
      show(null, 'home-menu home-mcp', true, false);
      place(form, true);
    }
    /* Status's box over the message box: Codex's /status without a conversation; Close or Esc closes it. */
    let statusBox = null;
    function closeStatus() { if (statusBox) { statusBox.remove(); statusBox = null; } }
    function showStatus(m) {
      closeStatus();
      const b = node('div', 'home-status');
      b.setAttribute('role', 'dialog');
      b.setAttribute('aria-label', 'Status');
      const head = node('div', 'home-status-head');
      const close = node('button', 'home-status-close', 'Close');
      close.type = 'button';
      close.addEventListener('click', () => { closeStatus(); box.focus(); });
      head.append(node('span', 'home-status-title', 'Status'), close);
      const body = node('div', 'home-status-rows');
      if (m.error) body.append(node('div', 'home-status-value', `Codex could not be asked: ${m.error}`));
      else {
        for (const r of homeStatusRows(m.status, typeof m.now === 'number' ? m.now : Date.now())) {
          if (r.kind === 'section') { body.append(node('div', 'home-status-section', r.label)); continue; }
          const value = node('div', `home-status-value${r.warn ? ' warn' : ''}`, `${r.value}${r.detail ? ` ${r.detail}` : ''}`);
          if (r.title) value.title = r.title;
          body.append(node('div', 'home-status-label', r.label), value);
        }
      }
      b.append(head, body);
      form.prepend(b);
      statusBox = b;
    }
    /* The Share feedback dialog, as Codex's home page has it and built as a conversation's page builds it
       (codex-composer.js feedbackDialog): Submit sends it, which the host asks about once more before anything goes. */
    let dialog = null;
    function closeFeedback() { if (dialog) dialog.close(); }
    function openFeedback(m) {
      closeFeedback();
      closePop(false);
      const d = composerOf().feedbackDialog({
        kinds: m.kinds,
        send: (o) => api.postMessage({ type: 'homeFeedback', ...o }),
        learn: () => api.postMessage({ type: 'homeLearn', what: 'feedback' }),
        closed: () => { if (dialog === d) dialog = null; box.focus(); },
      });
      dialog = d;
      document.body.append(d.cover);
      d.focus();
    }
    function feedbackDone(m) { if (dialog) dialog.done(m); if (m.ok && m.said) toast(m.said); }
    /* A note at the top of the page, as Codex's home page gives one, gone after TOAST_MS or with its ×. */
    let toastBox = null;
    let toastTimer = 0;
    function toast(text) {
      if (toastBox) toastBox.remove();
      clearTimeout(toastTimer);
      const t = node('div', 'home-toast');
      t.setAttribute('role', 'status');
      const x = node('button', 'home-toast-x');
      x.type = 'button';
      x.setAttribute('aria-label', 'Dismiss');
      x.append(svg('close'));
      const gone = () => { clearTimeout(toastTimer); if (toastBox === t) toastBox = null; t.remove(); };
      x.addEventListener('click', gone);
      t.append(svg('info'), node('span', 'home-toast-text', String(text).slice(0, 400)), x);
      document.body.append(t);
      toastBox = t;
      toastTimer = setTimeout(gone, TOAST_MS);
    }
    document.addEventListener('keydown', (e) => {
      if (!statusBox || e.key !== 'Escape' || e.isComposing || dialog) return;
      e.preventDefault();
      closeStatus();
      box.focus();
    });

    /* ---- the "+" and "@" menu ---- */
    const askPlugins = () => { if (H.plugins === null && !H.askedPlugins) { H.askedPlugins = true; api.postMessage({ type: 'homePlugins', seq: ++seq }); } };
    const iconOf = (it) => (it.file ? (it.folder ? 'folder' : 'file') : it.kind === 'plugin' ? 'plug' : it.kind === 'slash' && it.icon ? it.icon : it.id === 'files' ? 'clip' : it.id === 'goal' ? 'target' : it.id === 'plan' ? 'bulb' : it.id === 'ide' ? 'code' : '');
    function drawMenu() {
      if (!menu) return;
      pop.replaceChildren();
      const items = menu.items;
      items.forEach((it, i) => {
        if (it.group && (i === 0 || it.group !== items[i - 1].group)) pop.append(node('div', 'home-group', it.group));
        /* Files' row says to type and puts an @ in the box. */
        const b = node('button', `home-item${i === menu.index ? ' active' : ''}${it.hint ? ' home-hint-row' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.dataset.index = String(i);
        const words = node('span', 'home-words home-line');
        words.append(node('span', 'home-name', it.name));
        if (it.file && it.rel && it.rel !== it.name) words.append(node('span', 'home-desc', it.rel.slice(0, Math.max(0, it.rel.length - it.name.length - 1))));
        else if (it.description) words.append(node('span', 'home-desc', it.description));
        if (it.hint) b.append(words);
        else b.append(svg(iconOf(it)), words);
        /* MCP opens a list of its own, as its row's arrow says. */
        if (it.submenu) b.append(node('span', 'home-sub', '›'));
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => accept(it));
        pop.append(b);
      });
      if (menu.kind === 'at' && !items.some((it) => it.file)) pop.append(node('div', 'home-group', 'Files'), node('div', 'home-hint', CC.filesHint(menu.token.query, menu.loading)));
      if (H.plugins === null && menu.kind !== 'slash') pop.append(node('div', 'home-group', 'Plugins'), node('div', 'home-hint', 'Loading plugins…'));
      place(menu.kind === 'plus' ? addBtn : form, true);
    }
    const rowsNow = () => plusRows({ plan: H.plan, plugins: H.plugins || [] });
    function openPlus() {
      const again = popFor === addBtn;
      closePop(false);
      if (again) return;
      askPlugins();
      menu = { kind: 'plus', items: rowsNow(), index: 0 };
      show(addBtn, 'home-menu', true, false);
      drawMenu();
    }
    function openAt(token) {
      askPlugins();
      const q = token.query;
      if (q && H.foundFor !== q) { H.foundFor = q; H.found = null; api.postMessage({ type: 'homeFiles', seq: ++seq, query: q }); }
      const files = q && H.foundFor === q ? H.found : null;
      const items = CC.atItems(rowsNow(), q, files || []);
      const index = menu && menu.kind === 'at' ? Math.min(menu.index, Math.max(0, items.filter((x) => !x.hint).length - 1)) : 0;
      if (!menu || menu.kind !== 'at') { closePop(false); show(null, 'home-menu', true, false); }
      menu = { kind: 'at', items: items.filter((x) => !x.hint), token, index, loading: !!q && files === null };
      drawMenu();
    }
    function openSlash(token) {
      const items = slashRows(token.query, { ide: H.ide === true, plan: H.plan, goal: H.goal, init: !!(H.codex && H.codex.init) });
      if (!items.length) { if (menu) closePop(false); return; }
      const index = menu && menu.kind === 'slash' ? Math.min(menu.index, items.length - 1) : 0;
      if (!menu || menu.kind !== 'slash') { closePop(false); show(null, 'home-menu', true, false); }
      menu = { kind: 'slash', items, token, index };
      drawMenu();
    }
    function setIde(on) {
      if (H.ide === null) return;
      H.ide = on === true;
      paint();
      api.postMessage({ type: 'homeIde', on: H.ide });
    }
    function accept(it) {
      const m = menu;
      closePop(false);
      const text = box.value;
      if (it.kind === 'slash') {
        /* MCP keeps the "/" in the box while its list is open, as Codex's does; the others take the command out. */
        if (m && m.kind === 'slash') put(it.id === 'mcp' ? { text: `/${text.slice(m.token.end)}`, caret: 1 } : { text: text.slice(m.token.end).replace(/^ /, ''), caret: 0 });
        if (it.id === 'goal') { H.goal = true; paint(); }
        else if (it.id === 'plan') { H.plan = !H.plan; paint(); }
        else if (it.id === 'ide') setIde(H.ide !== true);
        else if (it.id === 'feedback') api.postMessage({ type: 'homeFeedback', open: true });
        else if (it.id === 'status') api.postMessage({ type: 'homeStatus' });
        else if (it.id === 'mcp') { openMcp(null); api.postMessage({ type: 'homeMcp', seq: ++mcpSeq }); return; }
        else if (it.id === 'init') { const { goal, ...picked } = picksOf(H, box.value); api.postMessage({ type: 'homeInit', ...picked }); }
        box.focus();
        return;
      }
      if (it.file) {
        const token = it.folder ? `@${it.rel}/` : `@${it.rel}`;
        if (!H.refs.some((r) => r.token === token)) H.refs.push({ token, path: it.path });
        put(CC.insertAt(text, m.token, token));
        return;
      }
      if (it.kind === 'plugin' && it.mention) {
        const token = `@${it.mention.name}`;
        if (!H.refs.some((r) => r.token === token)) H.refs.push({ token, mention: { kind: 'plugin', name: it.mention.name, path: it.mention.path } });
        if (m && m.kind === 'at') put(CC.insertAt(text, m.token, token));
        else put(CC.insertAt(text, { start: box.selectionStart, end: box.selectionEnd }, token));
        return;
      }
      /* An action from the "@" menu takes the @ and the words after it out of the box. */
      if (m && m.kind === 'at') put({ text: text.slice(0, m.token.start) + text.slice(m.token.end).replace(/^ /, ''), caret: m.token.start });
      if (it.id === 'search') {
        const at = box.selectionStart;
        const head = box.value.slice(0, at);
        const lead = head && !/\s$/.test(head) ? ' ' : '';
        put({ text: `${head}${lead}@${box.value.slice(at)}`, caret: at + lead.length + 1 });
        onInput();
      } else if (it.id === 'files') api.postMessage({ type: 'homePick' });
      else if (it.id === 'goal') { H.goal = true; paint(); box.focus(); }
      else if (it.id === 'plan') { H.plan = !H.plan; paint(); box.focus(); }
    }
    function put(r) {
      if (!r) return;
      box.value = r.text;
      box.focus();
      box.setSelectionRange(r.caret, r.caret);
    }
    function onInput() {
      if (!H.codex) return;
      const slash = slashToken(box.value, box.selectionStart);
      if (slash) { openSlash(slash); return; }
      if (menu && menu.kind === 'slash') closePop(false);
      const token = atToken(box.value, box.selectionStart);
      if (token) openAt(token);
      else if (menu && menu.kind === 'at') closePop(false);
    }

    /* ---- the model button and its popup ---- */
    /* Codex's two views (codex-chrome.js pickerShell) in the page's popup box: the slider, and the list of models its
       head flips to. */
    let modelShell = null;
    /* Ultra or Persistent picked while the choice is explicit: Codex's words in the head for a while (codex-chrome.js
       usageNote), until the box closes. */
    const homeUsage = CH.usageNote({ win: window, end: () => CH.pickerHeadPlain(pop.querySelector('.cx-mp-top')) });
    /* The speeds the host offers for the model the new conversation runs ('homeSpeeds'), for the head's speed control
       (codex-chrome.js speedControl): asked as the box opens and as its model changes, and again once one is picked. */
    let speedSeq = 0;
    let speedsFor = '';
    const askSpeeds = (more = {}) => { speedsFor = H.model; api.postMessage({ type: more.type || 'homeSpeeds', seq: ++speedSeq, model: H.model, ...(more.tier !== undefined ? { tier: more.tier } : {}) }); };
    function openModel() {
      /* Retry loading models: the host asks Codex again and tells the page; a click while they load does nothing. */
      if (modelState() === 'failed') { H.codex.modelState = 'loading'; paint(); api.postMessage({ type: 'homeRetryModels' }); return; }
      if (modelState()) return;
      const again = popFor === modelBtn;
      closePop(false);
      homeUsage.clear();
      if (again || !modelInfo()) return;
      askSpeeds();
      if (!modelShell) modelShell = CH.pickerShell(pop, { doc: document, win: window, close: (refocus) => closePop(refocus) });
      popFor = modelBtn;
      modelBtn.setAttribute('aria-expanded', 'true');
      pop.className = 'home-pop home-model';
      pop.hidden = false;
      pop.replaceChildren(modelShell.root);
      drawModel();
      modelShell.open(modelBtn);
    }
    /* The slider's drag under way (codex-chrome.js pickerDrag): the box is drawn again once it is let go. */
    let homeDrag = null;
    let homeHeld = false;
    function drawModel() {
      const info = modelInfo();
      if (!info || !modelShell) return;
      if (homeDrag && homeDrag.dragging()) { homeHeld = true; return; }
      const models = info.models || [];
      const known = models.find((x) => x.id === H.model) || null;
      const efforts = known && Array.isArray(known.efforts) && known.efforts.length ? known.efforts : H.effort ? [H.effort] : [];
      const set = CH.defaultSet(models.map((m) => ({ id: m.id, efforts: m.efforts })));
      const slug = String(H.model || '').replace(/^codex\//, '');
      /* The choice is explicit when, the first time the box opens, the model and effort are no pair of the set. */
      if (H.explicit === null && set.length) H.explicit = !set.includes(`${slug}:${H.effort}`);
      const names = {};
      for (const m of models) names[String(m.id).replace(/^codex\//, '')] = m.name;
      const explicit = H.picked || H.explicit === true;
      const s = CH.sliderOf({ set, names, model: H.model, effort: H.effort, picked: explicit, efforts });
      /* The head is the "Select model" button (codex-chrome.js pickerHead): on Codex's default slider the pair in one
         line ("5.6 Sol Light ›"), else the effort's name over the model; Reset to default in its corner while the choice
         is explicit. */
      let reset = null;
      if (CH.resetShown(set, { model: H.model, effort: H.effort, picked: explicit })) {
        reset = node('button', 'home-reset');
        reset.type = 'button';
        reset.title = CH.RESET_WORDS;
        reset.setAttribute('aria-label', CH.RESET_WORDS);
        const face = node('span', 'cx-mp-reset-in');
        face.append(svg('reset'));
        reset.append(face);
        reset.addEventListener('click', () => {
          const t = CH.resetTarget(set, info.def);
          if (!t) return;
          H.model = `codex/${t.model}`;
          H.effort = t.effort;
          H.picked = false;
          H.explicit = false;
          paint();
          drawModel();
        });
      }
      const pair = s.kind === 'default';
      /* The speed control, lit in the colour of the effort in use, as Codex's. */
      if (speedsFor !== H.model) askSpeeds();
      let speedEl = null;
      const headSpeed = (tone) => {
        if (speedEl && speedEl.closeMenu) speedEl.closeMenu();
        speedEl = CH.speedControl(document, { speeds: H.speeds, set: (tier) => askSpeeds({ type: 'homeSpeed', tier: tier || '' }), tip: (el, lines) => hover(el, () => lines), win: window });
        if (speedEl) speedEl.dataset.tone = tone;
        return speedEl;
      };
      /* The head for `value` (the effort in use, or one the pointer drags over), Persistent's words while it is held. */
      const headFor = ({ value = H.effort, model = slug, note = '', held = false } = {}) => {
        const h = CH.pickerHead(document, {
          pair,
          effort: { text: CH.effortName(value), cls: pair ? 'home-pair-effort' : `home-effort-name${value === 'persistent' ? ' home-orbit' : CH.isMax(value) ? ' home-max' : ''}${held ? ' cx-mp-hold' : ''}` },
          model: pair ? CH.shortName(names[model] || model) : CH.modelShort(H.model, known),
          reset,
          usage: !pair && !note && homeUsage.shows(H.model, value),
          note,
          speed: headSpeed(value === 'persistent' ? 'orbit' : CH.isMax(value) ? 'max' : ''),
        });
        h.toggle.addEventListener('click', (c) => modelShell.flip('advanced', { keyboard: c.detail === 0 }));
        return h;
      };
      let { top } = headFor();
      /* Persistent is apart from the track, as on Codex's slider (codex-chrome.js persistentApart). */
      const apart = CH.persistentApart(s, H.effort);
      const stops = apart.track;
      const n = stops.length || 1;
      const at = apart.at;
      const all = stops.length + (apart.persistent ? 1 : 0) || 1;
      const place = apart.on ? all : at + 1;
      /* Ultra, Codex's highlighted effort (codex-chrome.js isMax). */
      const max = !apart.on && !!stops[at] && CH.isMax(stops[at].effort);
      const track = node('div', `home-effort-track${max ? ' max' : ''}`);
      track.tabIndex = 0;
      /* The live line names the stop in use (codex-chrome.js powerSaid), on the default slider by its model. */
      const said = CH.powerSaid({ model: s.kind === 'default' ? CH.shortName(names[s.stops[at].model] || s.stops[at].model) : CH.modelShort(H.model, known), effort: H.effort, place, all });
      const fill = node('span', 'home-effort-fill');
      fill.style.width = n > 1 ? CH.stopPlace(at / (n - 1)) : '100%';
      track.append(fill);
      /* A stop of the default slider may be another model's: the new conversation then runs that one at that effort. */
      const pick = (stop) => {
        if (!stop) return;
        const model = `codex/${stop.model}`;
        if (model === H.model && stop.effort === H.effort) return;
        if (model !== H.model && !models.some((m) => m.id === model)) return;
        homeUsage.pick(model, stop.effort, !pair && model === H.model);
        H.model = model;
        H.effort = stop.effort;
        paint();
        drawModel();
      };
      stops.forEach((v, i) => {
        const b = node('button', `home-effort-stop${apart.on ? '' : i === at ? ' current' : i < at ? ' filled' : ''}`);
        b.type = 'button';
        b.dataset.effort = v.effort;
        b.dataset.model = v.model;
        b.title = v.name;
        b.style.left = n > 1 ? CH.stopPlace(i / (n - 1)) : '50%';
        b.addEventListener('click', () => pick(v));
        track.append(b);
      });
      /* The arrow keys go along the track, up to its last stop as on Codex's slider; Persistent is picked by its button. */
      track.addEventListener('keydown', (k) => {
        if (k.key !== 'ArrowLeft' && k.key !== 'ArrowRight') return;
        k.preventDefault();
        if (!(apart.on && k.key === 'ArrowRight')) pick(stops[apart.on ? stops.length - 1 : Math.max(0, Math.min(stops.length - 1, at + (k.key === 'ArrowRight' ? 1 : -1)))]);
        const t = pop.querySelector('.home-effort-track');
        if (t) t.focus();
      });
      /* Persistent's button: a click goes to Persistent, and again back to the effort it came from. */
      let row = track;
      let persistentBtn = null;
      if (apart.persistent) {
        row = node('div', `home-effort-row${apart.on ? ' orbit' : ''}`);
        const b = node('button', `home-effort-persistent${apart.on ? ' current' : ''}`);
        persistentBtn = b;
        b.type = 'button';
        b.setAttribute('role', 'menuitemcheckbox');
        b.setAttribute('aria-checked', apart.on ? 'true' : 'false');
        b.setAttribute('aria-label', CH.effortName('persistent'));
        b.innerHTML = CH.PERSISTENT_MARK;
        /* The slider keeps the focus, so that the arrow keys go on along the track, as on Codex's slider. */
        const refocus = () => { const t = pop.querySelector('.home-effort-track'); if (t) t.focus(); };
        b.addEventListener('click', () => {
          if (apart.on) { pick(CH.persistentBack(stops, H.persistentFrom)); refocus(); return; }
          H.persistentFrom = H.effort;
          pick(apart.persistent);
          refocus();
        });
        row.append(track, b);
        /* The lights orbiting Persistent's band, as on a conversation's page (codex-chrome.js orbitSparks). */
        if (apart.on) {
          const sparks = node('canvas', 'home-effort-sparks');
          sparks.setAttribute('aria-hidden', 'true');
          row.append(sparks);
          const joined = !H.orbitWas;
          setTimeout(() => CH.orbitSparks(sparks, { joined, stops: () => CH.stopPlaces(row) }), 0);
        }
      }
      H.orbitWas = apart.on;
      /* The pointer and the wheel, as on a conversation's page (codex-chrome.js pickerDrag). */
      const redrawHead = (opts) => { const next = headFor(opts).top; if (top.parentNode) top.replaceWith(next); top = next; };
      homeDrag = CH.pickerDrag(track, {
        doc: document, win: window, persistent: persistentBtn, at, on: apart.on, pull: !pair && !!apart.persistent,
        start: () => { if (homeUsage.clear()) CH.pickerHeadPlain(top); },
        show: (i, picked) => {
          const st = i === null ? null : stops[i];
          redrawHead(st ? { value: st.effort, model: st.model } : {});
          if (picked && st) modelShell.said.textContent = CH.powerSaid({ model: pair ? CH.shortName(names[st.model] || st.model) : CH.modelShort(H.model, known), effort: st.effort, place: i + 1, all });
        },
        pick: (i) => { pick(stops[i]); if (!pair && apart.persistent) redrawHead({ value: stops[i].effort }); },
        pickPersistent: () => { H.persistentFrom = H.effort; pick(apart.persistent); redrawHead({ value: 'persistent' }); },
        confirm: () => { closePop(false); box.focus(); },
        hold: (state) => redrawHead(state === 'holding' ? { value: 'persistent', note: CH.KEEP_WORDS, held: true } : state === 'ready' ? { value: 'persistent' } : { value: stops[Math.max(0, stops.length - 1)].effort }),
        end: () => { if (homeHeld) { homeHeld = false; drawModel(); } },
      });
      /* The track in Codex's room round it. */
      const slide = node('div', 'cx-mp-slide');
      slide.append(row);
      const had = document.activeElement;
      const focused = !!had && pop.contains(had) && (had.classList.contains('home-effort-track') || had.classList.contains('home-effort-persistent'));
      modelShell.slider(modelShell.simple, top, slide, { track, persistent: persistentBtn, words: said });
      if (focused && document.activeElement !== track) track.focus();
      /* The list: Default, then the models Codex lists; a pick takes the model at the effort Codex's composer gives it
         (codex-chrome.js pickEffort), Default the default slider's pair, and either flips back to the slider. */
      const rows = CH.pickerRows({ models, model: H.model, effort: H.effort, set, explicit: s.kind !== 'default' });
      modelShell.fill(rows, {
        pick: (r) => {
          if (r.kind === 'default') {
            const t = r.checked ? null : CH.resetTarget(set, info.def);
            if (t) { H.model = `codex/${t.model}`; H.effort = t.effort; H.picked = false; H.explicit = false; }
          } else {
            const p = pickModel(models, r.id, H.effort, H.model);
            if (p) { H.model = p.model; H.effort = p.effort; H.picked = true; }
          }
          paint();
          drawModel();
          modelShell.flip('simple');
        },
      });
    }

    /* ---- the buttons ---- */
    gear.addEventListener('click', () => openList(gear, SETTINGS_ROWS, (r) => api.postMessage({ type: 'homeSettings', id: r.id })));
    addBtn.addEventListener('click', openPlus);
    modeBtn.addEventListener('click', () => openList(modeBtn, ((H.codex && H.codex.modes) || []).map((m) => ({ id: m.value, label: m.name, description: m.description, current: m.value === H.mode })),
      (r) => { H.mode = r.id; paint(); box.focus(); }, { above: true, head: H.codex ? { text: H.codex.title, learn: !!H.codex.learn } : null }));
    goalBtn.addEventListener('click', () => { H.goal = false; paint(); box.focus(); });
    modelBtn.addEventListener('click', openModel);
    ideBtn.addEventListener('click', () => setIde(false));
    /* The information box, as a conversation's: a row copied with a click, and Copy all. */
    function closeInfo() { if (infoBox && !infoBox.hidden) { infoBox.hidden = true; infoBox.replaceChildren(); } }
    function copied(b, text) {
      api.postMessage({ type: 'homeCopy', text });
      const was = b.classList.contains('home-info-all') ? b.textContent : null;
      b.classList.add('copied');
      if (was) b.textContent = 'Copied';
      setTimeout(() => { b.classList.remove('copied'); if (was) b.textContent = was; }, 1200);
    }
    function openInfo() {
      if (!infoBox) return;
      const rows = INFO_ROWS.map((r) => {
        const b = node('button', 'home-info-row');
        b.type = 'button';
        b.title = 'Click to copy';
        b.append(node('span', 'home-info-label', r.label), node('span', 'home-info-value', r.value));
        b.addEventListener('click', (e) => { e.stopPropagation(); copied(b, r.value); });
        return b;
      });
      const all = node('button', 'home-info-all', 'Copy all');
      all.type = 'button';
      all.addEventListener('click', (e) => { e.stopPropagation(); copied(all, INFO_ROWS.map((r) => `${r.label}: ${r.value}`).join('\n')); });
      infoBox.replaceChildren(...rows, all);
      infoBox.hidden = false;
    }
    if (infoBtn) {
      infoBtn.title = INFO_TITLE;
      infoBtn.setAttribute('aria-label', INFO_TITLE);
      infoBtn.addEventListener('click', (e) => { e.stopPropagation(); closePop(false); if (infoBox && !infoBox.hidden) closeInfo(); else openInfo(); });
    }
    if (infoBox) document.addEventListener('click', (e) => { if (!infoBox.hidden && !infoBox.contains(e.target)) closeInfo(); });
    if (soundBtn) {
      soundBtn.addEventListener('click', () => {
        const s = H.tools.sound;
        s.on = !s.on;
        paint();
        api.postMessage({ type: 'homeSound', on: s.on });
        const kit = deps.kit && deps.kit();
        if (s.on && kit && typeof kit.chime === 'function') { try { kit.chime('done'); } catch (_) { /* no audio here */ } }
      });
    }
    /* The hovers of the approval mode, the model and the IDE context switch, in Codex's words. */
    let tipBox = null;
    let tipTimer = 0;
    let tipFor = null;
    let tipSeq = 0;
    const hideTip = () => {
      clearTimeout(tipTimer);
      if (tipBox) { tipBox.remove(); tipBox = null; }
      if (tipFor && tipFor.getAttribute('aria-describedby') === tipFor.dataset.homeTipId) tipFor.removeAttribute('aria-describedby');
      tipFor = null;
    };
    /* The box over `btn`, which it describes while it shows, as Codex's tooltips do. */
    const showTip = (btn, lines) => {
      hideTip();
      if (!btn.isConnected || btn.hidden) return;
      tipBox = node('div', 'home-tip');
      tipBox.setAttribute('role', 'tooltip');
      tipBox.id = `home-tip-${++tipSeq}`;
      lines().forEach((w, i) => tipBox.append(node('div', i ? 'home-tip-sub' : 'home-tip-main', w)));
      document.body.append(tipBox);
      const a = btn.getBoundingClientRect();
      tipBox.style.left = Math.max(8, Math.min(a.left, innerWidth - tipBox.offsetWidth - 8)) + 'px';
      tipBox.style.top = Math.max(8, a.top - tipBox.offsetHeight - 6) + 'px';
      if (!btn.hasAttribute('aria-describedby')) { btn.dataset.homeTipId = tipBox.id; btn.setAttribute('aria-describedby', tipBox.id); }
      tipFor = btn;
    };
    const hover = (btn, lines) => {
      btn.addEventListener('mouseenter', () => {
        clearTimeout(tipTimer);
        tipTimer = setTimeout(() => showTip(btn, lines), 300);
      });
      btn.addEventListener('mouseleave', hideTip);
      btn.addEventListener('mousedown', hideTip);
      /* The focus come from the keys shows it at once, as Codex's: back on the pill after its popup closes, among others. */
      btn.addEventListener('focus', () => {
        let keys = false;
        try { keys = btn.matches(':focus-visible'); } catch (_) { keys = false; }
        if (keys) showTip(btn, lines);
      });
      btn.addEventListener('blur', () => { if (tipFor === btn) hideTip(); });
    };
    hover(modeBtn, () => MODE_HOVER);
    hover(modelBtn, () => {
      if (modelState()) return [modelState() === 'failed' ? CH.MODEL_STATE_WORDS.unavailable : CH.MODEL_STATE_WORDS.loading];
      const info = modelInfo();
      const set = info ? CH.defaultSet((info.models || []).map((m) => ({ id: m.id, efforts: m.efforts }))) : [];
      return modelHover(CH.sliderOf({ set, model: H.model, effort: H.effort, picked: H.picked || H.explicit === true }).kind !== 'default');
    });
    hover(ideBtn, () => CH.IDE_HOVER);
    /* Ctrl+Shift+M opens the model's box, as on Codex's page. */
    document.addEventListener('keydown', (e) => {
      if (!H.codex || modelBtn.hidden || !e.key || e.key.toLowerCase() !== 'm' || !e.shiftKey || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      e.preventDefault();
      openModel();
    });

    document.addEventListener('mousedown', (e) => {
      /* The model box's speed menu sits over it, outside the box: a click in it is the box's. */
      if (e.target && e.target.closest && e.target.closest('.cx-mp-speeds')) return;
      if (!pop.hidden && !pop.contains(e.target) && !(popFor && popFor.contains(e.target)) && e.target !== box) closePop(false);
    }, true);
    box.addEventListener('input', onInput);
    box.addEventListener('click', onInput);
    /* The caret moved back into a "/" or an "@" by the keys opens its menu again, as in Codex's composer. */
    box.addEventListener('keyup', (e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) onInput(); });
    /* While a menu is open, the keys move in it: Up, Down, Enter or Tab to pick, Esc to close. */
    document.addEventListener('keydown', (e) => {
      if (pop.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); return; }
      if (menu) {
        const n = menu.items.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          if (!n) return;
          menu.index = (menu.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
          drawMenu();
          return;
        }
        if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.isComposing) {
          const it = menu.items[menu.index];
          if (!it) return;
          e.preventDefault();
          e.stopPropagation();
          accept(it);
        }
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...pop.querySelectorAll('.home-item')];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
      if (next) next.focus();
    }, true);

    /* The information and chime buttons as the host says: { info, sound: { shown, on } }. */
    function toolsFrom(t) {
      const o = t && typeof t === 'object' ? t : {};
      const s = o.sound && typeof o.sound === 'object' ? o.sound : {};
      H.tools = { info: o.info === true, sound: { shown: s.shown === true, on: s.on !== false } };
    }
    function onMessage(m) {
      if (!m || typeof m.type !== 'string') return false;
      if (m.type === 'homeCodex') {
        H.codex = m.on === true ? { modes: Array.isArray(m.modes) ? m.modes : [], title: String(m.title || ''), learn: m.learn === true, model: m.model && typeof m.model === 'object' ? m.model : null,
          init: m.init === true, modelState: ['loading', 'failed'].includes(m.modelState) ? m.modelState : '' } : null;
        if (H.codex && !H.codex.modes.some((x) => x.value === H.mode)) H.mode = typeof m.mode === 'string' ? m.mode : '';
        const info = modelInfo();
        if (info && (!H.model || !H.picked)) { H.model = String(info.model || ''); H.effort = String(info.effort || ''); }
        H.ide = H.codex && typeof m.ide === 'boolean' ? m.ide : null;
        if (H.codex) toolsFrom(m.tools);
        if (!H.codex) { closePop(false); H.plan = false; H.goal = false; H.files = []; H.refs = []; H.model = ''; H.effort = ''; H.picked = false; H.explicit = null; }
        paint();
        return true;
      }
      if (m.type === 'homePicked' && H.codex && Array.isArray(m.items)) {
        for (const f of m.items) if (f && typeof f.path === 'string' && !H.files.some((x) => x.path === f.path) && H.files.length < MAX_PICKED) H.files.push({ path: f.path, name: String(f.name || f.path) });
        paint();
        box.focus();
        return true;
      }
      if (m.type === 'homeSpeeds') {
        if (m.seq !== speedSeq) return true;
        const sp = m.speeds && Array.isArray(m.speeds.tiers) ? m.speeds : null;
        H.speeds = sp && sp.tiers.length ? { tiers: sp.tiers.filter((t) => t && typeof t.id === 'string' && t.id).slice(0, 8), selected: typeof sp.selected === 'string' && sp.selected ? sp.selected : null } : null;
        if (popFor === modelBtn && !pop.hidden) drawModel();
        return true;
      }
      if (m.type === 'homePlugins') {
        H.plugins = (Array.isArray(m.plugins) ? m.plugins : []).filter((p) => p && p.name && p.mention);
        if (menu) { menu.items = menu.kind === 'plus' ? rowsNow() : menu.items; if (menu.kind === 'at') openAt(menu.token); else drawMenu(); }
        return true;
      }
      if (m.type === 'homeFiles') {
        if (typeof m.query !== 'string' || m.query !== H.foundFor) return true;
        H.found = (Array.isArray(m.files) ? m.files : []).filter((f) => f && typeof f.path === 'string' && typeof f.rel === 'string').slice(0, 50);
        if (menu && menu.kind === 'at') openAt(menu.token);
        return true;
      }
      if (m.type === 'homeIdeState' && H.codex && typeof m.on === 'boolean') { H.ide = m.on; paint(); return true; }
      if (m.type === 'homeTools' && H.codex) { toolsFrom(m); paint(); return true; }
      if (m.type === 'homeMcp' && H.codex) { if (m.seq === mcpSeq && popFor === null && pop.classList.contains('home-mcp')) openMcp(m); return true; }
      if (m.type === 'homeStatus' && H.codex) { showStatus(m); return true; }
      if (m.type === 'homeFeedbackOpen' && H.codex) { openFeedback(m); return true; }
      if (m.type === 'homeFeedbackDone') { feedbackDone(m); return true; }
      if (m.type === 'homeToast' && typeof m.text === 'string') { toast(m.text); return true; }
      return false;
    }

    return {
      onMessage,
      /* What goes with the message `text`, then let go of. */
      picks(text) {
        const out = picksOf(H, text);
        H.plan = false; H.goal = false; H.files = []; H.refs = [];
        closePop(false);
        paint();
        return out;
      },
      /* Whether a key the message box hears is the menu's. */
      menuOpen: () => !pop.hidden && !!menu,
    };
  }

  return { SETTINGS_ROWS, PLACEHOLDER, MODE_ICONS, MODE_HOVER, MODEL_KEY, modelHover, plusRows, atToken, namedIn, pickModel, slashMatcher, slashScore, slashRows, slashToken, mcpRows, homeStatusRows, TOAST_MS, FEEDBACK_WORDS, TOOLS_GAP,
    INFO_ROWS, INFO_TITLE, chimeTitle, ROW_KEEP, ROW_AGAIN, modelLabel, picksOf, create };
}));
