const { WebhookReceiver } = require('livekit-server-sdk');
const {
  RoomAdmissionError,
  RoomAdmissionUnavailableError,
  closeRoom,
  releaseParticipant,
} = require('../lib/room-admission');

const MAX_BODY_BYTES = 256 * 1024;
const ROOM_NAME_RE = /^meetroom-([A-Z0-9]{4,6})$/;
const DISCONNECT_EVENTS = new Set(['participant_left', 'participant_connection_aborted']);

// LiveKit webhook verification requires the exact raw request body.
module.exports.config = { api: { bodyParser: false } };

function readRawBody(req) {
  if (typeof req.rawBody === 'string') return Promise.resolve(req.rawBody);
  if (Buffer.isBuffer(req.rawBody)) return Promise.resolve(req.rawBody.toString('utf8'));
  if (typeof req.body === 'string') return Promise.resolve(req.body);
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Webhook body is too large.'), { code: 'BODY_TOO_LARGE' }));
        req.destroy?.();
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function roomCodeFromEvent(event) {
  const name = String(event?.room?.name || '');
  const match = name.match(ROOM_NAME_RE);
  if (!match) throw new RoomAdmissionError('invalid_room', 'Webhook room is not a MeetRoom room.');
  return match[1];
}

function participantIdentityFromEvent(event) {
  const identity = String(event?.participant?.identity || '');
  if (!/^[a-z0-9]{10,40}$/.test(identity)) throw new RoomAdmissionError('invalid_identity', 'Webhook participant identity is invalid.');
  return identity;
}

async function reconcileEvent(event, fetchImpl) {
  const type = String(event?.event || '');
  if (!DISCONNECT_EVENTS.has(type) && type !== 'room_finished') return { ok: true, ignored: true, event: type };
  const room = roomCodeFromEvent(event);
  if (type === 'room_finished') {
    await closeRoom({ room, fetchImpl });
    return { ok: true, event: type, room, closed: true };
  }
  const identity = participantIdentityFromEvent(event);
  const result = await releaseParticipant({ room, identity, fetchImpl });
  return { ok: true, event: type, room, identity, released: result.released, activeCount: result.activeCount };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!apiKey || !apiSecret) return res.status(500).json({ error: 'Webhook is not configured.' });

  try {
    const rawBody = await readRawBody(req);
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) return res.status(413).json({ error: 'Webhook body is too large.' });
    const receiver = new WebhookReceiver(apiKey, apiSecret);
    const event = await receiver.receive(rawBody, req.headers.authorization);
    const result = await reconcileEvent(event);
    return res.status(200).json(result);
  } catch (error) {
    if (error?.code === 'BODY_TOO_LARGE') return res.status(413).json({ error: 'Webhook body is too large.' });
    if (error instanceof RoomAdmissionError) return res.status(400).json({ error: error.message });
    if (error instanceof RoomAdmissionUnavailableError) return res.status(503).json({ error: 'Room admission storage is temporarily unavailable.' });
    const verificationMessage = String(error?.message || '');
    if (/JSON|Unexpected token|Unexpected end/i.test(verificationMessage)) return res.status(400).json({ error: 'Malformed LiveKit webhook.' });
    if (/authorization|checksum|token|signature|JWS/i.test(verificationMessage)) return res.status(401).json({ error: 'Invalid LiveKit webhook.' });
    console.error('livekit-webhook failed', error?.message || String(error));
    return res.status(500).json({ error: 'Could not process LiveKit webhook.' });
  }
};

module.exports._test = { readRawBody, roomCodeFromEvent, participantIdentityFromEvent, reconcileEvent };
