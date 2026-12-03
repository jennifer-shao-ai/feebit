/**
 * 全產品成本利潤中心 — 我的原始成本（私人保險箱）
 * 只存在這台電腦的這個瀏覽器，用自訂密碼加密（PBKDF2 + AES-GCM）；不上傳、不寫 Ragic、不進 repo。
 * 密碼與解開後的內容只在記憶體，重新整理即上鎖。忘記密碼無法救回。
 */
const LS_VAULT = 'fb_pc_vault';
const VAULT = { key: null, salt: null, rows: [], use: false, q: '', edit: '' };
const b64 = u => { let s = ''; u = new Uint8Array(u); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function vaultDerive(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function vaultSeal(key, salt, rows) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(rows)));
  return JSON.stringify({ v: 1, salt: b64(salt), iv: b64(iv), data: b64(data) });
}
async function vaultOpen(pass, text) {
  const o = JSON.parse(text); const salt = unb64(o.salt); const key = await vaultDerive(pass, salt);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.data));
  return { key, salt, rows: JSON.parse(new TextDecoder().decode(plain)) };
}
function vaultStored() { try { return localStorage.getItem(LS_VAULT) || ''; } catch (e) { return ''; } }
async function vaultSave() { localStorage.setItem(LS_VAULT, await vaultSeal(VAULT.key, VAULT.salt, VAULT.rows)); }

async function vaultUnlock() {
  const pass = $('vPass').value, stored = vaultStored();
  try {
    if (!stored) {
      if (pass.length < 8) return toast('密碼至少 8 個字');
      if (pass !== $('vPass2').value) return toast('兩次密碼不一樣');
      VAULT.salt = crypto.getRandomValues(new Uint8Array(16)); VAULT.key = await vaultDerive(pass, VAULT.salt); VAULT.rows = []; await vaultSave();
    } else Object.assign(VAULT, await vaultOpen(pass, stored));
  } catch (e) { VAULT.key = null; return toast(stored ? '密碼不對' : '建立失敗：' + e.message); }
  $('vPass').value = ''; $('vPass2').value = ''; vaultRefresh();
}
function vaultLock() { Object.assign(VAULT, { key: null, salt: null, rows: [], use: false, edit: '' }); $('modalBody').innerHTML = ''; closeModal(); vaultReset(); vaultRefresh(); }
function vaultRefresh() { renderVault(); if (PRODUCTS.length) { render(); renderCheck(); renderReorder(); } }

// 某商品最新一筆原始成本
function vaultRows(code) { return VAULT.rows.filter(r => code && r.code === code).sort((a, b) => b.date.localeCompare(a.date)); }
function vaultCost(code) { if (!VAULT.key || !VAULT.use) return null; const r = vaultRows(code)[0]; return r ? r.twd : null; }

function vaultCalc() {
  const f = parseFloat($('vForeign').value), r = parseFloat($('vRate').value), d = parseFloat($('vDuty').value);
  const t = f > 0 && r > 0 && d > 0 ? Math.round(f * r * d * 100) / 100 : null;
  $('vTwd').textContent = t === null ? '—' : f1(t); return t;
}
function vaultReset() {
  VAULT.edit = ''; ['vCode', 'vName', 'vSup', 'vForeign', 'vNote'].forEach(id => $(id).value = '');
  $('vDate').value = today(); $('vDuty').value = SET.duty; $('vRate').value = SET.cur[$('vCur').value] || 1; $('vBtn').textContent = '新增紀錄'; vaultCalc();
}
function vaultCodeChange() { const p = PRODUCTS.find(x => x.code === $('vCode').value.trim()); if (p) { $('vName').value = p.name; if (!$('vSup').value) $('vSup').value = p.supplier; } }
async function vaultAdd() {
  if (!VAULT.key) return;
  const twd = vaultCalc(), code = $('vCode').value.trim(), name = $('vName').value.trim();
  if (twd === null) return toast('原幣價、匯率、係數都要填');
  if (!code && !name) return toast('貨號或品名至少填一個');
  const row = { id: VAULT.edit || Date.now().toString(36) + Math.random().toString(36).slice(2, 6), code, name, supplier: $('vSup').value.trim(), date: $('vDate').value || today(), cur: $('vCur').value,
    foreign: parseFloat($('vForeign').value), rate: parseFloat($('vRate').value), duty: parseFloat($('vDuty').value), twd, note: $('vNote').value.trim() };
  const k = VAULT.rows.findIndex(x => x.id === row.id); if (k >= 0) VAULT.rows[k] = row; else VAULT.rows.push(row);
  try { await vaultSave(); } catch (e) { return toast('存不進瀏覽器：' + e.message); }
  vaultReset(); vaultRefresh(); toast('已加密儲存在這台電腦');
}
function vaultFill(r) { ['vCode', 'vName', 'vSup', 'vDate', 'vCur', 'vForeign', 'vRate', 'vDuty', 'vNote'].forEach(id => { const k = { vCode: 'code', vName: 'name', vSup: 'supplier', vDate: 'date', vCur: 'cur', vForeign: 'foreign', vRate: 'rate', vDuty: 'duty', vNote: 'note' }[id]; $(id).value = r[k]; }); vaultCalc(); }
function vaultEdit(id) { const r = VAULT.rows.find(x => x.id === id); if (!r) return; VAULT.edit = id; vaultFill(r); $('vBtn').textContent = '儲存修改'; $('p-vault').scrollIntoView({ behavior: 'smooth' }); }
async function vaultDel(id) { const r = VAULT.rows.find(x => x.id === id); if (!r || !confirm('刪除這筆紀錄？\n' + r.date + ' ' + (r.code || '') + ' ' + r.name)) return; VAULT.rows = VAULT.rows.filter(x => x.id !== id); await vaultSave(); vaultRefresh(); }
function vaultForProduct(i) { const p = PRODUCTS[i]; if (!VAULT.key) return; closeModal(); gotoTab('vault'); vaultReset(); $('vCode').value = p.code; vaultCodeChange(); $('vForeign').focus(); }

