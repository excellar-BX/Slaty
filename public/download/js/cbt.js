import { db, collection, getDocs, doc, setDoc } from "./firebase.js";
import { esc, ICONS, showToast } from "./ui.js";

const STARTER_BANKS = {
  Physics: [
    {
      id: "phy_1",
      subject: "Physics",
      question: "What is the SI unit of electrical resistance?",
      options: ["Volt", "Ampere", "Ohm", "Watt"],
      correctIndex: 2
    },
    {
      id: "phy_2",
      subject: "Physics",
      question: "A body of mass 4 kg accelerates at 3 m/s². What is the net force acting on it?",
      options: ["7 N", "12 N", "1.33 N", "36 N"],
      correctIndex: 1
    },
    {
      id: "phy_3",
      subject: "Physics",
      question: "Which law states that the pressure of a fixed mass of gas is inversely proportional to its volume at constant temperature?",
      options: ["Charles' Law", "Boyle's Law", "Ohm's Law", "Hooke's Law"],
      correctIndex: 1
    },
    {
      id: "phy_4",
      subject: "Physics",
      question: "The speed of light in a vacuum is approximately:",
      options: ["3 × 10⁶ m/s", "3 × 10⁸ m/s", "3 × 10⁴ m/s", "3 × 10¹⁰ m/s"],
      correctIndex: 1
    },
    {
      id: "phy_5",
      subject: "Physics",
      question: "Which electromagnetic wave has the shortest wavelength?",
      options: ["Radio waves", "Visible light", "X-rays", "Gamma rays"],
      correctIndex: 3
    }
  ],
  Chemistry: [
    {
      id: "chm_1",
      subject: "Chemistry",
      question: "What is the pH of a neutral aqueous solution at 25°C?",
      options: ["0", "7", "14", "1"],
      correctIndex: 1
    },
    {
      id: "chm_2",
      subject: "Chemistry",
      question: "Which gas makes up the largest percentage of Earth's dry atmosphere?",
      options: ["Oxygen", "Carbon dioxide", "Nitrogen", "Argon"],
      correctIndex: 2
    },
    {
      id: "chm_3",
      subject: "Chemistry",
      question: "What is the chemical symbol for Sodium?",
      options: ["So", "Sd", "Na", "S"],
      correctIndex: 2
    },
    {
      id: "chm_4",
      subject: "Chemistry",
      question: "Bonds formed by sharing electrons between atoms are called:",
      options: ["Ionic bonds", "Covalent bonds", "Metallic bonds", "Hydrogen bonds"],
      correctIndex: 1
    }
  ],
  English: [
    {
      id: "eng_1",
      subject: "English",
      question: "Choose the word nearest in meaning to 'OBSOLETE':",
      options: ["Modern", "Outdated", "Expensive", "Common"],
      correctIndex: 1
    },
    {
      id: "eng_2",
      subject: "English",
      question: "Neither the teacher nor the students ____ present at the assembly.",
      options: ["is", "was", "were", "has been"],
      correctIndex: 2
    },
    {
      id: "eng_3",
      subject: "English",
      question: "Choose the option opposite in meaning to 'BENEVOLENT':",
      options: ["Generous", "Kind", "Malevolent", "Helpful"],
      correctIndex: 2
    }
  ]
};

