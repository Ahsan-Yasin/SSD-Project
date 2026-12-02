# StaffHub – Live Demo Script (10 minutes total, with slides)

Live site: **https://ssd-sable.vercel.app**  (backup: local `npm start` -> http://127.0.0.1:3000)

| Role | Email | Password |
|---|---|---|
| HR | hr@staffhub.example | StaffHubAdmin!2026 |
| Employee 1 | samira.malik@staffhub.example | StaffHubUser!2026 |
| Employee 2 | bilal.ahmed@staffhub.example | StaffHubUser!2026 |

## Before you walk in (do this 20+ minutes before)

1. Open https://ssd-sable.vercel.app/api/health once – it "wakes up" the serverless function. You should see `{"status":"ok","database":"connected"}`.
2. **Login budget:** the server allows only **10 failed login attempts per IP per 15 minutes** (successful logins do not count). Normal demo logins are safe, but avoid typing wrong passwords repeatedly while rehearsing. Never run the script with `-IncludeBruteForce` before presenting – it deliberately triggers the lockout. Run the script earlier and save the output with `-OutFile` to show as evidence.
3. Use **two browser windows**: a normal window (Samira / HR) and a **Private/Incognito** window (Bilal). Cookies are separate, so you can be two users at once.
4. Prepare the fake PDF on the Desktop (PowerShell):
   ```powershell
   Set-Content -Path "$env:USERPROFILE\Desktop\evil.pdf" -Value "<script>alert('owned')</script> this is really a text file"
   ```
   Also keep one small real PDF on the Desktop (any PDF under 2 MB), e.g. `leave-note.pdf`.
5. Have the slides open; zoom the browser to 125% so the class can read it. Open DevTools -> Network tab ready (F12) – status codes are your proof.
6. Note: the live database is in serverless `/tmp`, so it **resets to the demo data** after a cold start. That is normal – say so if asked.

## Timeline (who does what)

| Time | Who | What |
|---|---|---|
| 0:00–1:00 | [decide who presents] | Slides: overview + architecture (max 1 minute!) |
| 1:00–3:00 | [decide who presents] | Slides: security implementation (auth, RBAC, validation, SQLi/XSS, files, secrets) |
| 3:00–7:00 | both (see steps) | **LIVE security tests** (below) |
| 7:00–8:00 | [decide who presents] | Slides: weaknesses -> fixes -> retest |
| 8:00–9:30 | Taneer then Ahsan | Individual modules (45 s each, live) |
| 9:30–10:00 | both | Wrap-up + questions |

## LIVE part, click by click (3:00 – 7:00)

### Step 1 – Access without login (SEC-01) – 30 s
- Normal window, not logged in. Type in the address bar: `https://ssd-sable.vercel.app/portal.html`
- **Audience sees:** the server redirects (HTTP 302) straight to the login page - the protected page is never sent. (The API, e.g. `/api/me`, returns `{"error":"Authentication required."}` with HTTP 401.)
- **Say:** "The server itself checks the session before sending the page. It is not just a JavaScript redirect – you cannot skip it."

### Step 2 – Wrong password + SQL injection login (SEC-07, SEC-09) – 40 s   [logins 1–2]
- Go to `https://ssd-sable.vercel.app/login.html`
- Email `samira.malik@staffhub.example`, password `wrong` -> **Sign in**.
  **Sees:** "Invalid email or password." **Say:** "Same generic message for wrong email or wrong password, so attackers can't find valid accounts."
- Email `' OR '1'='1' --`, password `' OR '1'='1' --` -> Sign in. (If the browser blocks the email format, use the email `hr@staffhub.example` and put `' OR '1'='1' --` only in the password.)
  **Sees:** "Invalid email or password." – no login.
  **Say:** "We use prepared statements with `?` placeholders. The input is treated as data, never as SQL. Passwords are checked with bcrypt, so SQL tricks can't skip the check."

### Step 3 – Log in as Samira + stored XSS (SEC-11) – 40 s   [login 3]
- Log in as **samira.malik@staffhub.example / StaffHubUser!2026** -> portal opens.
- In **Request Leave**: type Casual, start/end = any future date, reason: `<img src=x onerror=alert(1)>` -> Submit.
- **Sees:** the history shows the text `<img src=x onerror=alert(1)>` literally. **No alert pops up.**
- **Say:** "The server stores it as plain text, the page writes it with `textContent`, not `innerHTML`, and our Content-Security-Policy only allows scripts from our own site. Three layers."

