"""Builds Deliverables/prep/StaffHub_Master_Guide.pdf.  Run:  python Deliverables/prep/tools/build_guide.py"""
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (BaseDocTemplate, Frame, KeepTogether, PageBreak, PageTemplate, Paragraph,
                                Preformatted, Spacer, Table, TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents

OUT = Path(__file__).resolve().parents[1] / "StaffHub_Master_Guide.pdf"
LIVE = "https://ssd-sable.vercel.app"
NAVY = colors.HexColor("#1f3a5f")
LIGHT = colors.HexColor("#eef3f8")

ss = getSampleStyleSheet()
BODY = ParagraphStyle("body", parent=ss["BodyText"], fontName="Helvetica", fontSize=9.5, leading=13, spaceAfter=4)
SMALL = ParagraphStyle("small", parent=BODY, fontSize=8.2, leading=10.4, spaceAfter=0)
SMALLB = ParagraphStyle("smallb", parent=SMALL, fontName="Helvetica-Bold", textColor=colors.white)
H1 = ParagraphStyle("h1", parent=ss["Heading1"], fontSize=16, textColor=NAVY, spaceBefore=4, spaceAfter=8)
H2 = ParagraphStyle("h2", parent=ss["Heading2"], fontSize=12, textColor=NAVY, spaceBefore=8, spaceAfter=4)
BUL = ParagraphStyle("bul", parent=BODY, leftIndent=12, bulletIndent=2, spaceAfter=2)
CODE = ParagraphStyle("code", fontName="Courier", fontSize=8, leading=10, backColor=colors.HexColor("#f4f4f4"),
                      borderColor=colors.HexColor("#cccccc"), borderWidth=0.5, borderPadding=5,
                      leftIndent=5, rightIndent=5, spaceBefore=4, spaceAfter=8)
NOTE = ParagraphStyle("note", parent=BODY, backColor=colors.HexColor("#fff6e0"), borderColor=colors.HexColor("#e0b040"),
                      borderWidth=0.5, borderPadding=5, leftIndent=5, rightIndent=5, spaceBefore=4, spaceAfter=8)


class Doc(BaseDocTemplate):
    def afterFlowable(self, f):
        if isinstance(f, Paragraph) and f.style.name in ("h1", "h2"):
            level = 0 if f.style.name == "h1" else 1
            key = "k%d" % id(f)
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(f.getPlainText(), key, level=level)
            self.notify("TOCEntry", (level, f.getPlainText(), self.page, key))


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.grey)
    canvas.drawString(2 * cm, 1.2 * cm, "StaffHub - Final Presentation Master Guide")
    canvas.drawRightString(A4[0] - 2 * cm, 1.2 * cm, "Page %d" % doc.page)
    canvas.restoreState()


def P(t, s=BODY):
    return Paragraph(t, s)


def bullets(items):
    return [Paragraph(i, BUL, bulletText="\u2022") for i in items]


def code(text):
    return Preformatted(text.strip("\n"), CODE)


def note(t):
    return Paragraph(t, NOTE)


def table(rows, widths, header=True):
    data = []
    for r_i, row in enumerate(rows):
        style = SMALLB if (header and r_i == 0) else SMALL
        data.append([Paragraph(escape(c if isinstance(c, str) else str(c)), style) for c in row])
    t = Table(data, colWidths=[w * cm for w in widths], repeatRows=1 if header else 0)
    st = [("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b8c4d2")),
          ("VALIGN", (0, 0), (-1, -1), "TOP"),
          ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
          ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    if header:
        st.append(("BACKGROUND", (0, 0), (-1, 0), NAVY))
        for i in range(1, len(data)):
            if i % 2 == 0:
                st.append(("BACKGROUND", (0, i), (-1, i), LIGHT))
    t.setStyle(TableStyle(st))
    return t


def c(t):  # inline code
    return '<font face="Courier">%s</font>' % escape(t)


story = []

# ------------------------------------------------------------------ title page
title = ParagraphStyle("title", parent=H1, fontSize=28, leading=34, alignment=TA_CENTER, spaceAfter=14)
sub = ParagraphStyle("sub", parent=BODY, fontSize=13, leading=18, alignment=TA_CENTER)
story += [Spacer(1, 5 * cm), Paragraph("StaffHub", title),
          Paragraph("Final Presentation - Master Guide", ParagraphStyle("t2", parent=title, fontSize=18, leading=22)),
          Spacer(1, 0.6 * cm),
          Paragraph("Secure Software Development - Final Project Demonstration (10 minutes)", sub),
          Spacer(1, 1.2 * cm),
          Paragraph("Ahsan (23F-3063) - Employee Directory module<br/>Taneer (23F-3100) - Add Employee Record module", sub),
          Spacer(1, 1.2 * cm),
          Paragraph('Live site: <font face="Courier">%s</font>' % LIVE, sub),
          Spacer(1, 3 * cm),
          Paragraph("Read section G (run-sheet) and section I (questions) first if you are short on time.",
                    ParagraphStyle("tip", parent=sub, fontSize=10, textColor=colors.grey)),
          PageBreak()]

