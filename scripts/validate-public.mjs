import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import browserAudits from "./run-browser-audits.cjs";
import "../Audit-TakkenUsageCounts.cjs";

const root = new URL("../", import.meta.url);
const rootPath = fileURLToPath(root);
const text = (path) => readFileSync(new URL(path, root), "utf8");
const required = [
  "index.html",
  "manifest.webmanifest",
  "release-integrity.json",
  "pwa-runtime.js",
  "service-worker.js",
  "Audit-TakkenPwaOffline.cjs",
  "Audit-TakkenPwaUpgrade.cjs",
  "Audit-TakkenFutureSaveUi.cjs",
  "Audit-TakkenSaveLeaseRaceUi.cjs",
  "Audit-TakkenAccessibilityUi.cjs",
  "Audit-TakkenReleaseIntegrity.js",
  "Audit-TakkenCurrentLawSources.js",
  "Audit-TakkenReiwaExamBank.js",
  "Audit-TakkenReiwaQuestionView.js",
  "Audit-TakkenReiwaExamUi.cjs",
  "Audit-TakkenCaseExamBank.js",
  "Audit-TakkenCaseExamUi.cjs",
  "case-exam-rights.js", "case-exam-restrictions.js", "case-exam-tax-other.js", "case-exam-business.js", "case-exam-bank.js",
  "scripts/assemble-site.mjs",
  "scripts/generate-rule-pages.mjs",
  "Audit-TakkenRulePages.mjs",
  "Audit-TakkenRulePagesUi.cjs",
  "scripts/release-integrity.cjs",
  "scripts/update-release-integrity.mjs",
  "scripts/verify-deployed-browser.cjs",
  "styles.css",
  "reiwa-exam.css",
  "app.js",
  "reform-2026-bank.js", "reform-2026-queue.js", "Audit-TakkenReform2026.js", "Audit-TakkenReform2026Ui.cjs",
  "current-law-source-ledger.js",
  "reiwa-exam-bank.js",
  "reiwa-question-view.js",
  "restrictions-supplement-bank.js",
  "restrictions-cases-city-land.js", "restrictions-cases-building-readjustment.js", "restrictions-cases-agriculture-fill.js", "restrictions-authored-bank.js",
  "tax-cases-v59.js", "tax-authored-bank.js",
  "Audit-TakkenRestrictionsAuthored.js", "Audit-TakkenRestrictionsAuthoredUi.cjs",
  "subject-sprint-bank.js",
  "exam-plan.js",
  "spaced-review.js",
  "rule-cards.js", "rule-transfer-questions.js", "Audit-TakkenRuleCards.js", "Audit-TakkenRuleCardsUi.cjs",
  "pass-readiness.js",
  "exam-daily-coverage.js", "rights-transfer-bank.js", "Audit-TakkenDailyCoverage.js", "Audit-TakkenDailyCoverageUi.cjs",
  "exam-current-year-2026.js",
  "official-topic-map.js",
  "business-mastery.js",
  "business-knock.js",
  "business-hard-front.js", "business-hard-contracts.js", "business-hard-practice.js",
  "business-fresh-front.js", "business-fresh-contracts.js", "business-fresh-practice.js", "business-hard-bank.js",
  "Audit-TakkenBusinessHardBank.js",
  "business-pace.js",
  "business-fullscore-supplement.js",
  "business-fullscore-bank.js",
  "guarantee-association-drill.js",
  "practical-question-bank.js",
  "calculation-drill.js",
  "official-exam-data.js",
  "official-law-baseline.js",
  "save-store.js",
  "save-transfer.js",
  "state-sync.js",
  "reward-system.js",
  "feel.js",
  "Audit-TakkenFeel.js",
  "quest-map.js",
  "quest-home.js",
  "answer-check.js",
  "quest-home.css",
  "assets/fonts/quest-serif.woff2", "assets/fonts/OFL.txt",
  "assets/quest/hero.webp", "assets/quest/hero-wide.webp",
  "assets/quest/map-business.webp", "assets/quest/map-rights.webp", "assets/quest/map-restrictions.webp", "assets/quest/map-tax.webp",
  "Audit-TakkenQuestMap.js",
  "usage-counter.js",
  "Audit-TakkenUsageCounter.js",
  "question-bank.js",
  "question-balance.js",
  "exam-blueprint.js",
  "exam-question-core.js",
  "exam-questions-rights.js",
  "exam-questions-restrictions.js",
  "exam-questions-tax-other.js",
  "exam-questions-business.js",
  "Audit-TakkenChapter2Range.js",
  "Audit-TakkenChapter2RangeUi.cjs",
  "Audit-TakkenTextbookRanges.js",
  "Audit-TakkenTextbookRangesUi.cjs",
  "Audit-TakkenQuestionQuality.js",
  "Audit-TakkenUnderstandingDepth.js",
  "Audit-TakkenUnderstandingDepthUi.cjs",
  "Audit-Takken2026Coverage.js",
  "Audit-TakkenPracticalVariations.js",
  "Audit-TakkenPracticalVariationsUi.cjs",
  "Audit-TakkenOfficialDrill.js",
  "Audit-TakkenOfficialExamData.js",
  "Audit-TakkenSaveStore.js",
  "Audit-TakkenCalculationDrill.js",
  "Audit-TakkenLearningArchitecture.js",
  "Audit-TakkenLearningArchitectureUi.cjs",
  "Audit-TakkenChapterModeUi.cjs",
  "Audit-TakkenPassPlanUi.cjs",
  "Audit-TakkenPassLoopV12Ui.cjs",
  "Audit-TakkenBusinessMastery.js",
  "Audit-TakkenBusinessKnock.js",
  "Audit-TakkenBusinessMasteryUi.cjs",
  "Audit-TakkenStatementReviewUi.cjs",
  "Audit-TakkenBalancedExplanationUi.cjs",
  "Audit-TakkenBusinessKnockUi.cjs",
  "Audit-TakkenBusinessPace.js",
  "Audit-TakkenBusinessFullScoreSupplement.js",
  "Audit-TakkenBusinessFullScoreBank.js",
  "Audit-TakkenGuaranteeAssociationDrill.js",
  "Audit-TakkenGuaranteeAssociationDrillUi.cjs",
  "Audit-TakkenOfficialLawBaseline.js",
  "Audit-TakkenStateSync.js",
  "Audit-TakkenRestrictionsSupplement.js",
  "Audit-TakkenSubjectSprintBank.js",
  "Audit-TakkenSubjectSprintUi.cjs",
  "Audit-TakkenRestrictionMasteryUi.cjs",
  "Audit-TakkenPassReadiness.js",
  "Audit-TakkenPassReadinessUi.cjs",
  "Audit-TakkenExamCurrentYear2026.js",
  "Audit-TakkenOfficialTopicMap.js",
  "scripts/verify-deployed-page.mjs",
  "README.md",
];

