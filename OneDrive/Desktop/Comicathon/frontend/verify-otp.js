// Supports BOTH patient and Guardian password recovery through the same
// screen. forgot.js / guardian-login.js set "passwordResetAccountType"
// ("patient" or "guardian") before redirecting here, so we know which
// backend routes to call. Defaults to "patient" for backward compatibility.
const API_ROOT = "http://127.0.0.1:8000/api";
const ACCOUNT_TYPE = sessionStorage.getItem("passwordResetAccountType") || "patient";
const API_BASE = ACCOUNT_TYPE === "guardian" ? `${API_ROOT}/guardian` : `${API_ROOT}/auth`;
const BACK_PAGE = ACCOUNT_TYPE === "guardian" ? "guardian-login.html" : "forgot-password.html";

const OTP_TOTAL_SECONDS = 10 * 60; // must match backend OTP_EXPIRE_MINUTES default
const RESEND_COOLDOWN_SECONDS = 30;

const verifyOtpForm = document.getElementById("verifyOtpForm");
const otpBoxes = Array.from(document.querySelectorAll(".otp-digit"));
const otpHidden = document.getElementById("otp");
const verifyOtpButton = document.getElementById("verifyOtpButton");
const resendOtpButton = document.getElementById("resendOtpButton");
const resendCountdownEl = document.getElementById("resendCountdown");
const messageElement = document.getElementById("message");
const maskedEmailEl = document.getElementById("maskedEmail");
const otpExpiryEl = document.getElementById("otpExpiry");
const backLink = document.getElementById("backLink");

const email = sessionStorage.getItem("passwordResetEmail");

if (backLink) backLink.href = BACK_PAGE;

if (!email) {
  window.location.href = BACK_PAGE;
}

function maskEmail(addr) {
  const [user, domain] = addr.split("@");
  if (!domain) return addr;
  const visible = user.slice(0, 2);
  const stars = "*".repeat(Math.max(1, user.length - visible.length));
  return `${visible}${stars}@${domain}`;
}
if (maskedEmailEl && email) maskedEmailEl.textContent = maskEmail(email);

// ---------------- OTP box behaviour ----------------

function collectOtp() {
  return otpBoxes.map(b => b.value).join("");
}

function syncHidden() {
  otpHidden.value = collectOtp();
}

function clearBoxErrorState() {
  otpBoxes.forEach(b => b.classList.remove("otp-error"));
}

function fillBoxes(digits) {
  otpBoxes.forEach((box, i) => {
    box.value = digits[i] || "";
    box.classList.toggle("filled", !!digits[i]);
  });
  syncHidden();
}

otpBoxes.forEach((box, i) => {
  box.addEventListener("input", () => {
    box.value = box.value.replace(/\D/g, "").slice(0, 1);
    box.classList.toggle("filled", !!box.value);
    clearBoxErrorState();
    setMessage("");
    if (box.value && i < otpBoxes.length - 1) {
      otpBoxes[i + 1].focus();
    }
    syncHidden();
    if (collectOtp().length === 6) {
      verifyOtpForm.requestSubmit();
    }
  });

  box.addEventListener("keydown", (e) => {
    if (e.key === "Backspace" && !box.value && i > 0) {
      otpBoxes[i - 1].focus();
    }
  });

  box.addEventListener("paste", (e) => {
    e.preventDefault();
    const pasted = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6);
    if (pasted) {
      fillBoxes(pasted.split(""));
      otpBoxes[Math.min(pasted.length, 6) - 1]?.focus();
      if (pasted.length === 6) verifyOtpForm.requestSubmit();
    }
  });
});

otpBoxes[0]?.focus();

// ---------------- Expiry countdown ----------------

let expirySecondsLeft = OTP_TOTAL_SECONDS;
let expiryTimer = null;

