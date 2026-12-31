// Portado de base44/functions/syncBookingToCalendar/entry.ts por scripts/port-functions.mjs
import { INTERNAL_AUTOMATION_SECRET } from "../_shared/internalSecret.ts";
import { createClientFromRequest, serve } from "../_shared/base44.ts";

const VEHICLE_LABEL = {
  sedan: 'Sedan Conforto',
  minivan: 'Minivan Premium',
  minibus: 'Minibus Grupo',
};

// Cor fixa por motorista (Google Calendar colorId): 10=basil (manjericão), 3=grape (uva), 7=peacock (pavão), 9=blueberry (sem motorista)
const DRIVER_COLOR = [
  { match: 'edinalva', colorId: '10' },
  { match: 'ingrid', colorId: '3' },
  { match: 'carlos', colorId: '7' },
];

function driverColorId(driverName) {
  if (!driverName) return '9';
  const name = String(driverName).toLowerCase();
  const found = DRIVER_COLOR.find((d) => name.includes(d.match));
  return found ? found.colorId : '9';
}

const INTERNAL_SECRET = INTERNAL_AUTOMATION_SECRET;

// Agenda Google onde as reservas são sincronizadas (agenda "Transfers")
const CALENDAR_ID = '3f9k2hr03io640mb6qh07g9ock@group.calendar.google.com';

serve(async (req) => {
  try {
    const internalSecret = req.headers.get('x-internal-secret');
    const base44 = createClientFromRequest(req);
    if (!INTERNAL_SECRET || internalSecret !== INTERNAL_SECRET) {
      const user = await base44.auth.me().catch(() => null);
      if (user?.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const payload = await req.json();

    // Called from entity automation — payload has event + data
    const booking = payload.data;
    const eventType = payload.event?.type;

    if (!booking || !booking.id) {
      return Response.json({ status: 'skipped', reason: 'no booking data' });
    }

    // If cancelled, delete the calendar event if it exists
    if (booking.status === 'cancelled') {
      if (booking.google_calendar_event_id) {
        const { accessToken } = await base44.asServiceRole.connectors.getConnection('googlecalendar');
        await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events/${booking.google_calendar_event_id}`,
          { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } }
        );
        await base44.asServiceRole.entities.Booking.update(booking.id, { google_calendar_event_id: null });
      }
      return Response.json({ status: 'deleted' });
    }

    if (!booking.transfer_date || !booking.transfer_time) {
      return Response.json({ status: 'skipped', reason: 'missing date/time' });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('googlecalendar');
    const authHeader = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

    // Build ISO datetime strings (assume Europe/Lisbon = UTC+1 in summer)
    const startDateTime = `${booking.transfer_date}T${booking.transfer_time}:00`;
    // Estimate end time as start + 2 hours
    const [h, m] = booking.transfer_time.split(':').map(Number);
    const endH = String(h + 2).padStart(2, '0');
    const endDateTime = `${booking.transfer_date}T${endH}:${String(m).padStart(2, '0')}:00`;

    const vehicleLabel = VEHICLE_LABEL[booking.vehicle_type] || booking.vehicle_type;
    const driverInfo = booking.driver_name ? `Motorista: ${booking.driver_name}` : 'Sem motorista atribuído';
    const extrasInfo = booking.extras?.length ? `\nExtras: ${booking.extras.join(', ')}` : '';

    const eventBody = {
      summary: `🚗 ${booking.origin} → ${booking.destination} — ${booking.booking_ref} — ${booking.customer_name}`,
      description: [
        `Ref: ${booking.booking_ref}`,
        `Cliente: ${booking.customer_name}`,
        `Tel: ${booking.customer_phone || '—'}`,
        `Rota: ${booking.origin} → ${booking.destination}`,
        `Veículo: ${vehicleLabel}`,
        `Passageiros: ${booking.passengers || 1} | Malas: ${booking.luggage || 0}`,
        booking.flight_number ? `Voo: ${booking.flight_number}` : '',
        driverInfo,
        `Pagamento: ${booking.payment_status === 'paid' ? '✅ Pago' : '💵 A cobrar €' + (booking.price || 0).toFixed(2)}`,
        extrasInfo,
        booking.notes ? `\nNotas: ${booking.notes}` : '',
      ].filter(Boolean).join('\n'),
      start: { dateTime: startDateTime, timeZone: 'Europe/Lisbon' },
      end: { dateTime: endDateTime, timeZone: 'Europe/Lisbon' },
      location: booking.origin,
      colorId: driverColorId(booking.driver_name),
    };

    // Campos estruturais que a app gere. A descrição NÃO é enviada na atualização
    // para preservar notas/editais manuais já colocados na agenda.
    const updateBody = {
      summary: eventBody.summary,
      start: eventBody.start,
      end: eventBody.end,
      location: eventBody.location,
      colorId: eventBody.colorId,
    };

    let calendarEventId = booking.google_calendar_event_id;
    let response;

    if (calendarEventId) {
      // Update existing event (PATCH — preserva a descrição já existente na agenda)
      response = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events/${calendarEventId}?sendUpdates=none`,
        { method: 'PATCH', headers: authHeader, body: JSON.stringify(updateBody) }
      );
      if (response.status === 404) {
        // Event no longer exists — create a new one
        calendarEventId = null;
      }
    }

    if (!calendarEventId) {
      // Create new event (descrição completa só na criação)
      response = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
        { method: 'POST', headers: authHeader, body: JSON.stringify(eventBody) }
      );
    }

    if (!response.ok) {
      const err = await response.text();
      return Response.json({ status: 'error', details: err }, { status: 500 });
    }

    const createdEvent = await response.json();

    // Save event ID back to booking if it changed
    if (createdEvent.id && createdEvent.id !== booking.google_calendar_event_id) {
      try {
        await base44.asServiceRole.entities.Booking.update(booking.id, {
          google_calendar_event_id: createdEvent.id,
        });
      } catch (e) {
        console.warn('Could not save calendar event ID to booking:', e.message);
      }
    }

    return Response.json({ status: 'ok', event_id: createdEvent.id });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});