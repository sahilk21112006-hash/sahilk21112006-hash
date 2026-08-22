const API_ROOT = "http://127.0.0.1:8000/api";

function show(el, text, type) {
  el.textContent = text;
  el.classList.remove("error", "success", "show");
  if (text) el.classList.add(type, "show");
}

document.addEventListener("DOMContentLoaded", () => {
  const accountType = sessionStorage.getItem("passwordResetAccountType") || "patient";
  const API_BASE = accountType === "guardian" ? `${API_ROOT}/guardian` : `${API_ROOT}/auth`;
  const loginPage = accountType === "guardian" ? "guardian-login.html" : "index.html";

  const resetToken = sessionStorage.getItem("resetToken");
  const otpVerified = sessionStorage.getItem("otpVerified");
  const form = document.getElementById("resetForm");
  const p = document.getElementById("newPassword");
  const c = document.getElementById("confirmNewPassword");
  const m = document.getElementById("resetMessage");

  if (!resetToken || otpVerified !== "true") {
    show(m, "Please verify your OTP first.", "error");
    setTimeout(() => (location.href = "forgot-password.html"), 1200);
    return;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    if (p.value.length < 8) {
      return show(m, "Password must be at least 8 characters.", "error");
    }
    if (p.value !== c.value) {
      return show(m, "Passwords do not match.", "error");
    }

    const b = form.querySelector("button");
    b.disabled = true;
    b.classList.add("loading");

    try {
      const r = await fetch(`${API_BASE}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reset_token: resetToken,
          new_password: p.value,
        }),
      });
      let d;
      try { d = await r.json(); } catch { throw new Error("Unable to connect to LifeLink server."); }
      if (!r.ok) throw new Error(d.detail || "Password reset failed.");

      sessionStorage.removeItem("passwordResetEmail");
      sessionStorage.removeItem("otpVerified");
      sessionStorage.removeItem("resetToken");
      sessionStorage.removeItem("passwordResetAccountType");

      show(m, "Password changed successfully. You can now log in.", "success");
      setTimeout(() => (location.href = loginPage), 1200);
    } catch (err) {
      show(m, err.message, "error");
    } finally {
      b.disabled = false;
      b.classList.remove("loading");
    }
  });
});
