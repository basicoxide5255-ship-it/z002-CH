# Z002 中华文化刷题本

一个支持**手机 / 平板 / 电脑**多设备高频刷题的纯静态 Web 应用（纯 HTML + CSS + 原生 JS，零构建、零外部依赖、全相对路径），可直接部署至 **GitHub Pages** 或 **Cloudflare Pages**。

本文档用于记录当前工程进度、目录规范、数据格式契约、OCR 讲义索引与复用工具命令，方便后续新开对话直接接手组卷、勘误与迭代。

---

## 一、当前项目进度

| 阶段 | 状态 | 说明 |
| :--- | :---: | :--- |
| 1. 纯静态移动端刷题网页搭建 | ✅ 已完成 | 浅色/夜间模式、五大模块抽题抽屉、三层逐项解析、答题卡、模拟卷计时算分、错题本自动收录与移出、题库检索与背题、JSON 备份导出/导入均已通过移动端浏览器自测（0 Console 报错） |
| 2. 讲义 PDF 本地 OCR 与分章 | ✅ 已完成 | `raw/source.pdf` 全本 146 页已通过带 OpenCV 有线表格还原的 RapidOCR 批量识别完毕，输出 `docs/_full_raw.md`、`_suspect_log.md` 及 13 个连续无漏页的分章 Markdown 文件 |
| 3. 通用 OCR 工具 GPU 加速升级 | ✅ 已完成 | `E:\0_Gemini\tools\ocr\.venv` 已升级为 CUDA 13 + cuDNN 9 GPU 加速版（RTX 3060 Laptop GPU 实测单页纯推理 `2.52s`），支持自动降级回限线程 CPU |
| 4. 五大模块正式题库生成与讲义精校 | ✅ 已完成 | `data/m1.json` ~ `data/m5.json` 已全部由正式题库替换完毕，合计 **510 题**（哲学 70 / 历史 150 / 文学 110 / 艺术 85 / 科技 95），均对照讲义原图核校 OCR 错漏并完成逐项精析与答案均衡校验 |
| 5. 前端综合刷题、无尽模式、多端响应式与键盘操控升级 | ✅ 已完成 | 新增主页「总题库 · 综合刷题」入口（混刷含模块归属标签）、防重复洗牌队列「无尽刷题」模式（含连对统计与本轮小结）、手机/平板/电脑三端响应式适配（左侧边栏、居中弹窗、宽屏右侧答题卡），以及全键盘无鼠操控（`↑↓` 平滑滚动、`←→` 循环预选、`1`~`4`/小键盘点一次预选同键二次确认、`Enter`/`Space` 确认与切题回顶、防输入框/弹窗误触），全流程浏览器自测均 0 Console 报错 |
| 6. 习题册题库扩充与前端历年真题专项升级 | ✅ 已完成 | 视觉直读 `raw/中华文化习题.pdf`（不使用 OCR）并顺序追加 2024–2026 三年《中华文化》单选真题 **60 题**（每年 20 题，严格剔除阅读理解）及五大模块去重配套习题 **246 题**（智能去重跳过 379 题），全库扩充至 **816 题**（原 510 题与 ID 100% 保持不变）；前端新增琥珀金/橙红色真题高亮徽章（覆盖刷题/模考/成绩回顾/错题本/题库）、主页「历年真题专项（仅刷真题）」入口（支持顺序、随机、无尽模式及动态进度）、题库「仅看历年真题」开关与错题本「历年真题」筛选 |
| 7. 模拟试卷正式编排（`data/exams.json`） | ⏳ 待进行 | 当前 `data/exams.json` 仍为早期按“每模块 4 题”编写的 2 套占位示例卷（仅引用各模块前几题，且 A/B 两卷有 15 题重合）；下一步可基于 816 题正式题库重新编排多套均衡、去重的正式模拟卷 |
| 8. 模拟卷验收与最终全量发布 | ⏳ 待进行 | 完成正式模拟卷编排与 `validate_data.py --strict-exams` 全量校验后，复测并推送最终版至 GitHub Pages / Cloudflare Pages |

---

## 二、目录结构与环境约定

### 1. 工程目录结构（`E:\0_Gemini\project\学\中华文化`）

