import express, { Request, Response, NextFunction } from 'express';
import serverless from 'serverless-http';
import { createClient } from '@libsql/client/web';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const app = express();

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Turso Database client setup
const dbUrl = process.env.TURSO_DATABASE_URL || 'libsql://local-dev:8080';
const dbToken = process.env.TURSO_AUTH_TOKEN || '';
const jwtSecret = process.env.JWT_SECRET || 'fallback-dev-jwt-secret-change-in-production';

const db = createClient({
  url: dbUrl,
  authToken: dbToken || undefined,
});

// Helper for typed db execution
async function queryDb(sql: string, args: any[] = []) {
  return await db.execute({ sql, args } as any);
}

let tablesInitialized = false;
async function ensureTables() {
  if (tablesInitialized) return;
  try {
    await queryDb(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT DEFAULT 'user',
        account_status TEXT DEFAULT 'active',
        email_verified INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await queryDb(`
      CREATE TABLE IF NOT EXISTS scans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        input_type TEXT NOT NULL,
        original_filename TEXT,
        payload_type TEXT NOT NULL,
        decoded_content TEXT NOT NULL,
        destination_domain TEXT,
        risk_score INTEGER NOT NULL,
        risk_level TEXT NOT NULL,
        scan_status TEXT DEFAULT 'completed',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await queryDb(`
      CREATE TABLE IF NOT EXISTS scan_findings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scan_id INTEGER,
        indicator_code TEXT NOT NULL,
        severity TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        evidence_summary TEXT
      )
    `);

    await queryDb(`
      CREATE TABLE IF NOT EXISTS reputation_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scan_id INTEGER,
        provider TEXT NOT NULL,
        result_status TEXT NOT NULL,
        checked_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await queryDb(`
      CREATE TABLE IF NOT EXISTS saved_scans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        scan_id INTEGER,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await queryDb(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_id INTEGER,
        action TEXT NOT NULL,
        target_type TEXT,
        target_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await queryDb(`
      CREATE TABLE IF NOT EXISTS system_settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        setting_key TEXT UNIQUE NOT NULL,
        setting_value TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    tablesInitialized = true;
  } catch (err) {
    console.error('Database initialization error:', err);
  }
}

// Auth Middleware
interface AuthRequest extends Request {
  user?: { id: number; email: string; role: string; full_name: string };
}

function authenticateToken(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, jwtSecret, (err: any, user: any) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required' });
  }
  next();
}

// --- SECURITY ANALYSIS ENGINE ---
function analyzePayload(content: string, inputType: string) {
  let payloadType = 'unknown';
  let destinationDomain: string | null = null;
  const findings: Array<{ code: string; severity: string; title: string; description: string; evidence: string }> = [];
  let score = 10;

  const trimmed = content.trim();

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('www.')) {
    payloadType = 'url';
    const cleanUrl = trimmed.startsWith('www.') ? 'https://' + trimmed : trimmed;
    try {
      const parsed = new URL(cleanUrl);
      destinationDomain = parsed.hostname;
    } catch {
      payloadType = 'unknown';
    }
  } else if (trimmed.startsWith('mailto:')) {
    payloadType = 'email';
    findings.push({ code: 'EMAIL_SCHEME', severity: 'info', title: 'Email Contact URI', description: 'QR code encodes an email address directive.', evidence: trimmed });
  } else if (trimmed.startsWith('tel:')) {
    payloadType = 'phone';
    findings.push({ code: 'PHONE_SCHEME', severity: 'info', title: 'Telephone Call URI', description: 'QR code encodes a direct phone call action.', evidence: trimmed });
  } else if (trimmed.startsWith('WIFI:')) {
    payloadType = 'wifi';
    score += 5;
    findings.push({ code: 'WIFI_PAYLOAD', severity: 'info', title: 'Wi-Fi Network Configuration', description: 'Encodes wireless credentials for local connection.', evidence: 'WIFI configuration string' });
  } else if (trimmed.startsWith('BEGIN:VCARD')) {
    payloadType = 'contact';
    findings.push({ code: 'VCARD_PAYLOAD', severity: 'info', title: 'Contact Card (vCard)', description: 'Encodes contact details and vCard information.', evidence: 'vCard data format' });
  } else {
    payloadType = 'text';
    findings.push({ code: 'PLAIN_TEXT', severity: 'info', title: 'Plain Text Payload', description: 'Encodes plain text data without executable links.', evidence: trimmed.substring(0, 50) });
  }

  if (payloadType === 'url' && destinationDomain) {
    if (trimmed.startsWith('http://')) {
      score += 25;
      findings.push({
        code: 'INSECURE_HTTP',
        severity: 'high',
        title: 'Insecure HTTP Protocol (Heuristic)',
        description: 'URL uses unencrypted HTTP protocol, leaving traffic vulnerable to interception.',
        evidence: 'http:// scheme detected'
      });
    } else {
      findings.push({
        code: 'VALID_HTTPS',
        severity: 'info',
        title: 'Secure HTTPS Protocol (Verified)',
        description: 'Destination uses transport layer security encryption (SSL/TLS).',
        evidence: 'https:// scheme verified'
      });
    }

    const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
    if (ipv4Regex.test(destinationDomain)) {
      score += 45;
      findings.push({
        code: 'IP_ADDRESS_HOST',
        severity: 'critical',
        title: 'Direct IP Address Hostname (Heuristic)',
        description: 'Domain uses a raw IP address instead of a registered domain name.',
        evidence: destinationDomain
      });
    }

    const suspiciousKeywords = ['login', 'signin', 'verify', 'account', 'banking', 'secure', 'update', 'support', 'wallet', 'crypto', 'bonus', 'claim'];
    const lowerDomain = destinationDomain.toLowerCase();
    const hitKeywords = suspiciousKeywords.filter(kw => lowerDomain.includes(kw));

    if (hitKeywords.length > 0) {
      score += 35;
      findings.push({
        code: 'BRAND_IMPERSONATION',
        severity: 'high',
        title: 'Potential Phishing / Impersonation Keyword (Heuristic)',
        description: `Domain contains sensitive authentication keywords (${hitKeywords.join(', ')}).`,
        evidence: `Matched keywords: ${hitKeywords.join(', ')}`
      });
    }
  }

  score = Math.max(0, Math.min(100, score));
  let riskLevel = 'Low';
  if (score >= 80) riskLevel = 'Critical';
  else if (score >= 60) riskLevel = 'High';
  else if (score >= 30) riskLevel = 'Moderate';
  else riskLevel = 'Low';

  return { payloadType, destinationDomain, score, riskLevel, findings };
}