toc = TableOfContents()
toc.levelStyles = [ParagraphStyle("toc0", fontName="Helvetica-Bold", fontSize=10.5, leading=15, leftIndent=0),
                   ParagraphStyle("toc1", fontName="Helvetica", fontSize=9, leading=12, leftIndent=16)]
story += [Paragraph("Contents", ParagraphStyle("ct", parent=H1)), toc, PageBreak()]

# ------------------------------------------------------------------ A
story += [P("A. What the project required", H1),
          P("StaffHub was built step by step over the semester. Every activity reused the same application. "
            "This table is based on what is in the repository (Deliverables/Previous_Activities and docs/)."),
          table([["Activity", "What it asked / what we delivered", "Where in the repo"],
                 ["1 - Build and host", "Static prototype: Home, Login, Employee Portal (leave form, history, announcements), "
                  "JavaScript validation, hosted on Vercel.", "Previous_Activities/staffhub-development-activity-1.pdf"],
                 ["2 - Role-based interfaces", "Defined roles (Public, Employee, HR/Admin) and what each can see/do.",
                  "Previous_Activities/ACTIVITY_2_UPDATED_ROLE_INTERFACES.md"],
                 ["3 - Individual modules", "Module 1 Add Employee Record (Taneer), Module 2 Employee Directory (Ahsan); "
                  "each with screenshots and report.", "Previous_Activities/23F-3100_..._Activity3_*.zip, 23F-3063_..._Activity3_*.zip"],
                 ["4 - Dependency mapping", "Components C1-C6, dependency graph and failure analysis, one report per member.",
                  "Previous_Activities/Activity4/"],
                 ["5 - WSES assessment", "Ranked components by security priority (auth first, then authorization, ...).",
                  "Previous_Activities/ACTIVITY_5_UPDATED_WSES_ASSESSMENT.md"],
                 ["6 - Backend + database", "Express API, SQLite, bcrypt, JWT cookies, both modules connected, tests.",
                  "Previous_Activities/StaffHub_Activity6_Submission.zip, docs/API.md"],
                 ["7 - Backend documentation", "Documented backend, database, auth and authorization.",
                  "Previous_Activities/ACTIVITY_7_UPDATED_BACKEND_DOCUMENTATION.md"],
                 ["8 - Completion + security validation", "Finished incomplete work, 8 security tests (SEC-01..08), "
                  "weaknesses and fixes.", "docs/FINAL_ACTIVITY_8.md, evidence/"]],
                [3.3, 8.2, 5.5]),
          P("Final presentation brief (10 minutes, strict)", H2),
          table([["#", "Requirement area", "What we must show"],
                 ["1", "Overview and architecture", "What StaffHub is, the parts, how they talk to each other."],
                 ["2", "Security implementation", "Authentication + secure login/logout; role-based authorization; server-side "
                  "validation + secure DB access; SQL injection and XSS protection; secure file handling + secrets."],
                 ["3", "Live security testing", "Access protected pages without login; access another user's data; use an "
                  "unauthorized role; send invalid/malicious input. Explain expected vs actual."],
                 ["4", "Weaknesses", "What we found, how we fixed it, and the retest result."],
                 ["5", "Individual contributions", "Each member explains and demos their own module."]],
                [0.8, 4.2, 12.0]),
          P("Live URL rules", H2)]
story += bullets(["The demo must run on a <b>live website</b>, not localhost: %s" % c(LIVE),
                  "Put the URL in the submission and on the slides.",
                  "Separate demo accounts per role, and only dummy (fictional) data."])
story += [table([["Role", "Email", "Password"],
                 ["HR (can add employees)", "hr@staffhub.example", "StaffHubAdmin!2026"],
                 ["Employee 1", "samira.malik@staffhub.example", "StaffHubUser!2026"],
                 ["Employee 2 (cross-user tests)", "bilal.ahmed@staffhub.example", "StaffHubUser!2026"]],
                [5, 6.5, 5.5]), PageBreak()]

# ------------------------------------------------------------------ B
story += [P("B. What we built", H1),
          P("StaffHub is a small employee management system. HR adds employees; everyone can log in, see the "
            "employee directory, their own leave balances and announcements, request leave, attach a supporting "
            "document, and cancel their own pending requests."),
          P("Features", H2)]
