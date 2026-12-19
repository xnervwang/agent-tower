// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, the steps of a subagent are drawn while the turn that waits for it runs, as the Claude Code
 * panel's new look draws a subagent's own messages: in the log in the order they come, after the rows of the model's
 * reply that made the calls, since a subagent's messages come once the reply's calls have all come. So the steps of all
 * the subagents of one reply are drawn together, in the order they came, under the reply's last Agent call's row
 * (chat.js paintAgentSteps, paintAll()), and none under the others. Each step is a row
 * on the log's line: a message in the reply's look with a grey dot, a call with a dot for its state, headed as the panel
 * heads the call's row (claude-call-head.js: a file's name as a link, then what follows it and its folder in grey, or the
 * call's words) and drawn whole and open, as the panel draws the same call's row in the main conversation: a command's
 * box with the command and its output, a tool's fields and result, a search's words at the right (bodyOf())
 * (claude-agent-steps.css). The steps are not shown:
 *
 *   - for a subagent that runs in the background, whose messages the panel shows only in the subagent's details on the
 *     agent map;
 *   - for steps read back from a transcript (`replayed`, view-model childStep), as the panel shows none of a subagent's
 *     messages in a conversation it opens again;
 *   - while the subagent filter shows the main conversation only (body.hide-subagents).
 *
 * A ToolSearch call is not drawn as a step either (HIDDEN_CALLS): the panel draws no row for it anywhere, and the view
 * model draws none for one in the main conversation.
 *
 *   steps(child, background)   the steps to draw: { entries, dropped }, or null for none.
 *   paint(entry, item, d)      draws them in a box at the end of call row `entry` (the box made the first time, kept
 *                              after that), `item` the call's view item with its `child`; `d`: { doc, background,
 *                              render(target, text) the page's markdown, head(step) the head of a call's row as the
 *                              panel heads it ({ name, file, label, after, dir, words }, claude-call-head.js head()), or
 *                              without it name(tool, step) the name a call row shows for tool `tool`, `step` the step,
 *                              before the step's own words, each such row folded with its result under it;
 *                              unknown(step) the subject and fields of a call of a tool Claude Code does not have
 *                              (claude-call-head.js unknownCall), or null; exit(step) how a failed command's row ends
 *                              by its exit code, { word, failed, out } (see bodyOf()), or null; shown(step) what the
 *                              box of a call that failed shows of its result }. A step that has not changed since the
 *                              last
 *                              draw keeps its row; a step's folded row that was open stays open when drawn again. The
 *                              log's line runs from the call's dot to the last step's (lineInto()), measured once the
 *                              box is laid out and again as its size changes.
 *   paintAll(entry, members, d)
 *                              the same for the steps of several subagents together (merged()), `members` being
 *                              [{ child, background }]; with none to draw the box is hidden.
 *   merged(members)            those steps in the order they came: { entries, dropped }, or null for none.
 *   bodyOf(step, d)            what a call step's whole row has besides its head: { end, exit, box } (see bodyOf()).
 *   readWords(result, input)   what a Read's row says at its right.
 *
 * The parts without a DOM can be required by the tests; the page loads the file as window.ClaudeAgentSteps before
 * chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeAgentSteps = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const BOX = 'agent-steps';
  const ROW = 'has-agent-steps';
  /* How far the call's dot is below the top of its row, and a step's dot below the top of the step (chat.css .tl). */
  const ROW_DOT = 22;
  const STEP_DOT = 10;
  const parts = new WeakMap();
  /* The calls the panel draws no row for (src/ui/view-model.js HIDDEN_TOOLS). */
  const HIDDEN_CALLS = new Set(['ToolSearch']);

  /* The steps to draw under the call row of subagent `child`. */
  function steps(child, background) {
    if (!child || typeof child !== 'object' || background) return null;
    const all = (Array.isArray(child.entries) ? child.entries : []).filter((e) => !(e && e.kind === 'tool' && HIDDEN_CALLS.has(String(e.name || ''))));
    const entries = all.filter((e) => e && typeof e === 'object' && e.replayed !== true && (e.kind === 'tool' || String(e.text || '').trim() !== ''));
    if (!entries.length) return null;
    /* How many earlier steps were dropped from the start of the child's list; counted only while none of its steps
       was read back. */
    const dropped = entries.length === all.length ? Number(child.dropped) || 0 : 0;
    return { entries, dropped };
  }

  /* The key of a step's row: the row is drawn again when its key changes. */
  const keyOf = (e) => JSON.stringify([e.kind, e.text || '', e.name || '', e.summary || '', e.state || '', e.result || '', e.end || '', e.head || null, e.path || '']);

  const SHELLS = Object.freeze({ Bash: '$', PowerShell: '>' });
  /* A search that found nothing, as the program says it (the panel's own test of it). */
  const NO_MATCHES = /^No (matches|files) found(\n\nFound 0 total occurrences across 0 files\.( with pagination = offset: \d{1,16})?)?$/;
  /* The program's note in a Read's result for a file with nothing in it. */
  const EMPTY_FILE = /^<system-reminder>Warning: the file exists but (the contents are empty|is shorter than the provided offset \(\d+\)\. The file has 0 lines)\.<\/system-reminder>$/;
  const NUMBERED = /^\s*(\d+)[\t:\u2192]/;
  const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
  const lineCount = (s) => s.split('\n').filter((l) => l.trim() !== '').length;

  /* What a Read's row says at its right, as the panel's ReadLineCount: Empty file for a file with nothing in it, the
     lines read where they are as many as its `limit` asked for; '' otherwise. */
  function readWords(result, input) {
    if (EMPTY_FILE.test(result)) return 'Empty file';
    const first = Number((NUMBERED.exec(result) || [])[1]);
    if (!Number.isFinite(first)) return '';
    let n = 0;
    for (const line of result.split('\n')) {
      if (Number((NUMBERED.exec(line) || [])[1]) !== first + n) { if (line !== '') return ''; break; }
      n++;
    }
    return n > 0 && n === Number(input.limit) ? (n === 1 ? `line ${first}` : `lines ${first}-${first + n - 1}`) : '';
  }

  /* What the box of call step `e` shows of its result `result`: for a call that failed, what d.shown(e) gives where the
     page gives it (none of the program's own sentence for a call the user stopped or declined, as the panel's box
     leaves it out), else the result. */
  function shownOf(e, d, result) {
    if (!e || e.state !== 'error' || typeof d.shown !== 'function') return result;
    return String(d.shown(e) || '').replace(/\s+$/, '');
  }

  /*
   * The body of call step `e`'s row, as the Claude Code panel's new look draws the row of the same call in a
   * subagent's messages, which it draws as it draws the main conversation's rows, open: { end, box }. `end` is what the
   * row says at its right ('' for nothing); `box`, null for none, what the box under the row holds: `command`
   * ({ sign, text }) a shell's command after its sign, `fields` ([name, value] pairs) the input of a tool Claude Code
   * does not have but its subject (d.unknown(e): claude-call-head.js unknownCall's), and `out` the result. By tool:
   *   Bash, PowerShell   the box: the command, and the output once there is one;
   *   Grep, Glob         no box; at the right No matches found / No files found, or how many files or lines came;
   *   Read               no box; at the right what readWords() says;
   *   an MCP tool        the box with its result;
   *   a tool Claude Code does not have
   *                      the box with its other fields and its result;
   *   any call that failed the box with what came back;
   *   any other call     the row alone.
   */
  function bodyOf(e, d = {}) {
    const input = e && e.head && typeof e.head === 'object' ? e.head : {};
    const name = String((e && e.name) || '');
    const result = String((e && e.result) || '').replace(/\s+$/, '');
    const failed = !!e && e.state === 'error';
    const sign = SHELLS[name];
    if (sign) {
      const command = typeof input.command === 'string' ? input.command : '';
      /* A command that failed with an exit code (d.exit(e): { word, failed, out }) also has `exit`, what the row says at
         its right in place of the word for how the call ended, and its box the output without that code's line, as
         the panel writes the code at the row's end alone. */
      const code = failed && typeof d.exit === 'function' ? d.exit(e) : null;
      const exit = code && code.word ? { word: String(code.word), failed: code.failed !== false } : null;
      const out = exit && typeof code.out === 'string' ? code.out.replace(/\s+$/, '') : shownOf(e, d, result);
      return { end: '', ...(exit ? { exit } : {}), box: command || out ? { command: command ? { sign, text: command } : null, fields: null, out } : null };
    }
    if (failed) {
      const out = shownOf(e, d, result);
      return { end: '', box: out ? { command: null, fields: null, out } : null };
    }
    if (name === 'Grep' || name === 'Glob') {
      if (!result) return { end: '', box: null };
      if (NO_MATCHES.test(result)) return { end: result.split('\n')[0], box: null };
      const files = /^Found (\d+) files?(?=\n|$)/.exec(result);
      if (files) return { end: plural(Number(files[1]), 'file'), box: null };
      return { end: plural(lineCount(result), name === 'Glob' ? 'file' : 'line'), box: null };
    }
    if (name === 'Read') return { end: e.state === 'done' ? readWords(result, input) : '', box: null };
    if (/^mcp__/.test(name)) return { end: '', box: result ? { command: null, fields: null, out: result } : null };
    const unknown = typeof d.unknown === 'function' ? d.unknown(e) : null;
    if (unknown) {
      const fields = unknown.fields ? Object.entries(unknown.fields).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]) : null;
      return { end: '', box: fields || result ? { command: null, fields, out: result } : null };
    }
    return { end: '', box: null };
  }

  /* The box under a call step's row (bodyOf's `box`). */
  function boxOf(box, make) {
    const node = make('div', 'step-box');
    if (box.command) {
      const cmd = make('pre', 'step-cmd');
      cmd.append(make('span', 'step-sign', `${box.command.sign} `), box.command.text);
      node.append(cmd);
    }
    if (box.fields && box.fields.length) {
      const fields = make('div', 'step-fields');
      for (const [k, v] of box.fields) {
        const row = make('div', 'step-field');
        row.append(make('span', 'step-field-name', k), make('span', 'step-field-value', v));
        fields.append(row);
      }
      node.append(fields);
    }
    if (box.out) node.append(make('pre', `step-out${box.command ? ' step-out-shell' : ''}`, box.out));
    return node;
  }

  /* Writes the head of call row `head` from `h`, the head d.head gives the call (claude-call-head.js head()): its name,
     then a file's name as a link that opens the file, what follows the name and its folder, or else the call's words,
     an MCP tool's after a dot (claude-agent-steps.css step-mcp). */
  function headInto(head, h, make) {
    head.append(make('span', h.mcp && h.words ? 'step-name step-mcp' : 'step-name', h.name));
    if (h.file) {
      const link = make('span', 'step-words step-file file-link', h.label);
      link.dataset.path = h.file;
      link.title = h.file;
      head.append(link);
      if (h.after) head.append(make('span', 'step-after', h.after));
      if (h.dir) head.append(make('span', 'step-dir', h.dir));
    } else if (h.words) head.append(make('span', 'step-words', h.words));
  }

  /* The words for how a call ended that are a failure's, drawn in the error ink (claude-agent-steps.css step-end). */
  const FAILED_END = /^Failed\b/;
  /* A call that ended without failing, one the user stopped, declined or interrupted (its end a word that is not a
     failure's, or its exit code one that names no failure), is marked step-halted: its dot is the ring the panel draws
     for such a call, not the red dot of one that failed (claude-agent-steps.css). */
  const halted = (e, exit) => e.state === 'error' && (exit ? exit.failed === false : !!e.end && !FAILED_END.test(String(e.end)));
  function stepRow(doc, e, d, open) {
    const make = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    if (e.kind === 'tool') {
      const state = `state-${e.state === 'error' ? 'error' : e.state === 'running' ? 'running' : 'done'}`;
      const h = typeof d.head === 'function' ? d.head(e) : null;
      /* With heads as the panel's (a Claude Code page), the row is drawn whole and open, as the panel's: its head and,
         at its right or in a box under it, its body (bodyOf()). */
      if (h) {
        const row = make('div', `agent-step step-call step-whole ${state}`);
        const head = make('div', 'step-head');
        headInto(head, h, make);
        const body = bodyOf(e, d);
        /* A command that failed with an exit code ends with that code in the error pill of the main conversation's
           command rows (chat.css .exit-code), or the word for how it ended by it, in place of Failed. */
        if (body.exit) head.append(make('span', body.exit.failed ? 'step-exit exit-code' : 'step-said', body.exit.word));
        else if (e.state === 'error' && e.end) head.append(make('span', `step-end${FAILED_END.test(String(e.end)) ? ' failed' : ''}`, String(e.end)));
        else if (body.end) head.append(make('span', 'step-said', body.end));
        row.append(head);
        if (body.box) row.append(boxOf(body.box, make));
        if (halted(e, body.exit)) row.classList.add('step-halted');
        row.dataset.step = String(e.id || '');
        return row;
      }
      const row = make('details', `agent-step step-call ${state}${halted(e, null) ? ' step-halted' : ''}`);
      const head = make('summary', 'step-head');
      const name = typeof d.name === 'function' ? d.name(String(e.name || ''), e) : '';
      head.append(make('span', 'step-name', name || String(e.name || 'Tool')));
      if (e.summary) head.append(make('span', 'step-words', String(e.summary)));
      if (e.state === 'error' && e.end) head.append(make('span', 'step-end', String(e.end)));
      row.append(head);
      const result = String(e.result || '').trimEnd();
      if (result) row.append(make('pre', 'step-out', result));
      else row.classList.add('step-bare');
      row.dataset.step = String(e.id || '');
      row.open = !!result && open.has(row.dataset.step);
      return row;
    }
    if (e.kind === 'reasoning') {
      const row = make('details', 'agent-step step-thinking');
      row.append(make('summary', 'step-head', 'Thinking'), make('div', 'step-thought', String(e.text || '')));
      return row;
    }
    const row = make('div', 'agent-step step-text');
    const words = make('div', 'md');
    if (typeof d.render === 'function') d.render(words, String(e.text || ''));
    else words.textContent = String(e.text || '');
    row.append(words);
    return row;
  }

  /* Sets where the log's line runs from the call's dot to the last step's, as the panel draws it between its rows: how
     far above the box it starts and how far above the box's bottom it ends (claude-agent-steps.css). */
  function lineInto(box) {
    const last = box.lastElementChild;
    if (!last || !box.isConnected || box.offsetParent === null) return;
    const up = Math.max(0, box.offsetTop - ROW_DOT);
    const down = Math.max(0, box.offsetHeight - (last.offsetTop + STEP_DOT));
    box.style.setProperty('--steps-up', `${up}px`);
    box.style.setProperty('--steps-down', `${down}px`);
  }

  function partsOf(entry, doc) {
    let p = parts.get(entry);
    if (p) return p;
    const box = doc.createElement('div');
    box.className = BOX;
    box.hidden = true;
    p = { box, rows: [], keys: [], more: null, watch: null, frame: 0 };
    const view = doc.defaultView;
    if (view && typeof view.ResizeObserver === 'function') {
      p.watch = new view.ResizeObserver(() => lineInto(box));
      p.watch.observe(box);
    }
    parts.set(entry, p);
    return p;
  }

  /* The steps of the subagents `members` ([{ child, background }]) to draw together, in the order they came among the
     conversation's subagents (each step's `n`, src/ui/view-model.js childStep; one without it after those with it, in
     the members' order), the steps of each as steps() gives them, and how many were dropped from the start of their
     lists; null for none. */
  function merged(members) {
    const all = [];
    let dropped = 0;
    (members || []).forEach((m, k) => {
      const s = m ? steps(m.child, m.background === true) : null;
      if (!s) return;
      dropped += s.dropped;
      s.entries.forEach((e, i) => all.push({ e, k, i }));
    });
    if (!all.length) return null;
    const order = (x) => (Number.isFinite(x.e.n) ? x.e.n : Infinity);
    all.sort((a, b) => (order(a) === order(b) ? a.k - b.k || a.i - b.i : order(a) - order(b)));
    return { entries: all.map((x) => x.e), dropped };
  }

  function paint(entry, item, d = {}) {
    return paintAll(entry, item && item.kind === 'tool' && item.child ? [{ child: item.child, background: d.background === true }] : [], d);
  }

  function paintAll(entry, members, d = {}) {
    if (!entry || !entry.el) return false;
    const doc = d.doc || entry.el.ownerDocument;
    const had = parts.get(entry);
    const shown = merged(members);
    entry.el.classList.toggle(ROW, !!shown);
    if (!shown) {
      if (had) had.box.hidden = true;
      return false;
    }
    const p = partsOf(entry, doc);
    const open = new Set(p.rows.filter((r) => r.open && r.dataset.step).map((r) => r.dataset.step));
    const keys = shown.entries.map(keyOf);
    /* A step unchanged since the rows were last drawn keeps its row. Rows are matched by position, shifted by the
       number of steps dropped from the start of the list since then. */
    const shift = p.keys.length ? Math.max(0, p.keys.indexOf(keys[0])) : 0;
    const rows = shown.entries.map((e, i) => (p.keys[i + shift] === keys[i] ? p.rows[i + shift] : stepRow(doc, e, d, open)));
    p.rows = rows;
    p.keys = keys;
    if (shown.dropped) {
      if (!p.more) { p.more = doc.createElement('div'); p.more.className = 'agent-step step-more'; p.more.textContent = 'Older steps are not shown'; }
    }
    const all = shown.dropped ? [p.more, ...rows] : rows;
    const kids = p.box.children;
    if (all.length !== kids.length || all.some((r, i) => kids[i] !== r)) p.box.replaceChildren(...all);
    p.box.hidden = false;
    if (entry.el.lastElementChild !== p.box) entry.el.append(p.box);
    const view = doc.defaultView;
    if (view && typeof view.requestAnimationFrame === 'function') {
      if (!p.frame) p.frame = view.requestAnimationFrame(() => { p.frame = 0; lineInto(p.box); });
    } else lineInto(p.box);
    return true;
  }

  return { steps, merged, paint, paintAll, lineInto, bodyOf, readWords, BOX, ROW, ROW_DOT, STEP_DOT, HIDDEN_CALLS };
}));
