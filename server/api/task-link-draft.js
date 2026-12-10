/**
 * GET /api/task-drafts/:token — the fields of a task prepared outside the
 * site, such as by the ChatGPT plugin, for the task wizard to fill in.
 *
 * The token is the only key, 24 random characters, so the draft is as private
 * as the link it came in.
 */

const db = require('../db');

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

module.exports = async (req, res) => {
  const { token } = req.params;
  res.set('Cache-Control', 'no-store');

  if (!TOKEN.test(token || '')) {
    return res.status(404).json({ error: 'Draft not found' });
  }

  try {
    const fields = await db.openTaskLinkDraft(token);
    if (!fields) {
      return res.status(404).json({ error: 'Draft not found' });
    }
    return res.status(200).json({ fields });
  } catch (error) {
    console.error(`❌ task-link-draft: ${error.message}`);
    return res.status(500).json({ error: 'Draft could not be read' });
  }
};
