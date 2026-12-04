/* ==========================================================
   Mi Gestor Académico — Lógica de la aplicación
   1. Constantes y DOM  2. Estado  3. Utilidades  4. Cálculos
   5. Renderizado  6. Eventos  7. Inicio
   ========================================================== */
"use strict";

/* 1. Constantes y referencias al DOM ---------------------- */
const STORAGE_KEY = "gestorAcademico.v1";
const DEFAULT_COLOR = "#2f9e6b";
const PALETTE = ["#e8833a", "#3b82c4", "#2f9e6b", "#c4432f", "#8e5bd0", "#d4a017", "#d9558f", "#1f9aa8"];
const PRIORITY = { high: { label: "Alta", rank: 0 }, medium: { label: "Media", rank: 1 }, low: { label: "Baja", rank: 2 } };

const $ = (id) => document.getElementById(id);
const el = {
  sidebar: document.querySelector(".sidebar"),
  subjectList: $("subjectList"), subjectForm: $("subjectForm"),
  subjectName: $("subjectName"), subjectColor: $("subjectColor"), swatches: $("swatches"),
  todayLabel: $("todayLabel"), newTaskBtn: $("newTaskBtn"),
  statTotal: $("statTotal"), statDone: $("statDone"), statLate: $("statLate"),
  statPercent: $("statPercent"), statBar: $("statBar"),
  searchInput: $("searchInput"), statusFilter: $("statusFilter"), sortFilter: $("sortFilter"),
  taskList: $("taskList"), taskCount: $("taskCount"), progressList: $("progressList"),
  dateChip: $("dateChip"), calendar: $("calendar"), calTitle: $("calTitle"),
  calPrev: $("calPrev"), calNext: $("calNext"),
  dialog: $("taskDialog"), form: $("taskForm"), dialogTitle: $("dialogTitle"),
  title: $("taskTitle"), subject: $("taskSubject"), date: $("taskDate"),
  priority: $("taskPriority"), progress: $("taskProgress"), progressOut: $("taskProgressOut"),
  cancelBtn: $("cancelBtn"),
  toast: $("toast"), toastMsg: $("toastMsg"), toastUndo: $("toastUndo"),
};

/* 2. Estado y almacenamiento ------------------------------ */
const state = {
  subjects: [],
  tasks: [],
  filters: { subject: "all", status: "all", search: "", sort: "date", date: null },
  editingId: null,
  calMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
};
let undoAction = null;
let toastTimer = null;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ subjects: state.subjects, tasks: state.tasks }));
  } catch (err) {
    console.error("No se pudo guardar:", err);
  }
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (data && Array.isArray(data.subjects) && Array.isArray(data.tasks)) {
      state.subjects = data.subjects
        .filter((s) => s && s.id && s.name)
        .map((s) => ({ id: String(s.id), name: String(s.name), color: safeColor(s.color) }));
      state.tasks = data.tasks
        .filter((t) => t && t.id && t.title && t.date)
        .map((t) => ({
          id: String(t.id),
          title: String(t.title),
          subjectId: String(t.subjectId),
          date: String(t.date),
          priority: PRIORITY[t.priority] ? t.priority : "medium",
          progress: clamp(Number(t.progress) || 0, 0, 100),
        }));
      return;
    }
  } catch (err) {
    console.error("No se pudo leer:", err);
  }
  loadSampleData();
}

function loadSampleData() {
  state.subjects = [
    { id: uid(), name: "Matemáticas", color: "#e8833a" },
    { id: uid(), name: "Historia", color: "#3b82c4" },
  ];
  state.tasks = [
    { id: uid(), title: "Ejercicios del capítulo 3", subjectId: state.subjects[0].id, date: offsetDate(3), priority: "high", progress: 40 },
    { id: uid(), title: "Resumen de la Revolución Industrial", subjectId: state.subjects[1].id, date: offsetDate(7), priority: "medium", progress: 0 },
  ];
  save();
}

/* 3. Utilidades ------------------------------------------- */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
function safeColor(color) { return /^#[0-9a-f]{6}$/i.test(color) ? color : DEFAULT_COLOR; }

// Elige texto negro o blanco según el brillo del color (para que siempre se lea)
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#000000" : "#ffffff";
}

