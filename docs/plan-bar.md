# Plan bar

In Agent Tower's Claude Code, Codex and OpenCode chats, you can check your conversation's [work plan](work-plan.md#rows-and-states) just above the message box. The plan bar shows how many rows are in each state, how many questions need your answer and who [supervises](supervisor.md) the conversation.

![The plan bar above the message box of a Claude Code conversation, with 11 rows being discussed, 5 to do and 4 questions to decide](../images/shots/plan-bar.png)

## Read the bar

From left to right, you'll see a list icon and `Plan`, a bubble for each state that has rows, your questions, the supervisor label and an arrow.

| Part | What it shows | Hover | Click |
| --- | --- | --- | --- |
| The list icon and `Plan` | | The current row (see below the table), then `N rows not done` and up to 30 open rows, indented by level, then `and N more open` | Shows the plan in the [Work plan view](work-plan.md) |
| A bubble for doing, waiting, discussing or to do | The state's icon and how many rows are in it, for each of these states that has rows; rows that wait for your answer are counted in `to decide` instead | The state and its count, such as `3 doing`, then up to 30 rows in that state, wherever they are in the plan, then `and N more` | Shows the plan in the Work plan view |
| `All rows done`, with a green check | No row is open | | Shows the plan in the Work plan view |
| `N to decide`, with a question mark, in a solid amber capsule | How many rows wait for your answer | `N questions for you`, then each question with its row number | Opens the first question in the [Answer view](conversations-panel.md#answer-a-question) |
| The supervisor label | The lead supervisor, or in a supervisor's own conversation what it leads and observes (see [The supervisor label](#the-supervisor-label)) | The supervisors, or the conversations it manages | Goes to the lead supervisor's conversation; with no lead, shows the plan in the Work plan view. In a supervisor's own conversation, opens the [Supervisor panel](supervisor.md) |
| The arrow | | The same list as `Plan` | Shows the plan in the Work plan view |

The state bubbles appear in this order: doing, waiting, discussing, to do. Parked rows have no bubble. The state counts and `to decide` add up to the number of open rows that aren't parked.

Closed rows moved to the plan's `closed` folder don't appear in any count or list. You'll see `All rows done` when no row is open, even if all rows were dropped or moved out.

You won't see the bar if your conversation has no plan, its plan file can't be read or its plan has no rows. A conversation with a supervisor but no plan rows has no supervisor label either.

### The hover lists

`N rows not done` counts all open rows, including parked rows. With one open row, it reads `1 row not done`.

The `Plan` hover list starts with your conversation's current row. That's the most deeply nested doing row, or the first in plan order if several doing rows are equally deep. Without a doing row, there's no current row and the list starts with `N rows not done`.

Each row shows its number before its title, as in `2.1 Rewrite the parser`. The lists follow the order of the plan file; the **Work plan** view puts the newest rows first. The `Plan` list indents rows by level, while the state lists show them without indentation.

In the `Plan` list, a question mark replaces the state icon on a row that needs your answer. A parked row has a faint grey pause icon, but its title keeps the normal text colour.

Rest your pointer on a part of the bar for 350 ms to open its list. The list appears above the bar unless there's room only below it. To open the first question in plan order, click `to decide`.

### Use the keyboard

With keyboard focus on the bar, press Enter or Space to show the plan in the **Work plan** view. You can also focus `to decide` and press Enter or Space to open the first question.

The supervisor label takes focus when your conversation has a lead or is itself a supervisor. Pressing Enter or Space on the label works like clicking it. The state bubbles don't take keyboard focus.

## Waiting rows in the hover lists

In the `Plan` list and in a row's state list, look under the title of a waiting row to see the conversation or plan row it names. You have 300 ms after your pointer leaves the bar or list to reach a link. A list with a link stays open while your pointer is over it.

For a conversation, the line reads `waiting for "<title>"`. The title matches the **Work plan** view: you'll see the conversation's current title if this window lists it, then the title recorded in the row if available, and otherwise the conversation's key. See [Rows that wait for something](work-plan.md#rows-that-wait-for-something).

Rest your pointer on the line to see `It is doing: <title>`, where `<title>` is the first doing row in that conversation's plan. No tip appears if the conversation has no doing row or this window doesn't list it.

Click the conversation link to go to that conversation, just as you would with the arrow on its row in the [Conversations view](conversations-panel.md#the-conversations-view). The window showing the conversation comes to the front.

If you closed the tab, no window shows it and its agent is still running in Agent Tower's background process, the link reopens the tab in this window without asking other windows first. Otherwise, when no window shows the conversation, Agent Tower opens it here if it's one of Agent Tower's own Claude Code, Codex or OpenCode conversations. If it can't open the conversation, you'll see `"<title>" is not open in any VS Code window on this machine.`

### Rows that wait for another row

For a row that waits for row 3 of the same plan, the line reads `waiting for row 3 "<title>"`. Once row 3 closes, the line ends with `(done)` or `(dropped)`. Click the link to show this conversation's plan in the **Work plan** view with row 3 selected and expanded, and its parent rows expanded up to the top level.

A reference to a row number the plan doesn't have reads `waiting for row 3 (no such row)`. Clicking that line shows the plan in the **Work plan** view without selecting a row for you.

## The supervisor label

Look for the grey capsule with a compass just before the arrow. It names your conversation's lead supervisor as `Supervisor: <title>`. Click the label to go to the lead's conversation.

The label adds `not open` in grey when no VS Code window shows the lead and its agent isn't running in Agent Tower's background process. With only observing supervisors, the label reads `No lead supervisor`. Clicking the label when there's no lead shows the plan in the **Work plan** view.

Hover over the label to see `Supervisors of this conversation`, with the lead listed as `<title> (lead)` and each observer as `<title> (observing)`. A supervisor that isn't open appears as `<title> (lead, not open)` or `<title> (observing, not open)`.

In a supervisor's own conversation, the label counts the conversations it leads and observes, for example `Leads 2 · Observes 1`. It leaves out a count of zero. Hover over the label to see `Conversations this supervisor manages`, with each conversation listed as `<title> (lead)` or `<title> (observing)`.

Click the label to open the **Supervisor** panel, where you choose the conversations it manages. See [Make a conversation a supervisor](supervisor.md#make-a-conversation-a-supervisor).

## Narrow bars

As the bar gets narrower, the supervisor label is the first part to shrink. It drops `Supervisor:` to show just the lead's title, or shortens the counts to `Lead 2 · Obs 1` and then `L2 · O1`. Next it cuts the text down to about four letters or two Chinese characters, followed by an ellipsis.

The label then hides `not open`, which you can still see when you hover over it. With less room it shows only the compass. When the compass no longer fits, the label disappears.

Below 400 pixels wide, the bar hides `Plan`, the arrow and the words `All rows done`, but keeps the green check. The `to decide` capsule shows only its question mark and number. The supervisor label starts with the lead's title alone, or with `Lead 2 · Obs 1` followed by `L2 · O1` as space shrinks.

The bar leaves this layout once it reaches 424 pixels wide, so it doesn't switch back and forth around 400 pixels.

## Colours

You'll see the same theme colours on the bubbles as on rows in the **Work plan** view. The bar draws its own icons with shapes based on the view's icons.

| Part | Icon or text | Fill |
| --- | --- | --- |
| doing bubble | Blue icon (`charts.blue`) | A light tint of the icon's colour |
| waiting bubble | Grey icon (`descriptionForeground`) | A tint half as strong as the other bubbles' |
| discussing bubble | Amber icon (`charts.yellow`) | A light tint of the icon's colour |
| to do bubble | Purple icon (`charts.purple`) | A light tint of the icon's colour |
| `N to decide` | Dark text; white in the light high contrast theme | Solid amber (`charts.yellow`) |
| `All rows done` | Green check (`charts.green`) and grey text | |
| The supervisor label | Text colour, with `not open` in grey | A faint grey capsule |

In light themes, the doing and discussing icons are darker, as is the question mark in the hover lists. In high contrast themes, each bubble and the supervisor label have an outline.

## Turn the bar off

Turn off `agentTower.chat.planBar` to hide the bar in Claude Code, Codex and OpenCode conversations. The change applies at once without reloading the window.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.planBar` | `true` | Shows the bar above the message box of Claude Code, Codex and OpenCode conversations |
| `agentTower.chat.supervisorBadgeLanguage` | `auto` | The language of the supervisor label, `to decide` and the waiting lines: `auto` (VS Code's display language), `chinese` or `english` (see [Limits](#limits)) |

## Limits

Use `agentTower.chat.supervisorBadgeLanguage` to set the language of the supervisor label and its hover list, `to decide`, the waiting lines and the `It is doing: ...` tip. It also sets the language of `and N more` at the end of the list under `Conversations this supervisor manages`.

- `auto` (default): Follows VS Code's display language. It uses Traditional Chinese for `zh-tw`, `zh-hk`, `zh-mo` and `zh-hant`, Simplified Chinese for any other Chinese display language, and English otherwise.
- `chinese`: Uses your display language's Chinese variant, or Simplified Chinese if your display language isn't Chinese.
- `english`: Uses English.

`Plan`, `All rows done` and the headings of the plan, state and question lists stay in English, including `N rows not done`, `N doing` and `N questions for you`. Outside the list under `Conversations this supervisor manages`, `and N more` and `and N more open` stay in English, including under `Supervisors of this conversation`.

The setting doesn't change the **Work plan** view. Its waiting text follows VS Code's display language and comes only in Simplified Chinese or English. See [Work plan limits](work-plan.md#limits).

## See also

- [Work plan](work-plan.md)
- [Conversations panel](conversations-panel.md)
- [Supervisor panel](supervisor.md)