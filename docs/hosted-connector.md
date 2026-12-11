# Hosted connector

`admob-mcp serve` runs AdMob MCP as a remote MCP server, so Claude on the web, desktop and mobile can use it as a custom connector, with a **Connect** button and nothing installed.

## How the sign-in works

1. Claude registers itself (dynamic client registration) and opens `/authorize`.
2. The server sends the user to Wortise's connector page, `https://dashboard.wortise.com/connector`, with its own PKCE challenge and a sealed `state`.
3. The user approves AdMob access on Google. The page hands the code to `/oauth/callback` on this server.
4. The server trades the code, with its PKCE verifier, at Wortise's connector API for a Google refresh token, and returns a code of its own to Claude.
5. Claude trades that code for an access token and a refresh token. Both carry the Google refresh token, encrypted with `ADMOB_MCP_SECRET`.
6. Each request to `/mcp` opens the token, gets a Google access token from Wortise's connector API (cached for its lifetime) and runs the tool.

The server keeps no database: client registrations, the sign-in state, codes and tokens are all sealed with AES-256-GCM, and the sign-in pieces expire on their own. Access tokens last one hour; Claude renews them with the refresh token. Changing `ADMOB_MCP_SECRET` signs everyone out.

## Endpoints

| Path | Purpose |
|---|---|
| `/mcp` | MCP over Streamable HTTP, stateless, with a bearer token |
| `/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server` | OAuth metadata |
| `/register`, `/authorize`, `/token` | OAuth endpoints for Claude |
| `/oauth/callback` | Return from Wortise's connector page |
| `/health` | Liveness |

## Deploy

```bash
docker build -t admob-mcp .
docker run -p 8080:8080 \
  -e ADMOB_MCP_PUBLIC_URL=https://mcp.wortise.com \
  -e ADMOB_MCP_SECRET="$(openssl rand -base64 48)" \
  admob-mcp
```

| Variable | Required | Purpose |
|---|---|---|
| `ADMOB_MCP_PUBLIC_URL` | Yes | Public HTTPS base URL. The connector URL for Claude is this plus `/mcp`. |
| `ADMOB_MCP_SECRET` | Yes | 32 or more random characters. Keep it in a secret manager. |
| `PORT` | No | Default `8080`. |
| `ADMOB_MCP_ENABLE_WRITES` | No | `1` asks for edit access at sign-in and offers the edit tools. |
| `ADMOB_MCP_CONNECTOR_URL`, `ADMOB_MCP_CONNECTOR_API_URL` | No | Point at a Wortise staging environment. |

Wortise's side must allow the deployment: the dashboard lists its origin in `VITE_CONNECTOR_CALLBACK_ORIGINS`, so the connector page agrees to hand codes to it.

Several instances can run behind a load balancer, since nothing is kept between requests. Each instance refuses a code it already redeemed; codes also expire after five minutes.

## Add it to Claude

- Claude (web, desktop, mobile): **Settings > Connectors > Add custom connector**, URL `https://mcp.wortise.com/mcp`, then **Connect**.
- Claude Code: `claude mcp add admob --transport http https://mcp.wortise.com/mcp`, then `/mcp` to sign in.
- Claude Code plugin: once the deployment is live, the plugin's `mcpServers` entry can point at it with `{ "type": "http", "url": "https://mcp.wortise.com/mcp" }` instead of `npx`.
