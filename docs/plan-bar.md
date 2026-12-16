# Plan bar

Agent Tower's chat pages show a bar just above your conversation's message box with counts of [work plan](work-plan.md#rows-and-states) rows by state, the number of questions waiting for you and which conversation [supervises](supervisor.md) yours.

![The plan bar above the message box of a Claude Code conversation, with 11 rows being discussed, 5 to do and 4 questions to decide](../images/shots/plan-bar.png)

## Read the bar

From left to right, you see the plan's states, then your questions, the supervisor label and an arrow.

| Part | What it shows | Hover | Click |
| --- | --- | --- | --- |
| The list icon and `Plan` | | The current row (see below the table), `N rows not done` (every open row, [parked](work-plan.md#rows-and-states) ones included) and the first 30 open rows, indented by level, then `and N more open` | Shows the plan in the [Work plan view](work-plan.md) |
| A bubble for doing, waiting, discussing or to do | The state's icon and how many rows are in it, for each of these states that has rows; rows that wait for your answer are counted in `to decide` instead | The state and its count, such as `N doing`, and up to 30 rows of that state, wherever they are in the plan, then `and N more` | Shows the plan in the Work plan view |
| `All rows done`, with a green check | No row is open | | Shows the plan in the Work plan view |
| `N to decide`, with a question mark, in a solid amber capsule | How many rows wait for your answer | `N questions for you` and each question with its row number | Opens the first question in the [Answer view](conversations-panel.md#answer-a-question) |
| The supervisor label | The lead supervisor, or in a supervisor what it leads and observes (see [The supervisor label](#the-supervisor-label)) | The supervisors, or the conversations it manages | Goes to the lead supervisor; with no lead, shows the plan in the Work plan view. In a supervisor, opens the [Supervisor panel](supervisor.md), where you choose the conversations it manages. |
| The arrow | | The same list as `Plan` | Shows the plan in the Work plan view |

You see state bubbles in this order: doing, waiting, discussing, to do. Parked rows have no bubble. The counts in the state bubbles and `to decide` add up to the number of open rows that are not parked. The `Plan` hover starts with the conversation's current row: the most deeply nested doing row, or the first in plan order if several are equally deep. If there's no doing row, the conversation has no current row and the list starts with `N rows not done`. In the hover lists, a parked row has a faint grey pause icon beside its title, which keeps the normal text colour.

Rest your pointer on a part of the bar for 350 ms to open its list. It appears above the bar unless there's only room below.

The bar is hidden when the conversation has no plan or its plan file can't be read. If your conversation has a supervisor but no plan rows, you won't see the supervisor label either.

Use Enter or Space to activate the bar or the `to decide` capsule. These keys also activate the supervisor label when your conversation has a lead or is itself a supervisor. The state bubbles do not take keyboard focus.

## Waiting rows in the hover lists

When a row waits for another conversation or another row in the same plan, a second line in the hover list tells you which one. The second line starts under the row's title, in both its state bubble's list and the `Plan` list. A list with a link stays open briefly after your pointer leaves the bar so you can reach the link.

For a conversation, the line reads `waiting for "<title>"`, with the same title you see in the **Work plan** view (see [Rows that wait for something](work-plan.md#rows-that-wait-for-something)). Rest your pointer on the line to see `It is doing: <title>`, where `<title>` is the first doing row in that conversation's plan. If it has no doing row, nothing appears.

Click the conversation link to bring the window that shows it to the front, just as you do with the arrow on its row in the [**Conversations** view](conversations-panel.md#the-conversations-view). If you closed the tab and the agent is still running in Agent Tower's background process, the link reopens the tab in this window without checking other windows first. When no window shows the linked conversation, Agent Tower opens it in this window if it's one of its own Claude Code, Codex or OpenCode conversations. For a linked conversation that another extension adds, that extension must support opening it in this window. Otherwise you see `"<title>" is not open in any VS Code window on this machine.`

A row that waits for row 3 gets the line `waiting for row 3 "<title>"`. Once row 3 closes, the line ends with `(done)` or `(dropped)`. Click the row link to show this conversation's plan in the **Work plan** view, with row 3 selected and the rows it sits under expanded. A missing row shows as `waiting for row 3 (no such row)`, and clicking it shows the plan with nothing selected.

## The supervisor label

The grey capsule with a compass, before the arrow, names your conversation's lead supervisor.

The label reads `Supervisor: <title>`. It adds `not open` only when no VS Code window shows the lead and its agent is not running in Agent Tower's background process. With only observers, the label reads `No lead supervisor`.

Hover over the label to see `Supervisors of this conversation`. The lead comes first as `<title> (lead)`, then each observer as `<title> (observing)`. An entry for a supervisor that isn't open ends with `, not open`.

In a supervisor's own conversation, the label counts the conversations it leads and observes, for example `Leads 2 · Observes 1`. A count of zero is left out, and the hover lists the conversations under `Conversations this supervisor manages`.

To make a conversation a supervisor, see [Make a conversation a supervisor](supervisor.md#make-a-conversation-a-supervisor).

## Narrow bars

When the bar gets narrower, the supervisor label gives way before anything else on it.

If the label does not fit, it drops `Supervisor:` and shows the lead's title, or shortens the counts to `Lead 2 · Obs 1`, then `L2 · O1`. After that, it cuts the text with an ellipsis, then hides `not open`. As the bar narrows further, the label shows only the compass until the compass no longer fits and the whole label disappears.

Below 400 pixels wide, the bar hides `Plan`, the arrow and the words `All rows done`. The `to decide` capsule shows only its question mark and number. The bar leaves this compact layout when its width goes back above 424 pixels, so that it does not switch back and forth around 400.

## Colours

The bubbles use the same theme colours as the [rows in the **Work plan** view](work-plan.md#rows-and-states). The bar draws its own icons in the view's style.

| Part | Icon or text | Fill |
| --- | --- | --- |
| doing bubble | Blue icon (`charts.blue`) | A light tint of the icon's colour |
| waiting bubble | Grey icon (`descriptionForeground`) | A tint half as strong as the other bubbles' |
| discussing bubble | Amber icon (`charts.yellow`) | A light tint of the icon's colour |
| to do bubble | Purple icon (`charts.purple`) | A light tint of the icon's colour |
| `N to decide` | Dark text; white in the light high contrast theme | Solid amber (`charts.yellow`) |
| `All rows done` | Green check (`charts.green`) and grey text | |
| The supervisor label | Text colour, with `not open` in grey | A faint grey capsule |

The doing and discussing icons are darker in light themes, and in high contrast themes each bubble and the supervisor label have an outline.

## Turn the bar off

Turn off `agentTower.chat.planBar` to hide the bar in Claude Code, Codex and OpenCode conversations. If you had turned the bar off in Claude Code Plus (`claudeCodePlus.show.planBar`) or Codex Plus (`codexPlus.planBar`), Agent Tower copied that preference once, unless you had already set `agentTower.chat.planBar` yourself.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.planBar` | `true` | Shows the bar above the message box of Claude Code, Codex and OpenCode conversations |
| `agentTower.chat.supervisorBadgeLanguage` | `auto` | The language of the supervisor label, `to decide` and the waiting words: `auto` (VS Code's display language), `chinese` or `english` (see [Limits](#limits)) |

## Limits

- `agentTower.chat.supervisorBadgeLanguage` sets the language of the supervisor label, `to decide`, `waiting for ...` and the `It is doing: ...` tip. It also applies to `and N more` at the end of the list under `Conversations this supervisor manages`. The default, `auto`, follows VS Code's display language and uses Traditional Chinese for `zh-tw`, `zh-hk`, `zh-mo` and `zh-hant`. With `chinese`, the text follows your display language's Chinese variant or uses Simplified Chinese if your display language isn't Chinese. `Plan` and `All rows done` stay in English, as do the headings of the plan, state and question lists. Outside the list of conversations a supervisor manages, `and N more` stays in English too.

## See also

- [Work plan](work-plan.md)
- [Conversations panel](conversations-panel.md)
- [Supervisor panel](supervisor.md)
