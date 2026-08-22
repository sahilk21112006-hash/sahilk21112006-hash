const API_BASE = "http://127.0.0.1:8000/api/guardian";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function markGroup(group, state) {
  if (!group) return;
  group.classList.remove("error", "success");
  if (state) group.classList.add(state);
}
function setFormMessage(el, text, type) {
  if (!el) return;
  el.textContent = text;
  el.classList.remove("error", "success", "show");
  if (text) el.classList.add(type, "show");
}
async function getError(response) {
  try { const body = await response.json(); return body.detail || body.message || "Request failed."; }
  catch { return "Unable to connect to LifeLink server."; }
}

document.addEventListener("DOMContentLoaded", () => {
  const password = document.getElementById("password");
  const toggle = document.getElementById("togglePassword");
  if (password && toggle) toggle.addEventListener("click", () => {
    password.type = password.type === "password" ? "text" : "password";
    toggle.querySelector("i")?.classList.toggle("fa-eye-slash");
  });

  const form = document.getElementById("guardianLoginForm");
  if (!form) return;
  const email = document.getElementById("loginEmail");
  const message = document.getElementById("loginFormMessage");
  [email, password].forEach(input => input?.addEventListener("input", () => {
    markGroup(input.closest(".input-group"), null);
    setFormMessage(message, "", null);
  }));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const emailValue = email.value.trim();
    const passwordValue = password.value;
    const validEmail = EMAIL_PATTERN.test(emailValue);
    const validPassword = passwordValue.length >= 6;
    markGroup(email.closest(".input-group"), validEmail ? "success" : "error");
    markGroup(password.closest(".input-group"), validPassword ? "success" : "error");
    if (!validEmail || !validPassword) return setFormMessage(message, "Please enter a valid email and password.", "error");

    const button = form.querySelector(".login-btn");
    button.classList.add("loading"); button.disabled = true;
    try {
      const response = await fetch(`${API_BASE}/login`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailValue, password: passwordValue })
      });
      if (!response.ok) throw new Error(await getError(response));
      const data = await response.json();

      // Deliberately separate storage keys from the Patient session so a
      // Guardian login can never be mistaken for -- or silently overwrite --
      // a Patient login on the same browser.
      localStorage.setItem("lifelink_guardian_token", data.access_token);
      localStorage.setItem("lifelink_guardian_user", JSON.stringify(data.guardian));
      localStorage.setItem("lifelink_guardian_auth", "true");

      setFormMessage(message, "Login successful! Redirecting…", "success");
      window.setTimeout(() => location.href = "guardian-dashboard/index.html", 600);
    } catch (error) {
      markGroup(email.closest(".input-group"), "error");
      markGroup(password.closest(".input-group"), "error");
      setFormMessage(message, error.message, "error");
    } finally { button.classList.remove("loading"); button.disabled = false; }
  });
});
