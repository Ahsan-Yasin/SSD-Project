"use strict";

const logoutButton = document.querySelector("#logout-button");
const leaveForm = document.querySelector("#leave-form");
const leaveType = document.querySelector("#leave-type");
const startDate = document.querySelector("#start-date");
const endDate = document.querySelector("#end-date");
const reasonInput = document.querySelector("#reason");
const reasonError = document.querySelector("#reason-error");
const reasonCounter = document.querySelector("#reason-counter");
const supportFileInput = document.querySelector("#support-file");
const supportFileError = document.querySelector("#support-file-error");
const supportFileStatus = document.querySelector("#support-file-status");
const leaveList = document.querySelector("#leave-list");
const statusFilter = document.querySelector("#status-filter");
const historyStatus = document.querySelector("#history-status");
const emptyHistory = document.querySelector("#empty-history");
const cancelDialog = document.querySelector("#cancel-dialog");
const confirmCancelButton = document.querySelector("#confirm-cancel");
const keepRequestButton = document.querySelector("#keep-request");
const formError = document.querySelector("#leave-form-error");
const portalError = document.querySelector("#portal-error");
const announcementList = document.querySelector("#announcement-list");
const announcementEmpty = document.querySelector("#announcement-empty");
const MAX_SUPPORT_FILE_BYTES = 2 * 1024 * 1024;
let requestToCancel = null;

StaffHubData.bindLogout(logoutButton);

function localDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

startDate.min = localDateString();
endDate.min = localDateString();

function clearLeaveErrors() {
    formError.textContent = "";
    formError.hidden = true;
    ["leave-type", "start-date", "end-date"].forEach((fieldId) => {
        document.querySelector(`#${fieldId}`).removeAttribute("aria-invalid");
        document.querySelector(`#${fieldId}-error`).textContent = "";
    });
    reasonInput.removeAttribute("aria-invalid");
    reasonError.textContent = "";
    supportFileInput.removeAttribute("aria-invalid");
    supportFileError.textContent = "";
}

function validateSupportFile() {
    const file = supportFileInput.files[0];
    if (!file) {
        supportFileStatus.textContent = "";
        return true;
    }

    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (![".pdf", ".jpg", ".jpeg", ".png"].includes(extension)) {
        supportFileInput.value = "";
        supportFileInput.setAttribute("aria-invalid", "true");
        supportFileStatus.textContent = "";
        supportFileError.textContent = "Choose a PDF, JPG, or PNG file.";
        return false;
    }
    if (file.size > MAX_SUPPORT_FILE_BYTES) {
        supportFileInput.value = "";
        supportFileInput.setAttribute("aria-invalid", "true");
        supportFileStatus.textContent = "";
        supportFileError.textContent = "File must be 2 MB or smaller.";
        return false;
    }

    supportFileInput.removeAttribute("aria-invalid");
    supportFileError.textContent = "";
    supportFileStatus.textContent = `Selected: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB). It is uploaded with your request and checked again on the server.`;
    return true;
}

function validateLeaveForm() {
    clearLeaveErrors();
    let firstInvalidField = null;
    const today = localDateString();

    if (!leaveType.value) {
        leaveType.setAttribute("aria-invalid", "true");
        document.querySelector("#leave-type-error").textContent = "Choose a leave type.";
        firstInvalidField = firstInvalidField || leaveType;
    }
    if (!startDate.value) {
        startDate.setAttribute("aria-invalid", "true");
        document.querySelector("#start-date-error").textContent = "Choose a start date.";
        firstInvalidField = firstInvalidField || startDate;
    } else if (startDate.value < today) {
        startDate.setAttribute("aria-invalid", "true");
        document.querySelector("#start-date-error").textContent = "Start date cannot be in the past.";
        firstInvalidField = firstInvalidField || startDate;
    }
    if (!endDate.value) {
        endDate.setAttribute("aria-invalid", "true");
        document.querySelector("#end-date-error").textContent = "Choose an end date.";
        firstInvalidField = firstInvalidField || endDate;
    } else if (startDate.value && endDate.value < startDate.value) {
        endDate.setAttribute("aria-invalid", "true");
        document.querySelector("#end-date-error").textContent = "End date cannot be before the start date.";
        firstInvalidField = firstInvalidField || endDate;
    }
    if (reasonInput.value.length > 200) {
        reasonInput.setAttribute("aria-invalid", "true");
        reasonError.textContent = "Keep the reason to 200 characters or fewer.";
        firstInvalidField = firstInvalidField || reasonInput;
    } else if (reasonInput.value.length > 0 && reasonInput.value.length < 3) {
        reasonInput.setAttribute("aria-invalid", "true");
        reasonError.textContent = "Enter at least 3 characters or leave this blank.";
        firstInvalidField = firstInvalidField || reasonInput;
    }
    if (!validateSupportFile()) {
        firstInvalidField = firstInvalidField || supportFileInput;
    }

    if (firstInvalidField) {
        formError.textContent = "Check the highlighted fields and try again.";
        formError.hidden = false;
        firstInvalidField.focus();
        return false;
    }
    return true;
}

