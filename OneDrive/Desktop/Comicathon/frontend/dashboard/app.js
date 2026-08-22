// ================= AUTH GUARD =================
// Redirect back to the login page if the user hasn't logged in this session.
(function requireAuth() {
  if (localStorage.getItem('lifelink_auth') !== 'true') {
    window.location.href = '../index.html';
  }
})();

function logout() {
  localStorage.removeItem('lifelink_auth');
  localStorage.removeItem('lifelink_token');
  localStorage.removeItem('lifelink_user');
  window.location.href = '../index.html';
}

// ================= BACKEND API CONFIG =================
// Change this if the backend is deployed somewhere other than localhost.
const API_BASE = "http://127.0.0.1:8000/api";

// Tracks whether the live medicines list was successfully loaded from the
// backend this session, so add/edit/delete know whether they can sync live
// or need to fall back to local-only behaviour.
let backendMedicinesLoaded = false;

function authToken() {
  return localStorage.getItem('lifelink_token') || '';
}

// Small fetch wrapper: adds the auth header, throws a readable error on
// non-2xx responses, and sends the user back to login if the token is dead.
async function apiFetch(path, options = {}) {
  const headers = Object.assign(
    { 'Content-Type': 'application/json' },
    options.headers || {}
  );
  const token = authToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(`${API_BASE}${path}`, Object.assign({}, options, { headers }));

  if (response.status === 401) {
    logout();
    throw new Error('Session expired. Please log in again.');
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      detail = body.detail || body.message || detail;
    } catch (_) { /* response wasn't JSON */ }
    throw new Error(detail);
  }

  if (response.status === 204) return null;
  return response.json();
}

