/**
 * 全產品成本利潤中心 — 回填 Ragic、缺漏補填、品牌隱藏、自訂通路
 * 依賴 profit-center.html 裡的全域變數與函式（PRODUCTS、FEES、SET、C、$、esc…）。
 * 寫入流程：只收有改過的欄位 → 預覽舊值→新值 → 使用者按確認 → 寫前重讀比對（被別人改過就跳過）
 * → 只送有改的欄位 → 寫後重讀核對。成本只在記憶體，不存瀏覽器、不上其他雲端。
 */
const EDIT_LABEL = {
  '成本單價': 'Ragic 成本單價（入系統）', '建議售價': '定價', '員購價(每月限購2)': '員購價', '批發價': '批發價', '最低售價': '最低售價'
};
const EDIT_BASE_FIELDS = ['建議售價', '員購價(每月限購2)', '批發價', '最低售價'];
function editPriceFields() { return EDIT_BASE_FIELDS.concat(FEES.priceFields.map(f => f.field).filter(f => C.RAGIC_FIELDS[f])); }
function labelOf(f) { return EDIT_LABEL[f] || f; }
function curValue(p, f) {
  const m = { '成本單價': p.costRaw, '建議售價': p.list, '員購價(每月限購2)': p.staff, '批發價': p.wholesale, '最低售價': p.minPrice, '廠商代號': p.supplierCode, '廠商簡稱': p.supplier };
  const v = f in m ? m[f] : p.prices[f];
  return v === null || v === undefined ? '' : String(v);
}
function supplierOptions() {
  const m = new Map();
  PRODUCTS.forEach(p => { if (p.supplierCode && p.supplier && !m.has(p.supplierCode)) m.set(p.supplierCode, p.supplier); });
  PO.suppliers.forEach(s => { if (s.code && s.name && !m.has(s.code)) m.set(s.code, s.name); });
  return [...m].sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant'));
}
function supplierSelect(attrs) {
  return '<select ' + attrs + '><option value="">選供貨商…</option>' + supplierOptions().map(x => '<option value="' + esc(x[0]) + '">' + esc(x[1] + '（' + x[0] + '）') + '</option>').join('') + '</select>';
}

