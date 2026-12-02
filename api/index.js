"use strict";

// Vercel serverless entry point. Every request (pages, static assets and /api/*) is routed here by
// vercel.json, so the same Express security middleware (auth, roles, CSP, validation) protects the
// whole site. Vercel only allows writes to /tmp, so the demo SQLite database and uploaded files live
// there and are recreated from the schema + fictional seed data when a new function instance starts.

const os = require("node:os");
const path = require("node:path");
const { openDatabase, seedDatabase } = require("../database");
const { createApp } = require("../server/app");

// Fixed signing secret for the public classroom demo (all accounts and data are fictional).
// Vercel runs several function instances at once; a per-instance random secret meant a session
// signed by one instance was rejected by another, which logged users out right after sign-in.
// Every instance must share one secret. A real deployment sets JWT_SECRET in the environment.
const DEMO_JWT_SECRET = "staffhub-public-classroom-demo-secret-2026-not-for-production";

const tmp = os.tmpdir();
let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
    jwtSecret = DEMO_JWT_SECRET;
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
