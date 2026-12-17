import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck, ShieldAlert, ShieldX, Shield, QrCode, Search, History, Bookmark,
  User, Settings as SettingsIcon, LogOut, Lock, Mail, Camera, Upload, CheckCircle2,
  AlertTriangle, XCircle, ExternalLink, Copy, Check, Trash2, ArrowRight, Menu, X,
  FileText, Download, BarChart3, Users, Activity, Eye, EyeOff, RefreshCw, Sparkles,
  LockKeyhole, Key, Database, Server, Smartphone, Globe, ArrowUpRight
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import jsQR from 'jsqr';

// API helper
async function apiCall(endpoint: string, method: string = 'GET', body?: any, token?: string) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(endpoint, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'An error occurred during the API request.');
  }
  return data;
}

export default function App() {
  // Auth state
  const [token, setToken] = useState<string | null>(localStorage.getItem('qr_shield_token'));
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authView, setAuthView] = useState<'login' | 'register'>('login');
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Form inputs for auth
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');

  // Navigation state
  const [currentTab, setCurrentTab] = useState<'landing' | 'dashboard' | 'scanner' | 'analyzer' | 'history' | 'saved' | 'admin' | 'settings'>('landing');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Scanner state
  const [scanMethod, setScanMethod] = useState<'upload' | 'camera' | 'paste'>('upload');
  const [pastedContent, setPastedContent] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<any>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Camera scanner state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  // Dashboard state
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [scanHistory, setScanHistory] = useState<any[]>([]);
  const [savedScans, setSavedScans] = useState<any[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('All');

  // Admin state
  const [adminData, setAdminData] = useState<any>(null);
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Toast notifications
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  function showToast(message: string, type: 'success' | 'error' | 'info' = 'success') {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }

  useEffect(() => {
    if (token) {
      localStorage.setItem('qr_shield_token', token);
      apiCall('/api/auth/me', 'GET', undefined, token)
        .then(data => {
          setCurrentUser(data.user);
          if (currentTab === 'landing') setCurrentTab('dashboard');
        })
        .catch(() => {
          logout();
        });
    } else {
      localStorage.removeItem('qr_shield_token');
      setCurrentUser(null);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    if (currentTab === 'dashboard') {
      fetchDashboardData();
    } else if (currentTab === 'history') {
      fetchHistory();
    } else if (currentTab === 'saved') {
      fetchSavedScans();
    } else if (currentTab === 'admin' && currentUser?.role === 'admin') {
      fetchAdminData();
    }
  }, [currentTab, token]);

  async function fetchDashboardData() {
    try {
      const data = await apiCall('/api/dashboard/overview', 'GET', undefined, token || undefined);
      setDashboardData(data);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  }

  async function fetchHistory() {
    try {
      const data = await apiCall(`/api/scans?search=${encodeURIComponent(historySearch)}&risk_level=${riskFilter}`, 'GET', undefined, token || undefined);
      setScanHistory(data.scans);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  }

  async function fetchSavedScans() {
    try {
      const data = await apiCall('/api/saved', 'GET', undefined, token || undefined);
      setSavedScans(data.saved);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  }

  async function fetchAdminData() {
    try {
      const [overview, users, logs] = await Promise.all([
        apiCall('/api/admin/overview', 'GET', undefined, token || undefined),
        apiCall('/api/admin/users', 'GET', undefined, token || undefined),
        apiCall('/api/admin/audit-logs', 'GET', undefined, token || undefined),
      ]);
      setAdminData(overview);
      setAdminUsers(users.users);
      setAuditLogs(logs.logs);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  }

  function logout() {
    setToken(null);
    setCurrentUser(null);
    setCurrentTab('landing');
    showToast('Logged out successfully', 'info');
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await apiCall('/api/auth/login', 'POST', { email, password });
      setToken(res.token);
      setCurrentUser(res.user);
      setShowAuthModal(false);
      setCurrentTab('dashboard');
      showToast(`Welcome back, ${res.user.full_name}!`);
    } catch (err: any) {
      setAuthError(err.message);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await apiCall('/api/auth/register', 'POST', { full_name: fullName, email, password });
      setToken(res.token);
      setCurrentUser(res.user);
      setShowAuthModal(false);
      setCurrentTab('dashboard');
      showToast('Account created successfully!');
    } catch (err: any) {
      setAuthError(err.message);
    }
  }

  async function performScan(contentToScan: string, inputType: string = 'url', filename?: string) {
    if (!token) {
      setShowAuthModal(true);
      showToast('Please sign in to run security scans.', 'info');
      return;
    }
    if (!contentToScan.trim()) {
      showToast('Please provide valid QR content or URL.', 'error');
      return;
    }

    setScanning(true);
    try {
      const data = await apiCall('/api/scans/analyze', 'POST', {
        content: contentToScan,
        input_type: inputType,
        filename: filename || 'manual_input.qr'
      }, token);

      setScanResult(data);
      setScanning(false);
      showToast('Security analysis completed successfully!');
    } catch (err: any) {
      setScanning(false);
      showToast(err.message, 'error');
    }
  }

  // Actual browser-side QR decoding using jsqr
  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setScanning(true);

    const reader = new FileReader();
    reader.onload = (evt) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = img.width;
        canvas.height = img.height;
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code) {
            setPreviewUrl(evt.target?.result as string);
            performScan(code.data, 'image', file.name);
          } else {
            setScanning(false);
            showToast('No QR code detected in image. Please upload a clear QR image.', 'error');
          }
        } else {
          setScanning(false);
          showToast('Failed to process image canvas context.', 'error');
        }
      };
      img.src = evt.target?.result as string;
    };
    reader.readAsDataURL(file);
  }

  function startCamera() {
    setCameraActive(true);
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' } })
      .then(stream => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
      })
      .catch(() => {
        showToast('Camera access denied or unavailable.', 'info');
      });
  }

  function stopCamera() {
    setCameraActive(false);
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(t => t.stop());
    }
  }

  function getRiskBadge(level: string) {
    switch (level?.toLowerCase()) {
      case 'critical':
      case 'high':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800"><ShieldX className="w-3.5 h-3.5 mr-1" />{level} Risk</span>;
      case 'moderate':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800"><ShieldAlert className="w-3.5 h-3.5 mr-1" />Moderate Risk</span>;
      default:
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-800"><ShieldCheck className="w-3.5 h-3.5 mr-1" />Low Risk</span>;
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#172033] font-sans flex flex-col selection:bg-blue-600 selection:text-white">
      {toast && (
        <div className="fixed top-5 right-5 z-50 animate-bounce duration-300">
          <div className={`px-4 py-3 rounded-xl shadow-lg border flex items-center space-x-2 text-sm font-medium ${
            toast.type === 'error' ? 'bg-red-50 border-red-200 text-red-800' :
            toast.type === 'info' ? 'bg-blue-50 border-blue-200 text-blue-800' :
            'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}>
            {toast.type === 'error' ? <XCircle className="w-5 h-5 text-red-600" /> :
             toast.type === 'info' ? <Shield className="w-5 h-5 text-blue-600" /> :
             <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setCurrentTab(token ? 'dashboard' : 'landing')}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-violet-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <span className="font-bold text-xl tracking-tight text-[#172033]">QR <span className="text-blue-600">Shield</span></span>
              <span className="hidden sm:inline-block ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">Netlify + Turso</span>
            </div>
          </div>

          <nav className="hidden md:flex items-center space-x-6 text-sm font-medium text-[#64748B]">
            {!token ? (
              <>
                <button onClick={() => setCurrentTab('landing')} className="hover:text-blue-600 transition-colors">Home</button>
                <a href="#features" className="hover:text-blue-600 transition-colors">Features</a>
              </>
            ) : (
              <>
                <button onClick={() => setCurrentTab('dashboard')} className={`flex items-center space-x-1.5 transition-colors ${currentTab === 'dashboard' ? 'text-blue-600 font-semibold' : 'hover:text-blue-600'}`}>
                  <BarChart3 className="w-4 h-4" /><span>Dashboard</span>
                </button>
                <button onClick={() => setCurrentTab('scanner')} className={`flex items-center space-x-1.5 transition-colors ${currentTab === 'scanner' ? 'text-blue-600 font-semibold' : 'hover:text-blue-600'}`}>
                  <QrCode className="w-4 h-4" /><span>QR Scanner</span>
                </button>
                <button onClick={() => setCurrentTab('analyzer')} className={`flex items-center space-x-1.5 transition-colors ${currentTab === 'analyzer' ? 'text-blue-600 font-semibold' : 'hover:text-blue-600'}`}>
                  <Search className="w-4 h-4" /><span>URL Analyzer</span>
                </button>
                <button onClick={() => setCurrentTab('history')} className={`flex items-center space-x-1.5 transition-colors ${currentTab === 'history' ? 'text-blue-600 font-semibold' : 'hover:text-blue-600'}`}>
                  <History className="w-4 h-4" /><span>Scan History</span>
                </button>
                <button onClick={() => setCurrentTab('saved')} className={`flex items-center space-x-1.5 transition-colors ${currentTab === 'saved' ? 'text-blue-600 font-semibold' : 'hover:text-blue-600'}`}>
                  <Bookmark className="w-4 h-4" /><span>Saved</span>
                </button>
                {currentUser?.role === 'admin' && (
                  <button onClick={() => setCurrentTab('admin')} className={`flex items-center space-x-1.5 transition-colors text-purple-700 font-medium ${currentTab === 'admin' ? 'bg-purple-50 px-2.5 py-1 rounded-lg' : 'hover:bg-purple-50 px-2.5 py-1 rounded-lg'}`}>
                    <Users className="w-4 h-4" /><span>Admin Panel</span>
                  </button>
                )}
              </>
            )}
          </nav>

          <div className="flex items-center space-x-3">
            {!token ? (
              <>
                <button onClick={() => { setAuthView('login'); setShowAuthModal(true); }} className="px-4 py-2 text-sm font-semibold text-[#172033] hover:text-blue-600">Sign In</button>
                <button onClick={() => { setAuthView('register'); setShowAuthModal(true); }} className="px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-sm">Get Started</button>
              </>
            ) : (
              <div className="flex items-center space-x-3">
                <button onClick={() => setCurrentTab('settings')} className="flex items-center space-x-2 p-1.5 rounded-xl hover:bg-slate-100 text-left">
                  <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-sm">{currentUser?.full_name?.[0] || 'U'}</div>
                </button>
                <button onClick={logout} className="p-2 text-[#64748B] hover:text-red-600 hover:bg-red-50 rounded-xl" title="Sign Out">
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {currentTab === 'landing' && !token && (
          <div className="space-y-20 pb-20">
            <section className="relative overflow-hidden pt-20 pb-24 bg-gradient-to-b from-blue-50/50 via-white to-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
                <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>Netlify Serverless + Turso Edge Database</span>
                </div>
                <h1 className="text-4xl sm:text-6xl font-extrabold text-[#172033] tracking-tight">
                  Scan Smart. <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-violet-600">Stay Protected.</span>
                </h1>
                <p className="text-lg text-[#64748B] max-w-2xl mx-auto">
                  Inspect QR codes with browser-side jsqr decoding, evaluate phishing indicators, and store reports securely in Turso.
                </p>
                <div className="pt-4 flex justify-center space-x-4">
                  <button onClick={() => { setAuthView('register'); setShowAuthModal(true); }} className="px-8 py-4 rounded-xl font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-lg">
                    Get Started Free
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {currentTab === 'dashboard' && token && dashboardData && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <h1 className="text-2xl font-bold text-[#172033]">Dashboard Overview</h1>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0]">
                <span className="text-sm font-medium text-[#64748B]">Total Scans</span>
                <div className="text-3xl font-extrabold text-[#172033] mt-2">{dashboardData.stats.totalScans}</div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0]">
                <span className="text-sm font-medium text-[#64748B]">Safe Scans</span>
                <div className="text-3xl font-extrabold text-emerald-600 mt-2">{dashboardData.stats.safeScans}</div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0]">
                <span className="text-sm font-medium text-[#64748B]">Moderate Risk</span>
                <div className="text-3xl font-extrabold text-amber-600 mt-2">{dashboardData.stats.moderateScans}</div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0]">
                <span className="text-sm font-medium text-[#64748B]">High Risk / Phishing</span>
                <div className="text-3xl font-extrabold text-red-600 mt-2">{dashboardData.stats.highScans}</div>
              </div>
            </div>
          </div>
        )}

        {currentTab === 'scanner' && token && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <h1 className="text-2xl font-bold text-[#172033]">QR Code Security Scanner</h1>
            {!scanResult ? (
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center max-w-2xl mx-auto space-y-6">
                <div className="border-2 border-dashed border-[#E2E8F0] rounded-2xl p-10 hover:border-blue-500 cursor-pointer relative bg-slate-50/50">
                  <input type="file" accept="image/*" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                  <Upload className="w-10 h-10 text-blue-600 mx-auto mb-3" />
                  <p className="font-bold text-[#172033]">Upload QR Image for Browser Decoding (jsqr)</p>
                  <p className="text-xs text-[#64748B] mt-1">Decodes client-side and runs serverless security analysis.</p>
                </div>
              </div>
            ) : (
              <div className="bg-white p-8 rounded-2xl border border-[#E2E8F0] space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">Assessment Report</h2>
                  {getRiskBadge(scanResult.scan.risk_level)}
                </div>
                <div className="bg-slate-50 p-4 rounded-xl font-mono text-xs break-all">{scanResult.scan.decoded_content}</div>
                <button onClick={() => setScanResult(null)} className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold">Scan Another QR</button>
              </div>
            )}
          </div>
        )}

        {currentTab === 'analyzer' && token && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <h1 className="text-2xl font-bold text-[#172033]">URL Analyzer</h1>
            <div className="bg-white p-8 rounded-2xl border border-[#E2E8F0] space-y-4">
              <input type="text" placeholder="https://example.com" id="urlInput" className="w-full px-4 py-3 border rounded-xl font-mono text-sm" />
              <button onClick={() => {
                const val = (document.getElementById('urlInput') as HTMLInputElement).value;
                performScan(val, 'url', 'url_analyzer');
              }} className="px-6 py-3 bg-blue-600 text-white font-semibold rounded-xl text-sm">Analyze URL</button>
            </div>
          </div>
        )}

        {currentTab === 'history' && token && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <h1 className="text-2xl font-bold text-[#172033]">Scan History</h1>
          </div>
        )}

        {currentTab === 'saved' && token && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <h1 className="text-2xl font-bold text-[#172033]">Saved Results</h1>
          </div>
        )}

        {currentTab === 'admin' && token && currentUser?.role === 'admin' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <h1 className="text-2xl font-bold text-[#172033]">Admin Panel</h1>
          </div>
        )}

        {currentTab === 'settings' && token && (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <h1 className="text-2xl font-bold text-[#172033]">Settings</h1>
            <button onClick={logout} className="px-4 py-2 bg-red-50 text-red-700 rounded-xl text-xs font-semibold">Sign Out</button>
          </div>
        )}
      </main>

      {/* Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#E2E8F0] p-8 space-y-6 relative">
            <button onClick={() => setShowAuthModal(false)} className="absolute top-6 right-6 text-slate-400 hover:text-[#172033]"><X className="w-5 h-5" /></button>
            <h2 className="text-2xl font-bold text-[#172033]">{authView === 'login' ? 'Sign In' : 'Register Account'}</h2>
            {authError && <div className="p-3 bg-red-50 text-red-800 text-xs rounded-xl">{authError}</div>}
            <form onSubmit={authView === 'login' ? handleLogin : handleRegister} className="space-y-4">
              {authView === 'register' && (
                <input type="text" required placeholder="Full Name" value={fullName} onChange={e => setFullName(e.target.value)} className="w-full px-4 py-3 border rounded-xl text-sm" />
              )}
              <input type="email" required placeholder="Email Address" value={email} onChange={e => setEmail(e.target.value)} className="w-full px-4 py-3 border rounded-xl text-sm" />
              <input type="password" required placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} className="w-full px-4 py-3 border rounded-xl text-sm" />
              <button type="submit" className="w-full py-3.5 bg-blue-600 text-white font-semibold rounded-xl text-sm">{authView === 'login' ? 'Sign In' : 'Create Account'}</button>
            </form>
            <button onClick={() => setAuthView(authView === 'login' ? 'register' : 'login')} className="text-xs text-blue-600 font-semibold">{authView === 'login' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
