---
name: vanilla-dom-ui
description: Practical rules used to build the Casa do Corte booking interface with native HTML, CSS, and JavaScript.
---

# Vanilla DOM interface rules

## Decisions used in this project

1. Use semantic HTML controls and headings so the booking flow works with a keyboard and assistive technology.
2. Use plain CSS and browser JavaScript. Do not add a UI framework or a component library.
3. Keep the page copy in natural Brazilian Portuguese and show prices in BRL and durations in familiar units.
4. Read service, availability, session, and booking data from the server. Do not present a booking as confirmed until the server accepts it.
5. Build user supplied or server returned text with `textContent` and native DOM methods; do not interpolate it into `innerHTML`.
6. Keep the unique assignment key as an explicit placeholder until the student's real key is provided. Never invent a key.
7. Keep motion restrained and respect `prefers-reduced-motion`. Use visible focus states for interactive elements.

## Interface API contract

- `GET /api/services` returns `{ services: [{ id, name, description, durationMinutes, priceCents }] }`.
- `GET /api/me` returns `{ user: null }` or the signed in user.
- `GET /api/availability?date=YYYY-MM-DD&serviceId=...` returns `{ slots: ["09:00", ...] }`.
- `GET /api/bookings` returns `{ bookings: [...] }` for the signed in user.
- `POST /api/bookings` accepts `{ serviceId, date, time, notes }`.
- `DELETE /api/bookings/:id` cancels an appointment owned by the signed in user.
- The application login uses `/api/auth/discord`. Google sign-in is only needed to retrieve and confirm the student's portal key.

The backend remains responsible for validating availability, ownership, and booking conflicts. The browser only displays server results and sends the user's selection.
