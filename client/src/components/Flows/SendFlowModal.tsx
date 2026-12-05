import React, { useState, useEffect } from 'react';
import { X, Send, RefreshCw, Smartphone } from 'lucide-react';
import type { WhatsAppFlow } from './FlowsPanel';

interface SendFlowModalProps {
  isOpen: boolean;
  onClose: () => void;
  contactPhone: string;
  contactName?: string;
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onFlowSent?: (msgRecord?: any) => void;
}

export const SendFlowModal: React.FC<SendFlowModalProps> = ({
  isOpen,
  onClose,
  contactPhone,
  contactName,
  token,
  API_BASE,
  showToastMsg,
  onFlowSent
}) => {
  const [flows, setFlows] = useState<WhatsAppFlow[]>([]);
  const [selectedFlowId, setSelectedFlowId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const [customHeader, setCustomHeader] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [customCta, setCustomCta] = useState('');

  useEffect(() => {
    if (isOpen) {
      fetchFlows();
    }
  }, [isOpen]);

  const fetchFlows = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/flows/native`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.flows) {
        // Only show published flows or all flows with published first
        const publishedFlows = data.flows.filter((f: WhatsAppFlow) => f.status === 'PUBLISHED');
        setFlows(publishedFlows.length > 0 ? publishedFlows : data.flows);
        if (publishedFlows.length > 0) {
          selectFlow(publishedFlows[0]);
        } else if (data.flows.length > 0) {
          selectFlow(data.flows[0]);
        }
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to load flows', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const selectFlow = (flow: WhatsAppFlow) => {
    setSelectedFlowId(flow._id || '');
    setCustomHeader(flow.headerText || flow.title || 'Basic Information');
    setCustomBody(flow.bodyText || 'Please tap below to provide your details.');
    setCustomCta(flow.ctaText || 'Open Form');
  };

  const handleSend = async () => {
    const chosenFlow = flows.find(f => f._id === selectedFlowId);
    if (!chosenFlow) {
      showToastMsg('Please select a form to send', 'warning');
      return;
    }

    if (chosenFlow.status !== 'PUBLISHED') {
      showToastMsg('This form has not been published to Meta yet. Please publish it in WhatsApp Flows tab first.', 'warning');
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch(`${API_BASE}/flows/native/${chosenFlow._id}/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: contactPhone,
          customHeader,
          customBody,
          customCta
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to send WhatsApp Flow');
      }

      showToastMsg(`🚀 Form "${chosenFlow.title}" sent successfully!`, 'success');
      if (onFlowSent && data.messageRecord) {
        onFlowSent(data.messageRecord);
      }
      onClose();
    } catch (err: any) {
      showToastMsg(err.message, 'error');
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(15, 23, 42, 0.75)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 10000,
      padding: '20px'
    }}>
      <div style={{
        background: 'var(--bg-main, #ffffff)',
        borderRadius: '20px',
        width: '100%',
        maxWidth: '560px',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--border-color, #e2e8f0)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: '#00a884', color: '#fff', padding: '6px', borderRadius: '8px', display: 'flex' }}>
              <Smartphone size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                Send WhatsApp In-App Form
              </h3>
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                Recipient: {contactName ? `${contactName} (${contactPhone})` : `+${contactPhone}`}
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{ border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
              <RefreshCw size={24} className="spin" style={{ margin: '0 auto 8px auto' }} />
              <p>Loading available forms...</p>
            </div>
          ) : flows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px', background: '#f8fafc', borderRadius: '12px' }}>
              <p style={{ margin: '0 0 8px 0', fontSize: '14px', fontWeight: 600 }}>No Forms Available</p>
              <p style={{ margin: 0, fontSize: '12.5px', color: '#64748b' }}>
                Please create and publish a form in the <strong>WhatsApp Flows</strong> tab first.
              </p>
            </div>
          ) : (
            <>
              {/* Select Form */}
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                  Select Form to Send *
                </label>
                <select
                  className="form-control"
                  value={selectedFlowId}
                  onChange={e => {
                    const fl = flows.find(f => f._id === e.target.value);
                    if (fl) selectFlow(fl);
                  }}
                  style={{ fontSize: '13px', padding: '9px 12px' }}
                >
                  {flows.map(fl => (
                    <option key={fl._id} value={fl._id}>
                      {fl.title || fl.name} ({fl.status === 'PUBLISHED' ? '✅ Published' : '⚠️ Draft'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Card Text Customization */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Header Title
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={customHeader}
                    onChange={e => setCustomHeader(e.target.value)}
                    placeholder="Basic Information"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Button Label
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={customCta}
                    onChange={e => setCustomCta(e.target.value)}
                    placeholder="Open Form"
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Body Message
                </label>
                <textarea
                  className="form-control"
                  rows={2}
                  value={customBody}
                  onChange={e => setCustomBody(e.target.value)}
                  placeholder="Please tap below to provide your details."
                />
              </div>

              {/* Chat Card Preview */}
              <div style={{
                background: '#0b141a',
                padding: '16px',
                borderRadius: '12px',
                display: 'flex',
                justifyContent: 'center'
              }}>
                <div style={{
                  background: '#005c4b',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  width: '100%',
                  maxWidth: '300px',
                  color: '#e9edef',
                  boxShadow: '0 2px 5px rgba(0,0,0,0.2)'
                }}>
                  <div style={{ fontWeight: 700, fontSize: '13.5px', marginBottom: '4px' }}>
                    {customHeader || 'Basic Information'}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#e9edef', marginBottom: '10px', lineHeight: 1.4 }}>
                    {customBody || 'Please tap below to provide your details.'}
                  </div>
                  <div style={{
                    background: '#111b21',
                    color: '#00a884',
                    padding: '8px',
                    borderRadius: '8px',
                    textAlign: 'center',
                    fontWeight: 700,
                    fontSize: '13px',
                    border: '1px solid rgba(0, 168, 132, 0.4)'
                  }}>
                    🔘 {customCta || 'Open Form'}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '14px 20px',
          borderTop: '1px solid var(--border-color, #e2e8f0)',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '10px'
        }}>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
            style={{ padding: '8px 16px', borderRadius: '8px' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={isSending || flows.length === 0}
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 20px', borderRadius: '8px', background: '#00a884', border: 'none', fontWeight: 600 }}
          >
            <Send size={14} /> {isSending ? 'Sending Form...' : 'Send WhatsApp Form'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SendFlowModal;
