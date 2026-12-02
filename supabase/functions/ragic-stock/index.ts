// ragic-stock：登入後即時讀取 Ragic 商品表（product/16），只回傳庫存分析需要的欄位（不含成本）
// Secret：RAGIC_TOKEN（Supabase Dashboard → Edge Functions → Secrets）
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const PRODUCT_URL = 'https://ap13.ragic.com/feebit50968407/product/16?api'
const PAGE = 1000
const FIELDS = ['產品代號', '產品名稱', '安全存量', 'EAN13碼', '商品狀態', '販售狀態', '儲位', '數量']

const cors = {
  'Access-Control-Allow-Origin': 'https://jennifer-shao-ai.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    // 必須是已登入使用者（anon key 不算），帳務唯讀帳號不開放
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: auth } = await sb.auth.getUser(jwt)
    const email = auth?.user?.email
    if (!email) return json({ error: '請先登入' }, 401)
    const { data: role, error: roleErr } = await sb.from('user_roles').select('role').eq('email', email).maybeSingle()
    if (roleErr) return json({ error: '無法確認帳號權限' }, 500)
    if (role?.role === 'finance_viewer') return json({ error: '此帳號沒有庫存權限' }, 403)

    const token = Deno.env.get('RAGIC_TOKEN')
    if (!token) return json({ error: '尚未設定 RAGIC_TOKEN' }, 500)

    const rows: Record<string, string>[] = []
    for (let offset = 0; offset < 50000; offset += PAGE) {
      const res = await fetch(`${PRODUCT_URL}&limit=${offset},${PAGE}`, { headers: { Authorization: 'Basic ' + token } })
      if (!res.ok) return json({ error: `Ragic 回傳 ${res.status}` }, 502)
      const raw = await res.json()
      if (raw?.status === 'ERROR') return json({ error: 'Ragic：' + (raw.msg || '查詢失敗') }, 502)
      const batch = Object.entries(raw).filter(([id]) => !id.startsWith('_')).map(([, r]) => r as Record<string, unknown>)
      for (const r of batch) rows.push(Object.fromEntries(FIELDS.map((f) => [f, String(r[f] ?? '')])))
      if (batch.length < PAGE) break
    }
    return json({ fetchedAt: new Date().toISOString(), rows })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
