import React from 'react';
import { Megaphone, SearchX } from 'lucide-react';

interface AdsResponseEmptyStateProps {
  hasFilters: boolean;
  onClearFilters?: () => void;
}

export const AdsResponseEmptyState: React.FC<AdsResponseEmptyStateProps> = ({
  hasFilters,
  onClearFilters
}) => {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '60px 20px',
        textAlign: 'center',
        color: '#64748b'
      }}
    >
      <div
        style={{
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          background: 'rgba(30, 77, 59, 0.08)',
          border: '1px solid rgba(30, 77, 59, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#1e4d3b',
          marginBottom: '16px'
        }}
      >
        {hasFilters ? <SearchX size={32} /> : <Megaphone size={32} />}
      </div>

      <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: 700, color: '#1e293b' }}>
        {hasFilters ? 'No Matching Ad Responses' : 'No Ad Responses Yet'}
      </h3>

      <p style={{ margin: '0 0 18px 0', fontSize: '13.5px', maxWidth: '420px', lineHeight: 1.5 }}>
        {hasFilters
          ? 'No customer responses matched your current filter or search criteria. Try resetting your filters.'
          : 'When customers click your Facebook or Instagram Click-to-WhatsApp ads and message you, their responses and ad details will automatically appear here.'}
      </p>

      {hasFilters && onClearFilters && (
        <button
          type="button"
          onClick={onClearFilters}
          style={{
            padding: '8px 18px',
            borderRadius: '10px',
            background: '#1e4d3b',
            color: '#ffffff',
            border: 'none',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Clear Filters
        </button>
      )}
    </div>
  );
};

