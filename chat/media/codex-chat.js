// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What chat.js does on a page in Codex's look that no other page does, its page part: the pure functions only that page
 * needs, for the tests (require) and the page (window.CodexChat), and create(S), which makes the hooks chat.js asks for
 * through hook(name) in place of a branch on the page, with the names of chat.js's page they take (S). The page loads
 * this file before chat.js; chat.js makes the part on a page in Codex's look and puts it in its list of the page's parts.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexChat = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* chat.js's isShell, which mdKind below takes: the tests require chat.js, the page loads it after this file, so it is
     read when a conversation is copied. */
  const isShell = (name) => (typeof module === 'object' && module.exports ? require('./chat.js') : self.ChatPage).isShell(name);
  /* The pieces Codex's own page builds its Copy as Markdown from (codexMarkdown). */
  const mdLf = (s) => String(s == null ? '' : s).replace(/\r\n?/g, '\n');
  const mdAttr = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  /* A <details> tag in words the page writes inside a fold is written as text, so that it does not end the fold. */
  const mdNoFold = (s) => mdLf(s).replace(/<\/?details(?=[\s>])[^>]*>/gi, (t) => mdAttr(t));
  const mdTicks = (s) => { let n = 0; for (const m of String(s).matchAll(/`+/g)) n = Math.max(n, m[0].length); return n; };
  const mdCode = (s) => { const t = '`'.repeat(mdTicks(s) + 1); return `${t}${s}${t}`; };
  const mdFence = (lang, s) => { const body = mdLf(s).trimEnd(); const f = '`'.repeat(Math.max(3, mdTicks(body) + 1)); return `${f}${lang}\n${body}\n${f}`; };
  const mdFold = (summary, body) => `<details><summary>${summary}</summary>\n\n${mdLf(body).trim()}\n\n</details>`;
  const mdQuote = (s) => mdLf(s).trim().split('\n').map((l) => (l.length ? `> ${l}` : '>')).join('\n');
  const mdTitled = (head, lines) => { const kept = lines.filter((l) => l != null && mdNoFold(l).trim()).map(mdNoFold); return kept.length ? `${head}\n\n${kept.join('\n')}` : head; };
  const mdCount = (n, one, many = `${one}s`) => (n === 0 ? null : n === 1 ? `a ${one}` : `${n} ${many}`);
  const mdDid = (verb, n, one) => { const c = mdCount(n, one); return c ? `${verb} ${c}` : null; };
  const mdExplored = (files, searches, lists) => {
    const parts = [mdCount(files, 'file'), mdCount(searches, 'search', 'searches'), mdCount(lists, 'list')].filter(Boolean);
    return parts.length ? `Explored ${parts.join(', ')}` : null;
  };
  /* A path as Codex's page writes one there: under the turn's folder from ".", under the home folder from "~". */
  function mdPath(p, cwd) {
    const s = String(p || '').replace(/\\/g, '/');
    const root = String(cwd || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const home = (/^\/(?:Users|home)\/[^/]+(?=\/|$)/.exec(root) || /^[A-Za-z]:\/Users\/[^/]+(?=\/|$)/.exec(root) || [''])[0];
    const under = (dir, mark) => {
      if (!dir || dir === '/') return null;
      const rest = s.slice(dir.length);
      return s.startsWith(dir) && (rest === '' || rest.startsWith('/')) ? mark + rest : null;
    };
    return under(root, '.') ?? under(home, '~') ?? s;
  }
  const mdFile = (p, cwd) => { const n = mdPath(p, cwd); return /^(?:\.|~)(?:\/|$)|^\.\.\/|^\/|^[A-Za-z]:\//.test(n) ? n : `./${n}`; };
  const mdInput = (raw) => { try { const v = JSON.parse(String(raw || '')); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } };
  /* A command without the shell it was handed to, `/bin/bash -lc 'ls'` being `ls`; Codex's own reading of it first. */
  const MD_SHELL = /^\s*(?:(?:\/usr)?\/bin\/)?(?:env\s+)?(?:ba|z|da|k)?sh\s+-l?c\s+([\s\S]+)$/;
  function mdCommand(input) {
    const acts = Array.isArray(input.commandActions) ? input.commandActions.map((a) => (a && typeof a.command === 'string' ? a.command.trim() : '')).filter(Boolean) : [];
    if (acts.length) return acts.join(' && ');
    const line = String(typeof input.command === 'string' ? input.command : Array.isArray(input.command) ? input.command.join(' ') : '').trim();
    const m = MD_SHELL.exec(line);
    if (!m) return line;
    const body = m[1].trim();
    if (/^'[\s\S]*'$/.test(body)) return body.slice(1, -1).replace(/'\\''/g, "'");
    if (/^"[\s\S]*"$/.test(body)) return body.slice(1, -1).replace(/\\(["\\$`])/g, '$1');
    return body;
  }
  /* What Codex read a command as when it only read, searched or listed files: its actions, else null. */
  const MD_LOOKS = new Set(['read', 'search', 'listFiles']);
  function mdLooks(input) {
    const acts = Array.isArray(input.commandActions) ? input.commandActions.filter((a) => a && typeof a === 'object') : [];
    return acts.length && acts.every((a) => MD_LOOKS.has(a.type)) ? acts : null;
  }
  /* The files a patch writes, with the lines it adds and takes away: [{ path, kind: 'add' | 'update' | 'delete', added, removed }]. */
  function mdPatchFiles(text) {
    const out = [];
    let f = null;
    for (const line of mdLf(text).split('\n')) {
      const head = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line);
      if (head) { f = { path: head[2].trim(), kind: head[1].toLowerCase(), added: 0, removed: 0 }; out.push(f); continue; }
      if (!f || /^\*\*\* /.test(line) || /^@@/.test(line)) continue;
      if (f.kind === 'delete') f.removed++;
      else if (line.startsWith('+')) f.added++;
      else if (line.startsWith('-')) f.removed++;
    }
    return out;
  }
  /* The calls Copy as Markdown writes, by what they are: a command, a patch, an MCP call, a web search or another tool. */
  const MD_LEFT_OUT = new Set(['todowrite', 'task', 'imageGeneration', 'sleep', 'read']);
  function mdKind(it) {
    if (!it || it.kind !== 'tool') return '';
    if (isShell(it.name)) return 'exec';
    if (it.name === 'apply_patch') return 'patch';
    if (it.mcp && typeof it.mcp === 'object') return 'mcp';
    if (it.name === 'websearch') return 'web';
    return MD_LEFT_OUT.has(it.name) ? '' : 'tool';
  }
  /* One call on its own, as Codex's page writes it where it does not list it as a line. */
  function mdCall(it, kind) {
    const input = mdInput(it.input);
    if (kind === 'web') return `Searched the web for ${mdCode(String(input.query || ''))}`;
    if (kind === 'mcp') {
      const out = [`MCP tool call\n\n${mdNoFold(`${it.mcp.server || ''}.${it.mcp.tool || ''}`)}`, mdFence('json', JSON.stringify(input, null, 2) || 'null')];
      const result = String(it.result || '');
      if (it.state === 'running' || it.state === 'pending') out.push('Status: running');
      else if (it.state === 'error') out.push(mdNoFold(`Error: ${result}`));
      else if (!result.trim()) out.push('Result: none');
      else out.push(mdFence('text', result));
      return out.join('\n\n');
    }
    const status = it.state === 'running' || it.state === 'pending' ? 'running' : it.state === 'error' ? 'failed' : 'completed';
    return mdTitled('Tool call', [`Tool: ${it.name || 'tool'}`, `Status: ${status}`]);
  }
  /* Commands that only read, searched or listed files, folded under what they explored. */
  function mdExploration(calls, cwd) {
    const counts = { read: 0, search: 0, listFiles: 0 };
    const lines = [];
    for (const it of calls) {
      const input = mdInput(it.input);
      const at = input.cwd || cwd;
      for (const a of mdLooks(input)) {
        counts[a.type] += 1;
        const where = a.path ? mdCode(mdPath(a.path, at)) : '';
        if (a.type === 'read') lines.push(`- Read ${mdCode(mdPath(a.path || a.name || '', at))}`);
        else if (a.type === 'search') lines.push(`- ${a.query ? `Searched for ${mdCode(a.query)}${where ? ` in ${where}` : ''}` : 'Searched for files'}`);
        else lines.push(`- ${where ? `Listed files in ${where}` : 'Listed files'}`);
      }
    }
    return lines.length ? mdFold(mdExplored(counts.read, counts.search, counts.listFiles) || 'Explored', lines.join('\n')) : null;
  }
  /* A run of calls, folded under what they did, as Codex's page sums them ("Edited a file, ran 2 commands"): each
     command and each file written a line of its own, the files only explored folded under what was explored. */
  function mdCallGroup(calls, cwd) {
    const units = [];
    for (const it of calls) {
      const looks = mdKind(it) === 'exec' && mdLooks(mdInput(it.input));
      const last = units[units.length - 1];
      if (looks && last && last.looks) last.calls.push(it);
      else units.push({ looks: !!looks, calls: [it] });
    }
    if (units.length === 1 && units[0].looks) return mdExploration(units[0].calls, cwd);
    const made = new Set(), edited = new Set(), deleted = new Set(), read = new Set();
    let searches = 0, lists = 0, commands = 0, mcp = 0, web = 0, tools = 0;
    const lines = [];
    for (const u of units) {
      if (u.looks) {
        for (const it of u.calls) {
          for (const a of mdLooks(mdInput(it.input))) {
            if (a.type === 'read') read.add(a.path || a.name || '');
            else if (a.type === 'search') searches++;
            else lists++;
          }
        }
        const fold = mdExploration(u.calls, cwd);
        if (fold) lines.push(fold);
        continue;
      }
      const it = u.calls[0];
      const kind = mdKind(it);
      const input = mdInput(it.input);
      const at = input.cwd || cwd;
      if (kind === 'exec') { commands++; lines.push(`- Ran ${mdCode(mdCommand(input))}`); continue; }
      if (kind === 'patch') {
        const files = mdPatchFiles(input.patchText);
        for (const f of files) {
          (f.kind === 'add' ? made : f.kind === 'delete' ? deleted : edited).add(f.path);
          lines.push(`- ${f.kind === 'delete' ? 'Deleted' : 'Wrote'} ${mdCode(mdFile(f.path, at))} (+${f.added} -${f.removed})`);
        }
        continue;
      }
      if (kind === 'mcp') mcp++;
      else if (kind === 'web') web++;
      else tools++;
      lines.push(mdCall(it, kind));
    }
    const [first, ...rest] = [mdDid('Created', made.size, 'file'), mdDid('Edited', edited.size, 'file'), mdDid('Deleted', deleted.size, 'file'),
      mdExplored(read.size, searches, lists), mdDid('Ran', commands, 'command'), mdDid('Called', mcp, 'tool'), web > 0 ? 'Searched the web' : null].filter(Boolean);
    const summary = first ? [first, ...rest.map((s) => s.charAt(0).toLowerCase() + s.slice(1))].join(', ') : mdDid('Called', tools, 'tool') || 'Tool activity';
    const body = lines.join(lines.every((l) => l.startsWith('- ')) ? '\n' : '\n\n');
    return body ? mdFold(summary, body) : summary;
  }
  /* The agent's words as Codex's page copies them, without its directives (`::git-stage{…}`). */
  const mdSaid = (text) => mdLf(text).replace(/::git-[a-z-]+\{[^}\n]*\}/g, '').trim();
  /* Your message as Codex's page copies it: its words, then the files and images you gave with it. */
  function mdUser(it, cwd) {
    const out = [];
    const words = mdSaid(it.text);
    if (words) out.push(words);
    const files = [], images = [];
    for (const a of Array.isArray(it.attachments) ? it.attachments : []) {
      if (!a || typeof a.path !== 'string' || !a.path) continue;
      if (a.kind === 'image') images.push(`- ${mdCode(mdPath(a.path, cwd))}`);
      else files.push(`- ${a.name || a.path}: ${mdCode(mdPath(a.path, cwd))}`);
    }
    const context = [...(files.length ? ['Attachments:', ...files] : []), ...(images.length ? ['Images:', ...images] : [])];
    if (context.length) out.push(mdTitled('User context', context));
    return out.length ? out.join('\n\n') : null;
  }
  /* A turn's work, or what came after its answer: its narration a block each, each run of calls folded (mdCallGroup). */
  function mdWork(list, cwd) {
    const out = [];
    let calls = [];
    const flush = () => { if (calls.length) { const g = mdCallGroup(calls, cwd); if (g && g.trim()) out.push(g); } calls = []; };
    for (const it of list) {
      if (it.kind === 'text') { flush(); const t = mdNoFold(mdSaid(it.text)); if (t) out.push(t); continue; }
      calls.push(it);
    }
    flush();
    return out;
  }
  /* A Codex conversation as Codex's own page copies it with Copy as Markdown: its title as the heading, its spaces made
     one and its # escaped, Conversation without one; then each turn: your message quoted; the turn's work before its
     answer folded under "N previous messages" and quoted; its answer; what came after the answer. It ends with one line
     break. */
  function codexMarkdown(items, title) {
    const head = String(title || '').replace(/\s+/g, ' ').trim();
    const out = [`# ${head ? head.replaceAll('#', '\\#') : 'Conversation'}`];
    let turn = null;
    let cwd = '';
    const end = () => {
      if (!turn) return;
      const at = turn.cwd || cwd;
      const answerAt = turn.agent.map((it) => it.kind === 'text' && it.phase !== 'commentary' && !!mdSaid(it.text)).lastIndexOf(true);
      const before = answerAt < 0 ? turn.agent : turn.agent.slice(0, answerAt);
      const after = answerAt < 0 ? [] : turn.agent.slice(answerAt + 1);
      for (const u of turn.users) { const t = mdUser(u, at); if (t) out.push(mdQuote(t)); }
      const work = mdWork(before, at);
      if (work.length) out.push(`<details><summary>${work.length} previous ${work.length === 1 ? 'message' : 'messages'}</summary>\n\n${mdQuote(work.join('\n\n'))}\n</details>`);
      if (answerAt >= 0) out.push(mdSaid(turn.agent[answerAt].text));
      out.push(...mdWork(after, at));
      if (turn.cwd) cwd = turn.cwd;
      turn = null;
    };
    for (const it of items || []) {
      if (!it) continue;
      if (it.kind === 'user' && !it.sender) {
        if (!turn || turn.agent.length || it.turn == null || it.turn !== turn.turn) { end(); turn = { turn: it.turn, users: [], agent: [], cwd: '' }; }
        turn.users.push(it);
        continue;
      }
      if (it.kind !== 'text' && !mdKind(it)) continue;
      if (!turn) turn = { turn: it.turn, users: [], agent: [], cwd: '' };
      if (!turn.cwd && it.kind === 'tool') { const c = mdInput(it.input).cwd; if (typeof c === 'string' && c) turn.cwd = c; }
      turn.agent.push(it);
    }
    end();
    return `${out.join('\n\n').trimEnd()}\n`;
  }
  /* The words of a message in Codex's queue that has none of its own (`list` its attachments), as Codex's own page names
     one: its long paste by its start, or Pasted text, and how many more pastes there are; else how many selections it
     has; else how many pictures; else its files by name. */
  function codexQueueWords(list) {
    const all = Array.isArray(list) ? list.filter((a) => a && typeof a.kind === 'string') : [];
    const count = (kind) => all.filter((a) => a.kind === kind).length;
    const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const pastes = all.filter((a) => a.kind === 'paste');
    if (pastes.length) {
      const first = String(pastes[0].name || '').trim() || 'Pasted text';
      return pastes.length > 1 ? `${first} (+${many(pastes.length - 1, 'more pasted text attachment')})` : first;
    }
    if (count('selection')) return many(count('selection'), 'selection');
    if (count('image')) return many(count('image'), 'image');
    return all.map((a) => String(a.name || '')).filter(Boolean).join(', ');
  }

  /* The hooks, made once for a page in Codex's look, and the parts of chat.js's page only that page has. `S` holds the
     names of chat.js's page they take: AGENT and LOOK, ChatPage (P), its el and icon, the box over the message box
     (dock), the page's rows by item id (nodes), and its functions actButton, addBranchButton, cxCovered, askImage and
     drawAttImage. The hooks that answer for Codex's engine rather than its look (callWord, marksGoal) are given only
     where AGENT is Codex. It is the module's create: chat.js's page has a create of its own. */
  function makePart(S) {
  const { AGENT, LOOK, P, el, icon, dock, nodes, actButton, addBranchButton, cxCovered, askImage, drawAttImage } = S;
  /* The question a Codex card shows: its only one, or the one shown of a card of several that goes from one to the next
     as each is answered (q-paged); null for any other card. */
  function cxShownField(ask) {
    if (LOOK === 'panel' || !ask || !ask.form) return null;
    if (ask.el.classList.contains('q-one')) return ask.form.querySelector('.q-field');
    return ask.el.classList.contains('q-paged') ? ask.form.querySelector('.q-field:not([hidden])') : null;
  }
  /* The answers that can be picked on the question a Codex card shows (cxShownField), without the row for the user's own
     words (Other): [] for any other card. */
  function cxFirstAnswers(ask) {
    const field = cxShownField(ask);
    return field ? [...field.querySelectorAll('.q-option input')].filter((i) => i.type === 'radio' && !i.dataset.other && !i.disabled) : [];
  }
  /* Enter on a Codex question whose question shown has nothing picked: Codex's own card starts with the first answer of
     each single-choice question picked, so Enter answers with it, and on a card of several goes on to the next. Picks
     the answer `at` has the focus on, else the first; false when there is none to pick. */
  function cxPickFirst(ask, at) {
    const answers = cxFirstAnswers(ask);
    if (!answers.length || answers.some((i) => i.checked)) return false;
    const pick = answers.includes(at) ? at : answers[0];
    pick.click();
    return pick.checked;
  }
  /*
   * The arrow keys on a Codex question's card `entry`, as Codex's card takes them (keydown `e` anywhere on the card):
   * Up and Down pick the answer before or after the one with the focus, else the one picked (of several, the one
   * ticked last, cxCurrent), the focus going along when an answer had it. A question of one answer with nothing
   * picked starts on its first, as Codex's card does (cxPickFirst); with none (one's own answer chosen, or none ticked of several), Down
   * goes to the box for an answer of one's own, Up picks the last. Down from the last answer goes to that box too; at
   * either end nothing more happens, with no going round, but the answer the card starts on is then shown picked. An
   * answer of one question is picked without going on to the next (cxArrowPick); one of several is ticked or unticked. Left and Right show the question before or after on a card of several, the focus on the card,
   * nothing past the first or the last. Up in the box for one's own answer picks the last answer and puts the focus
   * on the card; the box keeps every other key, and so do the question's words (P.CARD_WORDS). None with a key held.
   */
  function cxCardKey(entry, e) {
    if (!/^Arrow(Up|Down|Left|Right)$/.test(e.key) || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (entry.askFolded || entry.sent || (entry.item && entry.item.decision)) return;
    const t = e.target;
    if (!t || typeof t.closest !== 'function') return;
    const words = t.closest(P.CARD_WORDS);
    if (words && entry.el.contains(words)) return;
    const field = () => cxShownField(entry);
    const choicesOf = (f) => [...f.querySelectorAll('input')].filter((i) => i.type === 'radio' || i.type === 'checkbox');
    const pick = (i) => { entry.cxArrowPick = true; try { i.click(); } finally { entry.cxArrowPick = false; } };
    if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type === 'text')) {
      const f = e.key === 'ArrowUp' ? field() : null;
      const answers = f ? choicesOf(f).filter((i) => !i.dataset.other && !i.disabled) : [];
      if (!f || t !== f.querySelector('input.q-other') || !answers.length) return;
      e.preventDefault();
      pick(answers[answers.length - 1]);
      entry.el.focus({ preventScroll: true });
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const count = entry.form.querySelectorAll('.q-field').length;
      if (!entry.el.classList.contains('q-paged') || count < 2 || typeof entry.showQuestion !== 'function') return;
      e.preventDefault();
      const n = entry.qPage + (e.key === 'ArrowRight' ? 1 : -1);
      if (n < 0 || n >= count) return;
      entry.showQuestion(n);
      entry.el.focus({ preventScroll: true });
      return;
    }
    const f = field();
    if (!f) return;
    e.preventDefault();
    const choices = choicesOf(f);
    const answers = choices.filter((i) => !i.dataset.other && !i.disabled);
    if (!answers.length) return;
    const own = f.querySelector('input.q-other');
    const ownChosen = choices.some((i) => i.dataset.other && i.checked) || (!!own && !!String(own.value || '').trim());
    const down = e.key === 'ArrowDown';
    const single = answers[0].type === 'radio';
    const on = answers.indexOf(t);
    const picked = cxCurrent(entry, answers);
    const at = on >= 0 ? on : picked >= 0 ? picked : single && !ownChosen ? 0 : -1;
    const last = answers.length - 1;
    if (down && own && (at === -1 || at === last)) { own.focus(); return; }
    const to = at === -1 && !down ? last : at + (down ? 1 : -1);
    if (to < 0 || to > last) {
      if (single && at >= 0 && !answers[at].checked) pick(answers[at]);
      return;
    }
    pick(answers[to]);
    if (on >= 0) answers[to].focus();
    else cxIntoView(entry.el, answers[to]);
  }
  /* Brings the answer `t` an arrow picked on card `card` into sight when the card scrolls in the room it has, as
     Codex's card does on a page too short for it; the focus, where it went along, does that by itself. Only the part of
     the card that scrolls moves, by as little as brings the row in: scrollIntoView would move the page too. */
  function cxIntoView(card, t) {
    const row = (t && typeof t.closest === 'function' && t.closest('.q-option, .cx-ask-opt')) || t;
    if (!row || typeof row.getBoundingClientRect !== 'function') return;
    const scrolls = (x) => x.scrollHeight > x.clientHeight + 1 && (typeof getComputedStyle !== 'function' || /^(auto|scroll)$/.test(getComputedStyle(x).overflowY));
    for (let x = row.parentElement; x; x = x.parentElement) {
      if (scrolls(x)) {
        const box = x.getBoundingClientRect(), r = row.getBoundingClientRect();
        if (r.top < box.top) x.scrollTop -= box.top - r.top;
        else if (r.bottom > box.bottom) x.scrollTop += Math.min(r.bottom - box.bottom, r.top - box.top);
        return;
      }
      if (x === card) return;
    }
  }

  /* Notes answer `t` of a Codex question's card `entry` ticked or unticked, by a click, a key or an arrow alike, as
     Codex's card keeps the answers of several in the order they were ticked. */
  function cxNoteTick(entry, t) {
    if (!entry || !t || t.type !== 'checkbox') return;
    entry.cxTicks = (entry.cxTicks || []).filter((i) => i !== t);
    if (t.checked) entry.cxTicks.push(t);
  }
  /* Where among `answers` the Up and Down of a Codex question's card `entry` start from: the one picked, or of several
     the one ticked last of those still ticked, as Codex's card takes the one last picked (in the order the page saw
     them ticked, cxNoteTick; the last on the card for those it never saw); -1 with none. */
  function cxCurrent(entry, answers) {
    const ticked = answers.filter((i) => i.checked);
    if (!ticked.length) return -1;
    const order = ((entry && entry.cxTicks) || []).filter((i) => ticked.includes(i));
    return answers.indexOf(order.length ? order[order.length - 1] : ticked[ticked.length - 1]);
  }
  /* An arrow `e` pressed out of the card of Codex question `entry`, the one waiting over the message box: Codex's page
     registers its card's arrows as keys of the whole page, so from the log, the page or any control not in a text
     field they do what they do on the card (cxCardKey), the focus staying where it is but where the card puts it (the
     box for one's own answer, the card for another question). Not while the card is folded, nor while `covered()`
     says a list, a menu or a box is open over the page. True once the key is the card's. */
  function cxPageArrow(entry, e, covered) {
    if (!entry || !entry.el || entry.askFolded || !e || !/^Arrow(Up|Down|Left|Right)$/.test(String(e.key))) return false;
    const t = e.target;
    if (t && entry.el.contains(t)) return false;
    if (!P.pageCardKey(e, t) || (typeof covered === 'function' && covered())) return false;
    cxCardKey(entry, e);
    return e.defaultPrevented === true;
  }
  const CODEX_CALL_NAMES = Object.freeze({ shell: 'Shell', apply_patch: 'Edit', todowrite: 'Update plan', websearch: 'Web search', read: 'Read', task: 'Agent',
    imageGeneration: 'Image', sleep: 'Sleep' });
  /* The lines each file of a multi-file change adds and removes ({ added, removed }), by the words of the row naming it
     ({ k: 'f' }): its '+' and '-' rows up to the next file's row, a "Move to" row naming the same file's new place. As
     Codex's page, none for a file the change deletes or for one where it adds and removes no lines. `files`, the change's
     own counts over all its rows (view-model.js filesOf), are taken when it has them: the rows here end at the most a
     change shows. */
  function fileCounts(rows, files = null) {
    const out = new Map();
    if (files && typeof files === 'object') {
      for (const [t, n] of Object.entries(files)) if (n && (n.added || n.removed)) out.set(t, { added: Number(n.added) || 0, removed: Number(n.removed) || 0 });
      return out;
    }
    let at = null;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r) continue;
      if (r.k === 'f') {
        const t = String(r.t || '');
        if (/^Move to /.test(t)) continue;
        at = /^Delete /.test(t) ? null : { added: 0, removed: 0 };
        if (at) out.set(t, at);
      } else if (at && r.k === '+') at.added += 1;
      else if (at && r.k === '-') at.removed += 1;
    }
    for (const [t, n] of out) if (!n.added && !n.removed) out.delete(t);
    return out;
  }
  /* The pictures of a message in Codex's queue, small before its words as Codex's own page draws them: from the data:
     URL Codex gives, or read from the file Codex was given, as a sent picture's card reads it (attachmentEl). Null for
     a message with none to draw. */
  function codexQueuedThumbs(list) {
    const pics = (Array.isArray(list) ? list : []).filter((a) => a && a.kind === 'image').map((a) => P.attachmentCard(a)).filter((c) => c.dataUrl || c.thumb);
    if (!pics.length) return null;
    const box = el('span', 'queued-thumbs');
    for (const c of pics) {
      const img = el('img', 'att-img');
      img.alt = 'Image attachment';
      img.draggable = false;
      if (c.dataUrl) img.src = c.dataUrl;
      else {
        img.dataset.src = c.thumb;
        askImage(c.thumb, true);
        drawAttImage(img);
      }
      box.append(img);
    }
    return box;
  }
  /* Enter `e` pressed with the focus on `at` out of the card of Codex question `ask`, the one waiting over the message
     box: Codex's page registers its card's Enter as a key of the whole page, so from the log, the page or any part
     that is no control and no text field it does what it does on the card (P.pageCardKey). Not while the card is
     folded or something is open over the page (cxCovered). */
  function cxPageEnter(ask, e, at) {
    return !!ask && !ask.askFolded && !(at && ask.el.contains(at)) && P.pageCardKey(e, at) && !cxCovered(ask.el);
  }
  /* The words over the steps of a subagent's run that are left out: Codex's page keeps their count. */
  function olderSteps(dropped) {
    return `${dropped} earlier step${dropped === 1 ? '' : 's'} not shown`;
  }
  /* A question field's words, { question, header }: Codex's engine gives the header as the field's title and the
     question as its description. */
  function fieldWords(f) {
    return { question: f.description || f.title || '', header: f.description ? f.title || '' : '' };
  }
  /* A yes-or-no field `f` that must be answered, as Codex's form has it: two choices, Yes and No, neither picked at first,
     each input named as the form names its inputs (`name`); [{ label, input }]. */
  function yesNoChoices(f, name) {
    return [['Yes', 'true'], ['No', 'false']].map(([word, value]) => {
      const label = el('label', 'q-option');
      const i = el('input');
      i.type = 'radio';
      i.name = name(f.key);
      i.value = value;
      i.checked = f.default === (value === 'true');
      i.dataset.yesNo = '1';
      label.append(i, el('span', null, word));
      return { label, input: i };
    });
  }
  /* The kind of box Codex's form gives a field of `format`: an email address, a URL and a date have boxes of their own. */
  function textKind(format) {
    return { email: 'email', uri: 'url', date: 'date' }[format];
  }
  /* The keys of Codex question card `entry`: its arrows (cxCardKey), none while something is open over the page
     (cxCovered), and the order the answers of several are ticked in, where Up and Down start from (cxNoteTick). */
  function askCardKeys(entry) {
    entry.el.addEventListener('keydown', (e) => { if (!cxCovered(entry.el)) cxCardKey(entry, e); });
    if (entry.form) entry.form.addEventListener('change', (e) => cxNoteTick(entry, e.target));
  }
  /* What a question docked over the message box goes over: Work locally, which a Codex page puts there. */
  function dockOver() {
    return [...dock.children].find((c) => c.classList && c.classList.contains('cx-where'));
  }
  /* The name of a Codex call's kind (CODEX_CALL_NAMES), '' for a call of any other. */
  function callWord(name) {
    return Object.prototype.hasOwnProperty.call(CODEX_CALL_NAMES, name) ? CODEX_CALL_NAMES[name] : '';
  }
  /* A new file's lines, as Codex's page counts them: how many. */
  function writeLabel(change) {
    return `${change.added} line${change.added === 1 ? '' : 's'}`;
  }
  /* Under a reply, Codex's … menu and Branch in new chat. */
  function replyMore(host) {
    host.moreBtn = actButton('reply-more', 'ellipsis', 'More actions');
    host.moreBtn.setAttribute('aria-haspopup', 'menu');
    host.moreBtn.setAttribute('aria-expanded', 'false');
    host.acts.append(host.moreBtn);
    addBranchButton(host);
  }
  /* A request's words as Codex asks it (window.CodexTimeline.askWords), null without them. */
  function requestWords(req, subagent) {
    return window.CodexTimeline ? window.CodexTimeline.askWords(req, subagent) : null;
  }
  /* A request answered here whose call has a row of its own is put away at once, as Codex's own page puts its card
     away and lets the call's row show what it does. */
  function hideAnswered(entry, item) {
    if (entry.sent && !!item.toolItem && nodes.has(item.toolItem)) entry.el.hidden = true;
  }
  /* The icon of a code block's copy button. */
  function copyIcon() {
    return icon('copy');
  }
  /* What a page in Codex's look does where chat.js asks: a card turned to another question leaves the focus where it
     is, the card takes its arrows itself, Enter submits once an answer is picked, an MCP call shows its result under
     its row once it has one, and a change it asks to make has a request line on its file. */
  const cxYes = () => true;
  return {
    olderSteps, fieldWords, yesNoChoices, textKind, turnKeepsFocus: cxYes, ownCardArrows: cxYes, enterHint: cxYes, askCardKeys,
    dockOver, fileCounts, writeLabel, replyMore, showsMcpResult: cxYes, requestWords, fileLineAsks: cxYes, hideAnswered,
    copyIcon, cxShownField, cxFirstAnswers, cxPickFirst, cxPageArrow, cxPageEnter, codexQueuedThumbs,
    ...(AGENT === 'Codex' ? { callWord, marksGoal: cxYes } : {}),
  };
  }

  return { codexMarkdown, codexQueueWords, create: makePart };
}));
