const API_BASE = "http://127.0.0.1:8000/api/auth";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+\-\s()]{7,20}$/;
function markGroup(el, state){ if(!el)return; el.classList.remove("error","success"); if(state)el.classList.add(state); }
function setMessage(el,text,type){ el.textContent=text; el.classList.remove("error","success","show"); if(text)el.classList.add(type,"show"); }
async function apiError(r){ try{const b=await r.json(); if(typeof b.detail==="string") return b.detail; if(Array.isArray(b.detail)) return b.detail.map(x=>x.msg||JSON.stringify(x)).join(", "); return b.detail||b.message||"Request failed.";}catch{return "Cannot connect to backend.";} }

document.addEventListener("DOMContentLoaded",()=>{
  const form=document.getElementById("signupForm"), message=document.getElementById("signupFormMessage");
  const ids=["fullName","signupEmail","phone","dateOfBirth","gender","password","confirmPassword","emergencyContactName","emergencyContactNumber","relationship"];
  const f=Object.fromEntries(ids.map(id=>[id,document.getElementById(id)]));
  [["password","togglePassword"],["confirmPassword","toggleConfirm"]].forEach(([inputId,buttonId])=>{
    const input=document.getElementById(inputId), button=document.getElementById(buttonId);
    button?.addEventListener("click",()=>input.type=input.type==="password"?"text":"password");
  });
  form.querySelectorAll("input,select").forEach(x=>x.addEventListener(x.tagName==="SELECT"?"change":"input",()=>{markGroup(x.closest(".input-group"),null);setMessage(message,"",null);}));
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    const checks={fullName:f.fullName.value.trim().length>=2,signupEmail:EMAIL_PATTERN.test(f.signupEmail.value.trim()),phone:PHONE_PATTERN.test(f.phone.value.trim()),dateOfBirth:!!f.dateOfBirth.value,gender:!!f.gender.value,password:f.password.value.length>=8,confirmPassword:f.confirmPassword.value===f.password.value&&f.confirmPassword.value.length>=8,emergencyContactName:f.emergencyContactName.value.trim().length>=2,emergencyContactNumber:PHONE_PATTERN.test(f.emergencyContactNumber.value.trim()),relationship:f.relationship.value.trim().length>=2};
    Object.entries(checks).forEach(([id,ok])=>markGroup(f[id].closest(".input-group"),ok?"success":"error"));
    if(!document.getElementById("terms").checked || Object.values(checks).includes(false)) return setMessage(message,"Please fix the highlighted fields and accept the terms.","error");
    const payload={full_name:f.fullName.value.trim(),email:f.signupEmail.value.trim(),phone:f.phone.value.trim(),date_of_birth:f.dateOfBirth.value,gender:f.gender.value,password:f.password.value,emergency_contact_name:f.emergencyContactName.value.trim(),emergency_contact_number:f.emergencyContactNumber.value.trim(),relationship:f.relationship.value.trim()};
    const button=form.querySelector(".login-btn"); button.classList.add("loading");button.disabled=true;
    try{const r=await fetch(`${API_BASE}/signup`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});if(!r.ok)throw new Error(await apiError(r));setMessage(message,"Account created successfully! Redirecting to login…","success");setTimeout(()=>location.href="index.html",700);}
    catch(err){setMessage(message,err.message,"error");}
    finally{button.classList.remove("loading");button.disabled=false;}
  });
});
