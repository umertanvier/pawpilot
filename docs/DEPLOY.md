# Putting PawPilot online (free test setup)

This guide puts the website and the database online on free plans, so you and a few testers can use PawPilot from any browser and from an Android phone. It takes about an hour. Nothing here costs money.

**Before you start**
- **Keys never go into the chat.** You paste them only into Supabase, Vercel, GitHub or Expo settings pages, as shown below.
- **Your approval:** this makes PawPilot reachable on the internet at a `…vercel.app` address. Only people who sign up can see anything, and every household is private. Please only do it when you're ready for that.
- **Free-plan limits worth knowing:**
  - Vercel's free **Hobby** plan is for personal, non-commercial use. It's fine for testing. Before you take paying customers, move to **Vercel Pro ($20/month)**; I'll ask you first.
  - Supabase's free plan **pauses a project after a week with no activity**. You can resume it from the dashboard with one click.
  - It also allows 500 MB of database and 1 GB of file storage.
  - Supabase's built-in email only sends to **your own team's addresses**, a few per hour. That's enough for you to test. For other testers, set up your own email sender (part 6).

The code must already be on GitHub (`umertanvier/pawpilot`).

---

## Part 1 — Create the Supabase project (database, sign-in, file storage)

1. Go to **supabase.com** → **Sign in** (use "Continue with GitHub").
2. Click **New project**.
   - **Organization:** your personal one (Free plan).
   - **Project name:** `pawpilot`
   - **Database password:** click **Generate a password**, then **copy it into your password manager**. You'll need it in Part 2.
   - **Region:** **East US (North Virginia)**. It's closest to Vercel's default servers, which makes the site faster.
   - Click **Create new project** and wait about 2 minutes.
3. Write down four values. You'll paste them in Parts 2 and 3. None of them go in the chat.
   - **Project ID** (looks like `abcdefghijklmnopqrst`): **Project Settings** (gear icon, bottom left) → **General** → **Project ID**.
   - **Project URL** (`https://abcdefghijklmnopqrst.supabase.co`): **Project Settings → Data API** (or the **Connect** button at the top) → **Project URL**.
   - **Publishable key** (`sb_publishable_…`): **Project Settings → API Keys** → **Publishable key** → copy. This one is safe in apps.
   - **Secret key** (`sb_secret_…`): same page → **Secret keys** → copy. **This one is secret.**
   - **Database connection string:**
     - Click the **Connect** button at the top of the dashboard.
     - Choose **Transaction pooler** (port **6543**) and copy the URI.
     - Replace `[YOUR-PASSWORD]` with the database password from step 2. **This is secret.**

## Part 2 — Create the database tables (one click in GitHub)

1. **Get a Supabase access token:** supabase.com → your avatar (top right) → **Account preferences** → **Access Tokens** → **Generate new token** → name it `github-deploy` → copy it.
2. **Add three secrets on GitHub:** github.com/umertanvier/pawpilot → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Add each of these:

   | Name | Value |
   |---|---|
   | `SUPABASE_ACCESS_TOKEN` | the token from step 1 |
   | `SUPABASE_PROJECT_REF` | the Project ID from Part 1 |
   | `SUPABASE_DB_PASSWORD` | the database password from Part 1 |

3. **Do a dry run:** repository → **Actions** tab → **Deploy database** (left list) → **Run workflow** → leave `check` → **Run workflow**. After about a minute, the run should go green and list about 20 migrations "to be applied".
4. **Apply the migrations:** run the same workflow again, but type `apply` in the box. Green means every table, security rule and file bucket now exists.
   - Run it again whenever I add a new migration. It only applies what's new.

## Part 3 — Put the website on Vercel

1. Go to **vercel.com** → **Sign up** → **Continue with GitHub** → choose **Hobby**.
2. **Add New… → Project** → find `pawpilot` → **Import**. If it isn't listed, click **Adjust GitHub App Permissions** and allow that repository.
3. On the setup screen:
   - **Root Directory:** click **Edit** → choose `apps/web` → **Continue**. The framework shows **Next.js** by itself; leave the build settings as they are.
   - **Environment Variables:** add these one by one (Name, then Value):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL (Part 1) |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
   | `SUPABASE_SECRET_KEY` | Secret key |
   | `DATABASE_URL` | Transaction pooler connection string (with your password) |
   | `CRON_SECRET` | a long random password you make up (at least 32 characters; a password manager can generate one). Keep a copy for Part 5. |

4. Click **Deploy**. When it finishes (about 3 minutes), you get an address like `https://pawpilot-xyz.vercel.app`.
5. **Tell the site its own address:**
   - **Project → Settings → Environment Variables** → add `APP_BASE_URL` and `NEXT_PUBLIC_APP_BASE_URL`. Set both to your address, without a trailing `/`.
   - Then go to **Deployments** → the newest one → **⋯ → Redeploy**. Every change to environment variables needs a redeploy.
6. **Check it:** open `https://YOUR-ADDRESS/api/v1/health`. You should see:
   ```json
   {"ok":true,"auth":"configured","database":"ok","schema":"ok","jobs":"configured"}
   ```
   If you see something else:
   - `database: "unreachable"`: re-check `DATABASE_URL`. It must be the *transaction pooler* string (port 6543), with your real password.
   - `schema: "outdated"`: run Part 2 step 4 again.
   - `jobs: "not_configured"`: `CRON_SECRET` is missing or shorter than 16 characters.

## Part 4 — Sign-in links point to your site

