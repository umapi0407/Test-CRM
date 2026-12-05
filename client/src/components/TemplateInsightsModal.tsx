import React, { useState, useEffect } from 'react';
import {
  X,
  RefreshCw,
  BarChart2,
  Calendar,
  TrendingUp,
  Send,
  CheckCircle2,
  Eye,
  MousePointer,
  IndianRupeeIcon,
  AlertCircle,
  Clock
} from 'lucide-react';


interface TemplateInsightsModalProps {
  template: {
    _id: string;
    name: string;
    category?: string;
    language?: string;
    metaTemplateId?: string;
  };
  token: string;
  apiBase: string;
  onClose: () => void;
}

interface DailyBreakdownItem {
  date: string;
  sent: number;
  delivered: number;
  read: number;
  clicked: number;
  cost: number | null;
}

interface InsightsSummary {
  totalSent: number;
  totalDelivered: number;
  totalRead: number;
  totalClicked: number;
  totalCost: number | null;
  deliveryRate: string;
  readRate: string;
  clickRate: string;
}

interface InsightsData {
  templateName: string;
  templateCategory?: string;
  templateLanguage?: string;
  metaTemplateId: string;
  startDate: string;
  endDate: string;
  summary: InsightsSummary;
  dailyBreakdown: DailyBreakdownItem[];
  fetchedAt: string;
  analyticsEnabled?: boolean;
}

