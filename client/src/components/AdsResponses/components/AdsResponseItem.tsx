import React from 'react';
import { Megaphone } from 'lucide-react';
import type { AdResponseItemData, AdResponseStatus } from '../types';

interface AdsResponseItemProps {
  response: AdResponseItemData;
  isSelected: boolean;
  onSelect: (response: AdResponseItemData) => void;
}

export const AdsResponseItem: React.FC<AdsResponseItemProps> = ({
  response,
  isSelected,
  onSelect
}) => {
  const contactName = response.contactId?.name || response.contactPhone || 'Customer';
  const customerPhone = response.contactPhone;

  // Render status badge colors
  const statusColors: Record<AdResponseStatus, { bg: string; text: string; border: string }> = {
    new: { bg: 'rgba(59, 130, 246, 0.12)', text: '#2563eb', border: 'rgba(59, 130, 246, 0.3)' },
    unread: { bg: 'rgba(239, 68, 68, 0.12)', text: '#dc2626', border: 'rgba(239, 68, 68, 0.3)' },
    replied: { bg: 'rgba(16, 185, 129, 0.12)', text: '#059669', border: 'rgba(16, 185, 129, 0.3)' },
    pending: { bg: 'rgba(245, 158, 11, 0.12)', text: '#d97706', border: 'rgba(245, 158, 11, 0.3)' },
    interested: { bg: 'rgba(139, 92, 246, 0.12)', text: '#7c3aed', border: 'rgba(139, 92, 246, 0.3)' },
    qualified: { bg: 'rgba(6, 182, 212, 0.12)', text: '#0891b2', border: 'rgba(6, 182, 212, 0.3)' },
    converted: { bg: 'rgba(34, 197, 94, 0.14)', text: '#15803d', border: 'rgba(34, 197, 94, 0.4)' },
    lost: { bg: 'rgba(100, 116, 139, 0.12)', text: '#475569', border: 'rgba(100, 116, 139, 0.3)' }
  };

  const statusStyle = statusColors[response.responseStatus] || statusColors.new;

  const isVerifiedAd = response.sourceType === 'ad' || !!response.adId || !!response.clickId;
  const isUnread = (response.unreadCount || 0) > 0 || response.responseStatus === 'unread';

  // Format date/time
  const formattedTime = (() => {
    const d = new Date(response.lastMessageAt || response.createdAt);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  })();

  const initials = contactName
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'W';

  return (
    <div
      onClick={() => onSelect(response)}
      style={{
        background: isSelected ? '#f0fdf4' : '#ffffff',
        borderLeft: isSelected ? '4px solid #1e4d3b' : '4px solid transparent',
        borderBottom: '1px solid #f1f5f9',
        padding: '14px 16px',
        cursor: 'pointer',
        transition: 'background-color 0.15s ease',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        position: 'relative'
      }}
    >
      {/* Top Row: Avatar, Name, Phone & Status Badge */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          {/* Avatar with unread indicator */}
          <div style={{ position: 'relative' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '50%',
                background: isSelected ? '#1e4d3b' : '#e2e8f0',
                color: isSelected ? '#ffffff' : '#334155',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '13px',
                flexShrink: 0
              }}
            >
              {initials}
            </div>
            {isUnread && (
              <span
                style={{
                  position: 'absolute',
                  top: '-2px',
                  right: '-2px',
                  width: '10px',
                  height: '10px',
                  borderRadius: '50%',
                  background: '#ef4444',
                  border: '2px solid #ffffff'
                }}
              />
            )}
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  fontSize: '14px',
                  fontWeight: isUnread ? 700 : 600,
                  color: '#0f172a',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                {contactName}
              </span>
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                +{customerPhone}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
              {isVerifiedAd ? (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: '#059669',
                    background: 'rgba(16, 185, 129, 0.1)',
                    padding: '1px 7px',
                    borderRadius: '6px',
                    border: '1px solid rgba(16, 185, 129, 0.25)'
                  }}
                >
                  <Megaphone size={11} />
                  Click-to-WhatsApp Ad
                </span>
              ) : (
                <span
                  style={{
                    fontSize: '10.5px',
                    color: '#94a3b8',
                    background: '#f1f5f9',
                    padding: '1px 6px',
                    borderRadius: '6px'
                  }}
                >
                  Unknown Source
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Status Pill & Timestamp */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
          <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 500 }}>
            {formattedTime}
          </span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              textTransform: 'capitalize',
              padding: '2px 8px',
              borderRadius: '12px',
              background: statusStyle.bg,
              color: statusStyle.text,
              border: `1px solid ${statusStyle.border}`
            }}
          >
            {response.responseStatus}
          </span>
        </div>
      </div>

      {/* Middle Row: Ad Headline Preview */}
      {response.adHeadline && (
        <div
          style={{
            fontSize: '12px',
            color: '#1e4d3b',
            background: 'rgba(30, 77, 59, 0.05)',
            padding: '4px 8px',
            borderRadius: '6px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
          title={response.adHeadline}
        >
          🎯 {response.adHeadline}
        </div>
      )}

      {/* Bottom Row: Last Message Content & Assignee */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <p
          style={{
            margin: 0,
            fontSize: '12.5px',
            color: isUnread ? '#1e293b' : '#64748b',
            fontWeight: isUnread ? 600 : 400,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flex: 1
          }}
        >
          {response.lastMessageText || 'No message content'}
        </p>

        {response.assignedTo && (
          <span
            style={{
              fontSize: '11px',
              color: '#475569',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              padding: '1px 6px',
              borderRadius: '6px',
              whiteSpace: 'nowrap'
            }}
            title={`Assigned to ${response.assignedTo.name || response.assignedTo.email}`}
          >
            👤 {response.assignedTo.name || response.assignedTo.email.split('@')[0]}
          </span>
        )}
      </div>
    </div>
  );
};

