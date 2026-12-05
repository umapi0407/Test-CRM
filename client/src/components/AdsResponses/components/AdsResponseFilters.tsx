import React from 'react';
import { Search, Filter, Calendar, UserCheck, Megaphone, RotateCcw } from 'lucide-react';
import type { AdTeamMember } from '../types';

interface AdsResponseFiltersProps {
  statusFilter: string;
  onStatusChange: (status: string) => void;
  searchQuery: string;
  onSearchChange: (search: string) => void;
  adFilter: string;
  onAdFilterChange: (adId: string) => void;
  assignedFilter: string;
  onAssignedFilterChange: (userId: string) => void;
  startDate: string;
  onStartDateChange: (date: string) => void;
  endDate: string;
  onEndDateChange: (date: string) => void;
  teamMembers: AdTeamMember[];
  distinctAds: { adId: string; headline: string; count: number }[];
  onResetFilters: () => void;
}

export const AdsResponseFilters: React.FC<AdsResponseFiltersProps> = ({
  statusFilter,
  onStatusChange,
  searchQuery,
  onSearchChange,
  adFilter,
  onAdFilterChange,
  assignedFilter,
  onAssignedFilterChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  teamMembers,
  distinctAds,
  onResetFilters
}) => {
  const statusTabs = [
    { id: 'all', label: 'All Responses' },
    { id: 'new', label: 'New' },
    { id: 'unread', label: 'Unread' },
    { id: 'replied', label: 'Replied' },
    { id: 'pending', label: 'Pending' },
    { id: 'interested', label: 'Interested' },
    { id: 'converted', label: 'Converted' },
    { id: 'lost', label: 'Lost' }
  ];

  const hasActiveFilters =
    statusFilter !== 'all' ||
    searchQuery.trim() !== '' ||
    adFilter !== 'all' ||
    assignedFilter !== 'all' ||
    startDate !== '' ||
    endDate !== '';

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '16px',
        padding: '16px 20px',
        border: '1px solid #e2e8f0',
        marginBottom: '18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
      }}
    >
      {/* 1. Status Filter Pills */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          overflowX: 'auto',
          paddingBottom: '4px'
        }}
      >
        <span
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: '#64748b',
            textTransform: 'uppercase',
            marginRight: '6px',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }}
        >
          <Filter size={14} />
          Status:
        </span>

        {statusTabs.map(tab => {
          const isActive = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onStatusChange(tab.id)}
              style={{
                padding: '6px 14px',
                borderRadius: '20px',
                fontSize: '12.5px',
                fontWeight: 600,
                border: isActive ? '1px solid #1e4d3b' : '1px solid #e2e8f0',
                background: isActive ? '#1e4d3b' : '#f8fafc',
                color: isActive ? '#ffffff' : '#475569',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 2. Secondary Search & Specific Attribute Filters */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap'
        }}
      >
        {/* Search Input */}
        <div
          style={{
            position: 'relative',
            flex: '1 1 260px',
            minWidth: '220px'
          }}
        >
          <Search
            size={16}
            color="#94a3b8"
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)'
            }}
          />
          <input
            type="text"
            placeholder="Search by customer name, phone, message..."
            value={searchQuery}
            onChange={e => onSearchChange(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '13px',
              color: '#1e293b',
              outline: 'none'
            }}
          />
        </div>

        {/* Ad Selector Dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Megaphone size={15} color="#64748b" />
          <select
            value={adFilter}
            onChange={e => onAdFilterChange(e.target.value)}
            style={{
              padding: '8px 12px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '12.5px',
              color: '#334155',
              cursor: 'pointer',
              outline: 'none',
              maxWidth: '200px'
            }}
          >
            <option value="all">All Advertisements</option>
            {distinctAds.map(ad => (
              <option key={ad.adId} value={ad.adId}>
                {ad.headline ? `${ad.headline} (${ad.count})` : `Ad ID: ${ad.adId} (${ad.count})`}
              </option>
            ))}
          </select>
        </div>

        {/* Assigned Team Member Dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <UserCheck size={15} color="#64748b" />
          <select
            value={assignedFilter}
            onChange={e => onAssignedFilterChange(e.target.value)}
            style={{
              padding: '8px 12px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '12.5px',
              color: '#334155',
              cursor: 'pointer',
              outline: 'none'
            }}
          >
            <option value="all">All Team Members</option>
            <option value="unassigned">Unassigned</option>
            {teamMembers.map(member => (
              <option key={member._id} value={member._id}>
                {member.name || member.email}
              </option>
            ))}
          </select>
        </div>

        {/* Date Range Inputs */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Calendar size={15} color="#64748b" />
          <input
            type="date"
            value={startDate}
            onChange={e => onStartDateChange(e.target.value)}
            title="Start Date"
            style={{
              padding: '7px 10px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '12px',
              color: '#334155',
              outline: 'none'
            }}
          />
          <span style={{ color: '#94a3b8', fontSize: '12px' }}>to</span>
          <input
            type="date"
            value={endDate}
            onChange={e => onEndDateChange(e.target.value)}
            title="End Date"
            style={{
              padding: '7px 10px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '12px',
              color: '#334155',
              outline: 'none'
            }}
          />
        </div>

        {/* Clear / Reset Filters */}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '7px 12px',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              background: '#f1f5f9',
              color: '#475569',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer'
            }}
            title="Reset All Filters"
          >
            <RotateCcw size={13} />
            Reset
          </button>
        )}
      </div>
    </div>
  );
};

