import React, { useState, useEffect } from 'react';
import { fetchJsonWithCache } from '../utils/clientCache';
import {
  MessageSquare,
  Users,
  FileText,
  TrendingUp,
  RefreshCw,
  Calendar,
  Clock,
  Send,
  UserPlus,
  ArrowRight,
  ShieldAlert,
  Sliders,
  Zap
} from 'lucide-react';


interface DashboardPanelProps {
  token: string | null;
  onNavigate: (tab: string) => void;
}

interface MessageLimitData {
  sentToday: number;
  dailyLimit: number;
  remainingLimit: number;
  isExhausted: boolean;
  usagePercentage: number;
  messagingLimitTier: string;
  qualityRating: string;
  lastMetaSyncAt: string | null;
}

interface StatsData {
  messageLimit: MessageLimitData;
  contacts: {
    total: number;
    today: number;
    thisWeek: number;
    starred: number;
  };
  templates: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    draft: number;
  };
  messagesOverview: {
    totalSent: number;
    totalReceived: number;
    totalMessages: number;
  };
}

interface ChartData {
  period: string;
  isHourly: boolean;
  labels: string[];
  sentData: number[];
  receivedData: number[];
  totalSentPeriod: number;
  totalReceivedPeriod: number;
  totalPeriodMessages: number;
}

interface ActivityItem {
  _id: string;
  action: string;
  description: string;
  metadata?: any;
  type: 'template' | 'bulk' | 'contact' | 'automation' | 'setting' | 'system';
  createdAt: string;
}

