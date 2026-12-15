import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

export const sampleResult = (status = 3) => ({
  status: { id: status, description: 'untrusted upstream description' },
  stdout: Buffer.from('olá 👩🏽‍💻\n').toString('base64') + '\n',
  stderr: null,
  compile_output: null,
  time: '0.012',
  memory: 3476,
});

export async function startJudge0Stub() {
  const state = {
    dispatch: 'success' as
      'success' | 'reject' | 'disconnect' | 'missing-token' | 'server-error' | 'hang',
    languageBody: undefined as unknown,
    versionBody: '1.13.1',
    versionStatus: 200,
    batchDispatchBody: undefined as unknown,
    batchDispatchStatus: 201,
    batchPollBody: undefined as unknown,
    batchPollStatus: 200,
    customBatchDispatch: undefined as ((res: ServerResponse) => void) | undefined,
    customBatchPoll: undefined as ((res: ServerResponse) => void) | undefined,
    pollBody: undefined as unknown,
    pollStatus: 200,
    posts: [] as Record<string, unknown>[],
    requests: [] as { method: string; url: string; auth: string | undefined }[],
    tokens: [] as string[],
    customPoll: undefined as ((res: ServerResponse) => void) | undefined,
  };
  function json(res: ServerResponse, status: number, body: unknown) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  }
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      state.requests.push({
        method: req.method ?? '',
        url: req.url ?? '',
        auth:
          typeof req.headers['x-auth-token'] === 'string' ? req.headers['x-auth-token'] : undefined,
      });
      if (req.url === '/version') {
        res.writeHead(state.versionStatus, { 'Content-Type': 'text/plain' });
        res.end(state.versionBody);
        return;
      }
      if (req.url === '/languages')
        return json(
          res,
          200,
          state.languageBody ?? [
            { id: 70, name: 'Python (2.7.17)' },
            { id: 777, name: 'Python (3.12.1)' },
          ],
        );
      if (req.method === 'POST') {
        let text = '';
        req.setEncoding('utf8');
        for await (const chunk of req) text += String(chunk);
        const body: unknown = JSON.parse(text);
        if (typeof body !== 'object' || body === null || Array.isArray(body))
          return json(res, 400, {});
        state.posts.push(body as Record<string, unknown>);
        if (req.url?.startsWith('/submissions/batch?')) {
          if (state.customBatchDispatch) {
            state.customBatchDispatch(res);
            return;
          }
          return json(res, state.batchDispatchStatus, state.batchDispatchBody ?? []);
        }
        if (state.dispatch === 'hang') return;
        if (state.dispatch === 'disconnect') {
          req.socket.destroy();
          return;
        }
        if (state.dispatch === 'reject')
          return json(res, 422, { error: 'private executor details' });
        if (state.dispatch === 'server-error')
          return json(res, 500, { secret: 'private executor details' });
        if (state.dispatch === 'missing-token') return json(res, 201, { malformed: true });
        const token = randomUUID();
        state.tokens.push(token);
        return json(res, 201, { token });
      }
      if (req.url?.startsWith('/submissions/batch?')) {
        if (state.customBatchPoll) {
          state.customBatchPoll(res);
          return;
        }
        return json(res, state.batchPollStatus, state.batchPollBody ?? { submissions: [] });
      }
      if (state.customPoll) {
        state.customPoll(res);
        return;
      }
      return json(res, state.pollStatus, state.pollBody ?? sampleResult());
    })().catch(() => {
      res.destroy();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return {
    state,
    json,
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      const closed = new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      server.closeAllConnections();
      await closed;
    },
  };
}
