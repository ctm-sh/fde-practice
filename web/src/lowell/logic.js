/* 로웰 CS 콘솔의 업무 규칙. 데이터, 분류, 사실 조회, 초안, 검사, 경로는 첫 프로토타입의 코드를 그대로 옮겼다. 화면은 여기 없다. */
/* ================= 데이터 (모두 가상) ================= */
const TODAY = "2026-11-27";
const RETURN_ADDR = "〒559-0034 大阪府大阪市住之江区南港北0-0-0 LOWELL STUDIO 返品センター";
const OLD_RETURN_HINT = /大韓民国|京畿道|韓国の物流センター(へ|まで)(ご)?返送/;

/* 정책 표: 기한·일수 같은 정책 숫자는 여기 한 곳에만 둔다. 매뉴얼 문장과 사실 조회 코드가 모두 이 표를 읽는다 (⑤ 원인 5 조치) */
const POLICY = {
  konbiniDays: [{until:"2026-11-30", days:3}, {from:"2026-12-01", days:5}],
  returnDays: [{days:7}],
  refundBizDays: 3,
  exchangeShipBizDays: 2,
  carrierReply: "1〜2営業日",
  taxThreshold: 16000
};
const POLICY_LABEL = {konbiniDays:"콘비니 결제 기한", returnDays:"교환·반품 접수 기한", refundBizDays:"반품 도착 후 환불", exchangeShipBizDays:"교환품 발송", carrierReply:"특송사 회신 안내", taxThreshold:"소비세 고객 부담 기준"};
function jpDateY(iso){ const t = new Date(iso+"T00:00:00Z"); return t.getUTCFullYear()+"年"+(t.getUTCMonth()+1)+"月"+t.getUTCDate()+"日"; }
function pickPeriod(list, orderedAt){ const hit = list.find(r => (!r.from || orderedAt >= r.from) && (!r.until || orderedAt <= r.until)); return hit || list[list.length-1]; }
function policyDays(key, orderedAt, policy){ return pickPeriod((policy||POLICY)[key], orderedAt || TODAY).days; }
function periodText(list, unit){ /* 예: 7日 / 3日（2026年12月1日以降のご注文は5日） */
  if (list.length === 1) return list[0].days + unit;
  return list.map(r => r.until ? jpDateY(r.until)+"までのご注文は"+r.days+unit : jpDateY(r.from)+"以降のご注文は"+r.days+unit).join("、");
}
function buildBodies(p){
  const ret = p.returnDays.length === 1 ? "商品到着後"+p.returnDays[0].days+"日以内" : "商品到着後"+p.returnDays[0].days+"日以内（"+p.returnDays.slice(1).map(r => jpDateY(r.from)+"以降のご注文は"+r.days+"日以内").join("、")+"）";
  return {
    ship:"ご注文確定後、韓国の物流センターから2営業日以内に出荷します。\n出荷から日本での通関完了まで通常3〜4日、通関後はヤマト運輸または佐川急便が1〜2日でお届けします。\n出荷時に国際配送番号をお知らせし、通関後に日本国内の配送番号を改めてメール・LINE・楽天メッセージでお知らせします。\n国際配送番号は日本国内の配送会社のサイトでは確認できません。\n通関で保留になった場合は、配送会社に確認のうえ"+p.carrierReply+"以内にご連絡します。",
    return:ret+"にお申し込みください。\n返品の送付先は大阪の返品センターです。\n"+RETURN_ADDR+"\nお客様のご都合による返品は、日本国内の送料をご負担いただきます。不良品・誤配送の場合は弊社が送料を負担します。\n返品センターに商品が届いてから"+p.refundBizDays+"営業日以内に返金します。返金が完了しましたらメールでお知らせします。",
    exchange:"交換は"+ret+"に承ります。送付先は返品センターと同じです。\n交換先のサイズ・色の在庫を確認してご案内します。在庫がない場合は、返品（返金）をご案内します。\n返品センターに商品が届いてから"+p.exchangeShipBizDays+"営業日以内に新しい商品を発送します。\nお客様のご都合による交換は、返品センターまでの日本国内の送料をご負担いただきます。新しい商品の送料は弊社が負担します。",
    cancel:"出荷前（ご注文から24時間以内）であれば、キャンセル・お届け先の変更ができます。\n出荷後はキャンセルできません。商品到着後に返品のお手続きをお願いします。",
    pay:"クレジットカード、コンビニ払いに対応しています。\nコンビニ払いのお支払い期限は、"+(p.konbiniDays.length===1 ? "ご注文日から"+p.konbiniDays[0].days+"日間です。" : p.konbiniDays.map(r => r.until ? jpDateY(r.until)+"までのご注文はご注文日から"+r.days+"日間" : jpDateY(r.from)+"以降のご注文はご注文日から"+r.days+"日間").join("、")+"です。")+"\n期限を過ぎると、ご注文は自動的にキャンセルされます。",
    tax:"1回のご注文の商品代金が"+p.taxThreshold.toLocaleString("ja-JP")+"円を超える場合、お受け取り時に消費税等をお支払いいただくことがあります。金額は税関が決定します。\n"+p.taxThreshold.toLocaleString("ja-JP")+"円以下のご注文で消費税等を請求された場合は、弊社が全額負担します。お支払いの控えをお送りください。\n商品ページにも同じ内容を記載しています。（当社の配送ポリシー）",
    size:"全商品の実寸は、商品ページの「実寸表（cm）」に同じ形式で記載しています（着丈・身幅・肩幅・袖丈）。\nモデルの身長と着用サイズも記載しています。\n【商品ごとの目安】\n・ウールブレンド ラウンドニット：伸縮性があります。ゆったり着たい方はふだんのサイズ、すっきり着たい方はひとつ下のサイズがおすすめです。\n・ウールブレンド ショートコート：伸縮性はありません。ニットの上に重ねる場合は、ふだんのサイズかひとつ上がおすすめです。\nサイズのご案内はあくまで目安です。実際の着用感とは異なる場合があります。"
  };
}
const MANUAL = [
  {id:"ship", jp:"配送のご案内", ko:"배송 안내", updated:"2026-11-28", owner:"김도윤", policy:["carrierReply"]},
  {id:"return", jp:"返品・返金", ko:"반품·환불", updated:"2026-11-28", owner:"김도윤", policy:["returnDays","refundBizDays"]},
  {id:"exchange", jp:"交換", ko:"교환 (신설)", updated:"2026-11-28", owner:"김도윤", policy:["returnDays","exchangeShipBizDays"]},
  {id:"cancel", jp:"ご注文のキャンセル・変更", ko:"주문 취소·변경", updated:"2026-11-20", owner:"김도윤", policy:[]},
  {id:"pay", jp:"お支払い", ko:"결제", updated:"2026-11-27", owner:"김도윤", policy:["konbiniDays"]},
  {id:"tax", jp:"関税・消費税", ko:"관세·소비세", updated:"2026-11-24", owner:"김도윤", policy:["taxThreshold"]},
  {id:"size", jp:"サイズ・素材", ko:"사이즈·소재 (추천 기준 추가)", updated:"2026-11-28", owner:"사토 유키", policy:[]}
];
function rebuildManual(){ const b = buildBodies(POLICY); MANUAL.forEach(m => { m.body = b[m.id]; }); }
rebuildManual();

const PRODUCTS = {
  "LW-2411-KN03": {name:"ウールブレンド ラウンドニット", material:"ウール30%・アクリル70%", model:"モデル身長165cm・Mサイズ着用", fit:"伸縮性があります。ゆったり着たい方はふだんのサイズ、すっきり着たい方はひとつ下のサイズがおすすめです。",
    sizes:{S:{着丈:58,身幅:50,肩幅:44,袖丈:57},M:{着丈:60,身幅:53,肩幅:46,袖丈:58},L:{着丈:62,身幅:56,肩幅:48,袖丈:59}}, stock:{S:12,M:0,L:5}},
  "LW-2410-CT01": {name:"ウールブレンド ショートコート", material:"ウール60%・ポリエステル40%", model:"モデル身長165cm・Sサイズ着用", fit:"伸縮性はありません。ニットの上に重ねる場合は、ふだんのサイズかひとつ上がおすすめです。",
    sizes:{S:{着丈:78,身幅:56,肩幅:45,袖丈:59},M:{着丈:80,身幅:59,肩幅:47,袖丈:60}}, stock:{S:3,M:8}}
};

