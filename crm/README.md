# Grow Wings CRM: setup guide

The CRM keeps everything in one Google Sheet. A small Google Apps Script program, attached to that
Sheet, shows the CRM as a web page and receives enquiries from the website's contact form.

You need about 20 minutes and a Google account. A Google Workspace account (an `@growwings.in`
Gmail) is better than a personal Gmail. Personal accounts can send only about 100 emails a day;
Workspace accounts can send about 1,500.

**The four files you'll paste are in this folder:** `Code.gs`, `Index.html`, `appsscript.json`.
Open each one in VS Code, press **Ctrl+A** (select all), then **Ctrl+C** (copy).

---

## Step 1: Create the Sheet and paste the code

1. Go to **sheets.new** in your browser. A blank Google Sheet opens.
2. Click **Untitled spreadsheet** at the top left and name it **Grow Wings CRM**.
3. In the menu, click **Extensions → Apps Script**. A new tab opens with a code editor.
4. Click **Untitled project** at the top and rename it **Grow Wings CRM**.
5. **Code.gs:** the editor already has a file called `Code.gs` with a few lines in it.
   Click inside it, press **Ctrl+A**, then paste (**Ctrl+V**) the contents of `crm/Code.gs`.
6. **Index:** next to **Files** on the left, click the **+** and choose **HTML**.
   Type the name **`Index`** exactly: capital I, and no `.html` (Google adds that itself).
   Press Enter, select everything in the new file, and paste the contents of `crm/Index.html`.
   > The name matters. If it is anything other than `Index`, the CRM page will not load.
7. **appsscript.json:** click the **gear icon** (Project Settings) on the far left. Tick
   **Show "appsscript.json" manifest file in editor**. Click the **< >** icon (Editor) to go back.
   Open `appsscript.json`, select everything, and paste the contents of `crm/appsscript.json`.
8. Press **Ctrl+S** to save. Wait for "Saving…" to disappear.

## Step 2: Run "Set up / repair" and note the founder login

1. Go back to the Sheet's tab and **reload the page** (F5).
2. After a few seconds a new menu, **Grow Wings CRM**, appears to the right of **Help**.
3. Click **Grow Wings CRM → Set up / repair**.
4. Google asks for permission the first time:
   - Click **Continue**, then choose your Google account.
   - You will see "Google hasn't verified this app". This is normal for your own scripts.
     Click **Advanced**, then **Go to Grow Wings CRM (unsafe)**, then **Allow**.
5. If nothing else happens after allowing, click **Grow Wings CRM → Set up / repair** again.
6. A box shows **your founder login: your email and a temporary password.**
   **Write the password down now.** It is shown only once.
   (Lost it? Use **Grow Wings CRM → Reset founder password**.)

The Sheet now has eight tabs: **Users, Leads, Tasks, Activity, Settings, Projects, PTasks, Sessions**. Don't rename them or
their column headings. You can read them any time, but make changes in the CRM, not in the Sheet.

## Step 3: Deploy the CRM as a web app

1. Go to the Apps Script tab. Click the blue **Deploy** button (top right) → **New deployment**.
2. Next to "Select type", click the **gear icon** → **Web app**.
3. Fill in:
   - **Description:** `CRM`
   - **Execute as:** **Me** (your email)
   - **Who has access:** **Anyone**
     (this lets the website send enquiries in; the CRM itself still needs a login)
4. Click **Deploy**. If Google asks for permission again, allow it the same way as before.
5. Copy the **Web app URL**. It starts with `https://script.google.com/macros/s/` and ends in
   **`/exec`**. This is your **CRM link**.

## Step 4: Sign in, then save the link in Settings and on the website

1. Open the CRM link. Sign in with your email and the temporary password, then choose your own
   password (at least 8 characters).
2. In the CRM, go to **Settings**:
   - Paste the CRM link into **CRM link** (emails use it for their "Open the CRM" button).
   - Check who gets **new website lead**, **late-reply alert** and **daily task** emails.
     Type an address and press Enter; click × to remove one.
   - Set the **response time** (how many minutes a website lead may wait for a first reply).
   - Click **Save settings**.
3. Go to **Team → + Add person** for each colleague. Each gets a temporary password to send them.
   - **Founder:** everything, including Settings, Team, jumping stages and deleting leads.
   - **Team:** works all leads; moves them one stage at a time.
   - **Partner:** (e.g. a college TPO) sees only leads they are attached to, and can add notes.
     Attach a partner to a lead from the lead's **Contact & details → Edit**.
4. **Connect the website form.** Choose one:
   - **Easiest:** send the CRM link to whoever looks after the website code, and they add it.
   - **In Vercel yourself:** open the project on vercel.com → **Settings → Environment Variables**
     → add **Name** `CRM_URL`, **Value** your CRM link → **Save**. Then open **Deployments**,
     click **⋯** on the latest one → **Redeploy**.

   Once that's live, the contact form sends enquiries straight into the CRM, and
   **growwings.in/crm** becomes a short link to the CRM.

## Step 5: Send a test lead

1. Open the website's **Contact** page. Pick an option, fill in your name and email, wait a few
   seconds, and click **Send it**.
2. Within a few seconds the enquiry shows in the CRM's **Email** column with a **Reply now** tag,
   and the new-lead email arrives.
3. If you don't reply within the response time, the late-reply alert email arrives (the check
   runs every 15 minutes).

> The form quietly ignores spam: hidden trap fields, posts sent in under 3 seconds, posts with
> no valid option picked, and more than 5 posts from one email (or 40 in total) per 10 minutes.
> So when testing, wait a few seconds before you press Send, and don't send dozens in a row.

