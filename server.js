/**
 * server.js — Render.com (Express + Supabase)
 *
 * Même logique que les fichiers Netlify Functions originaux,
 * réécrite pour Express. Supabase est inchangé.
 *
 * Variables d'environnement à définir dans Render > Environment :
 *   SUPABASE_URL              → URL du projet Supabase
 *   SUPABASE_SERVICE_ROLE_KEY → clé service Supabase
 *   ADMIN_PASSWORD            → mot de passe admin (défaut : admin123)
 *   JWT_SECRET                → secret JWT (changez-le !)
 *   PORT                      → automatique sur Render
 */

const express             = require('express');
const cors                = require('cors');
const path                = require('path');
const { createClient }    = require('@supabase/supabase-js');
const jwt                 = require('jsonwebtoken');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Supabase (identique aux fichiers originaux) ────────────────────────────────
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// ── Config (identique aux fichiers originaux) ──────────────────────────────────
const ADMIN_PASSWORD  = process.env.ADMIN_PASSWORD || 'admin123';
const JWT_SECRET      = process.env.JWT_SECRET     || 'default-secret-key-change-me';
const DEFAULT_COLUMNS = ['Nom', 'Donnée', 'Remarque'];
const DEFAULT_ROWS    = Array.from({ length: 5 }, () => ['', '', '']);

// ── Middlewares ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Vérification JWT — même logique que verifyToken() dans admin-data.js original
function verifyToken(authHeader) {
  if (!authHeader?.startsWith('Bearer ')) return null;
  try { return jwt.verify(authHeader.substring(7), JWT_SECRET); }
  catch { return null; }
}

function requireAdmin(req, res, next) {
  if (!verifyToken(req.headers.authorization)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// ════════════════════════════════════════════════════════════════════════════════
// GET /api/data — lecture du tableau (= data.js original, httpMethod GET)
// ════════════════════════════════════════════════════════════════════════════════
app.get('/api/data', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('app_data')
      .select('columns, rows')
      .eq('id', 1)
      .single();
    if (error) throw error;
    res.json({ columns: data.columns, rows: data.rows });
  } catch {
    res.status(500).json({ error: 'Failed to fetch data' });
  }
});

// ════════════════════════════════════════════════════════════════════════════════
// POST /api/data — sauvegarde du tableau (= data.js original, httpMethod POST)
// ════════════════════════════════════════════════════════════════════════════════
app.post('/api/data', async (req, res) => {
  try {
    const { columns, rows, clientInfo } = req.body;
    const ip = req.headers['x-forwarded-for'] || req.headers['client-ip'] || 'unknown';

    await supabase
      .from('app_data')
      .update({ columns, rows, last_modified: new Date().toISOString() })
      .eq('id', 1);

    await supabase
      .from('save_history')
      .insert({
        saved_at:   new Date().toISOString(),
        ip,
        user_agent: clientInfo || req.headers['user-agent'] || 'unknown',
        rows:       rows.length,
        cols:       columns.length,
        action:     'save'
      });

    res.json({ success: true, savedAt: new Date().toISOString(), rows: rows.length, cols: columns.length });
  } catch {
    res.status(500).json({ error: 'Save failed' });
  }
});

// ════════════════════════════════════════════════════════════════════════════════
// POST /api/admin/login — authentification (= admin-login.js original)
// ════════════════════════════════════════════════════════════════════════════════
app.post('/api/admin/login', (req, res) => {
  try {
    const { password } = req.body;
    if (password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: 'Invalid password' });
    }
    const token = jwt.sign(
      { role: 'admin', timestamp: Date.now() },
      JWT_SECRET,
      { expiresIn: '3h' }
    );
    res.json({ token });
  } catch {
    res.status(500).json({ error: 'Login failed' });
  }
});

// ════════════════════════════════════════════════════════════════════════════════
// GET /api/admin/data — données complètes + historique (= admin-data.js original)
// ════════════════════════════════════════════════════════════════════════════════
app.get('/api/admin/data', requireAdmin, async (req, res) => {
  try {
    const { data: tableData } = await supabase
      .from('app_data')
      .select('columns, rows, last_modified')
      .eq('id', 1)
      .single();

    const { data: history } = await supabase
      .from('save_history')
      .select('saved_at, ip, user_agent, rows, cols')
      .order('saved_at', { ascending: false })
      .limit(50);

    res.json({
      columns:      tableData.columns,
      rows:         tableData.rows,
      lastModified: tableData.last_modified,
      history:      history.map(h => ({
        savedAt:   h.saved_at,
        ip:        h.ip,
        userAgent: h.user_agent,
        rows:      h.rows,
        cols:      h.cols
      }))
    });
  } catch {
    res.status(500).json({ error: 'Failed to fetch admin data' });
  }
});

// ════════════════════════════════════════════════════════════════════════════════
// POST /api/admin/reset — remise à zéro (= admin-reset.js original)
// ════════════════════════════════════════════════════════════════════════════════
app.post('/api/admin/reset', requireAdmin, async (req, res) => {
  try {
    const ip = req.headers['x-forwarded-for'] || req.headers['client-ip'] || 'unknown';

    await supabase
      .from('app_data')
      .update({ columns: DEFAULT_COLUMNS, rows: DEFAULT_ROWS, last_modified: new Date().toISOString() })
      .eq('id', 1);

    await supabase
      .from('save_history')
      .insert({
        saved_at:   new Date().toISOString(),
        ip,
        user_agent: req.headers['user-agent'] || 'admin-reset',
        rows:       DEFAULT_ROWS.length,
        cols:       DEFAULT_COLUMNS.length,
        action:     'reset'
      });

    res.json({ success: true, message: 'Table reset to default' });
  } catch {
    res.status(500).json({ error: 'Reset failed' });
  }
});

// ════════════════════════════════════════════════════════════════════════════════
// GET /api/admin/export — export JSON (= admin-export.js original)
// ════════════════════════════════════════════════════════════════════════════════
app.get('/api/admin/export', requireAdmin, async (req, res) => {
  try {
    const { data: tableData } = await supabase
      .from('app_data')
      .select('columns, rows, last_modified')
      .eq('id', 1)
      .single();

    const { data: history } = await supabase
      .from('save_history')
      .select('*')
      .order('saved_at', { ascending: false })
      .limit(50);

    res.setHeader('Content-Disposition', 'attachment; filename="table-export.json"');
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), currentTable: tableData, history }, null, 2));
  } catch {
    res.status(500).json({ error: 'Export failed' });
  }
});

// ── Fallback SPA ───────────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Démarrage ──────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚀 Serveur démarré sur le port ${PORT}`);
});
