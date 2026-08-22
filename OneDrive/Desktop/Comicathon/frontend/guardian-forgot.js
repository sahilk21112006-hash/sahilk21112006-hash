const API_BASE = "http://127.0.0.1:8000/api/guardian";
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
      let data;
      try { data = await r.json(); } catch { throw new Error("Unable to connect to LifeLink server."); }
      if (!r.ok) throw new Error(data.detail || "Request failed.");

      sessionStorage.setItem("passwordResetEmail", value);
      sessionStorage.setItem("passwordResetAccountType", "guardian");

      document.getElementById("emailSentTo").textContent = value;
      document.getElementById("formView").hidden = true;
      document.getElementById("successView").hidden = false;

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
});
