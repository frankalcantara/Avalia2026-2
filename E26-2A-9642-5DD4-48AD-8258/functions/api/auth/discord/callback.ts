import { finishDiscordOAuth } from "../../../_shared/oauth";
import type { Env } from "../../../_shared/types";

export const onRequestGet: PagesFunction<Env> = ({ request, env }) => finishDiscordOAuth(request, env);
