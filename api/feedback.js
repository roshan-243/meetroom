// Vercel serverless function: POST /api/feedback
// Emails feedback to the site owner. The address and the mail key live only in
// Vercel environment variables, never in the page or the repo.
//   FEEDBACK_TO       the owner's address (set in Vercel, not in code)
//   RESEND_API_KEY    key from resend.com
//   FEEDBACK_FROM     optional sender, e.g. "MeetRoom <feedback@yourdomain.com>"

const TYPES = ['Idea', 'Bug', 'Praise', 'Other'];
const clip = (v, n) => String(v || '').trim().slice(0, n);
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const { hit, ipOf } = require('../lib/ratelimit');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { FEEDBACK_TO, RESEND_API_KEY, FEEDBACK_FROM } = process.env;
  if (!FEEDBACK_TO || !RESEND_API_KEY) return res.status(500).json({ error: 'Feedback is not set up yet.' });

  try {
    const b = req.body || {};
    if (b.hp) return res.status(200).json({ ok: true });          // honeypot: bots fill this hidden field
    const hits = await hit('rl:fb:ip:' + ipOf(req), 5, 600);   // 5 messages per IP per 10 minutes
    if (hits > 5) return res.status(429).json({ error: 'Too many messages. Please wait a few minutes.' });

    const type = TYPES.includes(b.type) ? b.type : 'Other';
    const rating = Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5 ? b.rating + ' / 5' : 'not rated';
    const message = clip(b.message, 2000);
    const name = clip(b.name, 60) || '(not given)';
    const email = clip(b.email, 120);
    if (!message) return res.status(400).json({ error: 'Please write a message.' });
    if (email && !EMAIL_RE.test(email)) return res.status(400).json({ error: 'That email address does not look right.' });

    const text = `Type: ${type}\nRating: ${rating}\nName: ${name}\nEmail: ${email || '(not given)'}\n\n${message}`;
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FEEDBACK_FROM || 'MeetRoom <onboarding@resend.dev>',
        to: [FEEDBACK_TO],
        subject: 'MeetRoom feedback: ' + type,
        text,
        ...(email ? { reply_to: email } : {}),
      }),
    });
    if (!r.ok) { console.error('mail provider error', r.status); return res.status(502).json({ error: 'Could not send right now.' }); }
    res.json({ ok: true });
  } catch (e) {
    if (e && e.code === 'RATE_LIMIT_UNAVAILABLE') return res.status(503).json({ error: 'Feedback is temporarily unavailable.' });
    console.error(e);
    res.status(500).json({ error: 'Could not send right now.' });
  }
};
