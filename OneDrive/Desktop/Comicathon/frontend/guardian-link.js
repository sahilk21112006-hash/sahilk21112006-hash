(function requireGuardianAuth() {
  if (localStorage.getItem('lifelink_guardian_auth') !== 'true') {
    window.location.href = 'guardian-login.html';
  }
})();

const API_BASE = "http://127.0.0.1:8000/api/guardian";

function authToken() {
  return localStorage.getItem('lifelink_guardian_token') || '';
}

function setMessage(el, text, type) {
  el.textContent = text;
  el.classList.remove("error", "success", "show");
  if (text) el.classList.add(type, "show");
}

async function redeemInvite(payload) {
  const response = await fetch(`${API_BASE}/invites/redeem`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${authToken()}`,
    },
    body: JSON.stringify(payload),
  });

  if (response.status === 401) {
    localStorage.removeItem('lifelink_guardian_auth');
    window.location.href = 'guardian-login.html';
    throw new Error('Session expired.');
  }

  let data;
  try { data = await response.json(); } catch { throw new Error("Unable to connect to LifeLink server."); }
  if (!response.ok) throw new Error(data.detail || "Invalid or expired Guardian code.");
  return data;
}

// ---------------- Tabs ----------------

const tabCode = document.getElementById('tabCode');
const tabQr = document.getElementById('tabQr');
const codePane = document.getElementById('codePane');
const qrPane = document.getElementById('qrPane');

tabCode.addEventListener('click', () => {
  tabCode.classList.add('active');
  tabQr.classList.remove('active');
  codePane.hidden = false;
  qrPane.hidden = true;
  stopScanner();
});

tabQr.addEventListener('click', () => {
  tabQr.classList.add('active');
  tabCode.classList.remove('active');
  qrPane.hidden = false;
  codePane.hidden = true;
});

// ---------------- Code entry ----------------

const codeForm = document.getElementById('codeForm');
const codeInput = document.getElementById('codeInput');
const linkMessage = document.getElementById('linkMessage');
const connectBtn = document.getElementById('connectBtn');

codeInput.addEventListener('input', () => {
  let digits = codeInput.value.replace(/\D/g, '').slice(0, 6);
  codeInput.value = digits.length > 3 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits;
});

codeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const clean = codeInput.value.replace(/\D/g, '');
  if (clean.length !== 6) {
    return setMessage(linkMessage, "Please enter the full 6-digit code.", "error");
  }

  connectBtn.disabled = true;
  connectBtn.classList.add('loading');
  setMessage(linkMessage, "", null);

  try {
    const data = await redeemInvite({ code: codeInput.value });
    setMessage(linkMessage, data.message || "Patient connected successfully.", "success");
    setTimeout(() => (window.location.href = 'guardian-dashboard/index.html'), 900);
  } catch (err) {
    setMessage(linkMessage, err.message, "error");
  } finally {
    connectBtn.disabled = false;
    connectBtn.classList.remove('loading');
  }
});

// ---------------- QR scanning ----------------

const startScanBtn = document.getElementById('startScanBtn');
const qrPlaceholder = document.getElementById('qrPlaceholder');
const qrReaderEl = document.getElementById('qrReader');
const qrMessage = document.getElementById('qrMessage');

let html5QrCode = null;
let scanning = false;

function extractQrToken(text) {
  // Accept either the "lifelink://guardian-link/<token>" scheme or a raw token.
  const match = text.match(/guardian-link\/([A-Za-z0-9_-]+)/);
  return match ? match[1] : text.trim();
}

async function onScanSuccess(decodedText) {
  if (!scanning) return;
  scanning = false;
  await stopScanner();

  setMessage(qrMessage, "Verifying invitation…", null);
  try {
    const token = extractQrToken(decodedText);
    const data = await redeemInvite({ qr_token: token });
    setMessage(qrMessage, data.message || "Patient connected successfully.", "success");
    setTimeout(() => (window.location.href = 'guardian-dashboard/index.html'), 900);
  } catch (err) {
    setMessage(qrMessage, err.message, "error");
  }
}

async function stopScanner() {
  if (html5QrCode && scanning) {
    try { await html5QrCode.stop(); } catch {}
  }
  scanning = false;
}

startScanBtn.addEventListener('click', async () => {
  if (typeof Html5Qrcode === 'undefined') {
    return setMessage(qrMessage, "QR scanner failed to load. Please use manual code entry.", "error");
  }

  qrPlaceholder.hidden = true;
  qrReaderEl.hidden = false;
  setMessage(qrMessage, "", null);

  html5QrCode = new Html5Qrcode("qrReader");
  try {
    scanning = true;
    await html5QrCode.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: 240 },
      onScanSuccess,
      () => {} // ignore per-frame scan misses
    );
  } catch (err) {
    scanning = false;
    qrReaderEl.hidden = true;
    qrPlaceholder.hidden = false;
    setMessage(qrMessage, "Camera access was denied or unavailable. Please use manual code entry instead.", "error");
  }
});

window.addEventListener('beforeunload', stopScanner);
