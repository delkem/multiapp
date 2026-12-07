# Setting up the Google sign-in key

The app's "sign in with Google" step (used when you add another Google account as a
new Gmail, Calendar or Drive app) needs a Google sign-in key, an **OAuth client ID**.
The key is built into the app when GitHub builds the installers, so it has to be stored
in the repo's GitHub secrets.

The app only asks Google for your **email address and name** (basic scopes), so the key
does not need Google's app review.

Do these steps in a web browser on any computer.

## 1. Create a project

1. Go to <https://console.cloud.google.com/> and sign in with your main Google account.
2. Click the project picker at the top, then **New Project**.
3. Name it `multiapp`, click **Create**, and make sure it's selected at the top.

## 2. Turn on the People API

The app uses it to read your name and email after sign-in.

1. Left menu → **APIs & Services → Library**.
2. Search for **People API**, open it, and click **Enable**.

## 3. Set up the sign-in screen

1. Left menu → **APIs & Services → OAuth consent screen**, then **Get started**.
2. Fill in:
   - App name: `MultiApp`
   - Support email: yours
   - Audience: **External**
   - Contact email: yours
3. Accept the terms and click **Create**.
4. Go to the **Audience** page, click **Publish app**, and confirm.
   - If you leave it in "Testing", sign-ins expire every 7 days.
   - Because the app only asks for email and name, publishing needs no review from Google.

## 4. Create the key

1. Go to **Clients → Create client**.
2. Application type: **Desktop app**. Name: `multiapp desktop`.
3. Click **Create**.
4. A box shows a **Client ID** and a **Client secret**. Keep it open, or click download
   to save them.

## 5. Add the key to the GitHub repo

1. Go to <https://github.com/delkem/multiapp/settings/secrets/actions>.
2. Click **New repository secret** and add:
   - Name `GOOGLE_CLIENT_ID`, value: your Client ID
3. Click **New repository secret** again and add:
   - Name `GOOGLE_CLIENT_SECRET`, value: your Client secret

Paste each value exactly, with no space or line break before or after it. (Builds now strip
them anyway, but a stray line break made Google reject the key as "The OAuth client was
not found" in 4.0.8.)

Don't paste the ID or secret into chats, issues or files in the repo. GitHub secrets are
the only place they need to go.

## After that

Builds started on GitHub (by pushing to the `release` branch) pick up the key
automatically. Installers built before the secrets were added don't have it, so adding
a new Google account through the app's sign-in step won't work in those builds.

### Technical details

- Sign-in uses a loopback redirect (`http://127.0.0.1:42813/callback`), which
  **Desktop app** clients allow without any extra configuration.
- Scopes requested: `userinfo.email` and `userinfo.profile`
  (see `packages/app/src/user-identities/duck.ts`).
- The ID and secret are injected at build time by `packages/app/webpack.config.common.js`
  from the `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` environment variables, which the
  release workflows (`.github/workflows/release*.yml`) read from the repo secrets.

## Getting your app name shown on the sign-in screen (branding verification)

Google only shows your app name on the consent screen after it verifies your branding,
and it only accepts a home page, privacy policy and terms page on a website you have
proven you own. `github.com` and `google.com` (including Google Docs links) can't be
used, because you can't prove ownership of them.

Google does **not** accept a `github.io` address either. Even when it's verified in Search
Console, the Trust and Safety team rejects it as "a third-party hosting platform where
you can't verify that you own your subdomain". The site therefore uses a custom domain.

MultiApp's website lives in the `site/` folder of this repo. GitHub Pages publishes it to
<https://multiapp.mekled.com/>, a subdomain of `mekled.com`. The domain is registered at
NameSecure, and its DNS is hosted at Cloudflare (NameSecure's nameservers point to Cloudflare).

### 1. Turn on GitHub Pages (once)

1. Go to <https://github.com/delkem/multiapp/settings/pages>.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. The **Website** workflow (`.github/workflows/pages.yml`) publishes the site whenever
   `site/` changes on `main`. To publish right away, open the **Actions** tab, pick
   **Website**, and click **Run workflow**.

### 2. Point `multiapp.mekled.com` at GitHub Pages

DNS records go in **Cloudflare**, not NameSecure. NameSecure only holds the registration
and the nameserver setting; DNS records added there are ignored.

1. In <https://dash.cloudflare.com>, open **mekled.com → DNS → Records → Add record**:
   - Type `CNAME`, Name `multiapp`, Target `delkem.github.io`
   - Proxy status **DNS only** (grey cloud). GitHub can't issue the HTTPS certificate
     behind Cloudflare's proxy.
2. On <https://github.com/delkem/multiapp/settings/pages>, enter `multiapp.mekled.com`
   under **Custom domain**, click **Save**, and once the DNS check passes, tick
   **Enforce HTTPS**. The certificate can take up to an hour.
3. Check that `https://multiapp.mekled.com/privacy.html` loads with the padlock.

The custom domain is set in the repo's Pages settings, not with a `CNAME` file:
sites deployed by GitHub Actions ignore that file.

### 3. Verify `mekled.com` in Google Search Console

Verify the **whole domain** as a **Domain** property, signed in with the Google account
that is **Owner** of the Google Cloud project (**IAM & Admin → IAM**).

1. Go to <https://search.google.com/search-console>, open the property menu at the top left,
   and click **Add property → Add a website**.
2. Choose **Domain** (not URL prefix) and enter `mekled.com`.
3. Search Console shows a TXT record starting with `google-site-verification=`. Either let
   it add the record to Cloudflare for you, or add it yourself in Cloudflare
   (**DNS → Records → Add record**: Type `TXT`, Name `@`, Content the value).
4. Click **Verify**. If the record isn't found yet, wait a few minutes and try again.

Leave the TXT record in place: Google re-checks it from time to time.

### 4. Update Branding in Google Cloud

In Google Cloud Console → **Google Auth Platform → Branding**:

| Field | Value |
|---|---|
| App name | `MultiApp` |
| Application home page | `https://multiapp.mekled.com/` |
| Application privacy policy link | `https://multiapp.mekled.com/privacy.html` |
| Application terms of service link | `https://multiapp.mekled.com/terms.html` |
| Authorized domains | `mekled.com` only (this covers its subdomains) |

Don't upload a logo: a logo makes Google require a full app review.

Click **Save**, then go to **Verification Center** and submit for verification. In the
questionnaire, answer **No** to "personal use only", "internal use only",
"development/testing/staging only" and "Gmail SMTP plugin for WordPress".

If the Trust and Safety team emailed you about an earlier attempt, reply in that thread
to confirm what you changed. Google can take a few days to re-check.

Refreshing the Branding page does **not** re-run the check. The issues panel shows the
result of the *previous* attempt until you submit again.

### 5. Check the audience

Under **Audience**, the publishing status should be **In production**. In "Testing",
only listed test users can sign in and sign-ins expire after 7 days.

### Leftovers from the `github.io` attempt

The `delkem/delkem.github.io` repo and the `https://delkem.github.io/` and
`https://delkem.github.io/multiapp/` Search Console properties are no longer needed for
verification. They do no harm, so they can be left or removed. Old
`https://delkem.github.io/multiapp/...` links redirect to `multiapp.mekled.com`.
