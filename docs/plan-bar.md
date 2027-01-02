# Plan bar

In Agent Tower's Claude Code, Codex, Antigravity and OpenCode chats, you can check your conversation's [work plan](work-plan.md#rows-and-states) just above the message box. The plan bar shows how many rows are in each state, how many questions need your answer and who [supervises](supervisor.md) the conversation.

![The plan bar above the message box of a Claude Code conversation, with 11 rows being discussed, 5 to do and 4 questions to decide](../images/shots/plan-bar.png)

## Read the bar

From left to right, you'll see a list icon and `Work plan`, a bubble for each state that has rows, your questions, the supervisor label and an arrow.

| Part | What it shows | Hover | Click |
| --- | --- | --- | --- |
| The list icon and `Work plan` | | The current row (see below the table), then `N rows not done` and up to 30 open rows, indented by level, then `and N more open` | Shows the plan in the [Work plan view](work-plan.md) |
| A bubble for doing, waiting, discussing or to do | The state's icon and how many rows are in it; rows that wait for your answer are counted in `to decide` instead | The state and count (such as `3 doing`), up to 30 rows in that state from anywhere in the plan, and `and N more` at the end | Shows the plan in the Work plan view |
| A bubble with an arrow out of a box | How many waiting rows wait for another conversation; the clock bubble counts the other waiting rows | `N rows handed to other conversations` (`交给别的对话 N 行` in Chinese), then up to 30 of those rows, each with the conversation it waits for | Shows the plan in the Work plan view |
| `All rows done`, with a green check | No row is open | | Shows the plan in the Work plan view |
| `N to decide`, with a question mark, in a solid yellow capsule | How many rows wait for your answer | `N questions for you`, then each question with its row number | Opens the first question in the [Answer view](conversations-panel.md#answer-a-question) |
| The supervisor label | The lead supervisor, or in a supervisor's own conversation what it leads and observes (see [The supervisor label](#the-supervisor-label)) | The supervisors, or the conversations it manages | Goes to the lead supervisor's conversation; with no lead, shows the plan in the Work plan view. In a supervisor's own conversation, opens the [Supervisor panel](supervisor.md) |
| The arrow | | | Shows the plan in the Work plan view |

The state bubbles appear in this order: doing, rows handed to another conversation, waiting, discussing, to do. Parked rows have no bubble. The state counts and `to decide` add up to the number of open rows that aren't parked.

Closed rows moved to the plan's `closed` folder don't appear in any count or list. You'll see `All rows done` when no row is open, even if all rows were dropped or moved out.

To move the plan's closed rows there now, right-click the bar, choose **Archive Closed Rows**, then choose **Archive** in the dialog that asks first (see [Archive closed rows](work-plan.md#archive-closed-rows)).

You won't see the bar if your conversation has no plan, or its plan file can't be read or has no rows, unless the conversation has a supervisor or is one. Then the bar shows only the [supervisor label](#the-supervisor-label).

### The hover lists

`N rows not done` counts all open rows, including parked rows. The current row appears twice: with its full title on the `Now:` line above the count and as a one-line entry in the list below.

The `Work plan` hover list starts with your conversation's current row. Of the doing rows at the deepest level, the first in plan order is the current row. Without a doing row, there's no current row and the list starts with `N rows not done`.

Each row shows its number before its title, as in `2.1 Rewrite the parser`. The lists follow the order of the plan file; the **Work plan** view puts the newest rows first. The `Work plan` list indents rows by level, while the state lists show them without indentation.

In the `Work plan` list, a question mark replaces the state icon on a row that needs your answer, and the arrow out of a box replaces the clock on a row that waits for another conversation. A parked row has a faint grey pause icon, but its title keeps the normal text colour.

Each part of the bar opens its list after you hover over it for 350 ms. To see the list of open rows, hover over the list icon or, if the bar is wide enough, `Work plan`. The gaps between the parts and the arrow don't open a list, so you can move the pointer across the bar to the message box. Once a list is open, moving onto another part shows that part's list right away. The list appears above the bar unless there's room only below it. To open the first question in plan order, click `to decide`.

### Use the keyboard

With keyboard focus on the bar, press Enter or Space to show the plan in the **Work plan** view. The same keys open the first question when `to decide` has focus.

The supervisor label takes focus when your conversation has a lead or is itself a supervisor. Pressing Enter or Space on the label works like clicking it. The state bubbles don't take keyboard focus.

## Waiting rows in the hover lists

When you hover over the bubble with an arrow out of a box on the plan bar, you see each work plan row that waits for another conversation, alongside the name of that conversation.

In the `Work plan` list and in a row's state list, look under the title of a waiting row to see the conversation or plan row it names. The list stays open for 300 ms after your pointer leaves the part you hovered, the bar or the list, so you can reach a link. If the list has a link, it stays open as long as your pointer is over it.

For a conversation, the line reads `waiting for "<title>"`. As in the **Work plan** view, you see the current title if this window lists the conversation. Otherwise, you see the title recorded in the row, or the conversation's key if none was recorded. See [Rows that wait for something](work-plan.md#rows-that-wait-for-something).

Rest your pointer on the line to see `It is doing: <title>`, where `<title>` is the first doing row in that conversation's plan. No tip appears if the conversation has no doing row or this window doesn't list it.

Click the link to go to that conversation, just as you would with the arrow on its row in the [Conversations view](conversations-panel.md#the-conversations-view). The window showing the conversation comes to the front.

When you follow a link to a conversation, Agent Tower brings the window showing it to the front. If no window shows it, Agent Tower looks for its project's window. See [Open the conversation from a notification](notifications.md#open-the-conversation-from-a-notification).

### Rows that wait for another row

When a row waits for row 3 of the same plan, the line reads `waiting for row 3 "<title>"`. Once row 3 closes, the line ends with `(done)` or `(dropped)`. Click the link to show this conversation's plan in the **Work plan** view with row 3 selected and expanded, and its parent rows expanded up to the top level.

If row 3 isn't in the plan, the line reads `waiting for row 3 (no such row)`. Clicking that line shows the plan in the **Work plan** view without selecting a row for you.

## The supervisor label

Look for the capsule with a compass just before the arrow. It shows your conversation's [lead supervisor](supervisor.md#see-who-leads-a-conversation) as `Supervisor: <title>`, in the colour of the lead's agent: orange for Claude Code, green for Codex, blue for OpenCode and magenta for Antigravity. Click the label to go to the lead's conversation.

The label adds `not open` in grey when no VS Code window shows the lead and its agent isn't running in Agent Tower's background process. If your conversation has only observing supervisors, the label reads `No lead supervisor`. Clicking the label when there's no lead shows the plan in the **Work plan** view, if your conversation has a plan.

Hover over the label to see `Supervisors of this conversation`, with the lead listed as `<title> (lead)` and each observer as `<title> (observing)`. If a supervisor isn't open, `, not open` follows its role, as in `<title> (observing, not open)`.

In a supervisor's own conversation, the label counts the conversations it leads and observes, for example `Leads 2 · Observes 1`. It leaves out a count of zero. When you hover over the label, `Conversations this supervisor manages` lists each conversation as `<title> (lead)` or `<title> (observing)`.

Click the label to open the **Supervisor** panel, where you choose the conversations it manages. See [Make a conversation a supervisor](supervisor.md#make-a-conversation-a-supervisor).

## Narrow bars

As the bar gets narrower, the supervisor label is the first part to shrink. It drops `Supervisor:` to show just the lead's title, or shortens the counts to `Lead 2 · Obs 1` and then `L2 · O1`. Next it cuts the text down to about four letters or two Chinese characters, followed by an ellipsis.

The label then hides `not open`, which you can still see when you hover over it. After that, only the compass remains until there's too little room for it and the label disappears. If the bar still runs out of room, `Work plan` goes too, leaving the list icon at the start.

Below 400 pixels wide, the bar hides `Work plan`, the arrow and the words `All rows done`, but keeps the green check. The `to decide` capsule shows only its question mark and number, and the supervisor label starts in its short form.

The bar leaves this layout once it reaches 424 pixels wide, so it doesn't switch back and forth around 400 pixels.

## Colours

You'll see the same theme colours on the bubbles as on rows in the **Work plan** view. The bar draws its own versions of the view's icons.

| Part | Icon or text | Fill |
| --- | --- | --- |
| doing bubble | Blue icon (`charts.blue`) | A light tint of the icon's colour |
| Bubble for rows handed to another conversation | Blue icon and count, as on the doing bubble | None; a thin blue outline |
| waiting bubble | Grey icon (`descriptionForeground`) | A tint half as strong as the other bubbles' |
| discussing bubble | Yellow icon (`charts.yellow`) | A light tint of the icon's colour |
| to do bubble | Purple icon (`charts.purple`) | A light tint of the icon's colour |
| `N to decide` | Dark text; white in the light high contrast theme | Solid yellow (`charts.yellow`) |
| `All rows done` | Green check (`charts.green`) and grey text | |
| The supervisor label, when it names a lead | Compass and text in the colour of the lead's agent, with `not open` in grey | A light tint of the lead's agent colour, with a stronger tint at its edge |
| Any other supervisor label | Grey compass and text | A faint grey capsule |

In light themes, the doing, handed-off and discussing icons are darker, as is the question mark in the hover lists. In high contrast themes, each bubble and the supervisor label have an outline.

## Settings

Turn off `agentTower.chat.planBar` to hide the bar. The change applies at once without reloading the window.

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.planBar` | `true` | Shows the bar above the message box of Claude Code, Codex, Antigravity and OpenCode conversations |
| `agentTower.chat.supervisorBadgeLanguage` | `auto` | The language of the supervisor label, `to decide` and the waiting lines: `auto` (VS Code's display language), `chinese` or `english` (see [Limits](#limits)) |

## Limits

Use `agentTower.chat.supervisorBadgeLanguage` to set the language of the supervisor label and its hover list, the `to decide` capsule, the waiting lines and the `It is doing: ...` tip. The same goes for `and N more` at the end of the list under `Conversations this supervisor manages`.

- `auto` (default): Follows VS Code's display language. It uses Traditional Chinese for `zh-tw`, `zh-hk`, `zh-mo` and `zh-hant`, Simplified Chinese for any other Chinese display language, and English otherwise.
- `chinese`: Uses your display language's Chinese variant, or Simplified Chinese if your display language isn't Chinese.
- `english`: Uses English.

`Work plan`, `All rows done` and the headings of the plan, state and question lists stay in English, including `N rows not done`, `N doing` and `N questions for you`. In all lists except `Conversations this supervisor manages`, you'll see `and N more` and `and N more open` in English.

The setting doesn't change the **Work plan** view. If VS Code's display language is Simplified Chinese or Traditional Chinese, its waiting text appears in that language. Otherwise, it appears in English. See [Work plan limits](work-plan.md#limits).

## See also

- [Work plan](work-plan.md)
- [Conversations panel](conversations-panel.md)
- [Supervisor panel](supervisor.md)