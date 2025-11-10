// --- Helpers DOM
const $ = (s) => document.querySelector(s);
const byId = (id) => document.getElementById(id);

// Selectores principales
const selectScreen = byId("selectScreen");
const materiasList = byId("materiasList");
const startBtn = byId("startBtn");
const numPregInput = byId("numPregInput");
const modoExamenChk = byId("modoExamen");

const quizScreen = byId("quizScreen");
const screen = $("#screen");
const progressEl = byId("progress");
const prevBtn = byId("prevBtn");
const nextBtn = byId("nextBtn");
const submitBtn = byId("submitBtn");
const resetBtn = byId("resetBtn");
const timerEl = byId("timer");

const STORAGE_KEY = "ade-tech-state-v1";

const state = {
  materias: [],
  materiaSel: null,
  preguntas: [],
  orden: [],
  idx: 0,
  respuestas: {},
  startedAt: null,
  elapsed: 0,
  modoExamen: false,
};

// --- Utilidades
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function fmtTime(ms) {
  const s = Math.floor(ms / 1000),
    m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

let tickHandle = null;
function startTimer() {
  stopTimer();
  tickHandle = setInterval(() => {
    timerEl.textContent = fmtTime(currentElapsed());
  }, 500);
}
function stopTimer() {
  if (tickHandle) {
    clearInterval(tickHandle);
    tickHandle = null;
  }
}
function currentElapsed() {
  return state.elapsed + (state.startedAt ? Date.now() - state.startedAt : 0);
}

// --- Persistencia
function persist() {
  const payload = {
    materiaSel: state.materiaSel,
    orden: state.orden,
    idx: state.idx,
    respuestas: state.respuestas,
    startedAt: state.startedAt ? Date.now() : null,
    elapsed: currentElapsed(),
    modoExamen: state.modoExamen,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}
function loadPersist() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

// --- Cargar materias
async function cargarMaterias() {
  materiasList.innerHTML = `<div class="skeleton">Cargando materias…</div>`;
  try {
    const res = await fetch("./materias.json", { cache: "no-store" });
    const materias = await res.json();
    state.materias = materias;
    renderMaterias();
  } catch (err) {
    materiasList.innerHTML = `<p class="error">No se pudieron cargar las materias: ${err.message}</p>`;
  }
}

function renderMaterias() {
  materiasList.innerHTML = state.materias
    .map(
      (m) => `
    <button class="materia" data-id="${m.id}" aria-pressed="${
        state.materiaSel?.id === m.id
      }">
      <strong>${m.nombre}</strong>
      <div>${m.descripcion ?? ""}</div>
    </button>
  `
    )
    .join("");

  materiasList.querySelectorAll(".materia").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const m = state.materias.find((x) => x.id === id);
      seleccionarMateria(m);
    });
  });

  updateStartBtn();
}

function seleccionarMateria(m) {
  state.materiaSel = m;
  materiasList.querySelectorAll(".materia").forEach((b) => {
    b.classList.toggle("selected", b.dataset.id === m.id);
    b.setAttribute("aria-pressed", String(b.dataset.id === m.id));
  });
  updateStartBtn();
}

function updateStartBtn() {
  startBtn.disabled = !state.materiaSel;
}

// --- Inicio del cuestionario
startBtn.addEventListener("click", async () => {
  const max = Math.max(1, Number(numPregInput.value) || 1);
  state.modoExamen = !!modoExamenChk.checked;
  await iniciarQuiz(max);
});

async function iniciarQuiz(maxPreguntas) {
  screen.innerHTML = `<div id="loading">Cargando preguntas…</div>`;
  try {
    const res = await fetch(state.materiaSel.archivo, { cache: "no-store" });
    const all = await res.json();

    // Validación básica
    all.forEach((p, i) => {
      if (
        typeof p.pregunta !== "string" ||
        !Array.isArray(p.opciones) ||
        typeof p.correcta !== "number"
      ) {
        throw new Error(`Pregunta ${i + 1} mal formada`);
      }
    });

    const indices = shuffle([...all.keys()]);
    const pickedIdx = indices.slice(0, Math.min(maxPreguntas, all.length));
    state.preguntas = all;
    state.orden = pickedIdx;
    state.idx = 0;
    state.respuestas = {};
    state.startedAt = Date.now();
    state.elapsed = 0;

    selectScreen.hidden = true;
    quizScreen.hidden = false;
    progressEl.hidden = false;
    timerEl.hidden = false;

    startTimer();
    renderPregunta();
    persist();
  } catch (err) {
    screen.innerHTML = `<p class="error">No se pudo cargar la materia: ${err.message}</p>`;
  }
}

