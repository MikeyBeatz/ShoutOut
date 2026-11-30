// Loopback-only wire measurement; never a callable/production transport.
import { createServer, request as httpRequest } from 'node:http';
import { Buffer } from 'node:buffer';
import { gzipSync, gunzipSync, brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

export async function localCapacityHttp(handler) {
  const encode = (bytes, encoding) => encoding === 'gzip' ? gzipSync(bytes, { level: 6 }) : encoding === 'br'
    ? brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }) : bytes;
  const server = createServer(async (request, response) => {
    try {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const result = await handler(JSON.parse(Buffer.concat(chunks).toString('utf8')).data);
      const encoding = request.headers['accept-encoding'], bytes = encode(Buffer.from(JSON.stringify({ result })), encoding);
      response.writeHead(200, { 'content-type': 'application/json', 'content-length': bytes.length,
        ...(encoding === 'identity' ? {} : { 'content-encoding': encoding }) });
      response.end(bytes);
    } catch (error) {
      response.writeHead(409, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { code: error.code ?? 'local-error', reason: error.details?.reason } }));
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    async call(data, encoding = 'identity') {
      if (!['identity', 'gzip', 'br'].includes(encoding)) throw Error('unsupported-lab-encoding');
      const body = Buffer.from(JSON.stringify({ data }));
      return new Promise((resolve, reject) => {
        const req = httpRequest({ host: '127.0.0.1', port: server.address().port, path: '/call', method: 'POST', agent: false,
          headers: { 'content-type': 'application/json', 'content-length': body.length, 'accept-encoding': encoding, connection: 'close' } }, response => {
          const socket = response.socket, chunks = [];
          response.on('data', chunk => chunks.push(chunk)); response.on('error', reject);
          response.on('end', () => {
            try {
              const encoded = Buffer.concat(chunks), actual = response.headers['content-encoding'];
              const decoded = actual === 'gzip' ? gunzipSync(encoded) : actual === 'br' ? brotliDecompressSync(encoded) : encoded;
              const value = JSON.parse(decoded.toString('utf8'));
              if (response.statusCode !== 200) { reject(Object.assign(Error('local-http-operation-failed'), value.error)); return; }
              resolve({ result: value.result, transfer: { encoding, requestBodyBytes: body.length,
                responseJsonBytes: decoded.length, responseBodyBytes: encoded.length,
                requestHttpBytes: req.socket.bytesWritten, responseHttpBytes: socket.bytesRead } });
            } catch (error) { reject(error); }
          });
        });
        req.on('error', reject); req.end(body);
      });
    },
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
