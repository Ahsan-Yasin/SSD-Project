"use strict";

const path = require("node:path");
const { openDatabase, seedDatabase } = require("./index");

const db = openDatabase(process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "staffhub.sqlite"));
seedDatabase(db);
db.close();
console.log("StaffHub database is initialized and seeded.");
