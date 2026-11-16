"use strict";

const form = document.querySelector("#directory-form");
const searchInput = document.querySelector("#directory-search");
const searchError = document.querySelector("#directory-search-error");
const departmentFilter = document.querySelector("#department-filter");
const statusFilter = document.querySelector("#status-filter");
const sortOrder = document.querySelector("#sort-order");
const clearButton = document.querySelector("#clear-filters");
const resultCount = document.querySelector("#result-count");
const grid = document.querySelector("#employee-grid");
const emptyState = document.querySelector("#directory-empty");
const dialog = document.querySelector("#employee-dialog");
const closeDialogButton = document.querySelector("#close-dialog");
const statTotal = document.querySelector("#stat-total");
const statLeave = document.querySelector("#stat-leave");
const pageError = document.querySelector("#directory-error");
let employees = [];
let dialogOpener = null;

const SEARCH_PATTERN = /^[A-Za-z0-9 .'@-]*$/;
const SEARCH_MAX_LENGTH = 40;

StaffHubData.bindLogout(document.querySelector("#logout-button"));

function validateSearch(rawValue) {
    const value = rawValue.trim().replace(/\s+/g, " ");
    if (value.length > SEARCH_MAX_LENGTH) {
        return { ok: false, message: `Search can be at most ${SEARCH_MAX_LENGTH} characters.` };
    }
    if (!SEARCH_PATTERN.test(value)) {
        return { ok: false, message: "Use letters, numbers, spaces, @, . or - only." };
    }
    if (value.length === 1) {
        return { ok: false, message: "Enter at least 2 characters, or clear the search." };
    }
    return { ok: true, value };
}

function showSearchError(message) {
    searchInput.setAttribute("aria-invalid", "true");
    searchError.textContent = message;
}

function clearSearchError() {
    searchInput.removeAttribute("aria-invalid");
    searchError.textContent = "";
}

function sortEmployees(list) {
    const sorted = [...list];
    if (sortOrder.value === "newest") {
        sorted.sort((a, b) => b.joinDate.localeCompare(a.joinDate));
    } else if (sortOrder.value === "id") {
        sorted.sort((a, b) => a.id.localeCompare(b.id));
    } else {
        sorted.sort((a, b) => a.name.localeCompare(b.name));
    }
    return sorted;
}

function initials(name) {
    return name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function createCard(employee) {
    const item = document.createElement("li");
    item.className = "employee-card";

    const top = document.createElement("div");
    top.className = "employee-card-top";
    const avatar = document.createElement("span");
    avatar.className = "employee-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = initials(employee.name);
    const identity = document.createElement("div");
    const name = document.createElement("h3");
    name.textContent = employee.name;
    const role = document.createElement("p");
    role.className = "employee-role";
    role.textContent = employee.designation;
    identity.append(name, role);
    top.append(avatar, identity);

    const meta = document.createElement("div");
    meta.className = "employee-card-meta";
    const id = document.createElement("span");
    id.className = "employee-id";
    id.textContent = employee.id;
    const dept = document.createElement("span");
    dept.className = "department-tag";
    dept.textContent = employee.department;
    const status = document.createElement("span");
    status.className = `status-badge ${employee.status === "Active" ? "status-approved" : "status-pending"}`;
    status.textContent = employee.status;
    meta.append(id, dept, status);

    const button = document.createElement("button");
    button.className = "button button-secondary card-button";
    button.type = "button";
    button.dataset.employeeId = employee.id;
    button.textContent = "View details";
    button.setAttribute("aria-label", `View details for ${employee.name}`);

    item.append(top, meta, button);
    return item;
}

function render() {
    const check = validateSearch(searchInput.value);
    if (!check.ok) {
        showSearchError(check.message);
        resultCount.textContent = "Fix the search text to update the results.";
        return;
    }
    clearSearchError();

    const query = check.value.toLowerCase();
    const matches = employees.filter((employee) => {
        const matchesQuery = !query
            || employee.name.toLowerCase().includes(query)
            || employee.id.toLowerCase().includes(query)
            || employee.designation.toLowerCase().includes(query);
        const matchesDepartment = departmentFilter.value === "all" || employee.department === departmentFilter.value;
        const matchesStatus = statusFilter.value === "all" || employee.status === statusFilter.value;
        return matchesQuery && matchesDepartment && matchesStatus;
    });

    grid.replaceChildren(...sortEmployees(matches).map(createCard));
    emptyState.hidden = matches.length > 0;
    resultCount.textContent = `Showing ${matches.length} of ${employees.length} employees.`;
}

function openDetails(employee, opener) {
    document.querySelector("#employee-dialog-id").textContent = employee.id;
    document.querySelector("#employee-dialog-title").textContent = employee.name;
    document.querySelector("#detail-designation").textContent = employee.designation;
    document.querySelector("#detail-department").textContent = employee.department;
    document.querySelector("#detail-email").textContent = employee.email;
    document.querySelector("#detail-joined").textContent = StaffHubData.formatDate(employee.joinDate);
    document.querySelector("#detail-status").textContent = employee.status;
    dialogOpener = opener;
    dialog.showModal();
}

function closeDetails() {
    dialog.close();
    if (dialogOpener?.isConnected) {
        dialogOpener.focus();
    }
    dialogOpener = null;
}

form.addEventListener("submit", (event) => {
    event.preventDefault();
    render();
    if (searchInput.getAttribute("aria-invalid") === "true") {
        searchInput.focus();
    }
});

searchInput.addEventListener("input", render);
departmentFilter.addEventListener("change", render);
statusFilter.addEventListener("change", render);
sortOrder.addEventListener("change", render);

clearButton.addEventListener("click", () => {
    form.reset();
    render();
    searchInput.focus();
});

grid.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-employee-id]");
    if (!button) {
        return;
    }
    const employee = employees.find((record) => record.id === button.dataset.employeeId);
    if (employee) {
        openDetails(employee, button);
    }
});

closeDialogButton.addEventListener("click", closeDetails);
dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
        closeDetails();
    }
});

(async () => {
    resultCount.textContent = "Loading employees…";
    grid.setAttribute("aria-busy", "true");
    try {
        await StaffHubApi.currentUser();
        employees = await StaffHubData.loadEmployees();
        StaffHubData.departments.forEach((name) => {
            const option = document.createElement("option");
            option.value = name;
            option.textContent = name;
            departmentFilter.append(option);
        });
        statTotal.textContent = String(employees.length);
        statLeave.textContent = String(employees.filter((employee) => employee.status === "On leave").length);

        const requestedQuery = new URLSearchParams(window.location.search).get("q");
        if (requestedQuery) {
            searchInput.value = requestedQuery.slice(0, SEARCH_MAX_LENGTH);
        }
        render();
    } catch (error) {
        if (error.status === 401) {
            window.location.replace("login.html");
            return;
        }
        pageError.textContent = error.message;
        pageError.hidden = false;
        resultCount.textContent = "Employees could not be loaded.";
    } finally {
        grid.setAttribute("aria-busy", "false");
    }
})();
