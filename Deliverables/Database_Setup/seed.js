"use strict";

const { connectDatabase, seedDatabase } = require("./index");

(async () => {
    const { client, db } = connectDatabase();
    await seedDatabase(db);
    await client.close();
    console.log("StaffHub MongoDB database is initialized and seeded.");
})().catch((error) => {
    console.error("Seeding failed:", error.message);
    process.exit(1);
});
