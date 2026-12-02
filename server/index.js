"use strict";

const crypto = require("node:crypto");
const path = require("node:path");
const { openDatabase, seedDatabase } = require("../database");
const { createApp } = require("./app");

const production = process.env.NODE_ENV === "production";
let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
    if (production) {
        throw new Error("JWT_SECRET must be configured in production.");
    }
    jwtSecret = crypto.randomBytes(48).toString("base64url");
    console.warn("Using a temporary development JWT secret; sessions expire when the server restarts.");
}
if (jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters.");
}

const databasePath = path.resolve(process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "staffhub.sqlite"));
const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(path.dirname(databasePath), "uploads"));
const db = openDatabase(databasePath);
seedDatabase(db);
const app = createApp({
    db,
    jwtSecret,
    uploadDir,
    cookieSecure: production,
    trustProxy: production || process.env.TRUST_PROXY === "1"
});
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || (production ? "0.0.0.0" : "127.0.0.1");

const server = app.listen(port, host, () => {
    console.log(`StaffHub is running at http://${host}:${port}`);
    if (!production) {
        console.log("Demo HR login: hr@staffhub.example / StaffHubAdmin!2026");
        console.log("Demo employee login: samira.malik@staffhub.example / StaffHubUser!2026");
        console.log("Second demo employee: bilal.ahmed@staffhub.example / StaffHubUser!2026");
    }
});

function shutdown() {
    server.close(() => {
        db.close();
        process.exit(0);
    });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
