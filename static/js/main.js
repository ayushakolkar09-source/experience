// static/js/main.js (CLEAN + FIXED + MERGED)
(function () {
  const qs = (s) => document.querySelector(s);
  const qsa = (s) => Array.from(document.querySelectorAll(s));

  window.addEventListener("DOMContentLoaded", () => {
    /* ------------------- LOGIN MODAL ------------------- */
    const loginTop = qs("#loginTop");
    const ctaLogin = qs("#cta-login") || qs("#cta-try");
    const modal = qs("#loginModal");
    const modalClose = qs("#modalClose");

    function openModal() {
      if (!modal) return;
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
      const first = modal.querySelector("input");
      if (first) first.focus();
    }

    function closeModal() {
      if (!modal) return;
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
    }

    loginTop && loginTop.addEventListener("click", (e) => { e.preventDefault(); openModal(); });
    ctaLogin && ctaLogin.addEventListener("click", (e) => { e.preventDefault(); openModal(); });
    modalClose && modalClose.addEventListener("click", closeModal);

    modal && modal.addEventListener("click", (ev) => {
      if (ev.target === modal) closeModal();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal();
        closeNav();
        closeProfile();
      }
    });

    /* ----------- ENTER to submit in modal ----------- */
    qsa(".modal .auth-form input").forEach((inp) =>
      inp.addEventListener("keypress", (e) => {
        if (e.key === "Enter") e.target.form && e.target.form.submit();
      })
    );

    /* ----------------- REVEAL ON SCROLL ----------------- */
    installReveal();

    /* ----------------- AUTO FLASH FADEOUT ---------------- */
    setTimeout(() => {
      qsa(".flash").forEach((f) => {
        f.style.transition = "opacity 360ms ease, transform 360ms ease";
        f.style.opacity = "0";
        f.style.transform = "translateY(-6px)";
        setTimeout(() => (f.style.display = "none"), 380);
      });
    }, 3000);

    /* ----------- STOP SUBSCRIBE IF NOT LOGGED IN ----------- */
    qsa(".subscribe-form").forEach((form) =>
      form.addEventListener("submit", (e) => {
        const isAuth = document.body.dataset.auth === "1";
        if (!isAuth) {
          e.preventDefault();
          openModal();
        }
      })
    );

    /* ------------------- SIDEBAR NAV ------------------- */
    const ham = qs("#hamburger");
    const panel = qs("#sidebarPanel");
    const overlay = qs("#navOverlay");
    const dashboardMain = qs("#dashboardMain");

    function initNavState() {
      panel?.classList.remove("open");
      overlay?.classList.remove("show");
      panel?.setAttribute("aria-hidden", "true");
      overlay?.setAttribute("aria-hidden", "true");
      ham?.setAttribute("aria-expanded", "false");

      document.body.classList.remove("nav-open");
      document.body.style.overflow = "";
    }
    initNavState();

    function openNav() {
      if (!panel || !overlay) return;
      panel.classList.add("open");
      overlay.classList.add("show");
      panel.setAttribute("aria-hidden", "false");
      overlay.setAttribute("aria-hidden", "false");
      ham.setAttribute("aria-expanded", "true");

      document.body.classList.add("nav-open");
      document.body.style.overflow = "hidden";
    }

    function closeNav() {
      if (!panel || !overlay) return;
      panel.classList.remove("open");
      overlay.classList.remove("show");
      panel.setAttribute("aria-hidden", "true");
      overlay.setAttribute("aria-hidden", "true");
      ham.setAttribute("aria-expanded", "false");

      document.body.classList.remove("nav-open");
      document.body.style.overflow = "";
    }

    if (ham)
      ham.addEventListener("click", (e) => {
        e.stopPropagation();
        if (overlay.classList.contains("show")) closeNav();
        else openNav();
      });

    overlay?.addEventListener("click", closeNav);
    dashboardMain?.addEventListener("click", () => {
      if (overlay.classList.contains("show")) closeNav();
    });

    document.addEventListener(
      "click",
      (ev) => {
        if (overlay && overlay.classList.contains("show")) {
          const inside = panel?.contains(ev.target);
          const isHamburger = ham?.contains(ev.target);
          if (!inside && !isHamburger) closeNav();
        }
      },
      true
    );

    /* ---------------- PROFILE DROPDOWN ---------------- */
    const profileBtn = qs("#profileBtn");
    const profileMenu = qs("#profileMenu");

    function openProfile() {
      profileMenu?.classList.add("open");
      profileMenu?.setAttribute("aria-hidden", "false");
      profileBtn?.setAttribute("aria-expanded", "true");
    }

    function closeProfile() {
      profileMenu?.classList.remove("open");
      profileMenu?.setAttribute("aria-hidden", "true");
      profileBtn?.setAttribute("aria-expanded", "false");
    }

    profileBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (profileMenu.classList.contains("open")) closeProfile();
      else openProfile();
    });

    document.addEventListener("click", (e) => {
      if (!profileMenu?.contains(e.target) && !profileBtn?.contains(e.target)) {
        closeProfile();
      }
    });

    /* ------------------ WAVE BG ------------------ */
    try {
      initWave();
    } catch (e) {
      console.warn("Wave init failed", e);
    }
  });

  /* ----------------- Intersection Reveal ----------------- */
  function installReveal() {
    const elements = document.querySelectorAll(".reveal");
    if (!elements.length) return;

    const obs = new IntersectionObserver(
      (entries, o) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            const el = en.target;
            const delay = parseFloat(el.dataset.delay) || 0;
            setTimeout(() => el.classList.add("visible"), delay * 1000);
            o.unobserve(el);
          }
        });
      },
      { threshold: 0.08 }
    );

    elements.forEach((el) => obs.observe(el));
  }

  /* ----------------- Wave Background ----------------- */
  function initWave() {
    const canvas = document.getElementById("waveCanvas");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    let W = (canvas.width = window.innerWidth);
    let H = (canvas.height = window.innerHeight);

    window.addEventListener("resize", () => {
      W = canvas.width = window.innerWidth;
      H = canvas.height = window.innerHeight;
    });

    const layers = [
      { amp: 28, wavelen: 800, speed: 0.9, lw: 2.6, alpha: 0.12 },
      { amp: 44, wavelen: 650, speed: 0.6, lw: 2.2, alpha: 0.1 },
      { amp: 80, wavelen: 1200, speed: 0.35, lw: 1.6, alpha: 0.06 },
    ];

    let t = 0;

    function draw() {
      ctx.clearRect(0, 0, W, H);

      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, "rgba(6,32,40,0)");
      g.addColorStop(0.5, "rgba(20,60,90,0.06)");
      g.addColorStop(1, "rgba(6,12,18,0.12)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      layers.forEach((L, i) => {
        ctx.beginPath();
        const yOffset = H * (0.45 + i * 0.03);
        ctx.lineWidth = L.lw;
        ctx.strokeStyle = `hsla(${160 + i * 8}, 70%, 70%, ${L.alpha})`;

        for (let x = 0; x <= W; x += 12) {
          const k = t * L.speed + (x / L.wavelen) * Math.PI * 2;
          const y = yOffset + Math.sin(k) * L.amp * Math.sin((x / W) * Math.PI);
          x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      });

      t += 0.9;
      requestAnimationFrame(draw);
    }

    draw();
  }
})();
