import { ICONS } from './icons.js';
import {
  ALL_MODULE_ID,
  REAL_EXAM_MODULE_ID,
  MODULES,
  MODULE_MAP,
  loadAllData,
  getDataStore,
  getModuleQuestions,
  getRealExamQuestions,
  getQuestionById,
  isRealExamQuestion,
  isRecentThreeYearsExamTag,
  shuffleArray
} from './data.js';
import {
  getState,
  getTheme,
  setTheme,
  recordAnswer,
  removeWrong,
  isInWrongBook,
  getWrongCount,
  toggleFavorite,
  isFavorite,
  saveSeqProgress,
  resetSeqProgress,
  saveExamRecord,
  updateSettings,
  getOverallStats,
  exportBackupPayload,
  importBackupPayload,
  clearAllProgress
} from './storage.js';

// ============================================================================
// App State
// ============================================================================
const appState = {
  tab: 'home', // 'home' | 'mock' | 'wrong' | 'bank'
  view: 'tab', // 'tab' | 'quiz' | 'exam' | 'examResult'
  returnTab: 'home',

  // Active Quiz Session (random / sequential / wrong / endless)
  quiz: null,

  // Active Mock Exam Session
  exam: null,
  examTimerId: null,

  // Keyboard Preselected Option ('A' | 'B' | 'C' | 'D' | null)
  preselectedOption: null,

  // Completed Exam Result
  examResult: null,
  examResultFilter: 'wrong', // 'wrong' | 'all'
  examResultExpanded: new Set(),

  // Wrong Book UI State
  wrongFilter: 'all',
  wrongExpanded: new Set(),

  // Question Bank UI State
  bankSearch: '',
  bankModule: 'all',
  bankOnlyRealExam: false,
  bankOnlyRecentExam: false,
  bankOnlyFav: false,
  bankExpandAll: false,
  bankExpanded: new Set()
};

const OPTION_KEYS = ['A', 'B', 'C', 'D'];
const KBD_HINT_TEXT = '↑↓滚动 · ←→/1-4选选项 · 回车/空格/连按数字确认与下一题';

const els = {
  shell: document.getElementById('app-shell'),
  main: document.getElementById('main-content'),
  sideNav: document.getElementById('side-nav'),
  sideWrongBadge: document.getElementById('side-wrong-badge'),
  sideThemeToggle: document.getElementById('side-theme-toggle'),
  sideThemeIcon: document.getElementById('side-theme-icon'),
  sideThemeLabel: document.getElementById('side-theme-label'),
  sideSettingsBtn: document.getElementById('side-settings-btn'),
  bottomNav: document.getElementById('bottom-nav'),
  navWrongBadge: document.getElementById('nav-wrong-badge'),
  modalRoot: document.getElementById('modal-root'),
  toastContainer: document.getElementById('toast-container')
};

// ============================================================================
// Utilities
// ============================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDuration(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.2s ease';
    setTimeout(() => toast.remove(), 220);
  }, 2100);
}

function stopExamTimer() {
  if (appState.examTimerId !== null) {
    clearInterval(appState.examTimerId);
    appState.examTimerId = null;
  }
}

function syncThemeUi() {
  const theme = getTheme();
  const isDark = theme === 'dark';

  if (els.sideThemeIcon) {
    els.sideThemeIcon.innerHTML = isDark ? ICONS.sun : ICONS.moon;
  }
  if (els.sideThemeLabel) {
    els.sideThemeLabel.textContent = isDark ? '日间模式' : '夜间模式';
  }
  if (els.sideThemeToggle) {
    els.sideThemeToggle.title = isDark ? '切换浅色模式' : '切换夜间模式';
  }

  const homeThemeBtn = document.getElementById('btn-theme-toggle');
  if (homeThemeBtn) {
    homeThemeBtn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
    homeThemeBtn.title = isDark ? '切换浅色模式' : '切换夜间模式';
  }

  const settingSwitch = document.getElementById('setting-dark-mode');
  if (settingSwitch) {
    settingSwitch.checked = isDark;
  }
}

function toggleThemeWithToast() {
  const next = setTheme(getTheme() === 'dark' ? 'light' : 'dark');
  syncThemeUi();
  showToast(next === 'dark' ? '已切换至夜间模式' : '已切换至日间模式');
}

function updateNavIconsAndBadge() {
  document.querySelectorAll('[data-nav-icon]').forEach((node) => {
    const key = node.getAttribute('data-nav-icon');
    if (ICONS[key]) node.innerHTML = ICONS[key];
  });

  const wrongCount = Object.keys(getState().wrongBook).length;
  const badgeText = wrongCount > 99 ? '99+' : String(wrongCount);

  [els.navWrongBadge, els.sideWrongBadge].forEach((badge) => {
    if (!badge) return;
    if (wrongCount > 0) {
      badge.textContent = badgeText;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  });

  document.querySelectorAll('.nav-item, .side-nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === appState.tab);
  });

  syncThemeUi();
}

function renderModuleOriginTag(q) {
  const mod = MODULE_MAP[q.module];
  if (!mod) return '';
  return `<span class="module-origin-tag" data-mod="${mod.id}">${ICONS[mod.id] || ''}<span>${escapeHtml(mod.tagName || mod.shortName)}</span></span>`;
}

function renderExamBadge(q) {
  if (isRealExamQuestion(q)) {
    const label = q.examTag || q.source || '历年真题';
    return `<span class="exam-badge is-real-exam">${ICONS.award}<span>${escapeHtml(label)}</span></span>`;
  }
  if (q.examTag) {
    return `<span class="exam-badge">${escapeHtml(q.examTag)}</span>`;
  }
  return '';
}

function getScopeMeta(scopeId) {
  if (scopeId === ALL_MODULE_ID) {
    return {
      id: ALL_MODULE_ID,
      name: '总题库 · 综合刷题',
      shortTitle: '总题库',
      unitText: '全库',
      isAll: true,
      isRealExam: false,
      questions: getModuleQuestions(ALL_MODULE_ID)
    };
  }
  if (scopeId === REAL_EXAM_MODULE_ID) {
    return {
      id: REAL_EXAM_MODULE_ID,
      name: '历年真题专项（仅刷真题）',
      shortTitle: '历年真题',
      unitText: '历年真题',
      isAll: false,
      isRealExam: true,
      questions: getRealExamQuestions()
    };
  }
  const mod = MODULE_MAP[scopeId];
  return {
    id: mod.id,
    name: mod.name,
    shortTitle: mod.name,
    unitText: '当前模块',
    isAll: false,
    isRealExam: false,
    questions: getModuleQuestions(scopeId)
  };
}

// ============================================================================
// Reusable Three-Tier Explanation HTML Renderer
// ============================================================================
function renderThreeTierExplanation(q, userAnswer = null) {
  const optRows = OPTION_KEYS.map((key) => {
    const isCorrect = key === q.answer;
    const isUserWrong = userAnswer && userAnswer === key && !isCorrect;
    const rowClass = isCorrect ? 'is-correct' : isUserWrong ? 'is-user-wrong' : '';
    const badgeContent = isCorrect ? `${key} ✓` : key;
    const expText = q.optionExplanations?.[key] || '暂无该项解析';
    const userTag = isUserWrong ? '<span class="exp-user-tag">[你的选择]</span>' : '';

    return `
      <div class="exp-opt-row ${rowClass}">
        <span class="exp-opt-badge">${badgeContent}</span>
        <div class="exp-opt-content">${userTag}${escapeHtml(expText)}</div>
      </div>
    `;
  }).join('');

  const sourceLabel = isRealExamQuestion(q)
    ? '真题出处与依据'
    : q.source === '习题册'
    ? '习题出处与依据'
    : '讲义原文依据';

  return `
    <div class="exp-section">
      <div class="exp-tier-label"><span class="exp-tier-dot"></span>核心结论</div>
      <div class="exp-summary-box">${escapeHtml(q.summary || '暂无核心结论')}</div>
    </div>

    <div class="exp-section">
      <div class="exp-tier-label"><span class="exp-tier-dot"></span>逐项精析</div>
      <div class="exp-options-list">${optRows}</div>
    </div>

    <div class="exp-section">
      <div class="exp-tier-label"><span class="exp-tier-dot"></span>${sourceLabel}</div>
      <div class="exp-source-box">${escapeHtml(q.sourceQuote || '暂无讲义原文摘录')}</div>
    </div>
  `;
}

