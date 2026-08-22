// ================= AUTH GUARD =================
(function requireGuardianAuth() {
  if (localStorage.getItem('lifelink_guardian_auth') !== 'true') {
    window.location.href = '../guardian-login.html';
  }
})();

function logout() {
  localStorage.removeItem('lifelink_guardian_auth');
  localStorage.removeItem('lifelink_guardian_token');
  localStorage.removeItem('lifelink_guardian_user');
  window.location.href = '../guardian-login.html';
}

const API_BASE = "http://127.0.0.1:8000/api/guardian";

function authToken() {
  return localStorage.getItem('lifelink_guardian_token') || '';
}

async function apiFetch(path, options = {}) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
  const token = authToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(`${API_BASE}${path}`, Object.assign({}, options, { headers }));

  if (response.status === 401) {
    logout();
    throw new Error('Session expired. Please log in again.');
  }
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try { const body = await response.json(); detail = body.detail || body.message || detail; } catch {}
    throw new Error(detail);
  }
  if (response.status === 204) return null;
  return response.json();
}

function showToast(message, isError = false) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('show');
  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

let patients = [];
let activePatientId = null;

async function init() {
  const guardian = JSON.parse(localStorage.getItem('lifelink_guardian_user') || '{}');
  const greeting = document.getElementById('guardianGreeting');
  if (greeting && guardian.full_name) {
    greeting.textContent = `Welcome back, ${guardian.full_name.split(' ')[0]}`;
  }

  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('linkPatientBtn').addEventListener('click', () => {
    window.location.href = '../guardian-link.html';
  });

  // Theme toggle (independent of, but same convention as, the patient dashboard)
  const themeToggle = document.getElementById('themeToggle');
  if (localStorage.getItem('lifelink_guardian_theme') === 'dark') {
    document.body.classList.add('dark-theme');
    themeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
  }
  themeToggle.addEventListener('click', () => {
    const isDark = document.body.classList.toggle('dark-theme');
    localStorage.setItem('lifelink_guardian_theme', isDark ? 'dark' : 'light');
    themeToggle.innerHTML = isDark ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
  });

  try {
    patients = await apiFetch('/patients');
  } catch (err) {
    showToast(err.message, true);
    patients = [];
  }

  if (!patients.length) {
    document.getElementById('noPatientsState').hidden = false;
    return;
  }

  renderPatientSwitcher();
  await selectPatient(patients[0].id);
}

function renderPatientSwitcher() {
  const el = document.getElementById('patientSwitcher');
  if (patients.length <= 1) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.innerHTML = patients.map(p => `
    <button class="patient-chip" data-id="${p.id}">
      <i class="fa-solid fa-user"></i> ${escapeHtml(p.full_name)}
    </button>
  `).join('');
  el.querySelectorAll('.patient-chip').forEach(chip => {
    chip.addEventListener('click', () => selectPatient(Number(chip.dataset.id)));
  });
}

async function selectPatient(patientId) {
  activePatientId = patientId;
  document.getElementById('patientView').hidden = false;

  document.querySelectorAll('.patient-chip').forEach(chip => {
    chip.classList.toggle('active', Number(chip.dataset.id) === patientId);
  });

  const patient = patients.find(p => p.id === patientId);
  renderOverview(patient);
  renderStatus(patient);

  try {
    const medicines = await apiFetch(`/patients/${patientId}/medicines`);
    renderMedicines(medicines);
  } catch (err) {
    showToast(err.message, true);
    renderMedicines([]);
  }

  try {
    const emergency = await apiFetch(`/patients/${patientId}/emergency`);
    renderEmergency(emergency);
  } catch (err) {
    showToast(err.message, true);
  }
}

function kv(label, value) {
  return `<div class="kv"><label>${escapeHtml(label)}</label><span>${escapeHtml(value || '—')}</span></div>`;
}

function renderOverview(patient) {
  const el = document.getElementById('patientOverview');
  el.innerHTML = [
    kv('Name', patient.full_name),
    kv('Date of Birth', patient.date_of_birth),
    kv('Gender', patient.gender),
    kv('Blood Group', patient.blood_group),
    kv('Allergies', patient.allergies),
    kv('Emergency Contact', patient.emergency_contact_name && patient.emergency_contact_number
      ? `${patient.emergency_contact_name} (${patient.emergency_contact_number})`
      : patient.emergency_contact_name),
  ].join('');
}

function renderStatus(patient) {
  const el = document.getElementById('patientStatus');
  el.innerHTML = [
    kv('Connection Status', 'Connected'),
    kv('Monitoring', patient.full_name),
  ].join('');
  document.getElementById('statusNote').textContent =
    'Live vitals (heart rate, SpO2) are not shown because LifeLink does not currently store sensor data for this patient.';
}

function renderMedicines(medicines) {
  const el = document.getElementById('medicineList');
  document.getElementById('medCount').textContent = `${medicines.length} medicine${medicines.length === 1 ? '' : 's'}`;

  if (!medicines.length) {
    el.innerHTML = `<p class="empty-inline">No medications on record for this patient yet.</p>`;
    return;
  }

  el.innerHTML = medicines.map(m => `
    <div class="medicine-row">
      <div class="med-main">
        <span class="med-name">${escapeHtml(m.medicine_name)}</span>
        <span class="med-meta">${escapeHtml(m.dosage || '')} · ${escapeHtml(m.reminder_time || '')} · ${escapeHtml(m.frequency || '')}</span>
      </div>
      <span class="status-pill ${m.taken ? 'taken' : 'pending'}">${m.taken ? 'Taken' : 'Pending'}</span>
    </div>
  `).join('');
}

function renderEmergency(data) {
  const el = document.getElementById('emergencyInfo');
  const contacts = data.emergency_contacts || [];

  let html = '';
  if (!contacts.length) {
    html += `<p class="empty-inline">No emergency contact on record.</p>`;
  } else {
    html += contacts.map(c => `
      <div class="emergency-contact-row">
        <div>
          <div class="name">${escapeHtml(c.name)}</div>
          <div class="relation">${escapeHtml(c.relation || 'Emergency Contact')}</div>
        </div>
        ${c.phone ? `<a href="tel:${escapeHtml(c.phone)}"><i class="fa-solid fa-phone"></i> ${escapeHtml(c.phone)}</a>` : ''}
      </div>
    `).join('');
  }

  if (!data.recent_alerts || !data.recent_alerts.length) {
    html += `<p class="empty-inline">No recent emergency alerts.</p>`;
  }

  el.innerHTML = html;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

init();
