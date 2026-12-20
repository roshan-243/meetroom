const {
  DEFAULT_LEASE_TTL_MS,
  RoomAdmissionError,
  releaseLease,
  renewLease,
} = require('../lib/room-admission');

const MAX_BODY_BYTES = 8 * 1024;
const ROOM_CAPACITY = 10;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    return res.status(415).json({ error: 'Content-Type must be application/json.' });
  }
  if (Number(req.headers['content-length'] || 0) > MAX_BODY_BYTES) return res.status(413).json({ error: 'Request is too large.' });

  try {
    const body = req.body || {};
    if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'JSON object required.' });
    const operation = body.operation === 'release' ? 'release' : body.operation === 'renew' ? 'renew' : '';
    if (!operation) return res.status(400).json({ error: 'operation must be renew or release.' });

    const options = {
      room: body.room,
      identity: body.identity,
      leaseId: body.admissionLease,
      capacity: ROOM_CAPACITY,
      ttlMs: DEFAULT_LEASE_TTL_MS,
    };
    const result = operation === 'renew' ? await renewLease(options) : await releaseLease(options);
    if (!result.ok && result.code === 'lease_expired') return res.status(410).json({ error: 'Admission lease expired.', code: result.code });
    if (!result.ok && result.code === 'lease_mismatch') return res.status(403).json({ error: 'Admission lease is not valid for this participant.', code: result.code });
    return res.status(result.ok ? 200 : 409).json({
      ok: result.ok,
      code: result.code,
      admissionLease: result.leaseId,
      leaseExpiresAt: result.expiresAt,
      activeCount: result.activeCount,
      capacity: result.capacity,
    });
  } catch (error) {
    if (error instanceof RoomAdmissionError) return res.status(400).json({ error: error.message });
    if (error && error.code === 'ROOM_ADMISSION_UNAVAILABLE') return res.status(503).json({ error: 'Meeting admission is temporarily unavailable.' });
    console.error('room-lease failed', error);
    return res.status(500).json({ error: 'Could not update admission lease.' });
  }
};
