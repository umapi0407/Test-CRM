import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  User,
  Plus,
  Send,
  Paperclip,
  Search,
  Check,
  X,
  MessageSquare,
  FileText,
  Image as ImageIcon,
  Download,
  Info,
  Shield,
  Trash2,
  LogOut,
  UserPlus,
  Smile,
  Maximize2,
  Eye,
  Phone,
  Video,
  RotateCcw,
  AlertTriangle,
  ArrowLeft
} from 'lucide-react';

const API_BASE = (import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const SERVER_BASE = API_BASE.replace(/\/api\/?$/, '');

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.ico', '.webp', '.pdf', '.docx', '.xlsx', '.csv', '.pptx'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const getFullFileUrl = (url?: string | null, token?: string | null, disposition?: 'inline' | 'download') => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  const full = `${SERVER_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
  const params: string[] = [];
  if (token) params.push(`token=${encodeURIComponent(token)}`);
  if (disposition === 'download') params.push(`disposition=download`);
  return params.length > 0 ? `${full}?${params.join('&')}` : full;
};

const isImageFile = (fileUrl?: string, type?: string, mimeType?: string) => {
  if (type === 'IMAGE') return true;
  if (mimeType?.startsWith('image/')) return true;
  if (!fileUrl) return false;
  const ext = fileUrl.split('?')[0].split('.').pop()?.toLowerCase();
  return ['jpg', 'jpeg', 'png', 'ico', 'webp', 'gif'].includes(ext || '');
};

const isPreviewableDoc = (fileUrl?: string, fileName?: string, mimeType?: string) => {
  if (mimeType === 'application/pdf' || mimeType?.startsWith('text/')) return true;
  const name = fileName || fileUrl || '';
  const ext = name.split('?')[0].split('.').pop()?.toLowerCase();
  return ['pdf', 'txt', 'csv', 'json'].includes(ext || '');
};

const formatTime = (dateStr?: string | Date) => {
  if (!dateStr) return '';
  try {
    return new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
};

const sortConversationsList = (list: any[]) => {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const timeA = new Date(a.lastMessageAt || a.lastMessage?.createdAt || a.updatedAt || a.createdAt || 0).getTime();
    const timeB = new Date(b.lastMessageAt || b.lastMessage?.createdAt || b.updatedAt || b.createdAt || 0).getTime();
    return timeB - timeA;
  });
};

interface TeamChatsPanelProps {
  token: string | null;
  currentUser: any;
  socket: any;
  showToastMsg: (message: string, type?: 'success' | 'error') => void;
  onStartCall?: (conversationId: string, type: 'audio' | 'video') => void;
  onJoinCall?: (callData: any) => void;
}

