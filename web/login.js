const form = document.getElementById("form");
const error = document.getElementById("error");
const toggle = document.getElementById("toggle");
const passwordFields = document.getElementById("password-fields");
const keyFields = document.getElementById("key-fields");

toggle.addEventListener("click", () => {
  const useKey = keyFields.hidden;
  keyFields.hidden = !useKey;
  keyFields.disabled = !useKey;
  passwordFields.hidden = useKey;
  passwordFields.disabled = useKey;
  toggle.textContent = useKey ? "Use username and password instead" : "Use an API key instead";
  error.textContent = "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("[type=submit]");
  // FormData skips disabled fieldsets, so only the visible credentials are sent.
  const credentials = Object.fromEntries(new FormData(form));
  button.disabled = true;
  error.textContent = "";
  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
    });
    if (res.ok) return location.replace("/");
    error.textContent = (await res.json()).error;
  } catch {
    error.textContent = "Could not reach the server";
  }
  button.disabled = false;
});
