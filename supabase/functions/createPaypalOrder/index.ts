// Portado de base44/functions/createPaypalOrder/entry.ts por scripts/port-functions.mjs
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
    console.log('PayPal OAuth falhou:', res.status, data?.error, data?.error_description, '| modo:', Deno.env.get('PAYPAL_MODE') || 'live', '| client id (público) termina em:', clientId.slice(-4), 'tamanho', clientId.length, '| secret tamanho:', clientSecret.length, '| secret igual ao client id:', clientSecret === clientId);
  }
  return data.access_token;
}

serve(async (req) => {
  try {
    const { amount, currency = 'EUR', description } = await req.json();

    if (!amount || amount <= 0) {
      return Response.json({ error: 'Invalid amount' }, { status: 400 });
    }

    const accessToken = await getAccessToken();

    const orderRes = await fetch(`${PAYPAL_BASE}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{
          amount: {
            currency_code: currency,
            value: parseFloat(amount).toFixed(2),
          },
          description: description || 'Transfer Algarvestar',
        }],
      }),
    });

    const order = await orderRes.json();

    if (!orderRes.ok) {
      console.log('PayPal criar encomenda falhou:', orderRes.status, JSON.stringify(order).slice(0, 300));
      return Response.json({ error: order.message || 'Failed to create order' }, { status: 400 });
    }

    return Response.json({ orderId: order.id });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});