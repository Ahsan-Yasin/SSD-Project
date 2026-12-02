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
const { nextSequence, timestamp } = require("../database");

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

async function publicUser(db, userId) {
    const user = await db.collection("users").findOne({ _id: userId }, { projection: { passwordHash: 0 } });
    if (!user) return undefined;
    const employee = await db.collection("employees").findOne({ _id: user.employeeId });
    if (!employee) return undefined;
    return { id: user._id, email: user.email, role: user.role, employeeId: employee._id,
        name: employee.name, department: employee.department, designation: employee.designation };
}

function toEmployee(doc) {
    return { id: doc._id, name: doc.name, email: doc.email, department: doc.department,
        designation: doc.designation, joinDate: doc.joinDate, status: doc.status, createdAt: doc.createdAt };
}

async function employeeRows(db, recent = false) {
    const cursor = db.collection("employees").find({});
    const rows = recent
        ? await cursor.sort({ createdAt: -1, _id: 1 }).toArray()
        : await cursor.sort({ name: 1 }).collation({ locale: "en", strength: 2 }).toArray();
    return rows.map(toEmployee);
}

function attachmentMetadata(attachment) {
    if (!attachment || !attachment.originalName) return null;
    return { originalName: attachment.originalName, mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes, uploadedAt: attachment.uploadedAt };
}

async function leaveRequestRows(db, userId, requestId) {
    const filter = { userId };
    if (requestId !== undefined && requestId !== null) filter._id = requestId;
    const rows = await db.collection("leaveRequests")
        .find(filter, { projection: { "attachment.data": 0 } })
        .sort({ createdAt: -1, _id: -1 }).toArray();
    return rows.map((row) => ({ id: row._id, type: row.type, start: row.startDate, end: row.endDate,
        reason: row.reason, status: row.status, createdAt: row.createdAt, attachment: attachmentMetadata(row.attachment) }));
}

function isValidCalendarDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const timestamp = Date.parse(`${value}T00:00:00.000Z`);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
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

function parseRequestId(value) {
    if (typeof value !== "string" || !/^\d{1,15}$/.test(value)) {
        return null;
    }
    const id = Number(value);
    return Number.isSafeInteger(id) && id >= 1 ? id : null;
}

