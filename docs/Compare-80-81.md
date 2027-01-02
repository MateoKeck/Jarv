# PR #80 or PR #81

Two Claude Code sessions worked on the same brief overnight. Both start from commit `4fed506` and both are drafts. A trial merge at 2:50 am PT had 16 conflicts, so merge one, not both.

**Recommendation: merge #80.** It includes the Mac side and the best behavior from #81 was added to it in round 8. Choose #81 if you prefer its floor scene, since that is the one large thing #80 does not have.

Compared at #81 commit `d3f4d58`. It may have changed since.

| | #80 (`polish/round-1`) | #81 (`feature/agent-floor-polish`) |
|---|---|---|
| Floor look | Desks fill the window, skyline across the back, bigger labels | Golden Gate window, you seen from behind in a chair, signs on posts, smaller desks |
| Agents that need you | Badge, sidebar, floor, brief, ⌥5 | Same, with its own rules |
| Mac notifications and Dock count | Yes | No Swift changes |
| Alerts while Jarv is behind other apps | The app keeps time for the page | Depends on the page's own timer |
| Instructing from the floor | Paste, then Return in two keystrokes | Paste, then a click or the terminal |
| Jarvis | Agent answers, free time, spoken reminders, grouped commands | Agent answers, "open, start or stop Codex in Jarv" |
| Empty screens | One message and action each | A little more detail, such as company names in the watchlist |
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

## Still only in #81

- The Golden Gate scene and the chair.
- "Start Codex in Jarv" and "Stop Claude in AINA" as Jarvis commands.
- Recent instructions saved between launches.
- Company names in the empty watchlist.

To look at both: the screenshots are in `round-8` (#80) and `pr81` (#81).
