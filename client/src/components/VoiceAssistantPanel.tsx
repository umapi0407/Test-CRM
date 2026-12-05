import React, { useState, useEffect, useCallback } from 'react';
import {
  Mic,
  ShieldCheck,
  RefreshCw,
  Save,
  Clock,
  Key,
  Eye,
  EyeOff,
  Trash2,
  Phone
} from 'lucide-react';

interface VoiceAssistantPanelProps {
  currentUser: any;
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const VoiceAssistantPanel: React.FC<VoiceAssistantPanelProps> = ({
  currentUser,
  token,
  API_BASE,
  showToastMsg
}) => {
  const isOwner = currentUser?.role === 'user';

  const [enabled, setEnabled] = useState<boolean>(false);
  const [openaiApiKey, setOpenaiApiKey] = useState<string>('');
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [hasApiKey, setHasApiKey] = useState<boolean>(false);
  const [maskedApiKey, setMaskedApiKey] = useState<string>('');
  const [authorizedUsers, setAuthorizedUsers] = useState<string[]>([]);
  const [authorizedPhones, setAuthorizedPhones] = useState<string[]>([]);
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const totalAuthorizedCount = authorizedUsers.length + authorizedPhones.length;

  // Fetch Voice Assistant configuration & audit logs
  const fetchConfig = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/team/voice-assistant`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setEnabled(data.data.enabled === true);
        setHasApiKey(!!data.data.hasApiKey);
        setMaskedApiKey(data.data.maskedApiKey || '');
        setOpenaiApiKey(data.data.hasApiKey ? 'KEEP_CURRENT' : '');
        setAuthorizedUsers(data.data.authorizedUsers || []);
        setAuthorizedPhones(data.data.authorizedPhones || []);
        setTeamMembers(data.data.members || []);
        setLogs(data.data.logs || []);
      } else {
        showToastMsg(data.message || 'Failed to load Voice Assistant settings', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error connecting to server', 'error');
    } finally {
      if (isInitial) setLoading(false);
    }
  }, [API_BASE, token, showToastMsg]);

  useEffect(() => {
    fetchConfig(true);
  }, [fetchConfig]);

  // Remove Custom Authorized Phone Number
  const handleRemoveCustomPhone = (phoneToRemove: string, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (!isOwner) return;
    setAuthorizedPhones((prev) => prev.filter((p) => p !== phoneToRemove));
  };

  // Toggle user authorization checkbox with Max 2 Total Limit
  const handleToggleUserAuth = (userId: string) => {
    if (!isOwner) return;

    if (authorizedUsers.includes(userId)) {
      setAuthorizedUsers((prev) => prev.filter((id) => id !== userId));
    } else {
      if (totalAuthorizedCount >= 2) {
        showToastMsg('Strict Security Limit: You can authorize a maximum of 2 numbers/users total.', 'warning');
        return;
      }
      setAuthorizedUsers((prev) => [...prev, userId]);
    }
  };

  // Save Settings (Owner only)
  const handleSaveConfig = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) e.preventDefault();
    if (!isOwner) return;

    if (enabled && !hasApiKey && (!openaiApiKey || !openaiApiKey.trim() || openaiApiKey === 'KEEP_CURRENT')) {
      showToastMsg('OpenAI API Key is required. Please enter a valid OpenAI API key to enable the Voice Assistant.', 'error');
      return;
    }

    if (totalAuthorizedCount > 2) {
      showToastMsg('Strict Limit: Maximum 2 authorized numbers/users allowed total.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch(`${API_BASE}/team/voice-assistant`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          enabled,
          openaiApiKey,
          authorizedUsers,
          authorizedPhones
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToastMsg('Voice Assistant settings saved successfully!', 'success');
        if (data.data) {
          if (Array.isArray(data.data.authorizedUsers)) setAuthorizedUsers(data.data.authorizedUsers);
          if (Array.isArray(data.data.authorizedPhones)) setAuthorizedPhones(data.data.authorizedPhones);
          if (data.data.hasApiKey !== undefined) setHasApiKey(!!data.data.hasApiKey);
          if (data.data.maskedApiKey !== undefined) setMaskedApiKey(data.data.maskedApiKey);
          if (data.data.enabled !== undefined) setEnabled(data.data.enabled === true);
        }
        fetchConfig(false);
      } else {
        showToastMsg(data.message || 'Failed to save settings', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error saving settings', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const formatLogDate = (dateStr: string) => {
    if (!dateStr) return 'N/A';
    const d = new Date(dateStr);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  };

  return (
    <div style={{ width: '100%', padding: '4px 0' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--text-main, #1e293b)' }}>
            WhatsApp Voice Task Assistant
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '13.5px', color: 'var(--text-muted, #64748b)' }}>
            Configure custom OpenAI API key and authorize up to 2 specific numbers for task voice queries.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button
            onClick={() => fetchConfig(false)}
            style={{
              padding: '8px 14px',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              borderRadius: '8px',
              border: '1px solid rgba(0, 0, 0, 0.12)',
              background: '#ffffff',
              color: '#475569',
              cursor: 'pointer',
              fontWeight: 500
            }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>

          {isOwner && (
            <button
              onClick={handleSaveConfig}
              disabled={isSaving}
              style={{
                padding: '8px 18px',
                fontSize: '13.5px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                borderRadius: '8px',
                border: 'none',
                background: 'var(--accent-primary, #1e4d3b)',
                color: '#ffffff',
                cursor: 'pointer',
                fontWeight: 600,
                boxShadow: '0 2px 6px rgba(30, 77, 59, 0.25)',
                opacity: isSaving ? 0.7 : 1
              }}
            >
              <Save size={15} />
              {isSaving ? 'Saving...' : 'Save Settings'}
            </button>
          )}
        </div>
      </div>

      {/* Security Info Banner */}
      <div
        style={{
          background: '#f0fdf4',
          border: '1px solid #bbf7d0',
          borderRadius: '10px',
          padding: '16px',
          marginBottom: '20px',
          display: 'flex',
          gap: '12px',
          alignItems: 'flex-start'
        }}
      >
        <ShieldCheck size={20} color="#166534" style={{ flexShrink: 0, marginTop: '2px' }} />
        <div style={{ fontSize: '13.5px', color: '#14532d', lineHeight: '1.5' }}>
          <strong>Zero Customer Data Leakage Guarantee:</strong> Voice queries coming from any un-authorized customer number are <strong>100% skipped and ignored</strong>. Only voice notes from your authorized numbers (max 2) are processed using your workspace's OpenAI API key.
        </div>
      </div>

      {loading ? (
        <div style={{ padding: '50px', textAlign: 'center', color: '#64748b', background: '#ffffff', borderRadius: '10px', border: '1px solid rgba(0,0,0,0.08)' }}>
          <RefreshCw size={24} className="spinning-icon" style={{ marginBottom: '12px', color: 'var(--accent-primary, #1e4d3b)' }} />
          <div style={{ fontSize: '14px', fontWeight: 500 }}>Loading Voice Assistant configuration...</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Status & Custom OpenAI API Key Card */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              padding: '20px',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '10px',
                    background: enabled ? 'rgba(30, 77, 59, 0.1)' : '#f1f5f9',
                    color: enabled ? 'var(--accent-primary, #1e4d3b)' : '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingLeft: "11px"
                  }}
                >
                  <Mic size={22} />
                </div>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>
                    Voice Assistant Status
                  </div>
                  <div style={{ fontSize: '13px', color: '#64748b', marginTop: '2px' }}>
                    {enabled ? 'Active (Processing authorized voice queries)' : 'Disabled for workspace'}
                  </div>
                </div>
              </div>

              {isOwner && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', userSelect: 'none' }}>
                  <span style={{ fontSize: '14px', fontWeight: 600, color: enabled ? '#166534' : '#64748b' }}>
                    {enabled ? 'ENABLED' : 'DISABLED'}
                  </span>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => {
                      if (e.target.checked && !hasApiKey && (!openaiApiKey || !openaiApiKey.trim() || openaiApiKey === 'KEEP_CURRENT')) {
                        showToastMsg('Please enter your OpenAI API key before enabling the assistant.', 'warning');
                        return;
                      }
                      setEnabled(e.target.checked);
                    }}
                    style={{ width: '20px', height: '20px', accentColor: 'var(--accent-primary, #1e4d3b)', cursor: 'pointer' }}
                  />
                </label>
              )}
            </div>

            {/* Custom OpenAI API Key Field */}
            <div style={{ borderTop: '1px solid rgba(0,0,0,0.06)', paddingTop: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ fontSize: '14px', fontWeight: 600, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Key size={16} color="var(--accent-primary, #1e4d3b)" />
                  Workspace OpenAI API Key
                </label>

                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: '3px 10px',
                    borderRadius: '12px',
                    background: hasApiKey ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                    color: hasApiKey ? '#059669' : '#d97706',
                    border: `1px solid ${hasApiKey ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`
                  }}
                >
                  {hasApiKey ? `API Key Configured (${maskedApiKey})` : 'API Key Required'}
                </span>
              </div>

              <p style={{ fontSize: '12.5px', color: '#64748b', margin: '0 0 10px' }}>
                Enter your OpenAI API key to process voice notes and execute task queries for your workspace.
              </p>

              {isOwner ? (
                <div style={{ position: 'relative', maxWidth: '520px' }}>
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    placeholder={hasApiKey ? 'Enter new API key (or leave unchanged)...' : 'sk-proj-...'}
                    value={openaiApiKey === 'KEEP_CURRENT' ? '' : openaiApiKey}
                    onChange={(e) => setOpenaiApiKey(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 40px 10px 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(0,0,0,0.15)',
                      fontSize: '13.5px',
                      background: '#ffffff',
                      color: '#1e293b'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748b',
                      cursor: 'pointer'
                    }}
                  >
                    {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              ) : (
                <div style={{ fontSize: '13px', color: '#64748b' }}>
                  {hasApiKey ? `Configured by workspace owner (${maskedApiKey})` : 'Not configured'}
                </div>
              )}
            </div>
          </div>

          {/* Authorized Numbers & Users Card (Max 2 Total) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              padding: '20px',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <ShieldCheck size={20} color="var(--accent-primary, #1e4d3b)" />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>
                  Authorized Phone Numbers (Max 2 Total)
                </h3>
              </div>

              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '4px 12px',
                  borderRadius: '20px',
                  background: totalAuthorizedCount >= 2 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(30, 77, 59, 0.1)',
                  color: totalAuthorizedCount >= 2 ? '#dc2626' : 'var(--accent-primary, #1e4d3b)',
                  border: `1px solid ${totalAuthorizedCount >= 2 ? 'rgba(239, 68, 68, 0.3)' : 'rgba(30, 77, 59, 0.2)'}`
                }}
              >
                Authorized Total: {totalAuthorizedCount} / 2 Maximum
              </span>
            </div>

            <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 16px' }}>
              For add phone nubmers check workspace team members below. Only voice notes from these authorized numbers will be answered. All external customer voice notes will be <strong>skipped and ignored</strong>.
            </p>

            {/* SECTION 1: Add Custom Phone Number Input Field */}
            {/* {isOwner && (
              <div style={{ background: '#f8fafc', padding: '14px 16px', borderRadius: '8px', border: '1px solid rgba(0,0,0,0.06)', marginBottom: '18px' }}>
                <label style={{ fontSize: '13.5px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '8px' }}>
                  Add Custom Phone Number to Authorize:
                </label>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
                    <Phone size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    <input
                      type="text"
                      placeholder="e.g. +91 98765 43210 or 919876543210"
                      value={newCustomPhone}
                      onChange={(e) => setNewCustomPhone(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomPhone(e);
                        }
                      }}
                      disabled={totalAuthorizedCount >= 2}
                      style={{
                        width: '100%',
                        padding: '9px 12px 9px 36px',
                        borderRadius: '8px',
                        border: '1px solid rgba(0,0,0,0.15)',
                        fontSize: '13.5px',
                        background: '#ffffff',
                        color: '#1e293b'
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddCustomPhone}
                    disabled={totalAuthorizedCount >= 2 || !newCustomPhone.trim()}
                    style={{
                      padding: '9px 16px',
                      fontSize: '13px',
                      fontWeight: 600,
                      borderRadius: '8px',
                      border: 'none',
                      background: totalAuthorizedCount >= 2 ? '#cbd5e1' : 'var(--accent-primary, #1e4d3b)',
                      color: '#ffffff',
                      cursor: totalAuthorizedCount >= 2 ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <Plus size={15} />
                    Add Number
                  </button>
                </div>
              </div>
            )} */}

            {/* SECTION 2: List of Custom Added Phone Numbers */}
            {authorizedPhones.length > 0 && (
              <div style={{ marginBottom: '18px' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '8px' }}>
                  Custom Authorized Phone Numbers:
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {authorizedPhones.map((phoneStr) => (
                    <div
                      key={phoneStr}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '6px 12px',
                        borderRadius: '20px',
                        background: '#f0fdf4',
                        border: '1px solid #bbf7d0',
                        fontSize: '13px',
                        color: '#166534',
                        fontWeight: 600
                      }}
                    >
                      <Phone size={13} />
                      <span>{phoneStr}</span>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomPhone(phoneStr)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#ef4444',
                            cursor: 'pointer',
                            padding: '0 2px',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                          title="Remove number"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SECTION 3: Workspace Team Members Checklist */}
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '8px' }}>
              Select Workspace Team Members:
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {teamMembers.length === 0 ? (
                <div style={{ padding: '16px', color: '#94a3b8', fontSize: '13.5px' }}>No users found in workspace.</div>
              ) : (
                teamMembers.map((member) => {
                  if (!member || !member._id) return null;
                  const isUserOwner = member.role === 'user' || (currentUser?._id && member._id === currentUser._id);
                  const isChecked = authorizedUsers.includes(member._id);
                  const isLimitReached = totalAuthorizedCount >= 2 && !isChecked;

                  return (
                    <div
                      key={member._id}
                      style={{
                        padding: '12px 16px',
                        borderRadius: '8px',
                        background: isChecked ? '#f0fdf4' : '#ffffff',
                        border: `1px solid ${isChecked ? '#bbf7d0' : 'rgba(0, 0, 0, 0.08)'}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        opacity: isLimitReached ? 0.55 : 1
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div
                          style={{
                            width: '34px',
                            height: '34px',
                            borderRadius: '50%',
                            background: 'var(--accent-primary, #1e4d3b)',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '13px',
                            fontWeight: 700,
                            paddingLeft: "11px"
                          }}
                        >
                          {member.name ? member.name.charAt(0).toUpperCase() : 'U'}
                        </div>
                        <div>
                          <div style={{ fontSize: '14px', fontWeight: 600, color: '#1e293b' }}>
                            {member.name} {isUserOwner && <span style={{ fontSize: '11px', color: '#059669', marginLeft: '4px' }}>(Owner)</span>}
                          </div>
                          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '1px' }}>
                            {member.email} • {member.phone || 'No phone'}
                          </div>
                        </div>
                      </div>

