import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type MessageStatus = 'pending' | 'delivered' | 'skipped' | 'failed';

interface RelayMessage {
  id: string;
  orderId: string;
  playerName: string;
  amount: string;
  category: string;
  rawText: string;
  formattedText: string;
  targetChat: string;
  status: MessageStatus;
  source: 'extension' | 'simulator';
  createdAt: string;
  deliveredAt?: string;
  error?: string;
}

interface TokenStore {
  messages: RelayMessage[];
  seenOrderIds: Set<string>;
}

const stores = new Map<string, TokenStore>();
const MAX_MESSAGES_PER_TOKEN = 250;

function getTokenFromRequest(req: express.Request): string {
  const headerToken = req.header('x-bridge-token');
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  const raw = (headerToken || queryToken || '').trim();
  if (!raw || raw.length < 6 || raw.length > 128) {
    return '';
  }
  return raw;
}

function getStore(token: string): TokenStore {
  let store = stores.get(token);
  if (!store) {
    store = {
      messages: [],
      seenOrderIds: new Set<string>(),
    };
    stores.set(token, store);
  }
  return store;
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({limit: '256kb'}));

  // CORS for Chrome Extension (decide.html & web.whatsapp.com companion extension)
  app.use('/api/relay', (req, res, next) => {
    const origin = req.headers.origin || '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Bridge-Token');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/relay/health', (_req, res) => {
    res.json({ok: true, timestamp: new Date().toISOString()});
  });

  app.get('/api/relay/messages', (req, res) => {
    const token = getTokenFromRequest(req);
    if (!token) {
      res.status(401).json({error: 'Missing or invalid X-Bridge-Token header'});
      return;
    }

    const store = getStore(token);
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const messages = statusFilter
      ? store.messages.filter((m) => m.status === statusFilter)
      : store.messages;

    res.json({messages});
  });

  app.post('/api/relay/messages', (req, res) => {
    const token = getTokenFromRequest(req);
    if (!token) {
      res.status(401).json({error: 'Missing or invalid X-Bridge-Token header'});
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({error: 'Invalid JSON body'});
      return;
    }

    const orderId = sanitizeString(body.orderId, 64);
    const playerName = sanitizeString(body.playerName, 120) || 'Unknown Player';
    const amount = sanitizeString(body.amount, 40) || '$0';
    const category = sanitizeString(body.category, 80) || 'Load over $60';
    const rawText = sanitizeString(body.rawText, 2000);
    const formattedText = sanitizeString(body.formattedText, 2000) || rawText;
    const targetChat = sanitizeString(body.targetChat, 120) || 'Supervisors';
    const source = body.source === 'simulator' ? 'simulator' : 'extension';
    const deduplicate = body.deduplicate !== false;

    if (!formattedText) {
      res.status(400).json({error: 'formattedText or rawText is required'});
      return;
    }

    const store = getStore(token);
    const dedupeKey = orderId ? `${orderId}::${category}` : formattedText;

    if (deduplicate && store.seenOrderIds.has(dedupeKey)) {
      const skippedEntry: RelayMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        orderId: orderId || 'N/A',
        playerName,
        amount,
        category,
        rawText,
        formattedText,
        targetChat,
        status: 'skipped',
        source,
        createdAt: new Date().toISOString(),
        error: 'Duplicate order skipped by deduplication rule',
      };
      store.messages.unshift(skippedEntry);
      if (store.messages.length > MAX_MESSAGES_PER_TOKEN) {
        store.messages.length = MAX_MESSAGES_PER_TOKEN;
      }
      res.status(200).json({duplicate: true, message: skippedEntry});
      return;
    }

    store.seenOrderIds.add(dedupeKey);

    const entry: RelayMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      orderId: orderId || 'N/A',
      playerName,
      amount,
      category,
      rawText,
      formattedText,
      targetChat,
      status: 'pending',
      source,
      createdAt: new Date().toISOString(),
    };

    store.messages.unshift(entry);
    if (store.messages.length > MAX_MESSAGES_PER_TOKEN) {
      store.messages.length = MAX_MESSAGES_PER_TOKEN;
    }

    res.status(201).json({duplicate: false, message: entry});
  });

  app.post('/api/relay/messages/:id/ack', (req, res) => {
    const token = getTokenFromRequest(req);
    if (!token) {
      res.status(401).json({error: 'Missing or invalid X-Bridge-Token header'});
      return;
    }

    const store = getStore(token);
    const target = store.messages.find((m) => m.id === req.params.id);
    if (!target) {
      res.status(404).json({error: 'Message not found'});
      return;
    }

    const body = (req.body as Record<string, unknown> | undefined) || {};
    const status = body.status === 'failed' ? 'failed' : 'delivered';
    target.status = status;
    if (status === 'delivered') {
      target.deliveredAt = new Date().toISOString();
      delete target.error;
    } else {
      target.error = sanitizeString(body.error, 240) || 'Delivery failed in WhatsApp Web';
    }

    res.json({message: target});
  });

  app.post('/api/relay/messages/:id/retry', (req, res) => {
    const token = getTokenFromRequest(req);
    if (!token) {
      res.status(401).json({error: 'Missing or invalid X-Bridge-Token header'});
      return;
    }

    const store = getStore(token);
    const target = store.messages.find((m) => m.id === req.params.id);
    if (!target) {
      res.status(404).json({error: 'Message not found'});
      return;
    }

    target.status = 'pending';
    delete target.error;
    delete target.deliveredAt;
    res.json({message: target});
  });

  app.delete('/api/relay/messages/:id', (req, res) => {
    const token = getTokenFromRequest(req);
    if (!token) {
      res.status(401).json({error: 'Missing or invalid X-Bridge-Token header'});
      return;
    }

    const store = getStore(token);
    const idx = store.messages.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({error: 'Message not found'});
      return;
    }
    const [removed] = store.messages.splice(idx, 1);
    if (removed && removed.orderId && removed.orderId !== 'N/A') {
      store.seenOrderIds.delete(`${removed.orderId}::${removed.category}`);
    }
    res.json({deleted: true});
  });

  app.delete('/api/relay/messages', (req, res) => {
    const token = getTokenFromRequest(req);
    if (!token) {
      res.status(401).json({error: 'Missing or invalid X-Bridge-Token header'});
      return;
    }

    const store = getStore(token);
    store.messages = [];
    store.seenOrderIds.clear();
    res.json({cleared: true});
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`EG Bridge server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