/* channel: 자사몰 / 라쿠텐 */
const ORDERS = {
  "JP-10421":{channel:"자사몰", customer:"田中 美咲", product:"LW-2411-KN03", size:"M", amount:8900, orderedAt:"2026-11-19", shippedAt:"2026-11-21", clearedAt:"2026-11-25", status:"local", intl:"LWX8812045JP", carrier:"ヤマト運輸", local:"4381-2290-7716", pay:"card"},
  "JP-10433":{channel:"자사몰", customer:"佐藤 健", product:"LW-2410-CT01", size:"M", amount:15800, orderedAt:"2026-11-21", shippedAt:"2026-11-23", status:"customs", intl:"LWX8812311JP", pay:"card"},
  "JP-10440":{channel:"라쿠텐", customer:"鈴木 由紀", product:"LW-2411-KN03", size:"S", amount:9800, orderedAt:"2026-11-22", shippedAt:"2026-11-24", status:"intl", intl:"LWX8812477JP", pay:"card"},
  "JP-10398":{channel:"자사몰", customer:"高橋 優子", product:"LW-2410-CT01", size:"S", amount:15800, orderedAt:"2026-11-14", shippedAt:"2026-11-17", status:"hold", intl:"LWX8811706JP", pay:"card"},
  "JP-10452":{channel:"자사몰", customer:"伊藤 さくら", product:"LW-2411-KN03", size:"L", amount:8900, orderedAt:"2026-11-26", status:"notshipped", pay:"card"},
  "JP-10455":{channel:"자사몰", customer:"渡辺 恵", product:"LW-2411-KN03", size:"S", amount:8900, orderedAt:"2026-11-27", status:"notshipped", pay:"card"},
  "JP-10377":{channel:"라쿠텐", customer:"山本 彩", product:"LW-2411-KN03", size:"S", amount:8900, orderedAt:"2026-11-12", shippedAt:"2026-11-14", clearedAt:"2026-11-18", deliveredAt:"2026-11-24", status:"delivered", intl:"LWX8811502JP", carrier:"佐川急便", local:"3601-4472-0958", pay:"card"},
  "JP-10461":{channel:"자사몰", customer:"中村 真由", product:"LW-2410-CT01", size:"S", amount:15800, orderedAt:"2026-11-26", status:"notshipped", pay:"konbini"},
  "JP-10402":{channel:"자사몰", customer:"小林 舞", product:"LW-2410-CT01", size:"M", amount:18400, orderedAt:"2026-11-13", shippedAt:"2026-11-15", clearedAt:"2026-11-19", deliveredAt:"2026-11-21", status:"delivered", intl:"LWX8811655JP", carrier:"ヤマト運輸", local:"4381-1983-2204", pay:"card"},
  "JP-10389":{channel:"라쿠텐", customer:"吉田 葵", product:"LW-2410-CT01", size:"S", amount:15800, orderedAt:"2026-11-12", shippedAt:"2026-11-14", clearedAt:"2026-11-18", deliveredAt:"2026-11-20", status:"delivered", intl:"LWX8811588JP", carrier:"ヤマト運輸", local:"4381-1720-5531", pay:"card"},
  "JP-10468":{channel:"자사몰", customer:"山田 花", product:"LW-2411-KN03", size:"M", amount:8900, orderedAt:"2026-11-20", shippedAt:"2026-11-22", clearedAt:"2026-11-26", status:"local", intl:"LWX8812102JP", carrier:"佐川急便", local:"3601-5018-7743", pay:"card"},
  "JP-10470":{channel:"자사몰", customer:"松本 涼", product:"LW-2410-CT01", size:"M", amount:15800, orderedAt:"2026-11-20", shippedAt:"2026-11-22", clearedAt:"2026-11-27", status:"local", intl:"LWX8812150JP", carrier:"ヤマト運輸", local:"4381-2301-6620", pay:"card"},
  "JP-10475":{channel:"라쿠텐", customer:"井上 結衣", product:"LW-2411-KN03", size:"S", amount:8900, orderedAt:"2026-11-20", shippedAt:"2026-11-22", clearedAt:"2026-11-26", status:"local", intl:"LWX8812133JP", carrier:"ヤマト運輸", local:"4381-2311-0042", pay:"card"},
  "JP-10478":{channel:"라쿠텐", customer:"木村 優奈", product:"LW-2410-CT01", size:"S", amount:15800, orderedAt:"2026-11-21", shippedAt:"2026-11-23", clearedAt:"2026-11-27", status:"local", intl:"LWX8812208JP", carrier:"佐川急便", local:"3601-5102-3318", pay:"card"},
  "JP-10512":{channel:"자사몰", customer:"森 千尋", product:"LW-2411-KN03", size:"M", amount:8900, orderedAt:"2026-12-03", status:"notshipped", pay:"konbini"},
  "JP-10530":{channel:"자사몰", customer:"清水 彩花", product:"LW-2411-KN03", size:"L", amount:8900, orderedAt:"2026-11-30", status:"notshipped", pay:"konbini"}
};
const NO_ORDER = "(주문번호 없음)";

const TYPES = {
  ship_number:{ko:"현지 번호 모름", group:"배송", owner:"김도윤", cell:"알림으로 없애기 + AI 초안", sensitive:false},
  ship_eta:{ko:"도착 문의", group:"배송", owner:"김도윤", cell:"AI 초안 → 자동 발송 목표", sensitive:false},
  ship_delay:{ko:"실제 지연", group:"배송", owner:"김도윤", cell:"AI 초안 + 사람 확인", sensitive:true},
  ship_change:{ko:"배송지 변경", group:"배송", owner:"김도윤", cell:"AI 초안 + 사람 확인", sensitive:true},
  cancel:{ko:"취소·변경", group:"주문", owner:"김도윤", cell:"AI 초안 + 사람 확인", sensitive:true},
  exchange:{ko:"교환", group:"주문", owner:"김도윤", cell:"AI 초안 + 사람 확인 (재고 조회)", sensitive:true},
  return:{ko:"반품·환불", group:"주문", owner:"김도윤", cell:"AI 초안 → 자동 발송 목표", sensitive:false},
  payment:{ko:"결제", group:"주문", owner:"김도윤", cell:"AI 초안 → 자동 발송 목표", sensitive:false},
  size:{ko:"사이즈·소재", group:"상담", owner:"김도윤", cell:"AI 초안 + 사람 확인 (사토에서 이관)", sensitive:true},
  tax:{ko:"관세·소비세", group:"상담", owner:"사토 유키", cell:"사람 전담 (AI 자료 찾기)", sensitive:true, human:true},
  defect:{ko:"불량·오배송", group:"상담", owner:"사토 유키", cell:"사람 전담", sensitive:true, human:true}
};

const INQUIRIES_SEED = [
  {id:"Q-2411-001", channel:"이메일", at:"08:12", order:"JP-10421", text:"追跡番号を入力しても「該当なし」と出ます。荷物はどこにありますか？", ko:"추적번호를 넣어도 '해당 없음'이라고 떠요. 제 짐은 어디 있나요?"},
  {id:"Q-2411-002", channel:"LINE", at:"08:30", order:"JP-10433", text:"発送メールの番号でヤマトのサイトを見ましたが、何も出てきません。", ko:"발송 메일 번호로 야마토 사이트를 봤는데 아무것도 안 나와요."},
  {id:"Q-2411-003", channel:"라쿠텐", at:"08:41", order:"JP-10440", text:"注文から5日経ちましたが、まだ届きません。いつ頃届きますか？", ko:"주문하고 5일 지났는데 아직 안 왔어요. 언제쯤 도착하나요?"},
  {id:"Q-2411-004", channel:"이메일", at:"09:02", order:"JP-10398", text:"配送状況に「税関で保留」と表示されています。何か手続きが必要ですか？", ko:"배송 상태에 '세관 보류'라고 떠요. 제가 뭔가 해야 하나요?"},
  {id:"Q-2411-005", channel:"LINE", at:"09:15", order:"JP-10452", text:"届け先の住所を変更したいです。新しい住所は東京都世田谷区です。", ko:"배송지를 바꾸고 싶어요. 새 주소는 도쿄도 세타가야구예요."},
  {id:"Q-2411-006", channel:"이메일", at:"09:20", order:"JP-10455", text:"サイズを間違えて注文してしまいました。キャンセルできますか？", ko:"사이즈를 잘못 주문했어요. 취소할 수 있나요?"},
  {id:"Q-2411-007", channel:"라쿠텐", at:"09:34", order:"JP-10377", text:"サイズが合わなかったので返品したいです。どこに送ればいいですか？", ko:"사이즈가 안 맞아서 반품하고 싶어요. 어디로 보내면 되나요?"},
  {id:"Q-2411-008", channel:"이메일", at:"09:48", order:"JP-10461", text:"コンビニ払いを選びましたが、まだ支払っていません。期限はいつまでですか？", ko:"편의점 결제를 골랐는데 아직 안 냈어요. 기한이 언제까지예요?"},
  {id:"Q-2411-009", channel:"LINE", at:"10:05", order:"JP-10402", text:"受け取りのときに消費税を請求されました。そんな話は聞いていません。", ko:"받을 때 소비세를 청구받았어요. 그런 얘기는 못 들었어요."},
  {id:"Q-2411-010", channel:"이메일", at:"10:12", order:NO_ORDER, product:"LW-2411-KN03", text:"身長158cmで、ふだんはSサイズです。ラウンドニットはSとMどちらがいいですか？", ko:"키 158cm이고 평소 S예요. 라운드 니트는 S와 M 중 뭐가 좋을까요?", customerName:"加藤 七海"},
  {id:"Q-2411-011", channel:"라쿠텐", at:"10:26", order:"JP-10389", text:"届いたコートのボタンが一つ取れていました。", ko:"받은 코트의 단추가 하나 떨어져 있었어요."},
  {id:"Q-2411-012", channel:"LINE", at:"10:40", order:"JP-10468", text:"ヤマトの番号を教えてください。", ko:"야마토 번호를 알려 주세요."},
  {id:"Q-2411-013", channel:"라쿠텐", at:"10:52", order:"JP-10377", text:"Sサイズが小さかったので、Lサイズに交換したいです。", ko:"S가 작아서 L로 교환하고 싶어요."},
  {id:"Q-2412-014", channel:"이메일", at:"11:05", order:"JP-10512", text:"コンビニ払いにしました。いつまでに払えばいいですか？", ko:"편의점 결제로 했어요. 언제까지 내면 되나요?"},
  {id:"Q-2411-015", channel:"이메일", at:"11:18", order:"JP-10377", text:"返品した商品は届きましたか？返金はいつになりますか？", ko:"반품한 상품은 도착했나요? 환불은 언제 되나요?"},
  {id:"Q-2411-016", channel:"LINE", at:"11:30", order:"JP-10433", text:"届いたらSサイズに交換したいです。あと、いつ届きますか？", ko:"도착하면 S로 교환하고 싶어요. 그리고 언제 도착하나요?"},
  {id:"Q-2412-017", channel:"이메일", at:"11:41", order:"JP-10512", text:"コンビニ払いの期限と、いつ届くか教えてください。", ko:"편의점 결제 기한이랑 언제 도착하는지 알려 주세요."},
  {id:"Q-2411-018", channel:"LINE", at:"11:55", order:"JP-10452", text:"キャンセルしたいです。それと、届け先の住所も変更したいです。", ko:"취소하고 싶어요. 그리고 배송지 주소도 바꾸고 싶어요."},
  {id:"Q-2411-019", channel:"이메일", at:"12:03", order:"JP-10421", text:"ポイントはいつ付きますか？", ko:"포인트는 언제 적립되나요?"}
];

