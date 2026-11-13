import { apiRoute } from '@/server/api';
import { unreadCount } from '@/server/services/notifications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  unread: await unreadCount(auth!),
}));