story += bullets(["Login / logout with bcrypt-hashed passwords and a JWT session cookie (1 hour).",
                  "Role-based access: Employee vs HR/Admin.",
                  "Module 1 - Add Employee Record (HR only) - Taneer.",
                  "Module 2 - Employee Directory: search, filters, sort, details - Ahsan.",
                  "Employee portal: profile, leave balances, announcements, leave requests (create / list / cancel).",
                  "Secure supporting-document upload for leave requests (PDF/PNG/JPEG, max 2 MB, owner-only download)."])
story += [P("Architecture", H2),
          code("""
 Browser (HTML + CSS + vanilla JS, js/api.js uses fetch)
        |  HTTPS, same origin, HttpOnly session cookie
        v
 Vercel edge  -->  ONE serverless function: api/index.js  (exports the Express app)
                      |
                      v
          server/app.js  (Express 5)
          helmet (CSP, headers) -> JSON 10 KB limit -> cookie-parser
          -> /api origin check + no-store -> requireAuth / requireRole
          -> routes (auth, employees, portal, leave, attachments, protected pages)
                      |
          +-----------+-------------------+
          v                               v
   SQLite (better-sqlite3)          Upload folder (outside web root)
   /tmp on Vercel, data/ locally    /tmp/staffhub-uploads, random UUID names
"""),
          note("Every request on Vercel goes through Express (vercel.json routes /(.*) to api/index.js), so the "
               "protected HTML pages cannot be fetched as plain static files. Honest limitation: serverless /tmp "
               "is temporary - the data resets to the seed on a cold start. Production would use a managed "
               "database (Postgres/Turso) and object storage."),
          P("Tech stack", H2),
          table([["Layer", "Technology"],
                 ["Frontend", "HTML, CSS, vanilla JavaScript (no framework)"],
                 ["Backend", "Node.js 20+, Express 5"],
                 ["Database", "SQLite via better-sqlite3 (prepared statements)"],
                 ["Security libraries", "bcryptjs, jsonwebtoken (HS256), helmet, express-rate-limit, cookie-parser, multer"],
                 ["Tests", "node --test (test/api.test.js) + Deliverables/prep/live-security-tests.ps1"],
                 ["Hosting", "Vercel (serverless function), auto-deploy from GitHub branch main"]],
                [4, 13]),
          P("Folder structure", H2),
          code("""
SSD-Project/
  index.html login.html portal.html directory.html add-employee.html 404.html
  css/style.css
  js/   api.js login.js portal.js directory.js add-employee.js main.js ...
  api/index.js          Vercel entry (exports the Express app)
  server/app.js         all routes + security middleware
  server/index.js       local start (npm start), reads env vars
  database/schema.sql   tables      database/index.js   open + seed
  database/seed-data.js demo data   database/seed.js    npm run db:seed
  test/api.test.js      automated tests (npm test)
  docs/  evidence/  Deliverables/  vercel.json  package.json
"""),
          P("Database tables", H2),
          table([["Table", "Main columns", "Notes"],
                 ["employees", "id (EMP-0000), name, email, department, designation, join_date, status", "id PK, email UNIQUE"],
                 ["users", "id, email, password_hash, role, employee_id", "role CHECK in (HR, Employee, Admin); bcrypt hash"],
                 ["leave_balances", "user_id, annual, sick, casual", "one row per user"],
                 ["leave_requests", "id, user_id, type, start_date, end_date, reason, status", "status Pending/Approved/Rejected"],
                 ["leave_attachments", "id, leave_request_id UNIQUE, user_id, stored_name, original_name, mime_type, "
                  "size_bytes, sha256, uploaded_at", "ON DELETE CASCADE; size <= 2 MB; only pdf/png/jpeg"],
                 ["announcements", "id, title, body, published_on", "read-only demo data"]],
                [3.2, 8.8, 5.0]),
          PageBreak()]

