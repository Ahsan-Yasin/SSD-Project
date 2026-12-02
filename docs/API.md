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
| `DELETE` | `/api/leave-requests/:id` | Authenticated, owner only | Cancel that user's pending request (also deletes its stored attachment) |
| `POST` | `/api/leave-requests/:id/attachment` | Authenticated, owner only, request must be Pending | Upload one supporting document (multipart field `file`) |
| `GET` | `/api/leave-requests/:id/attachment` | Authenticated, owner only | Download that request's supporting document |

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

The server validates the type, calendar dates and reason length. User IDs come from the verified session, never from request data. Leave queries and cancellations are scoped to that user. Each request in `GET /api/leave-requests` includes `attachment`: either `null` or `{ "originalName", "mimeType", "sizeBytes", "uploadedAt" }`.

### Supporting document upload

`POST /api/leave-requests/:id/attachment` accepts `multipart/form-data` with exactly one file in the field `file`.

| Check | Result |
| --- | --- |
| No or invalid session | `401` `{"error":"Authentication required."}` |
| Request missing, owned by another user or not Pending | `404` `{"error":"Pending leave request not found."}` (no existence leak) |
| Request already has an attachment | `409` `{"error":"This leave request already has an attachment."}` |
| File larger than 2 MB | `413` `{"error":"File is too large. The maximum size is 2 MB."}` |
| No file, wrong field name, more than one file or malformed multipart | `400` `{"error":"Upload exactly one file in the \"file\" field."}` |
| Content is not PDF (`%PDF-`), PNG (`89 50 4E 47 0D 0A 1A 0A`) or JPEG (`FF D8 FF`) by magic bytes | `415` `{"error":"Only PDF, PNG or JPEG files are allowed."}` |
| Extension (`.pdf`, `.png`, `.jpg`, `.jpeg`) does not agree with the detected type | `415` `{"error":"The file extension does not match the file contents."}` |
| Cross-origin `Origin` header | `403` `{"error":"Request origin is not allowed."}` |
| Accepted | `201` `{"attachment":{"originalName":"note.pdf","mimeType":"application/pdf","sizeBytes":28,"uploadedAt":"2026-12-02 07:30:09"}}` |

The type is decided by the file's leading bytes, never by the client filename or `Content-Type`. The file is held in memory (multer, 2 MB limit), written to `UPLOAD_DIR` under a server-generated `crypto.randomUUID()` name with an exclusive-create (`wx`) flag, and its SHA-256 is recorded in the `leave_attachments` table. The original filename is reduced to its basename, limited to letters, digits, `. _ -` and spaces and to 100 characters, and stored only as metadata. `UPLOAD_DIR` is outside the web root and is never served statically.

`GET /api/leave-requests/:id/attachment` returns the file only to its owner; any other user, or a missing attachment, receives `404` `{"error":"Attachment not found."}`. The response uses the detected `Content-Type`, `Content-Disposition: attachment` with the sanitised filename, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` and `Content-Security-Policy: default-src 'none'; sandbox`.

## Error behavior

Errors use a generic JSON shape such as `{"error":"Authentication required."}`. Database and stack details are logged on the server and are not returned to the browser. Common status codes are `400` invalid input, `401` missing/invalid/expired login, `403` insufficient role or rejected origin, `404` missing record/route or another user's record, `409` duplicate employee or attachment, `413` body or file too large, `415` unsupported file type, and `429` too many login attempts.

## Implementation notes

- SQLite schema and repeatable seed scripts: `database/schema.sql`, `database/seed-data.js`, `database/seed.js`.
- The query layer uses parameterized statements; route identifiers and filters are not interpolated into SQL.
- Mutating browser requests reject a mismatched `Origin`; API responses disable caching.
- Production requires HTTPS and a strong `JWT_SECRET` of at least 32 characters. Development generates a new temporary secret on each startup.
