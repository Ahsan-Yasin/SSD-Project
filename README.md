# StaffHub: Employee Management System

StaffHub is the existing semester project, now connected to a Node.js/Express backend and SQLite database. It includes a verified login, a role-protected employee creation module, a protected employee directory, persistent leave requests, employee balances and announcements.

**Live site:** https://ssd-sable.vercel.app

The single Activity 6 submission archive is `Deliverables/StaffHub_Activity6_Submission.zip`.

## Run locally

Requirements: Node.js 20 or newer.

```powershell
npm install
npm start
```

Open `http://127.0.0.1:3000`. On first startup, StaffHub creates `data/staffhub.sqlite`, applies the schema, and inserts fictional demo data. The same fictional demo accounts work locally and on the live site:

| Role | Email | Password |
| --- | --- | --- |
| HR (can add employees) | `hr@staffhub.example` | `StaffHubAdmin!2026` |
| Employee 1 | `samira.malik@staffhub.example` | `StaffHubUser!2026` |
| Employee 2 (cross-user tests) | `bilal.ahmed@staffhub.example` | `StaffHubUser!2026` |

These are public local-demo accounts only. Do not use real or reused passwords. To set the demo passwords before the first database seed, configure `STAFFHUB_HR_PASSWORD` and `STAFFHUB_EMPLOYEE_PASSWORD`. Existing accounts are not reset by reseeding.

## Activity 6 implementation

- **Backend/database:** `server/` contains the Express app; `database/schema.sql` defines SQLite tables; `database/seed.js` initializes fictional records.
- **Module 1, Add Employee Record:** HR/Admin-only `POST /api/employees`; server-side field validation and uniqueness checks; the page reads recent and total records from the database.
- **Module 2, Employee Directory:** authenticated `GET /api/employees` and `GET /api/employees/:id`; the existing search, department/status filters, sorting and details dialog use backend records.
- **Authentication:** bcrypt password hashes, one-hour HS256 JWTs in HttpOnly/SameSite cookies, login rate limiting, logout and protected API routes.
- **Authorization/data handling:** HR/Admin role enforcement for employee creation; authenticated employee directory; leave requests are tied to the signed-in user and cannot be read or canceled by another account. SQLite statements are parameterized.
- **Portal integration:** profile, balances, announcements and leave requests are retrieved from SQLite. Leave requests can be created, retrieved, and canceled while pending.
- **Secure file handling:** a pending leave request can carry one supporting document (PDF, PNG or JPEG, max 2 MB). The server checks the file's magic bytes and extension, stores it outside the web root under a random UUID name with a SHA-256 hash, and only the owner can download it (`Content-Disposition: attachment`, `nosniff`). Cancelling the request deletes the file.
- **Input/error handling:** server-side validation, generic authentication/permission errors, and no database stack traces in API responses.

API details and the live demonstration steps are in [docs/API.md](docs/API.md) and [docs/DEMONSTRATION.md](docs/DEMONSTRATION.md).

## Test

```powershell
npm test
```

The test suite creates an isolated temporary database and verifies JWT login, protected access, invalid/tampered token rejection, role restrictions, server validation, employee persistence, leave-request ownership, secure file upload/download and the SEC-09 to SEC-18 security cases (SQL injection, stored XSS, disguised and oversized files, cross-user download, anonymous upload, path traversal, login brute force and cross-origin requests). It uses its own temporary upload folder and does not modify the local demo database. Latest results: [evidence/final-presentation-test-results.txt](evidence/final-presentation-test-results.txt).

## Final Activity 8

The final completion and security-validation report is in [docs/FINAL_ACTIVITY_8.md](docs/FINAL_ACTIVITY_8.md). It documents module completion, individual contributions, security test cases, discovered weaknesses and corrections. Final automated evidence is in [evidence/activity-8-test-results.txt](evidence/activity-8-test-results.txt).

## Configuration and limitations

- Development creates a temporary random JWT secret when `JWT_SECRET` is absent; all sessions expire when the process restarts. Production must set a random `JWT_SECRET` of at least 32 characters and run behind HTTPS.
- `DATABASE_PATH` selects another SQLite file. `UPLOAD_DIR` selects the attachment folder (default: `uploads/` next to the database file). Both local defaults are ignored by Git; the schema and seed scripts are the reproducible database setup deliverables.
- This is a classroom prototype with fictional data, not a production HR system. It has no password reset or leave-approval workflow.

## Deploy on Vercel

The live site (https://ssd-sable.vercel.app) deploys from this GitHub repository. The Express backend runs as a serverless function (`api/index.js`); `vercel.json` routes every request through it, so protected pages stay guarded on the server. Set `JWT_SECRET` (random, at least 32 characters) in the Vercel environment variables, never in the repository. SQLite and uploads live in `/tmp` and reset to the seeded demo data on a cold start, which is acceptable for this demo; a production deployment would use a managed database and object storage.

## Activity 3 module assignment

| Module | Existing owner | Page |
| --- | --- | --- |
| Add Employee Record | Taneer (23F-3100) | `add-employee.html` |
| Employee Directory | Ahsan (23F-3063) | `directory.html` |

Both modules now communicate with the shared backend and SQLite database. Each group member should demonstrate and explain their own contribution as required by the activity.