# ------------------------------------------------------------------ C
story += [P("C. Requirement to evidence mapping", H1),
          P("Use this table if the teacher asks \"where is that in the code?\". All code is in server/app.js unless noted."),
          table([["Requirement", "Where it is implemented", "How to demo it"],
                 ["Overview and architecture", "README.md, section B of this guide, slides", "1 slide, 1 minute"],
                 ["Secure login", "POST /api/auth/login: bcrypt.compareSync, jwt.sign (HS256, iss, aud, 1 h); login rate limit",
                  "Log in as Samira; wrong password gives generic 401"],
                 ["Secure logout", "POST /api/auth/logout: res.clearCookie", "Click Log out, then open /portal.html -> 401"],
                 ["Session protection", "requireAuth: jwt.verify (signature, issuer, audience, expiry, HS256 only), "
                  "loads role from DB", "SEC-01, SEC-02 (script)"],
                 ["Role-based authorization", "requireRole(\"HR\", \"Admin\") on POST /api/employees and /add-employee.html",
                  "Samira opens /add-employee.html -> 403 (SEC-03)"],
                 ["Own data only", "All leave/attachment queries use user_id = req.user.id; 404 if not yours",
                  "Bilal opens Samira's attachment -> 404 (SEC-04/14)"],
                 ["Server-side validation", "validateEmployee, isValidCalendarDate, leave validation, parseRequestId; "
                  "express.json limit 10 kb", "Name <script> -> 400; 12 KB body -> 413 (SEC-05)"],
                 ["Secure DB interaction", "db.prepare(... ? ...) everywhere; UNIQUE/CHECK/FK constraints in schema.sql",
                  "SEC-09 SQLi login 401, SEC-10 SQLi id 404, SEC-08 duplicate 409"],
                 ["XSS protection", "js/*.js use textContent; helmet CSP script-src 'self'; strict NAME_PATTERN",
                  "Leave reason <img src=x onerror=alert(1)> shows as text (SEC-11)"],
                 ["CSRF / origin", "/api middleware rejects POST/PUT/PATCH/DELETE with foreign Origin; SameSite=Strict cookie",
                  "Script SEC-18 -> 403"],
                 ["Secure file handling", "POST/GET /api/leave-requests/:id/attachment, detectAttachmentType, "
                  "sanitiseOriginalName, multer limits", "evil.pdf -> 415; >2 MB -> 413; other user -> 404 (SEC-12..16)"],
                 ["Sensitive info / secrets", "JWT_SECRET only in Vercel env; server refuses to start without it in "
                  "production; HttpOnly cookie; generic errors; Cache-Control no-store", "Show Vercel env page (value hidden)"],
                 ["Live testing", "Deliverables/prep/live-security-tests.ps1, test/api.test.js", "Run script / show saved output"],
                 ["Weaknesses + retest", "Section F, docs/FINAL_ACTIVITY_8.md", "1 slide + script output"],
                 ["Individual contributions", "add-employee.html + js/add-employee.js (Taneer); directory.html + "
                  "js/directory.js (Ahsan)", "45 seconds each, live"]],
                [3.6, 7.4, 6.0]),
          PageBreak()]

# ------------------------------------------------------------------ D
sec = [
    ("Authentication (login/logout)",
     "Proving who you are before you can use the app.",
     "Passwords are stored only as bcrypt hashes (cost 12). Login compares with bcrypt, then signs a JWT (HS256, "
     "issuer + audience, 1 hour) and puts it in an HttpOnly, SameSite=Strict, Secure cookie. Logout clears the cookie. "
     "Wrong email and wrong password give the same message.",
     "\"We never store passwords, only bcrypt hashes. The token is in an HttpOnly cookie so JavaScript - and XSS - "
     "cannot read it.\""),
    ("Role-based access control (RBAC)",
     "Different users are allowed to do different things.",
     "requireAuth checks the token and loads the user's role from the database (not from the token or the browser). "
     "requireRole(\"HR\",\"Admin\") protects adding employees and the add-employee page.",
     "\"The check is on the server. Hiding a button is not security - calling the API directly still gives 403.\""),
    ("Input validation",
     "Checking every input is the right type, length and format.",
     "Allow-list regular expressions for names, IDs, emails, designations; fixed lists for department and leave type; "
     "real calendar dates; reason max 200; body max 10 KB. Browser checks are only for user experience.",
     "\"We validate on the server with allow-lists. Anything unexpected gets 400.\""),
    ("SQL injection",
     "Attacker types SQL into a form to change the query.",
     "Every query uses prepared statements with ? or @name placeholders (better-sqlite3). User input is never "
     "glued into SQL text. The only dynamic part (sort order) is picked from two fixed strings.",
     "\"Input is always data, never code. ' OR '1'='1 is just a strange email that doesn't exist.\""),
    ("XSS (cross-site scripting)",
     "Attacker stores a script that runs in another user's browser.",
     "Output is written with textContent (never innerHTML); names are restricted by regex; Helmet CSP allows scripts "
     "only from our own origin (no inline scripts), object-src none.",
     "\"Even if a script got stored, the browser would show it as text, and CSP would block inline script.\""),
    ("CSRF / Origin check",
     "Another website makes your browser send a request with your cookie.",
     "Cookie is SameSite=Strict, so other sites' requests don't carry it. Also every POST/PUT/PATCH/DELETE to /api "
     "with an Origin header that is not our own site gets 403.",
     "\"Two layers: SameSite=Strict cookie and an Origin check. The evil.example test returns 403.\""),
    ("Security headers / CSP",
     "Headers that tell the browser to be stricter.",
     "Helmet: Content-Security-Policy (default-src 'self', script-src 'self', frame-ancestors 'none', object-src "
     "'none', form-action 'self', base-uri 'self'), X-Content-Type-Options nosniff, HSTS on HTTPS, no X-Powered-By. "
     "API responses are Cache-Control: no-store.",
     "\"CSP is a whitelist of where scripts/styles/images may come from. frame-ancestors 'none' stops clickjacking.\""),
    ("Secure file handling",
     "Uploads are a classic way to get malware or scripts onto a server.",
     "Max 2 MB and exactly one file (multer limits, memory storage). Type detected from magic bytes (%PDF-, PNG, JPEG), "
     "not the name or browser MIME; extension must match. Saved with a random UUID name outside the web root, never "
     "served statically. Original name sanitised (basename, safe chars, max 100). SHA-256 stored. Download: owner only, "
     "Content-Disposition: attachment, nosniff, no-store, sandbox CSP. Cancelling the request deletes the file.",
     "\"We look inside the file, not at its name. A text file called .pdf is rejected with 415.\""),
    ("Secrets / sensitive information",
     "Keys and passwords must not leak.",
     "JWT_SECRET is set only in Vercel's Environment Variables (never in Git; .env is gitignored). In production the "
     "server refuses to start without it. Errors are generic - no stack traces or SQL in responses. The API never returns "
     "password hashes. Only fictional demo data.",
     "\"The secret is in Vercel settings, not in the code. If it leaked, we'd rotate it and all tokens die.\""),
    ("Rate limiting",
     "Stop password guessing.",
     "express-rate-limit on login: 10 FAILED attempts per 15 minutes per IP, then 429 (successful logins are not counted).",
     "\"Brute force is slowed down. In production we'd add account lockout alerts and MFA.\""),
]
story += [P("D. Security features explained simply", H1),
          P("For each feature: <b>what it is</b>, <b>how we did it</b>, and <b>what to say</b> to the teacher.")]
