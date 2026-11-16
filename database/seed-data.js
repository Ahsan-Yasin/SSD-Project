"use strict";

const employees = [
    { id: "EMP-0042", name: "Samira Malik", email: "samira.malik@staffhub.example", department: "Customer Success", designation: "Customer Success Lead", joinDate: "2021-03-15", status: "Active" },
    { id: "EMP-0051", name: "Bilal Ahmed", email: "bilal.ahmed@staffhub.example", department: "Engineering", designation: "Frontend Developer", joinDate: "2022-07-01", status: "Active" },
    { id: "EMP-0058", name: "Ayesha Siddiqui", email: "ayesha.siddiqui@staffhub.example", department: "Human Resources", designation: "HR Officer", joinDate: "2020-11-09", status: "Active" },
    { id: "EMP-0063", name: "Usman Tariq", email: "usman.tariq@staffhub.example", department: "Finance", designation: "Accountant", joinDate: "2023-01-16", status: "On leave" },
    { id: "EMP-0070", name: "Hira Javed", email: "hira.javed@staffhub.example", department: "Sales", designation: "Sales Executive", joinDate: "2023-05-22", status: "Active" },
    { id: "EMP-0077", name: "Daniyal Raza", email: "daniyal.raza@staffhub.example", department: "Operations", designation: "Operations Manager", joinDate: "2019-08-05", status: "Active" },
    { id: "EMP-0084", name: "Fatima Noor", email: "fatima.noor@staffhub.example", department: "Engineering", designation: "QA Engineer", joinDate: "2024-02-12", status: "Active" },
    { id: "EMP-0091", name: "Hamza Iqbal", email: "hamza.iqbal@staffhub.example", department: "Customer Success", designation: "Support Specialist", joinDate: "2024-09-02", status: "On leave" },
    { id: "EMP-0099", name: "Zainab Ali", email: "zainab.ali@staffhub.example", department: "Finance", designation: "Payroll Analyst", joinDate: "2025-04-14", status: "Active" }
];

const departments = ["Customer Success", "Engineering", "Finance", "Human Resources", "Operations", "Sales"];

const announcements = [
    { title: "Quarterly all-hands", body: "Join the company update on Thursday, 8 October at 10:00 in the main meeting room.", publishedOn: "2026-09-28" },
    { title: "Benefits portal maintenance", body: "The benefits portal will be unavailable on Saturday, 3 October from 09:00 to 11:00.", publishedOn: "2026-09-24" }
];

module.exports = { employees, departments, announcements };
