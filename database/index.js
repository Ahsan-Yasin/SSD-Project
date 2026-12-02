"use strict";

// MongoDB data layer. One shared database (MongoDB Atlas) is used by every server instance, so
// data written on one Vercel function instance is immediately visible to all the others.

const { MongoClient } = require("mongodb");
const { employees, announcements } = require("./seed-data");

const SEED_VERSION = 1;
const FIRST_LEAVE_REQUEST_ID = 100;

// Converts a Date to the "YYYY-MM-DD HH:MM:SS" UTC text format the API has always returned.
function timestamp(date = new Date()) {
    return date.toISOString().replace("T", " ").slice(0, 19);
}

function connectDatabase({ uri = process.env.MONGODB_URI, dbName = process.env.MONGODB_DB || "staffhub" } = {}) {
    if (!uri) {
        throw new Error("MONGODB_URI must be configured.");
    }
    const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 10000,
        maxPoolSize: 10
    });
    return { client, db: client.db(dbName) };
}

async function ensureIndexes(db) {
    await Promise.all([
        db.collection("employees").createIndex({ emailLower: 1 }, { unique: true }),
        db.collection("employees").createIndex({ createdAt: -1, _id: 1 }),
        db.collection("users").createIndex({ email: 1 }, { unique: true }),
        db.collection("leaveRequests").createIndex({ userId: 1, createdAt: -1, _id: -1 }),
        db.collection("loginAttempts").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    ]);
}

async function ignoreDuplicate(promise) {
    try {
        return await promise;
    } catch (error) {
        // Two instances seeding at the same moment may race on the same unique key; either wins.
        if (error?.code !== 11000) {
            throw error;
        }
        return null;
    }
}

async function seedDatabase(db, options = {}) {
    const bcrypt = require("bcryptjs");
    const hrPassword = options.hrPassword || process.env.STAFFHUB_HR_PASSWORD || "StaffHubAdmin!2026";
    const employeePassword = options.employeePassword || process.env.STAFFHUB_EMPLOYEE_PASSWORD || "StaffHubUser!2026";
    if ([hrPassword, employeePassword].some((password) => typeof password !== "string"
        || password.length < 12 || Buffer.byteLength(password, "utf8") > 72)) {
        throw new Error("Demo passwords must be at least 12 characters and no more than 72 UTF-8 bytes.");
    }

    const meta = db.collection("meta");
    if (await meta.findOne({ _id: "seed", version: SEED_VERSION })) {
        return seedSummary(hrPassword, employeePassword);
    }

    await ensureIndexes(db);

    const employeesCollection = db.collection("employees");
    await Promise.all(employees.map((employee) => ignoreDuplicate(employeesCollection.updateOne(
        { _id: employee.id },
        {
            $setOnInsert: {
                name: employee.name,
                email: employee.email,
                emailLower: employee.email.toLowerCase(),
                department: employee.department,
                designation: employee.designation,
                joinDate: employee.joinDate,
                status: employee.status,
                createdAt: employee.joinDate
            }
        },
        { upsert: true }
    ))));

    // Seed users get fixed numeric ids so JWT subjects stay stable across every instance.
    const seedUsers = [
        { _id: 1, email: "hr@staffhub.example", password: hrPassword, role: "HR", employeeId: "EMP-0058" },
        { _id: 2, email: "samira.malik@staffhub.example", password: employeePassword, role: "Employee", employeeId: "EMP-0042" },
        // Second employee account: used to demonstrate that one employee cannot read or cancel
        // another employee's leave requests or attachments (broken access control / IDOR test).
        { _id: 3, email: "bilal.ahmed@staffhub.example", password: employeePassword, role: "Employee", employeeId: "EMP-0051" }
    ];
    const users = db.collection("users");
    for (const user of seedUsers) {
        if (await users.findOne({ email: user.email }, { projection: { _id: 1 } })) {
            continue;
        }
        await ignoreDuplicate(users.updateOne(
            { _id: user._id },
            {
                $setOnInsert: {
                    email: user.email,
                    passwordHash: bcrypt.hashSync(user.password, 12),
                    role: user.role,
                    employeeId: user.employeeId,
                    balances: { annual: 12, sick: 8, casual: 4 },
                    createdAt: timestamp()
                }
            },
            { upsert: true }
        ));
    }

    const leaveRequests = db.collection("leaveRequests");
    const seededRequests = [
        { _id: 1, userId: 2, type: "Casual", startDate: "2026-08-07", endDate: "2026-08-07", status: "Approved", createdAt: "2026-08-01 09:00:00" },
        { _id: 2, userId: 2, type: "Annual", startDate: "2026-07-20", endDate: "2026-07-21", status: "Rejected", createdAt: "2026-07-10 09:00:00" }
    ];
    await Promise.all(seededRequests.map(({ _id, ...request }) => ignoreDuplicate(leaveRequests.updateOne(
        { _id },
        { $setOnInsert: { ...request, reason: "", attachment: null } },
        { upsert: true }
    ))));
    await db.collection("counters").updateOne(
        { _id: "leaveRequests" },
        { $max: { seq: FIRST_LEAVE_REQUEST_ID - 1 } },
        { upsert: true }
    );

    await Promise.all(announcements.map((announcement) => ignoreDuplicate(db.collection("announcements").updateOne(
        { title: announcement.title },
        { $setOnInsert: { body: announcement.body, publishedOn: announcement.publishedOn } },
        { upsert: true }
    ))));

    await meta.updateOne({ _id: "seed" }, { $set: { version: SEED_VERSION, seededAt: timestamp() } }, { upsert: true });
    return seedSummary(hrPassword, employeePassword);
}

function seedSummary(hrPassword, employeePassword) {
    return {
        hrEmail: "hr@staffhub.example",
        hrPassword,
        employeeEmail: "samira.malik@staffhub.example",
        secondEmployeeEmail: "bilal.ahmed@staffhub.example",
        employeePassword
    };
}

async function nextSequence(db, name) {
    const counter = await db.collection("counters").findOneAndUpdate(
        { _id: name },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" }
    );
    return counter.seq;
}

module.exports = { connectDatabase, ensureIndexes, seedDatabase, nextSequence, timestamp };
