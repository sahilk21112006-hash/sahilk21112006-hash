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

  const form = document.getElementById("guardianSignupForm");
  const fullName = document.getElementById("fullName");
  const email = document.getElementById("email");
  const phone = document.getElementById("phone");
  const confirmPassword = document.getElementById("confirmPassword");
  const message = document.getElementById("signupFormMessage");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const validName = fullName.value.trim().length >= 2;
    const validEmail = EMAIL_PATTERN.test(email.value.trim());
    const validPhone = phone.value.trim().length >= 7;
    const validPassword = password.value.length >= 6;
    const passwordsMatch = password.value === confirmPassword.value;

    markGroup(fullName.closest(".input-group"), validName ? "success" : "error");
    markGroup(email.closest(".input-group"), validEmail ? "success" : "error");
    markGroup(phone.closest(".input-group"), validPhone ? "success" : "error");
    markGroup(password.closest(".input-group"), validPassword ? "success" : "error");
    markGroup(confirmPassword.closest(".input-group"), passwordsMatch ? "success" : "error");

    if (!validName || !validEmail || !validPhone || !validPassword) {
      return setFormMessage(message, "Please fill in all fields correctly.", "error");
    }
    if (!passwordsMatch) {
      return setFormMessage(message, "Passwords do not match.", "error");
    }

    const button = form.querySelector(".login-btn");
    button.classList.add("loading"); button.disabled = true;

    try {
      const response = await fetch(`${API_BASE}/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.value.trim(),
          email: email.value.trim(),
          phone: phone.value.trim(),
          password: password.value,
        }),
      });
      if (!response.ok) throw new Error(await getError(response));

      setFormMessage(message, "Guardian account created! Redirecting to login…", "success");
      setTimeout(() => (location.href = "guardian-login.html"), 1200);
    } catch (error) {
      setFormMessage(message, error.message, "error");
    } finally {
      button.classList.remove("loading");
      button.disabled = false;
    }
  });
});
