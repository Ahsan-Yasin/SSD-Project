"use strict";

// Vercel serverless entry point. Every request (pages, static assets and /api/*) is routed here by
// vercel.json, so the same Express security middleware (auth, roles, CSP, validation) protects the
// whole site. Vercel only allows writes to /tmp, so the demo SQLite database and uploaded files live
// there and are recreated from the schema + fictional seed data when a new function instance starts.

const crypto = require("node:crypto");
const os = require("node:os");
const path = require("node:path");
const { openDatabase, seedDatabase } = require("../database");
const { createApp } = require("../server/app");

const tmp = os.tmpdir();
let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
    // Never commit a secret to the repository. Without JWT_SECRET configured in Vercel, fall back to a
    // per-instance random secret: still unguessable, but sessions end when the instance is recycled.
    jwtSecret = crypto.randomBytes(48).toString("base64url");
    console.warn("JWT_SECRET is not configured; using a random per-instance secret.");
}

const db = openDatabase(process.env.DATABASE_PATH || path.join(tmp, "staffhub.sqlite"));
seedDatabase(db);

module.exports = createApp({
    db,
    jwtSecret,
    cookieSecure: true,
    trustProxy: true,
    uploadDir: process.env.UPLOAD_DIR || path.join(tmp, "staffhub-uploads")
});
