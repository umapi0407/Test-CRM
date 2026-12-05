import React, { useState, useEffect, useRef } from 'react';
import { fetchJsonWithCache } from '../../../utils/clientCache';
import {
  Send,
  Paperclip,
  Check,
  CheckCheck,
  AlertTriangle,
  Clock,
  File,
  X,
  Loader2,
  Megaphone
} from 'lucide-react';
import { AdsInformationCard } from './AdsInformationCard';
import { AdsCustomerDetails } from './AdsCustomerDetails';
import type {
  AdResponseItemData,
  AdResponseStatus,
  AdTeamMember,
  MessageItem,
  ServiceWindowStatus
} from '../types';

interface AdsConversationPanelProps {
  response: AdResponseItemData;
  token: string | null;
  apiBase: string;
  socket?: any;
  teamMembers: AdTeamMember[];
  onUpdateStatus: (responseId: string, status: AdResponseStatus) => void;
  onAssign: (responseId: string, assignedTo: string | null) => void;
  onMarkRead: (responseId: string) => void;
  onClose?: () => void;
}

export const AdsConversationPanel: React.FC<AdsConversationPanelProps> = ({
  response,
  token,
  apiBase,
  socket,
  teamMembers,
  onUpdateStatus,
  onAssign,
  onMarkRead
}) => {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(true);
  const [inputText, setInputText] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [serviceWindow, setServiceWindow] = useState<ServiceWindowStatus>({
    isWindowOpen: true,
    windowExpiresAt: null,
    secondsRemaining: 86400
  });

  // Template sending modal state
  const [templates, setTemplates] = useState<any[]>([]);
  const [showTemplateModal, setShowTemplateModal] = useState<boolean>(false);
  const [selectedTemplate, setSelectedTemplate] = useState<any>(null);
  const [isSendingTemplate, setIsSendingTemplate] = useState<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = (smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  };

  // Fetch conversation history and service window
  const fetchConversation = async () => {
    if (!token || !response._id) return;
    try {
      setIsLoadingMessages(true);
      const res = await fetch(`${apiBase}/ads-responses/${response._id}/conversation`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success && json.data) {
        setMessages(json.data.messages || []);
        if (json.data.serviceWindow) {
          setServiceWindow(json.data.serviceWindow);
        }
      }
    } catch (err) {
      console.error('[ADS CONVERSATION FETCH ERROR]', err);
    } finally {
      setIsLoadingMessages(false);
      setTimeout(() => scrollToBottom(false), 50);
    }
  };

  // Fetch approved templates for window-expired fallback (shared via client cache)
  const fetchTemplates = async () => {
    if (!token) return;
    try {
      const endpoint = `${apiBase}/templates`;
      const json = await fetchJsonWithCache(
        `templates:${endpoint}:${token}`,
        async () => {
          const res = await fetch(endpoint, {
            headers: { Authorization: `Bearer ${token}` }
          });
          return res.ok ? await res.json() : null;
        },
        60_000
      );
      if (Array.isArray(json)) {
        setTemplates(json.filter((t: any) => t.status === 'APPROVED' || t.metaStatus === 'APPROVED'));
      }
    } catch (e) {
      console.warn('[TEMPLATES FETCH ERROR]', e);
    }
  };

  useEffect(() => {
    fetchConversation();
    fetchTemplates();
    onMarkRead(response._id);
  }, [response._id]);

  // Real-time message & status listeners
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: MessageItem) => {
      const cleanPhone = (response.contactPhone || '').replace(/\D/g, '');
      const incomingPhone = (msg.contactPhone || '').replace(/\D/g, '');

      if (cleanPhone === incomingPhone) {
        setMessages(prev => {
          const exists = prev.some(m => m._id === msg._id || (m.metaMessageId && m.metaMessageId === msg.metaMessageId));
          if (exists) return prev;
          return [...prev, msg];
        });
        setTimeout(() => scrollToBottom(true), 50);

        if (msg.direction === 'INCOMING') {
          // Re-evaluate service window
          setServiceWindow({
            isWindowOpen: true,
            windowExpiresAt: new Date(Date.now() + 86400000).toISOString(),
            secondsRemaining: 86400
          });
          onMarkRead(response._id);
        }
      }
    };

    const handleStatusUpdate = (msg: MessageItem) => {
      setMessages(prev =>
        prev.map(m => {
          if (m._id === msg._id || (m.metaMessageId && m.metaMessageId === msg.metaMessageId)) {
            return { ...m, status: msg.status };
          }
          return m;
        })
      );
    };

    socket.on('new_message', handleNewMessage);
    socket.on('message_status_update', handleStatusUpdate);

    return () => {
      socket.off('new_message', handleNewMessage);
      socket.off('message_status_update', handleStatusUpdate);
    };
  }, [socket, response.contactPhone]);

  // Send message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() && !selectedFile) return;
    if (inputText.length > 4000) return;
    if (isSending || !token) return;

    try {
      setIsSending(true);
      const textToSend = inputText.trim();
      const fileToSend = selectedFile;
      setInputText('');
      setSelectedFile(null);

      let payload: any = {
        phone: response.contactPhone,
        text: textToSend
      };

      if (fileToSend) {
        const reader = new FileReader();
        const base64Promise = new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(fileToSend);
        });

        const base64File = await base64Promise;
        payload.file = base64File;
        payload.fileName = fileToSend.name;
      }

      const res = await fetch(`${apiBase}/messages/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const json = await res.json();
      if (json.status === 'success' && json.message) {
        setMessages(prev => [...prev, json.message]);
        setTimeout(() => scrollToBottom(true), 50);
      } else {
        alert(json.error || 'Failed to send message');
      }
    } catch (err: any) {
      console.error('[SEND MESSAGE ERROR]', err);
      alert(err.message || 'Error sending message');
    } finally {
      setIsSending(false);
    }
  };

  // Send approved template
  const handleSendTemplate = async (template: any) => {
    if (!token || !template) return;
    try {
      setIsSendingTemplate(true);
      const res = await fetch(`${apiBase}/messages/send-template`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: response.contactPhone,
          templateId: template._id || template.templateId,
          bodyParams: []
        })
      });

      const json = await res.json();
      if (json.status === 'success') {
        setShowTemplateModal(false);
        fetchConversation();
      } else {
        alert(json.error || 'Failed to send template message');
      }
    } catch (err: any) {
      alert(err.message || 'Failed to send template message');
    } finally {
      setIsSendingTemplate(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '16px',
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: '600px',
        overflow: 'hidden',
        boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
      }}
    >
      {/* Header Panel */}
      <div style={{ padding: '16px 20px 0 20px' }}>
        <AdsCustomerDetails
          response={response}
          teamMembers={teamMembers}
          onUpdateStatus={status => onUpdateStatus(response._id, status)}
          onAssign={assignedTo => onAssign(response._id, assignedTo)}
        />

        <AdsInformationCard response={response} />
      </div>

      {/* Message History Thread */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px 20px',
          background: '#efe8dd',
          backgroundImage: 'radial-gradient(#d5cdc1 1px, transparent 1px)',
          backgroundSize: '16px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        {isLoadingMessages ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            <Loader2 size={24} className="animate-spin" color="#1e4d3b" style={{ margin: 'auto' }} />
            <div style={{ fontSize: '13px', marginTop: '8px' }}>Loading conversation history...</div>
          </div>
        ) : messages.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
            No messages recorded in this conversation yet.
          </div>
        ) : (
          messages.map(msg => {
            const isOutgoing = msg.direction === 'OUTGOING';
            const hasReferral = msg.referral?.source_type === 'ad' || msg.isAdResponse;

            return (
              <div
                key={msg._id}
                style={{
                  display: 'flex',
                  justifyContent: isOutgoing ? 'flex-end' : 'flex-start'
                }}
              >
                <div
                  style={{
                    maxWidth: '75%',
                    borderRadius: '14px',
                    borderTopRightRadius: isOutgoing ? '4px' : '14px',
                    borderTopLeftRadius: !isOutgoing ? '4px' : '14px',
                    padding: '10px 14px',
                    background: isOutgoing ? '#c7ebd1' : '#ffffff',
                    color: '#1e293b',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                    fontSize: '13.5px',
                    lineHeight: 1.45,
                    wordBreak: 'break-word',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}
                >
                  {/* Originating Ad Badge on First Message */}
                  {hasReferral && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        background: 'rgba(30, 77, 59, 0.1)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1e4d3b',
                        marginBottom: '4px'
                      }}
                    >
                      <Megaphone size={12} />
                      {msg.referral?.headline
                        ? `Ad: "${msg.referral.headline}"`
                        : 'Click-to-WhatsApp Ad Referral'}
                    </div>
                  )}

                  {/* File / Media Preview */}
                  {msg.fileUrl && (
                    <div style={{ marginBottom: '4px' }}>
                      {msg.type === 'IMAGE' ? (
                        <img
                          src={msg.fileUrl}
                          alt="Attachment"
                          style={{ maxWidth: '100%', borderRadius: '8px', maxHeight: '220px', objectFit: 'cover' }}
                        />
                      ) : (
                        <a
                          href={msg.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            color: '#1e4d3b',
                            fontWeight: 600,
                            textDecoration: 'underline'
                          }}
                        >
                          <File size={16} />
                          {msg.fileName || 'View Attachment'}
                        </a>
                      )}
                    </div>
                  )}

                  {/* Message Text Content */}
                  <div>{msg.content}</div>

                  {/* Message Timestamp & Checkmarks */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      gap: '4px',
                      fontSize: '11px',
                      color: '#64748b',
                      marginTop: '2px'
                    }}
                  >
                    <span>
                      {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {isOutgoing && (
                      <span>
                        {msg.status === 'READ' ? (
                          <CheckCheck size={14} color="#3b82f6" />
                        ) : msg.status === 'DELIVERED' ? (
                          <CheckCheck size={14} color="#64748b" />
                        ) : msg.status === 'SENT' ? (
                          <Check size={14} color="#64748b" />
                        ) : msg.status === 'FAILED' ? (
                          <AlertTriangle size={14} color="#ef4444" />
                        ) : (
                          <Clock size={12} color="#94a3b8" />
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* WhatsApp 24-Hour Customer Service Window Alert or Reply Box */}
      <div style={{ padding: '12px 18px', background: '#ffffff', borderTop: '1px solid #e2e8f0' }}>
        {!serviceWindow.isWindowOpen ? (
          <div
            style={{
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '12px',
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle size={18} color="#ef4444" />
              <span style={{ fontSize: '13px', color: '#991b1b', fontWeight: 600 }}>
                24-Hour customer service window has expired.
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowTemplateModal(true)}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                background: '#1e4d3b',
                color: '#ffffff',
                border: 'none',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Send Template Message
            </button>
          </div>
        ) : (
          <form onSubmit={handleSendMessage} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {selectedFile && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 12px',
                  background: '#f1f5f9',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#334155'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Paperclip size={14} />
                  <span>{selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  background: 'none',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  width: '38px',
                  height: '38px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#64748b'
                }}
                title="Attach Document / Media"
              >
                <Paperclip size={18} />
              </button>

              <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="text"
                  maxLength={4000}
                  placeholder="Type your WhatsApp reply..."
                  value={inputText}
                  onChange={e => setInputText(e.target.value.slice(0, 4000))}
                  style={{
                    flex: 1,
                    padding: '10px 14px',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '13.5px',
                    outline: 'none',
                    background: '#f8fafc',
                    color: '#0f172a'
                  }}
                />
                {inputText.length > 0 && (
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 500,
                      whiteSpace: 'nowrap',
                      color: inputText.length >= 4000 ? '#dc2626' : inputText.length >= 3600 ? '#d97706' : '#64748b'
                    }}
                  >
                    {inputText.length}/4000
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={isSending || (!inputText.trim() && !selectedFile)}
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  background: '#1e4d3b',
                  color: '#ffffff',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: isSending || (!inputText.trim() && !selectedFile) ? 'not-allowed' : 'pointer',
                  opacity: isSending || (!inputText.trim() && !selectedFile) ? 0.5 : 1
                }}
                title="Send WhatsApp Message"
              >
                {isSending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Template Selection Modal */}
      {showTemplateModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px'
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              maxWidth: '500px',
              width: '100%',
              padding: '22px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>
                Select Approved WhatsApp Template
              </h3>
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ margin: 0, fontSize: '13px', color: '#64748b', lineHeight: 1.4 }}>
              Choose a Meta-approved message template to re-engage with this customer outside the 24-hour service window.
            </p>

            <div style={{ maxHeight: '280px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {templates.length === 0 ? (
                <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
                  No approved templates found in your WhatsApp account.
                </div>
              ) : (
                templates.map(tpl => (
                  <div
                    key={tpl._id}
                    onClick={() => setSelectedTemplate(tpl)}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: selectedTemplate?._id === tpl._id ? '2px solid #1e4d3b' : '1px solid #e2e8f0',
                      background: selectedTemplate?._id === tpl._id ? '#f0fdf4' : '#fafafa',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0f172a' }}>
                      {tpl.name}
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                      Category: {tpl.category || 'MARKETING'} • Language: {tpl.language || 'en'}
                    </div>
                    {tpl.components?.find((c: any) => c.type === 'BODY')?.text && (
                      <div style={{ fontSize: '12px', color: '#475569', marginTop: '6px', fontStyle: 'italic' }}>
                        "{tpl.components.find((c: any) => c.type === 'BODY').text}"
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#f1f5f9',
                  color: '#475569',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={!selectedTemplate || isSendingTemplate}
                onClick={() => handleSendTemplate(selectedTemplate)}
                style={{
                  padding: '8px 18px',
                  borderRadius: '8px',
                  background: '#1e4d3b',
                  color: '#ffffff',
                  border: 'none',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: !selectedTemplate || isSendingTemplate ? 'not-allowed' : 'pointer',
                  opacity: !selectedTemplate || isSendingTemplate ? 0.5 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                {isSendingTemplate ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                Send Template
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