export const CBT_SUBJECT_META = [
  { id: "Biology", name: "Biology", code: "BIO-CBT", desc: "Bundled offline past questions & genetics" },
  { id: "Mathematics", name: "Mathematics", code: "MTH-CBT", desc: "Algebra, arithmetic, geometry & drills" },
  { id: "Physics", name: "Physics", code: "PHY-CBT", desc: "Mechanics, electricity, waves & optics" },
  { id: "Chemistry", name: "Chemistry", code: "CHM-CBT", desc: "Acids, bases, bonding & stoichiometry" },
  { id: "English", name: "English", code: "ENG-CBT", desc: "Lexis, structure & concord practice" }
];

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function loadCbtQuestions(subjectName, count = 15) {
  // 1. Try Firestore subjects/{subjectId}/questions first
  try {
    const qSnap = await getDocs(collection(db, "subjects", subjectName.toLowerCase(), "questions"));
    if (!qSnap.empty) {
      const parsed = qSnap.docs
        .map((d) => {
          const data = d.data();
          const options = Array.isArray(data.options) ? data.options.filter(Boolean) : [];
          if (!data.question || options.length < 2) return null;
          return {
            id: d.id,
            subject: subjectName,
            question: String(data.question),
            options: options.map(String),
            correctIndex: Math.max(0, Math.min(options.length - 1, Number(data.correctIndex || 0)))
          };
        })
        .filter(Boolean);
      if (parsed.length > 0) return shuffle(parsed).slice(0, count);
    }
  } catch {
    // Fall back to offline JSON assets
  }

  // 2. Load bundled offline JSON banks
  if (subjectName === "Biology") {
    const resp = await fetch("/download/data/Biology.json");
    if (resp.ok) {
      const raw = await resp.json();
      const parsed = (Array.isArray(raw) ? raw : [])
        .map((item, idx) => {
          const optsObj = item.options || {};
          const keys = Object.keys(optsObj).sort();
          const options = keys.map((k) => String(optsObj[k]));
          const correctKey = String(item.correctOption || "");
          const correctIndex = Math.max(0, keys.indexOf(correctKey));
          if (!item.question || options.length < 2) return null;
          return { id: `bio_${idx}`, subject: "Biology", question: String(item.question), options, correctIndex };
        })
        .filter(Boolean);
      if (parsed.length > 0) return shuffle(parsed).slice(0, count);
    }
  }

  if (subjectName === "Mathematics") {
    const resp = await fetch("/download/data/math5000.json");
    if (resp.ok) {
      const raw = await resp.json();
      const list = Array.isArray(raw?.Math) ? raw.Math : Array.isArray(raw) ? raw : [];
      const parsed = list
        .map((item, idx) => {
          const options = Array.isArray(item.choices) ? item.choices.map(String) : [];
          const ans = String(item.correctAnswer ?? "");
          const correctIndex = Math.max(0, options.indexOf(ans));
          if (!item.question || options.length < 2) return null;
          return { id: `mth_${idx}`, subject: "Mathematics", question: String(item.question), options, correctIndex };
        })
        .filter(Boolean);
      if (parsed.length > 0) return shuffle(parsed).slice(0, count);
    }
  }

  return shuffle(STARTER_BANKS[subjectName] || STARTER_BANKS.Physics);
}

export async function saveCbtResult(userId, result) {
  const localKey = `slaty_cbt_results_${userId || "guest"}`;
  const existing = JSON.parse(localStorage.getItem(localKey) || "[]");
  const updated = [result, ...existing].slice(0, 30);
  localStorage.setItem(localKey, JSON.stringify(updated));
  if (userId) {
    try {
      const resultId = `res_${Date.now()}`;
      await setDoc(doc(db, "users", userId, "results", resultId), {
        ...result,
        id: resultId,
        createdAt: Date.now()
      });
    } catch {
      // Saved locally already
    }
  }
}

export function getLocalCbtResults(userId) {
  try {
    return JSON.parse(localStorage.getItem(`slaty_cbt_results_${userId || "guest"}`) || "[]");
  } catch {
    return [];
  }
}

function formatTimer(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(s / 60)).padStart(2, "0");
  const r = String(s % 60).padStart(2, "0");
  return `${m}:${r}`;
}