// ============================================================================
// Modal & Bottom Sheet Controller
// ============================================================================
function openModal(html, { onBind } = {}) {
  els.modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-close="backdrop"></div>${html}`;
  els.modalRoot.classList.add('is-open');
  els.modalRoot.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';

  els.modalRoot.querySelectorAll('[data-modal-close]').forEach((el) => {
    el.addEventListener('click', closeModal);
  });

  if (typeof onBind === 'function') {
    onBind(els.modalRoot);
  }
}

function closeModal() {
  els.modalRoot.classList.remove('is-open');
  els.modalRoot.setAttribute('aria-hidden', 'true');
  els.modalRoot.innerHTML = '';
  document.body.style.overflow = '';
}

function openConfirmDialog({ title, desc, confirmText = '确认', cancelText = '取消', danger = false, onConfirm }) {
  openModal(
    `
    <div class="center-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <h3 class="dialog-title" id="dialog-title">${escapeHtml(title)}</h3>
      <p class="dialog-desc">${escapeHtml(desc)}</p>
      <div class="dialog-actions">
        <button type="button" class="btn btn-secondary" data-modal-close="cancel">${escapeHtml(cancelText)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger-soft' : 'btn-primary'}" id="dialog-confirm-btn">${escapeHtml(confirmText)}</button>
      </div>
    </div>
    `,
    {
      onBind(root) {
        root.querySelector('#dialog-confirm-btn').addEventListener('click', () => {
          closeModal();
          onConfirm();
        });
      }
    }
  );
}

// ============================================================================
// Master Render Dispatcher
// ============================================================================
function render() {
  const isFullscreen = appState.view !== 'tab';
  els.shell.classList.toggle('is-fullscreen', isFullscreen);
  updateNavIconsAndBadge();

  if (appState.view === 'quiz') {
    renderQuizView();
    return;
  }
  if (appState.view === 'exam') {
    renderExamView();
    return;
  }
  if (appState.view === 'examResult') {
    renderExamResultView();
    return;
  }

  switch (appState.tab) {
    case 'home':
      renderHomeView();
      break;
    case 'mock':
      renderMockListView();
      break;
    case 'wrong':
      renderWrongBookView();
      break;
    case 'bank':
      renderBankView();
      break;
    default:
      renderHomeView();
  }
}

function switchTab(tab) {
  stopExamTimer();
  appState.preselectedOption = null;
  appState.view = 'tab';
  appState.tab = tab;
  window.scrollTo({ top: 0, behavior: 'instant' });
  render();
}

function requestSwitchTab(tab) {
  if (appState.view === 'exam' && appState.exam) {
    openConfirmDialog({
      title: '退出本次模拟考试？',
      desc: '当前作答尚未交卷，离开后本次答题记录不会保存。',
      confirmText: '确认离开',
      danger: true,
      onConfirm() {
        stopExamTimer();
        appState.exam = null;
        switchTab(tab);
      }
    });
    return;
  }

  if (appState.view === 'quiz' && appState.quiz?.mode === 'endless' && appState.quiz.answeredCount > 0) {
    openEndlessSummaryModal(appState.quiz, tab);
    return;
  }

  switchTab(tab);
}

// ============================================================================
// VIEW 1: HOME
// ============================================================================
function renderHomeView() {
  const state = getState();
  const stats = getOverallStats();
  const theme = getTheme();
  const allQuestions = getDataStore().allQuestions;
  const totalBankCount = allQuestions.length;
  const totalPracticed = allQuestions.filter((q) => Boolean(state.history[q.id])).length;
  const totalPct = totalBankCount > 0 ? Math.round((totalPracticed / totalBankCount) * 100) : 0;
  const allSeqIdx = state.seqProgress[ALL_MODULE_ID];
  const allSeqHint =
    typeof allSeqIdx === 'number' && allSeqIdx > 0 && allSeqIdx < totalBankCount
      ? ` · 顺序至第 ${allSeqIdx + 1} 题`
      : '';

  const realExamQuestions = getRealExamQuestions();
  const realExamTotal = realExamQuestions.length;
  const realExamPracticed = realExamQuestions.filter((q) => Boolean(state.history[q.id])).length;
  const realExamPct = realExamTotal > 0 ? Math.round((realExamPracticed / realExamTotal) * 100) : 0;
  const realExamSeqIdx = state.seqProgress[REAL_EXAM_MODULE_ID];
  const realExamSeqHint =
    typeof realExamSeqIdx === 'number' && realExamSeqIdx > 0 && realExamSeqIdx < realExamTotal
      ? ` · 顺序至第 ${realExamSeqIdx + 1} 题`
      : '';

  const moduleCardsHtml = MODULES.map((mod) => {
    const qs = getModuleQuestions(mod.id);
    const total = qs.length;
    const practiced = qs.filter((q) => Boolean(state.history[q.id])).length;
    const pct = total > 0 ? Math.round((practiced / total) * 100) : 0;
    const seqIdx = state.seqProgress[mod.id];
    const seqHint =
      typeof seqIdx === 'number' && seqIdx > 0 && seqIdx < total ? ` · 顺序至第 ${seqIdx + 1} 题` : '';

    return `
      <button type="button" class="module-card" data-open-module="${mod.id}">
        <div class="module-icon-box">${ICONS[mod.id]}</div>
        <div class="module-body">
          <div class="module-top-row">
            <span class="module-num">${mod.code}</span>
            <span class="module-name">${escapeHtml(mod.name)}</span>
          </div>
          <div class="module-progress-row">
            <span>已刷 ${practiced} / ${total} 题${seqHint}</span>
            <span>${pct}%</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${pct === 100 && total > 0 ? 'is-complete' : ''}" style="width: ${pct}%"></div>
          </div>
        </div>
        <span class="module-chevron">${ICONS.chevronRight}</span>
      </button>
    `;
  }).join('');

  els.main.innerHTML = `
    <div class="tab-page tab-page-home">
      <header class="home-header">
        <div class="home-title-group">
          <div class="home-kicker">CHINESE CULTURE · STUDY DECK</div>
          <h1 class="home-title">Z002 中华文化刷题本</h1>
        </div>
        <div class="header-actions mobile-only-actions">
          <button type="button" class="icon-btn" id="btn-theme-toggle" aria-label="切换日间或夜间模式" title="${theme === 'dark' ? '切换浅色模式' : '切换夜间模式'}">
            ${theme === 'dark' ? ICONS.sun : ICONS.moon}
          </button>
          <button type="button" class="icon-btn" id="btn-settings" aria-label="设置与数据备份" title="设置与备份">
            ${ICONS.settings}
          </button>
        </div>
      </header>

      <section class="stats-grid" aria-label="学习数据概览">
        <div class="stat-capsule">
          <span class="stat-value is-primary">${stats.answeredCount}</span>
          <span class="stat-label">已刷题数</span>
        </div>
        <div class="stat-capsule">
          <span class="stat-value">${stats.accuracy === null ? '--' : stats.accuracy + '%'}</span>
          <span class="stat-label">正确率</span>
        </div>
        <button type="button" class="stat-capsule is-clickable" id="capsule-wrong-jump" aria-label="查看错题本">
          <span class="stat-value ${stats.wrongCount > 0 ? 'is-danger' : ''}">${stats.wrongCount}</span>
          <span class="stat-label">错题数</span>
        </button>
      </section>

      <section class="all-bank-section hero-cards-grid" aria-label="综合与历年真题专项刷题">
        <button type="button" class="hero-bank-card" id="btn-open-all-bank" data-open-module="${ALL_MODULE_ID}">
          <div class="hero-bank-top">
            <div class="hero-bank-icon">${ICONS.layers}</div>
            <div class="hero-bank-info">
              <div class="hero-bank-badges">
                <span class="hero-bank-pill">ALL · 综合演练</span>
                <span class="hero-bank-total">全库共 ${totalBankCount} 题</span>
              </div>
              <h2 class="hero-bank-title">总题库 · 综合刷题</h2>
              <p class="hero-bank-desc">自动汇总 5 大模块全部题目，支持随机抽题、无尽刷题与全库顺序刷题</p>
            </div>
            <span class="hero-bank-action" aria-hidden="true">
              <span class="hero-bank-action-text">开始刷题</span>
              ${ICONS.chevronRight}
            </span>
          </div>
          <div class="hero-bank-progress">
            <div class="hero-bank-progress-row">
              <span>全库综合进度：已刷 ${totalPracticed} / ${totalBankCount} 题${allSeqHint}</span>
              <span class="hero-bank-pct">${totalPct}%</span>
            </div>
            <div class="progress-track progress-track-hero">
              <div class="progress-fill ${totalPct === 100 && totalBankCount > 0 ? 'is-complete' : ''}" style="width: ${totalPct}%"></div>
            </div>
          </div>
        </button>

        <button type="button" class="hero-bank-card hero-real-exam-card" id="btn-open-real-exam" data-open-module="${REAL_EXAM_MODULE_ID}">
          <div class="hero-bank-top">
            <div class="hero-bank-icon">${ICONS.award}</div>
            <div class="hero-bank-info">
              <div class="hero-bank-badges">
                <span class="hero-bank-pill">2024–2026 真题</span>
                <span class="hero-bank-total">真题共 ${realExamTotal} 题</span>
              </div>
              <h2 class="hero-bank-title">历年真题专项（仅刷真题）</h2>
              <p class="hero-bank-desc">专攻 2024–2026 三年《中华文化》单选真题，支持顺序、随机与无尽刷题</p>
            </div>
            <span class="hero-bank-action" aria-hidden="true">
              <span class="hero-bank-action-text">刷真题</span>
              ${ICONS.chevronRight}
            </span>
          </div>
          <div class="hero-bank-progress">
            <div class="hero-bank-progress-row">
              <span>真题专项进度：已刷 ${realExamPracticed} / ${realExamTotal} 题${realExamSeqHint}</span>
              <span class="hero-bank-pct">${realExamPct}%</span>
            </div>
            <div class="progress-track progress-track-hero">
              <div class="progress-fill ${realExamPct === 100 && realExamTotal > 0 ? 'is-complete' : ''}" style="width: ${realExamPct}%"></div>
            </div>
          </div>
        </button>
      </section>

      <div class="section-header">
        <h2 class="section-title">五大知识模块</h2>
        <span class="section-meta">题库共 ${totalBankCount} 题</span>
      </div>

      <section class="module-list" aria-label="学习模块列表">
        ${moduleCardsHtml}
      </section>
    </div>
  `;

  document.getElementById('btn-theme-toggle')?.addEventListener('click', toggleThemeWithToast);
  document.getElementById('btn-settings')?.addEventListener('click', openSettingsModal);

  document.getElementById('capsule-wrong-jump').addEventListener('click', () => {
    switchTab('wrong');
  });

  els.main.querySelectorAll('[data-open-module]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openModuleModeSheet(btn.dataset.openModule);
    });
  });
}

// ============================================================================
// MODAL: MODULE / TOTAL BANK LEARNING MODE SHEET
// ============================================================================
function openModuleModeSheet(moduleId) {
  const scope = getScopeMeta(moduleId);
  const qs = scope.questions;
  const total = qs.length;
  const state = getState();
  const savedIdx = state.seqProgress[moduleId] || 0;
  const savedSeqAnswers = state.seqAnswers[moduleId] || {};
  const savedAnsweredCount = Object.keys(savedSeqAnswers).length;
  const hasSeqProgress = savedIdx > 0 || savedAnsweredCount > 0;
  const defaultQty = total >= 20 ? 20 : total;

  openModal(
    `
    <div class="bottom-sheet mode-sheet" role="dialog" aria-modal="true" aria-labelledby="mode-sheet-title">
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-header">
        <h2 class="sheet-title" id="mode-sheet-title">选择学习模式 · ${escapeHtml(scope.name)}</h2>
        <button type="button" class="sheet-close-btn" data-modal-close="x" aria-label="关闭">${ICONS.close}</button>
      </div>

      <div class="mode-option-card">
        <h3 class="mode-option-title">随机复习 / 无尽刷题</h3>
        <p class="mode-option-desc">${scope.unitText}共 <strong>${total}</strong> 题，可指定题数随机抽题，或开启无尽模式持续连刷。</p>

        <div class="qty-pills" role="group" aria-label="快捷题量与无尽模式选择">
          <button type="button" class="qty-pill ${defaultQty === 10 ? 'active' : ''}" data-qty="10">10 题</button>
          <button type="button" class="qty-pill ${defaultQty === 20 ? 'active' : ''}" data-qty="20">20 题</button>
          <button type="button" class="qty-pill ${defaultQty === 30 ? 'active' : ''}" data-qty="30">30 题</button>
          <button type="button" class="qty-pill qty-pill-endless" data-qty="endless">${ICONS.infinity}<span>无尽刷题</span></button>
        </div>

        <div class="qty-input-row">
          <input
            type="number"
            inputmode="numeric"
            min="1"
            max="${Math.max(total, 30)}"
            value="${defaultQty}"
            class="qty-input"
            id="random-qty-input"
            aria-label="自定义随机复习题数"
            placeholder="自定义题数"
          />
          <button type="button" class="btn btn-primary" id="btn-start-random">开始随机复习</button>
        </div>
        <div class="qty-hint" id="random-qty-hint"></div>
      </div>

      <div class="mode-option-card">
        <h3 class="mode-option-title">顺序刷全部题目</h3>
        <p class="mode-option-desc">
          ${scope.isRealExam ? '按 2026→2025→2024 年份与原卷题号顺序逐题作答，自动记住上次刷到的题号，支持答题卡快速跳转。' : '按题库顺序逐题作答，自动记住上次刷到的题号，支持答题卡按题号快速跳转。'}
          ${hasSeqProgress ? `<br/><strong>上次进度：第 ${Math.min(savedIdx + 1, total)} / ${total} 题（本轮已答 ${savedAnsweredCount} 题）</strong>` : ''}
        </p>
        <div class="${hasSeqProgress ? 'action-row-2' : ''}">
          <button type="button" class="btn btn-secondary btn-block" id="btn-start-seq">
            ${hasSeqProgress ? `继续刷题（第 ${Math.min(savedIdx + 1, total)} 题）` : '开始顺序刷题'}
          </button>
          ${hasSeqProgress ? '<button type="button" class="btn btn-outline btn-block" id="btn-reset-seq">从头开始</button>' : ''}
        </div>
      </div>
    </div>
    `,
    {
      onBind(root) {
        const input = root.querySelector('#random-qty-input');
        const hint = root.querySelector('#random-qty-hint');
        const startBtn = root.querySelector('#btn-start-random');
        const pills = root.querySelectorAll('.qty-pill');
        let isEndlessSelected = false;

        function syncQtyUi() {
          if (isEndlessSelected) {
            pills.forEach((p) => p.classList.toggle('active', p.dataset.qty === 'endless'));
            input.classList.add('is-muted');
            startBtn.innerHTML = `${ICONS.infinity} 开始无尽刷题`;
            hint.textContent = '洗牌队列防短时间重复：刷完一轮自动重新洗牌无缝续刷，右上角可随时「结束本轮」查看战绩。';
            return;
          }

          input.classList.remove('is-muted');
          startBtn.textContent = '开始随机复习';
          const val = parseInt(input.value, 10);
          pills.forEach((p) => p.classList.toggle('active', p.dataset.qty !== 'endless' && parseInt(p.dataset.qty, 10) === val));
          if (!Number.isFinite(val) || val < 1) {
            hint.textContent = '请输入至少 1 道题目，或点击上方「无尽刷题」。';
          } else if (val > total) {
            hint.textContent = `${scope.unitText}共 ${total} 题，将自动抽取全部 ${total} 题进行随机复习。`;
          } else {
            hint.textContent = `将从${scope.unitText}随机抽取 ${val} 题。`;
          }
        }

        pills.forEach((pill) => {
          pill.addEventListener('click', () => {
            if (pill.dataset.qty === 'endless') {
              isEndlessSelected = true;
            } else {
              isEndlessSelected = false;
              input.value = pill.dataset.qty;
            }
            syncQtyUi();
          });
        });

        input.addEventListener('focus', () => {
          if (isEndlessSelected) {
            isEndlessSelected = false;
            syncQtyUi();
          }
        });

        input.addEventListener('input', () => {
          isEndlessSelected = false;
          syncQtyUi();
        });

        syncQtyUi();

        startBtn.addEventListener('click', () => {
          closeModal();
          if (isEndlessSelected) {
            startEndlessSession({
              moduleId,
              title: `${scope.shortTitle} · 无尽刷题`,
              pool: qs,
              returnTab: 'home'
            });
            return;
          }
          const requested = parseInt(input.value, 10);
          const count = Math.min(total, Math.max(1, Number.isFinite(requested) ? requested : defaultQty));
          const picked = shuffleArray(qs).slice(0, count);
          startQuizSession({
            mode: 'random',
            moduleId,
            title: `${scope.shortTitle} · 随机复习`,
            questions: picked,
            returnTab: 'home'
          });
        });

        root.querySelector('#btn-start-seq').addEventListener('click', () => {
          closeModal();
          startQuizSession({
            mode: 'sequential',
            moduleId,
            title: `${scope.shortTitle} · 顺序刷题`,
            questions: qs.slice(),
            initialIndex: Math.min(savedIdx, Math.max(0, total - 1)),
            initialAnswers: { ...savedSeqAnswers },
            returnTab: 'home'
          });
        });

        const resetBtn = root.querySelector('#btn-reset-seq');
        if (resetBtn) {
          resetBtn.addEventListener('click', () => {
            resetSeqProgress(moduleId);
            closeModal();
            startQuizSession({
              mode: 'sequential',
              moduleId,
              title: `${scope.shortTitle} · 顺序刷题`,
              questions: qs.slice(),
              initialIndex: 0,
              initialAnswers: {},
              returnTab: 'home'
            });
          });
        }
      }
    }
  );
}

// ============================================================================
// MODAL: SETTINGS & BACKUP JSON
// ============================================================================
function openSettingsModal() {
  const state = getState();
  const theme = getTheme();

  openModal(
    `
    <div class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-header">
        <h2 class="sheet-title" id="settings-title">设置与数据备份</h2>
        <button type="button" class="sheet-close-btn" data-modal-close="x" aria-label="关闭">${ICONS.close}</button>
      </div>

      <div class="settings-group">
        <div class="settings-group-title">偏好设置</div>
        <div class="settings-row">
          <div class="settings-row-info">
            <div class="settings-row-title">夜间模式</div>
            <div class="settings-row-desc">深岩灰低眩光主题，适合睡前刷题</div>
          </div>
          <input type="checkbox" class="switch-input" id="setting-dark-mode" ${theme === 'dark' ? 'checked' : ''} aria-label="夜间模式开关" />
        </div>
        <div class="settings-row">
          <div class="settings-row-info">
            <div class="settings-row-title">错题答对自动移出</div>
            <div class="settings-row-desc">重刷错题并答对时，自动将其移出错题本</div>
          </div>
          <input type="checkbox" class="switch-input" id="setting-auto-remove" ${state.settings.autoRemoveWrongOnCorrect ? 'checked' : ''} aria-label="错题答对自动移出开关" />
        </div>
      </div>

      <div class="settings-group">
        <div class="settings-group-title">导出 / 导入备份 JSON</div>
        <div class="action-row-2">
          <button type="button" class="btn btn-primary btn-sm" id="btn-export-json">${ICONS.download} 导出备份</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-import-file">${ICONS.upload} 选择文件导入</button>
        </div>
        <input type="file" id="import-json-file-input" accept=".json,application/json" class="hidden" />
        <textarea class="json-textarea" id="import-json-textarea" placeholder="或直接在此粘贴备份 JSON 文本后点击下方“导入粘贴的 JSON”"></textarea>
        <button type="button" class="btn btn-outline btn-sm btn-block mt-8" id="btn-import-text">导入粘贴的 JSON</button>
      </div>

      <div class="settings-group">
        <div class="settings-group-title">数据管理</div>
        <button type="button" class="btn btn-danger-soft btn-sm btn-block" id="btn-clear-all">${ICONS.trash} 清空全部学习记录</button>
      </div>
    </div>
    `,
    {
      onBind(root) {
        root.querySelector('#setting-dark-mode').addEventListener('change', (e) => {
          setTheme(e.target.checked ? 'dark' : 'light');
          syncThemeUi();
        });

        root.querySelector('#setting-auto-remove').addEventListener('change', (e) => {
          updateSettings({ autoRemoveWrongOnCorrect: e.target.checked });
          showToast(e.target.checked ? '已开启答对自动移出错题' : '已关闭答对自动移出错题');
        });

        root.querySelector('#btn-export-json').addEventListener('click', () => {
          const payload = exportBackupPayload();
          const jsonStr = JSON.stringify(payload, null, 2);
          const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const now = new Date();
          const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
          const a = document.createElement('a');
          a.href = url;
          a.download = `z002-culture-backup-${stamp}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          root.querySelector('#import-json-textarea').value = jsonStr;
          showToast('备份 JSON 已下载并填充至文本框');
        });

        const fileInput = root.querySelector('#import-json-file-input');
        root.querySelector('#btn-import-file').addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => {
          const file = fileInput.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              importBackupPayload(String(reader.result || ''));
              closeModal();
              showToast('备份导入成功');
              render();
            } catch (err) {
              showToast(`导入失败：${err.message}`);
            }
          };
          reader.readAsText(file, 'utf-8');
        });

        root.querySelector('#btn-import-text').addEventListener('click', () => {
          const text = root.querySelector('#import-json-textarea').value.trim();
          if (!text) {
            showToast('请先粘贴有效的备份 JSON 内容');
            return;
          }
          try {
            importBackupPayload(text);
            closeModal();
            showToast('备份导入成功');
            render();
          } catch (err) {
            showToast(`导入失败：${err.message}`);
          }
        });

        root.querySelector('#btn-clear-all').addEventListener('click', () => {
          closeModal();
          openConfirmDialog({
            title: '清空全部学习记录？',
            desc: '此操作将清除所有刷题进度、错题本、收藏和模考成绩，建议先导出 JSON 备份。',
            confirmText: '确认清空',
            danger: true,
            onConfirm() {
              clearAllProgress();
              showToast('学习记录已清空');
              render();
            }
          });
        });
      }
    }
  );
}

