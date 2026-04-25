# SecondBrain

SecondBrain is a low-friction memory and task system for work and personal life.
It is designed around capture where you already are, then resurfacing tasks when
their context becomes relevant again.

## Product Shape

- **Azure hub**: source of truth for vaults, tasks, reminders, device sync, and agent jobs.
- **Android/PWA client**: fast capture, daily review, notifications, and mobile triage.
- **Windows companion**: workday capture from hotkeys, browser context, selected text, and notifications.
- **Shared contracts**: TypeScript domain types for memory items, vaults, context triggers, and capture events.

## Workspaces

```text
apps/
  mobile-pwa/      React PWA starter for Android and desktop browsers
  server/          Azure-hostable API and agent worker starter
  windows/         Windows companion app notes and starter manifest
packages/
  shared/          Shared TypeScript domain types
docs/
  architecture.md  Product and technical architecture
```

## Getting Started

Install dependencies when you are ready to run it:

```bash
npm install
npm run dev
```

The initial API stores data in memory. The next server step is adding Cosmos DB
behind the repository interface.