// Turns a date-of-birth string into a whole-number age; returns null if unusable.
function computeAge(dobString) {
  if (!dobString) return null;
  const dob = new Date(dobString);
  if (isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

function patientFirstName() {
  return (userProfile.name || 'Patient').trim().split(/\s+/)[0];
}

// State Initialization
let medicines = JSON.parse(localStorage.getItem('lifelink_meds')) || [
  {id:'metformin-morning', name:'Metformin', dose:'500mg', time:'08:00', note:'with breakfast', taken:true},
  {id:'metformin-noon', name:'Metformin', dose:'500mg', time:'13:30', note:'with lunch', taken:false},
  {id:'bp-morning', name:'Amlodipine', dose:'5mg', time:'08:00', note:'take with water', taken:true},
  {id:'vitaminD', name:'Vitamin D3', dose:'1 tablet', time:'08:00', note:'', taken:false},
  {id:'aspirin-evening', name:'Aspirin', dose:'75mg', time:'20:00', note:'after dinner', taken:false},
  {id:'statin-night', name:'Atorvastatin', dose:'10mg', time:'22:00', note:'before sleep', taken:false},
];

// ================= PROFILE STATE =================
let userProfile = JSON.parse(localStorage.getItem('lifelink_profile')) || {
  name: 'Richard S.',
  age: 48,
  gender: 'Male',
  blood: 'A+',
  email: 'richard.s@lifelink.ai',
  phone: '+1 555-0142',
  allergy: 'Penicillin',
  emName: 'Jassu',
  emPhone: '9876543210',
  guardian: 'Sarah S.',
  address: 'Not set',
  avatarColor: null,
  notifications: true
};

function saveProfile() {
  localStorage.setItem('lifelink_profile', JSON.stringify(userProfile));
}

// Fetch the authoritative profile from the backend and merge it into local
// state. If the request fails (offline, server down, etc.) we silently keep
// whatever was already cached in localStorage so the dashboard still works.
async function loadProfileFromBackend() {
  try {
    const data = await apiFetch('/users/me');
    userProfile.name = data.full_name || userProfile.name;
    userProfile.email = data.email || userProfile.email;
    userProfile.phone = data.phone || userProfile.phone;
    userProfile.gender = data.gender || userProfile.gender;
    userProfile.blood = data.blood_group || userProfile.blood;
    userProfile.allergy = data.allergies || '';
    userProfile.address = data.address || '';
    userProfile.guardian = data.guardian_name || userProfile.guardian;
    userProfile.emName = data.emergency_contact_name || userProfile.emName;
    userProfile.emPhone = data.emergency_contact_number || userProfile.emPhone;

    const age = computeAge(data.date_of_birth);
    if (age !== null) userProfile.age = age;

    // Prefer a dedicated emergency-contact record if one exists on the backend.
    try {
      const contacts = await apiFetch('/emergency/contacts');
      if (Array.isArray(contacts) && contacts.length > 0) {
        userProfile.emName = contacts[0].name || userProfile.emName;
        userProfile.emPhone = contacts[0].phone || userProfile.emPhone;
      }
    } catch (contactErr) {
      console.warn('Could not load emergency contacts:', contactErr);
    }

    saveProfile();
  } catch (err) {
    console.warn('Could not load profile from server, using cached/local data:', err);
  }
}

function initialsOf(name) {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  return ((parts[0] ? parts[0][0] : '') + (parts[1] ? parts[1][0] : '')).toUpperCase();
}

// Push the current profile into every UI surface that mirrors patient data
function syncProfileEverywhere() {
  const initials = initialsOf(userProfile.name);

  const avatarDisplay = document.getElementById('avatarDisplay');
  if (avatarDisplay) avatarDisplay.textContent = initials;

  const profileAvatarBig = document.getElementById('profileAvatarBig');
  if (profileAvatarBig) {
    profileAvatarBig.textContent = initials;
    if (userProfile.avatarColor) {
      profileAvatarBig.style.background = userProfile.avatarColor;
    }
  }

  const medIdAvatar = document.getElementById('medIdAvatar');
  if (medIdAvatar) medIdAvatar.textContent = initials;

  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  setText('profileHeroName', userProfile.name);
  setText('profileHeroSub', `${userProfile.email} · Age ${userProfile.age}`);
  setText('profileBadgeBlood', userProfile.blood);
  setText('profileBadgeAllergy', userProfile.allergy || 'None reported');

  setText('pvName', userProfile.name);
  setText('pvAge', userProfile.age);
  setText('pvGender', userProfile.gender);
  setText('pvBlood', userProfile.blood);
  setText('pvEmail', userProfile.email);
  setText('pvPhone', userProfile.phone);
  setText('pvAllergy', userProfile.allergy || 'None reported');

  setText('pvEmName', userProfile.emName);
  setText('pvEmPhone', userProfile.emPhone);
  setText('pvGuardian', userProfile.guardian);
  setText('pvAddress', userProfile.address || 'Not set');

  setText('medIdPatient', `${userProfile.name} (Age ${userProfile.age})`);
  setText('medIdBlood', `${bloodLongName(userProfile.blood)} (${userProfile.blood})`);
  setText('medIdAllergy', userProfile.allergy || 'None reported');
  setText('medIdEmergency', `${userProfile.emName} (${userProfile.emPhone})`);

  setText('docPatientName', `${userProfile.name} (${userProfile.gender}, ${userProfile.age})`);
  setText('docBlood', userProfile.blood);
  setText('docAllergy', userProfile.allergy || 'None reported');
  setText('docGuardian', userProfile.guardian);
}

function bloodLongName(code) {
  if (!code) return 'Unknown';
  const sign = code.includes('+') ? 'Positive' : 'Negative';
  const letters = code.replace('+', '').replace('-', '');
  return `${letters} ${sign}`;
}

// Populate the editable form fields from current state
function fillProfileEditForm() {
  document.getElementById('peName').value = userProfile.name;
  document.getElementById('peAge').value = userProfile.age;
  document.getElementById('peGender').value = userProfile.gender;
  document.getElementById('peBlood').value = userProfile.blood;
  const emailField = document.getElementById('peEmail');
  emailField.value = userProfile.email;
  emailField.disabled = true;
  emailField.title = 'Your login email can\'t be changed here.';
  document.getElementById('peId').value = userProfile.phone;
  document.getElementById('peAllergy').value = userProfile.allergy;
  document.getElementById('peEmName').value = userProfile.emName;
  document.getElementById('peEmPhone').value = userProfile.emPhone;
  document.getElementById('peGuardian').value = userProfile.guardian;
  document.getElementById('peAddress').value = userProfile.address;
}

function toggleProfileEdit() {
  const isEditing = document.getElementById('profileEditGrid').style.display !== 'none';
  if (isEditing) {
    cancelProfileEdit();
    return;
  }
  fillProfileEditForm();
  document.getElementById('profileViewGrid').style.display = 'none';
  document.getElementById('profileEditGrid').style.display = 'grid';
  document.getElementById('profileEmergencyView').style.display = 'none';
  document.getElementById('profileEmergencyEdit').style.display = 'grid';
  document.getElementById('profileSaveBar').classList.add('show');
  document.getElementById('profileEditToggleBtn').innerHTML = '<i class="fa-solid fa-xmark"></i> <span>Close editor</span>';
}

function cancelProfileEdit() {
  document.getElementById('profileViewGrid').style.display = 'grid';
  document.getElementById('profileEditGrid').style.display = 'none';
  document.getElementById('profileEmergencyView').style.display = 'grid';
  document.getElementById('profileEmergencyEdit').style.display = 'none';
  document.getElementById('profileSaveBar').classList.remove('show');
  document.getElementById('profileEditToggleBtn').innerHTML = '<i class="fa-solid fa-pen-to-square"></i> <span>Edit Profile</span>';
}

async function saveProfileChanges() {
  userProfile.name = document.getElementById('peName').value.trim() || userProfile.name;
  userProfile.age = document.getElementById('peAge').value || userProfile.age;
  userProfile.gender = document.getElementById('peGender').value;
  userProfile.blood = document.getElementById('peBlood').value;
  userProfile.phone = document.getElementById('peId').value.trim() || userProfile.phone;
  userProfile.allergy = document.getElementById('peAllergy').value.trim();
  userProfile.emName = document.getElementById('peEmName').value.trim() || userProfile.emName;
  userProfile.emPhone = document.getElementById('peEmPhone').value.trim() || userProfile.emPhone;
  userProfile.guardian = document.getElementById('peGuardian').value.trim() || userProfile.guardian;
  userProfile.address = document.getElementById('peAddress').value.trim();

  saveProfile();
  syncProfileEverywhere();
  cancelProfileEdit();

  try {
    await apiFetch('/users/me', {
      method: 'PUT',
      body: JSON.stringify({
        full_name: userProfile.name,
        phone: userProfile.phone,
        gender: userProfile.gender,
        blood_group: userProfile.blood,
        allergies: userProfile.allergy,
        address: userProfile.address,
        guardian_name: userProfile.guardian,
        emergency_contact_name: userProfile.emName,
        emergency_contact_number: userProfile.emPhone,
      })
    });
  } catch (err) {
    console.warn('Profile saved locally but failed to sync to server:', err);
    alert('Saved on this device, but I could not reach the server to sync your profile. Please check your connection and try again.');
  }
}

// Cycle the profile avatar through a handful of gradient accents
function changeProfileAvatarColor() {
  const options = [
    'linear-gradient(135deg, var(--secondary), var(--primary-light))',
    'linear-gradient(135deg, #F59E0B, #EF4444)',
    'linear-gradient(135deg, #8B5CF6, #38BDF8)',
    'linear-gradient(135deg, #22C55E, #14B8A6)',
  ];
  const current = userProfile.avatarColor;
  const idx = options.indexOf(current);
  userProfile.avatarColor = options[(idx + 1) % options.length];
  saveProfile();
  syncProfileEverywhere();
}

function toggleThemeFromProfile() {
  toggleTheme();
}

function resetProfileData() {
  if (!confirm('This clears your locally saved profile, medicines, and preferences on this device. Continue?')) return;
  localStorage.removeItem('lifelink_profile');
  localStorage.removeItem('lifelink_meds');
  localStorage.removeItem('theme');
  window.location.reload();
}

// Adherence strip static records
const weekData = [
  {label:'M', status:'full'}, {label:'T', status:'full'}, {label:'W', status:'partial'},
  {label:'T', status:'full'}, {label:'F', status:'missed'}, {label:'S', status:'full'},
  {label:'S', status:'today'},
];

// Coordinates state
let userCoords = { lat: 40.7128, lng: -74.0060 }; // Default: New York City
let map = null;
let userMarker = null;
let hospitalMarkers = [];

// Audio Context for High Fidelity calling ringers / tones
let audioCtx = null;
let ringInterval = null;
let activeCallTimer = null;
let callSeconds = 0;
let isMuted = false;
let isSpeaker = false;

// AI model training state
let isTrained = false;

// Offline mode state
let isOffline = false;

// Local Storage Save
function saveState() {
  localStorage.setItem('lifelink_meds', JSON.stringify(medicines));
}

// Converts a backend Medicine record into the shape the UI renders.
function mapBackendMedicine(m) {
  return {
    id: String(m.id),
    name: m.medicine_name,
    dose: m.dosage || '—',
    time: m.reminder_time || '00:00',
    note: m.notes || '',
    taken: !!m.taken
  };
}

// Fetch the real medicines list from the backend. Falls back to whatever is
// cached locally (or the built-in demo list) if the server can't be reached.
async function loadMedicinesFromBackend() {
  try {
    const data = await apiFetch('/medicines/');
    medicines = data.map(mapBackendMedicine);
    backendMedicinesLoaded = true;
    saveState();
  } catch (err) {
    backendMedicinesLoaded = false;
    console.warn('Could not load medicines from server, using cached/local data:', err);
  }
}

// Time Utilities
function timeToMinutes(t){
  if(!t) return 0;
  const [h,m] = t.split(':').map(Number);
  return h*60+m;
}

function fmtTime(t){
  if(!t) return '—';
  const [h,m] = t.split(':').map(Number);
  const period = h>=12 ? 'PM':'AM';
  const h12 = h%12===0 ? 12 : h%12;
  return `${h12}:${m.toString().padStart(2,'0')} ${period}`;
}

function periodOf(t){
  const mins = timeToMinutes(t);
  if(mins < 11*60) return {key:'morning', label:'Morning', dot:'var(--secondary)'};
  if(mins < 16*60) return {key:'afternoon', label:'Afternoon', dot:'var(--warning)'};
  if(mins < 20*60) return {key:'evening', label:'Evening', dot:'var(--primary)'};
  return {key:'night', label:'Night', dot:'var(--text-soft)'};
}

// Tab switcher
function switchTab(tabId) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  
  document.getElementById(`tab-${tabId}`).classList.add('active');
  document.getElementById(`nav-${tabId}`).classList.add('active');

  // Custom Label for page
  const labelMapping = {
    'dashboard': 'Medicine Dashboard',
    'medications': 'Scheduled Medications',
    'hospitals': 'Hospital Locator',
    'sharing': 'Guardian Data Portal',
    'chat': 'AI Health Companion',
    'offline': 'Emergency Controls',
    'profile': 'My Profile'
  };
  document.getElementById('currentTabLabel').textContent = labelMapping[tabId];

  if (tabId === 'hospitals') {
    // Small timeout to allow Leaflet container to layout properly
    setTimeout(() => {
      initMap();
    }, 200);
  } else if (tabId === 'chat') {
    loadConversations();
  }
}

// Theme Toggler
function toggleTheme() {
  const isDark = document.body.classList.toggle('dark-theme');
  const icon = document.getElementById('themeIcon');
  if (isDark) {
    icon.className = 'fa-solid fa-sun';
  } else {
    icon.className = 'fa-solid fa-moon';
  }
  localStorage.setItem('theme', isDark ? 'dark' : 'light');

  const profileToggle = document.getElementById('profileDarkToggle');
  if (profileToggle) profileToggle.checked = isDark;
}

// Load previously saved theme (kept consistent with the rest of the site)
function loadSavedTheme() {
  const savedTheme = localStorage.getItem('theme');
  const isDark = savedTheme === 'dark';
  document.body.classList.toggle('dark-theme', isDark);
  const icon = document.getElementById('themeIcon');
  if (icon) icon.className = isDark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
  const profileToggle = document.getElementById('profileDarkToggle');
  if (profileToggle) profileToggle.checked = isDark;
}

// Offline Mode Simulator
function toggleOfflineMode() {
  isOffline = !isOffline;
  const badge = document.getElementById('offlineBadge');
  const icon = document.getElementById('offlineWifiIcon');
  
  if (isOffline) {
    badge.style.display = 'inline-flex';
    icon.className = 'fa-solid fa-wifi-slash';
    icon.style.color = 'var(--emergency)';
    addChatMessage("LifeLink AI Mode: Simulated offline. The AI companion is now working entirely local. Direct emergency templates loaded.");
  } else {
    badge.style.display = 'none';
    icon.className = 'fa-solid fa-wifi';
    icon.style.color = '';
    addChatMessage("LifeLink AI Mode: Connected to online cloud syncing portals.");
  }
}

// Adherence Render
function renderAdherence(){
  const strip = document.getElementById('adherenceStrip');
  if (!strip) return;
  strip.innerHTML = weekData.map(d => {
    const cls = d.status === 'today' ? 'full today' : d.status;
    const label = d.status === 'today' ? '•' : (d.status==='full' ? '<i class="fa-solid fa-check"></i>' : d.status==='partial' ? '½' : '<i class="fa-solid fa-xmark"></i>');
    return `<div class="day"><div class="chip ${cls}">${label}</div><span>${d.label}</span></div>`;
  }).join('');
}

// Main Medications list Renderer
function renderTimeline(){
  const timeline = document.getElementById('timeline');
  const fullList = document.getElementById('medications-list-full');
  if (!timeline || !fullList) return;
  
  const groups = {};
  medicines.slice().sort((a,b)=>timeToMinutes(a.time)-timeToMinutes(b.time)).forEach(m=>{
    const p = periodOf(m.time);
    if(!groups[p.key]) groups[p.key] = {meta:p, items:[]};
    groups[p.key].items.push(m);
  });

  const order = ['morning','afternoon','evening','night'];
  let timelineHtml = '';
  let totalCount = 0;

  order.forEach(key=>{
    if(!groups[key]) return;
    const {meta, items} = groups[key];
    totalCount += items.length;
    
    timelineHtml += `<div class="period">
      <div class="period-head">
        <span class="period-dot" style="background:${meta.dot}"></span>
        <h3>${meta.label}</h3>
        <span>· ${items.length} dose${items.length>1?'s':''}</span>
      </div>`;
    
    items.forEach(m=>{
      const now = new Date();
      const nowMins = now.getHours()*60+now.getMinutes();
      const medMins = timeToMinutes(m.time);
      
      let stateClass = '';
      if(m.taken) stateClass = 'taken';
      else if(medMins < nowMins - 30) stateClass = 'missed';
      else if(Math.abs(medMins-nowMins) <= 30) stateClass = 'due';

      timelineHtml += `<div class="med-card ${stateClass}">
        <div class="pill-icon">
          <i class="fa-solid fa-capsules"></i>
        </div>
        <div class="med-info">
          <div class="med-name">${m.name} <span style="font-weight:500;color:var(--text-soft)">${m.dose || '—'}</span></div>
          <div class="med-meta">${m.note ? m.note : 'no notes'}</div>
        </div>
        <div style="text-align:right; margin-right:12px;">
          <div class="med-time">${fmtTime(m.time)}</div>
        </div>
        <button class="status-btn ${m.taken?'checked':''}" onclick="toggleTaken('${m.id}')">
          <i class="fa-solid fa-check"></i>
        </button>
      </div>`;
    });
    timelineHtml += `</div>`;
  });

  if(medicines.length === 0){
    timelineHtml = `<div class="empty"><i class="fa-solid fa-capsules"></i><br>No medicines added yet.<br>Tap "+" below to set your first reminder.</div>`;
  }
  
  timeline.innerHTML = timelineHtml;
  document.getElementById('timelineCount').textContent = `${medicines.filter(x=>x.taken).length} of ${totalCount} taken`;
  document.getElementById('totalMedsCount').textContent = `${totalCount} reminders active`;

  // Render static page medications list under Meds Tab
  let fullListHtml = '';
  medicines.forEach(m => {
    fullListHtml += `<div class="med-card">
      <div class="pill-icon" style="background:rgba(15, 118, 110, 0.08); color:var(--primary);">
        <i class="fa-solid fa-prescription-bottle-medical"></i>
      </div>
      <div class="med-info">
        <div class="med-name">${m.name} <span style="font-weight:500;color:var(--text-soft);">${m.dose}</span></div>
        <div class="med-meta"><i class="fa-solid fa-clock"></i> Scheduled: ${fmtTime(m.time)} ${m.note ? '· '+m.note : ''}</div>
      </div>
      <button class="btn btn-cancel btn-sm" style="color:var(--emergency); border-color:rgba(239, 68, 68, 0.2); padding: 8px 12px;" onclick="deleteMed('${m.id}')">
        <i class="fa-solid fa-trash-can"></i>
      </button>
    </div>`;
  });
  if(medicines.length === 0) {
    fullListHtml = `<div class="empty">No active prescriptions.</div>`;
  }
  fullList.innerHTML = fullListHtml;

  updateHero();
}

// Toggle Taken state
async function toggleTaken(id){
  const m = medicines.find(x=>x.id===id);
  if (!m) return;

  if (backendMedicinesLoaded && /^\d+$/.test(id)) {
    try {
      const updated = await apiFetch(`/medicines/${id}/taken`, { method: 'PATCH' });
      m.taken = !!updated.taken;
    } catch (err) {
      console.warn('Could not sync taken-status to server, updating locally only:', err);
      m.taken = !m.taken;
    }
  } else {
    m.taken = !m.taken;
  }

  saveState();
  renderTimeline();
}

// Delete Medication
async function deleteMed(id) {
  if (!confirm("Are you sure you want to delete this medication reminder?")) return;

  if (backendMedicinesLoaded && /^\d+$/.test(id)) {
    try {
      await apiFetch(`/medicines/${id}`, { method: 'DELETE' });
    } catch (err) {
      alert(`Could not delete this medicine from the server: ${err.message}`);
      return;
    }
  }

  medicines = medicines.filter(m => m.id !== id);
  saveState();
  renderTimeline();
}

// Take Upcoming Med
function takeUpcomingMed() {
  const now = new Date();
  const nowMins = now.getHours()*60+now.getMinutes();
  const upcoming = medicines
    .filter(m=>!m.taken)
    .sort((a,b)=>timeToMinutes(a.time)-timeToMinutes(b.time));

  let next = upcoming.find(m=>timeToMinutes(m.time) >= nowMins) || upcoming[0];
  if (next) {
    toggleTaken(next.id); // routes through the synced path (backend or local fallback)
  }
}

// Snooze Upcoming Med
function snoozeUpcomingMed() {
  alert("Upcoming dose snoozed for 10 minutes.");
}

// Update Hero Adherence Ring Info
function updateHero(){
  const now = new Date();
  const nowMins = now.getHours()*60+now.getMinutes();
  const upcoming = medicines
    .filter(m=>!m.taken)
    .sort((a,b)=>timeToMinutes(a.time)-timeToMinutes(b.time));

  let next = upcoming.find(m=>timeToMinutes(m.time) >= nowMins) || upcoming[0];

  if(!next){
    document.getElementById('nextMedName').textContent = "All caught up 🎉";
    document.getElementById('nextMedTime').textContent = "No more doses due today";
    document.getElementById('ringMinutes').textContent = "✓";
    document.getElementById('ringUnit').textContent = "";
    setRing(1);
    return;
  }

  let diff = timeToMinutes(next.time) - nowMins;
  let overdue = diff < 0;
  document.getElementById('nextMedName').textContent = `${next.name} · ${next.dose}`;
  document.getElementById('nextMedTime').textContent =
    overdue ? `Overdue since ${fmtTime(next.time)}` : `Due at ${fmtTime(next.time)}${next.note ? ' · '+next.note : ''}`;
  
  if (overdue) {
    document.getElementById('ringMinutes').textContent = "!";
    document.getElementById('ringUnit').textContent = "OVERDUE";
    setRing(1);
  } else {
    document.getElementById('ringMinutes').textContent = diff;
    document.getElementById('ringUnit').textContent = "min left";
    setRing(Math.min(diff/60, 1));
  }
}

function setRing(fraction){
  const ring = document.getElementById('ringFg');
  if (!ring) return;
  const circumference = 276;
  const offset = circumference - (fraction * circumference);
  ring.style.strokeDashoffset = offset;
}

// Add Med Modals
function openModal(){ document.getElementById('overlay').classList.add('show'); }
function closeModal(){ document.getElementById('overlay').classList.remove('show'); }

async function addMedicine(){
  const name = document.getElementById('inpName').value.trim();
  const dose = document.getElementById('inpDose').value.trim();
  const time = document.getElementById('inpTime').value;
  const note = document.getElementById('inpNote').value.trim();
  if(!name || !time){ alert('Please enter at least a name and time.'); return; }

  if (backendMedicinesLoaded) {
    try {
      const created = await apiFetch('/medicines/', {
        method: 'POST',
        body: JSON.stringify({
          medicine_name: name,
          dosage: dose || '—',
          reminder_time: time,
          notes: note,
          taken: false
        })
      });
      medicines.push(mapBackendMedicine(created));
    } catch (err) {
      alert(`Could not save this medicine to the server: ${err.message}`);
      return;
    }
  } else {
    medicines.push({
      id: 'local-' + Date.now(),
      name,
      dose: dose || '—',
      time,
      note,
      taken: false
    });
  }

  document.getElementById('inpName').value = '';
  document.getElementById('inpDose').value = '';
  document.getElementById('inpNote').value = '';

  closeModal();
  saveState();
  renderTimeline();
}


// ==================== DYNAMIC COMPLIANCE TRAINING SYSTEM ====================
function trainAIModel() {
  const consoleEl = document.getElementById('aiConsole');
  const trainBtn = document.getElementById('trainBtn');
  consoleEl.style.display = 'block';
  consoleEl.innerHTML = '';
  trainBtn.disabled = true;
  
  const logs = [
    "[INFO] Loading compliance tensor cores...",
    "[INFO] Querying localStorage database logs (24 data points)...",
    "[CALIBRATE] Analyzing weekly timezone shifts...",
    "[ANALYSIS] Metformin (Noon) shows recurrent delay offset of +18.4 mins.",
    "[ANALYSIS] Vitamin D3 shows strong weekend forgetfulness cluster (p=0.45).",
    "[TRAINING] Adjusting weights on sleep cycles and lunch schedules...",
    "[OPTIMIZE] Generating ideal compliance correction plan...",
    "[SUCCESS] Neural Network converged in 1.48s. Accuracy: 98.7%!"
  ];

  let i = 0;
  function printNextLog() {
    if (i < logs.length) {
      consoleEl.innerHTML += logs[i] + "<br>";
      consoleEl.scrollTop = consoleEl.scrollHeight;
      i++;
      setTimeout(printNextLog, 250);
    } else {
      // Complete training UI updates
      isTrained = true;
      document.getElementById('aiStatusPill').textContent = 'Calibrated';
      document.getElementById('aiStatusPill').style.background = 'var(--success)';
      document.getElementById('aiStatusPill').style.color = '#fff';
      document.getElementById('aiAcc').textContent = '98.7%';
      document.getElementById('aiShift').textContent = 'Metformin Noon -> 13:45';
      document.getElementById('aiRecBox').style.display = 'block';
      trainBtn.disabled = false;
      trainBtn.innerHTML = '<i class="fa-solid fa-square-poll-vertical"></i> Re-Train Model';
    }
  }
  printNextLog();
}

function applyAIOptimizations() {
  if (!isTrained) return;
  
  // Auto-adjust metformin
  const metformin = medicines.find(m => m.id === 'metformin-noon');
  if (metformin) {
    metformin.time = '13:45';
    metformin.note = 'with lunch (AI Optimized Time)';
  }

  // Auto-adjust vitamin D
  const vitD = medicines.find(m => m.id === 'vitaminD');
  if (vitD) {
    vitD.time = '08:00';
    vitD.note = 'Take with morning Amlodipine (AI Optimized)';
  }

  saveState();
  renderTimeline();
  alert("AI Optimizations Applied: Schedules adjusted automatically.");
  document.getElementById('aiRecBox').style.display = 'none';
}


// ==================== INTERACTIVE LEAFLET MAP & GEOLOCATION ====================
function initMap() {
  if (map) return; // Map already loaded
  
  map = L.map('map').setView([userCoords.lat, userCoords.lng], 14);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  // Setup Custom Icon
  const customIcon = L.divIcon({
    className: 'custom-div-icon',
    html: "<div style='background:var(--primary); width:12px; height:12px; border-radius:50%; border:2px solid white; box-shadow:0 0 10px rgba(0,0,0,0.3)'></div>",
    iconSize: [12, 12]
  });

  userMarker = L.marker([userCoords.lat, userCoords.lng], { icon: customIcon }).addTo(map)
    .bindPopup('Your Current Location')
    .openPopup();

  renderHospitals();
}

function locateUser() {
  if (!navigator.geolocation) {
    alert("Geolocation is not supported by your browser. Using realistic emergency fallback coordinates.");
    updateCoordinates(40.7128, -74.0060);
    return;
  }
  
  document.getElementById('coordsDisplay').querySelector('span').textContent = "Fetching GPS logs...";
  
  navigator.geolocation.getCurrentPosition(
    (position) => {
      updateCoordinates(position.coords.latitude, position.coords.longitude);
    },
    (error) => {
      alert("GPS Access Denied. Loading city hospitals baseline coordinates.");
      updateCoordinates(40.73061, -73.935242); // alternate NY coordinates
    }
  );
}

function updateCoordinates(lat, lng) {
  userCoords = { lat, lng };
  document.getElementById('coordsDisplay').querySelector('span').textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  
  if (map) {
    map.setView([lat, lng], 14);
    userMarker.setLatLng([lat, lng]);
  }
  renderHospitals();
}

// Haversine distance in km between two lat/lng points
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Local fallback used only if the live lookup fails (offline / network blocked)
const FALLBACK_HOSPITALS = [
  { name: "Metro General Hospital & Emergency", latShift: 0.008, lngShift: -0.005 },
  { name: "St. Jude Clinic & Cardiac Care", latShift: -0.006, lngShift: 0.009 },
  { name: "Mercy Trauma & Pediatric Center", latShift: 0.012, lngShift: 0.011 }
];

let hospitalRequestToken = 0;

async function renderHospitals() {
  // Clear existing markers
  hospitalMarkers.forEach(marker => map.removeLayer(marker));
  hospitalMarkers = [];

  const container = document.getElementById('hospitalList');
  const countEl = document.getElementById('hospCount');
  if (!container) return;

  container.innerHTML = `<div class="hospital-loading" style="padding:16px; text-align:center; opacity:0.7;">
    <i class="fa-solid fa-spinner fa-spin"></i> Searching nearby hospitals via OpenStreetMap...
  </div>`;
  if (countEl) countEl.textContent = 'Searching...';

  // Each call gets a token so a slow older request can't overwrite a newer result
  const myToken = ++hospitalRequestToken;

  let hospitals = [];
  try {
    hospitals = await fetchNearbyHospitals(userCoords.lat, userCoords.lng);
  } catch (err) {
    console.warn('Live hospital lookup failed, using fallback list:', err);
  }
  if (myToken !== hospitalRequestToken) return; // a newer request superseded this one

  if (!hospitals.length) {
    // Fallback so the UI is never empty (e.g. offline or Overpass API unreachable)
    hospitals = FALLBACK_HOSPITALS.map(h => ({
      name: h.name,
      lat: userCoords.lat + h.latShift,
      lng: userCoords.lng + h.lngShift,
      phone: null,
      address: null,
      distKm: haversineKm(userCoords.lat, userCoords.lng, userCoords.lat + h.latShift, userCoords.lng + h.lngShift)
    }));
  }

  hospitals.sort((a, b) => a.distKm - b.distKm);
  hospitals = hospitals.slice(0, 8);

  let listHtml = '';

  hospitals.forEach((h) => {
    const hospIcon = L.divIcon({
      className: 'hosp-div-icon',
      html: `<div style="background:var(--emergency); color:#fff; width:22px; height:22px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:10px; border:2px solid white; box-shadow:0 0 10px rgba(0,0,0,0.3)"><i class="fa-solid fa-h"></i></div>`,
      iconSize: [22, 22]
    });

    const marker = L.marker([h.lat, h.lng], { icon: hospIcon }).addTo(map)
      .bindPopup(`<strong>${escapeHtml(h.name)}</strong><br>Distance: ${h.distKm.toFixed(2)} km`);
    hospitalMarkers.push(marker);

    const callBtn = h.phone
      ? `<a href="tel:${h.phone}" class="btn btn-take btn-sm" style="border:1px solid var(--border)">
          <i class="fa-solid fa-phone"></i> Call
        </a>`
      : `<a href="https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lng}#map=17/${h.lat}/${h.lng}" target="_blank" rel="noopener" class="btn btn-take btn-sm" style="border:1px solid var(--border)">
          <i class="fa-solid fa-map"></i> View
        </a>`;

    listHtml += `<div class="hospital-item">
      <div>
        <div class="hospital-name"><i class="fa-solid fa-hospital" style="color:var(--emergency);"></i> ${escapeHtml(h.name)}</div>
        <div class="hospital-dist">${h.distKm.toFixed(2)} km away · Approx: ${Math.max(1, Math.round(h.distKm * 2))} mins driving${h.address ? ' · ' + escapeHtml(h.address) : ''}</div>
      </div>
      <div class="hosp-actions">
        ${callBtn}
        <button class="btn btn-save btn-sm" onclick="shareLocationToHospital('${escapeHtml(h.name).replace(/'/g, "\\'")}', ${h.distKm.toFixed(2)})">
          <i class="fa-solid fa-share-nodes"></i> Share Details
        </button>
      </div>
    </div>`;
  });

  container.innerHTML = listHtml || `<div style="padding:16px; text-align:center; opacity:0.7;">No hospitals found nearby.</div>`;
  if (countEl) countEl.textContent = `${hospitals.length} Centers Detected`;
}

// Queries the free OpenStreetMap Overpass API for real hospitals/clinics near (lat, lng)
async function fetchNearbyHospitals(lat, lng, radiusMeters = 8000) {
  const query = `
    [out:json][timeout:15];
    (
      node["amenity"="hospital"](around:${radiusMeters},${lat},${lng});
      way["amenity"="hospital"](around:${radiusMeters},${lat},${lng});
      node["amenity"="clinic"](around:${radiusMeters},${lat},${lng});
    );
    out center 20;
  `;

  const response = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: query,
    headers: { 'Content-Type': 'text/plain' }
  });

  if (!response.ok) throw new Error(`Overpass API error: ${response.status}`);
  const data = await response.json();

  return (data.elements || [])
    .map(el => {
      const hLat = el.lat ?? el.center?.lat;
      const hLng = el.lon ?? el.center?.lon;
      if (hLat == null || hLng == null) return null;
      const tags = el.tags || {};
      const addressParts = [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']].filter(Boolean);
      return {
        name: tags.name || 'Unnamed Medical Center',
        lat: hLat,
        lng: hLng,
        phone: tags.phone || tags['contact:phone'] || null,
        address: addressParts.length ? addressParts.join(' ') : null,
        distKm: haversineKm(lat, lng, hLat, hLng)
      };
    })
    .filter(Boolean);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function shareLocationToHospital(hospitalName, distance) {
  alert(`Connected securely! Location coordinates (${userCoords.lat.toFixed(5)}, ${userCoords.lng.toFixed(5)}) & Patient Medical Card synced with ${hospitalName} emergency desk. (Simulated Action)`);
}


// ==================== SOS EMERGENCY VOICE CALL SIMULATOR ====================
let sosTimeout = null;
let countdownVal = 5;

function triggerSOSCountdown() {
  document.getElementById('sosOverlay').style.display = 'flex';
  document.getElementById('sosCountdownScreen').style.display = 'block';
  document.getElementById('sosActiveCall').style.display = 'none';
  countdownVal = 5;
  document.getElementById('sosCountdownNumber').textContent = countdownVal;
  
  // Play countdown alerts using audio context synthesizers
  playBeepSound(440, 100);

  sosTimeout = setInterval(() => {
    countdownVal--;
    if (countdownVal > 0) {
      document.getElementById('sosCountdownNumber').textContent = countdownVal;
      playBeepSound(440, 100);
    } else {
      clearInterval(sosTimeout);
      startActiveEmergencyCall();
    }
  }, 1000);
}

function cancelSOS() {
  clearInterval(sosTimeout);
  document.getElementById('sosOverlay').style.display = 'none';
}

// Play audio beeps using built-in browser Web Audio API
function playBeepSound(freq, duration) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration/1000);
    
    osc.start();
    osc.stop(audioCtx.currentTime + duration/1000);
  } catch(e) {}
}

