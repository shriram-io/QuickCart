import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

const corsHeaders = {
'Access-Control-Allow-Origin': '*',
'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async req => {
if (req.method === 'OPTIONS') {
return new Response('ok', { headers: corsHeaders })
}
if (req.method !== 'POST') {
return new Response(JSON.stringify({ error: 'Method not allowed' }), {
  status: 405,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID') ?? ''
const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? ''

if (!supabaseUrl || !serviceRoleKey || !razorpayKeyId || !razorpayKeySecret) {
return new Response(
  JSON.stringify({ error: 'Razorpay server keys are not configured yet.' }),
  { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
)
}

let body: { orderId?: string }
try {
body = (await req.json()) as { orderId?: string }
} catch {
return new Response(JSON.stringify({ error: 'Invalid JSON request body' }), {
  status: 400,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const orderId = String(body.orderId ?? '').trim()
if (!orderId) {
return new Response(JSON.stringify({ error: 'orderId is required' }), {
  status: 400,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const adminClient = createClient(supabaseUrl, serviceRoleKey, {
auth: { persistSession: false },
})

const { data: orderRow, error: orderErr } = await adminClient
.from('orders')
.select('id, order_number, status, payment_method, total_amount, currency_code, store_id, stores(name)')
.eq('id', orderId)
.maybeSingle()

if (orderErr || !orderRow) {
return new Response(JSON.stringify({ error: 'Order not found' }), {
  status: 404,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

if (orderRow.payment_method !== 'online') {
return new Response(JSON.stringify({ error: 'Order is not configured for online payment' }), {
  status: 400,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

if (orderRow.status !== 'awaiting_payment') {
return new Response(
  JSON.stringify({ error: `Order cannot be paid in status: ${orderRow.status}` }),
  { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
)
}

const { data: paymentRow, error: paymentErr } = await adminClient
.from('payments')
.select('id, amount, currency_code, status, method')
.eq('order_id', orderId)
.eq('method', 'online')
.eq('status', 'pending')
.order('created_at', { ascending: false })
.limit(1)
.maybeSingle()

if (paymentErr || !paymentRow) {
return new Response(JSON.stringify({ error: 'No pending online payment found for order' }), {
  status: 404,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const amountMinor = Math.round(Number(paymentRow.amount) * 100)
const currencyCode = String(paymentRow.currency_code || orderRow.currency_code || 'INR').toUpperCase()
if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
return new Response(JSON.stringify({ error: 'Invalid payment amount' }), {
  status: 400,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`)
const rzpResp = await fetch('https://api.razorpay.com/v1/orders', {
method: 'POST',
headers: {
  Authorization: `Basic ${basicAuth}`,
  'Content-Type': 'application/json',
},
body: JSON.stringify({
  amount: amountMinor,
  currency: currencyCode,
  receipt: String(orderRow.order_number || orderId).slice(0, 40),
  notes: {
    quickcart_order_id: orderId,
    quickcart_payment_id: paymentRow.id,
    quickcart_order_number: String(orderRow.order_number ?? ''),
  },
}),
})

const rzpJson = (await rzpResp.json()) as Record<string, unknown>
if (!rzpResp.ok || !rzpJson.id) {
const errDesc =
  ((rzpJson.error as Record<string, unknown> | undefined)?.description as string | undefined) ??
  'Failed to create Razorpay order'
return new Response(JSON.stringify({ error: errDesc }), {
  status: 502,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const storeRel = orderRow.stores as { name?: string } | { name?: string }[] | null
const storeName = Array.isArray(storeRel) ? storeRel[0]?.name : storeRel?.name

return new Response(
JSON.stringify({
  keyId: razorpayKeyId,
  razorpayOrderId: String(rzpJson.id),
  amountMinor,
  currencyCode,
  orderNumber: String(orderRow.order_number ?? orderId),
  storeName: storeName || 'QuickCart Store',
}),
{ status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
)
})