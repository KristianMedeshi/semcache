#!/usr/bin/env node
import { createServer } from 'node:http';

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number.parseInt(process.env.PORT || '1234', 10);
const MIN_LATENCY_MS = Number.parseInt(process.env.MOCK_MIN_LATENCY_MS || '800', 10);
const MAX_LATENCY_MS = Number.parseInt(process.env.MOCK_MAX_LATENCY_MS || '1500', 10);
const BASE_PROMPT_TOKENS = Number.parseInt(process.env.MOCK_PROMPT_TOKENS || '320', 10);
const BASE_COMPLETION_TOKENS = Number.parseInt(process.env.MOCK_COMPLETION_TOKENS || '160', 10);

function sampleLatencyMs() {
  if (MAX_LATENCY_MS <= MIN_LATENCY_MS) return Math.max(0, MIN_LATENCY_MS);
  return MIN_LATENCY_MS + Math.floor(Math.random() * (MAX_LATENCY_MS - MIN_LATENCY_MS + 1));
}

function buildMockReply(messages) {
  const safeMessages = Array.isArray(messages) ? messages : [];
  const nonSystem = safeMessages.filter((m) => m && m.role !== 'system');
  const lastUser =
    [...nonSystem].reverse().find((m) => m.role === 'user')?.content ||
    nonSystem.at(-1)?.content ||
    '';
  const systemText = safeMessages
    .filter((m) => m && m.role === 'system' && typeof m.content === 'string')
    .map((m) => m.content)
    .join('\n');

  const sourceMatches = [...systemText.matchAll(/\[?(kb-[a-z0-9-]+)\]?/gi)].map((m) => m[1]);
  const uniqueSources = [...new Set(sourceMatches)];
  const sourceNote =
    uniqueSources.length > 0
      ? `Based on our official telecom guide (${uniqueSources.join(', ')}), `
      : 'Based on our telecom support guidelines, ';

  const content = [
    '### Support Guidance',
    `${sourceNote}here is how we handle your request regarding "${String(lastUser).slice(0, 120)}":`,
    '- Please verify your account and service details in the official SemCache Telecom app or customer portal.',
    '- Follow the documented procedure for your specific plan, device, or billing arrangement without assuming unverified rates or timelines.',
    '- If live account verification or specialist action is needed, our support team can assist further.',
  ].join('\n');

  const promptChars = safeMessages.reduce(
    (sum, m) => sum + (typeof m?.content === 'string' ? m.content.length : 0),
    0,
  );
  const promptTokens = Math.max(1, Math.round((BASE_PROMPT_TOKENS + Math.ceil(promptChars / 4)) / 2));
  const completionTokens = Math.max(
    1,
    Math.round((BASE_COMPLETION_TOKENS + Math.ceil(content.length / 4)) / 2),
  );

  return {
    content,
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && (urlPath === '/health' || urlPath === '/v1/models')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify(
        urlPath === '/health'
          ? { status: 'ok', service: 'loadtest-mock-llm' }
          : { object: 'list', data: [{ id: 'support-llm', object: 'model' }] },
      ),
    );
    return;
  }

  if (req.method === 'POST' && urlPath === '/v1/chat/completions') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Invalid JSON body' } }));
      return;
    }

    const model = typeof body.model === 'string' && body.model ? body.model : 'support-llm';
    const { content, usage } = buildMockReply(body.messages);
    const delayMs = sampleLatencyMs();
    const id = `chatcmpl-mock-${Date.now()}`;
    const created = Math.floor(Date.now() / 1000);

    if (body.stream) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      const parts = content.match(/.{1,60}(\s|$)/g) || [content];
      const perPart = parts.length > 0 ? Math.floor(delayMs / parts.length) : 0;
      for (const delta of parts) {
        if (perPart > 0) await new Promise((r) => setTimeout(r, perPart));
        res.write(
          `data: ${JSON.stringify({
            id,
            object: 'chat.completion.chunk',
            created,
            model,
            choices: [{ index: 0, delta: { content: delta }, finish_reason: null }],
          })}\n\n`,
        );
      }
      res.write(
        `data: ${JSON.stringify({
          id,
          object: 'chat.completion.chunk',
          created,
          model,
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
          usage,
        })}\n\n`,
      );
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        id,
        object: 'chat.completion',
        created,
        model,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content },
            finish_reason: 'stop',
          },
        ],
        usage,
      }),
    );
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: { message: 'Not Found' } }));
});

server.listen(PORT, HOST, () => {
  console.log(`Load-test mock OpenAI server listening on http://${HOST}:${PORT}`);
});
