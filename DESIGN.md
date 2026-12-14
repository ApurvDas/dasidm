# DasIDM 0.8.0 · Cyberpunk desktop

[Previous design and source map](docs/design/0.7.2/README.md) · [Windows guide](README.md)

![Dark download queue with the selected file panel](docs/screenshots/main.png)

## Layout

The desktop uses the expanded grid from the Stitch studies. At 1280 × 820, the title bar is 36 px high, the left rail is about 205 px wide and the status bar is 30 px high. Keep the orange logo in the title bar, splash, tray and installer.

- **Rail** keeps Add URL above status filters and the Torrents shortcut. Settings, Theme and Sound sit at the bottom. All clears the file type selection.
- **Bandwidth** shows 60 seconds of samples. Cyan follows the latest measurements and magenta shows the trailing five-second average. Both use the same scale.
- **Downloads** uses one virtualized list. Finish order keeps active transfers first and holds the ranking while the pointer is over the list. The toolbar keeps sorting available when the Added or Type column is hidden. Row height ranges from 44 to 68 px.
- **Selected download** shows a file map, source, destination and context-dependent actions. File details opens the full inspector. Use the ellipsis or right-click for the complete menu. File removal still requires confirmation before deleting data from disk.
- **Add URL** opens a centered dialog. Firefox handoffs keep their source label and appear one at a time. Press Enter in a text field to download. Focused buttons keep their own keyboard actions.
- **Torrent** opens on Files. Each map cell represents a contiguous range of pieces. Green means fully verified, cyan means partly verified and gray means missing. Partial verification alone cannot tell us whether a peer is sending a piece. Trackers groups discovery controls beside the tabs and keeps the address editor below the list.

| Firefox handoff | Trackers |
| --- | --- |
| ![Add URL](docs/screenshots/add-url.png) | ![Trackers](docs/screenshots/trackers.png) |

## Visual rules

Use JetBrains Mono with tabular figures and a local font file. Use compact uppercase labels for controls and headings. Preserve the original case of file names, paths and tracker URLs.

| Dark theme color | Role |
| --- | --- |
| #0D0D0D | Window background |
| #00FF00 | Primary action with dark text, verified data and active downloads |
| #00FFFF | Selection, live speed, keyboard focus and partial ranges |
| #FF00FF | Moving average and torrent annotations |
| #FFD700 | Paused transfers |
| #FF0000 | Error reference color. Small failure text uses #FF7979 for contrast on selected rows. |

Light uses dark foreground variants. Mixed keeps dark telemetry over a light queue and file panel. System follows Windows. New profiles default to Dark. Returning users keep their preferences.

Focus rings are 2 px wide, usually offset by 3 px. Edge-aligned controls use inset rings to avoid clipping. Glitch motion is limited to hovered headings. Respect reduced motion in CSS and the animation helpers. Use the existing click and startup sound controls.

## Verification

See the [Windows verification record](docs/design/0.8.0-testing.md). Run the [test commands](README.md#tests). Browser tests use the synthetic preview at three desktop sizes, including the 920 × 580 minimum. The automated accessibility scans cover common WCAG A and AA rules. Also check keyboard navigation, screen-reader announcements, the packaged WebView and real transfers before distribution.
