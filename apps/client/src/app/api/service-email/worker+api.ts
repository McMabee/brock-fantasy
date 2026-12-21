import type { RequestHandler } from 'expo-router/server';
import { json } from '@/server/session';
import { dispatchServiceEmails, sameSecret } from '@/server/service-email';

export const POST: RequestHandler = async (request) => {
  const secret = process.env.SERVICE_EMAIL_WORKER_SECRET;
  const token = request.headers.get('authorization')?.replace(/^Bearer /u, '') ?? '';
  if (!secret || secret.length < 32 || !sameSecret(token, secret))
    return json({ error: 'Worker access required' }, 403);
  const jobId = new URL(request.url).searchParams.get('jobId') ?? undefined;
  if (
    jobId !== undefined &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(jobId)
  )
    return json({ error: 'Invalid email job' }, 400);
  try {
    return json(await dispatchServiceEmails(undefined, undefined, undefined, jobId));
  } catch {
    return json({ error: 'Service email delivery is temporarily unavailable' }, 503);
  }
};
