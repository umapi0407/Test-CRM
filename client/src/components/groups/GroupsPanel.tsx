import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Users,
  Search,
  Plus,
  Send,
  Paperclip,
  Check,
  CheckCheck,
  Clock,
  AlertTriangle,
  X,
  Copy,
  RotateCcw,
  Share2,
  Trash2,
  Edit,
  Shield,
  UserX,
  Image as ImageIcon,
  Download,
  CheckCircle2,
  Info,
  Sparkles
} from 'lucide-react';

export interface WhatsAppGroup {
  _id: string;
  groupId: string;
  subject: string;
  description?: string;
  profilePictureUrl?: string;
  joinApprovalMode: 'approval_required' | 'open';
  inviteLink?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  isSuspended: boolean;
  totalParticipantCount: number;
  creationTimestamp: string;
  participants?: Array<{
    userId: string;
    phone?: string;
    name?: string;
    role: string;
    joinedAt: string;
  }>;
  joinRequests?: Array<{
    userId: string;
    phone?: string;
    name?: string;
    requestedAt: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
  }>;
  lastMessage?: any;
  unreadCount?: number;
  lastActivity?: string;
}

export interface GroupMessage {
  _id: string;
  metaMessageId?: string;
  groupId: string;
  direction: 'INCOMING' | 'OUTGOING';
  type: string;
  content: string;
  fileUrl?: string;
  fileName?: string;
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  senderParticipantId?: string;
  senderParticipantName?: string;
  pricing?: {
    type?: string;
    category?: string;
    pricingModel?: string;
  };
  readBy?: Array<{ participantId: string; readAt: string }>;
  deliveredTo?: Array<{ participantId: string; deliveredAt: string }>;
  createdAt: string;
}

interface GroupsPanelProps {
  currentUser: any;
  token: string;
  API_BASE: string;
  socket?: any;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  templates?: any[];
}

