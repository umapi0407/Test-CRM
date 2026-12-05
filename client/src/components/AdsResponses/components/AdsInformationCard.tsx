import React, { useState } from 'react';
import { Megaphone, ExternalLink, ChevronDown, ChevronUp, Copy, Check, Clock, MousePointerClick } from 'lucide-react';
import type { AdResponseItemData } from '../types';

interface AdsInformationCardProps {
  response: AdResponseItemData;
}

export const AdsInformationCard: React.FC<AdsInformationCardProps> = ({ response }) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copyToClipboard = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const isVerified = response.sourceType === 'ad' || !!response.adId || !!response.clickId;

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '14px',
        border: '1px solid #e2e8f0',
        marginBottom: '16px',
        overflow: 'hidden',
        boxShadow: '0 2px 5px rgba(0,0,0,0.02)'
      }}
    >
      {/* Header bar with toggle */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          padding: '12px 16px',
          background: '#f8fafc',
          borderBottom: isExpanded ? '1px solid #e2e8f0' : 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              background: 'rgba(30, 77, 59, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#1e4d3b'
            }}
          >
            <Megaphone size={15} />
          </div>
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
              Advertisement Attribution
            </div>
            <div style={{ fontSize: '11px', color: '#64748b' }}>
              {isVerified ? 'Verified Meta Click-to-WhatsApp' : 'Unknown Source'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: '6px',
              background: isVerified ? 'rgba(16, 185, 129, 0.12)' : 'rgba(100, 116, 139, 0.1)',
              color: isVerified ? '#059669' : '#64748b',
              border: isVerified ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(100, 116, 139, 0.2)'
            }}
          >
            {isVerified ? 'Click-to-WhatsApp Ad' : 'Organic / Direct'}
          </span>
          {isExpanded ? <ChevronUp size={16} color="#64748b" /> : <ChevronDown size={16} color="#64748b" />}
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Ad Headline & Body */}
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
              Ad Headline
            </div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#1e4d3b' }}>
              {response.adHeadline || 'Not available'}
            </div>
            {response.adBody && (
              <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '4px', lineHeight: 1.4 }}>
                {response.adBody}
              </div>
            )}
          </div>

          {/* Details Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '12px',
              background: '#f8fafc',
              padding: '12px',
              borderRadius: '10px',
              border: '1px solid #f1f5f9'
            }}
          >
            {/* Ad ID */}
            <div>
              <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '2px' }}>Ad ID</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#1e293b' }}>
                  {response.adId || 'Not available'}
                </span>
                {response.adId && (
                  <button
                    type="button"
                    onClick={() => copyToClipboard(response.adId!, 'adId')}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748b' }}
                    title="Copy Ad ID"
                  >
                    {copiedField === 'adId' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                  </button>
                )}
              </div>
            </div>

            {/* Click ID (ctwa_clid) */}
            <div>
              <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <MousePointerClick size={12} /> Click ID (ctwa_clid)
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#1e293b',
                    maxWidth: '140px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                  title={response.clickId || 'Not available'}
                >
                  {response.clickId || 'Not available'}
                </span>
                {response.clickId && (
                  <button
                    type="button"
                    onClick={() => copyToClipboard(response.clickId!, 'clickId')}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748b' }}
                    title="Copy Click ID"
                  >
                    {copiedField === 'clickId' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                  </button>
                )}
              </div>
            </div>

            {/* Campaign Name */}
            <div>
              <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '2px' }}>Campaign</div>
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#1e293b' }}>
                {response.campaignName || 'Not available'}
              </span>
            </div>

            {/* First Response Time */}
            <div>
              <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Clock size={12} /> First Replied
              </div>
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#1e293b' }}>
                {response.firstResponseAt
                  ? new Date(response.firstResponseAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })
                  : 'Pending first reply'}
              </span>
            </div>
          </div>

          {/* Ad Source URL */}
          {response.sourceUrl && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ExternalLink size={13} color="#1e4d3b" />
              <a
                href={response.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: '12px', color: '#1e4d3b', fontWeight: 600, textDecoration: 'underline' }}
              >
                View Source Advertisement / Creative
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