function vaultExport() {
  const s = vaultStored(); if (!s) return toast('還沒有資料');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([s], { type: 'application/json' })); a.download = '原始成本備份_加密_' + today() + '.json'; a.click();
}
async function vaultImport(file) {
  try {
    const text = await file.text(); const pass = prompt('輸入這個備份檔的密碼'); if (!pass) return;
    const o = await vaultOpen(pass, text);
    if (!VAULT.key) {
      if (vaultStored()) return toast('請先解鎖現有資料再匯入合併');
      localStorage.setItem(LS_VAULT, text); Object.assign(VAULT, o);
    } else {
      let added = 0; o.rows.forEach(r => { if (!VAULT.rows.some(x => x.id === r.id)) { VAULT.rows.push(r); added++; } });
      await vaultSave(); toast('合併完成，新增 ' + added + ' 筆（同一筆保留目前版本）');
    }
    vaultRefresh();
  } catch (e) { toast('匯入失敗：密碼不對或檔案格式不對'); }
}

function renderVault() {
  const open = !!VAULT.key, has = !!vaultStored();
  $('vLocked').style.display = open ? 'none' : ''; $('vOpen').style.display = open ? '' : 'none';
  $('vLockTitle').textContent = has ? '輸入密碼解鎖' : '第一次使用：設定一組密碼（至少 8 個字）';
  $('vPass2').style.display = has ? 'none' : ''; $('vGo').textContent = has ? '解鎖' : '建立';
  if (!open) { $('vList').innerHTML = ''; return; }
  $('vUse').checked = VAULT.use;
  const q = VAULT.q.trim();
  const rows = VAULT.rows.filter(r => !q || C.matchTokens([r.code, r.name, r.supplier, r.note].join(' '), q)).sort((a, b) => b.date.localeCompare(a.date));
  $('vList').innerHTML = rows.length ? '<table><thead><tr><th class="l">日期</th><th class="l">貨號</th><th class="l">品名</th><th class="l">供貨商</th><th>幣別</th><th>原幣價</th><th>匯率</th><th>係數</th><th>台幣成本(未稅)</th><th class="l">備註</th><th></th></tr></thead><tbody>' +
    rows.slice(0, 300).map(r => '<tr><td class="l">' + esc(r.date) + '</td><td class="l">' + esc(r.code || '（新品）') + '</td><td class="l name">' + esc(r.name) + '</td><td class="l">' + esc(r.supplier) + '</td><td>' + esc(r.cur) + '</td><td>' + esc(r.foreign) + '</td><td>' + esc(r.rate) + '</td><td>' + esc(r.duty) + '</td><td><b>' + f1(r.twd) + '</b></td><td class="l">' + esc(r.note) + '</td><td><button class="btn" onclick="vaultEdit(\'' + esc(r.id) + '\')">改</button> <button class="btn" onclick="vaultDel(\'' + esc(r.id) + '\')">刪</button></td></tr>').join('') + '</tbody></table>' : '<div class="empty">還沒有紀錄</div>';
}
function vaultDetailHtml(i) {
  const p = PRODUCTS[i]; if (!VAULT.key) return '';
  const l = vaultRows(p.code);
  return '<h2>🔒 我的原始成本</h2>' + (l.length ? '<div class="tbl"><table><thead><tr><th class="l">日期</th><th class="l">供貨商</th><th>幣別</th><th>原幣價</th><th>匯率</th><th>台幣成本(未稅)</th><th class="l">備註</th></tr></thead><tbody>' +
    l.slice(0, 10).map(r => '<tr><td class="l">' + esc(r.date) + '</td><td class="l">' + esc(r.supplier) + '</td><td>' + esc(r.cur) + '</td><td>' + esc(r.foreign) + '</td><td>' + esc(r.rate) + '</td><td><b>' + f1(r.twd) + '</b></td><td class="l">' + esc(r.note) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="hint">這個商品還沒有紀錄。</div>') +
    '<div class="row" style="margin-top:8px"><button class="btn" onclick="vaultForProduct(' + i + ')">新增一筆原始成本</button></div>';
}
function vaultInit() {
  $('vCur').innerHTML = FEES.currencies.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
  $('vCur').value = 'USD'; vaultReset();
  $('vCur').onchange = () => { $('vRate').value = SET.cur[$('vCur').value] || 1; vaultCalc(); };
  ['vForeign', 'vRate', 'vDuty'].forEach(id => $(id).addEventListener('input', vaultCalc));
  $('vCode').addEventListener('change', vaultCodeChange);
  $('vUse').onchange = e => { VAULT.use = e.target.checked; vaultRefresh(); };
  $('vQ').addEventListener('input', e => { VAULT.q = e.target.value; renderVault(); });
  $('vFile').addEventListener('change', e => { if (e.target.files[0]) vaultImport(e.target.files[0]); e.target.value = ''; });
  ['vPass', 'vPass2'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') vaultUnlock(); }));
  renderVault();
}
