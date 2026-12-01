# Setup Guide

## Requirements

- Node.js 20+
- OpenRouter API key: https://openrouter.ai/keys

## Install

```bash
npm install
```

Create `.env` in the project root:

```env
OPENROUTER_API_KEY=sk-or-your-key
```

Optional overrides (defaults are paid workhorses, not free):

```env
PLANNER_MODEL=deepseek/deepseek-chat
ENGINEERING_MODEL=anthropic/claude-sonnet-4
RESEARCH_MODEL=google/gemini-2.5-flash
MARKETING_MODEL=google/gemini-2.5-flash
```

UI priority (`balanced` / `quality` / `speed` / `cost`) changes router scoring. Avoid `:free` slugs — many are retired (404).

## Sign-in (required)

Orion only lets approved GitHub accounts run, so strangers can't spend your OpenRouter credits.

1. Create a GitHub OAuth App: GitHub → Settings → Developer settings → OAuth Apps → **New OAuth App**
   - Homepage URL: `http://localhost:3000` (or your Vercel URL)
   - Authorization callback URL: `http://localhost:3000/api/auth/callback/github`
     (production: `https://<your-domain>/api/auth/callback/github`; one OAuth App per URL)
2. Generate a secret: `npx auth secret` (or `openssl rand -base64 33`)
3. Add to `.env` (and to Vercel → Project → Settings → Environment Variables):

```env
AUTH_SECRET=generated-secret
AUTH_GITHUB_ID=your-oauth-client-id
AUTH_GITHUB_SECRET=your-oauth-client-secret
# GitHub usernames and/or emails, comma separated. Empty = nobody can run.
ORION_ALLOWED_USERS=your-github-username
```

Removing someone from `ORION_ALLOWED_USERS` blocks them on their next request; no need to wait for the session to expire.

Working on the UI locally without an OAuth App: `ORION_AUTH_DISABLED=1 npm run dev`. This only works with `npm run dev`; production builds ignore it.

## Run

```bash
npm run dev
```

Open http://localhost:3000

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `OPENROUTER_API_KEY is not set` | Add the key to `.env` and restart `npm run dev` |
| "Sign-in isn't set up yet" | Set the four auth variables above and restart |
| "not on this Orion's access list" | Add that GitHub username to `ORION_ALLOWED_USERS` |
| GitHub says "redirect_uri is not associated" | The OAuth App callback URL must match the site URL exactly |
| Model 400 / unavailable | Switch to another free model ID in env, or use `openrouter/auto` |
| Rate limit 429 | Wait ~1 minute; execute endpoint is limited per IP |
| `Cannot find module …/next` | Delete `node_modules` and run `npm install` again |
| Port 3000 in use | Stop the other Next process or use the port Next suggests |

## Architecture notes

See [ARCHITECTURE.md](./ARCHITECTURE.md) and the root [README.md](./README.md).
