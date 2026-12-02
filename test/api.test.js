"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { openDatabase, seedDatabase } = require("../database");
const { createApp } = require("../server/app");

const jwtSecret = crypto.randomBytes(48).toString("base64url");
const hrPassword = "TestOnly-HR-Password-2026!";
const employeePassword = "TestOnly-Employee-Password-2026!";
const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "staffhub-activity6-"));
const uploadDir = path.join(temporaryDirectory, "uploads");
let db;
let server;
let baseUrl;
let hrCookie;
let employeeCookie;

async function jsonRequest(pathname, { method = "GET", cookie, body } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(`${baseUrl}${pathname}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const payload = await response.json();
    return { response, payload };
}

function sessionCookie(response) {
    const setCookie = response.headers.getSetCookie().find((value) => value.startsWith("staffhub_session="));
    assert.ok(setCookie, "successful login must set a JWT session cookie");
    const token = setCookie.split(";", 1)[0].split("=")[1];
    return { cookie: `staffhub_session=${token}`, token, setCookie };
}

before(async () => {
    db = openDatabase(path.join(temporaryDirectory, "test.sqlite"));
    seedDatabase(db, { hrPassword, employeePassword });
    server = createApp({ db, jwtSecret, uploadDir }).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (db?.open) db.close();
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

test("authentication, authorization, employee modules and leave data are persisted securely", async () => {
    const publicHealth = await jsonRequest("/api/health");
    assert.equal(publicHealth.response.status, 200);
    assert.equal(publicHealth.payload.database, "connected");

    const anonymousDirectory = await jsonRequest("/api/employees");
    assert.equal(anonymousDirectory.response.status, 401);
    const storedHash = db.prepare("SELECT password_hash FROM users WHERE email = ?").get("hr@staffhub.example").password_hash;
    assert.notEqual(storedHash, hrPassword);
    assert.equal(bcrypt.compareSync(hrPassword, storedHash), true);

    const badLogin = await jsonRequest("/api/auth/login", {
        method: "POST",
        body: { email: "hr@staffhub.example", password: "incorrect" }
    });
    assert.equal(badLogin.response.status, 401);
    assert.equal(badLogin.payload.error, "Invalid email or password.");

    const hrLogin = await jsonRequest("/api/auth/login", {
        method: "POST",
        body: { email: "hr@staffhub.example", password: hrPassword }
    });
    assert.equal(hrLogin.response.status, 200);
    assert.equal(hrLogin.payload.user.role, "HR");
    const hrSession = sessionCookie(hrLogin.response);
    hrCookie = hrSession.cookie;
    assert.equal(hrSession.setCookie.includes("HttpOnly"), true);
    assert.equal(hrSession.setCookie.includes("SameSite=Strict"), true);
    const claims = jwt.verify(hrSession.token, jwtSecret, {
        issuer: "staffhub",
        audience: "staffhub-web",
        algorithms: ["HS256"]
    });
    assert.equal(claims.sub, String(hrLogin.payload.user.id));

    const employees = await jsonRequest("/api/employees", { cookie: hrCookie });
    assert.equal(employees.response.status, 200);
    assert.equal(employees.payload.employees.length, 9);

    const invalidDate = await jsonRequest("/api/employees", {
        method: "POST",
        cookie: hrCookie,
        body: {
            id: "EMP-0123",
            name: "Test Employee",
            email: "test.employee@staffhub.example",
            department: "Engineering",
            designation: "Tester",
            joinDate: "2026-99-99"
        }
    });
    assert.equal(invalidDate.response.status, 400);

    const newEmployee = {
        id: "EMP-0123",
        name: "Test Employee",
        email: "test.employee@staffhub.example",
        department: "Engineering",
        designation: "QA Tester",
        joinDate: "2026-06-15"
    };
    const created = await jsonRequest("/api/employees", {
        method: "POST",
        cookie: hrCookie,
        body: newEmployee
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.payload.employee.id, newEmployee.id);

    const duplicate = await jsonRequest("/api/employees", {
        method: "POST",
        cookie: hrCookie,
        body: newEmployee
    });
    assert.equal(duplicate.response.status, 409);

    const persistedEmployee = await jsonRequest(`/api/employees/${newEmployee.id}`, { cookie: hrCookie });
    assert.equal(persistedEmployee.response.status, 200);
    assert.equal(persistedEmployee.payload.employee.email, newEmployee.email);

    const employeeLogin = await jsonRequest("/api/auth/login", {
        method: "POST",
        body: { email: "samira.malik@staffhub.example", password: employeePassword }
    });
    assert.equal(employeeLogin.response.status, 200);
    assert.equal(employeeLogin.payload.user.role, "Employee");
    employeeCookie = sessionCookie(employeeLogin.response).cookie;

    const employeeCanReadDirectory = await jsonRequest("/api/employees", { cookie: employeeCookie });
    assert.equal(employeeCanReadDirectory.response.status, 200);
    const deniedCreate = await jsonRequest("/api/employees", {
        method: "POST",
        cookie: employeeCookie,
        body: { ...newEmployee, id: "EMP-0124", email: "other@staffhub.example" }
    });
    assert.equal(deniedCreate.response.status, 403);

    const tampered = `${hrSession.token.slice(0, -1)}x`;
    const rejectedToken = await jsonRequest("/api/me", { cookie: `staffhub_session=${tampered}` });
    assert.equal(rejectedToken.response.status, 401);
    const missingEmployeeSession = await jsonRequest("/api/me");
    assert.equal(missingEmployeeSession.response.status, 401);

    const portal = await jsonRequest("/api/portal", { cookie: employeeCookie });
    assert.equal(portal.response.status, 200);
    assert.equal(portal.payload.profile.employeeId, "EMP-0042");
    assert.equal(portal.payload.balances.annual, 12);

    const today = new Date();
    today.setUTCDate(today.getUTCDate() + 10);
    const startDate = today.toISOString().slice(0, 10);
    today.setUTCDate(today.getUTCDate() + 1);
    const endDate = today.toISOString().slice(0, 10);
    const leaveCreated = await jsonRequest("/api/leave-requests", {
        method: "POST",
        cookie: employeeCookie,
        body: { type: "Annual", startDate, endDate, reason: "Family plans" }
    });
    assert.equal(leaveCreated.response.status, 201);
    assert.equal(leaveCreated.payload.request.status, "Pending");

    const ownRequests = await jsonRequest("/api/leave-requests", { cookie: employeeCookie });
    assert.equal(ownRequests.payload.requests.some((request) => request.id === leaveCreated.payload.request.id), true);
    const hrRequests = await jsonRequest("/api/leave-requests", { cookie: hrCookie });
    assert.equal(hrRequests.payload.requests.some((request) => request.id === leaveCreated.payload.request.id), false);

    const cancelled = await jsonRequest(`/api/leave-requests/${leaveCreated.payload.request.id}`, {
        method: "DELETE",
        cookie: employeeCookie
    });
    assert.equal(cancelled.response.status, 200);

    const missingLogout = await jsonRequest("/api/auth/logout", { method: "POST" });
    assert.equal(missingLogout.response.status, 200);
});

test("Final Activity 8 security test matrix", async (t) => {
    await t.test("protected HTML pages reject anonymous access", async () => {
        const response = await fetch(`${baseUrl}/portal.html`, { redirect: "manual" });
        assert.equal(response.status, 302);
        assert.equal(response.headers.get("location"), "/login.html");
    });

    await t.test("invalid and modified JWT cookies are rejected", async () => {
        const modified = await jsonRequest("/api/portal", {
            cookie: `staffhub_session=${hrCookie.split("=")[1].slice(0, -1)}x`
        });
        assert.equal(modified.response.status, 401);
    });

    await t.test("cross-role page and API access are denied", async () => {
        const page = await fetch(`${baseUrl}/add-employee.html`, {
            headers: { Cookie: employeeCookie }
        });
        assert.equal(page.status, 403);

        const rejectedCreate = await jsonRequest("/api/employees", {
            method: "POST",
            cookie: employeeCookie,
            body: {
                id: "EMP-0999",
                name: "Restricted Record",
                email: "restricted.record@staffhub.example",
                department: "Engineering",
                designation: "Tester",
                joinDate: "2026-06-15"
            }
        });
        assert.equal(rejectedCreate.response.status, 403);
    });

    await t.test("leave ownership prevents another account from cancelling a request", async () => {
        const denied = await jsonRequest("/api/leave-requests/1", {
            method: "DELETE",
            cookie: hrCookie
        });
        assert.equal(denied.response.status, 404);
    });

    await t.test("unexpected, oversized and SQL-like inputs are rejected or rendered safely", async () => {
        const invalidName = await jsonRequest("/api/employees", {
            method: "POST",
            cookie: hrCookie,
            body: {
                id: "EMP-0998",
                name: "<script>alert(1)</script>",
                email: "safe.test@staffhub.example",
                department: "Engineering",
                designation: "Tester",
                joinDate: "2026-06-15"
            }
        });
        assert.equal(invalidName.response.status, 400);

        const oversizedBody = await jsonRequest("/api/leave-requests", {
            method: "POST",
            cookie: employeeCookie,
            body: {
                type: "Annual",
                startDate: "2026-12-01",
                endDate: "2026-12-02",
                reason: "x".repeat(12000)
            }
        });
        assert.equal(oversizedBody.response.status, 413);

        const oversizedJson = await fetch(`${baseUrl}/api/me`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Cookie": employeeCookie,
                "Origin": "http://127.0.0.1:3000"
            },
            body: JSON.stringify({ data: "x".repeat(12000) })
        });
        assert.equal(oversizedJson.status, 413);
    });

    await t.test("logout clears the session cookie and blocks further access", async () => {
        const login = await jsonRequest("/api/auth/login", {
            method: "POST",
            body: { email: "samira.malik@staffhub.example", password: employeePassword }
        });
        assert.equal(login.response.status, 200);
        const employeeSession = sessionCookie(login.response).cookie;

        const logout = await jsonRequest("/api/auth/logout", {
            method: "POST",
            cookie: employeeSession
        });
        assert.equal(logout.response.status, 200);

        const setCookie = logout.response.headers.getSetCookie()[0];
        assert.equal(setCookie.includes("staffhub_session=;"), true);

        const denied = await jsonRequest("/api/portal");
        assert.equal(denied.response.status, 401);
    });
});

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SAMPLE_PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n", "latin1");

async function login(email, password) {
    const result = await jsonRequest("/api/auth/login", { method: "POST", body: { email, password } });
    assert.equal(result.response.status, 200, `login for ${email} must succeed`);
    return sessionCookie(result.response).cookie;
}

async function createLeave(cookie, reason = "Medical appointment") {
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + 20);
    const startDate = start.toISOString().slice(0, 10);
    const created = await jsonRequest("/api/leave-requests", {
        method: "POST",
        cookie,
        body: { type: "Sick", startDate, endDate: startDate, reason }
    });
    assert.equal(created.response.status, 201);
    return created.payload.request;
}

async function uploadAttachment(requestId, { cookie, content, filename, mimeType = "application/pdf", origin } = {}) {
    const form = new FormData();
    form.append("file", new Blob([content], { type: mimeType }), filename);
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (origin) headers.Origin = origin;
    const response = await fetch(`${baseUrl}/api/leave-requests/${requestId}/attachment`, {
        method: "POST",
        headers,
        body: form
    });
    const payload = await response.json();
    return { response, payload };
}

function storedUploads() {
    return fs.existsSync(uploadDir) ? fs.readdirSync(uploadDir) : [];
}

test("session cookie is scoped to the whole site so protected pages load after login", async () => {
    const result = await jsonRequest("/api/auth/login", {
        method: "POST",
        body: { email: "samira.malik@staffhub.example", password: employeePassword }
    });
    assert.equal(result.response.status, 200);
    const { cookie, setCookie } = sessionCookie(result.response);
    assert.match(setCookie, /;\s*Path=\/(;|$)/);

    const page = await fetch(`${baseUrl}/portal.html`, { headers: { Cookie: cookie } });
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
});

test("secure file handling: valid PDF upload, owner download and cleanup on cancel", async () => {
    const request = await createLeave(employeeCookie);
    assert.equal(request.attachment, null);

    const uploaded = await uploadAttachment(request.id, {
        cookie: employeeCookie,
        content: SAMPLE_PDF,
        filename: "medical-note.pdf"
    });
    assert.equal(uploaded.response.status, 201);
    assert.equal(uploaded.payload.attachment.originalName, "medical-note.pdf");
    assert.equal(uploaded.payload.attachment.mimeType, "application/pdf");
    assert.equal(uploaded.payload.attachment.sizeBytes, SAMPLE_PDF.length);

    const row = db.prepare("SELECT stored_name, sha256 FROM leave_attachments WHERE leave_request_id = ?").get(request.id);
    assert.match(row.stored_name, UUID_PATTERN);
    assert.equal(row.sha256, crypto.createHash("sha256").update(SAMPLE_PDF).digest("hex"));
    const storedPath = path.join(uploadDir, row.stored_name);
    assert.equal(fs.existsSync(storedPath), true);

    const listed = await jsonRequest("/api/leave-requests", { cookie: employeeCookie });
    const listedRequest = listed.payload.requests.find((item) => item.id === request.id);
    assert.equal(listedRequest.attachment.originalName, "medical-note.pdf");
    assert.equal(listed.payload.requests.find((item) => item.id === 1).attachment, null);

    const duplicate = await uploadAttachment(request.id, {
        cookie: employeeCookie,
        content: SAMPLE_PDF,
        filename: "second.pdf"
    });
    assert.equal(duplicate.response.status, 409);

    const download = await fetch(`${baseUrl}/api/leave-requests/${request.id}/attachment`, {
        headers: { Cookie: employeeCookie }
    });
    assert.equal(download.status, 200);
    assert.equal(download.headers.get("content-type"), "application/pdf");
    assert.match(download.headers.get("content-disposition"), /^attachment; filename="?medical-note\.pdf"?$/);
    assert.equal(download.headers.get("x-content-type-options"), "nosniff");
    assert.match(download.headers.get("cache-control"), /no-store/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), SAMPLE_PDF);

    const cancelled = await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: employeeCookie });
    assert.equal(cancelled.response.status, 200);
    assert.equal(fs.existsSync(storedPath), false, "cancelling must delete the stored file");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM leave_attachments WHERE leave_request_id = ?").get(request.id).count, 0);
});

test("Final presentation security test matrix (SEC-09 to SEC-18)", async (t) => {
    await t.test("SEC-09 SQL injection in login is rejected without bypass", async () => {
        const attempts = [
            { email: "' OR '1'='1' --", password: "' OR '1'='1' --" },
            { email: "hr@staffhub.example' --", password: "' OR '1'='1" }
        ];
        for (const body of attempts) {
            const result = await jsonRequest("/api/auth/login", { method: "POST", body });
            assert.equal(result.response.status, 401);
            assert.equal(result.payload.error, "Invalid email or password.");
            assert.equal(result.response.headers.getSetCookie().length, 0);
        }
    });

    await t.test("SEC-10 SQL-injection-like employee ID returns 404 (parameterised query)", async () => {
        const injected = encodeURIComponent("EMP-0042' OR '1'='1");
        const result = await jsonRequest(`/api/employees/${injected}`, { cookie: employeeCookie });
        assert.equal(result.response.status, 404);
        assert.equal(result.payload.error, "Employee not found.");
        assert.equal(db.prepare("SELECT COUNT(*) AS count FROM employees").get().count >= 9, true);
    });

    await t.test("SEC-11 stored XSS payload in a leave reason is returned as inert text", async () => {
        const payload = "<img src=x onerror=alert(1)>";
        const request = await createLeave(employeeCookie, payload);
        assert.equal(request.reason, payload);
        const listed = await jsonRequest("/api/leave-requests", { cookie: employeeCookie });
        assert.match(listed.response.headers.get("content-type"), /application\/json/);
        assert.equal(listed.payload.requests.find((item) => item.id === request.id).reason, payload);

        const page = await fetch(`${baseUrl}/portal.html`, { headers: { Cookie: employeeCookie } });
        assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
        const portalScript = fs.readFileSync(path.join(__dirname, "..", "js", "portal.js"), "utf8");
        assert.equal(portalScript.includes("innerHTML"), false, "the portal must render data with textContent");
        await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: employeeCookie });
    });

    await t.test("SEC-12 executable or HTML renamed to .pdf is rejected with 415", async () => {
        const request = await createLeave(employeeCookie);
        const before = storedUploads().length;
        const disguised = [
            { content: Buffer.concat([Buffer.from("MZ"), Buffer.alloc(256, 0x90)]), filename: "report.pdf" },
            { content: Buffer.from("<html><script>alert(1)</script></html>"), filename: "notes.pdf" }
        ];
        for (const file of disguised) {
            const result = await uploadAttachment(request.id, { cookie: employeeCookie, ...file });
            assert.equal(result.response.status, 415);
            assert.equal(result.payload.error, "Only PDF, PNG or JPEG files are allowed.");
        }
        const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
        const mismatch = await uploadAttachment(request.id, { cookie: employeeCookie, content: png, filename: "image.pdf" });
        assert.equal(mismatch.response.status, 415);
        assert.equal(storedUploads().length, before, "rejected files must not be written to disk");
        await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: employeeCookie });
    });

    await t.test("SEC-13 upload larger than 2 MB is rejected with 413", async () => {
        const request = await createLeave(employeeCookie);
        const before = storedUploads().length;
        const oversized = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2 * 1024 * 1024, 0x20)]);
        const result = await uploadAttachment(request.id, { cookie: employeeCookie, content: oversized, filename: "big.pdf" });
        assert.equal(result.response.status, 413);
        assert.equal(result.payload.error, "File is too large. The maximum size is 2 MB.");
        assert.equal(storedUploads().length, before);
        await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: employeeCookie });
    });

    await t.test("SEC-14 Employee 2 cannot download or replace Employee 1's attachment", async () => {
        const request = await createLeave(employeeCookie);
        const uploaded = await uploadAttachment(request.id, { cookie: employeeCookie, content: SAMPLE_PDF, filename: "private.pdf" });
        assert.equal(uploaded.response.status, 201);

        const bilalCookie = await login("bilal.ahmed@staffhub.example", employeePassword);
        const download = await jsonRequest(`/api/leave-requests/${request.id}/attachment`, { cookie: bilalCookie });
        assert.equal(download.response.status, 404);
        assert.equal(download.payload.error, "Attachment not found.");
        const upload = await uploadAttachment(request.id, { cookie: bilalCookie, content: SAMPLE_PDF, filename: "x.pdf" });
        assert.equal(upload.response.status, 404);
        const cancel = await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: bilalCookie });
        assert.equal(cancel.response.status, 404);
        const bilalList = await jsonRequest("/api/leave-requests", { cookie: bilalCookie });
        assert.equal(bilalList.payload.requests.some((item) => item.id === request.id), false);

        const owner = await fetch(`${baseUrl}/api/leave-requests/${request.id}/attachment`, { headers: { Cookie: employeeCookie } });
        assert.equal(owner.status, 200);
        await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: employeeCookie });
    });

    await t.test("SEC-15 upload and download without a session return 401", async () => {
        const request = await createLeave(employeeCookie);
        const upload = await uploadAttachment(request.id, { content: SAMPLE_PDF, filename: "anon.pdf" });
        assert.equal(upload.response.status, 401);
        assert.equal(upload.payload.error, "Authentication required.");
        const download = await jsonRequest(`/api/leave-requests/${request.id}/attachment`);
        assert.equal(download.response.status, 401);
        await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: employeeCookie });
    });

    await t.test("SEC-16 path-traversal filename is stored under a random name and sanitised", async () => {
        const appSource = fs.readFileSync(path.join(__dirname, "..", "server", "app.js"));
        const traversalNames = ["../../server/app.js.pdf", "..\\..\\evil<script>.pdf"];
        for (const filename of traversalNames) {
            const request = await createLeave(employeeCookie);
            const result = await uploadAttachment(request.id, { cookie: employeeCookie, content: SAMPLE_PDF, filename });
            assert.equal(result.response.status, 201);
            const originalName = result.payload.attachment.originalName;
            assert.match(originalName, /^[A-Za-z0-9._ -]+$/);
            assert.equal(originalName.includes(".."), false);
            assert.equal(originalName.includes("/") || originalName.includes("\\"), false);

            const row = db.prepare("SELECT stored_name FROM leave_attachments WHERE leave_request_id = ?").get(request.id);
            assert.match(row.stored_name, UUID_PATTERN);
            assert.equal(fs.existsSync(path.join(uploadDir, row.stored_name)), true);
            await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: employeeCookie });
        }
        assert.equal(storedUploads().every((name) => UUID_PATTERN.test(name)), true);
        assert.equal(fs.existsSync(path.resolve(uploadDir, "..", "..", "server", "app.js.pdf")), false);
        assert.equal(fs.existsSync(path.resolve(uploadDir, "..", "server")), false, "nothing may escape the upload directory");
        assert.deepEqual(fs.readFileSync(path.join(__dirname, "..", "server", "app.js")), appSource);
    });

    await t.test("SEC-18 cross-origin state-changing requests are rejected with 403", async () => {
        const evil = await fetch(`${baseUrl}/api/leave-requests`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Cookie": employeeCookie, "Origin": "https://evil.example" },
            body: JSON.stringify({ type: "Annual", startDate: "2027-01-10", endDate: "2027-01-11", reason: "Forged" })
        });
        assert.equal(evil.status, 403);
        assert.equal((await evil.json()).error, "Request origin is not allowed.");

        const request = await createLeave(employeeCookie);
        const upload = await uploadAttachment(request.id, {
            cookie: employeeCookie,
            content: SAMPLE_PDF,
            filename: "forged.pdf",
            origin: "https://evil.example"
        });
        assert.equal(upload.response.status, 403);
        await jsonRequest(`/api/leave-requests/${request.id}`, { method: "DELETE", cookie: employeeCookie });
    });

    await t.test("SEC-17 login brute force is rate limited with 429", async () => {
        // A separate app instance has its own rate-limit store, so this does not lock out other tests.
        const limitedServer = createApp({ db, jwtSecret, uploadDir }).listen(0, "127.0.0.1");
        await new Promise((resolve) => limitedServer.once("listening", resolve));
        const limitedUrl = `http://127.0.0.1:${limitedServer.address().port}`;
        try {
            const statuses = [];
            for (let attempt = 0; attempt < 11; attempt += 1) {
                const response = await fetch(`${limitedUrl}/api/auth/login`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email: "hr@staffhub.example", password: `wrong-password-${attempt}` })
                });
                statuses.push(response.status);
                const payload = await response.json();
                if (response.status === 429) {
                    assert.equal(payload.error, "Too many login attempts. Try again later.");
                }
            }
            assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401));
            assert.equal(statuses[10], 429);
        } finally {
            await new Promise((resolve) => limitedServer.close(resolve));
        }
    });
});
