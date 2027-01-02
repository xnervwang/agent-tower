// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's Slash commands dialog, as its panel's new look draws it (/help, and Slash commands under Customize in
 * its command menu): a filter box over the commands of the command menu's Slash Commands section, each by its name and
 * description; one that is a skill also with the skill's source and size ("plugin · ~200 tokens") and its state, a
 * button with a menu of the four states (On, Name only, User only, Off), or the state and "locked" where it cannot be
 * changed, with why; and the skills no command stands for, which are not picked. The rows go by name. Picking a command
 * closes the dialog and takes the command as the command menu would. A command's words are those of its line in the
 * command menu (`menuDescription`) where the program gives them, else its description.
 *
 * /skills opens it with the skills first (open({ skillsFirst: true })), as the panel opens it for that command: while
 * nothing is typed in the box, the rows that are skills under Skills and the others under Other commands, each in
 * their order by name; the skills are asked for then from a program started for them where none runs.
 *
 * The skills are the host's 'claudeDialog' { kind: 'skills', seq, start: false } (Claude Code's get_skills_dialog, from
 * a program that runs: none is started for it, as the panel opens this dialog from /help), a state changed with
 * 'claudeOp' { seq, kind: 'skill', name, state } (chat/src/host/claude-extras.js), both under seqs of this dialog's
 * own, which the page's other dialogs (claude-extras.js) leave alone. While they are
 * read the dialog lists the commands and says it is loading the skills; where the program gives none it lists the
 * commands alone, and where the read failed it says why.
 *
 * The page loads it as window.ClaudeSlashDialog after claude-extras.js, whose words for a skill's state it uses, and
 * claude-signs.js, whose cross its close button draws; chat.js makes one with create() on a Claude Code page, and one
 * with `skills` false on an OpenCode or Antigravity page, whose /help opens it.
 * skillOf(), dialogRows(), dialogGroups() and stateChoices() are the logic, for the tests.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./claude-extras.js') : root.ClaudeExtras, node ? require('./claude-signs.js') : root.ClaudeSigns);
  if (node) module.exports = api;
  else root.ClaudeSlashDialog = api;
}(typeof self !== 'undefined' ? self : this, (X, Signs) => {
  /* The Claude Code panel's words. */
  const TITLE = 'Slash commands';
  const FILTER = 'Filter commands…';
  const NO_MATCH = 'No matching commands';
  const NONE = 'No slash commands available';
  const LOADING = 'Loading skills…';
  /* The headings of the two parts of the list when /skills opened the dialog. */
  const SKILLS_HEADING = 'Skills';
  const OTHERS_HEADING = 'Other commands';
  /* This dialog's seqs start far above those of the page's other dialogs (claude-extras.js), so that neither takes the
     other's answers. */
  const SEQ_FROM = 1000000000;

  const text = (v) => (typeof v === 'string' ? v : '');
  /* The words typed in the filter box as it reads them: trimmed, without a leading slash, in lower case. */
  const typedOf = (query) => {
    const t = text(query).trim();
    return (t.startsWith('/') ? t.slice(1) : t).toLowerCase();
  };
  /* Whether `typed` stands anywhere in one of `fields`, case aside; anything does for no words. */
  const holds = (typed, ...fields) => !typed || fields.some((f) => text(f).toLowerCase().includes(typed));
  /* A command's words in the list: its line's in the command menu, else its description. */
  const wordsOf = (c) => text(c && c.menuDescription) || text(c && c.description);

  /*
   * The skill that command `command` ({ name, aliases }) stands for among `skills` (the engine's skillsOf rows), as
   * Claude Code's panel pairs them: of the skills listed for Claude (`advertised`), the one named by one of the command's
   * names with a plugin's prefix (those with a colon), else the one of the command's name, else the one without a colon
   * shown by that name; none where a step finds more than one, or where none finds one.
   */
  function skillOf(command, skills) {
    const name = text(command && command.name);
    if (!name) return null;
    const listed = (Array.isArray(skills) ? skills : []).filter((s) => s && typeof s.name === 'string' && s.advertised !== false);
    const prefixed = (Array.isArray(command.aliases) ? command.aliases : []).filter((a) => typeof a === 'string' && a.includes(':'));
    for (const found of [listed.filter((s) => prefixed.includes(s.name)), listed.filter((s) => s.name === name),
      listed.filter((s) => !s.name.includes(':') && text(s.displayName) === name)]) {
      if (found.length === 1) return found[0];
      if (found.length > 1) return null;
    }
    return null;
  }

  /*
   * The dialog's rows for the words typed in its box (`query`), by name: each command of `commands` (chat.js
   * slashSection) with the words in its name, description or other names, { kind: 'command', command, skill } with the
   * skill it stands for (skillOf) or null; and each skill of `skills` that no command stands for, with the words in its
   * name, description or source, { kind: 'skill', skill, name }, named /<its shown name>, or /<its own name> where
   * another of them is shown by that name too. `skills` is null while they are not read.
   */
  function dialogRows(commands, skills, query = '') {
    const typed = typedOf(query);
    const all = (Array.isArray(skills) ? skills : []).filter((s) => s && typeof s.name === 'string');
    const paired = (Array.isArray(commands) ? commands : []).filter((c) => c && typeof c.name === 'string' && c.name)
      .map((c) => ({ c, s: skillOf(c, all) }));
    const used = new Set(paired.map((x) => x.s).filter(Boolean));
    const rows = paired.filter(({ c }) => holds(typed, `/${c.name}`, c.description, c.menuDescription, ...(Array.isArray(c.aliases) ? c.aliases : [])))
      .map(({ c, s }) => ({ kind: 'command', command: c, skill: s }));
    const rest = all.filter((s) => !used.has(s));
    const shown = (s) => text(s.displayName) || s.name;
    for (const s of rest) {
      if (!holds(typed, shown(s), s.description, s.source)) continue;
      const twin = rest.some((o) => o !== s && shown(o) === shown(s));
      rows.push({ kind: 'skill', skill: s, name: `/${twin ? s.name : shown(s)}` });
    }
    const nameOf = (r) => (r.kind === 'command' ? `/${r.command.name}` : r.name);
    return rows.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  }

  /*
   * The parts the dialog draws `rows` (dialogRows) in: [{ heading, rows }]. With `skillsFirst` and nothing typed
   * (`query`), the rows that are skills (a command that stands for one, or a skill alone) under SKILLS_HEADING, then the
   * others under OTHERS_HEADING, each in the rows' order, as the panel's dialog opened by /skills lists them; a part with
   * no rows is left out, and with no skills at all the rows come as one part with no heading. Otherwise one part with no
   * heading.
   */
  function dialogGroups(rows, { skillsFirst = false, query = '' } = {}) {
    const list = Array.isArray(rows) ? rows : [];
    const isSkill = (r) => r.kind === 'skill' || !!r.skill;
    if (!skillsFirst || typedOf(query) || !list.some(isSkill)) return list.length ? [{ heading: '', rows: list }] : [];
    return [{ heading: SKILLS_HEADING, rows: list.filter(isSkill) }, { heading: OTHERS_HEADING, rows: list.filter((r) => !isSkill(r)) }]
      .filter((g) => g.rows.length);
  }

  /* The four states of a skill in the panel's order and words (claude-extras.js skillRows): [{ state, label, note }]. */
  function stateChoices() {
    const rows = X.skillRows({ skills: X.SKILL_ORDER.map((state) => ({ name: state, state })) });
    return X.SKILL_ORDER.map((state) => {
      const r = rows.find((x) => x.stateId === state);
      return { state, label: r ? r.label : state, note: r ? r.title : '' };
    });
  }
  /* Skill `s` in the panel's words: { key, source, stateId, label, state, locked, title } (skillRows). */
  const skillView = (s) => X.skillRows({ skills: [s] })[0] || null;

  /*
   * The dialog on the page. `el(tag, cls, text)` and `icon(name)` make its parts, `post` sends to the host;
   * `commands(typed)` gives the commands it lists (with `typed` true once words are typed in the box), `pick(command)`
   * takes the one picked; `before()` runs as it opens (to close the page's other boxes), `after()` once it closed.
   * With `skills` false, for a page whose agent has no Claude Code skills, it lists the commands alone: it asks the
   * host for no skills, says nothing of loading them, and leaves their answers alone.
   */
  function create({ el, icon, post, commands, pick, before = () => {}, after = () => {}, skills = true }) {
    /* Marks `n` as working: Loading skills…, which a Claude Code page writes after a turning ring
       (media/claude-look.css). */
    const working = (n) => { n.setAttribute('data-working', ''); return n; };
    let seq = SEQ_FROM;
    let d = null;
    /* The state changes asked for and not answered yet, by their seq. */
    const waiting = new Map();
    const button = (cls, words, onClick) => {
      const b = el('button', cls, words);
      b.type = 'button';
      if (onClick) b.addEventListener('click', onClick);
      return b;
    };
    const statusLine = (words, cls) => {
      const p = el('p', cls, words);
      p.setAttribute('role', cls.includes('warn') ? 'alert' : 'status');
      return p;
    };

    /* Esc closes an open state menu, then the dialog, before the page would stop the turn with it; Up and Down go
       through the box and the commands. */
    function onKey(e) {
      if (!d || e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (d.menu) { d.menu = ''; paint(); return; }
        close();
        return;
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && !e.ctrlKey && !e.metaKey && d.box.contains(document.activeElement)) {
        const stops = [d.filter, ...[...d.content.querySelectorAll('.cl-skill-words')].filter((n) => n.tagName === 'BUTTON')];
        const at = stops.indexOf(document.activeElement);
        if (at < 0) return;
        e.preventDefault();
        const next = stops[Math.min(stops.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) next.focus();
      }
    }
    function close() {
      if (!d) return;
      d.cover.remove();
      d = null;
      document.removeEventListener('keydown', onKey, true);
      after();
    }
    function open({ skillsFirst = false } = {}) {
      before();
      if (d) { d.skillsFirst = skillsFirst === true && skills !== false; paint(); d.filter.focus(); return; }
      const cover = el('div', 'cl-cover');
      const box = el('div', 'cl-dialog-box cl-slash-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', TITLE);
      box.tabIndex = -1;
      const head = el('div', 'cl-dialog-head');
      const x = button('cl-icon-btn', null, close);
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(Signs.sign('close'));
      head.append(el('h2', 'cl-dialog-title', TITLE), x);
      const filter = el('input', 'cl-search');
      filter.type = 'text';
      filter.placeholder = FILTER;
      filter.spellcheck = false;
      filter.setAttribute('aria-label', 'Filter commands');
      filter.addEventListener('input', () => { if (!d) return; d.query = filter.value; d.menu = ''; paint(); });
      const content = el('div', 'cl-dialog-content');
      /* A state menu floats by its button: it closes when the list scrolls, or on a click anywhere else. */
      content.addEventListener('scroll', () => { if (d && d.menu) { d.menu = ''; paint(); } });
      box.addEventListener('click', (e) => { if (d && d.menu && !(e.target.closest && e.target.closest('.cl-skill-pick'))) { d.menu = ''; paint(); } });
      /* The filter in a field of its own, which draws a magnifier at its left as the panel's does
         (claude-command-filter.css). */
      const field = el('div', 'cl-search-field');
      field.append(filter);
      box.append(head, field, content);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) close(); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      d = { cover, box, filter, content, query: '', seq: ++seq, skills: null, error: '', loading: skills !== false, menu: '', saving: '', result: null,
        skillsFirst: skillsFirst === true && skills !== false };
      paint();
      filter.focus();
      if (skills === false) return;
      /* As the panel's dialog asks for them: from a program that runs, starting none; /skills asks for them as the
         panel's /skills does, starting the program where none runs. */
      if (d.skillsFirst) post({ type: 'claudeDialog', kind: 'skills', seq: d.seq });
      else post({ type: 'claudeDialog', kind: 'skills', seq: d.seq, start: false });
    }

    function paint() {
      if (!d) return;
      const typed = typedOf(d.query);
      const rows = dialogRows(commands(!!typed), d.skills, d.query);
      const out = [];
      if (d.error) out.push(statusLine(d.error, 'cl-done warn'));
      if (d.result) out.push(statusLine(d.result.text, `cl-done${d.result.warn ? ' warn' : ''}${d.result.quiet ? ' quiet' : ''}`));
      if (!rows.length) out.push(el('p', 'cl-dialog-message', typed ? NO_MATCH : NONE));
      else {
        for (const [i, g] of dialogGroups(rows, { skillsFirst: d.skillsFirst, query: d.query }).entries()) {
          if (g.heading) {
            const h = el('div', `cl-slash-heading${i === 0 ? ' first' : ''}`, g.heading);
            h.setAttribute('role', 'heading');
            h.setAttribute('aria-level', '4');
            out.push(h);
          }
          const list = el('div', 'cl-skill-list');
          list.setAttribute('role', 'list');
          if (g.heading) list.setAttribute('aria-label', g.heading);
          for (const r of g.rows) list.append(rowOf(r));
          out.push(list);
        }
      }
      /* Loading skills… is the dialog's foot (data-foot), which appears 0.2s after the dialog first shows, as in the
         panel's new look; the line is kept while the list above it is redrawn, so it does not appear a second time. */
      if (!d.loading) d.foot = null;
      else if (!d.foot) { d.foot = working(el('p', 'cl-help', LOADING)); d.foot.setAttribute('data-foot', ''); }
      const top = d.content.scrollTop;
      if (d.foot && d.foot.parentNode === d.content) {
        for (const n of [...d.content.childNodes]) if (n !== d.foot) n.remove();
        for (const n of out) d.content.insertBefore(n, d.foot);
      } else d.content.replaceChildren(...out, ...(d.foot ? [d.foot] : []));
      d.content.scrollTop = top;
      placeMenu();
    }

    /* A row: a command's name and description, which picks it, or a skill's; a skill's source and size under its
       description, and its state at the right. */
    function rowOf(r) {
      const line = el('div', 'cl-skill');
      line.setAttribute('role', 'listitem');
      const s = r.skill;
      const v = s ? skillView(s) : null;
      const name = r.kind === 'command' ? `/${r.command.name}` : r.name;
      const words = r.kind === 'command' ? button('cl-skill-words cl-option', null, () => { const c = r.command; close(); pick(c); }) : el('div', 'cl-skill-words');
      /* The names in a column of one width where the list is wide, so that the descriptions line up whether or not a
         row has a state; the description under the name where it is narrow (claude-command-filter.css). A command uses
         the shorter menu description where the program gives one (menuDescription), as the panel does (wordsOf). */
      const desc = el('span', 'cl-skill-desc', r.kind === 'command' ? wordsOf(r.command) : text(s.description));
      /* A skill's description, cut to two lines, has all its words on hover, and a locked skill's is not cut, as the
         panel draws a skill's (claude-extras.css). */
      if (r.kind !== 'command') {
        desc.title = text(s.description);
        if (v && v.locked) desc.dataset.note = 'locked';
      }
      words.append(el('span', 'cl-skill-name', name), desc);
      if (v) words.append(el('span', 'cl-skill-source', v.source));
      if (r.kind === 'command' && r.command.description) words.title = r.command.description;
      line.append(words);
      if (v) line.append(stateOf(v, name));
      return line;
    }
    /* A skill's state: the state and "locked", with why, where it cannot change; else a button with its menu. */
    function stateOf(v, name) {
      if (v.locked) {
        const span = el('span', 'cl-skill-state locked');
        span.append(icon('lock'), document.createTextNode(v.state));
        span.title = v.title;
        span.setAttribute('aria-label', `${name}: ${v.title}`);
        return span;
      }
      const holder = el('span', 'cl-skill-pick');
      const busy = d.saving === v.key;
      const b = button('cl-skill-state', null, () => { if (d && !d.saving) { d.menu = d.menu === v.key ? '' : v.key; paint(); } });
      b.append(document.createTextNode(busy ? 'Saving…' : v.label));
      if (busy) working(b);
      if (!busy) b.append(icon('chevron-down'));
      b.title = v.title;
      b.setAttribute('aria-label', `${name}: ${v.label}`);
      b.setAttribute('aria-haspopup', 'menu');
      b.setAttribute('aria-expanded', d.menu === v.key ? 'true' : 'false');
      b.disabled = !!d.saving;
      holder.append(b);
      if (d.menu === v.key) {
        const menu = el('div', 'cl-menu');
        menu.setAttribute('role', 'menu');
        for (const c of stateChoices()) {
          const on = c.state === v.stateId;
          const item = button(`cl-menu-item${on ? ' selected' : ''}`, null, () => { if (!on) setState(v, c, name); else if (d) { d.menu = ''; paint(); } });
          item.setAttribute('role', 'menuitemradio');
          item.setAttribute('aria-checked', on ? 'true' : 'false');
          const w = el('span', 'cl-menu-words');
          w.append(el('span', 'cl-menu-label', c.label), el('span', 'cl-menu-note', c.note));
          const mark = el('span', 'cl-option-mark');
          if (on) mark.append(icon('check'));
          item.append(w, mark);
          menu.append(item);
        }
        holder.append(menu);
      }
      return holder;
    }
    /* The open menu over the dialog by its button, so that the list's scrolling cuts none of it off: under the
       button, or above it where the window has no room below. */
    function placeMenu() {
      const menu = d && d.content.querySelector('.cl-menu');
      const anchor = menu && menu.parentNode ? menu.parentNode.querySelector('button') : null;
      if (!anchor || typeof anchor.getBoundingClientRect !== 'function') return;
      const r = anchor.getBoundingClientRect();
      menu.classList.add('floating');
      menu.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
      const below = window.innerHeight - r.bottom;
      const tall = menu.offsetHeight || 0;
      if (tall && below < tall + 8 && r.top > below) { menu.style.top = ''; menu.style.bottom = `${window.innerHeight - r.top + 2}px`; }
      else { menu.style.bottom = ''; menu.style.top = `${r.bottom + 2}px`; }
    }
    /* Skill `v` set to state `c`, as the panel sets one: what the host reads back replaces the skills, with a
       line that says what is so, or why the change may not be saved, the skills read again then. */
    function setState(v, c, name) {
      if (!d || d.saving) return;
      const mine = d;
      d.saving = v.key;
      d.menu = '';
      d.result = null;
      paint();
      const n = ++seq;
      waiting.set(n, (m) => {
        if (d !== mine) return;
        d.saving = '';
        if (m.ok === true) {
          const data = m.data && typeof m.data === 'object' ? m.data : null;
          if (data && Array.isArray(data.skills)) d.skills = data.skills;
          d.result = data && data.pending ? { text: String(data.notice || ''), warn: true } : { text: `${name}: ${c.label}`, quiet: true };
        } else {
          d.result = { text: `The change may not be saved: ${String((m.error && m.error.message) || 'failed').split('\n')[0]}`, warn: true };
          post({ type: 'claudeDialog', kind: 'skills', seq: d.seq, again: true, start: false });
        }
        paint();
      });
      post({ type: 'claudeOp', seq: n, kind: 'skill', name: v.key, state: c.state });
    }

    function onMessage(m) {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'claudeOpDone') {
        const w = waiting.get(Number(m.seq));
        if (w) { waiting.delete(Number(m.seq)); w(m); }
        return;
      }
      if (m.type !== 'claudeDialog' || m.kind !== 'skills' || !d || skills === false || Number(m.seq) !== d.seq) return;
      const data = m.data && typeof m.data === 'object' ? m.data : null;
      if (m.again === true) {
        if (data && Array.isArray(data.skills)) d.skills = data.skills;
      } else {
        d.loading = false;
        d.skills = data && Array.isArray(data.skills) ? data.skills : null;
        /* The program's own failure says why; where the program gives no skills here, the commands show alone. */
        d.error = data && data.error ? String(data.error) : '';
      }
      paint();
    }
    window.addEventListener('message', (e) => onMessage(e && e.data));

    return { open, close, isOpen: () => !!d, onMessage };
  }

  return { skillOf, dialogRows, dialogGroups, stateChoices, typedOf, create, TITLE, FILTER, NO_MATCH, NONE, LOADING, SEQ_FROM, SKILLS_HEADING, OTHERS_HEADING };
}));
