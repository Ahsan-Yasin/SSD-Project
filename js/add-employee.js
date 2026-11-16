"use strict";

const form = document.querySelector("#employee-form");
const fullName = document.querySelector("#full-name");
const employeeId = document.querySelector("#employee-id");
const joinDate = document.querySelector("#join-date");
const workEmail = document.querySelector("#work-email");
const department = document.querySelector("#department");
const designation = document.querySelector("#designation");
const suggestIdButton = document.querySelector("#suggest-id");
const formError = document.querySelector("#employee-form-error");
const formSuccess = document.querySelector("#employee-form-success");
const formSuccessText = document.querySelector("#employee-form-success-text");
const viewInDirectory = document.querySelector("#view-in-directory");
const recentList = document.querySelector("#recent-list");
const recentEmpty = document.querySelector("#recent-empty");
const employeeTotal = document.querySelector("#employee-total");
const addedTotal = document.querySelector("#added-total");

const NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]*[A-Za-z]$/;
const ID_PATTERN = /^EMP-\d{4}$/;
const DESIGNATION_PATTERN = /^[A-Za-z][A-Za-z &/-]*[A-Za-z]$/;
const EMAIL_DOMAIN = "@staffhub.example";
const EARLIEST_JOIN_DATE = "2015-01-01";
const fields = [fullName, employeeId, joinDate, workEmail, department, designation];

StaffHubData.bindLogout(document.querySelector("#logout-button"));

function latestJoinDate() {
    const limit = new Date();
    limit.setDate(limit.getDate() + 90);
    return StaffHubData.localDateString(limit);
}

joinDate.min = EARLIEST_JOIN_DATE;
joinDate.max = latestJoinDate();

function setFieldError(field, message) {
    field.setAttribute("aria-invalid", "true");
    document.querySelector(`#${field.id}-error`).textContent = message;
}

function clearFieldError(field) {
    field.removeAttribute("aria-invalid");
    document.querySelector(`#${field.id}-error`).textContent = "";
}

function clearMessages() {
    formError.textContent = "";
    formError.hidden = true;
    formSuccess.hidden = true;
}

function normalizeText(value) {
    return value.trim().replace(/\s+/g, " ");
}

function validateForm() {
    fields.forEach(clearFieldError);
    clearMessages();

    const name = normalizeText(fullName.value);
    const id = employeeId.value.trim().toUpperCase();
    const email = workEmail.value.trim().toLowerCase();
    const role = normalizeText(designation.value);
    let firstInvalidField = null;

    function fail(field, message) {
        setFieldError(field, message);
        firstInvalidField = firstInvalidField || field;
    }

    if (!name) {
        fail(fullName, "Enter the employee's full name.");
    } else if (name.length < 3 || name.length > 60) {
        fail(fullName, "Name must be between 3 and 60 characters.");
    } else if (!NAME_PATTERN.test(name)) {
        fail(fullName, "Use letters, spaces, apostrophes or hyphens only.");
    }

    if (!id) {
        fail(employeeId, "Enter an employee ID.");
    } else if (!ID_PATTERN.test(id)) {
        fail(employeeId, "Use the format EMP-0000, for example EMP-0105.");
    } else if (StaffHubData.idExists(id)) {
        fail(employeeId, `${id} is already assigned to another employee.`);
    }

    if (!joinDate.value) {
        fail(joinDate, "Choose a joining date.");
    } else if (joinDate.value < EARLIEST_JOIN_DATE) {
        fail(joinDate, "Joining date cannot be before 1 Jan 2015.");
    } else if (joinDate.value > latestJoinDate()) {
        fail(joinDate, "Joining date cannot be more than 90 days ahead.");
    }

    if (!email) {
        fail(workEmail, "Enter a work email address.");
    } else if (!workEmail.validity.valid) {
        fail(workEmail, "Enter a valid email address.");
    } else if (!email.endsWith(EMAIL_DOMAIN)) {
        fail(workEmail, `Use a company address ending in ${EMAIL_DOMAIN}.`);
    } else if (StaffHubData.emailExists(email)) {
        fail(workEmail, "This work email is already in use.");
    }

    if (!StaffHubData.departments.includes(department.value)) {
        fail(department, "Choose a department.");
    }

    if (!role) {
        fail(designation, "Enter a designation.");
    } else if (role.length < 2 || role.length > 50) {
        fail(designation, "Designation must be between 2 and 50 characters.");
    } else if (!DESIGNATION_PATTERN.test(role)) {
        fail(designation, "Use letters, spaces, &, / or hyphens only.");
    }

    if (firstInvalidField) {
        formError.textContent = "The employee was not added. Check the highlighted fields and try again.";
        formError.hidden = false;
        firstInvalidField.focus();
        return null;
    }

    return { id, name, email, department: department.value, designation: role, joinDate: joinDate.value };
}

