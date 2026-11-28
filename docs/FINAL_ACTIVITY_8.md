# Final Activity 8 - StaffHub Completion and Security Validation

## 1. Project summary

StaffHub is an integrated Node.js, Express, SQLite and vanilla HTML/CSS/JavaScript employee management application. The final implementation includes authentication, role-based authorization, the add-employee module, the employee-directory module, employee portal data, leave requests and security controls.

## 2. Individual module completion

| Member | Registration | Assigned module | Completion |
|---|---|---|---|
| Taneer | 23F-3100 | Add Employee Record | Employee form, server validation, duplicate checks, HR/Admin authorization, database insertion and recent-record rendering |
| Ahsan | 23F-3063 | Employee Directory | Authenticated directory API, search, department/status filtering, sorting, employee details and database loading |

Both modules are integrated through the shared Express API and SQLite database.

## 3. Identified incomplete work and completed changes

- Protected HTML routes originally depended only on client-side redirects and could serve the portal and module pages to anonymous visitors. Server-side authentication and role guards were added for `/portal.html`, `/directory.html` and `/add-employee.html`.
- An oversized JSON body previously needed a clear application-level response. The Express error handler now returns a controlled `413 Request body is too large` response.
- Security headers now include an application-oriented Content Security Policy, frame protection and restrictions on scripts, styles and embedded objects.
- Automated evidence was expanded from one broad test to named cases covering protected pages, JWT tampering, role restrictions, ownership, unsafe input and logout.

Existing functionality was retained: password hashing, HttpOnly/SameSite JWT cookies, parameterized SQLite queries, server-side validation, leave ownership checks and cache prevention.

## 4. Security test cases

| ID | Test | Expected result | Actual result | Status |
|---|---|---|---|---|
| SEC-01 | Request `/portal.html` without a session | `401` Unauthorized | `401` Unauthorized | Pass |
| SEC-02 | Send a modified JWT cookie to `/api/portal` | `401` Authentication required | `401` Authentication required | Pass |
| SEC-03 | Open Add Employee and call employee creation as Employee | Page `403`; API `403` | Page `403`; API `403` | Pass |
| SEC-04 | HR attempts to cancel another user's leave request | `404` Pending request not found | `404` Pending request not found | Pass |
| SEC-05 | Submit HTML/JavaScript-like name, long JSON and oversized payload | HTML-like name rejected; oversized body controlled | `400` invalid name; `413` oversized body | Pass |
| SEC-06 | Log out, then request a protected API without a browser cookie | Session cookie cleared and API `401` | Cookie cleared and API `401` | Pass |
| SEC-07 | Login with a wrong password | Generic `401` authentication error | Generic `401` authentication error | Pass |
| SEC-08 | Submit duplicate employee ID and email | `409` Conflict | `409` Conflict | Pass |

Supporting and XSS file tests are also represented by browser-side allowlists and the use of `textContent` for user-controlled employee and leave text. Browser storage is not used for authentication or sensitive account data.

## 5. Security weaknesses and corrective actions

| Module/component | Weakness | Discovery method | Impact | Correction |
|---|---|---|---|---|
| Protected HTML routes | Authenticated API existed, but module pages could be served before client-side role checks | Anonymous and cross-role HTTP requests | Information or module exposure; route-level bypass of UI intent | Added `requireAuth` and `requireRole` middleware to protected page routes |
| Large request handling | No explicit application response for payloads above the JSON limit | Submitted 12 KB payload | Generic or inconsistent request failure | Added controlled `413` handling |
| Browser security headers | No application-specific CSP/document restrictions | Header and source review | Increased exposure to script or embedding attacks | Added Helmet CSP, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, and script/style restrictions |

No SQL injection or XSS exploit was retained as a vulnerability: SQL identifiers and filters are parameterized, and dynamic UI values are assigned with DOM text methods rather than HTML.

## 6. Final verification

Run:

```powershell
npm install
npm test
npm start
```

Open `http://127.0.0.1:3000`.

Final test evidence is recorded in `evidence/activity-8-test-results.txt`. The suite uses a temporary SQLite database and does not alter the local demo database.

## 7. Submission contents

- Updated full source code
- SQLite schema, seed scripts and local database setup
- API and demonstration documentation
- Development Activities 1-7 deliverables already present under `Deliverables/`
- Final Activity 8 report and test evidence
- Individual module and contribution information
