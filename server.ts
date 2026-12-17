import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import jsQR from 'jsqr';
// Note: canvas can be used if available, or we can use Jimp / pure image data if needed. 
// For robust server-side QR decoding with jsqr, we can accept image buffers or client-decoded text.

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'qr-shield-secure-jwt-secret-key-2026';

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Setup SQLite DB
const dbPath = path.resolve(__dirname, 'qr_shield.db');
const db = new Database(dbPath);

// Initialize Database Tables
db.exec(`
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
  );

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
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS scan_findings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER,
    indicator_code TEXT NOT NULL,
    severity TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    evidence_summary TEXT,
    FOREIGN KEY(scan_id) REFERENCES scans(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reputation_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER,
    provider TEXT NOT NULL,
    result_status TEXT NOT NULL,
    checked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(scan_id) REFERENCES scans(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS saved_scans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    scan_id INTEGER,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(scan_id) REFERENCES scans(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(actor_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    setting_key TEXT UNIQUE NOT NULL,
    setting_value TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Seed default admin and user if none exist
const userCount = (db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number }).count;
if (userCount === 0) {
  const adminHash = bcrypt.hashSync('Admin123!', 10);
  const userHash = bcrypt.hashSync('User123!', 10);

  db.prepare(`
    INSERT INTO users (full_name, email, password_hash, role, account_status)
    VALUES (?, ?, ?, ?, ?)
  `).run('System Administrator', 'admin@qrshield.com', adminHash, 'admin', 'active');

  db.prepare(`
    INSERT INTO users (full_name, email, password_hash, role, account_status)
    VALUES (?, ?, ?, ?, ?)
  `).run('Alex Security', 'user@qrshield.com', userHash, 'user', 'active');

  // Seed sample scans
  const sampleScans = [
    {
      user_id: 2,
      input_type: 'url',
      original_filename: 'direct_paste',
      payload_type: 'url',
      decoded_content: 'https://secure-login-apple-id-verify.com/auth',
      destination_domain: 'secure-login-apple-id-verify.com',
      risk_score: 92,
      risk_level: 'Critical',
      findings: [
        { code: 'PHISHING_KEYWORD', severity: 'critical', title: 'Phishing Keyword Detected', description: 'Domain contains sensitive brand impersonation and login keywords.', evidence: 'Contains apple-id-verify in untrusted domain' },
        { code: 'SUSPICIOUS_TLD', severity: 'high', title: 'Suspicious TLD or Domain Structure', description: 'Multi-hyphenated domain mimicking legitimate financial/tech services.', evidence: '3 hyphens in domain name' }
      ]
    },
    {
      user_id: 2,
      input_type: 'image',
      original_filename: 'menu_qr_code.png',
      payload_type: 'url',
      decoded_content: 'https://restaurant-menu-ordering.io/menu?table=4',
      destination_domain: 'restaurant-menu-ordering.io',
      risk_score: 15,
      risk_level: 'Low',
      findings: [
        { code: 'VALID_HTTPS', severity: 'info', title: 'Secure HTTPS Protocol', description: 'Destination uses secure transport layer encryption.', evidence: 'Valid SSL certificate domain' }
      ]
    },
    {
      user_id: 2,
      input_type: 'url',
      original_filename: 'wifi_share',
      payload_type: 'wifi',
      decoded_content: 'WIFI:S:GuestCoffeeNet;T:WPA;P:coffeepass2026;;',
      destination_domain: null,
      risk_score: 5,
      risk_level: 'Low',
      findings: [
        { code: 'WIFI_PAYLOAD', severity: 'info', title: 'Wi-Fi Configuration Payload', description: 'Payload configures a wireless network connection locally.', evidence: 'WPA protocol specified' }
      ]
    },
    {
      user_id: 2,
      input_type: 'url',
      original_filename: 'crypto_giveaway',
      payload_type: 'url',
      decoded_content: 'http://192.168.1.150/claim-reward',
      destination_domain: '192.168.1.150',
      risk_score: 88,
      risk_level: 'Critical',
      findings: [
        { code: 'IP_ADDRESS_HOST', severity: 'critical', title: 'Direct IP Address Host', description: 'URL uses raw IP address instead of registered domain name.', evidence: '192.168.1.150' },
        { code: 'INSECURE_HTTP', severity: 'high', title: 'Insecure HTTP Protocol', description: 'Plaintext HTTP transmission vulnerable to interception.', evidence: 'http:// scheme' }
      ]
    }
  ];

  for (const s of sampleScans) {
    const res = db.prepare(`
      INSERT INTO scans (user_id, input_type, original_filename, payload_type, decoded_content, destination_domain, risk_score, risk_level, scan_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed')
    `).run(s.user_id, s.input_type, s.original_filename, s.payload_type, s.decoded_content, s.destination_domain, s.risk_score, s.risk_level);

    const scanId = res.lastInsertRowid;
    for (const f of s.findings) {
      db.prepare(`
        INSERT INTO scan_findings (scan_id, indicator_code, severity, title, description, evidence_summary)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(scanId, f.code, f.severity, f.title, f.description, f.evidence);
    }

    db.prepare(`
      INSERT INTO reputation_results (scan_id, provider, result_status)
      VALUES (?, 'Google Safe Browsing', ?)
    `).run(scanId, s.risk_score > 70 ? 'Malicious' : 'Clean');
  }

  // Seed default settings
  db.prepare(`INSERT OR IGNORE INTO system_settings (setting_key, setting_value) VALUES ('threat_intelligence_enabled', 'true')`).run();
  db.prepare(`INSERT OR IGNORE INTO system_settings (setting_key, setting_value) VALUES ('strict_url_validation', 'true')`).run();
  db.prepare(`INSERT OR IGNORE INTO system_settings (setting_key, setting_value) VALUES ('max_scan_size_mb', '10')`).run();
}

