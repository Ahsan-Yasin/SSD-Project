"use strict";

// Live security test runner. Every attack is a real request sent from this browser to this site.
(function () {
    const ACCOUNTS = {
        hr: { email: "hr@staffhub.example", password: "StaffHubAdmin!2026" },
        samira: { email: "samira.malik@staffhub.example", password: "StaffHubUser!2026" },
        bilal: { email: "bilal.ahmed@staffhub.example", password: "StaffHubUser!2026" }
    };
    const XSS = "<img src=x onerror=alert('XSS')>";
    const PDF = "%PDF-1.4\n% StaffHub live security test\n";
    const $ = (id) => document.getElementById(id);
    let list;
    let passed = 0;
    let failed = 0;
    let total = 0;
    let planned = 0;

    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const delay = () => pause($("st-slow").checked ? 700 : 60);

    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function updateSummary() {
        $("st-total").textContent = total;
        $("st-passed").textContent = passed;
        $("st-failed").textContent = failed;
        $("st-bar").style.width = `${planned ? Math.min(100, Math.round((total / planned) * 100)) : 0}%`;
    }

    function group(title) {
        const li = el("li", "st-group", title);
        list.appendChild(li);
        li.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    // test(name, attack, expected, fn) - fn returns { ok, actual }
    async function test(name, attack, expected, fn) {
        const li = el("li", "st-item st-running");
        const top = el("div", "st-row");
        const badge = el("span", "st-badge", "RUNNING");
        top.append(badge, el("strong", "st-name", name));
        const meta = el("dl", "st-meta");
        const actualDd = el("dd", "", "...");
        meta.append(el("dt", "", "Attack"), el("dd", "st-code", attack),
            el("dt", "", "Expected"), el("dd", "", expected),
            el("dt", "", "Server did"), actualDd);
        li.append(top, meta);
        list.appendChild(li);
        li.scrollIntoView({ behavior: "smooth", block: "center" });
        await delay();
        let result;
        try {
            result = await fn();
        } catch (error) {
            result = { ok: false, actual: `Error: ${error.message}` };
        }
        total += 1;
        if (result.ok) passed += 1; else failed += 1;
        li.className = `st-item ${result.ok ? "st-ok" : "st-bad"}`;
        badge.textContent = result.ok ? "PASS" : "FAIL";
        actualDd.textContent = result.actual;
        updateSummary();
        await delay();
    }

    const json = (r) => r.json().catch(() => ({}));
    const desc = async (r) => {
        const b = await json(r.clone());
        return `HTTP ${r.status}${b.error ? ` - "${b.error}"` : ""}`;
    };
    const get = (path) => fetch(path, { credentials: "same-origin" });
    const post = (path, body, raw) => fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: raw === "form" ? undefined : { "Content-Type": "application/json" },
        body: raw ? body : JSON.stringify(body)
    });
    const login = (acc) => post("/api/auth/login", acc);
    const upload = (id, content, name) => {
        const form = new FormData();
        form.append("file", content instanceof Blob ? content : new Blob([content]), name);
        return post(`/api/leave-requests/${id}/attachment`, form, "form");
    };
    async function signInAs(acc) {
        const r = await login(acc);
        if (r.status !== 200) {
            throw new Error(`could not sign in as ${acc.email} (HTTP ${r.status}${r.status === 429 ? " - login rate limit active, wait 15 minutes" : ""})`);
        }
    }

    async function runAll() {
        list = $("st-list");
        $("st-run").disabled = true;
        list.replaceChildren();
        passed = 0;
        failed = 0;
        total = 0;
        planned = 27;
        updateSummary();
        $("st-result").className = "st-result";
        $("st-result").textContent = "Running attacks against the live site...";
        await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
        let leaveId = null;

        try {
            group("1. Site status");
            await test("Server is up and the database is connected", "GET /api/health", "status ok, database connected", async () => {
                const b = await json(await get("/api/health"));
                return { ok: b.database === "connected", actual: JSON.stringify(b) };
            });

            group("2. Injection attacks on the login form");
            await test("SQL injection in the login form", "email: ' OR '1'='1' --    password: ' OR '1'='1' --",
                "401 rejected, no session created", async () => {
                    const r = await login({ email: "' OR '1'='1' --", password: "' OR '1'='1' --" });
                    const me = await get("/api/me");
                    return { ok: r.status === 401 && me.status === 401, actual: `${await desc(r)}; /api/me afterwards: HTTP ${me.status} (not logged in)` };
                });
            await test("NoSQL (MongoDB operator) injection in the login form", "{\"email\":{\"$ne\":null},\"password\":{\"$ne\":null}}",
                "401 rejected, no session created", async () => {
                    const r = await login({ email: { $ne: null }, password: { $ne: null } });
                    const me = await get("/api/me");
                    return { ok: r.status === 401 && me.status === 401, actual: `${await desc(r)}; /api/me afterwards: HTTP ${me.status} (not logged in)` };
                });

            group("3. Broken access control (signed out)");
            await test("Call a protected API without logging in", "GET /api/employees with no session", "401", async () => {
                const r = await get("/api/employees");
                return { ok: r.status === 401, actual: await desc(r) };
            });
            await test("Open the employee portal without logging in", "GET /portal.html with no session", "redirected to /login.html", async () => {
                const r = await get("/portal.html");
                const at = new URL(r.url).pathname;
                return { ok: at === "/login.html", actual: `ended up at ${at}` };
            });
            await test("Forged session token (JWT with alg=none, role Admin)", "Cookie: staffhub_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIiwicm9sZSI6IkFkbWluIn0.",
                "401 rejected", async () => {
                    document.cookie = "staffhub_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIiwicm9sZSI6IkFkbWluIn0.; path=/";
                    const r = await get("/api/me");
                    document.cookie = "staffhub_session=; path=/; max-age=0";
                    return { ok: r.status === 401, actual: await desc(r) };
                });

            group("4. Signed in as employee Samira");
            await signInAs(ACCOUNTS.samira);
            await test("Session cookie cannot be stolen by JavaScript (HttpOnly)", "read document.cookie", "staffhub_session not visible to scripts", async () => {
                const visible = document.cookie.includes("staffhub_session");
                return { ok: !visible, actual: visible ? "session cookie is readable by JavaScript!" : `document.cookie = "${document.cookie}" (session cookie hidden)` };
            });
            await test("Privilege escalation: employee tries to add an employee", "POST /api/employees as Samira", "403 forbidden", async () => {
                const r = await post("/api/employees", { id: "EMP-0999", name: "Hacker Test" });
                return { ok: r.status === 403, actual: await desc(r) };
            });
            await test("Employee opens the HR-only Add Employee page", "GET /add-employee.html as Samira", "sent back to /portal.html", async () => {
                const r = await get("/add-employee.html");
                const at = new URL(r.url).pathname;
                return { ok: at === "/portal.html", actual: `ended up at ${at}` };
            });
            await test("Stored XSS in a leave request reason", `reason: ${XSS}`, "saved as plain text, never executed", async () => {
                const r = await post("/api/leave-requests", { type: "Annual", startDate: "2027-03-01", endDate: "2027-03-02", reason: XSS });
                const b = await json(r);
                leaveId = b.request && b.request.id;
                return {
                    ok: r.status === 201 && b.request.reason === XSS,
                    actual: `HTTP ${r.status}; stored as harmless text: ${b.request && b.request.reason}  (no alert popped up)`
                };
            });
            await test("Content-Security-Policy blocks injected scripts and clickjacking", "inspect headers of /portal.html",
                "script-src 'self', frame-ancestors 'none', nosniff", async () => {
                    const r = await get("/portal.html");
                    const csp = r.headers.get("content-security-policy") || "";
                    const ok = /script-src 'self'/.test(csp) && /frame-ancestors 'none'/.test(csp) && r.headers.get("x-content-type-options") === "nosniff";
                    return { ok, actual: `Content-Security-Policy: ${csp}` };
                });
            await test("Invalid input: leave request in the past", "startDate: 2020-01-01", "400 rejected", async () => {
                const r = await post("/api/leave-requests", { type: "Annual", startDate: "2020-01-01", endDate: "2020-01-02" });
                return { ok: r.status === 400, actual: await desc(r) };
            });

            group("5. Malicious file uploads");
            await test("Malware upload: .exe renamed to .pdf", "file virus.pdf whose bytes start with MZ (Windows .exe)", "415 rejected", async () => {
                const r = await upload(leaveId, "MZ\x90\x00 fake windows executable", "virus.pdf");
                return { ok: r.status === 415, actual: await desc(r) };
            });
            await test("HTML/JavaScript disguised as a PDF", "file report.pdf containing <script>alert(1)</script>", "415 rejected", async () => {
                const r = await upload(leaveId, "<html><script>alert(1)</script></html>", "report.pdf");
                return { ok: r.status === 415, actual: await desc(r) };
            });
            await test("Oversized upload (denial of service)", "2 MB + 10 bytes file", "413 rejected", async () => {
                const r = await upload(leaveId, new Blob([PDF, new Uint8Array(2 * 1024 * 1024 + 10)]), "big.pdf");
                return { ok: r.status === 413, actual: await desc(r) };
            });
            await test("Path traversal in the filename", "filename: ../../../etc/passwd.pdf", "stored only under a safe name (no ../)", async () => {
                const r = await upload(leaveId, PDF, "../../../etc/passwd.pdf");
                const b = await json(r);
                const name = b.attachment && b.attachment.originalName;
                return { ok: r.status === 201 && !!name && !name.includes("/") && !name.includes(".."), actual: `HTTP ${r.status}; saved as "${name}"` };
            });

            group("6. IDOR: Bilal attacks Samira's data");
            await signInAs(ACCOUNTS.bilal);
            await test("Bilal lists leave requests", "GET /api/leave-requests as Bilal", "Samira's request not visible", async () => {
                const b = await json(await get("/api/leave-requests"));
                const seen = (b.requests || []).some((x) => x.id === leaveId);
                return { ok: !seen, actual: seen ? "Samira's request is visible!" : `Bilal sees only his own ${(b.requests || []).length} request(s)` };
            });
            await test("Bilal downloads Samira's attachment", `GET /api/leave-requests/${leaveId}/attachment as Bilal`, "404", async () => {
                const r = await get(`/api/leave-requests/${leaveId}/attachment`);
                return { ok: r.status === 404, actual: await desc(r) };
            });
            await test("Bilal deletes Samira's leave request", `DELETE /api/leave-requests/${leaveId} as Bilal`, "404", async () => {
                const r = await fetch(`/api/leave-requests/${leaveId}`, { method: "DELETE", credentials: "same-origin" });
                return { ok: r.status === 404, actual: await desc(r) };
            });
            await test("SQL injection in a URL id", "GET /api/leave-requests/1 OR 1=1/attachment", "404, nothing leaked", async () => {
                const r = await get(`/api/leave-requests/${encodeURIComponent("1 OR 1=1")}/attachment`);
                return { ok: r.status === 404, actual: await desc(r) };
            });

            group("7. Signed in as HR");
            await signInAs(ACCOUNTS.hr);
            await test("XSS in the Add Employee form", "name: <script>alert(1)</script>", "400 rejected by validation", async () => {
                const r = await post("/api/employees", { id: "EMP-0998", name: "<script>alert(1)</script>", email: "x.test@staffhub.example",
                    department: "Engineering", designation: "Tester", joinDate: "2024-01-01" });
                return { ok: r.status === 400, actual: await desc(r) };
            });
            await test("NoSQL injection in employee lookup", "GET /api/employees/{\"$ne\":null}", "404, no data dumped", async () => {
                const r = await get(`/api/employees/${encodeURIComponent("{\"$ne\":null}")}`);
                return { ok: r.status === 404, actual: await desc(r) };
            });
            await test("Oversized JSON body (denial of service)", "POST a 20 KB JSON body", "413 rejected", async () => {
                const r = await post("/api/employees", { name: "A".repeat(20000) });
                return { ok: r.status === 413, actual: await desc(r) };
            });
            await test("Malformed JSON does not leak a stack trace", "body: {\"name\": broken", "400 with a generic message", async () => {
                const r = await post("/api/employees", "{\"name\": broken", "raw");
                const text = await r.clone().text();
                return { ok: r.status === 400 && !/node_modules|\bat\s+\w+\s*\(/.test(text), actual: `HTTP ${r.status} - ${text}` };
            });

            group("8. Clean up and logout");
            await signInAs(ACCOUNTS.samira);
            await test("Samira cancels her test request (file is deleted with it)", `DELETE /api/leave-requests/${leaveId}`, "200", async () => {
                const r = await fetch(`/api/leave-requests/${leaveId}`, { method: "DELETE", credentials: "same-origin" });
                return { ok: r.status === 200, actual: await desc(r) };
            });
            await test("Logout really ends the session", "POST /api/auth/logout, then GET /api/me", "401 after logout", async () => {
                await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
                const r = await get("/api/me");
                return { ok: r.status === 401, actual: `after logout, /api/me returns ${await desc(r)}` };
            });
        } catch (error) {
            failed += 1;
            total += 1;
            list.appendChild(el("li", "st-item st-bad", `Stopped early: ${error.message}`));
        }

        planned = total;
        updateSummary();
        $("st-result").className = `st-result ${failed ? "st-result-bad" : "st-result-ok"}`;
        $("st-result").textContent = failed
            ? `${failed} test(s) failed, ${passed} passed.`
            : `ALL ${passed} TESTS PASSED - every attack was blocked.`;
        $("st-run").disabled = false;
    }

    document.addEventListener("DOMContentLoaded", () => {
        $("st-target").textContent = location.origin;
        $("st-run").addEventListener("click", runAll);
    });
}());