export const GroupsPanel: React.FC<GroupsPanelProps> = ({
  currentUser: _currentUser,
  token,
  API_BASE,
  socket,
  showToastMsg,
  templates = []
}) => {
  // Groups List State
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL' | 'SUSPENDED'>('ACTIVE');
  const [pagination, setPagination] = useState({ page: 1, limit: 20, totalPages: 1, totalCount: 0 });

  // Active Selected Group & Messages
  const [selectedGroup, setSelectedGroup] = useState<WhatsAppGroup | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(false);
  const [typingMessage, setTypingMessage] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [selectedFile, setSelectedFile] = useState<{ file: File; base64: string } | null>(null);

  // Modals State
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [showInviteModal, setShowInviteModal] = useState<boolean>(false);
  const [showJoinRequestsModal, setShowJoinRequestsModal] = useState<boolean>(false);
  const [showParticipantsModal, setShowParticipantsModal] = useState<boolean>(false);
  const [showDeleteModal, setShowDeleteModal] = useState<boolean>(false);
  const [showTemplateMenu, setShowTemplateMenu] = useState<boolean>(false);

  // Create Form State
  const [createSubject, setCreateSubject] = useState<string>('');
  const [createDescription, setCreateDescription] = useState<string>('');
  const [createApprovalMode, setCreateApprovalMode] = useState<'approval_required' | 'open'>('approval_required');
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Settings Edit State
  const [editSubject, setEditSubject] = useState<string>('');
  const [editDescription, setEditDescription] = useState<string>('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  // Delete Group State
  const [deleteConfirmationText, setDeleteConfirmationText] = useState<string>('');
  const [isDeletingGroup, setIsDeletingGroup] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Join Requests Management State
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState<boolean>(false);
  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([]);
  const [requestActionLoading, setRequestActionLoading] = useState<boolean>(false);
  const [batchErrors, setBatchErrors] = useState<Array<{ id: string; error: string }>>([]);

  // Participant Removal State
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>([]);
  const [isRemovingParticipants, setIsRemovingParticipants] = useState<boolean>(false);

  // Stable Refs
  const showToastRef = useRef(showToastMsg);
  showToastRef.current = showToastMsg;

  const selectedGroupRef = useRef<WhatsAppGroup | null>(null);
  selectedGroupRef.current = selectedGroup;

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const hasMountedRef = useRef(false);

  // Fetch groups with optional loading spinner (only on initial load, not during background search/filter)
  const fetchGroups = useCallback(async (page = 1, search = '', status = 'ACTIVE', showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        page: page.toString(),
        limit: '50',
        search,
        status
      });

      const res = await fetch(`${API_BASE}/groups?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();

      if (data.success) {
        setGroups(data.groups || []);
        if (data.pagination) {
          setPagination({
            page: data.pagination.page,
            limit: data.pagination.limit,
            totalPages: data.pagination.totalPages,
            totalCount: data.pagination.totalCount
          });
        }
      } else {
        showToastRef.current(data.error || 'Failed to load WhatsApp groups', 'error');
      }
    } catch (err: any) {
      showToastRef.current('Network error fetching groups', 'error');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [API_BASE, token]);

  // Initial load once on mount or when token changes
  useEffect(() => {
    if (token) {
      fetchGroups(1, searchQuery, statusFilter, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Debounced search & status filter (silent background update without wiping list)
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      fetchGroups(1, searchQuery, statusFilter, false);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, statusFilter, fetchGroups]);

  // Fetch messages for selected group
  const fetchMessages = useCallback(async (groupId: string) => {
    try {
      setLoadingMessages(true);
      const res = await fetch(`${API_BASE}/groups/${groupId}/messages?limit=100`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setMessages(data.messages || []);
        // Mark as read in background
        fetch(`${API_BASE}/groups/${groupId}/messages/read`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => {});
      }
    } catch (err) {
      console.error('Error fetching group messages:', err);
    } finally {
      setLoadingMessages(false);
    }
  }, [API_BASE, token]);

  // Fetch Join Requests
  const fetchJoinRequests = useCallback(async (groupId: string) => {
    try {
      setLoadingRequests(true);
      setBatchErrors([]);
      const res = await fetch(`${API_BASE}/groups/${groupId}/join-requests`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setJoinRequests(data.joinRequests || []);
        setSelectedRequestIds([]);
      }
    } catch (err) {
      console.error('Error fetching join requests:', err);
    } finally {
      setLoadingRequests(false);
    }
  }, [API_BASE, token]);

  const activeGroupId = selectedGroup?.groupId;
  useEffect(() => {
    if (activeGroupId) {
      fetchMessages(activeGroupId);
    } else {
      setMessages([]);
    }
  }, [activeGroupId, fetchMessages]);

  // Scroll to bottom of conversation
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Real-time Socket.io Listeners (bound ONCE to prevent detach/reattach loops)
  useEffect(() => {
    if (!socket) return;

    const handleNewGroupMessage = (msg: GroupMessage) => {
      const curGroup = selectedGroupRef.current;
      if (curGroup && msg.groupId === curGroup.groupId) {
        setMessages(prev => {
          if (prev.some(m => m._id === msg._id || (m.metaMessageId && m.metaMessageId === msg.metaMessageId))) {
            return prev.map(m => (m._id === msg._id || m.metaMessageId === msg.metaMessageId ? msg : m));
          }
          return [...prev, msg];
        });
      }

      setGroups(prev =>
        prev.map(g => (g.groupId === msg.groupId ? { ...g, lastMessage: msg, lastActivity: msg.createdAt } : g))
      );
    };

    const handleMessageStatus = (msg: GroupMessage) => {
      const curGroup = selectedGroupRef.current;
      if (curGroup && msg.groupId === curGroup.groupId) {
        setMessages(prev =>
          prev.map(m => (m.metaMessageId === msg.metaMessageId || m._id === msg._id ? { ...m, ...msg } : m))
        );
      }
    };

    const handleGroupCreated = (newGrp: WhatsAppGroup) => {
      setGroups(prev => [newGrp, ...prev.filter(g => g.groupId !== newGrp.groupId)]);
    };

    const handleGroupUpdated = (updatedGrp: WhatsAppGroup) => {
      setGroups(prev => prev.map(g => (g.groupId === updatedGrp.groupId ? { ...g, ...updatedGrp } : g)));
      if (selectedGroupRef.current?.groupId === updatedGrp.groupId) {
        setSelectedGroup(prev => (prev ? { ...prev, ...updatedGrp } : updatedGrp));
      }
    };

    const handleGroupDeleted = ({ groupId }: { groupId: string }) => {
      setGroups(prev => prev.filter(g => g.groupId !== groupId));
      if (selectedGroupRef.current?.groupId === groupId) {
        setSelectedGroup(null);
      }
    };

    const handleRequestUpdated = (data: { groupId: string; action: string; userId?: string }) => {
      if (selectedGroupRef.current?.groupId === data.groupId) {
        fetchJoinRequests(data.groupId);
      }
    };

    socket.on('new_group_message', handleNewGroupMessage);
    socket.on('message_status_update', handleMessageStatus);
    socket.on('group_message_status_update', handleMessageStatus);
    socket.on('group_created', handleGroupCreated);
    socket.on('group_updated', handleGroupUpdated);
    socket.on('group_deleted', handleGroupDeleted);
    socket.on('group_request_updated', handleRequestUpdated);

    return () => {
      socket.off('new_group_message', handleNewGroupMessage);
      socket.off('message_status_update', handleMessageStatus);
      socket.off('group_message_status_update', handleMessageStatus);
      socket.off('group_created', handleGroupCreated);
      socket.off('group_updated', handleGroupUpdated);
      socket.off('group_deleted', handleGroupDeleted);
      socket.off('group_request_updated', handleRequestUpdated);
    };
  }, [socket, fetchJoinRequests]);

  // Helper to open create group modal with reset state
  const openCreateGroupModal = () => {
    setCreateError(null);
    setCreateSubject('');
    setCreateDescription('');
    setCreateApprovalMode('approval_required');
    setShowCreateModal(true);
  };

  // Create Group Handler
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!createSubject.trim()) {
      const msg = 'Group subject is required';
      setCreateError(msg);
      showToastMsg(msg, 'warning');
      return;
    }
    if (createSubject.trim().length > 100) {
      const msg = 'Subject cannot exceed 100 characters';
      setCreateError(msg);
      showToastMsg(msg, 'error');
      return;
    }
    if (createDescription.trim().length > 512) {
      const msg = 'Description cannot exceed 512 characters';
      setCreateError(msg);
      showToastMsg(msg, 'error');
      return;
    }

    try {
      setIsCreating(true);
      const res = await fetch(`${API_BASE}/groups`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          subject: createSubject.trim(),
          description: createDescription.trim(),
          joinApprovalMode: createApprovalMode
        })
      });

      const data = await res.json();
      if (data.success) {
        setCreateError(null);
        showToastMsg('WhatsApp Group created successfully!', 'success');
        setGroups(prev => [data.group, ...prev]);
        setSelectedGroup(data.group);
        setShowCreateModal(false);
        setCreateSubject('');
        setCreateDescription('');
      } else {
        const errMsg = data.error || 'Failed to create group';
        setCreateError(errMsg);
        showToastMsg(errMsg, 'error');
      }
    } catch (err: any) {
      const errMsg = err.message || 'Error creating group';
      setCreateError(errMsg);
      showToastMsg('Error creating group: ' + errMsg, 'error');
    } finally {
      setIsCreating(false);
    }
  };

  // Avatar Image Validation: JPEG, square, >=192x192, <=5MB
  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setAvatarError(null);
    if (!file) return;

    if (!['image/jpeg', 'image/jpg'].includes(file.type.toLowerCase())) {
      setAvatarError('Profile picture must be a JPEG image (.jpg or .jpeg).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Profile picture exceeds Meta maximum size of 5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new window.Image();
      img.onload = () => {
        if (img.width !== img.height) {
          setAvatarError(`Image must be square (aspect ratio 1:1). Current: ${img.width}x${img.height}px.`);
          return;
        }
        if (img.width < 192 || img.height < 192) {
          setAvatarError(`Image must be at least 192x192 pixels. Current: ${img.width}x${img.height}px.`);
          return;
        }
        setAvatarFile(file);
        setAvatarPreview(event.target?.result as string);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Save Settings Handler
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    setSettingsError(null);

    try {
      setIsSavingSettings(true);
      const formData = new FormData();
      if (editSubject) formData.append('subject', editSubject.trim());
      formData.append('description', editDescription.trim());
      if (avatarFile) formData.append('file', avatarFile);

      const res = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}/settings`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        setSettingsError(null);
        showToastMsg('Group settings updated successfully', 'success');
        setSelectedGroup(data.group);
        setGroups(prev => prev.map(g => (g.groupId === data.group.groupId ? data.group : g)));
        setShowSettingsModal(false);
        setAvatarFile(null);
      } else {
        const errMsg = data.error || 'Failed to update settings';
        setSettingsError(errMsg);
        showToastMsg(errMsg, 'error');
      }
    } catch (err: any) {
      const errMsg = err.message || 'Error saving settings';
      setSettingsError(errMsg);
      showToastMsg('Error saving settings: ' + errMsg, 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };



  // Approve / Reject Join Requests
  const handleProcessJoinRequests = async (action: 'approve' | 'reject', userIds: string[]) => {
    if (!selectedGroup || userIds.length === 0) return;

    try {
      setRequestActionLoading(true);
      setBatchErrors([]);
      const res = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}/join-requests/${action}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ userIds })
      });
      const data = await res.json();

      if (data.approved?.length || data.rejected?.length) {
        showToastMsg(data.message || `Processed join request(s)`, 'success');
      }
      if (data.failed && data.failed.length > 0) {
        setBatchErrors(data.failed);
        showToastMsg(`${data.failed.length} request(s) failed`, 'warning');
      }

      fetchJoinRequests(selectedGroup.groupId);
      // Refresh group details
      const grpRes = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}?sync=true`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const grpData = await grpRes.json();
      if (grpData.success) {
        setSelectedGroup(grpData.group);
        setGroups(prev => prev.map(g => (g.groupId === grpData.group.groupId ? grpData.group : g)));
      }
    } catch (err: any) {
      showToastMsg('Failed to process requests: ' + err.message, 'error');
    } finally {
      setRequestActionLoading(false);
    }
  };

  // Reset Invite Link
  const handleResetInviteLink = async () => {
    if (!selectedGroup) return;
    try {
      const res = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}/invite-link/reset`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        showToastMsg('Group invite link was reset successfully!', 'success');
        setSelectedGroup(prev => (prev ? { ...prev, inviteLink: data.inviteLink } : null));
        setGroups(prev =>
          prev.map(g => (g.groupId === selectedGroup.groupId ? { ...g, inviteLink: data.inviteLink } : g))
        );
      } else {
        showToastMsg(data.error || 'Failed to reset invite link', 'error');
      }
    } catch (err: any) {
      showToastMsg('Error resetting link: ' + err.message, 'error');
    }
  };

  // Remove Participants (Respects 8 max limit)
  const handleRemoveParticipants = async (participantIds: string[]) => {
    if (!selectedGroup || participantIds.length === 0) return;

    try {
      setIsRemovingParticipants(true);
      const res = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}/participants`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ participantIds })
      });
      const data = await res.json();
      if (data.removed && data.removed.length > 0) {
        showToastMsg(data.message || `Removed ${data.removed.length} participant(s)`, 'success');
      }
      if (data.failed && data.failed.length > 0) {
        showToastMsg(`${data.failed.length} participant removal(s) failed`, 'warning');
      }

      // Refresh group details
      const grpRes = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}?sync=true`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const grpData = await grpRes.json();
      if (grpData.success) {
        setSelectedGroup(grpData.group);
        setGroups(prev => prev.map(g => (g.groupId === grpData.group.groupId ? grpData.group : g)));
      }
      setSelectedParticipantIds([]);
    } catch (err: any) {
      showToastMsg('Error removing participants: ' + err.message, 'error');
    } finally {
      setIsRemovingParticipants(false);
    }
  };

  // Delete Group
  const handleDeleteGroup = async () => {
    if (!selectedGroup) return;
    setDeleteError(null);

    if (deleteConfirmationText.trim().toLowerCase() !== selectedGroup.subject.trim().toLowerCase()) {
      const msg = 'Please type the exact group subject to confirm deletion.';
      setDeleteError(msg);
      showToastMsg(msg, 'warning');
      return;
    }

    try {
      setIsDeletingGroup(true);
      const res = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ confirm: true })
      });
      const data = await res.json();
      if (data.success) {
        setDeleteError(null);
        showToastMsg('Group deleted successfully', 'success');
        setGroups(prev => prev.filter(g => g.groupId !== selectedGroup.groupId));
        setSelectedGroup(null);
        setShowDeleteModal(false);
        setDeleteConfirmationText('');
      } else {
        const errMsg = data.error || 'Failed to delete group';
        setDeleteError(errMsg);
        showToastMsg(errMsg, 'error');
      }
    } catch (err: any) {
      const errMsg = err.message || 'Error deleting group';
      setDeleteError(errMsg);
      showToastMsg('Error deleting group: ' + errMsg, 'error');
    } finally {
      setIsDeletingGroup(false);
    }
  };

  // File selection for message
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      setSelectedFile({
        file,
        base64: reader.result as string
      });
    };
    reader.readAsDataURL(file);
  };

  // Send Message Handler
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedGroup) return;
    if (!typingMessage.trim() && !selectedFile) return;

    try {
      setIsSending(true);
      const payload: any = {
        text: typingMessage.trim()
      };

      if (selectedFile) {
        payload.file = selectedFile.base64;
        payload.fileName = selectedFile.file.name;
      }

      const res = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setTypingMessage('');
        setSelectedFile(null);
        if (data.message) {
          setMessages(prev => [...prev.filter(m => m._id !== data.message._id), data.message]);
        }
      } else {
        showToastMsg(data.error || 'Failed to send message', 'error');
      }
    } catch (err: any) {
      showToastMsg('Error sending group message: ' + err.message, 'error');
    } finally {
      setIsSending(false);
    }
  };

  // Send Template to Group
  const handleSendTemplate = async (tpl: any) => {
    if (!selectedGroup) return;
    try {
      setIsSending(true);
      const res = await fetch(`${API_BASE}/groups/${selectedGroup.groupId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          type: 'TEMPLATE',
          template: {
            name: tpl.name,
            language: { code: tpl.language || 'en_US' }
          }
        })
      });
      const data = await res.json();
      if (data.success) {
        showToastMsg(`Template "${tpl.name}" sent to group!`, 'success');
        setShowTemplateMenu(false);
      } else {
        showToastMsg(data.error || 'Failed to send template', 'error');
      }
    } catch (err: any) {
      showToastMsg('Error sending template: ' + err.message, 'error');
    } finally {
      setIsSending(false);
    }
  };

  // Filtered groups
  const filteredGroups = groups.filter(g => {
    if (statusFilter === 'ACTIVE') return g.status === 'ACTIVE' && !g.isSuspended;
    if (statusFilter === 'SUSPENDED') return g.isSuspended || g.status === 'SUSPENDED';
    return g.status !== 'DELETED';
  });

  return (
    <div className="groups-panel-layout animate-fade-in" style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden', background: 'var(--bg-main, #f4eee7)' }}>
      {/* LEFT COLUMN: Groups List Sidebar */}
      <div className="groups-sidebar" style={{ width: '360px', minWidth: '320px', borderRight: '1px solid var(--border-color, rgba(0,0,0,0.08))', background: 'rgba(255, 255, 255, 0.92)', backdropFilter: 'blur(20px)', display: 'flex', flexDirection: 'column', height: '100%', flexShrink: 0 }}>
        {/* Header & Create Group */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color, rgba(0,0,0,0.08))', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255, 255, 255, 0.5)' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={20} color="var(--accent-primary)" />
              WhatsApp Groups {pagination.totalCount > 0 ? `(${pagination.totalCount})` : ''}
            </h2>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>Official Meta Groups Platform</p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateGroupModal}
            style={{ padding: '6px 14px', fontSize: '12px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '5px', boxShadow: '0 2px 6px rgba(30, 77, 59, 0.2)' }}
            title="Create New WhatsApp Group"
          >
            <Plus size={16} />
            <span>New</span>
          </button>
        </div>

        {/* Search & Status Filters */}
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-color, rgba(0,0,0,0.08))', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="form-control"
              placeholder="Search groups by subject or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '36px', fontSize: '13px', height: '38px', borderRadius: '8px', border: '1px solid rgba(0,0,0,0.1)', background: '#ffffff' }}
            />
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            {(['ACTIVE', 'ALL', 'SUSPENDED'] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                style={{
                  flex: 1,
                  padding: '5px 8px',
                  fontSize: '11px',
                  fontWeight: 600,
                  borderRadius: '6px',
                  border: statusFilter === tab ? '1px solid var(--accent-primary)' : '1px solid var(--border-color, rgba(0,0,0,0.08))',
                  background: statusFilter === tab ? 'var(--accent-primary)' : '#ffffff',
                  color: statusFilter === tab ? '#ffffff' : 'var(--text-muted)',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
              >
                {tab === 'ACTIVE' ? 'Active' : tab === 'SUSPENDED' ? 'Suspended' : 'All'}
              </button>
            ))}
          </div>
        </div>

        {/* Groups List */}
        <div className="chat-list" style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
          {loading && groups.length === 0 ? (
            <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Clock size={24} style={{ animation: 'spin 1s linear infinite', marginBottom: '8px' }} />
              <p style={{ fontSize: '13px' }}>Loading WhatsApp groups...</p>
            </div>
          ) : filteredGroups.length === 0 ? (
            <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(30, 77, 59, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px auto' }}>
                <Users size={28} color="var(--accent-primary)" style={{ opacity: 0.6 }} />
              </div>
              <p style={{ fontSize: '14px', fontWeight: 600, margin: 0, color: 'var(--text-main)' }}>No WhatsApp groups found</p>
              <p style={{ fontSize: '12px', marginTop: '4px', color: 'var(--text-muted)' }}>
                {searchQuery ? 'No groups match your search criteria.' : 'Click "+ New" above to create an official Meta group.'}
              </p>
            </div>
          ) : (
            filteredGroups.map(group => {
              const isSelected = selectedGroup?.groupId === group.groupId;
              const pendingRequestsCount = (group.joinRequests || []).filter(r => r.status === 'PENDING').length;

              return (
                <div
                  key={group.groupId}
                  onClick={() => setSelectedGroup(group)}
                  style={{
                    padding: '12px 16px',
                    cursor: 'pointer',
                    background: isSelected ? 'var(--active-chat-bg, rgba(45, 106, 79, 0.12))' : 'transparent',
                    borderLeft: isSelected ? '3px solid var(--accent-primary, #1e4d3b)' : '3px solid transparent',
                    borderBottom: '1px solid rgba(0, 0, 0, 0.04)',
                    display: 'flex',
                    gap: '12px',
                    alignItems: 'center',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.background = 'rgba(235, 222, 208, 0.35)';
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.background = 'transparent';
                  }}
                >
                  {/* Group Avatar */}
                  <div
                    style={{
                      width: '46px',
                      height: '46px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #1e4d3b 0%, #2d6a4f 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '16px',
                      overflow: 'hidden',
                      flexShrink: 0,
                      boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                    }}
                  >
                    {group.profilePictureUrl ? (
                      <img src={group.profilePictureUrl} alt={group.subject} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      group.subject.substring(0, 2).toUpperCase()
                    )}
                  </div>

                  {/* Group Details */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {group.subject}
                      </span>
                      {group.isSuspended && (
                        <span style={{ fontSize: '9px', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', padding: '1px 5px', borderRadius: '4px', fontWeight: 700 }}>
                          SUSPENDED
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '3px', fontSize: '11px', color: 'var(--text-muted)' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <Users size={12} /> {group.totalParticipantCount || 0} members
                      </span>
                      {pendingRequestsCount > 0 && (
                        <span style={{ background: '#ef4444', color: '#ffffff', borderRadius: '10px', padding: '1px 6px', fontWeight: 700, fontSize: '10px' }}>
                          {pendingRequestsCount} pending
                        </span>
                      )}
                    </div>

                    {group.lastMessage && (
                      <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {group.lastMessage.direction === 'OUTGOING' ? 'You: ' : `${group.lastMessage.senderParticipantName || 'Member'}: `}
                        {group.lastMessage.content}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT COLUMN: Conversation View & Management Header */}
      <div className="chat-window groups-chat-window" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--chat-wall-bg, #efe8dd)', position: 'relative', overflow: 'hidden', minWidth: 0 }}>
        {selectedGroup ? (
          <>
            {/* Group Conversation Header */}
            <div
              className="chat-header"
              style={{
                padding: '12px 20px',
                borderBottom: '1px solid var(--border-color, rgba(0,0,0,0.08))',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'rgba(255, 255, 255, 0.94)',
                backdropFilter: 'blur(16px)',
                flexShrink: 0
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #1e4d3b 0%, #2d6a4f 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    fontWeight: 700,
                    overflow: 'hidden'
                  }}
                >
                  {selectedGroup.profilePictureUrl ? (
                    <img src={selectedGroup.profilePictureUrl} alt={selectedGroup.subject} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    selectedGroup.subject.substring(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
                      {selectedGroup.subject}
                    </h3>
                    <span style={{
                      fontSize: '10px',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      fontWeight: 600,
                      background: selectedGroup.joinApprovalMode === 'approval_required' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                      color: selectedGroup.joinApprovalMode === 'approval_required' ? '#2563eb' : '#059669',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '3px'
                    }}>
                      <Shield size={10} />
                      {selectedGroup.joinApprovalMode === 'approval_required' ? 'Approval Required' : 'Open'}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    {selectedGroup.totalParticipantCount || 0} participants • ID: {selectedGroup.groupId}
                  </p>
                </div>
              </div>

              {/* Header Action Buttons */}
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {/* Invite Link Button */}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowInviteModal(true)}
                  style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                  title="Group Invitation Link"
                >
                  <Share2 size={14} />
                  <span>Invite Link</span>
                </button>

                {/* Join Requests Button */}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    fetchJoinRequests(selectedGroup.groupId);
                    setShowJoinRequestsModal(true);
                  }}
                  style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px', position: 'relative' }}
                  title="Manage Join Requests"
                >
                  <Users size={14} />
                  <span>Requests</span>
                  {(selectedGroup.joinRequests || []).filter(r => r.status === 'PENDING').length > 0 && (
                    <span style={{
                      background: '#ef4444',
                      color: '#ffffff',
                      borderRadius: '10px',
                      padding: '0 5px',
                      fontSize: '9px',
                      fontWeight: 700
                    }}>
                      {(selectedGroup.joinRequests || []).filter(r => r.status === 'PENDING').length}
                    </span>
                  )}
                </button>

                {/* Participants Button */}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowParticipantsModal(true)}
                  style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                  title="View Participants & Moderate"
                >
                  <UserX size={14} />
                  <span>Members</span>
                </button>

                {/* Settings Button */}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setEditSubject(selectedGroup.subject);
                    setEditDescription(selectedGroup.description || '');
                    setAvatarFile(null);
                    setAvatarPreview(selectedGroup.profilePictureUrl || null);
                    setAvatarError(null);
                    setShowSettingsModal(true);
                  }}
                  style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                  title="Group Settings"
                >
                  <Edit size={14} />
                  <span>Settings</span>
                </button>

                {/* Delete Group */}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setDeleteConfirmationText('');
                    setShowDeleteModal(true);
                  }}
                  style={{ padding: '6px 10px', fontSize: '12px', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                  title="Delete WhatsApp Group"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {/* Conversation Messages Timeline */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '20px',
                background: 'var(--chat-wall-bg, #efe8dd)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}
            >
              {loadingMessages ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                  <Clock size={24} style={{ animation: 'spin 1s linear infinite' }} />
                  <p style={{ fontSize: '13px', marginTop: '8px' }}>Loading conversation...</p>
                </div>
              ) : messages.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                  <Users size={32} style={{ opacity: 0.3, marginBottom: '8px' }} />
                  <p style={{ fontSize: '14px', fontWeight: 600 }}>No messages in this group yet</p>
                  <p style={{ fontSize: '12px' }}>Send your first official broadcast or group message below.</p>
                </div>
              ) : (
                messages.map(msg => {
                  const isOutgoing = msg.direction === 'OUTGOING';

                  return (
                    <div
                      key={msg._id || msg.metaMessageId}
                      style={{
                        alignSelf: isOutgoing ? 'flex-end' : 'flex-start',
                        maxWidth: '70%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isOutgoing ? 'flex-end' : 'flex-start'
                      }}
                    >
                      <div
                        style={{
                          background: isOutgoing ? 'var(--bubble-outgoing, #c7ebd1)' : 'var(--bubble-incoming, #ffffff)',
                          color: 'var(--text-main)',
                          padding: '10px 14px',
                          borderRadius: isOutgoing ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                          fontSize: '13.5px',
                          position: 'relative'
                        }}
                      >
                        {/* Sender Label for Incoming Group Message */}
                        {!isOutgoing && (
                          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--accent-secondary)', marginBottom: '4px' }}>
                            {msg.senderParticipantName || msg.senderParticipantId || 'Group Member'}
                          </div>
                        )}

                        {/* Media Display */}
                        {msg.fileUrl && (
                          <div style={{ marginBottom: '8px' }}>
                            {msg.type === 'IMAGE' ? (
                              <img src={msg.fileUrl} alt="attachment" style={{ maxWidth: '100%', maxHeight: '240px', borderRadius: '8px', objectFit: 'cover' }} />
                            ) : msg.type === 'VIDEO' ? (
                              <video src={msg.fileUrl} controls style={{ maxWidth: '100%', maxHeight: '240px', borderRadius: '8px' }} />
                            ) : msg.type === 'AUDIO' ? (
                              <audio src={msg.fileUrl} controls style={{ width: '100%', maxWidth: '280px' }} />
                            ) : (
                              <a
                                href={msg.fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                download={msg.fileName || 'document'}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  padding: '8px 12px',
                                  background: 'rgba(0,0,0,0.05)',
                                  borderRadius: '6px',
                                  textDecoration: 'none',
                                  color: 'var(--text-main)',
                                  fontWeight: 500
                                }}
                              >
                                <Download size={16} />
                                <span>{msg.fileName || 'Download Attachment'}</span>
                              </a>
                            )}
                          </div>
                        )}

                        {/* Text Content */}
                        <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.4 }}>
                          {msg.content}
                        </div>

                        {/* Metadata Footer: Timestamp, Pricing Category, Status ticks */}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '6px', marginTop: '4px', fontSize: '10px', color: 'var(--text-muted)' }}>
                          {msg.pricing?.category && (
                            <span style={{
                              fontSize: '8.5px',
                              fontWeight: 700,
                              background: 'rgba(0,0,0,0.06)',
                              padding: '1px 4px',
                              borderRadius: '3px',
                              textTransform: 'uppercase'
                            }}>
                              {msg.pricing.category}
                            </span>
                          )}

                          <span>
                            {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>

                          {isOutgoing && (
                            <span>
                              {msg.status === 'READ' ? (
                                <span title="Read by participants"><CheckCheck size={14} color="#3b82f6" /></span>
                              ) : msg.status === 'DELIVERED' ? (
                                <span title="Delivered"><CheckCheck size={14} color="#64748b" /></span>
                              ) : msg.status === 'SENT' ? (
                                <span title="Sent to group"><Check size={14} color="#64748b" /></span>
                              ) : msg.status === 'FAILED' ? (
                                <span title="Message Failed"><AlertTriangle size={14} color="#ef4444" /></span>
                              ) : (
                                <span title="Pending"><Clock size={14} color="#9ca3af" /></span>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Message Composer */}
            <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
              {selectedFile && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', background: 'rgba(0,0,0,0.05)', borderRadius: '8px', marginBottom: '8px', width: 'fit-content' }}>
                  <Paperclip size={14} color="var(--accent-primary)" />
                  <span style={{ fontSize: '12px', fontWeight: 500, maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedFile.file.name}
                  </span>
                  <button type="button" onClick={() => setSelectedFile(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444' }}>
                    <X size={14} />
                  </button>
                </div>
              )}

              <form onSubmit={handleSendMessage} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  onChange={handleFileSelect}
                />

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                  style={{ padding: '8px', borderRadius: '50%', width: '38px', height: '38px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  title="Attach Media / File"
                >
                  <Paperclip size={18} />
                </button>

                {/* Templates Dropdown Button */}
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowTemplateMenu(!showTemplateMenu)}
                    style={{ padding: '8px', borderRadius: '50%', width: '38px', height: '38px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    title="Send Approved Template to Group"
                  >
                    <Sparkles size={18} color="var(--accent-gold)" />
                  </button>

                  {showTemplateMenu && (
                    <div
                      className="glass-panel animate-fade-in"
                      style={{
                        position: 'absolute',
                        bottom: '48px',
                        left: 0,
                        width: '260px',
                        maxHeight: '220px',
                        overflowY: 'auto',
                        padding: '8px',
                        zIndex: 100,
                        borderRadius: '10px',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.15)'
                      }}
                    >
                      <div style={{ fontSize: '11px', fontWeight: 700, padding: '4px 8px', color: 'var(--text-muted)' }}>
                        Select Approved Template
                      </div>
                      {templates.filter(t => t.status === 'APPROVED').length === 0 ? (
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '8px', margin: 0 }}>
                          No approved templates found.
                        </p>
                      ) : (
                        templates
                          .filter(t => t.status === 'APPROVED')
                          .map(tpl => (
                            <div
                              key={tpl._id}
                              onClick={() => handleSendTemplate(tpl)}
                              style={{
                                padding: '6px 10px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                cursor: 'pointer',
                                transition: 'background 0.15s ease'
                              }}
                              className="dropdown-item"
                            >
                              <strong>{tpl.name}</strong>
                              <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block' }}>{tpl.category}</span>
                            </div>
                          ))
                      )}
                    </div>
                  )}
                </div>

                <input
                  type="text"
                  className="form-control"
                  maxLength={4000}
                  placeholder="Type an official WhatsApp group message..."
                  value={typingMessage}
                  onChange={(e) => setTypingMessage(e.target.value.slice(0, 4000))}
                  style={{ flex: 1, height: '40px', fontSize: '13.5px' }}
                  disabled={isSending}
                />
                {typingMessage.length > 0 && (
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 500,
                      whiteSpace: 'nowrap',
                      color: typingMessage.length >= 4000 ? '#dc2626' : typingMessage.length >= 3600 ? '#d97706' : '#64748b'
                    }}
                  >
                    {typingMessage.length}/4000
                  </span>
                )}

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSending || (!typingMessage.trim() && !selectedFile)}
                  style={{ height: '40px', padding: '0 18px', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Send size={16} />
                  <span>Send</span>
                </button>
              </form>
            </div>
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', textAlign: 'center', background: 'var(--chat-wall-bg, #efe8dd)' }}>
            <div style={{
              width: '88px',
              height: '88px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, rgba(30, 77, 59, 0.15) 0%, rgba(45, 106, 79, 0.25) 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '20px',
              boxShadow: '0 8px 24px rgba(30, 77, 59, 0.12)',
              border: '1px solid rgba(30, 77, 59, 0.2)'
            }}>
              <Users size={44} color="var(--accent-primary, #1e4d3b)" />
            </div>
            <h2 style={{ fontSize: '22px', fontWeight: 700, margin: '0 0 8px 0', color: 'var(--text-main, #1e293b)' }}>
              Official Meta WhatsApp Groups
            </h2>
            <p style={{ fontSize: '13.5px', color: 'var(--text-muted, #64748b)', maxWidth: '480px', lineHeight: 1.6, margin: '0 0 24px 0' }}>
              Connect with customers and communities using official WhatsApp Cloud API v25.0 Groups. Manage announcements, participant permissions, and dynamic invite links.
            </p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center', maxWidth: '520px', marginBottom: '28px' }}>
              <span style={{ fontSize: '11.5px', padding: '5px 12px', borderRadius: '16px', background: 'rgba(255,255,255,0.7)', border: '1px solid rgba(0,0,0,0.08)', color: '#334155', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '5px' }}>
                🛡️ Cloud-Based Participants
              </span>
              <span style={{ fontSize: '11.5px', padding: '5px 12px', borderRadius: '16px', background: 'rgba(255,255,255,0.7)', border: '1px solid rgba(0,0,0,0.08)', color: '#334155', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '5px' }}>
                🔗 Dynamic Invite Links
              </span>
              <span style={{ fontSize: '11.5px', padding: '5px 12px', borderRadius: '16px', background: 'rgba(255,255,255,0.7)', border: '1px solid rgba(0,0,0,0.08)', color: '#334155', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '5px' }}>
                ⚡ Real-Time Webhook Sync
              </span>
              <span style={{ fontSize: '11.5px', padding: '5px 12px', borderRadius: '16px', background: 'rgba(255,255,255,0.7)', border: '1px solid rgba(0,0,0,0.08)', color: '#334155', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '5px' }}>
                📋 Join Approval Workflows
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreateGroupModal}
              style={{ padding: '10px 22px', fontSize: '13.5px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 14px rgba(30, 77, 59, 0.25)' }}
            >
              <Plus size={18} />
              <span>Create New WhatsApp Group</span>
            </button>
          </div>
        )}
      </div>

      {/* --- MODAL 1: CREATE GROUP MODAL --- */}
      {showCreateModal && createPortal(
        <div
          className="account-modal-overlay animate-fade-in"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '560px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Users size={18} style={{ color: '#0284c7' }} />
                </div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
                  Create WhatsApp Group
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  setCreateError(null);
                }}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body & Form */}
            <form
              onSubmit={handleCreateGroup}
              style={{
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                overflowY: 'auto',
                maxHeight: 'calc(88vh - 130px)'
              }}
            >
              {/* Group Subject */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ display: 'block', fontSize: '12px', color: '#64748b', fontWeight: 600, margin: 0 }}>
                    GROUP SUBJECT *
                  </label>
                  <span style={{ fontSize: '11px', color: createSubject.length > 90 ? '#ef4444' : '#94a3b8' }}>
                    {createSubject.length}/100
                  </span>
                </div>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. VIP Client Community"
                  value={createSubject}
                  maxLength={100}
                  onChange={(e) => {
                    setCreateSubject(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '13.5px',
                    outline: 'none'
                  }}
                />
              </div>

              {/* Description */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ display: 'block', fontSize: '12px', color: '#64748b', fontWeight: 600, margin: 0 }}>
                    DESCRIPTION (OPTIONAL)
                  </label>
                  <span style={{ fontSize: '11px', color: createDescription.length > 480 ? '#ef4444' : '#94a3b8' }}>
                    {createDescription.length}/512
                  </span>
                </div>
                <textarea
                  className="form-control"
                  placeholder="e.g. Official WhatsApp community for verified clients."
                  value={createDescription}
                  maxLength={512}
                  rows={3}
                  onChange={(e) => {
                    setCreateDescription(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '13.5px',
                    outline: 'none',
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* Join Approval Mode */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>
                  JOIN APPROVAL MODE
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div
                    onClick={() => setCreateApprovalMode('approval_required')}
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      border: createApprovalMode === 'approval_required' ? '2px solid #0f382c' : '1px solid #cbd5e1',
                      background: createApprovalMode === 'approval_required' ? 'rgba(15, 56, 44, 0.04)' : '#ffffff',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', color: '#0f382c' }}>
                      <Shield size={14} color="#0284c7" />
                      <span>Approval Required</span>
                    </div>
                    <p style={{ margin: '4px 0 0 0', fontSize: '11px', color: '#64748b', lineHeight: 1.4 }}>
                      Users request to join; CRM admins approve or reject requests.
                    </p>
                  </div>

                  <div
                    onClick={() => setCreateApprovalMode('open')}
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      border: createApprovalMode === 'open' ? '2px solid #0f382c' : '1px solid #cbd5e1',
                      background: createApprovalMode === 'open' ? 'rgba(15, 56, 44, 0.04)' : '#ffffff',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', color: '#0f382c' }}>
                      <CheckCircle2 size={14} color="#166534" />
                      <span>Open</span>
                    </div>
                    <p style={{ margin: '4px 0 0 0', fontSize: '11px', color: '#64748b', lineHeight: 1.4 }}>
                      Users join immediately when opening the invite link.
                    </p>
                  </div>
                </div>
              </div>

              {/* Meta Policy info */}
              <div style={{
                background: '#f0f9ff',
                borderRadius: '8px',
                border: '1px solid #bae6fd',
                padding: '10px 14px',
                fontSize: '11.5px',
                color: '#0369a1',
                lineHeight: 1.4,
                display: 'flex',
                gap: '8px',
                alignItems: 'flex-start'
              }}>
                <Info size={15} style={{ flexShrink: 0, marginTop: '2px', color: '#0284c7' }} />
                <span>
                  Meta WhatsApp Business Platform policy requires participants to join via invite links or approved requests. Direct manual participant addition is not supported.
                </span>
              </div>

              {/* In-Modal Error Display Banner */}
              {createError && (
                <div
                  style={{
                    backgroundColor: '#fef2f2',
                    border: '1px solid #f87171',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    color: '#991b1b',
                    fontSize: '12.5px',
                    lineHeight: '1.45',
                    animation: 'slideIn 0.2s ease-in-out'
                  }}
                >
                  <AlertTriangle size={18} style={{ color: '#dc2626', flexShrink: 0, marginTop: '1px' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#b91c1c', marginBottom: '2px' }}>
                      Group Creation Failed
                    </div>
                    <div>{createError}</div>
                    {createError.includes('131215') && (
                      <div style={{ marginTop: '6px', fontSize: '11.5px', color: '#7f1d1d', background: '#fee2e2', padding: '6px 10px', borderRadius: '6px', lineHeight: 1.4 }}>
                        <strong>Why this happened:</strong> Meta requires official WhatsApp Groups API eligibility for this phone number. Please check your phone number eligibility and permissions in Meta WhatsApp Business Manager.
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreateError(null)}
                    style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', padding: '0 2px' }}
                    title="Dismiss error"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {/* Footer buttons */}
              <div
                style={{
                  paddingTop: '12px',
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: '10px'
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setCreateError(null);
                  }}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating || !createSubject.trim()}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#166534',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: isCreating || !createSubject.trim() ? 'not-allowed' : 'pointer',
                    opacity: isCreating || !createSubject.trim() ? 0.6 : 1
                  }}
                >
                  {isCreating ? 'Creating Group...' : 'Create WhatsApp Group'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* --- MODAL 2: INVITE LINK MODAL --- */}
      {showInviteModal && selectedGroup && createPortal(
        <div
          className="account-modal-overlay animate-fade-in"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowInviteModal(false)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '520px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Share2 size={18} style={{ color: '#0284c7' }} />
                </div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
                  Group Invite Link
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ fontSize: '13px', color: '#64748b', margin: 0, lineHeight: 1.5 }}>
                Share this official WhatsApp invite link with customers. When they click the link, they will be prompted to join <strong>{selectedGroup.subject}</strong>.
              </p>

              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  readOnly
                  value={selectedGroup.inviteLink || 'Generating link...'}
                  className="form-control"
                  style={{
                    flex: 1,
                    height: '42px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#f8fafc',
                    color: '#0f172a',
                    fontSize: '13px',
                    fontWeight: 500
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (selectedGroup.inviteLink) {
                      navigator.clipboard.writeText(selectedGroup.inviteLink);
                      showToastMsg('Invite link copied to clipboard!', 'success');
                    }
                  }}
                  title="Copy Invite Link"
                  style={{
                    padding: '0 16px',
                    height: '42px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: '#166534',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    fontWeight: 600,
                    fontSize: '13px'
                  }}
                >
                  <Copy size={16} />
                  <span>Copy</span>
                </button>
              </div>

              {/* Action buttons */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '14px', borderTop: '1px solid #e2e8f0', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={handleResetInviteLink}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '6px',
                    border: '1px solid #fecaca',
                    backgroundColor: '#fef2f2',
                    color: '#dc2626',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                  title="Invalidate current link and create a new one"
                >
                  <RotateCcw size={14} />
                  <span>Reset Link</span>
                </button>

                <a
                  href={selectedGroup.inviteLink ? `https://wa.me/?text=${encodeURIComponent(`Join our WhatsApp group ${selectedGroup.subject}: ${selectedGroup.inviteLink}`)}` : '#'}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    padding: '8px 18px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#166534',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer'
                  }}
                >
                  <Share2 size={14} />
                  <span>Share via WhatsApp</span>
                </a>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* --- MODAL 3: JOIN REQUESTS MANAGEMENT MODAL --- */}
      {showJoinRequestsModal && selectedGroup && createPortal(
        <div
          className="account-modal-overlay animate-fade-in"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowJoinRequestsModal(false)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '640px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Shield size={18} style={{ color: '#0284c7' }} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
                    Join Requests
                  </h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '11.5px', color: '#64748b' }}>
                    {selectedGroup.subject} • Review, approve, or reject pending requests
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowJoinRequestsModal(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', maxHeight: 'calc(88vh - 130px)' }}>
              {/* Error alerts for partial failures */}
              {batchErrors.length > 0 && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '10px 14px' }}>
                  <p style={{ margin: 0, fontWeight: 600, fontSize: '12px', color: '#dc2626' }}>
                    Some requests failed to process:
                  </p>
                  <ul style={{ margin: '4px 0 0 16px', fontSize: '11.5px', color: '#b91c1c' }}>
                    {batchErrors.map((err, i) => (
                      <li key={i}>{err.id}: {err.error}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Bulk Action Controls */}
              {joinRequests.filter(r => r.status === 'PENDING').length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: 600, color: '#334155' }}>
                    <input
                      type="checkbox"
                      checked={
                        selectedRequestIds.length > 0 &&
                        selectedRequestIds.length === joinRequests.filter(r => r.status === 'PENDING').length
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedRequestIds(joinRequests.filter(r => r.status === 'PENDING').map(r => r.userId));
                        } else {
                          setSelectedRequestIds([]);
                        }
                      }}
                    />
                    <span>Select All ({joinRequests.filter(r => r.status === 'PENDING').length})</span>
                  </label>

                  {selectedRequestIds.length > 0 && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={requestActionLoading}
                        onClick={() => handleProcessJoinRequests('approve', selectedRequestIds)}
                        style={{
                          padding: '4px 12px',
                          fontSize: '12px',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: 'none',
                          background: '#166534',
                          color: '#ffffff',
                          cursor: 'pointer'
                        }}
                      >
                        Approve ({selectedRequestIds.length})
                      </button>
                      <button
                        type="button"
                        disabled={requestActionLoading}
                        onClick={() => handleProcessJoinRequests('reject', selectedRequestIds)}
                        style={{
                          padding: '4px 12px',
                          fontSize: '12px',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: '1px solid #fecaca',
                          background: '#fef2f2',
                          color: '#dc2626',
                          cursor: 'pointer'
                        }}
                      >
                        Reject ({selectedRequestIds.length})
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Requests List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {loadingRequests ? (
                  <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                    <Clock size={20} style={{ animation: 'spin 1s linear infinite' }} />
                    <p style={{ fontSize: '12px', marginTop: '6px' }}>Fetching join requests from Meta...</p>
                  </div>
                ) : joinRequests.filter(r => r.status === 'PENDING').length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                    <CheckCircle2 size={32} color="#166534" style={{ opacity: 0.6, marginBottom: '8px' }} />
                    <p style={{ fontSize: '14px', fontWeight: 600, margin: 0, color: '#0f382c' }}>No pending join requests</p>
                    <p style={{ fontSize: '12px', marginTop: '4px', color: '#64748b' }}>All requests have been processed.</p>
                  </div>
                ) : (
                  joinRequests
                    .filter(r => r.status === 'PENDING')
                    .map(req => {
                      const isChecked = selectedRequestIds.includes(req.userId);
                      return (
                        <div
                          key={req.userId}
                          style={{
                            padding: '10px 14px',
                            borderRadius: '8px',
                            border: '1px solid #e2e8f0',
                            background: '#f8fafc',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedRequestIds(prev => [...prev, req.userId]);
                                } else {
                                  setSelectedRequestIds(prev => prev.filter(id => id !== req.userId));
                                }
                              }}
                            />
                            <div>
                              <div style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>
                                {req.name || req.phone || req.userId}
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b' }}>
                                Requested: {new Date(req.requestedAt).toLocaleString()}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              disabled={requestActionLoading}
                              onClick={() => handleProcessJoinRequests('approve', [req.userId])}
                              style={{
                                padding: '4px 10px',
                                borderRadius: '6px',
                                fontSize: '11.5px',
                                fontWeight: 600,
                                background: '#166534',
                                color: '#fff',
                                border: 'none',
                                cursor: 'pointer'
                              }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={requestActionLoading}
                              onClick={() => handleProcessJoinRequests('reject', [req.userId])}
                              style={{
                                padding: '4px 10px',
                                borderRadius: '6px',
                                fontSize: '11.5px',
                                fontWeight: 600,
                                background: '#fef2f2',
                                color: '#dc2626',
                                border: '1px solid #fecaca',
                                cursor: 'pointer'
                              }}
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      );
                    })
                )}
              </div>

              {/* Footer */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  onClick={() => setShowJoinRequestsModal(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* --- MODAL 4: SETTINGS & AVATAR MODAL --- */}
      {showSettingsModal && selectedGroup && createPortal(
        <div
          className="account-modal-overlay animate-fade-in"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowSettingsModal(false)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '540px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Edit size={18} style={{ color: '#0284c7' }} />
                </div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
                  Group Settings
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Form */}
            <form
              onSubmit={handleSaveSettings}
              style={{
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                overflowY: 'auto',
                maxHeight: 'calc(88vh - 130px)'
              }}
            >
              {/* Profile Picture Uploader */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div
                  style={{
                    width: '60px',
                    height: '60px',
                    borderRadius: '50%',
                    background: '#e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    border: '2px solid #cbd5e1',
                    flexShrink: 0
                  }}
                >
                  {avatarPreview ? (
                    <img src={avatarPreview} alt="Avatar preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <ImageIcon size={24} color="#94a3b8" />
                  )}
                </div>

                <div>
                  <input
                    type="file"
                    ref={avatarInputRef}
                    accept="image/jpeg,image/jpg"
                    style={{ display: 'none' }}
                    onChange={handleAvatarChange}
                  />
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    style={{
                      fontSize: '12px',
                      padding: '6px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#334155',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Change Profile Picture
                  </button>
                  <p style={{ margin: '4px 0 0 0', fontSize: '11px', color: '#64748b' }}>
                    JPEG, Square (1:1), min 192×192px, max 5 MB.
                  </p>
                </div>
              </div>

              {avatarError && (
                <div style={{ background: '#fef2f2', color: '#dc2626', padding: '8px 12px', borderRadius: '6px', fontSize: '12px', border: '1px solid #fecaca' }}>
                  {avatarError}
                </div>
              )}

              {/* Subject */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ display: 'block', fontSize: '12px', color: '#64748b', fontWeight: 600, margin: 0 }}>
                    GROUP SUBJECT *
                  </label>
                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>{editSubject.length}/100</span>
                </div>
                <input
                  type="text"
                  className="form-control"
                  value={editSubject}
                  maxLength={100}
                  onChange={(e) => setEditSubject(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '13.5px',
                    outline: 'none'
                  }}
                />
              </div>

              {/* Description */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ display: 'block', fontSize: '12px', color: '#64748b', fontWeight: 600, margin: 0 }}>
                    DESCRIPTION
                  </label>
                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>{editDescription.length}/512</span>
                </div>
                <textarea
                  className="form-control"
                  value={editDescription}
                  maxLength={512}
                  rows={3}
                  onChange={(e) => setEditDescription(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '13.5px',
                    outline: 'none',
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* Settings Error Display */}
              {settingsError && (
                <div
                  style={{
                    backgroundColor: '#fef2f2',
                    border: '1px solid #f87171',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    color: '#991b1b',
                    fontSize: '12.5px',
                    lineHeight: '1.45'
                  }}
                >
                  <AlertTriangle size={18} style={{ color: '#dc2626', flexShrink: 0, marginTop: '1px' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#b91c1c', marginBottom: '2px' }}>
                      Update Failed
                    </div>
                    <div>{settingsError}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSettingsError(null)}
                    style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', padding: '0 2px' }}
                    title="Dismiss"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {/* Footer buttons */}
              <div
                style={{
                  paddingTop: '12px',
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: '10px'
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSettings || !editSubject.trim()}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#166534',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: isSavingSettings || !editSubject.trim() ? 'not-allowed' : 'pointer',
                    opacity: isSavingSettings || !editSubject.trim() ? 0.6 : 1
                  }}
                >
                  {isSavingSettings ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* --- MODAL 5: PARTICIPANTS MANAGEMENT MODAL --- */}
      {showParticipantsModal && selectedGroup && createPortal(
        <div
          className="account-modal-overlay animate-fade-in"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowParticipantsModal(false)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '580px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Users size={18} style={{ color: '#0284c7' }} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
                    Group Participants ({selectedGroup.participants?.length || 0})
                  </h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '11.5px', color: '#64748b' }}>
                    Meta limits participant removal to maximum 8 users per request
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowParticipantsModal(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', maxHeight: 'calc(88vh - 130px)' }}>
              {/* Bulk Removal Controls */}
              {selectedParticipantIds.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#fef2f2', borderRadius: '8px', border: '1px solid #fecaca' }}>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: '#dc2626' }}>
                    {selectedParticipantIds.length} selected (max 8 per batch)
                  </span>
                  <button
                    type="button"
                    disabled={isRemovingParticipants}
                    onClick={() => handleRemoveParticipants(selectedParticipantIds)}
                    style={{
                      padding: '4px 12px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      background: '#ef4444',
                      color: '#ffffff',
                      border: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    {isRemovingParticipants ? 'Removing...' : `Remove Selected (${selectedParticipantIds.length})`}
                  </button>
                </div>
              )}

              {/* List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {(!selectedGroup.participants || selectedGroup.participants.length === 0) ? (
                  <div style={{ padding: '30px', textAlign: 'center', color: '#64748b' }}>
                    <p style={{ margin: 0, fontSize: '13px' }}>No participant records found locally.</p>
                    <p style={{ fontSize: '11px', marginTop: '4px' }}>Participants appear as they join via the group invite link.</p>
                  </div>
                ) : (
                  selectedGroup.participants.map(p => {
                    const isChecked = selectedParticipantIds.includes(p.userId);
                    return (
                      <div
                        key={p.userId}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          background: '#f8fafc',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                if (selectedParticipantIds.length >= 8) {
                                  showToastMsg('Meta limits participant removal to maximum 8 users per request.', 'warning');
                                  return;
                                }
                                setSelectedParticipantIds(prev => [...prev, p.userId]);
                              } else {
                                setSelectedParticipantIds(prev => prev.filter(id => id !== p.userId));
                              }
                            }}
                          />
                          <div>
                            <div style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>{p.name || p.phone || p.userId}</div>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>Role: {p.role}</div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveParticipants([p.userId])}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#ef4444',
                            cursor: 'pointer',
                            padding: '4px',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                          title="Remove participant"
                        >
                          <UserX size={16} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  onClick={() => setShowParticipantsModal(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* --- MODAL 6: DELETE GROUP CONFIRMATION MODAL --- */}
      {showDeleteModal && selectedGroup && createPortal(
        <div
          className="account-modal-overlay animate-fade-in"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowDeleteModal(false)}
        >
          <div
            className="account-modal-container"
            style={{
              width: '100%',
              maxWidth: '480px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              color: '#0f172a',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="account-modal-header"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <AlertTriangle size={18} style={{ color: '#ef4444' }} />
                </div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#dc2626' }}>
                  Delete WhatsApp Group
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ fontSize: '13px', color: '#334155', lineHeight: 1.5, margin: 0 }}>
                Are you sure you want to delete <strong>"{selectedGroup.subject}"</strong>? This will permanently delete the group on WhatsApp and invalidate all existing invitation links.
              </p>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#64748b', marginBottom: '6px' }}>
                  Type <span style={{ color: '#ef4444' }}>{selectedGroup.subject}</span> to confirm:
                </label>
                <input
                  type="text"
                  className="form-control"
                  placeholder={selectedGroup.subject}
                  value={deleteConfirmationText}
                  onChange={(e) => setDeleteConfirmationText(e.target.value)}
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '13.5px',
                    outline: 'none'
                  }}
                />
              </div>

              {/* Delete Error Display */}
              {deleteError && (
                <div
                  style={{
                    backgroundColor: '#fef2f2',
                    border: '1px solid #f87171',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    color: '#991b1b',
                    fontSize: '12.5px',
                    lineHeight: '1.45'
                  }}
                >
                  <AlertTriangle size={18} style={{ color: '#dc2626', flexShrink: 0, marginTop: '1px' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#b91c1c', marginBottom: '2px' }}>
                      Delete Failed
                    </div>
                    <div>{deleteError}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteError(null)}
                    style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', padding: '0 2px' }}
                    title="Dismiss"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {/* Footer buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px', paddingTop: '14px', borderTop: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeletingGroup || deleteConfirmationText.trim().toLowerCase() !== selectedGroup.subject.trim().toLowerCase()}
                  onClick={handleDeleteGroup}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: isDeletingGroup || deleteConfirmationText.trim().toLowerCase() !== selectedGroup.subject.trim().toLowerCase() ? 'not-allowed' : 'pointer',
                    opacity: isDeletingGroup || deleteConfirmationText.trim().toLowerCase() !== selectedGroup.subject.trim().toLowerCase() ? 0.6 : 1
                  }}
                >
                  {isDeletingGroup ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
