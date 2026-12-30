// Portado de base44/functions/capturePaypalOrder/entry.ts por scripts/port-functions.mjs
import { serve } from "../_shared/base44.ts";
// AJUSTADO À MÃO: PAYPAL_MODE=sandbox para testar sem dinheiro real (por omissão: live)
const PAYPAL_BASE = Deno.env.get('PAYPAL_MODE') === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';

async function getAccessToken() {
  const clientId = (Deno.env.get('PAYPAL_CLIENT_ID') || Deno.env.get('VITE_PAYPAL_CLIENT_ID') || '').trim();
  const clientSecret = (Deno.env.get('PAYPAL_CLIENT_SECRET') || '').trim();
  const credentials = btoa(`${clientId}:${clientSecret}`);

  const res = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    // AJUSTADO À MÃO: regista porque falhou (sem mostrar chaves)
    console.log('PayPal OAuth falhou:', res.status, data?.error, data?.error_description, '| modo:', Deno.env.get('PAYPAL_MODE') || 'live', '| client id definido:', !!clientId, '| secret definido:', !!clientSecret);
  }
  return data.access_token;
}

serve(async (req) => {
  try {
    const { orderId } = await req.json();

    if (!orderId) {
      return Response.json({ error: 'Missing orderId' }, { status: 400 });
    }

    const accessToken = await getAccessToken();

    const captureRes = await fetch(`${PAYPAL_BASE}/v2/checkout/orders/${orderId}/capture`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    const capture = await captureRes.json();

    if (!captureRes.ok || capture.status !== 'COMPLETED') {
      return Response.json({ error: capture.message || 'Capture failed' }, { status: 400 });
    }

    return Response.json({ success: true, status: capture.status });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});