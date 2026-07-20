# UX MCP server

Thin MCP adapter over the product HTTP API (`UX_PLATFORM_API_BASE_URL`). It does not connect to Postgres.

## Run locally

```bash
cd apps/mcp-server
npm install
npm run build
set UX_PLATFORM_API_BASE_URL=http://127.0.0.1:3000
node dist/index.js
```

Optional `UX_PLATFORM_COOKIE` if your deployment gates APIs by session.

Tools mirror `/api/v1/projects/:projectId/ai/*` routes implemented in the web app.
