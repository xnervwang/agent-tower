// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/*
 * One row of the session list, as the Conversations view (src/page/session-list-page.js) and the chat pages' history
 * list (chat/media/history-list.js) draw it: the stripe at its start, solid for a row open in this window and an
 * outline for one open somewhere else, none for the others (barOf), the agent's logo with the status dot at its top
 * right, or its icon for its state, filled while its program runs and a frame otherwise, a supervisor's gold one for
 * a supervisor, the alarm clock of a conversation a scheduled task will send to (`alarm`), in an element of its own so
 * that the title, its search match and its rename in place never hold it, the title with its marks, and at its end an icon
 * for where else it is open (another window, a terminal, Agent Tower's background process holding it with no tab
 * open, or its agent's own panel in this window; AWAY_ICONS), the pin,
 * the envelope of an unread reply, the time, and the row's
 * buttons, which take the place of the last three while the row is hovered. The row's data is what src/session-list.js
 * gives for it (rowView). A field is written only when its value differs, so a one-row change rewrites one row. The
 * row's name for a screen reader (rowName) says what it is doing before its title, as the Claude Code panel's session
 * row's name does.
 *
 * Exported as one global, agentTowerSessionRow, loaded before the page that draws with it; under Node it is also a
 * module, for the tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.agentTowerSessionRow = api;
}(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';
  /* The drawings a row uses, on a 16 px grid: the same paths as the session list page's ICONS. */
  const ICONS = {
    pin: ['M9.5 2.5l4 4', 'M10.5 3.5L7 7H4.5L9 11.5V9l3.5-3.5', 'M6.5 9.5L3 13'],
    unpin: ['M9.5 2.5l4 4', 'M10.5 3.5L7 7H4.5L9 11.5V9l3.5-3.5', 'M6.5 9.5L3 13', 'M2.5 2.5l11 11'],
    pencil: ['M10.5 2.5l3 3-7.5 7.5H3v-3z'],
    archive: ['M2.5 3.5h11v3h-11z', 'M3.5 6.5v6h9v-6', 'M6.5 9h3'],
    restore: ['M6 3.5l-3 3 3 3', 'M3 6.5h7a3 3 0 0 1 0 6H8'],
    /* A bell, the mark of a reply not read. */
    mail: ['M4 11.5V7a4 4 0 0 1 8 0v4.5l1.5 1h-11z', 'M6.5 12.5a1.5 1.5 0 0 0 3 0', 'M8 1.5V3'],
    window: ['M5.5 2.5h8v6h-8z', 'M2.5 6.5h8v7h-8z', 'M2.5 9h8'],
    terminal: ['M2.5 3.5h11v9h-11z', 'M5 6.5l2 1.5-2 1.5', 'M8.5 10h3'],
    /* The server-process and extensions codicons (@vscode/codicons 0.0.45), their paths as the codicon font draws them:
       solid shapes, filled rather than stroked (session-row.css .sl-away), for the Agent Tower background process and for
       an agent's own panel in this window at a row's end. */
    'server-process': ['M10.5 12.499C10.5 13.051 10.052 13.499 9.5 13.499C8.948 13.499 8.5 13.051 8.5 12.499C8.5 11.947 8.948 11.499 9.5 11.499C10.052 11.499 10.5 11.947 10.5 12.499ZM13.5 8C13.224 8 13 8.224 13 8.5C13 8.776 13.224 9 13.5 9C13.776 9 14 8.776 14 8.5C14 8.224 13.776 8 13.5 8ZM15.852 9.331L15.798 9.464C15.758 9.56 15.712 9.652 15.661 9.741C15.601 9.844 15.544 9.929 15.482 10.011L15.398 10.122C15.304 10.246 15.141 10.295 14.994 10.243L14.502 10.069C14.472 10.059 14.438 10.061 14.409 10.077L14.345 10.184L14.257 10.674C14.235 10.782 14.165 10.875 14.066 10.925C14.029 10.943 13.945 10.961 13.812 10.978C13.704 10.992 13.595 10.999 13.487 10.999C13.386 10.999 13.285 10.994 13.185 10.981L13.043 10.963C12.888 10.944 12.763 10.826 12.736 10.672L12.643 10.154C12.638 10.123 12.617 10.093 12.591 10.078C12.568 10.064 12.542 10.06 12.516 10.064L12.152 10.193C12.161 10.202 12.17 10.214 12.17 10.214L12.299 10.38C12.478 10.614 12.626 10.868 12.741 11.139L12.824 11.335C12.842 11.378 12.851 11.424 12.851 11.47C12.851 11.641 12.727 11.737 12.727 11.737L12.134 12.238C12.028 12.328 12.014 12.445 12.014 12.497C12.014 12.603 12.061 12.678 12.094 12.718V12.72L12.724 13.261C12.724 13.261 12.848 13.357 12.848 13.528C12.848 13.575 12.839 13.621 12.821 13.664L12.739 13.858C12.625 14.129 12.477 14.385 12.299 14.619L12.172 14.784C12.155 14.807 12.064 14.921 11.895 14.921C11.856 14.921 11.816 14.914 11.778 14.901L11.04 14.641C11.004 14.629 10.966 14.623 10.929 14.623C10.896 14.623 10.685 14.631 10.602 14.847L10.447 15.662C10.42 15.812 10.298 15.927 10.147 15.946L9.937 15.972C9.795 15.99 9.652 15.999 9.508 15.999H9.49C9.345 15.999 9.2 15.99 9.056 15.972L8.85 15.946C8.7 15.928 8.578 15.815 8.549 15.666L8.409 14.904C8.379 14.742 8.237 14.624 8.072 14.624L7.957 14.644L7.224 14.9C7.186 14.913 7.146 14.92 7.106 14.92C6.937 14.92 6.846 14.805 6.829 14.783L6.702 14.618C6.522 14.384 6.373 14.128 6.258 13.857L6.176 13.662C6.158 13.619 6.149 13.572 6.149 13.526C6.149 13.355 6.273 13.259 6.273 13.259L6.866 12.758C6.99 12.656 6.989 12.516 6.989 12.498C6.989 12.445 6.976 12.357 6.909 12.278L6.279 11.736C6.279 11.736 6.155 11.64 6.155 11.469C6.155 11.422 6.164 11.376 6.182 11.333L6.264 11.139C6.377 10.869 6.523 10.613 6.699 10.379L6.826 10.214C6.843 10.191 6.934 10.076 7.104 10.076C7.145 10.076 7.185 10.083 7.224 10.097L7.959 10.357C7.995 10.369 8.033 10.375 8.07 10.375C8.103 10.375 8.314 10.366 8.397 10.151L8.551 9.336C8.579 9.186 8.7 9.071 8.852 9.052L9.062 9.026C9.209 9.007 9.356 8.998 9.503 8.998C9.65 8.998 9.797 9.007 9.943 9.026L10.153 9.052C10.304 9.07 10.426 9.185 10.454 9.335L10.594 10.097C10.624 10.259 10.765 10.377 10.93 10.377L11.039 10.357L11.622 10.151C11.615 10.144 11.609 10.137 11.603 10.129L11.515 10.016C11.387 9.848 11.281 9.667 11.198 9.475L11.144 9.341C11.086 9.199 11.125 9.035 11.242 8.935L11.645 8.589C11.676 8.548 11.706 8.489 11.657 8.429L11.244 8.076C11.128 7.975 11.089 7.812 11.148 7.67L11.203 7.537C11.244 7.439 11.291 7.344 11.343 7.254C11.395 7.164 11.453 7.076 11.517 6.992L11.605 6.877C11.699 6.752 11.864 6.703 12.009 6.757L12.503 6.933C12.533 6.944 12.567 6.94 12.596 6.924L12.657 6.821L12.744 6.329C12.773 6.179 12.893 6.064 13.044 6.042L13.187 6.021C13.399 5.994 13.609 5.992 13.815 6.018L13.958 6.036C14.114 6.055 14.239 6.174 14.266 6.328L14.358 6.846C14.364 6.877 14.383 6.905 14.412 6.921C14.434 6.934 14.463 6.939 14.486 6.934L15.001 6.752C15.145 6.702 15.303 6.749 15.398 6.869L15.487 6.982C15.618 7.153 15.723 7.336 15.804 7.529L15.858 7.661C15.917 7.804 15.877 7.969 15.76 8.069L15.356 8.414C15.324 8.458 15.297 8.516 15.344 8.574L15.756 8.928C15.872 9.028 15.91 9.19 15.852 9.331ZM12.073 11.368C11.991 11.181 11.888 11.005 11.766 10.841L11.276 11.016H11.273C11.234 11.03 11.095 11.078 10.918 11.078C10.876 11.078 10.047 11.055 9.901 10.224L9.807 9.715C9.705 9.704 9.602 9.699 9.499 9.699C9.396 9.699 9.293 9.704 9.191 9.715L9.098 10.222C9.088 10.278 9.074 10.333 9.055 10.386C8.806 11.043 8.164 11.071 8.063 11.071C7.95 11.071 7.836 11.053 7.726 11.016L7.236 10.841C7.115 11.005 7.012 11.182 6.929 11.368L7.325 11.702C7.602 11.939 7.694 12.252 7.694 12.497C7.694 12.797 7.564 13.09 7.324 13.292L6.929 13.626C7.011 13.812 7.114 13.989 7.235 14.153L7.728 13.978C7.78 13.959 7.834 13.945 7.888 13.935C7.956 13.921 8.026 13.914 8.095 13.914C8.706 13.914 9.042 14.391 9.102 14.775L9.191 15.282C9.293 15.293 9.396 15.299 9.499 15.299C9.602 15.299 9.705 15.294 9.807 15.282L9.9 14.775C9.911 14.719 9.925 14.664 9.944 14.61C10.197 13.953 10.84 13.926 10.941 13.926C11.055 13.926 11.168 13.944 11.278 13.98L11.768 14.154L11.766 14.152C11.887 13.988 11.989 13.811 12.072 13.625L11.675 13.289C11.395 13.046 11.307 12.743 11.307 12.496C11.307 12.196 11.437 11.904 11.676 11.702L12.073 11.368ZM14.713 8.085C14.758 8.008 14.816 7.938 14.884 7.877L15.093 7.699C15.061 7.635 15.026 7.574 14.986 7.514L14.666 7.625C14.422 7.675 14.223 7.641 14.054 7.543C13.842 7.421 13.697 7.214 13.654 6.975L13.609 6.719C13.538 6.713 13.466 6.714 13.396 6.719L13.277 7.194C13.179 7.368 13.075 7.472 12.952 7.543C12.742 7.665 12.49 7.687 12.263 7.607L12.018 7.519C11.999 7.549 11.98 7.58 11.962 7.611C11.95 7.631 11.94 7.651 11.93 7.67L11.917 7.696L11.91 7.71L12.169 7.936C12.479 8.309 12.419 8.691 12.287 8.919C12.243 8.995 12.186 9.064 12.115 9.127L11.907 9.306C11.938 9.368 11.974 9.429 12.014 9.488L12.335 9.377C12.578 9.328 12.778 9.363 12.946 9.46C13.155 9.58 13.305 9.794 13.346 10.033L13.391 10.285C13.461 10.29 13.532 10.289 13.605 10.285L13.727 9.81C13.818 9.641 13.923 9.535 14.051 9.461C14.26 9.34 14.511 9.316 14.74 9.397L14.983 9.483C15.004 9.452 15.024 9.42 15.044 9.385C15.06 9.356 15.076 9.326 15.091 9.295L14.832 9.069H14.83C14.522 8.697 14.581 8.313 14.713 8.085ZM4 14H5V15H4C2.343 15 1 13.657 1 12V4C1 2.343 2.343 1 4 1H12C13.657 1 15 2.343 15 4V5H2V12C2 13.105 2.895 14 4 14ZM2 4H14C14 2.895 13.105 2 12 2H4C2.895 2 2 2.895 2 4Z'],
    extensions: ['M15 4.95703C15 4.58711 14.8563 4.24054 14.5949 3.97992L12.0096 1.39234C11.4879 0.86922 10.5788 0.86922 10.0571 1.39234L8 3.45119V3.32321C8 2.55068 7.37187 1.922 6.6 1.922H2.4C1.62813 1.922 1 2.55068 1 3.32321V13.5988C1 14.3713 1.62813 15 2.4 15H12.6667C13.4385 15 14.0667 14.3713 14.0667 13.5988V9.39514C14.0667 8.62261 13.4385 7.99393 12.6667 7.99393H12.5379L14.5949 5.93508C14.8553 5.67445 15 5.32602 15 4.95703ZM2.4 2.85521H6.6C6.85667 2.85521 7.06667 3.06446 7.06667 3.32228V7.99299H1.93333V3.32228C1.93333 3.06446 2.14333 2.85521 2.4 2.85521ZM1.93333 13.5979V8.92714H7.06667V14.0649H2.4C2.14333 14.0649 1.93333 13.8547 1.93333 13.5979ZM13.1333 9.39421V13.5979C13.1333 13.8547 12.9233 14.0649 12.6667 14.0649H8V8.92714H12.6667C12.9233 8.92714 13.1333 9.13638 13.1333 9.39421ZM8 7.99299V6.46287L9.5288 7.99299H8ZM13.9351 5.2737L11.3488 7.86221C11.1789 8.03223 10.8859 8.03223 10.716 7.86221L8.12973 5.2737C8.0448 5.18963 7.99813 5.07753 7.99813 4.95796C7.99813 4.83839 8.0448 4.7263 8.12973 4.64129L10.716 2.05278C10.8009 1.96777 10.9129 1.92106 11.0324 1.92106C11.1519 1.92106 11.2639 1.96777 11.3488 2.05278L13.9351 4.64129C14.02 4.72536 14.0667 4.83746 14.0667 4.95703C14.0667 5.0766 14.02 5.1887 13.9351 5.2737Z'],
  };
  /* The alarm clock of a conversation a scheduled task will send to, on the same grid but in colour, as the emoji is
     drawn: its legs, two bells, its body, its face and its hands, each a path of its own that session-row.css fills by
     its class (.sl-al-*), in the same colours in every theme, as the status dots are. */
  const ALARM = [
    ['sl-al-leg', 'M4.9 12.7L3.4 14.4M11.1 12.7l1.5 1.7'],
    ['sl-al-bell', 'M1.3 5.7A3.4 3.4 0 0 1 5.7 1.3z'],
    ['sl-al-bell', 'M10.3 1.3A3.4 3.4 0 0 1 14.7 5.7z'],
    ['sl-al-body', 'M8 3a5.6 5.6 0 1 1 0 11.2a5.6 5.6 0 0 1 0-11.2z'],
    ['sl-al-face', 'M8 4.6a4 4 0 1 1 0 8a4 4 0 0 1 0-8z'],
    ['sl-al-hand', 'M8 6.3v2.5l1.7 1.1'],
  ];
  /* The alarm clock as an svg element of `doc`. */
  function alarmClock(doc) {
    const s = doc.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 16 16');
    s.setAttribute('class', 'sl-clock');
    s.setAttribute('aria-hidden', 'true');
    for (const [cls, d] of ALARM) { const p = doc.createElementNS(SVG, 'path'); p.setAttribute('class', cls); p.setAttribute('d', d); s.appendChild(p); }
    return s;
  }
  /* The hover of a supervisor's icon. */
  const STEWARD_WORDS = 'A supervisor: it looks after other conversations';
  /* The hover of the alarm clock before the title of a conversation a scheduled task will send to. The row draws it
     (ALARM), as it draws the bell, so that it shows without an emoji font; a chat tab's title, which is text,
     has the character instead (src/title-marks.js ALARM). */
  const ALARM_WORDS = 'A scheduled task sends its prompt to this conversation';
  /* The row's buttons, in their order, with their names. */
  const ACTS = [['pin', 'Pin', 'pin'], ['unpin', 'Unpin', 'unpin'], ['rename', 'Rename', 'pencil'], ['archive', 'Archive', 'archive'], ['unarchive', 'Unarchive', 'restore']];
  /* The stripe drawn at a row's start, from where the row is (src/session-rules.js stripeOf): only where a tab of it is
     open, 'here' for this window and 'elsewhere' for another place, '' for a row run in the background with no tab open
     and for one not open anywhere, whose `stripe` still places it among the rows (layerOfRow). */
  const BARS = ['here', 'elsewhere'];
  const barOf = (row) => (row && BARS.includes(row.stripe) ? row.stripe : '');
  const STRIPE_WORDS = { here: 'Open in this window', elsewhere: 'Open somewhere else' };
  /* The stripe's hover, none where no stripe is drawn. */
  const stripeWords = (row) => STRIPE_WORDS[barOf(row)] || '';
  /* Where else a row is open, by the icon at its end (src/session-list.js awayOf), each place with a drawing of its
     own (AWAY_ICONS, a name of ICONS): another VS Code window the window, a terminal or another program the terminal,
     the Agent Tower background process the server-process codicon, on a row only that process has open and on one it
     holds idle with no tab open, as the window runs its conversations there (src/session-list.js rowView `held`), and
     an agent's own panel in this window the extensions codicon. A chat page's banner for a conversation that process
     has shows the same codicon (chat/media/chat.js heldIconOf). AWAY_WORDS is that icon's hover. */
  const AWAY_PLACES = { window: 'another VS Code window', terminal: 'a terminal or another program', background: 'the Agent Tower background process',
    panel: "its agent's own panel in this window" };
  const AWAY_ICONS = Object.freeze({ window: 'window', terminal: 'terminal', background: 'server-process', panel: 'extensions' });
  const AWAY_WORDS = Object.fromEntries(Object.entries(AWAY_PLACES).map(([k, place]) => [k, `Open in ${place}`]));
  /* Where a row is open: this window, the place its icon names (for the official panel in this window, the panel its
     source names, `awayWhere`), or, for a row whose agent still runs it with no tab open, the background. */
  const placeOf = (row) => (row.here ? 'this window' : (row.away === 'panel' && row.awayWhere) || AWAY_PLACES[row.away] || (row.stripe === 'live' ? 'the background' : ''));
  const awayWords = (row) => (row.away === 'panel' && row.awayWhere ? `Open in ${row.awayWhere}` : AWAY_WORDS[row.away] || '');
  /* The row's name for a screen reader, in the Claude Code panel's order: what it is doing (Needs input for one waiting
     for the user, else Working and where, Unread for a reply not read, or where it is open while idle; nothing for a
     closed idle one), its title, the worktree it is in, the other project it belongs to and its time, joined by commas. */
  function rowName(row) {
    const place = placeOf(row);
    const doing = row.needs ? 'Needs input' : row.runs ? (place ? `Working in ${place}` : 'Working') : row.unread ? 'Unread' : place ? `Open in ${place}` : '';
    return [doing, row.title, row.worktree, row.project ? `in ${row.project}` : '', row.time].filter(Boolean).join(', ');
  }

  /* The index in `title` of the suffix an agent adds to a fork's title, " (fork)" from Claude Code or " (fork #2)" from
     OpenCode, or the title's length when it has none. The row keeps that suffix in view when it cuts the title short, so
     that a fork does not read like the conversation it came from. */
  function forkEnd(title) {
    const m = / \(fork(?: #\d+)?\)$/.exec(title);
    return m && m.index > 0 ? m.index : title.length;
  }

  /* A grey disc with the first letter or digit of a source's name, as a data URI, for a source that gives no logo: an
     empty image would show as a broken one. */
  function letterLogo(label) {
    const ch = (/[A-Za-z0-9]/.exec(String(label || '')) || ['?'])[0].toUpperCase();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.5" fill="#808080"/>'
      + `<text x="8" y="11.5" font-family="sans-serif" font-size="10" font-weight="700" fill="#ffffff" text-anchor="middle">${ch}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  /* The building blocks a row is made of, for a page that has none of its own: el(tag, cls, text), icon(name, cls),
     button(cls, title, ...kids) and setText(e, text), as the session list page has them, and the document they make
     their elements in (doc). */
  function kit(doc) {
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const icon = (name, cls = 'sl-icon') => {
      const s = doc.createElementNS(SVG, 'svg');
      s.setAttribute('viewBox', '0 0 16 16');
      s.setAttribute('class', cls);
      s.setAttribute('aria-hidden', 'true');
      for (const d of ICONS[name] || []) { const p = doc.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.appendChild(p); }
      return s;
    };
    const button = (cls, title, ...kids) => { const b = el('button', cls); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.append(...kids); return b; };
    const setText = (e, text) => { if (e.textContent !== text) e.textContent = text; };
    return { el, icon, button, setText, doc };
  }

  /*
   * The row painter of one page. `o`:
   *   el, icon, button, setText   the page's building blocks (kit())
   *   doc                         the page's document, in which the row's alarm clock is drawn (alarmClock())
   *   themeColor(id)              the CSS colour of a theme colour id, '' for none
   *   setLogo(img, sourceId)      puts the agent's logo in the row's image
   *   rowLogo(img, sourceId, dot, alive, steward)  optional: puts the row's icon for its dot and whether its
   *                               conversation's program runs (`alive`, src/session-rules.js programRuns) in the row's image, which shows both, and returns true, or
   *                               'steward' when it put a supervisor's icon there for a `steward` row; false when the
   *                               source has none, and the row draws its logo and dot
   *   stewardMark(img, sourceId)  optional: puts the source's supervisor icon in `img` and returns true, for a
   *                               supervisor's row that does not draw it as its icon; false when the source has none
   *   term()                      the search typed, whose match in the title is marked
   *   restricted()                true in Restricted Mode, where the row's buttons do not show
   *   sig()                       what else the row's look depends on, compared with the last fill's
   *   filled(r, row)              optional: called after each fill that changed the row
   *   acts                        optional: the names of the buttons the row gets (ACTS), all by default
   *   draggable                   optional: false for rows that are never dragged
   * Returns { makeRow(), fillRow(r, row, place), markTitle(r) }.
   */
  function createRowPainter(o) {
    const { el, icon, button, setText } = o;
    const acts = Array.isArray(o.acts) ? ACTS.filter(([name]) => o.acts.includes(name)) : ACTS;
    const drags = o.draggable !== false;

    function makeRow() {
      const r = el('div', 'sl-row');
      r.tabIndex = -1;
      r.draggable = drags;
      const stripe = el('span', 'sl-stripe');
      const logo = el('span', 'sl-logo');
      const img = el('img', 'sl-logo-img');
      const dot = el('span', 'sl-dot');
      logo.append(img, dot);
      const name = el('span', 'sl-name');
      const alarm = el('span', 'sl-alarm');
      alarm.appendChild(alarmClock(o.doc));
      alarm.hidden = true;
      alarm.title = ALARM_WORDS;
      alarm.setAttribute('aria-hidden', 'true');
      const title = el('span', 'sl-title');
      const marks = el('span', 'sl-marks');
      name.append(alarm, title, marks);
      const procs = el('span', 'sl-procs sl-hidden');
      const pinned = el('span', 'sl-pinned');
      pinned.appendChild(icon('pin'));
      pinned.title = 'Pinned: kept from being archived or deleted on its own';
      const meta = el('span', 'sl-meta');
      const away = el('span', 'sl-away sl-hidden');
      const time = el('span', 'sl-time');
      /* As the Claude Code panel's session row: one waiting for you that is not the current row says so where its time
         goes (session-row.css). */
      const needs = el('span', 'sl-needs', 'Needs input');
      /* The same pill, short, in a row too narrow for the words (session-row.css). */
      const ask = el('span', 'sl-needs-short', '?');
      ask.setAttribute('aria-hidden', 'true');
      const mail = el('span', 'sl-mail');
      const box = el('span', 'sl-actions');
      const parts = { stripe, img, dot, alarm, title, marks, procs, pinned, away, time, needs, mail };
      for (const [act, label, drawing] of acts) {
        const b = button('sl-act', label, icon(drawing));
        b.dataset.act = act;
        /* button() sets a title, and the browser would draw that tooltip over the page's own. */
        b.removeAttribute('title');
        box.appendChild(b);
        parts[act === 'unarchive' ? 'restore' : act] = b;
      }
      /* The time and Needs input, long or short, share one place at the row's end (session-row.css .sl-end). */
      const end = el('span', 'sl-end');
      end.append(time, needs, ask);
      parts.end = end;
      meta.append(away, pinned, mail, end, box);
      r.append(stripe, logo, name, procs, meta);
      r._p = parts;
      r._sig = '';
      return r;
    }

    function fillRow(r, row, place) {
      r._row = row;
      r._place = place;
      const sig = JSON.stringify([row, o.sig()]);
      if (sig === r._sig) return;
      r._sig = sig;
      r.dataset.key = row.key;
      r.dataset.dot = row.dot || 'none';
      r.dataset.stripe = row.stripe || 'none';
      r.dataset.away = row.away || '';
      const name = rowName(row);
      if (r.getAttribute('aria-label') !== name) r.setAttribute('aria-label', name);
      r._p.stripe.className = `sl-stripe s-${barOf(row) || 'none'}`;
      r._p.stripe.title = stripeWords(row);
      const drawn = typeof o.rowLogo === 'function' ? o.rowLogo(r._p.img, row.s, row.dot || '', !!row.alive, !!row.steward) : false;
      const dotted = drawn === true || drawn === 'steward';
      if (!dotted) o.setLogo(r._p.img, row.s);
      if (drawn === 'steward') r._p.img.title = STEWARD_WORDS; else r._p.img.removeAttribute('title');
      r._p.dot.className = `sl-dot d-${(!dotted && row.dot) || 'none'}`;
      r.classList.toggle('sl-elsewhere', !!row.elsewhere);
      r.classList.toggle('sl-needs-input', !!row.needs);
      r.style.paddingLeft = row.depth ? `${8 + Math.min(row.depth, 3) * 16}px` : '';
      if (r._p.alarm.hidden !== !row.alarm) r._p.alarm.hidden = !row.alarm;
      /* A conversation only a command's result wakes says so. */
      const alarmWords = (row.alarm && typeof row.alarmWords === 'string' && row.alarmWords) || ALARM_WORDS;
      if (r._p.alarm.title !== alarmWords) r._p.alarm.title = alarmWords;
      if (!r._editing) markTitle(r);
      r._p.title.style.color = o.themeColor(row.color);
      r._p.title.classList.toggle('sl-tinted', !!row.color);
      const marks = [];
      /* A supervisor's row that draws its logo has its supervisor icon after the title. */
      if (row.steward && drawn !== 'steward' && typeof o.stewardMark === 'function') {
        const img = el('img', 'sl-steward-img');
        img.setAttribute('alt', '');
        if (o.stewardMark(img, row.s) === true) { const c = el('span', 'sl-steward'); c.appendChild(img); c.title = STEWARD_WORDS; marks.push(c); }
      }
      for (const b of row.badges || []) { const x = el('span', b.dim ? 'sl-badge sl-dim' : 'sl-badge', b.text); if (b.tooltip) x.title = b.tooltip; marks.push(x); }
      if (row.worktree) marks.push(el('span', 'sl-badge', row.worktree));
      /* The plan's waits (src/dep-graph.js countsOf): rows waiting on the user, on other conversations, and rows of other
         conversations waiting on this one; the dependency graph tab draws the same. */
      if (row.deps) {
        const d = row.deps;
        const rows = (n) => `${n} row${n === 1 ? '' : 's'}`;
        const wait = (n) => (n === 1 ? 'waits' : 'wait');
        const dep = (cls, text, tip) => { const x = el('span', `sl-dep ${cls}`, text); x.title = tip; marks.push(x); };
        if (d.user > 0) dep('sl-dep-you', String(d.user), `${rows(d.user)} of its plan ${wait(d.user)} on you`);
        if (d.others > 0) dep('sl-dep-out', `\u2192${d.others}`, `${rows(d.others)} of its plan ${wait(d.others)} on other conversations`);
        if (d.waitedBy > 0) dep('sl-dep-in', `\u2190${d.waitedBy}`, `${rows(d.waitedBy)} of other conversations' plans ${wait(d.waitedBy)} on it`);
      }
      if (row.project) { const p = el('span', 'sl-badge sl-project', row.project); p.title = `Belongs to ${row.project}, which is not this window's project`; marks.push(p); }
      r._p.marks.replaceChildren(...marks);
      r.dataset.unread = row.unread ? '1' : '';
      if (!!row.unread !== !!r._p.mail.firstChild) {
        if (row.unread) { const u = el('span', 'sl-unread'); u.appendChild(icon('mail')); u.title = 'Has a reply you have not read'; r._p.mail.replaceChildren(u); }
        else r._p.mail.replaceChildren();
      }
      setText(r._p.procs, row.processes ? `· ${row.processes} processes` : '');
      r._p.procs.classList.toggle('sl-hidden', !row.processes);
      r._p.pinned.classList.toggle('sl-hidden', !row.pinned);
      r.dataset.pinned = row.pinned ? '1' : '';
      r._p.away.classList.toggle('sl-hidden', !row.away);
      if (row.away && r._p.away.dataset.away !== row.away) {
        r._p.away.dataset.away = row.away;
        r._p.away.replaceChildren(icon(AWAY_ICONS[row.away] || 'terminal'));
      }
      if (row.away && r._p.away.title !== awayWords(row)) r._p.away.title = awayWords(row);
      /* The duration with its unit, 3m in "closed 3m" (Recently closed) or 23d in "23d left" (Archived), goes in
         .sl-time-n, the fixed-width span, so that it lines up with the times of the other rows. */
      if (r._p.time.textContent !== (row.time || '') || r._p.time.dataset.due !== (row.due ? '1' : '')) {
        const t = row.due ? /^(\S+)(\s.*)$/.exec(row.time || '') : /^(.*\s)(\S+)$/.exec(row.time || '');
        r._p.time.dataset.due = row.due ? '1' : '';
        r._p.time.replaceChildren(...(!t ? [el('span', 'sl-time-n', row.time || '')] : row.due ? [el('span', 'sl-time-n', t[1]), el('span', '', t[2])]
          : [el('span', '', t[1]), el('span', 'sl-time-n', t[2])]));
      }
      r._p.time.classList.toggle('sl-time-soon', !!row.dueSoon);
      const ro = !!o.restricted();
      const show = (b, on) => { if (b) b.classList.toggle('sl-hidden', !on); };
      show(r._p.pin, !ro && !!row.pinnable);
      show(r._p.unpin, !ro && !!row.pinned);
      show(r._p.rename, !ro && !!(row.ctx && row.ctx.renamable));
      show(r._p.archive, !ro && !row.archived);
      show(r._p.restore, !ro && !!row.archived);
      if (drags && !r._editing) r.draggable = !row.archived && !ro;
      if (typeof o.filled === 'function') o.filled(r, row);
    }

    /* The title, with the search match highlighted; a fork's title in two parts, split at forkEnd(). Each part holds
       its words before the match, the match in a mark and its words after the match, the same three text nodes for as
       long as the title is the same, of which only the text changes as the search is typed: the browser ends a run of
       letters typed in the search box as one step of Undo's history when the page's nodes change, and not when only
       their text does. `_drawn` says what the title element holds; the page clears it when it edits the title in
       place. */
    function markTitle(r) {
      const title = r._row.title;
      const q = o.term();
      const at = q ? title.toLowerCase().indexOf(q.toLowerCase()) : -1;
      const t = r._p.title;
      const cut = forkEnd(title);
      const sig = JSON.stringify([title, at, at < 0 ? 0 : q.length]);
      if (t._drawn === sig && t.textContent === title) return;
      const parts = cut < title.length ? [[0, cut], [cut, title.length]] : [[0, title.length]];
      const words = parts.flatMap(([from, to]) => {
        const a = Math.max(from, at), b = Math.min(to, at + q.length);
        return at < 0 || a >= b ? [title.slice(from, to), '', ''] : [title.slice(from, a), title.slice(a, b), title.slice(b, to)];
      });
      const held = t._words;
      const kept = t._wordsOf === title && Array.isArray(held) && held.length === words.length
        && held.every((n) => n && typeof n === 'object' && typeof n.data === 'string' && typeof t.contains === 'function' && t.contains(n));
      if (kept) words.forEach((w, i) => { if (held[i].data !== w) held[i].data = w; });
      else {
        const nodes = words.map((w) => (o.doc && typeof o.doc.createTextNode === 'function' ? o.doc.createTextNode(w) : w));
        const part = (i) => { const mark = el('mark', 'sl-mark'); mark.append(nodes[i + 1]); return [nodes[i], mark, nodes[i + 2]]; };
        t.textContent = '';
        t.classList.toggle('sl-split', parts.length > 1);
        if (parts.length > 1) {
          const main = el('span', 'sl-title-main'), end = el('span', 'sl-title-end');
          main.append(...part(0));
          end.append(...part(3));
          t.append(main, end);
        } else t.append(...part(0));
        t._words = nodes;
        t._wordsOf = title;
      }
      t._drawn = sig;
    }

    return { makeRow, fillRow, markTitle };
  }

  /* The classes of a list's root that keep the icons at its rows' end in columns (session-row.css), each with whether
     it is on, from the rows the list draws: rows with a window or terminal icon keep the bell's room while one of them
     has a reply not read, and the pin's while one of them is pinned; and pinned rows keep the bell's room while one of
     them has a reply not read. */
  function columnClasses(rows) {
    const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    const any = (fn) => list.some(fn);
    return [['sl-away-unread', any((r) => !!r.away && !!r.unread)], ['sl-pinned-unread', any((r) => !!r.pinned && !!r.unread)],
      ['sl-away-pinned', any((r) => !!r.away && !!r.pinned)]];
  }

  /* The rows the classes of columnClasses keep the room of an icon on, with the part of the row that keeps it while the
     row does not have that icon: the bell's and the pin's (session-row.css). */
  const KEPT = [['.sl-away-unread .sl-row:not([data-away=""]), .sl-pinned-unread .sl-row[data-pinned="1"]', 'mail'],
    ['.sl-away-pinned .sl-row:not([data-away=""])', 'pinned']];

  /* Fits each row's end to what it can show (session-row.css .sl-meta). The page calls this once it has drawn or
     filtered its rows and when its width changes; rows under the pointer or the arrow keys, being renamed, or not drawn
     are left as they are.
     Each row is given the width of its title's words (--sl-title-w), so that a title shorter than the room titles keep
     keeps only its own width, and of its time or Needs input and its count of processes (--sl-end-w, --sl-procs-w),
     which that room leaves room for.
     First, a row keeps the room of an icon other rows have at their end only while that room costs it nothing it shows.
     Once a badge, a count of its plan's waits, a label, its count of processes or an icon of its end is left out or cut
     short with that room kept, the row keeps none (sl-crowded); it keeps it again once all of those fit and the blank
     before its end with what its title can still give is enough for the room.
     Then what its end wrapped onto the line out of view is left out (sl-out), so that the end is only as wide as what it
     still shows and the title takes back the rest. A row too narrow for its time or Needs input beside its count of
     processes at its shortest leaves that count out as well, and its end is fitted again with the room the count
     leaves, rather than the time running over the count. What an earlier call left out comes back first, to be
     measured afresh. */
  function fitRows(rows) {
    const list = [];
    for (const r of rows || []) {
      const p = r && r._p;
      if (!p || !p.end || !r.isConnected || r._editing || r.matches(':hover') || r.classList.contains('sl-hl')) continue;
      list.push(r);
      for (const c of p.end.parentElement.children) if (c.classList.contains('sl-out')) c.classList.remove('sl-out');
      p.procs.classList.remove('sl-out');
    }
    /* The width of each title's words, which a title shorter than the room titles keep keeps instead (session-row.css
       --sl-title-w), and of the time or Needs input at its end and of its whole count of processes, which the title's
       room leaves room for (--sl-end-w, --sl-procs-w): all read first, then written, so that the rows are laid out once
       for them. */
    const words = list.map((r) => {
      const t = r._p.title, main = t.querySelector('.sl-title-main'), end = t.querySelector('.sl-title-end');
      return Math.ceil(main ? main.scrollWidth + (end ? end.offsetWidth : 0) : t.scrollWidth);
    });
    const ends = list.map((r) => Math.ceil(r._p.end.offsetWidth));
    const counts = list.map((r) => (r._p.procs.classList.contains('sl-hidden') ? 0 : Math.ceil(r._p.procs.scrollWidth)));
    list.forEach((r, i) => {
      for (const [k, v] of [['--sl-title-w', `${words[i]}px`], ['--sl-end-w', `${ends[i]}px`], ['--sl-procs-w', `${counts[i]}px`]]) {
        if (r.style.getPropertyValue(k) !== v) r.style.setProperty(k, v);
      }
    });
    const at = new Map(list.map((r, i) => [r, words[i]]));
    const turn = [];
    for (const r of list) {
      const p = r._p;
      const lacks = KEPT.filter(([sel, part]) => r.matches(sel) && (part === 'mail' ? !p.mail.firstChild : p.pinned.classList.contains('sl-hidden'))).length;
      const crowded = r.classList.contains('sl-crowded');
      if (!lacks) { if (crowded) turn.push([r, false]); continue; }
      const h = r.offsetHeight;
      if (!h) continue;
      const meta = p.end.parentElement;
      const slot = (c) => (c === p.mail && !p.mail.firstChild) || (c === p.pinned && p.pinned.classList.contains('sl-hidden'));
      /* Drawn, and wrapped onto the line under the row's, out of view. */
      const down = (c) => c.offsetParent !== null && c.offsetTop >= h - 1;
      const lost = [...p.marks.children].some(down) || [...meta.children].some((c) => !slot(c) && down(c))
        || (!p.procs.classList.contains('sl-hidden') && p.procs.scrollWidth > p.procs.clientWidth + 1);
      if (!crowded) { if (lost) turn.push([r, true]); continue; }
      if (lost) continue;
      const name = p.title.parentElement;
      const icon = (p.away.classList.contains('sl-hidden') ? p.pinned : p.away).offsetWidth;
      const room = lacks * (icon + (parseFloat(getComputedStyle(meta).columnGap) || 0));
      const shownProcs = !p.procs.classList.contains('sl-hidden');
      const before = Math.max(name.offsetLeft + name.offsetWidth, shownProcs ? p.procs.offsetLeft + p.procs.offsetWidth : 0);
      const lefts = [...meta.children].filter((c) => c.offsetParent !== null && c.offsetWidth > 0 && !down(c)).map((c) => c.offsetLeft);
      const free = (lefts.length ? Math.min(...lefts) : meta.offsetLeft + meta.offsetWidth) - before - (parseFloat(getComputedStyle(r).columnGap) || 0);
      /* What the title can give beyond the room it keeps, about six letters or its own width (session-row.css
         --sl-title-fit): short of that, the marks after it would go first. */
      const keep = Math.min(parseFloat(getComputedStyle(p.title).flexBasis) || 0, at.get(r) || 0);
      const give = p.title.offsetWidth - Math.max(keep, parseFloat(getComputedStyle(p.title).minWidth) || 0);
      if (free + give >= room + 1) turn.push([r, false]);
    }
    for (const [r, on] of turn) r.classList.toggle('sl-crowded', on);
    const leaveOut = (rs) => {
      const out = [];
      for (const r of rs) {
        const h = r.offsetHeight;
        if (!h) continue;
        for (const c of r._p.end.parentElement.children) if (c !== r._p.end && c.offsetParent !== null && c.offsetTop >= h - 1) out.push(c);
      }
      for (const c of out) c.classList.add('sl-out');
    };
    leaveOut(list);
    /* The end is never narrower than its time or Needs input, which comes first in it: one wider than the end's room is
       running over what is before it. */
    const squeezed = list.filter((r) => {
      const p = r._p;
      return !!r.offsetHeight && !p.procs.classList.contains('sl-hidden') && p.end.offsetWidth > p.end.parentElement.clientWidth + 0.5;
    });
    for (const r of squeezed) {
      r._p.procs.classList.add('sl-out');
      for (const c of r._p.end.parentElement.children) c.classList.remove('sl-out');
    }
    leaveOut(squeezed);
  }

  return { ICONS, ALARM, ACTS, BARS, STRIPE_WORDS, AWAY_WORDS, AWAY_ICONS, awayWords, barOf, stripeWords, rowName, forkEnd, letterLogo, kit, createRowPainter, columnClasses, fitRows };
}));