                      {isOwner ? (
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: isLimitReached ? 'not-allowed' : 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isLimitReached}
                            onChange={() => handleToggleUserAuth(member._id)}
                            style={{ width: '18px', height: '18px', accentColor: 'var(--accent-primary, #1e4d3b)', cursor: isLimitReached ? 'not-allowed' : 'pointer' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600, color: isChecked ? '#166534' : '#64748b' }}>
                            {isChecked ? 'Authorized' : isLimitReached ? 'Limit Reached' : 'Unauthorized'}
                          </span>
                        </label>
                      ) : (
                        <span
                          style={{
                            fontSize: '12px',
                            fontWeight: 600,
                            padding: '4px 10px',
                            borderRadius: '12px',
                            background: isChecked ? '#dcfce7' : '#f1f5f9',
                            color: isChecked ? '#15803d' : '#64748b'
                          }}
                        >
                          {isChecked ? 'Authorized' : 'Unauthorized'}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Security Audit Logs Table */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              padding: '20px',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
              <Clock size={20} color="var(--accent-primary, #1e4d3b)" />
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>
                Recent Voice Assistant Activity Logs
              </h3>
            </div>

            {logs.length === 0 ? (
              <div style={{ padding: '30px', textAlign: 'center', color: '#94a3b8', fontSize: '13.5px' }}>
                No voice queries processed yet.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #f1f5f9', color: '#64748b', fontSize: '12px', textTransform: 'uppercase' }}>
                      <th style={{ padding: '10px 12px' }}>Timestamp</th>
                      <th style={{ padding: '10px 12px' }}>User &amp; Phone</th>
                      <th style={{ padding: '10px 12px' }}>Action</th>
                      <th style={{ padding: '10px 12px' }}>Transcription</th>
                      <th style={{ padding: '10px 12px' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr key={log._id} style={{ borderBottom: '1px solid #f8fafc' }}>
                        <td style={{ padding: '12px', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {formatLogDate(log.createdAt)}
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ fontWeight: 600, color: '#1e293b' }}>{log.userName || 'Unknown'}</div>
                          <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>{log.phone || 'N/A'}</div>
                        </td>
                        <td style={{ padding: '12px', fontWeight: 500, color: '#334155' }}>
                          {log.action}
                        </td>
                        <td style={{ padding: '12px', color: '#475569', maxWidth: '300px', wordBreak: 'break-word' }}>
                          {log.transcription ? `"${log.transcription}"` : <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>None</span>}
                        </td>
                        <td style={{ padding: '12px' }}>
                          <span
                            style={{
                              padding: '3px 8px',
                              borderRadius: '12px',
                              fontSize: '11px',
                              fontWeight: 700,
                              background:
                                log.status === 'SUCCESS'
                                  ? '#dcfce7'
                                  : log.status === 'DENIED'
                                  ? '#fef3c7'
                                  : '#fee2e2',
                              color:
                                log.status === 'SUCCESS'
                                  ? '#15803d'
                                  : log.status === 'DENIED'
                                  ? '#b45309'
                                  : '#b91c1c'
                            }}
                          >
                            {log.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