for name, what, how, say in sec:
    story.append(KeepTogether([P(name, H2), table([["What it is", what], ["How we did it", how], ["What to say", say]],
                                                  [3.2, 13.8], header=False)]))
story.append(PageBreak())

# ------------------------------------------------------------------ E
tests = [
    ("SEC-01", "Open /portal.html with no session", "401", "401 Authentication required", "Browser + script"),
    ("SEC-02", "Tampered JWT cookie to /api/portal", "401", "401", "Script"),
    ("SEC-03", "Employee opens Add Employee page / POST /api/employees", "403 / 403", "403 / 403", "Browser + script"),
    ("SEC-04", "Bilal cancels Samira's leave request", "404", "404 Pending leave request not found", "Script"),
    ("SEC-05", "Name <script>alert(1)</script>; body > 10 KB", "400; 413", "400; 413", "Browser (Taneer) + script"),
    ("SEC-06", "Logout, then call protected API", "cookie cleared, 401", "cookie expired, 401", "Browser + script"),
    ("SEC-07", "Wrong password", "generic 401", "401 Invalid email or password", "Browser + script"),
    ("SEC-08", "Duplicate employee ID / email", "409", "409", "Browser (Taneer) + script"),
    ("SEC-09", "Login with ' OR '1'='1' -- as email/password", "401, no bypass", "401, no cookie", "Browser + script"),
    ("SEC-10", "GET /api/employees/EMP-0042' OR '1'='1", "404", "404 Employee not found", "Script"),
    ("SEC-11", "Leave reason <img src=x onerror=alert(1)>", "stored as inert text", "shown as text, no alert; CSP present", "Browser + script"),
    ("SEC-12", "Upload text/HTML file renamed to .pdf", "415", "415 Only PDF, PNG or JPEG files are allowed", "Browser + script"),
    ("SEC-13", "Upload file > 2 MB", "413", "413 File is too large", "Script"),
    ("SEC-14", "Bilal downloads Samira's attachment", "404", "404 Attachment not found", "Browser + script"),
    ("SEC-15", "Upload with no session", "401", "401", "Script"),
    ("SEC-16", "Filename ../../server/app.js.pdf", "random stored name, sanitised", "201, shown as app.js.pdf", "Script"),
    ("SEC-17", "More than 10 logins in 15 min", "429", "429 Too many login attempts", "Script, only with the brute-force switch"),
    ("SEC-18", "POST with Origin: https://evil.example", "403", "403 Request origin is not allowed", "Script"),
]
story += [P("E. Live security test cases (SEC-01 to SEC-18)", H1),
          P("\"Actual\" is what the server returned when we ran live-security-tests.ps1 against a local server "
            "(31/31 checks passed). Run it on the live site before the presentation to confirm. "
            "Browser = show it by clicking; Script = shown by the PowerShell script."),
          table([["ID", "Test (steps)", "Expected", "Actual", "Shown in"]] + [list(t) for t in tests],
                [1.4, 6.0, 2.9, 4.2, 2.5]),
          P("How to run the script", H2),
          code(r"""
cd D:\Coding\WEB\SSD\ahsan\SSD-Project
powershell -ExecutionPolicy Bypass -File .\Deliverables\prep\live-security-tests.ps1 `
    -OutFile .\Deliverables\prep\live-results.txt
"""),
          note("<b>Login budget:</b> login is limited to 10 FAILED attempts per IP per 15 minutes (successful logins do not count). "
               "The script makes only 2 failed attempts. Never run it with -IncludeBruteForce right before you present. "
               "On Vercel, a request can land on a different serverless instance with a fresh /tmp database; if a "
               "leave/upload check unexpectedly says 404 for the owner, just run the script again."),
          PageBreak()]

