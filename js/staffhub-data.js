"use strict";

window.StaffHubData = (() => {
    const departments = ["Customer Success", "Engineering", "Finance", "Human Resources", "Operations", "Sales"];
    let employees = [];

    async function loadEmployees(sort) {
        employees = await StaffHubApi.employees(sort);
        return employees;
    }

    function idExists(id) {
        const normalizedId = id.trim().toUpperCase();
        return employees.some((employee) => employee.id === normalizedId);
    }

    function emailExists(email) {
        const normalizedEmail = email.trim().toLowerCase();
        return employees.some((employee) => employee.email.toLowerCase() === normalizedEmail);
    }

    function nextAvailableId() {
        const highest = employees.reduce((max, employee) => Math.max(max, Number(employee.id.slice(4))), 0);
        return `EMP-${String(highest + 1).padStart(4, "0")}`;
    }

    // Hides links to HR-only pages for non-HR users (the server enforces the rule regardless).
    async function hideHrOnlyLinks() {
        try {
            const user = await StaffHubApi.currentUser();
            if (!["HR", "Admin"].includes(user.role)) {
                document.querySelectorAll('a[href="add-employee.html"]').forEach((link) => {
                    link.hidden = true;
                });
            }
        } catch {
            // Signed-out users are redirected by the page itself.
        }
    }
    hideHrOnlyLinks();

    function bindLogout(button) {
        if (!button) {
            return;
        }

        button.addEventListener("click", async () => {
            button.disabled = true;
            try {
                await StaffHubApi.logout();
                window.location.assign("login.html");
            } catch (error) {
                button.disabled = false;
                window.alert(error.message);
            }
        });
    }

    function formatDate(dateValue) {
        const date = new Date(`${dateValue}T00:00:00`);
        return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(date);
    }

    function localDateString(date = new Date()) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    }

    return {
        departments,
        loadEmployees,
        idExists,
        emailExists,
        nextAvailableId,
        bindLogout,
        formatDate,
        localDateString
    };
})();
