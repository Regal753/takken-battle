"use strict";

(() => {
  const VOCABULARY_EXPECTED_QUESTIONS = 158;
  const VOCABULARY_EXPECTED_TOPICS = 10;
  // A partial bank load is not an empty learner session. Stop before loadState()
  // normalizes unknown IDs and the initial autosave can replace a saved queue.
  const sprintBankAtBoot = window.TAKKEN_SUBJECT_SPRINT_BANK;
  const missingQuestionBanks = [
    ["事例実戦", window.TAKKEN_CASE_EXAM_BANK?.forms?.[0]?.questions?.length === 50],
    ["令和実戦", window.TAKKEN_REIWA_EXAM_BANK?.forms?.length === 3 &&
      window.TAKKEN_REIWA_EXAM_BANK.forms.every(form => form.questions?.length === 50)],
    ["間隔復習", typeof window.TAKKEN_SPACED_REVIEW?.fromHistory === "function"],
    ["試験カテゴリ", Boolean(window.TAKKEN_EXAM_DAILY_COVERAGE?.PRICE_IDS?.length === 4)],
    ["権利の条件判断", window.TAKKEN_RIGHTS_TRANSFER_BANK?.QUESTIONS?.length === 6],
    ["計算・金額", window.TAKKEN_CALCULATION_DRILL?.QUESTIONS?.length === 35],
    ["基礎の実践", window.TAKKEN_PRACTICAL_VARIATIONS?.QUESTIONS?.length === 180],
    ["業法の旧問", window.TAKKEN_BUSINESS_FULLSCORE_BANK?.QUESTIONS?.length === 134],
    ["業法の高難度", window.TAKKEN_BUSINESS_HARD_BANK?.QUESTIONS?.length === 180],
    ["保証協会", window.TAKKEN_GUARANTEE_ASSOCIATION_DRILL?.QUESTIONS?.length === 33],
    ["法令上の制限", window.TAKKEN_RESTRICTIONS_AUTHORED_BANK?.QUESTIONS?.length === 72],
    ["税", window.TAKKEN_TAX_AUTHORED_BANK?.QUESTIONS?.length === 24],
    ["用語の意味", Array.isArray(window.TAKKEN_VOCABULARY_BANK?.QUESTIONS) &&
      window.TAKKEN_VOCABULARY_BANK.QUESTIONS.length === VOCABULARY_EXPECTED_QUESTIONS &&
      window.TAKKEN_VOCABULARY_BANK.MEANING_QUESTIONS?.length === VOCABULARY_EXPECTED_QUESTIONS &&
      Array.isArray(window.TAKKEN_VOCABULARY_BANK.TOPICS) &&
      window.TAKKEN_VOCABULARY_BANK.TOPICS.length === VOCABULARY_EXPECTED_TOPICS &&
      window.TAKKEN_VOCABULARY_BANK.LEGAL_BASELINE === "2026-04-01"],
    ["2026法改正ノック", window.TAKKEN_REFORM_2026_BANK?.VERSION === 1 &&
      window.TAKKEN_REFORM_2026_BANK?.LEGAL_BASELINE === "2026-04-01" &&
      Array.isArray(window.TAKKEN_REFORM_2026_BANK?.QUESTIONS) && window.TAKKEN_REFORM_2026_BANK.QUESTIONS.length > 0 &&
      Array.isArray(window.TAKKEN_REFORM_2026_BANK?.TOPICS) && window.TAKKEN_REFORM_2026_BANK.TOPICS.length > 0],
    ["2026法改正ノックの出題", window.TAKKEN_REFORM_2026_QUEUE?.VERSION === 1 &&
      typeof window.TAKKEN_REFORM_2026_QUEUE?.buildQueue === "function"],
    ["科目別ノック", sprintBankAtBoot?.QUESTIONS?.length === 198 &&
      sprintBankAtBoot?.LEGAL_BASELINE === "2026-04-01" &&
      typeof sprintBankAtBoot?.presentQuestion === "function" &&
      typeof sprintBankAtBoot?.diversify === "function"]
  ].filter(([, ready]) => !ready).map(([label]) => label);
  function showBankLoadRecovery(missingBanks) {
    const recovery = document.createElement("section");
    recovery.id = "bankLoadRecovery";
    recovery.className = "bank-load-recovery";
    recovery.setAttribute("role", "alert");
    recovery.innerHTML = '<h1 tabindex="-1">問題集を読み込めませんでした</h1>' +
      '<p id="bankLoadDetail"></p>' +
      '<p>学習画面を停止し、端末のセーブを変更せず保護しています。最初からやり直す必要はありません。</p>' +
      '<p>通信状態を確認して再読み込みしてください。問題集が戻ると、保存済みの続きから再開できます。</p>' +
      '<button id="bankLoadRetry" type="button">もう一度読み込む</button>';
    recovery.querySelector("#bankLoadDetail").textContent =
      `${missingBanks.join("・")}の読み込みが完了していません。`;
    document.querySelector(".app-root")?.setAttribute("hidden", "");
    document.body.prepend(recovery);
    recovery.querySelector("#bankLoadRetry").addEventListener("click", () => window.location.reload());
    recovery.querySelector("h1").focus();
  }
  if (missingQuestionBanks.length) {
    showBankLoadRecovery(missingQuestionBanks);
    return;
  }
  const URL_PARAMS = new URLSearchParams(window.location.search);
  const PUBLIC_STATIC_MODE =
    document.querySelector('meta[name="takken-runtime"]')?.content === "public-static";
  const REVIEW_MODE = URL_PARAMS.has("review") || URL_PARAMS.has("sandbox");
  const REVIEW_NAMESPACE = REVIEW_MODE
    ? String(URL_PARAMS.get("review") || URL_PARAMS.get("sandbox") || "default").replace(/[^a-z0-9-]/gi, "").slice(0, 24)
    : "";
  const STORAGE_ID = `takken-battle-study-clean-v2-hard${REVIEW_MODE ? `-review-${REVIEW_NAMESPACE || "default"}` : ""}`;
  const STORAGE_NOTICE_ID = `takken-storage-notice:${STORAGE_ID}`;
  const STORAGE_PERSIST_ATTEMPT_ID = `takken-storage-persist-attempt:${STORAGE_ID}`;
  const BACKUP_REMINDER_AGE_MS = 7 * 86400000;
  const UNEXPORTED_NOTICE_PREFIX = "unexported:";
  let pendingUnexportedReminder = "";
  const EVENT_OUTBOX_ID = `${STORAGE_ID}-event-outbox`;
  const CLEAR_RECALL_MIN_INTERVAL_MS = 12 * 60 * 60 * 1000;
  const SAVE_STORE = window.TAKKEN_SAVE_STORE;
  const SPACED_REVIEW = window.TAKKEN_SPACED_REVIEW;
  const STATE_SYNC = window.TAKKEN_STATE_SYNC;
  const OFFICIAL_EXAM_DATA = window.TAKKEN_OFFICIAL_EXAMS;
  const OFFICIAL_LAW_BASELINE = window.TAKKEN_OFFICIAL_LAW_BASELINE;
  const OFFICIAL_TOPIC_MAP = window.TAKKEN_OFFICIAL_TOPIC_MAP;
  const CALCULATION_DRILL = window.TAKKEN_CALCULATION_DRILL;
  const CALCULATION_QUESTIONS = CALCULATION_DRILL?.QUESTIONS || [];
  const CALCULATION_QUESTION_BY_ID = Object.fromEntries(
    CALCULATION_QUESTIONS.map((item) => [item.id, item])
  );
  const CALCULATION_QUESTION_IDS = Object.freeze(CALCULATION_QUESTIONS.map((item) => item.id));
  const PRACTICAL_VARIATIONS = window.TAKKEN_PRACTICAL_VARIATIONS;
  const BUSINESS_MASTERY = window.TAKKEN_BUSINESS_MASTERY;
  const BUSINESS_KNOCK = window.TAKKEN_BUSINESS_KNOCK;
  const BUSINESS_PACE = window.TAKKEN_BUSINESS_PACE;
  const BUSINESS_FULLSCORE_BANK = window.TAKKEN_BUSINESS_FULLSCORE_BANK;
  const BUSINESS_HARD_BANK = window.TAKKEN_BUSINESS_HARD_BANK;
  const GUARANTEE_ASSOCIATION_DRILL = window.TAKKEN_GUARANTEE_ASSOCIATION_DRILL;
  const SUBJECT_SPRINT_BANK = window.TAKKEN_SUBJECT_SPRINT_BANK;
  const VOCABULARY_BANK = window.TAKKEN_VOCABULARY_BANK;
  const REFORM_2026_BANK = window.TAKKEN_REFORM_2026_BANK;
  const REFORM_2026_QUEUE = window.TAKKEN_REFORM_2026_QUEUE;
  const RESTRICTIONS_AUTHORED_BANK = window.TAKKEN_RESTRICTIONS_AUTHORED_BANK;
  const TAX_AUTHORED_BANK = window.TAKKEN_TAX_AUTHORED_BANK;
  const DAILY_COVERAGE = window.TAKKEN_EXAM_DAILY_COVERAGE;
  const RIGHTS_TRANSFER = window.TAKKEN_RIGHTS_TRANSFER_BANK;
  const PASS_READINESS = window.TAKKEN_PASS_READINESS;
  const EXAM_CURRENT_YEAR = window.TAKKEN_EXAM_CURRENT_YEAR_2026;
  const PRACTICAL_QUESTIONS = PRACTICAL_VARIATIONS?.QUESTIONS || [];
  const PRACTICAL_QUESTION_BY_ID = Object.fromEntries(
    PRACTICAL_QUESTIONS.map((item) => [item.id, item])
  );
  const PRACTICAL_QUESTION_IDS = Object.freeze(PRACTICAL_QUESTIONS.map((item) => item.id));
  const BUSINESS_FULLSCORE_BANK_ID = "business-fullscore";
  const GUARANTEE_SPECIAL_BANK_ID = "guarantee-association-special";
  const SUBJECT_SPRINT_BANK_ID = "subject-sprint";
  const VOCABULARY_BANK_ID = "vocabulary";
  const REFORM_2026_BANK_ID = "reform2026";
  const LEGACY_PRACTICAL_BANK_ID = "legacy-practical";
  const BUSINESS_FULLSCORE_EXPECTED_QUESTIONS = 134;
  const BUSINESS_HARD_EXPECTED_QUESTIONS = 180;
  const BUSINESS_HARD_CANONICAL_IDS = Object.freeze([
    ...Array.from({ length: 60 }, (_, index) => `hard54-${String(index + 1).padStart(3, "0")}`),
    ...Array.from({ length: 120 }, (_, index) => `hard55-${String(index + 1).padStart(3, "0")}`)
  ]);
  const isHardBusinessQuestionId = (id) => BUSINESS_HARD_CANONICAL_IDS.includes(id);
  const GUARANTEE_SPECIAL_EXPECTED_QUESTIONS = 33;
  const SUBJECT_SPRINT_EXPECTED_QUESTIONS = 198;
  const SUBJECT_SPRINT_RESTRICTIONS_SESSION_SIZE = 20;
  const SUBJECT_SPRINT_TAX_SESSION_SIZE = 10;
  const SUBJECT_SPRINT_TAX_TOPICS = Object.freeze({
    authored: Object.freeze({ id: "authored", label: "税の新作24問", sourceQuestionIds: Object.freeze([...(TAX_AUTHORED_BANK?.QUESTION_IDS || [])]) })
  });
  const RESTRICTION_EXAM_SESSION_SIZE = 8;
  const RESTRICTION_EXAM_TARGET_MINUTES = 12;
  const RESTRICTION_EXAM_TARGET_MS = RESTRICTION_EXAM_TARGET_MINUTES * 60 * 1000;
  const RESTRICTION_EXAM_TARGET_GROUNDED = 7;
  const RESTRICTION_GROUNDING_AXES = Object.freeze([
    Object.freeze({ id: "area", label: "区域・対象" }),
    Object.freeze({ id: "action", label: "行為" }),
    Object.freeze({ id: "actor", label: "主体・手続" }),
    Object.freeze({ id: "threshold", label: "数値・期限" })
  ]);
  const RESTRICTION_PRECISION_SOURCE_IDS = Object.freeze([
    "rs015", "rs016", "rs017", "rs018", "rs019", "rs020", "rs021", "rs022"
  ]);
  const RESTRICTION_AUTHORED_SOURCE_IDS = Object.freeze(
    Array.isArray(RESTRICTIONS_AUTHORED_BANK?.QUESTION_IDS) ? RESTRICTIONS_AUTHORED_BANK.QUESTION_IDS : []
  );
  const authoredRestrictionIds = (topicId) => Object.freeze(
    Array.isArray(RESTRICTIONS_AUTHORED_BANK?.TOPIC_SOURCE_IDS?.[topicId])
      ? RESTRICTIONS_AUTHORED_BANK.TOPIC_SOURCE_IDS[topicId]
      : []
  );
  const EXAM_PROFILE_GENERAL = "general";
  const EXAM_PROFILE_FIVE_EXEMPT = "fiveExempt";
  const EXAM_PROFILE_IDS = new Set([EXAM_PROFILE_GENERAL, EXAM_PROFILE_FIVE_EXEMPT]);
  const INTERNAL_MOCK_EVIDENCE_VERSION = 2;
  const CURRENT_LAW_GATE_IDS = Object.freeze(["b020", "b040"]);
  const CURRENT_LAW_GATE_CLUSTERS = Object.freeze([
    "management-disclosure",
    "signage",
    "important-matters",
    "land-regulation"
  ]);
  const JST_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const BUSINESS_KNOCK_MODES = Object.freeze(["weak-due", "untouched", "unit", "all-random"]);
  const BUSINESS_KNOCK_SIZES = Object.freeze([10, 20, 50, 100]);
  const CURRENT_LAW_DELTA_QUESTION_MAP = Object.freeze({
    "2016-q30": "bf-business-book-07-supplement-bs018-01",
    "2021-10-q41": "bf-business-book-07-supplement-bs018-02"
  });
  const BUSINESS_DIAGNOSTIC_LABELS = Object.freeze({
    subject: "主体",
    timing: "時点",
    counterparty: "相手方",
    number: "数値",
    "principle-exception": "原則例外",
    "article-35": "35条",
    "article-37": "37条",
    "eight-restrictions": "8種",
    "transaction-type": "取引類型",
    amendment: "改正"
  });
  const BUSINESS_DIAGNOSTIC_TAGS = new Set(
    (Array.isArray(BUSINESS_FULLSCORE_BANK?.ALLOWED_DIAGNOSTIC_TAGS)
      ? BUSINESS_FULLSCORE_BANK.ALLOWED_DIAGNOSTIC_TAGS
      : Object.keys(BUSINESS_DIAGNOSTIC_LABELS))
      .map(String)
      .filter((tag) => Boolean(BUSINESS_DIAGNOSTIC_LABELS[tag]))
  );
  const normalizeFullScoreQuestion = (item) => {
    const choices = Array.isArray(item?.choices) ? item.choices.map(String) : [];
    const answer = Number(item?.answer);
    const reasoning = Array.isArray(item?.reasoningSteps)
      ? item.reasoningSteps.map((step) => typeof step === "string" ? step : String(step?.text || step?.body || "")).filter(Boolean)
      : [];
    const sourceUrls = Array.isArray(item?.sourceUrls)
      ? item.sourceUrls.map(String).filter(Boolean)
      : item?.sourceUrl ? [String(item.sourceUrl)] : [];
    if (
      !item || !String(item.id || "") || !String(item.unitId || "") ||
      !String(item.text || "") || choices.length !== 4 ||
      !Number.isInteger(answer) || answer < 0 || answer > 3
    ) return null;
    return Object.freeze({
      ...item,
      id: String(item.id),
      scopeId: "business",
      unitId: String(item.unitId),
      unitLabel: String(item.unitLabel || item.unitId),
      unitPage: Math.max(0, Number(item.unitPage || item.page) || 0),
      text: String(item.text),
      choices: Object.freeze(choices),
      answer,
      explain: String(item.explain || reasoning[0] || "正解肢と各肢の根拠を確認する。"),
      statementExplanations: Object.freeze(
        (Array.isArray(item.statementExplanations) ? item.statementExplanations :
          Array.isArray(item.choiceExplanations) ? item.choiceExplanations : reasoning.slice(1))
          .map(String)
      ),
      trap: String(item.trap || reasoning.at(-2) || "主体・時期・例外を取り違えない。"),
      memoryRule: String(item.memoryRule || reasoning.at(-1) || "根拠から再現する。"),
      sourceUrls: Object.freeze(sourceUrls),
      sourceRef: String(item.sourceRef || item.sourceLocator || "公式根拠"),
      legalBaseline: String(item.legalBaseline || item.lawBaseline || BUSINESS_FULLSCORE_BANK?.LEGAL_BASELINE || "")
    });
  };
  const BUSINESS_FULLSCORE_QUESTIONS = Object.freeze(
    (Array.isArray(BUSINESS_FULLSCORE_BANK?.QUESTIONS) ? BUSINESS_FULLSCORE_BANK.QUESTIONS : [])
      .map(normalizeFullScoreQuestion)
      .filter(Boolean)
  );
  const BUSINESS_FULLSCORE_QUESTION_BY_ID = Object.freeze(Object.fromEntries(
    BUSINESS_FULLSCORE_QUESTIONS.map((item) => [item.id, item])
  ));
  const BUSINESS_FULLSCORE_QUESTION_IDS = Object.freeze(BUSINESS_FULLSCORE_QUESTIONS.map((item) => item.id));
  const BUSINESS_HARD_QUESTIONS = Object.freeze(
    (Array.isArray(BUSINESS_HARD_BANK?.QUESTIONS) ? BUSINESS_HARD_BANK.QUESTIONS : [])
      .map(normalizeFullScoreQuestion).filter(Boolean)
  );
  const BUSINESS_HARD_QUESTION_BY_ID = Object.freeze(Object.fromEntries(
    BUSINESS_HARD_QUESTIONS.map((item) => [item.id, item])
  ));
  const BUSINESS_HARD_QUESTION_IDS = Object.freeze(BUSINESS_HARD_QUESTIONS.map((item) => item.id));
  // Save resolution includes both generations; the 134-question mastery gate remains separate.
  const BUSINESS_DRILL_QUESTION_BY_ID = Object.freeze({
    ...BUSINESS_FULLSCORE_QUESTION_BY_ID, ...BUSINESS_HARD_QUESTION_BY_ID
  });
  const BUSINESS_DRILL_QUESTION_IDS = Object.freeze([
    ...BUSINESS_FULLSCORE_QUESTION_IDS,
    ...BUSINESS_HARD_CANONICAL_IDS
  ]);
  const BUSINESS_FULLSCORE_UNITS = Object.freeze(
    (Array.isArray(BUSINESS_FULLSCORE_BANK?.UNITS) ? BUSINESS_FULLSCORE_BANK.UNITS : [])
      .filter((unit) => unit && String(unit.id || ""))
      .map((unit) => Object.freeze({
        ...unit,
        id: String(unit.id),
        label: String(unit.label || unit.id),
        page: Math.max(0, Number(unit.page) || 0),
        part: Math.max(1, Number(unit.part) || 1)
      }))
  );
  const BUSINESS_FULLSCORE_BANK_READY = Boolean(
    BUSINESS_MASTERY &&
    OFFICIAL_LAW_BASELINE?.CURRENT_LAW_BASELINE === "2026-04-01" &&
    BUSINESS_FULLSCORE_BANK?.LEGAL_BASELINE === "2026-04-01" &&
    BUSINESS_FULLSCORE_QUESTIONS.length === BUSINESS_FULLSCORE_EXPECTED_QUESTIONS &&
    new Set(BUSINESS_FULLSCORE_QUESTION_IDS).size === BUSINESS_FULLSCORE_EXPECTED_QUESTIONS &&
    BUSINESS_FULLSCORE_UNITS.length === 11 &&
    Object.values(CURRENT_LAW_DELTA_QUESTION_MAP).every((id) =>
      Boolean(BUSINESS_FULLSCORE_QUESTION_BY_ID[id])
    ) &&
    BUSINESS_FULLSCORE_QUESTIONS.every((question) =>
      BUSINESS_FULLSCORE_UNITS.some((unit) => unit.id === question.unitId)
    )
  );
  const GUARANTEE_SPECIAL_QUESTIONS = Object.freeze(
    (Array.isArray(GUARANTEE_ASSOCIATION_DRILL?.QUESTIONS) ? GUARANTEE_ASSOCIATION_DRILL.QUESTIONS : [])
      .map(normalizeFullScoreQuestion)
      .filter(Boolean)
  );
  const GUARANTEE_SPECIAL_QUESTION_BY_ID = Object.freeze(Object.fromEntries(
    GUARANTEE_SPECIAL_QUESTIONS.map((item) => [item.id, item])
  ));
  const GUARANTEE_SPECIAL_QUESTION_IDS = Object.freeze(GUARANTEE_SPECIAL_QUESTIONS.map((item) => item.id));
  const GUARANTEE_SPECIAL_UNITS = Object.freeze(
    (Array.isArray(GUARANTEE_ASSOCIATION_DRILL?.UNITS) ? GUARANTEE_ASSOCIATION_DRILL.UNITS : [])
      .filter((unit) => unit && String(unit.id || ""))
      .map((unit) => Object.freeze({
        ...unit,
        id: String(unit.id),
        label: String(unit.label || unit.id),
        page: Math.max(0, Number(unit.page) || 0),
        part: Math.max(1, Number(unit.part) || 1)
      }))
  );
  const GUARANTEE_SPECIAL_READY = Boolean(
    BUSINESS_MASTERY &&
    GUARANTEE_ASSOCIATION_DRILL?.LEGAL_BASELINE === "2026-04-01" &&
    GUARANTEE_SPECIAL_QUESTIONS.length === GUARANTEE_SPECIAL_EXPECTED_QUESTIONS &&
    new Set(GUARANTEE_SPECIAL_QUESTION_IDS).size === GUARANTEE_SPECIAL_EXPECTED_QUESTIONS &&
    GUARANTEE_SPECIAL_UNITS.length === 1 &&
    typeof GUARANTEE_ASSOCIATION_DRILL?.presentQuestion === "function" &&
    GUARANTEE_SPECIAL_QUESTIONS.every((question) => question.unitId === GUARANTEE_SPECIAL_UNITS[0].id)
  );
  const BUSINESS_HARD_BANK_READY = Boolean(
    BUSINESS_FULLSCORE_BANK_READY && BUSINESS_HARD_BANK?.LEGAL_BASELINE === "2026-04-01" &&
    BUSINESS_HARD_QUESTIONS.length === BUSINESS_HARD_EXPECTED_QUESTIONS &&
    new Set(BUSINESS_HARD_QUESTION_IDS).size === BUSINESS_HARD_EXPECTED_QUESTIONS &&
    typeof BUSINESS_HARD_BANK?.presentQuestion === "function" &&
    typeof BUSINESS_HARD_BANK?.diagnosticsForSelection === "function" &&
    BUSINESS_HARD_QUESTIONS.every((question) => isHardBusinessQuestionId(question.id) &&
      question.unitId !== "business-book-05" &&
      BUSINESS_FULLSCORE_UNITS.some((unit) => unit.id === question.unitId))
  );
  const BUSINESS_KNOCK_READY = BUSINESS_HARD_BANK_READY && Boolean(BUSINESS_KNOCK?.plan);
  const SUBJECT_SPRINT_UNIT_DEFINITIONS = Object.freeze([
    Object.freeze({ id: "subject-sprint-rights", scopeId: "rights", label: "権利関係の得点源", page: 0, part: 2 }),
    Object.freeze({ id: "subject-sprint-restrictions", scopeId: "restrictions", label: "法令上の制限の得点源", page: 0, part: 2 }),
    Object.freeze({ id: "subject-sprint-taxOther", scopeId: "taxOther", label: "税の得点源", page: 0, part: 3 }),
    Object.freeze({ id: "subject-sprint-other", scopeId: "other", label: "その他の得点源", page: 0, part: 3 })
  ]);
  const RIGHTS_KNOCK_SESSION_SIZE = 20;
  const RIGHTS_KNOCK_SOURCE_IDS = Object.freeze(
    (Array.isArray(SUBJECT_SPRINT_BANK?.QUESTIONS) ? SUBJECT_SPRINT_BANK.QUESTIONS : [])
      .filter((question) => question.sectionId === "rights")
      .map((question) => question.sourceQuestionId)
  );
  const RIGHTS_KNOCK_THEMES = Object.freeze([
    ["capacity-declaration", "制限行為能力・意思表示", ["r001", "r101", "r002", "r102"]],
    ["agency-condition", "錯誤・代理・条件期限", ["r003", "r004", "r006", "r116"]],
    ["prescription", "消滅時効・取得時効", ["r005", "r014"]],
    ["obligations", "連帯・保証・弁済", ["r007", "r108", "r008", "r106"]],
    ["assignment-setoff", "債権譲渡・相殺", ["r009"]],
    ["default-risk", "債務不履行・解除・危険負担", ["r010", "r103", "r104", "r105"]],
    ["sale", "契約不適合責任・手付", ["r011", "r012"]],
    ["property-sharing", "物権変動・共有", ["r013", "r107", "r015", "r115"]],
    ["mortgage", "抵当権・法定地上権・物上代位", ["r016", "r017", "r018"]],
    ["lease", "賃貸借・修繕", ["r019", "r109"]],
    ["land-lease", "借地権", ["r020", "r110"]],
    ["building-lease", "借家権・定期建物賃貸借", ["r021", "r022"]],
    ["inheritance", "相続・遺言・遺留分", ["r023", "r024"]],
    ["work-tort", "請負・不法行為", ["r111", "r112", "r113", "r114"]],
    ["condominium", "区分所有法", ["r025", "r026"]],
    ["registration", "不動産登記・住所等変更登記", ["r027", "r028"]]
  ].map(([id, label, ids]) => Object.freeze({ id, label, sourceQuestionIds: Object.freeze(ids) })));
  const SUBJECT_SPRINT_RIGHTS_TOPICS = Object.freeze({
    knock: Object.freeze({ id: "knock", label: "権利関係 根拠ノック", sourceQuestionIds: RIGHTS_KNOCK_SOURCE_IDS }),
    untouched: Object.freeze({ id: "untouched", label: "権利関係 未接触ノック", sourceQuestionIds: RIGHTS_KNOCK_SOURCE_IDS }),
    ...Object.fromEntries(RIGHTS_KNOCK_THEMES.map((topic) => [topic.id, topic]))
  });
  const SUBJECT_SPRINT_RESTRICTION_TOPICS = Object.freeze({
    exam: Object.freeze({
      id: "exam",
      label: "法令8問・12分",
      sourceQuestionIds: Object.freeze([
        "l001", "l002", "l003", "l004", "rs001", "rs002", "rs015", "rs016",
        "l005", "l006", "l007", "l008", "rs003", "rs004", "rs017", "rs018", "rs019",
        "l009", "l010", "rs005", "rs006", "rs020",
        "l011", "l012", "rs007", "rs008", "rs021",
        "l013", "l014", "rs009", "rs010", "rs022",
        "l015", "l016", "rs011", "rs012",
        ...RESTRICTION_AUTHORED_SOURCE_IDS
      ])
    }),
    precision: Object.freeze({
      id: "precision",
      label: "境界・主体8問",
      sourceQuestionIds: RESTRICTION_PRECISION_SOURCE_IDS
    }),
    catchup: Object.freeze({
      id: "catchup",
      label: "都市計画法以外",
      sourceQuestionIds: Object.freeze([
        "l005", "l006", "l007", "l008", "rs003", "rs004", "rs017", "rs018", "rs019",
        "l009", "l010", "rs005", "rs006", "rs020",
        "l011", "l012", "rs007", "rs008", "rs021",
        "l013", "l014", "rs009", "rs010", "rs022",
        "l015", "l016", "rs011", "rs012",
        "l101", "l102", "rs013", "rs014",
        ...authoredRestrictionIds("building"), ...authoredRestrictionIds("national-land"),
        ...authoredRestrictionIds("agriculture"), ...authoredRestrictionIds("readjustment"), ...authoredRestrictionIds("embankment")
      ])
    }),
    "city-planning": Object.freeze({
      id: "city-planning",
      label: "都市計画法",
      sourceQuestionIds: Object.freeze(["l001", "l002", "l003", "l004", "rs001", "rs002", "rs015", "rs016", ...authoredRestrictionIds("city-planning")])
    }),
    building: Object.freeze({
      id: "building",
      label: "建築基準法",
      sourceQuestionIds: Object.freeze(["l005", "l006", "l007", "l008", "rs003", "rs004", "rs017", "rs018", "rs019", ...authoredRestrictionIds("building")])
    }),
    "national-land": Object.freeze({
      id: "national-land",
      label: "国土利用計画法",
      sourceQuestionIds: Object.freeze(["l009", "l010", "rs005", "rs006", "rs020", ...authoredRestrictionIds("national-land")])
    }),
    agriculture: Object.freeze({
      id: "agriculture",
      label: "農地法",
      sourceQuestionIds: Object.freeze(["l011", "l012", "rs007", "rs008", "rs021", ...authoredRestrictionIds("agriculture")])
    }),
    readjustment: Object.freeze({
      id: "readjustment",
      label: "土地区画整理法",
      sourceQuestionIds: Object.freeze(["l013", "l014", "rs009", "rs010", "rs022", ...authoredRestrictionIds("readjustment")])
    }),
    embankment: Object.freeze({
      id: "embankment",
      label: "盛土規制法",
      sourceQuestionIds: Object.freeze(["l015", "l016", "rs011", "rs012", ...authoredRestrictionIds("embankment")])
    }),
    "other-law": Object.freeze({
      id: "other-law",
      label: "文化財・道路法",
      sourceQuestionIds: Object.freeze(["l101", "l102", "rs013", "rs014"])
    }),
    authored: Object.freeze({
      id: "authored",
      label: "新作72問",
      sourceQuestionIds: RESTRICTION_AUTHORED_SOURCE_IDS
    })
  });
  const SUBJECT_SPRINT_CITY_PLANNING_SOURCE_IDS = Object.freeze([
    "l001", "l002", "l003", "l004", "rs001", "rs002", "rs015", "rs016", ...authoredRestrictionIds("city-planning")
  ]);
  const RESTRICTION_EXAM_TOPIC_PLAN = Object.freeze([
    Object.freeze({ topicId: "city-planning", count: 2 }),
    Object.freeze({ topicId: "building", count: 2 }),
    Object.freeze({ topicId: "national-land", count: 1 }),
    Object.freeze({ topicId: "agriculture", count: 1 }),
    Object.freeze({ topicId: "readjustment", count: 1 }),
    Object.freeze({ topicId: "embankment", count: 1 })
  ]);
  const RESTRICTION_MASTERY_TOPIC_IDS = Object.freeze([
    ...RESTRICTION_EXAM_TOPIC_PLAN.map((item) => item.topicId),
    "other-law"
  ]);
  const SUBJECT_SPRINT_QUESTIONS = Object.freeze(
    (Array.isArray(SUBJECT_SPRINT_BANK?.QUESTIONS) ? SUBJECT_SPRINT_BANK.QUESTIONS : [])
      .map((item) => {
        const unit = SUBJECT_SPRINT_UNIT_DEFINITIONS.find((candidate) => candidate.scopeId === item?.sectionId);
        const choices = Array.isArray(item?.choices) ? item.choices.map(String) : [];
        const answer = Number(item?.answer);
        if (!unit || !String(item?.id || "") || !String(item?.text || "") ||
            choices.length !== 4 || !Number.isInteger(answer) || answer < 0 || answer > 3) return null;
        return Object.freeze({
          ...item,
          id: String(item.id),
          scopeId: unit.scopeId,
          unitId: unit.id,
          unitLabel: String(item.tag || unit.label),
          unitPage: 0,
          text: String(item.text),
          choices: Object.freeze(choices),
          answer,
          statementExplanations: Object.freeze(
            (Array.isArray(item.choiceExplanations) ? item.choiceExplanations : []).map(String)
          ),
          explain: String(item.explain || "正解肢と各肢の根拠を確認する。"),
          trap: String(item.trap || "主体・条件・数値を切り分ける。"),
          memoryRule: String(item.memoryRule || "誤った条件だけを言い直す。")
        });
      })
      .filter(Boolean)
  );
  const SUBJECT_SPRINT_QUESTION_BY_ID = Object.freeze(Object.fromEntries(
    SUBJECT_SPRINT_QUESTIONS.map((item) => [item.id, item])
  ));
  const SUBJECT_SPRINT_QUESTION_IDS = Object.freeze(SUBJECT_SPRINT_QUESTIONS.map((item) => item.id));
  const SUBJECT_DIAGNOSTIC_TAGS = new Set(
    SUBJECT_SPRINT_QUESTIONS.flatMap((item) =>
      Array.isArray(item.diagnosticTags) ? item.diagnosticTags.map(String) : []
    )
  );
  const SUBJECT_SPRINT_READY = Boolean(
    SUBJECT_SPRINT_BANK?.LEGAL_BASELINE === "2026-04-01" &&
    SUBJECT_SPRINT_QUESTIONS.length === SUBJECT_SPRINT_EXPECTED_QUESTIONS &&
    new Set(SUBJECT_SPRINT_QUESTION_IDS).size === SUBJECT_SPRINT_EXPECTED_QUESTIONS &&
    typeof SUBJECT_SPRINT_BANK?.presentQuestion === "function" &&
    typeof SUBJECT_SPRINT_BANK?.diversify === "function"
  );
  // Raw counts can still conceal duplicate IDs or invalid questions. Use the
  // same normalized readiness contract as the study routes before any save I/O.
  const invalidNormalizedBanks = [
    ["科目別ノック", SUBJECT_SPRINT_READY],
    ["業法の高難度・旧問", BUSINESS_HARD_BANK_READY],
    ["保証協会", GUARANTEE_SPECIAL_READY],
    ["基礎の実践", PRACTICAL_QUESTIONS.length === 180 && new Set(PRACTICAL_QUESTION_IDS).size === 180],
    ["計算・金額", CALCULATION_QUESTIONS.length === 35 && new Set(CALCULATION_QUESTION_IDS).size === 35]
  ].filter(([, ready]) => !ready).map(([label]) => label);
  if (invalidNormalizedBanks.length) {
    showBankLoadRecovery(invalidNormalizedBanks.map(label => `${label}（問題データの整合性）`));
    return;
  }
  const VOCABULARY_TOPICS = Object.freeze((VOCABULARY_BANK?.TOPICS || [])
    .map((topic) => Object.freeze({ id: String(topic.id || ""), label: String(topic.label || ""), page: 0, part: 1 })));
  const VOCABULARY_QUESTIONS = Object.freeze((VOCABULARY_BANK?.QUESTIONS || [])
    .map((item) => normalizeFullScoreQuestion({
      ...item, formatKey: "single",
      unitLabel: VOCABULARY_TOPICS.find((topic) => topic.id === item.unitId)?.label || item.unitId,
      sourceUrls: [...new Set([item.sourceUrl, ...(item.sourceFacts || []).map((fact) => fact.sourceUrl)].filter(Boolean))]
    })).filter(Boolean));
  const VOCABULARY_MEANING_QUESTION_BY_ID = Object.freeze(Object.fromEntries(
    (VOCABULARY_BANK.MEANING_QUESTIONS || []).map(item => normalizeFullScoreQuestion({
      ...item, unitLabel: VOCABULARY_TOPICS.find(topic => topic.id === item.unitId)?.label || item.unitId,
      sourceUrls: [...new Set(item.sourceFacts.map(fact => fact.sourceUrl))]
    })).filter(Boolean).map(item => [item.id, item])
  ));
  const VOCABULARY_QUESTION_BY_ID = Object.freeze(Object.fromEntries(VOCABULARY_QUESTIONS.map((item) => [item.id, item])));
  const VOCABULARY_QUESTION_IDS = Object.freeze(VOCABULARY_QUESTIONS.map((item) => item.id));
  const VOCABULARY_READY = Object.keys(VOCABULARY_MEANING_QUESTION_BY_ID).length === VOCABULARY_EXPECTED_QUESTIONS &&
    VOCABULARY_QUESTIONS.every(item => VOCABULARY_MEANING_QUESTION_BY_ID[item.id]?.answer === item.answer) &&
    VOCABULARY_QUESTIONS.length === VOCABULARY_EXPECTED_QUESTIONS &&
    VOCABULARY_QUESTIONS.length === VOCABULARY_BANK.QUESTIONS.length &&
    new Set(VOCABULARY_QUESTION_IDS).size === VOCABULARY_QUESTIONS.length &&
    VOCABULARY_TOPICS.length === VOCABULARY_EXPECTED_TOPICS &&
    new Set(VOCABULARY_TOPICS.map((topic) => topic.id)).size === VOCABULARY_EXPECTED_TOPICS &&
    VOCABULARY_TOPICS.every((topic) => topic.id && topic.label) && VOCABULARY_QUESTIONS.every((item) =>
      /^vocab-\d{3}$/.test(item.id) && Number(item.id.slice(6)) >= 1 && Number(item.id.slice(6)) <= VOCABULARY_EXPECTED_QUESTIONS &&
      VOCABULARY_TOPICS.some((topic) => topic.id === item.unitId) &&
      VOCABULARY_BANK.CARDS_BY_ID?.[item.id]?.term === VOCABULARY_BANK.QUESTIONS_BY_ID?.[item.id]?.term &&
      typeof VOCABULARY_BANK.CARDS_BY_ID[item.id].meaning === "string" && VOCABULARY_BANK.CARDS_BY_ID[item.id].meaning.trim() &&
      item.sourceFacts?.length === 4 && item.sourceFacts.every((fact) => fact.reason && fact.statement));
  if (!VOCABULARY_READY) { showBankLoadRecovery(["用語の意味（問題データの整合性）"]); return; }
  const REFORM_2026_TOPICS = Object.freeze(REFORM_2026_BANK.TOPICS
    .map((topic) => Object.freeze({ id: String(topic?.id || ""), label: String(topic?.label || ""), page: 0, part: 1 })));
  const validReformEffectiveAt = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value &&
    value <= REFORM_2026_BANK.LEGAL_BASELINE;
  const REFORM_2026_QUESTIONS = Object.freeze(REFORM_2026_BANK.QUESTIONS.map((item) => {
    const nonempty = (value) => typeof value === "string" && Boolean(value.trim());
    if (!item || !Array.isArray(item.choices) || item.choices.length !== 4 || !item.choices.every(nonempty) ||
        !Number.isInteger(item.answer) || item.answer < 0 || item.answer > 3 ||
        !Array.isArray(item.statementExplanations) || item.statementExplanations.length !== 4 ||
        !item.statementExplanations.every(nonempty) ||
        ![item.text, item.explain, item.trap, item.memoryRule].every(nonempty) ||
        item.legalBaseline !== "2026-04-01" || !validReformEffectiveAt(item.effectiveAt) ||
        !Array.isArray(item.sourceFacts) || item.sourceFacts.length !== 4 ||
        !item.sourceFacts.every((fact, index) => fact && nonempty(fact.statement) && nonempty(fact.reason) &&
          fact.statement === item.choices[index] && fact.truth === (index === item.answer) &&
          fact.legalBaseline === "2026-04-01" && validReformEffectiveAt(fact.effectiveAt) &&
          /^https:\/\//.test(String(fact.sourceUrl || "")))) return null;
    const question = normalizeFullScoreQuestion({
      ...item,
      formatKey: "single",
      unitLabel: REFORM_2026_TOPICS.find((topic) => topic.id === item?.unitId)?.label || item?.unitId,
      sourceUrls: [...new Set([item.sourceUrl, ...(Array.isArray(item.sourceUrls) ? item.sourceUrls : []),
        ...item.sourceFacts.map((fact) => fact.sourceUrl)].filter(Boolean))]
    });
    return question ? Object.freeze({ ...question, scopeId: REFORM_2026_BANK_ID }) : null;
  }).filter(Boolean));
  const REFORM_2026_QUESTION_BY_ID = Object.freeze(Object.fromEntries(REFORM_2026_QUESTIONS.map((item) => [item.id, item])));
  const REFORM_2026_QUESTION_IDS = Object.freeze(REFORM_2026_QUESTIONS.map((item) => item.id));
  const REFORM_2026_READY = REFORM_2026_QUESTIONS.length === REFORM_2026_BANK.QUESTIONS.length &&
    new Set(REFORM_2026_QUESTION_IDS).size === REFORM_2026_QUESTIONS.length &&
    Array.isArray(REFORM_2026_BANK.QUESTION_IDS) &&
    REFORM_2026_BANK.QUESTION_IDS.length === REFORM_2026_QUESTIONS.length &&
    REFORM_2026_BANK.QUESTION_IDS.every((id, index) => id === REFORM_2026_QUESTION_IDS[index]) &&
    Object.keys(REFORM_2026_BANK.QUESTIONS_BY_ID || {}).length === REFORM_2026_QUESTIONS.length &&
    new Set(REFORM_2026_TOPICS.map((topic) => topic.id)).size === REFORM_2026_TOPICS.length &&
    REFORM_2026_TOPICS.every((topic) => topic.id && topic.label && REFORM_2026_QUESTIONS.some((item) => item.unitId === topic.id)) &&
    REFORM_2026_QUESTIONS.every((item) =>
      /^reform-\d{3}$/.test(item.id) && Number(item.id.slice(7)) > 0 &&
      REFORM_2026_TOPICS.some((topic) => topic.id === item.unitId) &&
      REFORM_2026_BANK.QUESTIONS_BY_ID?.[item.id]?.id === item.id &&
      REFORM_2026_BANK.QUESTIONS_BY_ID[item.id].text === item.text &&
      REFORM_2026_BANK.QUESTIONS_BY_ID[item.id].answer === item.answer &&
      REFORM_2026_BANK.QUESTIONS_BY_ID[item.id].legalBaseline === item.legalBaseline &&
      REFORM_2026_BANK.QUESTIONS_BY_ID[item.id].effectiveAt === item.effectiveAt &&
      JSON.stringify(REFORM_2026_BANK.QUESTIONS_BY_ID[item.id].choices) === JSON.stringify(item.choices) &&
      JSON.stringify(REFORM_2026_BANK.QUESTIONS_BY_ID[item.id].sourceFacts) === JSON.stringify(item.sourceFacts) &&
      JSON.stringify(REFORM_2026_BANK.QUESTIONS_BY_ID[item.id].statementExplanations) === JSON.stringify(item.statementExplanations) &&
      new Set(item.choices).size === 4 && item.choices.every((choice) => choice.trim()) &&
      item.statementExplanations.length === 4 && item.statementExplanations.every((reason) => reason.trim()) &&
      item.explain.trim() && item.trap.trim() && item.memoryRule.trim() && item.legalBaseline === "2026-04-01" &&
      item.sourceFacts?.length === 4 && item.sourceFacts.every((fact) =>
        fact.statement && fact.reason && typeof fact.truth === "boolean" && /^https:\/\//.test(String(fact.sourceUrl || ""))) &&
      item.sourceUrls.length > 0 && item.sourceUrls.every((url) => /^https:\/\//.test(url)));
  if (!REFORM_2026_READY) { showBankLoadRecovery(["2026法改正ノック（問題データの整合性）"]); return; }
  const ALL_PRACTICAL_QUESTION_BY_ID = Object.freeze({
    ...PRACTICAL_QUESTION_BY_ID,
    ...BUSINESS_FULLSCORE_QUESTION_BY_ID,
    ...BUSINESS_HARD_QUESTION_BY_ID,
    ...GUARANTEE_SPECIAL_QUESTION_BY_ID,
    ...SUBJECT_SPRINT_QUESTION_BY_ID,
    ...VOCABULARY_QUESTION_BY_ID,
    ...REFORM_2026_QUESTION_BY_ID
  });
  const PRACTICAL_SCOPES = Object.freeze(["all", "business", "rights", "lawOther", "restrictions", "taxOther", "other", "vocabulary", "reform2026"]);
  const PRACTICAL_SCOPE_LABELS = Object.freeze({
    all: "全分野",
    business: "宅建業法",
    rights: "権利関係",
    lawOther: "法令・税その他",
    restrictions: "法令上の制限",
    taxOther: "税・その他",
    other: "その他",
    vocabulary: "用語の意味",
    reform2026: "2026法改正"
  });
  const PRACTICAL_SESSION_SIZES = Object.freeze([4, 10, 20, 45]);
  // Schema gates: v11 guarantee, v13 guesses, v15 hard55, v16 law, v17 tax, v18 vocabulary, v20 reform.
  // v20以前のタブに中断中の分野と単元を書き戻させない。
  const STATE_SCHEMA_VERSION = 21;
  // Only pre-v11 clients lose guarantee IDs. Later history outranks the recovery snapshot.
  const GUARANTEE_RECOVERY_REQUIRED_BEFORE_SCHEMA = 11;
  const DAILY_TARGET = 10;
  const FOUNDATION_UNIT_BATCH_MAX = 4;
  const SPRINT_MINUTES = 25;
  const TODAY_QUEST_PARAM = URL_PARAMS.has("today") || URL_PARAMS.has("quest");
  const FIRST_PASS_PARAM = URL_PARAMS.has("pass") || URL_PARAMS.has("firstpass") || URL_PARAMS.has("onepass");
  const RUN_MODE_FIRST_PASS = "first-pass";
  const RUN_MODE_MOCK = "mock";
  const RUN_MODE_CHAPTER = "chapter";
  const REVIEW_LABELS = {
    daily: "今日の復習", pass: "範囲内の一周", weak: "弱点狩り",
    spaced: "期限の復習", focused: "集中復習", lawGate: "2026改正2問"
  };
  const MIN_INTERNAL_MOCK_ELAPSED_MINUTES = 30;
  const EXAM_PLAN = window.TAKKEN_EXAM_PLAN;
  const { firstPassDeadlineKey: FIRST_PASS_DEADLINE, examDayKey: EXAM_DATE } = EXAM_PLAN;
  const FIRST_PASS_DEADLINE_LABEL = monthDayLabel(FIRST_PASS_DEADLINE);
  const EXAM_DATE_LABEL = `${monthDayLabel(EXAM_DATE)}（暫定）`;
  const DAILY_STUDY_MINUTES = 90;
  const PASS_MIN_DAILY_MINUTES = 75;
  const OFFICIAL_DRILL_EVIDENCE_VERSION = 3;
  const OFFICIAL_EXAM_EVIDENCE_VERSION = 3;
  const OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION = 2;
  const OFFICIAL_HISTORICAL_SCORING_BASIS = "historical-official-key";
  const OFFICIAL_INITIAL_TARGET = 10;
  const OFFICIAL_RETEST_TARGET = 3;
  const OFFICIAL_RETEST_WAIT_DAYS = 14;
  const CURRENT_LAW_BASELINE = "2026-04-01";
  let saveStoreSession = {
    source: "empty",
    notice: "",
    isError: false,
    writeBlocked: false,
    skipPreviousRotation: false
  };
  let lastSuccessfulSaveAt = "";
  let lastSaveError = "";
  let syncBaseState = null;
  let syncWriterId = "";
  let storageEstimatePending = false;
  let storageEstimateChecked = false;
  let storageEstimate = null;
  const OFFICIAL_EXAMS = OFFICIAL_EXAM_DATA?.EXAMS || [];
  const OFFICIAL_EXAM_BY_ID = OFFICIAL_EXAM_DATA?.EXAM_BY_ID || {};
  const officialDrillQuestions = (items) => Object.freeze(
    items.map((item) => Object.freeze({
      ...item,
      verifiedAsOf: "2025-04-01",
      lawStatus: "historical"
    }))
  );
  const OFFICIAL_DAILY_DRILL_DEFINITIONS = Object.freeze([
    Object.freeze({
      id: "2025-balanced-a-v1",
      label: "令和7年度・公式20問 A",
      questionRange: "問1–6・15–17・23–24・26–33・46",
      year: 2025,
      lawAsOf: "2025-04-01",
      durationMinutes: 35,
      targetScore: 15,
      safeScore: 16,
      questionUrl: "https://www.retio.or.jp/wp-content/uploads/2025/12/R7_question_answer.pdf",
      answerSourceUrl: "https://www.retio.or.jp/wp-content/uploads/2025/12/R7_question_answer.pdf",
      questions: officialDrillQuestions([
        { number: 1, answer: 3, section: "rights" },
        { number: 2, answer: 3, section: "rights" },
        { number: 3, answer: 3, section: "rights" },
        { number: 4, answer: 4, section: "rights" },
        { number: 5, answer: 4, section: "rights" },
        { number: 6, answer: 1, section: "rights" },
        { number: 15, answer: 4, section: "restrictions" },
        { number: 16, answer: 4, section: "restrictions" },
        { number: 17, answer: 2, section: "restrictions" },
        { number: 23, answer: 1, section: "taxOther" },
        { number: 24, answer: 2, section: "taxOther" },
        { number: 26, answer: 4, section: "business" },
        { number: 27, answer: 1, section: "business" },
        { number: 28, answer: 2, section: "business" },
        { number: 29, answer: 2, section: "business" },
        { number: 30, answer: 3, section: "business" },
        { number: 31, answer: 4, section: "business" },
        { number: 32, answer: 2, section: "business" },
        { number: 33, answer: 3, section: "business" },
        { number: 46, answer: 2, section: "taxOther" }
      ])
    }),
    Object.freeze({
      id: "2025-balanced-b-v1",
      label: "令和7年度・公式20問 B",
      questionRange: "問7–12・18–20・25・34–41・47–48",
      year: 2025,
      lawAsOf: "2025-04-01",
      durationMinutes: 35,
      targetScore: 15,
      safeScore: 16,
      questionUrl: "https://www.retio.or.jp/wp-content/uploads/2025/12/R7_question_answer.pdf",
      answerSourceUrl: "https://www.retio.or.jp/wp-content/uploads/2025/12/R7_question_answer.pdf",
      questions: officialDrillQuestions([
        { number: 7, answer: 1, section: "rights" },
        { number: 8, answer: 2, section: "rights" },
        { number: 9, answer: 1, section: "rights" },
        { number: 10, answer: 3, section: "rights" },
        { number: 11, answer: 3, section: "rights" },
        { number: 12, answer: 3, section: "rights" },
        { number: 18, answer: 2, section: "restrictions" },
        { number: 19, answer: 2, section: "restrictions" },
        { number: 20, answer: 4, section: "restrictions" },
        { number: 25, answer: 1, section: "taxOther" },
        { number: 34, answer: 3, section: "business" },
        { number: 35, answer: 1, section: "business" },
        { number: 36, answer: 4, section: "business" },
        { number: 37, answer: 4, section: "business" },
        { number: 38, answer: 3, section: "business" },
        { number: 39, answer: 4, section: "business" },
        { number: 40, answer: 3, section: "business" },
        { number: 41, answer: 1, section: "business" },
        { number: 47, answer: 3, section: "taxOther" },
        { number: 48, answer: 2, section: "taxOther" }
      ])
    }),
    Object.freeze({
      id: "2025-balanced-c-v1",
      label: "令和7年度・公式20問 C",
      questionRange: "問1・4・8・11・13–14・18・21–23・26・33・36・41–45・49–50",
      year: 2025,
      lawAsOf: "2025-04-01",
      durationMinutes: 35,
      targetScore: 15,
      safeScore: 16,
      questionUrl: "https://www.retio.or.jp/wp-content/uploads/2025/12/R7_question_answer.pdf",
      answerSourceUrl: "https://www.retio.or.jp/wp-content/uploads/2025/12/R7_question_answer.pdf",
      questions: officialDrillQuestions([
        { number: 1, answer: 3, section: "rights" },
        { number: 4, answer: 4, section: "rights" },
        { number: 8, answer: 2, section: "rights" },
        { number: 11, answer: 3, section: "rights" },
        { number: 13, answer: 3, section: "rights" },
        { number: 14, answer: 1, section: "rights" },
        { number: 18, answer: 2, section: "restrictions" },
        { number: 21, answer: 4, section: "restrictions" },
        { number: 22, answer: 4, section: "restrictions" },
        { number: 23, answer: 1, section: "taxOther" },
        { number: 26, answer: 4, section: "business" },
        { number: 33, answer: 3, section: "business" },
        { number: 36, answer: 4, section: "business" },
        { number: 41, answer: 1, section: "business" },
        { number: 42, answer: 2, section: "business" },
        { number: 43, answer: 4, section: "business" },
        { number: 44, answer: 2, section: "business" },
        { number: 45, answer: 4, section: "business" },
        { number: 49, answer: 1, section: "taxOther" },
        { number: 50, answer: 1, section: "taxOther" }
      ])
    })
  ]);
  const OFFICIAL_DRILL_SECTION_LABELS = Object.freeze({
    rights: "権利",
    restrictions: "法令",
    business: "業法",
    taxOther: "税その他"
  });
  function officialDrillDefinitionById(setId) {
    return OFFICIAL_DAILY_DRILL_DEFINITIONS.find((item) => item.id === setId) || null;
  }
  function officialDailyDrillDefinition(missionLog = {}) {
    const counts = new Map(
      OFFICIAL_DAILY_DRILL_DEFINITIONS.map((item) => [item.id, 0])
    );
    Object.values(missionLog && typeof missionLog === "object" ? missionLog : {})
      .forEach((mission) => {
        const drill = normalizeOfficialDrill(mission?.officialDrill);
        const definition = officialDrillDefinitionById(drill?.setId);
        if (!definition || !drill?.completed) return;
        counts.set(definition.id, (counts.get(definition.id) || 0) + 1);
      });
    return OFFICIAL_DAILY_DRILL_DEFINITIONS.reduce((selected, candidate) =>
      (counts.get(candidate.id) || 0) < (counts.get(selected.id) || 0)
        ? candidate
        : selected
    );
  }
  function officialDrillDefinitionFor(drill) {
    return officialDrillDefinitionById(drill?.setId) ||
      officialDailyDrillDefinition(state?.missionLog);
  }
  const EXAM_BLUEPRINT = window.TAKKEN_EXAM_BLUEPRINT;
  const STUDY_TARGETS = EXAM_BLUEPRINT?.studyTargets || {
    total: 40,
    safe: 42,
    rights: 9,
    restrictions: 7,
    business: 18,
    tax: 2,
    other: 4,
    taxOther: 6
  };
  const MOCK_SAFE_TARGET = STUDY_TARGETS.safe;
  const EXAM_CONTENT_VERSION = EXAM_BLUEPRINT?.version || 0;
  const STUDY_PLAN_VERSION = 3;
  const DEFAULT_STUDY_SCOPE = "business";
  const STUDY_SCOPES = [
    {
      id: "business",
      label: "① 宅建業法を固める",
      shortLabel: "宅建業法",
      newSections: ["business"],
      reviewSections: ["business"],
      targetRate: 0.8
    },
    {
      id: "rights",
      label: "② 第2分冊・権利関係を固める",
      shortLabel: "第2分冊・権利",
      newSections: ["rights"],
      reviewSections: ["business", "rights"],
      targetRate: 0.8
    },
    {
      id: "law-other",
      label: "③ 法令・税その他へ進む",
      shortLabel: "法令・税その他",
      newSections: ["restrictions", "tax", "other"],
      reviewSections: ["business", "restrictions", "tax", "other"],
      targetRate: 0.8
    },
    {
      id: "all",
      label: "④ 全分野を混ぜる",
      shortLabel: "全分野",
      newSections: ["rights", "restrictions", "tax", "business", "other"],
      reviewSections: ["rights", "restrictions", "tax", "business", "other"],
      targetRate: 0.8
    }
  ];
  const STUDY_SCOPE_IDS = new Set(STUDY_SCOPES.map((scope) => scope.id));
  const REWARD_SYSTEM = window.TAKKEN_REWARDS;
  // Optional answer feel (sound, bounce, streak, result card). Missing feel.js never blocks study.
  const FEEL = window.TAKKEN_FEEL || null;
  const SAVE_TRANSFER = window.TAKKEN_SAVE_TRANSFER;
  const PROGRESSION_VERSION = REWARD_SYSTEM?.VERSION || 2;
  const QUESTION_BALANCE_VERSION = window.TAKKEN_BALANCE?.VERSION || 0;
  const MISTAKE_CAUSES = [
    { id: "knowledge", label: "知識不足" },
    { id: "mixup", label: "主体・制度混同" },
    { id: "number", label: "期限・数字" },
    { id: "exception", label: "例外見落とし" },
    { id: "reading", label: "読み飛ばし" },
    { id: "ambiguous", label: "設問自体が曖昧" }
  ];
  const MISTAKE_CAUSE_IDS = new Set(MISTAKE_CAUSES.map((item) => item.id));
  const { PLAYER_RANKS, progressionForXp, rankBonusForLevels } = REWARD_SYSTEM;
  const CONTINUITY_MILESTONES = [3, 7, 14, 30];
  const BATTLE_PROFILES = {
    sentinel: {
      name: "免許の番人",
      classLabel: "NORMAL ENCOUNTER",
      trait: "主体・権限を見抜け",
      maxHp: 420,
      asset: "./assets/characters/license-sentinel.webp",
      lootKey: "license-shard",
      lootName: "免許印の欠片",
      lootColor: "#d7c49a"
    },
    mimic: {
      name: "契約書ミミック",
      classLabel: "TRICK ENCOUNTER",
      trait: "全肢を切って数えろ",
      maxHp: 360,
      asset: "./assets/characters/contract-mimic.webp",
      lootKey: "contract-page",
      lootName: "契約紙片",
      lootColor: "#d6aa63"
    },
    clock: {
      name: "期限の監視者",
      classLabel: "LIMIT ENCOUNTER",
      trait: "期限・起算点を外すな",
      maxHp: 480,
      asset: "./assets/characters/deadline-warden.webp",
      lootKey: "deadline-gear",
      lootName: "時限歯車",
      lootColor: "#88b7c7"
    },
    sphinx: {
      name: "登記の石獅子",
      classLabel: "REGISTRY ENCOUNTER",
      trait: "登録・名簿を照合せよ",
      maxHp: 520,
      asset: "./assets/characters/registry-sphinx.webp",
      lootKey: "registry-stone",
      lootName: "登記石片",
      lootColor: "#e0d9bd"
    },
    gargoyle: {
      name: "標識のガーゴイル",
      classLabel: "NOTICE ENCOUNTER",
      trait: "表示・説明義務を見抜け",
      maxHp: 560,
      asset: "./assets/characters/notice-gargoyle.webp",
      lootKey: "notice-rivet",
      lootName: "標識鋲",
      lootColor: "#9a7655"
    },
    tortoise: {
      name: "供託金庫亀",
      classLabel: "VAULT ENCOUNTER",
      trait: "金額・還付・供託を守れ",
      maxHp: 640,
      asset: "./assets/characters/vault-tortoise.webp",
      lootKey: "deposit-key",
      lootName: "供託鍵",
      lootColor: "#a98d52"
    },
    boss: {
      name: "法典城塞",
      classLabel: "CHAPTER BOSS",
      trait: "複合論点を一撃判定",
      maxHp: 1200,
      asset: "./assets/characters/law-citadel-boss.webp",
      lootKey: "codex-core",
      lootName: "法典核",
      lootColor: "#f2bd45"
    }
  };
  const LOOT_ORDER = Object.values(BATTLE_PROFILES).map((profile) => ({
    key: profile.lootKey,
    name: profile.lootName,
    color: profile.lootColor
  }));
  const LEGACY_ORDER = [
    "q116", "q117", "q118", "q119", "q120", "q121", "q122", "q123", "q124",
    "q125", "q126", "q127", "q128", "q129", "q130", "q131", "q132", "q133", "q134", "q135", "q136",
    "q6", "q7", "q8", "q9", "q41", "q42", "q43", "q44", "q45", "q88", "q89", "q90", "q91",
    "q4", "q10", "q46", "q47", "q48", "q49", "q50", "q92", "q93", "q94", "q95",
    "q11", "q13", "q51", "q52", "q53", "q54", "q55", "q96", "q97", "q98", "q99",
    "q12", "q56", "q57", "q58", "q59", "q60", "q100", "q101", "q102", "q103",
    "q14", "q15", "q61", "q62", "q63", "q64", "q65", "q104", "q105", "q106", "q107",
    "q16", "q66", "q67", "q68", "q69", "q70", "q108", "q109", "q110", "q111",
    "q17", "q18", "q19", "q20", "q71", "q72", "q73", "q74", "q75", "q112", "q113", "q114", "q115"
  ];
  const LEGACY_ID_SET = new Set(LEGACY_ORDER);

  const LEGACY_CHAPTERS = [
    { label: "旧・業法 / 免許・免許換え", ids: ["q116", "q117", "q118", "q119", "q120", "q121", "q122", "q123", "q124", "q125", "q126", "q127", "q128", "q129", "q130", "q131", "q132", "q133", "q134", "q135", "q136"] },
    { label: "旧・業法 / 宅建士・従業者", ids: ["q6", "q7", "q8", "q9", "q41", "q42", "q43", "q44", "q45", "q88", "q89", "q90", "q91"] },
    { label: "旧・業法 / 標識・案内所・広告", ids: ["q4", "q10", "q46", "q47", "q48", "q49", "q50", "q92", "q93", "q94", "q95"] },
    { label: "旧・業法 / 35条 重要事項説明", ids: ["q11", "q13", "q51", "q52", "q53", "q54", "q55", "q96", "q97", "q98", "q99"] },
    { label: "旧・業法 / 37条・契約制限", ids: ["q12", "q56", "q57", "q58", "q59", "q60", "q100", "q101", "q102", "q103"] },
    { label: "旧・業法 / 媒介契約", ids: ["q14", "q15", "q61", "q62", "q63", "q64", "q65", "q104", "q105", "q106", "q107"] },
    { label: "旧・業法 / 報酬・金銭", ids: ["q16", "q66", "q67", "q68", "q69", "q70", "q108", "q109", "q110", "q111"] },
    { label: "旧・業法 / 保証金・監督処分", ids: ["q17", "q18", "q19", "q20", "q71", "q72", "q73", "q74", "q75", "q112", "q113", "q114", "q115"] }
  ];

  for (const chapter of LEGACY_CHAPTERS) chapter.id = `archive-${chapter.ids[0]}`;
  const CURRICULUM_ORDER = EXAM_BLUEPRINT?.curriculumOrder || [];
  const SUPPLEMENTAL_ORDER = EXAM_BLUEPRINT?.supplementalOrder || [];
  const TEXTBOOK_RANGES = EXAM_BLUEPRINT?.textbookRanges || {};
  const TEXTBOOK_RANGE_ENTRIES = Object.entries(TEXTBOOK_RANGES);
  const SECTION_BY_ID = new Map(
    (EXAM_BLUEPRINT?.sections || []).map((section) => [section.id, section])
  );
  const TEXTBOOK_CHAPTERS = TEXTBOOK_RANGE_ENTRIES.flatMap(([rangeId, textbookRange]) => {
    const sectionIds = textbookRange.sectionIds || [rangeId];
    return (textbookRange.chapters || []).map((chapter) => {
      const sectionId = chapter.sectionId || sectionIds.find((candidate) =>
        chapter.ids.some((id) => EXAM_BLUEPRINT?.idsBySection?.[candidate]?.includes(id))
      ) || sectionIds[0];
      return {
        ...chapter,
        sectionId,
        sectionIds,
        textbookRangeId: rangeId,
        textbookPart: textbookRange.part || null,
        textbookLabel: textbookRange.label || "",
        topicLabel: chapter.label,
        label: `${textbookRange.shortLabel || SECTION_BY_ID.get(sectionId)?.shortLabel || "教材"} / ${chapter.label}`
      };
    });
  });
  const TEXTBOOK_IDS = [...new Set(TEXTBOOK_CHAPTERS.flatMap((chapter) => chapter.ids))];
  const TEXTBOOK_SECTION_IDS = new Set(
    TEXTBOOK_RANGE_ENTRIES.flatMap(([, textbookRange]) => textbookRange.sectionIds || [])
  );
  const FALLBACK_CURRICULUM_CHAPTERS = (EXAM_BLUEPRINT?.sections || [])
    .filter((section) => !TEXTBOOK_SECTION_IDS.has(section.id))
    .flatMap((section) => section.chapters.map((chapter) => ({
      ...chapter,
      sectionId: section.id,
      sectionIds: [section.id],
      textbookRangeId: "",
      textbookPart: null,
      textbookLabel: "",
      topicLabel: chapter.label,
      label: `${section.shortLabel} / ${chapter.label}`
    })));
  const CURRICULUM_CHAPTERS = [...TEXTBOOK_CHAPTERS, ...FALLBACK_CURRICULUM_CHAPTERS];
  const STUDY_ORDER = [...CURRICULUM_ORDER, ...SUPPLEMENTAL_ORDER];
  const RULE_CARDS = window.TAKKEN_RULE_CARDS || {};
  const RULE_TRANSFERS = window.TAKKEN_RULE_TRANSFERS || [];
  const ORDER = [...STUDY_ORDER, ...LEGACY_ORDER];
  const CHAPTERS = [...CURRICULUM_CHAPTERS, ...LEGACY_CHAPTERS];
  let selectedTextbookChapterId = "";
  const STUDY_GROUPS = TEXTBOOK_RANGE_ENTRIES.map(([rangeId, textbookRange]) => {
    const entries = CURRICULUM_CHAPTERS
      .map((chapter, chapterIndex) => ({ chapter, chapterIndex }))
      .filter(({ chapter }) => chapter.textbookRangeId === rangeId);
    const ids = [...new Set(entries.flatMap(({ chapter }) => chapter.ids))];
    return {
      id: rangeId,
      label: `${textbookRange.label}（${entries.length}単元・${ids.length}問）`,
      sectionIds: textbookRange.sectionIds || [],
      entries
    };
  });
  const LEGACY_CHAPTER_ENTRIES = LEGACY_CHAPTERS.map((chapter, legacyIndex) => ({
    chapter,
    chapterIndex: CURRICULUM_CHAPTERS.length + legacyIndex
  }));
  // 単元の結果と地図で同じ順番を使い、途中の単元は先に終える。
  function nextPathUnit(chapter) {
    const i = Math.max(0, CURRICULUM_CHAPTERS.indexOf(chapter));
    return [...CURRICULUM_CHAPTERS.slice(i), ...CURRICULUM_CHAPTERS.slice(0, i)]
      .find((unit) => unit.ids.some((id) => !isContacted(id) && DAILY_COVERAGE.eligible(QUESTIONS[id], state.examProfile)));
  }

  function pathChapter() {
    return chapterModeChapter() || CURRICULUM_CHAPTERS.find((chapter) => chapter.id === state.pathChapterId);
  }

  function adventureRegions() {
    const current = chapterModeChapter();
    const slot = !current && state.questFocus === drillSlot(state.practicalDrill) && state.questFocus.split("/")[0];
    const area = CURRICULUM_CHAPTERS.filter((item) => item.textbookRangeId === (slot === "other" ? "taxOther" : slot));
    const unit = current?.textbookPart && !state.finished ? current : nextPathUnit(area[0] || pathChapter());
    return STUDY_GROUPS.map((group) => ({
      id: group.id,
      label: group.label,
      units: group.entries.map(({ chapter, chapterIndex }) => {
        const snapshot = unitLearningSnapshot(chapter);
        return {
          chapterIndex,
          label: chapter.topicLabel || chapter.label,
          optional: !chapter.ids.some((id) => DAILY_COVERAGE.eligible(QUESTIONS[id], state.examProfile)),
          total: snapshot.baseIds.length,
          contacted: snapshot.baseContacted,
          retained: snapshot.baseRetained,
          active: chapter === unit,
          savedAt: state.questBookmarks[chapter.id]?.at || 0,
          savedNumber: chapter.ids.indexOf(state.questBookmarks[chapter.id]?.id) + 1,
          resume: Boolean(state.questBookmarks[chapter.id]) ||
            (chapter === current && !state.finished && snapshot.baseContacted > 0)
        };
      })
    }));
  }
  window.TAKKEN_QUEST_PROVIDER = Object.freeze({
    regions: adventureRegions,
    totals: () => ({
      answers: (Number(state.attempts) || 0) +
        (Number(state.practicalDrill?.attempts) || 0) +
        (Number(state.calculationDrill?.attempts) || 0),
      chestsOpened: Number(state.chestsOpened) || 0
    }),
    canStart: () => !state.officialExamSession && !(isMockMode() && !state.mock.finalized),
    sessions: questSessions,
    recent: recentQuest,
    pause: pauseQuest,
    visibility: updateTrainingVisibility,
    timer: () => isMockMode() && !state.mock.finalized ? mockTimeText() : "",
    choice: (play) => state.questChoices?.[choiceKey(play)],
    draftChoice,
    choiceKey,
    resume: resumeQuest,
    resumeDrill: () => Boolean(drillSlot(state.practicalDrill) && resumeActiveLearningSession()),
    start: (chapterIndex) => {
      if (state.officialExamSession || !CHAPTERS[chapterIndex] || (isMockMode() && !state.mock.finalized)) return false;
      return selectChapter(chapterIndex, { fromPath: true }) !== false;
    }
  });

  const TOPIC_REFS = {
    "免許": "第1分冊 宅建業法 / 免許",
    "宅建士": "第1分冊 宅建業法 / 宅建士",
    "従業者": "第1分冊 宅建業法 / 従業者",
    "広告": "第1分冊 宅建業法 / 広告規制",
    "標識": "第1分冊 宅建業法 / 標識・案内所",
    "案内所": "第1分冊 宅建業法 / 案内所",
    "重要事項説明": "第1分冊 宅建業法 / 35条書面",
    "37条書面": "第1分冊 宅建業法 / 37条書面",
    "契約制限": "第1分冊 宅建業法 / 契約制限",
    "媒介契約": "第1分冊 宅建業法 / 媒介契約",
    "報酬": "第1分冊 宅建業法 / 報酬額",
    "手付金等": "第1分冊 宅建業法 / 金銭保全",
    "営業保証金": "第1分冊 宅建業法 / 保証金",
    "保証協会": "第1分冊 宅建業法 / 保証協会",
    "監督処分": "第1分冊 宅建業法 / 監督処分"
  };

  const REIWA_BANK = window.TAKKEN_REIWA_EXAM_BANK;
  const REIWA_FORMS = Array.isArray(REIWA_BANK?.forms) ? REIWA_BANK.forms.map((form) => ({
    id: String(form.id),
    label: String(form.label || form.id),
    ids: (Array.isArray(form.questions) ? form.questions : []).map((question) => String(question.id)),
    evidenceClass: "recombined-practice",
    reiwaOriginal: true
  })) : [];
  const CASE_FORMS = (window.TAKKEN_CASE_EXAM_BANK?.forms || []).map(form => ({
    id: form.id, label: form.label, shortLabel: form.shortLabel,
    ids: form.questions.map(question => question.id),
    evidenceClass: form.evidenceClass, authoredCase: true
  }));
  const CASE_QUESTIONS = Object.fromEntries((window.TAKKEN_CASE_EXAM_BANK?.forms || [])
    .flatMap(form => form.questions.map(question => [question.id, question])));
  const REIWA_QUESTIONS = Object.fromEntries(
    (REIWA_BANK?.forms || []).flatMap((form) => (form.questions || []).map((question) => [question.id, question]))
  );
  const QUESTIONS = {
    ...(window.TAKKEN_QUESTIONS || {}),
    ...(window.TAKKEN_EXAM_QUESTIONS || {}),
    ...REIWA_QUESTIONS,
    ...CASE_QUESTIONS
  };
  const ALL_MOCK_FORMS = [...(EXAM_BLUEPRINT?.mockForms || []), ...REIWA_FORMS, ...CASE_FORMS];
  const idToChapter = new Map();
  CHAPTERS.forEach((chapter, chapterIndex) => {
    chapter.ids.forEach((id) => idToChapter.set(id, { ...chapter, chapterIndex }));
  });
  [...REIWA_FORMS, ...CASE_FORMS].forEach((form, formIndex) => {
    (EXAM_BLUEPRINT?.sections || []).forEach((section, sectionIndex) => {
      const ids = form.ids.filter((id) => QUESTIONS[id]?.sectionId === section.id);
      const chapter = {
        id: `${form.id}-${section.id}`,
        label: `${form.authoredCase ? "事例実戦" : "複合練習"} / ${section.label}`,
        topicLabel: `${form.label} ${section.label}`,
        ids,
        chapterIndex: CHAPTERS.length + formIndex * 5 + sectionIndex
      };
      ids.forEach((id) => idToChapter.set(id, chapter));
    });
  });

  const $ = (selector) => document.querySelector(selector);
  // 静的HTMLのIDは起動時に一度だけ取得し、クラス指定の3要素を補う。
  const elements = {
    ...Object.fromEntries(Array.from(document.querySelectorAll("[id]"), (node) => [node.id, node])),
    publicModeNote: $(".public-mode-note"),
    questCard: $(".quest-card"),
    officialLedgerPanel: $(".official-ledger"),
  };

  let fallbackIdSequence = 0;

  function createOpaqueId(prefix) {
    const timestamp = Date.now().toString(36);
    if (globalThis.crypto?.randomUUID) {
      return `${prefix}-${timestamp}-${globalThis.crypto.randomUUID()}`;
    }
    if (globalThis.crypto?.getRandomValues) {
      const bytes = new Uint8Array(12);
      globalThis.crypto.getRandomValues(bytes);
      const randomPart = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, "0")
      ).join("");
      return `${prefix}-${timestamp}-${randomPart}`;
    }
    fallbackIdSequence += 1;
    return `${prefix}-${timestamp}-${fallbackIdSequence.toString(36)}`;
  }

  function createCalculationDrillState() {
    return {
      version: CALCULATION_DRILL?.VERSION || 1,
      stage: "idle",
      queue: [],
      position: 0,
      preAnswerConfidence: "",
      currentAttempt: null,
      retryIds: [],
      masteredIds: [],
      history: {},
      attempts: 0,
      correctAttempts: 0,
      completedAt: ""
    };
  }

  function createPracticalDrillState() {
    return {
      version: PRACTICAL_VARIATIONS?.VERSION || 1,
      bankId: LEGACY_PRACTICAL_BANK_ID,
      bankVersion: PRACTICAL_VARIATIONS?.VERSION || 1,
      presentationKey: "",
      presentationOverrides: {},
      planMode: "",
      knockPreset: {
        difficulty: "hard",
        mode: "untouched",
        size: 20,
        unitId: "",
        lastPresentationOffset: null
      },
      vocabularyPreset: { mode: "weak", size: "10", topicId: "" },
      reformPreset: { mode: "weak", size: "10", topicId: "" },
      stage: "idle",
      scope: "business",
      unitId: "",
      sessionSize: 10,
      sessionIds: [],
      queue: [],
      position: 0,
      preAnswerConfidence: "",
      currentAttempt: null,
      retryIds: [],
      history: {},
      attempts: 0,
      correctAttempts: 0,
      sessionsCompleted: 0,
      sessionStartedAt: "",
      restrictionExamSession: null,
      restrictionExamResult: null,
      completedAt: ""
    };
  }

  const createState = () => ({
    stateSchemaVersion: STATE_SCHEMA_VERSION,
    examProfile: EXAM_PROFILE_GENERAL,
    index: 0,
    answered: null,
    attempts: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    focus: 0,
    crystals: 0,
    crystalSpent: 0,
    victories: 0,
    progressionVersion: PROGRESSION_VERSION,
    examContentVersion: EXAM_CONTENT_VERSION,
    questionBalanceVersion: QUESTION_BALANCE_VERSION,
    questionChoiceOrders: {},
    coreOrderLocks: [],
    questionBalanceAudit: {},
    totalXp: 0,
    chestProgress: 0,
    chestQuality: 0,
    chestsOpened: 0,
    loot: {},
    armoryRank: 0,
    questRewardClaims: {},
    analysisRewardClaims: {},
    adventureDays: {},
    weakRewards: {},
    step: 0,
    sessionId: createOpaqueId("session"),
    runMode: FIRST_PASS_PARAM ? RUN_MODE_FIRST_PASS : "quest",
    chapterModeId: "",
    adaptive: false,
    studyScope: DEFAULT_STUDY_SCOPE,
    questionStats: {},
    ruleTransferFirstAnswers: {},
    centralMarked: {},
    centralProgress: {},
    marked: {},
    autoMarked: {},
    activeCutCheck: null,
    dailyFinishedDate: "",
    questCompletion: null,
    daily: createDailyState(),
    mock: createMockState(),
    questBookmarks: {},
    questFocus: "",
    questChoices: {},
    mockHistory: [],
    officialExamHistory: [],
    officialExamSession: null,
    officialExamExposure: {},
    missionLog: {},
    calculationDrill: createCalculationDrillState(),
    practicalDrill: createPracticalDrillState(),
    saveMeta: {
      lastExportedAt: "",
      lastExportHash: ""
    },
    syncMeta: {
      generation: 0,
      revision: 0,
      updatedAt: "",
      writerId: "",
      baseRevision: 0,
      clock: {}
    },
    sprint: {
      endsAt: null,
      completed: 0
    },
    finished: false
  });

  let initializing = PUBLIC_STATIC_MODE;
  let state = loadState();
  if (FIRST_PASS_PARAM && !isMockMode()) state.runMode = RUN_MODE_FIRST_PASS;
  syncWriterId = createOpaqueId("writer");
  syncBaseState = STATE_SYNC?.clone ? STATE_SYNC.clone(state) : JSON.parse(JSON.stringify(state));
  applyQuestionBalance();
  if (!saveStoreSession.writeBlocked) saveState();
  if (saveStoreSession.notice) {
    setSaveTransferStatus(saveStoreSession.notice, saveStoreSession.isError);
  }
  let isAdvancing = false;
  let advanceTimer;
  let choiceSaveTimer;
  let calculationKeyReadyAt = 0;
  let isFlushingEvents = false;
  let practicalGroundingDraft = { questionId: "", axes: new Set() };
  let activeDayKey = todayKey();
  const logConnection = {
    checked: false,
    available: false,
    message: "確認中"
  };
  const todayQuest = {
    status: "loading",
    date: todayKey(),
    questId: "",
    ids: [],
    items: [],
    source: "loading",
    mode: "coverage",
    scope: DEFAULT_STUDY_SCOPE,
    message: "固定10問: 読込中"
  };

  function localDateKey(value) {
    const now = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(now.getTime())) return "";
    const parts = Object.fromEntries(
      JST_DATE_FORMATTER.formatToParts(now)
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, part.value])
    );
    const year = parts.year;
    const month = parts.month;
    const day = parts.day;
    return `${year}-${month}-${day}`;
  }

  function todayKey() {
    return localDateKey(new Date());
  }

  function normalizedCorrectDayKeys(stats) {
    const keys = [
      ...(Array.isArray(stats?.correctDayKeys) ? stats.correctDayKeys : []),
      localDateKey(stats?.lastCorrectAt),
      localDateKey(stats?.centralLastCorrectAt)
    ].filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
    return [...new Set(keys)].sort().slice(-8);
  }

  function normalizedComprehensionDayKeys(stats) {
    const hasRecordedGate = Object.prototype.hasOwnProperty.call(
      stats || {},
      "clearDayKeys"
    );
    const baseline = hasRecordedGate
      ? (Array.isArray(stats?.clearDayKeys) ? stats.clearDayKeys : [])
      : normalizedCorrectDayKeys(stats);
    const keys = [
      ...baseline,
      localDateKey(stats?.lastClearAt)
    ].filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
    return [...new Set(keys)].sort().slice(-8);
  }

  function normalizedClearAtHistory(stats) {
    const values = [
      ...(Array.isArray(stats?.clearAtHistory) ? stats.clearAtHistory : []),
      stats?.lastClearAt
    ]
      .map((value) => String(value || ""))
      .filter((value) => Number.isFinite(Date.parse(value)));
    return [...new Set(values)]
      .sort((left, right) => Date.parse(left) - Date.parse(right))
      .slice(-16);
  }

  function updatedClearEvidence(stats, recordedAt, cleared) {
    const recordedDay = localDateKey(recordedAt) || todayKey();
    const clearDayKeys = normalizedComprehensionDayKeys(stats)
      .filter((day) => day !== recordedDay);
    const hadTimestampHistory = Object.prototype.hasOwnProperty.call(
      stats || {},
      "clearAtHistory"
    );
    const clearAtHistory = normalizedClearAtHistory(stats)
      .filter((value) => localDateKey(value) !== recordedDay);
    if (cleared) {
      clearDayKeys.push(recordedDay);
      clearAtHistory.push(recordedAt);
    }
    const uniqueHistory = [...new Set(clearAtHistory)]
      .sort((left, right) => Date.parse(left) - Date.parse(right))
      .slice(-16);
    const previousLastClearAt = String(stats?.lastClearAt || "");
    const lastClearAt = cleared
      ? recordedAt
      : localDateKey(previousLastClearAt) === recordedDay
        ? (uniqueHistory.at(-1) || "")
        : previousLastClearAt;
    return {
      clearDayKeys: [...new Set(clearDayKeys)].sort().slice(-8),
      clearAtHistory: cleared || hadTimestampHistory ? uniqueHistory : undefined,
      lastClearAt
    };
  }

  function retentionSpacingSatisfied(stats) {
    // Saves created before timestamp evidence existed keep their prior retention
    // status. The next clear starts the stricter, time-spaced evidence trail.
    if (!Object.prototype.hasOwnProperty.call(stats || {}, "clearAtHistory")) return true;
    const activeDays = new Set(normalizedComprehensionDayKeys(stats));
    const evidence = normalizedClearAtHistory(stats)
      .filter((value) => activeDays.has(localDateKey(value)));
    for (let left = 0; left < evidence.length; left += 1) {
      for (let right = left + 1; right < evidence.length; right += 1) {
        if (
          localDateKey(evidence[left]) !== localDateKey(evidence[right]) &&
          Date.parse(evidence[right]) - Date.parse(evidence[left]) >= CLEAR_RECALL_MIN_INTERVAL_MS
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function normalizedUnderstandingDayKeys(stats) {
    const lastPassedDay = localDateKey(stats?.lastUnderstandingPassedAt);
    const lastAttemptDay = localDateKey(stats?.lastUnderstandingAt);
    const includeLastPassed = Boolean(
      lastPassedDay &&
      (stats?.lastUnderstandingPassed !== false || lastPassedDay !== lastAttemptDay)
    );
    const keys = [
      ...(Array.isArray(stats?.understandingDayKeys) ? stats.understandingDayKeys : []),
      includeLastPassed ? lastPassedDay : ""
    ].filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
    return [...new Set(keys)].sort().slice(-8);
  }

  function createDailyState() {
    return {
      date: todayKey(),
      answers: 0,
      correct: 0,
      wrong: 0,
      weakAdded: 0,
      target: DAILY_TARGET,
      planIds: [],
      planVersion: STUDY_PLAN_VERSION,
      planMode: "coverage",
      planScope: DEFAULT_STUDY_SCOPE,
      planUnitId: ""
    };
  }

  function normalizeDailyState(input) {
    const fresh = createDailyState();
    if (!input || input.date !== fresh.date) {
      return fresh;
    }
    return {
      ...fresh,
      ...input,
      target: Number(input.target) || DAILY_TARGET,
      answers: Number(input.answers) || 0,
      correct: Number(input.correct) || 0,
      wrong: Number(input.wrong) || 0,
      weakAdded: Number(input.weakAdded) || 0,
      planIds: Array.isArray(input.planIds)
        ? input.planIds.filter((id) => STUDY_ORDER.includes(id)).slice(0, DAILY_TARGET)
        : [],
      planVersion: Number(input.planVersion) || 0,
      planMode: ["mastery", "unit", "spaced"].includes(input.planMode) ? input.planMode : "coverage",
      planScope: STUDY_SCOPE_IDS.has(input.planScope) ? input.planScope : DEFAULT_STUDY_SCOPE,
      planUnitId: TEXTBOOK_CHAPTERS.some((chapter) => chapter.id === input.planUnitId)
        ? String(input.planUnitId)
        : ""
    };
  }

  function normalizeSprintState(input) {
    return {
      endsAt: input?.endsAt || null,
      completed: Number(input?.completed) || 0
    };
  }

  function mockFormById(formId) {
    return ALL_MOCK_FORMS.find((form) => form.id === formId) || null;
  }

  function mockFormEvidenceClass(form) {
    return String(form?.evidenceClass || "independent-current-law");
  }

  function normalizeExamProfile(value) {
    return EXAM_PROFILE_IDS.has(String(value || ""))
      ? String(value)
      : EXAM_PROFILE_GENERAL;
  }

  function examProfileQuestionCount(profile = state?.examProfile) {
    return normalizeExamProfile(profile) === EXAM_PROFILE_FIVE_EXEMPT ? 45 : 50;
  }

  function examProfileDurationMinutes(profile = state?.examProfile) {
    return normalizeExamProfile(profile) === EXAM_PROFILE_FIVE_EXEMPT ? 110 : 120;
  }

  function examProfileSummary(profile = state?.examProfile) {
    return `${examProfileQuestionCount(profile)}問・${examProfileDurationMinutes(profile)}分`;
  }

  function examProfileTimeAllocation(profile = state?.examProfile) {
    const normalized = normalizeExamProfile(profile);
    const firstPassMinutes = normalized === EXAM_PROFILE_FIVE_EXEMPT ? 90 : 100;
    return `${examProfileQuestionCount(normalized)}問演習は${firstPassMinutes}分で一周、残り20分を保留・マークミス確認へ。1問で止まり続けず、根拠が出ない肢は保留して戻ります。`;
  }

  function mockIdsForForm(form, profile = state?.examProfile) {
    if (!form) return [];
    return normalizeExamProfile(profile) === EXAM_PROFILE_FIVE_EXEMPT
      ? form.ids.filter((id) => QUESTIONS[id]?.sectionId !== "other").slice(0, 45)
      : form.ids.slice(0, 50);
  }

  function createMockState(formId = "", examProfile = EXAM_PROFILE_GENERAL) {
    return {
      formId,
      examProfile: normalizeExamProfile(examProfile),
      position: 0,
      startedAt: "",
      finishedAt: "",
      elapsedMs: 0,
      results: [],
      finalized: false
    };
  }

  function normalizeMockState(input, core) {
    const form = mockFormById(String(input?.formId || ""));
    if (!form) return createMockState("", input?.examProfile);
    const examProfile = normalizeExamProfile(input?.examProfile);
    const formIds = mockIdsForForm(form, examProfile);
    const sourceResults = Array.isArray(input?.results) ? input.results : [];
    const results = [];
    for (const id of formIds) {
      const source = sourceResults[results.length];
      if (!source || source.id !== id) break;
      const selected = Number(source.selected);
      if (!Number.isInteger(selected) || selected < 0 || selected > 3 || !QUESTIONS[id]) break;
      const question = core?.[id] || QUESTIONS[id];
      results.push({
        id,
        selected,
        correct: selected === question.answer,
        sectionId: question.sectionId || "",
        tag: question.tag || ""
      });
    }
    const finalized = Boolean(input?.finalized) && results.length === formIds.length;
    return {
      formId: form.id,
      examProfile,
      position: Math.min(
        formIds.length - 1,
        Math.max(0, Number(input?.position) || 0)
      ),
      startedAt: String(input?.startedAt || ""),
      pausedAt: validPauseTime(input?.pausedAt),
      hiddenAt: validPauseTime(input?.hiddenAt),
      recordedMs: Math.max(0, Number(input?.recordedMs) || 0),
      recordedDay: String(input?.recordedDay || ""),
      recordedDayMs: Math.max(0, Number(input?.recordedDayMs) || 0),
      pausedMs: Math.max(0, Number(input?.pausedMs) || 0),
      finishedAt: finalized ? String(input?.finishedAt || "") : "",
      elapsedMs: finalized ? Math.max(0, Number(input?.elapsedMs) || 0) : 0,
      results,
      finalized
    };
  }

  function trimMockHistory(input, limitPerBucket = 10) {
    const rows = Array.isArray(input) ? input : [];
    const buckets = new Map();
    rows.forEach((item, index) => {
      const form = mockFormById(String(item?.formId || ""));
      if (!form) return;
      const bucket = `${normalizeExamProfile(item?.examProfile)}:${mockFormEvidenceClass(form)}:${form.id}`;
      if (!buckets.has(bucket)) buckets.set(bucket, []);
      buckets.get(bucket).push(index);
    });
    const keep = new Set();
    buckets.forEach((indices) => {
      indices.slice(-limitPerBucket).forEach((index) => keep.add(index));
    });
    return rows.filter((_, index) => keep.has(index));
  }

  function normalizeMockHistory(input) {
    const normalized = (Array.isArray(input) ? input : [])
      .filter((item) => mockFormById(String(item?.formId || "")))
      .map((item) => {
        const examProfile = normalizeExamProfile(item?.examProfile);
        const questionCount = examProfileQuestionCount(examProfile);
        const completedAt = Number.isFinite(Date.parse(item?.completedAt))
          ? new Date(item.completedAt).toISOString()
          : "";
        const dayKey = /^\d{4}-\d{2}-\d{2}$/.test(String(item?.dayKey || ""))
          ? String(item.dayKey)
          : "";
        const evidenceVersion = Number(item?.evidenceVersion) === INTERNAL_MOCK_EVIDENCE_VERSION &&
          item?.lawBaseline === "2026-04-01" && completedAt && dayKey &&
          localDateKey(completedAt) === dayKey
          ? INTERNAL_MOCK_EVIDENCE_VERSION
          : 0;
        return {
          formId: String(item.formId),
          examProfile,
          evidenceVersion,
          lawBaseline: evidenceVersion ? "2026-04-01" : "",
          questionCount,
          completedAt,
          dayKey: evidenceVersion ? dayKey : "",
          score: Math.min(questionCount, Math.max(0, Number(item.score) || 0)),
          elapsedMs: Math.max(0, Number(item.elapsedMs) || 0),
          sectionScores: item.sectionScores && typeof item.sectionScores === "object"
            ? { ...item.sectionScores }
            : {}
        };
      })
      .sort((left, right) => Date.parse(left.completedAt || "") - Date.parse(right.completedAt || ""));
    return trimMockHistory(normalized);
  }

  function boundedInteger(value, maximum) {
    return Math.min(maximum, Math.max(0, Math.trunc(Number(value) || 0)));
  }

  function officialExamDefinition(examId) {
    return OFFICIAL_EXAM_BY_ID[String(examId || "")] || null;
  }

  function legacyOfficialExamId(item) {
    const year = Number(item?.year);
    if (year === 2020 || year === 2021) return `${year}-legacy`;
    const examId = String(year || "");
    return officialExamDefinition(examId) ? examId : "";
  }

  function normalizeOfficialExamAnswers(examId, input, questionCount = 50) {
    const definition = officialExamDefinition(examId);
    if (!definition) return {};
    const answers = {};
    definition.answers.slice(0, questionCount).forEach((unused, index) => {
      const number = index + 1;
      const selected = Number(input?.[number]);
      if (Number.isInteger(selected) && selected >= 1 && selected <= 4) {
        answers[number] = selected;
      }
    });
    return answers;
  }

  function normalizedUtcOffsetMinutes(value) {
    const offset = Number(value);
    return Number.isInteger(offset) && offset >= -840 && offset <= 840
      ? offset
      : null;
  }

  function dayKeyAtUtcOffset(value, offsetMinutes) {
    const timestamp = Date.parse(value);
    const offset = normalizedUtcOffsetMinutes(offsetMinutes);
    if (!Number.isFinite(timestamp) || offset === null) return "";
    return new Date(timestamp - offset * 60000).toISOString().slice(0, 10);
  }

  function inferUtcOffsetMinutes(value, expectedDayKey) {
    if (!BUSINESS_MASTERY?.dayKey(expectedDayKey) || !Number.isFinite(Date.parse(value))) {
      return null;
    }
    const currentOffset = new Date(value).getTimezoneOffset();
    if (dayKeyAtUtcOffset(value, currentOffset) === expectedDayKey) return currentOffset;
    for (let offset = -840; offset <= 840; offset += 1) {
      if (dayKeyAtUtcOffset(value, offset) === expectedDayKey) return offset;
    }
    return null;
  }

  function officialExamAnswerObjectValid(examId, input, requireComplete = false, questionCount = 50) {
    const definition = officialExamDefinition(examId);
    if (!definition || !input || typeof input !== "object" || Array.isArray(input)) return false;
    const keys = Object.keys(input);
    if (requireComplete && keys.length !== questionCount) return false;
    return keys.every((key) => {
      const number = Number(key);
      return String(number) === key && Number.isInteger(number) && number >= 1 && number <= questionCount &&
        Number.isInteger(input[key]) && input[key] >= 1 && input[key] <= 4;
    });
  }

  function normalizeOfficialExamExposure(input) {
    return Object.fromEntries(
      Object.entries(input && typeof input === "object" && !Array.isArray(input) ? input : {})
        .filter(([examId]) => Boolean(officialExamDefinition(examId)))
        .map(([examId, item]) => {
          const firstOpenedAt = Number.isFinite(Date.parse(item?.firstOpenedAt))
            ? String(item.firstOpenedAt).slice(0, 64)
            : "";
          const suppliedDayKey = BUSINESS_MASTERY?.dayKey(item?.firstOpenedDayKey);
          const suppliedOffset = normalizedUtcOffsetMinutes(item?.firstOpenedUtcOffsetMinutes);
          const inferredOffset = suppliedOffset ?? inferUtcOffsetMinutes(firstOpenedAt, suppliedDayKey);
          const firstOpenedUtcOffsetMinutes = inferredOffset ??
            (firstOpenedAt ? new Date(firstOpenedAt).getTimezoneOffset() : null);
          const firstOpenedDayKey = firstOpenedAt
            ? dayKeyAtUtcOffset(firstOpenedAt, firstOpenedUtcOffsetMinutes)
            : "";
          if (!firstOpenedAt || !firstOpenedDayKey) return null;
          const source = ["full-exam", "daily-drill", "manual", "history"].includes(item?.source)
            ? item.source
            : "history";
          return [examId, {
            firstOpenedAt,
            firstOpenedDayKey,
            firstOpenedUtcOffsetMinutes,
            source
          }];
        })
        .filter(Boolean)
    );
  }

  function mergeOfficialExamExposure(exposure, examId, source, openedAt, openedUtcOffsetMinutes = null) {
    const id = String(examId || "");
    if (!officialExamDefinition(id) || !Number.isFinite(Date.parse(openedAt))) return exposure;
    const current = normalizeOfficialExamExposure(exposure);
    const candidateAt = String(openedAt).slice(0, 64);
    const existingAt = Date.parse(current[id]?.firstOpenedAt || "");
    if (!Number.isFinite(existingAt) || Date.parse(candidateAt) < existingAt) {
      const offset = normalizedUtcOffsetMinutes(openedUtcOffsetMinutes) ??
        new Date(candidateAt).getTimezoneOffset();
      current[id] = {
        firstOpenedAt: candidateAt,
        firstOpenedDayKey: dayKeyAtUtcOffset(candidateAt, offset),
        firstOpenedUtcOffsetMinutes: offset,
        source: ["full-exam", "daily-drill", "manual", "history"].includes(source) ? source : "history"
      };
    }
    return current;
  }

  function mergeOfficialExamExposureLedgers(...ledgers) {
    return ledgers.reduce((merged, ledger) => {
      Object.entries(normalizeOfficialExamExposure(ledger)).forEach(([examId, item]) => {
        merged = mergeOfficialExamExposure(
          merged,
          examId,
          item.source,
          item.firstOpenedAt,
          item.firstOpenedUtcOffsetMinutes
        );
      });
      return merged;
    }, {});
  }

  function recordOfficialExamExposure(examId, source, openedAt = new Date().toISOString()) {
    const id = String(examId || "");
    if (!officialExamDefinition(id) || !Number.isFinite(Date.parse(openedAt))) return false;
    state.officialExamExposure = normalizeOfficialExamExposure(state.officialExamExposure);
    if (state.officialExamExposure[id]) return false;
    state.officialExamExposure = mergeOfficialExamExposure(
      state.officialExamExposure,
      id,
      source,
      openedAt,
      new Date(openedAt).getTimezoneOffset()
    );
    return true;
  }

  function createOfficialExamSession() {
    return {
      evidenceVersion: OFFICIAL_EXAM_EVIDENCE_VERSION,
      scoringBasis: OFFICIAL_HISTORICAL_SCORING_BASIS,
      examId: "",
      examProfile: EXAM_PROFILE_GENERAL,
      attemptType: "initial",
      startedAt: "",
      startedDayKey: "",
      startedUtcOffsetMinutes: null,
      appUnseenAtStart: false,
      currentLawBaseline: CURRENT_LAW_BASELINE,
      answers: {},
      position: 0
    };
  }

  function normalizeOfficialExamSession(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const examId = String(input.examId || "");
    if (!officialExamDefinition(examId)) return null;
    const attemptType = input.attemptType === "retest" ? "retest" : "initial";
    const examProfile = normalizeExamProfile(input.examProfile);
    const questionCount = examProfileQuestionCount(examProfile);
    const startedAt = Number.isFinite(Date.parse(input.startedAt))
      ? String(input.startedAt).slice(0, 64)
      : "";
    if (!startedAt) return null;
    const suppliedStartedDayKey = BUSINESS_MASTERY?.dayKey(input.startedDayKey);
    const requestedVersion = Number(input.evidenceVersion) || 0;
    const suppliedOffset = normalizedUtcOffsetMinutes(input.startedUtcOffsetMinutes);
    const legacyOffset = inferUtcOffsetMinutes(startedAt, suppliedStartedDayKey);
    const answerEvidenceValid =
      officialExamAnswerObjectValid(examId, input.answers || {}, false, questionCount) &&
      typeof input.appUnseenAtStart === "boolean";
    const version3Valid = requestedVersion >= OFFICIAL_EXAM_EVIDENCE_VERSION &&
      input.scoringBasis === OFFICIAL_HISTORICAL_SCORING_BASIS &&
      suppliedOffset !== null &&
      dayKeyAtUtcOffset(startedAt, suppliedOffset) === suppliedStartedDayKey &&
      answerEvidenceValid;
    const version2Valid = !version3Valid &&
      requestedVersion >= OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION &&
      legacyOffset !== null &&
      input.lawBaseline === CURRENT_LAW_BASELINE &&
      typeof input.lawChecked === "boolean" &&
      answerEvidenceValid;
    const evidenceVersion = version3Valid
      ? OFFICIAL_EXAM_EVIDENCE_VERSION
      : version2Valid
        ? OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION
        : 0;
    const startedUtcOffsetMinutes = version3Valid ? suppliedOffset : version2Valid ? legacyOffset : null;
    const startedDayKey = evidenceVersion ? suppliedStartedDayKey : localDateKey(startedAt);
    return {
      evidenceVersion,
      scoringBasis: version3Valid ? OFFICIAL_HISTORICAL_SCORING_BASIS : "",
      examId,
      examProfile,
      attemptType,
      startedAt,
      startedDayKey,
      startedUtcOffsetMinutes,
      appUnseenAtStart: evidenceVersion >= OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION && Boolean(input.appUnseenAtStart),
      currentLawBaseline: version3Valid ? CURRENT_LAW_BASELINE : "",
      lawBaseline: version2Valid && input.lawBaseline === CURRENT_LAW_BASELINE
        ? CURRENT_LAW_BASELINE
        : "",
      answers: normalizeOfficialExamAnswers(examId, input.answers, questionCount),
      position: Math.min(questionCount - 1, Math.max(0, Math.trunc(Number(input.position) || 0))),
      lawChecked: version2Valid && Boolean(input.lawChecked)
    };
  }

  function normalizeOfficialExamHistory(input) {
    const normalized = (Array.isArray(input) ? input : [])
      .map((item) => {
        const suppliedExamId = String(item?.examId || "");
        const examId = officialExamDefinition(suppliedExamId)
          ? suppliedExamId
          : legacyOfficialExamId(item);
        if (!examId) return null;
        const definition = officialExamDefinition(examId);
        const legacySessionAmbiguous = !definition &&
          (examId === "2020-legacy" || examId === "2021-legacy");
        const sourceMode = item?.sourceMode === "timed-answer-sheet"
          ? "timed-answer-sheet"
          : "self-report";
        const examProfile = normalizeExamProfile(item?.examProfile);
        const questionCount = examProfileQuestionCount(examProfile);
        const durationMinutes = examProfileDurationMinutes(examProfile);
        const answers = sourceMode === "timed-answer-sheet"
          ? normalizeOfficialExamAnswers(examId, item.answers, questionCount)
          : {};
        const scored = definition && Object.keys(answers).length === questionCount
          ? scoreOfficialExamAnswers(examId, answers, examProfile)
          : null;
        const rights = scored
          ? scored.sectionScores.rights
          : boundedInteger(item.rights, 14);
        const restrictions = scored
          ? scored.sectionScores.restrictions
          : boundedInteger(item.restrictions, 8);
        const business = scored
          ? scored.sectionScores.business
          : boundedInteger(item.business, 20);
        const taxOther = scored
          ? scored.sectionScores.taxOther
          : boundedInteger(item.taxOther, examProfile === EXAM_PROFILE_FIVE_EXEMPT ? 3 : 8);
        const score = scored ? scored.score : boundedInteger(item.score, questionCount);
        const completedAt = Number.isFinite(Date.parse(item.completedAt))
          ? String(item.completedAt).slice(0, 64)
          : "";
        if (!completedAt) return null;
        const startedAt = Number.isFinite(Date.parse(item.startedAt))
          ? String(item.startedAt).slice(0, 64)
          : "";
        const suppliedStartedDayKey = BUSINESS_MASTERY?.dayKey(item.startedDayKey);
        const suppliedOffset = normalizedUtcOffsetMinutes(item.startedUtcOffsetMinutes);
        const legacyOffset = inferUtcOffsetMinutes(startedAt, suppliedStartedDayKey);
        const rawElapsedMinutes = item.elapsedMinutes;
        const commonEvidenceValid = sourceMode === "timed-answer-sheet" &&
          officialExamAnswerObjectValid(examId, item.answers, true, questionCount) &&
          typeof item.appUnseenAtStart === "boolean" &&
          item.timed120 === true &&
          Number.isInteger(rawElapsedMinutes) && rawElapsedMinutes >= 1 &&
          rawElapsedMinutes <= durationMinutes &&
          Boolean(startedAt) && Date.parse(completedAt) >= Date.parse(startedAt);
        const version3Valid = Number(item.evidenceVersion) >= OFFICIAL_EXAM_EVIDENCE_VERSION &&
          item.scoringBasis === OFFICIAL_HISTORICAL_SCORING_BASIS &&
          suppliedOffset !== null &&
          dayKeyAtUtcOffset(startedAt, suppliedOffset) === suppliedStartedDayKey &&
          commonEvidenceValid;
        const version2Valid = !version3Valid &&
          Number(item.evidenceVersion) >= OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION &&
          legacyOffset !== null &&
          item.lawBaseline === CURRENT_LAW_BASELINE &&
          item.lawChecked === true &&
          commonEvidenceValid;
        const evidenceVersion = version3Valid
          ? OFFICIAL_EXAM_EVIDENCE_VERSION
          : version2Valid
            ? OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION
            : 0;
        const startedUtcOffsetMinutes = version3Valid ? suppliedOffset : version2Valid ? legacyOffset : null;
        const startedDayKey = evidenceVersion ? suppliedStartedDayKey : startedAt ? localDateKey(startedAt) : "";
        const normalizedElapsedMinutes = Number(item.elapsedMinutes);
        return {
          recordId: cleanMissionText(
            item.recordId ||
              `${examId}-${item.attemptType === "retest" ? "retest" : "initial"}-${sourceMode}-${completedAt}`,
            180
          ),
          examId,
          year: definition?.year || Number(item.year),
          legacySessionAmbiguous,
          attemptType: item.attemptType === "retest" ? "retest" : "initial",
          sourceMode,
          examProfile,
          questionCount,
          evidenceVersion,
          scoringBasis: version3Valid ? OFFICIAL_HISTORICAL_SCORING_BASIS : "",
          startedAt,
          startedDayKey,
          startedUtcOffsetMinutes,
          appUnseenAtStart: evidenceVersion >= OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION && Boolean(item.appUnseenAtStart),
          currentLawBaseline: version3Valid ? CURRENT_LAW_BASELINE : "",
          lawBaseline: version2Valid && item.lawBaseline === CURRENT_LAW_BASELINE
            ? CURRENT_LAW_BASELINE
            : "",
          timed120: sourceMode === "timed-answer-sheet" &&
            Boolean(item.timed120 ?? (Number(item.elapsedMinutes) <= durationMinutes)),
          lawChecked: version2Valid && Boolean(item.lawChecked),
          answers,
          score,
          rights,
          restrictions,
          business,
          taxOther,
          elapsedMinutes: Number.isInteger(normalizedElapsedMinutes) &&
            normalizedElapsedMinutes >= 1 && normalizedElapsedMinutes <= 180
            ? normalizedElapsedMinutes
            : 0,
          completedAt
        };
      })
      .filter(Boolean)
      .filter((item) =>
        item.score === item.rights + item.restrictions + item.business + item.taxOther
      )
      .sort((left, right) =>
        (Date.parse(left.completedAt) || 0) - (Date.parse(right.completedAt) || 0)
      );
    const latestByAttempt = new Map();
    normalized.forEach((item) => {
      const key = `${item.examId}:${item.attemptType}:${item.sourceMode}`;
      latestByAttempt.set(key, item);
    });
    return [...latestByAttempt.values()].slice(-60);
  }

  function cleanMissionText(value, maximum = 120) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maximum);
  }

  function validReviewRule(value) {
    const note = cleanMissionText(value);
    const parts = note.split(/\s*(?:→|⇒|->)\s*/);
    return parts.length === 2 &&
      parts[0].length >= 2 &&
      parts[1].length >= 4 &&
      /(見る|読む|引く|囲む|書く|比べる|数える|確認する|探す|消す|選ぶ|分ける|戻る|止める|切る|付ける|つける|照合する|唱える|チェックする)/.test(parts[1]);
  }

  function normalizeOfficialDrill(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const definition = officialDrillDefinitionById(String(input.setId || ""));
    if (!definition) return null;
    const questionNumbers = new Set(definition.questions.map((item) => item.number));

    const answers = {};
    definition.questions.forEach((item) => {
      const answer = Number(input.answers?.[item.number]);
      if (Number.isInteger(answer) && answer >= 1 && answer <= 4) {
        answers[item.number] = answer;
      }
    });
    const legacyUncertain = [...new Set(
      (Array.isArray(input.uncertain) ? input.uncertain : [])
        .map(Number)
        .filter((number) => questionNumbers.has(number))
    )].sort((left, right) => left - right);
    const evidenceVersion = boundedInteger(input.evidenceVersion, 10);
    const confidence = {};
    definition.questions.forEach((item) => {
      const recorded = String(input.confidence?.[item.number] || "");
      if (recorded === "grounded" || recorded === "uncertain") {
        confidence[item.number] = recorded;
      } else if (Boolean(input.completed) && evidenceVersion < OFFICIAL_DRILL_EVIDENCE_VERSION) {
        confidence[item.number] = legacyUncertain.includes(item.number)
          ? "uncertain"
          : "grounded";
      }
    });
    const uncertain = [...new Set([
      ...legacyUncertain,
      ...Object.entries(confidence)
        .filter(([, value]) => value === "uncertain")
        .map(([number]) => Number(number))
    ])].sort((left, right) => left - right);
    const startedAt = Number.isFinite(Date.parse(input.startedAt))
      ? String(input.startedAt).slice(0, 64)
      : "";
    const submittedAt = Number.isFinite(Date.parse(input.submittedAt))
      ? String(input.submittedAt).slice(0, 64)
      : "";
    const completed =
      Boolean(input.completed) &&
      Boolean(submittedAt) &&
      Object.keys(answers).length === definition.questions.length &&
      (
        evidenceVersion < OFFICIAL_DRILL_EVIDENCE_VERSION ||
        Object.keys(confidence).length === definition.questions.length
      );
    const position = Math.min(
      definition.questions.length - 1,
      Math.max(0, Math.trunc(Number(input.position) || 0))
    );

    if (!completed) {
      return {
        setId: definition.id,
        position,
        startedAt,
        submittedAt: "",
        answers,
        confidence,
        uncertain,
        evidenceVersion,
        completed: false,
        score: 0,
        sectionScores: {},
        elapsedMinutes: 0,
        reviewTargets: [],
        reviewNotes: {},
        reviewCauses: {}
      };
    }

    const sectionScores = Object.fromEntries(
      Object.keys(OFFICIAL_DRILL_SECTION_LABELS).map((section) => [section, 0])
    );
    const reviewTargets = [];
    let score = 0;
    definition.questions.forEach((item) => {
      const correct = answers[item.number] === item.answer;
      if (correct) {
        score += 1;
        sectionScores[item.section] += 1;
      }
      if (!correct || uncertain.includes(item.number)) {
        reviewTargets.push(item.number);
      }
    });
    const derivedMinutes =
      startedAt && Date.parse(submittedAt) >= Date.parse(startedAt)
        ? Math.ceil(Math.floor((Date.parse(submittedAt) - Date.parse(startedAt)) / 1000) / 60)
        : 0;
    const elapsedMinutes = Math.min(
      180,
      Math.max(1, derivedMinutes || boundedInteger(input.elapsedMinutes, 180))
    );
    const reviewNotes = Object.fromEntries(
      reviewTargets
        .map((number) => [
          number,
          cleanMissionText(input.reviewNotes?.[number])
        ])
        .filter(([, note]) => note)
    );
    const reviewCauses = Object.fromEntries(
      reviewTargets
        .map((number) => [
          number,
          MISTAKE_CAUSE_IDS.has(input.reviewCauses?.[number])
            ? input.reviewCauses[number]
            : ""
        ])
        .filter(([, cause]) => cause)
    );

    return {
      setId: definition.id,
      position,
      startedAt,
      submittedAt,
      answers,
      confidence,
      uncertain,
      evidenceVersion,
      completed: true,
      score,
      sectionScores,
      elapsedMinutes,
      reviewTargets,
      reviewNotes,
      reviewCauses
    };
  }

  function normalizeMissionEntry(mission) {
    const officialDrill = normalizeOfficialDrill(mission?.officialDrill);
    const reviewNote = cleanMissionText(mission?.reviewNote);
    const drillReviewComplete = officialDrill?.completed
      ? officialDrill.reviewTargets.length === 0 ||
        officialDrill.reviewTargets.every((number) =>
          officialDrill.evidenceVersion >= OFFICIAL_DRILL_EVIDENCE_VERSION
            ? MISTAKE_CAUSE_IDS.has(officialDrill.reviewCauses?.[number]) &&
              validReviewRule(officialDrill.reviewNotes?.[number])
            : cleanMissionText(officialDrill.reviewNotes?.[number]).length >= 4
        )
      : null;
    return {
      officialQuestions: Boolean(mission?.officialQuestions || officialDrill?.completed),
      reviewed: drillReviewComplete === null
        ? Boolean(mission?.reviewed)
        : drillReviewComplete,
      reviewNote,
      minutes: boundedInteger(mission?.minutes, 600),
      sundayMode: ["full-mock", "short-review"].includes(mission?.sundayMode)
        ? mission.sundayMode
        : "",
      officialDrill
    };
  }

  function normalizeMissionLog(input) {
    return Object.fromEntries(
      Object.entries(input && typeof input === "object" && !Array.isArray(input) ? input : {})
        .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date))
        .slice(-180)
        .map(([date, mission]) => [
          date,
          normalizeMissionEntry(mission)
        ])
    );
  }

  function calculationIds(input) {
    const valid = new Set(CALCULATION_QUESTION_IDS);
    return [...new Set((Array.isArray(input) ? input : []).map(String))]
      .filter((id) => valid.has(id));
  }

  function normalizeCalculationHistory(input) {
    return Object.fromEntries(
      Object.entries(input && typeof input === "object" && !Array.isArray(input) ? input : {})
        .filter(([id]) => Boolean(CALCULATION_QUESTION_BY_ID[id]))
        .map(([id, item]) => [
          id,
          {
            attempts: boundedInteger(item?.attempts, 10000),
            correct: boundedInteger(item?.correct, 10000),
            wrong: boundedInteger(item?.wrong, 10000),
            uncertain: boundedInteger(item?.uncertain, 10000),
            lastSelected: Number.isInteger(Number(item?.lastSelected))
              ? Math.min(3, Math.max(0, Number(item.lastSelected)))
              : null,
            lastCorrect: Boolean(item?.lastCorrect),
            lastConfidence: ["confident", "uncertain", "wrong"].includes(item?.lastConfidence)
              ? item.lastConfidence
              : "",
            lastAnsweredAt: Number.isFinite(Date.parse(item?.lastAnsweredAt))
              ? String(item.lastAnsweredAt).slice(0, 64)
              : ""
          }
        ])
    );
  }

  function normalizeCalculationDrillState(input) {
    const fresh = createCalculationDrillState();
    if (!CALCULATION_QUESTION_IDS.length) return fresh;
    const retryIds = calculationIds(input?.retryIds);
    const masteredIds = calculationIds(input?.masteredIds)
      .filter((id) => !retryIds.includes(id));
    const legacyIdleDefaults = (input?.stage || "first") === "first" &&
      !(Number(input?.position) > 0) && !input?.currentAttempt &&
      !(Number(input?.attempts) > 0) && !(Number(input?.correctAttempts) > 0) &&
      !Object.keys(input?.history || {}).length && !retryIds.length && !masteredIds.length &&
      !input?.completedAt;
    let stage = legacyIdleDefaults
      ? "idle"
      : ["idle", "active", "first", "retry", "complete"].includes(input?.stage)
        ? input.stage
        : fresh.stage;
    if (stage === "complete" && retryIds.length) stage = "retry";
    let queue = stage === "idle" ? [] : calculationIds(input?.queue);
    if (!queue.length && !["idle", "complete"].includes(stage)) {
      queue = stage === "retry" && retryIds.length
        ? [...retryIds]
        : [...CALCULATION_QUESTION_IDS];
    }
    const position = queue.length
      ? Math.min(Math.max(Number(input?.position) || 0, 0), queue.length - 1)
      : 0;
    const currentId = queue[position];
    const rawAttempt = input?.currentAttempt;
    const selected = Number(rawAttempt?.selected);
    const currentQuestion = CALCULATION_QUESTION_BY_ID[currentId];
    const currentAttempt = currentQuestion && rawAttempt?.id === currentId &&
      Number.isInteger(selected) && selected >= 0 && selected < 4
      ? {
          id: currentId,
          selected,
          correct: selected === currentQuestion.answer,
          confidence: selected === currentQuestion.answer
            ? (["confident", "uncertain"].includes(rawAttempt?.confidence) ? rawAttempt.confidence : "")
            : "wrong"
        }
      : null;
    return {
      version: CALCULATION_DRILL?.VERSION || 1,
      stage,
      queue,
      position,
      currentAttempt,
      retryIds,
      masteredIds,
      history: normalizeCalculationHistory(input?.history),
      attempts: boundedInteger(input?.attempts, 100000),
      correctAttempts: boundedInteger(input?.correctAttempts, 100000),
      completedAt: stage === "complete" && Number.isFinite(Date.parse(input?.completedAt))
        ? String(input.completedAt).slice(0, 64)
        : ""
    };
  }

  function practicalQuestionSet(bankId = LEGACY_PRACTICAL_BANK_ID) {
    // The canonical hard IDs survive an asset-load failure. Rendering stops,
    // but a successful reload can resume the exact question and selected answer.
    if (bankId === BUSINESS_FULLSCORE_BANK_ID) return new Set(BUSINESS_DRILL_QUESTION_IDS);
    if (bankId === GUARANTEE_SPECIAL_BANK_ID) return new Set(GUARANTEE_SPECIAL_QUESTION_IDS);
    if (bankId === SUBJECT_SPRINT_BANK_ID) return new Set(SUBJECT_SPRINT_QUESTION_IDS);
    if (bankId === VOCABULARY_BANK_ID) return new Set(VOCABULARY_QUESTION_IDS);
    if (bankId === REFORM_2026_BANK_ID) return new Set(REFORM_2026_QUESTION_IDS);
    return new Set(PRACTICAL_QUESTION_IDS);
  }

  function practicalQuestionFor(id, bankId = state?.practicalDrill?.bankId) {
    if (bankId === BUSINESS_FULLSCORE_BANK_ID) return BUSINESS_DRILL_QUESTION_BY_ID[id] || null;
    if (bankId === GUARANTEE_SPECIAL_BANK_ID) return GUARANTEE_SPECIAL_QUESTION_BY_ID[id] || null;
    if (bankId === SUBJECT_SPRINT_BANK_ID) return SUBJECT_SPRINT_QUESTION_BY_ID[id] || null;
    if (bankId === VOCABULARY_BANK_ID) return VOCABULARY_QUESTION_BY_ID[id] || null;
    if (bankId === REFORM_2026_BANK_ID) return REFORM_2026_QUESTION_BY_ID[id] || null;
    return PRACTICAL_QUESTION_BY_ID[id] || null;
  }

  function practicalIds(input, bankId = LEGACY_PRACTICAL_BANK_ID) {
    const valid = practicalQuestionSet(bankId);
    return [...new Set((Array.isArray(input) ? input : []).map(String))]
      .filter((id) => valid.has(id));
  }

  function normalizeBusinessMistakeTags(input) {
    return Object.fromEntries(
      Object.entries(input && typeof input === "object" && !Array.isArray(input) ? input : {})
        .filter(([tag]) => BUSINESS_DIAGNOSTIC_TAGS.has(tag))
        .map(([tag, count]) => [tag, boundedInteger(count, 10000)])
        .filter(([, count]) => count > 0)
    );
  }

  function normalizeBusinessTagList(input) {
    return [...new Set((Array.isArray(input) ? input : []).map(String))]
      .filter((tag) => BUSINESS_DIAGNOSTIC_TAGS.has(tag))
      .slice(0, BUSINESS_DIAGNOSTIC_TAGS.size);
  }

  function officialExamProfileFor(item) {
    return normalizeExamProfile(item?.examProfile);
  }

  function officialExamQuestionCountFor(item) {
    const requested = Number(item?.questionCount);
    const expected = examProfileQuestionCount(officialExamProfileFor(item));
    return requested === expected ? expected : expected;
  }

  function officialExamDurationFor(item) {
    return examProfileDurationMinutes(officialExamProfileFor(item));
  }

  // Five-exempt answer sheets are Q1-45.  Their score layout is deliberately
  // self-contained: 14 rights + 8 restrictions + 3 tax + 20 business.
  function scoreOfficialExamAnswers(examId, answers, examProfile = EXAM_PROFILE_GENERAL) {
    const definition = officialExamDefinition(examId);
    if (!definition) return null;
    const profile = normalizeExamProfile(examProfile);
    const questionCount = examProfileQuestionCount(profile);
    const sectionScores = { rights: 0, restrictions: 0, business: 0, taxOther: 0 };
    let score = 0;
    definition.answers.slice(0, questionCount).forEach((expected, index) => {
      const number = index + 1;
      if (!OFFICIAL_EXAM_DATA?.acceptedAnswer(expected, answers?.[number])) return;
      score += 1;
      if (profile === EXAM_PROFILE_FIVE_EXEMPT) {
        if (number <= 14) sectionScores.rights += 1;
        else if (number <= 22) sectionScores.restrictions += 1;
        else if (number <= 25) sectionScores.taxOther += 1;
        else sectionScores.business += 1;
      } else {
        sectionScores[OFFICIAL_EXAM_DATA.SECTION_BY_NUMBER(number)] += 1;
      }
    });
    return { score, sectionScores };
  }

  function diagnosticTagSetForQuestion(id) {
    return SUBJECT_SPRINT_QUESTION_BY_ID[id]
      ? SUBJECT_DIAGNOSTIC_TAGS
      : BUSINESS_DIAGNOSTIC_TAGS;
  }

  function normalizePracticalMistakeTags(input, id) {
    const allowed = diagnosticTagSetForQuestion(id);
    return Object.fromEntries(
      Object.entries(input && typeof input === "object" && !Array.isArray(input) ? input : {})
        .filter(([tag]) => allowed.has(tag))
        .map(([tag, count]) => [tag, boundedInteger(count, 10000)])
        .filter(([, count]) => count > 0)
    );
  }

  function normalizePracticalTagList(input, id) {
    const allowed = diagnosticTagSetForQuestion(id);
    return [...new Set((Array.isArray(input) ? input : []).map(String))]
      .filter((tag) => allowed.has(tag))
      .slice(0, allowed.size);
  }

  function normalizePracticalHistory(input, preserveUnknownIds = []) {
    const preserved = new Set((Array.isArray(preserveUnknownIds) ? preserveUnknownIds : []).map(String).slice(0, 1000));
    return Object.fromEntries(
      Object.entries(input && typeof input === "object" && !Array.isArray(input) ? input : {})
        .filter(([id]) => Boolean(ALL_PRACTICAL_QUESTION_BY_ID[id]) || preserved.has(id))
        .map(([id, item]) => [
          id,
          {
            attempts: boundedInteger(item?.attempts, 10000),
            correct: boundedInteger(item?.correct, 10000),
            wrong: boundedInteger(item?.wrong, 10000),
            uncertain: boundedInteger(item?.uncertain, 10000),
            lastSelected: Number.isInteger(Number(item?.lastSelected))
              ? Math.min(3, Math.max(0, Number(item.lastSelected)))
              : null,
            lastCorrect: Boolean(item?.lastCorrect),
            lastConfidence: ["confident", "uncertain", "wrong"].includes(item?.lastConfidence)
              ? item.lastConfidence
              : "",
            lastConfidenceAt: Number.isFinite(Date.parse(item?.lastConfidenceAt))
              ? String(item.lastConfidenceAt).slice(0, 64)
              : "",
            lastPredictedConfidence: ["confident", "uncertain", "guess"].includes(item?.lastPredictedConfidence)
              ? item.lastPredictedConfidence
              : "",
            overconfidentWrong: boundedInteger(item?.overconfidentWrong, 10000),
            hesitantCorrect: boundedInteger(item?.hesitantCorrect, 10000),
            guessAnswers: boundedInteger(item?.guessAnswers, 10000),
            retryNotBeforeKey: BUSINESS_MASTERY?.dayKey(String(item?.retryNotBeforeKey || "")) || "",
            retryNotBeforeAt: Number.isFinite(Date.parse(item?.retryNotBeforeAt))
              ? String(item.retryNotBeforeAt).slice(0, 64)
              : "",
            lastAnsweredAt: Number.isFinite(Date.parse(item?.lastAnsweredAt))
              ? String(item.lastAnsweredAt).slice(0, 64)
              : "",
            mistakeTags: normalizePracticalMistakeTags(item?.mistakeTags, id),
            lastMistakeTags: normalizePracticalTagList(item?.lastMistakeTags, id),
            ...((ALL_PRACTICAL_QUESTION_BY_ID[id] || preserved.has(id))
              ? BUSINESS_MASTERY.normalizeMasteryHistory(item)
              : {})
          }
        ])
    );
  }

  function normalizeRestrictionExamSession(input, sessionIds, activeExam) {
    if (!activeExam || !input || typeof input !== "object" || Array.isArray(input)) return null;
    const allowed = new Set(sessionIds);
    const answers = Object.fromEntries(
      Object.entries(input.answers && typeof input.answers === "object" && !Array.isArray(input.answers)
        ? input.answers
        : {})
        .filter(([id, answer]) =>
          allowed.has(id) &&
          answer && typeof answer === "object" && !Array.isArray(answer) &&
          ["confident", "uncertain", "guess"].includes(answer.predictedConfidence)
        )
        .slice(0, RESTRICTION_EXAM_SESSION_SIZE)
        .map(([id, answer]) => [id, {
          correct: Boolean(answer.correct),
          predictedConfidence: answer.predictedConfidence
        }])
    );
    const elapsedMs = input.elapsedMs;
    return Object.keys(answers).length === RESTRICTION_EXAM_SESSION_SIZE &&
      Number.isFinite(elapsedMs) && elapsedMs >= 0 ? { version: 1, answers, elapsedMs } : { version: 1, answers };
  }

  function normalizeRestrictionExamResult(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const startedAt = Number.isFinite(Date.parse(input.startedAt))
      ? String(input.startedAt).slice(0, 64)
      : "";
    const completedAt = Number.isFinite(Date.parse(input.completedAt))
      ? String(input.completedAt).slice(0, 64)
      : "";
    if (!startedAt || !completedAt || Date.parse(completedAt) < Date.parse(startedAt)) return null;
    const presentationKey = String(input.presentationKey || "")
      .replace(/[^0-9a-z:_-]/gi, "")
      .slice(0, 80);
    if (!presentationKey.includes(":topic-exam:")) return null;
    const firstPassAnswered = Math.min(
      RESTRICTION_EXAM_SESSION_SIZE,
      boundedInteger(input.firstPassAnswered, RESTRICTION_EXAM_SESSION_SIZE)
    );
    const firstPassCorrect = Math.min(
      firstPassAnswered,
      boundedInteger(input.firstPassCorrect, RESTRICTION_EXAM_SESSION_SIZE)
    );
    const groundedCorrect = Math.min(
      firstPassCorrect,
      boundedInteger(input.groundedCorrect, RESTRICTION_EXAM_SESSION_SIZE)
    );
    const uncertainAnswers = Math.min(
      firstPassAnswered,
      boundedInteger(input.uncertainAnswers, RESTRICTION_EXAM_SESSION_SIZE)
    );
    const guessAnswers = Math.min(
      firstPassAnswered - uncertainAnswers,
      boundedInteger(input.guessAnswers, RESTRICTION_EXAM_SESSION_SIZE)
    );
    const elapsedMs = boundedInteger(input.elapsedMs, 365 * 24 * 60 * 60 * 1000);
    return {
      version: 1,
      presentationKey,
      startedAt,
      completedAt,
      elapsedMs,
      firstPassAnswered,
      firstPassCorrect,
      groundedCorrect,
      uncertainAnswers,
      guessAnswers,
      targetGroundedCorrect: RESTRICTION_EXAM_TARGET_GROUNDED,
      targetElapsedMs: RESTRICTION_EXAM_TARGET_MS,
      passed: firstPassAnswered === RESTRICTION_EXAM_SESSION_SIZE &&
        groundedCorrect >= RESTRICTION_EXAM_TARGET_GROUNDED &&
        elapsedMs <= RESTRICTION_EXAM_TARGET_MS
    };
  }

  function normalizePracticalDrillState(input) {
    const fresh = createPracticalDrillState();
    if (!PRACTICAL_QUESTION_IDS.length) return fresh;
    const requestedFullScoreBank = input?.bankId === BUSINESS_FULLSCORE_BANK_ID;
    const requestedGuaranteeSpecialBank = input?.bankId === GUARANTEE_SPECIAL_BANK_ID;
    const requestedSubjectSprintBank = input?.bankId === SUBJECT_SPRINT_BANK_ID;
    const requestedVocabularyBank = input?.bankId === VOCABULARY_BANK_ID;
    const requestedReformBank = input?.bankId === REFORM_2026_BANK_ID;
    const bankId = requestedFullScoreBank
      ? BUSINESS_FULLSCORE_BANK_ID
      : requestedGuaranteeSpecialBank && GUARANTEE_SPECIAL_READY
        ? GUARANTEE_SPECIAL_BANK_ID
        : requestedSubjectSprintBank && SUBJECT_SPRINT_READY
          ? SUBJECT_SPRINT_BANK_ID
          : requestedVocabularyBank && VOCABULARY_READY ? VOCABULARY_BANK_ID
            : requestedReformBank && REFORM_2026_READY ? REFORM_2026_BANK_ID : LEGACY_PRACTICAL_BANK_ID;
    const currentBankVersion = bankId === BUSINESS_FULLSCORE_BANK_ID
      ? Number(BUSINESS_FULLSCORE_BANK?.VERSION) || Number(input?.bankVersion) || 1
      : bankId === GUARANTEE_SPECIAL_BANK_ID
        ? Number(GUARANTEE_ASSOCIATION_DRILL?.VERSION) || Number(input?.bankVersion) || 1
        : bankId === SUBJECT_SPRINT_BANK_ID
          ? Number(SUBJECT_SPRINT_BANK?.VERSION) || Number(input?.bankVersion) || 1
          : bankId === VOCABULARY_BANK_ID ? VOCABULARY_BANK.VERSION
            : bankId === REFORM_2026_BANK_ID ? REFORM_2026_BANK.VERSION : PRACTICAL_VARIATIONS?.VERSION || 1;
    const savedBankVersion = Number(input?.bankVersion || input?.version || 1);
    // Version 2 only appends vocabulary IDs. Existing questions, answer slots,
    // presentation keys and attempts remain valid across this one transition.
    const vocabularyAppendOnly = bankId === VOCABULARY_BANK_ID &&
      savedBankVersion === VOCABULARY_BANK.APPEND_ONLY_FROM_VERSION && currentBankVersion === 2;
    const bankChanged = savedBankVersion !== currentBankVersion && !vocabularyAppendOnly;
    const preserveUnknownIds = [
      ...(!BUSINESS_HARD_BANK_READY
        ? Object.keys(input?.history || {}).filter(isHardBusinessQuestionId)
        : []),
      ...(!BUSINESS_FULLSCORE_BANK_READY
        ? Object.keys(input?.history || {}).filter((id) => /^bf-business-book-(?:0[1-9]|1[01])-/.test(id))
        : []),
      ...(!SUBJECT_SPRINT_READY
        ? Object.keys(input?.history || {}).filter((id) => /^sprint-(?:tax|law|rights|other)-/.test(id))
        : []),
      ...(!GUARANTEE_SPECIAL_READY
        ? Object.keys(input?.history || {}).filter((id) => /^ga\d{3}$/.test(id))
        : [])
    ];
    const legacyIdleDefaults = (input?.stage || "idle") === "idle" &&
      input?.scope === "all" && Number(input?.sessionSize) === 20 && !input?.unitId &&
      !(Number(input?.attempts) > 0) && !(Number(input?.sessionsCompleted) > 0) &&
      !Object.keys(input?.history || {}).length && !(input?.retryIds || []).length &&
      !(input?.sessionIds || []).length && !(input?.queue || []).length;
    const scope = legacyIdleDefaults
      ? fresh.scope
      : PRACTICAL_SCOPES.includes(input?.scope) ? input.scope : fresh.scope;
    const validUnits = bankId === BUSINESS_FULLSCORE_BANK_ID
      ? BUSINESS_FULLSCORE_UNITS
      : bankId === GUARANTEE_SPECIAL_BANK_ID
        ? GUARANTEE_SPECIAL_UNITS
        : bankId === SUBJECT_SPRINT_BANK_ID
          ? SUBJECT_SPRINT_UNIT_DEFINITIONS
          : bankId === VOCABULARY_BANK_ID ? VOCABULARY_TOPICS
            : bankId === REFORM_2026_BANK_ID ? REFORM_2026_TOPICS : (PRACTICAL_VARIATIONS?.UNITS || []);
    const unitId = validUnits.some((unit) => unit.id === input?.unitId)
      ? String(input.unitId)
      : "";
    const planMode = ["mastery", "knock", "guarantee", "sprint", "legacy", "vocabulary", "reform"].includes(input?.planMode)
      ? String(input.planMode)
      : bankId === BUSINESS_FULLSCORE_BANK_ID ? "mastery"
        : bankId === GUARANTEE_SPECIAL_BANK_ID ? "guarantee"
          : bankId === SUBJECT_SPRINT_BANK_ID ? "sprint"
            : bankId === REFORM_2026_BANK_ID ? "reform" : "legacy";
    const rawKnockPreset = input?.knockPreset && typeof input.knockPreset === "object"
      ? input.knockPreset
      : fresh.knockPreset;
    const knockMode = BUSINESS_KNOCK_MODES.includes(rawKnockPreset?.mode)
      ? String(rawKnockPreset.mode)
      : fresh.knockPreset.mode;
    const knockSize = BUSINESS_KNOCK_SIZES.includes(Number(rawKnockPreset?.size))
      ? Number(rawKnockPreset.size)
      : fresh.knockPreset.size;
    const knockUnitId = BUSINESS_FULLSCORE_UNITS.some((unit) => unit.id === rawKnockPreset?.unitId)
      ? String(rawKnockPreset.unitId)
      : "";
    const knockLastPresentationOffset = Number.isInteger(rawKnockPreset?.lastPresentationOffset) &&
      rawKnockPreset.lastPresentationOffset >= 0 && rawKnockPreset.lastPresentationOffset <= 3
      ? rawKnockPreset.lastPresentationOffset
      : null;
    const requestedSize = Number(input?.sessionSize);
    const sessionSize = legacyIdleDefaults
      ? fresh.sessionSize
      : bankId === BUSINESS_FULLSCORE_BANK_ID
        ? Number.isInteger(requestedSize) && requestedSize >= 1 && requestedSize <= BUSINESS_FULLSCORE_EXPECTED_QUESTIONS
          ? requestedSize
          : fresh.sessionSize
        : bankId === GUARANTEE_SPECIAL_BANK_ID
          ? Number.isInteger(requestedSize) && requestedSize >= 1 && requestedSize <= GUARANTEE_SPECIAL_EXPECTED_QUESTIONS
            ? requestedSize
            : GUARANTEE_SPECIAL_EXPECTED_QUESTIONS
          : bankId === SUBJECT_SPRINT_BANK_ID
            ? Number.isInteger(requestedSize) && requestedSize >= 1 && requestedSize <= SUBJECT_SPRINT_EXPECTED_QUESTIONS
              ? requestedSize
              : fresh.sessionSize
            : bankId === VOCABULARY_BANK_ID
              ? Math.min(VOCABULARY_QUESTIONS.length, Math.max(1, boundedInteger(requestedSize, VOCABULARY_QUESTIONS.length) || 10))
              : bankId === REFORM_2026_BANK_ID
                ? Math.min(REFORM_2026_QUESTIONS.length, Math.max(1, boundedInteger(requestedSize, REFORM_2026_QUESTIONS.length) || 10))
              : PRACTICAL_SESSION_SIZES.includes(requestedSize) ? requestedSize : fresh.sessionSize;
    const retryIds = practicalIds(input?.retryIds, bankId);
    const sessionIds = practicalIds(input?.sessionIds, bankId);
    let stage = ["idle", "active", "retry", "complete"].includes(input?.stage)
      ? input.stage
      : "idle";
    let queue = practicalIds(input?.queue, bankId);
    if (["active", "retry"].includes(stage) && !queue.length) stage = "idle";
    if (stage === "retry" && !retryIds.some((id) => sessionIds.includes(id)) && !input?.currentAttempt) {
      stage = "complete";
      queue = [];
    }
    const position = queue.length
      ? Math.min(Math.max(Number(input?.position) || 0, 0), queue.length - 1)
      : 0;
    const currentId = queue[position];
    const rawAttempt = input?.currentAttempt;
    const selected = Number(rawAttempt?.selected);
    const currentQuestion = practicalQuestionFor(currentId, bankId);
    let presentationKey = [BUSINESS_FULLSCORE_BANK_ID, GUARANTEE_SPECIAL_BANK_ID, SUBJECT_SPRINT_BANK_ID, VOCABULARY_BANK_ID, REFORM_2026_BANK_ID].includes(bankId)
      ? String(input?.presentationKey || "").replace(/[^0-9a-z:_-]/gi, "").slice(0, 80)
      : "";
    const presentationOverrides = {};
    if ([BUSINESS_FULLSCORE_BANK_ID, GUARANTEE_SPECIAL_BANK_ID, SUBJECT_SPRINT_BANK_ID, VOCABULARY_BANK_ID, REFORM_2026_BANK_ID].includes(bankId) &&
        input?.presentationOverrides && typeof input.presentationOverrides === "object" &&
        !Array.isArray(input.presentationOverrides)) {
      Object.entries(input.presentationOverrides).forEach(([id, key]) => {
        if (!practicalQuestionFor(id, bankId) && !practicalQuestionSet(bankId).has(id)) return;
        const normalizedKey = String(key || "").replace(/[^0-9a-z:_-]/gi, "").slice(0, 80);
        if (normalizedKey) presentationOverrides[id] = normalizedKey;
      });
    }
    const savedVocabularyAnswer = bankId === VOCABULARY_BANK_ID && rawAttempt?.id === currentId && Number.isInteger(selected) && selected >= 0 && selected < 4;
    if (bankId === VOCABULARY_BANK_ID && queue.length && !savedVocabularyAnswer) {
      presentationKey = vocabularyMeaningKey(presentationKey);
      Object.keys(presentationOverrides).forEach(id => { presentationOverrides[id] = vocabularyMeaningKey(presentationOverrides[id]); });
    }
    const presentedQuestion = presentPracticalQuestion(
      currentQuestion,
      bankId,
      presentationOverrides[currentId] || presentationKey
    );
    // 問題IDと履歴は維持する。問題本文・正答が更新された場合だけ、
    // 途中で表示中だった一問の選択を外して旧正答の誤判定を防ぐ。
    const unavailableCurrentHardQuestion = !BUSINESS_HARD_BANK_READY && isHardBusinessQuestionId(currentId);
    const attemptCorrect = presentedQuestion ? selected === presentedQuestion.answer : Boolean(rawAttempt?.correct);
    const currentAttempt = !bankChanged && (presentedQuestion || unavailableCurrentHardQuestion) && rawAttempt?.id === currentId &&
      Number.isInteger(selected) && selected >= 0 && selected < 4
      ? {
          id: currentId,
          selected,
          correct: attemptCorrect,
          confidence: attemptCorrect
            ? (["confident", "uncertain"].includes(rawAttempt?.confidence) ? rawAttempt.confidence : "")
            : "wrong",
          predictedConfidence: ["confident", "uncertain", "guess"].includes(rawAttempt?.predictedConfidence)
            ? rawAttempt.predictedConfidence
            : "",
          masteryRecorded: Boolean(rawAttempt?.masteryRecorded),
          diagnosticRecorded: Boolean(rawAttempt?.diagnosticRecorded)
        }
      : null;
    const preAnswerConfidenceValues = practicalForecastValues({ bankId, scope, presentationKey });
    const preAnswerConfidence = !bankChanged && !currentAttempt &&
      preAnswerConfidenceValues.includes(input?.preAnswerConfidence)
      ? input.preAnswerConfidence
      : "";
    const activeRestrictionExam = bankId === SUBJECT_SPRINT_BANK_ID &&
      scope === "restrictions" &&
      presentationKey.includes(":topic-exam:") &&
      ["active", "retry"].includes(stage);
    const restrictionExamSession = normalizeRestrictionExamSession(
      input?.restrictionExamSession,
      sessionIds,
      activeRestrictionExam
    );
    const restrictionExamResult = normalizeRestrictionExamResult(input?.restrictionExamResult);
    return {
      version: bankId === LEGACY_PRACTICAL_BANK_ID ? currentBankVersion : fresh.version,
      bankId,
      bankVersion: currentBankVersion,
      presentationKey,
      presentationOverrides,
      planMode,
      vocabularyPreset: normalizeVocabularyPreset(input?.vocabularyPreset),
      reformPreset: normalizeReformPreset(input?.reformPreset),
      knockPreference: normalizeBusinessKnockPreset(input?.knockPreference || rawKnockPreset),
      knockPreset: {
        difficulty: rawKnockPreset?.difficulty === "basic" ? "basic" : "hard",
        mode: knockMode,
        size: knockSize,
        unitId: knockUnitId,
        lastPresentationOffset: knockLastPresentationOffset
      },
      stage,
      scope,
      unitId,
      sessionSize,
      sessionIds,
      queue,
      position,
      preAnswerConfidence,
      currentAttempt,
      retryIds,
      history: normalizePracticalHistory(input?.history, preserveUnknownIds),
      attempts: boundedInteger(input?.attempts, 100000),
      correctAttempts: boundedInteger(input?.correctAttempts, 100000),
      sessionsCompleted: boundedInteger(input?.sessionsCompleted, 10000),
      sessionStartedAt: Number.isFinite(Date.parse(input?.sessionStartedAt))
        ? String(input.sessionStartedAt).slice(0, 64)
        : "",
      pausedAt: validPauseTime(input?.pausedAt),
      hiddenAt: validPauseTime(input?.hiddenAt),
      pausedMs: Math.max(0, Number(input?.pausedMs) || 0),
      restrictionExamSession,
      restrictionExamResult,
      completedAt: stage === "complete" && Number.isFinite(Date.parse(input?.completedAt))
        ? String(input.completedAt).slice(0, 64)
        : ""
    };
  }

  // v36 preserves unknown top-level fields but strips guarantee IDs from practicalDrill.
  function guaranteeRecoveryHistory(input) {
    const normalized = normalizePracticalHistory(input);
    return Object.fromEntries(GUARANTEE_SPECIAL_QUESTION_IDS
      .filter((id) => normalized[id])
      .map((id) => [id, normalized[id]]));
  }

  function normalizeGuaranteeAssociationRecovery(input) {
    const raw = input && typeof input === "object" && !Array.isArray(input) ? input : {};
    const history = guaranteeRecoveryHistory(raw.history);
    const activeRaw = raw.activeSession && typeof raw.activeSession === "object" && !Array.isArray(raw.activeSession)
      ? raw.activeSession
      : null;
    let activeSession = null;
    if (activeRaw?.bankId === GUARANTEE_SPECIAL_BANK_ID && GUARANTEE_SPECIAL_READY) {
      const normalized = normalizePracticalDrillState({
        ...activeRaw,
        history: { ...history, ...(activeRaw.history || {}) }
      });
      if (normalized.bankId === GUARANTEE_SPECIAL_BANK_ID && ["active", "retry"].includes(normalized.stage)) {
        activeSession = normalized;
      }
    }
    return { version: 1, history, activeSession };
  }

  function practicalInputWithGuaranteeRecovery(input, recovery, restoreActiveSession = false) {
    const practical = input && typeof input === "object" && !Array.isArray(input) ? input : {};
    const practicalHistory = practical.history && typeof practical.history === "object" && !Array.isArray(practical.history)
      ? practical.history
      : {};
    const mergedHistory = restoreActiveSession
      ? { ...practicalHistory, ...(recovery?.history || {}) }
      : { ...(recovery?.history || {}), ...practicalHistory };
    const hasActiveSession = ["active", "retry"].includes(practical.stage) &&
      Array.isArray(practical.queue) && practical.queue.length > 0;
    if (restoreActiveSession && !hasActiveSession && recovery?.activeSession) {
      return {
        ...practical,
        ...recovery.activeSession,
        history: { ...mergedHistory, ...(recovery.activeSession.history || {}) }
      };
    }
    return { ...practical, history: mergedHistory };
  }

  function createGuaranteeAssociationRecovery(practical) {
    const normalized = normalizePracticalDrillState(practical);
    const history = guaranteeRecoveryHistory(normalized.history);
    const activeSession = normalized.bankId === GUARANTEE_SPECIAL_BANK_ID &&
      ["active", "retry"].includes(normalized.stage)
      ? { ...normalized, history }
      : null;
    return { version: 1, history, activeSession };
  }

  function inferredMistakeCause(answered) {
    const note = String(answered?.mistakeNote || "");
    if (/読み|見落と|見間違/.test(note)) return "reading";
    if (/期限|日|年|月|数字/.test(note)) return "number";
    if (/例外|ただし|原則/.test(note)) return "exception";
    if (/法人|個人|主体|制度|変更届|免許換|区別|混同|勘違/.test(note)) return "mixup";
    return "knowledge";
  }

  function loadState() {
    if (!SAVE_STORE) {
      const raw = localStorage.getItem(STORAGE_ID);
      try {
        return normalizeState(JSON.parse(raw || "null") || createState());
      } catch {
        return createState();
      }
    }
    saveStoreSession = SAVE_STORE.load(
      localStorage,
      STORAGE_ID,
      STATE_SCHEMA_VERSION
    );
    return normalizeState(saveStoreSession.value || createState());
  }

  function normalizeState(input) {
    const previousProgressionVersion = Number(input?.progressionVersion) || 0;
    const previousExamContentVersion = Number(input?.examContentVersion) || 0;
    const hasProgressionV1 = previousProgressionVersion >= 1;
    const next = { ...createState(), ...input };
    delete next._localHistory;
    next.examProfile = normalizeExamProfile(input?.examProfile);
    next.index = Math.min(Math.max(Number(next.index) || 0, 0), ORDER.length - 1);
    next.step = Number(next.step) || next.attempts || 0;
    next.sessionId = next.sessionId || createOpaqueId("session");
    // Retain the indexes of previously answered and in-progress items on upgrade.
    const locks = Array.isArray(input?.coreOrderLocks) ? input.coreOrderLocks : [
      ...Object.keys(input?.questionStats || {}), input?.answered?.id, input?.activeCutCheck?.id,
      ...Object.values(input?.questBookmarks || {}).map(mark => mark?.id),
      ...(mockFormById(input?.mock?.formId)?.ids || [])
    ];
    next.coreOrderLocks = [...new Set(locks.filter(id => Object.hasOwn(window.TAKKEN_EXAM_QUESTIONS || {}, id)))];
    next.mock = normalizeMockState(input?.mock, window.TAKKEN_EXAM_Q?.studyQuestions?.(next.coreOrderLocks));
    next.questBookmarks = {};
    next.questChoices = Object.fromEntries(Object.entries(input?.questChoices || {})
      .filter(([key, value]) => key.length < 200 && typeof value === "string" && value.length <= 1000).slice(-60));
    if (previousExamContentVersion === EXAM_CONTENT_VERSION && input?.questBookmarks) {
      const scopedSlots = [...STUDY_SCOPE_IDS].flatMap((scope) => ["pass/" + scope, "daily/" + scope]);
      for (const key of [...Object.keys(REVIEW_LABELS), ...scopedSlots]) {
        const mark = input.questBookmarks[key];
        if (!STUDY_SCOPE_IDS.has(mark?.scope) || !ORDER.includes(mark.id)) continue;
        const [slot, scope] = key.split("/");
        if (scope && mark.scope !== scope) continue;
        const open = mark?.open === true && input.questFocus === key && !input.finished;
        if ((slot === "pass" || mark.day === todayKey() || open) && eligibleForStudy(mark.id, next.examProfile)) {
          next.questBookmarks[key] = {
            ...mark, open, answered: mark.answered?.id === mark.id ? mark.answered : null,
            cut: mark.cut?.id === mark.id ? mark.cut : null,
            plan: eligiblePlan(mark.plan, next.examProfile)
          };
        }
      }
      for (const chapter of CHAPTERS) {
        const mark = input.questBookmarks[chapter.id];
        if (!mark || !chapter.ids.includes(mark.id)) continue;
        next.questBookmarks[chapter.id] = {
          id: mark.id,
          answered: mark.answered?.id === mark.id ? mark.answered : null,
          cut: mark.cut?.id === mark.id ? mark.cut : null,
          at: Number(mark.at) || 0
        };
      }
    }
    next.questFocus = typeof input?.questFocus === "string" ? input.questFocus.slice(0, 100) : "";
    next.mockHistory = normalizeMockHistory(input?.mockHistory);
    next.officialExamHistory = normalizeOfficialExamHistory(input?.officialExamHistory);
    next.officialExamSession = normalizeOfficialExamSession(input?.officialExamSession);
    next.missionLog = normalizeMissionLog(input?.missionLog);
    next.officialExamExposure = normalizeOfficialExamExposure(input?.officialExamExposure);
    next.officialExamHistory.forEach((item) => {
      next.officialExamExposure = mergeOfficialExamExposure(
        next.officialExamExposure,
        item.examId,
        item.sourceMode === "self-report" ? "manual" : "history",
        item.startedAt || item.completedAt
      );
    });
    if (next.officialExamSession) {
      next.officialExamExposure = mergeOfficialExamExposure(
        next.officialExamExposure,
        next.officialExamSession.examId,
        "full-exam",
        next.officialExamSession.startedAt
      );
    }
    Object.values(next.missionLog || {}).forEach((mission) => {
      const drill = normalizeOfficialDrill(mission?.officialDrill);
      const definition = officialDrillDefinitionById(drill?.setId);
      if (!definition || !drill?.startedAt) return;
      next.officialExamExposure = mergeOfficialExamExposure(
        next.officialExamExposure,
        String(definition.examId || definition.year || ""),
        "daily-drill",
        drill.startedAt
      );
    });
    next.calculationDrill = normalizeCalculationDrillState(input?.calculationDrill);
    const guaranteeRecovery = normalizeGuaranteeAssociationRecovery(input?.guaranteeAssociationRecovery);
    next.practicalDrill = normalizePracticalDrillState(
      practicalInputWithGuaranteeRecovery(
        input?.practicalDrill,
        guaranteeRecovery,
        schemaVersionOfState(input) < GUARANTEE_RECOVERY_REQUIRED_BEFORE_SCHEMA
      )
    );
    const currentDrill = next.practicalDrill;
    if (drillSlot(currentDrill) && next.questFocus === currentDrill.scope) next.questFocus = drillSlot(currentDrill);
    const paused = input?.practicalDrill?.paused;
    if (paused && typeof paused === "object") {
      const drill = next.practicalDrill;
      for (const key of Object.keys(paused).slice(0, 24)) {
        if (!key || key === drillSlot(drill)) continue;
        const saved = normalizePracticalDrillState(paused[key]);
        const slot = drillSlot(saved);
        if (slot && slot !== drillSlot(drill) && (key === slot || key === saved.scope)) {
          (drill.paused ??= {})[slot] = drillSession(saved);
          if (next.questFocus === key) next.questFocus = slot;
        }
      }
    }
    next.guaranteeAssociationRecovery = createGuaranteeAssociationRecovery(next.practicalDrill);
    next.saveMeta = {
      lastExportedAt: Number.isFinite(Date.parse(input?.saveMeta?.lastExportedAt))
        ? String(input.saveMeta.lastExportedAt).slice(0, 64)
        : "",
      lastExportHash: /^[a-f0-9]{8}$/i.test(String(input?.saveMeta?.lastExportHash || ""))
        ? String(input.saveMeta.lastExportHash).toLowerCase()
        : ""
    };
    const requestedMock = input?.runMode === RUN_MODE_MOCK && mockFormById(next.mock.formId);
    const requestedChapterModeId = String(input?.chapterModeId || "").slice(0, 80);
    const requestedChapter = CHAPTERS.find((chapter) => chapter.id === requestedChapterModeId);
    next.runMode = next.runMode === RUN_MODE_FIRST_PASS
      ? RUN_MODE_FIRST_PASS
      : requestedMock
        ? RUN_MODE_MOCK
        : input?.runMode === RUN_MODE_CHAPTER && requestedChapter
          ? RUN_MODE_CHAPTER
          : "quest";
    next.chapterModeId = next.runMode === RUN_MODE_CHAPTER ? requestedChapter.id : "";
    next.adaptive = false;
    next.studyScope = STUDY_SCOPE_IDS.has(input?.studyScope)
      ? input.studyScope
      : DEFAULT_STUDY_SCOPE;
    next.questionStats = next.questionStats || {};
    // A missing or changed optional bank must not erase previously saved attempts.
    next.ruleTransferFirstAnswers = Object.fromEntries(Object.entries(input?.ruleTransferFirstAnswers || {})
      .filter(([id, record]) => /^wh-[a-z]+-\d{2,}$/.test(id) && Number.isInteger(record?.selected) &&
        record.selected >= 0 && record.selected < 4 && Number.isFinite(Date.parse(record.firstAnsweredAt)))
      .map(([id, { selected, firstAnsweredAt }]) => [id, { selected, firstAnsweredAt }]));
    next.centralMarked = next.centralMarked || {};
    next.centralProgress = next.centralProgress || {};
    next.questionChoiceOrders = next.questionChoiceOrders || {};
    next.questionBalanceAudit = next.questionBalanceAudit || {};
    next.questionBalanceVersion = Number(next.questionBalanceVersion) || 0;
    next.stateSchemaVersion = STATE_SCHEMA_VERSION;
    const syncStamp = STATE_SYNC?.syncStamp ? STATE_SYNC.syncStamp(input || {}) : {
      generation: Math.max(0, Math.trunc(Number(input?.syncMeta?.generation) || 0)),
      revision: Math.max(0, Math.trunc(Number(input?.syncMeta?.revision) || 0)),
      updatedAt: Number.isFinite(Date.parse(input?.syncMeta?.updatedAt)) ? String(input.syncMeta.updatedAt) : "",
      writerId: String(input?.syncMeta?.writerId || "")
    };
    next.syncMeta = {
      generation: Math.max(0, Math.trunc(Number(syncStamp.generation) || 0)),
      revision: syncStamp.revision,
      updatedAt: syncStamp.updatedAt,
      writerId: syncStamp.writerId.slice(0, 180),
      baseRevision: Math.max(0, Math.trunc(Number(input?.syncMeta?.baseRevision) || 0)),
      clock: syncStamp.clock || {}
    };
    next.marked = next.marked || {};
    next.autoMarked = next.autoMarked || {};
    next.focus = Math.min(100, Math.max(0, Number(next.focus) || 0));
    next.crystals = Math.max(0, Number(next.crystals) || 0);
    next.crystalSpent = Math.max(0, Number(next.crystalSpent) || 0);
    next.victories = Math.max(0, Number(next.victories) || 0, Number(next.correct) || 0);
    next.weakRewards = next.weakRewards || {};
    if (!hasProgressionV1) {
      const correct = Math.max(0, Number(next.correct) || 0);
      const wrong = Math.max(0, (Number(next.attempts) || 0) - correct);
      const migratedChests = Math.floor(next.victories / 5);
      const clearedBoss = Object.entries(next.questionStats).some(([id, stats]) => {
        const question = QUESTIONS[id];
        if (!question || !(Number(stats?.correct) > 0)) return false;
        return id === chapterPosition({ id, ...question, chapter: idToChapter.get(id) }).bossId;
      });
      next.totalXp = correct * 100 + wrong * 15;
      next.chestsOpened = migratedChests;
      next.chestProgress = next.victories % 5;
      next.loot = migratedChests > 0 ? { "license-shard": migratedChests } : {};
      if (clearedBoss) {
        next.loot["codex-core"] = 1;
      }
      next.adventureDays = (Number(next.attempts) || 0) > 0 ? { [todayKey()]: true } : {};
      next.progressionVersion = PROGRESSION_VERSION;
    }
    next.totalXp = Math.max(0, Number(next.totalXp) || 0);
    next.chestProgress = Math.min(4, Math.max(0, Number(next.chestProgress) || 0));
    next.chestQuality = Math.max(0, Number(next.chestQuality) || 0);
    if (previousProgressionVersion < 2 && hasProgressionV1) {
      next.chestQuality = Math.max(next.chestQuality, next.chestProgress * 2);
    }
    next.chestsOpened = Math.max(0, Number(next.chestsOpened) || 0);
    next.loot = Object.fromEntries(
      Object.entries(next.loot || {})
        .map(([key, count]) => [key, Math.max(0, Number(count) || 0)])
        .filter(([, count]) => count > 0)
    );
    next.armoryRank = Math.min(
      REWARD_SYSTEM.ARMORY_RANKS.length - 1,
      Math.max(0, Number(next.armoryRank) || 0)
    );
    next.adventureDays = Object.fromEntries(
      Object.entries(next.adventureDays || {}).filter(([, active]) => Boolean(active))
    );
    next.questRewardClaims = Object.fromEntries(
      Object.entries(next.questRewardClaims || {}).map(([date, claims]) => [
        date,
        [...new Set((Array.isArray(claims) ? claims : []).map((claim) => {
          if (claim === "elite") return "continue";
          if (claim === "conquest") return "complete";
          return String(claim);
        }))]
      ])
    );
    next.analysisRewardClaims = Object.fromEntries(
      Object.entries(next.analysisRewardClaims || {}).map(([date, ids]) => [
        date,
        [...new Set((Array.isArray(ids) ? ids : []).map(String))]
      ])
    );
    next.questionStats = Object.fromEntries(
      Object.entries(next.questionStats).map(([id, stats]) => {
        const normalized = { ...stats };
        if (!normalized.lastCorrectAt && normalized.lastCorrectStep === normalized.lastStep) {
          normalized.lastCorrectAt = normalized.lastAnsweredAt;
        }
        if (!normalized.lastWrongAt && normalized.lastWrongStep === normalized.lastStep) {
          normalized.lastWrongAt = normalized.lastAnsweredAt;
        }
        normalized.correctDayKeys = normalizedCorrectDayKeys(normalized);
        normalized.clearDayKeys = normalizedComprehensionDayKeys(normalized);
        if (Object.prototype.hasOwnProperty.call(normalized, "clearAtHistory")) {
          normalized.clearAtHistory = normalizedClearAtHistory(normalized);
        }
        if (!normalized.lastExplanationShownAt && normalized.lastExplanationAt) {
          normalized.lastExplanationShownAt = normalized.lastExplanationAt;
        }
        normalized.understandingDayKeys = normalizedUnderstandingDayKeys(normalized);
        normalized.currentLawGateDayKeys = [...new Set(
          (Array.isArray(normalized.currentLawGateDayKeys) ? normalized.currentLawGateDayKeys : [])
            .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
        )].sort().slice(-8);
        return [id, normalized];
      })
    );
    if (!input?.analysisRewardClaims) {
      const migratedIds = Object.entries(next.questionStats)
        .filter(([, stats]) => localDateKey(stats?.lastMistakeAt) === todayKey())
        .map(([id]) => id);
      if (migratedIds.length) next.analysisRewardClaims[todayKey()] = migratedIds;
    }
    next.progressionVersion = PROGRESSION_VERSION;
    next.examContentVersion = EXAM_CONTENT_VERSION;
    if (previousExamContentVersion < EXAM_CONTENT_VERSION) {
      next.index = 0;
      next.answered = null;
      next.activeCutCheck = null;
      next.finished = false;
      next.runMode = "quest";
      next.chapterModeId = "";
      next.adaptive = false;
      next.dailyFinishedDate = "";
      next.questCompletion = null;
      next.daily = createDailyState();
      next.mock = createMockState("", next.examProfile);
    }
    next.dailyFinishedDate = String(next.dailyFinishedDate || "");
    const questCompletion = next.questCompletion;
    next.questCompletion = questCompletion && ["daily", "unit"].includes(questCompletion.kind)
      ? {
          kind: questCompletion.kind,
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(questCompletion.date || ""))
            ? String(questCompletion.date)
            : "",
          chapterId: String(questCompletion.chapterId || "")
        }
      : null;
    if (next.daily?.date !== todayKey()) {
      if (openReview(next)) carryReviewDay(next);
      else if (STUDY_SCOPE_IDS.has(next.daily?.origin?.scope)) next.studyScope = next.daily.origin.scope;
    }
    next.daily = eligiblePlan(normalizeDailyState(next.daily), next.examProfile);
    if (next.daily.origin) next.daily.origin = eligiblePlan(next.daily.origin, next.examProfile);
    syncScopedBookmarks(next);
    next.sprint = normalizeSprintState(next.sprint);
    let normalizedQuestionId = ORDER[next.index];
    if (next.runMode === RUN_MODE_MOCK) {
      const form = mockFormById(next.mock.formId);
      const mockId = mockIdsForForm(form, next.mock.examProfile)[next.mock.position];
      const mockIndex = ORDER.indexOf(mockId);
      if (mockIndex >= 0) next.index = mockIndex;
      if (mockId && QUESTIONS[mockId]) normalizedQuestionId = mockId;
      next.finished = Boolean(next.mock.finalized);
    }
    next.activeCutCheck = next.activeCutCheck && next.activeCutCheck.id === normalizedQuestionId && !next.answered
      ? { id: next.activeCutCheck.id, answers: next.activeCutCheck.answers || {} }
      : null;
    if (next.answered && next.answered.id !== normalizedQuestionId) {
      next.answered = null;
      next.activeCutCheck = null;
    }
    if (
      next.answered?.correct === false &&
      !MISTAKE_CAUSE_IDS.has(next.answered.mistakeCause) &&
      ((next.answered.mistakeItems || []).length || next.answered.mistakeUnknown || next.answered.mistakeNote)
    ) {
      next.answered.mistakeCause = inferredMistakeCause(next.answered);
      if (next.questionStats[next.answered.id]) {
        next.questionStats[next.answered.id] = {
          ...next.questionStats[next.answered.id],
          lastMistakeCause: next.answered.mistakeCause
        };
      }
    }
    return next;
  }

  function cloneStateForSync(value) {
    return STATE_SYNC?.clone
      ? STATE_SYNC.clone(value)
      : JSON.parse(JSON.stringify(value));
  }

  function schemaVersionOfState(value) {
    return Math.max(0, Math.trunc(Number(value?.stateSchemaVersion) || 0));
  }

  function protectNewerSchemaInOpenTab(value) {
    const schemaVersion = schemaVersionOfState(value);
    if (schemaVersion <= STATE_SCHEMA_VERSION) return false;
    const notice =
      `別タブで新しい保存形式v${schemaVersion}を検出しました。` +
      "アプリを更新して再読み込みするまで、このタブは現在の画面を保存せず読み取り専用です。";
    saveStoreSession = {
      ...saveStoreSession,
      source: "future-stale-tab",
      notice,
      isError: true,
      writeBlocked: true,
      skipPreviousRotation: true
    };
    lastSaveError = notice;
    setSaveTransferStatus(notice, true);
    renderSaveProtectionStatus();
    applySaveWriteProtection();
    return true;
  }

  function persistedStateForSync() {
    const raw = localStorage.getItem(STORAGE_ID);
    if (!raw) return null;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      if (saveStoreSession.skipPreviousRotation) return null;
      throw error;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("別タブのセーブ形式を確認できませんでした。");
    }
    if (protectNewerSchemaInOpenTab(parsed)) return null;
    return normalizeState(parsed);
  }

  function acquireStateSaveLease() {
    const leaseKey = `${STORAGE_ID}-save-lease`;
    const now = Date.now();
    const token = JSON.stringify({
      writerId: syncWriterId,
      nonce: createOpaqueId("lease"),
      expiresAt: now + 5000
    });
    const currentRaw = localStorage.getItem(leaseKey);
    if (currentRaw) {
      try {
        const current = JSON.parse(currentRaw);
        if (Number(current?.expiresAt) > now && current.writerId !== syncWriterId) {
          return null;
        }
      } catch {
        // Invalid or stale leases are safely replaced below.
      }
    }
    localStorage.setItem(leaseKey, token);
    if (localStorage.getItem(leaseKey) !== token) return null;
    return () => {
      try {
        if (localStorage.getItem(leaseKey) === token) localStorage.removeItem(leaseKey);
      } catch {
        // Expiry makes an unreleased lease recoverable.
      }
    };
  }

  // Only credit the day for EXP this save actually added under the tab lease.
  function saveEarnedXp(amount) {
    const receipt = {};
    return saveState({ receipt }) ? Math.min(amount, receipt.xp) : null;
  }

  function saveState(options = {}) {
    let releaseLease = null;
    try {
      if (saveStoreSession.writeBlocked) {
        throw new Error("新しい保存形式を保護中です。アプリを更新するまで端末セーブは変更しません。");
      }
      releaseLease = acquireStateSaveLease();
      if (!releaseLease) {
        throw new Error("別タブが保存中です。数秒後にもう一度お試しください。");
      }
      // Read under the lease to catch other tabs' answers and future schemas.
      const persisted = persistedStateForSync();
      if (saveStoreSession.writeBlocked) {
        throw new Error("新しい保存形式を保護中です。アプリを更新するまで端末セーブは変更しません。");
      }
      const savedAt = new Date().toISOString();
      const replace = Boolean(options.replace);
      const preserveExposure = Boolean(options.preserveExposure);
      if (!replace) {
        if (isChapterMode() && state.questFocus === state.chapterModeId) rememberChapter(true);
        syncReviewPosition();
      }
      let candidate = state;
      const remote = persisted || syncBaseState || state;
      const requiredUnexposedExamId = String(options.requireUnexposedExamId || "");
      const requiredNoActiveOfficialExamId = String(options.requireNoActiveOfficialExamId || "");
      if (
        requiredUnexposedExamId &&
        normalizeOfficialExamExposure(remote.officialExamExposure)[requiredUnexposedExamId]
      ) {
        throw new Error("この公式試験回は別タブで先に接触済みになりました。");
      }
      if (
        requiredNoActiveOfficialExamId &&
        String(remote.officialExamSession?.examId || "") === requiredNoActiveOfficialExamId
      ) {
        throw new Error(`この公式試験回は別タブで${examProfileSummary(remote.officialExamSession?.examProfile || state.examProfile)}測定中です。`);
      }
      if (replace) {
        const generation = Math.max(
          0,
          Number(state.syncMeta?.generation) || 0,
          Number(remote.syncMeta?.generation) || 0
        ) + 1;
        const revision = Math.max(
          0,
          Number(state.syncMeta?.revision) || 0,
          Number(remote.syncMeta?.revision) || 0
        ) + 1;
        candidate = normalizeState({
          ...state,
          officialExamExposure: preserveExposure
            ? mergeOfficialExamExposureLedgers(
                remote.officialExamExposure,
                state.officialExamExposure
              )
            : state.officialExamExposure,
          syncMeta: {
            generation,
            revision,
            updatedAt: savedAt,
            writerId: syncWriterId,
            baseRevision: Math.max(0, revision - 1)
          }
        });
      } else if (STATE_SYNC?.reconcileForSave) {
        // Compare yesterday's snapshot on the same date basis as the persisted copy.
        const base = syncBaseState?.daily?.date !== todayKey() && syncBaseState
          ? normalizeState(syncBaseState) : syncBaseState || remote;
        const reconciliation = STATE_SYNC.reconcileForSave(base, state, remote, {
          updatedAt: savedAt,
          writerId: syncWriterId
        });
        if (reconciliation.hasConflict) {
          lastSaveError = "別タブで異なる学習セッションが進行中です。どちらかを終了して再読み込みしてください。";
          setSaveTransferStatus(lastSaveError, true);
          renderSaveProtectionStatus();
          return false;
        }
        candidate = normalizeState(reconciliation.state);
      } else {
        candidate = normalizeState({
          ...state,
          syncMeta: {
            generation: Math.max(0, Number(state.syncMeta?.generation) || 0),
            revision: Math.max(0, Number(state.syncMeta?.revision) || 0) + 1,
            updatedAt: savedAt,
            writerId: syncWriterId,
            baseRevision: Math.max(0, Number(state.syncMeta?.revision) || 0)
          }
        });
      }
      candidate.guaranteeAssociationRecovery = createGuaranteeAssociationRecovery(candidate.practicalDrill);
      if (!SAVE_STORE) {
        if (replace) throw new Error("バックアップ機能が読み込まれていません。");
        localStorage.setItem(STORAGE_ID, JSON.stringify(candidate));
      } else {
        SAVE_STORE.save(localStorage, STORAGE_ID, candidate, {
          backupSuffix: options.backupSuffix,
          previousHistory: replace ? learningHistory() : null,
          skipPreviousRotation:
            (initializing && !options.replace) || Boolean(options.skipPreviousRotation) || saveStoreSession.skipPreviousRotation
        });
      }
      if (options.receipt) options.receipt.xp = Math.max(0, candidate.totalXp - remote.totalXp);
      state = candidate;
      syncBaseState = cloneStateForSync(state);
      saveStoreSession.skipPreviousRotation = false;
      saveStoreSession.source = "primary";
      lastSuccessfulSaveAt = savedAt;
      lastSaveError = "";
      renderSaveProtectionStatus();
      return true;
    } catch (error) {
      lastSaveError = saveStoreSession.writeBlocked
        ? saveStoreSession.notice
        : `自動保存に失敗しました：${error?.message || "保存領域を利用できません。"} バックアップを保存してから再試行してください。`;
      setSaveTransferStatus(lastSaveError, true);
      renderSaveProtectionStatus();
      return false;
    } finally {
      releaseLease?.();
    }
  }

  function setSaveTransferStatus(message, isError = false) {
    if (!elements.saveTransferStatus) return;
    elements.saveTransferStatus.textContent = message;
    elements.saveTransferStatus.classList.toggle("is-error", isError);
  }

  function savePackageSummary(parsed) {
    if (parsed.format === SAVE_TRANSFER.PROGRESS_FORMAT) {
      const contacted = Object.keys(parsed.progress.perQuestion).length;
      const weak = parsed.progress.weakIds.length;
      return `旧業法${contacted}/100問・弱点${weak}問・中央台帳${parsed.progress.answers}解答`;
    }
    const stats = parsed.state.questionStats || {};
    const practical = parsed.state.practicalDrill || {};
    const calculation = parsed.state.calculationDrill || {};
    const practicalHistory = practical.history || {};
    const calculationHistory = calculation.history || {};
    const baseContacted = Object.values(stats).filter((item) =>
      Math.max(Number(item?.attempts) || 0, Number(item?.centralAttempts) || 0) > 0
    ).length;
    const practicalContacted = Object.values(practicalHistory).filter((item) =>
      (Number(item?.attempts) || 0) > 0
    ).length;
    const calculationContacted = Object.values(calculationHistory).filter((item) =>
      (Number(item?.attempts) || 0) > 0
    ).length;
    const historyTotal = (history, field) => Object.values(history).reduce(
      (sum, item) => sum + Math.max(0, Number(item?.[field]) || 0),
      0
    );
    const baseAttempts = Math.max(
      0,
      Number(parsed.state.attempts) || 0,
      historyTotal(stats, "attempts")
    );
    const practicalAttempts = Math.max(
      0,
      Number(practical.attempts) || 0,
      historyTotal(practicalHistory, "attempts")
    );
    const calculationAttempts = Math.max(
      0,
      Number(calculation.attempts) || 0,
      historyTotal(calculationHistory, "attempts")
    );
    const baseCorrect = Math.min(baseAttempts, Math.max(0, Number(parsed.state.correct) || 0));
    const practicalCorrect = Math.min(practicalAttempts, Math.max(
      0,
      Number(practical.correctAttempts) || 0,
      historyTotal(practicalHistory, "correct")
    ));
    const calculationCorrect = Math.min(calculationAttempts, Math.max(
      0,
      Number(calculation.correctAttempts) || 0,
      historyTotal(calculationHistory, "correct")
    ));
    if (!practicalAttempts && !calculationAttempts) {
      return `${baseContacted}問接触・端末${baseAttempts}解答・正解${baseCorrect}`;
    }
    const summaries = [];
    if (baseAttempts || baseContacted) {
      summaries.push(`通常問題${baseContacted}問接触・${baseAttempts}解答・正解${baseCorrect}`);
    }
    if (practicalAttempts || practicalContacted) {
      summaries.push(`実践ノック${practicalContacted}問接触・${practicalAttempts}解答・正解${practicalCorrect}`);
    }
    if (calculationAttempts || calculationContacted) {
      summaries.push(`計算特訓${calculationContacted}問接触・${calculationAttempts}解答・正解${calculationCorrect}`);
    }
    return summaries.join("／");
  }

  function learningHistory() {
    return { feel: FEEL?.exportData?.(), achievements: window.TAKKEN_QUEST_MAP?.unlocked() };
  }

  function applyLearningHistory(data, message) {
    const days = !data?.feel || FEEL?.importData?.(data.feel);
    const awards = !data?.achievements || window.TAKKEN_QUEST_MAP?.importAchievements(data.achievements);
    if (days && awards) setSaveTransferStatus(message);
    else setSaveTransferStatus("学習データを移しましたが、連続日または実績を保存できません。空き容量を確認してください。", true);
  }

  function importSavePackage(input, sourceLabel = "セーブファイル") {
    if (!SAVE_TRANSFER) throw new Error("セーブ移行機能を読み込めませんでした。");
    const parsed = SAVE_TRANSFER.validatePackage(input, ORDER);
    if (
      parsed.format === SAVE_TRANSFER.SAVE_FORMAT &&
      schemaVersionOfState(parsed.state) > STATE_SCHEMA_VERSION
    ) {
      const schemaVersion = schemaVersionOfState(parsed.state);
      throw new Error(
        `このセーブは新しい保存形式v${schemaVersion}です。` +
        `アプリを更新して再読み込みしてください。現在の端末セーブは変更していません。`
      );
    }
    const summary = savePackageSummary(parsed);
    const confirmed = window.confirm(
      `${sourceLabel}から ${summary} を引き継ぎます。\n` +
      "現在の端末セーブは自動バックアップしてから置き換えます。"
    );
    if (!confirmed) {
      setSaveTransferStatus("引継ぎをキャンセルしました。");
      return false;
    }

    const { questPlay, questPage } = document.body.dataset;
    if (questPlay || questPage === "calculationDrillPanel") {
      if (!pauseQuest(questPlay, questPage)) return false;
      window.TAKKEN_QUEST_HOME.showHome();
    }
    const imported = parsed.format === SAVE_TRANSFER.PROGRESS_FORMAT
      ? {
          ...SAVE_TRANSFER.stateFromProgressPackage(parsed, createState(), ORDER),
          examContentVersion: 0
        }
      : parsed.state;
    const previousState = cloneStateForSync(state);
    const preservedExposure = normalizeOfficialExamExposure(state.officialExamExposure);
    state = normalizeState(imported);
    state.officialExamExposure = mergeOfficialExamExposureLedgers(
      preservedExposure,
      state.officialExamExposure
    );
    applyQuestionBalance();
    if (PUBLIC_STATIC_MODE && !state.daily.planIds.length) publicTodayQuest(false);
    if (!saveState({ replace: true, preserveExposure: true, backupSuffix: SAVE_STORE?.BEFORE_IMPORT_SUFFIX })) {
      state = previousState;
      applyQuestionBalance();
      setSaveTransferStatus(
        "引継ぎセーブを書き込めませんでした。現在の端末状態は維持しています。",
        true
      );
      render();
      return false;
    }
    if (PUBLIC_STATIC_MODE) Object.assign(todayQuest, savedDailyQuest());
    applyLearningHistory(parsed, `引継ぎ完了: ${summary}`);
    render();
    return true;
  }

  let pendingSaveBackupDownload = null;

  function setSaveBackupDownloadPending(pending) {
    if (!elements.saveExportButton) return;
    elements.saveExportButton.textContent = pending ? "JSONをダウンロード" : "JSON保存・共有";
  }

  function createSaveBackupAsset() {
    const savePackage = { ...SAVE_TRANSFER.createSavePackage(state), ...learningHistory() };
    SAVE_TRANSFER.validatePackage(savePackage, ORDER);
    const json = JSON.stringify(savePackage);
    const fileName = `takken-battle-save-${todayKey().replace(/-/g, "")}.json`;
    const mimeType = "application/json";
    const blob = new Blob([json], { type: `${mimeType};charset=utf-8` });
    if (blob.size > SAVE_TRANSFER.MAX_FILE_BYTES) throw new Error("セーブファイルが大きすぎます。");
    const file = typeof File === "function"
      ? new File([json], fileName, { type: mimeType, lastModified: Date.now() })
      : null;
    return { savePackage, blob, file, fileName };
  }

  function recordSaveBackup(savePackage, actionLabel) {
    state.saveMeta = {
      lastExportedAt: new Date().toISOString(),
      lastExportHash: String(savePackage.integrity?.value || "")
    };
    if (!saveState()) {
      setSaveTransferStatus(
        `${actionLabel}。JSON本体は有効ですが、端末内のバックアップ日時を記録できませんでした。`,
        true
      );
      return false;
    }
    if (elements.storageNotice) elements.storageNotice.hidden = true;
    setSaveTransferStatus(
      `${actionLabel}：${savePackageSummary(savePackage)}（照合 ${state.saveMeta.lastExportHash || "なし"}）。`
    );
    return true;
  }

  function downloadSaveBackupAsset({ blob, fileName }) {
    const link = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  async function exportSaveBackup() {
    try {
      if (pendingSaveBackupDownload) {
        const pending = createSaveBackupAsset();
        pendingSaveBackupDownload = null;
        setSaveBackupDownloadPending(false);
        downloadSaveBackupAsset(pending);
        recordSaveBackup(pending.savePackage, "JSONバックアップを保存しました");
        return;
      }
      const asset = createSaveBackupAsset();
      let canShareFile = false;
      if (asset.file && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
        try {
          canShareFile = navigator.canShare({ files: [asset.file] });
        } catch {
          canShareFile = false;
        }
      }
      if (canShareFile) {
        try {
          await navigator.share({
            title: "宅建バトル JSONバックアップ",
            text: `本人用の宅建バトルセーブです（${savePackageSummary(asset.savePackage)}）。`,
            files: [asset.file]
          });
          pendingSaveBackupDownload = null;
          setSaveBackupDownloadPending(false);
          recordSaveBackup(asset.savePackage, "JSONバックアップを共有しました");
          return;
        } catch (error) {
          if (error?.name === "AbortError") {
            pendingSaveBackupDownload = null;
            setSaveBackupDownloadPending(false);
            setSaveTransferStatus("JSONバックアップの共有をキャンセルしました。");
            return;
          }
          pendingSaveBackupDownload = true;
          setSaveBackupDownloadPending(true);
          setSaveTransferStatus(
            "JSON共有を開始できませんでした。もう一度「JSONをダウンロード」を押して保存してください。",
            true
          );
          return;
        }
      }
      downloadSaveBackupAsset(asset);
      pendingSaveBackupDownload = null;
      setSaveBackupDownloadPending(false);
      recordSaveBackup(asset.savePackage, "JSONバックアップを保存しました");
    } catch (error) {
      pendingSaveBackupDownload = null;
      setSaveBackupDownloadPending(false);
      setSaveTransferStatus(error?.message || "JSONバックアップに失敗しました。", true);
    }
  }

  async function copyTransferUrl(value) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return;
      } catch {
        // Permission may be unavailable on older or non-secure browsers.
      }
    }
    const input = document.createElement("textarea");
    input.value = value;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.append(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    if (!copied) throw new Error("リンクをコピーできませんでした。");
  }

  async function shareSaveTransfer() {
    try {
      const savePackage = { ...SAVE_TRANSFER.createSavePackage(state), ...learningHistory() };
      const transferUrl = await SAVE_TRANSFER.createCompressedTransferUrl(savePackage, window.location.href);
      const summary = savePackageSummary(savePackage);
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({
            title: "宅建バトル セーブ引継ぎ",
            text: `本人用の宅建バトル引継ぎリンクです（${summary}）。次の端末で開いてください。`,
            url: transferUrl
          });
          setSaveTransferStatus(`本人用引継ぎリンクを共有しました：${summary}。`);
          return;
        } catch (error) {
          if (error?.name === "AbortError") {
            setSaveTransferStatus("共有をキャンセルしました。");
            return;
          }
        }
      }
      await copyTransferUrl(transferUrl);
      setSaveTransferStatus(`本人用引継ぎリンクをコピーしました：${summary}。次の端末で開いてください。`);
    } catch (error) {
      setSaveTransferStatus(error?.message || "引継ぎリンクを作れませんでした。", true);
    }
  }

  async function importSaveFile(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      if (file.size > SAVE_TRANSFER.MAX_FILE_BYTES) throw new Error("セーブファイルが大きすぎます。");
      importSavePackage(JSON.parse(await file.text()), "選択したファイル");
    } catch (error) {
      setSaveTransferStatus(error?.message || "セーブを読み込めませんでした。", true);
    }
  }

  async function consumeSaveTransferHash() {
    if (!PUBLIC_STATIC_MODE || !SAVE_TRANSFER || !window.location.hash) return;
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const token = hashParams.get("save");
    const compressedToken = hashParams.get("savegz");
    if (!token && !compressedToken) return;
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    try {
      const savePackage = compressedToken
        ? await SAVE_TRANSFER.decodeCompressedPackage(compressedToken)
        : SAVE_TRANSFER.decodePackage(token);
      importSavePackage(savePackage, "本人用引継ぎリンク");
    } catch (error) {
      setSaveTransferStatus(error?.message || "移行リンクを読み込めませんでした。", true);
    }
  }

  function applyQuestionBalance() {
    const study = window.TAKKEN_EXAM_Q?.studyQuestions?.(state.coreOrderLocks || []);
    if (study) {
      Object.assign(QUESTIONS, study);
      window.TAKKEN_EXAM_QUESTIONS = study;
    }
    if (!window.TAKKEN_BALANCE?.rebalanceQuestions) return;
    const lockedIds = Object.entries(state.questionStats || {})
      .filter(([, stats]) => Number(stats?.attempts) > 0)
      .map(([id]) => id);
    const result = window.TAKKEN_BALANCE.rebalanceQuestions({
      questions: window.TAKKEN_QUESTIONS || {},
      order: LEGACY_ORDER,
      choiceOrders: state.questionChoiceOrders,
      lockedIds,
      currentAnsweredId: state.questionBalanceVersion === QUESTION_BALANCE_VERSION ? null : state.answered?.id || null
    });
    Object.assign(QUESTIONS, result.questions);
    state.questionChoiceOrders = result.choiceOrders;
    state.questionBalanceAudit = result.audit;
    state.questionBalanceVersion = QUESTION_BALANCE_VERSION;
  }

  function setLogStatus(available, message) {
    logConnection.checked = true;
    logConnection.available = available;
    logConnection.message = message;
    if (!elements.logStatus) return;
    elements.logStatus.textContent = `Codexログ: ${message}`;
    elements.logStatus.classList.toggle("is-live", available);
  }

  function updateLogStatusText() {
    if (!elements.logStatus) return;
    elements.logStatus.textContent = `Codexログ: ${logConnection.message}`;
    elements.logStatus.classList.toggle("is-live", logConnection.available);
  }

  function loadEventOutbox() {
    try {
      const pending = JSON.parse(localStorage.getItem(EVENT_OUTBOX_ID) || "[]");
      return Array.isArray(pending) ? pending : [];
    } catch {
      return [];
    }
  }

  function saveEventOutbox(pending) {
    localStorage.setItem(EVENT_OUTBOX_ID, JSON.stringify(pending));
  }

  function createEventId() {
    return createOpaqueId("evt");
  }

  async function flushEventOutbox() {
    if (PUBLIC_STATIC_MODE || REVIEW_MODE || isFlushingEvents) return;
    let pending = loadEventOutbox();
    if (!pending.length) return;
    isFlushingEvents = true;
    try {
      while (pending.length) {
        const sending = pending[0];
        const response = await fetch("./api/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sending),
          keepalive: true
        });
        if (!response.ok) throw new Error(`event log ${response.status}`);
        pending = loadEventOutbox().filter((event) => event.eventId !== sending.eventId);
        saveEventOutbox(pending);
      }
      setLogStatus(true, "保存済み");
    } catch {
      setLogStatus(false, `送信待ち${pending.length}件`);
    } finally {
      isFlushingEvents = false;
    }
  }

  async function checkStudyServer() {
    if (PUBLIC_STATIC_MODE) {
      setLogStatus(false, "この端末に保存");
      return;
    }
    if (REVIEW_MODE) {
      setLogStatus(false, "レビュー中・保存なし");
      return;
    }
    try {
      const response = await fetch("./api/health", { cache: "no-store" });
      if (!response.ok) {
        setLogStatus(false, "ブラウザ内のみ");
        return;
      }
      setLogStatus(true, "保存中");
      await flushEventOutbox();
    } catch {
      setLogStatus(false, "ブラウザ内のみ");
    }
  }

  function normalizeTodayQuestPayload(payload, source) {
    const sameDate = !payload?.date || payload.date === todayKey();
    const ids = sameDate && Array.isArray(payload?.ids)
      ? payload.ids.filter((id) => ORDER.includes(id) && QUESTIONS[id] && eligibleForStudy(id)).slice(0, DAILY_TARGET)
      : [];
    const items = Array.isArray(payload?.items) ? payload.items : [];
    return {
      status: ids.length > 0 ? "ready" : "empty",
      date: payload?.date || todayKey(),
      questId: payload?.questId || "",
      ids,
      items,
      source,
      mode: ["mastery", "unit", "spaced"].includes(payload?.mode) ? payload.mode : "coverage",
      scope: STUDY_SCOPE_IDS.has(payload?.scope) ? payload.scope : state.studyScope,
      target: Number(payload?.target) || DAILY_TARGET,
      message: ids.length > 0
        ? payload?.mode === "unit"
          ? `読後${ids.length}問: ${String(payload?.unitLabel || "").trim() || "選択単元"}`
          : `固定10問: ${studyScopeConfig(payload?.scope).shortLabel}・${
            source === "api"
              ? "自動生成"
              : source === "browser"
                ? (payload?.mode === "mastery" ? "定着" : "新規＋復習")
                : "前回生成"
          }`
        : "固定10問: 未生成"
    };
  }

  function masteryGroupId(id) {
    const sectionId = QUESTIONS[id]?.sectionId;
    return sectionId === "tax" || sectionId === "other" ? "taxOther" : sectionId;
  }

  function lastAnsweredTimestamp(id) {
    const stats = statsFor(id);
    return Date.parse(latestAt(stats.lastAnsweredAt, stats.centralLastAnsweredAt)) || 0;
  }

  function compareMasteryPriority(leftId, rightId) {
    const todayDiff = Number(answeredToday(leftId)) - Number(answeredToday(rightId));
    if (todayDiff !== 0) return todayDiff;
    const retainedDiff = Number(isRetained(leftId)) - Number(isRetained(rightId));
    if (retainedDiff !== 0) return retainedDiff;
    const weakDiff = weaknessScore(rightId) - weaknessScore(leftId);
    if (weakDiff !== 0) return weakDiff;
    const answeredDiff = lastAnsweredTimestamp(leftId) - lastAnsweredTimestamp(rightId);
    if (answeredDiff !== 0) return answeredDiff;
    const attemptDiff = effectiveAttempts(statsFor(leftId)) - effectiveAttempts(statsFor(rightId));
    if (attemptDiff !== 0) return attemptDiff;
    return STUDY_ORDER.indexOf(leftId) - STUDY_ORDER.indexOf(rightId);
  }

  function interleaveDailyPlan(newIds, reviewIds) {
    const result = [];
    const reviewSlots = new Set(
      reviewIds.map((_, index) =>
        Math.max(0, Math.floor(((index + 1) * DAILY_TARGET) / (reviewIds.length + 1)) - 1)
      )
    );
    const fresh = [...newIds];
    const review = [...reviewIds];
    for (let index = 0; index < DAILY_TARGET; index += 1) {
      const preferReview = reviewSlots.has(index) && review.length > 0;
      const next = preferReview
        ? review.shift()
        : (fresh.shift() || review.shift());
      if (next && !result.includes(next)) result.push(next);
    }
    return result;
  }

  function spacedSchedule(id, day = todayKey()) {
    const stats = statsFor(id);
    const hesitationAt = ["unsure", "cuts"].includes(stats.lastConfidence) ? stats.lastConfidenceAt : "";
    const failedDay = localDateKey(latestAt(stats.lastWrongAt, stats.centralLastWrongAt, hesitationAt,
      stats.lastCutCheckAllCorrect === false ? stats.lastCutCheckAt : ""));
    return SPACED_REVIEW.fromHistory({
      clearDays: normalizedComprehensionDayKeys(stats),
      failedDay,
      checkpoint: stats.spacedReview,
      today: day,
      examDay: EXAM_DATE,
      id
    });
  }

  function spacedReviewIds(ids = STUDY_ORDER) {
    const day = todayKey();
    if (day > EXAM_DATE) return [];
    return ids.flatMap((id) => {
      if (!DAILY_COVERAGE.eligible(QUESTIONS[id], state.examProfile)) return [];
      const stats = statsFor(id);
      if (!effectiveAttempts(stats) || localDateKey(latestAt(stats.lastAnsweredAt, stats.centralLastAnsweredAt)) === day) return [];
      const due = SPACED_REVIEW.dueDay(spacedSchedule(id, day), EXAM_DATE, id);
      return due && due <= day ? [{ id, due }] : [];
    }).sort((a, b) => a.due.localeCompare(b.due) || compareMasteryPriority(a.id, b.id))
      .map(({ id }) => id);
  }

  function pendingSpacedRetry(id, day = todayKey()) {
    const stats = statsFor(id);
    const retry = stats.spacedReview;
    return day <= EXAM_DATE && retry?.anchorDay === day && retry.retryStep > 0 && retry.retryStep === stats.lastStep;
  }

  function readySpacedRetry(ids = STUDY_ORDER, answering = "") {
    const day = todayKey();
    return ids.find((id) => id !== answering && eligibleForStudy(id) && pendingSpacedRetry(id, day) &&
      STUDY_ORDER.filter((other) => other !== id && (other === answering ||
        (statsFor(other).lastStep > statsFor(id).lastStep &&
          localDateKey(statsFor(other).lastAnsweredAt) === day))).length >= SPACED_REVIEW.RETRY_GAP);
  }

  function focusedQuestPlan(scopeId = state.studyScope, globalReview = false) {
    const eligible = (id) => DAILY_COVERAGE.eligible(QUESTIONS[id], state.examProfile);
    const reviewIds = globalReview ? STUDY_ORDER.filter(eligible) : scopeReviewIds(scopeId).filter(eligible);
    const dueIds = spacedReviewIds(reviewIds);
    const dueSet = new Set(dueIds);
    const scopedNew = scopeNewIds(scopeId).filter(eligible);
    const newPool = (globalReview ? [...new Set([...scopedNew, ...STUDY_ORDER.filter(eligible)])] : scopedNew)
      .filter((id) => !isContacted(id));
    const reviewPool = reviewIds
      .filter((id) => !dueSet.has(id) && isContacted(id) && !answeredToday(id) && !isRetained(id) &&
        ((state.marked[id] && !state.autoMarked[id]) || !spacedSchedule(id)))
      .sort(compareMasteryPriority);
    const maxReview = SPACED_REVIEW.reviewSlots(dueIds.length, newPool.length, DAILY_TARGET);
    const selectedDue = dueIds.slice(0, maxReview);
    const selectedReview = reviewPool.slice(0, maxReview - selectedDue.length);
    const selectedNew = newPool.slice(0, DAILY_TARGET - selectedDue.length - selectedReview.length);
    const selected = interleaveDailyPlan(selectedNew, selectedReview);
    return {
      ids: [...selectedDue, ...selected],
      mode: globalReview ? "spaced" : newPool.length > 0 ? "coverage" : "mastery"
    };
  }

  function masteryQuestPlan() {
    const quotas = EXAM_BLUEPRINT?.masteryDailyQuotas || {
      rights: 3,
      restrictions: 2,
      business: 4,
      taxOther: 1
    };
    const pools = Object.fromEntries(
      Object.keys(quotas).map((groupId) => [
        groupId,
        CURRICULUM_ORDER
          .filter((id) => eligibleForStudy(id) && masteryGroupId(id) === groupId)
          .sort(compareMasteryPriority)
      ])
    );
    const layout = [
      "rights", "business", "restrictions", "business", "taxOther",
      "business", "rights", "business", "restrictions", "rights"
    ];
    const ids = layout
      .map((groupId) => pools[groupId]?.shift())
      .filter(Boolean);
    if (ids.length < DAILY_TARGET) {
      const remainder = CURRICULUM_ORDER
        .filter((id) => eligibleForStudy(id) && !ids.includes(id))
        .sort(compareMasteryPriority);
      ids.push(...remainder.slice(0, DAILY_TARGET - ids.length));
    }
    return ids.slice(0, DAILY_TARGET);
  }

  function publicTodayQuest(persist = true) {
    const date = todayKey();
    const savedPlan = (
      state.daily.planVersion === STUDY_PLAN_VERSION &&
      state.daily.planScope === state.studyScope
    )
      ? state.daily.planIds.filter((id) => STUDY_ORDER.includes(id) && QUESTIONS[id] && eligibleForStudy(id))
      : [];
    const unitPlan = state.daily.planMode === "unit" &&
      Boolean(state.daily.planUnitId) &&
      savedPlan.length > 0;
    const spacedPlan = state.daily.planMode === "spaced" && savedPlan.length > 0;
    const focused = focusedQuestPlan(state.studyScope);
    const focusedPlan = state.studyScope === "all" && remainingFirstPassCount() === 0 &&
        !spacedReviewIds(scopeReviewIds()).length
      ? { ids: masteryQuestPlan(), mode: "mastery" }
      : focused;
    const ids = unitPlan || spacedPlan
      ? savedPlan
      : savedPlan.some(answeredToday)
        ? savedPlan
        : [...focusedPlan.ids];
    const mode = unitPlan ? "unit" : spacedPlan ? "spaced" : focusedPlan.mode;
    const target = ids.length || DAILY_TARGET;
    state.daily.planIds = ids.slice(0, DAILY_TARGET);
    state.daily.planVersion = STUDY_PLAN_VERSION;
    state.daily.planMode = mode;
    state.daily.planScope = state.studyScope;
    if (!unitPlan) state.daily.planUnitId = "";
    state.daily.target = target;
    if (persist) saveState();
    return savedDailyQuest();
  }

  function savedDailyQuest() {
    const date = todayKey();
    const unit = foundationUnitPlanChapter();
    return normalizeTodayQuestPayload({
      date,
      questId: `public-${date}`,
      ids: state.daily.planIds,
      target: state.daily.target,
      mode: state.daily.planMode,
      scope: state.studyScope,
      unitLabel: unit?.topicLabel || ""
    }, "browser");
  }

  async function fetchTodayQuestFromApi() {
    const response = await fetch("./api/today-quest", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`today quest api ${response.status}`);
    }
    return normalizeTodayQuestPayload(await response.json(), "api");
  }

  async function fetchTodayQuestFromStatic() {
    const response = await fetch("./study-state/today_quest.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`today quest static ${response.status}`);
    }
    return normalizeTodayQuestPayload(await response.json(), "static");
  }

  function applyTodayQuest(nextQuest) {
    Object.assign(todayQuest, nextQuest);
    if (todayQuest.status === "ready") {
      state.daily = normalizeDailyState({
        ...state.daily,
        target: todayQuest.target || DAILY_TARGET
      });
      saveState();
    }
    renderQuestPanel();
  }

  async function loadTodayQuest(keepScreen = false) {
    if (PUBLIC_STATIC_MODE) {
      // 別タブを開くだけで、解き始めたセットを再抽選しない。
      if (Object.hasOwn(REVIEW_LABELS, state.questFocus) && !state.finished && state.daily.planIds.length) {
        Object.assign(todayQuest, savedDailyQuest());
        return;
      }
      const hasActiveDailyProgress = (state.daily.planIds || []).some(answeredToday) ||
        (state.daily.planMode === "spaced" && state.daily.planIds.length > 0) ||
        Number(state.daily.answers) > 0;
      if (
        !foundationCoverageComplete() &&
        !hasActiveDailyProgress &&
        !isChapterMode() &&
        !isMockMode() &&
        !isFirstPassMode()
      ) {
        const route = foundationLearningRoute();
        if (route.kind === "unit") prepareFoundationUnitPlan(route.snapshot.chapter);
      }
      applyTodayQuest(publicTodayQuest());
    } else {
      try {
        applyTodayQuest(await fetchTodayQuestFromApi());
      } catch {
        try {
          applyTodayQuest(await fetchTodayQuestFromStatic());
        } catch {
          Object.assign(todayQuest, {
            status: "offline",
            ids: [],
            items: [],
            source: "fallback",
            message: "固定10問: サーバー未接続"
          });
          renderQuestPanel();
        }
      }
    }

    const firstQuestId = nextDailyQuestId();
    if (
      firstQuestId && !keepScreen && !state.officialExamSession &&
      !isFirstPassMode() &&
      !isChapterMode() &&
      !isMockMode() &&
      (TODAY_QUEST_PARAM || state.daily.answers === 0) &&
      !state.answered &&
      currentId() !== firstQuestId
    ) {
      goToQuestion(firstQuestId);
    }
  }

  async function syncCentralProgress() {
    if (PUBLIC_STATIC_MODE) return false;
    try {
      await fetch("./api/brief", { cache: "no-store" });
    } catch {
      // A previously generated snapshot can still be used while the brief API is offline.
    }
    try {
      const response = await fetch("./study-state/study_progress.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`progress snapshot ${response.status}`);
      const payload = await response.json();
      const perQuestion = payload?.perQuestion || {};
      const weakSet = new Set((payload?.weakIds || []).filter((id) => ORDER.includes(id)));
      const previousCentralMarked = { ...(state.centralMarked || {}) };

      ORDER.forEach((id) => {
        const central = perQuestion[id];
        if (central) {
          state.questionStats[id] = {
            ...statsFor(id),
            centralAttempts: Number(central.attempts) || 0,
            centralCorrect: Number(central.correct) || 0,
            centralWrong: Number(central.wrong) || 0,
            centralLastAnsweredAt: central.lastAnsweredAt || "",
            centralLastCorrectAt: central.lastCorrectAt || "",
            centralLastWrongAt: central.lastWrongAt || "",
            centralWeak: Boolean(central.weak)
          };
        }
        if (weakSet.has(id)) {
          if (!state.marked[id]) {
            state.marked[id] = true;
            state.autoMarked[id] = true;
          }
        } else if (previousCentralMarked[id] && state.autoMarked[id]) {
          delete state.marked[id];
          delete state.autoMarked[id];
        }
      });

      state.centralMarked = Object.fromEntries([...weakSet].map((id) => [id, true]));
      Object.entries(payload.questClaims || {}).forEach(([date, claims]) => {
        // A central snapshot can mark rewards claimed without paying them here.
        const incoming = (Array.isArray(claims) ? claims : [])
          .filter((id) => !state.questRewardClaims[date]?.includes(id));
        if (incoming.length) {
          state.importedQuestClaims ||= {};
          state.importedQuestClaims[date] = [...new Set([...(state.importedQuestClaims[date] || []), ...incoming])];
        }
        state.questRewardClaims[date] = [
          ...new Set([
            ...(state.questRewardClaims[date] || []),
            ...(Array.isArray(claims) ? claims : [])
          ])
        ];
      });
      state.centralProgress = {
        generatedAt: payload.generatedAt || "",
        sourceEvents: Number(payload.sourceEvents) || 0,
        lastEventAt: payload.lastEventAt || "",
        answers: Number(payload.answers) || 0,
        correct: Number(payload.correct) || 0,
        wrong: Number(payload.wrong) || 0
      };
      saveState();
      renderCurrentView();
      return true;
    } catch {
      return false;
    }
  }

  function checkDayRollover() {
    const currentDay = todayKey();
    if (currentDay === activeDayKey) return;
    activeDayKey = currentDay;
    if (state.daily.date === currentDay && state.daily.planIds.length) {
      Object.assign(todayQuest, savedDailyQuest());
      return;
    }
    const viewingReview = document.body.dataset.questPlay === "chapter" && !isChapterMode() &&
      !isMockMode() && !isFirstPassMode();
    if (openReview(state) || (viewingReview && !state.finished && state.daily.planIds.length)) {
      carryReviewDay(state);
      Object.assign(todayQuest, savedDailyQuest());
      saveState();
      renderQuestPanel();
      return;
    }
    if (viewingReview && state.finished) window.TAKKEN_QUEST_HOME?.showHome();
    if (STUDY_SCOPE_IDS.has(state.daily.origin?.scope)) state.studyScope = state.daily.origin.scope;
    for (const slot of Object.keys(REVIEW_LABELS)) {
      if (slot !== "pass" && state.questBookmarks[slot]?.day !== currentDay) delete state.questBookmarks[slot];
    }
    if (state.questFocus !== "pass" && Object.hasOwn(REVIEW_LABELS, state.questFocus)) state.questFocus = "";
    state.daily = createDailyState();
    state.dailyFinishedDate = "";
    state.questCompletion = null;
    if (!isChapterMode() && !isMockMode() && !isFirstPassMode()) {
      state.finished = false;
      state.answered = null;
      state.activeCutCheck = null;
    }
    Object.assign(todayQuest, {
      status: "loading",
      date: currentDay,
      ids: [],
      items: [],
      source: "loading",
      message: "固定10問: 更新中"
    });
    saveState();
    renderCurrentView();
    void loadTodayQuest(true).then(() => renderCurrentView());
  }

  function backupAgeMs(value) {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? Math.max(0, Date.now() - timestamp) : NaN;
  }

  function backupAgeLabel(value) {
    const elapsed = backupAgeMs(value);
    if (!Number.isFinite(elapsed)) return "JSONバックアップ未作成";
    const days = Math.floor(elapsed / 86400000);
    if (days >= 1) return `JSONバックアップ${days}日前`;
    const hours = Math.floor(elapsed / 3600000);
    if (hours >= 1) return `JSONバックアップ${hours}時間前`;
    return "JSONバックアップ1時間以内";
  }

  function showStorageNotice() {
    if (!elements.storageNotice || !elements.storageNoticeMessage || saveStoreSession.writeBlocked) return;
    const exportedAt = state.saveMeta?.lastExportedAt || "";
    let firstRun;
    let overdue;
    try {
      const marker = localStorage.getItem(STORAGE_NOTICE_ID);
      firstRun = marker === null;
      if (exportedAt) {
        overdue = backupAgeMs(exportedAt) >= BACKUP_REMINDER_AGE_MS && exportedAt !== marker;
        if (firstRun || overdue) localStorage.setItem(STORAGE_NOTICE_ID, overdue ? exportedAt : "");
      } else {
        // Legacy notices store an empty string or the export timestamp. Keep the
        // never-exported clock in this same key, separate from progress saves.
        let anchor = marker?.startsWith(UNEXPORTED_NOTICE_PREFIX)
          ? marker.slice(UNEXPORTED_NOTICE_PREFIX.length)
          : "";
        if (!Number.isFinite(Date.parse(anchor))) {
          const now = Date.now();
          const recorded = [
            ...studyTimestamps(),
            ...Object.keys(state.missionLog || {}).map((day) => `${day}T00:00:00`)
          ].map((value) => Date.parse(value)).filter(Number.isFinite);
          anchor = new Date(Math.min(now, ...recorded)).toISOString();
          localStorage.setItem(STORAGE_NOTICE_ID, UNEXPORTED_NOTICE_PREFIX + anchor);
        }
        overdue = backupAgeMs(anchor) >= BACKUP_REMINDER_AGE_MS;
        if (overdue) pendingUnexportedReminder = UNEXPORTED_NOTICE_PREFIX + anchor;
      }
    } catch {
      return;
    }
    if (!firstRun && !overdue) return;
    const intro = "進捗はこの端末のブラウザに自動保存されます。";
    const reminder = overdue ? `${backupAgeLabel(exportedAt)}。` : "";
    elements.storageNoticeMessage.textContent =
      `${firstRun ? intro : ""}${reminder}「JSON保存・共有」で進捗をファイルに保管できます。`;
    elements.storageNotice.hidden = false;
  }

  function dismissStorageNotice() {
    elements.storageNotice.hidden = true;
    if (!pendingUnexportedReminder || state.saveMeta?.lastExportedAt) return;
    try {
      // A second tab may already have dismissed this reminder.
      if (localStorage.getItem(STORAGE_NOTICE_ID) === pendingUnexportedReminder) {
        localStorage.setItem(STORAGE_NOTICE_ID, UNEXPORTED_NOTICE_PREFIX + new Date().toISOString());
      }
    } catch {
      // Storage errors do not prevent closing the notice.
    }
    pendingUnexportedReminder = "";
  }

  async function requestPersistentStorage() {
    try {
      const storage = navigator.storage;
      if (typeof storage?.persist !== "function") return;
      try {
        // A browser may show a permission prompt. Try once in this tab session.
        if (sessionStorage.getItem(STORAGE_PERSIST_ATTEMPT_ID)) return;
        sessionStorage.setItem(STORAGE_PERSIST_ATTEMPT_ID, "1");
      } catch {
        // A blocked session store still allows a best-effort request.
      }
      await storage.persist();
    } catch {
      // The browser can refuse persistence. Keep the normal save path usable.
    }
  }

  function requestStorageOnFirstClick(event) {
    if (!event.isTrusted) return;
    document.removeEventListener("click", requestStorageOnFirstClick, true);
    if (!saveStoreSession.writeBlocked) void requestPersistentStorage();
  }

  async function refreshStorageEstimate() {
    if (storageEstimatePending) return;
    storageEstimatePending = true;
    try {
      const storage = navigator.storage;
      if (typeof storage?.estimate !== "function") return;
      const estimate = await storage.estimate();
      const usage = Math.max(0, Number(estimate?.usage) || 0);
      const quota = Math.max(0, Number(estimate?.quota) || 0);
      storageEstimate = quota > 0
        ? { usage, quota, ratio: usage / quota }
        : null;
    } catch {
      storageEstimate = null;
    } finally {
      storageEstimateChecked = true;
      storageEstimatePending = false;
      renderSaveProtectionStatus();
    }
  }

  function renderSaveProtectionStatus() {
    const warning = $("#questSaveWarning");
    if (warning) {
      warning.hidden = !lastSaveError;
      $("#questSaveRecovery").hidden = true;
      warning.querySelector("span").textContent = lastSaveError
        ? (saveStoreSession.writeBlocked ? "新しい保存形式を保護中です。アプリを更新してください。"
          : "保存できませんでした。空き容量や別タブを確認し、もう一度操作してください。") : "";
    }
    if (!elements.saveProtectionStatus) return;
    const previous = SAVE_STORE?.getPrevious(localStorage, STORAGE_ID);
    const canRestore = Boolean(previous);
    if (elements.saveRestorePreviousButton) {
      elements.saveRestorePreviousButton.disabled = saveStoreSession.writeBlocked || !canRestore;
    }
    for (const button of document.querySelectorAll("[data-restore-backup]")) {
      const keys = SAVE_STORE?.backupKeys(localStorage, STORAGE_ID, SAVE_STORE[button.dataset.restoreBackup]) || [];
      const picker = button.previousElementSibling;
      const select = picker.querySelector("select");
      button.hidden = !keys.length;
      button.disabled = saveStoreSession.writeBlocked;
      picker.hidden = keys.length < 2;
      select.disabled = button.disabled;
      if (select.dataset.keys === keys.join("|")) continue;
      select.dataset.keys = keys.join("|");
      select.replaceChildren(...keys.map((key, index) => {
        const date = new Date(Number(key.split("-").pop()));
        const stamp = date.toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
        let progress = "読み取り不可";
        try {
          const item = JSON.parse(localStorage.getItem(key));
          const count = [item, item.practicalDrill, item.calculationDrill].reduce((n, x) => n + (Number(x?.attempts) || 0), 0);
          progress = count + "解答";
        } catch { /* 復元時に形式を確認する。 */ }
        return new Option(`${index + 1}. ${stamp}・${progress}`, key);
      }));
    }
    const quotaText = storageEstimate
      ? `・保存領域${Math.round(storageEstimate.ratio * 100)}%`
      : "";
    elements.saveProtectionStatus.textContent = lastSaveError
      ? lastSaveError
      : saveStoreSession.writeBlocked
        ? saveStoreSession.notice
      : `自動保護：保存形式v${STATE_SCHEMA_VERSION}・` +
        `${canRestore ? "直前セーブあり" : "初回スナップショット待ち"}・` +
        `${backupAgeLabel(state.saveMeta?.lastExportedAt)}${quotaText}`;
    elements.saveProtectionStatus.classList.toggle(
      "is-warning",
      Boolean(saveStoreSession.writeBlocked || lastSaveError || (storageEstimate && storageEstimate.ratio >= 0.8))
    );
    if (!storageEstimateChecked && !storageEstimatePending) {
      void refreshStorageEstimate();
    }
  }

  function applySaveWriteProtection() {
    if (!saveStoreSession.writeBlocked) return;
    document.body.classList.add("is-save-read-only");
    document.querySelectorAll("button, input, select, textarea").forEach((control) => {
      if (control.closest("#pwaUpdateNotice")) return;
      control.disabled = true;
      control.title = "新しい保存形式を保護中です。アプリを更新して再読み込みしてください。";
    });
  }

  function restorePreviousSave(event) {
    try {
      if (!SAVE_STORE) throw new Error("直前セーブの復元機能を読み込めませんでした。");
      const suffix = SAVE_STORE[event.currentTarget.dataset.restoreBackup];
      const label = !suffix ? "直前セーブ" : suffix === SAVE_STORE.BEFORE_IMPORT_SUFFIX ? "読み込み前のセーブ" : "復元前のセーブ";
      const key = suffix && event.currentTarget.previousElementSibling.querySelector("select").value;
      if (suffix && !SAVE_STORE.backupKeys(localStorage, STORAGE_ID, suffix).includes(key)) {
        renderSaveProtectionStatus();
        throw new Error("バックアップの一覧が変わりました。選び直してください。");
      }
      const previous = suffix ? key && JSON.parse(localStorage.getItem(key)) : SAVE_STORE.getPrevious(localStorage, STORAGE_ID);
      if (!previous) throw new Error("戻せるセーブがありません。");
      if (schemaVersionOfState(previous) > STATE_SCHEMA_VERSION) throw new Error("新しい保存形式です。先にアプリを更新してください。");
      const summary = savePackageSummary({
        format: SAVE_TRANSFER.SAVE_FORMAT,
        state: previous
      });
      const confirmed = window.confirm(
        `${label}（${summary}）へ戻します。\n` +
        "現在の状態も復元前バックアップへ残します。"
      );
      if (!confirmed) {
        setSaveTransferStatus("直前セーブへの復元をキャンセルしました。");
        return;
      }
      const preservedExposure = normalizeOfficialExamExposure(state.officialExamExposure);
      const previousState = cloneStateForSync(state);
      state = normalizeState(previous);
      state.officialExamExposure = mergeOfficialExamExposureLedgers(
        preservedExposure,
        state.officialExamExposure
      );
      applyQuestionBalance();
      if (PUBLIC_STATIC_MODE && !state.daily.planIds.length) publicTodayQuest(false);
      if (!saveState({
        replace: true,
        preserveExposure: true,
        backupSuffix: SAVE_STORE.BEFORE_RESTORE_SUFFIX,
        skipPreviousRotation: false
      })) {
        state = previousState;
        applyQuestionBalance();
        throw new Error("復元後のセーブ確認に失敗しました。現在の状態は維持しています。");
      }
      if (PUBLIC_STATIC_MODE) Object.assign(todayQuest, savedDailyQuest());
      render();
      applyLearningHistory(previous._localHistory, `${label}へ復元しました: ${summary}`);
    } catch (error) {
      setSaveTransferStatus(error?.message || "直前セーブの復元に失敗しました。", true);
    }
  }

  function logStudyEvent(kind, payload = {}) {
    if (PUBLIC_STATIC_MODE) {
      setLogStatus(false, "この端末に保存");
      return;
    }
    if (REVIEW_MODE) {
      setLogStatus(false, "レビュー中・保存なし");
      return;
    }
    const event = {
      eventId: createEventId(),
      kind,
      appAt: new Date().toISOString(),
      sessionId: state.sessionId,
      step: state.step || 0,
      currentId: currentId(),
      url: window.location.href,
      payload
    };
    const pending = loadEventOutbox();
    pending.push(event);
    saveEventOutbox(pending);
    setLogStatus(logConnection.available, `送信待ち${pending.length}件`);
    void flushEventOutbox();
  }

  async function requestCodexBrief() {
    if (!elements.codexBriefButton) return;
    if (PUBLIC_STATIC_MODE) {
      elements.codexBriefButton.textContent = "公開版は端末保存";
      setLogStatus(false, "この端末に保存");
      return;
    }
    elements.codexBriefButton.disabled = true;
    elements.codexBriefButton.textContent = "診断中";
    try {
      const response = await fetch("./api/brief", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`brief api ${response.status}`);
      }
      const data = await response.json();
      const summary = data.summary || {};
      const weakCount = Array.isArray(summary.weakTopics) ? summary.weakTopics.length : 0;
      try {
        applyTodayQuest(await fetchTodayQuestFromApi());
      } catch {
        // The weakness brief is still useful when the quest endpoint is offline.
      }
      elements.codexBriefButton.textContent = summary.answers
        ? `診断+10問 ${summary.wrong}/${summary.answers}`
        : "ログなし";
      if (elements.codexBriefLink) {
        elements.codexBriefLink.hidden = false;
        elements.codexBriefLink.href = data.reportUrl || "./study-state/codex-weakness-brief.md";
      }
      if (summary.answers) {
        elements.coachTitle.textContent = weakCount ? "Codex診断を生成" : "Codex診断: 弱点少なめ";
        elements.coachText.textContent = `解答${summary.answers}問、誤答${summary.wrong}問。ブリーフを開けば、Codexが追加問題を作る材料になる。`;
      } else {
        elements.coachTitle.textContent = "Codex診断: ログなし";
        elements.coachText.textContent = "まず数問解く。誤答・選択肢・ひっかけが保存されると診断できる。";
      }
      setLogStatus(!REVIEW_MODE, REVIEW_MODE ? "レビュー中・診断のみ" : "保存中");
    } catch {
      elements.codexBriefButton.textContent = "診断不可";
      setLogStatus(false, "サーバー未接続");
    } finally {
      window.setTimeout(() => {
        elements.codexBriefButton.disabled = false;
        if (elements.codexBriefButton.textContent === "診断中") {
          elements.codexBriefButton.textContent = "Codex診断";
        }
      }, 450);
    }
  }

  function currentId() {
    if (state?.runMode === RUN_MODE_MOCK) {
      const form = mockFormById(state.mock?.formId);
      const mockIds = mockIdsForForm(form, state.mock?.examProfile || state.examProfile);
      const mockId = mockIds[Math.max(0, Number(state.mock?.position) || 0)];
      if (mockId && QUESTIONS[mockId]) return mockId;
    }
    return ORDER[state.index];
  }

  function questionPositionText(id) {
    const curriculumIndex = CURRICULUM_ORDER.indexOf(id);
    if (curriculumIndex >= 0) {
      return `${curriculumIndex + 1}/${CURRICULUM_ORDER.length}`;
    }
    const supplementalIndex = SUPPLEMENTAL_ORDER.indexOf(id);
    if (supplementalIndex >= 0) {
      const part = idToChapter.get(id)?.textbookPart;
      const partIds = SUPPLEMENTAL_ORDER.filter((candidate) =>
        idToChapter.get(candidate)?.textbookPart === part
      );
      return part
        ? `第${part}分冊補助${partIds.indexOf(id) + 1}/${partIds.length}`
        : `補助${supplementalIndex + 1}/${SUPPLEMENTAL_ORDER.length}`;
    }
    const legacyIndex = LEGACY_ORDER.indexOf(id);
    return legacyIndex >= 0 ? `旧業法${legacyIndex + 1}/${LEGACY_ORDER.length}` : "補助問題";
  }

  function currentQuestion() {
    const id = currentId();
    const question = QUESTIONS[id];
    if (!question) {
      throw new Error(`Question not found: ${id}`);
    }
    return { id, ...question, chapter: idToChapter.get(id) };
  }

  function chapterPosition(question) {
    const chapterIds = question.chapter?.ids || [question.id];
    const localIndex = Math.max(0, chapterIds.indexOf(question.id));
    const sectorStart = Math.floor(localIndex / 10) * 10;
    const sectorIds = chapterIds.slice(sectorStart, sectorStart + 10);
    return {
      chapterIds,
      localIndex,
      sectorStart,
      sectorIds,
      sectorNumber: Math.floor(localIndex / 10) + 1,
      bossId: sectorIds[sectorIds.length - 1]
    };
  }

  function enemyProfileFor(question) {
    const position = chapterPosition(question);
    const isBoss = question.id === position.bossId;
    if (isBoss) {
      return { kind: "boss", isBoss, ...BATTLE_PROFILES.boss };
    }
    const corpus = [question.text, question.tag, question.format, question.trap]
      .filter(Boolean)
      .join(" ");
    if (/広告|標識|案内所|重要事項説明|35条|説明義務/.test(corpus)) {
      return { kind: "gargoyle", isBoss, ...BATTLE_PROFILES.gargoyle };
    }
    if (/報酬|手付金等|営業保証金|保証協会|供託|還付|金額/.test(corpus)) {
      return { kind: "tortoise", isBoss, ...BATTLE_PROFILES.tortoise };
    }
    if (/登録|名簿|登載|変更の登録|変更届|免許換え|宅建士/.test(corpus)) {
      return { kind: "sphinx", isBoss, ...BATTLE_PROFILES.sphinx };
    }
    if (/期限|期間|満了|更新|経過|遅滞|日以内|月以内|年以内|週間/.test(corpus)) {
      return { kind: "clock", isBoss, ...BATTLE_PROFILES.clock };
    }
    if (/個数|いくつ|組合せ|組み合わせ/.test(corpus)) {
      return { kind: "mimic", isBoss, ...BATTLE_PROFILES.mimic };
    }
    if (stableVariant(question.id, 3) === 1) {
      return { kind: "sphinx", isBoss, ...BATTLE_PROFILES.sphinx };
    }
    return { kind: "sentinel", isBoss, ...BATTLE_PROFILES.sentinel };
  }

  function renderCampaignRoute(question) {
    if (!elements.campaignRoute) return;
    const position = chapterPosition(question);
    elements.routeSectorLabel.textContent = `${question.chapter?.label || "宅建全分野"} / 区画${position.sectorNumber}`;
    elements.campaignRoute.replaceChildren();
    position.sectorIds.forEach((id, offset) => {
      const stats = statsFor(id);
      const routeQuestion = QUESTIONS[id];
      const isCurrent = id === question.id;
      const isBoss = id === position.bossId;
      const node = document.createElement("button");
      node.type = "button";
      node.className = "route-node";
      node.classList.toggle("is-current", isCurrent);
      node.classList.toggle("is-cleared", (stats.correct || 0) > 0);
      node.classList.toggle("is-failed", (stats.wrong || 0) > 0 && !(stats.correct || 0));
      node.classList.toggle("is-weak", Boolean(state.marked[id]));
      node.classList.toggle("is-boss", isBoss);
      node.textContent = isBoss ? "B" : String(position.sectorStart + offset + 1);
      node.title = `${routeQuestion?.tag || "宅建業法"}${isBoss ? " / 区画ボス" : ""}`;
      node.setAttribute("aria-label", `${position.sectorStart + offset + 1}問目${isBoss ? " 区画ボス" : ""}${isCurrent ? " 現在地" : ""}`);
      node.disabled = isCurrent;
      if (!isCurrent) {
        node.addEventListener("click", () => goToQuestion(id));
      }
      elements.campaignRoute.append(node);
    });
  }

  function attackTierFor(streak, overdrive) {
    if (overdrive || streak >= 5) return 3;
    if (streak >= 3) return 2;
    return 1;
  }

  function stableVariant(value, modulo) {
    return [...String(value)].reduce((total, char) => total + char.charCodeAt(0), 0) % modulo;
  }

  function titleForLevel(level) {
    return PLAYER_RANKS.reduce(
      (title, rank) => level >= rank.level ? rank.title : title,
      PLAYER_RANKS[0].title
    );
  }

  function renderProgression() {
    const progression = progressionForXp(state.totalXp);
    const title = titleForLevel(progression.level);
    const days = Object.keys(state.adventureDays || {}).length;
    const nextChest = 5 - state.chestProgress;
    const projectedTier = REWARD_SYSTEM.projectedChestTier(state.chestQuality, state.chestProgress);
    elements.playerLevelText.textContent = `Lv.${progression.level} ${title}`;
    elements.playerTitleText.textContent = title;
    elements.fieldLevelText.textContent = `Lv.${progression.level}`;
    elements.xpText.textContent = `${progression.currentXp.toLocaleString("ja-JP")} / ${progression.needed.toLocaleString("ja-JP")} EXP`;
    elements.xpFill.style.width = `${progression.fill}%`;
    elements.chestText.textContent = nextChest === 1
      ? `次の撃破で${projectedTier.label}宝箱`
      : `${projectedTier.label}宝箱まで ${nextChest}体`;
    elements.chestText.dataset.tier = projectedTier.id;
    elements.adventureDaysText.textContent = `冒険${Math.max(1, days)}日目`;
    FEEL?.syncStreak(Object.keys(state.adventureDays || {}), todayKey());
    elements.battleField.dataset.armoryRank = String(state.armoryRank || 0);
    elements.chestPips.replaceChildren();
    for (let index = 0; index < 5; index += 1) {
      const pip = document.createElement("span");
      pip.className = "chest-pip";
      pip.classList.toggle("is-filled", index < state.chestProgress);
      pip.classList.toggle(`is-${projectedTier.id}`, index < state.chestProgress);
      elements.chestPips.append(pip);
    }
    renderLootCollection();
    renderArmory();
  }

  function renderLootCollection() {
    const ownedTypes = LOOT_ORDER.filter((item) => (state.loot[item.key] || 0) > 0).length;
    elements.lootSummary.textContent = `${ownedTypes}種 / 宝箱${state.chestsOpened}個`;
    elements.lootCollection.replaceChildren();
    [...LOOT_ORDER]
      .sort((left, right) => (state.loot[right.key] || 0) - (state.loot[left.key] || 0))
      .forEach((item) => {
        const count = state.loot[item.key] || 0;
        const row = document.createElement("div");
        row.className = "loot-item";
        row.classList.toggle("is-owned", count > 0);
        const marker = document.createElement("i");
        marker.style.setProperty("--loot-color", item.color);
        const name = document.createElement("span");
        name.textContent = count > 0 ? item.name : "未発見";
        const quantity = document.createElement("strong");
        quantity.textContent = count > 0 ? `x${count}` : "---";
        row.append(marker, name, quantity);
        elements.lootCollection.append(row);
      });
  }

  function renderArmory() {
    if (!elements.armoryName || !elements.armoryProgress || !elements.armoryButton) return;
    const current = REWARD_SYSTEM.ARMORY_RANKS[state.armoryRank] || REWARD_SYSTEM.ARMORY_RANKS[0];
    const next = REWARD_SYSTEM.nextArmoryRank(state.armoryRank);
    const days = Object.keys(state.adventureDays || {}).length;
    const nextDay = CONTINUITY_MILESTONES.find((day) => day > days);
    elements.armoryName.textContent = current.label;
    elements.armoryProgress.textContent = next
      ? `次 ${next.label} / ${next.cost.toLocaleString("ja-JP")}C`
      : "最終段階 COMPLETE";
    elements.armoryButton.hidden = !next;
    elements.armoryButton.disabled = !next || state.crystals < next.cost;
    elements.armoryButton.textContent = next
      ? (state.crystals >= next.cost ? `${next.cost.toLocaleString("ja-JP")}Cで鍛造` : `あと${(next.cost - state.crystals).toLocaleString("ja-JP")}C`)
      : "完成";
    if (elements.continuityText) {
      elements.continuityText.textContent = nextDay
        ? `継続 ${days}日 / 次の勲章 ${nextDay}日`
        : `継続 ${days}日 / 30日勲章達成`;
    }
  }

  function forgeNextArmoryRank() {
    const next = REWARD_SYSTEM.nextArmoryRank(state.armoryRank);
    if (!next || state.crystals < next.cost) return;
    if (!window.confirm(`${next.label}を${next.cost.toLocaleString("ja-JP")}知識Cで鍛造する？`)) return;
    state.crystals -= next.cost;
    state.crystalSpent = Math.max(0, Number(state.crystalSpent) || 0) + next.cost;
    state.armoryRank = next.rank;
    saveState();
    logStudyEvent("armory-forge", {
      rank: next.rank,
      label: next.label,
      cost: next.cost,
      crystals: state.crystals
    });
    render();
    elements.battleAnnouncement.textContent = `${next.label}完成。攻撃演出が強化された。`;
    elements.battleField.classList.add("is-forged");
    window.setTimeout(() => elements.battleField.classList.remove("is-forged"), 1000);
  }

  function isChapterEnd(index = state.index) {
    const id = ORDER[index];
    const chapter = idToChapter.get(id);
    return Boolean(chapter && chapter.ids[chapter.ids.length - 1] === id);
  }

  function statsFor(id) {
    return state.questionStats[id] || { attempts: 0, correct: 0, wrong: 0, lastStep: 0 };
  }

  function effectiveAttempts(stats) {
    return Math.max(Number(stats?.attempts) || 0, Number(stats?.centralAttempts) || 0);
  }

  function effectiveCorrectCount(stats) {
    return Math.max(Number(stats?.correct) || 0, Number(stats?.centralCorrect) || 0);
  }

  function effectiveWrongCount(stats) {
    return Math.max(Number(stats?.wrong) || 0, Number(stats?.centralWrong) || 0);
  }

  function studyScopeConfig(scopeId = state.studyScope) {
    return STUDY_SCOPES.find((scope) => scope.id === scopeId) || STUDY_SCOPES[0];
  }

  function studyScopeIdForChapter(chapter) {
    const sectionIds = chapter?.sectionIds || [chapter?.sectionId];
    if (sectionIds.includes("business")) return "business";
    if (sectionIds.includes("rights")) return "rights";
    return "law-other";
  }

  function curriculumIdsForSections(sectionIds) {
    const allowed = new Set(sectionIds);
    return CURRICULUM_ORDER.filter((id) => allowed.has(QUESTIONS[id]?.sectionId));
  }

  function textbookIdsForSections(sectionIds) {
    const allowed = new Set(sectionIds);
    return [...new Set(
      TEXTBOOK_CHAPTERS
        .filter((chapter) => chapter.sectionIds.some((id) => allowed.has(id)))
        .flatMap((chapter) => chapter.ids)
    )];
  }

  function eligibleForStudy(id, profile = state.examProfile) {
    return DAILY_COVERAGE.eligible(QUESTIONS[id], profile);
  }

  function eligiblePlan(plan, profile) {
    if (profile !== EXAM_PROFILE_FIVE_EXEMPT || !Array.isArray(plan?.planIds)) return plan;
    const planIds = plan.planIds.filter((id) => eligibleForStudy(id, profile));
    if (planIds.length === plan.planIds.length) return plan;
    return { ...plan, planIds, target: planIds.length || DAILY_TARGET,
      ...(!planIds.length ? { planMode: "coverage", planUnitId: "" } : {}) };
  }

  function scopeNewIds(scopeId = state.studyScope) {
    const scope = studyScopeConfig(scopeId);
    if (scopeId === "rights") {
      const textbookIds = textbookIdsForSections(scope.newSections);
      if (textbookIds.length) return textbookIds.filter((id) => eligibleForStudy(id));
    }
    return curriculumIdsForSections(scope.newSections).filter((id) => eligibleForStudy(id));
  }

  function scopeReviewIds(scopeId = state.studyScope) {
    const scope = studyScopeConfig(scopeId);
    const textbookIds = textbookIdsForSections(scope.reviewSections);
    const coreIds = curriculumIdsForSections(scope.reviewSections);
    return [
      ...coreIds,
      ...textbookIds.filter((id) => !coreIds.includes(id) && isContacted(id))
    ].filter((id) => eligibleForStudy(id));
  }

  function isRetained(id) {
    const stats = statsFor(id);
    if (normalizedComprehensionDayKeys(stats).length < 2) return false;
    if (!retentionSpacingSatisfied(stats)) return false;
    if (weaknessScore(id) > 0) return false;
    const lastCorrectAt = Date.parse(latestAt(stats.lastCorrectAt, stats.centralLastCorrectAt)) || 0;
    const lastWrongAt = Date.parse(latestAt(stats.lastWrongAt, stats.centralLastWrongAt)) || 0;
    if (lastWrongAt >= lastCorrectAt) return false;
    if (
      (stats.lastConfidence === "unsure" || stats.lastConfidence === "cuts") &&
      (Date.parse(stats.lastConfidenceAt || "") || 0) >= lastCorrectAt
    ) {
      return false;
    }
    return true;
  }

  function retainedCount(ids = CURRICULUM_ORDER) {
    return ids.filter(isRetained).length;
  }

  function scopeProgress(scopeId = state.studyScope) {
    const scope = studyScopeConfig(scopeId);
    const newIds = scopeNewIds(scope.id);
    const reviewIds = scopeReviewIds(scope.id);
    return {
      scope,
      ids: newIds,
      reviewIds,
      contacted: newIds.filter(isContacted).length,
      retained: retainedCount(newIds),
      total: newIds.length,
      due: spacedReviewIds(reviewIds).length
    };
  }

  function practicalQuestionsForUnit(unitId) {
    return PRACTICAL_QUESTIONS.filter((question) => question.unitId === unitId);
  }

  function foundationUnitBatchIds(chapter) {
    const chapterIds = chapter?.ids || [];
    const activeIds = state.daily?.planMode === "unit" &&
      state.daily?.planUnitId === chapter?.id
      ? (state.daily.planIds || []).filter((id) => chapterIds.includes(id))
      : [];
    if (activeIds.some((id) => !isContacted(id))) return activeIds;

    const uncontacted = chapterIds.filter((id) => !isContacted(id));
    const due = chapterIds.filter((id) =>
      isContacted(id) && !answeredToday(id) && !isRetained(id)
    );
    const candidates = uncontacted.length ? uncontacted : due.length ? due : chapterIds;
    if (candidates.length <= FOUNDATION_UNIT_BATCH_MAX) return candidates;
    const size = candidates.length % FOUNDATION_UNIT_BATCH_MAX === 1
      ? FOUNDATION_UNIT_BATCH_MAX - 1
      : FOUNDATION_UNIT_BATCH_MAX;
    return candidates.slice(0, size);
  }

  function unitLearningSnapshot(chapter) {
    const baseIds = chapter?.ids || [];
    const practicalItems = practicalQuestionsForUnit(chapter?.id);
    const baseContacted = baseIds.filter(isContacted).length;
    const baseRetained = baseIds.filter(isRetained).length;
    const practicalContacted = practicalItems.filter((question) =>
      (state.practicalDrill?.history?.[question.id]?.attempts || 0) > 0
    ).length;
    const practicalGrounded = practicalItems.filter((question) =>
      state.practicalDrill?.history?.[question.id]?.lastConfidence === "confident"
    ).length;
    const stage = baseContacted < baseIds.length
      ? "input"
      : baseRetained < baseIds.length
        ? "retention"
        : "complete";
    return {
      chapter,
      baseIds,
      baseContacted,
      baseRetained,
      practicalItems,
      practicalContacted,
      practicalGrounded,
      stage
    };
  }

  function eligibleFoundationChapters() {
    return TEXTBOOK_CHAPTERS.map(chapter => ({
      ...chapter,
      ids: chapter.ids.filter(id => DAILY_COVERAGE.eligible(QUESTIONS[id], state.examProfile))
    })).filter(chapter => chapter.ids.length > 0);
  }

  function textbookChaptersForScope(scopeId = state.studyScope) {
    const chapters = eligibleFoundationChapters();
    if (scopeId === "all") return chapters;
    return chapters.filter((chapter) =>
      studyScopeIdForChapter(chapter) === scopeId
    );
  }

  function foundationProgress() {
    const chapters = eligibleFoundationChapters();
    const ids = [...new Set(chapters.flatMap(chapter => chapter.ids))];
    const snapshots = chapters.map(unitLearningSnapshot);
    return {
      snapshots,
      totalUnits: snapshots.length,
      totalQuestions: ids.length,
      completedUnits: snapshots.filter((item) => item.baseContacted === item.baseIds.length).length,
      retainedUnits: snapshots.filter((item) => item.baseRetained === item.baseIds.length).length,
      contactedQuestions: ids.filter(isContacted).length,
      retainedQuestions: retainedCount(ids),
      practicalContacted: PRACTICAL_QUESTION_IDS.filter((id) =>
        (state.practicalDrill?.history?.[id]?.attempts || 0) > 0
      ).length,
      practicalGrounded: PRACTICAL_QUESTION_IDS.filter((id) =>
        state.practicalDrill?.history?.[id]?.lastConfidence === "confident"
      ).length
    };
  }

  function foundationCoverageComplete() {
    const chapters = eligibleFoundationChapters();
    return chapters.length > 0 &&
      chapters.every((chapter) => chapter.ids.every(isContacted));
  }

  function selectedFoundationChapter(scopeId = state.studyScope) {
    const scoped = textbookChaptersForScope(scopeId);
    const explicit = scoped.find((chapter) => chapter.id === selectedTextbookChapterId);
    if (explicit) return explicit;
    const currentChapter = idToChapter.get(currentId());
    return scoped.find((chapter) => chapter.id === currentChapter?.id) || null;
  }

  function nextFoundationScope(scopeId = state.studyScope) {
    const order = ["business", "rights", "law-other"];
    const currentIndex = order.indexOf(scopeId);
    return currentIndex >= 0 && currentIndex + 1 < order.length
      ? studyScopeConfig(order[currentIndex + 1])
      : null;
  }

  function foundationLearningRoute(scopeId = state.studyScope) {
    const chapters = textbookChaptersForScope(scopeId);
    const selected = selectedFoundationChapter(scopeId);
    const selectedSnapshot = selected ? unitLearningSnapshot(selected) : null;
    if (selectedSnapshot?.baseContacted < selectedSnapshot?.baseIds.length) {
      return { kind: "unit", snapshot: selectedSnapshot };
    }

    // 基礎一周中は同じ単元の実践4/4を通行証にしない。
    // 読後問題が終わったら次の未接触単元へ進み、実践は別メニューで混ぜる。
    const nextInput = chapters.map(unitLearningSnapshot)
      .find((item) => item.baseContacted < item.baseIds.length);
    if (nextInput) return { kind: "unit", snapshot: nextInput };

    const dueIds = spacedReviewIds(scopeReviewIds(scopeId));
    if (dueIds.length) return { kind: "review", dueIds };

    const nextScope = nextFoundationScope(scopeId);
    if (nextScope && !foundationCoverageComplete()) {
      return { kind: "scope", nextScope };
    }
    return { kind: foundationCoverageComplete() ? "official" : "review", dueIds: [] };
  }

  function hasNewerLocalAnswer(stats) {
    const localAt = Date.parse(stats?.lastAnsweredAt || "");
    if (!Number.isFinite(localAt)) return false;
    const centralAt = Date.parse(stats?.centralLastAnsweredAt || "");
    return !Number.isFinite(centralAt) || localAt > centralAt;
  }

  function latestAt(...values) {
    return values
      .filter(Boolean)
      .sort((left, right) => (Date.parse(right) || 0) - (Date.parse(left) || 0))[0] || "";
  }

  function isFirstPassMode() {
    return state.runMode === RUN_MODE_FIRST_PASS;
  }

  function chapterModeChapter() {
    if (state.runMode !== RUN_MODE_CHAPTER) return null;
    return CHAPTERS.find((chapter) => chapter.id === state.chapterModeId) || null;
  }

  function isChapterMode() {
    return Boolean(chapterModeChapter());
  }

  function activeDisplayScopeConfig() {
    const chapter = chapterModeChapter();
    return chapter
      ? studyScopeConfig(studyScopeIdForChapter(chapter))
      : studyScopeConfig();
  }

  function nextChapterModeId() {
    const chapter = chapterModeChapter();
    if (!chapter) return null;
    const localIndex = chapter.ids.indexOf(currentId());
    return localIndex >= 0 ? chapter.ids[localIndex + 1] || null : chapter.ids[0] || null;
  }

  function isMockMode() {
    return state.runMode === RUN_MODE_MOCK && Boolean(mockFormById(state.mock?.formId));
  }

  function validPauseTime(value) {
    return Number.isFinite(Date.parse(value || "")) ? String(value).slice(0, 40) : "";
  }

  function pauseTimer(session) {
    if (!session.pausedAt) session.pausedAt = session.hiddenAt || new Date().toISOString();
    session.hiddenAt = "";
    if (session === state.mock) recordMockMinutes(Date.parse(session.pausedAt));
  }

  function resumeTimer(session) {
    const pausedAt = session.pausedAt || session.hiddenAt;
    if (!pausedAt) return;
    session.pausedMs = (session.pausedMs || 0) + Math.max(0, Date.now() - Date.parse(pausedAt));
    session.hiddenAt = "";
    session.pausedAt = "";
  }

  function updateTrainingVisibility(play) {
    const session = play === "chapter" && isMockMode() && !state.mock.finalized ? state.mock
      : play === "drill" && isRestrictionExamDrill() && drillSlot(state.practicalDrill) ? state.practicalDrill : null;
    if (!session || Boolean(session.hiddenAt || session.pausedAt) === document.hidden) return;
    const previous = cloneStateForSync(state);
    if (document.hidden) {
      session.hiddenAt = new Date().toISOString();
      if (session === state.mock) recordMockMinutes(Date.now());
    } else resumeTimer(session);
    if (!saveState()) state = previous;
  }

  function trainingElapsed(session, start, end = Date.now()) {
    const pause = session.pausedAt || session.hiddenAt;
    const stop = pause ? Date.parse(pause) : end;
    return Math.max(0, stop - Date.parse(start) - (session.pausedMs || 0));
  }

  function recordMockMinutes(end) {
    const mock = state.mock;
    const elapsed = trainingElapsed(mock, mock.startedAt, end);
    const delta = elapsed - (mock.recordedMs || 0);
    if (!(delta > 0)) return;
    // Only the interval since the last pause belongs to this visit.
    let start = end - Math.min(delta, 180 * 86400000);
    while (start < end) {
      const day = localDateKey(start);
      const until = Math.min(end, Date.parse(day + "T00:00:00+09:00") + 86400000);
      mock.recordedDayMs = (mock.recordedDay === day ? mock.recordedDayMs : 0) + until - start;
      mock.recordedDay = day;
      const minutes = Math.min(600, Math.ceil(mock.recordedDayMs / 60000));
      setMissionForDate(day, { minutes: Math.max(missionForDate(day).minutes, minutes) });
      start = until;
    }
    mock.recordedMs = elapsed;
  }

  function pendingMock() {
    return Boolean(state.mock?.startedAt && !state.mock.finalized && mockFormById(state.mock.formId));
  }

  function questSessions() {
    const list = [state.practicalDrill, ...Object.values(state.practicalDrill.paused || {})]
      .filter(drillSlot).map((drill) => ({
        slot: drillSlot(drill),
        title: (isRestrictionExamDrill(drill) && "法令上の制限・8問診断") ||
          (drillSlot(drill).includes("/") && subjectSprintSessionTopic(drill)?.label) ||
          ({ taxOther: "税", reform2026: "2026法改正", vocabulary: "用語4択" })[drillSlot(drill)] ||
          activeLearningSession(drillSlot(drill)).label.replace(/^進行中の/, ""),
        count: `${drill.position + 1} / ${drill.queue.length}問`
      }));
    const calc = state.calculationDrill;
    if (["active", "retry"].includes(calc.stage)) {
      list.push({ slot: "calculation", title: "計算・金額", count: `${calc.position + 1} / ${calc.queue.length}問` });
    }
    if (pendingMock()) {
      list.push({ slot: "mock", title: "模試", count: `${state.mock.position + 1} / ${examProfileQuestionCount(state.mock.examProfile)}問` });
    }
    for (const [slot, title] of Object.entries(REVIEW_LABELS)) {
      const mark = state.questBookmarks[slot];
      if (mark) list.push({ slot, title, count: mark.answered ? "解答の確認" : "解答の続き" });
    }
    return list;
  }

  function recentQuest() {
    if (state.officialExamSession) return null;
    const mark = state.questBookmarks[state.questFocus];
    const chapter = mark && CHAPTERS.find((item) => item.id === state.questFocus);
    if (chapter) {
      return { slot: chapter.id, title: chapter.topicLabel || chapter.label, unit: true };
    }
    return questSessions().find((item) => item.slot === state.questFocus) || null;
  }

  // 単元は問題と解答だけを覚え、経験値・正答数などの集計は巻き戻さない。
  function rememberChapter(onlyChanged = false) {
    const chapter = chapterModeChapter();
    if (!chapter) return;
    if (state.finished) {
      delete state.questBookmarks[chapter.id];
      return;
    }
    const mark = state.questBookmarks[chapter.id];
    if (onlyChanged && mark?.id === currentId() && JSON.stringify([mark.answered, mark.cut]) ===
        JSON.stringify([state.answered, state.activeCutCheck])) return;
    state.questBookmarks[chapter.id] = {
      id: currentId(), answered: state.answered, cut: state.activeCutCheck, at: Date.now()
    };
  }

  // 選びかけの候補は採点せずに退避。すぐに確定・移動した場合は通常の保存に任せる。
  function draftChoice(play, text) {
    const source = state;
    const key = choiceKey(play);
    if (text) state.questChoices[key] = text;
    else delete state.questChoices[key];
    window.clearTimeout(choiceSaveTimer);
    choiceSaveTimer = window.setTimeout(() => {
      if (state === source && document.body.dataset.questPlay === play && choiceKey(play) === key) {
        saveState({ skipPreviousRotation: true });
      }
    }, 100);
  }

  function choiceKey(play) {
    const d = state.practicalDrill;
    if (play === "drill") return [drillSlot(d), d.presentationKey, d.stage, d.position, d.queue[d.position]].join("/");
    return [isMockMode() ? state.mock.startedAt : state.chapterModeId || state.questFocus, currentId()].join("/");
  }

  // 追加の復習から離れるときは元の日課に戻す。解答数や正解数は巻き戻さない。
  function reviewPlan() {
    const { planIds, planMode, planUnitId, planScope, round } = state.daily;
    return { planIds, planMode, planUnitId, planScope, round };
  }

  function openReview(source) {
    const slot = source.questFocus;
    return slot !== "pass" && Object.hasOwn(REVIEW_LABELS, slot) && source.questBookmarks[slot]?.open &&
      !source.finished && Array.isArray(source.daily?.planIds) && source.daily.planIds.length;
  }

  // 別タブで日付が変わっても、解説を読んでいるセットだけは前日分の解答を保持する。
  function carryReviewDay(source) {
    const { planIds, planMode, planUnitId, planScope, origin, date } = source.daily;
    const round = source.daily.round || {};
    if (!source.daily.round) {
      for (const id of planIds) {
        const stats = source.questionStats?.[id];
        if (stats && localDateKey(latestAt(stats.lastAnsweredAt, stats.centralLastAnsweredAt)) === date) {
          round[id] = localDateKey(latestAt(stats.lastCorrectAt, stats.centralLastCorrectAt)) === date;
        }
      }
    }
    const plan = { planIds, planMode, planUnitId, planScope, round };
    source.daily = { ...createDailyState(), ...plan, origin, target: planIds.length };
    source.dailyFinishedDate = "";
    const mark = source.questBookmarks[source.questFocus];
    if (mark) Object.assign(mark, { plan, day: source.daily.date });
  }

  function rememberReview(slot, open) {
    if (state.finished) delete state.questBookmarks[slot];
    else state.questBookmarks[slot] = {
      id: currentId(), answered: state.answered, cut: state.activeCutCheck, scope: state.studyScope,
      day: state.daily.date, open, plan: slot === "pass" ? null : reviewPlan()
    };
  }

  // 一周と日課は選んだ範囲ごとに保管。追加復習で一時的に使う範囲では切り替えない。
  function syncScopedBookmarks(source) {
    const scope = source.daily.origin?.scope || source.studyScope;
    const marks = source.questBookmarks;
    for (const slot of ["pass", "daily"]) {
      const mark = marks[slot];
      if (mark && mark.scope !== scope) {
        marks[slot + "/" + mark.scope] = { ...mark, open: false };
        delete marks[slot];
        if (source.questFocus === slot) source.questFocus = "";
      }
      const key = slot + "/" + scope;
      if (!marks[slot] && marks[key]) marks[slot] = marks[key];
      delete marks[key];
    }
  }

  function syncReviewPosition() {
    const slot = state.questFocus;
    const reviewing = Object.hasOwn(REVIEW_LABELS, slot) && !isChapterMode() && !isMockMode();
    for (const key of Object.keys(REVIEW_LABELS)) {
      if (!state.questBookmarks[key]?.open || (reviewing && key === slot)) continue;
      state.questBookmarks[key].open = false;
      if (!reviewing || slot === "pass" || slot === "daily") restoreDaily();
    }
    if (!reviewing || (state.questBookmarks[slot] && !state.questBookmarks[slot].open)) return;
    if (slot === "pass" ? isFirstPassMode() : state.daily.planIds.includes(currentId())) rememberReview(slot, true);
  }

  function originalPlan() {
    return state.daily.origin || { ...reviewPlan(), date: state.daily.date, scope: state.studyScope, finished: state.dailyFinishedDate };
  }

  function restoreDaily() {
    const original = state.daily.origin;
    if (!original) return;
    const { scope, finished, date, ...plan } = original;
    state.studyScope = STUDY_SCOPE_IDS.has(scope) ? scope : DEFAULT_STUDY_SCOPE;
    state.questCompletion = null;
    if ((date && date !== todayKey()) || !Array.isArray(plan.planIds)) {
      state.daily = normalizeDailyState({ ...state.daily, origin: null, round: null, planMode: "coverage", planIds: [], planUnitId: "" });
      state.dailyFinishedDate = "";
      Object.assign(todayQuest, publicTodayQuest(false));
      return;
    }
    state.daily = normalizeDailyState({ ...state.daily, ...plan, origin: null, round: null, target: plan.planIds.length });
    state.dailyFinishedDate = finished;
    Object.assign(todayQuest, savedDailyQuest());
  }

  function prepareQuestPause(play, page) {
    const drill = state.practicalDrill;
    const inMock = isMockMode();
    const inCalc = page === "calculationDrillPanel";
    const timed = isRestrictionExamDrill(drill) && drillSlot(drill) && !drill.pausedAt;
    if (play) {
      const draft = window.TAKKEN_ANSWER_CHECK?.pendingText();
      const key = choiceKey(play);
      if (draft) state.questChoices[key] = draft;
      else if (window.TAKKEN_ANSWER_CHECK?.edited()) delete state.questChoices[key];
    }
    if (timed) pauseTimer(drill);
    if (inMock) {
      if (!state.mock.finalized) pauseTimer(state.mock);
      if (!state.mock.finalized) state.questFocus = "mock";
      else if (state.questFocus === "mock") state.questFocus = "";
      state.runMode = "quest";
      state.chapterModeId = "";
      state.index = 0;
      state.finished = false;
      state.answered = null;
      state.activeCutCheck = null;
    } else if (play === "chapter") {
      rememberChapter();
      const slot = state.chapterModeId || (isFirstPassMode() ? "pass" :
        state.daily.origin && Object.hasOwn(REVIEW_LABELS, state.questFocus) ? state.questFocus : "daily");
      if (!state.chapterModeId) rememberReview(slot, false);
      if (!state.finished) state.questFocus = slot;
      else if (state.questFocus === slot) state.questFocus = "";
      restoreDaily();
    } else if (play === "drill") {
      state.questFocus = drillSlot(drill);
    } else if (inCalc && ["active", "retry"].includes(state.calculationDrill.stage)) {
      state.questFocus = "calculation";
    }
  }

  function showQuestRecovery(message) {
    const warning = $("#questSaveWarning");
    warning.querySelector("span").textContent = message;
    $("#questSaveRecovery").hidden = false;
    warning.hidden = false;
  }

  // 容量不足・競合時は、退避用のコピーだけを中断状態にして書き出す。
  function downloadQuestRecovery() {
    if (!lastSaveError || saveStoreSession.writeBlocked) return;
    const { questPlay, questPage } = document.body.dataset;
    const previous = state;
    const plan = { ...todayQuest };
    try {
      state = cloneStateForSync(previous);
      if (questPlay || questPage === "calculationDrillPanel") prepareQuestPause(questPlay, questPage);
      downloadSaveBackupAsset(createSaveBackupAsset());
      showQuestRecovery("JSONのダウンロードを開始しました。端末には自動保存されていません。");
    } catch (error) {
      showQuestRecovery("JSONを作成できませんでした。" + error.message);
    } finally {
      state = previous;
      Object.assign(todayQuest, plan);
    }
  }

  function pauseQuest(play, page, temporary = false) {
    const inMock = isMockMode();
    // 別タブで開いただけなら、進行中の計時を止めない。
    if (!play && page !== "calculationDrillPanel" && !(inMock && state.mock.finalized)) return true;
    const previous = cloneStateForSync(state);
    prepareQuestPause(play, page);
    if (!temporary && !saveState()) {
      state = previous;
      if (previous.daily.origin) Object.assign(todayQuest, savedDailyQuest());
      if (!saveStoreSession.writeBlocked) {
        showQuestRecovery("保存できません。もう一度戻るか、JSONで進捗を残せます。一時中断中にタブを閉じると未保存分が消えます。");
      }
      return false;
    }
    if (previous.daily.origin && play === "chapter") render();
    if (play === "chapter" && isAdvancing) {
      window.clearTimeout(advanceTimer);
      elements.battleField.classList.remove("is-marching");
      setAdvanceBusy(false);
    }
    if (inMock) {
      setFirstPassUrl(false);
      render();
    }
    return true;
  }

  function resumeQuest(slot) {
    if (state.officialExamSession) return resumeActiveLearningSession();
    if (Object.hasOwn(REVIEW_LABELS, slot)) return resumeReview(slot);
    if (slot === "mock" && pendingMock()) return startMock(state.mock.formId);
    if (slot === "calculation") return openCalculationDrill();
    const index = CHAPTERS.findIndex((chapter) => chapter.id === slot && state.questBookmarks[slot]);
    if (index >= 0) {
      if (selectChapter(index, { fromPath: true }) !== false) window.TAKKEN_QUEST_HOME?.showChapter();
      return;
    }
    return resumeActiveLearningSession(slot);
  }

  function resumeReview(slot) {
    const mark = state.questBookmarks[slot];
    if (!mark || !document.body.dataset.questView || isMockMode() || state.officialExamSession) return false;
    const previous = cloneStateForSync(state);
    rememberChapter();
    state.questFocus = slot;
    state.runMode = slot === "pass" ? RUN_MODE_FIRST_PASS : "quest";
    const origin = slot === "daily" ? null : originalPlan();
    state.studyScope = mark.scope;
    if (mark.plan?.planIds?.length) {
      const { planIds, planMode, planUnitId, round } = mark.plan;
      state.daily = normalizeDailyState({
        ...state.daily, planIds, planMode, planUnitId, planScope: mark.scope, round, origin,
        target: planIds.length, planVersion: STUDY_PLAN_VERSION
      });
      state.dailyFinishedDate = "";
    }
    state.chapterModeId = "";
    state.index = ORDER.indexOf(mark.id);
    state.answered = mark.answered;
    state.activeCutCheck = mark.cut;
    state.finished = false;
    state.questCompletion = null;
    delete state.questBookmarks[slot];
    if (!saveState()) {
      state = previous;
      return true;
    }
    if (mark.plan?.planIds?.length) Object.assign(todayQuest, savedDailyQuest());
    setFirstPassUrl(slot === "pass");
    render();
    window.TAKKEN_QUEST_HOME.showChapter();
    return true;
  }

  function sprintSlot(scope, topic) {
    return ["restrictions", "other", "taxOther"].includes(scope) && topic
      ? `${scope}/${topic.id}` : scope;
  }

  function drillSlot(drill) {
    if (!["active", "retry"].includes(drill?.stage)) return "";
    if (drill.bankId === SUBJECT_SPRINT_BANK_ID) return sprintSlot(drill.scope, subjectSprintSessionTopic(drill));
    return [BUSINESS_FULLSCORE_BANK_ID, GUARANTEE_SPECIAL_BANK_ID].includes(drill.bankId) ? "business" : drill.bankId;
  }

  // 出題順・採点・再戦位置だけ分ける。履歴と累計は全分野で共有する。
  function drillSession({ paused, history, attempts, correctAttempts, sessionsCompleted, restrictionExamResult,
    knockPreset, knockPreference, vocabularyPreset, reformPreset, ...session }) {
    return session;
  }

  function drillFor(slot) {
    const drill = state.practicalDrill;
    return !slot || drillSlot(drill) === slot ? drill : drill.paused?.[slot];
  }

  function switchDrill(slot) {
    const drill = state.practicalDrill;
    const current = drillSlot(drill);
    const paused = { ...drill.paused };
    if (current) {
      paused[current] = drillSession(drill);
      if (isRestrictionExamDrill(drill)) pauseTimer(paused[current]);
    }
    delete paused[slot];
    state.questFocus = slot;
    const next = { ...drill, pausedAt: "", hiddenAt: "", pausedMs: 0, ...drill.paused?.[slot], paused };
    resumeTimer(next);
    return next;
  }

  function activeLearningSession(slot) {
    if (state.officialExamSession) {
      return {
        kind: "official",
        label: `計測中の公式${examProfileSummary(state.officialExamSession.examProfile || state.examProfile)}`
      };
    }
    if (isMockMode() && !state.mock?.finalized) {
      return { kind: "mock", label: `進行中の${examProfileSummary(state.mock?.examProfile || state.examProfile)}模試` };
    }
    const drill = drillFor(slot);
    if (drillSlot(drill)) {
      return {
        kind: "practical",
        bankId: drill.bankId,
        label: drill.bankId === BUSINESS_FULLSCORE_BANK_ID
          ? drill.planMode === "knock"
            ? "進行中の業法ノック"
            : "進行中の満点変形セット"
          : drill.bankId === GUARANTEE_SPECIAL_BANK_ID
            ? "進行中の保証協会特訓"
          : drill.bankId === SUBJECT_SPRINT_BANK_ID
            ? "進行中の" + (subjectSprintSessionTopic(drill)?.label || practicalScopeLabel(drill.scope))
          : drill.bankId === VOCABULARY_BANK_ID
            ? "進行中の語彙4択"
          : drill.bankId === REFORM_2026_BANK_ID
            ? "進行中の2026法改正ノック"
          : "進行中の実践セット"
      };
    }
    return null;
  }

  function isLegacyBusinessSession(drill = state.practicalDrill) {
    return drill?.bankId === BUSINESS_FULLSCORE_BANK_ID &&
      Array.isArray(drill.sessionIds) && drill.sessionIds.length > 0 &&
      drill.sessionIds.every((id) => !isHardBusinessQuestionId(id));
  }

  function activeResumeLabel(active = activeLearningSession()) {
    if (active?.bankId === GUARANTEE_SPECIAL_BANK_ID) {
      return "保証協会特訓を保存位置から再開";
    }
    return `${active?.label || "進行中のセット"}を再開`;
  }

  function resumeActiveLearningSession(slot) {
    const active = activeLearningSession(slot);
    if (!active) return false;
    if (active.kind === "practical") {
      const target = slot || drillSlot(state.practicalDrill);
      const previous = cloneStateForSync(state);
      if (target !== drillSlot(state.practicalDrill)) state.practicalDrill = switchDrill(target);
      else resumeTimer(state.practicalDrill);
      state.questFocus = target;
      if (!saveState()) {
        state = previous;
        setTodayCommandStatus("分野の切り替えを保存できませんでした。", true);
        return true;
      }
      renderBusinessMastery();
      renderPassPlan();
    }
    setTodayCommandStatus(`${active.label}を保存状態から再開します。終了後に次のセットへ進めます。`);
    if (active.kind === "official") {
      if (elements.passPlanPanel) elements.passPlanPanel.open = true;
      renderPassPlan();
      window.requestAnimationFrame(() =>
        elements.officialExamSessionForm?.scrollIntoView({ block: "start", behavior: "smooth" })
      );
    } else if (active.kind === "mock") {
      render();
      window.requestAnimationFrame(() =>
        elements.quizCard?.scrollIntoView({ block: "start", behavior: "smooth" })
      );
    } else {
      if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = true;
      renderPracticalDrill();
      focusCurrentPracticalContext({ force: true });
    }
    return true;
  }

  // Navigation alone never changes the saved set.
  function focusStudyNavigationTarget(target, { focusSelector = "" } = {}) {
    if (!target) return;
    // Open every enclosing details, including the official ledger.
    const focusTarget = focusSelector
      ? target.querySelector(focusSelector)
      : target instanceof HTMLDetailsElement
        ? target.querySelector(":scope > summary") || target
        : target;
    const destination = focusTarget || target;
    let ancestor = destination;
    while (ancestor && ancestor !== document.body) {
      if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
      ancestor = ancestor.parentElement;
    }
    if (destination) {
      if (!destination.matches("button, a, input, select, summary, [tabindex]")) {
        destination.tabIndex = -1;
      }
      destination.focus({ preventScroll: true });
    }
    window.requestAnimationFrame(() => {
      destination.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }

  function setStudyNavigationStatus(text) {
    if (elements.studyModeNavStatus) elements.studyModeNavStatus.textContent = text;
  }

  function navigateStudyMode(destination) {
    const active = activeLearningSession();
    if (destination === "today") {
      if (active) {
        resumeActiveLearningSession();
        setStudyNavigationStatus(`${activeResumeLabel(active)}。問題の位置と解答は変えていません。`);
        return;
      }
      focusStudyNavigationTarget(elements.todayCommandPanel, { focusSelector: elements.todaySpacedReviewButton?.hidden === false
        ? "#todaySpacedReviewButton" : "#todayCommandStartButton" });
      setStudyNavigationStatus("今日の指示を開きました。開始するには、ここで問題へのボタンを押します。");
      return;
    }
    const routes = {
      subjects: { target: elements.subjectNavigator, label: "科目別メニュー" },
      business: { target: elements.businessMasteryPanel, focusSelector: "#businessKnockMode", label: "宅建業法の高難度ノック設定" },
      restrictions: { target: elements.restrictionMasteryPanel, focusSelector: "#restrictionExamStart", label: "法令上の制限の診断とノック" },
      rights: { target: elements.rightsMasteryPanel, focusSelector: "#rightsMasteryTwenty", label: "権利関係の根拠ノック設定" },
      vocabulary: { target: elements.vocabularyPanel, focusSelector: "#vocabularyStart", label: "語彙4択設定" },
      reform: { target: elements.reformPanel, focusSelector: "#reformStart", label: "2026法改正ノック設定" },
      tax: { target: elements.passPlanPanel, focusSelector: "#taxAuthoredTen", label: "税の新作10問の開始設定" },
      other: { target: elements.passPlanPanel, focusSelector: '[data-subject-sprint="other"]', label: "その他12問の開始設定" },
      all: { target: elements.themeDrawer, focusSelector: "#studyScopeSelect", label: "全科目の日課範囲メニュー" },
      calculation: { target: elements.calculationDrillPanel, focusSelector: "#calculationDrillResetButton", label: "計算・金額35問の開始設定" },
      review: { target: elements.questCard, focusSelector: "#weakQuestButton", label: "通常問題の期限復習・弱点狩り" },
      exam: { target: elements.passPlanPanel, focusSelector: "#officialExamStartButton", label: "本番形式・公式過去問の計測開始設定" },
      progress: { target: elements.progressDrawer, label: "学習記録" },
      settings: { target: elements.publicModeNote, label: "保存と設定" }
    };
    const route = routes[destination];
    if (!route?.target) return;
    focusStudyNavigationTarget(route.target, { focusSelector: route.focusSelector });
    setStudyNavigationStatus(`${route.label}を開きました。ここではまだ問題を開始していません。`);
  }

  function renderStudyModeNavigation() {
    if (!elements.studyModeNav) return;
    const active = activeLearningSession();
    const todayButton = elements.studyModeNav.querySelector('[data-study-nav="today"]');
    if (!todayButton) return;
    todayButton.textContent = active ? "途中を再開" : "今日の指示";
    todayButton.setAttribute("aria-label", active ? activeResumeLabel(active) : "今日の指示を開く");
    todayButton.title = active ? `${active.label}を保存位置から再開` : "今日の指示を開く";
  }

  function currentMockForm() {
    return isMockMode() ? mockFormById(state.mock.formId) : null;
  }

  function mockFormShortLabel(form = currentMockForm()) {
    if (!form) return "模試";
    if (form.authoredCase) return form.shortLabel;
    const suffix = String(form.id || "").split("-").at(-1)?.toUpperCase() || "";
    if (!form.reiwaOriginal) return `旧フォーム${suffix}`;
    return `複合練習${suffix}`;
  }

  function mockQuestionIds() {
    return mockIdsForForm(currentMockForm(), state.mock?.examProfile || state.examProfile);
  }

  function mockAnsweredCount() {
    return Math.min(mockQuestionIds().length, state.mock?.results?.length || 0);
  }

  function mockElapsedMs() {
    if (state.mock?.finalized) return Math.max(0, Number(state.mock.elapsedMs) || 0);
    const startedAt = Date.parse(state.mock?.startedAt || "");
    return Number.isFinite(startedAt) ? trainingElapsed(state.mock, state.mock.startedAt) : 0;
  }

  function formatElapsed(ms) {
    const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
      : `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function mockTimeText() {
    const durationMs = examProfileDurationMinutes(state.mock?.examProfile || state.examProfile) * 60 * 1000;
    const delta = durationMs - mockElapsedMs();
    return delta >= 0
      ? formatTimer(delta)
      : `超過 +${formatElapsed(Math.abs(delta))}`;
  }

  function mockSectionScores(results = state.mock?.results || []) {
    return Object.fromEntries((EXAM_BLUEPRINT?.sections || []).map((section) => {
      const sectionResults = results.filter((result) => result.sectionId === section.id);
      return [
        section.id,
        {
          label: section.label,
          correct: sectionResults.filter((result) => result.correct).length,
          total: section.examQuestions
        }
      ];
    }));
  }

  function mockStrategyRows(sectionScores = mockSectionScores()) {
    const scoreFor = (sectionId) => Math.max(0, Number(sectionScores?.[sectionId]?.correct) || 0);
    return [
      {
        id: "rights",
        label: "権利関係",
        correct: scoreFor("rights"),
        total: 14,
        target: STUDY_TARGETS.rights
      },
      {
        id: "restrictions",
        label: "法令上の制限",
        correct: scoreFor("restrictions"),
        total: 8,
        target: STUDY_TARGETS.restrictions
      },
      {
        id: "business",
        label: "宅建業法",
        correct: scoreFor("business"),
        total: 20,
        target: STUDY_TARGETS.business
      },
      {
        id: "tax",
        label: "税・価格",
        correct: scoreFor("tax"),
        total: 3,
        target: STUDY_TARGETS.tax
      },
      {
        id: "other",
        label: "その他",
        correct: scoreFor("other"),
        total: 5,
        target: STUDY_TARGETS.other
      }
    ].filter((row) =>
      normalizeExamProfile(state.mock?.examProfile || state.examProfile) !== EXAM_PROFILE_FIVE_EXEMPT ||
      row.id !== "other"
    ).map((row) => ({
      ...row,
      deficit: Math.max(0, row.target - row.correct)
    }));
  }

  function mockPriorityRow(sectionScores) {
    return mockStrategyRows(sectionScores)
      .filter((row) => row.deficit > 0)
      .sort((left, right) =>
        right.deficit - left.deficit ||
        right.target - left.target ||
        left.label.localeCompare(right.label, "ja")
      )[0] || null;
  }

  function latestMockAttempt() {
    return [...(state.mockHistory || [])]
      .filter((item) => {
        const form = mockFormById(item.formId);
        return form?.authoredCase && item.examProfile === state.examProfile;
      })
      .sort((left, right) =>
        (Date.parse(right.completedAt) || 0) - (Date.parse(left.completedAt) || 0)
      )[0] || null;
  }

  function latestOfficialExam() {
    return officialReadinessStats().qualifying.at(-1) || null;
  }

  function daysBetween(left, right) {
    const leftTime = Date.parse(left);
    const rightTime = Date.parse(right);
    if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) return -1;
    return Math.floor((rightTime - leftTime) / 86400000);
  }

  function officialAttemptQualifies(item, history = state.officialExamHistory || []) {
    const questionCount = officialExamQuestionCountFor(item);
    const durationMinutes = officialExamDurationFor(item);
    const evidenceVersion = Number(item?.evidenceVersion) || 0;
    const evidenceBasisValid = evidenceVersion >= OFFICIAL_EXAM_EVIDENCE_VERSION
      ? item?.scoringBasis === OFFICIAL_HISTORICAL_SCORING_BASIS
      : evidenceVersion >= OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION &&
        item?.lawChecked === true && item?.lawBaseline === CURRENT_LAW_BASELINE;
    if (
      !officialExamDefinition(item?.examId) ||
      item?.legacySessionAmbiguous ||
      item?.sourceMode !== "timed-answer-sheet" ||
      !item?.timed120 ||
      !evidenceBasisValid ||
      Number(item?.elapsedMinutes) > durationMinutes ||
      !officialExamAnswerObjectValid(item?.examId, item?.answers, true, questionCount)
    ) {
      return false;
    }
    if (item.attemptType !== "retest") {
      return item.attemptType === "initial" && item.appUnseenAtStart === true;
    }
    const initial = history
      .filter((candidate) =>
        candidate.examId === item.examId &&
        candidate.attemptType === "initial" &&
        candidate.appUnseenAtStart === true &&
        candidate.sourceMode === "timed-answer-sheet" &&
        Number(candidate.evidenceVersion) >= OFFICIAL_EXAM_LEGACY_EVIDENCE_VERSION &&
        candidate.timed120 &&
        officialExamAnswerObjectValid(
          candidate.examId,
          candidate.answers,
          true,
          officialExamQuestionCountFor(candidate)
        ) &&
        Date.parse(candidate.completedAt) < Date.parse(item.completedAt)
      )
      .sort((left, right) =>
        (Date.parse(right.completedAt) || 0) - (Date.parse(left.completedAt) || 0)
      )[0];
    return Boolean(
      initial &&
      daysBetween(initial.completedAt, item.completedAt) >= OFFICIAL_RETEST_WAIT_DAYS
    );
  }

  function officialReadinessStats() {
    const history = [...(state.officialExamHistory || [])]
      .sort((left, right) =>
        (Date.parse(left.completedAt) || 0) - (Date.parse(right.completedAt) || 0)
      );
    const qualifying = history.filter((item) =>
      officialAttemptQualifies(item, history)
    );
    const initial = qualifying.filter((item) => item.attemptType === "initial");
    const retests = qualifying.filter((item) => item.attemptType === "retest");
    // Transfer evidence must remain first-seen performance. Retests measure
    // retention and must not replace a weak or missing unseen exam score.
    const latestThree = initial.slice(-3);
    const distinctExamCount = new Set(latestThree.map((item) => item.examId)).size;
    const distinctDayCount = new Set(latestThree.map((item) =>
      String(item.startedDayKey || localDateKey(item.completedAt) || "")
    )).size;
    const transferableSet = latestThree.length === 3 && distinctExamCount === 3 && distinctDayCount === 3;
    const equivalentScores = latestThree.map((item) =>
      (Number(item.score) * 50) / officialExamQuestionCountFor(item)
    );
    const mean = equivalentScores.length
      ? equivalentScores.reduce((sum, score) => sum + score, 0) / equivalentScores.length
      : 0;
    const minimum = equivalentScores.length
      ? Math.min(...equivalentScores)
      : 0;
    const transferAssessment = PASS_READINESS?.assessOfficialTransfer?.({
      initialCount: initial.length,
      latestThreeInitial: latestThree.map((item, index) => ({
        examId: item.examId,
        dayKey: String(item.startedDayKey || localDateKey(item.completedAt) || ""),
        score50: equivalentScores[index]
      }))
    }, todayKey());
    const stability = transferAssessment?.label || "判定機能を読み込めないため未確認";
    return {
      history,
      qualifying,
      initial,
      retests,
      latestThree,
      distinctExamCount,
      distinctDayCount,
      transferableSet,
      mean,
      minimum,
      stability
    };
  }

  function officialInitialAttempt(examId) {
    return [...(state.officialExamHistory || [])]
      .filter((item) =>
        item.examId === examId &&
        item.attemptType === "initial" &&
        officialAttemptQualifies(item)
      )
      .sort((left, right) =>
        (Date.parse(right.completedAt) || 0) - (Date.parse(left.completedAt) || 0)
      )[0] || null;
  }

  function officialRetestEligibility(examId, at = new Date()) {
    const initial = officialInitialAttempt(examId);
    if (!initial) return { eligible: false, reason: "初見測定が未完了", initial: null };
    const existing = (state.officialExamHistory || []).some((item) =>
      item.examId === examId &&
      item.attemptType === "retest" &&
      item.sourceMode === "timed-answer-sheet"
    );
    if (existing) return { eligible: false, reason: "再試験済み", initial };
    const elapsedDays = daysBetween(initial.completedAt, at.toISOString());
    if (elapsedDays < OFFICIAL_RETEST_WAIT_DAYS) {
      return {
        eligible: false,
        reason: `あと${OFFICIAL_RETEST_WAIT_DAYS - Math.max(0, elapsedDays)}日`,
        initial
      };
    }
    return { eligible: true, reason: "再試験可", initial };
  }

  function missionForDate(date = todayKey()) {
    return normalizeMissionEntry(state.missionLog?.[date]);
  }

  function setMissionForDate(date, mission) {
    const current = missionForDate(date);
    state.missionLog = {
      ...(state.missionLog || {}),
      [date]: normalizeMissionEntry({
        ...current,
        ...mission
      })
    };
  }

  function pendingOfficialReview() {
    return Object.entries(state.missionLog || {})
      .map(([date, mission]) => ({
        date,
        mission: normalizeMissionEntry(mission)
      }))
      .filter(({ mission }) =>
        mission.officialQuestions &&
        !mission.reviewed
      )
      .sort((left, right) => left.date.localeCompare(right.date))[0] || null;
  }

  function monthDayLabel(dateKey) {
    const [, month, day] = dateKey.split("-").map(Number);
    return `${month}/${day}`;
  }

  function daysUntil(dateKey, fromDayKey = todayKey()) {
    const ordinal = (key) => {
      const [year, month, day] = String(key || "").split("-").map(Number);
      return [year, month, day].every(Number.isFinite)
        ? Math.trunc(Date.UTC(year, month - 1, day) / 86400000)
        : NaN;
    };
    const target = ordinal(dateKey);
    const current = ordinal(fromDayKey);
    return Number.isFinite(target) && Number.isFinite(current) ? target - current : 0;
  }

  function passPhaseFor(date = todayKey()) {
    const inFinalWeek = daysUntil(EXAM_DATE, date) <= 7;
    if (!foundationCoverageComplete()) {
      if (inFinalWeek) {
        return {
          id: "foundation-final",
          title: "最終7日・得点を固定",
          text: "新規の全範囲一周は止める。公式50問の誤答、業法18点と法令6点の得点源、2026改正・統計、受験準備だけに絞る。"
        };
      }
      if (date >= EXAM_PLAN.repairStartDayKey) {
        return {
          id: "foundation-repair",
          title: "本試験測定と弱点補修",
          text: `RETIO公式${examProfileSummary()}を週2回まで本番時間で測り、誤答した得点源だけを24時間以内に回収する。未接触は業法・法令の頻出へ限定する。`
        };
      }
      if (date > FIRST_PASS_DEADLINE) {
        return {
          id: "foundation-catchup",
          title: "一周遅れを7日で回収",
          text: `業法20問は毎日維持し、税その他→法令→権利の未接触を7日で潰す。今週中にRETIO公式${examProfileSummary()}を本番時間で1回測り、科目別目標に届かない論点へ戻す。`
        };
      }
      return {
        id: "foundation",
        title: `${FIRST_PASS_DEADLINE_LABEL}まで高速一周`,
        text: `業法20問は維持し、税その他→法令→権利の順で未接触単元を潰す。事例実戦${examProfileSummary()}は弱点診断に使い、RETIO公式未見は保全する。`
      };
    }
    if (date <= FIRST_PASS_DEADLINE) {
      return {
        id: "august",
        title: "一周後の得点補強",
        text: "非業法80素材の章別補強と既存実践で、科目別18・9・7・2・4の不足点を回収する。"
      };
    }
    if (date < EXAM_PLAN.repairStartDayKey) {
      return {
        id: "september",
        title: "本試験演習",
        text: "本試験の測定は未見の公式過去問で行い、別3試験回・別3日で得点を確認する。事例実戦と複合練習は弱点診断用で、合格の証拠には算入しない。"
      };
    }
    if (!inFinalWeek) {
      return {
        id: "october",
        title: "弱点補修",
        text: "公式過去問の誤答、法改正、統計へ限定し、新しい教材と機能追加を止める。"
      };
    }
    return {
      id: "final",
      title: "最終固定",
      text: `40点の再現、受験票・会場・睡眠を固定し、${EXAM_DATE_LABEL}の本試験に備える。`
    };
  }

  function setOfficialExamStatus(message, isError = false) {
    if (!elements.officialExamStatus) return;
    elements.officialExamStatus.textContent = message;
    elements.officialExamStatus.classList.toggle("is-error", isError);
  }

  function renderOfficialExamYearOptions() {
    const attemptType = state.officialExamSession?.attemptType ||
      (elements.officialExamAttemptType?.value === "retest" ? "retest" : "initial");
    const previousSelection = state.officialExamSession?.examId ||
      elements.officialExamId?.value ||
      "";
    const readiness = officialReadinessStats();
    const touched = officialDrillExamIdsTouched();

    if (elements.officialExamAttemptType) {
      elements.officialExamAttemptType.value = attemptType;
      elements.officialExamAttemptType.disabled = Boolean(state.officialExamSession);
    }
    if (elements.officialExamId) {
      elements.officialExamId.replaceChildren();
      OFFICIAL_EXAMS.forEach((exam) => {
        const option = document.createElement("option");
        option.value = exam.id;
        let reason = "";
        if (attemptType === "initial") {
          const exposed = Boolean(state.officialExamExposure?.[exam.id]);
          const needsFullScoreEvidence = !businessOfficialProof().ready;
          reason = exposed
            ? "公式問題へ接触済み"
            : touched.has(exam.id)
              ? "公式20問で接触済み"
              : readiness.initial.length >= OFFICIAL_INITIAL_TARGET && !needsFullScoreEvidence
                ? "初見目標達成済み"
                : "";
        } else {
          const eligibility = officialRetestEligibility(exam.id);
          reason = readiness.retests.length >= OFFICIAL_RETEST_TARGET
            ? "再試験目標達成済み"
            : eligibility.eligible
              ? ""
              : eligibility.reason;
        }
        option.disabled = Boolean(reason) && !state.officialExamSession;
        option.textContent = reason ? `${exam.label}・${reason}` : exam.label;
        elements.officialExamId.append(option);
      });
      const preferred = [...elements.officialExamId.options].find((option) =>
        option.value === previousSelection &&
        (!option.disabled || Boolean(state.officialExamSession))
      );
      const next = preferred ||
        [...elements.officialExamId.options].find((option) => !option.disabled);
      if (next) elements.officialExamId.value = next.value;
      elements.officialExamId.disabled = Boolean(state.officialExamSession);
    }

    if (elements.officialExamYear) {
      const manualSelection = elements.officialExamYear.value;
      elements.officialExamYear.replaceChildren();
      OFFICIAL_EXAMS.forEach((exam) => {
        const option = document.createElement("option");
        option.value = exam.id;
        option.textContent = exam.label;
        elements.officialExamYear.append(option);
      });
      if (officialExamDefinition(manualSelection)) {
        elements.officialExamYear.value = manualSelection;
      }
    }

    const selectedExam = officialExamDefinition(
      state.officialExamSession?.examId || elements.officialExamId?.value
    );
    if (elements.officialLawNotice) {
      const baseline = OFFICIAL_LAW_BASELINE?.getExamBaseline?.(selectedExam?.id);
      const changedQuestions = Array.isArray(baseline?.reviewedBusinessQuestionNumbers)
        ? baseline.reviewedBusinessQuestionNumbers
        : [];
      elements.officialLawNotice.textContent = changedQuestions.length
        ? `当時法の公式キーで採点します。${selectedExam.label}は現行法差分を問${changedQuestions.join("・問")}で確認済みです。押印廃止・電子書面化は現行法変形問題で別に定着判定します。`
        : "当時法の公式キーで採点します。この試験回の業法20問は現行法への全問照合を完了していないため、現行法得点には換算しません。";
    }
    if (elements.officialExamQuestionLink) {
      const canOpen = Boolean(state.officialExamSession && selectedExam?.questionUrl);
      if (canOpen) {
        elements.officialExamQuestionLink.href = selectedExam.questionUrl;
        elements.officialExamQuestionLink.target = "_blank";
        elements.officialExamQuestionLink.rel = "noopener noreferrer";
      } else {
        elements.officialExamQuestionLink.removeAttribute("href");
        elements.officialExamQuestionLink.removeAttribute("target");
      }
      elements.officialExamQuestionLink.setAttribute("aria-disabled", String(!canOpen));
      elements.officialExamQuestionLink.classList.toggle("is-disabled", !canOpen);
      elements.officialExamQuestionLink.textContent = canOpen
        ? "公式問題PDFを開く（巻末に解答）"
        : "計測開始後にPDFを開く";
    }
    if (elements.officialExamStartButton) {
      const profile = normalizeExamProfile(state.officialExamSession?.examProfile || state.examProfile);
      const questionCount = examProfileQuestionCount(profile);
      const durationMinutes = examProfileDurationMinutes(profile);
      const selectedOption = elements.officialExamId?.selectedOptions?.[0];
      elements.officialExamStartButton.disabled =
        Boolean(state.officialExamSession) ||
        !selectedExam ||
        Boolean(selectedOption?.disabled);
      elements.officialExamStartButton.textContent = state.officialExamSession
        ? "計測中"
        : attemptType === "retest"
          ? `${questionCount}問・${durationMinutes}分の再試験を開始`
          : `${questionCount}問・${durationMinutes}分の初見測定を開始`;
    }
  }

  function renderOfficialExamHistory() {
    if (!elements.officialExamHistory) return;
    elements.officialExamHistory.replaceChildren();
    const history = [...(state.officialExamHistory || [])]
      .sort((left, right) =>
        (Date.parse(right.completedAt) || 0) - (Date.parse(left.completedAt) || 0)
      );
    if (!history.length) {
      const empty = document.createElement("p");
      empty.className = "official-history-empty";
      empty.textContent = "まだ記録なし。受験プロフィールに応じた未接触試験回を開始します。";
      elements.officialExamHistory.append(empty);
      return;
    }
    history.forEach((item) => {
      const row = document.createElement("article");
      row.className = "official-history-row";
      row.classList.toggle("is-safe", item.score >= STUDY_TARGETS.safe);
      row.classList.toggle(
        "is-target",
        item.score >= STUDY_TARGETS.total && item.score < STUDY_TARGETS.safe
      );
      const heading = document.createElement("div");
      const label = document.createElement("span");
      const definition = officialExamDefinition(item.examId);
      label.textContent = definition?.label ||
        `${item.year}年度（試験回不明の旧記録）`;
      const score = document.createElement("strong");
      const questionCount = officialExamQuestionCountFor(item);
      const durationMinutes = officialExamDurationFor(item);
      score.textContent = `${item.score} / ${questionCount}`;
      const time = document.createElement("small");
      time.textContent =
        `${item.attemptType === "retest" ? "再試験" : "初見"}・${item.elapsedMinutes}/${durationMinutes}分`;
      heading.append(label, score, time);

      const sections = document.createElement("p");
      sections.textContent =
        `権利 ${item.rights}/14・法令 ${item.restrictions}/8・業法 ${item.business}/20・税他 ${item.taxOther}/${item.examProfile === EXAM_PROFILE_FIVE_EXEMPT ? 3 : 8}`;
      const evidence = document.createElement("p");
      evidence.className = "official-history-evidence";
      evidence.textContent = officialAttemptQualifies(item)
        ? `当時法の安定度へ算入・${durationMinutes}分以内・現行法${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS}問は別ゲート`
        : item.legacySessionAmbiguous
          ? "参考記録・10月／12月の試験回が不明"
          : item.sourceMode === "self-report"
            ? "参考記録・自己申告"
            : "参考記録・測定条件未達";
      row.append(heading, sections, evidence);
      const wrongNumbers = definition && item.sourceMode === "timed-answer-sheet" &&
        officialExamAnswerObjectValid(item.examId, item.answers, true, questionCount)
        ? definition.answers.slice(0, questionCount)
          .map((unused, index) => index + 1)
          .filter((number) => !OFFICIAL_EXAM_DATA.acceptedAnswer(
            definition.answers[number - 1],
            Number(item.answers?.[number])
          ))
        : [];
      const mappedPlans = wrongNumbers
        .map((number) => OFFICIAL_TOPIC_MAP?.repairPlan?.(item.examId, number))
        .filter(Boolean);
      if (mappedPlans.length) {
        const repairs = document.createElement("details");
        repairs.className = "official-repair-plans";
        const summary = document.createElement("summary");
        summary.textContent = `誤答${wrongNumbers.length}問の補修ルート`;
        const caution = document.createElement("p");
        caution.textContent = mappedPlans[0].caution;
        const list = document.createElement("ul");
        mappedPlans.forEach((plan) => {
          const li = document.createElement("li");
          const label = document.createElement("span");
          label.textContent = `問${plan.record.questionNo}・${plan.primary.label}`;
          const button = document.createElement("button");
          button.type = "button";
          button.className = "official-repair-button";
          button.textContent = "現行法の補強へ";
          button.addEventListener("click", () => {
            if (plan.primary.route === "business-knock") {
              if (resumeActiveLearningSession("business")) return;
              const preset = { ...normalBusinessKnockPreset(), mode: "weak-due" };
              if (!businessKnockPlan(preset)?.ids.length) {
                setOfficialExamStatus("業法の復習対象がないため、全範囲から出題します。");
                preset.mode = "all-random";
              }
              startBusinessKnockSession(0, { preset });
            } else {
              startSubjectSprint(plan.primary.taxonomyId, 0, plan.primary.practiceTopic);
            }
          });
          li.append(label, button);
          list.append(li);
        });
        repairs.append(summary, caution, list);
        row.append(repairs);
      }
      elements.officialExamHistory.append(row);
    });
  }

  function officialExamSectionLabel(number) {
    const section = OFFICIAL_EXAM_DATA?.SECTION_BY_NUMBER(Number(number));
    return OFFICIAL_DRILL_SECTION_LABELS[section] || section || "";
  }

  function renderOfficialExamTimer(session = state.officialExamSession) {
    if (!elements.officialExamTimer) return;
    elements.officialExamTimer.classList.remove("is-over");
    if (!session?.startedAt) {
      elements.officialExamTimer.textContent = `${examProfileDurationMinutes(normalizeExamProfile(state.examProfile))}:00`;
      return;
    }
    const elapsedSeconds = Math.max(
      0,
      Math.floor((Date.now() - Date.parse(session.startedAt)) / 1000)
    );
    const remaining = officialExamDurationFor(session) * 60 - elapsedSeconds;
    if (remaining < 0) {
      const over = Math.abs(remaining);
      elements.officialExamTimer.textContent =
        `+${String(Math.floor(over / 60)).padStart(2, "0")}:` +
        `${String(over % 60).padStart(2, "0")}`;
      elements.officialExamTimer.classList.add("is-over");
      return;
    }
    elements.officialExamTimer.textContent =
      `${String(Math.floor(remaining / 60)).padStart(2, "0")}:` +
      `${String(remaining % 60).padStart(2, "0")}`;
  }

  function renderOfficialExamSession() {
    const session = state.officialExamSession;
    const selectedProfile = normalizeExamProfile(session?.examProfile || state.examProfile);
    const selectedQuestionCount = examProfileQuestionCount(selectedProfile);
    const selectedDuration = examProfileDurationMinutes(selectedProfile);
    if (elements.officialExamStartButton) {
      elements.officialExamStartButton.textContent = `公式${selectedQuestionCount}問・${selectedDuration}分を開始`;
    }
    if (elements.officialExamSubmitButton) {
      elements.officialExamSubmitButton.textContent = `採点・${selectedQuestionCount}問を記録`;
    }
    if (!elements.officialExamSessionForm) return;
    elements.officialExamSessionForm.hidden = !session;
    if (session) {
      if (elements.passPlanPanel) elements.passPlanPanel.open = true;
      if (elements.officialLedgerPanel) elements.officialLedgerPanel.open = true;
    }
    renderOfficialExamTimer(session);
    if (!session) return;
    const definition = officialExamDefinition(session.examId);
    if (!definition) return;
    const questionCount = officialExamQuestionCountFor(session);
    const durationMinutes = officialExamDurationFor(session);
    const position = Math.min(questionCount - 1, Math.max(0, Number(session.position) || 0));
    const number = position + 1;
    if (elements.officialExamQuestionNumber) {
      elements.officialExamQuestionNumber.textContent = `問${number}`;
    }
    if (elements.officialExamQuestionSection) {
      elements.officialExamQuestionSection.textContent =
        `${officialExamSectionLabel(number)}・歴史問題`;
    }
    elements.officialExamAnswerChoices
      ?.querySelectorAll('input[name="official-exam-answer"]')
      .forEach((input) => {
        input.checked = Number(input.value) === Number(session.answers?.[number]);
      });
    if (
      elements.officialExamJumpSelect &&
      elements.officialExamJumpSelect.dataset.examId !== `${definition.id}:${questionCount}`
    ) {
      elements.officialExamJumpSelect.replaceChildren();
      definition.answers.slice(0, questionCount).forEach((unused, index) => {
        const option = document.createElement("option");
        option.value = String(index);
        option.textContent = `問${index + 1}`;
        elements.officialExamJumpSelect.append(option);
      });
      elements.officialExamJumpSelect.dataset.examId = `${definition.id}:${questionCount}`;
    }
    if (elements.officialExamJumpSelect) {
      elements.officialExamJumpSelect.value = String(position);
    }
    if (elements.officialExamProgress) {
      elements.officialExamProgress.textContent =
        `${position + 1} / ${questionCount}・解答${Object.keys(session.answers || {}).length}・${durationMinutes}分`;
    }
    if (elements.officialExamPrevButton) {
      elements.officialExamPrevButton.disabled = position === 0;
    }
    if (elements.officialExamNextButton) {
      elements.officialExamNextButton.disabled = position === questionCount - 1;
    }
  }

  function collectOfficialExamSession(position = null) {
    const session = state.officialExamSession;
    if (!session) return null;
    const currentNumber = (Number(session.position) || 0) + 1;
    const selected = elements.officialExamAnswerChoices
      ?.querySelector('input[name="official-exam-answer"]:checked');
    const answers = { ...(session.answers || {}) };
    if (selected) answers[currentNumber] = Number(selected.value);
    return normalizeOfficialExamSession({
      ...session,
      answers,
      position: Number.isInteger(position) ? position : session.position
    });
  }

  function saveOfficialExamDraft(position = null) {
    const next = collectOfficialExamSession(position);
    if (!next) return false;
    const previous = state.officialExamSession;
    state.officialExamSession = next;
    if (!saveState()) {
      state.officialExamSession = previous;
      setOfficialExamStatus(
        "解答を自動保存できませんでした。バックアップ後に空き容量と別タブを確認してください。",
        true
      );
      return false;
    }
    if (Object.entries(next.answers).some(([id, value]) => value && value !== previous?.answers?.[id])) {
      window.TAKKEN_USAGE_COUNTS?.firstAnswer();
      FEEL?.recordMock(todayKey());
    }
    if (elements.officialExamProgress) {
      const questionCount = officialExamQuestionCountFor(next);
      const durationMinutes = officialExamDurationFor(next);
      elements.officialExamProgress.textContent =
        `${next.position + 1} / ${questionCount}・解答${Object.keys(next.answers).length}・${durationMinutes}分`;
    }
    return true;
  }

  function moveOfficialExam(position) {
    if (!state.officialExamSession) return;
    const questionCount = officialExamQuestionCountFor(state.officialExamSession);
    const nextPosition = Math.min(
      questionCount - 1,
      Math.max(0, Math.trunc(Number(position) || 0))
    );
    if (saveOfficialExamDraft(nextPosition)) renderOfficialExamSession();
  }

  function officialInitialDoneToday() {
    return officialReadinessStats().initial.some(attempt =>
      normalizeExamProfile(attempt.examProfile) === state.examProfile &&
      (attempt.startedDayKey || localDateKey(attempt.completedAt)) === todayKey()
    );
  }

  function officialInitialHold(readiness) {
    const reserve = businessOfficialReserve();
    if (reserve?.valid && !reserve.canStartInitial && !businessFullScoreSummary().transferReady) {
      return `現行法変形${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS}問を長期定着させるまで、満点証拠に必要な未見${reserve.minimumReserve}回を保留します。`;
    }
    if (readiness.initial.length >= OFFICIAL_INITIAL_TARGET && businessOfficialProof().ready) {
      return "初見10回は達成済みです。再試験へ進んでください。";
    }
    const touched = officialDrillExamIdsTouched();
    return OFFICIAL_EXAMS.some(exam => !state.officialExamExposure?.[exam.id] && !touched.has(exam.id))
      ? "" : "未接触の試験回がありません。";
  }

  function officialExamUnlocked(snapshot) {
    return snapshot?.finalStretch?.active || foundationCoverageComplete() || businessFullScoreOfficialUnlocked();
  }

  function startOfficialExam() {
    const active = activeLearningSession();
    if (active?.kind === "practical") {
      setOfficialExamStatus(`${active.label}を終えてから計測してください。`, true);
      return;
    }
    if (active && resumeActiveLearningSession()) return;
    if (!officialExamUnlocked(passReadinessSnapshot())) {
      const progress = foundationProgress();
      setOfficialExamStatus(
        `公式${examProfileQuestionCount(normalizeExamProfile(state.examProfile))}問は全体基礎一周、または業法の基礎44問定着＋変形${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS}問初回走査後に解放します。現在は単元${progress.completedUnits}/${progress.totalUnits}です。`,
        true
      );
      return;
    }
    const examId = String(elements.officialExamId?.value || "");
    const definition = officialExamDefinition(examId);
    const attemptType = elements.officialExamAttemptType?.value === "retest"
      ? "retest"
      : "initial";
    const examProfile = normalizeExamProfile(state.examProfile);
    const questionCount = examProfileQuestionCount(examProfile);
    const durationMinutes = examProfileDurationMinutes(examProfile);
    if (!definition) {
      setOfficialExamStatus("開始できる試験回がありません。", true);
      return;
    }
    const readiness = officialReadinessStats();
    if (attemptType === "initial") {
      const hold = officialInitialHold(readiness);
      if (hold) {
        setOfficialExamStatus(hold, true);
        return;
      }
      if (state.officialExamExposure?.[examId] || officialDrillExamIdsTouched().has(examId)) {
        setOfficialExamStatus(
          `${definition.label}はアプリ内で接触済みです。別の未接触試験回を選んでください。`,
          true
        );
        return;
      }
      const existing = (state.officialExamHistory || []).some((item) =>
        item.examId === examId &&
        item.attemptType === "initial" &&
        item.sourceMode === "timed-answer-sheet"
      );
      if (existing) {
        setOfficialExamStatus("この試験回の初見測定は記録済みです。", true);
        return;
      }
      const measured = state.officialExamHistory.some(item => item.attemptType === "initial" &&
        item.sourceMode === "timed-answer-sheet" && (item.startedDayKey || localDateKey(item.completedAt)) === todayKey());
      if (measured && !window.confirm(`今日はすでに初見測定を行いました。同じ日に追加しても別日の記録にはなりません。\n${definition.label}は開始すると未見に戻せません。追加で測定しますか？`)) return;
    } else {
      if (readiness.retests.length >= OFFICIAL_RETEST_TARGET) {
        setOfficialExamStatus("再試験3回は達成済みです。弱点補修へ進んでください。", true);
        return;
      }
      const eligibility = officialRetestEligibility(examId);
      if (!eligibility.eligible) {
        setOfficialExamStatus(
          `${definition.label}は再試験不可：${eligibility.reason}。`,
          true
        );
        return;
      }
    }
    const previousState = cloneStateForSync(state);
    const startedAt = new Date().toISOString();
    const startedUtcOffsetMinutes = new Date(startedAt).getTimezoneOffset();
    const appUnseenAtStart = attemptType === "initial" && !state.officialExamExposure?.[examId];
    recordOfficialExamExposure(examId, "full-exam", startedAt);
    state.officialExamSession = normalizeOfficialExamSession({
      ...createOfficialExamSession(),
      examId,
      examProfile,
      attemptType,
      evidenceVersion: OFFICIAL_EXAM_EVIDENCE_VERSION,
      scoringBasis: OFFICIAL_HISTORICAL_SCORING_BASIS,
      startedAt,
      startedDayKey: dayKeyAtUtcOffset(startedAt, startedUtcOffsetMinutes),
      startedUtcOffsetMinutes,
      appUnseenAtStart,
      currentLawBaseline: CURRENT_LAW_BASELINE
    });
    if (!saveState({
      requireUnexposedExamId: attemptType === "initial" ? examId : ""
    })) {
      state = previousState;
      renderPassPlan();
      setOfficialExamStatus(
        "露出記録と解答シートを保存できないため開始しませんでした。バックアップ後に保存領域と別タブを確認してください。",
        true
      );
      return;
    }
    logStudyEvent("official-past-exam", {
      action: "start",
      examId,
      attemptType,
      examProfile,
      questionCount
    });
    renderPassPlan();
    setOfficialExamStatus(
      `${definition.label}の${attemptType === "retest" ? "再試験" : "初見測定"}を開始しました。${durationMinutes}分・検索なしで${questionCount}問を入力してください。`
    );
  }

  function submitOfficialExam(event) {
    event?.preventDefault();
    if (!saveOfficialExamDraft()) return;
    const session = state.officialExamSession;
    if (!session) {
      setOfficialExamStatus("先に受験プロフィールの計測を開始してください。", true);
      return;
    }
    const definition = officialExamDefinition(session.examId);
    const questionCount = officialExamQuestionCountFor(session);
    const durationMinutes = officialExamDurationFor(session);
    const missing = definition.answers.slice(0, questionCount)
      .map((unused, index) => index + 1)
      .filter((number) => !session.answers[number]);
    if (missing.length) {
      moveOfficialExam(missing[0] - 1);
      setOfficialExamStatus(
        `未回答は${missing.length}問です。問${missing[0]}から埋めてください。`,
        true
      );
      return;
    }
    if (session.attemptType === "retest") {
      const eligibility = officialRetestEligibility(session.examId);
      if (!eligibility.eligible) {
        setOfficialExamStatus(`再試験を記録できません：${eligibility.reason}。`, true);
        return;
      }
    }
    const completedAt = new Date().toISOString();
    const elapsedMinutes = Math.max(
      1,
      Math.ceil(Math.floor((Date.parse(completedAt) - Date.parse(session.startedAt)) / 1000) / 60)
    );
    const scored = scoreOfficialExamAnswers(session.examId, session.answers, session.examProfile);
    const entry = {
      recordId: createOpaqueId("official"),
      examId: session.examId,
      year: definition.year,
      attemptType: session.attemptType,
      sourceMode: "timed-answer-sheet",
      evidenceVersion: session.evidenceVersion,
      scoringBasis: session.scoringBasis,
      startedAt: session.startedAt,
      startedDayKey: session.startedDayKey,
      startedUtcOffsetMinutes: session.startedUtcOffsetMinutes,
      appUnseenAtStart: session.appUnseenAtStart,
      currentLawBaseline: CURRENT_LAW_BASELINE,
      examProfile: session.examProfile,
      questionCount,
      timed120: elapsedMinutes <= durationMinutes,
      lawChecked: false,
      answers: { ...session.answers },
      score: scored.score,
      rights: scored.sectionScores.rights,
      restrictions: scored.sectionScores.restrictions,
      business: scored.sectionScores.business,
      taxOther: scored.sectionScores.taxOther,
      elapsedMinutes: Math.min(180, elapsedMinutes),
      completedAt
    };
    const previousState = cloneStateForSync(state);
    state.officialExamHistory = normalizeOfficialExamHistory([
      ...(state.officialExamHistory || []),
      entry
    ]);
    state.officialExamSession = null;
    const mission = missionForDate();
    setMissionForDate(todayKey(), {
      minutes: Math.max(mission.minutes, Math.min(180, elapsedMinutes))
    });
    if (!saveState()) {
      state = previousState;
      setOfficialExamStatus(
        "採点結果を保存できませんでした。解答シートはこの画面に保持しています。保存領域と別タブを確認して再度記録してください。",
        true
      );
      renderOfficialExamSession();
      return;
    }
    FEEL?.recordMock(todayKey());
    logStudyEvent("official-past-exam", {
      action: "submit",
      examId: entry.examId,
      attemptType: entry.attemptType,
      examProfile: entry.examProfile,
      score: entry.score,
      elapsedMinutes: entry.elapsedMinutes,
      scoringBasis: OFFICIAL_HISTORICAL_SCORING_BASIS
    });
    renderPassPlan();
    renderBusinessMastery();
    setOfficialExamStatus(
      `${definition.label} ${entry.score}/${questionCount}を自動採点しました。` +
      `${entry.timed120 ? "安定度へ算入します。" : `${durationMinutes}分超過のため参考記録です。`}`
    );
  }

  function setTodayCommandStatus(message, isError = false) {
    if (!elements.todayCommandStatus) return;
    elements.todayCommandStatus.textContent = message;
    elements.todayCommandStatus.classList.toggle("is-error", isError);
  }

  function setOfficialDrillStatus(message, isError = false) {
    if (!elements.officialDrillStatus) return;
    elements.officialDrillStatus.textContent = message;
    elements.officialDrillStatus.classList.toggle("is-error", isError);
  }

  function officialDrillHistory() {
    return Object.entries(state.missionLog || {})
      .map(([date, mission]) => ({
        date,
        drill: normalizeOfficialDrill(mission?.officialDrill)
      }))
      .filter((item) => item.drill?.completed)
      .sort((left, right) =>
        (Date.parse(left.drill.submittedAt) || Date.parse(left.date) || 0) -
        (Date.parse(right.drill.submittedAt) || Date.parse(right.date) || 0)
      );
  }

  function officialPracticeStats() {
    const history = officialDrillHistory();
    const questions = new Set();
    const sets = new Set();
    history.forEach(({ drill }) => {
      const definition = officialDrillDefinitionById(drill.setId);
      if (!definition) return;
      sets.add(definition.id);
      definition.questions.forEach((item) => questions.add(item.number));
    });
    const latest = history.at(-1)?.drill || null;
    const planned = officialDailyDrillDefinition(state.missionLog);
    const plannedAttempts = history.filter(({ drill }) => drill.setId === planned.id).length;
    return {
      attempts: history.length,
      coveredQuestions: questions.size,
      completedSets: sets.size,
      latest,
      planned,
      plannedAttempts
    };
  }

  function officialDrillDay() {
    const today = todayKey();
    if (state.missionLog?.[today]?.officialDrill?.startedAt) return today;
    return Object.keys(state.missionLog || {}).reverse().find(day => {
      const drill = state.missionLog[day].officialDrill;
      return drill?.startedAt && (!drill.completed || !state.missionLog[day].reviewed);
    }) || today;
  }

  function ensureOfficialDrillAnswerGrid(
    definition = officialDailyDrillDefinition(state.missionLog)
  ) {
    if (!elements.officialDrillAnswerGrid) return;
    const mission = missionForDate(officialDrillDay());
    const drill = mission.officialDrill?.setId === definition.id
      ? mission.officialDrill
      : null;
    const position = Math.min(
      definition.questions.length - 1,
      Math.max(0, Math.trunc(Number(drill?.position) || 0))
    );
    const item = definition.questions[position];
    elements.officialDrillAnswerGrid.dataset.setId = definition.id;
    elements.officialDrillAnswerGrid.replaceChildren();

    const fieldset = document.createElement("fieldset");
    fieldset.className = "official-drill-item official-drill-current-item";
    fieldset.dataset.questionNumber = String(item.number);

    const legend = document.createElement("legend");
    const number = document.createElement("strong");
    number.textContent = `問${item.number}`;
    const section = document.createElement("span");
    section.textContent =
      `${OFFICIAL_DRILL_SECTION_LABELS[item.section] || item.section}・` +
      `${item.verifiedAsOf}基準`;
    legend.append(number, section);

    const choices = document.createElement("div");
    choices.className = "official-drill-choices";
    choices.setAttribute("aria-label", `問${item.number}の解答`);
    [1, 2, 3, 4].forEach((choice) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = `official-drill-q${item.number}`;
      input.value = String(choice);
      input.dataset.questionNumber = String(item.number);
      input.checked = Number(drill?.answers?.[item.number]) === choice;
      const text = document.createElement("span");
      text.textContent = String(choice);
      label.append(input, text);
      choices.append(label);
    });

    const confidenceGroup = document.createElement("div");
    confidenceGroup.className = "official-drill-confidence";
    confidenceGroup.setAttribute("role", "group");
    confidenceGroup.setAttribute("aria-label", `問${item.number}の根拠判定`);
    [
      ["grounded", "根拠あり"],
      ["uncertain", "消去法・勘"]
    ].forEach(([value, text]) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = `official-drill-confidence-q${item.number}`;
      input.value = value;
      input.dataset.confidenceQuestion = String(item.number);
      input.checked = drill?.confidence?.[item.number] === value;
      const caption = document.createElement("span");
      caption.textContent = text;
      label.append(input, caption);
      confidenceGroup.append(label);
    });
    fieldset.append(legend, choices, confidenceGroup);
    elements.officialDrillAnswerGrid.append(fieldset);

    if (
      elements.officialDrillJumpSelect &&
      elements.officialDrillJumpSelect.dataset.setId !== definition.id
    ) {
      elements.officialDrillJumpSelect.replaceChildren();
      definition.questions.forEach((question, index) => {
        const option = document.createElement("option");
        option.value = String(index);
        option.textContent = `${index + 1}: 問${question.number}`;
        elements.officialDrillJumpSelect.append(option);
      });
      elements.officialDrillJumpSelect.dataset.setId = definition.id;
    }
    if (elements.officialDrillJumpSelect) {
      elements.officialDrillJumpSelect.value = String(position);
    }
    if (elements.officialDrillProgress) {
      const answeredCount = Object.keys(drill?.answers || {}).length;
      const confidenceCount = Object.keys(drill?.confidence || {}).length;
      elements.officialDrillProgress.textContent =
        `${position + 1} / ${definition.questions.length}・` +
        `解答${answeredCount}・根拠${confidenceCount}`;
    }
    if (elements.officialDrillPrevButton) {
      elements.officialDrillPrevButton.disabled = position === 0;
    }
    if (elements.officialDrillNextButton) {
      elements.officialDrillNextButton.disabled =
        position === definition.questions.length - 1;
    }
  }

  function collectOfficialDrillForm(
    definition = officialDrillDefinitionById(elements.officialDrillAnswerGrid?.dataset.setId) ||
      officialDailyDrillDefinition()
  ) {
    const drill = missionForDate(officialDrillDay()).officialDrill;
    const answers = { ...(drill?.answers || {}) };
    const confidence = { ...(drill?.confidence || {}) };
    const position = Math.min(
      definition.questions.length - 1,
      Math.max(0, Math.trunc(Number(drill?.position) || 0))
    );
    const item = definition.questions[position];
    const selected = elements.officialDrillForm
      ?.querySelector(`input[name="official-drill-q${item.number}"]:checked`);
    if (selected) answers[item.number] = Number(selected.value);
    const confidenceInput = elements.officialDrillForm
      ?.querySelector(`[data-confidence-question="${item.number}"]:checked`);
    const confidenceValue = String(confidenceInput?.value || "");
    if (confidenceValue === "grounded" || confidenceValue === "uncertain") {
      confidence[item.number] = confidenceValue;
    }
    const uncertain = Object.entries(confidence)
      .filter(([, value]) => value === "uncertain")
      .map(([number]) => Number(number))
      .sort((left, right) => left - right);
    return { answers, confidence, uncertain };
  }

  function moveOfficialDrill(position) {
    const mission = missionForDate(officialDrillDay());
    if (mission.officialDrill?.completed) return;
    const definition = officialDrillDefinitionFor(mission.officialDrill);
    const nextPosition = Math.min(
      definition.questions.length - 1,
      Math.max(0, Math.trunc(Number(position) || 0))
    );
    if (saveOfficialDrillDraft(nextPosition)) ensureOfficialDrillAnswerGrid(definition);
  }

  function officialDrillSectionTotals(definition) {
    return definition.questions.reduce((totals, item) => ({
      ...totals,
      [item.section]: (totals[item.section] || 0) + 1
    }), {});
  }

  function officialDrillScoreLabel(score, definition) {
    if (score >= definition.safeScore) return "原問換算・目標超";
    if (score >= definition.targetScore) return "原問換算・目標";
    return "原問換算・要復習";
  }

  function renderOfficialDrillTimer(drill = missionForDate(elements.officialDrillPanel?.dataset.day || officialDrillDay()).officialDrill) {
    if (!elements.officialDrillTimer) return;
    const definition = officialDrillDefinitionFor(drill);
    elements.officialDrillTimer.classList.remove("is-over");
    if (drill?.completed) {
      elements.officialDrillTimer.textContent = `${drill.elapsedMinutes}分`;
      return;
    }
    if (!drill?.startedAt) {
      elements.officialDrillTimer.textContent =
        `${String(definition.durationMinutes).padStart(2, "0")}:00`;
      return;
    }
    const elapsedSeconds = Math.max(
      0,
      Math.floor((Date.now() - Date.parse(drill.startedAt)) / 1000)
    );
    const plannedSeconds = definition.durationMinutes * 60;
    const remaining = plannedSeconds - elapsedSeconds;
    if (remaining < 0) {
      const over = Math.abs(remaining);
      elements.officialDrillTimer.textContent =
        `+${String(Math.floor(over / 60)).padStart(2, "0")}:${String(over % 60).padStart(2, "0")}`;
      elements.officialDrillTimer.classList.add("is-over");
      return;
    }
    elements.officialDrillTimer.textContent =
      `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
  }

  function renderOfficialDrillResult(drill) {
    if (!elements.officialDrillResult) return;
    elements.officialDrillResult.replaceChildren();
    elements.officialDrillResult.hidden = !drill?.completed;
    if (!drill?.completed) return;
    const definition = officialDrillDefinitionFor(drill);
    const sameSetHistory = officialDrillHistory()
      .filter((item) => item.drill.setId === definition.id);
    const currentIndex = sameSetHistory.findIndex((item) =>
      item.drill.submittedAt === drill.submittedAt
    );
    const previous = currentIndex > 0
      ? sameSetHistory[currentIndex - 1].drill
      : null;
    const practice = officialPracticeStats();

    const heading = document.createElement("div");
    const score = document.createElement("strong");
    score.textContent = `${drill.score} / ${definition.questions.length}`;
    const label = document.createElement("span");
    label.textContent = officialDrillScoreLabel(drill.score, definition);
    heading.append(score, label);

    const totals = officialDrillSectionTotals(definition);
    const sections = document.createElement("p");
    sections.textContent = Object.keys(OFFICIAL_DRILL_SECTION_LABELS)
      .map((section) =>
        `${OFFICIAL_DRILL_SECTION_LABELS[section]} ${drill.sectionScores?.[section] || 0}/${totals[section] || 0}`
      )
      .join("・");
    const targets = document.createElement("p");
    targets.textContent = drill.reviewTargets.length
      ? `復習対象：${drill.reviewTargets.map((number) => `問${number}`).join("・")}`
      : "復習対象：誤答・根拠なしともになし";
    const coverage = document.createElement("p");
    coverage.textContent =
      `令和7年度の接触 ${practice.coveredQuestions}/50・完了セット ` +
      `${practice.completedSets}/${OFFICIAL_DAILY_DRILL_DEFINITIONS.length}`;
    const trend = document.createElement("p");
    trend.textContent = previous
      ? `前回 ${previous.score}点 → 今回 ${drill.score}点`
      : "このセットの初回得点";
    const source = document.createElement("a");
    source.href = definition.answerSourceUrl;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.textContent = "RETIO公式の問題・解答PDFで照合";
    elements.officialDrillResult.append(
      heading,
      sections,
      targets,
      coverage,
      trend,
      source
    );
  }

  function renderOfficialDrillPanel(mission, step, day = officialDrillDay()) {
    if (!elements.officialDrillPanel) return;
    elements.officialDrillPanel.dataset.day = day;
    const drill = day === todayKey() ? mission.officialDrill : missionForDate(day).officialDrill;
    const definition = officialDrillDefinitionFor(drill);
    const completedAttempts = officialDrillHistory()
      .filter((item) => item.drill.setId === definition.id).length;
    const attemptNumber = drill?.completed
      ? Math.max(1, completedAttempts)
      : completedAttempts + 1;
    ensureOfficialDrillAnswerGrid(definition);
    const show = step === 2 || Boolean(drill?.startedAt || drill?.completed);
    elements.questExamDrill.hidden = Boolean(state.officialExamSession) || (!drill?.startedAt &&
      (!foundationCoverageComplete() || !dailyQuestIsComplete() || Boolean(pendingOfficialReview())));
    elements.questExamDrill.textContent = drill?.completed
      ? missionForDate(day).reviewed ? "公式20問の結果を見る" : "公式20問の誤答を復習する"
      : drill?.startedAt ? "公式20問の続きへ" : "公式20問シートを開く";
    elements.officialDrillPanel.hidden = !show;
    if (!show) return;

    elements.officialDrillTitle.textContent =
      `${definition.label}・${attemptNumber === 1 ? "初回" : `再戦${attemptNumber}`}`;
    elements.officialDrillQuestionRange.textContent = definition.questionRange;
    elements.officialDrillQuestionLink.removeAttribute("href");
    elements.officialDrillQuestionLink.dataset.questionUrl = definition.questionUrl;
    if (drill?.startedAt || drill?.completed) {
      elements.officialDrillPanel.open = true;
    }
    elements.officialDrillSummary.textContent = drill?.completed
      ? `${drill.score} / ${definition.questions.length}・${officialDrillScoreLabel(drill.score, definition)}`
      : `解答${Object.keys(drill?.answers || {}).length}/${definition.questions.length}・根拠${Object.keys(drill?.confidence || {}).length}/${definition.questions.length}`;
    elements.officialDrillForm.hidden = Boolean(drill?.completed);
    elements.officialDrillStartButton.disabled = Boolean(drill?.startedAt);
    elements.officialDrillStartButton.textContent = drill?.completed
      ? "採点済み"
      : drill?.startedAt
        ? "計測中"
        : "35分計測を開始";
    renderOfficialDrillTimer(drill);
    renderOfficialDrillResult(drill);
  }

  function renderMissionReviewInputs(mission, step) {
    if (!elements.todayReviewTargets || !elements.todayReviewInput) return;
    const drill = mission.officialDrill;
    const targets = drill?.completed ? drill.reviewTargets : [];
    const multipleTargets = step === 3 && targets.length > 0;
    const draft = multipleTargets ? [drill.startedAt, drill.setId, ...targets].join("/") : "";
    if (draft && draft === elements.todayReviewTargets.dataset.draft) return;
    elements.todayReviewTargets.dataset.draft = draft;
    elements.todayReviewTargets.replaceChildren();
    elements.todayReviewTargets.hidden = !multipleTargets;
    elements.todayReviewLabel.hidden = multipleTargets;
    elements.todayReviewInput.hidden = multipleTargets;
    elements.todayCommandReviewButton.textContent = multipleTargets
      ? `${targets.length}件を保存`
      : "1行を保存";

    if (multipleTargets) {
      targets.forEach((number) => {
        const label = document.createElement("label");
        label.className = "today-review-target";
        const heading = document.createElement("span");
        heading.textContent = `問${number}`;
        const cause = document.createElement("select");
        cause.dataset.reviewCause = String(number);
        cause.setAttribute("aria-label", `問${number}の誤答原因`);
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "原因を選ぶ";
        cause.append(placeholder);
        MISTAKE_CAUSES.forEach((item) => {
          const option = document.createElement("option");
          option.value = item.id;
          option.textContent = item.label;
          cause.append(option);
        });
        cause.value = drill.reviewCauses?.[number] || "";
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 120;
        input.autocomplete = "off";
        input.dataset.reviewQuestion = String(number);
        input.placeholder = "例：主語を飛ばした → 最初に主体へ線を引く";
        input.value = drill.reviewNotes?.[number] || "";
        label.append(heading, cause, input);
        elements.todayReviewTargets.append(label);
      });
      return;
    }

    elements.todayReviewLabel.textContent =
      drill?.completed && drill.reviewTargets.length === 0
        ? "全問正解・迷いなし：維持ルール"
        : "原因 → 次回ルール";
    if (document.activeElement !== elements.todayReviewInput) {
      elements.todayReviewInput.value = mission.reviewNote;
    }
  }

  function openOfficialDrill() {
    const mission = missionForDate(officialDrillDay());
    if (mission.officialDrill?.completed && !mission.reviewed && !elements.todayCommandReviewActions.hidden) {
      elements.todayCommandReviewActions.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    const existing = mission.officialDrill?.startedAt;
    if (!existing && !foundationCoverageComplete()) {
      const progress = foundationProgress();
      setTodayCommandStatus(
        `公式20問は基礎一周後に解放します。現在は単元${progress.completedUnits}/${progress.totalUnits}です。`,
        true
      );
      return;
    }
    if (!existing && !dailyQuestIsComplete()) {
      setTodayCommandStatus("先に固定10問を完了してください。", true);
      return;
    }
    const pendingReview = pendingOfficialReview();
    if (!existing && pendingReview) {
      setTodayCommandStatus(
        `${pendingReview.date}の未復習を先に保存してください。`,
        true
      );
      return;
    }
    if (elements.officialDrillPanel) {
      renderOfficialDrillPanel(mission, 2);
      elements.officialDrillPanel.open = true;
      elements.officialDrillPanel.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  function startOfficialDrill() {
    const mission = missionForDate(officialDrillDay());
    if (mission.officialDrill?.completed || mission.officialDrill?.startedAt) {
      renderOfficialDrillTimer(mission.officialDrill);
      return true;
    }
    if (!foundationCoverageComplete()) {
      const progress = foundationProgress();
      setOfficialDrillStatus(
        `公式20問は基礎一周後に解放します。現在は単元${progress.completedUnits}/${progress.totalUnits}です。`,
        true
      );
      return false;
    }
    const definition = officialDrillDefinitionFor(mission.officialDrill);
    if (!dailyQuestIsComplete()) {
      setOfficialDrillStatus("先に固定10問を完了してください。", true);
      return false;
    }
    const pendingReview = pendingOfficialReview();
    if (pendingReview) {
      setOfficialDrillStatus(
        `${pendingReview.date}の未復習を先に保存してください。`,
        true
      );
      return false;
    }
    const previousState = cloneStateForSync(state);
    const startedAt = new Date().toISOString();
    const examId = String(definition.examId || definition.year || "");
    recordOfficialExamExposure(examId, "daily-drill", startedAt);
    setMissionForDate(todayKey(), {
      officialDrill: {
        setId: definition.id,
        position: mission.officialDrill?.position || 0,
        startedAt,
        answers: mission.officialDrill?.answers || {},
        confidence: mission.officialDrill?.confidence || {},
        uncertain: mission.officialDrill?.uncertain || [],
        evidenceVersion: OFFICIAL_DRILL_EVIDENCE_VERSION,
        completed: false
      }
    });
    if (!saveState({ requireNoActiveOfficialExamId: examId })) {
      state = previousState;
      setOfficialDrillStatus(
        "露出記録を保存できないためPDFを開きませんでした。保存領域と別タブを確認してください。",
        true
      );
      return false;
    }
    logStudyEvent("official-daily-drill", {
      action: "start",
      setId: definition.id
    });
    renderPassPlan();
    setOfficialDrillStatus("35分計測を開始しました。問題PDFを開き、検索せずに解いてください。");
    return true;
  }

  function abandonOfficialExam() {
    const session = state.officialExamSession;
    if (!session) return;
    const definition = officialExamDefinition(session.examId);
    const label = definition?.label || session.examId;
    if (!window.confirm(
      `${label}の計測を中断します。\n` +
      "この試験回の接触記録は残り、初見測定には再利用できません。"
    )) return;
    const previousState = cloneStateForSync(state);
    recordOfficialExamExposure(session.examId, "full-exam", session.startedAt);
    state.officialExamSession = null;
    if (!saveState()) {
      state = previousState;
      setOfficialExamStatus(
        "中断状態を保存できませんでした。解答シートは保持しています。保存領域と別タブを確認してください。",
        true
      );
      return;
    }
    renderPassPlan();
    renderBusinessMastery();
    setOfficialExamStatus(
      `${label}を中断しました。この回は接触済みのままです。別の未接触試験回を選べます。`
    );
  }

  function saveOfficialDrillDraft(nextPosition = null) {
    const day = officialDrillDay();
    const mission = missionForDate(day);
    if (mission.officialDrill?.completed) return false;
    const previousState = cloneStateForSync(state);
    const definition = officialDrillDefinitionFor(mission.officialDrill);
    const form = collectOfficialDrillForm(definition);
    const position = Number.isInteger(nextPosition)
      ? nextPosition
      : mission.officialDrill?.position || 0;
    setMissionForDate(day, {
      officialDrill: {
        setId: definition.id,
        position,
        startedAt: mission.officialDrill?.startedAt || "",
        answers: form.answers,
        confidence: form.confidence,
        uncertain: form.uncertain,
        evidenceVersion: OFFICIAL_DRILL_EVIDENCE_VERSION,
        completed: false
      }
    });
    if (!saveState()) {
      state = previousState;
      setOfficialDrillStatus(
        "解答を自動保存できませんでした。保存領域と別タブを確認してください。",
        true
      );
      return false;
    }
    if (Object.entries(form.answers).some(([id, value]) => value && value !== mission.officialDrill?.answers?.[id])) {
      window.TAKKEN_USAGE_COUNTS?.firstAnswer();
      FEEL?.recordMock(todayKey());
    }
    elements.officialDrillSummary.textContent =
      `解答${Object.keys(form.answers).length}/${definition.questions.length}・` +
      `根拠${Object.keys(form.confidence).length}/${definition.questions.length}`;
    if (elements.officialDrillProgress) {
      elements.officialDrillProgress.textContent =
        `${position + 1} / ${definition.questions.length}・` +
        `解答${Object.keys(form.answers).length}・根拠${Object.keys(form.confidence).length}`;
    }
    return true;
  }

  function submitOfficialDrill(event) {
    event?.preventDefault();
    const day = officialDrillDay();
    const mission = missionForDate(day);
    if (mission.officialDrill?.completed) return;
    if (!mission.officialDrill?.startedAt) {
      setOfficialDrillStatus("先に「35分計測を開始」を押してください。", true);
      return;
    }
    const definition = officialDrillDefinitionFor(mission.officialDrill);
    const form = collectOfficialDrillForm(definition);
    const missing = definition.questions
      .map((item) => item.number)
      .filter((number) => !form.answers[number]);
    if (missing.length) {
      setOfficialDrillStatus(
        `未回答：${missing.map((number) => `問${number}`).join("・")}`,
        true
      );
      if (!saveOfficialDrillDraft(
        definition.questions.findIndex((item) => item.number === missing[0])
      )) return;
      ensureOfficialDrillAnswerGrid(definition);
      return;
    }
    const missingConfidence = definition.questions
      .map((item) => item.number)
      .filter((number) => !form.confidence[number]);
    if (missingConfidence.length) {
      setOfficialDrillStatus(
        `根拠未判定：${missingConfidence.map((number) => `問${number}`).join("・")}`,
        true
      );
      if (!saveOfficialDrillDraft(
        definition.questions.findIndex((item) => item.number === missingConfidence[0])
      )) return;
      ensureOfficialDrillAnswerGrid(definition);
      return;
    }

    const submittedAt = new Date().toISOString();
    const completedDrill = normalizeOfficialDrill({
      setId: definition.id,
      startedAt: mission.officialDrill.startedAt,
      submittedAt,
      answers: form.answers,
      confidence: form.confidence,
      uncertain: form.uncertain,
      evidenceVersion: OFFICIAL_DRILL_EVIDENCE_VERSION,
      position: mission.officialDrill.position || 0,
      completed: true
    });
    const reviewComplete = completedDrill.reviewTargets.length === 0;
    const previousState = cloneStateForSync(state);
    setMissionForDate(day, {
      officialQuestions: true,
      reviewed: reviewComplete,
      reviewNote: "",
      officialDrill: completedDrill,
      minutes: Math.min(600, mission.minutes + completedDrill.elapsedMinutes)
    });
    if (!saveState()) {
      state = previousState;
      setOfficialDrillStatus(
        "採点結果を保存できませんでした。解答はこの画面に保持しています。保存領域と別タブを確認してください。",
        true
      );
      return;
    }
    logStudyEvent("official-daily-drill", {
      action: "submit",
      setId: completedDrill.setId,
      score: completedDrill.score,
      elapsedMinutes: completedDrill.elapsedMinutes,
      uncertain: completedDrill.uncertain,
      confidence: completedDrill.confidence,
      reviewTargets: completedDrill.reviewTargets
    });
    renderPassPlan();
    FEEL?.recordMock(todayKey());
    if (day !== todayKey()) renderOfficialDrillPanel(missionForDate(day), 3, day);
    setOfficialDrillStatus(
      reviewComplete
        ? `${completedDrill.score}/20を記録しました。誤答・根拠なしは0件です。`
        : `${completedDrill.score}/20を記録しました。次は復習対象${completedDrill.reviewTargets.length}件を1行ずつ処理します。`
    );
    setTodayCommandStatus(
      `${completedDrill.score}/20・${officialDrillScoreLabel(completedDrill.score, definition)}。採点済みです。`
    );
  }

  function foundationRouteDescriptor(route) {
    if (route.kind === "unit") {
      const { chapter, baseIds, baseContacted } = route.snapshot;
      const remaining = Math.max(0, baseIds.length - baseContacted);
      const batchIds = foundationUnitBatchIds(chapter);
      const batchRemaining = batchIds.filter((id) => !isContacted(id)).length;
      const batchStarted = batchIds.some(isContacted);
      const batchText = remaining > batchRemaining
        ? `${batchStarted ? "この回の残り" : "まず"}${batchRemaining}問を解く（単元残り${remaining}問）。`
        : `残り${remaining}問を解く。`;
      return {
        stage: "読む＋読後問題",
        title: chapter.topicLabel,
        text: `${chapter.textbookLabel} p.${chapter.page}〜を読み、${batchText}解答後の「こう解く」で根拠と当てはめを読む。`,
        button: batchStarted ? `残り${batchRemaining}問を続ける` : `読後${batchRemaining}問を始める`,
        action: "unit",
        unitId: chapter.id,
        scopeId: ""
      };
    }
    if (route.kind === "review") {
      const due = route.dueIds?.length || 0;
      return {
        stage: "翌日復習",
        title: due ? `根拠を再現する${due}問` : "復習10問で定着を作る",
        text: due
          ? "昨日以前に触れた問題を、答えの記憶ではなく4肢の根拠から再判定する。"
          : "学習済み範囲だけから10問を作り、古い理解から再確認する。",
        button: "復習10問を始める",
        action: "review",
        unitId: "",
        scopeId: ""
      };
    }
    if (route.kind === "practical") {
      const { chapter, practicalGrounded, practicalItems } = route.snapshot;
      return {
        stage: "任意の実践4問",
        title: `${chapter.topicLabel}を別形式で解く`,
        text: `基礎一周を止めずに使う追加演習。単一選択・組合せ・個数を混ぜ、根拠クリアは${practicalGrounded}/${practicalItems.length}。`,
        button: "任意の実践4問を開く",
        action: "practical",
        unitId: chapter.id,
        scopeId: ""
      };
    }
    if (route.kind === "scope") {
      return {
        stage: "次の分冊へ",
        title: `${route.nextScope.shortLabel}へ進む`,
        text: "今の範囲の読後問題に接触済み。復習対象と任意実践は残したまま、次の未学習範囲を開く。",
        button: `${route.nextScope.shortLabel}を開く`,
        action: "scope",
        unitId: "",
        scopeId: route.nextScope.id
      };
    }
    return {
      stage: "基礎一周完了",
      title: "公式問題で初見力を測る",
      text: `全45単元の読後問題へ接触済み。ここから公式20問と公式${examProfileQuestionCount()}問を測定として使う。`,
      button: "実力測定を開く",
      action: "official",
      unitId: "",
      scopeId: ""
    };
  }

  function setRouteAction(button, descriptor, buttonLabel = descriptor.button) {
    if (!button) return;
    button.hidden = false;
    button.textContent = buttonLabel;
    button.dataset.routeAction = descriptor.action;
    button.dataset.unitId = descriptor.unitId || "";
    button.dataset.scopeId = descriptor.scopeId || "";
  }

  function renderFoundationRoutePanel(route = foundationLearningRoute()) {
    if (!elements.foundationRouteTitle) return;
    const progress = foundationProgress();
    const descriptor = foundationRouteDescriptor(route);
    const dailyScope = studyScopeConfig(state.studyScope);
    if (elements.foundationRouteContext) {
      elements.foundationRouteContext.textContent = `日課: ${dailyScope.shortLabel}`;
    }
    elements.foundationRouteStage.textContent = descriptor.stage;
    elements.foundationRouteTitle.textContent = descriptor.title;
    elements.foundationRouteText.textContent = descriptor.text;
    elements.foundationUnitsProgress.textContent = `${progress.completedUnits} / ${progress.totalUnits}`;
    elements.foundationQuestionsProgress.textContent = `${progress.contactedQuestions} / ${progress.totalQuestions}`;
    elements.foundationPracticalProgress.textContent = `${progress.practicalGrounded} / ${PRACTICAL_QUESTION_IDS.length}`;
    setRouteAction(elements.foundationRoutePrimaryButton, descriptor, `日課: ${descriptor.button}`);

    const selected = selectedFoundationChapter();
    const selectedSnapshot = selected ? unitLearningSnapshot(selected) : null;
    const showSecondaryPractical = selectedSnapshot?.baseContacted === selectedSnapshot?.baseIds.length &&
      selectedSnapshot?.practicalGrounded < selectedSnapshot?.practicalItems.length;
    elements.foundationRoutePracticalButton.hidden = !showSecondaryPractical;
    if (showSecondaryPractical) {
      elements.foundationRoutePracticalButton.dataset.routeAction = "practical";
      elements.foundationRoutePracticalButton.dataset.unitId = selected.id;
    }
  }

  function runFoundationRouteAction(button, fromPath = false) {
    const action = button?.dataset?.routeAction;
    const unitId = button?.dataset?.unitId || "";
    if (action === "unit") {
      const chapterIndex = CURRICULUM_CHAPTERS.findIndex((chapter) => chapter.id === unitId);
      if (chapterIndex < 0) return;
      // 読後セットの結果からは、ボタンに示した未接触分だけを次のセットにする。
      if (button.id === "chapterNextButton" && document.body.dataset.questView && state.questCompletion?.kind === "unit") {
        const previous = cloneStateForSync(state);
        const ids = prepareFoundationUnitPlan(CURRICULUM_CHAPTERS[chapterIndex]);
        state.questFocus = "daily";
        Object.assign(todayQuest, savedDailyQuest());
        if (!goToQuestion(ids.find((id) => !isContacted(id)) || ids[0])) {
          state = previous;
          Object.assign(todayQuest, savedDailyQuest());
        }
        return;
      }
      selectChapter(chapterIndex, { fromPath: fromPath || Boolean(document.body.dataset.questView) });
      elements.quizCard?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    if (action === "review") {
      startFocusedReviewQuest();
      elements.quizCard?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    if (action === "practical") {
      startPracticalDrillForUnit(unitId);
      return;
    }
    if (action === "scope") {
      setStudyScope(button.dataset.scopeId);
      document.querySelector("#themeDrawer")?.setAttribute("open", "");
      return;
    }
    if (action === "official") {
      if (elements.passPlanPanel) elements.passPlanPanel.open = true;
      elements.passPlanPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  function renderFoundationTodayCommand(mission) {
    const route = foundationLearningRoute();
    const descriptor = foundationRouteDescriptor(route);
    const progress = foundationProgress();
    const scopeChapters = textbookChaptersForScope();
    const scopeBaseIds = [...new Set(scopeChapters.flatMap((chapter) => chapter.ids))];
    const scopePracticalIds = [...new Set(scopeChapters.flatMap((chapter) =>
      practicalQuestionsForUnit(chapter.id).map((question) => question.id)
    ))];
    const due = spacedReviewIds(scopeReviewIds()).length;

    elements.todayCommandKicker.textContent = `今やる・${descriptor.stage}`;
    elements.todayCommandTitle.textContent = descriptor.title;
    elements.todayCommandText.textContent = descriptor.text;
    elements.todayCommandPanel.classList.remove("is-complete");
    setRouteAction(elements.todayCommandStartButton, descriptor);
    const practicalScope = practicalScopeForStudyScope();
    const practicalLabel = practicalScopeLabel(practicalScope);
    const practicalStage = state.practicalDrill?.stage || "idle";
    const practicalActionText = ["active", "retry"].includes(practicalStage)
      ? "実践セットを再開する"
      : practicalStage === "complete"
        ? "実践結果を確認する"
        : `${practicalLabel}を10問で振り返る`;
    elements.todayCommandPracticalButton.hidden = false;
    elements.todayCommandPracticalButton.textContent = practicalActionText;
    const calculationStage = state.calculationDrill?.stage || "idle";
    elements.todayCommandCalculationButton.hidden = false;
    elements.todayCommandCalculationButton.textContent = calculationStage === "idle"
      ? `計算・数値を${CALCULATION_QUESTION_IDS.length}問で特訓する`
      : calculationStage === "complete"
        ? "計算特訓の結果を確認する"
        : "計算特訓を再開する";
    elements.todayCommandOfficialActions.hidden = true;
    elements.todayCommandReviewActions.hidden = true;
    elements.todayCommandMinutesActions.hidden = true;
    renderOfficialDrillPanel(mission, 0);

    elements.missionBattleLabel.textContent = "読後問題";
    elements.missionOfficialLabel.textContent = "次の単元";
    elements.missionReviewLabel.textContent = "翌日復習";
    elements.missionMinutesLabel.textContent = ["active", "retry"].includes(practicalStage)
      ? "実践を再開"
      : practicalStage === "complete"
        ? "実践結果"
        : `${practicalLabel}を復習`;
    elements.missionMinutesStep.disabled = false;
    elements.missionMinutesStep.dataset.action = "practical";
    elements.missionMinutesStep.setAttribute("aria-label", practicalActionText);
    const activeSnapshot = route.snapshot || null;
    elements.missionBattleStatus.textContent = activeSnapshot
      ? `${activeSnapshot.baseContacted} / ${activeSnapshot.baseIds.length}`
      : `${scopeBaseIds.filter(isContacted).length} / ${scopeBaseIds.length}`;
    elements.missionOfficialStatus.textContent =
      `${scopeBaseIds.filter(isContacted).length} / ${scopeBaseIds.length}`;
    elements.missionReviewStatus.textContent = due ? `${due}件` : "持越しなし";
    elements.missionMinutesStatus.textContent = ["active", "retry"].includes(practicalStage)
      ? `${state.practicalDrill.position + 1}/${state.practicalDrill.queue.length}問を再開`
      : practicalStage === "complete"
        ? "次の進み方を選ぶ"
        : `10問・${scopePracticalIds.filter((id) =>
            state.practicalDrill?.history?.[id]?.lastConfidence === "confident"
          ).length}/${scopePracticalIds.length}定着`;

    const routeStep = route.kind === "unit"
      ? elements.missionBattleStep
      : route.kind === "review"
        ? elements.missionReviewStep
        : route.kind === "scope"
          ? elements.missionOfficialStep
          : elements.missionMinutesStep;
    [
      elements.missionBattleStep,
      elements.missionOfficialStep,
      elements.missionReviewStep,
      elements.missionMinutesStep
    ].forEach((item) => {
      item?.classList.remove("is-done", "is-locked", "is-current");
      item?.classList.toggle("is-current", item === routeStep);
    });
    renderFoundationRoutePanel(route);
  }

  function passSubjectIds(subjectKey) {
    return [...new Set(TEXTBOOK_CHAPTERS.flatMap(chapter => chapter.ids))].filter(id => {
      const category = DAILY_COVERAGE.category(QUESTIONS[id]);
      return subjectKey === "tax" ? ["tax", "price"].includes(category)
        : subjectKey === "other" ? category === "exempt" : category === subjectKey;
    });
  }

  function subjectSprintSourceContacts(subjectKey) {
    const scope = subjectKey === "tax" ? "taxOther" : subjectKey;
    return new Set(SUBJECT_SPRINT_QUESTIONS
      .filter(question => subjectKey === "tax" ? ["tax", "price"].includes(DAILY_COVERAGE.category(question)) : subjectKey === "other" ? DAILY_COVERAGE.category(question) === "exempt" : question.scopeId === scope)
      .filter((question) => (state.practicalDrill?.history?.[question.id]?.attempts || 0) > 0)
      .map((question) => question.sourceQuestionId)
      .filter(Boolean));
  }

  function subjectSprintSourceRetentionEvidence(subjectKey) {
    const scope = subjectKey === "tax" ? "taxOther" : subjectKey;
    const evidence = new Map();
    const now = new Date();
    SUBJECT_SPRINT_QUESTIONS
      .filter(question => subjectKey === "tax" ? ["tax", "price"].includes(DAILY_COVERAGE.category(question)) : subjectKey === "other" ? DAILY_COVERAGE.category(question) === "exempt" : question.scopeId === scope)
      .forEach((question) => {
        const sourceId = question.sourceQuestionId;
        const history = state.practicalDrill?.history?.[question.id] || {};
        const answeredAt = Date.parse(history.lastAnsweredAt || "") || 0;
        if (!sourceId || !(history.attempts > 0) || !answeredAt) return;
        const candidate = {
          answeredAt,
          retained: ["retained", "durable"].includes(
            BUSINESS_MASTERY.stateFor(history, now)
          )
        };
        const current = evidence.get(sourceId);
        if (!current || candidate.answeredAt > current.answeredAt) {
          evidence.set(sourceId, candidate);
        } else if (candidate.answeredAt === current.answeredAt) {
          evidence.set(sourceId, {
            answeredAt: current.answeredAt,
            retained: current.retained && candidate.retained
          });
        }
      });
    return evidence;
  }

  function subjectRetainedFromLatestEvidence(sourceId, sprintEvidence) {
    const sourceAnsweredAt = lastAnsweredTimestamp(sourceId);
    const sprint = sprintEvidence.get(sourceId);
    const sourceRetained = isRetained(sourceId);
    if (!sprint || sourceAnsweredAt > sprint.answeredAt) return sourceRetained;
    if (sourceAnsweredAt < sprint.answeredAt) return sprint.retained;
    return sourceRetained && sprint.retained;
  }

  function passSubjectMetrics() {
    return Object.fromEntries(["business", "rights", "restrictions", "tax", "other"].map((subjectKey) => {
      const ids = passSubjectIds(subjectKey);
      const sprintContacts = subjectSprintSourceContacts(subjectKey);
      const sprintRetentionEvidence = subjectSprintSourceRetentionEvidence(subjectKey);
      const contacted = ids.filter((id) => isContacted(id) || sprintContacts.has(id)).length;
      return [subjectKey, {
        total: ids.length,
        contacted,
        retained: ids.filter((id) =>
          subjectRetainedFromLatestEvidence(id, sprintRetentionEvidence)
        ).length
      }];
    }));
  }

  function passMockHistory() {
    return (state.mockHistory || []).map((item) => {
      const form = mockFormById(String(item.formId || ""));
      return {
        formId: String(item.formId || ""),
        evidenceClass: mockFormEvidenceClass(form),
        currentLaw: Number(item.evidenceVersion) === INTERNAL_MOCK_EVIDENCE_VERSION &&
          item.lawBaseline === "2026-04-01" &&
          item.examProfile === state.examProfile,
        completedAt: String(item.completedAt || ""),
        total: Number(item.score),
        questionCount: Number(item.questionCount) || examProfileQuestionCount(item.examProfile),
        timed: Number(item.elapsedMs) >= MIN_INTERNAL_MOCK_ELAPSED_MINUTES * 60 * 1000 &&
          Number(item.elapsedMs) <= examProfileDurationMinutes(item.examProfile) * 60 * 1000,
        elapsedMinutes: Number(item.elapsedMs) / 60000,
        dayKey: String(item.dayKey || ""),
        sections: {
          business: Number(item.sectionScores?.business?.correct),
          rights: Number(item.sectionScores?.rights?.correct),
          restrictions: Number(item.sectionScores?.restrictions?.correct),
          tax: Number(item.sectionScores?.tax?.correct),
          other: Number(item.sectionScores?.other?.correct)
        }
      };
    });
  }

  function currentLawGateAttempts() {
    const daySets = CURRENT_LAW_GATE_IDS.map((id) => new Set(
      (Array.isArray(state.questionStats?.[id]?.currentLawGateDayKeys)
        ? state.questionStats[id].currentLawGateDayKeys
        : [])
        .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    ));
    if (!daySets.length) return [];
    return [...daySets[0]]
      .filter((day) => daySets.every((set) => set.has(day)))
      .sort()
      .slice(-8)
      .map((day) => ({
        completedAt: `${day}T21:00:00+09:00`,
        dayKey: day,
        correct: true,
        clusters: [...CURRENT_LAW_GATE_CLUSTERS]
      }));
  }

  function passStudyMinutesHistory() {
    return Object.entries(state.missionLog || {})
      .filter(([day]) => /^\d{4}-\d{2}-\d{2}$/.test(day))
      .map(([day, entry]) => ({
        dayKey: day,
        minutes: boundedInteger(entry?.minutes, 600)
      }));
  }

  function passReadinessSnapshot() {
    if (!PASS_READINESS?.calculatePassReadiness) return null;
    const currentYearFreshness = EXAM_CURRENT_YEAR?.assessAllFreshness
      ? EXAM_CURRENT_YEAR.assessAllFreshness(todayKey())
      : { current: false, failClosed: true, status: "unavailable" };
    const officialReadiness = officialReadinessStats();
    const eligibleTextbookUnits = eligibleFoundationChapters();
    const completedTextbookUnits = eligibleTextbookUnits.filter((chapter) =>
      chapter.ids.every(isContacted)
    ).length;
    return PASS_READINESS.calculatePassReadiness({
      officialInitialAvailable: !officialInitialHold(officialReadiness),
      todayKey: todayKey(),
      examProfile: state.examProfile,
      dailyAvailableMinutes: DAILY_STUDY_MINUTES,
      subjects: passSubjectMetrics(),
      mockHistory: passMockHistory(),
      officialTransferHistory: {
        initialCount: officialReadiness.initial.length,
        latestThreeInitial: officialReadiness.latestThree.map((attempt) => ({
          examId: String(attempt.examId || ""),
          dayKey: String(attempt.startedDayKey || localDateKey(attempt.completedAt) || ""),
          score50: (Number(attempt.score) * 50) / officialExamQuestionCountFor(attempt)
        }))
      },
      textbookFirstPass: {
        totalUnits: eligibleTextbookUnits.length,
        completedUnits: completedTextbookUnits,
        minutesPerUnit: PASS_READINESS.FIRST_PASS_UNIT_MINUTES || 12
      },
      currentLawGate: { attempts: currentLawGateAttempts() },
      studyMinutesHistory: passStudyMinutesHistory(),
      currentYearFreshness,
      // RETIO過去問は当時法の採点。現行法の確認は専用ゲートで分ける。
      officialHistory: []
    });
  }

  function studyTimestamps() {
    return [
      ...Object.values(state.questionStats || {}).map((item) => item?.lastAnsweredAt),
      ...Object.values(state.practicalDrill?.history || {}).map((item) => item?.lastAnsweredAt),
      ...Object.values(state.calculationDrill?.history || {}).map((item) => item?.lastAnsweredAt),
      ...(state.mockHistory || []).map((item) => item?.completedAt),
      ...(state.officialExamHistory || []).map((item) => item?.completedAt)
    ];
  }

  function latestStudyTimestamp() {
    return studyTimestamps().filter((value) => Number.isFinite(Date.parse(value)))
      .sort((left, right) => Date.parse(right) - Date.parse(left))[0] || "";
  }

  function nextPassThemeChapter(themeKey) {
    const lane = themeKey === "tax-other" ? nextTaxPriceLane() : null;
    const path = nextPathUnit(pathChapter());
    return [path, ...TEXTBOOK_CHAPTERS].find(chapter => chapter?.ids.some(id =>
      DAILY_COVERAGE.eligible(QUESTIONS[id], state.examProfile) &&
      (lane ? DAILY_COVERAGE.category(QUESTIONS[id]) === lane.category : chapter.sectionId === themeKey) && !isContacted(id)
    )) || null;
  }

  function passThemeScope(themeKey) {
    return ["tax-other", "tax"].includes(themeKey) ? "taxOther" : themeKey;
  }

  function businessAnsweredTodayIds() {
    return BUSINESS_HARD_QUESTION_IDS.filter((id) =>
      localDateKey(state.practicalDrill?.history?.[id]?.lastAnsweredAt) === todayKey()
    );
  }

  function businessAnswersToday() {
    return businessAnsweredTodayIds().length;
  }

  function answeredTodaySourceIds(category) {
    const ids = new Set(TEXTBOOK_CHAPTERS.flatMap(chapter => chapter.ids).filter(id =>
      DAILY_COVERAGE.category(QUESTIONS[id]) === category && answeredToday(id)
    ));
    SUBJECT_SPRINT_QUESTIONS.filter(q => DAILY_COVERAGE.category(q) === category &&
      localDateKey(state.practicalDrill?.history?.[q.id]?.lastAnsweredAt) === todayKey()
    ).forEach(q => ids.add(q.sourceQuestionId));
    return ids;
  }

  function nextTaxPriceLane() {
    const counts = Object.fromEntries(DAILY_COVERAGE.lanes(state.examProfile).map(lane => [lane.category, answeredTodaySourceIds(lane.category).size]));
    return DAILY_COVERAGE.nextLane(state.examProfile, counts);
  }

  function themeAnswersToday(themeKey) {
    if (themeKey === "tax-other") {
      const counts = Object.fromEntries(DAILY_COVERAGE.lanes(state.examProfile).map(lane => [lane.category, answeredTodaySourceIds(lane.category).size]));
      return DAILY_COVERAGE.completedCount(state.examProfile, counts);
    }
    if (themeKey === "mock") {
      const completed = [...(state.mockHistory || [])].filter(item => localDateKey(item.completedAt) === todayKey() && normalizeExamProfile(item.examProfile) === state.examProfile).sort((a,b) => (Date.parse(b.completedAt)||0)-(Date.parse(a.completedAt)||0))[0];
      return completed ? Math.min(examProfileQuestionCount(state.examProfile), Number(completed.questionCount)||examProfileQuestionCount(completed.examProfile)) : 0;
    }
    return answeredTodaySourceIds(themeKey === "other" ? "exempt" : themeKey).size;
  }

  function shortSundayAnswersToday() {
    const baseIds = TEXTBOOK_CHAPTERS
      .filter((chapter) => chapter.sectionId !== "business")
      .flatMap((chapter) => chapter.ids);
    const baseCount = [...new Set(baseIds)].filter(answeredToday).length;
    const sprintCount = SUBJECT_SPRINT_QUESTIONS.filter((question) =>
      localDateKey(state.practicalDrill?.history?.[question.id]?.lastAnsweredAt) === todayKey()
    ).length;
    return baseCount + sprintCount;
  }

  function shortSundayScope(snapshot) {
    const priority = ["rights", "restrictions", "tax", "other"];
    const key = priority.find((candidate) =>
      snapshot?.unmeasuredSubjectKeys?.includes(candidate) || snapshot?.weakSubjectKeys?.includes(candidate)
    ) || "rights";
    return key === "tax" ? "taxOther" : key;
  }

  function nextThemeSprintPlan(themeKey) {
    const lane = themeKey === "tax-other" ? nextTaxPriceLane() : null;
    if (lane) return { scope: lane.scope, topic: lane.topic, size: lane.target - answeredTodaySourceIds(lane.category).size, categoryLabel: lane.label };
    const left = themeKey === "tax-other" ? 0 : 8 - themeAnswersToday(themeKey);
    return { scope: passThemeScope(themeKey), topic: "", size: left > 0 ? left : 8,
      additional: left <= 0, categoryLabel: themeKey === "tax-other" ? "税" : "" };
  }

  function nextMockFormId() {
    const candidateForms = CASE_FORMS;
    const counts = new Map(candidateForms
      .map((form) => [form.id, 0]));
    (state.mockHistory || []).forEach((item) => {
      if (item.examProfile === state.examProfile && counts.has(item.formId)) {
        counts.set(item.formId, counts.get(item.formId) + 1);
      }
    });
    return [...counts.entries()].sort((left, right) => left[1] - right[1] || left[0].localeCompare(right[0]))[0]?.[0] || "case-form-2026-a";
  }

  function setPassCommandAction(button, action, label, { scope = "", unitId = "", size = 0, topic = "" } = {}) {
    if (!button) return;
    button.dataset.routeAction = "";
    button.dataset.commandAction = action;
    button.dataset.scopeId = scope;
    button.dataset.unitId = unitId;
    button.dataset.topicId = topic;
    button.dataset.sessionSize = String(Math.max(0, Math.trunc(Number(size) || 0)));
    button.textContent = label;
  }

  function startPassFoundationChapter(unitId) {
    if (!window.TAKKEN_QUEST_PROVIDER.canStart()) return;
    const chapter = TEXTBOOK_CHAPTERS.find((item) => item.id === unitId);
    if (!chapter) return;
    if (!document.body.dataset.questView) prepareFoundationUnitPlan(chapter);
    const index = CURRICULUM_CHAPTERS.findIndex((item) => item.id === chapter.id);
    if (index >= 0) selectChapter(index, { fromPath: Boolean(document.body.dataset.questView) });
    elements.quizCard?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function startCurrentLawGate() {
    if (!window.TAKKEN_QUEST_PROVIDER.canStart()) return;
    if (resumeReview("lawGate")) return;
    const ids = CURRENT_LAW_GATE_IDS.filter((id) => QUESTIONS[id] && ORDER.includes(id));
    if (ids.length !== CURRENT_LAW_GATE_IDS.length) {
      setTodayCommandStatus("2026改正チェックを読み込めませんでした。", true);
      return;
    }
    startReviewRound("lawGate", ids);
  }

  function startReviewRound(slot, ids) {
    const previous = cloneStateForSync(state);
    rememberChapter();
    const origin = originalPlan();
    state.questFocus = slot;
    state.runMode = "quest";
    state.chapterModeId = "";
    if (slot === "lawGate") state.studyScope = "business";
    state.daily = {
      ...normalizeDailyState(state.daily),
      origin, round: {},
      target: ids.length,
      planIds: ids,
      planMode: "mastery",
      planUnitId: "",
      planScope: state.studyScope
    };
    state.dailyFinishedDate = "";
    state.questCompletion = null;
    state.index = ORDER.indexOf(ids[0]);
    state.answered = null;
    state.activeCutCheck = null;
    state.finished = false;
    if (!saveState()) {
      state = previous;
      return;
    }
    Object.assign(todayQuest, savedDailyQuest());
    setFirstPassUrl(false);
    render();
    elements.quizCard?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function runPassCommandAction(button) {
    const action = button?.dataset?.commandAction || "";
    if (!action) return false;
    if (action === "resume") {
      resumeActiveLearningSession(button === elements.passBusinessAction ? "business" : undefined);
    } else if (action === "guarantee-special") {
      startGuaranteeSpecialSession();
    } else if (action === "business-knock") {
      const remaining = 20 - businessAnswersToday();
      if (remaining > 0) startBusinessKnockSession(remaining, { daily: true });
      else startPostTrainingBusinessKnock();
    } else if (action === "subject-sprint") {
      startSubjectSprint(button.dataset.scopeId, Number(button.dataset.sessionSize) || 0, button.dataset.topicId || "", true);
    } else if (action === "foundation-theme") {
      startPassFoundationChapter(button.dataset.unitId);
    } else if (action === "law-gate") {
      startCurrentLawGate();
    } else if (action === "mock") {
      if (pendingMock()) {
        startMock(state.mock.formId);
        return true;
      }
      const snapshot = passReadinessSnapshot();
      if (["choice", "required-full-mock"].includes(snapshot?.dailyPlan?.mode)) {
        setMissionForDate(todayKey(), { sundayMode: "full-mock" });
        saveState();
      }
      startMock(nextMockFormId());
    } else if (action === "official-exam") {
      if (!state.officialExamSession) {
        elements.officialExamAttemptType.value = "initial";
        renderOfficialExamYearOptions();
      }
      if (elements.passPlanPanel) elements.passPlanPanel.open = true;
      const ledger = document.querySelector(".official-ledger");
      if (ledger) ledger.open = true;
      startOfficialExam();
      window.requestAnimationFrame(() =>
        (elements.officialExamSessionForm?.hidden
          ? elements.officialExamStartButton
          : elements.officialExamSessionForm
        )?.scrollIntoView({ block: "start", behavior: "smooth" })
      );
    } else if (action === "sunday-short") {
      setMissionForDate(todayKey(), { sundayMode: "short-review" });
      saveState();
      const count = businessAnswersToday();
      if (count < 20) {
        if (elements.businessKnockSize) elements.businessKnockSize.value = "20";
        startBusinessKnockSession(Math.max(1, 20 - count), { daily: true });
      } else {
        startSubjectSprint(
          button.dataset.scopeId || shortSundayScope(passReadinessSnapshot()),
          Number(button.dataset.sessionSize) || Math.max(1, 8 - shortSundayAnswersToday()), "", true
        );
      }
    }
    return true;
  }

  function changeExamProfile() {
    const requested = normalizeExamProfile(elements.examProfileSelect?.value);
    if (requested === state.examProfile) return;
    const notice = (message) => {
      elements.examProfileSelect.value = state.examProfile;
      elements.examProfileNotice.textContent = message;
      setTodayCommandStatus(message, true);
    };
    const active = activeLearningSession();
    if (active && active.kind !== "practical") return notice(`${active.label}を終えてから受験区分を変更してください。`);
    if (pendingMock() && !window.confirm("中断した模試の解答を破棄して受験区分を変更しますか？")) {
      return notice("受験区分は変更せず、模試の続きを残しました。");
    }
    const previous = cloneStateForSync(state);
    state.examProfile = requested;
    if (!state.mock.finalized) state.mock = createMockState("", requested);
    if (state.questFocus === "mock") state.questFocus = "";
    if (!saveState()) {
      state = previous;
      return notice("保存できなかったため、変更を取り消しました。");
    }
    elements.examProfileNotice.textContent = "";
    if (PUBLIC_STATIC_MODE) Object.assign(todayQuest, state.daily.planIds.length ? savedDailyQuest() : publicTodayQuest(false));
    renderQuestPanel();
    renderPassPlan();
    renderBusinessKnock();
    setTodayCommandStatus(
      requested === EXAM_PROFILE_FIVE_EXEMPT
        ? "登録講習修了者の45問・110分へ切り替えました。問46〜50は合格判定から除外します。"
        : "一般受験の50問・120分へ切り替えました。"
    );
  }

  function renderPassReadinessTodayCommand(mission) {
    const snapshot = passReadinessSnapshot();
    if (!snapshot?.valid) {
      renderFoundationTodayCommand(mission);
      return;
    }
    const theme = snapshot.dailyPlan.theme;
    const session = activeLearningSession();
    const businessDoneCount = businessAnswersToday();
    const businessDone = businessDoneCount >= 20;
    const themeCount = themeAnswersToday(theme.key);
    const themeTarget = theme.key === "mock"
      ? snapshot.examProfile.questions
      : theme.key === "tax-other"
        ? state.examProfile === EXAM_PROFILE_FIVE_EXEMPT ? 6 : 12
        : 8;
    const themeDone = themeCount >= themeTarget;
    const minutesDone = mission.minutes >= PASS_MIN_DAILY_MINUTES;
    const nextChapter = snapshot.finalStretch?.active ? null : nextPassThemeChapter(theme.key);
    const sundayDay = ["choice", "required-full-mock"].includes(snapshot.dailyPlan.mode);
    const fullMeasurementRequired = snapshot.dailyPlan.mode === "required-full-mock";
    const measured = sundayDay && officialInitialDoneToday();
    const officialMeasurementRequired = measured ||
      (fullMeasurementRequired && snapshot.dailyPlan.requiredMeasurement === "official-transfer");
    // New evidence gaps override saved Sunday shortcuts.
    const sundayMode = sundayDay
      ? fullMeasurementRequired || measured || themeDone ? "full-mock" : mission.sundayMode
      : "";
    const shortCount = sundayDay ? shortSundayAnswersToday() : 0;
    const mockDone = sundayDay && (officialMeasurementRequired ? measured : themeDone);
    const taskWorkDone = sundayDay
      ? sundayMode === "full-mock" ? mockDone : sundayMode === "short-review" && businessDone && shortCount >= 8
      : businessDone && themeDone;
    const completed = taskWorkDone && (sundayMode === "full-mock" || minutesDone);
    // 別の練習を中断しても、日曜の選択肢や時間入力を置き換えない。
    const active = session?.kind === "practical" && (taskWorkDone || (sundayDay && !sundayMode)) ? null : session;
    let primary;
    let secondary = null;
    if (active) {
      primary = { action: "resume", label: activeResumeLabel(active) };
    } else if (sundayDay && fullMeasurementRequired) {
      primary = officialMeasurementRequired
        ? { action: "official-exam", label: `公式未見${snapshot.examProfile.questions}問・${snapshot.examProfile.minutes}分を開始` }
        : { action: "mock", label: `事例実戦A ${snapshot.examProfile.questions}問・${snapshot.examProfile.minutes}分を開始` };
    } else if (sundayDay && !sundayMode) {
      primary = {
        action: "mock",
        label: `本試験${snapshot.examProfile.questions}問・${snapshot.examProfile.minutes}分（今日はこれだけ）`
      };
      secondary = {
        action: "sunday-short",
        label: "短縮75–90分（業法20＋弱点8）",
        scope: shortSundayScope(snapshot)
      };
    } else if (sundayDay && sundayMode === "full-mock") {
      primary = { action: "mock", label: `本試験${snapshot.examProfile.questions}問を開始` };
    } else if (sundayDay && sundayMode === "short-review") {
      primary = !businessDone
        ? { action: "sunday-short", label: `残り${20 - businessDoneCount}問をノック開始`, scope: shortSundayScope(snapshot) }
        : { action: "sunday-short", label: `弱点補強 残り${Math.max(0, 8 - shortCount)}問`, scope: shortSundayScope(snapshot) };
    } else {
      const plan = nextThemeSprintPlan(theme.key);
      primary = !businessDone
        ? { action: "business-knock", label: `残り${20 - businessDoneCount}問をノック開始` }
        : nextChapter
          ? { action: "foundation-theme", label: `${theme.label}の未接触単元へ`, unitId: nextChapter.id }
          : {
              action: "subject-sprint",
              label: `${plan.categoryLabel || theme.label}を${plan.additional ? "追加で" : ""}${plan.size}問補強`,
              ...plan
            };
      // Only the weekday plan requires business law before the daily subject.
      secondary = null;
    }

    elements.todayCommandKicker.textContent = snapshot.finalStretch?.active
      ? `本試験（暫定）まで${snapshot.daysToExam}日・${snapshot.finalStretch.label}`
      : `D-${snapshot.daysToExam}（暫定）・${FIRST_PASS_DEADLINE_LABEL}まで高速一周`;
    elements.todayCommandTitle.textContent = active
      ? active.label
      : !businessDone && (!sundayDay || sundayMode === "short-review")
        ? `今日の宅建業法 残り${20 - businessDoneCount}問`
      : completed
        ? sundayDay && sundayMode === "full-mock" ? "本試験形式を完了" : "最低75分ライン完了"
        : taskWorkDone ? "問題は完了。今日の学習時間を記録"
        : primary.label;
    elements.todayCommandText.textContent = active
      ? "途中セットを上書きせず、保存位置から終わらせて次へ進みます。"
      : sundayDay
        ? measured ? "今日の公式初見は採点済みです。誤答と迷った問題を確認しましょう。"
          : fullMeasurementRequired
          ? officialMeasurementRequired
            ? `公式未見3試験回の転移証拠が未達です。今日は公式${snapshot.examProfile.questions}問を本試験時間で測り、短縮復習では完了にしません。`
            : `全45単元の一周が未完了です。今日は事例実戦Aを本試験時間で解き、誤答と未測定の論点を確認します。`
          : sundayMode === "full-mock"
            ? `${snapshot.examProfile.questions}問・${snapshot.examProfile.minutes}分だけに集中します。業法ノックは今日は必須にしません。途中保存できます。`
          : sundayMode === "short-review"
            ? "今日は短縮ルートだけ。宅建業法20問と非業法の弱点8問を、最低75分・標準90分で終えます。"
            : "今日は二者択一です。本試験形式か短縮復習のどちらか一方だけを選びます。"
        : businessDone && themeDone
          ? "今日の問題数を満たしました。実際に使った合計時間を入力します。誤答の再テストは翌日以降にも行います。"
          : `${snapshot.dailyPlan.businessKnock.label}→${theme.label}${themeTarget}問→誤答・迷いの回収。${snapshot.finalStretch?.active ? snapshot.finalStretch.note : "分からなかった箇所だけ教科書へ戻ります。"}`;
    elements.todayCommandPanel.classList.toggle("is-complete", completed);
    setPassCommandAction(elements.todayCommandStartButton, primary.action, primary.label, primary);
    elements.todayCommandStartButton.hidden = !active && (completed || (!sundayDay && businessDone && themeDone) || (sundayDay && sundayMode === "short-review" && businessDone && shortCount >= 8));
    elements.todayCommandPracticalButton.hidden = !secondary;
    if (secondary) setPassCommandAction(elements.todayCommandPracticalButton, secondary.action, secondary.label, secondary);
    elements.todayCommandCalculationButton.hidden = true;
    // Keep the historical 20-question ledger separate from current-law scoring.
    elements.todayCommandOfficialActions.hidden = !foundationCoverageComplete() || Boolean(active);
    const reviewNow = !state.officialExamSession && mission.officialQuestions && !mission.reviewed;
    elements.todayCommandReviewActions.hidden = !reviewNow;
    if (reviewNow) renderMissionReviewInputs(mission, 3);
    elements.todayCommandMinutesActions.hidden = completed || !taskWorkDone || minutesDone || sundayMode === "full-mock";
    if (elements.missionMinutesButton) elements.missionMinutesButton.textContent = "学習時間を保存";
    if (elements.missionMinutesInput && document.activeElement !== elements.missionMinutesInput) {
      elements.missionMinutesInput.value = String(mission.minutes);
    }
    elements.missionBattleLabel.textContent = sundayDay ? "日曜モード" : "業法ノック";
    elements.missionBattleStatus.textContent = sundayDay
      ? fullMeasurementRequired
        ? officialMeasurementRequired ? "公式初見必須" : "事例演習"
        : sundayMode === "full-mock" ? "本試験形式" : sundayMode === "short-review" ? "短縮復習" : "未選択"
      : `解答済 ${Math.min(20, businessDoneCount)} / 20`;
    elements.missionOfficialLabel.textContent = sundayDay
      ? sundayMode === "full-mock"
        ? officialMeasurementRequired ? `公式未見${snapshot.examProfile.questions}問` : `事例実戦${snapshot.examProfile.questions}問`
        : "業法20＋弱点8"
      : theme.label;
    elements.missionOfficialStatus.textContent = sundayDay
      ? sundayMode === "full-mock"
        ? officialMeasurementRequired
          ? measured ? "本日分を採点済み" : "未測定"
          : `解答済 ${Math.min(themeTarget, themeCount)} / ${themeTarget}`
        : `業法 ${Math.min(20, businessDoneCount)} / 20・弱点 ${Math.min(8, shortCount)} / 8`
      : `解答済 ${Math.min(themeTarget, themeCount)} / ${themeTarget}`;
    elements.missionReviewLabel.textContent = "セット内誤答";
    elements.missionReviewStatus.textContent = sundayDay && sundayMode === "full-mock"
      ? mockDone ? "採点済み" : "採点後に確認"
      : taskWorkDone ? "回収済み" : "各セットで再出題";
    elements.missionMinutesLabel.textContent = "最低75分 / 標準90分";
    elements.missionMinutesStatus.textContent = sundayMode === "full-mock"
      ? `${mission.minutes}分・模試完了で日課完了`
      : `${mission.minutes}分 / 最低${PASS_MIN_DAILY_MINUTES}分`;
    elements.missionMinutesStep.disabled = !taskWorkDone || minutesDone || sundayMode === "full-mock";
    elements.missionMinutesStep.dataset.action = taskWorkDone && !minutesDone && sundayMode !== "full-mock" ? "minutes" : "";
    elements.missionMinutesStep.setAttribute("aria-label", "今日の合計学習時間を入力する");
    const currentIndex = sundayDay
      ? !sundayMode ? 0 : !taskWorkDone ? 1 : sundayMode !== "full-mock" && !minutesDone ? 3 : -1
      : !businessDone ? 0 : !themeDone ? 1 : !minutesDone ? 3 : -1;
    const steps = [
      [elements.missionBattleStep, sundayDay ? Boolean(sundayMode) : businessDone, 0],
      [elements.missionOfficialStep, sundayDay ? taskWorkDone : themeDone, 1],
      [elements.missionReviewStep, taskWorkDone, 2],
      [elements.missionMinutesStep, sundayMode === "full-mock" ? mockDone : minutesDone, 3]
    ];
    elements.dailyMissionStatus.textContent = sundayDay && sundayMode !== "short-review"
      ? `${mockDone ? 1 : 0} / 1`
      : `${steps.filter(([, done]) => done).length} / ${steps.length}`;
    elements.dailyMissionSummary.textContent = completed
      ? mockDone ? "本試験形式を完了" : `本日完了・${mission.minutes}分`
      : taskWorkDone ? "学習時間を記録" : elements.todayCommandTitle.textContent;
    steps.forEach(([item, done, index]) => {
      item?.classList.toggle("is-done", done);
      item?.classList.toggle("is-current", currentIndex === index);
      item?.classList.toggle("is-locked", currentIndex >= 0 && index > currentIndex);
    });
    renderOfficialDrillPanel(mission, 0);
  }

  function renderTodayCommand({
    mission,
    battleDone,
    officialDone,
    reviewDone,
    minutesDone,
    pendingReview
  }) {
    if (!elements.todayCommandPanel) return;
    const spacedDue = spacedReviewIds().length;
    const resumeSpaced = state.daily.planMode === "spaced" && Boolean(nextDailyQuestId());
    elements.todaySpacedReviewCount.textContent = `忘れかけ（復習期限）${spacedDue}問`;
    elements.todaySpacedReviewButton.hidden = Boolean(activeLearningSession()) || !(spacedDue || resumeSpaced);
    elements.todaySpacedReviewButton.textContent = resumeSpaced ? "期限の復習の続きを解く" : "期限の復習から始める";
    if (PASS_READINESS?.calculatePassReadiness && !(pendingReview?.date < todayKey())) {
      renderPassReadinessTodayCommand(mission);
      return;
    }
    if (!foundationCoverageComplete() && !pendingReview) {
      renderFoundationTodayCommand(mission);
      return;
    }
    const reviewDebt = (battleDone || pendingReview?.mission.officialDrill?.completed) && pendingReview?.date < todayKey()
      ? pendingReview
      : null;
    const commandMission = reviewDebt?.mission || mission;
    const step = reviewDebt
      ? 3
      : !battleDone
        ? 1
        : !officialDone
        ? 2
        : !reviewDone
          ? 3
          : !minutesDone
            ? 4
            : 5;
    const target = dailyQuestIds().length || DAILY_TARGET;
    const done = Math.min(dailyQuestDoneCount(), target);
    const remainingMinutes = Math.max(0, PASS_MIN_DAILY_MINUTES - mission.minutes);
    const reviewTargets = commandMission.officialDrill?.reviewTargets || [];
    const drillDefinition = officialDrillDefinitionFor(commandMission.officialDrill);
    const command = step === 1
      ? {
          kicker: "今やる・STEP 1 / 4",
          title: "固定10問を解く",
          text: isMockMode()
            ? "模試を中断して日課へ戻り、各問の「こう解く」と全肢理由を読んで進む。"
            : `残り${Math.max(0, target - done)}問。解答後に「こう解く」と全肢理由を読み、次へ進む。`
        }
      : step === 2
        ? {
            kicker: "今やる・STEP 2 / 4",
            title: `${drillDefinition.label}を35分で解く`,
            text: `${drillDefinition.questionRange}を検索なしで解き、全20問に「根拠あり／消去法・勘」を付けて採点する。`
          }
        : step === 3
          ? {
              kicker: reviewDebt
                ? `持越し解除・${reviewDebt.date}`
                : "今やる・STEP 3 / 4",
              title: reviewTargets.length
                ? `${reviewDebt ? "未復習" : "誤答・根拠なし"}${reviewTargets.length}件を1行化する`
                : `${reviewDebt ? "未復習の" : ""}再現ルールを1行化する`,
              text: reviewTargets.length
                ? `${reviewDebt ? `${reviewDebt.date}の` : ""}${reviewTargets.map((number) => `問${number}`).join("・")}を、それぞれ「原因 → 次回ルール」で保存する。`
                : `${reviewDebt ? `${reviewDebt.date}の結果について、` : ""}次回も再現するための確認順を1行で保存する。`
            }
          : step === 4
            ? {
                kicker: "今やる・STEP 4 / 4",
                title: `最低75分まであと${remainingMinutes}分`,
                text: `今日は${mission.minutes}分。実際の合計学習時間を入力し、75分で日課完了、90分で標準達成にする。`
              }
            : {
                kicker: "今日の作戦・4 / 4",
                title: "最低75分ライン完了",
                text: `固定10問・公式20問・誤答1行・合計${mission.minutes}分を記録済み。${mission.minutes < DAILY_STUDY_MINUTES ? "余力があれば標準90分まで伸ばせます。" : "標準90分も達成しました。"}`
              };

    elements.todayCommandKicker.textContent = command.kicker;
    elements.todayCommandTitle.textContent = command.title;
    elements.todayCommandText.textContent = command.text;
    elements.todayCommandPracticalButton.hidden = true;
    elements.todayCommandCalculationButton.hidden = true;
    elements.missionBattleLabel.textContent = "固定10問";
    elements.missionOfficialLabel.textContent = "公式問題20問";
    elements.missionReviewLabel.textContent = "誤答を1行化";
    elements.missionMinutesLabel.textContent = "最低75分 / 標準90分";
    elements.missionMinutesStep.disabled = step !== 4;
    elements.missionMinutesStep.dataset.action = step === 4 ? "minutes" : "";
    elements.missionMinutesStep.setAttribute("aria-label", step === 4
      ? "今日の合計学習時間を入力する"
      : "合計学習時間の記録");
    elements.todayCommandPanel.classList.toggle("is-complete", step === 5);
    elements.todayCommandStartButton.hidden = step !== 1;
    elements.todayCommandStartButton.dataset.commandAction = "";
    elements.todayCommandStartButton.dataset.routeAction = "";
    elements.todayCommandStartButton.dataset.unitId = "";
    elements.todayCommandStartButton.dataset.scopeId = "";
    elements.todayCommandStartButton.textContent = isMockMode()
      ? "模試を中断して固定10問へ"
      : done
        ? `残り${Math.max(0, target - done)}問を続ける`
        : "固定10問を始める";
    elements.todayCommandOfficialActions.hidden = step !== 2;
    elements.todayCommandReviewActions.hidden = step !== 3;
    elements.todayCommandMinutesActions.hidden = step !== 4;
    if (elements.missionMinutesButton) elements.missionMinutesButton.textContent = "75分以上を記録";
    renderMissionReviewInputs(commandMission, step);
    renderOfficialDrillPanel(commandMission, reviewDebt ? 0 : step);
    if (elements.missionMinutesInput && document.activeElement !== elements.missionMinutesInput) {
      elements.missionMinutesInput.value = String(mission.minutes);
    }

    [
      [elements.missionBattleStep, battleDone, 1],
      [elements.missionOfficialStep, officialDone, 2],
      [elements.missionReviewStep, reviewDone, 3],
      [elements.missionMinutesStep, minutesDone, 4]
    ].forEach(([item, doneState, itemStep]) => {
      if (!item) return;
      item.classList.toggle("is-done", doneState);
      item.classList.toggle("is-current", step === itemStep);
      item.classList.toggle("is-locked", step < itemStep && step !== 5);
    });
    if (reviewDebt) {
      elements.missionOfficialStep?.classList.add("is-locked");
      elements.missionReviewStep?.classList.add("is-current");
      elements.missionReviewStep?.classList.remove("is-locked");
    }
  }

  function renderPassReadinessCard(snapshot = passReadinessSnapshot()) {
    if (!elements.passReadinessCard || !snapshot) return;
    if (elements.examProfileSelect && document.activeElement !== elements.examProfileSelect) {
      elements.examProfileSelect.value = state.examProfile;
    }
    if (elements.currentYearExamProfileNote) {
      elements.currentYearExamProfileNote.textContent = state.examProfile === EXAM_PROFILE_FIVE_EXEMPT
        ? "登録講習修了者モード：問1〜45・110分。問46〜50（その他5問）は合格安定判定に含めません。"
        : "一般受験モード：全50問・120分。問46〜50も含めて判定します。";
    }
    if (elements.passTimeAllocation) {
      elements.passTimeAllocation.textContent = examProfileTimeAllocation(state.examProfile);
    }
    if (snapshot.reason === "exam-window-closed") {
      elements.passReadinessKicker.textContent = `${EXAM_PLAN.year}年の合格準備`;
      elements.passReadinessTitle.textContent = `${EXAM_PLAN.year}年の判定期間は終了`;
      elements.passReadinessPace.textContent = "科目別目標は参考";
      elements.passReadinessNote.textContent = "科目別の演習や本番形式で引き続き弱点を確認できます。";
    }
    const metrics = passSubjectMetrics();
    const latestMock = latestMockAttempt();
    const targetByKey = Object.fromEntries(snapshot.targets.subjects.map((subject) => [subject.key, subject]));
    const elementByKey = {
      business: elements.passSubjectBusiness,
      rights: elements.passSubjectRights,
      restrictions: elements.passSubjectRestrictions,
      tax: elements.passSubjectTax,
      other: elements.passSubjectOther
    };
    Object.entries(elementByKey).forEach(([key, element]) => {
      if (!element) return;
      const score = Number(latestMock?.sectionScores?.[key]?.correct);
      const target = targetByKey[key];
      const article = element.closest("article");
      article.hidden = !target;
      if (!target) return;
      const measured = Number.isInteger(score) && score >= 0;
      element.textContent = measured
        ? `${score} / ${target.questions} → 目標${target.target}`
        : `未測定 → 目標${target.target}`;
      article.dataset.state = !measured ? "unmeasured" : score >= target.target ? "target" : "gap";
      const small = article.querySelector("small");
      if (small) {
        small.textContent = `接触 ${metrics[key].contacted}/${metrics[key].total}・定着 ${metrics[key].retained}/${metrics[key].total}`;
      }
    });

    if (!snapshot.valid) {
      elements.passReadinessStatus.textContent = "合格準備の判定期間外です。模試の結果は引き続き記録できます。";
      elements.passReadinessStatus.classList.remove("is-urgent");
      renderPlanActions(snapshot);
      return;
    }
    const textbookPlan = snapshot.firstPass.textbook;
    const remainingUnits = textbookPlan.remainingUnits ??
      TEXTBOOK_CHAPTERS.filter((chapter) => chapter.ids.some((id) => !isContacted(id))).length;
    const passDays = textbookPlan.daysRemainingInclusive;
    const unitPace = textbookPlan.requiredUnitsPerDay ?? remainingUnits;
    const latestAt = latestStudyTimestamp();
    const staleDays = latestAt ? daysBetween(localDateKey(latestAt), todayKey()) : -1;
    elements.passReadinessKicker.textContent = snapshot.finalStretch?.active
      ? `${EXAM_DATE_LABEL} 本試験まで${snapshot.daysToExam}日・${snapshot.finalStretch.label}`
      : `${FIRST_PASS_DEADLINE_LABEL} 一周締切${passDays > 0 ? `まで${passDays}日` : "超過"}`;
    elements.passReadinessPace.textContent = snapshot.finalStretch?.active
      ? `基礎の未接触${remainingUnits}単元・今日は1テーマ8〜12問から補修`
      : remainingUnits
      ? `残り${remainingUnits}単元・今日${Math.max(1, unitPace)}単元（最低${textbookPlan.requiredMinutesPerDay ?? "?"}分）`
      : "一周接触済み";
    elements.passReadinessTitle.textContent = snapshot.timed50.stable
      ? "公式初見3回と現行法確認を通過"
      : latestMock
        ? `事例実戦 ${latestMock.score}/${snapshot.targets.questions}・本試験対応力は公式初見で確認`
        : `事例実戦${snapshot.targets.questions}問は未測定。公式初見の合格証拠とは別枠`;
    elements.passReadinessNote.textContent = snapshot.finalStretch?.active
      ? `${snapshot.finalStretch.note} 基礎一周の完了を待たず公式未見を測定します。内部演習の点数は本試験の得点証拠に混ぜません。`
      : textbookPlan.status === "infeasible"
      ? `現在の残数では最低${textbookPlan.requiredMinutesPerDay}分/日が必要です。90分枠のまま「${FIRST_PASS_DEADLINE_LABEL}完了」とは表示せず、未接触単元を最優先にします。`
      : staleDays > 1
      ? `最終学習から${staleDays}日空いています。今日は未接触を減らしつつ、業法20問で再起動します。`
      : `演習目標は${snapshot.targets.total}/${snapshot.targets.questions}。内部演習は弱点診断用です。未測定は弱点と決めつけず、公式初見の結果と現行法確認を分けて扱います。`;
    const mockEvidence = snapshot.timed50.mock;
    const officialEvidence = snapshot.timed50.officialTransfer;
    const formEvidenceLabel = "弱点診断用・合格証拠対象外";
    const lawEvidenceLabel = snapshot.currentLawGate.passed
      ? "通過"
      : snapshot.currentLawGate.validAttemptCount < 2
        ? `${snapshot.currentLawGate.validAttemptCount}/2`
        : !snapshot.currentLawGate.recentEnough
          ? "要再確認（両日14日以内）"
          : "条件未達";
    const officialEvidenceLabel = officialEvidence.passed
      ? `通過（平均${officialEvidence.mean.toFixed(1)}・最低${officialEvidence.minimum.toFixed(1)}）`
      : officialEvidence.futureDated
        ? "要再測定（未来日付を除外）"
        : officialEvidence.validAttemptCount < 3
          ? `${officialEvidence.validAttemptCount}/3試験回`
          : officialEvidence.distinctExamCount < 3 || officialEvidence.distinctDayCount < 3
            ? "要再測定（別3試験回・別3日）"
            : officialEvidence.status === "stale"
              ? `40点以上・再確認待ち（最新14日以内・3回21日以内。平均${officialEvidence.mean.toFixed(1)}・最低${officialEvidence.minimum.toFixed(1)}）`
              : `得点未達（平均${officialEvidence.mean.toFixed(1)}・最低${officialEvidence.minimum.toFixed(1)}）`;
    const excludedMockNote = mockEvidence.excludedTimedCount > 0
      ? `・旧フォーム履歴 ${mockEvidence.excludedTimedCount}回は安定判定外`
      : "";
    const capacity = snapshot.capacity;
    const timeEvidence = capacity.verified ? "確認済" : capacity.observedDays >= capacity.requiredObservedDays
      ? `直近7日で${capacity.observedDays}日・中央値${capacity.medianMinutes}分（目標${capacity.minimumMedianMinutes}分）`
      : `${capacity.observedDays}/${capacity.requiredObservedDays}日`;
    elements.passReadinessStatus.textContent = snapshot.timed50.stable && snapshot.currentYearFreshness.passed && snapshot.capacity.verified
      ? "公式初見の別3試験回・別3日、改正確認2日、当年資料、直近7日の学習時間を確認済み。合格を保証する表示ではありません。"
      : `内部演習 ${formEvidenceLabel}${excludedMockNote}・公式初見 ${officialEvidenceLabel}・改正確認 ${lawEvidenceLabel}・当年資料 ${snapshot.currentYearFreshness.passed ? "確認済" : "要再確認"}・学習時間 ${timeEvidence}`;
    elements.passReadinessStatus.classList.toggle("is-urgent", snapshot.urgent || remainingUnits > 0);
    renderPlanActions(snapshot, remainingUnits);
  }

  function renderPlanActions(snapshot, remainingUnits) {
    const active = activeLearningSession("business");
    const locked = !window.TAKKEN_QUEST_PROVIDER.canStart();
    const theme = snapshot.dailyPlan?.theme;
    const measured = officialInitialDoneToday();
    const remainingBusiness = 20 - businessAnswersToday();
    const nextChapter = !theme || snapshot.finalStretch?.active ? null : nextPassThemeChapter(theme.key);
    setPassCommandAction(
      elements.passBusinessAction,
      active ? "resume" : "business-knock",
      active ? activeResumeLabel(active) : remainingBusiness <= 0 ? "宅建業法を追加で20問"
        : remainingBusiness === 20 ? "宅建業法を20問ノック" : `宅建業法・残り${remainingBusiness}問`
    );
    if (elements.passThemeAction) elements.passThemeAction.hidden = !theme;
    if (theme && elements.passThemeAction) {
      const themeAction = theme.key === "mock"
        ? snapshot.dailyPlan.requiredMeasurement === "official-transfer" ? "official-exam" : "mock"
        : nextChapter ? "foundation-theme" : "subject-sprint";
      const plan = nextThemeSprintPlan(theme.key);
      const saved = themeAction === "subject-sprint" && drillFor(sprintSlot(plan.scope, subjectSprintTopicDefinition(plan.scope, plan.topic)));
      setPassCommandAction(elements.passThemeAction, themeAction,
        theme.key === "mock" ? `今日の${snapshot.examProfile.questions}問・${snapshot.examProfile.minutes}分へ`
          : nextChapter ? `${theme.label}の未接触単元へ`
          : saved ? `${subjectSprintSessionTopic(saved)?.label || theme.label}を再開`
          : `${plan.categoryLabel || theme.label}を${plan.additional ? "追加で" : ""}${plan.size}問補強`,
        {
          ...plan,
          unitId: nextChapter?.id || "",
          ...(theme.key === "mock" ? { size: 0 } : {})
        });
      const completed = theme.key === "mock" && (measured ||
        (themeAction === "mock" && themeAnswersToday("mock") >= snapshot.examProfile.questions));
      if (completed) setPassCommandAction(elements.passThemeAction, "", "今日の測定は完了");
      elements.passThemeAction.disabled = locked || completed;
    }
    const officialActionNeeded = !measured && snapshot.valid && (snapshot.finalStretch?.active || remainingUnits === 0) &&
      !snapshot.timed50.officialTransfer.passed && !officialInitialHold(officialReadinessStats());
    setPassCommandAction(
      elements.passMockAction,
      officialActionNeeded ? "official-exam" : "mock",
      officialActionNeeded
        ? `公式未見${snapshot.examProfile.questions}問を本試験時間で測る`
        : `令和実戦${snapshot.examProfile.questions}問で現在地を測る`
    );
    if (elements.passMockAction) elements.passMockAction.disabled = locked;
    setPassCommandAction(elements.questExamStart, state.officialExamSession ? "resume" : "mock",
      state.officialExamSession ? activeResumeLabel(active) : pendingMock()
        ? `模試の続きから再開（${state.mock.position + 1}問目）` : `令和実戦${snapshot.examProfile.questions}問を始める`);
    elements.questExamResult.hidden = !state.mock.finalized || Boolean(state.officialExamSession);
    setPassCommandAction(
      elements.passLawGateAction,
      "law-gate",
      !snapshot.valid ? "2026改正2問を復習" : snapshot.currentLawGate.passed
        ? "2026改正確認 2日通過"
        : `2026改正2問 ${snapshot.currentLawGate.validAttemptCount}/2日`
    );
    if (elements.passLawGateAction) {
      elements.passLawGateAction.disabled = locked || Boolean(snapshot.currentLawGate?.passed);
    }
  }

  function renderCurrentYearChecks() {
    if (!elements.currentYearFreshnessList || !EXAM_CURRENT_YEAR?.assessAllFreshness) return;
    const assessment = EXAM_CURRENT_YEAR.assessAllFreshness(todayKey());
    elements.currentYearFreshnessStatus.textContent = assessment.current
      ? `${assessment.cards.length}/${assessment.cards.length}・10/18 13:00–15:00`
      : assessment.cards?.some((entry) => entry.status === "stale")
        ? "確認票の期限切れ・公式資料を再確認"
        : "期限・出典の再確認が必要";
    elements.currentYearFreshnessList.replaceChildren(...EXAM_CURRENT_YEAR.FRESHNESS_CARDS.map((card) => {
      const result = EXAM_CURRENT_YEAR.assessFreshness(card, todayKey());
      const source = EXAM_CURRENT_YEAR.SOURCE_BY_ID[card.sourceIds[0]];
      const row = document.createElement("article");
      const title = document.createElement("strong");
      title.textContent = `${result.current ? "確認済" : result.status === "stale" ? "再確認期限超過" : "要確認"}・${card.title}`;
      const link = document.createElement("a");
      link.href = source.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "公式資料";
      const copy = document.createElement("p");
      copy.textContent = `${card.checkpoint}（確認票 ${card.checkedAt}・有効${card.maxAgeDays}日）`;
      row.append(title, link, copy);
      return row;
    }));
  }

  function renderPassPlan() {
    renderStudyModeNavigation();
    renderVocabulary();
    renderReform();
    renderRightsMastery();
    renderRestrictionMastery();
    if (!elements.passPlanPanel) return;
    const phase = passPhaseFor();
    const examDays = daysUntil(EXAM_DATE);
    const readinessSnapshot = passReadinessSnapshot();
    const mission = missionForDate();
    const pendingReview = pendingOfficialReview();
    const readiness = officialReadinessStats();
    const latestOfficial = latestOfficialExam();
    const officialPractice = officialPracticeStats();
    const foundationComplete = foundationCoverageComplete();
    const battleDone = dailyQuestIsComplete();
    const officialDone = mission.officialQuestions;
    const reviewDone = mission.reviewed;
    const minutesDone = mission.minutes >= PASS_MIN_DAILY_MINUTES;
    const missionCount = [battleDone, officialDone, reviewDone, minutesDone].filter(Boolean).length;

    elements.passPhaseTitle.textContent = examDays < 0 ? "本番形式で現在地を測る" : phase.title;
    elements.passPhaseText.textContent = examDays < 0
      ? "事例実戦で弱点を見つけ、公式過去問で時間配分と得点を測ります。"
      : phase.text;
    elements.examTargetDate.textContent = `${EXAM_PLAN.year}年本試験 ${EXAM_DATE_LABEL}`;
    elements.examCountdown.textContent = examDays > 0
      ? `D-${examDays}`
      : examDays === 0
        ? "本試験当日"
        : "本試験終了";
    elements.coreCoverageStatus.textContent = `接触 ${contactedCount()} / ${CURRICULUM_ORDER.length}`;
    elements.coreRetentionStatus.textContent = `定着 ${retainedCount()} / ${CURRICULUM_ORDER.length}`;
    const foundation = foundationProgress();
    const completedTextbookUnits = foundation.completedUnits;
    elements.foundationGateStatus.textContent = `単元 ${completedTextbookUnits} / ${foundation.totalUnits}`;
    elements.foundationGateStatus.title = foundationComplete
      ? `高速一周の接触完了。${examProfileQuestionCount()}問測定と不足点補強へ進めます。`
      : examDays < 0
      ? `一周まで残り${foundation.totalUnits - completedTextbookUnits}単元。`
      : `${FIRST_PASS_DEADLINE_LABEL}まで残り${foundation.totalUnits - completedTextbookUnits}単元。令和実戦${examProfileSummary()}は現在地診断として利用できます。`;
    elements.textbookCoverageStatus.textContent =
      `接触 ${foundation.contactedQuestions} / ${foundation.totalQuestions}`;
    elements.textbookRetentionStatus.textContent =
      `単元完了 ${completedTextbookUnits} / ${foundation.totalUnits}・定着 ${foundation.retainedQuestions} / ${foundation.totalQuestions}`;
    elements.officialReadinessStatus.textContent =
      `${readiness.stability}・初見${readiness.initial.length}/${OFFICIAL_INITIAL_TARGET}` +
      `・再${readiness.retests.length}/${OFFICIAL_RETEST_TARGET}`;
    elements.officialReadinessStatus.title = readiness.latestThree.length
      ? `直近の公式初見${readiness.latestThree.length}回 50問換算平均${readiness.mean.toFixed(1)}・最低${readiness.minimum.toFixed(1)}`
      : "受験プロフィール時間内・自動採点・当時法公式キーの記録だけを算入";
    elements.officialPracticeCoverageStatus.textContent =
      foundationComplete
        ? `接触 ${officialPractice.coveredQuestions} / 50`
        : "基礎一周後に解放";
    elements.officialPracticeTrendStatus.textContent = foundationComplete
      ? officialPractice.latest
        ? `直近${officialPractice.latest.score}/20・次は${officialPractice.planned.label.replace("令和7年度・公式20問 ", "")}`
        : `${officialPractice.planned.label.replace("令和7年度・公式20問 ", "")}から開始`
      : "未学習論点を先行させない";
    elements.dailyMissionStatus.textContent = foundationComplete
      ? `${missionCount} / 4`
      : `${completedTextbookUnits} / ${foundation.totalUnits}単元`;
    elements.dailyMissionSummary.textContent = !foundationComplete
      ? "業法20問＋曜日別の未接触分野"
      : missionCount === 4
      ? `本日完了・${mission.minutes}分`
      : pendingReview?.date < todayKey() && battleDone
        ? `${pendingReview.date}の未復習を先に解除`
      : battleDone
        ? `次は${officialDone ? (reviewDone ? "最低75分まで記録" : "誤答・根拠なしを復習") : "令和7年公式20問"}`
        : `固定10問 ${dailyQuestDoneCount()} / ${dailyQuestIds().length || DAILY_TARGET}`;

    elements.missionBattleStep.classList.toggle("is-done", battleDone);
    elements.missionBattleStatus.textContent =
      `${Math.min(dailyQuestDoneCount(), dailyQuestIds().length || DAILY_TARGET)} / ${dailyQuestIds().length || DAILY_TARGET}`;
    elements.missionOfficialStatus.textContent = mission.officialDrill?.completed
      ? `${mission.officialDrill.score} / 20`
      : officialDone
        ? "完了記録済み"
        : "未完了";
    elements.missionReviewStatus.textContent = pendingReview?.date < todayKey()
      ? `${pendingReview.date} 未復習`
      : reviewDone
      ? mission.officialDrill?.completed && mission.officialDrill.reviewTargets.length === 0
        ? "対象0件"
        : mission.officialDrill?.reviewTargets.length
        ? `${mission.officialDrill.reviewTargets.length}件保存済み`
        : mission.reviewNote
          ? "1行保存済み"
          : "完了記録済み"
      : "未完了";
    elements.missionMinutesStatus.textContent =
      `${Math.min(mission.minutes, DAILY_STUDY_MINUTES)}分 / 最低${PASS_MIN_DAILY_MINUTES}分・標準${DAILY_STUDY_MINUTES}分`;
    renderTodayCommand({
      mission,
      battleDone,
      officialDone,
      reviewDone,
      minutesDone,
      pendingReview
    });
    renderPassReadinessCard(readinessSnapshot);
    renderCurrentYearChecks();
    elements.officialLedgerSummary.textContent =
      `初見 ${readiness.initial.length} / ${OFFICIAL_INITIAL_TARGET}・` +
      `再試験 ${readiness.retests.length} / ${OFFICIAL_RETEST_TARGET}`;
    elements.passPlanPanel
      .querySelectorAll("[data-pass-phase]")
      .forEach((item) => item.classList.toggle("is-current", examDays >= 0 && item.dataset.passPhase === phase.id));
    renderOfficialExamYearOptions();
    renderOfficialExamSession();
    renderOfficialExamHistory();
    if (elements.officialExamStartButton) {
      const unlocked = officialExamUnlocked(readinessSnapshot);
      const hold = elements.officialExamAttemptType.value === "initial" ? officialInitialHold(readiness) : "";
      const selectedDisabled = Boolean(elements.officialExamId?.selectedOptions?.[0]?.disabled);
      elements.officialExamStartButton.disabled =
        !unlocked || Boolean(hold) ||
        Boolean(activeLearningSession()) ||
        selectedDisabled;
      const active = activeLearningSession();
      elements.officialExamStartButton.title = unlocked
        ? active ? `${active.label}が終了すると計測できます。` : hold || (selectedDisabled ? "別の試験回を選んでください。" : "")
        : `全${foundation.totalUnits}単元の読後問題を終えると計測できます（現在${completedTextbookUnits}単元）。業法の基礎44問を定着させ、変形${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS}問をひと通り解いた場合も利用できます。`;
    }
    const gate = $("#questExamGate");
    if (gate) gate.textContent = elements.officialExamStartButton?.title || "";
    if (elements.officialDrillOpenButton) {
      elements.officialDrillOpenButton.disabled = !foundationComplete && !missionForDate(officialDrillDay()).officialDrill?.startedAt;
    }
    renderFoundationRoutePanel();
  }

  function saveMissionReview() {
    const pendingReview = pendingOfficialReview();
    const reviewDate = pendingReview?.date || todayKey();
    const mission = missionForDate(reviewDate);
    if (!mission.officialQuestions || (!mission.officialDrill?.completed && !dailyQuestIsComplete())) {
      setTodayCommandStatus("先に公式20問まで完了してください。", true);
      return;
    }

    const drill = mission.officialDrill;
    const commitReview = changes => {
      const previous = cloneStateForSync(state);
      setMissionForDate(reviewDate, changes);
      if (saveState()) return true;
      state = previous;
      setTodayCommandStatus("復習メモを保存できませんでした。入力を残しています。保存管理を確認してください。", true);
      return false;
    };
    if (drill?.completed && drill.reviewTargets.length) {
      const reviewNotes = {};
      const reviewCauses = {};
      let firstInvalid = null;
      drill.reviewTargets.forEach((number) => {
        const input = elements.todayReviewTargets
          ?.querySelector(`[data-review-question="${number}"]`);
        const causeInput = elements.todayReviewTargets
          ?.querySelector(`[data-review-cause="${number}"]`);
        const note = cleanMissionText(input?.value);
        const valid = drill.evidenceVersion >= OFFICIAL_DRILL_EVIDENCE_VERSION
          ? MISTAKE_CAUSE_IDS.has(causeInput?.value) && validReviewRule(note)
          : note.length >= 4;
        if (!valid && !firstInvalid) {
          firstInvalid = MISTAKE_CAUSE_IDS.has(causeInput?.value)
            ? input
            : causeInput;
        }
        if (note) reviewNotes[number] = note;
        if (MISTAKE_CAUSE_IDS.has(causeInput?.value)) {
          reviewCauses[number] = causeInput.value;
        }
      });
      if (firstInvalid) {
        setTodayCommandStatus(
          `問${firstInvalid.dataset.reviewQuestion || firstInvalid.dataset.reviewCause}は原因を選び、「原因 → 具体的に何を見る・書く」の形で入力してください。`,
          true
        );
        firstInvalid.focus();
        return;
      }
      const officialDrill = {
        ...drill,
        reviewNotes,
        reviewCauses
      };
      const reviewNote = cleanMissionText(
        `問${drill.reviewTargets[0]}: ${reviewNotes[drill.reviewTargets[0]]}`
      );
      if (!commitReview({ reviewed: true, reviewNote, officialDrill })) return;
      logStudyEvent("pass-mission", {
        field: "reviewed",
        missionDate: reviewDate,
        completed: true,
        reviewTargets: drill.reviewTargets,
        reviewNotes,
        reviewCauses
      });
      renderPassPlan();
      setTodayCommandStatus(
        `${reviewDate}の復習ルール${drill.reviewTargets.length}件を保存しました。最新状態から次の工程を再選定しました。`
      );
      return;
    }

    const reviewNote = cleanMissionText(elements.todayReviewInput?.value);
    if (!validReviewRule(reviewNote)) {
      setTodayCommandStatus("「原因 → 次回ルール」の形で1行入力してください。", true);
      elements.todayReviewInput?.focus();
      return;
    }
    if (!commitReview({ reviewed: true, reviewNote })) return;
    logStudyEvent("pass-mission", {
      field: "reviewed",
      missionDate: reviewDate,
      completed: true,
      reviewNote,
      mission: missionForDate(reviewDate)
    });
    renderPassPlan();
    setTodayCommandStatus(
      `${reviewDate}の再現ルールを保存しました。最新状態から次の工程を再選定しました。`
    );
  }

  function saveMissionMinutes() {
    const value = elements.missionMinutesInput?.valueAsNumber;
    if (!Number.isFinite(value) || value < 0 || value > 600) {
      setTodayCommandStatus("学習時間は0〜600分で入力してください。", true);
      setOfficialExamStatus("学習時間は0〜600分で入力してください。", true);
      return;
    }
    const previous = cloneStateForSync(state);
    setMissionForDate(todayKey(), { minutes: value });
    if (!saveState()) {
      state = previous;
      setTodayCommandStatus("時間を保存できませんでした。入力値を確認し、保存管理を開いてください。", true);
      return;
    }
    logStudyEvent("pass-mission", {
      field: "minutes",
      minutes: boundedInteger(value, 600),
      mission: missionForDate()
    });
    setOfficialExamStatus(`今日の学習時間を${boundedInteger(value, 600)}分で保存しました。`);
    renderPassPlan();
    const passTarget = PASS_READINESS?.calculatePassReadiness
      ? PASS_MIN_DAILY_MINUTES
      : DAILY_STUDY_MINUTES;
    setTodayCommandStatus(
      value >= passTarget
        ? `合計${boundedInteger(value, 600)}分。今日の${passTarget}分ライン完了です。${value < DAILY_STUDY_MINUTES ? "余力があれば90分まで伸ばせます。" : ""}`
        : `合計${boundedInteger(value, 600)}分で保存。あと${passTarget - boundedInteger(value, 600)}分です。`
    );
  }

  function officialDrillExamIdsTouched() {
    return new Set(
      Object.values(state.missionLog || {})
        .map((mission) => normalizeOfficialDrill(mission?.officialDrill))
        .filter((drill) => drill?.startedAt)
        .map((drill) => {
          const definition = officialDrillDefinitionById(drill.setId);
          return String(definition?.examId || definition?.year || "");
        })
        .filter((examId) => officialExamDefinition(examId))
    );
  }

  function recordOfficialExam(event) {
    event?.preventDefault();
    const fields = {
      examId: String(elements.officialExamYear?.value || ""),
      score: elements.officialExamScore?.valueAsNumber,
      rights: elements.officialRightsScore?.valueAsNumber,
      restrictions: elements.officialRestrictionsScore?.valueAsNumber,
      business: elements.officialBusinessScore?.valueAsNumber,
      taxOther: elements.officialTaxOtherScore?.valueAsNumber,
      elapsedMinutes: elements.officialExamMinutes?.valueAsNumber
    };
    const definition = officialExamDefinition(fields.examId);
    const numericFields = [
      fields.score,
      fields.rights,
      fields.restrictions,
      fields.business,
      fields.taxOther,
      fields.elapsedMinutes
    ];
    if (!definition || numericFields.some((value) => !Number.isFinite(value))) {
      setOfficialExamStatus("試験回・合計・4分野・時間をすべて入力してください。", true);
      return;
    }
    if (numericFields.some((value) => !Number.isInteger(value))) {
      setOfficialExamStatus("得点と時間は整数で入力してください。", true);
      return;
    }
    if (
      fields.score < 0 || fields.score > 50 ||
      fields.rights < 0 || fields.rights > 14 ||
      fields.restrictions < 0 || fields.restrictions > 8 ||
      fields.business < 0 || fields.business > 20 ||
      fields.taxOther < 0 || fields.taxOther > 8 ||
      fields.elapsedMinutes < 1 || fields.elapsedMinutes > 180
    ) {
      setOfficialExamStatus("各欄を表示されている上限内で入力してください。", true);
      return;
    }
    const sectionTotal =
      fields.rights + fields.restrictions + fields.business + fields.taxOther;
    if (sectionTotal !== fields.score) {
      setOfficialExamStatus(
        `分野別の合計${sectionTotal}点と総得点${fields.score}点が一致しません。`,
        true
      );
      return;
    }
    const entry = {
      ...fields,
      recordId: createOpaqueId("official-manual"),
      year: definition.year,
      attemptType: "initial",
      sourceMode: "self-report",
      timed120: false,
      lawChecked: false,
      answers: {},
      completedAt: new Date().toISOString()
    };
    const previousState = cloneStateForSync(state);
    recordOfficialExamExposure(fields.examId, "manual", entry.completedAt);
    state.officialExamHistory = normalizeOfficialExamHistory([
      ...(state.officialExamHistory || []),
      entry
    ]);
    const mission = missionForDate();
    setMissionForDate(todayKey(), {
      minutes: Math.max(mission.minutes, boundedInteger(fields.elapsedMinutes, 180))
    });
    if (!saveState()) {
      state = previousState;
      setOfficialExamStatus(
        "旧記録を保存できませんでした。保存領域と別タブを確認してください。",
        true
      );
      return;
    }
    logStudyEvent("official-past-exam", entry);
    setOfficialExamStatus(
      `${definition.label} ${fields.score}/50を参考記録として保存しました。自己申告のため安定度には算入しません。`
    );
    elements.officialExamManualForm?.reset();
    if (elements.officialExamMinutes) elements.officialExamMinutes.value = "120";
    renderPassPlan();
  }

  function shortDateLabel(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "日時不明";
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }

  function isContacted(id) {
    return effectiveAttempts(statsFor(id)) > 0;
  }

  function legacyProgress(ids = LEGACY_ORDER) {
    return {
      contacted: ids.filter(isContacted).length,
      total: ids.length
    };
  }

  function contactedCount() {
    return CURRICULUM_ORDER.filter(isContacted).length;
  }

  function scopeContactedCount() {
    return scopeNewIds().filter(isContacted).length;
  }

  function remainingFirstPassCount() {
    return Math.max(0, scopeNewIds().length - scopeContactedCount());
  }

  function firstPassDaysLeft() {
    const [year, month, day] = FIRST_PASS_DEADLINE.split("-").map(Number);
    const deadline = new Date(year, month - 1, day, 23, 59, 59);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(0, Math.ceil((deadline - today) / 86400000));
  }

  function firstPassDailyPace() {
    return Math.max(1, Math.ceil(remainingFirstPassCount() / Math.max(1, firstPassDaysLeft())));
  }

  function firstPassPaceText() {
    const remaining = remainingFirstPassCount();
    if (remaining === 0) return "一周完了";
    if (PUBLIC_STATIC_MODE) return `一周まで残り${remaining}問`;
    if (firstPassDaysLeft() === 0) {
      return `${FIRST_PASS_DEADLINE_LABEL}期限超過・今日は固定${Math.min(DAILY_TARGET, remaining)}問から再開`;
    }
    return `${FIRST_PASS_DEADLINE_LABEL}まで1日${firstPassDailyPace()}問`;
  }

  function firstPassRemainingText() {
    if (PUBLIC_STATIC_MODE) {
      return `${studyScopeConfig().shortLabel}の未接触は残り${remainingFirstPassCount()}問`;
    }
    if (firstPassDaysLeft() === 0 && remainingFirstPassCount() > 0) {
      return `期限超過・残り${remainingFirstPassCount()}問`;
    }
    return `${FIRST_PASS_DEADLINE_LABEL}まで残り${remainingFirstPassCount()}問`;
  }

  function currentChapterContactSummary() {
    const question = currentQuestion();
    const chapter = question.chapter;
    if (!chapter) return null;
    const contacted = chapter.ids.filter(isContacted).length;
    return {
      label: chapter.label,
      contacted,
      total: chapter.ids.length,
      remaining: Math.max(0, chapter.ids.length - contacted)
    };
  }

  function setFirstPassUrl(enabled) {
    const url = new URL(window.location.href);
    ["pass", "firstpass", "onepass"].forEach((key) => url.searchParams.delete(key));
    if (enabled) {
      url.searchParams.set("pass", "1");
    }
    window.history.replaceState(null, "", url);
  }

  function nextFirstPassId() {
    const ids = scopeNewIds();
    const currentCurriculumIndex = ids.indexOf(currentId());
    for (let offset = 1; offset <= ids.length; offset += 1) {
      const index = (Math.max(-1, currentCurriculumIndex) + offset) % ids.length;
      const id = ids[index];
      if (!isContacted(id)) {
        return id;
      }
    }
    return null;
  }

  function firstPassStartId() {
    if (!state.answered && scopeNewIds().includes(currentId()) && !isContacted(currentId())) {
      return currentId();
    }
    return nextFirstPassId() || scopeNewIds().find((id) => !isContacted(id)) || scopeNewIds()[0];
  }

  function weaknessScore(id) {
    const stats = statsFor(id);
    // Once the central event snapshot has caught up, its mastery decision is
    // authoritative. Recomputing from lifetime wrong/correct totals can revive
    // an already-cleared weakness (for example, q127 after next-day mastery).
    // Keep the local heuristic only for a newer answer that has not synced yet.
    const centralIsCurrent = typeof stats.centralWeak === "boolean" && !hasNewerLocalAnswer(stats);
    const wrong = centralIsCurrent ? 0 : effectiveWrongCount(stats);
    const correct = centralIsCurrent ? 0 : effectiveCorrectCount(stats);
    const deficit = Math.max(0, wrong - correct);
    const cutDeficit = centralIsCurrent
      ? 0
      : Math.max(0, (stats.cutCheckWrong || 0) - (stats.cutCheckCorrect || 0));
    const manualMark = state.marked[id] && !state.autoMarked[id] ? 2 : 0;
    const autoMark = state.autoMarked[id] ? 1 : 0;
    const firstMiss = wrong > 0 && correct === 0 ? 1 : 0;
    const unsure = !centralIsCurrent && (stats.lastConfidence === "unsure" || stats.lastConfidence === "cuts") ? 1 : 0;
    return deficit * 3 + cutDeficit * 2 + manualMark + autoMark + firstMiss + unsure;
  }

  function weakIds() {
    return STUDY_ORDER
      .filter((id) => eligibleForStudy(id) && weaknessScore(id) > 0)
      .sort((a, b) => {
        const scoreDiff = weaknessScore(b) - weaknessScore(a);
        if (scoreDiff !== 0) return scoreDiff;
        return (statsFor(a).lastStep || 0) - (statsFor(b).lastStep || 0);
      });
  }

  function curriculumWeakIds() {
    return weakIds().filter((id) => CURRICULUM_ORDER.includes(id));
  }

  function nextTargetId() {
    if (isMockMode()) {
      return mockQuestionIds()[state.mock.position + 1] || null;
    }
    if (isFirstPassMode()) {
      return nextFirstPassId();
    }
    if (isChapterMode()) {
      return nextChapterModeId();
    }
    if (isDailyQuestQuestion(currentId())) {
      const questId = nextDailyQuestId();
      if (questId && questId !== currentId()) {
        return questId;
      }
      if (dailyQuestDoneCount() >= dailyQuestIds().length) {
        return null;
      }
    }
    if (state.index >= ORDER.length - 1 || isChapterEnd()) {
      return null;
    }
    const chapter = idToChapter.get(currentId());
    const localIndex = chapter?.ids.indexOf(currentId()) ?? -1;
    return localIndex >= 0
      ? chapter.ids[localIndex + 1] || null
      : ORDER[state.index + 1] || null;
  }

  function nextActionLabel() {
    if (isMockMode()) {
      return state.mock.position >= mockQuestionIds().length - 1 ? "採点結果を見る" : "次の問題へ";
    }
    if (isChapterMode()) {
      return nextChapterModeId() ? "次のテーマ問題へ" : "テーマ結果を見る";
    }
    if (isDailyQuestQuestion(currentId()) && dailyQuestIsComplete()) {
      const questionCount = dailyQuestIds().length || DAILY_TARGET;
      return state.daily.planMode === "unit"
        ? `読後${questionCount}問を終了`
        : `今日の${questionCount}問を終了`;
    }
    if (isFirstPassMode()) {
      return nextFirstPassId() ? "次の未接触へ" : "一周完了";
    }
    if (state.index >= ORDER.length - 1) {
      return "結果を見る";
    }
    if (isChapterEnd()) {
      return nextFirstPassId() ? "次の未接触へ" : "全問接触完了";
    }
    return state.answered?.correct ? "次の敵へ" : "次の一問へ";
  }

  function renderAnswerDock(question) {
    if (!elements.answerDock) return;
    const answered = state.answered;
    const mockMode = isMockMode();
    const auxiliaryDrillOwnsNextAction = document.body.dataset.questPlay !== "chapter" && [
      state.practicalDrill?.stage,
      state.calculationDrill?.stage
    ].some((stage) => stage && stage !== "idle");
    const visible = Boolean(
      answered && !state.finished && !isDailyQuestPaused() && !auxiliaryDrillOwnsNextAction
    );
    elements.answerDock.hidden = !visible;
    elements.answerDock.classList.toggle("is-mock-mode", visible && mockMode);
    document.body.classList.toggle("has-answer-dock", visible);
    // 中断から戻るときは、表示先が切り替わる前にシート用の文言と手応えを復元する。
    if (!answered || state.finished) return;
    // Colors the dock like a correct/wrong feedback sheet; timed exams keep their neutral look.
    elements.answerDock.dataset.result = mockMode ? "" : (answered.correct ? "correct" : "wrong");

    if (mockMode) {
      const targetId = nextTargetId();
      const targetQuestion = targetId ? QUESTIONS[targetId] : null;
      elements.dockResultText.textContent = "解答を記録";
      elements.dockTargetText.textContent = targetQuestion
        ? `次 ${state.mock.position + 2}/${mockQuestionIds().length} ・ ${targetQuestion.tag}`
        : `${mockQuestionIds().length}問終了・採点へ`;
      elements.dockNextLabel.textContent = nextActionLabel();
      elements.dockExplainButton.hidden = true;
      elements.dockUnsureButton.hidden = true;
      elements.dockNextButton.classList.remove("is-reward", "is-near-reward");
      return;
    }

    elements.dockExplainButton.hidden = false;
    const resultParts = [answered.correct ? "撃破" : "要復習"];
    if (answered.levelUp) resultParts.push(`Lv.${answered.newLevel}`);
    if (answered.chestOpened) resultParts.push(`${answered.chestTier?.label || "銅"}宝箱`);
    if (answered.milestone) resultParts.push(`${answered.milestone}体`);
    (answered.questRewards || []).forEach((item) => resultParts.push(`戦果${item.label}`));
    if (answered.correct && !answered.chestOpened && state.chestProgress === 4) {
      resultParts.push("次で宝箱");
    }
    if (lastSuccessfulSaveAt) resultParts.push("自動保存済み");
    const xpResult = typeof answered.xpReward === "number" ? ` / EXP +${answered.xpReward}` : "";
    elements.dockResultText.textContent = `${resultParts.join("・")}${xpResult}`;

    const dailyComplete = !isChapterMode() && Boolean(
      isDailyQuestQuestion(currentId()) && dailyQuestIsComplete()
    );
    const targetId = nextTargetId();
    const targetQuestion = targetId ? QUESTIONS[targetId] : null;
    if (dailyComplete) {
      const nextFoundationId = nextFirstPassId();
      if (state.daily.planMode === "unit") {
        const questionCount = dailyQuestIds().length || DAILY_TARGET;
        elements.dockTargetText.textContent = nextFoundationId
          ? `読後${questionCount}問完了・次の単元へ`
          : `読後${questionCount}問完了・全45単元接触`;
      } else {
        elements.dockTargetText.textContent = nextFoundationId
          ? "固定10問完走・次はRETIO公式20問"
          : "固定10問完走・全分野接触完了。次は公式20問";
      }
    } else if (targetQuestion) {
      elements.dockTargetText.textContent = `次 ${questionPositionText(targetId)} ・ ${targetQuestion.tag}`;
    } else if (isFirstPassMode()) {
      elements.dockTargetText.textContent = "全分野コア100に接触完了";
    } else if (isChapterEnd()) {
      elements.dockTargetText.textContent = `${question.chapter?.label || "現在のテーマ"}を完了`;
    } else {
      elements.dockTargetText.textContent = "最終結果を表示";
    }
    elements.dockNextLabel.textContent = nextActionLabel();
    if (elements.dockUnsureButton) {
      const uncertain = answered.confidence === "unsure" || answered.confidence === "cuts";
      elements.dockUnsureButton.hidden = !answered.correct;
      elements.dockUnsureButton.disabled = uncertain;
      elements.dockUnsureButton.textContent = uncertain ? "迷い済" : "迷いに残す";
      elements.dockUnsureButton.classList.toggle("is-selected", uncertain);
    }
    elements.dockNextButton.classList.toggle(
      "is-reward",
      Boolean(
        answered.levelUp ||
        answered.chestOpened ||
        answered.milestone ||
        answered.questRewards?.length
      )
    );
    elements.dockNextButton.classList.toggle(
      "is-near-reward",
      Boolean(answered.correct && !answered.chestOpened && state.chestProgress === 4)
    );
  }

  function focusCurrentQuestionWithMinimalScroll() {
    const prompt = elements.questionText;
    if (!prompt) return;
    prompt.focus({ preventScroll: true });
    const viewportHeight = Math.max(1, Number(window.visualViewport?.height) || window.innerHeight || 1);
    // `nearest` can leave the new prompt just above the viewport when the
    // preceding, long question has kept part of the quiz card in view. Move
    // only far enough to expose the semantic start of the next question; this
    // deliberately avoids a page-top jump.
    const desiredTop = Math.min(72, Math.max(16, Math.round(viewportHeight * 0.06)));
    const reveal = () => {
      const anchor = elements.roundLabel || prompt;
      const rect = anchor.getBoundingClientRect();
      if (rect.top < desiredTop || rect.top >= viewportHeight) {
        window.scrollTo(0, Math.max(0, window.scrollY + rect.top - desiredTop));
      }
    };
    reveal();
    window.requestAnimationFrame(reveal);
  }

  function revealCurrentQuestionAfterAdvance() {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      focusCurrentQuestionWithMinimalScroll();
    }));
  }

  function goToQuestion(id, { scrollMode = "top" } = {}) {
    const nextIndex = ORDER.indexOf(id);
    if (nextIndex < 0) return false;
    const previous = cloneStateForSync(state);
    state.index = nextIndex;
    state.answered = null;
    state.activeCutCheck = null;
    state.finished = false;
    state.questCompletion = null;
    if (!saveState()) {
      state = previous;
      return false;
    }
    render();
    if (document.body.dataset.questView === "page") window.TAKKEN_QUEST_HOME?.showChapter();
    if (scrollMode === "question") {
      revealCurrentQuestionAfterAdvance();
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    return true;
  }

  function formatCalculationValue(value, unit = "円") {
    return `${Number(value).toLocaleString("ja-JP")}${unit || ""}`;
  }

  function currentCalculationQuestion() {
    const drill = state.calculationDrill;
    return CALCULATION_QUESTION_BY_ID[drill?.queue?.[drill.position]] || null;
  }

  function addCalculationId(list, id) {
    return list.includes(id) ? list : [...list, id];
  }

  function removeCalculationId(list, id) {
    return list.filter((item) => item !== id);
  }

  function renderCalculationDrill() {
    if (!elements.calculationDrillPanel || !CALCULATION_QUESTION_IDS.length) return;
    elements.calculationDrillFeedback.querySelector(".chatgpt-help")?.remove();
    const drill = state.calculationDrill;
    renderAnswerDock(currentQuestion());
    const contacted = CALCULATION_QUESTION_IDS.filter((id) => (drill.history[id]?.attempts || 0) > 0).length;
    const retryCount = drill.retryIds.length;
    elements.calculationDrillSummary.textContent = `累計接触 ${contacted} / ${CALCULATION_QUESTION_IDS.length}・再出題 ${retryCount}`;
    elements.calculationDrillRetryStatus.textContent = `再出題 ${retryCount}`;

    const idle = drill.stage === "idle";
    const complete = drill.stage === "complete";
    if (!idle) elements.calculationDrillPanel.open = true;
    elements.calculationDrillQuestion.hidden = idle || complete;
    elements.calculationDrillComplete.hidden = !complete;
    elements.calculationDrillResetButton.hidden = complete;
    elements.calculationDrillResetButton.textContent = idle
      ? `${CALCULATION_QUESTION_IDS.length}問を始める`
      : `${CALCULATION_QUESTION_IDS.length}問を最初から`;
    if (idle) {
      elements.calculationDrillStage.textContent = "計算ルールを確認";
      elements.calculationDrillProgress.textContent = "未開始";
      return;
    }
    if (complete) {
      elements.calculationDrillStage.textContent = "全件クリア";
      elements.calculationDrillProgress.textContent = `${CALCULATION_QUESTION_IDS.length} / ${CALCULATION_QUESTION_IDS.length}`;
      elements.calculationDrillCompleteText.textContent =
        `初回${CALCULATION_QUESTION_IDS.length}問と再出題を完了。累計${drill.attempts}解答・正解${drill.correctAttempts}回です。`;
      return;
    }

    const item = currentCalculationQuestion();
    if (!item) return;
    const attempt = drill.currentAttempt;
    elements.calculationDrillStage.textContent = drill.stage === "retry"
      ? "迷い・誤答を再出題"
      : `初回${CALCULATION_QUESTION_IDS.length}問`;
    elements.calculationDrillProgress.textContent = `${drill.position + 1} / ${drill.queue.length}`;
    elements.calculationDrillCategory.textContent = item.category;
    elements.calculationDrillPrompt.textContent = item.prompt;
    elements.calculationDrillChoices.replaceChildren();
    item.choices.forEach((value, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "calculation-drill-choice";
      button.textContent = `${index + 1}. ${formatCalculationValue(value, item.unit)}`;
      button.setAttribute("aria-pressed", String(Boolean(attempt && attempt.selected === index)));
      button.disabled = Boolean(attempt);
      if (attempt) {
        button.classList.toggle("is-selected", attempt.selected === index);
        button.classList.toggle("is-correct", item.answer === index);
        button.classList.toggle("is-wrong", attempt.selected === index && !attempt.correct);
      }
      button.addEventListener("keydown", (event) => {
        if (["Enter", " "].includes(event.key) && (event.repeat || performance.now() < calculationKeyReadyAt)) {
          event.preventDefault();
        }
      });
      button.addEventListener("click", () => answerCalculationDrill(index));
      elements.calculationDrillChoices.append(button);
    });

    elements.calculationDrillFeedback.hidden = !attempt;
    if (!attempt) return;
    elements.calculationDrillVerdict.textContent = attempt.correct
      ? `正解 ${formatCalculationValue(item.choices[item.answer], item.unit)}`
      : `誤答。正解は ${formatCalculationValue(item.choices[item.answer], item.unit)}。再出題へ追加した。`;
    elements.calculationDrillFormula.replaceChildren(
      ...item.formula.map((step) => {
        const row = document.createElement("li");
        row.textContent = step;
        return row;
      })
    );
    elements.calculationDrillTrap.textContent = `ひっかけ: ${item.trap}`;
    renderChatgptHelp(elements.calculationDrillFeedback, item, attempt, {
      anchor: elements.calculationDrillVerdict,
      choices: item.choices.map((value) => formatCalculationValue(value, item.unit)),
      explain: item.formula.join("\n"),
      legalBaseline: CALCULATION_DRILL.LEGAL_BASELINE,
      sourceUrls: item.sources.map((key) => CALCULATION_DRILL.SOURCES[key].url)
    });
    elements.calculationDrillSource.replaceChildren(
      ...item.sources.map((sourceKey) => {
        const source = CALCULATION_DRILL.SOURCES[sourceKey];
        const link = document.createElement("a");
        link.className = "official-source-link";
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `公式根拠: ${source.label}（基準日 ${CALCULATION_DRILL.LEGAL_BASELINE}）`;
        return link;
      })
    );
    elements.calculationDrillConfidence.hidden = !attempt.correct;
    elements.calculationDrillConfidence
      .querySelectorAll("[data-calculation-confidence]")
      .forEach((button) => {
        const selected = button.dataset.calculationConfidence === attempt.confidence;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    elements.calculationDrillNextButton.disabled = attempt.correct && !attempt.confidence;
    elements.calculationDrillNextButton.textContent = drill.position + 1 < drill.queue.length
      ? "次の計算へ"
      : (retryCount ? "再出題へ進む" : "特訓を完了する");
  }

  function answerCalculationDrill(selected) {
    const drill = state.calculationDrill;
    const item = currentCalculationQuestion();
    if (!item || drill.currentAttempt || !Number.isInteger(selected) || selected < 0 || selected > 3) return;
    const before = cloneStateForSync(state);
    const selectedChoiceTop = elements.calculationDrillChoices
      ?.querySelectorAll(".calculation-drill-choice")[selected]
      ?.getBoundingClientRect().top;
    const correct = selected === item.answer;
    const answeredAt = new Date().toISOString();
    const previous = drill.history[item.id] || {
      attempts: 0,
      correct: 0,
      wrong: 0,
      uncertain: 0
    };
    drill.history[item.id] = {
      ...previous,
      attempts: previous.attempts + 1,
      correct: previous.correct + (correct ? 1 : 0),
      wrong: previous.wrong + (correct ? 0 : 1),
      lastSelected: selected,
      lastCorrect: correct,
      lastConfidence: correct ? "" : "wrong",
      lastAnsweredAt: answeredAt
    };
    drill.attempts += 1;
    drill.correctAttempts += correct ? 1 : 0;
    drill.currentAttempt = {
      id: item.id,
      selected,
      correct,
      confidence: correct ? "" : "wrong"
    };
    if (!correct) {
      drill.retryIds = addCalculationId(drill.retryIds, item.id);
      drill.masteredIds = removeCalculationId(drill.masteredIds, item.id);
    }
    if (!commitCalculation(before)) return;
    window.TAKKEN_USAGE_COUNTS?.firstAnswer();
    FEEL?.onAnswer({
      correct,
      today: todayKey(),
      deferResult: true,
      anchor: elements.calculationDrillChoices?.querySelectorAll(".calculation-drill-choice")[selected]
    });
    const keepSelectedChoiceInPlace = () => {
      if (state.calculationDrill?.currentAttempt?.id !== item.id || !Number.isFinite(selectedChoiceTop)) return;
      const renderedChoice = elements.calculationDrillChoices
        ?.querySelectorAll(".calculation-drill-choice")[selected];
      const delta = renderedChoice?.getBoundingClientRect().top - selectedChoiceTop;
      if (Number.isFinite(delta) && Math.abs(delta) > 1) window.scrollBy(0, delta);
    };
    window.requestAnimationFrame(() => {
      elements.calculationDrillFeedback?.focus({ preventScroll: true });
      keepSelectedChoiceInPlace();
      // Chromium can settle native focus/anchor scrolling after the first frame.
      window.requestAnimationFrame(keepSelectedChoiceInPlace);
    });
  }

  function commitCalculation(before) {
    state.questFocus = "calculation";
    const saved = saveState();
    if (!saved) state = before;
    renderCalculationDrill();
    return saved;
  }

  function setCalculationConfidence(confidence) {
    const drill = state.calculationDrill;
    const attempt = drill.currentAttempt;
    const item = currentCalculationQuestion();
    if (!item || !attempt?.correct || !["confident", "uncertain"].includes(confidence)) return;
    const before = cloneStateForSync(state);
    const history = drill.history[item.id];
    if (attempt.confidence === "uncertain" && history) {
      history.uncertain = Math.max(0, (history.uncertain || 0) - 1);
    }
    attempt.confidence = confidence;
    if (history) {
      history.uncertain = (history.uncertain || 0) + (confidence === "uncertain" ? 1 : 0);
      history.lastConfidence = confidence;
    }
    if (confidence === "uncertain") {
      drill.retryIds = addCalculationId(drill.retryIds, item.id);
      drill.masteredIds = removeCalculationId(drill.masteredIds, item.id);
    } else {
      drill.retryIds = removeCalculationId(drill.retryIds, item.id);
      drill.masteredIds = addCalculationId(drill.masteredIds, item.id);
    }
    commitCalculation(before);
  }

  function advanceCalculationDrill() {
    const before = cloneStateForSync(state);
    const drill = state.calculationDrill;
    if (!drill.currentAttempt || (drill.currentAttempt.correct && !drill.currentAttempt.confidence)) return;
    if (drill.position + 1 < drill.queue.length) {
      drill.position += 1;
      drill.currentAttempt = null;
    } else if (drill.retryIds.length) {
      drill.stage = "retry";
      drill.queue = [...drill.retryIds];
      drill.position = 0;
      drill.currentAttempt = null;
    } else {
      drill.stage = "complete";
      drill.queue = [];
      drill.position = 0;
      drill.currentAttempt = null;
      drill.completedAt = new Date().toISOString();
    }
    if (!commitCalculation(before)) return;
    renderPassPlan();
    calculationKeyReadyAt = performance.now() + 400;
    FEEL?.finishResult(drill.stage === "complete");
    window.requestAnimationFrame(() => {
      if (["active", "retry"].includes(drill.stage)) {
        elements.calculationDrillChoices?.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
      } else if (drill.stage === "complete") {
        elements.calculationDrillRestartButton?.focus({ preventScroll: true });
      }
      elements.calculationDrillPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

  function startCalculationDrill() {
    const before = cloneStateForSync(state);
    state.calculationDrill = {
      ...state.calculationDrill,
      version: CALCULATION_DRILL?.VERSION || 1,
      stage: "active",
      queue: [...CALCULATION_QUESTION_IDS],
      position: 0,
      currentAttempt: null,
      retryIds: [],
      completedAt: ""
    };
    if (elements.calculationDrillPanel) elements.calculationDrillPanel.open = true;
    if (!commitCalculation(before)) return;
    renderPassPlan();
    window.requestAnimationFrame(() =>
      elements.calculationDrillPanel?.scrollIntoView({ block: "start", behavior: "smooth" })
    );
  }

  function openCalculationDrill() {
    if (state.calculationDrill?.stage === "idle") {
      startCalculationDrill();
      return;
    }
    if (elements.calculationDrillPanel) elements.calculationDrillPanel.open = true;
    renderCalculationDrill();
    window.requestAnimationFrame(() =>
      elements.calculationDrillPanel?.scrollIntoView({ block: "start", behavior: "smooth" })
    );
  }

  function exitCalculationDrill() {
    if (elements.calculationDrillPanel) elements.calculationDrillPanel.open = false;
    elements.todayCommandPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function addPracticalId(list, id) {
    return list.includes(id) ? list : [...list, id];
  }

  function removePracticalId(list, id) {
    return list.filter((item) => item !== id);
  }

  function practicalRetryIdsForBank(bankId) {
    const ids = bankId === BUSINESS_FULLSCORE_BANK_ID
      ? BUSINESS_DRILL_QUESTION_IDS
      : bankId === GUARANTEE_SPECIAL_BANK_ID
        ? GUARANTEE_SPECIAL_QUESTION_IDS
        : bankId === SUBJECT_SPRINT_BANK_ID
          ? SUBJECT_SPRINT_QUESTION_IDS
          : bankId === VOCABULARY_BANK_ID ? VOCABULARY_QUESTION_IDS
            : bankId === REFORM_2026_BANK_ID ? REFORM_2026_QUESTION_IDS
          : PRACTICAL_QUESTION_IDS;
    return ids.filter((id) =>
      ["wrong", "uncertain"].includes(state.practicalDrill?.history?.[id]?.lastConfidence)
    );
  }

  function diagnosticTagsForPracticalSelection(question, selected, uncertain = false) {
    if (!question) return [];
    if (state.practicalDrill?.bankId === SUBJECT_SPRINT_BANK_ID) {
      return normalizePracticalTagList(question.diagnosticTags, question.id);
    }
    if (state.practicalDrill?.bankId === GUARANTEE_SPECIAL_BANK_ID) {
      if (!uncertain && typeof GUARANTEE_ASSOCIATION_DRILL?.diagnosticsForSelection === "function") {
        try {
          return normalizeBusinessTagList(
            GUARANTEE_ASSOCIATION_DRILL.diagnosticsForSelection(question, selected)
          );
        } catch {
          // Fall back to the verified question-level tags.
        }
      }
      return normalizeBusinessTagList(question.diagnosticTags);
    }
    if (state.practicalDrill?.bankId !== BUSINESS_FULLSCORE_BANK_ID) return [];
    const bank = BUSINESS_HARD_QUESTION_BY_ID[question.id] ? BUSINESS_HARD_BANK : BUSINESS_FULLSCORE_BANK;
    if (!uncertain && typeof bank?.diagnosticsForSelection === "function") {
      try {
        return normalizeBusinessTagList(
          bank.diagnosticsForSelection(question, selected)
        );
      } catch {
        // A malformed diagnostic payload must not enter the save.
      }
    }
    return normalizeBusinessTagList(question.diagnosticTags);
  }

  function recordBusinessDiagnostic(history, tags) {
    const valid = normalizeBusinessTagList(tags);
    if (!history || !valid.length) return false;
    const counts = normalizeBusinessMistakeTags(history.mistakeTags);
    valid.forEach((tag) => { counts[tag] = Math.min(10000, (counts[tag] || 0) + 1); });
    history.mistakeTags = counts;
    history.lastMistakeTags = valid;
    return true;
  }

  function recordPracticalDiagnostic(history, question, tags) {
    if (!question || !history) return false;
    if ([BUSINESS_FULLSCORE_BANK_ID, GUARANTEE_SPECIAL_BANK_ID].includes(state.practicalDrill?.bankId)) {
      return recordBusinessDiagnostic(history, tags);
    }
    const valid = normalizePracticalTagList(tags, question.id);
    if (!valid.length) return false;
    const counts = normalizePracticalMistakeTags(history.mistakeTags, question.id);
    valid.forEach((tag) => { counts[tag] = Math.min(10000, (counts[tag] || 0) + 1); });
    history.mistakeTags = counts;
    history.lastMistakeTags = valid;
    return true;
  }

  function practicalScopeLabel(scope) {
    return PRACTICAL_SCOPE_LABELS[scope] || PRACTICAL_SCOPE_LABELS.business;
  }

  function practicalScopeForStudyScope(scope = state.studyScope) {
    if (["business", "rights", "law-other", "all"].includes(scope)) {
      return scope === "law-other" ? "lawOther" : scope;
    }
    return "business";
  }

  function practicalScopeQuestions(scope) {
    return PRACTICAL_QUESTIONS.filter((question) =>
      scope === "all" ||
      question.scopeId === scope ||
      (scope === "lawOther" && ["restrictions", "taxOther"].includes(question.scopeId))
    );
  }

  function fullScoreQuestionsForUnit(unitId) {
    return BUSINESS_FULLSCORE_QUESTIONS.filter((question) => question.unitId === unitId);
  }

  function activePracticalQuestions(drill = state.practicalDrill) {
    if (drill?.bankId === BUSINESS_FULLSCORE_BANK_ID) {
      return drill.sessionIds?.some(isHardBusinessQuestionId)
        ? BUSINESS_HARD_QUESTIONS : BUSINESS_FULLSCORE_QUESTIONS;
    }
    if (drill?.bankId === GUARANTEE_SPECIAL_BANK_ID) return GUARANTEE_SPECIAL_QUESTIONS;
    if (drill?.bankId === SUBJECT_SPRINT_BANK_ID) return SUBJECT_SPRINT_QUESTIONS;
    if (drill?.bankId === VOCABULARY_BANK_ID) return VOCABULARY_QUESTIONS;
    if (drill?.bankId === REFORM_2026_BANK_ID) return REFORM_2026_QUESTIONS;
    return PRACTICAL_QUESTIONS;
  }

  function activePracticalUnits(drill = state.practicalDrill) {
    if (drill?.bankId === BUSINESS_FULLSCORE_BANK_ID) return BUSINESS_FULLSCORE_UNITS;
    if (drill?.bankId === GUARANTEE_SPECIAL_BANK_ID) return GUARANTEE_SPECIAL_UNITS;
    if (drill?.bankId === SUBJECT_SPRINT_BANK_ID) return SUBJECT_SPRINT_UNIT_DEFINITIONS;
    if (drill?.bankId === VOCABULARY_BANK_ID) return VOCABULARY_TOPICS;
    if (drill?.bankId === REFORM_2026_BANK_ID) return REFORM_2026_TOPICS;
    return PRACTICAL_VARIATIONS?.UNITS || [];
  }

  function presentPracticalQuestion(question, bankId, presentationKey) {
    if (!question) return null;
    if (bankId === VOCABULARY_BANK_ID) {
      if (String(presentationKey).startsWith("meaning2:")) question = VOCABULARY_MEANING_QUESTION_BY_ID[question.id];
      const order = BUSINESS_MASTERY.choiceOrder(question.id, presentationKey, 4);
      return {
        ...question,
        choices: order.map((index) => question.choices[index]),
        answer: order.indexOf(question.answer),
        sourceFacts: order.map((index) => question.sourceFacts[index]),
        statementExplanations: order.map((index) => question.statementExplanations[index])
      };
    }
    if (bankId === REFORM_2026_BANK_ID) {
      const order = BUSINESS_MASTERY.choiceOrder(question.id, presentationKey, 4);
      return {
        ...question,
        choices: order.map((index) => question.choices[index]),
        answer: order.indexOf(question.answer),
        sourceFacts: order.map((index) => question.sourceFacts[index]),
        statementExplanations: order.map((index) => question.statementExplanations[index])
      };
    }
    if (bankId === GUARANTEE_SPECIAL_BANK_ID && typeof GUARANTEE_ASSOCIATION_DRILL?.presentQuestion === "function") {
      try {
        const presented = normalizeFullScoreQuestion(
          GUARANTEE_ASSOCIATION_DRILL.presentQuestion(question, presentationKey)
        );
        if (presented?.id === question.id && presented.choices.length === 4) return presented;
      } catch {
        return question;
      }
    }
    if (bankId === SUBJECT_SPRINT_BANK_ID && typeof SUBJECT_SPRINT_BANK?.presentQuestion === "function") {
      try {
        const presented = SUBJECT_SPRINT_BANK.presentQuestion(question.id, presentationKey);
        if (presented?.id === question.id && presented.choices?.length === 4) {
          return {
            ...question,
            ...presented,
            scopeId: question.scopeId,
            unitId: question.unitId,
            unitLabel: question.unitLabel,
            unitPage: question.unitPage,
            statementExplanations: Array.isArray(presented.statementExplanations)
              ? presented.statementExplanations.map(String)
              : Array.isArray(presented.choiceExplanations)
                ? presented.choiceExplanations.map(String)
                : question.statementExplanations
          };
        }
      } catch {
        return question;
      }
    }
    if (bankId !== BUSINESS_FULLSCORE_BANK_ID) return question;
    const bank = BUSINESS_HARD_QUESTION_BY_ID[question.id] ? BUSINESS_HARD_BANK : BUSINESS_FULLSCORE_BANK;
    if (typeof bank?.presentQuestion === "function") {
      try {
        const presented = normalizeFullScoreQuestion(
          bank.presentQuestion(question, presentationKey)
        );
        if (presented?.id === question.id && presented.choices.length === 4) return presented;
      } catch {
        // Fall through to the local deterministic presentation. Bank content stays intact.
      }
    }
    const order = BUSINESS_MASTERY.choiceOrder(question.id, presentationKey, question.choices.length);
    const statementExplanations = Array.isArray(question.statementExplanations)
      ? question.formatKey === "single"
        ? order.map((index) => question.statementExplanations[index]).filter(Boolean)
        : [...question.statementExplanations]
      : [];
    return {
      ...question,
      choices: order.map((index) => question.choices[index]),
      answer: order.indexOf(question.answer),
      statementExplanations
    };
  }

  function nextPracticalRetryPresentationKey(question, bankId, baseKey, previousKey, sequence) {
    if (!question || ![BUSINESS_FULLSCORE_BANK_ID, GUARANTEE_SPECIAL_BANK_ID, SUBJECT_SPRINT_BANK_ID, VOCABULARY_BANK_ID, REFORM_2026_BANK_ID].includes(bankId)) {
      return "";
    }
    const previous = presentPracticalQuestion(question, bankId, previousKey || baseKey);
    if (!previous?.choices?.length) return previousKey || baseKey || "";
    const root = String(baseKey || previousKey || "retry")
      .replace(/[^0-9a-z:_-]/gi, "")
      .slice(0, 56);
    let changedOrderKey = "";
    for (const suffix of "abcdefghijklmnop") {
      const candidateKey = `${root}:retry:${Math.max(1, Number(sequence) || 1)}:${suffix}`.slice(0, 80);
      const candidate = presentPracticalQuestion(question, bankId, candidateKey);
      if (!candidate?.choices?.length) continue;
      if (candidate.answer !== previous.answer) return candidateKey;
      if (!changedOrderKey && candidate.choices.join("\u0000") !== previous.choices.join("\u0000")) {
        changedOrderKey = candidateKey;
      }
    }
    return changedOrderKey || previousKey || baseKey || "";
  }

  function renderPracticalDrillLauncher() {
    if (!elements.practicalDrillStartButton) return;
    const requestedScope = String(elements.practicalDrillScope?.value || state.practicalDrill.scope);
    const scope = PRACTICAL_SCOPES.includes(requestedScope) ? requestedScope : "business";
    const requestedSize = Number(elements.practicalDrillSize?.value || state.practicalDrill.sessionSize);
    const sessionSize = PRACTICAL_SESSION_SIZES.includes(requestedSize) ? requestedSize : 10;
    const visibleSize = Math.min(sessionSize, practicalScopeQuestions(scope).length);
    elements.practicalDrillStartButton.textContent =
      `${practicalScopeLabel(scope)}を${visibleSize}問で始める`;
  }

  function practicalPriority(question, drill = state.practicalDrill) {
    const history = drill.history[question.id] || {};
    return BUSINESS_MASTERY.priorityFor({
      ...history,
      lastConfidence: drill.retryIds.includes(question.id) ? "wrong" : history.lastConfidence
    }, new Date());
  }

  function practicalDiagnosticWeight(question, drill = state.practicalDrill) {
    if (![BUSINESS_FULLSCORE_BANK_ID, SUBJECT_SPRINT_BANK_ID].includes(drill?.bankId)) return 0;
    const tags = drill?.bankId === BUSINESS_FULLSCORE_BANK_ID
      ? normalizeBusinessMistakeTags(drill.history?.[question.id]?.mistakeTags)
      : normalizePracticalMistakeTags(drill.history?.[question.id]?.mistakeTags, question.id);
    return Object.values(tags)
      .reduce((sum, count) => sum + count, 0);
  }

  function buildPracticalQueueFrom(eligible, requestedSize, units, drill = state.practicalDrill) {
    const target = Math.min(requestedSize, eligible.length);
    const groups = new Map();
    eligible.forEach((question) => {
      const group = groups.get(question.unitId) || [];
      group.push(question);
      groups.set(question.unitId, group);
    });
    const rotation = drill.sessionsCompleted || 0;
    groups.forEach((items) => {
      items.sort((left, right) =>
        practicalPriority(left, drill) - practicalPriority(right, drill) ||
        practicalDiagnosticWeight(right, drill) - practicalDiagnosticWeight(left, drill) ||
        (drill.history[left.id]?.attempts || 0) - (drill.history[right.id]?.attempts || 0) ||
        (((Number(left.queueRank) || 0) - rotation) % 4 + 4) % 4 -
          ((((Number(right.queueRank) || 0) - rotation) % 4 + 4) % 4) ||
        left.id.localeCompare(right.id)
      );
    });
    const unitOrder = (units || [])
      .filter((unit) => groups.has(unit.id))
      .sort((left, right) => {
        const leftBest = Math.min(...groups.get(left.id).map((question) => practicalPriority(question, drill)));
        const rightBest = Math.min(...groups.get(right.id).map((question) => practicalPriority(question, drill)));
        const leftWeight = Math.max(...groups.get(left.id).map((question) => practicalDiagnosticWeight(question, drill)));
        const rightWeight = Math.max(...groups.get(right.id).map((question) => practicalDiagnosticWeight(question, drill)));
        return leftBest - rightBest ||
          rightWeight - leftWeight ||
          (((left.part * 31 + left.page - rotation * 7) % 997) + 997) % 997 -
            ((((right.part * 31 + right.page - rotation * 7) % 997) + 997) % 997);
      });
    const result = [];
    for (const priority of [0, 1, 2, 3, 4, 5]) {
      const priorityGroups = new Map(unitOrder.map((unit) => [
        unit.id,
        (groups.get(unit.id) || []).filter((question) => practicalPriority(question, drill) === priority)
      ]));
      const rounds = Math.max(0, ...[...priorityGroups.values()].map((items) => items.length));
      for (let round = 0; result.length < target && round < rounds; round += 1) {
        unitOrder.forEach((unit) => {
          const question = priorityGroups.get(unit.id)?.[round];
          if (question && result.length < target) result.push(question.id);
        });
      }
      if (result.length >= target) break;
    }
    return result;
  }

  function buildPracticalQueue(scope, requestedSize) {
    return buildPracticalQueueFrom(
      practicalScopeQuestions(scope),
      requestedSize,
      PRACTICAL_VARIATIONS?.UNITS || []
    );
  }

  function subjectSprintTopicDefinition(scope, topicId) {
    if (scope === "rights") return SUBJECT_SPRINT_RIGHTS_TOPICS[String(topicId || "")] || null;
    if (scope === "other") return topicId === "price" ? { id: "price", label: "価格", sourceQuestionIds: DAILY_COVERAGE.PRICE_IDS } : topicId === "exempt" ? { id: "exempt", label: "問46〜50", sourceQuestionIds: DAILY_COVERAGE.EXEMPT_IDS } : null;
    if (scope === "taxOther") return SUBJECT_SPRINT_TAX_TOPICS[String(topicId || "")] || null;
    if (scope !== "restrictions") return null;
    const topic = SUBJECT_SPRINT_RESTRICTION_TOPICS[String(topicId || "")];
    return topic || null;
  }

  function cityPlanningSubjectSprintComplete() {
    const contacts = subjectSprintSourceContacts("restrictions");
    return SUBJECT_SPRINT_CITY_PLANNING_SOURCE_IDS.every((id) => isContacted(id) || contacts.has(id));
  }

  function subjectSprintSessionTopic(drill = state.practicalDrill) {
    if (drill?.bankId !== SUBJECT_SPRINT_BANK_ID || !["rights", "restrictions", "taxOther", "other"].includes(drill?.scope)) return null;
    const token = String(drill.presentationKey || "")
      .split(":")
      .find((part) => part.startsWith("topic-"));
    return subjectSprintTopicDefinition(drill.scope, token?.slice(6));
  }

  function isRightsKnockSession(drill = state.practicalDrill) {
    return drill?.bankId === SUBJECT_SPRINT_BANK_ID && drill?.scope === "rights" &&
      Boolean(subjectSprintSessionTopic(drill));
  }

  function isRestrictionExamDrill(drill = state.practicalDrill) {
    return drill?.bankId === SUBJECT_SPRINT_BANK_ID &&
      drill?.scope === "restrictions" &&
      String(drill.presentationKey || "").includes(":topic-exam:");
  }

  function completeRestrictionExamResult(drill, completedAt) {
    if (!isRestrictionExamDrill(drill) || !drill?.sessionStartedAt) return null;
    const answers = drill.restrictionExamSession?.answers || {};
    const firstPass = drill.sessionIds
      .map((id) => answers[id])
      .filter(Boolean);
    const elapsedMs = drill.restrictionExamSession?.elapsedMs ?? trainingElapsed(drill, drill.sessionStartedAt, Date.parse(completedAt));
    if (!Number.isFinite(elapsedMs)) return null;
    return normalizeRestrictionExamResult({
      presentationKey: drill.presentationKey,
      startedAt: drill.sessionStartedAt,
      completedAt,
      elapsedMs,
      firstPassAnswered: firstPass.length,
      firstPassCorrect: firstPass.filter((answer) => answer.correct).length,
      groundedCorrect: firstPass.filter((answer) =>
        answer.correct && answer.predictedConfidence === "confident"
      ).length,
      uncertainAnswers: firstPass.filter((answer) => answer.predictedConfidence === "uncertain").length,
      guessAnswers: firstPass.filter((answer) => answer.predictedConfidence === "guess").length
    });
  }

  function currentRestrictionExamResult(drill = state.practicalDrill) {
    const result = drill?.restrictionExamResult;
    return result?.presentationKey === drill?.presentationKey ? result : null;
  }

  function restrictionExamTimeText(drill = state.practicalDrill) {
    if (!isRestrictionExamDrill(drill)) return "";
    const result = currentRestrictionExamResult(drill);
    if (result) {
      return `初回 ${formatElapsed(result.elapsedMs)} / ${RESTRICTION_EXAM_TARGET_MINUTES}:00`;
    }
    const startedAt = Date.parse(drill.sessionStartedAt || "");
    if (!Number.isFinite(startedAt)) return `残り ${RESTRICTION_EXAM_TARGET_MINUTES}:00`;
    const remainingMs = RESTRICTION_EXAM_TARGET_MS - (drill.restrictionExamSession?.elapsedMs ?? trainingElapsed(drill, drill.sessionStartedAt));
    return remainingMs >= 0
      ? `残り ${formatElapsed(remainingMs)}`
      : `超過 +${formatElapsed(Math.abs(remainingMs))}`;
  }

  function renderPracticalDrillTimer(drill = state.practicalDrill) {
    if (!elements.practicalDrillRetryStatus || !isRestrictionExamDrill(drill) ||
        !["active", "retry"].includes(drill.stage)) return false;
    const sessionRetryCount = drill.retryIds.filter((id) => drill.sessionIds.includes(id)).length;
    const result = currentRestrictionExamResult(drill);
    const over = result
      ? result.elapsedMs > RESTRICTION_EXAM_TARGET_MS
      : (drill.restrictionExamSession?.elapsedMs ?? trainingElapsed(drill, drill.sessionStartedAt)) > RESTRICTION_EXAM_TARGET_MS;
    elements.practicalDrillRetryStatus.classList.toggle("is-over", Boolean(over));
    elements.practicalDrillRetryStatus.textContent =
      `${restrictionExamTimeText(drill)}・再出題 ${sessionRetryCount}`;
    return true;
  }

  function sprintRankingState() {
    return { ...state.practicalDrill, bankId: SUBJECT_SPRINT_BANK_ID, retryIds: practicalRetryIdsForBank(SUBJECT_SPRINT_BANK_ID) };
  }

  function buildRestrictionExamQueue() {
    const ranking = sprintRankingState();
    const units = SUBJECT_SPRINT_UNIT_DEFINITIONS.filter((unit) => unit.scopeId === "restrictions");
    const selected = RESTRICTION_EXAM_TOPIC_PLAN.flatMap(({ topicId, count }) => {
      const topic = subjectSprintTopicDefinition("restrictions", topicId);
      const eligible = SUBJECT_SPRINT_QUESTIONS.filter((question) =>
        question.scopeId === "restrictions" && topic?.sourceQuestionIds.includes(question.sourceQuestionId)
      );
      return buildPracticalQueueFrom(
        eligible,
        eligible.length,
        units,
        ranking
      ).slice(0, count);
    });
    return [...SUBJECT_SPRINT_BANK.diversify(selected)].slice(0, RESTRICTION_EXAM_SESSION_SIZE);
  }

  function buildSubjectSprintQueue(scope, requestedSize, topicId = "", daily = false) {
    const topic = subjectSprintTopicDefinition(scope, topicId);
    if (scope === "restrictions" && topic?.id === "exam") {
      return buildRestrictionExamQueue();
    }
    const topicSourceIds = topic ? new Set(topic.sourceQuestionIds) : null;
    const eligible = SUBJECT_SPRINT_QUESTIONS.filter((question) =>
      question.scopeId === scope && (!topicSourceIds || topicSourceIds.has(question.sourceQuestionId)) &&
      !(scope === "rights" && topic?.id === "untouched" && state.practicalDrill.history[question.id]?.attempts > 0)
    );
    const units = SUBJECT_SPRINT_UNIT_DEFINITIONS.filter((unit) => unit.scopeId === scope);
    const target = Math.min(Math.max(1, Number(requestedSize) || eligible.length), eligible.length);
    const rankedIds = buildPracticalQueueFrom(
      eligible,
      eligible.length,
      units,
      sprintRankingState()
    );
    if (daily) {
      // 日課は元問題ごとに集計する。通常の弱点演習は従来どおり再戦を優先する。
      const seen = new Set([...new Set(eligible.map(DAILY_COVERAGE.category))].flatMap(category => [...answeredTodaySourceIds(category)]));
      const pool = scope === "restrictions" ? SUBJECT_SPRINT_BANK.diversify(rankedIds) : rankedIds;
      const rank = id => Number(seen.has(SUBJECT_SPRINT_QUESTION_BY_ID[id].sourceQuestionId));
      return [...pool].sort((a, b) => rank(a) - rank(b)).slice(0, target);
    }
    if (["restrictions", "taxOther"].includes(scope) && topic?.id === "authored") {
      // Balance topics without changing the unseen/retry order within each.
      const pools = new Map();
      for (const id of rankedIds) {
        const anchor = SUBJECT_SPRINT_QUESTION_BY_ID[id].sourceAnchor;
        if (!pools.has(anchor)) pools.set(anchor, []);
        pools.get(anchor).push(id);
      }
      const allocations = [...pools].map(([anchor, ids], order) => {
        const share = target * ids.length / eligible.length;
        return { anchor, ids, order, take: Math.floor(share), remainder: share % 1 };
      });
      let extra = target - allocations.reduce((sum, item) => sum + item.take, 0);
      for (const item of [...allocations].sort((a, b) => b.remainder - a.remainder || a.order - b.order)) {
        if (extra-- > 0) item.take += 1;
      }
      const selected = new Set(allocations.flatMap(item => item.ids.slice(0, item.take)));
      return SUBJECT_SPRINT_BANK.diversify(rankedIds.filter(id => selected.has(id)));
    }
    return scope === "restrictions"
      ? SUBJECT_SPRINT_BANK.diversify(rankedIds).slice(0, target)
      : rankedIds.slice(0, target);
  }

  function restrictionMasterySummary() {
    const questions = SUBJECT_SPRINT_QUESTIONS.filter((question) => question.scopeId === "restrictions");
    const now = new Date();
    const items = questions.map((question) => {
      const history = state.practicalDrill?.history?.[question.id] || {};
      return {
        question,
        history,
        masteryState: BUSINESS_MASTERY.stateFor(history, now)
      };
    });
    const reviewStates = new Set(["retry", "due"]);
    return {
      total: items.length,
      contacted: items.filter(({ history }) => history.attempts > 0).length,
      grounded: items.filter(({ history }) => history.lastConfidence === "confident").length,
      retained: items.filter(({ masteryState }) => ["retained", "durable"].includes(masteryState)).length,
      review: items.filter(({ masteryState }) => reviewStates.has(masteryState)).length,
      guesses: items.reduce((sum, { history }) => sum + (history.guessAnswers || 0), 0),
      overconfident: items.reduce((sum, { history }) => sum + (history.overconfidentWrong || 0), 0),
      items
    };
  }

  function renderRightsTransferStatus() {
    const status = document.querySelector("#rightsTransferStatus");
    const button = document.querySelector("#rightsTransferStart");
    if (!status || !button) return;
    const ledger = RIGHTS_TRANSFER.normalize(state.rightsTransferQuiz);
    button.disabled = ledger.version !== 1 || saveStoreSession?.writeBlocked;
    button.textContent = ledger.session && !ledger.session.completedAt ? "条件判断6問の続きから再開" : ledger.firstResult ? "条件判断6問を解き直す" : "条件を変えた6問で判断力を確認";
    status.textContent = ledger.firstResult ? `初回 ${ledger.firstResult.score}/6${ledger.lastResult?.sessionId !== ledger.firstSessionId ? `・直近の解き直し ${ledger.lastResult.score}/6` : ""}。本試験の初見得点とは別の、6問の条件判断です。` : ledger.firstStartedAt ? `途中の回答を保存しています。最初の結果は6問を終えてから表示します。` : "保証・債権譲渡の別事例。最初の結果と解き直しを分けて保存します。";
  }

  function startRightsTransferQuiz() {
    const previous = cloneStateForSync(state);
    try {
      state.rightsTransferQuiz = RIGHTS_TRANSFER.start(state.rightsTransferQuiz, createOpaqueId("rights-transfer"), new Date().toISOString());
      if (!saveState()) { state = previous; setTodayCommandStatus("条件判断の開始を保存できませんでした。もう一度お試しください。", true); return; }
      renderRightsTransferQuiz();
      renderRightsTransferStatus();
      const dialog = document.querySelector("#rightsTransferDialog");
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
    } catch { state = previous; setTodayCommandStatus("保存された条件判断を確認できませんでした。保存管理をご確認ください。", true); }
  }

  function answerRightsTransferQuiz(id, selected) {
    if (RIGHTS_TRANSFER.current(state.rightsTransferQuiz)?.id !== id) return;
    const previous = cloneStateForSync(state);
    try {
      state.rightsTransferQuiz = RIGHTS_TRANSFER.answer(state.rightsTransferQuiz, id, selected, new Date().toISOString());
      if (!saveState()) { state = previous; document.querySelector("#rightsTransferMessage").textContent = "回答を保存できませんでした。加算していません。もう一度選んでください。"; return; }
      window.TAKKEN_USAGE_COUNTS?.firstAnswer();
      renderRightsTransferQuiz();
      const dialog = document.querySelector("#rightsTransferDialog");
      dialog.scrollTop = 0;
      dialog.querySelector("#rightsTransferProgress").focus({ preventScroll: true });
      const buttons = dialog.querySelectorAll("[data-transfer-choice]");
      buttons.forEach(button => { button.disabled = true; });
      setTimeout(() => buttons.forEach(button => { button.disabled = false; }), 400);
      renderRightsTransferStatus();
    } catch { state = previous; document.querySelector("#rightsTransferMessage").textContent = "回答を保存できませんでした。もう一度選んでください。"; }
  }

  function renderRightsTransferQuiz() {
    const ledger = RIGHTS_TRANSFER.normalize(state.rightsTransferQuiz);
    const q = RIGHTS_TRANSFER.current(ledger);
    const content = document.querySelector("#rightsTransferContent");
    const progress = document.querySelector("#rightsTransferProgress");
    document.querySelector("#rightsTransferMessage").textContent = "";
    content.replaceChildren();
    if (q) {
      const position = Object.keys(ledger.session.answers).length + 1;
      progress.textContent = `${ledger.session.id === ledger.firstSessionId ? "最初の確認" : "解き直し"} ${position}/6。途中の正誤・解説は6問終了後に表示します。法令基準日：2026年4月1日。`;
      content.dataset.questionId = q.id;
      const premise = document.createElement("p"); premise.textContent = q.premise;
      const stem = document.createElement("p"); stem.textContent = q.stem;
      const choices = document.createElement("div"); choices.className = "transfer-choices";
      BUSINESS_MASTERY.choiceOrder(q.id, ledger.session.id, 4).forEach((canonicalIndex, shownIndex) => {
        const button = document.createElement("button"); button.type = "button";
        button.dataset.transferChoice = String(canonicalIndex);
        button.textContent = `${shownIndex + 1}. ${q.choices[canonicalIndex]}`;
        button.addEventListener("click", () => answerRightsTransferQuiz(q.id, canonicalIndex));
        choices.append(button);
      });
      content.append(premise, stem, choices);
      return;
    }
    delete content.dataset.questionId;
    const result = ledger.lastResult;
    if (!result) { progress.textContent = "途中の回答を確認してください。学習に戻って続きから再開できます。"; return; }
    progress.textContent = `${result.sessionId === ledger.firstSessionId ? "最初の結果" : "解き直しの結果"} ${result.score}/6。初回 ${ledger.firstResult?.score ?? "未完了"}/6。正解数は本試験の得点・定着・日課に加算しません。`;
    for (const item of RIGHTS_TRANSFER.QUESTIONS) {
      const selected = result.answers[item.id]?.selected;
      const article = document.createElement("article"); article.dataset.transferReview = item.id;
      const heading = document.createElement("h3"); heading.textContent = `${selected === item.answer ? "正解" : "誤答"}：${item.topic}`;
      const premise = document.createElement("p"); premise.textContent = item.premise;
      const chosen = document.createElement("p"); chosen.textContent = `あなたの回答：${item.choices[selected]} / 正解：${item.choices[item.answer]}`;
      const contrast = document.createElement("p"); contrast.textContent = item.contrast;
      const details = document.createElement("details");
      const summary = document.createElement("summary"); summary.textContent = "全選択肢の理由を確認";
      details.append(summary);
      item.choices.forEach((choice, i) => { const p = document.createElement("p"); p.textContent = `${i === item.answer ? "○" : "×"} ${choice} → ${item.reasons[i]}`; details.append(p); });
      const source = document.createElement("a"); source.className = "official-source-link"; source.href = item.sourceUrl; source.target = "_blank"; source.rel = "noopener noreferrer"; source.textContent = `${item.locator}（基準日 ${item.legalBaseline}、確認日 ${item.verifiedAt}）`;
      article.append(heading, premise, chosen, contrast, details, source); content.append(article);
    }
  }


  function renderRightsMastery() {
    renderRightsTransferStatus();
    if (!elements.rightsMasteryTwenty) return;
    const items = SUBJECT_SPRINT_QUESTIONS.filter((question) => question.scopeId === "rights").map((question) => {
      const history = state.practicalDrill.history[question.id] || {};
      return { question, history, masteryState: BUSINESS_MASTERY.stateFor(history, new Date()) };
    });
    const total = items.length;
    const contacted = items.filter(({ history }) => history.attempts > 0).length;
    const grounded = items.filter(({ history }) => history.lastConfidence === "confident").length;
    const retained = items.filter(({ masteryState }) => ["retained", "durable"].includes(masteryState)).length;
    const review = items.filter(({ masteryState }) => ["retry", "due"].includes(masteryState)).length;
    const guesses = items.reduce((sum, { history }) => sum + (history.guessAnswers || 0), 0);
    const untouched = total - contacted;
    elements.rightsMasteryContacted.textContent = `${contacted} / ${total}`;
    elements.rightsMasteryGrounded.textContent = `${grounded} / ${total}`;
    elements.rightsMasteryRetained.textContent = `${retained} / ${total}`;
    elements.rightsMasteryGuesses.textContent = String(guesses);

    const active = activeLearningSession("rights");
    const rightsActive = active?.kind === "practical";
    elements.rightsMasteryTwenty.disabled = !SUBJECT_SPRINT_READY || Boolean(active && !rightsActive);
    elements.rightsMasteryTwenty.textContent = rightsActive ? "権利セットの続きから再開"
      : active ? "試験終了後に開始できます" : "弱点・未接触を20問ノック";
    elements.rightsMasteryFresh.disabled = !SUBJECT_SPRINT_READY || active || untouched === 0;
    elements.rightsMasteryFresh.textContent = untouched > 0
      ? `未接触から${Math.min(RIGHTS_KNOCK_SESSION_SIZE, untouched)}問（残り${untouched}問）` : "未接触はありません";
    elements.rightsMasteryAll.disabled = !SUBJECT_SPRINT_READY || active;
    elements.rightsMasteryAll.textContent = `全${total}問を総点検`;
    elements.rightsMasteryTopic.disabled = !SUBJECT_SPRINT_READY || active;
    if (!elements.rightsMasteryTopic.options.length) {
      for (const topic of RIGHTS_KNOCK_THEMES) {
        const option = document.createElement("option");
        option.value = topic.id;
        option.textContent = `${topic.label}（${topic.sourceQuestionIds.length}問）`;
        elements.rightsMasteryTopic.append(option);
      }
    }
    const topic = subjectSprintTopicDefinition("rights", elements.rightsMasteryTopic.value);
    elements.rightsMasteryTopicStart.disabled = !SUBJECT_SPRINT_READY || active || !topic;
    elements.rightsMasteryTopicStart.textContent = `このテーマの${topic?.sourceQuestionIds.length || 0}問を始める`;
    elements.rightsMasteryStatus.textContent = rightsActive
      ? `権利セットを保存しています。要再戦${review}問。続きから再開できます。`
      : active ? `${active.label}を終えると権利ノックを選べます。`
      : review > 0 ? `要再戦${review}問を優先。迷い・ヤマ勘で正解した問題も解き直します。`
      : untouched > 0 ? `未接触${untouched}問。20問ずつ進めるか、テーマを選んで補修します。`
      : `${total}問へ接触済み。別日定着${retained}/${total}。復習期限が来た問題を優先します。`;
    elements.rightsMasteryTopics.replaceChildren(...RIGHTS_KNOCK_THEMES.map((theme) => {
      const sourceIds = new Set(theme.sourceQuestionIds);
      const themeItems = items.filter(({ question }) => sourceIds.has(question.sourceQuestionId));
      const groundedCount = themeItems.filter(({ history }) => history.lastConfidence === "confident").length;
      const reviewCount = themeItems.filter(({ masteryState }) => ["retry", "due"].includes(masteryState)).length;
      const article = document.createElement("article");
      article.dataset.state = reviewCount ? "review" : groundedCount === themeItems.length ? "grounded" : "learning";
      const label = document.createElement("span");
      label.textContent = theme.label;
      const value = document.createElement("strong");
      value.textContent = `${groundedCount} / ${themeItems.length}`;
      const note = document.createElement("small");
      note.textContent = reviewCount ? `要再戦 ${reviewCount}` : "根拠あり正答";
      article.append(label, value, note);
      return article;
    }));
  }

  function renderRestrictionMastery() {
    if (!elements.restrictionMasteryPanel) return;
    const summary = restrictionMasterySummary();
    elements.restrictionMasteryContacted.textContent = `${summary.contacted} / ${summary.total}`;
    elements.restrictionMasteryGrounded.textContent = `${summary.grounded} / ${summary.total}`;
    elements.restrictionMasteryRetained.textContent = `${summary.retained} / ${summary.total}`;
    elements.restrictionMasteryGuesses.textContent = String(summary.guesses);

    const legalSlot = ["restrictions/exam", "restrictions/precision", "restrictions/authored", "restrictions"]
      .find(slot => drillFor(slot)) || "restrictions";
    const legalDrill = drillFor(legalSlot);
    const active = activeLearningSession(legalSlot);
    const legalSessionActive = active?.kind === "practical";
    const legalSessionTopic = legalSessionActive ? subjectSprintSessionTopic(legalDrill) : null;
    const anotherSessionActive = Boolean(active) && !legalSessionActive;
    const latestExam = state.practicalDrill?.restrictionExamResult;
    if (legalSessionActive) {
      elements.restrictionMasteryStatus.textContent = isRestrictionExamDrill(legalDrill)
        ? `8問診断進行中。${restrictionExamTimeText(legalDrill)}。ヤマ勘を分けて記録してください。一時停止しても保存位置から再開できます。`
        : legalSessionTopic?.id === "precision"
          ? `境界・主体8問を特訓中。4点確認を続けてください。再開時は4点をもう一度確認します。`
          : `法令セット進行中。要再戦は${summary.review}問。一時停止しても保存位置から再開できます。`;
    } else if (anotherSessionActive) {
      elements.restrictionMasteryStatus.textContent =
        "別の学習セットが進行中です。先に保存位置から完了すると、法令診断を開始できます。";
    } else if (latestExam) {
      const verdict = latestExam.passed ? "合格圏目安" : "要再診断";
      elements.restrictionMasteryStatus.textContent =
        `直近8問は根拠あり${latestExam.groundedCorrect}/8・${formatElapsed(latestExam.elapsedMs)}/${RESTRICTION_EXAM_TARGET_MINUTES}:00・${verdict}。` +
        `${summary.review ? `要再戦${summary.review}問を20問ノックで回収します。` : "別日にも再現して定着判定へ進みます。"}`;
    } else if (summary.review > 0) {
      elements.restrictionMasteryStatus.textContent =
        `要再戦${summary.review}問。${summary.guesses ? `ヤマ勘回答は累計${summary.guesses}回。` : ""}弱点・未接触20問ノックで先に回収します。`;
    } else if (summary.contacted < summary.total) {
      elements.restrictionMasteryStatus.textContent =
        `未接触${summary.total - summary.contacted}問。まず8問診断で、知識不足とヤマ勘を分けて測ります。`;
    } else if (summary.retained < summary.total) {
      elements.restrictionMasteryStatus.textContent =
        `${summary.total}問へ接触済み。別日定着は${summary.retained}/${summary.total}です。期限到来ごとに8問診断を回します。`;
    } else {
      elements.restrictionMasteryStatus.textContent =
        `${summary.total}問すべて別日定着。法令8問を12分以内・根拠あり7/8以上で維持します。`;
    }

    const controlsDisabled = !SUBJECT_SPRINT_READY || anotherSessionActive;
    elements.restrictionTopicOpen.disabled = controlsDisabled;
    for (const [button, slot, label, resume] of [
      [elements.restrictionExamStart, "restrictions/exam", `法令${RESTRICTION_EXAM_SESSION_SIZE}問・${RESTRICTION_EXAM_TARGET_MINUTES}分 根拠診断`, "法令8問診断"],
      [elements.restrictionMasteryTwenty, "restrictions", "弱点・未接触を20問ノック", "法令ノック"],
      [elements.restrictionPrecisionStart, "restrictions/precision", "境界・主体8問を特訓", "境界・主体8問"],
      [elements.restrictionAuthoredTwenty, "restrictions/authored", "新作72問から20問", "法令の新作"]
    ]) {
      button.disabled = controlsDisabled;
      button.textContent = drillFor(slot) ? `${resume}を再開` : label;
    }
    for (const button of document.querySelectorAll("[data-subject-sprint]")) {
      const scope = button.dataset.subjectSprint;
      const topic = subjectSprintTopicDefinition(scope, button.dataset.subjectSprintTopic);
      const saved = drillFor(sprintSlot(scope, topic));
      button.dataset.startLabel ||= button.textContent;
      button.textContent = saved ? `${subjectSprintSessionTopic(saved)?.label || practicalScopeLabel(scope)}を再開` : button.dataset.startLabel;
      button.disabled = controlsDisabled;
    }

    elements.restrictionMasteryTopics.replaceChildren(...RESTRICTION_MASTERY_TOPIC_IDS.map((topicId) => {
      const topic = subjectSprintTopicDefinition("restrictions", topicId);
      const sourceIds = new Set(topic.sourceQuestionIds);
      const topicItems = summary.items.filter(({ question }) => sourceIds.has(question.sourceQuestionId));
      const grounded = topicItems.filter(({ history }) => history.lastConfidence === "confident").length;
      const review = topicItems.filter(({ masteryState }) => ["retry", "due"].includes(masteryState)).length;
      const article = document.createElement("article");
      article.dataset.state = review ? "review" : grounded === topicItems.length ? "grounded" : "learning";
      const label = document.createElement("span");
      label.textContent = topic.label;
      const value = document.createElement("strong");
      value.textContent = `${grounded} / ${topicItems.length}`;
      const note = document.createElement("small");
      note.textContent = review ? `要再戦 ${review}` : "根拠あり";
      article.append(label, value, note);
      return article;
    }));
  }

  function buildPracticalUnitQueue(unitId) {
    const drill = state.practicalDrill;
    const rotation = drill.sessionsCompleted || 0;
    return practicalQuestionsForUnit(unitId)
      .sort((left, right) =>
        practicalPriority(left, drill) - practicalPriority(right, drill) ||
        (drill.history[left.id]?.attempts || 0) - (drill.history[right.id]?.attempts || 0) ||
        ((left.queueRank - rotation) % 4 + 4) % 4 -
          (((right.queueRank - rotation) % 4 + 4) % 4) ||
        left.id.localeCompare(right.id)
      )
      .map((question) => question.id);
  }

  function currentPracticalQuestion() {
    const drill = state.practicalDrill;
    return practicalQuestionFor(drill?.queue?.[drill.position], drill?.bankId);
  }

  function currentPresentedPracticalQuestion() {
    const drill = state.practicalDrill;
    const question = currentPracticalQuestion();
    return presentPracticalQuestion(
      question,
      drill?.bankId,
      drill?.presentationOverrides?.[question?.id] || drill?.presentationKey
    );
  }

  function practicalReasoningStep(index, label, text) {
    const item = document.createElement("li");
    const marker = document.createElement("span");
    marker.textContent = String(index);
    const copy = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = label;
    const body = document.createElement("p");
    body.textContent = text;
    copy.append(heading, body);
    item.append(marker, copy);
    return item;
  }

  function practicalStatementReviewData(question) {
    const sourceFacts = Array.isArray(question.sourceFacts) ? question.sourceFacts : [];
    const formatKey = question.formatKey || (question.format === "単一選択"
      ? "single"
      : question.format === "組合せ問題"
        ? "combination"
        : question.format === "個数問題" ? "count" : "");
    const labels = formatKey === "single"
      ? ["1", "2", "3", "4"]
      : formatKey === "combination" && sourceFacts.length === 4 && !BUSINESS_HARD_QUESTION_BY_ID[question.id] && !question.authoredCase
        ? ["ア-1", "ア-2", "イ-1", "イ-2"]
        : ["ア", "イ", "ウ", "エ"];
    if (sourceFacts.length) {
      return sourceFacts.map((fact, index) => ({
        label: labels[index] || String(index + 1),
        verdict: fact.truth ? "○" : "×",
        premise: String(fact.presentedContext || fact.context || ""),
        statement: String(fact.presentedStatement || fact.statement || ""),
        reason: String(fact.reason || "") + (question.authoredCase && fact.sourceLocator ? `（${fact.sourceLocator}）` : "")
      }));
    }

    return (question.statementExplanations || []).map((value, index) => {
      const text = String(value || "").trim();
      const parsed = text.match(/^([^\s]+)\s+([○×])\s+(.+)$/);
      return {
        label: parsed?.[1] || labels[index] || String(index + 1),
        verdict: parsed?.[2] || "",
        premise: "",
        statement: "",
        reason: parsed?.[3] || text
      };
    }).filter((item) => item.reason);
  }

  function practicalStatementReviewStep(question) {
    const item = document.createElement("li");
    item.className = "practical-statement-review-step";
    const marker = document.createElement("span");
    marker.textContent = "2";
    const copy = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = "各記述を1つずつ判定";
    const intro = document.createElement("p");
    intro.className = "practical-statement-review-intro";
    const aggregateFormat = ["combination", "count", "case"].includes(question.formatKey) ||
      /個数|組合せ/.test(String(question.format || ""));
    intro.textContent = aggregateFormat
      ? "個数・組合せの答え合わせではなく、各記述がなぜ○／×になるかを確認する。"
      : "正解肢だけでなく、各記述がなぜ○／×になるかを確認する。";
    const entries = practicalStatementReviewData(question);
    if (!entries.length) {
      entries.push({
        label: "判断",
        verdict: "",
        premise: "",
        statement: "",
        reason: String(question.explain || "正解肢と各肢の根拠を確認する。")
      });
    }
    const premiseUses = new Map();
    entries.forEach((entry, index) => {
      if (!entry.premise) return;
      if (!premiseUses.has(entry.premise)) premiseUses.set(entry.premise, []);
      premiseUses.get(entry.premise).push(index);
    });
    const sharedPremiseGroups = [...premiseUses.entries()]
      .filter(([, indexes]) => indexes.length > 1)
      .map(([text, indexes]) => ({ text, indexes }));
    const sharedPremiseTexts = new Set(sharedPremiseGroups.map((group) => group.text));
    const review = document.createElement("div");
    review.className = "practical-statement-review";
    review.setAttribute("role", "list");

    entries.forEach((entry) => {
      const card = document.createElement("article");
      card.className = "practical-statement-review-card";
      card.classList.toggle("is-correct", entry.verdict === "○");
      card.classList.toggle("is-wrong", entry.verdict === "×");
      card.setAttribute("role", "listitem");
      const cardHead = document.createElement("header");
      const label = document.createElement("strong");
      label.textContent = entry.label;
      const verdict = document.createElement("span");
      verdict.className = "practical-statement-verdict";
      verdict.textContent = entry.verdict === "○" ? "○ 正しい" : entry.verdict === "×" ? "× 誤り" : "根拠";
      cardHead.append(label, verdict);
      const details = document.createElement("dl");
      const appendDetail = (term, description) => {
        if (!description) return;
        const row = document.createElement("div");
        const key = document.createElement("dt");
        key.textContent = term;
        const value = document.createElement("dd");
        value.textContent = description;
        row.append(key, value);
        details.append(row);
      };
      appendDetail("前提", sharedPremiseTexts.has(entry.premise) ? "" : entry.premise);
      appendDetail("記述", entry.statement);
      appendDetail("理由・ルール", entry.reason);
      card.append(cardHead, details);
      review.append(card);
    });
    copy.append(heading, intro);
    sharedPremiseGroups.forEach((group) => {
      const shared = document.createElement("div");
      shared.className = "practical-statement-shared-premise";
      const sharedLabel = document.createElement("strong");
      sharedLabel.textContent = `共通前提（${group.indexes.map((index) => entries[index].label).join("・")}）`;
      const sharedText = document.createElement("p");
      sharedText.textContent = group.text;
      shared.append(sharedLabel, sharedText);
      copy.append(shared);
    });
    copy.append(review);
    item.append(marker, copy);
    return item;
  }

  function validPracticalDisplayBlock(block, sharedCasePremise = false) {
    return Boolean(
      block &&
      Array.isArray(block.premises) &&
      (block.premises.length || sharedCasePremise === true) &&
      block.premises.every((premise) => typeof premise === "string" && premise.trim()) &&
      typeof block.judgment === "string" &&
      block.judgment.trim()
    );
  }

  function isRestrictionCase(question) {
    return question?.authoredCase === true && question.sectionId === "restrictions" &&
      typeof question.premise === "string" && typeof question.stem === "string";
  }

  function restrictionCaseConditions(premise) {
    const conditions = document.createElement("section");
    conditions.className = "restriction-case-conditions";
    conditions.setAttribute("aria-label", "問題の条件");
    const heading = document.createElement("strong");
    heading.textContent = "条件";
    const list = document.createElement("ul");
    // Only add reading breaks. Keep every character of the original conditions,
    // including exclusions that decide whether a statutory exception applies.
    const sentences = premise.match(/[^。]*。|[^。]+$/gu) || [premise];
    sentences.forEach((sentence) => {
      const row = document.createElement("li");
      row.textContent = sentence;
      list.append(row);
    });
    conditions.append(heading, list);
    return conditions;
  }

  function practicalPromptItem(block, blockIndex, sharedPremiseGroups = [], restrictionCase = false) {
    const item = document.createElement("article");
    item.className = "practical-prompt-item";
    item.classList.toggle("restriction-case-statement", restrictionCase);
    item.setAttribute("role", "listitem");

    const marker = document.createElement("strong");
    marker.className = "practical-prompt-marker";
    marker.textContent = block.label || "記述";

    const relevantGroups = sharedPremiseGroups.filter((group) => group.blockIndexes.includes(blockIndex));
    const sharedTexts = new Set(relevantGroups.map((group) => group.text));
    const ownPremises = block.premises.filter((text) => !sharedTexts.has(text));
    if (relevantGroups.length) {
      item.setAttribute("aria-describedby", relevantGroups.map((group) => group.id).join(" "));
    }

    const judgment = document.createElement("div");
    judgment.className = "practical-prompt-judgment";
    const judgmentLabel = document.createElement("span");
    judgmentLabel.className = "practical-prompt-label";
    judgmentLabel.textContent = "判断";
    const judgmentText = document.createElement("p");
    judgmentText.textContent = block.judgment;
    if (!restrictionCase) judgment.append(judgmentLabel);
    judgment.append(judgmentText);

    item.append(marker);
    if (ownPremises.length) {
      const premise = document.createElement("div");
      premise.className = "practical-prompt-premise";
      const premiseLabel = document.createElement("span");
      premiseLabel.className = "practical-prompt-label";
      premiseLabel.textContent = "前提";
      const premiseList = document.createElement("ul");
      premiseList.replaceChildren(...ownPremises.map((text) => {
        const row = document.createElement("li");
        row.textContent = text;
        return row;
      }));
      premise.append(premiseLabel, premiseList);
      item.append(premise);
    }
    item.append(judgment);
    return item;
  }

  function practicalSharedPremiseGroups(blocks, targetKind = "choice") {
    if (!Array.isArray(blocks) || blocks.length < 2 ||
        !blocks.every(validPracticalDisplayBlock)) return [];
    const uses = new Map();
    blocks.forEach((block, blockIndex) => {
      new Set(block.premises).forEach((text) => {
        if (!uses.has(text)) uses.set(text, []);
        uses.get(text).push(blockIndex);
      });
    });
    return [...uses.entries()]
      .filter(([, blockIndexes]) => blockIndexes.length > 1)
      .map(([text, blockIndexes], index) => ({
        id: `practicalSharedPremise${index + 1}`,
        text,
        blockIndexes,
        targetKind,
        targetLabels: blockIndexes.map((blockIndex) =>
          targetKind === "choice" ? String(blockIndex + 1) : (blocks[blockIndex].label || String(blockIndex + 1))
        )
      }));
  }

  function practicalSharedPremises(groups) {
    const shared = document.createElement("aside");
    shared.className = "practical-prompt-shared";
    shared.setAttribute("aria-label", "複数の選択肢に共通する前提");
    const heading = document.createElement("strong");
    heading.textContent = "共通する前提";
    const rows = document.createElement("div");
    rows.className = "practical-prompt-shared-list";
    rows.replaceChildren(...groups.map((group) => {
      const row = document.createElement("article");
      row.id = group.id;
      row.className = "practical-prompt-shared-row";
      const targets = document.createElement("span");
      targets.className = "practical-prompt-shared-targets";
      targets.textContent = `${group.targetKind === "choice" ? "選択肢" : "記述"} ${group.targetLabels.join("・")}`;
      const text = document.createElement("p");
      text.className = "practical-prompt-shared-text";
      text.textContent = group.text;
      row.append(targets, text);
      return row;
    }));
    shared.append(heading, rows);
    return shared;
  }

  function renderPracticalPrompt(question, sharedPremiseGroups = []) {
    const restrictionCase = isRestrictionCase(question);
    elements.practicalDrillPrompt.classList.toggle("restriction-case-prompt", restrictionCase);
    if (question.scopeId === REFORM_2026_BANK_ID) {
      // Keep every condition and character. A paragraph break separates the
      // scene from its final question without adding a second premise card.
      const text = String(question.text || "");
      const lastSentence = text.lastIndexOf("。", text.length - 2) + 1;
      const parts = lastSentence > 0 && lastSentence < text.length
        ? [text.slice(0, lastSentence), text.slice(lastSentence)] : [text];
      elements.practicalDrillPrompt.removeAttribute("data-structured");
      elements.practicalDrillPrompt.replaceChildren(...parts.map((part, index) => {
        const paragraph = document.createElement("p");
        paragraph.className = index === parts.length - 1 ? "reform-question-ask" : "reform-question-scene";
        paragraph.textContent = part;
        return paragraph;
      }));
      return;
    }
    const model = question?.displayModel;
    const items = Array.isArray(model?.items) ? model.items : [];
    const hasItems = items.length && items.every((block) =>
      validPracticalDisplayBlock(block, Boolean(BUSINESS_HARD_QUESTION_BY_ID[question.id]) || Boolean(question.authoredCase)));
    const structured = typeof model?.intro === "string" && model.intro.trim() &&
      (hasItems || sharedPremiseGroups.length || restrictionCase);
    if (!structured) {
      elements.practicalDrillPrompt.removeAttribute("data-structured");
      elements.practicalDrillPrompt.textContent = question.text;
      return;
    }
    const intro = document.createElement("p");
    intro.className = "practical-prompt-intro";
    intro.textContent = restrictionCase ? question.stem : model.intro;
    const parts = [intro];
    if (restrictionCase) parts.push(restrictionCaseConditions(question.premise));
    if (sharedPremiseGroups.length) parts.push(practicalSharedPremises(sharedPremiseGroups));
    if (hasItems) {
      const list = document.createElement("div");
      list.className = "practical-prompt-items";
      list.setAttribute("role", "list");
      list.replaceChildren(...items.map((block, index) => practicalPromptItem(block, index, sharedPremiseGroups, restrictionCase)));
      parts.push(list);
    }
    elements.practicalDrillPrompt.dataset.structured = "true";
    elements.practicalDrillPrompt.replaceChildren(...parts);
  }

  function renderPracticalChoice(button, choice, index, block, sharedPremiseGroups = [], sharedCasePremise = false) {
    if (!validPracticalDisplayBlock(block, sharedCasePremise)) {
      button.removeAttribute("data-structured");
      button.removeAttribute("aria-describedby");
      const number = document.createElement("span");
      number.className = "practical-choice-number";
      number.textContent = `${index + 1}. `;
      const copy = document.createElement("span");
      copy.className = "practical-choice-copy";
      copy.textContent = choice;
      button.replaceChildren(number, copy);
      return button;
    }
    const relevantGroups = sharedPremiseGroups.filter((group) => group.blockIndexes.includes(index));
    const sharedTexts = new Set(relevantGroups.map((group) => group.text));
    const ownPremises = block.premises.filter((text) => !sharedTexts.has(text));
    const premiseId = `practicalChoicePremise${index + 1}`;
    const descriptions = relevantGroups.map((group) => group.id);
    if (ownPremises.length) descriptions.push(premiseId);
    if (descriptions.length) {
      button.setAttribute("aria-describedby", descriptions.join(" "));
    } else {
      button.removeAttribute("aria-describedby");
    }
    const marker = document.createElement("span");
    marker.className = "practical-choice-marker";
    marker.textContent = String(index + 1);
    const copy = document.createElement("span");
    copy.className = "practical-choice-copy";
    const judgment = document.createElement("span");
    judgment.className = "practical-choice-judgment";
    judgment.textContent = block.judgment;
    copy.append(judgment);
    button.dataset.structured = "true";
    button.replaceChildren(marker, copy);
    if (!ownPremises.length) return button;

    // Reading a choice-specific condition must not itself submit an answer.
    // Keep it next to its judgment and explicitly associate it for screen readers.
    const option = document.createElement("div");
    option.className = "practical-choice-option";
    const premise = document.createElement("div");
    premise.id = premiseId;
    premise.className = "practical-choice-premise";
    const premiseLabel = document.createElement("span");
    premiseLabel.className = "practical-choice-label";
    premiseLabel.textContent = `選択肢 ${index + 1} の前提`;
    const premiseText = document.createElement("span");
    premiseText.className = "practical-choice-premise-text";
    premiseText.textContent = ownPremises.join("／");
    premise.append(premiseLabel, premiseText);
    option.append(premise, button);
    return option;
  }

  function practicalChoiceAnswerText(question, index) {
    const block = question.displayModel?.choiceBlocks?.[index];
    return validPracticalDisplayBlock(block, Boolean(BUSINESS_HARD_QUESTION_BY_ID[question.id]) || Boolean(question.authoredCase))
      ? block.judgment : question.choices[index];
  }

  function practicalForecastValues(drill = state.practicalDrill) {
    if (drill?.bankId === VOCABULARY_BANK_ID) return [];
    if (drill?.bankId === REFORM_2026_BANK_ID) return ["confident", "uncertain", "guess"];
    if (drill?.bankId === GUARANTEE_SPECIAL_BANK_ID) return ["confident", "uncertain"];
    if (drill?.bankId === SUBJECT_SPRINT_BANK_ID && (drill?.scope === "restrictions" || isRightsKnockSession(drill))) {
      return ["confident", "uncertain", "guess"];
    }
    return [];
  }

  function practicalForecastRequired(drill = state.practicalDrill, attempt = drill?.currentAttempt) {
    return !attempt && practicalForecastValues(drill).length > 0;
  }

  function restrictionGroundingRequired(
    drill = state.practicalDrill,
    attempt = drill?.currentAttempt,
    question = currentPresentedPracticalQuestion()
  ) {
    return !attempt &&
      drill?.bankId === SUBJECT_SPRINT_BANK_ID &&
      drill?.scope === "restrictions" &&
      drill?.preAnswerConfidence === "confident" &&
      Boolean(question?.groundingFrame);
  }

  function groundingDraftFor(question = currentPracticalQuestion()) {
    const questionId = String(question?.id || "");
    if (practicalGroundingDraft.questionId !== questionId) {
      practicalGroundingDraft = { questionId, axes: new Set() };
    }
    return practicalGroundingDraft;
  }

  function restrictionGroundingComplete(question = currentPracticalQuestion()) {
    const draft = groundingDraftFor(question);
    return RESTRICTION_GROUNDING_AXES.every(({ id }) => draft.axes.has(id));
  }

  function togglePracticalGrounding(axisId) {
    const drill = state.practicalDrill;
    const question = currentPracticalQuestion();
    if (!restrictionGroundingRequired(drill) ||
        !RESTRICTION_GROUNDING_AXES.some(({ id }) => id === axisId) || !question) return;
    const draft = groundingDraftFor(question);
    if (draft.axes.has(axisId)) draft.axes.delete(axisId);
    else draft.axes.add(axisId);
    renderPracticalDrill();
    window.requestAnimationFrame(() => {
      const target = restrictionGroundingComplete(question)
        ? elements.practicalDrillChoices?.querySelector("button:not(:disabled)")
        : elements.practicalGroundingChecklist?.querySelector(
            `[data-practical-grounding]:not([aria-pressed="true"])`
          );
      target?.focus({ preventScroll: true });
    });
  }

  function practicalGroundingFrameStep(question) {
    const frame = question?.groundingFrame;
    if (!frame || !RESTRICTION_GROUNDING_AXES.every(({ id }) => String(frame[id] || "").trim())) return null;
    const item = document.createElement("li");
    item.className = "practical-grounding-frame-step";
    const marker = document.createElement("span");
    marker.textContent = "3";
    const copy = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = "根拠4点の正解";
    const grid = document.createElement("dl");
    grid.className = "practical-grounding-frame";
    RESTRICTION_GROUNDING_AXES.forEach(({ id, label }) => {
      const row = document.createElement("div");
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = frame[id];
      row.append(term, description);
      grid.append(row);
    });
    copy.append(heading, grid);
    item.append(marker, copy);
    return item;
  }

  function practicalForecastVerdict(question, attempt, guaranteeSpecialSession) {
    const answerText = practicalChoiceAnswerText(question, question.answer);
    const retryTiming = guaranteeSpecialSession
      ? "3問以上空けるか翌日以降に再テストする。"
      : "正解でも同じセットの再出題へ戻す。";
    if (attempt.correct && attempt.predictedConfidence === "confident") {
      return `根拠あり予想で正解。「${answerText}」を各肢の理由まで固定する。`;
    }
    if (attempt.correct && attempt.predictedConfidence === "guess") {
      return `ヤマ勘で正解。「${answerText}」だったが未定着。${retryTiming}`;
    }
    if (attempt.correct) {
      return `迷いながら正解。「${answerText}」を復習対象に残した。${retryTiming}`;
    }
    if (attempt.predictedConfidence === "confident") {
      return `過信ミス。正解は「${answerText}」。判断軸を修正して再出題する。`;
    }
    if (attempt.predictedConfidence === "guess") {
      return `ヤマ勘からの誤答。正解は「${answerText}」。${question.scopeId === REFORM_2026_BANK_ID ? "改正の対象・施行日・数値・例外" : "区域・行為・主体・数値"}を切り分けて再出題する。`;
    }
    return `迷いからの誤答。正解は「${answerText}」。判断軸を確認して再出題する。`;
  }

  function renderPracticalDrill() {
    elements.practicalDrillFeedback?.querySelector(".chatgpt-help")?.remove();
    renderStudyModeNavigation();
    if (!elements.practicalDrillPanel || !PRACTICAL_QUESTION_IDS.length) return;
    const idle = state.practicalDrill.stage === "idle";
    const drill = idle ? { ...state.practicalDrill, bankId: LEGACY_PRACTICAL_BANK_ID } : state.practicalDrill;
    elements.practicalDrillStage.dataset.stage = drill.stage;
    renderAnswerDock(currentQuestion());
    const activeQuestions = activePracticalQuestions(drill);
    const activeIds = activeQuestions.map((question) => question.id);
    const contacted = activeIds.filter((id) => (drill.history[id]?.attempts || 0) > 0).length;
    const grounded = activeIds.filter((id) => drill.history[id]?.lastConfidence === "confident").length;
    const knockSession = drill.bankId === BUSINESS_FULLSCORE_BANK_ID && drill.planMode === "knock";
    const guaranteeSpecialSession = drill.bankId === GUARANTEE_SPECIAL_BANK_ID;
    const subjectSprintSession = drill.bankId === SUBJECT_SPRINT_BANK_ID;
    const vocabularySession = drill.bankId === VOCABULARY_BANK_ID;
    const reformSession = drill.bankId === REFORM_2026_BANK_ID;
    elements.practicalDrillPrompt.classList.toggle("reform-question-prompt", reformSession);
    elements.practicalDrillPrompt.classList.toggle("vocabulary-term", vocabularySession);
    elements.practicalDrillPrompt.setAttribute("aria-label", vocabularySession ? "用語" : "問題文");
    elements.practicalConfidenceHint.hidden = vocabularySession;
    elements.practicalDrillChoices.hidden = false;
    const bankAttempts = activeIds.reduce((sum, id) => sum + (drill.history[id]?.attempts || 0), 0);
    const restrictionSprintSession = subjectSprintSession && drill.scope === "restrictions";
    const guaranteeSummary = guaranteeSpecialSession ? guaranteeSpecialSummary() : null;
    const reformStats = reformSession ? reformSummary() : null;
    const subjectSprintTopic = subjectSprintSession ? subjectSprintSessionTopic(drill) : null;
    const restrictionExamSession = restrictionSprintSession && subjectSprintTopic?.id === "exam";
    const subjectSprintTopicUntouched = subjectSprintTopic
      ? SUBJECT_SPRINT_QUESTIONS.filter((question) =>
          question.scopeId === drill.scope &&
          subjectSprintTopic.sourceQuestionIds.includes(question.sourceQuestionId) &&
          !(drill.history[question.id]?.attempts > 0)
        ).length
      : 0;
    const hardKnockSession = knockSession && drill.sessionIds.some(isHardBusinessQuestionId);
    const bankLabel = knockSession ? hardKnockSession ? "高難度・事例ノック" : "基礎変形ノック"
      : drill.bankId === BUSINESS_FULLSCORE_BANK_ID ? "満点変形"
      : guaranteeSpecialSession ? "保証協会特訓"
        : vocabularySession ? "語彙4択" : reformSession ? "2026法改正ノック" : subjectSprintSession ? "科目補強" : "実践";
    elements.practicalDrillPanel.querySelector("summary strong").textContent = vocabularySession
      ? "語彙4択" : reformSession ? "2026法改正ノック" : "分野別の振り返り";
    elements.practicalDrillComplete.querySelector(":scope > strong").textContent = vocabularySession
      ? "語彙4択を完了" : reformSession ? "法改正ノックを完了" : "実践セットを完了";
    const summaryPrefix = drill.bankId === LEGACY_PRACTICAL_BANK_ID ? "" : `${bankLabel}累計 `;
    elements.practicalDrillSummary.textContent = vocabularySession
      ? `用語${activeIds.length}語・もう一度 ${drill.retryIds.filter((id) => activeIds.includes(id)).length}語`
      : `${summaryPrefix}接触 ${contacted} / ${activeIds.length}・根拠クリア ${grounded}・再出題 ${drill.retryIds.filter((id) => activeIds.includes(id)).length}`;
    if (elements.practicalDrillScope?.querySelector(`option[value="${drill.scope}"]`)) {
      elements.practicalDrillScope.value = drill.scope;
    }
    if (elements.practicalDrillSize?.querySelector(`option[value="${drill.sessionSize}"]`)) {
      elements.practicalDrillSize.value = String(drill.sessionSize);
    }
    renderPracticalDrillLauncher();

    const complete = drill.stage === "complete";
    const unitSession = drill.unitId
      ? activePracticalUnits(drill).find((unit) => unit.id === drill.unitId)
      : null;
    if (!idle && elements.practicalDrillPanel && !document.body.dataset.questView) elements.practicalDrillPanel.open = true;
    elements.practicalDrillOverview.hidden = !idle;
    elements.practicalDrillSession.hidden = idle || complete;
    elements.practicalDrillComplete.hidden = !complete;
    elements.practicalDrillRestartButton.disabled = false;
    if (idle) return;
    if (complete) {
      const scopeLabel = practicalScopeLabel(drill.scope);
      const knockPreset = knockSession ? normalizeBusinessKnockPreset(drill.knockPreset) : null;
      const nextKnockPlan = knockSession ? businessKnockPlan(knockPreset) : null;
      const completionLabel = knockSession
        ? businessKnockModeLabel(knockPreset.mode)
        : guaranteeSpecialSession ? "保証協会・営業保証金"
          : restrictionExamSession
            ? `法令${RESTRICTION_EXAM_SESSION_SIZE}問・${RESTRICTION_EXAM_TARGET_MINUTES}分 根拠診断`
          : vocabularySession ? "語彙4択" : reformSession ? "2026法改正ノック" : subjectSprintSession ? `${subjectSprintTopic?.label || practicalScopeLabel(drill.scope)}・高速補強`
        : unitSession ? unitSession.label : scopeLabel;
      const restrictionExamResult = restrictionExamSession ? currentRestrictionExamResult(drill) : null;
      const restrictionExamVerdict = restrictionExamResult?.passed ? "合格圏目安" : "要再診断";
      elements.practicalDrillCompleteText.textContent = knockSession
        ? `${completionLabel}の今回${drill.sessionIds.length}問と再出題を完了。${nextKnockPlan?.size ? `同じ条件の次セットは${nextKnockPlan.size}問。` : "この条件の対象はすべて回収しました。"}同日正答だけでは長期定着レベルは進みません。`
        : guaranteeSpecialSession
          ? `${completionLabel}の今回${drill.sessionIds.length}問を完了。累計接触${guaranteeSummary.contacted}/${GUARANTEE_SPECIAL_EXPECTED_QUESTIONS}、根拠あり正答${guaranteeSummary.grounded}、日を空けて定着${guaranteeSummary.retained}、要復習${guaranteeSummary.review}問です。${guaranteeSummary.contacted >= GUARANTEE_SPECIAL_EXPECTED_QUESTIONS ? "33問への接触は完了。1周だけで定着とは判定しません。" : ""}${guaranteeSummary.nextDueKey ? `次の優先復習は${guaranteeSummary.nextDueKey.replaceAll("-", "/")}以降。` : ""}`
        : restrictionExamSession
          ? restrictionExamResult
            ? `${completionLabel}を完了。初回は正答${restrictionExamResult.firstPassCorrect}/8、根拠あり${restrictionExamResult.groundedCorrect}/8、迷い${restrictionExamResult.uncertainAnswers}・ヤマ勘${restrictionExamResult.guessAnswers}、所要${formatElapsed(restrictionExamResult.elapsedMs)}/${RESTRICTION_EXAM_TARGET_MINUTES}:00。判定は${restrictionExamVerdict}です。迷い・ヤマ勘・誤答も再出題で回収しました。`
            : `${completionLabel}を完了しましたが、今回結果を復元できませんでした。もう一度測り直してください。`
        : vocabularySession
          ? `用語${drill.sessionIds.length}語の確認を完了しました。通常問題や模試の得点には算入しません。`
        : reformSession
          ? `${completionLabel}の今回${drill.sessionIds.length}問と再出題を完了。累計接触${reformStats.contacted}/${REFORM_2026_QUESTIONS.length}、根拠あり正解${reformStats.grounded}、別日定着${reformStats.retained}、要復習${reformStats.review}問です。同日正解だけでは別日定着に数えません。`
        : subjectSprintSession
          ? `${completionLabel}の今回${drill.sessionIds.length}問と再出題を完了。累計${bankAttempts}解答、根拠クリア${grounded}問です。${subjectSprintTopic?.id === "catchup" ? `都市計画法以外${subjectSprintTopic.sourceQuestionIds.length}問の未接触は残り${subjectSprintTopicUntouched}問。${subjectSprintTopicUntouched ? "同じ20問診断を続けると未接触を優先して回収します。" : `${subjectSprintTopic.sourceQuestionIds.length}問すべてへ接触済みです。`}` : ""}`
        : `${completionLabel}の今回${drill.sessionIds.length}問と再出題を完了。累計${bankAttempts}解答、根拠クリア${grounded}問です。`;
      elements.practicalDrillRestartButton.textContent = knockSession
        ? nextKnockPlan?.size
          ? `同じ条件でさらに${nextKnockPlan.size}問`
          : "この条件は完了"
        : guaranteeSpecialSession
          ? "宅建業法ノックへ戻る"
        : restrictionExamSession
          ? `法令${RESTRICTION_EXAM_SESSION_SIZE}問・${RESTRICTION_EXAM_TARGET_MINUTES}分をもう一周`
        : vocabularySession ? "同じ条件で語彙4択を続ける"
        : reformSession ? "同じ条件で法改正ノックを続ける"
        : subjectSprintSession
          ? `${subjectSprintTopic?.label || practicalScopeLabel(drill.scope)}をもう一周`
        : unitSession
          ? `同じ単元を${drill.sessionIds.length}問続ける`
          : `${scopeLabel}を${drill.sessionIds.length}問続ける`;
      const exhausted = subjectSprintTopic?.id === "untouched" && !subjectSprintTopicUntouched;
      elements.practicalDrillRestartButton.disabled = exhausted || (knockSession && !(nextKnockPlan?.size > 0));
      if (exhausted) elements.practicalDrillRestartButton.textContent = "未接触の問題はすべて完了";
      if (elements.practicalDrillChangeButton) {
        elements.practicalDrillChangeButton.textContent = guaranteeSpecialSession
          ? "宅建業法ノックへ戻る"
          : restrictionExamSession
            ? "法律別ノックを選ぶ"
          : vocabularySession ? "用語のテーマ・問題数を変える"
            : reformSession ? "法改正のテーマ・問題数を変える" : "分野・問題数を変える";
      }
      return;
    }

    const question = currentPresentedPracticalQuestion();
    if (!question) {
      elements.practicalDrillPrompt.textContent = "このセットの問題を読み込めません。途中の問題順・解答は保持しています。再読込して再開してください。";
      elements.practicalDrillChoices.replaceChildren();
      elements.practicalDrillFeedback.hidden = true;
      elements.practicalDrillNextButton.disabled = true;
      return;
    }
    const attempt = drill.currentAttempt;
    if (vocabularySession) {
      renderVocabularyCard(question, attempt);
      return;
    }
    const forecastRequired = practicalForecastRequired(drill, attempt);
    const sessionRetryCount = drill.retryIds.filter((id) => drill.sessionIds.includes(id)).length;
    elements.practicalDrillStage.textContent = drill.stage === "retry"
      ? reformSession ? "法改正・ヤマ勘・迷い・誤答を再出題" : restrictionSprintSession
        ? `${subjectSprintTopic?.label || "法令"}・ヤマ勘・迷い・誤答を再出題`
        : "迷い・誤答を再出題"
      : restrictionExamSession
        ? `法令${RESTRICTION_EXAM_SESSION_SIZE}問・${RESTRICTION_EXAM_TARGET_MINUTES}分 根拠診断`
      : subjectSprintTopic
        ? `${subjectSprintTopic.label} 特訓`
      : unitSession && !hardKnockSession
        ? `${unitSession.label}・${drill.sessionIds.length}問`
        : `${drill.sessionIds.length}問 ${bankLabel}セット`;
    elements.practicalDrillProgress.textContent = `第${drill.position + 1}問 / 全${drill.queue.length}問`;
    elements.practicalDrillUnit.textContent = hardKnockSession && !attempt
      ? "高難度・事例判断（論点と根拠は解答後）"
      : question.unitPage
      ? `${question.unitLabel}・p.${question.unitPage}`
      : question.unitLabel;
    if (!renderPracticalDrillTimer(drill)) {
      elements.practicalDrillRetryStatus.classList.remove("is-over");
      elements.practicalDrillRetryStatus.textContent = `今回の再出題 ${sessionRetryCount}`;
    }
    const choiceBlocks = Array.isArray(question.displayModel?.choiceBlocks)
      ? question.displayModel.choiceBlocks
      : [];
    const promptItems = Array.isArray(question.displayModel?.items) ? question.displayModel.items : [];
    const sharedPremiseGroups = choiceBlocks.length
      ? practicalSharedPremiseGroups(choiceBlocks, "choice")
      : practicalSharedPremiseGroups(promptItems, "item");
    renderPracticalPrompt(question, sharedPremiseGroups);
    if (elements.practicalConfidenceHint) {
      elements.practicalConfidenceHint.textContent = vocabularySession
        ? "答える前に、用語の意味を自分のことばで言って手応えを選びます。迷い・勘は正解でも再出題します。"
        : reformSession
        ? "解説を見る前に、改正後のルールを根拠から言えるか選びます。迷い・ヤマ勘は正解でも、選択肢を並べ替えて再出題します。"
        : guaranteeSpecialSession
        ? "正誤・解説を見る前に手応えを選びます。根拠あり予想からの誤答は過信ミスとして残します。"
        : restrictionSprintSession && question.groundingFrame
          ? "根拠ありなら、区域→行為→主体→数値・期限を自力で言って4点を押す。2択・ヤマ勘は正解でも再出題します。"
        : restrictionSprintSession || isRightsKnockSession(drill)
          ? "解説を見る前に手応えを選びます。2択・ヤマ勘の正解は同じセットで再出題します。"
        : "正解後に「根拠を言えた」か「迷った」かを記録し、迷いは復習へ戻します。";
    }
    if (elements.practicalDrillForecast) {
      elements.practicalDrillForecast.hidden = !forecastRequired;
      elements.practicalDrillForecast
        .querySelectorAll("[data-practical-forecast]")
        .forEach((button) => {
          button.textContent = vocabularySession
            ? ({ confident: "意味を言える", uncertain: "迷い", guess: "勘" })[button.dataset.practicalForecast]
            : ({
              confident: restrictionSprintSession && question.groundingFrame ? "4条件を言えた" : "根拠を言えた",
              uncertain: "2択・一部あいまい",
              guess: "ヤマ勘"
            })[button.dataset.practicalForecast];
          button.hidden = button.dataset.practicalForecast === "guess" && !practicalForecastValues(drill).includes("guess");
          const selected = button.dataset.practicalForecast === drill.preAnswerConfidence;
          button.setAttribute("aria-pressed", String(selected));
          button.classList.toggle("is-selected", selected);
        });
    }
    const groundingRequired = restrictionGroundingRequired(drill, attempt);
    if (elements.practicalGroundingChecklist) {
      elements.practicalGroundingChecklist.hidden = !groundingRequired;
      if (groundingRequired) {
        const draft = groundingDraftFor(question);
        elements.practicalGroundingChecklist
          .querySelectorAll("[data-practical-grounding]")
          .forEach((button) => {
            const selected = draft.axes.has(button.dataset.practicalGrounding);
            button.setAttribute("aria-pressed", String(selected));
            button.classList.toggle("is-selected", selected);
          });
        const checked = draft.axes.size;
        elements.practicalGroundingStatus.textContent = checked === RESTRICTION_GROUNDING_AXES.length
          ? "4 / 4確認。選択肢を開きました。"
          : `${checked} / ${RESTRICTION_GROUNDING_AXES.length}確認。残り${RESTRICTION_GROUNDING_AXES.length - checked}点。`;
      }
    }
    elements.practicalDrillChoices.replaceChildren();
    question.choices.forEach((choice, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "practical-drill-choice";
      button.setAttribute("aria-pressed", String(Boolean(attempt && attempt.selected === index)));
      const choiceElement = renderPracticalChoice(
        button,
        choice,
        index,
        choiceBlocks[index],
        choiceBlocks.length ? sharedPremiseGroups : [],
        Boolean(BUSINESS_HARD_QUESTION_BY_ID[question.id]) || Boolean(question.authoredCase)
      );
      button.disabled = Boolean(attempt) ||
        (forecastRequired && !drill.preAnswerConfidence) ||
        (groundingRequired && !restrictionGroundingComplete(question));
      if (attempt) {
        button.classList.toggle("is-selected", attempt.selected === index);
        button.classList.toggle("is-correct", question.answer === index);
        button.classList.toggle("is-wrong", attempt.selected === index && !attempt.correct);
      }
      button.addEventListener("click", () => answerPracticalDrill(index));
      elements.practicalDrillChoices.append(choiceElement);
    });

    elements.practicalDrillFeedback.hidden = !attempt;
    if (!attempt) return;
    elements.practicalDrillVerdict.textContent = vocabularySession
      ? attempt.correct
        ? attempt.predictedConfidence === "confident" ? "意味を言えて正解。取り違えやすい意味も確認します。" : "正解でも意味は未確定。選択肢を並べ替えて再出題します。"
        : "意味の取り違え。正しい意味と、ほかの選択肢が違う理由を確認して再出題します。"
      : attempt.predictedConfidence ? practicalForecastVerdict(question, attempt, guaranteeSpecialSession)
      : attempt.correct
        ? `正解。「${practicalChoiceAnswerText(question, question.answer)}」を根拠から再現する。`
        : `誤答。正解は「${practicalChoiceAnswerText(question, question.answer)}」。今回の再出題へ追加した。`;
    const groundingFrameStep = restrictionSprintSession
      ? practicalGroundingFrameStep(question)
      : null;
    elements.practicalDrillReasoning.replaceChildren(
      practicalReasoningStep(1, "判定のまとめ", question.explain),
      practicalStatementReviewStep(question),
      ...(groundingFrameStep ? [groundingFrameStep] : []),
      practicalReasoningStep(groundingFrameStep ? 4 : 3, "間違いやすい境界", question.trap),
      practicalReasoningStep(groundingFrameStep ? 5 : 4, "次に再現する一文", question.memoryRule),
      ...reasoningTransferElements(question)
    );
    renderChatgptHelp(elements.practicalDrillFeedback, question, attempt, {
      anchor: elements.practicalDrillVerdict,
      text: elements.practicalDrillPrompt.innerText,
      explain: elements.practicalDrillReasoning.innerText
    });
    const sourceLabels = String(question.sourceRef || "").split("／").filter(Boolean);
    elements.practicalDrillSources.replaceChildren(
      ...(question.sourceUrls || []).map((url, index) => {
        const link = document.createElement("a");
        link.className = "official-source-link";
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `公式根拠${question.sourceUrls.length > 1 ? index + 1 : ""}: ${sourceLabels[index] || sourceLabels[0] || "出典"}（基準日 ${question.legalBaseline}）`;
        return link;
      })
    );
    elements.practicalDrillConfidence.hidden = Boolean(attempt.predictedConfidence) || !attempt.correct;
    elements.practicalDrillConfidence
      .querySelectorAll("[data-practical-confidence]")
      .forEach((button) => {
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.practicalConfidence === attempt.confidence)
        );
        button.classList.toggle(
          "is-selected",
          button.dataset.practicalConfidence === attempt.confidence
        );
      });
    elements.practicalDrillNextButton.disabled = attempt.correct && !attempt.confidence;
    elements.practicalDrillNextButton.textContent = drill.position + 1 < drill.queue.length
      ? vocabularySession ? "次の用語へ" : reformSession ? "次の法改正問題へ" : "次の実践問題へ"
      : guaranteeSpecialSession
        ? "今回の結果を確定する"
        : (sessionRetryCount ? "再出題へ進む" : "今回のセットを完了する");
  }

  function revealPracticalTarget(target) {
    if (!target) return;
    target.focus({ preventScroll: true });
    const viewportHeight = Math.max(1, Number(window.visualViewport?.height) || window.innerHeight || 1);
    const margin = Math.min(128, Math.max(64, Math.round(viewportHeight * 0.2)));
    const rect = target.getBoundingClientRect();
    if (rect.top < margin || rect.top > viewportHeight - margin || rect.bottom < margin) {
      const top = Math.max(0, window.scrollY + rect.top - margin);
      window.scrollTo(0, top);
    }
    window.requestAnimationFrame(() => {
      const settled = target.getBoundingClientRect();
      if (settled.top < 0 || settled.top >= viewportHeight) {
        window.scrollTo(0, Math.max(0, window.scrollY + settled.top - margin));
      }
    });
  }

  function currentPracticalInputTarget(drill = state.practicalDrill) {
    if (!drill || !["active", "retry"].includes(drill.stage)) return null;
    const currentId = drill.queue[drill.position];
    const unreadAuthoredCase = SUBJECT_SPRINT_QUESTION_BY_ID[currentId]?.authoredCase && !drill.preAnswerConfidence;
    if (!drill.currentAttempt && (isHardBusinessQuestionId(currentId) || unreadAuthoredCase)) {
      return elements.practicalDrillPrompt;
    }
    if (drill.bankId === VOCABULARY_BANK_ID) {
      return drill.currentAttempt ? elements.practicalDrillNextButton : elements.practicalDrillChoices?.querySelector("button:not(:disabled)");
    }
    if (practicalForecastRequired(drill) && !drill.preAnswerConfidence) {
      return elements.practicalDrillForecast?.querySelector("button");
    }
    if (restrictionGroundingRequired(drill) && !restrictionGroundingComplete()) {
      return elements.practicalGroundingChecklist?.querySelector(
        `[data-practical-grounding]:not([aria-pressed="true"])`
      );
    }
    return elements.practicalDrillChoices?.querySelector("button:not(:disabled)");
  }

  function focusCurrentPracticalInputWithMinimalScroll() {
    const target = currentPracticalInputTarget();
    if (!target) return;
    target.focus({ preventScroll: true });
    const prompt = elements.practicalDrillPrompt;
    const promptRect = prompt?.getBoundingClientRect();
    const hardCase = target === prompt;
    if (prompt && promptRect && (hardCase
      ? promptRect.top < 68 || promptRect.top >= window.innerHeight - 68
      : promptRect.bottom <= 0 || promptRect.top >= window.innerHeight)) {
      prompt.scrollIntoView({ block: "start", inline: "nearest" });
    }
    // In the one-page reader, wrapping can leave the focused choice below a tall prompt.
    if (!document.body.dataset.questView && target.classList.contains("practical-drill-choice")) {
      const rect = target.getBoundingClientRect();
      if (rect.top >= window.innerHeight || rect.bottom <= 0) {
        target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      }
    }
  }

  function focusCurrentPracticalContext({ force = false } = {}) {
    const drill = state.practicalDrill;
    if (!["active", "retry"].includes(drill?.stage)) return;
    if (force) window.TAKKEN_QUEST_HOME?.showDrill();
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      if (document.body.dataset.questView && document.body.dataset.questPlay !== "drill") return;
      const activeElement = document.activeElement;
      const unrelatedControlHasFocus = activeElement &&
        activeElement !== document.body &&
        activeElement !== document.documentElement &&
        !activeElement.closest?.("#practicalDrillPanel");
      if (!force && unrelatedControlHasFocus) return;
      const target = drill.currentAttempt
        ? elements.practicalDrillFeedback
        : currentPracticalInputTarget(drill);
      revealPracticalTarget(target);
    }));
  }

  function businessFoundationChapters() {
    return TEXTBOOK_CHAPTERS.filter((chapter) =>
      BUSINESS_MASTERY.BUSINESS_UNIT_IDS.includes(chapter.id)
    );
  }

  function businessFoundationSummary() {
    const ids = businessFoundationChapters().flatMap((chapter) => chapter.ids || []);
    return {
      ids,
      total: ids.length,
      contacted: ids.filter(isContacted).length,
      retained: ids.filter(isRetained).length
    };
  }

  function businessTransferSummary(now = new Date()) {
    return BUSINESS_MASTERY.summarizeOverall(
      BUSINESS_FULLSCORE_UNITS,
      BUSINESS_FULLSCORE_QUESTIONS,
      state.practicalDrill?.history || {},
      now
    );
  }

  function latestBusinessMasteryTimestamp(questionIds = BUSINESS_FULLSCORE_QUESTION_IDS) {
    return questionIds
      .map((id) => state.practicalDrill?.history?.[id]?.lastAnsweredAt)
      .filter((value) => Number.isFinite(Date.parse(value)))
      .sort((left, right) => Date.parse(right) - Date.parse(left))[0] || "";
  }

  function businessCurrentLawEvidence(transfer = businessTransferSummary()) {
    const transferReady = transfer?.questions?.total === BUSINESS_FULLSCORE_EXPECTED_QUESTIONS &&
      transfer.questions.durable === BUSINESS_FULLSCORE_EXPECTED_QUESTIONS;
    const masteredQuestionKeys = Object.entries(CURRENT_LAW_DELTA_QUESTION_MAP)
      .filter(([, questionId]) =>
        BUSINESS_MASTERY.stateFor(
          state.practicalDrill?.history?.[questionId] || {},
          new Date()
        ) === "durable"
      )
      .map(([questionKey]) => questionKey);
    return {
      mastery: {
        baseline: CURRENT_LAW_BASELINE,
        totalFactCount: BUSINESS_FULLSCORE_EXPECTED_QUESTIONS,
        masteredFactCount: transferReady ? BUSINESS_FULLSCORE_EXPECTED_QUESTIONS : 0,
        allFactsRetained: transferReady,
        completedAt: transferReady ? latestBusinessMasteryTimestamp() : ""
      },
      supplement: {
        baseline: CURRENT_LAW_BASELINE,
        masteredQuestionKeys,
        completedAt: masteredQuestionKeys.length === Object.keys(CURRENT_LAW_DELTA_QUESTION_MAP).length
          ? latestBusinessMasteryTimestamp(Object.values(CURRENT_LAW_DELTA_QUESTION_MAP))
          : ""
      }
    };
  }

  function officialEvidenceMatchesAnswerKey(item) {
    const definition = officialExamDefinition(item?.examId);
    const questionCount = officialExamQuestionCountFor(item);
    if (!definition || !officialExamAnswerObjectValid(item?.examId, item?.answers, true, questionCount)) return false;
    const scored = scoreOfficialExamAnswers(item.examId, item.answers, item.examProfile);
    return Boolean(
      scored &&
      Number.isInteger(item.score) && item.score === scored.score &&
      Number.isInteger(item.rights) && item.rights === scored.sectionScores.rights &&
      Number.isInteger(item.restrictions) && item.restrictions === scored.sectionScores.restrictions &&
      Number.isInteger(item.business) && item.business === scored.sectionScores.business &&
      Number.isInteger(item.taxOther) && item.taxOther === scored.sectionScores.taxOther
    );
  }

  function businessOfficialProof() {
    const history = state.officialExamHistory || [];
    const historical = BUSINESS_MASTERY.summarizeOfficialProof(history, {
      lawBaseline: CURRENT_LAW_BASELINE,
      qualifies: (item) =>
        officialAttemptQualifies(item, history) && officialEvidenceMatchesAnswerKey(item)
    });
    const evidence = businessCurrentLawEvidence();
    const currentLawAssessments = (historical.proofInitial || []).map((item) =>
      OFFICIAL_LAW_BASELINE?.assessCurrentLawProof?.({
        examId: item.examId,
        historicalBusinessScore: item.business,
        currentLawMastery: evidence.mastery,
        currentLawSupplement: evidence.supplement
      })
    ).filter(Boolean);
    return {
      ...historical,
      scoringBasis: OFFICIAL_HISTORICAL_SCORING_BASIS,
      currentLawEligible: historical.ready &&
        currentLawAssessments.length >= historical.required &&
        currentLawAssessments.every((item) => item.currentLaw.eligible),
      currentLawAssessments
    };
  }

  function businessFullScoreSummary(now = new Date()) {
    const official = businessOfficialProof();
    return BUSINESS_MASTERY.summarizeFullScore({
      foundation: businessFoundationSummary(),
      transfer: businessTransferSummary(now),
      official: {
        ...official,
        ready: official.ready && official.currentLawEligible
      },
      bankReady: BUSINESS_FULLSCORE_BANK_READY,
      transferTarget: BUSINESS_FULLSCORE_EXPECTED_QUESTIONS
    });
  }

  function businessFullScoreOfficialUnlocked() {
    const summary = businessFullScoreSummary();
    return summary.foundation.ready && summary.transfer?.questions?.untouched === 0;
  }

  function businessNextDueKey() {
    const today = todayKey();
    return BUSINESS_FULLSCORE_QUESTION_IDS
      .map((id) => BUSINESS_MASTERY.normalizeMasteryHistory(state.practicalDrill?.history?.[id]))
      .flatMap((item) => [item.masteryDueKey, ...item.confidentDayKeys])
      .filter((key) => key && key > today)
      .sort()[0] || "";
  }

  function businessFirstStepPending() {
    return BUSINESS_FULLSCORE_QUESTION_IDS.reduce((count, id) => {
      const mastery = BUSINESS_MASTERY.normalizeMasteryHistory(
        state.practicalDrill?.history?.[id]
      );
      return count + (mastery.reviewLevel > 0 ? 0 : 1);
    }, 0);
  }

  function businessPaceForSummary(summary = businessFullScoreSummary()) {
    if (!BUSINESS_PACE?.calculateBusinessPace) return null;
    const questions = summary.transfer?.questions || {};
    return BUSINESS_PACE.calculateBusinessPace({
      todayKey: todayKey(),
      firstStepPending: businessFirstStepPending(),
      plannedDailyNew: 10,
      existingLoad: {
        retry: 0,
        due: Math.max(0, Number(questions.due) || 0),
        overdue: 0,
        learning: Math.max(0, Number(questions.learning) || 0),
        retained: Math.max(0, Number(questions.retained) || 0),
        durable: Math.max(0, Number(questions.durable) || 0),
        nextDueKey: businessNextDueKey()
      }
    });
  }

  function businessOfficialReserve() {
    if (!BUSINESS_PACE?.calculateOfficialReserve) return null;
    const exposure = normalizeOfficialExamExposure(state.officialExamExposure);
    const exposedExams = OFFICIAL_EXAMS.filter((exam) => Boolean(exposure[exam.id])).length;
    return BUSINESS_PACE.calculateOfficialReserve({
      totalExams: OFFICIAL_EXAMS.length,
      exposedExams,
      minimumReserve: 3
    });
  }

  function businessTagLeaders() {
    const totals = {};
    const recent = {};
    BUSINESS_FULLSCORE_QUESTION_IDS.forEach((id) => {
      const item = state.practicalDrill?.history?.[id] || {};
      Object.entries(normalizeBusinessMistakeTags(item.mistakeTags)).forEach(([tag, count]) => {
        totals[tag] = (totals[tag] || 0) + count;
      });
    });
    BUSINESS_FULLSCORE_QUESTION_IDS
      .map((id) => state.practicalDrill?.history?.[id] || {})
      .filter((item) => item.lastMistakeTags?.length && Number.isFinite(Date.parse(item.lastAnsweredAt)))
      .sort((left, right) => Date.parse(right.lastAnsweredAt) - Date.parse(left.lastAnsweredAt))
      .slice(0, 10)
      .forEach((item) => normalizeBusinessTagList(item.lastMistakeTags).forEach((tag) => {
        recent[tag] = (recent[tag] || 0) + 1;
      }));
    const top = (counts) => Object.entries(counts)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .slice(0, 3)
      .map(([tag, count]) => `${BUSINESS_DIAGNOSTIC_LABELS[tag]} ${count}`);
    return { recent: top(recent), cumulative: top(totals) };
  }

  function businessDailyRecoveryPlan(pace) {
    const now = new Date();
    const pending = BUSINESS_FULLSCORE_QUESTIONS.filter((question) =>
      BUSINESS_MASTERY.normalizeMasteryHistory(
        state.practicalDrill?.history?.[question.id]
      ).reviewLevel === 0
    );
    const due = BUSINESS_FULLSCORE_QUESTIONS.filter((question) =>
      BUSINESS_MASTERY.stateFor(state.practicalDrill?.history?.[question.id] || {}, now) === "due"
    );
    const pendingTarget = Math.min(
      pending.length,
      pace?.valid && Number.isInteger(pace.todayRequired) ? pace.todayRequired : 10
    );
    const drill = { ...state.practicalDrill, bankId: BUSINESS_FULLSCORE_BANK_ID };
    const pendingIds = buildPracticalQueueFrom(
      pending,
      pendingTarget,
      BUSINESS_FULLSCORE_UNITS,
      drill
    );
    const dueIds = buildPracticalQueueFrom(
      due,
      due.length,
      BUSINESS_FULLSCORE_UNITS,
      drill
    );
    return {
      questionIds: [...new Set([...dueIds, ...pendingIds])],
      pending: pendingIds.length,
      due: dueIds.length
    };
  }

  function nextBusinessFoundation() {
    return businessFoundationChapters().find(chapter =>
      chapter.ids.some(id => !isRetained(id) && !answeredToday(id)));
  }

  function businessPrimaryAction(summary = businessFullScoreSummary()) {
    const active = activeLearningSession("business");
    if (active) return { kind: "resume", label: activeResumeLabel(active) };
    if (!BUSINESS_FULLSCORE_BANK_READY) return { kind: "unavailable", label: `変形${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS}問を読み込めません` };
    if (!summary.foundation.ready) return nextBusinessFoundation()
      ? { kind: "foundation", label: "基礎44問の未定着を回収" }
      : { kind: "wait", label: "基礎44問は今日の分を完了" };
    const questions = summary.transfer.questions;
    const pace = businessPaceForSummary(summary);
    if ((pace?.firstStepPending || 0) > 0 || questions.due > 0) {
      const daily = businessDailyRecoveryPlan(pace);
      return {
        kind: "practice",
        questionIds: daily.questionIds,
        size: daily.questionIds.length,
        pending: daily.pending,
        due: daily.due,
        label: `今日の定着 ${daily.questionIds.length}問（起点${daily.pending}・期限${daily.due}）`
      };
    }
    const needsOfficial = !summary.official.ready || summary.official.currentMiss;
    const reserve = businessOfficialReserve();
    if (!summary.transferReady && needsOfficial && reserve?.canStartInitial) {
      return { kind: "official", label: summary.official.currentMiss ? `公式${examProfileQuestionCount()}問で再調整` : `公式${examProfileQuestionCount()}問で測定（未見${reserve.unseenExams}回）` };
    }
    const dueKey = businessNextDueKey();
    if (!summary.transferReady && dueKey) return { kind: "wait", label: `次回復習 ${dueKey}` };
    if (!summary.transferReady && questions.learning > 0) {
      return { kind: "practice", states: new Set(["learning"]), label: `根拠未確定 ${Math.min(10, questions.learning)}問` };
    }
    if (needsOfficial) {
      return { kind: "official", label: summary.official.currentMiss ? `公式${examProfileQuestionCount()}問で再調整` : `未接触の公式${examProfileQuestionCount()}問へ` };
    }
    return { kind: "ready", label: "満点圏の証拠を確認" };
  }

  function normalizeBusinessKnockPreset(input = state.practicalDrill?.knockPreset) {
    const difficulty = input?.difficulty === "basic" ? "basic" : "hard";
    const mode = BUSINESS_KNOCK_MODES.includes(input?.mode) ? String(input.mode) : "untouched";
    const size = BUSINESS_KNOCK_SIZES.includes(Number(input?.size)) ? Number(input.size) : 20;
    const unitId = BUSINESS_FULLSCORE_UNITS.some((unit) => unit.id === input?.unitId &&
      (difficulty === "basic" || unit.id !== "business-book-05"))
      ? String(input.unitId)
      : BUSINESS_FULLSCORE_UNITS[0]?.id || "";
    const lastPresentationOffset = Number.isInteger(input?.lastPresentationOffset) &&
      input.lastPresentationOffset >= 0 && input.lastPresentationOffset <= 3
      ? input.lastPresentationOffset
      : null;
    return { difficulty, mode, size, unitId, lastPresentationOffset };
  }

  function businessKnockQuestions(preset) {
    return normalizeBusinessKnockPreset(preset).difficulty === "basic"
      ? BUSINESS_FULLSCORE_QUESTIONS : BUSINESS_HARD_QUESTIONS;
  }

  // Old saved preferences remain valid for resuming an archive session, but
  // never select the legacy bank through the normal daily/new-question entry.
  function normalBusinessKnockPreset() {
    const drill = state.practicalDrill;
    return normalizeBusinessKnockPreset({
      ...(drill.knockPreference || drill.knockPreset), difficulty: "hard",
      lastPresentationOffset: drill.knockPreset?.lastPresentationOffset
    });
  }

  function archiveBusinessKnockPreset() {
    return normalizeBusinessKnockPreset({
      difficulty: "basic",
      mode: elements.businessArchiveMode?.value || "all-random",
      size: Number(elements.businessArchiveSize?.value || 20),
      unitId: elements.businessArchiveUnit?.value,
      lastPresentationOffset: state.practicalDrill?.knockPreset?.lastPresentationOffset
    });
  }

  function renderBusinessArchive() {
    if (!elements.businessArchiveKnockStart) return;
    if (elements.businessArchiveUnit && elements.businessArchiveUnit.options.length !== BUSINESS_FULLSCORE_UNITS.length) {
      elements.businessArchiveUnit.replaceChildren(...BUSINESS_FULLSCORE_UNITS.map((unit) => {
        const option = document.createElement("option");
        option.value = unit.id;
        option.textContent = unit.label;
        return option;
      }));
    }
    const preset = archiveBusinessKnockPreset();
    const active = activeLearningSession("business");
    const ready = businessKnockReady(preset);
    const plan = businessKnockPlan(preset, "archive-preview");
    if (elements.businessArchiveUnitField) elements.businessArchiveUnitField.hidden = preset.mode !== "unit";
    [elements.businessArchiveMode, elements.businessArchiveUnit, elements.businessArchiveSize]
      .filter(Boolean).forEach((control) => { control.disabled = Boolean(active) || !ready; });
    elements.businessArchiveKnockStart.disabled = !active && !(plan?.size > 0);
    elements.businessArchiveKnockStart.textContent = active ? activeResumeLabel(active)
      : plan?.size ? `旧変形134問から${plan.size}問を取り出す` : ready ? "この条件の旧問はありません" : "旧問を読み込めません";
    if (elements.businessArchiveStatus) elements.businessArchiveStatus.textContent = active
      ? `${isLegacyBusinessSession(drillFor("business")) ? "旧問タンスの" : ""}${active.label}を先に再開します。途中の問題順・解答は上書きしません。`
      : !ready ? "旧変形134問または選問エンジンを読み込めません。旧問ノックの開始を停止しています。"
        : `旧変形134問・${businessKnockModeLabel(preset.mode)}の対象${plan?.available || 0}問。通常の新作180問には混ぜません。これまでの履歴は下に保存しています。`;
  }

  function businessKnockReady(preset) {
    return normalizeBusinessKnockPreset(preset).difficulty === "basic"
      ? BUSINESS_FULLSCORE_BANK_READY && Boolean(BUSINESS_KNOCK?.plan)
      : BUSINESS_KNOCK_READY;
  }

  function businessKnockHistory(preset) {
    return Object.fromEntries(businessKnockQuestions(preset)
      .filter((question) => state.practicalDrill?.history?.[question.id])
      .map((question) => [question.id, state.practicalDrill.history[question.id]]));
  }

  function businessKnockModeLabel(mode) {
    return ({
      "weak-due": "弱点・期限",
      untouched: "未接触",
      unit: "単元指定",
      "all-random": "全範囲混合"
    })[mode] || "業法";
  }

  function guaranteeSpecialHistory() {
    return Object.fromEntries(GUARANTEE_SPECIAL_QUESTION_IDS
      .filter((id) => state.practicalDrill?.history?.[id])
      .map((id) => [id, state.practicalDrill.history[id]]));
  }

  function guaranteeSpecialSummary(now = new Date()) {
    const history = guaranteeSpecialHistory();
    const states = { retry: 0, due: 0, untouched: 0, learning: 0, retained: 0, durable: 0 };
    const stateById = {};
    const currentDayKey = BUSINESS_MASTERY.dayKey(now);
    GUARANTEE_SPECIAL_QUESTIONS.forEach((question) => {
      const entry = history[question.id] || {};
      const rawState = BUSINESS_MASTERY.stateFor(entry, now);
      const learningState = rawState === "retry" && entry.retryNotBeforeKey > currentDayKey
        ? "learning"
        : rawState;
      stateById[question.id] = learningState;
      if (Object.hasOwn(states, learningState)) states[learningState] += 1;
    });
    const contacted = GUARANTEE_SPECIAL_QUESTION_IDS.filter((id) => (history[id]?.attempts || 0) > 0).length;
    const grounded = GUARANTEE_SPECIAL_QUESTION_IDS.filter((id) => history[id]?.lastConfidence === "confident").length;
    const nextDueKey = GUARANTEE_SPECIAL_QUESTION_IDS
      .flatMap((id) => [
        BUSINESS_MASTERY.normalizeMasteryHistory(history[id] || {}).masteryDueKey,
        history[id]?.retryNotBeforeKey || ""
      ])
      .filter((key) => key && key > BUSINESS_MASTERY.dayKey(now))
      .sort()[0] || "";
    const overconfidentWrong = GUARANTEE_SPECIAL_QUESTION_IDS
      .reduce((sum, id) => sum + Math.max(0, Number(history[id]?.overconfidentWrong) || 0), 0);
    const hesitantCorrect = GUARANTEE_SPECIAL_QUESTION_IDS
      .reduce((sum, id) => sum + Math.max(0, Number(history[id]?.hesitantCorrect) || 0), 0);
    return {
      history,
      states,
      stateById,
      contacted,
      grounded,
      retained: states.retained + states.durable,
      review: states.retry + states.due,
      actionable: states.retry + states.due + states.untouched,
      overconfidentWrong,
      hesitantCorrect,
      nextDueKey
    };
  }

  function guaranteeSpecialRankedQuestions(summary, strategy, seed) {
    const priority = { retry: 0, due: 1, untouched: 2, learning: 3, retained: 4, durable: 5 };
    const ranked = GUARANTEE_SPECIAL_QUESTIONS
      .map((question, index) => ({
        question,
        index,
        learningState: summary.stateById[question.id] || "untouched",
        attempts: Math.max(0, Number(summary.history[question.id]?.attempts) || 0)
      }))
      .filter((item) => strategy === "full" || ["retry", "due", "untouched"].includes(item.learningState))
      .sort((left, right) =>
        priority[left.learningState] - priority[right.learningState] ||
        left.attempts - right.attempts ||
        left.index - right.index
      );
    if (summary.contacted === 0) return ranked.map((item) => item.question);
    const mixed = [];
    for (let start = 0; start < ranked.length;) {
      let end = start + 1;
      while (end < ranked.length &&
        ranked[end].learningState === ranked[start].learningState &&
        ranked[end].attempts === ranked[start].attempts) end += 1;
      const bucket = ranked.slice(start, end);
      const order = BUSINESS_MASTERY.choiceOrder(
        `guarantee-${ranked[start].learningState}-${ranked[start].attempts}`,
        `${todayKey()}:${seed}`,
        bucket.length
      );
      mixed.push(...order.map((index) => bucket[index].question));
      start = end;
    }
    return mixed;
  }

  function guaranteeSpecialPlan(strategy = "smart", seed = "preview") {
    if (!GUARANTEE_SPECIAL_READY) return null;
    const summary = guaranteeSpecialSummary();
    const ranked = guaranteeSpecialRankedQuestions(summary, strategy, seed);
    const limit = strategy === "full"
      ? GUARANTEE_SPECIAL_EXPECTED_QUESTIONS
      : Math.min(10, ranked.length);
    return {
      strategy,
      summary,
      ids: ranked.slice(0, limit).map((question) => question.id),
      size: Math.min(limit, ranked.length)
    };
  }

  function businessKnockPlan(preset, seed = "preview") {
    if (!businessKnockReady(preset)) return null;
    const normalized = normalizeBusinessKnockPreset(preset);
    const requestedDailyRemainder = Number(preset?.dailyRemainder);
    const dailyRemainder = Number.isInteger(requestedDailyRemainder) && requestedDailyRemainder > 0
      ? Math.min(BUSINESS_FULLSCORE_EXPECTED_QUESTIONS, requestedDailyRemainder)
      : 0;
    return BUSINESS_KNOCK.plan({
      questions: businessKnockQuestions(normalized),
      history: businessKnockHistory(normalized),
      mode: normalized.mode,
      unitId: normalized.unitId,
      size: normalized.size,
      dailyRemainder,
      answeredTodayIds: dailyRemainder ? businessAnsweredTodayIds() : [],
      now: new Date(),
      seed,
      presentationKey: `${todayKey()}:knock:${seed}`
    });
  }

  function renderBusinessKnock() {
    if (!elements.businessKnockPanel) return;
    renderBusinessArchive();
    const preset = normalBusinessKnockPreset();
    const questions = businessKnockQuestions(preset);
    const poolLabel = preset.difficulty === "basic" ? "基礎変形134問" : "高難度・事例180問";
    const eligibleUnits = BUSINESS_FULLSCORE_UNITS.filter((unit) =>
      preset.difficulty === "basic" || unit.id !== "business-book-05");
    if (elements.businessKnockUnit && elements.businessKnockUnit.options.length !== eligibleUnits.length) {
      elements.businessKnockUnit.replaceChildren(...eligibleUnits.map((unit) => {
        const option = document.createElement("option");
        option.value = unit.id;
        option.textContent = unit.label;
        return option;
      }));
    }
    if (elements.businessKnockDifficulty) elements.businessKnockDifficulty.value = preset.difficulty;
    if (elements.businessKnockMode) elements.businessKnockMode.value = preset.mode;
    if (elements.businessKnockSize) elements.businessKnockSize.value = String(preset.size);
    if (elements.businessKnockUnit) elements.businessKnockUnit.value = preset.unitId;
    if (elements.businessKnockUnitField) elements.businessKnockUnitField.hidden = preset.mode !== "unit";
    const allOption = elements.businessKnockMode?.querySelector('option[value="all-random"]');
    if (allOption) allOption.textContent = `${poolLabel}から混合`;
    if (elements.businessKnockScope) elements.businessKnockScope.textContent = `${poolLabel}だけの累計。基礎134問の定着判定とは別集計です。`;
    if (elements.businessKnockStats) elements.businessKnockStats.setAttribute("aria-label", `${poolLabel}の累計`);

    const historySummary = BUSINESS_KNOCK?.summarizeHistory?.(businessKnockHistory(preset), new Date()) || {
      attempts: 0,
      accuracy: 0
    };
    const transfer = questions.reduce((counts, question) => {
      const status = BUSINESS_MASTERY?.stateFor(state.practicalDrill?.history?.[question.id] || {}, new Date());
      if (status) counts[status] = (counts[status] || 0) + 1;
      return counts;
    }, {});
    elements.businessKnockAttempts.textContent = String(historySummary.attempts || 0);
    elements.businessKnockAccuracy.textContent = `${historySummary.accuracy || 0}%`;
    elements.businessKnockRecovery.textContent = String((transfer.retry || 0) + (transfer.due || 0));
    elements.businessKnockUntouched.textContent = String(transfer.untouched || 0);

    const active = activeLearningSession("business");
    const freshPlan = businessKnockPlan({ difficulty: "hard", mode: "untouched", size: 20 }, "fresh-preview");
    if (elements.businessKnockFreshStart) {
      elements.businessKnockFreshStart.disabled = !active && !(freshPlan?.size > 0);
      elements.businessKnockFreshStart.textContent = active
        ? activeResumeLabel(active)
        : freshPlan?.size
          ? `新問${freshPlan.size}問を開始（未接触だけ）`
          : BUSINESS_KNOCK_READY ? "未接触の新問はありません" : "新問を読み込めません";
    }
    if (elements.businessKnockFreshStatus) {
      elements.businessKnockFreshStatus.textContent = active
        ? `${active.label}を先に再開します。途中の問題順・解答は上書きしません。`
        : !BUSINESS_KNOCK_READY
          ? "180問の読込を確認できません。既回答の問題に切り替えず開始を停止しています。"
          : freshPlan?.size
            ? `高難度180問のうち未接触は残り${freshPlan.available}問。日課の復習混合とは別に、未接触だけを最大20問ずつ出題します。迷い・誤答は同じセット内で再出題します。`
            : "180問すべてに接触済みです。新問だけの出題は終了しました。復習する場合は下の「弱点・期限」などを選んでください。";
    }
    const guaranteeSummary = guaranteeSpecialSummary();
    const postTrainingUnlocked = guaranteeSummary.contacted >= GUARANTEE_SPECIAL_EXPECTED_QUESTIONS;
    if (elements.postTrainingGuide) elements.postTrainingGuide.hidden = !postTrainingUnlocked;
    if (postTrainingUnlocked && elements.postTrainingStatus) {
      const dueText = guaranteeSummary.nextDueKey
        ? ` 次の優先復習は${guaranteeSummary.nextDueKey.replaceAll("-", "/")}以降です。`
        : " 翌日以降に同じ根拠を再現できるか確認します。";
      const activeText = active ? ` ${active.label}を先に完了してください。` : "";
      elements.postTrainingStatus.textContent =
        `33/33問への接触完了。根拠あり正答${guaranteeSummary.grounded}/33、別日定着${guaranteeSummary.retained}/33、要復習${guaranteeSummary.review}問。1周完走だけでは定着済みにしません。${dueText}${activeText}`;
    }
    if (postTrainingUnlocked) {
      const guaranteeReviewReady = guaranteeSummary.review > 0;
      const guaranteeReviewSetSize = guaranteeReviewReady
        ? Math.min(10, guaranteeSummary.review)
        : 0;
      const cityPlanningComplete = cityPlanningSubjectSprintComplete();
      if (elements.postTrainingGuaranteeReview) {
        elements.postTrainingGuaranteeReview.disabled = Boolean(active) || !guaranteeReviewReady;
        elements.postTrainingGuaranteeReview.classList.toggle("post-training-primary", guaranteeReviewReady);
        elements.postTrainingGuaranteeReview.textContent = guaranteeReviewReady
          ? guaranteeSummary.review > guaranteeReviewSetSize
            ? `保証協会を${guaranteeReviewSetSize}問再戦（要復習${guaranteeSummary.review}問・最優先）`
            : `保証協会を${guaranteeReviewSetSize}問再戦（最優先）`
          : guaranteeSummary.nextDueKey
            ? `保証協会は${guaranteeSummary.nextDueKey.replaceAll("-", "/")}に再戦`
            : "保証協会の翌日復習は期限待ち";
      }
      if (elements.postTrainingRestrictions) {
        elements.postTrainingRestrictions.disabled = Boolean(active) || !SUBJECT_SPRINT_READY;
        elements.postTrainingRestrictions.classList.toggle("post-training-primary", !guaranteeReviewReady);
        elements.postTrainingRestrictions.dataset.subjectSprintTopic = cityPlanningComplete ? "catchup" : "";
        elements.postTrainingRestrictions.textContent = cityPlanningComplete
          ? "都市計画法以外を20問で診断（推奨）"
          : "法令全体を20問で診断（推奨）";
      }
      if (elements.postTrainingBusiness) {
        elements.postTrainingBusiness.disabled = Boolean(active) || !BUSINESS_KNOCK_READY;
      }
      if (elements.postTrainingExam) {
        elements.postTrainingExam.disabled = Boolean(active);
        elements.postTrainingExam.textContent = `公式${examProfileSummary()}の記録へ`;
      }
      if (elements.postTrainingTarget) {
        elements.postTrainingTarget.textContent = state.examProfile === EXAM_PROFILE_FIVE_EXEMPT
          ? "最低運用目標は業法18/20・法令6/8・権利9/14・税2/3、合計35点。安定目標は36点。アプリ内の到達表示は合格を保証しません。"
          : "最低運用目標は業法18/20・法令6/8・権利9/14・税その他5/8、合計38点。安定目標は40点。アプリ内の到達表示は合格を保証しません。";
      }
    }
    const plan = businessKnockPlan(preset);
    const controlsDisabled = Boolean(active) || !businessKnockReady(preset);
    if (elements.businessKnockDifficulty) elements.businessKnockDifficulty.disabled = Boolean(active);
    [elements.businessKnockMode, elements.businessKnockUnit, elements.businessKnockSize]
      .filter(Boolean)
      .forEach((control) => { control.disabled = controlsDisabled; });
    if (!elements.businessKnockStart || !elements.businessKnockStatus) return;
    if (active) {
      elements.businessKnockStart.disabled = false;
      elements.businessKnockStart.textContent = activeResumeLabel(active);
      elements.businessKnockStatus.textContent = `${active.label}があります。新しいノックで上書きせず、先に再開します。`;
      return;
    }
    if (!businessKnockReady(preset) || !plan) {
      elements.businessKnockStart.disabled = true;
      elements.businessKnockStart.textContent = "ノック問題を読み込めません";
      elements.businessKnockStatus.textContent = `${poolLabel}または選問エンジンを読み込めません。問題の難度を自動で下げず、開始を停止しています。再読込してください。`;
      return;
    }
    const modeLabel = businessKnockModeLabel(preset.mode);
    elements.businessKnockStart.disabled = plan.size === 0;
    elements.businessKnockStart.textContent = plan.size
      ? `${preset.difficulty === "hard" ? "高難度・" : "基礎・"}${modeLabel}を${plan.size}問ノック開始`
      : `${modeLabel}の対象なし`;
    elements.businessKnockStatus.textContent = plan.size
      ? `${poolLabel}の対象${plan.available}問から${plan.size}問を出題。完了後も同じ条件で次セットへ進めます。${preset.difficulty === "hard" ? "保証協会は含めません。日課20問では、未接触が8問以上あれば少なくとも8問を新規に。残りは誤答・期限を優先します。" : ""}`
      : preset.mode === "weak-due"
        ? "現在、誤答・不安・期限到来はありません。未接触または全範囲を選べます。"
        : preset.mode === "untouched"
          ? `${poolLabel}の対象すべてに接触済みです。弱点・期限、単元、全範囲を選べます。`
          : "この条件で出題できる問題がありません。";
  }

  function updateBusinessKnockPresetFromControls() {
    if (activeLearningSession("business")) {
      renderBusinessKnock();
      return;
    }
    const previous = cloneStateForSync(state);
    state.practicalDrill.knockPreference = normalizeBusinessKnockPreset({
      difficulty: elements.businessKnockDifficulty?.value,
      mode: elements.businessKnockMode?.value,
      size: Number(elements.businessKnockSize?.value),
      unitId: elements.businessKnockUnit?.value,
      lastPresentationOffset: state.practicalDrill.knockPreset?.lastPresentationOffset
    });
    if (state.practicalDrill.stage === "idle") state.practicalDrill.knockPreset = state.practicalDrill.knockPreference;
    if (!saveState()) state = previous;
    renderBusinessKnock();
  }

  function renderBusinessMastery() {
    if (!elements.businessMasteryPanel || !BUSINESS_MASTERY) return;
    const summary = businessFullScoreSummary();
    const actionState = businessPrimaryAction(summary);
    elements.businessMasteryPanel.dataset.masteryStatus = summary.status;
    elements.businessMasteryPanel.dataset.transferReady = String(summary.transferReady);
    elements.businessMasteryPanel.dataset.durableUnits = String(summary.transfer?.durableUnits || 0);
    const statusLabels = {
      "bank-unavailable": `変形${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS}問の読込エラー`,
      foundation: "基礎再現を回収中",
      transfer: businessFirstStepPending() ? "定着起点を回収中" : "長期定着を積上げ中",
      exam: "公式初見20/20を測定中",
      recovery: "公式記録を再調整中",
      ready: "満点圏（アプリ内判定）"
    };
    elements.businessMasteryStatus.textContent = statusLabels[summary.status] || "測定中";
    elements.businessMasteryStatus.dataset.status = summary.status;
    elements.businessFoundationGate.textContent = `${summary.foundation.retained} / 44`;
    elements.businessTransferGate.textContent = `${summary.transfer?.questions?.durable || 0} / ${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS}`;
    elements.businessOfficialGate.textContent = summary.official.currentMiss
      ? `${summary.official.perfect} / 3・再調整`
      : `${summary.official.perfect} / 3`;
    const transfer = summary.transfer?.questions || {};
    elements.businessMasteryMetrics.textContent =
      `基礎 接触${summary.foundation.contacted}/44・定着${summary.foundation.retained}/44 / ` +
      `変形 再挑戦・期限${(transfer.retry || 0) + (transfer.due || 0)}・未接触${transfer.untouched || 0}・定着起点未確立${businessFirstStepPending()}・長期定着${transfer.durable || 0}/${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS} / ` +
      `公式 初見満点${summary.official.perfect}/3`;
    if (elements.businessMasteryPace) {
      const pace = businessPaceForSummary(summary);
      const reserve = businessOfficialReserve();
      elements.businessMasteryPace.dataset.paceStatus = pace?.status || "unknown";
      if (!pace?.valid) {
        const todayPending = actionState.kind === "practice"
          ? Math.max(0, Number(actionState.pending) || 0)
          : Math.min(pace?.firstStepPending ?? businessFirstStepPending(), 10);
        const todayDue = actionState.kind === "practice"
          ? Math.max(0, Number(actionState.due) || 0)
          : Math.max(0, Number(pace?.existingLoad?.knownActionable) || 0);
        elements.businessMasteryPace.textContent =
          (pace?.latestFirstExposureKey
            ? `日程警告: 定着起点の期限${pace.latestFirstExposureKey}を超過しています。`
            : "日程警告: 定着起点の期限を算出できません。") +
          `今日の定着起点${todayPending}問＋期限復習${todayDue}問を実行し、` +
          `残りの起点未確立${pace?.firstStepPending ?? businessFirstStepPending()}問を再計画します。`;
      } else if ((pace.firstStepPending || 0) > 0) {
        elements.businessMasteryPace.textContent =
          `試験日ペース: 今日の定着起点${pace.todayRequired}問＋期限復習${pace.existingLoad.knownActionable}問 / ` +
          `起点締切${pace.latestFirstExposureKey} / 追いつく計画の最終確認${pace.catchUpProjectedFinalRecallKey} / ` +
          `公式未接触${reserve?.unseenExams ?? "-"}回`;
      } else {
        elements.businessMasteryPace.textContent =
          `変形${BUSINESS_FULLSCORE_EXPECTED_QUESTIONS}問の定着起点は確立。${businessNextDueKey() ? `次回復習${businessNextDueKey()} / ` : ""}` +
          `公式未接触${reserve?.unseenExams ?? "-"}回（最終証跡用3回を確保）。`;
      }
    }
    if (elements.businessMasteryWeakness) {
      const leaders = businessTagLeaders();
      elements.businessMasteryWeakness.textContent = leaders.recent.length || leaders.cumulative.length
        ? `弱点上位　直近: ${leaders.recent.join("・") || "なし"} / 累積: ${leaders.cumulative.join("・") || "なし"}`
        : "弱点上位　まだ誤答・不安回答の記録はありません。";
    }
    elements.businessMasteryPrimary.textContent = actionState.label;
    elements.businessMasteryPrimary.disabled = actionState.kind === "unavailable" || actionState.kind === "wait";
    elements.businessMasteryPrimary.dataset.action = actionState.kind;
    elements.businessMasteryFull.disabled = Boolean(activeLearningSession("business")) || !BUSINESS_FULLSCORE_BANK_READY;
    renderBusinessKnock();
    elements.businessMasteryGrid.replaceChildren(...(summary.transfer?.units || []).map((item) => {
      const base = businessFoundationChapters().find((chapter) => chapter.id === item.unit.id);
      const baseIds = base?.ids || [];
      const baseContacted = baseIds.filter(isContacted).length;
      const baseRetained = baseIds.filter(isRetained).length;
      const tile = document.createElement("article");
      tile.className = "business-mastery-tile";
      const topicState = item.retry ? "retry" : item.due ? "due" : item.untouched ? "untouched" :
        item.durable === item.total ? "durable" : item.retained ? "retained" : "learning";
      tile.dataset.masteryState = topicState;
      const title = document.createElement("strong");
      title.textContent = item.unit.label;
      const metrics = document.createElement("small");
      metrics.textContent = `基礎接触 ${baseContacted}/${baseIds.length}・定着 ${baseRetained}/${baseIds.length}・変形接触 ${item.total - item.untouched}/${item.total}・長期定着 ${item.durable}/${item.total}`;
      const stateLabel = document.createElement("span");
      stateLabel.textContent = ({ retry: "再挑戦", due: "期限到来", untouched: "未接触", durable: "長期定着", retained: "定着中", learning: "学習中" })[topicState];
      const action = document.createElement("button");
      action.type = "button";
      action.dataset.businessMasteryUnit = item.unit.id;
      action.disabled = Boolean(activeLearningSession("business")) || !BUSINESS_FULLSCORE_BANK_READY;
      action.textContent = action.disabled ? "進行中セットを優先" : baseRetained < baseIds.length ? "基礎を回収" : `変形${item.total}問へ`;
      tile.append(title, metrics, stateLabel, action);
      return tile;
    }));
  }

  function startBusinessFoundationUnit(unitId = "") {
    const chapters = businessFoundationChapters();
    const chapter = chapters.find((item) => item.id === unitId) || nextBusinessFoundation();
    if (!chapter) return;
    if (!document.body.dataset.questView) prepareFoundationUnitPlan(chapter);
    const index = CHAPTERS.findIndex((item) => item.id === chapter.id);
    if (index >= 0) selectChapter(index);
    saveState();
    render();
  }

  function startBusinessFullScoreSession({
    size = 10,
    unitId = "",
    states = null,
    questionIds = null,
    fullScan = false,
    planMode = "mastery",
    knockPreset = null,
    presentationKey = ""
  } = {}) {
    if (resumeActiveLearningSession("business") || !BUSINESS_FULLSCORE_BANK_READY) return;
    const sessionPlanMode = planMode === "knock" ? "knock" : "mastery";
    const requestedOrder = Array.isArray(questionIds)
      ? [...new Set(questionIds.map((id) => String(id || "").trim()).filter(Boolean))]
      : null;
    const requestedIds = requestedOrder ? new Set(requestedOrder) : null;
    const questionsById = new Map(Object.entries(BUSINESS_DRILL_QUESTION_BY_ID));
    const eligible = sessionPlanMode === "knock" && requestedOrder
      ? requestedOrder.map((id) => questionsById.get(id)).filter(Boolean)
      : requestedIds
        ? BUSINESS_FULLSCORE_QUESTIONS.filter((question) => requestedIds.has(question.id))
      : unitId ? fullScoreQuestionsForUnit(unitId) : BUSINESS_FULLSCORE_QUESTIONS;
    const filtered = states instanceof Set
      ? eligible.filter((question) => states.has(BUSINESS_MASTERY.stateFor(state.practicalDrill?.history?.[question.id] || {}, new Date())))
      : eligible;
    const requestedSize = fullScan ? filtered.length : Math.min(Math.max(1, Number(size) || 10), filtered.length);
    const units = unitId
      ? BUSINESS_FULLSCORE_UNITS.filter((unit) => unit.id === unitId)
      : BUSINESS_FULLSCORE_UNITS;
    const queue = sessionPlanMode === "knock" && requestedOrder
      ? filtered.slice(0, requestedSize).map((question) => question.id)
      : buildPracticalQueueFrom(
        filtered,
        requestedSize,
        units,
        { ...state.practicalDrill, bankId: BUSINESS_FULLSCORE_BANK_ID }
      );
    if (!queue.length) return;
    const sessionPresentationKey = sessionPlanMode === "knock"
      ? String(presentationKey || `${todayKey()}:knock:${createOpaqueId("cycle")}`)
        .replace(/[^0-9a-z:_-]/gi, "").slice(0, 80)
      : `${todayKey()}:bank-${BUSINESS_FULLSCORE_BANK.VERSION}`;
    const retryIds = BUSINESS_DRILL_QUESTION_IDS.filter((id) =>
      ["wrong", "uncertain"].includes(state.practicalDrill?.history?.[id]?.lastConfidence)
    );
    const previousState = cloneStateForSync(state);
    state.practicalDrill = {
      ...switchDrill("business"),
      version: PRACTICAL_VARIATIONS?.VERSION || 1,
      bankId: BUSINESS_FULLSCORE_BANK_ID,
      bankVersion: BUSINESS_FULLSCORE_BANK.VERSION,
      presentationKey: sessionPresentationKey,
      presentationOverrides: {},
      planMode: sessionPlanMode,
      knockPreset: normalizeBusinessKnockPreset(knockPreset || state.practicalDrill.knockPreset),
      stage: "active",
      scope: "business",
      unitId,
      sessionSize: queue.length,
      sessionIds: [...queue],
      queue: [...queue],
      position: 0,
      preAnswerConfidence: "",
      currentAttempt: null,
      retryIds,
      restrictionExamSession: null,
      sessionStartedAt: new Date().toISOString(),
      completedAt: ""
    };
    if (!saveState()) {
      state = previousState;
      renderCurrentView();
      setTodayCommandStatus("業法セットの開始状態を保存できませんでした。もう一度試してください。", true);
      return;
    }
    if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = true;
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    focusCurrentPracticalContext({ force: true });
  }

  function nextBusinessKnockPresentation(cycleId, previousOffset, preset) {
    const base = `${todayKey()}:knock:${cycleId}`
      .replace(/[^0-9a-z:_-]/gi, "")
      .slice(0, 76);
    for (const suffix of ["a", "b", "c", "d"]) {
      const key = `${base}:${suffix}`;
      const bank = normalizeBusinessKnockPreset(preset).difficulty === "basic" ? BUSINESS_FULLSCORE_BANK : BUSINESS_HARD_BANK;
      const offset = bank.presentQuestion(businessKnockQuestions(preset)[0], key)
        .presentationOffset;
      if (!Number.isInteger(previousOffset) || offset !== previousOffset) return { key, offset };
    }
    throw new Error("次の業法ノックの肢順を生成できませんでした。");
  }

  function startBusinessKnockSession(requestedSize = 0, options = {}) {
    if (resumeActiveLearningSession("business")) return;
    const defaultPreset = normalizeBusinessKnockPreset(options?.freshOnly
      ? { ...state.practicalDrill.knockPreset, difficulty: "hard", mode: "untouched", unitId: "", size: 20 }
      : options?.archive
        ? { ...(options.preset || archiveBusinessKnockPreset()), difficulty: "basic" }
        : options.preset || normalBusinessKnockPreset());
    const daily = Boolean(options?.daily);
    const preset = Number.isInteger(requestedSize) && requestedSize > 0
      ? {
          ...defaultPreset,
          ...(daily ? { difficulty: "hard", mode: "all-random", unitId: "", dailyRemainder: requestedSize } : {}),
          size: requestedSize
        }
      : defaultPreset;
    const cycleId = createOpaqueId("cycle");
    const plan = businessKnockPlan(preset, cycleId);
    if (!plan?.ids?.length) {
      renderBusinessKnock();
      return;
    }
    const presentation = nextBusinessKnockPresentation(cycleId, preset.lastPresentationOffset, preset);
    startBusinessFullScoreSession({
      size: plan.size,
      unitId: preset.mode === "unit" ? preset.unitId : "",
      questionIds: plan.ids,
      planMode: "knock",
      knockPreset: { ...preset, lastPresentationOffset: presentation.offset },
      presentationKey: presentation.key
    });
  }

  function nextGuaranteeSpecialPresentation(cycleId) {
    const base = `${todayKey()}:guarantee:${cycleId}`
      .replace(/[^0-9a-z:_-]/gi, "")
      .slice(0, 60);
    const previousKey = state.practicalDrill?.bankId === GUARANTEE_SPECIAL_BANK_ID
      ? state.practicalDrill.presentationKey
      : "";
    const previousOverrides = state.practicalDrill?.bankId === GUARANTEE_SPECIAL_BANK_ID
      ? state.practicalDrill.presentationOverrides || {}
      : {};
    const overrides = {};
    GUARANTEE_SPECIAL_QUESTION_IDS.forEach((id) => {
      const previousPresentationKey = previousOverrides[id] || previousKey;
      const previousAnswer = previousPresentationKey
        ? GUARANTEE_ASSOCIATION_DRILL.presentQuestion(id, previousPresentationKey).answer
        : null;
      for (let candidate = 0; candidate < 48; candidate += 1) {
        const key = `${base}:${id}:${candidate.toString(36)}`;
        const answer = GUARANTEE_ASSOCIATION_DRILL.presentQuestion(id, key).answer;
        if (!Number.isInteger(previousAnswer) || answer !== previousAnswer) {
          overrides[id] = key;
          return;
        }
      }
      throw new Error(`保証協会特訓の肢順を更新できませんでした: ${id}`);
    });
    return { key: `${base}:default`, overrides };
  }

  function startGuaranteeSpecialSession(strategy = "smart") {
    if (state.practicalDrill.paused?.business) return resumeActiveLearningSession("business");
    const active = activeLearningSession("business");
    if (active) {
      if (active.kind === "practical" && state.practicalDrill?.bankId === GUARANTEE_SPECIAL_BANK_ID) {
        resumeActiveLearningSession();
      } else {
        setTodayCommandStatus(`${active.label}があります。保証協会特訓で上書きせず、先に現在のセットを完了してください。`, true);
      }
      return;
    }
    if (!GUARANTEE_SPECIAL_READY) return;
    const previousState = cloneStateForSync(state);
    const cycleId = createOpaqueId("cycle");
    const requestedStrategy = strategy === "full" ? "full" : "smart";
    const plan = guaranteeSpecialPlan(requestedStrategy, cycleId);
    if (!plan?.ids?.length) {
      setTodayCommandStatus(`保証協会特訓の優先復習は完了しています。`);
      return;
    }
    const presentation = nextGuaranteeSpecialPresentation(cycleId);
    state.practicalDrill = {
      ...switchDrill("business"),
      version: PRACTICAL_VARIATIONS?.VERSION || 1,
      bankId: GUARANTEE_SPECIAL_BANK_ID,
      bankVersion: GUARANTEE_ASSOCIATION_DRILL.VERSION,
      presentationKey: presentation.key,
      presentationOverrides: presentation.overrides,
      planMode: "guarantee",
      stage: "active",
      scope: "business",
      unitId: GUARANTEE_SPECIAL_UNITS[0]?.id || "",
      sessionSize: plan.ids.length,
      sessionIds: [...plan.ids],
      queue: [...plan.ids],
      position: 0,
      preAnswerConfidence: "",
      currentAttempt: null,
      retryIds: practicalRetryIdsForBank(GUARANTEE_SPECIAL_BANK_ID),
      restrictionExamSession: null,
      sessionStartedAt: new Date().toISOString(),
      completedAt: ""
    };
    if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = true;
    if (!saveState()) {
      state = previousState;
      renderCurrentView();
      setTodayCommandStatus("保証協会特訓の開始状態を保存できませんでした。もう一度試してください。", true);
      return;
    }
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    focusCurrentPracticalContext({ force: true });
  }

  function startBusinessMasterySession() {
    const summary = businessFullScoreSummary();
    const action = businessPrimaryAction(summary);
    if (action.kind === "resume") {
      resumeActiveLearningSession("business");
    } else if (action.kind === "foundation") {
      startBusinessFoundationUnit();
    } else if (action.kind === "practice") {
      startBusinessFullScoreSession({
        size: action.size || 10,
        states: action.states,
        questionIds: action.questionIds
      });
    } else if (action.kind === "official") {
      if (elements.passPlanPanel) elements.passPlanPanel.open = true;
      if (elements.officialExamAttemptType) elements.officialExamAttemptType.value = "initial";
      renderOfficialExamYearOptions();
      startOfficialExam();
    } else {
      elements.businessMasteryPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  function vocabularyMeaningKey(key) {
    return String(key).startsWith("meaning2:") ? String(key) : ("meaning2:" + (key || "legacy")).slice(0, 80);
  }

  function renderVocabularyCard(question, attempt) {
    const drill = state.practicalDrill;
    elements.practicalDrillRetryStatus.classList.remove("is-over");
    elements.practicalDrillStage.textContent = drill.stage === "retry" ? "意味の取り違えを復習" : "語彙4択";
    elements.practicalDrillProgress.textContent = (drill.position + 1) + " / " + drill.queue.length + "問";
    const vocabularySource = VOCABULARY_BANK.MEANING_QUESTIONS_BY_ID[question.id];
    elements.practicalDrillUnit.textContent = vocabularySource?.reading
      ? "読み：" + vocabularySource.reading + " · 意味を一つ選ぶ" : "意味を一つ選ぶ";
    elements.practicalDrillRetryStatus.textContent = "再出題 " + drill.retryIds.filter(id => drill.sessionIds.includes(id)).length + "問";
    elements.practicalDrillPrompt.removeAttribute("data-structured");
    elements.practicalDrillPrompt.textContent = vocabularySource?.context
      ? vocabularySource.text : "「" + question.term + "」の意味は？";
    elements.practicalDrillForecast.hidden = true;
    elements.practicalGroundingChecklist.hidden = true;
    elements.practicalDrillConfidence.hidden = true;
    elements.practicalDrillChoices.replaceChildren();
    question.choices.forEach((choice, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "practical-drill-choice";
      button.textContent = (index + 1) + ". " + choice;
      button.disabled = Boolean(attempt);
      button.setAttribute("aria-pressed", String(Boolean(attempt && attempt.selected === index)));
      if (attempt) {
        button.classList.toggle("is-selected", attempt.selected === index);
        button.classList.toggle("is-correct", question.answer === index);
        button.classList.toggle("is-wrong", !attempt.correct && attempt.selected === index);
      }
      button.addEventListener("click", () => answerPracticalDrill(index));
      elements.practicalDrillChoices.append(button);
    });
    elements.practicalDrillFeedback.hidden = !attempt;
    elements.practicalDrillReasoning.replaceChildren();
    elements.practicalDrillSources.replaceChildren();
    if (attempt) {
      elements.practicalDrillVerdict.textContent = attempt.correct ? "正解。" : "意味の取り違え。復習に戻します。";
      const meaning = document.createElement("p");
      meaning.className = "vocabulary-meaning";
      meaning.textContent = question.term + "：" + (question.meaning || VOCABULARY_BANK.CARDS_BY_ID[question.id].meaning);
      const contrast = document.createElement("p");
      contrast.textContent = attempt.correct && question.meaning
        ? vocabularySource?.reading ? vocabularySource.trap
          : "見分ける用語：" + [...new Set(question.sourceFacts.filter(fact => !fact.truth).map(fact => fact.diagnosticTags.at(-1)))].join("・")
        : question.sourceFacts[attempt.selected].reason;
      if (!question.meaning) contrast.textContent = "保存済みの旧形式の回答：" + question.choices[attempt.selected] + "。" + contrast.textContent;
      elements.practicalDrillReasoning.append(meaning, contrast);
      const source = document.createElement("a");
      source.className = "official-source-link"; source.href = question.sourceUrl;
      source.target = "_blank"; source.rel = "noopener noreferrer"; source.textContent = "公式根拠：" + question.sourceRef;
      elements.practicalDrillSources.append(source);
    }
    elements.practicalDrillNextButton.disabled = !attempt;
    elements.practicalDrillNextButton.textContent = "次の用語へ";
  }

  function normalizeVocabularyPreset(input) {
    return {
      mode: ["weak", "all", "topic"].includes(input?.mode) ? input.mode : "weak",
      size: ["10", "20", "all"].includes(String(input?.size)) ? String(input.size) : "10",
      topicId: VOCABULARY_TOPICS.some((topic) => topic.id === input?.topicId)
        ? input.topicId : VOCABULARY_TOPICS[0]?.id || ""
    };
  }

  function vocabularySummary() {
    const records = VOCABULARY_QUESTION_IDS.map((id) => {
      const history = state.practicalDrill.history[id] || {};
      return { history, mastery: BUSINESS_MASTERY.stateFor(history, new Date()) };
    });
    return {
      contacted: records.filter(({ history }) => history.attempts > 0).length,
      grounded: records.filter(({ history }) => history.lastCorrect && history.lastConfidence === "confident").length,
      retained: records.filter(({ mastery }) => ["retained", "durable"].includes(mastery)).length,
      review: records.filter(({ history, mastery }) =>
        ["wrong", "uncertain"].includes(history.lastConfidence) || ["retry", "due"].includes(mastery)).length,
      attempts: records.reduce((sum, { history }) => sum + (history.attempts || 0), 0)
    };
  }

  function renderVocabulary() {
    if (!elements.vocabularyStart) return;
    const summary = vocabularySummary();
    const total = VOCABULARY_QUESTIONS.length;
    const active = activeLearningSession(VOCABULARY_BANK_ID);
    const vocabularyActive = active?.kind === "practical";
    elements.vocabularyContacted.textContent = `${summary.contacted} / ${total}`;
    elements.vocabularyGrounded.textContent = `${summary.grounded} / ${total}`;
    elements.vocabularyRetained.textContent = `${summary.retained} / ${total}`;
    elements.vocabularyReview.textContent = String(summary.review);
    if (!elements.vocabularyTopic.options.length) {
      const preset = normalizeVocabularyPreset(state.practicalDrill.vocabularyPreset);
      elements.vocabularyTopic.replaceChildren(...VOCABULARY_TOPICS.map((topic) => {
        const option = document.createElement("option");
        option.value = topic.id;
        option.textContent = `${topic.label}（${VOCABULARY_QUESTIONS.filter((item) => item.unitId === topic.id).length}問）`;
        return option;
      }));
      elements.vocabularyMode.value = preset.mode;
      elements.vocabularyTopic.value = preset.topicId;
      elements.vocabularySize.value = preset.size;
    }
    elements.vocabularyTopicField.hidden = elements.vocabularyMode.value !== "topic";
    [elements.vocabularyMode, elements.vocabularyTopic, elements.vocabularySize, elements.vocabularyCustomStart]
      .forEach((control) => { control.disabled = Boolean(active); });
    elements.vocabularyStart.textContent = vocabularyActive ? "語彙4択の続きから再開"
      : active ? "進行中のセットを再開" : "用語10問を始める";
    elements.vocabularyStatus.textContent = vocabularyActive
      ? `第${drillFor(VOCABULARY_BANK_ID).position + 1}問から再開できます。解答・再出題も保存済みです。`
      : active ? `${active.label}を先に再開します。終わった後に語彙4択を選べます。`
      : `全${total}問。未接触${total - summary.contacted}問、要復習${summary.review}問。用語だけの記録です。`;
  }

  function startVocabularySession(requestedPreset) {
    if (resumeActiveLearningSession(VOCABULARY_BANK_ID)) return;
    const preset = normalizeVocabularyPreset(requestedPreset || {
      mode: elements.vocabularyMode.value,
      topicId: elements.vocabularyTopic.value,
      size: elements.vocabularySize.value
    });
    const previousState = cloneStateForSync(state);
    const eligible = VOCABULARY_QUESTIONS.filter((question) => preset.mode !== "topic" || question.unitId === preset.topicId);
    const sessionKey = `meaning2:${todayKey()}:vocabulary:${createOpaqueId("cycle")}`.replace(/[^0-9a-z:_-]/gi, "").slice(0, 80);
    const hash = (value) => [...value].reduce((sum, char) => (Math.imul(sum, 31) + char.codePointAt(0)) >>> 0, 2166136261);
    const priority = (question) => {
      const history = state.practicalDrill.history[question.id] || {};
      if (["wrong", "uncertain"].includes(history.lastConfidence)) return 0;
      if (BUSINESS_MASTERY.stateFor(history, new Date()) === "due") return 1;
      return history.attempts > 0 ? 3 : 2;
    };
    const size = preset.size === "all" ? eligible.length : Math.min(eligible.length, Number(preset.size));
    const queue = [...eligible].sort((left, right) =>
      (preset.mode === "weak" ? priority(left) - priority(right) : 0) ||
      hash(`${sessionKey}:${left.id}`) - hash(`${sessionKey}:${right.id}`))
      .slice(0, size).map((question) => question.id);
    if (!queue.length) return;
    state.practicalDrill = {
      ...switchDrill(VOCABULARY_BANK_ID),
      bankId: VOCABULARY_BANK_ID, bankVersion: VOCABULARY_BANK.VERSION, planMode: "vocabulary",
      vocabularyPreset: preset, presentationKey: sessionKey, presentationOverrides: {},
      stage: "active", scope: "vocabulary", unitId: preset.mode === "topic" ? preset.topicId : "",
      sessionSize: queue.length, sessionIds: [...queue], queue: [...queue], position: 0,
      preAnswerConfidence: "", currentAttempt: null, retryIds: practicalRetryIdsForBank(VOCABULARY_BANK_ID),
      restrictionExamSession: null, sessionStartedAt: new Date().toISOString(), completedAt: ""
    };
    if (!saveState()) {
      rollbackFailedPracticalDrillMutation(previousState, "語彙4択を開始できませんでした。保存管理を確認して再試行してください。");
      return;
    }
    renderPracticalDrill();
    renderPassPlan();
    focusCurrentPracticalContext({ force: true });
  }

  function normalizeReformPreset(input) {
    return {
      mode: ["weak", "all", "topic"].includes(input?.mode) ? input.mode : "weak",
      size: ["10", "20", "all"].includes(String(input?.size)) ? String(input.size) : "10",
      topicId: REFORM_2026_TOPICS.some((topic) => topic.id === input?.topicId)
        ? input.topicId : REFORM_2026_TOPICS[0]?.id || ""
    };
  }

  function reformSummary() {
    const records = REFORM_2026_QUESTION_IDS.map((id) => {
      const history = state.practicalDrill.history[id] || {};
      return { history, mastery: BUSINESS_MASTERY.stateFor(history, new Date()) };
    });
    return {
      contacted: records.filter(({ history }) => history.attempts > 0).length,
      grounded: records.filter(({ history }) => history.lastCorrect && history.lastConfidence === "confident").length,
      retained: records.filter(({ mastery }) => ["retained", "durable"].includes(mastery)).length,
      review: records.filter(({ history, mastery }) =>
        ["wrong", "uncertain"].includes(history.lastConfidence) || ["retry", "due"].includes(mastery)).length
    };
  }

  function renderReform() {
    if (!elements.reformStart) return;
    const summary = reformSummary();
    const total = REFORM_2026_QUESTIONS.length;
    const active = activeLearningSession(REFORM_2026_BANK_ID);
    const reformActive = active?.kind === "practical";
    elements.reformContacted.textContent = `${summary.contacted} / ${total}`;
    elements.reformGrounded.textContent = `${summary.grounded} / ${total}`;
    elements.reformRetained.textContent = `${summary.retained} / ${total}`;
    elements.reformReview.textContent = String(summary.review);
    if (!elements.reformTopic.options.length) {
      elements.reformTopic.replaceChildren(...REFORM_2026_TOPICS.map((topic) => {
        const option = document.createElement("option");
        option.value = topic.id;
        option.textContent = `${topic.label}（${REFORM_2026_QUESTIONS.filter((item) => item.unitId === topic.id).length}問）`;
        return option;
      }));
    }
    const preset = normalizeReformPreset(state.practicalDrill.reformPreset);
    elements.reformMode.value = preset.mode;
    elements.reformTopic.value = preset.topicId;
    elements.reformSize.value = preset.size;
    elements.reformTopicField.hidden = preset.mode !== "topic";
    [elements.reformMode, elements.reformTopic, elements.reformSize, elements.reformCustomStart]
      .forEach((control) => { control.disabled = Boolean(active); });
    elements.reformStart.textContent = reformActive ? "法改正ノックの続きから再開"
      : active ? "進行中のセットを再開" : "法改正10問を始める";
    elements.reformStatus.textContent = reformActive
      ? `第${drillFor(REFORM_2026_BANK_ID).position + 1}問から再開できます。解答・手応え・再出題を保存済みです。`
      : active ? `${active.label}を先に再開します。完了後に法改正ノックを選べます。`
      : `全${total}問・${REFORM_2026_TOPICS.length}テーマ。未接触${total - summary.contacted}問、要復習${summary.review}問。法改正だけの記録です。`;
  }

  function updateReformPreset() {
    if (activeLearningSession(REFORM_2026_BANK_ID)) return;
    const previousState = cloneStateForSync(state);
    state.practicalDrill.reformPreset = normalizeReformPreset({
      mode: elements.reformMode.value,
      topicId: elements.reformTopic.value,
      size: elements.reformSize.value
    });
    if (!saveState()) {
      rollbackFailedPracticalDrillMutation(previousState, "法改正ノックの条件を保存できませんでした。保存管理を確認して再試行してください。");
      return;
    }
    renderReform();
  }

  function startReformSession(requestedPreset) {
    if (resumeActiveLearningSession(REFORM_2026_BANK_ID)) return;
    const preset = normalizeReformPreset(requestedPreset || state.practicalDrill.reformPreset);
    const previousState = cloneStateForSync(state);
    const eligible = REFORM_2026_QUESTIONS.filter((question) => preset.mode !== "topic" || question.unitId === preset.topicId);
    const sessionKey = `${todayKey()}:reform2026:${createOpaqueId("cycle")}`.replace(/[^0-9a-z:_-]/gi, "").slice(0, 80);
    const queue = REFORM_2026_QUEUE.buildQueue(eligible, {
      mode: preset.mode, size: preset.size, history: state.practicalDrill.history, sessionKey
    });
    if (!queue.length) return;
    state.practicalDrill = {
      ...switchDrill(REFORM_2026_BANK_ID),
      bankId: REFORM_2026_BANK_ID, bankVersion: REFORM_2026_BANK.VERSION, planMode: "reform",
      reformPreset: preset, presentationKey: sessionKey, presentationOverrides: {},
      stage: "active", scope: REFORM_2026_BANK_ID, unitId: preset.mode === "topic" ? preset.topicId : "",
      sessionSize: queue.length, sessionIds: [...queue], queue: [...queue], position: 0,
      preAnswerConfidence: "", currentAttempt: null, retryIds: practicalRetryIdsForBank(REFORM_2026_BANK_ID),
      restrictionExamSession: null, sessionStartedAt: new Date().toISOString(), completedAt: ""
    };
    if (!saveState()) {
      rollbackFailedPracticalDrillMutation(previousState, "法改正ノックを開始できませんでした。保存管理を確認して再試行してください。");
      return;
    }
    renderPracticalDrill();
    renderPassPlan();
    focusCurrentPracticalContext({ force: true });
  }

  function startSubjectSprint(scope = "rights", requestedSize = 0, topicId = "", daily = false) {
    const normalizedScope = ["rights", "restrictions", "taxOther", "other"].includes(scope)
      ? scope
      : "rights";
    const topic = subjectSprintTopicDefinition(normalizedScope, topicId);
    const slot = sprintSlot(normalizedScope, topic);
    if (resumeActiveLearningSession(slot) || !SUBJECT_SPRINT_READY) return;
    const previousState = cloneStateForSync(state);
    const eligibleCount = SUBJECT_SPRINT_QUESTIONS.filter((question) =>
      question.scopeId === normalizedScope &&
      (!topic || topic.sourceQuestionIds.includes(question.sourceQuestionId))
    ).length;
    const defaultSessionSize = normalizedScope === "restrictions"
      ? Math.min(SUBJECT_SPRINT_RESTRICTIONS_SESSION_SIZE, eligibleCount)
      : normalizedScope === "taxOther" ? Math.min(SUBJECT_SPRINT_TAX_SESSION_SIZE, eligibleCount)
      : eligibleCount;
    const sessionSize = Number.isInteger(Number(requestedSize)) && Number(requestedSize) > 0
      ? Math.min(eligibleCount, Number(requestedSize))
      : defaultSessionSize;
    const queue = buildSubjectSprintQueue(normalizedScope, sessionSize, topic?.id || "", daily);
    if (!queue.length) {
      setTodayCommandStatus("科目補強問題を読み込めませんでした。", true);
      return;
    }
    state.practicalDrill = {
      ...switchDrill(slot),
      version: PRACTICAL_VARIATIONS?.VERSION || 1,
      bankId: SUBJECT_SPRINT_BANK_ID,
      bankVersion: SUBJECT_SPRINT_BANK.VERSION,
      presentationKey: `${todayKey()}:subject-sprint:${normalizedScope}:topic-${topic?.id || "all"}:${createOpaqueId("cycle")}`
        .replace(/[^0-9a-z:_-]/gi, "").slice(0, 80),
      presentationOverrides: {},
      planMode: "sprint",
      stage: "active",
      scope: normalizedScope,
      unitId: SUBJECT_SPRINT_UNIT_DEFINITIONS.find((unit) => unit.scopeId === normalizedScope)?.id || "",
      sessionSize: queue.length,
      sessionIds: [...queue],
      queue: [...queue],
      position: 0,
      preAnswerConfidence: "",
      currentAttempt: null,
      retryIds: practicalRetryIdsForBank(SUBJECT_SPRINT_BANK_ID),
      restrictionExamSession: topic?.id === "exam" ? { version: 1, answers: {} } : null,
      sessionStartedAt: new Date().toISOString(),
      completedAt: ""
    };
    if (!saveState()) {
      state = previousState;
      renderCurrentView();
      setTodayCommandStatus("科目補強の開始状態を保存できませんでした。もう一度試してください。", true);
      return;
    }
    if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = true;
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    focusCurrentPracticalContext({ force: true });
  }

  function openRestrictionTopicPicker() {
    if (elements.passPlanPanel) elements.passPlanPanel.open = true;
    window.requestAnimationFrame(() => {
      const target = document.querySelector(".restriction-catchup");
      target?.scrollIntoView({ block: "start", behavior: "smooth" });
      target?.querySelector("button")?.focus({ preventScroll: true });
    });
  }

  function startPostTrainingBusinessKnock() {
    if (resumeActiveLearningSession("business") || !BUSINESS_KNOCK_READY) return;
    startBusinessKnockSession(20, { preset: { ...normalBusinessKnockPreset(), mode: "all-random" } });
  }

  function openPostTrainingExamRoute() {
    if (state.officialExamSession && resumeActiveLearningSession()) return;
    if (elements.passPlanPanel) elements.passPlanPanel.open = true;
    if (elements.officialLedgerPanel) elements.officialLedgerPanel.open = true;
    renderPassPlan();
    setTodayCommandStatus(`次はRETIO公式${examProfileSummary()}を、無参照・本番時間で測って科目別に記録します。`);
    window.requestAnimationFrame(() =>
      elements.officialLedgerPanel?.scrollIntoView({ block: "start", behavior: "smooth" })
    );
  }

  function startPracticalDrillWith(scope, sessionSize) {
    if (state.practicalDrill.paused?.[LEGACY_PRACTICAL_BANK_ID]) return resumeActiveLearningSession(LEGACY_PRACTICAL_BANK_ID);
    if (resumeActiveLearningSession()) return;
    const queue = buildPracticalQueue(scope, sessionSize);
    state.practicalDrill = {
      ...state.practicalDrill,
      bankId: LEGACY_PRACTICAL_BANK_ID,
      bankVersion: PRACTICAL_VARIATIONS?.VERSION || 1,
      presentationKey: "",
      presentationOverrides: {},
      planMode: "legacy",
      stage: "active",
      scope,
      unitId: "",
      sessionSize,
      sessionIds: [...queue],
      queue: [...queue],
      position: 0,
      preAnswerConfidence: "",
      currentAttempt: null,
      retryIds: practicalRetryIdsForBank(LEGACY_PRACTICAL_BANK_ID),
      restrictionExamSession: null,
      sessionStartedAt: new Date().toISOString(),
      completedAt: ""
    };
    if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = true;
    saveState();
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    focusCurrentPracticalContext({ force: true });
  }

  function startPracticalDrill() {
    const requestedScope = String(elements.practicalDrillScope?.value || state.practicalDrill.scope);
    const scope = PRACTICAL_SCOPES.includes(requestedScope) ? requestedScope : "business";
    const requestedSize = Number(elements.practicalDrillSize?.value || state.practicalDrill.sessionSize);
    const sessionSize = PRACTICAL_SESSION_SIZES.includes(requestedSize) ? requestedSize : 10;
    startPracticalDrillWith(scope, sessionSize);
  }

  function startStudyScopePracticalReview() {
    if (resumeActiveLearningSession()) return;
    if (state.practicalDrill?.stage !== "idle") {
      if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = true;
      renderPracticalDrill();
      window.requestAnimationFrame(() =>
        elements.practicalDrillPanel?.scrollIntoView({ block: "start", behavior: "smooth" })
      );
      return;
    }
    startPracticalDrillWith(practicalScopeForStudyScope(), 10);
  }

  function startPracticalDrillForUnit(unitId) {
    if (state.practicalDrill.paused?.[LEGACY_PRACTICAL_BANK_ID]) return resumeActiveLearningSession(LEGACY_PRACTICAL_BANK_ID);
    if (resumeActiveLearningSession()) return;
    const chapter = TEXTBOOK_CHAPTERS.find((item) => item.id === unitId);
    const queue = buildPracticalUnitQueue(unitId);
    if (!chapter || queue.length !== 4) return;
    const snapshot = unitLearningSnapshot(chapter);
    if (snapshot.baseContacted < snapshot.baseIds.length) {
      setTodayCommandStatus(
        `先に${chapter.topicLabel}の読後問題${snapshot.baseIds.length}問へ接触してください。`,
        true
      );
      return;
    }
    const scope = PRACTICAL_QUESTION_BY_ID[queue[0]]?.scopeId || "all";
    state.practicalDrill = {
      ...state.practicalDrill,
      bankId: LEGACY_PRACTICAL_BANK_ID,
      bankVersion: PRACTICAL_VARIATIONS?.VERSION || 1,
      presentationKey: "",
      presentationOverrides: {},
      planMode: "legacy",
      stage: "active",
      scope,
      unitId,
      sessionSize: 4,
      sessionIds: [...queue],
      queue: [...queue],
      position: 0,
      preAnswerConfidence: "",
      currentAttempt: null,
      retryIds: practicalRetryIdsForBank(LEGACY_PRACTICAL_BANK_ID),
      restrictionExamSession: null,
      sessionStartedAt: new Date().toISOString(),
      completedAt: ""
    };
    if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = true;
    saveState();
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    focusCurrentPracticalContext({ force: true });
  }

  function restartPracticalDrill() {
    if (state.practicalDrill?.bankId === REFORM_2026_BANK_ID) {
      startReformSession(state.practicalDrill.reformPreset);
      return;
    }
    if (state.practicalDrill?.bankId === VOCABULARY_BANK_ID) {
      startVocabularySession(state.practicalDrill.vocabularyPreset);
      return;
    }
    if (state.practicalDrill?.bankId === GUARANTEE_SPECIAL_BANK_ID) {
      changePracticalDrillSettings();
      return;
    }
    if (state.practicalDrill?.bankId === SUBJECT_SPRINT_BANK_ID) {
      startSubjectSprint(
        state.practicalDrill.scope,
        state.practicalDrill.sessionSize,
        subjectSprintSessionTopic(state.practicalDrill)?.id || ""
      );
      return;
    }
    if (state.practicalDrill?.bankId === BUSINESS_FULLSCORE_BANK_ID) {
      if (state.practicalDrill.planMode === "knock") {
        startBusinessKnockSession(0, { archive: isLegacyBusinessSession(), preset: state.practicalDrill.knockPreset });
        return;
      }
      if (state.practicalDrill.unitId) {
        startBusinessFullScoreSession({ unitId: state.practicalDrill.unitId, fullScan: true });
      } else {
        startBusinessFullScoreSession({
          size: Math.min(BUSINESS_FULLSCORE_EXPECTED_QUESTIONS, Math.max(1, state.practicalDrill.sessionSize || 10)),
          fullScan: state.practicalDrill.sessionSize >= BUSINESS_FULLSCORE_EXPECTED_QUESTIONS
        });
      }
      return;
    }
    if (state.practicalDrill?.unitId) {
      startPracticalDrillForUnit(state.practicalDrill.unitId);
      return;
    }
    startPracticalDrill();
  }

  function clearPracticalDrillSaveError() {
    if (!elements.practicalDrillSaveError) return;
    elements.practicalDrillSaveError.textContent = "";
    elements.practicalDrillSaveError.hidden = true;
  }

  function showPracticalDrillSaveError(message) {
    if (!elements.practicalDrillSaveError) return;
    elements.practicalDrillSaveError.textContent = message;
    elements.practicalDrillSaveError.hidden = false;
    window.requestAnimationFrame(() => {
      elements.practicalDrillSaveError?.focus({ preventScroll: true });
      elements.practicalDrillSaveError?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }

  function rollbackFailedPracticalDrillMutation(previousState, message) {
    state = previousState;
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    showPracticalDrillSaveError(message);
    setTodayCommandStatus(message, true);
  }

  function setPracticalForecast(confidence) {
    const drill = state.practicalDrill;
    if (drill.currentAttempt || !practicalForecastValues(drill).includes(confidence)) return;
    const previousState = cloneStateForSync(state);
    if (drill.bankId === SUBJECT_SPRINT_BANK_ID && drill.scope === "restrictions" &&
        drill.preAnswerConfidence !== confidence) {
      practicalGroundingDraft = { questionId: currentPracticalQuestion()?.id || "", axes: new Set() };
    }
    drill.preAnswerConfidence = confidence;
    if (!saveState()) {
      rollbackFailedPracticalDrillMutation(
        previousState,
        "解答前の手応えを保存できませんでした。進捗は変更していません。もう一度選んでください。"
      );
      return;
    }
    clearPracticalDrillSaveError();
    renderPracticalDrill();
    window.requestAnimationFrame(() => currentPracticalInputTarget(drill)?.focus({ preventScroll: true }));
  }

  function answerPracticalDrill(selected) {
    const drill = state.practicalDrill;
    const question = currentPresentedPracticalQuestion();
    if (!question || drill.currentAttempt || !Number.isInteger(selected) || selected < 0 || selected > 3) return;
    const guaranteeSpecial = drill.bankId === GUARANTEE_SPECIAL_BANK_ID;
    const vocabularyObjective = drill.bankId === VOCABULARY_BANK_ID;
    const forecastValues = practicalForecastValues(drill);
    const forecastSession = forecastValues.length > 0;
    const predictedConfidence = forecastSession && forecastValues.includes(drill.preAnswerConfidence) ? drill.preAnswerConfidence : "";
    if (forecastSession && !predictedConfidence) return;
    if (restrictionGroundingRequired(drill) && !restrictionGroundingComplete(question)) return;
    const selectedChoiceTop = elements.practicalDrillChoices
      ?.querySelectorAll(".practical-drill-choice")[selected]
      ?.getBoundingClientRect().top;
    const recordedConfidence = predictedConfidence === "confident" ? "confident" : "uncertain";
    const predictedWithoutGrounding = forecastSession && predictedConfidence !== "confident";
    const previousState = cloneStateForSync(state);
    delete state.questChoices[choiceKey("drill")];
    const correct = selected === question.answer;
    const answeredAt = new Date().toISOString();
    const previous = drill.history[question.id] || {
      attempts: 0,
      correct: 0,
      wrong: 0,
      uncertain: 0
    };
    drill.history[question.id] = {
      ...previous,
      attempts: previous.attempts + 1,
      correct: previous.correct + (correct ? 1 : 0),
      wrong: previous.wrong + (correct ? 0 : 1),
      uncertain: (previous.uncertain || 0) + (correct && predictedWithoutGrounding ? 1 : 0),
      lastSelected: selected,
      lastCorrect: correct,
      lastConfidence: correct ? (vocabularyObjective ? "confident" : forecastSession ? recordedConfidence : "") : "wrong",
      lastConfidenceAt: forecastSession || vocabularyObjective ? answeredAt : (previous.lastConfidenceAt || ""),
      lastPredictedConfidence: forecastSession ? predictedConfidence : (previous.lastPredictedConfidence || ""),
      overconfidentWrong: (previous.overconfidentWrong || 0) +
        (forecastSession && !correct && predictedConfidence === "confident" ? 1 : 0),
      hesitantCorrect: (previous.hesitantCorrect || 0) +
        (correct && predictedWithoutGrounding ? 1 : 0),
      guessAnswers: (previous.guessAnswers || 0) + (predictedConfidence === "guess" ? 1 : 0),
      retryNotBeforeKey: guaranteeSpecial ? "" : (previous.retryNotBeforeKey || ""),
      retryNotBeforeAt: guaranteeSpecial ? answeredAt : (previous.retryNotBeforeAt || ""),
      lastAnsweredAt: answeredAt
    };
    if (drill.stage === "active" && isRestrictionExamDrill(drill) && drill.restrictionExamSession) {
      drill.restrictionExamSession.answers = {
        ...(drill.restrictionExamSession.answers || {}),
        [question.id]: { correct, predictedConfidence }
      };
      if (Object.keys(drill.restrictionExamSession.answers).length === RESTRICTION_EXAM_SESSION_SIZE) {
        drill.restrictionExamSession.elapsedMs = trainingElapsed(drill, drill.sessionStartedAt, Date.parse(answeredAt));
      }
    }
    drill.attempts += 1;
    drill.correctAttempts += correct ? 1 : 0;
    drill.currentAttempt = {
      id: question.id,
      selected,
      correct,
      confidence: correct ? (vocabularyObjective ? "confident" : forecastSession ? recordedConfidence : "") : "wrong",
      predictedConfidence,
      diagnosticRecorded: (!correct || predictedWithoutGrounding) &&
        recordPracticalDiagnostic(
          drill.history[question.id],
          question,
          diagnosticTagsForPracticalSelection(question, selected, correct)
        )
    };
    drill.preAnswerConfidence = "";
    practicalGroundingDraft = { questionId: "", axes: new Set() };
    if (!correct || predictedWithoutGrounding) {
      drill.retryIds = addPracticalId(drill.retryIds, question.id);
    } else if (forecastSession || vocabularyObjective) {
      drill.retryIds = removePracticalId(drill.retryIds, question.id);
    }
    if (!saveState()) {
      rollbackFailedPracticalDrillMutation(
        previousState,
        "解答を保存できませんでした。進捗は加算していません。保存管理を確認して再回答してください。"
      );
      return;
    }
    window.TAKKEN_USAGE_COUNTS?.firstAnswer();
    clearPracticalDrillSaveError();
    // Saving can replace state with its normalized snapshot.
    const answeredDrill = state.practicalDrill;
    const answeredAttempt = answeredDrill.currentAttempt;
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    const timed = isRestrictionExamDrill(answeredDrill) && answeredDrill.stage === "active" &&
      answeredDrill.restrictionExamSession?.elapsedMs == null;
    FEEL?.onAnswer({ correct, today: todayKey(), timed });
    const keepSelectedChoiceInPlace = () => {
      if (state.practicalDrill !== answeredDrill || answeredDrill.currentAttempt !== answeredAttempt ||
          answeredAttempt?.id !== question.id || !Number.isFinite(selectedChoiceTop)) return;
      const renderedChoice = elements.practicalDrillChoices
        ?.querySelectorAll(".practical-drill-choice")[selected];
      const delta = renderedChoice?.getBoundingClientRect().top - selectedChoiceTop;
      if (Number.isFinite(delta) && Math.abs(delta) > 1) window.scrollBy(0, delta);
    };
    window.requestAnimationFrame(() => {
      elements.practicalDrillFeedback?.focus({ preventScroll: true });
      keepSelectedChoiceInPlace();
      // Forecast/grounding panels can collapse before native anchoring settles.
      window.requestAnimationFrame(keepSelectedChoiceInPlace);
    });
  }

  function setPracticalConfidence(confidence) {
    const drill = state.practicalDrill;
    const attempt = drill.currentAttempt;
    const question = currentPracticalQuestion();
    if (!question || !attempt?.correct || !["confident", "uncertain"].includes(confidence)) return;
    const previousState = cloneStateForSync(state);
    const confidenceAt = new Date().toISOString();
    const history = drill.history[question.id];
    if (attempt.confidence === "uncertain" && history) {
      history.uncertain = Math.max(0, (history.uncertain || 0) - 1);
    }
    attempt.confidence = confidence;
    if (history) {
      history.uncertain = (history.uncertain || 0) + (confidence === "uncertain" ? 1 : 0);
      history.lastConfidence = confidence;
      history.lastConfidenceAt = confidenceAt;
    }
    if (confidence === "uncertain" && !attempt.diagnosticRecorded) {
      attempt.diagnosticRecorded = recordPracticalDiagnostic(
        history,
        currentPresentedPracticalQuestion(),
        diagnosticTagsForPracticalSelection(currentPresentedPracticalQuestion(), attempt.selected, true)
      );
    }
    drill.retryIds = confidence === "uncertain"
      ? addPracticalId(drill.retryIds, question.id)
      : removePracticalId(drill.retryIds, question.id);
    if (!saveState()) {
      rollbackFailedPracticalDrillMutation(
        previousState,
        "手応えを保存できませんでした。再出題判定は変更していません。保存管理を確認して再選択してください。"
      );
      return;
    }
    clearPracticalDrillSaveError();
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
  }

  function recordPracticalMastery() {
    const drill = state.practicalDrill;
    const attempt = drill.currentAttempt;
    if (!attempt?.confidence || attempt.masteryRecorded) return;
    const history = drill.history[currentPracticalQuestion()?.id];
    if (!history) return;
    Object.assign(history, BUSINESS_MASTERY.recordOutcome(history, {
      correct: attempt.correct, confidence: attempt.confidence, answeredAt: history.lastAnsweredAt
    }));
    attempt.masteryRecorded = true;
  }

  function advancePracticalDrill() {
    const drill = state.practicalDrill;
    if (!drill.currentAttempt || (drill.currentAttempt.correct && !drill.currentAttempt.confidence)) return;
    const previousState = cloneStateForSync(state);
    if (drill.bankId === VOCABULARY_BANK_ID && !drill.presentationKey.startsWith("meaning2:")) {
      drill.presentationKey = vocabularyMeaningKey(drill.presentationKey);
      Object.keys(drill.presentationOverrides || {}).forEach(id => { drill.presentationOverrides[id] = vocabularyMeaningKey(drill.presentationOverrides[id]); });
    }
    recordPracticalMastery();
    if (drill.position + 1 < drill.queue.length) {
      drill.position += 1;
      drill.preAnswerConfidence = "";
      drill.currentAttempt = null;
    } else {
      if (drill.stage === "active" && isRestrictionExamDrill(drill)) {
        const firstPassCompletedAt = new Date().toISOString();
        drill.restrictionExamResult = completeRestrictionExamResult(drill, firstPassCompletedAt);
      }
      let pending = drill.retryIds.filter((id) => drill.sessionIds.includes(id));
      if (drill.bankId === GUARANTEE_SPECIAL_BANK_ID && pending.length) {
        const activeStage = drill.stage === "active";
        const eligible = activeStage
          ? pending.filter((id) => {
              const originalIndex = drill.sessionIds.indexOf(id);
              return originalIndex >= 0 && drill.sessionIds.length - originalIndex - 1 >= 3;
            })
          : [];
        const eligibleSet = new Set(eligible);
        const deferred = pending.filter((id) => !eligibleSet.has(id));
        const retryNotBeforeKey = localDateKey(new Date(Date.now() + 24 * 60 * 60 * 1000));
        const retryDecisionAt = new Date().toISOString();
        deferred.forEach((id) => {
          if (drill.history[id]) {
            drill.history[id].retryNotBeforeKey = retryNotBeforeKey;
            drill.history[id].retryNotBeforeAt = retryDecisionAt;
          }
        });
        eligible.forEach((id) => {
          if (drill.history[id]) {
            drill.history[id].retryNotBeforeKey = "";
            drill.history[id].retryNotBeforeAt = retryDecisionAt;
          }
        });
        pending = eligible;
      }
      if (drill.bankId === SUBJECT_SPRINT_BANK_ID && pending.length) {
        pending = [...SUBJECT_SPRINT_BANK.diversify(pending, drill.queue.slice(-2))];
      }
      if (pending.length) {
        const previousOverrides = drill.presentationOverrides || {};
        const nextOverrides = { ...previousOverrides };
        pending.forEach((id, index) => {
          const question = practicalQuestionFor(id, drill.bankId);
          const previousKey = previousOverrides[id] || drill.presentationKey;
          const nextKey = nextPracticalRetryPresentationKey(
            question,
            drill.bankId,
            drill.presentationKey,
            previousKey,
            drill.attempts + index + 1
          );
          if (nextKey) nextOverrides[id] = nextKey;
        });
        drill.presentationOverrides = nextOverrides;
        drill.stage = "retry";
        drill.queue = pending;
        drill.position = 0;
        drill.preAnswerConfidence = "";
        drill.currentAttempt = null;
      } else {
        drill.stage = "complete";
        drill.queue = [];
        drill.position = 0;
        drill.preAnswerConfidence = "";
        drill.currentAttempt = null;
        if (drill.bankId !== GUARANTEE_SPECIAL_BANK_ID) drill.presentationOverrides = {};
        drill.sessionsCompleted += 1;
        drill.completedAt = new Date().toISOString();
      }
    }
    if (!saveState()) {
      rollbackFailedPracticalDrillMutation(
        previousState,
        "次の問題へ進めませんでした。現在の解答位置を保持しています。保存管理を確認して再試行してください。"
      );
      return;
    }
    clearPracticalDrillSaveError();
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    window.requestAnimationFrame(() => {
      if (["active", "retry"].includes(drill.stage)) {
        // The learner just pressed Next at the bottom of the explanation. The
        // browser often re-anchors the collapsed panel near the new question.
        // Correct only the exposed edge instead of jumping the answer back to
        // the large top margin used when a session first opens.
        focusCurrentPracticalInputWithMinimalScroll();
      } else if (drill.stage === "complete") {
        revealPracticalTarget(elements.practicalDrillRestartButton);
      }
    });
  }

  function pausePracticalDrill() {
    if (!["active", "retry"].includes(state.practicalDrill?.stage)) return;
    if (isRestrictionExamDrill() && !pauseQuest("drill")) return;
    if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = false;
    setTodayCommandStatus("セットを一時停止しました。次は保存位置から再開します。");
    window.requestAnimationFrame(() => {
      elements.todayCommandPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
      elements.todayCommandStartButton?.focus({ preventScroll: true });
    });
  }

  function cancelPracticalDrill() {
    const active = ["active", "retry"].includes(state.practicalDrill?.stage);
    if (active && !window.confirm("このセットを破棄します。問題順・途中解答・再出題の位置は消えます。解答履歴は残ります。")) return false;
    const previousState = cloneStateForSync(state);
    if (active) recordPracticalMastery();
    const keepMap = state.practicalDrill?.bankId === GUARANTEE_SPECIAL_BANK_ID &&
      state.practicalDrill?.stage === "complete";
    state.practicalDrill = {
      ...state.practicalDrill,
      stage: "idle",
      planMode: "",
      unitId: "",
      sessionIds: [],
      queue: [],
      position: 0,
      preAnswerConfidence: "",
      currentAttempt: null,
      presentationOverrides: keepMap
        ? { ...(state.practicalDrill.presentationOverrides || {}) }
        : {},
      restrictionExamSession: null,
      sessionStartedAt: "",
      completedAt: ""
    };
    if (!saveState()) {
      state = previousState;
      renderPracticalDrill();
      renderBusinessMastery();
      renderPassPlan();
      const message = "セットを破棄できませんでした。保存管理を確認して再試行してください。";
      showPracticalDrillSaveError(message);
      setTodayCommandStatus(message, true);
      return false;
    }
    clearPracticalDrillSaveError();
    renderPracticalDrill();
    renderBusinessMastery();
    renderPassPlan();
    if (active) setTodayCommandStatus("セットを破棄しました。解答履歴は残しています。");
    return true;
  }

  function changePracticalDrillSettings() {
    const wasReform = state.practicalDrill?.bankId === REFORM_2026_BANK_ID;
    const wasVocabulary = state.practicalDrill?.bankId === VOCABULARY_BANK_ID;
    const wasLegacyBusiness = isLegacyBusinessSession();
    const previousPreset = normalizeBusinessKnockPreset();
    const wasBusinessKnock = state.practicalDrill?.bankId === BUSINESS_FULLSCORE_BANK_ID &&
      state.practicalDrill?.planMode === "knock";
    const wasGuaranteeSpecial = state.practicalDrill?.bankId === GUARANTEE_SPECIAL_BANK_ID;
    const wasSubjectSprint = state.practicalDrill?.bankId === SUBJECT_SPRINT_BANK_ID;
    if (!cancelPracticalDrill()) return;
    if (wasReform) {
      elements.reformPanel?.querySelector("details")?.setAttribute("open", "");
      focusStudyNavigationTarget(elements.reformPanel, { focusSelector: "#reformMode" });
    } else if (wasVocabulary) {
      elements.vocabularyPanel?.querySelector("details")?.setAttribute("open", "");
      focusStudyNavigationTarget(elements.vocabularyPanel, { focusSelector: "#vocabularyMode" });
    } else if (wasLegacyBusiness) {
      if (elements.businessLegacyDrawer) elements.businessLegacyDrawer.open = true;
      if (elements.businessArchiveMode) elements.businessArchiveMode.value = previousPreset.mode;
      if (elements.businessArchiveUnit) elements.businessArchiveUnit.value = previousPreset.unitId;
      if (elements.businessArchiveSize) elements.businessArchiveSize.value = String(previousPreset.size);
      renderBusinessArchive();
      window.requestAnimationFrame(() => {
        if (!activeLearningSession()) elements.businessArchiveKnockStart?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    } else if (wasBusinessKnock || wasGuaranteeSpecial) {
      window.requestAnimationFrame(() => {
        if (!activeLearningSession()) {
          elements.businessKnockPanel?.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      });
    } else if (wasSubjectSprint) {
      if (elements.passPlanPanel) elements.passPlanPanel.open = true;
      window.requestAnimationFrame(() => {
        if (!activeLearningSession()) {
          document.querySelector(".subject-sprint-card")?.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      });
    } else {
      focusStudyNavigationTarget(elements.practicalDrillPanel, { focusSelector: "#practicalDrillScope" });
    }
  }

  function exitPracticalDrill() {
    if (!cancelPracticalDrill()) return;
    if (elements.practicalDrillPanel) elements.practicalDrillPanel.open = false;
    elements.todayCommandPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function renderCurrentView() {
    if (isMockMode() && state.mock.finalized) {
      showMockFinished();
      return;
    }
    if (isChapterMode() && state.finished) {
      render();
      showChapterFinished(null, { persist: false });
      return;
    }
    const completion = activeQuestCompletion();
    if (!isFirstPassMode() && state.finished && completion && dailyQuestIsComplete()) {
      // Reload the dashboard before restoring just the result card.
      render();
      const unitChapter = completion.kind === "unit"
        ? foundationUnitPlanChapter(completion.chapterId)
        : null;
      if (unitChapter) {
        showChapterFinished(unitChapter, { persist: false });
      } else {
        showDailyQuestFinished({ persist: false });
      }
      return;
    }
    render();
  }

  function render() {
    renderStudyModeNavigation();
    resetQuizCardView();
    renderCalculationDrill();
    renderPracticalDrill();
    renderBusinessMastery();
    const question = currentQuestion();
    const answered = state.answered;
    elements.quizCard.dataset.questionId = question.id;
    const isCorrect = answered?.correct === true;
    const isWrong = answered?.correct === false;
    const chapterText = question.chapter?.label || "宅建全分野";
    const enemyType = ((question.chapter?.chapterIndex ?? 0) % CHAPTERS.length) + 1;
    const battleProfile = enemyProfileFor(question);
    const attackTier = isCorrect ? (answered.attackTier || attackTierFor(state.streak, answered.overdrive)) : 0;

    elements.enemyName.textContent = battleProfile.name;
    elements.enemyClassLabel.textContent = battleProfile.classLabel;
    const sourceLocator = question.sourceLocator || question.sourceRef;
    elements.sourceLabel.textContent = isMockMode() && !state.mock.finalized
      ? "時間演習中・根拠条文と解説は終了後に表示"
      : sourceLocator
      ? `${sourceLocator} / ${chapterText} / 法令基準日 ${question.legalBaseline}`
      : `旧問題アーカイブ / 参考用・現行の定着判定外 / ${chapterText}`;
    elements.enemyStateLabel.textContent = isMockMode() && answered
      ? "ANSWER LOCKED"
      : answered
        ? (isCorrect ? "ONE HIT CLEAR" : "FOCUS BREAK")
        : "一撃で倒せ";
    elements.enemyHpText.textContent = isCorrect ? `0 / ${battleProfile.maxHp}` : `${battleProfile.maxHp} / ${battleProfile.maxHp}`;
    elements.enemyHpFill.style.width = isCorrect ? "0%" : "100%";
    elements.battleField.classList.toggle("is-hit", isCorrect);
    elements.battleField.classList.toggle("is-miss", isWrong);
    elements.battleField.classList.toggle("is-level-up", Boolean(isCorrect && answered?.levelUp));
    elements.battleField.classList.toggle("is-chest-open", Boolean(isCorrect && answered?.chestOpened));
    elements.battleField.classList.toggle("is-milestone", Boolean(isCorrect && answered?.milestone));
    elements.battleField.classList.toggle("is-quest-reward", Boolean(answered?.questRewards?.length));
    elements.battleField.dataset.chestTier = answered?.chestTier?.id || "";
    [1, 2, 3].forEach((tier) => elements.battleField.classList.toggle(`attack-tier-${tier}`, attackTier === tier));
    elements.battleField.dataset.stage = String(enemyType);
    elements.battleField.dataset.enemy = battleProfile.kind;
    elements.enemyVisual.src = battleProfile.asset;
    elements.enemyVisual.className = `enemy-visual is-${battleProfile.kind}`;
    elements.enemyTraitText.textContent = battleProfile.trait;
    elements.damageNumber.textContent = String(battleProfile.maxHp);
    elements.comboText.textContent = state.streak > 0 ? `COMBO ${state.streak}` : "COMBO 0";
    elements.focusText.textContent = `${state.focus}%`;
    elements.focusFill.style.width = `${state.focus}%`;
    elements.crystalText.textContent = `知識C ${state.crystals.toLocaleString("ja-JP")}`;
    elements.rewardBurst.textContent = isCorrect
      ? (answered.repeatClear
          ? "本日報酬済み"
          : typeof answered.xpReward === "number"
          ? `EXP +${answered.xpReward} / 知識C +${answered.reward || 0}`
          : `知識C +${answered.reward || 0}`)
      : "";
    const progressionEvents = [];
    if (answered?.milestone) progressionEvents.push(`${answered.milestone}体討伐`);
    if (answered?.levelUp) progressionEvents.push(`LEVEL UP Lv.${answered.newLevel}`);
    if (answered?.chestOpened) progressionEvents.push(`${answered.chestTier?.label || "銅"}宝箱 OPEN`);
    (answered?.questRewards || []).forEach((item) => progressionEvents.push(`戦果${item.label}`));
    elements.chestBurstTitle.textContent = progressionEvents.join(" / ");
    const titleReward = (answered?.rewardBreakdown || []).find((item) => item.label === "称号昇格");
    elements.chestBurstText.textContent = [
      ...(answered?.lootDrops || []).map((drop) => `${drop.name} +${drop.count}`),
      ...(answered?.questRewards || []).map((item) => `EXP +${item.xp} / 知識C +${item.crystals}`),
      ...(titleReward ? [`称号ボーナス +${titleReward.crystals}`] : [])
    ].join(" / ");
    if (isCorrect) {
      const questReward = answered.questRewards?.[answered.questRewards.length - 1];
      elements.battleAnnouncement.textContent = answered.repeatClear
        ? "再確認完了。本日の追加報酬は獲得済み。"
        : questReward
        ? `戦果${questReward.label}達成。EXP +${questReward.xp} / 知識C +${questReward.crystals}`
        : answered.chestOpened
          ? `${answered.chestTier?.label || "銅"}宝箱を開封。素材 +${answered.chestTier?.lootCount || 1}`
          : answered.overdrive
            ? `奥義発動。知識C +${answered.reward}`
            : answered.sameDayCorrection
              ? `${battleProfile.name}を修正確認。弱点克服は翌日再挑戦で判定。`
              : `${battleProfile.name}を一撃撃破。知識C +${answered.reward}`;
    } else if (isWrong) {
      elements.battleAnnouncement.textContent = `反撃を受けた。FOCUS ${answered.focusDelta}`;
    } else {
      elements.battleAnnouncement.textContent = isMockMode() && answered
        ? `解答を記録。正誤は${mockQuestionIds().length}問終了後にまとめて採点。`
        : `${battleProfile.trait}。正解で一撃撃破。`;
    }
    elements.comboSubtext.textContent = state.streak >= 5
      ? "奥義圏内。次の正解も最大演出"
      : state.streak >= 3
        ? "連撃中。5連正解で奥義"
        : `あと${Math.max(0, 3 - state.streak)}連正解で連撃`;
    if (elements.rewardBreakdown) {
      const parts = answered?.rewardBreakdown || [];
      elements.rewardBreakdown.textContent = parts.length
        ? parts.map((part) => {
            const amounts = [
              part.xp ? `+${part.xp}EXP` : "",
              part.crystals ? `+${part.crystals}知識C` : ""
            ].filter(Boolean).join("・");
            return `${part.label} ${amounts}`;
          }).join(" / ")
        : (answered?.correct === false
            ? "原因と誤認肢を記録すると分析EXPを獲得"
            : answered?.repeatClear
              ? "同一問題の主報酬は1日1回"
              : "初見・翌日弱点克服・全肢で宝箱品質UP");
      elements.rewardBreakdown.title = parts
        .map((part) => `${part.label}: EXP +${part.xp} / CRYSTAL +${part.crystals}`)
        .join(" / ");
    }
    renderProgression();
    renderCampaignRoute(question);

    const curriculumIndex = CURRICULUM_ORDER.indexOf(question.id);
    const supplementalIndex = SUPPLEMENTAL_ORDER.indexOf(question.id);
    const supplementalPart = question.chapter?.textbookPart;
    const supplementalPartIds = SUPPLEMENTAL_ORDER.filter((id) =>
      idToChapter.get(id)?.textbookPart === supplementalPart
    );
    const dailyIndex = dailyQuestIds().indexOf(question.id);
    const scopeIndex = scopeNewIds().indexOf(question.id);
    const activeChapter = chapterModeChapter();
    const chapterIndex = activeChapter?.ids.indexOf(question.id) ?? -1;
    elements.roundLabel.dataset.unit = activeChapter?.topicLabel || "";
    elements.roundLabel.textContent = isMockMode()
      ? `${state.mock.position + 1} / ${mockQuestionIds().length}`
      : chapterIndex >= 0
        ? `テーマ ${chapterIndex + 1} / ${activeChapter.ids.length}`
      : dailyIndex >= 0 && !isFirstPassMode()
        ? `${state.daily.planMode === "unit" ? "読後" : "今日"} ${dailyIndex + 1} / ${dailyQuestIds().length}`
        : scopeIndex >= 0
          ? `範囲 ${scopeIndex + 1} / ${scopeNewIds().length}`
          : curriculumIndex >= 0
            ? `${curriculumIndex + 1} / ${CURRICULUM_ORDER.length}`
            : supplementalIndex >= 0
              ? `第${supplementalPart}分冊 補助 ${supplementalPartIds.indexOf(question.id) + 1} / ${supplementalPartIds.length}`
              : `旧業法 ${LEGACY_ORDER.indexOf(question.id) + 1} / ${LEGACY_ORDER.length}`;
    elements.tagBadge.textContent = question.format ? `${question.tag}・${question.format}` : question.tag;
    elements.markButton.hidden = isMockMode();
    elements.markButton.classList.toggle("is-marked", Boolean(state.marked[question.id]));
    elements.markButton.textContent = state.marked[question.id] ? "復習中" : "要復習";
    renderQuestionPrompt(question);
    renderCutCheck(question);
    renderChoices(question);
    renderFeedback(question);
    renderAnswerDock(question);
    renderStats();
    renderChapters(question.id);
    renderThemeControls(question);
    renderAdaptiveCoach(question);
    renderQuestPanel();
    renderSprint();
    renderPassPlan();
    updateLogStatusText();
    applySaveWriteProtection();
  }

  function removeCutCheck() {
    const existing = elements.quizCard?.querySelector(".cut-check-panel");
    if (existing) {
      existing.remove();
    }
  }

  function removeStructuredQuestionPrompt() {
    elements.quizCard?.querySelector(".core-statement-prompt")?.remove();
    elements.quizCard?.querySelector(".restriction-case-conditions")?.remove();
  }

  function statementLineParts(line) {
    return String(line || "").match(/^\s*([ア-ン]|[0-9０-９]+)\s+(.+)$/);
  }

  function choiceStatements(question) {
    const statements = String(question.text || "")
      .split(/\r?\n/)
      .map(statementLineParts)
      .filter(Boolean)
      .map((match) => ({ label: match[1], text: match[2].trim() }));
    return statements.length === 4 ? statements : [];
  }

  function renderQuestionPrompt(question) {
    removeStructuredQuestionPrompt();
    const normalizeReiwaQuestion = window.TAKKEN_REIWA_QUESTION_VIEW?.normalizeQuestion;
    if (normalizeReiwaQuestion && (question?.authoredCase || String(question?.id || "").startsWith("reiwa-"))) {
      const view = normalizeReiwaQuestion(question);
      if (isRestrictionCase(question)) {
        elements.questionText.textContent = view.stem;
        elements.questionText.after(restrictionCaseConditions(view.premise));
      } else {
        elements.questionText.textContent = [view.premise, view.stem].filter(Boolean).join("\n\n");
      }
      if (!view.statements.length || shouldCutCheck(question.id)) return;
      const panel = document.createElement("section");
      panel.className = "core-statement-prompt reiwa-statement-prompt";
      panel.setAttribute("aria-label", "判定する記述");
      const list = document.createElement("div");
      list.className = "core-statement-prompt-list";
      view.statements.forEach((statement) => {
        const item = document.createElement("article");
        item.className = "core-statement-prompt-item";
        const label = document.createElement("span");
        label.textContent = statement.id;
        const text = document.createElement("p");
        text.textContent = statement.text;
        item.append(label, text);
        list.append(item);
      });
      panel.append(list);
      elements.quizCard?.insertBefore(panel, elements.choices);
      return;
    }
    const statements = choiceStatements(question);
    if (!statements.length) {
      elements.questionText.textContent = question.text;
      return;
    }

    const lead = String(question.text || "")
      .split(/\r?\n/)
      .filter((line) => !statementLineParts(line))
      .join("\n")
      .trim();
    elements.questionText.textContent = lead || "次の4つの記述を判定してください。";
    if (shouldCutCheck(question.id)) return;

    const panel = document.createElement("section");
    panel.className = "core-statement-prompt";
    panel.setAttribute("aria-label", "判定する4つの記述");
    const heading = document.createElement("strong");
    heading.className = "core-statement-prompt-title";
    heading.textContent = "4つの記述を1つずつ確認";
    const list = document.createElement("div");
    list.className = "core-statement-prompt-list";
    statements.forEach((statement) => {
      const item = document.createElement("article");
      item.className = "core-statement-prompt-item";
      const label = document.createElement("span");
      label.textContent = statement.label;
      const text = document.createElement("p");
      text.textContent = statement.text;
      item.append(label, text);
      list.append(item);
    });
    panel.append(heading, list);
    elements.quizCard?.insertBefore(panel, elements.choices);
  }

  function displayedChoiceStatements(question) {
    const reorderedCountToSingle = question.balanceSourceFormat === "個数問題" &&
      !Array.isArray(question.statementExplanations);
    if (reorderedCountToSingle && Array.isArray(question.choices) && question.choices.length === 4) {
      return question.choices.map((text, index) => ({ label: String(index + 1), text: String(text) }));
    }
    return choiceStatements(question);
  }

  function choiceCutFacts(question) {
    const sourceExplanations = Array.isArray(question.statementExplanations)
      ? question.statementExplanations
      : question.choiceExplanations;
    if (!Array.isArray(sourceExplanations)) {
      return [];
    }
    const lines = sourceExplanations.slice(0, 4);
    if (lines.length !== 4) {
      return [];
    }
    const statements = displayedChoiceStatements(question);
    const facts = lines.map((line, index) => {
      const marker = String(line).match(/[○×]/)?.[0];
      if (!marker) return null;
      const reason = question.ruleChoiceReasons?.[index] || String(line)
        .replace(/^\s*(?:[ア-ン]|[0-9０-９]+)\s*[○×]\s*/, "")
        .trim();
      return {
        index,
        truth: marker === "○",
        statement: statements[index]?.text || question.choices[index],
        reason: reason || "解説を確認"
      };
    });
    return facts.every(Boolean) ? facts : [];
  }

  function choiceSourceLabel(question, index) {
    const sourceExplanations = Array.isArray(question.statementExplanations)
      ? question.statementExplanations
      : question.choiceExplanations;
    const sourceLine = String(sourceExplanations?.[index] || "");
    return sourceLine.match(/^\s*([ア-ン]|[0-9０-９]+)/)?.[1] || String(index + 1);
  }

  function mistakeCauseLabel(causeId) {
    return MISTAKE_CAUSES.find((item) => item.id === causeId)?.label || "";
  }

  function hasMistakeTarget(answered = state.answered) {
    return Boolean(
      answered &&
      ((Array.isArray(answered.mistakeItems) && answered.mistakeItems.length > 0) || answered.mistakeUnknown)
    );
  }

  function mistakeRecorded(answered = state.answered) {
    if (!answered || answered.correct !== false) return true;
    return hasMistakeTarget(answered) && MISTAKE_CAUSE_IDS.has(answered.mistakeCause);
  }

  function shouldCutCheck(id) {
    if (isFirstPassMode() || isMockMode()) {
      return false;
    }
    const stats = statsFor(id);
    return !state.answered && Boolean(
      state.marked[id] ||
      state.autoMarked[id] ||
      (stats.wrong || 0) > (stats.correct || 0) ||
      (stats.cutCheckWrong || 0) > (stats.cutCheckCorrect || 0) ||
      stats.lastConfidence === "unsure" ||
      stats.lastConfidence === "cuts"
    );
  }

  function ensureCutCheck(question) {
    const facts = choiceCutFacts(question);
    if (!facts.length || !shouldCutCheck(question.id)) {
      if (state.activeCutCheck?.id === question.id && !state.answered) {
        state.activeCutCheck = null;
      }
      return null;
    }
    if (!state.activeCutCheck || state.activeCutCheck.id !== question.id) {
      state.activeCutCheck = { id: question.id, answers: {} };
    }
    state.activeCutCheck.answers = state.activeCutCheck.answers || {};
    return {
      id: question.id,
      facts,
      answers: state.activeCutCheck.answers
    };
  }

  function cutCheckResult(question) {
    const active = ensureCutCheck(question);
    if (!active) return null;
    const items = active.facts.map((fact) => {
      const selected = active.answers[String(fact.index)];
      return {
        index: fact.index,
        selected,
        expected: fact.truth,
        correct: typeof selected === "boolean" && selected === fact.truth
      };
    });
    const complete = items.every((item) => typeof item.selected === "boolean");
    return {
      complete,
      allCorrect: complete && items.every((item) => item.correct),
      wrongCount: complete ? items.filter((item) => !item.correct).length : null,
      items
    };
  }

  function isCutCheckLocked(question) {
    const result = cutCheckResult(question);
    return Boolean(result && !result.complete);
  }

  function renderCutCheck(question) {
    removeCutCheck();
    const active = ensureCutCheck(question);
    if (!active) return;

    const result = cutCheckResult(question);
    const done = result.items.filter((item) => typeof item.selected === "boolean").length;
    const wrapper = document.createElement("section");
    wrapper.className = "cut-check-panel";

    const head = document.createElement("div");
    head.className = "cut-check-head";
    const title = document.createElement("strong");
    title.textContent = "弱点全肢チェック";
    const status = document.createElement("span");
    status.textContent = result.complete ? "4択回答可" : `${done}/${active.facts.length}肢`;
    head.append(title, status);

    const lead = document.createElement("p");
    lead.textContent = "4択の前に、各肢を○×で切る。";

    const list = document.createElement("div");
    list.className = "cut-check-list";
    active.facts.forEach((fact) => {
      const row = document.createElement("div");
      row.className = "cut-check-row";

      const copy = document.createElement("div");
      copy.className = "cut-check-copy";
      const label = document.createElement("span");
      label.textContent = String(fact.index + 1);
      const text = document.createElement("p");
      text.textContent = fact.statement;
      copy.append(label, text);

      const actions = document.createElement("div");
      actions.className = "cut-check-actions";
      actions.setAttribute("role", "group");
      actions.setAttribute("aria-label", `肢${fact.index + 1}の○×判定`);
      [
        { value: true, label: "○" },
        { value: false, label: "×" }
      ].forEach((item) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cut-check-button";
        button.textContent = item.label;
        button.setAttribute("aria-label", `肢${fact.index + 1}を${item.value ? "正しい" : "誤り"}と判定`);
        button.classList.toggle("is-selected", active.answers[String(fact.index)] === item.value);
        button.setAttribute("aria-pressed", String(active.answers[String(fact.index)] === item.value));
        button.addEventListener("click", () => setCutCheck(fact.index, item.value));
        actions.append(button);
      });

      row.append(copy, actions);
      list.append(row);
    });

    wrapper.append(head, lead);
    wrapper.append(list);
    elements.quizCard.insertBefore(wrapper, elements.choices);
  }

  function setCutCheck(index, value) {
    if (state.answered) return;
    const question = currentQuestion();
    const active = ensureCutCheck(question);
    if (!active) return;
    active.answers[String(index)] = value;
    state.activeCutCheck = {
      id: question.id,
      answers: active.answers
    };
    saveState();
    render();
    const next = elements.quizCard.querySelector(".cut-check-row:not(:has(.is-selected)) button")
      || elements.choices.querySelector("button:enabled");
    next?.focus();
  }

  function renderChoices(question) {
    elements.choices.replaceChildren();
    elements.choices.classList.toggle("short-choices", question.choices.every((choice) => choice.length <= 4));
    const answered = state.answered;
    const lockedByCutCheck = isCutCheckLocked(question);
    question.choices.forEach((choice, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "choice-button";
      button.setAttribute("aria-pressed", String(Boolean(answered && answered.selected === index)));
      button.disabled = Boolean(answered) || lockedByCutCheck;
      button.classList.toggle("is-locked", lockedByCutCheck && !answered);
      if (lockedByCutCheck && !answered) {
        button.title = "先に全肢○×チェックを完了";
      }
      button.dataset.index = String(index);
      if (answered) {
        if (answered.mock) {
          if (index === answered.selected) button.classList.add("is-mock-selected");
        } else {
          if (index === question.answer) button.classList.add("is-correct");
          if (index === answered.selected && index !== question.answer) button.classList.add("is-wrong");
        }
      }

      const number = document.createElement("span");
      number.className = "choice-number";
      number.textContent = String(index + 1);

      const text = document.createElement("span");
      text.className = "choice-text";
      text.textContent = choice;

      button.append(number, text);
      button.addEventListener("click", () => answer(index));
      elements.choices.append(button);
    });
  }

  function renderBookReference(question) {
    elements.bookRef.replaceChildren();
    const sourceUrls = Array.isArray(question.sourceUrls)
      ? question.sourceUrls.map(String).filter(Boolean)
      : question.sourceUrl ? [String(question.sourceUrl)] : [];
    if (question.sourceRef && sourceUrls.length) {
      const sourceLabels = String(question.sourceRef).split("／").filter(Boolean);
      sourceUrls.forEach((url, index) => {
        const link = document.createElement("a");
        link.className = "official-source-link";
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        const label = sourceUrls.length > 1
          ? sourceLabels[index] || sourceLabels[0] || question.sourceLocator
          : question.sourceLocator || sourceLabels[0];
        const reviewed = question.materialReviewedAt ? '・教材改訂 ' + question.materialReviewedAt : '';
        const verified = question.verifiedAt ? `・確認 ${question.verifiedAt}` : "";
        link.textContent = `公式根拠${sourceUrls.length > 1 ? index + 1 : ""}: ${label}（基準日 ${question.legalBaseline}${verified}${reviewed}）`;
        if (index) elements.bookRef.append(document.createTextNode(" ／ "));
        elements.bookRef.append(link);
      });
      return;
    }
    elements.bookRef.textContent =
      TOPIC_REFS[question.tag] || `旧・第1分冊 宅建業法 / ${question.tag}`;
  }

  function renderChatgptHelp(host, question, attempt, options = {}) {
    if (!host || !question || !attempt) return;
    const choices = options.choices || question.choices || [];
    const selected = attempt.selected;
    const answer = question.answer;
    if (!Number.isInteger(selected) || !Number.isInteger(answer) ||
        !choices[selected] || !choices[answer]) return;
    const explanations = question.statementExplanations || question.choiceExplanations || [];
    const legalBaseline = options.legalBaseline || question.legalBaseline || "2026-04-01";
    const sourceUrls = (options.sourceUrls || question.sourceUrls || (question.sourceUrl ? [question.sourceUrl] : []))
      .filter((url) => /^https?:\/\//i.test(String(url)));
    // Only this displayed question and attempt; no private notes or save data.
    const prompt = [
      "宅建試験の復習を手伝ってください。以下の問題で、選んだ答えと正解の違いを理解したいです。",
      "1. どこで判断が分かれるかを先に説明してください。",
      "2. 選んだ肢の誤り（正解していたら迷いやすい点）と正解の根拠を、具体例で説明してください。",
      "3. 覚えるルールを一文にし、条件を変えた確認問題を1問出してください。確認問題の答えは私が回答するまで伏せてください。",
      "アプリの解説にも誤りがあり得ます。法令は下の基準日に合わせ、矛盾や改正があれば公式根拠を確認して指摘してください。",
      "",
      `【問題】${question.id || ""} ${question.unitLabel || question.category || question.tag || ""}`,
      options.text || question.text || question.prompt || "",
      "",
      "【選択肢（画面の順番）】",
      ...choices.map((choice, index) => `${index + 1}. ${choice}`),
      "",
      `【私が選んだ答え】${selected + 1}. ${choices[selected]}`,
      `【アプリの正解】${answer + 1}. ${choices[answer]}`,
      "【アプリの解説】",
      options.explain || [question.explain, ...explanations].filter(Boolean).join("\n"),
      ...(question.trap ? [`間違いやすい点: ${question.trap}`] : []),
      `法令基準日: ${legalBaseline}`,
      ...sourceUrls.map((url) => `公式根拠: ${url}`)
    ].join("\n");
    const href = `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
    const direct = href.length <= 24000;
    const panel = document.createElement("section");
    panel.className = "chatgpt-help";
    panel.dataset.questionId = String(question.id || "");
    panel.setAttribute("aria-label", "ChatGPTに問題を相談");
    const title = document.createElement("strong");
    title.textContent = attempt.correct ? "理解をもう一段深める" : "この間違いを、ここで解消する";
    const hint = document.createElement("p");
    hint.textContent = direct
      ? "問題・選んだ答え・正解・解説を渡して、別タブで相談できます。戻って同じ問題から続けられます。"
      : "長い問題は相談文をコピーして渡します。開いたChatGPTへ貼り付けてください。";
    const actions = document.createElement("div");
    actions.className = "chatgpt-help-actions";
    const link = document.createElement("a");
    link.className = "chatgpt-help-link";
    link.textContent = "ChatGPTに聞く ↗";
    link.href = direct ? href : "https://chatgpt.com/";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", "ChatGPTに聞く（別タブで開く）");
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "chatgpt-help-copy";
    copy.textContent = "相談文をコピー";
    const status = document.createElement("p");
    status.className = "chatgpt-help-status";
    status.setAttribute("role", "status");
    const manual = document.createElement("textarea");
    manual.className = "chatgpt-help-manual";
    manual.value = prompt;
    manual.readOnly = true;
    manual.hidden = true;
    manual.rows = 6;
    manual.setAttribute("aria-label", "手動コピー用の相談文");
    const copyPrompt = async () => {
      copy.disabled = true;
      try {
        await copyTransferUrl(prompt);
        status.textContent = "相談文をコピーしました。ChatGPTへ貼り付けて相談できます。";
      } catch {
        status.textContent = "相談文を表示しました。選択してコピーし、ChatGPTへ貼り付けてください。";
        manual.hidden = false;
        manual.focus({ preventScroll: true });
        manual.select();
      } finally {
        copy.disabled = false;
      }
    };
    copy.addEventListener("click", copyPrompt);
    if (!direct) link.addEventListener("click", copyPrompt);
    actions.append(link, copy);
    const fallback = document.createElement("small");
    fallback.textContent = "問題が渡らない場合は「相談文をコピー」を使ってください。";
    panel.append(title, hint, actions, fallback, status, manual);
    if (options.anchor) options.anchor.insertAdjacentElement("afterend", panel);
    else host.append(panel);
  }

  // Oral retrieval before revealing a model explanation. This is deliberately
  // unscored: opening an explanation is not evidence of independent mastery.
  function reasoningTransferElements(question) {
    const checks = question.reasoningChecks || window.TAKKEN_EXAM_QUESTIONS?.[question.sourceQuestionId || question.id]?.reasoningChecks;
    if (!Array.isArray(checks) || !checks.length) return [];
    const section = document.createElement("section");
    section.className = "reasoning-transfer";
    const heading = document.createElement("h4");
    heading.textContent = "条件を変えて、理由を説明する";
    const note = document.createElement("p");
    note.textContent = "答えを見る前に、誰・条件・結論を声に出して説明。翌日の復習でも確認しよう。この確認は採点・定着数に加えません。";
    section.append(heading, note);
    for (const check of checks) {
      const article = document.createElement("article");
      const title = document.createElement("strong");
      title.textContent = check.axis;
      const prompt = document.createElement("p");
      prompt.textContent = check.prompt;
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "説明の例と根拠を確認";
      const answer = document.createElement("p");
      answer.textContent = check.answer;
      const source = document.createElement("a");
      source.className = "official-source-link";
      source.href = check.sourceUrl;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.textContent = check.sourceLocator + "（法令基準日 " + check.legalBaseline + "）";
      details.append(summary, answer, source);
      article.append(title, prompt, details);
      section.append(article);
    }
    return [section];
  }

  function renderFeedback(question) {
    elements.feedbackBox.querySelectorAll(".reasoning-transfer").forEach(node => node.remove());
    const answered = state.answered;
    elements.feedbackBox.querySelector(".rule-feedback")?.remove();
    elements.feedbackBox.querySelector(".chatgpt-help")?.remove();
    removeAdaptiveFeedback();
    removeConfidenceCheck();
    removeReasoningPath();
    elements.feedbackBox.querySelector(".answer-save-receipt")?.remove();
    elements.feedbackBox.hidden = !answered;
    if (!answered) {
      return;
    }
    const answerGrid = elements.feedbackBox.querySelector(".answer-grid");
    if (answered.mock && !state.mock?.finalized) {
      elements.feedbackBox
        .querySelectorAll(".cut-list, .verdict-board, .reasoning-path, .mistake-capture, .memory-rule, .confidence-check, .adaptive-note")
        .forEach((node) => node.remove());
      if (answerGrid) answerGrid.hidden = true;
      elements.feedbackTitle.textContent = "解答を記録しました";
      elements.correctAnswer.textContent = "";
      elements.trapText.textContent = "";
      elements.bookRef.textContent = "";
      elements.explainText.textContent =
        `解答を保存しました。正誤・正解肢・解説は${mockQuestionIds().length}問終了後にまとめて表示します。途中で答え合わせはしません。`;
      elements.nextButton.textContent = nextActionLabel();
      return;
    }
    if (answerGrid) answerGrid.hidden = false;
    elements.feedbackTitle.textContent = document.body.dataset.questPlay === "chapter"
      ? (answered.correct ? "正解の理由" : "もう一度、ポイントを確認しよう")
      : (answered.correct ? "撃破。根拠でこう解く" : "反撃。根拠からこう直す");
    const receipt = document.createElement("p");
    receipt.className = "answer-save-receipt";
    receipt.textContent = lastSuccessfulSaveAt
      ? "解答・進捗をこの端末へ自動保存済み"
      : "解答・進捗はこの端末へ自動保存されます";
    elements.feedbackTitle.insertAdjacentElement("afterend", receipt);
    const ruleCard = RULE_CARDS[question.ruleIds?.[0]];
    if (ruleCard && !answered.mock) {
      answerGrid.hidden = true;
      elements.explainText.hidden = true;
      elements.feedbackBox.querySelectorAll(".verdict-board, .memory-rule, .mistake-recall, .mistake-capture")
        .forEach((node) => node.remove());
      renderRuleFeedback(question, ruleCard);
      elements.nextButton.textContent = nextActionLabel();
      return;
    }
    elements.correctAnswer.textContent = `${question.answer + 1}. ${question.choices[question.answer]}`;
    elements.trapText.textContent = question.trap || "正解肢だけでなく、他の肢を切れる理由まで確認する。";
    renderBookReference(question);
    elements.explainText.textContent = question.explain;
    renderChoiceExplanations(question);
    renderReasoningPath(question);
    renderPriorMistakeRecall(question);
    renderMistakeCapture(question);
    renderMemoryRule(question);
    elements.explainText.after(...reasoningTransferElements(question));
    renderAdaptiveFeedback(question);
    renderChatgptHelp(elements.feedbackBox, question, answered, { anchor: elements.feedbackTitle });
    elements.nextButton.textContent = nextActionLabel();
  }

  function renderChoiceExplanations(question, destination) {
    elements.feedbackBox.querySelectorAll(".cut-list, .verdict-board").forEach((node) => node.remove());
    const facts = choiceCutFacts(question);
    if (!facts.length) {
      return;
    }

    const wrapper = document.createElement("section");
    wrapper.className = "verdict-board";
    wrapper.setAttribute("aria-label", "全肢の正誤と理由");

    const head = document.createElement("div");
    head.className = "verdict-head";
    const title = document.createElement("strong");
    title.textContent = "全肢判定";
    const score = document.createElement("span");
    const trueCount = facts.filter((fact) => fact.truth).length;
    score.textContent = `○ ${trueCount} / × ${facts.length - trueCount}`;
    head.append(title, score);

    const grid = document.createElement("div");
    grid.className = "verdict-grid";
    facts.forEach((fact) => {
      const sourceLabel = choiceSourceLabel(question, fact.index);
      const item = document.createElement("article");
      item.className = `verdict-item ${fact.truth ? "is-true" : "is-false"}`;
      item.setAttribute("aria-label", `${sourceLabel} ${fact.truth ? "正しい" : "誤り"} ${fact.statement} 理由 ${fact.reason}`);

      const label = document.createElement("span");
      label.className = "verdict-label";
      label.textContent = sourceLabel;
      const mark = document.createElement("strong");
      mark.className = "verdict-mark";
      mark.textContent = fact.truth ? "○" : "×";
      const copy = document.createElement("div");
      copy.className = "verdict-copy";
      const statement = document.createElement("p");
      statement.className = "verdict-statement";
      statement.textContent = fact.statement;
      const reason = document.createElement("p");
      reason.className = "verdict-reason";
      reason.textContent = `理由: ${fact.reason}`;
      copy.append(statement, reason);
      item.append(label, mark, copy);
      grid.append(item);
    });

    wrapper.append(head, grid);
    if (destination) destination.append(wrapper);
    else elements.feedbackBox.insertBefore(wrapper, elements.feedbackBox.querySelector(".answer-grid") || elements.explainText);
  }

  function ruleDetails(label, className, open = false) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = label;
    details.className = className;
    details.open = open;
    details.append(summary);
    return details;
  }

  function ruleText(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function ruleSources(sources, legalBaseline, verifiedAt) {
    const details = ruleDetails("公式根拠・確認日", "rule-sources");
    const list = document.createElement("ul");
    for (const source of sources) {
      const link = ruleText("a", `${source.label}｜${source.locator}`, "official-source-link");
      link.href = source.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const item = document.createElement("li");
      item.append(link);
      list.append(item);
    }
    details.append(ruleText("p", `法令基準日 ${legalBaseline}／確認日 ${verifiedAt}`), list);
    return details;
  }

  function renderRuleFeedback(question, card) {
    const panel = document.createElement("section");
    panel.className = "rule-feedback";
    panel.dataset.ruleId = card.id;
    const answered = state.answered;
    const conclusion = ruleText("p", question.application, "rule-conclusion");
    conclusion.prepend(ruleText("strong", "結論と理由"));
    panel.append(
      ruleText("p", `正解 ${question.answer + 1}. ${question.choices[question.answer]}`, "rule-answer"),
      conclusion,
      ruleText("p", `What｜${card.what.text}`, "rule-what")
    );
    if (!answered.correct) {
      const chosen = choiceCutFacts(question).find((item) => item.index === answered.selected);
      if (chosen) {
        const trap = ruleText("p", `${choiceSourceLabel(question, chosen.index)}. ${chosen.reason}`, "rule-chosen-trap");
        trap.prepend(ruleText("strong", "選んだ肢の落とし穴"));
        panel.append(trap);
      }
    }

    const how = ruleDetails("こう解く", "rule-how", !answered.correct);
    const steps = document.createElement("ol");
    steps.append(...card.decisionSteps.map((step) => ruleText("li", step.text)));
    how.append(steps, ruleText("p", `条件が変わると？ ${card.reversalConditions[question.ruleReversalIndex].text}`));
    panel.append(how);
    const practice = document.createElement("section");
    practice.className = "rule-transfer-practice";
    practice.setAttribute("aria-label", "条件を変えた類題");
    renderRuleTransferPractice(practice, card);
    panel.append(practice);

    const cardView = ruleDetails("覚えるルール・比較表", "rule-card-view");
    const rows = document.createElement("dl");
    for (const [label, facts] of [
      ["要件", card.requirements], ["効果", card.effects], ["数字", card.numbers],
      ["例外", card.exceptions], ["よくある落とし穴", card.trapPatterns]
    ]) {
      const row = document.createElement("div");
      row.append(ruleText("dt", label), ...facts.map((fact) => ruleText("dd", fact.text)));
      rows.append(row);
    }
    cardView.append(ruleText("h4", card.title), rows, ruleText("p", card.examYearNote, "rule-year-note"));
    const choices = ruleDetails("全選択肢の解説", "rule-all-choices");
    renderChoiceExplanations(question, choices);
    panel.append(cardView, choices, ruleSources(Object.values(card.sources), card.legalBaseline, card.verifiedAt));
    if (card.id === "stamp-tax") panel.append(ruleText("p", "印紙税の軽減措置は2027年度に要確認", "rule-year-note"));
    const help = ruleDetails("ChatGPTに相談", "rule-help");
    renderChatgptHelp(help, question, answered);
    if (help.querySelector(".chatgpt-help")) panel.append(help);
    elements.feedbackBox.insertBefore(panel, elements.nextButton);
    if (!answered.correct) {
      renderPriorMistakeRecall(question);
      renderMistakeCapture(question);
      const notes = ruleDetails("ミスを記録", "rule-mistake-notes");
      notes.append(...elements.feedbackBox.querySelectorAll(".mistake-recall, .mistake-capture"));
      panel.append(notes);
    }
  }

  function renderRuleTransferPractice(host, card, focus = "") {
    const questions = RULE_TRANSFERS.filter((question) => question.ruleId === card.id);
    if (!questions.length) {
      host.replaceChildren(ruleText("p", "類題を読み込めませんでした。再読み込みで再試行できます。"));
      return;
    }
    const firstAnswers = state.ruleTransferFirstAnswers;
    const active = questions.find((question) => question.id === state.answered.ruleTransferId);
    const result = active && firstAnswers[active.id];
    const next = questions.find((question) => !firstAnswers[question.id]);
    host.replaceChildren();
    if (active) {
      host.dataset.questionId = active.id;
      const heading = ruleText("h4", `${card.title}の類題`);
      heading.tabIndex = -1;
      host.append(heading, ruleText("p", active.text));
      if (result) {
        const correct = result.selected === active.answer;
        const verdict = ruleText("p", `${correct ? "正解" : "不正解"}。正解は ${active.answer + 1}、選んだ肢は ${result.selected + 1}。`, "rule-transfer-verdict");
        verdict.tabIndex = -1;
        const details = ruleDetails("全選択肢の解説", "rule-transfer-reasons", true);
        const list = document.createElement("ol");
        active.choices.forEach((choice, index) => {
          const item = document.createElement("li");
          item.append(ruleText("strong", `${index === active.answer ? "○" : "×"} ${choice}`), ruleText("p", active.choiceExplanations[index]));
          list.append(item);
        });
        details.append(list);
        host.append(verdict, ruleText("p", `変えた条件｜${active.changedFact}`), details,
          ruleSources(active.sources, active.legalBaseline, active.verifiedAt));
      } else {
        const choices = document.createElement("div");
        choices.className = "rule-transfer-choices";
        active.choices.forEach((choice, index) => {
          const button = ruleText("button", `${index + 1}. ${choice}`);
          button.type = "button";
          button.addEventListener("click", () => commitRuleTransfer(host, card, active.id, index));
          choices.append(button);
        });
        host.append(choices);
      }
    }

    if (next && (!active || result)) {
      const button = ruleText("button", "条件を変えてもう1問", "rule-transfer-start");
      button.type = "button";
      button.addEventListener("click", () => commitRuleTransfer(host, card, next.id));
      host.append(button);
    } else if (!next) {
      host.append(ruleText("p", `この論点の類題 ${questions.length}問を解答済み`));
    }
    const repeats = card.questionIds.map((id) => state.questionStats[id]);
    const total = (field) => repeats.reduce((sum, stats) => sum + (Number(stats?.[field]) || 0), 0);
    const transferTotal = questions.filter((question) => firstAnswers[question.id]).length;
    const transferCorrect = questions.filter((question) => firstAnswers[question.id]?.selected === question.answer).length;
    const rate = (correct, attempts) => attempts ? `${Math.round(100 * correct / attempts)}%（${correct}/${attempts}）` : "—（0問）";
    const stats = ruleText("p", `同一問題正答率 ${rate(total("ruleRepeatCorrect"), total("ruleRepeatAttempts"))} ／ 初見類題正答率 ${rate(transferCorrect, transferTotal)}`, "rule-transfer-stats");
    stats.setAttribute("aria-live", "polite");
    host.append(stats);
    if (focus) host.querySelector(focus)?.focus();
  }

  function commitRuleTransfer(host, card, id, selected) {
    const previousState = cloneStateForSync(state);
    const answering = selected !== undefined;
    if (!state.answered || state.answered.mock) return;
    if (answering) {
      if (state.answered.ruleTransferId !== id || state.ruleTransferFirstAnswers[id]) return;
      state.ruleTransferFirstAnswers[id] = { selected, firstAnsweredAt: new Date().toISOString() };
    } else {
      state.answered.ruleTransferId = id;
    }
    if (!saveState()) {
      state = previousState;
      host.querySelector(".rule-transfer-error")?.remove();
      const error = ruleText("p", "保存できませんでした。もう一度お試しください。", "rule-transfer-error");
      error.setAttribute("role", "alert");
      host.append(error);
      return;
    }
    renderRuleTransferPractice(host, card, answering ? ".rule-transfer-verdict" : "h4");
  }

  function removeReasoningPath() {
    elements.feedbackBox.querySelector(".reasoning-path")?.remove();
    elements.explainText.hidden = false;
  }

  function reasoningApplicationText(question, facts) {
    if (question.format === "個数問題") {
      const trueLabels = facts
        .filter((fact) => fact.truth)
        .map((fact) => choiceSourceLabel(question, fact.index));
      const countText = question.choices[question.answer] || `${trueLabels.length}個`;
      return `各記述を独立に判定すると、○は${trueLabels.join("・")}の${trueLabels.length}個。したがって答えは「${countText}」。`;
    }

    const correct = facts.find((fact) => fact.index === question.answer);
    const selected = facts.find((fact) => fact.index === state.answered?.selected);
    if (!correct) return "正解肢の理由を全肢判定で確認する。";
    const correctText = `正解肢${choiceSourceLabel(question, correct.index)}: ${correct.reason}`;
    if (!selected || selected.index === correct.index) return correctText;
    return `選んだ肢${choiceSourceLabel(question, selected.index)}: ${selected.reason} ${correctText}`;
  }

  function renderReasoningPath(question) {
    const facts = choiceCutFacts(question);
    if (!facts.length || !state.answered || state.answered.mock) return;

    const wrapper = document.createElement("section");
    wrapper.className = "reasoning-path";
    wrapper.setAttribute("aria-label", "この問題の解き方と根拠");

    const heading = document.createElement("div");
    heading.className = "reasoning-path-head";
    const title = document.createElement("strong");
    title.textContent = "こう解く";
    const subtitle = document.createElement("span");
    subtitle.textContent = "見る条件 → 使う根拠 → 当てはめ";
    heading.append(title, subtitle);

    const list = document.createElement("ol");
    list.className = "reasoning-steps";
    [
      {
        label: "見る条件",
        text: question.memoryCue || question.trap || String(question.text || "").split("\n")[0]
      },
      { label: "使う根拠", text: question.explain },
      { label: "この問題への当てはめ", text: reasoningApplicationText(question, facts) }
    ].forEach((step, index) => {
      const item = document.createElement("li");
      const marker = document.createElement("span");
      marker.textContent = String(index + 1);
      const copy = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = step.label;
      const text = document.createElement("p");
      text.textContent = step.text;
      copy.append(label, text);
      item.append(marker, copy);
      list.append(item);
    });

    wrapper.append(heading, list);
    const verdict = elements.feedbackBox.querySelector(".verdict-board");
    elements.feedbackBox.insertBefore(wrapper, verdict || elements.feedbackBox.firstChild);
    elements.explainText.hidden = true;
  }

  function renderPriorMistakeRecall(question) {
    elements.feedbackBox.querySelector(".mistake-recall")?.remove();
    const currentStats = statsFor(question.id);
    const priorStats = Object.prototype.hasOwnProperty.call(state.answered || {}, "priorMistake")
      ? (state.answered.priorMistake || {})
      : currentStats;
    const priorItems = priorStats.items || priorStats.lastMistakeItems;
    const priorMistakes = Array.isArray(priorItems)
      ? priorItems.map((index) => choiceSourceLabel(question, index))
      : [];
    const priorUnknown = Boolean(priorStats.unknown ?? priorStats.lastMistakeUnknown);
    const priorCause = priorStats.cause ?? priorStats.lastMistakeCause;
    const priorNote = priorStats.note ?? priorStats.lastMistakeNote;
    if (!priorMistakes.length && !priorUnknown && !priorNote) return;
    const recall = document.createElement("div");
    recall.className = "mistake-recall";
    const targetText = priorUnknown
      ? "原因不明"
      : (priorMistakes.length ? `${priorMistakes.join("・")}を誤認` : "メモあり");
    const causeText = mistakeCauseLabel(priorCause);
    const title = document.createElement("strong");
    title.textContent = "前回のミス";
    const copy = document.createElement("p");
    copy.textContent = [targetText, causeText, priorNote].filter(Boolean).join(" / ");
    recall.append(title, copy);
    const verdict = elements.feedbackBox.querySelector(".verdict-board");
    if (verdict) verdict.insertAdjacentElement("afterend", recall);
    else elements.feedbackBox.insertBefore(recall, elements.feedbackBox.querySelector(".answer-grid"));
  }

  function removeMistakeCapture() {
    elements.feedbackBox.querySelector(".mistake-capture")?.remove();
  }

  function renderMemoryRule(question) {
    elements.feedbackBox.querySelector(".memory-rule")?.remove();
    if (!question.memoryRule) return;
    const stats = statsFor(question.id);
    const wrapper = document.createElement("section");
    wrapper.className = "memory-rule";
    const label = document.createElement("span");
    label.textContent = (stats.wrong || 0) >= 2 ? "再発弱点を修正" : "記憶を修正";
    const cue = document.createElement("strong");
    cue.textContent = question.memoryCue || question.trap || "次回の判断軸";
    const rule = document.createElement("p");
    rule.textContent = question.memoryRule;
    wrapper.append(label, cue, rule);
    const anchor = elements.feedbackBox.querySelector(".mistake-capture")
      || elements.feedbackBox.querySelector(".mistake-recall")
      || elements.feedbackBox.querySelector(".verdict-board");
    if (anchor) anchor.insertAdjacentElement("afterend", wrapper);
    else elements.feedbackBox.insertBefore(wrapper, elements.feedbackBox.querySelector(".answer-grid"));
  }

  function renderMistakeCapture(question) {
    removeMistakeCapture();
    const answered = state.answered;
    if (!answered || answered.correct !== false) return;

    answered.mistakeItems = Array.isArray(answered.mistakeItems) ? answered.mistakeItems : [];
    answered.mistakeUnknown = Boolean(answered.mistakeUnknown);
    answered.mistakeNote = String(answered.mistakeNote || "");
    answered.mistakeCause = MISTAKE_CAUSE_IDS.has(answered.mistakeCause) ? answered.mistakeCause : "";
    const selected = new Set(answered.mistakeItems);
    const wrapper = document.createElement("section");
    wrapper.className = "mistake-capture";
    wrapper.classList.toggle("is-complete", mistakeRecorded(answered));
    wrapper.setAttribute("aria-label", "今回のミス記録");

    const head = document.createElement("div");
    head.className = "mistake-capture-head";
    const title = document.createElement("strong");
    title.textContent = "ミス原因を残す（任意）";
    const status = document.createElement("span");
    status.className = "mistake-save-status";
    status.textContent = mistakeRecorded(answered) ? "自動保存済み" : "任意・未記録でも次へ進める";
    head.append(title, status);

    const lead = document.createElement("p");
    lead.className = "mistake-capture-lead";
    lead.textContent = "残したいときだけ、誤認した肢と原因を選ぶ。書かなくても解説を読んで次へ進める。";

    const targets = document.createElement("div");
    targets.className = "mistake-targets";
    choiceCutFacts(question).forEach((fact) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mistake-target-button";
      button.classList.toggle("is-selected", selected.has(fact.index));
      button.setAttribute("aria-pressed", String(selected.has(fact.index)));
      button.innerHTML = `<strong>${choiceSourceLabel(question, fact.index)}</strong><span>誤認</span>`;
      button.addEventListener("click", () => toggleMistakeItem(fact.index));
      targets.append(button);
    });
    const unknownButton = document.createElement("button");
    unknownButton.type = "button";
    unknownButton.className = "mistake-target-button is-unknown";
    unknownButton.classList.toggle("is-selected", answered.mistakeUnknown);
    unknownButton.setAttribute("aria-pressed", String(answered.mistakeUnknown));
    unknownButton.innerHTML = "<strong>?</strong><span>原因不明</span>";
    unknownButton.addEventListener("click", toggleMistakeUnknown);
    targets.append(unknownButton);

    const causeField = document.createElement("fieldset");
    causeField.className = "mistake-cause-field";
    const causeLegend = document.createElement("legend");
    causeLegend.textContent = "原因タグ（任意）";
    const causeButtons = document.createElement("div");
    causeButtons.className = "mistake-causes";
    MISTAKE_CAUSES.forEach((cause) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mistake-cause-button";
      button.classList.toggle("is-selected", answered.mistakeCause === cause.id);
      button.setAttribute("aria-pressed", String(answered.mistakeCause === cause.id));
      button.textContent = cause.label;
      button.addEventListener("click", () => setMistakeCause(cause.id));
      causeButtons.append(button);
    });
    causeField.append(causeLegend, causeButtons);

    const noteLabel = document.createElement("label");
    noteLabel.className = "mistake-note-label";
    const noteTitle = document.createElement("span");
    noteTitle.textContent = "一言メモ（任意）";
    const textarea = document.createElement("textarea");
    textarea.className = "mistake-note-input";
    textarea.maxLength = 160;
    textarea.rows = 2;
    textarea.placeholder = "例：免許換えだと思ったが、同一県内なので変更届";
    textarea.value = answered.mistakeNote;
    textarea.addEventListener("input", (event) => updateMistakeNote(event.target.value));
    noteLabel.append(noteTitle, textarea);

    wrapper.append(head, lead, targets, causeField, noteLabel);
    const verdictBoard = elements.feedbackBox.querySelector(".verdict-board");
    if (verdictBoard) {
      verdictBoard.insertAdjacentElement("afterend", wrapper);
    } else {
      elements.feedbackBox.insertBefore(wrapper, elements.feedbackBox.querySelector(".answer-grid"));
    }
  }

  function syncMistakeStats() {
    const answered = state.answered;
    if (!answered || answered.correct !== false) return;
    const stats = statsFor(answered.id);
    state.questionStats[answered.id] = {
      ...stats,
      lastMistakeItems: [...(answered.mistakeItems || [])],
      lastMistakeUnknown: Boolean(answered.mistakeUnknown),
      lastMistakeCause: answered.mistakeCause || "",
      lastMistakeNote: String(answered.mistakeNote || "").trim(),
      lastMistakeAt: new Date().toISOString()
    };
  }

  function mistakeLogPayload() {
    const question = currentQuestion();
    const answered = state.answered;
    const facts = choiceCutFacts(question);
    return {
      id: question.id,
      tag: question.tag,
      items: (answered.mistakeItems || []).map((index) => ({
        index,
        label: choiceSourceLabel(question, index),
        truth: facts[index]?.truth,
        statement: facts[index]?.statement || "",
        reason: facts[index]?.reason || ""
      })),
      unknown: Boolean(answered.mistakeUnknown),
      cause: answered.mistakeCause || "",
      causeLabel: mistakeCauseLabel(answered.mistakeCause),
      note: String(answered.mistakeNote || "").trim(),
      runMode: state.runMode
    };
  }

  function logMistakeDetail() {
    if (!state.answered || state.answered.correct !== false || !mistakeRecorded()) return;
    logStudyEvent("mistake-detail", mistakeLogPayload());
  }

  function grantMistakeAnalysisReward() {
    const answered = state.answered;
    if (!answered || answered.correct !== false || answered.analysisRewardGranted || !mistakeRecorded()) return false;
    const claimDate = todayKey();
    const claimedIds = new Set(state.analysisRewardClaims[claimDate] || []);
    if (claimedIds.has(answered.id)) {
      answered.analysisRewardGranted = true;
      answered.analysisRewardRepeated = true;
      return false;
    }
    const before = cloneStateForSync(state);
    const previousProgression = progressionForXp(state.totalXp);
    const analysisXp = REWARD_SYSTEM.BATTLE_REWARDS.analysis.xp;
    state.totalXp += analysisXp;
    answered.xpReward = (answered.xpReward || 0) + analysisXp;
    answered.rewardBreakdown = [...(answered.rewardBreakdown || []), { label: "分析完了", xp: analysisXp, crystals: 0 }];
    answered.analysisRewardGranted = true;
    state.analysisRewardClaims[claimDate] = [...claimedIds, answered.id];
    const nextProgression = progressionForXp(state.totalXp);
    if (nextProgression.level > previousProgression.level) {
      answered.levelUp = true;
      answered.newLevel = nextProgression.level;
      const rankBonus = rankBonusForLevels(previousProgression.level, nextProgression.level);
      if (rankBonus) {
        state.crystals += rankBonus;
        answered.reward += rankBonus;
        answered.rewardBreakdown.push({ label: "称号昇格", xp: 0, crystals: rankBonus });
      }
    }
    const credited = saveEarnedXp(analysisXp);
    if (credited === null) {
      state = before;
      return null;
    }
    if (!credited) return false;
    FEEL?.addXp(credited, nextProgression, claimDate, nextProgression.level > previousProgression.level);
    logStudyEvent("analysis-reward", {
      id: answered.id,
      xp: analysisXp,
      totalXp: state.totalXp,
      level: nextProgression.level
    });
    render();
    return true;
  }

  function saveMistakeSelection() {
    const notes = ".rule-mistake-notes";
    const open = elements.feedbackBox.querySelector(notes)?.open;
    const buttons = ".mistake-capture button";
    const index = [...elements.feedbackBox.querySelectorAll(buttons)].indexOf(document.activeElement);
    const id = state.answered.id;
    syncMistakeStats();
    saveState();
    render();
    if (state.answered?.id !== id) return;
    const details = elements.feedbackBox.querySelector(notes);
    if (open && details) details.open = true;
    elements.feedbackBox.querySelectorAll(buttons)[index]?.focus({ preventScroll: true });
  }

  function toggleMistakeItem(index) {
    if (!state.answered || state.answered.correct !== false) return;
    const selected = new Set(state.answered.mistakeItems || []);
    if (selected.has(index)) selected.delete(index);
    else selected.add(index);
    state.answered.mistakeItems = [...selected].sort((left, right) => left - right);
    state.answered.mistakeUnknown = false;
    saveMistakeSelection();
  }

  function toggleMistakeUnknown() {
    if (!state.answered || state.answered.correct !== false) return;
    state.answered.mistakeUnknown = !state.answered.mistakeUnknown;
    if (state.answered.mistakeUnknown) state.answered.mistakeItems = [];
    saveMistakeSelection();
  }

  function setMistakeCause(causeId) {
    if (!state.answered || state.answered.correct !== false || !MISTAKE_CAUSE_IDS.has(causeId)) return;
    state.answered.mistakeCause = causeId;
    saveMistakeSelection();
  }

  function updateMistakeNote(value) {
    if (!state.answered || state.answered.correct !== false) return;
    state.answered.mistakeNote = String(value || "").slice(0, 160);
    syncMistakeStats();
    saveState();
    const status = elements.feedbackBox.querySelector(".mistake-save-status");
    if (status) status.textContent = mistakeRecorded() ? "自動保存済み" : "任意・未記録でも次へ進める";
    elements.dockNextLabel.textContent = nextActionLabel();
    elements.dockTargetText.textContent = nextTargetId()
      ? `次 ${questionPositionText(nextTargetId())} ・ ${QUESTIONS[nextTargetId()].tag}`
      : "次の進行先を確認";
  }

  function removeConfidenceCheck() {
    const existing = elements.feedbackBox.querySelector(".confidence-check");
    if (existing) {
      existing.remove();
    }
  }

  function removeAdaptiveFeedback() {
    const existing = elements.feedbackBox.querySelector(".adaptive-note");
    if (existing) {
      existing.remove();
    }
  }

  function renderAdaptiveFeedback(question) {
    removeAdaptiveFeedback();
    const note = document.createElement("section");
    note.className = "adaptive-note";
    const displayScope = activeDisplayScopeConfig();

    const title = document.createElement("strong");
    title.textContent = isFirstPassMode()
      ? `${displayScope.shortLabel}の追加演習`
      : `${displayScope.shortLabel}の合格ロード`;

    const text = document.createElement("p");
    if (isFirstPassMode()) {
      const remaining = remainingFirstPassCount();
      text.textContent = remaining > 0
        ? `誤答・迷いは弱点に記録し、${studyScopeConfig().shortLabel}の未接触へ進む。残り${remaining}問。`
        : `${studyScopeConfig().shortLabel}は全問接触済み。翌日以降の定着確認へ戻る。`;
      note.append(title, text);
      elements.feedbackBox.insertBefore(note, elements.nextButton);
      return;
    }

    if (remainingFirstPassCount() > 0) {
      text.textContent = state.answered?.correct === false
        ? `${question.tag}を弱点に登録。今日の並びは変えず、翌日以降の固定10問で優先して再テストする。`
        : "この論点は接触済み。一度の正解では定着にせず、翌日以降にもう一度確認する。";
    } else if (state.answered?.correct === false) {
      text.textContent = `${question.tag}を弱点に登録。本日の固定10問は変えず、翌日以降の定着ロードで優先して再テストする。`;
    } else if (curriculumWeakIds().length > 0) {
      text.textContent = "本日の固定比率を保って次問へ進む。弱点は翌日以降の定着ロードで優先する。";
    } else {
      text.textContent = "本日の固定比率を保って次問へ進む。翌日以降は最終接触が古い問題から再テストする。";
    }

    note.append(title, text);
    elements.feedbackBox.insertBefore(note, elements.nextButton);
  }

  function renderStats() {
    if (isMockMode()) {
      if (elements.progressDataQualityNotice) {
        elements.progressDataQualityNotice.hidden = true;
        elements.progressDataQualityNotice.textContent = "";
      }
      const finalized = Boolean(state.mock.finalized);
      const mockScore = (state.mock.results || []).filter((result) => result.correct).length;
      if (elements.attemptLabel) elements.attemptLabel.textContent = "解答";
      if (elements.accuracyLabel) elements.accuracyLabel.textContent = finalized ? "得点" : "正答率";
      if (elements.streakLabel) elements.streakLabel.textContent = finalized ? "所要時間" : "残り時間";
      if (elements.markedLabel) elements.markedLabel.textContent = "要復習";
      elements.attemptCount.textContent = String(mockAnsweredCount());
      elements.accuracyText.textContent = finalized ? `${mockScore}/${mockQuestionIds().length}` : "採点後";
      elements.streakText.textContent = finalized ? formatElapsed(state.mock.elapsedMs) : mockTimeText();
      elements.markedText.textContent = String(weakIds().length);
      elements.chapterProgressText.textContent = `${state.mock.position + 1} / ${mockQuestionIds().length}問`;
      if (elements.studyTitle) elements.studyTitle.textContent = `宅建 ${mockFormShortLabel()}`;
      if (elements.todayLabel) elements.todayLabel.textContent = `本試験配分${mockQuestionIds().length}問・${examProfileDurationMinutes(state.mock.examProfile)}分`;
      if (elements.progressDrawerSummary) {
        elements.progressDrawerSummary.textContent =
          `模試 ${mockAnsweredCount()} / ${mockQuestionIds().length}・要復習${weakIds().length}`;
      }
      return;
    }
    if (elements.attemptLabel) elements.attemptLabel.textContent = "解答";
    if (elements.accuracyLabel) elements.accuracyLabel.textContent = "正答率";
    if (elements.streakLabel) elements.streakLabel.textContent = "連続正解";
    if (elements.markedLabel) elements.markedLabel.textContent = "要復習";
    const attempts = Math.max(state.attempts, Number(state.centralProgress?.answers) || 0);
    const correct = Math.max(state.correct, Number(state.centralProgress?.correct) || 0);
    const questionTotals = Object.values(state.questionStats || {}).reduce((totals, item) => ({
      attempts: totals.attempts + (Number(item?.attempts) || 0),
      correct: totals.correct + (Number(item?.correct) || 0)
    }), { attempts: 0, correct: 0 });
    const mixedCumulativeCounts = questionTotals.attempts > 0 &&
      (questionTotals.attempts !== attempts || questionTotals.correct !== correct);
    if (elements.progressDataQualityNotice) {
      elements.progressDataQualityNotice.hidden = !mixedCumulativeCounts;
      elements.progressDataQualityNotice.textContent = mixedCumulativeCounts
        ? "注意：累計と問題別記録の解答数・正解数が一致していません。正答率や合格判定には使わず、科目別の誤答・迷いと公式50問の記録を優先してください。"
        : "";
    }
    elements.attemptCount.textContent = String(attempts);
    elements.accuracyText.textContent = !mixedCumulativeCounts && attempts ? `${Math.round((correct / attempts) * 100)}%` : "-";
    elements.streakText.textContent = state.bestStreak ? `${state.streak}/${state.bestStreak}` : String(state.streak);
    elements.markedText.textContent = String(weakIds().length);
    elements.chapterProgressText.textContent =
      `定着${retainedCount()}/${CURRICULUM_ORDER.length}・接触${contactedCount()}`;
    if (elements.studyTitle) {
      elements.studyTitle.textContent = isFirstPassMode()
        ? `宅建 ${studyScopeConfig().shortLabel}追加`
        : `宅建 ${studyScopeConfig().shortLabel}`;
    }
    if (elements.todayLabel) {
      const progress = scopeProgress();
      elements.todayLabel.textContent = isFirstPassMode()
        ? firstPassRemainingText()
        : `定着${progress.retained}/${progress.total}・復習待ち${progress.due}`;
    }
    if (elements.progressDrawerSummary) {
      elements.progressDrawerSummary.textContent =
        `解答${attempts}・定着${retainedCount()} / ${CURRICULUM_ORDER.length}・弱点${weakIds().length}`;
    }
  }

  function renderQuestPanel() {
    if (!elements.dailyQuestTitle) return;
    if (elements.mockCaseButton) elements.mockCaseButton.textContent =
      pendingMock() && state.mock.formId === "case-form-2026-a" && !isMockMode() ? "事例実戦Aを再開" : "新・事例実戦A";
    state.daily = normalizeDailyState(state.daily);
    elements.questCard?.classList.toggle("is-mock", isMockMode());
    elements.questCard?.classList.toggle("is-first-pass", isFirstPassMode());
    [elements.mockCaseButton, elements.mockAButton, elements.mockBButton, elements.mockCButton].forEach((button) => {
      if (!button) return;
      button.disabled = false;
      button.title = "独自問題による演習です。本試験との難易度・得点の等価性は未校正です。";
      button.classList.remove("is-active");
    });
    if (isMockMode()) {
      const form = currentMockForm();
      const answered = mockAnsweredCount();
      const formIds = mockQuestionIds();
      const remaining = Math.max(0, formIds.length - answered);
      if (elements.questLabel) elements.questLabel.textContent = `${formIds.length}問確認模試`;
      elements.dailyQuestTitle.textContent = `${mockFormShortLabel(form)} ${state.mock.position + 1} / ${formIds.length}`;
      if (elements.dailyAnswerLabel) elements.dailyAnswerLabel.textContent = "解答";
      if (elements.dailyCorrectLabel) elements.dailyCorrectLabel.textContent = "未回答";
      if (elements.dailyWeakLabel) elements.dailyWeakLabel.textContent = "残り時間";
      elements.dailyAnswerText.textContent = `${answered}問`;
      elements.dailyCorrectText.textContent = `${remaining}問`;
      elements.dailyWeakText.textContent = mockTimeText();
      elements.dailyQuestFill.style.width = `${Math.round((answered / formIds.length) * 100)}%`;
      if (elements.dailyQuestSource) {
        elements.dailyQuestSource.textContent = `${formIds.length}問・${examProfileDurationMinutes(state.mock.examProfile)}分・正誤は終了後に採点`;
      }
      if (elements.questRewardRail) elements.questRewardRail.hidden = true;
      elements.dailyQuestButton.textContent = "模試を中断";
      elements.dailyQuestButton.disabled = false;
      elements.passQuestButton.disabled = true;
      elements.weakQuestButton.disabled = true;
      elements.sprintButton.disabled = true;
      const activeButton = {
        "case-form-2026-a": elements.mockCaseButton,
        "reiwa-form-a": elements.mockAButton,
        "reiwa-form-b": elements.mockBButton,
        "reiwa-form-c": elements.mockCButton
      }[form.id];
      activeButton?.classList.add("is-active");
      return;
    }
    elements.dailyQuestButton.disabled = false;
    elements.passQuestButton.disabled = false;
    elements.sprintButton.disabled = false;
    [elements.mockCaseButton, elements.mockAButton, elements.mockBButton, elements.mockCButton].forEach((button) => {
      if (!button) return;
      button.disabled = false;
      button.title = "独自問題による演習です。本試験との難易度・得点の等価性は未校正です。";
    });
    const target = state.daily.target || DAILY_TARGET;
    const fixedIds = dailyQuestIds();
    const fixedTarget = fixedIds.length || target;
    const fixedDone = dailyQuestDoneCount();
    const fixedClear = dailyQuestClearCount();
    const dailyProgressBase = fixedIds.length ? fixedDone : state.daily.answers;
    const dailyRemaining = Math.max(0, fixedTarget - dailyProgressBase);
    const firstPassDone = scopeContactedCount();
    const progressBase = isFirstPassMode()
      ? firstPassDone
      : dailyProgressBase;
    const progressTarget = isFirstPassMode() ? scopeNewIds().length : fixedTarget;
    const progress = Math.min(100, Math.round((progressBase / progressTarget) * 100));
    const firstPassRemaining = remainingFirstPassCount();
    renderQuestRewards(fixedClear, fixedIds.length > 0);
    if (isFirstPassMode()) {
      const chapter = currentChapterContactSummary();
      const paceText = firstPassPaceText();
      if (elements.questLabel) {
        elements.questLabel.textContent = `${studyScopeConfig().shortLabel}追加`;
      }
      elements.dailyQuestTitle.textContent = `${firstPassDone} / ${scopeNewIds().length}接触`;
      if (elements.dailyAnswerLabel) elements.dailyAnswerLabel.textContent = "接触";
      if (elements.dailyCorrectLabel) elements.dailyCorrectLabel.textContent = "残り";
      if (elements.dailyWeakLabel) elements.dailyWeakLabel.textContent = "要復習";
      elements.dailyAnswerText.textContent = `${firstPassDone}問`;
      elements.dailyCorrectText.textContent = `${firstPassRemaining}問`;
      elements.dailyWeakText.textContent = `${weakIds().length}件`;
      if (elements.dailyQuestSource) {
        elements.dailyQuestSource.textContent = chapter
          ? `${paceText} / ${chapter.label} ${chapter.contacted}/${chapter.total}`
          : `${paceText} / 復習割り込みなし`;
      }
      elements.dailyQuestButton.textContent = "日課";
    } else {
      const masteryMode = todayQuest.mode === "mastery";
      const unitMode = todayQuest.mode === "unit";
      if (elements.questLabel) {
        elements.questLabel.textContent = `${studyScopeConfig(todayQuest.scope).shortLabel}・${
          unitMode ? "読後" : masteryMode ? "定着" : "今日"
        }`;
      }
      elements.dailyQuestTitle.textContent = fixedIds.length
        ? `${unitMode ? "読後" : masteryMode ? "定着" : "新規＋復習"}${fixedTarget}問 ${Math.min(fixedDone, fixedTarget)}/${fixedTarget}`
        : `${Math.min(state.daily.answers, target)} / ${target}撃破`;
      if (elements.dailyAnswerLabel) elements.dailyAnswerLabel.textContent = "今日";
      if (elements.dailyCorrectLabel) elements.dailyCorrectLabel.textContent = "正解";
      if (elements.dailyWeakLabel) elements.dailyWeakLabel.textContent = "弱点";
      elements.dailyAnswerText.textContent = `${fixedIds.length ? fixedDone : state.daily.answers}問`;
      elements.dailyCorrectText.textContent = `${fixedIds.length ? fixedClear : state.daily.correct}問`;
      elements.dailyWeakText.textContent = `${state.daily.weakAdded}件`;
      elements.dailyQuestButton.textContent = fixedIds.length
        ? (dailyRemaining > 0
            ? `${unitMode ? "読後" : "固定"}残り${dailyRemaining}`
            : readySpacedRetry(fixedIds) ? "再挑戦" : unitMode ? "読後完了" : "本日完走")
        : (dailyRemaining > 0 ? `残り${dailyRemaining}問` : "追加10問");
      elements.dailyQuestButton.disabled = dailyQuestIsComplete();
    }
    elements.dailyQuestFill.style.width = `${progress}%`;
    if (elements.dailyQuestSource) {
      if (!isFirstPassMode()) {
        elements.dailyQuestSource.textContent = todayQuest.message;
      }
    }
    if (elements.passQuestButton) {
      elements.passQuestButton.textContent = isFirstPassMode()
        ? (firstPassRemaining > 0 ? "追加演習中" : "範囲接触済み")
        : (firstPassRemaining > 0 ? "範囲内を続ける" : "範囲接触済み");
      elements.passQuestButton.classList.toggle("is-active", isFirstPassMode());
      elements.passQuestButton.disabled = firstPassRemaining === 0 || isMockMode();
    }
    if (isFirstPassMode()) elements.dailyQuestButton.disabled = false;
    const reviewDue = spacedReviewIds().length;
    elements.weakQuestButton.textContent = reviewDue ? `期限の復習 ${reviewDue}問` : "弱点狩り";
    elements.weakQuestButton.disabled = !reviewDue && !weakTargets().length;
    if (elements.weakQuestButton.disabled && weakIds().length) elements.weakQuestButton.textContent = "別の問題を解いてから再挑戦";
    const weakSlot = state.questBookmarks.weak ? "weak" : "spaced";
    for (const [key, button] of [["daily", elements.dailyQuestButton], [weakSlot, elements.weakQuestButton], ["pass", elements.passQuestButton]]) {
      if (button && state.questBookmarks[key]) {
        button.textContent = REVIEW_LABELS[key] + "を再開";
        button.disabled = false;
      }
    }
  }

  function dailyQuestIsComplete() {
    const ids = dailyQuestIds();
    return Boolean(ids.length && dailyQuestDoneCount() >= ids.length && (state.daily.round || !readySpacedRetry(ids)));
  }

  function isDailyQuestPaused() {
    return !isFirstPassMode() &&
      !isChapterMode() &&
      !isMockMode() &&
      dailyQuestIsComplete() &&
      state.dailyFinishedDate === todayKey();
  }

  function foundationUnitPlanChapter(chapterId = state.daily?.planUnitId) {
    const id = String(chapterId || "");
    return TEXTBOOK_CHAPTERS.find((chapter) => chapter.id === id) || null;
  }

  function activeQuestCompletion() {
    const completion = state.questCompletion;
    if (!completion || completion.date !== todayKey()) return null;
    if (completion.kind === "unit" && !foundationUnitPlanChapter(completion.chapterId)) return null;
    return completion;
  }

  function finishDailyQuest() {
    if (!dailyQuestIsComplete() || isFirstPassMode() || isChapterMode()) return false;
    const previousState = cloneStateForSync(state);
    const unitChapter = state.daily?.planMode === "unit"
      ? foundationUnitPlanChapter()
      : null;
    state.dailyFinishedDate = todayKey();
    state.finished = true;
    state.questCompletion = {
      kind: unitChapter ? "unit" : "daily",
      date: todayKey(),
      chapterId: unitChapter?.id || ""
    };
    // 解き直しを別の復習で終えた場合も、日課の完了と報酬を一緒に保存する。
    const completion = claimQuestCompletion();
    const credited = saveEarnedXp(completion?.xp || 0);
    if (credited === null) {
      state = previousState;
      render();
      setTodayCommandStatus(
        "完了状態を保存できませんでした。進捗はこの画面に加算していません。保存管理を確認して再試行してください。",
        true
      );
      return false;
    }
    if (credited) {
      logQuestCompletion(completion);
      FEEL?.addXp(credited, progressionForXp(state.totalXp), todayKey(), false);
    }
    if (unitChapter) {
      showChapterFinished(unitChapter, { persist: false });
    } else {
      showDailyQuestFinished({ persist: false });
    }
    return true;
  }

  function questClaimsForToday() {
    const claims = state.questRewardClaims?.[todayKey()];
    return Array.isArray(claims) ? claims : [];
  }

  function claimQuestCompletion() {
    if (state.daily.origin || !dailyQuestIsComplete()) return false;
    const completion = REWARD_SYSTEM.QUEST_REWARDS.find((reward) => reward.id === "complete");
    if (
      !completion ||
      dailyQuestDoneCount() < completion.threshold ||
      questClaimsForToday().includes(completion.id)
    ) return false;

    const previousProgression = progressionForXp(state.totalXp);
    state.totalXp += completion.xp;
    state.crystals += completion.crystals;
    state.questRewardClaims[todayKey()] = [
      ...new Set([...questClaimsForToday(), completion.id])
    ];
    if (state.answered) {
      state.answered.xpReward = (state.answered.xpReward || 0) + completion.xp;
      state.answered.reward = (state.answered.reward || 0) + completion.crystals;
      state.answered.questRewards = [
        ...(state.answered.questRewards || []),
        completion
      ];
      state.answered.rewardBreakdown = [
        ...(state.answered.rewardBreakdown || []),
        { label: `戦果${completion.label}`, xp: completion.xp, crystals: completion.crystals }
      ];
    }
    const nextProgression = progressionForXp(state.totalXp);
    if (nextProgression.level > previousProgression.level) {
      const rankBonus = rankBonusForLevels(previousProgression.level, nextProgression.level);
      if (rankBonus) {
        state.crystals += rankBonus;
        if (state.answered) {
          state.answered.reward += rankBonus;
          state.answered.rewardBreakdown.push({ label: "称号昇格", xp: 0, crystals: rankBonus });
        }
      }
    }
    return completion;
  }

  function logQuestCompletion(completion) {
    logStudyEvent("daily-quest", {
      rewardClaim: completion.id,
      questDate: todayQuest.date,
      questId: todayQuest.questId || "",
      contacts: dailyQuestDoneCount(),
      correct: dailyQuestClearCount(),
      xp: completion.xp,
      crystals: completion.crystals
    });
  }

  function grantQuestCompletionIfEarned() {
    if (state.daily.origin || !dailyQuestIsComplete() || questClaimsForToday().includes("complete")) return false;
    const previous = cloneStateForSync(state);
    const completion = claimQuestCompletion();
    if (!completion) return false;
    const credited = saveEarnedXp(completion.xp);
    if (credited === null) {
      state = previous;
      return false;
    }
    if (!credited) return false;
    logQuestCompletion(completion);
    FEEL?.addXp(credited, progressionForXp(state.totalXp), todayKey(), false);
    render();
    return true;
  }

  function renderQuestRewards(done, hasFixedQuest) {
    if (!elements.questRewardRail || !elements.questRewardTrack || !elements.questRewardNext) return;
    const hidden = isFirstPassMode() || isMockMode() || todayQuest.mode === "unit" || !hasFixedQuest;
    elements.questRewardRail.hidden = hidden;
    if (hidden) return;

    const claimed = new Set(questClaimsForToday());
    const steps = REWARD_SYSTEM.QUEST_REWARDS;
    const next = steps.find((step) => !claimed.has(step.id));
    elements.questRewardTrack.replaceChildren();
    steps.forEach((step) => {
      const node = document.createElement("span");
      const isClaimed = claimed.has(step.id);
      node.className = "quest-reward-step";
      node.classList.toggle("is-claimed", isClaimed);
      const progress = step.metric === "contacts" ? dailyQuestDoneCount() : done;
      node.classList.toggle("is-ready", !isClaimed && progress >= step.threshold);
      node.innerHTML = `<b>${step.threshold}</b><small>${step.label}</small>`;
      node.title = `${step.label}: EXP +${step.xp} / 知識C +${step.crystals}`;
      elements.questRewardTrack.append(node);
    });
    elements.questRewardNext.textContent = next
      ? `${next.metric === "contacts" ? "接触" : "正解"}あと${Math.max(0, next.threshold - (next.metric === "contacts" ? dailyQuestDoneCount() : done))}問：${next.label} +${next.xp}EXP${next.crystals ? ` / +${next.crystals}C` : ""}`
      : "本日報酬 COMPLETE";
  }

  function sprintRemainingMs() {
    const deadline = Date.parse(state.sprint?.endsAt || "");
    if (!Number.isFinite(deadline)) return 0;
    return Math.max(0, deadline - Date.now());
  }

  function formatTimer(ms) {
    const totalSeconds = Math.ceil(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function renderSprint() {
    if (!elements.sprintTimer) return;
    state.sprint = normalizeSprintState(state.sprint);
    const remaining = sprintRemainingMs();
    const running = remaining > 0;
    elements.sprintTimer.textContent = running ? formatTimer(remaining) : `${SPRINT_MINUTES}:00`;
    elements.sprintStatus.textContent = running ? "集中中" : `累計完走${state.sprint.completed}回`;
    elements.sprintButton.textContent = running ? "停止" : "25分開始";
    elements.sprintButton.classList.toggle("is-running", running);
  }

  function renderThemeControls(question) {
    if (!elements.chapterSelect || !elements.weakButton) return;

    const activeChapter = question.chapter?.chapterIndex ?? 0;
    elements.chapterSelect.replaceChildren();
    STUDY_GROUPS.forEach((group) => {
      const optionGroup = document.createElement("optgroup");
      optionGroup.label = group.label;
      group.entries.forEach(({ chapter, chapterIndex }) => {
        const snapshot = unitLearningSnapshot(chapter);
        const option = document.createElement("option");
        option.value = String(chapterIndex);
        const pageLabel = chapter.textbookPart ? `（p.${chapter.page}〜）` : "";
        option.textContent =
          `${chapter.topicLabel || chapter.label}${pageLabel} ` +
          `読後${snapshot.baseContacted}/${snapshot.baseIds.length}・任意実践${snapshot.practicalGrounded}/${snapshot.practicalItems.length}`;
        option.selected = chapterIndex === activeChapter;
        optionGroup.append(option);
      });
      elements.chapterSelect.append(optionGroup);
    });
    const legacyGroup = document.createElement("optgroup");
    legacyGroup.label = "旧問題アーカイブ（現行の定着判定外）";
    LEGACY_CHAPTER_ENTRIES.forEach(({ chapter, chapterIndex }) => {
      const progress = legacyProgress(chapter.ids);
      const option = document.createElement("option");
      option.value = String(chapterIndex);
      option.textContent =
        `${chapter.label.replace(/^旧・業法 \/\s*/, "")} 解答済${progress.contacted}/${progress.total}`;
      option.selected = chapterIndex === activeChapter;
      legacyGroup.append(option);
    });
    elements.chapterSelect.append(legacyGroup);

    const targets = weakIds();
    elements.weakButton.textContent = `弱点 ${targets.length}`;
    elements.weakButton.disabled = isMockMode() || (!spacedReviewIds().length && !weakTargets().length);
    elements.chapterSelect.disabled = isMockMode();
    if (elements.studyScopeSelect) {
      elements.studyScopeSelect.value = state.studyScope;
      elements.studyScopeSelect.disabled = isMockMode();
    }
    if (elements.themeDrawerSummary) {
      const displayScope = activeDisplayScopeConfig();
      elements.themeDrawerSummary.textContent =
        `${displayScope.shortLabel}・${question.chapter?.topicLabel || question.chapter?.label || "現在のテーマ"}`;
    }
  }

  function renderAdaptiveCoach(question) {
    if (!elements.coachTitle || !elements.coachText) return;

    if (isMockMode()) {
      elements.coachTitle.textContent = `${mockFormShortLabel()}・演習目標${MOCK_SAFE_TARGET}点`;
      elements.coachText.textContent =
        `${mockQuestionIds().length}問を${examProfileDurationMinutes(state.mock.examProfile)}分で解く。途中の正誤・解説は隠す。既習問題の定着確認なので、初見実力は公式過去問で別に測る。`;
      return;
    }

    const scopeState = scopeProgress();
    const targetRetained = Math.ceil(scopeState.total * scopeState.scope.targetRate);
    if (isFirstPassMode()) {
      elements.coachTitle.textContent =
        `${scopeState.scope.shortLabel}の追加演習 ${scopeState.contacted}/${scopeState.total}接触`;
      elements.coachText.textContent = remainingFirstPassCount() > 0
        ? `日課後の任意演習。未接触は残り${remainingFirstPassCount()}問。誤答は翌日以降の固定10問へ戻す。`
        : "この範囲は全問接触済み。今日は終了し、翌日以降の定着確認へ戻る。";
      return;
    }

    const activeChapter = chapterModeChapter();
    const selectedChapterIsActive = activeChapter?.id === question.chapter?.id;
    if (
      question.chapter?.textbookPart &&
      (
        selectedChapterIsActive ||
        (
          selectedTextbookChapterId === question.chapter.id &&
          state.studyScope === studyScopeIdForChapter(question.chapter)
        )
      )
    ) {
      const chapter = question.chapter;
      const snapshot = unitLearningSnapshot(chapter);
      elements.coachTitle.textContent =
        `${chapter.topicLabel}・本文p.${chapter.page}直後`;
      elements.coachText.textContent = snapshot.baseContacted < snapshot.baseIds.length
        ? `本文のこの単元を読み切り、読後問題を2〜4問ずつ解く。現在${snapshot.baseContacted}/${snapshot.baseIds.length}。正解でも勘・根拠なしは弱点へ残す。`
        : snapshot.baseRetained < snapshot.baseIds.length
          ? `読後問題は完了。次の未接触単元へ進む。翌日復習と別形式の実践4問は独立して残るため、基礎一周を止めない。`
          : "本文・読後問題・翌日復習を通過。この単元は定着済み。実践4問は必要なときだけ別メニューで使う。";
      return;
    }

    if (scopeState.contacted < scopeState.total) {
      elements.coachTitle.textContent =
        `${scopeState.scope.shortLabel} 接触${scopeState.contacted}/${scopeState.total}・定着${scopeState.retained}/${scopeState.total}`;
      elements.coachText.textContent =
        `期限の復習から出題し、復習が多い日は新問を減らす。一度の正解では定着に数えない。`;
      return;
    }

    if (scopeState.retained < targetRetained) {
      elements.coachTitle.textContent =
        `${scopeState.scope.shortLabel} 定着${scopeState.retained}/${targetRetained}目標`;
      elements.coachText.textContent =
        `全問接触済み。異なる2日で正答し、最新の誤答・迷いがない問題だけを定着扱いにする。あと${targetRetained - scopeState.retained}問で次段階の目安。`;
      return;
    }

    const latestMock = scopeState.scope.id === "all" ? latestMockAttempt() : null;
    const priority = latestMock ? mockPriorityRow(latestMock.sectionScores) : null;
    const weakCount = curriculumWeakIds().length;
    elements.coachTitle.textContent =
      `${scopeState.scope.shortLabel} 8割定着・弱点${weakCount}問`;
    if (!latestMock) {
      const nextText = scopeState.scope.id === "business"
        ? "学習段階を②第2分冊・権利関係へ切り替え、業法の復習を残す。"
        : scopeState.scope.id === "rights"
          ? "学習段階を③法令・税その他へ切り替え、業法と権利の復習を残す。"
        : scopeState.scope.id === "law-other"
          ? "学習段階を④全分野へ切り替え、本試験比率で混ぜる。"
          : "全100問接触後に50問確認模試へ進み、初見力はRETIO公式過去問で測る。";
      elements.coachText.textContent = nextText;
      return;
    }
    const form = mockFormById(latestMock.formId);
    const mockLabel = mockFormShortLabel(form);
    elements.coachText.textContent = priority
      ? `直近${mockLabel}は${latestMock.score}/50。最優先は${priority.label}${priority.correct}/${priority.total}（目標${priority.target}）。日課は本試験比率を保って弱点・古い問題から再テストする。`
      : `直近${mockLabel}は${latestMock.score}/50で分野別目標を達成。日課で弱点と最終接触が古い問題を回し、${STUDY_TARGETS.safe}点の再現性を確認する。`;
  }

  function renderChapters(activeId) {
    elements.chapterList.replaceChildren();
    elements.chapterList.classList.toggle(
      "is-selecting",
      Boolean(state.answered) && isChapterEnd() && state.index < ORDER.length - 1
    );

    const progressFor = (entries) => ({
      current: entries.filter(({ chapter }) =>
        chapter.ids.every(isContacted)
      ).length,
      total: entries.length
    });

    const createChapterRow = (chapter, chapterIndex, { legacy = false } = {}) => {
      const snapshot = legacy ? null : unitLearningSnapshot(chapter);
      const contacted = chapter.ids.filter(isContacted).length;
      const progressLabel = legacy ? "解答済" : "読後";
      const progressValue = legacy ? contacted : snapshot.baseContacted;
      const row = document.createElement("button");
      row.type = "button";
      row.className = "chapter-row";
      row.disabled = isMockMode();
      row.classList.toggle("is-active", chapter.ids.includes(activeId));
      row.classList.toggle(
        "is-done",
        legacy
          ? progressValue === chapter.ids.length
          : snapshot.baseContacted === snapshot.baseIds.length
      );
      if (!legacy) row.dataset.learningStage = snapshot.stage;
      row.setAttribute(
        "aria-label",
        `${chapter.label}を選択 ${progressLabel}${progressValue}/${chapter.ids.length}`
      );

      const dot = document.createElement("span");
      dot.className = "chapter-dot";
      dot.setAttribute("aria-hidden", "true");

      const label = document.createElement("span");
      label.className = "chapter-label";
      label.textContent = chapter.textbookPart
        ? `${chapter.topicLabel}（p.${chapter.page}〜）`
        : chapter.topicLabel || chapter.label.replace(/^旧・業法 \/\s*/, "");

      const score = document.createElement("span");
      score.className = "chapter-score";
      score.textContent = legacy
        ? `${progressLabel} ${progressValue}/${chapter.ids.length}`
        : `読後 ${snapshot.baseContacted}/${snapshot.baseIds.length}・` +
          `任意実践 ${snapshot.practicalGrounded}/${snapshot.practicalItems.length}`;

      row.append(dot, label, score);
      row.addEventListener("click", () => selectChapter(chapterIndex));
      return row;
    };

    STUDY_GROUPS.forEach((group) => {
      const progress = progressFor(group.entries);
      const groupElement = document.createElement("details");
      groupElement.className = "chapter-group";
      groupElement.dataset.group = group.id;
      groupElement.open = group.entries.some(({ chapter }) => chapter.ids.includes(activeId));

      const summary = document.createElement("summary");
      summary.className = "chapter-group-summary";
      const title = document.createElement("strong");
      title.textContent = group.label;
      const score = document.createElement("span");
      score.textContent = `単元 ${progress.current} / ${progress.total}`;
      summary.append(title, score);

      const list = document.createElement("div");
      list.className = "chapter-group-list";
      group.entries.forEach(({ chapter, chapterIndex }) => {
        list.append(createChapterRow(chapter, chapterIndex));
      });
      groupElement.append(summary, list);

      if (group.id === "business") {
        const optionalIds = LEGACY_CHAPTER_ENTRIES.flatMap(({ chapter }) => chapter.ids);
        const optionalProgress = legacyProgress(optionalIds);
        const optional = document.createElement("details");
        optional.className = "chapter-optional";
        optional.open = LEGACY_CHAPTER_ENTRIES.some(({ chapter }) => chapter.ids.includes(activeId));
        const optionalSummary = document.createElement("summary");
        const optionalTitle = document.createElement("strong");
        optionalTitle.textContent = "旧問題アーカイブ";
        const optionalStatus = document.createElement("span");
        optionalStatus.textContent =
          `参考用・定着判定外　解答済 ${optionalProgress.contacted}/${optionalProgress.total}`;
        optionalSummary.append(optionalTitle, optionalStatus);
        const optionalList = document.createElement("div");
        optionalList.className = "chapter-group-list";
        LEGACY_CHAPTER_ENTRIES.forEach(({ chapter, chapterIndex }) => {
          optionalList.append(createChapterRow(chapter, chapterIndex, { legacy: true }));
        });
        optional.append(optionalSummary, optionalList);
        groupElement.append(optional);
      }

      elements.chapterList.append(groupElement);
    });
  }

  function prepareFoundationUnitPlan(chapter) {
    const nextScope = studyScopeIdForChapter(chapter);
    if (STUDY_SCOPE_IDS.has(nextScope)) state.studyScope = nextScope;
    selectedTextbookChapterId = chapter.id;
    const batchIds = foundationUnitBatchIds(chapter);
    state.daily = normalizeDailyState({
      ...createDailyState(),
      target: batchIds.length,
      planIds: [...batchIds],
      planVersion: STUDY_PLAN_VERSION,
      planMode: "unit",
      planScope: state.studyScope,
      planUnitId: chapter.id
    });
    state.dailyFinishedDate = "";
    return batchIds;
  }

  function selectChapter(chapterIndex, { fromPath = false } = {}) {
    if (state.officialExamSession && resumeActiveLearningSession()) return false;
    const chapter = CHAPTERS[chapterIndex];
    if (!chapter) return false;
    const resume = fromPath || document.body.dataset.questView;
    if (resume && !state.finished && chapterModeChapter() === chapter) {
      window.TAKKEN_QUEST_HOME?.showChapter();
      return true;
    }
    const previous = cloneStateForSync(state);
    rememberChapter();
    selectedTextbookChapterId = chapter.textbookPart ? chapter.id : "";
    state.runMode = RUN_MODE_CHAPTER;
    state.chapterModeId = chapter.id;
    if (chapter.textbookPart) state.pathChapterId = chapter.id;
    state.questFocus = chapter.id;
    setFirstPassUrl(false);
    const mark = resume && state.questBookmarks[chapter.id];
    if (mark && chapter.ids.includes(mark.id)) {
      state.index = ORDER.indexOf(mark.id);
      state.answered = mark.answered;
      state.activeCutCheck = mark.cut;
      state.finished = false;
      state.questCompletion = null;
      if (!saveState()) {
        state = previous;
        return false;
      }
      render();
      if (document.body.dataset.questView !== "home") window.TAKKEN_QUEST_HOME?.showChapter();
      return true;
    }
    const isLegacyChapter = chapter.ids.every((id) => LEGACY_ID_SET.has(id));
    const nextId = isLegacyChapter
      ? chapter.ids.find((id) => !isContacted(id)) ||
        [...chapter.ids].sort((a, b) =>
          weaknessScore(b) - weaknessScore(a) ||
          (Number(statsFor(a).lastStep) || 0) - (Number(statsFor(b).lastStep) || 0)
        )[0]
      : chapter.ids.find((id) => fromPath ? !isContacted(id) : !answeredToday(id) && !isRetained(id)) || chapter.ids[0];
    if (!goToQuestion(nextId)) {
      state = previous;
      return false;
    }
    return true;
  }

  function setStudyScope(scopeId) {
    if (!STUDY_SCOPE_IDS.has(scopeId) || scopeId === state.studyScope) return;
    selectedTextbookChapterId = "";
    state.studyScope = scopeId;
    state.daily = createDailyState();
    state.daily.planScope = scopeId;
    state.dailyFinishedDate = "";
    state.runMode = "quest";
    state.chapterModeId = "";
    state.answered = null;
    state.activeCutCheck = null;
    state.finished = false;
    setFirstPassUrl(false);
    if (!foundationCoverageComplete()) {
      const nextUnit = textbookChaptersForScope(scopeId)
        .map(unitLearningSnapshot)
        .find((item) => item.baseContacted < item.baseIds.length);
      if (nextUnit) prepareFoundationUnitPlan(nextUnit.chapter);
    }
    applyTodayQuest(publicTodayQuest());
    const targetId =
      nextDailyQuestId() ||
      scopeNewIds(scopeId).find((id) => !answeredToday(id) && !isRetained(id)) ||
      scopeReviewIds(scopeId)[0];
    logStudyEvent("study-scope", {
      scope: state.studyScope,
      targetId,
      planIds: dailyQuestIds()
    });
    if (targetId) {
      goToQuestion(targetId);
    } else {
      renderCurrentView();
    }
  }

  function weakTargets() {
    const retry = readySpacedRetry();
    const ids = weakIds().filter((id) => !pendingSpacedRetry(id));
    if (retry) ids.unshift(retry);
    return ids.slice(0, DAILY_TARGET);
  }

  function jumpToWeakPoint() {
    if (resumeReview("weak")) return;
    if (state.questBookmarks.spaced || spacedReviewIds().length || (state.daily.planMode === "spaced" && nextDailyQuestId())) {
      startSpacedReviewQuest();
      return;
    }
    if (state.officialExamSession && resumeActiveLearningSession()) return;
    const targets = weakTargets();
    if (targets.length) startReviewRound("weak", targets);
  }

  function nextUnsolvedId() {
    return (
      scopeNewIds().find((id) => !answeredToday(id) && !isContacted(id)) ||
      scopeReviewIds().find((id) => !answeredToday(id) && !isRetained(id))
    );
  }

  function answeredToday(id) {
    const stats = statsFor(id);
    const answeredAt = latestAt(stats.lastAnsweredAt, stats.centralLastAnsweredAt);
    return localDateKey(answeredAt) === todayKey();
  }

  function correctToday(id) {
    const stats = statsFor(id);
    const correctAt = latestAt(stats.lastCorrectAt, stats.centralLastCorrectAt);
    return localDateKey(correctAt) === todayKey();
  }

  function dailyQuestIds() {
    return todayQuest.status === "ready"
      ? todayQuest.ids.filter((id) => ORDER.includes(id) && QUESTIONS[id])
      : [];
  }

  function isDailyQuestQuestion(id) {
    return dailyQuestIds().includes(id);
  }

  function nextDailyQuestId() {
    const ids = dailyQuestIds();
    if (ids.length === 0) return null;
    if (state.daily.round) return ids.find((id) => !Object.hasOwn(state.daily.round, id)) || null;
    return readySpacedRetry(ids) || ids.find((id) => !answeredToday(id)) || null;
  }

  function dailyQuestDoneCount() {
    if (state.daily.round) return dailyQuestIds().filter((id) => Object.hasOwn(state.daily.round, id)).length;
    return dailyQuestIds().filter((id) => answeredToday(id)).length;
  }

  function dailyQuestClearCount() {
    if (state.daily.round) return dailyQuestIds().filter((id) => state.daily.round[id]).length;
    return dailyQuestIds().filter((id) => correctToday(id)).length;
  }

  function startDailyQuest(slot = "daily") {
    if (state.officialExamSession && resumeActiveLearningSession()) return;
    if (slot === "daily") restoreDaily();
    if (resumeReview(slot)) return;
    rememberChapter();
    state.runMode = "quest";
    state.chapterModeId = "";
    setFirstPassUrl(false);
    if (dailyQuestIsComplete()) {
      if (finishDailyQuest()) window.TAKKEN_QUEST_HOME?.showChapter();
      return;
    }
    state.questFocus = slot;
    const fixedQuestId = nextDailyQuestId();
    const targetId = fixedQuestId || nextUnsolvedId() || scopeReviewIds()[0];
    if (!targetId) return;
    logStudyEvent("daily-quest", {
      targetId,
      questDate: todayQuest.date,
      questSource: todayQuest.source,
      questIds: dailyQuestIds(),
      daily: state.daily,
      weakCount: weakIds().length
    });
    goToQuestion(targetId);
  }

  function startFocusedReviewQuest() {
    if (state.officialExamSession && resumeActiveLearningSession()) return;
    if (resumeReview("focused")) return;
    state.daily = { ...createDailyState(), origin: originalPlan() };
    state.daily.planScope = state.studyScope;
    state.dailyFinishedDate = "";
    applyTodayQuest(publicTodayQuest());
    startDailyQuest("focused");
  }

  function startSpacedReviewQuest() {
    if (resumeReview("spaced")) return;
    if (state.officialExamSession && resumeActiveLearningSession()) return;
    if (state.daily.planMode !== "spaced" || !nextDailyQuestId()) {
      const plan = focusedQuestPlan(state.studyScope, true);
      if (!plan.ids.length) return;
      state.daily = {
        ...normalizeDailyState(state.daily),
        origin: originalPlan(), round: null,
        planIds: plan.ids,
        planVersion: STUDY_PLAN_VERSION,
        planMode: plan.mode,
        planScope: state.studyScope,
        planUnitId: "",
        target: plan.ids.length
      };
      state.dailyFinishedDate = "";
      state.questCompletion = null;
      applyTodayQuest(publicTodayQuest());
    }
    startDailyQuest("spaced");
    elements.quizCard?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function startFirstPass() {
    if (state.officialExamSession && resumeActiveLearningSession()) return;
    if (resumeReview("pass")) return;
    rememberChapter();
    state.questFocus = "pass";
    state.dailyFinishedDate = "";
    state.runMode = RUN_MODE_FIRST_PASS;
    state.chapterModeId = "";
    setFirstPassUrl(true);
    if (remainingFirstPassCount() === 0) {
      saveState();
      logStudyEvent("first-pass-complete", {
        contacted: contactedCount(),
        weakCount: weakIds().length
      });
      showFinished();
      return;
    }
    const targetId = firstPassStartId();
    logStudyEvent("first-pass-start", {
      targetId,
      contacted: contactedCount(),
      remaining: remainingFirstPassCount(),
      weakCount: weakIds().length
    });
    if (targetId !== currentId()) {
      goToQuestion(targetId);
      return;
    }
    state.answered = null;
    state.activeCutCheck = null;
    state.finished = false;
    saveState();
    render();
    window.TAKKEN_QUEST_HOME?.showChapter();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startMock(formId) {
    if (state.officialExamSession) {
      resumeActiveLearningSession();
      return;
    }
    const form = mockFormById(formId);
    if (!form) return;
    const resume = pendingMock() && state.mock.formId === formId &&
      (!isMockMode() || (document.body.dataset.questView && !document.body.dataset.questPlay));
    const examProfile = normalizeExamProfile(resume ? state.mock.examProfile : state.examProfile);
    const formIds = mockIdsForForm(form, examProfile);
    if (formIds.length !== examProfileQuestionCount(examProfile)) return;
    const activeAttempt = !resume && pendingMock() && state.mock.results.length > 0;
    if (
      activeAttempt &&
      !window.confirm(`${mockFormShortLabel(mockFormById(state.mock.formId))}の途中結果を破棄して${form.label}を最初から開始する？`)
    ) {
      return;
    }
    const previous = cloneStateForSync(state);
    rememberChapter();
    state.runMode = RUN_MODE_MOCK;
    state.questFocus = "mock";
    state.chapterModeId = "";
    if (resume) resumeTimer(state.mock);
    else state.mock = { ...createMockState(form.id, examProfile), startedAt: new Date().toISOString() };
    state.index = ORDER.indexOf(formIds[state.mock.position]);
    const submitted = state.mock.results[state.mock.position];
    state.answered = submitted
      ? { id: submitted.id, selected: submitted.selected, correct: null, mock: true }
      : null;
    state.activeCutCheck = null;
    state.finished = false;
    if (!saveState()) {
      state = previous;
      return;
    }
    setFirstPassUrl(false);
    logStudyEvent(resume ? "mock-resume" : "mock-start", {
      formId: form.id,
      examProfile,
      questionCount: formIds.length,
      durationMinutes: examProfileDurationMinutes(examProfile)
    });
    render();
    window.TAKKEN_QUEST_HOME?.showChapter();
    revealCurrentQuestionAfterAdvance();
  }

  function leaveMockForDailyQuest() {
    if (!isMockMode()) {
      startDailyQuest();
      return;
    }
    if (!window.confirm("この模試の途中結果を破棄して日課へ戻る？")) return;
    state.runMode = "quest";
    state.chapterModeId = "";
    state.mock = createMockState("", state.examProfile);
    state.answered = null;
    state.activeCutCheck = null;
    state.finished = false;
    saveState();
    startDailyQuest();
  }

  function toggleSprint() {
    state.sprint = normalizeSprintState(state.sprint);
    if (sprintRemainingMs() > 0) {
      logStudyEvent("sprint-stop", {
        remainingMs: sprintRemainingMs()
      });
      state.sprint.endsAt = null;
      saveState();
      renderSprint();
      return;
    }

    state.sprint.endsAt = new Date(Date.now() + SPRINT_MINUTES * 60 * 1000).toISOString();
    saveState();
    logStudyEvent("sprint-start", {
      minutes: SPRINT_MINUTES
    });
    renderSprint();
  }

  function tickSprint() {
    if (!state.sprint?.endsAt) return;
    if (sprintRemainingMs() > 0) {
      renderSprint();
      return;
    }
    const date = localDateKey(state.sprint.endsAt) || todayKey();
    state.sprint.completed = (Number(state.sprint.completed) || 0) + 1;
    state.sprint.endsAt = null;
    const mission = missionForDate(date);
    setMissionForDate(date, {
      minutes: Math.min(600, mission.minutes + SPRINT_MINUTES)
    });
    saveState();
    logStudyEvent("sprint-complete", {
      completed: state.sprint.completed,
      daily: state.daily
    });
    renderSprint();
    renderPassPlan();
  }

  function tickMockTimer() {
    if (!isMockMode() || state.mock.finalized) return;
    const timer = $("#questMockTime");
    if (timer && !timer.hidden) {
      timer.textContent = mockTimeText();
      timer.dataset.over = String(timer.textContent.startsWith("超過"));
    }
    if (elements.dailyWeakText) elements.dailyWeakText.textContent = mockTimeText();
    if (elements.streakText) elements.streakText.textContent = mockTimeText();
  }

  function rollbackFailedAnswer(previousState) {
    state = previousState;
    render();
    const message =
      "解答を保存できませんでした。正誤・報酬・進捗は加算していません。保存管理を確認して再回答してください。";
    setTodayCommandStatus(message, true);
    if (elements.battleAnnouncement) elements.battleAnnouncement.textContent = message;
  }

  function answerMock(index) {
    const question = currentQuestion();
    const ids = mockQuestionIds();
    if (!ids.length || question.id !== ids[state.mock.position]) return;
    const selectedChoiceTop = elements.choices
      ?.querySelectorAll(".choice-button")[index]?.getBoundingClientRect().top;
    const previousState = cloneStateForSync(state);
    delete state.questChoices[choiceKey("chapter")];
    const result = {
      id: question.id,
      selected: index,
      correct: index === question.answer,
      sectionId: question.sectionId || "",
      tag: question.tag || ""
    };
    state.mock.results = [
      ...state.mock.results.filter((item) => item.id !== question.id),
      result
    ];
    state.answered = {
      id: question.id,
      selected: index,
      correct: null,
      mock: true,
      at: new Date().toISOString()
    };
    state.activeCutCheck = null;
    if (!saveState()) {
      rollbackFailedAnswer(previousState);
      return;
    }
    window.TAKKEN_USAGE_COUNTS?.firstAnswer();
    FEEL?.recordMock(todayKey());
    // Saving may normalize state. Keep the clicked choice at the same viewport
    // position while feedback, the fixed answer dock and native anchoring settle.
    const answeredMock = state.mock;
    const answeredAttempt = state.answered;
    render();
    const keepMockChoiceInPlace = () => {
      if (state.mock !== answeredMock || state.answered !== answeredAttempt ||
          answeredMock.finalized || answeredAttempt?.id !== question.id ||
          answeredAttempt?.selected !== index || !Number.isFinite(selectedChoiceTop)) return;
      const delta = elements.choices?.querySelectorAll(".choice-button")[index]
        ?.getBoundingClientRect().top - selectedChoiceTop;
      if (Number.isFinite(delta) && Math.abs(delta) > 1) window.scrollBy(0, delta);
    };
    window.requestAnimationFrame(() => {
      keepMockChoiceInPlace();
      window.requestAnimationFrame(keepMockChoiceInPlace);
    });
  }

  function answer(index) {
    if (state.answered) {
      return;
    }
    if (isMockMode()) {
      answerMock(index);
      return;
    }
    const question = currentQuestion();
    const battleProfile = enemyProfileFor(question);
    const cutCheck = cutCheckResult(question);
    if (cutCheck && !cutCheck.complete) {
      render();
      elements.quizCard
        ?.querySelector(".cut-check-panel")
        ?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    const previousState = cloneStateForSync(state);
    delete state.questChoices[choiceKey("chapter")];
    const isCorrect = index === question.answer;
    const cutCheckMissed = Boolean(cutCheck && !cutCheck.allCorrect);
    const wasMarked = Boolean(state.marked[question.id]);
    const previous = state.questionStats[question.id] || { attempts: 0, correct: 0, wrong: 0 };
    const answeredAt = new Date().toISOString();
    const day = localDateKey(answeredAt);
    const reviewEnabled = STUDY_ORDER.includes(question.id) && day <= EXAM_DATE;
    const previousReview = reviewEnabled ? spacedSchedule(question.id, day) : null;
    const longReview = isCorrect && !cutCheckMissed &&
      SPACED_REVIEW.isLongReview(previousReview, day, EXAM_DATE, question.id);
    const clearEvidence = updatedClearEvidence(previous, answeredAt, isCorrect);
    const alreadyCorrectToday = correctToday(question.id);
    const rewardEligible = Boolean(isCorrect && !alreadyCorrectToday);
    const previousWrongCount = effectiveWrongCount(previous);
    const previousWrongAt = latestAt(
      previous.lastWrongAt,
      previous.lastMistakeAt,
      previous.centralLastWrongAt
    );
    const previousWrongDay = localDateKey(previousWrongAt);
    const nextStreak = isCorrect ? state.streak + 1 : 0;
    const focusBefore = state.focus || 0;
    const overdrive = Boolean(isCorrect && focusBefore >= 80);
    const focusAfter = isCorrect
      ? (overdrive ? 0 : Math.min(100, focusBefore + 20))
      : Math.max(0, focusBefore - 25);
    const firstClear = Boolean(rewardEligible && effectiveAttempts(previous) === 0);
    const weakBreakCandidate = Boolean(
      rewardEligible &&
      wasMarked &&
      previousWrongCount > 0 &&
      Boolean(cutCheck?.allCorrect) &&
      REWARD_SYSTEM.isDelayedRecall(previousWrongDay, todayKey()) &&
      !state.weakRewards[question.id]
    );
    const weakBreak = false;
    const sameDayCorrection = Boolean(
      rewardEligible && wasMarked && previousWrongCount > 0 && previousWrongDay === todayKey()
    );
    const previousProgression = progressionForXp(state.totalXp);
    const nextVictories = state.victories + (rewardEligible ? 1 : 0);
    const milestone = rewardEligible && nextVictories % 10 === 0 ? nextVictories : 0;
    let chestProgress = state.chestProgress;
    let chestQuality = state.chestQuality || 0;
    let chestsOpened = state.chestsOpened;
    let chestOpened = false;
    let chestTier = null;
    const loot = { ...state.loot };
    const lootDrops = [];
    const rewardBreakdown = [];
    let reward = 0;
    let xpReward = 0;
    const addReward = (label, xp = 0, crystals = 0) => {
      const safeXp = Math.max(0, Number(xp) || 0);
      const safeCrystals = Math.max(0, Number(crystals) || 0);
      xpReward += safeXp;
      reward += safeCrystals;
      rewardBreakdown.push({ label, xp: safeXp, crystals: safeCrystals });
    };
    const addLoot = (profile, count = 1) => {
      const safeCount = Math.max(1, Number(count) || 1);
      loot[profile.lootKey] = (loot[profile.lootKey] || 0) + safeCount;
      const existing = lootDrops.find((drop) => drop.key === profile.lootKey);
      if (existing) {
        existing.count += safeCount;
      } else {
        lootDrops.push({ key: profile.lootKey, name: profile.lootName, count: safeCount });
      }
    };
    const questDoneBefore = dailyQuestClearCount();
    const questContactDoneBefore = dailyQuestDoneCount();
    const isQuestQuestion = isDailyQuestQuestion(question.id);
    const advancesQuest = rewardEligible && isQuestQuestion;
    const advancesQuestContact = isQuestQuestion && !answeredToday(question.id);
    const questDoneAfter = questDoneBefore + (advancesQuest ? 1 : 0);
    const questContactDoneAfter = questContactDoneBefore + (advancesQuestContact ? 1 : 0);
    // 今回の解答で再出題の間隔に達する場合、最後の再挑戦まで完走報酬を保留する。
    const retryDue = isQuestQuestion && !state.daily.origin && !state.daily.round &&
      questContactDoneAfter >= DAILY_TARGET && Boolean(readySpacedRetry(dailyQuestIds(), question.id));
    const questRewards = isQuestQuestion && !state.daily.origin
      ? REWARD_SYSTEM.questRewardsForProgress(
          questDoneAfter,
          questClaimsForToday(),
          questContactDoneAfter
        ).filter((item) => item.id !== "complete" || !retryDue)
      : [];
    const qualityGain = rewardEligible
      ? REWARD_SYSTEM.chestQualityGain({
          firstClear,
          weakBreak,
          fullCut: Boolean(cutCheck && cutCheck.allCorrect),
          streak: nextStreak
        })
      : 0;
    if (rewardEligible) {
      addReward("正答", REWARD_SYSTEM.BATTLE_REWARDS.correct.xp, REWARD_SYSTEM.BATTLE_REWARDS.correct.crystals);
      if (firstClear) addReward("初見撃破", REWARD_SYSTEM.BATTLE_REWARDS.firstClear.xp, REWARD_SYSTEM.BATTLE_REWARDS.firstClear.crystals);
      if (longReview) addReward("長期復習", REWARD_SYSTEM.BATTLE_REWARDS.firstClear.xp, REWARD_SYSTEM.BATTLE_REWARDS.firstClear.crystals);
      if (weakBreak) addReward("弱点克服", REWARD_SYSTEM.BATTLE_REWARDS.weakBreak.xp, REWARD_SYSTEM.BATTLE_REWARDS.weakBreak.crystals);
      if (cutCheck && cutCheck.allCorrect) addReward("全肢正解", REWARD_SYSTEM.BATTLE_REWARDS.fullCut.xp, REWARD_SYSTEM.BATTLE_REWARDS.fullCut.crystals);
      const streakXp = Math.min(30, Math.max(0, nextStreak - 1) * 5);
      if (streakXp) addReward("連勝", streakXp, 0);
      if (battleProfile.isBoss) addReward("区画ボス", REWARD_SYSTEM.BATTLE_REWARDS.boss.xp, REWARD_SYSTEM.BATTLE_REWARDS.boss.crystals);

      chestQuality += qualityGain;
      chestProgress += 1;
      if (chestProgress >= 5) {
        chestProgress = 0;
        chestsOpened += 1;
        chestOpened = true;
        chestTier = REWARD_SYSTEM.chestTierForQuality(chestQuality);
        addReward(`${chestTier.label}宝箱`, chestTier.xp, chestTier.crystals);
        addLoot(battleProfile, chestTier.lootCount);
        chestQuality = 0;
      }
      if (battleProfile.isBoss && firstClear && !lootDrops.some((drop) => drop.key === battleProfile.lootKey)) {
        addLoot(battleProfile);
      }
      if (milestone) {
        addReward(`${milestone}体討伐`, REWARD_SYSTEM.BATTLE_REWARDS.milestone.xp, REWARD_SYSTEM.BATTLE_REWARDS.milestone.crystals);
      }
    }
    questRewards.forEach((questReward) => {
      addReward(`戦果${questReward.label}`, questReward.xp, questReward.crystals);
    });
    let nextTotalXp = state.totalXp + xpReward;
    let nextProgression = progressionForXp(nextTotalXp);
    const levelUp = nextProgression.level > previousProgression.level;
    if (levelUp) {
      const rankBonus = rankBonusForLevels(previousProgression.level, nextProgression.level);
      if (rankBonus) addReward("称号昇格", 0, rankBonus);
    }
    state.answered = {
      id: question.id,
      selected: index,
      correct: isCorrect,
      confidence: isCorrect ? "clear" : "wrong",
      previousClearAt: previous.lastClearAt || "",
      mistakeItems: [],
      mistakeUnknown: false,
      mistakeCause: "",
      mistakeNote: "",
      analysisRewardGranted: false,
      priorMistake: {
        items: [...(previous.lastMistakeItems || [])],
        unknown: Boolean(previous.lastMistakeUnknown),
        cause: previous.lastMistakeCause || "",
        note: previous.lastMistakeNote || "",
        at: previous.lastMistakeAt || ""
      },
      attackTier: isCorrect ? attackTierFor(nextStreak, overdrive) : 0,
      overdrive,
      reward,
      xpReward,
      rewardBreakdown,
      chestOpened,
      chestTier,
      chestQualityGain: qualityGain,
      lootDrops,
      milestone,
      questRewards,
      questDoneAfter,
      questContactDoneAfter,
      levelUp,
      newLevel: nextProgression.level,
      firstClear,
      weakBreak,
      weakBreakCandidate,
      weakBreakConfirmed: false,
      sameDayCorrection,
      repeatClear: Boolean(isCorrect && alreadyCorrectToday),
      rewardEligible,
      focusBefore,
      focusAfter,
      focusDelta: focusAfter - focusBefore,
      cutCheck: cutCheck
        ? {
            allCorrect: cutCheck.allCorrect,
            wrongCount: cutCheck.wrongCount,
            items: cutCheck.items
          }
        : null,
      at: answeredAt
    };
    state.attempts += 1;
    state.step = (state.step || 0) + 1;
    state.correct += isCorrect ? 1 : 0;
    state.streak = nextStreak;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.focus = focusAfter;
    state.crystals += reward;
    state.victories = nextVictories;
    state.totalXp = nextTotalXp;
    state.chestProgress = chestProgress;
    state.chestQuality = chestQuality;
    state.chestsOpened = chestsOpened;
    state.loot = loot;
    if (questRewards.length) {
      state.questRewardClaims[todayKey()] = [
        ...new Set([...questClaimsForToday(), ...questRewards.map((item) => item.id)])
      ];
    }
    if (isCorrect) state.adventureDays[todayKey()] = true;
    state.daily = normalizeDailyState(state.daily);
    state.daily.answers += 1;
    if (state.daily.round && isQuestQuestion) state.daily.round[question.id] = isCorrect;
    state.daily.correct += isCorrect ? 1 : 0;
    state.daily.wrong += isCorrect ? 0 : 1;
    if (!isCorrect || cutCheckMissed) {
      if (!state.marked[question.id]) {
        state.marked[question.id] = true;
        state.autoMarked[question.id] = true;
        if (!wasMarked) {
          state.daily.weakAdded += 1;
        }
      }
    } else if (previousReview?.intervalDays === 1 && day > previousReview.anchorDay && state.autoMarked[question.id]) {
      delete state.marked[question.id];
      delete state.autoMarked[question.id];
    }
    const nextStats = {
      ...previous,
      attempts: previous.attempts + 1,
      correct: previous.correct + (isCorrect ? 1 : 0),
      wrong: previous.wrong + (isCorrect ? 0 : 1),
      cutCheckAttempts: (previous.cutCheckAttempts || 0) + (cutCheck ? 1 : 0),
      cutCheckCorrect: (previous.cutCheckCorrect || 0) + (cutCheck && cutCheck.allCorrect ? 1 : 0),
      cutCheckWrong: (previous.cutCheckWrong || 0) + (cutCheckMissed ? 1 : 0),
      lastStep: state.step,
      lastAnsweredAt: state.answered.at,
      lastWrongStep: isCorrect ? previous.lastWrongStep : state.step,
      lastCorrectStep: isCorrect ? state.step : previous.lastCorrectStep,
      lastWrongAt: isCorrect ? previous.lastWrongAt : state.answered.at,
      lastCorrectAt: isCorrect ? state.answered.at : previous.lastCorrectAt,
      correctDayKeys: isCorrect
        ? [...new Set([...normalizedCorrectDayKeys(previous), todayKey()])].sort().slice(-8)
        : normalizedCorrectDayKeys(previous),
      clearDayKeys: clearEvidence.clearDayKeys,
      ...(clearEvidence.clearAtHistory
        ? { clearAtHistory: clearEvidence.clearAtHistory }
        : {}),
      currentLawGateDayKeys: CURRENT_LAW_GATE_IDS.includes(question.id)
        ? [...new Set([
            ...(Array.isArray(previous.currentLawGateDayKeys) ? previous.currentLawGateDayKeys : [])
              .filter((day) => day !== todayKey()),
            ...(isCorrect ? [todayKey()] : [])
          ])].sort().slice(-8)
        : (Array.isArray(previous.currentLawGateDayKeys) ? previous.currentLawGateDayKeys : []),
      understandingDayKeys: normalizedUnderstandingDayKeys(previous),
      lastConfidence: isCorrect ? "clear" : "wrong",
      lastConfidenceAt: state.answered.at,
      lastConfidenceDayKey: todayKey(),
      lastClearAt: clearEvidence.lastClearAt,
      lastExplanationShownAt: state.answered.at,
      lastCutCheckAt: cutCheck ? state.answered.at : previous.lastCutCheckAt,
      lastCutCheckAllCorrect: cutCheck ? cutCheck.allCorrect : previous.lastCutCheckAllCorrect
    };
    if (RULE_CARDS[question.ruleIds?.[0]] && previous.attempts > 0) {
      nextStats.ruleRepeatAttempts = (previous.ruleRepeatAttempts || 0) + 1;
      nextStats.ruleRepeatCorrect = (previous.ruleRepeatCorrect || 0) + (isCorrect ? 1 : 0);
    }
    if (reviewEnabled) {
      nextStats.spacedReview = SPACED_REVIEW.recordOutcome(previousReview, {
        id: question.id, day, examDay: EXAM_DATE, at: answeredAt,
        clear: isCorrect && !cutCheckMissed,
        wrongStep: isCorrect ? 0 : state.step
      });
    }
    state.questionStats[question.id] = nextStats;
    if (!isChapterMode()) {
      const chapter = idToChapter.get(question.id);
      const mark = chapter && state.questBookmarks[chapter.id];
      if (mark && !mark.answered && effectiveAttempts(previous) === 0 && chapter.ids.every(isContacted)) {
        delete state.questChoices[chapter.id + "/" + mark.id];
        delete state.questBookmarks[chapter.id];
      }
    }
    state.activeCutCheck = null;
    const credited = saveEarnedXp(xpReward);
    if (credited === null) {
      rollbackFailedAnswer(previousState);
      return;
    }
    xpReward = credited;
    window.TAKKEN_USAGE_COUNTS?.firstAnswer();
    if (navigator.vibrate) {
      navigator.vibrate(isCorrect
        ? (chestOpened || levelUp || milestone ? [28, 34, 42] : 24)
        : 58);
    }
    logStudyEvent("answer", {
      question: {
        id: question.id,
        tag: question.tag,
        format: question.format,
        chapter: question.chapter?.label || "宅建業法",
        text: question.text,
        choices: question.choices,
        answer: question.answer,
        trap: question.trap,
        explain: question.explain,
        choiceExplanations: question.choiceExplanations || [],
        statementExplanations: question.statementExplanations || []
      },
      selected: index,
      selectedText: question.choices[index],
      correct: isCorrect,
      correctText: question.choices[question.answer],
      cutCheck: state.answered.cutCheck,
      stats: state.questionStats[question.id],
      autoSaved: true,
      weakBreakConfirmed: false,
      weakCount: weakIds().length,
      daily: state.daily,
      adaptive: state.adaptive,
      runMode: state.runMode,
      battle: {
        enemy: battleProfile.kind,
        reward,
        xpReward,
        totalXp: state.totalXp,
        level: nextProgression.level,
        chestOpened,
        chestTier: chestTier?.id || null,
        chestQualityGain: qualityGain,
        chestQuality,
        chestsOpened,
        chestProgress,
        lootDrops,
        milestone,
        firstClear,
        weakBreak: Boolean(state.answered.weakBreak),
        weakBreakCandidate,
        sameDayCorrection,
        rewardEligible,
        attackTier: state.answered.attackTier,
        overdrive,
        focusBefore,
        focusAfter,
        crystals: state.crystals,
        questRewards: questRewards.map((item) => item.id),
        questCorrect: questDoneAfter,
        questContacts: questContactDoneAfter
      }
    });
    render();
    FEEL?.onAnswer({
      correct: isCorrect,
      xp: xpReward,
      levelUp,
      chestOpened,
      questComplete: !state.daily.origin && dailyQuestIsComplete() && questRewards.some((item) => item.id === "complete"),
      deferRetry: retryDue,
      progression: nextProgression,
      adventureDays: Object.keys(state.adventureDays || {}),
      today: todayKey(),
      anchor: elements.choices?.querySelectorAll(".choice-button")[index]
    });
    window.requestAnimationFrame(() => {
      elements.feedbackBox?.focus({ preventScroll: true });
    });
  }

  function confirmWeakBreak(id) {
    const answered = state.answered;
    if (
      !answered?.weakBreakCandidate ||
      answered.weakBreakConfirmed ||
      state.weakRewards[id]
    ) return null;

    const previousProgression = progressionForXp(state.totalXp);
    const weakReward = REWARD_SYSTEM.BATTLE_REWARDS.weakBreak;
    const qualityBonus = Math.max(
      0,
      REWARD_SYSTEM.chestQualityGain({ weakBreak: true }) - REWARD_SYSTEM.chestQualityGain({})
    );
    state.totalXp += weakReward.xp;
    state.crystals += weakReward.crystals;
    state.chestQuality += qualityBonus;
    state.weakRewards[id] = true;
    answered.weakBreak = true;
    answered.weakBreakConfirmed = true;
    answered.xpReward = (answered.xpReward || 0) + weakReward.xp;
    answered.reward = (answered.reward || 0) + weakReward.crystals;
    answered.chestQualityGain = (answered.chestQualityGain || 0) + qualityBonus;
    answered.rewardBreakdown = [
      ...(answered.rewardBreakdown || []),
      { label: "弱点克服", xp: weakReward.xp, crystals: weakReward.crystals }
    ];
    const nextProgression = progressionForXp(state.totalXp);
    if (nextProgression.level > previousProgression.level) {
      answered.levelUp = true;
      answered.newLevel = nextProgression.level;
      const rankBonus = rankBonusForLevels(previousProgression.level, nextProgression.level);
      if (rankBonus) {
        state.crystals += rankBonus;
        answered.reward += rankBonus;
        answered.rewardBreakdown.push({ label: "称号昇格", xp: 0, crystals: rankBonus });
      }
    }
    state.questionStats[id] = {
      ...statsFor(id),
      weakBreakAt: new Date().toISOString()
    };
    if (state.autoMarked[id]) {
      delete state.marked[id];
      delete state.autoMarked[id];
    }
    return {
      xp: weakReward.xp,
      crystals: weakReward.crystals,
      quality: qualityBonus,
      level: nextProgression.level
    };
  }

  function setConfidence(id, value) {
    if (!state.answered || state.answered.id !== id) return;
    const question = currentQuestion();
    const stats = state.questionStats[id] || { attempts: 0, correct: 0, wrong: 0 };
    const wasMarked = Boolean(state.marked[id]);
    const shouldMark = value === "unsure" || value === "cuts";
    const recordedAt = new Date().toISOString();
    const clearEvidence = updatedClearEvidence(stats, recordedAt, value === "clear");
    const day = localDateKey(recordedAt);
    const review = shouldMark && STUDY_ORDER.includes(id) && day <= EXAM_DATE
      ? SPACED_REVIEW.recordOutcome(spacedSchedule(id, day), { id, day, examDay: EXAM_DATE, at: recordedAt, clear: false })
      : null;
    const currentLawGateDayKeys = (Array.isArray(stats.currentLawGateDayKeys)
      ? stats.currentLawGateDayKeys
      : [])
      .filter((day) => day !== todayKey());
    if (value === "clear" && CURRENT_LAW_GATE_IDS.includes(id)) {
      currentLawGateDayKeys.push(todayKey());
    }
    state.answered.confidence = value;
    state.questionStats[id] = {
      ...stats,
      lastConfidence: value,
      lastConfidenceAt: recordedAt,
      lastConfidenceDayKey: todayKey(),
      lastClearAt: clearEvidence.lastClearAt,
      clearDayKeys: clearEvidence.clearDayKeys,
      ...(clearEvidence.clearAtHistory
        ? { clearAtHistory: clearEvidence.clearAtHistory }
        : {}),
      ...(review ? { spacedReview: review } : {}),
      currentLawGateDayKeys: [...new Set(currentLawGateDayKeys)].sort().slice(-8)
    };
    state.daily = normalizeDailyState(state.daily);
    if (shouldMark) {
      state.marked[id] = true;
      state.autoMarked[id] = true;
      if (!wasMarked) {
        state.daily.weakAdded += 1;
      }
    } else if (
      state.autoMarked[id] &&
      (stats.wrong || 0) === 0 &&
      stats.correct >= stats.wrong &&
      (stats.cutCheckCorrect || 0) >= (stats.cutCheckWrong || 0)
    ) {
      delete state.marked[id];
      delete state.autoMarked[id];
    }
    const weakBreakReward = value === "clear" ? confirmWeakBreak(id) : null;
    saveState();
    logStudyEvent("confidence", {
      id,
      tag: question.tag,
      chapter: question.chapter?.label || "宅建業法",
      confidence: value,
      marked: Boolean(state.marked[id]),
      weakBreakConfirmed: Boolean(weakBreakReward),
      weakBreakReward,
      runMode: state.runMode
    });
    render();
  }

  function nextQuestion() {
    if (!state.answered || isAdvancing) return;
    if (isMockMode()) {
      setAdvanceBusy(true);
      advanceTimer = window.setTimeout(() => {
        setAdvanceBusy(false);
        advanceQuestion();
      }, 120);
      return;
    }
    if (!state.answered.correct && mistakeRecorded()) {
      logMistakeDetail();
      if (grantMistakeAnalysisReward() === null) return;
    }
    if (state.answered.correct && state.answered.confidence === "clear") {
      const before = state.answered.weakBreakCandidate && cloneStateForSync(state);
      const weakBreakReward = confirmWeakBreak(currentId());
      if (weakBreakReward) {
        const credited = saveEarnedXp(weakBreakReward.xp);
        if (credited === null) {
          state = before;
          return;
        }
        if (credited) FEEL?.addXp(credited, progressionForXp(state.totalXp), todayKey(),
          weakBreakReward.level > progressionForXp(before.totalXp).level);
        if (credited) logStudyEvent("weak-break", {
          id: currentId(),
          reward: weakBreakReward,
          runMode: state.runMode
        });
      }
    }
    if (
      isDailyQuestQuestion(currentId()) &&
      dailyQuestIsComplete() &&
      !isFirstPassMode() &&
      !isChapterMode()
    ) {
      finishDailyQuest();
      return;
    }
    setAdvanceBusy(true);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const battleRect = elements.battleField.getBoundingClientRect();
    const battleVisible = battleRect.bottom > 0 && battleRect.top < window.innerHeight;
    const leadIn = reducedMotion || !battleVisible ? 0 : 180;
    const delay = reducedMotion || !battleVisible ? 120 : 760;
    advanceTimer = window.setTimeout(() => {
      elements.battleField.classList.add("is-marching");
      advanceTimer = window.setTimeout(() => {
        elements.battleField.classList.remove("is-marching");
        setAdvanceBusy(false);
        advanceQuestion();
      }, delay);
    }, leadIn);
  }

  function setAdvanceBusy(busy) {
    isAdvancing = busy;
    elements.nextButton.disabled = busy;
    if (elements.dockNextButton) {
      elements.dockNextButton.disabled = busy;
    }
    if (elements.dockUnsureButton && !elements.dockUnsureButton.hidden) {
      const uncertain = state.answered?.confidence === "unsure" || state.answered?.confidence === "cuts";
      elements.dockUnsureButton.disabled = busy || uncertain;
    }
    if (busy) {
      elements.nextButton.textContent = "進行中";
      elements.dockNextLabel.textContent = "進行中";
      elements.answerDock?.classList.add("is-advancing");
    } else {
      elements.answerDock?.classList.remove("is-advancing");
      if (state.answered) {
        const label = nextActionLabel();
        elements.nextButton.textContent = label;
        elements.dockNextLabel.textContent = label;
      }
    }
  }

  function showFeedback() {
    if (!state.answered) return;
    elements.feedbackBox.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function advanceQuestion() {
    if (isMockMode()) {
      const ids = mockQuestionIds();
      if (state.mock.position >= ids.length - 1) {
        finishMock();
        return;
      }
      const previous = cloneStateForSync(state);
      state.mock.position += 1;
      state.index = ORDER.indexOf(ids[state.mock.position]);
      state.answered = null;
      state.activeCutCheck = null;
      if (!saveState()) {
        state = previous;
        render();
        return;
      }
      render();
      revealCurrentQuestionAfterAdvance();
      return;
    }
    if (isFirstPassMode()) {
      const nextId = nextFirstPassId();
      if (nextId) {
        goToQuestion(nextId, { scrollMode: "question" });
        return;
      }
      showFinished();
      return;
    }
    if (isChapterMode()) {
      const nextId = nextChapterModeId();
      if (nextId) {
        goToQuestion(nextId, { scrollMode: "question" });
        return;
      }
      showChapterFinished();
      return;
    }
    if (isDailyQuestQuestion(currentId()) && dailyQuestIsComplete()) {
      finishDailyQuest();
      return;
    }
    if (isDailyQuestQuestion(currentId())) {
      const questId = nextDailyQuestId();
      if (questId && questId !== currentId()) {
        goToQuestion(questId, { scrollMode: "question" });
        return;
      }
      if (dailyQuestDoneCount() >= dailyQuestIds().length) {
        finishDailyQuest();
        return;
      }
    }
    if (state.index >= ORDER.length - 1) {
      showFinished();
      return;
    }
    if (isChapterEnd()) {
      const nextId = nextFirstPassId();
      if (nextId) {
        goToQuestion(nextId, { scrollMode: "question" });
        return;
      }
      showFinished();
      return;
    }
    const chapter = idToChapter.get(currentId());
    const localIndex = chapter?.ids.indexOf(currentId()) ?? -1;
    const chapterNextId = localIndex >= 0 ? chapter.ids[localIndex + 1] : null;
    if (chapterNextId) {
      goToQuestion(chapterNextId, { scrollMode: "question" });
      return;
    }
    state.index += 1;
    state.answered = null;
    state.activeCutCheck = null;
    saveState();
    render();
    revealCurrentQuestionAfterAdvance();
  }

  function finishMock() {
    const form = currentMockForm();
    const formIds = mockQuestionIds();
    if (!form || state.mock.finalized || state.mock.results.length !== formIds.length) return;
    const previousState = cloneStateForSync(state);
    const finishedAt = new Date().toISOString();
    const elapsedMs = mockElapsedMs();
    const results = state.mock.results.map((result) => ({ ...result }));
    const score = results.filter((result) => result.correct).length;

    results.forEach((result) => {
      const previous = state.questionStats[result.id] || { attempts: 0, correct: 0, wrong: 0 };
      const clearEvidence = updatedClearEvidence(previous, finishedAt, result.correct);
      state.step = (state.step || 0) + 1;
      state.questionStats[result.id] = {
        ...previous,
        attempts: (Number(previous.attempts) || 0) + 1,
        correct: (Number(previous.correct) || 0) + (result.correct ? 1 : 0),
        wrong: (Number(previous.wrong) || 0) + (result.correct ? 0 : 1),
        lastStep: state.step,
        lastAnsweredAt: finishedAt,
        lastWrongStep: result.correct ? previous.lastWrongStep : state.step,
        lastCorrectStep: result.correct ? state.step : previous.lastCorrectStep,
        lastWrongAt: result.correct ? previous.lastWrongAt : finishedAt,
        lastCorrectAt: result.correct ? finishedAt : previous.lastCorrectAt,
        correctDayKeys: result.correct
          ? [...new Set([...normalizedCorrectDayKeys(previous), todayKey()])].sort().slice(-8)
          : normalizedCorrectDayKeys(previous),
        clearDayKeys: clearEvidence.clearDayKeys,
        ...(clearEvidence.clearAtHistory
          ? { clearAtHistory: clearEvidence.clearAtHistory }
          : {}),
        lastClearAt: clearEvidence.lastClearAt,
        lastConfidence: result.correct ? "clear" : "wrong",
        lastConfidenceAt: finishedAt,
        lastConfidenceDayKey: localDateKey(finishedAt),
        lastRunMode: RUN_MODE_MOCK,
        lastMockFormId: form.id
      };
      if (!result.correct) {
        mockWeakSourceIds(result).forEach((sourceId) => {
          if (!state.marked[sourceId]) {
            state.marked[sourceId] = true;
            state.autoMarked[sourceId] = true;
          }
          state.questionStats[sourceId] = {
            ...statsFor(sourceId),
            lastMockSourceMissAt: finishedAt,
            lastMockFormId: form.id,
            lastMockCompositeId: result.id
          };
        });
      }
    });

    state.attempts += results.length;
    state.correct += score;
    if (score > 0) state.adventureDays[todayKey()] = true;
    const sectionScores = mockSectionScores(results);
    state.mock = {
      ...state.mock,
      finishedAt,
      elapsedMs,
      finalized: true
    };
    state.mockHistory = trimMockHistory([
      ...(state.mockHistory || []),
      {
        formId: form.id,
        examProfile: normalizeExamProfile(state.mock.examProfile),
        evidenceVersion: INTERNAL_MOCK_EVIDENCE_VERSION,
        lawBaseline: "2026-04-01",
        questionCount: formIds.length,
        completedAt: finishedAt,
        dayKey: todayKey(),
        score,
        elapsedMs,
        sectionScores
      }
    ]);
    recordMockMinutes(Date.parse(finishedAt));
    state.answered = null;
    state.activeCutCheck = null;
    state.finished = true;
    if (!saveState()) {
      state = previousState;
      render();
      return;
    }
    FEEL?.recordMock(todayKey());
    logStudyEvent("mock-complete", {
      formId: form.id,
      score,
      target: MOCK_SAFE_TARGET,
      elapsedMs,
      sectionScores,
      wrongIds: results.filter((result) => !result.correct).map((result) => result.id)
    });
    showMockFinished();
  }

  function resetQuizCardView() {
    elements.quizCard?.querySelector("[data-quiz-result-view]")?.remove();
    removeStructuredQuestionPrompt();
    [
      elements.roundLabel?.closest(".quiz-meta"),
      elements.questionText,
      elements.choices,
      elements.feedbackBox
    ].forEach((element) => {
      if (element) element.hidden = false;
    });
  }

  function showQuizResult(buildView) {
    resetQuizCardView();
    [
      elements.roundLabel?.closest(".quiz-meta"),
      elements.questionText,
      elements.choices,
      elements.feedbackBox
    ].forEach((element) => {
      if (element) element.hidden = true;
    });
    const view = document.createElement("div");
    view.className = "quiz-result-view";
    view.dataset.quizResultView = "";
    buildView(view);
    elements.quizCard.append(view);
  }

  function resultElement(tagName, { className = "", id = "", text = "" } = {}) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    if (id) element.id = id;
    if (text !== "") element.textContent = text;
    return element;
  }

  function resultDefinition(label, value) {
    const row = document.createElement("div");
    row.append(resultElement("dt", { text: label }), resultElement("dd", { text: value }));
    return row;
  }

  function appendQuizMeta(view, primary, secondary) {
    const meta = resultElement("div", { className: "quiz-meta" });
    meta.append(resultElement("strong", { text: primary }), resultElement("span", { text: secondary }));
    view.append(meta);
  }

  function mockWeakSourceIds(result) {
    const question = QUESTIONS[result?.id];
    const legacySourceIds = Array.isArray(question?.sourceQuestionIds)
      ? question.sourceQuestionIds.filter((id) => STUDY_ORDER.includes(id))
      : [];
    if (question?.authoredCase) return [...new Set(legacySourceIds)];
    const optionSourceIds = (index) => {
      const components = question?.sourceChoices?.[index]?.components;
      if (Array.isArray(components) && components.length) {
        return [...new Set(components.map((component) => component?.questionId).filter((id) => STUDY_ORDER.includes(id)))];
      }
      return STUDY_ORDER.includes(legacySourceIds[index]) ? [legacySourceIds[index]] : [];
    };
    const allSourceIds = [...new Set([0, 1, 2, 3].flatMap(optionSourceIds))];
    if (!allSourceIds.length) {
      return STUDY_ORDER.includes(result?.id) ? [result.id] : [];
    }

    if (question.formatFamily === "single") {
      return [...new Set([...optionSourceIds(result.selected), ...optionSourceIds(question.answer)])];
    }

    if (question.formatFamily === "combination") {
      const statementLabels = ["ア", "イ", "ウ", "エ"];
      const selectedText = String(question.choices?.[result.selected] || "");
      const correctText = String(question.choices?.[question.answer] || "");
      const differingIds = statementLabels.flatMap((label, index) =>
        selectedText.includes(label) !== correctText.includes(label) ? optionSourceIds(index) : []
      );
      return differingIds.length ? [...new Set(differingIds)] : allSourceIds;
    }

    // A count answer reveals only the number of true statements, not which
    // proposition the learner misjudged. Route both components of all four
    // compound statements back to review.
    return allSourceIds;
  }

  function appendSafeSourceLink(parent, question) {
    const sourceRecords = Array.isArray(question.legalSources) && question.legalSources.length
      ? question.legalSources
      : [{ label: question.sourceLocator || question.sourceRef, url: question.sourceUrl }];
    const seen = new Set();
    const links = resultElement("div", { className: "mock-source-links" });
    sourceRecords.forEach((source, index) => {
      const rawUrl = typeof source === "string" ? source : source?.url;
      if (!rawUrl || seen.has(rawUrl)) return;
      try {
        const url = new URL(rawUrl, window.location.href);
        if (url.protocol !== "https:" && url.protocol !== "http:") return;
        seen.add(rawUrl);
        const label = typeof source === "string" ? "公式根拠" : (source.label || `公式根拠${index + 1}`);
        const link = resultElement("a", { className: "mock-source-link", text: label });
        link.href = url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        links.append(link);
      } catch {
        // Ignore malformed source records rather than exposing an executable URL.
      }
    });
    if (!links.childElementCount) return;
    const reviewed = question.materialReviewedAt ? '・教材改訂 ' + question.materialReviewedAt : '';
    const verified = question.verifiedAt ? `・確認 ${question.verifiedAt}` : "";
    links.prepend(resultElement("span", { text: `公式根拠（基準日 ${question.legalBaseline || "確認日記載"}${verified}${reviewed}）` }));
    parent.append(links);
  }

  function showMockFinished() {
    const form = currentMockForm();
    if (!form || !state.mock.finalized) return;
    state.finished = true;
    renderStats();
    renderQuestPanel();
    renderSprint();
    renderPassPlan();
    if (elements.answerDock) {
      elements.answerDock.hidden = true;
      document.body.classList.remove("has-answer-dock");
    }
    const results = state.mock.results;
    const questionCount = mockQuestionIds().length;
    const readiness = passReadinessSnapshot();
    const passTarget = readiness?.targets?.total || STUDY_TARGETS.total;
    const safeTarget = Math.min(questionCount, passTarget + 2);
    const score = results.filter((result) => result.correct).length;
    const sectionScores = mockSectionScores(results);
    const wrongResults = results.filter((result) => !result.correct);
    const weakSourceCount = new Set(wrongResults.flatMap(mockWeakSourceIds)).size;
    const targetReached = score >= safeTarget;
    const strategyTargetReached = score >= passTarget;
    const otherFormId = nextMockFormId();
    const strategyRows = mockStrategyRows(sectionScores);
    const priority = mockPriorityRow(sectionScores);
    const scoreMessage = targetReached
      ? `この演習の目標${safeTarget}点を達成（合否判定ではありません）`
      : (strategyTargetReached
          ? `演習目標${passTarget}点を達成。上位目標${safeTarget}点まであと${safeTarget - score}点`
          : `演習目標${passTarget}点まであと${passTarget - score}点`);
    const historyItems = [...(state.mockHistory || [])]
      .sort((left, right) => (Date.parse(right.completedAt) || 0) - (Date.parse(left.completedAt) || 0))
      .slice(0, 3);

    showQuizResult((view) => {
      appendQuizMeta(view, mockFormShortLabel(form), "模試完了");
      const resultsView = resultElement("section", { className: "mock-results" });
      resultsView.dataset.mockResult = form.id;
      const hero = resultElement("div", { className: `mock-score-hero ${targetReached ? "is-target" : "is-below"}` });
      const scoreValue = resultElement("strong", { text: String(score) });
      scoreValue.append(resultElement("small", { text: ` / ${questionCount}` }));
      hero.append(resultElement("span", { text: "得点" }), scoreValue, resultElement("p", { text: scoreMessage }),
        resultElement("p", { className: "mock-evidence-note", text: form.authoredCase
          ? "条件差を判断する独自の事例演習です。本試験の何点相当かは換算できません。初見実力は未見の公式過去問で確認します。"
          : "基礎・既習命題の再構成による練習結果です。出題範囲や難易度に偏りがあり、本試験の安全圏判定には使いません。" }));
      const meta = resultElement("div", { className: "mock-result-meta" });
      const timeLabel = state.mock.pausedMs ? "解答時間（中断を除く）" : "経過時間（中断を含む）";
      [[timeLabel, formatElapsed(state.mock.elapsedMs)], ["誤答", `${wrongResults.length}問`], ["基礎弱点へ登録", `${weakSourceCount}論点`]].forEach(([label, value]) => {
        const item = resultElement("span", { text: `${label} ` });
        item.append(resultElement("strong", { text: value }));
        meta.append(item);
      });
      const sectionGrid = resultElement("div", { className: "mock-section-grid" });
      strategyRows.forEach((row) => {
        const card = resultElement("div", { className: `mock-section-card ${row.deficit > 0 ? "is-below-target" : "is-on-target"}` });
        card.dataset.section = row.id;
        const line = resultElement("strong", { text: `${row.correct} / ${row.total}` });
        line.append(resultElement("small", { text: `目標 ${row.target}` }));
        card.append(resultElement("span", { text: row.label }), line);
        sectionGrid.append(card);
      });
      const priorityPanel = resultElement("section", { className: `mock-priority ${priority ? "is-below-target" : "is-on-target"}` });
      priorityPanel.append(
        resultElement("span", { text: priority ? "次の最優先" : "次の目標" }),
        resultElement("strong", { text: priority ? `${priority.label} ${priority.correct}/${priority.total} → 目標${priority.target}` : "今回の出題範囲で科目別目標を達成" }),
        resultElement("p", { text: priority ? "誤答の条件・根拠を確認し、翌日以降に別事例で再テストする。" : "未出の論点・例外は未測定です。まだ解いていない公式過去問で時間と科目別得点を確認してください。" })
      );
      const history = resultElement("section", { className: "mock-history" });
      const historyGrid = resultElement("div", { className: "mock-history-grid" });
      historyItems.forEach((item) => {
        const historyItem = resultElement("div", { className: "mock-history-item" });
        historyItem.append(
          resultElement("span", { text: `${shortDateLabel(item.completedAt)} ${mockFormShortLabel(mockFormById(item.formId))}` }),
          resultElement("strong", { text: `${Math.max(0, Number(item.score) || 0)} / ${Number(item.questionCount) || 50}` }),
          resultElement("small", { text: formatElapsed(Math.max(0, Number(item.elapsedMs) || 0)) })
        );
        historyGrid.append(historyItem);
      });
      history.append(resultElement("h3", { text: "直近の模試" }), historyGrid);
      const calibration = resultElement("section", { className: "mock-calibration" });
      const officialButton = resultElement("button", { className: "ghost-button", id: "mockOfficialExamButton", text: `露出記録つき公式${examProfileQuestionCount(state.examProfile)}問へ` });
      officialButton.type = "button";
      calibration.append(resultElement("strong", { text: "初見実力は公式過去問で確認" }), resultElement("p", { text: "事例実戦Aは個別作問、複合練習A・B・Cは既習命題の再構成です。どちらも公式未見試験の代用ではありません。旧セーブの得点・選択肢順は変更していません。" }), officialButton);
      const wrongReview = resultElement("section", { className: "mock-wrong-review" });
      wrongReview.append(resultElement("h3", { text: "誤答レビュー" }), resultElement("p", { text: "誤答に関係する基礎論点は弱点リストへ登録済み。各問を開くと全肢の判定理由と公式根拠を確認できます。" }));
      if (!wrongResults.length) {
        wrongReview.append(resultElement("p", { className: "mock-perfect", text: `全${questionCount}問正解。誤答レビューはありません。` }));
      } else {
        wrongResults.forEach((result) => {
          const question = QUESTIONS[result.id];
          const position = mockIdsForForm(form, state.mock.examProfile).indexOf(result.id) + 1;
          const details = resultElement("details", { className: "mock-wrong-item" });
          const answers = document.createElement("dl");
          const choiceReasons = resultElement("ol", { className: "mock-choice-reasons" });
          (question.choiceExplanations || []).forEach((reason) => {
            choiceReasons.append(resultElement("li", { text: reason }));
          });
          details.append(
            resultElement("summary", { text: `問${position} ${question.tag}：選択${result.selected + 1} → 正解${question.answer + 1}` }),
            resultElement("p", { text: question.text }),
            answers,
            resultElement("p", { text: question.explain }),
            choiceReasons
          );
          answers.append(resultDefinition("あなたの解答", `${result.selected + 1}. ${question.choices[result.selected]}`), resultDefinition("正解", `${question.answer + 1}. ${question.choices[question.answer]}`));
          renderChatgptHelp(details, question, result, { anchor: answers });
          appendSafeSourceLink(details, question);
          wrongReview.append(details);
        });
      }
      const actions = resultElement("div", { className: "finish-actions mock-finish-actions" });
      const finishActions = [["mockDailyButton", "next-button", "日課へ戻る"], ["mockRetryButton", "ghost-button", "同じフォームを再挑戦"]];
      // A single authored form has no alternate. Do not advertise its retry
      // as a second, different-form action or silently downgrade to old drills.
      if (otherFormId !== form.id) finishActions.splice(1, 0,
        ["mockOtherButton", "ghost-button", `${mockFormShortLabel(mockFormById(otherFormId))}へ`]);
      finishActions.forEach(([id, className, text]) => {
        const button = resultElement("button", { id, className, text });
        button.type = "button";
        actions.append(button);
      });
      resultsView.append(hero, meta, resultElement("h3", { text: "分野別得点と目標" }), sectionGrid, priorityPanel, history, calibration, wrongReview, actions);
      view.append(resultsView);
    });
    $("#mockRetryButton")?.addEventListener("click", () => startMock(form.id));
    $("#mockOtherButton")?.addEventListener("click", () => startMock(otherFormId));
    $("#mockOfficialExamButton")?.addEventListener("click", () => {
      state.runMode = "quest";
      state.chapterModeId = "";
      state.finished = false;
      state.answered = null;
      setFirstPassUrl(false);
      saveState();
      render();
      if (elements.passPlanPanel) elements.passPlanPanel.open = true;
      if (elements.officialLedgerPanel) elements.officialLedgerPanel.open = true;
      const ledger = document.querySelector(".official-ledger");
      if (ledger) ledger.open = true;
      window.requestAnimationFrame(() => {
        const target = elements.officialExamStartButton?.disabled
          ? elements.officialExamId : elements.officialExamStartButton;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    });
    $("#mockDailyButton")?.addEventListener("click", () => {
      if (document.body.dataset.questView) return window.TAKKEN_QUEST_HOME.open();
      if (!pauseQuest("chapter")) return;
      window.location.reload();
    });
  }

  function showChapterFinished(chapterOverride = null, { persist = true } = {}) {
    const chapter = chapterOverride || chapterModeChapter();
    if (!chapter) {
      showFinished();
      return false;
    }
    const question = currentQuestion();
    if (question) {
      renderChapters(question.id);
      renderThemeControls(question);
    }
    const isUnitPlanResult = state.questCompletion?.kind === "unit" &&
      state.questCompletion.chapterId === chapter.id;
    const resultIds = isUnitPlanResult
      ? dailyQuestIds().filter((id) => chapter.ids.includes(id))
      : chapter.ids;
    const nextUnit = chapter.textbookPart && isChapterMode() && nextPathUnit(chapter);
    const nextRoute = nextUnit ? { kind: "unit", snapshot: unitLearningSnapshot(nextUnit) }
      : chapter.textbookPart ? foundationLearningRoute(studyScopeIdForChapter(chapter)) : null;
    const onPath = isChapterMode() && chapter.textbookPart && document.body.dataset.questPlay === "chapter";
    const nextDescriptor = nextRoute ? foundationRouteDescriptor(nextRoute) : null;
    const continuesSameUnit = nextRoute?.kind === "unit" &&
      nextRoute.snapshot?.chapter?.id === chapter.id;
    const nextActionLabel = onPath && nextUnit && !continuesSameUnit ? "次の単元へ" : continuesSameUnit
      ? nextDescriptor.button
      : nextRoute?.kind === "unit"
      ? `次の単元「${nextDescriptor.title}」へ`
      : nextDescriptor?.button || "";
    const previousFinished = state.finished;
    state.finished = true;
    if (isChapterMode()) delete state.questBookmarks[chapter.id];
    if (elements.answerDock) {
      elements.answerDock.hidden = true;
      document.body.classList.remove("has-answer-dock");
    }
    if (persist && !saveState()) {
      state.finished = previousFinished;
      render();
      setTodayCommandStatus(
        "テーマ完了を保存できませんでした。進捗はこの画面に加算していません。保存管理を確認して再試行してください。",
        true
      );
      return false;
    }
    const answeredCount = resultIds.filter(answeredToday).length;
    const correctCount = resultIds.filter(correctToday).length;
    const retainedForResult = resultIds.filter(isRetained).length;
    const chapterContactedCount = chapter.ids.filter(isContacted).length;
    const chapterRemainingCount = Math.max(0, chapter.ids.length - chapterContactedCount);
    showQuizResult((view) => {
      appendQuizMeta(
        view,
        `${onPath ? chapterContactedCount : answeredCount} / ${resultIds.length}`,
        isUnitPlanResult ? "読後セット完了" : onPath ? (chapterRemainingCount ? "単元の途中" : "単元クリア") : "テーマ完了"
      );
      const feedback = resultElement("section", { className: "feedback" });
      feedback.dataset.chapterResult = chapter.id;
      const grid = resultElement("dl", { className: "answer-grid" });
      if (isUnitPlanResult) {
        grid.append(
          resultDefinition("今回の読後", `${resultIds.length}問`),
          resultDefinition("今回解答", `${answeredCount}問`),
          resultDefinition("今回正解", `${correctCount}問`),
          resultDefinition("単元接触", `${chapterContactedCount} / ${chapter.ids.length}問`)
        );
      } else {
        grid.append(
          resultDefinition(onPath ? "単元の問題" : "テーマ問題", `${chapter.ids.length}問`),
          resultDefinition("本日解答", `${answeredCount}問`),
          resultDefinition("本日正解", `${correctCount}問`),
          resultDefinition("定着", `${retainedForResult}問`)
        );
      }
      feedback.append(
        resultElement("h3", { text: chapter.label }),
        resultElement("p", {
          className: "question-text",
          text: isUnitPlanResult
            ? chapterRemainingCount
              ? `今回の読後${resultIds.length}問を完了。この単元は残り${chapterRemainingCount}問です。`
              : "この単元の読後問題へすべて接触しました。次の未接触単元へ進めます。"
            : onPath ? `この単元で${chapterContactedCount} / ${chapter.ids.length}問に挑戦しました。` : "選択テーマの問題だけを完了。固定10問は変更していません。"
        }),
        grid
      );
      if (onPath && nextUnit) {
        const card = resultElement("div", { className: "chapter-upcoming" });
        const remaining = nextUnit.ids.filter((id) => !isContacted(id)).length;
        card.append(resultElement("strong", { text: nextUnit.topicLabel }),
          resultElement("small", { text: `${nextUnit.textbookLabel} p.${nextUnit.page}〜　残り${remaining}問` }));
        feedback.append(card);
      } else if (nextDescriptor) {
        const nextText = resultElement("p", { className: "explain-text" });
        nextText.append(resultElement("strong", { text: `${nextDescriptor.stage}：` }), document.createTextNode(`${nextDescriptor.title}。${nextDescriptor.text}`));
        feedback.append(nextText);
      }
      const actions = resultElement("div", { className: "finish-actions chapter-finish-actions" });
      if (nextDescriptor) {
        const nextButton = resultElement("button", { id: "chapterNextButton", className: "next-button chapter-next-button", text: nextActionLabel });
        nextButton.type = "button";
        actions.append(nextButton);
      }
      const secondaryActions = [
        ["chapterRetryButton", nextDescriptor ? "ghost-button" : "next-button", onPath ? "この単元をもう一度" : "このテーマをもう一度"],
        ["chapterDailyButton", "ghost-button", onPath ? "ホームへ戻る" : isUnitPlanResult ? "学習トップへ" : "固定10問へ戻る"]
      ];
      secondaryActions.forEach(([id, className, text]) => {
        const button = resultElement("button", { id, className, text });
        button.type = "button";
        actions.append(button);
      });
      feedback.append(actions);
      view.append(feedback);
    });
    const chapterNextButton = $("#chapterNextButton");
    if (chapterNextButton && nextDescriptor) {
      setRouteAction(chapterNextButton, nextDescriptor, nextActionLabel);
      chapterNextButton.addEventListener("click", () => runFoundationRouteAction(chapterNextButton, onPath));
    }
    $("#chapterRetryButton")?.addEventListener("click", () => {
      selectChapter(CHAPTERS.indexOf(chapter), { fromPath: onPath });
    });
    $("#chapterDailyButton")?.addEventListener("click", () => {
      if (onPath || (isUnitPlanResult && document.body.dataset.questView)) return window.TAKKEN_QUEST_HOME.open();
      state.runMode = "quest";
      state.chapterModeId = "";
      state.finished = false;
      state.answered = null;
      state.activeCutCheck = null;
      state.questCompletion = null;
      if (!saveState()) return;
      if (isUnitPlanResult) {
        render();
        elements.todayCommandPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
      } else {
        startDailyQuest();
      }
    });
    return true;
  }

  function showDailyQuestFinished({ persist = true } = {}) {
    const previousFinished = state.finished;
    state.finished = true;
    if (elements.answerDock) {
      elements.answerDock.hidden = true;
      document.body.classList.remove("has-answer-dock");
    }
    if (persist && !saveState()) {
      state.finished = previousFinished;
      render();
      setTodayCommandStatus(
        "日課完了を保存できませんでした。保存管理を確認して再試行してください。",
        true
      );
      return false;
    }

    const ids = dailyQuestIds();
    const answeredCount = dailyQuestDoneCount();
    const correctCount = dailyQuestClearCount();
    const reviewIds = ids.filter((id) => weaknessScore(id) > 0);
    showQuizResult((view) => {
      appendQuizMeta(view, `${answeredCount} / ${ids.length}`, state.daily.origin
        ? REVIEW_LABELS[state.questFocus] + "完了" : "今日のクエスト完了");
      const feedback = resultElement("section", { className: "feedback" });
      feedback.dataset.dailyQuestResult = todayKey();
      const grid = resultElement("dl", { className: "answer-grid" });
      grid.append(
        resultDefinition("出題", `${ids.length}問`),
        resultDefinition("解答", `${answeredCount}問`),
        resultDefinition("正解", `${correctCount}問`),
        resultDefinition("要復習", `${reviewIds.length}問`)
      );
      const actions = resultElement("div", { className: "finish-actions daily-finish-actions" });
      if (reviewIds.length && !elements.weakQuestButton.disabled) {
        const reviewButton = resultElement("button", {
          id: "dailyResultReviewButton",
          className: "next-button",
          text: elements.weakQuestButton.textContent
        });
        reviewButton.type = "button";
        actions.append(reviewButton);
      }
      if (remainingFirstPassCount() > 0) {
        const passButton = resultElement("button", {
          id: "dailyResultPassButton",
          className: reviewIds.length ? "ghost-button" : "next-button",
          text: "未接触を続ける"
        });
        passButton.type = "button";
        actions.append(passButton);
      }
      const homeButton = resultElement("button", {
        id: "dailyResultHomeButton",
        className: "ghost-button",
        text: "学習トップへ"
      });
      homeButton.type = "button";
      actions.append(homeButton);
      feedback.append(
        resultElement("h3", { text: "今日の学習を記録しました" }),
        grid,
        resultElement("p", {
          className: "explain-text",
          text: reviewIds.length
            ? "誤答・迷いは弱点へ残しています。解説を確認し、次回は根拠まで言えるか再テストします。"
            : "全問の解答完了。各問の解説は表示済みです。次は未接触を進めるか、学習トップへ戻れます。"
        }),
        actions
      );
      view.append(feedback);
    });
    $("#dailyResultReviewButton")?.addEventListener("click", () => {
      restoreDaily();
      state.questCompletion = null;
      jumpToWeakPoint();
    });
    $("#dailyResultPassButton")?.addEventListener("click", () => {
      restoreDaily();
      state.questCompletion = null;
      startFirstPass();
    });
    $("#dailyResultHomeButton")?.addEventListener("click", () => {
      if (document.body.dataset.questView) return window.TAKKEN_QUEST_HOME.open();
      state.finished = false;
      state.answered = null;
      state.activeCutCheck = null;
      state.questCompletion = null;
      if (!saveState()) return;
      render();
      elements.todayCommandPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
    return true;
  }

  function showFinished() {
    state.questCompletion = null;
    state.finished = true;
    if (elements.answerDock) {
      elements.answerDock.hidden = true;
      document.body.classList.remove("has-answer-dock");
    }
    saveState();
    const accuracy = state.attempts ? `${Math.round((state.correct / state.attempts) * 100)}%` : "-";
    const scopeState = scopeProgress();
    const allContacted = contactedCount() >= CURRICULUM_ORDER.length;
    const scopeComplete = scopeState.contacted >= scopeState.total;
    const finishText = scopeComplete
      ? `${scopeState.scope.shortLabel}${scopeState.total}問に一通り接触。`
      : `${scopeState.scope.shortLabel}の今回ルートを完走。`;
    const nextText = allContacted
      ? "翌日以降の固定10問で定着を確認し、全100問接触後は模試A・B・Cで本試験形式の演習へ進む。"
      : `次は翌日以降の固定10問で定着を確認する。1回の正解だけでは定着扱いにしない。`;
    showQuizResult((view) => {
      appendQuizMeta(view, `${scopeState.contacted} / ${scopeState.total}`, "完了");
      const feedback = resultElement("section", { className: "feedback" });
      const grid = resultElement("dl", { className: "answer-grid" });
      grid.append(
        resultDefinition("解答", `${state.attempts}問`),
        resultDefinition("範囲接触", `${scopeState.contacted}問`),
        resultDefinition("範囲定着", `${scopeState.retained}問`),
        resultDefinition("正解", `${state.correct}問`),
        resultDefinition("正答率", accuracy)
      );
      const actions = resultElement("div", { className: "finish-actions" });
      [["finishDailyButton", "next-button", "固定10問へ戻る"], ["finishResetButton", "ghost-button finish-reset", "全記録リセット"]].forEach(([id, className, text]) => {
        const button = resultElement("button", { id, className, text });
        button.type = "button";
        actions.append(button);
      });
      feedback.append(resultElement("h3", { text: "結果" }), grid, resultElement("p", { className: "explain-text", text: nextText }), actions);
      view.append(resultElement("p", { className: "question-text", text: finishText }), feedback);
    });
    $("#finishDailyButton")?.addEventListener("click", () => {
      if (document.body.dataset.questView) return startDailyQuest();
      state.runMode = "quest";
      state.chapterModeId = "";
      state.finished = false;
      saveState();
      const url = new URL(window.location.href);
      ["pass", "firstpass", "onepass"].forEach((key) => url.searchParams.delete(key));
      window.location.href = url.toString();
    });
    $("#finishResetButton").addEventListener("click", resetAll);
  }

  function resetAll() {
    if (!window.confirm(
      "学習進捗を全削除して最初からやり直す？\n" +
      "公式試験の接触記録だけは、初見判定を守るため残ります。"
    )) {
      return;
    }
    logStudyEvent("reset", {
      attempts: state.attempts,
      correct: state.correct,
      weakCount: weakIds().length
    });
    const preservedExposure = normalizeOfficialExamExposure(state.officialExamExposure);
    const previous = state;
    state = createState();
    state.officialExamExposure = preservedExposure;
    if (!saveState({ replace: true, preserveExposure: true })) {
      state = previous;
      return;
    }
    if (document.body.dataset.questView) window.TAKKEN_QUEST_HOME.showHome();
    FEEL?.clearHistory();
    window.TAKKEN_QUEST_MAP?.clearAchievements();
    window.location.reload();
  }

  function toggleMarked() {
    const id = currentId();
    if (state.marked[id]) {
      delete state.marked[id];
      delete state.autoMarked[id];
    } else {
      state.marked[id] = true;
      delete state.autoMarked[id];
    }
    saveState();
    logStudyEvent("mark", {
      id,
      marked: Boolean(state.marked[id]),
      manual: true
    });
    render();
  }

  function handleStorageSync(event) {
    if (event.storageArea !== localStorage) return;
    const leaseKey = `${STORAGE_ID}-save-lease`;
    // データの変更通知は、書き手が保存ロックを解放する前に届くことがある。
    if (event.key === leaseKey && !event.newValue) {
      const play = document.body.dataset.questPlay;
      if (play && !document.hidden && !localStorage.getItem(leaseKey)) updateTrainingVisibility(play);
      return;
    }
    if (event.key !== STORAGE_ID || !event.newValue) return;
    try {
      const rawRemote = JSON.parse(event.newValue);
      if (!rawRemote || typeof rawRemote !== "object" || Array.isArray(rawRemote)) {
        throw new Error("別タブのセーブ形式を確認できませんでした。");
      }
      if (protectNewerSchemaInOpenTab(rawRemote)) return;
      const remote = normalizeState(rawRemote);
      if (!STATE_SYNC?.mergeStatesDetailed) {
        syncBaseState = cloneStateForSync(remote);
        return;
      }
      const reconciliation = STATE_SYNC.mergeStatesDetailed(
        syncBaseState || state,
        state,
        remote
      );
      if (reconciliation.hasConflict) {
        lastSaveError = "別タブで異なる学習セッションが開始されました。このタブの回答は保持したまま、保存を停止しています。";
        setSaveTransferStatus(lastSaveError, true);
        renderSaveProtectionStatus();
        return;
      }
      const play = document.body.dataset.questPlay;
      const before = play && choiceKey(play);
      state = normalizeState(reconciliation.state);
      syncBaseState = cloneStateForSync(remote);
      lastSaveError = "";
      if (PUBLIC_STATIC_MODE) Object.assign(todayQuest, savedDailyQuest());
      applyQuestionBalance();
      setSaveTransferStatus("別タブの最新進捗を統合しました。");
      if (play && before !== choiceKey(play)) {
        window.TAKKEN_QUEST_HOME.showHome();
        const warning = $("#questSaveWarning");
        $("#questSaveRecovery").hidden = true;
        warning.querySelector("span").textContent = "別タブで学習が進みました。続きはホームから再開できます。";
        warning.hidden = false;
      } else if (play && !document.hidden && !localStorage.getItem(leaseKey)) {
        updateTrainingVisibility(play);
      }
      renderCurrentView();
    } catch (error) {
      lastSaveError = `別タブのセーブを統合できませんでした：${error?.message || "形式エラー"}`;
      setSaveTransferStatus(lastSaveError, true);
      renderSaveProtectionStatus();
    }
    return true;
  }

  function bindEvents() {
    document.querySelector("#rightsTransferStart")?.addEventListener("click", startRightsTransferQuiz);
    document.querySelector("#rightsTransferClose")?.addEventListener("click", () => document.querySelector("#rightsTransferDialog").close());
    elements.nextButton.addEventListener("click", nextQuestion);
    elements.dockNextButton?.addEventListener("click", nextQuestion);
    elements.dockExplainButton?.addEventListener("click", showFeedback);
    elements.dockUnsureButton?.addEventListener("click", () => {
      if (
        state.answered?.correct &&
        state.answered.confidence !== "unsure" &&
        state.answered.confidence !== "cuts"
      ) {
        setConfidence(currentId(), "unsure");
      }
    });
    elements.resetButton.addEventListener("click", resetAll);
    document.querySelectorAll("[data-study-nav]").forEach((button) => {
      button.addEventListener("click", () => navigateStudyMode(button.dataset.studyNav));
    });
    elements.markButton.addEventListener("click", toggleMarked);
    elements.dailyQuestButton?.addEventListener("click", leaveMockForDailyQuest);
    elements.todayCommandStartButton?.addEventListener("click", (event) => {
      if (event.currentTarget.dataset.routeAction) {
        runFoundationRouteAction(event.currentTarget);
        return;
      }
      if (runPassCommandAction(event.currentTarget)) return;
      leaveMockForDailyQuest();
      window.requestAnimationFrame(() =>
        elements.quizCard?.scrollIntoView({ block: "start", behavior: "smooth" })
      );
    });
    elements.todayCommandPracticalButton?.addEventListener("click", (event) => {
      if (runPassCommandAction(event.currentTarget)) return;
      startStudyScopePracticalReview();
    });
    elements.todayCommandCalculationButton?.addEventListener("click", openCalculationDrill);
    elements.todaySpacedReviewButton?.addEventListener("click", startSpacedReviewQuest);
    elements.missionMinutesStep?.addEventListener("click", () => {
      if (elements.missionMinutesStep.dataset.action === "practical") {
        startStudyScopePracticalReview();
        return;
      }
      if (elements.missionMinutesStep.dataset.action !== "minutes") return;
      elements.todayCommandPanel?.scrollIntoView({ block: "start", behavior: "smooth" });
      window.requestAnimationFrame(() => elements.missionMinutesInput?.focus());
    });
    elements.foundationRoutePrimaryButton?.addEventListener("click", (event) => {
      runFoundationRouteAction(event.currentTarget);
    });
    elements.foundationRoutePracticalButton?.addEventListener("click", (event) => {
      runFoundationRouteAction(event.currentTarget);
    });
    elements.officialDrillOpenButton?.addEventListener("click", openOfficialDrill);
    elements.officialDrillStartButton?.addEventListener("click", startOfficialDrill);
    elements.officialDrillQuestionLink?.addEventListener("click", (event) => {
      event.preventDefault();
      if (!startOfficialDrill()) return;
      const definition = officialDrillDefinitionFor(missionForDate(officialDrillDay()).officialDrill);
      if (definition?.questionUrl) {
        window.open(definition.questionUrl, "_blank", "noopener,noreferrer");
      }
    });
    elements.officialDrillForm?.addEventListener("change", () => saveOfficialDrillDraft());
    elements.officialDrillForm?.addEventListener("submit", submitOfficialDrill);
    elements.officialDrillPrevButton?.addEventListener("click", () => {
      const position = missionForDate(officialDrillDay()).officialDrill?.position || 0;
      moveOfficialDrill(position - 1);
    });
    elements.officialDrillNextButton?.addEventListener("click", () => {
      const position = missionForDate(officialDrillDay()).officialDrill?.position || 0;
      moveOfficialDrill(position + 1);
    });
    elements.officialDrillJumpSelect?.addEventListener("change", (event) => {
      moveOfficialDrill(Number(event.target.value));
    });
    elements.todayCommandReviewButton?.addEventListener("click", saveMissionReview);
    elements.todayReviewInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        saveMissionReview();
      }
    });
    elements.todayReviewTargets?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        saveMissionReview();
      }
    });
    elements.passQuestButton?.addEventListener("click", startFirstPass);
    elements.mockCaseButton?.addEventListener("click", () => startMock("case-form-2026-a"));
    elements.mockAButton?.addEventListener("click", () => startMock("reiwa-form-a"));
    elements.mockBButton?.addEventListener("click", () => startMock("reiwa-form-b"));
    elements.mockCButton?.addEventListener("click", () => startMock("reiwa-form-c"));
    elements.passBusinessAction?.addEventListener("click", (event) => runPassCommandAction(event.currentTarget));
    elements.passThemeAction?.addEventListener("click", (event) => runPassCommandAction(event.currentTarget));
    elements.passLawGateAction?.addEventListener("click", (event) => runPassCommandAction(event.currentTarget));
    elements.passMockAction?.addEventListener("click", (event) => runPassCommandAction(event.currentTarget));
    elements.questExamStart?.addEventListener("click", (event) => runPassCommandAction(event.currentTarget));
    elements.questExamResult?.addEventListener("click", () => {
      if (!state.mock.finalized || state.officialExamSession) return;
      rememberChapter();
      state.runMode = RUN_MODE_MOCK;
      state.chapterModeId = "";
      state.answered = null;
      showMockFinished();
      window.TAKKEN_QUEST_HOME.showChapter();
    });
    elements.examProfileSelect?.addEventListener("change", changeExamProfile);
    elements.restrictionExamStart?.addEventListener("click", () =>
      startSubjectSprint("restrictions", RESTRICTION_EXAM_SESSION_SIZE, "exam")
    );
    elements.restrictionPrecisionStart?.addEventListener("click", () =>
      startSubjectSprint("restrictions", RESTRICTION_PRECISION_SOURCE_IDS.length, "precision")
    );
    elements.restrictionMasteryTwenty?.addEventListener("click", () =>
      startSubjectSprint("restrictions", SUBJECT_SPRINT_RESTRICTIONS_SESSION_SIZE)
    );
    elements.restrictionAuthoredTwenty?.addEventListener("click", () =>
      startSubjectSprint("restrictions", SUBJECT_SPRINT_RESTRICTIONS_SESSION_SIZE, "authored")
    );
    elements.restrictionTopicOpen?.addEventListener("click", openRestrictionTopicPicker);
    elements.rightsMasteryTwenty?.addEventListener("click", () => startSubjectSprint("rights", RIGHTS_KNOCK_SESSION_SIZE, "knock"));
    elements.vocabularyStart?.addEventListener("click", () => startVocabularySession({ mode: "weak", size: "10" }));
    elements.vocabularyCustomStart?.addEventListener("click", () => startVocabularySession());
    elements.vocabularyMode?.addEventListener("change", renderVocabulary);
    elements.reformStart?.addEventListener("click", () => startReformSession({ mode: "weak", size: "10" }));
    elements.reformCustomStart?.addEventListener("click", () => startReformSession());
    [elements.reformMode, elements.reformTopic, elements.reformSize]
      .forEach((control) => control?.addEventListener("change", updateReformPreset));
    elements.rightsMasteryFresh?.addEventListener("click", () => startSubjectSprint("rights", RIGHTS_KNOCK_SESSION_SIZE, "untouched"));
    elements.rightsMasteryAll?.addEventListener("click", () => startSubjectSprint("rights", RIGHTS_KNOCK_SOURCE_IDS.length, "knock"));
    elements.rightsMasteryTopic?.addEventListener("change", renderRightsMastery);
    elements.rightsMasteryTopicStart?.addEventListener("click", () =>
      startSubjectSprint("rights", RIGHTS_KNOCK_SESSION_SIZE, elements.rightsMasteryTopic.value)
    );
    document.querySelectorAll("[data-subject-sprint]").forEach((button) => {
      button.addEventListener("click", () => startSubjectSprint(
        button.dataset.subjectSprint,
        Number(button.dataset.sessionSize) || 0,
        button.dataset.subjectSprintTopic || ""
      ));
      button.disabled = !SUBJECT_SPRINT_READY;
    });
    elements.weakQuestButton?.addEventListener("click", jumpToWeakPoint);
    elements.sprintButton?.addEventListener("click", toggleSprint);
    elements.codexBriefButton?.addEventListener("click", requestCodexBrief);
    elements.armoryButton?.addEventListener("click", forgeNextArmoryRank);
    elements.storageNoticeOpenBackup?.addEventListener("click", () => {
      dismissStorageNotice();
      focusStudyNavigationTarget(elements.publicModeNote, { focusSelector: "#saveExportButton" });
    });
    elements.storageNoticeDismiss?.addEventListener("click", () => {
      dismissStorageNotice();
      elements.publicModeNote?.querySelector("summary")?.focus({ preventScroll: true });
    });
    elements.saveExportButton?.addEventListener("click", exportSaveBackup);
    $("#questSaveBackup").addEventListener("click", downloadQuestRecovery);
    $("#questTempHome").addEventListener("click", () => {
      if (!lastSaveError || saveStoreSession.writeBlocked) return;
      const { questPlay, questPage } = document.body.dataset;
      if (!questPlay && questPage !== "calculationDrillPanel") return;
      pauseQuest(questPlay, questPage, true);
      window.TAKKEN_QUEST_HOME.showHome();
      showQuestRecovery("このタブで一時中断中です。閉じる前にJSONを保存してください。");
    });
    elements.saveShareButton?.addEventListener("click", shareSaveTransfer);
    elements.saveRestorePreviousButton?.addEventListener("click", restorePreviousSave);
    document.querySelectorAll("[data-restore-backup]").forEach(button => button.addEventListener("click", restorePreviousSave));
    elements.saveImportButton?.addEventListener("click", () => elements.saveImportInput?.click());
    elements.saveImportInput?.addEventListener("change", importSaveFile);
    elements.calculationDrillResetButton?.addEventListener("click", () => {
      if (["active", "retry"].includes(state.calculationDrill.stage) && state.calculationDrill.attempts &&
          !window.confirm("計算の途中位置をリセットして1問目から始めますか？ 解答履歴は残ります。")) return;
      startCalculationDrill();
    });
    elements.calculationDrillRestartButton?.addEventListener("click", startCalculationDrill);
    elements.calculationDrillExitButton?.addEventListener("click", exitCalculationDrill);
    elements.calculationDrillNextButton?.addEventListener("click", advanceCalculationDrill);
    elements.calculationDrillConfidence?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-calculation-confidence]");
      if (button) setCalculationConfidence(button.dataset.calculationConfidence);
    });
    elements.practicalDrillStartButton?.addEventListener("click", startPracticalDrill);
    elements.practicalDrillRestartButton?.addEventListener("click", restartPracticalDrill);
    elements.practicalDrillChangeButton?.addEventListener("click", changePracticalDrillSettings);
    elements.practicalDrillExitButton?.addEventListener("click", exitPracticalDrill);
    elements.practicalDrillNextButton?.addEventListener("click", advancePracticalDrill);
    elements.practicalDrillCancelButton?.addEventListener("click", pausePracticalDrill);
    elements.practicalDrillDiscardButton?.addEventListener("click", cancelPracticalDrill);
    elements.guaranteeSpecialStart?.addEventListener("click", startGuaranteeSpecialSession);
    elements.guaranteeSpecialFullStart?.addEventListener("click", () => startGuaranteeSpecialSession("full"));
    elements.postTrainingGuaranteeReview?.addEventListener("click", startGuaranteeSpecialSession);
    elements.postTrainingRestrictions?.addEventListener("click", () =>
      startSubjectSprint("restrictions", 20, elements.postTrainingRestrictions?.dataset.subjectSprintTopic || "")
    );
    elements.postTrainingBusiness?.addEventListener("click", startPostTrainingBusinessKnock);
    elements.postTrainingExam?.addEventListener("click", openPostTrainingExamRoute);
    elements.businessKnockStart?.addEventListener("click", startBusinessKnockSession);
    elements.businessArchiveKnockStart?.addEventListener("click", () => startBusinessKnockSession(0, { archive: true }));
    [elements.businessArchiveMode, elements.businessArchiveUnit, elements.businessArchiveSize]
      .filter(Boolean)
      .forEach((control) => control.addEventListener("change", renderBusinessArchive));
    elements.businessKnockFreshStart?.addEventListener("click", () => startBusinessKnockSession(20, { freshOnly: true }));
    [elements.businessKnockDifficulty, elements.businessKnockMode, elements.businessKnockUnit, elements.businessKnockSize]
      .filter(Boolean)
      .forEach((control) => control.addEventListener("change", updateBusinessKnockPresetFromControls));
    elements.practicalDrillScope?.addEventListener("change", renderPracticalDrillLauncher);
    elements.practicalDrillSize?.addEventListener("change", renderPracticalDrillLauncher);
    elements.practicalDrillForecast?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-practical-forecast]");
      if (button) setPracticalForecast(button.dataset.practicalForecast);
    });
    elements.practicalGroundingChecklist?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-practical-grounding]");
      if (button) togglePracticalGrounding(button.dataset.practicalGrounding);
    });
    elements.practicalDrillConfidence?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-practical-confidence]");
      if (button) setPracticalConfidence(button.dataset.practicalConfidence);
    });
    elements.businessMasteryPrimary?.addEventListener("click", startBusinessMasterySession);
    elements.businessMasteryFull?.addEventListener("click", () =>
      startBusinessFullScoreSession({ size: BUSINESS_FULLSCORE_EXPECTED_QUESTIONS, fullScan: true })
    );
    elements.businessMasteryGrid?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-business-mastery-unit]");
      if (!button) return;
      const unitId = button.dataset.businessMasteryUnit;
      if (resumeActiveLearningSession("business")) return;
      const chapter = businessFoundationChapters().find((item) => item.id === unitId);
      if (!chapter) return;
      if (chapter.ids.some((id) => !isRetained(id))) {
        startBusinessFoundationUnit(unitId);
      } else {
        startBusinessFullScoreSession({ unitId, fullScan: true });
      }
    });
    elements.missionMinutesButton?.addEventListener("click", saveMissionMinutes);
    elements.missionMinutesInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        saveMissionMinutes();
      }
    });
    elements.officialExamAttemptType?.addEventListener("change", renderPassPlan);
    elements.officialExamId?.addEventListener("change", renderPassPlan);
    elements.officialExamQuestionLink?.addEventListener("click", (event) => {
      if (state.officialExamSession) return;
      event.preventDefault();
      const profile = normalizeExamProfile(state.examProfile);
      setOfficialExamStatus(
        `初見証跡を守るため、先に${examProfileDurationMinutes(profile)}分計測を開始してください。開始時に露出記録を保存してからPDFを開けます。`,
        true
      );
    });
    elements.officialExamStartButton?.addEventListener("click", startOfficialExam);
    elements.officialExamSessionForm?.addEventListener("change", () => {
      saveOfficialExamDraft();
    });
    elements.officialExamSessionForm?.addEventListener("submit", submitOfficialExam);
    elements.officialExamAbandonButton?.addEventListener("click", abandonOfficialExam);
    elements.officialExamPrevButton?.addEventListener("click", () => {
      moveOfficialExam((state.officialExamSession?.position || 0) - 1);
    });
    elements.officialExamNextButton?.addEventListener("click", () => {
      moveOfficialExam((state.officialExamSession?.position || 0) + 1);
    });
    elements.officialExamJumpSelect?.addEventListener("change", (event) => {
      moveOfficialExam(Number(event.target.value));
    });
    elements.officialExamManualForm?.addEventListener("submit", recordOfficialExam);
    elements.chapterSelect?.addEventListener("change", (event) => {
      selectChapter(Number(event.target.value));
    });
    elements.studyScopeSelect?.addEventListener("change", (event) => {
      setStudyScope(String(event.target.value));
    });
    elements.weakButton?.addEventListener("click", jumpToWeakPoint);
    elements.progressDrawerLink?.addEventListener("click", () => {
      if (elements.progressDrawer) elements.progressDrawer.open = true;
    });
    window.addEventListener("keydown", (event) => {
      if (saveStoreSession.writeBlocked) return;
      // ホームの裏にある単元へ解答を送らない。レッスンは answer-check.js で処理する。
      if (event.defaultPrevented || document.body.dataset.questView || document.querySelector(".feel-result, .quest-map")) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest(".rule-feedback")) return;
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLButtonElement
      ) {
        return;
      }
      if (!state.answered && ["1", "2", "3", "4"].includes(event.key)) {
        answer(Number(event.key) - 1);
      }
      if (state.answered && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        nextQuestion();
      }
    });
    window.addEventListener("storage", handleStorageSync);
    window.addEventListener("takken:before-pwa-update", (event) => {
      // Persist in-memory edits (including a remote merge) before leaving.
      // Future-schema protection must still allow recovery into the new app.
      if (saveStoreSession.writeBlocked) return;
      const saved = saveState();
      if (!saved && !saveStoreSession.writeBlocked) event.preventDefault();
    });
  }

  function configurePublicStaticMode() {
    if (!PUBLIC_STATIC_MODE) return;
    if (elements.codexBriefButton) {
      elements.codexBriefButton.hidden = true;
    }
    if (elements.codexBriefLink) {
      elements.codexBriefLink.hidden = true;
    }
    if (elements.coachText) {
      elements.coachText.textContent =
        "正誤・弱点・EXPはこの端末のブラウザ内だけに保存されます。";
    }
    setLogStatus(false, "この端末に保存");
  }

  bindEvents();
  configurePublicStaticMode();
  window.TAKKEN_USAGE_COUNTS?.open();
  void consumeSaveTransferHash();
  window.addEventListener("hashchange", consumeSaveTransferHash);
  window.setInterval(() => {
    tickSprint();
    tickMockTimer();
    renderOfficialDrillTimer();
    renderOfficialExamTimer();
    renderPracticalDrillTimer();
    checkDayRollover();
  }, 1000);
  const hasMockResult = isMockMode() && state.mock.finalized;
  const hasChapterResult = isChapterMode() && state.finished;
  const hasQuestResult = Boolean(activeQuestCompletion());
  if (state.finished && !hasMockResult && !hasChapterResult && !hasQuestResult) {
    state.finished = false;
    saveState();
  }
  renderCurrentView();
  showStorageNotice();
  document.addEventListener("click", requestStorageOnFirstClick, true);
  focusCurrentPracticalContext();
  applySaveWriteProtection();
  void (async () => {
    await checkStudyServer();
    await syncCentralProgress();
    await loadTodayQuest();
    initializing = false;
    grantQuestCompletionIfEarned();
    renderCurrentView();
    focusCurrentPracticalContext();
    applySaveWriteProtection();
  })();
})();