function startActiveEmergencyCall() {
  document.getElementById('sosCountdownScreen').style.display = 'none';
  document.getElementById('sosActiveCall').style.display = 'block';
  document.getElementById('callStatusText').textContent = 'DIALING DISPATCH...';
  document.getElementById('callTranscript').innerHTML = '<div class="transcript-msg operator">[System] Initiating emergency satellite bridge...</div>';
  
  callSeconds = 0;
  isMuted = false;
  isSpeaker = false;
  document.getElementById('callMuteBtn').classList.remove('active');
  document.getElementById('callSpeakerBtn').classList.remove('active');

  // Fire the real backend emergency alert. The call itself is a UI/audio
  // simulation, but this makes sure the account's real emergency contact
  // is actually notified server-side when SOS is triggered.
  sendRealEmergencyAlert();

  // Dialing tones
  playBeepSound(700, 800);
  
  setTimeout(() => {
    document.getElementById('callStatusText').textContent = 'CONNECTING VOICE SIGNAL...';
    playBeepSound(700, 800);
  }, 1000);

  setTimeout(() => {
    document.getElementById('callStatusText').textContent = 'CONNECTED (AI ASSISTED)';
    document.getElementById('callResponses').style.display = 'flex';
    
    // Start call timer ticking
    activeCallTimer = setInterval(() => {
      callSeconds++;
      const mins = Math.floor(callSeconds / 60).toString().padStart(2, '0');
      const secs = (callSeconds % 60).toString().padStart(2, '0');
      document.getElementById('callTimer').textContent = `${mins}:${secs}`;
    }, 1000);

    // AI dispatcher speaks
    dispatcherSpeak(`LifeLink Emergency Center. We have received an automated distress signal with location coordinates. ${patientFirstName()}, are you experiencing a cardiac event or medicine complications?`);
  }, 2500);
}

