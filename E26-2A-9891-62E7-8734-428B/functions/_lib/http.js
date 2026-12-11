export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

export function badRequest(message) {
  return json({ error: message }, 400);
}

export function unauthorized() {
  return json({ error: 'Faça login com o Discord para continuar.' }, 401);
}

export function forbidden() {
  return json({ error: 'Origem da requisição não permitida.' }, 403);
}

export function notFound(message = 'Não encontrado.') {
  return json({ error: message }, 404);
}

export function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const value of cookies) {
    headers.append('Set-Cookie', value);
  }
  return new Response(null, { status: 302, headers });
}

export async function readJson(request) {
  try {
    const body = await request.json();
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      return body;
    }
    return null;
  } catch {
    return null;
  }
}

export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) {
    return true;
  }
  return origin === new URL(request.url).origin;
}

export function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) {
      continue;
    }
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return null;
}

export function cookie(name, value, maxAge) {
  return `${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}
