// Test double for Expo push and Resend email (E2E only). Nothing is sent anywhere.
//   POST /--/api/v2/push/send          → tickets
//   POST /--/api/v2/push/getReceipts   → receipts (all ok)
//   POST /emails                        → { id }
//   GET  /__test/push, /__test/emails   → what was "sent"
import { createServer } from 'node:http';

const port = Number(process.env.MOCK_NOTIFY_PORT ?? 54397);
const pushes = [];
const emails = [];
let n = 0;

const read = (req) =>
  new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => resolve(b ? JSON.parse(b) : null));
  });
const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/__test/push') return json(res, 200, pushes);
  if (req.method === 'GET' && url.pathname === '/__test/emails') return json(res, 200, emails);
  if (req.method === 'POST' && url.pathname === '/--/api/v2/push/send') {
    const msgs = await read(req);
    const data = msgs.map((m) => {
      pushes.push(m);
      return { status: 'ok', id: `ticket-${++n}` };
    });
    return json(res, 200, { data });
  }
  if (req.method === 'POST' && url.pathname === '/--/api/v2/push/getReceipts') {
    const { ids } = await read(req);
    return json(res, 200, { data: Object.fromEntries(ids.map((id) => [id, { status: 'ok' }])) });
  }
  if (req.method === 'POST' && url.pathname === '/emails') {
    if (req.headers.authorization !== 'Bearer re_e2e_key')
      return json(res, 401, { message: 'bad key' });
    const body = await read(req);
    emails.push(body);
    return json(res, 200, { id: `email-${emails.length}` });
  }
  json(res, 404, { message: 'not found' });
}).listen(port, '127.0.0.1', () => console.log(`mock notify on ${port}`));