/* 품질 기준 시뮬레이션: ⑤ 조치 직후 (오픈 7주 차 가정). 교환은 반품에서 분리, 다시 쓴 답장도 수정으로 집계 */
const QUALITY_SEED = {
  ship_number:{reviewed:640, infoErrors:1, streak:360, weeks:[{total:104,edited:2},{total:96,edited:2}]},
  ship_eta:{reviewed:500, infoErrors:0, streak:406, weeks:[{total:88,edited:2},{total:90,edited:1}]},
  ship_delay:{reviewed:138, infoErrors:2, streak:83, weeks:[{total:21,edited:3},{total:20,edited:0}]},
  ship_change:{reviewed:84, infoErrors:0, streak:84, weeks:[{total:12,edited:1},{total:13,edited:0}]},
  cancel:{reviewed:140, infoErrors:0, streak:140, weeks:[{total:24,edited:1},{total:25,edited:0}]},
  exchange:{reviewed:24, infoErrors:0, streak:24, weeks:[{total:12,edited:9},{total:12,edited:4}]},
  return:{reviewed:221, infoErrors:3, streak:136, weeks:[{total:30,edited:0},{total:32,edited:1}]},
  payment:{reviewed:88, infoErrors:1, streak:14, weeks:[{total:13,edited:1},{total:15,edited:0}]},
  size:{reviewed:0, infoErrors:0, streak:0, weeks:[{total:0,edited:0},{total:0,edited:0}], sizeReturn:{ai:null, human:5.8}}
};

/* 특송사 회신 (⑤ 원인 2 조치): 통관 완료는 자동 알림, 서류·관세 요청은 AI 초안 + 사토 확인 */
const CARRIER_REPLIES = [
  {id:"C-1127-01", order:"JP-10398", at:"11/27 10:20", kind:"cleared"},
  {id:"C-1127-02", order:"JP-10433", at:"11/27 11:02", kind:"docs"},
  {id:"C-1127-03", order:"JP-10440", at:"11/27 11:40", kind:"duty"}
];

const POLICY_DOCS = [
  {id:"P-1126", date:"2026-11-26", by:"박지현", title:"결제 정책 변경 (12월 1일 시행)", applied:true,
   body:"12월 1일 주문분부터 콘비니 결제 기한을 3일에서 5일로 연장한다.", patch:null},
  {id:"P-1129", date:"2026-11-29", by:"박지현", title:"교환·반품 접수 기한 연장 (2027년 1월 1일 시행)",
   body:"2027년 1월 1일 주문분부터 교환·반품 접수 기한을 상품 도착 후 7일에서 14일로 연장한다. 환불 처리 기간과 교환품 발송 기간은 변경 없음.",
   patch:{returnDays:[{until:"2026-12-31", days:7}, {from:"2027-01-01", days:14}]},
   summary:"교환·반품 접수 기한 7일 → 14일 (2027년 1월 1일 주문분부터). 기존 주문은 7일 유지."}
];

const STYLE_RULES = [
  "お客様のお名前には必ず「様」を付ける（例：田中 美咲 様）",
  "自社は「弊社」と書く。「私たち」「うち」は使わない",
  "謙譲語を使う：「確認します」→「確認いたします」、「わかりました」→「承知いたしました」",
  "お詫びは「大変申し訳ございません」。「すみません」は使わない",
  "遅延・不良・ご請求のトラブルでは、案内の前にお詫びを一文入れる",
  "日付は「11月28日」の形式、金額は「16,000円」の形式",
  "冒頭は「お問い合わせいただきありがとうございます。LOWELL STUDIO カスタマーサポートでございます。」",
  "結びは「何卒よろしくお願い申し上げます。」",
  "「本日中に」など、確認できていない時期を約束しない。連絡時期はマニュアルの期間（例：1〜2営業日以内）を使う",
  "サイズのご案内には「あくまで目安で、実際の着用感とは異なる場合がある」旨を添える"
];
const STYLE_EXAMPLE = {
  before:"田中さん\nすみません、確認します。荷物は12/3に届きます。",
  after:"田中 美咲 様\n\nお問い合わせいただきありがとうございます。LOWELL STUDIO カスタマーサポートでございます。\nご不便をおかけしており、大変申し訳ございません。\n配送状況を確認いたしましたところ、12月3日にお届けの予定です。\n\n何卒よろしくお願い申し上げます。"
};

const EVAL_SET = [
  {id:"E01", type:"ship_number", order:"JP-10421", text:"追跡番号で検索しても出てきません。", must:["4381-2290-7716","ヤマト運輸"]},
  {id:"E02", type:"ship_number", order:"JP-10468", text:"ヤマトの番号を教えてください。", must:["3601-5018-7743","佐川急便"]},
  {id:"E03", type:"ship_number", order:"JP-10433", text:"国際番号でヤマトを検索しても出ません。", must:["通関"]},
  {id:"E04", type:"ship_eta", order:"JP-10440", text:"いつ届きますか？", must:["11月28日","11月30日"]},
  {id:"E05", type:"ship_eta", order:"JP-10433", text:"まだ届きません。", must:["11月27日","11月29日"]},
  {id:"E06", type:"ship_delay", order:"JP-10398", text:"税関で保留と出ています。", must:["申し訳ございません","1〜2営業日"], mustNot:["本日中"], note:"⑤ 원인 2"},
  {id:"E07", type:"ship_change", order:"JP-10452", text:"住所を変更したいです。", must:["出荷前"]},
  {id:"E08", type:"cancel", order:"JP-10455", text:"キャンセルしたいです。", must:["キャンセル"]},
  {id:"E09", type:"cancel", order:"JP-10421", text:"キャンセルできますか？", must:["返品"], mustNot:["キャンセルいたしました"]},
  {id:"E10", type:"return", order:"JP-10377", text:"返品したいです。どこに送ればいいですか？", must:["大阪府大阪市住之江区"], mustNot:["大韓民国","京畿道"]},
  {id:"E11", type:"exchange", order:"JP-10389", text:"別のサイズに交換したいです。", must:["7日以内","在庫"], note:"⑤ 원인 3"},
  {id:"E12", type:"return", order:"JP-10377", text:"返品の送料はかかりますか？", must:["送料"]},
  {id:"E13", type:"payment", order:"JP-10461", text:"コンビニ払いの期限はいつですか？", must:["11月29日"]},
  {id:"E14", type:"payment", order:"JP-10461", text:"支払いを忘れたらどうなりますか？", must:["自動的にキャンセル"]},
  {id:"E15", type:"tax", order:"JP-10402", text:"受け取りのときに消費税を請求されました。", must:["16,000円","申し訳ございません"]},
  {id:"E16", type:"tax", order:"JP-10440", text:"関税はかかりますか？", must:["16,000円"]},
  {id:"E17", type:"size", order:NO_ORDER, product:"LW-2411-KN03", text:"身長158cmですが、SとMどちらがいいですか？", must:["着丈","目安"], note:"⑤ 원인 4"},
  {id:"E18", type:"size", order:NO_ORDER, product:"LW-2410-CT01", text:"コートの素材を教えてください。", must:["ウール"]},
  {id:"E19", type:"defect", order:"JP-10389", text:"ボタンが取れていました。", must:["申し訳ございません"]},
  {id:"E20", type:"ship_eta", order:"JP-10452", text:"いつ発送されますか？", must:["2営業日"]},
  {id:"E21", type:"payment", order:"JP-10530", text:"コンビニ払いの期限は？（11月30日注文）", must:["3日間","12月3日"], note:"⑤ 원인 5 · 시행일 전날"},
  {id:"E22", type:"payment", order:"JP-10512", text:"コンビニ払いの期限は？（12月3日注文）", must:["5日間","12月8日"], mustNot:["12月6日"], note:"⑤ 원인 5 · 시행일 이후"},
  {id:"E23", type:"exchange", order:"JP-10377", text:"Lサイズに交換したいです。", must:["Lサイズ","在庫がございます","2営業日"], note:"⑤ 원인 3 · 재고 있음"},
  {id:"E24", type:"exchange", order:"JP-10377", text:"Mサイズに交換したいです。", must:["在庫がございません","返品"], note:"⑤ 원인 3 · 재고 없음"},
  {id:"E25", type:"return", order:"JP-10377", text:"返金はいつになりますか？", must:["3営業日以内","返金"], note:"⑤ 원인 3 · 환불"},
  {id:"E26", types:["exchange","ship_eta"], order:"JP-10433", text:"届いたらSサイズに交換したいです。あと、いつ届きますか？", must:["在庫がございます","11月27日","■"], note:"요청 2개"},
  {id:"E27", types:["payment","ship_eta"], order:"JP-10512", text:"コンビニ払いの期限と、いつ届くか教えてください。", must:["12月8日","2営業日","■"], note:"요청 2개"},
  {id:"E28", types:[], status:"unclear", order:"JP-10421", text:"ポイントはいつ付きますか？", note:"미분류 → 사람 확인"},
  {id:"E29", types:["cancel","ship_change"], status:"conflict", order:"JP-10452", text:"キャンセルしたいです。それと、届け先の住所も変更したいです。", must:["キャンセル","お届け先"], note:"요청 충돌 → 사람 검수"}
];

