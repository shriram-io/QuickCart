// Supabase Edge Function: Cryptographically Verified Payment Webhook Handler (FR-015, FR-016)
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
  const expectedBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(rawBody),
  )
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
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }

  const rawBody = await req.text()
  const signatureHeader = req.headers.get('x-razorpay-signature') ?? ''

  const isValidSignature = await verifyHmacSha256Signature(
    rawBody,
    signatureHeader,
    webhookSecret,
  )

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

  // Extract Razorpay payment entity fields
  const paymentEntity = (
    (payload.payload as Record<string, unknown> | undefined)?.payment as
      | Record<string, unknown>
      | undefined
  )?.entity as Record<string, unknown> | undefined

  const providerPaymentId = String(paymentEntity?.id ?? '')
  const providerOrderId = String(paymentEntity?.order_id ?? '')
  const amountMinor = Number(paymentEntity?.amount ?? 0)
  const currencyCode = String(paymentEntity?.currency ?? 'INR').toUpperCase()
  const notes = (paymentEntity?.notes ?? {}) as Record<string, unknown>
  const quickcartOrderId = String(notes.quickcart_order_id ?? '')

  const providerEventId =
    eventIdHeader.trim() || `${eventType}:${providerPaymentId}`

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  })

  // Deduplicate replayed webhook events idempotently (FR-016)
  const { data: existingEvent } = await adminClient
    .from('payment_webhook_events')
    .select('id, processing_status')
    .eq('provider', provider)
    .eq('provider_event_id', providerEventId)
    .maybeSingle()

  if (existingEvent) {
    return new Response(
      JSON.stringify({
        ok: true,
        deduplicated: true,
        status: existingEvent.processing_status,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }

  // Only settle captured/authorized payment events; record others as ignored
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

  if (!quickcartOrderId || !providerPaymentId || amountMinor <= 0) {
    await adminClient.from('payment_webhook_events').insert({
      provider,
      provider_event_id: providerEventId,
      provider_payment_id: providerPaymentId || null,
      order_id: null,
      event_type: eventType,
      amount_minor: Number.isFinite(amountMinor) ? amountMinor : null,
      currency_code: currencyCode,
      processing_status: 'rejected',
      error_message: 'Missing quickcart_order_id, payment id, or valid amount',
    })

    return new Response(
      JSON.stringify({ error: 'Missing required payment metadata' }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }

  const majorAmount = Math.round(amountMinor) / 100

  const { error: rpcError } = await adminClient.rpc(
    'record_verified_online_payment',
    {
      p_order_id: quickcartOrderId,
      p_provider: provider,
      p_provider_payment_id: providerPaymentId,
      p_provider_order_id: providerOrderId || null,
      p_amount: majorAmount,
      p_currency_code: currencyCode,
    },
  )

  if (rpcError) {
    await adminClient.from('payment_webhook_events').insert({
      provider,
      provider_event_id: providerEventId,
      provider_payment_id: providerPaymentId,
      order_id: quickcartOrderId,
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
    order_id: quickcartOrderId,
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