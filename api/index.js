"use strict";

// Vercel serverless entry point. Every request (pages, static assets and /api/*) is routed here by
// vercel.json, so the same Express security middleware (auth, roles, CSP, validation) protects the
// whole site. All data lives in one shared MongoDB database (MONGODB_URI), so every function
// instance sees the same employees, leave requests and attachments.

const { connectDatabase, seedDatabase } = require("../database");
const { createApp } = require("../server/app");

// Fixed signing secret for the public classroom demo (all accounts and data are fictional).
// Vercel runs several function instances at once; every instance must share one secret or a
// session signed by one instance is rejected by another. A real deployment sets JWT_SECRET.
const DEMO_JWT_SECRET = "staffhub-public-classroom-demo-secret-2026-not-for-production";

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
    jwtSecret = DEMO_JWT_SECRET;
}

const { db } = connectDatabase();

// Seed once per instance; if it fails (e.g. a network blip) the next request retries.
let readyPromise = null;
function ready() {
    if (!readyPromise) {
        readyPromise = seedDatabase(db).catch((error) => {
            readyPromise = null;
            throw error;
        });
    }
    return readyPromise;
}

module.exports = createApp({
    db,
    jwtSecret,
    cookieSecure: true,
    trustProxy: true,
    ready
});
