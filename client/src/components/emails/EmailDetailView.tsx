import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft, Star, Trash2, Forward, CornerUpLeft, CornerUpRight,
  Paperclip, MessageSquare, UserPlus, RefreshCw,
  CheckCircle2, User
} from 'lucide-react';
import { ComposeEmailModal } from './ComposeEmailModal';

interface EmailDetailViewProps {
  uid: number;
  folder: string;
  accountId: string;
  accounts: any[];
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type?: 'success' | 'error') => void;
  onBack: () => void;
  onDelete: () => void;
  onStarToggle?: (uid: number, isStarred: boolean) => void;
}

export const EmailDetailView: React.FC<EmailDetailViewProps> = ({
  uid, folder, accountId, accounts, token, API_BASE, showToastMsg,
  onBack, onDelete, onStarToggle
}) => {
  const [email, setEmail] = useState<any>(null);
  const [crmContact, setCrmContact] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<'reply' | 'forward' | 'replyAll'>('reply');
  const [isAddingContact, setIsAddingContact] = useState(false);

  const fetchEmail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        `${API_BASE}/emails/inbox/messages/${uid}?accountId=${accountId}&folder=${folder}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await res.json();
      if (data.success) {
        setEmail(data.data);
        setCrmContact(data.crmContact);
      } else {
        setError(data.error || 'Failed to load email.');
      }
    } catch (err: any) {
      setError('Failed to load email. Please check your connection.');
    } finally {
      setLoading(false);
    }
  }, [uid, accountId, folder, token, API_BASE]);

  useEffect(() => {
    fetchEmail();
  }, [fetchEmail]);

  const handleDelete = async () => {
    if (!window.confirm('Move this email to trash?')) return;
    try {
      const res = await fetch(
        `${API_BASE}/emails/inbox/messages/${uid}?accountId=${accountId}&folder=${folder}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await res.json();
      if (data.success) {
        showToastMsg('Email moved to trash.', 'success');
        onDelete();
      } else {
        throw new Error(data.error);
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    }
  };

  const handleStar = async () => {
    if (!email) return;
    const newStarred = !email.isStarred;
    try {
      await fetch(`${API_BASE}/emails/inbox/messages/${uid}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ accountId, folder, isStarred: newStarred })
      });
      setEmail((prev: any) => ({ ...prev, isStarred: newStarred }));
      if (onStarToggle) onStarToggle(uid, newStarred);
    } catch (e) { }
  };

  const handleAddToContacts = async () => {
    if (!email) return;
    setIsAddingContact(true);
    try {
      const res = await fetch(`${API_BASE}/contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: email.fromName || email.fromEmail.split('@')[0],
          email: email.fromEmail,
          phone: ''
        })
      });
      const data = await res.json();
      if (data.success || data._id || data.contact) {
        showToastMsg('Contact added to CRM!', 'success');
        setCrmContact(data.contact || data);
      } else {
        throw new Error(data.error || 'Failed to add contact');
      }
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsAddingContact(false);
    }
  };

  const openReply = () => {
    setComposeMode('reply');
    setIsComposeOpen(true);
  };
  const openReplyAll = () => {
    setComposeMode('replyAll');
    setIsComposeOpen(true);
  };
  const openForward = () => {
    setComposeMode('forward');
    setIsComposeOpen(true);
  };

  const getComposeDefaults = () => {
    if (!email) return {};
    if (composeMode === 'reply') {
      return {
        to: email.fromEmail,
        subject: `Re: ${email.subject}`,
        body: `\n\n------ Original Message ------\nFrom: ${email.fromName} <${email.fromEmail}>\nDate: ${new Date(email.receivedAt).toLocaleString()}\nSubject: ${email.subject}\n\n${email.bodyText || ''}`,
        inReplyTo: email.messageId,
        references: email.references || email.messageId
      };
    }
    if (composeMode === 'replyAll') {
      return {
        to: `${email.fromEmail}${email.to ? `, ${email.to}` : ''}`,
        subject: `Re: ${email.subject}`,
        body: `\n\n------ Original Message ------\nFrom: ${email.fromName} <${email.fromEmail}>\nDate: ${new Date(email.receivedAt).toLocaleString()}\nSubject: ${email.subject}\n\n${email.bodyText || ''}`,
        inReplyTo: email.messageId,
        references: email.references || email.messageId
      };
    }
    // forward
    return {
      to: '',
      subject: `Fwd: ${email.subject}`,
      body: `\n\n------ Forwarded Message ------\nFrom: ${email.fromName} <${email.fromEmail}>\nDate: ${new Date(email.receivedAt).toLocaleString()}\nSubject: ${email.subject}\nTo: ${email.to}\n\n${email.bodyText || ''}`
    };
  };

  const formatDate = (dt: string | Date) => {
    try {
      return new Date(dt).toLocaleString('en-IN', {
        year: 'numeric', month: 'long', day: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
    } catch { return String(dt); }
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>
        <div style={{ textAlign: 'center' }}>
          <RefreshCw size={28} style={{ animation: 'spin 1s linear infinite', marginBottom: '12px' }} />
          <div>Loading email...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#ef4444', gap: '12px' }}>
        <div>{error}</div>
        <button onClick={onBack} style={{ padding: '6px 14px', backgroundColor: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '6px', color: '#f8fafc', cursor: 'pointer' }}>
          ← Back to Inbox
        </button>
      </div>
    );
  }

  if (!email) return null;

  const composeDefaults = getComposeDefaults();

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: '#0b0f19', overflowY: 'auto' }}>
      {/* Toolbar */}
      <div style={{ padding: '12px 24px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', gap: '12px', backgroundColor: '#111827', flexShrink: 0 }}>
        <button
          onClick={onBack}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '6px', color: '#94a3b8', cursor: 'pointer', fontSize: '13px' }}
        >
          <ArrowLeft size={14} /> Back
        </button>

        <div style={{ display: 'flex', gap: '6px', marginLeft: 'auto' }}>
          <button onClick={handleStar} title={email.isStarred ? 'Unstar' : 'Star'} style={{ padding: '6px', background: 'none', border: 'none', color: email.isStarred ? '#fbbf24' : '#64748b', cursor: 'pointer' }}>
            <Star size={16} fill={email.isStarred ? '#fbbf24' : 'none'} />
          </button>
          <button onClick={handleDelete} title="Delete" style={{ padding: '6px', background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {/* Email Content */}
      <div style={{ padding: '24px 32px', maxWidth: '860px', width: '100%', margin: '0 auto', flex: 1 }}>
        {/* Subject */}
        <h2 style={{ margin: '0 0 20px 0', fontSize: '22px', fontWeight: 700, color: '#f8fafc', lineHeight: 1.3 }}>
          {email.subject}
        </h2>

        <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start', marginBottom: '20px' }}>
          {/* Sender Avatar */}
          <div style={{
            width: '44px', height: '44px', borderRadius: '50%', flexShrink: 0,
            backgroundColor: `hsl(${(email.fromEmail?.charCodeAt(0) || 65) * 7 % 360}, 60%, 30%)`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '16px', fontWeight: 700, color: '#fff'
          }}>
            {(email.fromName || email.fromEmail || '?')[0].toUpperCase()}
          </div>

          {/* From & Meta */}
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc' }}>{email.fromName || email.fromEmail}</span>
              <span style={{ fontSize: '12px', color: '#64748b' }}>&lt;{email.fromEmail}&gt;</span>
              <span style={{ fontSize: '11px', color: '#475569', marginLeft: 'auto' }}>{formatDate(email.receivedAt)}</span>
            </div>
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
              To: {email.to}
              {email.cc && <span> · CC: {email.cc}</span>}
            </div>
          </div>
        </div>

        {/* Separator */}
        <div style={{ height: '1px', backgroundColor: 'rgba(255,255,255,0.08)', margin: '16px 0' }} />

        {/* Email Body */}
        <div
          style={{ fontSize: '14px', lineHeight: '1.7', color: '#cbd5e1', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
          dangerouslySetInnerHTML={email.bodyHtml
            ? {
              __html: email.bodyHtml.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
            }
            : undefined
          }
        >
          {!email.bodyHtml ? email.bodyText : undefined}
        </div>

        {/* Attachments */}
        {email.hasAttachments && email.attachments?.length > 0 && (
          <div style={{ marginTop: '20px', padding: '16px', backgroundColor: '#111827', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Paperclip size={12} /> {email.attachments.length} Attachment(s)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {email.attachments.map((att: any, idx: number) => (
                <div key={idx} style={{
                  display: 'flex', alignItems: 'center', gap: '8px',
                  padding: '8px 14px', backgroundColor: '#1e293b',
                  borderRadius: '8px', fontSize: '12px', color: '#94a3b8',
                  border: '1px solid rgba(255,255,255,0.08)'
                }}>
                  <Paperclip size={12} />
                  <span>{att.filename}</span>
                  <span style={{ color: '#475569' }}>({(att.size / 1024).toFixed(1)} KB)</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Separator */}
        <div style={{ height: '1px', backgroundColor: 'rgba(255,255,255,0.08)', margin: '24px 0' }} />

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={openReply}
            style={{ padding: '9px 18px', backgroundColor: '#1e3a5f', border: '1px solid rgba(59,130,246,0.3)', borderRadius: '8px', color: '#60a5fa', fontWeight: 600, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <CornerUpLeft size={14} /> Reply
          </button>
          <button
            onClick={openReplyAll}
            style={{ padding: '9px 18px', backgroundColor: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#94a3b8', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <CornerUpRight size={14} /> Reply All
          </button>
          <button
            onClick={openForward}
            style={{ padding: '9px 18px', backgroundColor: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#94a3b8', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Forward size={14} /> Forward
          </button>
          <button
            onClick={handleDelete}
            style={{ padding: '9px 18px', backgroundColor: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '8px', color: '#ef4444', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>

        {/* CRM Contact & WhatsApp Panel */}
        <div style={{ marginTop: '28px', padding: '20px', backgroundColor: '#111827', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '14px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Sender Info
          </div>

          {crmContact ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '50%', backgroundColor: 'rgba(52,211,153,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CheckCircle2 size={16} style={{ color: '#34d399' }} />
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#f8fafc' }}>{crmContact.name}</div>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>{crmContact.email}</div>
                  {crmContact.phone && <div style={{ fontSize: '12px', color: '#94a3b8' }}>📱 {crmContact.phone}</div>}
                </div>
              </div>
              {crmContact.phone && (
                <button
                  style={{ padding: '8px 16px', backgroundColor: 'rgba(37,211,102,0.15)', border: '1px solid rgba(37,211,102,0.3)', borderRadius: '8px', color: '#25d366', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                  onClick={() => showToastMsg('Opening WhatsApp chat...', 'success')}
                >
                  <MessageSquare size={14} /> Send WhatsApp
                </button>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <User size={16} style={{ color: '#64748b' }} />
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#f8fafc' }}>{email.fromName || 'Unknown'}</div>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>{email.fromEmail}</div>
                  <div style={{ fontSize: '11px', color: '#475569', marginTop: '2px' }}>Not in CRM contacts</div>
                </div>
              </div>
              <button
                onClick={handleAddToContacts}
                disabled={isAddingContact}
                style={{ padding: '8px 16px', backgroundColor: 'rgba(59,130,246,0.15)', border: '1px solid rgba(59,130,246,0.3)', borderRadius: '8px', color: '#60a5fa', fontSize: '12px', fontWeight: 600, cursor: isAddingContact ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <UserPlus size={14} /> {isAddingContact ? 'Adding...' : '+ Add to Contacts'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compose Modal for Reply/Forward */}
      <ComposeEmailModal
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        token={token}
        API_BASE={API_BASE}
        showToastMsg={showToastMsg}
        accounts={accounts}
        defaultAccountId={accountId}
        defaultTo={composeDefaults.to || ''}
        defaultSubject={composeDefaults.subject || ''}
        defaultBody={composeDefaults.body || ''}
        inReplyTo={composeDefaults.inReplyTo}
        references={composeDefaults.references}
        isReply={composeMode === 'reply' || composeMode === 'replyAll'}
        isForward={composeMode === 'forward'}
      />
    </div>
  );
};