// ── 商品明細裡的編輯區 ──
function editorHtml(i) {
  const p = PRODUCTS[i]; const aa = C.trueCost(p.costRaw, SET.sysMargin);
  const inp = (f) => '<div class="fg"><label>' + esc(labelOf(f)) + '</label><input type="text" inputmode="decimal" data-ef="' + esc(f) + '" data-old="' + esc(curValue(p, f)) + '" value="' + esc(curValue(p, f)) + '"></div>';
  return '<details class="editor" id="editor"><summary>✏️ 編輯成本與價格，存回 Ragic</summary>' +
    '<div class="sect">成本</div><div class="grid">' +
    '<div class="fg"><label>真實成本（未稅）</label><input type="text" inputmode="decimal" id="edTrue" value="' + (aa ? Math.round(aa * 100) / 100 : '') + '"></div>' +
    inp('成本單價') + '</div>' +
    '<div class="fxbox"><span>外幣換算：</span><select id="edCur">' + FEES.currencies.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '</select>' +
    '<input type="number" step="any" id="edForeign" placeholder="原幣價"> × <input type="number" step="any" id="edRate" placeholder="匯率"> × <input type="number" step="0.01" id="edDuty" title="運費＋關稅係數">' +
    '<button class="btn" type="button" onclick="edApplyFx()">帶入成本</button></div>' +
    '<div class="hint">兩個成本欄會互相換算（成本單價＝真實成本 ÷ (1 − 入系統毛利)）。外幣價與匯率只用來換算，<b>不會儲存</b>；寫進 Ragic 的只有成本單價。</div>' +
    '<div class="sect">定價與各賣場價</div><div class="grid">' + editPriceFields().map(inp).join('') + '</div>' +
    '<div class="sect">供貨商</div><div class="grid"><div class="fg"><label>目前：' + esc(p.supplier || '未填') + ' ' + esc(p.supplierCode) + '</label>' + supplierSelect('id="edSup"') + '</div></div>' +
    '<div class="row" style="margin-top:12px"><button class="btn pri" type="button" onclick="edPreview(' + i + ')">預覽變更</button><span class="status">沒改的欄位不會動；清空欄位＝不改。</span></div></details>';
}
function editorBind() {
  const t = $('edTrue'); if (!t) return;
  const raw = document.querySelector('[data-ef="成本單價"]');
  t.addEventListener('input', () => { const v = parseFloat(t.value); raw.value = v > 0 ? String(Math.round(C.toRagicCost(v, SET.sysMargin) * 100) / 100) : raw.dataset.old; });
  raw.addEventListener('input', () => { const v = C.trueCost(raw.value, SET.sysMargin); t.value = v ? Math.round(v * 100) / 100 : ''; });
  const setRate = () => { $('edRate').value = SET.cur[$('edCur').value] || 1; };
  $('edCur').value = 'USD'; setRate(); $('edDuty').value = SET.duty; $('edCur').onchange = setRate;
}
function edApplyFx() {
  const f = parseFloat($('edForeign').value), r = parseFloat($('edRate').value), d = parseFloat($('edDuty').value);
  if (!(f > 0 && r > 0 && d > 0)) return toast('原幣價、匯率、係數都要填');
  $('edTrue').value = Math.round(f * r * d * 100) / 100; $('edTrue').dispatchEvent(new Event('input'));
  toast('已帶入成本，確認後按「預覽變更」');
}
// 讀一組輸入框，回傳 {changes, errors}
function collect(p, inputs, supCode) {
  const changes = [], errors = [];
  inputs.forEach(el => {
    const f = el.dataset.ef, r = C.parseInput(f, el.value);
    if (el.value.trim() === el.dataset.old || r.skip) return;
    if (r.error) return errors.push(p.code + ' ' + r.error);
    if (!C.sameValue(f, el.dataset.old, r.value)) changes.push({ p, field: f, old: el.dataset.old, value: r.value });
  });
  if (supCode && supCode !== p.supplierCode) {
    const name = (supplierOptions().find(x => x[0] === supCode) || [])[1] || '';
    changes.push({ p, field: '廠商代號', old: p.supplierCode, value: supCode });
    if (name && name !== p.supplier) changes.push({ p, field: '廠商簡稱', old: p.supplier, value: name });
  }
  return { changes, errors };
}
function edPreview(i) {
  const p = PRODUCTS[i];
  const r = collect(p, [...document.querySelectorAll('#editor [data-ef]')], $('edSup').value);
  previewWrite(r, () => openProduct(i));
}