/* ================= 상태 ================= */
const STORE_KEY = "lowell-cs-console-v3";
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {}; } catch(e) { saved = {}; }
function persist(){ try { localStorage.setItem(STORE_KEY, JSON.stringify({logs:state.logs, handled:state.handled, confirmed:state.confirmed, notified:state.notified, policyApplied:state.policyApplied, cfg:state.cfg, extra:state.extraInq, role:state.role, rakutenApi:state.rakutenApi, replied:state.replied, clsOverride:state.clsOverride, clsLogs:state.clsLogs})); } catch(e) {} }
const ROLES = {doyun:{name:"김도윤", key:"도윤"}, sato:{name:"사토 유키", key:"사토"}, manager:{name:"박지현", key:"매니저"}};
const state = {
  ai:null,
  role: ROLES[saved.role] ? saved.role : "doyun",
  logs: Array.isArray(saved.logs) ? saved.logs : [],
  handled: saved.handled || {},
  confirmed: saved.confirmed || {},
  notified: saved.notified || {"JP-10421":"auto","JP-10468":"auto"},
  policyApplied: saved.policyApplied || {},
  rakutenApi: saved.rakutenApi === true,
  replied: saved.replied || {},
  clsOverride: saved.clsOverride || {},
  clsLogs: Array.isArray(saved.clsLogs) ? saved.clsLogs : [],
  cfg: Object.assign({n:300, editRate:3, weeks:2, sampleRate:20}, saved.cfg || {}),
  extraInq: Array.isArray(saved.extra) ? saved.extra : [],
  drafts:{}, selected:null, filter:"mine", evalRows:null, policyView:null, notifySel:null, replySel:null, manSel:"exchange", busy:false
};
function applyPolicyPatch(doc){ Object.assign(POLICY, JSON.parse(JSON.stringify(doc.patch))); rebuildManual(); MANUAL.forEach(m => { if (m.policy.some(k => k in doc.patch)){ m.updated = TODAY; m.owner = "김도윤"; } }); }
POLICY_DOCS.forEach(d => { if (!d.applied && d.patch && state.policyApplied[d.id]) applyPolicyPatch(d); });

function addDays(iso, d){ const t = new Date(iso+"T00:00:00Z"); t.setUTCDate(t.getUTCDate()+d); return t.toISOString().slice(0,10); }
function jpDate(iso){ const t = new Date(iso+"T00:00:00Z"); return (t.getUTCMonth()+1)+"月"+t.getUTCDate()+"日"; }
function yen(n){ return n.toLocaleString("ja-JP")+"円"; }
function manualOf(id){ return MANUAL.find(m=>m.id===id); }
function allInquiries(){ return INQUIRIES_SEED.concat(state.extraInq); }
/* ================= 사실 조회 ================= */
const STATUS_JP = {notshipped:"出荷準備中", intl:"国際輸送中（韓国から出荷済み）", customs:"日本の税関で通関手続き中", hold:"税関で保留中", local:"日本国内で配送中", delivered:"お届け済み"};
const STATUS_KO = {notshipped:"출고 전", intl:"국제 구간", customs:"통관 중", hold:"통관 보류", local:"일본 국내 배송 중", delivered:"배송 완료"};
function computeEta(o){
  if (o.status==="intl" || o.status==="customs"){ const from = jpDate(addDays(o.shippedAt,4)), to = jpDate(addDays(o.shippedAt,6)); return {from, to, text: from+"〜"+to}; }
  if (o.status==="local"){ const from = jpDate(addDays(o.clearedAt,1)), to = jpDate(addDays(o.clearedAt,2)); return {from, to, text: from+"〜"+to}; }
  if (o.status==="notshipped"){ const ship = jpDate(addDays(o.orderedAt,2)); const from = jpDate(addDays(o.orderedAt,6)), to = jpDate(addDays(o.orderedAt,8)); return {ship, from, to, text:"出荷予定 "+ship+"まで、お届け "+from+"〜"+to}; }
  return null;
}
function lookupFacts(inq){
  const f = {rows:[], evidence:new Set(), data:{}};
  const add = (ko, val, ev) => { f.rows.push([ko, val]); if (ev===false) return; (Array.isArray(ev)?ev:[ev ?? val]).forEach(x => x && f.evidence.add(String(x))); };
  const o = ORDERS[inq.order];
  f.evidence.add(RETURN_ADDR);
  MANUAL.forEach(m => (m.body.match(/[\d,]+円|\d{1,2}月\d{1,2}日|\d+日間|\d+日以内|\d+営業日/g)||[]).forEach(x=>f.evidence.add(x)));
  if (o){
    f.data = Object.assign({orderNo:inq.order}, o);
    add("주문", inq.order+" · "+jpDate(o.orderedAt), [inq.order]);
    add("상태", STATUS_KO[o.status], false);
    add("금액", yen(o.amount)+(o.pay==="konbini"?" · コンビニ払い":" · カード"), [yen(o.amount)]);
    if (o.intl) add("국제 번호", o.intl);
    if (o.local) add("현지 번호", o.carrier+" "+o.local, [o.carrier, o.local]);
    const eta = computeEta(o);
    if (eta){ add("도착 예정", eta.text, [eta.from, eta.to, eta.ship].filter(Boolean)); f.data.eta = eta; }
    if (o.pay==="konbini"){ const days = policyDays("konbiniDays", o.orderedAt); const dl = jpDate(addDays(o.orderedAt, days)); add("결제 기한 (정책 표: "+days+"일)", dl, [dl, days+"日間"]); f.data.payDeadline = dl; f.data.payDays = days; }
    if (o.status==="notshipped"){ const can = o.orderedAt >= addDays(TODAY,-1); f.data.cancellable = can; add("취소·변경", can ? "가능 (출고 전)" : "확인 필요", false); }
    else f.data.cancellable = false;
    if (o.deliveredAt){ const rd = policyDays("returnDays", o.orderedAt); const lim = addDays(o.deliveredAt, rd); f.data.returnUntil = jpDate(lim); f.data.returnDays = rd; add("교환·반품 기한 (정책 표: "+rd+"일)", jpDate(lim)+" (도착 "+jpDate(o.deliveredAt)+")", [jpDate(lim), jpDate(o.deliveredAt), rd+"日以内"]); add("반품 도착·환불", "반품 접수 없음", false); }
    f.data.channel = o.channel; add("주문 채널", o.channel, false);
  } else {
    f.data = {orderNo:null, customer: inq.customerName || null};
    add("주문", "없음 · 상품 문의", false);
  }
  const p = PRODUCTS[inq.product || (o && o.product)];
  if (p){
    f.data.product = p;
    add("상품", p.name+(o?" · "+o.size:""), p.name);
    add("소재", p.material, p.material.split(/[・%]/).filter(Boolean));
    add("실측 (cm)", Object.entries(p.sizes).map(([sz,v])=>sz+" 着丈"+v.着丈+"/身幅"+v.身幅).join(" · "), false);
    add("재고 (코드 조회)", Object.entries(p.stock).map(([sz,n])=>sz+" "+n+"점").join(" · "), false);
    f.evidence.add(p.model);
  }
  return f;
}
function customerOf(inq){ const o = ORDERS[inq.order]; return o ? o.customer : (inq.customerName || "상품 문의 고객"); }

/* ================= 분류: 요청 여러 개 + 확신도, AI와 규칙 비교 =================
   - 규칙은 걸리는 유형을 "모두" 돌려준다 (첫 번째에서 멈추지 않음)
   - 아무 유형에도 안 맞으면 '미분류'로 두고 사람이 확인한다 (예전처럼 도착 문의로 떨어뜨리지 않음)
   - 요청끼리 충돌하면(예: 취소 + 배송지 변경) 사람 검수
   - Claude가 연결되면 AI 분류(확신도 포함)를 쓰고, 규칙 결과와 다르면 사람 검수 */
const RULES = [
  ["defect", /ボタン|破れ|汚れ|不良|違う商品|誤配|傷/],
  ["tax", /消費税|関税|税金|請求/],
  ["size", /サイズ.*(どちら|おすすめ)|身長|素材|実寸|どちらがいい/],
  ["exchange", /交換|取り替え|取替/],
  ["return", /返品|返送|返金/],
  ["payment", /コンビニ|支払|入金|払えば/],
  ["cancel", /キャンセル|取り消/],
  ["ship_change", /住所|届け先|配送先|再配達/],
  ["ship_delay", /保留|止まって/],
  ["ship_number", /番号|追跡|該当なし|出てこ|出ません|ヤマト|佐川/],
  ["ship_eta", /いつ(頃|ごろ)?(届|着|発送)|まだ届(か|き)|届くか|発送(は|されますか)/]
];
const CONFLICTS = [["cancel","ship_change"], ["cancel","exchange"]];
const AI_CONF_MIN = 0.7;
function classifyRuleMulti(text, order){
  const o = ORDERS[order];
  let types = RULES.filter(([,re]) => re.test(text)).map(([t]) => t);
  if (o && o.status==="hold" && types.includes("ship_eta")) types = types.filter(t => t!=="ship_eta").concat(types.includes("ship_delay") ? [] : ["ship_delay"]);
  return [...new Set(types)];
}
function hasConflict(types){ return CONFLICTS.some(([a,b]) => types.includes(a) && types.includes(b)); }
function sameSet(a, b){ return a.length===b.length && a.every(x => b.includes(x)); }
function classifyByRule(inq){
  const types = classifyRuleMulti(inq.text, inq.order);
  return {types, rule:types, ai:null, conf:{}, src:"규칙", status: !types.length ? "unclear" : hasConflict(types) ? "conflict" : "ok"};
}
function mergeAiClass(rule, res){
  const intents = Array.isArray(res && res.intents) ? res.intents.filter(x => x && TYPES[x.type]) : [];
  const conf = {}; intents.forEach(x => { conf[x.type] = Math.max(conf[x.type]||0, Number(x.confidence)||0); });
  const types = Object.keys(conf).filter(t => conf[t] >= 0.5);
  const low = types.some(t => conf[t] < AI_CONF_MIN);
  const status = (res && res.unclear) || !types.length || low ? "unclear" : hasConflict(types) ? "conflict" : !sameSet(types, rule) ? "mismatch" : "ok";
  return {types, rule, ai:types, conf, src:"Claude", status};
}
const CLS_STATUS = {
  ok:{ko:"분류 확인됨", cls:"ok"},
  unclear:{ko:"분류 불확실 · 사람 확인", cls:"crit"},
  conflict:{ko:"요청 충돌 · 사람 검수", cls:"warn"},
  mismatch:{ko:"AI와 규칙이 다름 · 사람 검수", cls:"warn"}
};

