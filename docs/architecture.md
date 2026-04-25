# SecondBrain Architecture

## North Star

SecondBrain should feel like working memory, not another inbox. Capture must be
available from the user's current context, and reminders should return when the
user is naturally able to act.

## Recommended System Shape

```text
Android / PWA       Windows companion       Browser extension       Mac optional
     |                    |                       |                     |
     +--------------------+-----------------------+---------------------+
                              |
                              v
                        Azure Memory Hub
                              |
          +-------------------+-------------------+
          |                   |                   |
       Task graph        Agent jobs          Notification fanout
```

## Azure Hub

The hub is the system of record because the main devices are a Windows work
machine during the day and an Android phone in the evening.

Initial Azure fit:

- Azure Container Apps for API and worker containers.
- Cosmos DB for vaults, memory items, capture events, and reminders.
- Cosmos DB vector search or Azure AI Search for semantic recall.
- SignalR or push notification fanout for live client updates.
- Azure OpenAI or OpenAI API for extraction, classification, and review agents.

## Vaults

Work and personal data should be separated by vault, not just by a tag.

Each vault owns:

- auth connections
- encryption boundary
- retention policy
- allowed integrations
- source records
- agent permissions

The app may provide a combined "Today" view, but underlying permissions stay
separate.

## PWA vs Native Android

A PWA is the right first mobile client because it is fast to ship and works well
for:

- mobile capture forms
- install-to-home-screen usage
- share target integration on Android Chrome
- push notifications on Android browsers
- daily review and triage

Native Android becomes useful when SecondBrain needs:

- Quick Settings tile capture
- richer background processing
- deeper work-profile behavior
- reliable notification action handling across OEMs
- voice capture shortcuts
- local app/context awareness

Recommendation: start with a PWA, design the API as if native clients will come
later, and keep Android-specific capture adapters thin.

## Windows Companion

The Windows app should start as a tray companion with:

- global hotkey capture
- selected text capture
- current browser URL capture through extension handoff
- desktop notifications
- manual work/personal vault choice

Passive monitoring should be optional because work machines often have policy
restrictions. The product should gracefully support:

- full local context mode
- manual capture only
- Microsoft Graph connector mode
- local-only work mode

## Core Domain Object

The primary object is a `MemoryItem`, not a todo. A task is one kind of memory.

Examples:

- task
- reminder
- commitment
- note
- waiting-on
- someday

Every item can keep source context, people, project, reminders, and context
triggers.

