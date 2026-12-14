# 2. Connect your inference

Open Proactive Agent never runs the model itself. It calls your endpoint with the conversation and the tool definitions, and the model answers with text or tool calls. Two wire formats cover almost everything:

| `INFERENCE_PROVIDER` | Speaks | Use for |
|---|---|---|
| `openai` | `POST {base}/chat/completions` with `tools` | OpenAI, Azure OpenAI, vLLM, Ollama, LiteLLM, OpenRouter, LM Studio, TGI, SGLang, most campus/enterprise gateways |
| `anthropic` | `POST {base}/v1/messages` with `tools` | Anthropic, and gateways exposing a Messages-compatible endpoint (LiteLLM, many Bedrock/Vertex proxies) |

The adapters are ~100 lines each in `server/src/inference/`. If your gateway speaks something else, add a third adapter implementing `InferenceAdapter.chat()`.

## Choosing a model

The agent depends on **reliable tool calling**. In rough order of what works well:

1. Frontier hosted models through your gateway (Claude, GPT, Gemini).
2. Large open-weight models with native tool calling, served by vLLM/SGLang (Qwen3, Llama, Mistral, GPT-OSS, DeepSeek families).
3. Small local models (7–14B) work for simple tasks and are great for development; expect more mistakes on long multi-step work.

Test your pick with the quickstart task. If the model writes tool calls as plain text instead of calling them, its server isn't exposing native tool calling (for vLLM, start it with `--enable-auto-tool-choice --tool-call-parser <parser>`).

## Recipes

**University / enterprise AI gateway** (OpenAI-compatible, which most are)
```bash
INFERENCE_PROVIDER=openai
INFERENCE_BASE_URL=https://ai-gateway.example.edu/v1
INFERENCE_API_KEY=<service key for Open Proactive Agent>
INFERENCE_MODEL=<a model id from the gateway's /v1/models>
```
Ask your gateway team for a **service key** for Open Proactive Agent rather than using someone's personal key, so usage, quotas and logs are attributable. If the gateway wants extra headers (department codes, cost centers), use `INFERENCE_EXTRA_HEADERS='{"X-Cost-Center":"1234"}'`.

**vLLM on your own GPUs**
```bash
vllm serve Qwen/Qwen3-32B --enable-auto-tool-choice --tool-call-parser hermes
INFERENCE_BASE_URL=http://gpu-box:8000/v1
INFERENCE_MODEL=Qwen/Qwen3-32B
```

**Ollama** (laptop or a single server): `INFERENCE_BASE_URL=http://localhost:11434/v1`, `INFERENCE_MODEL=qwen3:14b`. With Docker Compose: `docker compose --profile local-ai up -d` and use `http://ollama:11434/v1`.

**Azure OpenAI**
```bash
INFERENCE_BASE_URL=https://<resource>.openai.azure.com/openai/v1
INFERENCE_API_KEY=<key>          # sent as both Authorization: Bearer and api-key
INFERENCE_MODEL=<deployment name>
```

**LiteLLM** in front of several providers: point Open Proactive Agent at LiteLLM's `/v1`, and do routing, budgets, fallbacks and logging there. This is a good pattern for orgs: LiteLLM is the policy layer, Open Proactive Agent is the agent.

**Anthropic** (or a Messages-compatible gateway)
```bash
INFERENCE_PROVIDER=anthropic
INFERENCE_BASE_URL=https://api.anthropic.com
INFERENCE_API_KEY=<key>
INFERENCE_MODEL=claude-sonnet-5-5
```

## Per-person usage and limits

Today every agent uses one service credential. To attribute usage per person, put LiteLLM (or your gateway) in front and pass the user through a header: add it in `server/src/inference/openai.ts` from the run's user (a small change: `chat()` would take a `userId`). `AGENT_MAX_STEPS` (default 30) caps how many model calls one task can make; `AGENT_MAX_CONCURRENT_RUNS` caps parallel work on the server.

## Data handling

Everything the agent reads (web pages, files, tool results, the person's messages and memories) is sent to the inference endpoint as context. Choose an endpoint your org has approved for the data people will put in. See [security](09-security.md).

## Checklist

- [ ] The server's startup line shows your endpoint and model
- [ ] The quickstart task completes, including the tool calls
- [ ] You have a service key for Open Proactive Agent (not a personal one)
- [ ] Your data classification allows this endpoint for the data people will use

Next: [sign-in](03-auth.md).
