import React from 'react';
import { Phone, Mail, UserCheck } from 'lucide-react';
import type { AdResponseItemData, AdResponseStatus, AdTeamMember } from '../types';

interface AdsCustomerDetailsProps {
  response: AdResponseItemData;
  teamMembers: AdTeamMember[];
  onUpdateStatus: (status: AdResponseStatus) => void;
  onAssign: (userId: string | null) => void;
}

export const AdsCustomerDetails: React.FC<AdsCustomerDetailsProps> = ({
  response,
  teamMembers,
  onUpdateStatus,
  onAssign
}) => {
  const contact = response.contactId;
  const name = contact?.name || response.contactPhone;
  const phone = response.contactPhone;

  const statuses: { id: AdResponseStatus; label: string }[] = [
    { id: 'new', label: 'New Lead' },
    { id: 'unread', label: 'Unread' },
    { id: 'replied', label: 'Replied' },
    { id: 'pending', label: 'Pending Reply' },
    { id: 'interested', label: 'Interested' },
    { id: 'qualified', label: 'Qualified' },
    { id: 'converted', label: 'Converted' },
    { id: 'lost', label: 'Lost' }
  ];

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '14px',
        border: '1px solid #e2e8f0',
        padding: '14px 18px',
        marginBottom: '16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        boxShadow: '0 2px 5px rgba(0,0,0,0.02)'
      }}
    >
      {/* Customer Info */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '50%',
            background: '#1e4d3b',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: '15px'
          }}
        >
          {name.slice(0, 2).toUpperCase()}
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>
              {name}
            </h3>
            {contact?.tags && contact.tags.length > 0 && (
              <div style={{ display: 'flex', gap: '4px' }}>
                {contact.tags.slice(0, 2).map((t, i) => (
                  <span
                    key={i}
                    style={{
                      fontSize: '10.5px',
                      background: '#f1f5f9',
                      color: '#475569',
                      padding: '1px 6px',
                      borderRadius: '4px',
                      fontWeight: 600
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px', fontSize: '12.5px', color: '#64748b' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Phone size={13} color="#10b981" />
              +{phone}
            </span>
            {contact?.email && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Mail size={13} />
                {contact.email}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Action Controls: Lead Status & Team Assignment */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        {/* Lead Status Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>Status:</span>
          <select
            value={response.responseStatus}
            onChange={e => onUpdateStatus(e.target.value as AdResponseStatus)}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '12.5px',
              fontWeight: 600,
              color: '#1e293b',
              cursor: 'pointer',
              outline: 'none'
            }}
          >
            {statuses.map(s => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {/* Assigned Team Member Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <UserCheck size={14} color="#64748b" />
          <span style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>Assign:</span>
          <select
            value={response.assignedTo?._id || ''}
            onChange={e => onAssign(e.target.value || null)}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '12.5px',
              color: '#1e293b',
              cursor: 'pointer',
              outline: 'none'
            }}
          >
            <option value="">Unassigned</option>
            {teamMembers.map(member => (
              <option key={member._id} value={member._id}>
                {member.name || member.email}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};

