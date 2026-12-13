"use strict";

(() => {
  const legalBaseline = "2026-04-01";
  const verifiedAt = "2026-12-13";
  const examYear = 2027;
  const examYearNote = "2026年4月1日基準の教材です。2027年度の法令は要確認です。";
  const businessLaw = "https://laws.e-gov.go.jp/law/327AC1000000176/20260401_507AC0000000068";
  const civilLaw = "https://laws.e-gov.go.jp/law/129AC0000000089/20260401_506AC0000000033";
  const buildingLaw = "https://laws.e-gov.go.jp/law/325AC0000000201/20260401_507AC0000000068";
  const source = (label, locator, url) => ({ label, locator, url });
  const fact = (sourceIds, text) => ({ sourceIds: sourceIds.split(" "), text });
  const cards = [
    {
      id: "license",
      title: "宅建業の免許（宅建業の定義）",
      unitIds: ["business-book-01"],
      questionIds: ["b001", "b101"],
      sources: {
        business: source("e-Gov 宅地建物取引業法", "2条2号・3条1〜2項・78条1項", businessLaw),
        osaka: source("大阪府 宅地建物取引業の概要", "p.1 宅建業の範囲、p.2 免許の有効期間", "https://www.pref.osaka.lg.jp/documents/2099/r060525takkenmennkyogaiyou.pdf"),
        mlit: source("国土交通省 宅地建物取引業法の解釈・運用の考え方", "第2条第2号関係 1（PDF p.2）", "https://www.thr.mlit.go.jp/bumon/b06111/kenseibup/fudousan_torihiki_05_guideline.pdf#page=2")
      },
      what: fact("business", "宅地・建物の自ら売買・交換、または売買・交換・貸借の代理・媒介を業として行うには、原則として免許が必要。"),
      requirements: [fact("business osaka", "自ら行う：売買 ○・交換 ○・貸借 ×。代理・媒介：売買 ○・交換 ○・貸借 ○。いずれも業として行う場合の区分。")],
      effects: [fact("business", "宅建業を営む場合は、事務所を置く都道府県の範囲に応じて知事または国土交通大臣の免許を受ける。")],
      numbers: [fact("business osaka", "免許の有効期間は5年。"), fact("mlit", "事業性は回数だけで決めず、相手方・目的・取得経緯・取引態様・反復継続性を総合して判断する。")],
      exceptions: [fact("business osaka", "自己物件の貸借や契約後の管理だけは、宅建業の取引類型に含まれない。"), fact("business", "国と地方公共団体には宅建業法が適用されない。")],
      decisionSteps: [
        fact("business", "宅地・建物の取引か。売買・交換・貸借のどれかを拾う。"),
        fact("business osaka", "自ら取引するのか、他人の取引の代理・媒介かを判別する。管理だけならここで外す。"),
        fact("business mlit", "対象となる取引なら、相手方や反復継続性などから事業性を判定し、免許の要否を決める。")
      ],
      trapPatterns: [fact("business osaka", "繰り返すという条件だけで、自ら貸す場合まで免許が必要と判断しやすい。")],
      reversalConditions: [fact("business osaka", "自ら貸す場合から、他人の賃貸借を業として媒介する場合に変わると、免許が必要になる。")]
    },
    {
      id: "nonconformity",
      title: "契約不適合責任",
      unitIds: ["business-book-08", "rights-book-08"],
      questionIds: ["b031", "r011"],
      sources: {
        business: source("e-Gov 宅地建物取引業法", "40条・78条2項", businessLaw),
        civil: source("e-Gov 民法", "562〜564条・566条", civilLaw)
      },
      what: fact("business civil", "売買の不適合は民法で救済と通知を判定し、宅建業者が非業者へ自ら売る場合は買主に不利な特約を宅建業法40条で絞る。"),
      requirements: [fact("civil", "引き渡された物の種類・品質・数量を契約内容と比べる。"), fact("business", "40条の対象は、宅建業者が自ら売主、非業者が買主となる宅地・建物の売買で、種類・品質の不適合に関する特約。")],
      effects: [fact("civil", "買主は要件に応じて追完、代金減額、損害賠償、解除を検討できる。買主の責めに帰すべき不適合では追完・代金減額を求められない。"), fact("business", "40条に反する特約は無効。")],
      numbers: [fact("civil", "民法の種類・品質の通知は、原則として買主が知った時から1年以内。"), fact("business", "40条が許容する通知期間の特約は、引渡しの日から2年以上。")],
      exceptions: [fact("civil", "引渡時に売主が不適合を知り、または重大な過失で知らなかった場合、民法566条の通知期間制限は適用されない。"), fact("business", "宅建業者同士の取引には40条を適用しない。")],
      decisionSteps: [
        fact("business", "売主自身が宅建業者か、買主も宅建業者かを見て、40条の対象かを確認する。"),
        fact("civil", "種類・品質の不適合なら、買主が知った時と売主の引渡時の認識を確認する。"),
        fact("business civil", "特約があれば、民法より買主に不利か、引渡しから2年以上の通知期間を定める例外かを判定する。"),
        fact("civil", "通知とは別に、問われている追完・減額・賠償・解除の要件を確認する。")
      ],
      trapPatterns: [fact("business civil", "『知った時から1年』と『引渡しの日から2年以上』では、根拠と起点が異なる。")],
      reversalConditions: [fact("business", "買主が宅建業者に変われば、業者同士の取引となり、40条では特約の効力を判定しない。"), fact("civil", "売主が引渡時に品質の不適合を知っていた場合、買主が知って1年を過ぎても、566条の通知期間だけで排除されない。")]
    },
    {
      id: "co-ownership",
      title: "共有",
      unitIds: ["rights-book-18"],
      questionIds: ["r015", "r115"],
      sources: {
        civil: source("e-Gov 民法", "249条・251条・252条1〜3項、5項", civilLaw),
        moj: source("法務省 共有制度の見直し", "管理の範囲・使用する共有者がいる場合（PDF pp.6〜8）", "https://www.moj.go.jp/content/001444020.pdf#page=7")
      },
      what: fact("civil", "共有物の保存は各自、管理・軽微変更は持分価格の過半数、著しい変更は原則として全員の同意で決める。"),
      requirements: [fact("civil moj", "現状の維持か、利用・管理または軽微な変更か、形状や効用が著しく変わる変更かに分ける。")],
      effects: [fact("civil", "各共有者は持分に応じて共有物の全部を使用でき、保存行為は他の共有者の同意なしに行える。")],
      numbers: [fact("civil", "過半数は賛成者の持分価格の合計が全体の2分の1を超えること。ちょうど2分の1は足りない。")],
      exceptions: [fact("civil moj", "共有者間の決定で使用している共有者に管理の決定が特別の影響を及ぼすときは、その人の承諾も必要。"), fact("civil", "所在等が分からない共有者がいる場合などは、裁判所の裁判による手続がある。")],
      decisionSteps: [
        fact("civil moj", "行為が現状維持のための保存なら、各共有者が単独で行える。"),
        fact("civil", "形状・効用の著しい変更なら、原則として全員の同意を確認する。"),
        fact("civil", "それ以外の管理・軽微変更は賛成者の持分価格を足す。過半数に加え、特別の影響を受ける使用者がいれば承諾の要否も確認する。")
      ],
      trapPatterns: [fact("civil", "共有者の人数で多数決したり、持分と建物の特定部分の所有を結び付けたりしやすい。")],
      reversalConditions: [fact("civil moj", "同じ建物でも、原状を保つための応急補修から、機能をなくす全体の取壊しに変われば、必要な同意が変わる。")]
    },
    {
      id: "building-ratios",
      title: "建蔽率・容積率",
      unitIds: ["restrictions-book-02"],
      questionIds: ["l007"],
      sources: { building: source("e-Gov 建築基準法", "52条1〜2項・53条1〜3項、6項1号", buildingLaw) },
      what: fact("building", "建蔽率は建築面積、容積率は延べ面積の敷地面積に対する割合で、上限はそれぞれ判定する。"),
      requirements: [fact("building", "指定された上限、最も広い前面道路の幅員、角地等の指定、防火上の要件を拾う。")],
      effects: [fact("building", "前面道路が12m未満なら、容積率は指定上限と幅員×適用係数の両方を満たす。")],
      numbers: [fact("building", "第1種・第2種低層住居専用地域と田園住居地域の道路幅員係数は0.4。地域・区域で係数が異なる。"), fact("building", "53条3項の角地等の指定と防火上の要件は該当する方だけなら10ポイント、両方なら20ポイント加算する。")],
      exceptions: [fact("building", "53条1項2号から4号の規定で建蔽率の限度が80％の防火地域内にある耐火建築物等は、同条1〜5項が適用されない。")],
      decisionSteps: [
        fact("building", "建蔽率を問うなら建築面積、容積率を問うなら延べ面積を用いる。"),
        fact("building", "容積率は最も広い前面道路を選ぶ。12m未満なら幅員に該当する係数を掛け、指定上限と比べて小さい方を使う。"),
        fact("building", "建蔽率は適用除外を確認し、角地等の指定と防火上の要件を別々に判定する。")
      ],
      trapPatterns: [fact("building", "角地という形だけで加算したり、角地指定だけで20ポイントを足したりしやすい。")],
      reversalConditions: [fact("building", "同じ角地でも特定行政庁の指定を満たす場合に変わると、角地等の10ポイント加算を適用できる。")]
    },
    {
      id: "stamp-tax",
      title: "印紙税",
      unitIds: ["tax-other-book-01"],
      questionIds: ["t005"],
      reviewStatus: "2027-relief-check-required",
      examYearNote: "国税庁資料に記載された軽減措置の期限は令和9年3月31日。2027年度の延長・終了・変更は要確認です。",
      sources: {
        stamp: source("e-Gov 印紙税法", "2・3・5・20条、別表第一 第1号文書", "https://laws.e-gov.go.jp/law/342AC0000000023/20260401_507AC0000000052"),
        copies: source("国税庁 No.7120 契約書の写し、副本、謄本等", "内容（証明目的・署名・押印・単なる複写）", "https://www.nta.go.jp/taxes/shiraberu/taxanswer/inshi/7120.htm"),
        relief: source("国税庁 不動産譲渡契約書等の印紙税の軽減措置", "p.1 軽減措置の概要・税率表の注", "https://www.nta.go.jp/publication/pamph/inshi/pdf/0020003-096.pdf"),
        sale: source("国税庁 質疑応答 不動産売買契約書の軽減措置", "回答要旨（軽減措置の対象となる契約書）", "https://www.nta.go.jp/law/shitsugi/inshi/08/10.htm"),
        civil: source("e-Gov 民法", "522条 契約の成立と方式", civilLaw)
      },
      what: fact("stamp copies", "不動産譲渡の印紙税は、契約の件数ではなく作成した課税文書ごとに判定する。"),
      requirements: [fact("stamp copies", "不動産の譲渡に関する契約書は第1号文書。各通が契約成立を証明する目的で作成されたかを確認する。")],
      effects: [fact("stamp copies", "同じ契約でも、証明用の課税文書を2通作成すれば各通について納税義務が生じる。")],
      numbers: [fact("relief sale", "不動産譲渡契約書の軽減措置は記載金額10万円超が対象。国税庁資料にある作成期限は令和9年3月31日。"), fact("relief stamp", "記載金額が1万円未満なら非課税。1万円以上10万円以下なら軽減対象外で本則200円。")],
      exceptions: [fact("copies", "元の契約書を複写しただけなら課税対象外。相手方の署名・押印や当事者による原本との一致の証明が加わると、写しの表示でも課税対象になり得る。")],
      decisionSteps: [
        fact("stamp", "文書の内容から、どの課税文書に該当するかを確認する。"),
        fact("copies", "各通の目的と署名・押印・証明の有無を見て、契約成立の証明用に作った通数を数える。"),
        fact("stamp relief", "通ごとに記載金額と作成日を確認し、非課税・本則・軽減を判定する。")
      ],
      trapPatterns: [fact("stamp civil", "印紙税の納付義務と売買契約の成立は別に判断する。印紙の不貼付だけで契約が当然に無効になるわけではない。")],
      reversalConditions: [fact("copies", "各当事者の証明用に作成した2通のうち、片方が署名・押印・証明を追加していない単なるコピーに変われば、課税されるのは証明用の1通だけ。")]
    }
  ].map((card) => ({ legalBaseline, verifiedAt, examYear, examYearNote, reviewStatus: "2027-law-review-pending", ...card }));

  window.TAKKEN_RULE_CARDS = Object.fromEntries(cards.map((card) => [card.id, card]));
})();