for (const path of required) {
  assert.ok(existsSync(new URL(path, root)), `missing required file: ${path}`);
}

const index = text("index.html");
const app = text("app.js");
const manifest = text("manifest.webmanifest");
const readme = text("README.md");
const pagesWorkflow = text(".github/workflows/pages.yml");
const ciWorkflow = text(".github/workflows/ci.yml");
browserAudits.validateRegistry();
const ciBrowserAudits = browserAudits.SHARDS.flatMap(shard => browserAudits.selectShard(shard));
assert.deepEqual([...ciBrowserAudits].sort(), [...browserAudits.AUDITS].sort(), "CI shards must run the complete browser registry exactly once");
const assertCiBrowserAudit = file => assert.ok(ciBrowserAudits.includes(file), `missing CI browser audit: ${file}`);
assertCiBrowserAudit("Audit-TakkenRuleCardsUi.cjs");
assertCiBrowserAudit("Audit-TakkenRulePagesUi.cjs");
assert.ok(index.indexOf("rule-cards.js?v=") < index.indexOf("rule-transfer-questions.js?v="));
assert.ok(index.indexOf("rule-transfer-questions.js?v=") < index.indexOf("app.js?v="));
for (const script of ["rule-cards.js", "rule-transfer-questions.js"]) {
  assert.ok(index.includes(`${script}?v=`), `missing runtime dependency: ${script}`);
  assert.ok(text("service-worker.js").includes(`"${script}"`), `missing offline asset: ${script}`);
}

