# Hosted connector

`admob-mcp serve` runs AdMob MCP as a remote MCP server, so Claude on the web, desktop and mobile can use it as a custom connector, with a **Connect** button and nothing installed.

## How the sign-in works

1. Claude registers itself (dynamic client registration) and opens `/authorize`.
2. The server sends the user to Wortise's connector page, `https://pub.wortise.com/connector`, with its own PKCE challenge and a sealed `state`.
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

## Deploy on Cloud Run (Wortise)

From [Cloud Shell](https://shell.cloud.google.com) in Wortise's Google Cloud project, once:

```bash
git clone https://github.com/nicomoscoloni/admob-mcp && cd admob-mcp
gcloud config set project PROJECT_ID   # Wortise's project: `gcloud projects list`
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com
REGION=us-central1

# Key that seals the tokens Claude keeps. Changing it later signs everyone out.
openssl rand -base64 48 | gcloud secrets create admob-mcp-secret --data-file=-

# Let Cloud Run's default service account read it.
PROJECT_NUMBER=$(gcloud projects describe "$(gcloud config get-value project)" --format='value(projectNumber)')
gcloud secrets add-iam-policy-binding admob-mcp-secret \
  --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --role=roles/secretmanager.secretAccessor

gcloud run deploy admob-mcp --source . --region "$REGION" --allow-unauthenticated \
  --set-env-vars ADMOB_MCP_PUBLIC_URL=https://mcp.pub.wortise.com \
  --set-secrets ADMOB_MCP_SECRET=admob-mcp-secret:latest

gcloud beta run domain-mappings create --service admob-mcp --domain mcp.pub.wortise.com --region "$REGION"
```

Create the DNS record that the domain mapping prints (or put the service behind the load balancer Wortise already uses). To update, run the `gcloud run deploy` line again from a fresh checkout.

Then, on Wortise's side, set `VITE_CONNECTOR_CALLBACK_ORIGINS=https://mcp.pub.wortise.com` in the dashboard (Vercel) and redeploy it, so the connector page agrees to hand codes to this service.

| Variable | Required | Purpose |
|---|---|---|
| `ADMOB_MCP_PUBLIC_URL` | Yes | Public HTTPS base URL. The connector URL for Claude is this plus `/mcp`. |
| `ADMOB_MCP_SECRET` | Yes | 32 or more random characters, from Secret Manager. |
| `PORT` | No | Set by Cloud Run. Default `8080`. |
| `ADMOB_MCP_ENABLE_WRITES` | No | `1` asks for edit access at sign-in and offers the edit tools. |
| `ADMOB_MCP_CONNECTOR_URL`, `ADMOB_MCP_CONNECTOR_API_URL` | No | Point at a Wortise staging environment. |

Several instances can run at once, since nothing is kept between requests. Each instance refuses a code it already redeemed; codes also expire after five minutes.

Anywhere else, the Dockerfile works the same: `docker run -p 8080:8080 -e ADMOB_MCP_PUBLIC_URL=... -e ADMOB_MCP_SECRET=... <image>`.

## Add it to Claude

- Claude (web, desktop, mobile): **Settings > Connectors > Add custom connector**, URL `https://mcp.pub.wortise.com/mcp`, then **Connect**.
- Claude Code: `claude mcp add admob --transport http https://mcp.pub.wortise.com/mcp`, then `/mcp` to sign in.
- Claude Code plugin: its `mcpServers` entry points at `https://mcp.pub.wortise.com/mcp`, so installing the plugin is enough.