# ------------------------------------------------------------------ F
story += [P("F. Weaknesses found, fixes, retest", H1),
          table([["#", "Weakness (how found)", "Fix", "Retest"],
                 ["1", "Protected HTML pages were served before the client-side redirect (anonymous HTTP request)",
                  "requireAuth / requireRole on /portal.html, /directory.html, /add-employee.html", "401 / 403 - PASS (SEC-01, SEC-03)"],
                 ["2", "No clear handling of oversized request bodies (sent 12 KB JSON)", "Controlled 413 in the error handler; 10 KB limit",
                  "413 - PASS (SEC-05)"],
                 ["3", "No CSP or framing protection (header review)", "Helmet CSP, frame-ancestors 'none', nosniff",
                  "Headers present - PASS"],
                 ["4", "File \"upload\" was only a browser extension check; nothing was enforced or stored",
                  "Server-side magic-byte check, 2 MB limit, random names outside web root, owner-only download",
                  "PASS (SEC-12..16)"],
                 ["5", "First Vercel deployment served only static HTML: /portal.html was public and login returned 404",
                  "Express moved into one Vercel serverless function; all routes go through the auth guards; trust proxy; "
                  "Secure cookies", "Live: protected pages 401, login works - PASS"],
                 ["6", "Only one employee account, so cross-user access could not be shown live",
                  "Second employee (Bilal) seeded", "PASS (SEC-04, SEC-14)"],
                 ["7", "Final live testing: session cookie had Path=/api, so after login the browser got 401 on /portal.html",
                  "Cookie Path=/ (still HttpOnly, Secure, SameSite=Strict); regression test added",
                  "Logged-in portal 200 - PASS (CFG-02)"],
                 ["8", "Login rate limiter also counted successful logins, so normal use could lock users out",
                  "Count failed attempts only (skipSuccessfulRequests)", "11th wrong password 429 - PASS (SEC-17)"]],
                [0.6, 5.6, 6.2, 4.6]),
          P("Known limitations (say these honestly if asked)", H2)]
story += bullets(["Logout clears the cookie but the JWT is not revoked on the server; it still expires after 1 hour.",
                  "Data on Vercel lives in /tmp and resets on cold start; rate-limit counters are per instance.",
                  "No password reset, no MFA, no leave-approval workflow, no audit log.",
                  "Uploaded files are not virus-scanned (only type/size checked)."])
story.append(PageBreak())

# ------------------------------------------------------------------ G
story += [P("G. 10-minute run-sheet", H1),
          table([["Time", "Who", "Do / say"],
                 ["0:00-0:15", "[decide who presents]", "Names, IDs, project name, live URL on screen."],
                 ["0:15-1:00", "[decide who presents]", "Overview + architecture slide (browser -> Vercel function -> Express -> SQLite/uploads)."],
                 ["1:00-3:00", "[decide who presents]", "Security implementation slides: auth, RBAC, validation, SQLi, XSS, files, secrets (~15 s each)."],
                 ["3:00-3:30", "[decide who presents]", "LIVE: /portal.html without login -> 401."],
                 ["3:30-4:10", "[decide who presents]", "LIVE: wrong password, then SQLi login -> both refused."],
                 ["4:10-4:50", "[decide who presents]", "LIVE: Samira logs in, XSS reason shows as text."],
                 ["4:50-5:30", "[decide who presents]", "LIVE: fake evil.pdf -> 415; real PDF -> uploaded."],
                 ["5:30-6:00", "[decide who presents]", "LIVE: Samira opens /add-employee.html -> 403."],
                 ["6:00-7:00", "[decide who presents]", "LIVE: Bilal (private window) opens Samira's attachment -> 404. "
                  "Show script results file for the rest."],
                 ["7:00-8:00", "[decide who presents]", "Weaknesses -> fixes -> retest slide."],
                 ["8:00-8:45", "Taneer", "Add Employee: valid add, duplicate 409, <script> name 400."],
                 ["8:45-9:30", "Ahsan", "Directory: search, filter, sort, details; login required, textContent."],
                 ["9:30-10:00", "both", "One-line summary + \"Questions?\""]],
                [2.2, 3.6, 11.2]),
          P("Backup plan if the live site is down", H2)]