// ── 預覽與寫入 ──
let PENDING_WRITE = null;
function previewWrite(r, after) {
  if (r.errors.length) return alert(r.errors.slice(0, 8).join('\n'));
  if (!r.changes.length) return toast('沒有任何欄位被修改');
  PENDING_WRITE = { changes: r.changes, after, busy: false };
  const n = new Set(r.changes.map(c => c.p.code)).size;
  const warn = r.changes.filter(c => c.field !== '廠商代號' && c.field !== '廠商簡稱' && parseFloat(c.old) > 0 && Math.abs(parseFloat(c.value) / parseFloat(c.old) - 1) > 0.3).length;
  $('confirmBody').innerHTML = '<h2>即將寫入 Ragic 全產品總表：' + n + ' 個商品、' + r.changes.length + ' 個欄位</h2>' +
    (warn ? '<div class="banner">有 ' + warn + ' 個數字跟原值差超過 30%（黃底），請再看一次。</div>' : '') +
    '<div class="tbl" style="max-height:52vh;overflow:auto"><table><thead><tr><th class="l">貨號</th><th class="l">商品</th><th class="l">欄位</th><th>原值</th><th>新值</th><th class="l" id="wHead">結果</th></tr></thead><tbody>' +
    r.changes.map((c, k) => { const big = parseFloat(c.old) > 0 && Math.abs(parseFloat(c.value) / parseFloat(c.old) - 1) > 0.3;
      return '<tr class="' + (big ? 'hl' : '') + '"><td class="l">' + esc(c.p.code) + '</td><td class="l name">' + esc(c.p.name) + '</td><td class="l">' + esc(labelOf(c.field)) + '</td><td>' + esc(c.old || '（空）') + '</td><td><b>' + esc(c.value) + '</b></td><td class="l" id="wr' + k + '">—</td></tr>'; }).join('') +
    '</tbody></table></div><div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn" id="wCancel" onclick="closeConfirm()">取消</button><button class="btn pri" id="wGo" onclick="runWrite()">確認寫入 Ragic</button></div>';
  $('confirm').classList.add('show');
}
function closeConfirm() {
  if (PENDING_WRITE && PENDING_WRITE.busy) return toast('寫入中，請等完成');
  const done = PENDING_WRITE && PENDING_WRITE.done, after = PENDING_WRITE && PENDING_WRITE.after;
  $('confirm').classList.remove('show'); PENDING_WRITE = null;
  if (done && after) after();
}
async function ragicRecord(rid) {
  const r = await fetch(RAGIC_BASE + '/product/16/' + rid + '?api&v=3&naming=EID', { headers: { Authorization: 'Basic ' + getKey().replace(/^Basic\s+/i, '') } });
  const j = await r.json();
  if (!r.ok || j.status === 'ERROR' || !j[rid]) throw new Error(j.msg || '讀不到這筆資料（HTTP ' + r.status + '）');
  return j[rid];
}
async function ragicUpdate(rid, body, link) {
  const r = await fetch(RAGIC_BASE + '/product/16/' + rid + '?api&v=3&doFormula=true' + (link ? '&doLinkLoad=true' : ''), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + getKey().replace(/^Basic\s+/i, '') }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ msg: 'HTTP ' + r.status }));
  if (!r.ok || j.status !== 'SUCCESS') throw new Error(j.msg || 'Ragic 沒有回報成功（HTTP ' + r.status + '）');
}
function applyLocal(p, field, v) {
  const key = { '成本單價': 'costRaw', '建議售價': 'list', '員購價(每月限購2)': 'staff', '批發價': 'wholesale', '最低售價': 'minPrice' }[field];
  if (field === '廠商代號') p.supplierCode = v;
  else if (field === '廠商簡稱') p.supplier = v;
  else if (key) p[key] = C.num(v);
  else p.prices[field] = C.num(v);
}
// 一個商品寫一次；回傳每個欄位的結果文字
async function writeProduct(list) {
  const p = list[0].p;
  if (qs.get('demo')) { list.forEach(c => applyLocal(p, c.field, c.value)); return list.map(() => ({ ok: true, msg: '示範：已模擬寫入' })); }
  const before = await ragicRecord(p.rid);
  if (String(before['1000309'] || '') !== p.code) throw new Error('Ragic 這筆的貨號跟畫面不同，沒有寫入');
  const stale = list.filter(c => !C.sameValue(c.field, before[C.RAGIC_FIELDS[c.field]], c.old));
  if (stale.length) return list.map(c => ({ ok: false, msg: stale.includes(c) ? 'Ragic 現值已是 ' + (before[C.RAGIC_FIELDS[c.field]] || '（空）') + '，沒有寫入' : '同商品有欄位已被改過，整筆沒寫' }));
  const body = {}; list.forEach(c => body[C.RAGIC_FIELDS[c.field]] = c.value);
  await ragicUpdate(p.rid, body, list.some(c => c.field === '廠商代號'));
  const now = await ragicRecord(p.rid);
  return list.map(c => {
    const v = now[C.RAGIC_FIELDS[c.field]]; const ok = C.sameValue(c.field, v, c.value);
    applyLocal(p, c.field, v === undefined ? '' : String(v));
    return { ok, msg: ok ? '✅ 已寫入並核對' : '⚠️ 寫入後讀回是 ' + (v || '（空）') + '，請到 Ragic 看' };
  });
}
async function runWrite() {
  const w = PENDING_WRITE; if (!w || w.busy || w.done) return;
  if (!qs.get('demo') && !hasKey()) return toast('沒有金鑰');
  w.busy = true; $('wGo').disabled = true; $('wCancel').disabled = true;
  const groups = new Map(); w.changes.forEach((c, k) => { if (!groups.has(c.p)) groups.set(c.p, []); groups.get(c.p).push({ c, k }); });
  let ok = 0, bad = 0, n = 0;
  for (const g of groups.values()) {
    $('wGo').textContent = '寫入中 ' + (++n) + ' / ' + groups.size;
    let res;
    try { res = await writeProduct(g.map(x => x.c)); }
    catch (e) { res = g.map(() => ({ ok: false, msg: '失敗：' + e.message })); }
    res.forEach((r, j) => { r.ok ? ok++ : bad++; const cell = $('wr' + g[j].k); cell.textContent = r.msg; cell.className = 'l ' + (r.ok ? 'pos' : 'neg'); });
  }
  w.busy = false; w.done = true; $('wGo').textContent = '完成：成功 ' + ok + '、未寫入 ' + bad; $('wCancel').disabled = false; $('wCancel').textContent = '關閉';
  relink(); render(); if (!missingDirty()) renderMissing(); renderCheck();
}