// ============================================================================
// VIEW 2: PRACTICE / QUIZ ENGINE (RANDOM / SEQUENTIAL / WRONG / ENDLESS)
// ============================================================================
function refillShuffleBag(pool, lastQuestionId = null) {
  const bag = shuffleArray(pool);
  if (bag.length > 1 && lastQuestionId && bag[bag.length - 1].id === lastQuestionId) {
    const swapIdx = Math.floor(Math.random() * (bag.length - 1));
    [bag[bag.length - 1], bag[swapIdx]] = [bag[swapIdx], bag[bag.length - 1]];
  }
  return bag;
}

function startQuizSession({
  mode,
  moduleId = null,
  title,
  questions,
  initialIndex = 0,
  initialAnswers = {},
  returnTab = 'home'
}) {
  if (!questions || questions.length === 0) {
    showToast('当前没有可练习的题目');
    return;
  }
  stopExamTimer();
  appState.preselectedOption = null;
  appState.returnTab = returnTab;
  appState.view = 'quiz';
  appState.quiz = {
    mode, // 'random' | 'sequential' | 'wrong'
    moduleId,
    showModuleTag: moduleId === ALL_MODULE_ID || moduleId === REAL_EXAM_MODULE_ID || mode === 'wrong',
    title,
    questions,
    index: Math.max(0, Math.min(initialIndex, questions.length - 1)),
    answers: { ...initialAnswers }, // { [qid]: 'A'|'B'|'C'|'D' }
    removedIds: new Set(), // wrong questions removed during this session
    autoRemovedIds: new Set(),
    completed: false
  };
  window.scrollTo({ top: 0, behavior: 'instant' });
  render();
}

function startEndlessSession({ moduleId = null, title, pool, returnTab = 'home' }) {
  if (!pool || pool.length === 0) {
    showToast('当前没有可练习的题目');
    return;
  }
  stopExamTimer();
  appState.preselectedOption = null;
  const bag = refillShuffleBag(pool, null);
  const firstQ = bag.pop();

  appState.returnTab = returnTab;
  appState.view = 'quiz';
  appState.quiz = {
    mode: 'endless',
    moduleId,
    showModuleTag: moduleId === ALL_MODULE_ID || moduleId === REAL_EXAM_MODULE_ID,
    title,
    pool: pool.slice(),
    bag,
    round: 1,
    items: [
      {
        q: firstQ,
        answer: null,
        isCorrect: null,
        autoRemoved: false,
        manuallyRemoved: false
      }
    ],
    index: 0,
    answeredCount: 0,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    maxStreak: 0,
    newWrongIds: new Set(),
    sessionWrongMap: new Map(),
    completed: false
  };
  window.scrollTo({ top: 0, behavior: 'instant' });
  render();
}

function selectQuizOption(choice) {
  const session = appState.quiz;
  if (!session || session.completed || !OPTION_KEYS.includes(choice)) return;

  if (session.mode === 'endless') {
    const item = session.items[session.index];
    if (!item || item.answer) return;
    appState.preselectedOption = null;
    const q = item.q;
    const right = choice === q.answer;
    const wasInWrong = isInWrongBook(q.id);

    item.answer = choice;
    item.isCorrect = right;
    session.answeredCount += 1;

    if (right) {
      session.correctCount += 1;
      session.streak += 1;
      if (session.streak > session.maxStreak) session.maxStreak = session.streak;
    } else {
      session.wrongCount += 1;
      session.streak = 0;
      if (!wasInWrong) {
        session.newWrongIds.add(q.id);
      }
      session.sessionWrongMap.set(q.id, q);
    }

    recordAnswer(q.id, choice, right);

    if (right && wasInWrong && getState().settings.autoRemoveWrongOnCorrect) {
      removeWrong(q.id);
      item.autoRemoved = true;
      showToast('答对已自动移出错题本');
    }

    document.activeElement?.blur?.();
    updateNavIconsAndBadge();
    renderQuizView();
    return;
  }

  const q = session.questions[session.index];
  if (!q || session.answers[q.id]) return;
  appState.preselectedOption = null;

  const right = choice === q.answer;
  const wasInWrong = isInWrongBook(q.id);

  session.answers[q.id] = choice;
  recordAnswer(q.id, choice, right);

  if (session.mode === 'sequential' && session.moduleId) {
    saveSeqProgress(session.moduleId, session.index, q.id, choice);
  }

  if (right && wasInWrong && getState().settings.autoRemoveWrongOnCorrect) {
    removeWrong(q.id);
    session.autoRemovedIds.add(q.id);
    session.removedIds.add(q.id);
    showToast('答对已自动移出错题本');
  }

  document.activeElement?.blur?.();
  updateNavIconsAndBadge();
  renderQuizView();
}

function goQuizPrev() {
  const session = appState.quiz;
  if (!session || session.completed || session.index <= 0) return;

  appState.preselectedOption = null;
  session.index -= 1;
  if (session.mode === 'sequential' && session.moduleId) {
    saveSeqProgress(session.moduleId, session.index);
  }
  document.activeElement?.blur?.();
  window.scrollTo({ top: 0, behavior: 'instant' });
  renderQuizView();
}

