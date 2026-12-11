import { cookie } from '../../_lib/util.js';
export const onRequestPost = () => new Response(null, { status: 204, headers: { 'Set-Cookie': cookie('session', '', 0) } });
