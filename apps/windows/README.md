# SecondBrain Windows Companion

The Windows companion should start as a tray app, not a full productivity
dashboard.

## MVP Capabilities

- Global hotkey to capture a thought without opening the main app.
- Selected text capture.
- Manual vault picker for work vs personal.
- Desktop notifications for context reminders.
- Browser extension handoff for current URL and selected page text.

## Recommended Stack

Start with Tauri if the primary UI is a small tray window and capture palette.
Use Electron if you need richer extension reuse or heavier web runtime behavior.

## Policy Modes

Work machines vary. The app should support:

- Manual capture only.
- Browser extension context only.
- Active app/window context with explicit user permission.
- Local-only mode for work data.

