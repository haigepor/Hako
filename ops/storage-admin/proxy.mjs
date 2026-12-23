import http from 'node:http'

// Call only after checking the administrator session, request origin and CSRF header.
export async function storageAdmin(req, res, url, sendJson) {
  if (url.pathname !== '/admin/storage' && !url.pathname.startsWith('/admin/storage/')) {
    return sendJson(res, 404, { error: 'not_found' });
  }
  const socketPath = process.env.HAKO_STORAGE_SOCKET;
  if (!socketPath) return sendJson(res, 503, { error: 'storage_unavailable' });
  let path = url.pathname.slice('/admin/storage'.length);
  if (!path && req.method === 'GET') path = '/';
  else if (req.method === 'POST' && path === '/probe') {
    const provider = url.searchParams.get('provider');
    const size = url.searchParams.get('size');
    if (!['r2', 'oss'].includes(provider) || !['1', '5', '50', '200'].includes(size)) {
      return sendJson(res, 400, { error: 'invalid_probe' });
    }
    path += '/' + provider + '/' + size;
  } else if (req.method !== 'POST' || !['/inspect', '/retry'].includes(path)) {
    return sendJson(res, 404, { error: 'not_found' });
  }
  try {
    const response = await new Promise((resolve, reject) => {
      const request = http.request({ socketPath, path, method: req.method, signal: AbortSignal.timeout(60000) }, resolve);
      request.on('error', reject);
      request.end();
    });
    let body = '';
    response.setEncoding('utf8');
    for await (const chunk of response) body += chunk;
    sendJson(res, response.statusCode, JSON.parse(body));
  } catch {
    sendJson(res, 503, { error: 'storage_unavailable' });
  }
}