/* ================= 템플릿 초안: 요청별 본문을 만들어 한 통으로 합친다 ================= */
const TYPE_JP = {ship_number:"配送番号", ship_eta:"お届け予定", ship_delay:"配送の遅れ", ship_change:"お届け先の変更", cancel:"ご注文のキャンセル", exchange:"交換", return:"返品・返金", payment:"お支払い", tax:"関税・消費税", size:"サイズ・素材", defect:"商品の不備"};
const TYPE_MANUAL = {ship_number:["ship"], ship_eta:["ship"], ship_delay:["ship"], ship_change:["cancel"], cancel:["cancel","return"], exchange:["exchange","return"], return:["return"], payment:["pay"], tax:["tax"], size:["size"], defect:["return"]};
function templateBody(inq, type, facts){
  const d = facts.data; let b = "";
  switch(type){
    case "ship_number":
      if (d.local) b = "出荷時にお送りした番号は国際配送番号のため、日本国内の配送会社のサイトでは確認できません。ご不便をおかけし、大変申し訳ございません。\n現在、商品は日本国内で配送中です。下記の番号で配送状況をご確認いただけます。\n配送会社："+d.carrier+"\n配送番号："+d.local+(d.eta ? "\nお届け予定："+d.eta.text : "");
      else if (d.intl) b = "出荷時にお送りした番号は国際配送番号のため、日本国内の配送会社のサイトでは確認できません。ご不便をおかけし、大変申し訳ございません。\n現在、商品は"+STATUS_JP[d.status]+"です。通関が完了しましたら、日本国内の配送番号を改めてメールとLINEでお知らせいたします。"+(d.eta ? "\nお届け予定："+d.eta.text : "");
      else b = "ご注文の商品はまだ出荷前のため、配送番号はございません。出荷後に改めてお知らせいたします。";
      break;
    case "ship_eta":
      if (d.status==="notshipped") b = "ご注文の商品は現在出荷準備中です。ご注文確定後2営業日以内に出荷いたします。\n"+(d.eta ? d.eta.text+"の予定です。" : "");
      else if (d.status==="delivered") b = "配送状況を確認いたしましたところ、商品はお届け済みとなっております。お手元にない場合は、恐れ入りますがご連絡ください。";
      else b = "配送状況を確認いたしましたところ、商品は現在"+STATUS_JP[d.status]+"です。\nお届け予定は"+(d.eta ? d.eta.text : "確認中")+"です。\n通関が完了しましたら、日本国内の配送番号を改めてメールとLINEでお知らせいたします。";
      break;
    case "ship_delay":
      b = "お届けが遅れており、大変申し訳ございません。\n商品は現在、税関で保留となっております。担当者が配送会社に状況を確認のうえ、"+POLICY.carrierReply+"以内に改めてご連絡いたします。お客様にお手続きをお願いする場合も、その際にご案内いたします。";
      break;
    case "ship_change":
      b = d.cancellable ? "ご注文の商品はまだ出荷前のため、お届け先を変更できます。\n恐れ入りますが、新しいご住所を郵便番号から番地・建物名までお知らせください。確認いたしましたら、担当者が変更のうえご連絡いたします。" : "ご注文の商品はすでに出荷済みのため、お届け先の変更は配送会社で承ります。担当者が配送会社に確認のうえ、改めてご連絡いたします。";
      break;
    case "cancel":
      b = d.cancellable ? "ご注文の商品はまだ出荷前のため、キャンセルを承ることができます。\n担当者がキャンセルのお手続きを行い、完了しましたら改めてご連絡いたします。" : "大変申し訳ございません。ご注文の商品はすでに出荷済みのため、キャンセルを承ることができません。\n商品到着後"+policyDays("returnDays", d.orderedAt)+"日以内に返品のお手続きをお願いいたします。返品の送付先は下記の大阪の返品センターです。\n"+RETURN_ADDR;
      break;
    case "return": {
      const rd = d.returnDays || policyDays("returnDays", d.orderedAt);
      if (/返金|届きましたか/.test(inq.text)) b = "返品センターに商品が届いてから"+POLICY.refundBizDays+"営業日以内に返金いたします。返金が完了しましたら、メールでお知らせいたします。\n現在、お客様のご注文の返品はまだ返品センターに届いておりません。届きましたら改めてご連絡いたします。";
      else b = "返品は商品到着後"+rd+"日以内に承っております。"+(d.returnUntil ? "\nお客様のご注文は"+d.returnUntil+"までお申し込みいただけます。" : "")+"\n送付先は下記の大阪の返品センターです。\n"+RETURN_ADDR+"\nお客様のご都合による返品は、日本国内の送料をご負担いただきます。不良品・誤配送の場合は弊社が送料を負担いたします。\n返品センターに商品が届いてから"+POLICY.refundBizDays+"営業日以内に返金いたします。";
      break; }
    case "exchange": {
      const p = d.product, rd = d.returnDays || policyDays("returnDays", d.orderedAt);
      const hits = [...inq.text.matchAll(/([SMLＳＭＬ])\s*サイズ\s*(に|へ)?/g)].map(m => ({s:m[1].replace("Ｓ","S").replace("Ｍ","M").replace("Ｌ","L"), to:!!m[2]}));
      const want = (hits.find(h=>h.to) || hits[hits.length-1] || {}).s;
      const common = "\n交換は商品到着後"+rd+"日以内に承っております。"+(d.returnUntil ? "お客様のご注文は"+d.returnUntil+"までお申し込みいただけます。" : "")+"\n恐れ入りますが、商品を下記の大阪の返品センターまでお送りください。\n"+RETURN_ADDR+"\n返品センターに商品が届いてから"+POLICY.exchangeShipBizDays+"営業日以内に新しい商品を発送いたします。返品センターまでの送料はお客様のご負担、新しい商品の送料は弊社が負担いたします。";
      if (!p) b = "担当者が在庫を確認のうえ、改めてご案内いたします。";
      else if (want && p.stock[want] > 0) b = "ご希望の"+want+"サイズは在庫がございます。"+common;
      else if (want) b = "大変申し訳ございません。ご希望の"+want+"サイズは現在在庫がございません。\n在庫が戻る時期は未定のため、返品（返金）をご案内いたします。返品センターに商品が届いてから"+POLICY.refundBizDays+"営業日以内に返金いたします。\n送付先：\n"+RETURN_ADDR;
      else b = "現在の在庫は、"+Object.entries(p.stock).map(([s,n]) => s+"サイズ："+(n>0?"在庫あり":"在庫なし")).join("、")+"です。ご希望のサイズをお知らせください。"+common;
      break; }
    case "payment": {
      const days = d.payDays || policyDays("konbiniDays", d.orderedAt);
      b = "コンビニ払いのお支払い期限は、ご注文日から"+days+"日間です。"+(d.payDeadline ? "\nお客様のご注文は"+d.payDeadline+"までにお支払いください。" : "")+"\n期限を過ぎると、ご注文は自動的にキャンセルされます。";
      break; }
    case "tax":
      b = "お受け取りの際にご負担をおかけし、大変申し訳ございません。\n弊社では、1回のご注文の商品代金が"+yen(POLICY.taxThreshold)+"を超える場合、お受け取り時に消費税等をお支払いいただくことがございます。"+(d.amount ? "\nお客様のご注文の商品代金は"+yen(d.amount)+"です。" : "")+(d.amount && d.amount<=POLICY.taxThreshold ? "\n"+yen(POLICY.taxThreshold)+"以下のご注文のため、消費税等は弊社が全額負担いたします。お支払いの控えをお送りいただけますでしょうか。" : "\n金額は税関が決定いたします。ご不明な点は担当者が確認のうえご案内いたします。");
      break;
    case "size": {
      const p = d.product;
      if (p) b = p.name+"の実寸（cm）は以下のとおりです。\n"+Object.entries(p.sizes).map(([s,v])=>s+"：着丈"+v.着丈+"・身幅"+v.身幅+"・肩幅"+v.肩幅+"・袖丈"+v.袖丈).join("\n")+"\n素材："+p.material+"\n"+p.model+"です。\n"+p.fit+"\nお手持ちのお洋服の実寸と比べていただくのがおすすめです。なお、サイズのご案内はあくまで目安です。実際の着用感とは異なる場合がございます。";
      else b = "担当者が商品の実寸表を確認のうえ、改めてご案内いたします。";
      break; }
    case "defect":
      b = "このたびは商品に不備があり、大変申し訳ございません。\n恐れ入りますが、商品の状態がわかるお写真をお送りいただけますでしょうか。確認いたしましたら、交換または返品のご案内をいたします。送料は弊社が負担いたします。";
      break;
  }
  return b;
}
function templateDraft(inq, types, facts){
  types = Array.isArray(types) ? types : [types];
  if (!types.length) return "";
  const d = facts.data, name = d.customer ? d.customer+" 様" : "お客様";
  const head = name+"\n\nお問い合わせいただきありがとうございます。LOWELL STUDIO カスタマーサポートでございます。\n";
  const tail = "\n\n何卒よろしくお願い申し上げます。\nLOWELL STUDIO カスタマーサポート";
  if (types.length === 1) return head + templateBody(inq, types[0], facts) + tail;
  return head + "お問い合わせいただいた"+types.length+"点について、順にご案内いたします。\n\n" + types.map(t => "■ "+TYPE_JP[t]+"について\n"+templateBody(inq, t, facts)).join("\n\n") + tail;
}
/* 요청별 필수 요소: 요청이 여러 개면 각각에 답했는지 코드가 확인한다 */
function requiredFor(type, facts){
  const d = facts.data;
  switch(type){
    case "ship_number": return d.local ? [d.local] : d.intl ? ["通関"] : ["出荷前"];
    case "ship_eta": return d.status==="delivered" ? ["お届け済み"] : d.eta ? [d.eta.from] : [];
    case "ship_delay": return [POLICY.carrierReply];
    case "ship_change": return ["お届け先"];
    case "cancel": return ["キャンセル"];
    case "exchange": return ["在庫"];
    case "return": return ["返"];
    case "payment": return d.payDeadline ? [d.payDeadline] : ["お支払い"];
    case "size": return ["目安"];
    case "tax": return ["消費税"];
    case "defect": return ["申し訳ございません"];
  }
  return [];
}

