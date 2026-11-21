import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import express from 'express';
import cors from 'cors';
import pino from 'pino';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3001;
const AUTH_DIR = path.join(__dirname, 'auth_info_baileys');

const app = express();
app.use(cors());
app.use(express.json());

let sock = null;
let connectionStatus = 'initializing';
let currentQrCodeDataUrl = null;
let connectedUser = null;
let lastDisconnectReason = null;

const logger = pino({ level: 'silent' });

async function initWhatsApp() {
  connectionStatus = 'connecting';
  currentQrCodeDataUrl = null;

  try {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const { version, isLatest } = await fetchLatestBaileysVersion();
    console.log(`[WhatsApp] Using Baileys v${version.join('.')} (latest: ${isLatest})`);

    sock = makeWASocket({
      version,
      logger,
      auth: state,
      browser: ['Deals Bot', 'Chrome', '1.0.0'],
      syncFullHistory: false,
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        connectionStatus = 'scan_qr_code';
        try {
          currentQrCodeDataUrl = await QRCode.toDataURL(qr, { scale: 8 });
        } catch (err) {
          console.error('[WhatsApp] Error generating QR code image:', err);
        }
        console.log('[WhatsApp] New QR code generated. Scan in the Deals UI or terminal.');
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        lastDisconnectReason = `Closed (code ${statusCode})`;
        connectionStatus = 'disconnected';
        connectedUser = null;
        currentQrCodeDataUrl = null;

        console.log(`[WhatsApp] Connection closed: ${statusCode}. Reconnecting: ${shouldReconnect}`);

        if (statusCode === DisconnectReason.loggedOut) {
          console.log('[WhatsApp] Logged out. Clearing auth credentials.');
          if (fs.existsSync(AUTH_DIR)) {
            fs.rmSync(AUTH_DIR, { recursive: true, force: true });
          }
        }

        // Auto reconnect with a slight backoff
        setTimeout(() => {
          initWhatsApp();
        }, 3000);
      } else if (connection === 'open') {
        connectionStatus = 'connected';
        connectedUser = sock?.user || null;
        currentQrCodeDataUrl = null;
        lastDisconnectReason = null;
        console.log(`[WhatsApp] Connected successfully as ${connectedUser?.id || connectedUser?.name || 'User'}`);
      }
    });
  } catch (err) {
    console.error('[WhatsApp] Failed to initialize socket:', err);
    connectionStatus = 'error';
    setTimeout(() => initWhatsApp(), 5000);
  }
}

// REST Endpoints
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'deals-whatsapp-service' });
});

app.get('/status', (req, res) => {
  res.json({
    status: connectionStatus,
    qrCode: currentQrCodeDataUrl,
    user: connectedUser,
    lastError: lastDisconnectReason,
  });
});

app.get('/groups', async (req, res) => {
  if (connectionStatus !== 'connected' || !sock) {
    return res.status(400).json({
      error: 'WhatsApp is not connected',
      status: connectionStatus,
      groups: [],
    });
  }

  try {
    const participating = await sock.groupFetchAllParticipating();
    const groups = Object.values(participating).map((g) => ({
      id: g.id,
      name: g.subject,
      description: g.desc ? g.desc.toString() : '',
      participantsCount: g.participants?.length || 0,
      creation: g.creation,
    })).sort((a, b) => a.name.localeCompare(b.name));

    res.json({ groups });
  } catch (err) {
    console.error('[WhatsApp] Error fetching groups:', err);
    res.status(500).json({ error: String(err), groups: [] });
  }
});

app.post('/send', async (req, res) => {
  if (connectionStatus !== 'connected' || !sock) {
    return res.status(400).json({ error: 'WhatsApp is not connected', status: connectionStatus });
  }

  const { jid, jids, text, imageUrl } = req.body;
  const targets = (jids && Array.isArray(jids) ? jids : [jid]).filter(Boolean);

  if (!targets.length) {
    return res.status(400).json({ error: 'Target JID(s) required' });
  }

  const results = [];

  for (const targetJid of targets) {
    try {
      let sentMessage;
      // Normalizing jid for groups if not suffixed
      const normalizedJid = targetJid.includes('@') ? targetJid : `${targetJid}@g.us`;

      if (imageUrl && typeof imageUrl === 'string' && imageUrl.startsWith('http')) {
        sentMessage = await sock.sendMessage(normalizedJid, {
          image: { url: imageUrl },
          caption: text || '',
        });
      } else {
        sentMessage = await sock.sendMessage(normalizedJid, {
          text: text || '',
        });
      }

      results.push({
        jid: normalizedJid,
        success: true,
        messageId: sentMessage?.key?.id,
      });

      // Small delay between targets to avoid flooding
      if (targets.length > 1) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    } catch (err) {
      console.error(`[WhatsApp] Failed to send to ${targetJid}:`, err);
      results.push({
        jid: targetJid,
        success: false,
        error: String(err),
      });
    }
  }

  const allSuccessful = results.every((r) => r.success);
  res.json({
    success: allSuccessful,
    results,
  });
});

app.post('/logout', async (req, res) => {
  try {
    if (sock) {
      await sock.logout();
    }
    if (fs.existsSync(AUTH_DIR)) {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    }
    connectionStatus = 'disconnected';
    connectedUser = null;
    currentQrCodeDataUrl = null;

    setTimeout(() => initWhatsApp(), 1500);
    res.json({ success: true, message: 'Logged out and restarted session' });
  } catch (err) {
    console.error('[WhatsApp] Logout failed:', err);
    res.status(500).json({ error: String(err) });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[WhatsApp Service] Server running on port ${PORT}`);
  initWhatsApp();
});
