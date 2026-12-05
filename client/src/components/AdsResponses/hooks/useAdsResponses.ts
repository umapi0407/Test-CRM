import { useState, useEffect, useCallback, useRef } from 'react';
import type { AdResponseItemData, AdsStats, AdResponseStatus, AdTeamMember } from '../types';

interface UseAdsResponsesOptions {
  token: string | null;
  apiBase: string;
  socket?: any;
}

export function useAdsResponses({ token, apiBase, socket }: UseAdsResponsesOptions) {
  const [responses, setResponses] = useState<AdResponseItemData[]>([]);
  const [stats, setStats] = useState<AdsStats>({
    totalResponses: 0,
    newResponses: 0,
    unreadResponses: 0,
    repliedResponses: 0,
    convertedResponses: 0,
    pendingResponses: 0
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingStats, setIsLoadingStats] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters state
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [adFilter, setAdFilter] = useState<string>('all');
  const [assignedFilter, setAssignedFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  // Auxiliary data for dropdowns
  const [teamMembers, setTeamMembers] = useState<AdTeamMember[]>([]);
  const [distinctAds, setDistinctAds] = useState<{ adId: string; headline: string; campaignName: string; count: number }[]>([]);

  const searchDebounceRef = useRef<any>(null);

  const fetchStats = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoadingStats(true);
      const res = await fetch(`${apiBase}/ads-responses/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success && json.data) {
        setStats(json.data);
      }
    } catch (err: any) {
      console.error('[ADS STATS FETCH ERROR]', err);
    } finally {
      setIsLoadingStats(false);
    }
  }, [token, apiBase]);

  const fetchDistinctAds = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${apiBase}/ads-responses/ads`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setDistinctAds(json.data);
      }
    } catch (err: any) {
      console.error('[ADS DISTINCT FETCH ERROR]', err);
    }
  }, [token, apiBase]);

  const fetchTeamMembers = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${apiBase}/team?limit=100`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success && json.data?.members) {
        setTeamMembers(json.data.members);
      }
    } catch (err: any) {
      console.error('[ADS TEAM FETCH ERROR]', err);
    }
  }, [token, apiBase]);

  const fetchResponses = useCallback(async (pageToFetch = currentPage) => {
    if (!token) return;
    try {
      setIsLoading(true);
      setError(null);

      const params = new URLSearchParams();
      params.append('page', String(pageToFetch));
      params.append('limit', '20');

      if (statusFilter && statusFilter !== 'all') {
        params.append('status', statusFilter);
      }
      if (searchQuery.trim()) {
        params.append('search', searchQuery.trim());
      }
      if (adFilter && adFilter !== 'all') {
        params.append('adId', adFilter);
      }
      if (assignedFilter && assignedFilter !== 'all') {
        params.append('assignedTo', assignedFilter);
      }
      if (startDate) {
        params.append('startDate', startDate);
      }
      if (endDate) {
        params.append('endDate', endDate);
      }

      const res = await fetch(`${apiBase}/ads-responses?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();

      if (json.success && json.data) {
        setResponses(json.data.responses || []);
        setTotalPages(json.data.pagination?.pages || 1);
        setTotalCount(json.data.pagination?.total || 0);
        setCurrentPage(json.data.pagination?.page || pageToFetch);
      } else {
        setError(json.error || 'Failed to load Ads Responses');
      }
    } catch (err: any) {
      console.error('[ADS RESPONSES FETCH ERROR]', err);
      setError(err.message || 'Network error');
    } finally {
      setIsLoading(false);
    }
  }, [token, apiBase, currentPage, statusFilter, searchQuery, adFilter, assignedFilter, startDate, endDate]);

  // Initial loads
  useEffect(() => {
    fetchStats();
    fetchDistinctAds();
    fetchTeamMembers();
  }, [fetchStats, fetchDistinctAds, fetchTeamMembers]);

  // Debounced search / filter triggers
  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      fetchResponses(1);
    }, 250);

    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [statusFilter, searchQuery, adFilter, assignedFilter, startDate, endDate]);

  // Real-time socket listeners
  useEffect(() => {
    if (!socket) return;

    const handleNewAdResponse = (payload: any) => {
      console.log('[SOCKET] new_ad_response received:', payload);
      fetchStats();
      fetchDistinctAds();

      if (payload?.adResponse) {
        const item: AdResponseItemData = payload.adResponse;
        setResponses(prev => {
          const exists = prev.some(r => r._id === item._id);
          if (exists) {
            return prev.map(r => r._id === item._id ? item : r);
          }
          return [item, ...prev];
        });
      }
    };

    const handleAdResponseUpdated = (updatedItem: AdResponseItemData) => {
      if (!updatedItem?._id) return;
      setResponses(prev => prev.map(r => r._id === updatedItem._id ? updatedItem : r));
      fetchStats();
    };

    socket.on('new_ad_response', handleNewAdResponse);
    socket.on('ad_response_updated', handleAdResponseUpdated);

    return () => {
      socket.off('new_ad_response', handleNewAdResponse);
      socket.off('ad_response_updated', handleAdResponseUpdated);
    };
  }, [socket, fetchStats, fetchDistinctAds]);

  // Actions
  const updateStatus = async (responseId: string, newStatus: AdResponseStatus) => {
    if (!token) return false;
    try {
      // Optimistic update
      setResponses(prev => prev.map(r => r._id === responseId ? { ...r, responseStatus: newStatus } : r));

      const res = await fetch(`${apiBase}/ads-responses/${responseId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status: newStatus })
      });
      const json = await res.json();
      if (json.success && json.data) {
        setResponses(prev => prev.map(r => r._id === responseId ? json.data : r));
        fetchStats();
        return true;
      }
      return false;
    } catch (err) {
      console.error('[UPDATE STATUS ERROR]', err);
      fetchResponses();
      return false;
    }
  };

  const assignResponse = async (responseId: string, assignedToUserId: string | null) => {
    if (!token) return false;
    try {
      const res = await fetch(`${apiBase}/ads-responses/${responseId}/assign`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ assignedTo: assignedToUserId })
      });
      const json = await res.json();
      if (json.success && json.data) {
        setResponses(prev => prev.map(r => r._id === responseId ? json.data : r));
        return true;
      }
      return false;
    } catch (err) {
      console.error('[ASSIGN RESPONSE ERROR]', err);
      return false;
    }
  };

  const markAsRead = async (responseId: string) => {
    if (!token) return;
    try {
      setResponses(prev => prev.map(r => r._id === responseId ? { ...r, unreadCount: 0 } : r));
      await fetch(`${apiBase}/ads-responses/${responseId}/mark-read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchStats();
    } catch (err) {
      console.error('[MARK READ ERROR]', err);
    }
  };

  return {
    responses,
    stats,
    isLoading,
    isLoadingStats,
    error,
    // Filters & Pagination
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
    // Aux
    teamMembers,
    distinctAds,
    // Actions
    fetchResponses,
    fetchStats,
    updateStatus,
    assignResponse,
    markAsRead
  };
}