```text
E:\0_Gemini\project\学\中华文化\
├── index.html                   # 单页入口（含首屏无闪烁主题初始化、手机底部导航与大屏左侧边栏）
├── css/
│   └── style.css                # Apple/Notion 极简现代风（浅色/深色模式，手机/平板/电脑三端响应式适配）
├── js/
│   ├── app.js                   # 主交互引擎（总题库综合刷题/历年真题专项/无尽模式洗牌队列/模拟/错题/题库/宽屏右侧答题卡/全键盘控制）
│   ├── data.js                  # 相对路径加载 ./data/m1.json~m5.json 与 ./data/exams.json（支持全库汇总、真题专项排序与模块标签）
│   ├── storage.js               # localStorage 持久化（进度、错题、收藏、模考、主题、备份导入导出）
│   └── icons.js                 # 极简线性 SVG 图标集
├── data/                        # 【核心数据层】总计 816 道正式题（原讲义 510 + 历年真题 60 + 配套习题 246）+ 模拟卷配置
│   ├── m1.json                  # 01 中国哲学常识（175 题，m1-q001 ~ m1-q175，含 10 道真题 + 95 道配套题）
│   ├── m2.json                  # 02 中国历史学常识（259 题，m2-q001 ~ m2-q259，含 13 道真题 + 96 道配套题）
│   ├── m3.json                  # 03 中国文学常识（140 题，m3-q001 ~ m3-q140，含 15 道真题 + 15 道配套题）
│   ├── m4.json                  # 04 中国艺术常识（128 题，m4-q001 ~ m4-q128，含 11 道真题 + 32 道配套题）
│   ├── m5.json                  # 05 中国古代科技常识（114 题，m5-q001 ~ m5-q114，含 11 道真题 + 8 道配套题）
│   └── exams.json               # 模拟试卷（当前仍为 2 套占位示例卷，待基于 816 题正式编排）
├── raw/                         # [git ignored] 原始 PDF（source.pdf 讲义 146 页；中华文化习题.pdf 习题册 90 页）
├── docs/                        # [git ignored] OCR 文本总稿、疑点日志与 13 个已精校分章 Markdown
├── scripts/                     # [git ignored] OCR、切分、查图、习题追加与题库校验脚本
│   ├── ocr_pdf.py               # GPU/CPU 自动适配 + OpenCV 有线表格还原 OCR 脚本
│   ├── split_chapters.py        # 初始切分脚本（警告：会覆盖 docs/m*.md，禁止对已精校分章重跑）
│   ├── render_page.py           # 单页渲染核图脚本（输出到 temp/page_<N>.png）
│   ├── render_wb.py             # 习题册分页渲染为轻量灰度 JPEG 脚本（输出到 temp_wb/，中文路径安全）
│   ├── append_questions.py      # 题库只追加导入与字段校验脚本（保障旧题与 ID 零改动）
│   └── validate_data.py         # 全库 JSON、真题完整度、模拟卷引用完整性与 temp/temp_wb 清理状态一键校验脚本
├── temp/                        # [git ignored] 临时原图核查目录（日常保持为空）
├── .gitignore                   # 已忽略 *.pdf、raw/、docs/、scripts/、temp/、temp_wb/，仅发布静态网页文件
├── .nojekyll                    # 告知 GitHub Pages 跳过 Jekyll 构建，直接发布纯静态文件
└── README.md                    # 本项目说明与新对话接手文档
```

### 2. 独立通用 OCR 环境（跨项目复用）

- **固定路径**：`E:\0_Gemini\tools\ocr\.venv`（该目录下仅保留 `.venv`，禁止放入任何项目脚本、日志或输出文件）
- **Python 解释器**：`E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe`（Python 3.14.2）
  - *注：因目录已由 `E:\Gemini` 改名为 `E:\0_Gemini`，如需通过 pip 安装包，请务必使用 `E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe -m pip ...` 而非直接调用 `Scripts\pip.exe`。*
- **已装核心依赖**：`rapidocr-onnxruntime 1.2.3`、`onnxruntime-gpu 1.32.0`、`nvidia-cublas`、`nvidia-cuda-runtime`、`nvidia-cufft`、`nvidia-cudnn-cu13`、`pymupdf 2.2`、`Pillow 13.0`、`opencv-python 5.1.0`
- **中文路径安全原则**：所有脚本均通过 `Path.read_bytes()` + `pymupdf` 内存字节流 + `Pillow`/`NumPy` 内存处理，禁止对含中文路径调用 `cv2.imread`。

---

## 三、题库与模拟卷统一 JSON 格式契约