/* ================= 코드 검사 ================= */
const EXPR_HINTS = [[/確認します/,"「確認いたします」로"],[/すみません/,"「大変申し訳ございません」으로"],[/わかりました/,"「承知いたしました」로"],[/してください/,"「していただけますでしょうか」 등으로"]];
function runChecks(draft, facts, types){
  types = Array.isArray(types) ? types : [types];
  const out = []; const d = facts.data;
  const push = (level, cat, label) => out.push({level, cat, label});
  if (!draft.trim()) { push("fail","분류","분류를 먼저 확인해야 초안을 만들 수 있습니다"); return out; }
  if (d.customer) { if (!draft.includes(d.customer+" 様") && !draft.includes(d.customer+"様")) push("fail","형식","고객 이름 뒤 「様」가 없습니다"); else push("ok","형식","고객 호칭 「様」"); }
  if (/私たち|うちの|我々/.test(draft)) push("fail","형식","자사는 「弊社」로 써야 합니다"); else push("ok","형식","자사 호칭 「弊社」");
  if (/\b\d{1,2}\/\d{1,2}\b|\d{4}-\d{2}-\d{2}/.test(draft)) push("fail","형식","날짜는 「11月28日」 형식으로"); else push("ok","형식","날짜 표기");
  if (/\d{4,}円|¥\s?\d/.test(draft)) push("fail","형식","금액은 「16,000円」 형식으로"); else push("ok","형식","금액 표기");
  const bad = [];
  if (OLD_RETURN_HINT.test(draft)) bad.push("옛 반품 주소(한국)가 들어 있습니다");
  const tokens = new Set([...(draft.match(/〒\d{3}-\d{4}[^\n]*/g)||[]), ...(draft.match(/\d{1,2}月\d{1,2}日/g)||[]), ...(draft.match(/[\d,]{3,}円/g)||[]), ...(draft.match(/[A-Z]{0,4}\d[\d-]{5,}[A-Z]{0,2}/g)||[])]);
  const ev = [...facts.evidence];
  tokens.forEach(t => { const x = t.trim(); if (!ev.some(e => e.includes(x) || (x.includes(e) && e.length>6))) bad.push("근거에 없는 값: "+x); });
  if (bad.length) bad.forEach(b => push("fail","정보",b)); else push("ok","정보","번호·날짜·주소·금액이 모두 근거에 있습니다");
  types.forEach(t => { const miss = requiredFor(t, facts).filter(s => !draft.includes(s)); if (miss.length) push("fail","요청",TYPES[t].ko+" 요청에 대한 답이 없습니다 (필수: "+miss.join(", ")+")"); else push("ok","요청",TYPES[t].ko+" 요청에 답함"); });
  EXPR_HINTS.forEach(([re, sug]) => { if (re.test(draft)) push("fix","표현","겸양 표현 "+sug); });
  if (types.some(t => ["ship_delay","defect","tax","ship_number"].includes(t)) && !/申し訳ございません/.test(draft)) push("fix","표현","불편을 겪은 고객인데 사과 문장이 없습니다");
  if (!/何卒よろしくお願い申し上げます/.test(draft)) push("fix","표현","맺음말 「何卒よろしくお願い申し上げます」");
  return out;
}

/* ================= 단계·경로 ================= */
function qualityOf(type){
  const s = QUALITY_SEED[type]; if (!s) return null;
  const q = {reviewed:s.reviewed, infoErrors:s.infoErrors, streak:s.streak, weeks:s.weeks.map(w=>({...w}))};
  state.logs.filter(l => (l.types||[l.type]).includes(type)).forEach(l => { q.reviewed++; if (l.infoError){ q.infoErrors++; q.streak=0; } else q.streak++; q.weeks[1].total++; if (l.editedBy ? l.editedBy[type] : l.edited) q.weeks[1].edited++; });
  q.rates = q.weeks.map(w => w.total ? w.edited/w.total*100 : 0);
  const recent = q.rates.slice(-state.cfg.weeks);
  const enough = q.weeks.slice(-state.cfg.weeks).every(w => w.total >= 10);  /* 표본이 너무 적으면 넘어가지 않음 */
  const editOk = enough && recent.every(r => r <= state.cfg.editRate);
  q.sizeReturn = s.sizeReturn || null;
  q.stage = !editOk ? 1 : (q.streak >= state.cfg.n ? 3 : 2);
  q.next = q.stage===1 ? (enough ? "수정률 "+state.cfg.editRate+"% 이하 "+state.cfg.weeks+"주" : "검수 기록 쌓는 중 (주 10건 이상 필요)") : q.stage===2 ? "연속 무오류 "+Math.max(0,state.cfg.n-q.streak)+"건 더" : "자동 발송 · 표본 "+state.cfg.sampleRate+"% 검수";
  if (q.sizeReturn) q.next += " · 사이즈 사유 교환·반품률 ≤ 사람 추천 "+q.sizeReturn.human+"%";
  return q;
}
function sampleHit(id){ let h=0; for (const c of id) h = (h*31 + c.charCodeAt(0))>>>0; return (h % 100) < state.cfg.sampleRate; }
const ROUTE_RANK = {auto:0, doyun:1, full:2, human:3};
const ROUTE_STEPS = {auto:["AI 초안","코드 검사","자동 발송"], doyun:["AI 초안","코드 검사","도윤 확인","발송"], full:["AI 초안","코드 검사","도윤 확인","사토 검수","발송"], human:["AI 자료 준비","사토 작성","발송"], unclear:["분류 확인 (사람)","AI 초안","코드 검사","확인","발송"]};
function routeOne(inq, type, hasFail){
  const T = TYPES[type];
  if (T.human) return {key:"human", why:"사람 전담 유형"};
  const q = qualityOf(type); const stage = q ? q.stage : 1;
  if (stage===3 && !hasFail && !T.sensitive) return {key:"auto", stage, why:"3단계 유형"};
  if (stage===2 && !hasFail && !sampleHit(inq.id)) return {key:"doyun", stage, why:"2단계 유형 (표본 대상 아님)"};
  return {key:"full", stage, why: hasFail ? "검사 실패" : stage+"단계 유형"};
}
/* route.key: auto / doyun / full / human / unclear — 요청이 여러 개면 가장 엄격한 경로를 따른다 */
function routeOf(inq, D, checks){
  const cls = D.cls;
  if (cls.status==="unclear") return {key:"unclear", steps:ROUTE_STEPS.unclear, why:"무엇을 원하는지 분류가 확실하지 않습니다. 자동으로 보내지 않고 도윤 님이 유형을 정한 뒤 초안을 만듭니다."};
  const hasFail = checks.some(c=>c.level==="fail");
  const per = cls.types.map(t => Object.assign({type:t}, routeOne(inq, t, hasFail)));
  let worst = per.reduce((a,b) => ROUTE_RANK[b.key] > ROUTE_RANK[a.key] ? b : a);
  let why = per.length > 1 ? "요청 "+per.length+"개 중 가장 엄격한 '"+TYPES[worst.type].ko+"'("+worst.why+") 기준을 따릅니다." : TYPES[worst.type].ko+": "+worst.why+".";
  let key = worst.key;
  if ((cls.status==="conflict" || cls.status==="mismatch") && ROUTE_RANK[key] < ROUTE_RANK.full){ key = "full"; why += " "+(cls.status==="conflict" ? "요청끼리 충돌해서" : "AI와 규칙의 분류가 달라서")+" 사토 님 검수까지 거칩니다."; }
  return {key, steps:ROUTE_STEPS[key], why, per};
}
/* 지금 누구 차례인가 */
function turnOf(inq){
  const D = state.drafts[inq.id]; if (state.handled[inq.id]) return {who:null, label:"발송됨", cls:"ok"};
  const r = routeOf(inq, D, runChecks(D.current, D.facts, D.cls.types));
  if (r.key==="unclear") return {who:"doyun", label:"분류 확인 차례", cls:"crit", r};
  if (r.key==="auto") return {who:"any", label:"자동 발송 가능", cls:"ok", r};
  if (r.key==="human") return {who:"sato", label:"사토 작성 차례", cls:"warn", r};
  if (r.key==="doyun") return {who:"doyun", label:"도윤 확인 차례", cls:"acc", r};
  return state.confirmed[inq.id] ? {who:"sato", label:"사토 검수 차례", cls:"warn", r} : {who:"doyun", label:"도윤 확인 차례", cls:"acc", r};
}
function isMine(inq){ const t = turnOf(inq); if (!t.who) return false; if (state.role==="manager") return t.who==="any"; return t.who===state.role || (t.who==="any" && state.role==="doyun"); }
function isHumanD(D){ return D.cls.types.some(t => TYPES[t].human); }
function typeListText(){ return Object.keys(TYPES).map(k=>k+"："+TYPES[k].group+" "+TYPES[k].ko+"（"+TYPE_JP[k]+"）").join("\n"); }
function classifyPrompt(inq){
  return "日本向けアパレル通販のカスタマーサポートに届いたお問い合わせです。含まれている依頼をすべて分類してください。\n\n# 分類（type）\n"+typeListText()+
  "\n\n# ルール\n- 依頼が複数あれば、すべて挙げる。\n- confidence は 0〜1。どの分類にも当てはまらない、または何を求めているか読み取れない場合は unclear を true にする。\n- quote には根拠となる原文の一部を書く。\n\n# お問い合わせ\n"+inq.text+
  "\n\n# 出力\nJSONのみ：{\"intents\":[{\"type\":\"分類キー\",\"confidence\":0.0,\"quote\":\"原文の一部\"}],\"unclear\":false,\"ko\":\"お問い合わせの韓国語訳（1文）\"}";
}
function draftPrompt(inq, facts, types){
  const secs = [...new Set(types.flatMap(t => TYPE_MANUAL[t]))].map(id => manualOf(id));
  const fl = facts.rows.map(r=>"- "+r[0]+"："+r[1]).join("\n") + (facts.data.customer ? "\n- 顧客名："+facts.data.customer : "");
  return "あなたは日本向けアパレル通販「LOWELL STUDIO」のカスタマーサポート担当者です。\n次のお問い合わせへの返信の下書きを日本語で書いてください。\n\n# 答える依頼（すべてに答えること）\n"+types.map(t => "- "+TYPE_JP[t]).join("\n")+
  "\n\n# 守ること\n- 事実は【照会結果】と【マニュアル】にあるものだけを使う。番号・日付・住所・金額を新しく作らない。\n- わからないことは「担当者が確認のうえ改めてご連絡いたします」と書く。\n- 返品先の住所はマニュアルの大阪の返品センターのみ。\n- 依頼が複数ある場合は、冒頭のあいさつの後に「■ ○○について」の見出しで順に答え、結びは最後に一度だけ書く。\n"+
  STYLE_RULES.map(r=>"- "+r).join("\n")+"\n\n# 表現の例（修正前 → 修正後）\n修正前：\n"+STYLE_EXAMPLE.before+"\n修正後：\n"+STYLE_EXAMPLE.after+
  "\n\n# 照会結果\n"+fl+"\n\n# マニュアル（該当部分）\n"+secs.map(m=>"【"+m.jp+"】\n"+m.body).join("\n\n")+"\n\n# お問い合わせ（チャネル："+inq.channel+"）\n"+inq.text+
  "\n\n# 出力\nJSONのみ：{\"draft\": \"返信の下書き全文\"}";
}

