const { getCapabilities, isSandboxImageReference } = require('../lib/sandbox');

module.exports = function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  // Image configuration can change without a source deploy; never cache this
  // response or the editor may keep reporting an old compiler state.
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.json({
    capabilities: getCapabilities(),
    compilerImageConfigured: isSandboxImageReference(process.env.SANDBOX_COMPILER_IMAGE),
  });
};
