import { setMessage } from "./i18n.js";

const requestForm = document.querySelector("#request-form");
const passwordForm = document.querySelector("#password-form");
const statusText = document.querySelector("#reset-status");
const requestAnother = document.querySelector("#request-another");
const retryCheck = document.querySelector("#retry-check");

const fragment = location.hash;
let token = new URLSearchParams(fragment.slice(1)).get("token");
if (fragment) history.replaceState(null, "", location.pathname + location.search);

function expireLink() {
    token = null;
    passwordForm.hidden = true;
    passwordForm.reset();
    retryCheck.hidden = true;
    requestAnother.hidden = false;
    statusText.textContent = "This reset link is invalid, expired, or already used.";
}

async function checkLink() {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        expireLink();
        return;
    }
    retryCheck.hidden = true;
    statusText.textContent = "Checking your reset link…";
    try {
        const response = await fetch("/api/reset-password", {
            headers: { Authorization: "Bearer " + token }, cache: "no-store",
        });
        if (response.status === 410) return expireLink();
        if (!response.ok) {
            statusText.textContent = response.status === 429
                ? "Wait a minute, then check the link again." : "Could not check the link. Try again.";
            retryCheck.hidden = false;
            return;
        }
        statusText.textContent = "";
        passwordForm.hidden = false;
        passwordForm.elements.password.focus();
    } catch {
        statusText.textContent = "Could not reach the server. Try again.";
        retryCheck.hidden = false;
    }
}

requestForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = requestForm.querySelector("button");
    if (button.disabled) return;
    button.disabled = true;
    statusText.textContent = "Requesting your link…";
    try {
        const response = await fetch("/api/forgot-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identifier: requestForm.elements.identifier.value }),
        });
        const data = await response.json();

        if (response.ok) {
            setMessage(statusText, "reset.sent");
            requestForm.hidden = true;
        } else {
            statusText.textContent = data.message;
        }
    } catch {
        statusText.textContent = "Could not confirm your request. Check your inbox or try again.";
    } finally {
        button.disabled = false;
    }
});

passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = passwordForm.querySelector("button");
    if (button.disabled || !token) return;
    const password = passwordForm.elements.password.value;
    if (password !== document.querySelector("#confirm-password").value) {
        statusText.textContent = "The passwords do not match.";
        return;
    }
    button.disabled = true;
    statusText.textContent = "Saving your new password…";
    try {
        const response = await fetch("/api/reset-password", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
            body: JSON.stringify({ password }),
        });
        if (response.status === 410) return expireLink();
        const data = await response.json();
        statusText.textContent = data.message;
        if (response.ok) {
            token = null;
            passwordForm.reset();
            passwordForm.hidden = true;
        }
    } catch {
        statusText.textContent = "Could not confirm the change. Try logging in with your new password.";
    } finally {
        button.disabled = false;
    }
});

retryCheck.addEventListener("click", checkLink);
if (fragment) void checkLink();
else requestForm.hidden = false;