// Actually notifies the backend (and, through it, the user's real emergency
// contact) that an SOS was triggered. Fire-and-forget: the on-screen call
// simulation proceeds regardless of whether this succeeds.
async function sendRealEmergencyAlert() {
  try {
    const result = await apiFetch('/emergency/alert', { method: 'POST' });
    console.log('Emergency alert dispatched to backend:', result);
  } catch (err) {
    console.warn('Could not reach the backend to dispatch the emergency alert:', err);
  }
}

function dispatcherSpeak(text) {
  const transcript = document.getElementById('callTranscript');
  transcript.innerHTML += `<div class="transcript-msg operator"><strong>Dispatcher:</strong> ${text}</div>`;
  transcript.scrollTop = transcript.scrollHeight;

  // Use Web Speech Synthesis API if available
  if ('speechSynthesis' in window && !isMuted) {
    const msg = new SpeechSynthesisUtterance(text);
    msg.rate = 1.0;
    window.speechSynthesis.speak(msg);
  }
}

function speakSOS(userText) {
  const transcript = document.getElementById('callTranscript');
  transcript.innerHTML += `<div class="transcript-msg user"><strong>You:</strong> ${userText}</div>`;
  transcript.scrollTop = transcript.scrollHeight;

  setTimeout(() => {
    if (userText.includes('dizzy')) {
      dispatcherSpeak("Understood. I see your daily adherence logged Vitamin D3 as missed today. Emergency paramedics are deploying to your location. Keep your front door unlocked and sit down.");
    } else if (userText.includes('chest')) {
      dispatcherSpeak(`Cardiac protocol activated. Emergency response team has been prioritized. ${patientFirstName()}, take deep breaths and stay on the line with me.`);
    } else {
      dispatcherSpeak("Acknowledged. Dispatch stand down code entered. Closing connection safely.");
      setTimeout(hangUpSOS, 2500);
    }
  }, 1200);
}

