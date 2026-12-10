/**
 * 全產品成本利潤中心 — 計算核心（純函式，無網路、無儲存）
 * 公式出處：Jennifer 的 Sheet「(訂價)新品成本毛利率計算總表」
 *   真實未稅成本 AA = Ragic「成本單價」× (1 − 入系統毛利)   （成本單價是「入系統成本」＝ AA ÷ 0.9）
 *   含稅成本     = AA × 1.05
 *   階梯價（未稅）= AA ÷ (1 − 毛利率)；稅外加 = 未稅 × 1.05
 *   平台利潤     = 售價 − 售價 × 平台總抽成 − 成本 × (平台有稅金 ? 1.05 : 1)
 *   打平價       = 成本 × (1.05 或 1) ÷ (1 − 平台總抽成)，小數無條件進位
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ProfitCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TAX = 1.05;

  function num(v) {
    if (v === undefined || v === null || v === '') return null;
    const n = parseFloat(String(v).replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }

  // Ragic 成本單價 → 真實未稅成本；沒填或 0 → null
  function trueCost(ragicCostUnit, sysMargin) {
    const n = num(ragicCostUnit);
    if (n === null || n <= 0) return null;
    return n * (1 - (sysMargin === undefined ? 0.10 : sysMargin));
  }

  // 真實未稅成本 → 要寫回 Ragic 的成本單價（先預留，第一版不寫入）
  function toRagicCost(aa, sysMargin) {
    return aa / (1 - (sysMargin === undefined ? 0.10 : sysMargin));
  }

  function ladder(aa, margins) {
    return margins.map(m => ({ m, ex: aa / (1 - m), inc: aa / (1 - m) * TAX }));
  }

  // 依日期挑出生效中的費率期；date 格式 YYYY-MM-DD
  function scheduleAt(schedules, date) {
    const hit = schedules.filter(s => s.effective <= date && (!s.until || date <= s.until));
    if (hit.length) return hit[hit.length - 1];
    // 日期落在空窗：取生效日最近且不晚於該日的，否則取最早的
    const past = schedules.filter(s => s.effective <= date);
    return past.length ? past[past.length - 1] : schedules[0];
  }

  function latestSchedule(schedules) {
    return schedules.slice().sort((a, b) => a.effective.localeCompare(b.effective)).pop();
  }

  function findPlatform(fees, schedule, id) {
    if (!id) return null;
    const hit = schedule.platforms.find(p => p.id === id);
    if (hit) return hit;
    return (fees.unscheduled || []).find(p => p.id === id) || null;
  }

  function costMult(p) { return p.tax > 0 ? TAX : 1; }

  function profit(price, aa, p) {
    return price - price * p.total - aa * costMult(p);
  }

  // 利潤 ÷ 售價；售價不合理時 null
  function marginRate(price, aa, p) {
    return price > 0 ? profit(price, aa, p) / price : null;
  }

  // 達到目標利潤率 t（以售價為分母）的最低售價；t=0 即打平價
  function breakEven(aa, p, t) {
    const d = 1 - p.total - (t || 0);
    if (d <= 0) return null;
    return Math.ceil(aa * costMult(p) / d - 1e-9);
  }

  function norm(s) {
    return String(s === undefined || s === null ? '' : s).normalize('NFKC').toLowerCase();
  }

  // 全形半形、大小寫不分；多個詞用空白分隔，需全部命中
  function matchTokens(haystack, query) {
    const toks = norm(query).split(/\s+/).filter(Boolean);
    const h = norm(haystack);
    return toks.every(t => h.includes(t));
  }

  // Ragic 單筆原始資料 → 精簡商品物件（欄位名稱即 Ragic 表單的欄位名稱）
  function normalizeProduct(raw, priceFields) {
    const prices = {};
    (priceFields || []).forEach(pf => { prices[pf.field] = num(raw[pf.field]); });
    const o = {
      rid: raw._ragicId,
      code: String(raw['產品代號'] || '').trim(),
      name: String(raw['產品名稱'] || '').trim(),
      en: String(raw['英文名稱'] || '').trim(),
      brand: String(raw['品牌'] || '').trim(),
      supplier: String(raw['廠商簡稱'] || '').trim(),
      supplierCode: String(raw['廠商代號'] || '').trim(),
      ean: String(raw['EAN13碼'] || '').trim(),
      intl: String(raw['國際條碼 (盒損不要填)'] || '').trim(),
      costRaw: num(raw['成本單價']),
      list: num(raw['建議售價']),
      staff: num(raw['員購價(每月限購2)']),
      wholesale: num(raw['批發價']),
      minPrice: num(raw['最低售價']),
      prices,
      saleStatus: String(raw['販售狀態'] || '').trim(),
      listed: String(raw['持續上架'] || '').trim(),
      cond: String(raw['商品狀態'] || '').trim(),
      cat: String(raw['大類名稱'] || '').trim(),
      mid: String(raw['中類名稱'] || '').trim(),
      image: String(raw['產品圖片'] || '').trim(),
      lastIn: String(raw['最後進貨日'] || '').trim(),
      qty: num(raw['數量'])
    };
    o.hay = [o.code, o.name, o.en, o.brand, o.supplier, o.supplierCode, o.ean, o.intl].join(' ');
    return o;
  }

  function isDiscontinued(p) {
    return p.saleStatus === '已停產';
  }

  const STATUS_HIDE = { hideDisc: '已停產', hidePause: '暫停販售', hideSold: '售完為止' };
  // 套組：販售狀態標套組，或中類名稱是「○○組合」
  function isSet(p) { return p.saleStatus === '套組' || /組合$/.test(p.mid || ''); }
  // 缺漏儀表板不列：套組、贈品、耗材包材
  function isNonGoods(p) { return isSet(p) || p.cat === '贈品' || p.cat === '耗材' || p.mid === '小樣贈品' || p.mid === '包裝耗材' || p.brand === '贈品'; }
  function isStatusHidden(p, flags) {
    if (flags.hideSet && isSet(p)) return true;
    return Object.keys(STATUS_HIDE).some(k => flags[k] && p.saleStatus === STATUS_HIDE[k]);
  }

  // 排序：空值一律排最後，不受升降冪影響
  function sortBy(list, getter, dir) {
    const d = dir === 'desc' ? -1 : 1;
    const empty = v => v === null || v === undefined || v === '';
    return list.map((x, i) => [x, getter(x), i]).sort((a, b) => {
      const ea = empty(a[1]), eb = empty(b[1]);
      if (ea || eb) return ea && eb ? a[2] - b[2] : (ea ? 1 : -1);
      const c = typeof a[1] === 'number' && typeof b[1] === 'number' ? a[1] - b[1] : String(a[1]).localeCompare(String(b[1]), 'zh-Hant');
      return c ? c * d : a[2] - b[2];
    }).map(x => x[0]);
  }

  // 某個賣場價欄要套哪些通路：原本的主要平台＋額外通路（含自訂）
  function channelIdsFor(fees, field) {
    const pf = fees.priceFields.find(f => f.field === field);
    const out = pf && pf.platform ? [{ id: pf.platform, optional: false }] : [];
    (fees.unscheduled || []).forEach(c => { if (c.field === field) out.push({ id: c.id, optional: !!c.optional }); });
    return out;
  }

  // ───────────── 回填 Ragic（全產品總表 product/16）─────────────
  // 欄位編號：2026-12-03 用同一批資料的「欄名版」與「編號版」逐筆比對＋清單表頭確認
  const RAGIC_FIELDS = {
    '成本單價': '1000314', '建議售價': '1000335', '員購價(每月限購2)': '1001143', '批發價': '1001875', '最低售價': '1000325',
    '官網': '1001868', '一般賣場-玩美': '1001870', '一般－活動日特價': '1001873', '寶媽': '1001872', '桑爹': '1001871',
    '蝦皮商城-LaLaV': '1001869', '商城－活動日特價': '1001877', 'LINE購物商城': '1001874', '酷澎': '1001876',
    '廠商代號': '1000317', '廠商簡稱': '1000318'
  };
  const TEXT_FIELDS = { '廠商代號': 1, '廠商簡稱': 1 };
  function sameValue(field, a, b) {
    if (TEXT_FIELDS[field]) return String(a === undefined || a === null ? '' : a).trim() === String(b === undefined || b === null ? '' : b).trim();
    const x = num(a), y = num(b);
    return x === null || y === null ? x === y : Math.abs(x - y) < 0.005;
  }
  // 輸入框內容 → 要寫的值；空白＝不改（不提供清空，避免誤刪）
  function parseInput(field, text) {
    const t = String(text === undefined || text === null ? '' : text).trim();
    if (!t) return { skip: true };
    if (TEXT_FIELDS[field]) return { value: t };
    const n = num(t);
    if (n === null || !/^[0-9][0-9,]*(\.[0-9]+)?$/.test(t) || n <= 0) return { error: field + ' 要填大於 0 的數字' };
    return { value: String(Math.round(n * 100) / 100) };
  }


  // ───────────── 第二階段：採購單歷史、配對、供應商、訂貨檢查 ─────────────
  const CUR_MAP = { '美金': 'USD', '人民幣': 'CNY', '韓元': 'KRW', '韓幣': 'KRW', '日圓': 'JPY', '日幣': 'JPY', '台幣': 'TWD', '新台幣': 'TWD' };
  function curId(name) { const n = String(name || '').trim(); return CUR_MAP[n] || (/^[A-Z]{3}$/.test(n) ? n : ''); }

  // 品名正規化：全半形、大小寫、空白與符號都不分，只留文字數字
  function normName(s) {
    return norm(s).replace(/[^0-9a-z㐀-鿿]/g, '');
  }
  const BG_CACHE = new Map();
  function bigrams(s) {
    if (BG_CACHE.has(s)) return BG_CACHE.get(s);
    const set = new Set(); BG_CACHE.set(s, set);
    if (s.length === 1) set.add(s);
    for (let i = 0; i < s.length - 1; i++) set.add(s.substr(i, 2));
    return set;
  }
  function similarity(a, b) {
    const A = bigrams(normName(a)), B = bigrams(normName(b));
    if (!A.size || !B.size) return 0;
    let inter = 0; A.forEach(x => { if (B.has(x)) inter++; });
    return inter / (A.size + B.size - inter);
  }
  function lineKey(supplier, name) { return normName(supplier) + '|' + normName(name); }

  // Ragic 採購單（含子表格）→ 精簡結構
  function normalizePO(raw) {
    const subKey = Object.keys(raw).find(k => k.indexOf('_subtable') === 0);
    const sub = subKey && raw[subKey] ? Object.values(raw[subKey]) : [];
    const po = {
      no: String(raw['採購單號'] || '').trim(),
      date: String(raw['採購日期'] || '').trim().replace(/\//g, '-'),
      supplier: String(raw['廠商名稱'] || '').trim(),
      supplierCode: String(raw['廠商編號'] || '').trim(),
      cur: curId(raw['原幣幣別']),
      rate: num(raw['匯率*']),
      lines: []
    };
    sub.forEach(l => {
      const name = String(l['商品名稱'] || '').trim(), code = String(l['商品代號'] || '').trim();
      if (!name && !code) return;
      po.lines.push({
        code, ean: String(l['國際條碼'] || '').trim(), name,
        foreign: num(l['原幣金額']), twd: num(l['台幣單價(未稅)']), qty: num(l['數量']),
        po: po.no, date: po.date, supplier: po.supplier, cur: po.cur, rate: po.rate
      });
    });
    return po;
  }

  function buildIndex(products) {
    const byCode = new Map(), byEan = new Map();
    products.forEach(p => {
      if (p.code) byCode.set(p.code, p);
      [p.ean, p.intl].forEach(e => { if (e && !byEan.has(e)) byEan.set(e, p); });
    });
    return { byCode, byEan };
  }

  // 一行採購明細 → 對到的商品與依據；對不到回 null（linkMap：{ lineKey: 貨號 }，Jennifer 確認過的）
  function matchLine(line, idx, linkMap) {
    if (line.code && idx.byCode.has(line.code)) return { p: idx.byCode.get(line.code), how: '貨號' };
    if (line.ean && idx.byEan.has(line.ean)) return { p: idx.byEan.get(line.ean), how: '條碼' };
    const k = lineKey(line.supplier, line.name);
    const code = linkMap && linkMap[k];
    if (code && idx.byCode.has(code)) return { p: idx.byCode.get(code), how: '已確認' };
    return null;
  }

  // 候選：品名相似（同供貨商加分）。只列分數夠高的前 n 個，仍要 Jennifer 確認
  function candidates(line, products, n) {
    const out = [];
    products.forEach(p => {
      let sc = similarity(line.name, p.name);
      if (p.en) sc = Math.max(sc, similarity(line.name, p.en));
      if (line.supplier && p.supplier === line.supplier) sc += 0.1;
      if (sc >= 0.3) out.push({ p, score: Math.min(1, sc) });
    });
    return out.sort((a, b) => b.score - a.score).slice(0, n || 3);
  }

  // 整合：pos 採購單、products 商品、linkMap 已確認對照
  function linkAll(pos, products, linkMap) {
    const idx = buildIndex(products);
    const linked = new Map();       // 貨號 → 明細[]（新→舊）
    const pendMap = new Map();      // lineKey → 群組
    const suppliers = new Map();    // 廠商名稱 → 資料
    pos.forEach(po => {
      const sp = suppliers.get(po.supplier) || suppliers.set(po.supplier, { name: po.supplier, code: po.supplierCode, pos: new Set(), lines: 0, last: '', lastCur: '', lastRate: null, codes: new Set() }).get(po.supplier);
      sp.pos.add(po.no); if (!sp.code) sp.code = po.supplierCode;
      if (po.date > sp.last) { sp.last = po.date; sp.lastCur = po.cur; sp.lastRate = po.rate; }
      po.lines.forEach(l => {
        sp.lines++;
        const m = matchLine(l, idx, linkMap);
        if (m) {
          l.how = m.how; sp.codes.add(m.p.code);
          if (!linked.has(m.p.code)) linked.set(m.p.code, []);
          linked.get(m.p.code).push(l);
        } else {
          const k = lineKey(l.supplier, l.name);
          if (!pendMap.has(k)) pendMap.set(k, { key: k, supplier: l.supplier, name: l.name, ean: l.ean, count: 0, qty: 0, last: '', lines: [] });
          const g = pendMap.get(k); g.count++; g.qty += l.qty || 0; g.lines.push(l);
          if (l.date > g.last) { g.last = l.date; g.ean = l.ean || g.ean; }
        }
      });
    });
    linked.forEach(arr => arr.sort((a, b) => (b.date + b.po).localeCompare(a.date + a.po)));
    const pending = [...pendMap.values()].sort((a, b) => b.last.localeCompare(a.last));
    return { linked, pending, suppliers };
  }

  // 同一商品各供貨商的最新一筆（比價用），價格低→高
  function supplierCompare(lines) {
    const latest = new Map();
    lines.forEach(l => { const k = l.supplier; if (!latest.has(k)) latest.set(k, l); });
    return [...latest.values()].sort((a, b) => (a.twd === null ? 1e12 : a.twd) - (b.twd === null ? 1e12 : b.twd));
  }

  // 訂貨檢查：以新匯率重算外幣明細的台幣未稅成本（原幣×匯率×運費關稅係數）
  function costAtRate(line, rate, duty) {
    if (!(line.foreign > 0) || !(rate > 0)) return null;
    return line.foreign * rate * (duty || 1.16);
  }

  return { STATUS_HIDE, isSet, isNonGoods, isStatusHidden, sortBy, channelIdsFor, RAGIC_FIELDS, TEXT_FIELDS, sameValue, parseInput, TAX, num, trueCost, toRagicCost, ladder, scheduleAt, latestSchedule, findPlatform,
           costMult, profit, marginRate, breakEven, norm, matchTokens, normalizeProduct, isDiscontinued,
           curId, normName, similarity, lineKey, normalizePO, buildIndex, matchLine, candidates, linkAll, supplierCompare, costAtRate };
});
