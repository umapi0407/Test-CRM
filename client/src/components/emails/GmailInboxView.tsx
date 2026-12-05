import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Inbox, Star, Send, FileText, Trash2, RefreshCw, Search, ChevronDown,
  Mail, Plus, AlertCircle, CheckSquare, Square, X, Menu
} from 'lucide-react';
import { ComposeEmailModal } from './ComposeEmailModal';
import { EmailDetailView } from './EmailDetailView';

interface GmailInboxViewProps {
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type?: 'success' | 'error') => void;
  isOpen: boolean;
  onClose: () => void;
}

const FOLDERS = [
  { id: 'INBOX', label: 'Inbox', icon: Inbox },
  { id: 'STARRED', label: 'Starred', icon: Star },
  { id: 'SENT', label: 'Sent', icon: Send },
  { id: 'DRAFTS', label: 'Drafts', icon: FileText },
  { id: 'TRASH', label: 'Trash', icon: Trash2 }
];

// Load only 5 emails at a time for fast, lightweight fetching
const PAGE_SIZE = 5;

export const GmailInboxView: React.FC<GmailInboxViewProps> = ({
  token, API_BASE, showToastMsg, isOpen, onClose
}) => {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [folder, setFolder] = useState('INBOX');
  const [messages, setMessages] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [mobileFolderOpen, setMobileFolderOpen] = useState(false);
  const [error, setError] = useState('');
  const searchTimer = useRef<any>(null);
  // In-memory cache per account + folder + searchQuery
  // Stores all accumulated messages loaded so far for seamless tab switching
  const folderCache = useRef<Record<string, {
    messages: any[];
    total: number;
    unreadCount: number;
    loadedPages: Set<number>;
    maxPage: number;
  }>>({});

  // --- Load accounts ---
  const loadAccounts = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/emails/inbox/accounts`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.data?.length > 0) {
        setAccounts(data.data);
        setSelectedAccountId(prev => prev || data.data[0]._id);
      } else {
        setAccounts([]);
      }
    } catch (e) {
      setAccounts([]);
    }
  }, [token, API_BASE]);

  // Clear folder cache for current folder (called on refresh/delete)
  const clearFolderCache = useCallback(() => {
    const key = `${selectedAccountId}:${folder}:${searchQuery}`;
    delete folderCache.current[key];
  }, [selectedAccountId, folder, searchQuery]);

  // --- Load messages (with accumulated folder cache) ---
  const loadMessages = useCallback(async (pg = 1, reset = false, skipCache = false) => {
    if (!selectedAccountId) return;
    setError('');

    const key = `${selectedAccountId}:${folder}:${searchQuery}`;

    if (reset || skipCache) {
      delete folderCache.current[key];
    }

    const existingCache = folderCache.current[key];

    // If pg is already loaded in existingCache and skipCache is false
    if (!skipCache && existingCache && existingCache.loadedPages.has(pg)) {
      setMessages(existingCache.messages);
      setTotal(existingCache.total);
      setUnreadCount(existingCache.unreadCount);
      setPage(existingCache.maxPage);
      setLoading(false);
      return;
    }

    // Show skeleton loading state only if starting fresh
    if (reset || pg === 1 || !existingCache || existingCache.messages.length === 0) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    try {
      const params = new URLSearchParams({
        accountId: selectedAccountId,
        folder,
        page: String(pg),
        limit: String(PAGE_SIZE),
        ...(searchQuery ? { search: searchQuery } : {})
      });
      const res = await fetch(`${API_BASE}/emails/inbox/messages?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        const freshMsgs = data.data || [];
        const freshTotal = data.total || 0;
        const freshUnread = data.unreadCount || 0;

        const prevCache = folderCache.current[key];
        const prevMsgs = (prevCache && !reset) ? prevCache.messages : [];
        const prevPages = (prevCache && !reset) ? prevCache.loadedPages : new Set<number>();

        // Merge messages without duplicate UIDs
        const existingUids = new Set(prevMsgs.map((m: any) => m.uid));
        const newMsgs = freshMsgs.filter((m: any) => !existingUids.has(m.uid));
        const combinedMsgs = [...prevMsgs, ...newMsgs];

        const updatedPages = new Set(prevPages);
        updatedPages.add(pg);

        const newMaxPage = Math.max(prevCache ? prevCache.maxPage : 1, pg);

        folderCache.current[key] = {
          messages: combinedMsgs,
          total: freshTotal,
          unreadCount: freshUnread,
          loadedPages: updatedPages,
          maxPage: newMaxPage
        };

        setMessages(combinedMsgs);
        setTotal(freshTotal);
        setUnreadCount(freshUnread);
        setPage(newMaxPage);
      } else {
        setError(data.error || 'Failed to load emails.');
        if (reset) setMessages([]);
      }
    } catch (err: any) {
      setError('Failed to load emails. Check connection.');
      if (reset) setMessages([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [selectedAccountId, folder, searchQuery, token, API_BASE]);

  useEffect(() => {
    if (isOpen) {
      loadAccounts();
    }
  }, [isOpen, loadAccounts]);

  useEffect(() => {
    if (isOpen && selectedAccountId) {
      setSelectedUid(null);
      const key = `${selectedAccountId}:${folder}:${searchQuery}`;
      const cached = folderCache.current[key];
      if (cached && cached.messages.length > 0) {
        // Instantly restore all previously loaded messages for this folder!
        setMessages(cached.messages);
        setTotal(cached.total);
        setUnreadCount(cached.unreadCount);
        setPage(cached.maxPage);
        setLoading(false);
      } else {
        loadMessages(1, true);
      }
    }
  }, [isOpen, selectedAccountId, folder, searchQuery, loadMessages]);

  const handleSearch = (val: string) => {
    setSearchInput(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setSearchQuery(val);
    }, 600);
  };

  const handleRefresh = () => {
    clearFolderCache();
    loadMessages(1, true, true);
  };

  const handleOpenEmail = async (msg: any) => {
    setSelectedUid(msg.uid);
    // Mark as read locally immediately
    setMessages(prev => {
      const updated = prev.map(m => m.uid === msg.uid ? { ...m, isRead: true } : m);
      const key = `${selectedAccountId}:${folder}:${searchQuery}`;
      if (folderCache.current[key]) folderCache.current[key].messages = updated;
      return updated;
    });
    if (!msg.isRead) {
      setUnreadCount(prev => Math.max(0, prev - 1));
    }
  };

  const handleBack = () => {
    setSelectedUid(null);
  };

  const handleEmailDelete = () => {
    setSelectedUid(null);
    clearFolderCache();
    loadMessages(1, true, true);
  };

  const handleStarToggle = async (uid: number, isStarred: boolean) => {
    setMessages(prev => {
      const updated = prev.map(m => m.uid === uid ? { ...m, isStarred } : m);
      const key = `${selectedAccountId}:${folder}:${searchQuery}`;
      if (folderCache.current[key]) folderCache.current[key].messages = updated;
      return updated;
    });
    try {
      await fetch(`${API_BASE}/emails/inbox/messages/${uid}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ accountId: selectedAccountId, folder, isStarred })
      });
    } catch (e) { }
  };

  const handleMarkRead = async (uid: number, isRead: boolean) => {
    setMessages(prev => {
      const updated = prev.map(m => m.uid === uid ? { ...m, isRead } : m);
      const key = `${selectedAccountId}:${folder}:${searchQuery}`;
      if (folderCache.current[key]) folderCache.current[key].messages = updated;
      return updated;
    });
    if (isRead) setUnreadCount(prev => Math.max(0, prev - 1));
    else setUnreadCount(prev => prev + 1);
    try {
      await fetch(`${API_BASE}/emails/inbox/messages/${uid}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ accountId: selectedAccountId, folder, isRead })
      });
    } catch (e) { }
  };

  const handleLoadMore = () => {
    if (messages.length < total && !loadingMore && !loading) {
      loadMessages(page + 1, false);
    }
  };

  const formatTime = (dt: string | Date) => {
    try {
      const d = new Date(dt);
      const now = new Date();
      const isToday = d.toDateString() === now.toDateString();
      if (isToday) {
        return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      }
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    } catch { return ''; }
  };

  const selectedAccount = accounts.find(a => a._id === selectedAccountId);

  if (!isOpen) return null;

  return (
    <div
      className="gmail-modal-overlay"
      style={{
        position: 'fixed', inset: 0, zIndex: 9000,
        backgroundColor: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center'
      }}
    >
      <div
        className="gmail-modal-container"
        style={{
          width: '96vw', maxWidth: '1300px', height: '92vh',
          backgroundColor: '#ffffff', borderRadius: '16px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 24px 60px rgba(0,0,0,0.18)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden'
        }}
      >
        {/* ─── Top Header Bar ─── */}
        <div
          className="gmail-header-bar"
          style={{
            padding: '14px 20px', backgroundColor: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0
          }}
        >
          {/* Mobile Folder Menu Toggle */}
          <button
            className="gmail-mobile-menu-btn"
            onClick={() => setMobileFolderOpen(!mobileFolderOpen)}
            title="Toggle Folders"
            style={{ display: 'none', padding: '8px', background: 'none', border: '1px solid #cbd5e1', borderRadius: '8px', color: '#0f172a', cursor: 'pointer' }}
          >
            <Menu size={18} />
          </button>

          {/* Logo */}
          <div className="gmail-logo" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Mail size={18} style={{ color: '#dc2626' }} />
            </div>
            <span style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>Gmail</span>
          </div>

          {/* Search Bar */}
          <div className="gmail-search-bar" style={{ flex: 1, maxWidth: '600px', display: 'flex', alignItems: 'center', backgroundColor: '#f1f5f9', borderRadius: '24px', padding: '8px 16px', gap: '8px', border: '1px solid #cbd5e1' }}>
            <Search size={14} style={{ color: '#64748b' }} />
            <input
              type="text"
              value={searchInput}
              onChange={e => handleSearch(e.target.value)}
              placeholder="Search mail... (from:, subject:, is:unread)"
              style={{ flex: 1, background: 'none', border: 'none', color: '#0f172a', fontSize: '13px', outline: 'none' }}
            />
            {searchInput && (
              <button onClick={() => { setSearchInput(''); setSearchQuery(''); }} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 0 }}>
                <X size={14} />
              </button>
            )}
          </div>

          <div className="gmail-header-actions" style={{ marginLeft: 'auto', display: 'flex', gap: '10px', alignItems: 'center' }}>
            {/* Compose Button */}
            <button
              onClick={() => setIsComposeOpen(true)}
              className="gmail-compose-btn"
              style={{
                padding: '9px 20px', backgroundColor: '#2563eb', color: '#fff',
                border: 'none', borderRadius: '24px', fontWeight: 700, fontSize: '13px',
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px',
                boxShadow: '0 4px 12px rgba(37,99,235,0.25)'
              }}
            >
              <Plus size={15} /> <span>Compose</span>
            </button>

            {/* Refresh */}
            <button
              onClick={handleRefresh}
              title="Refresh"
              style={{ padding: '9px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', color: '#475569', cursor: 'pointer' }}
            >
              <RefreshCw size={15} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              style={{ padding: '9px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', color: '#475569', cursor: 'pointer' }}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* ─── Main Body ─── */}
        <div className="gmail-main-body" style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* ─── Left Sidebar ─── */}
          <div
            className={`gmail-sidebar ${mobileFolderOpen ? 'mobile-open' : ''}`}
            style={{
              width: '220px', flexShrink: 0, backgroundColor: '#f8fafc',
              borderRight: '1px solid #e2e8f0',
              display: 'flex', flexDirection: 'column', overflowY: 'auto'
            }}
          >
            <div style={{ padding: '16px 12px', flex: 1 }}>
              {/* Folder list */}
              {FOLDERS.map(f => {
                const Icon = f.icon;
                const isActive = folder === f.id;
                const count = f.id === 'INBOX' ? unreadCount : 0;
                return (
                  <button
                    key={f.id}
                    onClick={() => { setFolder(f.id); setSelectedUid(null); setMobileFolderOpen(false); }}
                    style={{
                      width: '100%', padding: '10px 14px', display: 'flex', alignItems: 'center',
                      gap: '12px', backgroundColor: isActive ? 'rgba(59,130,246,0.15)' : 'transparent',
                      border: 'none', borderRadius: '8px', color: isActive ? '#60a5fa' : '#94a3b8',
                      cursor: 'pointer', fontSize: '13px', fontWeight: isActive ? 700 : 500,
                      marginBottom: '2px', textAlign: 'left', justifyContent: 'space-between'
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <Icon size={15} />
                      {f.label}
                    </span>
                    {count > 0 && (
                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.2)', padding: '1px 7px', borderRadius: '10px' }}>
                        {count > 99 ? '99+' : count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Connected Account Badge */}
            <div style={{ padding: '14px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ fontSize: '10px', color: '#475569', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                Connected Account
              </div>
              {selectedAccount ? (
                <div style={{ position: 'relative' }}>
                  <button
                    onClick={() => setShowAccountMenu(!showAccountMenu)}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: '8px',
                      backgroundColor: '#1e293b', border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: '8px', padding: '8px 10px', cursor: 'pointer', textAlign: 'left'
                    }}
                  >
                    <div style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: 'rgba(59,130,246,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700, color: '#60a5fa', flexShrink: 0 }}>
                      {selectedAccount.email[0].toUpperCase()}
                    </div>
                    <div style={{ flex: 1, overflow: 'hidden' }}>
                      <div style={{ fontSize: '11px', color: '#f8fafc', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{selectedAccount.email}</div>
                      <div style={{ fontSize: '10px', color: '#34d399' }}>● Connected</div>
                    </div>
                    {accounts.length > 1 && <ChevronDown size={12} style={{ color: '#64748b' }} />}
                  </button>

                  {/* Account Switch Dropdown */}
                  {showAccountMenu && accounts.length > 1 && (
                    <div style={{
                      position: 'absolute', bottom: '100%', left: 0, right: 0, marginBottom: '4px',
                      backgroundColor: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', overflow: 'hidden', zIndex: 100
                    }}>
                      {accounts.map(acc => (
                        <button
                          key={acc._id}
                          onClick={() => { setSelectedAccountId(acc._id); setShowAccountMenu(false); }}
                          style={{
                            width: '100%', padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '8px',
                            backgroundColor: acc._id === selectedAccountId ? 'rgba(59,130,246,0.1)' : 'transparent',
                            border: 'none', cursor: 'pointer', color: '#f8fafc', fontSize: '11px', textAlign: 'left'
                          }}
                        >
                          {acc._id === selectedAccountId && <CheckSquare size={10} style={{ color: '#3b82f6' }} />}
                          {acc.email}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: '11px', color: '#ef4444', padding: '4px 0' }}>No account connected</div>
              )}
            </div>
          </div>

          {/* ─── Right Content Panel ─── */}
          <div className="gmail-content-panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', backgroundColor: '#ffffff' }}>

            {/* No accounts state */}
            {accounts.length === 0 && (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#64748b', gap: '12px' }}>
                <Mail size={48} style={{ color: '#cbd5e1' }} />
                <div style={{ fontSize: '16px', fontWeight: 600, color: '#0f172a' }}>No email account connected</div>
                <div style={{ fontSize: '13px', color: '#64748b' }}>Connect an IMAP/SMTP account first using the "Connect Email Account" button.</div>
              </div>
            )}

            {/* Email Detail View */}
            {selectedUid !== null && accounts.length > 0 && (
              <EmailDetailView
                uid={selectedUid}
                folder={folder}
                accountId={selectedAccountId}
                accounts={accounts}
                token={token}
                API_BASE={API_BASE}
                showToastMsg={showToastMsg}
                onBack={handleBack}
                onDelete={handleEmailDelete}
                onStarToggle={handleStarToggle}
              />
            )}

            {/* Email List View */}
            {selectedUid === null && accounts.length > 0 && (
              <>
                {/* List Header */}
                <div style={{ padding: '12px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '10px', backgroundColor: '#ffffff', flexShrink: 0 }}>
                  <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a', textTransform: 'capitalize' }}>
                    {FOLDERS.find(f2 => f2.id === folder)?.label || folder}
                  </span>
                  {!loading && (
                    <span style={{ fontSize: '11px', color: '#475569', backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', padding: '2px 8px', borderRadius: '10px' }}>
                      {total} emails{unreadCount > 0 ? ` · ${unreadCount} unread` : ''}
                    </span>
                  )}
                  {loading && <span style={{ fontSize: '11px', color: '#64748b' }}>Loading...</span>}
                  {error && <span style={{ fontSize: '11px', color: '#ef4444', display: 'flex', alignItems: 'center', gap: '4px' }}><AlertCircle size={11} /> {error}</span>}
                </div>

                {/* Message List */}
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {!loading && messages.length === 0 && (
                    <div style={{ padding: '60px', textAlign: 'center', color: '#475569' }}>
                      <Mail size={40} style={{ marginBottom: '12px', opacity: 0.4 }} />
                      <div style={{ fontSize: '15px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                        {searchQuery ? 'No emails match your search' : `No emails in ${folder.toLowerCase()}`}
                      </div>
                    </div>
                  )}

                  {messages.map((msg, idx) => (
                    <div
                      key={`${msg.uid}-${idx}`}
                      onClick={() => handleOpenEmail(msg)}
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: '12px',
                        padding: '12px 20px', cursor: 'pointer',
                        backgroundColor: msg.isRead ? '#ffffff' : '#f0f9ff',
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.15s'
                      }}
                      onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.backgroundColor = '#f8fafc'; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.backgroundColor = msg.isRead ? '#ffffff' : '#f0f9ff'; }}
                    >
                      {/* Unread dot */}
                      <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: msg.isRead ? 'transparent' : '#2563eb', flexShrink: 0, marginTop: '6px' }} />

                      {/* Avatar */}
                      <div style={{
                        width: '36px', height: '36px', borderRadius: '50%', flexShrink: 0,
                        backgroundColor: `hsl(${(msg.fromEmail?.charCodeAt(0) || 65) * 7 % 360}, 60%, 45%)`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '13px', fontWeight: 700, color: '#ffffff'
                      }}>
                        {(msg.fromName || msg.fromEmail || '?')[0].toUpperCase()}
                      </div>

                      {/* Content */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '3px' }}>
                          <span style={{ fontSize: '13px', fontWeight: msg.isRead ? 500 : 700, color: msg.isRead ? '#475569' : '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {msg.fromName || msg.fromEmail}
                          </span>
                          <span style={{ fontSize: '11px', color: '#94a3b8', flexShrink: 0 }}>
                            {formatTime(msg.receivedAt)}
                          </span>
                        </div>
                        <div style={{ fontSize: '13px', fontWeight: msg.isRead ? 400 : 600, color: msg.isRead ? '#64748b' : '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: '2px' }}>
                          {msg.subject}
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {msg.snippet}
                        </div>
                      </div>

                      {/* Actions on Hover */}
                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleStarToggle(msg.uid, !msg.isStarred); }}
                          style={{ padding: '4px', background: 'none', border: 'none', color: msg.isStarred ? '#fbbf24' : '#475569', cursor: 'pointer' }}
                          title={msg.isStarred ? 'Unstar' : 'Star'}
                        >
                          <Star size={13} fill={msg.isStarred ? '#fbbf24' : 'none'} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleMarkRead(msg.uid, !msg.isRead); }}
                          style={{ padding: '4px', background: 'none', border: 'none', color: '#475569', cursor: 'pointer' }}
                          title={msg.isRead ? 'Mark as unread' : 'Mark as read'}
                        >
                          {msg.isRead ? <Square size={13} /> : <CheckSquare size={13} />}
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Load More */}
                  {messages.length < total && !loading && (
                    <div style={{ padding: '16px', textAlign: 'center' }}>
                      {loadingMore ? (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: '#64748b', fontSize: '12px' }}>
                          <RefreshCw size={13} style={{ animation: 'spin 0.8s linear infinite' }} />
                          Loading next {PAGE_SIZE}...
                        </div>
                      ) : (
                        <button
                          onClick={handleLoadMore}
                          style={{
                            padding: '8px 24px', backgroundColor: '#1e293b',
                            border: '1px solid rgba(255,255,255,0.12)', borderRadius: '20px',
                            color: '#94a3b8', fontSize: '12px', cursor: 'pointer',
                            display: 'inline-flex', alignItems: 'center', gap: '6px'
                          }}
                        >
                          Load next {PAGE_SIZE}
                          <span style={{ fontSize: '10px', color: '#475569', backgroundColor: '#0f172a', padding: '1px 7px', borderRadius: '10px' }}>
                            {total - messages.length} more
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Skeleton loading for instant user feedback */}
                  {loading && messages.length === 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {[1, 2, 3, 4, 5, 6].map((i) => (
                        <div
                          key={i}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '12px',
                            padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.04)',
                            animation: 'pulse 1.2s ease-in-out infinite'
                          }}
                        >
                          <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#1e293b' }} />
                          <div style={{ width: '36px', height: '36px', borderRadius: '50%', backgroundColor: '#1e293b', flexShrink: 0 }} />
                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <div style={{ width: '130px', height: '12px', borderRadius: '4px', backgroundColor: '#1e293b' }} />
                              <div style={{ width: '50px', height: '10px', borderRadius: '4px', backgroundColor: '#1e293b' }} />
                            </div>
                            <div style={{ width: '55%', height: '12px', borderRadius: '4px', backgroundColor: '#1e293b' }} />
                            <div style={{ width: '80%', height: '10px', borderRadius: '4px', backgroundColor: 'rgba(30,41,59,0.5)' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Compose Modal */}
      <ComposeEmailModal
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        token={token}
        API_BASE={API_BASE}
        showToastMsg={showToastMsg}
        accounts={accounts}
        defaultAccountId={selectedAccountId}
      />

      {/* CSS keyframe animations */}
      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
      `}</style>
    </div>
  );
};