// ── 缺漏儀表板：直接補填 ──
const MISS = { sel: null, q: '', limit: 40 };
function missingList() {
  if (MISS.sel === null || !window._missItems) return [];
  const it = window._missItems[MISS.sel];
  let l = it[3];
  if (MISS.q) l = l.filter(p => C.matchTokens(p.hay, MISS.q));
  return l;
}
function missingDirty() { return [...document.querySelectorAll('#missGrid [data-ef]')].some(e => e.value.trim() !== e.dataset.old) || [...document.querySelectorAll('#missGrid [data-sup]')].some(e => e.value); }
function renderMissGrid() {
  const box = $('missGrid'); if (!box) return;
  if (MISS.sel === null) { box.innerHTML = '<div class="empty">點上面任一張卡片，就能在這裡直接補資料。</div>'; $('missBar').style.display = 'none'; return; }
  $('missBar').style.display = '';
  const all = missingList(), list = all.slice(0, MISS.limit);
  $('missTitle').textContent = window._missItems[MISS.sel][0] + '：' + all.length.toLocaleString() + ' 筆（顯示 ' + list.length + '）';
  if (!list.length) { box.innerHTML = '<div class="empty">這一類沒有缺資料的商品 🎉</div>'; return; }
  const cols = ['成本單價'].concat(editPriceFields());
  box.innerHTML = '<table class="gridtbl"><thead><tr><th class="l stick">商品</th><th class="l">供貨商</th>' + cols.map(f => '<th class="l">' + esc(labelOf(f)) + '</th>').join('') + '<th></th></tr></thead><tbody>' +
    list.map(p => { const i = PRODUCTS.indexOf(p);
      return '<tr data-row="' + i + '"><td class="l stick name"><b>' + esc(p.code) + '</b> ' + esc(p.name) + '<small>' + esc(p.brand) + '</small></td>' +
        '<td class="l">' + (p.supplier ? esc(p.supplier) : supplierSelect('data-sup="1"')) + '</td>' +
        cols.map(f => { const v = curValue(p, f); return '<td class="l"><input type="text" inputmode="decimal" class="cell' + (v ? '' : ' miss') + '" data-ef="' + esc(f) + '" data-old="' + esc(v) + '" value="' + esc(v) + '"></td>'; }).join('') +
        '<td><button class="btn" onclick="openProduct(' + i + ')">明細</button>' + (qs.get('demo') ? '' : ' <a class="btn" target="_blank" rel="noopener" href="' + RAGIC_BASE + '/product/16/' + p.rid + '">Ragic</a>') + '</td></tr>'; }).join('') + '</tbody></table>' +
    (all.length > list.length ? '<div class="empty"><button class="btn" onclick="missMore()">再顯示 40 筆</button></div>' : '');
}
function missMore() { if (missingDirty() && !confirm('這頁有還沒存的輸入，載入更多會清掉。要繼續嗎？')) return; MISS.limit += 40; renderMissGrid(); }
function missPreview() {
  const changes = [], errors = [];
  document.querySelectorAll('#missGrid tr[data-row]').forEach(tr => {
    const p = PRODUCTS[+tr.dataset.row], sup = tr.querySelector('[data-sup]');
    const r = collect(p, [...tr.querySelectorAll('[data-ef]')], sup ? sup.value : '');
    changes.push(...r.changes); errors.push(...r.errors);
  });
  previewWrite({ changes, errors }, () => { $('missGrid').innerHTML = ''; renderMissing(); });
}

