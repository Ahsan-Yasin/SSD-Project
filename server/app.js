"use strict";

const path = require("node:path");
const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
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

function createApp({ db, jwtSecret, cookieSecure = false, trustProxy = false }) {
    if (!db) {
        throw new Error("A connected SQLite database is required.");
    }
    if (typeof jwtSecret !== "string" || jwtSecret.length < 32) {
        throw new Error("JWT secret must be at least 32 characters.");
    }

    const app = express();
    const root = path.resolve(__dirname, "..");
    const cookieOptions = {
        httpOnly: true,
        secure: cookieSecure,
        sameSite: "strict",
        path: "/api",
        maxAge: TOKEN_TTL_SECONDS * 1000
    };

    app.disable("x-powered-by");
    if (trustProxy) {
        // Hosted behind one TLS-terminating proxy (Railway): trust it so req.protocol is "https",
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

    function requireAuth(req, res, next) {
        const token = req.cookies[COOKIE_NAME];
        if (!token) {
            return res.status(401).json({ error: "Authentication required." });
        }

        try {
            const claims = jwt.verify(token, jwtSecret, {
                issuer: JWT_ISSUER,
                audience: JWT_AUDIENCE,
                algorithms: ["HS256"]
            });
            if (typeof claims.sub !== "string" || !/^\d+$/.test(claims.sub)) {
                return res.status(401).json({ error: "Authentication required." });
            }
            const user = publicUser(db, Number(claims.sub));
            if (!user) {
                return res.status(401).json({ error: "Authentication required." });
            }
            req.user = user;
            next();
        } catch (error) {
            if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
                return res.status(401).json({ error: "Authentication required." });
            }
            next(error);
        }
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
        const requests = db.prepare(`
            SELECT id, type, start_date AS start, end_date AS end, reason, status, created_at AS createdAt
            FROM leave_requests WHERE user_id = ?
            ORDER BY created_at DESC, id DESC
        `).all(req.user.id);
        res.json({ requests });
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
            const request = db.prepare(`
                SELECT id, type, start_date AS start, end_date AS end, reason, status, created_at AS createdAt
                FROM leave_requests WHERE id = ? AND user_id = ?
            `).get(result.lastInsertRowid, req.user.id);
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
            const result = db.prepare(`
                DELETE FROM leave_requests
                WHERE id = ? AND user_id = ? AND status = 'Pending'
            `).run(id, req.user.id);
            if (result.changes === 0) {
                return res.status(404).json({ error: "Pending leave request not found." });
            }
            res.json({ deleted: true });
        } catch (error) {
            next(error);
        }
    });

    app.get(["/", "/index.html", "/login.html"], (req, res, next) => {
        const publicPages = { "/": "index.html", "/index.html": "index.html", "/login.html": "login.html" };
        res.sendFile(path.join(root, publicPages[req.path]));
    });
    app.get("/portal.html", requireAuth, (req, res) => res.sendFile(path.join(root, "portal.html")));
    app.get("/directory.html", requireAuth, (req, res) => res.sendFile(path.join(root, "directory.html")));
    app.get("/add-employee.html", requireAuth, requireRole("HR", "Admin"), (req, res) =>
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