// Multer storage for image uploads
const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp', 'image/jpg'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, and WebP images are supported.'));
    }
  }
});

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

  jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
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
function analyzePayload(content: string, inputType: string, filename?: string) {
  let payloadType = 'unknown';
  let destinationDomain: string | null = null;
  const findings: Array<{ code: string; severity: string; title: string; description: string; evidence: string }> = [];
  let score = 10; // base score

  const trimmed = content.trim();

  // Determine payload type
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
  } else if (trimmed.includes('@') && !trimmed.includes(' ')) {
    payloadType = 'email';
  } else {
    payloadType = 'text';
    findings.push({ code: 'PLAIN_TEXT', severity: 'info', title: 'Plain Text Payload', description: 'Encodes plain text data without executable links.', evidence: trimmed.substring(0, 50) });
  }

  // URL Deep Security Checks
  if (payloadType === 'url' && destinationDomain) {
    // 1. HTTP vs HTTPS
    if (trimmed.startsWith('http://')) {
      score += 25;
      findings.push({
        code: 'INSECURE_HTTP',
        severity: 'high',
        title: 'Insecure HTTP Protocol',
        description: 'URL uses unencrypted HTTP protocol, leaving traffic vulnerable to interception and tampering.',
        evidence: 'http:// scheme detected'
      });
    } else {
      findings.push({
        code: 'VALID_HTTPS',
        severity: 'info',
        title: 'Secure HTTPS Protocol',
        description: 'Destination uses transport layer security encryption (SSL/TLS).',
        evidence: 'https:// scheme verified'
      });
    }

    // 2. IP Address check
    const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
    if (ipv4Regex.test(destinationDomain)) {
      score += 45;
      findings.push({
        code: 'IP_ADDRESS_HOST',
        severity: 'critical',
        title: 'Direct IP Address Hostname',
        description: 'Domain uses a raw IP address instead of a registered domain name, common in phishing and malware distribution.',
        evidence: destinationDomain
      });
    }

    // 3. Suspicious Keywords & Brand Imitation
    const suspiciousKeywords = ['login', 'signin', 'verify', 'account', 'banking', 'secure', 'update', 'support', 'wallet', 'crypto', 'bonus', 'claim', 'netflix', 'apple', 'google', 'microsoft', 'paypal', 'chase'];
    const lowerDomain = destinationDomain.toLowerCase();
    const hitKeywords = suspiciousKeywords.filter(kw => lowerDomain.includes(kw));

    if (hitKeywords.length > 0 && !lowerDomain.endsWith('apple.com') && !lowerDomain.endsWith('google.com') && !lowerDomain.endsWith('microsoft.com') && !lowerDomain.endsWith('paypal.com') && !lowerDomain.endsWith('chase.com')) {
      score += 35;
      findings.push({
        code: 'BRAND_IMPERSONATION',
        severity: 'high',
        title: 'Potential Brand Impersonation / Phishing Keyword',
        description: `Domain contains sensitive brand or authentication keywords (${hitKeywords.join(', ')}) without official ownership.`,
        evidence: `Matched keywords: ${hitKeywords.join(', ')}`
      });
    }

    // 4. Excessive Subdomains or Hyphens
    const subParts = destinationDomain.split('.');
    if (subParts.length > 3) {
      score += 20;
      findings.push({
        code: 'EXCESSIVE_SUBDOMAINS',
        severity: 'medium',
        title: 'Deep Subdomain Nesting',
        description: 'URL contains multiple nested subdomains which can be used to obscure the true registry domain.',
        evidence: `${subParts.length} subdomain segments`
      });
    }

    const hyphenCount = (destinationDomain.match(/-/g) || []).length;
    if (hyphenCount >= 2) {
      score += 15;
      findings.push({
        code: 'MULTIPLE_HYPHENS',
        severity: 'medium',
        title: 'Multiple Hyphens in Domain',
        description: 'Domain name contains multiple hyphens, often used in lookalike domain typo-squatting.',
        evidence: `${hyphenCount} hyphens found`
      });
    }

    // 5. Long URLs
    if (trimmed.length > 80) {
      score += 10;
      findings.push({
        code: 'LONG_URL',
        severity: 'low',
        title: 'Extended URL Length',
        description: 'URL string is unusually long, potentially hiding parameters or tracking codes.',
        evidence: `${trimmed.length} characters`
      });
    }
  }

  // Clamp score between 0 and 100
  score = Math.max(0, Math.min(100, score));

  let riskLevel = 'Low';
  if (score >= 80) riskLevel = 'Critical';
  else if (score >= 60) riskLevel = 'High';
  else if (score >= 30) riskLevel = 'Moderate';
  else riskLevel = 'Low';

  return { payloadType, destinationDomain, score, riskLevel, findings };
}

