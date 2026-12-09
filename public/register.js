const form = document.querySelector("form");
const statusText = document.querySelector('[role="status"]');
const token = new URLSearchParams(location.hash.slice(1)).get("invite");
history.replaceState(null, "", location.pathname);

if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
  form.hidden = false;
} else {
  statusText.textContent = "Open your original invitation link to register.";
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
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