前端通过 `js/data.js` 动态加载 `./data/m1.json` ~ `./data/m5.json`（JSON 数组）及 `./data/exams.json`。**后续扩充、勘误或组卷必须严格遵守以下结构**：

### 1. 单题结构（`data/m1.json` ~ `data/m5.json`）

```json
{
  "id": "m1-q001",
  "module": "m1",
  "subtopic": "先秦道家学派",
  "examTag": "26年考点",
  "question": "题干内容？",
  "options": {
    "A": "选项A内容",
    "B": "选项B内容",
    "C": "选项C内容",
    "D": "选项D内容"
  },
  "answer": "B",
  "summary": "一句话核心正确结论。",
  "optionExplanations": {
    "A": "A项实际对应的正确知识或错因。",
    "B": "正确。B项（正确答案）的详细解释。",
    "C": "C项实际对应的正确知识或错因。",
    "D": "D项实际对应的正确知识或错因。"
  },
  "sourceQuote": "讲义原文摘录或真题/习题册出处……",
  "isRealExam": false,
  "source": "习题册"
}
```

**字段约束与出题质量规范：**
- `id`：`m{1~5}-q{三位序号}`，如 `m1-q001`、`m2-q042`，模块内必须从 `001` 起严格连续且全库唯一。
- `module`：`m1`（哲学）/ `m2`（历史）/ `m3`（文学）/ `m4`（艺术）/ `m5`（科技）。
- `subtopic`：简洁小节知识点标签，显示在题干上方。
- `examTag`：
  - **讲义高频考点**：单年份写 `"24年考点"` / `"25年考点"` / `"26年考点"`，多年度高频考点统一合并写作 `"24/25年考点"`、`"24/26年考点"`、`"25/26年考点"`、`"24/25/26年考点"`（仅在末尾保留一个 `年` 字）；无考点标记时填空字符串 `""`。
  - **历年真题原题**：统一写作 `"2026真题"` / `"2025真题"` / `"2024真题"`，与普通讲义考点标签区分，前端会自动渲染琥珀金/橙红色真题高亮徽章。
  - *前端筛选机制*：`js/data.js` 中 `isRealExamQuestion()` 判断 `q.isRealExam === true` 或 `q.examTag` 含 `"真题"`；`isRecentThreeYearsExamTag()` 用正则 `/(?:20)?(\d{2})(?:年|真题)/` 匹配两位年份并判断 `24 <= yy <= 27`。
- `isRealExam` / `source`（新增题目字段，旧 510 题向后兼容无需补填）：真题设 `"isRealExam": true`、`"source": "2026真题"`（对应 2025 / 2024 年）；习题册配套题设 `"isRealExam": false`、`"source": "习题册"`。
- `answer`：模块内 `A` / `B` / `C` / `D` 作为正确答案的比例尽量接近 `1:1:1:1`。
- `optionExplanations`：**A/B/C/D 四项必须齐全**。正确项统一以 `正确。` 开头（前端逐项精析会自动用浅绿底色 + `✓` 高亮）；三个错误项必须设计为同朝代/同类高混淆度强干扰项，并在解析中明确交代其真实对应知识点或错因，禁止写“干扰项/表述错误”等空话。
- `sourceQuote`：讲义题摘录对应讲义原文 1~2 句，真题与配套习题注明年份/章节与题号并可附讲义对应依据。

### 2. 模拟试卷结构（`data/exams.json`）

支持通过 `questionIds` 引用 `m1~m5` 中的题目（推荐，错题可无缝联动错题本与题库），也兼容直接内联 `questions` 数组：

```json
[
  {
    "id": "exam1",
    "title": "模拟试卷一",
    "subtitle": "全模块均衡自测 · A 卷",
    "pointsPerQuestion": 2,
    "questionIds": ["m1-q001", "...共 20 题..."]
  }
]
```

**模拟卷编排与前端行为说明：**
- 前端 `js/data.js` 会按 `questions.length * pointsPerQuestion` **动态计算试卷满分**（不硬编码 20 题 / 40 分），但建议常规模拟卷保持 20 题 × 2 分 = 40 分（或按真题题量统一）。
- 前端解析 `questionIds` 时会自动 `.filter(Boolean)` 静默丢弃不存在的题号；每次修改 `data/exams.json` 后务必运行 `scripts/validate_data.py --strict-exams`，确保所有题号有效、卷内无重复且跨卷不重合。

---

