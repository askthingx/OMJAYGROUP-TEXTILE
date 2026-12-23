import { route } from '@/lib/api';
import { removeParty, setPartyActive, updateParty } from '@/services/party.service';

export const PATCH = route(({ perms }) => perms.can_edit_party, async ({ access, id, body }) => {
  const input = await body();
  if (typeof input.isActive === 'boolean' && input.name === undefined) return setPartyActive(access.userId, id, input.isActive);
  return updateParty(access.userId, id, input);
});

export const DELETE = route(({ perms }) => perms.can_delete_party, ({ access, id }) => removeParty(access.userId, id));
