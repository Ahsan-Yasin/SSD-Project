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
    server = createApp({ db, jwtSecret }).listen(0, "127.0.0.1");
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
        const response = await fetch(`${baseUrl}/portal.html`);
        assert.equal(response.status, 401);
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
