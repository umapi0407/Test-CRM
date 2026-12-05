import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, XCircle, Clock, Code, RefreshCw, ArrowLeft } from 'lucide-react';

interface EmailExecutionLogsModalProps {
  isOpen: boolean;
  onClose: () => void;
  workflowId?: string;
  token: string;
  API_BASE: string;
}

export const EmailExecutionLogsModal: React.FC<EmailExecutionLogsModalProps> = ({
  isOpen,
  onClose,
  workflowId,
  token,
  API_BASE
}) => {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedLog, setSelectedLog] = useState<any | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const url = workflowId
        ? `${API_BASE}/emails/logs?workflowId=${workflowId}`
        : `${API_BASE}/emails/logs`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setLogs(data.data || []);
        if (data.data?.length > 0) {
          setSelectedLog(data.data[0]);
        }
      }
    } catch (err) {
      console.error('Failed to fetch execution logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchLogs();
    }
  }, [isOpen, workflowId]);

  if (!isOpen) return null;

  return (
    <div
      className="logs-modal-overlay"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(6px)',
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px'
      }}
      onClick={onClose}
    >
      <div
        className="logs-modal-container"
        style={{
          width: '100%',
          maxWidth: '1000px',
          height: '85vh',
          backgroundColor: '#fbf9f5',
          border: '1px solid #cbd5e1',
          borderRadius: '16px',
          color: '#0f172a',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 20px 50px rgba(0,0,0,0.15)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="logs-header"
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#ffffff'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Clock size={18} style={{ color: '#10b981' }} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>Email Agent Execution Logs</h3>
              <span className="logs-header-subtitle" style={{ fontSize: '11px', color: '#64748b' }}>Step-by-step trigger & node execution history</span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              onClick={fetchLogs}
              style={{ padding: '6px 12px', fontSize: '12px', backgroundColor: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', color: '#0f172a', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> <span>Refresh</span>
            </button>
            <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}>
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="logs-body" style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* Left Column: Log List */}
          <div
            className={`logs-sidebar ${selectedLog ? 'has-selected' : ''}`}
            style={{ width: '360px', borderRight: '1px solid #e2e8f0', backgroundColor: '#fbf9f5', overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}
          >
            {logs.length === 0 ? (
              <div style={{ padding: '40px 16px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                No execution logs found yet.
              </div>
            ) : (
              logs.map((log) => {
                const isSelected = selectedLog?._id === log._id;
                const statusColor = log.status === 'SUCCESS' ? '#059669' : log.status === 'PARTIAL_SUCCESS' ? '#d97706' : '#dc2626';
                const statusBg = log.status === 'SUCCESS' ? '#d1fae5' : log.status === 'PARTIAL_SUCCESS' ? '#fef3c7' : '#fee2e2';
                return (
                  <div
                    key={log._id}
                    onClick={() => setSelectedLog(log)}
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      backgroundColor: isSelected ? '#ffffff' : '#f8fafc',
                      border: `1px solid ${isSelected ? '#2563eb' : '#e2e8f0'}`,
                      boxShadow: isSelected ? '0 2px 8px rgba(37,99,235,0.12)' : 'none',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '200px' }}>
                        {log.subject || log.workflowName || 'Email Event'}
                      </span>
                      <span style={{ fontSize: '10px', padding: '2px 8px', borderRadius: '12px', backgroundColor: statusBg, color: statusColor, fontWeight: 700 }}>
                        {log.status}
                      </span>
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      From: {log.senderEmail || log.senderName || 'Unknown'}
                    </div>
                    <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '4px' }}>
                      {new Date(log.executedAt).toLocaleString()}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Right Column: Log Details Viewer */}
          <div
            className={`logs-detail ${selectedLog ? 'has-selected' : ''}`}
            style={{ flex: 1, padding: '20px', backgroundColor: '#ffffff', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}
          >
            {/* Mobile Back Button */}
            <button
              className="logs-mobile-back-btn"
              onClick={() => setSelectedLog(null)}
              style={{ display: 'none', alignItems: 'center', gap: '6px', padding: '6px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', background: '#ffffff', color: '#0f172a', fontSize: '12px', fontWeight: 600, cursor: 'pointer', marginBottom: '12px', alignSelf: 'flex-start' }}
            >
              <ArrowLeft size={14} /> Back to Logs
            </button>
            {!selectedLog ? (
              <div style={{ margin: 'auto', color: '#64748b', fontSize: '13px' }}>Select an execution log from the list to view details.</div>
            ) : (
              <>
                {/* Summary Info Header */}
                <div style={{ backgroundColor: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a', marginBottom: '6px' }}>
                    {selectedLog.subject || 'Incoming Email Event'}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748b', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                    <span><strong style={{ color: '#0f172a' }}>Sender:</strong> {selectedLog.senderName} ({selectedLog.senderEmail})</span>
                    <span><strong style={{ color: '#0f172a' }}>Time:</strong> {new Date(selectedLog.executedAt).toLocaleString()}</span>
                  </div>
                  {selectedLog.errorMessage && (
                    <div style={{ marginTop: '10px', padding: '8px 12px', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', borderRadius: '6px', color: '#dc2626', fontSize: '12px', fontWeight: 600 }}>
                      <strong>Error:</strong> {selectedLog.errorMessage}
                    </div>
                  )}
                </div>

                {/* Extracted JSON Variables Section */}
                {selectedLog.extractedVariables && Object.keys(selectedLog.extractedVariables).length > 0 && (
                  <div style={{ backgroundColor: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#0284c7', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Code size={16} /> Extracted Variables (Code Node Output)
                    </div>
                    <pre style={{ margin: 0, padding: '10px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', color: '#059669', fontFamily: 'monospace', overflowX: 'auto' }}>
                      {JSON.stringify(selectedLog.extractedVariables, null, 2)}
                    </pre>
                  </div>
                )}

                {/* Step-by-Step Node Execution Logs */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>Step-by-Step Node Execution</div>
                  {(selectedLog.nodeLogs || []).map((node: any, idx: number) => {
                    const isOk = node.status === 'SUCCESS';
                    return (
                      <div
                        key={idx}
                        style={{
                          backgroundColor: '#ffffff',
                          padding: '12px 16px',
                          borderRadius: '10px',
                          border: '1px solid #e2e8f0',
                          borderLeft: `4px solid ${isOk ? '#10b981' : '#ef4444'}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '13px', color: '#0f172a' }}>
                            {isOk ? <CheckCircle2 size={16} style={{ color: '#10b981' }} /> : <XCircle size={16} style={{ color: '#ef4444' }} />}
                            {node.nodeName} ({node.nodeType})
                          </div>
                          <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '12px', backgroundColor: isOk ? '#d1fae5' : '#fee2e2', color: isOk ? '#059669' : '#dc2626', fontWeight: 700 }}>
                            {node.status}
                          </span>
                        </div>

                        {node.error && (
                          <div style={{ fontSize: '11px', color: '#dc2626', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', padding: '6px 10px', borderRadius: '6px', marginTop: '4px', fontWeight: 600 }}>
                            {node.error}
                          </div>
                        )}

                        {node.output && (
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            <strong style={{ color: '#0f172a' }}>Output:</strong> {typeof node.output === 'object' ? JSON.stringify(node.output) : String(node.output)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
