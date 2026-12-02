"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const { departments } = require("../database/seed-data");

const COOKIE_NAME = "staffhub_session";
const JWT_ISSUER = "staffhub";
const JWT_AUDIENCE = "staffhub-web";
const TOKEN_TTL_SECONDS = 60 * 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPLOYEE_ID_PATTERN = /^EMP-\d{4}$/;
const NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]*[A-Za-z]$/;
const DESIGNATION_PATTERN = /^[A-Za-z][A-Za-z &/-]*[A-Za-z]$/;
const EMAIL_DOMAIN = "@staffhub.example";
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const MAX_ORIGINAL_NAME_LENGTH = 100;
const STORED_NAME_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UNSUPPORTED_FILE_ERROR = "Only PDF, PNG or JPEG files are allowed.";
// Allowed attachment types, identified by their leading "magic" bytes rather than by the
// client-supplied filename or Content-Type, which an attacker fully controls.
const ATTACHMENT_TYPES = [
    { mimeType: "application/pdf", signature: Buffer.from("%PDF-", "ascii"), extensions: [".pdf"] },
    { mimeType: "image/png", signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), extensions: [".png"] },
    { mimeType: "image/jpeg", signature: Buffer.from([0xff, 0xd8, 0xff]), extensions: [".jpg", ".jpeg"] }
];

function publicUser(db, userId) {
    return db.prepare(`
        SELECT users.id, users.email, users.role, employees.id AS employeeId,
            employees.name, employees.department, employees.designation
        FROM users
        JOIN employees ON employees.id = users.employee_id
        WHERE users.id = ?
    `).get(userId);
}

function employeeRows(db, recent = false) {
    const order = recent ? "created_at DESC, id ASC" : "name COLLATE NOCASE ASC";
    return db.prepare(`
        SELECT id, name, email, department, designation, join_date AS joinDate,
            status, created_at AS createdAt
        FROM employees
        ORDER BY ${order}
    `).all();
}

function isValidCalendarDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const timestamp = Date.parse(`${value}T00:00:00.000Z`);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function validateEmployee(input, db) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        return { error: "Enter valid employee details." };
    }

    const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
    const id = typeof input.id === "string" ? input.id.trim().toUpperCase() : "";
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const department = typeof input.department === "string" ? input.department.trim() : "";
    const designation = typeof input.designation === "string" ? input.designation.trim().replace(/\s+/g, " ") : "";
    const joinDate = typeof input.joinDate === "string" ? input.joinDate : "";
    const latestJoinDate = new Date();
    latestJoinDate.setUTCHours(0, 0, 0, 0);
    latestJoinDate.setUTCDate(latestJoinDate.getUTCDate() + 90);
    const latestDate = latestJoinDate.toISOString().slice(0, 10);

    if (name.length < 3 || name.length > 60 || !NAME_PATTERN.test(name)) {
        return { error: "Enter a valid employee name (3–60 letters, spaces, apostrophes or hyphens)." };
    }
    if (!EMPLOYEE_ID_PATTERN.test(id)) {
        return { error: "Employee ID must use the format EMP-0000." };
    }
    if (email.length > 80 || !EMAIL_PATTERN.test(email) || !email.endsWith(EMAIL_DOMAIN)) {
        return { error: `Use a valid work email ending in ${EMAIL_DOMAIN}.` };
    }
    if (!departments.includes(department)) {
        return { error: "Choose a valid department." };
    }
    if (designation.length < 2 || designation.length > 50 || !DESIGNATION_PATTERN.test(designation)) {
        return { error: "Enter a valid designation (2–50 letters, spaces, &, / or hyphens)." };
    }
    if (!isValidCalendarDate(joinDate) || joinDate < "2015-01-01" || joinDate > latestDate) {
        return { error: "Choose a joining date between 1 Jan 2015 and 90 days from today." };
    }

    const duplicate = db.prepare(`
        SELECT id = ? AS duplicateId, lower(email) = lower(?) AS duplicateEmail
        FROM employees
        WHERE id = ? OR lower(email) = lower(?)
    `).get(id, email, id, email);
    if (duplicate?.duplicateId) {
        return { error: "That employee ID is already in use.", field: "id", status: 409 };
    }
    if (duplicate?.duplicateEmail) {
        return { error: "That work email is already in use.", field: "email", status: 409 };
    }

    return {
        employee: { id, name, email, department, designation, joinDate, status: "Active" }
    };
}

