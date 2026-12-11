# Authentication

The AdMob API only works with a Google user who can open the AdMob account. Service accounts are not supported.

## Connect through Wortise (default)

Nothing to set up. Ask Claude to connect AdMob (the `connect_admob` tool), or run:

```bash
npx -y github:nicomoscoloni/admob-mcp auth
```

1. AdMob MCP listens on a random port of `127.0.0.1` and opens `https://dashboard.wortise.com/connector` with that address, a random `state` and a PKCE challenge.
2. You select **Continue with AdMob** and approve read-only AdMob access on Google's consent screen, which shows Wortise. This is the same Google client as Wortise's [Try Us](https://dashboard.wortise.com/try-us).
3. Google returns to the connector page, which hands the code to AdMob MCP on your computer.
4. AdMob MCP sends the code and its PKCE verifier to Wortise's API, which adds the client secret and returns the tokens. AdMob MCP saves the refresh token in `token.json`.
5. When the access token expires, AdMob MCP asks Wortise's API for a new one.

Wortise's servers see your token while they exchange it, and store nothing. Your AdMob data goes straight from Google to your computer. The code is useless without the PKCE verifier, which never leaves your computer.

`auth --write` adds the `admob.monetization` scope for the [edit tools](write-access.md).

## Use your own OAuth client

Optional. With your own client, Wortise takes no part in the sign-in.

1. Open [AdMob API](https://console.cloud.google.com/apis/library/admob.googleapis.com) in Google Cloud, choose or create a project and select **Enable**.
2. Open [OAuth clients](https://console.cloud.google.com/auth/clients). If Google asks you to set up the consent screen, choose:
   - **Internal** if your AdMob user belongs to the same Google Workspace as the project.
   - **External** otherwise. Then add your AdMob user under **Audience > Test users**.
3. Select **Create client**, choose **Desktop app** and name it.
4. Download the JSON file right away. Google may not show the secret again.
5. Sign in:

   ```bash
   npx -y github:nicomoscoloni/admob-mcp auth --client /path/to/client_secret.json
   ```

The file is copied to the config folder, so next time `auth` is enough.

**The login stops working after 7 days?** Google expires logins of external apps whose status is *Testing*. Publish the app under **Audience**, or sign in again.

**Google says the app is not verified?** That is expected with your own client. Check that the name is yours, then continue through **Advanced**.

## Sign in with ADBoard

[ADBoard](https://apps.apple.com/us/app/adboard-adsense-admob-app/id1536323593) is Wortise's iOS app for AdMob and AdSense earnings. This option uses its OAuth client, so you do not create one:

```bash
npx -y github:nicomoscoloni/admob-mcp auth --adboard
```

**Status: not available yet.** The sign-in is built, but ADBoard's client is not part of this version, and the command says so. Use the Wortise connector or your own client.

How it will work:

- Google's consent screen shows the ADBoard name.
- The login stays on your computer. ADBoard's servers never receive your token or your data.
- AdMob API quotas apply per Google Cloud project, so everyone who signs in this way shares them. Heavy users should keep their own client.
- It is never the default: pass `--adboard`.

## Permissions

| Command | Scopes |
|---|---|
| `auth` (Wortise connector) | `admob.readonly`, which covers the reports too |
| `auth --client` or `--adboard` | `admob.readonly`, `admob.report` |
| `auth --write` | The same plus `admob.monetization` |

## Files and settings

| Variable | Default | Purpose |
|---|---|---|
| `ADMOB_MCP_CONFIG_DIR` | `~/.config/admob-mcp` | Folder for the files below |
| `ADMOB_MCP_CLIENT_FILE` | `client.json` in that folder | Your OAuth client |
| `ADMOB_MCP_TOKEN_FILE` | `token.json` in that folder | Saved login |
| `ADMOB_ACCOUNT_ID` | The signed-in account | Default publisher ID, `pub-...` |
| `ADMOB_MCP_ENABLE_WRITES` | Off | Set to `1` to offer edit tools |
| `ADMOB_MCP_CONNECTOR_URL` | `https://dashboard.wortise.com/connector` | Wortise connector page |
| `ADMOB_MCP_CONNECTOR_API_URL` | `https://api.pub.wortise.com/api/connector` | Wortise connector API |

To use several AdMob accounts, add the server once per account with a different `ADMOB_MCP_CONFIG_DIR`.

## Sign out

Delete `token.json` and remove the app's access in your [Google Account](https://myaccount.google.com/connections).