## Updating the CRM later (keeps the same link)

1. Paste the new `Code.gs` and/or `Index.html` into the Apps Script editor and press **Ctrl+S**.
2. Click **Deploy → Manage deployments**.
3. Click the **pencil icon** (Edit) on your deployment.
4. Under **Version**, choose **New version**. Click **Deploy**.

Don't use **Deploy → New deployment** for updates: that creates a *new* link, and the website
and emails would keep using the old one.

If you changed the stages or the Sheet layout, also run **Grow Wings CRM → Set up / repair** once.
It is always safe to run again: it only adds what is missing.

## Changing the stages

The six stages, their names, the task each one creates and its fields are defined at the top of
`Code.gs` under **"1. PIPELINE SET-UP"**. You can rename a stage's `label` freely. Don't change a
stage's `id` once leads use it. The follow-up gaps (1, 2 and 3 days) are in
`FOLLOW_UP_GAPS_DAYS`. The OPTIC discovery questions are in `OPTIC`.

## How the pipeline works

- **Six stages:** Email → Call → Discovery → Proposal → Negotiation → MOU & Onboarding → **Signed**.
- **Every stage** gets an initial outreach and up to three follow-ups. Press **Log follow-up**
  after each attempt. The next follow-up task is created automatically, 1, 2 and 3 days later.
- **Ping later** parks a lead until a revisit date. On that date it returns to the stage it came
  from, with a fresh follow-up count and a task for its owner.
- **Lost** leads keep their reason and sit in the **Lost** tab of Leads. **Revive** puts one back.
- **Discovery** opens the full **OPTIC** page. "Mark discovery done" needs every section
  (Outcome, Participants, Time, Infrastructure, Cost) to have at least one answer.
- Every stage change closes the lead's open tasks, creates the next one and writes to the log.

## Projects (after a deal is signed)

- Clicking **Signed → Project** on a lead in **MOU & Onboarding** signs it and opens its new project straight away.
  The project carries over the client, contact, deal value and owner, and starts with the standard checklist:
  **14 Design, 12 Readiness and 7 Close tasks**. Design and Readiness tasks get due dates one after another from
  today; Close tasks are dated after the last session once the schedule is imported.
- Leads signed before Projects existed show a **Create project** button.
- A project has four stages: **1 Design, 2 Readiness, 3 Sessions & attendance, 4 Close**.
  Click the circle to tick a task; click the task to change anything (status, owner, dates, priority, depends on,
  link, comment). A task that depends on an unfinished one shows **Blocked** and can't be ticked yet.
- **Schedule:** in Sessions & attendance, click **Download template**, fill it in (tab **Schedule**; columns
  Date, Batch, Module, Topic, Mode, Trainer(s), Hours; one row per day per batch; **Break** in Module for a gap),
  then **Import schedule**. Re-importing keeps attendance already entered.
- **Attendance** is entered once per day, per batch, like `24/25`. A missing entry after the session day shows as late.
- **Import tasks (CSV)** offers to download the current list first (your backup, and the easiest way to edit in
  Excel), then replaces all of the project's tasks with the file.
- The **Projects** page opens on what's **Late** and **Due this week** (yours first), then a card per project with
  its Design and Delivery progress. The 9am email includes late project tasks and missing attendance.
- To change the starting checklist for new projects, edit `PROJECT_CHECKLIST` near the top of `Code.gs`.
- Partners don't see Projects. Only founders can delete a project; anyone else can mark it complete.

**Updating from the version without Projects:** paste the new `Code.gs` and `Index.html`, run
**Grow Wings CRM → Set up / repair** once (it adds the three new tabs), then deploy a **New version**.

## Sheet menu

- **Set up / repair:** creates missing tabs, columns and settings, the first founder login, and
  the timers (late-reply check every 15 minutes; task email daily at 9am). Safe to re-run.
- **Show CRM link:** shows the saved CRM link and which Sheet the CRM is reading.
- **Reset founder password:** gives you a new temporary password and signs out old sessions.

## If something goes wrong

| What you see | What to do |
|---|---|
| CRM page says "Script function not found: doGet" or is blank | Check the HTML file is named exactly `Index`, then update the deployment (New version). |
| "The CRM is not linked to its Sheet yet" | Open the Sheet and run **Set up / repair**. |
| Website enquiries don't arrive | Check **Who has access** is **Anyone** (Deploy → Manage deployments → pencil), and that the website has the `/exec` link. |
| Emails link to an old address | Paste the current link into **Settings → CRM link**. |
| Locked out after wrong passwords | Wait 15 minutes, or a founder resets your password in **Team**. |
| Founder forgot password | In the Sheet: **Grow Wings CRM → Reset founder password**. |
| Numbers or dates look odd in the Sheet | Run **Set up / repair**; it sets every tab to plain text. |

Backups: Google Sheets keeps history under **File → Version history**. For an extra copy,
use **File → Make a copy** now and then.

---

## For developers

- `Code.gs` is the backend; `Index.html` is the whole app (one file, no build step).
- Tests: `node crm/test/backend.test.mjs` runs `Code.gs` against an in-memory fake Sheet
  (`crm/test/fake-gas.js`).
- Preview with sample data, no Google needed: `node crm/preview/build.mjs --serve`, then open
  `http://localhost:5180/Index.html?as=founder` (or `as=team`, `as=partner`; add `&theme=dark`,
  `&view=pipeline`, `&lead=GW-1011`, `&optic=GW-1007`).
- Website wiring: `CRM_URL` in `build/build.mjs` (or the `CRM_URL` environment variable) feeds the
  contact form (`design/pages/Contact.dc.html`) and the `/crm` redirect page.
