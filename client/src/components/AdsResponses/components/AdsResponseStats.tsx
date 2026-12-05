import React from 'react';
import { Megaphone, Sparkles, MessageSquareCheck, Clock, Award } from 'lucide-react';
import type { AdsStats } from '../types';

interface AdsResponseStatsProps {
  stats: AdsStats;
  isLoading?: boolean;
  activeStatusFilter: string;
  onSelectFilter: (status: string) => void;
}

export const AdsResponseStats: React.FC<AdsResponseStatsProps> = ({
  stats,
  isLoading,
  activeStatusFilter,
  onSelectFilter
}) => {
  const cards = [
    {
      id: 'all',
      label: 'Total Ad Responses',
      count: stats.totalResponses,
      icon: Megaphone,
      color: '#1e4d3b',
      bgColor: 'rgba(30, 77, 59, 0.08)',
      borderColor: 'rgba(30, 77, 59, 0.2)'
    },
    {
      id: 'new',
      label: 'New Responses',
      count: stats.newResponses,
      icon: Sparkles,
      color: '#3b82f6',
      bgColor: 'rgba(59, 130, 246, 0.08)',
      borderColor: 'rgba(59, 130, 246, 0.2)'
    },
    {
      id: 'replied',
      label: 'Replied Responses',
      count: stats.repliedResponses,
      icon: MessageSquareCheck,
      color: '#10b981',
      bgColor: 'rgba(16, 185, 129, 0.08)',
      borderColor: 'rgba(16, 185, 129, 0.2)'
    },
    {
      id: 'pending',
      label: 'Pending Replies',
      count: stats.pendingResponses,
      icon: Clock,
      color: '#f59e0b',
      bgColor: 'rgba(245, 158, 11, 0.08)',
      borderColor: 'rgba(245, 158, 11, 0.2)'
    },
    {
      id: 'converted',
      label: 'Converted Leads',
      count: stats.convertedResponses,
      icon: Award,
      color: '#8b5cf6',
      bgColor: 'rgba(139, 92, 246, 0.08)',
      borderColor: 'rgba(139, 92, 246, 0.2)'
    }
  ];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '14px',
        marginBottom: '20px'
      }}
    >
      {cards.map(card => {
        const IconComponent = card.icon;
        const isSelected = activeStatusFilter === card.id;

        return (
          <div
            key={card.id}
            onClick={() => onSelectFilter(card.id)}
            style={{
              background: '#ffffff',
              borderRadius: '14px',
              padding: '16px 18px',
              border: isSelected ? `2px solid ${card.color}` : '1px solid #e2e8f0',
              boxShadow: isSelected
                ? `0 6px 18px ${card.color}22`
                : '0 2px 6px rgba(0,0,0,0.03)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              transition: 'all 0.2s ease-in-out'
            }}
            title={`Filter by ${card.label}`}
          >
            <div>
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#64748b',
                  marginBottom: '4px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px'
                }}
              >
                {card.label}
              </div>
              <div
                style={{
                  fontSize: '24px',
                  fontWeight: 700,
                  color: '#0f172a',
                  lineHeight: 1.1
                }}
              >
                {isLoading ? '...' : card.count.toLocaleString()}
              </div>
            </div>

            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: card.bgColor,
                border: `1px solid ${card.borderColor}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: card.color
              }}
            >
              <IconComponent size={20} />
            </div>
          </div>
        );
      })}
    </div>
  );
};

