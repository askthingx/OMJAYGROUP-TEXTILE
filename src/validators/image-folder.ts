import { z } from 'zod';
import { FOLDER } from '../lib/image-folder';
import { optional } from './common';

/** Empty means no folder. */
export const imageFolderInput = z.object({ outletId: optional(z.string().trim().regex(FOLDER, 'badImageFolder')) });
