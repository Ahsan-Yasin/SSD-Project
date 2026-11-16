# StaffHub API

The Express application serves the existing HTML/CSS/JavaScript frontend and its API from the same origin. API responses use JSON. Except for login, logout, and health, every endpoint requires a valid signed JWT session cookie.

## Endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Backend and SQLite readiness |
| `POST` | `/api/auth/login` | Public, rate limited | Verify email/password, issue JWT cookie |
| `POST` | `/api/auth/logout` | Public | Clear the session cookie |
| `GET` | `/api/me` | Authenticated | Return the current account and role |
| `GET` | `/api/portal` | Authenticated | Read the current profile, leave balances, announcements |
| `GET` | `/api/employees` | Authenticated | Read employee work details |
| `GET` | `/api/employees/:id` | Authenticated | Read one employee work profile |
| `POST` | `/api/employees` | HR or Admin | Validate and add a new employee |
| `GET` | `/api/leave-requests` | Authenticated | Read only the current user's requests |
| `POST` | `/api/leave-requests` | Authenticated | Create a leave request for the current user |
| `DELETE` | `/api/leave-requests/:id` | Authenticated, owner only | Cancel that user's pending request |

### Login request

```json
{
  "email": "hr@staffhub.example",
  "password": "StaffHubAdmin!2026"
}
```

Successful login returns account details and sets an `HttpOnly`, `SameSite=Strict` cookie containing an HS256 JWT. Browser JavaScript cannot read the token. The cookie expires after one hour. Protected endpoints verify its signature, issuer, audience and expiration and load the current role from SQLite.

### Employee creation request

```json
{
  "id": "EMP-0100",
  "name": "Taylor Example",
  "email": "taylor.example@staffhub.example",
  "department": "Engineering",
  "designation": "QA Engineer",
  "joinDate": "2026-11-16"
}
```

The server validates each field, checks unique IDs and work emails, then inserts with a prepared SQLite statement. Invalid input returns `400`; duplicate fields return `409`; a non-HR role receives `403`.

### Leave request

```json
{
  "type": "Annual",
  "startDate": "2026-12-01",
  "endDate": "2026-12-02",
  "reason": "Family plans"
}
```

The server validates the type, calendar dates and reason length. User IDs come from the verified session, never from request data. Leave queries and cancellations are scoped to that user.

## Error behavior

Errors use a generic JSON shape such as `{"error":"Authentication required."}`. Database and stack details are logged on the server and are not returned to the browser. Common status codes are `400` invalid input, `401` missing/invalid/expired login, `403` insufficient role or rejected origin, `404` missing record/route, and `409` duplicate employee.

## Implementation notes

- SQLite schema and repeatable seed scripts: `database/schema.sql`, `database/seed-data.js`, `database/seed.js`.
- The query layer uses parameterized statements; route identifiers and filters are not interpolated into SQL.
- Mutating browser requests reject a mismatched `Origin`; API responses disable caching.
- Production requires HTTPS and a strong `JWT_SECRET` of at least 32 characters. Development generates a new temporary secret on each startup.
