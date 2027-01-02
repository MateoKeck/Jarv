# PR #80 or PR #81

**Decided January 2: #80.** #81 is closed and its branch is kept. Trend lines, key numbers, the clip area and post status now exist in #80 too. The rest of this page is the comparison as it stood before.

Two Claude Code sessions worked on the same brief overnight. Both start from commit `4fed506` and both are drafts. A trial merge at 2:50 am PT had 16 conflicts, so merge one, not both.

**Recommendation: merge #80.** It has the Mac side: notifications, the Dock count and alerts while Jarv is behind other apps. #81 has no Swift changes. Choose #81 if its floor scene or its more detailed Markets and Health cards matter more to you than those.

Compared at #81 commit `a58090d`, from its commits and sample-data screenshots. Its code was not reviewed in full. It may have changed since.

| | #80 (`polish/round-1`) | #81 (`feature/agent-floor-polish`) |
|---|---|---|
| Floor look | Desks fill the window, skyline across the back, bigger labels | Golden Gate window, you seen from behind in a chair, signs on posts, smaller desks |
| Agents that need you | Badge, sidebar, floor, brief, ⌥5 | Same, with its own rules |
| Mac notifications and Dock count | Yes | No Swift changes |
| Alerts while Jarv is behind other apps | The app keeps time for the page | Depends on the page's own timer |
| Instructing from the floor | Paste, then Return in two keystrokes | Paste, then a click or the terminal |
| Jarvis | Agent answers, start and stop by name, free time, spoken reminders, grouped commands | Agent answers, "open, start or stop Codex in Jarv" |
| Creator Studio | Phone preview, caption and hashtag limits | Phone preview, clip area, post status at the top |
| Markets and Health | Axis values, targets and the earlier yield curve on charts, voice logging | **Ahead:** the same on charts, plus key numbers above the call sheet and small trend lines on the top cards |
| Large displays | Windows, text and floor grow | Not compared |
| Planner | Focus time, move to tomorrow, study plan | Reworked look |
| Empty screens | One message and action each | A little more detail |
| Text contrast, focus and covered terminals | Measured and tested | Not compared |
| Mac build on GitHub | Passes | Passes |

## Brought into #80 from #81's ideas

Written separately for #80, not copied.

- An alert when text was pasted and Return was never pressed.
- A held Return from somewhere else never reaches a terminal.
- Hand an agent's output to the other agent from its desk.
- Live status in each terminal window, and All sessions sorted with agents to check first.
- "What did I miss?"
- The selected desk keeps the row behind it in view.
- "Start Codex in Jarv" and "Stop Claude in AINA" as Jarvis commands.
- Company names in the empty watchlist.
- A phone preview in the Creator editor (round 16), with its own design.
- Values on chart axes, the target line in Health and the earlier yield curve (round 17).
- Command-Return never reaches a terminal (round 15). #81 found this one first.

## Still only in #81

- The Golden Gate scene and the chair.
- The clip area and post status in the Creator editor.
- Key numbers above the call sheet, and trend lines on the top market cards.
- Recent instructions saved between launches.

To look at both: the screenshots are in `round-15` (#80) and `pr81-round-15` (#81).