## 四、已 OCR 讲义分章索引（13 份，覆盖 PDF 第 1–146 页）

全本 146 页已切分为以下 13 个连续无漏页、无重复页、不截断跨页表格的 Markdown 文件，每页顶部均有 `<!-- PDF_PAGE: N -->` 物理页码标记：

| 对应题库 | 当前题量（原+真题+习题） | 分章文件 | 涵盖讲义章节 | PDF 页码范围 | 页数 |
| :---: | :---: | :--- | :--- | :---: | ---: |
| `m1.json` | 175 题（70+10+95） | `docs/m1_philosophy.md` | 第一部分：中国哲学常识（含第 1 页目录） | 1–13 | 13 |
| `m2.json` | 259 题（150+13+96） | `docs/m2_history_01_officials_keju.md` | 第二部分：1.古代职官与科举 | 14–27 | 14 |
| `m2.json` | ↗ | `docs/m2_history_02_etiquette_life.md` | 第二部分：2.古代礼俗与称谓、3.古代衣食住行 | 28–40 | 13 |
| `m2.json` | ↗ | `docs/m2_history_03_military_economy.md` | 第二部分：4.古代军事战争、5.古代经济发展 | 41–50 | 10 |
| `m2.json` | ↗ | `docs/m2_history_04_books_modern.md` | 第二部分：6.古代图书文物、7.近现代史学常识 | 51–63 | 13 |
| `m3.json` | 140 题（110+15+15） | `docs/m3_literature_01_early.md` | 第三部分：春秋战国至魏晋南北朝 | 64–74 | 11 |
| `m3.json` | ↗ | `docs/m3_literature_02_tang_yuan.md` | 第三部分：隋唐至元朝 | 75–81 | 7 |
| `m3.json` | ↗ | `docs/m3_literature_03_ming_epics.md` | 第三部分：明清至当代、2.文学总集、3.民族史诗 | 82–89 | 8 |
| `m4.json` | 128 题（85+11+32） | `docs/m4_art_01_visual_arch.md` | 第四部分：1.书法、2.绘画、3.雕塑、4.建筑 | 90–105 | 16 |
| `m4.json` | ↗ | `docs/m4_art_02_music_folk.md` | 第四部分：5.音乐、6.戏剧、7.民俗 | 106–112 | 7 |
| `m5.json` | 114 题（95+11+8） | `docs/m5_tech_01_astro_math.md` | 第五部分：1.天文历法与算学 | 113–125 | 13 |
| `m5.json` | ↗ | `docs/m5_tech_02_geo_agri.md` | 第五部分：2.地理舆图、3.农业水利 | 126–136 | 11 |
| `m5.json` | ↗ | `docs/m5_tech_03_med_invention.md` | 第五部分：4.医学、5.科技发明 | 137–146 | 10 |

**讲义维护与避坑提醒：**
1. **⚠️ 严禁随意重新运行 `scripts/split_chapters.py`**：`docs/_full_raw.md` 仍是最初的原始 OCR 稿，而上述 13 份分章讲义在出题期间已做过大量人工原图精校（原第 `35–38` 页服饰配图重复列、第 `91`/`97–98` 页畸形坏表均已彻底清理重建，`m3`~`m5` 全部 8 份分章合计完成 79 页逐页原图纠错）。若重跑切分脚本，会直接用未校对的原始文本覆盖全部人工修订成果！
2. **跨页边界衔接**：PDF 第 `74` 页末尾仅含 `(4)唐朝` 标题（正文始于第 `75` 页）；PDF 第 `82` 页上半页含元代关汉卿/马致远表格，下半页开始明朝《三国演义》跨页表（连至第 `83` 页）。
3. **后续勘误核查**：刷题或增补题目时若仍发现疑似 OCR 遗漏、生僻字或专名存疑，可先查 `docs/_suspect_log.md`，再用 `scripts/render_page.py <页码>` 导出原图核对并同步修订对应分章 `.md`，核对后务必删除 `temp/` 中的临时图片。

---

## 五、常用命令速查

### 1. 一键校验全库题库、模拟卷与 `temp/` / `temp_wb/` 状态
```powershell
# 校验 m1~m5 全部 816 题（含 60 道真题完整度与阅读题排查）、exams.json 引用完整性与临时目录清理状态
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\validate_data.py

# 正式编排完 exams.json 后，开启严格模式（禁止跨试卷重复引用同一道题）
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\validate_data.py --strict-exams

# 仅校验指定模块并跳过模拟卷
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\validate_data.py --modules m3,m4,m5 --skip-exams
```