### Step 4 – Fake PDF upload (SEC-12) – 40 s
- On the same leave form (new request, future date), choose **Supporting document** -> pick `evil.pdf` (the renamed text file) -> Submit.
- **Sees:** the leave saves but the upload is refused: "Only PDF, PNG or JPEG files are allowed." (HTTP 415 in the Network tab).
- Then make one more request with the **real** small PDF -> history shows a download link.
- **Say:** "We don't trust the file name or the browser's file type. The server reads the first bytes – the magic bytes. A real PDF starts with `%PDF-`. Files are max 2 MB, saved with a random name outside the website folder, and only the owner can download them."

### Step 5 – Unauthorised role (SEC-03) – 30 s
- Still as Samira, type `https://ssd-sable.vercel.app/add-employee.html`
- **Sees:** the server redirects her back to her portal (HTTP 302) - the HR page is never sent. The HR-only API `POST /api/employees` returns 403 `{"error":"You do not have permission to perform this operation."}`.
- **Say:** "Samira is an Employee. Only HR or Admin can add employees – checked on the server by `requireRole`."

### Step 6 – Another user's data (SEC-04 / SEC-14) – 60 s   [login 4]
- In Samira's window, open DevTools -> Network, click the leave request row's request (or just read the id in the `leave-requests` response), e.g. id **7**.
- In the **Private window** log in as **bilal.ahmed@staffhub.example / StaffHubUser!2026**.
- In Bilal's window address bar: `https://ssd-sable.vercel.app/api/leave-requests/7/attachment`
- **Sees:** `{"error":"Attachment not found."}` (404). Bilal's own leave history does not show Samira's requests.
- **Say:** "Every query includes `user_id = the logged-in user`. We return 404, not 403, so Bilal cannot even learn that request 7 exists."
- (Optional) In Samira's window click the download link -> her file downloads fine.

### Step 7 – Script for the rest (optional, only if login budget allows) – 30 s
- If you did **not** run it in the last 15 minutes, you may run it; otherwise show the saved output file:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\Deliverables\prep\live-security-tests.ps1
  ```
- **Say:** "This runs all 18 test IDs over HTTP – tampered JWT 401, oversized upload 413, bad Origin 403, and so on. Expected and actual are printed side by side."

## Individual module part (8:00 – 9:30)   [login 5]

**Taneer – Add Employee Record (45 s)**
- Log in as **hr@staffhub.example / StaffHubAdmin!2026** -> open **Add Employee**.
- Add: Name `Taylor Example`, ID `EMP-0100`, email `taylor.example@staffhub.example`, Engineering, `QA Engineer`, today's date -> Save. It appears in "Recently added".
- Try again with the same ID -> "That employee ID is already in use." (409).
- Try name `<script>alert(1)</script>` -> "Enter a valid employee name…" (400).
- Say: "Validation runs in the browser for user-friendliness and again on the server, which is the real protection."

**Ahsan – Employee Directory (45 s)**
- Open **Directory** -> search `Samira`, filter Department = Engineering, sort by name, open an employee's details.
- Say: "The directory needs a login, loads data through `GET /api/employees`, shows only work details (no passwords or salaries), and all names are written with `textContent`, so a stored script name can never run."

## If the live site is down (backup plan)
1. Say: "The live site is on Vercel serverless; let me show the same build locally." (Don't panic, don't debug in front of the teacher.)
2. In PowerShell from the project folder:
   ```powershell
   npm start
   ```
   Open http://127.0.0.1:3000 and do the same steps.
3. Show `npm test` output and the saved security-test results file as evidence.
4. Show the URL on the slide and explain it worked before (show the saved `-OutFile` results from the live site).

## What NOT to do
- Don't spend more than **1 minute** on overview/architecture.
- Don't run the brute-force test (`-IncludeBruteForce`) – it locks logins for 15 minutes.
- Don't run the security script just before presenting (login budget).
- Don't read slides word for word; show the browser.
- Don't type real passwords or real personal data anywhere.
- Don't say "it's 100% secure". Say what you tested and what the limits are.