// --- Render de cada pregunta
function renderPregunta() {
  const total = state.orden.length;
  progressEl.textContent = `${state.idx + 1}/${total}`;

  const qIdx = state.orden[state.idx];
  const q = state.preguntas[qIdx];
  const selected = state.respuestas[qIdx];

  screen.innerHTML = `
    <article class="question" role="group" aria-labelledby="q-title">
      <h2 id="q-title">${q.pregunta}</h2>
      <ul class="options" role="listbox" aria-label="Opciones de respuesta">
        ${q.opciones
          .map(
            (op, i) => `
          <li>
            <button class="option ${
              selected === i ? "selected" : ""
            }" data-i="${i}" aria-pressed="${selected === i}">
              <span class="key">${i + 1}</span> ${op}
            </button>
          </li>
        `
          )
          .join("")}
      </ul>
      <p class="hint">Pulsa 1–9 para responder rápido.</p>
    </article>
  `;

  prevBtn.disabled = state.modoExamen || state.idx === 0;
  nextBtn.disabled = state.idx >= total - 1;
  submitBtn.disabled = Object.keys(state.respuestas).length < total;

  screen.querySelectorAll(".option").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.i);
      state.respuestas[qIdx] = i;

      // Añade un efecto visual breve (marca la respuesta elegida)
      btn.classList.add("selected");
      btn.disabled = true;

      // Retraso de 500 ms antes de pasar a la siguiente
      // Animación: fade-out antes de cambiar la pregunta
      screen.classList.add("fade-out");

      setTimeout(() => {
        screen.classList.remove("fade-out");

        if (state.idx < total - 1) {
          state.idx++;
          renderPregunta();

          // Fade-in suave de la nueva pregunta
          screen.classList.add("fade-in");
          setTimeout(() => screen.classList.remove("fade-in"), 300);
        } else {
          showResults();
        }

        persist();
      }, 500);
    });
  });
}

// --- Resultados
function showResults() {
  stopTimer();
  const total = state.orden.length;
  const elapsed = currentElapsed();

  let aciertos = 0;
  const rows = state.orden
    .map((qIdx, n) => {
      const q = state.preguntas[qIdx];
      const sel = state.respuestas[qIdx];
      const ok = q.correcta;
      const okFlag = sel === ok;
      if (okFlag) aciertos++;
      return `
      <tr class="${okFlag ? "ok" : "ko"}">
        <td>${n + 1}</td>
        <td>${q.pregunta}</td>
        <td>${q.opciones[sel] ?? "—"}</td>
        <td>${q.opciones[ok]}</td>
      </tr>
    `;
    })
    .join("");

  screen.innerHTML = `
    <section class="results">
      <h2>Resultados – ${state.materiaSel.nombre}</h2>
      <p><strong>${aciertos}/${total}</strong> correctas (${Math.round(
    (aciertos * 100) / total
  )}%). Tiempo: ${fmtTime(elapsed)}</p>
      <table>
        <thead><tr><th>#</th><th>Pregunta</th><th>Tu respuesta</th><th>Correcta</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="actions" style="display:grid; gap:8px; margin-top:12px">
        <button id="reviewWrong">Repasar fallos</button>
        <button id="backToMenu">Volver al menú</button>
        <button id="restartMateria">Repetir materia</button>
      </div>
    </section>
  `;

  byId("reviewWrong").addEventListener("click", () => {
    const wrong = state.orden.filter(
      (qIdx) => state.respuestas[qIdx] !== state.preguntas[qIdx].correcta
    );
    if (!wrong.length) {
      alert("¡No hay fallos!");
      return;
    }
    state.orden = wrong;
    state.idx = 0;
    state.respuestas = {};
    state.startedAt = Date.now();
    state.elapsed = 0;
    startTimer();
    renderPregunta();
    persist();
  });

  byId("backToMenu").addEventListener("click", () => {
    progressEl.hidden = true;
    timerEl.hidden = true;
    quizScreen.hidden = true;
    selectScreen.hidden = false;
    stopTimer();
  });

  byId("restartMateria").addEventListener("click", () => {
    iniciarQuiz(state.orden.length);
  });
}

// --- Controles
function resetAll() {
  stopTimer();
  localStorage.removeItem(STORAGE_KEY);
  progressEl.hidden = true;
  timerEl.hidden = true;
  quizScreen.hidden = true;
  selectScreen.hidden = false;
  state.preguntas = [];
  state.orden = [];
  state.idx = 0;
  state.respuestas = {};
  state.startedAt = null;
  state.elapsed = 0;
}

nextBtn.addEventListener("click", () => {
  if (state.idx < state.orden.length - 1) {
    state.idx++;
    renderPregunta();
    persist();
  }
});
prevBtn.addEventListener("click", () => {
  if (!state.modoExamen && state.idx > 0) {
    state.idx--;
    renderPregunta();
    persist();
  }
});
submitBtn.addEventListener("click", showResults);
resetBtn.addEventListener("click", resetAll);

// --- Atajos teclado
window.addEventListener("keydown", (e) => {
  const n = Number(e.key);
  if (Number.isInteger(n) && n >= 1) {
    const qIdx = state.orden[state.idx];
    const q = state.preguntas[qIdx];
    const target = n - 1;
    if (q && q.opciones[target] != null) {
      state.respuestas[qIdx] = target;
      if (state.modoExamen && state.idx < state.orden.length - 1) {
        state.idx++;
      }
      renderPregunta();
      persist();
    }
  }
});

// --- Inicialización
(async function init() {
  await cargarMaterias();
  const saved = loadPersist();
  if (saved?.materiaSel) {
    state.materiaSel = saved.materiaSel;
    state.modoExamen = !!saved.modoExamen;
    renderMaterias();
  }
})();