function goQuizNext() {
  const session = appState.quiz;
  if (!session || session.completed) return;

  appState.preselectedOption = null;
  document.activeElement?.blur?.();

  if (session.mode === 'endless') {
    if (session.index < session.items.length - 1) {
      session.index += 1;
    } else {
      if (session.bag.length === 0) {
        const lastQ = session.items[session.items.length - 1]?.q;
        session.bag = refillShuffleBag(session.pool, lastQ?.id || null);
        session.round += 1;
        showToast(`已完成第 ${session.round - 1} 轮全部题池，已自动重新洗牌`);
      }
      const nextQ = session.bag.pop();
      session.items.push({
        q: nextQ,
        answer: null,
        isCorrect: null,
        autoRemoved: false,
        manuallyRemoved: false
      });
      session.index = session.items.length - 1;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderQuizView();
    return;
  }

  const total = session.questions.length;
  if (session.index < total - 1) {
    session.index += 1;
    if (session.mode === 'sequential' && session.moduleId) {
      saveSeqProgress(session.moduleId, session.index);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderQuizView();
  } else {
    session.completed = true;
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderQuizView();
  }
}

function openEndlessSummaryModal(session, targetTab = 'home') {
  const answered = session.answeredCount;
  const accuracy = answered > 0 ? `${Math.round((session.correctCount / answered) * 100)}%` : '--';
  const newWrongCount = session.newWrongIds.size;
  const detailLine =
    answered > 0
      ? `答对 ${session.correctCount} 题 · 答错 ${session.wrongCount} 题 · 最高连对 ${session.maxStreak}${
          session.wrongCount > newWrongCount ? `（含 ${session.wrongCount - newWrongCount} 题原有错题）` : ''
        }`
      : '本轮尚未作答，可随时返回重新开启挑战。';

  openModal(
    `
    <div class="center-dialog endless-summary-dialog" role="dialog" aria-modal="true" aria-labelledby="endless-summary-title">
      <div class="endless-summary-icon">${ICONS.check}</div>
      <h3 class="dialog-title text-center" id="endless-summary-title">本轮无尽刷题小结</h3>
      <p class="endless-summary-sub">${escapeHtml(session.title)} · 第 ${session.round} 轮</p>

      <div class="endless-summary-stats">
        <div class="endless-stat-box">
          <span class="endless-stat-num text-primary">${answered}</span>
          <span class="endless-stat-lbl">本轮刷题</span>
        </div>
        <div class="endless-stat-box">
          <span class="endless-stat-num text-correct">${accuracy}</span>
          <span class="endless-stat-lbl">正确率</span>
        </div>
        <div class="endless-stat-box">
          <span class="endless-stat-num ${newWrongCount > 0 ? 'text-wrong' : ''}">${newWrongCount}</span>
          <span class="endless-stat-lbl">新增错题</span>
        </div>
      </div>

      <p class="endless-summary-detail">${escapeHtml(detailLine)}</p>

      <div class="dialog-actions">
        <button type="button" class="btn btn-secondary" data-modal-close="continue">继续刷题</button>
        <button type="button" class="btn btn-primary" id="btn-endless-confirm-exit">返回主页</button>
      </div>
    </div>
    `,
    {
      onBind(root) {
        root.querySelector('#btn-endless-confirm-exit').addEventListener('click', () => {
          closeModal();
          appState.quiz = null;
          switchTab(targetTab);
        });
      }
    }
  );
}

function renderAnswerSheetPanelHtml({ questions, currentIndex, answers, graded, showSubmit = false }) {
  const cellsHtml = questions
    .map((q, idx) => {
      const userAns = answers[q.id];
      let cls = '';
      if (idx === currentIndex) cls += ' is-current';
      if (userAns) {
        if (graded) {
          cls += userAns === q.answer ? ' is-correct' : ' is-wrong';
        } else {
          cls += ' is-answered';
        }
      }
      return `<button type="button" class="answer-cell ${cls}" data-panel-jump-idx="${idx}">${idx + 1}</button>`;
    })
    .join('');

  const legendHtml = graded
    ? `
      <span class="legend-item"><span class="legend-dot is-correct"></span>答对</span>
      <span class="legend-item"><span class="legend-dot is-wrong"></span>答错</span>
      <span class="legend-item"><span class="legend-dot"></span>未答</span>
      <span class="legend-item"><span class="legend-dot is-current"></span>当前</span>
    `
    : `
      <span class="legend-item"><span class="legend-dot is-answered"></span>已答</span>
      <span class="legend-item"><span class="legend-dot"></span>未答</span>
      <span class="legend-item"><span class="legend-dot is-current"></span>当前</span>
    `;

  const answeredCount = Object.keys(answers).length;

  return `
    <aside class="card answer-sheet-panel" aria-label="答题卡面板">
      <div class="panel-sheet-header">
        <span class="panel-sheet-title">答题卡</span>
        <span class="panel-sheet-count">已答 ${answeredCount} / ${questions.length}</span>
      </div>
      <div class="sheet-legend">${legendHtml}</div>
      <div class="answer-sheet-scroll">
        <div class="answer-grid answer-grid-panel">${cellsHtml}</div>
      </div>
      ${showSubmit ? '<button type="button" class="btn btn-primary btn-block mt-12" id="panel-submit-exam-btn">交卷并查看成绩</button>' : ''}
      <div class="kbd-hint-panel">
        ${ICONS.keyboard}
        <span>${KBD_HINT_TEXT}</span>
      </div>
    </aside>
  `;
}

function scrollActiveCellInside(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  const activeCell = container.querySelector('.answer-cell.is-current');
  if (!activeCell) return;
  const cTop = container.scrollTop;
  const cBottom = cTop + container.clientHeight;
  const elTop = activeCell.offsetTop;
  const elBottom = elTop + activeCell.offsetHeight;
  if (elTop < cTop + 8) {
    container.scrollTop = Math.max(0, elTop - 12);
  } else if (elBottom > cBottom - 8) {
    container.scrollTop = elBottom - container.clientHeight + 12;
  }
}

function scrollActivePanelCellIntoView() {
  scrollActiveCellInside('.answer-sheet-scroll');
}

function renderQuizView() {
  const session = appState.quiz;
  if (!session) {
    switchTab(appState.returnTab);
    return;
  }

  if (session.completed) {
    renderQuizSummaryView(session);
    return;
  }

  const isEndless = session.mode === 'endless';
  const idx = session.index;
  const currentItem = isEndless ? session.items[idx] : null;
  const q = isEndless ? currentItem.q : session.questions[idx];
  const total = isEndless ? null : session.questions.length;
  const selected = isEndless ? currentItem.answer : session.answers[q.id] || null;
  const isAnswered = Boolean(selected);
  const isCorrect = isAnswered && selected === q.answer;
  const fav = isFavorite(q.id);
  const inWrong = isInWrongBook(q.id);
  const wrongCnt = getWrongCount(q.id);
  const progressPct = isEndless ? 0 : Math.round(((idx + 1) / total) * 100);

  const optionsHtml = OPTION_KEYS.map((key) => {
    let cls = '';
    let statusIcon = '';
    if (isAnswered) {
      if (key === q.answer) {
        cls = 'is-correct';
        statusIcon = '✓';
      } else if (key === selected) {
        cls = 'is-wrong';
        statusIcon = '✕';
      } else {
        cls = 'is-dimmed';
      }
    } else if (key === appState.preselectedOption) {
      cls = 'is-preselected';
    }
    return `
      <button type="button" class="option-btn ${cls}" data-option="${key}" ${isAnswered ? 'disabled' : ''}>
        <span class="option-letter">${key}</span>
        <span class="option-text">${escapeHtml(q.options[key])}</span>
        ${!isAnswered ? '<span class="option-preselect-badge" aria-hidden="true">已预选</span>' : ''}
        ${statusIcon ? `<span class="option-status-icon" aria-hidden="true">${statusIcon}</span>` : ''}
      </button>
    `;
  }).join('');

  let feedbackHtml = '';
  if (isAnswered) {
    let wrongActionHtml = '';
    const autoRemoved = isEndless ? currentItem.autoRemoved : session.autoRemovedIds.has(q.id);
    const manuallyRemoved = isEndless ? currentItem.manuallyRemoved : session.removedIds.has(q.id);

    if (isCorrect) {
      if (autoRemoved) {
        wrongActionHtml = '<span class="btn btn-success-soft btn-sm">✓ 已自动移出错题本</span>';
      } else if (manuallyRemoved) {
        wrongActionHtml = '<span class="btn btn-success-soft btn-sm">✓ 已移出错题本</span>';
      } else if (inWrong) {
        wrongActionHtml = '<button type="button" class="btn btn-success-soft btn-sm" id="btn-remove-wrong-inline">移出错题本</button>';
      }
    } else if (inWrong) {
      wrongActionHtml = `<span style="font-size:12px;opacity:.9;">已收录至错题本</span>`;
    }

    feedbackHtml = `
      <div class="feedback-banner ${isCorrect ? 'is-correct' : 'is-wrong'}">
        <div class="feedback-left">
          <span>${isCorrect ? '✓ 回答正确' : `✕ 回答错误 · 正确答案：${q.answer}`}</span>
        </div>
        ${wrongActionHtml}
      </div>
    `;
  }

  const explanationHtml = isAnswered
    ? `
      <section class="card explanation-card" aria-label="题目解析">
        <div class="exp-header">
          <span class="exp-header-title">题目解析</span>
          <span class="qid-tag">正确答案 ${q.answer}</span>
        </div>
        ${renderThreeTierExplanation(q, selected)}
      </section>
    `
    : '';

  const isLast = !isEndless && idx === total - 1;
  const endlessAccuracyText =
    isEndless && session.answeredCount > 0
      ? `${Math.round((session.correctCount / session.answeredCount) * 100)}%`
      : '--';

  const topbarHtml = isEndless
    ? `
      <header class="quiz-topbar is-endless">
        <div class="quiz-topbar-inner">
          <div class="quiz-topbar-left">
            <button type="button" class="icon-btn" id="btn-quiz-back" aria-label="返回">${ICONS.back}</button>
            <div class="quiz-mode-meta">
              <div class="quiz-mode-title">${escapeHtml(session.title)}</div>
              <div class="quiz-progress-text">洗牌防重队列 · 第 ${session.round} 轮</div>
            </div>
          </div>
          <div class="quiz-topbar-right">
            <button type="button" class="icon-btn ${fav ? 'is-active' : ''}" id="btn-quiz-fav" aria-label="${fav ? '取消收藏' : '收藏本题'}" title="${fav ? '取消收藏' : '收藏'}">
              ${fav ? ICONS.starFilled : ICONS.star}
            </button>
            <button type="button" class="btn btn-danger-soft btn-sm" id="btn-endless-finish">结束本轮</button>
          </div>
        </div>
        <div class="endless-subbar" aria-live="polite">
          <div class="endless-stats-line">
            <span class="endless-mode-pill">${ICONS.infinity}<span>无尽模式</span></span>
            <span class="endless-sep">·</span>
            <span>本轮已刷 <strong>${session.answeredCount}</strong> 题</span>
            <span class="endless-sep">·</span>
            <span>正确率 <strong>${endlessAccuracyText}</strong></span>
          </div>
          <span class="endless-streak-pill ${session.streak >= 2 ? 'is-hot' : ''}">
            ${ICONS.flame}
            <span>连对 ${session.streak}</span>
          </span>
        </div>
      </header>
    `
    : `
      <header class="quiz-topbar has-desktop-sheet-panel">
        <div class="quiz-topbar-inner">
          <div class="quiz-topbar-left">
            <button type="button" class="icon-btn" id="btn-quiz-back" aria-label="返回">${ICONS.back}</button>
            <div class="quiz-mode-meta">
              <div class="quiz-mode-title">${escapeHtml(session.title)}</div>
              <div class="quiz-progress-text">第 ${idx + 1} / ${total} 题</div>
            </div>
          </div>
          <div class="quiz-topbar-right">
            <button type="button" class="icon-btn btn-sheet-trigger" id="btn-quiz-sheet" aria-label="打开答题卡" title="答题卡">${ICONS.grid}</button>
            <button type="button" class="icon-btn ${fav ? 'is-active' : ''}" id="btn-quiz-fav" aria-label="${fav ? '取消收藏' : '收藏本题'}" title="${fav ? '取消收藏' : '收藏'}">
              ${fav ? ICONS.starFilled : ICONS.star}
            </button>
          </div>
        </div>
        <div class="quiz-progress-bar">
          <div class="quiz-progress-bar-fill" style="width: ${progressPct}%"></div>
        </div>
      </header>
    `;

  const sidePanelHtml = isEndless
    ? ''
    : renderAnswerSheetPanelHtml({
        questions: session.questions,
        currentIndex: session.index,
        answers: session.answers,
        graded: true,
        showSubmit: false
      });

  const quizKbdBarHtml = `
    <div class="kbd-hint-bar ${isEndless ? '' : 'hide-when-panel-visible'}">
      ${ICONS.keyboard}
      <span>${KBD_HINT_TEXT}</span>
    </div>
  `;

  els.main.innerHTML = `
    ${topbarHtml}

    <div class="quiz-workspace">
      <div class="quiz-layout ${isEndless ? '' : 'has-aside'}">
        <div class="quiz-body quiz-main-col">
          <article class="card question-card">
            <div class="question-meta-row">
              ${session.showModuleTag ? renderModuleOriginTag(q) : ''}
              <span class="qid-tag">${escapeHtml(q.id)}</span>
              <span class="subtopic-tag">${escapeHtml(q.subtopic)}</span>
              ${renderExamBadge(q)}
              ${wrongCnt > 0 ? `<span class="wrong-count-badge">错 ${wrongCnt} 次</span>` : ''}
            </div>

            <h2 class="question-stem">${escapeHtml(q.question)}</h2>

            <div class="options-list" role="group" aria-label="题目选项">
              ${optionsHtml}
            </div>

            ${feedbackHtml}
          </article>

          ${explanationHtml}
          ${quizKbdBarHtml}
        </div>

        ${sidePanelHtml}
      </div>
    </div>

    <div class="quiz-bottom-bar">
      <div class="quiz-bottom-bar-inner">
        <button type="button" class="btn btn-secondary" id="btn-quiz-prev" ${idx === 0 ? 'disabled' : ''}>上一题</button>
        <button type="button" class="btn btn-primary" id="btn-quiz-next">${isLast ? '完成本次练习' : '下一题'}</button>
      </div>
    </div>
  `;

  document.getElementById('btn-quiz-back').addEventListener('click', () => {
    if (isEndless && session.answeredCount > 0) {
      openEndlessSummaryModal(session, appState.returnTab);
    } else {
      appState.quiz = null;
      switchTab(appState.returnTab);
    }
  });

  document.getElementById('btn-endless-finish')?.addEventListener('click', () => {
    openEndlessSummaryModal(session, 'home');
  });

  document.getElementById('btn-quiz-sheet')?.addEventListener('click', () => {
    openAnswerSheetModal({
      questions: session.questions,
      currentIndex: session.index,
      answers: session.answers,
      graded: true,
      onJump(targetIdx) {
        appState.preselectedOption = null;
        session.index = targetIdx;
        if (session.mode === 'sequential' && session.moduleId) {
          saveSeqProgress(session.moduleId, targetIdx);
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderQuizView();
      }
    });
  });

  els.main.querySelectorAll('[data-panel-jump-idx]').forEach((cell) => {
    cell.addEventListener('click', () => {
      const targetIdx = parseInt(cell.dataset.panelJumpIdx, 10);
      appState.preselectedOption = null;
      session.index = targetIdx;
      if (session.mode === 'sequential' && session.moduleId) {
        saveSeqProgress(session.moduleId, targetIdx);
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      renderQuizView();
    });
  });

  document.getElementById('btn-quiz-fav').addEventListener('click', () => {
    const added = toggleFavorite(q.id);
    showToast(added ? '已收藏本题' : '已取消收藏');
    renderQuizView();
  });

  els.main.querySelectorAll('.option-btn:not(:disabled)').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectQuizOption(btn.dataset.option);
    });
  });

  const removeWrongBtn = document.getElementById('btn-remove-wrong-inline');
  if (removeWrongBtn) {
    removeWrongBtn.addEventListener('click', () => {
      removeWrong(q.id);
      if (isEndless) {
        currentItem.manuallyRemoved = true;
      } else {
        session.removedIds.add(q.id);
      }
      updateNavIconsAndBadge();
      showToast('已移出错题本');
      renderQuizView();
    });
  }

  document.getElementById('btn-quiz-prev').addEventListener('click', goQuizPrev);
  document.getElementById('btn-quiz-next').addEventListener('click', goQuizNext);

  if (!isEndless) {
    scrollActivePanelCellIntoView();
  }
}