startDate.addEventListener("change", () => {
    endDate.min = startDate.value || localDateString();
});

leaveForm.addEventListener("input", (event) => {
    if (event.target === reasonInput) {
        reasonCounter.textContent = `${reasonInput.value.length} / 200`;
        reasonInput.removeAttribute("aria-invalid");
        reasonError.textContent = "";
    }
});

supportFileInput.addEventListener("change", validateSupportFile);

leaveForm.addEventListener("change", (event) => {
    if (event.target.matches("#leave-type, #start-date, #end-date")) {
        event.target.removeAttribute("aria-invalid");
        document.querySelector(`#${event.target.id}-error`).textContent = "";
        formError.textContent = "";
        formError.hidden = true;
    }
});

function formatDate(dateValue) {
    const date = new Date(`${dateValue}T00:00:00`);
    return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function createAttachmentLink(requestId, attachment) {
    const paragraph = document.createElement("p");
    paragraph.className = "leave-dates request-attachment";
    const label = document.createElement("span");
    label.textContent = "Document: ";
    const link = document.createElement("a");
    link.href = StaffHubApi.attachmentUrl(requestId);
    link.setAttribute("download", "");
    // The filename is user-supplied, so it is only ever inserted as text.
    link.textContent = attachment.originalName;
    const size = document.createElement("span");
    size.textContent = ` (${Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB)`;
    paragraph.append(label, link, size);
    return paragraph;
}

function createRequestItem(request) {
    const item = document.createElement("li");
    item.className = "leave-item";
    item.dataset.status = request.status.toLowerCase();
    item.dataset.requestId = String(request.id);

    const main = document.createElement("div");
    main.className = "leave-item-main";
    const heading = document.createElement("div");
    heading.className = "leave-item-heading";
    const title = document.createElement("h3");
    title.textContent = `${request.type} leave`;
    const badge = document.createElement("span");
    badge.className = `status-badge status-${request.status.toLowerCase()}`;
    badge.textContent = request.status;
    heading.append(title, badge);
    const dates = document.createElement("p");
    dates.className = "leave-dates";
    dates.textContent = `${formatDate(request.start)} to ${formatDate(request.end)}`;
    main.append(heading, dates);

    if (request.reason) {
        const reason = document.createElement("p");
        reason.className = "leave-dates request-reason";
        const label = document.createElement("span");
        label.textContent = "Reason: ";
        const text = document.createElement("span");
        text.textContent = request.reason;
        reason.append(label, text);
        main.append(reason);
    }
    if (request.attachment) {
        main.append(createAttachmentLink(request.id, request.attachment));
    }
    item.append(main);

    if (request.status === "Pending") {
        const cancelButton = document.createElement("button");
        cancelButton.className = "text-button cancel-request";
        cancelButton.type = "button";
        cancelButton.dataset.action = "cancel";
        cancelButton.setAttribute("aria-label", `Cancel pending ${request.type.toLowerCase()} leave request`);
        cancelButton.textContent = "Cancel request";
        item.append(cancelButton);
    }
    return item;
}

function updateHistoryFilter() {
    const requestedStatus = statusFilter.value;
    let visibleCount = 0;
    leaveList.querySelectorAll(".leave-item").forEach((item) => {
        const matches = requestedStatus === "all" || item.dataset.status === requestedStatus;
        item.hidden = !matches;
        if (matches) visibleCount += 1;
    });
    emptyHistory.hidden = visibleCount !== 0;
    historyStatus.textContent = `${visibleCount} ${visibleCount === 1 ? "request" : "requests"} shown.`;
}

function renderAnnouncements(announcements) {
    const rows = announcements.map((announcement) => {
        const article = document.createElement("article");
        article.className = "announcement-row";
        const time = document.createElement("time");
        time.dateTime = announcement.publishedOn;
        time.textContent = formatDate(announcement.publishedOn);
        const content = document.createElement("div");
        const title = document.createElement("h3");
        title.textContent = announcement.title;
        const body = document.createElement("p");
        body.textContent = announcement.body;
        content.append(title, body);
        article.append(time, content);
        return article;
    });
    announcementList.replaceChildren(...rows);
    announcementEmpty.hidden = rows.length > 0;
    announcementList.setAttribute("aria-busy", "false");
}

reasonInput.addEventListener("input", () => {
    reasonCounter.textContent = `${reasonInput.value.length} / 200`;
});

leaveForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    reasonInput.value = reasonInput.value.trim();
    reasonCounter.textContent = `${reasonInput.value.length} / 200`;
    if (!validateLeaveForm()) return;

    const submitButton = leaveForm.querySelector('button[type="submit"]');
    const supportFile = supportFileInput.files[0] || null;
    submitButton.disabled = true;
    try {
        const request = await StaffHubApi.addLeaveRequest({
            type: leaveType.value,
            startDate: startDate.value,
            endDate: endDate.value,
            reason: reasonInput.value
        });
        let uploadError = null;
        if (supportFile) {
            try {
                request.attachment = await StaffHubApi.uploadAttachment(request.id, supportFile);
            } catch (error) {
                uploadError = error;
            }
        }
        leaveList.prepend(createRequestItem(request));
        statusFilter.value = "all";
        updateHistoryFilter();
        leaveForm.reset();
        endDate.min = localDateString();
        reasonCounter.textContent = "0 / 200";
        supportFileStatus.textContent = "";
        clearLeaveErrors();
        historyStatus.textContent = "Leave request saved to the database with Pending status.";
        if (uploadError) {
            if (uploadError.status === 401) {
                window.location.replace("login.html");
                return;
            }
            formError.textContent = `Your leave request was saved, but the supporting document was not uploaded: ${uploadError.message}`;
            formError.hidden = false;
        } else if (supportFile) {
            historyStatus.textContent = "Leave request saved with its supporting document.";
        }
    } catch (error) {
        if (error.status === 401) {
            window.location.replace("login.html");
            return;
        }
        formError.textContent = error.message;
        formError.hidden = false;
    } finally {
        submitButton.disabled = false;
    }
});

