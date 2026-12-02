"""Builds Deliverables/upload/StaffHub_Final_Project_Report.pdf (reportlab)."""
import os
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.join(ROOT, "Deliverables", "upload", "StaffHub_Final_Project_Report.pdf")
LIVE = "https://ssd-sable.vercel.app"
REPO = "https://github.com/Ahsan-Yasin/SSD-Project"
NAVY = colors.HexColor("#1f3a5f")
LIGHT = colors.HexColor("#eef2f7")

ss = getSampleStyleSheet()
H1 = ParagraphStyle("H1", parent=ss["Heading1"], fontSize=15, textColor=NAVY, spaceBefore=10, spaceAfter=6)
H2 = ParagraphStyle("H2", parent=ss["Heading2"], fontSize=12, textColor=NAVY, spaceBefore=8, spaceAfter=4)
B = ParagraphStyle("B", parent=ss["BodyText"], fontSize=10, leading=13.5, spaceAfter=4)
BUL = ParagraphStyle("BUL", parent=B, leftIndent=12, bulletIndent=2, spaceAfter=2)
CELL = ParagraphStyle("CELL", parent=B, fontSize=8.5, leading=10.5, spaceAfter=0)
HCELL = ParagraphStyle("HCELL", parent=CELL, textColor=colors.white, fontName="Helvetica-Bold")
CODE = ParagraphStyle("CODE", parent=B, fontName="Courier", fontSize=9, leading=11.5,
                      backColor=LIGHT, borderPadding=5, leftIndent=6, rightIndent=6, spaceBefore=4, spaceAfter=8)

AVAIL = A4[0] - 36 * mm
PASS = "<b><font color='#1a7f37'>PASS</font></b>"


def p(t):
    return Paragraph(t, B)


def bl(items):
    return [Paragraph(i, BUL, bulletText="•") for i in items]


def table(head, rows, widths):
    tot = sum(widths)
    widths = [AVAIL * w / tot for w in widths]
    data = [[Paragraph(h, HCELL) for h in head]] + [[Paragraph(str(c), CELL) for c in r] for r in rows]
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#9aa8b8")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    return t


def footer(c, doc):
    if doc.page == 1:
        return
    c.saveState()
    c.setFont("Helvetica", 8)
    c.setFillColor(colors.grey)
    c.drawString(18 * mm, 10 * mm, "StaffHub - Secure Software Development Final Project")
    c.drawRightString(A4[0] - 18 * mm, 10 * mm, "Page %d" % doc.page)
    c.restoreState()


def link(url):
    return '<link href="%s" color="blue"><u>%s</u></link>' % (url, url)


def cover():
    T = ParagraphStyle("T", parent=ss["Title"], fontSize=30, leading=38, textColor=NAVY, spaceAfter=10)
    S = ParagraphStyle("S", parent=B, fontSize=13, leading=18, alignment=1)
    C = ParagraphStyle("C", parent=B, fontSize=11, leading=16, alignment=1)
    f = [Spacer(1, 50 * mm), Paragraph("StaffHub", T),
         Paragraph("Secure Employee Management System", S), Spacer(1, 8 * mm),
         Paragraph("<b>Secure Software Development – Final Project Demonstration</b>", S),
         Paragraph("Final Project Report", C), Spacer(1, 14 * mm)]
    mem = Table([[Paragraph("Member", HCELL), Paragraph("Registration No.", HCELL), Paragraph("Module", HCELL)],
                 [Paragraph("Ahsan", CELL), Paragraph("23F-3063", CELL), Paragraph("Employee Directory", CELL)],
                 [Paragraph("Taneer", CELL), Paragraph("23F-3100", CELL), Paragraph("Add Employee Record", CELL)]],
                colWidths=[40 * mm, 40 * mm, 55 * mm])
    mem.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), NAVY),
                             ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#9aa8b8")),
                             ("BACKGROUND", (0, 1), (-1, -1), LIGHT)]))
    f += [mem, Spacer(1, 14 * mm),
          Paragraph("Live application: " + link(LIVE), C),
          Paragraph("Source code: " + link(REPO), C),
          Spacer(1, 10 * mm), Paragraph("December 2026", C), PageBreak()]
    return f


