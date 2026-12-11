// POST /api/items/:id/encerrar: o autor encerra o próprio item (regra 10).
import {
  exigirJson,
  exigirOrigem,
  idDeRota,
  json,
  naoPermitido,
  tratar,
} from '../../../../src/lib/http.js';
import { exigirSessao } from '../../../../src/lib/sessao.js';
import { encerrarItem } from '../../../../src/lib/itens.js';

export const onRequestPost = tratar(async ({ request, env, params }) => {
  const id = idDeRota(params?.id);
  exigirOrigem(request);
  const usuario = await exigirSessao(request, env);
  exigirJson(request);
  const item = await encerrarItem(env, usuario, id);
  return json({ ok: true, item });
});

export const onRequest = naoPermitido(['POST']);