function renderQuizSummaryView(session) {
  const total = session.questions.length;
  let answered = 0;
  let correct = 0;
  const wrongList = [];

  for (const q of session.questions) {
    const ans = session.answers[q.id];
    if (ans) {
      answered += 1;
      if (ans === q.answer) correct += 1;
      else wrongList.push(q);
    }
  }
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;

  els.main.innerHTML = `
    <header class="quiz-topbar">
      <div class="quiz-topbar-inner">
        <div class="quiz-topbar-left">
          <button type="button" class="icon-btn" id="btn-summary-back" aria-label="返回">${ICONS.back}</button>
          <div class="quiz-mode-meta">
            <div class="quiz-mode-title">${escapeHtml(session.title)}</div>
            <div class="quiz-progress-text">练习小结</div>
          </div>
        </div>
      </div>
    </header>

    <div class="quiz-workspace">
      <div class="quiz-layout">
        <div class="quiz-body quiz-main-col">
          <section class="card session-summary-card">
            <div class="summary-ring">${ICONS.check}</div>
            <h2 style="margin:0 0 4px;font-size:20px;">本次练习已完成</h2>
            <p class="page-subtitle">共 ${total} 题，已作答 ${answered} 题，错题已自动同步至错题本</p>

            <div class="result-stats-row">
              <div class="result-stat-item">
                <span class="result-stat-num text-correct">${correct}</span>
                <span class="result-stat-lbl">答对题数</span>
              </div>
              <div class="result-stat-item">
                <span class="result-stat-num text-wrong">${wrongList.length}</span>
                <span class="result-stat-lbl">答错题数</span>
              </div>
              <div class="result-stat-item">
                <span class="result-stat-num">${accuracy}%</span>
                <span class="result-stat-lbl">本次正确率</span>
              </div>
            </div>

            <div class="mt-16" style="display:flex;flex-direction:column;gap:10px;">
              ${wrongList.length > 0 ? '<button type="button" class="btn btn-primary btn-block" id="btn-retry-session-wrong">立即重刷本次错题</button>' : ''}
              <button type="button" class="btn btn-secondary btn-block" id="btn-summary-return">返回${appState.returnTab === 'wrong' ? '错题本' : '主页'}</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-summary-back').addEventListener('click', () => switchTab(appState.returnTab));
  document.getElementById('btn-summary-return').addEventListener('click', () => switchTab(appState.returnTab));
  const retryBtn = document.getElementById('btn-retry-session-wrong');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      startQuizSession({
        mode: 'wrong',
        title: '本次错题重刷',
        questions: wrongList,
        returnTab: appState.returnTab
      });
    });
  }
}

// ============================================================================
// MODAL: ANSWER SHEET (QUIZ & MOCK EXAM)
// ============================================================================
function openAnswerSheetModal({ questions, currentIndex, answers, graded, showSubmit = false, onJump, onSubmit }) {
  const cellsHtml = questions
    .map((q, idx) => {
      const userAns = answers[q.id];
      let cls = '';
      if (idx === currentIndex) cls += ' is-current';
      if (userAns) {
        if (graded) {
          cls += userAns === q.answer ? ' is-correct' : ' is-wrong';
        } else {
          cls += ' is-answered';
        }
      }
      return `<button type="button" class="answer-cell ${cls}" data-jump-idx="${idx}">${idx + 1}</button>`;
    })
    .join('');

  const legendHtml = graded
    ? `
      <span class="legend-item"><span class="legend-dot is-correct"></span>答对</span>
      <span class="legend-item"><span class="legend-dot is-wrong"></span>答错</span>
      <span class="legend-item"><span class="legend-dot"></span>未作答</span>
      <span class="legend-item"><span class="legend-dot is-current"></span>当前</span>
    `
    : `
      <span class="legend-item"><span class="legend-dot is-answered"></span>已作答</span>
      <span class="legend-item"><span class="legend-dot"></span>未作答</span>
      <span class="legend-item"><span class="legend-dot is-current"></span>当前</span>
    `;

  const answeredCount = Object.keys(answers).length;

  openModal(
    `
    <div class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-grid-title">
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-header">
        <h2 class="sheet-title" id="sheet-grid-title">答题卡（已答 ${answeredCount} / ${questions.length}）</h2>
        <button type="button" class="sheet-close-btn" data-modal-close="x" aria-label="关闭">${ICONS.close}</button>
      </div>
      <div class="sheet-legend">${legendHtml}</div>
      <div class="answer-sheet-modal-scroll">
        <div class="answer-grid">${cellsHtml}</div>
      </div>
      ${showSubmit ? '<button type="button" class="btn btn-primary btn-block mt-12" id="sheet-submit-exam-btn">交卷并查看成绩</button>' : ''}
    </div>
    `,
    {
      onBind(root) {
        scrollActiveCellInside('.answer-sheet-modal-scroll');
        root.querySelectorAll('[data-jump-idx]').forEach((cell) => {
          cell.addEventListener('click', () => {
            const targetIdx = parseInt(cell.dataset.jumpIdx, 10);
            closeModal();
            onJump(targetIdx);
          });
        });

        const submitBtn = root.querySelector('#sheet-submit-exam-btn');
        if (submitBtn && typeof onSubmit === 'function') {
          submitBtn.addEventListener('click', () => {
            closeModal();
            onSubmit();
          });
        }
      }
    }
  );
}

// ============================================================================
// VIEW 3: MOCK EXAMS (LIST, TAKING, RESULT REPORT)
// ============================================================================
function renderMockListView() {
  const exams = getDataStore().exams;
  const records = getState().examRecords;

  const cardsHtml = exams
    .map((exam) => {
      const rec = records[exam.id];
      const badgeHtml = rec
        ? `<span class="score-pill is-done">最高 ${rec.bestScore} / ${exam.maxScore} 分</span>`
        : `<span class="score-pill is-new">未作答</span>`;
      const attemptsNote = rec ? `已考 ${rec.attempts} 次 · 上次 ${rec.lastScore} 分` : '尚未完成模考';

      return `
        <article class="card exam-card">
          <div class="exam-card-head">
            <div>
              <h2 class="exam-card-title">${escapeHtml(exam.title)} · ${escapeHtml(exam.id)}</h2>
              <p class="exam-card-sub">${escapeHtml(exam.subtitle)}</p>
            </div>
            ${badgeHtml}
          </div>
          <div class="exam-meta-strip">
            <span>共 ${exam.questions.length} 题</span>
            <span>满分 ${exam.maxScore} 分（每题 ${exam.pointsPerQuestion} 分）</span>
          </div>
          <div class="toolbar-row">
            <span style="font-size:12.5px;color:var(--text-muted);">${attemptsNote}</span>
            <button type="button" class="btn btn-primary btn-sm" data-start-exam="${exam.id}">
              ${rec ? '再次模考' : '开始考试'}
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  els.main.innerHTML = `
    <div class="tab-page tab-page-mock">
      <header class="page-header">
        <div>
          <h1 class="page-title">模拟试卷</h1>
          <p class="page-subtitle">每套固定 20 题 · 满分 40 分（每题 2 分），交卷自动算分并同步错题</p>
        </div>
      </header>

      <section class="exam-list" aria-label="模拟试卷列表">
        ${cardsHtml || '<div class="empty-state"><p class="empty-title">暂无模拟试卷</p></div>'}
      </section>
    </div>
  `;

  els.main.querySelectorAll('[data-start-exam]').forEach((btn) => {
    btn.addEventListener('click', () => startMockExam(btn.dataset.startExam));
  });
}

function startMockExam(examId) {
  const exam = getDataStore().exams.find((e) => e.id === examId);
  if (!exam || exam.questions.length === 0) {
    showToast('该试卷暂无题目');
    return;
  }

  stopExamTimer();
  appState.preselectedOption = null;
  appState.returnTab = 'mock';
  appState.view = 'exam';
  appState.exam = {
    exam,
    index: 0,
    answers: {}, // { [qid]: 'A'|'B'|'C'|'D' }
    lockedInstant: new Set(), // questions locked under instant feedback mode
    instantFeedback: Boolean(getState().settings.examInstantFeedback),
    elapsedSec: 0
  };

  appState.examTimerId = setInterval(() => {
    if (!appState.exam) {
      stopExamTimer();
      return;
    }
    appState.exam.elapsedSec += 1;
    const timerNode = document.getElementById('exam-timer-text');
    if (timerNode) timerNode.textContent = formatDuration(appState.exam.elapsedSec);
  }, 1000);

  window.scrollTo({ top: 0, behavior: 'instant' });
  render();
}

function selectExamOption(choice) {
  const session = appState.exam;
  if (!session || !OPTION_KEYS.includes(choice)) return;
  const q = session.exam.questions[session.index];
  if (!q || session.lockedInstant.has(q.id)) return;

  appState.preselectedOption = null;
  session.answers[q.id] = choice;
  if (session.instantFeedback) {
    session.lockedInstant.add(q.id);
  }
  document.activeElement?.blur?.();
  renderExamView();
}

function goExamPrev() {
  const session = appState.exam;
  if (!session || session.index <= 0) return;
  appState.preselectedOption = null;
  session.index -= 1;
  document.activeElement?.blur?.();
  window.scrollTo({ top: 0, behavior: 'instant' });
  renderExamView();
}

function goExamNext() {
  const session = appState.exam;
  if (!session) return;
  appState.preselectedOption = null;
  document.activeElement?.blur?.();
  const total = session.exam.questions.length;
  if (session.index < total - 1) {
    session.index += 1;
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderExamView();
  } else {
    requestSubmitMockExam();
  }
}

