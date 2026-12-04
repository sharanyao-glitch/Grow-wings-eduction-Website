# Moving the CRM to another Google account

Use this when the CRM should belong to a different Google account. For example, it was set up on a
personal Gmail and should now live on a Grow Wings Workspace account, or the person who set it up
is leaving.

The CRM runs as whoever deployed it: that account owns the Sheet, sends the emails and runs the
timers. Moving it means making a copy under the new account and switching the link over.
Leads, tasks, notes, settings and everyone's logins all come across in the copy.

**Before you start:** pick a quiet time. Enquiries sent between steps 3 and 5 still reach the old
copy; step 7 shows how to bring them across.

## 1. Share the Sheet with the new account (old account)

1. Open the CRM Sheet while signed in as the **old** account.
2. Click **Share**, add the **new** account's email, set it to **Editor**, and click **Send**.

## 2. Make a copy (new account)

1. Sign in to Google as the **new** account and open the Sheet from the share email.
2. Click **File → Make a copy**. Name it **Grow Wings CRM**, pick a folder, click **Make a copy**.
   The code comes with the copy automatically.
3. The copy opens. Reload the page (F5) and wait for the **Grow Wings CRM** menu.
   Opening the copy points the CRM at this new Sheet.

## 3. Set up the copy (new account)

1. Click **Grow Wings CRM → Set up / repair** and allow the permissions
   (**Advanced → Go to Grow Wings CRM (unsafe) → Allow**). Run it again if it stops after allowing.
2. This turns on the timers under the new account. Existing logins are kept, so no new password is
   shown. If the new owner isn't a founder in the CRM yet, see step 6.

## 4. Deploy the copy (new account)

1. **Extensions → Apps Script**, then **Deploy → New deployment → gear → Web app**.
2. **Execute as: Me**, **Who has access: Anyone**, click **Deploy**, allow permissions.
3. Copy the new **Web app URL** (ends in `/exec`). This is the **new CRM link**.

## 5. Switch everything to the new link

1. Open the new link and sign in (same email and password as before).
2. **Settings → CRM link:** paste the new link, click **Save settings**.
3. **Website:** update `CRM_URL` in Vercel (**Settings → Environment Variables**, edit the
   value, then **Deployments → ⋯ → Redeploy**), or send the new link to whoever looks after the
   website code.
4. Tell the team the new link, or have them use **growwings.in/crm**, which follows the website.

## 6. Make the new owner a founder (if needed)

In the CRM, a founder goes to **Team → + Add person**, adds the new account's email with the role
**Founder**, and sends them the temporary password.
Or, signed in to the Sheet as the new account: **Grow Wings CRM → Reset founder password** gives
a new temporary password for the founder login with the new account's email, or, if there is
none, for the first founder login in the **Users** tab.

## 7. Switch off the old copy (old account)

1. Open the **old** Sheet → **Extensions → Apps Script**.
2. Click **Deploy → Manage deployments**, select the deployment, and click **Archive**.
   The old link stops working.
3. Click the **clock icon** (Triggers) on the left. Delete both triggers (`timerTick` and
   `dailyDigest`), so the old copy stops sending emails.
4. Check the old Sheet's **Leads** tab for anything that came in after the copy (compare the
   last lead number) and re-enter it in the new CRM.
5. Keep the old Sheet as a backup for a while, or delete it once you're sure.

## Things to know

- **Emails** now come from the new account, so its daily limit applies (about 1,500/day on
  Workspace, about 100/day on personal Gmail).
- **"Transfer ownership"** in Share settings is not enough on its own: the timers and the web app
  would keep running as the old account. Use the copy method above.
- **Lead numbers** continue from the highest number in the copied Sheet, so they don't restart.
