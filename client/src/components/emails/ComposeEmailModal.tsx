import React, { useState, useEffect, useRef } from 'react';
import {
  X, Send, Paperclip, Minimize2, Maximize2, Trash2
} from 'lucide-react';

interface ComposeEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type?: 'success' | 'error') => void;
  accounts: any[];
  defaultTo?: string;
  defaultSubject?: string;
  defaultBody?: string;
  defaultAccountId?: string;
  inReplyTo?: string;
  references?: string;
  isReply?: boolean;
  isForward?: boolean;
}

export const ComposeEmailModal: React.FC<ComposeEmailModalProps> = ({
  isOpen, onClose, token, API_BASE, showToastMsg,
  accounts, defaultTo = '', defaultSubject = '', defaultBody = '',
  defaultAccountId = '', inReplyTo, references, isReply = false, isForward = false
}) => {
  const [to, setTo] = useState(defaultTo);
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState(defaultBody);
  const [selectedAccountId, setSelectedAccountId] = useState(defaultAccountId || accounts[0]?._id || '');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [sending, setSending] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [attachments, setAttachments] = useState<any[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTo(defaultTo);
      setSubject(defaultSubject);
      setBody(defaultBody);
      setSelectedAccountId(defaultAccountId || accounts[0]?._id || '');
      setAttachments([]);
      setCc('');
      setBcc('');
    }
  }, [isOpen, defaultTo, defaultSubject, defaultBody, defaultAccountId]);

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const readers = files.map(file => {
      return new Promise<any>((resolve) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          resolve({
            filename: file.name,
            mimeType: file.type,
            size: file.size,
            content: (ev.target?.result as string)?.split(',')[1] // base64
          });
        };
        reader.readAsDataURL(file);
      });
    });
    Promise.all(readers).then(newAtts => {
      setAttachments(prev => [...prev, ...newAtts]);
    });
  };

  const handleSend = async () => {
    if (!to.trim()) { showToastMsg('Recipient (To) is required', 'error'); return; }
    if (!subject.trim()) { showToastMsg('Subject is required', 'error'); return; }
    if (!selectedAccountId) { showToastMsg('Please select a sending account', 'error'); return; }

    setSending(true);
    try {
      const res = await fetch(`${API_BASE}/emails/inbox/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          accountId: selectedAccountId,
          to: to.trim(),
          cc: cc.trim() || undefined,
          bcc: bcc.trim() || undefined,
          subject: subject.trim(),
          text: body,
          html: `<pre style="font-family: inherit; white-space: pre-wrap;">${body}</pre>`,
          attachments: attachments.length > 0 ? attachments : undefined,
          inReplyTo: inReplyTo || undefined,
          references: references || undefined
        })
      });

      const data = await res.json();
      if (data.success) {
        showToastMsg('Email sent successfully!', 'success');
        onClose();
      } else {
        throw new Error(data.error || 'Failed to send email');
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  if (!isOpen) return null;

  const cardTitle = isReply ? 'Reply' : isForward ? 'Forward' : 'New Message';

  return (
    <div
      style={{
        position: 'fixed',
        bottom: isMinimized ? '0' : '24px',
        right: '24px',
        width: isMinimized ? '320px' : '580px',
        maxWidth: '95vw',
        backgroundColor: '#1a2237',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: isMinimized ? '10px 10px 0 0' : '14px',
        boxShadow: '0 24px 64px rgba(0,0,0,0.7)',
        zIndex: 10000,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        transition: 'all 0.2s ease'
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '12px 16px',
          backgroundColor: '#0f172a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          borderBottom: isMinimized ? 'none' : '1px solid rgba(255,255,255,0.08)'
        }}
        onClick={() => setIsMinimized(!isMinimized)}
      >
        <span style={{ fontSize: '14px', fontWeight: 600, color: '#f8fafc' }}>{cardTitle}</span>
        <div style={{ display: 'flex', gap: '8px' }} onClick={e => e.stopPropagation()}>
          <button onClick={() => setIsMinimized(!isMinimized)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px' }}>
            {isMinimized ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
          </button>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px' }}>
            <X size={14} />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <>
          {/* From account selector (if multiple) */}
          {accounts.length > 1 && (
            <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#64748b', minWidth: '40px' }}>From</span>
              <select
                value={selectedAccountId}
                onChange={e => setSelectedAccountId(e.target.value)}
                style={{ flex: 1, background: 'none', border: 'none', color: '#f8fafc', fontSize: '13px', outline: 'none', cursor: 'pointer' }}
              >
                {accounts.map(acc => (
                  <option key={acc._id} value={acc._id} style={{ backgroundColor: '#1a2237' }}>
                    {acc.accountName} ({acc.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* To */}
          <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', minWidth: '40px' }}>To</span>
            <input
              type="text"
              value={to}
              onChange={e => setTo(e.target.value)}
              placeholder="Recipients"
              style={{ flex: 1, background: 'none', border: 'none', color: '#f8fafc', fontSize: '13px', outline: 'none' }}
              autoFocus
            />
            <div style={{ display: 'flex', gap: '6px' }}>
              {!showCc && <button onClick={() => setShowCc(true)} style={{ fontSize: '11px', color: '#64748b', background: 'none', border: 'none', cursor: 'pointer' }}>Cc</button>}
              {!showBcc && <button onClick={() => setShowBcc(true)} style={{ fontSize: '11px', color: '#64748b', background: 'none', border: 'none', cursor: 'pointer' }}>Bcc</button>}
            </div>
          </div>

          {/* Cc */}
          {showCc && (
            <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#64748b', minWidth: '40px' }}>Cc</span>
              <input
                type="text"
                value={cc}
                onChange={e => setCc(e.target.value)}
                placeholder="Carbon copy"
                style={{ flex: 1, background: 'none', border: 'none', color: '#f8fafc', fontSize: '13px', outline: 'none' }}
              />
            </div>
          )}

          {/* Bcc */}
          {showBcc && (
            <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#64748b', minWidth: '40px' }}>Bcc</span>
              <input
                type="text"
                value={bcc}
                onChange={e => setBcc(e.target.value)}
                placeholder="Blind carbon copy"
                style={{ flex: 1, background: 'none', border: 'none', color: '#f8fafc', fontSize: '13px', outline: 'none' }}
              />
            </div>
          )}

          {/* Subject */}
          <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <input
              type="text"
              value={subject}
              onChange={e => setSubject(e.target.value)}
              placeholder="Subject"
              style={{ width: '100%', background: 'none', border: 'none', color: '#f8fafc', fontSize: '13px', outline: 'none', boxSizing: 'border-box' }}
            />
          </div>

          {/* Body */}
          <div style={{ flex: 1, position: 'relative' }}>
            <textarea
              value={body}
              onChange={e => setBody(e.target.value)}
              placeholder="Compose your email..."
              style={{
                width: '100%',
                minHeight: '220px',
                background: 'none',
                border: 'none',
                color: '#e2e8f0',
                fontSize: '13px',
                lineHeight: '1.6',
                outline: 'none',
                padding: '16px',
                resize: 'vertical',
                boxSizing: 'border-box',
                fontFamily: 'inherit'
              }}
            />
          </div>

          {/* Attachments */}
          {attachments.length > 0 && (
            <div style={{ padding: '8px 16px', display: 'flex', flexWrap: 'wrap', gap: '6px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              {attachments.map((att, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#111827', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', color: '#94a3b8' }}>
                  <Paperclip size={10} />
                  <span>{att.filename}</span>
                  <button onClick={() => setAttachments(prev => prev.filter((_, i) => i !== idx))} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 0 }}>
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Footer */}
          <div style={{ padding: '10px 16px', borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: '#0f172a' }}>
            <button
              onClick={handleSend}
              disabled={sending}
              style={{
                padding: '8px 20px',
                backgroundColor: sending ? '#1e3a5f' : '#3b82f6',
                color: '#fff',
                border: 'none',
                borderRadius: '20px',
                fontWeight: 600,
                fontSize: '13px',
                cursor: sending ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'background 0.2s'
              }}
            >
              <Send size={14} /> {sending ? 'Sending...' : 'Send'}
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              title="Attach files"
              style={{ padding: '8px', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', borderRadius: '50%' }}
            >
              <Paperclip size={16} />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={handleFileAttach}
            />

            <div style={{ flex: 1 }} />

            <button
              onClick={onClose}
              title="Discard"
              style={{ padding: '8px', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', borderRadius: '50%' }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
};