function renderExamView() {
  const session = appState.exam;
  if (!session) {
    switchTab('mock');
    return;
  }

  const { exam, index, answers, instantFeedback, lockedInstant } = session;
  const total = exam.questions.length;
  const q = exam.questions[index];
  const selected = answers[q.id] || null;
  const showInstantResult = Boolean(selected) && (instantFeedback || lockedInstant.has(q.id));
  const isLocked = lockedInstant.has(q.id);
  const isCorrect = showInstantResult && selected === q.answer;
  const fav = isFavorite(q.id);
  const progressPct = Math.round(((index + 1) / total) * 100);
  const answeredCount = Object.keys(answers).length;
  const isLast = index === total - 1;

  const optionsHtml = OPTION_KEYS.map((key) => {
    let cls = '';
    let statusIcon = '';
    if (showInstantResult) {
      if (key === q.answer) {
        cls = 'is-correct';
        statusIcon = '✓';
      } else if (key === selected) {
        cls = 'is-wrong';
        statusIcon = '✕';
      } else {
        cls = 'is-dimmed';
      }
    } else {
      if (key === selected) cls += ' is-selected';
      if (!isLocked && key === appState.preselectedOption) cls += ' is-preselected';
    }
    return `
      <button type="button" class="option-btn ${cls.trim()}" data-exam-option="${key}" ${isLocked ? 'disabled' : ''}>
        <span class="option-letter">${key}</span>
        <span class="option-text">${escapeHtml(q.options[key])}</span>
        ${!isLocked ? '<span class="option-preselect-badge" aria-hidden="true">已预选</span>' : ''}
        ${statusIcon ? `<span class="option-status-icon" aria-hidden="true">${statusIcon}</span>` : ''}
      </button>
    `;
  }).join('');

  const instantFeedbackBlock = showInstantResult
    ? `
      <div class="feedback-banner ${isCorrect ? 'is-correct' : 'is-wrong'}">
        <div class="feedback-left">${isCorrect ? '✓ 回答正确' : `✕ 回答错误 · 正确答案：${q.answer}`}</div>
      </div>
    `
    : '';

  const instantExplanationCard = showInstantResult
    ? `
      <section class="card explanation-card" aria-label="即时解析">
        <div class="exp-header">
          <span class="exp-header-title">题目解析</span>
          <span class="qid-tag">正确答案 ${q.answer}</span>
        </div>
        ${renderThreeTierExplanation(q, selected)}
      </section>
    `
    : '';

  const sidePanelHtml = renderAnswerSheetPanelHtml({
    questions: exam.questions,
    currentIndex: session.index,
    answers: session.answers,
    graded: session.instantFeedback,
    showSubmit: true
  });

  els.main.innerHTML = `
    <header class="quiz-topbar has-desktop-sheet-panel">
      <div class="quiz-topbar-inner">
        <div class="quiz-topbar-left">
          <button type="button" class="icon-btn" id="btn-exam-exit" aria-label="退出模拟考试">${ICONS.back}</button>
          <div class="quiz-mode-meta">
            <div class="quiz-mode-title">${escapeHtml(exam.title)} · ${escapeHtml(exam.id)}</div>
            <div class="quiz-progress-text">第 ${index + 1} / ${total} 题 · 已答 ${answeredCount}</div>
          </div>
        </div>
        <div class="quiz-topbar-right">
          <button type="button" class="icon-btn btn-sheet-trigger" id="btn-exam-sheet" aria-label="答题卡" title="答题卡">${ICONS.grid}</button>
          <button type="button" class="icon-btn ${fav ? 'is-active' : ''}" id="btn-exam-fav" aria-label="${fav ? '取消收藏' : '收藏本题'}">
            ${fav ? ICONS.starFilled : ICONS.star}
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-exam-submit-top">交卷</button>
        </div>
      </div>

      <div class="exam-subbar">
        <span class="exam-timer" aria-label="考试用时">${ICONS.clock}<span id="exam-timer-text">${formatDuration(session.elapsedSec)}</span></span>
        <label class="switch-label">
          <span>每题即看解析</span>
          <input type="checkbox" class="switch-input" id="toggle-exam-instant" ${instantFeedback ? 'checked' : ''} />
        </label>
      </div>

      <div class="quiz-progress-bar">
        <div class="quiz-progress-bar-fill" style="width: ${progressPct}%"></div>
      </div>
    </header>

    <div class="quiz-workspace is-exam-workspace">
      <div class="quiz-layout has-aside">
        <div class="quiz-body quiz-main-col">
          <article class="card question-card">
            <div class="question-meta-row">
              ${renderModuleOriginTag(q)}
              <span class="qid-tag">${escapeHtml(q.id)}</span>
              <span class="subtopic-tag">${escapeHtml(q.subtopic)}</span>
              ${renderExamBadge(q)}
            </div>
            <h2 class="question-stem">${escapeHtml(q.question)}</h2>
            <div class="options-list" role="group" aria-label="考试选项">
              ${optionsHtml}
            </div>
            ${instantFeedbackBlock}
          </article>

          ${instantExplanationCard}

          <div class="kbd-hint-bar hide-when-panel-visible">
            ${ICONS.keyboard}
            <span>${KBD_HINT_TEXT}</span>
          </div>
        </div>

        ${sidePanelHtml}
      </div>
    </div>

    <div class="quiz-bottom-bar">
      <div class="quiz-bottom-bar-inner">
        <button type="button" class="btn btn-secondary" id="btn-exam-prev" ${index === 0 ? 'disabled' : ''}>上一题</button>
        <button type="button" class="btn btn-primary" id="btn-exam-next">${isLast ? '交卷查看成绩' : '下一题'}</button>
      </div>
    </div>
  `;

  document.getElementById('btn-exam-exit').addEventListener('click', () => {
    openConfirmDialog({
      title: '退出本次模拟考试？',
      desc: '当前作答尚未交卷，退出后本次答题记录不会保存。',
      confirmText: '确认退出',
      danger: true,
      onConfirm() {
        stopExamTimer();
        appState.exam = null;
        switchTab('mock');
      }
    });
  });

  document.getElementById('btn-exam-sheet')?.addEventListener('click', () => {
    openAnswerSheetModal({
      questions: exam.questions,
      currentIndex: session.index,
      answers: session.answers,
      graded: session.instantFeedback,
      showSubmit: true,
      onJump(targetIdx) {
        appState.preselectedOption = null;
        session.index = targetIdx;
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderExamView();
      },
      onSubmit: requestSubmitMockExam
    });
  });

  els.main.querySelectorAll('[data-panel-jump-idx]').forEach((cell) => {
    cell.addEventListener('click', () => {
      appState.preselectedOption = null;
      session.index = parseInt(cell.dataset.panelJumpIdx, 10);
      window.scrollTo({ top: 0, behavior: 'instant' });
      renderExamView();
    });
  });

  document.getElementById('panel-submit-exam-btn')?.addEventListener('click', requestSubmitMockExam);

  document.getElementById('btn-exam-fav').addEventListener('click', () => {
    const added = toggleFavorite(q.id);
    showToast(added ? '已收藏本题' : '已取消收藏');
    renderExamView();
  });

  document.getElementById('toggle-exam-instant').addEventListener('change', (e) => {
    session.instantFeedback = e.target.checked;
    updateSettings({ examInstantFeedback: e.target.checked });
    if (e.target.checked && session.answers[q.id]) {
      session.lockedInstant.add(q.id);
      appState.preselectedOption = null;
    }
    e.target.blur();
    showToast(e.target.checked ? '已切换为每题即看解析' : '已切换为交卷统一判分');
    renderExamView();
  });

  document.getElementById('btn-exam-submit-top').addEventListener('click', requestSubmitMockExam);

  els.main.querySelectorAll('[data-exam-option]:not(:disabled)').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectExamOption(btn.dataset.examOption);
    });
  });

  document.getElementById('btn-exam-prev').addEventListener('click', goExamPrev);
  document.getElementById('btn-exam-next').addEventListener('click', goExamNext);
  scrollActivePanelCellIntoView();
}

function requestSubmitMockExam() {
  const session = appState.exam;
  if (!session) return;
  const total = session.exam.questions.length;
  const unanswered = total - Object.keys(session.answers).length;

  if (unanswered > 0) {
    openConfirmDialog({
      title: '确认现在交卷？',
      desc: `还有 ${unanswered} 道题未作答（未答不计分），确定立即交卷并生成成绩报告吗？`,
      confirmText: '立即交卷',
      onConfirm: finalizeMockExam
    });
  } else {
    finalizeMockExam();
  }
}

function finalizeMockExam() {
  const session = appState.exam;
  if (!session) return;
  stopExamTimer();

  const { exam, answers, elapsedSec } = session;
  const total = exam.questions.length;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  let syncedWrongCount = 0;

  const moduleBreakdown = {};
  for (const mod of MODULES) {
    moduleBreakdown[mod.id] = { mod, total: 0, correct: 0 };
  }

  for (const q of exam.questions) {
    const bucket = moduleBreakdown[q.module];
    if (bucket) bucket.total += 1;

    const userAns = answers[q.id] || null;
    if (!userAns) {
      unansweredCount += 1;
    } else if (userAns === q.answer) {
      correctCount += 1;
      if (bucket) bucket.correct += 1;
      recordAnswer(q.id, userAns, true);
    } else {
      wrongCount += 1;
      syncedWrongCount += 1;
      recordAnswer(q.id, userAns, false);
    }
  }

  const score = correctCount * exam.pointsPerQuestion;
  const maxScore = exam.maxScore;
  const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const { isNewBest } = saveExamRecord(exam.id, score, maxScore, elapsedSec);

  appState.examResult = {
    exam,
    answers: { ...answers },
    score,
    maxScore,
    accuracy,
    elapsedSec,
    correctCount,
    wrongCount,
    unansweredCount,
    syncedWrongCount,
    isNewBest,
    moduleBreakdown: Object.values(moduleBreakdown).filter((b) => b.total > 0)
  };
  appState.examResultFilter = wrongCount + unansweredCount > 0 ? 'wrong' : 'all';
  appState.examResultExpanded = new Set();
  appState.exam = null;
  appState.view = 'examResult';
  window.scrollTo({ top: 0, behavior: 'instant' });
  render();
}

