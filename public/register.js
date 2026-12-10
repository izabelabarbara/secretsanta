import { setMessage } from "./i18n.js";

const form = document.querySelector("form");
const loginLink = document.querySelector("#registration-login");
const statusText = document.querySelector('[role="status"]');
const token = new URLSearchParams(location.hash.slice(1)).get("invite");
history.replaceState(null, "", location.pathname);

const registrationMessages = new Map([
  ["Your account is ready.", "register.ready"],
  ["That username is taken. Choose another.", "register.taken"],
  ["This invitation has expired or has already been used.", "register.expired"],
  ["Use 3–32 letters, digits or underscores for your username.", "register.usernameRule"],
  ["Use a password of 15–128 characters.", "reset.rule"],
  ["Use the registration page on this site.", "register.useRegistrationPage"],
  ["Expected JSON.", "register.expectedJson"],
  ["The form is empty.", "register.emptyForm"],
  ["The form is too large.", "register.formTooLarge"],
  ["Invalid form.", "register.invalidForm"],
]);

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
    setMessage(statusText, "register.open");
    return;
  }

  setMessage(statusText, "register.checking");

  try {
    const response = await fetch("/api/register", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    });

    if (response.status === 410) {
      setMessage(statusText, "register.expired");
      return;
    }

    if (response.status !== 200) throw new Error("Invitation lookup failed");

    const invitation = await response.json();
    if (typeof invitation.email !== "string") throw new Error("Missing invitation email");

    setMessage(recipient, "register.forEmail", { email: invitation.email });
    setMessage(statusText, null);
    form.hidden = false;
  } catch {
    setMessage(statusText, "register.checkFailed");
  }
}

window.addEventListener("pageshow", checkInvitation);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (reloadNewInvitation() || form.hidden) return;

  const button = form.querySelector("button");
  button.disabled = true;
  setMessage(statusText, "register.creating");

  try {
    const response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });

    const data = await response.json();
    const messageKey = registrationMessages.get(data.message)
        ?? (response.ok ? "register.ready" : "register.failed");

    setMessage(statusText, messageKey);
    loginLink.hidden = !response.ok;

    if (response.ok || response.status === 410) {
      form.reset();
      form.hidden = true;
    }
  } catch {
    setMessage(statusText, "register.failed");
  } finally {
    button.disabled = false;
  }
});