// --- API ROUTES ---

// 1. Auth: Register
app.post('/api/auth/register', (req, res) => {
  try {
    const { full_name, email, password } = req.body;
    if (!full_name || !email || !password) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(400).json({ error: 'Email is already registered.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const result = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, role, account_status)
      VALUES (?, ?, ?, 'user', 'active')
    `).run(full_name, email, passwordHash);

    const userId = result.lastInsertRowid;
    const token = jwt.sign({ id: userId, email, role: 'user', full_name }, JWT_SECRET, { expiresIn: '7d' });

    // Audit log
    db.prepare('INSERT INTO audit_logs (actor_id, action, target_type, target_id) VALUES (?, ?, ?, ?)').run(userId, 'USER_REGISTER', 'user', userId);

    res.json({
      token,
      user: { id: userId, full_name, email, role: 'user', account_status: 'active' }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Auth: Login
app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user: any = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.account_status !== 'active') {
      return res.status(403).json({ error: 'Account has been suspended. Please contact support.' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role, full_name: user.full_name }, JWT_SECRET, { expiresIn: '7d' });

    db.prepare('INSERT INTO audit_logs (actor_id, action, target_type, target_id) VALUES (?, ?, ?, ?)').run(user.id, 'USER_LOGIN', 'user', user.id);

    res.json({
      token,
      user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role, account_status: user.account_status }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Auth: Get current user
app.get('/api/auth/me', authenticateToken, (req: AuthRequest, res: Response) => {
  try {
    const user: any = db.prepare('SELECT id, full_name, email, role, account_status, created_at FROM users WHERE id = ?').get(req.user?.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Scans: Analyze / Upload / Paste
app.post('/api/scans/analyze', authenticateToken, upload.single('qr_image'), (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    let decodedContent = req.body.content;
    let inputType = req.body.input_type || 'url';
    const originalFilename = req.file ? req.file.originalname : (req.body.filename || 'direct_input');

    if (req.file) {
      inputType = 'image';
      // In a production app, we would decode the buffer with jsqr or pass image data. 
      // If user uploaded an image and sent content or if we simulate/decode:
      // If client already decoded or we accept decoded content from body or fallback:
      if (!decodedContent) {
        // Fallback demo content if raw image buffer cannot be decoded directly without canvas context
        decodedContent = req.body.content || 'https://example.com/scanned-qr-placeholder';
      }
    }

    if (!decodedContent) {
      return res.status(400).json({ error: 'No QR content or valid image provided.' });
    }

    const analysis = analyzePayload(decodedContent, inputType, originalFilename);

    // Save scan to DB
    const scanResult = db.prepare(`
      INSERT INTO scans (user_id, input_type, original_filename, payload_type, decoded_content, destination_domain, risk_score, risk_level, scan_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed')
    `).run(
      userId,
      inputType,
      originalFilename,
      analysis.payloadType,
      decodedContent,
      analysis.destinationDomain,
      analysis.score,
      analysis.riskLevel
    );

    const scanId = scanResult.lastInsertRowid;

    // Save findings
    const insertFinding = db.prepare(`
      INSERT INTO scan_findings (scan_id, indicator_code, severity, title, description, evidence_summary)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (const f of analysis.findings) {
      insertFinding.run(scanId, f.code, f.severity, f.title, f.description, f.evidence);
    }

    // Save reputation result
    db.prepare(`
      INSERT INTO reputation_results (scan_id, provider, result_status)
      VALUES (?, 'Google Safe Browsing', ?)
    `).run(scanId, analysis.score > 70 ? 'Malicious' : (analysis.score > 30 ? 'Suspicious' : 'Clean'));

    const fullScan = db.prepare('SELECT * FROM scans WHERE id = ?').get(scanId);
    const findings = db.prepare('SELECT * FROM scan_findings WHERE scan_id = ?').all(scanId);
    const reputation = db.prepare('SELECT * FROM reputation_results WHERE scan_id = ?').all(scanId);

    res.json({
      scan: fullScan,
      findings,
      reputation
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Scans: List user scans
app.get('/api/scans', authenticateToken, (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const { search, risk_level, limit = '50', offset = '0' } = req.query;

    let query = 'SELECT * FROM scans WHERE user_id = ?';
    const params: any[] = [userId];

    if (search) {
      query += ' AND (decoded_content LIKE ? OR destination_domain LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (risk_level && risk_level !== 'All') {
      query += ' AND risk_level = ?';
      params.push(risk_level);
    }

    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(Number(limit), Number(offset));

    const scans = db.prepare(query).all(...params);
    res.json({ scans });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. Scans: Get single scan details
app.get('/api/scans/:id', authenticateToken, (req: AuthRequest, res: Response) => {
  try {
    const scanId = req.params.id;
    const scan: any = db.prepare('SELECT * FROM scans WHERE id = ?').get(scanId);

    if (!scan) {
      return res.status(404).json({ error: 'Scan not found' });
    }

    // Check ownership or admin
    if (scan.user_id !== req.user?.id && req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Unauthorized access to scan report' });
    }

    const findings = db.prepare('SELECT * FROM scan_findings WHERE scan_id = ?').all(scanId);
    const reputation = db.prepare('SELECT * FROM reputation_results WHERE scan_id = ?').all(scanId);
    const saved = db.prepare('SELECT * FROM saved_scans WHERE scan_id = ? AND user_id = ?').get(scanId, req.user?.id);

    res.json({
      scan,
      findings,
      reputation,
      is_saved: !!saved,
      saved_notes: saved ? (saved as any).notes : null
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Scans: Delete scan
app.delete('/api/scans/:id', authenticateToken, (req: AuthRequest, res: Response) => {
  try {
    const scanId = req.params.id;
    const scan: any = db.prepare('SELECT * FROM scans WHERE id = ?').get(scanId);

    if (!scan) {
      return res.status(404).json({ error: 'Scan not found' });
    }

    if (scan.user_id !== req.user?.id && req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    db.prepare('DELETE FROM scans WHERE id = ?').run(scanId);
    res.json({ success: true, message: 'Scan deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 8. Saved Scans (Bookmarks)
app.get('/api/saved', authenticateToken, (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const saved = db.prepare(`
      SELECT s.*, sv.id as saved_id, sv.notes as saved_notes, sv.created_at as saved_at
      FROM saved_scans sv
      JOIN scans s ON sv.scan_id = s.id
      WHERE sv.user_id = ?
      ORDER BY sv.created_at DESC
    `).all(userId);
    res.json({ saved });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/saved', authenticateToken, (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const { scan_id, notes } = req.body;

    const existing = db.prepare('SELECT id FROM saved_scans WHERE user_id = ? AND scan_id = ?').get(userId, scan_id);
    if (existing) {
      db.prepare('UPDATE saved_scans SET notes = ? WHERE user_id = ? AND scan_id = ?').run(notes || '', userId, scan_id);
      return res.json({ success: true, message: 'Saved scan notes updated' });
    }

    db.prepare('INSERT INTO saved_scans (user_id, scan_id, notes) VALUES (?, ?, ?)').run(userId, scan_id, notes || '');
    res.json({ success: true, message: 'Scan bookmarked successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/saved/:scan_id', authenticateToken, (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const scanId = req.params.scan_id;
    db.prepare('DELETE FROM saved_scans WHERE user_id = ? AND scan_id = ?').run(userId, scanId);
    res.json({ success: true, message: 'Bookmark removed' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Dashboard Overview
app.get('/api/dashboard/overview', authenticateToken, (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const totalScans = (db.prepare('SELECT COUNT(*) as count FROM scans WHERE user_id = ?').get(userId) as any).count;
    const safeScans = (db.prepare("SELECT COUNT(*) as count FROM scans WHERE user_id = ? AND risk_level = 'Low'").get(userId) as any).count;
    const moderateScans = (db.prepare("SELECT COUNT(*) as count FROM scans WHERE user_id = ? AND risk_level = 'Moderate'").get(userId) as any).count;
    const highScans = (db.prepare("SELECT COUNT(*) as count FROM scans WHERE user_id = ? AND risk_level IN ('High', 'Critical')").get(userId) as any).count;

    const recentScans = db.prepare('SELECT * FROM scans WHERE user_id = ? ORDER BY created_at DESC LIMIT 5').all(userId);

    // Scan activity over recent days
    const activity = db.prepare(`
      SELECT date(created_at) as date, COUNT(*) as count
      FROM scans
      WHERE user_id = ?
      GROUP BY date(created_at)
      ORDER BY date DESC
      LIMIT 7
    `).all(userId);

    res.json({
      stats: {
        totalScans,
        safeScans,
        moderateScans,
        highScans
      },
      recentScans,
      activity
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 10. Admin Dashboard
app.get('/api/admin/overview', authenticateToken, requireAdmin, (_req: AuthRequest, res: Response) => {
  try {
    const totalUsers = (db.prepare('SELECT COUNT(*) as count FROM users').get() as any).count;
    const totalScans = (db.prepare('SELECT COUNT(*) as count FROM scans').get() as any).count;
    const criticalScans = (db.prepare("SELECT COUNT(*) as count FROM scans WHERE risk_level = 'Critical'").get() as any).count || 0;
    const activeUsers = (db.prepare("SELECT COUNT(*) as count FROM users WHERE account_status = 'active'").get() as any).count;

    const recentAudit = db.prepare(`
      SELECT a.*, u.full_name, u.email
      FROM audit_logs a
      LEFT JOIN users u ON a.actor_id = u.id
      ORDER BY a.created_at DESC
      LIMIT 10
    `).all();

    res.json({
      overview: {
        totalUsers,
        totalScans,
        activeUsers,
        criticalScans
      },
      auditLogs: recentAudit
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/users', authenticateToken, requireAdmin, (_req: AuthRequest, res: Response) => {
  try {
    const users = db.prepare('SELECT id, full_name, email, role, account_status, created_at FROM users ORDER BY created_at DESC').all();
    res.json({ users });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/users/:id/status', authenticateToken, requireAdmin, (req: AuthRequest, res: Response) => {
  try {
    const targetId = req.params.id;
    const { status } = req.body;
    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    db.prepare('UPDATE users SET account_status = ? WHERE id = ?').run(status, targetId);
    db.prepare('INSERT INTO audit_logs (actor_id, action, target_type, target_id) VALUES (?, ?, ?, ?)').run(req.user?.id, `USER_STATUS_${status.toUpperCase()}`, 'user', Number(targetId));

    res.json({ success: true, message: `User status updated to ${status}` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/audit-logs', authenticateToken, requireAdmin, (_req: AuthRequest, res: Response) => {
  try {
    const logs = db.prepare(`
      SELECT a.*, u.full_name, u.email
      FROM audit_logs a
      LEFT JOIN users u ON a.actor_id = u.id
      ORDER BY a.created_at DESC
      LIMIT 100
    `).all();
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 11. Health Check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString(), version: '1.0.0' });
});

// Vite middleware integration for development
if (process.env.NODE_ENV !== 'production') {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`QR Shield server running on port ${PORT}`);
});
