# Authentication

The AdMob API only works with a Google user who can open the AdMob account. Service accounts are not supported.

## Use your own OAuth client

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

**Status: not available yet.** The sign-in is built, but ADBoard's client is not part of this version, and the command says so. Use your own client for now.

How it will work:

- Google's consent screen shows the ADBoard name.
- The login stays on your computer. ADBoard's servers never receive your token or your data.
- AdMob API quotas apply per Google Cloud project, so everyone who signs in this way shares them. Heavy users should keep their own client.
- If you have your own client saved, it stays the default. `--adboard` switches.

## Permissions

| Command | Scopes |
|---|---|
| `auth` | `admob.readonly`, `admob.report` |
| `auth --write` | The same plus `admob.monetization` |

## Files and settings

| Variable | Default | Purpose |
|---|---|---|
| `ADMOB_MCP_CONFIG_DIR` | `~/.config/admob-mcp` | Folder for the files below |
| `ADMOB_MCP_CLIENT_FILE` | `client.json` in that folder | Your OAuth client |
| `ADMOB_MCP_TOKEN_FILE` | `token.json` in that folder | Saved login |
| `ADMOB_ACCOUNT_ID` | The signed-in account | Default publisher ID, `pub-...` |
| `ADMOB_MCP_ENABLE_WRITES` | Off | Set to `1` to offer edit tools |

To use several AdMob accounts, add the server once per account with a different `ADMOB_MCP_CONFIG_DIR`.

## Sign out

Delete `token.json` and remove the app's access in your [Google Account](https://myaccount.google.com/connections).
