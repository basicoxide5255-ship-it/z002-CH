// Static JSON question bank & mock exam loader (strictly relative paths)

export const ALL_MODULE_ID = 'all';
export const REAL_EXAM_MODULE_ID = 'real_exam';

export const MODULES = [
  { id: 'm1', code: '01', name: '中国哲学常识', shortName: '哲学', tagName: '中国哲学', file: './data/m1.json' },
  { id: 'm2', code: '02', name: '中国历史学常识', shortName: '历史', tagName: '中国历史', file: './data/m2.json' },
  { id: 'm3', code: '03', name: '中国文学常识', shortName: '文学', tagName: '中国文学', file: './data/m3.json' },
  { id: 'm4', code: '04', name: '中国艺术常识', shortName: '艺术', tagName: '中国艺术', file: './data/m4.json' },
  { id: 'm5', code: '05', name: '中国古代科技常识', shortName: '科技', tagName: '中国古代科技', file: './data/m5.json' }
];

export const MODULE_MAP = Object.fromEntries(MODULES.map((m) => [m.id, m]));

const dataStore = {
  loaded: false,
  allQuestions: [],
  realExamQuestions: [],
  questionMap: new Map(),
  moduleQuestions: new Map(),
  exams: []
};

export function isRealExamQuestion(q) {
  return Boolean(q && (q.isRealExam === true || (typeof q.examTag === 'string' && q.examTag.includes('真题'))));
}

function parseRealExamOrder(q) {
  const yearMatch = String(q.examTag || q.source || q.sourceQuote || '').match(/(20\d{2})/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : 0;
  const numMatch = String(q.sourceQuote || '').match(/第\s*(\d+)\s*题/);
  const num = numMatch ? parseInt(numMatch[1], 10) : 999;
  return { year, num };
}

async function fetchJson(relativeUrl) {
  const res = await fetch(relativeUrl, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`加载数据失败 (${res.status}): ${relativeUrl}`);
  }
  return res.json();
}

export async function loadAllData() {
  if (dataStore.loaded) return dataStore;

  const [moduleResults, rawExams] = await Promise.all([
    Promise.all(
      MODULES.map(async (mod) => {
        const raw = await fetchJson(mod.file);
        const list = Array.isArray(raw) ? raw : Array.isArray(raw?.questions) ? raw.questions : [];
        return { mod, list };
      })
    ),
    fetchJson('./data/exams.json')
  ]);

  dataStore.allQuestions = [];
  dataStore.realExamQuestions = [];
  dataStore.questionMap.clear();
  dataStore.moduleQuestions.clear();

  for (const { mod, list } of moduleResults) {
    const normalized = list.map((q) => ({
      ...q,
      module: q.module || mod.id,
      examTag: typeof q.examTag === 'string' ? q.examTag.trim() : '',
      subtopic: q.subtopic || mod.name,
      options: q.options || { A: '', B: '', C: '', D: '' },
      optionExplanations: q.optionExplanations || {},
      summary: q.summary || '',
      sourceQuote: q.sourceQuote || ''
    }));
    dataStore.moduleQuestions.set(mod.id, normalized);
    for (const q of normalized) {
      dataStore.allQuestions.push(q);
      dataStore.questionMap.set(q.id, q);
    }
  }

  dataStore.realExamQuestions = dataStore.allQuestions
    .filter(isRealExamQuestion)
    .sort((a, b) => {
      const oa = parseRealExamOrder(a);
      const ob = parseRealExamOrder(b);
      if (ob.year !== oa.year) return ob.year - oa.year;
      if (oa.num !== ob.num) return oa.num - ob.num;
      return String(a.id).localeCompare(String(b.id));
    });

  const examArray = Array.isArray(rawExams) ? rawExams : Array.isArray(rawExams?.exams) ? rawExams.exams : [];
  dataStore.exams = examArray.map((exam) => {
    let questions = [];
    if (Array.isArray(exam.questions) && exam.questions.length > 0) {
      questions = exam.questions;
    } else if (Array.isArray(exam.questionIds)) {
      questions = exam.questionIds.map((id) => dataStore.questionMap.get(id)).filter(Boolean);
    }
    const pointsPerQuestion = Number(exam.pointsPerQuestion) || 2;
    return {
      id: exam.id,
      title: exam.title || `试卷：${exam.id}`,
      subtitle: exam.subtitle || '模拟综合测试卷',
      pointsPerQuestion,
      maxScore: questions.length * pointsPerQuestion,
      questions
    };
  });

  dataStore.loaded = true;
  return dataStore;
}

export function getDataStore() {
  return dataStore;
}

export function getModuleQuestions(moduleId) {
  if (moduleId === ALL_MODULE_ID) return dataStore.allQuestions;
  if (moduleId === REAL_EXAM_MODULE_ID) return dataStore.realExamQuestions;
  return dataStore.moduleQuestions.get(moduleId) || [];
}

export function getRealExamQuestions() {
  return dataStore.realExamQuestions;
}

export function getQuestionById(qid) {
  return dataStore.questionMap.get(qid) || null;
}

/**
 * 判断 examTag 是否属于近三年高频考点（24年/25年/26年，或未标具体年份的高频真题标签）
 */
export function isRecentThreeYearsExamTag(tag) {
  if (!tag || typeof tag !== 'string') return false;
  const trimmed = tag.trim();
  if (!trimmed) return false;
  const match = trimmed.match(/(?:20)?(\d{2})(?:年|真题)/);
  if (match) {
    const yy = parseInt(match[1], 10);
    return yy >= 24 && yy <= 27;
  }
  return true;
}

export function shuffleArray(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