function renderExamResultView() {
  const res = appState.examResult;
  if (!res) {
    switchTab('mock');
    return;
  }

  const breakdownHtml = res.moduleBreakdown
    .map(({ mod, total, correct }) => {
      const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
      return `
        <div class="breakdown-row">
          <div class="breakdown-head">
            <span class="breakdown-name">${mod.code} ${escapeHtml(mod.name)}</span>
            <span class="breakdown-val">${correct} / ${total} 题（${pct}%）</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${pct === 100 ? 'is-complete' : ''}" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join('');

  const reviewItems = res.exam.questions
    .map((q, idx) => ({ q, idx, userAns: res.answers[q.id] || null }))
    .filter(({ q, userAns }) => (appState.examResultFilter === 'wrong' ? userAns !== q.answer : true));

  const reviewCardsHtml = reviewItems
    .map(({ q, idx, userAns }) => {
      const isRight = userAns === q.answer;
      const isExpanded = appState.examResultExpanded.has(q.id);
      const statusBadge = isRight
        ? '<span class="score-pill is-done">答对</span>'
        : userAns
        ? `<span class="wrong-count-badge">错选 ${userAns} · 答案 ${q.answer}</span>`
        : `<span class="wrong-count-badge">未作答 · 答案 ${q.answer}</span>`;

      const optsPreview = OPTION_KEYS.map((key) => {
        let cls = '';
        if (key === q.answer) cls = 'is-correct';
        else if (key === userAns) cls = 'is-user-wrong';
        return `<div class="qlist-mini-opt ${cls}"><strong>${key}.</strong><span>${escapeHtml(q.options[key])}</span></div>`;
      }).join('');

      return `
        <article class="card qlist-card">
          <div class="qlist-card-head">
            <div class="qlist-tags">
              <span class="qid-tag">第 ${idx + 1} 题 · ${escapeHtml(q.id)}</span>
              <span class="subtopic-tag">${escapeHtml(q.subtopic)}</span>
              ${renderExamBadge(q)}
            </div>
            ${statusBadge}
          </div>
          <p class="qlist-stem">${escapeHtml(q.question)}</p>
          <div class="qlist-mini-opts">${optsPreview}</div>
          <div class="qlist-card-footer">
            <span style="font-size:12.5px;color:var(--text-muted);">正确答案：<strong>${q.answer}</strong></span>
            <button type="button" class="btn btn-secondary btn-sm" data-toggle-review-exp="${q.id}">
              ${isExpanded ? '收起解析' : '查看三层解析'}
            </button>
          </div>
          ${isExpanded ? `<div class="qlist-expand-panel">${renderThreeTierExplanation(q, userAns)}</div>` : ''}
        </article>
      `;
    })
    .join('');

  els.main.innerHTML = `
    <header class="quiz-topbar">
      <div class="quiz-topbar-inner">
        <div class="quiz-topbar-left">
          <button type="button" class="icon-btn" id="btn-result-back" aria-label="返回模拟试卷">${ICONS.back}</button>
          <div class="quiz-mode-meta">
            <div class="quiz-mode-title">${escapeHtml(res.exam.title)} · 成绩报告</div>
            <div class="quiz-progress-text">用时 ${formatDuration(res.elapsedSec)}</div>
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-result-retake">重考本卷</button>
      </div>
    </header>

    <div class="quiz-workspace">
      <div class="quiz-layout">
        <div class="quiz-body quiz-main-col">
          <section class="card result-hero">
            <div class="result-score-big">${res.score} <span class="result-score-max">/ ${res.maxScore} 分</span></div>
            <div class="result-badge-row">
              ${res.isNewBest ? '<span class="score-pill is-done">新纪录</span>' : ''}
              <span class="qid-tag">总正确率 ${res.accuracy}%</span>
              ${res.syncedWrongCount > 0 ? `<span class="wrong-count-badge">${res.syncedWrongCount} 道错题已自动入错题本</span>` : '<span class="score-pill is-done">无答错题</span>'}
            </div>
            <div class="result-stats-row">
              <div class="result-stat-item">
                <span class="result-stat-num text-correct">${res.correctCount}</span>
                <span class="result-stat-lbl">答对</span>
              </div>
              <div class="result-stat-item">
                <span class="result-stat-num text-wrong">${res.wrongCount}</span>
                <span class="result-stat-lbl">答错</span>
              </div>
              <div class="result-stat-item">
                <span class="result-stat-num text-muted">${res.unansweredCount}</span>
                <span class="result-stat-lbl">未答</span>
              </div>
            </div>
          </section>

          <section class="card module-breakdown-card">
            <h2 class="section-title">各模块正确率</h2>
            <div class="breakdown-list">${breakdownHtml}</div>
          </section>

          <div class="toolbar-row">
            <h2 class="section-title">错题回顾与逐项解析</h2>
            <div style="display:flex;gap:6px;">
              <button type="button" class="filter-chip ${appState.examResultFilter === 'wrong' ? 'active' : ''}" data-result-filter="wrong">
                仅看错题/未答 (${res.wrongCount + res.unansweredCount})
              </button>
              <button type="button" class="filter-chip ${appState.examResultFilter === 'all' ? 'active' : ''}" data-result-filter="all">
                全部 (${res.exam.questions.length})
              </button>
            </div>
          </div>

          <section class="qlist">
            ${reviewCardsHtml || '<div class="card empty-state"><div class="empty-icon">' + ICONS.check + '</div><p class="empty-title">本卷全部答对，太棒了！</p></div>'}
          </section>
        </div>
      </div>
    </div>

    <div class="quiz-bottom-bar">
      <div class="quiz-bottom-bar-inner">
        <button type="button" class="btn btn-secondary" id="btn-result-to-wrong">查看错题本</button>
        <button type="button" class="btn btn-primary" id="btn-result-done">返回试卷列表</button>
      </div>
    </div>
  `;

  document.getElementById('btn-result-back').addEventListener('click', () => switchTab('mock'));
  document.getElementById('btn-result-done').addEventListener('click', () => switchTab('mock'));
  document.getElementById('btn-result-to-wrong').addEventListener('click', () => switchTab('wrong'));
  document.getElementById('btn-result-retake').addEventListener('click', () => startMockExam(res.exam.id));

  els.main.querySelectorAll('[data-result-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.examResultFilter = btn.dataset.resultFilter;
      renderExamResultView();
    });
  });

  els.main.querySelectorAll('[data-toggle-review-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qid = btn.dataset.toggleReviewExp;
      if (appState.examResultExpanded.has(qid)) appState.examResultExpanded.delete(qid);
      else appState.examResultExpanded.add(qid);
      renderExamResultView();
    });
  });
}

// ============================================================================
// VIEW 4: WRONG BOOK
// ============================================================================
function renderWrongBookView() {
  const state = getState();
  const wrongEntries = Object.entries(state.wrongBook)
    .map(([qid, info]) => ({ q: getQuestionById(qid), info }))
    .filter((item) => Boolean(item.q))
    .sort((a, b) => (b.info.lastWrongAt || 0) - (a.info.lastWrongAt || 0));

  const allWrongQuestions = wrongEntries.map((e) => e.q);
  const wrongRealExamCount = wrongEntries.filter((e) => isRealExamQuestion(e.q)).length;
  const filteredEntries =
    appState.wrongFilter === 'all'
      ? wrongEntries
      : appState.wrongFilter === REAL_EXAM_MODULE_ID
      ? wrongEntries.filter((e) => isRealExamQuestion(e.q))
      : wrongEntries.filter((e) => e.q.module === appState.wrongFilter);
  const filteredQuestions = filteredEntries.map((e) => e.q);

  const countByModule = {};
  for (const e of wrongEntries) {
    countByModule[e.q.module] = (countByModule[e.q.module] || 0) + 1;
  }

  const filterChipsHtml = [
    `<button type="button" class="filter-chip ${appState.wrongFilter === 'all' ? 'active' : ''}" data-wrong-filter="all">全部 <span class="filter-chip-count">${wrongEntries.length}</span></button>`,
    `<button type="button" class="filter-chip filter-chip-real-exam ${appState.wrongFilter === REAL_EXAM_MODULE_ID ? 'active' : ''}" data-wrong-filter="${REAL_EXAM_MODULE_ID}">历年真题 <span class="filter-chip-count">${wrongRealExamCount}</span></button>`,
    ...MODULES.map(
      (mod) => `
        <button type="button" class="filter-chip ${appState.wrongFilter === mod.id ? 'active' : ''}" data-wrong-filter="${mod.id}">
          ${mod.code} ${mod.shortName} <span class="filter-chip-count">${countByModule[mod.id] || 0}</span>
        </button>
      `
    )
  ].join('');

  const listHtml = filteredEntries
    .map(({ q, info }) => {
      const mod = MODULE_MAP[q.module];
      const expanded = appState.wrongExpanded.has(q.id);
      return `
        <article class="card qlist-card">
          <div class="qlist-card-head">
            <div class="qlist-tags">
              <span class="qid-tag">${escapeHtml(q.id)}</span>
              <span class="subtopic-tag">${mod ? `${mod.code} ${mod.shortName}` : ''} · ${escapeHtml(q.subtopic)}</span>
              ${renderExamBadge(q)}
            </div>
            <span class="wrong-count-badge">错 ${info.wrongCount} 次</span>
          </div>

          <p class="qlist-stem">${escapeHtml(q.question)}</p>

          <div class="qlist-card-footer">
            <button type="button" class="btn btn-secondary btn-sm" data-wrong-toggle-exp="${q.id}">
              ${expanded ? '收起解析' : '查看解析'}
            </button>
            <div style="display:flex;gap:7px;">
              <button type="button" class="btn btn-outline btn-sm" data-wrong-practice-one="${q.id}">重练</button>
              <button type="button" class="btn btn-success-soft btn-sm" data-wrong-remove="${q.id}">移出</button>
            </div>
          </div>

          ${expanded ? `<div class="qlist-expand-panel">${renderThreeTierExplanation(q)}</div>` : ''}
        </article>
      `;
    })
    .join('');

  els.main.innerHTML = `
    <div class="tab-page tab-page-wrong">
      <header class="page-header">
        <div>
          <h1 class="page-title">错题本</h1>
          <p class="page-subtitle">当前共收录 ${wrongEntries.length} 道错题，答错自动归集</p>
        </div>
      </header>

      <div class="card toolbar-card">
        <div class="toolbar-row">
          <label class="switch-label">
            <input type="checkbox" class="switch-input" id="wrong-auto-remove-switch" ${state.settings.autoRemoveWrongOnCorrect ? 'checked' : ''} />
            <span>重刷答对自动移出错题本</span>
          </label>
        </div>
        <div class="action-row-2">
          <button type="button" class="btn btn-primary btn-sm" id="btn-retry-all-wrong" ${allWrongQuestions.length === 0 ? 'disabled' : ''}>
            重刷全部错题 (${allWrongQuestions.length})
          </button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-retry-filtered-wrong" ${filteredQuestions.length === 0 ? 'disabled' : ''}>
            重刷当前筛选 (${filteredQuestions.length})
          </button>
        </div>
      </div>

      <div class="filter-scroll" role="tablist" aria-label="按模块筛选错题">
        ${filterChipsHtml}
      </div>

      <section class="qlist" aria-label="错题列表">
        ${
          listHtml ||
          `
          <div class="card empty-state">
            <div class="empty-icon">${ICONS.check}</div>
            <p class="empty-title">${wrongEntries.length === 0 ? '错题本空空如也' : '该模块暂无错题'}</p>
            <p class="empty-desc">${wrongEntries.length === 0 ? '刷题或模拟考试中答错的题目会自动收录到这里，方便考前集中攻克。' : '切换到其他模块或“全部”查看错题。'}</p>
          </div>
          `
        }
      </section>
    </div>
  `;

  document.getElementById('wrong-auto-remove-switch').addEventListener('change', (e) => {
    updateSettings({ autoRemoveWrongOnCorrect: e.target.checked });
    showToast(e.target.checked ? '已开启答对自动移出' : '已关闭答对自动移出');
  });

  document.getElementById('btn-retry-all-wrong').addEventListener('click', () => {
    startQuizSession({
      mode: 'wrong',
      title: '错题本 · 重刷全部错题',
      questions: allWrongQuestions,
      returnTab: 'wrong'
    });
  });

  document.getElementById('btn-retry-filtered-wrong').addEventListener('click', () => {
    const label =
      appState.wrongFilter === 'all'
        ? '全部错题'
        : appState.wrongFilter === REAL_EXAM_MODULE_ID
        ? '历年真题错题'
        : MODULE_MAP[appState.wrongFilter]?.name || '筛选错题';
    startQuizSession({
      mode: 'wrong',
      title: `错题重刷 · ${label}`,
      questions: filteredQuestions,
      returnTab: 'wrong'
    });
  });

  els.main.querySelectorAll('[data-wrong-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.wrongFilter = btn.dataset.wrongFilter;
      renderWrongBookView();
    });
  });

  els.main.querySelectorAll('[data-wrong-toggle-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qid = btn.dataset.wrongToggleExp;
      if (appState.wrongExpanded.has(qid)) appState.wrongExpanded.delete(qid);
      else appState.wrongExpanded.add(qid);
      renderWrongBookView();
    });
  });

  els.main.querySelectorAll('[data-wrong-practice-one]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = getQuestionById(btn.dataset.wrongPracticeOne);
      if (q) {
        startQuizSession({
          mode: 'wrong',
          title: `单题重练 · ${q.id}`,
          questions: [q],
          returnTab: 'wrong'
        });
      }
    });
  });

  els.main.querySelectorAll('[data-wrong-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qid = btn.dataset.wrongRemove;
      removeWrong(qid);
      appState.wrongExpanded.delete(qid);
      showToast('已移出错题本');
      updateNavIconsAndBadge();
      renderWrongBookView();
    });
  });
}

// ============================================================================
// VIEW 5: QUESTION BANK (MEMORIZATION & SEARCH MODE)
// ============================================================================
function getFilteredBankQuestions() {
  const all = getDataStore().allQuestions;
  const keyword = appState.bankSearch.trim().toLowerCase();

  return all.filter((q) => {
    if (appState.bankModule !== 'all' && q.module !== appState.bankModule) return false;
    if (appState.bankOnlyRealExam && !isRealExamQuestion(q)) return false;
    if (appState.bankOnlyRecentExam && !isRecentThreeYearsExamTag(q.examTag)) return false;
    if (appState.bankOnlyFav && !isFavorite(q.id)) return false;

    if (keyword) {
      const haystack = [
        q.id,
        q.subtopic,
        q.examTag,
        q.source,
        q.question,
        q.options.A,
        q.options.B,
        q.options.C,
        q.options.D,
        q.summary,
        q.optionExplanations?.A,
        q.optionExplanations?.B,
        q.optionExplanations?.C,
        q.optionExplanations?.D,
        q.sourceQuote
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
}

function renderBankView() {
  const filterChipsHtml = [
    `<button type="button" class="filter-chip ${appState.bankModule === 'all' ? 'active' : ''}" data-bank-mod="all">全部模块</button>`,
    ...MODULES.map(
      (mod) => `
        <button type="button" class="filter-chip ${appState.bankModule === mod.id ? 'active' : ''}" data-bank-mod="${mod.id}">
          ${mod.code} ${mod.shortName}
        </button>
      `
    )
  ].join('');

  els.main.innerHTML = `
    <div class="tab-page tab-page-bank">
      <header class="page-header">
        <div>
          <h1 class="page-title">题库检索 · 背题模式</h1>
          <p class="page-subtitle">支持关键词速查、历年真题与高频考点筛选及一键展开逐项解析</p>
        </div>
      </header>

      <div class="card toolbar-card">
        <div class="search-box">
          <span class="search-icon">${ICONS.search}</span>
          <input
            type="search"
            class="search-input"
            id="bank-search-input"
            placeholder="搜索题干、选项、知识点、真题标签或出处…"
            value="${escapeHtml(appState.bankSearch)}"
            autocomplete="off"
          />
          <button type="button" class="search-clear-btn ${appState.bankSearch ? '' : 'hidden'}" id="bank-search-clear" aria-label="清空搜索">
            ${ICONS.close}
          </button>
        </div>

        <div class="toolbar-row">
          <label class="switch-label">
            <input type="checkbox" class="switch-input switch-input-real-exam" id="bank-real-exam-switch" ${appState.bankOnlyRealExam ? 'checked' : ''} />
            <span>仅看历年真题</span>
          </label>
          <label class="switch-label">
            <input type="checkbox" class="switch-input" id="bank-recent-switch" ${appState.bankOnlyRecentExam ? 'checked' : ''} />
            <span>仅看近三年考点</span>
          </label>
          <label class="switch-label">
            <input type="checkbox" class="switch-input" id="bank-fav-switch" ${appState.bankOnlyFav ? 'checked' : ''} />
            <span>仅看收藏</span>
          </label>
        </div>
      </div>

      <div class="filter-scroll" id="bank-mod-chips" role="tablist" aria-label="按模块筛选题库">
        ${filterChipsHtml}
      </div>

      <div class="toolbar-row mb-12">
        <span class="section-meta" id="bank-result-count"></span>
        <button type="button" class="btn btn-outline btn-sm" id="btn-bank-expand-all">
          ${appState.bankExpandAll ? '全部收起解析' : '全部展开解析'}
        </button>
      </div>

      <section class="qlist" id="bank-results-list" aria-label="题库搜索结果"></section>
    </div>
  `;

  const searchInput = document.getElementById('bank-search-input');
  const clearBtn = document.getElementById('bank-search-clear');

  searchInput.addEventListener('input', () => {
    appState.bankSearch = searchInput.value;
    clearBtn.classList.toggle('hidden', !appState.bankSearch);
    renderBankResultsList();
  });

  clearBtn.addEventListener('click', () => {
    appState.bankSearch = '';
    searchInput.value = '';
    clearBtn.classList.add('hidden');
    renderBankResultsList();
    searchInput.focus();
  });

  document.getElementById('bank-real-exam-switch').addEventListener('change', (e) => {
    appState.bankOnlyRealExam = e.target.checked;
    renderBankResultsList();
  });

  document.getElementById('bank-recent-switch').addEventListener('change', (e) => {
    appState.bankOnlyRecentExam = e.target.checked;
    renderBankResultsList();
  });

  document.getElementById('bank-fav-switch').addEventListener('change', (e) => {
    appState.bankOnlyFav = e.target.checked;
    renderBankResultsList();
  });

  document.getElementById('bank-mod-chips').querySelectorAll('[data-bank-mod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.bankModule = btn.dataset.bankMod;
      document.getElementById('bank-mod-chips').querySelectorAll('[data-bank-mod]').forEach((c) => {
        c.classList.toggle('active', c.dataset.bankMod === appState.bankModule);
      });
      renderBankResultsList();
    });
  });

  const expandAllBtn = document.getElementById('btn-bank-expand-all');
  expandAllBtn.addEventListener('click', () => {
    appState.bankExpandAll = !appState.bankExpandAll;
    appState.bankExpanded.clear();
    expandAllBtn.textContent = appState.bankExpandAll ? '全部收起解析' : '全部展开解析';
    renderBankResultsList();
  });

  renderBankResultsList();
}

function renderBankResultsList() {
  const listEl = document.getElementById('bank-results-list');
  const countEl = document.getElementById('bank-result-count');
  if (!listEl || !countEl) return;

  const list = getFilteredBankQuestions();
  countEl.textContent = `共匹配 ${list.length} 道题目`;

  if (list.length === 0) {
    listEl.innerHTML = `
      <div class="card empty-state">
        <div class="empty-icon">${ICONS.bookOpen}</div>
        <p class="empty-title">未找到匹配的题目</p>
        <p class="empty-desc">尝试调整关键词，或取消部分筛选开关后重试。</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = list
    .map((q) => {
      const mod = MODULE_MAP[q.module];
      const fav = isFavorite(q.id);
      const isExpanded = appState.bankExpandAll
        ? !appState.bankExpanded.has(q.id)
        : appState.bankExpanded.has(q.id);

      const optsHtml = OPTION_KEYS.map((key) => {
        const isCorrect = key === q.answer;
        return `
          <div class="qlist-mini-opt ${isCorrect ? 'is-correct' : ''}">
            <strong>${key}.</strong>
            <span>${escapeHtml(q.options[key])}${isCorrect ? ' ✓' : ''}</span>
          </div>
        `;
      }).join('');

      return `
        <article class="card qlist-card">
          <div class="qlist-card-head">
            <div class="qlist-tags">
              <span class="qid-tag">${escapeHtml(q.id)}</span>
              <span class="subtopic-tag">${mod ? `${mod.code} ${mod.shortName}` : ''} · ${escapeHtml(q.subtopic)}</span>
              ${renderExamBadge(q)}
            </div>
            <button type="button" class="icon-btn ${fav ? 'is-active' : ''}" data-bank-fav="${q.id}" aria-label="${fav ? '取消收藏' : '收藏本题'}" style="width:34px;height:34px;">
              ${fav ? ICONS.starFilled : ICONS.star}
            </button>
          </div>

          <p class="qlist-stem">${escapeHtml(q.question)}</p>
          <div class="qlist-mini-opts">${optsHtml}</div>

          <div class="qlist-card-footer">
            <span style="font-size:12.5px;color:var(--text-secondary);">正确答案：<strong class="text-correct">${q.answer}</strong></span>
            <button type="button" class="btn btn-secondary btn-sm" data-bank-toggle-exp="${q.id}">
              ${isExpanded ? '收起解析' : '展开逐项解析'}
            </button>
          </div>

          ${isExpanded ? `<div class="qlist-expand-panel">${renderThreeTierExplanation(q)}</div>` : ''}
        </article>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-bank-fav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qid = btn.dataset.bankFav;
      const added = toggleFavorite(qid);
      showToast(added ? '已收藏本题' : '已取消收藏');
      renderBankResultsList();
    });
  });

  listEl.querySelectorAll('[data-bank-toggle-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qid = btn.dataset.bankToggleExp;
      if (appState.bankExpanded.has(qid)) appState.bankExpanded.delete(qid);
      else appState.bankExpanded.add(qid);
      renderBankResultsList();
    });
  });
}

// ============================================================================
// Keyboard Navigation Controller (Quiz & Mock Exam)
// ============================================================================
function syncPreselectionDom() {
  const buttons = els.main.querySelectorAll('.option-btn[data-option], .option-btn[data-exam-option]');
  let activeBtn = null;

  buttons.forEach((btn) => {
    const key = btn.dataset.option || btn.dataset.examOption;
    const isMatch = Boolean(appState.preselectedOption) && key === appState.preselectedOption && !btn.disabled;
    btn.classList.toggle('is-preselected', isMatch);
    if (isMatch) activeBtn = btn;
  });

  if (activeBtn) {
    const rect = activeBtn.getBoundingClientRect();
    const topSafe = 112;
    const bottomSafe = window.innerHeight - 82;
    if (rect.top < topSafe || rect.bottom > bottomSafe) {
      activeBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
}

function setPreselectedOption(optionKey) {
  appState.preselectedOption = optionKey;
  syncPreselectionDom();
}

function movePreselectedOption(delta) {
  if (!appState.preselectedOption) {
    setPreselectedOption(delta > 0 ? OPTION_KEYS[0] : OPTION_KEYS[OPTION_KEYS.length - 1]);
    return;
  }
  const curIdx = OPTION_KEYS.indexOf(appState.preselectedOption);
  const nextIdx = (curIdx + delta + OPTION_KEYS.length) % OPTION_KEYS.length;
  setPreselectedOption(OPTION_KEYS[nextIdx]);
}

function getKeyboardContext() {
  if (appState.view === 'quiz' && appState.quiz && !appState.quiz.completed) {
    const session = appState.quiz;
    const isEndless = session.mode === 'endless';
    const isAnswered = isEndless
      ? Boolean(session.items[session.index]?.answer)
      : Boolean(session.answers[session.questions[session.index]?.id]);
    return {
      canPreselect: !isAnswered,
      isSubmitted: isAnswered,
      submitOption: selectQuizOption,
      goNext: goQuizNext
    };
  }

  if (appState.view === 'exam' && appState.exam) {
    const session = appState.exam;
    const q = session.exam.questions[session.index];
    if (!q) return null;
    const isLocked = session.lockedInstant.has(q.id);
    const hasAnswer = Boolean(session.answers[q.id]);
    return {
      canPreselect: !isLocked,
      isSubmitted: isLocked || hasAnswer,
      submitOption: selectExamOption,
      goNext: goExamNext
    };
  }

  return null;
}

function handleQuizExamKeydown(e) {
  if (e.key === 'Escape' && els.modalRoot.classList.contains('is-open')) {
    closeModal();
    return;
  }

  if (els.modalRoot.classList.contains('is-open')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const activeEl = document.activeElement;
  const tag = activeEl?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) {
    return;
  }

  const ctx = getKeyboardContext();
  if (!ctx) return;

  // 1. ArrowUp / ArrowDown: smooth page scrolling (supports continuous hold)
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const dir = e.key === 'ArrowDown' ? 1 : -1;
    window.scrollBy({
      top: dir * (e.repeat ? 95 : 140),
      behavior: e.repeat ? 'auto' : 'smooth'
    });
    return;
  }

  // 2. ArrowLeft / ArrowRight: cycle preselected option A <-> B <-> C <-> D
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    if (!ctx.canPreselect) return;
    movePreselectedOption(e.key === 'ArrowRight' ? 1 : -1);
    return;
  }

  // 3. Digit 1~4 & Numpad1~4: first press preselects, second press of same digit confirms
  const digitByKey = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
  const digitByCode = {
    Digit1: 'A',
    Numpad1: 'A',
    Digit2: 'B',
    Numpad2: 'B',
    Digit3: 'C',
    Numpad3: 'C',
    Digit4: 'D',
    Numpad4: 'D'
  };
  const digitOption = !e.shiftKey ? digitByKey[e.key] || digitByCode[e.code] || null : null;
  if (digitOption) {
    e.preventDefault();
    if (e.repeat || !ctx.canPreselect) return;
    if (appState.preselectedOption === digitOption) {
      ctx.submitOption(digitOption);
    } else {
      setPreselectedOption(digitOption);
    }
    return;
  }

  // 4. Enter / Space: confirm preselected option, or advance to next question once submitted
  const isConfirmKey = e.key === 'Enter' || e.code === 'Space' || e.key === ' ';
  if (isConfirmKey) {
    e.preventDefault();
    if (e.repeat) return;
    if (appState.preselectedOption && ctx.canPreselect) {
      ctx.submitOption(appState.preselectedOption);
    } else if (ctx.isSubmitted) {
      ctx.goNext();
    }
  }
}

// ============================================================================
// Bootstrap & Global Event Wiring
// ============================================================================
function bindGlobalEvents() {
  els.bottomNav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => requestSwitchTab(btn.dataset.tab));
  });

  els.sideNav?.querySelectorAll('.side-nav-item').forEach((btn) => {
    btn.addEventListener('click', () => requestSwitchTab(btn.dataset.tab));
  });

  els.sideThemeToggle?.addEventListener('click', toggleThemeWithToast);
  els.sideSettingsBtn?.addEventListener('click', openSettingsModal);

  document.addEventListener('keydown', handleQuizExamKeydown);
}

async function bootstrap() {
  setTheme(getTheme());
  updateNavIconsAndBadge();
  bindGlobalEvents();

  try {
    await loadAllData();
    render();
  } catch (err) {
    console.error('Initialization failed:', err);
    els.main.innerHTML = `
      <div class="card empty-state" style="margin-top:40px;">
        <div class="empty-icon">${ICONS.bookOpen}</div>
        <p class="empty-title">题库数据加载失败</p>
        <p class="empty-desc">${escapeHtml(err.message)}。请通过本地静态服务器或 GitHub Pages / Cloudflare Pages 访问本站。</p>
        <button type="button" class="btn btn-primary btn-sm mt-8" id="btn-retry-load">重新加载</button>
      </div>
    `;
    document.getElementById('btn-retry-load')?.addEventListener('click', () => location.reload());
  }
}

bootstrap();