In Supabase: **Authentication → URL Configuration**.
1. **Site URL:** your Vercel address (for example `https://pawpilot-xyz.vercel.app`) → **Save**.
2. **Redirect URLs → Add URL**, three times:
   - `https://YOUR-ADDRESS/auth/confirm`
   - `https://YOUR-ADDRESS/auth/callback`
   - `pawpilot://auth/callback` (the phone app)
3. **Authentication → Sign In / Providers → Email:**
   - Make sure **Confirm email** is on.
   - Set **Minimum password length** to **10**.
   - If you're offered **Prevent use of leaked passwords**, turn it on (Pro plan only).
4. **Try it:** open your site → **Create account** with **the email you signed up to Supabase with**. You'll get a verify email, then the household setup screen.
   - Supabase's standard emails go through Supabase first. PawPilot handles that, so the links work.

## Part 5 — The once-a-minute helper (reminders, document reading, sitter visits)

PawPilot's database calls the website once a minute to send due reminders and finish background work. You only need to give it two values, stored in Supabase's encrypted **Vault**:

1. Supabase → **Integrations** (left sidebar) → **Vault** → **Secrets**.
   - If you can't find it, type "Vault" in the search box at the top of the dashboard.
   - If it says Vault needs enabling, click **Enable**.
2. **Add new secret**:
   - **Name:** `pawpilot_jobs_url`
   - **Secret:** `https://YOUR-ADDRESS/api/internal/jobs`
   - **Save**.
3. **Add new secret** again:
   - **Name:** `pawpilot_cron_secret`
   - **Secret:** the same `CRON_SECRET` value you put in Vercel.
   - **Save**.
4. **Check it:** **SQL Editor → New query** → paste `select public.pp_call_jobs();` → **Run**. You should see `called`.
   - After a minute, run this to see the latest runs, which should say `succeeded`:
     ```sql
     select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
     ```

If `pp_call_jobs()` says `skipped: vault or pg_net not available`: go to **Database → Extensions**, turn on **pg_net** and **pg_cron**, then run Part 2 step 4 again.

## Part 6 (optional) — Turn on the extras

Each one is optional. Without it, the related screen explains that the feature isn't switched on yet.

| Feature | What to do | Cost |
|---|---|---|
| **Emails to anyone** (sign-up for other testers, invitations, reminders) | Resend + a domain you own: `SERVICES_AND_COSTS.md` Step 7. Then in Supabase **Authentication → Emails → SMTP Settings → Enable custom SMTP**: host `smtp.resend.com`, port `465`, user `resend`, password = your Resend API key, sender = your address. Add `RESEND_API_KEY` and `EMAIL_FROM` to Vercel too. | Free tier; a domain is about $10–15/year |
| **PawPilot's own email design** | Only possible with custom SMTP (above), on new free projects. **Authentication → Emails → Templates** → paste each file from `supabase/templates/` into the matching template. | Free |
| **AI document reading + assistant** | `SERVICES_AND_COSTS.md` Step 4 (set the $10 hard limit first) → add `OPENAI_API_KEY` in Vercel. | Pay per use, capped by you |
| **Protection against floods of requests** | upstash.com → create a free Redis database → add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to Vercel. | Free tier |
| **Subscriptions** | `BILLING_SETUP.md`. | Store fees; see that guide |

After adding variables in Vercel, **redeploy**.

## Part 7 — The Android app on your phone (free)

1. **Expo account:** **expo.dev** → **Sign up**. Then **Projects → Create a project** → name it `pawpilot` → copy the **Project ID**. It isn't secret.
2. **The app's public settings:** on expo.dev → your project → **Environment variables** → **Add variable**. Add each one below for the **preview** environment with visibility **Plain text**:

   | Name | Value |
   |---|---|
   | `EXPO_PUBLIC_SUPABASE_URL` | Project URL |
   | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
   | `EXPO_PUBLIC_API_BASE_URL` | your Vercel address |

3. **Let GitHub start builds:**
   - expo.dev → avatar → **Account settings → Access tokens → Create token** → name it `github` → copy it.
   - On GitHub (**Settings → Secrets and variables → Actions**):
     - **New repository secret** `EXPO_TOKEN` = that token.
     - Then switch to the **Variables** tab → **New repository variable** `EAS_PROJECT_ID` = the Project ID.
4. **Build:** GitHub → **Actions → Build Android test app → Run workflow**. The GitHub part takes about 2 minutes; Expo's build then takes 10–30 minutes on the free queue. Free accounts get up to 15 Android builds a month.
5. **Install:** expo.dev → project → **Builds** → the newest one → **Install**. Open that page on your Android phone, download the `.apk`, and allow "install unknown apps" when asked.

**iPhone:** installing your own build on an iPhone needs the Apple Developer Program ($99/year). Until then, iPhone testers can use the website in Safari: **Share → Add to Home Screen** gives an app-like icon. Subscriptions and push notifications on phones need the store setup in `BILLING_SETUP.md` and Phase 9.

---

## If something goes wrong

- **The Vercel build fails:**
  - Open the failed deployment → **Build Logs**.
  - Make sure **Root Directory** is `apps/web`.
  - Send me the last 20 lines of the log. Logs don't contain your keys, but check before pasting.
- **"Sign-in isn't set up on this server yet":** the `NEXT_PUBLIC_…` variables are missing. Add them, then **redeploy**.
- **No verify email arrives:**
  - Supabase's built-in sender only mails your Supabase team's addresses, a few per hour. Use that address, or set up Part 6.
  - Look in spam.
- **A link says "That link didn't work":** links work once and expire after an hour. Request a new one from the sign-in page.
- **Nothing reminds anyone:** check Part 5 step 4. Also check `"jobs":"configured"` on the health page.
- **The project paused:** Supabase → your project → **Resume project**.
