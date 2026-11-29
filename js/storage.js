// LocalStorage persistence, theme preference, and JSON backup import/export

const STATE_KEY = 'z002_quiz_state_v1';
const THEME_KEY = 'z002_theme';

function createDefaultState() {
  return {
    version: 1,
    settings: {
      autoRemoveWrongOnCorrect: false,
      examInstantFeedback: false
    },
    // { [questionId]: { attempts, correct, lastAnswer, lastCorrect, updatedAt } }
    history: {},
    // { [questionId]: { wrongCount, lastWrongAt } }
    wrongBook: {},
    // string[]
    favorites: [],
    // { [moduleId]: number } last visited 0-based index
    seqProgress: {},
    // { [moduleId]: { [questionId]: 'A'|'B'|'C'|'D' } }
    seqAnswers: {},
    // { [examId]: { bestScore, maxScore, attempts, lastScore, lastDurationSec, lastDate } }
    examRecords: {}
  };
}

let state = loadState();

function normalizeState(raw) {
  const def = createDefaultState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    version: 1,
    settings: {
      autoRemoveWrongOnCorrect: Boolean(raw.settings?.autoRemoveWrongOnCorrect),
      examInstantFeedback: Boolean(raw.settings?.examInstantFeedback)
    },
    history: raw.history && typeof raw.history === 'object' ? raw.history : {},
    wrongBook: raw.wrongBook && typeof raw.wrongBook === 'object' ? raw.wrongBook : {},
    favorites: Array.isArray(raw.favorites) ? Array.from(new Set(raw.favorites.filter(Boolean))) : [],
    seqProgress: raw.seqProgress && typeof raw.seqProgress === 'object' ? raw.seqProgress : {},
    seqAnswers: raw.seqAnswers && typeof raw.seqAnswers === 'object' ? raw.seqAnswers : {},
    examRecords: raw.examRecords && typeof raw.examRecords === 'object' ? raw.examRecords : {}
  };
}

export function loadState() {
  try {
    const text = localStorage.getItem(STATE_KEY);
    if (!text) return createDefaultState();
    return normalizeState(JSON.parse(text));
  } catch (err) {
    console.warn('Failed to parse saved state, resetting to defaults:', err);
    return createDefaultState();
  }
}

export function getState() {
  return state;
}

export function saveState() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Failed to persist state to localStorage:', err);
  }
}

export function getTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  if (next === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  const meta = document.getElementById('meta-theme-color');
  if (meta) {
    meta.setAttribute('content', next === 'dark' ? '#0F172A' : '#F6F7F9');
  }
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // ignore storage errors in restricted environments
  }
  return next;
}

export function recordAnswer(qid, selected, isCorrect) {
  const prev = state.history[qid] || { attempts: 0, correct: 0 };
  state.history[qid] = {
    attempts: prev.attempts + 1,
    correct: prev.correct + (isCorrect ? 1 : 0),
    lastAnswer: selected,
    lastCorrect: Boolean(isCorrect),
    updatedAt: Date.now()
  };

  if (!isCorrect) {
    addWrong(qid, false);
  }
  saveState();
}

export function addWrong(qid, persist = true) {
  const prev = state.wrongBook[qid];
  state.wrongBook[qid] = {
    wrongCount: (prev?.wrongCount || 0) + 1,
    lastWrongAt: Date.now()
  };
  if (persist) saveState();
}

export function removeWrong(qid) {
  if (state.wrongBook[qid]) {
    delete state.wrongBook[qid];
    saveState();
    return true;
  }
  return false;
}

export function isInWrongBook(qid) {
  return Boolean(state.wrongBook[qid]);
}

export function getWrongCount(qid) {
  return state.wrongBook[qid]?.wrongCount || 0;
}

export function toggleFavorite(qid) {
  const idx = state.favorites.indexOf(qid);
  let added = false;
  if (idx >= 0) {
    state.favorites.splice(idx, 1);
  } else {
    state.favorites.push(qid);
    added = true;
  }
  saveState();
  return added;
}

export function isFavorite(qid) {
  return state.favorites.includes(qid);
}

export function saveSeqProgress(moduleId, index, qid = null, selected = null) {
  state.seqProgress[moduleId] = index;
  if (qid && selected) {
    if (!state.seqAnswers[moduleId]) state.seqAnswers[moduleId] = {};
    state.seqAnswers[moduleId][qid] = selected;
  }
  saveState();
}

export function resetSeqProgress(moduleId) {
  delete state.seqProgress[moduleId];
  delete state.seqAnswers[moduleId];
  saveState();
}

export function saveExamRecord(examId, score, maxScore, durationSec) {
  const prev = state.examRecords[examId];
  const isNewBest = !prev || score > prev.bestScore;
  state.examRecords[examId] = {
    bestScore: prev ? Math.max(prev.bestScore, score) : score,
    maxScore,
    attempts: (prev?.attempts || 0) + 1,
    lastScore: score,
    lastDurationSec: durationSec,
    lastDate: Date.now()
  };
  saveState();
  return { isNewBest, record: state.examRecords[examId] };
}

export function updateSettings(partial) {
  state.settings = { ...state.settings, ...partial };
  saveState();
}

export function getOverallStats() {
  const entries = Object.values(state.history);
  const answeredCount = entries.length;
  let totalAttempts = 0;
  let totalCorrect = 0;
  for (const item of entries) {
    totalAttempts += item.attempts || 0;
    totalCorrect += item.correct || 0;
  }
  const accuracy = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;
  const wrongCount = Object.keys(state.wrongBook).length;
  return { answeredCount, accuracy, wrongCount };
}

export function exportBackupPayload() {
  return {
    app: 'z002-culture-quiz',
    version: 1,
    exportedAt: new Date().toISOString(),
    theme: getTheme(),
    data: state
  };
}

export function importBackupPayload(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('无效的备份 JSON 格式');
  }
  // Accept either wrapped payload { data: ... } or raw state object
  const incomingData = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (
    !incomingData.history &&
    !incomingData.wrongBook &&
    !incomingData.favorites &&
    !incomingData.examRecords &&
    !incomingData.seqProgress
  ) {
    throw new Error('备份文件中未检测到有效的学习记录字段');
  }
  state = normalizeState(incomingData);
  saveState();
  if (parsed.theme === 'dark' || parsed.theme === 'light') {
    setTheme(parsed.theme);
  }
  return state;
}

export function clearAllProgress() {
  const currentSettings = { ...state.settings };
  state = createDefaultState();
  state.settings = currentSettings;
  saveState();
}