function toggleCallMute() {
  isMuted = !isMuted;
  document.getElementById('callMuteBtn').classList.toggle('active', isMuted);
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

// Speaker toggle
function toggleCallSpeaker() {
  isSpeaker = !isSpeaker;
  document.getElementById('callSpeakerBtn').classList.toggle('active', isSpeaker);
}

function hangUpSOS() {
  clearInterval(activeCallTimer);
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  document.getElementById('sosOverlay').style.display = 'none';
}


// ==================== DATA SYNCING & GUARDIAN PORTAL ====================
// Real backend-powered Guardian linking (replaces the old mock PIN/sync).
let guardianInviteTimer = null;
let currentGuardianQrPayload = null;
let guardianQrVisible = false;

async function generateNewSharePin() {
  const btn = document.getElementById('generateCodeBtn');
  const pinEl = document.getElementById('sharePin');
  const timerEl = document.getElementById('pinTimer');

  btn.disabled = true;
  try {
    const invite = await apiFetch('/guardian/invites', { method: 'POST' });
    pinEl.textContent = invite.code;
    currentGuardianQrPayload = invite.qr_payload;
    if (guardianQrVisible) renderGuardianQr();

    let secondsLeft = invite.expires_in_seconds;
    if (guardianInviteTimer) clearInterval(guardianInviteTimer);

    const renderTimer = () => {
      if (secondsLeft <= 0) {
        clearInterval(guardianInviteTimer);
        timerEl.textContent = 'Code expired — generate a new one';
        pinEl.textContent = '------';
        return;
      }
      const mins = Math.floor(secondsLeft / 60).toString().padStart(2, '0');
      const secs = (secondsLeft % 60).toString().padStart(2, '0');
      timerEl.textContent = `Expires in ${mins}:${secs}`;
      secondsLeft--;
    };
    renderTimer();
    guardianInviteTimer = setInterval(renderTimer, 1000);
  } catch (err) {
    showToast(err.message || 'Unable to generate a Guardian code.', true);
  } finally {
    btn.disabled = false;
  }
}

function renderGuardianQr() {
  const wrap = document.getElementById('guardianQrCode');
  if (!wrap || !currentGuardianQrPayload) return;
  wrap.innerHTML = '';
  if (typeof QRCode !== 'undefined') {
    new QRCode(wrap, { text: currentGuardianQrPayload, width: 160, height: 160 });
  } else {
    wrap.textContent = 'QR library failed to load. Use the code instead.';
  }
}

function toggleGuardianQr() {
  const wrap = document.getElementById('guardianQrWrap');
  const btn = document.getElementById('toggleQrBtn');
  if (!currentGuardianQrPayload) {
    showToast('Generate a Guardian code first.', true);
    return;
  }
  guardianQrVisible = !guardianQrVisible;
  wrap.hidden = !guardianQrVisible;
  btn.innerHTML = guardianQrVisible
    ? '<i class="fa-solid fa-qrcode"></i> Hide QR'
    : '<i class="fa-solid fa-qrcode"></i> Show QR';
  if (guardianQrVisible) renderGuardianQr();
}

async function loadConnectedGuardians() {
  const listEl = document.getElementById('connectedGuardiansList');
  if (!listEl) return;
  try {
    const links = await apiFetch('/guardian/links');
    if (!links.length) {
      listEl.innerHTML = `<p style="font-size:13px; color:var(--text-soft);">No guardian connected yet. Share your temporary Guardian Code or QR code.</p>`;
      return;
    }
    listEl.innerHTML = links.map(link => `
      <div style="display:flex; align-items:center; justify-content:space-between; padding:12px 14px; border:1px solid var(--border); border-radius:12px; margin-bottom:8px;">
        <div>
          <div style="font-weight:700; font-size:13.5px;">${escapeHtmlSafe(link.full_name)}</div>
          <div style="font-size:12px; color:var(--text-soft);">Connected</div>
        </div>
        <button class="btn btn-cancel" style="padding:6px 12px; font-size:12px;" onclick="revokeGuardianAccess(${link.link_id})">
          <i class="fa-solid fa-user-slash"></i> Revoke Access
        </button>
      </div>
    `).join('');
  } catch (err) {
    listEl.innerHTML = `<p style="font-size:13px; color:var(--text-soft);">Unable to load connected guardians.</p>`;
  }
}

async function revokeGuardianAccess(linkId) {
  if (!confirm('Revoke this guardian\'s access to your health information?')) return;
  try {
    await apiFetch(`/guardian/links/${linkId}`, { method: 'DELETE' });
    showToast('Guardian access revoked.');
    loadConnectedGuardians();
  } catch (err) {
    showToast(err.message || 'Unable to revoke access.', true);
  }
}

function escapeHtmlSafe(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function showToast(message, isError = false) {
  let toast = document.getElementById('appToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'appToast';
    toast.style.cssText = `
      position:fixed; bottom:90px; left:50%; transform:translateX(-50%);
      background:var(--card); border:1px solid var(--border); color:var(--text);
      padding:12px 20px; border-radius:12px; box-shadow:0 10px 25px -3px rgba(0,0,0,.2);
      font-size:14px; font-weight:600; z-index:9999; opacity:0; pointer-events:none;
      transition:.25s ease; max-width:90vw; text-align:center;
    `;
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.style.borderColor = isError ? 'rgba(239,68,68,.5)' : 'var(--border)';
  toast.style.color = isError ? 'var(--emergency)' : 'var(--text)';
  toast.style.opacity = '1';
  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(() => { toast.style.opacity = '0'; }, 3200);
}

// Load the connected-guardians list once the dashboard script runs.
document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('connectedGuardiansList')) {
    loadConnectedGuardians();
  }
});

