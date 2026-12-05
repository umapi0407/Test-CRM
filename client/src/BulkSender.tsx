import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { fetchJsonWithCache } from './utils/clientCache';
import {
  Upload,
  FileSpreadsheet,
  Play,
  RefreshCw,
  Download,
  Eye,
  Trash2,
  CheckCircle2,
  Database
} from 'lucide-react';
import { CustomDropdown } from './components/CustomDropdown';

const API_BASE = (import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

export const formatMetaError = (errorMsg?: string) => {
  if (!errorMsg) return errorMsg;

  // 1. Try to parse as JSON first (since we now save both raw and friendly errors)
  try {
    const parsed = JSON.parse(errorMsg);
    if (parsed && (parsed.friendly || parsed.raw)) {
      const isLocalDev =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        (import.meta.env && import.meta.env.DEV);
      return isLocalDev ? parsed.raw : parsed.friendly;
    }
  } catch (e) {
    // If parsing fails, it's a legacy plain-text error from older records
  }

  // 2. Fallback check for legacy plain-text strings
  const lower = errorMsg.toLowerCase();

  const isEcoHealth =
    lower.includes('ecosystem health') ||
    lower.includes('eco health') ||
    lower.includes("can't be sent on this number") ||
    lower.includes("cannot be sent to this number") ||
    lower.includes("ecosystem");

  const isTimeout =
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('network');

  if (isEcoHealth) {
    return "The sending limit from Meta for this number has been reached. Please try sending a template to this number again after some time (1 day / 1 week / 1 month).";
  }

  if (isTimeout) {
    return "Failed to send due to a network/timeout issue. Please check your internet connection or Meta API status and try again.";
  }

  return errorMsg;
};

interface BulkSenderProps {
  token: string | null;
  templates: any[];
  socket: any;
  showToastMsg: (message: string, type?: 'success' | 'error') => void;
  currentUser?: any;
}

export default function BulkSender({ token, templates, socket, showToastMsg, currentUser }: BulkSenderProps) {
  const [bulkTab, setBulkTab] = useState<'create' | 'history'>('create');
  // Campaigns list state & pagination
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [campaignsPage, setCampaignsPage] = useState(1);
  const [campaignsPagination, setCampaignsPagination] = useState({ page: 1, limit: 3, totalPages: 1, total: 0, hasMore: false });
  const [, setIsLoadingCampaigns] = useState(false);
  const [isLoadingMoreCampaigns, setIsLoadingMoreCampaigns] = useState(false);

  const [selectedCampaign, setSelectedCampaign] = useState<any | null>(null);
  const [campaignLogs, setCampaignLogs] = useState<any[]>([]);
  const [logsPagination, setLogsPagination] = useState({ page: 1, limit: 30, totalPages: 1, total: 0, hasMore: false });
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [, setIsLoadingMoreLogs] = useState(false);
  const [logsFilterStatus, setLogsFilterStatus] = useState<string>('');

  // Campaign creation form state
  const [campaignName, setCampaignName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<any | null>(null);
  const [headerParam, setHeaderParam] = useState('');
  const [headerFileBase64, setHeaderFileBase64] = useState<string | null>(null);
  const [headerFileName, setHeaderFileName] = useState('');
  const [isUploadingHeaderMedia, setIsUploadingHeaderMedia] = useState(false);
  const [isMigratingStorage, setIsMigratingStorage] = useState(false);

  // File upload preview state
  const [parsedRecords, setParsedRecords] = useState<any[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState('');
  const [isSubmittingCampaign, setIsSubmittingCampaign] = useState(false);

  // CRM Contacts Import States
  const [contacts, setContacts] = useState<any[]>([]);
  const [importSource, setImportSource] = useState<'file' | 'crm'>('file');
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [importName, setImportName] = useState(true);

  // Scheduling & Throttling
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState('');

  // Live Preview Selected Row Index
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewPage, setPreviewPage] = useState(1);

  // Meta Message Limit State
  const [limitUsage, setLimitUsage] = useState<any>(null);

  // Campaign Delete State
  const [campaignToDelete, setCampaignToDelete] = useState<any | null>(null);
  const [isDeletingCampaign, setIsDeletingCampaign] = useState(false);
  const isTeamLeader = currentUser?.role !== 'agent';

  const handleDeleteCampaign = async (campaign: any) => {
    if (!token || !campaign) return;
    setIsDeletingCampaign(true);
    try {
      const res = await fetch(`${API_BASE}/campaigns/${campaign._id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete campaign');
      }

      showToastMsg('Campaign deleted successfully', 'success');

      setCampaigns(prev => prev.filter(c => c._id !== campaign._id));
      if (selectedCampaign?._id === campaign._id) {
        setSelectedCampaign(null);
      }
      setCampaignToDelete(null);
    } catch (err: any) {
      console.error('Delete campaign error:', err);
      showToastMsg(err.message || 'Failed to delete campaign', 'error');
    } finally {
      setIsDeletingCampaign(false);
    }
  };

  // Fetch limit usage on load
  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE}/dashboard/stats`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data && data.messageLimit) {
          setLimitUsage(data.messageLimit);
        }
      })
      .catch(err => console.error('Failed to fetch message limit in BulkSender:', err));
  }, [token]);

  // Reset pagination/index when new parsed records are loaded or cleared
  useEffect(() => {
    setPreviewPage(1);
    setPreviewIndex(0);
  }, [parsedRecords.length]);

  // Fetch campaigns on load; defer heavy 1000-contact CRM fetch until user selects CRM Contact Tags source
  useEffect(() => {
    if (token) {
      fetchCampaigns();
    }
  }, [token]);

  const fetchContacts = async () => {
    try {
      const data = await fetchJsonWithCache(
        `bulk_contacts:${token}`,
        async () => {
          const res = await fetch(`${API_BASE}/contacts?limit=1000`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (!res.ok) return null;
          return await res.json();
        },
        60_000
      );
      if (data) {
        setContacts(Array.isArray(data) ? data : (data.contacts || []));
      }
    } catch (err) {
      console.error('Failed to load contacts for Bulk Sender:', err);
    }
  };

  const parseVariables = (text: string) => {
    const matches = text.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    const unique: string[] = [];
    for (const match of matches) {
      if (!unique.includes(match)) {
        unique.push(match);
      }
    }
    // If all placeholders are numeric, sort numerically for backward compatibility
    const isAllNumeric = unique.every(item => /^\{\{\d+\}\}$/.test(item));
    if (isAllNumeric) {
      unique.sort((a, b) => {
        const numA = parseInt(a.replace(/\D/g, ''), 10);
        const numB = parseInt(b.replace(/\D/g, ''), 10);
        return numA - numB;
      });
    }
    return unique;
  };

  const getCleanVarName = (rawVar: string, index: number) => {
    const clean = rawVar.replace(/[\{\}]/g, '').trim();
    if (/^\d+$/.test(clean)) {
      return index === 0 ? 'name' : `param${clean}`;
    }
    return clean;
  };

  const getSampleValuesForVar = (cleanName: string, _index?: number) => {
    const lower = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (lower.includes('name') || lower.includes('customer') || lower.includes('client') || lower.includes('user') || lower.includes('patient')) {
      return ['Rahul Sharma', 'Priya Patel'];
    }
    if (lower.includes('date') || lower.includes('day') || lower.includes('appointment')) {
      return ['2026-09-05', '2026-09-06'];
    }
    if (lower.includes('time') || lower.includes('slot') || lower.includes('hour')) {
      return ['10:30 AM', '02:00 PM'];
    }
    if (lower.includes('otp') || lower.includes('code') || lower.includes('pin')) {
      return ['482910', '739104'];
    }
    if (lower.includes('link') || lower.includes('url')) {
      return ['https://example.com/inv1', 'https://example.com/inv2'];
    }
    return [`Sample ${cleanName} 1`, `Sample ${cleanName} 2`];
  };

  interface TemplateVarDetail {
    raw: string;
    cleanName: string;
    sample1: string;
    sample2: string;
  }

  const getTemplateVarDetails = (template: any): TemplateVarDetail[] => {
    if (!template || !template.body) return [];
    const vars = parseVariables(template.body);
    return vars.map((v, idx) => {
      const cleanName = getCleanVarName(v, idx);
      const [sample1, sample2] = getSampleValuesForVar(cleanName, idx);
      return {
        raw: v,
        cleanName,
        sample1,
        sample2
      };
    });
  };

  const templateVars = selectedTemplate ? parseVariables(selectedTemplate.body || '') : [];
  const templateVarDetails = selectedTemplate ? getTemplateVarDetails(selectedTemplate) : [];
  const headerVars = (selectedTemplate?.header?.text) ? parseVariables(selectedTemplate.header.text) : [];
  const hasParameters = templateVars.length > 0 || headerVars.length > 0;

  // Dynamic template parameter inputs state
  const [paramInputs, setParamInputs] = useState<string[]>([]);

  // Helper to resolve placeholders for the dynamic preview
  const resolvePlaceholders = (text: string, record: any) => {
    if (!text || !record) return '';
    return text.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_match, key) => {
      const rawKey = key.trim();
      const normKey = rawKey.toLowerCase().replace(/[^a-z0-9]/g, '');

      if (record[rawKey] !== undefined && record[rawKey] !== '') return String(record[rawKey]);
      if (record[normKey] !== undefined && record[normKey] !== '') return String(record[normKey]);

      // Case-insensitive lookup over record keys
      for (const [k, v] of Object.entries(record)) {
        if (k.toLowerCase().replace(/[^a-z0-9]/g, '') === normKey && v !== undefined && v !== '') {
          return String(v);
        }
      }

      // Handle positional indices e.g. {{1}}, {{2}}
      if (/^\d+$/.test(rawKey)) {
        const idx = parseInt(rawKey, 10);
        if (record[`param${idx}`] !== undefined && record[`param${idx}`] !== '') return String(record[`param${idx}`]);
        if (record[`var${idx}`] !== undefined && record[`var${idx}`] !== '') return String(record[`var${idx}`]);
        if (idx === 1 && record.name) return String(record.name);
        if (idx === 2 && record.orderId) return String(record.orderId);
        if (idx === 3 && record.amount) return String(record.amount);
      }

      return '';
    });
  };

  const handleParamInputChange = (index: number, val: string) => {
    setParamInputs(prev => {
      const next = [...prev];
      next[index] = val;
      return next;
    });
  };

  // Sync parameter inputs with selected template variables
  useEffect(() => {
    if (selectedTemplate) {
      const varDetails = getTemplateVarDetails(selectedTemplate);
      const initialInputs = varDetails.map((v, idx) => {
        if (importName && idx === 0 && (v.cleanName === 'name' || /^\d+$/.test(v.raw.replace(/[\{\}]/g, '')))) {
          return '{{name}}';
        }
        return `{{${v.cleanName}}}`;
      });
      setParamInputs(initialInputs);
    } else {
      setParamInputs([]);
    }
  }, [selectedTemplate, importName]);

  // Compute unique tags from loaded contacts
  const availableTags = React.useMemo(() => {
    const tagsSet = new Set<string>();
    contacts.forEach(c => {
      if (c.tags && Array.isArray(c.tags)) {
        c.tags.forEach((t: string) => {
          if (t && t.trim() !== '') {
            tagsSet.add(t.trim());
          }
        });
      }
    });
    return Array.from(tagsSet);
  }, [contacts]);

  const handleImportSourceChange = (source: 'file' | 'crm') => {
    setImportSource(source);
    setParsedRecords([]);
    setFileName('');
    setSelectedTag('');
    if (source === 'crm' && contacts.length === 0 && token) {
      fetchContacts();
    }
  };

  const handleTagChange = (tag: string) => {
    setSelectedTag(tag);
    if (!tag) {
      setParsedRecords([]);
      setFileName('');
      return;
    }

    const filtered = contacts.filter(c => c.tags && c.tags.includes(tag));
    const records = filtered.map(c => ({
      phone: c.phone,
      name: c.name || '',
      orderId: c.customAttributes?.orderId || c.customAttributes?.['order_id'] || c.customAttributes?.OrderId || '',
      amount: c.customAttributes?.amount || c.customAttributes?.['amount'] || c.customAttributes?.Amount || ''
    }));

    setParsedRecords(records);
    setFileName(`CRM Contacts with Tag: ${tag} (${records.length} contacts)`);

    // Auto-generate a default campaign name if empty
    if (!campaignName) {
      setCampaignName(`${tag} Tag Campaign`);
    }
  };

  // Sync / Real-time update campaign progress
  useEffect(() => {
    if (!socket) return;

    const handleCampaignUpdate = (updatedCampaign: any) => {
      console.log('[SOCKET] Campaign update received:', updatedCampaign);
      // Update in campaigns list
      setCampaigns((prev: any[]) => prev.map(c => c._id === updatedCampaign._id ? updatedCampaign : c));

      // Update selected campaign if matches
      setSelectedCampaign((prev: any) => {
        if (prev && prev._id === updatedCampaign._id) {
          return updatedCampaign;
        }
        return prev;
      });
    };

    socket.on('campaign_status_update', handleCampaignUpdate);
    return () => {
      socket.off('campaign_status_update', handleCampaignUpdate);
    };
  }, [socket]);

  // Load logs when active campaign or page changes
  useEffect(() => {
    if (token && selectedCampaign) {
      fetchCampaignLogs(selectedCampaign._id, logsPagination.page, logsFilterStatus);
    }
  }, [token, selectedCampaign?._id, logsPagination.page, logsFilterStatus]);

  // Visibility-aware campaign log fallback sync (Socket.IO pushes real-time campaign_status_update events)
  useEffect(() => {
    if (!token || !selectedCampaign || (selectedCampaign.status !== 'PROCESSING' && selectedCampaign.status !== 'PENDING')) {
      return;
    }
    const campaignId = selectedCampaign._id;
    const refreshActive = () => {
      if (!document.hidden) {
        fetchCampaignDetails(campaignId);
        fetchCampaignLogs(campaignId, logsPagination.page, logsFilterStatus);
      }
    };
    const interval = setInterval(refreshActive, 10000);
    const onVisibility = () => { if (!document.hidden) refreshActive(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [token, selectedCampaign?._id, selectedCampaign?.status, logsPagination.page, logsFilterStatus]);

  // API Call: Fetch campaigns list in progressive 3-by-3 batches
  const fetchCampaigns = async (page = 1, isAppend = false) => {
    try {
      if (isAppend) {
        setIsLoadingMoreCampaigns(true);
      } else {
        setIsLoadingCampaigns(true);
      }

      const res = await fetch(`${API_BASE}/campaigns?page=${page}&limit=3`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'ngrok-skip-browser-warning': 'true'
        }
      });
      const data = await res.json();
      if (res.ok) {
        const campaignItems = data.campaigns || (Array.isArray(data) ? data : []);
        const paginationMeta = data.pagination || { page, limit: 3, totalPages: 1, total: campaignItems.length, hasMore: false };

        if (isAppend) {
          setCampaigns(prev => {
            const existingIds = new Set(prev.map(c => c._id));
            const newItems = campaignItems.filter((c: any) => !existingIds.has(c._id));
            return [...prev, ...newItems];
          });
        } else {
          setCampaigns(campaignItems);
          if (campaignItems.length > 0 && !selectedCampaign) {
            setSelectedCampaign(campaignItems[0]);
          }
        }

        setCampaignsPage(paginationMeta.page);
        setCampaignsPagination(paginationMeta);

        // Auto-load next batch of 3 in background so user gets fast response with zero waiting
        if (paginationMeta.hasMore) {
          setTimeout(() => {
            fetchCampaigns(page + 1, true);
          }, 200);
        }
      }
    } catch (err) {
      console.error('Failed to load campaigns:', err);
    } finally {
      setIsLoadingCampaigns(false);
      setIsLoadingMoreCampaigns(false);
    }
  };

  // API Call: Fetch single campaign details
  const fetchCampaignDetails = async (campaignId: string) => {
    try {
      const res = await fetch(`${API_BASE}/campaigns/${campaignId}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'ngrok-skip-browser-warning': 'true'
        }
      });
      const data = await res.json();
      if (res.ok) {
        setCampaigns((prev: any[]) => prev.map(c => c._id === campaignId ? data : c));
        setSelectedCampaign((prev: any) => prev && prev._id === campaignId ? data : prev);
      }
    } catch (err) {
      console.error('Failed to fetch campaign details:', err);
    }
  };

  // API Call: Fetch logs in batches of 30 with progressive append
  const fetchCampaignLogs = async (campaignId: string, page: number, status: string = '', isAppend = false) => {
    try {
      if (isAppend) {
        setIsLoadingMoreLogs(true);
      } else {
        setIsLoadingLogs(true);
      }

      let url = `${API_BASE}/campaigns/${campaignId}/logs?page=${page}&limit=30`;
      if (status) {
        url += `&status=${status}`;
      }
      const res = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'ngrok-skip-browser-warning': 'true'
        }
      });
      const data = await res.json();
      if (res.ok) {
        const newLogs = data.logs || [];
        const pagMeta = data.pagination || { page: 1, limit: 30, totalPages: 1, total: newLogs.length, hasMore: false };

        if (isAppend) {
          setCampaignLogs(prev => [...prev, ...newLogs]);
        } else {
          setCampaignLogs(newLogs);
        }

        setLogsPagination({
          page: pagMeta.page,
          limit: pagMeta.limit || 30,
          totalPages: pagMeta.totalPages,
          total: pagMeta.total,
          hasMore: pagMeta.hasMore !== undefined ? pagMeta.hasMore : (pagMeta.page < pagMeta.totalPages)
        });
      }
    } catch (err) {
      console.error('Failed to load campaign logs:', err);
    } finally {
      setIsLoadingLogs(false);
      setIsLoadingMoreLogs(false);
    }
  };

  // Migrate legacy Base64 images to server local storage to reclaim DB space
  const handleMigrateLegacyImages = async () => {
    setIsMigratingStorage(true);
    try {
      const res = await fetch(`${API_BASE}/campaigns/migrate-images`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'ngrok-skip-browser-warning': 'true'
        }
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg(data.message || 'Database storage successfully migrated and optimized!', 'success');
        fetchCampaigns(1);
      } else {
        showToastMsg(data.error || 'Failed to migrate campaign storage', 'error');
      }
    } catch (err: any) {
      console.error('Storage migration error:', err);
      showToastMsg('Failed to migrate storage', 'error');
    } finally {
      setIsMigratingStorage(false);
    }
  };

  const hasLegacyBase64 = campaigns.some(c => typeof c.headerParam === 'string' && c.headerParam.startsWith('data:'));

  // Excel / CSV File Parsing Logic
  const handleFileParse = async (file: File) => {
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = async (e: any) => {
      try {
        const xlsx = await import('xlsx');
        const data = new Uint8Array(e.target.result);
        const workbook = xlsx.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const json = xlsx.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

        if (json.length < 2) {
          showToastMsg('The uploaded sheet is empty or contains no records.', 'error');
          return;
        }

        const rawHeaders = json[0].map(h => String(h || '').trim());
        const normalizedHeaders = rawHeaders.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

        // Case insensitive column mapping for phone
        const phoneIdx = rawHeaders.findIndex((_, idx) => {
          const h = normalizedHeaders[idx];
          return h.includes('phone') || h.includes('mobile') || h.includes('number') || h.includes('contact') || h.includes('recipient');
        });

        if (phoneIdx === -1) {
          showToastMsg('Could not find a valid Phone number column (headers like Phone, Mobile, or Contact).', 'error');
          return;
        }

        const nameIdx = rawHeaders.findIndex((_, idx) => {
          const h = normalizedHeaders[idx];
          return h.includes('name') || h.includes('first') || h.includes('customer') || h.includes('client');
        });
        const orderIdIdx = rawHeaders.findIndex((_, idx) => {
          const h = normalizedHeaders[idx];
          return h.includes('order') || h.includes('invoice') || h.includes('bill') || h.includes('booking') || h.includes('id');
        });
        const amountIdx = rawHeaders.findIndex((_, idx) => {
          const h = normalizedHeaders[idx];
          return h.includes('amount') || h.includes('price') || h.includes('total') || h.includes('fee') || h.includes('val');
        });

        const records: any[] = [];
        for (let i = 1; i < json.length; i++) {
          const row = json[i];
          if (!row || row.length === 0) continue;

          const rawPhone = String(row[phoneIdx] || '').trim();
          if (!rawPhone) continue; // Skip empty phone rows

          const rec: any = {
            phone: rawPhone,
            name: nameIdx !== -1 ? String(row[nameIdx] || '').trim() : '',
            orderId: orderIdIdx !== -1 ? String(row[orderIdIdx] || '').trim() : '',
            amount: amountIdx !== -1 ? String(row[amountIdx] || '').trim() : ''
          };

          // Store all custom column values by raw header, normalized header, and positional param
          let nonPhoneColIdx = 1;
          rawHeaders.forEach((h, colIdx) => {
            const val = row[colIdx] !== undefined && row[colIdx] !== null ? String(row[colIdx]).trim() : '';
            const cleanKey = h.trim();
            const normKey = normalizedHeaders[colIdx];
            if (cleanKey) rec[cleanKey] = val;
            if (normKey) rec[normKey] = val;

            if (colIdx !== phoneIdx) {
              rec[`param${nonPhoneColIdx}`] = val;
              rec[`var${nonPhoneColIdx}`] = val;
              nonPhoneColIdx++;
            }
          });

          records.push(rec);
        }

        setParsedRecords(records);
        showToastMsg(`Successfully parsed ${records.length} records!`, 'success');

        // Auto-generate a default campaign name if empty
        if (!campaignName) {
          const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
          setCampaignName(`${baseName} Campaign`);
        }
      } catch (err) {
        console.error('File parsing error:', err);
        showToastMsg('Failed to read the file. Ensure it is a valid CSV or Excel sheet.', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      void handleFileParse(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      void handleFileParse(e.target.files[0]);
    }
  };

  // Upload Header media directly to server local storage (/uploads/)
  const handleHeaderFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setHeaderFileName(file.name);
      setIsUploadingHeaderMedia(true);

      try {
        const formData = new FormData();
        formData.append('file', file);

        const res = await fetch(`${API_BASE}/campaigns/upload`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'ngrok-skip-browser-warning': 'true'
          },
          body: formData
        });

        const data = await res.json();
        if (res.ok && data.success) {
          const fileUrl = data.url || data.absoluteUrl;
          setHeaderParam(fileUrl);
          setHeaderFileBase64(null); // Ensure no base64 string is retained
          showToastMsg(`Media uploaded successfully: ${file.name}`, 'success');
        } else {
          showToastMsg(data.error || 'Failed to upload header media file.', 'error');
        }
      } catch (err: any) {
        console.error('Header media upload error:', err);
        showToastMsg('Failed to upload media file to server.', 'error');
      } finally {
        setIsUploadingHeaderMedia(false);
      }
    }
  };

  // Compile Preview Message for table display
  const renderPreviewMessage = (record: any) => {
    if (!selectedTemplate || !record) return '';
    let body = selectedTemplate.body || '';
    const varDetails = getTemplateVarDetails(selectedTemplate);
    varDetails.forEach((v, idx) => {
      let val = '';
      if (importName && idx === 0 && (v.cleanName === 'name' || /^\d+$/.test(v.raw.replace(/[\{\}]/g, '')))) {
        val = record.name || '';
      } else {
        const inputVal = paramInputs[idx] || '';
        val = resolvePlaceholders(inputVal, record);
      }

      // If the value is empty, show the placeholder name
      if (!val) {
        val = v.raw; // e.g. "{{name}}" or "{{1}}"
      }

      const escapedV = v.raw.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      body = body.replace(new RegExp(escapedV, 'g'), val);
    });
    return body;
  };

  // Submit / Launch Campaign
  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignName.trim()) {
      showToastMsg('Campaign name is required.', 'error');
      return;
    }
    if (!selectedTemplate) {
      showToastMsg('Please select a WhatsApp Template.', 'error');
      return;
    }
    if (parsedRecords.length === 0) {
      showToastMsg('Please upload a file containing contact records.', 'error');
      return;
    }

    setIsSubmittingCampaign(true);
    try {
      // Use uploaded server file URL (or direct remote URL)
      const campaignHeaderParam = headerParam || headerFileBase64 || '';

      const varDetails = getTemplateVarDetails(selectedTemplate);
      const mappedRecords = parsedRecords.map(r => {
        const resolvedParams = varDetails.map((v, idx) => {
          if (importName && idx === 0 && (v.cleanName === 'name' || /^\d+$/.test(v.raw.replace(/[\{\}]/g, '')))) {
            return r.name || '';
          }
          const inputVal = paramInputs[idx] || '';
          return resolvePlaceholders(inputVal, r);
        });

        return {
          phone: r.phone,
          name: (hasParameters && importName) ? r.name : '',
          orderId: r.orderId || '',
          amount: r.amount || '',
          parameters: resolvedParams
        };
      });

      const payload = {
        name: campaignName,
        templateId: selectedTemplate._id,
        headerParam: campaignHeaderParam,
        records: mappedRecords,
        scheduledAt: isScheduled && scheduledDate ? new Date(scheduledDate).toISOString() : null,
        delayPerMessage: 0
      };

      const res = await fetch(`${API_BASE}/campaigns`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'ngrok-skip-browser-warning': 'true'
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok) {
        showToastMsg('Campaign created and queued successfully!', 'success');
        // Clear creation state
        setCampaignName('');
        setSelectedTemplate(null);
        setHeaderParam('');
        setHeaderFileBase64(null);
        setHeaderFileName('');
        setParsedRecords([]);
        setFileName('');
        setIsScheduled(false);
        setScheduledDate('');

        // Refresh campaigns
        fetchCampaigns();
        setSelectedCampaign(data);
      } else {
        showToastMsg(data.error || 'Failed to create campaign', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection error', 'error');
    } finally {
      setIsSubmittingCampaign(false);
    }
  };

  // Retry Failed items
  const handleRetryFailed = async (campaignId: string) => {
    if (!window.confirm('Are you sure you want to retry all failed messages in this campaign?')) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/campaigns/${campaignId}/retry`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg(data.message || 'Retrying failed messages...');
        fetchCampaignDetails(campaignId);
      } else {
        showToastMsg(data.error || 'Failed to retry campaign logs', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to trigger retry', 'error');
    }
  };

  // Download Report

  const downloadReportDirectly = async (campaignId: string, campaignNameStr: string) => {
    try {
      const res = await fetch(`${API_BASE}/campaigns/${campaignId}/report`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `campaign_${campaignNameStr.replace(/[^a-zA-Z0-9]/g, '_')}_report.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      } else {
        showToastMsg('Failed to download CSV report', 'error');
      }
    } catch (err) {
      showToastMsg('Error downloading CSV report', 'error');
    }
  };

  // Filter templates list to only approved templates
  const approvedTemplates = templates.filter(t => t.status === 'APPROVED');

  const getTemplateName = (campaign: any) => {
    if (!campaign) return 'N/A';
    if (campaign.templateId && typeof campaign.templateId === 'object') {
      return campaign.templateId.name || 'N/A';
    }
    if (typeof campaign.templateId === 'string') {
      const found = templates.find(t => t._id === campaign.templateId);
      return found ? found.name : 'N/A';
    }
    return 'N/A';
  };

  // Stats calculate
  const totalLogs = selectedCampaign?.totalRecords || 0;
  const sentLogs = selectedCampaign?.sentCount || 0;
  const deliveredLogs = selectedCampaign?.deliveredCount || 0;
  const readLogs = selectedCampaign?.readCount || 0;
  const failedLogs = selectedCampaign?.failedCount || 0;
  const pendingLogs = totalLogs - (sentLogs + deliveredLogs + readLogs + failedLogs);
  const progressPercent = totalLogs > 0 ? Math.round(((sentLogs + deliveredLogs + readLogs + failedLogs) / totalLogs) * 100) : 0;

  // Spreadsheet Preview Pagination variables
  const PREVIEW_LIMIT = 10;
  const totalPreviewPages = Math.ceil(parsedRecords.length / PREVIEW_LIMIT);
  const startIndex = (previewPage - 1) * PREVIEW_LIMIT;
  const currentPreviewRecords = parsedRecords.slice(startIndex, startIndex + PREVIEW_LIMIT);

  return (
    <div className="page-view animate-fade-in" style={{ padding: '24px 32px' }}>
      <div className="page-header" style={{ marginBottom: '20px' }}>
        <h1>Bulk WhatsApp Sender</h1>
        <p>Upload Excel or CSV contact lists, choose approved templates, and send bulk campaigns with real-time tracking.</p>
      </div>

      {/* Tab Switcher Radio Buttons */}
      <div style={{ display: 'flex', gap: '24px', marginBottom: '24px', background: 'rgba(255, 255, 255, 0.03)', padding: '12px 20px', borderRadius: '8px', border: '1px solid var(--border-color)', width: 'fit-content' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, color: bulkTab === 'create' ? 'var(--accent-primary)' : 'var(--text-muted)', fontSize: '14px' }}>
          <input
            type="radio"
            name="bulkSenderTab"
            value="create"
            checked={bulkTab === 'create'}
            onChange={() => setBulkTab('create')}
            style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)', width: '16px', height: '16px' }}
          />
          Create Campaign
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, color: bulkTab === 'history' ? 'var(--accent-primary)' : 'var(--text-muted)', fontSize: '14px' }}>
          <input
            type="radio"
            name="bulkSenderTab"
            value="history"
            checked={bulkTab === 'history'}
            onChange={() => setBulkTab('history')}
            style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)', width: '16px', height: '16px' }}
          />
          Campaign History & Reports
        </label>
      </div>

      {bulkTab === 'create' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Section: Create Campaign */}
          <div className="glass-panel" style={{ padding: '24px', width: '100%' }}>
            <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <Play size={18} style={{ color: 'var(--accent-secondary)' }} />
              Launch Bulk Campaign
            </h3>

            <form onSubmit={handleLaunchCampaign} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Campaign Name */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '11px' }}>Campaign Name</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. June Promotional Blast"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  required
                />
              </div>

              {/* Template Selector */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '11px' }}>Select WhatsApp Template</label>
                <CustomDropdown
                  className="form-control"
                  style={{ background: 'rgba(0, 0, 0, 0.3)', color: 'var(--text-main)' }}
                  value={selectedTemplate?._id || ''}
                  onChange={(e) => {
                    const tpl = approvedTemplates.find(t => t._id === e.target.value);
                    setSelectedTemplate(tpl || null);
                  }}
                  options={[
                    { value: '', label: '-- Choose Approved Template --' },
                    ...approvedTemplates.map(t => ({
                      value: t._id,
                      label: `${t.name} (${t.language})`
                    }))
                  ]}
                />
                {approvedTemplates.length === 0 && (
                  <p style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '4px' }}>
                    * No approved templates found. Approve templates first.
                  </p>
                )}
              </div>

              {selectedTemplate && hasParameters && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', marginBottom: '8px' }}>
                  <input
                    type="checkbox"
                    id="import-name-chk"
                    checked={importName}
                    onChange={(e) => setImportName(e.target.checked)}
                    style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                  />
                  <label htmlFor="import-name-chk" style={{ fontSize: '12px', color: 'var(--text-main)', cursor: 'pointer', fontWeight: 500 }}>
                    Import Contact Name as template variable (Maps to {"{{1}}"})
                  </label>
                </div>
              )}

              {/* Dynamic Parameter Input Fields */}
              {selectedTemplate && templateVars.length > 0 && (
                <div className="glass-panel" style={{ padding: '14px', background: 'rgba(255, 255, 255, 0.02)', display: 'flex', flexDirection: 'column', gap: '12px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                  <h4 style={{ margin: 0, fontSize: '13px', color: '#f3f4f6', fontWeight: 600 }}>
                    Template Body Variables ({templateVars.length} parameters)
                  </h4>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {templateVars.map((v, idx) => {
                      const isNameImport = importName && idx === 0;
                      if (isNameImport) {
                        return (
                          <div key={idx} style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: 'rgba(255,255,255,0.01)', borderRadius: '6px', border: '1px dashed var(--border-color)' }}>
                            <span>Variable {v}</span>
                            <span style={{ color: 'var(--accent-secondary)', fontWeight: 500 }}>Mapped to Contact Name</span>
                          </div>
                        );
                      }

                      return (
                        <div key={idx} className="form-group" style={{ marginBottom: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                            <label className="form-label" style={{ fontSize: '11px', margin: 0 }}>
                              Variable {v} Value
                            </label>
                          </div>

                          <input
                            type="text"
                            className="form-control"
                            placeholder="Enter static text or click maps below"
                            value={paramInputs[idx] || ''}
                            onChange={(e) => handleParamInputChange(idx, e.target.value)}
                            required
                            style={{ background: 'rgba(0, 0, 0, 0.3)', color: 'var(--text-main)', fontSize: '12px' }}
                          />

                          <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '2px 6px', fontSize: '10px', minHeight: 'auto', background: 'rgba(255,255,255,0.05)' }}
                              onClick={() => handleParamInputChange(idx, (paramInputs[idx] || '') + '{{name}}')}
                              title="Insert Contact Name placeholder"
                            >
                              + Name
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '2px 6px', fontSize: '10px', minHeight: 'auto', background: 'rgba(255,255,255,0.05)' }}
                              onClick={() => handleParamInputChange(idx, (paramInputs[idx] || '') + '{{orderId}}')}
                              title="Insert Order ID placeholder"
                            >
                              + Order ID
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '2px 6px', fontSize: '10px', minHeight: 'auto', background: 'rgba(255,255,255,0.05)' }}
                              onClick={() => handleParamInputChange(idx, (paramInputs[idx] || '') + '{{amount}}')}
                              title="Insert Amount placeholder"
                            >
                              + Amount
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '2px 6px', fontSize: '10px', minHeight: 'auto', background: 'rgba(255,255,255,0.05)' }}
                              onClick={() => handleParamInputChange(idx, (paramInputs[idx] || '') + '{{phone}}')}
                              title="Insert Phone placeholder"
                            >
                              + Phone
                            </button>
                            {templateVarDetails.filter(d => !['name', 'orderid', 'amount', 'phone'].includes(d.cleanName.toLowerCase())).map((d, dIdx) => (
                              <button
                                key={dIdx}
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '2px 6px', fontSize: '10px', minHeight: 'auto', background: 'rgba(6, 182, 212, 0.12)', color: '#22d3ee', borderColor: 'rgba(6, 182, 212, 0.3)' }}
                                onClick={() => handleParamInputChange(idx, (paramInputs[idx] || '') + `{{${d.cleanName}}}`)}
                                title={`Insert ${d.cleanName} placeholder`}
                              >
                                + {d.cleanName.charAt(0).toUpperCase() + d.cleanName.slice(1)}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Header Parameter Input */}
              {selectedTemplate && selectedTemplate.header && selectedTemplate.header.type !== 'NONE' && (
                selectedTemplate.header.type !== 'TEXT' || parseVariables(selectedTemplate.header.text || '').length > 0
              ) && (
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: '11px' }}>
                      Header Parameter ({selectedTemplate.header.type})
                    </label>

                    {selectedTemplate.header.type === 'TEXT' ? (
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Enter text header parameter value"
                        value={headerParam}
                        onChange={(e) => setHeaderParam(e.target.value)}
                        required
                      />
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <input
                          type="file"
                          accept={
                            selectedTemplate.header.type === 'IMAGE' ? 'image/*' :
                              selectedTemplate.header.type === 'VIDEO' ? 'video/*' :
                                'application/pdf'
                          }
                          className="form-control"
                          onChange={handleHeaderFileChange}
                          style={{ display: 'none' }}
                          id="header-file-input"
                        />
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ flexShrink: 0, padding: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}
                            onClick={() => document.getElementById('header-file-input')?.click()}
                            disabled={isUploadingHeaderMedia}
                          >
                            {isUploadingHeaderMedia ? (
                              <>
                                <RefreshCw size={15} className="animate-spin" /> Uploading...
                              </>
                            ) : (
                              <>
                                <Upload size={16} /> Select File
                              </>
                            )}
                          </button>
                          <input
                            type="text"
                            className="form-control"
                            placeholder="Or enter remote file URL directly"
                            value={headerParam}
                            onChange={(e) => {
                              setHeaderParam(e.target.value);
                              setHeaderFileBase64(null);
                              setHeaderFileName('');
                            }}
                          />
                        </div>
                        {isUploadingHeaderMedia && (
                          <p style={{ fontSize: '12px', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '6px', margin: 0 }}>
                            <RefreshCw size={13} className="animate-spin" /> Uploading media to server storage (uploads/)...
                          </p>
                        )}
                        {!isUploadingHeaderMedia && headerParam && (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            background: 'rgba(16, 185, 129, 0.1)',
                            border: '1px solid rgba(16, 185, 129, 0.25)',
                            borderRadius: '6px',
                            padding: '6px 10px',
                            fontSize: '12px',
                            color: '#059669',
                            marginTop: '2px'
                          }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <CheckCircle2 size={14} color="#10b981" />
                              <span>Stored on server: <strong>{headerFileName || headerParam}</strong></span>
                            </span>
                            <button
                              type="button"
                              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '11px', fontWeight: 600, padding: '2px 6px' }}
                              onClick={() => {
                                setHeaderParam('');
                                setHeaderFileName('');
                                setHeaderFileBase64(null);
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

              {/* Import Contacts Source Selection */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '11px' }}>Import Contacts Source</label>
                <div style={{ display: 'flex', gap: '20px', marginTop: '4px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer', color: 'var(--text-main)' }}>
                    <input
                      type="radio"
                      name="importSource"
                      value="file"
                      checked={importSource === 'file'}
                      onChange={() => handleImportSourceChange('file')}
                      style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                    />
                    Spreadsheet Upload
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer', color: 'var(--text-main)' }}>
                    <input
                      type="radio"
                      name="importSource"
                      value="crm"
                      checked={importSource === 'crm'}
                      onChange={() => handleImportSourceChange('crm')}
                      style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                    />
                    CRM Contact Tags
                  </label>
                </div>
              </div>

              {/* Conditional Import Contacts UI */}
              {importSource === 'crm' ? (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>Select Contact Tag</label>
                  <CustomDropdown
                    className="form-control"
                    style={{ background: 'rgba(0, 0, 0, 0.3)', color: 'var(--text-main)' }}
                    value={selectedTag}
                    onChange={(e) => handleTagChange(e.target.value)}
                    options={[
                      { value: '', label: '-- Select Tag --' },
                      ...availableTags.map(tag => ({
                        value: tag,
                        label: `${tag} (${contacts.filter(c => c.tags && c.tags.includes(tag)).length} contacts)`
                      }))
                    ]}
                  />
                  {selectedTag && (
                    <p style={{ fontSize: '12px', color: 'var(--accent-secondary)', marginTop: '6px' }}>
                      Selected {parsedRecords.length} contacts for this campaign.
                    </p>
                  )}
                </div>
              ) : (
                /* Excel / CSV Drag & Drop Zone */
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>Upload Contact Sheet (CSV / XLSX)</label>

                  <div
                    className={`dropzone ${dragActive ? 'drag-active' : ''}`}
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => document.getElementById('sheet-file-input')?.click()}
                  >
                    <input
                      type="file"
                      accept=".csv, .xlsx, .xls"
                      className="form-control"
                      style={{ display: 'none' }}
                      id="sheet-file-input"
                      onChange={handleFileChange}
                    />
                    <FileSpreadsheet className="dropzone-icon" size={36} />
                    <div>
                      <strong style={{ fontSize: '14px', color: 'var(--text-main)' }}>
                        {fileName ? fileName : 'Drag & Drop CSV / Excel sheet'}
                      </strong>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                        {fileName ? 'Click to change file' : 'or click to browse local files'}
                      </p>
                    </div>
                  </div>

                  <div style={{ marginTop: '8px', padding: '10px', background: 'rgba(0,0,0,0)', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <p style={{ fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>📋 Excel/CSV Preparation Rules:</p>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '3px 8px', fontSize: '11px', gap: '4px', display: 'flex', alignItems: 'center' }}
                        onClick={() => {
                          if (selectedTemplate) {
                            const varDetails = getTemplateVarDetails(selectedTemplate);
                            let csvContent = '';
                            const safeTemplateName = (selectedTemplate.name || 'contacts').replace(/[^a-zA-Z0-9_-]/g, '_');

                            if (varDetails.length > 0) {
                              const headers = ['phone', ...varDetails.map(v => v.cleanName)];
                              const row1 = ['919876543210', ...varDetails.map(v => `"${v.sample1.replace(/"/g, '""')}"`)];
                              const row2 = ['919876543211', ...varDetails.map(v => `"${v.sample2.replace(/"/g, '""')}"`)];
                              csvContent = [headers.join(','), row1.join(','), row2.join(',')].join('\n');
                            } else {
                              const headers = ['phone'];
                              const row1 = ['919876543210'];
                              const row2 = ['919876543211'];
                              csvContent = [headers.join(','), row1.join(','), row2.join(',')].join('\n');
                            }

                            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                            const url = URL.createObjectURL(blob);
                            const link = document.createElement('a');
                            link.setAttribute('href', url);
                            link.setAttribute('download', `sample_${safeTemplateName}.csv`);
                            document.body.appendChild(link);
                            link.click();
                            document.body.removeChild(link);
                            URL.revokeObjectURL(url);
                          } else {
                            // Default generic sample sheet when no template is selected yet
                            const csvContent = "phone,name,orderId,amount\n919876543210,Rahul Sharma,INV-101,1500\n919876543211,Priya Patel,INV-102,2500";
                            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                            const url = URL.createObjectURL(blob);
                            const link = document.createElement('a');
                            link.setAttribute('href', url);
                            link.setAttribute('download', 'sample_bulk_contacts.csv');
                            document.body.appendChild(link);
                            link.click();
                            document.body.removeChild(link);
                            URL.revokeObjectURL(url);
                          }
                        }}
                      >
                        <Download size={12} /> Download Sample Sheet
                      </button>
                    </div>
                    <ul style={{ paddingLeft: '16px', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '4px', margin: 0 }}>
                      <li><strong>Phone / Mobile / Number:</strong> Recipient phone with country code (e.g., <code>919876543210</code>) &mdash; <span style={{ color: '#ef4444', fontWeight: 600 }}>REQUIRED</span></li>
                      {selectedTemplate ? (
                        templateVarDetails.length > 0 ? (
                          templateVarDetails.map((v, idx) => (
                            <li key={idx}>
                              <strong>{v.cleanName}:</strong> Maps to <code>{v.raw}</code> &mdash; <span style={{ color: 'var(--text-muted)' }}>OPTIONAL</span>
                            </li>
                          ))
                        ) : (
                          <li style={{ color: 'var(--accent-secondary)', fontStyle: 'italic', listStyleType: 'none', marginTop: '2px' }}>
                            ✨ This template does not require any parameter columns. Only the <strong>phone</strong> column is needed.
                          </li>
                        )
                      ) : (
                        <>
                          <li><strong>Name / Customer:</strong> Maps to <code>{"{{1}}"}</code> &mdash; <span style={{ color: 'var(--text-muted)' }}>OPTIONAL</span></li>
                          <li><strong>OrderId / Invoice:</strong> Maps to <code>{"{{2}}"}</code> &mdash; <span style={{ color: 'var(--text-muted)' }}>OPTIONAL</span></li>
                          <li><strong>Amount / Price:</strong> Maps to <code>{"{{3}}"}</code> &mdash; <span style={{ color: 'var(--text-muted)' }}>OPTIONAL</span></li>
                          <li style={{ color: 'var(--text-muted)', fontStyle: 'italic', listStyleType: 'none', marginTop: '2px' }}>
                            💡 <em>Select a WhatsApp template above to see the exact columns required for that template.</em>
                          </li>
                        </>
                      )}
                    </ul>
                  </div>
                </div>
              )}

              {/* Template variables explanation */}
              {selectedTemplate && (
                <div style={{ padding: '10px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '12px' }}>
                  <p style={{ fontWeight: 600, color: 'var(--accent-primary)', marginBottom: '4px' }}>Template Body:</p>
                  <p style={{ color: 'var(--text-main)', fontStyle: 'italic', marginTop: '2px', wordBreak: 'break-word' }}>
                    {selectedTemplate.body}
                  </p>
                </div>
              )}

              {/* Campaign Scheduler and Rate Limiter Panel */}
              <div className="glass-panel" style={{ padding: '12px', background: 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: '12px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                <h4 style={{ margin: 0, fontSize: '13px', color: '#0f382c', fontWeight: 600 }}>Scheduling & Throttling (Protect Number)</h4>

                {/* Scheduler Checkbox */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                  <input
                    type="checkbox"
                    id="schedule-campaign-chk"
                    checked={isScheduled}
                    onChange={(e) => {
                      setIsScheduled(e.target.checked);
                      if (e.target.checked && !scheduledDate) {
                        const future = new Date(Date.now() + 10 * 60 * 1000);
                        const offset = future.getTimezoneOffset() * 60000;
                        const localISOTime = new Date(future.getTime() - offset).toISOString().slice(0, 16);
                        setScheduledDate(localISOTime);
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  />
                  <label htmlFor="schedule-campaign-chk" style={{ fontSize: '12px', color: 'var(--text-main)', cursor: 'pointer', fontWeight: 500 }}>
                    Schedule this campaign for a future date/time
                  </label>
                </div>

                {/* DateTime Picker */}
                {isScheduled && (
                  <div className="form-group" style={{ marginBottom: 0, marginTop: '4px' }}>
                    <label className="form-label" style={{ fontSize: '11px' }}>Execution Date & Time</label>
                    <input
                      type="datetime-local"
                      className="form-control"
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      required={isScheduled}
                      style={{ background: 'rgba(0, 0, 0, 0.3)', color: 'var(--text-main)', fontSize: '12px' }}
                    />
                  </div>
                )}
              </div>

              {/* Meta Limit Warning Banner if exhausted */}
              {limitUsage?.isExhausted && (
                <div style={{
                  padding: '10px 14px',
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  borderRadius: '8px',
                  color: '#ef4444',
                  fontSize: '12px',
                  marginTop: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px'
                }}>
                  <span style={{ fontSize: '16px' }}>⚠️</span>
                  <div>
                    <strong>Daily Meta Limit Reached ({limitUsage.sentToday} / {limitUsage.dailyLimit})</strong>
                    <div style={{ fontSize: '11px', color: '#f87171', marginTop: '2px' }}>
                      Campaign launching is disabled. Please try again after 24 hours.
                    </div>
                  </div>
                </div>
              )}

              {/* Launch Button */}
              <button
                type="submit"
                className="btn btn-primary"
                style={{
                  width: '100%',
                  padding: '12px',
                  justifyContent: 'center',
                  marginTop: '6px',
                  opacity: (isSubmittingCampaign || parsedRecords.length === 0 || limitUsage?.isExhausted) ? 0.6 : 1,
                  cursor: limitUsage?.isExhausted ? 'not-allowed' : 'pointer'
                }}
                disabled={isSubmittingCampaign || parsedRecords.length === 0 || limitUsage?.isExhausted}
                title={limitUsage?.isExhausted ? "Daily Meta limit reached. Please try again after 24 hours." : ""}
              >
                {isSubmittingCampaign ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" /> Launching Campaign...
                  </>
                ) : limitUsage?.isExhausted ? (
                  <>
                    ⚠️ Daily Meta Limit Exhausted
                  </>
                ) : (
                  <>
                    <Play size={16} /> Launch {parsedRecords.length} Messages
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Spreadsheet Upload / Parsed Records Overview (shown directly below the form) */}
          {parsedRecords.length > 0 && (
            <div className="glass-panel" style={{ padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Eye size={16} style={{ color: 'var(--accent-primary)' }} />
                  Spreadsheet Import Preview ({parsedRecords.length} Rows)
                </h4>
                <button
                  className="btn btn-secondary"
                  style={{ padding: '4px 8px', fontSize: '11px', color: 'var(--danger)', borderColor: 'rgba(239, 68, 68, 0.2)' }}
                  onClick={() => {
                    setParsedRecords([]);
                    setFileName('');
                  }}
                >
                  Clear Records
                </button>
              </div>

              <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', marginTop: '12px' }}>
                {/* Left: Spreadsheet Table */}
                <div style={{ flex: '2 1 500px', minWidth: '320px', overflowX: 'auto' }} className="preview-table-wrapper">
                  <table className="preview-table" style={{ width: '100%' }}>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Recipient Phone</th>
                        {templateVarDetails.length > 0 ? (
                          templateVarDetails.map((v, idx) => (
                            <th key={idx}>
                              {v.raw} ({v.cleanName})
                            </th>
                          ))
                        ) : (
                          <>
                            <th>Name</th>
                            <th>Order ID</th>
                            <th>Amount</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {currentPreviewRecords.map((rec, idx) => {
                        const globalIdx = startIndex + idx;
                        return (
                          <tr
                            key={globalIdx}
                            onClick={() => setPreviewIndex(globalIdx)}
                            style={{
                              cursor: 'pointer',
                              background: previewIndex === globalIdx ? 'rgba(6, 182, 212, 0.15)' : 'transparent',
                              borderLeft: previewIndex === globalIdx ? '3px solid #06b6d4' : 'none'
                            }}
                            title="Click to preview message"
                          >
                            <td style={{ color: 'var(--text-muted)' }}>{globalIdx + 1}</td>
                            <td><strong>{rec.phone}</strong></td>
                            {templateVarDetails.length > 0 ? (
                              templateVarDetails.map((v, pIdx) => {
                                let val = '';
                                if (importName && pIdx === 0 && (v.cleanName === 'name' || /^\d+$/.test(v.raw.replace(/[\{\}]/g, '')))) {
                                  val = rec.name;
                                } else {
                                  val = resolvePlaceholders(paramInputs[pIdx] || '', rec);
                                }
                                return (
                                  <td key={pIdx}>
                                    {val || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>empty</span>}
                                  </td>
                                );
                              })
                            ) : (
                              <>
                                <td>{rec.name || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>empty</span>}</td>
                                <td>{rec.orderId || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>empty</span>}</td>
                                <td>{rec.amount || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>empty</span>}</td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {totalPreviewPages > 1 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        Showing page {previewPage} of {totalPreviewPages} ({parsedRecords.length} total rows)
                      </span>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11px' }}
                          disabled={previewPage === 1}
                          onClick={() => setPreviewPage(prev => Math.max(prev - 1, 1))}
                        >
                          Prev
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11px' }}
                          disabled={previewPage === totalPreviewPages}
                          onClick={() => setPreviewPage(prev => Math.min(prev + 1, totalPreviewPages))}
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: Live Interactive Message Previewer */}
                <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', alignSelf: 'flex-start' }}>
                    Live Mock WhatsApp UI (Row #{previewIndex + 1})
                  </span>

                  {/* WhatsApp Mock Chat Window */}
                  <div style={{
                    width: '100%',
                    maxWidth: '340px',
                    background: '#0b141a',
                    backgroundImage: 'url("https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png")',
                    backgroundSize: 'contain',
                    borderRadius: '12px',
                    padding: '16px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
                    border: '1px solid rgba(255,255,255,0.06)'
                  }}>
                    <div style={{
                      background: '#1f2c34',
                      borderRadius: '8px',
                      padding: '10px',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
                      color: '#e9edef',
                      fontSize: '13px',
                      lineHeight: '1.4'
                    }}>
                      {/* Media Header Preview */}
                      {selectedTemplate && selectedTemplate.header && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(selectedTemplate.header.type) && (
                        <div style={{
                          background: '#182229',
                          borderRadius: '6px',
                          overflow: 'hidden',
                          marginBottom: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: '1px dashed rgba(255,255,255,0.1)',
                          fontSize: '11px',
                          color: '#8696a0'
                        }}>
                          {selectedTemplate.header.type === 'IMAGE' && headerParam ? (
                            <img
                              src={headerParam.startsWith('/') ? `${API_BASE.replace(/\/api$/, '')}${headerParam}` : headerParam}
                              alt="Header Preview"
                              style={{ width: '100%', maxHeight: '180px', objectFit: 'cover' }}
                            />
                          ) : (
                            <div style={{ padding: '12px' }}>
                              <span>[Media Header: {selectedTemplate.header.type}]</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Text Header Preview */}
                      {selectedTemplate && selectedTemplate.header && selectedTemplate.header.type === 'TEXT' && (
                        <div style={{ fontWeight: 'bold', fontSize: '14px', marginBottom: '6px', color: '#fff' }}>
                          {selectedTemplate.header.text || ''}
                        </div>
                      )}

                      {/* Body Preview with dynamic variable replacements */}
                      <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {selectedTemplate ? (
                          renderPreviewMessage(parsedRecords[previewIndex] || parsedRecords[0])
                        ) : (
                          <span style={{ color: '#8696a0' }}>Select a template to view preview</span>
                        )}
                      </div>

                      {/* Footer Preview */}
                      {selectedTemplate && selectedTemplate.footer && (
                        <div style={{ fontSize: '10px', color: '#8696a0', marginTop: '6px' }}>
                          {selectedTemplate.footer.text}
                        </div>
                      )}

                      {/* Time Mock */}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: '9px', color: '#8696a0', marginTop: '4px' }}>
                        <span>10:30 AM</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {bulkTab === 'history' && (
        <div className="bulk-grid">
          {/* Left Column: Campaigns List (Campaign History) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
            <div className="glass-panel bulk-panel" style={{ flexGrow: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: '16px', margin: 0 }}>Campaign History</h3>
                {hasLegacyBase64 && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '11px', padding: '4px 10px', color: '#d97706', borderColor: 'rgba(217, 119, 6, 0.3)', background: 'rgba(254, 243, 199, 0.5)', display: 'flex', alignItems: 'center', gap: '4px' }}
                    onClick={handleMigrateLegacyImages}
                    disabled={isMigratingStorage}
                    title="Move Base64 campaign images to server disk and shrink MongoDB database"
                  >
                    {isMigratingStorage ? <RefreshCw size={12} className="animate-spin" /> : <Database size={12} />}
                    <span>{isMigratingStorage ? 'Optimizing DB...' : 'Reclaim Storage'}</span>
                  </button>
                )}
              </div>

              {hasLegacyBase64 && (
                <div style={{
                  background: 'rgba(245, 158, 11, 0.08)',
                  border: '1px solid rgba(245, 158, 11, 0.25)',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  marginBottom: '12px',
                  fontSize: '11px',
                  color: '#92400e',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px'
                }}>
                  <span>⚡ <strong>Storage Optimization:</strong> Legacy campaigns contain Base64 images taking MBs of database space.</span>
                  <button
                    type="button"
                    onClick={handleMigrateLegacyImages}
                    disabled={isMigratingStorage}
                    style={{
                      background: '#d97706',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '4px',
                      padding: '4px 8px',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '11px',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {isMigratingStorage ? 'Migrating...' : 'Move to Disk'}
                  </button>
                </div>
              )}

              <div className="campaigns-list">
                {campaigns.length === 0 ? (
                  <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px 0', fontSize: '13px' }}>
                    No campaigns launched yet.
                  </p>
                ) : (
                  campaigns.map(c => {
                    const isActive = selectedCampaign?._id === c._id;
                    const cTotal = c.totalRecords || 0;
                    const cSent = c.sentCount || 0;
                    const cDelivered = c.deliveredCount || 0;
                    const cRead = c.readCount || 0;
                    const cFailed = c.failedCount || 0;
                    const pct = cTotal > 0 ? Math.round(((cSent + cDelivered + cRead + cFailed) / cTotal) * 100) : 0;

                    return (
                      <div
                        key={c._id}
                        className={`campaign-item ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedCampaign(c);
                          setLogsPagination({ page: 1, limit: 50, totalPages: 1, total: 0, hasMore: false });
                        }}
                      >
                        <div className="campaign-item-header">
                          <div className="campaign-item-title" title={c.name}>{c.name}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className={`badge badge-${c.status?.toLowerCase()}`}>
                              {c.status}
                            </span>
                            {isTeamLeader && (
                              <button
                                title="Delete Campaign (Owner only)"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCampaignToDelete(c);
                                }}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: '#ef4444',
                                  cursor: 'pointer',
                                  padding: '2px 4px',
                                  borderRadius: '4px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  opacity: 0.8
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                                onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.8')}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>

                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          Template: <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>{getTemplateName(c)}</span>
                        </div>

                        <div className="progress-bar-container">
                          <div className="progress-bar-fill" style={{ width: `${pct}%` }}></div>
                        </div>

                        <div className="campaign-item-meta">
                          <span>Total: <strong>{cTotal}</strong></span>
                          <span>Sent: <strong style={{ color: 'var(--success)' }}>{cSent}</strong></span>
                          <span>Failed: <strong style={{ color: 'var(--danger)' }}>{cFailed}</strong></span>
                          <span><strong>{pct}%</strong></span>
                        </div>
                      </div>
                    );
                  })
                )}
                {campaignsPagination.hasMore && (
                  <button
                    className="btn btn-secondary"
                    disabled={isLoadingMoreCampaigns}
                    onClick={() => fetchCampaigns(campaignsPage + 1, true)}
                    style={{ width: '100%', marginTop: '12px', padding: '8px 12px', fontSize: '12px', borderRadius: '6px' }}
                  >
                    {isLoadingMoreCampaigns ? 'Loading more campaigns...' : `Load More Campaigns (${campaigns.length} of ${campaignsPagination.total})`}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Selected Campaign Dashboard & Logs */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
            {selectedCampaign ? (
              <div className="glass-panel bulk-panel" style={{ height: '100%' }}>
                {/* Dashboard Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                      {selectedCampaign.name}
                      <span className={`badge badge-${selectedCampaign.status?.toLowerCase()}`}>
                        {selectedCampaign.status}
                      </span>
                    </h2>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      Created on {new Date(selectedCampaign.createdAt).toLocaleString()} | Template: {getTemplateName(selectedCampaign)}
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    {/* Retry Failed Button */}
                    {failedLogs > 0 && selectedCampaign.status !== 'PROCESSING' && (
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '8px 12px', fontSize: '12px', color: 'var(--accent-primary)', borderColor: 'rgba(168, 85, 247, 0.3)' }}
                        onClick={() => handleRetryFailed(selectedCampaign._id)}
                      >
                        <RefreshCw size={14} /> Retry Failed ({failedLogs})
                      </button>
                    )}

                    {/* Download Report Button */}
                    <button
                      className="btn btn-secondary"
                      style={{ padding: '8px 12px', fontSize: '12px' }}
                      onClick={() => downloadReportDirectly(selectedCampaign._id, selectedCampaign.name)}
                    >
                      <Download size={14} /> Report CSV
                    </button>

                    {/* Delete Campaign Button (Owner / Team Leader only) */}
                    {isTeamLeader && (
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '8px 12px', fontSize: '12px', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                        onClick={() => setCampaignToDelete(selectedCampaign)}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Summary */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Campaign Delivery Progress</span>
                    <span style={{ fontWeight: 600, color: 'var(--accent-secondary)' }}>{progressPercent}% Complete</span>
                  </div>
                  <div className="progress-bar-container" style={{ height: '10px' }}>
                    <div className="progress-bar-fill" style={{ width: `${progressPercent}%` }}></div>
                  </div>
                </div>

                {/* Statistics Grid */}
                <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(6, 1fr)' }}>
                  <div className="campaign-stat-card">
                    <span className="val" style={{ color: 'var(--text-main)' }}>{totalLogs}</span>
                    <span className="lbl">Total</span>
                  </div>
                  <div className="campaign-stat-card">
                    <span className="val" style={{ color: '#eab308' }}>{pendingLogs}</span>
                    <span className="lbl">Pending</span>
                  </div>
                  <div className="campaign-stat-card">
                    <span className="val" style={{ color: 'var(--success)' }}>{sentLogs}</span>
                    <span className="lbl">Sent</span>
                  </div>
                  <div className="campaign-stat-card">
                    <span className="val" style={{ color: 'var(--accent-secondary)' }}>{deliveredLogs}</span>
                    <span className="lbl">Delivered</span>
                  </div>
                  <div className="campaign-stat-card">
                    <span className="val" style={{ color: '#a855f7' }}>{readLogs}</span>
                    <span className="lbl">Read</span>
                  </div>
                  <div className="campaign-stat-card">
                    <span className="val" style={{ color: '#ef4444' }}>{failedLogs}</span>
                    <span className="lbl">Failed</span>
                  </div>
                </div>

                {/* Logs Filter & Search Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: 600 }}>Message Delivery Logs</h4>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <CustomDropdown
                      className="form-control"
                      style={{ padding: '6px 12px', fontSize: '12px', background: 'rgba(0,0,0,0.2)', width: '130px' }}
                      value={logsFilterStatus}
                      onChange={(e) => {
                        setLogsFilterStatus(e.target.value);
                        setLogsPagination(prev => ({ ...prev, page: 1 }));
                      }}
                      options={[
                        { value: '', label: 'All Statuses' },
                        { value: 'PENDING', label: 'Pending' },
                        { value: 'SENT', label: 'Sent' },
                        { value: 'DELIVERED', label: 'Delivered' },
                        { value: 'READ', label: 'Read' },
                        { value: 'FAILED', label: 'Failed' }
                      ]}
                    />
                  </div>
                </div>

                {/* Logs Table */}
                <div className="logs-table-container" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                  <table className="contacts-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th style={{ padding: '10px' }}>Recipient</th>
                        <th style={{ padding: '10px' }}>Params</th>
                        <th style={{ padding: '10px' }}>Status</th>
                        <th style={{ padding: '10px' }}>Details / Errors</th>
                      </tr>
                    </thead>
                    <tbody>
                      {campaignLogs.length === 0 ? (
                        <tr>
                          <td colSpan={4} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                            No matching logs found.
                          </td>
                        </tr>
                      ) : (
                        campaignLogs.map(log => (
                          <tr key={log._id}>
                            <td style={{ padding: '10px', verticalAlign: 'top' }}>
                              <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>{log.name || 'Unknown'}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{log.phone}</div>
                            </td>
                            <td style={{ padding: '10px', verticalAlign: 'top' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px' }}>
                                {log.orderId && <div>Order: <strong style={{ color: 'var(--accent-secondary)' }}>{log.orderId}</strong></div>}
                                {log.amount && <div>Amt: <strong style={{ color: 'var(--success)' }}>{log.amount}</strong></div>}
                              </div>
                            </td>
                            <td style={{ padding: '10px', verticalAlign: 'middle' }}>
                              <span className={`badge badge-${log.status?.toLowerCase()}`} style={{ fontSize: '10px', padding: '2px 6px' }}>
                                {log.status}
                              </span>
                            </td>
                            <td style={{ padding: '10px', verticalAlign: 'top', fontSize: '11px', color: 'var(--text-muted)', maxWidth: '240px', wordBreak: 'break-word' }}>
                              {log.status === 'FAILED' ? (
                                <span style={{ color: 'var(--danger)' }}>{log.errorMessage || 'Unknown Meta API error'}</span>
                              ) : log.sentAt ? (
                                <span>Sent: {new Date(log.sentAt).toLocaleTimeString()}</span>
                              ) : (
                                <span>Waiting in queue</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Logs Loading Bar */}
                {isLoadingLogs && (
                  <div style={{ padding: '10px', textAlign: 'center', color: 'var(--accent-primary)', fontSize: '12px', background: 'rgba(255, 255, 255, 0.02)', marginTop: '8px', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                    <div style={{ width: '14px', height: '14px', border: '2px solid var(--accent-primary)', borderRightColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }}></div>
                    <span>Loading logs...</span>
                  </div>
                )}

                {/* Clean Logs Pagination (Prev / Next only) */}
                {logsPagination.total > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '10px', paddingTop: '10px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Showing page <strong>{logsPagination.page}</strong> of <strong>{logsPagination.totalPages || 1}</strong> ({logsPagination.total} total logs)
                    </span>

                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '5px 14px', fontSize: '12px', borderRadius: '6px' }}
                        disabled={logsPagination.page <= 1 || isLoadingLogs}
                        onClick={() => {
                          const prevPage = logsPagination.page - 1;
                          fetchCampaignLogs(selectedCampaign._id, prevPage, logsFilterStatus, false);
                        }}
                      >
                        Prev
                      </button>
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '5px 14px', fontSize: '12px', borderRadius: '6px' }}
                        disabled={!logsPagination.hasMore || isLoadingLogs}
                        onClick={() => {
                          const nextPage = logsPagination.page + 1;
                          fetchCampaignLogs(selectedCampaign._id, nextPage, logsFilterStatus, false);
                        }}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}

              </div>
            ) : (
              <div className="glass-panel bulk-panel" style={{ height: '100%', justifyContent: 'center', alignItems: 'center', color: 'var(--text-muted)', textAlign: 'center', padding: '40px' }}>
                <FileSpreadsheet size={48} style={{ color: 'var(--text-muted)', marginBottom: '16px', opacity: 0.5 }} />
                <h3>No Campaign Selected</h3>
                <p style={{ fontSize: '13px', marginTop: '4px', maxWidth: '300px' }}>
                  Select a campaign from the history sidebar to view its logs and delivery details.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Campaign Confirmation Modal */}
      {campaignToDelete && typeof document !== 'undefined' && createPortal(
        <div
          className="modal-overlay animate-fade-in"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            zIndex: 999999,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeletingCampaign) {
              setCampaignToDelete(null);
            }
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.05)',
              maxWidth: '440px',
              width: '100%',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              animation: 'fadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  background: '#fee2e2',
                  color: '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Trash2 size={22} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
                  Delete Campaign
                </h3>
                <span style={{ fontSize: '12px', color: '#dc2626', fontWeight: 600 }}>
                  Permanent Action
                </span>
              </div>
            </div>

            <p style={{ fontSize: '14px', color: '#334155', margin: 0, lineHeight: '1.6' }}>
              Are you sure you want to delete{' '}
              <strong
                style={{
                  color: '#0f172a',
                  fontWeight: 700,
                  background: '#f1f5f9',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                  wordBreak: 'break-word',
                  display: 'inline-block'
                }}
              >
                "{campaignToDelete.name}"
              </strong>
              ? All associated delivery logs and campaign statistics will be permanently deleted.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => setCampaignToDelete(null)}
                disabled={isDeletingCampaign}
                style={{
                  padding: '9px 18px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontWeight: 600,
                  fontSize: '13.5px',
                  cursor: isDeletingCampaign ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={(e) => {
                  if (!isDeletingCampaign) (e.currentTarget.style.background = '#f8fafc');
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget.style.background = '#ffffff');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteCampaign(campaignToDelete)}
                disabled={isDeletingCampaign}
                style={{
                  padding: '9px 20px',
                  borderRadius: '8px',
                  border: 'none',
                  background: isDeletingCampaign
                    ? '#f87171'
                    : 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                  color: '#ffffff',
                  fontWeight: 600,
                  fontSize: '13.5px',
                  cursor: isDeletingCampaign ? 'not-allowed' : 'pointer',
                  boxShadow: '0 4px 12px rgba(220, 38, 38, 0.3)',
                  transition: 'all 0.15s ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                {isDeletingCampaign ? (
                  <>
                    <RefreshCw size={14} className="spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={15} />
                    <span>Delete Campaign</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};