assert.match(index, /name="takken-runtime" content="public-static"/);
assert.match(index, /manifest\.webmanifest\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /pwa-runtime\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(text("service-worker.js"), /const VERSION = "20270101-quest-subjects-a1fdbd7601d9"/);
assert.match(manifest, /quest-icon-192\.png\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(manifest, /quest-icon-512\.png\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(app, /const PUBLIC_STATIC_MODE/);
assert.match(app, /function publicTodayQuest/);
assert.match(app, /const DEFAULT_STUDY_SCOPE = "business"/);
assert.match(app, /function focusedQuestPlan/);
assert.match(app, /function isRetained/);
assert.match(app, /function legacyProgress/);
assert.match(app, /旧問題アーカイブ（現行の定着判定外）/);
assert.match(app, /参考用・定着判定外　解答済/);
assert.match(app, /function renderQuestionPrompt/);
assert.match(app, /function showDailyQuestFinished/);
assert.match(app, /function rollbackFailedAnswer/);
assert.match(app, /normalizedComprehensionDayKeys\(stats\)\.length < 2/);
assert.match(app, /SPACED_REVIEW\.reviewSlots\(dueIds\.length, newPool\.length, DAILY_TARGET\)/);
assert.match(app, /const CURRICULUM_ORDER/);
assert.match(app, /const TEXTBOOK_IDS/);
assert.match(app, /function textbookIdsForSections/);
assert.match(app, /const RUN_MODE_MOCK = "mock"/);
assert.match(app, /const RUN_MODE_CHAPTER = "chapter"/);
assert.match(app, /function showChapterFinished/);
assert.match(app, /function showMockFinished/);
assert.match(app, /function renderPassPlan/);
assert.match(app, /function renderTodayCommand/);
assert.match(app, /function renderPassReadinessCard/);
assert.match(app, /TAKKEN_PASS_READINESS/);
assert.match(app, /TAKKEN_SUBJECT_SPRINT_BANK/);
assert.match(app, /TAKKEN_EXAM_CURRENT_YEAR_2026/);
assert.match(app, /TAKKEN_OFFICIAL_TOPIC_MAP/);
assert.match(app, /function foundationLearningRoute/);
assert.match(app, /function renderFoundationRoutePanel/);
assert.match(app, /function startPracticalDrillForUnit/);
assert.match(index, /id="practicalDrillSaveError"/);
assert.match(app, /function showPracticalDrillSaveError/);
assert.match(app, /function practicalStatementReviewData/);
assert.match(app, /function practicalStatementReviewStep/);
assert.match(app, /各記述を1つずつ判定/);
assert.match(text("styles.css"), /\.practical-statement-review-card/);
assert.match(text("business-fullscore-bank.js"), /function sourceStatementExplanations/);
assert.match(app, /const PRACTICAL_SESSION_SIZES = Object\.freeze\(\[4, 10, 20, 45\]\)/);
assert.match(app, /const STATE_SCHEMA_VERSION = 20/);
assert.match(index, /id="reformPanel"/);
assert.match(index, /id="reformStart"/);
assert.match(index, /id="reformCustomStart"/);
assert.match(index, /id="reformMode"/);
assert.match(index, /id="reformTopic"/);
assert.match(index, /id="reformSize"/);
assert.ok(index.indexOf("reform-2026-bank.js?v=") > -1 && index.indexOf("reform-2026-bank.js?v=") < index.indexOf("app.js?v="));
assert.ok(index.indexOf("reform-2026-queue.js?v=") > index.indexOf("business-mastery.js?v=") && index.indexOf("reform-2026-queue.js?v=") < index.indexOf("app.js?v="), "reform queue must load after mastery and before app");
assert.match(app, /const BUSINESS_FULLSCORE_EXPECTED_QUESTIONS = 134/);
assert.match(app, /const OFFICIAL_EXAM_EVIDENCE_VERSION = 3/);
assert.match(app, /const OFFICIAL_DAILY_DRILL_DEFINITIONS/);
assert.match(app, /2025-balanced-c-v1/);
assert.match(app, /const OFFICIAL_DRILL_EVIDENCE_VERSION = 3/);
assert.match(app, /data-confidence-question/);
assert.match(app, /function officialPracticeStats/);
assert.match(app, /function restorePreviousSave/);
assert.match(app, /function submitOfficialDrill/);
assert.match(app, /function normalizeOfficialDrill/);
assert.match(app, /function saveMissionReview/);
assert.match(app, /function recordOfficialExam/);
assert.match(app, /function normalizeOfficialExamHistory/);
assert.match(app, /const DAILY_STUDY_MINUTES = 90/);
assert.match(app, /正誤・正解肢・解説は\$\{mockQuestionIds\(\)\.length\}問終了後/);
assert.match(app, /function examProfileTimeAllocation/);
assert.match(index, /id="passTimeAllocation"/);
assert.doesNotMatch(
  app.match(/function publicTodayQuest\(\) \{[\s\S]*?\n  \}/)?.[0] || "",
  /Math\.random|seed|shuffle/i,
);
assert.match(app, /この端末に保存/);
assert.match(app, /consumeSaveTransferHash/);
assert.match(app, /shareSaveTransfer/);
assert.match(index, /id="saveExportButton"/);
assert.match(index, /id="saveShareButton"/);
assert.match(index, /id="saveRestorePreviousButton"/);
assert.match(index, /id="saveProtectionStatus"/);
assert.match(index, /id="saveImportInput"/);
assert.match(index, /id="saveImportButton"/);
assert.match(index, /JSON保存・共有/);
assert.match(index, /別端末へ渡す/);
assert.match(index, /自動同期されません/);
assert.match(index, /id="mockAButton"/);
assert.match(index, /id="mockBButton"/);
assert.match(index, /id="studyScopeSelect"/);
assert.match(index, /id="passPlanPanel"/);
assert.match(index, /id="passReadinessCard"/);
assert.match(index, /id="restrictionMasteryPanel"/);
assert.match(index, /id="restrictionExamStart"/);
assert.match(index, /data-practical-forecast="guess"/);
assert.match(index, /法令基準日：2026年4月1日/);
assert.match(index, /本試験を意識した8問配分/);
assert.doesNotMatch(index, /直近本試験型/);
assert.match(index, /id="passReadinessStatus"/);
assert.match(index, /id="todayCommandPanel"/);
assert.match(index, /id="todayReviewInput"/);
assert.match(index, /id="themeDrawer"/);
assert.match(index, /id="progressDrawer"/);
assert.match(index, /id="dailyMissionStatus"/);
assert.match(index, /id="officialExamSessionForm"/);
assert.match(index, /id="officialExamManualForm"/);
assert.match(index, /id="officialLawNotice"/);
assert.doesNotMatch(index, /id="officialExamLawChecked"/);
assert.match(index, /id="officialExamHistory"/);
assert.doesNotMatch(index, /href="https:\/\/www\.retio\.or\.jp\/exam\/past_ques_ans\/other\//);
assert.match(index, /id="officialDrillOpenButton"/);
assert.match(index, /id="officialDrillQuestionLink"/);
assert.match(index, /id="officialDrillAnswerGrid"/);
assert.match(index, /id="officialPracticeCoverageStatus"/);
assert.match(index, /id="textbookCoverageStatus"/);
assert.match(index, /id="textbookRetentionStatus"/);
assert.match(index, /全4章・45単元/);
assert.match(index, /id="calculationDrillPanel"/);
assert.match(index, /id="todayCommandCalculationButton"/);
assert.match(index, /id="calculationDrillExitButton"/);
assert.match(index, /id="practicalDrillPanel"/);
assert.match(index, /id="foundationRouteTitle"/);
assert.match(index, /id="foundationRouteContext"/);
assert.match(index, /id="foundationRoutePrimaryButton"/);
assert.match(index, /id="foundationUnitsProgress"/);
assert.match(index, /id="foundationGateStatus"/);
assert.match(index, /分野別の振り返り/);
assert.match(index, /id="todayCommandPracticalButton"/);
assert.match(index, /id="practicalDrillChangeButton"/);
assert.match(index, /id="practicalDrillExitButton"/);
assert.match(index, /id="practicalDrillDiscardButton"/);
assert.match(index, /id="businessMasteryPanel"/);
assert.match(index, /id="businessMasteryPrimary"/);
assert.match(index, /id="businessMasteryFull"/);
assert.match(index, /id="businessKnockPanel"/);
assert.match(index, /id="businessKnockDifficulty"/);
assert.ok(index.indexOf("business-hard-bank.js?v=") < index.indexOf("app.js?v="));
for (const file of ["business-fresh-front.js", "business-fresh-contracts.js", "business-fresh-practice.js"]) {
  assert.ok(index.indexOf(`${file}?v=`) > -1 && index.indexOf(`${file}?v=`) < index.indexOf("business-hard-bank.js?v="), `${file} must load before its adapter`);
}
assert.match(index, /id="businessKnockStart"/);
assert.match(index, /id="guaranteeSpecialCard"/);
assert.match(index, /id="guaranteeSpecialStart"/);
assert.match(index, /id="guaranteeSpecialFullStart"/);
assert.match(index, /id="guaranteeSpecialRetained"/);
assert.match(index, /id="guaranteeSpecialWeakness"/);
assert.match(index, /満点圏（アプリ内判定）/);
assert.match(index, /公式20問シートを開く/);
assert.match(index, /① 宅建業法を固める/);
assert.match(index, /② 第2分冊・権利関係を固める/);
assert.match(index, /③ 法令・税その他へ進む/);
assert.match(index, /④ 全分野を混ぜる/);
assert.match(index, /styles\.css\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /reiwa-exam\.css\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /current-law-source-ledger\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /reiwa-exam-bank\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /reiwa-question-view\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.ok(
  index.indexOf("current-law-source-ledger.js") < index.indexOf("reiwa-exam-bank.js")
    && index.indexOf("reiwa-exam-bank.js") < index.indexOf("reiwa-question-view.js")
    && index.indexOf("reiwa-question-view.js") < index.indexOf("app.js"),
  "Reiwa current-law sources, bank, and view must load before the app",
);
assert.match(index, /restrictions-supplement-bank\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /subject-sprint-bank\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.ok(
  index.indexOf("restrictions-supplement-bank.js") < index.indexOf("subject-sprint-bank.js"),
  "restrictions supplement must load before the subject sprint bank",
);
const restrictionAssets = ["restrictions-cases-city-land.js", "restrictions-cases-building-readjustment.js", "restrictions-cases-agriculture-fill.js", "restrictions-authored-bank.js", "subject-sprint-bank.js"];
for (const [position, asset] of restrictionAssets.entries()) {
  assert.ok(index.includes(`${asset}?v=`), `missing authored restriction dependency: ${asset}`);
  if (position) assert.ok(index.indexOf(restrictionAssets[position - 1]) < index.indexOf(asset), `authored dependency order: ${asset}`);
}
assert.match(index, /pass-readiness\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /exam-current-year-2026\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /official-topic-map\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /business-mastery\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /business-knock\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /business-pace\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /business-fullscore-supplement\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /business-fullscore-bank\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /guarantee-association-drill\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /practical-question-bank\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /calculation-drill\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /app\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /save-store\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /official-exam-data\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /official-law-baseline\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /state-sync\.js\?v=20270101-quest-subjects-a1fdbd7601d9/);
assert.match(index, /save-transfer\.js/);
assert.doesNotMatch(index, /href="\.\/study-state\//);
assert.doesNotMatch(index, /understanding-system\.js/);
assert.doesNotMatch(app, /TEACHBACK_MIN_LENGTH|submitUnderstandingChoice|updateTeachback/);
assert.match(app, /title\.textContent = "こう解く"/);
assert.match(app, /label: "見る条件"/);
assert.match(app, /label: "使う根拠"/);
assert.match(app, /この問題への当てはめ/);
assert.match(app, /解答・進捗をこの端末へ自動保存済み/);
assert.match(app, /normalizedComprehensionDayKeys/);
assert.match(app, /誤答・根拠なし.*1行化/);
assert.match(app, /reviewNote/);
assert.match(app, /function buildRestrictionExamQueue/);
assert.match(app, /guessAnswers/);
assert.match(app, /function completeRestrictionExamResult/);
assert.match(app, /targetGroundedCorrect: RESTRICTION_EXAM_TARGET_GROUNDED/);
assert.match(app, /elapsedMs <= RESTRICTION_EXAM_TARGET_MS/);

const localReferencePattern = /\b(?:href|src)="([^"]+)"/g;
for (const [, reference] of index.matchAll(localReferencePattern)) {
  if (!reference || reference.startsWith("#") || /^[a-z]+:/i.test(reference)) {
    continue;
  }
  const localPath = reference.split(/[?#]/, 1)[0];
  assert.ok(
    existsSync(new URL(localPath, root)),
    `missing local href/src target: ${reference}`,
  );
}

assert.match(readme, /市販教材本文・市販問題文・公式過去問本文は転載していません/);
assert.match(readme, /localStorage/);
assert.match(readme, /URLフラグメント/);
assert.match(readme, /JSON保存・共有/);
assert.match(readme, /別端末へ渡す/);
assert.match(pagesWorkflow, /node Audit-TakkenSaveTransfer\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenSaveStore\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenOfficialDrill\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenOfficialExamData\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenCalculationDrill\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenFullExam\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenChapter2Range\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenTextbookRanges\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenQuestionQuality\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenExplanationMastery\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenUnderstandingDepth\.js/);
assert.match(pagesWorkflow, /node Audit-Takken2026Coverage\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenPracticalVariations\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenLearningArchitecture\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenBusinessFullScoreSupplement\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenBusinessFullScoreBank\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenBusinessKnock\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenBusinessPace\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenOfficialLawBaseline\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenStateSync\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenRestrictionsSupplement\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenSubjectSprintBank\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenPassReadiness\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenExamCurrentYear2026\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenOfficialTopicMap\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenReleaseIntegrity\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenCurrentLawSources\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenReiwaExamBank\.js/);
assert.match(pagesWorkflow, /node Audit-TakkenReiwaQuestionView\.js/);
assert.match(ciWorkflow, /node Audit-TakkenReiwaExamBank\.js/);
assert.match(ciWorkflow, /node Audit-TakkenReiwaQuestionView\.js/);
assert.match(ciWorkflow, /node Audit-TakkenCurrentLawSources\.js/);
assert.match(pagesWorkflow, /node scripts\/verify-deployed-page\.mjs/);
assert.match(pagesWorkflow, /node scripts\/verify-deployed-browser\.cjs/);
assert.match(pagesWorkflow, /playwright@1\.62\.1/);
assert.match(pagesWorkflow, /20270101-quest-subjects-a1fdbd7601d9/);
assert.match(pagesWorkflow, /node scripts\/assemble-site\.mjs/);
assert.match(ciWorkflow, /node Audit-TakkenBrowserCi\.js/);
assert.match(ciWorkflow, /node Audit-TakkenReform2026\.js/);
assertCiBrowserAudit("Audit-TakkenReform2026Ui.cjs");
assert.match(ciWorkflow, /node scripts\/run-browser-audits\.cjs --shard "\$TAKKEN_AUDIT_SHARD"/);
assertCiBrowserAudit("Audit-TakkenTaxAuthoredUi.cjs");
assertCiBrowserAudit("Audit-TakkenPwaOffline.cjs");
assertCiBrowserAudit("Audit-TakkenSaveLeaseRaceUi.cjs");
assertCiBrowserAudit("Audit-TakkenPwaUpgrade.cjs");
assertCiBrowserAudit("Audit-TakkenFutureSaveUi.cjs");
assertCiBrowserAudit("Audit-TakkenAccessibilityUi.cjs");
assert.match(ciWorkflow, /node Audit-TakkenReleaseIntegrity\.js/);
assert.doesNotMatch(pagesWorkflow, /\bcp\b[^\n]*_site\//, "asset assembly must derive the release files from HTML references");
assert.match(ciWorkflow, /node Audit-TakkenUnderstandingDepth\.js/);
assert.match(ciWorkflow, /node Audit-TakkenBusinessMastery\.js/);
assertCiBrowserAudit("Audit-TakkenStatementReviewUi.cjs");
assertCiBrowserAudit("Audit-TakkenBalancedExplanationUi.cjs");
assert.match(ciWorkflow, /node Audit-TakkenBusinessKnock\.js/);
assertCiBrowserAudit("Audit-TakkenBusinessKnockUi.cjs");
assert.match(ciWorkflow, /node Audit-TakkenBusinessFullScoreSupplement\.js/);
assert.match(ciWorkflow, /node Audit-TakkenBusinessFullScoreBank\.js/);
assert.match(ciWorkflow, /node Audit-TakkenBusinessPace\.js/);
assert.match(ciWorkflow, /node Audit-TakkenOfficialLawBaseline\.js/);
assert.match(ciWorkflow, /node Audit-TakkenStateSync\.js/);
assert.match(ciWorkflow, /node Audit-TakkenRestrictionsSupplement\.js/);
assert.match(ciWorkflow, /node Audit-TakkenSubjectSprintBank\.js/);
assertCiBrowserAudit("Audit-TakkenSubjectSprintUi.cjs");
assertCiBrowserAudit("Audit-TakkenRestrictionMasteryUi.cjs");
assert.match(ciWorkflow, /node Audit-TakkenPassReadiness\.js/);
assertCiBrowserAudit("Audit-TakkenPassReadinessUi.cjs");
assertCiBrowserAudit("Audit-TakkenCalculationDrillUi.cjs");
assertCiBrowserAudit("Audit-TakkenPassPlanUi.cjs");
assertCiBrowserAudit("Audit-TakkenPassLoopV12Ui.cjs");
assert.match(ciWorkflow, /static:[\s\S]*browser:[\s\S]*needs: static[\s\S]*validate:[\s\S]*needs:[\s\S]*- static[\s\S]*- browser/);
assert.match(ciWorkflow, /node Audit-TakkenExamCurrentYear2026\.js/);
assert.match(ciWorkflow, /node Audit-TakkenOfficialTopicMap\.js/);
assert.match(ciWorkflow, /node Audit-Takken2026Coverage\.js/);
assertCiBrowserAudit("Audit-TakkenReiwaExamUi.cjs");
assert.doesNotMatch(ciWorkflow, /node Audit-TakkenRuleChoiceAmbiguity\.js/);

const serviceWorker = text("service-worker.js");
assert.ok(serviceWorker.includes('"reform-2026-bank.js"'), "reform bank must be available offline");
for (const reiwaAsset of [
  "reiwa-exam.css",
  "current-law-source-ledger.js",
  "reiwa-exam-bank.js",
  "reiwa-question-view.js",
]) {
  assert.match(serviceWorker, new RegExp(`"${reiwaAsset.replace(/\\./g, "\\\\.")}"`));
}
assert.ok(
  serviceWorker.indexOf('"current-law-source-ledger.js"') < serviceWorker.indexOf('"reiwa-exam-bank.js"')
    && serviceWorker.indexOf('"reiwa-exam-bank.js"') < serviceWorker.indexOf('"reiwa-question-view.js"'),
  "Reiwa sources must pre-cache before their bank and view consumers",
);

const forbiddenNames = new Set([
  ".env",
  "study-events.jsonl",
  "codex-weakness-brief.md",
]);

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.name === ".git") return [];
    if (entry.isDirectory()) return walk(path);
    return [path];
  });
}

const files = walk(rootPath);
for (const file of files) {
  assert.ok(!forbiddenNames.has(file.split(/[\\/]/).at(-1)), `forbidden file: ${relative(rootPath, file)}`);
}

const assetPattern = /\.\/assets\/[a-z0-9_./-]+\.(?:webp|png|svg)/gi;
const referencedAssets = new Set(
  [index, app, text("styles.css")].flatMap((value) => value.match(assetPattern) ?? []),
);
for (const asset of referencedAssets) {
  assert.ok(existsSync(new URL(asset.slice(2), root)), `missing referenced asset: ${asset}`);
}

const executableTextFiles = files.filter((file) =>
  [".html", ".js", ".css", ".md", ".yml", ".yaml"].includes(extname(file)),
);
for (const file of executableTextFiles) {
  const contents = readFileSync(file, "utf8");
  assert.doesNotMatch(contents, /(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,})/);
}

console.log(
  JSON.stringify({
    status: "ok",
    requiredFiles: required.length,
    referencedAssets: referencedAssets.size,
    scannedTextFiles: executableTextFiles.length,
  }),
);