function detectAttachmentType(buffer) {
    return ATTACHMENT_TYPES.find((type) => buffer.length >= type.signature.length
        && buffer.subarray(0, type.signature.length).equals(type.signature)) || null;
}

function sanitiseOriginalName(name) {
    // Keep only the final path segment (defeats "../" and "C:\" tricks), then allow a small safe
    // character set. The result is display metadata only; it never becomes a filesystem path.
    const baseName = String(name || "").replace(/\\/g, "/").split("/").pop().normalize("NFKC");
    let safe = baseName
        .replace(/[^A-Za-z0-9._ -]/g, "_")
        .replace(/\s+/g, " ")
        .replace(/\.{2,}/g, ".")
        .replace(/^[\s.]+/, "")
        .trim();
    const extension = path.extname(safe).toLowerCase();
    if (!safe || safe === extension) {
        safe = `attachment${extension}`;
    }
    if (safe.length > MAX_ORIGINAL_NAME_LENGTH) {
        safe = `${safe.slice(0, MAX_ORIGINAL_NAME_LENGTH - extension.length).trimEnd()}${extension}`;
    }
    return safe;
}

function attachmentMetadata(row) {
    if (!row || !row.attachmentName) {
        return null;
    }
    return {
        originalName: row.attachmentName,
        mimeType: row.attachmentType,
        sizeBytes: row.attachmentSize,
        uploadedAt: row.attachmentUploadedAt
    };
}

function leaveRequestRows(db, userId, requestId) {
    const rows = db.prepare(`
        SELECT leave_requests.id, leave_requests.type, leave_requests.start_date AS start,
            leave_requests.end_date AS end, leave_requests.reason, leave_requests.status,
            leave_requests.created_at AS createdAt,
            leave_attachments.original_name AS attachmentName, leave_attachments.mime_type AS attachmentType,
            leave_attachments.size_bytes AS attachmentSize, leave_attachments.uploaded_at AS attachmentUploadedAt
        FROM leave_requests
        LEFT JOIN leave_attachments ON leave_attachments.leave_request_id = leave_requests.id
        WHERE leave_requests.user_id = ? AND (? IS NULL OR leave_requests.id = ?)
        ORDER BY leave_requests.created_at DESC, leave_requests.id DESC
    `).all(userId, requestId ?? null, requestId ?? null);
    return rows.map((row) => ({
        id: row.id,
        type: row.type,
        start: row.start,
        end: row.end,
        reason: row.reason,
        status: row.status,
        createdAt: row.createdAt,
        attachment: attachmentMetadata(row)
    }));
}

function parseRequestId(value) {
    if (typeof value !== "string" || !/^\d{1,15}$/.test(value)) {
        return null;
    }
    const id = Number(value);
    return Number.isSafeInteger(id) && id >= 1 ? id : null;
}