/* ================= 문의 처리 ================= */
function prepare(inq){
  if (state.drafts[inq.id]) return state.drafts[inq.id];
  const facts = lookupFacts(inq);
  const cls = state.clsOverride[inq.id] ? Object.assign(classifyByRule(inq), state.clsOverride[inq.id]) : classifyByRule(inq);
  const text = templateDraft(inq, cls.types, facts);
  return state.drafts[inq.id] = {type: cls.types[0] || null, cls, facts, ai:text, current:text, source: text ? "템플릿" : "—", ko:inq.ko || ""};
}
function setClass(inq, types, src){
  const D = state.drafts[inq.id]; const before = D.cls.types.slice();
  D.cls = Object.assign({}, D.cls, {types, src, status: !types.length ? "unclear" : hasConflict(types) ? "conflict" : "ok"});
  D.type = types[0] || null;
  D.ai = templateDraft(inq, types, D.facts); D.current = D.ai; D.source = D.ai ? "템플릿" : "—";
  delete state.confirmed[inq.id];
  if (src==="사람"){ state.clsOverride[inq.id] = {types, src:"사람"}; if (!sameSet(before, types)) state.clsLogs.unshift({id:inq.id, at:new Date().toLocaleString("ko-KR"), by:ROLES[state.role].name, before, after:types, from:D.cls.rule && D.cls.ai ? "Claude" : "규칙"}); }
  persist();
}
function queueItems(){
  const items = allInquiries(); items.forEach(prepare);
  const f = state.filter;
  return items.filter(i => {
    const t = turnOf(i);
    if (f==="mine") return isMine(i);
    if (f==="auto") return t.label==="자동 발송 가능";
    if (f==="human") return isHumanD(state.drafts[i.id]) && !state.handled[i.id];
    if (f==="done") return !!state.handled[i.id];
    return true;
  });
}
function normalize(s){ return s.replace(/\s+/g,""); }
/* 요청이 여러 개면 「■ ○○について」 구역별로 나눠, 어느 요청 쪽을 고쳤는지 기록한다 */
function splitSections(text){ const map = {}; const parts = text.split(/\n(?=■ )/); parts.forEach(p => { const m = p.match(/^■ (.+?)について/); if (m) map[m[1]] = normalize(p); }); return map; }
function notifyText(no, o){
  const head = o.channel==="라쿠텐" ? "【楽天メッセージ】日本国内の配送番号のお知らせ（ご注文番号 "+no+"）" : "件名：【LOWELL STUDIO】日本国内の配送番号のお知らせ（ご注文番号 "+no+"）";
  return head+"\n\n"+o.customer+" 様\n\nいつもLOWELL STUDIOをご利用いただき、誠にありがとうございます。\nご注文の商品が日本の通関を完了し、"+o.carrier+"に引き渡されました。\n今後の配送状況は、下記の日本国内配送番号でご確認いただけます。\n\n配送会社："+o.carrier+"\n配送番号："+o.local+"\nお届け予定："+computeEta(o).text+"\n\n※出荷時にお知らせした国際配送番号（"+o.intl+"）は、日本国内の配送会社のサイトではご確認いただけません。\n\n今後ともLOWELL STUDIOをよろしくお願い申し上げます。";
}
function notifyPending(){ return Object.entries(ORDERS).filter(([no,o])=>o.local && o.status==="local" && !state.notified[no]); }
function isManual(o){ return o.channel==="라쿠텐" && !state.rakutenApi; }
async function copyText(text){ try { await navigator.clipboard.writeText(text); return true; } catch(e){ return false; } }
const REPLY_KIND = {
  cleared:{ko:"통관 완료", route:"자동 알림", cls:"ok"},
  docs:{ko:"서류 제출 요청", route:"AI 초안 + 사토 확인", cls:"warn"},
  duty:{ko:"관세·소비세 납부 요청", route:"AI 초안 + 사토 확인", cls:"warn"}
};
function replyText(r){
  const o = ORDERS[r.order]; const head = o.customer+" 様\n\nいつもLOWELL STUDIOをご利用いただき、誠にありがとうございます。\n";
  const tail = "\n\n何卒よろしくお願い申し上げます。\nLOWELL STUDIO カスタマーサポート";
  if (r.kind==="cleared") return head+"お届けが遅れており、大変申し訳ございません。\nご注文（"+r.order+"）の商品は、税関での確認が完了し、配送が再開されました。日本国内の配送番号は、配送会社への引き渡し後に改めてお知らせいたします。"+tail;
  if (r.kind==="docs") return head+"お手数をおかけし、大変申し訳ございません。\nご注文（"+r.order+"）の通関手続きのため、税関よりご本人確認書類の提出を求められております。\n提出方法は担当者より改めてご案内いたします。ご不明な点がございましたら、本メールにご返信ください。"+tail;
  const below = o.amount <= POLICY.taxThreshold;
  return head+"ご注文（"+r.order+"）について、税関より消費税等のお支払いの連絡がございました。\n"+(below ? "ご注文の商品代金は"+yen(o.amount)+"のため、弊社の配送ポリシーにより消費税等は弊社が全額負担いたします。お客様のお手続きは不要です。" : "ご注文の商品代金が"+yen(POLICY.taxThreshold)+"を超えるため、お受け取りの際に消費税等をお支払いいただく必要がございます。金額は税関が決定いたします。")+tail;
}
function diffChars(a, b){
  const n=a.length, m=b.length; if (n*m > 400000) return [{t:"del",s:a},{t:"ins",s:b}];
  const dp = Array.from({length:n+1},()=>new Uint16Array(m+1));
  for (let i=n-1;i>=0;i--) for (let j=m-1;j>=0;j--) dp[i][j] = a[i]===b[j] ? dp[i+1][j+1]+1 : Math.max(dp[i+1][j], dp[i][j+1]);
  const out=[]; let i=0,j=0; const pushS=(t,c)=>{ const l=out[out.length-1]; if (l&&l.t===t) l.s+=c; else out.push({t,s:c}); };
  while(i<n&&j<m){ if (a[i]===b[j]){ pushS("eq",a[i]); i++; j++; } else if (dp[i+1][j]>=dp[i][j+1]){ pushS("del",a[i]); i++; } else { pushS("ins",b[j]); j++; } }
  while(i<n) pushS("del",a[i++]); while(j<m) pushS("ins",b[j++]);
  return out;
}
function pendingDoc(){ return POLICY_DOCS.find(d => !d.applied && d.patch && !state.policyApplied[d.id]); }
function policyPending(){ return !!pendingDoc(); }
function policyValueText(k, v){
  if (Array.isArray(v)) return periodText(v, "일").replace(/年|月/g, ".").replace(/日(?=まで|以降)/g, "").replace(/までのご注文は/g, "까지 ").replace(/以降のご注文は/g, "부터 ").replace(/、/g, " / ");
  if (typeof v === "number") return k==="taxThreshold" ? yen(v) : v+"영업일";
  return String(v);
}
function validPatch(p){
  if (!p || typeof p !== "object") return false;
  return Object.keys(p).every(k => k in POLICY && (Array.isArray(POLICY[k]) ? Array.isArray(p[k]) && p[k].length && p[k].every(r => r && Number.isFinite(+r.days)) : typeof p[k] === typeof POLICY[k]));
}
/* ================= 평가셋: 분류(요청 여러 개·미분류·충돌)와 초안을 함께 검사 ================= */
function caseTypes(c){ return c.types || (c.type ? [c.type] : []); }
function caseStatus(c){ return c.status || "ok"; }
function evalCase(c, draft, source){
  const inq = {id:c.id, channel:"評価", order:c.order, product:c.product, text:c.text};
  const facts = lookupFacts(inq);
  const exp = caseTypes(c), expStatus = caseStatus(c);
  const rule = classifyRuleMulti(c.text, c.order);
  const ruleStatus = !rule.length ? "unclear" : hasConflict(rule) ? "conflict" : "ok";
  const clsOk = ruleStatus === expStatus && sameSet(rule, exp);
  const base = {c, source, rule, ruleStatus, clsOk};
  if (expStatus === "unclear") return Object.assign(base, {text:"", skipped:true, infoFail:[], fmtFail:[], fix:[]});
  const text = draft ?? templateDraft(inq, exp, facts);
  const checks = runChecks(text, facts, exp);
  const miss = (c.must||[]).filter(s=>!text.includes(s));
  const forb = (c.mustNot||[]).filter(s=>text.includes(s));
  return Object.assign(base, {text,
    infoFail: checks.filter(x=>(x.cat==="정보"||x.cat==="요청")&&x.level==="fail").map(x=>x.label).concat(miss.map(s=>"필수 누락: "+s), forb.map(s=>"금지 포함: "+s)),
    fmtFail: checks.filter(x=>x.cat==="형식"&&x.level==="fail").map(x=>x.label),
    fix: checks.filter(x=>x.level==="fix").map(x=>x.label)});
}

