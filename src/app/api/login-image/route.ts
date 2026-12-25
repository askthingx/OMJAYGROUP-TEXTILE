import { sameOrigin } from '@/lib/api';
import { readLoginImage, saveLoginImage } from '@/services/login-image.service';
import { sessionUser } from '@/services/session.service';

const MAX_BYTES = 6 * 1024 * 1024;

/** The type read from the file's first bytes, never from what the browser claims. */
function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

/** Open to anyone: it is the picture on the sign-in screen. */
export async function GET(request: Request) {
  const image = await readLoginImage();
  if (!image) return new Response(null, { status: 307, headers: { Location: '/pwa/login.jpg', 'Cache-Control': 'no-store' } });
  const versioned = new URL(request.url).searchParams.has('v');
  return new Response(new Uint8Array(image.data), {
    headers: { 'Content-Type': image.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : 'no-store' },
  });
}

async function superAdmin(request: Request) {
  if (!sameOrigin(request)) return null;
  const user = await sessionUser();
  return user?.role === 'super_admin' ? user : null;
}

export async function POST(request: Request) {
  const user = await superAdmin(request);
  if (!user) return Response.json({ error: 'Access denied' }, { status: 403 });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES + 100_000) return Response.json({ error: 'tooBig' }, { status: 413 });
  const file = (await request.formData().catch(() => null))?.get('file');
  if (!(file instanceof File)) return Response.json({ error: 'notImage' }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: 'tooBig' }, { status: 413 });
  const data = Buffer.from(await file.arrayBuffer());
  const mime = imageType(data);
  if (!mime) return Response.json({ error: 'notImage' }, { status: 400 });
  await saveLoginImage(user.id, { data, mime });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await superAdmin(request);
  if (!user) return Response.json({ error: 'Access denied' }, { status: 403 });
  await saveLoginImage(user.id, null);
  return Response.json({ ok: true });
}
