export interface Env {
  DB: D1Database;
  SESSION_SECRET: string;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
  APP_TIME_ZONE?: string;
}

export interface AuthenticatedUser {
  id: string;
  display_name: string;
  avatar_url: string | null;
  discord_id: string;
}

export interface ServiceRow {
  id: number;
  name: string;
  description: string;
  duration_minutes: number;
  price_cents: number;
}

export interface BookingRow {
  id: string;
  service_id: number;
  service_name: string;
  duration_minutes: number;
  price_cents: number;
  starts_at: number;
  ends_at: number;
  notes: string | null;
  status: "confirmed" | "cancelled";
}