function createApp({ db, jwtSecret, cookieSecure = false, trustProxy = false, uploadDir }) {
    if (!db) {
        throw new Error("A connected SQLite database is required.");
    }
    if (typeof jwtSecret !== "string" || jwtSecret.length < 32) {
        throw new Error("JWT secret must be at least 32 characters.");
    }

    const app = express();
    const root = path.resolve(__dirname, "..");
    // Uploaded files are kept outside every statically served folder and are only ever returned
    // through the owner-checked download route below.
    const attachmentDirectory = path.resolve(uploadDir || process.env.UPLOAD_DIR
        || path.join(os.tmpdir(), "staffhub-uploads"));
    fs.mkdirSync(attachmentDirectory, { recursive: true });
    const attachmentUpload = multer({
        storage: multer.memoryStorage(),
        defParamCharset: "utf8",
        limits: {
            fileSize: MAX_ATTACHMENT_BYTES,
            files: 1,
            fields: 5,
            fieldSize: 1024,
            parts: 6,
            headerPairs: 20
        }
    }).single("file");
    const cookieOptions = {
        httpOnly: true,
        secure: cookieSecure,
        sameSite: "strict",
        // "/" (not "/api") so the browser also sends the session to the server-guarded HTML pages.
        path: "/",
        maxAge: TOKEN_TTL_SECONDS * 1000
    };

    app.disable("x-powered-by");
    if (trustProxy) {
        // Hosted behind one TLS-terminating proxy (Vercel edge): trust it so req.protocol is "https",
        // Secure cookies are sent and rate limiting uses the real client IP.
        app.set("trust proxy", 1);
    }
    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                "default-src": ["'self'"],
                "base-uri": ["'self'"],
                "form-action": ["'self'"],
                "frame-ancestors": ["'none'"],
                "object-src": ["'none'"],
                "script-src": ["'self'"],
                "style-src": ["'self'"],
                "img-src": ["'self'", "data:"]
            }
        },
        crossOriginEmbedderPolicy: false
    }));
    app.use(express.json({ limit: "10kb" }));
    app.use(cookieParser());
    app.use("/api", (req, res, next) => {
        res.set("Cache-Control", "no-store");
        if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && req.get("origin")) {
            const expectedOrigin = `${req.protocol}://${req.get("host")}`;
            if (req.get("origin") !== expectedOrigin) {
                return res.status(403).json({ error: "Request origin is not allowed." });
            }
        }
        next();
    });

    // Returns the signed-in user for a valid session cookie, or null for a missing/invalid/expired one.
    function sessionUser(req) {
        const token = req.cookies[COOKIE_NAME];
        if (!token) {
            return null;
        }
        try {
            const claims = jwt.verify(token, jwtSecret, {
                issuer: JWT_ISSUER,
                audience: JWT_AUDIENCE,
                algorithms: ["HS256"]
            });
            if (typeof claims.sub !== "string" || !/^\d+$/.test(claims.sub)) {
                return null;
            }
            return publicUser(db, Number(claims.sub)) || null;
        } catch (error) {
            if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
                return null;
            }
            throw error;
        }
    }

    function requireAuth(req, res, next) {
        let user;
        try {
            user = sessionUser(req);
        } catch (error) {
            return next(error);
        }
        if (!user) {
            return res.status(401).json({ error: "Authentication required." });
        }
        req.user = user;
        next();
    }

    // Protected HTML pages send signed-out visitors to the login page instead of a raw JSON error.
    function requirePageAuth(req, res, next) {
        let user;
        try {
            user = sessionUser(req);
        } catch (error) {
            return next(error);
        }
        if (!user) {
            res.set("Cache-Control", "no-store");
            return res.redirect(302, "/login.html");
        }
        req.user = user;
        next();
    }

    function requireRole(...roles) {
        return (req, res, next) => {
            if (!roles.includes(req.user.role)) {
                return res.status(403).json({ error: "You do not have permission to perform this operation." });
            }
            next();
        };
    }

    app.get("/api/health", (req, res) => {
        res.json({ status: "ok", database: db.open ? "connected" : "unavailable" });
    });

    app.post("/api/auth/login", rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        // Only failed attempts count, so legitimate sign-ins never lock a user out while
        // password guessing is still blocked after 10 failures in 15 minutes.
        skipSuccessfulRequests: true,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Too many login attempts. Try again later." }
    }), (req, res) => {
        const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        if (email.length > 254 || !EMAIL_PATTERN.test(email) || !password
            || password.length > 128 || Buffer.byteLength(password, "utf8") > 72) {
            return res.status(401).json({ error: "Invalid email or password." });
        }

        const user = db.prepare("SELECT id, email, password_hash AS passwordHash FROM users WHERE email = ?").get(email);
        const passwordMatches = user && bcrypt.compareSync(password, user.passwordHash);
        if (!passwordMatches) {
            return res.status(401).json({ error: "Invalid email or password." });
        }

        const token = jwt.sign({}, jwtSecret, {
            subject: String(user.id),
            issuer: JWT_ISSUER,
            audience: JWT_AUDIENCE,
            expiresIn: TOKEN_TTL_SECONDS,
            algorithm: "HS256"
        });
        res.cookie(COOKIE_NAME, token, cookieOptions);
        res.json({ authenticated: true, expiresIn: TOKEN_TTL_SECONDS, user: publicUser(db, user.id) });
    });

    app.post("/api/auth/logout", (req, res) => {
        const { maxAge, ...clearOptions } = cookieOptions;
        res.clearCookie(COOKIE_NAME, clearOptions);
        res.json({ authenticated: false });
    });

    app.get("/api/me", requireAuth, (req, res) => {
        res.json({ user: req.user });
    });

    app.get("/api/portal", requireAuth, (req, res) => {
        const profile = db.prepare(`
            SELECT id AS employeeId, name, email, department, designation, join_date AS joinDate, status
            FROM employees WHERE id = ?
        `).get(req.user.employeeId);
        const balances = db.prepare(`
            SELECT annual, sick, casual FROM leave_balances WHERE user_id = ?
        `).get(req.user.id) || { annual: 0, sick: 0, casual: 0 };
        const announcements = db.prepare(`
            SELECT title, body, published_on AS publishedOn
            FROM announcements ORDER BY published_on DESC, id DESC
        `).all();
        res.json({ profile, balances, announcements });
    });

    app.get("/api/employees", requireAuth, (req, res) => {
        res.json({ employees: employeeRows(db, req.query.sort === "recent") });
    });

    app.get("/api/employees/:id", requireAuth, (req, res) => {
        const employee = db.prepare(`
            SELECT id, name, email, department, designation, join_date AS joinDate, status, created_at AS createdAt
            FROM employees WHERE id = ?
        `).get(req.params.id.toUpperCase());
        if (!employee) {
            return res.status(404).json({ error: "Employee not found." });
        }
        res.json({ employee });
    });

    app.post("/api/employees", requireAuth, requireRole("HR", "Admin"), (req, res, next) => {
        const result = validateEmployee(req.body, db);
        if (result.error) {
            return res.status(result.status || 400).json({ error: result.error, field: result.field });
        }

        try {
            const employee = result.employee;
            db.prepare(`
                INSERT INTO employees (id, name, email, department, designation, join_date, status)
                VALUES (@id, @name, @email, @department, @designation, @joinDate, @status)
            `).run(employee);
            res.status(201).json({ employee });
        } catch (error) {
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                return res.status(409).json({ error: "That employee ID or work email is already in use." });
            }
            next(error);
        }
    });

    app.get("/api/leave-requests", requireAuth, (req, res) => {
        res.json({ requests: leaveRequestRows(db, req.user.id) });
    });

    app.post("/api/leave-requests", requireAuth, (req, res, next) => {
        const { type, startDate, endDate } = req.body || {};
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
        const today = new Date().toISOString().slice(0, 10);
        if (!["Annual", "Sick", "Casual"].includes(type)
            || !isValidCalendarDate(startDate)
            || !isValidCalendarDate(endDate)
            || startDate < today
            || endDate < startDate
            || reason.length > 200
            || (reason.length > 0 && reason.length < 3)) {
            return res.status(400).json({ error: "Enter a valid leave type, date range and optional reason." });
        }

        try {
            const result = db.prepare(`
                INSERT INTO leave_requests (user_id, type, start_date, end_date, reason)
                VALUES (?, ?, ?, ?, ?)
            `).run(req.user.id, type, startDate, endDate, reason);
            const [request] = leaveRequestRows(db, req.user.id, Number(result.lastInsertRowid));
            res.status(201).json({ request });
        } catch (error) {
            next(error);
        }
    });

    app.delete("/api/leave-requests/:id", requireAuth, (req, res, next) => {
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id < 1) {
            return res.status(400).json({ error: "Leave request ID is invalid." });
        }
        try {
            const cancel = db.transaction(() => {
                const attachment = db.prepare(`
                    SELECT leave_attachments.stored_name AS storedName
                    FROM leave_attachments
                    JOIN leave_requests ON leave_requests.id = leave_attachments.leave_request_id
                    WHERE leave_requests.id = ? AND leave_requests.user_id = ? AND leave_requests.status = 'Pending'
                `).get(id, req.user.id);
                // ON DELETE CASCADE removes the attachment row together with the request.
                const result = db.prepare(`
                    DELETE FROM leave_requests
                    WHERE id = ? AND user_id = ? AND status = 'Pending'
                `).run(id, req.user.id);
                return { deleted: result.changes > 0, storedName: attachment?.storedName };
            });
            const outcome = cancel();
            if (!outcome.deleted) {
                return res.status(404).json({ error: "Pending leave request not found." });
            }
            if (outcome.storedName && STORED_NAME_PATTERN.test(outcome.storedName)) {
                fs.rmSync(path.join(attachmentDirectory, outcome.storedName), { force: true });
            }
            res.json({ deleted: true });
        } catch (error) {
            next(error);
        }
    });

    app.post("/api/leave-requests/:id/attachment", requireAuth, (req, res, next) => {
        const id = parseRequestId(req.params.id);
        // Ownership and status are checked before the body is read. Requests that are missing,
        // owned by someone else or no longer pending all receive the same 404 (no existence leak).
        const request = id && db.prepare(`
            SELECT leave_requests.id,
                EXISTS (SELECT 1 FROM leave_attachments WHERE leave_request_id = leave_requests.id) AS hasAttachment
            FROM leave_requests
            WHERE leave_requests.id = ? AND leave_requests.user_id = ? AND leave_requests.status = 'Pending'
        `).get(id, req.user.id);
        if (!request) {
            return res.status(404).json({ error: "Pending leave request not found." });
        }
        if (request.hasAttachment) {
            return res.status(409).json({ error: "This leave request already has an attachment." });
        }

        attachmentUpload(req, res, (uploadError) => {
            if (uploadError) {
                if (uploadError.code === "LIMIT_FILE_SIZE") {
                    return res.status(413).json({ error: "File is too large. The maximum size is 2 MB." });
                }
                return res.status(400).json({ error: "Upload exactly one file in the \"file\" field." });
            }
            if (!req.file || !Buffer.isBuffer(req.file.buffer)) {
                return res.status(400).json({ error: "Upload exactly one file in the \"file\" field." });
            }

            const detected = detectAttachmentType(req.file.buffer);
            if (!detected) {
                return res.status(415).json({ error: UNSUPPORTED_FILE_ERROR });
            }
            const originalName = sanitiseOriginalName(req.file.originalname);
            if (!detected.extensions.includes(path.extname(originalName).toLowerCase())) {
                return res.status(415).json({ error: "The file extension does not match the file contents." });
            }

            const storedName = crypto.randomUUID();
            const storedPath = path.join(attachmentDirectory, storedName);
            try {
                // "wx" refuses to overwrite an existing file; the name is server-generated only.
                fs.writeFileSync(storedPath, req.file.buffer, { flag: "wx", mode: 0o600 });
            } catch (error) {
                return next(error);
            }

            const attachment = {
                leaveRequestId: request.id,
                userId: req.user.id,
                storedName,
                originalName,
                mimeType: detected.mimeType,
                sizeBytes: req.file.buffer.length,
                sha256: crypto.createHash("sha256").update(req.file.buffer).digest("hex")
            };
            try {
                db.prepare(`
                    INSERT INTO leave_attachments
                        (leave_request_id, user_id, stored_name, original_name, mime_type, size_bytes, sha256)
                    SELECT @leaveRequestId, @userId, @storedName, @originalName, @mimeType, @sizeBytes, @sha256
                    WHERE EXISTS (
                        SELECT 1 FROM leave_requests
                        WHERE id = @leaveRequestId AND user_id = @userId AND status = 'Pending'
                    )
                `).run(attachment);
            } catch (error) {
                fs.rmSync(storedPath, { force: true });
                if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
                    return res.status(409).json({ error: "This leave request already has an attachment." });
                }
                return next(error);
            }
            const saved = db.prepare(`
                SELECT original_name AS attachmentName, mime_type AS attachmentType,
                    size_bytes AS attachmentSize, uploaded_at AS attachmentUploadedAt
                FROM leave_attachments WHERE stored_name = ?
            `).get(storedName);
            if (!saved) {
                // The request was cancelled while the file was being received.
                fs.rmSync(storedPath, { force: true });
                return res.status(404).json({ error: "Pending leave request not found." });
            }
            res.status(201).json({ attachment: attachmentMetadata(saved) });
        });
    });

    app.get("/api/leave-requests/:id/attachment", requireAuth, (req, res, next) => {
        const id = parseRequestId(req.params.id);
        const attachment = id && db.prepare(`
            SELECT leave_attachments.stored_name AS storedName, leave_attachments.original_name AS originalName,
                leave_attachments.mime_type AS mimeType
            FROM leave_attachments
            JOIN leave_requests ON leave_requests.id = leave_attachments.leave_request_id
            WHERE leave_attachments.leave_request_id = ?
                AND leave_attachments.user_id = ? AND leave_requests.user_id = ?
        `).get(id, req.user.id, req.user.id);
        if (!attachment || !STORED_NAME_PATTERN.test(attachment.storedName)
            || !ATTACHMENT_TYPES.some((type) => type.mimeType === attachment.mimeType)) {
            return res.status(404).json({ error: "Attachment not found." });
        }

        let content;
        try {
            content = fs.readFileSync(path.join(attachmentDirectory, attachment.storedName));
        } catch (error) {
            if (error.code === "ENOENT") {
                return res.status(404).json({ error: "Attachment not found." });
            }
            return next(error);
        }
        // res.attachment() sets an RFC 6266/5987-encoded Content-Disposition: attachment header;
        // the Content-Type then comes from the magic-byte check, never from the filename.
        res.attachment(sanitiseOriginalName(attachment.originalName));
        res.set({
            "Content-Type": attachment.mimeType,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
            "Content-Security-Policy": "default-src 'none'; sandbox"
        });
        res.send(content);
    });

    app.get(["/", "/index.html", "/login.html"], (req, res, next) => {
        const publicPages = { "/": "index.html", "/index.html": "index.html", "/login.html": "login.html" };
        res.sendFile(path.join(root, publicPages[req.path]));
    });
    app.get("/portal.html", requirePageAuth, (req, res) => res.sendFile(path.join(root, "portal.html")));
    app.get("/directory.html", requirePageAuth, (req, res) => res.sendFile(path.join(root, "directory.html")));
    app.get("/add-employee.html", requirePageAuth, requireRole("HR", "Admin"), (req, res) =>
        res.sendFile(path.join(root, "add-employee.html")));
    app.get("/404.html", (req, res) => res.sendFile(path.join(root, "404.html")));
    app.use("/css", express.static(path.join(root, "css"), { index: false, dotfiles: "deny" }));
    app.use("/js", express.static(path.join(root, "js"), { index: false, dotfiles: "deny" }));
    app.use("/api", (req, res) => res.status(404).json({ error: "API endpoint not found." }));
    app.use((req, res) => res.status(404).sendFile(path.join(root, "404.html")));
    app.use((error, req, res, next) => {
        if (res.headersSent) {
            return next(error);
        }
        if (error && error.status === 413) {
            return res.status(413).json({ error: "Request body is too large." });
        }
        if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
            return res.status(400).json({ error: "Request body must be valid JSON." });
        }
        console.error("Request failed:", error.message);
        res.status(500).json({ error: "An unexpected server error occurred." });
    });

    return app;
}

module.exports = { createApp };
