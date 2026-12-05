import React, { useState, useEffect, useCallback } from 'react';
import { fetchJsonWithCache } from '../utils/clientCache';
import {
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Edit,
  Trash2,
  Calendar,
  RefreshCw,
  Tag,
  Check,
  X,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  FileText,
  Bell,
  Smartphone
} from 'lucide-react';
import { CustomDropdown } from './CustomDropdown';

interface TasksPanelProps {
  currentUser: any;
  token: string;
  API_BASE: string;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const TasksPanel: React.FC<TasksPanelProps> = ({
  currentUser,
  token,
  API_BASE,
  showToastMsg
}) => {
  const isOwner = currentUser?.role === 'user';

  // Task list state
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [pagination, setPagination] = useState<{ page: number; limit: number; total: number; pages: number }>({
    page: 1,
    limit: 20,
    total: 0,
    pages: 1
  });
  const [summary, setSummary] = useState<{ total: number; pending: number; completed: number; overdue: number; postponed: number }>({
    total: 0,
    pending: 0,
    completed: 0,
    overdue: 0,
    postponed: 0
  });

  // Expandable row state
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  // Filter states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Eligible team members for assignee dropdown
  const [teamMembers, setTeamMembers] = useState<any[]>([]);

  // Create / Edit Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<any | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Task Form State
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    assignedTo: '',
    startDate: '',
    startTime: '09:00',
    dueDate: '',
    dueTime: '18:00',
    priority: 'medium',
    sendWhatsAppAlert: true,
    assignedTemplateId: '',
    assignedTemplateParams: {} as Record<string, { source: string; customValue: string }>
  });

  // WhatsApp Task Notification Settings Modal State
  const [isNotifModalOpen, setIsNotifModalOpen] = useState<boolean>(false);
  const [notifLoading, setNotifLoading] = useState<boolean>(false);
  const [notifSaving, setNotifSaving] = useState<boolean>(false);
  const [notifSettings, setNotifSettings] = useState({
    enabled: true,
    sendMode: 'template',
    notifyAssigneeOnCreate: true,
    assignedTemplateId: '',
    assignedTemplateName: '',
    notifyOwnerOnComplete: true,
    completedTemplateId: '',
    completedTemplateName: '',
    notifyOwnerOnOverdue: false,
    overdueTemplateId: '',
    overdueTemplateName: '',
    customOwnerPhone: ''
  });
  const [ownerProfilePhone, setOwnerProfilePhone] = useState<string>('');
  const [approvedTemplates, setApprovedTemplates] = useState<any[]>([]);

  // Postpone Modal State
  const [postponeModalTask, setPostponeModalTask] = useState<any | null>(null);
  const [postponeDate, setPostponeDate] = useState<string>('');
  const [postponeTime, setPostponeTime] = useState<string>('18:00');
  const [isPostponing, setIsPostponing] = useState<boolean>(false);

  // Toggle expanded task details
  const toggleExpandTask = (taskId: string) => {
    setExpandedTaskId((prev) => (prev === taskId ? null : taskId));
  };

  // Fetch Team Members for Assignee Selector (Owners only)
  const fetchTeamMembers = useCallback(async () => {
    if (!isOwner) return;
    try {
      const res = await fetch(`${API_BASE}/team?limit=100`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTeamMembers(data.data.members || []);
      }
    } catch (err) {
      console.error('Failed to fetch team members for task assignment:', err);
    }
  }, [API_BASE, token, isOwner]);

  // Fetch Tasks
  const fetchTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        page: currentPage.toString(),
        limit: '20',
        status: statusFilter,
        priority: priorityFilter
      });

      if (searchQuery.trim()) {
        queryParams.append('search', searchQuery.trim());
      }

      if (isOwner && assigneeFilter !== 'all') {
        queryParams.append('assignee', assigneeFilter);
      }

      const res = await fetch(`${API_BASE}/tasks?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setTasks(data.data.tasks || []);
        setPagination(data.data.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
        setSummary(data.data.summary || { total: 0, pending: 0, completed: 0, overdue: 0, postponed: 0 });
      } else {
        showToastMsg(data.message || 'Failed to load tasks', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to load tasks', 'error');
    } finally {
      setLoading(false);
    }
  }, [API_BASE, token, currentPage, statusFilter, assigneeFilter, priorityFilter, searchQuery, isOwner, showToastMsg]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  // Fetch WhatsApp Notification Settings (Owner only)
  const fetchNotificationSettings = useCallback(async () => {
    if (!isOwner) return;
    setNotifLoading(true);
    try {
      const res = await fetch(`${API_BASE}/tasks/settings/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const received = data.data?.settings || data.data?.taskNotifications;
        if (received && typeof received === 'object') {
          setNotifSettings((prev) => ({
            ...prev,
            ...received
          }));
        }
        setOwnerProfilePhone(data.data?.ownerProfilePhone || '');
      }
    } catch (err) {
      console.error('Failed to load task notification settings:', err);
    } finally {
      setNotifLoading(false);
    }
  }, [API_BASE, token, isOwner]);

  // Fetch Approved Templates (Owner only, shared via client cache)
  const fetchApprovedTemplates = useCallback(async () => {
    if (!isOwner) return;
    try {
      const endpoint = `${API_BASE}/templates`;
      const data = await fetchJsonWithCache(
        `templates:${endpoint}:${token}`,
        async () => {
          const res = await fetch(endpoint, {
            headers: { Authorization: `Bearer ${token}` }
          });
          return res.ok ? await res.json() : null;
        },
        60_000
      );
      if (!data) return;
      const list = Array.isArray(data) ? data : (data.templates || data.data || []);
      const approved = list.filter((t: any) =>
        (t.status?.toUpperCase() === 'APPROVED' || t.metaStatus?.toUpperCase() === 'APPROVED' || !t.status)
      );
      setApprovedTemplates(approved);
    } catch (err) {
      console.error('Failed to load templates for task notification:', err);
    }
  }, [API_BASE, token, isOwner]);

  useEffect(() => {
    if (isOwner) {
      fetchTeamMembers();
      fetchNotificationSettings();
      fetchApprovedTemplates();
    }
  }, [isOwner, fetchTeamMembers, fetchNotificationSettings, fetchApprovedTemplates]);

  // Save Notification Settings
  const handleSaveNotificationSettings = async () => {
    setNotifSaving(true);
    try {
      const assignedTpl = approvedTemplates.find((t) => t._id === notifSettings.assignedTemplateId);
      const completedTpl = approvedTemplates.find((t) => t._id === notifSettings.completedTemplateId);
      const overdueTpl = approvedTemplates.find((t) => t._id === notifSettings.overdueTemplateId);

      const payload = {
        ...notifSettings,
        assignedTemplateName: assignedTpl ? assignedTpl.name : (notifSettings.assignedTemplateId ? notifSettings.assignedTemplateName : ''),
        completedTemplateName: completedTpl ? completedTpl.name : (notifSettings.completedTemplateId ? notifSettings.completedTemplateName : ''),
        overdueTemplateName: overdueTpl ? overdueTpl.name : (notifSettings.overdueTemplateId ? notifSettings.overdueTemplateName : '')
      };

      const res = await fetch(`${API_BASE}/tasks/settings/notifications`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToastMsg('WhatsApp task notification settings saved successfully!', 'success');
        const received = data.data?.settings || data.data?.taskNotifications;
        setNotifSettings((prev) => ({
          ...prev,
          ...payload,
          ...(received && typeof received === 'object' ? received : {})
        }));
        setIsNotifModalOpen(false);
      } else {
        showToastMsg(data.message || 'Failed to save settings', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to save settings', 'error');
    } finally {
      setNotifSaving(false);
    }
  };

  // Helper to format date-time string for inputs
  const formatDateTimeForInput = (dateObj: Date) => {
    const d = new Date(dateObj);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return {
      date: `${year}-${month}-${day}`,
      time: `${hours}:${minutes}`
    };
  };

  // Task Variable Mapping Sources
  // Task Variable Mapping Sources in exact priority order requested by user:
  // 1: Team Member (Assignee Name)
  // 2: Task Title
  // 3: Task Description
  // 4: Due Date & Time
  // 5: Task Priority
  // 6: Task ID
  // 7: Start Date & Time
  // 8: Owner Name
  const DEFAULT_TASK_VARIABLE_SOURCES = [
    'assignee_name',
    'task_title',
    'description',
    'due_date',
    'priority',
    'task_id',
    'start_date',
    'owner_name'
  ];

  const TASK_VARIABLE_SOURCES = [
    { value: 'assignee_name', label: '👤 Team Member (Assignee Name)' },
    { value: 'task_title', label: '📝 Task Title' },
    { value: 'description', label: '📄 Task Description' },
    { value: 'due_date', label: '⏰ Due Date & Time' },
    { value: 'priority', label: '🚩 Task Priority' },
    { value: 'task_id', label: '📌 Task ID (e.g. TSK-00001)' },
    { value: 'start_date', label: '📅 Start Date & Time' },
    { value: 'owner_name', label: '👑 Owner Name' },
    { value: 'custom', label: '✏️ Custom Static Value...' }
  ];

  // Helper to extract variables from template body text
  const extractTemplateVariables = (bodyText: string) => {
    if (!bodyText) return [];
    const matches = bodyText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    const vars: string[] = [];
    matches.forEach((m) => {
      const k = m.replace(/[\{\}]/g, '').trim();
      if (!vars.includes(k)) vars.push(k);
    });
    // Sort variables so numeric {{1}}, {{2}}, {{3}} appear in proper sequential order
    vars.sort((a, b) => {
      const numA = Number(a);
      const numB = Number(b);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.localeCompare(b);
    });
    return vars;
  };

  const getDefaultSourceForVar = (varKey: string, index: number) => {
    const num = Number(varKey);
    const sourceIdx = (!isNaN(num) && num >= 1) ? num - 1 : index;
    return DEFAULT_TASK_VARIABLE_SOURCES[sourceIdx] || 'custom';
  };

  const getPreviewValueForSource = (source: string, customVal: string) => {
    switch (source) {
      case 'assignee_name': {
        const member = teamMembers.find((m) => m._id === formData.assignedTo);
        return member ? member.name : (currentUser?.name || 'Team Member');
      }
      case 'task_title':
        return formData.title.trim() || 'Task Title';
      case 'task_id':
        return 'TSK-##### (Auto)';
      case 'due_date':
        return formData.dueDate ? `${formData.dueDate} ${formData.dueTime || '18:00'}` : 'Tomorrow, 6:00 PM';
      case 'start_date':
        return formData.startDate ? `${formData.startDate} ${formData.startTime || '09:00'}` : 'Today, 9:00 AM';
      case 'priority':
        return (formData.priority || 'medium').toUpperCase();
      case 'description':
        return formData.description ? (formData.description.length > 35 ? formData.description.substring(0, 35) + '...' : formData.description) : 'Task Description';
      case 'owner_name':
        return currentUser?.name || 'Workspace Owner';
      case 'custom':
        return customVal || '(Custom text)';
      default:
        return customVal || source;
    }
  };

  const renderTemplatePreview = (bodyText: string, params: Record<string, { source: string; customValue: string }>) => {
    if (!bodyText) return null;
    const parts = bodyText.split(/(\{\{[a-zA-Z0-9_]+)\}\}/g);
    return parts.map((part, index) => {
      const match = part.match(/^\{\{([a-zA-Z0-9_]+)\}\}$/);
      if (match) {
        const varKey = match[1];
        const param = (params && params[varKey]) || { source: 'assignee_name', customValue: '' };
        const displayVal = getPreviewValueForSource(param.source, param.customValue);
        return (
          <span
            key={index}
            style={{
              display: 'inline-block',
              padding: '1px 6px',
              margin: '0 2px',
              borderRadius: '4px',
              background: '#dcfce7',
              color: '#15803d',
              fontWeight: 700,
              fontSize: '12px',
              border: '1px solid #bbf7d0'
            }}
            title={`Variable {{${varKey}}} mapped to: ${param.source}`}
          >
            {displayVal}
          </span>
        );
      }
      return part;
    });
  };

  const handleTemplateChange = (templateId: string) => {
    const tpl = approvedTemplates.find((t) => t._id === templateId);
    const vars = extractTemplateVariables(tpl?.body || '');
    const initialParams: Record<string, { source: string; customValue: string }> = {};

    vars.forEach((v, idx) => {
      initialParams[v] = {
        source: getDefaultSourceForVar(v, idx),
        customValue: ''
      };
    });

    setFormData((prev) => ({
      ...prev,
      assignedTemplateId: templateId,
      assignedTemplateParams: initialParams
    }));
  };

  // Open Create Modal
  const handleOpenCreateModal = () => {
    const now = new Date();
    const startDT = formatDateTimeForInput(now);

    const due = new Date();
    due.setHours(due.getHours() + 24);
    const dueDT = formatDateTimeForInput(due);

    const initialTplId = notifSettings?.assignedTemplateId || (approvedTemplates.length > 0 ? approvedTemplates[0]._id : '');
    const initialTpl = approvedTemplates.find((t) => t._id === initialTplId);
    const vars = extractTemplateVariables(initialTpl?.body || '');
    const initialParams: Record<string, { source: string; customValue: string }> = {};

    vars.forEach((v, idx) => {
      initialParams[v] = {
        source: getDefaultSourceForVar(v, idx),
        customValue: ''
      };
    });

    setEditingTask(null);
    setFormData({
      title: '',
      description: '',
      assignedTo: teamMembers.length > 0 ? teamMembers[0]._id : '',
      startDate: startDT.date,
      startTime: startDT.time,
      dueDate: dueDT.date,
      dueTime: dueDT.time,
      priority: 'medium',
      sendWhatsAppAlert: Boolean(notifSettings?.enabled && notifSettings?.notifyAssigneeOnCreate),
      assignedTemplateId: initialTplId,
      assignedTemplateParams: initialParams
    });
    setIsModalOpen(true);
  };

  // Open Edit Modal (Owner)
  const handleOpenEditModal = (task: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const startDT = formatDateTimeForInput(new Date(task.startAt));
    const dueDT = formatDateTimeForInput(new Date(task.dueAt));

    const tplId = task.notifications?.assignedTemplateId || notifSettings?.assignedTemplateId || '';
    const initialTpl = approvedTemplates.find((t) => t._id === tplId);
    const vars = extractTemplateVariables(initialTpl?.body || '');
    const initialParams: Record<string, { source: string; customValue: string }> = {};

    const savedParams = task.notifications?.assignedTemplateParams || {};
    vars.forEach((v, idx) => {
      initialParams[v] = savedParams[v] || {
        source: getDefaultSourceForVar(v, idx),
        customValue: ''
      };
    });

    setEditingTask(task);
    setFormData({
      title: task.title || '',
      description: task.description || '',
      assignedTo: typeof task.assignedTo === 'object' ? task.assignedTo?._id : task.assignedTo,
      startDate: startDT.date,
      startTime: startDT.time,
      dueDate: dueDT.date,
      dueTime: dueDT.time,
      priority: task.priority || 'medium',
      sendWhatsAppAlert: false,
      assignedTemplateId: tplId,
      assignedTemplateParams: initialParams
    });
    setIsModalOpen(true);
  };

  // Submit Create or Edit Form
  const handleSubmitTaskForm = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.title.trim()) {
      showToastMsg('Task title is required.', 'error');
      return;
    }

    if (!formData.assignedTo) {
      showToastMsg('Please select a team member to assign the task.', 'error');
      return;
    }

    if (!formData.startDate || !formData.dueDate) {
      showToastMsg('Start date and due date are required.', 'error');
      return;
    }

    const startDateTime = new Date(`${formData.startDate}T${formData.startTime || '00:00'}:00`);
    const dueDateTime = new Date(`${formData.dueDate}T${formData.dueTime || '00:00'}:00`);

    if (isNaN(startDateTime.getTime()) || isNaN(dueDateTime.getTime())) {
      showToastMsg('Invalid date/time values.', 'error');
      return;
    }

    if (dueDateTime < startDateTime) {
      showToastMsg('Due date/time must be after or equal to start date/time.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const url = editingTask
        ? `${API_BASE}/tasks/${editingTask._id}`
        : `${API_BASE}/tasks`;
      const method = editingTask ? 'PUT' : 'POST';

      const payload: any = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        assignedTo: formData.assignedTo,
        startAt: startDateTime.toISOString(),
        dueAt: dueDateTime.toISOString(),
        priority: formData.priority
      };

      if (formData.sendWhatsAppAlert && formData.assignedTemplateId) {
        payload.assignedTemplateId = formData.assignedTemplateId;
        payload.assignedTemplateParams = formData.assignedTemplateParams;
      }

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToastMsg(
          editingTask ? 'Task updated successfully!' : 'Task created successfully!',
          'success'
        );
        setIsModalOpen(false);
        fetchTasks(true);
      } else {
        showToastMsg(data.message || 'Failed to save task', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error connecting to server', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Mark Task Completed
  const handleCompleteTask = async (taskId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE}/tasks/${taskId}/complete`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToastMsg('Task marked as completed!', 'success');
        fetchTasks(true);
      } else {
        showToastMsg(data.message || 'Failed to complete task', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error updating task', 'error');
    }
  };

  // Open Postpone Modal
  const handleOpenPostponeModal = (task: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const defaultPostpone = new Date();
    defaultPostpone.setDate(defaultPostpone.getDate() + 1);
    const dt = formatDateTimeForInput(defaultPostpone);

    setPostponeModalTask(task);
    setPostponeDate(dt.date);
    setPostponeTime('18:00');
  };

  // Submit Postpone
  const handleSubmitPostpone = async () => {
    if (!postponeModalTask || !postponeDate) return;

    const newDueDateTime = new Date(`${postponeDate}T${postponeTime || '00:00'}:00`);
    if (isNaN(newDueDateTime.getTime())) {
      showToastMsg('Invalid date or time for postponement.', 'error');
      return;
    }

    if (newDueDateTime <= new Date()) {
      showToastMsg('Postponed date/time must be in the future.', 'error');
      return;
    }

    setIsPostponing(true);
    try {
      const res = await fetch(`${API_BASE}/tasks/${postponeModalTask._id}/postpone`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ postponedUntil: newDueDateTime.toISOString() })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToastMsg('Task postponed successfully!', 'success');
        setPostponeModalTask(null);
        fetchTasks(true);
      } else {
        showToastMsg(data.message || 'Failed to postpone task', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error postponing task', 'error');
    } finally {
      setIsPostponing(false);
    }
  };

  // Cancel Task (Owner)
  const handleCancelTask = async (taskId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!window.confirm('Are you sure you want to cancel this task?')) return;
    try {
      const res = await fetch(`${API_BASE}/tasks/${taskId}/cancel`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToastMsg('Task canceled!', 'info');
        fetchTasks(true);
      } else {
        showToastMsg(data.message || 'Failed to cancel task', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error canceling task', 'error');
    }
  };

  // Delete Task (Owner)
  const handleDeleteTask = async (taskId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this task permanently?')) return;
    try {
      const res = await fetch(`${API_BASE}/tasks/${taskId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToastMsg('Task deleted successfully!', 'success');
        fetchTasks(true);
      } else {
        showToastMsg(data.message || 'Failed to delete task', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Error deleting task', 'error');
    }
  };

  // Helper formatting badges
  const renderPriorityBadge = (priority: string) => {
    const p = (priority || 'medium').toLowerCase();
    const styleMap: Record<string, { bg: string; border: string; color: string; label: string }> = {
      urgent: { bg: '#fef2f2', border: '#fecaca', color: '#dc2626', label: 'Urgent' },
      high: { bg: '#fffbeb', border: '#fde68a', color: '#d97706', label: 'High' },
      medium: { bg: '#eff6ff', border: '#bfdbfe', color: '#2563eb', label: 'Medium' },
      low: { bg: '#f8fafc', border: '#e2e8f0', color: '#64748b', label: 'Low' },
      primary: { bg: '#f5f3ff', border: '#ddd6fe', color: '#7c3aed', label: 'Primary' },
      secondary: { bg: '#fdf4ff', border: '#f5d0fe', color: '#c026d3', label: 'Secondary' }
    };
    const badge = styleMap[p] || styleMap.medium;

    return (
      <span
        style={{
          backgroundColor: badge.bg,
          border: `1px solid ${badge.border}`,
          color: badge.color,
          padding: '3px 8px',
          borderRadius: '12px',
          fontSize: '11px',
          fontWeight: 600,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          textTransform: 'uppercase'
        }}
      >
        <Tag size={10} />
        {badge.label}
      </span>
    );
  };

  const renderStatusBadge = (status: string) => {
    const s = (status || 'pending').toLowerCase();
    const statusMap: Record<string, { bg: string; border: string; color: string; label: string; icon: any }> = {
      pending: { bg: '#fffbeb', border: '#fde68a', color: '#d97706', label: 'Pending', icon: Clock },
      completed: { bg: '#ecfdf5', border: '#a7f3d0', color: '#059669', label: 'Completed', icon: CheckCircle2 },
      overdue: { bg: '#fef2f2', border: '#fecaca', color: '#dc2626', label: 'Overdue', icon: AlertTriangle },
      postponed: { bg: '#f5f3ff', border: '#ddd6fe', color: '#7c3aed', label: 'Postponed', icon: Calendar },
      canceled: { bg: '#f8fafc', border: '#e2e8f0', color: '#64748b', label: 'Canceled', icon: XCircle }
    };
    const b = statusMap[s] || statusMap.pending;
    const IconComp = b.icon;

    return (
      <span
        style={{
          backgroundColor: b.bg,
          border: `1px solid ${b.border}`,
          color: b.color,
          padding: '4px 10px',
          borderRadius: '12px',
          fontSize: '12px',
          fontWeight: 600,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px'
        }}
      >
        <IconComp size={12} />
        {b.label}
      </span>
    );
  };

  // Helper format readable date time
  const formatDisplayDateTime = (dateStr: string) => {
    if (!dateStr) return 'N/A';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'N/A';
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  };

  // Dropdown Options Setup for CustomDropdown
  const statusFilterOptions = [
    { value: 'all', label: 'All Statuses' },
    { value: 'pending', label: 'Pending' },
    { value: 'overdue', label: 'Overdue' },
    { value: 'completed', label: 'Completed' },
    { value: 'postponed', label: 'Postponed' },
    { value: 'canceled', label: 'Canceled' }
  ];

  const assigneeFilterOptions = [
    { value: 'all', label: 'All Assignees' },
    ...teamMembers.map((m) => ({ value: m._id, label: `${m.name} (${m.email})` }))
  ];

  const priorityFilterOptions = [
    { value: 'all', label: 'All Priorities' },
    { value: 'urgent', label: 'Urgent' },
    { value: 'high', label: 'High' },
    { value: 'medium', label: 'Medium' },
    { value: 'low', label: 'Low' },
    { value: 'primary', label: 'Primary' },
    { value: 'secondary', label: 'Secondary' }
  ];

  const modalAssigneeOptions = teamMembers.map((m) => ({
    value: m._id,
    label: `${m.name} (${m.email})`
  }));

  const modalPriorityOptions = [
    { value: 'urgent', label: 'Urgent' },
    { value: 'high', label: 'High' },
    { value: 'medium', label: 'Medium' },
    { value: 'low', label: 'Low' },
    { value: 'primary', label: 'Primary' },
    { value: 'secondary', label: 'Secondary' }
  ];

  return (
    <div className="tasks-panel-container" style={{ padding: '4px 0', width: '100%' }}>
      {/* Header Section */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--text-main, #1e293b)' }}>
            {isOwner ? 'Workspace Task Management' : 'My Assigned Tasks'}
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '13.5px', color: 'var(--text-muted, #64748b)' }}>
            {isOwner
              ? 'Create, assign, track, and manage workspace team tasks'
              : 'View and update tasks assigned to you'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button
            onClick={() => fetchTasks()}
            style={{
              padding: '8px 14px',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              borderRadius: '8px',
              border: '1px solid rgba(0, 0, 0, 0.12)',
              background: '#ffffff',
              color: 'var(--text-main, #1e293b)',
              cursor: 'pointer',
              fontWeight: 500,
              boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
            }}
            title="Refresh Tasks"
          >
            <RefreshCw size={14} /> Refresh
          </button>

          {isOwner && (
            <button
              onClick={() => setIsNotifModalOpen(true)}
              style={{
                padding: '8px 14px',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                borderRadius: '8px',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                background: notifSettings?.enabled ? '#ecfdf5' : '#f8fafc',
                color: notifSettings?.enabled ? '#047857' : '#64748b',
                cursor: 'pointer',
                fontWeight: 600,
                boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
              }}
              title="Configure WhatsApp automated notifications for tasks"
            >
              <Bell size={15} style={{ color: notifSettings?.enabled ? '#059669' : '#94a3b8' }} />
              WhatsApp Alerts
              {notifSettings?.enabled && (
                <span
                  style={{
                    display: 'inline-block',
                    width: '7px',
                    height: '7px',
                    borderRadius: '50%',
                    background: '#10b981'
                  }}
                />
              )}
            </button>
          )}

          {isOwner && (
            <button
              onClick={handleOpenCreateModal}
              style={{
                padding: '9px 18px',
                fontSize: '13.5px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                borderRadius: '8px',
                background: 'var(--accent-primary, #1e4d3b)',
                color: '#ffffff',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(30, 77, 59, 0.25)'
              }}
            >
              <Plus size={16} /> Create Task
            </button>
          )}
        </div>
      </div>

      {/* Summary Metrics Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: '12px',
          marginBottom: '20px'
        }}
      >
        <div
          onClick={() => { setStatusFilter('all'); setCurrentPage(1); }}
          style={{
            padding: '14px 16px',
            borderRadius: '10px',
            background: statusFilter === 'all' ? '#f1f5f9' : '#ffffff',
            border: '1px solid rgba(0, 0, 0, 0.08)',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>Total Tasks</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#1e293b', marginTop: '4px' }}>{summary.total}</div>
        </div>

        <div
          onClick={() => { setStatusFilter('pending'); setCurrentPage(1); }}
          style={{
            padding: '14px 16px',
            borderRadius: '10px',
            background: statusFilter === 'pending' ? '#fffbeb' : '#ffffff',
            border: '1px solid #fde68a',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ fontSize: '11px', color: '#d97706', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>Pending</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#b45309', marginTop: '4px' }}>{summary.pending}</div>
        </div>

        <div
          onClick={() => { setStatusFilter('overdue'); setCurrentPage(1); }}
          style={{
            padding: '14px 16px',
            borderRadius: '10px',
            background: statusFilter === 'overdue' ? '#fef2f2' : '#ffffff',
            border: '1px solid #fecaca',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ fontSize: '11px', color: '#dc2626', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>Overdue</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#b91c1c', marginTop: '4px' }}>{summary.overdue}</div>
        </div>

        <div
          onClick={() => { setStatusFilter('completed'); setCurrentPage(1); }}
          style={{
            padding: '14px 16px',
            borderRadius: '10px',
            background: statusFilter === 'completed' ? '#ecfdf5' : '#ffffff',
            border: '1px solid #a7f3d0',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ fontSize: '11px', color: '#059669', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>Completed</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#047857', marginTop: '4px' }}>{summary.completed}</div>
        </div>

        <div
          onClick={() => { setStatusFilter('postponed'); setCurrentPage(1); }}
          style={{
            padding: '14px 16px',
            borderRadius: '10px',
            background: statusFilter === 'postponed' ? '#f5f3ff' : '#ffffff',
            border: '1px solid #ddd6fe',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ fontSize: '11px', color: '#7c3aed', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>Postponed</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#6d28d9', marginTop: '4px' }}>{summary.postponed}</div>
        </div>
      </div>

      {/* Controls & Filter Bar */}
      <div
        style={{
          display: 'flex',
          gap: '14px',
          marginBottom: '20px',
          flexWrap: 'wrap',
          alignItems: 'center',
          background: '#ffffff',
          padding: '14px 16px',
          borderRadius: '10px',
          border: '1px solid rgba(0, 0, 0, 0.08)',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)'
        }}
      >
        {/* Search */}
        <div style={{ flex: '1 1 220px', position: 'relative' }}>
          <Search
            size={16}
            style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
          />
          <input
            type="text"
            placeholder="Search by ID, title, description..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            style={{
              width: '100%',
              padding: '8px 12px 8px 36px',
              borderRadius: '8px',
              background: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.12)',
              color: '#1e293b',
              fontSize: '13px',
              outline: 'none'
            }}
          />
        </div>

        {/* Status Filter CustomDropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: '160px' }}>
          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>Status:</span>
          <CustomDropdown
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
            options={statusFilterOptions}
            style={{ width: '140px' }}
          />
        </div>

        {/* Owner Assignee Filter CustomDropdown */}
        {isOwner && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: '180px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>Assignee:</span>
            <CustomDropdown
              value={assigneeFilter}
              onChange={(e) => { setAssigneeFilter(e.target.value); setCurrentPage(1); }}
              options={assigneeFilterOptions}
              style={{ width: '160px' }}
            />
          </div>
        )}

        {/* Priority Filter CustomDropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: '160px' }}>
          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>Priority:</span>
          <CustomDropdown
            value={priorityFilter}
            onChange={(e) => { setPriorityFilter(e.target.value); setCurrentPage(1); }}
            options={priorityFilterOptions}
            style={{ width: '140px' }}
          />
        </div>
      </div>

      {/* Task Accordion List Section */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        {loading ? (
          <div style={{ padding: '50px', textAlign: 'center', color: '#64748b', background: '#ffffff', borderRadius: '10px', border: '1px solid rgba(0,0,0,0.08)' }}>
            <RefreshCw size={24} className="spinning-icon" style={{ marginBottom: '12px', color: 'var(--accent-primary, #1e4d3b)' }} />
            <div style={{ fontSize: '14px', fontWeight: 500 }}>Loading tasks...</div>
          </div>
        ) : tasks.length === 0 ? (
          <div style={{ padding: '50px', textAlign: 'center', color: '#64748b', background: '#ffffff', borderRadius: '10px', border: '1px solid rgba(0,0,0,0.08)' }}>
            <AlertCircle size={36} style={{ marginBottom: '10px', color: '#94a3b8' }} />
            <div style={{ fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>No tasks found</div>
            <div style={{ fontSize: '13.5px', marginTop: '4px', color: '#64748b' }}>
              {isOwner ? 'Try adjusting your filters or create a new task.' : 'No tasks assigned to you right now.'}
            </div>
          </div>
        ) : (
          tasks.map((task) => {
            const isExpanded = expandedTaskId === task._id;
            const isOverdue = task.status === 'overdue' || (task.status === 'pending' && new Date(task.dueAt) < new Date());

            return (
              <div
                key={task._id}
                style={{
                  background: '#ffffff',
                  borderRadius: '10px',
                  border: isExpanded ? '1px solid var(--accent-primary, #1e4d3b)' : '1px solid rgba(0, 0, 0, 0.08)',
                  boxShadow: isExpanded ? '0 4px 12px rgba(30, 77, 59, 0.08)' : '0 2px 6px rgba(0,0,0,0.02)',
                  transition: 'all 0.2s ease',
                  overflow: 'hidden'
                }}
              >
                {/* Compact Primary Row Header */}
                <div
                  onClick={() => toggleExpandTask(task._id)}
                  style={{
                    padding: '14px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    gap: '12px',
                    flexWrap: 'wrap',
                    background: isExpanded ? 'rgba(30, 77, 59, 0.02)' : '#ffffff'
                  }}
                >
                  {/* Left: Expand Icon + Task ID + Title */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: '1 1 260px' }}>
                    <div style={{ color: '#64748b', transition: 'transform 0.2s ease' }}>
                      {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    </div>

                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        fontSize: '12px',
                        color: 'var(--accent-primary, #1e4d3b)',
                        background: 'rgba(30, 77, 59, 0.08)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        border: '1px solid rgba(30, 77, 59, 0.18)',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {task.taskId}
                    </span>

                    <span style={{ fontWeight: 600, color: '#1e293b', fontSize: '14px' }}>
                      {task.title}
                    </span>
                  </div>

                  {/* Center: Assignee (Owner View) + Priority + Status */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    {isOwner && task.assignedTo && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <div
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            background: 'var(--accent-primary, #1e4d3b)',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '11px',
                            fontWeight: 700
                          }}
                        >
                          {(task.assignedTo.name || 'U').charAt(0).toUpperCase()}
                        </div>
                        <span style={{ fontSize: '13px', fontWeight: 500, color: '#334155' }}>
                          {task.assignedTo.name}
                        </span>
                      </div>
                    )}

                    {renderPriorityBadge(task.priority)}
                    {renderStatusBadge(task.status)}
                  </div>

                  {/* Right: Quick Action Buttons */}
                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Complete Button */}
                    {task.status !== 'completed' && task.status !== 'canceled' && (
                      <button
                        onClick={(e) => handleCompleteTask(task._id, e)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #a7f3d0',
                          background: '#ecfdf5',
                          color: '#059669',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '12px',
                          fontWeight: 600
                        }}
                        title="Mark as Completed"
                      >
                        <Check size={13} /> Complete
                      </button>
                    )}

                    {/* Postpone Button */}
                    {task.status !== 'completed' && task.status !== 'canceled' && (
                      <button
                        onClick={(e) => handleOpenPostponeModal(task, e)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #ddd6fe',
                          background: '#f5f3ff',
                          color: '#7c3aed',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '12px',
                          fontWeight: 600
                        }}
                        title="Postpone Task"
                      >
                        <Clock size={13} /> Postpone
                      </button>
                    )}

                    {/* Owner Only Edit */}
                    {isOwner && (
                      <button
                        onClick={(e) => handleOpenEditModal(task, e)}
                        style={{
                          padding: '5px 8px',
                          borderRadius: '6px',
                          border: '1px solid rgba(0,0,0,0.12)',
                          background: '#ffffff',
                          color: '#334155',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                        title="Edit Task"
                      >
                        <Edit size={13} />
                      </button>
                    )}

                    {/* Owner Only Cancel */}
                    {isOwner && task.status !== 'canceled' && task.status !== 'completed' && (
                      <button
                        onClick={(e) => handleCancelTask(task._id, e)}
                        style={{
                          padding: '5px 8px',
                          borderRadius: '6px',
                          border: '1px solid #fecaca',
                          background: '#fef2f2',
                          color: '#dc2626',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                        title="Cancel Task"
                      >
                        <X size={13} />
                      </button>
                    )}

                    {/* Owner Only Delete */}
                    {isOwner && (
                      <button
                        onClick={(e) => handleDeleteTask(task._id, e)}
                        style={{
                          padding: '5px 8px',
                          borderRadius: '6px',
                          border: '1px solid #fecaca',
                          background: '#fef2f2',
                          color: '#dc2626',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                        title="Delete Task"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {/* EXPANDABLE DETAILS DRAWER */}
                {isExpanded && (
                  <div
                    style={{
                      padding: '16px 20px',
                      background: '#f8fafc',
                      borderTop: '1px solid rgba(0, 0, 0, 0.06)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '14px'
                    }}
                  >
                    {/* Description Block */}
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <FileText size={13} /> Description
                      </div>
                      <div
                        style={{
                          fontSize: '13.5px',
                          color: '#1e293b',
                          background: '#ffffff',
                          padding: '12px 14px',
                          borderRadius: '8px',
                          border: '1px solid rgba(0, 0, 0, 0.08)',
                          lineHeight: '1.5'
                        }}
                      >
                        {task.description ? task.description : <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>No additional description provided.</span>}
                      </div>
                    </div>

                    {/* Task Timeline & Details Grid */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: '12px',
                        background: '#ffffff',
                        padding: '14px 16px',
                        borderRadius: '8px',
                        border: '1px solid rgba(0, 0, 0, 0.08)'
                      }}
                    >
                      {/* Assigned To Details */}
                      <div>
                        <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Assigned To</div>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', marginTop: '2px' }}>
                          {task.assignedTo ? `${task.assignedTo.name} (${task.assignedTo.email})` : 'Unassigned'}
                        </div>
                      </div>

                      {/* Created By Details */}
                      <div>
                        <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Created By</div>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', marginTop: '2px' }}>
                          {task.createdBy ? `${task.createdBy.name}` : 'System'}
                        </div>
                      </div>

                      {/* Start Time */}
                      <div>
                        <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Start Date & Time</div>
                        <div style={{ fontSize: '13px', color: '#334155', marginTop: '2px', fontWeight: 500 }}>
                          {formatDisplayDateTime(task.startAt)}
                        </div>
                      </div>

                      {/* Due Time */}
                      <div>
                        <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Due Date & Time</div>
                        <div
                          style={{
                            fontSize: '13px',
                            color: isOverdue ? '#dc2626' : '#334155',
                            marginTop: '2px',
                            fontWeight: isOverdue ? 700 : 500,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          {isOverdue && <AlertTriangle size={13} color="#dc2626" />}
                          {formatDisplayDateTime(task.dueAt)}
                        </div>
                      </div>

                      {/* Completed / Postponed / Canceled timestamps */}
                      {task.completedAt && (
                        <div>
                          <div style={{ fontSize: '11px', color: '#059669', textTransform: 'uppercase', fontWeight: 700 }}>Completed At</div>
                          <div style={{ fontSize: '13px', color: '#059669', marginTop: '2px', fontWeight: 600 }}>
                            {formatDisplayDateTime(task.completedAt)}
                          </div>
                        </div>
                      )}

                      {task.postponedUntil && (
                        <div>
                          <div style={{ fontSize: '11px', color: '#7c3aed', textTransform: 'uppercase', fontWeight: 700 }}>Postponed Until</div>
                          <div style={{ fontSize: '13px', color: '#7c3aed', marginTop: '2px', fontWeight: 600 }}>
                            {formatDisplayDateTime(task.postponedUntil)}
                          </div>
                        </div>
                      )}

                      {task.canceledAt && (
                        <div>
                          <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Canceled At</div>
                          <div style={{ fontSize: '13px', color: '#64748b', marginTop: '2px', fontWeight: 600 }}>
                            {formatDisplayDateTime(task.canceledAt)}
                          </div>
                        </div>
                      )}

                      {/* WhatsApp Notification Delivery Status */}
                      <div>
                        <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>WhatsApp Alert</div>
                        <div style={{ fontSize: '13px', marginTop: '2px', fontWeight: 500 }}>
                          {task.notifications?.assigneeNotified ? (
                            <span style={{ color: '#059669', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <CheckCircle2 size={13} /> Sent to assignee ({formatDisplayDateTime(task.notifications.assigneeNotifiedAt)})
                            </span>
                          ) : task.notifications?.lastDeliveryError ? (
                            <span style={{ color: '#dc2626', display: 'inline-flex', alignItems: 'center', gap: '4px' }} title={task.notifications.lastDeliveryError}>
                              <AlertTriangle size={13} /> {task.notifications.lastDeliveryError.substring(0, 32)}...
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>Not sent</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Pagination Footer */}
      {pagination.pages > 1 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: '16px',
            padding: '0 4px',
            fontSize: '13px',
            color: '#64748b'
          }}
        >
          <div>
            Showing {tasks.length} of {pagination.total} tasks
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => p - 1)}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                background: '#ffffff',
                border: '1px solid rgba(0,0,0,0.12)',
                color: '#334155',
                cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
                opacity: currentPage <= 1 ? 0.5 : 1
              }}
            >
              Previous
            </button>
            <span>
              Page {currentPage} of {pagination.pages}
            </span>
            <button
              disabled={currentPage >= pagination.pages}
              onClick={() => setCurrentPage((p) => p + 1)}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                background: '#ffffff',
                border: '1px solid rgba(0,0,0,0.12)',
                color: '#334155',
                cursor: currentPage >= pagination.pages ? 'not-allowed' : 'pointer',
                opacity: currentPage >= pagination.pages ? 0.5 : 1
              }}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* CREATE / EDIT TASK MODAL OVERLAY */}
      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.12)',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '560px',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)',
              color: '#1e293b',
              padding: '24px'
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#1e293b' }}>
                {editingTask ? 'Edit Task Details' : 'Create New Workspace Task'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmitTaskForm} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Task Title */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                  Task Title <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  placeholder="e.g. Follow up with customer for payment"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    background: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.15)',
                    color: '#1e293b',
                    fontSize: '14px',
                    outline: 'none'
                  }}
                />
              </div>

              {/* Description */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                  Description (Optional)
                </label>
                <textarea
                  rows={3}
                  placeholder="Add additional instructions or context for the team member..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    background: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.15)',
                    color: '#1e293b',
                    fontSize: '13.5px',
                    resize: 'vertical',
                    outline: 'none'
                  }}
                />
              </div>

              {/* Assign To CustomDropdown */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                  Assign To Team Member <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <CustomDropdown
                  value={formData.assignedTo}
                  onChange={(e) => setFormData({ ...formData, assignedTo: e.target.value })}
                  options={modalAssigneeOptions}
                  placeholder="-- Select Team Member --"
                  style={{ width: '100%' }}
                />
              </div>

              {/* Start Date & Time */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                    Start Date <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.startDate}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: '#ffffff',
                      border: '1px solid rgba(0, 0, 0, 0.15)',
                      color: '#1e293b',
                      fontSize: '13.5px',
                      outline: 'none'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                    Start Time <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={formData.startTime}
                    onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: '#ffffff',
                      border: '1px solid rgba(0, 0, 0, 0.15)',
                      color: '#1e293b',
                      fontSize: '13.5px',
                      outline: 'none'
                    }}
                  />
                </div>
              </div>

              {/* Due Date & Time */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                    Due Date <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.dueDate}
                    onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: '#ffffff',
                      border: '1px solid rgba(0, 0, 0, 0.15)',
                      color: '#1e293b',
                      fontSize: '13.5px',
                      outline: 'none'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                    Due Time <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={formData.dueTime}
                    onChange={(e) => setFormData({ ...formData, dueTime: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: '#ffffff',
                      border: '1px solid rgba(0, 0, 0, 0.15)',
                      color: '#1e293b',
                      fontSize: '13.5px',
                      outline: 'none'
                    }}
                  />
                </div>
              </div>

              {/* Task Priority / Tag CustomDropdown */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                  Task Priority / Tag
                </label>
                <CustomDropdown
                  value={formData.priority}
                  onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                  options={modalPriorityOptions}
                  style={{ width: '100%' }}
                />
              </div>

              {/* WhatsApp Notification Alert Card */}
              {isOwner && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: '#0f766e',
                      userSelect: 'none'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={formData.sendWhatsAppAlert}
                      onChange={(e) => setFormData({ ...formData, sendWhatsAppAlert: e.target.checked })}
                      style={{ accentColor: '#059669', width: '16px', height: '16px' }}
                    />
                    <span>📲 Send WhatsApp alert to assigned team member</span>
                  </label>

                  {formData.sendWhatsAppAlert && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingLeft: '4px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                          Notification Template
                        </label>
                        <CustomDropdown
                          value={formData.assignedTemplateId}
                          onChange={(e) => handleTemplateChange(e.target.value)}
                          options={[
                            {
                              value: '',
                              label: notifSettings?.assignedTemplateName
                                ? `Default (${notifSettings.assignedTemplateName})`
                                : 'Default System Format'
                            },
                            ...approvedTemplates.map((t) => ({
                              value: t._id,
                              label: `${t.name} (${t.language || 'en'})`
                            }))
                          ]}
                          placeholder="Select template..."
                          style={{ width: '100%' }}
                        />
                      </div>

                      {/* Dynamic Variable Mapping & Live Preview Section */}
                      {(() => {
                        const selTpl = approvedTemplates.find((t) => t._id === formData.assignedTemplateId);
                        if (!selTpl) {
                          return (
                            <span style={{ fontSize: '11.5px', color: '#64748b' }}>
                              The task ID, title, due date, and priority will be sent to the team member&apos;s registered phone number.
                            </span>
                          );
                        }

                        const tplVars = extractTemplateVariables(selTpl.body || '');

                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '4px' }}>
                            {tplVars.length === 0 ? (
                              <div
                                style={{
                                  padding: '10px 12px',
                                  borderRadius: '8px',
                                  background: '#f1f5f9',
                                  fontSize: '12px',
                                  color: '#475569'
                                }}
                              >
                                ℹ️ This template has static text and does not require any dynamic parameters.
                              </div>
                            ) : (
                              <div
                                style={{
                                  padding: '12px 14px',
                                  borderRadius: '8px',
                                  background: '#ffffff',
                                  border: '1px solid #e2e8f0'
                                }}
                              >
                                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#1e293b', marginBottom: '2px' }}>
                                  🧩 Template Variables Data Mapping ({tplVars.length} variables detected)
                                </div>
                                <div style={{ fontSize: '11.5px', color: '#64748b', marginBottom: '10px' }}>
                                  Choose which task field or custom text goes into each template variable.
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                  {tplVars.map((varKey) => {
                                    const param = formData.assignedTemplateParams[varKey] || {
                                      source: 'assignee_name',
                                      customValue: ''
                                    };
                                    const currentPreview = getPreviewValueForSource(param.source, param.customValue);

                                    return (
                                      <div
                                        key={varKey}
                                        style={{
                                          padding: '8px 10px',
                                          borderRadius: '6px',
                                          background: '#f8fafc',
                                          border: '1px solid #e2e8f0',
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: '6px'
                                        }}
                                      >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                          <span
                                            style={{
                                              padding: '2px 8px',
                                              borderRadius: '4px',
                                              background: '#dcfce7',
                                              color: '#15803d',
                                              fontWeight: 700,
                                              fontSize: '12px',
                                              fontFamily: 'monospace'
                                            }}
                                          >
                                            {`{{${varKey}}}`}
                                          </span>

                                          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>
                                            passes:
                                          </span>

                                          <div style={{ flex: '1 1 200px' }}>
                                            <CustomDropdown
                                              value={param.source}
                                              onChange={(e) => {
                                                const newSource = e.target.value;
                                                setFormData((prev) => ({
                                                  ...prev,
                                                  assignedTemplateParams: {
                                                    ...prev.assignedTemplateParams,
                                                    [varKey]: {
                                                      source: newSource,
                                                      customValue: prev.assignedTemplateParams[varKey]?.customValue || ''
                                                    }
                                                  }
                                                }));
                                              }}
                                              options={TASK_VARIABLE_SOURCES}
                                              style={{ width: '100%' }}
                                            />
                                          </div>
                                        </div>

                                        {param.source === 'custom' ? (
                                          <div>
                                            <input
                                              type="text"
                                              placeholder={`Type custom text for {{${varKey}}}...`}
                                              value={param.customValue}
                                              onChange={(e) => {
                                                const val = e.target.value;
                                                setFormData((prev) => ({
                                                  ...prev,
                                                  assignedTemplateParams: {
                                                    ...prev.assignedTemplateParams,
                                                    [varKey]: {
                                                      ...prev.assignedTemplateParams[varKey],
                                                      customValue: val
                                                    }
                                                  }
                                                }));
                                              }}
                                              style={{
                                                width: '100%',
                                                padding: '6px 10px',
                                                borderRadius: '6px',
                                                border: '1px solid rgba(0,0,0,0.15)',
                                                fontSize: '12px',
                                                outline: 'none'
                                              }}
                                            />
                                          </div>
                                        ) : (
                                          <div style={{ fontSize: '11px', color: '#64748b', paddingLeft: '4px' }}>
                                            Preview value: <strong style={{ color: '#0f766e' }}>&quot;{currentPreview}&quot;</strong>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Live Message Preview */}
                            {selTpl.body && (
                              <div
                                style={{
                                  padding: '12px 14px',
                                  borderRadius: '10px',
                                  background: '#efeae2',
                                  border: '1px solid #dcd7cf'
                                }}
                              >
                                <div style={{ fontSize: '11px', fontWeight: 700, color: '#54656f', textTransform: 'uppercase', marginBottom: '6px' }}>
                                  💬 WhatsApp Message Preview (Live)
                                </div>
                                <div
                                  style={{
                                    background: '#ffffff',
                                    borderRadius: '8px',
                                    padding: '10px 12px',
                                    fontSize: '13px',
                                    lineHeight: 1.5,
                                    color: '#111b21',
                                    boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                                    whiteSpace: 'pre-wrap'
                                  }}
                                >
                                  {renderTemplatePreview(selTpl.body, formData.assignedTemplateParams)}
                                </div>
                                {selTpl.footer && (
                                  <div style={{ fontSize: '11px', color: '#667781', marginTop: '6px', paddingLeft: '4px' }}>
                                    {selTpl.footer}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '14px' }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  style={{
                    padding: '9px 16px',
                    borderRadius: '8px',
                    background: '#f1f5f9',
                    border: '1px solid rgba(0,0,0,0.08)',
                    color: '#475569',
                    cursor: 'pointer',
                    fontSize: '13.5px',
                    fontWeight: 500
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    padding: '9px 20px',
                    borderRadius: '8px',
                    background: 'var(--accent-primary, #1e4d3b)',
                    border: 'none',
                    color: '#ffffff',
                    fontWeight: 600,
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    fontSize: '13.5px',
                    boxShadow: '0 2px 6px rgba(30, 77, 59, 0.2)'
                  }}
                >
                  {isSubmitting ? 'Saving...' : editingTask ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* POSTPONE TASK MODAL OVERLAY */}
      {postponeModalTask && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.12)',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '440px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)',
              color: '#1e293b',
              padding: '24px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: '#1e293b' }}>
                Postpone Task: {postponeModalTask.taskId}
              </h3>
              <button
                onClick={() => setPostponeModalTask(null)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 16px' }}>
              Select a new due date and time for &quot;{postponeModalTask.title}&quot;.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                  New Due Date
                </label>
                <input
                  type="date"
                  value={postponeDate}
                  onChange={(e) => setPostponeDate(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#ffffff',
                    border: '1px solid rgba(0,0,0,0.15)',
                    color: '#1e293b',
                    fontSize: '13.5px',
                    outline: 'none'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
                  New Due Time
                </label>
                <input
                  type="time"
                  value={postponeTime}
                  onChange={(e) => setPostponeTime(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#ffffff',
                    border: '1px solid rgba(0,0,0,0.15)',
                    color: '#1e293b',
                    fontSize: '13.5px',
                    outline: 'none'
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  onClick={() => setPostponeModalTask(null)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    background: '#f1f5f9',
                    border: '1px solid rgba(0,0,0,0.08)',
                    color: '#475569',
                    cursor: 'pointer',
                    fontSize: '13px'
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmitPostpone}
                  disabled={isPostponing}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    background: '#7c3aed',
                    border: 'none',
                    color: '#ffffff',
                    fontWeight: 600,
                    cursor: isPostponing ? 'not-allowed' : 'pointer',
                    fontSize: '13px'
                  }}
                >
                  {isPostponing ? 'Postponing...' : 'Confirm Postpone'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* WHATSAPP TASK NOTIFICATION SETTINGS MODAL */}
      {isNotifModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.1)',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '620px',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              color: '#1e293b',
              padding: '26px'
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '18px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      background: '#ecfdf5',
                      color: '#059669',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <Bell size={18} />
                  </div>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#1e293b' }}>
                    WhatsApp Task Alerts & Automation
                  </h3>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '13px', color: '#64748b', lineHeight: 1.4 }}>
                  Automate WhatsApp alerts when tasks are created, completed by team members, or become overdue.
                </p>
              </div>
              <button
                onClick={() => setIsNotifModalOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={20} />
              </button>
            </div>

            {notifLoading ? (
              <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
                <RefreshCw size={24} style={{ margin: '0 auto 12px', animation: 'spin 1s linear infinite' }} />
                <div style={{ fontSize: '14px', fontWeight: 600 }}>Loading notification preferences...</div>
              </div>
            ) : (
              <>
                {/* Master Toggle Banner */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 16px',
                borderRadius: '10px',
                background: notifSettings.enabled ? '#f0fdf4' : '#f8fafc',
                border: `1px solid ${notifSettings.enabled ? '#bbf7d0' : '#e2e8f0'}`,
                marginBottom: '18px'
              }}
            >
              <div>
                <div style={{ fontSize: '14px', fontWeight: 700, color: notifSettings.enabled ? '#166534' : '#475569' }}>
                  Automated Task WhatsApp Notifications
                </div>
                <div style={{ fontSize: '12px', color: notifSettings.enabled ? '#15803d' : '#64748b', marginTop: '2px' }}>
                  {notifSettings.enabled
                    ? 'Active: Task notifications will be dispatched to team members & owner'
                    : 'Paused: No WhatsApp messages will be sent for task events'}
                </div>
              </div>
              <label
                style={{
                  position: 'relative',
                  display: 'inline-block',
                  width: '46px',
                  height: '24px',
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={notifSettings.enabled}
                  onChange={(e) => setNotifSettings({ ...notifSettings, enabled: e.target.checked })}
                  style={{ opacity: 0, width: 0, height: 0 }}
                />
                <span
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '24px',
                    backgroundColor: notifSettings.enabled ? '#10b981' : '#cbd5e1',
                    transition: '0.2s',
                    boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.2)'
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      height: '18px',
                      width: '18px',
                      left: notifSettings.enabled ? '24px' : '3px',
                      bottom: '3px',
                      backgroundColor: '#ffffff',
                      borderRadius: '50%',
                      transition: '0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                    }}
                  />
                </span>
              </label>
            </div>

            {/* Notification Delivery Mode */}
            <div style={{ marginBottom: '18px', opacity: notifSettings.enabled ? 1 : 0.5, pointerEvents: notifSettings.enabled ? 'auto' : 'none' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                WhatsApp Dispatch Mode
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div
                  onClick={() => setNotifSettings({ ...notifSettings, sendMode: 'template' })}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: `1.5px solid ${notifSettings.sendMode === 'template' ? '#059669' : '#e2e8f0'}`,
                    background: notifSettings.sendMode === 'template' ? '#ecfdf5' : '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#1e293b' }}>
                      Approved Templates
                    </span>
                    <span style={{ fontSize: '11px', background: '#d1fae5', color: '#047857', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                      Recommended
                    </span>
                  </div>
                  <span style={{ fontSize: '12px', color: '#64748b' }}>
                    Delivers 24/7 without requiring active 24h conversation window.
                  </span>
                </div>

                <div
                  onClick={() => setNotifSettings({ ...notifSettings, sendMode: 'direct_text' })}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: `1.5px solid ${notifSettings.sendMode === 'direct_text' ? '#059669' : '#e2e8f0'}`,
                    background: notifSettings.sendMode === 'direct_text' ? '#ecfdf5' : '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#1e293b' }}>
                      Direct Text Messages
                    </span>
                  </div>
                  <span style={{ fontSize: '12px', color: '#64748b' }}>
                    Formats text messages directly (requires 24h customer window).
                  </span>
                </div>
              </div>
            </div>

            {/* Template & Trigger Options Section */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', opacity: notifSettings.enabled ? 1 : 0.5, pointerEvents: notifSettings.enabled ? 'auto' : 'none' }}>
              {/* Trigger 1: Task Assigned to Team Member */}
              <div
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: notifSettings.notifyAssigneeOnCreate ? '10px' : '0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
                    <input
                      type="checkbox"
                      checked={notifSettings.notifyAssigneeOnCreate}
                      onChange={(e) => setNotifSettings({ ...notifSettings, notifyAssigneeOnCreate: e.target.checked })}
                      style={{ accentColor: '#059669', width: '16px', height: '16px' }}
                    />
                    <div>
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#1e293b' }}>
                        1. Task Assigned Alert (To Team Member)
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>
                        Send WhatsApp notification with task details to the assigned member&apos;s phone.
                      </div>
                    </div>
                  </label>
                </div>

                {notifSettings.notifyAssigneeOnCreate && notifSettings.sendMode === 'template' && (
                  <div style={{ marginTop: '8px', paddingLeft: '24px' }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                      Template for Task Assignment
                    </label>
                    <CustomDropdown
                      value={notifSettings.assignedTemplateId}
                      onChange={(e) => {
                        const tpl = approvedTemplates.find((t) => t._id === e.target.value);
                        setNotifSettings({
                          ...notifSettings,
                          assignedTemplateId: e.target.value,
                          assignedTemplateName: tpl ? tpl.name : ''
                        });
                      }}
                      options={[
                        { value: '', label: '-- Use Default Task Template / Direct Format --' },
                        ...approvedTemplates.map((t) => ({
                          value: t._id,
                          label: `${t.name} (${t.language || 'en'})`
                        }))
                      ]}
                      placeholder="Select template..."
                      style={{ width: '100%' }}
                    />
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                      Parameters passed: <code>{`{{1}}`} Assignee Name, {`{{2}}`} Task ID, {`{{3}}`} Title, {`{{4}}`} Due Date, {`{{5}}`} Priority, {`{{6}}`} Owner Name</code>
                    </div>
                  </div>
                )}
              </div>

              {/* Trigger 2: Task Completed by Team Member */}
              <div
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: notifSettings.notifyOwnerOnComplete ? '10px' : '0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
                    <input
                      type="checkbox"
                      checked={notifSettings.notifyOwnerOnComplete}
                      onChange={(e) => setNotifSettings({ ...notifSettings, notifyOwnerOnComplete: e.target.checked })}
                      style={{ accentColor: '#059669', width: '16px', height: '16px' }}
                    />
                    <div>
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#1e293b' }}>
                        2. Task Completed Alert (To Owner)
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>
                        Send WhatsApp notification to the owner when any team member marks a task as completed.
                      </div>
                    </div>
                  </label>
                </div>

                {notifSettings.notifyOwnerOnComplete && notifSettings.sendMode === 'template' && (
                  <div style={{ marginTop: '8px', paddingLeft: '24px' }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                      Template for Task Completion
                    </label>
                    <CustomDropdown
                      value={notifSettings.completedTemplateId}
                      onChange={(e) => {
                        const tpl = approvedTemplates.find((t) => t._id === e.target.value);
                        setNotifSettings({
                          ...notifSettings,
                          completedTemplateId: e.target.value,
                          completedTemplateName: tpl ? tpl.name : ''
                        });
                      }}
                      options={[
                        { value: '', label: '-- Use Default Completion Template / Direct Format --' },
                        ...approvedTemplates.map((t) => ({
                          value: t._id,
                          label: `${t.name} (${t.language || 'en'})`
                        }))
                      ]}
                      placeholder="Select template..."
                      style={{ width: '100%' }}
                    />
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                      Parameters passed: <code>{`{{1}}`} Owner Name, {`{{2}}`} Task ID, {`{{3}}`} Title, {`{{4}}`} Completed By Name, {`{{5}}`} Completed Timestamp</code>
                    </div>
                  </div>
                )}
              </div>

              {/* Trigger 3: Task Overdue Alert */}
              <div
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: notifSettings.notifyOwnerOnOverdue ? '10px' : '0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
                    <input
                      type="checkbox"
                      checked={notifSettings.notifyOwnerOnOverdue}
                      onChange={(e) => setNotifSettings({ ...notifSettings, notifyOwnerOnOverdue: e.target.checked })}
                      style={{ accentColor: '#059669', width: '16px', height: '16px' }}
                    />
                    <div>
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#1e293b' }}>
                        3. Task Overdue Alert (To Owner)
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>
                        Notify owner via WhatsApp when a pending task passes its due date.
                      </div>
                    </div>
                  </label>
                </div>

                {notifSettings.notifyOwnerOnOverdue && notifSettings.sendMode === 'template' && (
                  <div style={{ marginTop: '8px', paddingLeft: '24px' }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                      Template for Overdue Task
                    </label>
                    <CustomDropdown
                      value={notifSettings.overdueTemplateId}
                      onChange={(e) => {
                        const tpl = approvedTemplates.find((t) => t._id === e.target.value);
                        setNotifSettings({
                          ...notifSettings,
                          overdueTemplateId: e.target.value,
                          overdueTemplateName: tpl ? tpl.name : ''
                        });
                      }}
                      options={[
                        { value: '', label: '-- Use Default Overdue Template / Direct Format --' },
                        ...approvedTemplates.map((t) => ({
                          value: t._id,
                          label: `${t.name} (${t.language || 'en'})`
                        }))
                      ]}
                      placeholder="Select template..."
                      style={{ width: '100%' }}
                    />
                  </div>
                )}
              </div>

              {/* Owner Notification Phone Resolution Card */}
              <div
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#f1f5f9'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Smartphone size={15} color="#059669" /> Owner Notification WhatsApp Number
                  </label>
                  {ownerProfilePhone && (
                    <button
                      type="button"
                      onClick={() => setNotifSettings({ ...notifSettings, customOwnerPhone: ownerProfilePhone })}
                      style={{
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: '#e0f2fe',
                        border: '1px solid #bae6fd',
                        color: '#0369a1',
                        cursor: 'pointer',
                        fontSize: '11px',
                        fontWeight: 600
                      }}
                      title="Use the phone number from your profile account details"
                    >
                      Use Profile Phone: {ownerProfilePhone}
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  placeholder={ownerProfilePhone ? `Default: ${ownerProfilePhone}` : 'e.g. +919876543210 (with country code)'}
                  value={notifSettings.customOwnerPhone}
                  onChange={(e) => setNotifSettings({ ...notifSettings, customOwnerPhone: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#ffffff',
                    border: '1px solid rgba(0,0,0,0.15)',
                    color: '#1e293b',
                    fontSize: '13.5px',
                    outline: 'none'
                  }}
                />
                <span style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                  {ownerProfilePhone
                    ? `Leave empty to automatically use your profile account phone (${ownerProfilePhone}).`
                    : 'Enter the WhatsApp number where you want completion and overdue alerts delivered.'}
                </span>
              </div>
            </div>
          </>
        )}

            {/* Modal Footer Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '22px' }}>
              <button
                type="button"
                onClick={() => setIsNotifModalOpen(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '8px',
                  background: '#f1f5f9',
                  border: '1px solid rgba(0,0,0,0.08)',
                  color: '#475569',
                  cursor: 'pointer',
                  fontSize: '13.5px',
                  fontWeight: 500
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNotificationSettings}
                disabled={notifSaving}
                style={{
                  padding: '9px 22px',
                  borderRadius: '8px',
                  background: 'var(--accent-primary, #1e4d3b)',
                  border: 'none',
                  color: '#ffffff',
                  fontWeight: 600,
                  cursor: notifSaving ? 'not-allowed' : 'pointer',
                  fontSize: '13.5px',
                  boxShadow: '0 2px 6px rgba(30, 77, 59, 0.25)'
                }}
              >
                {notifSaving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
