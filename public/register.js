const form = document.querySelector("form");
const loginLink = document.querySelector("#registration-login");
const statusText = document.querySelector('[role="status"]');
const token = new URLSearchParams(location.hash.slice(1)).get("invite");
history.replaceState(null, "", location.pathname);

function reloadNewInvitation() {
  if (!location.hash) return false;
  form.hidden = true;
  form.reset();
  location.reload();
  return true;
}
window.addEventListener("hashchange", reloadNewInvitation);

const recipient = document.createElement("p");
form.prepend(recipient);

async function checkInvitation() {
  loginLink.hidden = true;
  form.hidden = true;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    statusText.textContent = "Open your original invitation link to register.";
    return;
  }
  statusText.textContent = "Checking your invitation…";
  try {
    const response = await fetch("/api/register", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    });
    if (response.status === 410) {
      statusText.textContent = "This invitation has expired or has already been used.";
      return;
    }
    if (response.status !== 200) throw new Error("Invitation lookup failed");
    const invitation = await response.json();
    if (typeof invitation.email !== "string") throw new Error("Missing invitation email");
    recipient.textContent = "Creating an account for " + invitation.email;
    statusText.textContent = "";
    form.hidden = false;
  } catch {
    statusText.textContent = "Could not check the invitation. Reopen your link to try again.";
  }
}

window.addEventListener("pageshow", checkInvitation);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (reloadNewInvitation() || form.hidden) return;
  const button = form.querySelector("button");
  button.disabled = true;
  statusText.textContent = "Creating your account…";
  try {
    const response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const data = await response.json();
    statusText.textContent = data.message;
    loginLink.hidden = !response.ok;

    if (response.ok || response.status === 410) {
      form.reset();
      form.hidden = true;
    }

    if (response.ok || response.status === 410) {
      form.reset();
      form.hidden = true;
    }
  } catch {
    statusText.textContent = "Could not confirm registration. Try again.";
  } finally {
    button.disabled = false;
  }
});