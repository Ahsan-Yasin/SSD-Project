"use strict";

// StaffHub automated website check.
// Runs every user flow against the real website and prints PASS/FAIL in plain English.
//
//   npm run check:site                      -> tests https://ssd-sable.vercel.app
//   npm run check:site -- http://127.0.0.1:3000   -> tests a local server
//
// Results are also saved to evidence/website-check-results.txt.
// If MONGODB_URI is set (it is, via .env), the test employee it creates is deleted afterwards.

const fs = require("node:fs");
const path = require("node:path");

const BASE = (process.argv[2] || process.env.SITE_URL || "https://ssd-sable.vercel.app").replace(/\/$/, "");
const ORIGIN = { Origin: BASE };
const ACCOUNTS = {
    hr: { email: "hr@staffhub.example", password: "StaffHubAdmin!2026" },
    samira: { email: "samira.malik@staffhub.example", password: "StaffHubUser!2026" },
    bilal: { email: "bilal.ahmed@staffhub.example", password: "StaffHubUser!2026" }
};
const PDF = Buffer.from("%PDF-1.4\n% StaffHub website check\n");

// Pace the output so a viewer can follow along (set CHECK_DELAY_MS=0 for full speed).
const DELAY_MS = Number(process.env.CHECK_DELAY_MS ?? 350);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Retry a request up to 3 times if the network drops (not on HTTP errors, which are real results).
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (...args) => {
    for (let attempt = 1; ; attempt += 1) {
        try {
            return await nativeFetch(...args);
        } catch (error) {
            if (attempt >= 3) throw error;
            await pause(1500);
        }
    }
};

const lines = [];
let passed = 0;
let failed = 0;
let section = "";

function log(text = "") {
    lines.push(text);
    console.log(text);
}

async function heading(title) {
    section = title;
    await pause(DELAY_MS * 2);
    log("");
    log(`== ${title} ==`);
}

async function check(description, ok, detail = "") {
    await pause(DELAY_MS);
    if (ok) passed += 1;
    else failed += 1;
    log(`  ${ok ? "PASS" : "FAIL"}  ${description}${!ok && detail ? `\n        got: ${detail}` : ""}`);
}