// ── 品牌隱藏選單 ──
function saveSet() { try { localStorage.setItem(LS_SET, JSON.stringify(SET)); } catch (e) {} }
function brandCounts() { const m = new Map(); PRODUCTS.forEach(p => { if (p.brand) m.set(p.brand, (m.get(p.brand) || 0) + 1); }); (SET.hidden || []).forEach(b => { if (!m.has(b)) m.set(b, 0); }); return [...m].sort((a, b) => a[0].localeCompare(b[0], 'zh-Hant')); }
function renderBrandPicker() {
  const box = $('brandPick'); if (!box) return;
  const q = $('brandQ').value.trim(), hid = new Set(SET.hidden || []), all = brandCounts();
  $('brandSum').textContent = '已隱藏 ' + hid.size + ' / ' + all.length + ' 個品牌';
  const list = all.filter(b => !q || C.matchTokens(b[0], q));
  box.innerHTML = list.length ? list.map(b => '<label class="pick' + (hid.has(b[0]) ? ' on' : '') + '"><input type="checkbox" data-brand="' + esc(b[0]) + '"' + (hid.has(b[0]) ? ' checked' : '') + '> ' + esc(b[0]) + ' <small>' + b[1] + '</small></label>').join('') : '<div class="empty">' + (all.length ? '沒有符合的品牌' : '載入商品資料後這裡會列出所有品牌') + '</div>';
  box.querySelectorAll('input').forEach(c => c.onchange = () => { setHidden([c.dataset.brand], c.checked); });
}
function setHidden(brands, on) {
  const s = new Set(SET.hidden || []); brands.forEach(b => on ? s.add(b) : s.delete(b)); SET.hidden = [...s]; saveSet();
  S.brand = ''; renderBrandPicker(); fillBrandSel(); render(); renderMissing(); renderCheck();
}
function brandBulk(on) { const q = $('brandQ').value.trim(); const l = brandCounts().map(b => b[0]).filter(b => !q || C.matchTokens(b, q)); if (on && !q) return toast('先搜尋要隱藏的關鍵字，再整批勾選'); setHidden(l, on); }
function openBrandPicker() { gotoTab('settings'); renderBrandPicker(); $('brandCard').scrollIntoView({ behavior: 'smooth' }); }

