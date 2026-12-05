# Bentig CourtReserve

A responsive public court reservation portal and protected administrator system for the Barangay Bentig covered court.

## Supabase setup

1. Create a Supabase project.
2. Open Supabase SQL Editor and run `supabase/schema.sql`.
   Rerun the complete schema after changes so the functions (including public request-status lookup) and API cache are refreshed.
3. In **Authentication > Providers**, enable Email/Password.
4. Create administrator accounts in Supabase Authentication. Because public signup is disabled by default, ordinary visitors cannot create admin accounts.
5. After creating an administrator Auth account, set the matching profile row to `admin`:
   ```sql
   update public.profiles
   set role = 'admin', full_name = 'Authorized Administrator'
   where email = 'administrator@example.gov.ph';
   ```
6. In `js/supabase.js`, replace:
   - `YOUR_SUPABASE_PROJECT_URL` with the project URL.
   - `YOUR_SUPABASE_ANON_KEY` with the public anon/publishable key.
   Never put the service-role key in this file.

## Email setup

1. Create a Resend account and verify a sending domain or use your approved Resend sender.
2. Deploy the Edge Function:
   ```bash
   supabase functions deploy send-reservation-email --no-verify-jwt
   ```
   `--no-verify-jwt` is used only so public submission notifications can reach the function; the function itself authenticates administrator actions and verifies submitted reservations through their reference number.
   Redeploy this function whenever its code changes.
3. Set Edge Function secrets:
   ```bash
   supabase secrets set RESEND_API_KEY=YOUR_RESEND_API_KEY
   supabase secrets set RESEND_FROM_EMAIL="Barangay Bentig <noreply@your-verified-domain.example>"
   ```
   Supabase automatically provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions.

## Run locally

Use a static server rather than opening files directly:

```powershell
py -m http.server 8080
```

Then open `http://localhost:8080`.

## Deploy to GitHub Pages

1. Commit and push this folder to GitHub.
2. In repository Settings > Pages, select the branch and root folder.
3. Keep `js/supabase.js` as public configuration with only the anon key.
4. Configure the Supabase URL in Authentication > URL Configuration with the GitHub Pages origin.
5. Add that origin to Supabase Authentication redirect URLs.

## Security notes

- Private requester records are protected by RLS.
- Public reservation submission and availability use database RPC functions.
- Requesters can check status at `status.html` using their reference number. New references use a longer random token protected by a database uniqueness constraint. Older short references remain usable for status lookup but do not expose the requester’s name.
- Conflict checks use an advisory transaction lock and database overlap checks.
- Only profiles with the `admin` role can execute administrator RPC functions.
- Administrators can add and remove unavailable periods from Facility Settings.
- Create administrator accounts only through Supabase's dashboard or an authorized invitation process.
- No actual credentials are included in this project.
