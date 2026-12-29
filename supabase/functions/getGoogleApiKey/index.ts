// Portado de base44/functions/getGoogleApiKey/entry.ts por scripts/port-functions.mjs
import { createClientFromRequest, serve } from "../_shared/base44.ts";

// This endpoint is deprecated — API key is now exposed via VITE_ env variable directly in the frontend.
// Kept as a stub to avoid broken references.
serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (user?.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  const apiKey = Deno.env.get('GOOGLE_PLACES_API_KEY');
  return Response.json({ apiKey: apiKey || null });
});