function createRecentItem(employee) {
    const item = document.createElement("li");
    item.className = "leave-item";

    const main = document.createElement("div");
    main.className = "leave-item-main";
    const heading = document.createElement("div");
    heading.className = "leave-item-heading";
    const title = document.createElement("h3");
    title.textContent = employee.name;
    heading.append(title);

    const details = document.createElement("p");
    details.className = "leave-dates";
    details.textContent = `${employee.id} · ${employee.designation}, ${employee.department}`;
    const joined = document.createElement("p");
    joined.className = "leave-dates";
    joined.textContent = `Joins ${StaffHubData.formatDate(employee.joinDate)} · ${employee.email}`;
    main.append(heading, details, joined);

    const link = document.createElement("a");
    link.className = "text-link";
    link.href = `directory.html?q=${encodeURIComponent(employee.id)}`;
    link.textContent = "Open";
    link.setAttribute("aria-label", `Open ${employee.name} in the employee directory`);
    item.append(main, link);
    return item;
}

async function renderRecent() {
    const allEmployees = await StaffHubData.loadEmployees();
    const recentEmployees = await StaffHubApi.employees("recent");
    const recent = recentEmployees.slice(0, 5);
    recentList.replaceChildren(...recent.map(createRecentItem));
    recentEmpty.hidden = recent.length > 0;
    employeeTotal.textContent = String(allEmployees.length);
    addedTotal.textContent = String(recent.length);
}

suggestIdButton.addEventListener("click", () => {
    employeeId.value = StaffHubData.nextAvailableId();
    clearFieldError(employeeId);
    employeeId.focus();
});

employeeId.addEventListener("input", () => {
    employeeId.value = employeeId.value.toUpperCase();
});

form.addEventListener("input", (event) => {
    if (fields.includes(event.target)) {
        clearFieldError(event.target);
    }
});

form.addEventListener("reset", () => {
    fields.forEach(clearFieldError);
    clearMessages();
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const employee = validateForm();
    if (!employee) {
        return;
    }

    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    try {
        const created = await StaffHubApi.addEmployee(employee);
        form.reset();
        await renderRecent();
        formSuccessText.textContent = `${created.name} (${created.id}) was added to the ${created.department} team.`;
        viewInDirectory.href = `directory.html?q=${encodeURIComponent(created.id)}`;
        formSuccess.hidden = false;
        formSuccess.focus();
    } catch (error) {
        if (error.status === 401) {
            window.location.replace("login.html");
            return;
        }
        if (error.field === "id") {
            setFieldError(employeeId, error.message);
        } else if (error.field === "email") {
            setFieldError(workEmail, error.message);
        }
        formError.textContent = error.message;
        formError.hidden = false;
    } finally {
        submitButton.disabled = false;
    }
});

(async () => {
    const errorBanner = document.querySelector("#employee-page-error");
    try {
        const user = await StaffHubApi.currentUser();
        if (!["HR", "Admin"].includes(user.role)) {
            formError.textContent = "Only HR and administrator accounts can add employees.";
            formError.hidden = false;
            form.querySelectorAll("input, select, button").forEach((control) => {
                if (control.id !== "logout-button") control.disabled = true;
            });
            return;
        }
        StaffHubData.departments.forEach((name) => {
            const option = document.createElement("option");
            option.value = name;
            option.textContent = name;
            department.append(option);
        });
        await renderRecent();
    } catch (error) {
        if (error.status === 401) {
            window.location.replace("login.html");
            return;
        }
        errorBanner.textContent = error.message;
        errorBanner.hidden = false;
    }
})();

formSuccess.tabIndex = -1;
