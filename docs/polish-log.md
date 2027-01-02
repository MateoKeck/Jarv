# Polish log

Overnight improvement job, Jan 2, 2027. One section per round. Work stays on a branch and is never merged automatically.

## Decisions made without asking

- The brief was cut off at "Art director: the". The panel used is art director, product designer, workflow designer, and assistant and phone designer.
- Screenshots come from the real UI in Chromium, not `screencapture`. The session could not run apps on the Mac. Alert screenshots use a simulated Mac bridge.
- Nothing is ever sent to a terminal without the user pressing Return, and nothing auto-approves. Labels state output timing and exit codes only.
- The boss's desk and chair were removed. They cost a quarter of the window and hid the floor.

## Round 1

- **Floor:** edge-to-edge room with a window wall, desks about twice as wide, labels at least 11 px on screen, workspace names above each group. Amber and bright red are used only when an agent needs a look.
- **Attention:** new model in `floor-model.js` and `attention.js`, in-app notices, badges in the sidebar and menu bar, ⌥5 to jump, arrow keys on the floor.
- **Fixed:** idle agents no longer turn amber after a minute. A session you stop no longer shows as failed. Brief used Health's button color. Red confirm buttons in Markets and Creator showed as mint or peach. Disabled primary buttons looked enabled.
- **Suite:** shared tokens for color, radius, type, buttons, cards and page width. All sidebar tools fit without scrolling. Split windows use the full stage.

## Next

1. Native Mac notifications with an off switch, plus a background clock (workflow items 4 and 5).
2. Jarvis agent questions, natural phrasing and the "remind me at 5" bug, which drafts 5 am (assistant items 1, 2, 4 and 5).
3. Paste then Return as two keystrokes, and starting from the floor without leaving it (workflow items 6 and 8).
4. Empty states without bare dashes (product items 9 and 10).
5. Floor art: skyline and plants. Status text still truncates with seven or more workspaces. A hover bubble can cover the workspace name.

## Needs a real Mac

Alert timing with live Claude Code and Codex sessions, WebKit rendering of the floor, and notification permission.
