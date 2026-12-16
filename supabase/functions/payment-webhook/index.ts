import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

const corsHeaders = {
'Access-Control-Allow-Origin': '*',
'Access-Control-Allow-Headers':
'authorization, x-client-info, apikey, content-type, x-razorpay-signature, x-razorpay-event-id',
}

function hexToBytes(hex: string): Uint8Array | null {
const clean = hex.trim().toLowerCase()
if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) {
return null
}
const bytes = new Uint8Array(clean.length / 2)
for (let i = 0; i < clean.length; i += 2) {
bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16)
}
return bytes
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
if (a.length !== b.length) return false
let diff = 0
for (let i = 0; i < a.length; i++) {
diff |= a[i] ^ b[i]
}
return diff === 0
}

async function verifyHmacSha256Signature(
rawBody: string,
signatureHex: string,
secret: string,
): Promise<boolean> {
const providedBytes = hexToBytes(signatureHex)
if (!providedBytes) return false

const encoder = new TextEncoder()
const key = await crypto.subtle.importKey(
'raw',
encoder.encode(secret),
{ name: 'HMAC', hash: 'SHA-256' },
false,
['sign'],
)
const expectedBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody))
return constantTimeEqual(providedBytes, new Uint8Array(expectedBuffer))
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
const webhookSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET') ?? ''

if (!supabaseUrl || !serviceRoleKey || !webhookSecret) {
return new Response(
  JSON.stringify({ error: 'Payment webhook secrets are not configured on server' }),
  { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
)
}

const rawBody = await req.text()
const signatureHeader = req.headers.get('x-razorpay-signature') ?? ''

const isValidSignature = await verifyHmacSha256Signature(rawBody, signatureHeader, webhookSecret)
if (!isValidSignature) {
return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), {
  status: 401,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

let payload: Record<string, unknown>
try {
payload = JSON.parse(rawBody) as Record<string, unknown>
} catch {
return new Response(JSON.stringify({ error: 'Malformed JSON payload' }), {
  status: 400,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const eventType = String(payload.event ?? '')
const provider = 'razorpay'
const eventIdHeader = req.headers.get('x-razorpay-event-id') ?? ''

const paymentEntity = (
(payload.payload as Record<string, unknown> | undefined)?.payment as
  | Record<string, unknown>
  | undefined
)?.entity as Record<string, unknown> | undefined

const providerPaymentId = String(paymentEntity?.id ?? '')
const amountMinor = Number(paymentEntity?.amount ?? 0)
const currencyCode = String(paymentEntity?.currency ?? 'INR').toUpperCase()
const notes = (paymentEntity?.notes ?? {}) as Record<string, unknown>
const quickcartOrderId = String(notes.quickcart_order_id ?? '').trim()
const quickcartPaymentIdNote = String(notes.quickcart_payment_id ?? '').trim()

const providerEventId = eventIdHeader.trim() || `${eventType}:${providerPaymentId}`

const adminClient = createClient(supabaseUrl, serviceRoleKey, {
auth: { persistSession: false },
})

const { data: existingEvent } = await adminClient
.from('payment_webhook_events')
.select('id, processing_status')
.eq('provider', provider)
.eq('provider_event_id', providerEventId)
.maybeSingle()

if (existingEvent) {
return new Response(
  JSON.stringify({ ok: true, deduplicated: true, status: existingEvent.processing_status }),
  { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
)
}

if (eventType !== 'payment.captured') {
await adminClient.from('payment_webhook_events').insert({
  provider,
  provider_event_id: providerEventId,
  provider_payment_id: providerPaymentId || null,
  order_id: quickcartOrderId || null,
  event_type: eventType || 'unknown',
  amount_minor: Number.isFinite(amountMinor) ? amountMinor : null,
  currency_code: currencyCode,
  processing_status: 'ignored',
})

return new Response(JSON.stringify({ ok: true, ignored: true }), {
  status: 200,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

if ((!quickcartOrderId && !quickcartPaymentIdNote) || !providerPaymentId || amountMinor <= 0) {
await adminClient.from('payment_webhook_events').insert({
  provider,
  provider_event_id: providerEventId,
  provider_payment_id: providerPaymentId || null,
  order_id: quickcartOrderId || null,
  event_type: eventType,
  amount_minor: Number.isFinite(amountMinor) ? amountMinor : null,
  currency_code: currencyCode,
  processing_status: 'rejected',
  error_message: 'Missing quickcart_order_id/payment_id, provider payment id, or valid amount',
})

return new Response(JSON.stringify({ error: 'Missing required payment metadata' }), {
  status: 400,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

let paymentQuery = adminClient
.from('payments')
.select('id, order_id, amount, currency_code, status, method')
.eq('method', 'online')

if (quickcartPaymentIdNote) {
paymentQuery = paymentQuery.eq('id', quickcartPaymentIdNote)
} else {
paymentQuery = paymentQuery.eq('order_id', quickcartOrderId).order('created_at', { ascending: false }).limit(1)
}

const { data: paymentRow, error: paymentLookupError } = await paymentQuery.maybeSingle()

if (paymentLookupError || !paymentRow) {
await adminClient.from('payment_webhook_events').insert({
  provider,
  provider_event_id: providerEventId,
  provider_payment_id: providerPaymentId,
  order_id: quickcartOrderId || null,
  event_type: eventType,
  amount_minor: amountMinor,
  currency_code: currencyCode,
  processing_status: 'rejected',
  error_message: 'Matching online payment row not found',
})

return new Response(JSON.stringify({ error: 'Matching online payment row not found' }), {
  status: 404,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const expectedMinor = Math.round(Number(paymentRow.amount) * 100)
const expectedCurrency = String(paymentRow.currency_code || 'INR').trim().toUpperCase()
if (expectedCurrency !== currencyCode || expectedMinor !== Math.round(amountMinor)) {
const mismatchMsg = `Amount/currency mismatch: expected ${expectedMinor} ${expectedCurrency}, got ${amountMinor} ${currencyCode}`
await adminClient.from('payment_webhook_events').insert({
  provider,
  provider_event_id: providerEventId,
  provider_payment_id: providerPaymentId,
  order_id: paymentRow.order_id,
  event_type: eventType,
  amount_minor: amountMinor,
  currency_code: currencyCode,
  processing_status: 'rejected',
  error_message: mismatchMsg,
})

return new Response(JSON.stringify({ error: mismatchMsg }), {
  status: 422,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

const { error: rpcError } = await adminClient.rpc('record_verified_online_payment', {
p_payment_id: paymentRow.id,
p_provider: provider,
p_provider_reference: providerPaymentId,
})

if (rpcError) {
await adminClient.from('payment_webhook_events').insert({
  provider,
  provider_event_id: providerEventId,
  provider_payment_id: providerPaymentId,
  order_id: paymentRow.order_id,
  event_type: eventType,
  amount_minor: amountMinor,
  currency_code: currencyCode,
  processing_status: 'rejected',
  error_message: rpcError.message,
})

return new Response(JSON.stringify({ error: rpcError.message }), {
  status: 422,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
}

await adminClient.from('payment_webhook_events').insert({
provider,
provider_event_id: providerEventId,
provider_payment_id: providerPaymentId,
order_id: paymentRow.order_id,
event_type: eventType,
amount_minor: amountMinor,
currency_code: currencyCode,
processing_status: 'processed',
})

return new Response(JSON.stringify({ ok: true, settled: true }), {
status: 200,
headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})
})