TESTS = [
    ("SEC-01", "Request /portal.html with no session", "401 Unauthorized"),
    ("SEC-02", "Send a tampered JWT cookie to /api/portal", "401 Authentication required"),
    ("SEC-03", "Employee opens Add Employee page / calls POST /api/employees", "Page 403; API 403"),
    ("SEC-04", "User cancels another user's leave request", "404 (no existence leak)"),
    ("SEC-05", "HTML/script-like name; JSON body larger than 10 KB", "400 invalid name; 413 body too large"),
    ("SEC-06", "Log out, then call a protected API", "Cookie cleared; 401"),
    ("SEC-07", "Login with a wrong password", "Generic 401 error"),
    ("SEC-08", "Duplicate employee ID / email", "409 Conflict"),
    ("SEC-09", "SQL injection in login (' OR '1'='1' --)", "401, no bypass"),
    ("SEC-10", "GET /api/employees/EMP-0042' OR '1'='1", "404 (parameterised query)"),
    ("SEC-11", "Stored XSS: leave reason &lt;img src=x onerror=alert(1)&gt;",
     "Stored/returned as inert text; no script runs (textContent + CSP)"),
    ("SEC-12", "Upload an executable/HTML file renamed to .pdf", "415 Only PDF, PNG or JPEG"),
    ("SEC-13", "Upload a file larger than 2 MB", "413 Payload too large"),
    ("SEC-14", "Employee 2 downloads Employee 1's attachment", "404"),
    ("SEC-15", "Upload without a session", "401"),
    ("SEC-16", "Path-traversal filename ../../server/app.js.pdf", "Stored under random UUID; original name sanitised"),
    ("SEC-17", "More than 10 login attempts in 15 minutes", "429 Too Many Requests"),
    ("SEC-18", "Cross-origin POST (Origin: https://evil.example)", "403 Forbidden"),
]


