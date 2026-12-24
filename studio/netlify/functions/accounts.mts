import type { Config } from '@netlify/functions';
import { body, json, privateRoute, UserError } from '../lib/http.mts';
import { accounts, connectLink } from '../lib/social.mts';
import { getBrand } from '../lib/store.mts';
import { CHANNELS, type SocialChannel } from '../lib/types.mts';

export default privateRoute(async (req, { params }) => {
  const brand = await getBrand(params.id ?? '');
  if (!brand) throw new UserError('That brand no longer exists.', 404);
  if (req.method === 'GET') return json(await accounts(brand));
  const input = await body(req);
  const channel = input.channel as SocialChannel;
  if (!CHANNELS.includes(channel) || (channel as string) === 'website') throw new UserError('Unknown network.');
  return json({ url: await connectLink(brand, channel, typeof input.accountId === 'string' ? input.accountId : undefined) });
});

export const config: Config = { path: '/api/accounts/:id', method: ['GET', 'POST'] };