statusFilter.addEventListener("change", updateHistoryFilter);

let dialogOpener = null;
function closeCancelDialog(restoreFocus) {
    cancelDialog.close();
    if (restoreFocus && dialogOpener?.isConnected) dialogOpener.focus();
    requestToCancel = null;
    dialogOpener = null;
}

keepRequestButton.addEventListener("click", () => closeCancelDialog(true));

confirmCancelButton.addEventListener("click", async () => {
    if (!requestToCancel) return;
    confirmCancelButton.disabled = true;
    try {
        await StaffHubApi.cancelLeaveRequest(requestToCancel.dataset.requestId);
        requestToCancel.remove();
        updateHistoryFilter();
        historyStatus.textContent = "Pending leave request cancelled.";
        closeCancelDialog(true);
    } catch (error) {
        portalError.textContent = error.message;
        portalError.hidden = false;
        closeCancelDialog(true);
    } finally {
        confirmCancelButton.disabled = false;
    }
});

leaveList.addEventListener("click", (event) => {
    const cancelButton = event.target.closest('button[data-action="cancel"]');
    if (!cancelButton) return;
    const requestItem = cancelButton.closest(".leave-item");
    if (!requestItem || requestItem.dataset.status !== "pending") return;
    requestToCancel = requestItem;
    dialogOpener = cancelButton;
    cancelDialog.showModal();
});

cancelDialog.addEventListener("click", (event) => {
    if (event.target === cancelDialog) closeCancelDialog(true);
});

function greeting() {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
}

(async () => {
    try {
        const [portal, requests] = await Promise.all([
            StaffHubApi.portal(),
            StaffHubApi.leaveRequests()
        ]);
        document.querySelector("#welcome-title").textContent = `${greeting()}, ${portal.profile.name.split(" ")[0]}.`;
        document.querySelector(".welcome-subtitle").textContent = "Here is your workday overview.";
        document.querySelector("#profile-department").textContent = portal.profile.department;
        document.querySelector("#profile-employee-id").textContent = portal.profile.employeeId;
        document.querySelector("#balance-annual").textContent = String(portal.balances.annual);
        document.querySelector("#balance-sick").textContent = String(portal.balances.sick);
        document.querySelector("#balance-casual").textContent = String(portal.balances.casual);
        leaveList.replaceChildren(...requests.map(createRequestItem));
        leaveList.setAttribute("aria-busy", "false");
        renderAnnouncements(portal.announcements);
        updateHistoryFilter();
    } catch (error) {
        if (error.status === 401) {
            window.location.replace("login.html");
            return;
        }
        portalError.textContent = error.message;
        portalError.hidden = false;
        leaveList.setAttribute("aria-busy", "false");
        announcementList.setAttribute("aria-busy", "false");
    }
})();
