const form = document.querySelector("#login-form");
const button = form.querySelector("button");
const statusText = document.querySelector("#status");
const logoutButton = document.querySelector("#logout-button");

async function loadSession() {
    form.hidden = true;
    logoutButton.hidden = true;
    statusText.textContent = "Checking your session…";

    try {
        const response = await fetch("/api/me", { cache: "no-store" });

        if (response.status === 401) {
            statusText.textContent = "";
            form.hidden = false;
            return;
        }

        if (!response.ok) throw new Error("Session lookup failed");

        const participant = await response.json();
        statusText.textContent = `Signed in as ${participant.username}.`;
        logoutButton.hidden = false;
    } catch {
        statusText.textContent = "Could not check your session. Refresh to try again.";
    }
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;

    button.disabled = true;
    statusText.textContent = "Signing in…";

    try {
        const response = await fetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
        });

        if (!response.ok) {
            const result = await response.json();
            statusText.textContent = result.message;
            return;
        }

        form.reset();
        await loadSession();
    } catch {
        statusText.textContent = "Could not reach the server. Try again.";
    } finally {
        button.disabled = false;
    }
});

window.addEventListener("pageshow", loadSession);

logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;

    try {
        const response = await fetch("/api/logout", { method: "POST" });
        if (!response.ok) throw new Error("Logout failed");

        await loadSession();
    } catch {
        statusText.textContent = "Could not confirm sign-out. Please try again.";
    } finally {
        logoutButton.disabled = false;
    }
});

window.addEventListener("pageshow", loadSession);