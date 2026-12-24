// Lends Workburg's own tools (whiteboard, screen, meetings) to agents that are
// not Claude. With Claude they run in-process through the Agent SDK; other
// agents can only reach an MCP server over the network, so the same tools are
// served on a local port: 127.0.0.1 only, behind a random path nobody else knows.
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

// createServer: () => a fresh McpServer (one per MCP connection).
export async function startMcpBridge(name, createServer) {
  const secret = randomBytes(24).toString('hex');
  let transport = null;

  const readBody = (request) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      request.on('data', (chunk) => chunks.push(chunk));
      request.on('end', () => {
        try {
          resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined);
        } catch (error) {
          reject(error);
        }
      });
      request.on('error', reject);
    });

  const server = http.createServer(async (request, response) => {
    try {
      if (request.url !== `/${secret}/mcp`) {
        response.writeHead(404).end();
        return;
      }
      const body = request.method === 'POST' ? await readBody(request) : undefined;
      const starts = [body].flat().some((message) => message?.method === 'initialize');
      if (starts) {
        // A new connection (the agent started or reconnected): fresh server and transport.
        await transport?.close().catch(() => {});
        transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
        await createServer().connect(transport);
      }
      if (!transport) {
        response.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Not initialized' }, id: null }));
        return;
      }
      await transport.handleRequest(request, response, body);
    } catch {
      if (!response.headersSent) response.writeHead(500).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  return {
    // The shape the Agent Client Protocol expects in session/new.
    config: { type: 'http', name, url: `http://127.0.0.1:${server.address().port}/${secret}/mcp`, headers: [] },
    close() {
      transport?.close().catch(() => {});
      server.close();
      server.closeAllConnections?.();
    },
  };
}
