import { currentUser } from "../_shared/auth";
import { errorJson, json } from "../_shared/http";
import type { Env } from "../_shared/types";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const user = await currentUser(request, env);
    return json({ user: user ? {
      id: user.id,
      displayName: user.display_name,
      avatarUrl: user.avatar_url,
    } : null });
  } catch {
    return errorJson("Não foi possível carregar a sessão.", 500);
  }
};
