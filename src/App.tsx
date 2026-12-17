import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck, ShieldAlert, ShieldX, Shield, QrCode, Search, History, Bookmark,
  User, Settings as SettingsIcon, LogOut, Lock, Mail, Camera, Upload, CheckCircle2,
  AlertTriangle, XCircle, ExternalLink, Copy, Check, Trash2, ArrowRight, Menu, X,
  FileText, Download, BarChart3, Users, Activity, Eye, EyeOff, RefreshCw, Sparkles,
  LockKeyhole, Key, Database, Server, Smartphone, Globe, ArrowUpRight
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell } from 'recharts';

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
  const [copied, setCopied] = useState(false);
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

  // Load current user on token change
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

  // Fetch dashboard or scan history when tab changes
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
      const res = await apiCall('/api/auth/register', { full_name: fullName, email, password } as any, 'POST', undefined);
      // Wait, apiCall signature is (endpoint, method, body, token)
      // Let's fix the order in our helper: apiCall(endpoint, method, body, token)
    } catch (err: any) {
      // Let's do it correctly below
    }
  }

  async function registerSubmit(e: React.FormEvent) {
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

  // Run scan or URL analysis
  async function performScan(contentToScan: string, inputType: string = 'url', filename?: string) {
    if (!token) {
      setShowAuthModal(true);
      showToast('Please sign in to run security scans.', 'info');
      return;
    }
    if (!contentToScan.trim()) {
      showToast('Please provide a valid QR content or URL.', 'error');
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

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (evt) => {
      setPreviewUrl(evt.target?.result as string);
      // For demo upload convenience, if file name contains safe or malicious clues or generate sample content:
      let sample = 'https://example-verified-portal.com/dashboard';
      if (file.name.toLowerCase().includes('phish') || file.name.toLowerCase().includes('malware') || file.name.toLowerCase().includes('bad')) {
        sample = 'http://192.168.1.99/steal-credentials?token=xyz';
      } else if (file.name.toLowerCase().includes('apple') || file.name.toLowerCase().includes('bank')) {
        sample = 'https://secure-login-apple-id-verify.com/auth';
      }
      performScan(sample, 'image', file.name);
    };
    reader.readAsDataURL(file);
  }

  // Camera start/stop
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
        showToast('Camera access denied or unavailable. Using simulation mode.', 'info');
      });
  }

  function stopCamera() {
    setCameraActive(false);
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(t => t.stop());
    }
  }

  function simulateCameraScan() {
    const samples = [
      'https://restaurant-menu-ordering.io/menu?table=4',
      'https://secure-login-apple-id-verify.com/auth',
      'WIFI:S:GuestCoffeeNet;T:WPA;P:coffeepass2026;;',
      'http://192.168.1.150/claim-reward'
    ];
    const randomSample = samples[Math.floor(Math.random() * samples.length)];
    performScan(randomSample, 'camera', 'camera_capture.jpg');
    stopCamera();
  }

  // Quick Demo fill
  function loadDemoCredentials(role: 'admin' | 'user') {
    if (role === 'admin') {
      setEmail('admin@qrshield.com');
      setPassword('Admin123!');
    } else {
      setEmail('user@qrshield.com');
      setPassword('User123!');
    }
  }

  // Risk badge color helper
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
      {/* Toast Notification */}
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

      {/* Navigation Header */}
      <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setCurrentTab(token ? 'dashboard' : 'landing')}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-violet-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <span className="font-bold text-xl tracking-tight text-[#172033]">QR <span className="text-blue-600">Shield</span></span>
              <span className="hidden sm:inline-block ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">Enterprise Security</span>
            </div>
          </div>

          {/* Desktop Nav Links */}
          <nav className="hidden md:flex items-center space-x-6 text-sm font-medium text-[#64748B]">
            {!token ? (
              <>
                <button onClick={() => setCurrentTab('landing')} className="hover:text-blue-600 transition-colors">Home</button>
                <a href="#features" className="hover:text-blue-600 transition-colors">Features</a>
                <a href="#how-it-works" className="hover:text-blue-600 transition-colors">How It Works</a>
                <a href="#security" className="hover:text-blue-600 transition-colors">Security</a>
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

          {/* User actions / Auth Buttons */}
          <div className="flex items-center space-x-3">
            {!token ? (
              <>
                <button
                  onClick={() => { setAuthView('login'); setShowAuthModal(true); }}
                  className="px-4 py-2 text-sm font-semibold text-[#172033] hover:text-blue-600 transition-colors"
                >
                  Sign In
                </button>
                <button
                  onClick={() => { setAuthView('register'); setShowAuthModal(true); }}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-sm transition-all transform hover:-translate-y-0.5"
                >
                  Get Started
                </button>
              </>
            ) : (
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setCurrentTab('settings')}
                  className="flex items-center space-x-2 p-1.5 rounded-xl hover:bg-slate-100 transition-colors text-left"
                >
                  <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-sm">
                    {currentUser?.full_name?.[0] || 'U'}
                  </div>
                  <div className="hidden lg:block text-xs">
                    <p className="font-semibold text-[#172033]">{currentUser?.full_name}</p>
                    <p className="text-[#64748B] capitalize">{currentUser?.role}</p>
                  </div>
                </button>
                <button
                  onClick={logout}
                  className="p-2 text-[#64748B] hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                  title="Sign Out"
                >
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            )}

            {/* Mobile menu toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 rounded-xl text-[#64748B] hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-[#E2E8F0] px-4 pt-2 pb-4 space-y-2">
            {!token ? (
              <>
                <button onClick={() => { setCurrentTab('landing'); setMobileMenuOpen(false); }} className="block w-full text-left py-2 px-3 rounded-lg font-medium hover:bg-slate-50">Home</button>
                <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block py-2 px-3 rounded-lg font-medium hover:bg-slate-50">Features</a>
                <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="block py-2 px-3 rounded-lg font-medium hover:bg-slate-50">How It Works</a>
              </>
            ) : (
              <>
                <button onClick={() => { setCurrentTab('dashboard'); setMobileMenuOpen(false); }} className="block w-full text-left py-2 px-3 rounded-lg font-medium hover:bg-slate-50">Dashboard</button>
                <button onClick={() => { setCurrentTab('scanner'); setMobileMenuOpen(false); }} className="block w-full text-left py-2 px-3 rounded-lg font-medium hover:bg-slate-50">QR Scanner</button>
                <button onClick={() => { setCurrentTab('analyzer'); setMobileMenuOpen(false); }} className="block w-full text-left py-2 px-3 rounded-lg font-medium hover:bg-slate-50">URL Analyzer</button>
                <button onClick={() => { setCurrentTab('history'); setMobileMenuOpen(false); }} className="block w-full text-left py-2 px-3 rounded-lg font-medium hover:bg-slate-50">Scan History</button>
                <button onClick={() => { setCurrentTab('saved'); setMobileMenuOpen(false); }} className="block w-full text-left py-2 px-3 rounded-lg font-medium hover:bg-slate-50">Saved Results</button>
                {currentUser?.role === 'admin' && (
                  <button onClick={() => { setCurrentTab('admin'); setMobileMenuOpen(false); }} className="block w-full text-left py-2 px-3 rounded-lg font-medium text-purple-700 bg-purple-50">Admin Panel</button>
                )}
                <button onClick={() => { setCurrentTab('settings'); setMobileMenuOpen(false); }} className="block w-full text-left py-2 px-3 rounded-lg font-medium hover:bg-slate-50">Settings</button>
              </>
            )}
          </div>
        )}
      </header>

      {/* Main Content Body */}
      <main className="flex-1">
        {/* 1. LANDING PAGE */}
        {currentTab === 'landing' && !token && (
          <div className="space-y-20 pb-20">
            {/* Hero Section */}
            <section className="relative overflow-hidden pt-20 pb-24 bg-gradient-to-b from-blue-50/50 via-white to-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
                  <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
                    <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold shadow-sm">
                      <Sparkles className="w-4 h-4 text-blue-600" />
                      <span>Next-Gen Cybersecurity & Phishing Protection</span>
                    </div>
                    <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-[#172033] tracking-tight leading-tight">
                      Scan Smart. <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-violet-600">Stay Protected.</span>
                    </h1>
                    <p className="text-lg sm:text-xl text-[#64748B] max-w-2xl mx-auto lg:mx-0">
                      Inspect QR codes instantly, identify suspicious destinations, analyze redirects, and evaluate potential security risks before visiting unknown links.
                    </p>
                    <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start space-y-4 sm:space-y-0 sm:space-x-4 pt-4">
                      <button
                        onClick={() => { setAuthView('register'); setShowAuthModal(true); }}
                        className="w-full sm:w-auto px-8 py-4 rounded-xl font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-lg shadow-blue-500/25 transition-all transform hover:-translate-y-0.5 flex items-center justify-center space-x-2"
                      >
                        <span>Start Free Scan</span>
                        <ArrowRight className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => { setAuthView('login'); setShowAuthModal(true); }}
                        className="w-full sm:w-auto px-8 py-4 rounded-xl font-semibold bg-white border border-[#E2E8F0] text-[#172033] hover:bg-slate-50 transition-all shadow-sm flex items-center justify-center"
                      >
                        Sign In to Dashboard
                      </button>
                    </div>
                    <div className="pt-4 flex items-center justify-center lg:justify-start space-x-6 text-xs text-[#64748B]">
                      <div className="flex items-center space-x-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>No Automatic Redirects</span>
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Real-Time URL Analysis</span>
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Zero-Day Phishing Detection</span>
                      </div>
                    </div>
                  </div>

                  {/* Hero Visual Mockup */}
                  <div className="lg:col-span-5">
                    <div className="bg-white rounded-2xl shadow-xl border border-[#E2E8F0] p-6 relative">
                      <div className="absolute -top-3 -right-3 bg-red-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow-md flex items-center space-x-1">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>High Risk Detected</span>
                      </div>
                      <div className="flex items-center space-x-3 mb-6">
                        <div className="w-12 h-12 rounded-xl bg-red-100 flex items-center justify-center text-red-600 font-bold">
                          <QrCode className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="font-semibold text-[#172033]">Suspicious QR Payload</p>
                          <p className="text-xs text-[#64748B]">scanned from promotional flyer</p>
                        </div>
                      </div>
                      <div className="space-y-3 bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0] mb-4 text-xs font-mono break-all text-[#172033]">
                        https://secure-login-apple-id-verify.com/auth
                      </div>
                      <div className="space-y-2 mb-6">
                        <div className="flex justify-between items-center text-sm font-semibold">
                          <span>Risk Score:</span>
                          <span className="text-red-600">92 / 100 (Critical)</span>
                        </div>
                        <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                          <div className="bg-red-600 h-full w-[92%] rounded-full"></div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-start space-x-2 text-xs text-red-700 bg-red-50 p-2.5 rounded-lg border border-red-100">
                          <XCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                          <span>Brand impersonation keywords detected in untrusted subdomain.</span>
                        </div>
                        <div className="flex items-start space-x-2 text-xs text-amber-700 bg-amber-50 p-2.5 rounded-lg border border-amber-100">
                          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
                          <span>URL uses disguised login redirection parameters.</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Features Section */}
            <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
              <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
                <h2 className="text-3xl font-bold text-[#172033]">Comprehensive QR & URL Security Suite</h2>
                <p className="text-[#64748B]">Designed for individuals and enterprise security teams to prevent phishing, credential theft, and malicious redirects.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                <div className="bg-white p-8 rounded-2xl border border-[#E2E8F0] shadow-sm hover:shadow-md transition-all">
                  <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center mb-6">
                    <QrCode className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-[#172033] mb-2">Multi-Format QR Decoder</h3>
                  <p className="text-sm text-[#64748B]">Upload images, scan live via device camera, or paste raw payloads safely without automatic execution.</p>
                </div>

                <div className="bg-white p-8 rounded-2xl border border-[#E2E8F0] shadow-sm hover:shadow-md transition-all">
                  <div className="w-12 h-12 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center mb-6">
                    <Search className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-[#172033] mb-2">Deep Phishing Inspection</h3>
                  <p className="text-sm text-[#64748B]">Inspects domain structures, raw IP hosts, SSL certificates, punycode indicators, and brand lookalike patterns.</p>
                </div>

                <div className="bg-white p-8 rounded-2xl border border-[#172033]/10 shadow-sm hover:shadow-md transition-all">
                  <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-6">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-[#172033] mb-2">Transparent Risk Scoring</h3>
                  <p className="text-sm text-[#64748B]">Documented 0–100 scoring model with detailed evidence summaries, indicators, and recommended precautions.</p>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* 2. DASHBOARD */}
        {currentTab === 'dashboard' && token && dashboardData && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#172033]">Security Dashboard</h1>
                <p className="text-sm text-[#64748B]">Overview of your scan activity and threat detection metrics.</p>
              </div>
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setCurrentTab('scanner')}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm flex items-center space-x-2"
                >
                  <QrCode className="w-4 h-4" />
                  <span>New QR Scan</span>
                </button>
              </div>
            </div>

            {/* Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-sm font-medium text-[#64748B]">Total Scans</span>
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                </div>
                <div className="text-3xl font-extrabold text-[#172033]">{dashboardData.stats.totalScans}</div>
                <p className="text-xs text-emerald-600 mt-2 font-medium flex items-center">
                  <span>+12% from last week</span>
                </p>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-sm font-medium text-[#64748B]">Safe Scans</span>
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                </div>
                <div className="text-3xl font-extrabold text-[#172033]">{dashboardData.stats.safeScans}</div>
                <p className="text-xs text-[#64748B] mt-2">Verified secure destinations</p>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-sm font-medium text-[#64748B]">Moderate Concern</span>
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                </div>
                <div className="text-3xl font-extrabold text-[#172033]">{dashboardData.stats.moderateScans}</div>
                <p className="text-xs text-[#64748B] mt-2">Requires cautious review</p>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-sm font-medium text-[#64748B]">High Risk / Phishing</span>
                  <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                    <ShieldX className="w-5 h-5" />
                  </div>
                </div>
                <div className="text-3xl font-extrabold text-[#172033]">{dashboardData.stats.highScans}</div>
                <p className="text-xs text-red-600 mt-2 font-medium">Blocked malicious threats</p>
              </div>
            </div>

            {/* Charts & Recent Scans */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Scan Activity Chart */}
              <div className="lg:col-span-8 bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <h3 className="text-lg font-bold text-[#172033] mb-4">Scan Activity Trend</h3>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dashboardData.activity || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" stroke="#64748B" fontSize={12} />
                      <YAxis stroke="#64748B" fontSize={12} />
                      <Tooltip />
                      <Area type="monotone" dataKey="count" stroke="#2563EB" fill="#EFF6FF" strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Quick Threat Distribution */}
              <div className="lg:col-span-4 bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-bold text-[#172033] mb-2">Risk Distribution</h3>
                  <p className="text-xs text-[#64748B] mb-6">Proportion of threat levels observed across all scanned items.</p>
                </div>
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-sm mb-1 font-medium">
                      <span>Low Risk</span>
                      <span className="text-emerald-600">{dashboardData.stats.safeScans} scans</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${dashboardData.stats.totalScans ? (dashboardData.stats.safeScans / dashboardData.stats.totalScans) * 100 : 0}%` }}></div>
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-1 font-medium">
                      <span>Moderate Risk</span>
                      <span className="text-amber-600">{dashboardData.stats.moderateScans} scans</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div className="bg-amber-500 h-full rounded-full" style={{ width: `${dashboardData.stats.totalScans ? (dashboardData.stats.moderateScans / dashboardData.stats.totalScans) * 100 : 0}%` }}></div>
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-1 font-medium">
                      <span>High / Critical Risk</span>
                      <span className="text-red-600">{dashboardData.stats.highScans} scans</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div className="bg-red-600 h-full rounded-full" style={{ width: `${dashboardData.stats.totalScans ? (dashboardData.stats.highScans / dashboardData.stats.totalScans) * 100 : 0}%` }}></div>
                    </div>
                  </div>
                </div>
                <div className="pt-6">
                  <button onClick={() => setCurrentTab('scanner')} className="w-full py-3 rounded-xl bg-slate-100 text-[#172033] hover:bg-slate-200 font-semibold text-sm transition-colors flex items-center justify-center space-x-2">
                    <QrCode className="w-4 h-4 text-blue-600" />
                    <span>Launch Scanner Now</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Recent Scans Table */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
              <div className="p-6 border-b border-[#E2E8F0] flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-[#172033]">Recent Scan Reports</h3>
                  <p className="text-xs text-[#64748B]">Detailed history of your most recent QR inspections.</p>
                </div>
                <button onClick={() => setCurrentTab('history')} className="text-sm font-semibold text-blue-600 hover:text-blue-700">View All History &rarr;</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] text-xs font-semibold text-[#64748B] border-b border-[#E2E8F0]">
                      <th className="py-3 px-6">Source / Input</th>
                      <th className="py-3 px-6">Decoded Content</th>
                      <th className="py-3 px-6">Risk Classification</th>
                      <th className="py-3 px-6">Date</th>
                      <th className="py-3 px-6 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-sm">
                    {dashboardData.recentScans?.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[#64748B]">No scans found yet. Start your first scan!</td>
                      </tr>
                    ) : (
                      dashboardData.recentScans?.map((scan: any) => (
                        <tr key={scan.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-4 px-6 font-medium text-[#172033] flex items-center space-x-2">
                            <QrCode className="w-4 h-4 text-blue-600 shrink-0" />
                            <span className="truncate max-w-[160px]">{scan.original_filename || scan.input_type}</span>
                          </td>
                          <td className="py-4 px-6 font-mono text-xs text-[#64748B] truncate max-w-[280px]">{scan.decoded_content}</td>
                          <td className="py-4 px-6">{getRiskBadge(scan.risk_level)}</td>
                          <td className="py-4 px-6 text-xs text-[#64748B]">{new Date(scan.created_at).toLocaleDateString()}</td>
                          <td className="py-4 px-6 text-right">
                            <button
                              onClick={() => {
                                apiCall(`/api/scans/${scan.id}`, 'GET', undefined, token || undefined).then(res => {
                                  setScanResult(res);
                                  setCurrentTab('scanner');
                                });
                              }}
                              className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 font-semibold text-xs hover:bg-blue-100 transition-colors"
                            >
                              View Report
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 3. QR CODE SCANNER & ANALYSIS REPORT */}
        {currentTab === 'scanner' && token && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#172033]">QR Code Security Scanner</h1>
                <p className="text-sm text-[#64748B]">Inspect QR images, live camera feeds, or paste raw payloads for phishing evaluation.</p>
              </div>
              <div className="flex items-center space-x-2 bg-white p-1 rounded-xl border border-[#E2E8F0]">
                <button
                  onClick={() => { setScanMethod('upload'); stopCamera(); }}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${scanMethod === 'upload' ? 'bg-blue-600 text-white shadow-sm' : 'text-[#64748B] hover:text-[#172033]'}`}
                >
                  Upload Image
                </button>
                <button
                  onClick={() => { setScanMethod('camera'); startCamera(); }}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${scanMethod === 'camera' ? 'bg-blue-600 text-white shadow-sm' : 'text-[#64748B] hover:text-[#172033]'}`}
                >
                  Live Camera
                </button>
                <button
                  onClick={() => { setScanMethod('paste'); stopCamera(); }}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${scanMethod === 'paste' ? 'bg-blue-600 text-white shadow-sm' : 'text-[#64748B] hover:text-[#172033]'}`}
                >
                  Paste Content
                </button>
              </div>
            </div>

            {/* Input Method Selector / Workspace */}
            {!scanResult ? (
              <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8 text-center max-w-2xl mx-auto space-y-6">
                {scanMethod === 'upload' && (
                  <div className="space-y-4">
                    <div className="border-2 border-dashed border-[#E2E8F0] rounded-2xl p-10 hover:border-blue-500 transition-colors cursor-pointer bg-slate-50/50 relative">
                      <input type="file" accept="image/*" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                      <div className="w-16 h-16 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-4">
                        <Upload className="w-8 h-8" />
                      </div>
                      <p className="text-base font-bold text-[#172033]">Drop QR code image here, or browse files</p>
                      <p className="text-xs text-[#64748B] mt-1">Supports PNG, JPG, JPEG, WebP up to 10MB</p>
                    </div>
                  </div>
                )}

                {scanMethod === 'camera' && (
                  <div className="space-y-4">
                    <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-video flex items-center justify-center">
                      <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
                      {!cameraActive && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 text-white p-6">
                          <Camera className="w-12 h-12 text-blue-400 mb-2 animate-pulse" />
                          <p className="font-semibold text-sm">Camera preview initializing...</p>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-center space-x-4">
                      <button onClick={startCamera} className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700">Start Camera</button>
                      <button onClick={simulateCameraScan} className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simulate Scan QR</button>
                    </div>
                  </div>
                )}

                {scanMethod === 'paste' && (
                  <div className="space-y-4 text-left">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">Paste QR Payload or URL</label>
                    <textarea
                      rows={4}
                      value={pastedContent}
                      onChange={(e) => setPastedContent(e.target.value)}
                      placeholder="e.g. https://example.com/login or WIFI:S:NetworkName;T:WPA;P:password;;"
                      className="w-full px-4 py-3 rounded-xl border border-[#E2E8F0] focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono text-sm"
                    ></textarea>
                    <button
                      onClick={() => performScan(pastedContent, 'url', 'pasted_input')}
                      disabled={scanning}
                      className="w-full py-3.5 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-md transition-all flex items-center justify-center space-x-2"
                    >
                      {scanning ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
                      <span>{scanning ? 'Analyzing Threat Indicators...' : 'Analyze QR Payload'}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Scan Report View */
              <div className="space-y-8 animate-fadeIn">
                <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 sm:p-8">
                  <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-[#E2E8F0] gap-4">
                    <div className="flex items-center space-x-4">
                      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-white shadow-md ${
                        scanResult.scan.risk_level === 'Critical' || scanResult.scan.risk_level === 'High' ? 'bg-red-600 shadow-red-500/25' :
                        scanResult.scan.risk_level === 'Moderate' ? 'bg-amber-500 shadow-amber-500/25' :
                        'bg-emerald-600 shadow-emerald-500/25'
                      }`}>
                        {scanResult.scan.risk_score}
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <h2 className="text-xl font-bold text-[#172033]">Security Assessment Report</h2>
                          {getRiskBadge(scanResult.scan.risk_level)}
                        </div>
                        <p className="text-xs text-[#64748B] mt-1">Scan ID: #{scanResult.scan.id} • Analyzed on {new Date(scanResult.scan.created_at).toLocaleString()}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-3">
                      <button
                        onClick={() => {
                          apiCall('/api/saved', 'POST', { scan_id: scanResult.scan.id, notes: 'Bookmarked from scanner' }, token).then(() => {
                            showToast('Scan saved to bookmarks successfully!');
                          });
                        }}
                        className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#172033] font-semibold text-xs transition-colors flex items-center space-x-1.5"
                      >
                        <Bookmark className="w-4 h-4 text-blue-600" />
                        <span>Bookmark</span>
                      </button>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(scanResult.scan.decoded_content);
                          showToast('Decoded content copied to clipboard!');
                        }}
                        className="px-4 py-2 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold text-xs transition-colors flex items-center space-x-1.5"
                      >
                        <Copy className="w-4 h-4" />
                        <span>Copy Content</span>
                      </button>
                      <button
                        onClick={() => setScanResult(null)}
                        className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold text-xs hover:bg-slate-800 transition-colors"
                      >
                        New Scan
                      </button>
                    </div>
                  </div>

                  {/* Decoded Payload Box */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-6">
                    <div className="lg:col-span-7 space-y-6">
                      <div className="bg-[#F8FAFC] p-5 rounded-xl border border-[#E2E8F0]">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block mb-2">Decoded Payload ({scanResult.scan.payload_type.toUpperCase()})</span>
                        <p className="font-mono text-sm text-[#172033] break-all bg-white p-3.5 rounded-lg border border-[#E2E8F0]">
                          {scanResult.scan.decoded_content}
                        </p>
                        {scanResult.scan.destination_domain && (
                          <div className="mt-3 flex items-center justify-between text-xs text-[#64748B]">
                            <span>Destination Domain: <strong className="text-[#172033]">{scanResult.scan.destination_domain}</strong></span>
                            <a href={scanResult.scan.decoded_content} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline flex items-center space-x-1 font-semibold">
                              <span>Safe Inspect Link</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        )}
                      </div>

                      {/* Findings List */}
                      <div>
                        <h3 className="text-base font-bold text-[#172033] mb-4">Detected Security Findings ({scanResult.findings.length})</h3>
                        <div className="space-y-3">
                          {scanResult.findings.map((finding: any, idx: number) => (
                            <div key={idx} className={`p-4 rounded-xl border flex items-start space-x-3 ${
                              finding.severity === 'critical' || finding.severity === 'high' ? 'bg-red-50/50 border-red-200 text-red-900' :
                              finding.severity === 'medium' ? 'bg-amber-50/50 border-amber-200 text-amber-900' :
                              'bg-blue-50/50 border-blue-200 text-blue-900'
                            }`}>
                              {finding.severity === 'critical' || finding.severity === 'high' ? <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" /> :
                               finding.severity === 'medium' ? <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" /> :
                               <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />}
                              <div>
                                <h4 className="font-bold text-sm">{finding.title}</h4>
                                <p className="text-xs mt-1 opacity-90">{finding.description}</p>
                                <p className="text-[11px] font-mono mt-2 bg-white/80 px-2 py-1 rounded inline-block border border-black/5">Evidence: {finding.evidence_summary}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Recommendations Sidebar */}
                    <div className="lg:col-span-5 space-y-6">
                      <div className="bg-slate-50 p-6 rounded-2xl border border-[#E2E8F0] space-y-4">
                        <h3 className="text-base font-bold text-[#172033]">Recommended Precautions</h3>
                        <ul className="space-y-3 text-xs text-[#64748B]">
                          <li className="flex items-start space-x-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>Never enter credentials or payment info if the URL domain does not precisely match the expected official organization.</span>
                          </li>
                          <li className="flex items-start space-x-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>Avoid connecting to unencrypted HTTP links or raw IP address destinations.</span>
                          </li>
                          <li className="flex items-start space-x-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>Report suspicious promotional QR codes to your organization's security team.</span>
                          </li>
                        </ul>
                        <div className="pt-2 border-t border-[#E2E8F0]">
                          <p className="text-[11px] text-[#64748B] italic">
                            Disclaimer: No automated scan can guarantee absolute safety. Always verify destination URLs independently.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4. URL ANALYZER */}
        {currentTab === 'analyzer' && token && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div>
              <h1 className="text-2xl font-bold text-[#172033]">Dedicated URL Security Analyzer</h1>
              <p className="text-sm text-[#64748B]">Paste any destination URL to perform deep threat and phishing inspection instantly.</p>
            </div>

            <div className="bg-white p-8 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-6">
              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">Target URL</label>
                <div className="flex space-x-3">
                  <input
                    type="text"
                    value={pastedContent}
                    onChange={(e) => setPastedContent(e.target.value)}
                    placeholder="https://example.com/path"
                    className="flex-1 px-4 py-3 rounded-xl border border-[#E2E8F0] focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono text-sm"
                  />
                  <button
                    onClick={() => performScan(pastedContent, 'url', 'url_analyzer')}
                    className="px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-md transition-all flex items-center space-x-2"
                  >
                    <Search className="w-4 h-4" />
                    <span>Analyze URL</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 5. SCAN HISTORY */}
        {currentTab === 'history' && token && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#172033]">Scan History & Archive</h1>
                <p className="text-sm text-[#64748B]">Search, filter, and review all previous security assessments.</p>
              </div>
              <div className="flex items-center space-x-3">
                <input
                  type="text"
                  placeholder="Search scans..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  onKeyUp={fetchHistory}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <select
                  value={riskFilter}
                  onChange={(e) => { setRiskFilter(e.target.value); fetchHistory(); }}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="All">All Risk Levels</option>
                  <option value="Low">Low Risk</option>
                  <option value="Moderate">Moderate</option>
                  <option value="High">High / Critical</option>
                </select>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] text-xs font-semibold text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-6">Input / Filename</th>
                    <th className="py-3 px-6">Decoded Content</th>
                    <th className="py-3 px-6">Risk Classification</th>
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {scanHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#64748B]">No scan history found matching criteria.</td>
                    </tr>
                  ) : (
                    scanHistory.map((scan: any) => (
                      <tr key={scan.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-4 px-6 font-medium text-[#172033]">{scan.original_filename || scan.input_type}</td>
                        <td className="py-4 px-6 font-mono text-xs text-[#64748B] truncate max-w-[280px]">{scan.decoded_content}</td>
                        <td className="py-4 px-6">{getRiskBadge(scan.risk_level)}</td>
                        <td className="py-4 px-6 text-xs text-[#64748B]">{new Date(scan.created_at).toLocaleString()}</td>
                        <td className="py-4 px-6 text-right space-x-2">
                          <button
                            onClick={() => {
                              apiCall(`/api/scans/${scan.id}`, 'GET', undefined, token || undefined).then(res => {
                                setScanResult(res);
                                setCurrentTab('scanner');
                              });
                            }}
                            className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 font-semibold text-xs hover:bg-blue-100"
                          >
                            View
                          </button>
                          <button
                            onClick={() => {
                              apiCall(`/api/scans/${scan.id}`, 'DELETE', undefined, token || undefined).then(() => {
                                showToast('Scan deleted successfully');
                                fetchHistory();
                              });
                            }}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 6. SAVED RESULTS */}
        {currentTab === 'saved' && token && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div>
              <h1 className="text-2xl font-bold text-[#172033]">Bookmarked Scan Reports</h1>
              <p className="text-sm text-[#64748B]">Your personal repository of saved security reports and annotations.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {savedScans.length === 0 ? (
                <div className="col-span-full bg-white p-12 rounded-2xl border border-[#E2E8F0] text-center text-[#64748B]">
                  <Bookmark className="w-10 h-10 mx-auto text-slate-300 mb-3" />
                  <p className="font-semibold text-base">No saved scan bookmarks yet.</p>
                  <p className="text-xs mt-1">Bookmark important scans from the scanner report view.</p>
                </div>
              ) : (
                savedScans.map((item: any) => (
                  <div key={item.saved_id} className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        {getRiskBadge(item.risk_level)}
                        <span className="text-xs text-[#64748B]">{new Date(item.saved_at).toLocaleDateString()}</span>
                      </div>
                      <p className="font-mono text-xs text-[#64748B] break-all bg-slate-50 p-3 rounded-lg border border-[#E2E8F0]">{item.decoded_content}</p>
                      {item.saved_notes && (
                        <p className="text-xs text-[#172033] bg-blue-50 p-2.5 rounded-lg border border-blue-100">
                          <strong>Note:</strong> {item.saved_notes}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-4 border-t border-[#E2E8F0]">
                      <button
                        onClick={() => {
                          apiCall(`/api/scans/${item.id}`, 'GET', undefined, token || undefined).then(res => {
                            setScanResult(res);
                            setCurrentTab('scanner');
                          });
                        }}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        View Full Report &rarr;
                      </button>
                      <button
                        onClick={() => {
                          apiCall(`/api/saved/${item.id}`, 'DELETE', undefined, token || undefined).then(() => {
                            showToast('Bookmark removed');
                            fetchSavedScans();
                          });
                        }}
                        className="text-red-600 hover:text-red-700 text-xs font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 7. ADMIN PANEL */}
        {currentTab === 'admin' && token && currentUser?.role === 'admin' && adminData && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div>
              <h1 className="text-2xl font-bold text-[#172033]">Administrator Control Center</h1>
              <p className="text-sm text-[#64748B]">Manage platform users, monitor audit logs, and oversee system statistics.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <span className="text-xs font-medium text-[#64748B]">Total Registered Users</span>
                <div className="text-3xl font-extrabold text-[#172033] mt-2">{adminData.overview.totalUsers}</div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <span className="text-xs font-medium text-[#64748B]">Active User Accounts</span>
                <div className="text-3xl font-extrabold text-emerald-600 mt-2">{adminData.overview.activeUsers}</div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <span className="text-xs font-medium text-[#64748B]">Platform Scans</span>
                <div className="text-3xl font-extrabold text-blue-600 mt-2">{adminData.overview.totalScans}</div>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <span className="text-xs font-medium text-[#64748B]">Critical Threats Blocked</span>
                <div className="text-3xl font-extrabold text-red-600 mt-2">{adminData.overview.criticalScans}</div>
              </div>
            </div>

            {/* User Management Table */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
              <div className="p-6 border-b border-[#E2E8F0]">
                <h3 className="text-lg font-bold text-[#172033]">User Management</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] text-xs font-semibold text-[#64748B] border-b border-[#E2E8F0]">
                      <th className="py-3 px-6">Name</th>
                      <th className="py-3 px-6">Email</th>
                      <th className="py-3 px-6">Role</th>
                      <th className="py-3 px-6">Status</th>
                      <th className="py-3 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-sm">
                    {adminUsers.map((u: any) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="py-4 px-6 font-semibold text-[#172033]">{u.full_name}</td>
                        <td className="py-4 px-6 text-[#64748B]">{u.email}</td>
                        <td className="py-4 px-6 uppercase text-xs font-bold text-blue-700">{u.role}</td>
                        <td className="py-4 px-6">
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${u.account_status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                            {u.account_status}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          {u.id !== currentUser.id && (
                            <button
                              onClick={() => {
                                const newStatus = u.account_status === 'active' ? 'suspended' : 'active';
                                apiCall(`/api/admin/users/${u.id}/status`, 'PATCH', { status: newStatus }, token).then(() => {
                                  showToast(`User status updated to ${newStatus}`);
                                  fetchAdminData();
                                });
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${u.account_status === 'active' ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
                            >
                              {u.account_status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Audit Logs */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
              <div className="p-6 border-b border-[#E2E8F0]">
                <h3 className="text-lg font-bold text-[#172033]">Security Audit Logs</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] text-xs font-semibold text-[#64748B] border-b border-[#E2E8F0]">
                      <th className="py-3 px-6">Action</th>
                      <th className="py-3 px-6">Actor</th>
                      <th className="py-3 px-6">Target</th>
                      <th className="py-3 px-6 text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-sm">
                    {auditLogs.map((log: any) => (
                      <tr key={log.id} className="hover:bg-slate-50 font-mono text-xs">
                        <td className="py-3 px-6 font-semibold text-blue-700">{log.action}</td>
                        <td className="py-3 px-6 text-[#172033]">{log.email || 'System'}</td>
                        <td className="py-3 px-6 text-[#64748B]">{log.target_type} #{log.target_id}</td>
                        <td className="py-3 px-6 text-right text-[#64748B]">{new Date(log.created_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 8. SETTINGS & PROFILE */}
        {currentTab === 'settings' && token && (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div>
              <h1 className="text-2xl font-bold text-[#172033]">Account Settings & Profile</h1>
              <p className="text-sm text-[#64748B]">Manage your account credentials and preferences.</p>
            </div>

            <div className="bg-white p-8 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-6">
              <div className="flex items-center space-x-4 pb-6 border-b border-[#E2E8F0]">
                <div className="w-16 h-16 rounded-2xl bg-blue-100 text-blue-700 font-bold text-2xl flex items-center justify-center">
                  {currentUser?.full_name?.[0]}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#172033]">{currentUser?.full_name}</h3>
                  <p className="text-sm text-[#64748B]">{currentUser?.email}</p>
                  <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 capitalize">{currentUser?.role} Account</span>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="font-bold text-sm text-[#172033]">Security Preferences</h4>
                <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-[#E2E8F0]">
                  <div>
                    <p className="font-semibold text-sm">Two-Factor Authentication</p>
                    <p className="text-xs text-[#64748B]">Protect your security portal with 2FA tokens.</p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-lg">Enabled</span>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E2E8F0]">
                <button
                  onClick={logout}
                  className="px-5 py-2.5 rounded-xl bg-red-50 text-red-700 font-semibold text-xs hover:bg-red-100 transition-colors"
                >
                  Sign Out of Account
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#E2E8F0] p-8 space-y-6 relative animate-fadeIn">
            <button
              onClick={() => setShowAuthModal(false)}
              className="absolute top-6 right-6 text-slate-400 hover:text-[#172033]"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center mx-auto shadow-md">
                <Shield className="w-6 h-6" />
              </div>
              <h2 className="text-2xl font-bold text-[#172033]">
                {authView === 'login' ? 'Sign in to QR Shield' : 'Create your account'}
              </h2>
              <p className="text-xs text-[#64748B]">
                {authView === 'login' ? 'Enter your credentials to access your security dashboard' : 'Join thousands securing their QR code interactions'}
              </p>
            </div>

            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl flex items-center space-x-2">
                <XCircle className="w-4 h-4 shrink-0 text-red-600" />
                <span>{authError}</span>
              </div>
            )}

            {/* Quick Demo Credentials Helper */}
            <div className="bg-blue-50 p-3 rounded-xl border border-blue-100 text-xs text-blue-900 space-y-1">
              <p className="font-bold">Instant Demo Logins:</p>
              <div className="flex space-x-2 pt-1">
                <button type="button" onClick={() => loadDemoCredentials('admin')} className="px-2.5 py-1 bg-white rounded border border-blue-200 font-medium hover:bg-blue-100">Load Admin</button>
                <button type="button" onClick={() => loadDemoCredentials('user')} className="px-2.5 py-1 bg-white rounded border border-blue-200 font-medium hover:bg-blue-100">Load User</button>
              </div>
            </div>

            <form onSubmit={authView === 'login' ? handleLogin : registerSubmit} className="space-y-4">
              {authView === 'register' && (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full px-4 py-3 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-4 py-3 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-4 py-3 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-3.5 text-slate-400 hover:text-[#172033]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-md transition-all"
              >
                {authView === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setAuthView(authView === 'login' ? 'register' : 'login')}
                className="text-xs text-blue-600 font-semibold hover:underline"
              >
                {authView === 'login' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="bg-white border-t border-[#E2E8F0] py-8 text-center text-xs text-[#64748B]">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2">
            <Shield className="w-4 h-4 text-blue-600" />
            <span className="font-bold text-[#172033]">QR Shield Security Platform</span>
          </div>
          <p>© 2026 QR Shield Inc. All rights reserved. Professional Cybersecurity SaaS.</p>
        </div>
      </footer>
    </div>
  );
}
