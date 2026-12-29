// Gerado por scripts/gen-schema.mjs --client a partir de base44/entities. Não editar à mão.
// Entidade do Base44 → tabela e colunas no Supabase (usado por src/api/db.js).
export const SCHEMA = {
  "User": {
    "table": "profiles",
    "columns": {
      "id": "uuid",
      "email": "text",
      "full_name": "text",
      "role": "text",
      "phone": "text",
      "account_deleted": "boolean",
      "base44_id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz"
    }
  },
  "AlgarveNews": {
    "table": "algarve_news",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "title": "text",
      "description": "text",
      "type": "text",
      "category": "text",
      "location": "text",
      "date_from": "date",
      "date_to": "date",
      "image_url": "text",
      "external_link": "text",
      "priority": "numeric",
      "active": "boolean",
      "data_source": "text",
      "external_id": "text",
      "lang": "text"
    }
  },
  "Booking": {
    "table": "booking",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "booking_ref": "text",
      "linked_booking_ref": "text",
      "customer_name": "text",
      "customer_email": "text",
      "customer_phone": "text",
      "origin": "text",
      "destination": "text",
      "origin_coords": "jsonb",
      "destination_coords": "jsonb",
      "trip_type": "text",
      "return_date": "date",
      "return_time": "text",
      "vehicle_type": "text",
      "distance_km": "numeric",
      "price": "numeric",
      "extras": "text[]",
      "extras_price": "numeric",
      "transfer_date": "date",
      "transfer_time": "text",
      "flight_number": "text",
      "return_flight_number": "text",
      "passengers": "numeric",
      "luggage": "numeric",
      "notes": "text",
      "admin_notes": "text",
      "status": "text",
      "driver_status": "text",
      "payment_status": "text",
      "driver_id": "text",
      "driver_name": "text",
      "driver_email": "text",
      "google_calendar_event_id": "text",
      "language": "text",
      "review_requested": "boolean"
    }
  },
  "Client": {
    "table": "client",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "name": "text",
      "email": "text",
      "phone": "text",
      "total_bookings": "numeric",
      "total_spent": "numeric",
      "last_booking_date": "date",
      "notes": "text"
    }
  },
  "ClientReminder": {
    "table": "client_reminder",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "booking_id": "text",
      "booking_ref": "text",
      "reminder_date": "text",
      "sent_at": "text",
      "description": "text"
    }
  },
  "Driver": {
    "table": "driver",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "name": "text",
      "phone": "text",
      "email": "text",
      "vehicle_plate": "text",
      "vehicle_model": "text",
      "vehicle_type": "text",
      "active": "boolean",
      "notes": "text"
    }
  },
  "DriverLocation": {
    "table": "driver_location",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "driver_id": "text",
      "driver_name": "text",
      "booking_id": "text",
      "booking_ref": "text",
      "lat": "numeric",
      "lng": "numeric",
      "accuracy": "numeric",
      "speed": "numeric",
      "heading": "numeric",
      "recorded_at": "text",
      "description": "text"
    }
  },
  "DriverUnavailability": {
    "table": "driver_unavailability",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "driver_id": "text",
      "driver_name": "text",
      "date_from": "date",
      "date_to": "date",
      "reason": "text",
      "description": "text"
    }
  },
  "EmailSent": {
    "table": "email_sent",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "booking_id": "text",
      "email_type": "text",
      "description": "text"
    }
  },
  "PopularPlace": {
    "table": "popular_place",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "name": "text",
      "category": "text",
      "lat": "numeric",
      "lng": "numeric",
      "search_count": "numeric",
      "last_search": "text"
    }
  },
  "PriceConfig": {
    "table": "price_config",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "key": "text",
      "value": "numeric",
      "label": "text",
      "config_type": "text",
      "description": "text"
    }
  },
  "PriceRule": {
    "table": "price_rule",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "name": "text",
      "rule_type": "text",
      "multiplier": "numeric",
      "date_from": "date",
      "date_to": "date",
      "weekdays": "numeric[]",
      "vehicle_types": "text[]",
      "route_region": "text",
      "active": "boolean",
      "priority": "numeric",
      "description": "text"
    }
  },
  "Review": {
    "table": "review",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "booking_id": "text",
      "booking_ref": "text",
      "customer_name": "text",
      "customer_email": "text",
      "rating": "numeric",
      "comment": "text",
      "route": "text",
      "transfer_date": "date",
      "google_redirect": "boolean",
      "description": "text"
    }
  },
  "Route": {
    "table": "route",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "origin": "text",
      "destination": "text",
      "origin_coords": "jsonb",
      "destination_coords": "jsonb",
      "distance_km": "numeric",
      "sedan_price": "numeric",
      "minivan_price": "numeric",
      "minibus_price": "numeric",
      "active": "boolean",
      "description": "text"
    }
  },
  "RouteDistance": {
    "table": "route_distance",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "lookup_key": "text",
      "origin_lat": "numeric",
      "origin_lng": "numeric",
      "destination_lat": "numeric",
      "destination_lng": "numeric",
      "distance_km": "numeric",
      "duration_minutes": "numeric",
      "source": "text"
    }
  },
  "ServiceLog": {
    "table": "service_log",
    "columns": {
      "id": "text",
      "created_date": "timestamptz",
      "updated_date": "timestamptz",
      "created_by_id": "text",
      "created_by": "text",
      "driver_id": "text",
      "driver_name": "text",
      "driver_email": "text",
      "vehicle_plate": "text",
      "vehicle_model": "text",
      "service_date": "date",
      "start_time": "text",
      "end_time": "text",
      "total_minutes": "numeric",
      "status": "text",
      "notes": "text"
    }
  }
};