// --- API ROUTES ---

app.post('/api/auth/register', async (req: Request, res: Response) => {
  await ensureTables();
  try {
    const { full_name, email, password } = req.body;
    if (!full_name || !email || !password) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    const existing = await queryDb('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Email is already registered.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const result = await queryDb(
      'INSERT INTO users (full_name, email, password_hash, role, account_status) VALUES (?, ?, ?, ?, ?)',
      [full_name, email, passwordHash, 'user', 'active']
    );

    const userId = Number(result.lastInsertRowid);
    const token = jwt.sign({ id: userId, email, role: 'user', full_name }, jwtSecret, { expiresIn: '7d' });

    await queryDb('INSERT INTO audit_logs (actor_id, action, target_type, target_id) VALUES (?, ?, ?, ?)', [userId, 'USER_REGISTER', 'user', userId]);

    res.json({
      token,
      user: { id: userId, full_name, email, role: 'user', account_status: 'active' }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  await ensureTables();
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const userResult = await queryDb('SELECT * FROM users WHERE email = ?', [email]);
    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user: any = userResult.rows[0];
    if (!bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.account_status !== 'active') {
      return res.status(403).json({ error: 'Account has been suspended.' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role, full_name: user.full_name }, jwtSecret, { expiresIn: '7d' });

    await queryDb('INSERT INTO audit_logs (actor_id, action, target_type, target_id) VALUES (?, ?, ?, ?)', [user.id, 'USER_LOGIN', 'user', user.id]);

    res.json({
      token,
      user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role, account_status: user.account_status }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const userResult = await queryDb('SELECT id, full_name, email, role, account_status, created_at FROM users WHERE id = ?', [req.user?.id]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user: userResult.rows[0] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/scans/analyze', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const userId = req.user?.id;
    const { content, input_type = 'url', filename = 'input.qr' } = req.body;

    if (!content) {
      return res.status(400).json({ error: 'No QR content provided.' });
    }

    const analysis = analyzePayload(content, input_type);

    const scanRes = await queryDb(
      `INSERT INTO scans (user_id, input_type, original_filename, payload_type, decoded_content, destination_domain, risk_score, risk_level, scan_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed')`,
      [userId, input_type, filename, analysis.payloadType, content, analysis.destinationDomain, analysis.score, analysis.riskLevel]
    );

    const scanId = Number(scanRes.lastInsertRowid);

    for (const f of analysis.findings) {
      await queryDb(
        `INSERT INTO scan_findings (scan_id, indicator_code, severity, title, description, evidence_summary)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [scanId, f.code, f.severity, f.title, f.description, f.evidence]
      );
    }

    await queryDb(
      `INSERT INTO reputation_results (scan_id, provider, result_status) VALUES (?, 'Heuristic Engine', ?)`,
      [scanId, analysis.score > 70 ? 'High Risk' : (analysis.score > 30 ? 'Suspicious' : 'Clean')]
    );

    const fullScan = (await queryDb('SELECT * FROM scans WHERE id = ?', [scanId])).rows[0];
    const findings = (await queryDb('SELECT * FROM scan_findings WHERE scan_id = ?', [scanId])).rows;
    const reputation = (await queryDb('SELECT * FROM reputation_results WHERE scan_id = ?', [scanId])).rows;

    res.json({ scan: fullScan, findings, reputation });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/scans', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const userId = req.user?.id;
    const { search, risk_level, limit = 50, offset = 0 } = req.query;

    let query = 'SELECT * FROM scans WHERE user_id = ?';
    const args: any[] = [userId];

    if (search) {
      query += ' AND (decoded_content LIKE ? OR destination_domain LIKE ?)';
      args.push(`%${search}%`, `%${search}%`);
    }

    if (risk_level && risk_level !== 'All') {
      query += ' AND risk_level = ?';
      args.push(risk_level);
    }

    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    args.push(Number(limit), Number(offset));

    const result = await queryDb(query, args);
    res.json({ scans: result.rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/scans/:id', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const scanId = req.params.id;
    const scanRes = await queryDb('SELECT * FROM scans WHERE id = ?', [scanId]);
    if (scanRes.rows.length === 0) {
      return res.status(404).json({ error: 'Scan not found' });
    }

    const scan: any = scanRes.rows[0];
    if (scan.user_id !== req.user?.id && req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Unauthorized access' });
    }

    const findings = (await queryDb('SELECT * FROM scan_findings WHERE scan_id = ?', [scanId])).rows;
    const reputation = (await queryDb('SELECT * FROM reputation_results WHERE scan_id = ?', [scanId])).rows;
    const savedRes = await queryDb('SELECT * FROM saved_scans WHERE scan_id = ? AND user_id = ?', [scanId, req.user?.id]);

    res.json({
      scan,
      findings,
      reputation,
      is_saved: savedRes.rows.length > 0,
      saved_notes: savedRes.rows.length > 0 ? (savedRes.rows[0] as any).notes : null
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/scans/:id', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const scanId = req.params.id;
    const scanRes = await queryDb('SELECT * FROM scans WHERE id = ?', [scanId]);
    if (scanRes.rows.length === 0) {
      return res.status(404).json({ error: 'Scan not found' });
    }
    const scan: any = scanRes.rows[0];
    if (scan.user_id !== req.user?.id && req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    await queryDb('DELETE FROM scans WHERE id = ?', [scanId]);
    res.json({ success: true, message: 'Scan deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/saved', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const userId = req.user?.id;
    const result = await queryDb(
      `SELECT s.*, sv.id as saved_id, sv.notes as saved_notes, sv.created_at as saved_at
       FROM saved_scans sv
       JOIN scans s ON sv.scan_id = s.id
       WHERE sv.user_id = ?
       ORDER BY sv.created_at DESC`,
      [userId]
    );
    res.json({ saved: result.rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/saved', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const userId = req.user?.id;
    const { scan_id, notes } = req.body;

    const existing = await queryDb('SELECT id FROM saved_scans WHERE user_id = ? AND scan_id = ?', [userId, scan_id]);
    if (existing.rows.length > 0) {
      await queryDb('UPDATE saved_scans SET notes = ? WHERE user_id = ? AND scan_id = ?', [notes || '', userId, scan_id]);
      return res.json({ success: true, message: 'Saved notes updated' });
    }

    await queryDb('INSERT INTO saved_scans (user_id, scan_id, notes) VALUES (?, ?, ?)', [userId, scan_id, notes || '']);
    res.json({ success: true, message: 'Scan bookmarked successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/saved/:scan_id', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const userId = req.user?.id;
    const scanId = req.params.scan_id;
    await queryDb('DELETE FROM saved_scans WHERE user_id = ? AND scan_id = ?', [userId, scanId]);
    res.json({ success: true, message: 'Bookmark removed' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/dashboard/overview', authenticateToken, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const userId = req.user?.id;
    const totalScans = Number((await queryDb('SELECT COUNT(*) as count FROM scans WHERE user_id = ?', [userId])).rows[0].count);
    const safeScans = Number((await queryDb("SELECT COUNT(*) as count FROM scans WHERE user_id = ? AND risk_level = 'Low'", [userId])).rows[0].count);
    const moderateScans = Number((await queryDb("SELECT COUNT(*) as count FROM scans WHERE user_id = ? AND risk_level = 'Moderate'", [userId])).rows[0].count);
    const highScans = Number((await queryDb("SELECT COUNT(*) as count FROM scans WHERE user_id = ? AND risk_level IN ('High', 'Critical')", [userId])).rows[0].count);

    const recentScans = (await queryDb('SELECT * FROM scans WHERE user_id = ? ORDER BY created_at DESC LIMIT 5', [userId])).rows;
    const activity = (await queryDb('SELECT date(created_at) as date, COUNT(*) as count FROM scans WHERE user_id = ? GROUP BY date(created_at) ORDER BY date DESC LIMIT 7', [userId])).rows;

    res.json({
      stats: { totalScans, safeScans, moderateScans, highScans },
      recentScans,
      activity
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/overview', authenticateToken, requireAdmin, async (_req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const totalUsers = Number((await queryDb('SELECT COUNT(*) as count FROM users')).rows[0].count);
    const totalScans = Number((await queryDb('SELECT COUNT(*) as count FROM scans')).rows[0].count);
    const criticalScans = Number((await queryDb("SELECT COUNT(*) as count FROM scans WHERE risk_level = 'Critical'")).rows[0].count);
    const activeUsers = Number((await queryDb("SELECT COUNT(*) as count FROM users WHERE account_status = 'active'")).rows[0].count);

    const auditRes = await queryDb(`
      SELECT a.*, u.full_name, u.email
      FROM audit_logs a
      LEFT JOIN users u ON a.actor_id = u.id
      ORDER BY a.created_at DESC
      LIMIT 10
    `);

    res.json({
      overview: { totalUsers, totalScans, activeUsers, criticalScans },
      auditLogs: auditRes.rows
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/users', authenticateToken, requireAdmin, async (_req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const users = (await queryDb('SELECT id, full_name, email, role, account_status, created_at FROM users ORDER BY created_at DESC')).rows;
    res.json({ users });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/users/:id/status', authenticateToken, requireAdmin, async (req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const targetId = req.params.id;
    const { status } = req.body;
    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    await queryDb('UPDATE users SET account_status = ? WHERE id = ?', [status, targetId]);
    await queryDb('INSERT INTO audit_logs (actor_id, action, target_type, target_id) VALUES (?, ?, ?, ?)', [req.user?.id, `USER_STATUS_${status.toUpperCase()}`, 'user', Number(targetId)]);

    res.json({ success: true, message: `User status updated to ${status}` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/audit-logs', authenticateToken, requireAdmin, async (_req: AuthRequest, res: Response) => {
  await ensureTables();
  try {
    const logs = (await queryDb(`
      SELECT a.*, u.full_name, u.email
      FROM audit_logs a
      LEFT JOIN users u ON a.actor_id = u.id
      ORDER BY a.created_at DESC
      LIMIT 100
    `)).rows;
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString(), platform: 'Netlify Functions + Turso' });
});

export const handler = serverless(app);