def body():
    s = []
    s.append(Paragraph("1. Project Overview and Architecture", H1))
    s.append(p("StaffHub is a classroom employee management system. HR staff add employee records; signed-in "
               "users browse a searchable employee directory and use a personal portal (profile, leave balances, "
               "announcements, leave requests with a supporting-document upload). All data is fictional."))
    s.append(table(["Layer", "Technology and role"], [
        ["Client", "Vanilla HTML, CSS and JavaScript pages (login, portal, directory, add-employee). Dynamic values "
                   "rendered with textContent; no inline scripts."],
        ["Server", "Node.js 20+, Express 5 REST API: authentication, role guards, validation, Helmet security headers, "
                   "rate limiting, origin checks, upload handling."],
        ["Database", "SQLite via better-sqlite3; schema in database/schema.sql with fictional seed data; every query "
                     "is a parameterised prepared statement."],
        ["Hosting", "Vercel. The whole Express app runs as one serverless function (api/index.js); vercel.json routes "
                    "every request through it, so protected pages are guarded server-side. Live: " + LIVE],
        ["Storage", "SQLite file and uploads in the function's writable /tmp (uploads in /tmp/staffhub-uploads, outside "
                    "the web root), created and seeded at cold start."],
    ], [1, 5]))
    s.append(Spacer(1, 4))
    s.append(p("Request flow: browser → Vercel edge (HTTPS) → Express function → security middleware "
               "(Helmet, origin check, rate limiting, body-size limit) → requireAuth / requireRole → "
               "validated route handler → parameterised SQLite statement → JSON response."))

    s.append(Paragraph("2. Security Implementation", H1))
    s.append(Paragraph("2.1 Authentication and secure login/logout", H2))
    s += bl([
        "Passwords are stored as bcrypt hashes. Login returns one generic 401 message for an unknown user or a wrong password.",
        "On success the server issues a one-hour HS256 JWT in a cookie that is <b>HttpOnly</b>, <b>SameSite=Strict</b> "
        "and <b>Secure</b> in production. The signing secret (JWT_SECRET, 32+ random characters) is set in Vercel "
        "environment variables, never in the repository.",
        "Tampered, expired or missing tokens are rejected with 401. Logout clears the cookie; later API calls return 401.",
        "Login is rate-limited: more than 10 failed attempts in 15 minutes from one IP returns 429 (successful logins are not counted)."])
    s.append(Paragraph("2.2 Role-based authorization", H2))
    s += bl([
        "Roles: HR/Admin and Employee. requireRole guards both the Add Employee page and POST /api/employees, so an "
        "Employee gets 403 on either.",
        "Protected HTML pages (/portal.html, /directory.html, /add-employee.html) are checked on the server before they "
        "are sent, not only by client-side redirects.",
        "Object-level checks: leave requests and attachments are looked up by id <i>and</i> owner. Another user's "
        "records return 404, which also hides whether the record exists."])
    s.append(Paragraph("2.3 Server-side validation and secure database interaction", H2))
    s += bl([
        "Every input is validated on the server (required fields, length, allowed characters, email format, dates, "
        "allowed department/status values). Client-side checks are for convenience only.",
        "Oversized JSON bodies (over 10 KB) get a controlled 413 response.",
        "Duplicate employee IDs or emails return 409. Database errors and stack traces are never sent to the client."])
    s.append(Paragraph("2.4 Protection against SQL injection and XSS", H2))
    s += bl([
        "All SQL uses better-sqlite3 prepared statements with bound parameters, so injection strings such as "
        "<font face='Courier'>' OR '1'='1' --</font> are treated as plain data (SEC-09, SEC-10).",
        "Names containing HTML or script-like characters are rejected. Free text (e.g. a leave reason) is stored as "
        "inert text and rendered with textContent, never innerHTML (SEC-11).",
        "Helmet Content-Security-Policy allows scripts only from 'self' (no inline script), with frame-ancestors "
        "'none', base-uri 'self', form-action 'self' and X-Content-Type-Options: nosniff."])
    s.append(Paragraph("2.5 Secure file handling and sensitive information", H2))
    s += bl([
        "Leave-request supporting documents: POST /api/leave-requests/:id/attachment (one file, field <i>file</i>). "
        "Requires a session and a Pending request owned by the caller; otherwise 401 or 404.",
        "File type is verified by <b>magic bytes</b> (PDF, PNG, JPEG), not by extension or client MIME type; the "
        "extension must agree with the detected type, otherwise 415. Maximum 2 MB (413). One attachment per request (409).",
        "Files are stored outside the web root under a random UUID name. The original filename is sanitised (basename "
        "only, safe characters, max 100) and kept only as metadata, together with a SHA-256 hash.",
        "Download is owner-only (404 for others) and sent with Content-Disposition: attachment, the detected "
        "Content-Type, nosniff and Cache-Control: no-store. Cancelling the request deletes the stored file.",
        "Sensitive information: no secrets in source code, generic error messages, authenticated responses not cached, "
        "nothing sensitive in browser storage."])
    s.append(Paragraph("2.6 Headers, CSRF/origin protection and rate limiting", H2))
    s += bl([
        "State-changing requests with a foreign Origin are rejected with 403; together with SameSite=Strict cookies "
        "this blocks cross-site request forgery (SEC-18).",
        "HSTS in production; trust proxy is enabled so Express recognises HTTPS behind the Vercel edge.",
        "Login brute-force protection through rate limiting (429, SEC-17)."])

    s.append(PageBreak())
    s.append(Paragraph("3. Security Test Cases", H1))
    s.append(p("Executed with the automated suite (<font face='Courier'>npm test</font>) and in the live demonstration. "
               "The actual result matched the expected result in every case."))
    s.append(table(["ID", "Test", "Expected", "Actual", "Result"],
                   [[i, t, e, e, PASS] for i, t, e in TESTS],
                   [0.9, 3.2, 2.4, 2.4, 0.8]))

    s.append(Paragraph("4. Weaknesses, Corrections and Retest", H1))
    s.append(table(["#", "Weakness found", "Correction", "Retest"], [
        ["1", "Protected HTML pages were served before the client-side redirect ran.",
         "Server-side requireAuth / requireRole on page routes.", "401 / 403 – PASS (SEC-01, SEC-03)"],
        ["2", "No explicit handling of oversized request bodies.", "Controlled 413 response.", "413 – PASS (SEC-05)"],
        ["3", "Missing Content-Security-Policy and framing protection.",
         "Helmet CSP, frame-ancestors 'none', nosniff.", "Headers present – PASS"],
        ["4", "File \"upload\" was client-side only (extension check, nothing enforced).",
         "Server-side magic-byte validation, 2 MB limit, random names outside the web root, owner-only download.",
         "PASS (SEC-12 to SEC-16)"],
        ["5", "First Vercel deployment served static HTML only: /portal.html etc. were publicly reachable and login "
              "returned 404.",
         "Backend moved into a Vercel serverless function with all routes passing through Express auth guards; "
         "trust proxy for HTTPS; Secure cookies.",
         "Live site: protected pages 401, login works – PASS"],
        ["6", "Only one employee account existed, so cross-user access could not be shown live.",
         "Second employee account seeded.", "Cross-user access 404 – PASS (SEC-04, SEC-14)"],
        ["7", "Found in final live testing: the session cookie was scoped to Path=/api, so after a successful login "
              "the browser did not send it to the server-guarded /portal.html and the user got 401.",
         "Cookie path changed to /, keeping HttpOnly, Secure and SameSite=Strict; regression test added.",
         "Logged-in GET /portal.html 200, anonymous 401 – PASS (CFG-02)"],
        ["8", "Found in final testing: the login rate limiter also counted successful logins, so normal use could "
              "lock a legitimate user out (availability risk).",
         "Limiter now counts failed attempts only (10 failures / 15 min / IP).",
         "11th wrong password → 429; normal logins unaffected – PASS (SEC-17)"],
    ], [0.4, 3, 3.2, 2.2]))

    s.append(PageBreak())
    s.append(Paragraph("5. Individual Contributions", H1))
    s.append(table(["Member", "Reg. No.", "Contribution"], [
        ["Ahsan", "23F-3063", "<b>Employee Directory</b>: authenticated directory API (GET /api/employees, "
                              "GET /api/employees/:id), search, department/status filters, sorting, employee details "
                              "dialog and database loading."],
        ["Taneer", "23F-3100", "<b>Add Employee Record</b>: employee form, server-side validation, duplicate checks "
                               "(409), HR/Admin authorization, database insertion and recent-records view."],
        ["Ahsan and Taneer", "–", "Final-phase hardening and deployment (shared)."],
    ], [1.3, 1, 6]))

    s.append(Paragraph("6. Live Access and Demo Accounts", H1))
    s.append(p("Live URL: " + link(LIVE) + " &nbsp; (health check: /api/health)"))
    s.append(table(["Role", "Email", "Password"], [
        ["HR (can add employees)", "hr@staffhub.example", "StaffHubAdmin!2026"],
        ["Employee 1", "samira.malik@staffhub.example", "StaffHubUser!2026"],
        ["Employee 2 (cross-user tests)", "bilal.ahmed@staffhub.example", "StaffHubUser!2026"],
    ], [2.2, 3, 2]))
    s.append(Spacer(1, 4))
    s.append(p("<i>Note:</i> all accounts and records are fictional public demo data. The live site runs as a "
               "serverless function with SQLite in /tmp, so demo data resets to the seed when the function "
               "cold-starts or scales to a new instance."))

    s.append(Paragraph("7. How to Run Locally", H1))
    s.append(p("Requirements: Node.js 20 or newer."))
    s.append(Paragraph("npm install<br/>npm test&nbsp;&nbsp;&nbsp;&nbsp;# runs against an isolated temporary database"
                       "<br/>npm start&nbsp;&nbsp;&nbsp;# then open http://127.0.0.1:3000", CODE))
    s.append(p("On first start the server creates the SQLite database from database/schema.sql and seeds the demo "
               "accounts above. Set JWT_SECRET (32+ random characters) for any non-local deployment."))

    s.append(Paragraph("8. Limitations and Future Improvements", H1))
    s += bl([
        "Serverless /tmp storage is ephemeral; production would use a managed database (e.g. Postgres or Turso) and "
        "object storage for uploads.",
        "No password reset, multi-factor authentication or account lockout beyond rate limiting.",
        "No leave-approval workflow or audit-log viewer for HR.",
        "Uploaded files are type- and size-checked but not malware-scanned; production would add a scanning step.",
        "Rate-limit counters are kept per function instance; a shared store (e.g. Redis) would make them global."])
    return s


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    doc = SimpleDocTemplate(OUT, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                            topMargin=16 * mm, bottomMargin=18 * mm,
                            title="StaffHub Final Project Report",
                            author="Ahsan (23F-3063), Taneer (23F-3100)")
    doc.build(cover() + body(), onFirstPage=footer, onLaterPages=footer)
    print("Wrote", OUT)


if __name__ == "__main__":
    main()
