import { route } from '@/lib/api';
import { createUploadUrls } from '@/services/design.service';

/** Upload links so the photo goes straight to storage and never through this server. */
export const POST = route(
  ({ perms }) => perms.can_add_design || perms.can_edit_design,
  async ({ body }) => createUploadUrls(String((await body()).contentType || 'image/jpeg')),
);