story += bullets(["Stay calm, say: \"The live build is on Vercel; I'll show the same build locally.\"",
                  "Run npm start and use http://127.0.0.1:3000 for the same steps.",
                  "Show the saved live-results.txt from the live site and npm test output as evidence.",
                  "Do not debug in front of the teacher - switch to local within 30 seconds."])
story += [P("What NOT to do", H2)]
story += bullets(["Don't spend more than 1 minute on the overview.",
                  "Don't run the brute-force test (-IncludeBruteForce) just before the demo: it locks logins from your IP for 15 min.",
                  "Don't read slides word by word - show the browser and the status codes.",
                  "Don't claim \"100% secure\"; name what you tested and the limits.",
                  "Don't enter real personal data or real passwords."])
story.append(PageBreak())

# ------------------------------------------------------------------ H
story += [P("H. How to run it", H1), P("Local", H2),
          code(r"""
cd D:\Coding\WEB\SSD\ahsan\SSD-Project
npm install
npm test
npm start
# open http://127.0.0.1:3000   (Ctrl+C to stop)
"""),
          P("Reset local data: stop the server, delete data\\staffhub.sqlite*, start again."),
          code(r"""
Remove-Item .\data\staffhub.sqlite* -Force
npm start
"""),
          P("Live deployment on Vercel", H2)]
story += bullets(["Push to the main branch on GitHub (Ahsan-Yasin/SSD-Project) - Vercel deploys automatically.",
                  "vercel.json builds api/index.js with @vercel/node and routes every path to it.",
                  "Set JWT_SECRET in Vercel: Project -> Settings -> Environment Variables (random, 32+ characters). "
                  "Never put it in the repo.",
                  "Health check: open %s/api/health -> {\"status\":\"ok\",\"database\":\"connected\"}." % LIVE,
                  "Logs: Vercel dashboard -> Deployments -> latest -> Functions / Logs.",
                  "Redeploy: push a commit, or Vercel dashboard -> Deployments -> ... -> Redeploy."])
story += [code(r"""
git add <changed files>
git commit -m "Describe the change"
git push origin main
curl.exe -i https://ssd-sable.vercel.app/api/health
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
"""), PageBreak()]

