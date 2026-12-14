# 1. Quickstart

Goal: Open Proactive Agent running on your laptop, the app talking to it, and a task delegated end to end. About 15 minutes.

## What you're running

| Piece | Where | What it does |
|---|---|---|
| **Server** (`server/`) | Your machine now; a VM or container later | Signs people in, runs each person's agent, schedules routines, sends push, manages cloud computers |
| **App** (`app/`) | iPhone, Android, browser | Feed, chat, approvals, the computer view. Holds only a session token |
| **Inference** | Your AI gateway / model server | The model. Open Proactive Agent calls it; it never calls Open Proactive Agent |
| **Cloud computer** (optional) | Docker on the server's host | One sandbox per person: shell, files, headless browser |
| **MCP servers** (optional) | Anywhere the server can reach | Your org's systems: Slack, Drive, Canvas, Jira… |

## 1. Install

Node 22.18 or newer (24 recommended). Check with `node -v`.

```bash
npm install
cp .env.example .env
```

## 2. Pick a model

Anything that does tool calling well. Fastest to try:

- **Already have a gateway?** Set `INFERENCE_BASE_URL`, `INFERENCE_API_KEY`, `INFERENCE_MODEL` in `.env` ([guide 2](02-inference.md)).
- **Fully local:** install Ollama, then `ollama pull qwen3:14b`. The defaults in `.env.example` already point at it.

## 3. Run

```bash
npm run dev
```

You should see:

```
Open Proactive Agent "My Org Agents" listening on :8787
  inference   openai · qwen3:14b · http://localhost:11434/v1
  sign-in     dev
  ...
```

Check `http://localhost:8787/.well-known/open-proactive-agent.json`: that's what the app reads when it connects.

## 4. Open the app

```bash
npm run app
```

- Press **w** for the web version, **i** for the iOS Simulator (needs Xcode), **a** for an Android emulator.
- On a real phone, install **Expo Go** and scan the QR code in the terminal. Use your computer's LAN address (`http://192.168.x.x:8787`) as the deployment URL, since `localhost` on the phone is the phone. Set `PUBLIC_URL` in `.env` to the same address.

Enter the URL, tap **Developer sign-in**, type any email.

## 5. Delegate something

In **Agent**, try:

> Remember that I'm working on a literature review about retrieval-augmented generation. Then set up a routine: every weekday at 8am, check arXiv for new RAG papers and notify me about the best three.

Watch what happens:
1. It saves a memory (no approval: harmless).
2. It asks to create a routine. Your **Feed** shows an approval card. Approve it.
3. **Work** now lists the routine. Tap **Run now** to see a routine run without waiting until 8am.

## 6. Run the tests

```bash
npm test
```

They drive the whole API with a scripted model: sign in, delegate, approve, deny, isolation between users.

## Checklist

- [ ] `npm run dev` starts and prints your inference endpoint
- [ ] The app connects and you can sign in with dev sign-in
- [ ] A task with an approval works from the phone
- [ ] `npm test` passes

Next: [connect your real inference](02-inference.md).
