# Deploying Scoreboard from GitHub

The code lives on GitHub, and everything deploys from it automatically:

- **Vercel** hosts the website. Every push to `main` redeploys it; every pull request gets a preview link.
- **Supabase** hosts the database and sign-in. A GitHub Action applies database changes when files in `supabase/migrations` change.
- **GitHub Actions** runs lint, type checks, unit tests, a production build and the database tests on every push.

The free tiers of Vercel (Hobby) and Supabase cover a house of five to ten people. Setup takes about 20 minutes and only happens once.

## 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) with your GitHub account → **New project**. Name it `scoreboard`, choose a strong database password (save it in a password manager), and pick the region nearest you.
2. **Authentication → Sign In / Providers**: keep Email on. Turn **off** "Allow new users to sign up".
3. **Optional — Authentication → Email Templates**: the default templates work as they are. If you prefer links verified on the server, change the link in these templates (keep the rest of the text):
   - Invite user: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
   - Magic Link: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink`
   - Reset Password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
4. Click **Connect** (top of the dashboard) → **Connection string** → **Session pooler**, and copy the URI. Replace `[YOUR-PASSWORD]` with your database password. This is the `SUPABASE_DB_URL`.
5. **Project Settings → API**: note the Project URL, the `anon` key and the `service_role` key.

## 2. Let GitHub set up the database

1. In this repository on GitHub: **Settings → Environments → New environment** → name it `production`.
2. In that environment, **Add environment secret**: name `SUPABASE_DB_URL`, value from step 1.4.
3. **Actions → Deploy database → Run workflow** (branch `main`). When it turns green, every table, security rule and the game definitions are in place. From now on it runs by itself whenever a migration changes.

Do not also run the migration files by hand in the SQL editor; let the workflow track them.

## 3. Connect Vercel

1. Sign in at [vercel.com](https://vercel.com) with your GitHub account → **Add New → Project** → import `scoreboard`.
2. Before deploying, open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase `anon` key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key (secret; Vercel keeps it server-side) |
   | `NEXT_PUBLIC_SITE_URL` | Leave as `https://scoreboard.vercel.app` for now; update after step 3.4 |

3. **Deploy.**
4. Copy your site address (e.g. `https://scoreboard-xyz.vercel.app`, or add your own domain under **Settings → Domains**). Set `NEXT_PUBLIC_SITE_URL` to it and redeploy (**Deployments → … → Redeploy**).
5. Back in Supabase: **Authentication → URL Configuration** → Site URL = your address; add `https://<your address>/**` under Redirect URLs.

## 4. Create your administrator account

1. Supabase → **Authentication → Users → Add user → Create new user**: your email and a password, tick *Auto Confirm User*.
2. Supabase → **SQL Editor** → run:
   ```sql
   select public.bootstrap_admin('you@example.com', 'Your Name');
   ```
3. Visit `https://<your address>/admin/login` and sign in.
4. **Administration → Players** → invite your roommates. **Administration → Games → Trackmania** → add tracks. **Administration → Seasons** → create the current season.

## Everyday use

- Change code, push to `main` (or merge a pull request) → Vercel redeploys within a minute or two.
- Pull requests show a CI result and a Vercel preview link before merging.
- Database changes go in a new file in `supabase/migrations/`; merging it runs **Deploy database**.
- Back up regularly: **Administration → Data → Complete data (JSON)**.

## Costs

Everything above fits in free tiers for a house. Two things to know:

- A free Supabase project pauses after about a week with no activity; opening the site wakes it (the first load is slow). Supabase's paid plan removes pausing and adds daily backups if you want that.
- Vercel's Hobby plan is for personal, non-commercial use, which this is.