export const TemplateInsightsModal: React.FC<TemplateInsightsModalProps> = ({
  template,
  token,
  apiBase,
  onClose
}) => {
  // Date range presets (default 30 days)
  const getInitialDates = () => {
    const end = new Date();
    const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    return {
      startDate: start.toISOString().split('T')[0],
      endDate: end.toISOString().split('T')[0]
    };
  };

  const initialDates = getInitialDates();
  const [startDate, setStartDate] = useState(initialDates.startDate);
  const [endDate, setEndDate] = useState(initialDates.endDate);
  const [preset, setPreset] = useState<'7d' | '30d' | '90d' | 'custom'>('30d');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [isCached, setIsCached] = useState(false);
  const [isMock, setIsMock] = useState(false);
  const [insights, setInsights] = useState<InsightsData | null>(null);

  // Active chart metric selection
  const [activeMetric, setActiveMetric] = useState<'sent' | 'delivered' | 'read' | 'clicked' | 'cost'>('sent');
  const [hoveredPoint, setHoveredPoint] = useState<DailyBreakdownItem | null>(null);

  const fetchInsights = async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    setErrorCode(null);

    try {
      let baseUrl = apiBase || (import.meta.env as any).VITE_APP_URL || 'http://localhost:5000/api';
      if (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
      if (!baseUrl.endsWith('/api')) baseUrl = `${baseUrl}/api`;

      const authToken = token || localStorage.getItem('token') || '';

      const query = new URLSearchParams({
        startDate,
        endDate,
        ...(forceRefresh ? { forceRefresh: 'true' } : {})
      }).toString();

      const res = await fetch(`${baseUrl}/templates/${template._id}/insights?${query}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        }
      });

      const data = await res.json();


      if (!res.ok || !data.success) {
        setError(data.message || 'Failed to load template insights');
        setErrorCode(data.code || 'UNKNOWN_ERROR');
        setInsights(null);
      } else {
        setInsights(data.data);
        setIsCached(!!data.cached);
        setIsMock(!!data.isMock);
      }
    } catch (err: any) {
      setError(err.message || 'Network error while fetching insights');
      setErrorCode('NETWORK_ERROR');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchInsights(false);
  }, [template._id]);

  // Handle date preset clicks
  const applyPreset = (days: number, key: '7d' | '30d' | '90d') => {
    setPreset(key);
    const end = new Date();
    const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
    setStartDate(start.toISOString().split('T')[0]);
    setEndDate(end.toISOString().split('T')[0]);
  };

  const handleCustomDateChange = (start: string, end: string) => {
    setPreset('custom');
    setStartDate(start);
    setEndDate(end);
  };

  // SVG Chart rendering helper
  const renderTrendChart = () => {
    if (!insights || !insights.dailyBreakdown || insights.dailyBreakdown.length === 0) {
      return (
        <div style={{ textAlign: 'center', padding: '40px 20px', color: '#9ca3af' }}>
          <TrendingUp size={36} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
          <p style={{ margin: 0 }}>No daily data points available for the selected period.</p>
        </div>
      );
    }

    const breakdown = insights.dailyBreakdown;
    const values = breakdown.map(dp => (activeMetric === 'cost' ? (dp.cost || 0) : dp[activeMetric]));
    const maxVal = Math.max(...values, 5);

    const width = 760;
    const height = 220;
    const padding = 35;
    const chartW = width - padding * 2;
    const chartH = height - padding * 2;

    const getX = (idx: number) => {
      if (breakdown.length === 1) return padding + chartW / 2;
      return padding + (idx / (breakdown.length - 1)) * chartW;
    };

    const getY = (val: number) => {
      return height - padding - (val / maxVal) * chartH;
    };

    const linePath = breakdown.reduce((acc, dp, i) => {
      const val = activeMetric === 'cost' ? (dp.cost || 0) : dp[activeMetric];
      const x = getX(i);
      const y = getY(val);
      return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
    }, '');

    const firstX = getX(0);
    const lastX = getX(breakdown.length - 1);
    const bottomY = height - padding;
    const areaPath = `${linePath} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;

    const metricColors: Record<string, { stroke: string; grad: string }> = {
      sent: { stroke: '#3b82f6', grad: '#3b82f6' },
      delivered: { stroke: '#10b981', grad: '#10b981' },
      read: { stroke: '#8b5cf6', grad: '#8b5cf6' },
      clicked: { stroke: '#f59e0b', grad: '#f59e0b' },
      cost: { stroke: '#ec4899', grad: '#ec4899' }
    };

    const colorConfig = metricColors[activeMetric] || metricColors.sent;

    return (
      <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          <defs>
            <linearGradient id={`insightGrad_${activeMetric}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colorConfig.grad} stopOpacity="0.35" />
              <stop offset="100%" stopColor={colorConfig.grad} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {[0, 0.33, 0.66, 1].map((ratio, idx) => {
            const y = height - padding - ratio * chartH;
            const labelVal = activeMetric === 'cost'
              ? `₹${(ratio * maxVal).toFixed(2)}`
              : Math.round(ratio * maxVal);
            return (
              <g key={idx}>
                <line x1={padding} y1={y} x2={width - padding} y2={y} stroke="rgba(0,0,0,0.08)" strokeDasharray="3 3" />
                <text x={padding - 6} y={y + 4} fill="var(--text-muted, #64748b)" fontSize="10" textAnchor="end">
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* Area Fill & Main Line */}
          <path d={areaPath} fill={`url(#insightGrad_${activeMetric})`} />
          <path d={linePath} fill="none" stroke={colorConfig.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

          {/* Interactive Dots & Tooltip Anchors */}
          {breakdown.map((dp, i) => {
            const val = activeMetric === 'cost' ? (dp.cost || 0) : dp[activeMetric];
            const x = getX(i);
            const y = getY(val);
            const isHovered = hoveredPoint?.date === dp.date;

            return (
              <g key={dp.date}>
                <circle
                  cx={x}
                  cy={y}
                  r={isHovered ? 6 : 3.5}
                  fill={isHovered ? '#ffffff' : colorConfig.stroke}
                  stroke={colorConfig.stroke}
                  strokeWidth="2"
                  style={{ cursor: 'pointer', transition: 'all 0.15s ease' }}
                  onMouseEnter={() => setHoveredPoint(dp)}
                  onMouseLeave={() => setHoveredPoint(null)}
                />
                {/* Invisible hover zone */}
                <rect
                  x={x - 12}
                  y={0}
                  width={24}
                  height={height}
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredPoint(dp)}
                  onMouseLeave={() => setHoveredPoint(null)}
                />
              </g>
            );
          })}

          {/* X-axis date labels (show ~5-7 labels max to avoid overlap) */}
          {breakdown.map((dp, i) => {
            const step = Math.max(1, Math.floor(breakdown.length / 6));
            if (i % step !== 0 && i !== breakdown.length - 1) return null;
            const x = getX(i);
            const d = new Date(dp.date);
            const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            return (
              <text key={`lbl_${dp.date}`} x={x} y={height - 8} fill="var(--text-muted, #64748b)" fontSize="10" textAnchor="middle">
                {label}
              </text>
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {hoveredPoint && (
          <div
            style={{
              position: 'absolute',
              top: '10px',
              right: '15px',
              background: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.12)',
              borderRadius: '8px',
              padding: '8px 14px',
              color: 'var(--text-main, #1e293b)',
              fontSize: '12px',
              pointerEvents: 'none',
              boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
              backdropFilter: 'blur(8px)'
            }}
          >
            <div style={{ fontWeight: 600, color: '#60a5fa', marginBottom: '4px' }}>
              {new Date(hoveredPoint.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 16px' }}>
              <span>Sent: <strong>{hoveredPoint.sent}</strong></span>
              <span>Delivered: <strong>{hoveredPoint.delivered}</strong></span>
              <span>Read: <strong>{hoveredPoint.read}</strong></span>
              <span>Clicked: <strong>{hoveredPoint.clicked}</strong></span>
              <span style={{ gridColumn: 'span 2' }}>
                Est. Cost: <strong>{hoveredPoint.cost !== null ? `₹${hoveredPoint.cost.toFixed(4)}` : 'N/A'}</strong>
              </span>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="modal-backdrop"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(6px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px'
      }}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '860px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#ffffff',
          border: '1px solid rgba(0, 0, 0, 0.12)',
          borderRadius: '16px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.15)',
          color: 'var(--text-main, #1e293b)',
          overflow: 'hidden'
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'rgba(247, 242, 235, 0.8)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                backgroundColor: 'rgba(30, 77, 59, 0.1)',
                color: 'var(--accent-primary, #1e4d3b)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <BarChart2 size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>
                  {template.name}
                </h3>
                {template.category && (
                  <span className="badge badge-tag" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    {template.category}
                  </span>
                )}
                {template.language && (
                  <span className="badge badge-tag" style={{ fontSize: '11px', opacity: 0.8 }}>
                    {template.language}
                  </span>
                )}
              </div>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#9ca3af' }}>
                Meta WhatsApp Performance & Analytics
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#9ca3af',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s'
            }}
            onMouseEnter={e => (e.currentTarget.style.color = '#ffffff')}
            onMouseLeave={e => (e.currentTarget.style.color = '#9ca3af')}
          >
            <X size={20} />
          </button>
        </div>

        {/* Filter Controls Bar */}
        <div
          style={{
            padding: '14px 24px',
            borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            background: 'rgba(0, 0, 0, 0.02)'
          }}
        >
          {/* Presets + Custom Date Pickers */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '4px', background: 'rgba(0, 0, 0, 0.04)', padding: '3px', borderRadius: '8px' }}>
              {(['7d', '30d', '90d'] as const).map(p => (
                <button
                  key={p}
                  onClick={() => applyPreset(p === '7d' ? 7 : p === '30d' ? 30 : 90, p)}
                  style={{
                    padding: '4px 12px',
                    fontSize: '12px',
                    fontWeight: 500,
                    borderRadius: '6px',
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: preset === p ? 'var(--accent-primary, #1e4d3b)' : 'transparent',
                    color: preset === p ? '#ffffff' : '#64748b',
                    transition: 'all 0.15s'
                  }}
                >
                  {p.toUpperCase()}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Calendar size={14} color="#9ca3af" />
              <input
                type="date"
                value={startDate}
                onChange={e => handleCustomDateChange(e.target.value, endDate)}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid rgba(0, 0, 0, 0.12)',
                  borderRadius: '6px',
                  color: 'var(--text-main, #1e293b)',
                  padding: '4px 8px',
                  fontSize: '12px'
                }}
              />
              <span style={{ color: '#6b7280', fontSize: '12px' }}>to</span>
              <input
                type="date"
                value={endDate}
                onChange={e => handleCustomDateChange(startDate, e.target.value)}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid rgba(0, 0, 0, 0.12)',
                  borderRadius: '6px',
                  color: 'var(--text-main, #1e293b)',
                  padding: '4px 8px',
                  fontSize: '12px'
                }}
              />
              <button
                className="btn btn-secondary"
                onClick={() => fetchInsights(false)}
                style={{ padding: '4px 10px', fontSize: '12px' }}
              >
                Apply
              </button>
            </div>
          </div>

          {/* Action & Cache Status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {insights && (
              <div style={{ fontSize: '11px', color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Clock size={12} />
                {isCached ? 'Cached (Meta)' : isMock ? 'Mock Mode' : 'Live Data'}
              </div>
            )}
            <button
              onClick={() => fetchInsights(true)}
              disabled={refreshing || loading}
              className="btn btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                fontSize: '12px'
              }}
            >
              <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Modal Scrollable Content Area */}
        <div style={{ padding: '24px', overflowY: 'auto', flex: 1 }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: '#9ca3af' }}>
              <RefreshCw size={32} className="spin" style={{ margin: '0 auto 16px', color: '#3b82f6' }} />
              <p style={{ margin: 0, fontSize: '14px' }}>Loading analytics from Meta Graph API...</p>
            </div>
          ) : error ? (
            <div
              style={{
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                borderRadius: '12px',
                padding: '20px',
                color: '#fca5a5'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <AlertCircle size={24} style={{ color: '#ef4444', flexShrink: 0 }} />

                <div>
                  <h4 style={{ margin: '0 0 6px', fontSize: '15px', color: '#f87171' }}>
                    Unable to Load Template Insights
                  </h4>
                  <p style={{ margin: 0, fontSize: '13px', lineHeight: '1.5', opacity: 0.9 }}>
                    {error}
                  </p>

                  {errorCode === 'ANALYTICS_NOT_ENABLED' && (
                    <div style={{ marginTop: '12px', fontSize: '12px', color: '#cbd5e1' }}>
                      <strong>How to fix:</strong> Log into Meta Business Suite &gt; WhatsApp Manager &gt; Insights and enable template analytics tracking for your WhatsApp account.
                    </div>
                  )}

                  {errorCode === 'NO_META_ID' && (
                    <div style={{ marginTop: '12px', fontSize: '12px', color: '#cbd5e1' }}>
                      <strong>How to fix:</strong> Click "Sync Templates" in the Templates tab to synchronize your local templates with Meta.
                    </div>
                  )}

                  <button
                    onClick={() => fetchInsights(true)}
                    className="btn btn-secondary"
                    style={{ marginTop: '16px', fontSize: '12px' }}
                  >
                    Try Again
                  </button>
                </div>
              </div>
            </div>
          ) : insights ? (
            <>
              {/* Top Summary KPI Cards Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: '14px',
                  marginBottom: '24px'
                }}
              >
                {/* Sent Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.1)',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#9ca3af', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 500 }}>Sent</span>
                    <Send size={16} color="#3b82f6" />
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main, #1e293b)' }}>
                    {insights.summary.totalSent.toLocaleString()}
                  </div>
                </div>

                {/* Delivered Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.1)',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#9ca3af', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 500 }}>Delivered</span>
                    <CheckCircle2 size={16} color="#10b981" />
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main, #1e293b)' }}>
                    {insights.summary.totalDelivered.toLocaleString()}
                  </div>
                  <div style={{ fontSize: '11px', color: '#10b981', marginTop: '4px' }}>
                    {insights.summary.deliveryRate} delivery rate
                  </div>
                </div>

                {/* Read Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.1)',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#9ca3af', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 500 }}>Read</span>
                    <Eye size={16} color="#8b5cf6" />
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main, #1e293b)' }}>
                    {insights.summary.totalRead.toLocaleString()}
                  </div>
                  <div style={{ fontSize: '11px', color: '#8b5cf6', marginTop: '4px' }}>
                    {insights.summary.readRate} read rate
                  </div>
                </div>

                {/* Clicked Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.1)',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#9ca3af', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 500 }}>Clicked</span>
                    <MousePointer size={16} color="#f59e0b" />
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main, #1e293b)' }}>
                    {insights.summary.totalClicked.toLocaleString()}
                  </div>
                  <div style={{ fontSize: '11px', color: '#f59e0b', marginTop: '4px' }}>
                    {insights.summary.clickRate} click rate
                  </div>
                </div>

                {/* Estimated Cost Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.1)',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#9ca3af', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 500 }}>Est. Cost</span>
                    <IndianRupeeIcon size={16} color="#ec4899" />
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main, #1e293b)' }}>
                    {insights.summary.totalCost !== null
                      ? `₹${insights.summary.totalCost.toFixed(2)}`
                      : 'N/A'}
                  </div>

                  <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '4px' }}>
                    {insights.summary.totalCost !== null ? 'Meta API charge' : 'Not tracked by Meta'}
                  </div>
                </div>
              </div>

              {/* Chart Section */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid rgba(0, 0, 0, 0.1)',
                  borderRadius: '14px',
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
                  padding: '20px',
                  marginBottom: '24px'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '16px',
                    flexWrap: 'wrap',
                    gap: '10px'
                  }}
                >
                  <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>
                    Performance Trend
                  </h4>

                  {/* Metric Switcher Pills */}
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {(['sent', 'delivered', 'read', 'clicked', 'cost'] as const).map(m => (
                      <button
                        key={m}
                        onClick={() => setActiveMetric(m)}
                        style={{
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 500,
                          borderRadius: '6px',
                          border: 'none',
                          cursor: 'pointer',
                          textTransform: 'capitalize',
                          backgroundColor: activeMetric === m ? 'var(--accent-primary, #1e4d3b)' : 'transparent',
                          color: activeMetric === m ? '#ffffff' : '#64748b',
                          transition: 'all 0.15s'
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {renderTrendChart()}
              </div>

              {/* Daily Breakdown Table */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid rgba(0, 0, 0, 0.1)',
                  borderRadius: '14px',
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
                  overflow: 'hidden'
                }}
              >
                <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0, 0, 0, 0.08)', background: 'rgba(30, 77, 59, 0.04)' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>
                    Daily Breakdown
                  </h4>
                </div>

                <div style={{ overflowX: 'auto', maxHeight: '240px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ backgroundColor: 'rgba(0, 0, 0, 0.02)', color: 'var(--text-muted, #64748b)', borderBottom: '1px solid rgba(0, 0, 0, 0.08)' }}>
                        <th style={{ padding: '10px 16px', fontWeight: 500 }}>Date</th>
                        <th style={{ padding: '10px 16px', fontWeight: 500, textAlign: 'right' }}>Sent</th>
                        <th style={{ padding: '10px 16px', fontWeight: 500, textAlign: 'right' }}>Delivered</th>
                        <th style={{ padding: '10px 16px', fontWeight: 500, textAlign: 'right' }}>Read</th>
                        <th style={{ padding: '10px 16px', fontWeight: 500, textAlign: 'right' }}>Clicked</th>
                        <th style={{ padding: '10px 16px', fontWeight: 500, textAlign: 'right' }}>Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {insights.dailyBreakdown.map((row, idx) => (
                        <tr
                          key={row.date}
                          style={{
                            borderBottom: '1px solid rgba(0, 0, 0, 0.06)',
                            backgroundColor: idx % 2 === 0 ? 'transparent' : 'rgba(0, 0, 0, 0.01)'
                          }}
                        >
                          <td style={{ padding: '10px 16px', color: '#0f382c' }}>
                            {new Date(row.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'right', color: '#60a5fa' }}>
                            {row.sent.toLocaleString()}
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'right', color: '#34d399' }}>
                            {row.delivered.toLocaleString()}
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'right', color: '#a78bfa' }}>
                            {row.read.toLocaleString()}
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'right', color: '#fbbf24' }}>
                            {row.clicked.toLocaleString()}
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'right', color: '#f472b6' }}>
                            {row.cost !== null ? `₹${row.cost.toFixed(4)}` : 'N/A'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
