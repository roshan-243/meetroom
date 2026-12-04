const { getCapabilities } = require('../lib/sandbox');

module.exports = function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  res.json({ capabilities: getCapabilities(), compilerImageConfigured: !!process.env.SANDBOX_COMPILER_IMAGE });
};
