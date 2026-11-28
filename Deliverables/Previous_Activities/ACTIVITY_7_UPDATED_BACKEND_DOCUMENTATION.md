# Development Activity 7 - Updated Backend and Database Submission

## Backend

- Runtime: Node.js 20+ and Express 5.
- Entry point: `server/index.js`.
- Application setup: `server/app.js`.
- API documentation: `docs/API.md`.
- Start command: `npm start`.

## Database

- SQLite database implementation: `database/index.js`.
- Schema: `database/schema.sql`.
- Repeatable seed: `database/seed.js`.
- Seed fixture values: `database/seed-data.js`.
- Local database location: `data/staffhub.sqlite`.

## Authentication

- Passwords are stored as bcrypt hashes.
- Login verifies credentials and signs a one-hour HS256 JWT.
- The JWT is stored in an HttpOnly, SameSite=Strict cookie.
- Production enables Secure cookies and requires an externally configured 32-character minimum JWT secret.
- JWT verification checks signature, issuer, audience and expiration.

## Authorization

- Protected APIs use `requireAuth`.
- Employee creation uses `requireRole("HR", "Admin")`.
- Protected HTML routes use server-side authentication and role checks.
- Leave operations derive the user ID from the authenticated JWT subject.

## Database operations

- All SQL values use prepared/parameterized statements.
- Foreign keys and schema constraints are enabled.
- Employee IDs and work emails are unique.
- Leave rows remain user-owned and can only be cancelled while Pending.

## Technical evidence

- API behavior: `docs/API.md`.
- Demonstration: `docs/DEMONSTRATION.md`.
- Automated tests: `test/api.test.js`.
- Test evidence: `evidence/activity-8-test-results.txt`.