function openDoctorPortalSim() {
  document.getElementById('doctorOverlay').style.display = 'flex';
  document.getElementById('docLocationText').textContent = `${userCoords.lat.toFixed(5)}, ${userCoords.lng.toFixed(5)}`;
  
  const body = document.getElementById('doctorTableBody');
  body.innerHTML = medicines.map(m => `
    <tr style="border-bottom:1px solid #e2e8f0; height:32px;">
      <td style="padding:4px 0;"><strong>${m.name}</strong></td>
      <td>${m.dose}</td>
      <td>${fmtTime(m.time)}</td>
      <td>
        <span style="padding: 2px 6px; border-radius:4px; font-size:10px; font-weight:700; color:#fff; background: ${m.taken ? 'var(--success)' : 'var(--emergency)'}">
          ${m.taken ? 'Taken' : 'Omitted'}
        </span>
      </td>
    </tr>
  `).join('');
}

function closeDoctorPortalSim() {
  document.getElementById('doctorOverlay').style.display = 'none';
}

function exportMedicalReport() {
  let report = `=== LIFELINK HEALTH ADHERENCE REPORT ===\n`;
  report += `Patient Name: ${userProfile.name}\n`;
  report += `Report Date: ${new Date().toLocaleDateString()}\n`;
  report += `Emergency Contacts: ${userProfile.emName} (${userProfile.emPhone}) · Guardian: ${userProfile.guardian}\n`;
  report += `Medical Condition: Blood type ${userProfile.blood}, ${userProfile.allergy || 'No known'} Allergy\n`;
  report += `Current GPS Coordinates: ${userCoords.lat.toFixed(5)}, ${userCoords.lng.toFixed(5)}\n\n`;
  report += `Active Medications list:\n`;
  medicines.forEach((m, idx) => {
    report += `${idx+1}. ${m.name} (${m.dose}) - Scheduled: ${fmtTime(m.time)} (${m.taken ? 'Taken' : 'Omitted/Pending'})\n`;
  });
  
  const blob = new Blob([report], { type: 'text/plain' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `LifeLink_Medical_Report_${Date.now()}.txt`;
  link.click();
}


// ==================== OFFLINE EMERGENCY ACTIONS ====================
function compileOfflineSMS() {
  const coordsStr = `${userCoords.lat.toFixed(5)}, ${userCoords.lng.toFixed(5)}`;
  const medNames = medicines.slice(0, 2).map(m => m.name).join(', ');
  const smsBody = `EMERGENCY! LifeLink user ${userProfile.name} needs medical assistance. Coordinates: ${coordsStr}. Allergies: ${userProfile.allergy || 'None reported'}. Active medications: ${medNames}. Please dispatch responder.`;
  
  // Create cross-platform SMS link
  const smsLink = `sms:+1911?body=${encodeURIComponent(smsBody)}`;
  
  // Set direct anchor mapping
  const anchor = document.createElement('a');
  anchor.href = smsLink;
  anchor.click();
  
  alert(`Offline Mode: Redirecting to default SMS messenger with coordinates and medical file template pre-loaded.`);
}

function triggerDirectOfflineCall() {
  const anchor = document.createElement('a');
  anchor.href = "tel:911";
  anchor.click();
}


// ==================== LIFELINK AI CHATBOT ====================
let activeConversationId = null;

function toggleChatbot() {
  const drawer = document.getElementById("chatbotDrawer");
  if (drawer) {
    drawer.classList.toggle("active");
  }
}

function formatMarkdownText(text) {
  if (!text) return '';
  let html = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Code blocks ```code```
  html = html.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
  // Inline code `code`
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Headers
  html = html.replace(/^### (.*$)/gim, '<h5 style="font-weight:700;margin:6px 0;">$1</h5>');
  html = html.replace(/^## (.*$)/gim, '<h4 style="font-weight:700;margin:8px 0;">$1</h4>');
  html = html.replace(/^# (.*$)/gim, '<h3 style="font-weight:700;margin:10px 0;">$1</h3>');
  // Bold & Italics
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

  // Lists and Line Breaks
  const lines = html.split('\n');
  let formattedLines = [];
  let inList = false;

  lines.forEach(line => {
    const trimmed = line.trim();
    if (trimmed.startsWith('* ') || trimmed.startsWith('- ') || trimmed.startsWith('· ')) {
      if (!inList) {
        formattedLines.push('<ul>');
        inList = true;
      }
      formattedLines.push(`<li>${trimmed.substring(2)}</li>`);
    } else {
      if (inList) {
        formattedLines.push('</ul>');
        inList = false;
      }
      if (trimmed === '') {
        formattedLines.push('<br>');
      } else {
        formattedLines.push(`<p>${line}</p>`);
      }
    }
  });

  if (inList) formattedLines.push('</ul>');
  return formattedLines.join('');
}

function addChatMessage(text, sender = "bot", isRawHtml = false) {
  const container = document.getElementById("chatMessages");
  if (!container) return;

  const div = document.createElement("div");
  div.className = `chat-msg ${sender}`;
  if (isRawHtml) {
    div.innerHTML = text;
  } else {
    div.innerHTML = formatMarkdownText(text);
  }
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function handleChatKeyDown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendChatMessage();
  }
}

async function loadConversations() {
  try {
    const response = await apiFetch('/chat/conversations');
    const select = document.getElementById('chatSessionSelect');
    if (!select) return;

    select.innerHTML = '<option value="new">+ Start New Chat</option>';

    const conversations = response.data || [];
    conversations.forEach(conv => {
      const opt = document.createElement('option');
      opt.value = conv.id;
      opt.textContent = conv.title || `Chat ${conv.id}`;
      if (activeConversationId === conv.id) {
        opt.selected = true;
      }
      select.appendChild(opt);
    });

    if (activeConversationId) {
      select.value = activeConversationId;
      await loadConversationMessages(activeConversationId);
    } else if (conversations.length > 0) {
      activeConversationId = conversations[0].id;
      select.value = activeConversationId;
      await loadConversationMessages(activeConversationId);
    } else {
      renderDefaultWelcomeMessage();
    }
  } catch (error) {
    console.error('Failed to load conversations:', error);
    renderDefaultWelcomeMessage();
  }
}

async function onSelectConversation(val) {
  if (val === 'new') {
    startNewChat();
  } else {
    activeConversationId = parseInt(val, 10);
    await loadConversationMessages(activeConversationId);
  }
}

function startNewChat() {
  activeConversationId = null;
  const select = document.getElementById('chatSessionSelect');
  if (select) select.value = 'new';
  renderDefaultWelcomeMessage();
}

function renderDefaultWelcomeMessage() {
  const container = document.getElementById("chatMessages");
  if (!container) return;
  container.innerHTML = '';
  addChatMessage(
    "Hello! I am your LifeLink AI Companion. I can help answer health and medication questions, dosage guidance, side effects, or safety reports. How can I assist you today?",
    "bot"
  );
}

async function loadConversationMessages(conversationId) {
  const container = document.getElementById("chatMessages");
  if (!container) return;
  container.innerHTML = '';

  try {
    const res = await apiFetch(`/chat/conversations/${conversationId}`);
    const messages = res.data || [];

    if (messages.length === 0) {
      renderDefaultWelcomeMessage();
      return;
    }

    messages.forEach(msg => {
      const sender = msg.role === 'user' ? 'user' : 'bot';
      addChatMessage(msg.content, sender);
    });
  } catch (err) {
    console.error(`Failed to load messages for conversation ${conversationId}:`, err);
    addChatMessage("Failed to load previous messages for this conversation.", "bot");
  }
}

async function sendChatMessage() {
  const input = document.getElementById("chatInput");
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;

  sendChatPrompt(text);
}

async function sendChatPrompt(text) {
  const input = document.getElementById("chatInput");
  const sendBtn = document.getElementById("chatSendBtn");

  addChatMessage(text, "user");
  if (input) input.value = "";

  if (input) input.disabled = true;
  if (sendBtn) sendBtn.disabled = true;

  const container = document.getElementById("chatMessages");
  const thinkingDiv = document.createElement("div");
  thinkingDiv.className = "chat-msg bot thinking";
  thinkingDiv.id = "thinkingIndicator";
  thinkingDiv.innerHTML = '<i class="fa-solid fa-spinner"></i> LifeLink AI is thinking...';
  if (container) {
    container.appendChild(thinkingDiv);
    container.scrollTop = container.scrollHeight;
  }

  try {
    const payload = {
      message: text,
      conversation_id: activeConversationId
    };

    const res = await apiFetch('/chat', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    const thinking = document.getElementById("thinkingIndicator");
    if (thinking) thinking.remove();

    if (res.success && res.data && res.data.response) {
      const isNewConv = !activeConversationId;
      activeConversationId = res.data.conversation_id;
      addChatMessage(res.data.response, "bot");

      if (isNewConv) {
        await loadConversations();
      }
    } else {
      addChatMessage("I couldn't reach the AI service right now. Please try again in a moment.", "bot");
    }
  } catch (error) {
    console.error('Chat API Error:', error);
    const thinking = document.getElementById("thinkingIndicator");
    if (thinking) thinking.remove();

    addChatMessage("I couldn't reach the AI service right now. Please try again in a moment.", "bot");
  } finally {
    if (input) {
      input.disabled = false;
      input.focus();
    }
    if (sendBtn) sendBtn.disabled = false;
  }
}

// Initializing App on DOM Load
window.addEventListener('DOMContentLoaded', async () => {
  loadSavedTheme();
  await Promise.all([loadProfileFromBackend(), loadMedicinesFromBackend(), loadConversations()]);
  syncProfileEverywhere();
  generateNewSharePin();
  renderAdherence();
  renderTimeline();
});
