import React, { useState } from 'react';
import { ShoppingBag, X, Send } from 'lucide-react';

interface CatalogMessageBuilderProps {
  isOpen: boolean;
  onClose: () => void;
  selectedContactPhone: string;
  catalogId: string;
  token: string;
  apiBase: string;
  onSuccess: () => void;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const CatalogMessageBuilder: React.FC<CatalogMessageBuilderProps> = ({
  isOpen,
  onClose,
  selectedContactPhone,
  catalogId,
  token,
  apiBase,
  onSuccess,
  showToastMsg
}) => {
  const [bodyText, setBodyText] = useState('Check out our complete product catalog!');
  const [footerText, setFooterText] = useState('Powered by Intency CRM');
  const [thumbnailSku, setThumbnailSku] = useState('');
  const [isSending, setIsSending] = useState(false);

  if (!isOpen) return null;

  const handleSend = async () => {
    if (!bodyText.trim()) {
      showToastMsg('Please enter body text.', 'error');
      return;
    }

    if (bodyText.length > 1024) {
      showToastMsg('Body text cannot exceed 1024 characters.', 'error');
      return;
    }

    if (footerText && footerText.length > 60) {
      showToastMsg('Footer text cannot exceed 60 characters.', 'error');
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch(`${apiBase}/whatsapp/catalog-message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: selectedContactPhone,
          catalogId,
          bodyText,
          footerText: footerText || undefined,
          thumbnailRetailerId: thumbnailSku.trim() || undefined
        })
      });

      const data = await res.json();
      if (res.ok) {
        showToastMsg('Catalog Message sent successfully!', 'success');
        onSuccess();
        onClose();
      } else {
        showToastMsg(data.error || 'Failed to send catalog message.', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Network error.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="modal-overlay" style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.4)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, backdropFilter: 'blur(4px)'
    }}>
      <div style={{
        width: '90%', maxWidth: '520px', borderRadius: '16px',
        background: '#ffffff', border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ShoppingBag size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0 }}>Send Catalog Message</h3>
              <span style={{ fontSize: '12px', color: '#64748b' }}>Interactive catalog button link</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}>
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '6px' }}>
              BODY TEXT (Max 1024 chars)
            </label>
            <textarea
              rows={4}
              value={bodyText}
              onChange={e => setBodyText(e.target.value)}
              placeholder="e.g. Check out our complete store catalog..."
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', outline: 'none' }}
            />
            <div style={{ fontSize: '11px', color: bodyText.length > 1024 ? '#ef4444' : '#94a3b8', textAlign: 'right', marginTop: '2px' }}>
              {bodyText.length} / 1024
            </div>
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '6px' }}>
              FOOTER TEXT (Optional - Max 60 chars)
            </label>
            <input
              type="text"
              value={footerText}
              onChange={e => setFooterText(e.target.value)}
              placeholder="e.g. Click below to open shop"
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
            />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '6px' }}>
              THUMBNAIL PRODUCT SKU (Optional)
            </label>
            <input
              type="text"
              value={thumbnailSku}
              onChange={e => setThumbnailSku(e.target.value)}
              placeholder="e.g. SKU1001"
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div style={{ padding: '14px 20px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button onClick={onClose} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={isSending}
            style={{
              padding: '8px 18px', borderRadius: '8px', border: 'none', background: '#10b981', color: '#ffffff',
              fontSize: '13px', fontWeight: 600, cursor: isSending ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '6px'
            }}
          >
            <Send size={15} />
            {isSending ? 'Sending...' : 'Send Catalog Message'}
          </button>
        </div>
      </div>
    </div>
  );
};