async function login({ email, password }) {
    const response = await fetch(`${BASE}/api/auth/login`, {
        method: "POST",
        headers: { ...ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
    });
    const setCookie = response.headers.get("set-cookie") || "";
    return { status: response.status, cookie: setCookie.split(";")[0], setCookie, body: await response.json().catch(() => ({})) };
}

function get(pathname, cookie) {
    return fetch(`${BASE}${pathname}`, { headers: cookie ? { Cookie: cookie } : {}, redirect: "manual" });
}

function send(method, pathname, cookie, body, extraHeaders = {}) {
    const headers = { ...ORIGIN, ...extraHeaders };
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
    return fetch(`${BASE}${pathname}`, {
        method,
        headers,
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
    });
}

function fileForm(content, filename) {
    const form = new FormData();
    form.append("file", new Blob([content]), filename);
    return form;
}

function repeat(count, task) {
    return Promise.all(Array.from({ length: count }, (_, index) => task(index)));
}

async function cleanup(employeeId) {
    if (!process.env.MONGODB_URI || !employeeId) return "skipped (no MONGODB_URI)";
    const { MongoClient } = require("mongodb");
    const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
    try {
        const result = await client.db(process.env.MONGODB_DB || "staffhub").collection("employees").deleteOne({ _id: employeeId });
        return `removed test employee ${employeeId} (${result.deletedCount})`;
    } finally {
        await client.close();
    }
}

async function main() {
    log(`StaffHub website check - ${BASE}`);
    log(`Run at ${new Date().toISOString()}`);
    const testEmployeeId = `EMP-${6000 + Math.floor(Math.random() * 3900)}`;
    let createdEmployee = false;

    await heading("1. Site is up");
    const health = await fetch(`${BASE}/api/health`).then((r) => r.json()).catch(() => ({}));
    await check("Server responds and the database is connected", health.database === "connected", JSON.stringify(health));
    for (const page of ["/", "/login.html", "/css/style.css", "/js/api.js"]) {
        await check(`Public page ${page} loads`, (await get(page)).status === 200);
    }
    await check("Unknown page shows the 404 page", (await get("/does-not-exist")).status === 404);

    await heading("2. Login and sessions");
    const hr = await login(ACCOUNTS.hr);
    const samira = await login(ACCOUNTS.samira);
    const bilal = await login(ACCOUNTS.bilal);
    await check("HR, Samira and Bilal can all log in", [hr, samira, bilal].every((x) => x.status === 200 && x.cookie),
        [hr, samira, bilal].map((x) => x.status).join(", "));
    await check("Session cookie is HttpOnly, Secure, SameSite=Strict, Path=/",
        /HttpOnly/i.test(hr.setCookie) && /SameSite=Strict/i.test(hr.setCookie) && /Path=\//i.test(hr.setCookie)
            && (BASE.startsWith("http://") || /Secure/i.test(hr.setCookie)), hr.setCookie);
    const pages = ["/api/me", "/api/portal", "/portal.html", "/directory.html"];
    const sessions = [hr.cookie, samira.cookie, bilal.cookie];
    const statuses = await repeat(60, (i) => get(pages[i % 4], sessions[i % 3]).then((r) => r.status));
    await check("Users stay logged in across 60 requests at once (no instant logout)", statuses.every((s) => s === 200),
        statuses.filter((s) => s !== 200).join(", "));
    const wrong = await login({ email: ACCOUNTS.hr.email, password: "WrongPassword!1" });
    await check("Wrong password is rejected with a generic message", wrong.status === 401 && wrong.body.error === "Invalid email or password.",
        `${wrong.status} ${JSON.stringify(wrong.body)}`);
    const injection = await login({ email: "' OR '1'='1' --", password: "' OR '1'='1' --" });
    await check("Injection attempt in the login form does not log in", injection.status === 401 && !injection.cookie, String(injection.status));

    await heading("3. Access control");
    const anonymousPage = await get("/portal.html");
    await check("Signed-out visitor opening the portal is sent to the login page",
        anonymousPage.status === 302 && anonymousPage.headers.get("location") === "/login.html",
        `${anonymousPage.status} ${anonymousPage.headers.get("location")}`);
    await check("Signed-out visitor gets 401 from the API", (await get("/api/employees")).status === 401);
    const tampered = `${hr.cookie.slice(0, -2)}xx`;
    await check("Tampered session cookie is rejected", (await get("/api/me", tampered)).status === 401);
    const employeeHrPage = await get("/add-employee.html", samira.cookie);
    await check("Employee opening the HR page is sent back to the portal",
        employeeHrPage.status === 302 && employeeHrPage.headers.get("location") === "/portal.html",
        `${employeeHrPage.status} ${employeeHrPage.headers.get("location")}`);
    await check("HR can open the Add employee page", (await get("/add-employee.html", hr.cookie)).status === 200);
    await check("Employee cannot add employees through the API (403)",
        (await send("POST", "/api/employees", samira.cookie, { id: "EMP-0001" })).status === 403);
    await check("Request from another website is blocked (403)",
        (await send("POST", "/api/leave-requests", samira.cookie, {}, { Origin: "https://evil.example" })).status === 403);
    const pageHeaders = (await get("/portal.html", hr.cookie)).headers;
    await check("Security headers are present (CSP, nosniff, frame protection)",
        /script-src 'self'/.test(pageHeaders.get("content-security-policy") || "")
            && pageHeaders.get("x-content-type-options") === "nosniff"
            && /frame-ancestors 'none'/.test(pageHeaders.get("content-security-policy") || ""));

    await heading("4. HR: employee directory and Add employee");
    const directory = await get("/api/employees", hr.cookie).then((r) => r.json());
    await check("Directory lists the seeded employees", Array.isArray(directory.employees) && directory.employees.length >= 9,
        String(directory.employees?.length));
    const employee = {
        id: testEmployeeId,
        name: "Website Check",
        email: `website.check.${testEmployeeId.slice(4)}@staffhub.example`,
        department: "Engineering",
        designation: "QA Engineer",
        joinDate: "2024-05-01"
    };
    const added = await send("POST", "/api/employees", hr.cookie, employee);
    createdEmployee = added.status === 201;
    await check("HR adds a new employee", added.status === 201, String(added.status));
    const visible = await repeat(15, () => get("/api/employees", hr.cookie).then((r) => r.json())
        .then((body) => body.employees.some((e) => e.id === testEmployeeId)));
    await check("New employee shows up on every read (15/15)", visible.every(Boolean), `${visible.filter(Boolean).length}/15`);
    const duplicate = await send("POST", "/api/employees", hr.cookie, { ...employee, email: `dup.${employee.email}` });
    await check("Duplicate employee ID is rejected (409)", duplicate.status === 409, String(duplicate.status));
    const badEmail = await send("POST", "/api/employees", hr.cookie, { ...employee, id: "EMP-0002", email: "x@gmail.com" });
    await check("Invalid employee details are rejected (400)", badEmail.status === 400, String(badEmail.status));

    await heading("5. Employee: leave requests and attachments");
    const portal = await get("/api/portal", samira.cookie).then((r) => r.json());
    await check("Portal shows profile, leave balances and announcements",
        portal.profile?.name === "Samira Malik" && typeof portal.balances?.annual === "number" && portal.announcements?.length > 0);
    const created = await send("POST", "/api/leave-requests", samira.cookie,
        { type: "Annual", startDate: "2027-03-01", endDate: "2027-03-02", reason: "<img src=x onerror=alert(1)>" });
    const leave = (await created.json().catch(() => ({}))).request || {};
    await check("Samira submits a leave request", created.status === 201, String(created.status));
    await check("Script in the reason is stored as plain text (no XSS)", leave.reason === "<img src=x onerror=alert(1)>");
    const listed = await repeat(15, () => get("/api/leave-requests", samira.cookie).then((r) => r.json())
        .then((body) => body.requests.some((r) => r.id === leave.id)));
    await check("Leave request shows up on every read (15/15)", listed.every(Boolean), `${listed.filter(Boolean).length}/15`);
    await check("Past dates are rejected (400)", (await send("POST", "/api/leave-requests", samira.cookie,
        { type: "Annual", startDate: "2020-01-01", endDate: "2020-01-02" })).status === 400);
    await check("Fake PDF (an .exe renamed .pdf) is rejected (415)",
        (await send("POST", `/api/leave-requests/${leave.id}/attachment`, samira.cookie, fileForm(Buffer.from("MZ fake exe"), "virus.pdf"))).status === 415);
    await check("File over 2 MB is rejected (413)",
        (await send("POST", `/api/leave-requests/${leave.id}/attachment`, samira.cookie,
            fileForm(Buffer.concat([PDF, Buffer.alloc(2 * 1024 * 1024 + 10)]), "big.pdf"))).status === 413);
    const uploaded = await send("POST", `/api/leave-requests/${leave.id}/attachment`, samira.cookie, fileForm(PDF, "medical-note.pdf"));
    await check("Samira uploads a real PDF", uploaded.status === 201, String(uploaded.status));
    const downloads = await repeat(10, () => get(`/api/leave-requests/${leave.id}/attachment`, samira.cookie)
        .then(async (r) => r.status === 200 && Buffer.from(await r.arrayBuffer()).equals(PDF)));
    await check("Samira downloads the same file every time (10/10)", downloads.every(Boolean), `${downloads.filter(Boolean).length}/10`);

    await heading("6. One employee cannot touch another employee's data");
    const bilalList = await get("/api/leave-requests", bilal.cookie).then((r) => r.json());
    await check("Bilal cannot see Samira's leave request", !bilalList.requests.some((r) => r.id === leave.id));
    await check("Bilal cannot download Samira's attachment (404)",
        (await get(`/api/leave-requests/${leave.id}/attachment`, bilal.cookie)).status === 404);
    await check("Bilal cannot replace Samira's attachment (404)",
        (await send("POST", `/api/leave-requests/${leave.id}/attachment`, bilal.cookie, fileForm(PDF, "x.pdf"))).status === 404);
    await check("Bilal cannot cancel Samira's request (404)",
        (await send("DELETE", `/api/leave-requests/${leave.id}`, bilal.cookie)).status === 404);

    await heading("7. Cancel and logout");
    await check("Samira cancels her own request", (await send("DELETE", `/api/leave-requests/${leave.id}`, samira.cookie)).status === 200);
    const after = await get("/api/leave-requests", samira.cookie).then((r) => r.json());
    await check("Cancelled request and its file are gone", !after.requests.some((r) => r.id === leave.id)
        && (await get(`/api/leave-requests/${leave.id}/attachment`, samira.cookie)).status === 404);
    const logout = await send("POST", "/api/auth/logout", hr.cookie);
    await check("Logout works and clears the session cookie", logout.status === 200 && /staffhub_session=;/.test(logout.headers.get("set-cookie") || ""));

    await heading("Cleanup");
    try {
        log(`  ${createdEmployee ? await cleanup(testEmployeeId) : "nothing to clean"}`);
    } catch (error) {
        log(`  cleanup failed: ${error.message}`);
    }
}

main()
    .catch((error) => {
        failed += 1;
        log(`\n  FAIL  The check stopped early during "${section}": ${error.message}`);
    })
    .finally(() => {
        log("");
        log(failed === 0 ? `RESULT: ALL ${passed} CHECKS PASSED` : `RESULT: ${failed} FAILED, ${passed} passed`);
        const out = path.join(__dirname, "..", "evidence", "website-check-results.txt");
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, `${lines.join("\n")}\n`);
        console.log(`Saved to ${path.relative(process.cwd(), out)}`);
        process.exitCode = failed === 0 ? 0 : 1;
    });