### 2. 按页渲染原图核对生僻字/漏字
```powershell
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\render_page.py 68
# 输出至 temp\page_68.png，核对完记得删除以保持 temp\ 为空
```

### 3. 运行 OCR 脚本（后续复用于其他扫描版 PDF）
```powershell
# 默认自动启用 GPU（CUDA -> DirectML -> CPU 自动降级），GPU 下自动限制并发 1~2 防爆显存
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\ocr_pdf.py --pdf raw\source.pdf --pages 68 --debug

# 自动对齐书底印刷页码
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\ocr_pdf.py --printed-pages 67,43,110 --debug

# 强制 CPU 限线程模式批量跑全本
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\ocr_pdf.py --device cpu --workers 4 --start 1 --end 146 --out docs\_full_raw.md --suspect-log docs\_suspect_log.md
```

### 4. 本地预览刷题网页
因浏览器安全策略限制 `file://` 下无法 `fetch` 本地 JSON，请在项目根目录启动任意本地静态服务器：
```powershell
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe -m http.server 4173
# 浏览器打开 http://127.0.0.1:4173/
```

---

## 六、前端数据存储与 GitHub Pages（`github.io`）部署指南

### 1. 前端本地数据存储
- **`localStorage` 键名**：
  - `z002_theme`：主题偏好（`light` / `dark`）
  - `z002_quiz_state_v1`：答题历史、错题本（含错误次数）、收藏列表、各模块顺序刷题进度、模拟卷最高分及偏好开关（支持设置页一键 JSON 导出/导入备份）
- **旧占位版缓存提示**：若此前在浏览器用每模块 5 道占位示例题测过页面，`z002_quiz_state_v1` 中保存的 `m1-q001`~`m5-q005` 旧答题/错题记录在换入 510 题正式版后会直接对应到同 ID 的正式新题；首次切换正式题库建议在设置页点击一次「清空全部学习记录」。
- **题目 ID 稳定性**：后续勘误时**切勿修改已有题目的 `id`**，新增题目请顺延编号，否则用户浏览器 `localStorage` 中的错题与做题进度将无法对应。

#### 电脑端刷题 / 模考键盘快捷键
- **`↑` / `↓`**：平滑向上 / 向下滚动主内容区（支持长按连续滚动，便于阅读长解析）。
- **`←` / `→`**：本题未锁定时，在 `A` / `B` / `C` / `D` 四个选项间循环切换「靛蓝预选焦点」（不直接提交）。
- **`1` ~ `4`（含小键盘 `Numpad1` ~ `Numpad4`）**：点一次预选对应选项（`A`~`D`），再次按下同一数字键立即确认提交；按不同数字键则切换预选。
- **`Enter` / `Space`**：未提交且已预选时立即确认提交；已提交后再次按下直接进入下一题并自动回顶、清空预选状态（已阻止 `Space` 默认翻页）。
- **防误触机制**：输入框聚焦或弹窗打开时自动暂停刷题快捷键（`Esc` 关闭弹窗），鼠标点击与手机触屏保持单次点选即提交体验。

### 2. 当前项目已绑定的 GitHub Pages 信息
- **Git 远程仓库（`origin`）**：https://github.com/basicoxide5255-ship-it/z002-CH.git（分支：`main`）
- **线上刷题链接**：https://basicoxide5255-ship-it.github.io/z002-CH/
- **Pages 设置页**：https://github.com/basicoxide5255-ship-it/z002-CH/settings/pages
- **发布范围说明**：仓库内全部资源采用相对路径（`./css/style.css`、`./js/app.js`、`./data/*.json`），无需构建步骤；`.gitignore` 已自动排除 `*.pdf`、`raw/`、`docs/`、`scripts/`、`temp/`、`temp_wb/`，根目录 `.nojekyll` 可跳过 Jekyll 解析加快部署。

### 3. 日常更新题库/前端并同步到 `github.io`
修改 `data/m1.json`~`m5.json`、`data/exams.json` 或前端文件后，按以下顺序发布：

```powershell
# 1. 先进入项目根目录并执行全量校验（确保 JSON 语法与题号引用无误）
cd E:\0_Gemini\project\学\中华文化
E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\validate_data.py

# 2. 查看待提交变更并推送到 GitHub
git status
git add .
git commit -m "更新题库或模拟卷"
git push
```

