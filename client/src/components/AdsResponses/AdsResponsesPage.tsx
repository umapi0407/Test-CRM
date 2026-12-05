import React, { useState } from 'react';
import { Megaphone, RefreshCw, MessageSquare } from 'lucide-react';
import { useAdsResponses } from './hooks/useAdsResponses';
import { AdsResponseStats } from './components/AdsResponseStats';
import { AdsResponseFilters } from './components/AdsResponseFilters';
import { AdsResponseList } from './components/AdsResponseList';
import { AdsConversationPanel } from './components/AdsConversationPanel';
import type { AdResponseItemData, AdResponseStatus } from './types';

interface AdsResponsesPageProps {
  token: string | null;
  apiBase: string;
  socket?: any;
}

export const AdsResponsesPage: React.FC<AdsResponsesPageProps> = ({
  token,
  apiBase,
  socket
}) => {
  const {
    responses,
    stats,
    isLoading,
    isLoadingStats,
    error,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    adFilter,
    setAdFilter,
    assignedFilter,
    setAssignedFilter,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    currentPage,
    totalPages,
    totalCount,
    setCurrentPage,
    teamMembers,
    distinctAds,
    fetchResponses,
    fetchStats,
    updateStatus,
    assignResponse,
    markAsRead
  } = useAdsResponses({ token, apiBase, socket });

  const [selectedResponse, setSelectedResponse] = useState<AdResponseItemData | null>(null);

  const handleSelectResponse = (response: AdResponseItemData) => {
    setSelectedResponse(response);
  };

  const handleRefresh = () => {
    fetchStats();
    fetchResponses(currentPage);
  };

  const handleResetFilters = () => {
    setStatusFilter('all');
    setSearchQuery('');
    setAdFilter('all');
    setAssignedFilter('all');
    setStartDate('');
    setEndDate('');
    setCurrentPage(1);
  };

  const hasFilters =
    statusFilter !== 'all' ||
    searchQuery.trim() !== '' ||
    adFilter !== 'all' ||
    assignedFilter !== 'all' ||
    startDate !== '' ||
    endDate !== '';

  return (
    <div
      style={{
        padding: '24px',
        maxWidth: '1600px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        minHeight: 'calc(100vh - 80px)'
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: '#1e4d3b',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(30, 77, 59, 0.25)'
            }}
          >
            <Megaphone size={22} />
          </div>
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: '22px',
                fontWeight: 700,
                color: '#0f172a',
                letterSpacing: '-0.3px'
              }}
            >
              Meta Ads Responses
            </h1>
            <p style={{ margin: 0, fontSize: '13px', color: '#64748b' }}>
              Track, manage, and convert Click-to-WhatsApp advertisement customer leads
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={handleRefresh}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 16px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#334155',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
            }}
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Statistics Cards */}
      <AdsResponseStats
        stats={stats}
        isLoading={isLoadingStats}
        activeStatusFilter={statusFilter}
        onSelectFilter={setStatusFilter}
      />

      {/* Filter Bar */}
      <AdsResponseFilters
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        adFilter={adFilter}
        onAdFilterChange={setAdFilter}
        assignedFilter={assignedFilter}
        onAssignedFilterChange={setAssignedFilter}
        startDate={startDate}
        onStartDateChange={setStartDate}
        endDate={endDate}
        onEndDateChange={setEndDate}
        teamMembers={teamMembers}
        distinctAds={distinctAds}
        onResetFilters={handleResetFilters}
      />

      {error && (
        <div
          style={{
            padding: '12px 16px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            borderRadius: '10px',
            fontSize: '13px'
          }}
        >
          {error}
        </div>
      )}

      {/* Two Column Workspace: Responses List (Left) & Conversation Details (Right) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(320px, 420px) 1fr',
          gap: '20px',
          flex: 1,
          alignItems: 'start'
        }}
      >
        {/* Left: Responses List */}
        <div style={{ height: '740px' }}>
          <AdsResponseList
            responses={responses}
            selectedResponse={selectedResponse}
            onSelectResponse={handleSelectResponse}
            isLoading={isLoading}
            currentPage={currentPage}
            totalPages={totalPages}
            totalCount={totalCount}
            onPageChange={setCurrentPage}
            hasFilters={hasFilters}
            onClearFilters={handleResetFilters}
          />
        </div>

        {/* Right: Conversation Panel or Placeholder */}
        <div style={{ height: '740px' }}>
          {selectedResponse ? (
            <AdsConversationPanel
              key={selectedResponse._id}
              response={selectedResponse}
              token={token}
              apiBase={apiBase}
              socket={socket}
              teamMembers={teamMembers}
              onUpdateStatus={(id: string, newStatus: AdResponseStatus) => {
                updateStatus(id, newStatus);
                if (selectedResponse._id === id) {
                  setSelectedResponse(prev => prev ? { ...prev, responseStatus: newStatus } : null);
                }
              }}
              onAssign={(id: string, assignedTo: string | null) => {
                assignResponse(id, assignedTo);
                if (selectedResponse._id === id) {
                  const member = teamMembers.find(m => m._id === assignedTo) || null;
                  setSelectedResponse(prev => prev ? { ...prev, assignedTo: member } : null);
                }
              }}
              onMarkRead={markAsRead}
              onClose={() => setSelectedResponse(null)}
            />
          ) : (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                border: '1px solid #e2e8f0',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '40px',
                textAlign: 'center',
                color: '#64748b'
              }}
            >
              <div
                style={{
                  width: '60px',
                  height: '60px',
                  borderRadius: '50%',
                  background: 'rgba(30, 77, 59, 0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#1e4d3b',
                  marginBottom: '16px'
                }}
              >
                <MessageSquare size={28} />
              </div>
              <h3 style={{ margin: '0 0 6px 0', fontSize: '17px', fontWeight: 700, color: '#1e293b' }}>
                Select an Ad Response
              </h3>
              <p style={{ margin: 0, fontSize: '13px', maxWidth: '340px', lineHeight: 1.5 }}>
                Click any customer message from the list on the left to inspect the advertisement attribution, complete WhatsApp message history, and reply directly.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdsResponsesPage;

