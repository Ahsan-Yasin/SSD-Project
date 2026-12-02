"use strict";

const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { employees, announcements } = require("./seed-data");

const root = path.resolve(__dirname, "..");
const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

function openDatabase(filename = process.env.DATABASE_PATH || path.join(root, "data", "staffhub.sqlite")) {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    const db = new Database(filename);
    db.pragma("foreign_keys = ON");
    db.pragma("journal_mode = WAL");
    db.exec(schema);
    return db;
}

function seedDatabase(db, options = {}) {
    const bcrypt = require("bcryptjs");
    const hrPassword = options.hrPassword || process.env.STAFFHUB_HR_PASSWORD || "StaffHubAdmin!2026";
    const employeePassword = options.employeePassword || process.env.STAFFHUB_EMPLOYEE_PASSWORD || "StaffHubUser!2026";
    if ([hrPassword, employeePassword].some((password) => typeof password !== "string"
        || password.length < 12 || Buffer.byteLength(password, "utf8") > 72)) {
        throw new Error("Demo passwords must be at least 12 characters and no more than 72 UTF-8 bytes.");
    }
    const insertEmployee = db.prepare(`
        INSERT OR IGNORE INTO employees (id, name, email, department, designation, join_date, status, created_at)
        VALUES (@id, @name, @email, @department, @designation, @joinDate, @status, @joinDate)
    `);
    const insertUser = db.prepare(`
        INSERT OR IGNORE INTO users (email, password_hash, role, employee_id)
        VALUES (@email, @passwordHash, @role, @employeeId)
    `);
    const insertBalance = db.prepare(`
        INSERT OR IGNORE INTO leave_balances (user_id, annual, sick, casual)
        VALUES (@userId, 12, 8, 4)
    `);
    const insertRequest = db.prepare(`
        INSERT OR IGNORE INTO leave_requests (id, user_id, type, start_date, end_date, reason, status)
        VALUES (@id, @userId, @type, @startDate, @endDate, '', @status)
    `);
    const insertAnnouncement = db.prepare(`
        INSERT INTO announcements (title, body, published_on)
        SELECT @title, @body, @publishedOn
        WHERE NOT EXISTS (SELECT 1 FROM announcements WHERE title = @title)
    `);

    const seed = db.transaction(() => {
        employees.forEach((employee) => insertEmployee.run(employee));
        if (!db.prepare("SELECT 1 FROM users WHERE email = ?").get("hr@staffhub.example")) {
            insertUser.run({
                email: "hr@staffhub.example",
                passwordHash: bcrypt.hashSync(hrPassword, 12),
                role: "HR",
                employeeId: "EMP-0058"
            });
        }
        if (!db.prepare("SELECT 1 FROM users WHERE email = ?").get("samira.malik@staffhub.example")) {
            insertUser.run({
                email: "samira.malik@staffhub.example",
                passwordHash: bcrypt.hashSync(employeePassword, 12),
                role: "Employee",
                employeeId: "EMP-0042"
            });
        }

        // Second employee account: used to demonstrate that one employee cannot read or cancel
        // another employee's leave requests or attachments (broken access control / IDOR test).
        if (!db.prepare("SELECT 1 FROM users WHERE email = ?").get("bilal.ahmed@staffhub.example")) {
            insertUser.run({
                email: "bilal.ahmed@staffhub.example",
                passwordHash: bcrypt.hashSync(employeePassword, 12),
                role: "Employee",
                employeeId: "EMP-0051"
            });
        }

        const hr = db.prepare("SELECT id FROM users WHERE email = ?").get("hr@staffhub.example");
        const employee = db.prepare("SELECT id FROM users WHERE email = ?").get("samira.malik@staffhub.example");
        const secondEmployee = db.prepare("SELECT id FROM users WHERE email = ?").get("bilal.ahmed@staffhub.example");
        insertBalance.run({ userId: hr.id });
        insertBalance.run({ userId: employee.id });
        insertBalance.run({ userId: secondEmployee.id });
        insertRequest.run({ id: 1, userId: employee.id, type: "Casual", startDate: "2026-08-07", endDate: "2026-08-07", status: "Approved" });
        insertRequest.run({ id: 2, userId: employee.id, type: "Annual", startDate: "2026-07-20", endDate: "2026-07-21", status: "Rejected" });
        announcements.forEach((announcement) => insertAnnouncement.run(announcement));
    });

    seed();
    return {
        hrEmail: "hr@staffhub.example",
        hrPassword,
        employeeEmail: "samira.malik@staffhub.example",
        secondEmployeeEmail: "bilal.ahmed@staffhub.example",
        employeePassword
    };
}

module.exports = { openDatabase, seedDatabase };