# ------------------------------------------------------------------ I
qa = [
    ("Why is the JWT in a cookie and not localStorage?",
     "localStorage can be read by any JavaScript, so one XSS bug would steal the token. An HttpOnly cookie cannot be "
     "read by JavaScript, and SameSite=Strict + Secure stop it being sent cross-site or over plain HTTP."),
    ("Why 404 and not 403 for another user's data?",
     "403 would confirm the record exists. 404 hides it, so an attacker cannot guess which IDs are real (no existence leak)."),
    ("Why bcrypt?",
     "It is slow on purpose and salted, so stolen hashes are very hard to crack and equal passwords get different hashes. "
     "SHA-256 alone is far too fast."),
    ("What is CSP?",
     "Content-Security-Policy is a header listing where the page may load scripts, styles and images from. Ours only "
     "allows our own site and blocks inline scripts, so injected script does not run."),
    ("How do you stop SQL injection?",
     "Prepared statements with placeholders everywhere. The database receives the query and the data separately, so "
     "input can never change the query. We showed ' OR '1'='1 failing."),
    ("What if the JWT secret leaks?",
     "Someone could forge tokens. We would generate a new secret in Vercel and redeploy - all old tokens become invalid "
     "immediately - then check logs. That's why it is only in env vars, never in Git."),
    ("Why check magic bytes?",
     "The file name and the browser's Content-Type are chosen by the user, so they can lie. The first bytes show what the "
     "file really is (%PDF-, PNG, JPEG)."),
    ("What about CSRF?",
     "SameSite=Strict cookie means other sites' requests don't include it, and the server rejects state-changing "
     "requests whose Origin is not our site (403)."),
    ("Is the role taken from the token?",
     "No. The token only holds the user id. requireAuth loads the role from the database on every request, so a role "
     "change takes effect immediately and can't be faked."),
    ("Why validate on the server if the browser already validates?",
     "Browser checks can be skipped with curl or DevTools. The server is the only place we control."),
    ("How does logout work? Is the token revoked?",
     "The cookie is cleared. The token itself is not on a server denylist, but it expires after 1 hour. Improvement: "
     "a session table or token denylist."),
    ("How do you stop brute force?",
     "Login is rate-limited to 10 failed attempts per 15 minutes per IP (429), and passwords are bcrypt (slow)."),
    ("Where are uploaded files stored? Can I open them by URL?",
     "In an upload folder outside the website folder, with random UUID names. There is no static route; the only way is "
     "the owner-checked download route."),
    ("What stops path traversal in file names?",
     "We never use the user's file name as a path. We keep only a sanitised display name (basename, safe characters); "
     "the real file name is a UUID we generate."),
    ("Why is the downloaded file sent as an attachment?",
     "Content-Disposition: attachment + nosniff + sandbox CSP means the browser downloads it instead of rendering it, so "
     "even a disguised file can't run in our site."),
    ("How do you handle errors?",
     "Generic JSON messages; details are only logged on the server. No stack traces or SQL errors go to the browser."),
    ("What does trust proxy do?",
     "On Vercel, HTTPS ends at the edge. trust proxy lets Express know the original request was HTTPS, so Secure cookies "
     "and the Origin check work and the rate limiter sees the real client IP."),
    ("Why does the data reset on the live site?",
     "Vercel serverless functions only have temporary /tmp storage. Fine for a demo with fictional data; production "
     "would use a managed database and object storage."),
    ("Is HTTPS enforced?",
     "Vercel serves HTTPS, Helmet sends HSTS, and cookies are Secure in production."),
    ("How did you test?",
     "npm test (node:test against a temporary database) and live-security-tests.ps1, which runs the SEC tests over HTTP "
     "and prints expected vs actual."),
    ("Which OWASP Top 10 risks did you address?",
     "Broken access control (RBAC, ownership, 404), injection (prepared statements), XSS, cryptographic failures "
     "(bcrypt, HTTPS, secret management), security misconfiguration (headers, CSP), identification and "
     "authentication failures (rate limit, generic errors)."),
    ("Limitations / what would you improve next?",
     "MFA, password reset, server-side session revocation, audit logging, virus scanning of uploads, a managed database, "
     "pagination, and automated dependency scanning in CI."),
]
story += [P("I. Likely teacher questions with short answers", H1)]
for i, (q, a) in enumerate(qa, 1):
    story.append(KeepTogether([P("<b>Q%d. %s</b>" % (i, escape(q)), BODY), P(escape(a), ParagraphStyle(
        "ans", parent=BODY, leftIndent=12, textColor=colors.HexColor("#333333"), spaceAfter=7))]))
story.append(PageBreak())

# ------------------------------------------------------------------ J
story += [P("J. Submission checklist (Deliverables/upload)", H1),
          table([["Done", "Item"],
                 ["[ ]", "StaffHub_Final_Presentation.pptx (slides, with the live URL %s on the title slide)" % LIVE],
                 ["[ ]", "Live URL written in the submission text / README"],
                 ["[ ]", "Complete source code (zip of the repo without node_modules and without data/*.sqlite)"],
                 ["[ ]", "Database setup: database/schema.sql, seed-data.js, seed.js, index.js"],
                 ["[ ]", "Security test evidence: npm test output + live-results.txt from live-security-tests.ps1"],
                 ["[ ]", "Final report (docs/FINAL_ACTIVITY_8.md) incl. weaknesses -> fixes -> retest"],
                 ["[ ]", "Demo account table (HR, Samira, Bilal) - fictional accounts only"],
                 ["[ ]", "Individual contributions: Taneer - Add Employee; Ahsan - Employee Directory; final-phase work owner agreed"],
                 ["[ ]", "Previous activities 1-7 (already in Deliverables/Previous_Activities)"],
                 ["[ ]", "No secrets in any file (JWT_SECRET only in Vercel)"]],
                [1.4, 15.6]),
          Spacer(1, 0.5 * cm),
          P("Files in Deliverables/prep (for you, not for upload): StaffHub_Master_Guide.pdf, DEMO_SCRIPT.md, "
            "COMMANDS.md, TEACHER_TALKING_POINTS.md, live-security-tests.ps1, tools/build_guide.py.")]

doc = Doc(str(OUT), pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.8 * cm, bottomMargin=2 * cm,
          title="StaffHub Final Presentation Master Guide", author="StaffHub group")
frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="f")
doc.addPageTemplates([PageTemplate(id="p", frames=[frame], onPage=footer)])
doc.multiBuild(story)
print("Wrote", OUT)
