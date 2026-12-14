# 5. Proactive routines: the agent works while you're away

This is the centerpiece. Open the app in the morning and the feed says:

- *Found 4 new papers on retrieval-augmented generation* (finding)
- *Summarized yesterday's #research-team discussion* (completed)
- *The IRB renewal is due in 6 days* (reminder)
- *Approve this? Email to Prof. Lee: "Draft for Friday"* (approval)

## How it works

A **routine** is an instruction plus a cron schedule in the person's timezone (`server/src/routines.ts`). When it fires:

1. Open Proactive Agent creates a thread (`<routine name> · Dec 14`) with the instruction, framed as *"the user is not watching"*.
2. A run starts like any other, with all the same tools and approval rules.
3. The agent calls `notify` for anything worth attention. **If there's nothing new, it finishes quietly**: no feed item, no buzz. A good routine is mostly silent.

People create routines three ways: by asking ("every Friday at 4, summarize what I got done this week"), which triggers an approval card; from **Work → Routines** in the app; or with the API (`POST /api/routines`). **Run now** fires one immediately for testing.

## Writing good routine instructions

- Say what "new" means: *"papers submitted since yesterday"*, *"messages since the last run"*. The agent can use `remember`/`recall` to keep track ("last paper I reported: 2512.01234").
- Say what's worth a notification and what isn't.
- Say the format: *"a title with the count, then one line per item with a link"*.

## The feed

The feed is the agent's outbox to the person: `finding`, `completed`, `reminder`, `update`, `approval`, `error`. User-delegated tasks that take longer than 20 seconds also post a `completed` item and a push when they finish, because you probably walked away.

## Push notifications

The server sends push through Expo's push service by default (`PUSH_PROVIDER=expo`), which relays to Apple (APNs) and Google (FCM). Notification text passes through Expo, Apple and Google, so by default **`PUSH_PRIVACY=minimal`** sends only generic text ("Your agent needs your approval"); the details load inside the app after the person unlocks it. Set `full` if your data classification allows titles in notifications. To skip Expo, see [guide 7](07-mobile-app.md#push-without-expos-relay).

## Scale notes

Routines run inside the server process (one scheduler). For many people with many routines, raise `AGENT_MAX_CONCURRENT_RUNS` within what your inference gateway can take; runs queue rather than fail. Running several server replicas needs a shared scheduler and Postgres ([roadmap](roadmap.md)).

Next: [the cloud computer](06-cloud-computer.md).
