import { isCoachConfigured, runCoachRequest } from '../server/coachHandler.ts';
import { authorizeCoachRequest } from '../server/coachAuth.ts';

interface ServerlessReq {
  method?: string;
  body?: unknown;
  headers?: { authorization?: string | string[] };
}

interface ServerlessRes {
  status: (code: number) => ServerlessRes;
  json: (data: Record<string, unknown>) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  const authorization = req.headers?.authorization;
  const auth = await authorizeCoachRequest(
    Array.isArray(authorization) ? authorization[0] : authorization
  );
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.error });
    return;
  }
  if (req.method === 'GET') {
    res.status(200).json({ configured: isCoachConfigured() });
    return;
  }
  try {
    const parsedBody =
      typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {};
    const result = await runCoachRequest(parsedBody);
    res.status(result.status).json(result.body);
  } catch {
    res.status(500).json({ error: 'Unexpected error while running AI review.' });
  }
}
