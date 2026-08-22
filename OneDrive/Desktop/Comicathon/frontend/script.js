const API_BASE = "http://127.0.0.1:8000/api/auth";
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
  try {
    const body = await response.json();
    return body.detail || body.message || "Request failed.";
  } catch {
    return "Cannot connect to the server.";
  }
}

document.addEventListener("DOMContentLoaded", () => {

  /* ==========================
     DARK MODE
  ========================== */

  const themeToggle = document.querySelector(".theme-toggle");

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);

    localStorage.setItem("lifelink_theme", theme);

    if (themeToggle) {
      themeToggle.innerHTML =
        theme === "dark"
          ? '<i class="fa-solid fa-sun"></i>'
          : '<i class="fa-solid fa-moon"></i>';
    }
  }

  const savedTheme =
    localStorage.getItem("lifelink_theme") || "light";

  applyTheme(savedTheme);

  if (themeToggle) {
    themeToggle.addEventListener("click", () => {

      const currentTheme =
        document.documentElement.getAttribute("data-theme");

      const newTheme =
        currentTheme === "dark"
          ? "light"
          : "dark";

      applyTheme(newTheme);
    });
  }


  /* ==========================
     PASSWORD SHOW / HIDE
  ========================== */

  const password = document.getElementById("password");
  const toggle = document.getElementById("togglePassword");

  if (password && toggle) {
    toggle.addEventListener("click", () => {
      password.type =
        password.type === "password"
          ? "text"
          : "password";

      toggle
        .querySelector("i")
        ?.classList.toggle("fa-eye-slash");
    });
  }


  /* ==========================
     LOGIN FORM
  ========================== */

  const form = document.getElementById("loginForm");

  if (!form) return;

  const email = document.getElementById("loginEmail");
  const message = document.getElementById("loginFormMessage");

  [email, password].forEach(input =>
    input?.addEventListener("input", () => {
      markGroup(
        input.closest(".input-group"),
        null
      );

      setFormMessage(
        message,
        "",
        null
      );
    })
  );


  form.addEventListener("submit", async (event) => {

    event.preventDefault();

    const emailValue = email.value.trim();
    const passwordValue = password.value;

    const validEmail =
      EMAIL_PATTERN.test(emailValue);

    const validPassword =
      passwordValue.length >= 8;

    markGroup(
      email.closest(".input-group"),
      validEmail ? "success" : "error"
    );

    markGroup(
      password.closest(".input-group"),
      validPassword ? "success" : "error"
    );

    if (!validEmail || !validPassword) {
      return setFormMessage(
        message,
        "Please enter a valid email and password.",
        "error"
      );
    }

    const button =
      form.querySelector(".login-btn");

    button.classList.add("loading");
    button.disabled = true;

    try {

      const response =
        await fetch(`${API_BASE}/login`, {

          method: "POST",

          headers: {
            "Content-Type": "application/json"
          },

          body: JSON.stringify({
            email: emailValue,
            password: passwordValue
          })

        });

      if (!response.ok) {
        throw new Error(
          await getError(response)
        );
      }

      const data =
        await response.json();

      localStorage.setItem(
        "lifelink_token",
        data.access_token
      );

      localStorage.setItem(
        "lifelink_user",
        JSON.stringify(data.user)
      );

      localStorage.setItem(
        "lifelink_auth",
        "true"
      );

      setFormMessage(
        message,
        "Login successful! Redirecting…",
        "success"
      );

      window.setTimeout(
        () =>
          location.href =
            "dashboard/index.html",
        600
      );

    } catch (error) {

      markGroup(
        email.closest(".input-group"),
        "error"
      );

      markGroup(
        password.closest(".input-group"),
        "error"
      );

      setFormMessage(
        message,
        error.message,
        "error"
      );

    } finally {

      button.classList.remove("loading");
      button.disabled = false;

    }

  });


  /* ==========================
     GOOGLE LOGIN
  ========================== */

  const GOOGLE_LOGIN_URL =
    "http://127.0.0.1:8000/api/auth/google/login";

  const googleLoginBtn =
    document.getElementById("googleLoginBtn");

  if (googleLoginBtn) {

    googleLoginBtn.addEventListener(
      "click",
      () => {
        window.location.href =
          GOOGLE_LOGIN_URL;
      }
    );

  }

});