function renderExpiry() {
  if (expirySecondsLeft <= 0) {
    otpExpiryEl.textContent = "Code expired. Please resend.";
    otpExpiryEl.classList.add("expiring");
    clearInterval(expiryTimer);
    return;
  }
  const mins = Math.floor(expirySecondsLeft / 60).toString().padStart(2, "0");
  const secs = (expirySecondsLeft % 60).toString().padStart(2, "0");
  otpExpiryEl.textContent = `Code expires in ${mins}:${secs}`;
  otpExpiryEl.classList.toggle("expiring", expirySecondsLeft <= 60);
}

function startExpiryCountdown() {
  expirySecondsLeft = OTP_TOTAL_SECONDS;
  renderExpiry();
  clearInterval(expiryTimer);
  expiryTimer = setInterval(() => {
    expirySecondsLeft--;
    renderExpiry();
  }, 1000);
}
startExpiryCountdown();

// ---------------- Resend cooldown ----------------

let resendSecondsLeft = RESEND_COOLDOWN_SECONDS;
let resendTimer = null;

function renderResend() {
  if (resendSecondsLeft <= 0) {
    resendOtpButton.disabled = false;
    resendOtpButton.textContent = "Resend OTP";
    clearInterval(resendTimer);
    return;
  }
  resendOtpButton.disabled = true;
  resendOtpButton.textContent = `Resend OTP in ${resendSecondsLeft}s`;
  resendSecondsLeft--;
}

function startResendCooldown() {
  resendSecondsLeft = RESEND_COOLDOWN_SECONDS;
  renderResend();
  clearInterval(resendTimer);
  resendTimer = setInterval(renderResend, 1000);
}
startResendCooldown();

// ---------------- Verify ----------------

verifyOtpForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const otp = collectOtp();

  if (!/^\d{6}$/.test(otp)) {
    setMessage("Please enter the full 6-digit code.", true);
    return;
  }

  setLoading(true);
  setMessage("");

  try {
    const response = await fetch(`${API_BASE}/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp }),
    });

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Unable to connect to LifeLink server.");
    }

    if (!response.ok) {
      otpBoxes.forEach(b => b.classList.add("otp-error"));
      const friendly = response.status === 429
        ? (data.detail || "Too many incorrect attempts. Please request a new OTP.")
        : (data.detail || "Incorrect OTP.");
      throw new Error(friendly);
    }

    sessionStorage.setItem("otpVerified", "true");
    sessionStorage.setItem("resetToken", data.reset_token || "");
    sessionStorage.setItem("passwordResetAccountType", ACCOUNT_TYPE);

    setMessage(data.message || "OTP verified successfully.", false, true);

    setTimeout(() => {
      window.location.href = "reset-password.html";
    }, 900);
  } catch (error) {
    setMessage(error.message || "Unable to connect to LifeLink server.", true);
    fillBoxes([]);
    otpBoxes[0]?.focus();
  } finally {
    setLoading(false);
  }
});

resendOtpButton.addEventListener("click", async () => {
  if (resendOtpButton.disabled) return;
  resendOtpButton.disabled = true;
  const originalLabel = resendOtpButton.textContent;
  resendOtpButton.textContent = "Sending...";

  try {
    const response = await fetch(`${API_BASE}/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Unable to connect to LifeLink server.");
    }

    if (!response.ok) {
      throw new Error(data.detail || "Unable to resend OTP.");
    }

    fillBoxes([]);
    clearBoxErrorState();
    otpBoxes[0]?.focus();
    setMessage("A new OTP has been sent.", false, true);
    startExpiryCountdown();
    startResendCooldown();
  } catch (error) {
    setMessage(error.message || "Unable to connect to LifeLink server.", true);
    startResendCooldown();
  }
});

// ---------------- Helpers ----------------

function setLoading(isLoading) {
  verifyOtpButton.disabled = isLoading;
  verifyOtpButton.classList.toggle("loading", isLoading);
  verifyOtpButton.querySelector(".btn-label").textContent = isLoading ? "Verifying..." : "Verify OTP";
}

function setMessage(text, isError = false, isSuccess = false) {
  messageElement.textContent = text;
  messageElement.classList.remove("error", "success", "show");
  if (text) {
    messageElement.classList.add(isError ? "error" : (isSuccess ? "success" : ""), "show");
  }
}
