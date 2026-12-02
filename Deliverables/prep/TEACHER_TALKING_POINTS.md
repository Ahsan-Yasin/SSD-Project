# Teacher Talking Points

Short bullets, first person. Say them in your own words. Final-phase work (Vercel deployment, secure upload, extra tests) is marked **[decide who presents]** – agree on it before the presentation.

---

## Ahsan (23F-3063) – Module 2: Employee Directory

**My module**
- I built the Employee Directory: `directory.html` + `js/directory.js`, backed by `GET /api/employees` and `GET /api/employees/:id` in `server/app.js`.
- It has search by name/ID, department and status filters, sorting, and a details dialog.
- In Activity 3 it used sample data in the browser; in Activity 6 I connected it to the Express API and SQLite.

**Security in my module**
- Login required: the page route and both APIs use `requireAuth`. No session -> 401.
- The API only returns work details (name, department, designation, join date, status) – never password hashes.
- `GET /api/employees/:id` uses a prepared statement (`WHERE id = ?`). If you send `EMP-0042' OR '1'='1`, you just get 404 "Employee not found" – the quote is data, not SQL.
- Sort order is chosen from two fixed strings on the server; user input is never pasted into SQL.
- Search input is validated in the browser, and every value is shown with `textContent`, so a name like `<script>` can't run.

**Security parts I can explain (pick with Taneer)**
- JWT in an HttpOnly cookie, bcrypt, CSP, SQL injection, 404 instead of 403. [decide who presents]

**If asked "what would you improve?"**
- Pagination and server-side search for large data; hide email from non-HR users; audit log of who viewed what.

---

## Taneer (23F-3100) – Module 1: Add Employee Record

**My module**
- I built Add Employee: `add-employee.html` + `js/add-employee.js`, backed by `POST /api/employees` (`validateEmployee` in `server/app.js`).
- HR fills name, ID (`EMP-0000`), work email (`@staffhub.example`), department, designation and joining date. New records show in "Recently added" and in the directory.

**Security in my module**
- Only HR/Admin: `requireAuth` + `requireRole("HR", "Admin")` on both the page and the API. An Employee gets 403.
- Server-side validation is the real check: allow-list regex for name and designation, fixed department list, date range check, email domain check. `<script>alert(1)</script>` as a name -> 400.
- Duplicate ID or email -> 409 Conflict (checked first, plus UNIQUE constraints in the database).
- Insert uses named parameters (`@id, @name …`) – no string-built SQL.
- Request bodies over 10 KB are rejected with 413.
- Browser validation is only for a nicer user experience; the server never trusts it.

**Security parts I can explain (pick with Ahsan)**
- Role-based access, input validation, CSRF/Origin check, file upload checks. [decide who presents]

**If asked "what would you improve?"**
- Edit/deactivate employees with an audit trail; approval workflow; stronger admin authentication (MFA).

---

## Shared final-phase work – [decide who presents]
- Live deployment on Vercel (Express as one serverless function, all routes pass through the auth guards, Secure cookies, JWT_SECRET only in Vercel env).
- Secure leave-document upload: magic-byte check, 2 MB limit, random file names outside the web root, owner-only download, SHA-256 recorded.
- Extra security tests SEC-09..SEC-18 and the `live-security-tests.ps1` script.
- Second employee account (Bilal) so cross-user access can be shown live.