export const TeamChatsPanel: React.FC<TeamChatsPanelProps> = ({
  token,
  currentUser,
  socket,
  showToastMsg,
  onStartCall,
  onJoinCall
}) => {
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedConv, setSelectedConv] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [isLoadingConvs, setIsLoadingConvs] = useState(false);
  const [isLoadingMsgs, setIsLoadingMsgs] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'direct' | 'group'>('all');

  // Ongoing Active Call State per Conversation & Workspace
  const [activeGroupCall, setActiveGroupCall] = useState<any | null>(null);
  const [workspaceActiveCalls, setWorkspaceActiveCalls] = useState<Record<string, boolean>>({});

  // Input & Attachment
  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Modals & Drawers
  const [isNewChatModalOpen, setIsNewChatModalOpen] = useState(false);
  const [newChatTab, setNewChatTab] = useState<'direct' | 'group'>('direct');
  const [eligibleMembers, setEligibleMembers] = useState<any[]>([]);
  const [selectedTargetUserId, setSelectedTargetUserId] = useState<string>('');
  const [groupName, setGroupName] = useState('');
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const [isCreatingChat, setIsCreatingChat] = useState(false);

  // Chat Info Drawer & Image / Document Previews
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [addMemberIds, setAddMemberIds] = useState<string[]>([]);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [activePreviewDoc, setActivePreviewDoc] = useState<{ url: string; fileName: string; fileSize?: number; isPdf: boolean } | null>(null);
  const [activeUnreadDivider, setActiveUnreadDivider] = useState<{ count: number; firstMsgId: string | null }>({ count: 0, firstMsgId: null });
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  // Quick Action Context Menu
  const [teamChatContextMenu, setTeamChatContextMenu] = useState<{
    x: number;
    y: number;
    conversation: any;
  } | null>(null);

  // Confirmation Modal
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    confirmColor?: string;
    onConfirm: () => void;
  } | null>(null);

  // In-memory cache for conversation messages to prevent repeated reloading when switching chats
  const messagesCacheRef = useRef<Record<string, any[]>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentUserId = currentUser?._id;

  // Auto-scroll to bottom of messages
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Fetch Conversations (Only show skeleton loader on initial load)
  const fetchConversations = async (autoSelectId?: string, silent: boolean = false) => {
    if (!token) return;
    if (!silent && conversations.length === 0) {
      setIsLoadingConvs(true);
    }
    try {
      const res = await fetch(`${API_BASE}/team-chats/conversations`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const rawConvs = data.data || [];
        const updatedConvs = rawConvs.map((c: any) => {
          if (selectedConv && c._id === selectedConv._id) {
            return { ...c, unreadCount: 0 };
          }
          return c;
        });
        setConversations(sortConversationsList(updatedConvs));

        if (autoSelectId) {
          const match = rawConvs.find((c: any) => c._id === autoSelectId);
          if (match) setSelectedConv({ ...match, unreadCount: 0 });
        }
      }
    } catch (err) {
      console.error('Fetch conversations error:', err);
    } finally {
      setIsLoadingConvs(false);
    }
  };

  // Fetch Messages with Instant Cache-First strategy
  const fetchMessages = async (convId: string, initialUnread: number = 0, forceRefresh: boolean = false) => {
    if (!token || !convId) return;

    // Check if we already have messages in cache for INSTANT switching
    const cached = messagesCacheRef.current[convId];
    if (cached && !forceRefresh) {
      setMessages(cached);
      setIsLoadingMsgs(false);

      // Instantly reset unread count in sidebar list locally
      setConversations((prev: any[]) => prev.map(c => c._id === convId ? { ...c, unreadCount: 0 } : c));
      setSelectedConv((prev: any | null) => prev && prev._id === convId ? { ...prev, unreadCount: 0 } : prev);

      // Mark as read on backend silently
      fetch(`${API_BASE}/team-chats/conversations/${convId}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      }).catch(() => { });
      return;
    }

    if (!cached) {
      setIsLoadingMsgs(true);
    }

    try {
      const res = await fetch(`${API_BASE}/team-chats/conversations/${convId}/messages?limit=100`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const fetchedMsgs: any[] = data.data.messages || [];
        messagesCacheRef.current[convId] = fetchedMsgs;
        setMessages(fetchedMsgs);

        // Find first unread message for divider badge
        if (initialUnread > 0) {
          const otherMsgs = fetchedMsgs.filter(m => {
            const sId = typeof m.senderId === 'object' ? m.senderId?._id : m.senderId;
            return String(sId) !== String(currentUserId) && m.senderName !== 'System';
          });
          if (otherMsgs.length > 0) {
            const unreadSubset = otherMsgs.slice(-initialUnread);
            if (unreadSubset.length > 0) {
              setActiveUnreadDivider({ count: initialUnread, firstMsgId: String(unreadSubset[0]._id) });
            }
          }
        } else {
          setActiveUnreadDivider({ count: 0, firstMsgId: null });
        }

        // Instantly reset unread count in sidebar list locally
        setConversations((prev: any[]) => prev.map(c => c._id === convId ? { ...c, unreadCount: 0 } : c));
        setSelectedConv((prev: any | null) => prev && prev._id === convId ? { ...prev, unreadCount: 0 } : prev);

        // Mark as read on backend
        fetch(`${API_BASE}/team-chats/conversations/${convId}/read`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => { });
      } else {
        showToastMsg(data.error || 'Failed to load messages', 'error');
      }
    } catch (err) {
      console.error('Fetch messages error:', err);
    } finally {
      setIsLoadingMsgs(false);
    }
  };

  // Fetch Eligible Team Members for starting chat
  const fetchEligibleMembers = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/team-chats/eligible-members`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setEligibleMembers(data.data || []);
      }
    } catch (err) {
      console.error('Fetch eligible members error:', err);
    }
  };

  // Fetch Active Call for Selected Conversation
  const fetchActiveCallForSelectedConv = async (convId?: string) => {
    const targetId = convId || selectedConv?._id;
    if (!token || !targetId) {
      setActiveGroupCall(null);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/team-calls/conversation/${targetId}/active`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.activeCall) {
        setActiveGroupCall(data.activeCall);
      } else {
        setActiveGroupCall(null);
      }
    } catch (err) {
      console.warn('Fetch active call for conversation error:', err);
    }
  };

  // Fetch Active Calls across Workspace Conversations
  const fetchWorkspaceActiveCalls = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/team-calls/workspace/active`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.activeCalls)) {
        const activeMap: Record<string, boolean> = {};
        data.activeCalls.forEach((call: any) => {
          if (call.conversationId) activeMap[call.conversationId] = true;
        });
        setWorkspaceActiveCalls(activeMap);
      }
    } catch (err) {
      console.warn('Fetch workspace active calls error:', err);
    }
  };

  // Run on mount or when token changes; Socket team_call events drive real-time updates with 60s visibility-aware fallback sync
  useEffect(() => {
    fetchConversations();
    fetchEligibleMembers();
    fetchWorkspaceActiveCalls();

    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchWorkspaceActiveCalls();
      }
    }, 60000);

    return () => clearInterval(interval);
  }, [token]);

  // When selected conversation changes, load messages via cache or fetch
  useEffect(() => {
    if (selectedConv?._id) {
      fetchMessages(selectedConv._id, selectedConv.unreadCount || 0);
      fetchActiveCallForSelectedConv(selectedConv._id);
    } else {
      setMessages([]);
      setActiveUnreadDivider({ count: 0, firstMsgId: null });
      setActiveGroupCall(null);
    }
  }, [selectedConv?._id]);

  // Socket Realtime Listeners with Deduplication Check & Cache Sync
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (data: { conversationId: string; message: any }) => {
      // Sync into message cache
      const curCache = messagesCacheRef.current[data.conversationId] || [];
      if (!curCache.some(m => m._id === data.message._id)) {
        messagesCacheRef.current[data.conversationId] = [...curCache, data.message];
      }

      if (selectedConv && selectedConv._id === data.conversationId) {
        setMessages(prev => {
          if (prev.some(m => m._id === data.message._id)) return prev;
          return [...prev, data.message];
        });
        setConversations(prev => sortConversationsList(prev.map(c => c._id === data.conversationId ? { ...c, lastMessage: data.message, lastMessageAt: data.message.createdAt, unreadCount: 0 } : c)));
        // Mark as read
        fetch(`${API_BASE}/team-chats/conversations/${data.conversationId}/read`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => { });
      } else {
        setConversations(prev => sortConversationsList(prev.map(c => {
          if (c._id === data.conversationId) {
            return {
              ...c,
              lastMessage: data.message,
              lastMessageAt: data.message.createdAt,
              unreadCount: (c.unreadCount || 0) + 1
            };
          }
          return c;
        })));
      }
    };

    const handleConvCreated = () => {
      fetchConversations(undefined, true);
    };

    const handleCallStatusChanged = (data?: any) => {
      fetchWorkspaceActiveCalls();
      if (selectedConv) {
        fetchActiveCallForSelectedConv(selectedConv._id);
      }
      if (data && data.isCallEnded && data.conversationId) {
        setWorkspaceActiveCalls(prev => {
          const copy = { ...prev };
          delete copy[data.conversationId];
          return copy;
        });
        setActiveGroupCall((prev: any | null) => {
          if (prev && (prev.conversationId === data.conversationId || prev.callId === data.callId)) {
            return null;
          }
          return prev;
        });
      }
    };

    const handleConvCleared = (data: { conversationId: string }) => {
      messagesCacheRef.current[data.conversationId] = [];
      if (selectedConv && selectedConv._id === data.conversationId) {
        setMessages([]);
      }
      setConversations((prev: any[]) => prev.map(c => c._id === data.conversationId ? { ...c, lastMessage: null } : c));
    };

    const handleConvDeleted = (data: { conversationId: string }) => {
      delete messagesCacheRef.current[data.conversationId];
      if (selectedConv && selectedConv._id === data.conversationId) {
        setSelectedConv(null);
        setMessages([]);
        setIsInfoModalOpen(false);
      }
      setConversations(prev => prev.filter(c => c._id !== data.conversationId));
    };

    socket.on('team_message:new', handleNewMessage);
    socket.on('team_conversation:created', handleConvCreated);
    socket.on('team_conversation:cleared', handleConvCleared);
    socket.on('team_conversation:deleted', handleConvDeleted);
    socket.on('team_call:incoming', handleCallStatusChanged);
    socket.on('team_call:accepted', handleCallStatusChanged);
    socket.on('team_call:ended', handleCallStatusChanged);
    socket.on('team_call:rejected', handleCallStatusChanged);

    return () => {
      socket.off('team_message:new', handleNewMessage);
      socket.off('team_conversation:created', handleConvCreated);
      socket.off('team_conversation:cleared', handleConvCleared);
      socket.off('team_conversation:deleted', handleConvDeleted);
      socket.off('team_call:incoming', handleCallStatusChanged);
      socket.off('team_call:accepted', handleCallStatusChanged);
      socket.off('team_call:ended', handleCallStatusChanged);
      socket.off('team_call:rejected', handleCallStatusChanged);
    };
  }, [socket, selectedConv?._id, token]);

  // Global Click and Escape key listener for context menu & confirm dialog
  useEffect(() => {
    const handleGlobalClick = () => setTeamChatContextMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTeamChatContextMenu(null);
        setConfirmModal(null);
      }
    };
    window.addEventListener('click', handleGlobalClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleGlobalClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Handle Clear Chat Messages
  const handleClearChat = (conv: any) => {
    if (!conv || !token) return;
    setConfirmModal({
      isOpen: true,
      title: 'Clear Chat Messages',
      message: `Are you sure you want to clear all messages in "${conv.displayName || conv.name}"? This will remove the message history.`,
      confirmLabel: 'Clear Messages',
      confirmColor: '#eab308',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_BASE}/team-chats/conversations/${conv._id}/clear`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` }
          });
          const data = await res.json();
          if (res.ok && data.success) {
            if (selectedConv && selectedConv._id === conv._id) {
              setMessages([]);
            }
            setConversations(prev => prev.map(c => c._id === conv._id ? { ...c, lastMessage: null } : c));
            showToastMsg('Chat history cleared successfully', 'success');
          } else {
            showToastMsg(data.error || 'Failed to clear chat', 'error');
          }
        } catch (err: any) {
          showToastMsg(err.message || 'Error clearing chat', 'error');
        } finally {
          setConfirmModal(null);
        }
      }
    });
  };

  // Handle Delete Conversation
  const handleDeleteChat = (conv: any) => {
    if (!conv || !token) return;
    const isGroup = conv.type === 'group';
    const isAdmin = conv.myRole === 'admin' || conv.createdBy === currentUserId;

    setConfirmModal({
      isOpen: true,
      title: isGroup ? (isAdmin ? 'Delete Group' : 'Leave Group') : 'Delete Conversation',
      message: isGroup
        ? (isAdmin
          ? `Are you sure you want to permanently delete the group "${conv.name}"? All messages and media will be removed for everyone.`
          : `Are you sure you want to leave "${conv.name}"?`)
        : `Are you sure you want to delete the chat with "${conv.displayName || conv.name}"? All messages will be permanently deleted.`,
      confirmLabel: isGroup ? (isAdmin ? 'Delete Group' : 'Leave Group') : 'Delete Chat',
      confirmColor: '#ef4444',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_BASE}/team-chats/conversations/${conv._id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` }
          });
          const data = await res.json();
          if (res.ok && data.success) {
            if (selectedConv && selectedConv._id === conv._id) {
              setSelectedConv(null);
              setMessages([]);
              setIsInfoModalOpen(false);
            }
            setConversations(prev => prev.filter(c => c._id !== conv._id));
            showToastMsg(isGroup ? (isAdmin ? 'Group deleted successfully' : 'You left the group') : 'Conversation deleted successfully', 'success');
          } else {
            showToastMsg(data.error || 'Failed to delete conversation', 'error');
          }
        } catch (err: any) {
          showToastMsg(err.message || 'Error deleting conversation', 'error');
        } finally {
          setConfirmModal(null);
        }
      }
    });
  };

  // Handle Create Direct Chat with existence check & deduplication
  const handleCreateDirectChat = async (targetId?: string) => {
    const target = targetId || selectedTargetUserId;
    if (!target || !token) return;

    // 1. Check if conversation already exists in local loaded conversations list
    const existing = conversations.find(c =>
      c.type === 'direct' &&
      c.members?.some((m: any) => String(m._id || m.userId?._id || m.userId) === String(target))
    );

    if (existing) {
      setSelectedConv({ ...existing, unreadCount: 0 });
      setConversations(prev => prev.map(c => c._id === existing._id ? { ...c, unreadCount: 0 } : c));
      fetchMessages(existing._id, 0);
      setIsNewChatModalOpen(false);
      setSelectedTargetUserId('');
      showToastMsg(`Opened conversation with ${existing.displayName || 'team member'}`, 'success');
      return;
    }

    setIsCreatingChat(true);
    try {
      const res = await fetch(`${API_BASE}/team-chats/conversations/direct`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUserId: target })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsNewChatModalOpen(false);
        setSelectedTargetUserId('');
        await fetchConversations(data.data._id);
        showToastMsg(data.isExisting ? 'Existing chat opened' : 'Direct conversation ready', 'success');
      } else {
        showToastMsg(data.error || 'Failed to start direct chat', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error starting chat', 'error');
    } finally {
      setIsCreatingChat(false);
    }
  };

  // Handle Create Group Chat
  const handleCreateGroupChat = async () => {
    if (!groupName.trim() || selectedGroupMemberIds.length === 0 || !token) return;
    setIsCreatingChat(true);
    try {
      const res = await fetch(`${API_BASE}/team-chats/conversations/group`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: groupName.trim(),
          memberIds: selectedGroupMemberIds
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsNewChatModalOpen(false);
        setGroupName('');
        setSelectedGroupMemberIds([]);
        await fetchConversations(data.data._id);
        showToastMsg(`Group "${groupName}" created!`, 'success');
      } else {
        showToastMsg(data.error || 'Failed to create group', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error creating group', 'error');
    } finally {
      setIsCreatingChat(false);
    }
  };

  // Handle Send Message with Deduplication
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputMessage.trim() || !selectedConv || !token || isSending) return;

    const msgContent = inputMessage.trim();
    setInputMessage('');
    setIsSending(true);

    try {
      const res = await fetch(`${API_BASE}/team-chats/conversations/${selectedConv._id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          content: msgContent,
          type: 'TEXT'
        })
      });
      const msgData = await res.json();
      if (res.ok && msgData.success) {
        const curCache = messagesCacheRef.current[selectedConv._id] || [];
        if (!curCache.some(m => m._id === msgData.data._id)) {
          messagesCacheRef.current[selectedConv._id] = [...curCache, msgData.data];
        }
        setMessages(prev => {
          if (prev.some(m => m._id === msgData.data._id)) return prev;
          return [...prev, msgData.data];
        });
        setConversations(prev => sortConversationsList(prev.map(c => {
          if (c._id === selectedConv._id) {
            return {
              ...c,
              lastMessage: msgData.data,
              lastMessageAt: msgData.data.createdAt,
              unreadCount: 0
            };
          }
          return c;
        })));
      } else {
        showToastMsg(msgData.error || 'Failed to send message', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to send message', 'error');
    } finally {
      setIsSending(false);
    }
  };

  // Handle File Upload Attachment
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedConv || !token) return;

    // Validate Extension
    const fileExt = '.' + (file.name.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(fileExt)) {
      showToastMsg(`403 Forbidden: File extension "${fileExt}" is not allowed. Only .jpg, .jpeg, .png, .ico, .webp, .pdf, .docx, .xlsx, .csv, .pptx files are permitted.`, 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // Validate File Size (<= 5 MB)
    if (file.size > MAX_FILE_SIZE_BYTES) {
      showToastMsg(`403 Forbidden: File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 5 MB limit.`, 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingFile(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const uploadRes = await fetch(`${API_BASE}/team-chats/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok || !uploadData.success) {
        throw new Error(uploadData.error || `Upload failed (${uploadRes.status})`);
      }

      const { fileUrl, fileName, fileSize, mimeType } = uploadData.data;
      const isImg = isImageFile(fileUrl, undefined, mimeType || file.type);

      const msgRes = await fetch(`${API_BASE}/team-chats/conversations/${selectedConv._id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          content: isImg ? '' : `📎 Attachment: ${fileName}`,
          type: isImg ? 'IMAGE' : 'DOCUMENT',
          fileUrl,
          fileName,
          fileSize,
          mimeType
        })
      });

      const msgData = await msgRes.json();
      if (msgRes.ok && msgData.success) {
        const curCache = messagesCacheRef.current[selectedConv._id] || [];
        if (!curCache.some(m => m._id === msgData.data._id)) {
          messagesCacheRef.current[selectedConv._id] = [...curCache, msgData.data];
        }
        setMessages(prev => {
          if (prev.some(m => m._id === msgData.data._id)) return prev;
          return [...prev, msgData.data];
        });
        setConversations(prev => sortConversationsList(prev.map(c => {
          if (c._id === selectedConv._id) {
            return {
              ...c,
              lastMessage: msgData.data,
              lastMessageAt: msgData.data.createdAt,
              unreadCount: 0
            };
          }
          return c;
        })));
        showToastMsg('Attachment sent', 'success');
      } else {
        throw new Error(msgData.error || 'Failed to post attachment message');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to upload attachment', 'error');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Handle Add Members to Group
  const handleAddMembers = async () => {
    if (!selectedConv || addMemberIds.length === 0 || !token) return;
    try {
      const res = await fetch(`${API_BASE}/team-chats/conversations/${selectedConv._id}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ memberIds: addMemberIds })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsAddMemberModalOpen(false);
        setAddMemberIds([]);
        fetchConversations(selectedConv._id);
        showToastMsg('Members added to group', 'success');
      } else {
        showToastMsg(data.error || 'Failed to add members', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to add members', 'error');
    }
  };

  // Handle Remove Member or Leave Group
  const handleRemoveMember = async (targetUserId: string) => {
    if (!selectedConv || !token) return;
    try {
      const res = await fetch(`${API_BASE}/team-chats/conversations/${selectedConv._id}/members/${targetUserId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (targetUserId === currentUserId) {
          setSelectedConv(null);
          setIsInfoModalOpen(false);
          fetchConversations();
          showToastMsg('You left the group', 'success');
        } else {
          fetchConversations(selectedConv._id);
          showToastMsg('Member removed from group', 'success');
        }
      } else {
        showToastMsg(data.error || 'Failed to remove member', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error removing member', 'error');
    }
  };

  // Filtered Conversations List (Sorted by latest message timestamp descending)
  const filteredConversations = sortConversationsList(conversations).filter(c => {
    const matchesQuery = (c.displayName || c.name || '').toLowerCase().includes(searchQuery.toLowerCase());
    if (filterType === 'direct') return matchesQuery && c.type === 'direct';
    if (filterType === 'group') return matchesQuery && c.type === 'group';
    return matchesQuery;
  });

  // Format Date Group Label
  const formatDateGroupLabel = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = date.toDateString() === yesterday.toDateString();

    if (isToday) return 'Today';
    if (isYesterday) return 'Yesterday';
    return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  };

  // Group Messages By Date
  const groupedMessages: { [date: string]: any[] } = {};
  messages.forEach(m => {
    const dateKey = new Date(m.createdAt).toDateString();
    if (!groupedMessages[dateKey]) groupedMessages[dateKey] = [];
    groupedMessages[dateKey].push(m);
  });

  const QUICK_EMOJIS = ['👍', '❤️', '😊', '🔥', '✅', '🙌', '🎉', '🚀'];

  return (
    <div className="team-chats-layout" style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden', background: 'var(--bg-main, #f4eee7)' }}>
      {/* LEFT SIDEBAR: Team Conversations List */}
      <div className={`team-chats-sidebar ${selectedConv ? 'has-active-conv' : ''}`} style={{
        width: '340px',
        minWidth: '320px',
        borderRight: '1px solid var(--border-color, rgba(0,0,0,0.08))',
        background: 'rgba(255, 255, 255, 0.88)',
        backdropFilter: 'blur(20px)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%'
      }}>
        {/* Sidebar Header */}
        <div style={{ padding: '16px', borderBottom: '1px solid var(--border-color, rgba(0,0,0,0.08))' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-main, #1e293b)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={20} color="var(--accent-primary, #1e4d3b)" /> Team Chats
            </h2>
            <button
              onClick={() => {
                fetchEligibleMembers();
                setIsNewChatModalOpen(true);
              }}
              style={{
                background: 'var(--accent-primary, #1e4d3b)',
                color: 'white',
                border: 'none',
                borderRadius: '20px',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 8px rgba(30, 77, 59, 0.25)'
              }}
            >
              <Plus size={16} /> New Chat
            </button>
          </div>

          {/* Search Bar */}
          <div className="search-bar" style={{ width: '100%' }}>
            <Search size={16} color="#64748b" />
            <input
              type="text"
              placeholder="Search direct or group chats..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{ fontSize: '13px', borderRadius: '20px' }}
            />
          </div>

          {/* Filter Pills */}
          <div style={{ display: 'flex', gap: '6px', marginTop: '10px' }}>
            <button
              onClick={() => setFilterType('all')}
              style={{
                padding: '5px 12px',
                borderRadius: '16px',
                fontSize: '11px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: filterType === 'all' ? '#dfbe88' : 'rgba(0,0,0,0.05)',
                color: filterType === 'all' ? '#1e293b' : '#64748b'
              }}
            >
              All
            </button>
            <button
              onClick={() => setFilterType('direct')}
              style={{
                padding: '5px 12px',
                borderRadius: '16px',
                fontSize: '11px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: filterType === 'direct' ? '#dfbe88' : 'rgba(0,0,0,0.05)',
                color: filterType === 'direct' ? '#1e293b' : '#64748b'
              }}
            >
              Direct Messages
            </button>
            <button
              onClick={() => setFilterType('group')}
              style={{
                padding: '5px 12px',
                borderRadius: '16px',
                fontSize: '11px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: filterType === 'group' ? '#dfbe88' : 'rgba(0,0,0,0.05)',
                color: filterType === 'group' ? '#1e293b' : '#64748b'
              }}
            >
              Groups
            </button>
          </div>
        </div>

        {/* Conversations Scroll List */}
        <div style={{ flexGrow: 1, overflowY: 'auto' }}>
          {isLoadingConvs ? (
            <div style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '13px' }}>
              Loading team chats...
            </div>
          ) : filteredConversations.length === 0 ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: '#9ca3af', fontSize: '13px' }}>
              <MessageSquare size={36} style={{ opacity: 0.3, marginBottom: '8px' }} />
              <p>No team chats found.</p>
              <button
                onClick={() => {
                  fetchEligibleMembers();
                  setIsNewChatModalOpen(true);
                }}
                style={{
                  marginTop: '8px',
                  background: 'transparent',
                  border: '1px dashed rgba(168, 85, 247, 0.4)',
                  color: '#c084fc',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  cursor: 'pointer',
                  fontWeight: 500
                }}
              >
                + Start a Direct Message or Group
              </button>
            </div>
          ) : (
            filteredConversations.map(c => {
              const isSelected = selectedConv?._id === c._id;
              const isGroup = c.type === 'group';

              return (
                <div
                  key={c._id}
                  onClick={() => {
                    setSelectedConv({ ...c, unreadCount: 0 });
                    setConversations(prev => prev.map(convItem => convItem._id === c._id ? { ...convItem, unreadCount: 0 } : convItem));
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedConv({ ...c, unreadCount: 0 });
                    setConversations(prev => prev.map(convItem => convItem._id === c._id ? { ...convItem, unreadCount: 0 } : convItem));
                    setTeamChatContextMenu({
                      x: Math.min(e.clientX, window.innerWidth - 220),
                      y: Math.min(e.clientY, window.innerHeight - 240),
                      conversation: c
                    });
                  }}
                  onDoubleClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedConv({ ...c, unreadCount: 0 });
                    setConversations(prev => prev.map(convItem => convItem._id === c._id ? { ...convItem, unreadCount: 0 } : convItem));
                    setTeamChatContextMenu({
                      x: Math.min(e.clientX, window.innerWidth - 220),
                      y: Math.min(e.clientY, window.innerHeight - 240),
                      conversation: c
                    });
                  }}
                  style={{
                    padding: '12px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    cursor: 'pointer',
                    borderBottom: '1px solid rgba(0,0,0,0.04)',
                    background: isSelected ? '#d6f0dd' : 'transparent',
                    borderLeft: isSelected ? '3px solid #1e4d3b' : '3px solid transparent',
                    borderRadius: '12px',
                    margin: '2px 6px',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {/* Avatar Icon */}
                  <div style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    background: isGroup
                      ? 'linear-gradient(135deg, #1e4d3b, #2d6a4f)'
                      : 'linear-gradient(135deg, #3b82f6, #10b981)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    lineHeight: '1',
                    fontWeight: 700,
                    color: 'white',
                    fontSize: '16px',
                    flexShrink: 0,
                    boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                  }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', lineHeight: '1', textAlign: 'center' }}>
                      {isGroup ? <Users size={20} /> : (c.displayName?.[0]?.toUpperCase() || 'U')}
                    </span>
                  </div>

                  {/* Conv Details */}
                  <div style={{ flexGrow: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 600, color: '#1e293b', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {c.displayName || c.name}
                      </span>
                      {c.lastMessageAt && (
                        <span style={{ fontSize: '11px', color: '#6b7280', flexShrink: 0 }}>
                          {new Date(c.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                      <span style={{
                        fontSize: '12px',
                        color: c.unreadCount > 0 ? '#e2e8f0' : '#9ca3af',
                        fontWeight: c.unreadCount > 0 ? 600 : 400,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}>
                        {c.lastMessage
                          ? `${c.lastMessage.senderId === currentUserId ? 'You: ' : (isGroup ? `${c.lastMessage.senderName}: ` : '')}${c.lastMessage.content || (c.lastMessage.fileUrl ? (isImageFile(c.lastMessage.fileUrl, c.lastMessage.type, c.lastMessage.mimeType) ? '📷 Image' : '📎 Attachment') : '')}`
                          : (isGroup ? `${c.members?.length || 0} members` : 'Direct Chat')}
                      </span>

                      {workspaceActiveCalls[c._id] ? (
                        <span style={{
                          fontSize: '10px',
                          color: '#10b981',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          background: 'rgba(16, 185, 129, 0.15)',
                          padding: '2px 7px',
                          borderRadius: '8px',
                          border: '1px solid rgba(16, 185, 129, 0.3)',
                          marginLeft: '6px',
                          flexShrink: 0
                        }}>
                          <span style={{
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            background: '#10b981',
                            boxShadow: '0 0 6px #10b981'
                          }} />
                          Call Active
                        </span>
                      ) : c.unreadCount > 0 ? (
                        <span style={{
                          background: 'var(--accent-primary, #a855f7)',
                          color: 'white',
                          borderRadius: '10px',
                          padding: '2px 7px',
                          fontSize: '10px',
                          fontWeight: 700,
                          marginLeft: '6px',
                          boxShadow: '0 0 6px rgba(168, 85, 247, 0.6)'
                        }}>
                          {c.unreadCount}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT CHAT MAIN AREA */}
      <div className={`team-chats-main ${!selectedConv ? 'no-active-conv' : ''}`} style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--chat-wall-bg, #efe8dd)' }}>
        {selectedConv ? (
          <>
            {/* Active Conversation Top Bar */}
            <div style={{
              padding: '12px 20px',
              borderBottom: '1px solid var(--border-color, rgba(0,0,0,0.08))',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'rgba(255, 255, 255, 0.92)',
              backdropFilter: 'blur(16px)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  className="team-chat-back-btn"
                  onClick={() => setSelectedConv(null)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '4px',
                    marginRight: '2px',
                    color: '#1e293b',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                  title="Back to chat list"
                >
                  <ArrowLeft size={20} />
                </button>

                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  background: selectedConv.type === 'group'
                    ? 'linear-gradient(135deg, #1e4d3b, #2d6a4f)'
                    : 'linear-gradient(135deg, #3b82f6, #10b981)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  lineHeight: '1',
                  fontWeight: 700,
                  color: 'white',
                  fontSize: '16px',
                  flexShrink: 0
                }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', lineHeight: '1', textAlign: 'center' }}>
                    {selectedConv.type === 'group' ? <Users size={18} /> : (selectedConv.displayName?.[0]?.toUpperCase() || 'U')}
                  </span>
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>
                    {selectedConv.displayName || selectedConv.name}
                  </h3>
                  <span className="team-chat-subtitle" style={{ fontSize: '12px', color: '#64748b' }}>
                    {selectedConv.type === 'group'
                      ? `${selectedConv.members?.length || 0} members`
                      : 'Internal 1-to-1 Direct Message'}
                  </span>
                </div>
              </div>

              {/* Call & Group Action Details Triggers */}
              <div className="team-chat-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {activeGroupCall ? (
                  <button
                    onClick={() => onJoinCall && onJoinCall(activeGroupCall)}
                    style={{
                      background: 'linear-gradient(135deg, #10b981, #059669)',
                      border: 'none',
                      color: '#ffffff',
                      padding: '7px 16px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontWeight: 700,
                      boxShadow: '0 4px 14px rgba(16, 185, 129, 0.45)'
                    }}
                    title="Join Ongoing Team Call"
                  >
                    <Phone size={14} /> <span>Join Call</span>
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => onStartCall && onStartCall(selectedConv._id, 'audio')}
                      style={{
                        background: 'rgba(16, 185, 129, 0.15)',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        color: '#10b981',
                        padding: '6px 12px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontWeight: 600
                      }}
                      title="Start Audio Call"
                    >
                      <Phone size={14} /> <span>Audio Call</span>
                    </button>

                    <button
                      onClick={() => onStartCall && onStartCall(selectedConv._id, 'video')}
                      style={{
                        background: 'rgba(59, 130, 246, 0.15)',
                        border: '1px solid rgba(59, 130, 246, 0.3)',
                        color: '#3b82f6',
                        padding: '6px 12px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontWeight: 600
                      }}
                      title="Start Video Call"
                    >
                      <Video size={14} /> <span>Video Call</span>
                    </button>
                  </>
                )}

                <button
                  onClick={() => setIsInfoModalOpen(!isInfoModalOpen)}
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#9ca3af',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                  title={selectedConv.type === 'group' ? 'Group Info & Members' : 'Chat Info & Options'}
                >
                  <Info size={14} /> <span>{selectedConv.type === 'group' ? 'Group Info' : 'Chat Info'}</span>
                </button>
              </div>
            </div>

            {/* ONGOING CALL BANNER */}
            {activeGroupCall && (
              <div style={{
                background: 'linear-gradient(90deg, rgba(16, 185, 129, 0.25), rgba(59, 130, 246, 0.25))',
                borderBottom: '1px solid rgba(16, 185, 129, 0.35)',
                padding: '10px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexShrink: 0
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '50%',
                    background: '#10b981',
                    boxShadow: '0 0 10px #10b981'
                  }} />
                  <div>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff' }}>
                      Ongoing {activeGroupCall.type === 'video' ? 'Video' : 'Audio'} Call in Progress
                    </span>
                    <span style={{ fontSize: '11px', color: '#cbd5e1', marginLeft: '8px' }}>
                      ({activeGroupCall.activeParticipantsCount || 1} member{(activeGroupCall.activeParticipantsCount || 1) > 1 ? 's' : ''} in call)
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => onJoinCall && onJoinCall(activeGroupCall)}
                  style={{
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '6px 16px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 4px 12px rgba(16, 185, 129, 0.4)'
                  }}
                >
                  <Phone size={14} /> Join Call
                </button>
              </div>
            )}

            {/* Messages Scroll Container */}
            <div style={{
              flexGrow: 1,
              padding: '20px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}>
              {isLoadingMsgs ? (
                <div style={{ textAlign: 'center', padding: '24px', color: '#9ca3af', fontSize: '13px' }}>
                  Loading message history...
                </div>
              ) : messages.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#9ca3af', fontSize: '13px' }}>
                  <Shield size={36} color="var(--accent-primary, #a855f7)" style={{ opacity: 0.5, marginBottom: '8px' }} />
                  <p style={{ fontWeight: 600, color: 'white' }}>Private Team Conversation</p>
                  <p style={{ maxWidth: '360px', margin: '4px auto', fontSize: '12px' }}>
                    Messages in this chat are securely restricted to authorized members only.
                  </p>
                </div>
              ) : (
                Object.keys(groupedMessages).map(dateKey => (
                  <React.Fragment key={dateKey}>
                    {/* Date Divider Badge */}
                    <div style={{ display: 'flex', justifyContent: 'center', margin: '8px 0' }}>
                      <span style={{
                        background: 'rgba(255,255,255,0.08)',
                        color: '#9ca3af',
                        fontSize: '11px',
                        padding: '3px 12px',
                        borderRadius: '12px',
                        fontWeight: 600,
                        border: '1px solid rgba(255,255,255,0.05)'
                      }}>
                        {formatDateGroupLabel(groupedMessages[dateKey][0].createdAt)}
                      </span>
                    </div>

                    {groupedMessages[dateKey].map((m, idx) => {
                      const isSystem = m.senderName === 'System';
                      const senderIdStr = typeof m.senderId === 'object' ? m.senderId?._id : m.senderId;
                      const isMine = String(senderIdStr) === String(currentUserId);
                      const isGroup = selectedConv.type === 'group';
                      const senderDisplayName = typeof m.senderId === 'object' ? m.senderId?.name : m.senderName;
                      const isFirstUnread = activeUnreadDivider.firstMsgId && String(m._id) === String(activeUnreadDivider.firstMsgId);

                      if (isSystem) {
                        return (
                          <div key={m._id || idx} style={{ display: 'flex', justifyContent: 'center', margin: '8px 0', width: '100%' }}>
                            <span style={{
                              background: 'rgba(168, 85, 247, 0.15)',
                              color: '#c084fc',
                              fontSize: '11px',
                              padding: '4px 12px',
                              borderRadius: '12px',
                              fontWeight: 500,
                              border: '1px solid rgba(168, 85, 247, 0.2)'
                            }}>
                              {m.content}
                            </span>
                          </div>
                        );
                      }

                      return (
                        <React.Fragment key={m._id || idx}>
                          {/* UNREAD MESSAGES DIVIDER BAR */}
                          {isFirstUnread && (
                            <div style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              margin: '16px 0',
                              gap: '12px',
                              width: '100%'
                            }}>
                              <div style={{ flexGrow: 1, height: '1px', background: 'linear-gradient(90deg, transparent, rgba(168, 85, 247, 0.5))' }} />
                              <span style={{
                                background: 'rgba(168, 85, 247, 0.2)',
                                border: '1px solid rgba(168, 85, 247, 0.4)',
                                color: '#d8b4fe',
                                fontSize: '11px',
                                padding: '4px 14px',
                                borderRadius: '12px',
                                fontWeight: 700,
                                letterSpacing: '0.5px',
                                boxShadow: '0 2px 10px rgba(168, 85, 247, 0.3)'
                              }}>
                                {activeUnreadDivider.count} UNREAD MESSAGE{activeUnreadDivider.count > 1 ? 'S' : ''}
                              </span>
                              <div style={{ flexGrow: 1, height: '1px', background: 'linear-gradient(90deg, rgba(168, 85, 247, 0.5), transparent)' }} />
                            </div>
                          )}

                          <div
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: isMine ? 'flex-end' : 'flex-start'
                            }}
                          >
                            {/* Sender Name in Group Chat */}
                            {!isMine && isGroup && (
                              <span style={{ fontSize: '11px', color: '#1e4d3b', marginBottom: '3px', marginLeft: '4px', fontWeight: 600 }}>
                                {senderDisplayName || 'Team Member'}
                              </span>
                            )}

                            {/* Message Bubble */}
                            <div style={{
                              maxWidth: '65%',
                              padding: '10px 14px',
                              borderRadius: isMine ? '16px 16px 2px 16px' : '16px 16px 16px 2px',
                              background: isMine
                                ? '#c7ebd1'
                                : '#ffffff',
                              border: isMine ? '1px solid rgba(16, 185, 129, 0.2)' : '1px solid rgba(0, 0, 0, 0.08)',
                              color: isMine ? '#042118' : '#1e293b',
                              fontSize: '13px',
                              boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                              position: 'relative'
                            }}>
                              {/* Image Attachment */}
                              {m.fileUrl && isImageFile(m.fileUrl, m.type, m.mimeType) && (
                                <div
                                  style={{ marginBottom: '8px', cursor: 'pointer', position: 'relative' }}
                                  onClick={() => setPreviewImageUrl(getFullFileUrl(m.fileUrl, token, 'inline'))}
                                >
                                  <img
                                    src={getFullFileUrl(m.fileUrl, token, 'inline')}
                                    alt={m.fileName || 'Attachment'}
                                    style={{ maxWidth: '100%', maxHeight: '240px', borderRadius: '8px', objectFit: 'cover', display: 'block' }}
                                  />
                                  <div style={{
                                    position: 'absolute',
                                    top: '8px',
                                    right: '8px',
                                    background: 'rgba(0,0,0,0.6)',
                                    padding: '4px',
                                    borderRadius: '4px',
                                    color: 'white',
                                    display: 'flex'
                                  }}>
                                    <Maximize2 size={12} />
                                  </div>
                                </div>
                              )}

                              {/* File Attachment Card */}
                              {m.fileUrl && !isImageFile(m.fileUrl, m.type, m.mimeType) && (
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '10px',
                                    padding: '8px 12px',
                                    background: 'rgba(0,0,0,0.25)',
                                    borderRadius: '8px',
                                    marginBottom: '6px',
                                    cursor: isPreviewableDoc(m.fileUrl, m.fileName, m.mimeType) ? 'pointer' : 'default'
                                  }}
                                  onClick={() => {
                                    if (isPreviewableDoc(m.fileUrl, m.fileName, m.mimeType)) {
                                      setActivePreviewDoc({
                                        url: getFullFileUrl(m.fileUrl, token, 'inline'),
                                        fileName: m.fileName || 'Document',
                                        fileSize: m.fileSize,
                                        isPdf: m.fileName?.toLowerCase().endsWith('.pdf') || m.mimeType === 'application/pdf'
                                      });
                                    }
                                  }}
                                >
                                  <FileText size={20} color="#c084fc" />
                                  <div style={{ flexGrow: 1, minWidth: 0 }}>
                                    <div style={{ fontSize: '12px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {m.fileName || 'Document'}
                                    </div>
                                    {m.fileSize > 0 && (
                                      <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.7)' }}>
                                        {(m.fileSize / (1024 * 1024)).toFixed(2)} MB
                                      </div>
                                    )}
                                  </div>

                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    {/* For Previewable docs (PDF): Only show Eye Preview button on outside card */}
                                    {isPreviewableDoc(m.fileUrl, m.fileName, m.mimeType) ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActivePreviewDoc({
                                            url: getFullFileUrl(m.fileUrl, token, 'inline'),
                                            fileName: m.fileName || 'Document',
                                            fileSize: m.fileSize,
                                            isPdf: m.fileName?.toLowerCase().endsWith('.pdf') || m.mimeType === 'application/pdf'
                                          });
                                        }}
                                        title="Preview Document"
                                        style={{
                                          background: 'rgba(255, 255, 255, 0.15)',
                                          border: 'none',
                                          borderRadius: '4px',
                                          color: 'white',
                                          padding: '5px 7px',
                                          cursor: 'pointer',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center'
                                        }}
                                      >
                                        <Eye size={14} />
                                      </button>
                                    ) : (
                                      /* For non-previewable files (docx, xlsx, pptx): Show Download button on outside card */
                                      <a
                                        href={getFullFileUrl(m.fileUrl, token, 'download')}
                                        download={m.fileName || 'attachment'}
                                        target="_blank"
                                        rel="noreferrer"
                                        title="Download File"
                                        onClick={(e) => e.stopPropagation()}
                                        style={{
                                          background: 'rgba(255, 255, 255, 0.15)',
                                          borderRadius: '4px',
                                          color: 'white',
                                          padding: '5px 7px',
                                          cursor: 'pointer',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          textDecoration: 'none'
                                        }}
                                      >
                                        <Download size={14} />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Text Content */}
                              {m.content && <div style={{ wordBreak: 'break-word', lineHeight: '1.4' }}>{m.content}</div>}

                              {/* Timestamp */}
                              <div style={{
                                fontSize: '10px',
                                color: isMine ? '#0e4a36' : '#64748b',
                                textAlign: 'right',
                                marginTop: '4px'
                              }}>
                                {formatTime(m.createdAt)}
                              </div>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </React.Fragment>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Emoji Bar Toggle */}
            {showEmojiPicker && (
              <div style={{
                padding: '8px 16px',
                background: 'rgba(255, 255, 255, 0.92)',
                borderTop: '1px solid rgba(0,0,0,0.06)',
                display: 'flex',
                gap: '12px',
                alignItems: 'center'
              }}>
                {QUICK_EMOJIS.map(emoji => (
                  <button
                    key={emoji}
                    onClick={() => {
                      setInputMessage(prev => prev + emoji);
                      setShowEmojiPicker(false);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '18px',
                      cursor: 'pointer',
                      padding: '4px',
                      borderRadius: '4px'
                    }}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {/* Input Form Bar */}
            <form
              onSubmit={handleSendMessage}
              style={{
                padding: '14px 20px',
                borderTop: '1px solid var(--border-color, rgba(0,0,0,0.08))',
                background: 'rgba(255, 255, 255, 0.92)',
                backdropFilter: 'blur(16px)',
                display: 'flex',
                alignItems: 'center',
                gap: '12px'
              }}
            >
              {/* Hidden Attachment File Input */}
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: 'none' }}
                onChange={handleFileUpload}
                accept=".jpg,.jpeg,.png,.ico,.webp,.pdf,.docx,.xlsx,.csv,.pptx"
              />

              <button
                type="button"
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                title="Quick Emojis"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: showEmojiPicker ? '#1e4d3b' : '#64748b',
                  cursor: 'pointer',
                  padding: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Smile size={20} />
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingFile}
                title="Attach Document / Image"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: uploadingFile ? '#1e4d3b' : '#64748b',
                  cursor: 'pointer',
                  padding: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Paperclip size={20} />
              </button>

              <input
                type="text"
                placeholder={uploadingFile ? 'Uploading file attachment...' : 'Type a message...'}
                value={inputMessage}
                onChange={e => setInputMessage(e.target.value)}
                disabled={uploadingFile}
                style={{
                  flexGrow: 1,
                  background: '#ffffff',
                  border: '1px solid rgba(0, 0, 0, 0.1)',
                  borderRadius: '24px',
                  padding: '10px 18px',
                  color: '#1e293b',
                  fontSize: '14px',
                  outline: 'none',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
                }}
              />

              <button
                type="submit"
                disabled={!inputMessage.trim() || isSending || uploadingFile}
                style={{
                  background: '#1e4d3b',
                  color: 'white',
                  border: 'none',
                  borderRadius: '50%',
                  width: '40px',
                  height: '40px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: inputMessage.trim() ? 'pointer' : 'not-allowed',
                  opacity: inputMessage.trim() ? 1 : 0.6,
                  boxShadow: '0 2px 8px rgba(30, 77, 59, 0.3)'
                }}
              >
                <Send size={18} />
              </button>
            </form>
          </>
        ) : (
          <div style={{
            flexGrow: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#9ca3af',
            padding: '40px',
            textAlign: 'center'
          }}>
            <div style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: 'rgba(168, 85, 247, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '16px',
              color: 'var(--accent-primary, #a855f7)',
              boxShadow: '0 0 20px rgba(168, 85, 247, 0.2)'
            }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', lineHeight: '1' }}>
                <Users size={32} />
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: '18px', color: '#0f172a', fontWeight: 700 }}>Internal Team Chats</h3>
            <p style={{ maxWidth: '360px', marginTop: '8px', fontSize: '13px', lineHeight: '1.5', color: '#475569' }}>
              Select a direct chat or group from the left sidebar, or start a new private conversation with your team members.
            </p>
            <button
              onClick={() => {
                fetchEligibleMembers();
                setIsNewChatModalOpen(true);
              }}
              style={{
                marginTop: '16px',
                background: 'linear-gradient(135deg, #8b5cf6, #a855f7)',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                padding: '8px 16px',
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 8px rgba(168, 85, 247, 0.4)'
              }}
            >
              <Plus size={16} /> Start New Chat
            </button>
          </div>
        )}
      </div>

      {/* NEW CHAT MODAL (Direct 1-to-1 or Create Group) */}
      {isNewChatModalOpen && (
        <div className="modal-overlay" style={{ zIndex: 1100, backdropFilter: 'blur(6px)', background: 'rgba(15, 23, 42, 0.6)' }}>
          <div className="glass-panel modal-content" style={{ maxWidth: '480px', width: '100%', padding: '24px', background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 20px 40px rgba(0,0,0,0.18)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', color: '#0f172a', fontWeight: 700 }}>New Team Chat</h3>
              <button
                onClick={() => setIsNewChatModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Tabs */}
            <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', marginBottom: '16px' }}>
              <button
                onClick={() => setNewChatTab('direct')}
                style={{
                  flex: 1,
                  padding: '10px',
                  background: 'none',
                  border: 'none',
                  borderBottom: newChatTab === 'direct' ? '2px solid #8b5cf6' : '2px solid transparent',
                  color: newChatTab === 'direct' ? '#7c3aed' : '#64748b',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <User size={16} /> Direct Message
              </button>
              <button
                onClick={() => setNewChatTab('group')}
                style={{
                  flex: 1,
                  padding: '10px',
                  background: 'none',
                  border: 'none',
                  borderBottom: newChatTab === 'group' ? '2px solid #8b5cf6' : '2px solid transparent',
                  color: newChatTab === 'group' ? '#7c3aed' : '#64748b',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <Users size={16} /> Create Group
              </button>
            </div>

            {/* TAB 1: Direct Message */}
            {newChatTab === 'direct' && (
              <div>
                <p style={{ fontSize: '12px', color: '#475569', marginBottom: '12px', fontWeight: 500 }}>
                  Select a team member (or double-click) to start a private 1-to-1 chat:
                </p>
                <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {eligibleMembers.length === 0 ? (
                    <div style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                      No other active team members found in workspace.
                    </div>
                  ) : (
                    eligibleMembers.map(m => (
                      <div
                        key={m._id}
                        onClick={() => setSelectedTargetUserId(m._id)}
                        onDoubleClick={() => handleCreateDirectChat(m._id)}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '8px',
                          border: selectedTargetUserId === m._id ? '2px solid #8b5cf6' : '1px solid #e2e8f0',
                          background: selectedTargetUserId === m._id ? '#f3e8ff' : '#f8fafc',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{
                            width: '34px',
                            height: '34px',
                            borderRadius: '50%',
                            background: '#3b82f6',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            textAlign: 'center',
                            color: 'white',
                            fontWeight: 700,
                            fontSize: '14px',
                            lineHeight: '1',
                            flexShrink: 0
                          }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', lineHeight: '1', textAlign: 'center' }}>
                              {m.name[0]?.toUpperCase()}
                            </span>
                          </div>
                          <div>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{m.name}</div>
                            <div style={{ fontSize: '11px', color: '#475569' }}>{m.role === 'user' ? 'Owner / Team Leader' : 'Agent'} ({m.email})</div>
                          </div>
                        </div>
                        {selectedTargetUserId === m._id && <Check size={16} color="#7c3aed" />}
                      </div>
                    ))
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
                  <button
                    className="btn btn-secondary"
                    onClick={() => setIsNewChatModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={!selectedTargetUserId || isCreatingChat}
                    onClick={() => handleCreateDirectChat()}
                  >
                    {isCreatingChat ? 'Starting...' : 'Start Private Chat'}
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: Create Group */}
            {newChatTab === 'group' && (
              <div>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ fontSize: '12px', color: '#334155', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                    Group Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Sales Discussion"
                    value={groupName}
                    onChange={e => setGroupName(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      color: '#0f172a',
                      fontSize: '13px',
                      fontWeight: 500
                    }}
                  />
                </div>

                <label style={{ fontSize: '12px', color: '#334155', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Select Group Members ({selectedGroupMemberIds.length} selected)
                </label>
                <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {eligibleMembers.length === 0 ? (
                    <div style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                      No other team members available.
                    </div>
                  ) : (
                    eligibleMembers.map(m => {
                      const isChecked = selectedGroupMemberIds.includes(m._id);
                      return (
                        <div
                          key={m._id}
                          onClick={() => {
                            if (isChecked) {
                              setSelectedGroupMemberIds(prev => prev.filter(id => id !== m._id));
                            } else {
                              setSelectedGroupMemberIds(prev => [...prev, m._id]);
                            }
                          }}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '6px',
                            border: isChecked ? '1px solid #8b5cf6' : '1px solid #e2e8f0',
                            background: isChecked ? '#f3e8ff' : '#f8fafc',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            cursor: 'pointer'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              readOnly
                              style={{ accentColor: '#8b5cf6' }}
                            />
                            <span style={{ fontSize: '13px', color: '#0f172a', fontWeight: 600 }}>{m.name}</span>
                            <span style={{ fontSize: '11px', color: '#475569' }}>({m.role})</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
                  <button
                    className="btn btn-secondary"
                    onClick={() => setIsNewChatModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={!groupName.trim() || selectedGroupMemberIds.length === 0 || isCreatingChat}
                    onClick={handleCreateGroupChat}
                  >
                    {isCreatingChat ? 'Creating Group...' : 'Create Group'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONVERSATION INFO MODAL (Direct or Group) */}
      {isInfoModalOpen && selectedConv && (
        <div className="modal-overlay" style={{ zIndex: 1100, backdropFilter: 'blur(6px)', background: 'rgba(15, 23, 42, 0.6)' }}>
          <div className="glass-panel modal-content animate-scale-up" style={{ maxWidth: '440px', width: '100%', padding: '24px', background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 20px 40px rgba(0,0,0,0.18)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', color: '#0f172a', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                {selectedConv.type === 'group' ? <Users size={18} color="#8b5cf6" /> : <User size={18} color="#3b82f6" />}
                {selectedConv.displayName || selectedConv.name}
              </h3>
              <button
                onClick={() => setIsInfoModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Conversation Summary Header Card */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              padding: '12px 16px',
              background: '#f8fafc',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              marginBottom: '16px'
            }}>
              <div style={{
                width: '46px',
                height: '46px',
                borderRadius: '50%',
                background: selectedConv.type === 'group'
                  ? 'linear-gradient(135deg, #6366f1, #a855f7)'
                  : 'linear-gradient(135deg, #3b82f6, #06b6d4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                color: 'white',
                fontWeight: 700,
                fontSize: '18px',
                flexShrink: 0
              }}>
                {selectedConv.type === 'group' ? <Users size={22} /> : (selectedConv.displayName?.[0]?.toUpperCase() || 'U')}
              </div>
              <div style={{ minWidth: 0, flexGrow: 1 }}>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {selectedConv.displayName || selectedConv.name}
                </div>
                <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px', fontWeight: 500 }}>
                  {selectedConv.type === 'group'
                    ? `Group Chat • ${selectedConv.members?.length || 0} participants`
                    : '1-to-1 Direct Team Chat'}
                </div>
              </div>
            </div>

            {/* IF GROUP: Show members list */}
            {selectedConv.type === 'group' && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                    Group Members ({selectedConv.members?.length || 0})
                  </span>
                  {selectedConv.myRole === 'admin' && (
                    <button
                      onClick={() => {
                        fetchEligibleMembers();
                        setIsAddMemberModalOpen(true);
                      }}
                      style={{
                        background: '#f3e8ff',
                        color: '#7c3aed',
                        border: '1px solid #ddd6fe',
                        padding: '4px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <UserPlus size={12} /> Add Member
                    </button>
                  )}
                </div>

                <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {selectedConv.members?.map((m: any) => (
                    <div
                      key={m._id}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '6px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '50%',
                          background: '#6366f1',
                          color: 'white',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          fontWeight: 700,
                          lineHeight: '1',
                          flexShrink: 0
                        }}>
                          {m.name?.[0]?.toUpperCase() || 'U'}
                        </div>
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 600, color: '#0f172a' }}>
                            {m.name} {m._id === currentUserId && '(You)'}
                          </div>
                          <div style={{ fontSize: '10px', color: '#475569' }}>{m.memberRole === 'admin' ? 'Group Admin' : 'Member'}</div>
                        </div>
                      </div>

                      {(selectedConv.myRole === 'admin' || m._id === currentUserId) && (
                        <button
                          onClick={() => handleRemoveMember(m._id)}
                          title={m._id === currentUserId ? 'Leave Group' : 'Remove Member'}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#ef4444',
                            cursor: 'pointer',
                            padding: '4px'
                          }}
                        >
                          {m._id === currentUserId ? <LogOut size={14} /> : <Trash2 size={14} />}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* IF DIRECT CHAT: Show participant details */}
            {selectedConv.type === 'direct' && (
              <div style={{
                marginBottom: '16px',
                padding: '12px',
                borderRadius: '8px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0'
              }}>
                <div style={{ fontSize: '12px', color: '#475569', marginBottom: '6px', fontWeight: 600 }}>Participant Details:</div>
                {selectedConv.members?.filter((m: any) => String(m._id) !== String(currentUserId)).map((m: any) => (
                  <div key={m._id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{m.name}</div>
                    <div style={{ fontSize: '12px', color: '#334155' }}>Role: <span style={{ color: '#059669', fontWeight: 600, textTransform: 'capitalize' }}>{m.role === 'user' ? 'Owner / Admin' : 'Agent'}</span></div>
                    {m.email && <div style={{ fontSize: '12px', color: '#334155' }}>Email: <span style={{ color: '#0f172a', fontWeight: 500 }}>{m.email}</span></div>}
                  </div>
                ))}
              </div>
            )}

            {/* CHAT ACTIONS / DANGER ACTIONS */}
            <div style={{
              marginTop: '16px',
              paddingTop: '14px',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Chat Management
              </div>

              {/* Clear Messages Action */}
              <button
                type="button"
                onClick={() => {
                  setIsInfoModalOpen(false);
                  handleClearChat(selectedConv);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  width: '100%',
                  padding: '9px 12px',
                  background: '#fefce8',
                  border: '1px solid #fef08a',
                  borderRadius: '8px',
                  color: '#b45309',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.15s ease'
                }}
              >
                <RotateCcw size={16} />
                <span>Clear All Messages in Chat</span>
              </button>

              {/* Delete / Leave Chat Action */}
              <button
                type="button"
                onClick={() => {
                  setIsInfoModalOpen(false);
                  handleDeleteChat(selectedConv);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  width: '100%',
                  padding: '9px 12px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: '8px',
                  color: '#dc2626',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.15s ease'
                }}
              >
                <Trash2 size={16} />
                <span>
                  {selectedConv.type === 'group'
                    ? (selectedConv.myRole === 'admin' || selectedConv.createdBy === currentUserId ? 'Delete Group for Everyone' : 'Leave Group')
                    : 'Delete Entire Conversation'}
                </span>
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
              <button
                className="btn btn-secondary"
                onClick={() => setIsInfoModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD MEMBER MODAL */}
      {isAddMemberModalOpen && selectedConv && (
        <div className="modal-overlay" style={{ zIndex: 1200, backdropFilter: 'blur(6px)', background: 'rgba(15, 23, 42, 0.6)' }}>
          <div className="glass-panel modal-content" style={{ maxWidth: '400px', width: '100%', padding: '24px', background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 20px 40px rgba(0,0,0,0.18)' }}>
            <h3 style={{ margin: 0, fontSize: '16px', color: '#0f172a', fontWeight: 700, marginBottom: '12px' }}>
              Add Members to "{selectedConv.name}"
            </h3>
            <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {eligibleMembers
                .filter(m => !selectedConv.members.some((cm: any) => cm._id === m._id))
                .map(m => {
                  const isChecked = addMemberIds.includes(m._id);
                  return (
                    <div
                      key={m._id}
                      onClick={() => {
                        if (isChecked) {
                          setAddMemberIds(prev => prev.filter(id => id !== m._id));
                        } else {
                          setAddMemberIds(prev => [...prev, m._id]);
                        }
                      }}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: isChecked ? '1px solid #8b5cf6' : '1px solid #e2e8f0',
                        background: isChecked ? '#f3e8ff' : '#f8fafc',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ fontSize: '13px', color: '#0f172a', fontWeight: 600 }}>{m.name}</span>
                      {isChecked && <Check size={16} color="#7c3aed" />}
                    </div>
                  );
                })}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
              <button className="btn btn-secondary" onClick={() => setIsAddMemberModalOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={addMemberIds.length === 0} onClick={handleAddMembers}>Add Selected</button>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP DOCUMENT PREVIEW MODAL */}
      {activePreviewDoc && (
        <div className="modal-overlay" style={{ zIndex: 1400, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="glass-panel animate-fade-in" style={{ width: '90vw', maxWidth: '1000px', height: '88vh', display: 'flex', flexDirection: 'column', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.15)', background: '#0f172a', overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.6)' }}>
            {/* Header */}
            <div style={{ padding: '14px 20px', borderBottom: '1px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(15, 23, 42, 0.95)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ background: 'rgba(168, 85, 247, 0.2)', padding: '8px', borderRadius: '8px', color: '#c084fc', display: 'flex' }}>
                  <FileText size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '15px', color: 'white', fontWeight: 600 }}>{activePreviewDoc.fileName}</h3>
                  {activePreviewDoc.fileSize && (
                    <span style={{ fontSize: '11px', color: '#9ca3af' }}>
                      {(activePreviewDoc.fileSize / (1024 * 1024)).toFixed(2)} MB • In-App Secure Viewer
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <a
                  href={activePreviewDoc.url.includes('disposition=download') ? activePreviewDoc.url : `${activePreviewDoc.url}&disposition=download`}
                  download={activePreviewDoc.fileName}
                  className="btn btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '8px 14px', borderRadius: '8px', textDecoration: 'none' }}
                >
                  <Download size={14} />
                  <span>Download</span>
                </a>
                <button
                  onClick={() => setActivePreviewDoc(null)}
                  style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: 'white', borderRadius: '8px', padding: '8px', cursor: 'pointer', display: 'flex' }}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Document Frame Viewer */}
            <div style={{ flexGrow: 1, position: 'relative', background: '#1e293b' }}>
              <iframe
                src={activePreviewDoc.url}
                title={activePreviewDoc.fileName}
                style={{ width: '100%', height: '100%', border: 'none' }}
              />
            </div>
          </div>
        </div>
      )}

      {/* IMAGE LIGHTBOX PREVIEW MODAL WITH DIRECT DOWNLOAD */}
      {previewImageUrl && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.88)',
            backdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            animation: 'fadeIn 0.2s ease-out'
          }}
          onClick={() => setPreviewImageUrl(null)}
        >
          {/* Top Header Bar */}
          <div
            style={{
              height: '56px',
              backgroundColor: '#111827',
              borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 20px',
              color: '#f3f4f6',
              width: '100%',
              boxSizing: 'border-box'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', overflow: 'hidden' }}>
              <ImageIcon size={22} style={{ color: '#10b981', flexShrink: 0 }} />
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <div style={{ fontWeight: 600, fontSize: '14px', color: '#f9fafb' }}>
                  Image Preview
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <a
                href={previewImageUrl}
                download="image.png"
                target="_self"
                style={{
                  padding: '6px 14px',
                  fontSize: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  backgroundColor: '#10b981',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: 600,
                  textDecoration: 'none'
                }}
                title="Download Image"
              >
                <Download size={14} /> Download Image
              </a>

              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#9ca3af',
                  cursor: 'pointer',
                  padding: '6px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="Close"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* High-Res Centered Image View Container */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px',
              overflow: 'auto',
              boxSizing: 'border-box'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewImageUrl}
              alt="Preview"
              style={{
                maxWidth: '90vw',
                maxHeight: '82vh',
                objectFit: 'contain',
                borderRadius: '8px',
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7)'
              }}
            />
          </div>
        </div>
      )}

      {/* QUICK ACTION CONTEXT MENU (Right-Click / Double-Click) */}
      {teamChatContextMenu && (
        <div
          className="glass-panel animate-scale-up"
          style={{
            position: 'fixed',
            top: teamChatContextMenu.y,
            left: teamChatContextMenu.x,
            zIndex: 99999,
            minWidth: '200px',
            background: 'rgba(255, 255, 255, 0.97)',
            backdropFilter: 'blur(16px)',
            border: '1px solid rgba(0, 0, 0, 0.08)',
            borderRadius: '12px',
            padding: '6px',
            boxShadow: '0 12px 36px rgba(0, 0, 0, 0.12), 0 0 0 1px rgba(0, 0, 0, 0.04)'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{
            padding: '6px 10px',
            fontSize: '11px',
            fontWeight: 600,
            color: 'var(--accent-primary)',
            borderBottom: '1px solid rgba(0,0,0,0.06)',
            marginBottom: '4px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}>
            {teamChatContextMenu.conversation.displayName || teamChatContextMenu.conversation.name}
          </div>

          {/* 1. Chat / Group Info */}
          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const target = teamChatContextMenu.conversation;
              setTeamChatContextMenu(null);
              setSelectedConv(target);
              setIsInfoModalOpen(true);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              width: '100%',
              padding: '8px 12px',
              background: 'transparent',
              border: 'none',
              borderRadius: '8px',
              color: 'var(--text-main)',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background 0.15s ease'
            }}
          >
            <Info size={15} color="#9ca3af" />
            <span>{teamChatContextMenu.conversation.type === 'group' ? 'Group Info' : 'Chat Info'}</span>
          </button>

          {/* 2. Audio Call */}
          {onStartCall && (
            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                const target = teamChatContextMenu.conversation;
                setTeamChatContextMenu(null);
                onStartCall(target._id, 'audio');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                padding: '8px 12px',
                background: 'transparent',
                border: 'none',
                borderRadius: '8px',
                color: '#10b981',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background 0.15s ease'
              }}
            >
              <Phone size={15} color="#10b981" />
              <span>Audio Call</span>
            </button>
          )}

          {/* 3. Video Call */}
          {onStartCall && (
            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                const target = teamChatContextMenu.conversation;
                setTeamChatContextMenu(null);
                onStartCall(target._id, 'video');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                padding: '8px 12px',
                background: 'transparent',
                border: 'none',
                borderRadius: '8px',
                color: '#3b82f6',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background 0.15s ease'
              }}
            >
              <Video size={15} color="#3b82f6" />
              <span>Video Call</span>
            </button>
          )}

          <div style={{ height: '1px', background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />

          {/* 4. Clear Chat */}
          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const target = teamChatContextMenu.conversation;
              setTeamChatContextMenu(null);
              handleClearChat(target);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              width: '100%',
              padding: '8px 12px',
              background: 'transparent',
              border: 'none',
              borderRadius: '8px',
              color: '#eab308',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background 0.15s ease'
            }}
          >
            <RotateCcw size={15} color="#eab308" />
            <span>Clear Chat</span>
          </button>

          {/* 5. Delete Chat / Leave Group */}
          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const target = teamChatContextMenu.conversation;
              setTeamChatContextMenu(null);
              handleDeleteChat(target);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              width: '100%',
              padding: '8px 12px',
              background: 'transparent',
              border: 'none',
              borderRadius: '8px',
              color: '#ef4444',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background 0.15s ease'
            }}
          >
            <Trash2 size={15} color="#ef4444" />
            <span>
              {teamChatContextMenu.conversation.type === 'group' && teamChatContextMenu.conversation.myRole !== 'admin' && teamChatContextMenu.conversation.createdBy !== currentUserId
                ? 'Leave Group'
                : 'Delete Chat'}
            </span>
          </button>
        </div>
      )}

      {/* PREMIUM CONFIRMATION MODAL */}
      {confirmModal && confirmModal.isOpen && (
        <div className="modal-overlay" style={{ zIndex: 999999, background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="glass-panel modal-content animate-scale-up" style={{
            maxWidth: '440px',
            width: '90%',
            padding: '24px',
            background: 'rgba(255, 255, 255, 0.97)',
            border: '1px solid rgba(0, 0, 0, 0.08)',
            borderRadius: '16px',
            boxShadow: '0 20px 50px rgba(0,0,0,0.12)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
              <div style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: confirmModal.confirmColor === '#eab308' ? 'rgba(234, 179, 8, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: confirmModal.confirmColor || '#ef4444',
                flexShrink: 0
              }}>
                {confirmModal.confirmColor === '#eab308' ? <RotateCcw size={22} /> : <AlertTriangle size={22} />}
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--text-main)' }}>{confirmModal.title}</h3>
              </div>
            </div>

            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.5', margin: '0 0 20px 0' }}>
              {confirmModal.message}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmModal(null)}
                style={{ padding: '8px 16px', fontSize: '13px', borderRadius: '8px' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => confirmModal.onConfirm()}
                style={{
                  padding: '8px 18px',
                  fontSize: '13px',
                  fontWeight: 600,
                  borderRadius: '8px',
                  border: 'none',
                  color: 'white',
                  background: confirmModal.confirmColor === '#eab308'
                    ? 'linear-gradient(135deg, #d97706, #b45309)'
                    : 'linear-gradient(135deg, #ef4444, #dc2626)',
                  cursor: 'pointer',
                  boxShadow: confirmModal.confirmColor === '#eab308'
                    ? '0 4px 12px rgba(217, 119, 6, 0.35)'
                    : '0 4px 12px rgba(239, 68, 68, 0.35)'
                }}
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