// ── 自訂通路（只含名稱與抽成比率，存在這個瀏覽器，可匯出給同事）──
const LS_CH = 'fb_pc_channels';
let CUSTOM = [];
function cleanChannel(c) {
  const total = Number(c && c.total);
  if (!c || !String(c.name || '').trim() || !(total >= 0 && total < 1)) return null;
  return { id: /^c_[\w]+$/.test(c.id) ? c.id : 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: String(c.name).trim(), total, tax: c.tax > 0 ? 0.05 : 0,
    field: FEES.priceFields.some(f => f.field === c.field) ? c.field : '', optional: !!c.optional, custom: true };
}
function loadChannels() {
  let raw = []; try { raw = JSON.parse(localStorage.getItem(LS_CH) || '[]'); } catch (e) {}
  CUSTOM = (Array.isArray(raw) ? raw : []).map(cleanChannel).filter(Boolean); applyChannels();
}
function applyChannels() { FEES.unscheduled = (FEES.unscheduled || []).filter(c => !c.custom).concat(CUSTOM); }
function saveChannels() { try { localStorage.setItem(LS_CH, JSON.stringify(CUSTOM)); } catch (e) {} applyChannels(); renderChannels(); fillChkField(); render(); renderCheck(); renderSb(); renderReorder(); }
function renderChannels() {
  $('chField').innerHTML = '<option value="">不對應（只做試算）</option>' + FEES.priceFields.map(f => '<option>' + esc(f.field) + '</option>').join('');
  const list = FEES.unscheduled || [];
  $('chList').innerHTML = '<table><thead><tr><th class="l">通路</th><th>總抽成</th><th class="l">成本是否 ×1.05</th><th class="l">套用的賣場價欄</th><th class="l">計入最差利潤</th><th></th></tr></thead><tbody>' +
    list.map(c => '<tr><td class="l">' + esc(c.name) + (c.custom ? ' <span class="badge b-good">自訂</span>' : '') + '</td><td>' + pc(c.total) + '</td><td class="l">' + (c.tax > 0 ? '是' : '否') + '</td><td class="l">' + esc(c.field || (FEES.priceFields.find(f => f.platform === c.id) || {}).field || '—') + '</td><td class="l">' + (c.optional ? '否' : '是') + '</td><td>' + (c.custom ? '<button class="btn" onclick="chEdit(\'' + c.id + '\')">改</button> <button class="btn" onclick="chDel(\'' + c.id + '\')">刪</button>' : '') + '</td></tr>').join('') + '</tbody></table>';
}
let CH_EDIT = '';
function chSave() {
  const c = cleanChannel({ id: CH_EDIT, name: $('chName').value, total: parseFloat($('chTotal').value) / 100, tax: $('chTax').checked ? 0.05 : 0, field: $('chField').value, optional: !$('chCount').checked });
  if (!c) return toast('要填通路名稱，抽成填 0～99 的百分比');
  const k = CUSTOM.findIndex(x => x.id === c.id); if (k >= 0) CUSTOM[k] = c; else CUSTOM.push(c);
  chReset(); saveChannels(); toast('通路已儲存（這個瀏覽器）');
}
function chReset() { CH_EDIT = ''; $('chName').value = ''; $('chTotal').value = ''; $('chTax').checked = true; $('chCount').checked = true; $('chBtn').textContent = '新增通路'; }
function chEdit(id) { const c = CUSTOM.find(x => x.id === id); if (!c) return; CH_EDIT = id; $('chName').value = c.name; $('chTotal').value = Math.round(c.total * 10000) / 100; $('chTax').checked = c.tax > 0; $('chCount').checked = !c.optional; $('chField').value = c.field; $('chBtn').textContent = '儲存修改'; $('chName').focus(); }
function chDel(id) { const c = CUSTOM.find(x => x.id === id); if (!c || !confirm('刪除自訂通路「' + c.name + '」？')) return; CUSTOM = CUSTOM.filter(x => x.id !== id); chReset(); saveChannels(); }
function chExport() { if (!CUSTOM.length) return toast('沒有自訂通路'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ channels: CUSTOM }, null, 1)], { type: 'application/json' })); a.download = '自訂通路_' + today() + '.json'; a.click(); }
function chImport(file) {
  const fr = new FileReader();
  fr.onload = () => { try { const l = (JSON.parse(fr.result).channels || []).map(cleanChannel).filter(Boolean); l.forEach(c => { const k = CUSTOM.findIndex(x => x.id === c.id); if (k >= 0) CUSTOM[k] = c; else CUSTOM.push(c); }); saveChannels(); toast('已匯入 ' + l.length + ' 個通路'); } catch (e) { toast('檔案格式不對'); } };
  fr.readAsText(file);
}