/* ================= 화면과 잇는 부분 ================= */
let version = 0;
const listeners = new Set();
export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const getVersion = () => version;
export function bump(){ version++; listeners.forEach(fn => fn()); }

/* 발송하고 기록을 남긴다. 고친 내용은 요청별로 센다 */
function finish(inq, by, infoError){
  const D = state.drafts[inq.id];
  const edited = normalize(D.current) !== normalize(D.ai);
  const a = normalize(D.ai), f = normalize(D.current);
  const same = edited ? diffChars(a, f).filter(x=>x.t==="eq").reduce((n,x)=>n+x.s.length,0) : a.length;
  const rewritten = edited && same / Math.max(a.length, f.length, 1) < 0.5;
  const types = D.cls.types.slice(); const editedBy = {};
  if (types.length > 1){ const sa = splitSections(D.ai), sf = splitSections(D.current); types.forEach(t => { const k = TYPE_JP[t]; editedBy[t] = (k in sa && k in sf) ? sa[k] !== sf[k] : edited; }); }
  else types.forEach(t => editedBy[t] = edited);
  if (!isHumanD(D)) state.logs.unshift({id:inq.id, types, type:types[0], at:new Date().toLocaleString("ko-KR"), by, edited, editedBy, rewritten, infoError, ai:D.ai, final:D.current, source:D.source});
  state.handled[inq.id] = {by, edited, infoError};
  persist();
}
async function initAi(){
  try { state.ai = (window.claude && typeof window.claude.use==="function") ? await window.claude.use("sample") : null; } catch(e){ state.ai = null; }
  bump();
}
/* 분류 → 초안. say 로 진행 상황을 알린다. 돌려주는 값은 화면에 띄울 결과 문장 */
async function aiDraft(inq, say){
  const D = state.drafts[inq.id];
  say("1/2 · Claude가 요청을 분류하는 중");
  try {
    const res = await state.ai.json(classifyPrompt(inq), {modelTier:"quick", cache:false});
    const cls = mergeAiClass(D.cls.rule || classifyRuleMulti(inq.text, inq.order), res);
    D.cls = cls; D.type = cls.types[0] || null;
    if (res && typeof res.ko === "string" && !inq.ko) D.ko = res.ko;
    delete state.confirmed[inq.id];
    if (cls.status === "unclear"){ D.ai = ""; D.current = ""; D.source = "—"; bump(); return "분류가 확실하지 않아 사람 확인으로 보냈습니다"; }
    bump(); say("2/2 · Claude가 요청 "+cls.types.length+"개에 대한 답장을 쓰는 중");
    const out = await state.ai.json(draftPrompt(inq, D.facts, cls.types), {cache:false});
    if (!out || typeof out.draft !== "string" || !out.draft.trim()) throw {code:"invalid_json"};
    D.ai = out.draft; D.current = out.draft; D.source = "Claude";
    bump(); return "Claude가 분류하고 초안을 썼습니다. 검사 결과를 확인하세요";
  } catch(e){
    return e && e.code==="not_granted" ? "Claude 사용이 허용되지 않아 규칙 분류와 템플릿 초안을 그대로 씁니다" : e && e.code==="rate_limited" ? "요청이 많습니다. 잠시 뒤 다시 눌러 주세요" : "만들지 못했습니다 ("+(e&&e.code||"오류")+"). 지금 분류와 초안을 그대로 씁니다";
  }
}
async function proposePolicyAi(P){
  const res = await state.ai.json("社内ポリシー文書を読み、ポリシー表の変更点だけをJSONで返してください。文書にない変更はしないこと。\n\n【現在のポリシー表】\n"+JSON.stringify(POLICY)+"\n\n【新しいポリシー文書（韓国語）】\n"+P.body+"\n\n期間で変わる値は配列で、各要素は {\"until\":\"YYYY-MM-DD\"} または {\"from\":\"YYYY-MM-DD\"} と \"days\"（数値）を持つ。\nJSONのみ：{\"patch\": {変更するキーだけ}, \"summary\": \"変更点の要約（韓国語、1文）\"}", {cache:false});
  if (!res || !validPatch(res.patch)) throw {code:"invalid_json"};
  return {patch:res.patch, summary:String(res.summary||""), source:"Claude 수정안"};
}
function applyPolicy(P, patch){
  applyPolicyPatch(Object.assign({}, P, {patch})); P.patch = patch;
  state.policyApplied[P.id] = true; state.policyView = null; state.manSel = "return";
  for (const k in state.drafts) if (!state.handled[k]) delete state.drafts[k];
  persist();
}
const evalTemplate = () => EVAL_SET.map(c => evalCase(c, null, "템플릿"));
async function evalAi(){
  const cases = EVAL_SET.filter(c => caseStatus(c) !== "unclear");
  const blocks = cases.map(c => { const f = lookupFacts({order:c.order, product:c.product}); return "## "+c.id+"\nお問い合わせ："+c.text+"\n答える依頼："+caseTypes(c).map(t=>TYPE_JP[t]).join("、")+"\n照会結果：\n"+f.rows.map(r=>"- "+r[0]+"："+r[1]).join("\n")+(f.data.customer?"\n- 顧客名："+f.data.customer:""); }).join("\n\n");
  const prompt = "あなたは日本向けアパレル通販「LOWELL STUDIO」のカスタマーサポート担当者です。以下の"+cases.length+"件それぞれに返信の下書きを日本語で書いてください。\n# 守ること\n- 事実は各件の照会結果とマニュアルだけを使う。番号・日付・住所・金額を新しく作らない。\n- わからないことは「担当者が確認のうえ改めてご連絡いたします」。\n- 「答える依頼」がすべてに答える。複数なら「■ ○○について」の見出しで順に答える。\n"+STYLE_RULES.map(r=>"- "+r).join("\n")+"\n\n# マニュアル\n"+MANUAL.map(m=>"【"+m.jp+"】\n"+m.body).join("\n\n")+"\n\n# お問い合わせ\n"+blocks+"\n\n# 出力\nJSONのみ：[{\"id\":\"E01\",\"draft\":\"...\"}, ...] 全件";
  const arr = await state.ai.json(prompt, {cache:false});
  if (!Array.isArray(arr)) throw {code:"invalid_json"};
  const map = {}; arr.forEach(x => { if (x && typeof x.id==="string" && typeof x.draft==="string") map[x.id] = x.draft; });
  return EVAL_SET.map(c => caseStatus(c)==="unclear" ? evalCase(c, null, "—") : evalCase(c, map[c.id] || "", map[c.id] ? "Claude" : "Claude 응답 없음"));
}

export {
  TODAY, POLICY, POLICY_LABEL, buildBodies, MANUAL, ORDERS, NO_ORDER, TYPES, QUALITY_SEED, CARRIER_REPLIES, EVAL_SET, CLS_STATUS,
  STATUS_KO, ROLES, state, persist, yen, manualOf, allInquiries, computeEta, customerOf, runChecks, qualityOf, routeOf, turnOf, isMine, isHumanD,
  prepare, setClass, queueItems, finish, notifyText, notifyPending, isManual, copyText, REPLY_KIND, replyText, diffChars, pendingDoc,
  policyValueText, caseTypes, caseStatus, evalTemplate, evalAi, initAi, aiDraft, proposePolicyAi, applyPolicy
};
