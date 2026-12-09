import { endSession } from "../../_shared/oauth";
import type { Env } from "../../_shared/types";

export const onRequestPost: PagesFunction<Env> = ({ request }) => endSession(request);