const API_BASE = (import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

export const DashboardPanel: React.FC<DashboardPanelProps> = ({ token, onNavigate }) => {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [chart, setChart] = useState<ChartData | null>(null);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [isMetaConfigured, setIsMetaConfigured] = useState<boolean>(true);

  // Fetch Meta Settings Status (reuses App.tsx cached /settings response cleanly)
  useEffect(() => {
    const checkMetaStatus = async () => {
      if (!token) return;
      try {
        const data = await fetchJsonWithCache(
          `settings:${token}`,
          async () => {
            const res = await fetch(`${API_BASE}/settings`, {
              headers: { Authorization: `Bearer ${token}` }
            });
            return res.ok ? await res.json() : null;
          },
          60_000
        );
        if (data) {
          setIsMetaConfigured(data.status === 'CONFIGURED');
        }
      } catch (e) {
        console.error('Failed to check Meta status:', e);
      }
    };
    checkMetaStatus();
  }, [token]);

  // Period filter states
  const [period, setPeriod] = useState<'today' | 'this_week' | 'this_month' | 'custom'>('this_week');
  const [startDate, setStartDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState<string>(new Date().toISOString().split('T')[0]);

  // Active chart hover tooltip state
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // Fetch Dashboard Stats
  const fetchStats = async () => {
    try {
      const res = await fetch(`${API_BASE}/dashboard/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Failed to fetch dashboard stats:', err);
    }
  };

  // Fetch Chart Data
  const fetchCharts = async () => {
    try {
      let url = `${API_BASE}/dashboard/charts?period=${period}`;
      if (period === 'custom') {
        url += `&startDate=${startDate}&endDate=${endDate}`;
      }
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setChart(data);
      }
    } catch (err) {
      console.error('Failed to fetch dashboard charts:', err);
    }
  };

  // Fetch Activities
  const fetchActivities = async () => {
    try {
      const res = await fetch(`${API_BASE}/dashboard/activities?limit=15`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setActivities(data.activities || []);
      }
    } catch (err) {
      console.error('Failed to fetch activities:', err);
    }
  };

  // Sync Meta Limit
  const handleSyncMetaLimit = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`${API_BASE}/dashboard/sync-limit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        await fetchStats();
      }
    } catch (err) {
      console.error('Failed to sync Meta limit:', err);
    } finally {
      setSyncing(false);
    }
  };

  const loadAll = async () => {
    setLoading(true);
    await Promise.all([fetchStats(), fetchCharts(), fetchActivities()]);
    setLoading(false);
  };

  useEffect(() => {
    if (token) {
      loadAll();
    }
  }, [token, period, startDate, endDate]);

  const formatTierLabel = (tierStr: string = 'TIER_1K') => {
    const clean = tierStr.replace('TIER_', '');
    if (clean === '250') return 'TIER 250 (250/24h)';
    if (clean === '1K') return 'TIER 1K (1,000/24h)';
    if (clean === '2K') return 'TIER 2K (2,000/24h)';
    if (clean === '10K') return 'TIER 10K (10,000/24h)';
    if (clean === '100K') return 'TIER 100K (100,000/24h)';
    if (clean === 'UNLIMITED') return 'TIER UNLIMITED';
    return `TIER ${clean}`;
  };

  const getRelativeTime = (dateStr: string) => {
    const now = new Date();
    const date = new Date(dateStr);
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 172800) return 'Yesterday';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  // Helper SVG generator for interactive curve chart
  const renderInteractiveChart = () => {
    if (!chart || !chart.labels || chart.labels.length === 0) {
      return (
        <div className="chart-empty-state">
          <TrendingUp size={32} color="#6b7280" />
          <p>No chat message activity recorded for this timeframe.</p>
        </div>
      );
    }

    const labels = chart.labels;
    const sentData = chart.sentData;
    const receivedData = chart.receivedData;

    const maxVal = Math.max(...sentData, ...receivedData, 5);
    const width = 800;
    const height = 260;
    const padding = 35;
    const chartW = width - padding * 2;
    const chartH = height - padding * 2;

    const getX = (index: number) => {
      if (labels.length === 1) return padding + chartW / 2;
      return padding + (index / (labels.length - 1)) * chartW;
    };

    const getY = (val: number) => {
      return height - padding - (val / maxVal) * chartH;
    };

    // Generate SVG path string
    const createPath = (data: number[]) => {
      return data.reduce((acc, val, i) => {
        const x = getX(i);
        const y = getY(val);
        return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
      }, '');
    };

    // Generate Area fill SVG path
    const createAreaPath = (data: number[]) => {
      const linePath = createPath(data);
      const firstX = getX(0);
      const lastX = getX(data.length - 1);
      const bottomY = height - padding;
      return `${linePath} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
    };

    return (
      <div className="interactive-chart-wrapper">
        <svg viewBox={`0 0 ${width} ${height}`} className="svg-chart">
          <defs>
            <linearGradient id="sentGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="receivedGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
            const y = height - padding - ratio * chartH;
            const valLabel = Math.round(ratio * maxVal);
            return (
              <g key={idx}>
                <line x1={padding} y1={y} x2={width - padding} y2={y} stroke="rgba(255,255,255,0.06)" strokeDasharray="4 4" />
                <text x={padding - 8} y={y + 4} fill="#9ca3af" fontSize="10" textAnchor="end">
                  {valLabel}
                </text>
              </g>
            );
          })}

          {/* Area Fills */}
          <path d={createAreaPath(sentData)} fill="url(#sentGrad)" />
          <path d={createAreaPath(receivedData)} fill="url(#receivedGrad)" />

          {/* Lines */}
          <path d={createPath(sentData)} fill="none" stroke="#3b82f6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d={createPath(receivedData)} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

          {/* Data Points & Hover Targets */}
          {labels.map((_, i) => {
            const x = getX(i);
            const ySent = getY(sentData[i]);
            const yRec = getY(receivedData[i]);
            const isHovered = hoverIndex === i;

            return (
              <g key={i} onMouseEnter={() => setHoverIndex(i)} onMouseLeave={() => setHoverIndex(null)}>
                {/* Vertical hover guide line */}
                {isHovered && (
                  <line x1={x} y1={padding} x2={x} y2={height - padding} stroke="rgba(255,255,255,0.2)" strokeDasharray="2 2" />
                )}

                {/* Sent point */}
                <circle cx={x} cy={ySent} r={isHovered ? 5 : 3.5} fill="#3b82f6" stroke="#1e293b" strokeWidth="2" />

                {/* Received point */}
                <circle cx={x} cy={yRec} r={isHovered ? 5 : 3.5} fill="#10b981" stroke="#1e293b" strokeWidth="2" />

                {/* Invisible hover capture rect */}
                <rect
                  x={x - chartW / (labels.length * 2)}
                  y={padding}
                  width={chartW / labels.length}
                  height={chartH}
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                />
              </g>
            );
          })}

          {/* X Axis Labels */}
          {labels.map((lbl, i) => {
            // Skip labels if too crowded
            const showEvery = labels.length > 20 ? 4 : labels.length > 10 ? 2 : 1;
            if (i % showEvery !== 0 && i !== labels.length - 1) return null;
            const x = getX(i);
            return (
              <text key={i} x={x} y={height - 10} fill="#9ca3af" fontSize="10" textAnchor="middle">
                {chart.isHourly ? lbl : lbl.slice(5)}
              </text>
            );
          })}
        </svg>

        {/* Hover Tooltip Popup */}
        {hoverIndex !== null && (
          <div
            className="chart-tooltip-popup"
            style={{
              left: `${(getX(hoverIndex) / width) * 100}%`
            }}
          >
            <div className="tooltip-header">{labels[hoverIndex]}</div>
            <div className="tooltip-row sent">
              <span className="dot"></span> Sent: <strong>{sentData[hoverIndex]}</strong>
            </div>
            <div className="tooltip-row received">
              <span className="dot"></span> Received: <strong>{receivedData[hoverIndex]}</strong>
            </div>
          </div>
        )}
      </div>
    );
  };

  if (loading && !stats) {
    return (
      <div className="dashboard-container animate-fade-in" style={{ padding: '24px' }}>
        {/* Realistic Dashboard Skeleton Cards & Shimmer UI */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Header Skeleton */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div className="skeleton-shimmer" style={{ width: '260px', height: '28px', borderRadius: '8px' }}></div>
              <div className="skeleton-shimmer" style={{ width: '380px', height: '14px', borderRadius: '6px' }}></div>
            </div>
            <div className="skeleton-shimmer" style={{ width: '140px', height: '36px', borderRadius: '8px' }}></div>
          </div>

          {/* 4 Stats Cards Skeleton */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', borderRadius: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="skeleton-shimmer" style={{ width: '90px', height: '14px' }}></div>
                  <div className="skeleton-shimmer" style={{ width: '32px', height: '32px', borderRadius: '50%' }}></div>
                </div>
                <div className="skeleton-shimmer" style={{ width: '130px', height: '30px' }}></div>
                <div className="skeleton-shimmer" style={{ width: '160px', height: '12px' }}></div>
              </div>
            ))}
          </div>

          {/* Chart & Recent Activity Skeleton */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' }}>
            <div className="glass-panel" style={{ padding: '24px', minHeight: '300px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderRadius: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <div className="skeleton-shimmer" style={{ width: '180px', height: '20px' }}></div>
                <div className="skeleton-shimmer" style={{ width: '100px', height: '24px', borderRadius: '12px' }}></div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: '16px', height: '180px', paddingBottom: '10px' }}>
                {[35, 60, 85, 45, 90, 65, 80, 55, 95, 70, 50, 75].map((h, idx) => (
                  <div key={idx} className="skeleton-shimmer" style={{ flex: 1, height: `${h}%`, borderRadius: '6px 6px 0 0' }}></div>
                ))}
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '24px', minHeight: '300px', display: 'flex', flexDirection: 'column', gap: '16px', borderRadius: '16px' }}>
              <div className="skeleton-shimmer" style={{ width: '150px', height: '20px' }}></div>
              {[1, 2, 3, 4].map(j => (
                <div key={j} style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                  <div className="skeleton-shimmer" style={{ width: '36px', height: '36px', borderRadius: '50%', flexShrink: 0 }}></div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div className="skeleton-shimmer" style={{ width: '75%', height: '14px' }}></div>
                    <div className="skeleton-shimmer" style={{ width: '45%', height: '10px' }}></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const limit = stats?.messageLimit;
  const isExhausted = limit?.isExhausted || false;
  const usagePercentage = limit?.usagePercentage || 0;

  return (
    <div className="dashboard-container">
      {/* WhatsApp Setup Pending Banner */}
      {!isMetaConfigured && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(254, 243, 199, 0.95) 0%, rgba(253, 230, 138, 0.85) 100%)',
          border: '1px solid rgba(245, 158, 11, 0.4)',
          borderRadius: '16px',
          padding: '18px 24px',
          marginBottom: '24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          boxShadow: '0 8px 24px rgba(245, 158, 11, 0.15)',
          animation: 'fadeIn 0.3s ease-in-out'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'rgba(217, 119, 6, 0.18)',
              border: '1px solid rgba(217, 119, 6, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#b45309',
              flexShrink: 0
            }}>
              <ShieldAlert size={24} />
            </div>
            <div>
              <div style={{ fontSize: '15.5px', fontWeight: 700, color: '#78350f', marginBottom: '4px', letterSpacing: '-0.2px' }}>
                WhatsApp Setup — Status: Setup Required
              </div>
              <div style={{ fontSize: '13.5px', color: '#92400e', fontWeight: 500, lineHeight: 1.4 }}>
                Your WhatsApp Meta Cloud API configuration is incomplete. Please complete setup from CRM Settings to enable messaging.
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate('settings')}
            style={{
              padding: '10px 20px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
              color: '#ffffff',
              border: 'none',
              fontWeight: 700,
              fontSize: '13.5px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 14px rgba(180, 83, 9, 0.35)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            Complete WhatsApp Setup <ArrowRight size={16} />
          </button>
        </div>
      )}

      {/* Dashboard Top Header & Controls */}
      <div className="dashboard-header-bar">
        <div>
          <h1 className="dashboard-title">
            <Zap size={24} color="#3b82f6" /> Dashboard & Analytics
          </h1>
          <p className="dashboard-subtitle">
            Real-time Meta messaging limits, chat performance, and recent team activity
          </p>
        </div>

        <div className="dashboard-controls">
          {/* Period Selector */}
          <div className="period-tabs">
            <button
              className={`period-btn ${period === 'today' ? 'active' : ''}`}
              onClick={() => setPeriod('today')}
            >
              Today
            </button>
            <button
              className={`period-btn ${period === 'this_week' ? 'active' : ''}`}
              onClick={() => setPeriod('this_week')}
            >
              This Week
            </button>
            <button
              className={`period-btn ${period === 'this_month' ? 'active' : ''}`}
              onClick={() => setPeriod('this_month')}
            >
              This Month
            </button>
            <button
              className={`period-btn ${period === 'custom' ? 'active' : ''}`}
              onClick={() => setPeriod('custom')}
            >
              <Calendar size={14} /> Custom Date
            </button>
          </div>

          {/* Refresh / Sync Button */}
          <button
            className="refresh-btn"
            onClick={handleSyncMetaLimit}
            disabled={syncing}
            title="Sync Meta Limits & Refresh Data"
          >
            <RefreshCw className={syncing ? 'animate-spin' : ''} size={16} />
            <span>{syncing ? 'Syncing...' : 'Sync Meta Limit'}</span>
          </button>
        </div>
      </div>

      {/* Custom Date Range Picker */}
      {period === 'custom' && (
        <div className="custom-date-bar">
          <div className="date-input-group">
            <label>Start Date:</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="date-input-group">
            <label>End Date:</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>
      )}

      {/* Daily Meta Limit Exhaustion Alert Banner */}
      {isExhausted && (
        <div className="limit-exhausted-banner">
          <ShieldAlert size={24} color="#ef4444" />
          <div className="banner-text">
            <h4>Daily Meta Messaging Limit Reached ({limit?.sentToday} / {limit?.dailyLimit} messages sent today)</h4>
            <p>
              Your Meta 24-hour message limit has been completely exhausted. Template message dispatches and Bulk Sender execution are currently paused. Please try again after 24 hours.
            </p>
          </div>
        </div>
      )}

      {/* Top 4 KPI Metric Cards */}
      <div className="kpi-cards-grid">
        {/* 1. Message Limit Usage Card */}
        <div className={`kpi-card limit-card ${isExhausted ? 'exhausted' : ''}`}>
          <div className="kpi-header">
            <div className="kpi-title-wrap">
              <span className="kpi-icon limit-icon">
                <Sliders size={20} />
              </span>
              <div>
                <h3>Message Limit Usage</h3>
                <span className="tier-badge">{formatTierLabel(limit?.messagingLimitTier)}</span>
              </div>
            </div>
            <span className={`status-pill ${isExhausted ? 'red' : usagePercentage > 80 ? 'yellow' : 'green'}`}>
              {isExhausted ? 'Limit Exhausted' : usagePercentage > 80 ? 'Near Limit' : 'Healthy'}
            </span>
          </div>

          <div className="kpi-body">
            <div className="limit-numbers">
              <div className="big-stat">
                {limit?.sentToday?.toLocaleString() || 0}
                <span className="total-stat"> / {limit?.dailyLimit?.toLocaleString() || 1000} sent</span>
              </div>
              <div className="remaining-stat">
                {limit?.remainingLimit?.toLocaleString() || 0} remaining
              </div>
            </div>

            {/* Visual Usage Meter Bar */}
            <div className="usage-meter-track">
              <div
                className={`usage-meter-fill ${isExhausted ? 'red' : usagePercentage > 80 ? 'yellow' : 'green'}`}
                style={{ width: `${Math.min(100, usagePercentage)}%` }}
              ></div>
            </div>
            <div className="usage-meter-footer">
              <span>{usagePercentage}% used today</span>
              <span>Reset in 24h</span>
            </div>
          </div>
        </div>

        {/* 2. Total Contacts Card */}
        <div className="kpi-card contacts-card" onClick={() => onNavigate('contacts')} style={{ cursor: 'pointer' }}>
          <div className="kpi-header">
            <div className="kpi-title-wrap">
              <span className="kpi-icon contacts-icon">
                <Users size={20} />
              </span>
              <div>
                <h3>Total Contacts</h3>
                <span className="sub-label">CRM Audience</span>
              </div>
            </div>
            <button className="kpi-arrow-btn">
              <ArrowRight size={16} />
            </button>
          </div>

          <div className="kpi-body">
            <div className="big-stat">{stats?.contacts.total?.toLocaleString() || 0}</div>
            <div className="kpi-sub-stats">
              <span className="badge-sub green">+{stats?.contacts.today || 0} added today</span>
              <span className="badge-sub yellow">{stats?.contacts.starred || 0} starred</span>
            </div>
          </div>
        </div>

        {/* 3. Total Templates Card */}
        <div className="kpi-card templates-card" onClick={() => onNavigate('templates')} style={{ cursor: 'pointer' }}>
          <div className="kpi-header">
            <div className="kpi-title-wrap">
              <span className="kpi-icon templates-icon">
                <FileText size={20} />
              </span>
              <div>
                <h3>Total Templates</h3>
                <span className="sub-label">Meta Approved</span>
              </div>
            </div>
            <button className="kpi-arrow-btn">
              <ArrowRight size={16} />
            </button>
          </div>

          <div className="kpi-body">
            <div className="big-stat">{stats?.templates.total || 0}</div>
            <div className="template-pills-row">
              <span className="t-pill green" title="Approved">{stats?.templates.approved || 0} Approved</span>
              <span className="t-pill yellow" title="Pending">{stats?.templates.pending || 0} Pending</span>
              <span className="t-pill red" title="Rejected">{stats?.templates.rejected || 0} Rejected</span>
              <span className="t-pill gray" title="Draft">{stats?.templates.draft || 0} Draft</span>
            </div>
          </div>
        </div>

        {/* 4. Messages Overview Card */}
        <div className="kpi-card messages-card">
          <div className="kpi-header">
            <div className="kpi-title-wrap">
              <span className="kpi-icon messages-icon">
                <MessageSquare size={20} />
              </span>
              <div>
                <h3>Chat Messages</h3>
                <span className="sub-label">All Time CRM Total</span>
              </div>
            </div>
          </div>

          <div className="kpi-body">
            <div className="big-stat">{stats?.messagesOverview.totalMessages?.toLocaleString() || 0}</div>
            <div className="kpi-sub-stats">
              <span className="badge-sub blue">Outbound: {stats?.messagesOverview.totalSent?.toLocaleString() || 0}</span>
              <span className="badge-sub emerald">Inbound: {stats?.messagesOverview.totalReceived?.toLocaleString() || 0}</span>
            </div>
          </div>
        </div>

        {/* 5. Billing & Payments Card */}
        {/* <div className="kpi-card billing-card">
          <div className="kpi-header">
            <div className="kpi-title-wrap">
              <span className="kpi-icon billing-icon" style={{ backgroundColor: 'rgba(236, 72, 153, 0.15)', color: '#ec4899', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', borderRadius: '8px' }}>
                <CreditCard size={20} />
              </span>
              <div>
                <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Billing & Payments</h3>
                <span className="sub-label" style={{ fontSize: '11px', color: '#9ca3af' }}>Meta Business Suite</span>
              </div>
            </div>
            <a
              href="https://business.facebook.com/billing_hub/payment_activity"
              target="_blank"
              rel="noopener noreferrer"
              className="kpi-arrow-btn"
              title="Open Meta Business Billing Hub"
              style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <ExternalLink size={16} color="#9ca3af" />
            </a>
          </div>

          <div className="kpi-body" style={{ marginTop: '12px' }}>
            <div style={{ fontSize: '12px', color: '#9ca3af', marginBottom: '12px', lineHeight: '1.4' }}>
              View Meta WhatsApp invoices, payment methods & conversation pricing history directly on Facebook.
            </div>
            <a
              href="https://business.facebook.com/billing_hub/payment_activity"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: 'rgba(236, 72, 153, 0.12)',
                color: '#f472b6',
                border: '1px solid rgba(236, 72, 153, 0.25)',
                textDecoration: 'none',
                padding: '6px 12px',
                borderRadius: '8px',
                fontWeight: 500,
                fontSize: '12px',
                transition: 'all 0.15s ease'
              }}
            >
              Manage Invoices & Billing <ExternalLink size={12} />
            </a>
          </div>
        </div> */}
      </div>


      {/* Main Analytics Layout: Left Chart + Right Activity Feed */}
      <div className="dashboard-main-grid">
        {/* Left Box: Sent & Received Chat Messages Chart */}
        <div className="dashboard-chart-box">
          <div className="chart-box-header">
            <div>
              <h2>
                <TrendingUp size={18} color="#10b981" /> Daily Sent & Received Chat Messages
              </h2>
              <p className="chart-subtitle">
                {period === 'today'
                  ? 'Showing hourly Breakdown for Today'
                  : period === 'this_week'
                  ? 'Showing daily breakdown for Current Week'
                  : period === 'this_month'
                  ? 'Showing daily breakdown for Current Month'
                  : `Custom period: ${startDate} to ${endDate}`}
              </p>
            </div>

            {/* Chart Summary Badges & Legend */}
            <div className="chart-summary-legend">
              <div className="legend-item sent">
                <span className="legend-dot"></span>
                <span>Sent ({chart?.totalSentPeriod || 0})</span>
              </div>
              <div className="legend-item received">
                <span className="legend-dot"></span>
                <span>Received ({chart?.totalReceivedPeriod || 0})</span>
              </div>
            </div>
          </div>

          {/* Interactive Chart Graphics */}
          {renderInteractiveChart()}
        </div>

        {/* Right Box: Recent Activity List */}
        <div className="dashboard-activity-box">
          <div className="activity-box-header">
            <h2>
              <Clock size={18} color="#3b82f6" /> Recent Activity
            </h2>
            <span className="activity-count-tag">{activities.length} recent</span>
          </div>

          <div className="activity-list-container">
            {activities.length === 0 ? (
              <div className="activity-empty">
                <Clock size={28} color="#6b7280" />
                <p>No recent activities recorded yet.</p>
              </div>
            ) : (
              activities.map((act) => {
                let icon = <Zap size={16} color="#3b82f6" />;
                let targetTab = 'inbox';
                let actionBtnLabel = 'View';

                if (act.type === 'template') {
                  icon = <FileText size={16} color="#10b981" />;
                  targetTab = 'templates';
                  actionBtnLabel = 'Templates';
                } else if (act.type === 'bulk') {
                  icon = <Send size={16} color="#ec4899" />;
                  targetTab = 'bulk';
                  actionBtnLabel = 'Bulk Sender';
                } else if (act.type === 'contact') {
                  icon = <UserPlus size={16} color="#8b5cf6" />;
                  targetTab = 'contacts';
                  actionBtnLabel = 'Contacts';
                } else if (act.action === 'LIMIT_REACHED') {
                  icon = <ShieldAlert size={16} color="#ef4444" />;
                }

                return (
                  <div key={act._id} className="activity-item-row">
                    <div className="activity-icon-bubble">{icon}</div>

                    <div className="activity-details">
                      <div className="activity-desc">{act.description}</div>
                      <div className="activity-time">{getRelativeTime(act.createdAt)}</div>
                    </div>

                    {targetTab && (
                      <button
                        className="activity-action-btn"
                        onClick={() => onNavigate(targetTab)}
                        title={`Navigate to ${actionBtnLabel}`}
                      >
                        {actionBtnLabel}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
