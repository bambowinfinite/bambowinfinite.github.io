"use strict";

const $ = id => document.getElementById(id);

const HIGH_SCORE_KEY = "flagQuizHighScore_allCountries_v2";
const SCORE_HISTORY_KEY = "flagQuizScoreHistory_v1";
const MAX_HISTORY = 30;
const BASE_POINTS = 10;
const SPEED_BONUS_PER_SEC = 2;

const memoryStorage = new Map();

let countries = [];
let questions = [];
let settings = {};
let current = 0;
let score = 0;
let correctCount = 0;
let answered = true;
let active = false;
let finished = false;
let deadline = 0;
let timerId = null;
let questionToken = 0;
let screen = "home";

function readStorage(key) {
  if (memoryStorage.has(key)) return memoryStorage.get(key);
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  memoryStorage.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    $("storageNotice").textContent =
      "Dauerhaftes Speichern ist derzeit nicht verfügbar.";
  }
}

function removeStorage(key) {
  memoryStorage.set(key, null);
  try {
    localStorage.removeItem(key);
  } catch {
    $("storageNotice").textContent =
      "Gespeicherte Daten konnten nicht vollständig gelöscht werden.";
  }
}

function getHighScore() {
  const value = Number(readStorage(HIGH_SCORE_KEY));
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function getHistory() {
  try {
    const data = JSON.parse(readStorage(SCORE_HISTORY_KEY) || "[]");

    if (!Array.isArray(data)) return [];

    return data.filter(item =>
      item &&
      Number.isSafeInteger(item.score) &&
      item.score >= 0 &&
      Number.isSafeInteger(item.totalQuestions) &&
      item.totalQuestions > 0 &&
      Number.isSafeInteger(item.secondsPerQuestion) &&
      item.secondsPerQuestion > 0 &&
      Number.isFinite(Date.parse(item.dateISO))
    ).slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

function saveHistory(entry) {
  writeStorage(
    SCORE_HISTORY_KEY,
    JSON.stringify([entry, ...getHistory()].slice(0, MAX_HISTORY))
  );
}

function renderHistory() {
  refreshMenuStats();
  const list = $("scoresList");
  list.replaceChildren();

  const history = getHistory();

  if (!history.length) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "Noch keine Ergebnisse. Starte dein erstes Quiz!";
    list.append(p);
    return;
  }

  history.forEach(item => {
    const row = document.createElement("div");
    row.className = "historyEntry";

    const details = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = `${item.totalQuestions} Fragen · ${item.secondsPerQuestion} s`;

    const date = document.createElement("small");
    date.textContent = new Date(item.dateISO).toLocaleString("de-DE");

    details.append(title, date);

    const points = document.createElement("strong");
    points.textContent = `${item.score} Pkt.`;

    row.append(details, points);
    list.append(row);
  });
}

function updateStats() {
  $("score").textContent = score;
  $("record").textContent = getHighScore();
  $("correctCount").textContent = correctCount;
  refreshMenuStats();
}

function showScreen(name) {
  const panels = {
    home: "home",
    game: "game",
    results: "results",
    statistics: "historyPanel",
    info: "infoPanel"
  };

  if (!Object.prototype.hasOwnProperty.call(panels, name)) {
    return;
  }

  screen = name;

  for (const [page, id] of Object.entries(panels)) {
    $(id).hidden = page !== name;
  }

  const menuVisible = ["home", "statistics", "info"].includes(name);

  $("gameStats").hidden = menuVisible;
  $("menuNav").hidden = !menuVisible;
  $("appFooter").hidden = menuVisible;

  document.querySelector(".app").dataset.screen = name;

  $("menuNav").querySelectorAll("[data-screen]").forEach(button => {
    if (button.dataset.screen === name) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });

  if (name === "statistics") {
    renderHistory();
  }

  refreshMenuStats();
  window.scrollTo(0, 0);
}

function refreshMenuStats() {
  const record = getHighScore();
  const history = getHistory();

  $("menuRecordValue").textContent = record;
  $("statisticsRecord").textContent = record;
  $("statisticsRounds").textContent = history.length;

  const valid = history.filter(item =>
    Number.isInteger(item.correctCount) &&
    item.correctCount >= 0 &&
    item.correctCount <= item.totalQuestions
  );

  const total = valid.reduce(
    (sum, item) => sum + item.totalQuestions, 0
  );

  const correct = valid.reduce(
    (sum, item) => sum + item.correctCount, 0
  );

  $("statisticsAccuracy").textContent = total
    ? `${Math.round(correct / total * 100)}%`
    : "\u2014";
}

function syncMenuSelections() {
  document.querySelectorAll("[data-select]").forEach(button => {
    const selected =
      $(button.dataset.select).value === button.dataset.value;

    button.setAttribute("aria-pressed", String(selected));
  });

  $("menuSelection").textContent =
    `${$("questionsSelect").value} Fragen \u00b7 ` +
    `${$("timeSelect").value} Sekunden pro Frage`;
}

function setupMenu() {
  document.querySelectorAll("[data-select]").forEach(button => {
    button.addEventListener("click", () => {
      const select = $(button.dataset.select);

      if (!Array.from(select.options).some(
        option => option.value === button.dataset.value
      )) {
        return;
      }

      select.value = button.dataset.value;
      syncMenuSelections();
    });
  });

  $("menuNav").querySelectorAll("[data-screen]").forEach(button => {
    button.addEventListener("click", () => {
      if (!active) showScreen(button.dataset.screen);
    });
  });

  const dataset = window.FLAG_QUIZ_COUNTRIES;

  if (Array.isArray(dataset)) {
    document.querySelectorAll("[data-menu-flag]").forEach(image => {
      const country = dataset.find(item =>
        String(item.code).toLowerCase() === image.dataset.menuFlag
      );

      if (country &&
          typeof country.flagUrl === "string" &&
          country.flagUrl.startsWith("data:image/png;base64,")) {
        image.src = country.flagUrl;
      } else {
        image.hidden = true;
      }
    });
  }

  syncMenuSelections();
  refreshMenuStats();
  showScreen("home");
}

function shuffle(items) {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function buildRound() {
  // Avoid repeated byte-identical flag images within a round.
  const seen = new Set();

  const pool = shuffle(countries).filter(country => {
    if (seen.has(country.flagHash)) return false;
    seen.add(country.flagHash);
    return true;
  });

  return pool.slice(0, settings.totalQuestions).map(correct => {
    const wrongNames = shuffle([
      ...new Set(
        countries.filter(country =>
          country.nameDE !== correct.nameDE &&
          country.flagHash !== correct.flagHash
        ).map(country => country.nameDE)
      )
    ]).slice(0, 3);

    if (wrongNames.length !== 3) {
      throw new Error("Nicht genügend Antwortmöglichkeiten.");
    }

    return {
      correct,
      choices: shuffle([correct.nameDE, ...wrongNames])
    };
  });
}

function stopTimer() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

function remainingSeconds() {
  return Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
}

function updateTimer() {
  if (!active || answered) return;

  const left = remainingSeconds();

  $("timerText").textContent = `${left} s`;

  $("timerBarFill").style.width =
    `${100 * left / settings.secondsPerQuestion}%`;

  $("timerBarFill").classList.toggle("urgent", left <= 3);

  if (left === 0) resolveAnswer(null);
}

function startTimer() {
  stopTimer();

  deadline = performance.now() + settings.secondsPerQuestion * 1000;

  timerId = setInterval(updateTimer, 100);
  updateTimer();
}

function startGame() {
  stopTimer();
  questionToken++;

  settings = {
    totalQuestions: Number($("questionsSelect").value),
    secondsPerQuestion: Number($("timeSelect").value)
  };

  if (![10, 15, 20, 30].includes(settings.totalQuestions)) return;
  if (![6, 8, 10, 12].includes(settings.secondsPerQuestion)) return;

  current = 0;
  score = 0;
  correctCount = 0;
  answered = true;
  finished = false;

  questions = buildRound();

  if (questions.length !== settings.totalQuestions) {
    $("status").textContent = "Nicht genügend verfügbare Flaggen.";
    return;
  }

  active = true;

  updateStats();
  showScreen("game");
  renderQuestion();
}

function renderQuestion() {
  stopTimer();

  const token = ++questionToken;
  const q = questions[current];

  answered = true;

  $("meta").textContent = `Frage ${current + 1} / ${questions.length}`;

  const progress = Math.round(current / questions.length * 100);

  $("progress").style.width = `${progress}%`;
  $("progressTrack").setAttribute("aria-valuenow", progress);

  $("feedback").textContent = "";
  $("feedback").className = "feedback";

  $("nextBtn").disabled = true;
  $("nextBtn").textContent =
    current === questions.length - 1 ? "Ergebnis anzeigen" : "Nächste Frage";

  $("timerText").textContent = "--";
  $("timerBarFill").style.width = "100%";
  $("timerBarFill").classList.remove("urgent");

  $("choices").replaceChildren();

  q.choices.forEach((name, index) => {
    const button = document.createElement("button");
    button.className = "choice";
    button.disabled = true;

    const number = document.createElement("span");
    number.className = "num";
    number.textContent = index + 1;

    const label = document.createElement("span");
    label.textContent = name;

    button.append(number, label);

    button.addEventListener("click", () => chooseAnswer(index));

    $("choices").append(button);
  });

  // Start the timer only after the flag has loaded.
  const img = new Image();
  img.id = "flagImg";
  img.alt = "Gesuchte Flagge";

  $("flagImg").replaceWith(img);

  img.onload = () => {
    if (token !== questionToken || !active) return;

    answered = false;

    $("choices").querySelectorAll("button").forEach(button => {
      button.disabled = false;
    });

    startTimer();
  };

  img.onerror = () => {
    if (token !== questionToken || !active) return;

    stopTimer();

    $("feedback").textContent =
      "Die Flagge konnte nicht geladen werden. Bitte überspringen.";

    $("feedback").className = "feedback bad";
    $("nextBtn").disabled = false;
  };

  img.src = q.correct.flagUrl;
}

function chooseAnswer(index) {
  if (!active || answered || finished) return;

  if (!Number.isInteger(index) || index < 0 || index > 3) return;

  if (remainingSeconds() <= 0) {
    resolveAnswer(null);
    return;
  }

  resolveAnswer(index);
}

function resolveAnswer(index) {
  if (!active || answered || finished) return;

  const left = remainingSeconds();

  if (left === 0) index = null;

  answered = true;
  stopTimer();

  const q = questions[current];
  const correctIndex = q.choices.indexOf(q.correct.nameDE);

  const buttons = [...$("choices").querySelectorAll("button")];

  buttons.forEach(button => button.disabled = true);

  buttons[correctIndex].classList.add("correct");
  buttons[correctIndex].setAttribute(
    "aria-label",
    `${q.correct.nameDE}, richtige Antwort`
  );

  if (index !== null && index !== correctIndex) {
    buttons[index].classList.add("wrong");
    buttons[index].setAttribute(
      "aria-label",
      `${q.choices[index]}, falsche Antwort`
    );
  }

  if (index === correctIndex) {
    const bonus = left * SPEED_BONUS_PER_SEC;
    const points = BASE_POINTS + bonus;

    score += points;
    correctCount++;

    $("feedback").textContent =
      `Richtig! +${points} Punkte (Tempo-Bonus +${bonus})`;

    $("feedback").className = "feedback ok";
  } else {
    $("feedback").textContent =
      `${index === null ? "Zeit abgelaufen!" : "Leider falsch!"} Richtig: ${q.correct.nameDE}`;

    $("feedback").className = "feedback bad";
  }

  $("timerText").textContent = `${left} s`;

  $("timerBarFill").style.width =
    `${100 * left / settings.secondsPerQuestion}%`;

  updateStats();

  $("nextBtn").disabled = false;
}

function nextQuestion() {
  if (!active || !answered || finished || $("nextBtn").disabled) return;

  $("nextBtn").disabled = true;
  current++;

  if (current >= questions.length) {
    finishGame();
  } else {
    renderQuestion();
  }
}

function finishGame() {
  if (finished || !active) return;

  finished = true;
  active = false;
  answered = true;
  questionToken++;

  stopTimer();

  const previousRecord = getHighScore();

  if (score > previousRecord) {
    writeStorage(HIGH_SCORE_KEY, String(score));
  }

  saveHistory({
    dateISO: new Date().toISOString(),
    score,
    totalQuestions: questions.length,
    secondsPerQuestion: settings.secondsPerQuestion,
    correctCount
  });

  $("finalScore").textContent = score;
  $("resultCorrect").textContent = `${correctCount}/${questions.length}`;
  $("accuracy").textContent =
    `${Math.round(correctCount / questions.length * 100)}%`;

  $("resultRecord").textContent = getHighScore();

  $("resultMessage").textContent =
    score > previousRecord
      ? "Herzlichen Glückwunsch! Neuer persönlicher Rekord!"
      : "Versuche, deinen persönlichen Rekord zu verbessern.";

  updateStats();
  renderHistory();
  showScreen("results");
}

function goHome() {
  active = false;
  answered = true;
  questionToken++;

  stopTimer();

  score = 0;
  correctCount = 0;

  updateStats();
  showScreen("home");
}

function exportHistory() {
  const blob = new Blob(
    [JSON.stringify(getHistory(), null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = "flag-quiz-scores.json";

  document.body.append(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("startBtn").addEventListener("click", startGame);
$("restartBtn").addEventListener("click", startGame);
$("nextBtn").addEventListener("click", nextQuestion);
$("homeBtn").addEventListener("click", goHome);

$("quitBtn").addEventListener("click", () => {
  if (confirm("Möchtest du die aktuelle Runde wirklich beenden?")) {
    goHome();
  }
});

$("downloadScoresBtn").addEventListener("click", exportHistory);

$("clearScoresBtn").addEventListener("click", () => {
  if (confirm("Möchtest du den Spielverlauf löschen?")) {
    removeStorage(SCORE_HISTORY_KEY);
    renderHistory();
  }
});

$("resetAllBtn").addEventListener("click", () => {
  if (confirm("Spielverlauf und persönlichen Rekord zurücksetzen?")) {
    removeStorage(SCORE_HISTORY_KEY);
    removeStorage(HIGH_SCORE_KEY);
    renderHistory();
    updateStats();
  }
});

window.addEventListener("keydown", event => {
  if (event.repeat || screen !== "game") return;

  if (["INPUT", "SELECT", "TEXTAREA"].includes(event.target.tagName)) return;

  if (["1", "2", "3", "4"].includes(event.key)) {
    event.preventDefault();
    chooseAnswer(Number(event.key) - 1);
  }

  if (event.key === "Enter" && !answered) return;

  if (event.key === "Enter" && ! $("nextBtn").disabled) {
    event.preventDefault();
    nextQuestion();
  }
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateTimer();
});

async function setupOffline() {
  const indicator = $("offlineStatus");

  if (!("serviceWorker" in navigator)) {
    indicator.textContent = "Offline nicht verfügbar";
    return;
  }

  try {
    const registration = await navigator.serviceWorker.register("./sw.js");

    function checkReady() {
      const controller = navigator.serviceWorker.controller;

      if (controller) {
        controller.postMessage({ type: "CHECK_OFFLINE" });
      }
    }

    navigator.serviceWorker.addEventListener("message", event => {
      if (event.data?.type !== "OFFLINE_STATUS") return;

      indicator.textContent = event.data.ready
        ? "Offline bereit"
        : "Offline wird vorbereitet";

      indicator.classList.toggle("ready", event.data.ready);
    });

    navigator.serviceWorker.addEventListener("controllerchange", checkReady);

    await navigator.serviceWorker.ready;

    checkReady();

    registration.update().catch(() => {});
  } catch {
    indicator.textContent = "Offline noch nicht verfügbar";
  }
}

function initialize() {
  const data = window.FLAG_QUIZ_COUNTRIES;

  if (!Array.isArray(data) || data.length !== 250) {
    $("status").textContent = "Länderdaten konnten nicht geladen werden.";
    return;
  }

  countries = data.filter(country =>
    typeof country.nameDE === "string" &&
    country.nameDE.length > 0 &&
    typeof country.flagHash === "string" &&
    typeof country.flagUrl === "string" &&
    country.flagUrl.startsWith("data:image/png;base64,")
  );

  if (countries.length !== 250) {
    $("status").textContent = "Die Länderdaten sind unvollständig.";
    return;
  }

  $("status").textContent = "250 Länder und Gebiete geladen. Viel Spaß!";
  $("startBtn").disabled = false;

  updateStats();
  renderHistory();
}

initialize();
setupMenu();
setupOffline();