function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function todayISO() { return toISO(new Date()); }
function offsetDate(days) { const d = new Date(); d.setDate(d.getDate() + days); return toISO(d); }
function parseISO(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); }
function formatDate(iso) {
  return parseISO(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}
function daysUntil(iso) { return Math.round((parseISO(iso) - parseISO(todayISO())) / 86400000); }

function escapeHTML(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const getSubject = (id) => state.subjects.find((s) => s.id === id);
const getTask = (id) => state.tasks.find((t) => t.id === id);
const isDone = (t) => t.progress >= 100;
const isLate = (t) => !isDone(t) && t.date < todayISO();

function showToast(message, undo) {
  clearTimeout(toastTimer);
  undoAction = undo || null;
  el.toastMsg.textContent = message;
  el.toastUndo.hidden = !undo;
  el.toast.hidden = false;
  toastTimer = setTimeout(() => { el.toast.hidden = true; undoAction = null; }, 6000);
}

/* 4. Cálculos --------------------------------------------- */
function averageProgress(tasks) {
  if (!tasks.length) return 0;
  return Math.round(tasks.reduce((sum, t) => sum + t.progress, 0) / tasks.length);
}

function getVisibleTasks() {
  const { subject, status, search, sort, date } = state.filters;
  const text = search.trim().toLowerCase();

  return state.tasks
    .filter((t) => subject === "all" || t.subjectId === subject)
    .filter((t) => !date || t.date === date)
    .filter((t) => {
      if (status === "done") return isDone(t);
      if (status === "pending") return !isDone(t);
      if (status === "late") return isLate(t);
      return true;
    })
    .filter((t) => t.title.toLowerCase().includes(text))
    .sort((a, b) => {
      if (sort === "progress") return b.progress - a.progress;
      if (sort === "priority") return PRIORITY[a.priority].rank - PRIORITY[b.priority].rank || a.date.localeCompare(b.date);
      return a.date.localeCompare(b.date);
    });
}

/* 5. Renderizado ------------------------------------------ */
function renderSwatches() {
  const picked = el.subjectColor.value.toLowerCase();
  el.swatches.innerHTML = PALETTE.map((c) =>
    `<button type="button" class="swatch ${c === picked ? "is-picked" : ""}" data-color="${c}"
             style="background:${c}" aria-label="Color ${c}"></button>`).join("");
}

function renderSubjects() {
  const current = state.filters.subject;
  document.querySelector('[data-subject="all"]').classList.toggle("is-active", current === "all");

  el.subjectList.innerHTML = state.subjects.map((s) => {
    const n = state.tasks.filter((t) => t.subjectId === s.id && !isDone(t)).length;
    return `
      <div class="subject-row">
        <button class="subject-link ${current === s.id ? "is-active" : ""}" data-subject="${s.id}">
          <span class="dot" style="background:${s.color}"></span>${escapeHTML(s.name)}
          <span class="count" title="Pendientes">${n || ""}</span>
        </button>
        <button class="icon-btn" data-delete-subject="${s.id}"
                aria-label="Eliminar ${escapeHTML(s.name)}" title="Eliminar asignatura">✕</button>
      </div>`;
  }).join("");

  el.subject.innerHTML = state.subjects.map((s) => `<option value="${s.id}">${escapeHTML(s.name)}</option>`).join("");
}

function renderStats() {
  const percent = averageProgress(state.tasks);
  el.statTotal.textContent = state.tasks.length;
  el.statDone.textContent = state.tasks.filter(isDone).length;
  el.statLate.textContent = state.tasks.filter(isLate).length;
  el.statPercent.textContent = percent + "%";
  el.statBar.style.width = percent + "%";
}

function dueLabel(t) {
  if (isDone(t)) return formatDate(t.date);
  const d = daysUntil(t.date);
  if (d < 0) return `<span class="late">Vencida · ${formatDate(t.date)}</span>`;
  if (d === 0) return `<span class="soon">Vence hoy</span>`;
  if (d === 1) return `<span class="soon">Vence mañana</span>`;
  return `<span>${formatDate(t.date)}</span>`;
}

function renderTasks() {
  const tasks = getVisibleTasks();
  el.taskCount.textContent = tasks.length ? `(${tasks.length})` : "";

  el.dateChip.hidden = !state.filters.date;
  if (state.filters.date) {
    el.dateChip.innerHTML = `Entregas del ${formatDate(state.filters.date)}
      <button data-clear-date aria-label="Quitar filtro de fecha">✕</button>`;
  }

  if (!tasks.length) {
    const message = state.tasks.length
      ? "No hay tareas con estos filtros."
      : "Aún no tienes tareas. Pulsa «Nueva tarea» para empezar.";
    el.taskList.innerHTML = `<li class="empty">${message}</li>`;
    return;
  }

  el.taskList.innerHTML = tasks.map((t) => {
    const s = getSubject(t.subjectId) || { name: "Sin asignatura", color: "#888888" };
    return `
      <li class="task ${isDone(t) ? "is-done" : ""}" data-id="${t.id}">
        <input type="checkbox" data-action="toggle" ${isDone(t) ? "checked" : ""} aria-label="Marcar como completada">
        <div>
          <div class="task-title">${escapeHTML(t.title)}</div>
          <div class="task-meta">
            <span class="tag" style="background:${s.color}; color:${textOn(s.color)}">${escapeHTML(s.name)}</span>
            <span class="prio prio-${t.priority}">${PRIORITY[t.priority].label}</span>
            ${dueLabel(t)}
            <input class="task-range" type="range" min="0" max="100" step="5" value="${t.progress}"
                   data-action="progress" aria-label="Avance de la tarea">
            <span class="pct">${t.progress}%</span>
          </div>
        </div>
        <div class="task-actions">
          <button class="icon-btn" data-action="edit" aria-label="Editar tarea" title="Editar">✎</button>
          <button class="icon-btn danger" data-action="delete" aria-label="Eliminar tarea" title="Eliminar">🗑</button>
        </div>
      </li>`;
  }).join("");
}

function renderCalendar() {
  const y = state.calMonth.getFullYear();
  const m = state.calMonth.getMonth();
  el.calTitle.textContent = state.calMonth.toLocaleDateString("es-ES", { month: "long", year: "numeric" });

  const offset = (new Date(y, m, 1).getDay() + 6) % 7; // semana empieza en lunes
  const days = new Date(y, m + 1, 0).getDate();
  const today = todayISO();
  let html = ["L", "M", "X", "J", "V", "S", "D"].map((d) => `<div class="cal-dow">${d}</div>`).join("");
  html += `<span class="cal-day is-empty"></span>`.repeat(offset);

  for (let d = 1; d <= days; d++) {
    const iso = toISO(new Date(y, m, d));
    const list = state.tasks.filter((t) => t.date === iso);
    const cls = ["cal-day"];
    if (iso === today) cls.push("is-today");
    if (iso === state.filters.date) cls.push("is-selected");
    if (list.length) cls.push("has-task");
    if (list.some(isLate)) cls.push("has-late");
    html += `<button class="${cls.join(" ")}" data-date="${iso}" aria-label="${d}, ${list.length} tareas">${d}</button>`;
  }
  el.calendar.innerHTML = html;
}

function renderProgress() {
  if (!state.subjects.length) {
    el.progressList.innerHTML = `<li class="empty">Añade una asignatura para ver su avance.</li>`;
    return;
  }
  el.progressList.innerHTML = state.subjects.map((s) => {
    const list = state.tasks.filter((t) => t.subjectId === s.id);
    const percent = averageProgress(list);
    return `
      <li>
        <div class="progress-top">
          <span>${escapeHTML(s.name)}</span>
          <span>${percent}% · ${list.length} ${list.length === 1 ? "tarea" : "tareas"}</span>
        </div>
        <div class="progress-bar"><i style="width:${percent}%; background:${s.color}"></i></div>
      </li>`;
  }).join("");
}

function render() {
  renderSubjects();
  renderStats();
  renderTasks();
  renderCalendar();
  renderProgress();
}

/* 6. Eventos ---------------------------------------------- */
/* -- Asignaturas -- */
function addSubject(e) {
  e.preventDefault();
  const name = el.subjectName.value.trim();
  if (!name) return;

  if (state.subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
    showToast("Ya existe una asignatura con ese nombre.");
    return;
  }

  state.subjects.push({ id: uid(), name, color: safeColor(el.subjectColor.value) });
  el.subjectName.value = "";
  // Sugiere el siguiente color de la paleta para la próxima asignatura
  el.subjectColor.value = PALETTE[state.subjects.length % PALETTE.length];
  renderSwatches();
  save();
  render();
  showToast(`Asignatura «${name}» añadida.`);
}

function deleteSubject(id) {
  const subject = getSubject(id);
  const removedTasks = state.tasks.filter((t) => t.subjectId === id);
  const message = removedTasks.length
    ? `Se eliminarán también ${removedTasks.length} tarea(s) de esta asignatura. ¿Continuar?`
    : "¿Eliminar esta asignatura?";
  if (!confirm(message)) return;

  const index = state.subjects.indexOf(subject);
  state.subjects = state.subjects.filter((s) => s.id !== id);
  state.tasks = state.tasks.filter((t) => t.subjectId !== id);
  if (state.filters.subject === id) state.filters.subject = "all";
  save();
  render();
  showToast(`Asignatura «${subject.name}» eliminada.`, () => {
    state.subjects.splice(index, 0, subject);
    state.tasks.push(...removedTasks);
  });
}

function onSidebarClick(e) {
  const del = e.target.closest("[data-delete-subject]");
  if (del) return deleteSubject(del.dataset.deleteSubject);

  const swatch = e.target.closest("[data-color]");
  if (swatch) {
    el.subjectColor.value = swatch.dataset.color;
    return renderSwatches();
  }

  const link = e.target.closest("[data-subject]");
  if (link) {
    state.filters.subject = link.dataset.subject;
    render();
  }
}

/* -- Tareas: formulario -- */
function openDialog(task = null) {
  if (!state.subjects.length) {
    showToast("Primero añade una asignatura en la barra lateral.");
    el.subjectName.focus();
    return;
  }
  const defaultSubject = state.filters.subject !== "all" ? state.filters.subject : state.subjects[0].id;

  state.editingId = task ? task.id : null;
  el.dialogTitle.textContent = task ? "Editar tarea" : "Nueva tarea";
  el.title.value = task ? task.title : "";
  el.subject.value = task ? task.subjectId : defaultSubject;
  el.date.value = task ? task.date : (state.filters.date || offsetDate(1));
  el.priority.value = task ? task.priority : "medium";
  el.progress.value = task ? task.progress : 0;
  el.progressOut.textContent = el.progress.value + "%";
  el.dialog.showModal();
  el.title.focus();
}

function saveTask(e) {
  e.preventDefault();
  const data = {
    title: el.title.value.trim(),
    subjectId: el.subject.value,
    date: el.date.value,
    priority: PRIORITY[el.priority.value] ? el.priority.value : "medium",
    progress: clamp(Number(el.progress.value), 0, 100),
  };
  if (!data.title || !data.date || !data.subjectId) return;

  const existing = state.editingId ? getTask(state.editingId) : null;
  if (existing) Object.assign(existing, data);
  else state.tasks.push({ id: uid(), ...data });

  el.dialog.close();
  save();
  render();
  showToast(existing ? "Tarea actualizada." : "Tarea añadida.");
}

/* -- Tareas: lista -- */
function onTaskClick(e) {
  const item = e.target.closest(".task");
  const actionEl = e.target.closest("[data-action]");
  if (!item || !actionEl) return;
  const task = getTask(item.dataset.id);
  if (!task) return;

  switch (actionEl.dataset.action) {
    case "edit":
      return openDialog(task);
    case "delete": {
      const index = state.tasks.indexOf(task);
      state.tasks.splice(index, 1);
      save();
      render();
      showToast(`Tarea «${task.title}» eliminada.`, () => state.tasks.splice(index, 0, task));
      return;
    }
    case "toggle":
      task.progress = isDone(task) ? 0 : 100;
      save();
      render();
      return;
  }
}

// Barra de avance de cada tarea: actualiza el número mientras se arrastra y guarda al soltar
function onTaskInput(e) {
  if (e.target.dataset.action !== "progress") return;
  e.target.closest(".task").querySelector(".pct").textContent = e.target.value + "%";
}
function onTaskChange(e) {
  if (e.target.dataset.action !== "progress") return;
  const task = getTask(e.target.closest(".task").dataset.id);
  if (!task) return;
  task.progress = clamp(Number(e.target.value), 0, 100);
  save();
  render();
}

/* -- Calendario y filtros -- */
function onCalendarClick(e) {
  const day = e.target.closest("[data-date]");
  if (!day) return;
  state.filters.date = state.filters.date === day.dataset.date ? null : day.dataset.date;
  render();
}

function shiftMonth(n) {
  state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + n, 1);
  renderCalendar();
}

function onFilterChange() {
  state.filters.search = el.searchInput.value;
  state.filters.status = el.statusFilter.value;
  state.filters.sort = el.sortFilter.value;
  renderTasks();
}

/* 7. Inicio ----------------------------------------------- */
function init() {
  load();
  el.todayLabel.textContent = new Date().toLocaleDateString("es-ES", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });

  el.sidebar.addEventListener("click", onSidebarClick);
  el.subjectForm.addEventListener("submit", addSubject);
  el.subjectColor.addEventListener("input", renderSwatches);
  el.newTaskBtn.addEventListener("click", () => openDialog());
  el.form.addEventListener("submit", saveTask);
  el.cancelBtn.addEventListener("click", () => el.dialog.close());
  el.progress.addEventListener("input", () => { el.progressOut.textContent = el.progress.value + "%"; });
  el.taskList.addEventListener("click", onTaskClick);
  el.taskList.addEventListener("input", onTaskInput);
  el.taskList.addEventListener("change", onTaskChange);
  el.calendar.addEventListener("click", onCalendarClick);
  el.calPrev.addEventListener("click", () => shiftMonth(-1));
  el.calNext.addEventListener("click", () => shiftMonth(1));
  el.dateChip.addEventListener("click", (e) => {
    if (e.target.closest("[data-clear-date]")) { state.filters.date = null; render(); }
  });
  el.searchInput.addEventListener("input", onFilterChange);
  el.statusFilter.addEventListener("change", onFilterChange);
  el.sortFilter.addEventListener("change", onFilterChange);
  el.toastUndo.addEventListener("click", () => {
    if (undoAction) { undoAction(); undoAction = null; save(); render(); }
    el.toast.hidden = true;
  });

  el.subjectColor.value = PALETTE[state.subjects.length % PALETTE.length];
  renderSwatches();
  render();
}

init();