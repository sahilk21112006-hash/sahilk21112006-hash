const API_BASE = "http://127.0.0.1:8000/api/auth";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function setMessage(el, text, type) {
  el.textContent = text;
  el.classList.remove("error", "success", "show");
  if (text) el.classList.add(type, "show");
}

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("recoverForm");
  const email = document.getElementById("emailInput");
  const message = document.getElementById("recoverFormMessage");
  const button = document.getElementById("recoverBtn");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const value = email.value.trim();
    if (!EMAIL_PATTERN.test(value)) {
      return setMessage(message, "Please enter a valid email address.", "error");
    }
    button.classList.add("loading");
    button.disabled = true;

    try {
      const r = await fetch(`${API_BASE}/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || "Request failed.");

      // Remember which account is being recovered so verify-otp.html
      // and reset-password.html know who this OTP belongs to.
      sessionStorage.setItem("passwordResetEmail", value);
      sessionStorage.setItem("passwordResetAccountType", "patient");

      document.getElementById("emailSentTo").textContent = value;
      document.getElementById("formView").hidden = true;
      document.getElementById("successView").hidden = false;

      // Move on to the OTP entry page automatically.
      setTimeout(() => {
        window.location.href = "verify-otp.html";
      }, 1200);
    } catch (err) {
      setMessage(message, err.message, "error");
    } finally {
      button.classList.remove("loading");
      button.disabled = false;
    }
  });

  document.getElementById("backLoginBtn")?.addEventListener("click", () => (location.href = "index.html"));
  document.getElementById("resendBtn")?.addEventListener("click", () => form.requestSubmit());
});
