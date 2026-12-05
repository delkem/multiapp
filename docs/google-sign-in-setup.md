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

MultiApp's website lives in the `site/` folder of this repo and is published with
GitHub Pages to <https://delkem.github.io/multiapp/>.

### 1. Turn on GitHub Pages (once)

1. Go to <https://github.com/delkem/multiapp/settings/pages>.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. The **Website** workflow (`.github/workflows/pages.yml`) publishes the site whenever
   `site/` changes on `main`. To publish right away, open the **Actions** tab, pick
   **Website**, and click **Run workflow**.

### 2. Prove you own `delkem.github.io` in Google Search Console

Google's branding check asks whether you own the whole site, `https://delkem.github.io/`,
not just the `/multiapp/` folder. Verifying `https://delkem.github.io/multiapp/` alone is
**not** enough: Google answers "The website of your home page URL ... is not registered to
you". To verify the whole site, the verification file has to be served from its root,
which on GitHub Pages means a separate repo named after the site.

1. Create a **public** repo named exactly `delkem.github.io`
   (<https://github.com/new>, tick "Add a README" so it isn't empty).
2. In that repo, go to **Settings → Pages** and set **Source** to **Deploy from a branch**,
   branch `main`, folder `/ (root)`.
3. Go to <https://search.google.com/search-console>, add a property, choose **URL prefix**
   and enter `https://delkem.github.io/` (nothing after the slash).
4. Choose the **HTML file** method and download the file (named like `google1234abcd.html`).
5. Upload that file, unchanged, to the root of the `delkem.github.io` repo
   (**Add file → Upload files**) and commit.
6. After a minute or two, check that `https://delkem.github.io/<file name>` loads, then
   click **Verify** in Search Console.

MultiApp's own pages stay in this repo's `site/` folder and keep their
`https://delkem.github.io/multiapp/...` addresses. The `delkem.github.io` repo only holds
the verification file (and a README).

### 3. Update Branding in Google Cloud

In Google Cloud Console → **Google Auth Platform → Branding**:

| Field | Value |
|---|---|
| App name | `MultiApp` |
| Application home page | `https://delkem.github.io/multiapp/` |
| Application privacy policy link | `https://delkem.github.io/multiapp/privacy.html` |
| Application terms of service link | `https://delkem.github.io/multiapp/terms.html` |
| Authorized domains | `delkem.github.io` only (remove `github.com` and `google.com`) |

Don't upload a logo: a logo makes Google require a full app review.

Save, then **wait 24 hours after verifying in Search Console** before re-submitting.
Google checks ownership against its own records, which take about a day to update; a
re-submission sent sooner fails with "is not registered to you" even when everything is
set up correctly.

After 24 hours, click **View issues → I have fixed the issues → Proceed**. Google can take
a few more days to re-check.

Refreshing the Branding page does **not** re-run the check. The "Branding verification
issues" panel shows the result of the *previous* attempt ("Issues found from the previous
verification attempt") and keeps showing it until you re-submit with **I have fixed the
issues → Proceed**.

If a re-submission still fails with "is not registered to you":

- In Search Console, make sure the property `https://delkem.github.io/` (with nothing after
  the slash) is listed and that you are a **Verified owner** of it, not just a user.
  `https://delkem.github.io/multiapp/` alone is not enough.
- Make sure the Google account that verified it in Search Console is an **Owner** of the
  Google Cloud project (**IAM & Admin → IAM**). Google matches ownership by account.
- Don't delete `google….html` from the `delkem.github.io` repo: Google checks it again
  from time to time, and you lose ownership if it's gone.
- If all of that is right and it still fails, choose **I believe the issues found are
  incorrect** to request a manual review, and say that `https://delkem.github.io/` is
  verified in Search Console under the project owner's account.

### 4. Check the audience

Under **Audience**, the publishing status should be **In production**. In "Testing",
only listed test users can sign in and sign-ins expire after 7 days.

> Note: Google's acceptance of `github.io` addresses for branding verification varies.
> If verification is refused because the domain isn't yours, the dependable fix is a
> custom domain (for example `multiapp.app`) pointed at GitHub Pages and verified in
> Search Console as a **Domain** property.
