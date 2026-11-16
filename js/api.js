"use strict";

window.StaffHubApi = (() => {
    async function request(path, options = {}) {
        let response;
        try {
            response = await fetch(path, {
                credentials: "same-origin",
                ...options,
                headers: {
                    ...(options.body ? { "Content-Type": "application/json" } : {}),
                    ...options.headers
                }
            });
        } catch {
            throw new Error("Cannot connect to StaffHub. Start the backend server and try again.");
        }

        const payload = await response.json();
        if (!response.ok) {
            const error = new Error(payload.error || "The request could not be completed.");
            error.status = response.status;
            error.field = payload.field;
            throw error;
        }
        return payload;
    }

    return {
        request,
        login: (email, password) => request("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ email, password })
        }),
        logout: () => request("/api/auth/logout", { method: "POST" }),
        currentUser: async () => (await request("/api/me")).user,
        portal: () => request("/api/portal"),
        employees: async (sort) => (await request(`/api/employees${sort ? `?sort=${encodeURIComponent(sort)}` : ""}`)).employees,
        addEmployee: async (employee) => (await request("/api/employees", {
            method: "POST",
            body: JSON.stringify(employee)
        })).employee,
        leaveRequests: async () => (await request("/api/leave-requests")).requests,
        addLeaveRequest: async (leaveRequest) => (await request("/api/leave-requests", {
            method: "POST",
            body: JSON.stringify(leaveRequest)
        })).request,
        cancelLeaveRequest: (id) => request(`/api/leave-requests/${encodeURIComponent(id)}`, { method: "DELETE" })
    };
})();
