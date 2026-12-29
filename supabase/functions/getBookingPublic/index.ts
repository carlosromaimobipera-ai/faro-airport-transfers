// Portado de base44/functions/getBookingPublic/entry.ts por scripts/port-functions.mjs
import { createClientFromRequest, serve } from "../_shared/base44.ts";

// Public endpoint — returns booking by ID without requiring auth.
// Used on the /confirmacao page for guest users who just completed a booking.
serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { booking_id, booking_ref } = await req.json();

    if (!booking_id || !booking_ref) {
      return Response.json({ error: 'booking_id and booking_ref required' }, { status: 400 });
    }

    // AJUSTADO À MÃO: get() lança erro 404 quando não existe
    const booking = await base44.asServiceRole.entities.Booking.get(booking_id).catch(() => null);
    if (!booking) {
      return Response.json({ error: 'Not found' }, { status: 404 });
    }

    // Validate that the booking_ref matches — prevents IDOR enumeration by booking_id alone
    if (booking.booking_ref !== booking_ref) {
      return Response.json({ error: 'Not found' }, { status: 404 });
    }

    return Response.json({ booking });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});