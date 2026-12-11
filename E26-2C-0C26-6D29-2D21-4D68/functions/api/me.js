import { auth, json } from '../_lib/util.js';
export async function onRequestGet(ctx) {
  const { user, err } = await auth(ctx); if (err) return err;
  const avatarUrl = user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.uid}/${user.avatar}.png?size=64`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(user.uid) >> 22n) % 6n)}.png`;
  return json({ id: user.uid, name: user.name, avatarUrl });
}
