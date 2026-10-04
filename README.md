# Codarox AI — React voice chatbot

A polished, responsive AI chat interface built with **React + Vite + Express**.

## Features

- Streaming AI responses
- Multi-provider Auto routing with fallback and circuit breaking
- Google Gemini, Groq, Cloudflare Workers AI and OpenRouter support
- Markdown and code rendering
- Image and document input where the selected model supports it
- Cloudflare Workers AI image generation/editing
- Browser voice input and text-to-speech
- Conversation history stored locally in the browser
- Server-side provider keys; keys never ship to the browser
- Anonymous public-beta request quotas without login or user accounts

## Requirements

- Node.js 20+
- Chrome or Edge recommended for browser speech recognition
- At least one configured AI provider

## Setup

```bash
npm install
cp .env.example .env
```

Add the provider keys you want to use. Auto mode simply skips providers that are not configured.

```env
GEMINI_API_KEY=...
GROQ_API_KEY=...
OPENROUTER_API_KEY=...

CLOUDFLARE_ACCOUNT_ID=...
CLOUDFLARE_API_TOKEN=...
```

Start development:

```bash
npm run dev
```

Frontend: `http://localhost:5173`
API: `http://localhost:8787`

## Production

```bash
npm run build
npm start
```

The Express server serves `dist/` when the production build exists.

## Auto routing

When the matching credentials are configured, Auto mode currently tries compatible routes in this order:

1. `gemini-3.8-flash` — Google
2. `gemini-3.5-flash-lite` — Google
3. `openai/gpt-oss-20b` — Groq
4. `qwen/qwen3.8-27b` — Groq (used when vision is needed or as another fallback)
5. `inclusionai/ling-3.0-flash-vl:free` — OpenRouter
6. `openrouter/free` — OpenRouter
7. `@cf/openai/gpt-oss-20b` — Cloudflare Workers AI (last-resort text fallback)

Text-only candidates are skipped automatically when the request contains visual input. A `429`, transient `5xx`, provider outage, or an open circuit can move Auto to the next compatible route. Configuration errors temporarily open that route's circuit instead of repeatedly calling it.

The Groq models can be overridden with:

```env
GROQ_PRIMARY_MODEL=qwen/qwen3.8-27b
GROQ_SECONDARY_MODEL=openai/gpt-oss-20b
```

The Cloudflare text fallback can be changed with:

```env
CLOUDFLARE_TEXT_MODEL=@cf/openai/gpt-oss-20b
```

## Public beta quota

Codarox assigns each browser an anonymous HttpOnly visitor cookie. Chat quota is enforced by the Express backend, not by localStorage.

Default limits:

```env
PUBLIC_QUOTA_WINDOW_HOURS=24
PUBLIC_CHAT_LIMIT=20
PUBLIC_CHAT_BURST_LIMIT=5
PUBLIC_CHAT_BURST_WINDOW_SECONDS=60
PUBLIC_IMAGE_LIMIT=5
PUBLIC_IMAGE_BURST_LIMIT=2
PUBLIC_IMAGE_BURST_WINDOW_SECONDS=60
```

A chat request is counted only after an AI route succeeds. Provider failures, rate limits and unavailable routes do not consume the visitor's quota. Internal provider fallback attempts also do not count as extra user requests.

Quota state is persisted under `.data/` on a single Node server and that directory is ignored by Git.

Optional IP-level abuse protection is disabled by default because deployments behind a reverse proxy must first expose a trustworthy client IP. If your production setup has one trusted reverse proxy:

```env
TRUST_PROXY=1
PUBLIC_IP_CHAT_LIMIT=100
PUBLIC_IP_IMAGE_LIMIT=25
```

The visitor cookie is intentionally anonymous. Clearing browser cookies creates a new anonymous visitor, so the optional IP layer is the stronger abuse-control layer when correctly configured.

## Provider limits

The Codarox quota and provider quotas are separate. For example, a visitor can have requests remaining while a specific provider is temporarily rate-limited. Auto routing exists so Codarox can continue on another configured provider when possible.

## Context meter

The UI displays usage returned by the provider after streamed responses. Model context limits vary by selected/runtime model. The UI warning thresholds remain:

- 80% warning
- 90% danger
- 95% hard stop for the current conversation

Only the latest 24 user/assistant messages are sent to the backend model adapter; full local history remains visible in the UI.

## Voice

Speech input uses the browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`). Assistant speech uses the browser `speechSynthesis` API and does not require a paid TTS provider.