export function renderCbtView(container, state, ctx) {
  const cbt = state.cbt;

  if (cbt.mode === "subjects") {
    container.innerHTML = `
      <div class="row-between">
        <button type="button" class="btn btn-secondary btn-sm" id="cbt-back-home">${ICONS.back} Back</button>
        <span class="pill pill-mint">Works Offline</span>
      </div>
      <div class="hero-banner">
        <span class="hero-eyebrow">CBT Mock Exam Engine</span>
        <h2>Timed Practice & Instant Review</h2>
        <p>Select a subject below to launch a timed practice drill. Your scores sync automatically to your Slaty account.</p>
      </div>
      <div class="grid-2">
        ${CBT_SUBJECT_META.map(
          (sub) => `
          <button type="button" class="card card-mint" style="text-align:left;display:flex;flex-direction:column;gap:8px" data-start-subject="${esc(sub.id)}">
            <div class="row-between" style="width:100%">
              <span class="pill pill-lavender">${esc(sub.code)}</span>
              <span class="tiny">15 mins</span>
            </div>
            <strong style="font-size:17px">${esc(sub.name)}</strong>
            <span class="muted">${esc(sub.desc)}</span>
          </button>
        `
        ).join("")}
      </div>
    `;
    container.querySelector("#cbt-back-home")?.addEventListener("click", () => ctx.closeCbt());
    container.querySelectorAll("[data-start-subject]").forEach((btn) => {
      btn.addEventListener("click", () => ctx.startCbt(btn.dataset.startSubject));
    });
    return;
  }

  if (cbt.mode === "loading") {
    container.innerHTML = `
      <div class="empty-state">
        <div class="spinner"></div>
        <h4>Loading ${esc(cbt.subject)} questions...</h4>
        <p>Fetching from cloud or offline question bank.</p>
      </div>
    `;
    return;
  }

  if (cbt.mode === "result") {
    const pct = cbt.total > 0 ? Math.round((cbt.score / cbt.total) * 100) : 0;
    const badgeColor = pct >= 70 ? "pill-mint" : pct >= 50 ? "pill-yellow" : "pill-live";
    container.innerHTML = `
      <div class="row-between">
        <button type="button" class="btn btn-secondary btn-sm" id="cbt-choose-another">${ICONS.back} Subjects</button>
        <span class="pill ${badgeColor}">${pct >= 70 ? "Great Job!" : pct >= 50 ? "Good Effort" : "Keep Practicing"}</span>
      </div>
      <div class="card card-mint" style="text-align:center;padding:28px 20px;display:flex;flex-direction:column;align-items:center;gap:10px">
        <span class="tiny">${esc(cbt.subject)} CBT Mock Result</span>
        <div style="font-size:42px;font-weight:800;font-family:'Plus Jakarta Sans',sans-serif;color:var(--mint)">${pct}%</div>
        <p class="muted">You scored <strong>${cbt.score}</strong> out of <strong>${cbt.total}</strong> questions.</p>
        <div class="row-wrap" style="justify-content:center;margin-top:8px">
          <button type="button" class="btn btn-primary" id="cbt-retry-btn">Retake ${esc(cbt.subject)}</button>
          <button type="button" class="btn btn-secondary" id="cbt-home-btn">Back to Home</button>
        </div>
      </div>
      <div class="section-heading"><h3>Answer Review</h3></div>
      <div class="form-stack">
        ${cbt.questions
          .map((q, idx) => {
            const chosen = cbt.answers[idx];
            const isCorrect = chosen === q.correctIndex;
            return `
            <div class="card">
              <div class="row-between" style="margin-bottom:8px">
                <span class="tiny">Question ${idx + 1}</span>
                <span class="pill ${isCorrect ? "pill-mint" : "pill-live"}">${isCorrect ? "Correct" : "Missed"}</span>
              </div>
              <p style="font-weight:600;margin-bottom:8px">${esc(q.question)}</p>
              <p class="tiny" style="color:var(--mint)">Correct answer: ${esc(q.options[q.correctIndex] || "")}</p>
              ${chosen != null && !isCorrect ? `<p class="tiny" style="color:#ff8e8e">Your answer: ${esc(q.options[chosen] || "")}</p>` : ""}
            </div>`;
          })
          .join("")}
      </div>
    `;
    container.querySelector("#cbt-choose-another")?.addEventListener("click", () => {
      cbt.mode = "subjects";
      ctx.render();
    });
    container.querySelector("#cbt-retry-btn")?.addEventListener("click", () => ctx.startCbt(cbt.subject));
    container.querySelector("#cbt-home-btn")?.addEventListener("click", () => ctx.closeCbt());
    return;
  }

  // Active quiz mode
  const q = cbt.questions[cbt.currentIndex];
  if (!q) return;
  const chosenIdx = cbt.answers[cbt.currentIndex];
  const letters = ["A", "B", "C", "D", "E", "F"];
  const answeredCount = Object.keys(cbt.answers).length;

  container.innerHTML = `
    <div class="row-between">
      <button type="button" class="btn btn-secondary btn-sm" id="cbt-exit-quiz">${ICONS.back} Exit</button>
      <span class="pill ${cbt.secondsRemaining < 120 ? "pill-live" : "pill-mint"}" id="cbt-timer-pill">⏱ ${formatTimer(cbt.secondsRemaining)}</span>
      <button type="button" class="btn btn-primary btn-sm" id="cbt-submit-btn">Submit</button>
    </div>
    <div class="card card-mint" style="display:flex;flex-direction:column;gap:16px">
      <div class="row-between">
        <span class="pill pill-lavender">${esc(cbt.subject)} • Q${cbt.currentIndex + 1} / ${cbt.questions.length}</span>
        <span class="tiny">${answeredCount} answered</span>
      </div>
      <h3 style="font-size:17px;line-height:1.45">${esc(q.question)}</h3>
      <div class="form-stack">
        ${q.options
          .map(
            (opt, idx) => `
          <button type="button" class="cbt-option ${chosenIdx === idx ? "selected" : ""}" data-select-opt="${idx}">
            <span class="cbt-letter">${letters[idx] || idx + 1}</span>
            <span>${esc(opt)}</span>
          </button>`
          )
          .join("")}
      </div>
      <div class="row-between">
        <button type="button" class="btn btn-secondary btn-sm" id="cbt-prev-btn" ${cbt.currentIndex === 0 ? "disabled" : ""}>Previous</button>
        <button type="button" class="btn btn-outline-mint btn-sm" id="cbt-next-btn">${cbt.currentIndex >= cbt.questions.length - 1 ? "Review & Submit" : "Next"}</button>
      </div>
    </div>
    <div class="card">
      <div class="tiny" style="margin-bottom:8px">Jump to question</div>
      <div class="cbt-q-grid">
        ${cbt.questions
          .map(
            (_, idx) => `
          <button type="button" class="cbt-q-num ${idx === cbt.currentIndex ? "current" : cbt.answers[idx] != null ? "answered" : ""}" data-jump-q="${idx}">${idx + 1}</button>`
          )
          .join("")}
      </div>
    </div>
  `;

  container.querySelector("#cbt-exit-quiz")?.addEventListener("click", () => {
    ctx.stopCbtTimer();
    cbt.mode = "subjects";
    ctx.render();
  });
  container.querySelector("#cbt-submit-btn")?.addEventListener("click", () => ctx.submitCbt());
  container.querySelector("#cbt-prev-btn")?.addEventListener("click", () => {
    if (cbt.currentIndex > 0) {
      cbt.currentIndex -= 1;
      ctx.render();
    }
  });
  container.querySelector("#cbt-next-btn")?.addEventListener("click", () => {
    if (cbt.currentIndex >= cbt.questions.length - 1) {
      ctx.submitCbt();
    } else {
      cbt.currentIndex += 1;
      ctx.render();
    }
  });
  container.querySelectorAll("[data-select-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      cbt.answers[cbt.currentIndex] = Number(btn.dataset.selectOpt);
      ctx.render();
    });
  });
  container.querySelectorAll("[data-jump-q]").forEach((btn) => {
    btn.addEventListener("click", () => {
      cbt.currentIndex = Number(btn.dataset.jumpQ);
      ctx.render();
    });
  });
}