- 推送后等待约 **1～2 分钟**，GitHub Pages 会自动重新部署；刷新网页（必要时 `Ctrl + F5` 强刷）即可看到最新内容，浏览器本地刷题进度和错题本不会丢失。
- 若曾在 GitHub 网页端直接编辑过文件，下次本地 `git push` 前请先执行一次 `git pull` 同步远程改动。

### 4. 从零首次把项目放到 `github.io` 的完整步骤（新仓库/迁移复用）

1. **在 GitHub 新建空仓库**
   - 点击右上角 **`+` → `New repository`**，**Visibility** 选择 **Public**（免费账号需公开仓库才能启用 GitHub Pages）。
   - 仓库名填英文（如 `z002-CH`），最终链接为 `https://<你的用户名>.github.io/<仓库名>/`；若想直接用根域名 `https://<你的用户名>.github.io/`，仓库名需填 `<你的用户名>.github.io`。
   - 下方 `Add a README`、`.gitignore` **全部保持不勾选**，避免首次推送冲突。

2. **准备忽略规则与 `.nojekyll`**
   - 确认根目录已有 `.gitignore`（排除 `raw/`、`docs/`、`scripts/`、`temp/` 等非网页大文件）。
   - 确认根目录有空文件 `.nojekyll`（跳过 GitHub Pages 默认的 Jekyll 处理，直接发布纯静态文件）。

3. **本地初始化 Git 并首次推送**
   ```powershell
   cd E:\0_Gemini\project\学\中华文化
   git init -b main
   git add .
   git status   # 确认只包含 index.html、css/、js/、data/ 等静态文件，不含 raw/
   git commit -m "Initial deploy: Z002 Chinese Culture Quiz"
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
   > **首次登录避坑提示**：首次 `git push` 需在 Windows 本地交互式终端（PowerShell / CMD）中执行，以正常弹出 **Git Credential Manager** 浏览器授权窗口（点击 *Sign in with your browser* 完成认证）；不要在非交互式后台终端中首次登录，否则可能因无法弹窗而卡住或报错 `Cannot prompt because user interactivity has been disabled`。若使用传统 CMD 跨盘符切换目录，请写成 `cd /d E:\0_Gemini\project\学\中华文化`。

4. **在 GitHub 开启 Pages**
   - 打开仓库 **Settings → Pages**。
   - 在 **Build and deployment** 下将 **Source** 设为 `Deploy from a branch`，**Branch** 选择 `main`，右侧目录选 `/ (root)`，点击 **Save**。
   - **Custom domain** 保持留空（使用免费 `github.io` 域名无需填写），**Enforce HTTPS** 保持勾选。
   - 等待 1～2 分钟刷新该页面，顶部出现 `Your site is live at ...` 提示后即可通过 `https://<你的用户名>.github.io/<仓库名>/` 访问（电脑与手机浏览器均可直接打开）。

---

## 七、新对话快速接手提示词模板

### 模板 A：正式编排模拟试卷（当前下一步）
> 请先阅读项目根目录的 `README.md` 了解当前 816 题正式题库结构、`data/exams.json` 格式契约与校验方式。接下来请基于 `data/m1.json` ~ `data/m5.json` 的现有题目，重新编排并替换 `data/exams.json` 中的占位模拟卷：设计 **10 套**正式模拟试卷（每套 20 题、每题 2 分、满分 40 分），按五大模块合理配比（如哲学 3 / 历史 6 / 文学 4 / 艺术 3 / 科技 4，可根据考情微调），兼顾近三年真题考点与知识点覆盖，确保**卷内与跨卷均无重复题目**。写入完成后运行 `E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\validate_data.py --strict-exams` 通过全量校验并汇报各套试卷的模块与考点分布。

### 模板 B：题库勘误、扩充或前端迭代
> 请先阅读项目根目录的 `README.md` 了解目录结构、JSON 字段规范、讲义索引与避坑提醒（注意切勿重跑 `scripts/split_chapters.py` 覆盖已精校讲义）。接下来请帮我完成以下修改：[在此填写要勘误的题号 / 要扩充的模块与题量 / 前端交互优化需求]。如涉及讲义原文核查，请用 `E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\render_page.py <页码>` 查图并在核对后清理 `temp/`；修改数据后请运行 `E:\0_Gemini\tools\ocr\.venv\Scripts\python.exe scripts\validate_data.py` 校验通过。
