import React from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { AdsResponseItem } from './AdsResponseItem';
import { AdsResponseEmptyState } from './AdsResponseEmptyState';
import type { AdResponseItemData } from '../types';

interface AdsResponseListProps {
  responses: AdResponseItemData[];
  selectedResponse: AdResponseItemData | null;
  onSelectResponse: (response: AdResponseItemData) => void;
  isLoading: boolean;
  currentPage: number;
  totalPages: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  hasFilters: boolean;
  onClearFilters: () => void;
}

export const AdsResponseList: React.FC<AdsResponseListProps> = ({
  responses,
  selectedResponse,
  onSelectResponse,
  isLoading,
  currentPage,
  totalPages,
  totalCount,
  onPageChange,
  hasFilters,
  onClearFilters
}) => {
  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '16px',
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: '520px',
        overflow: 'hidden',
        boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
      }}
    >
      {/* Header bar */}
      <div
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#fafafa'
        }}
      >
        <span style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>
          Responses ({totalCount.toLocaleString()})
        </span>

        {totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => onPageChange(currentPage - 1)}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
                opacity: currentPage <= 1 ? 0.4 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => onPageChange(currentPage + 1)}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
                opacity: currentPage >= totalPages ? 0.4 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      {/* List content */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {isLoading ? (
          <div
            style={{
              padding: '60px 20px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              color: '#64748b'
            }}
          >
            <Loader2 size={28} className="animate-spin" color="#1e4d3b" />
            <span style={{ fontSize: '13px' }}>Loading Ad Responses...</span>
          </div>
        ) : responses.length === 0 ? (
          <AdsResponseEmptyState hasFilters={hasFilters} onClearFilters={onClearFilters} />
        ) : (
          responses.map(response => (
            <AdsResponseItem
              key={response._id}
              response={response}
              isSelected={selectedResponse?._id === response._id}
              onSelect={onSelectResponse}
            />
          ))
        )}
      </div>
    </div>
  );
};

