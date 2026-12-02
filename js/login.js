"use strict";

const loginForm = document.querySelector("#login-form");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const passwordToggle = document.querySelector("#password-toggle");
const loginError = document.querySelector("#login-error");
const emailError = document.querySelector("#email-error");
const passwordError = document.querySelector("#password-error");
const passwordStrength = document.querySelector("#password-strength");

if (passwordToggle && passwordInput) {
    passwordToggle.addEventListener("click", () => {
        const shouldShowPassword = passwordInput.type === "password";
        passwordInput.type = shouldShowPassword ? "text" : "password";
        passwordToggle.setAttribute("aria-pressed", String(shouldShowPassword));
        passwordToggle.setAttribute("aria-label", shouldShowPassword ? "Hide password" : "Show password");
        passwordToggle.textContent = shouldShowPassword ? "Hide" : "Show";
    });
}

function clearLoginErrors() {
    loginError.textContent = "";
    loginError.hidden = true;
    emailError.textContent = "";
    passwordError.textContent = "";
    emailInput.removeAttribute("aria-invalid");
    passwordInput.removeAttribute("aria-invalid");
}

function updatePasswordStrength() {
    if (!passwordInput.value) {
        passwordStrength.textContent = "";
        passwordStrength.removeAttribute("data-strength");
        return;
    }

    const result = window.checkPasswordStrength(passwordInput.value);
    passwordStrength.textContent = `Strength: ${result.level}. ${result.message}`;
    passwordStrength.dataset.strength = result.level.toLowerCase();
}

document.querySelectorAll(".demo-account").forEach((button) => {
    button.addEventListener("click", () => {
        emailInput.value = button.dataset.email;
        passwordInput.value = button.dataset.password;
        clearLoginErrors();
        updatePasswordStrength();
        passwordInput.focus();
    });
});

loginForm.addEventListener("input", (event) => {
    clearLoginErrors();
    if (event.target === passwordInput) {
        updatePasswordStrength();
    }
});

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearLoginErrors();

    emailInput.value = emailInput.value.trim();
    const validEmailFormat = emailInput.value.length <= 254 && emailInput.validity.valid;
    const hasPassword = passwordInput.value.length > 0 && passwordInput.value.length <= 128;

    if (!validEmailFormat) {
        emailInput.setAttribute("aria-invalid", "true");
        emailError.textContent = "Enter a valid email address.";
    }

    if (!hasPassword) {
        passwordInput.setAttribute("aria-invalid", "true");
        passwordError.textContent = passwordInput.value.length > 128
            ? "Password must be 128 characters or fewer."
            : "Enter your password.";
    }

    if (!validEmailFormat || !hasPassword) {
        // Authentication failures must use one generic message; this prototype does not verify credentials.
        loginError.textContent = "Invalid email or password.";
        loginError.hidden = false;
        (validEmailFormat ? passwordInput : emailInput).focus();
        return;
    }

    const submitButton = loginForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    try {
        await StaffHubApi.login(emailInput.value, passwordInput.value);
        window.location.assign("portal.html");
    } catch (error) {
        loginError.textContent = error.message;
        loginError.hidden = false;
        if (error.status === 401) {
            passwordInput.setAttribute("aria-invalid", "true");
            passwordError.textContent = "Check your work email and password.";
        }
        submitButton.disabled = false;
        passwordInput.focus();
    }
});