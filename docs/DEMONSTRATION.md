# Activity 6 demonstration guide

## Start the application

1. Install Node.js 20 or newer.
2. From the project root, run `npm install`.
3. Run `npm start`; the server creates `data/staffhub.sqlite`, applies `database/schema.sql`, and seeds fictional demo records.
4. Open `http://127.0.0.1:3000`.

The server prints local demo accounts:

- HR: `hr@staffhub.example` / `StaffHubAdmin!2026`
- Employee: `samira.malik@staffhub.example` / `StaffHubUser!2026`

These are public classroom demo credentials, not private or production accounts. For a first seed, optionally set `STAFFHUB_HR_PASSWORD` and `STAFFHUB_EMPLOYEE_PASSWORD` before starting the server. Seeded passwords are bcrypt hashes in SQLite; an existing account's password is not reset when reseeding.

## Demonstration sequence

1. Sign in as HR. The server verifies the hash and issues an HttpOnly signed JWT cookie.
2. Open the portal and employee directory. Profile, balances, announcements, and employee records are read from SQLite through protected API requests.
3. In the directory, search and filter the returned employee records.
4. Open Add Employee while signed in as HR; submit a valid new record. Confirm it appears in the recent records list and directory after refresh.
5. Submit a future-dated leave request and confirm it persists after refreshing. Cancel the pending request.
6. Log out; the API clears the JWT cookie. Visit a protected page to confirm it redirects to login.
7. Sign in as the employee. Confirm directory reads work, while trying to add an employee through the UI is disabled and the protected `POST /api/employees` endpoint returns `403`.
8. Use `npm test` to demonstrate missing, bad and tampered token rejection, valid-token access, role restrictions, server validation, persistence and leave ownership.

Browser smoke observations are in `evidence/activity-6-browser-smoke.txt`. The automated API test output is saved in `evidence/activity-6-test-results.txt` when the test command is run during packaging.

## Module and contribution presentation

The existing project assigns Activity 3 Module 1 (Add Employee Record) to Taneer (23F-3100) and Module 2 (Employee Directory) to Ahsan (23F-3063). Both now use the same backend and SQLite database; the backend enforces HR-only creation and authenticated directory reads. Each named group member should present their module and explain their own contribution to the instructor. The package does not fabricate authorship evidence or screenshots.

## Setup and security notes

- Set `JWT_SECRET` to a random secret of at least 32 characters and set `NODE_ENV=production` only behind HTTPS. Production cookies are marked `Secure`.
- Set `DATABASE_PATH` to choose another SQLite file.
- `npm run db:seed` can initialize the database without starting the web server.
- `data/staffhub.sqlite` is local runtime data and is excluded from Git. The schema and repeatable seed scripts are included in the submission archive.
- No real employee, credential, or health information should be entered. The seeded records and announcements are fictional.
- The supporting-document input is only checked in the browser; this activity does not upload or store selected files.
- The existing `vercel.json` configures static hosting headers; it does not deploy this Express backend. Run the included Node server for a functional integration demo.