async function validateEmployee(input, db) {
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

    const duplicates = await db.collection("employees").find({ $or: [{ _id: id }, { emailLower: email }] }).toArray();
    const duplicate = {
        duplicateId: duplicates.some((row) => row._id === id),
        duplicateEmail: duplicates.some((row) => row.emailLower === email)
    };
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

function createApp({ db, jwtSecret, cookieSecure = false, trustProxy = false, ready }) {
    if (!db) {
        throw new Error("A MongoDB database is required.");
    }
    if (typeof jwtSecret !== "string" || jwtSecret.length < 32) {
        throw new Error("JWT secret must be at least 32 characters.");
    }

    const app = express();
    const root = path.resolve(__dirname, "..");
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
    // Wait for the shared MongoDB connection and seed data before handling a request.
    app.use(async (req, res, next) => {
        if (ready) await ready();
        next();
    });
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
    async function sessionUser(req) {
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
            return (await publicUser(db, Number(claims.sub))) || null;
        } catch (error) {
            if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
                return null;
            }
            throw error;
        }
    }

    async function requireAuth(req, res, next) {
        let user;
        try {
            user = await sessionUser(req);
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
    async function requirePageAuth(req, res, next) {
        let user;
        try {
            user = await sessionUser(req);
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

    app.get("/api/health", async (req, res) => {
        let connected = false;
        try {
            await db.command({ ping: 1 });
            connected = true;
        } catch {
            connected = false;
        }
        res.json({ status: "ok", database: connected ? "connected" : "unavailable" });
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
    }), async (req, res) => {
        const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        if (email.length > 254 || !EMAIL_PATTERN.test(email) || !password
            || password.length > 128 || Buffer.byteLength(password, "utf8") > 72) {
            return res.status(401).json({ error: "Invalid email or password." });
        }

        const user = await db.collection("users").findOne({ email });
        const passwordMatches = user && bcrypt.compareSync(password, user.passwordHash);
        if (!passwordMatches) {
            return res.status(401).json({ error: "Invalid email or password." });
        }

        const token = jwt.sign({}, jwtSecret, {
            subject: String(user._id),
            issuer: JWT_ISSUER,
            audience: JWT_AUDIENCE,
            expiresIn: TOKEN_TTL_SECONDS,
            algorithm: "HS256"
        });
        res.cookie(COOKIE_NAME, token, cookieOptions);
        res.json({ authenticated: true, expiresIn: TOKEN_TTL_SECONDS, user: await publicUser(db, user._id) });
    });

    app.post("/api/auth/logout", (req, res) => {
        const { maxAge, ...clearOptions } = cookieOptions;
        res.clearCookie(COOKIE_NAME, clearOptions);
        res.json({ authenticated: false });
    });

    app.get("/api/me", requireAuth, (req, res) => {
        res.json({ user: req.user });
    });

    app.get("/api/portal", requireAuth, async (req, res) => {
        const employee = await db.collection("employees").findOne({ _id: req.user.employeeId });
        const profile = employee && { employeeId: employee._id, name: employee.name, email: employee.email,
            department: employee.department, designation: employee.designation, joinDate: employee.joinDate, status: employee.status };
        const user = await db.collection("users").findOne({ _id: req.user.id }, { projection: { balances: 1 } });
        const balances = user?.balances || { annual: 0, sick: 0, casual: 0 };
        const announcements = (await db.collection("announcements").find({}).sort({ publishedOn: -1, _id: -1 }).toArray())
            .map((item) => ({ title: item.title, body: item.body, publishedOn: item.publishedOn }));
        res.json({ profile, balances, announcements });
    });

    app.get("/api/employees", requireAuth, async (req, res) => {
        res.json({ employees: await employeeRows(db, req.query.sort === "recent") });
    });

    app.get("/api/employees/:id", requireAuth, async (req, res) => {
        const found = await db.collection("employees").findOne({ _id: String(req.params.id).toUpperCase() });
        const employee = found && toEmployee(found);
        if (!employee) {
            return res.status(404).json({ error: "Employee not found." });
        }
        res.json({ employee });
    });

    app.post("/api/employees", requireAuth, requireRole("HR", "Admin"), async (req, res, next) => {
        const result = await validateEmployee(req.body, db);
        if (result.error) {
            return res.status(result.status || 400).json({ error: result.error, field: result.field });
        }

        try {
            const employee = result.employee;
            await db.collection("employees").insertOne({ _id: employee.id, name: employee.name, email: employee.email,
                emailLower: employee.email.toLowerCase(), department: employee.department, designation: employee.designation,
                joinDate: employee.joinDate, status: employee.status, createdAt: timestamp() });
            res.status(201).json({ employee });
        } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({ error: "That employee ID or work email is already in use." });
            }
            next(error);
        }
    });

    app.get("/api/leave-requests", requireAuth, async (req, res) => {
        res.json({ requests: await leaveRequestRows(db, req.user.id) });
    });

    app.post("/api/leave-requests", requireAuth, async (req, res, next) => {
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
            const id = await nextSequence(db, "leaveRequests");
            await db.collection("leaveRequests").insertOne({ _id: id, userId: req.user.id, type, startDate, endDate,
                reason, status: "Pending", createdAt: timestamp(), attachment: null });
            const [request] = await leaveRequestRows(db, req.user.id, id);
            res.status(201).json({ request });
        } catch (error) {
            next(error);
        }
    });

    app.delete("/api/leave-requests/:id", requireAuth, async (req, res, next) => {
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id < 1) {
            return res.status(400).json({ error: "Leave request ID is invalid." });
        }
        try {
            // The attachment is stored inside the request document, so it is deleted with it.
            const result = await db.collection("leaveRequests").deleteOne({ _id: id, userId: req.user.id, status: "Pending" });
            if (result.deletedCount === 0) {
                return res.status(404).json({ error: "Pending leave request not found." });
            }
            res.json({ deleted: true });
        } catch (error) {
            next(error);
        }
    });

    app.post("/api/leave-requests/:id/attachment", requireAuth, async (req, res, next) => {
        const id = parseRequestId(req.params.id);
        // Ownership and status are checked before the body is read. Requests that are missing,
        // owned by someone else or no longer pending all receive the same 404 (no existence leak).
        const found = id && await db.collection("leaveRequests").findOne(
            { _id: id, userId: req.user.id, status: "Pending" }, { projection: { "attachment.data": 0 } });
        const request = found && { id: found._id, hasAttachment: Boolean(found.attachment && found.attachment.originalName) };
        if (!request) {
            return res.status(404).json({ error: "Pending leave request not found." });
        }
        if (request.hasAttachment) {
            return res.status(409).json({ error: "This leave request already has an attachment." });
        }

        attachmentUpload(req, res, async (uploadError) => {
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

            const attachment = {
                originalName,
                mimeType: detected.mimeType,
                sizeBytes: req.file.buffer.length,
                sha256: crypto.createHash("sha256").update(req.file.buffer).digest("hex"),
                uploadedAt: timestamp(),
                data: req.file.buffer
            };
            try {
                // Stored in MongoDB (never on the web server's disk); only set while pending and empty.
                const result = await db.collection("leaveRequests").updateOne(
                    { _id: request.id, userId: req.user.id, status: "Pending", attachment: null },
                    { $set: { attachment } }
                );
                if (result.matchedCount === 0) {
                    const stillThere = await db.collection("leaveRequests").findOne(
                        { _id: request.id, userId: req.user.id, status: "Pending" }, { projection: { _id: 1 } });
                    return stillThere
                        ? res.status(409).json({ error: "This leave request already has an attachment." })
                        : res.status(404).json({ error: "Pending leave request not found." });
                }
            } catch (error) {
                return next(error);
            }
            res.status(201).json({ attachment: attachmentMetadata(attachment) });
        });
    });

    app.get("/api/leave-requests/:id/attachment", requireAuth, async (req, res) => {
        const id = parseRequestId(req.params.id);
        const found = id && await db.collection("leaveRequests").findOne({ _id: id, userId: req.user.id });
        const attachment = found && found.attachment;
        if (!attachment || !attachment.data
            || !ATTACHMENT_TYPES.some((type) => type.mimeType === attachment.mimeType)) {
            return res.status(404).json({ error: "Attachment not found." });
        }
        const content = Buffer.from(attachment.data.buffer || attachment.data);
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
    app.get("/add-employee.html", requirePageAuth, (req, res) => {
        if (!["HR", "Admin"].includes(req.user.role)) {
            // Access is still denied server-side; the browser is just sent somewhere useful.
            res.set("Cache-Control", "no-store");
            return res.redirect(302, "/portal.html");
        }
        res.sendFile(path.join(root, "add-employee.html"));
    });
    app.get("/404.html", (req, res) => res.sendFile(path.join(root, "404.html")));
    app.get("/security-tests.html", (req, res) => res.sendFile(path.join(root, "security-tests.html")));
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
