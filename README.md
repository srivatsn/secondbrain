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

## Prerequisites

- Node.js **22+** (the repo is configured with `"engines": {"node": ">=22"}`)
- npm 10+

## Getting Started

1. Install dependencies:

```bash
npm install
```

<<<<<<< ours
<<<<<<< ours
Run server API only:
=======
2. Run the API server (default: `http://localhost:3000`):
>>>>>>> theirs

```bash
npm run dev
```

<<<<<<< ours
Run the PWA only:
=======
3. In a second terminal, run the PWA app (default: `http://localhost:5173`):
>>>>>>> theirs

```bash
npm run dev:pwa
```

<<<<<<< ours
Run both in separate terminals for a full interactive loop:

```bash
# terminal 1
=======
2. Run the API server (default: `http://localhost:3000`):

```bash
>>>>>>> theirs
npm run dev

# terminal 2
npm run dev:pwa
```

<<<<<<< ours
Default URLs:

- API: `http://localhost:3000`
- PWA: `http://localhost:5173`
=======
=======
3. In a second terminal, run the PWA app (default: `http://localhost:5173`):

```bash
npm run dev:pwa
```

>>>>>>> theirs
4. Open the PWA in your browser and capture an item.

## Quick API smoke test

With the server running:

```bash
curl -X POST http://localhost:3000/capture \
  -H "Content-Type: application/json" \
  -d '{"vault":"personal","rawText":"Buy groceries before 7pm"}'
```

Then list saved memory items:

```bash
curl http://localhost:3000/memory
```
<<<<<<< ours
>>>>>>> theirs
=======
>>>>>>> theirs

The initial API stores data in memory. The next server step is adding Cosmos DB
behind the repository interface.

## Running Interactively in a Cloud/Codex Environment

If you run this repo in a cloud workspace, the app runs **inside that remote container**.
That means `localhost` is local to the container, not your laptop or phone.

To interact with it visually from your own browser:

1. Start the API and PWA (`npm run dev` and `npm run dev:pwa`).
2. Use your cloud workspace "open port" / "preview" feature to expose port `5173`
   (and `3000` if needed for direct API testing).
3. Open the generated preview URL in your browser.

If your Codex surface has an embedded browser preview enabled, use that preview URL there.
If not, use the forwarded URL from the cloud environment in your normal browser.

## Running Interactively in a Cloud/Codex Environment

If you run this repo in a cloud workspace, the app runs **inside that remote container**.
That means `localhost` is local to the container, not your laptop or phone.

To interact with it visually from your own browser:

1. Start the API and PWA (`npm run dev` and `npm run dev:pwa`).
2. Use your cloud workspace "open port" / "preview" feature to expose port `5173`
   (and `3000` if needed for direct API testing).
3. Open the generated preview URL in your browser.

If your Codex surface has an embedded browser preview enabled, use that preview URL there.
If not, use the forwarded URL from the cloud environment in your normal browser.
