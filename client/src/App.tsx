import React, { Profiler, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { io } from 'socket.io-client';
import { onReactRenderPerf } from './utils/perfMonitor';
import {
  Bell,
  Star,
  Flag,
  MessageSquare,
  Users,
  Settings as SettingsIcon,
  UserPlus,
  Search,
  Send,
  Edit,
  Trash2,
  Check,
  ShoppingBag,
  Package,
  CheckCheck,
  AlertTriangle,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  RefreshCw,
  CheckSquare,
  Square,
  Info,
  X,
  FileText,
  Paperclip,
  LogOut,
  Layers,
  Cpu,
  User,
  Compass,
  CheckCircle,
  CheckCircle2,
  Clock,
  AlertOctagon,
  FileCode,
  Image,
  Headphones,
  MessageCircle,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  FileSpreadsheet,
  Building,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  ArrowDown,
  Menu,
  Sparkles,
  Mail,
  Download,
  Upload,
  LayoutDashboard,
  Megaphone,
  BarChart2
} from 'lucide-react';
const BulkSender = React.lazy(() => import('./BulkSender'));
const BusinessProfile = React.lazy(() => import('./BusinessProfile'));
const WorkflowsPanel = React.lazy(() => import('./modules/workflows/panels/WorkflowsPanel'));
const FlowsPanel = React.lazy(() => import('./components/Flows/FlowsPanel').then(m => ({ default: m.FlowsPanel })));
const SendFlowModal = React.lazy(() => import('./components/Flows/SendFlowModal').then(m => ({ default: m.SendFlowModal })));
const AiNodePanel = React.lazy(() => import('./components/AiNodePanel').then(m => ({ default: m.AiNodePanel })));
const DashboardPanel = React.lazy(() => import('./components/DashboardPanel').then(m => ({ default: m.DashboardPanel })));
const AdsResponsesPage = React.lazy(() => import('./components/AdsResponses/AdsResponsesPage'));
const TemplateInsightsModal = React.lazy(() => import('./components/TemplateInsightsModal').then(m => ({ default: m.TemplateInsightsModal })));
const WhatsAppOnboarding = React.lazy(() => import('./pages/WhatsAppOnboarding'));


import { CustomDropdown } from './components/CustomDropdown';
import { CustomFieldFilterBar } from './components/CustomFieldFilterBar';
import { CircularUploadProgress } from './components/common/CircularUploadProgress';
import { seedClientCache } from './utils/clientCache';
import type { ActiveCallData } from './components/TeamCallModal';
import type { Product } from './components/CatalogPanel';

const CatalogPanel = React.lazy(() => import('./components/CatalogPanel').then(m => ({ default: m.CatalogPanel })));
const TeamChatsPanel = React.lazy(() => import('./components/TeamChatsPanel').then(m => ({ default: m.TeamChatsPanel })));
const TasksPanel = React.lazy(() => import('./components/TasksPanel').then(m => ({ default: m.TasksPanel })));
const VoiceAssistantPanel = React.lazy(() => import('./components/VoiceAssistantPanel').then(m => ({ default: m.VoiceAssistantPanel })));
const TeamCallModal = React.lazy(() => import('./components/TeamCallModal').then(m => ({ default: m.TeamCallModal })));
const EmailsPanel = React.lazy(() => import('./components/emails/EmailsPanel').then(m => ({ default: m.EmailsPanel })));
const GroupsPanel = React.lazy(() => import('./components/groups/GroupsPanel').then(m => ({ default: m.GroupsPanel })));
const CatalogMessageBuilder = React.lazy(() => import('./components/CatalogMessageBuilder').then(m => ({ default: m.CatalogMessageBuilder })));
const SPMBuilder = React.lazy(() => import('./components/SPMBuilder').then(m => ({ default: m.SPMBuilder })));
const MPMBuilder = React.lazy(() => import('./components/MPMBuilder').then(m => ({ default: m.MPMBuilder })));
const ProductCarouselBuilder = React.lazy(() => import('./components/ProductCarouselBuilder').then(m => ({ default: m.ProductCarouselBuilder })));
const OrderListModal = React.lazy(() => import('./components/OrderListModal').then(m => ({ default: m.OrderListModal })));
const MPMSectionListModal = React.lazy(() => import('./components/MPMSectionListModal').then(m => ({ default: m.MPMSectionListModal })));

const API_BASE = (import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const SERVER_BASE = API_BASE.replace(/\/api\/?$/, '');
const ENFORCE_STRICT_VERIFICATION = import.meta.env.VITE_ENFORCE_STRICT_VERIFICATION === 'true';

const formatMetaError = (errorMsg?: string) => {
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

interface AuthTranslation {
  body_base: string;
  body_sec: string;
  footer: (mins: number) => string;
  button: string;
}

const AUTH_TRANSLATIONS: Record<string, AuthTranslation> = {
  en_US: {
    body_base: '{{1}} is your verification code.',
    body_sec: '{{1}} is your verification code. For your security, do not share this code.',
    footer: (mins: number) => `Expires in ${mins} minutes.`,
    button: 'Copy code'
  },
  en_IN: {
    body_base: '{{1}} is your verification code.',
    body_sec: '{{1}} is your verification code. For your security, do not share this code.',
    footer: (mins: number) => `Expires in ${mins} minutes.`,
    button: 'Copy code'
  },
  gu: {
    body_base: '{{1}} એ તમારો ખાતરીનો કોડ છે.',
    body_sec: '{{1}} એ તમારો ખાતરીનો કોડ છે. તમારી સુરક્ષા માટે, આ કોડ કોઈની સાથે શેર કરશો નહિ.',
    footer: (mins: number) => `${mins} મિનિટમાં સમય પૂરો થશે.`,
    button: 'કોડ કોપી કરો'
  },
  hi: {
    body_base: '{{1}} आपका वेरिफ़िकेशन कोड है.',
    body_sec: '{{1}} आपका वेरिफ़िकेशन कोड है. अपनी सुरक्षा के लिए, इस कोड को किसी के साथ शेयर न करें.',
    footer: (mins: number) => `${mins} मिनट में समय-सीमा समाप्त हो जाएगी.`,
    button: 'कोड कॉपी करें'
  },
  pa: {
    body_base: '{{1}} ਤੁਹਾਡਾ ਵੈਰੀਫਿਕੇਸ਼ਨ ਕੋਡ ਹੈ।',
    body_sec: '{{1}} ਤੁਹਾਡਾ ਵੈਰੀਫਿਕੇਸ਼ਨ ਕੋਡ ਹੈ। ਆਪਣੀ ਸੁਰੱਖਿਆ ਲਈ, ਇਹ ਕੋਡ ਕਿਸੇ ਨਾਲ ਸਾਂਝਾ ਨਾ ਕਰੋ।',
    footer: (mins: number) => `${mins} ਮਿੰਟਾਂ ਵਿੱਚ ਮਿਆਦ ਖਤม ਹੋ ਜਾਵੇਗੀ।`,
    button: 'ਕੋਡ ਕਾਪੀ ਕਰੋ'
  },
  ta: {
    body_base: '{{1}} என்பது உங்களது சரிபார்ப்புக் குறியீடு ஆகும்.',
    body_sec: '{{1}} என்பது உங்களது சரிபார்ப்புக் குறியீடு ஆகும். உங்கள் பாதுகாப்புக்காக, இந்தக் குறியீட்டை யாருடனும் பகிர வேண்டாம்.',
    footer: (mins: number) => `${mins} நிமிடங்களில் காலாவதியாகிவிடும்.`,
    button: 'குறியீட்டை நகலெடு'
  },
  te: {
    body_base: '{{1}} అనేది మీ ధృవీకరణ కోడ్.',
    body_sec: '{{1}} అనేది మీ ధృవీకరణ కోడ్. మీ భద్రత కోసం, ఈ కోడ్‌ను ఎవరితోనూ భాగస్వామ్యం చేయవద్దు.',
    footer: (mins: number) => `${mins} నిమిషాల్లో గడువు ముగుస్తుంది.`,
    button: 'కోడ్‌ను కాపీ చేయండి'
  },
  mr: {
    body_base: '{{1}} हा तुमचा पडताळणी कोड आहे.',
    body_sec: '{{1}} हा तुमचा पडताळणी कोड आहे. तुमच्या सुरक्षिततेसाठी, हा कोड कोणासोबतही शेअर करू नका.',
    footer: (mins: number) => `${mins} मिनिटांत मुदत संपेल.`,
    button: 'कोड कॉपी करा'
  },
  ml: {
    body_base: '{{1}} എന്നത് നിങ്ങളുടെ സ്ഥിരീകരണ കോഡ് ആണ്.',
    body_sec: '{{1}} എന്നത് നിങ്ങളുടെ സ്ഥിരീകരണ കോഡ് ആണ്. നിങ്ങളുടെ സുരക്ഷയ്ക്കായി, ഈ കോഡ് ആരുമായും പങ്കിടരുത്.',
    footer: (mins: number) => `${mins} മിനിറ്റുകൾക്കുള്ളിൽ കാലഹരണപ്പെടും.`,
    button: 'കോഡ് പകർപ്പ് ചെയ്യുക'
  },
  kn: {
    body_base: '{{1}} ನಿಮ್ಮ ಪರಿಶೀಲನಾ ಕೋಡ್ ಆಗಿದೆ.',
    body_sec: '{{1}} ನಿಮ್ಮ ಪರಿಶೀಲನಾ ಕೋಡ್ ಆಗಿದೆ. ನಿಮ್ಮ ಸುರಕ್ಷತೆಗಾಗಿ, ಈ ಕೋಡ್ ಅನ್ನು ಯಾರೊಂದಿಗೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.',
    footer: (mins: number) => `${mins} ನಿಮಿಷಗಳಲ್ಲಿ ಅವಧಿ ಮುಗಿಯುತ್ತದೆ.`,
    button: 'ಕೋಡ್ ಕಾಪಿ ಮಾಡಿ'
  },
  bn: {
    body_base: '{{1}} হল আপনার ভেরিফিকেশন কোড।',
    body_sec: '{{1}} হল আপনার ভেরিফিকেশন কোড। আপনার সুরক্ষার জন্য, এই কোডটি কারো সাথে শেয়ার করবেন না।',
    footer: (mins: number) => `${mins} মিনিটের মধ্যে মেয়াদ শেষ হয়ে যাবে।`,
    button: 'কোড কপি করুন'
  },
  bn_IN: {
    body_base: '{{1}} হল আপনার ভেরিফিকেশন কোড।',
    body_sec: '{{1}} হল আপনার ভেরিফিকেশন কোড। আপনার সুরক্ষার জন্য, এই কোডটি কারো সাথে শেয়ার করবেন না।',
    footer: (mins: number) => `${mins} মিনিটের মধ্যে মেয়াদ শেষ হয়ে যাবে।`,
    button: 'কোড কপি করুন'
  }
};

const resolveFileUrl = (url?: string) => {
  if (!url) return '';
  // if (url.startsWith('http://') || url.startsWith('https://')) 
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  return `${API_BASE.replace('/api', '')}${url}`;
};

const handleDirectDownloadPdf = async (url: string, fileName: string) => {
  try {
    const res = await fetch(url, {
      headers: {
        'ngrok-skip-browser-warning': 'true'
      }
    });
    if (!res.ok) {
      throw new Error(`Fetch failed with status ${res.status}`);
    }
    const blob = await res.blob();
    const ext = (fileName || '').split('.').pop()?.toLowerCase();
    let mimeType = blob.type || 'application/octet-stream';
    if (ext === 'pdf') mimeType = 'application/pdf';
    else if (ext === 'xlsx' || ext === 'xls') mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    const fileBlob = new Blob([blob], { type: mimeType });
    const blobUrl = window.URL.createObjectURL(fileBlob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName || 'Document.pdf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(blobUrl);
  } catch (e) {
    console.error('Direct download failed:', e);
  }
};

const renderAvatarContent = (name: string) => {
  if (!name) return <User size={18} />;
  const isPhone = /^[0-9+\s\-()]+$/.test(name.trim());
  if (isPhone) {
    return <User size={18} />;
  }
  return name.substring(0, 2).toUpperCase();
};

const getTabIcon = (tab: string) => {
  switch (tab) {
    case 'explore': return <Compass size={14} style={{ marginRight: '6px' }} />;
    case 'all': return <Layers size={14} style={{ marginRight: '6px' }} />;
    case 'approved': return <CheckCircle2 size={14} style={{ marginRight: '6px' }} />;
    case 'pending': return <Clock size={14} style={{ marginRight: '6px' }} />;
    case 'draft': return <FileCode size={14} style={{ marginRight: '6px' }} />;
    case 'rejected': return <AlertOctagon size={14} style={{ marginRight: '6px' }} />;
    default: return null;
  }
};

// Interfaces
interface Contact {
  _id: string;
  name: string;
  phone: string;
  email?: string;
  tags?: string[];
  notes?: string;
  about?: string;
  isSaved?: boolean;
  lastActivity: string;
  unreadCount?: number;
  isStarred?: boolean;
  needsAction?: boolean;
  assignedAgentId?: string;
  automationPaused?: boolean;
  customAttributes?: Record<string, string>;
  lastMessage?: {
    _id?: string;
    metaMessageId?: string;
    content: string;
    direction: 'INCOMING' | 'OUTGOING';
    createdAt: string;
    type?: string;
    status?: string;
  } | null;
  callPermission?: {
    status: 'NOT_REQUESTED' | 'REQUEST_SENT' | 'GRANTED' | 'DECLINED' | 'FAILED';
    requestMethod?: 'INTERACTIVE' | 'TEMPLATE';
    phoneNumberId?: string;
    requestedAt?: string;
    respondedAt?: string;
    messageId?: string;
    templateName?: string;
    errorDetails?: string;
  };
}

interface Message {
  _id: string;
  metaMessageId?: string;
  contactPhone: string;
  direction: 'INCOMING' | 'OUTGOING';
  type: string;
  content: string;
  fileUrl?: string;
  fileName?: string;
  status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'PENDING' | 'UPLOADING';
  errorMessage?: string;
  senderType?: 'user' | 'contact' | 'external';
  source?: 'crm' | 'whatsapp' | 'external_tool';
  footer?: string;
  createdAt: string;
  senderName?: string;
  templateName?: string;
  isUploading?: boolean;
  uploadProgress?: number;
  uploadStatus?: string;
  header?: {
    type?: string;
    text?: string;
    url?: string;
  };
  buttons?: Array<{
    type?: string;
    text?: string;
    phoneNumber?: string;
    url?: string;
  }>;
}

interface Credentials {
  appId: string;
  appSecret: string;
  phoneNumberId: string;
  businessAccountId: string;
  accessToken: string;
  catalogId?: string;
}

interface Toast {
  show: boolean;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
}

export interface PredefinedTemplate {
  id: string;
  name: string;
  title: string;
  category: 'MARKETING' | 'UTILITY';
  language: string;
  type: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  tag?: string;
  body: string;
  headerText?: string;
  imageUrl?: string;
  parametersCount: number;
  buttons?: Array<{ type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER' | 'COPY_CODE'; text: string; url?: string; phoneNumber?: string }>;
}


const LocationCard = ({ location }: { location: any }) => {
  if (!location || typeof location.latitude !== 'number' || typeof location.longitude !== 'number') {
    return (
      <div style={{ padding: '12px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '8px', color: '#ef4444', fontSize: '13px' }}>
        📍 Malformed Location Data
      </div>
    );
  }

  const { latitude, longitude, name, address } = location;
  const googleMapsUrl = `https://www.google.com/maps?q=${latitude},${longitude}`;
  const iframeSrc = `https://maps.google.com/maps?q=${latitude},${longitude}&z=15&output=embed`;

  return (
    <div className="location-card" style={{
      width: '100%',
      maxWidth: '300px',
      borderRadius: '16px',
      overflow: 'hidden',
      background: 'rgba(30, 41, 59, 0.7)',
      border: '1px solid rgba(255, 255, 255, 0.08)',
      boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)',
      display: 'flex',
      flexDirection: 'column',
      marginTop: '4px',
      marginBottom: '4px'
    }}>
      <div style={{ width: '100%', height: '170px', position: 'relative', overflow: 'hidden' }}>
        <iframe
          title="Location Map"
          width="100%"
          height="100%"
          style={{ border: 0 }}
          src={iframeSrc}
          allowFullScreen
          loading="lazy"
        ></iframe>
      </div>

      <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '8px', textAlign: 'left' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
          <span style={{ fontSize: '16px', marginTop: '2px' }}>📍</span>
          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <span style={{ fontWeight: 600, fontSize: '14px', color: '#f3f4f6', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {name || 'Shared Location'}
            </span>
            {address && (
              <span style={{ fontSize: '12px', color: '#9ca3af', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {address}
              </span>
            )}
            <span style={{ fontSize: '11px', color: '#64748b', fontFamily: 'monospace', marginTop: '4px' }}>
              {latitude.toFixed(6)}, {longitude.toFixed(6)}
            </span>
          </div>
        </div>

        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            background: 'rgba(6, 182, 212, 0.15)',
            border: '1px solid rgba(6, 182, 212, 0.3)',
            borderRadius: '8px',
            color: '#06b6d4',
            padding: '8px 16px',
            fontSize: '13px',
            fontWeight: 600,
            textDecoration: 'none',
            textAlign: 'center',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            marginTop: '4px'
          }}
        >
          Open in Google Maps
        </a>
      </div>
    </div>
  );
};

function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'inbox' | 'ads-responses' | 'groups' | 'contacts' | 'emails' | 'templates' | 'settings' | 'bulk' | 'automation' | 'team' | 'team-chats' | 'business-profile' | 'catalog' | 'ai-node' | 'flows'>('inbox');
  const hasInitialTabSet = useRef(false);
  const [n8nSsoUrl, setN8nSsoUrl] = useState<string>('');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [expandedNotifId, setExpandedNotifId] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    return localStorage.getItem('sidebar_collapsed') === 'true';
  });

  const toggleSidebar = () => {
    if (window.innerWidth > 768) {
      const newState = !isSidebarCollapsed;
      setIsSidebarCollapsed(newState);
      localStorage.setItem('sidebar_collapsed', String(newState));
    }
  };

  // Auth State
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [currentUser, setCurrentUser] = useState<any>(JSON.parse(localStorage.getItem('user') || 'null'));
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // Admin & Onboarding View State
  const [isOnboardingView] = useState<boolean>(window.location.pathname.startsWith('/onboarding/whatsapp'));
  const [isAdminView, setIsAdminView] = useState<boolean>(window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/sadmin-login'));
  const [isSuperAdminPortal, setIsSuperAdminPortal] = useState<boolean>(window.location.pathname.startsWith('/sadmin-login'));
  const [adminExists, setAdminExists] = useState<boolean>(false);
  const [adminActiveTab, setAdminActiveTab] = useState<'users' | 'templates' | 'profile' | 'system-messages'>('users');

  if (isOnboardingView) {
    return (
      <React.Suspense fallback={
        <div style={{ minHeight: '100vh', background: '#020617', color: '#6366f1', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'sans-serif' }}>
          Loading WhatsApp Onboarding...
        </div>
      }>
        <WhatsAppOnboarding />
      </React.Suspense>
    );
  }

  // System Messages State (Super Admin & Active System Messages)
  const [systemMessages, setSystemMessages] = useState<any[]>([]);
  const [activeSystemMessages, setActiveSystemMessages] = useState<{
    expiry_warning: { title: string; content: string; phone?: string } | null;
    access_expired: { title: string; content: string; phone?: string } | null;
    whatsapp_prefills: Array<{ _id: string; title: string; content: string; phone?: string }>;
  }>({ expiry_warning: null, access_expired: null, whatsapp_prefills: [] });

  const [sysMsgPhone, setSysMsgPhone] = useState('');

  const [systemMessageSubTab, setSystemMessageSubTab] = useState<'all' | 'expiry_warning' | 'access_expired' | 'whatsapp_prefill'>('all');
  const [isSystemMessageModalOpen, setIsSystemMessageModalOpen] = useState(false);
  const [editingSystemMessage, setEditingSystemMessage] = useState<any | null>(null);
  const [sysMsgCategory, setSysMsgCategory] = useState<'expiry_warning' | 'access_expired' | 'whatsapp_prefill'>('expiry_warning');
  const [sysMsgTitle, setSysMsgTitle] = useState('');
  const [sysMsgContent, setSysMsgContent] = useState('');
  const [sysMsgIsActive, setSysMsgIsActive] = useState(true);
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [adminEditingUser, setAdminEditingUser] = useState<any | null>(null);
  const [isEditingUserModal, setIsEditingUserModal] = useState(false);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserPassword, setEditUserPassword] = useState('');
  const [editUserAccessStartDate, setEditUserAccessStartDate] = useState('');
  const [editUserAccessEndDate, setEditUserAccessEndDate] = useState('');
  const [editUserIsTimePeriodOver, setEditUserIsTimePeriodOver] = useState(false);

  // Soft Expiry Modal State
  const [expiryModalData, setExpiryModalData] = useState<{ title: string; message: string } | null>(null);

  // Super Admin Add User Modal State
  const [isAddUserModal, setIsAddUserModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserAccessStartDate, setNewUserAccessStartDate] = useState('');
  const [newUserAccessEndDate, setNewUserAccessEndDate] = useState('');
  const [newUserIsTimePeriodOver, setNewUserIsTimePeriodOver] = useState(false);

  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
  const [attachMenuSubView, setAttachMenuSubView] = useState<'main' | 'catalog'>('main');

  // Password Visibility States
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [showAuthConfirmPassword, setShowAuthConfirmPassword] = useState(false);
  const [showAdminProfilePassword, setShowAdminProfilePassword] = useState(false);
  const [showAdminProfileConfirmPassword, setShowAdminProfileConfirmPassword] = useState(false);
  const [showEditUserPassword, setShowEditUserPassword] = useState(false);
  const [showMetaAppSecret, setShowMetaAppSecret] = useState(false);
  const [showProfilePassword, setShowProfilePassword] = useState(false);
  const [showTeamPassword, setShowTeamPassword] = useState(false);
  const [showTeamConfirmPassword, setShowTeamConfirmPassword] = useState(false);

  // Chat Item Context Menu (Right Click & Double Click) State
  const [chatContextMenu, setChatContextMenu] = useState<{
    x: number;
    y: number;
    contact: any;
  } | null>(null);

  // Multi-Select Chats State in Inbox
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedChatPhones, setSelectedChatPhones] = useState<string[]>([]);
  const [isBulkOperating, setIsBulkOperating] = useState(false);

  // Chat & Bulk Actions Processing Loading State
  const [chatActionLoading, setChatActionLoading] = useState<{
    isLoading: boolean;
    title: string;
    subtitle?: string;
  }>({
    isLoading: false,
    title: '',
    subtitle: ''
  });

  useEffect(() => {
    const handleGlobalClick = () => setChatContextMenu(null);
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, []);

  // Auth Form Fields
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  // Profile Edit State
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
  const [isSubmittingProfile, setIsSubmittingProfile] = useState(false);

  // Templates State
  const [templates, setTemplates] = useState<any[]>([]);
  const [searchTemplateQuery, setSearchTemplateQuery] = useState('');
  const [activeTemplateTab, setActiveTemplateTab] = useState<'explore' | 'all' | 'approved' | 'pending' | 'draft' | 'rejected'>('all');
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<any | null>(null);
  const [predefinedTemplates, setPredefinedTemplates] = useState<any[]>([]);
  const [selectedPredefinedTemplate, setSelectedPredefinedTemplate] = useState<any | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<any | null>(null);
  const [previewSamples, setPreviewSamples] = useState<string[]>([]);
  const [insightsTemplate, setInsightsTemplate] = useState<any | null>(null);


  // Template Creation Form Fields
  const [templateName, setTemplateName] = useState('');
  const [templateCategory, setTemplateCategory] = useState('MARKETING');
  const [templateSubCategory, setTemplateSubCategory] = useState<'DEFAULT' | 'CALLING_PERMISSION_REQUEST'>('DEFAULT');
  const [selectedCallPermTemplateName, setSelectedCallPermTemplateName] = useState<string>('');
  const [templateLanguage, setTemplateLanguage] = useState('en_US');
  const [templateHeaderType, setTemplateHeaderType] = useState<'NONE' | 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT'>('NONE');
  const [templateHeaderText, setTemplateHeaderText] = useState('');
  const [templateHeaderFile, setTemplateHeaderFile] = useState<string | null>(null);
  const [templateHeaderFileName, setTemplateHeaderFileName] = useState('');
  const [templateBody, setTemplateBody] = useState('');
  const [templateFooter, setTemplateFooter] = useState('');
  const [templateButtonsType, setTemplateButtonsType] = useState<'NONE' | 'CTA' | 'QUICK_REPLIES' | 'ALL'>('NONE');
  const [templateButtons, setTemplateButtons] = useState<any[]>([]);
  const [bodySamples, setBodySamples] = useState<string[]>([]);
  const [headerSamples, setHeaderSamples] = useState<string[]>([]);
  const [templateParameterFormat, setTemplateParameterFormat] = useState<'named' | 'positional'>('positional');
  const [templateVariables, setTemplateVariables] = useState<any>({});
  const [authAddSecurityRecommendation, setAuthAddSecurityRecommendation] = useState<boolean>(true);
  const [authAddExpiryTime, setAuthAddExpiryTime] = useState<boolean>(true);
  const [authExpiryMinutes, setAuthExpiryMinutes] = useState<number>(10);
  const [authHasCustomTtl, setAuthHasCustomTtl] = useState<boolean>(false);
  const [authTtlSeconds, setAuthTtlSeconds] = useState<number>(600);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [isSyncingTemplates, setIsSyncingTemplates] = useState(false);
  const [showTemplateDropdown, setShowTemplateDropdown] = useState(false);

  // WhatsApp Catalog & Interactive Messaging Modals State
  const [showCatalogBuilderModal, setShowCatalogBuilderModal] = useState(false);
  const [showSPMBuilderModal, setShowSPMBuilderModal] = useState(false);
  const [showMPMBuilderModal, setShowMPMBuilderModal] = useState(false);
  const [showCarouselBuilderModal, setShowCarouselBuilderModal] = useState(false);
  const [showOrderListModal, setShowOrderListModal] = useState(false);
  const [activeMPMModalData, setActiveMPMModalData] = useState<{
    isOpen: boolean;
    headerText?: string;
    bodyText?: string;
    footerText?: string;
    sections: any[];
  }>({
    isOpen: false,
    sections: []
  });

  // Template Messaging sending flow
  const [isSendTemplateModalOpen, setIsSendTemplateModalOpen] = useState(false);
  const [sendingTemplate, setSendingTemplate] = useState<any | null>(null);
  const [sendTemplateBodyParams, setSendTemplateBodyParams] = useState<string[]>([]);
  const [sendTemplateHeaderParam, setSendTemplateHeaderParam] = useState<string>('');
  const [isSubmittingSendTemplate, setIsSubmittingSendTemplate] = useState(false);

  // WhatsApp Flows (Native Interactive Forms) State
  const [flowsViewMode, setFlowsViewMode] = useState<'chatbot' | 'native_forms'>('chatbot');
  const [isSendFlowModalOpen, setIsSendFlowModalOpen] = useState(false);

  // Notifications & Inbox Filters State
  const [notifications, setNotifications] = useState<any[]>([]);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [selectedNotifIds, setSelectedNotifIds] = useState<string[]>([]);
  const [isNotifSelectionMode, setIsNotifSelectionMode] = useState(false);
  const [inboxFilter, setInboxFilter] = useState<'all' | 'unread' | 'starred' | 'needsAction'>('all');
  const [inboxTagFilter, setInboxTagFilter] = useState<string>('');

  // Premium Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText: string;
    cancelText: string;
    type: 'danger' | 'warning' | 'info';
    onConfirm: (() => void) | null;
  }>({
    isOpen: false,
    title: 'Are you sure?',
    message: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    type: 'danger',
    onConfirm: null
  });

  const showConfirmModal = (options: {
    title?: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    type?: 'danger' | 'warning' | 'info';
    onConfirm: () => void;
  }) => {
    setConfirmModal({
      isOpen: true,
      title: options.title || 'Are you sure?',
      message: options.message,
      confirmText: options.confirmText || 'Confirm',
      cancelText: options.cancelText || 'Cancel',
      type: options.type || 'danger',
      onConfirm: options.onConfirm
    });
  };

  // Contacts State
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsPage, setContactsPage] = useState(1);
  const [contactsPagination, setContactsPagination] = useState<{ total: number; page: number; limit: number; totalPages: number; hasMore: boolean }>({ total: 0, page: 1, limit: 50, totalPages: 1, hasMore: false });
  const [isLoadingContacts, setIsLoadingContacts] = useState(false);
  const [activeChats, setActiveChats] = useState<Contact[]>(() => {
    try {
      const storedUser = localStorage.getItem('user');
      const userId = storedUser ? JSON.parse(storedUser)?._id : null;
      if (userId) {
        const cached = localStorage.getItem(`whatsapp_crm_chats_${userId}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.filter((c: any) => c && c.phone && !c.phone.includes('15556549046'));
          }
        }
      }
    } catch (e) {
      console.warn('Failed to parse cached activeChats from localStorage:', e);
    }
    return [];
  });
  const [serverSearchChatResults, setServerSearchChatResults] = useState<Contact[]>([]);
  const [isSearchingServerChats, setIsSearchingServerChats] = useState(false);
  const chatSearchDebounceRef = useRef<any>(null);
  const autoFetchNextTimeoutRef = useRef<any>(null);
  const [searchContactQuery, setSearchContactQuery] = useState('');

  // Infinite scroll & Loading states for chats & contacts
  const contactsObserverTarget = useRef<HTMLDivElement>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const lastContactsFilterKeyRef = useRef<string>('');
  const hasLoadedContactsOnceRef = useRef<boolean>(false);
  const isPrefetchingContactsRef = useRef<boolean>(false);
  const messagesCacheRef = useRef<Record<string, Message[]>>({});
  const messagesAbortRef = useRef<AbortController | null>(null);
  const startupSignatureRef = useRef<string>('');
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);

  const setCachedMessages = (phoneKey: string, msgs: Message[]) => {
    if (!phoneKey) return;
    const cache = messagesCacheRef.current;
    if (phoneKey in cache) {
      delete cache[phoneKey];
    } else {
      const keys = Object.keys(cache);
      while (keys.length >= 25) {
        const oldestKey = keys.shift();
        if (oldestKey) delete cache[oldestKey];
      }
    }
    cache[phoneKey] = msgs;
  };
  const lastSelectedPhoneRef = useRef<string>('');
  const activeUserIdRef = useRef<string | null>(null);
  const chatsOwnerIdRef = useRef<string | null>(null);
  const [, setChatsPage] = useState(1);
  const [hasMoreChats, setHasMoreChats] = useState(true);
  const [isLoadingChats, setIsLoadingChats] = useState(false);
  const [isLoadingMoreChats, setIsLoadingMoreChats] = useState(false);
  const [selectedContactTagFilter, setSelectedContactTagFilter] = useState<string>('');
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [pdfPreviewModal, setPdfPreviewModal] = useState<{ isOpen: boolean; url: string; fileName: string; contactName?: string; sentAt?: string } | null>(null);
  const [imagePreviewModal, setImagePreviewModal] = useState<{ isOpen: boolean; url: string; fileName: string; contactName?: string; sentAt?: string } | null>(null);
  const [showExpiryWarningModal, setShowExpiryWarningModal] = useState(false);
  const [expiryWarningDismissed, setExpiryWarningDismissed] = useState(false);

  // Custom Field Filtering & Grouping State
  const [availableCustomFieldKeys, setAvailableCustomFieldKeys] = useState<string[]>([]);
  // Contacts View Custom Filter & Grouping
  const [contactCustomFieldKey, setContactCustomFieldKey] = useState<string>('');
  const [contactCustomFieldValue, setContactCustomFieldValue] = useState<string>('');
  const [contactGroupByField, setContactGroupByField] = useState<string>('');
  const [collapsedContactGroups, setCollapsedContactGroups] = useState<Record<string, boolean>>({});
  // Chat Sidebar Custom Filter & Grouping
  const [chatCustomFieldKey, setChatCustomFieldKey] = useState<string>('');
  const [chatCustomFieldValue, setChatCustomFieldValue] = useState<string>('');
  const [chatGroupByField, setChatGroupByField] = useState<string>('');
  const [collapsedChatGroups, setCollapsedChatGroups] = useState<Record<string, boolean>>({});

  const fetchCustomFieldKeys = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/contacts/custom-field-keys`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.keys)) {
        setAvailableCustomFieldKeys(data.keys);
      }
    } catch (e) {
      console.warn('Failed to fetch custom field keys:', e);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      fetchCustomFieldKeys();
    }
  }, [token, fetchCustomFieldKeys]);

  const allDiscoveredKeys = React.useMemo(() => {
    const keySet = new Set<string>(availableCustomFieldKeys);
    (Array.isArray(contacts) ? contacts : []).forEach(c => {
      if (c && c.customAttributes) {
        const entries = c.customAttributes instanceof Map ? Array.from(c.customAttributes.entries()) : Object.entries(c.customAttributes);
        entries.forEach(([k]) => { if (k) keySet.add(k); });
      }
    });
    (Array.isArray(activeChats) ? activeChats : []).forEach(c => {
      if (c && c.customAttributes) {
        const entries = c.customAttributes instanceof Map ? Array.from(c.customAttributes.entries()) : Object.entries(c.customAttributes);
        entries.forEach(([k]) => { if (k) keySet.add(k); });
      }
    });
    return Array.from(keySet).sort();
  }, [availableCustomFieldKeys, contacts, activeChats]);

  // WhatsApp Calling States
  const [callingSettings, setCallingSettings] = useState<{
    status: 'ENABLED' | 'DISABLED';
    callIconVisibility: 'SHOW' | 'HIDE';
    callbackPermissionStatus: 'ENABLED' | 'DISABLED';
    callHours: {
      enabled: boolean;
      timezoneId: string;
      weeklyOperatingHours: { day: string; openTime: string; closeTime: string }[];
      holidaySchedule: { date: string; name: string; isClosed: boolean }[];
    };
    voicemail: {
      enabled: boolean;
      trigger: 'REJECT' | 'TIMEOUT' | 'BOTH';
      timeoutSeconds: number;
      announcementMediaId: string;
      announcementMediaUrl: string;
    };
    sip: {
      enabled: boolean;
      server: string;
      username: string;
      port: number;
      status: string;
    };
    callingRestriction: {
      isRestricted: boolean;
      reason: string;
      expiration: string | null;
    };
  }>({
    status: 'ENABLED',
    callIconVisibility: 'SHOW',
    callbackPermissionStatus: 'ENABLED',
    callHours: {
      enabled: false,
      timezoneId: 'Asia/Kolkata',
      weeklyOperatingHours: [
        { day: 'MONDAY', openTime: '0900', closeTime: '1800' },
        { day: 'TUESDAY', openTime: '0900', closeTime: '1800' },
        { day: 'WEDNESDAY', openTime: '0900', closeTime: '1800' },
        { day: 'THURSDAY', openTime: '0900', closeTime: '1800' },
        { day: 'FRIDAY', openTime: '0900', closeTime: '1800' }
      ],
      holidaySchedule: []
    },
    voicemail: {
      enabled: false,
      trigger: 'BOTH',
      timeoutSeconds: 30,
      announcementMediaId: '',
      announcementMediaUrl: ''
    },
    sip: {
      enabled: false,
      server: '',
      username: '',
      port: 5060,
      status: 'DISCONNECTED'
    },
    callingRestriction: {
      isRestricted: false,
      reason: '',
      expiration: null
    }
  });

  const [isLoadingCallingSettings, setIsLoadingCallingSettings] = useState(false);
  const [isSavingCallingSettings, setIsSavingCallingSettings] = useState(false);
  const [isSyncingCallingSettings, setIsSyncingCallingSettings] = useState(false);
  const [activeCallAlert, setActiveCallAlert] = useState<any>(null);

  // Internal Team Audio & Video Calling State
  const [activeTeamCall, setActiveTeamCall] = useState<ActiveCallData | null>(null);

  const handleStartTeamCall = async (conversationId: string, type: 'audio' | 'video', isRetry = false) => {
    try {
      const res = await fetch(`${API_BASE}/team-calls/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ conversationId, type })
      });
      const data = await res.json();
      if (!res.ok) {
        if (!isRetry && data.error?.includes('already in an active call')) {
          // Auto-clear orphaned call states and retry once
          await fetch(`${API_BASE}/team-calls/leave-all`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` }
          });
          return handleStartTeamCall(conversationId, type, true);
        }
        showToastMsg(data.error || 'Failed to start call', 'error');
        return;
      }
      setActiveTeamCall({
        callId: data.call._id,
        conversationId,
        conversationType: 'direct',
        type,
        caller: {
          id: currentUser._id,
          name: currentUser.name
        },
        role: 'caller',
        status: 'RINGING'
      });
    } catch (err: any) {
      showToastMsg('Failed to initiate team call', 'error');
    }
  };

  const handleJoinTeamCall = (callData: any) => {
    if (!callData) return;
    setActiveTeamCall({
      callId: callData.callId,
      conversationId: callData.conversationId,
      conversationType: callData.conversationType || 'group',
      conversationName: callData.conversationName,
      type: callData.type || 'audio',
      caller: callData.caller || { id: '', name: 'Team Member' },
      role: 'callee',
      status: 'RINGING'
    });
  };

  // WebRTC Media Stream & Connection References
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const [isCallMuted, setIsCallMuted] = useState(false);
  const [isCallSpeakerMuted, setIsCallSpeakerMuted] = useState(false);

  /**
   * Helper: Play remote audio stream with fallback dynamic audio element creation
   */
  const playRemoteAudio = (stream: MediaStream) => {
    try {
      let audioEl = remoteAudioRef.current || (document.getElementById('remoteWhatsAppAudio') as HTMLAudioElement);
      if (!audioEl) {
        audioEl = new Audio();
        audioEl.id = 'remoteWhatsAppAudio';
        audioEl.autoplay = true;
        document.body.appendChild(audioEl);
        remoteAudioRef.current = audioEl;
      }
      audioEl.srcObject = stream;
      audioEl.muted = isCallSpeakerMuted;
      audioEl.play().then(() => {
        console.log('[WebRTC] Remote WhatsApp audio playback started successfully');
      }).catch(err => {
        console.warn('[WebRTC] Audio playback warning (autoplay restriction):', err.message);
      });
    } catch (err: any) {
      console.error('[WebRTC] playRemoteAudio error:', err);
    }
  };

  /**
   * Cleanup active WebRTC media connection & local microphone tracks
   */
  const cleanupWebRTC = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        try { track.stop(); } catch (e) {}
      });
      localStreamRef.current = null;
    }
    if (peerConnectionRef.current) {
      try { peerConnectionRef.current.close(); } catch (e) {}
      peerConnectionRef.current = null;
    }
    const audioEl = remoteAudioRef.current || (document.getElementById('remoteWhatsAppAudio') as HTMLAudioElement);
    if (audioEl) {
      try {
        audioEl.srcObject = null;
        audioEl.pause();
      } catch (e) {}
    }
    setIsCallMuted(false);
    console.log('[WebRTC] Cleaned up media streams and RTCPeerConnection');
  };

  /**
   * Initialize WebRTC RTCPeerConnection with incoming SDP Offer & Monitor Connection States
   */
  const initializeWebRTCAndAnswer = async (sdpOfferString: string) => {
    cleanupWebRTC();

    if (!sdpOfferString) return null;

    try {
      console.log('[WebRTC] Initializing RTCPeerConnection for WhatsApp Call...');
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
          { urls: 'stun:stun3.l.google.com:19302' }
        ]
      });
      peerConnectionRef.current = pc;

      // Monitor connection state change
      pc.onconnectionstatechange = () => {
        console.log(`[WebRTC] Connection state changed: ${pc.connectionState}`);
        if (pc.connectionState === 'connected') {
          showToastMsg('WebRTC Audio Stream Connected! Media streaming active.', 'success');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          console.warn(`[WebRTC] Connection state notice: ${pc.connectionState}`);
        }
      };

      pc.oniceconnectionstatechange = () => {
        console.log(`[WebRTC] ICE Connection state: ${pc.iceConnectionState}`);
      };

      // Listen for remote audio track from customer
      pc.ontrack = (event) => {
        console.log('[WebRTC] Received remote audio track from WhatsApp customer:', event.track, event.streams);
        const stream = (event.streams && event.streams[0]) ? event.streams[0] : new MediaStream([event.track]);
        playRemoteAudio(stream);
      };

      // Capture local microphone media stream with VoIP optimizations
      try {
        const localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video: false
        });
        localStreamRef.current = localStream;
        localStream.getAudioTracks().forEach(track => {
          track.enabled = true;
          pc.addTrack(track, localStream);
        });
        console.log('[WebRTC] Added local microphone audio track to RTCPeerConnection');
      } catch (micErr: any) {
        console.warn('[WebRTC] Microphone access warning:', micErr.message);
        showToastMsg('Microphone access warning: Customer may not hear you.', 'warning');
      }

      // Set remote offer description
      await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: sdpOfferString }));

      // Create WebRTC SDP answer
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      console.log('[WebRTC] Generated WebRTC SDP Answer successfully');
      return answer.sdp;
    } catch (err: any) {
      console.error('[WebRTC] RTCPeerConnection setup error:', err);
      return null;
    }
  };

  /**
   * Initialize WebRTC RTCPeerConnection for outbound call and generate browser SDP offer
   */
  const initializeWebRTCOutboundOffer = async (): Promise<string | null> => {
    cleanupWebRTC();
    try {
      console.log('[WebRTC] Preparing RTCPeerConnection for outbound WhatsApp call...');
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
          { urls: 'stun:stun3.l.google.com:19302' },
          { urls: 'stun:stun4.l.google.com:19302' }
        ]
      });
      peerConnectionRef.current = pc;

      // Monitor connection state change
      pc.onconnectionstatechange = () => {
        console.log(`[WebRTC] Outbound connection state: ${pc.connectionState}`);
        if (pc.connectionState === 'connected') {
          showToastMsg('WebRTC Audio Stream Connected! Call is live.', 'success');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          console.warn(`[WebRTC] Connection state notice: ${pc.connectionState}`);
        }
      };

      pc.oniceconnectionstatechange = () => {
        console.log(`[WebRTC] ICE Connection state: ${pc.iceConnectionState}`);
      };

      // Listen for remote audio track from customer
      pc.ontrack = (event) => {
        console.log('[WebRTC] Received remote audio track from WhatsApp customer:', event.track, event.streams);
        const stream = (event.streams && event.streams[0]) ? event.streams[0] : new MediaStream([event.track]);
        playRemoteAudio(stream);
      };

      // Capture local microphone media stream with echo cancellation & noise suppression
      try {
        const localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video: false
        });
        localStreamRef.current = localStream;
        localStream.getAudioTracks().forEach(track => {
          track.enabled = true;
          pc.addTrack(track, localStream);
        });
        console.log('[WebRTC] Added local microphone audio track to outbound RTCPeerConnection');
      } catch (micErr: any) {
        console.error('[WebRTC] Microphone access error:', micErr);
        showToastMsg('Microphone permission required! Please allow microphone access in browser.', 'error');
      }

      // Create WebRTC SDP offer
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);

      // Wait up to 800ms for ICE candidates to be gathered into localDescription
      await new Promise<void>((resolve) => {
        if (pc.iceGatheringState === 'complete') {
          resolve();
          return;
        }
        const onGatheringChange = () => {
          if (pc.iceGatheringState === 'complete') {
            pc.removeEventListener('icegatheringstatechange', onGatheringChange);
            resolve();
          }
        };
        pc.addEventListener('icegatheringstatechange', onGatheringChange);
        setTimeout(() => {
          pc.removeEventListener('icegatheringstatechange', onGatheringChange);
          resolve();
        }, 800);
      });

      const offerSdp = pc.localDescription?.sdp || offer.sdp || null;
      console.log('[WebRTC] Generated outbound WebRTC SDP offer with candidates');
      return offerSdp;
    } catch (err: any) {
      console.warn('[WebRTC] Browser offer generation failed, backend will generate fallback offer:', err.message);
      return null;
    }
  };

  const fetchCallingSettings = async () => {
    if (!token) return;
    setIsLoadingCallingSettings(true);
    try {
      const res = await fetch(`${API_BASE}/calling/settings`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data) {
        setCallingSettings(prev => ({ ...prev, ...data }));
      }
    } catch (err: any) {
      console.error('Fetch calling settings failed:', err);
    } finally {
      setIsLoadingCallingSettings(false);
    }
  };

  useEffect(() => {
    if (token) fetchCallingSettings();
  }, [token]);

  const saveCallingSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsSavingCallingSettings(true);
    try {
      const res = await fetch(`${API_BASE}/calling/settings`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(callingSettings)
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('WhatsApp Calling settings saved & updated on Meta Graph API!', 'success');
        if (data.settings) setCallingSettings(prev => ({ ...prev, ...data.settings }));
      } else {
        showToastMsg(data.error || 'Failed to update Meta Calling settings', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Calling settings save error', 'error');
    } finally {
      setIsSavingCallingSettings(false);
    }
  };

  const syncCallingSettingsFromMeta = async () => {
    if (!token) return;
    setIsSyncingCallingSettings(true);
    try {
      const res = await fetch(`${API_BASE}/calling/sync`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.settings) {
        setCallingSettings(prev => ({ ...prev, ...data.settings }));
        showToastMsg('Calling settings synchronized with Meta Graph API!', 'success');
      } else {
        showToastMsg(data.error || 'Sync failed', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Sync error', 'error');
    } finally {
      setIsSyncingCallingSettings(false);
    }
  };

  // Call Permission States & Handlers
  const [isCallPermissionModalOpen, setIsCallPermissionModalOpen] = useState(false);
  const [isRequestingCallPermission, setIsRequestingCallPermission] = useState(false);
  const [isCheckingWindow, setIsCheckingWindow] = useState(false);
  const [callPermissionWindowInfo, setCallPermissionWindowInfo] = useState<{
    status: 'OPEN' | 'CLOSED';
    isOpen: boolean;
    lastIncomingAt?: string | null;
    hoursRemaining?: number;
    recommendedMethod: 'INTERACTIVE' | 'TEMPLATE';
  } | null>(null);
  const [callPermissionCustomText, setCallPermissionCustomText] = useState(
    'We would like to call you on WhatsApp to discuss your inquiry. Please tap Accept if you are ready to receive our call.'
  );
  const [isInitiatingWhatsAppCallLoading, setIsInitiatingWhatsAppCallLoading] = useState(false);

  const fetchCustomerWindow = async (phone: string) => {
    if (!token || !phone) return;
    try {
      setIsCheckingWindow(true);
      const res = await fetch(`${API_BASE}/calling/permission/status?phone=${encodeURIComponent(phone)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        if (data.customerServiceWindow) {
          setCallPermissionWindowInfo(data.customerServiceWindow);
        }
        if (data.permission) {
          setSelectedContact(prev => prev ? { ...prev, callPermission: data.permission } : null);
          setContacts(prev => prev.map(c => (c.phone === phone || c.phone === phone.replace('+', '')) ? { ...c, callPermission: data.permission } : c));
          setActiveChats(prev => prev.map(c => (c.phone === phone || c.phone === phone.replace('+', '')) ? { ...c, callPermission: data.permission } : c));
        }
      }
    } catch (e) {
      console.error('Failed to fetch customer service window & permission status', e);
    } finally {
      setIsCheckingWindow(false);
    }
  };

  const handleOpenCallPermissionModal = () => {
    if (!selectedContact?.phone) {
      showToastMsg('Select a contact first', 'warning');
      return;
    }
    const approvedCallPerms = templates.filter(t => {
      const isApproved = (t.metaStatus || t.status) === 'APPROVED';
      const comps = Array.isArray(t.components) ? t.components : [];
      const hasCallPermComp = comps.some((c: any) => c.type === 'call_permission_request' || c.type === 'CALL_PERMISSION_REQUEST');
      return isApproved && (t.subCategory === 'CALLING_PERMISSION_REQUEST' || t.type === 'CALL_PERMISSION' || hasCallPermComp);
    });
    if (approvedCallPerms.length > 0 && !selectedCallPermTemplateName) {
      setSelectedCallPermTemplateName(approvedCallPerms[0].name);
    }
    setIsCallPermissionModalOpen(true);
    fetchCustomerWindow(selectedContact.phone);
  };

  const handleSendCallPermissionRequest = async () => {
    if (!token || !selectedContact?.phone) return;
    try {
      setIsRequestingCallPermission(true);
      const isWindowOpen = callPermissionWindowInfo?.isOpen;

      const payload: any = {
        phone: selectedContact.phone
      };

      if (isWindowOpen) {
        payload.customBodyText = callPermissionCustomText;
      } else {
        const approvedCallPerms = templates.filter(t => {
          const isApproved = (t.metaStatus || t.status) === 'APPROVED';
          const comps = Array.isArray(t.components) ? t.components : [];
          const hasCallPermComp = comps.some((c: any) => c.type === 'call_permission_request' || c.type === 'CALL_PERMISSION_REQUEST');
          return isApproved && (t.subCategory === 'CALLING_PERMISSION_REQUEST' || t.type === 'CALL_PERMISSION' || hasCallPermComp);
        });

        const chosenTemplateName = selectedCallPermTemplateName || approvedCallPerms[0]?.name;
        if (!chosenTemplateName) {
          showToastMsg('Please select or create an approved Calling Permission template first.', 'warning');
          setIsRequestingCallPermission(false);
          return;
        }
        payload.templateName = chosenTemplateName;
      }

      const res = await fetch(`${API_BASE}/calling/permission/request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      const permObj = data.callPermission || data.contact?.callPermission;
      if (res.ok && (permObj || data.status === 'success' || data.status === 'REQUEST_SENT' || data.status === 'ALREADY_GRANTED')) {
        const finalPerm = permObj || { status: data.permissionStatus || 'REQUEST_SENT', requestedAt: new Date() };
        setSelectedContact(prev => prev ? { ...prev, callPermission: finalPerm } : null);
        const cleanPhone = (selectedContact.phone || '').replace(/\D/g, '');
        setContacts(prev => prev.map(c => {
          const cClean = (c.phone || '').replace(/\D/g, '');
          return (c.phone === selectedContact.phone || cClean === cleanPhone) ? { ...c, callPermission: finalPerm } : c;
        }));
        setActiveChats(prev => prev.map(c => {
          const cClean = (c.phone || '').replace(/\D/g, '');
          return (c.phone === selectedContact.phone || cClean === cleanPhone) ? { ...c, callPermission: finalPerm } : c;
        }));
        if (data.message && typeof data.message === 'object') {
          setMessages(prev => {
            const exists = prev.some(m => (data.message._id && m._id === data.message._id) || (data.message.metaMessageId && m.metaMessageId === data.message.metaMessageId));
            if (exists) return prev;
            const next = [...prev, data.message];
            if (cleanPhone) messagesCacheRef.current[cleanPhone] = next;
            return next;
          });
        }
        fetchMessages(selectedContact.phone);
        showToastMsg(
          data.message || (data.status === 'ALREADY_GRANTED' ? 'Customer has already approved permanent call permission!' : 'Call permission request sent to customer!'),
          'success'
        );
        setIsCallPermissionModalOpen(false);
      } else {
        showToastMsg(data.error || 'Failed to send call permission request', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Call permission request failed', 'error');
    } finally {
      setIsRequestingCallPermission(false);
    }
  };

  const handleInitiateWhatsAppCall = async (phone: string) => {
    if (!token || !phone) return;
    const permStatus = selectedContact?.callPermission?.status || 'NOT_REQUESTED';

    if (permStatus !== 'GRANTED') {
      handleOpenCallPermissionModal();
      showToastMsg(
        permStatus === 'REQUEST_SENT'
          ? 'Call permission request is pending customer acceptance.'
          : permStatus === 'DECLINED'
          ? 'Customer has declined call permission. Request permission again before calling.'
          : 'Meta WhatsApp Calling permission required before placing a call.',
        'warning'
      );
      return;
    }

    try {
      setIsInitiatingWhatsAppCallLoading(true);
      showToastMsg('Initiating WhatsApp business call...', 'info');

      // 1. Prepare local WebRTC RTCPeerConnection and generate browser offer
      const browserOffer = await initializeWebRTCOutboundOffer();

      // 2. Send initiation request to CRM backend
      const res = await fetch(`${API_BASE}/calling/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ phone, sdpOffer: browserOffer })
      });
      const data = await res.json();
      if (res.ok && (data.success || data.status === 'success')) {
        const callId = data.callId || data.call?.wacid || data.call?.internalCallId;
        showToastMsg(`WhatsApp Call Initiated! Call ID: ${callId}`, 'success');

        // Apply SDP answer if returned immediately
        if (data.sdpAnswer && peerConnectionRef.current && peerConnectionRef.current.signalingState === 'have-local-offer') {
          console.log('[WebRTC] Setting Remote Description from immediate SDP Answer');
          await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: data.sdpAnswer }))
            .catch(err => console.warn('[WebRTC] Remote description error:', err));
        }

        // Set active call alert so the agent has in-call UI (end call, mute, status)
        setActiveCallAlert({
          call: data.call,
          contact: selectedContact,
          role: 'caller',
          status: 'RINGING'
        });
      } else {
        if (data.code === 138006 || data.error?.includes('138006') || data.error?.toLowerCase().includes('permission')) {
          handleOpenCallPermissionModal();
          showToastMsg(data.error || 'No approved call permission found (Error 138006). Please request permission.', 'error');
        } else {
          showToastMsg(data.error || 'Failed to initiate WhatsApp call', 'error');
        }
        cleanupWebRTC();
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Call initiation error', 'error');
      cleanupWebRTC();
    } finally {
      setIsInitiatingWhatsAppCallLoading(false);
    }
  };

  // Contact Form Fields
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [pendingTemplateActionAfterContactSave, setPendingTemplateActionAfterSave] = useState(false);
  const [contactTags, setContactTags] = useState('');

  const [settings, setSettings] = useState<Credentials>({
    appId: '',
    appSecret: '',
    phoneNumberId: '',
    businessAccountId: '',
    accessToken: '',
    catalogId: ''
  });
  const [showAccessToken, setShowAccessToken] = useState(false);
  const [isVerifyingSettings, setIsVerifyingSettings] = useState(false);
  const [apiKey, setApiKey] = useState<string>('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [isRegeneratingApiKey, setIsRegeneratingApiKey] = useState(false);

  // Inbox / Chat State
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const selectedContactRef = useRef<Contact | null>(null);
  useEffect(() => {
    selectedContactRef.current = selectedContact;
  }, [selectedContact]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeChatUnreadCount, setActiveChatUnreadCount] = useState<number>(0);
  const [firstUnreadMessageId, setFirstUnreadMessageId] = useState<string | null>(null);
  const [typingMessage, setTypingMessage] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');

  // Share Contact Card states
  const [isShareContactModalOpen, setIsShareContactModalOpen] = useState(false);
  const [shareContactSearchQuery, setShareContactSearchQuery] = useState('');
  const [selectedContactsToShare, setSelectedContactsToShare] = useState<Contact[]>([]);

  // Catalog Product Modal states
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [syncedProducts] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedProductsList, setSelectedProductsList] = useState<Product[]>([]);
  const [productMessageType, setProductMessageType] = useState<'SINGLE' | 'MULTI' | 'CATALOG_LINK'>('MULTI');
  const [productSendFormat, setProductSendFormat] = useState<'INTERACTIVE' | 'NORMAL_TEXT'>('INTERACTIVE');
  const [productMessageText, setProductMessageText] = useState('');
  const [productMessageHeader, setProductMessageHeader] = useState('');
  const [productMessageFooter, setProductMessageFooter] = useState('');
  const [isLoadingProductsModal] = useState(false);

  // New Chat Search Panel States
  const [showNewChatSearch, setShowNewChatSearch] = useState(false);
  const [newChatSearchQuery, setNewChatSearchQuery] = useState('');
  const [newChatSearchResults, setNewChatSearchResults] = useState<Contact[]>([]);
  const [isVerifyingNumber, setIsVerifyingNumber] = useState(false);
  const [verifiedNumberResult, setVerifiedNumberResult] = useState<Contact | null>(null);
  const searchTimeoutRef = useRef<any>(null);

  // Chat Search States
  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearchQuery, setMsgSearchQuery] = useState('');
  const [msgSearchResults, setMsgSearchResults] = useState<Message[]>([]);
  const [msgSearchIndex, setMsgSearchIndex] = useState(-1);

  useEffect(() => {
    setMsgSearchOpen(false);
    setMsgSearchQuery('');
    setMsgSearchResults([]);
    setMsgSearchIndex(-1);
    setActiveChatUnreadCount(0);
    setFirstUnreadMessageId(null);
  }, [selectedContact]);

  const handleMsgSearchChange = (query: string) => {
    setMsgSearchQuery(query);
    if (!query.trim()) {
      setMsgSearchResults([]);
      setMsgSearchIndex(-1);
      return;
    }

    const searchLower = query.toLowerCase();
    const matches = messages.filter((m) => m.content && m.content.toLowerCase().includes(searchLower));
    setMsgSearchResults(matches);

    if (matches.length > 0) {
      setMsgSearchIndex(matches.length - 1);
      setTimeout(() => {
        const target = matches[matches.length - 1];
        const el = document.getElementById(`msg-${target._id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 50);
    } else {
      setMsgSearchIndex(-1);
    }
  };

  const handleNavigateSearch = (direction: 'UP' | 'DOWN') => {
    if (msgSearchResults.length === 0) {
      showToastMsg('No message found that match with your words', 'error');
      return;
    }

    let newIndex = msgSearchIndex;
    if (direction === 'DOWN') {
      newIndex = (msgSearchIndex + 1) % msgSearchResults.length;
    } else {
      newIndex = (msgSearchIndex - 1 + msgSearchResults.length) % msgSearchResults.length;
    }
    setMsgSearchIndex(newIndex);

    const target = msgSearchResults[newIndex];
    if (target) {
      const el = document.getElementById(`msg-${target._id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const handleOpenNewChatSearch = () => {
    setShowNewChatSearch(true);
    setNewChatSearchQuery('');
    setNewChatSearchResults([]);
    setVerifiedNumberResult(null);
    fetchContacts();
  };

  const handleNewChatSearchChange = (val: string) => {
    setNewChatSearchQuery(val);

    if (!val.trim()) {
      setNewChatSearchResults([]);
      setVerifiedNumberResult(null);
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
      return;
    }

    const queryLower = val.toLowerCase();
    const matchedContacts = contacts.filter(c =>
      c.name.toLowerCase().includes(queryLower) ||
      c.phone.includes(val)
    );
    setNewChatSearchResults(matchedContacts);

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    const phoneDigits = val.replace(/\D/g, '');
    if (phoneDigits.length >= 7 && matchedContacts.length === 0) {
      setVerifiedNumberResult(null);
      setIsVerifyingNumber(true);

      searchTimeoutRef.current = setTimeout(async () => {
        try {
          const res = await fetch(`${API_BASE}/contacts/verify-whatsapp?phone=${encodeURIComponent(val)}`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          const data = await res.json();
          if (res.ok && data.valid) {
            const alreadyExists = contacts.some(c => c.phone === data.phone);
            if (!alreadyExists) {
              setVerifiedNumberResult({
                _id: 'temp-' + data.phone,
                name: `+${data.phone}`,
                phone: data.phone,
                isSaved: false,
                lastActivity: new Date().toISOString(),
                about: 'Hey there! I am using WhatsApp.'
              });
            } else {
              setVerifiedNumberResult(null);
            }
          } else {
            setVerifiedNumberResult(null);
          }
        } catch (err) {
          console.error('Meta verification failed:', err);
          setVerifiedNumberResult(null);
        } finally {
          setIsVerifyingNumber(false);
        }
      }, 400);
    } else {
      setVerifiedNumberResult(null);
      setIsVerifyingNumber(false);
    }
  };

  const handleSelectSearchedContact = (contact: Contact) => {
    setActiveChats(prev => {
      if (prev.some(c => c.phone === contact.phone)) return prev;
      return [contact, ...prev];
    });

    setSelectedContact(contact);

    if (contact._id.startsWith('temp-')) {
      setMessages([]);
    }

    setShowNewChatSearch(false);
    setNewChatSearchQuery('');
    setVerifiedNumberResult(null);
  };

  // Quick Replies State
  interface QuickReply {
    _id: string;
    shortcut: string;
    message: string;
  }
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [slashSearchQuery, setSlashSearchQuery] = useState('');
  const [slashActiveIndex, setSlashActiveIndex] = useState(0);
  const [newShortcut, setNewShortcut] = useState('');
  const [newMessageText, setNewMessageText] = useState('');
  const [isSavingQuickReply, setIsSavingQuickReply] = useState(false);
  const [showContactInfoPanel, setShowContactInfoPanel] = useState(false);
  const [isEditingContactInfo, setIsEditingContactInfo] = useState(false);
  const [customFields, setCustomFields] = useState<{ key: string; value: string }[]>([]);
  const [modalCustomFields, setModalCustomFields] = useState<{ key: string; value: string }[]>([]);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  useEffect(() => {
    if (isEditingContactInfo && selectedContact) {
      if (selectedContact.customAttributes) {
        const fields = Object.entries(selectedContact.customAttributes).map(([key, value]) => ({ key, value }));
        setCustomFields(fields);
      } else {
        setCustomFields([]);
      }
    }
  }, [isEditingContactInfo, selectedContact]);
  const [contactInfoNotes, setContactInfoNotes] = useState('');
  const [contactInfoAbout, setContactInfoAbout] = useState('');
  const [editContactForm, setEditContactForm] = useState({ name: '', email: '', tags: '' });

  // Notification Toast
  const [toast, setToast] = useState<Toast>({ show: false, message: '', type: 'success' });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatMessagesRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize message input box up to 7-8 lines (~180px height)
  useEffect(() => {
    if (chatInputRef.current) {
      chatInputRef.current.style.height = 'auto';
      const scrollHeight = chatInputRef.current.scrollHeight;
      // Cap max height at 180px (approx 7 to 8 lines of text)
      const maxHeight = 180;
      chatInputRef.current.style.height = `${Math.min(scrollHeight, maxHeight)}px`;
    }
  }, [typingMessage]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFileCategory, setSelectedFileCategory] = useState<'DOCUMENT' | 'MEDIA' | 'AUDIO' | 'EXCEL' | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);

  // Team Member & Task states
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [teamSubTab, setTeamSubTab] = useState<'members' | 'tasks' | 'voice'>('members');
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [editingTeamMember, setEditingTeamMember] = useState<any | null>(null);
  const [teamForm, setTeamForm] = useState({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
  const [teamSearch, setTeamSearch] = useState('');
  const [teamPage, setTeamPage] = useState(1);
  const [teamPagination, setTeamPagination] = useState({ total: 0, limit: 10, pages: 1 });
  const [isSubmittingTeam, setIsSubmittingTeam] = useState(false);
  const [agentPermissions, setAgentPermissions] = useState({
    inbox: true,
    contacts: true,
    templates: true,
    campaigns: true,
    automation: true,
    flows: true,
    settings: true
  });
  const [assignedAgentFilter, setAssignedAgentFilter] = useState<string>(() => {
    const cachedUser = localStorage.getItem('user');
    if (cachedUser) {
      const parsed = JSON.parse(cachedUser);
      return parsed.role === 'agent' ? 'me' : 'all';
    }
    return 'all';
  });

  const chatsPageRef = useRef(1);
  const lastFilterRef = useRef(assignedAgentFilter);

  useEffect(() => {
    if (currentUser) {
      setAssignedAgentFilter(currentUser.role === 'agent' ? 'me' : 'all');
    }
  }, [currentUser]);

  // Close all input menus when selected contact changes
  useEffect(() => {
    setShowAttachMenu(false);
    setShowTemplateDropdown(false);
    setShowSlashMenu(false);
  }, [selectedContact?.phone]);

  // Click outside to close attach menu and template dropdown
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;

      // If attach menu is open, check if clicked outside
      if (showAttachMenu && !target.closest('.attach-menu-container')) {
        setShowAttachMenu(false);
      }

      // If template dropdown is open, check if clicked outside
      if (showTemplateDropdown && !target.closest('.template-selector-container')) {
        setShowTemplateDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [showAttachMenu, showTemplateDropdown]);

  const docInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const headerInputRef = useRef<HTMLInputElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const activeUploadXhrRef = useRef<XMLHttpRequest | null>(null);
  const activeUploadBlobUrlRef = useRef<string | null>(null);

  const soundRef = useRef<HTMLAudioElement | null>(null);
  const incomingRingtoneRef = useRef<HTMLAudioElement | null>(null);

  // Helper: Play incoming call ringtone (strictly for incoming calls)
  const startIncomingRingtone = useCallback(() => {
    try {
      if (!incomingRingtoneRef.current) {
        incomingRingtoneRef.current = new Audio('/ringtone-1.mp3');
        incomingRingtoneRef.current.loop = true;
      }
      incomingRingtoneRef.current.currentTime = 0;
      const playPromise = incomingRingtoneRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => console.warn('[Incoming Ringtone] Play error:', err));
      }
    } catch (e) {
      console.warn('[Incoming Ringtone] Audio error:', e);
    }
  }, []);

  // Helper: Stop incoming call ringtone
  const stopIncomingRingtone = useCallback(() => {
    if (incomingRingtoneRef.current) {
      try {
        incomingRingtoneRef.current.pause();
        incomingRingtoneRef.current.currentTime = 0;
      } catch (e) {}
    }
  }, []);

  // Pre-load notification sound, incoming ringtone & request browser notification permissions
  useEffect(() => {
    soundRef.current = new Audio('/notification-sound.mp3');
    soundRef.current.load();

    try {
      incomingRingtoneRef.current = new Audio('/ringtone-1.mp3');
      incomingRingtoneRef.current.loop = true;
      incomingRingtoneRef.current.load();
    } catch (e) {}

    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  // WhatsApp Incoming Call Ringtone Controller: plays ringtone-1.mp3 only when incoming call is ringing
  useEffect(() => {
    if (!activeCallAlert) {
      stopIncomingRingtone();
      return;
    }

    const callObj = activeCallAlert.call || activeCallAlert;
    const isOutgoing = callObj.direction === 'OUTGOING' || activeCallAlert?.role === 'caller';
    const callStatus = callObj.status || 'RINGING';
    const isAnswered = ['ANSWERED', 'CONNECTED'].includes(callStatus) || !!callObj.answeredAt;
    const isRinging = !isAnswered && ['RINGING', 'OFFER', 'INITIATED', 'CONNECT', 'OFFERED'].includes(callStatus);

    // Play ONLY if it is an incoming call (customer calling in), NOT for outgoing calls initiated by user
    if (!isOutgoing && isRinging) {
      startIncomingRingtone();
    } else {
      stopIncomingRingtone();
    }

    return () => {
      stopIncomingRingtone();
    };
  }, [activeCallAlert, startIncomingRingtone, stopIncomingRingtone]);

  // Check if admin exists in database when view mode changes
  useEffect(() => {
    const checkAdminExists = async () => {
      try {
        const res = await fetch(`${API_BASE}/admin/auth/exists`);
        if (res.ok) {
          const data = await res.json();
          setAdminExists(data.exists);
        }
      } catch (err) {
        console.error('Failed to check if admin exists:', err);
      }
    };
    checkAdminExists();
  }, [isAdminView]);

  // Force login mode for admins if admin exists
  useEffect(() => {
    if (isAdminView && adminExists) {
      setAuthMode('login');
    }
  }, [isAdminView, adminExists]);

  // Socket.IO Ref
  const socketRef = useRef<any>(null);

  // Setup Socket.IO connection when token changes
  useEffect(() => {
    if (token) {
      let userId = null;
      let isUserAdmin = false;
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        userId = payload._id;
        isUserAdmin = payload.role === 'admin' || payload.role === 'superadmin';
      } catch (e) {
        console.error('[SOCKET] Failed to extract details from JWT token:', e);
      }

      if (isUserAdmin) return;

      const socketUrl = API_BASE.replace('/api', '');
      console.log('[SOCKET] Initializing Socket.IO client connection to:', socketUrl);
      const socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        extraHeaders: {
          'ngrok-skip-browser-warning': 'true'
        }
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        console.log('[SOCKET] Connected. Socket ID:', socket.id);
        if (userId) {
          console.log('[SOCKET] Joining user room for ID:', userId);
          socket.emit('join_user_room', userId);
          if (currentUser?.ownerId && currentUser.ownerId !== userId) {
            socket.emit('join_user_room', currentUser.ownerId);
          }
        }
        // Sync latest top chats on socket connect/reconnect so missed messages appear immediately
        fetchActiveChats(undefined, 1, false, true);
      });

      socket.on('user:profile_updated', (data: { user: any }) => {
        if (data && data.user) {
          console.log('[SOCKET] Received profile update:', data.user);
          setCurrentUser((prev: any) => {
            const updated = { ...prev, ...data.user };
            localStorage.setItem('user', JSON.stringify(updated));
            return updated;
          });
          showToastMsg('Your profile details have been updated by your workspace owner.', 'info');
        }
      });

      socket.on('new_message', (rawMsg: any) => {
        const newMessage: Message = rawMsg?.message || rawMsg;
        if (!newMessage) return;
        console.log('[SOCKET] Received new message event:', newMessage);

        const rawTargetPhone = newMessage.contactPhone || rawMsg?.contactPhone || '';
        const cleanTargetPhone = rawTargetPhone.replace(/\D/g, '');
        const currentSelectedPhone = (selectedContactRef.current?.phone || '').replace(/\D/g, '');
        const isChatOpen = !!(cleanTargetPhone && currentSelectedPhone && cleanTargetPhone === currentSelectedPhone);

        // Append message to message stream if the conversation is currently open
        if (isChatOpen) {
          setMessages(prevMessages => {
            const existingIndex = prevMessages.findIndex(
              m => (newMessage._id && m._id === newMessage._id) ||
                   (newMessage.metaMessageId && m.metaMessageId === newMessage.metaMessageId) ||
                   (newMessage.direction === 'OUTGOING' && (
                     (m._id.startsWith('temp-upload-') || m.isUploading) &&
                     ((newMessage.fileName && m.fileName === newMessage.fileName) || (newMessage.content && m.content === newMessage.content))
                   ))
            );
            let nextMessages: Message[];
            if (existingIndex !== -1) {
              nextMessages = [...prevMessages];
              nextMessages[existingIndex] = { ...nextMessages[existingIndex], ...newMessage, isUploading: false, uploadProgress: 100 };
            } else {
              nextMessages = [...prevMessages, newMessage];
            }

            // Deduplicate by _id
            const seenIds = new Set<string>();
            const deduped: Message[] = [];
            for (const m of nextMessages) {
              if (m._id && seenIds.has(m._id)) continue;
              if (m._id) seenIds.add(m._id);
              deduped.push(m);
            }

            if (cleanTargetPhone) {
              messagesCacheRef.current[cleanTargetPhone] = deduped;
            }
            return deduped;
          });
          // Mark as read immediately since the chat window is currently open
          if (newMessage.contactPhone) {
            markMessagesAsRead(newMessage.contactPhone);
          }
        } else if (cleanTargetPhone && messagesCacheRef.current[cleanTargetPhone]) {
          // If chat is not open but in cache, keep cache up to date
          const cached = messagesCacheRef.current[cleanTargetPhone];
          const existingIndex = cached.findIndex(
            m => (newMessage._id && m._id === newMessage._id) ||
                 (newMessage.metaMessageId && m.metaMessageId === newMessage.metaMessageId) ||
                 (newMessage.direction === 'OUTGOING' && (
                   (m._id.startsWith('temp-upload-') || m.isUploading) &&
                   ((newMessage.fileName && m.fileName === newMessage.fileName) || (newMessage.content && m.content === newMessage.content))
                 ))
          );
          if (existingIndex !== -1) {
            cached[existingIndex] = { ...cached[existingIndex], ...newMessage, isUploading: false, uploadProgress: 100 };
          } else {
            cached.push(newMessage);
          }
        }

        // If the message is incoming and the chat is NOT open, trigger sound & notification
        if (newMessage.direction === 'INCOMING' && !isChatOpen) {
          try {
            if (soundRef.current) {
              soundRef.current.currentTime = 0;
              soundRef.current.play().catch(e => console.warn('[SOUND] Audio play failed:', e));
            }
          } catch (soundErr) {
            console.warn('[SOUND] Notification audio play failed:', soundErr);
          }

          // Trigger browser native push notification if window is minimized or not active
          if (document.hidden || !document.hasFocus()) {
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(`New WhatsApp Message`, {
                body: `${newMessage.contactPhone}: ${newMessage.content}`,
                icon: '/logo-icon.png'
              });
            }
          }
        }

        // Optimistically update activeChats: update lastMessage, lastActivity, unreadCount and MOVE to TOP
        setActiveChats(prevChats => {
          const existingIndex = prevChats.findIndex(c => {
            const cleanC = (c.phone || '').replace(/\D/g, '');
            return (cleanC && cleanC === cleanTargetPhone) || c.phone === rawTargetPhone;
          });

          const updatedLastMessage = {
            _id: newMessage._id,
            metaMessageId: newMessage.metaMessageId,
            content: newMessage.content,
            direction: newMessage.direction,
            createdAt: newMessage.createdAt || new Date().toISOString(),
            type: newMessage.type,
            status: newMessage.status
          };

          if (existingIndex !== -1) {
            const existing = prevChats[existingIndex];
            const isNewer = !existing.lastMessage?.createdAt ||
              new Date(newMessage.createdAt || 0).getTime() >= new Date(existing.lastMessage.createdAt).getTime();

            const updatedChat: Contact = {
              ...existing,
              lastActivity: isNewer ? (newMessage.createdAt || new Date().toISOString()) : existing.lastActivity,
              lastMessage: isNewer ? updatedLastMessage : existing.lastMessage,
              unreadCount: (newMessage.direction === 'INCOMING' && !isChatOpen)
                ? (existing.unreadCount || 0) + 1
                : (isChatOpen ? 0 : existing.unreadCount)
            };
            const remaining = prevChats.filter((_, idx) => idx !== existingIndex);
            return isNewer ? [updatedChat, ...remaining] : prevChats.map((c, idx) => idx === existingIndex ? updatedChat : c);
          } else {
            const newChatEntry: Contact = {
              _id: 'chat-' + (newMessage.contactPhone || Date.now()),
              phone: newMessage.contactPhone,
              name: newMessage.senderName || newMessage.contactPhone,
              tags: ['New Lead'],
              isSaved: false,
              lastActivity: newMessage.createdAt || new Date().toISOString(),
              lastMessage: updatedLastMessage,
              unreadCount: newMessage.direction === 'INCOMING' && !isChatOpen ? 1 : 0
            };
            return [newChatEntry, ...prevChats];
          }
        });

        // Instantly merge latest top chats without wiping already-loaded pages
        fetchActiveChats(undefined, 1, false, true);
      });

      socket.on('contact_tags_updated', (data: { phone: string; tags: string[] }) => {
        console.log('[SOCKET] Received contact_tags_updated event:', data);
        if (data && data.phone && Array.isArray(data.tags)) {
          const cleanTarget = (data.phone || '').replace(/\D/g, '');
          setSelectedContact(prev => {
            if (!prev) return prev;
            const cleanPrev = (prev.phone || '').replace(/\D/g, '');
            return (cleanPrev === cleanTarget || prev.phone === data.phone) ? { ...prev, tags: data.tags } : prev;
          });
          setActiveChats(prev => prev.map(chat => {
            const cleanChat = (chat.phone || '').replace(/\D/g, '');
            return (cleanChat === cleanTarget || chat.phone === data.phone) ? { ...chat, tags: data.tags } : chat;
          }));
          setContacts(prev => prev.map(c => {
            const cleanC = (c.phone || '').replace(/\D/g, '');
            return (cleanC === cleanTarget || c.phone === data.phone) ? { ...c, tags: data.tags } : c;
          }));
          fetchActiveChats(undefined, 1, false, true);
        }
      });

      socket.on('contact_custom_attributes_updated', (data: { phone: string; key: string; value: string }) => {
        console.log('[SOCKET] Received contact_custom_attributes_updated event:', data);
        if (data && data.phone && data.key) {
          const cleanTarget = (data.phone || '').replace(/\D/g, '');
          setSelectedContact(prev => {
            if (!prev) return prev;
            const cleanPrev = (prev.phone || '').replace(/\D/g, '');
            if (cleanPrev === cleanTarget || prev.phone === data.phone) {
              return {
                ...prev,
                customAttributes: {
                  ...(prev.customAttributes || {}),
                  [data.key]: data.value
                }
              };
            }
            return prev;
          });
          setActiveChats(prev => prev.map(chat => {
            const cleanChat = (chat.phone || '').replace(/\D/g, '');
            if (cleanChat === cleanTarget || chat.phone === data.phone) {
              return {
                ...chat,
                customAttributes: {
                  ...(chat.customAttributes || {}),
                  [data.key]: data.value
                }
              };
            }
            return chat;
          }));
          setContacts(prev => prev.map(c => {
            const cleanC = (c.phone || '').replace(/\D/g, '');
            if (cleanC === cleanTarget || c.phone === data.phone) {
              return {
                ...c,
                customAttributes: {
                  ...(c.customAttributes || {}),
                  [data.key]: data.value
                }
              };
            }
            return c;
          }));
          fetchActiveChats(undefined, 1, false, true);
        }
      });

      socket.on('message_update', (rawMsg: any) => {
        const updatedMessage: Message = rawMsg?.message || rawMsg;
        if (!updatedMessage) return;
        console.log('[SOCKET] Received message_update event:', updatedMessage);
        const targetPhone = updatedMessage.contactPhone ? (updatedMessage.contactPhone || '').replace(/\D/g, '') : '';
        const currentSelectedPhone = (selectedContactRef.current?.phone || '').replace(/\D/g, '');
        const isChatOpen = !!(targetPhone && currentSelectedPhone && targetPhone === currentSelectedPhone);

        if (isChatOpen) {
          setMessages(prevMessages => {
            const existingIndex = prevMessages.findIndex(
              m => (updatedMessage._id && m._id === updatedMessage._id) || (updatedMessage.metaMessageId && m.metaMessageId === updatedMessage.metaMessageId)
            );
            let nextMessages: Message[];
            if (existingIndex !== -1) {
              nextMessages = [...prevMessages];
              nextMessages[existingIndex] = { ...nextMessages[existingIndex], ...updatedMessage };
            } else {
              nextMessages = [...prevMessages, updatedMessage];
            }
            if (targetPhone) {
              messagesCacheRef.current[targetPhone] = nextMessages;
            }
            return nextMessages;
          });
        } else if (targetPhone && messagesCacheRef.current[targetPhone]) {
          const cached = messagesCacheRef.current[targetPhone];
          const existingIndex = cached.findIndex(
            m => (updatedMessage._id && m._id === updatedMessage._id) || (updatedMessage.metaMessageId && m.metaMessageId === updatedMessage.metaMessageId)
          );
          if (existingIndex !== -1) {
            cached[existingIndex] = { ...cached[existingIndex], ...updatedMessage };
          }
        }

        // Instantly update activeChats sidebar list ONLY if this message is the latest message
        setActiveChats(prevChats => {
          const updatedList = prevChats.map(chat => {
            const cleanChat = (chat.phone || '').replace(/\D/g, '');
            if ((targetPhone && cleanChat === targetPhone) || chat.phone === updatedMessage.contactPhone) {
              const isThisLastMsg = !chat.lastMessage || (
                (updatedMessage._id && chat.lastMessage._id === updatedMessage._id) ||
                (updatedMessage.metaMessageId && chat.lastMessage.metaMessageId === updatedMessage.metaMessageId) ||
                !chat.lastMessage.createdAt ||
                new Date(updatedMessage.createdAt || 0).getTime() >= new Date(chat.lastMessage.createdAt).getTime()
              );

              if (isThisLastMsg) {
                return {
                  ...chat,
                  lastActivity: updatedMessage.createdAt || chat.lastActivity,
                  lastMessage: {
                    _id: updatedMessage._id || chat.lastMessage?._id,
                    metaMessageId: updatedMessage.metaMessageId || chat.lastMessage?.metaMessageId,
                    content: updatedMessage.content,
                    direction: updatedMessage.direction || chat.lastMessage?.direction || 'OUTGOING',
                    type: updatedMessage.type,
                    status: updatedMessage.status,
                    createdAt: updatedMessage.createdAt || chat.lastMessage?.createdAt || new Date().toISOString()
                  }
                };
              }
            }
            return chat;
          });
          return [...updatedList].sort((a, b) => {
            const tA = new Date(a.lastMessage?.createdAt || a.lastActivity || 0).getTime();
            const tB = new Date(b.lastMessage?.createdAt || b.lastActivity || 0).getTime();
            return tB - tA;
          });
        });
      });

      socket.on('messages_read', (data: { phone: string }) => {
        console.log('[SOCKET] Received messages_read event:', data);
        if (data && data.phone) {
          const cleanPhone = data.phone.replace(/\D/g, '');
          setActiveChats(prev => prev.map(c => {
            const cleanC = (c.phone || '').replace(/\D/g, '');
            return (cleanC === cleanPhone || c.phone === data.phone) ? { ...c, unreadCount: 0 } : c;
          }));
        }
      });

      socket.on('message_status_update', (updatedMessage: Message) => {
        console.log('[SOCKET] Received message_status_update event:', updatedMessage);
        const targetPhone = updatedMessage.contactPhone ? (updatedMessage.contactPhone || '').replace(/\D/g, '') : '';
        const currentSelectedPhone = (selectedContactRef.current?.phone || '').replace(/\D/g, '');
        const isChatOpen = !!(targetPhone && currentSelectedPhone && targetPhone === currentSelectedPhone);

        // 1. Instantly update open chat messages if open
        if (isChatOpen) {
          setMessages(prevMessages => {
            const nextMessages = prevMessages.map(m =>
              (m._id === updatedMessage._id || (updatedMessage.metaMessageId && m.metaMessageId === updatedMessage.metaMessageId) || (m._id && updatedMessage._id && String(m._id) === String(updatedMessage._id)))
                ? { ...m, ...updatedMessage, status: updatedMessage.status }
                : m
            );
            if (targetPhone) {
              messagesCacheRef.current[targetPhone] = nextMessages;
            }
            return nextMessages;
          });
        }

        // 2. Also update in-memory message cache
        if (targetPhone && messagesCacheRef.current[targetPhone]) {
          messagesCacheRef.current[targetPhone] = messagesCacheRef.current[targetPhone].map(m =>
            (m._id === updatedMessage._id || (updatedMessage.metaMessageId && m.metaMessageId === updatedMessage.metaMessageId) || (m._id && updatedMessage._id && String(m._id) === String(updatedMessage._id)))
              ? { ...m, ...updatedMessage, status: updatedMessage.status }
              : m
          );
        }

        // 3. Instantly update lastMessage status in activeChats sidebar list (0ms delay)
        setActiveChats(prevChats => prevChats.map(chat => {
          const cleanChat = (chat.phone || '').replace(/\D/g, '');
          if ((targetPhone && cleanChat === targetPhone) || chat.phone === updatedMessage.contactPhone) {
            if (chat.lastMessage) {
              return {
                ...chat,
                lastMessage: {
                  ...chat.lastMessage,
                  status: updatedMessage.status
                }
              };
            }
          }
          return chat;
        }));

        fetchActiveChats(undefined, 1, false, true);
      });

      socket.on('feature_status_changed', (data: { featuresEnabled: any, apiAccessKeyEnabled: boolean }) => {
        console.log('[SOCKET] Feature flags updated in real-time:', data);
        setCurrentUser((prevUser: any) => {
          if (!prevUser) return prevUser;
          const updatedUser = {
            ...prevUser,
            featuresEnabled: data.featuresEnabled,
            apiAccessKeyEnabled: data.apiAccessKeyEnabled
          };
          localStorage.setItem('user', JSON.stringify(updatedUser));
          return updatedUser;
        });
      });

      socket.on('user_access_updated', (data: { accessStartDate?: string; accessEndDate?: string; isTimePeriodOver?: boolean; isExpired?: boolean }) => {
        console.log('[SOCKET] User access period updated:', data);
        if (data.isExpired || data.isTimePeriodOver) {
          handleLogout();
          setExpiryModalData({
            title: 'Account Access Expired',
            message: activeSystemMessages.access_expired?.content || 'Your CRM account access period has expired. To restore access and keep your account active, please contact our support team to extend your subscription.'
          });
          return;
        }
        setCurrentUser((prevUser: any) => {
          if (!prevUser) return prevUser;
          const updatedUser = {
            ...prevUser,
            accessStartDate: data.accessStartDate !== undefined ? data.accessStartDate : prevUser.accessStartDate,
            accessEndDate: data.accessEndDate !== undefined ? data.accessEndDate : prevUser.accessEndDate,
            isTimePeriodOver: data.isTimePeriodOver !== undefined ? data.isTimePeriodOver : prevUser.isTimePeriodOver
          };
          localStorage.setItem('user', JSON.stringify(updatedUser));
          return updatedUser;
        });
      });

      socket.on('new_notification', (newNotif: any) => {
        console.log('[SOCKET] Received new notification event:', newNotif);
        setNotifications(prev => [newNotif, ...prev]);
        showToastMsg(`Notification: ${newNotif.title}`, 'success');
      });

      socket.on('team_call:incoming', (callPayload: any) => {
        console.log('[SOCKET] Received team_call:incoming event:', callPayload);
        setActiveTeamCall({
          callId: callPayload.callId,
          conversationId: callPayload.conversationId,
          conversationType: callPayload.conversationType,
          conversationName: callPayload.conversationName,
          type: callPayload.type,
          caller: callPayload.caller,
          role: 'callee',
          status: 'RINGING'
        });
      });

      socket.on('call:incoming', (data: { call: any; contact?: any }) => {
        console.log('[SOCKET] Incoming WhatsApp Call:', data);
        setActiveCallAlert(data);
        showToastMsg(`Incoming WhatsApp Call from ${data.contact?.name || data.call?.contactPhone || 'Unknown'}`, 'info');
      });

      socket.on('call:status_changed', async (data: { call: any; contact?: any; sdpAnswer?: string; sdpOffer?: string; sdpType?: string }) => {
        console.log('[SOCKET] WhatsApp Call status update:', data);
        if (!data?.call) return;
        const isIncoming = data.call.direction === 'INCOMING';

        const sdpAnswer = data.sdpAnswer || data.call.sdpAnswer || (data.sdpType === 'answer' ? (data.sdpOffer as string) : null);
        if (sdpAnswer && peerConnectionRef.current) {
          const pc = peerConnectionRef.current;
          if (pc.signalingState === 'have-local-offer') {
            console.log('[WebRTC] Applying remote SDP Answer from Meta via socket...');
            try {
              await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: sdpAnswer }));
              console.log('[WebRTC] Remote description applied successfully! SignalingState:', pc.signalingState, 'ConnectionState:', pc.connectionState);
              const audioEl = remoteAudioRef.current || (document.getElementById('remoteWhatsAppAudio') as HTMLAudioElement);
              if (audioEl && audioEl.srcObject) {
                audioEl.play().catch(e => console.warn('[WebRTC] Remote audio playback check:', e));
              }
            } catch (err: any) {
              console.error('[WebRTC] Remote description error:', err);
            }
          }
        }

        setActiveCallAlert((prev: any | null) => {
          const currentCallId = prev?.call?.internalCallId || prev?.internalCallId;
          const incomingCallId = data.call.internalCallId || data.call.wacid;

          if (isIncoming || (prev && (currentCallId === incomingCallId || data.call.direction === 'OUTGOING'))) {
            if (['COMPLETED', 'MISSED', 'REJECTED', 'FAILED'].includes(data.call.status)) {
              cleanupWebRTC();
              stopIncomingRingtone();
              setTimeout(() => setActiveCallAlert(null), 3500);
            }
            return data;
          }
          return prev;
        });
      });

      socket.on('calling_restriction_alert', (restriction: any) => {
        console.warn('[SOCKET] WhatsApp Calling Restriction Alert:', restriction);
        showToastMsg(`WhatsApp Calling Restricted: ${restriction.reason}`, 'error');
        setCallingSettings(prev => ({
          ...prev,
          callingRestriction: restriction
        }));
      });

      socket.on('call_permission_updated', (data: any) => {
        console.log('[SOCKET] WhatsApp Call Permission Updated:', data);
        const rawPhone = data?.phone || data?.contactPhone;
        if (rawPhone) {
          const cleanPhone = String(rawPhone).replace(/\D/g, '');
          setSelectedContact(prev => {
            const prevClean = (prev?.phone || '').replace(/\D/g, '');
            if (prev && (prev.phone === rawPhone || prevClean === cleanPhone)) {
              return { ...prev, callPermission: data.callPermission };
            }
            return prev;
          });
          setContacts(prev => prev.map(c => {
            const cClean = (c.phone || '').replace(/\D/g, '');
            return (c.phone === rawPhone || cClean === cleanPhone) ? { ...c, callPermission: data.callPermission } : c;
          }));
          setActiveChats(prev => prev.map(c => {
            const cClean = (c.phone || '').replace(/\D/g, '');
            return (c.phone === rawPhone || cClean === cleanPhone) ? { ...c, callPermission: data.callPermission } : c;
          }));

          const curPhone = (selectedContactRef.current?.phone || '').replace(/\D/g, '');
          if (selectedContactRef.current?.phone && curPhone && curPhone === cleanPhone) {
            fetchMessages(selectedContactRef.current.phone);
          }

          if (data.callPermission?.status === 'GRANTED') {
            showToastMsg(`WhatsApp Call Permission GRANTED by ${rawPhone}!`, 'success');
          } else if (data.callPermission?.status === 'DECLINED') {
            showToastMsg(`WhatsApp Call Permission DECLINED by ${rawPhone}.`, 'warning');
          }
        }
      });

      socket.on('disconnect', () => {
        console.log('[SOCKET] Disconnected from Socket.IO server');
      });

      return () => {
        console.log('[SOCKET] Cleaning up Socket.IO connection');
        socket.off('new_message');
        socket.off('message_update');
        socket.off('messages_read');
        socket.off('message_status_update');
        socket.off('feature_status_changed');
        socket.off('user_access_updated');
        socket.off('new_notification');
        socket.off('call:incoming');
        socket.off('call:status_changed');
        socket.off('calling_restriction_alert');
        socket.off('call_permission_updated');
        socket.disconnect();
        if (socketRef.current === socket) {
          socketRef.current = null;
        }
      };
    }
  }, [token]);

  // Ensure agent joins workspace owner room even if currentUser resolves after socket connects
  useEffect(() => {
    if (socketRef.current?.connected && currentUser?.ownerId && currentUser.ownerId !== currentUser._id) {
      socketRef.current.emit('join_user_room', currentUser.ownerId);
    }
  }, [currentUser?._id, currentUser?.ownerId]);

  // Fetch Active System Messages on initial app mount
  useEffect(() => {
    fetchActiveSystemMessages();
  }, []);

  // 2-Day Access Expiration Warning & Instant Expiration Check
  useEffect(() => {
    fetchActiveSystemMessages();

    if (currentUser && currentUser.role !== 'admin' && currentUser.role !== 'superadmin') {
      const nowMs = Date.now();

      if (currentUser.isTimePeriodOver) {
        handleLogout();
        setExpiryModalData({
          title: activeSystemMessages.access_expired?.title || 'Account Access Expired',
          message: activeSystemMessages.access_expired?.content || 'Your CRM account access period has expired. To restore access and keep your account active, please contact our support team to extend your subscription.'
        });
        return;
      }

      if (currentUser.accessEndDate) {
        const accessEndMs = new Date(currentUser.accessEndDate).getTime();
        const diffMs = accessEndMs - nowMs;

        if (diffMs <= 0) {
          handleLogout();
          setExpiryModalData({
            title: activeSystemMessages.access_expired?.title || 'Account Access Expired',
            message: activeSystemMessages.access_expired?.content || 'Your CRM account access period has expired. To restore access and keep your account active, please contact our support team to extend your subscription.'
          });
          return;
        }

        const remainingHours = diffMs / (1000 * 60 * 60);
        if (remainingHours <= 48 && !expiryWarningDismissed) {
          setShowExpiryWarningModal(true);
        }
      }
    }
  }, [currentUser, expiryWarningDismissed]);

  // Load Settings, Contacts, and Templates once per session/permission change (prevents /auth/me double-fetch burst)
  useEffect(() => {
    if (!token) {
      startupSignatureRef.current = '';
      return;
    }
    if (currentUser && currentUser.role !== 'admin' && currentUser.role !== 'superadmin') {
      const perms = currentUser.permissions || { inbox: true, contacts: true, templates: true, campaigns: true, automation: true, settings: true };
      const sig = `${token}|${currentUser._id || ''}|${currentUser.role}|${JSON.stringify(perms)}|${JSON.stringify(currentUser.featuresEnabled || {})}`;
      if (startupSignatureRef.current === sig) return;
      startupSignatureRef.current = sig;

      if (perms.settings !== false) fetchSettings();
      if (perms.contacts !== false) fetchContacts();
      if (perms.inbox !== false && activeTab !== 'inbox') {
        // When activeTab === 'inbox', the Inbox effect below loads top chats cleanly without duplicate mount calls
        fetchActiveChats();
      }
      if (perms.templates !== false) {
        fetchTemplates();
        fetchPredefinedTemplates();
      }

      // Only parent workspace owners have API keys, notifications, or quick reply templates configuration
      if (currentUser.role === 'user') {
        fetchApiKey();
        fetchNotifications();
        fetchQuickReplies();
        fetchTeamMembers(true);
      }
    }
  }, [token, currentUser]);

  // Fetch fresh profile from server on mount
  useEffect(() => {
    if (token) {
      fetch(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (data && data.status === 'success' && data.user) {
            setCurrentUser(data.user);
            localStorage.setItem('user', JSON.stringify(data.user));
          }
        })
        .catch(err => console.error('[AUTH ME] Error fetching fresh profile:', err));
    }
  }, [token]);

  // Fetch n8n SSO URL when automation tab is activated
  useEffect(() => {
    if (token && currentUser && currentUser.role !== 'admin' && currentUser.role !== 'superadmin' && activeTab === 'automation' && !n8nSsoUrl) {
      fetch(`${API_BASE}/auth/n8n-sso`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (data.status === 'success' && data.ssoUrl) {
            setN8nSsoUrl(data.ssoUrl);
          }
        })
        .catch(err => console.error('[N8N SSO] Failed to fetch SSO URL:', err));
    }
  }, [token, currentUser, activeTab]);

  // Visibility-aware fallback sync for Inbox (Socket.IO handles real-time events; 30s poll stays paused while tab is hidden)
  useEffect(() => {
    let interval: any;
    const isEligible = Boolean(token && currentUser && currentUser.role !== 'admin' && currentUser.role !== 'superadmin' && activeTab === 'inbox');
    if (!isEligible) return;

    const isInitialOrFilterSwitch = activeChatsRef.current.length === 0 || assignedAgentFilter !== lastFilterRef.current;
    fetchActiveChats(assignedAgentFilter, 1, false, !isInitialOrFilterSwitch);

    const runSyncIfVisible = () => {
      if (!document.hidden) {
        fetchActiveChats(assignedAgentFilter, 1, false, true);
      }
    };

    interval = setInterval(runSyncIfVisible, 30000);
    const onVisibilityChange = () => {
      if (!document.hidden) {
        runSyncIfVisible();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [token, currentUser?._id, currentUser?.role, activeTab, assignedAgentFilter]);

  // Helper to reliably scroll chat to latest message (both direct scrollTop and scrollIntoView)
  const scrollChatToBottom = (instant = true) => {
    const container = chatMessagesRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: instant ? 'auto' : 'smooth' });
    }
  };

  // Fetch contacts whenever the activeTab is contacts, filters change, or search query changes
  useEffect(() => {
    if (token && currentUser && currentUser.role !== 'admin' && currentUser.role !== 'superadmin' && activeTab === 'contacts') {
      const filterKey = `${assignedAgentFilter || 'all'}_${selectedContactTagFilter || ''}_${(searchContactQuery || '').trim()}_${(contactCustomFieldKey || '').trim()}_${(contactCustomFieldValue || '').trim()}`;
      const filterChanged = filterKey !== lastContactsFilterKeyRef.current;

      // Tab switch persistence: If contacts already loaded for this filter, do NOT wipe or reload!
      if (!filterChanged && hasLoadedContactsOnceRef.current && contacts.length > 0) {
        return;
      }

      const timer = setTimeout(() => {
        lastContactsFilterKeyRef.current = filterKey;
        fetchContacts(assignedAgentFilter, 1, 100, false, searchContactQuery, selectedContactTagFilter, contactCustomFieldKey, contactCustomFieldValue);
      }, searchContactQuery ? 300 : 0);
      return () => clearTimeout(timer);
    }
  }, [token, currentUser, activeTab, assignedAgentFilter, selectedContactTagFilter, searchContactQuery, contactCustomFieldKey, contactCustomFieldValue]);

  // Infinite scroll observer for Contacts List (loads next pages cleanly on demand as user scrolls)
  useEffect(() => {
    if (activeTab !== 'contacts') return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && contactsPagination.hasMore && !isLoadingContacts && !isPrefetchingContactsRef.current) {
          isPrefetchingContactsRef.current = true;
          fetchContacts(assignedAgentFilter, contactsPage + 1, 100, true, searchContactQuery, selectedContactTagFilter, contactCustomFieldKey, contactCustomFieldValue)
            .finally(() => {
              isPrefetchingContactsRef.current = false;
            });
        }
      },
      { threshold: 0.05, rootMargin: '400px' }
    );

    if (contactsObserverTarget.current) {
      observer.observe(contactsObserverTarget.current);
    }

    return () => {
      if (contactsObserverTarget.current) {
        observer.unobserve(contactsObserverTarget.current);
      }
    };
  }, [activeTab, contactsPagination.hasMore, isLoadingContacts, contactsPage, assignedAgentFilter, searchContactQuery, selectedContactTagFilter, contactCustomFieldKey, contactCustomFieldValue]);

  // Fetch team members when activeTab is team or filters change
  useEffect(() => {
    if (token && currentUser && currentUser.role !== 'admin' && currentUser.role !== 'superadmin' && activeTab === 'team') {
      fetchTeamMembers(false);
    }
  }, [token, currentUser, activeTab, teamSearch, teamPage]);

  // Fetch messages once when selecting/loading a contact's chat
  useEffect(() => {
    if (token && currentUser && currentUser.role !== 'admin' && currentUser.role !== 'superadmin' && selectedContact?.phone) {
      const cleanPhone = (selectedContact.phone || '').replace(/\D/g, '');
      const isSwitchingChat = lastSelectedPhoneRef.current !== cleanPhone;
      lastSelectedPhoneRef.current = cleanPhone;

      // Instant cache display on chat switch: 0ms delay, no blank/empty flash!
      if (cleanPhone && messagesCacheRef.current[cleanPhone]) {
        setIsLoadingMessages(false);
        setMessages(messagesCacheRef.current[cleanPhone]);
        requestAnimationFrame(() => scrollChatToBottom(true));
        setTimeout(() => scrollChatToBottom(true), 40);
        setTimeout(() => scrollChatToBottom(true), 120);
      } else if (isSwitchingChat) {
        setIsLoadingMessages(true);
        setMessages([]);
      }

      fetchMessages(selectedContact.phone, selectedContact.unreadCount || 0);
    }
  }, [token, currentUser?._id, selectedContact?.phone]);

  // Mark messages as read only when selected chat actually has unread messages
  useEffect(() => {
    if (token && currentUser && currentUser.role !== 'admin' && currentUser.role !== 'superadmin' && selectedContact?.phone && (selectedContact.unreadCount || 0) > 0) {
      markMessagesAsRead(selectedContact.phone);
    }
  }, [token, currentUser?._id, selectedContact?.phone]);

  // Track message length for scroll behavior
  const prevMessagesLength = useRef(messages.length);

  useEffect(() => {
    prevMessagesLength.current = 0;
  }, [selectedContact?.phone]);

  useEffect(() => {
    if (selectedContact) {
      setContactInfoNotes(selectedContact.notes || '');
      setContactInfoAbout(selectedContact.about || 'Hey there! I am using WhatsApp.');
      setEditContactForm({
        name: selectedContact.isSaved ? selectedContact.name : '',
        email: selectedContact.email || '',
        tags: selectedContact.tags ? selectedContact.tags.join(', ') : ''
      });
      setIsEditingContactInfo(false);
    } else {
      setShowContactInfoPanel(false);
    }
  }, [selectedContact?.phone]);

  // Auto-scroll chat messages to bottom on new messages (pins to bottom)
  useEffect(() => {
    const container = chatMessagesRef.current;
    if (!container) return;

    const isInitialLoad = prevMessagesLength.current === 0 && messages.length > 0;
    const hasNewMessage = messages.length > prevMessagesLength.current;

    // Check if the last message is outgoing, or if user is near the bottom (within 250px)
    const lastMessage = messages[messages.length - 1];
    const isOutgoing = lastMessage?.direction === 'OUTGOING';

    const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 250;

    if (isInitialLoad || (hasNewMessage && (isOutgoing || isNearBottom))) {
      scrollChatToBottom(isInitialLoad);
      setTimeout(() => scrollChatToBottom(isInitialLoad), 40);
      setTimeout(() => scrollChatToBottom(isInitialLoad), 120);
    }

    prevMessagesLength.current = messages.length;
  }, [messages]);

  const handleChatScroll = () => {
    const container = chatMessagesRef.current;
    if (!container) return;
    const isFarFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight > 300;
    setShowScrollBottomBtn(isFarFromBottom);
  };



  // Dynamically update document title with unread messages count
  useEffect(() => {
    const totalUnreadCount = activeChats.reduce((sum, chat) => sum + (chat.unreadCount || 0), 0);
    if (totalUnreadCount > 0) {
      document.title = `(${totalUnreadCount}) WhatsApp CRM`;
    } else {
      document.title = 'Intency WhatsApp CRM';
    }
  }, [activeChats]);

  // Synchronize activeChats to localStorage for instant persistence across refreshes & tabs
  useEffect(() => {
    if (currentUser?._id && Array.isArray(activeChats) && activeChats.length > 0) {
      // ONLY persist if the activeChats in state belong to this authenticated user
      if (chatsOwnerIdRef.current === currentUser._id) {
        try {
          const cleanChats = activeChats.filter(c => c && c.phone && !c.phone.includes('15556549046'));
          localStorage.setItem(`whatsapp_crm_chats_${currentUser._id}`, JSON.stringify(cleanChats));
        } catch (e) {
          console.warn('Failed to persist activeChats to localStorage:', e);
        }
      }
    }
  }, [currentUser?._id, activeChats]);

  // Universal search: fetch contacts from server when searching in sidebar
  useEffect(() => {
    const trimmed = (chatSearchQuery || '').trim();
    if (!trimmed || trimmed.length < 2) {
      setServerSearchChatResults([]);
      setIsSearchingServerChats(false);
      if (chatSearchDebounceRef.current) clearTimeout(chatSearchDebounceRef.current);
      return;
    }

    if (chatSearchDebounceRef.current) clearTimeout(chatSearchDebounceRef.current);
    chatSearchDebounceRef.current = setTimeout(async () => {
      if (!token) return;
      setIsSearchingServerChats(true);
      try {
        const res = await fetch(`${API_BASE}/contacts?search=${encodeURIComponent(trimmed)}&limit=20`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const resData = await res.json();
        if (res.ok) {
          const list = Array.isArray(resData.contacts) ? resData.contacts : (Array.isArray(resData) ? resData : []);
          setServerSearchChatResults(list.filter((c: any) => c && c.phone && !c.phone.includes('15556549046')));
        }
      } catch (err) {
        console.error('Failed to search contacts on server:', err);
      } finally {
        setIsSearchingServerChats(false);
      }
    }, 250);

    return () => {
      if (chatSearchDebounceRef.current) clearTimeout(chatSearchDebounceRef.current);
    };
  }, [chatSearchQuery, token]);

  // Rate Limiting Auth Block Countdown State
  const [authBlockSeconds, setAuthBlockSeconds] = useState<number>(0);

  useEffect(() => {
    if (authBlockSeconds <= 0) return;
    const timer = setInterval(() => {
      setAuthBlockSeconds(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [authBlockSeconds]);

  // Revert activeTab from 'groups' to 'inbox' if groups permission is revoked or disabled
  useEffect(() => {
    if (activeTab === 'groups' && currentUser?.featuresEnabled?.groups !== true) {
      setActiveTab('inbox');
    }
  }, [activeTab, currentUser?.featuresEnabled?.groups]);

  // Revert activeTab from 'ads-responses' to 'inbox' if adsResponses permission is revoked or disabled
  useEffect(() => {
    if (activeTab === 'ads-responses' && currentUser?.featuresEnabled?.adsResponses !== true) {
      setActiveTab('inbox');
    }
  }, [activeTab, currentUser?.featuresEnabled?.adsResponses]);

  // Deep cleanup on user switch (e.g. User A logs out and User B logs in)
  useEffect(() => {
    const currentId = currentUser?._id || null;
    const prevId = activeUserIdRef.current;

    if (prevId && currentId && prevId !== currentId) {
      console.log(`[USER IDENTITY SWITCH] Switched user from ${prevId} to ${currentId}. Purging prior session state.`);
      if (socketRef.current) {
        try { socketRef.current.disconnect(); } catch (e) {}
        socketRef.current = null;
      }
      activeUserIdRef.current = currentId;
      chatsOwnerIdRef.current = currentId;
      messagesCacheRef.current = {};
      selectedContactRef.current = null;
      lastSelectedPhoneRef.current = '';
      hasLoadedContactsOnceRef.current = false;
      lastContactsFilterKeyRef.current = '';
      chatsPageRef.current = 1;
      isFetchingChatsRef.current = false;
      pendingTopRefreshRef.current = false;
      if (autoFetchNextTimeoutRef.current) clearTimeout(autoFetchNextTimeoutRef.current);
      if (chatSearchDebounceRef.current) clearTimeout(chatSearchDebounceRef.current);

      setSelectedContact(null);
      setMessages([]);
      setContacts([]);
      setServerSearchChatResults([]);
      setSearchContactQuery('');
      setChatSearchQuery('');

      try {
        const cached = localStorage.getItem(`whatsapp_crm_chats_${currentId}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setActiveChats(parsed.filter((c: any) => c && c.phone && !c.phone.includes('15556549046')));
          } else {
            setActiveChats([]);
          }
        } else {
          setActiveChats([]);
        }
      } catch (e) {
        setActiveChats([]);
      }
    } else if (currentId) {
      activeUserIdRef.current = currentId;
    }
  }, [currentUser?._id]);

  // Helper: Show Toast
  const showToastMsg = useCallback((message: string, type: 'success' | 'error' | 'info' | 'warning' = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: 'success' });
    }, 5000);
  }, []);

  // Helper: Render Toast via Portal directly to document.body (Never blurred by modal backdrops)
  const renderToastElement = () => {
    if (!toast.show) return null;
    return createPortal(
      <div
        className={`toast toast-${toast.type}`}
        style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          zIndex: 2147483647
        }}
      >
        {toast.type === 'error' || toast.type === 'warning' ? (
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
        ) : (
          <Check size={18} style={{ flexShrink: 0 }} />
        )}
        <span style={{ flex: 1, lineHeight: '1.4' }}>{toast.message}</span>
        <button
          type="button"
          onClick={() => setToast({ show: false, message: '', type: 'success' })}
          style={{
            background: 'none',
            border: 'none',
            color: 'inherit',
            opacity: 0.85,
            cursor: 'pointer',
            padding: '2px',
            display: 'flex',
            alignItems: 'center',
            marginLeft: '8px'
          }}
          title="Dismiss"
        >
          <X size={15} />
        </button>
      </div>,
      document.body
    );
  };

  // Auth Functions
  const handleSuperAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBlockSeconds > 0) return;
    setIsSubmittingAuth(true);
    try {
      const res = await fetch(`${API_BASE}/auth/super-admin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail, password: authPassword })
      });
      const data = await res.json();

      if (res.ok) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        setToken(data.token);
        setCurrentUser(data.user);
        setIsAdminView(true);
        setIsSuperAdminPortal(false);
        window.history.pushState({}, '', '/admin');
        showToastMsg('Super Admin login successful!', 'success');
        setAuthEmail('');
        setAuthPassword('');
      } else {
        if (res.status === 429 && data.retryAfterSeconds) {
          setAuthBlockSeconds(data.retryAfterSeconds);
        }
        showToastMsg(data.error || 'Super Admin login failed', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingAuth(true);
    try {
      const isLogin = authMode === 'login';

      // Determine separate endpoints for client vs admin
      let endpoint = '';
      if (isAdminView) {
        endpoint = isLogin ? '/admin/auth/login' : '/admin/auth/register';
      } else {
        endpoint = isLogin ? '/auth/login' : '/auth/register';
      }

      // Format payload based on role context
      const payload = isLogin
        ? { email: authEmail, password: authPassword }
        : (isAdminView
          ? {
            name: authName,
            email: authEmail,
            password: authPassword,
            confirmPassword: authConfirmPassword
          }
          : {
            name: authName,
            email: authEmail,
            phone: authPhone,
            password: authPassword,
            confirmPassword: authConfirmPassword
          }
        );

      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.ok) {
        if (isLogin) {
          if (isAdminView && data.user.role !== 'admin' && data.user.role !== 'superadmin') {
            showToastMsg('Access denied. Admin role required.', 'error');
            return;
          }

          // Disconnect any lingering socket and purge previous user state
          if (socketRef.current) {
            try { socketRef.current.disconnect(); } catch (e) {}
            socketRef.current = null;
          }
          activeUserIdRef.current = data.user._id;
          chatsOwnerIdRef.current = data.user._id;
          messagesCacheRef.current = {};
          selectedContactRef.current = null;
          lastSelectedPhoneRef.current = '';
          hasLoadedContactsOnceRef.current = false;
          lastContactsFilterKeyRef.current = '';
          chatsPageRef.current = 1;
          isFetchingChatsRef.current = false;
          pendingTopRefreshRef.current = false;
          if (autoFetchNextTimeoutRef.current) clearTimeout(autoFetchNextTimeoutRef.current);
          if (chatSearchDebounceRef.current) clearTimeout(chatSearchDebounceRef.current);

          setSelectedContact(null);
          setMessages([]);
          setContacts([]);
          setServerSearchChatResults([]);
          setSearchContactQuery('');
          setChatSearchQuery('');

          // Load cached chats for this specific user if available
          try {
            const cached = localStorage.getItem(`whatsapp_crm_chats_${data.user._id}`);
            if (cached) {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setActiveChats(parsed.filter((c: any) => c && c.phone && !c.phone.includes('15556549046')));
              } else {
                setActiveChats([]);
              }
            } else {
              setActiveChats([]);
            }
          } catch (e) {
            setActiveChats([]);
          }

          localStorage.setItem('token', data.token);
          localStorage.setItem('user', JSON.stringify(data.user));
          setToken(data.token);
          hasInitialTabSet.current = false;
          setAssignedAgentFilter(data.user.role === 'agent' ? 'me' : 'all');
          setCurrentUser(data.user);
          showToastMsg('Login successful!', 'success');
          // Clear inputs
          setAuthEmail('');
          setAuthPassword('');
        } else {
          showToastMsg('Registration successful! Please login.', 'success');
          setAuthMode('login');
          // Update adminExists state immediately if admin just signed up
          if (isAdminView) {
            setAdminExists(true);
          }
          // Clear register fields
          setAuthName('');
          setAuthEmail('');
          setAuthPhone('');
          setAuthPassword('');
          setAuthConfirmPassword('');
        }
      } else {
        if (res.status === 429 && data.retryAfterSeconds) {
          setAuthBlockSeconds(data.retryAfterSeconds);
        }
        if (data.isTimePeriodOver) {
          fetchActiveSystemMessages();
          setExpiryModalData({
            title: data.isParentExpired ? 'Team Access Expired' : 'Account Access Expired',
            message: data.error || 'Your CRM account access period has expired. To restore access and keep your account active, please contact our support team to extend your subscription.'
          });
        }
        showToastMsg(data.error || 'Authentication failed', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLogout = () => {
    // Disconnect and nullify socket immediately
    if (socketRef.current) {
      console.log('[LOGOUT] Disconnecting Socket.IO...');
      try {
        socketRef.current.disconnect();
      } catch (e) {}
      socketRef.current = null;
    }

    stopIncomingRingtone();

    // Reset caches, refs and ownership
    activeUserIdRef.current = null;
    chatsOwnerIdRef.current = null;
    messagesCacheRef.current = {};
    selectedContactRef.current = null;
    lastSelectedPhoneRef.current = '';
    hasLoadedContactsOnceRef.current = false;
    lastContactsFilterKeyRef.current = '';
    chatsPageRef.current = 1;
    isFetchingChatsRef.current = false;
    pendingTopRefreshRef.current = false;
    if (autoFetchNextTimeoutRef.current) clearTimeout(autoFetchNextTimeoutRef.current);
    if (chatSearchDebounceRef.current) clearTimeout(chatSearchDebounceRef.current);

    localStorage.removeItem('token');
    localStorage.removeItem('user');
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('whatsapp_crm_')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => localStorage.removeItem(k));
    } catch (e) {
      console.warn('Failed to clear cached CRM data on logout:', e);
    }
    setToken(null);
    setCurrentUser(null);
    setSelectedContact(null);
    setMessages([]);
    setContacts([]);
    setActiveChats([]);
    setTemplates([]);
    setServerSearchChatResults([]);
    setSearchContactQuery('');
    setChatSearchQuery('');
    hasInitialTabSet.current = false;
    showToastMsg('Logged out successfully', 'success');
  };

  // Admin logic and helpers
  const fetchSystemMessages = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/system-messages`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setSystemMessages(data.messages || []);
      }
    } catch (err) {
      console.error('Error fetching system messages:', err);
    }
  };

  const fetchActiveSystemMessages = async () => {
    try {
      const res = await fetch(`${API_BASE}/system-messages/active`);
      const data = await res.json();
      if (res.ok && data.activeMessages) {
        setActiveSystemMessages(data.activeMessages);
      }
    } catch (err) {
      console.error('Error fetching active system messages:', err);
    }
  };

  const handleSaveSystemMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sysMsgTitle.trim() || !sysMsgContent.trim()) {
      showToastMsg('Please enter both title and content.', 'error');
      return;
    }

    const payload = {
      category: sysMsgCategory,
      title: sysMsgTitle,
      content: sysMsgContent,
      phone: sysMsgPhone,
      isActive: sysMsgIsActive
    };

    try {
      const url = editingSystemMessage
        ? `${API_BASE}/system-messages/${editingSystemMessage._id}`
        : `${API_BASE}/system-messages`;
      const method = editingSystemMessage ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.ok) {
        showToastMsg(editingSystemMessage ? 'System message updated!' : 'System message created!', 'success');
        setIsSystemMessageModalOpen(false);
        setEditingSystemMessage(null);
        setSysMsgTitle('');
        setSysMsgContent('');
        setSysMsgPhone('');
        setSysMsgIsActive(true);
        fetchSystemMessages();
        fetchActiveSystemMessages();
      } else {
        showToastMsg(data.error || 'Failed to save system message', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleToggleSystemMessageActive = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/system-messages/${id}/toggle`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('Active status updated!', 'success');
        fetchSystemMessages();
        fetchActiveSystemMessages();
      } else {
        showToastMsg(data.error || 'Failed to toggle status', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleDeleteSystemMessage = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this system message?')) return;
    try {
      const res = await fetch(`${API_BASE}/system-messages/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('System message deleted!', 'success');
        fetchSystemMessages();
        fetchActiveSystemMessages();
      } else {
        showToastMsg(data.error || 'Failed to delete system message', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const fetchAdminUsers = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/admin/users`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        setAdminUsers(data);
      } else {
        console.error('Failed to fetch users:', data.error);
        if (res.status === 403) {
          showToastMsg('Access denied. Admin role required.', 'error');
          handleLogout();
        }
      }
    } catch (err) {
      console.error('API error fetching admin users:', err);
    }
  };

  const handleToggleUserPermission = async (userId: string, key: 'templates' | 'bulkSender' | 'automation' | 'teamManagement' | 'apiAccessKeyEnabled' | 'catalog' | 'flows' | 'aiNode' | 'email' | 'groups' | 'adsResponses', value: boolean) => {
    try {
      const userToUpdate = adminUsers.find(u => u._id === userId);
      if (!userToUpdate) return;

      let bodyPayload: any = {};
      if (key === 'apiAccessKeyEnabled') {
        bodyPayload.apiAccessKeyEnabled = value;
      } else {
        bodyPayload.featuresEnabled = {
          ...userToUpdate.featuresEnabled,
          [key]: value
        };
      }

      const res = await fetch(`${API_BASE}/admin/users/${userId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(bodyPayload)
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('Permissions updated successfully!', 'success');
        fetchAdminUsers();
      } else {
        showToastMsg(data.error || 'Failed to update permissions', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  // Catalog Product Modal helper functions
  const handleSendCatalogMessage = async () => {
    if (!selectedContact) {
      showToastMsg('Please select a contact to send products to.', 'error');
      return;
    }

    setIsSendingMessage(true);
    try {
      if (productSendFormat === 'NORMAL_TEXT') {
        if (productMessageType === 'SINGLE') {
          if (!selectedProduct) {
            showToastMsg('Please select a product to send.', 'error');
            setIsSendingMessage(false);
            return;
          }

          let captionLines: string[] = [];
          if (productMessageText && productMessageText.trim()) {
            captionLines.push(productMessageText.trim());
          }
          captionLines.push(`🛍️ *${selectedProduct.name}*`);
          captionLines.push(`• Price: ${selectedProduct.currency || 'INR'} ${selectedProduct.price.toFixed(2)}`);
          if (selectedProduct.retailerId) captionLines.push(`• SKU: ${selectedProduct.retailerId}`);
          if (selectedProduct.description) captionLines.push(`\n${selectedProduct.description}`);
          if (productMessageFooter && productMessageFooter.trim()) {
            captionLines.push(`\n_${productMessageFooter.trim()}_`);
          }

          const caption = captionLines.join('\n');
          const hasImage = !!(selectedProduct.imageUrl && selectedProduct.imageUrl.startsWith('http'));

          const payload: any = {
            phone: selectedContact.phone,
            type: hasImage ? 'IMAGE' : 'TEXT',
            text: caption
          };
          if (hasImage) {
            payload.publicFileUrl = selectedProduct.imageUrl;
          }

          const res = await fetch(`${API_BASE}/messages/send`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify(payload)
          });
          const data = await res.json();
          if (res.ok) {
            showToastMsg('Product message sent successfully with image!', 'success');
            setIsProductModalOpen(false);
            fetchMessages(selectedContact.phone);
            fetchContacts();
            fetchActiveChats();
          } else {
            showToastMsg(data.error || 'Failed to send product message.', 'error');
          }
        } else if (productMessageType === 'MULTI') {
          if (selectedProductsList.length === 0) {
            showToastMsg('Please select at least one product.', 'error');
            setIsSendingMessage(false);
            return;
          }

          // Optional intro text if header or body description entered
          if ((productMessageHeader && productMessageHeader.trim()) || (productMessageText && productMessageText.trim())) {
            let introLines: string[] = [];
            if (productMessageHeader && productMessageHeader.trim()) {
              introLines.push(`📋 *${productMessageHeader.trim()}*`);
            }
            if (productMessageText && productMessageText.trim()) {
              introLines.push(productMessageText.trim());
            }
            await fetch(`${API_BASE}/messages/send`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify({
                phone: selectedContact.phone,
                type: 'TEXT',
                text: introLines.join('\n\n')
              })
            });
          }

          // Send each selected product as a rich image card message (or text message if no image)
          for (const p of selectedProductsList) {
            let itemLines: string[] = [];
            itemLines.push(`🛍️ *${p.name}*`);
            itemLines.push(`• Price: ${p.currency || 'INR'} ${p.price.toFixed(2)}`);
            if (p.retailerId) itemLines.push(`• SKU: ${p.retailerId}`);
            if (p.description) itemLines.push(`\n${p.description}`);

            const itemCaption = itemLines.join('\n');
            const hasImage = !!(p.imageUrl && p.imageUrl.startsWith('http'));

            const payload: any = {
              phone: selectedContact.phone,
              type: hasImage ? 'IMAGE' : 'TEXT',
              text: itemCaption
            };
            if (hasImage) {
              payload.publicFileUrl = p.imageUrl;
            }

            await fetch(`${API_BASE}/messages/send`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify(payload)
            });
          }

          showToastMsg('Selected catalog products sent successfully with images!', 'success');
          setIsProductModalOpen(false);
          fetchMessages(selectedContact.phone);
          fetchContacts();
          fetchActiveChats();
        } else {
          // CATALOG_LINK
          let textLines: string[] = [];
          if (productMessageText && productMessageText.trim()) textLines.push(productMessageText.trim());
          textLines.push(`🛍️ *Explore Our Shop Catalog*\nCheck out all our products available in store.`);
          if (productMessageFooter && productMessageFooter.trim()) textLines.push(`_${productMessageFooter.trim()}_`);

          const res = await fetch(`${API_BASE}/messages/send`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
              phone: selectedContact.phone,
              type: 'TEXT',
              text: textLines.join('\n\n')
            })
          });
          if (res.ok) {
            showToastMsg('Catalog link sent successfully!', 'success');
            setIsProductModalOpen(false);
            fetchMessages(selectedContact.phone);
            fetchContacts();
            fetchActiveChats();
          }
        }
      } else {
        let requestBody: any = {
          phone: selectedContact.phone,
          text: productMessageText
        };

        if (productMessageType === 'SINGLE') {
          if (!selectedProduct) {
            showToastMsg('Please select a product to send.', 'error');
            setIsSendingMessage(false);
            return;
          }
          requestBody.type = 'PRODUCT';
          requestBody.retailerId = selectedProduct.retailerId;
          requestBody.footer = productMessageFooter || undefined;
          requestBody.products = [{
            name: selectedProduct.name,
            price: selectedProduct.price,
            currency: selectedProduct.currency,
            sku: selectedProduct.retailerId,
            description: selectedProduct.description,
            imageUrl: selectedProduct.imageUrl
          }];
        } else if (productMessageType === 'MULTI') {
          if (selectedProductsList.length === 0) {
            showToastMsg('Please select at least one product.', 'error');
            setIsSendingMessage(false);
            return;
          }
          requestBody.type = 'PRODUCT_LIST';
          requestBody.header = productMessageHeader || undefined;
          requestBody.footer = productMessageFooter || undefined;
          requestBody.products = selectedProductsList.map((p: any) => ({
            name: p.name,
            price: p.price,
            currency: p.currency,
            sku: p.retailerId,
            description: p.description,
            imageUrl: p.imageUrl
          }));

          requestBody.sections = [
            {
              title: productMessageHeader || 'Featured Products',
              product_items: selectedProductsList.map(p => ({
                product_retailer_id: p.retailerId
              }))
            }
          ];
        } else if (productMessageType === 'CATALOG_LINK') {
          requestBody.type = 'CATALOG';
          requestBody.footer = productMessageFooter || undefined;
        }

        const res = await fetch(`${API_BASE}/messages/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(requestBody)
        });
        const data = await res.json();
        if (res.ok) {
          showToastMsg('Catalog message sent successfully!', 'success');
          setIsProductModalOpen(false);
          fetchMessages(selectedContact.phone);
          fetchContacts();
          fetchActiveChats();
        } else {
          showToastMsg(data.error || 'Failed to send catalog message.', 'error');
        }
      }
    } catch (err) {
      console.error('Error sending catalog message:', err);
      showToastMsg('Connection error sending catalog message.', 'error');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const extendAccessDate = (days: number | null) => {
    if (days === null) {
      setEditUserAccessEndDate('');
      setEditUserIsTimePeriodOver(false);
    } else {
      const d = new Date();
      d.setDate(d.getDate() + days);
      setEditUserAccessEndDate(d.toISOString().split('T')[0]);
      setEditUserIsTimePeriodOver(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newUserName,
          email: newUserEmail,
          phone: newUserPhone,
          password: newUserPassword,
          accessStartDate: newUserAccessStartDate ? newUserAccessStartDate : undefined,
          accessEndDate: newUserAccessEndDate ? newUserAccessEndDate : undefined,
          isTimePeriodOver: newUserIsTimePeriodOver
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('CRM User created successfully!', 'success');
        setIsAddUserModal(false);
        setNewUserName('');
        setNewUserEmail('');
        setNewUserPhone('');
        setNewUserPassword('');
        setNewUserAccessStartDate('');
        setNewUserAccessEndDate('');
        setNewUserIsTimePeriodOver(false);
        fetchAdminUsers();
      } else {
        showToastMsg(data.error || 'Failed to create user', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleSaveEditedUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminEditingUser) return;
    try {
      const isSuperAdmin = currentUser?.role === 'superadmin';
      const bodyPayload: any = {
        name: editUserName,
        email: editUserEmail,
        phone: editUserPhone,
        password: editUserPassword.trim() ? editUserPassword.trim() : undefined
      };
      if (isSuperAdmin) {
        bodyPayload.accessStartDate = editUserAccessStartDate ? editUserAccessStartDate : null;
        bodyPayload.accessEndDate = editUserAccessEndDate ? editUserAccessEndDate : null;
        bodyPayload.isTimePeriodOver = editUserIsTimePeriodOver;
      }
      const res = await fetch(`${API_BASE}/admin/users/${adminEditingUser._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(bodyPayload)
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('User details and access period updated successfully!', 'success');
        setIsEditingUserModal(false);
        setAdminEditingUser(null);
        fetchAdminUsers();
      } else {
        showToastMsg(data.error || 'Failed to update user', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!window.confirm('Are you sure you want to delete this user? All their data (contacts, messages, settings, templates) will be permanently deleted.')) {
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/admin/users/${userId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('User deleted successfully', 'success');
        fetchAdminUsers();
      } else {
        showToastMsg(data.error || 'Failed to delete user', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const [adminProfileName, setAdminProfileName] = useState(currentUser?.name || '');
  const [adminProfileEmail, setAdminProfileEmail] = useState(currentUser?.email || '');
  const [adminProfilePassword, setAdminProfilePassword] = useState('');
  const [adminProfileConfirmPassword, setAdminProfileConfirmPassword] = useState('');
  const [isSubmittingAdminProfile, setIsSubmittingAdminProfile] = useState(false);

  const handleUpdateAdminProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminProfilePassword && adminProfilePassword !== adminProfileConfirmPassword) {
      showToastMsg('Passwords do not match', 'error');
      return;
    }

    setIsSubmittingAdminProfile(true);
    try {
      const res = await fetch(`${API_BASE}/admin/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: adminProfileName,
          email: adminProfileEmail,
          password: adminProfilePassword
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('Profile updated successfully!', 'success');
        localStorage.setItem('user', JSON.stringify(data.user));
        setCurrentUser(data.user);
        setAdminProfilePassword('');
        setAdminProfileConfirmPassword('');
      } else {
        showToastMsg(data.error || 'Failed to update profile', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsSubmittingAdminProfile(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      setAdminProfileName(currentUser.name || '');
      setAdminProfileEmail(currentUser.email || '');
    }
  }, [currentUser]);

  useEffect(() => {
    if (token && isAdminView) {
      if (adminActiveTab === 'users') {
        fetchAdminUsers();
      } else if (adminActiveTab === 'templates') {
        fetchTemplates();
      }
    }
  }, [token, isAdminView, adminActiveTab]);

  useEffect(() => {
    const handleLocationChange = () => {
      const path = window.location.pathname;
      setIsSuperAdminPortal(path.startsWith('/sadmin-login'));
      setIsAdminView(path.startsWith('/admin') || path.startsWith('/sadmin-login'));
    };
    handleLocationChange();
    window.addEventListener('popstate', handleLocationChange);
    return () => window.removeEventListener('popstate', handleLocationChange);
  }, []);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingProfile(true);
    try {
      const res = await fetch(`${API_BASE}/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: profileName,
          email: profileEmail,
          password: profilePassword
        })
      });
      const data = await res.json();

      if (res.ok) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        setToken(data.token);
        setCurrentUser(data.user);
        showToastMsg('Profile updated successfully!', 'success');
        setIsProfileModalOpen(false);
        setProfilePassword('');
      } else {
        showToastMsg(data.error || 'Failed to update profile', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsSubmittingProfile(false);
    }
  };

  const handleOpenProfileModal = () => {
    if (currentUser) {
      setProfileName(currentUser.name || '');
      setProfileEmail(currentUser.email || '');
      setProfilePassword('');
      setShowProfilePassword(false);
    }
    setIsProfileModalOpen(true);
  };

  // API Calls: Settings
  const fetchSettings = async () => {
    try {
      const res = await fetch(`${API_BASE}/settings`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (res.status === 403) {
        return; // Silently skip settings sync for agents without settings permission
      }
      if (res.ok && data) {
        seedClientCache(`settings:${token}`, data, 60_000);
      }

      const hasMetaCredentials = Boolean(
        data.status === 'CONFIGURED' &&
        (data.accessToken || data.phoneNumberId)
      );

      if (data.status === 'CONFIGURED') {
        setSettings({
          appId: data.appId || '',
          appSecret: data.appSecret || '',
          phoneNumberId: data.phoneNumberId || '',
          businessAccountId: data.businessAccountId || '',
          accessToken: data.accessToken || '',
          catalogId: data.catalogId || ''
        });
      } else {
        setSettings({
          appId: '',
          appSecret: '',
          phoneNumberId: '',
          businessAccountId: '',
          accessToken: '',
          catalogId: ''
        });
      }

      // Check redirection conditions on initial login / refresh:
      // Condition 1: New user / no credentials added -> Show 'dashboard'
      // Condition 2: Existing user with Meta credentials added -> Redirect to 'inbox'
      if (!hasInitialTabSet.current) {
        hasInitialTabSet.current = true;
        if (hasMetaCredentials) {
          setActiveTab('inbox');
        } else {
          setActiveTab('dashboard');
        }
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  };

  const fetchApiKey = async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/api-key`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setApiKey(data.apiKey);
      }
    } catch (err) {
      console.error('Failed to load API Key:', err);
    }
  };

  const regenerateApiKey = async () => {
    if (!window.confirm('Are you sure you want to regenerate your API Access Key? Any existing integrations using the old key will stop working.')) {
      return;
    }
    setIsRegeneratingApiKey(true);
    try {
      const res = await fetch(`${API_BASE}/auth/api-key/regenerate`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setApiKey(data.apiKey);
        showToastMsg('API Access Key regenerated successfully!', 'success');
      } else {
        showToastMsg(data.error || 'Failed to regenerate API Key', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsRegeneratingApiKey(false);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsVerifyingSettings(true);
    try {
      const res = await fetch(`${API_BASE}/settings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(settings)
      });
      const data = await res.json();

      if (res.ok) {
        showToastMsg(data.message, 'success');
        fetchSettings();
      } else {
        showToastMsg(data.error || 'Failed to save settings', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsVerifyingSettings(false);
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await fetch(`${API_BASE}/notifications`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setNotifications(data);
      }
    } catch (err) {
      console.error('Failed to load notifications:', err);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    showConfirmModal({
      title: 'Delete Notification',
      message: 'Are you sure you want to delete this notification?',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      type: 'danger',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_BASE}/notifications/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            setNotifications(prev => prev.filter(n => n._id !== id));
            setSelectedNotifIds(prev => prev.filter(item => item !== id));
            if (expandedNotifId === id) setExpandedNotifId(null);
            showToastMsg('Notification deleted', 'success');
          } else {
            showToastMsg('Failed to delete notification', 'error');
          }
        } catch (err) {
          console.error('Failed to delete notification:', err);
        }
      }
    });
  };

  const handleDeleteSelectedNotifications = async () => {
    if (selectedNotifIds.length === 0) return;

    showConfirmModal({
      title: 'Delete Selected Notifications',
      message: `Are you sure you want to delete ${selectedNotifIds.length} selected notification(s)? This action cannot be undone.`,
      confirmText: `Delete (${selectedNotifIds.length})`,
      cancelText: 'Cancel',
      type: 'danger',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_BASE}/notifications/bulk-delete`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ ids: selectedNotifIds })
          });

          if (res.ok) {
            setNotifications(prev => prev.filter(n => !selectedNotifIds.includes(n._id)));
            setSelectedNotifIds([]);
            showToastMsg(`${selectedNotifIds.length} notifications deleted`, 'success');
          } else {
            showToastMsg('Failed to delete selected notifications', 'error');
          }
        } catch (err) {
          console.error('Failed to bulk delete notifications:', err);
          showToastMsg('Failed to delete selected notifications', 'error');
        }
      }
    });
  };

  const handleClearAllNotifications = async () => {
    if (notifications.length === 0) return;

    showConfirmModal({
      title: 'Clear All Notifications',
      message: 'Are you sure you want to clear ALL notifications? This action cannot be undone.',
      confirmText: 'Clear All',
      cancelText: 'Cancel',
      type: 'danger',
      onConfirm: async () => {
        try {
          const res = await fetch(`${API_BASE}/notifications/clear-all`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });

          if (res.ok) {
            setNotifications([]);
            setSelectedNotifIds([]);
            showToastMsg('All notifications cleared', 'success');
          } else {
            showToastMsg('Failed to clear notifications', 'error');
          }
        } catch (err) {
          console.error('Failed to clear all notifications:', err);
          showToastMsg('Failed to clear notifications', 'error');
        }
      }
    });
  };

  const handleToggleSelectAllNotifications = () => {
    if (selectedNotifIds.length === notifications.length) {
      setSelectedNotifIds([]);
    } else {
      setSelectedNotifIds(notifications.map(n => n._id));
    }
  };

  const handleToggleStarNotification = async (id: string, currentStarred: boolean) => {
    try {
      const res = await fetch(`${API_BASE}/notifications/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ starred: !currentStarred })
      });
      if (res.ok) {
        const updated = await res.json();
        setNotifications(prev => prev.map(n => n._id === id ? { ...n, starred: updated.starred } : n));
        showToastMsg(updated.starred ? 'Notification starred' : 'Notification unstarred', 'success');
      } else {
        showToastMsg('Failed to update notification', 'error');
      }
    } catch (err) {
      console.error('Failed to update notification:', err);
    }
  };

  const handleReadNotification = async (id: string) => {
    const notif = notifications.find(n => n._id === id);
    if (!notif) return;

    if (!notif.read) {
      try {
        const res = await fetch(`${API_BASE}/notifications/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ read: true })
        });
        if (res.ok) {
          const updated = await res.json();
          setNotifications(prev => prev.map(n => n._id === id ? { ...n, read: updated.read } : n));
        }
      } catch (err) {
        console.error('Failed to mark notification as read:', err);
      }
    }
  };

  const getAgentFilterQueryParam = (filterVal: string) => {
    if (filterVal === 'all') return '';
    if (filterVal === 'me') return currentUser?._id ? `?assignedAgentId=${currentUser._id}` : '';
    if (filterVal === 'unassigned') return '?assignedAgentId=null';
    return `?assignedAgentId=${filterVal}`;
  };

  // API Calls: Contacts
  const fetchContacts = async (
    filterVal?: string,
    pageNum = 1,
    limitNum = 100,
    isAppend = false,
    searchVal?: string,
    tagVal?: string,
    cfKeyVal?: string,
    cfValVal?: string
  ) => {
    try {
      if (!isAppend) {
        setIsLoadingContacts(true);
      }
      const activeFilter = filterVal !== undefined ? filterVal : assignedAgentFilter;
      const query = getAgentFilterQueryParam(activeFilter);
      const delimiter = query ? '&' : '?';
      let fullQuery = `${query}${delimiter}page=${pageNum}&limit=${limitNum}`;

      const s = searchVal !== undefined ? searchVal : searchContactQuery;
      if (s && s.trim() !== '') {
        fullQuery += `&search=${encodeURIComponent(s.trim())}`;
      }

      const t = tagVal !== undefined ? tagVal : selectedContactTagFilter;
      if (t && t.trim() !== '') {
        fullQuery += `&tag=${encodeURIComponent(t.trim())}`;
      }

      const cfK = cfKeyVal !== undefined ? cfKeyVal : contactCustomFieldKey;
      if (cfK && cfK.trim() !== '') {
        fullQuery += `&customFieldKey=${encodeURIComponent(cfK.trim())}`;
        const cfV = cfValVal !== undefined ? cfValVal : contactCustomFieldValue;
        if (cfV && cfV.trim() !== '') {
          fullQuery += `&customFieldValue=${encodeURIComponent(cfV.trim())}`;
        }
      }

      const res = await fetch(`${API_BASE}/contacts${fullQuery}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        hasLoadedContactsOnceRef.current = true;
        if (data.contacts && Array.isArray(data.contacts)) {
          if (isAppend) {
            setContacts(prev => {
              const existingIds = new Set(prev.map(c => c._id));
              const filteredNew = data.contacts.filter((c: Contact) => !existingIds.has(c._id));
              return [...prev, ...filteredNew];
            });
          } else {
            setContacts(data.contacts);
          }
          setContactsPagination(data.pagination);
          setContactsPage(data.pagination.page);
        } else if (Array.isArray(data)) {
          if (isAppend) {
            setContacts(prev => {
              const existingIds = new Set(prev.map(c => c._id));
              const filteredNew = data.filter((c: Contact) => !existingIds.has(c._id));
              return [...prev, ...filteredNew];
            });
          } else {
            setContacts(data);
          }
          setContactsPagination({ total: data.length, page: 1, limit: data.length, totalPages: 1, hasMore: false });
        }
      }
    } catch (err) {
      console.error('Failed to load contacts:', err);
    } finally {
      if (!isAppend) {
        setIsLoadingContacts(false);
      }
    }
  };

  const isFetchingChatsRef = React.useRef(false);
  const pendingTopRefreshRef = React.useRef(false);
  const activeChatsRef = React.useRef<Contact[]>(activeChats);
  const assignedAgentFilterRef = React.useRef<string>(assignedAgentFilter);

  useEffect(() => {
    activeChatsRef.current = activeChats;
  }, [activeChats]);

  useEffect(() => {
    assignedAgentFilterRef.current = assignedAgentFilter;
  }, [assignedAgentFilter]);

  const CHAT_PAGE_SIZE = 50;

  const mergeChatsSorted = (existing: Contact[], incoming: Contact[]) => {
    const map = new Map<string, Contact>();
    for (const c of existing) {
      if (!c || !c.phone) continue;
      const key = (c.phone || '').replace(/\D/g, '') || c.phone;
      map.set(key, c);
    }
    for (const c of incoming) {
      if (!c || !c.phone) continue;
      const key = (c.phone || '').replace(/\D/g, '') || c.phone;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, c);
      } else {
        const prevTime = new Date(prev.lastMessage?.createdAt || prev.lastActivity || 0).getTime();
        const incTime = new Date(c.lastMessage?.createdAt || c.lastActivity || 0).getTime();
        const useIncomingMsg = !prev.lastMessage || incTime >= prevTime;
        map.set(key, {
          ...prev,
          ...c,
          lastActivity: useIncomingMsg ? (c.lastActivity || prev.lastActivity) : prev.lastActivity,
          lastMessage: useIncomingMsg ? c.lastMessage : prev.lastMessage
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const tA = new Date(a.lastMessage?.createdAt || a.lastActivity || 0).getTime();
      const tB = new Date(b.lastMessage?.createdAt || b.lastActivity || 0).getTime();
      return tB - tA;
    });
  };

  const fetchActiveChats = async (filterVal?: string, pageNum = 1, isAppend = false, isMergeTop = false) => {
    if (!token) return;
    const activeFilter = filterVal !== undefined ? filterVal : assignedAgentFilterRef.current;
    const isFilterChanged = activeFilter !== lastFilterRef.current;

    // If a fetch is already in-flight, queue a top refresh so real-time updates are never lost
    if (isFetchingChatsRef.current) {
      if (!isAppend) {
        pendingTopRefreshRef.current = true;
      }
      return;
    }
    isFetchingChatsRef.current = true;

    const limitVal = CHAT_PAGE_SIZE;
    const effectiveMergeTop = isMergeTop && !isFilterChanged && !isAppend && activeChatsRef.current.length > 0;

    if (pageNum === 1 && !isAppend && isFilterChanged) {
      if (autoFetchNextTimeoutRef.current) clearTimeout(autoFetchNextTimeoutRef.current);
      chatsPageRef.current = 1;
      setChatsPage(1);
      setHasMoreChats(true);
      lastFilterRef.current = activeFilter;
      setActiveChats(prev => {
        if (prev.length === 0) setIsLoadingChats(true);
        return prev;
      });
    }

    try {
      const baseQuery = getAgentFilterQueryParam(activeFilter);
      const separator = baseQuery ? '&' : '?';
      const fetchPage = effectiveMergeTop ? 1 : pageNum;
      const finalUrl = `${API_BASE}/chats${baseQuery}${separator}page=${fetchPage}&limit=${limitVal}`;

      const res = await fetch(finalUrl, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'ngrok-skip-browser-warning': 'true'
        }
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        const cleanData = data.filter((c: any) => c && c.phone && !c.phone.includes('15556549046'));
        const xHasMoreHeader = res.headers.get('X-Has-More');
        const serverHasMore = xHasMoreHeader !== null
          ? xHasMoreHeader === 'true'
          : data.length >= limitVal;

        if (isAppend) {
          chatsPageRef.current = pageNum;
          setChatsPage(pageNum);
          setActiveChats(prev => mergeChatsSorted(prev, cleanData));
          setHasMoreChats(serverHasMore);
        } else if (effectiveMergeTop) {
          setActiveChats(prev => mergeChatsSorted(prev, cleanData));
          if (currentUser?._id) {
            chatsOwnerIdRef.current = currentUser._id;
          }
        } else {
          chatsPageRef.current = 1;
          setChatsPage(1);
          setActiveChats(mergeChatsSorted([], cleanData));
          setHasMoreChats(serverHasMore);
          if (currentUser?._id) {
            chatsOwnerIdRef.current = currentUser._id;
          }
        }

        // Also synchronize currently selected contact's tags and metadata if open
        setSelectedContact(prev => {
          if (!prev) return prev;
          const cleanPrev = (prev.phone || '').replace(/\D/g, '');
          const fresh = cleanData.find((c: any) => {
            const cleanC = (c.phone || '').replace(/\D/g, '');
            return cleanC === cleanPrev || c.phone === prev.phone;
          });
          if (fresh) {
            const isTagsEqual = JSON.stringify(prev.tags || []) === JSON.stringify(fresh.tags || []);
            const isNameEqual = prev.name === fresh.name;
            const isStarredEqual = prev.isStarred === fresh.isStarred;
            const isNeedsActionEqual = prev.needsAction === fresh.needsAction;
            if (isTagsEqual && isNameEqual && isStarredEqual && isNeedsActionEqual) {
              return prev;
            }
            return {
              ...prev,
              ...fresh,
              tags: fresh.tags || prev.tags,
              customAttributes: fresh.customAttributes || prev.customAttributes
            };
          }
          return prev;
        });
      }
    } catch (err) {
      console.error('Failed to load active chats:', err);
    } finally {
      isFetchingChatsRef.current = false;
      setIsLoadingChats(false);
      if (pendingTopRefreshRef.current) {
        pendingTopRefreshRef.current = false;
        fetchActiveChats(assignedAgentFilterRef.current, 1, false, activeChatsRef.current.length > 0);
      }
    }
  };

  const handleChatListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const container = e.currentTarget;
    // 300px threshold allows seamless, continuous loading as the user scrolls down
    if (container.scrollHeight - container.scrollTop - container.clientHeight < 300) {
      if (hasMoreChats && !isLoadingMoreChats && !isLoadingChats && !isFetchingChatsRef.current) {
        setIsLoadingMoreChats(true);
        const nextPage = chatsPageRef.current + 1;
        fetchActiveChats(assignedAgentFilterRef.current, nextPage, true, false).finally(() => {
          setIsLoadingMoreChats(false);
        });
      }
    }
  };

  const renderChatSkeletons = () => {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px' }}>
        {[1, 2, 3, 4, 5].map((item) => (
          <div
            key={item}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '10px',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.04)',
              animation: 'pulse-chats-loader 1.5s infinite ease-in-out'
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                background: 'rgba(255, 255, 255, 0.08)'
              }}
            />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div
                style={{
                  width: '60%',
                  height: '14px',
                  borderRadius: '4px',
                  background: 'rgba(255, 255, 255, 0.08)'
                }}
              />
              <div
                style={{
                  width: '80%',
                  height: '10px',
                  borderRadius: '4px',
                  background: 'rgba(255, 255, 255, 0.05)'
                }}
              />
            </div>
          </div>
        ))}
        <style dangerouslySetInnerHTML={{
          __html: `
          @keyframes pulse-chats-loader {
            0% { opacity: 0.6; }
            50% { opacity: 1; }
            100% { opacity: 0.6; }
          }
        `}} />
      </div>
    );
  };

  // API Calls: Team Members (Workspace Agents)
  const fetchTeamMembers = async (silent: boolean = false) => {
    if (!token || currentUser?.role !== 'user') return;
    if (currentUser?.featuresEnabled?.teamManagement === false) return;
    try {
      const query = new URLSearchParams({
        search: teamSearch,
        page: teamPage.toString(),
        limit: '10'
      });
      const res = await fetch(`${API_BASE}/team?${query}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const resData = await res.json();
      if (res.ok && resData.success) {
        setTeamMembers(resData.data.members);
        setTeamPagination(resData.data.pagination);
      } else {
        if (!silent) {
          showToastMsg(resData.message || 'Failed to load team members', 'error');
        }
      }
    } catch (err: any) {
      if (!silent) {
        showToastMsg(err.message || 'Failed to connect to server', 'error');
      }
    }
  };

  const handleAddOrUpdateTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamForm.name || !teamForm.email || !teamForm.phone) {
      showToastMsg('Name, Email, and Phone fields are required', 'error');
      return;
    }

    if (!editingTeamMember && (!teamForm.password || !teamForm.confirmPassword)) {
      showToastMsg('Password fields are required for new team members', 'error');
      return;
    }

    if (teamForm.password && teamForm.password !== teamForm.confirmPassword) {
      showToastMsg('Passwords do not match', 'error');
      return;
    }

    if (teamForm.password) {
      const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
      if (!PASSWORD_REGEX.test(teamForm.password)) {
        showToastMsg('Password does not meet required security standards', 'error');
        return;
      }
    }

    setIsSubmittingTeam(true);
    try {
      const url = editingTeamMember
        ? `${API_BASE}/team/${editingTeamMember._id}`
        : `${API_BASE}/team`;
      const method = editingTeamMember ? 'PUT' : 'POST';

      const bodyData: any = {
        name: teamForm.name,
        email: teamForm.email,
        phone: teamForm.phone,
        status: editingTeamMember ? editingTeamMember.status : 'active',
        permissions: agentPermissions
      };

      if (teamForm.password) {
        bodyData.password = teamForm.password;
      }

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(bodyData)
      });

      const resData = await res.json();
      if (res.ok && resData.success) {
        showToastMsg(editingTeamMember ? 'Team member updated successfully!' : 'Team member added successfully!', 'success');
        setIsTeamModalOpen(false);
        setEditingTeamMember(null);
        setTeamForm({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
        setShowTeamPassword(false);
        setShowTeamConfirmPassword(false);
        fetchTeamMembers(false);
      } else {
        showToastMsg(resData.message || 'Action failed', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to save team member', 'error');
    } finally {
      setIsSubmittingTeam(false);
    }
  };

  const handleDeleteTeamMember = async (memberId: string) => {
    if (!window.confirm('Are you sure you want to remove this team member? They will be soft-deleted.')) return;
    try {
      const res = await fetch(`${API_BASE}/team/${memberId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const resData = await res.json();
      if (res.ok && resData.success) {
        showToastMsg('Team member removed successfully!', 'success');
        fetchTeamMembers(false);
      } else {
        showToastMsg(resData.message || 'Failed to delete team member', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Connection error', 'error');
    }
  };

  // API Calls: Quick Replies
  const fetchQuickReplies = async () => {
    try {
      const res = await fetch(`${API_BASE}/quick-replies`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setQuickReplies(data);
      }
    } catch (err) {
      console.error('Failed to load quick replies:', err);
    }
  };

  const handleSaveQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShortcut.trim() || !newMessageText.trim()) {
      showToastMsg('Please fill out both shortcut and message fields', 'error');
      return;
    }

    setIsSavingQuickReply(true);
    try {
      const res = await fetch(`${API_BASE}/quick-replies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          shortcut: newShortcut.trim(),
          message: newMessageText.trim()
        })
      });

      const data = await res.json();
      if (res.ok) {
        showToastMsg('Quick reply saved successfully!', 'success');
        setNewShortcut('');
        setNewMessageText('');
        fetchQuickReplies();
      } else {
        showToastMsg(data.error || 'Failed to save quick reply', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsSavingQuickReply(false);
    }
  };

  const handleDeleteQuickReply = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this quick reply?')) return;
    try {
      const res = await fetch(`${API_BASE}/quick-replies/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        showToastMsg('Quick reply deleted successfully', 'success');
        fetchQuickReplies();
      } else {
        const data = await res.json();
        showToastMsg(data.error || 'Failed to delete quick reply', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleOpenContactModal = (contact: Contact | null = null) => {
    if (contact) {
      setEditingContact(contact);
      setContactName(contact.name);
      setContactPhone(contact.phone);
      setContactEmail(contact.email || '');
      setContactTags(contact.tags ? contact.tags.join(', ') : '');
      if (contact.customAttributes) {
        setModalCustomFields(Object.entries(contact.customAttributes).map(([key, value]) => ({ key, value })));
      } else {
        setModalCustomFields([]);
      }
    } else {
      setEditingContact(null);
      setContactName('');
      setContactPhone('');
      setContactEmail('');
      setContactTags('');
      setModalCustomFields([]);
    }
    setIsContactModalOpen(true);
  };

  const handleOpenContactModalForNewNumber = (name: string, phone: string) => {
    setEditingContact(null);
    setContactName(name);
    setContactPhone(phone);
    setContactEmail('');
    setContactTags('');
    setModalCustomFields([]);
    setIsContactModalOpen(true);
  };

  const handleShareContacts = async () => {
    if (!selectedContact || selectedContactsToShare.length === 0) return;

    const contactsPayload = selectedContactsToShare.map(c => {
      const nameParts = c.name.trim().split(/\s+/);
      const firstName = nameParts[0] || '';
      const lastName = nameParts.slice(1).join(' ') || '';
      let phoneWithPlus = c.phone;
      if (!phoneWithPlus.startsWith('+')) {
        phoneWithPlus = `+${phoneWithPlus}`;
      }
      return {
        name: {
          formatted_name: c.name,
          first_name: firstName,
          last_name: lastName
        },
        phones: [
          {
            phone: phoneWithPlus,
            type: "CELL"
          }
        ]
      };
    });

    try {
      const res = await fetch(`${API_BASE}/messages/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: selectedContact.phone,
          contacts: contactsPayload
        })
      });

      const data = await res.json();
      if (res.ok) {
        setIsShareContactModalOpen(false);
        setSelectedContactsToShare([]);
        setShareContactSearchQuery('');
        fetchMessages(selectedContact.phone);
        fetchContacts();
        fetchActiveChats();
      } else {
        showToastMsg(data.error || 'Failed to share contacts', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTags = typeof contactTags === 'string'
      ? contactTags.split(',').map(tag => tag.trim()).filter(tag => tag.length > 0)
      : (Array.isArray(contactTags) ? contactTags : []);

    const customAttributesObj = modalCustomFields.reduce((acc, field) => {
      if (field.key.trim()) {
        acc[field.key.trim()] = field.value;
      }
      return acc;
    }, {} as Record<string, string>);

    const payload = {
      name: contactName,
      phone: contactPhone,
      email: contactEmail,
      tags: parsedTags,
      customAttributes: customAttributesObj
    };

    try {
      let res;
      if (editingContact) {
        res = await fetch(`${API_BASE}/contacts/${editingContact._id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      } else {
        res = await fetch(`${API_BASE}/contacts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      }

      const data = await res.json();
      if (res.ok) {
        showToastMsg(
          editingContact ? 'Contact updated successfully!' : 'Contact added successfully!',
          'success'
        );
        setIsContactModalOpen(false);
        fetchContacts();
        fetchActiveChats();

        if (selectedContact && (selectedContact.phone === data.phone || selectedContact._id === data._id || !selectedContact._id)) {
          setSelectedContact(data);
        }

        if (pendingTemplateActionAfterContactSave) {
          setPendingTemplateActionAfterSave(false);
          setShowTemplateDropdown(true);
          setShowAttachMenu(false);
          setShowSlashMenu(false);
        }
      } else {
        showToastMsg(data.error || 'Failed to save contact', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const [isExportingContacts, setIsExportingContacts] = useState(false);

  const handleExportAllContacts = async (filename?: string) => {
    try {
      setIsExportingContacts(true);
      showToastMsg('Fetching all stored contacts from database, please wait...', 'warning');

      const activeFilter = assignedAgentFilter;
      const query = getAgentFilterQueryParam(activeFilter);
      const delimiter = query ? '&' : '?';
      let fullQuery = `${query}${delimiter}all=true`;

      if (searchContactQuery && searchContactQuery.trim() !== '') {
        fullQuery += `&search=${encodeURIComponent(searchContactQuery.trim())}`;
      }
      if (selectedContactTagFilter && selectedContactTagFilter.trim() !== '') {
        fullQuery += `&tag=${encodeURIComponent(selectedContactTagFilter.trim())}`;
      }
      if (contactCustomFieldKey && contactCustomFieldKey.trim() !== '') {
        fullQuery += `&customFieldKey=${encodeURIComponent(contactCustomFieldKey.trim())}`;
        if (contactCustomFieldValue && contactCustomFieldValue.trim() !== '') {
          fullQuery += `&customFieldValue=${encodeURIComponent(contactCustomFieldValue.trim())}`;
        }
      }

      const res = await fetch(`${API_BASE}/contacts${fullQuery}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      const allContacts: Contact[] = data.contacts || (Array.isArray(data) ? data : []);

      if (!allContacts || allContacts.length === 0) {
        showToastMsg('No contacts found to export.', 'warning');
        return;
      }

      const XLSX = await import('xlsx');
      const formattedData = allContacts.map(c => {
        const row: any = {
          'Name': c.name || '',
          'Phone Number': c.phone || '',
          'Email': c.email || '',
          'Tags': Array.isArray(c.tags) ? c.tags.join(', ') : (c.tags || ''),
          'About': c.about || '',
          'Notes': c.notes || ''
        };
        if (c.customAttributes) {
          const entries = c.customAttributes instanceof Map ? Array.from(c.customAttributes.entries()) : Object.entries(c.customAttributes);
          entries.forEach(([k, v]) => {
            if (k) row[`Custom: ${k}`] = v;
          });
        }
        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(formattedData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Contacts');
      const fname = filename || `contacts_${selectedContactTagFilter || 'all'}_${Date.now()}.xlsx`;
      XLSX.writeFile(workbook, fname);
      showToastMsg(`Successfully exported all ${allContacts.length} contacts!`, 'success');
    } catch (err: any) {
      console.error('Failed to export all contacts:', err);
      showToastMsg('Failed to export contacts Excel file', 'error');
    } finally {
      setIsExportingContacts(false);
    }
  };

  const handleExportExcel = async (contactsToExport: Contact[], filename: string) => {
    try {
      const XLSX = await import('xlsx');
      const formattedData = contactsToExport.map(c => {
        const row: any = {
          'Name': c.name,
          'Phone Number': c.phone,
          'Email': c.email || '',
          'Tags': c.tags ? c.tags.join(', ') : ''
        };
        if (c.customAttributes) {
          const entries = c.customAttributes instanceof Map ? Array.from(c.customAttributes.entries()) : Object.entries(c.customAttributes);
          entries.forEach(([k, v]) => {
            if (k) row[`Custom: ${k}`] = v;
          });
        }
        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(formattedData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Contacts');
      XLSX.writeFile(workbook, filename);
      showToastMsg('Excel exported successfully!', 'success');
    } catch (err: any) {
      console.error('Failed to export Excel:', err);
      showToastMsg('Failed to export Excel file', 'error');
    }
  };

  const [importingFile, setImportingFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const handleImportContacts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importingFile) {
      showToastMsg('Please select a file to import', 'error');
      return;
    }
    setIsImporting(true);
    try {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const data = evt.target?.result;
          const xlsx = await import('xlsx');
          const workbook = xlsx.read(data, { type: 'binary' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const rawRows = xlsx.utils.sheet_to_json(worksheet) as any[];

          if (rawRows.length === 0) {
            showToastMsg('The uploaded file contains no data rows', 'error');
            setIsImporting(false);
            return;
          }

          const formattedContacts = rawRows.map((row: any) => {
            let name = '';
            let phone = '';
            let email = '';
            let tags: string[] = [];
            const customAttributes: Record<string, string> = {};

            Object.entries(row).forEach(([key, val]) => {
              const lowerKey = key.toLowerCase().trim();
              const stringVal = String(val).trim();

              if (lowerKey === 'name') {
                name = stringVal;
              } else if (lowerKey === 'phone' || lowerKey === 'number' || lowerKey === 'phonenumber') {
                phone = stringVal.replace(/[^\d+]/g, '');
              } else if (lowerKey === 'email') {
                email = stringVal;
              } else if (lowerKey === 'tags') {
                tags = stringVal.split(',').map(t => t.trim()).filter(Boolean);
              } else {
                customAttributes[key] = stringVal;
              }
            });

            if (!name) name = phone;

            return {
              name,
              phone,
              email,
              tags,
              customAttributes
            };
          }).filter(c => c.phone);

          if (formattedContacts.length === 0) {
            showToastMsg('No valid contact entries found with phone numbers', 'error');
            setIsImporting(false);
            return;
          }

          const res = await fetch(`${API_BASE}/contacts/bulk`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ contacts: formattedContacts })
          });

          const resData = await res.json();
          if (res.ok) {
            showToastMsg(
              `Import complete! Saved: ${resData.savedCount}, Duplicates skipped: ${resData.duplicateCount}`,
              'success'
            );
            setIsImporting(false);
            setIsImportModalOpen(false);
            setImportingFile(null);
            fetchContacts();
            fetchCustomFieldKeys();
          } else {
            showToastMsg(resData.error || 'Failed to import contacts', 'error');
            setIsImporting(false);
          }
        } catch (err: any) {
          showToastMsg(err.message || 'Error processing spreadsheet file', 'error');
          setIsImporting(false);
        }
      };

      reader.readAsBinaryString(importingFile);
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to read file', 'error');
      setIsImporting(false);
    }
  };

  const handleDeleteContact = async (id: string) => {


    try {
      const res = await fetch(`${API_BASE}/contacts/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        showToastMsg('Contact deleted successfully');
        fetchContacts();
        fetchActiveChats();
        if (selectedContact && selectedContact._id === id) {
          setSelectedContact(prev => prev ? {
            ...prev,
            _id: '',
            isSaved: false,
            name: prev.phone,
            tags: [],
            notes: '',
            about: 'Hey there! I am using WhatsApp.'
          } : null);
        }
      } else {
        const data = await res.json();
        showToastMsg(data.error || 'Failed to delete contact', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleBulkDeleteContacts = async () => {
    if (selectedContactIds.length === 0) return;


    try {
      const res = await fetch(`${API_BASE}/contacts/delete-bulk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ contactIds: selectedContactIds })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg(`Successfully deleted ${data.deletedCount || selectedContactIds.length} contacts`);
        setSelectedContactIds([]);
        fetchContacts();
        fetchActiveChats();
        if (selectedContact && selectedContactIds.includes(selectedContact._id)) {
          setSelectedContact(prev => prev ? {
            ...prev,
            _id: '',
            isSaved: false,
            name: prev.phone,
            tags: [],
            notes: '',
            about: 'Hey there! I am using WhatsApp.'
          } : null);
        }
      } else {
        showToastMsg(data.error || 'Failed to delete selected contacts', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleSaveNotesAndAbout = async (notesVal: string, aboutVal: string) => {
    if (!selectedContact) return;
    if (!selectedContact.isSaved && !selectedContact._id) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/contacts/${selectedContact._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: selectedContact.name,
          phone: selectedContact.phone,
          email: selectedContact.email,
          tags: selectedContact.tags,
          notes: notesVal,
          about: aboutVal
        })
      });
      await res.json();
      if (res.ok) {
        fetchContacts();
        fetchActiveChats();
        setSelectedContact(prev => prev ? { ...prev, notes: notesVal, about: aboutVal } : null);
      }
    } catch (err) {
      console.error('Failed to save notes/about:', err);
    }
  };

  const handleToggleStarred = async () => {
    if (!selectedContact) return;
    if (!selectedContact.isSaved) {
      showToastMsg('Please save contact in CRM first', 'error');
      return;
    }
    const targetPhone = selectedContact.phone;
    const nextVal = !selectedContact.isStarred;

    // Optimistic local state update (instant UI reaction)
    setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, isStarred: nextVal } : prev);
    setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, isStarred: nextVal } : chat));
    setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, isStarred: nextVal } : c));

    try {
      const res = await fetch(`${API_BASE}/contacts/${selectedContact._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: selectedContact.name,
          phone: selectedContact.phone,
          email: selectedContact.email,
          tags: selectedContact.tags,
          notes: selectedContact.notes,
          about: selectedContact.about,
          isStarred: nextVal
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg(nextVal ? 'Starred conversation' : 'Unstarred conversation', 'success');
        fetchContacts();
        fetchActiveChats();
      } else {
        // Rollback
        setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, isStarred: !nextVal } : prev);
        setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, isStarred: !nextVal } : chat));
        setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, isStarred: !nextVal } : c));
        showToastMsg(data.error || 'Failed to toggle star', 'error');
      }
    } catch (err) {
      console.error('Failed to toggle star:', err);
      // Rollback
      setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, isStarred: !nextVal } : prev);
      setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, isStarred: !nextVal } : chat));
      setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, isStarred: !nextVal } : c));
    }
  };

  const handleToggleNeedsAction = async () => {
    if (!selectedContact) return;
    if (!selectedContact.isSaved) {
      showToastMsg('Please save contact in CRM first', 'error');
      return;
    }
    const targetPhone = selectedContact.phone;
    const nextVal = !selectedContact.needsAction;

    // Optimistic local state update (instant UI reaction)
    setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, needsAction: nextVal } : prev);
    setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, needsAction: nextVal } : chat));
    setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, needsAction: nextVal } : c));

    try {
      const res = await fetch(`${API_BASE}/contacts/${selectedContact._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: selectedContact.name,
          phone: selectedContact.phone,
          email: selectedContact.email,
          tags: selectedContact.tags,
          notes: selectedContact.notes,
          about: selectedContact.about,
          needsAction: nextVal
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg(nextVal ? 'Marked as Needs Action' : 'Marked as Completed', 'success');
        fetchContacts();
        fetchActiveChats();
      } else {
        // Rollback
        setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, needsAction: !nextVal } : prev);
        setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, needsAction: !nextVal } : chat));
        setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, needsAction: !nextVal } : c));
        showToastMsg(data.error || 'Failed to toggle action flag', 'error');
      }
    } catch (err) {
      console.error('Failed to toggle action flag:', err);
      // Rollback
      setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, needsAction: !nextVal } : prev);
      setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, needsAction: !nextVal } : chat));
      setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, needsAction: !nextVal } : c));
    }
  };

  const handleToggleStarForContact = async (contact: any) => {
    if (!contact) return;
    if (!contact.isSaved || !contact._id) {
      showToastMsg('Please save contact in CRM first', 'error');
      return;
    }
    const targetPhone = contact.phone;
    const nextVal = !contact.isStarred;

    // Optimistic local state update (instant UI reaction)
    setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, isStarred: nextVal } : prev);
    setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, isStarred: nextVal } : chat));
    setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, isStarred: nextVal } : c));

    try {
      const res = await fetch(`${API_BASE}/contacts/${contact._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: contact.name,
          phone: contact.phone,
          email: contact.email,
          tags: contact.tags,
          notes: contact.notes,
          about: contact.about,
          isStarred: nextVal
        })
      });
      if (res.ok) {
        showToastMsg(nextVal ? 'Starred conversation' : 'Unstarred conversation', 'success');
        fetchContacts();
        fetchActiveChats();
      } else {
        const data = await res.json();
        // Rollback
        setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, isStarred: !nextVal } : prev);
        setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, isStarred: !nextVal } : chat));
        setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, isStarred: !nextVal } : c));
        showToastMsg(data.error || 'Failed to toggle star', 'error');
      }
    } catch (err) {
      console.error('Failed to toggle star:', err);
      // Rollback
      setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, isStarred: !nextVal } : prev);
      setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, isStarred: !nextVal } : chat));
      setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, isStarred: !nextVal } : c));
    }
  };

  const handleToggleNeedsActionForContact = async (contact: any) => {
    if (!contact) return;
    if (!contact.isSaved || !contact._id) {
      showToastMsg('Please save contact in CRM first', 'error');
      return;
    }
    const targetPhone = contact.phone;
    const nextVal = !contact.needsAction;

    // Optimistic local state update (instant UI reaction)
    setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, needsAction: nextVal } : prev);
    setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, needsAction: nextVal } : chat));
    setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, needsAction: nextVal } : c));

    try {
      const res = await fetch(`${API_BASE}/contacts/${contact._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: contact.name,
          phone: contact.phone,
          email: contact.email,
          tags: contact.tags,
          notes: contact.notes,
          about: contact.about,
          needsAction: nextVal
        })
      });
      if (res.ok) {
        showToastMsg(nextVal ? 'Marked as Needs Action' : 'Marked Action Completed', 'success');
        fetchContacts();
        fetchActiveChats();
      } else {
        const data = await res.json();
        // Rollback
        setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, needsAction: !nextVal } : prev);
        setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, needsAction: !nextVal } : chat));
        setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, needsAction: !nextVal } : c));
        showToastMsg(data.error || 'Failed to toggle action flag', 'error');
      }
    } catch (err) {
      console.error('Failed to toggle action flag:', err);
      // Rollback
      setSelectedContact(prev => prev && prev.phone === targetPhone ? { ...prev, needsAction: !nextVal } : prev);
      setActiveChats(prev => prev.map(chat => chat.phone === targetPhone ? { ...chat, needsAction: !nextVal } : chat));
      setContacts(prev => prev.map(c => c.phone === targetPhone ? { ...c, needsAction: !nextVal } : c));
    }
  };

  const handleClearChatForContact = async (contact: any) => {
    if (!contact) return;
    if (!window.confirm(`Are you sure you want to clear chat history for ${contact.name || contact.phone}?`)) return;

    setChatActionLoading({
      isLoading: true,
      title: `Clearing chat history for ${contact.name || contact.phone}...`,
      subtitle: 'Please wait while messages are being cleared. Do not exit or refresh.'
    });

    try {
      const res = await fetch(`${API_BASE}/chats/clear`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ phone: contact.phone })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('Chat history cleared successfully', 'success');
        if (selectedContact?.phone === contact.phone) {
          setMessages([]);
        }
        setActiveChats(prev => prev.filter(c => c.phone !== contact.phone));
        fetchActiveChats(undefined, 1, false, true);
      } else {
        showToastMsg(data.error || 'Failed to clear chat history', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setChatActionLoading({ isLoading: false, title: '', subtitle: '' });
    }
  };

  const handleDeleteChatAndContact = async (contact: any) => {
    if (!contact) return;
    if (!window.confirm(`Are you sure you want to delete ${contact.name || contact.phone} and clear chat history?`)) return;

    setChatActionLoading({
      isLoading: true,
      title: `Deleting chat and contact for ${contact.name || contact.phone}...`,
      subtitle: 'Permanently removing conversation and contact details. Please wait...'
    });

    try {
      await fetch(`${API_BASE}/chats/clear`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ phone: contact.phone })
      });

      if (contact._id && contact.isSaved) {
        await fetch(`${API_BASE}/contacts/${contact._id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }

      showToastMsg('Chat and contact deleted successfully', 'success');
      if (selectedContact?.phone === contact.phone) {
        setSelectedContact(null);
        setMessages([]);
      }
      fetchContacts();
      fetchActiveChats();
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to delete chat', 'error');
    } finally {
      setChatActionLoading({ isLoading: false, title: '', subtitle: '' });
    }
  };

  // --- BULK CHAT ACTIONS (STAR, ACTION NEEDED, CLEAR, DELETE) ---
  const handleBulkStar = async () => {
    if (selectedChatPhones.length === 0) return;
    const selectedContactsList = activeChats.filter(c => selectedChatPhones.includes(c.phone));
    const anyUnstarred = selectedContactsList.some(c => !c.isStarred);
    const nextVal = anyUnstarred;

    // Optimistic UI updates
    setActiveChats(prev => prev.map(c => selectedChatPhones.includes(c.phone) ? { ...c, isStarred: nextVal } : c));
    setContacts(prev => prev.map(c => selectedChatPhones.includes(c.phone) ? { ...c, isStarred: nextVal } : c));
    if (selectedContact && selectedChatPhones.includes(selectedContact.phone)) {
      setSelectedContact(prev => prev ? { ...prev, isStarred: nextVal } : prev);
    }

    setIsBulkOperating(true);
    setChatActionLoading({
      isLoading: true,
      title: `${nextVal ? 'Starring' : 'Unstarring'} ${selectedChatPhones.length} chats...`,
      subtitle: 'Updating starred status for selected chats. Please wait...'
    });

    try {
      await Promise.all(
        selectedContactsList.map(async (contact) => {
          if (contact._id && contact.isSaved) {
            return fetch(`${API_BASE}/contacts/${contact._id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({
                name: contact.name,
                phone: contact.phone,
                email: contact.email,
                tags: contact.tags,
                notes: contact.notes,
                about: contact.about,
                isStarred: nextVal
              })
            }).catch(() => {});
          }
        })
      );
      showToastMsg(`${nextVal ? 'Starred' : 'Unstarred'} ${selectedChatPhones.length} chats`, 'success');
      fetchContacts();
      fetchActiveChats();
    } catch (err: any) {
      showToastMsg(err.message || 'Bulk star failed', 'error');
    } finally {
      setIsBulkOperating(false);
      setChatActionLoading({ isLoading: false, title: '', subtitle: '' });
    }
  };

  const handleBulkNeedsAction = async () => {
    if (selectedChatPhones.length === 0) return;
    const selectedContactsList = activeChats.filter(c => selectedChatPhones.includes(c.phone));
    const anyWithoutAction = selectedContactsList.some(c => !c.needsAction);
    const nextVal = anyWithoutAction;

    // Optimistic UI updates
    setActiveChats(prev => prev.map(c => selectedChatPhones.includes(c.phone) ? { ...c, needsAction: nextVal } : c));
    setContacts(prev => prev.map(c => selectedChatPhones.includes(c.phone) ? { ...c, needsAction: nextVal } : c));
    if (selectedContact && selectedChatPhones.includes(selectedContact.phone)) {
      setSelectedContact(prev => prev ? { ...prev, needsAction: nextVal } : prev);
    }

    setIsBulkOperating(true);
    setChatActionLoading({
      isLoading: true,
      title: `Updating action flags for ${selectedChatPhones.length} chats...`,
      subtitle: 'Please wait, changes are being applied...'
    });

    try {
      await Promise.all(
        selectedContactsList.map(async (contact) => {
          if (contact._id && contact.isSaved) {
            return fetch(`${API_BASE}/contacts/${contact._id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({
                name: contact.name,
                phone: contact.phone,
                email: contact.email,
                tags: contact.tags,
                notes: contact.notes,
                about: contact.about,
                needsAction: nextVal
              })
            }).catch(() => {});
          }
        })
      );
      showToastMsg(`${nextVal ? 'Marked action needed for' : 'Removed action flag from'} ${selectedChatPhones.length} chats`, 'success');
      fetchContacts();
      fetchActiveChats();
    } catch (err: any) {
      showToastMsg(err.message || 'Bulk action update failed', 'error');
    } finally {
      setIsBulkOperating(false);
      setChatActionLoading({ isLoading: false, title: '', subtitle: '' });
    }
  };

  const handleBulkClearChats = async () => {
    if (selectedChatPhones.length === 0) return;
    if (!window.confirm(`Are you sure you want to clear chat history for ${selectedChatPhones.length} selected chats?`)) return;

    setIsBulkOperating(true);
    setChatActionLoading({
      isLoading: true,
      title: `Clearing chat history for ${selectedChatPhones.length} chats...`,
      subtitle: 'Clearing message records. Please do not close or refresh this tab.'
    });

    try {
      await Promise.all(
        selectedChatPhones.map(phone =>
          fetch(`${API_BASE}/chats/clear`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ phone })
          }).catch(() => {})
        )
      );
      showToastMsg(`Cleared history for ${selectedChatPhones.length} chats`, 'success');
      if (selectedContact && selectedChatPhones.includes(selectedContact.phone)) {
        setMessages([]);
      }
      setActiveChats(prev => prev.filter(c => !selectedChatPhones.includes(c.phone)));
      fetchActiveChats(undefined, 1, false, true);
      setSelectedChatPhones([]);
      setIsMultiSelectMode(false);
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to clear chats', 'error');
    } finally {
      setIsBulkOperating(false);
      setChatActionLoading({ isLoading: false, title: '', subtitle: '' });
    }
  };

  const handleBulkDeleteChats = async () => {
    if (selectedChatPhones.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${selectedChatPhones.length} selected chats and contacts?`)) return;

    setIsBulkOperating(true);
    setChatActionLoading({
      isLoading: true,
      title: `Deleting ${selectedChatPhones.length} selected chats & contacts...`,
      subtitle: 'Permanently removing chats and contacts from database. Do not refresh.'
    });

    const selectedContactsList = activeChats.filter(c => selectedChatPhones.includes(c.phone));
    try {
      await Promise.all(
        selectedChatPhones.map(phone =>
          fetch(`${API_BASE}/chats/clear`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ phone })
          }).catch(() => {})
        )
      );

      await Promise.all(
        selectedContactsList.map(contact => {
          if (contact._id && contact.isSaved) {
            return fetch(`${API_BASE}/contacts/${contact._id}`, {
              method: 'DELETE',
              headers: { 'Authorization': `Bearer ${token}` }
            }).catch(() => {});
          }
        })
      );

      showToastMsg(`Deleted ${selectedChatPhones.length} chats & contacts successfully`, 'success');
      if (selectedContact && selectedChatPhones.includes(selectedContact.phone)) {
        setSelectedContact(null);
        setMessages([]);
      }
      setActiveChats(prev => prev.filter(c => !selectedChatPhones.includes(c.phone)));
      fetchContacts();
      fetchActiveChats(undefined, 1, false, true);
      setSelectedChatPhones([]);
      setIsMultiSelectMode(false);
    } catch (err: any) {
      showToastMsg(err.message || 'Failed to delete chats', 'error');
    } finally {
      setIsBulkOperating(false);
      setChatActionLoading({ isLoading: false, title: '', subtitle: '' });
    }
  };

  const handleSaveContactSidebar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContact) return;

    const parsedTags = editContactForm.tags
      .split(',')
      .map(tag => tag.trim())
      .filter(tag => tag.length > 0);

    const customAttributesObj = customFields.reduce((acc, field) => {
      if (field.key.trim()) {
        acc[field.key.trim()] = field.value;
      }
      return acc;
    }, {} as Record<string, string>);

    const payload = {
      name: editContactForm.name,
      phone: selectedContact.phone,
      email: editContactForm.email,
      tags: parsedTags,
      notes: contactInfoNotes,
      about: contactInfoAbout,
      customAttributes: customAttributesObj
    };

    try {
      let res;
      if (selectedContact._id && selectedContact.isSaved) {
        res = await fetch(`${API_BASE}/contacts/${selectedContact._id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      } else {
        res = await fetch(`${API_BASE}/contacts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      }

      const data = await res.json();
      if (res.ok) {
        showToastMsg(
          (selectedContact._id && selectedContact.isSaved) ? 'Contact updated successfully!' : 'Contact added successfully!',
          'success'
        );
        setIsEditingContactInfo(false);
        fetchContacts();
        fetchActiveChats();
        setSelectedContact({
          ...data,
          isSaved: true
        });
      } else {
        showToastMsg(data.error || 'Failed to save contact', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleClearChat = async () => {
    if (!selectedContact) return;
    if (!window.confirm(`Are you sure you want to clear all messages for ${selectedContact.name}? This action cannot be undone.`)) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/chats/clear`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ phone: selectedContact.phone })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg('Chat history cleared successfully');
        setMessages([]);
        setActiveChats(prev => prev.filter(c => c.phone !== selectedContact.phone));
        fetchActiveChats(undefined, 1, false, true);
      } else {
        showToastMsg(data.error || 'Failed to clear chat history', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  // API Calls: Templates CRUD
  const fetchTemplates = async () => {
    try {
      const endpoint = isAdminView ? `${API_BASE}/admin/templates` : `${API_BASE}/templates`;
      const res = await fetch(endpoint, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        seedClientCache(`templates:${endpoint}:${token}`, data, 60_000);
        setTemplates(data);
      }
    } catch (err) {
      console.error('Failed to load templates:', err);
    }
  };

  const fetchPredefinedTemplates = async () => {
    try {
      const res = await fetch(`${API_BASE}/templates/predefined`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setPredefinedTemplates(data);
      }
    } catch (err) {
      console.error('Failed to load predefined templates:', err);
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

  const handleOpenTemplateModal = (template: any | null = null, initialSubCategory?: 'DEFAULT' | 'CALLING_PERMISSION_REQUEST', initialCategory?: string) => {
    setSelectedPredefinedTemplate(null);
    if (template) {
      setEditingTemplate(template);
      setTemplateName(template.name);
      setTemplateCategory(template.category || 'MARKETING');
      const isCallPerm = template.subCategory === 'CALLING_PERMISSION_REQUEST' || template.type === 'CALL_PERMISSION' || (Array.isArray(template.components) && template.components.some((c: any) => c.type === 'call_permission_request' || c.type === 'CALL_PERMISSION_REQUEST'));
      setTemplateSubCategory(isCallPerm ? 'CALLING_PERMISSION_REQUEST' : 'DEFAULT');
      setTemplateLanguage(template.language || 'en_US');
      setTemplateHeaderType(template.header?.type || 'NONE');
      setTemplateHeaderText(template.header?.text || '');
      setTemplateHeaderFile(null);
      setTemplateHeaderFileName('');
      setTemplateBody(template.body || '');
      setTemplateFooter(template.footer || '');
      setTemplateButtons(template.buttons || []);

      const btns = template.buttons || [];
      if (btns.length === 0) setTemplateButtonsType('NONE');
      else if (btns.every((b: any) => b.type === 'QUICK_REPLY')) setTemplateButtonsType('QUICK_REPLIES');
      else if (btns.every((b: any) => b.type === 'URL' || b.type === 'PHONE_NUMBER' || b.type === 'COPY_CODE')) setTemplateButtonsType('CTA');
      else setTemplateButtonsType('ALL');

      setTemplateParameterFormat(template.parameterFormat || 'positional');
      setTemplateVariables(template.variables || {});

      const parsedBodyVars = parseVariables(template.body || '');
      setBodySamples(parsedBodyVars.map((v) => {
        const cleanVar = v.replace(/[\{\}]/g, '').trim();
        return template.variables?.[cleanVar]?.example || '';
      }));

      const parsedHeaderVars = parseVariables(template.header?.text || '');
      setHeaderSamples(parsedHeaderVars.map((v) => {
        const cleanVar = v.replace(/[\{\}]/g, '').trim();
        return template.variables?.[cleanVar]?.example || '';
      }));
    } else {
      setEditingTemplate(null);
      setTemplateName('');
      setTemplateCategory(initialCategory || 'MARKETING');
      setTemplateSubCategory(initialSubCategory || 'DEFAULT');
      setTemplateLanguage('en_US');
      setTemplateHeaderType('NONE');
      setTemplateHeaderText('');
      setTemplateHeaderFile(null);
      setTemplateHeaderFileName('');
      setTemplateBody('');
      setTemplateFooter('');
      if (initialCategory === 'AUTHENTICATION') {
        setTemplateButtonsType('CTA');
        setTemplateButtons([{ type: 'URL', text: AUTH_TRANSLATIONS.en_US.button, url: 'https://www.whatsapp.com/otp/copy/{{1}}' }]);
      } else {
        setTemplateButtonsType('NONE');
        setTemplateButtons([]);
      }
      setBodySamples([]);
      setHeaderSamples([]);
      setTemplateParameterFormat('positional');
      setTemplateVariables({});
    }
    setIsTemplateModalOpen(true);
  };

  const handleSelectPredefinedTemplate = (pt: any) => {
    setSelectedPredefinedTemplate(pt);
    setEditingTemplate(null);
    setTemplateName(pt.name);
    setTemplateCategory(pt.category || 'MARKETING');
    setTemplateSubCategory('DEFAULT');
    setTemplateLanguage(pt.language || 'en_US');

    const headerType = pt.header?.type || pt.type || 'TEXT';
    setTemplateHeaderType(headerType === 'TEXT' ? 'NONE' : headerType);
    setTemplateHeaderText(pt.header?.text || '');
    setTemplateHeaderFile(null);
    setTemplateHeaderFileName('');
    setTemplateBody(pt.body || '');
    setTemplateFooter(pt.footer || '');
    setTemplateButtons(pt.buttons || []);

    const btns = pt.buttons || [];
    if (btns.length === 0) setTemplateButtonsType('NONE');
    else if (btns.every((b: any) => b.type === 'QUICK_REPLY')) setTemplateButtonsType('QUICK_REPLIES');
    else if (btns.every((b: any) => b.type === 'URL' || b.type === 'PHONE_NUMBER' || b.type === 'COPY_CODE')) setTemplateButtonsType('CTA');
    else setTemplateButtonsType('ALL');

    setTemplateParameterFormat(pt.parameterFormat || 'positional');
    setTemplateVariables(pt.variables || {});

    const parsedBodyVars = parseVariables(pt.body || '');
    setBodySamples(parsedBodyVars.map((v) => {
      const cleanVar = v.replace(/[\{\}]/g, '').trim();
      return pt.variables?.[cleanVar]?.example || '';
    }));

    const parsedHeaderVars = parseVariables(pt.header?.text || '');
    setHeaderSamples(parsedHeaderVars.map((v) => {
      const cleanVar = v.replace(/[\{\}]/g, '').trim();
      return pt.variables?.[cleanVar]?.example || '';
    }));

    setIsTemplateModalOpen(true);
  };

  const handlePrepareReview = (e: React.FormEvent) => {
    e.preventDefault();

    const nameRegex = /^[a-z0-9_]+$/;
    if (!nameRegex.test(templateName)) {
      showToastMsg('Template name can only contain lowercase alphanumeric characters and underscores.', 'error');
      return;
    }

    if (!templateBody.trim() && templateCategory !== 'AUTHENTICATION') {
      showToastMsg('Template body content is required.', 'error');
      return;
    }

    if (selectedPredefinedTemplate) {
      const count = selectedPredefinedTemplate.parametersCount;
      for (let i = 1; i <= count; i++) {
        if (!templateBody.includes(`{{${i}}}`)) {
          showToastMsg(`Error: Pre-defined template requires placeholder {{${i}}} to be present in the body text.`, 'error');
          return;
        }
      }
    }

    setIsReviewModalOpen(true);
  };

  const handleSaveTemplate = async () => {
    setIsSavingTemplate(true);
    setIsReviewModalOpen(false);
    try {
      const isAuthTpl = templateCategory === 'AUTHENTICATION';
      const isCallPerm = !isAuthTpl && templateSubCategory === 'CALLING_PERMISSION_REQUEST';
      const authBtnText = AUTH_TRANSLATIONS[templateLanguage]?.button || AUTH_TRANSLATIONS.en_US.button;
      const payload = {
        name: templateName,
        category: templateCategory,
        subCategory: isAuthTpl ? 'DEFAULT' : templateSubCategory,
        language: templateLanguage,
        type: isCallPerm ? 'CALL_PERMISSION' : (isAuthTpl || templateHeaderType === 'NONE' || templateHeaderType === 'TEXT' ? 'TEXT' : templateHeaderType),
        header: isAuthTpl ? { type: 'NONE' } : {
          type: isCallPerm
            ? (templateHeaderType === 'TEXT' && templateHeaderText.trim() ? 'TEXT' : 'NONE')
            : templateHeaderType,
          text: templateHeaderType === 'TEXT' ? templateHeaderText : undefined,
          file: !isCallPerm && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(templateHeaderType) ? templateHeaderFile : undefined,
          fileName: !isCallPerm && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(templateHeaderType) ? templateHeaderFileName : undefined
        },
        body: templateBody,
        footer: templateFooter,
        buttons: isAuthTpl
          ? [{ type: 'URL', text: authBtnText, url: 'https://www.whatsapp.com/otp/copy/{{1}}' }]
          : (isCallPerm ? [] : templateButtons),
        bodySamples,
        headerSamples,
        parameterFormat: templateParameterFormat,
        variables: templateVariables,
        addSecurityRecommendation: authAddSecurityRecommendation,
        codeExpirationMinutes: authAddExpiryTime ? authExpiryMinutes : undefined,
        messageSendTtlSeconds: authHasCustomTtl ? authTtlSeconds : undefined,
        hasCustomValidityPeriod: authHasCustomTtl
      };

      let res;
      if (editingTemplate) {
        const endpoint = isAdminView ? `${API_BASE}/admin/templates/${editingTemplate._id}` : `${API_BASE}/templates/${editingTemplate._id}`;
        res = await fetch(endpoint, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      } else {
        const endpoint = isAdminView ? `${API_BASE}/admin/templates` : `${API_BASE}/templates`;
        res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      }

      if (res.ok) {
        showToastMsg(
          isAdminView ? 'Predefined template saved successfully!' : (editingTemplate ? 'template edited and re-send to meta for review.' : 'Template submitted to Meta successfully!'),
          'success'
        );
        setIsTemplateModalOpen(false);
        fetchTemplates();
      } else {
        const data = await res.json();
        showToastMsg(data.error || 'Failed to save template', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    const confirmMsg = isAdminView
      ? 'Are you sure you want to delete this predefined template? This will remove it from all users\' explore library.'
      : 'Are you sure you want to delete this template from local and Meta?';
    if (!window.confirm(confirmMsg)) {
      return;
    }

    try {
      const endpoint = isAdminView ? `${API_BASE}/admin/templates/${id}` : `${API_BASE}/templates/${id}`;
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        showToastMsg('Template deleted successfully');
        fetchTemplates();
      } else {
        const data = await res.json();
        showToastMsg(data.error || 'Failed to delete template', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    }
  };

  const handleSyncTemplates = async () => {
    setIsSyncingTemplates(true);
    try {
      const res = await fetch(`${API_BASE}/templates/sync`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setTemplates(data);
        showToastMsg('Templates synchronized with Meta successfully!', 'success');
      } else {
        showToastMsg(data.error || 'Failed to sync templates', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsSyncingTemplates(false);
    }
  };

  const handleOpenSendTemplateModal = (template: any) => {
    setSendingTemplate(template);
    const bodyVars = parseVariables(template.body || '');

    // Auto-fill the first parameter with contact name if selectedContact exists
    const initialParams = bodyVars.map((v, i) => {
      if (i === 0 && selectedContact && selectedContact.name) {
        return selectedContact.name;
      }
      let bd = v;
      v = bd;
      return '';
    });

    setSendTemplateBodyParams(initialParams);
    setSendTemplateHeaderParam('');
    setIsSendTemplateModalOpen(true);
  };

  const handleSendTemplateMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContact || !sendingTemplate || isSubmittingSendTemplate) return;

    setIsSubmittingSendTemplate(true);
    try {
      const res = await fetch(`${API_BASE}/messages/send-template`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: selectedContact.phone,
          templateId: sendingTemplate._id,
          bodyParams: sendTemplateBodyParams,
          headerParam: sendTemplateHeaderParam
        })
      });

      const data = await res.json();
      if (res.ok) {
        showToastMsg('Template message sent successfully!', 'success');
        setIsSendTemplateModalOpen(false);
        fetchMessages(selectedContact.phone);
        fetchActiveChats();
      } else {
        showToastMsg(data.error || 'Failed to send template message', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'API connection failed', 'error');
    } finally {
      setIsSubmittingSendTemplate(false);
    }
  };

  // API Calls: Chat Messages (with AbortController cancellation + bounded LRU message cache)
  const fetchMessages = async (phone: string, initialUnreadCount = 0) => {
    if (messagesAbortRef.current) {
      messagesAbortRef.current.abort();
    }
    const controller = new AbortController();
    messagesAbortRef.current = controller;

    const cleanPhone = (phone || '').replace(/\D/g, '');
    if (!cleanPhone || !messagesCacheRef.current[cleanPhone]) {
      setIsLoadingMessages(true);
    }

    try {
      const res = await fetch(`${API_BASE}/messages/${phone}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        signal: controller.signal
      });
      const data = await res.json();
      if (controller.signal.aborted) return;

      if (res.ok && Array.isArray(data)) {
        if (cleanPhone) {
          setCachedMessages(cleanPhone, data);
        }
        setMessages(data);
        if (initialUnreadCount > 0 && data.length >= initialUnreadCount) {
          const firstUnreadIndex = data.length - initialUnreadCount;
          const firstUnreadMsg = data[firstUnreadIndex];
          if (firstUnreadMsg) {
            setFirstUnreadMessageId(firstUnreadMsg._id);
            setActiveChatUnreadCount(initialUnreadCount);
          }
        } else {
          setFirstUnreadMessageId(null);
          setActiveChatUnreadCount(0);
        }
        // Ensure chat is pinned to bottom (latest message)
        requestAnimationFrame(() => scrollChatToBottom(true));
        setTimeout(() => scrollChatToBottom(true), 40);
        setTimeout(() => scrollChatToBottom(true), 120);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      console.error('Failed to fetch messages:', err);
    } finally {
      if (messagesAbortRef.current === controller) {
        setIsLoadingMessages(false);
      }
    }
  };

  const markMessagesAsRead = async (phone: string) => {
    try {
      const res = await fetch(`${API_BASE}/messages/${phone}/read`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const cleanPhone = (phone || '').replace(/\D/g, '');
        setActiveChats(prev => prev.map(c => {
          const cleanC = (c.phone || '').replace(/\D/g, '');
          return (cleanC === cleanPhone || c.phone === phone) ? { ...c, unreadCount: 0 } : c;
        }));
        setSelectedContact(prev => {
          if (!prev) return prev;
          const cleanPrev = (prev.phone || '').replace(/\D/g, '');
          return (cleanPrev === cleanPhone || prev.phone === phone) ? { ...prev, unreadCount: 0 } : prev;
        });
      }
    } catch (err) {
      console.error('Failed to mark messages as read:', err);
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>, category: 'DOCUMENT' | 'MEDIA' | 'AUDIO' | 'EXCEL') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = '.' + file.name.split('.').pop()?.toLowerCase();
    const size = file.size;

    let isValid = false;
    let errorMsg = '';

    if (category === 'DOCUMENT') {
      const allowed = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.txt'];
      if (!allowed.includes(ext)) {
        errorMsg = `Unsupported format. Supported document formats: ${allowed.join(', ')}`;
      } else if (size > 100 * 1024 * 1024) {
        errorMsg = 'File size exceeds the 100 MB limit for documents.';
      } else {
        isValid = true;
      }
    } else if (category === 'MEDIA') {
      const isImage = ['.jpg', '.jpeg', '.png'].includes(ext);
      const isVideo = ['.mp4', '.3gp'].includes(ext);
      if (!isImage && !isVideo) {
        errorMsg = 'Unsupported format. Supported photo/video formats: .jpg, .jpeg, .png, .mp4, .3gp';
      } else if (isImage && size > 5 * 1024 * 1024) {
        errorMsg = 'Image size exceeds the 5 MB limit.';
      } else if (isVideo && size > 16 * 1024 * 1024) {
        errorMsg = 'Video size exceeds the 16 MB limit.';
      } else {
        isValid = true;
      }
    } else if (category === 'AUDIO') {
      const allowed = ['.aac', '.amr', '.mp3', '.m4a', '.ogg'];
      if (!allowed.includes(ext)) {
        errorMsg = `Unsupported format. Supported audio formats: ${allowed.join(', ')}`;
      } else if (size > 16 * 1024 * 1024) {
        errorMsg = 'Audio size exceeds the 16 MB limit.';
      } else {
        isValid = true;
      }
    } else if (category === 'EXCEL') {
      const allowed = ['.xls', '.xlsx'];
      if (!allowed.includes(ext)) {
        errorMsg = `Unsupported format. Supported Excel formats: ${allowed.join(', ')}`;
      } else if (size > 100 * 1024 * 1024) {
        errorMsg = 'Excel file size exceeds the 100 MB limit.';
      } else {
        isValid = true;
      }
    }

    if (!isValid) {
      showToastMsg(errorMsg, 'error');
      e.target.value = ''; // clear input
      return;
    }

    setSelectedFile(file);
    setSelectedFileCategory(category);
    setShowAttachMenu(false);
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  };

  const handleCancelUpload = (tempMsgId: string) => {
    if (activeUploadXhrRef.current) {
      activeUploadXhrRef.current.abort();
      activeUploadXhrRef.current = null;
    }
    if (activeUploadBlobUrlRef.current) {
      try { URL.revokeObjectURL(activeUploadBlobUrlRef.current); } catch (e) {}
      activeUploadBlobUrlRef.current = null;
    }
    setIsSendingMessage(false);
    setMessages(prev => prev.filter(m => m._id !== tempMsgId));
    const cleanPhone = (selectedContact?.phone || '').replace(/\D/g, '');
    if (cleanPhone && messagesCacheRef.current[cleanPhone]) {
      messagesCacheRef.current[cleanPhone] = messagesCacheRef.current[cleanPhone].filter(m => m._id !== tempMsgId);
    }
    showToastMsg('Upload cancelled', 'info');
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContact || isSendingMessage) return;
    if (!typingMessage.trim() && !selectedFile) return;
    if (typingMessage.length > 4000) {
      showToastMsg('Message cannot exceed 4000 characters.', 'warning');
      return;
    }

    setIsSendingMessage(true);
    const textToSend = typingMessage;
    setTypingMessage('');

    const fileToSend = selectedFile;
    const cleanPhone = (selectedContact.phone || '').replace(/\D/g, '');

    // If sending file, prepare optimistic message with local blob preview
    let tempMsgId = '';
    let localBlobUrl = '';

    if (fileToSend) {
      // Determine file category / message type
      const ext = '.' + fileToSend.name.split('.').pop()?.toLowerCase();
      let derivedType = 'DOCUMENT';
      if (['.jpg', '.jpeg', '.png'].includes(ext)) {
        derivedType = 'IMAGE';
      } else if (['.mp4', '.3gp'].includes(ext)) {
        derivedType = 'VIDEO';
      } else if (['.aac', '.amr', '.mp3', '.m4a', '.ogg'].includes(ext)) {
        derivedType = 'AUDIO';
      } else {
        derivedType = 'DOCUMENT';
      }

      tempMsgId = `temp-upload-${Date.now()}`;
      try {
        localBlobUrl = URL.createObjectURL(fileToSend);
        activeUploadBlobUrlRef.current = localBlobUrl;
      } catch (err) {
        console.warn('Failed to create blob URL:', err);
      }

      const optimisticMsg: Message = {
        _id: tempMsgId,
        contactPhone: selectedContact.phone,
        direction: 'OUTGOING',
        type: derivedType,
        content: textToSend || fileToSend.name,
        fileName: fileToSend.name,
        fileUrl: localBlobUrl,
        status: 'PENDING',
        isUploading: true,
        uploadProgress: 5,
        uploadStatus: 'Reading file...',
        createdAt: new Date().toISOString()
      };

      // Instantly inject into chat UI
      setMessages(prev => {
        const next = [...prev, optimisticMsg];
        if (cleanPhone) {
          messagesCacheRef.current[cleanPhone] = next;
        }
        return next;
      });
      requestAnimationFrame(() => scrollChatToBottom(true));
      setTimeout(() => scrollChatToBottom(true), 40);

      // Clear input attachment bar immediately
      setSelectedFile(null);
      setSelectedFileCategory(null);
    }

    try {
      let data: any;

      if (fileToSend) {
        // Read file to Base64 with stage indicator
        const base64Data = await fileToBase64(fileToSend);

        setMessages(prev => prev.map(m => m._id === tempMsgId ? {
          ...m,
          uploadProgress: 12,
          uploadStatus: 'Connecting...'
        } : m));

        // Use XMLHttpRequest for real-time progress events
        data = await new Promise<any>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          activeUploadXhrRef.current = xhr;

          xhr.open('POST', `${API_BASE}/messages/send`);
          xhr.setRequestHeader('Content-Type', 'application/json');
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);

          xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable && evt.total > 0) {
              // Map 0-100% upload bytes into 12% - 88% overall lifecycle
              const percent = Math.min(88, Math.round(12 + (evt.loaded / evt.total) * 76));
              const loadedMb = (evt.loaded / (1024 * 1024)).toFixed(1);
              const totalMb = (evt.total / (1024 * 1024)).toFixed(1);
              const statusLabel = `Uploading ${percent}% (${loadedMb}/${totalMb} MB)`;

              setMessages(prev => prev.map(m => m._id === tempMsgId ? {
                ...m,
                uploadProgress: percent,
                uploadStatus: statusLabel
              } : m));
            }
          };

          xhr.upload.onload = () => {
            // Byte upload finished, server is processing video or sending to Meta Cloud API
            setMessages(prev => prev.map(m => m._id === tempMsgId ? {
              ...m,
              uploadProgress: 95,
              uploadStatus: 'Processing on WhatsApp...'
            } : m));
          };

          xhr.onload = () => {
            activeUploadXhrRef.current = null;
            try {
              const resJson = JSON.parse(xhr.responseText);
              if (xhr.status >= 200 && xhr.status < 300) {
                resolve(resJson);
              } else {
                reject(new Error(resJson.message || resJson.error || `Upload failed (${xhr.status})`));
              }
            } catch (parseErr) {
              reject(new Error('Invalid response from server'));
            }
          };

          xhr.onerror = () => {
            activeUploadXhrRef.current = null;
            reject(new Error('Network error during upload'));
          };

          xhr.onabort = () => {
            activeUploadXhrRef.current = null;
            reject(new Error('Upload cancelled'));
          };

          xhr.send(JSON.stringify({
            phone: selectedContact.phone,
            text: textToSend,
            file: base64Data,
            fileName: fileToSend.name
          }));
        });
      } else {
        // Standard text message
        const res = await fetch(`${API_BASE}/messages/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            phone: selectedContact.phone,
            text: textToSend
          })
        });
        data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to send WhatsApp message');
        }
      }

      if (data && data.message) {
        // Successful send!
        if (fileToSend) {
          // Complete progress to 100%
          setMessages(prev => prev.map(m => m._id === tempMsgId ? {
            ...m,
            uploadProgress: 100,
            uploadStatus: 'Sent',
            isUploading: false,
            status: 'SENT'
          } : m));

          // Revoke temporary blob URL
          if (localBlobUrl) {
            try { URL.revokeObjectURL(localBlobUrl); } catch (e) {}
            activeUploadBlobUrlRef.current = null;
          }
        }

        if (cleanPhone) {
          setMessages(prev => {
            // Remove any temporary message with tempMsgId OR pending with same fileName
            const withoutTemp = prev.filter(m => m._id !== tempMsgId && !(fileToSend && m._id.startsWith('temp-upload-') && m.fileName === fileToSend.name));

            // Check if real message is already present (e.g. from socket new_message)
            const existingIdx = withoutTemp.findIndex(m =>
              (data.message._id && m._id === data.message._id) ||
              (data.message.metaMessageId && m.metaMessageId === data.message.metaMessageId)
            );

            let next: Message[];
            if (existingIdx !== -1) {
              next = [...withoutTemp];
              next[existingIdx] = { ...next[existingIdx], ...data.message, isUploading: false, uploadProgress: 100 };
            } else {
              next = [...withoutTemp, { ...data.message, isUploading: false, uploadProgress: 100 }];
            }

            // Deduplicate by _id
            const seenIds = new Set<string>();
            const deduped: Message[] = [];
            for (const m of next) {
              if (m._id && seenIds.has(m._id)) continue;
              if (m._id) seenIds.add(m._id);
              deduped.push(m);
            }

            messagesCacheRef.current[cleanPhone] = deduped;
            return deduped;
          });
          requestAnimationFrame(() => scrollChatToBottom(true));
          setTimeout(() => scrollChatToBottom(true), 40);
        }

        setActiveChats(prev => {
          const existingIndex = prev.findIndex(c => (c.phone || '').replace(/\D/g, '') === cleanPhone);
          const updatedLast = {
            content: data.message.content,
            direction: data.message.direction,
            createdAt: data.message.createdAt || new Date().toISOString(),
            type: data.message.type,
            status: data.message.status
          };
          if (existingIndex !== -1) {
            const updated = {
              ...prev[existingIndex],
              lastActivity: data.message.createdAt || new Date().toISOString(),
              lastMessage: updatedLast
            };
            const remaining = prev.filter((_, i) => i !== existingIndex);
            return [updated, ...remaining];
          }
          return prev;
        });

        // Only re-fetch for text messages; media is already accurately placed and deduped
        if (!fileToSend) {
          fetchMessages(selectedContact.phone);
        }
        fetchActiveChats();

        if (selectedContact._id.startsWith('temp-')) {
          setTimeout(async () => {
            try {
              const contactRes = await fetch(`${API_BASE}/contacts`, {
                headers: { 'Authorization': `Bearer ${token}` }
              });
              const allContacts = await contactRes.json();
              if (contactRes.ok && Array.isArray(allContacts)) {
                const matched = allContacts.find((c: any) => c.phone === selectedContact.phone);
                if (matched) {
                  setSelectedContact({
                    _id: matched._id,
                    name: matched.name,
                    phone: matched.phone,
                    email: matched.email || '',
                    tags: matched.tags || [],
                    notes: matched.notes || '',
                    about: matched.about || 'Hey there! I am using WhatsApp.',
                    lastActivity: matched.lastActivity || new Date().toISOString(),
                    isSaved: true,
                    isStarred: matched.isStarred || false,
                    needsAction: matched.needsAction || false,
                    assignedAgentId: matched.assignedAgentId || null,
                    customAttributes: matched.customAttributes || {}
                  });
                }
              }
            } catch (cErr) {
              console.warn('Failed to upgrade temporary contact ID:', cErr);
            }
          }, 300);
        }
      } else {
        throw new Error(data?.error || 'Failed to send WhatsApp message');
      }
    } catch (err: any) {
      if (err.message !== 'Upload cancelled') {
        showToastMsg(err.message || 'API connection failed', 'error');
        if (tempMsgId) {
          setMessages(prev => prev.map(m => m._id === tempMsgId ? {
            ...m,
            isUploading: false,
            status: 'FAILED',
            errorMessage: err.message || 'Upload failed'
          } : m));
        }
      }
    } finally {
      setIsSendingMessage(false);
      activeUploadXhrRef.current = null;
      setTimeout(() => {
        chatInputRef.current?.focus();
      }, 50);
    }
  };

  const handleStartDirectChat = (contact: Contact) => {
    setSelectedContact(contact);
    setActiveChats(prev => {
      if (prev.some(c => c._id === contact._id)) return prev;
      return [contact, ...prev];
    });
    setActiveTab('inbox');
  };

  // Filters
  // const allContactTags = Array.from(
  //   new Set(contacts.flatMap(c => c.tags || []))
  // ).filter(Boolean).sort();

  // const filteredContacts = contacts;
  // Memoized Filters & Chat Lists (avoids re-filtering 1k+ items on unrelated composer keystrokes)
  const safeContacts = useMemo(() => (Array.isArray(contacts) ? contacts : []), [contacts]);

  const allContactTags = useMemo(() => (
    Array.from(
      new Set(safeContacts.flatMap(c => c?.tags || []))
    ).filter(Boolean).sort()
  ), [safeContacts]);

  const filteredContacts = useMemo(() => {
    const targetK = contactCustomFieldKey.trim().toLowerCase();
    const targetV = contactCustomFieldValue.trim().toLowerCase();
    return safeContacts.filter(c => {
      if (!c) return false;
      if (targetK) {
        const attrs = c.customAttributes || {};
        const entries = attrs instanceof Map ? Array.from(attrs.entries()) : Object.entries(attrs);
        const match = entries.find(([k]) => String(k).toLowerCase() === targetK);
        if (!match) return false;
        if (targetV) {
          const valStr = String(match[1] || '').toLowerCase();
          if (!valStr.includes(targetV)) return false;
        }
      }
      return true;
    });
  }, [safeContacts, contactCustomFieldKey, contactCustomFieldValue]);

  const groupedContacts = useMemo(() => {
    if (!contactGroupByField.trim()) return null;
    const groupKey = contactGroupByField.trim();
    const groups: Record<string, Contact[]> = {};
    filteredContacts.forEach(c => {
      let groupName = 'Unspecified';
      if (groupKey === '__tags__') {
        groupName = (c.tags && c.tags.length > 0) ? c.tags.join(', ') : 'No Tags';
      } else if (c.customAttributes) {
        const entries = c.customAttributes instanceof Map ? Array.from(c.customAttributes.entries()) : Object.entries(c.customAttributes);
        const match = entries.find(([k]) => String(k).toLowerCase() === groupKey.toLowerCase());
        if (match && match[1] && String(match[1]).trim()) {
          groupName = String(match[1]).trim();
        }
      }
      if (!groups[groupName]) groups[groupName] = [];
      groups[groupName].push(c);
    });
    return groups;
  }, [filteredContacts, contactGroupByField]);

  const sortedActiveChats = useMemo(() => {
    const safe = (Array.isArray(activeChats) ? activeChats : []).filter(
      c => c && c.phone && !c.phone.includes('15556549046')
    );
    return [...safe].sort((a, b) => {
      const timeA = new Date(a.lastMessage?.createdAt || a.lastActivity || 0).getTime();
      const timeB = new Date(b.lastMessage?.createdAt || b.lastActivity || 0).getTime();
      return timeB - timeA;
    });
  }, [activeChats]);

  const filteredChatContacts = useMemo(() => {
    const queryTrimmed = (chatSearchQuery || '').trim();
    const queryLower = queryTrimmed.toLowerCase();
    const queryDigits = queryTrimmed.replace(/\D/g, '');
    let result: Contact[] = [];

    if (!queryTrimmed) {
      result = sortedActiveChats.filter(contact => {
        if (!contact) return false;
        if (inboxFilter === 'unread' && !(contact.unreadCount && contact.unreadCount > 0)) return false;
        if (inboxFilter === 'starred' && !contact.isStarred) return false;
        if (inboxFilter === 'needsAction' && !contact.needsAction) return false;
        if (inboxTagFilter && (!contact.tags || !contact.tags.includes(inboxTagFilter))) return false;
        return true;
      });
    } else {
      const seenPhones = new Set<string>();
      const matchesSearch = (c: any) => {
        if (!c) return false;
        const name = (c.name || '').toLowerCase();
        const phone = (c.phone || '').toLowerCase();
        const cleanPhone = phone.replace(/\D/g, '');
        const email = (c.email || '').toLowerCase();
        const basicMatch = name.includes(queryLower) ||
          phone.includes(queryLower) ||
          email.includes(queryLower) ||
          (queryDigits.length >= 3 && cleanPhone.includes(queryDigits));
        if (basicMatch) return true;

        if (c.customAttributes && typeof c.customAttributes === 'object') {
          const entries: [string, unknown][] = c.customAttributes instanceof Map
            ? Array.from(c.customAttributes.entries())
            : Object.entries(c.customAttributes);
          for (const [k, v] of entries) {
            if (String(k).toLowerCase().includes(queryLower) || String(v || '').toLowerCase().includes(queryLower)) {
              return true;
            }
          }
        }
        return false;
      };

      sortedActiveChats.forEach(c => {
        if (matchesSearch(c)) {
          const cleanP = (c.phone || '').replace(/\D/g, '');
          if (cleanP && !seenPhones.has(cleanP)) {
            seenPhones.add(cleanP);
            result.push(c);
          }
        }
      });

      safeContacts.forEach(c => {
        if (matchesSearch(c)) {
          const cleanP = (c.phone || '').replace(/\D/g, '');
          if (cleanP && !seenPhones.has(cleanP)) {
            seenPhones.add(cleanP);
            result.push({
              ...c,
              lastMessage: c.lastMessage || undefined
            });
          }
        }
      });

      serverSearchChatResults.forEach(c => {
        if (matchesSearch(c)) {
          const cleanP = (c.phone || '').replace(/\D/g, '');
          if (cleanP && !seenPhones.has(cleanP)) {
            seenPhones.add(cleanP);
            result.push(c);
          }
        }
      });

      if (queryDigits.length >= 7 && !seenPhones.has(queryDigits)) {
        result.push({
          _id: 'temp-' + queryDigits,
          name: `+${queryDigits}`,
          phone: queryDigits,
          isSaved: false,
          lastActivity: new Date().toISOString(),
          about: 'Hey there! I am using WhatsApp.'
        });
      }
    }

    if (chatCustomFieldKey.trim()) {
      const targetK = chatCustomFieldKey.trim().toLowerCase();
      const targetV = chatCustomFieldValue.trim().toLowerCase();
      result = result.filter(contact => {
        if (!contact) return false;
        const attrs = contact.customAttributes || {};
        const entries = attrs instanceof Map ? Array.from(attrs.entries()) : Object.entries(attrs);
        const match = entries.find(([k]) => String(k).toLowerCase() === targetK);
        if (!match) return false;
        if (targetV) {
          const valStr = String(match[1] || '').toLowerCase();
          return valStr.includes(targetV);
        }
        return true;
      });
    }

    return result;
  }, [
    chatSearchQuery,
    sortedActiveChats,
    safeContacts,
    serverSearchChatResults,
    inboxFilter,
    inboxTagFilter,
    chatCustomFieldKey,
    chatCustomFieldValue
  ]);

  const groupedChatContacts = React.useMemo(() => {
    if (!chatGroupByField.trim()) return null;
    const groupKey = chatGroupByField.trim();
    const groups: Record<string, Contact[]> = {};
    filteredChatContacts.forEach(c => {
      let groupName = 'Unspecified';
      if (groupKey === '__tags__') {
        groupName = (c.tags && c.tags.length > 0) ? c.tags.join(', ') : 'No Tags';
      } else if (c.customAttributes) {
        const entries = c.customAttributes instanceof Map ? Array.from(c.customAttributes.entries()) : Object.entries(c.customAttributes);
        const match = entries.find(([k]) => String(k).toLowerCase() === groupKey.toLowerCase());
        if (match && match[1] && String(match[1]).trim()) {
          groupName = String(match[1]).trim();
        }
      }
      if (!groups[groupName]) groups[groupName] = [];
      groups[groupName].push(c);
    });
    return groups;
  }, [filteredChatContacts, chatGroupByField]);

  const handleSelectChat = (contact: Contact) => {
    if (!contact || !contact.phone) return;
    const cleanPhone = (contact.phone || '').replace(/\D/g, '');

    // 1. Put this contact into activeChats at the top if not already present
    setActiveChats(prev => {
      const exists = prev.some(c => {
        const cleanC = (c.phone || '').replace(/\D/g, '');
        return (cleanC && cleanC === cleanPhone) || c.phone === contact.phone;
      });
      if (exists) {
        return prev.map(c => {
          const cleanC = (c.phone || '').replace(/\D/g, '');
          if ((cleanC && cleanC === cleanPhone) || c.phone === contact.phone) {
            return { ...c, ...contact };
          }
          return c;
        });
      }
      return [contact, ...prev];
    });

    // 2. Select the contact
    setSelectedContact(contact);

    // 3. Immediately load cache if exists, or clear if temp
    if (cleanPhone && messagesCacheRef.current[cleanPhone]) {
      setMessages(messagesCacheRef.current[cleanPhone]);
      requestAnimationFrame(() => scrollChatToBottom(true));
      setTimeout(() => scrollChatToBottom(true), 40);
    } else if (contact._id && contact._id.startsWith('temp-')) {
      setMessages([]);
    }

    // 4. Fetch latest messages from API
    fetchMessages(contact.phone, contact.unreadCount || 0);
  };

  const formatMessageTime = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return '';

      let hours = date.getHours();
      const minutes = date.getMinutes();
      const ampm = hours >= 12 ? 'PM' : 'AM';

      hours = hours % 12;
      hours = hours ? hours : 12;

      const hoursStr = String(hours).padStart(2, '0');
      const minutesStr = String(minutes).padStart(2, '0');

      return `${hoursStr}:${minutesStr} ${ampm}`;
    } catch (e) {
      return '';
    }
  };

  const getMessageDateLabel = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return '';

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const msgDate = new Date(date.getTime());
      msgDate.setHours(0, 0, 0, 0);

      const diffTime = today.getTime() - msgDate.getTime();
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays === 0) {
        return 'Today';
      } else if (diffDays === 1) {
        return 'Yesterday';
      } else if (diffDays === 2) {
        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        return days[date.getDay()];
      } else {
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();
        return `${day}-${month}-${year}`;
      }
    } catch (e) {
      return '';
    }
  };

  const formatLastMessageTime = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return '';

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const msgDate = new Date(date.getTime());
      msgDate.setHours(0, 0, 0, 0);

      const diffTime = today.getTime() - msgDate.getTime();
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays === 0) {
        return formatMessageTime(dateStr);
      } else if (diffDays === 1) {
        return 'Yesterday';
      } else if (diffDays === 2) {
        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        return days[date.getDay()];
      } else {
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();
        return `${day}-${month}-${year}`;
      }
    } catch (e) {
      return '';
    }
  };



  const renderFormattedText = (text: string) => {
    if (!text) return '';

    const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
    const urlParts = text.split(urlRegex);

    return urlParts.map((urlPart, idx) => {
      if (idx % 2 === 1) {
        let href = urlPart;
        if (!href.match(/^https?:\/\//i)) {
          href = 'http://' + href;
        }
        return (
          <a
            key={`url-${idx}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#06b6d4', textDecoration: 'underline', cursor: 'pointer' }}
          >
            {urlPart}
          </a>
        );
      }

      const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;
      const emailParts = urlPart.split(emailRegex);

      return emailParts.map((emailPart, emailIdx) => {
        if (emailIdx % 2 === 1) {
          return (
            <a
              key={`email-${idx}-${emailIdx}`}
              href={`mailto:${emailPart}`}
              style={{ color: '#06b6d4', textDecoration: 'underline', cursor: 'pointer' }}
            >
              {emailPart}
            </a>
          );
        }

        const phoneRegex = /(\+?\d{10,15}|\+?\d{1,4}[-.\s]?\(?\d{1,3}\)?[-.\s]?\d{3,4}[-.\s]?\d{4,9})/g;
        const phoneParts = emailPart.split(phoneRegex);

        return phoneParts.map((phonePart, phoneIdx) => {
          if (phoneIdx % 2 === 1) {
            let cleanPhone = phonePart.replace(/\D/g, '');
            if (cleanPhone.length >= 7) {
              if (!phonePart.startsWith('+') && cleanPhone.length === 10) {
                if (/^[6-9]/.test(cleanPhone)) {
                  cleanPhone = '91' + cleanPhone;
                } else if (/^[2-5]/.test(cleanPhone)) {
                  cleanPhone = '1' + cleanPhone;
                }
              }
              return (
                <span
                  key={`phone-${idx}-${emailIdx}-${phoneIdx}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const existingContact = contacts.find(item => item.phone === cleanPhone);
                    if (existingContact) {
                      handleStartDirectChat(existingContact);
                    } else {
                      const temp = {
                        _id: 'temp-' + cleanPhone,
                        name: `+${cleanPhone}`,
                        phone: cleanPhone,
                        isSaved: false,
                        lastActivity: new Date().toISOString(),
                        about: 'Hey there! I am using WhatsApp.'
                      };
                      handleSelectSearchedContact(temp);
                    }
                  }}
                  style={{
                    color: '#06b6d4',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '2px'
                  }}
                  title={`Start chat with +${cleanPhone}`}
                >
                  {phonePart}
                </span>
              );
            }
          }

          return phonePart;
        });
      });
    });
  };

  if (!token || !currentUser) {
    return (
      <div className="auth-container">
        {renderToastElement()}

        {expiryModalData && (
          <div className="modal-overlay" style={{ zIndex: 100000, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.8)', backdropFilter: 'blur(4px)' }}>
            <div className="modal-content glass-panel animate-fade-in" style={{ maxWidth: '460px', width: '90%', textAlign: 'center', padding: '32px', borderRadius: '16px', border: '1px solid rgba(239, 68, 68, 0.35)', boxShadow: '0 20px 30px rgba(0, 0, 0, 0.6)' }}>
              <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                <AlertTriangle size={32} />
              </div>
              <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '10px' }}>
                {activeSystemMessages.access_expired?.title || expiryModalData.title}
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: '1.6', marginBottom: '24px' }}>
                {activeSystemMessages.access_expired?.content || (typeof expiryModalData.message === 'string' ? expiryModalData.message : 'Your CRM account access period has expired. To restore access and keep your account active, please contact our support team to extend your subscription.')}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <button
                  type="button"
                  style={{
                    width: '100%',
                    background: 'linear-gradient(135deg, #25d366 0%, #128c7e 100%)',
                    border: 'none',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: '14px',
                    padding: '11px 16px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(37, 211, 102, 0.25)'
                  }}
                  onClick={() => {
                    const prefillObj = activeSystemMessages.whatsapp_prefills?.[0];
                    const targetPhone = activeSystemMessages.access_expired?.phone || prefillObj?.phone || '916355225282';
                    const text = prefillObj?.content || 'Hello Support Team, my CRM account access period has expired. Please help me renew and reactivate my subscription.';
                    const cleanPhone = targetPhone.replace(/\D/g, '');
                    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
                  }}
                >
                  <MessageCircle size={18} /> Contact Support
                </button>
                <button
                  type="button"
                  style={{
                    width: '100%',
                    background: 'transparent',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    color: '#9ca3af',
                    fontWeight: 500,
                    fontSize: '13px',
                    padding: '9px 16px',
                    borderRadius: '8px',
                    cursor: 'pointer'
                  }}
                  onClick={() => setExpiryModalData(null)}
                >
                  I Understand
                </button>
              </div>
            </div>
          </div>
        )}

        {isSuperAdminPortal ? (
          <div className="auth-card glass-panel animate-fade-in" style={{ borderColor: 'rgba(168, 85, 247, 0.4)', boxShadow: '0 8px 32px rgba(168, 85, 247, 0.15)' }}>
            <div className="auth-header">
              <div className="logo-icon" style={{ background: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)' }}>S</div>
              <h1 style={{ background: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Super Admin Portal</h1>
              <p>Master Authentication & System Management</p>
            </div>

            <form onSubmit={handleSuperAdminLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Super Admin Email</label>
                <input
                  type="email"
                  className="form-control"
                  placeholder="kantimalvaniya31@gmail.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group credential-field" style={{ marginBottom: 0 }}>
                <label className="form-label">Super Admin Password</label>
                <input
                  type={showAuthPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="••••••••"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="token-toggle-btn"
                  onClick={() => setShowAuthPassword(!showAuthPassword)}
                  style={{ top: '32px' }}
                >
                  {showAuthPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '8px', background: 'linear-gradient(135deg, #a855f7 0%, #6366f1 100%)', borderColor: '#a855f7' }} disabled={isSubmittingAuth}>
                {isSubmittingAuth ? 'Authenticating...' : 'Sign In as Super Admin'}
              </button>
            </form>
          </div>
        ) : (
          <div className="auth-card glass-panel animate-fade-in">
            <div className="auth-header">
              <div className="logo-icon">{isAdminView ? 'A' : 'W'}</div>
              <h1>{isAdminView ? 'Intency Admin Panel' : 'Intency CRM'}</h1>
              <p>
                {isAdminView
                  ? (authMode === 'login' ? 'Sign in to access admin workspace' : 'Create a new admin account')
                  : (authMode === 'login' ? 'Sign in to access your chat workspace' : 'Create a new account')}
              </p>
            </div>

            <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {authMode === 'register' && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Full Name</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. John Doe"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Email Address</label>
                <input
                  type="email"
                  className="form-control"
                  placeholder="e.g. you@domain.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  required
                />
              </div>

              {authMode === 'register' && !isAdminView && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Phone Number</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. 919876543210"
                    value={authPhone}
                    onChange={(e) => setAuthPhone(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="form-group credential-field" style={{ marginBottom: 0 }}>
                <label className="form-label">Password</label>
                <input
                  type={showAuthPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="••••••••"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="token-toggle-btn"
                  onClick={() => setShowAuthPassword(!showAuthPassword)}
                  style={{ top: '32px' }}
                >
                  {showAuthPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              {authMode === 'register' && (
                <div className="form-group credential-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">Confirm Password</label>
                  <input
                    type={showAuthConfirmPassword ? 'text' : 'password'}
                    className="form-control"
                    placeholder="••••••••"
                    value={authConfirmPassword}
                    onChange={(e) => setAuthConfirmPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="token-toggle-btn"
                    onClick={() => setShowAuthConfirmPassword(!showAuthConfirmPassword)}
                    style={{ top: '32px' }}
                  >
                    {showAuthConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              )}

              {authBlockSeconds > 0 && (
                <div style={{
                  backgroundColor: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  color: '#f87171',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  textAlign: 'center',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px'
                }}>
                  <AlertTriangle size={16} />
                  <span>Too many attempts. Please try again in <strong>{authBlockSeconds}s</strong>.</span>
                </div>
              )}

              <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '8px' }} disabled={isSubmittingAuth || authBlockSeconds > 0}>
                {isSubmittingAuth ? 'Please wait...' : authBlockSeconds > 0 ? `Try again in ${authBlockSeconds}s` : authMode === 'login' ? 'Sign In' : 'Sign Up'}
              </button>
            </form>

            <div className="auth-toggle" style={{ textAlign: 'center', marginTop: '16px', fontSize: '14px', color: '#9ca3af' }}>
              {authMode === 'login' ? (
                !(isAdminView && adminExists) ? (
                  // <div></div>
                  <span>
                    Don't have an account?{' '}
                    <button type="button" onClick={() => setAuthMode('register')} style={{ background: 'none', border: 'none', color: '#06b6d4', cursor: 'pointer', fontWeight: 600, padding: 0 }}>
                      Create Account
                    </button>
                  </span>
                ) : null
              ) : (
                <span>
                  Already have an account?{' '}
                  <button type="button" onClick={() => setAuthMode('login')} style={{ background: 'none', border: 'none', color: '#06b6d4', cursor: 'pointer', fontWeight: 600, padding: 0 }}>
                    Sign In
                  </button>
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (token && currentUser) {
    const isAdminUser = currentUser.role === 'admin' || currentUser.role === 'superadmin';

    if (isAdminView && !isAdminUser) {
      return (
        <div className="auth-container">
          <div className="auth-card glass-panel animate-fade-in" style={{ textAlign: 'center', gap: '20px' }}>
            <div className="logo-icon">A</div>
            <h1 style={{ fontSize: '20px', fontWeight: 700 }}>Access Denied</h1>
            <p style={{ color: '#9ca3af', fontSize: '14px', lineHeight: '1.5' }}>
              You are currently logged in with a standard user account. To access the admin panel, please log out and sign in with an admin account.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  window.history.pushState({}, '', '/');
                  setIsAdminView(false);
                }}
              >
                Go to Workspace
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleLogout}>
                Log Out
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!isAdminView && isAdminUser) {
      return (
        <div className="auth-container">
          <div className="auth-card glass-panel animate-fade-in" style={{ textAlign: 'center', gap: '20px' }}>
            <div className="logo-icon">W</div>
            <h1 style={{ fontSize: '20px', fontWeight: 700 }}>Admin Session Active</h1>
            <p style={{ color: '#9ca3af', fontSize: '14px', lineHeight: '1.5' }}>
              You are logged in as an Administrator. To manage users and settings, click below to proceed to the Admin Panel.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  window.history.pushState({}, '', '/admin');
                  setIsAdminView(true);
                }}
              >
                Go to Admin Panel
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleLogout}>
                Log Out
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  if (isAdminView && (currentUser?.role === 'admin' || currentUser?.role === 'superadmin')) {
    return (
      <div className="admin-dashboard">
        {renderToastElement()}

        {/* Admin Sidebar */}
        <aside className={`sidebar ${isSidebarCollapsed ? 'collapsed' : ''}`}>
          <div className="sidebar-top">
            <div className="sidebar-logo" onClick={toggleSidebar} style={{ cursor: 'pointer' }} title={isSidebarCollapsed ? "Expand Menu" : "Collapse Menu"}>
              <div className="logo-icon">A</div>
              <span className="logo-text">Admin Panel</span>
            </div>

            <nav className="sidebar-menu">
              <div
                className={`menu-item ${adminActiveTab === 'users' ? 'active' : ''}`}
                onClick={() => setAdminActiveTab('users')}
                title={isSidebarCollapsed ? "Manage Users" : ""}
              >
                <Users />
                <span>Manage Users</span>
              </div>
              <div
                className={`menu-item ${adminActiveTab === 'templates' ? 'active' : ''}`}
                onClick={() => setAdminActiveTab('templates')}
                title={isSidebarCollapsed ? "Predefined Templates" : ""}
              >
                <FileText />
                <span>Predefined Templates</span>
              </div>
              {currentUser?.role === 'superadmin' && (
                <div
                  className={`menu-item ${adminActiveTab === 'system-messages' ? 'active' : ''}`}
                  onClick={() => {
                    setAdminActiveTab('system-messages');
                    fetchSystemMessages();
                  }}
                  title={isSidebarCollapsed ? "System Messages & Prefills" : ""}
                >
                  <MessageSquare />
                  <span>System Messages</span>
                </div>
              )}
              <div
                className={`menu-item ${adminActiveTab === 'profile' ? 'active' : ''}`}
                onClick={() => setAdminActiveTab('profile')}
                title={isSidebarCollapsed ? "Profile Settings" : ""}
              >
                <SettingsIcon />
                <span>Profile Settings</span>
              </div>
            </nav>
          </div>

          <div className="sidebar-footer" style={{ display: 'flex', flexDirection: 'column' }}>
            <button
              onClick={() => {
                window.history.pushState({}, '', '/');
                setIsAdminView(false);
              }}
              className="btn btn-secondary admin-footer-btn"
              style={{ width: '100%', marginBottom: '10px', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '8px' }}
              title={isSidebarCollapsed ? "Client View" : ""}
            >
              <Compass size={18} />
              <span>Client View</span>
            </button>
            <button
              onClick={handleLogout}
              className="btn btn-danger admin-footer-btn"
              style={{ width: '100%', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '8px' }}
              title={isSidebarCollapsed ? "Log Out" : ""}
            >
              <LogOut size={18} />
              <span>Log Out</span>
            </button>
          </div>
        </aside>

        {/* Admin Main Workspace */}
        <main className="main-workspace" style={{ padding: '32px', overflowY: 'auto' }}>
          {adminActiveTab === 'users' && (
            <div className="animate-fade-in">
              <div className="admin-view-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h1 className="admin-view-title">User Management</h1>
                  <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '4px' }}>
                    Enable/disable permissions, set time-based access periods, and manage platform CRM accounts.
                  </p>
                </div>
                <button
                  className="btn btn-primary"
                  onClick={() => setIsAddUserModal(true)}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <Plus size={16} />
                  <span>Add User</span>
                </button>
              </div>

              {/* Stats Cards */}
              <div className="admin-card-grid">
                <div className="admin-card">
                  <span className="admin-card-label">Total Registered Users</span>
                  <span className="admin-card-value">{adminUsers.length}</span>
                </div>
                <div className="admin-card">
                  <span className="admin-card-label">Active Users</span>
                  <span className="admin-card-value">
                    {adminUsers.filter(u => !u.isTimePeriodOver && !(u.accessEndDate && new Date(u.accessEndDate) < new Date())).length}
                  </span>
                </div>
                <div className="admin-card">
                  <span className="admin-card-label">Expired / Soft-Blocked</span>
                  <span className="admin-card-value">
                    {adminUsers.filter(u => u.isTimePeriodOver || (u.accessEndDate && new Date(u.accessEndDate) < new Date())).length}
                  </span>
                </div>
              </div>

              {/* Users Table */}
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>User Info</th>
                      <th>Status</th>
                      <th>Access Period</th>
                      <th>Role</th>
                      <th>Templates</th>
                      <th>Bulk Sender</th>
                      <th>Automation</th>
                      <th>Team Mgmt</th>
                      <th>API Key</th>
                      <th>Catalog</th>
                      <th>Flows</th>
                      <th>AI Node</th>
                      <th>Email</th>
                      <th>Groups</th>
                      <th>Ads Responses</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminUsers.length === 0 ? (
                      <tr>
                        <td colSpan={16} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                          No registered users found.
                        </td>
                      </tr>
                    ) : (
                      adminUsers.map(user => {
                        const isExpired = user.isTimePeriodOver || (user.accessEndDate && new Date(user.accessEndDate) < new Date());
                        const isTeamMember = !!user.parentUserId;

                        const formatAccessDate = (d: any) => {
                          if (!d) return null;
                          return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                        };

                        return (
                          <tr key={user._id}>
                            <td>
                              <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{user.name}</div>
                              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{user.email}</div>
                              {user.phone && <div style={{ fontSize: '11px', color: 'var(--accent-secondary)' }}>{user.phone}</div>}
                            </td>
                            <td>
                              {isExpired ? (
                                <span className="admin-badge" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                                  EXPIRED
                                </span>
                              ) : isTeamMember ? (
                                <span className="admin-badge" style={{ background: 'rgba(168, 85, 247, 0.15)', color: '#a855f7', border: '1px solid rgba(168, 85, 247, 0.3)', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                                  TEAM MEMBER
                                </span>
                              ) : (
                                <span className="admin-badge" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#22c55e', border: '1px solid rgba(34, 197, 94, 0.3)', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                                  ACTIVE
                                </span>
                              )}
                            </td>
                            <td>
                              <div style={{ fontSize: '11px', color: 'var(--text-main)' }}>
                                {user.accessEndDate ? (
                                  <span>Until: {formatAccessDate(user.accessEndDate)}</span>
                                ) : (
                                  <span style={{ color: 'var(--accent-secondary)', fontWeight: 600 }}>Unlimited</span>
                                )}
                              </div>
                            </td>
                            <td>
                              <span className={`admin-badge admin-badge-${user.role || 'user'}`}>
                                {user.role || 'user'}
                              </span>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.templates !== false}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'templates', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.bulkSender !== false}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'bulkSender', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.automation !== false}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'automation', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.teamManagement !== false}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'teamManagement', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={!!user.apiAccessKeyEnabled}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'apiAccessKeyEnabled', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.catalog === true}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'catalog', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.flows === true}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'flows', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.aiNode === true}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'aiNode', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.email !== false}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'email', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.groups === true}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'groups', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div className="feature-toggle-row">
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    checked={user.featuresEnabled?.adsResponses === true}
                                    onChange={(e) => handleToggleUserPermission(user._id, 'adsResponses', e.target.checked)}
                                  />
                                  <span className="slider"></span>
                                </label>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <button
                                  className="action-btn btn-edit"
                                  onClick={() => {
                                    setAdminEditingUser(user);
                                    setEditUserName(user.name);
                                    setEditUserEmail(user.email);
                                    setEditUserPhone(user.phone || '');
                                    setEditUserAccessStartDate(user.accessStartDate ? new Date(user.accessStartDate).toISOString().split('T')[0] : '');
                                    setEditUserAccessEndDate(user.accessEndDate ? new Date(user.accessEndDate).toISOString().split('T')[0] : '');
                                    setEditUserIsTimePeriodOver(!!user.isTimePeriodOver);
                                    setEditUserPassword('');
                                    setShowEditUserPassword(false);
                                    setIsEditingUserModal(true);
                                  }}
                                  title="Edit User Details & Access Period"
                                >
                                  <Edit size={14} />
                                </button>
                                {user._id !== currentUser._id && (
                                  <button
                                    className="action-btn btn-delete"
                                    onClick={() => handleDeleteUser(user._id)}
                                    title="Delete User & Data"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adminActiveTab === 'templates' && (
            <div className="animate-fade-in">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <div>
                  <h1 className="admin-view-title">Predefined Templates</h1>
                  <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '4px' }}>
                    Create and manage templates that standard users can explore and submit for review.
                  </p>
                </div>
                <button className="btn btn-primary" onClick={() => handleOpenTemplateModal(null)}>
                  <Plus size={18} style={{ marginRight: '8px' }} />
                  <span>Create Predefined Template</span>
                </button>
              </div>

              <div className="glass-panel" style={{ padding: '0px', overflow: 'hidden' }}>
                {templates.length === 0 ? (
                  <div style={{ padding: '48px', textAlign: 'center', color: '#9ca3af' }}>
                    <p style={{ marginBottom: '16px' }}>No predefined templates found. Create one to get started!</p>
                  </div>
                ) : (
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Template Name</th>
                        <th>Category</th>
                        <th>Language</th>
                        <th>Type</th>
                        <th>Created At</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {templates.map(tpl => (
                        <tr key={tpl._id}>
                          <td style={{ fontWeight: 600, color: '#f3f4f6' }}>{tpl.name}</td>
                          <td>
                            <span className="badge" style={{ background: 'rgba(56, 189, 248, 0.2)', color: '#38bdf8', fontSize: '10px' }}>
                              {tpl.category}
                            </span>
                          </td>
                          <td>{tpl.language}</td>
                          <td>{tpl.header?.type || tpl.type || 'TEXT'}</td>
                          <td>{new Date(tpl.createdAt).toLocaleDateString()}</td>
                          <td>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                className="action-btn btn-edit"
                                onClick={() => handleOpenTemplateModal(tpl)}
                                title="Edit Predefined Template"
                              >
                                <Edit size={14} />
                              </button>
                              <button
                                className="action-btn btn-delete"
                                onClick={() => handleDeleteTemplate(tpl._id)}
                                title="Delete Predefined Template"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {adminActiveTab === 'system-messages' && (
            <div className="animate-fade-in">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <h1 className="admin-view-title">System Messages & Prefills</h1>
                  <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '4px' }}>
                    Manage access expiry warnings, alert access expired messages, and quick WhatsApp prefilled messages.
                  </p>
                </div>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setEditingSystemMessage(null);
                    setSysMsgCategory('expiry_warning');
                    setSysMsgTitle('');
                    setSysMsgContent('');
                    setSysMsgPhone('');
                    setSysMsgIsActive(true);
                    setIsSystemMessageModalOpen(true);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <Plus size={18} />
                  <span>Add System Message</span>
                </button>
              </div>

              {/* Sub-tab Filter Pills */}
              <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn ${systemMessageSubTab === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSystemMessageSubTab('all')}
                  style={{ fontSize: '12px', padding: '6px 14px' }}
                >
                  All Messages ({systemMessages.length})
                </button>
                <button
                  type="button"
                  className={`btn ${systemMessageSubTab === 'expiry_warning' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSystemMessageSubTab('expiry_warning')}
                  style={{ fontSize: '12px', padding: '6px 14px' }}
                >
                  ⚠️ Expiry Warnings ({systemMessages.filter(m => m.category === 'expiry_warning').length})
                </button>
                <button
                  type="button"
                  className={`btn ${systemMessageSubTab === 'access_expired' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSystemMessageSubTab('access_expired')}
                  style={{ fontSize: '12px', padding: '6px 14px' }}
                >
                  🚫 Access Expired Alerts ({systemMessages.filter(m => m.category === 'access_expired').length})
                </button>
                <button
                  type="button"
                  className={`btn ${systemMessageSubTab === 'whatsapp_prefill' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSystemMessageSubTab('whatsapp_prefill')}
                  style={{ fontSize: '12px', padding: '6px 14px' }}
                >
                  💬 WhatsApp Prefills ({systemMessages.filter(m => m.category === 'whatsapp_prefill').length})
                </button>
              </div>

              {/* Table / List */}
              <div className="glass-panel" style={{ padding: '0px', overflow: 'hidden' }}>
                {systemMessages.filter(m => systemMessageSubTab === 'all' || m.category === systemMessageSubTab).length === 0 ? (
                  <div style={{ padding: '48px', textAlign: 'center', color: '#9ca3af' }}>
                    <p style={{ marginBottom: '16px' }}>No system messages found in this category. Click "Add System Message" to create one.</p>
                  </div>
                ) : (
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Title</th>
                        <th>Message Content</th>
                        <th>Status</th>
                        <th>Created At</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {systemMessages
                        .filter(m => systemMessageSubTab === 'all' || m.category === systemMessageSubTab)
                        .map(msg => (
                          <tr key={msg._id}>
                            <td>
                              {msg.category === 'expiry_warning' && (
                                <span className="badge" style={{ background: 'rgba(234, 179, 8, 0.2)', color: '#eab308', fontSize: '11px', fontWeight: 600 }}>
                                  ⚠️ Expiry Warning
                                </span>
                              )}
                              {msg.category === 'access_expired' && (
                                <span className="badge" style={{ background: 'rgba(239, 68, 68, 0.2)', color: '#ef4444', fontSize: '11px', fontWeight: 600 }}>
                                  🚫 Access Expired
                                </span>
                              )}
                              {msg.category === 'whatsapp_prefill' && (
                                <span className="badge" style={{ background: 'rgba(37, 211, 102, 0.2)', color: '#25d366', fontSize: '11px', fontWeight: 600 }}>
                                  💬 WhatsApp Prefill
                                </span>
                              )}
                            </td>
                            <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>{msg.title}</td>
                            <td style={{ maxWidth: '350px', whiteSpace: 'normal', color: 'var(--text-muted)', fontSize: '13px' }}>
                              {msg.content}
                            </td>
                            <td>
                              <button
                                type="button"
                                onClick={() => handleToggleSystemMessageActive(msg._id)}
                                style={{
                                  background: msg.isActive ? 'rgba(34, 197, 94, 0.15)' : 'rgba(156, 163, 175, 0.15)',
                                  color: msg.isActive ? '#22c55e' : '#9ca3af',
                                  border: `1px solid ${msg.isActive ? 'rgba(34, 197, 94, 0.3)' : 'rgba(156, 163, 175, 0.3)'}`,
                                  padding: '4px 10px',
                                  borderRadius: '12px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px'
                                }}
                                title="Click to toggle active status"
                              >
                                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: msg.isActive ? '#22c55e' : '#9ca3af' }}></span>
                                {msg.isActive ? 'ACTIVE' : 'INACTIVE'}
                              </button>
                            </td>
                            <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                              {new Date(msg.createdAt).toLocaleDateString()}
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <button
                                  className="action-btn btn-edit"
                                  onClick={() => {
                                    setEditingSystemMessage(msg);
                                    setSysMsgCategory(msg.category);
                                    setSysMsgTitle(msg.title);
                                    setSysMsgContent(msg.content);
                                    setSysMsgPhone(msg.phone || '');
                                    setSysMsgIsActive(!!msg.isActive);
                                    setIsSystemMessageModalOpen(true);
                                  }}
                                  title="Edit Message"
                                >
                                  <Edit size={14} />
                                </button>
                                <button
                                  className="action-btn btn-delete"
                                  onClick={() => handleDeleteSystemMessage(msg._id)}
                                  title="Delete Message"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {adminActiveTab === 'profile' && (
            <div className="animate-fade-in" style={{ maxWidth: '600px' }}>
              <div className="admin-view-header">
                <h1 className="admin-view-title">Admin Profile</h1>
                <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '4px' }}>
                  Update your display name, system email, and administrative password credentials.
                </p>
              </div>

              <div className="glass-panel" style={{ padding: '24px' }}>
                <form onSubmit={handleUpdateAdminProfile} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label">Full Name</label>
                    <input
                      type="text"
                      className="form-control"
                      value={adminProfileName}
                      onChange={(e) => setAdminProfileName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Email Address</label>
                    <input
                      type="email"
                      className="form-control"
                      value={adminProfileEmail}
                      onChange={(e) => setAdminProfileEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group credential-field">
                    <label className="form-label">New Password (leave blank to keep current)</label>
                    <input
                      type={showAdminProfilePassword ? 'text' : 'password'}
                      className="form-control"
                      placeholder="••••••••"
                      value={adminProfilePassword}
                      onChange={(e) => setAdminProfilePassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="token-toggle-btn"
                      onClick={() => setShowAdminProfilePassword(!showAdminProfilePassword)}
                    >
                      {showAdminProfilePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <div className="form-group credential-field">
                    <label className="form-label">Confirm New Password</label>
                    <input
                      type={showAdminProfileConfirmPassword ? 'text' : 'password'}
                      className="form-control"
                      placeholder="••••••••"
                      value={adminProfileConfirmPassword}
                      onChange={(e) => setAdminProfileConfirmPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="token-toggle-btn"
                      onClick={() => setShowAdminProfileConfirmPassword(!showAdminProfileConfirmPassword)}
                    >
                      {showAdminProfileConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isSubmittingAdminProfile}
                    style={{ alignSelf: 'flex-start', marginTop: '10px' }}
                  >
                    {isSubmittingAdminProfile ? 'Saving Changes...' : 'Update Credentials'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </main>

        {/* Add User Modal */}
        {isAddUserModal && (
          <div className="modal-overlay">
            <div className="modal-content glass-panel animate-fade-in" style={{ maxWidth: '520px' }}>
              <div className="modal-header">
                <h2>Add New CRM User</h2>
                <button
                  type="button"
                  className="modal-close"
                  onClick={() => setIsAddUserModal(false)}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="form-group">
                  <label className="form-label">Full Name</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. John Smith"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input
                    type="email"
                    className="form-control"
                    placeholder="e.g. john@example.com"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Phone Number</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. 919876543210"
                    value={newUserPhone}
                    onChange={(e) => setNewUserPhone(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Initial Password</label>
                  <input
                    type="password"
                    className="form-control"
                    placeholder="Set user password"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="form-group">
                    <label className="form-label">Access Start Date</label>
                    <input
                      type="date"
                      className="form-control"
                      value={newUserAccessStartDate}
                      onChange={(e) => setNewUserAccessStartDate(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Access End Date</label>
                    <input
                      type="date"
                      className="form-control"
                      value={newUserAccessEndDate}
                      onChange={(e) => setNewUserAccessEndDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setIsAddUserModal(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Create CRM User
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* User Edit Modal */}
        {isEditingUserModal && adminEditingUser && (
          <div className="modal-overlay">
            <div className="modal-content glass-panel animate-fade-in" style={{ maxWidth: '540px', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
              <div className="modal-header" style={{ marginBottom: '16px' }}>
                <h2>Edit CRM User & Access Period</h2>
                <button
                  type="button"
                  className="modal-close"
                  onClick={() => {
                    setIsEditingUserModal(false);
                    setAdminEditingUser(null);
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSaveEditedUser} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
                <div style={{ overflowY: 'auto', paddingRight: '6px', display: 'flex', flexDirection: 'column', gap: '16px', flex: 1 }}>
                  <div className="form-group">
                    <label className="form-label">Full Name</label>
                    <input
                      type="text"
                      className="form-control"
                      value={editUserName}
                      onChange={(e) => setEditUserName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Email Address</label>
                    <input
                      type="email"
                      className="form-control"
                      value={editUserEmail}
                      onChange={(e) => setEditUserEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Phone Number</label>
                    <input
                      type="text"
                      className="form-control"
                      value={editUserPhone}
                      onChange={(e) => setEditUserPhone(e.target.value)}
                      required
                    />
                  </div>

                  {currentUser?.role === 'superadmin' ? (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div className="form-group">
                          <label className="form-label">Access Start Date</label>
                          <input
                            type="date"
                            className="form-control"
                            value={editUserAccessStartDate}
                            onChange={(e) => setEditUserAccessStartDate(e.target.value)}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Access End Date</label>
                          <input
                            type="date"
                            className="form-control"
                            value={editUserAccessEndDate}
                            onChange={(e) => setEditUserAccessEndDate(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label className="form-label" style={{ marginBottom: '8px', display: 'block' }}>Quick Extend Access Period</label>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => extendAccessDate(30)}>
                            +30 Days
                          </button>
                          <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => extendAccessDate(60)}>
                            +60 Days
                          </button>
                          <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => extendAccessDate(365)}>
                            +1 Year
                          </button>
                          <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '12px', background: 'rgba(6, 182, 212, 0.15)', color: '#06b6d4' }} onClick={() => extendAccessDate(null)}>
                            Unlimited
                          </button>
                        </div>
                      </div>

                      <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
                        <label className="switch">
                          <input
                            type="checkbox"
                            checked={editUserIsTimePeriodOver}
                            onChange={(e) => setEditUserIsTimePeriodOver(e.target.checked)}
                          />
                          <span className="slider"></span>
                        </label>
                        <span style={{ fontSize: '13px', fontWeight: 500, color: editUserIsTimePeriodOver ? '#ef4444' : 'var(--text-main)' }}>
                          {editUserIsTimePeriodOver ? 'Access Period Over (Soft-Blocked)' : 'Access Active'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.2)', fontSize: '12px', color: '#818cf8', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>🔒 Account Expiration & Subscription Access Period settings are managed exclusively by Super Admin.</span>
                    </div>
                  )}

                  <div className="form-group credential-field">
                    <label className="form-label">New Password (Leave blank to keep existing)</label>
                    <input
                      type={showEditUserPassword ? 'text' : 'password'}
                      className="form-control"
                      placeholder="Enter new password to update"
                      value={editUserPassword}
                      onChange={(e) => setEditUserPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="token-toggle-btn"
                      onClick={() => setShowEditUserPassword(!showEditUserPassword)}
                    >
                      {showEditUserPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="modal-footer" style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setIsEditingUserModal(false);
                      setAdminEditingUser(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {isSystemMessageModalOpen && (
          <div className="modal-overlay" style={{ zIndex: 10000 }}>
            <div className="modal-content glass-panel animate-fade-in" style={{ maxWidth: '540px' }}>
              <div className="modal-header">
                <h2>{editingSystemMessage ? 'Edit System Message' : 'Add System Message'}</h2>
                <button
                  type="button"
                  className="modal-close"
                  onClick={() => {
                    setIsSystemMessageModalOpen(false);
                    setEditingSystemMessage(null);
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSaveSystemMessage} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="form-group">
                  <label className="form-label">Message Category</label>
                  <select
                    className="form-control"
                    value={sysMsgCategory}
                    onChange={(e: any) => setSysMsgCategory(e.target.value)}
                    required
                  >
                    <option value="expiry_warning">⚠️ Access Expiry Warning Message</option>
                    <option value="access_expired">🚫 Alert Access Expired Message</option>
                    <option value="whatsapp_prefill">💬 WhatsApp Prefilled Message</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Title / Label</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. Standard 48h Warning Notice"
                    value={sysMsgTitle}
                    onChange={(e) => setSysMsgTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">
                    {sysMsgCategory === 'whatsapp_prefill' ? 'Target Support Mobile Number' : 'Support Phone Number (Optional)'}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. 919876543210"
                    value={sysMsgPhone}
                    onChange={(e) => setSysMsgPhone(e.target.value)}
                    required={sysMsgCategory === 'whatsapp_prefill'}
                  />
                  <span style={{ fontSize: '11px', color: '#9ca3af', marginTop: '4px', display: 'block' }}>
                    Enter full WhatsApp mobile number with country code (e.g. 919876543210) to receive support requests.
                  </span>
                </div>

                <div className="form-group">
                  <label className="form-label">Message Content</label>
                  <textarea
                    className="form-control"
                    rows={4}
                    placeholder="Type the message content that will be displayed to users..."
                    value={sysMsgContent}
                    onChange={(e) => setSysMsgContent(e.target.value)}
                    required
                    style={{ resize: 'vertical' }}
                  />
                </div>

                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={sysMsgIsActive}
                      onChange={(e) => setSysMsgIsActive(e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: sysMsgIsActive ? '#22c55e' : 'var(--text-muted)' }}>
                    {sysMsgIsActive ? 'Set as Active' : 'Inactive'}
                  </span>
                </div>

                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setIsSystemMessageModalOpen(false);
                      setEditingSystemMessage(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    {editingSystemMessage ? 'Update Message' : 'Create Message'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {renderTemplateDesignerModals()}
      </div>
    );
  }

  function renderTemplateDesignerModals() {
    const getDefaultSampleValue = (v: string, i: number) => {
      const clean = v.replace(/[\{\}]/g, '').toLowerCase().trim();
      if (clean === 'name' || clean === 'first_name' || clean === '1') return 'John';
      if (clean === 'date' || clean === 'time' || clean === '2') return 'January 25, 2026';
      if (clean === 'code' || clean === 'id' || clean === '3') return '12345';
      if (i === 0) return 'John';
      if (i === 1) return 'January 25, 2026';
      return `Sample ${i + 1}`;
    };

    const handleAddVariable = (field: 'header' | 'body') => {
      if (field === 'body') {
        const text = templateBody;
        const ref = bodyTextareaRef.current;
        const start = ref && ref.selectionStart !== null ? ref.selectionStart : text.length;
        const end = ref && ref.selectionEnd !== null ? ref.selectionEnd : text.length;

        let varStr = '';
        if (templateParameterFormat === 'positional') {
          const matches = text.match(/\{\{(\d+)\}\}/g) || [];
          const nums = matches.map(m => parseInt(m.replace(/\D/g, ''), 10));
          const maxNum = nums.length > 0 ? Math.max(...nums) : 0;
          varStr = `{{${maxNum + 1}}}`;
        } else {
          const matches = text.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
          const usedNames = matches.map(m => m.replace(/[\{\}]/g, '').trim());
          if (!usedNames.includes('name')) {
            varStr = '{{name}}';
          } else if (!usedNames.includes('text')) {
            varStr = '{{text}}';
          } else {
            varStr = `{{param${usedNames.length + 1}}}`;
          }
        }

        const updatedText = text.substring(0, start) + varStr + text.substring(end);
        setTemplateBody(updatedText);
        const vars = parseVariables(updatedText);
        setBodySamples(vars.map((v, i) => (bodySamples[i] !== undefined ? bodySamples[i] : getDefaultSampleValue(v, i))));

        setTimeout(() => {
          if (ref) {
            ref.focus();
            ref.setSelectionRange(start + varStr.length, start + varStr.length);
          }
        }, 0);
      } else if (field === 'header') {
        const text = templateHeaderText;
        const ref = headerInputRef.current;
        const start = ref && ref.selectionStart !== null ? ref.selectionStart : text.length;
        const end = ref && ref.selectionEnd !== null ? ref.selectionEnd : text.length;

        let varStr = '';
        if (templateParameterFormat === 'positional') {
          const matches = text.match(/\{\{(\d+)\}\}/g) || [];
          const nums = matches.map(m => parseInt(m.replace(/\D/g, ''), 10));
          const maxNum = nums.length > 0 ? Math.max(...nums) : 0;
          varStr = `{{${maxNum + 1}}}`;
        } else {
          const matches = text.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
          const usedNames = matches.map(m => m.replace(/[\{\}]/g, '').trim());
          if (!usedNames.includes('name')) {
            varStr = '{{name}}';
          } else if (!usedNames.includes('text')) {
            varStr = '{{text}}';
          } else {
            varStr = `{{param${usedNames.length + 1}}}`;
          }
        }

        const updatedText = text.substring(0, start) + varStr + text.substring(end);
        setTemplateHeaderText(updatedText);
        if (updatedText.trim()) setTemplateHeaderType('TEXT');
        const vars = parseVariables(updatedText);
        setHeaderSamples(vars.map((v, i) => (headerSamples[i] !== undefined ? headerSamples[i] : getDefaultSampleValue(v, i))));

        setTimeout(() => {
          if (ref) {
            ref.focus();
            ref.setSelectionRange(start + varStr.length, start + varStr.length);
          }
        }, 0);
      }
    };

    const getBodyParamMismatch = () => {
      if (!editingTemplate) return null;
      const originalBodyVars = parseVariables(editingTemplate.body || '');
      const currentBodyVars = parseVariables(templateBody);

      if (originalBodyVars.length !== currentBodyVars.length) {
        return `Warning: Parameter count mismatch. Original count: ${originalBodyVars.length}, Current count: ${currentBodyVars.length}. You cannot change parameter count during edit.`;
      }

      const hasNameMismatch = !originalBodyVars.every((v, i) => v === currentBodyVars[i]);
      if (hasNameMismatch) {
        return `Warning: Parameter name or order mismatch. Original parameters: [${originalBodyVars.join(', ')}], Current: [${currentBodyVars.join(', ')}]. You cannot modify parameter names during edit.`;
      }

      return null;
    };

    const getHeaderParamMismatch = () => {
      if (!editingTemplate) return null;
      const originalHeaderVars = parseVariables(editingTemplate.header?.text || '');
      const currentHeaderVars = parseVariables(templateHeaderText || '');

      if (originalHeaderVars.length !== currentHeaderVars.length) {
        return `Warning: Header parameter count mismatch. Original count: ${originalHeaderVars.length}, Current count: ${currentHeaderVars.length}. You cannot change header parameter count during edit.`;
      }

      const hasNameMismatch = !originalHeaderVars.every((v, i) => v === currentHeaderVars[i]);
      if (hasNameMismatch) {
        return `Warning: Header parameter name or order mismatch. Original parameters: [${originalHeaderVars.join(', ')}], Current: [${currentHeaderVars.join(', ')}]. You cannot modify header parameter names during edit.`;
      }

      return null;
    };

    const hasBodyMismatch = getBodyParamMismatch() !== null;
    const hasHeaderMismatch = getHeaderParamMismatch() !== null;

    const bodyVars = parseVariables(templateBody);
    const hasPositionalMismatch = templateParameterFormat === 'positional' && bodyVars.some(v => !/^\{\{\d+\}\}$/.test(v));

    const isSubmitDisabled = (templateCategory !== 'AUTHENTICATION' && (
      /^\s*\{\{[a-zA-Z0-9_]+\}\}/.test(templateBody) ||
      /\{\{[a-zA-Z0-9_]+\}\}\s*$/.test(templateBody)
    )) || hasBodyMismatch || hasHeaderMismatch || hasPositionalMismatch;

    return (
      <>
        {/* --- TEMPLATE DESIGNER MODAL (SIDE-BY-SIDE BUILDER & PREVIEW) --- */}
        {isTemplateModalOpen && (
          <div className="modal-overlay" style={{ zIndex: 1100 }}>
            <div className="glass-panel modal-content template-designer-modal animate-fade-in" style={{ maxWidth: '1000px', width: '95%', padding: '24px' }}>
              <div className="modal-header">
                <h2>{editingTemplate ? (isAdminView ? 'Edit Predefined Template' : 'Edit Message Template') : (isAdminView ? 'Create Predefined Template' : 'Create Message Template (Meta Verified)')}</h2>
                <button className="modal-close" onClick={() => setIsTemplateModalOpen(false)}>
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handlePrepareReview} style={{ display: 'flex', flexDirection: 'row', gap: '24px', flexWrap: 'wrap' }}>
                {/* Left Side: Builder Form */}
                <div style={{ flex: '1 1 500px', display: 'flex', flexDirection: 'column', gap: '16px', maxHeight: '70vh', overflowY: 'auto', paddingRight: '8px' }}>

                  {/* Template Name */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Template Name</label>
                    <input
                      type="text"
                      className="form-control"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                      placeholder="e.g. welcome_offer_code"
                      required
                      disabled={!!editingTemplate}
                    />
                    <p style={{ fontSize: '11px', color: 'var(--text-muted, #475569)', marginTop: '4px' }}>
                      * Use lowercase letters, numbers, and underscores only. Name matches Meta ID constraint.
                    </p>
                  </div>

                  {/* Category, Sub-category & Language */}
                  <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                    <div className="form-group" style={{ flex: '1 1 180px', marginBottom: 0 }}>
                      <label className="form-label">Category</label>
                      <CustomDropdown
                        className="form-control"
                        value={templateCategory}
                        onChange={(e) => {
                          const prevCategory = templateCategory;
                          const val = e.target.value;
                          setTemplateCategory(val);
                          if (val === 'AUTHENTICATION') {
                            setTemplateSubCategory('DEFAULT');
                            setTemplateParameterFormat('positional');
                            const allowedLanguages = ['en_US', 'en_IN', 'gu', 'hi', 'pa', 'ta', 'te', 'mr', 'ml', 'kn', 'bn', 'bn_IN'];
                            const nextLang = allowedLanguages.includes(templateLanguage) ? templateLanguage : 'en_US';
                            if (nextLang !== templateLanguage) {
                              setTemplateLanguage(nextLang);
                            }
                            setTemplateHeaderType('NONE');
                            setTemplateHeaderText('');
                            setTemplateButtonsType('CTA');
                            setTemplateButtons([{
                              type: 'URL',
                              text: AUTH_TRANSLATIONS[nextLang]?.button || AUTH_TRANSLATIONS.en_US.button,
                              url: 'https://www.whatsapp.com/otp/copy/{{1}}'
                            }]);
                          } else if (prevCategory === 'AUTHENTICATION') {
                            setTemplateButtonsType('NONE');
                            setTemplateButtons([]);
                          }
                        }}
                        disabled={!!editingTemplate || !!selectedPredefinedTemplate}
                        options={[
                          { value: 'MARKETING', label: 'Marketing' },
                          { value: 'UTILITY', label: 'Utility' },
                          { value: 'AUTHENTICATION', label: 'Authentication' }
                        ]}
                      />
                    </div>
                    {templateCategory !== 'AUTHENTICATION' && (
                      <div className="form-group" style={{ flex: '1 1 220px', marginBottom: 0 }}>
                        <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          Sub-category
                          {templateSubCategory === 'CALLING_PERMISSION_REQUEST' && (
                            <span style={{ fontSize: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#059669', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }}>
                              Calling Consent
                            </span>
                          )}
                        </label>
                        <CustomDropdown
                          className="form-control"
                          value={templateSubCategory}
                          onChange={(e) => {
                            const val = e.target.value as 'DEFAULT' | 'CALLING_PERMISSION_REQUEST';
                            setTemplateSubCategory(val);
                            if (val === 'CALLING_PERMISSION_REQUEST') {
                              if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(templateHeaderType)) {
                                setTemplateHeaderType(templateHeaderText.trim() ? 'TEXT' : 'NONE');
                                setTemplateHeaderFile(null);
                                setTemplateHeaderFileName('');
                              }
                              setTemplateButtonsType('NONE');
                              setTemplateButtons([]);
                            }
                          }}
                          disabled={!!editingTemplate || !!selectedPredefinedTemplate}
                          options={[
                            { value: 'DEFAULT', label: 'Default' },
                            { value: 'CALLING_PERMISSION_REQUEST', label: 'Calling permissions request' }
                          ]}
                        />
                      </div>
                    )}
                    <div className="form-group" style={{ flex: '1 1 180px', marginBottom: 0 }}>
                      <label className="form-label">Language</label>
                      <CustomDropdown
                        className="form-control"
                        value={templateLanguage}
                        onChange={(e) => {
                          const nextLang = e.target.value;
                          setTemplateLanguage(nextLang);
                          if (templateCategory === 'AUTHENTICATION') {
                            setTemplateButtons([{
                              type: 'URL',
                              text: AUTH_TRANSLATIONS[nextLang]?.button || AUTH_TRANSLATIONS.en_US.button,
                              url: 'https://www.whatsapp.com/otp/copy/{{1}}'
                            }]);
                          }
                        }}
                        disabled={!!editingTemplate || !!selectedPredefinedTemplate}
                        options={templateCategory === 'AUTHENTICATION' ? [
                          { value: 'en_US', label: 'English (US)' },
                          { value: 'en_IN', label: 'English (IND)' },
                          { value: 'gu', label: 'Gujarati' },
                          { value: 'hi', label: 'Hindi' },
                          { value: 'pa', label: 'Punjabi' },
                          { value: 'ta', label: 'Tamil' },
                          { value: 'te', label: 'Telugu' },
                          { value: 'mr', label: 'Marathi' },
                          { value: 'ml', label: 'Malayalam' },
                          { value: 'kn', label: 'Kannada' },
                          { value: 'bn', label: 'Bengali' },
                          { value: 'bn_IN', label: 'Bengali (IND)' }
                        ] : [
                          { value: 'af', label: 'Afrikaans' },
                          { value: 'sq', label: 'Albanian' },
                          { value: 'ar', label: 'Arabic' },
                          { value: 'ar_EG', label: 'Arabic (EGY)' },
                          { value: 'ar_LB', label: 'Arabic (LBN)' },
                          { value: 'ar_MA', label: 'Arabic (MAR)' },
                          { value: 'ar_QA', label: 'Arabic (QAT)' },
                          { value: 'ar_AE', label: 'Arabic (UAE)' },
                          { value: 'az', label: 'Azerbaijani' },
                          { value: 'be', label: 'Belarusian' },
                          { value: 'bn', label: 'Bengali' },
                          { value: 'bn_IN', label: 'Bengali (IND)' },
                          { value: 'bg', label: 'Bulgarian' },
                          { value: 'ca', label: 'Catalan' },
                          { value: 'zh_CN', label: 'Chinese (CHN)' },
                          { value: 'zh_HK', label: 'Chinese (HKG)' },
                          { value: 'zh_TW', label: 'Chinese (TAI)' },
                          { value: 'hr', label: 'Croatian' },
                          { value: 'cs', label: 'Czech' },
                          { value: 'da', label: 'Danish' },
                          { value: 'prs_AF', label: 'Dari' },
                          { value: 'nl', label: 'Dutch' },
                          { value: 'nl_BE', label: 'Dutch (BEL)' },
                          { value: 'en', label: 'English' },
                          { value: 'en_AU', label: 'English (AUS)' },
                          { value: 'en_CA', label: 'English (CAN)' },
                          { value: 'en_GH', label: 'English (GHA)' },
                          { value: 'en_IN', label: 'English (IND)' },
                          { value: 'en_IE', label: 'English (IRL)' },
                          { value: 'en_JM', label: 'English (JAM)' },
                          { value: 'en_MY', label: 'English (MYS)' },
                          { value: 'en_NZ', label: 'English (NZL)' },
                          { value: 'en_QA', label: 'English (QAT)' },
                          { value: 'en_SG', label: 'English (SGP)' },
                          { value: 'en_AE', label: 'English (UAE)' },
                          { value: 'en_GB', label: 'English (UK)' },
                          { value: 'en_US', label: 'English (US)' },
                          { value: 'en_UG', label: 'English (UGA)' },
                          { value: 'en_ZA', label: 'English (ZAF)' },
                          { value: 'et', label: 'Estonian' },
                          { value: 'fil', label: 'Filipino' },
                          { value: 'fi', label: 'Finnish' },
                          { value: 'fr', label: 'French' },
                          { value: 'fr_BE', label: 'French (BEL)' },
                          { value: 'fr_CA', label: 'French (CAN)' },
                          { value: 'fr_CH', label: 'French (CHE)' },
                          { value: 'fr_CI', label: 'French (CIV)' },
                          { value: 'fr_MA', label: 'French (MAR)' },
                          { value: 'ka', label: 'Georgian' },
                          { value: 'de', label: 'German' },
                          { value: 'de_AT', label: 'German (AUT)' },
                          { value: 'de_CH', label: 'German (CHE)' },
                          { value: 'el', label: 'Greek' },
                          { value: 'gu', label: 'Gujarati' },
                          { value: 'ha', label: 'Hausa' },
                          { value: 'he', label: 'Hebrew' },
                          { value: 'hi', label: 'Hindi' },
                          { value: 'hu', label: 'Hungarian' },
                          { value: 'id', label: 'Indonesian' },
                          { value: 'ga', label: 'Irish' },
                          { value: 'it', label: 'Italian' },
                          { value: 'ja', label: 'Japanese' },
                          { value: 'kn', label: 'Kannada' },
                          { value: 'kk', label: 'Kazakh' },
                          { value: 'ko', label: 'Korean' },
                          { value: 'ky', label: 'Kyrgyz (Kyrgyzstan)' },
                          { value: 'lo', label: 'Lao' },
                          { value: 'lv', label: 'Latvian' },
                          { value: 'lt', label: 'Lithuanian' },
                          { value: 'mk', label: 'Macedonian' },
                          { value: 'ms', label: 'Malay' },
                          { value: 'ml', label: 'Malayalam' },
                          { value: 'mr', label: 'Marathi' },
                          { value: 'nb', label: 'Norwegian' },
                          { value: 'ps', label: 'Pashto' },
                          { value: 'fa', label: 'Persian' },
                          { value: 'pl', label: 'Polish' },
                          { value: 'pt_BR', label: 'Portuguese (BR)' },
                          { value: 'pt_PT', label: 'Portuguese (POR)' },
                          { value: 'pa', label: 'Punjabi' },
                          { value: 'rw', label: 'Kinyarwanda' },
                          { value: 'ro', label: 'Romanian' },
                          { value: 'ru', label: 'Russian' },
                          { value: 'sr', label: 'Serbian' },
                          { value: 'si', label: 'Sinhala' },
                          { value: 'sk', label: 'Slovak' },
                          { value: 'sl', label: 'Slovenian' },
                          { value: 'es', label: 'Spanish' },
                          { value: 'es_AR', label: 'Spanish (ARG)' },
                          { value: 'es_CL', label: 'Spanish (CHL)' },
                          { value: 'es_CO', label: 'Spanish (COL)' },
                          { value: 'es_CR', label: 'Spanish (CRI)' },
                          { value: 'es_DO', label: 'Spanish (DOM)' },
                          { value: 'es_EC', label: 'Spanish (ECU)' },
                          { value: 'es_HN', label: 'Spanish (HND)' },
                          { value: 'es_MX', label: 'Spanish (MEX)' },
                          { value: 'es_PA', label: 'Spanish (PAN)' },
                          { value: 'es_PE', label: 'Spanish (PER)' },
                          { value: 'es_ES', label: 'Spanish (SPA)' },
                          { value: 'es_UY', label: 'Spanish (URY)' },
                          { value: 'sw', label: 'Swahili' },
                          { value: 'sv', label: 'Swedish' },
                          { value: 'ta', label: 'Tamil' },
                          { value: 'te', label: 'Telugu' },
                          { value: 'th', label: 'Thai' },
                          { value: 'tr', label: 'Turkish' },
                          { value: 'uk', label: 'Ukrainian' },
                          { value: 'ur', label: 'Urdu' },
                          { value: 'uz', label: 'Uzbek' },
                          { value: 'vi', label: 'Vietnamese' },
                          { value: 'zu', label: 'Zulu' }
                        ]}
                      />
                    </div>
                  </div>

                  {templateCategory === 'AUTHENTICATION' ? (
                    <>
                      {/* Code Delivery Setup */}
                      <div className="glass-panel" style={{ padding: '12px', background: 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <h4 style={{ margin: 0, fontSize: '14px', color: 'var(--text-main, #1e293b)' }}>Code delivery setup</h4>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted, #475569)', margin: 0 }}>
                          Choose how customers send the code from WhatsApp to your app. Edits to this section won't require review or count towards edit limits.
                        </p>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer', marginTop: '6px' }}>
                          <input type="radio" checked readOnly style={{ accentColor: '#10b981' }} />
                          <span><strong>Copy code</strong><br /><span style={{ fontSize: '11px', color: 'var(--text-muted, #475569)' }}>Basic authentication with quick setup. Your customers copy and paste the code into your app.</span></span>
                        </label>
                      </div>

                      {/* Content */}
                      <div className="glass-panel" style={{ padding: '12px', background: 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <h4 style={{ margin: 0, fontSize: '14px', color: 'var(--text-main, #1e293b)' }}>Content</h4>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted, #475569)', margin: 0 }}>
                          Content for authentication message templates can't be edited. You can add additional content from the options below.
                        </p>

                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={authAddSecurityRecommendation}
                            onChange={(e) => setAuthAddSecurityRecommendation(e.target.checked)}
                            style={{ accentColor: '#10b981' }}
                          />
                          <span>Add security recommendation</span>
                        </label>

                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={authAddExpiryTime}
                            onChange={(e) => setAuthAddExpiryTime(e.target.checked)}
                            style={{ accentColor: '#10b981' }}
                          />
                          <span>Add expiry time for the code</span>
                        </label>

                        {authAddExpiryTime && (
                          <div style={{ paddingLeft: '22px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '12px', color: '#d1d5db' }}>Expires in</span>
                            <input
                              type="number"
                              className="form-control"
                              style={{ width: '70px', height: '30px', fontSize: '12px', padding: '0 8px' }}
                              value={authExpiryMinutes}
                              onChange={(e) => setAuthExpiryMinutes(Math.max(1, Math.min(90, parseInt(e.target.value) || 10)))}
                              min={1}
                              max={90}
                            />
                            <span style={{ fontSize: '12px', color: '#d1d5db' }}>minutes</span>
                          </div>
                        )}
                      </div>

                      {/* Message validity period */}
                      <div className="glass-panel" style={{ padding: '12px', background: 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <h4 style={{ margin: 0, fontSize: '14px', color: 'var(--text-main, #1e293b)' }}>Message validity period</h4>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted, #475569)', margin: 0, lineHeight: '1.4' }}>
                          It's recommended to set a custom validity period that your authentication message must be delivered by before it expires. If a message is not delivered within this time frame, you will not be charged and your customer will not see the message.
                        </p>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>Set custom validity period for your message</span>
                          <label className="switch" style={{ position: 'relative', display: 'inline-block', width: '34px', height: '20px' }}>
                            <input
                              type="checkbox"
                              style={{ opacity: 0, width: 0, height: 0 }}
                              checked={authHasCustomTtl}
                              onChange={(e) => setAuthHasCustomTtl(e.target.checked)}
                            />
                            <span style={{
                              position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                              backgroundColor: authHasCustomTtl ? '#10b981' : '#4b5563', transition: '.4s', borderRadius: '20px'
                            }}>
                              <span style={{
                                position: 'absolute', content: '""', height: '14px', width: '14px', left: authHasCustomTtl ? '16px' : '3px', bottom: '3px',
                                backgroundColor: 'white', transition: '.4s', borderRadius: '50%'
                              }} />
                            </span>
                          </label>
                        </div>

                        {authHasCustomTtl ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '11px', color: 'var(--text-muted, #475569)' }}>Validity period</label>
                            <CustomDropdown
                              className="form-control"
                              style={{ height: '32px', fontSize: '12px' }}
                              value={authTtlSeconds}
                              onChange={(e: any) => setAuthTtlSeconds(Number(e.target.value))}
                              dropDirection="up"
                              options={[
                                { value: 30, label: '30 seconds' },
                                { value: 60, label: '1 minute' },
                                { value: 120, label: '2 minutes' },
                                { value: 180, label: '3 minutes' },
                                { value: 300, label: '5 minutes' },
                                { value: 600, label: '10 minutes' },
                                { value: 900, label: '15 minutes' }
                              ]}
                            />
                          </div>
                        ) : (
                          <p style={{ fontSize: '11px', color: 'var(--text-muted, #475569)', margin: 0 }}>
                            If you don't set a custom validity period, the standard 10 minutes WhatsApp message validity period will be applied.
                          </p>
                        )}

                        {/* Expiry vs Validity period warning */}
                        {authAddExpiryTime && (authHasCustomTtl ? authTtlSeconds : 600) > (authExpiryMinutes * 60) && (
                          <div style={{
                            marginTop: '8px',
                            padding: '10px',
                            background: 'rgba(234, 179, 8, 0.1)',
                            border: '1px solid rgba(234, 179, 8, 0.3)',
                            borderRadius: '6px',
                            color: '#fbbf24',
                            fontSize: '11px',
                            lineHeight: '1.4',
                            textAlign: 'left'
                          }}>
                            ⚠️ It's recommended to set a validity period that is equal to or less than your code expiry time to ensure that the code is still usable when users get the message.
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Meta-Style Content & Type of variable block */}
                      <div className="glass-panel" style={{ padding: '16px', background: 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div>
                          <h4 style={{ margin: '0 0 4px 0', fontSize: '15px', color: 'var(--text-main, #1e293b)', fontWeight: 600 }}>Content</h4>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted, #475569)', margin: 0, lineHeight: '1.4' }}>
                            Add a header, body and footer for your template. Cloud API hosted by Meta will review the template variables and content to protect the security and integrity of our services.
                          </p>
                        </div>

                        {/* Type of variable selector */}
                        <div className="form-group" style={{ marginBottom: 0, maxWidth: '240px' }}>
                          <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            Type of variable
                          </label>
                          <CustomDropdown
                            className="form-control"
                            value={templateParameterFormat === 'named' ? 'Name' : 'Number'}
                            onChange={(e: any) => {
                              const val = e.target.value === 'Name' ? 'named' : 'positional';
                              setTemplateParameterFormat(val);
                            }}
                            disabled={!!editingTemplate || !!selectedPredefinedTemplate || templateCategory === 'AUTHENTICATION'}
                            options={[
                              { value: 'Name', label: 'Name' },
                              { value: 'Number', label: 'Number' }
                            ]}
                          />
                        </div>

                        {/* Media / Header configuration */}
                        <div style={{ marginTop: '8px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px' }}>
                          <h5 style={{ margin: '0 0 10px 0', fontSize: '13px', color: 'var(--text-main, #1e293b)', fontWeight: 600 }}>Header • Optional</h5>

                          {/* Media sample dropdown or Calling Permission notice */}
                          {templateSubCategory === 'CALLING_PERMISSION_REQUEST' ? (
                            <div style={{ padding: '10px 12px', background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.25)', borderRadius: '6px', marginBottom: '12px', fontSize: '12px', color: '#1e40af', lineHeight: 1.4 }}>
                              ℹ️ <strong>Calling permissions request:</strong> Media attachments (image, video, document) are not supported by Meta for this template type. You may optionally add a short text header below.
                            </div>
                          ) : (
                            <div className="form-group" style={{ marginBottom: '12px' }}>
                              <label className="form-label" style={{ fontSize: '11px', color: 'var(--text-muted, #475569)' }}>Media sample</label>
                              <CustomDropdown
                                className="form-control"
                                value={['IMAGE', 'VIDEO', 'DOCUMENT'].includes(templateHeaderType) ? templateHeaderType : 'NONE'}
                                onChange={(e: any) => {
                                  const val = e.target.value;
                                  if (val === 'NONE') {
                                    setTemplateHeaderType(templateHeaderText.trim() ? 'TEXT' : 'NONE');
                                    setTemplateHeaderFile(null);
                                    setTemplateHeaderFileName('');
                                  } else {
                                    setTemplateHeaderType(val);
                                    setTemplateHeaderText('');
                                    setTemplateHeaderFile(null);
                                    setTemplateHeaderFileName('');
                                    setHeaderSamples([]);
                                  }
                                }}
                                options={[
                                  { value: 'NONE', label: 'None' },
                                  { value: 'IMAGE', label: 'Image' },
                                  { value: 'VIDEO', label: 'Video' },
                                  { value: 'DOCUMENT', label: 'Document' }
                                ]}
                              />
                            </div>
                          )}

                          {/* Optional Header Text Input field */}
                          {!['IMAGE', 'VIDEO', 'DOCUMENT'].includes(templateHeaderType) && (
                            <div className="form-group" style={{ marginBottom: '12px' }}>
                              <label className="form-label" style={{ fontSize: '11px', color: '#9ca3af' }}>
                                Add a short line of text to the header of your message in English
                              </label>
                              <input
                                ref={headerInputRef}
                                type="text"
                                className="form-control"
                                value={templateHeaderText}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setTemplateHeaderText(val);
                                  if (val.trim()) {
                                    setTemplateHeaderType('TEXT');
                                  } else {
                                    setTemplateHeaderType('NONE');
                                  }
                                  const vars = parseVariables(val);
                                  setHeaderSamples(vars.map((v, i) => (headerSamples[i] !== undefined ? headerSamples[i] : getDefaultSampleValue(v, i))));
                                }}
                                placeholder="Add header text..."
                                maxLength={60}
                              />
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                                <span style={{ fontSize: '10px', color: 'var(--text-muted, #475569)' }}>{templateHeaderText.length}/60</span>
                                <button
                                  type="button"
                                  onClick={() => handleAddVariable('header')}
                                  style={{
                                    background: 'none', border: 'none', color: '#38bdf8', fontSize: '12px', fontWeight: 600,
                                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px'
                                  }}
                                >
                                  + Add variable
                                </button>
                              </div>
                              {getHeaderParamMismatch() && (
                                <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '6px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <span>⚠️</span> {getHeaderParamMismatch()}
                                </div>
                              )}
                            </div>
                          )}

                          {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(templateHeaderType) && (
                            <div className="form-group" style={{ marginBottom: 0 }}>
                              <label className="form-label" style={{ fontSize: '12px' }}>
                                Submit Sample {templateHeaderType.toLowerCase()} file (Required for Meta approval)
                              </label>
                              <input
                                type="file"
                                className="form-control"
                                accept={templateHeaderType === 'IMAGE' ? 'image/*' : templateHeaderType === 'VIDEO' ? 'video/*' : 'application/pdf'}
                                onChange={async (e) => {
                                  if (e.target.files && e.target.files.length > 0) {
                                    const file = e.target.files[0];
                                    setTemplateHeaderFileName(file.name);
                                    try {
                                      const base64 = await fileToBase64(file);
                                      setTemplateHeaderFile(base64);
                                    } catch (err) {
                                      showToastMsg('Failed to process file', 'error');
                                    }
                                  }
                                }}
                                required={!templateHeaderFile}
                              />
                              {templateHeaderFileName && (
                                <span style={{ fontSize: '11px', color: '#34d399', marginTop: '6px', display: 'block' }}>
                                  Selected: {templateHeaderFileName}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Body Content */}
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <label className="form-label" style={{ margin: 0, fontWeight: 600 }}>Body</label>
                        </div>
                        <textarea
                          ref={bodyTextareaRef}
                          className="form-control"
                          value={templateBody}
                          onChange={(e) => {
                            setTemplateBody(e.target.value);
                            const vars = parseVariables(e.target.value);
                            setBodySamples(vars.map((v, i) => (bodySamples[i] !== undefined ? bodySamples[i] : getDefaultSampleValue(v, i))));
                          }}
                          placeholder="e.g. Hi {{1}}, Your appointment on {{2}} has been confirmed!"
                          rows={4}
                          style={{
                            resize: 'vertical',
                            minHeight: '90px',
                            borderColor: hasPositionalMismatch ? '#ef4444' : undefined,
                            boxShadow: hasPositionalMismatch ? '0 0 0 1px #ef4444' : undefined
                          }}
                          required
                        />

                        {/* Character count & + Add variable button */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
                          <span style={{ fontSize: '11px', color: hasPositionalMismatch ? '#ef4444' : '#9ca3af', fontWeight: hasPositionalMismatch ? 600 : 400 }}>
                            {templateBody.length}/1024 {hasPositionalMismatch && <span style={{ marginLeft: '4px' }}>🚫</span>}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddVariable('body')}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#38bdf8',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            + Add variable
                          </button>
                        </div>

                        {/* Meta Red Error Message */}
                        {hasPositionalMismatch && (
                          <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '6px', fontWeight: 500, lineHeight: '1.4' }}>
                            This template contains variable parameters with incorrect formatting. Variable parameters must be whole numbers with two sets of curly brackets (for example, {"{{1}}"}, {"{{2}}"}).
                          </div>
                        )}

                        {getBodyParamMismatch() && (
                          <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '6px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span>⚠️</span> {getBodyParamMismatch()}
                          </div>
                        )}

                        {templateCategory !== 'AUTHENTICATION' && /^\s*\{\{[a-zA-Z0-9_]+\}\}/.test(templateBody) && (
                          <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '6px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span>⚠️</span> Template body cannot start with a variable placeholder (e.g. {"{{1}}"}). Please add some text before it.
                          </div>
                        )}
                        {templateCategory !== 'AUTHENTICATION' && /\{\{[a-zA-Z0-9_]+\}\}\s*$/.test(templateBody) && (
                          <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '6px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span>⚠️</span> Template body cannot end with a variable placeholder (e.g. {"{{1}}"}). Please add some text after it.
                          </div>
                        )}
                      </div>

                      {/* Variable samples Section (Meta style - 2 Fields Only: Variable Tag & Sample Text) */}
                      {(parseVariables(templateHeaderText).length > 0 || parseVariables(templateBody).length > 0) && (
                        <div className="glass-panel" style={{ padding: '14px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.06)', marginTop: '8px' }}>
                          <h4 style={{ margin: '0 0 4px 0', fontSize: '14px', color: 'var(--text-main, #1e293b)', fontWeight: 600 }}>Variable samples</h4>
                          <p style={{ fontSize: '11px', color: 'var(--text-muted, #475569)', margin: '0 0 12px 0', lineHeight: '1.4' }}>
                            Add a sample for each variable so that Meta can review your template. Samples are only used for review — they won't be sent to your customers. Remember not to include any customer information to protect your customer's privacy.
                          </p>

                          {/* Header Variable samples */}
                          {parseVariables(templateHeaderText).length > 0 && (
                            <div style={{ marginBottom: '12px' }}>
                              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-main, #1e293b)', display: 'block', marginBottom: '6px' }}>Header</span>
                              {parseVariables(templateHeaderText).map((v, i) => {
                                const cleanVar = v.replace(/[\{\}]/g, '').trim();

                                return (
                                  <div key={`h_${v}`} style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
                                    <div style={{
                                      minWidth: '80px', padding: '6px 10px', background: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.1)',
                                      borderRadius: '6px', fontSize: '12px', color: 'var(--text-main, #1e293b)', textAlign: 'center', fontWeight: 600
                                    }}>
                                      {v}
                                    </div>
                                    <input
                                      type="text"
                                      className="form-control"
                                      style={{ flex: 1, height: '34px', fontSize: '12px' }}
                                      value={headerSamples[i] ?? getDefaultSampleValue(v, i)}
                                      onChange={(e) => {
                                        const s = [...headerSamples];
                                        s[i] = e.target.value;
                                        setHeaderSamples(s);

                                        const updated = { ...templateVariables };
                                        updated[cleanVar] = { source: 'customer.name', example: e.target.value };
                                        setTemplateVariables(updated);
                                      }}
                                      placeholder={`Enter content for ${v}`}
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Body Variable samples */}
                          {parseVariables(templateBody).length > 0 && (
                            <div>
                              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-main, #1e293b)', display: 'block', marginBottom: '6px' }}>Body</span>
                              {parseVariables(templateBody).map((v, i) => {
                                const cleanVar = v.replace(/[\{\}]/g, '').trim();

                                return (
                                  <div key={`b_${v}`} style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
                                    <div style={{
                                      minWidth: '80px', padding: '6px 10px', background: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.1)',
                                      borderRadius: '6px', fontSize: '12px', color: 'var(--text-main, #1e293b)', textAlign: 'center', fontWeight: 600
                                    }}>
                                      {v}
                                    </div>
                                    <input
                                      type="text"
                                      className="form-control"
                                      style={{ flex: 1, height: '34px', fontSize: '12px' }}
                                      value={bodySamples[i] ?? getDefaultSampleValue(v, i)}
                                      onChange={(e) => {
                                        const s = [...bodySamples];
                                        s[i] = e.target.value;
                                        setBodySamples(s);

                                        const updated = { ...templateVariables };
                                        updated[cleanVar] = { source: 'customer.name', example: e.target.value };
                                        setTemplateVariables(updated);
                                      }}
                                      placeholder={`Enter content for ${v}`}
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Footer Content */}
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Footer Text (Optional)</label>
                        <input
                          type="text"
                          className="form-control"
                          value={templateFooter}
                          onChange={(e) => setTemplateFooter(e.target.value)}
                          placeholder="e.g. Reply STOP to opt out"
                          maxLength={60}
                        />
                        <p style={{ fontSize: '10px', color: 'var(--text-muted, #475569)', textAlign: 'right', marginTop: '4px' }}>
                          {templateFooter.length}/60 characters
                        </p>
                      </div>

                      {/* Interactive Actions Selector */}
                      {templateSubCategory === 'CALLING_PERMISSION_REQUEST' ? (
                        <div className="glass-panel" style={{ padding: '16px', background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Info size={16} color="#059669" />
                            <span style={{ fontSize: '13px', fontWeight: 600, color: '#065f46' }}>Calling Permissions Request Button</span>
                          </div>
                          <p style={{ margin: 0, fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                            Only one button is supported for this type of template and the button text is not editable. Meta automatically embeds the native consent action (<strong>Choose preference ⌄</strong>) so customers can grant or decline voice call permissions on WhatsApp.
                          </p>
                        </div>
                      ) : (
                        <div className="glass-panel" style={{ padding: '12px', background: 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <h4 style={{ margin: 0, fontSize: '14px', color: 'var(--text-main, #1e293b)' }}>Interactive Actions Buttons</h4>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted, #64748b)' }}>
                              {templateButtons.length} / 5 buttons added
                            </span>
                          </div>

                          <div style={{ display: 'flex', gap: '16px' }}>
                            {(['NONE', 'CTA', 'QUICK_REPLIES', 'ALL'] as const).map(mode => (
                              <label key={mode} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '12px' }}>
                                <input
                                  type="radio"
                                  name="btn_mode"
                                  checked={templateButtonsType === mode}
                                  onChange={() => {
                                    setTemplateButtonsType(mode);
                                    setTemplateButtons([]);
                                  }}
                                />
                                {mode === 'NONE' ? 'None' : mode === 'CTA' ? 'CTA Link/Phone/Code' : mode === 'QUICK_REPLIES' ? 'Quick Replies' : 'Mixed (CTA + Quick Reply)'}
                              </label>
                            ))}
                          </div>

                          {templateButtonsType !== 'NONE' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                              {/* Meta Grouping Notice */}
                              <div style={{ padding: '6px 10px', background: 'rgba(59, 130, 246, 0.08)', borderRadius: '6px', border: '1px solid rgba(59, 130, 246, 0.2)', fontSize: '11px', color: '#1e40af', lineHeight: 1.4 }}>
                                💡 <strong>Meta Ordering Guideline:</strong> All Call-to-Action buttons (URL, Call Phone, Copy Code) must appear first, followed by Quick Reply buttons. Once you add Quick Reply buttons, CTA buttons cannot be appended after them.
                              </div>

                              {/* Interactive Buttons Builder list */}
                              {templateButtons.map((btn, idx) => {
                                const isCta = ['URL', 'PHONE_NUMBER', 'COPY_CODE'].includes(btn.type);
                                return (
                                  <div key={idx} style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px', background: isCta ? 'rgba(59, 130, 246, 0.04)' : 'rgba(30, 77, 59, 0.04)', border: isCta ? '1px solid rgba(59, 130, 246, 0.2)' : '1px solid rgba(0, 0, 0, 0.1)', borderRadius: '8px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <span style={{ fontSize: '11px', fontWeight: 600, color: isCta ? '#1d4ed8' : 'var(--accent-primary, #1e4d3b)' }}>
                                        Button #{idx + 1} ({isCta ? 'Call-to-Action' : 'Quick Reply'})
                                      </span>
                                      <button
                                        type="button"
                                        style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                                        onClick={() => {
                                          const next = [...templateButtons];
                                          next.splice(idx, 1);
                                          setTemplateButtons(next);
                                        }}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>

                                    <div style={{ display: 'flex', gap: '8px' }}>
                                      <div style={{ flex: 1 }}>
                                        <label style={{ fontSize: '10px', color: 'var(--text-muted, #475569)', fontWeight: 600 }}>Type</label>
                                        <CustomDropdown
                                          className="form-control"
                                          style={{ height: '30px', padding: '4px 8px', fontSize: '12px' }}
                                          value={btn.type}
                                          onChange={(e: any) => {
                                            const next = [...templateButtons];
                                            next[idx] = { ...next[idx], type: e.target.value, url: '', phoneNumber: '', couponCode: '', urlExample: '' };
                                            setTemplateButtons(next);
                                          }}
                                          options={
                                            templateButtonsType === 'QUICK_REPLIES'
                                              ? [{ value: 'QUICK_REPLY', label: 'Quick Reply' }]
                                              : templateButtonsType === 'CTA'
                                                ? [
                                                  { value: 'URL', label: 'Visit Website URL' },
                                                  { value: 'PHONE_NUMBER', label: 'Call Phone Number' },
                                                  { value: 'COPY_CODE', label: 'Copy Coupon Code' }
                                                ]
                                                : [
                                                  { value: 'URL', label: 'Visit Website URL' },
                                                  { value: 'PHONE_NUMBER', label: 'Call Phone Number' },
                                                  { value: 'COPY_CODE', label: 'Copy Coupon Code' },
                                                  { value: 'QUICK_REPLY', label: 'Quick Reply' }
                                                ]
                                          }
                                        />
                                      </div>

                                      <div style={{ flex: 2 }}>
                                        <label style={{ fontSize: '10px', color: 'var(--text-muted, #475569)', fontWeight: 600 }}>Button Label (Max 25)</label>
                                        <input
                                          type="text"
                                          className="form-control"
                                          style={{ height: '30px', fontSize: '12px' }}
                                          value={btn.text}
                                          onChange={(e) => {
                                            const next = [...templateButtons];
                                            next[idx].text = e.target.value.substring(0, 25);
                                            setTemplateButtons(next);
                                          }}
                                          placeholder="e.g. Call Us"
                                          required
                                        />
                                      </div>
                                    </div>

                                    {btn.type === 'URL' && (
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                        <label style={{ fontSize: '10px', color: 'var(--text-muted, #475569)', fontWeight: 600 }}>Target URL (e.g. https://site.com or https://site.com/{'{{1}}'})</label>
                                        <input
                                          type="url"
                                          className="form-control"
                                          style={{ height: '30px', fontSize: '12px' }}
                                          value={btn.url || ''}
                                          onChange={(e) => {
                                            const next = [...templateButtons];
                                            next[idx].url = e.target.value;
                                            setTemplateButtons(next);
                                          }}
                                          placeholder="https://example.com/promo"
                                          required
                                        />
                                        {btn.url && btn.url.includes('{{') && (
                                          <div>
                                            <label style={{ fontSize: '10px', color: 'var(--text-muted, #475569)', fontWeight: 600 }}>Sample URL Example (required by Meta for dynamic URL)</label>
                                            <input
                                              type="text"
                                              className="form-control"
                                              style={{ height: '30px', fontSize: '12px' }}
                                              value={btn.urlExample || ''}
                                              onChange={(e) => {
                                                const next = [...templateButtons];
                                                next[idx].urlExample = e.target.value;
                                                setTemplateButtons(next);
                                              }}
                                              placeholder="https://example.com/promo/summer"
                                            />
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {btn.type === 'PHONE_NUMBER' && (
                                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        <label style={{ fontSize: '10px', color: 'var(--text-muted, #475569)', fontWeight: 600 }}>Phone Number (with country code, e.g. +919999999999)</label>
                                        <input
                                          type="text"
                                          className="form-control"
                                          style={{ height: '30px', fontSize: '12px' }}
                                          value={btn.phoneNumber || ''}
                                          onChange={(e) => {
                                            const next = [...templateButtons];
                                            next[idx].phoneNumber = e.target.value;
                                            setTemplateButtons(next);
                                          }}
                                          placeholder="+919876543210"
                                          required
                                        />
                                      </div>
                                    )}

                                    {btn.type === 'COPY_CODE' && (
                                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        <label style={{ fontSize: '10px', color: 'var(--text-muted, #475569)', fontWeight: 600 }}>Offer / Coupon Code (e.g. DISCOUNT20)</label>
                                        <input
                                          type="text"
                                          className="form-control"
                                          style={{ height: '30px', fontSize: '12px' }}
                                          value={btn.couponCode || ''}
                                          onChange={(e) => {
                                            const next = [...templateButtons];
                                            next[idx].couponCode = e.target.value.substring(0, 25);
                                            setTemplateButtons(next);
                                          }}
                                          placeholder="e.g. SUMMER50"
                                          required
                                        />
                                      </div>
                                    )}
                                  </div>
                                );
                              })}

                              {/* Add Button Action Triggers based on contiguous rules & Meta limits */}
                              {(() => {
                                const urlCount = templateButtons.filter(b => b.type === 'URL').length;
                                const phoneCount = templateButtons.filter(b => b.type === 'PHONE_NUMBER').length;
                                const copyCodeCount = templateButtons.filter(b => b.type === 'COPY_CODE').length;
                                const qrCount = templateButtons.filter(b => b.type === 'QUICK_REPLY').length;
                                const totalCount = templateButtons.length;
                                const hasQuickReply = qrCount > 0;
                                const isMixedMode = templateButtonsType === 'ALL';
                                const maxButtonsAllowed = isMixedMode ? 5 : (templateButtonsType === 'QUICK_REPLIES' ? 10 : 5);
                                const isAtMax = totalCount >= maxButtonsAllowed;

                                return (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' }}>
                                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                      {/* CTA Buttons: Disabled once a Quick Reply button has been added, enforcing Meta contiguous grouping */}
                                      {(templateButtonsType === 'CTA' || templateButtonsType === 'ALL') && (
                                        <>
                                          <button
                                            type="button"
                                            className="btn btn-secondary"
                                            style={{ padding: '4px 8px', fontSize: '11px', opacity: (hasQuickReply || urlCount >= 2 || isAtMax) ? 0.5 : 1, cursor: (hasQuickReply || urlCount >= 2 || isAtMax) ? 'not-allowed' : 'pointer' }}
                                            disabled={hasQuickReply || urlCount >= 2 || isAtMax}
                                            title={hasQuickReply ? 'Meta rule: CTA buttons cannot be added after Quick Reply buttons' : urlCount >= 2 ? 'Max 2 URL buttons allowed' : ''}
                                            onClick={() => setTemplateButtons([...templateButtons, { type: 'URL', text: 'Visit Website', url: 'https://' }])}
                                          >
                                            + Website URL ({Math.max(0, 2 - urlCount)} left)
                                          </button>

                                          <button
                                            type="button"
                                            className="btn btn-secondary"
                                            style={{ padding: '4px 8px', fontSize: '11px', opacity: (hasQuickReply || phoneCount >= 1 || isAtMax) ? 0.5 : 1, cursor: (hasQuickReply || phoneCount >= 1 || isAtMax) ? 'not-allowed' : 'pointer' }}
                                            disabled={hasQuickReply || phoneCount >= 1 || isAtMax}
                                            title={hasQuickReply ? 'Meta rule: CTA buttons cannot be added after Quick Reply buttons' : phoneCount >= 1 ? 'Max 1 Call Phone button allowed' : ''}
                                            onClick={() => setTemplateButtons([...templateButtons, { type: 'PHONE_NUMBER', text: 'Call Us', phoneNumber: '' }])}
                                          >
                                            + Call Phone ({Math.max(0, 1 - phoneCount)} left)
                                          </button>

                                          <button
                                            type="button"
                                            className="btn btn-secondary"
                                            style={{ padding: '4px 8px', fontSize: '11px', opacity: (hasQuickReply || copyCodeCount >= 1 || isAtMax) ? 0.5 : 1, cursor: (hasQuickReply || copyCodeCount >= 1 || isAtMax) ? 'not-allowed' : 'pointer' }}
                                            disabled={hasQuickReply || copyCodeCount >= 1 || isAtMax}
                                            title={hasQuickReply ? 'Meta rule: CTA buttons cannot be added after Quick Reply buttons' : copyCodeCount >= 1 ? 'Max 1 Copy Code button allowed' : ''}
                                            onClick={() => setTemplateButtons([...templateButtons, { type: 'COPY_CODE', text: 'Copy Code', couponCode: 'PROMO20' }])}
                                          >
                                            + Copy Code ({Math.max(0, 1 - copyCodeCount)} left)
                                          </button>
                                        </>
                                      )}

                                      {/* Quick Reply Button Trigger */}
                                      {(templateButtonsType === 'QUICK_REPLIES' || templateButtonsType === 'ALL') && (
                                        <button
                                          type="button"
                                          className="btn btn-secondary"
                                          style={{ padding: '4px 8px', fontSize: '11px', opacity: isAtMax ? 0.5 : 1, cursor: isAtMax ? 'not-allowed' : 'pointer' }}
                                          disabled={isAtMax}
                                          onClick={() => setTemplateButtons([...templateButtons, { type: 'QUICK_REPLY', text: `Option ${qrCount + 1}` }])}
                                        >
                                          + Quick Reply ({Math.max(0, maxButtonsAllowed - totalCount)} left)
                                        </button>
                                      )}
                                    </div>

                                    {hasQuickReply && isMixedMode && (
                                      <span style={{ fontSize: '10.5px', color: '#b45309' }}>
                                        ⚠️ Quick Reply added: CTA buttons (+ URL, + Call, + Copy Code) are disabled to ensure Meta's contiguous grouping requirement.
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Right Side: Live preview simulation panel */}
                <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center', justifyContent: 'flex-start', borderLeft: '1px solid rgba(0,0,0,0.1)', paddingLeft: '24px', maxHeight: '70vh', overflowY: 'auto', paddingRight: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main, #1e293b)', alignSelf: 'flex-start' }}>Real-time WhatsApp UI Preview</span>

                  {/* Chat Preview Card */}
                  <div style={{
                    width: '100%',
                    maxWidth: '350px',
                    background: '#0b141a',
                    backgroundImage: 'url("https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png")',
                    backgroundSize: 'contain',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
                  }}>
                    {/* Message Bubble Card */}
                    <div style={{
                      background: '#1f2c34',
                      borderRadius: '8px',
                      padding: '10px',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
                      color: '#e9edef',
                      fontSize: '14px',
                      lineHeight: '1.4',
                      position: 'relative'
                    }}>
                      {/* Media Header Preview */}
                      {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(templateHeaderType) && (
                        <div style={{
                          background: '#182229',
                          borderRadius: '6px',
                          padding: '12px',
                          marginBottom: '8px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: '1px dashed rgba(255,255,255,0.1)'
                        }}>
                          {templateHeaderType === 'IMAGE' && (
                            templateHeaderFile ? (
                              <img src={templateHeaderFile} alt="Header Preview" style={{ maxWidth: '100%', maxHeight: '120px', borderRadius: '4px', objectFit: 'cover' }} />
                            ) : (
                              <div style={{ textAlign: 'center', color: '#8696a0' }}>[Sample Image Media]</div>
                            )
                          )}
                          {templateHeaderType === 'VIDEO' && (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', color: '#8696a0' }}>
                              <span style={{ fontSize: '24px' }}>🎬</span>
                              <span style={{ fontSize: '12px' }}>{templateHeaderFileName || '[Sample Video File]'}</span>
                            </div>
                          )}
                          {templateHeaderType === 'DOCUMENT' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#f87171' }}>
                              <span style={{ fontSize: '28px' }}>📄</span>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <span style={{ fontSize: '13px', color: '#e9edef', fontWeight: 600 }}>{templateHeaderFileName || 'sample_document.pdf'}</span>
                                <span style={{ fontSize: '11px', color: '#8696a0' }}>PDF Document</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Text Header Preview */}
                      {templateHeaderType === 'TEXT' && templateHeaderText && (
                        <div style={{ fontWeight: 'bold', fontSize: '15px', marginBottom: '6px', color: '#fff' }}>
                          {(() => {
                            let text = templateHeaderText;
                            parseVariables(templateHeaderText).forEach((v, i) => {
                              text = text.replace(v, headerSamples[i] || v);
                            });
                            return text;
                          })()}
                        </div>
                      )}

                      {/* Body Preview */}
                      <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {(() => {
                          if (templateCategory === 'AUTHENTICATION') {
                            const langObj = AUTH_TRANSLATIONS[templateLanguage] || AUTH_TRANSLATIONS.en_US;
                            return authAddSecurityRecommendation ? langObj.body_sec : langObj.body_base;
                          }
                          let text = templateBody || 'Hello, type message body on the left panel to live-simulate WhatsApp rendering here...';
                          const vars = parseVariables(templateBody);

                          if (hasPositionalMismatch) {
                            const parts = text.split(/(\{\{[a-zA-Z0-9_]+\}\})/g);
                            return parts.map((part, idx) => {
                              if (/^\{\{[a-zA-Z0-9_]+\}\}$/.test(part)) {
                                const isNumeric = /^\{\{\d+\}\}$/.test(part);
                                if (!isNumeric) {
                                  return <span key={idx} style={{ color: '#ef4444', fontWeight: 600 }}>{part}</span>;
                                }
                                const vIdx = vars.indexOf(part);
                                return <span key={idx}>{bodySamples[vIdx] || part}</span>;
                              }
                              return <span key={idx}>{part}</span>;
                            });
                          }

                          vars.forEach((v, i) => {
                            text = text.replace(v, bodySamples[i] || v);
                          });
                          return text;
                        })()}
                      </div>

                      {/* Footer Preview */}
                      {(templateCategory === 'AUTHENTICATION' ? authAddExpiryTime : !!templateFooter) && (
                        <div style={{ fontSize: '11px', color: '#8696a0', marginTop: '6px' }}>
                          {templateCategory === 'AUTHENTICATION'
                            ? (() => {
                              const langObj = AUTH_TRANSLATIONS[templateLanguage] || AUTH_TRANSLATIONS.en_US;
                              return langObj.footer(authExpiryMinutes);
                            })()
                            : templateFooter}
                        </div>
                      )}

                      {/* Time & Read Checkmark */}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: '10px', color: '#8696a0', marginTop: '4px' }}>
                        <span>10:30 AM</span>
                      </div>
                    </div>

                    {/* Buttons Preview inside Chat list */}
                    {templateSubCategory === 'CALLING_PERMISSION_REQUEST' ? (
                      <div style={{ marginTop: '6px', background: '#1f2c34', borderRadius: '8px', padding: '12px', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                          <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(0, 168, 132, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <PhoneCall size={14} color="#00a884" />
                          </div>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: '#e9edef' }}>
                            Can {currentUser?.businessProfile?.name || currentUser?.name || 'our business'} call you?
                          </span>
                        </div>
                        <p style={{ margin: '0 0 10px 0', fontSize: '11px', color: '#8696a0', lineHeight: 1.4 }}>
                          You can update your preference at any time in the business profile.
                        </p>
                        <div style={{
                          background: '#182229',
                          color: '#00a884',
                          fontWeight: 600,
                          fontSize: '12.5px',
                          textAlign: 'center',
                          padding: '7px 12px',
                          borderRadius: '6px',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
                          border: '1px solid rgba(0, 168, 132, 0.3)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}>
                          <span>Choose preference</span>
                          <ChevronDown size={14} />
                        </div>
                      </div>
                    ) : (templateCategory === 'AUTHENTICATION' ? true : templateButtons.length > 0) && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '2px' }}>
                        {templateCategory === 'AUTHENTICATION' ? (
                          <div
                            style={{
                              background: '#1f2c34',
                              color: '#00a884',
                              fontWeight: 600,
                              fontSize: '13px',
                              textAlign: 'center',
                              padding: '8px',
                              borderRadius: '8px',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px'
                            }}
                          >
                            <span>📋</span> {AUTH_TRANSLATIONS[templateLanguage]?.button || AUTH_TRANSLATIONS.en_US.button}
                          </div>
                        ) : (
                          templateButtons.map((btn, idx) => (
                            <div
                              key={idx}
                              style={{
                                background: '#1f2c34',
                                color: '#00a884',
                                fontWeight: 600,
                                fontSize: '13px',
                                textAlign: 'center',
                                padding: '8px',
                                borderRadius: '8px',
                                boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px'
                              }}
                            >
                              {btn.type === 'PHONE_NUMBER' && <span>📞</span>}
                              {btn.type === 'URL' && <span>🔗</span>}
                              {btn.type === 'COPY_CODE' && <span>📋</span>}
                              {(btn.type === 'CATALOG' || btn.type === 'CATALOGUE') && <span>🛍️</span>}
                              {btn.type === 'FLOW' && <span>⚡</span>}
                              <span>{btn.text || ((btn.type === 'CATALOG' || btn.type === 'CATALOGUE') ? 'View catalog' : 'Button')}</span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* Calling Permission Rules Info Card */}
                  {templateSubCategory === 'CALLING_PERMISSION_REQUEST' && (
                    <div style={{
                      width: '100%',
                      maxWidth: '350px',
                      background: 'rgba(59, 130, 246, 0.08)',
                      border: '1px solid rgba(59, 130, 246, 0.25)',
                      borderRadius: '8px',
                      padding: '12px',
                      fontSize: '12px',
                      color: '#334155',
                      lineHeight: 1.45
                    }}>
                      <div style={{ fontWeight: 600, color: '#1d4ed8', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Info size={14} /> Calling permission rules
                      </div>
                      <ul style={{ margin: 0, paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <li>Allows businesses to request voice call permission within or outside the 24-hour service window.</li>
                        <li>Customers receive a WhatsApp consent card to Allow or Decline calls.</li>
                        <li>Only one native action button is supported; button text cannot be modified.</li>
                      </ul>
                    </div>
                  )}
                </div>

                {/* Designer Footer Actions */}
                <div className="modal-footer" style={{ width: '100%', borderTop: '1px solid #e2e8f0', paddingTop: '16px', marginTop: '8px', display: 'flex', justifyContent: 'flex-end', gap: '12px', background: '#ffffff', position: 'sticky', bottom: 0, zIndex: 10 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setIsTemplateModalOpen(false)}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isSubmitDisabled}
                    style={{
                      opacity: isSubmitDisabled ? 0.5 : 1,
                      cursor: isSubmitDisabled ? 'not-allowed' : 'pointer'
                    }}
                  >
                    Review &amp; Submit &gt;
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* --- REVIEW AND SUBMIT MODAL --- */}
        {isReviewModalOpen && (
          <div className="modal-overlay" style={{ zIndex: 1200 }}>
            <div className="glass-panel modal-content animate-fade-in" style={{ maxWidth: '480px', width: '90%' }}>
              <div className="modal-header">
                <h2>{isAdminView ? 'Review Predefined Template' : 'Review Message Template'}</h2>
                <button className="modal-close" onClick={() => setIsReviewModalOpen(false)}>
                  <X size={20} />
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {!isAdminView ? (
                  <div style={{ background: 'rgba(245, 158, 11, 0.15)', border: '1px solid #fbbf24', padding: '12px', borderRadius: '6px' }}>
                    <p style={{ margin: 0, fontSize: '12px', color: '#fbbf24', lineHeight: '1.4' }}>
                      <strong>Important:</strong> Submission triggers immediate review in Meta Developer dashboard. Status will be shown as <strong>PENDING</strong> in your CRM until Meta verifies.
                    </p>
                  </div>
                ) : (
                  <div style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10b981', padding: '12px', borderRadius: '6px' }}>
                    <p style={{ margin: 0, fontSize: '12px', color: '#10b981', lineHeight: '1.4' }}>
                      <strong>Predefined Template:</strong> This template will be saved locally in the CRM explore database for standard users to browse.
                    </p>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '13px' }}>
                  <div><strong>Template Name:</strong> <code style={{ color: '#38bdf8' }}>{templateName}</code></div>
                  <div><strong>Category:</strong> {templateCategory}</div>
                  {templateCategory !== 'AUTHENTICATION' && (
                    <div><strong>Sub-category:</strong> {templateSubCategory === 'CALLING_PERMISSION_REQUEST' ? 'Calling permissions request' : 'Default'}</div>
                  )}
                  <div><strong>Language:</strong> {templateLanguage}</div>
                  <div><strong>Header Type:</strong> {templateHeaderType}</div>
                </div>

                {/* Substituted preview */}
                <div style={{ background: '#0b141a', padding: '16px', borderRadius: '8px', display: 'flex', justifyContent: 'center' }}>
                  <div style={{
                    background: '#1f2c34',
                    borderRadius: '8px',
                    padding: '10px',
                    color: '#e9edef',
                    fontSize: '14px',
                    width: '100%',
                    maxWidth: '300px'
                  }}>
                    {templateHeaderType === 'TEXT' && templateHeaderText && (
                      <div style={{ fontWeight: 'bold', fontSize: '14px', marginBottom: '4px' }}>
                        {templateHeaderText.replace(/\{\{\d+\}\}/g, (match) => {
                          const idx = parseInt(match.replace(/[^0-9]/g, '')) - 1;
                          return headerSamples[idx] || match;
                        })}
                      </div>
                    )}
                    {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(templateHeaderType) && (
                      <div style={{ fontSize: '12px', color: '#8696a0', background: 'rgba(0,0,0,0.2)', padding: '8px', borderRadius: '4px', marginBottom: '6px', textAlign: 'center' }}>
                        📎 {templateHeaderFileName || 'Sample Media Attachment'}
                      </div>
                    )}
                    <div style={{ whiteSpace: 'pre-wrap' }}>
                      {templateBody.replace(/\{\{\d+\}\}/g, (match) => {
                        const idx = parseInt(match.replace(/[^0-9]/g, '')) - 1;
                        return bodySamples[idx] || match;
                      })}
                    </div>
                    {templateFooter && <div style={{ fontSize: '11px', color: '#8696a0', marginTop: '6px' }}>{templateFooter}</div>}
                    {templateSubCategory === 'CALLING_PERMISSION_REQUEST' && (
                      <div style={{ marginTop: '8px', background: '#182229', borderRadius: '6px', padding: '8px', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: '#e9edef', marginBottom: '2px' }}>
                          <PhoneCall size={13} color="#00a884" />
                          <span>Can {currentUser?.businessProfile?.name || currentUser?.name || 'our business'} call you?</span>
                        </div>
                        <div style={{ fontSize: '10px', color: '#8696a0', marginBottom: '6px' }}>
                          You can update your preference at any time in the business profile.
                        </div>
                        <div style={{ background: '#1f2c34', color: '#00a884', fontSize: '11.5px', fontWeight: 600, textAlign: 'center', padding: '5px', borderRadius: '4px', border: '1px solid rgba(0, 168, 132, 0.3)' }}>
                          Choose preference ⌄
                        </div>
                      </div>
                    )}
                    {templateButtons.length > 0 && templateSubCategory !== 'CALLING_PERMISSION_REQUEST' && (
                      <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {templateButtons.map((btn, idx) => (
                          <div
                            key={idx}
                            style={{
                              background: '#1f2c34',
                              color: '#00a884',
                              fontWeight: 600,
                              fontSize: '12.5px',
                              textAlign: 'center',
                              padding: '6px 8px',
                              borderRadius: '6px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              border: '1px solid rgba(255,255,255,0.05)'
                            }}
                          >
                            {btn.type === 'PHONE_NUMBER' && <span>📞</span>}
                            {(templateCategory === 'AUTHENTICATION' || btn.type === 'COPY_CODE')
                              ? <span>📋</span>
                              : (btn.type === 'URL' && <span>🔗</span>)}
                            <span>{btn.text || (btn.type === 'COPY_CODE' ? 'Copy Code' : 'Button')}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setIsReviewModalOpen(false)}>
                    Back
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isSavingTemplate}
                    onClick={handleSaveTemplate}
                  >
                    {isSavingTemplate ? 'Saving...' : (isAdminView ? 'Save Predefined Template' : 'Submit to Meta for Approval')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // Close sidebar drawer on tab switch
  const handleTabChange = (tab: typeof activeTab) => {
    if (tab === 'ads-responses' && currentUser?.featuresEnabled?.adsResponses !== true) {
      showToastMsg('Ads Responses feature is not enabled for your account. Please contact admin.', 'warning');
      return;
    }
    if (tab === 'groups' && currentUser?.featuresEnabled?.groups !== true) {
      showToastMsg('WhatsApp Groups feature is not enabled for your account.', 'warning');
      return;
    }
    if (tab === 'flows') {
      setFlowsViewMode('chatbot');
    }
    setActiveTab(tab);
    setIsMobileSidebarOpen(false);
  };

  return (
    <div className="app-container">
      {/* Toast Notification */}
      {renderToastElement()}

      {/* Mobile Top Header */}
      <header className="mobile-header">
        <div className="mobile-header-left">
          <button
            type="button"
            className="mobile-menu-trigger"
            onClick={() => setIsMobileSidebarOpen(true)}
            title="Open Menu"
          >
            <Menu size={24} />
          </button>
          <span className="logo-text" style={{ fontSize: '18px' }}>Intency CRM</span>
        </div>
        <div className="mobile-header-right">
          <button
            onClick={() => setIsNotificationOpen(true)}
            className="logout-btn"
            title="Notifications"
            style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px' }}
          >
            <Bell size={20} />
            {notifications.filter(n => !n.read).length > 0 && (
              <span style={{
                position: 'absolute',
                top: '-2px',
                right: '-2px',
                background: '#ef4444',
                color: 'white',
                borderRadius: '50%',
                width: '14px',
                height: '14px',
                fontSize: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 'bold',
                boxShadow: '0 0 4px rgba(239, 68, 68, 0.8)'
              }}>
                {notifications.filter(n => !n.read).length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Sidebar Overlay (Mobile Drawer backdrop) */}
      {isMobileSidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside className={`sidebar ${isMobileSidebarOpen ? 'open' : ''} ${isSidebarCollapsed ? 'collapsed' : ''}`}>
        {/* Mobile Sidebar Close Button */}
        <button
          type="button"
          className="mobile-sidebar-close"
          onClick={() => setIsMobileSidebarOpen(false)}
          title="Close Menu"
        >
          <X size={18} />
        </button>
        <div className="sidebar-top">
          <div className="sidebar-logo" onClick={toggleSidebar} style={{ cursor: 'pointer' }} title={isSidebarCollapsed ? "Expand Menu" : "Collapse Menu"}>
            <div className="logo-icon">W</div>
            <span className="logo-text">Intency CRM</span>
          </div>

          <nav className="sidebar-menu">
            <div
              className={`menu-item ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => handleTabChange('dashboard')}
              style={{ justifyContent: isSidebarCollapsed ? 'center' : 'space-between' }}
              title={isSidebarCollapsed ? "Dashboard" : ""}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <LayoutDashboard />
                <span>Dashboard</span>
              </div>
            </div>

            {currentUser?.permissions?.inbox !== false && (
              <div
                className={`menu-item ${activeTab === 'inbox' ? 'active' : ''}`}
                onClick={() => handleTabChange('inbox')}
                style={{ justifyContent: isSidebarCollapsed ? 'center' : 'space-between' }}
                title={isSidebarCollapsed ? "Inbox Chat" : ""}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative' }}>
                  <MessageSquare />
                  {(() => {
                    const totalUnreadCount = activeChats.reduce((sum, chat) => sum + (chat.unreadCount || 0), 0);
                    return totalUnreadCount > 0 ? (
                      <span className="sidebar-collapsed-badge" style={{
                        position: 'absolute',
                        top: '-6px',
                        right: '-6px',
                        background: '#ef4444',
                        color: 'white',
                        borderRadius: '50%',
                        minWidth: '14px',
                        height: '14px',
                        fontSize: '9px',
                        fontWeight: 'bold',
                        display: 'none',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 0 4px rgba(239, 68, 68, 0.8)'
                      }}>
                        {totalUnreadCount}
                      </span>
                    ) : null;
                  })()}
                  <span>Inbox Chat</span>
                </div>
                {!isSidebarCollapsed && (() => {
                  const totalUnreadCount = activeChats.reduce((sum, chat) => sum + (chat.unreadCount || 0), 0);
                  return totalUnreadCount > 0 ? (
                    <span style={{
                      background: '#ef4444',
                      color: 'white',
                      borderRadius: '9999px',
                      padding: '2px 8px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      boxShadow: '0 0 8px rgba(239, 68, 68, 0.6)'
                    }}>
                      {totalUnreadCount}
                    </span>
                  ) : null;
                })()}
              </div>
            )}
            {currentUser?.featuresEnabled?.adsResponses === true && (
              <div
                className={`menu-item ${activeTab === 'ads-responses' ? 'active' : ''}`}
                onClick={() => handleTabChange('ads-responses')}
                style={{ justifyContent: isSidebarCollapsed ? 'center' : 'space-between' }}
                title={isSidebarCollapsed ? "Ads Responses" : ""}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Megaphone size={20} color="#10b981" />
                  <span>Ads Responses</span>
                </div>
              </div>
            )}

            {currentUser?.featuresEnabled?.groups === true && (
              <div
                className={`menu-item ${activeTab === 'groups' ? 'active' : ''}`}
                onClick={() => handleTabChange('groups')}
                title={isSidebarCollapsed ? "WhatsApp Groups" : ""}
              >
                <Users size={20} color="#25D366" />
                <span>Groups</span>
              </div>
            )}
            {currentUser?.featuresEnabled?.teamManagement === true && (
              <div
                className={`menu-item ${activeTab === 'team-chats' ? 'active' : ''}`}
                onClick={() => handleTabChange('team-chats')}
                title={isSidebarCollapsed ? "Team Chats" : ""}
              >
                <Users size={20} color="var(--accent-primary, #a855f7)" />
                <span>Team Chats</span>
              </div>
            )}
            {currentUser?.permissions?.contacts !== false && (
              <div
                className={`menu-item ${activeTab === 'contacts' ? 'active' : ''}`}
                onClick={() => handleTabChange('contacts')}
                title={isSidebarCollapsed ? "Contacts" : ""}
              >
                <Users />
                <span>Contacts</span>
              </div>
            )}
            {currentUser?.featuresEnabled?.templates !== false && currentUser?.permissions?.templates !== false && (
              <div
                className={`menu-item ${activeTab === 'templates' ? 'active' : ''}`}
                onClick={() => handleTabChange('templates')}
                title={isSidebarCollapsed ? "Templates" : ""}
              >
                <FileText />
                <span>Templates</span>
              </div>
            )}
            {currentUser?.featuresEnabled?.bulkSender === true && currentUser?.permissions?.campaigns !== false && (
              <div
                className={`menu-item ${activeTab === 'bulk' ? 'active' : ''}`}
                onClick={() => handleTabChange('bulk')}
                title={isSidebarCollapsed ? "Bulk Sender" : ""}
              >
                <Layers />
                <span>Bulk Sender</span>
              </div>
            )}
            {currentUser?.featuresEnabled?.email === true && currentUser?.permissions?.email !== false && (
              <div
                className={`menu-item ${activeTab === 'emails' ? 'active' : ''}`}
                onClick={() => handleTabChange('emails')}
                title={isSidebarCollapsed ? "Emails" : ""}
              >
                <Mail />
                <span>Emails</span>
              </div>
            )}

            {currentUser?.featuresEnabled?.catalog === true && (
              <div
                className={`menu-item ${activeTab === 'catalog' ? 'active' : ''}`}
                onClick={() => handleTabChange('catalog')}
                title={isSidebarCollapsed ? "WhatsApp Catalog" : ""}
              >
                <ShoppingBag size={20} />
                <span>Catalog</span>
              </div>
            )}
            {currentUser?.featuresEnabled?.automation === true && currentUser?.permissions?.automation !== false && (
              <div
                className={`menu-item ${activeTab === 'automation' ? 'active' : ''}`}
                onClick={() => handleTabChange('automation')}
                title={isSidebarCollapsed ? "Automation" : ""}
              >
                <Cpu />
                <span>Automation</span>
              </div>
            )}

            {currentUser?.featuresEnabled?.aiNode === true && (
              <div
                className={`menu-item ${activeTab === 'ai-node' ? 'active' : ''}`}
                onClick={() => handleTabChange('ai-node')}
                title={isSidebarCollapsed ? "AI / LLM Node" : ""}
              >
                <Sparkles size={20} />
                <span>AI / LLM Node</span>
              </div>
            )}

            {currentUser?.featuresEnabled?.flows === true && (
              <div
                className={`menu-item ${activeTab === 'flows' ? 'active' : ''}`}
                onClick={() => handleTabChange('flows')}
                title={isSidebarCollapsed ? "WhatsApp Flows" : ""}
              >
                <Compass size={20} />
                <span>WhatsApp Flows</span>
              </div>
            )}

            {token && currentUser && currentUser.role !== 'admin' && (
              <div
                className={`menu-item ${activeTab === 'business-profile' ? 'active' : ''}`}
                onClick={() => handleTabChange('business-profile')}
                title={isSidebarCollapsed ? "Business Profile" : ""}
              >
                <Building size={20} />
                <span>Business Profile</span>
              </div>
            )}

            {currentUser?.featuresEnabled?.teamManagement !== false && (
              <div
                className={`menu-item ${activeTab === 'team' ? 'active' : ''}`}
                onClick={() => handleTabChange('team')}
                title={isSidebarCollapsed ? (currentUser?.role === 'user' ? "Team Management" : "My Tasks") : ""}
              >
                <Users size={20} />
                <span>{currentUser?.role === 'user' ? "Team Management" : "My Tasks"}</span>
              </div>
            )}

            {currentUser?.permissions?.settings !== false && (
              <div
                className={`menu-item ${activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => handleTabChange('settings')}
                title={isSidebarCollapsed ? "Meta Settings" : ""}
              >
                <SettingsIcon />
                <span>Meta Settings</span>
              </div>
            )}
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="profile-card" onClick={handleOpenProfileModal} title="Edit Profile">
            <div className="avatar">
              {currentUser?.name
                ? currentUser.name.split(' ').map((n: any) => n[0]).join('').substring(0, 2).toUpperCase()
                : 'U'}
            </div>
            <div className="user-info">
              <h4>{currentUser?.name || 'User'}</h4>
              <p>{currentUser?.email || 'My Account'}</p>
            </div>
          </div>
          <div className="sidebar-footer-actions">
            <button
              onClick={() => setIsNotificationOpen(true)}
              className="logout-btn"
              title="Notifications"
              style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <Bell size={18} />
              {notifications.filter(n => !n.read).length > 0 && (
                <span style={{
                  position: 'absolute',
                  top: '-4px',
                  right: '-4px',
                  background: '#ef4444',
                  color: 'white',
                  borderRadius: '50%',
                  width: '16px',
                  height: '16px',
                  fontSize: '9px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 'bold',
                  boxShadow: '0 0 6px rgba(239, 68, 68, 0.8)'
                }}>
                  {notifications.filter(n => !n.read).length}
                </span>
              )}
            </button>
            <button onClick={handleLogout} className="logout-btn" title="Logout">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="main-content">

        {/* --- 0. DASHBOARD VIEW --- */}
        {activeTab === 'dashboard' && (
              <React.Suspense fallback={<div className="page-view" style={{ padding: '24px', color: '#9ca3af', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading Dashboard...</div>}>
                <DashboardPanel token={token} onNavigate={(tab) => handleTabChange(tab as any)} />
              </React.Suspense>
            )}

        {/* --- ADS RESPONSES VIEW --- */}
        {activeTab === 'ads-responses' && currentUser?.featuresEnabled?.adsResponses === true && (
          <React.Suspense fallback={<div className="page-view" style={{ padding: '24px', color: '#9ca3af', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading Ads Responses...</div>}>
            <AdsResponsesPage
              token={token}
              apiBase={API_BASE}
              socket={socketRef.current}
            />
          </React.Suspense>
        )}

        {/* --- 1. INBOX (CHAT) VIEW --- */}
        {activeTab === 'inbox' && (
          <div className={`page-view inbox-view ${selectedContact ? 'chat-selected' : ''}`}>
            <div className="inbox-sidebar">
              {showNewChatSearch ? (
                <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <button
                      onClick={() => {
                        setShowNewChatSearch(false);
                        setNewChatSearchQuery('');
                        setVerifiedNumberResult(null);
                      }}
                      style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      title="Back to Chats"
                    >
                      <ArrowLeft size={20} />
                    </button>
                    <h3 style={{ margin: 0, fontSize: '18px', color: 'black' }}>New chat</h3>
                  </div>

                  <div style={{ padding: '12px' }}>
                    <div className="search-bar" style={{ width: '100%' }}>
                      <Search size={18} color="#9ca3af" />
                      <input
                        type="text"
                        placeholder="Search name or number..."
                        value={newChatSearchQuery}
                        onChange={(e) => handleNewChatSearchChange(e.target.value)}
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="chat-list" style={{ flexGrow: 1, overflowY: 'auto' }}>
                    {newChatSearchResults.length > 0 && (
                      <div>
                        <div style={{ padding: '8px 16px', fontSize: '12px', color: '#9ca3af', fontWeight: '600', textTransform: 'uppercase' }}>
                          Contacts
                        </div>
                        {newChatSearchResults.map((contact, idx) => (
                          <div
                            key={`new_chat_contact_${contact._id || idx}`}
                            className="chat-item"
                            onClick={() => handleSelectSearchedContact(contact)}
                          >
                            <div className="contact-initials">
                              {renderAvatarContent(contact.name)}
                            </div>
                            <div className="chat-item-details" style={{ flexGrow: 1, minWidth: 0 }}>
                              <div className="chat-item-header">
                                <span className="chat-item-name">{contact.name}</span>
                              </div>
                              <span style={{ fontSize: '12px', color: '#9ca3af' }}>{contact.phone}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {newChatSearchQuery.replace(/\D/g, '').length >= 7 && newChatSearchResults.length === 0 && (
                      <div>
                        <div style={{ padding: '8px 16px', fontSize: '12px', color: '#9ca3af', fontWeight: '600', textTransform: 'uppercase' }}>
                          Not in your contacts
                        </div>

                        {isVerifyingNumber ? (
                          <div style={{ padding: '16px', textAlign: 'center', color: '#9ca3af', fontSize: '13px' }}>
                            Verifying number on WhatsApp...
                          </div>
                        ) : verifiedNumberResult ? (
                          <div
                            className="chat-item"
                            onClick={() => handleSelectSearchedContact(verifiedNumberResult)}
                          >
                            <div className="contact-initials">
                              {renderAvatarContent(verifiedNumberResult.name)}
                            </div>
                            <div className="chat-item-details" style={{ flexGrow: 1, minWidth: 0 }}>
                              <div className="chat-item-header">
                                <span className="chat-item-name">+{verifiedNumberResult.phone}</span>
                              </div>
                              <span style={{ fontSize: '12px', color: '#9ca3af' }}>+{verifiedNumberResult.phone}</span>
                            </div>
                          </div>
                        ) : (
                          ENFORCE_STRICT_VERIFICATION ? (
                            <div style={{ padding: '16px', textAlign: 'center', color: '#ef4444', fontSize: '13px' }}>
                              No contact found on WhatsApp matching this number.
                            </div>
                          ) : (
                            <div style={{ padding: '16px', textAlign: 'center', color: '#9ca3af', fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'center' }}>
                              <span>No verified contact found on WhatsApp.</span>
                              <button
                                onClick={() => {
                                  const rawNum = newChatSearchQuery.replace(/\D/g, '');
                                  let searchPhone = rawNum;
                                  if (!newChatSearchQuery.startsWith('+') && rawNum.length === 10) {
                                    if (/^[6-9]/.test(rawNum)) {
                                      searchPhone = '91' + rawNum;
                                    } else if (/^[2-5]/.test(rawNum)) {
                                      searchPhone = '1' + rawNum;
                                    }
                                  }
                                  handleSelectSearchedContact({
                                    _id: 'temp-' + searchPhone,
                                    name: `+${searchPhone}`,
                                    phone: searchPhone,
                                    isSaved: false,
                                    lastActivity: new Date().toISOString(),
                                    about: 'Hey there! I am using WhatsApp.'
                                  });
                                }}
                                style={{
                                  background: 'var(--accent-primary)',
                                  color: 'white',
                                  border: 'none',
                                  borderRadius: '6px',
                                  padding: '6px 12px',
                                  cursor: 'pointer',
                                  fontWeight: '600',
                                  fontSize: '12px'
                                }}
                              >
                                Start Chat with +{(() => {
                                  const rawNum = newChatSearchQuery.replace(/\D/g, '');
                                  if (!newChatSearchQuery.startsWith('+') && rawNum.length === 10) {
                                    if (/^[6-9]/.test(rawNum)) return '91' + rawNum;
                                    if (/^[2-5]/.test(rawNum)) return '1' + rawNum;
                                  }
                                  return rawNum;
                                })()} Anyway
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    )}

                    {newChatSearchResults.length === 0 && newChatSearchQuery.replace(/\D/g, '').length < 7 && (
                      <p style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '13px' }}>
                        {newChatSearchQuery ? 'No contacts found' : 'Type a name or phone number to search'}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className="inbox-sidebar-search" style={{ paddingBottom: '12px', borderBottom: '1px solid var(--border-color, rgba(0,0,0,0.08))' }}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <div className="search-bar" style={{ flexGrow: 1, position: 'relative' }}>
                        <Search size={18} color="#64748b" />
                        <input
                          type="text"
                          placeholder="Search chat or phone..."
                          value={chatSearchQuery}
                          onChange={(e) => setChatSearchQuery(e.target.value)}
                        />
                        {chatSearchQuery && (
                          <button
                            onClick={() => setChatSearchQuery('')}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: '2px 4px',
                              cursor: 'pointer',
                              color: '#9ca3af',
                              display: 'flex',
                              alignItems: 'center'
                            }}
                            title="Clear search"
                          >
                            <X size={14} />
                          </button>
                        )}
                        {isSearchingServerChats && (
                          <div style={{ width: '12px', height: '12px', borderRadius: '50%', border: '2px solid #10b981', borderTopColor: 'transparent', animation: 'spin 0.8s linear infinite', marginLeft: '4px' }} />
                        )}
                      </div>
                      <button
                        onClick={handleOpenNewChatSearch}
                        className="action-btn"
                        title="Start Chat with Unsaved Number"
                        style={{
                          background: 'var(--accent-primary, #1e4d3b)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '8px',
                          width: '36px',
                          height: '36px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          flexShrink: 0
                        }}
                      >
                        <UserPlus size={18} />
                      </button>
                    </div>

                    {/* Segment Filter for Conversation Tabs */}
                    <div style={{ display: 'flex', gap: '4px', marginTop: '12px', background: 'rgba(0,0,0,0.04)', padding: '3px', borderRadius: '8px', border: '1px solid rgba(0,0,0,0.06)' }}>
                      {(['all', 'unread', 'starred', 'needsAction'] as const).map((filter) => {
                        const label = filter === 'needsAction' ? 'Action' : filter.charAt(0).toUpperCase() + filter.slice(1);
                        const isActive = inboxFilter === filter;
                        return (
                          <button
                            key={filter}
                            onClick={() => setInboxFilter(filter)}
                            style={{
                              flex: 1,
                              background: isActive ? 'var(--accent-primary, #1e4d3b)' : 'transparent',
                              color: isActive ? '#ffffff' : '#475569',
                              border: 'none',
                              padding: '6px 2px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: isActive ? '700' : '500',
                              cursor: 'pointer',
                              transition: 'all 0.2s',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px'
                            }}
                          >
                            {filter === 'starred' && <Star size={10} fill={isActive ? '#ffffff' : 'none'} />}
                            {filter === 'needsAction' && <Flag size={10} fill={isActive ? '#ffffff' : 'none'} />}
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Filters Area: Temporarily hide filters and show Batch Actions Bar when isMultiSelectMode is active */}
                    {isMultiSelectMode ? (
                      <div
                        style={{
                          marginTop: '8px',
                          background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.04) 0%, rgba(30, 41, 59, 0.07) 100%)',
                          border: '1px solid rgba(16, 185, 129, 0.3)',
                          borderRadius: '10px',
                          padding: '8px 10px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          animation: 'fadeIn 0.2s ease-out'
                        }}
                      >
                        {/* Top Row: Select All Toggle + Count Badge + Exit Button */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          {(() => {
                            const allVisiblePhones = filteredChatContacts.map(c => c.phone).filter(Boolean);
                            const isAllSelected = allVisiblePhones.length > 0 && allVisiblePhones.every(p => selectedChatPhones.includes(p));
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isAllSelected) {
                                    setSelectedChatPhones([]);
                                  } else {
                                    setSelectedChatPhones(allVisiblePhones);
                                  }
                                }}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '7px',
                                  cursor: 'pointer',
                                  padding: 0,
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  color: '#0f172a'
                                }}
                              >
                                {isAllSelected ? (
                                  <CheckSquare size={16} color="var(--accent-primary, #10b981)" />
                                ) : (
                                  <Square size={16} color="#64748b" />
                                )}
                                <span>{isAllSelected ? 'Deselect All' : 'Select All Chats'}</span>
                                <span
                                  style={{
                                    fontSize: '11px',
                                    background: 'var(--accent-primary, #10b981)',
                                    color: '#ffffff',
                                    padding: '1px 6px',
                                    borderRadius: '10px',
                                    fontWeight: 700
                                  }}
                                >
                                  {selectedChatPhones.length}
                                </span>
                              </button>
                            );
                          })()}

                          <button
                            type="button"
                            onClick={() => {
                              setIsMultiSelectMode(false);
                              setSelectedChatPhones([]);
                            }}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: '#64748b',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '2px 6px',
                              borderRadius: '4px'
                            }}
                            title="Exit Multi-Select Mode"
                          >
                            <X size={14} /> Exit
                          </button>
                        </div>

                        {/* Bottom Row: 4 Bulk Action Buttons */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                          <button
                            type="button"
                            disabled={selectedChatPhones.length === 0 || isBulkOperating}
                            onClick={handleBulkStar}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px',
                              padding: '6px 2px',
                              fontSize: '11px',
                              fontWeight: 600,
                              background: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                              color: '#b45309',
                              cursor: selectedChatPhones.length === 0 || isBulkOperating ? 'not-allowed' : 'pointer',
                              opacity: selectedChatPhones.length === 0 ? 0.5 : 1,
                              boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                            }}
                            title="Star / Unstar Selected Chats"
                          >
                            <Star size={13} fill="#f59e0b" color="#f59e0b" /> Star
                          </button>

                          <button
                            type="button"
                            disabled={selectedChatPhones.length === 0 || isBulkOperating}
                            onClick={handleBulkNeedsAction}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px',
                              padding: '6px 2px',
                              fontSize: '11px',
                              fontWeight: 600,
                              background: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                              color: '#b91c1c',
                              cursor: selectedChatPhones.length === 0 || isBulkOperating ? 'not-allowed' : 'pointer',
                              opacity: selectedChatPhones.length === 0 ? 0.5 : 1,
                              boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                            }}
                            title="Mark Action Needed / Remove Flag"
                          >
                            <Flag size={13} fill="#ef4444" color="#ef4444" /> Action
                          </button>

                          <button
                            type="button"
                            disabled={selectedChatPhones.length === 0 || isBulkOperating}
                            onClick={handleBulkClearChats}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px',
                              padding: '6px 2px',
                              fontSize: '11px',
                              fontWeight: 600,
                              background: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                              color: '#d97706',
                              cursor: selectedChatPhones.length === 0 || isBulkOperating ? 'not-allowed' : 'pointer',
                              opacity: selectedChatPhones.length === 0 ? 0.5 : 1,
                              boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                            }}
                            title="Clear Chat History of Selected Chats"
                          >
                            <RotateCcw size={13} color="#d97706" /> Clear
                          </button>

                          <button
                            type="button"
                            disabled={selectedChatPhones.length === 0 || isBulkOperating}
                            onClick={handleBulkDeleteChats}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px',
                              padding: '6px 2px',
                              fontSize: '11px',
                              fontWeight: 600,
                              background: '#fef2f2',
                              border: '1px solid #fecaca',
                              borderRadius: '6px',
                              color: '#dc2626',
                              cursor: selectedChatPhones.length === 0 || isBulkOperating ? 'not-allowed' : 'pointer',
                              opacity: selectedChatPhones.length === 0 ? 0.5 : 1,
                              boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                            }}
                            title="Delete Selected Chats & Contacts"
                          >
                            <Trash2 size={13} color="#dc2626" /> Delete
                          </button>
                        </div>

                        {/* Inline progress notification when bulk action is running */}
                        {isBulkOperating && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              padding: '5px 8px',
                              background: 'rgba(16, 185, 129, 0.12)',
                              border: '1px solid rgba(16, 185, 129, 0.3)',
                              borderRadius: '6px',
                              fontSize: '11px',
                              color: '#059669',
                              fontWeight: 600,
                              animation: 'fadeIn 0.2s ease-out'
                            }}
                          >
                            <RefreshCw size={12} className="animate-spin" />
                            <span>Processing selected chats... please wait</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        {/* Tag Dropdown Filter */}
                        <div style={{ marginTop: '8px' }}>
                          <CustomDropdown
                            value={inboxTagFilter}
                            onChange={(e) => setInboxTagFilter(e.target.value)}
                            options={[
                              { value: '', label: 'Filter by Tag (All)' },
                              ...Array.from(new Set((Array.isArray(activeChats) ? activeChats : []).flatMap(c => c?.tags || []))).map(tag => ({
                                value: tag,
                                label: tag
                              }))
                            ]}
                            style={{
                              width: '100%',
                              background: '#ffffff',
                              border: '1px solid rgba(0,0,0,0.1)',
                              borderRadius: '6px',
                              color: '#1e293b',
                              padding: '6px 8px',
                              fontSize: '12px'
                            }}
                          />
                        </div>

                        {/* Agent Assignment Dropdown Filter */}
                        <div style={{ marginTop: '8px' }}>
                          <CustomDropdown
                            value={assignedAgentFilter}
                            onChange={(e) => setAssignedAgentFilter(e.target.value)}
                            options={
                              currentUser?.role === 'agent'
                                ? [
                                  { value: 'me', label: 'Assigned to Me' },
                                  { value: 'all', label: 'All Workspace Chats' },
                                  { value: 'unassigned', label: 'Unassigned Chats' }
                                ]
                                : [
                                  { value: 'all', label: 'All Chats (Assignee)' },
                                  { value: 'unassigned', label: 'Unassigned Chats' },
                                  ...teamMembers.map((agent: any) => ({
                                    value: agent._id,
                                    label: `Assigned to: ${agent.name}`
                                  }))
                                ]
                            }
                            style={{
                              width: '100%',
                              background: '#ffffff',
                              border: '1px solid rgba(0,0,0,0.1)',
                              borderRadius: '6px',
                              color: '#1e293b',
                              padding: '6px 8px',
                              fontSize: '12px'
                            }}
                          />
                        </div>

                        {/* Custom Field Filter & Grouping (Compact) */}
                        <CustomFieldFilterBar
                          isCompact={true}
                          availableKeys={allDiscoveredKeys}
                          selectedKey={chatCustomFieldKey}
                          onKeyChange={setChatCustomFieldKey}
                          value={chatCustomFieldValue}
                          onValueChange={setChatCustomFieldValue}
                          groupByKey={chatGroupByField}
                          onGroupByChange={setChatGroupByField}
                          onReset={() => {
                            setChatCustomFieldKey('');
                            setChatCustomFieldValue('');
                            setChatGroupByField('');
                          }}
                          totalMatches={filteredChatContacts.length}
                          tags={Array.from(new Set((Array.isArray(activeChats) ? activeChats : []).flatMap(c => c?.tags || [])))}
                          title="Custom Field Filter"
                        />
                      </>
                    )}
                  </div>

                  <Profiler id="Inbox_Chat_List" onRender={onReactRenderPerf}>
                    <div className="chat-list" onScroll={handleChatListScroll}>
                    {isLoadingChats && activeChats.length === 0 ? (
                      renderChatSkeletons()
                    ) : filteredChatContacts.length === 0 ? (
                      <p style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '13px' }}>
                        No contacts found
                      </p>
                    ) : (
                      <>
                        {(() => {
                          const renderChatCard = (contact: Contact, idx: number) => {
                            const isSelectedInMulti = isMultiSelectMode && selectedChatPhones.includes(contact.phone);
                            return (
                            <div
                              key={contact._id ? `${contact._id}_${idx}` : `contact_${contact.phone || idx}`}
                              className={`chat-item ${selectedContact?.phone === contact.phone ? 'active' : ''} ${isSelectedInMulti ? 'multi-selected' : ''}`}
                              style={isSelectedInMulti ? {
                                background: 'rgba(16, 185, 129, 0.08)',
                                borderLeft: '4px solid var(--accent-primary, #10b981)'
                              } : undefined}
                              onClick={() => {
                                if (isMultiSelectMode) {
                                  setSelectedChatPhones(prev =>
                                    prev.includes(contact.phone)
                                      ? prev.filter(p => p !== contact.phone)
                                      : [...prev, contact.phone]
                                  );
                                } else {
                                  handleSelectChat(contact);
                                }
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleSelectChat(contact);
                                setChatContextMenu({
                                  x: Math.min(e.clientX, window.innerWidth - 220),
                                  y: Math.min(e.clientY, window.innerHeight - 220),
                                  contact
                                });
                              }}
                              onDoubleClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleSelectChat(contact);
                                setChatContextMenu({
                                  x: Math.min(e.clientX, window.innerWidth - 220),
                                  y: Math.min(e.clientY, window.innerHeight - 220),
                                  contact
                                });
                              }}
                            >
                              {isMultiSelectMode && (
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    marginRight: '8px',
                                    flexShrink: 0
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedChatPhones(prev =>
                                      prev.includes(contact.phone)
                                        ? prev.filter(p => p !== contact.phone)
                                        : [...prev, contact.phone]
                                    );
                                  }}
                                >
                                  {selectedChatPhones.includes(contact.phone) ? (
                                    <CheckSquare size={18} color="var(--accent-primary, #10b981)" />
                                  ) : (
                                    <Square size={18} color="#9ca3af" />
                                  )}
                                </div>
                              )}
                              <div className="contact-initials">
                                {renderAvatarContent(contact.name || contact.phone || 'Customer')}
                              </div>
                            <div className="chat-item-details" style={{ flexGrow: 1, minWidth: 0 }}>
                              <div className="chat-item-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                                <span className="chat-item-name" style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: (contact.unreadCount ?? 0) > 0 ? '70%' : '100%' }}>
                                  {contact.name || contact.phone || 'Customer'}
                                  {contact._id && contact._id.startsWith('temp-') && (
                                    <span style={{ fontSize: '9px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', padding: '1px 5px', borderRadius: '4px', fontWeight: '700' }}>
                                      NEW CHAT
                                    </span>
                                  )}
                                  {contact.isStarred && <Star size={12} fill="#eab308" color="#eab308" style={{ flexShrink: 0 }} />}
                                  {contact.needsAction && <Flag size={12} fill="#ef4444" color="#ef4444" style={{ flexShrink: 0 }} />}
                                </span>
                                {contact.lastMessage && (
                                  <span className="chat-item-time" style={{ fontSize: '11px', color: '#9ca3af' }}>
                                    {formatLastMessageTime(contact.lastMessage.createdAt)}
                                  </span>
                                )}
                              </div>
                              {contact.tags && contact.tags.length > 0 && (
                                <div className="tags-list" style={{ marginTop: '2px', marginBottom: '2px' }}>
                                  {contact.tags.map(tag => (
                                    <span key={tag} className="badge badge-tag" style={{ fontSize: '9px', padding: '1px 4px', textTransform: 'none' }}>
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {/* Only show custom attributes when a custom field filter or grouping is active */}
                              {(chatCustomFieldKey || chatCustomFieldValue || chatGroupByField) && contact.customAttributes && (() => {
                                const attrs = contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes;
                                const activeKey = chatCustomFieldKey || (chatGroupByField !== '__tags__' ? chatGroupByField : '');
                                const entriesToShow = activeKey
                                  ? Object.entries(attrs).filter(([k]) => k.toLowerCase() === activeKey.toLowerCase())
                                  : Object.entries(attrs);

                                if (entriesToShow.length === 0) return null;

                                return (
                                  <div className="custom-attrs-list" style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: '2px', marginBottom: '2px' }}>
                                    {entriesToShow.map(([k, v]) => {
                                      if (!v) return null;
                                      return (
                                        <span
                                          key={k}
                                          style={{
                                            fontSize: '9px',
                                            padding: '1px 5px',
                                            borderRadius: '4px',
                                            background: 'rgba(37, 211, 102, 0.15)',
                                            color: '#15803d',
                                            border: '1px solid rgba(37, 211, 102, 0.35)',
                                            fontWeight: 600
                                          }}
                                        >
                                          {k}: {String(v)}
                                        </span>
                                      );
                                    })}
                                  </div>
                                );
                              })()}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                                <span className="chat-item-last-msg" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexGrow: 1, marginRight: '8px' }}>
                                  {contact.lastMessage ? (
                                    <>
                                      {contact.lastMessage.direction === 'OUTGOING' && !['CALL_LOG', 'CALL', 'CALL_PERMISSION_REQUEST', 'CALL_PERMISSION_REPLY'].includes(contact.lastMessage.type || '') ? (() => {
                                        const cleanContactPhone = (contact.phone || '').replace(/\D/g, '');
                                        const cleanSelectedPhone = (selectedContactRef.current?.phone || '').replace(/\D/g, '');
                                        let currentStatus = contact.lastMessage.status;
                                        if (cleanContactPhone && cleanSelectedPhone && cleanContactPhone === cleanSelectedPhone && messages && messages.length > 0) {
                                          const lastMemMsg = messages[messages.length - 1];
                                          if (lastMemMsg && lastMemMsg.direction === 'OUTGOING' && lastMemMsg.status) {
                                            currentStatus = lastMemMsg.status;
                                          }
                                        }
                                        const statusUpper = String(currentStatus || '').toUpperCase();
                                        return (
                                          <span style={{ color: 'var(--accent-secondary)', display: 'inline-flex', alignItems: 'center', gap: '2px', marginRight: '4px' }}>
                                            {statusUpper === 'SENT' && <Check size={11} />}
                                            {(statusUpper === 'DELIVERED' || statusUpper === 'READ') && (
                                              <CheckCheck size={11} style={{ color: statusUpper === 'READ' ? '#06b6d4' : 'inherit' }} />
                                            )}
                                            {(statusUpper === 'PENDING' || !statusUpper) && (
                                              <Clock size={11} style={{ opacity: 0.6 }} />
                                            )}
                                            {statusUpper === 'FAILED' && (
                                              <AlertTriangle size={11} color="#ef4444" />
                                            )}
                                            <span>You: </span>
                                          </span>
                                        );
                                      })() : null}
                                      {contact.lastMessage.type === 'CALL_LOG' || contact.lastMessage.type === 'CALL' || contact.lastMessage.content === 'Interactive response' || (typeof contact.lastMessage.content === 'string' && contact.lastMessage.content.includes('"type":"call_log"')) ? (() => {
                                        let callData: any = null;
                                        if (contact.lastMessage.content && contact.lastMessage.content !== 'Interactive response') {
                                          try {
                                            callData = JSON.parse(contact.lastMessage.content);
                                          } catch (e) { }
                                        }
                                        const isOut = contact.lastMessage.direction === 'OUTGOING' || callData?.direction === 'OUTGOING';
                                        const status = callData?.status || 'Voice Call';
                                        const dur = callData?.durationSeconds ? ` (${callData.durationSeconds}s)` : '';
                                        const isMissed = ['MISSED', 'REJECTED', 'FAILED'].includes(String(status).toUpperCase());
                                        const iconColor = isMissed ? '#ef4444' : (isOut ? '#3b82f6' : '#10b981');
                                        return (
                                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: iconColor, fontWeight: 600 }}>
                                            {isOut ? <PhoneOutgoing size={12} /> : <PhoneIncoming size={12} />}
                                            <span>{isOut ? 'Outgoing Call' : 'Incoming Call'} ({status}){dur}</span>
                                          </span>
                                        );
                                      })() : contact.lastMessage.type === 'CALL_PERMISSION_REQUEST' ? (() => {
                                        return (
                                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#0284c7', fontWeight: 600 }}>
                                            <Phone size={12} />
                                            <span>Call Permission Request</span>
                                          </span>
                                        );
                                      })() : contact.lastMessage.type === 'CALL_PERMISSION_REPLY' ? (() => {
                                        const isAccepted = contact.lastMessage.content?.toLowerCase().includes('accept') || contact.lastMessage.content?.toLowerCase().includes('granted');
                                        return (
                                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: isAccepted ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                                            <CheckCircle size={12} />
                                            <span>{isAccepted ? 'Call Permission Accepted' : 'Call Permission Declined'}</span>
                                          </span>
                                        );
                                      })() : contact.lastMessage.type === 'CONTACT' ? (() => {
                                        try {
                                          const parsed = JSON.parse(contact.lastMessage.content);
                                          const name = parsed?.[0]?.name?.formatted_name || parsed?.[0]?.name?.first_name || 'Contact';
                                          return (
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                              <span style={{ fontSize: '12px' }}>👤</span>
                                              <span>{name}</span>
                                            </span>
                                          );
                                        } catch (err) {
                                          return <span>👤 Contact</span>;
                                        }
                                      })() : contact.lastMessage.type === 'LOCATION' ? (() => {
                                        try {
                                          const parsed = JSON.parse(contact.lastMessage.content);
                                          return (
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                              <span style={{ fontSize: '12px' }}>📍</span>
                                              <span>{parsed.name || 'Location'}</span>
                                            </span>
                                          );
                                        } catch (err) {
                                          return <span>📍 Location</span>;
                                        }
                                      })() : contact.lastMessage.type === 'PRODUCT' || contact.lastMessage.type === 'PRODUCT_LIST' || contact.lastMessage.type === 'CATALOG' || contact.lastMessage.type === 'PRODUCT_CAROUSEL' || (typeof contact.lastMessage.content === 'string' && (contact.lastMessage.content.includes('"catalogId"') || contact.lastMessage.content.includes('catalog_id') || contact.lastMessage.content.includes('thumbnailRetailerId') || contact.lastMessage.content.trim().startsWith('{"catalogId"'))) ? (
                                        <span>catalog view</span>
                                      ) : contact.lastMessage.content}
                                    </>
                                  ) : (
                                    contact._id?.startsWith('temp-') ? (
                                      <span style={{ color: '#10b981', fontWeight: 500 }}>Start new chat with +{contact.phone}</span>
                                    ) : (
                                      <span style={{ color: '#9ca3af', fontStyle: 'italic' }}>{contact.phone} • Click to open chat</span>
                                    )
                                  )}
                                </span>
                                {(contact.unreadCount ?? 0) > 0 && (
                                  <span className="badge-unread-count" style={{
                                    background: '#10b981',
                                    color: '#fff',
                                    borderRadius: '50%',
                                    minWidth: '18px',
                                    height: '18px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '10px',
                                    fontWeight: 'bold',
                                    flexShrink: 0,
                                    boxShadow: '0 0 6px rgba(16, 185, 129, 0.6)'
                                  }}>
                                    {contact.unreadCount}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      };

                          if (groupedChatContacts) {
                            return Object.entries(groupedChatContacts).map(([groupName, groupContacts]) => {
                              const isCollapsed = collapsedChatGroups[groupName];
                              return (
                                <div key={groupName} className="chat-group-section" style={{ marginBottom: '2px' }}>
                                  <div
                                    onClick={() => setCollapsedChatGroups(prev => ({ ...prev, [groupName]: !prev[groupName] }))}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      padding: '6px 12px',
                                      background: 'rgba(255, 255, 255, 0.05)',
                                      borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                                      cursor: 'pointer',
                                      userSelect: 'none'
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      {isCollapsed ? <ChevronRight size={13} color="#9ca3af" /> : <ChevronDown size={13} color="#9ca3af" />}
                                      <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--accent-primary, #06b6d4)' }}>
                                        {chatGroupByField === '__tags__' ? 'Tag: ' : `${chatGroupByField}: `}
                                        {groupName}
                                      </span>
                                    </div>
                                    <span style={{ fontSize: '10px', background: 'rgba(255, 255, 255, 0.1)', color: '#9ca3af', padding: '1px 6px', borderRadius: '10px', fontWeight: 600 }}>
                                      {groupContacts.length}
                                    </span>
                                  </div>
                                  {!isCollapsed && groupContacts.map((contact, idx) => renderChatCard(contact, idx))}
                                </div>
                              );
                            });
                          }

                          return filteredChatContacts.map((contact, idx) => renderChatCard(contact, idx));
                        })()}
                    {isLoadingMoreChats && (
                          <div style={{ padding: '12px', textAlign: 'center', color: '#9ca3af', fontSize: '12px', animation: 'pulse-chats-loader 1.5s infinite ease-in-out' }}>
                            Loading more chats...
                          </div>
                        )}
                      </>
                    )}
                    </div>
                  </Profiler>
                </>
              )}
            </div>

            <div className="chat-window">
              {selectedContact ? (
                <>
                  {/* Chat Header */}
                  <div className="chat-header" style={{ cursor: 'pointer' }} onClick={() => setShowContactInfoPanel(!showContactInfoPanel)}>
                    <div className="chat-header-info">
                      <button
                        type="button"
                        className="mobile-back-btn"
                        onClick={(e) => {
                          e.stopPropagation(); // Avoid triggering header click (contact details panel toggle)
                          setSelectedContact(null);
                        }}
                        title="Back to Chats"
                      >
                        <ArrowLeft size={20} />
                      </button>
                      <div className="contact-initials">
                        {renderAvatarContent(selectedContact.name || selectedContact.phone)}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {selectedContact.name || selectedContact.phone}
                            {selectedContact.isStarred && <Star size={14} fill="#eab308" color="#eab308" style={{ flexShrink: 0 }} />}
                            {selectedContact.needsAction && <Flag size={14} fill="#ef4444" color="#ef4444" style={{ flexShrink: 0 }} />}
                          </h3>
                          {selectedContact.tags && selectedContact.tags.length > 0 && (
                            <div className="tags-list" style={{ display: 'inline-flex', gap: '4px' }}>
                              {selectedContact.tags.map(tag => (
                                <span key={tag} className="badge badge-tag" style={{ fontSize: '10px', padding: '2px 6px', textTransform: 'none' }}>
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <p style={{ fontSize: '12px', color: '#9ca3af', margin: '2px 0 0 0' }}>{selectedContact.phone}</p>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {msgSearchOpen && (
                        <div
                          className="chat-message-search-bar"
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            background: '#ffffff',
                            borderRadius: '6px',
                            padding: '4px 8px',
                            border: '1px solid rgba(0,0,0,0.12)',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.06)'
                          }}
                        >
                          <input
                            type="text"
                            placeholder="Search in chat..."
                            value={msgSearchQuery}
                            onChange={(e) => handleMsgSearchChange(e.target.value)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--text-main, #1e293b)',
                              outline: 'none',
                              fontSize: '13px',
                              width: '160px'
                            }}
                            autoFocus
                          />
                          {msgSearchResults.length > 0 && (
                            <span style={{ fontSize: '11px', color: '#9ca3af', padding: '0 4px', userSelect: 'none' }}>
                              {msgSearchIndex + 1}/{msgSearchResults.length}
                            </span>
                          )}
                          <button
                            title="Previous match"
                            onClick={() => handleNavigateSearch('UP')}
                            style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', display: 'flex', padding: '2px' }}
                          >
                            <ChevronUp size={16} />
                          </button>
                          <button
                            title="Next match"
                            onClick={() => handleNavigateSearch('DOWN')}
                            style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', display: 'flex', padding: '2px' }}
                          >
                            <ChevronDown size={16} />
                          </button>
                          <button
                            title="Close search"
                            onClick={() => {
                              setMsgSearchOpen(false);
                              setMsgSearchQuery('');
                              setMsgSearchResults([]);
                              setMsgSearchIndex(-1);
                            }}
                            style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', display: 'flex', padding: '2px' }}
                          >
                            <X size={16} />
                          </button>
                        </div>
                      )}

                      <button
                        className={`action-btn ${msgSearchOpen ? 'active' : ''}`}
                        title="Search Chat"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (msgSearchOpen) {
                            setMsgSearchOpen(false);
                            setMsgSearchQuery('');
                            setMsgSearchResults([]);
                            setMsgSearchIndex(-1);
                          } else {
                            setMsgSearchOpen(true);
                          }
                        }}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Search size={20} />
                      </button>

                      {/* WhatsApp Calling Permission Pill / Status Button */}
                      {(() => {
                        const permStatus = selectedContact?.callPermission?.status || 'NOT_REQUESTED';
                        const isGranted = permStatus === 'GRANTED';
                        const isPending = permStatus === 'REQUEST_SENT';
                        const isDeclined = permStatus === 'DECLINED';
                        const isFailed = permStatus === 'FAILED';

                        let badgeColor = '#0284c7';
                        let badgeBg = 'rgba(2, 132, 199, 0.1)';
                        let badgeBorder = 'rgba(2, 132, 199, 0.25)';
                        let badgeLabel = 'Request Call';

                        if (isGranted) {
                          badgeColor = '#059669';
                          badgeBg = 'rgba(16, 185, 129, 0.12)';
                          badgeBorder = 'rgba(16, 185, 129, 0.35)';
                          badgeLabel = 'Call: Granted';
                        } else if (isPending) {
                          badgeColor = '#2563eb';
                          badgeBg = 'rgba(59, 130, 246, 0.12)';
                          badgeBorder = 'rgba(59, 130, 246, 0.35)';
                          badgeLabel = 'Call: Pending';
                        } else if (isDeclined) {
                          badgeColor = '#dc2626';
                          badgeBg = 'rgba(239, 68, 68, 0.12)';
                          badgeBorder = 'rgba(239, 68, 68, 0.35)';
                          badgeLabel = 'Call: Declined';
                        } else if (isFailed) {
                          badgeColor = '#d97706';
                          badgeBg = 'rgba(245, 158, 11, 0.12)';
                          badgeBorder = 'rgba(245, 158, 11, 0.35)';
                          badgeLabel = 'Call: Failed';
                        }

                        return (
                          // <button
                          //   type="button"
                          //   onClick={(e) => {
                          //     e.stopPropagation();
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenCallPermissionModal();
                            }}
                            style={{
                              alignItems: 'center',
                              gap: '5px',
                              padding: '4px 10px',
                              borderRadius: '16px',
                              fontSize: '11px',
                              fontWeight: 600,
                              color: badgeColor,
                              background: badgeBg,
                              border: `1px solid ${badgeBorder}`,
                              cursor: 'pointer',
                              transition: 'all 0.2s',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            <span style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              backgroundColor: badgeColor,
                              boxShadow: isPending ? `0 0 0 2px ${badgeColor}40` : 'none'
                            }} />
                            {badgeLabel}
                          </button>
                        );
                      })()}

                      <button
                        className="action-btn"
                        title={
                          selectedContact?.callPermission?.status === 'GRANTED'
                            ? "Initiate Outbound WhatsApp Call (Permission Granted)"
                            : `Initiate WhatsApp Call (Permission Required - Currently ${selectedContact?.callPermission?.status || 'NOT REQUESTED'})`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          if (selectedContact?.phone) {
                            handleInitiateWhatsAppCall(selectedContact.phone);
                          } else {
                            showToastMsg('No valid contact phone number available', 'error');
                          }
                        }}
                        style={{
                          border: 'none',
                          background: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: selectedContact?.callPermission?.status === 'GRANTED' ? '#10b981' : '#94a3b8'
                        }}
                      >
                        <Phone size={20} />
                      </button>

                      <button
                        className={`action-btn ${showContactInfoPanel ? 'active' : ''}`}
                        title="Toggle Contact Details"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowContactInfoPanel(!showContactInfoPanel);
                        }}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Info size={20} />
                      </button>
                    </div>
                  </div>

                  {/* Message Stream */}
                  <Profiler id="Inbox_Message_Stream" onRender={onReactRenderPerf}>
                    <div className="chat-messages" ref={chatMessagesRef} onScroll={handleChatScroll}>
                    {messages.length === 0 ? (
                      isLoadingMessages ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '16px', width: '100%' }}>
                          {[1, 2, 3, 4].map((i) => (
                            <div
                              key={i}
                              style={{
                                alignSelf: i % 2 === 0 ? 'flex-end' : 'flex-start',
                                width: i % 2 === 0 ? '52%' : '60%',
                                height: '44px',
                                borderRadius: '12px',
                                background: 'rgba(148, 163, 184, 0.16)',
                                animation: 'pulse-chats-loader 1.5s infinite ease-in-out'
                              }}
                            />
                          ))}
                        </div>
                      ) : (
                        <div style={{ margin: 'auto', textAlign: 'center', color: '#9ca3af' }}>
                          <p>No messages yet. Send a message to start the conversation!</p>
                        </div>
                      )
                    ) : (() => {
                      let lastDateLabel = '';
                      const seenMsgIds = new Set<string>();
                      const realMsgFileNames = new Set<string>();
                      for (const m of messages) {
                        if (!m._id.startsWith('temp-upload-') && m.fileName) {
                          realMsgFileNames.add(m.fileName);
                        }
                      }

                      const safeDisplayMessages = messages.filter((msg) => {
                        if (msg._id && seenMsgIds.has(msg._id)) return false;
                        if (msg._id) seenMsgIds.add(msg._id);
                        if (msg._id.startsWith('temp-upload-') && msg.fileName && realMsgFileNames.has(msg.fileName)) {
                          return false;
                        }
                        return true;
                      });

                      return safeDisplayMessages.map((msg) => {
                        const isSearchMatch = msgSearchOpen && msgSearchResults[msgSearchIndex]?._id === msg._id;
                        const msgDateLabel = getMessageDateLabel(msg.createdAt);
                        const showDateDivider = msgDateLabel !== lastDateLabel;
                        if (showDateDivider) {
                          lastDateLabel = msgDateLabel;
                        }

                        // Check if we should render the unread divider before this message
                        const showUnreadDivider = firstUnreadMessageId && msg._id === firstUnreadMessageId;

                        return (
                          <React.Fragment key={msg._id}>
                            {showUnreadDivider && activeChatUnreadCount > 0 && (
                              <div className="unread-messages-divider" style={{
                                display: 'flex',
                                alignItems: 'center',
                                margin: '16px 0',
                                width: '100%',
                                position: 'relative'
                              }}>
                                <div style={{ flexGrow: 1, height: '1px', backgroundColor: 'rgba(239, 68, 68, 0.3)' }}></div>
                                <span style={{
                                  background: '#1f1a1a',
                                  color: '#ef4444',
                                  padding: '4px 12px',
                                  borderRadius: '16px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  margin: '0 16px',
                                  border: '1px solid rgba(239, 68, 68, 0.4)',
                                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.4)',
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.5px'
                                }}>
                                  {activeChatUnreadCount} unread message{activeChatUnreadCount > 1 ? 's' : ''}
                                </span>
                                <div style={{ flexGrow: 1, height: '1px', backgroundColor: 'rgba(239, 68, 68, 0.3)' }}></div>
                              </div>
                            )}
                            {showDateDivider && (
                              <div className="chat-date-divider" style={{
                                display: 'flex',
                                justifyContent: 'center',
                                margin: '8px 0 16px 0',
                                width: '100%'
                              }}>
                                <span style={{
                                  background: '#ffffff',
                                  color: '#1e293b',
                                  padding: '4px 14px',
                                  borderRadius: '16px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  border: '1px solid rgba(0, 0, 0, 0.08)',
                                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)'
                                }}>
                                  {msgDateLabel}
                                </span>
                              </div>
                            )}
                            <div
                              id={`msg-${msg._id}`}
                              className={`message-bubble-wrapper ${(msg.direction ?? 'incoming').toLowerCase()}`}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: msg.direction === 'OUTGOING' ? 'flex-end' : 'flex-start', maxWidth: '65%' }}>
                                <div
                                  className="message-bubble"
                                  style={{
                                    maxWidth: '100%',
                                    boxShadow: isSearchMatch ? '0 0 0 2.5px #3b82f6, 0 0 16px rgba(59, 130, 246, 0.6)' : undefined,
                                    border: isSearchMatch ? '1px solid #3b82f6' : undefined,
                                    transition: 'all 0.3s ease'
                                  }}
                                >
                                  {msg.type === 'DOCUMENT' && msg.fileUrl ? (() => {
                                    const isExcelFile = msg.fileName && (msg.fileName.toLowerCase().endsWith('.xls') || msg.fileName.toLowerCase().endsWith('.xlsx'));
                                    return (
                                      <div className="document-message-content">
                                        <div className="document-info-row">
                                          <div className="document-icon-wrapper" style={{ background: isExcelFile ? 'rgba(16, 185, 129, 0.1)' : undefined }}>
                                            {isExcelFile ? (
                                              <FileSpreadsheet size={28} className="document-icon" style={{ color: '#10b981' }} />
                                            ) : (
                                              <FileText size={28} className="document-icon" />
                                            )}
                                          </div>
                                          <div className="document-details">
                                            <span className="document-name" title={msg.fileName}>
                                              {msg.fileName || (isExcelFile ? 'Excel Document' : 'Document')}
                                            </span>
                                            {msg.isUploading ? (
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                                                <CircularUploadProgress
                                                  progress={msg.uploadProgress ?? 0}
                                                  size={28}
                                                  strokeWidth={3}
                                                  showPercentage={true}
                                                  variant="compact"
                                                  onCancel={() => handleCancelUpload(msg._id)}
                                                />
                                                <span style={{ fontSize: '11.5px', color: '#10b981', fontWeight: 600 }}>
                                                  {msg.uploadStatus || 'Uploading...'}
                                                </span>
                                              </div>
                                            ) : isExcelFile ? (
                                              <button
                                                type="button"
                                                className="document-download-link"
                                                style={{
                                                  display: 'inline-flex',
                                                  alignItems: 'center',
                                                  marginTop: '4px',
                                                  padding: '2px 8px',
                                                  borderRadius: '4px',
                                                  background: 'rgba(16, 185, 129, 0.15)',
                                                  border: '1px solid rgba(16, 185, 129, 0.3)',
                                                  color: '#34d399',
                                                  fontWeight: 600,
                                                  fontSize: '11px',
                                                  cursor: 'pointer'
                                                }}
                                                onClick={() => handleDirectDownloadPdf(resolveFileUrl(msg.fileUrl), msg.fileName || 'Document.xlsx')}
                                              >
                                                Download Excel
                                              </button>
                                            ) : (msg.fileName?.toLowerCase().endsWith('.pdf') || msg.fileUrl?.toLowerCase().includes('.pdf')) ? (
                                              <button
                                                type="button"
                                                className="document-download-link"
                                                style={{
                                                  display: 'inline-flex',
                                                  alignItems: 'center',
                                                  marginTop: '4px',
                                                  padding: '3px 10px',
                                                  borderRadius: '4px',
                                                  background: 'rgba(230, 178, 189, 0.15)',
                                                  border: '1px solid rgba(159, 22, 52, 0.9)',
                                                  color: '#e05868ff',
                                                  fontWeight: 600,
                                                  fontSize: '11px',
                                                  cursor: 'pointer',
                                                  textAlign: 'left'
                                                }}
                                                onClick={() => setPdfPreviewModal({
                                                  isOpen: true,
                                                  url: resolveFileUrl(msg.fileUrl),
                                                  fileName: msg.fileName || 'Document.pdf',
                                                  contactName: selectedContact?.name || '',
                                                  sentAt: new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                                })}
                                              >
                                                View PDF
                                              </button>
                                            ) : (
                                              <a
                                                href={resolveFileUrl(msg.fileUrl)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="document-download-link"
                                                style={{
                                                  display: 'inline-flex',
                                                  alignItems: 'center',
                                                  marginTop: '4px',
                                                  padding: '2px 8px',
                                                  borderRadius: '4px',
                                                  background: 'rgba(255, 255, 255, 0.15)',
                                                  border: '1px solid rgba(255, 255, 255, 0.3)',
                                                  color: '#ffffff',
                                                  fontWeight: 600,
                                                  fontSize: '11px',
                                                  textDecoration: 'none'
                                                }}
                                              >
                                                Download Document
                                              </a>
                                            )}
                                          </div>
                                        </div>
                                        {msg.content && msg.content !== msg.fileName && (
                                          <p className="document-caption">{renderFormattedText(msg.content)}</p>
                                        )}
                                      </div>
                                    );
                                  })() : msg.type === 'IMAGE' && msg.fileUrl ? (
                                    <div className="image-message-content" style={{ position: 'relative', overflow: 'hidden', borderRadius: '8px' }}>
                                      <img
                                        src={resolveFileUrl(msg.fileUrl)}
                                        alt={msg.fileName || 'Image'}
                                        style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px', marginTop: '4px', cursor: msg.isUploading ? 'default' : 'pointer', display: 'block' }}
                                        onClick={() => {
                                          if (msg.isUploading) return;
                                          setImagePreviewModal({
                                            isOpen: true,
                                            url: resolveFileUrl(msg.fileUrl),
                                            fileName: msg.fileName || 'image.png',
                                            contactName: selectedContact?.name || '',
                                            sentAt: new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                          });
                                        }}
                                      />
                                      {msg.isUploading && (
                                        <div className="media-upload-overlay">
                                          <CircularUploadProgress
                                            progress={msg.uploadProgress ?? 0}
                                            size={56}
                                            strokeWidth={4.5}
                                            showPercentage={true}
                                            statusText={msg.uploadStatus}
                                            variant="overlay"
                                            onCancel={() => handleCancelUpload(msg._id)}
                                          />
                                        </div>
                                      )}
                                      {msg.content && msg.content !== msg.fileName && (
                                        <p style={{ marginTop: '8px', fontSize: '14px', lineHeight: 1.4 }}>{renderFormattedText(msg.content)}</p>
                                      )}
                                    </div>
                                  ) : msg.type === 'VIDEO' && msg.fileUrl ? (
                                    <div className="video-message-content" style={{ position: 'relative', overflow: 'hidden', borderRadius: '8px' }}>
                                      <video
                                        src={resolveFileUrl(msg.fileUrl)}
                                        controls={!msg.isUploading}
                                        style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px', marginTop: '4px', display: 'block' }}
                                      />
                                      {msg.isUploading && (
                                        <div className="media-upload-overlay">
                                          <CircularUploadProgress
                                            progress={msg.uploadProgress ?? 0}
                                            size={56}
                                            strokeWidth={4.5}
                                            showPercentage={true}
                                            statusText={msg.uploadStatus}
                                            variant="overlay"
                                            onCancel={() => handleCancelUpload(msg._id)}
                                          />
                                        </div>
                                      )}
                                      {msg.content && msg.content !== msg.fileName && (
                                        <p style={{ marginTop: '8px', fontSize: '14px', lineHeight: 1.4 }}>{renderFormattedText(msg.content)}</p>
                                      )}
                                    </div>
                                  ) : (msg.type === 'AUDIO' || msg.type === 'VOICE') && msg.fileUrl ? (
                                    <div className="audio-message-content" style={{ marginTop: '4px' }}>
                                      {msg.isUploading ? (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', background: 'rgba(0, 0, 0, 0.04)', borderRadius: '12px', border: '1px solid rgba(0, 0, 0, 0.06)' }}>
                                          <CircularUploadProgress
                                            progress={msg.uploadProgress ?? 0}
                                            size={36}
                                            strokeWidth={3.5}
                                            showPercentage={true}
                                            variant="compact"
                                            onCancel={() => handleCancelUpload(msg._id)}
                                          />
                                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                                            <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>{msg.fileName || 'Audio file'}</span>
                                            <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 600 }}>{msg.uploadStatus || 'Uploading audio...'}</span>
                                          </div>
                                        </div>
                                      ) : (
                                        <audio
                                          src={resolveFileUrl(msg.fileUrl)}
                                          controls
                                          style={{ maxWidth: '100%', display: 'block' }}
                                        />
                                      )}
                                    </div>
                                  ) : msg.type === 'STICKER' && msg.fileUrl ? (
                                    <div className="sticker-message-content" style={{ display: 'flex', justifyContent: 'center', padding: '4px' }}>
                                      <img
                                        src={resolveFileUrl(msg.fileUrl)}
                                        alt="Sticker"
                                        style={{ width: '120px', height: '120px', objectFit: 'contain' }}
                                      />
                                    </div>
                                  ) : msg.type === 'CONTACT' ? (() => {
                                    let sharedContacts = [];
                                    try {
                                      sharedContacts = JSON.parse(msg.content);
                                    } catch (e) {
                                      console.error('Failed to parse contact message content:', e);
                                    }
                                    if (!Array.isArray(sharedContacts)) {
                                      sharedContacts = [];
                                    }
                                    return (
                                      <div className="shared-contacts-container" style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '240px' }}>
                                        {sharedContacts.map((c: any, idx: number) => {
                                          const contactName = c.name?.formatted_name || c.name?.first_name || 'Contact';
                                          const contactPhone = c.phones?.[0]?.phone || '';
                                          let cleanPhone = contactPhone.replace(/\D/g, '');
                                          if (cleanPhone.length >= 7) {
                                            if (!contactPhone.startsWith('+') && cleanPhone.length === 10) {
                                              if (/^[6-9]/.test(cleanPhone)) {
                                                cleanPhone = '91' + cleanPhone;
                                              } else if (/^[2-5]/.test(cleanPhone)) {
                                                cleanPhone = '1' + cleanPhone;
                                              }
                                            }
                                          }
                                          const isAlreadySaved = contacts.some(item => item.phone === cleanPhone);

                                          return (
                                            <div key={idx} className="shared-contact-card" style={{
                                              background: 'rgba(0, 0, 0, 0.03)',
                                              border: '1px solid rgba(0, 0, 0, 0.08)',
                                              borderRadius: '12px',
                                              padding: '12px',
                                              display: 'flex',
                                              flexDirection: 'column',
                                              gap: '12px'
                                            }}>
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                                <div style={{
                                                  width: '40px',
                                                  height: '40px',
                                                  borderRadius: '50%',
                                                  background: 'linear-gradient(135deg, #00a884 0%, #059669 100%)',
                                                  color: '#ffffff',
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  justifyContent: 'center',
                                                  fontWeight: 'bold',
                                                  fontSize: '16px',
                                                  flexShrink: 0
                                                }}>
                                                  {contactName.substring(0, 1).toUpperCase()}
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                                                  <span style={{ fontWeight: 700, fontSize: '14px', color: '#0f382c', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                    {contactName}
                                                  </span>
                                                  <span style={{ fontSize: '12px', color: '#475569', fontWeight: 500, marginTop: '2px' }}>
                                                    {contactPhone}
                                                  </span>
                                                </div>
                                              </div>
                                              <div style={{
                                                display: 'flex',
                                                gap: '8px',
                                                borderTop: '1px solid rgba(0, 0, 0, 0.08)',
                                                paddingTop: '10px'
                                              }}>
                                                <button
                                                  type="button"
                                                  className="btn btn-primary"
                                                  onClick={() => {
                                                    const existingContact = contacts.find(item => item.phone === cleanPhone);
                                                    if (existingContact) {
                                                      handleStartDirectChat(existingContact);
                                                    } else {
                                                      const temp = {
                                                        _id: 'temp-' + cleanPhone,
                                                        name: contactName || `+${cleanPhone}`,
                                                        phone: cleanPhone,
                                                        isSaved: false,
                                                        lastActivity: new Date().toISOString(),
                                                        about: 'Hey there! I am using WhatsApp.'
                                                      };
                                                      handleSelectSearchedContact(temp);
                                                    }
                                                  }}
                                                  style={{
                                                    flex: 1,
                                                    padding: '7px 12px',
                                                    fontSize: '12px',
                                                    fontWeight: 600,
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    gap: '6px',
                                                    borderRadius: '8px',
                                                    background: '#00a884',
                                                    color: '#fff',
                                                    border: 'none',
                                                    cursor: 'pointer'
                                                  }}
                                                >
                                                  <MessageSquare size={14} /> Message
                                                </button>

                                                {!isAlreadySaved && (
                                                  <button
                                                    type="button"
                                                    className="btn btn-secondary"
                                                    onClick={() => handleOpenContactModalForNewNumber(contactName, cleanPhone)}
                                                    style={{
                                                      flex: 1,
                                                      padding: '7px 12px',
                                                      fontSize: '12px',
                                                      fontWeight: 600,
                                                      display: 'flex',
                                                      alignItems: 'center',
                                                      justifyContent: 'center',
                                                      gap: '6px',
                                                      borderRadius: '8px',
                                                      background: '#ffffff',
                                                      color: '#0f382c',
                                                      border: '1px solid #cbd5e1',
                                                      cursor: 'pointer'
                                                    }}
                                                  >
                                                    <UserPlus size={14} /> Add Contact
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    );
                                  })() : msg.type === 'PRODUCT' ? (() => {
                                    let productInfo: any = null;
                                    try {
                                      productInfo = JSON.parse(msg.content);
                                    } catch (e) { }

                                    if (productInfo && (productInfo.retailerId || productInfo.name)) {
                                      return (
                                        <div className="whatsapp-spm-card" style={{ display: 'flex', flexDirection: 'column', width: '240px', borderRadius: '12px', overflow: 'hidden', background: '#ffffff', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                                          <div style={{ width: '100%', height: '140px', background: '#f1f5f9', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                                            {productInfo.imageUrl ? (
                                              <img src={productInfo.imageUrl} alt={productInfo.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                            ) : (
                                              <ShoppingBag size={36} style={{ color: '#94a3b8' }} />
                                            )}
                                            <span style={{ position: 'absolute', bottom: '8px', right: '8px', background: 'rgba(15, 23, 42, 0.75)', color: '#ffffff', fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px' }}>
                                              SKU: {productInfo.retailerId || 'N/A'}
                                            </span>
                                          </div>
                                          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '4px', textAlign: 'left' }}>
                                            <h5 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#0f172a', lineHeight: 1.3 }}>
                                              {productInfo.name}
                                            </h5>
                                            <div style={{ fontSize: '14px', fontWeight: 800, color: '#059669', marginTop: '2px' }}>
                                              {productInfo.currency || 'INR'} {productInfo.price !== undefined ? productInfo.price.toFixed(2) : '0.00'}
                                            </div>
                                            {productInfo.text && (
                                              <p style={{ fontSize: '12px', color: '#64748b', margin: '4px 0 0 0', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                                {productInfo.text}
                                              </p>
                                            )}
                                          </div>
                                          <div style={{ borderTop: '1px solid #e2e8f0', padding: '8px 12px', background: '#f8fafc', display: 'flex', justifyContent: 'center' }}>
                                            <button
                                              type="button"
                                              style={{ width: '100%', padding: '6px 12px', borderRadius: '6px', border: '1px solid #10b981', background: '#ffffff', color: '#059669', fontSize: '12px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                                            >
                                              <ShoppingBag size={13} /> View
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    }
                                    return <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{msg.content}</p>;
                                  })() : msg.type === 'PRODUCT_LIST' ? (() => {
                                    let listInfo: any = null;
                                    try {
                                      listInfo = JSON.parse(msg.content);
                                    } catch (e) { }

                                    if (listInfo && (listInfo.sections || listInfo.header)) {
                                      const sections = listInfo.sections || [];
                                      const itemsCount = sections.reduce((sum: number, s: any) => sum + (s.product_items?.length || 0), 0);
                                      return (
                                        <div className="whatsapp-mpm-card" style={{ display: 'flex', flexDirection: 'column', width: '250px', borderRadius: '12px', overflow: 'hidden', background: '#ffffff', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                                          <div style={{ padding: '12px 14px', background: 'linear-gradient(135deg, #059669 0%, #047857 100%)', color: '#ffffff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                            <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                              <Layers size={18} />
                                            </div>
                                            <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                                              <div style={{ fontSize: '14px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {listInfo.header || 'Delivery Menu'}
                                              </div>
                                              <div style={{ fontSize: '11px', opacity: 0.9 }}>
                                                {itemsCount} {itemsCount === 1 ? 'item' : 'items'} • {sections.length} sections
                                              </div>
                                            </div>
                                          </div>
                                          <div style={{ padding: '12px', textAlign: 'left', fontSize: '12.5px', color: '#334155', lineHeight: 1.4 }}>
                                            {listInfo.text || 'Check out our multi-product catalog menu.'}
                                          </div>
                                          <div style={{ borderTop: '1px solid #e2e8f0', padding: '8px 12px', background: '#f8fafc' }}>
                                            <button
                                              type="button"
                                              onClick={() => setActiveMPMModalData({
                                                isOpen: true,
                                                headerText: listInfo.header,
                                                bodyText: listInfo.text,
                                                footerText: listInfo.footer,
                                                sections: listInfo.sections || []
                                              })}
                                              style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: 'none', background: '#10b981', color: '#ffffff', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                                            >
                                              <ShoppingBag size={14} /> View items
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    }
                                    return <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{msg.content}</p>;
                                  })() : msg.type === 'CATALOG' ? (() => {
                                    let catInfo: any = null;
                                    try {
                                      catInfo = JSON.parse(msg.content);
                                    } catch (e) { }

                                    return (
                                      <div className="whatsapp-catalog-card" style={{ display: 'flex', flexDirection: 'column', width: '250px', borderRadius: '12px', overflow: 'hidden', background: '#ffffff', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                                        <div style={{ padding: '12px 14px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                            <ShoppingBag size={20} />
                                          </div>
                                          <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                                            <div style={{ fontSize: '13px', fontWeight: 700, color: '#f8fafc', lineHeight: 1.2 }}>
                                              🛍️ View Catalog
                                            </div>
                                            <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                              {catInfo?.businessName || 'Business Catalog on WhatsApp'}
                                            </div>
                                          </div>
                                        </div>
                                        <div style={{ padding: '12px', textAlign: 'left', fontSize: '12.5px', color: '#334155', lineHeight: 1.4 }}>
                                          {catInfo?.text || 'Hello! Thanks for your interest. Ordering is easy. Just visit our catalog.'}
                                        </div>
                                        <div style={{ borderTop: '1px solid #e2e8f0', padding: '8px 12px', background: '#f8fafc' }}>
                                          <button
                                            type="button"
                                            style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #10b981', background: '#ffffff', color: '#059669', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                                          >
                                            <ShoppingBag size={14} /> View catalog
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })() : msg.type === 'PRODUCT_CAROUSEL' ? (() => {
                                    let carouselInfo: any = null;
                                    try {
                                      carouselInfo = JSON.parse(msg.content);
                                    } catch (e) { }

                                    const cards = carouselInfo?.cards || [];
                                    const text = carouselInfo?.text || (typeof msg.content === 'string' && !msg.content.startsWith('{') ? msg.content : 'Featured Products Carousel');

                                    return (
                                      <div className="whatsapp-carousel-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '320px', textAlign: 'left' }}>
                                        {text && (
                                          <div style={{ fontSize: '13px', color: '#0f172a', fontWeight: 500, lineHeight: 1.4 }}>
                                            {text}
                                          </div>
                                        )}

                                        {cards.length > 0 && (
                                          <div style={{ display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '6px', width: '100%', scrollbarWidth: 'thin' }}>
                                            {cards.map((card: any, idx: number) => (
                                              <div
                                                key={idx}
                                                style={{
                                                  minWidth: '180px',
                                                  maxWidth: '180px',
                                                  borderRadius: '10px',
                                                  background: '#ffffff',
                                                  border: '1px solid #cbd5e1',
                                                  boxShadow: '0 2px 6px rgba(0,0,0,0.05)',
                                                  overflow: 'hidden',
                                                  display: 'flex',
                                                  flexDirection: 'column'
                                                }}
                                              >
                                                <div style={{ width: '100%', height: '100px', background: '#f1f5f9', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                  {card.imageUrl ? (
                                                    <img src={card.imageUrl} alt={card.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                  ) : (
                                                    <ShoppingBag size={28} style={{ color: '#94a3b8' }} />
                                                  )}
                                                </div>
                                                <div style={{ padding: '8px 10px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                                                  <div>
                                                    <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                      {card.name}
                                                    </div>
                                                    <div style={{ fontSize: '12px', fontWeight: 800, color: '#059669', marginTop: '2px' }}>
                                                      {card.currency || 'INR'} {card.price ? card.price.toFixed(2) : '0.00'}
                                                    </div>
                                                  </div>
                                                  <button
                                                    type="button"
                                                    style={{ marginTop: '8px', width: '100%', padding: '4px 8px', borderRadius: '4px', border: '1px solid #10b981', background: '#ffffff', color: '#059669', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                                                  >
                                                    View
                                                  </button>
                                                </div>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })() : msg.type === 'ORDER' ? (() => {
                                    let orderData: any = null;
                                    try {
                                      orderData = JSON.parse(msg.content);
                                    } catch (e) { }

                                    return (
                                      <div className="order-message-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', minWidth: '260px', background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '14px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '8px' }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <ShoppingBag size={18} style={{ color: '#10b981' }} />
                                            <span style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a' }}>🛒 NEW ORDER</span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => setShowOrderListModal(true)}
                                            style={{ background: 'rgba(16, 185, 129, 0.1)', color: '#059669', border: 'none', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                                          >
                                            View Orders
                                          </button>
                                        </div>

                                        <p style={{ fontSize: '12.5px', color: '#334155', margin: 0, whiteSpace: 'pre-wrap', textAlign: 'left', lineHeight: 1.4 }}>
                                          {typeof msg.content === 'string' && !msg.content.startsWith('{') ? msg.content : orderData?.text || 'WhatsApp Cart Order Received'}
                                        </p>
                                      </div>
                                    );
                                  })() : msg.type === 'LOCATION' ? (() => {
                                    try {
                                      const locationData = JSON.parse(msg.content);
                                      return <LocationCard location={locationData} />;
                                    } catch (e) {
                                      return <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{msg.content}</p>;
                                    }
                                  })() : msg.type === 'CALL_LOG' ? (() => {
                                    let callData: any = {};
                                    try { callData = JSON.parse(msg.content); } catch (e) { }
                                    const callStatus = (callData.status || 'UNKNOWN').toUpperCase();
                                    const callDir = (callData.direction || 'INCOMING').toUpperCase();
                                    const dur = callData.durationSeconds || 0;
                                    const isMissed = ['MISSED', 'REJECTED', 'FAILED'].includes(callStatus);
                                    const isVoiceCall = callStatus === 'VOICE CALL';
                                    const isCompleted = callStatus === 'COMPLETED';
                                    const isOutgoing = callDir === 'OUTGOING';

                                    const formatDur = (s: number) => {
                                      if (!s) return '';
                                      const m = Math.floor(s / 60), sec = s % 60;
                                      return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
                                    };

                                    const accentColor = isMissed ? '#ef4444' : isVoiceCall ? '#f59e0b' : '#22c55e';
                                    const bgColor = isMissed ? 'rgba(239,68,68,0.08)' : isVoiceCall ? 'rgba(245,158,11,0.08)' : 'rgba(34,197,94,0.08)';
                                    const borderColor = isMissed ? 'rgba(239,68,68,0.25)' : isVoiceCall ? 'rgba(245,158,11,0.25)' : 'rgba(34,197,94,0.25)';
                                    const statusLabel = isVoiceCall ? 'Incoming Call' : isMissed
                                      ? (callStatus === 'REJECTED' ? 'Call Rejected' : callStatus === 'FAILED' ? 'Call Failed' : 'Missed Call')
                                      : isCompleted ? (isOutgoing ? 'Outgoing Call' : 'Incoming Call') : callStatus;
                                    const badgeLabel = isVoiceCall ? 'Ringing' : isMissed ? 'Missed' : isCompleted ? 'Completed' : callStatus;

                                    return (
                                      <div style={{
                                        display: 'flex', alignItems: 'center', gap: '12px',
                                        background: bgColor, border: `1px solid ${borderColor}`,
                                        borderRadius: '14px', padding: '12px 16px',
                                        minWidth: '220px', maxWidth: '280px',
                                      }}>
                                        <div style={{
                                          width: '40px', height: '40px', borderRadius: '50%',
                                          background: `${accentColor}22`, border: `2px solid ${accentColor}55`,
                                          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                                        }}>
                                          {isMissed ? (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={accentColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                              <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.42 19.42 0 0 1 4.26 8.29" /><line x1="1" y1="1" x2="23" y2="23" />
                                            </svg>
                                          ) : (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={accentColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.26 8.29 19.79 19.79 0 0 1 1.2 4.74 2 2 0 0 1 3.17 2.54h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L7.15 10.4a16 16 0 0 0 6.61 6.61l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 18z" />
                                            </svg>
                                          )}
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, minWidth: 0 }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                            <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f382c' }}>{statusLabel}</span>
                                            <span style={{
                                              fontSize: '10px', fontWeight: 600, color: accentColor,
                                              background: `${accentColor}18`, border: `1px solid ${accentColor}40`,
                                              borderRadius: '20px', padding: '1px 7px',
                                              textTransform: 'uppercase', letterSpacing: '0.04em',
                                            }}>{badgeLabel}</span>
                                          </div>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            {isCompleted && dur > 0 && (
                                              <span style={{ fontSize: '12px', color: '#334155', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                                                {formatDur(dur)}
                                              </span>
                                            )}
                                            <span style={{ fontSize: '11px', color: '#1e293b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                                              {isOutgoing && !isVoiceCall ? (
                                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="7" y1="17" x2="17" y2="7" /><polyline points="7 7 17 7 17 17" /></svg>
                                              ) : (
                                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="17" y1="7" x2="7" y2="17" /><polyline points="17 17 7 17 7 7" /></svg>
                                              )}
                                              WhatsApp Call
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })() : msg.type === 'CALL_PERMISSION_REQUEST' ? (() => {
                                    return (
                                      <div style={{
                                        display: 'flex', alignItems: 'flex-start', gap: '10px',
                                        background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.25)',
                                        borderRadius: '12px', padding: '12px 14px',
                                        maxWidth: '300px'
                                      }}>
                                        <div style={{
                                          width: '34px', height: '34px', borderRadius: '50%',
                                          background: 'rgba(59, 130, 246, 0.15)',
                                          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                                        }}>
                                          <PhoneCall size={18} color="#2563eb" />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#1e40af' }}>
                                              Call Permission Request
                                            </span>
                                            <span style={{
                                              fontSize: '9.5px', fontWeight: 600, color: '#2563eb',
                                              background: 'rgba(59, 130, 246, 0.15)', borderRadius: '10px',
                                              padding: '1px 6px', textTransform: 'uppercase'
                                            }}>
                                              Sent
                                            </span>
                                          </div>
                                          <p style={{ margin: 0, fontSize: '12px', color: '#334155', lineHeight: 1.4 }}>
                                            {msg.content}
                                          </p>
                                        </div>
                                      </div>
                                    );
                                  })() : msg.type === 'CALL_PERMISSION_REPLY' ? (() => {
                                    const isAccepted = msg.content?.toLowerCase().includes('accept') || msg.content?.toLowerCase().includes('granted');
                                    const accent = isAccepted ? '#059669' : '#dc2626';
                                    const bg = isAccepted ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)';
                                    const border = isAccepted ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)';
                                    return (
                                      <div style={{
                                        display: 'flex', alignItems: 'center', gap: '10px',
                                        background: bg, border: `1px solid ${border}`,
                                        borderRadius: '12px', padding: '10px 14px',
                                        maxWidth: '280px'
                                      }}>
                                        <div style={{
                                          width: '32px', height: '32px', borderRadius: '50%',
                                          background: `${accent}20`,
                                          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                                        }}>
                                          {isAccepted ? <CheckCircle2 size={18} color={accent} /> : <PhoneOff size={18} color={accent} />}
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                          <span style={{ fontSize: '12px', fontWeight: 700, color: accent }}>
                                            {isAccepted ? 'Call Permission Accepted' : 'Call Permission Declined'}
                                          </span>
                                          <span style={{ fontSize: '11px', color: '#64748b' }}>
                                            {isAccepted ? 'Customer agreed to receive calls.' : 'Customer declined calling request.'}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })() : (
                                    <>
                                      {msg.header?.type === 'TEXT' && msg.header?.text && (
                                        <div className="template-header-text" style={{ fontWeight: 'bold', fontSize: '13.5px', marginBottom: '6px', color: '#0f382c', borderBottom: '1px solid rgba(255, 255, 255, 0.06)', paddingBottom: '4px' }}>
                                          {msg.header.text}
                                        </div>
                                      )}
                                      {typeof msg.content === 'string' && msg.content.startsWith('📋 [') ? (() => {
                                        const lines = msg.content.split('\n').filter(Boolean);
                                        const headerTitle = lines[0].replace('📋 [', '').replace(']', '');
                                        const isSynced = msg.content.includes('Synced to Google Sheet');
                                        const answerLines = lines.slice(1).filter(l => !l.includes('Synced to Google Sheet'));

                                        return (
                                          <div style={{
                                            background: '#ffffff',
                                            borderRadius: '12px',
                                            border: '1.5px solid #00a884',
                                            boxShadow: '0 4px 14px rgba(0, 168, 132, 0.08)',
                                            overflow: 'hidden',
                                            width: '280px',
                                            textAlign: 'left',
                                            marginTop: '4px'
                                          }}>
                                            <div style={{
                                              background: 'linear-gradient(135deg, #00a884 0%, #059669 100%)',
                                              color: '#ffffff',
                                              padding: '10px 14px',
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'space-between'
                                            }}>
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700 }}>
                                                <span>📋</span>
                                                <span>{headerTitle}</span>
                                              </div>
                                              <span style={{ fontSize: '10px', background: 'rgba(255,255,255,0.25)', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                                                SUBMITTED
                                              </span>
                                            </div>

                                            <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px', color: '#1e293b' }}>
                                              {answerLines.map((line, idx) => (
                                                <div key={idx} style={{ lineHeight: 1.4 }}>
                                                  {line}
                                                </div>
                                              ))}
                                            </div>

                                            {isSynced && (
                                              <div style={{
                                                borderTop: '1px solid #f1f5f9',
                                                padding: '6px 14px',
                                                background: '#f0fdf4',
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '6px',
                                                fontSize: '11px',
                                                fontWeight: 700,
                                                color: '#15803d'
                                              }}>
                                                <span>✅ Synced to Google Sheet</span>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })() : typeof msg.content === 'string' && msg.content.startsWith('[FORM:') ? (() => {
                                        const lines = msg.content.split('\n');
                                        const headerTitle = lines[0].replace('[FORM: ', '').replace(']', '');
                                        const bodyText = lines.slice(1, -1).join('\n') || 'Please tap below to provide your details.';
                                        const ctaLine = lines[lines.length - 1] || '🔘 [Button: Open Form]';
                                        const ctaText = ctaLine.replace('🔘 [Button: ', '').replace(']', '');

                                        return (
                                          <div style={{
                                            background: '#ffffff',
                                            borderRadius: '12px',
                                            border: '1px solid #e2e8f0',
                                            boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                                            overflow: 'hidden',
                                            width: '270px',
                                            textAlign: 'left',
                                            marginTop: '4px'
                                          }}>
                                            <div style={{ padding: '12px 14px' }}>
                                              <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#0f172a', marginBottom: '4px' }}>
                                                {headerTitle}
                                              </div>
                                              <p style={{ margin: 0, fontSize: '12.5px', color: '#475569', lineHeight: 1.4 }}>
                                                {bodyText}
                                              </p>
                                            </div>
                                            <div style={{ borderTop: '1px solid #f1f5f9', padding: '8px 12px', background: '#f8fafc' }}>
                                              <div style={{
                                                background: '#00a884',
                                                color: '#ffffff',
                                                borderRadius: '8px',
                                                padding: '7px 12px',
                                                textAlign: 'center',
                                                fontSize: '12.5px',
                                                fontWeight: 700
                                              }}>
                                                🔘 {ctaText}
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })() : (
                                        <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{renderFormattedText(msg.content)}</p>
                                      )}
                                    </>
                                  )}
                                  {msg.footer && (
                                    <div className="message-footer" style={{ fontSize: '11px', opacity: 0.8, marginTop: '4px', borderTop: '1px solid rgba(255, 255, 255, 0.1)', paddingTop: '4px' }}>
                                      {msg.footer}
                                    </div>
                                  )}
                                  {msg.buttons && msg.buttons.length > 0 && (
                                    <div className="template-buttons-container" style={{
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '6px',
                                      marginTop: '8px',
                                      borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                                      paddingTop: '8px',
                                      width: '100%',
                                      minWidth: '180px'
                                    }}>
                                      {msg.buttons.map((btn, btnIdx) => {
                                        const isUrl = btn.type === 'URL' || btn.type === 'url';
                                        const isPhone = btn.type === 'PHONE_NUMBER' || btn.type === 'phone_number';

                                        if (isUrl) {
                                          return (
                                            <a
                                              key={btnIdx}
                                              href={btn.url}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="template-action-btn link-btn"
                                              style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '6px',
                                                padding: '8px 12px',
                                                borderRadius: '6px',
                                                background: 'rgba(255, 255, 255, 0.08)',
                                                border: '1px solid rgba(255, 255, 255, 0.18)',
                                                color: '#0f382c',
                                                fontSize: '12px',
                                                fontWeight: '600',
                                                textDecoration: 'none',
                                                cursor: 'pointer',
                                                textAlign: 'center'
                                              }}
                                            >
                                              <span>🔗</span> {btn.text}
                                            </a>
                                          );
                                        }

                                        if (isPhone) {
                                          return (
                                            <a
                                              key={btnIdx}
                                              href={`tel:${btn.phoneNumber}`}
                                              className="template-action-btn phone-btn"
                                              style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '6px',
                                                padding: '8px 12px',
                                                borderRadius: '6px',
                                                background: 'rgba(255, 255, 255, 0.08)',
                                                border: '1px solid rgba(255, 255, 255, 0.18)',
                                                color: '#0f382c',
                                                fontSize: '12px',
                                                fontWeight: '600',
                                                textDecoration: 'none',
                                                cursor: 'pointer',
                                                textAlign: 'center'
                                              }}
                                            >
                                              <span>📞</span> {btn.text}
                                            </a>
                                          );
                                        }

                                        return (
                                          <button
                                            key={btnIdx}
                                            type="button"
                                            className="template-action-btn quick-reply-btn"
                                            disabled
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              gap: '6px',
                                              padding: '8px 12px',
                                              borderRadius: '6px',
                                              background: 'rgba(255, 255, 255, 0.08)',
                                              border: '1px solid rgba(255, 255, 255, 0.18)',
                                              color: '#0f382c',
                                              fontSize: '12px',
                                              fontWeight: '600',
                                              cursor: 'not-allowed',
                                              width: '100%'
                                            }}
                                          >
                                            {btn.text}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                  <div className="message-meta">
                                    {msg.source === 'external_tool' && (
                                      <span style={{
                                        fontSize: '9px',
                                        backgroundColor: 'rgba(6, 182, 212, 0.15)',
                                        color: '#06b6d4',
                                        padding: '2px 4px',
                                        borderRadius: '4px',
                                        marginRight: '6px',
                                        fontWeight: 'bold',
                                        letterSpacing: '0.5px'
                                      }}>API</span>
                                    )}
                                    <span>{formatMessageTime(msg.createdAt)}</span>
                                    {msg.direction === 'OUTGOING' && (
                                      <>
                                        {(msg.status === 'PENDING' || !msg.status) && <Clock size={12} style={{ opacity: 0.6 }} />}
                                        {msg.status === 'SENT' && <Check size={12} />}
                                        {(msg.status === 'DELIVERED' || msg.status === 'READ') && <CheckCheck size={12} style={{ color: msg.status === 'READ' ? '#06b6d4' : 'inherit' }} />}
                                        {msg.status === 'FAILED' && (
                                          <span title={formatMetaError(msg.errorMessage) || 'Message failed to send'}>
                                            <AlertTriangle size={12} className="message-status-failed" />
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                                {msg.direction === 'OUTGOING' && currentUser?.featuresEnabled?.teamManagement !== false && (
                                  <div className="message-sender-name" style={{
                                    fontSize: '10px',
                                    color: 'var(--text-muted, #64748b)',
                                    marginTop: '2px',
                                    textAlign: 'right',
                                    paddingRight: '4px',
                                    fontStyle: 'italic'
                                  }}>
                                    Sent by: {msg.senderName || 'Owner'}
                                  </div>
                                )}
                              </div>
                            </div>
                          </React.Fragment>
                        );
                      });
                    })()}
                    <div ref={messagesEndRef} />
                    </div>
                  </Profiler>

                  {/* Scroll to Bottom Button */}
                  {showScrollBottomBtn && (
                    <button
                      onClick={() => {
                        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
                        setShowScrollBottomBtn(false);
                      }}
                      style={{
                        position: 'absolute',
                        bottom: '90px',
                        right: '30px',
                        background: 'var(--accent-primary, #a855f7)',
                        color: 'white',
                        border: 'none',
                        borderRadius: '20px',
                        padding: '8px 16px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 4px 15px rgba(168, 85, 247, 0.4)',
                        zIndex: 50,
                        transition: 'all 0.2s ease-in-out',
                        animation: 'fadeIn 0.2s ease-out'
                      }}
                    >
                      <ArrowDown size={14} />
                      <span>Latest Messages</span>
                    </button>
                  )}

                  {/* Chat Input */}
                  <div className="chat-input-area">
                    {(() => {
                      const incomingMessages = messages.filter(m => m.direction === 'INCOMING');
                      const is24HourWindowActive = (() => {
                        if (incomingMessages.length === 0) return false;
                        const latestIncoming = incomingMessages.reduce((latest, current) => {
                          return new Date(current.createdAt) > new Date(latest.createdAt) ? current : latest;
                        }, incomingMessages[0]);
                        const lastIncomingTime = new Date(latestIncoming.createdAt).getTime();
                        const currentTime = new Date().getTime();
                        return (currentTime - lastIncomingTime) < 86340000; // 23 hours 59 minutes in milliseconds
                      })();

                      if (!is24HourWindowActive) {
                        return (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '12px',
                              padding: '12px 24px',
                              background: 'rgba(168, 85, 247, 0.03)',
                              borderRadius: '12px',
                              border: '1px dashed rgba(168, 85, 247, 0.2)',
                              color: '#9ca3af',
                              fontSize: '13px',
                              minHeight: '44px',
                              width: '100%',
                              userSelect: 'none'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                              <MessageSquare size={16} color="var(--accent-primary)" />
                              <span>You can only send template messages because 24hr window passed</span>

                              <div className="template-selector-container" style={{ position: 'relative', display: 'inline-block' }}>
                                <button
                                  type="button"
                                  className="send-template-link"
                                  onClick={() => {
                                    const isSaved = selectedContact && (
                                      (selectedContact._id && selectedContact.isSaved !== false) ||
                                      contacts.some(c => c._id === selectedContact._id || (c.phone && selectedContact.phone && c.phone.replace(/[^\d]/g, '') === selectedContact.phone.replace(/[^\d]/g, '')))
                                    );

                                    if (!isSaved) {
                                      setEditingContact(null);
                                      setContactName('');
                                      setContactPhone(selectedContact?.phone || '');
                                      setContactEmail('');
                                      setContactTags('Lead');
                                      setPendingTemplateActionAfterSave(true);
                                      setIsContactModalOpen(true);
                                      showToastMsg('Please save this contact in CRM to proceed with sending templates.', 'info');
                                      return;
                                    }

                                    const nextVal = !showTemplateDropdown;
                                    setShowTemplateDropdown(nextVal);
                                    if (nextVal) {
                                      setShowAttachMenu(false);
                                      setShowSlashMenu(false);
                                    }
                                  }}
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--accent-primary)',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    padding: '2px 6px',
                                    textDecoration: 'underline',
                                    fontSize: '13px'
                                  }}
                                >
                                  Send Template
                                </button>
                                {showTemplateDropdown && (
                                  <div className="template-dropdown-menu glass-panel" style={{ bottom: 'calc(100% + 12px)', left: '50%', transform: 'translateX(-50%)', minWidth: '280px', zIndex: 110 }}>
                                    <div className="dropdown-header">
                                      <span>Use Template</span>
                                      <button type="button" onClick={() => setShowTemplateDropdown(false)} className="close-dropdown-btn">
                                        <X size={12} />
                                      </button>
                                    </div>
                                    <div className="dropdown-body">
                                      {templates.length === 0 ? (
                                        <p className="no-templates-text">No templates found. Go to Templates tab to create one.</p>
                                      ) : (
                                        templates.map(t => (
                                          <div
                                            key={t._id}
                                            className="dropdown-item"
                                            onClick={() => {
                                              if (t.status !== 'APPROVED') {
                                                showToastMsg('This template is not approved by Meta yet. Status: ' + (t.status || 'PENDING'), 'error');
                                                return;
                                              }
                                              handleOpenSendTemplateModal(t);
                                              setShowTemplateDropdown(false);
                                            }}
                                          >
                                            <strong>{t.name}</strong>
                                            <p>{t.body}</p>
                                          </div>
                                        ))
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <>
                          {selectedFile && (
                            <div className="attached-file-preview" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', background: 'rgba(255,255,255,0.85)', borderRadius: '8px', border: '1px solid rgba(0,0,0,0.08)', marginBottom: '8px', width: 'fit-content' }}>
                              {selectedFileCategory === 'EXCEL' ? (
                                <FileSpreadsheet size={16} color="#10b981" />
                              ) : selectedFileCategory === 'MEDIA' ? (
                                <Image size={16} color="#3b82f6" />
                              ) : selectedFileCategory === 'AUDIO' ? (
                                <Headphones size={16} color="#ea580c" />
                              ) : (
                                <FileText size={16} color="#8b5cf6" />
                              )}
                              <span className="file-name" style={{ fontSize: '13px', color: 'var(--text-main)', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {selectedFile.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedFile(null);
                                  setSelectedFileCategory(null);
                                }}
                                className="remove-file-btn"
                                style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
                              >
                                <X size={14} />
                              </button>
                            </div>
                          )}
                          {activeSystemMessages.whatsapp_prefills && activeSystemMessages.whatsapp_prefills.length > 0 && (
                            <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '6px', marginBottom: '6px', alignItems: 'center' }}>
                              <span style={{ fontSize: '11px', color: '#9ca3af', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                                ⚡ Quick Prefills:
                              </span>
                              {activeSystemMessages.whatsapp_prefills.map(prefill => (
                                <button
                                  key={prefill._id}
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{
                                    padding: '3px 10px',
                                    fontSize: '11px',
                                    borderRadius: '12px',
                                    whiteSpace: 'nowrap',
                                    background: 'rgba(37, 211, 102, 0.12)',
                                    color: '#25d366',
                                    border: '1px solid rgba(37, 211, 102, 0.25)',
                                    cursor: 'pointer'
                                  }}
                                  onClick={() => setTypingMessage((prefill.content || '').slice(0, 4000))}
                                  title={prefill.content}
                                >
                                  {prefill.title}
                                </button>
                              ))}
                            </div>
                          )}
                          <form onSubmit={handleSendMessage} className="chat-input-form" style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                            {/* Invisible file inputs for each category */}
                            <input
                              type="file"
                              ref={docInputRef}
                              style={{ display: 'none' }}
                              accept=".pdf,.doc,.docx,.ppt,.pptx,.txt"
                              onChange={(e) => handleFileSelected(e, 'DOCUMENT')}
                            />
                            <input
                              type="file"
                              ref={mediaInputRef}
                              style={{ display: 'none' }}
                              accept=".jpg,.jpeg,.png,.mp4,.3gp"
                              onChange={(e) => handleFileSelected(e, 'MEDIA')}
                            />
                            <input
                              type="file"
                              ref={audioInputRef}
                              style={{ display: 'none' }}
                              accept=".aac,.amr,.mp3,.m4a,.ogg"
                              onChange={(e) => handleFileSelected(e, 'AUDIO')}
                            />
                            <input
                              type="file"
                              ref={excelInputRef}
                              style={{ display: 'none' }}
                              accept=".xls,.xlsx"
                              onChange={(e) => handleFileSelected(e, 'EXCEL')}
                            />

                            <div className="attach-menu-container" style={{ position: 'relative' }}>
                              <button
                                type="button"
                                className={`btn btn-secondary action-btn-file ${showAttachMenu ? 'active' : ''}`}
                                title="Attach Files"
                                onClick={() => {
                                  const nextVal = !showAttachMenu;
                                  setShowAttachMenu(nextVal);
                                  setAttachMenuSubView('main');
                                  if (nextVal) {
                                    setShowTemplateDropdown(false);
                                    setShowSlashMenu(false);
                                  }
                                }}
                                disabled={isSendingMessage}
                                style={{ height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                              >
                                <Paperclip size={18} style={{ transform: showAttachMenu ? 'rotate(45deg)' : 'none', transition: 'transform 0.2s ease' }} />
                              </button>

                              {showAttachMenu && (
                                <div
                                  className="glass-panel attach-dropdown-menu"
                                  style={{
                                    position: 'absolute',
                                    bottom: 'calc(100% + 12px)',
                                    left: 0,
                                    minWidth: '230px',
                                    zIndex: 110,
                                    background: 'rgba(255, 255, 255, 0.98)',
                                    backdropFilter: 'blur(20px)',
                                    border: '1px solid rgba(0, 0, 0, 0.08)',
                                    borderRadius: '16px',
                                    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 10px 10px -5px rgba(0, 0, 0, 0.06)',
                                    padding: '8px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '4px'
                                  }}
                                >
                                  {attachMenuSubView === 'main' ? (
                                    <>
                                      <div
                                        onClick={() => { docInputRef.current?.click(); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s ease' }}
                                      >
                                        <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'linear-gradient(135deg, #a78bfa, #7c3aed)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <FileText size={18} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Document</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>PDF, Word, PPT, TXT</span>
                                        </div>
                                      </div>

                                      <div
                                        onClick={() => { mediaInputRef.current?.click(); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s ease' }}
                                      >
                                        <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'linear-gradient(135deg, #60a5fa, #2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <Image size={18} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Photos & videos</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>JPG, PNG, MP4, 3GP</span>
                                        </div>
                                      </div>

                                      <div
                                        onClick={() => { audioInputRef.current?.click(); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s ease' }}
                                      >
                                        <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'linear-gradient(135deg, #f97316, #ea580c)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <Headphones size={18} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Audio</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>MP3, AAC, M4A, OGG</span>
                                        </div>
                                      </div>

                                      <div
                                        onClick={() => { excelInputRef.current?.click(); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s ease' }}
                                      >
                                        <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'linear-gradient(135deg, #34d399, #059669)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <FileSpreadsheet size={18} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Excel</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>XLS, XLSX sheets</span>
                                        </div>
                                      </div>

                                      <div
                                        onClick={() => {
                                          setShowAttachMenu(false);
                                          setIsShareContactModalOpen(true);
                                        }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s ease' }}
                                      >
                                        <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'linear-gradient(135deg, #0ea5e9, #0284c7)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <User size={18} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Contact</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Share contact card</span>
                                        </div>
                                      </div>

                                      {currentUser?.featuresEnabled?.catalog !== false && (
                                        <div
                                          onClick={() => setAttachMenuSubView('catalog')}
                                          className="attach-item"
                                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s ease' }}
                                        >
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                            <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'linear-gradient(135deg, #10b981, #047857)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                              <ShoppingBag size={18} />
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                              <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Catalog</span>
                                              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Products & commerce items</span>
                                            </div>
                                          </div>
                                          <ChevronRight size={16} style={{ color: '#94a3b8' }} />
                                        </div>
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 8px', borderBottom: '1px solid #e2e8f0', marginBottom: '4px' }}>
                                        <button
                                          type="button"
                                          onClick={() => setAttachMenuSubView('main')}
                                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: 600, padding: 0 }}
                                        >
                                          <ArrowLeft size={15} /> Back
                                        </button>
                                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a' }}>Catalog Options</span>
                                      </div>

                                      <div
                                        onClick={() => { setShowCatalogBuilderModal(true); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '9px 12px', borderRadius: '10px', cursor: 'pointer' }}
                                      >
                                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, #10b981, #047857)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <ShoppingBag size={16} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>Catalog Link</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Interactive catalog viewer</span>
                                        </div>
                                      </div>

                                      <div
                                        onClick={() => { setShowSPMBuilderModal(true); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '9px 12px', borderRadius: '10px', cursor: 'pointer' }}
                                      >
                                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <Package size={16} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>Single Product (SPM)</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Send single product card</span>
                                        </div>
                                      </div>

                                      <div
                                        onClick={() => { setShowMPMBuilderModal(true); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '9px 12px', borderRadius: '10px', cursor: 'pointer' }}
                                      >
                                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <Layers size={16} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>Multi-Product List (MPM)</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Send categorized section list</span>
                                        </div>
                                      </div>

                                      <div
                                        onClick={() => { setShowCarouselBuilderModal(true); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '9px 12px', borderRadius: '10px', cursor: 'pointer' }}
                                      >
                                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, #f59e0b, #b45309)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <Eye size={16} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>Product Carousel</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Swipeable product cards</span>
                                        </div>
                                      </div>

                                      <div
                                        onClick={() => { setShowOrderListModal(true); setShowAttachMenu(false); }}
                                        className="attach-item"
                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '9px 12px', borderRadius: '10px', cursor: 'pointer' }}
                                      >
                                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, #06b6d4, #0e7490)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
                                          <ShoppingBag size={16} />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>Catalog Orders</span>
                                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>View received orders</span>
                                        </div>
                                      </div>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="template-selector-container">
                              <button
                                type="button"
                                className="btn btn-secondary action-btn-template"
                                title="Insert Template"
                                onClick={() => {
                                  const nextVal = !showTemplateDropdown;
                                  setShowTemplateDropdown(nextVal);
                                  if (nextVal) {
                                    setShowAttachMenu(false);
                                    setShowSlashMenu(false);
                                  }
                                }}
                                disabled={isSendingMessage}
                              >
                                <FileText size={18} />
                              </button>
                              {showTemplateDropdown && (
                                <div className="template-dropdown-menu glass-panel">
                                  <div className="dropdown-header">
                                    <span>Use Template</span>
                                    <button type="button" onClick={() => setShowTemplateDropdown(false)} className="close-dropdown-btn">
                                      <X size={12} />
                                    </button>
                                  </div>
                                  <div className="dropdown-body">
                                    {templates.length === 0 ? (
                                      <p className="no-templates-text">No templates found. Go to Templates tab to create one.</p>
                                    ) : (
                                      templates.map(t => (
                                        <div
                                          key={t._id}
                                          className="dropdown-item"
                                          onClick={() => {
                                            if (t.status !== 'APPROVED') {
                                              showToastMsg('This template is not approved by Meta yet. Status: ' + (t.status || 'PENDING'), 'error');
                                              return;
                                            }
                                            handleOpenSendTemplateModal(t);
                                            setShowTemplateDropdown(false);
                                          }}
                                        >
                                          <strong>{t.name}</strong>
                                          <p>{t.body}</p>
                                        </div>
                                      ))
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* WhatsApp Native Form (Flow) Quick Send Button */}
                            <button
                              type="button"
                              className="btn btn-secondary action-btn-template"
                              title="Send WhatsApp Native Form (Flow)"
                              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                              onClick={() => {
                                if (!selectedContact) {
                                  showToastMsg('Please select a contact first', 'warning');
                                  return;
                                }
                                setIsSendFlowModalOpen(true);
                              }}
                              disabled={isSendingMessage || !selectedContact}
                            >
                              <FileText size={18} color="#00a884" />
                            </button>

                            <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
                              <textarea
                                ref={chatInputRef}
                                rows={1}
                                maxLength={4000}
                                placeholder={selectedFile ? "Add a caption for the PDF..." : "Type a message..."}
                                className="form-control"
                                value={typingMessage}
                                style={{
                                  resize: 'none',
                                  minHeight: '40px',
                                  maxHeight: '180px',
                                  lineHeight: '1.45',
                                  overflowY: 'auto',
                                  padding: typingMessage.length > 0 ? '9px 84px 9px 12px' : '9px 12px',
                                  boxSizing: 'border-box',
                                  borderRadius: '12px'
                                }}
                                onChange={(e) => {
                                  const rawVal = e.target.value;
                                  const val = rawVal.length > 4000 ? rawVal.slice(0, 4000) : rawVal;
                                  if (rawVal.length > 4000) {
                                    showToastMsg('Maximum message limit is 4000 characters.', 'warning');
                                  }
                                  setTypingMessage(val);
                                  if (val.startsWith('/')) {
                                    setShowSlashMenu(true);
                                    setShowAttachMenu(false);
                                    setShowTemplateDropdown(false);
                                    setSlashSearchQuery(val.slice(1));
                                    setSlashActiveIndex(0);
                                  } else {
                                    setShowSlashMenu(false);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (showSlashMenu) {
                                    const filteredQuickReplies = quickReplies.filter(reply =>
                                      reply.shortcut.toLowerCase().includes(slashSearchQuery.toLowerCase())
                                    );
                                    if (e.key === 'ArrowDown') {
                                      e.preventDefault();
                                      setSlashActiveIndex(prev => (prev + 1) % Math.max(1, filteredQuickReplies.length));
                                      return;
                                    } else if (e.key === 'ArrowUp') {
                                      e.preventDefault();
                                      setSlashActiveIndex(prev => (prev - 1 + filteredQuickReplies.length) % Math.max(1, filteredQuickReplies.length));
                                      return;
                                    } else if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      if (filteredQuickReplies.length > 0) {
                                        const selected = filteredQuickReplies[slashActiveIndex];
                                        setTypingMessage((selected.message || '').slice(0, 4000));
                                      }
                                      setShowSlashMenu(false);
                                      return;
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      setShowSlashMenu(false);
                                      return;
                                    }
                                  }

                                  if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSendMessage(e);
                                  }
                                }}
                                disabled={isSendingMessage}
                              />
                              {typingMessage.length > 0 && (
                                <span
                                  style={{
                                    position: 'absolute',
                                    right: '10px',
                                    bottom: '10px',
                                    fontSize: '11px',
                                    fontWeight: typingMessage.length >= 3600 ? 600 : 500,
                                    color:
                                      typingMessage.length >= 4000
                                        ? '#dc2626'
                                        : typingMessage.length >= 3600
                                        ? '#d97706'
                                        : '#94a3b8',
                                    pointerEvents: 'none',
                                    userSelect: 'none',
                                    background: 'rgba(255,255,255,0.85)',
                                    padding: '1px 4px',
                                    borderRadius: '4px'
                                  }}
                                >
                                  {typingMessage.length}/4000
                                </span>
                              )}

                              {showSlashMenu && (() => {
                                const filteredQuickReplies = quickReplies.filter(reply =>
                                  reply.shortcut.toLowerCase().includes(slashSearchQuery.toLowerCase())
                                );
                                return (
                                  <div
                                    className="glass-panel slash-command-menu"
                                    style={{
                                      position: 'absolute',
                                      bottom: 'calc(100% + 8px)',
                                      left: 0,
                                      width: '100%',
                                      maxHeight: '200px',
                                      overflowY: 'auto',
                                      zIndex: 100,
                                      background: 'rgba(31, 41, 55, 0.98)',
                                      backdropFilter: 'blur(16px)',
                                      border: '1px solid rgba(255, 255, 255, 0.1)',
                                      borderRadius: '8px',
                                      boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.3), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
                                      padding: '6px'
                                    }}
                                  >
                                    <div style={{ padding: '6px 10px', fontSize: '11px', color: '#9ca3af', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', display: 'flex', justifyContent: 'space-between' }}>
                                      <span>Quick Replies (Use ↑↓ keys, Enter to insert)</span>
                                      <span style={{ cursor: 'pointer', color: '#ef4444' }} onClick={() => setShowSlashMenu(false)}>Close</span>
                                    </div>
                                    {filteredQuickReplies.length === 0 ? (
                                      <div style={{ padding: '12px 10px', fontSize: '13px', color: '#9ca3af', fontStyle: 'italic' }}>
                                        No quick replies matching "/{slashSearchQuery}"
                                      </div>
                                    ) : (
                                      filteredQuickReplies.map((reply, idx) => (
                                        <div
                                          key={reply._id}
                                          onClick={() => {
                                            setTypingMessage((reply.message || '').slice(0, 4000));
                                            setShowSlashMenu(false);
                                          }}
                                          style={{
                                            padding: '8px 12px',
                                            borderRadius: '6px',
                                            cursor: 'pointer',
                                            background: slashActiveIndex === idx ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
                                            border: slashActiveIndex === idx ? '1px solid rgba(56, 189, 248, 0.3)' : '1px solid transparent',
                                            color: slashActiveIndex === idx ? '#fff' : '#d1d5db',
                                            marginTop: '4px',
                                            transition: 'all 0.15s ease'
                                          }}
                                        >
                                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                            <span style={{ fontWeight: 'bold', color: '#38bdf8', background: 'rgba(56, 189, 248, 0.1)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>
                                              /{reply.shortcut}
                                            </span>
                                            <span style={{ fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, textAlign: 'left' }}>
                                              {reply.message}
                                            </span>
                                          </div>
                                        </div>
                                      ))
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                            <button
                              type="submit"
                              className="btn btn-primary"
                              disabled={(!typingMessage.trim() && !selectedFile) || isSendingMessage}
                            >
                              <Send size={16} />
                              <span>Send</span>
                            </button>
                          </form>
                        </>
                      );
                    })()}
                  </div>
                </>
              ) : (
                <div className="no-chat-selected">
                  <div className="no-chat-icon">
                    <MessageSquare size={32} />
                  </div>
                  <h3>No Chat Selected</h3>
                  <p>Select a contact from the sidebar or go to Contacts to start chatting.</p>
                </div>
              )}
            </div>

            {selectedContact && showContactInfoPanel && (
              <div className="contact-info-panel glass-panel">
                <div className="contact-info-header">
                  <h3>Contact Info</h3>
                  <button
                    onClick={() => setShowContactInfoPanel(false)}
                    className="modal-close"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="contact-info-body">
                  {/* Large Avatar & Main Details */}
                  <div className="contact-info-avatar-section">
                    <div className="contact-info-avatar-large">
                      {renderAvatarContent(selectedContact.name)}
                    </div>
                    <div className="contact-info-name">
                      {selectedContact.name}
                    </div>
                    <div className="contact-info-phone">
                      {selectedContact.phone}
                    </div>

                    {selectedContact.isSaved && (
                      <div className="tags-list" style={{ justifyContent: 'center', marginTop: '4px' }}>
                        {selectedContact.tags && selectedContact.tags.map((tag: string) => (
                          <span key={tag} className="badge badge-tag">{tag}</span>
                        ))}
                      </div>
                    )}
                  </div>

                  <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)', margin: '0' }} />

                  {/* Inline Form / Info Details */}
                  {isEditingContactInfo ? (
                    <form onSubmit={handleSaveContactSidebar} className="contact-info-section" style={{ gap: '16px' }}>
                      <div className="form-group" style={{ marginBottom: '0px' }}>
                        <label className="form-label" style={{ fontSize: '11px' }}>Name</label>
                        <input
                          type="text"
                          required
                          className="form-control"
                          placeholder="Contact Name"
                          value={editContactForm.name}
                          onChange={(e) => setEditContactForm(prev => ({ ...prev, name: e.target.value }))}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: '0px' }}>
                        <label className="form-label" style={{ fontSize: '11px' }}>Email</label>
                        <input
                          type="email"
                          className="form-control"
                          placeholder="email@example.com"
                          value={editContactForm.email}
                          onChange={(e) => setEditContactForm(prev => ({ ...prev, email: e.target.value }))}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: '0px' }}>
                        <label className="form-label" style={{ fontSize: '11px' }}>Tags (comma-separated)</label>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="customer, lead, vip"
                          value={editContactForm.tags}
                          onChange={(e) => setEditContactForm(prev => ({ ...prev, tags: e.target.value }))}
                        />
                      </div>

                      {/* Custom Attributes Editor */}
                      <div className="form-group" style={{ marginBottom: '0px' }}>
                        <label className="form-label" style={{ fontSize: '11px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>Custom Fields</span>
                          <button
                            type="button"
                            onClick={() => setCustomFields(prev => [...prev, { key: '', value: '' }])}
                            className="btn btn-secondary"
                            style={{ padding: '2px 8px', fontSize: '10px' }}
                          >
                            + Add Field
                          </button>
                        </label>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                          {customFields.map((field, idx) => (
                            <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                              <input
                                type="text"
                                className="form-control"
                                placeholder="Label"
                                value={field.key}
                                onChange={(e) => {
                                  const next = [...customFields];
                                  next[idx].key = e.target.value;
                                  setCustomFields(next);
                                }}
                                style={{ flex: 1, padding: '6px', fontSize: '12px' }}
                                required
                              />
                              <input
                                type="text"
                                className="form-control"
                                placeholder="Value"
                                value={field.value}
                                onChange={(e) => {
                                  const next = [...customFields];
                                  next[idx].value = e.target.value;
                                  setCustomFields(next);
                                }}
                                style={{ flex: 2, padding: '6px', fontSize: '12px' }}
                                required
                              />
                              <button
                                type="button"
                                onClick={() => setCustomFields(prev => prev.filter((_, i) => i !== idx))}
                                style={{ padding: '4px', background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}
                              >
                                <X size={14} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button type="submit" className="btn btn-primary" style={{ flexGrow: 1, padding: '8px 12px', fontSize: '13px' }}>
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setIsEditingContactInfo(false)}
                          style={{ flexGrow: 1, padding: '8px 12px', fontSize: '13px' }}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      {/* Quick Flags (Star and Action Needed) */}
                      {selectedContact.isSaved && (
                        <div style={{ display: 'flex', gap: '8px', margin: '0 0 16px 0' }}>
                          <button
                            type="button"
                            onClick={handleToggleStarred}
                            className="btn"
                            style={{
                              flex: 1,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              fontSize: '12px',
                              padding: '8px',
                              background: selectedContact.isStarred ? 'rgba(234, 179, 8, 0.12)' : '#ffffff',
                              color: selectedContact.isStarred ? '#b45309' : 'var(--text-main, #1e293b)',
                              border: selectedContact.isStarred ? '1px solid rgba(234, 179, 8, 0.4)' : '1px solid rgba(0,0,0,0.12)',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontWeight: 500
                            }}
                          >
                            <Star size={14} fill={selectedContact.isStarred ? '#eab308' : 'none'} color="#eab308" />
                            <span>{selectedContact.isStarred ? 'Starred' : 'Star'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleToggleNeedsAction}
                            className="btn"
                            style={{
                              flex: 1,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              fontSize: '12px',
                              padding: '8px',
                              background: selectedContact.needsAction ? 'rgba(239, 68, 68, 0.12)' : '#ffffff',
                              color: selectedContact.needsAction ? '#b91c1c' : 'var(--text-main, #1e293b)',
                              border: selectedContact.needsAction ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid rgba(0,0,0,0.12)',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontWeight: 500
                            }}
                          >
                            <Flag size={14} fill={selectedContact.needsAction ? '#ef4444' : 'none'} color="#ef4444" />
                            <span>{selectedContact.needsAction ? 'Needs Action' : 'Action Needed'}</span>
                          </button>
                        </div>
                      )}
                      {/* WhatsApp Calling Permission Card */}
                      <div style={{
                        marginTop: '16px',
                        padding: '14px',
                        background: selectedContact.callPermission?.status === 'GRANTED'
                          ? 'rgba(16, 185, 129, 0.08)'
                          : selectedContact.callPermission?.status === 'DECLINED'
                          ? 'rgba(239, 68, 68, 0.08)'
                          : selectedContact.callPermission?.status === 'REQUEST_SENT'
                          ? 'rgba(59, 130, 246, 0.08)'
                          : 'rgba(0,0,0,0.03)',
                        border: selectedContact.callPermission?.status === 'GRANTED'
                          ? '1px solid rgba(16, 185, 129, 0.3)'
                          : selectedContact.callPermission?.status === 'DECLINED'
                          ? '1px solid rgba(239, 68, 68, 0.3)'
                          : selectedContact.callPermission?.status === 'REQUEST_SENT'
                          ? '1px solid rgba(59, 130, 246, 0.3)'
                          : '1px solid rgba(0,0,0,0.08)',
                        borderRadius: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            color: selectedContact.callPermission?.status === 'GRANTED' ? '#059669' : '#475569',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px'
                          }}>
                            <Phone size={13} />
                            WhatsApp Calling
                          </span>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: '12px',
                            background: selectedContact.callPermission?.status === 'GRANTED'
                              ? '#d1fae5'
                              : selectedContact.callPermission?.status === 'DECLINED'
                              ? '#fee2e2'
                              : selectedContact.callPermission?.status === 'REQUEST_SENT'
                              ? '#dbeafe'
                              : '#f1f5f9',
                            color: selectedContact.callPermission?.status === 'GRANTED'
                              ? '#065f46'
                              : selectedContact.callPermission?.status === 'DECLINED'
                              ? '#991b1b'
                              : selectedContact.callPermission?.status === 'REQUEST_SENT'
                              ? '#1e40af'
                              : '#475569'
                          }}>
                            {selectedContact.callPermission?.status || 'NOT REQUESTED'}
                          </span>
                        </div>

                        <p style={{ margin: 0, fontSize: '11px', color: '#64748b', lineHeight: 1.4 }}>
                          {selectedContact.callPermission?.status === 'GRANTED'
                            ? `Customer accepted calling permission on ${selectedContact.callPermission.respondedAt ? new Date(selectedContact.callPermission.respondedAt).toLocaleDateString() : 'recent date'}. You can initiate WhatsApp voice calls directly.`
                            : selectedContact.callPermission?.status === 'REQUEST_SENT'
                            ? `Permission request sent on ${selectedContact.callPermission.requestedAt ? new Date(selectedContact.callPermission.requestedAt).toLocaleTimeString() : 'recent time'}. Awaiting customer response.`
                            : selectedContact.callPermission?.status === 'DECLINED'
                            ? 'Customer declined WhatsApp calling permission. Request permission again before placing a call.'
                            : 'Meta Cloud API requires customer permission before business-initiated calls can be placed.'}
                        </p>

                        <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
                          {selectedContact.callPermission?.status === 'GRANTED' ? (
                            <button
                              type="button"
                              onClick={() => handleInitiateWhatsAppCall(selectedContact.phone)}
                              disabled={isInitiatingWhatsAppCallLoading}
                              className="btn btn-primary"
                              style={{
                                flex: 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                fontSize: '12px',
                                padding: '7px 10px',
                                borderRadius: '6px',
                                background: '#10b981',
                                border: 'none',
                                color: '#ffffff',
                                cursor: 'pointer',
                                fontWeight: 500
                              }}
                            >
                              <Phone size={13} />
                              {isInitiatingWhatsAppCallLoading ? 'Calling...' : 'Call Customer'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleOpenCallPermissionModal}
                              className="btn btn-secondary"
                              style={{
                                flex: 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                fontSize: '12px',
                                padding: '7px 10px',
                                borderRadius: '6px',
                                background: '#ffffff',
                                border: '1px solid rgba(0,0,0,0.12)',
                                color: 'var(--text-main, #1e293b)',
                                cursor: 'pointer',
                                fontWeight: 500
                              }}
                            >
                              <Phone size={13} />
                              {selectedContact.callPermission?.status === 'REQUEST_SENT' ? 'Resend Permission Request' : 'Request Call Permission'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Live Chat Pause Automation / Human Takeover */}
                      <div style={{
                        marginTop: '16px',
                        padding: '12px',
                        background: selectedContact.automationPaused ? 'rgba(59, 130, 246, 0.08)' : 'rgba(0,0,0,0.03)',
                        border: selectedContact.automationPaused ? '1px solid rgba(59, 130, 246, 0.25)' : '1px solid rgba(0,0,0,0.08)',
                        borderRadius: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '11px', fontWeight: 600, color: selectedContact.automationPaused ? '#2563eb' : 'var(--text-muted, #64748b)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            💬 Human Takeover
                          </span>
                          <label className="switch" style={{ position: 'relative', display: 'inline-block', width: '34px', height: '20px', margin: 0 }}>
                            <input
                              type="checkbox"
                              checked={!!selectedContact.automationPaused}
                              onChange={async (e) => {
                                const checked = e.target.checked;
                                try {
                                  const res = await fetch(`${API_BASE}/contacts/${selectedContact._id}`, {
                                    method: 'PUT',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      'Authorization': `Bearer ${token}`
                                    },
                                    body: JSON.stringify({ automationPaused: checked })
                                  });
                                  if (res.ok) {
                                    const updatedContact = await res.json();
                                    setSelectedContact(prev => prev ? { ...prev, automationPaused: updatedContact.automationPaused } : null);
                                    setActiveChats(prev => prev.map(c => c._id === selectedContact._id ? { ...c, automationPaused: updatedContact.automationPaused } : c));
                                    setContacts(prev => prev.map(c => c._id === selectedContact._id ? { ...c, automationPaused: updatedContact.automationPaused } : c));
                                    showToastMsg(checked ? 'Automation paused. Live Chat active.' : 'Automation resumed.', 'success');
                                  } else {
                                    showToastMsg('Failed to update takeover status', 'error');
                                  }
                                } catch (err: any) {
                                  showToastMsg(err.message || 'Failed to update takeover status', 'error');
                                }
                              }}
                              style={{ opacity: 0, width: 0, height: 0 }}
                            />
                            <span className="slider round" style={{
                              position: 'absolute',
                              cursor: 'pointer',
                              top: 0, left: 0, right: 0, bottom: 0,
                              backgroundColor: selectedContact.automationPaused ? '#3b82f6' : '#4b5563',
                              borderRadius: '20px',
                              transition: '0.4s'
                            }}>
                              <span style={{
                                position: 'absolute',
                                content: '""',
                                height: '14px', width: '14px',
                                left: selectedContact.automationPaused ? '17px' : '3px',
                                bottom: '3px',
                                backgroundColor: 'white',
                                borderRadius: '50%',
                                transition: '0.4s'
                              }} />
                            </span>
                          </label>
                        </div>
                        <p style={{ margin: 0, fontSize: '10.5px', color: '#9ca3af', lineHeight: 1.4 }}>
                          {selectedContact.automationPaused
                            ? 'AI Agent & Chatbot flows are paused for this contact. You are now chatting live.'
                            : 'Pause automated reply flows to take over and chat live with this customer.'}
                        </p>
                      </div>

                      {/* Agent Assignment Selection */}
                      {currentUser?.role === 'user' && (
                        <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <label style={{ fontSize: '11px', fontWeight: 600, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            Assign To Agent
                          </label>
                          <CustomDropdown
                            value={selectedContact.assignedAgentId || ''}
                            onChange={async (e: any) => {
                              const newAgentId = e.target.value || null;
                              try {
                                const res = await fetch(`${API_BASE}/contacts/${selectedContact._id}`, {
                                  method: 'PUT',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    'Authorization': `Bearer ${token}`
                                  },
                                  body: JSON.stringify({ assignedAgentId: newAgentId })
                                });
                                if (res.ok) {
                                  const updatedContact = await res.json();
                                  setSelectedContact(prev => prev ? { ...prev, assignedAgentId: updatedContact.assignedAgentId } : null);
                                  setActiveChats(prev => prev.map(c => c._id === selectedContact._id ? { ...c, assignedAgentId: updatedContact.assignedAgentId } : c));
                                  setContacts(prev => prev.map(c => c._id === selectedContact._id ? { ...c, assignedAgentId: updatedContact.assignedAgentId } : c));
                                  showToastMsg('Agent assigned successfully', 'success');
                                } else {
                                  showToastMsg('Failed to assign agent', 'error');
                                }
                              } catch (err: any) {
                                showToastMsg(err.message || 'Failed to update assignment', 'error');
                              }
                            }}
                            options={[
                              { value: '', label: 'Unassigned' },
                              ...teamMembers.map((agent: any) => ({
                                value: agent._id,
                                label: agent.name
                              }))
                            ]}
                            style={{
                              width: '100%',
                              background: '#ffffff',
                              border: '1px solid rgba(0,0,0,0.12)',
                              borderRadius: '8px',
                              color: 'var(--text-main, #1e293b)',
                              padding: '8px 12px',
                              fontSize: '13px'
                            }}
                          />
                        </div>
                      )}

                      {/* Read Only Status/About & Email */}
                      <div className="contact-info-section">
                        <span className="contact-info-section-label">About</span>
                        <div className="contact-info-section-content" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <span style={{ flexGrow: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'normal', wordBreak: 'break-word' }}>
                            {contactInfoAbout}
                          </span>
                          {selectedContact.isSaved && (
                            <button
                              type="button"
                              onClick={() => {
                                const newAbout = window.prompt('Update status / about:', contactInfoAbout);
                                if (newAbout !== null) {
                                  setContactInfoAbout(newAbout);
                                  handleSaveNotesAndAbout(contactInfoNotes, newAbout);
                                }
                              }}
                              className="action-btn"
                              style={{ width: '24px', height: '24px', padding: '0', border: 'none', background: 'none', cursor: 'pointer', flexShrink: 0 }}
                              title="Edit status"
                            >
                              <Edit size={12} />
                            </button>
                          )}
                        </div>
                      </div>

                      {selectedContact.isSaved && selectedContact.email && (
                        <div className="contact-info-section">
                          <span className="contact-info-section-label">Email</span>
                          <div className="contact-info-section-content" style={{ wordBreak: 'break-all' }}>{selectedContact.email}</div>
                        </div>
                      )}

                      {/* Custom Attributes (Read-only) */}
                      {selectedContact.isSaved && selectedContact.customAttributes && Object.keys(selectedContact.customAttributes).length > 0 && (
                        <div className="contact-info-section">
                          <span className="contact-info-section-label">Custom Fields</span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                            {Object.entries(selectedContact.customAttributes).map(([key, val]) => (
                              <div
                                key={key}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  background: 'rgba(0, 0, 0, 0.03)',
                                  border: '1px solid rgba(0, 0, 0, 0.06)',
                                  padding: '8px 12px',
                                  borderRadius: '6px',
                                  fontSize: '13px'
                                }}
                              >
                                <span style={{ color: 'var(--text-muted, #64748b)', fontWeight: '500' }}>{key}</span>
                                <span style={{ color: 'var(--text-main, #1e293b)' }}>{val as string}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Notes Section (Autosave to DB on Blur) */}
                      <div className="contact-info-section">
                        <span className="contact-info-section-label">Customer Notes</span>
                        {selectedContact.isSaved ? (
                          <textarea
                            className="contact-info-notes-textarea"
                            placeholder="Add private notes about this customer..."
                            value={contactInfoNotes}
                            onChange={(e) => setContactInfoNotes(e.target.value)}
                            onBlur={() => handleSaveNotesAndAbout(contactInfoNotes, contactInfoAbout)}
                          />
                        ) : (
                          <div className="contact-info-section-content" style={{ color: '#9ca3af', fontSize: '12px', fontStyle: 'italic' }}>
                            Add this contact to save notes
                          </div>
                        )}
                      </div>

                      {/* Export Actions Section */}
                      <div className="contact-info-section" style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                        <span className="contact-info-section-label">Export & Actions</span>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleExportExcel([selectedContact], `contact_${selectedContact.phone}.xlsx`)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '8px',
                            fontSize: '13px',
                            padding: '8px 12px',
                            width: '100%',
                            background: '#ffffff',
                            border: '1px solid rgba(0, 0, 0, 0.12)',
                            color: 'var(--text-main, #1e293b)'
                          }}
                        >
                          <FileText size={14} />
                          <span>Export Contact Excel</span>
                        </button>

                        {selectedContact.isSaved && selectedContact.tags && selectedContact.tags.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                            {selectedContact.tags.map(tag => (
                              <button
                                key={tag}
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => {
                                  const matching = contacts.filter(c => c.tags && c.tags.includes(tag));
                                  handleExportExcel(matching, `contacts_tag_${tag}.xlsx`);
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '8px',
                                  fontSize: '12px',
                                  padding: '6px 12px',
                                  width: '100%',
                                  opacity: 0.85
                                }}
                              >
                                <Users size={12} style={{ marginRight: '4px' }} />
                                <span>Export all "{tag}" leads</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Editing Button / Add Contact Button */}
                      <div className="contact-info-actions">
                        {selectedContact.isSaved ? (
                          <button
                            onClick={() => setIsEditingContactInfo(true)}
                            className="btn btn-secondary"
                            style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', padding: '8px 12px' }}
                          >
                            <Edit size={14} />
                            <span>Edit Contact Info</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => setIsEditingContactInfo(true)}
                            className="btn btn-primary"
                            style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', padding: '8px 12px' }}
                          >
                            <UserPlus size={14} />
                            <span>Add to Contacts</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)', margin: '0' }} />

                  {/* Destructive Actions */}
                  <div className="contact-info-actions" style={{ gap: '12px' }}>
                    <button
                      onClick={handleClearChat}
                      className="btn btn-secondary"
                      style={{ color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.2)', fontSize: '13px', padding: '8px 12px' }}
                    >
                      <Trash2 size={14} style={{ color: '#ef4444' }} />
                      <span>Clear Chat History</span>
                    </button>

                    {selectedContact.isSaved && (
                      <button
                        onClick={() => {
                          showConfirmModal({
                            message: 'Are you sure you want to delete this contact? (Their conversation chat history will be preserved).',
                            onConfirm: () => handleDeleteContact(selectedContact._id),
                            type: 'danger',
                            confirmText: 'Delete Contact'
                          });
                        }}
                        className="btn btn-danger"
                        style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#ef4444', fontSize: '13px', padding: '8px 12px' }}
                      >
                        <Trash2 size={14} />
                        <span>Delete Contact</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* --- 1.5 TEAM CHATS VIEW --- */}
        {activeTab === 'team-chats' && currentUser?.featuresEnabled?.teamManagement !== false && (
          <div className="page-view inbox-view" style={{ padding: 0, height: '100%', width: '100%', overflow: 'hidden' }}>
            <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading team chats...</div>}>
              <TeamChatsPanel
                token={token}
                currentUser={currentUser}
                socket={socketRef.current}
                showToastMsg={showToastMsg}
                onStartCall={handleStartTeamCall}
                onJoinCall={handleJoinTeamCall}
              />
            </React.Suspense>
          </div>
        )}

        {/* --- 1.6 WHATSAPP GROUPS VIEW --- */}
        {activeTab === 'groups' && currentUser?.featuresEnabled?.groups === true && (
          <div className="page-view inbox-view" style={{ padding: 0, height: '100%', width: '100%', overflow: 'hidden' }}>
            <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading groups...</div>}>
              <GroupsPanel
                token={token || ''}
                currentUser={currentUser}
                API_BASE={API_BASE}
                socket={socketRef.current}
                showToastMsg={showToastMsg}
                templates={templates}
              />
            </React.Suspense>
          </div>
        )}

        {/* --- 2. CONTACTS VIEW --- */}
        {activeTab === 'contacts' && (
          <div className="page-view contacts-page-view">
            <div className="page-header">
              <h1>Contacts Management</h1>
              <p>Add, edit, or delete your WhatsApp customers and open direct chats.</p>
            </div>

            <div className="contacts-header-actions">
              {/* Row 1: Search Bar */}
              <div className="search-bar contacts-search-bar">
                <Search size={18} color="#9ca3af" />
                <input
                  type="text"
                  placeholder="Search contacts..."
                  value={searchContactQuery}
                  onChange={(e) => {
                    setSearchContactQuery(e.target.value);
                  }}
                />
              </div>

              {/* Row 2: Dropdowns Row */}
              <div className="contacts-dropdowns-row">
                <CustomDropdown
                  value={selectedContactTagFilter}
                  onChange={(e) => {
                    setSelectedContactTagFilter(e.target.value);
                  }}
                  options={[
                    { value: '', label: 'All Tags' },
                    ...allContactTags.map(tag => ({ value: tag, label: tag }))
                  ]}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#fff',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#0f382c',
                    width: '100%',
                    height: '42px'
                  }}
                />

                <CustomDropdown
                  value={assignedAgentFilter}
                  onChange={(e) => {
                    setAssignedAgentFilter(e.target.value);
                  }}
                  options={
                    currentUser?.role === 'agent'
                      ? [
                        { value: 'me', label: 'Assigned to Me' },
                        { value: 'all', label: 'All Workspace Contacts' },
                        { value: 'unassigned', label: 'Unassigned Contacts' }
                      ]
                      : [
                        { value: 'all', label: 'All Contacts (Assignee)' },
                        { value: 'unassigned', label: 'Unassigned Contacts' },
                        ...teamMembers.map((agent: any) => ({
                          value: agent._id,
                          label: `Assigned to: ${agent.name}`
                        }))
                      ]
                  }
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#fff',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#0f382c',
                    width: '100%',
                    height: '42px'
                  }}
                />

                {/* Custom Field Filter Popover Dropdown (Right beside All Tags & All Contacts) */}
                <CustomFieldFilterBar
                  isPopover={true}
                  availableKeys={allDiscoveredKeys}
                  selectedKey={contactCustomFieldKey}
                  onKeyChange={setContactCustomFieldKey}
                  value={contactCustomFieldValue}
                  onValueChange={setContactCustomFieldValue}
                  groupByKey={contactGroupByField}
                  onGroupByChange={setContactGroupByField}
                  onReset={() => {
                    setContactCustomFieldKey('');
                    setContactCustomFieldValue('');
                    setContactGroupByField('');
                  }}
                  totalMatches={filteredContacts.length}
                  tags={allContactTags}
                  title="Custom Field"
                />
              </div>

              {/* Row 3: Action Buttons Row */}
              <div className="contacts-buttons-row">
                {selectedContactIds.length > 0 && (
                  <button
                    className="btn btn-danger bulk-delete-btn"
                    onClick={() => {
                      showConfirmModal({
                        message: `Are you sure you want to delete the ${selectedContactIds.length} selected contacts? (Their conversation chat history will be preserved).`,
                        onConfirm: handleBulkDeleteContacts,
                        type: 'danger',
                        confirmText: 'Delete Contacts'
                      });
                    }}
                    style={{ display: 'flex', alignItems: 'center', height: '42px' }}
                  >
                    <Trash2 size={16} />
                    <span className="btn-text">Delete ({selectedContactIds.length})</span>
                  </button>
                )}

                <button
                  className="btn btn-secondary contact-action-btn export-btn"
                  onClick={() => handleExportAllContacts(`contacts_${selectedContactTagFilter || 'all'}.xlsx`)}
                  disabled={isExportingContacts || (contactsPagination.total === 0 && contacts.length === 0)}
                  style={{ height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  title="Export All Contacts (All Stored in Database)"
                >
                  {isExportingContacts ? <RefreshCw size={18} className="spin" /> : <Download size={18} />}
                  <span className="btn-text">{isExportingContacts ? 'Exporting...' : 'Export'}</span>
                </button>

                <button
                  className="btn btn-secondary contact-action-btn import-btn"
                  onClick={() => setIsImportModalOpen(true)}
                  style={{ height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  title="Import Contacts"
                >
                  <Upload size={18} />
                  <span className="btn-text">Import</span>
                </button>

                <button
                  className="btn btn-primary contact-action-btn add-btn"
                  onClick={() => handleOpenContactModal()}
                  style={{ height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <UserPlus size={18} />
                  <span>Add Contact</span>
                </button>
              </div>
            </div>

            <div className="contacts-table-container glass-panel">
              <table className="contacts-table">
                <thead>
                  <tr>
                    <th style={{ width: '40px', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={filteredContacts.length > 0 && filteredContacts.every(c => selectedContactIds.includes(c._id))}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedContactIds(prev => {
                              const newIds = [...prev];
                              filteredContacts.forEach(c => {
                                if (!newIds.includes(c._id)) {
                                  newIds.push(c._id);
                                }
                              });
                              return newIds;
                            });
                          } else {
                            const filteredIds = filteredContacts.map(c => c._id);
                            setSelectedContactIds(prev => prev.filter(id => !filteredIds.includes(id)));
                          }
                        }}
                        style={{ accentColor: 'var(--accent-primary)', width: '16px', height: '16px', cursor: 'pointer', verticalAlign: 'middle' }}
                      />
                    </th>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Tags</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredContacts.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: '#9ca3af' }}>
                        No contacts found. Click "Add Contact" to create one.
                      </td>
                    </tr>
                  ) : (() => {
                    const renderContactTableRow = (contact: Contact) => (
                      <tr key={contact._id}>
                        <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                          <input
                            type="checkbox"
                            checked={selectedContactIds.includes(contact._id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedContactIds(prev => [...prev, contact._id]);
                              } else {
                                setSelectedContactIds(prev => prev.filter(id => id !== contact._id));
                              }
                            }}
                            style={{ accentColor: 'var(--accent-primary)', width: '16px', height: '16px', cursor: 'pointer', verticalAlign: 'middle' }}
                          />
                        </td>
                        <td>
                          <div className="contact-name-cell">
                            <div className="contact-initials">
                              {renderAvatarContent(contact.name)}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <span style={{ fontWeight: 600 }}>{contact.name}</span>
                              {/* Only show custom attributes when a custom field filter or grouping is active */}
                              {(contactCustomFieldKey || contactCustomFieldValue || contactGroupByField) && contact.customAttributes && (() => {
                                const attrs = contact.customAttributes instanceof Map ? Object.fromEntries(contact.customAttributes) : contact.customAttributes;
                                const activeKey = contactCustomFieldKey || (contactGroupByField !== '__tags__' ? contactGroupByField : '');
                                const entriesToShow = activeKey
                                  ? Object.entries(attrs).filter(([k]) => k.toLowerCase() === activeKey.toLowerCase())
                                  : Object.entries(attrs);

                                if (entriesToShow.length === 0) return null;

                                return (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '2px' }}>
                                    {entriesToShow.map(([k, v]) => {
                                      if (!v) return null;
                                      return (
                                        <span
                                          key={k}
                                          style={{
                                            fontSize: '10px',
                                            padding: '1px 5px',
                                            borderRadius: '4px',
                                            background: 'rgba(37, 211, 102, 0.15)',
                                            border: '1px solid rgba(37, 211, 102, 0.35)',
                                            color: '#15803d',
                                            fontWeight: 600
                                          }}
                                        >
                                          <strong>{k}:</strong> {String(v)}
                                        </span>
                                      );
                                    })}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </td>
                        <td>{contact.phone}</td>
                        <td>{contact.email || '-'}</td>
                        <td>
                          <div className="tags-list">
                            {contact.tags && contact.tags.map((tag, idx) => (
                              <span key={idx} className="badge badge-tag">{tag}</span>
                            ))}
                          </div>
                        </td>
                        <td>
                          <div className="actions-cell">
                            <button
                              className="action-btn btn-chat"
                              title="Start Direct Chat"
                              onClick={() => handleStartDirectChat(contact)}
                            >
                              <MessageSquare size={16} />
                            </button>
                            <button
                              className="action-btn btn-edit"
                              title="Edit Contact"
                              onClick={() => handleOpenContactModal(contact)}
                            >
                              <Edit size={16} />
                            </button>
                            <button
                              className="action-btn btn-delete"
                              title="Delete Contact"
                              onClick={() => handleDeleteContact(contact._id)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );

                    if (groupedContacts) {
                      return Object.entries(groupedContacts).map(([groupName, groupContacts]) => {
                        const isCollapsed = collapsedContactGroups[groupName];
                        return (
                          <React.Fragment key={groupName}>
                            <tr
                              onClick={() => setCollapsedContactGroups(prev => ({ ...prev, [groupName]: !prev[groupName] }))}
                              style={{
                                background: 'rgba(255, 255, 255, 0.04)',
                                cursor: 'pointer',
                                userSelect: 'none'
                              }}
                            >
                              <td colSpan={6} style={{ padding: '8px 16px', background: 'rgba(255, 255, 255, 0.03)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    {isCollapsed ? <ChevronRight size={14} color="#9ca3af" /> : <ChevronDown size={14} color="#9ca3af" />}
                                    <Layers size={14} color="var(--accent-primary, #06b6d4)" />
                                    <span style={{ fontWeight: 600, fontSize: '13px', color: '#f3f4f6' }}>
                                      {contactGroupByField === '__tags__' ? 'Tag: ' : `${contactGroupByField}: `}
                                      <strong style={{ color: 'var(--accent-primary, #06b6d4)' }}>{groupName}</strong>
                                    </span>
                                  </div>
                                  <span style={{ fontSize: '11px', background: 'rgba(255, 255, 255, 0.1)', color: '#9ca3af', padding: '2px 8px', borderRadius: '10px' }}>
                                    {groupContacts.length} {groupContacts.length === 1 ? 'contact' : 'contacts'}
                                  </span>
                                </div>
                              </td>
                            </tr>
                            {!isCollapsed && groupContacts.map(contact => renderContactTableRow(contact))}
                          </React.Fragment>
                        );
                      });
                    }

                    return filteredContacts.map(contact => renderContactTableRow(contact));
                  })()}
                </tbody>
              </table>

              {/* Sentinel element for infinite scroll auto-loading */}
              <div ref={contactsObserverTarget} style={{ minHeight: '20px' }}>
                {isLoadingContacts && (
                  <div style={{ padding: '12px', textAlign: 'center', color: 'var(--accent-primary)', fontSize: '13px', background: 'rgba(255, 255, 255, 0.02)', borderTop: '1px solid rgba(255, 255, 255, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                    <div className="spinner-border text-primary" style={{ width: '16px', height: '16px', border: '2px solid var(--accent-primary)', borderRightColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }}></div>
                    <span>Loading contacts...</span>
                  </div>
                )}
              </div>

              {/* Contacts Status Info Footer (Auto-load / Infinite Scroll) */}
              {contactsPagination.total > 0 && (
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '14px 20px',
                  borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                  background: 'rgba(0, 0, 0, 0.25)',
                  flexWrap: 'wrap',
                  gap: '12px'
                }}>
                  <div style={{ fontSize: '13px', color: '#9ca3af' }}>
                    Showing <strong style={{ color: '#e5e7eb' }}>{filteredContacts.length}</strong> of <strong style={{ color: '#e5e7eb' }}>{contactsPagination.total}</strong> contacts
                  </div>
                  <div style={{ fontSize: '12px', color: '#6b7280', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {contactsPagination.hasMore ? (
                      <span>Scroll down to auto-load more</span>
                    ) : (
                      <span style={{ color: '#10b981', fontWeight: 500 }}>✓ All contacts loaded</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* --- 3. TEMPLATES VIEW --- */}
        {activeTab === 'templates' && currentUser?.featuresEnabled?.templates !== false && (
          <div className="page-view templates-view animate-fade-in">
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1>CRM Message Templates</h1>
                <p>Create and submit high-converting message templates to Meta for real-time customer engagement.</p>
              </div>
              <div style={{ display: 'flex', gap: '12px' }}>
                <button
                  className="btn btn-secondary"
                  onClick={handleSyncTemplates}
                  disabled={isSyncingTemplates}
                  title="Manual status sync with Meta Registry"
                >
                  {isSyncingTemplates ? 'Syncing...' : 'Sync Status'}
                </button>
                <button className="btn btn-primary" onClick={() => handleOpenTemplateModal(null)}>
                  <UserPlus size={18} style={{ marginRight: '8px' }} />
                  <span>Create Template</span>
                </button>
              </div>
            </div>

            {/* Template Search & Filter Tabs */}
            <div className="glass-panel" style={{ padding: '16px', marginBottom: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                {/* Search Bar */}
                <div className="search-bar" style={{ flex: '1', minWidth: '240px' }}>
                  <Search size={18} color="#9ca3af" />
                  <input
                    type="text"
                    placeholder="Search templates by name..."
                    value={searchTemplateQuery}
                    onChange={(e) => setSearchTemplateQuery(e.target.value)}
                  />
                </div>

                {/* Filter Tabs */}
                <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
                  {(['explore', 'all', 'approved', 'pending', 'draft', 'rejected'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setActiveTemplateTab(tab)}
                      className={`btn ${activeTemplateTab === tab ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '6px 12px', fontSize: '12px', borderRadius: '20px', textTransform: 'capitalize', display: 'flex', alignItems: 'center', flexShrink: 0, whiteSpace: 'nowrap' }}
                    >
                      {getTabIcon(tab)}
                      <span style={{ marginLeft: '6px' }}>{tab === 'explore' ? 'Explore Templates' : tab}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '0px', overflow: 'hidden', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              {(() => {
                if (activeTemplateTab === 'explore') {
                  const filteredPredefined = predefinedTemplates.filter(t =>
                    t.name.toLowerCase().includes(searchTemplateQuery.toLowerCase()) ||
                    t.body.toLowerCase().includes(searchTemplateQuery.toLowerCase())
                  );

                  if (filteredPredefined.length === 0) {
                    return (
                      <div style={{ padding: '48px', textAlign: 'center', color: '#9ca3af' }}>
                        <p style={{ marginBottom: '16px' }}>No pre-defined templates found matching the selection.</p>
                      </div>
                    );
                  }

                  return (
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                      gap: '20px',
                      padding: '20px',
                      background: 'rgba(255, 255, 255, 0.02)',
                      overflowY: 'auto',
                      flex: 1
                    }}>
                      {filteredPredefined.map(pt => (
                        <div
                          key={pt._id}
                          className="glass-panel"
                          style={{
                            padding: '16px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '12px',
                            position: 'relative',
                            background: '#ffffff',
                            border: '1px solid rgba(0, 0, 0, 0.12)',
                            borderRadius: '12px',
                            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.05)',
                            minHeight: '220px',
                            justifyContent: 'space-between'
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main, #1e293b)', margin: 0, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '170px' }} title={pt.name}>
                                {pt.name}
                              </h3>
                              <span className="badge" style={{ fontSize: '9px', background: 'rgba(30, 77, 59, 0.1)', color: 'var(--accent-primary, #1e4d3b)', border: '1px solid rgba(30, 77, 59, 0.2)' }}>
                                {pt.header?.type || pt.type || 'TEXT'}
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: '6px', marginTop: '6px', marginBottom: '8px' }}>
                              <span className="badge badge-tag" style={{ fontSize: '9px' }}>
                                {pt.category}
                              </span>
                              <span className="badge badge-tag" style={{ fontSize: '9px' }}>
                                {pt.language}
                              </span>
                            </div>
                            <p style={{
                              fontSize: '12px',
                              color: 'var(--text-muted, #475569)',
                              margin: 0,
                              lineHeight: '1.4',
                              display: '-webkit-box',
                              WebkitLineClamp: 3,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}>
                              {pt.body}
                            </p>
                          </div>

                          <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '12px', flexShrink: 0 }}>
                            <button
                              className="btn btn-secondary"
                              style={{ flex: 1, padding: '8px 12px', fontSize: '12px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1e293b', background: '#ffffff', border: '1px solid rgba(0,0,0,0.15)', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
                              onClick={() => {
                                const vars = parseVariables(pt.body || '');
                                setPreviewTemplate(pt);
                                setPreviewSamples(Array(vars.length).fill(''));
                                setIsPreviewModalOpen(true);
                              }}
                            >
                              Preview
                            </button>
                            <button
                              className="btn btn-primary"
                              style={{ flex: 1, padding: '8px 12px', fontSize: '12px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', background: 'var(--accent-primary, #1e4d3b)', border: 'none', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
                              onClick={() => handleSelectPredefinedTemplate(pt)}
                            >
                              Review & Submit
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                }

                // Filter and search templates
                const filtered = templates.filter(t => {
                  const matchSearch = t.name.toLowerCase().includes(searchTemplateQuery.toLowerCase());
                  if (!matchSearch) return false;

                  if (activeTemplateTab === 'all') return true;
                  return t.status?.toLowerCase() === activeTemplateTab;
                });

                if (filtered.length === 0) {
                  return (
                    <div style={{ padding: '48px', textAlign: 'center', color: '#9ca3af' }}>
                      <p style={{ marginBottom: '16px' }}>No templates found matching the selection.</p>
                      <button className="btn btn-secondary" onClick={() => handleOpenTemplateModal(null)}>
                        Create Template
                      </button>
                    </div>
                  );
                }

                return (
                  <div className="contacts-table-container">
                    <table className="contacts-table">
                      <thead>
                        <tr>
                          <th>Template Name & Info</th>
                          <th>Type / Header</th>
                          <th>Status</th>
                          <th>Quality Health</th>
                          <th>Created Date</th>
                          <th style={{ width: '120px' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map(template => (
                          <tr key={template._id}>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <span style={{ fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>{template.name}</span>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                  <span className="badge badge-tag" style={{ fontSize: '10px', background: 'rgba(99, 102, 241, 0.2)', color: '#818cf8' }}>
                                    {template.category || 'MARKETING'}
                                  </span>
                                  <span className="badge badge-tag" style={{ fontSize: '10px' }}>
                                    {template.language || 'en_US'}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <span style={{ fontSize: '13px', color: 'var(--text-main, #1e293b)' }}>{template.type || 'TEXT'}</span>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted, #475569)' }}>Header: {template.header?.type || 'NONE'}</span>
                              </div>
                            </td>
                            <td>
                              <span
                                className="badge"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '4px 8px',
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  background: template.status === 'APPROVED' ? 'rgba(16, 185, 129, 0.2)' :
                                    template.status === 'REJECTED' ? 'rgba(239, 68, 68, 0.2)' :
                                      template.status === 'PENDING' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(156, 163, 175, 0.2)',
                                  color: template.status === 'APPROVED' ? '#34d399' :
                                    template.status === 'REJECTED' ? '#f87171' :
                                      template.status === 'PENDING' ? '#fbbf24' : '#d1d5db'
                                }}
                              >
                                {template.status === 'APPROVED' && <Check size={12} />}
                                {template.status || 'PENDING'}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span
                                  style={{
                                    width: '8px',
                                    height: '8px',
                                    borderRadius: '50%',
                                    background: template.health === 'HIGH' ? '#10b981' :
                                      template.health === 'MEDIUM' ? '#f59e0b' :
                                        template.health === 'LOW' ? '#ef4444' : '#9ca3af'
                                  }}
                                />
                                <span style={{ fontSize: '12px', color: 'var(--text-muted, #475569)', textTransform: 'capitalize' }}>
                                  {template.health?.toLowerCase() || 'unknown'}
                                </span>
                              </div>
                            </td>
                            <td>
                              <span style={{ color: 'var(--text-muted, #475569)', fontSize: '12px' }}>
                                {new Date(template.createdAt).toLocaleDateString()}
                              </span>
                            </td>
                            <td>
                              <div className="actions-cell">
                                <button
                                  className="action-btn"
                                  title="View Template Insights"
                                  style={{ color: '#3b82f6', borderColor: 'rgba(59, 130, 246, 0.3)' }}
                                  onClick={() => setInsightsTemplate(template)}
                                >
                                  <BarChart2 size={16} />
                                </button>
                                <button
                                  className="action-btn btn-edit"
                                  title="Edit Template Locally"
                                  onClick={() => handleOpenTemplateModal(template)}
                                >
                                  <Edit size={16} />
                                </button>
                                <button
                                  className="action-btn btn-delete"
                                  title="Delete Template"
                                  onClick={() => handleDeleteTemplate(template._id)}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* Template Insights Modal */}
        {insightsTemplate && (
          <React.Suspense fallback={null}>
            <TemplateInsightsModal
              template={insightsTemplate}
              token={token}
              apiBase={API_BASE}
              onClose={() => setInsightsTemplate(null)}
            />
          </React.Suspense>
        )}


        {/* --- 3. SETTINGS VIEW --- */}
        {activeTab === 'settings' && (
          <div className="page-view">
            <div className="page-header">
              <h1>Meta WhatsApp Credentials</h1>
              <p>Configure your Meta developer account keys to unlock direct API sending and webhook updates.</p>
            </div>

            <div className="settings-grid">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <div className="glass-panel settings-card">
                  <form onSubmit={saveSettings}>
                    <div className="form-group">
                      <label className="form-label">Meta App ID</label>
                      <input
                        type="text"
                        className="form-control"
                        value={settings.appId}
                        onChange={(e) => setSettings({ ...settings, appId: e.target.value })}
                        placeholder="e.g. 1733095984349396"
                        required
                      />
                    </div>

                    <div className="form-group credential-field">
                      <label className="form-label">Meta App Secret</label>
                      <input
                        type={showMetaAppSecret ? 'text' : 'password'}
                        className="form-control"
                        value={settings.appSecret}
                        onChange={(e) => setSettings({ ...settings, appSecret: e.target.value })}
                        placeholder="e.g. 84643611f4acb244785..."
                        required
                      />
                      <button
                        type="button"
                        className="token-toggle-btn"
                        onClick={() => setShowMetaAppSecret(!showMetaAppSecret)}
                      >
                        {showMetaAppSecret ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>

                    <div className="form-group">
                      <label className="form-label">Phone Number ID</label>
                      <input
                        type="text"
                        className="form-control"
                        value={settings.phoneNumberId}
                        onChange={(e) => setSettings({ ...settings, phoneNumberId: e.target.value })}
                        placeholder="e.g. 684958711377232"
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">WhatsApp Business Account ID</label>
                      <input
                        type="text"
                        className="form-control"
                        value={settings.businessAccountId}
                        onChange={(e) => setSettings({ ...settings, businessAccountId: e.target.value })}
                        placeholder="e.g. 1714598902532851"
                        required
                      />
                    </div>

                    {currentUser?.featuresEnabled?.catalog === true && (
                      <div className="form-group">
                        <label className="form-label">WhatsApp Catalog ID (Optional)</label>
                        <input
                          type="text"
                          className="form-control"
                          value={settings.catalogId || ''}
                          onChange={(e) => setSettings({ ...settings, catalogId: e.target.value })}
                          placeholder="e.g. 562949953421312"
                        />
                      </div>
                    )}

                    <div className="form-group credential-field">
                      <label className="form-label">Permanent Access Token</label>
                      <input
                        type={showAccessToken ? 'text' : 'password'}
                        className="form-control"
                        value={settings.accessToken}
                        onChange={(e) => setSettings({ ...settings, accessToken: e.target.value })}
                        placeholder="Enter EAAYoPdq..."
                        required
                      />
                      <button
                        type="button"
                        className="token-toggle-btn"
                        onClick={() => setShowAccessToken(!showAccessToken)}
                      >
                        {showAccessToken ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={isVerifyingSettings}
                      style={{ marginTop: '10px' }}
                    >
                      {isVerifyingSettings ? 'Verifying & Saving...' : 'Save & Verify Settings'}
                    </button>
                  </form>
                </div>

                {/* API Access Key Card */}
                {currentUser?.apiAccessKeyEnabled && (
                  <div className="glass-panel settings-card">
                    <h2 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '16px', fontFamily: 'var(--font-display)' }}>
                      CRM API Access Key
                    </h2>
                    <p style={{ fontSize: '13px', color: '#9ca3af', marginBottom: '20px', lineHeight: 1.5 }}>
                      Use this API key to authenticate external 3rd-party applications or backend webhooks. Pass it as a header: <code>X-API-Key: your_api_key</code>.
                    </p>

                    <div className="form-group credential-field">
                      <label className="form-label">Your API Access Key</label>
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        className="form-control"
                        value={apiKey}
                        readOnly
                        placeholder="API Key not generated"
                      />
                      <button
                        type="button"
                        className="token-toggle-btn"
                        onClick={() => setShowApiKey(!showApiKey)}
                      >
                        {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>

                    <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          navigator.clipboard.writeText(apiKey);
                          showToastMsg('API Key copied to clipboard!', 'success');
                        }}
                        disabled={!apiKey}
                      >
                        Copy Key
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={regenerateApiKey}
                        disabled={isRegeneratingApiKey}
                      >
                        {isRegeneratingApiKey ? 'Regenerating...' : 'Regenerate Key'}
                      </button>
                    </div>

                    <div style={{ marginTop: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>

                      {/* Example 1 */}
                      <div style={{ padding: '16px', background: '#0f172a', borderRadius: '10px', border: '1px solid #1e293b', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}>
                        <h4 style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc', marginBottom: '10px' }}>1. Template Without Parameters</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace', fontSize: '11px', lineHeight: '1.7' }}>
                          <div><span style={{ color: '#c084fc', fontWeight: 700 }}>POST</span> <span style={{ color: '#06b6d4', wordBreak: 'break-all' }}>{API_BASE}/external/send-template</span></div>
                          <div style={{ marginTop: '6px', color: '#fbbf24', fontWeight: 600 }}>Headers:</div>
                          <div style={{ paddingLeft: '14px', color: '#cbd5e1' }}>X-API-Key: <span style={{ color: '#34d399' }}>your_api_key</span></div>
                          <div style={{ paddingLeft: '14px', color: '#cbd5e1' }}>Content-Type: <span style={{ color: '#34d399' }}>application/json</span></div>
                          <div style={{ marginTop: '6px', color: '#fbbf24', fontWeight: 600 }}>Body:</div>
                          <div style={{ paddingLeft: '14px', color: '#9ca3af' }}>{'{'}</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"phone": <span style={{ color: '#06b6d4' }}>"91XXXXXXXXXX"</span>,</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"templateId": <span style={{ color: '#06b6d4' }}>"your_template_name"</span></div>
                          <div style={{ paddingLeft: '14px', color: '#9ca3af' }}>{'}'}</div>
                        </div>
                      </div>

                      {/* Example 2 */}
                      <div style={{ padding: '16px', background: '#0f172a', borderRadius: '10px', border: '1px solid #1e293b', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}>
                        <h4 style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc', marginBottom: '10px' }}>2. Template With Body Parameters</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace', fontSize: '11px', lineHeight: '1.7' }}>
                          <div><span style={{ color: '#c084fc', fontWeight: 700 }}>POST</span> <span style={{ color: '#06b6d4', wordBreak: 'break-all' }}>{API_BASE}/external/send-template</span></div>
                          <div style={{ marginTop: '6px', color: '#fbbf24', fontWeight: 600 }}>Headers:</div>
                          <div style={{ paddingLeft: '14px', color: '#cbd5e1' }}>X-API-Key: <span style={{ color: '#34d399' }}>your_api_key</span></div>
                          <div style={{ paddingLeft: '14px', color: '#cbd5e1' }}>Content-Type: <span style={{ color: '#34d399' }}>application/json</span></div>
                          <div style={{ marginTop: '6px', color: '#fbbf24', fontWeight: 600 }}>Body:</div>
                          <div style={{ paddingLeft: '14px', color: '#9ca3af' }}>{'{'}</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"phone": <span style={{ color: '#06b6d4' }}>"91XXXXXXXXXX"</span>,</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"templateId": <span style={{ color: '#06b6d4' }}>"your_template_name"</span>,</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"bodyParams": <span style={{ color: '#06b6d4' }}>["Param1", "Param2"]</span></div>
                          <div style={{ paddingLeft: '14px', color: '#9ca3af' }}>{'}'}</div>
                        </div>
                      </div>

                      {/* Example 3 */}
                      <div style={{ padding: '16px', background: '#0f172a', borderRadius: '10px', border: '1px solid #1e293b', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}>
                        <h4 style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc', marginBottom: '10px' }}>3. Template With Header Media URL</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace', fontSize: '11px', lineHeight: '1.7' }}>
                          <div><span style={{ color: '#c084fc', fontWeight: 700 }}>POST</span> <span style={{ color: '#06b6d4', wordBreak: 'break-all' }}>{API_BASE}/external/send-template</span></div>
                          <div style={{ marginTop: '6px', color: '#fbbf24', fontWeight: 600 }}>Headers:</div>
                          <div style={{ paddingLeft: '14px', color: '#cbd5e1' }}>X-API-Key: <span style={{ color: '#34d399' }}>your_api_key</span></div>
                          <div style={{ paddingLeft: '14px', color: '#cbd5e1' }}>Content-Type: <span style={{ color: '#34d399' }}>application/json</span></div>
                          <div style={{ marginTop: '6px', color: '#fbbf24', fontWeight: 600 }}>Body:</div>
                          <div style={{ paddingLeft: '14px', color: '#9ca3af' }}>{'{'}</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"phone": <span style={{ color: '#06b6d4' }}>"91XXXXXXXXXX"</span>,</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"templateId": <span style={{ color: '#06b6d4' }}>"your_template_name"</span>,</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"headerParam": <span style={{ color: '#9ca3af' }}>{'{'}</span></div>
                          <div style={{ paddingLeft: '42px', color: '#cbd5e1' }}>"type": <span style={{ color: '#06b6d4' }}>"image"</span>,</div>
                          <div style={{ paddingLeft: '42px', color: '#cbd5e1' }}>"url": <span style={{ color: '#06b6d4', wordBreak: 'break-all' }}>"https://example.com/image.jpg"</span></div>
                          <div style={{ paddingLeft: '28px', color: '#9ca3af' }}>{'}'}</div>
                          <div style={{ paddingLeft: '14px', color: '#9ca3af' }}>{'}'}</div>
                        </div>
                      </div>

                      {/* Example 4 */}
                      <div style={{ padding: '16px', background: '#0f172a', borderRadius: '10px', border: '1px solid #1e293b', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}>
                        <h4 style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc', marginBottom: '10px' }}>4. Template With Media URL &amp; Original File Name</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace', fontSize: '11px', lineHeight: '1.7' }}>
                          <div><span style={{ color: '#c084fc', fontWeight: 700 }}>POST</span> <span style={{ color: '#06b6d4', wordBreak: 'break-all' }}>{API_BASE}/external/send-template</span></div>
                          <div style={{ marginTop: '6px', color: '#fbbf24', fontWeight: 600 }}>Headers:</div>
                          <div style={{ paddingLeft: '14px', color: '#cbd5e1' }}>X-API-Key: <span style={{ color: '#34d399' }}>your_api_key</span></div>
                          <div style={{ paddingLeft: '14px', color: '#cbd5e1' }}>Content-Type: <span style={{ color: '#34d399' }}>application/json</span></div>
                          <div style={{ marginTop: '6px', color: '#fbbf24', fontWeight: 600 }}>Body:</div>
                          <div style={{ paddingLeft: '14px', color: '#9ca3af' }}>{'{'}</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"phone": <span style={{ color: '#06b6d4' }}>"91XXXXXXXXXX"</span>,</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"templateId": <span style={{ color: '#06b6d4' }}>"your_template_name"</span>,</div>
                          <div style={{ paddingLeft: '28px', color: '#cbd5e1' }}>"headerParam": <span style={{ color: '#9ca3af' }}>{'{'}</span></div>
                          <div style={{ paddingLeft: '42px', color: '#cbd5e1' }}>"type": <span style={{ color: '#06b6d4' }}>"document"</span>,</div>
                          <div style={{ paddingLeft: '42px', color: '#cbd5e1' }}>"url": <span style={{ color: '#06b6d4', wordBreak: 'break-all' }}>"https://example.com/invoice.pdf"</span>,</div>
                          <div style={{ paddingLeft: '42px', color: '#cbd5e1' }}>"fileName": <span style={{ color: '#06b6d4' }}>"Invoice_101.pdf"</span></div>
                          <div style={{ paddingLeft: '28px', color: '#9ca3af' }}>{'}'}</div>
                          <div style={{ paddingLeft: '14px', color: '#9ca3af' }}>{'}'}</div>
                        </div>
                      </div>

                    </div>
                  </div>
                )}

                {/* Quick Replies Settings Card */}
                <div className="glass-panel settings-card" style={{ marginTop: '24px' }}>
                  <h2 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '8px', fontFamily: 'var(--font-display)' }}>
                    Quick Replies Manager
                  </h2>
                  <p style={{ fontSize: '13px', color: '#9ca3af', marginBottom: '20px', lineHeight: 1.5 }}>
                    Create shortcuts (prefixed with <code>/</code>) to quickly reply to FAQs in the Inbox chat box.
                  </p>

                  <form onSubmit={handleSaveQuickReply} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Shortcut (without slash)</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. welcome"
                        value={newShortcut}
                        onChange={(e) => setNewShortcut(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Reply Message</label>
                      <textarea
                        className="form-control"
                        placeholder="Type the message that will replace the input..."
                        value={newMessageText}
                        onChange={(e) => setNewMessageText(e.target.value)}
                        rows={3}
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={isSavingQuickReply}
                      style={{ alignSelf: 'flex-start' }}
                    >
                      {isSavingQuickReply ? 'Saving...' : 'Add Quick Reply'}
                    </button>
                  </form>

                  <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '12px' }}>Active Quick Replies</h3>
                  {quickReplies.length === 0 ? (
                    <p style={{ fontSize: '13px', color: '#9ca3af', fontStyle: 'italic' }}>No quick replies created yet.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
                      {quickReplies.map(reply => (
                        <div
                          key={reply._id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            background: 'rgba(255, 255, 255, 0.02)',
                            border: '1px solid rgba(255, 255, 255, 0.05)',
                            padding: '10px 12px',
                            borderRadius: '6px',
                            gap: '12px'
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ fontWeight: 'bold', color: '#06b6d4', fontSize: '13px' }}>
                              {'/' + reply.shortcut}
                            </span>
                            <p style={{ fontSize: '13px', color: '#d1d5db', margin: '4px 0 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word', textAlign: 'left' }}>
                              {reply.message}
                            </p>
                          </div>
                          <button
                            type="button"
                            className="action-btn btn-delete"
                            title="Delete Quick Reply"
                            onClick={() => handleDeleteQuickReply(reply._id)}
                            style={{ padding: '4px', background: 'transparent', border: 'none', cursor: 'pointer', flexShrink: 0 }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* WhatsApp Calling API (v25.0) Settings Card */}
                <div className="glass-panel settings-card" style={{ marginTop: '24px' }}>
                  <div className="settings-calling-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <div>
                      <h2 style={{ fontSize: '18px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-display)', margin: 0 }}>
                        <Phone size={20} color="#10b981" />
                        <span>WhatsApp Calling API (v25.0)</span>
                      </h2>
                      <p style={{ fontSize: '13px', color: '#9ca3af', marginTop: '4px', margin: '4px 0 0 0' }}>
                        Configure WhatsApp Business voice calling settings, operating hours, voicemail, and SIP integration.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={syncCallingSettingsFromMeta}
                      disabled={isSyncingCallingSettings || isLoadingCallingSettings}
                      style={{ fontSize: '12px', padding: '6px 12px' }}
                    >
                      {isSyncingCallingSettings ? 'Syncing...' : 'Sync with Meta'}
                    </button>
                  </div>

                  {callingSettings ? (
                    <form onSubmit={saveCallingSettings} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {/* Global Controls Grid */}
                      <div className="settings-calling-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Calling Status</label>
                          <select
                            className="form-control"
                            value={callingSettings.status || 'DISABLED'}
                            onChange={(e) => setCallingSettings({ ...callingSettings, status: e.target.value as 'ENABLED' | 'DISABLED' })}
                          >
                            <option value="ENABLED">ENABLED (Accept Calls)</option>
                            <option value="DISABLED">DISABLED (Reject Calls)</option>
                          </select>
                        </div>

                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Call Icon Visibility</label>
                          <select
                            className="form-control"
                            value={callingSettings.callIconVisibility || 'SHOW'}
                            onChange={(e) => setCallingSettings({ ...callingSettings, callIconVisibility: e.target.value as 'SHOW' | 'HIDE' })}
                          >
                            <option value="SHOW">SHOW (In WhatsApp App)</option>
                            <option value="HIDE">HIDE (Hide Call Button)</option>
                          </select>
                        </div>

                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Callback Permission</label>
                          <select
                            className="form-control"
                            value={callingSettings.callbackPermissionStatus || 'ENABLED'}
                            onChange={(e) => setCallingSettings({ ...callingSettings, callbackPermissionStatus: e.target.value as 'ENABLED' | 'DISABLED' })}
                          >
                            <option value="ENABLED">ENABLED</option>
                            <option value="DISABLED">DISABLED</option>
                          </select>
                        </div>
                      </div>

                      {/* Voicemail Settings */}
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#06b6d4', marginBottom: '12px' }}>Voicemail & Announcements</h3>
                        <div className="settings-calling-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">Enable Voicemail</label>
                            <select
                              className="form-control"
                              value={callingSettings.voicemail?.enabled ? 'true' : 'false'}
                              onChange={(e) => setCallingSettings({
                                ...callingSettings,
                                voicemail: { ...callingSettings.voicemail, enabled: e.target.value === 'true' }
                              })}
                            >
                              <option value="true">Enabled</option>
                              <option value="false">Disabled</option>
                            </select>
                          </div>

                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">Voicemail Trigger</label>
                            <select
                              className="form-control"
                              value={callingSettings.voicemail?.trigger || 'TIMEOUT'}
                              onChange={(e) => setCallingSettings({
                                ...callingSettings,
                                voicemail: { ...callingSettings.voicemail, trigger: e.target.value as 'REJECT' | 'TIMEOUT' | 'BOTH' }
                              })}
                            >
                              <option value="TIMEOUT">On Timeout (No Answer)</option>
                              <option value="REJECT">On Reject (User Busy)</option>
                              <option value="BOTH">On Reject or Timeout</option>
                            </select>
                          </div>

                          <div className="form-group voicemail-upload-group" style={{ marginBottom: 0, gridColumn: 'span 2' }}>
                            <label className="form-label">Upload Announcement Audio (MP3/WAV)</label>
                            <input
                              type="file"
                              accept="audio/*"
                              className="form-control"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const formData = new FormData();
                                formData.append('announcement', file);
                                try {
                                  showToastMsg('Uploading voicemail announcement...', 'info');
                                  const res = await fetch(`${API_BASE}/calling/voicemail-announcement`, {
                                    method: 'POST',
                                    headers: { Authorization: `Bearer ${token}` },
                                    body: formData
                                  });
                                  const data = await res.json();
                                  if (data.success) {
                                    setCallingSettings({
                                      ...callingSettings,
                                      voicemail: {
                                        ...callingSettings.voicemail,
                                        announcementMediaId: data.mediaId,
                                        announcementMediaUrl: data.fileUrl
                                      }
                                    });
                                    showToastMsg('Announcement uploaded successfully!', 'success');
                                  } else {
                                    showToastMsg(data.error || 'Upload failed', 'error');
                                  }
                                } catch (err: any) {
                                  showToastMsg(err.message || 'Upload error', 'error');
                                }
                              }}
                            />
                            {callingSettings.voicemail?.announcementMediaUrl && (
                              <p style={{ fontSize: '11px', color: '#10b981', marginTop: '4px', wordBreak: 'break-all' }}>
                                Active Announcement: {callingSettings.voicemail.announcementMediaUrl}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* SIP Integration Config */}
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#06b6d4', marginBottom: '12px' }}>SIP Trunking Integration</h3>
                        <div className="settings-calling-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">SIP Server URI</label>
                            <input
                              type="text"
                              className="form-control"
                              placeholder="sip:pbx.yourdomain.com:5060"
                              value={callingSettings.sip.server || ''}
                              onChange={(e) => setCallingSettings(prev => ({
                                ...prev,
                                sip: { ...prev.sip, server: e.target.value }
                              }))}
                            />
                          </div>

                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">SIP Username</label>
                            <input
                              type="text"
                              className="form-control"
                              placeholder="SIP account username"
                              value={callingSettings.sip.username || ''}
                              onChange={(e) => setCallingSettings(prev => ({
                                ...prev,
                                sip: { ...prev.sip, username: e.target.value }
                              }))}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Weekly Operating Hours Schedule */}
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div className="settings-operating-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                          <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#06b6d4', margin: 0 }}>Operating Hours Schedule</h3>
                          <div className="settings-operating-controls" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <label style={{ fontSize: '12px', color: '#d1d5db' }}>Timezone:</label>
                            <select
                              className="form-control"
                              style={{ width: 'auto', padding: '2px 8px', fontSize: '12px' }}
                              value={callingSettings.callHours.timezoneId || 'Asia/Kolkata'}
                              onChange={(e) => setCallingSettings(prev => ({
                                ...prev,
                                callHours: { ...prev.callHours, timezoneId: e.target.value }
                              }))}
                            >
                              <option value="Asia/Kolkata">Asia/Kolkata (+05:30)</option>
                              <option value="UTC">UTC (+00:00)</option>
                              <option value="America/New_York">America/New_York (-05:00)</option>
                              <option value="Europe/London">Europe/London (+00:00)</option>
                              <option value="Asia/Dubai">Asia/Dubai (+04:00)</option>
                            </select>

                            <label style={{ fontSize: '12px', color: '#d1d5db', marginLeft: '12px' }}>Enable Schedule:</label>
                            <input
                              type="checkbox"
                              checked={callingSettings.callHours.enabled}
                              onChange={(e) => setCallingSettings(prev => ({
                                ...prev,
                                callHours: { ...prev.callHours, enabled: e.target.checked }
                              }))}
                            />
                          </div>
                        </div>

                        {callingSettings.callHours.enabled && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                            {(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const).map((day) => {
                              const scheduleItem = callingSettings.callHours.weeklyOperatingHours.find(s => s.day === day);
                              const isClosed = !scheduleItem;
                              return (
                                <div key={day} className="settings-operating-day-row" style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(0,0,0,0.2)', padding: '6px 12px', borderRadius: '6px' }}>
                                  <span className="settings-day-name" style={{ width: '100px', fontSize: '12px', fontWeight: 600, color: '#f3f4f6' }}>{day}</span>
                                  <label style={{ fontSize: '12px', color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <input
                                      type="checkbox"
                                      checked={isClosed}
                                      onChange={(e) => {
                                        setCallingSettings(prev => {
                                          const weeklyOperatingHours = prev.callHours.weeklyOperatingHours.filter(s => s.day !== day);
                                          if (!e.target.checked) {
                                            weeklyOperatingHours.push({ day, openTime: '0900', closeTime: '1800' });
                                          }
                                          return { ...prev, callHours: { ...prev.callHours, weeklyOperatingHours } };
                                        });
                                      }}
                                    />
                                    Closed All Day
                                  </label>
                                  {!isClosed && (
                                    <div className="settings-operating-times" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: 'auto' }}>
                                      <input
                                        type="text"
                                        className="form-control"
                                        placeholder="0900"
                                        style={{ width: '70px', padding: '2px 6px', fontSize: '12px', textAlign: 'center' }}
                                        value={scheduleItem?.openTime || '0900'}
                                        onChange={(e) => {
                                          setCallingSettings(prev => {
                                            const weeklyOperatingHours = [...prev.callHours.weeklyOperatingHours];
                                            const idx = weeklyOperatingHours.findIndex(s => s.day === day);
                                            if (idx >= 0) {
                                              weeklyOperatingHours[idx] = { ...weeklyOperatingHours[idx], openTime: e.target.value };
                                            } else {
                                              weeklyOperatingHours.push({ day, openTime: e.target.value, closeTime: '1800' });
                                            }
                                            return { ...prev, callHours: { ...prev.callHours, weeklyOperatingHours } };
                                          });
                                        }}
                                      />
                                      <span style={{ fontSize: '12px', color: '#6b7280' }}>to</span>
                                      <input
                                        type="text"
                                        className="form-control"
                                        placeholder="1800"
                                        style={{ width: '70px', padding: '2px 6px', fontSize: '12px', textAlign: 'center' }}
                                        value={scheduleItem?.closeTime || '1800'}
                                        onChange={(e) => {
                                          setCallingSettings(prev => {
                                            const weeklyOperatingHours = [...prev.callHours.weeklyOperatingHours];
                                            const idx = weeklyOperatingHours.findIndex(s => s.day === day);
                                            if (idx >= 0) {
                                              weeklyOperatingHours[idx] = { ...weeklyOperatingHours[idx], closeTime: e.target.value };
                                            } else {
                                              weeklyOperatingHours.push({ day, openTime: '0900', closeTime: e.target.value });
                                            }
                                            return { ...prev, callHours: { ...prev.callHours, weeklyOperatingHours } };
                                          });
                                        }}
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={isSavingCallingSettings}
                        style={{ alignSelf: 'flex-start', marginTop: '8px' }}
                      >
                        {isSavingCallingSettings ? 'Saving Settings...' : 'Save WhatsApp Calling Settings'}
                      </button>
                    </form>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '24px', color: '#9ca3af' }}>
                      <p>Loading WhatsApp calling settings...</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Info Sidebar card */}
              {/* <div className="glass-panel settings-info-card" style={{ height: 'fit-content' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Info size={18} color="#06b6d4" />
                  <span>Webhook Setup</span>
                </h3>
                <p style={{ fontSize: '13px', color: '#9ca3af', lineHeight: 1.5 }}>
                  To receive incoming messages and delivery receipts, configure these webhook details in your <strong>Meta Developer Console</strong>:
                </p>

                <div className="info-item">
                  <div>
                    <span className="form-label" style={{ fontSize: '11px' }}>Callback URL</span>
                    <code style={{ fontSize: '11px', wordBreak: 'break-all', display: 'block' }}>
                      https://backend-crm.intency.in/api/webhook
                    </code>
                  </div>
                </div>

                <div className="info-item">
                  <div>
                    <span className="form-label" style={{ fontSize: '11px' }}>Verify Token</span>
                    <code style={{ fontSize: '11px', wordBreak: 'break-all', display: 'block' }}>
                      Intency@2024
                    </code>
                  </div>
                </div>

                <p style={{ fontSize: '12px', color: '#9ca3af', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '12px' }}>
                  <strong>Important:</strong> Ensure your local tunnel (ngrok) is running on port <strong>5000</strong>:
                  <br />
                  <code style={{ marginTop: '4px', display: 'inline-block' }}>ngrok http 5000</code>
                </p>
              </div> */}
            </div>
          </div>
        )}

        {/* --- 4. TEAM MANAGEMENT & TASKS WORKSPACE VIEW --- */}
        {activeTab === 'team' && currentUser?.featuresEnabled?.teamManagement !== false && (
          <div className="page-view animate-fade-in">
            {currentUser?.role === 'user' ? (
              <>
                {/* Header Sub-tab Switcher for Owner */}
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid rgba(0,0,0,0.08)', paddingBottom: '12px' }}>
                  <button
                    type="button"
                    onClick={() => setTeamSubTab('members')}
                    style={{
                      padding: '8px 18px',
                      borderRadius: '8px',
                      border: teamSubTab === 'members' ? 'none' : '1px solid rgba(0,0,0,0.12)',
                      background: teamSubTab === 'members' ? 'var(--accent-primary, #1e4d3b)' : '#ffffff',
                      color: teamSubTab === 'members' ? '#ffffff' : '#64748b',
                      fontWeight: 600,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: teamSubTab === 'members' ? '0 2px 6px rgba(30, 77, 59, 0.2)' : 'none'
                    }}
                  >
                    Team Members
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeamSubTab('tasks')}
                    style={{
                      padding: '8px 18px',
                      borderRadius: '8px',
                      border: teamSubTab === 'tasks' ? 'none' : '1px solid rgba(0,0,0,0.12)',
                      background: teamSubTab === 'tasks' ? 'var(--accent-primary, #1e4d3b)' : '#ffffff',
                      color: teamSubTab === 'tasks' ? '#ffffff' : '#64748b',
                      fontWeight: 600,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: teamSubTab === 'tasks' ? '0 2px 6px rgba(30, 77, 59, 0.2)' : 'none'
                    }}
                  >
                    Tasks Management
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeamSubTab('voice')}
                    style={{
                      padding: '8px 18px',
                      borderRadius: '8px',
                      border: teamSubTab === 'voice' ? 'none' : '1px solid rgba(0,0,0,0.12)',
                      background: teamSubTab === 'voice' ? 'var(--accent-primary, #1e4d3b)' : '#ffffff',
                      color: teamSubTab === 'voice' ? '#ffffff' : '#64748b',
                      fontWeight: 600,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: teamSubTab === 'voice' ? '0 2px 6px rgba(30, 77, 59, 0.2)' : 'none'
                    }}
                  >
                    🎙️ Voice Assistant
                  </button>
                </div>

                {teamSubTab === 'members' ? (
                  <>

                    <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                      <div>
                        <h1>Workspace Team Members</h1>
                        <p style={{ marginTop: '4px' }}>Manage agent accounts assigned to your workspace. Monitor active status, logins, and devices.</p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          setEditingTeamMember(null);
                          setTeamForm({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
                          setAgentPermissions({
                            inbox: true,
                            contacts: true,
                            templates: currentUser?.featuresEnabled?.templates !== false,
                            campaigns: currentUser?.featuresEnabled?.bulkSender !== false,
                            automation: currentUser?.featuresEnabled?.automation !== false,
                            flows: currentUser?.featuresEnabled?.automation !== false,
                            settings: true
                          });
                          setIsTeamModalOpen(true);
                        }}
                        style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                      >
                        <UserPlus size={16} />
                        <span>Add Team Member</span>
                      </button>
                    </div>

                    {/* Filters Bar */}
                    <div className="glass-panel" style={{ padding: '16px', marginBottom: '20px', display: 'flex', gap: '16px', alignItems: 'center' }}>
                      <div style={{ position: 'relative', flexGrow: 1 }}>
                        <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }} />
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Search agents by name, email, or phone..."
                          value={teamSearch}
                          onChange={(e) => {
                            setTeamSearch(e.target.value);
                            setTeamPage(1);
                          }}
                          style={{ paddingLeft: '38px', margin: 0 }}
                        />
                      </div>
                    </div>

                    {/* Grid list table */}
                    <div className="glass-panel" style={{ overflow: 'hidden', borderBottom: 'none' }}>
                      <div className="team-table-container">
                        <table className="team-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px', textAlign: 'left' }}>
                          <thead>
                            <tr style={{ background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                              <th style={{ padding: '14px 18px', fontWeight: 600, color: '#9ca3af' }}>Agent Details</th>
                              <th style={{ padding: '14px 18px', fontWeight: 600, color: '#9ca3af' }}>Status</th>
                              <th style={{ padding: '14px 18px', fontWeight: 600, color: '#9ca3af' }}>Last Active Login</th>
                              <th style={{ padding: '14px 18px', fontWeight: 600, color: '#9ca3af' }}>Login Logs (IP/Agent)</th>
                              <th style={{ padding: '14px 18px', fontWeight: 600, color: '#9ca3af', textAlign: 'right' }}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {teamMembers.length === 0 ? (
                              <tr>
                                <td colSpan={5} style={{ padding: '40px', color: '#0f382c', fontStyle: 'italic', textAlign: 'center' }}>
                                  No team members/agents registered yet.
                                </td>
                              </tr>
                            ) : (
                              teamMembers.map(member => (
                                <tr key={member._id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', transition: 'background 0.2s' }}>
                                  <td style={{ padding: '14px 18px' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                      <span style={{ fontWeight: 600, color: '#0f382c' }}>{member.name}</span>
                                      <span style={{ fontSize: '12px', color: '#9ca3af' }}>{member.email}</span>
                                      <span style={{ fontSize: '11px', color: '#06b6d4' }}>{member.phone}</span>
                                    </div>
                                  </td>
                                  <td style={{ padding: '14px 18px' }}>
                                    <span style={{
                                      fontSize: '11px',
                                      fontWeight: 'bold',
                                      padding: '3px 8px',
                                      borderRadius: '12px',
                                      textTransform: 'uppercase',
                                      background: member.status === 'active' ? 'rgba(16,185,129,0.15)' : member.status === 'suspended' ? 'rgba(239,68,68,0.15)' : 'rgba(156,163,175,0.15)',
                                      color: member.status === 'active' ? '#10b981' : member.status === 'suspended' ? '#ef4444' : '#9ca3af'
                                    }}>
                                      {member.status || 'active'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '14px 18px', color: '#0fc382' }}>
                                    {member.lastLogin ? new Date(member.lastLogin).toLocaleString() : (
                                      <span style={{ fontStyle: 'italic', color: '#' }}>Never active</span>
                                    )}
                                  </td>
                                  <td style={{ padding: '14px 18px' }}>
                                    {member.lastLogin ? (
                                      <div style={{ display: 'flex', flexDirection: 'column', fontSize: '12px', color: '#9ca3af', gap: '2px' }}>
                                        <span>IP: {member.lastIP || 'Unknown'}</span>
                                        <span style={{ fontSize: '11px', color: '#6b7280' }}>
                                          {member.browser || 'Unknown'} Browser ({member.device || 'Desktop'})
                                        </span>
                                      </div>
                                    ) : (
                                      <span style={{ fontStyle: 'italic', color: '#6b7280' }}>No records</span>
                                    )}
                                  </td>
                                  <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                                    <div style={{ display: 'inline-flex', gap: '10px' }}>
                                      <button
                                        type="button"
                                        className="action-btn btn-edit"
                                        onClick={() => {
                                          setEditingTeamMember(member);
                                          setTeamForm({
                                            name: member.name,
                                            email: member.email,
                                            phone: member.phone,
                                            password: '',
                                            confirmPassword: ''
                                          });
                                          setAgentPermissions({
                                            inbox: member.permissions?.inbox !== false,
                                            contacts: member.permissions?.contacts !== false,
                                            templates: currentUser?.featuresEnabled?.templates !== false && member.permissions?.templates !== false,
                                            campaigns: currentUser?.featuresEnabled?.bulkSender !== false && member.permissions?.campaigns !== false,
                                            automation: currentUser?.featuresEnabled?.automation !== false && member.permissions?.automation !== false,
                                            flows: currentUser?.featuresEnabled?.flows !== false && member.permissions?.flows !== false,
                                            settings: member.permissions?.settings !== false
                                          });
                                          setIsTeamModalOpen(true);
                                        }}
                                        style={{ padding: '6px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '6px', cursor: 'pointer', display: 'flex', color: 'var(--text-main)' }}
                                      >
                                        <Edit size={14} />
                                      </button>
                                      <button
                                        type="button"
                                        className="action-btn btn-delete"
                                        onClick={() => handleDeleteTeamMember(member._id)}
                                        style={{ padding: '6px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '6px', cursor: 'pointer', display: 'flex', color: '#ef4444' }}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Pagination Controls */}
                    {teamPagination.pages > 1 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
                        <span style={{ fontSize: '13px', color: '#9ca3af' }}>
                          Showing {teamMembers.length} of {teamPagination.total} members
                        </span>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={teamPage <= 1}
                            onClick={() => setTeamPage(teamPage - 1)}
                            style={{ padding: '6px 12px', fontSize: '13px' }}
                          >
                            Previous
                          </button>
                          <span style={{ fontSize: '13px', color: '#f3f4f6' }}>Page {teamPage} of {teamPagination.pages}</span>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={teamPage >= teamPagination.pages}
                            onClick={() => setTeamPage(teamPage + 1)}
                            style={{ padding: '6px 12px', fontSize: '13px' }}
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}


                  </>
                ) : teamSubTab === 'tasks' ? (
                  <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading tasks...</div>}>
                    <TasksPanel
                      currentUser={currentUser}
                      token={token}
                      API_BASE={API_BASE}
                      showToastMsg={showToastMsg}
                    />
                  </React.Suspense>
                ) : (
                  <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading voice assistant...</div>}>
                    <VoiceAssistantPanel
                      currentUser={currentUser}
                      token={token}
                      API_BASE={API_BASE}
                      showToastMsg={showToastMsg}
                    />
                  </React.Suspense>
                )}
              </>
            ) : (
              <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading tasks...</div>}>
                <TasksPanel
                  currentUser={currentUser}
                  token={token}
                  API_BASE={API_BASE}
                  showToastMsg={showToastMsg}
                />
              </React.Suspense>
            )}
          </div>
        )}

        {activeTab === 'bulk' && currentUser?.featuresEnabled?.bulkSender !== false && (
          <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading bulk sender...</div>}>
            <BulkSender
              token={token}
              templates={templates}
              socket={socketRef.current}
              showToastMsg={showToastMsg}
              currentUser={currentUser}
            />
          </React.Suspense>
        )}

        {activeTab === 'automation' && currentUser?.featuresEnabled?.automation !== false && (
          <div className="page-view animate-fade-in" style={{ height: '100%', padding: 0, overflow: 'hidden' }}>
            {n8nSsoUrl ? (
              <iframe
                src={n8nSsoUrl}
                style={{
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  borderRadius: '16px',
                  background: 'var(--bg-main)'
                }}
                title="Intency Automation"
              />
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-secondary)' }}>
                <span>Loading Automation workspace...</span>
              </div>
            )}
          </div>
        )}

        {activeTab === 'ai-node' && currentUser?.featuresEnabled?.aiNode === true && (
          <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading AI node panel...</div>}>
            <AiNodePanel
              token={token || ''}
              API_BASE={API_BASE}
              showToastMsg={showToastMsg}
            />
          </React.Suspense>
        )}

        {activeTab === 'business-profile' && currentUser?.role !== 'admin' && (
          <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading business profile...</div>}>
            <BusinessProfile
              token={token}
              showToastMsg={showToastMsg}
            />
          </React.Suspense>
        )}

        {activeTab === 'catalog' && currentUser?.featuresEnabled?.catalog === true && (
          <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading catalog...</div>}>
            <CatalogPanel
              token={token || ''}
              API_BASE={API_BASE}
              showToastMsg={showToastMsg}
            />
          </React.Suspense>
        )}

        {activeTab === 'flows' && currentUser?.featuresEnabled?.flows === true && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', overflow: 'hidden' }}>
            {/* Flows Sub-navigation Bar */}
            <div style={{
              background: 'var(--bg-card, #ffffff)',
              borderBottom: '1px solid var(--border-color, #e2e8f0)',
              padding: '12px 24px',
              display: 'flex',
              alignItems: 'center',
              gap: '12px'
            }}>
              <button
                type="button"
                onClick={() => setFlowsViewMode('chatbot')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '13px',
                  transition: 'all 0.2s ease',
                  background: flowsViewMode === 'chatbot' ? '#00a884' : 'var(--bg-secondary, #f1f5f9)',
                  color: flowsViewMode === 'chatbot' ? '#ffffff' : 'var(--text-main, #334155)',
                  boxShadow: flowsViewMode === 'chatbot' ? '0 2px 8px rgba(0, 168, 132, 0.25)' : 'none'
                }}
              >
                <span>🤖 Chatbot Automation Workflows</span>
              </button>

              <button
                type="button"
                onClick={() => setFlowsViewMode('native_forms')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '13px',
                  transition: 'all 0.2s ease',
                  background: flowsViewMode === 'native_forms' ? '#00a884' : 'var(--bg-secondary, #f1f5f9)',
                  color: flowsViewMode === 'native_forms' ? '#ffffff' : 'var(--text-main, #334155)',
                  boxShadow: flowsViewMode === 'native_forms' ? '0 2px 8px rgba(0, 168, 132, 0.25)' : 'none'
                }}
              >
                <span>📋 Native Forms (Meta Flows)</span>
              </button>
            </div>

            {/* Sub-tab view body */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
              <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading flows...</div>}>
                {flowsViewMode === 'native_forms' ? (
                  <FlowsPanel
                    token={token || ''}
                    API_BASE={API_BASE}
                    showToastMsg={showToastMsg}
                  />
                ) : (
                  <WorkflowsPanel />
                )}
              </React.Suspense>
            </div>
          </div>
        )}

        {activeTab === 'emails' && (
          <React.Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-secondary)' }}>Loading emails...</div>}>
            <EmailsPanel
              token={token || ''}
              API_BASE={API_BASE}
              showToastMsg={showToastMsg}
            />
          </React.Suspense>
        )}

      </main>



      {/* --- SHARE CONTACT CARD MODAL --- */}
      {isShareContactModalOpen && (() => {
        const filteredContacts = contacts.filter(c =>
          (c.name || '').toLowerCase().includes(shareContactSearchQuery.toLowerCase()) ||
          (c.phone || '').includes(shareContactSearchQuery)
        );
        const allFilteredSelected = filteredContacts.length > 0 && filteredContacts.every(c =>
          selectedContactsToShare.some(sc => sc.phone === c.phone)
        );

        const handleToggleSelectAll = () => {
          if (allFilteredSelected) {
            // Deselect all filtered contacts
            const filteredPhones = new Set(filteredContacts.map(c => c.phone));
            setSelectedContactsToShare(selectedContactsToShare.filter(sc => !filteredPhones.has(sc.phone)));
          } else {
            // Select all filtered contacts
            const existingPhones = new Set(selectedContactsToShare.map(sc => sc.phone));
            const toAdd = filteredContacts.filter(c => !existingPhones.has(c.phone));
            setSelectedContactsToShare([...selectedContactsToShare, ...toAdd]);
          }
        };

        return (
          <div
            className="modal-overlay"
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1000,
              backdropFilter: 'blur(6px)',
              padding: '16px'
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsShareContactModalOpen(false);
                setSelectedContactsToShare([]);
                setShareContactSearchQuery('');
              }
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: '500px',
                maxHeight: '85vh',
                display: 'flex',
                flexDirection: 'column',
                borderRadius: '16px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.04)',
                overflow: 'hidden'
              }}
            >
              {/* Modal Header */}
              <div
                style={{
                  padding: '18px 22px',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: '#ffffff',
                  flexShrink: 0
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '12px',
                      background: 'linear-gradient(135deg, #e6f7f2 0%, #d1f2e8 100%)',
                      color: '#00a884',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 6px rgba(0, 168, 132, 0.15)',
                      flexShrink: 0
                    }}
                  >
                    <Users size={20} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0, letterSpacing: '-0.2px' }}>
                        Share Contact Card
                      </h3>
                      {selectedContactsToShare.length > 0 && (
                        <span
                          style={{
                            background: '#e6f7f2',
                            color: '#00a884',
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '12px',
                            border: '1px solid rgba(0, 168, 132, 0.25)'
                          }}
                        >
                          {selectedContactsToShare.length} selected
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0 0' }}>
                      Select one or more contacts to share in this conversation
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsShareContactModalOpen(false);
                    setSelectedContactsToShare([]);
                    setShareContactSearchQuery('');
                  }}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#f1f5f9',
                    color: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    flexShrink: 0
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = '#e2e8f0';
                    e.currentTarget.style.color = '#0f172a';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = '#f1f5f9';
                    e.currentTarget.style.color = '#64748b';
                  }}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Search & Actions Bar */}
              <div
                style={{
                  padding: '14px 20px',
                  background: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  flexShrink: 0
                }}
              >
                <div style={{ position: 'relative' }}>
                  <Search
                    size={16}
                    style={{
                      position: 'absolute',
                      left: '12px',
                      top: '11px',
                      color: '#64748b',
                      pointerEvents: 'none'
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Search contacts by name or phone..."
                    value={shareContactSearchQuery}
                    onChange={(e) => setShareContactSearchQuery(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 36px 9px 36px',
                      borderRadius: '10px',
                      background: '#ffffff',
                      border: '1.5px solid #cbd5e1',
                      color: '#0f172a',
                      fontSize: '13px',
                      fontWeight: 500,
                      outline: 'none',
                      transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                      boxSizing: 'border-box'
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = '#00a884';
                      e.target.style.boxShadow = '0 0 0 3px rgba(0, 168, 132, 0.15)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = '#cbd5e1';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                  {shareContactSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setShareContactSearchQuery('')}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '9px',
                        background: 'none',
                        border: 'none',
                        color: '#94a3b8',
                        cursor: 'pointer',
                        padding: '2px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>
                    {filteredContacts.length} {filteredContacts.length === 1 ? 'contact' : 'contacts'} available
                  </span>
                  {filteredContacts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: '2px 6px',
                        color: '#00a884',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        borderRadius: '4px',
                        transition: 'background 0.15s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = '#e6f7f2';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'none';
                      }}
                    >
                      {allFilteredSelected ? 'Deselect All' : 'Select All'}
                    </button>
                  )}
                </div>
              </div>

              {/* Contacts List Body */}
              <div
                style={{
                  padding: '12px 20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  overflowY: 'auto',
                  flex: 1,
                  background: '#ffffff',
                  minHeight: '260px'
                }}
              >
                {filteredContacts.length === 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '48px 16px',
                      color: '#64748b',
                      textAlign: 'center'
                    }}
                  >
                    <div
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        background: '#f1f5f9',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#94a3b8',
                        marginBottom: '10px'
                      }}
                    >
                      <Users size={24} />
                    </div>
                    <span style={{ fontSize: '14px', fontWeight: 600, color: '#0f172a' }}>
                      No contacts found
                    </span>
                    <span style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                      {shareContactSearchQuery
                        ? `No contact matches "${shareContactSearchQuery}"`
                        : 'No contacts available in your list'}
                    </span>
                  </div>
                ) : (
                  filteredContacts.map((c) => {
                    const isChecked = selectedContactsToShare.some(sc => sc.phone === c.phone);
                    const initial = (c.name || 'C').trim().charAt(0).toUpperCase() || 'C';

                    return (
                      <div
                        key={c._id || c.phone}
                        onClick={() => {
                          if (isChecked) {
                            setSelectedContactsToShare(selectedContactsToShare.filter(sc => sc.phone !== c.phone));
                          } else {
                            setSelectedContactsToShare([...selectedContactsToShare, c]);
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 14px',
                          borderRadius: '12px',
                          background: isChecked ? '#f0fdf9' : '#ffffff',
                          border: isChecked ? '1.5px solid #00a884' : '1px solid #e2e8f0',
                          boxShadow: isChecked ? '0 2px 8px rgba(0, 168, 132, 0.12)' : '0 1px 2px rgba(0, 0, 0, 0.02)',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                        onMouseEnter={(e) => {
                          if (!isChecked) {
                            e.currentTarget.style.background = '#f8fafc';
                            e.currentTarget.style.borderColor = '#cbd5e1';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isChecked) {
                            e.currentTarget.style.background = '#ffffff';
                            e.currentTarget.style.borderColor = '#e2e8f0';
                          }
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                          {/* Contact Avatar */}
                          <div
                            style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: '50%',
                              background: isChecked
                                ? 'linear-gradient(135deg, #00a884 0%, #059669 100%)'
                                : '#e2e8f0',
                              color: isChecked ? '#ffffff' : '#334155',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: '14px',
                              flexShrink: 0,
                              transition: 'all 0.15s ease'
                            }}
                          >
                            {initial}
                          </div>

                          {/* Contact Details */}
                          <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', minWidth: 0, flex: 1 }}>
                            <span
                              style={{
                                fontSize: '14px',
                                fontWeight: 700,
                                color: '#0f172a',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {c.name || 'Unnamed Contact'}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '2px' }}>
                              <Phone size={11} style={{ color: '#64748b', flexShrink: 0 }} />
                              <span
                                style={{
                                  fontSize: '12px',
                                  fontWeight: 500,
                                  color: '#475569',
                                  letterSpacing: '0.2px'
                                }}
                              >
                                {c.phone}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Custom Modern Checkbox */}
                        <div
                          style={{
                            width: '22px',
                            height: '22px',
                            borderRadius: '6px',
                            background: isChecked ? '#00a884' : '#ffffff',
                            border: isChecked ? '1.5px solid #00a884' : '1.5px solid #cbd5e1',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            transition: 'all 0.15s ease',
                            flexShrink: 0,
                            marginLeft: '12px'
                          }}
                        >
                          {isChecked && <Check size={14} color="#ffffff" strokeWidth={3} />}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Modal Footer */}
              <div
                style={{
                  padding: '14px 22px',
                  borderTop: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexShrink: 0
                }}
              >
                <div>
                  {selectedContactsToShare.length === 0 ? (
                    <span style={{ fontSize: '12px', color: '#64748b' }}>
                      Select at least 1 contact
                    </span>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <CheckCircle2 size={15} style={{ color: '#00a884' }} />
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>
                        {selectedContactsToShare.length} {selectedContactsToShare.length === 1 ? 'contact' : 'contacts'} selected
                      </span>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setIsShareContactModalOpen(false);
                      setSelectedContactsToShare([]);
                      setShareContactSearchQuery('');
                    }}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: 600,
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      color: '#475569',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#f1f5f9';
                      e.currentTarget.style.color = '#0f172a';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = '#ffffff';
                      e.currentTarget.style.color = '#475569';
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={selectedContactsToShare.length === 0}
                    onClick={handleShareContacts}
                    style={{
                      padding: '8px 18px',
                      borderRadius: '8px',
                      border: 'none',
                      fontSize: '13px',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: selectedContactsToShare.length === 0 ? 'not-allowed' : 'pointer',
                      background: selectedContactsToShare.length === 0
                        ? '#cbd5e1'
                        : 'linear-gradient(135deg, #00a884 0%, #0d8a6e 100%)',
                      color: '#ffffff',
                      boxShadow: selectedContactsToShare.length === 0
                        ? 'none'
                        : '0 2px 8px rgba(0, 168, 132, 0.3)',
                      transition: 'all 0.15s ease',
                      opacity: selectedContactsToShare.length === 0 ? 0.7 : 1
                    }}
                    onMouseEnter={(e) => {
                      if (selectedContactsToShare.length > 0) {
                        e.currentTarget.style.transform = 'translateY(-1px)';
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 168, 132, 0.4)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (selectedContactsToShare.length > 0) {
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = '0 2px 8px rgba(0, 168, 132, 0.3)';
                      }
                    }}
                  >
                    <Send size={14} />
                    <span>
                      Share {selectedContactsToShare.length > 0 ? `${selectedContactsToShare.length} ` : ''}Contact{selectedContactsToShare.length !== 1 ? 's' : ''}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* --- SELECT PRODUCTS CATALOG MODAL --- */}
      {isProductModalOpen && (
        <div className="modal-overlay" style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.4)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(4px)'
        }}>
          <div className="modal-container" style={{
            width: '90%',
            maxWidth: '620px',
            maxHeight: '88vh',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: '16px',
            background: 'var(--bg-card, #ffffff)',
            border: '1px solid var(--border-color, #e2e8f0)',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            overflow: 'hidden'
          }}>
            <div className="modal-header" style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-color, #e2e8f0)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-card, #ffffff)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ShoppingBag size={18} />
                </div>
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main, #0f172a)', margin: 0 }}>Send Catalog Products</h3>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted, #64748b)' }}>Select items to share with customer</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted, #64748b)', cursor: 'pointer', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', background: 'var(--bg-card, #ffffff)' }}>
              
              {/* Send Format Selector: Interactive Catalog vs Normal Text */}
              <div style={{ background: 'var(--bg-main, #f8fafc)', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border-color, #e2e8f0)' }}>
                <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted, #475569)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px', display: 'block' }}>
                  Sending Message Format
                </label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setProductSendFormat('INTERACTIVE')}
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 600,
                      border: productSendFormat === 'INTERACTIVE' ? '1.5px solid #10b981' : '1px solid var(--border-color, #cbd5e1)',
                      background: productSendFormat === 'INTERACTIVE' ? 'rgba(16, 185, 129, 0.1)' : '#ffffff',
                      color: productSendFormat === 'INTERACTIVE' ? '#059669' : 'var(--text-main, #334155)',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    ✨ Interactive WhatsApp Catalog
                  </button>
                  <button
                    type="button"
                    onClick={() => setProductSendFormat('NORMAL_TEXT')}
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 600,
                      border: productSendFormat === 'NORMAL_TEXT' ? '1.5px solid #10b981' : '1px solid var(--border-color, #cbd5e1)',
                      background: productSendFormat === 'NORMAL_TEXT' ? 'rgba(16, 185, 129, 0.1)' : '#ffffff',
                      color: productSendFormat === 'NORMAL_TEXT' ? '#059669' : 'var(--text-main, #334155)',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    💬 Normal Text Message with Products
                  </button>
                </div>
              </div>

              {/* Selection Mode Tabs */}
              <div style={{ display: 'flex', gap: '8px', background: 'var(--bg-main, #f8fafc)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-color, #e2e8f0)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setProductMessageType('MULTI');
                    setSelectedProduct(null);
                    setSelectedProductsList([]);
                  }}
                  style={{
                    flex: 1,
                    fontSize: '12px',
                    padding: '8px 10px',
                    borderRadius: '7px',
                    fontWeight: 600,
                    border: 'none',
                    background: productMessageType === 'MULTI' ? '#10b981' : 'transparent',
                    color: productMessageType === 'MULTI' ? '#ffffff' : 'var(--text-main, #475569)',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  Multi-Product List
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProductMessageType('SINGLE');
                    setSelectedProduct(null);
                    setSelectedProductsList([]);
                  }}
                  style={{
                    flex: 1,
                    fontSize: '12px',
                    padding: '8px 10px',
                    borderRadius: '7px',
                    fontWeight: 600,
                    border: 'none',
                    background: productMessageType === 'SINGLE' ? '#10b981' : 'transparent',
                    color: productMessageType === 'SINGLE' ? '#ffffff' : 'var(--text-main, #475569)',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  Single Product
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProductMessageType('CATALOG_LINK');
                    setSelectedProduct(null);
                    setSelectedProductsList([]);
                  }}
                  style={{
                    flex: 1,
                    fontSize: '12px',
                    padding: '8px 10px',
                    borderRadius: '7px',
                    fontWeight: 600,
                    border: 'none',
                    background: productMessageType === 'CATALOG_LINK' ? '#10b981' : 'transparent',
                    color: productMessageType === 'CATALOG_LINK' ? '#ffffff' : 'var(--text-main, #475569)',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  Entire Shop
                </button>
              </div>

              {productMessageType === 'MULTI' && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>List Title / Header Text</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. Featured Collection"
                    value={productMessageHeader}
                    onChange={(e) => setProductMessageHeader(e.target.value)}
                    style={{ background: 'var(--bg-main, #f8fafc)', border: '1px solid var(--border-color, #cbd5e1)', color: 'var(--text-main, #0f172a)' }}
                  />
                </div>
              )}

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>Body Text / Message Description</label>
                <textarea
                  className="form-control"
                  placeholder={
                    productMessageType === 'CATALOG_LINK'
                      ? 'e.g. Click below to view all our products!'
                      : 'e.g. Take a look at these items we handpicked for you!'
                  }
                  value={productMessageText}
                  onChange={(e) => setProductMessageText(e.target.value)}
                  rows={2}
                  style={{ minHeight: '60px', resize: 'vertical', background: 'var(--bg-main, #f8fafc)', border: '1px solid var(--border-color, #cbd5e1)', color: 'var(--text-main, #0f172a)' }}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>Footer Text (Optional)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Powered by Intency CRM"
                  value={productMessageFooter}
                  onChange={(e) => setProductMessageFooter(e.target.value)}
                  style={{ background: 'var(--bg-main, #f8fafc)', border: '1px solid var(--border-color, #cbd5e1)', color: 'var(--text-main, #0f172a)' }}
                />
              </div>

              {productMessageType !== 'CATALOG_LINK' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main, #1e293b)', marginBottom: 0 }}>
                      {productMessageType === 'SINGLE' ? 'Select Product' : `Select Products (${selectedProductsList.length}/30)`}
                    </label>
                    {productMessageType === 'MULTI' && selectedProductsList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedProductsList([])}
                        style={{ fontSize: '11px', color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 500 }}
                      >
                        Clear Selected
                      </button>
                    )}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <Search size={16} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted, #94a3b8)' }} />
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Search catalog products by name or SKU..."
                      value={productSearchQuery}
                      onChange={(e) => setProductSearchQuery(e.target.value)}
                      style={{ paddingLeft: '32px', fontSize: '12.5px', background: 'var(--bg-main, #f8fafc)', border: '1px solid var(--border-color, #cbd5e1)', color: 'var(--text-main, #0f172a)' }}
                    />
                  </div>

                  <div style={{
                    maxHeight: '210px',
                    overflowY: 'auto',
                    border: '1px solid var(--border-color, #cbd5e1)',
                    borderRadius: '10px',
                    background: 'var(--bg-main, #f8fafc)'
                  }}>
                    {isLoadingProductsModal ? (
                      <div style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted, #64748b)', fontSize: '13px' }}>
                        Loading catalog products...
                      </div>
                    ) : syncedProducts.length === 0 ? (
                      <div style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted, #64748b)', fontSize: '13px' }}>
                        No synced products found. Please sync your Catalog in Meta Settings / Commerce.
                      </div>
                    ) : (
                      syncedProducts
                        .filter(p => p.status === 'active' && (
                          p.name.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
                          p.retailerId.toLowerCase().includes(productSearchQuery.toLowerCase())
                        ))
                        .map(p => {
                          const isSelected = productMessageType === 'SINGLE'
                            ? selectedProduct?._id === p._id
                            : selectedProductsList.some(item => item._id === p._id);

                          return (
                            <div
                              key={p._id}
                              onClick={() => {
                                if (productMessageType === 'SINGLE') {
                                  setSelectedProduct(p);
                                } else {
                                  if (selectedProductsList.some(item => item._id === p._id)) {
                                    setSelectedProductsList(selectedProductsList.filter(item => item._id !== p._id));
                                  } else {
                                    if (selectedProductsList.length >= 30) {
                                      showToastMsg('You can select a maximum of 30 products.', 'error');
                                      return;
                                    }
                                    setSelectedProductsList([...selectedProductsList, p]);
                                  }
                                }
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '12px',
                                padding: '10px 12px',
                                borderBottom: '1px solid var(--border-color, #f1f5f9)',
                                background: isSelected ? 'rgba(16, 185, 129, 0.08)' : '#ffffff',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              <div style={{ width: '38px', height: '38px', borderRadius: '6px', background: '#f1f5f9', border: '1px solid #e2e8f0', overflow: 'hidden', display: 'flex', justifyContent: 'center', alignItems: 'center', flexShrink: 0 }}>
                                {p.imageUrl ? (
                                  <img src={p.imageUrl} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                ) : (
                                  <ShoppingBag size={18} style={{ opacity: 0.3, color: '#64748b' }} />
                                )}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main, #0f172a)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted, #64748b)', marginTop: '2px' }}>SKU: {p.retailerId} | {p.currency} {p.price.toFixed(2)}</div>
                              </div>
                              <div>
                                {productMessageType === 'SINGLE' ? (
                                  <input
                                    type="radio"
                                    name="selected_product"
                                    checked={isSelected}
                                    onChange={() => setSelectedProduct(p)}
                                    style={{ accentColor: '#10b981', width: '16px', height: '16px', cursor: 'pointer' }}
                                  />
                                ) : (
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    readOnly
                                    style={{ accentColor: '#10b981', width: '16px', height: '16px', cursor: 'pointer' }}
                                  />
                                )}
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer" style={{
              padding: '14px 20px',
              borderTop: '1px solid var(--border-color, #e2e8f0)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-card, #ffffff)'
            }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted, #64748b)' }}>
                {productMessageType === 'SINGLE'
                  ? (selectedProduct ? `1 product selected` : 'No product selected')
                  : productMessageType === 'MULTI'
                  ? `${selectedProductsList.length} product(s) selected`
                  : 'Full catalog shop link'}
              </span>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: 600,
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    color: '#334155',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    isSendingMessage ||
                    (productMessageType === 'SINGLE' && !selectedProduct) ||
                    (productMessageType === 'MULTI' && selectedProductsList.length === 0)
                  }
                  onClick={handleSendCatalogMessage}
                  style={{
                    padding: '8px 18px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: 600,
                    background: '#10b981',
                    border: 'none',
                    color: '#ffffff',
                    cursor: 'pointer',
                    boxShadow: '0 2px 4px rgba(16, 185, 129, 0.2)',
                    opacity: (isSendingMessage || (productMessageType === 'SINGLE' && !selectedProduct) || (productMessageType === 'MULTI' && selectedProductsList.length === 0)) ? 0.6 : 1
                  }}
                >
                  {isSendingMessage ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- CONTACT ADD / EDIT MODAL --- */}
      {isContactModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-content">
            <div className="modal-header">
              <h2>{editingContact ? 'Edit Contact Details' : 'Add New WhatsApp Contact'}</h2>
              <button className="modal-close" onClick={() => setIsContactModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveContact} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Full Name</label>
                <input
                  type="text"
                  className="form-control"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="e.g. John Doe"
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Phone Number (with Country Code)</label>
                <input
                  type="tel"
                  className="form-control"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="e.g. 919876543210"
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Email Address</label>
                <input
                  type="email"
                  className="form-control"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="e.g. john@example.com"
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Tags (separated by comma)</label>
                <input
                  type="text"
                  className="form-control"
                  value={contactTags}
                  onChange={(e) => setContactTags(e.target.value)}
                  placeholder="e.g. Lead, VIP, Hot"
                />
              </div>

              {/* Custom Attributes Editor */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Custom Fields</span>
                  <button
                    type="button"
                    onClick={() => setModalCustomFields(prev => [...prev, { key: '', value: '' }])}
                    className="btn btn-secondary"
                    style={{ padding: '2px 8px', fontSize: '10px' }}
                  >
                    + Add Field
                  </button>
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                  {modalCustomFields.map((field, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Label"
                        value={field.key}
                        onChange={(e) => {
                          const next = [...modalCustomFields];
                          next[idx].key = e.target.value;
                          setModalCustomFields(next);
                        }}
                        style={{ flex: 1, padding: '6px', fontSize: '12px' }}
                        required
                      />
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Value"
                        value={field.value}
                        onChange={(e) => {
                          const next = [...modalCustomFields];
                          next[idx].value = e.target.value;
                          setModalCustomFields(next);
                        }}
                        style={{ flex: 2, padding: '6px', fontSize: '12px' }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setModalCustomFields(prev => prev.filter((_, i) => i !== idx))}
                        style={{ padding: '4px', background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsContactModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Contact
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- WHATSAPP CALL PERMISSION MODAL --- */}
      {isCallPermissionModalOpen && selectedContact && (
        <div className="modal-overlay" onClick={() => setIsCallPermissionModalOpen(false)}>
          <div
            className="glass-panel modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '520px', width: '100%', borderRadius: '16px', overflow: 'hidden' }}
          >
            <div className="modal-header" style={{ padding: '18px 24px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '36px', height: '36px', borderRadius: '10px',
                  background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981'
                }}>
                  <PhoneCall size={18} />
                </div>
                <div>
                  <h2 style={{ fontSize: '17px', margin: 0, fontWeight: 600 }}>WhatsApp Call Permission</h2>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted, #64748b)' }}>
                    {selectedContact.name} ({selectedContact.phone})
                  </p>
                </div>
              </div>
              <button
                className="modal-close"
                onClick={() => setIsCallPermissionModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* 24-Hour Customer Service Window Status */}
              <div style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: callPermissionWindowInfo?.isOpen ? 'rgba(16, 185, 129, 0.08)' : 'rgba(245, 158, 11, 0.08)',
                border: callPermissionWindowInfo?.isOpen ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid rgba(245, 158, 11, 0.25)',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: callPermissionWindowInfo?.isOpen ? '#059669' : '#d97706' }}>
                    24-Hour Customer Window
                  </span>
                  <span style={{
                    fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '12px',
                    background: callPermissionWindowInfo?.isOpen ? '#d1fae5' : '#fef3c7',
                    color: callPermissionWindowInfo?.isOpen ? '#065f46' : '#92400e'
                  }}>
                    {isCheckingWindow ? 'Checking...' : callPermissionWindowInfo?.isOpen ? 'OPEN' : 'CLOSED (>24h)'}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '12px', color: '#475569', lineHeight: 1.4 }}>
                  {isCheckingWindow
                    ? 'Verifying customer interaction timestamps...'
                    : callPermissionWindowInfo?.isOpen
                    ? 'Customer messaged recently. Free-form interactive call permission request will be sent directly.'
                    : 'More than 24 hours since customer\'s last message. Meta-approved Call Permission template will be dispatched.'}
                </p>
              </div>

              {/* Current Permission Status */}
              <div style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: selectedContact.callPermission?.status === 'GRANTED'
                  ? 'rgba(16, 185, 129, 0.08)'
                  : selectedContact.callPermission?.status === 'DECLINED'
                  ? 'rgba(239, 68, 68, 0.08)'
                  : selectedContact.callPermission?.status === 'REQUEST_SENT'
                  ? 'rgba(59, 130, 246, 0.08)'
                  : 'rgba(0, 0, 0, 0.03)',
                border: selectedContact.callPermission?.status === 'GRANTED'
                  ? '1px solid rgba(16, 185, 129, 0.25)'
                  : selectedContact.callPermission?.status === 'DECLINED'
                  ? '1px solid rgba(239, 68, 68, 0.25)'
                  : selectedContact.callPermission?.status === 'REQUEST_SENT'
                  ? '1px solid rgba(59, 130, 246, 0.25)'
                  : '1px solid rgba(0, 0, 0, 0.08)',
                display: 'flex',
                alignItems: 'center',
                gap: '12px'
              }}>
                <div style={{
                  width: '32px', height: '32px', borderRadius: '50%',
                  background: selectedContact.callPermission?.status === 'GRANTED'
                    ? 'rgba(16, 185, 129, 0.2)'
                    : selectedContact.callPermission?.status === 'DECLINED'
                    ? 'rgba(239, 68, 68, 0.2)'
                    : selectedContact.callPermission?.status === 'REQUEST_SENT'
                    ? 'rgba(59, 130, 246, 0.2)'
                    : 'rgba(0, 0, 0, 0.08)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                }}>
                  {selectedContact.callPermission?.status === 'GRANTED' ? (
                    <CheckCircle2 size={16} color="#059669" />
                  ) : selectedContact.callPermission?.status === 'DECLINED' ? (
                    <PhoneOff size={16} color="#dc2626" />
                  ) : selectedContact.callPermission?.status === 'REQUEST_SENT' ? (
                    <Clock size={16} color="#2563eb" />
                  ) : (
                    <Info size={16} color="#64748b" />
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#1e293b' }}>
                      Current Permission Status
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: selectedContact.callPermission?.status === 'GRANTED' ? '#059669' : selectedContact.callPermission?.status === 'DECLINED' ? '#dc2626' : selectedContact.callPermission?.status === 'REQUEST_SENT' ? '#2563eb' : '#64748b' }}>
                      {selectedContact.callPermission?.status || 'NOT REQUESTED'}
                    </span>
                  </div>
                  <span style={{ fontSize: '11.5px', color: '#64748b' }}>
                    {selectedContact.callPermission?.status === 'GRANTED'
                      ? 'Permission granted. You can initiate calls at any time.'
                      : selectedContact.callPermission?.status === 'REQUEST_SENT'
                      ? 'Request was sent. Awaiting customer reply on WhatsApp.'
                      : selectedContact.callPermission?.status === 'DECLINED'
                      ? 'Customer previously rejected permission. You may re-request permission.'
                      : 'Permission must be obtained before calling.'}
                  </span>
                </div>
              </div>

              {/* Body Text for Interactive Request OR Template Selector if Window Closed */}
              {callPermissionWindowInfo?.isOpen ? (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                    Permission Request Message (Interactive)
                  </label>
                  <textarea
                    className="form-control"
                    rows={3}
                    value={callPermissionCustomText}
                    onChange={(e) => setCallPermissionCustomText(e.target.value)}
                    placeholder="Enter message text explaining why you are requesting to call..."
                    style={{ fontSize: '13px', resize: 'vertical' }}
                  />
                  <span style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px', display: 'block' }}>
                    The customer will receive an official WhatsApp prompt with <strong>Accept</strong> and <strong>Decline</strong> buttons.
                  </span>
                </div>
              ) : (
                (() => {
                  const approvedCallPerms = templates.filter(t => {
                    const isApproved = (t.metaStatus || t.status) === 'APPROVED';
                    const comps = Array.isArray(t.components) ? t.components : [];
                    const hasCallPermComp = comps.some((c: any) => c.type === 'call_permission_request' || c.type === 'CALL_PERMISSION_REQUEST');
                    return isApproved && (t.subCategory === 'CALLING_PERMISSION_REQUEST' || t.type === 'CALL_PERMISSION' || hasCallPermComp);
                  });

                  if (approvedCallPerms.length === 0) {
                    return (
                      <div style={{
                        padding: '14px',
                        borderRadius: '10px',
                        background: 'rgba(245, 158, 11, 0.08)',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#b45309', fontWeight: 600, fontSize: '13px' }}>
                          <AlertTriangle size={16} />
                          <span>No Approved Calling Permission Templates</span>
                        </div>
                        <p style={{ margin: 0, fontSize: '12px', color: '#78350f', lineHeight: 1.45 }}>
                          Since the customer's 24-hour service window is closed, Meta requires an approved <strong>Calling permissions request</strong> template to initiate voice call permission requests outside the window.
                        </p>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setIsCallPermissionModalOpen(false);
                            handleOpenTemplateModal(null, 'CALLING_PERMISSION_REQUEST', 'UTILITY');
                          }}
                          style={{
                            alignSelf: 'flex-start',
                            fontSize: '12px',
                            padding: '6px 12px',
                            marginTop: '4px',
                            background: '#ffffff',
                            border: '1px solid #d97706',
                            color: '#b45309',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <Plus size={14} /> Create Calling Permission Template
                        </button>
                      </div>
                    );
                  }

                  const activeTpl = approvedCallPerms.find(t => t.name === (selectedCallPermTemplateName || approvedCallPerms[0].name)) || approvedCallPerms[0];

                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <label className="form-label" style={{ fontSize: '12px', fontWeight: 600, margin: 0 }}>
                            Select Calling Permission Template
                          </label>
                          <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 600 }}>Meta Verified</span>
                        </div>
                        <CustomDropdown
                          className="form-control"
                          value={selectedCallPermTemplateName || approvedCallPerms[0]?.name}
                          onChange={(e: any) => setSelectedCallPermTemplateName(e.target.value)}
                          options={approvedCallPerms.map(t => ({
                            value: t.name,
                            label: `${t.name} (${t.category} • ${t.language})`
                          }))}
                        />
                      </div>

                      {/* Selected Template Live Preview Card */}
                      <div style={{
                        background: 'rgba(0, 0, 0, 0.03)',
                        border: '1px solid rgba(0, 0, 0, 0.08)',
                        borderRadius: '10px',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--accent-primary, #1e4d3b)' }}>
                            Template Message Preview ({activeTpl.category})
                          </span>
                          <span style={{ fontSize: '10px', background: '#dcfce7', color: '#15803d', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }}>
                            APPROVED
                          </span>
                        </div>
                        <div style={{ fontSize: '12.5px', color: '#334155', lineHeight: 1.45, whiteSpace: 'pre-wrap', background: '#ffffff', padding: '10px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                          {activeTpl.body?.replace(/\{\{1\}\}/g, selectedContact.name || 'Customer')}
                        </div>
                        <div style={{
                          background: '#f0fdf4',
                          color: '#059669',
                          fontWeight: 600,
                          fontSize: '12px',
                          textAlign: 'center',
                          padding: '7px 10px',
                          borderRadius: '6px',
                          border: '1px dashed #10b981',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px'
                        }}>
                          <span>Choose preference ⌄</span>
                        </div>
                      </div>
                      <span style={{ fontSize: '11px', color: '#64748b' }}>
                        This template will be sent outside the 24-hour window in compliance with WhatsApp Cloud API rules.
                      </span>
                    </div>
                  );
                })()
              )}
            </div>

            <div className="modal-footer" style={{ padding: '16px 24px', background: 'rgba(0,0,0,0.02)', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsCallPermissionModalOpen(false)}
              >
                Close
              </button>
              {selectedContact.callPermission?.status === 'GRANTED' ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setIsCallPermissionModalOpen(false);
                    handleInitiateWhatsAppCall(selectedContact.phone);
                  }}
                  disabled={isInitiatingWhatsAppCallLoading}
                  style={{ background: '#10b981', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Phone size={14} />
                  {isInitiatingWhatsAppCallLoading ? 'Initiating Call...' : 'Call Contact Now'}
                </button>
              ) : (
                (() => {
                  const isClosed = !callPermissionWindowInfo?.isOpen;
                  const approvedCallPerms = templates.filter(t => {
                    const isApproved = (t.metaStatus || t.status) === 'APPROVED';
                    const comps = Array.isArray(t.components) ? t.components : [];
                    const hasCallPermComp = comps.some((c: any) => c.type === 'call_permission_request' || c.type === 'CALL_PERMISSION_REQUEST');
                    return isApproved && (t.subCategory === 'CALLING_PERMISSION_REQUEST' || t.type === 'CALL_PERMISSION' || hasCallPermComp);
                  });
                  const noTemplatesWhenClosed = isClosed && approvedCallPerms.length === 0;

                  return (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={noTemplatesWhenClosed ? () => {
                        setIsCallPermissionModalOpen(false);
                        handleOpenTemplateModal(null, 'CALLING_PERMISSION_REQUEST', 'UTILITY');
                      } : handleSendCallPermissionRequest}
                      disabled={isRequestingCallPermission}
                      style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      {noTemplatesWhenClosed ? (
                        <>
                          <Plus size={14} />
                          Create Template
                        </>
                      ) : (
                        <>
                          <PhoneCall size={14} />
                          {isRequestingCallPermission
                            ? 'Sending...'
                            : isClosed
                            ? 'Send Calling Permission Template'
                            : 'Send Permission Request'}
                        </>
                      )}
                    </button>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- CONTACT IMPORT MODAL --- */}
      {isImportModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>Import Contacts from Spreadsheet</h2>
              <button
                className="modal-close"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportingFile(null);
                }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleImportContacts} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  background: 'rgba(30, 77, 59, 0.04)',
                  border: '2px dashed #0f382c',
                  padding: '20px',
                  borderRadius: '8px',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  alignItems: 'center'
                }}
              >
                <FileText size={40} color="#06b6d4" />
                <span style={{ fontSize: '14px', fontWeight: 600 }}>Upload CSV or XLSX file</span>
                <span style={{ fontSize: '12px', color: 'var(--text-muted, #475569)' }}>
                  Supported headers: Name, Phone (or Number), Email, Tags. Any other columns will be auto-imported as Custom Fields!
                </span>

                <input
                  type="file"
                  accept=".csv, .xlsx, .xls"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setImportingFile(e.target.files[0]);
                    }
                  }}
                  style={{ display: 'none' }}
                  id="spreadsheet-import-input"
                  required
                />

                <label
                  htmlFor="spreadsheet-import-input"
                  className="btn btn-secondary"
                  style={{ marginTop: '12px', cursor: 'pointer' }}
                >
                  Select File
                </label>

                {importingFile && (
                  <span style={{ fontSize: '13px', color: '#10b981', fontWeight: 500, marginTop: '8px' }}>
                    Selected: {importingFile.name} ({Math.round(importingFile.size / 1024)} KB)
                  </span>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setIsImportModalOpen(false);
                    setImportingFile(null);
                  }}
                  disabled={isImporting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isImporting || !importingFile}>
                  {isImporting ? 'Importing...' : 'Start Import'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {renderTemplateDesignerModals()}



      {/* --- PREVIEW MODAL --- */}
      {isPreviewModalOpen && previewTemplate && (
        <div className="modal-overlay" style={{ zIndex: 1200 }}>
          <div className="glass-panel modal-content animate-fade-in" style={{ maxWidth: '800px', width: '95%', padding: '24px' }}>
            <div className="modal-header">
              <h2>Template Live Preview</h2>
              <button className="modal-close" onClick={() => setIsPreviewModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'row', gap: '24px', flexWrap: 'wrap' }}>
              {/* Left Column: Sample Inputs */}
              <div style={{ flex: '1 1 350px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '12px' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#f3f4f6', margin: '0 0 4px 0' }}>{previewTemplate.name || previewTemplate.title}</h3>
                  <span className="badge" style={{ fontSize: '10px', background: 'rgba(16, 185, 129, 0.2)', color: '#34d399' }}>{previewTemplate.category}</span>
                  <span className="badge badge-tag" style={{ fontSize: '10px', marginLeft: '8px' }}>{previewTemplate.language}</span>
                </div>

                <p style={{ fontSize: '13px', color: '#9ca3af', margin: 0 }}>
                  Specify values below to simulate parameters in your WhatsApp template live.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {parseVariables(previewTemplate.body || '').map((v, idx) => (
                    <div key={v} className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontSize: '12px', color: '#38bdf8' }}>
                        Value for Parameter {v}
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder={`e.g. Value for ${v}`}
                        value={previewSamples[idx] || ''}
                        onChange={(e) => {
                          const next = [...previewSamples];
                          next[idx] = e.target.value;
                          setPreviewSamples(next);
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Column: WhatsApp UI rendering */}
              <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.2)', borderRadius: '12px', padding: '24px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#9ca3af', marginBottom: '12px', alignSelf: 'flex-start' }}>Real-time WhatsApp UI Preview</span>
                <div style={{
                  width: '100%',
                  maxWidth: '320px',
                  background: '#0b141a',
                  backgroundImage: 'url("https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png")',
                  backgroundSize: 'contain',
                  borderRadius: '12px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
                }}>
                  <div style={{
                    background: '#1f2c34',
                    borderRadius: '8px',
                    padding: '10px',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
                    color: '#e9edef',
                    fontSize: '14px',
                    lineHeight: '1.4'
                  }}>
                    {previewTemplate.imageUrl && (
                      <div style={{
                        background: '#182229',
                        borderRadius: '6px',
                        padding: '6px',
                        marginBottom: '8px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden'
                      }}>
                        <img src={previewTemplate.imageUrl} alt="Sample Image" style={{ maxWidth: '100%', maxHeight: '120px', borderRadius: '4px', objectFit: 'cover' }} />
                      </div>
                    )}

                    <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {(() => {
                        let text = previewTemplate.body || '';
                        const vars = parseVariables(previewTemplate.body || '');
                        for (let i = 0; i < vars.length; i++) {
                          const varPlaceholder = vars[i];
                          const val = previewSamples[i] || varPlaceholder;
                          text = text.split(varPlaceholder).join(val);
                        }
                        return text;
                      })()}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: '10px', color: '#8696a0', marginTop: '4px' }}>
                      <span>10:30 AM</span>
                    </div>
                  </div>

                  {previewTemplate.buttons && previewTemplate.buttons.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '2px' }}>
                      {previewTemplate.buttons.map((btn: any, idx: number) => (
                        <div
                          key={idx}
                          style={{
                            background: '#1f2c34',
                            color: '#00a884',
                            fontWeight: 600,
                            fontSize: '13px',
                            textAlign: 'center',
                            padding: '8px',
                            borderRadius: '8px',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px'
                          }}
                        >
                          {(previewTemplate.category?.toUpperCase() === 'AUTHENTICATION' || btn.type === 'COPY_CODE')
                            ? <span>📋</span>
                            : (btn.type === 'URL' && <span>🔗</span>)}
                          <span>{btn.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '16px', marginTop: '16px', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button className="btn btn-secondary" onClick={() => setIsPreviewModalOpen(false)}>
                Close Preview
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setIsPreviewModalOpen(false);
                  handleSelectPredefinedTemplate(previewTemplate);
                }}
              >
                Use this Template &gt;
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- SEND TEMPLATE MESSAGE PARAMETERS MODAL --- */}
      {isSendTemplateModalOpen && sendingTemplate && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="glass-panel modal-content animate-fade-in" style={{ maxWidth: '500px', width: '90%' }}>
            <div className="modal-header">
              <h2>Send Template: {sendingTemplate.name}</h2>
              <button className="modal-close" onClick={() => setIsSendTemplateModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSendTemplateMessage} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: '12px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.06)' }}>
                <span style={{ fontSize: '11px', textTransform: 'uppercase', color: '#000', display: 'block', marginBottom: '4px' }}>Template Body Structure</span>
                <p style={{ margin: 0, fontSize: '13px', color: '#0f382f', whiteSpace: 'pre-wrap' }}>{sendingTemplate.body}</p>
              </div>

              {/* 1. Header Media Parameter Input */}
              {sendingTemplate.header && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(sendingTemplate.header.type) && (
                <div className="form-group">
                  <label className="form-label">
                    Upload {sendingTemplate.header.type.toLowerCase()} file for header
                  </label>
                  <input
                    type="file"
                    className="form-control"
                    accept={sendingTemplate.header.type === 'IMAGE' ? 'image/*' : sendingTemplate.header.type === 'VIDEO' ? 'video/*' : 'application/pdf'}
                    onChange={async (e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        const file = e.target.files[0];
                        try {
                          const base64 = await fileToBase64(file);
                          setSendTemplateHeaderParam(base64);
                        } catch (err) {
                          showToastMsg('Failed to read file', 'error');
                        }
                      }
                    }}
                    required
                  />
                </div>
              )}

              {/* 2. Header Text Variable Parameter Input */}
              {sendingTemplate.header && sendingTemplate.header.type === 'TEXT' && parseVariables(sendingTemplate.header.text || '').length > 0 && (
                <div className="form-group">
                  <label className="form-label">Header Title Placeholders Value</label>
                  <input
                    type="text"
                    className="form-control"
                    value={sendTemplateHeaderParam}
                    onChange={(e) => setSendTemplateHeaderParam(e.target.value)}
                    placeholder="Provide variable text"
                    required
                  />
                </div>
              )}

              {/* 3. Body Parameter Inputs */}
              {parseVariables(sendingTemplate.body).map((v, i) => (
                <div key={v} className="form-group">
                  <label className="form-label">Placeholder {v} Value</label>
                  <input
                    type="text"
                    className="form-control"
                    value={sendTemplateBodyParams[i] || ''}
                    onChange={(e) => {
                      const next = [...sendTemplateBodyParams];
                      next[i] = e.target.value;
                      setSendTemplateBodyParams(next);
                    }}
                    placeholder={`Insert text value for ${v}`}
                    required
                  />
                </div>
              ))}

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsSendTemplateModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmittingSendTemplate}>
                  {isSubmittingSendTemplate ? 'Sending Template...' : 'Send Template Message'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- USER PROFILE EDIT MODAL --- */}
      {isProfileModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-content animate-fade-in" style={{ maxWidth: '520px', width: '90%' }}>
            <div className="modal-header">
              <h2>{currentUser?.role === 'agent' ? 'Account Profile' : 'Edit Account Profile'}</h2>
              <button className="modal-close" onClick={() => setIsProfileModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            {currentUser?.role === 'agent' && (
              <div style={{ padding: '10px 14px', background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: '6px', fontSize: '12px', color: '#93c5fd', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                <Info size={16} color="#60a5fa" style={{ flexShrink: 0 }} />
                <span>Profile details are view-only and can only be modified by your Account Owner / Team Leader.</span>
              </div>
            )}

            <form onSubmit={handleUpdateProfile} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Full Name</label>
                <input
                  type="text"
                  className="form-control"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="e.g. John Doe"
                  disabled={currentUser?.role === 'agent'}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Email Address</label>
                <input
                  type="email"
                  className="form-control"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  placeholder="e.g. you@domain.com"
                  disabled={currentUser?.role === 'agent'}
                  required
                />
              </div>

              {currentUser?.role !== 'agent' && (
                <div className="form-group credential-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">New Password</label>
                  <input
                    type={showProfilePassword ? 'text' : 'password'}
                    className="form-control"
                    value={profilePassword}
                    onChange={(e) => setProfilePassword(e.target.value)}
                    placeholder="Type new password (leave blank to keep current)"
                  />
                  <button
                    type="button"
                    className="token-toggle-btn"
                    onClick={() => setShowProfilePassword(!showProfilePassword)}
                    style={{ top: '32px' }}
                  >
                    {showProfilePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                  <p style={{ fontSize: '11px', color: '#9ca3af', marginTop: '6px', lineHeight: '1.4' }}>
                    <strong>Note:</strong> If you leave the password field blank, your existing password remains unchanged. If you forgot your old password, you can directly set a new one by typing it here.
                  </p>
                </div>
              )}

              <div className="modal-footer">
                {currentUser?.role === 'agent' ? (
                  <button type="button" className="btn btn-secondary" onClick={() => setIsProfileModalOpen(false)}>
                    Close
                  </button>
                ) : (
                  <>
                    <button type="button" className="btn btn-secondary" onClick={() => setIsProfileModalOpen(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={isSubmittingProfile}>
                      {isSubmittingProfile ? 'Saving...' : 'Save Changes'}
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
      {/* --- NOTIFICATIONS MODAL --- */}
      {isNotificationOpen && (
        <div className="modal-overlay notifications-modal-overlay" style={{ zIndex: 1100 }}>
          <div className="glass-panel modal-content notifications-modal-content animate-fade-in" style={{ background: '#ffffff', color: '#0f172a', border: '1px solid #cbd5e1', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', marginBottom: '14px' }}>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#0f172a', margin: 0, fontSize: '18px', fontWeight: 700 }}>
                <Bell size={22} style={{ color: 'var(--accent-primary, #2563eb)' }} />
                <span>System Notifications</span>
              </h2>
              <button className="modal-close" onClick={() => { setIsNotificationOpen(false); setIsNotifSelectionMode(false); setSelectedNotifIds([]); }} style={{ color: '#64748b' }}>
                <X size={20} />
              </button>
            </div>

            {/* Batch Actions & Select All Toolbar */}
            {notifications.length > 0 && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 14px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                marginBottom: '14px',
                flexWrap: 'wrap',
                gap: '8px'
              }}>
                {!isNotifSelectionMode ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsNotifSelectionMode(true)}
                      className="btn"
                      style={{
                        padding: '6px 12px',
                        fontSize: '12px',
                        fontWeight: 600,
                        background: '#e0e7ff',
                        color: '#4338ca',
                        border: '1px solid #c7d2fe',
                        borderRadius: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer'
                      }}
                    >
                      <CheckCircle2 size={14} />
                      <span>Select Notifications</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleClearAllNotifications}
                      className="btn"
                      style={{
                        padding: '6px 12px',
                        fontSize: '12px',
                        fontWeight: 500,
                        background: '#fee2e2',
                        color: '#dc2626',
                        border: '1px solid #fca5a5',
                        borderRadius: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer'
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Clear All</span>
                    </button>
                  </>
                ) : (
                  <>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600, color: '#1e293b', userSelect: 'none' }}>
                      <input
                        type="checkbox"
                        checked={notifications.length > 0 && selectedNotifIds.length === notifications.length}
                        onChange={handleToggleSelectAllNotifications}
                        style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary, #2563eb)', cursor: 'pointer' }}
                      />
                      <span>Select All ({selectedNotifIds.length}/{notifications.length})</span>
                    </label>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {selectedNotifIds.length > 0 && (
                        <button
                          type="button"
                          onClick={handleDeleteSelectedNotifications}
                          className="btn"
                          style={{
                            padding: '5px 12px',
                            fontSize: '12px',
                            fontWeight: 600,
                            background: '#ef4444',
                            color: '#0f382c',
                            border: '1px solid #dc2626',
                            borderRadius: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            cursor: 'pointer'
                          }}
                        >
                          <Trash2 size={13} />
                          <span>Delete ({selectedNotifIds.length})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleClearAllNotifications}
                        className="btn"
                        style={{
                          padding: '5px 12px',
                          fontSize: '12px',
                          fontWeight: 500,
                          background: '#fee2e2',
                          color: '#dc2626',
                          border: '1px solid #fca5a5',
                          borderRadius: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          cursor: 'pointer'
                        }}
                      >
                        <Trash2 size={13} />
                        <span>Clear All</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsNotifSelectionMode(false);
                          setSelectedNotifIds([]);
                        }}
                        className="btn"
                        style={{
                          padding: '5px 12px',
                          fontSize: '12px',
                          fontWeight: 500,
                          background: '#f1f5f9',
                          color: '#475569',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          cursor: 'pointer'
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="notifications-modal-body">
              {notifications.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
                  <Bell size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
                  <p style={{ margin: 0, fontSize: '14px', fontWeight: 500 }}>All caught up! No notifications for you.</p>
                </div>
              ) : (
                (() => {
                  const sortedNotifications = [...notifications].sort((a, b) => {
                    if (a.starred && !b.starred) return -1;
                    if (!a.starred && b.starred) return 1;
                    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
                  });

                  return sortedNotifications.map((notif) => {
                    const isExpanded = expandedNotifId === notif._id;
                    const previewText = notif.message.substring(0, 60) + (notif.message.length > 60 ? '...' : '');

                    return (
                      <div
                        key={notif._id}
                        style={{
                          background: notif.read ? '#ffffff' : '#f0f9ff',
                          borderLeft: `4px solid ${notif.starred ? '#eab308' :
                            notif.type === 'ERROR' ? '#ef4444' :
                              notif.type === 'WARNING' ? '#f59e0b' :
                                notif.type === 'SUCCESS' ? '#10b981' :
                                  'var(--accent-primary, #2563eb)'
                            }`,
                          padding: '12px 14px',
                          borderRadius: '8px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '12px',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          border: notif.read ? '1px solid #e2e8f0' : '1px solid #bae6fd',
                          boxShadow: notif.read ? 'none' : '0 2px 8px rgba(14, 165, 233, 0.08)',
                          marginBottom: '8px'
                        }}
                        onClick={() => {
                          setExpandedNotifId(isExpanded ? null : notif._id);
                          handleReadNotification(notif._id);
                        }}
                      >
                        {isNotifSelectionMode && (
                          <div style={{ display: 'flex', alignItems: 'center', paddingTop: '2px' }} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selectedNotifIds.includes(notif._id)}
                              onChange={() => {
                                setSelectedNotifIds(prev =>
                                  prev.includes(notif._id) ? prev.filter(id => id !== notif._id) : [...prev, notif._id]
                                );
                              }}
                              style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary, #2563eb)', cursor: 'pointer' }}
                            />
                          </div>
                        )}

                        <div style={{ flexGrow: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '0 0 6px 0' }}>
                            {!notif.read && (
                              <span style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                background: '#2563eb',
                                display: 'inline-block',
                                boxShadow: '0 0 6px rgba(37, 99, 235, 0.4)',
                                flexShrink: 0
                              }} />
                            )}
                            <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>
                              {notif.title}
                            </h4>
                            {notif.starred && (
                              <span style={{
                                background: '#fef3c7',
                                color: '#b45309',
                                border: '1px solid #fde68a',
                                fontSize: '9px',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                fontWeight: 'bold',
                                marginLeft: '6px'
                              }}>PINNED</span>
                            )}
                          </div>
                          <p style={{
                            margin: 0,
                            fontSize: '13px',
                            color: '#334155',
                            lineHeight: '1.4',
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            fontWeight: notif.read ? 400 : 500
                          }}>
                            {isExpanded ? notif.message : previewText}
                          </p>
                          <span style={{ fontSize: '11px', color: '#64748b', marginTop: '6px', display: 'block', fontWeight: 500 }}>
                            {new Date(notif.createdAt).toLocaleString()}
                          </span>
                        </div>

                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                          <button
                            className="action-btn"
                            title={notif.starred ? "Unstar Notification" : "Star Notification"}
                            onClick={() => handleToggleStarNotification(notif._id, !!notif.starred)}
                            style={{
                              padding: '6px',
                              background: 'transparent',
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              borderRadius: '4px',
                              transition: 'background 0.2s'
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                          >
                            {notif.starred ? (
                              <Star size={16} fill="#eab308" color="#eab308" />
                            ) : (
                              <Star size={16} color="#9ca3af" />
                            )}
                          </button>

                          <button
                            className="action-btn"
                            title="Delete Notification"
                            onClick={() => handleDeleteNotification(notif._id)}
                            style={{
                              padding: '6px',
                              background: 'transparent',
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              borderRadius: '4px',
                              transition: 'background 0.2s',
                              color: '#9ca3af'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)';
                              e.currentTarget.style.color = '#ef4444';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent';
                              e.currentTarget.style.color = '#9ca3af';
                            }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    );
                  });
                })()
              )}
            </div>

            <div className="modal-footer" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px', marginTop: '12px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setIsNotificationOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Team Member Dialog Modal Overlay */}
      {isTeamModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-card" style={{ width: '450px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 600, fontFamily: 'var(--font-display)' }}>
                {editingTeamMember ? 'Edit Team Member Details' : 'Invite Workspace Team Member'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setIsTeamModalOpen(false);
                  setEditingTeamMember(null);
                  setShowTeamPassword(false);
                  setShowTeamConfirmPassword(false);
                }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddOrUpdateTeamMember} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Full Name</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. John Doe"
                  value={teamForm.name}
                  onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Email Address (Login ID)</label>
                <input
                  type="email"
                  className="form-control"
                  placeholder="e.g. agent@business.com"
                  value={teamForm.email}
                  onChange={(e) => setTeamForm({ ...teamForm, email: e.target.value })}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Phone Number (with Country Code)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. 91XXXXXXXXXX"
                  value={teamForm.phone}
                  onChange={(e) => setTeamForm({ ...teamForm, phone: e.target.value })}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, color: '#0f382c' }}>Module Permissions Access</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px', background: 'rgba(0,0,0,0.2)', padding: '12px 14px', borderRadius: '8px', border: '1px solid var(--border-color)', marginTop: '4px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={agentPermissions.inbox}
                      onChange={(e) => setAgentPermissions({ ...agentPermissions, inbox: e.target.checked })}
                      style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)', margin: 0 }}
                    />
                    <span>Inbox Chat</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={agentPermissions.contacts}
                      onChange={(e) => setAgentPermissions({ ...agentPermissions, contacts: e.target.checked })}
                      style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)', margin: 0 }}
                    />
                    <span>Contacts</span>
                  </label>

                  {currentUser?.featuresEnabled?.templates !== false && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={agentPermissions.templates}
                        onChange={(e) => setAgentPermissions({ ...agentPermissions, templates: e.target.checked })}
                        style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)', margin: 0 }}
                      />
                      <span>Templates</span>
                    </label>
                  )}

                  {currentUser?.featuresEnabled?.bulkSender !== false && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={agentPermissions.campaigns}
                        onChange={(e) => setAgentPermissions({ ...agentPermissions, campaigns: e.target.checked })}
                        style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)', margin: 0 }}
                      />
                      <span>Campaigns</span>
                    </label>
                  )}

                  {currentUser?.featuresEnabled?.automation !== false && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={agentPermissions.automation}
                        onChange={(e) => setAgentPermissions({ ...agentPermissions, automation: e.target.checked })}
                        style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)', margin: 0 }}
                      />
                      <span>Automation</span>
                    </label>
                  )}

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={agentPermissions.settings}
                      onChange={(e) => setAgentPermissions({ ...agentPermissions, settings: e.target.checked })}
                      style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)', margin: 0 }}
                    />
                    <span>Meta Settings</span>
                  </label>
                </div>
              </div>

              {editingTeamMember && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Account Status</label>
                  <CustomDropdown
                    value={editingTeamMember.status}
                    onChange={(e) => setEditingTeamMember({ ...editingTeamMember, status: e.target.value })}
                    options={[
                      { value: 'active', label: 'Active' },
                      { value: 'inactive', label: 'Inactive' },
                      { value: 'suspended', label: 'Suspended' }
                    ]}
                    style={{ background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '10px' }}
                  />
                </div>
              )}

              <div className="form-group credential-field" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  {editingTeamMember ? 'Change Password (Leave blank to keep current)' : 'Password'}
                </label>
                <input
                  type={showTeamPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder={editingTeamMember ? 'Enter new password...' : 'Minimum 8 characters'}
                  value={teamForm.password}
                  onChange={(e) => setTeamForm({ ...teamForm, password: e.target.value })}
                  required={!editingTeamMember}
                />
                <button
                  type="button"
                  className="token-toggle-btn"
                  onClick={() => setShowTeamPassword(!showTeamPassword)}
                  style={{ top: '32px' }}
                >
                  {showTeamPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
                {/* Password strength meter */}
                {teamForm.password && (
                  <div style={{ marginTop: '8px' }}>
                    {(() => {
                      const val = teamForm.password;
                      let score = 0;
                      if (val.length >= 8) score++;
                      if (/[A-Z]/.test(val)) score++;
                      if (/[a-z]/.test(val)) score++;
                      if (/\d/.test(val)) score++;
                      if (/[@$!%*?&]/.test(val)) score++;

                      const pct = (score / 5) * 100;
                      const color = score <= 2 ? '#ef4444' : score <= 4 ? '#f59e0b' : '#10b981';
                      const text = score <= 2 ? 'Weak' : score <= 4 ? 'Medium' : 'Strong! Fully Secure';

                      return (
                        <div>
                          <div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.08)', borderRadius: '2px', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: color, transition: 'width 0.3s ease' }} />
                          </div>
                          <span style={{ fontSize: '11px', color, fontWeight: 'bold', display: 'block', marginTop: '4px' }}>
                            Strength: {text}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              <div className="form-group credential-field" style={{ marginBottom: 0 }}>
                <label className="form-label">Confirm Password</label>
                <input
                  type={showTeamConfirmPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Repeat password"
                  value={teamForm.confirmPassword}
                  onChange={(e) => setTeamForm({ ...teamForm, confirmPassword: e.target.value })}
                  required={!!teamForm.password}
                />
                <button
                  type="button"
                  className="token-toggle-btn"
                  onClick={() => setShowTeamConfirmPassword(!showTeamConfirmPassword)}
                  style={{ top: '32px' }}
                >
                  {showTeamConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              {/* Password strength details */}
              {!editingTeamMember && (
                <div style={{ padding: '8px 12px', background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '6px', fontSize: '11px', color: '#9ca3af', lineHeight: 1.4 }}>
                  <p style={{ fontWeight: 600, color: '#0f382c', marginBottom: '2px' }}>Security Guidelines:</p>
                  <ul style={{ paddingLeft: '14px', margin: 0 }}>
                    <li>Must be at least 8 characters long</li>
                    <li>Include an uppercase and a lowercase letter</li>
                    <li>Include at least one digit and a special character</li>
                  </ul>
                </div>
              )}

              <div style={{ display: 'flex', gap: '12px', marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setIsTeamModalOpen(false);
                    setEditingTeamMember(null);
                  }}
                  style={{ flex: 1 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmittingTeam}
                  style={{ flex: 1 }}
                >
                  {isSubmittingTeam ? 'Saving...' : editingTeamMember ? 'Save Changes' : 'Invite Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- CHAT ITEM CONTEXT MENU POPUP (Right-click & Double-click on Chat List) --- */}
      {chatContextMenu && chatContextMenu.contact && (
        <div
          className="chat-context-menu"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: `${chatContextMenu.y}px`,
            left: `${chatContextMenu.x}px`,
            zIndex: 99999,
            minWidth: '200px',
            background: 'rgba(15, 23, 42, 0.96)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: '12px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 10px 10px -5px rgba(0, 0, 0, 0.4)',
            padding: '6px',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px'
          }}
        >
          <div style={{ padding: '6px 10px', fontSize: '11px', fontWeight: 600, color: 'var(--accent-secondary)', borderBottom: '1px solid rgba(255,255,255,0.06)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {chatContextMenu.contact.name}
          </div>

          {/* 1. Star / Unstar Chat */}
          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const target = chatContextMenu.contact;
              setChatContextMenu(null);
              handleToggleStarForContact(target);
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
              color: '#f3f4f6',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background 0.15s ease'
            }}
          >
            <Star size={15} fill={chatContextMenu.contact.isStarred ? '#eab308' : 'none'} color={chatContextMenu.contact.isStarred ? '#eab308' : '#9ca3af'} />
            <span>{chatContextMenu.contact.isStarred ? 'Unstar Chat' : 'Star Chat'}</span>
          </button>

          {/* 2. Action Needed / Flag Toggle */}
          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const target = chatContextMenu.contact;
              setChatContextMenu(null);
              handleToggleNeedsActionForContact(target);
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
              color: '#f3f4f6',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background 0.15s ease'
            }}
          >
            <Flag size={15} fill={chatContextMenu.contact.needsAction ? '#ef4444' : 'none'} color={chatContextMenu.contact.needsAction ? '#ef4444' : '#9ca3af'} />
            <span>{chatContextMenu.contact.needsAction ? 'Remove Action Flag' : 'Mark Action Needed'}</span>
          </button>

          <div style={{ height: '1px', background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />

          {/* 3. Clear Chat */}
          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const target = chatContextMenu.contact;
              setChatContextMenu(null);
              handleClearChatForContact(target);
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

          {/* 4. Delete Chat */}
          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const target = chatContextMenu.contact;
              setChatContextMenu(null);
              handleDeleteChatAndContact(target);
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
            <span>Delete Chat</span>
          </button>

          <div style={{ height: '1px', background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />

          {/* 5. Select Multiple Chats */}
          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const target = chatContextMenu.contact;
              setIsMultiSelectMode(true);
              if (target?.phone) {
                setSelectedChatPhones([target.phone]);
              }
              setChatContextMenu(null);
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
              color: '#38bdf8',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background 0.15s ease'
            }}
          >
            <CheckSquare size={15} color="#38bdf8" />
            <span>Select Multiple Chats</span>
          </button>
        </div>
      )}

      {/* 2-Day Access Expiration Warning Popup Modal */}
      {showExpiryWarningModal && currentUser && currentUser.accessEndDate && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          zIndex: 999999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            backgroundColor: '#1e293b',
            border: '1px solid #f59e0b',
            borderRadius: '12px',
            maxWidth: '480px',
            width: '100%',
            padding: '24px',
            color: '#f8fafc',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                backgroundColor: 'rgba(245, 158, 11, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#f59e0b',
                flexShrink: 0
              }}>
                <Clock size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: '#fbbf24' }}>
                  {activeSystemMessages.expiry_warning?.title || 'Account Access Expiring Soon'}
                </h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#9ca3af' }}>
                  Subscription Expiry Warning
                </p>
              </div>
            </div>

            <div style={{
              backgroundColor: 'rgba(15, 23, 42, 0.6)',
              padding: '14px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(245, 158, 11, 0.2)',
              fontSize: '13px',
              lineHeight: 1.5,
              color: '#e2e8f0'
            }}>
              {activeSystemMessages.expiry_warning?.content || 'Your CRM access period is expiring soon (less than 2 days remaining). To ensure uninterrupted service and keep your account active, please contact our support team to extend your subscription.'}
              <div style={{ marginTop: '10px', fontSize: '12px', color: '#f59e0b', fontWeight: 600 }}>
                Expiration Date: {new Date(currentUser.accessEndDate).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })} at {new Date(currentUser.accessEndDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => {
                  setShowExpiryWarningModal(false);
                  setExpiryWarningDismissed(true);
                }}
                style={{
                  padding: '8px 16px',
                  borderRadius: '6px',
                  backgroundColor: 'transparent',
                  border: '1px solid #475569',
                  color: '#cbd5e1',
                  fontSize: '13px',
                  fontWeight: 500,
                  cursor: 'pointer'
                }}
              >
                I Understand
              </button>
              <button
                type="button"
                onClick={() => {
                  const prefillObj = activeSystemMessages.whatsapp_prefills?.[0];
                  const targetPhone = activeSystemMessages.expiry_warning?.phone || prefillObj?.phone || '916355225282';
                  const text = prefillObj?.content || 'Hello Support Team, I want to extend my CRM access period.';
                  const cleanPhone = targetPhone.replace(/\D/g, '');
                  window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
                }}
                style={{
                  padding: '8px 18px',
                  borderRadius: '6px',
                  backgroundColor: '#f59e0b',
                  border: 'none',
                  color: '#0f172a',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                Contact Support
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp-Style In-CRM Image Preview Modal with Direct Download */}
      {imagePreviewModal && imagePreviewModal.isOpen && (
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
          onClick={() => setImagePreviewModal(null)}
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
              <Image size={22} style={{ color: '#10b981', flexShrink: 0 }} />
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <div style={{ fontWeight: 600, fontSize: '14px', color: '#f9fafb' }}>
                  {imagePreviewModal.fileName}
                </div>
                {imagePreviewModal.contactName && (
                  <div style={{ fontSize: '11px', color: '#9ca3af' }}>
                    {imagePreviewModal.contactName} {imagePreviewModal.sentAt ? ' · ' + imagePreviewModal.sentAt : ''}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleDirectDownloadPdf(imagePreviewModal.url, imagePreviewModal.fileName)}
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
                  fontWeight: 600
                }}
                title="Download Image"
              >
                <Download size={14} /> Download Image
              </button>

              <button
                type="button"
                onClick={() => setImagePreviewModal(null)}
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
              src={imagePreviewModal.url}
              alt={imagePreviewModal.fileName}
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

      {/* WhatsApp-Style In-CRM PDF Viewer Modal */}
      {pdfPreviewModal && pdfPreviewModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            backdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            animation: 'fadeIn 0.2s ease-out'
          }}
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
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', overflow: 'hidden' }}>
              <FileText size={22} style={{ color: '#3b82f6', flexShrink: 0 }} />
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <div style={{ fontWeight: 600, fontSize: '14px', color: '#f9fafb' }}>
                  {pdfPreviewModal.fileName}
                </div>
                {pdfPreviewModal.contactName && (
                  <div style={{ fontSize: '11px', color: '#9ca3af' }}>
                    {pdfPreviewModal.contactName} {pdfPreviewModal.sentAt ? `· ${pdfPreviewModal.sentAt}` : ''}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleDirectDownloadPdf(pdfPreviewModal.url, pdfPreviewModal.fileName)}
                style={{
                  padding: '6px 14px',
                  fontSize: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  borderRadius: '6px',
                  cursor: 'pointer'
                }}
                title="Download PDF"
              >
                <Download size={14} /> Download
              </button>
              {/* Print button disabled/hidden as per request, kept for future use if needed
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  if (pdfIframeRef.current && pdfIframeRef.current.contentWindow) {
                    try {
                      pdfIframeRef.current.contentWindow.focus();
                      pdfIframeRef.current.contentWindow.print();
                    } catch (e) {
                      console.error('Print iframe error:', e);
                    }
                  }
                }}
                style={{ padding: '6px 14px', fontSize: '12px', borderRadius: '6px', cursor: 'pointer' }}
                title="Print PDF"
              >
                Print
              </button>
              */}
              <button
                onClick={() => setPdfPreviewModal(null)}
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

          {/* Embedded PDF Viewer Iframe */}
          <div style={{ flex: 1, backgroundColor: '#1f2937', position: 'relative' }}>
            <iframe
              ref={pdfIframeRef}
              src={`${pdfPreviewModal.url}#toolbar=0`}
              title={pdfPreviewModal.fileName}
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                backgroundColor: '#1f2937'
              }}
            />
          </div>
        </div>
      )}
      {/* Active WhatsApp Call Alert Floating Modal */}
      {activeCallAlert && (() => {
        const callObj = activeCallAlert.call || activeCallAlert;
        const contactObj = activeCallAlert.contact;
        const targetPhone = callObj.contactPhone || callObj.from || callObj.to || '';
        const callerName = contactObj?.name || targetPhone || 'Unknown Contact';
        const callIdDisplay = callObj.internalCallId || callObj.wacid || callObj.callId || 'N/A';
        const callStatus = callObj.status || 'RINGING';
        const isOutgoing = callObj.direction === 'OUTGOING' || activeCallAlert?.role === 'caller';
        const isAnswered = ['ANSWERED'].includes(callStatus) || (callObj.answeredAt && callStatus === 'CONNECTED') || (isOutgoing && callStatus === 'CONNECTED');
        const isRinging = !isAnswered && ['RINGING', 'OFFER', 'INITIATED', 'CONNECT', 'OFFERED'].includes(callStatus);
        const isConnected = isAnswered;

        const handleCallAction = async (action: 'ACCEPT' | 'REJECT' | 'END') => {
          stopIncomingRingtone();
          let browserSdpAnswer: string | null = null;

          if (action === 'ACCEPT') {
            const offerSdp = activeCallAlert?.sdpOffer || callObj.rawMetadata?.session?.sdp || null;
            if (offerSdp) {
              const sdpResult = await initializeWebRTCAndAnswer(offerSdp);
              browserSdpAnswer = sdpResult || null;
            }

            setActiveCallAlert((prev: any) => {
              if (!prev) return prev;
              const prevCall = prev.call || prev;
              return {
                ...prev,
                call: { ...prevCall, status: 'ANSWERED', answeredAt: new Date() }
              };
            });
          } else {
            cleanupWebRTC();
          }

          try {
            const res = await fetch(`${API_BASE}/calling/action`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                callId: callIdDisplay,
                action,
                sdpAnswer: browserSdpAnswer
              })
            });
            const data = await res.json();
            if (res.ok) {
              if (action === 'ACCEPT') {
                showToastMsg(`WhatsApp call answered with ${callerName}`, 'success');
              } else if (action === 'REJECT') {
                showToastMsg('Call rejected', 'info');
                setActiveCallAlert(null);
              } else if (action === 'END') {
                showToastMsg('Call ended', 'info');
                setActiveCallAlert(null);
              }
            } else {
              showToastMsg(data.error || 'Call action failed', 'error');
            }
          } catch (err: any) {
            showToastMsg(err.message || 'Call action error', 'error');
          }
        };

        return (
          <div
            style={{
              position: 'fixed',
              top: '24px',
              right: '24px',
              zIndex: 999999,
              width: '380px',
              backgroundColor: 'rgba(17, 24, 39, 0.96)',
              border: isConnected ? '1px solid rgba(16, 185, 129, 0.6)' : isOutgoing ? '1px solid rgba(59, 130, 246, 0.5)' : '1px solid rgba(239, 68, 68, 0.5)',
              borderRadius: '14px',
              padding: '18px',
              boxShadow: '0 12px 35px rgba(0, 0, 0, 0.6), 0 0 20px rgba(16, 185, 129, 0.25)',
              backdropFilter: 'blur(16px)',
              animation: 'slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                backgroundColor: isConnected ? 'rgba(16, 185, 129, 0.2)' : isOutgoing ? 'rgba(59, 130, 246, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                border: isConnected ? '1px solid rgba(16, 185, 129, 0.4)' : isOutgoing ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isConnected ? '#10b981' : isOutgoing ? '#3b82f6' : '#ef4444',
                flexShrink: 0
              }}>
                {isConnected ? <PhoneCall size={24} className="animate-pulse" /> : isOutgoing ? <PhoneOutgoing size={24} className="animate-pulse" /> : <PhoneIncoming size={24} className="animate-bounce" />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: isConnected ? '#10b981' : isOutgoing ? '#60a5fa' : '#f59e0b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {isConnected ? 'WhatsApp Call Active' : isOutgoing ? 'Calling Contact...' : 'Incoming WhatsApp Call'}
                  </span>
                  <span className="badge" style={{ fontSize: '10px', background: isConnected ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)', color: isConnected ? '#34d399' : '#fbbf24' }}>
                    {callStatus}
                  </span>
                </div>
                <h4 style={{ margin: '3px 0 0 0', fontSize: '16px', fontWeight: 600, color: '#f9fafb', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {callerName}
                </h4>
                {contactObj?.phone && (
                  <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#9ca3af' }}>
                    {contactObj.phone}
                  </p>
                )}
                <p style={{ margin: '2px 0 0 0', fontSize: '11px', color: '#6b7280' }}>
                  Call ID: {callIdDisplay.slice(-10)}
                </p>
              </div>
              <button
                onClick={() => {
                  stopIncomingRingtone();
                  setActiveCallAlert(null);
                }}
                style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer', padding: '4px' }}
                title="Minimize Alert"
              >
                <X size={18} />
              </button>
            </div>

            {/* Interactive Call Action Buttons */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
              {isOutgoing ? (
                <button
                  type="button"
                  className="btn"
                  style={{
                    flex: 1,
                    backgroundColor: '#ef4444',
                    color: 'white',
                    fontSize: '12px',
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    borderRadius: '8px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  onClick={() => handleCallAction('END')}
                >
                  <PhoneOff size={16} /> {isConnected ? 'End Call' : 'Cancel Call'}
                </button>
              ) : (
                <>
                  {isRinging && (
                    <>
                      <button
                        type="button"
                        className="btn"
                        style={{
                          flex: 1,
                          backgroundColor: '#10b981',
                          color: 'white',
                          fontSize: '12px',
                          padding: '8px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          borderRadius: '8px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                        onClick={() => handleCallAction('ACCEPT')}
                      >
                        <Phone size={16} /> Pick Up Call
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{
                          backgroundColor: '#ef4444',
                          color: 'white',
                          fontSize: '12px',
                          padding: '8px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          borderRadius: '8px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                        onClick={() => handleCallAction('REJECT')}
                      >
                        <PhoneOff size={16} /> Decline
                      </button>
                    </>
                  )}

                  {isConnected && (
                    <button
                      type="button"
                      className="btn"
                      style={{
                        flex: 1,
                        backgroundColor: '#ef4444',
                        color: 'white',
                        fontSize: '12px',
                        padding: '8px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        borderRadius: '8px',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                      onClick={() => handleCallAction('END')}
                    >
                      <PhoneOff size={16} /> End Call
                    </button>
                  )}
                </>
              )}

              {/* Microphone Mute Toggle */}
              <button
                type="button"
                className="btn btn-secondary"
                style={{
                  backgroundColor: isCallMuted ? 'rgba(239, 68, 68, 0.25)' : 'rgba(255, 255, 255, 0.1)',
                  color: isCallMuted ? '#ef4444' : '#f9fafb',
                  border: isCallMuted ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
                  fontSize: '12px',
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '8px',
                  cursor: 'pointer'
                }}
                onClick={() => {
                  if (localStreamRef.current) {
                    const tracks = localStreamRef.current.getAudioTracks();
                    tracks.forEach(t => { t.enabled = isCallMuted; });
                    setIsCallMuted(!isCallMuted);
                    showToastMsg(!isCallMuted ? 'Microphone muted' : 'Microphone active', 'info');
                  }
                }}
                title={isCallMuted ? 'Unmute Microphone' : 'Mute Microphone'}
              >
                {isCallMuted ? <MicOff size={16} /> : <Mic size={16} />}
              </button>

              {/* Speaker Volume Toggle */}
              <button
                type="button"
                className="btn btn-secondary"
                style={{
                  backgroundColor: isCallSpeakerMuted ? 'rgba(239, 68, 68, 0.25)' : 'rgba(255, 255, 255, 0.1)',
                  color: isCallSpeakerMuted ? '#ef4444' : '#f9fafb',
                  border: isCallSpeakerMuted ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
                  fontSize: '12px',
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '8px',
                  cursor: 'pointer'
                }}
                onClick={() => {
                  const audioEl = remoteAudioRef.current || (document.getElementById('remoteWhatsAppAudio') as HTMLAudioElement);
                  if (audioEl) {
                    audioEl.muted = !isCallSpeakerMuted;
                    setIsCallSpeakerMuted(!isCallSpeakerMuted);
                    showToastMsg(!isCallSpeakerMuted ? 'Speaker muted' : 'Speaker unmuted', 'info');
                  }
                }}
                title={isCallSpeakerMuted ? 'Unmute Speaker' : 'Mute Speaker'}
              >
                {isCallSpeakerMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>

              <button
                className="btn btn-secondary"
                style={{ fontSize: '12px', padding: '8px 12px', cursor: 'pointer' }}
                onClick={() => {
                  if (targetPhone) {
                    const match = contacts.find(c => c.phone.replace(/\D/g, '') === targetPhone.replace(/\D/g, ''));
                    if (match) {
                      setSelectedContact(match);
                      setActiveTab('inbox');
                    } else {
                      showToastMsg(`Contact ${targetPhone} not found in CRM contacts`, 'info');
                    }
                  }
                  stopIncomingRingtone();
                  setActiveCallAlert(null);
                }}
              >
                Chat
              </button>
            </div>
          </div>
        );
      })()}
      {/* Hidden WebRTC Remote Audio Stream Element */}
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />

      {/* Team Calling Modal Overlay */}
      {activeTeamCall && (
        <React.Suspense fallback={null}>
          <TeamCallModal
            currentUserId={currentUser?._id}
            currentUserName={currentUser?.name || currentUser?.email || 'You'}
            callData={activeTeamCall}
            socket={socketRef.current}
            apiBaseUrl={SERVER_BASE}
            token={token || ''}
            onClose={() => setActiveTeamCall(null)}
          />
        </React.Suspense>
      )}

      {/* --- PREMIUM CONFIRMATION MODAL --- */}
      {confirmModal.isOpen && (
        <div className="modal-overlay custom-confirm-overlay" style={{ zIndex: 3000 }}>
          <div
            className="glass-panel modal-content animate-fade-in custom-confirm-box"
            style={{
              maxWidth: '420px',
              width: '90%',
              padding: '24px',
              borderRadius: '20px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.18)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '16px',
              margin: 'auto'
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                background: confirmModal.type === 'danger'
                  ? 'rgba(239, 68, 68, 0.12)'
                  : confirmModal.type === 'warning'
                    ? 'rgba(245, 158, 11, 0.12)'
                    : 'rgba(59, 130, 246, 0.12)',
                border: confirmModal.type === 'danger'
                  ? '1px solid rgba(239, 68, 68, 0.25)'
                  : confirmModal.type === 'warning'
                    ? '1px solid rgba(245, 158, 11, 0.25)'
                    : '1px solid rgba(59, 130, 246, 0.25)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: confirmModal.type === 'danger' ? '#ef4444' : confirmModal.type === 'warning' ? '#f59e0b' : '#3b82f6',
                boxShadow: confirmModal.type === 'danger' ? '0 0 20px rgba(239, 68, 68, 0.15)' : 'none'
              }}
            >
              <AlertTriangle size={28} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f382c' }}>
                {confirmModal.title}
              </h3>
              <p style={{ margin: 0, fontSize: '13.5px', color: '#475569', lineHeight: 1.5 }}>
                {confirmModal.message}
              </p>
            </div>

            <div style={{ display: 'flex', gap: '10px', width: '100%', marginTop: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                style={{
                  flex: 1,
                  padding: '10px 16px',
                  fontSize: '13px',
                  borderRadius: '10px',
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  cursor: 'pointer',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                {confirmModal.cancelText}
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmModal.onConfirm;
                  setConfirmModal(prev => ({ ...prev, isOpen: false }));
                  if (action) action();
                }}
                style={{
                  flex: 1,
                  padding: '10px 16px',
                  fontSize: '13px',
                  borderRadius: '10px',
                  background: confirmModal.type === 'danger'
                    ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
                    : confirmModal.type === 'warning'
                      ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
                      : 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                  color: '#ffffff',
                  border: 'none',
                  boxShadow: confirmModal.type === 'danger'
                    ? '0 4px 14px rgba(239, 68, 68, 0.4)'
                    : '0 4px 14px rgba(59, 130, 246, 0.4)',
                  cursor: 'pointer',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                {confirmModal.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action Processing & Loading Modal Animation Overlay */}
      {chatActionLoading.isLoading && (
        <div
          className="modal-overlay custom-confirm-overlay"
          style={{
            zIndex: 999999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(10px)',
            animation: 'fadeIn 0.2s ease-out'
          }}
        >
          <div
            className="glass-panel modal-content animate-fade-in"
            style={{
              maxWidth: '420px',
              width: '90%',
              padding: '28px 24px',
              borderRadius: '20px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 60px -12px rgba(0, 0, 0, 0.4)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
              margin: 'auto'
            }}
          >
            {/* Spinning & Pulsing Icon Animation */}
            <div
              style={{
                position: 'relative',
                width: '64px',
                height: '64px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '50%',
                  border: '3px solid rgba(16, 185, 129, 0.15)',
                  borderTopColor: '#10b981',
                  animation: 'spin 0.9s linear infinite'
                }}
              />
              <div
                style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '50%',
                  background: 'rgba(16, 185, 129, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#10b981'
                }}
              >
                <RefreshCw size={22} className="animate-spin" style={{ animationDuration: '2.5s' }} />
              </div>
            </div>

            {/* Title & Subtitle */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: '#0f382c' }}>
                {chatActionLoading.title || 'Processing Action...'}
              </h3>
              <p style={{ margin: 0, fontSize: '13px', color: '#64748b', lineHeight: 1.5 }}>
                {chatActionLoading.subtitle || 'Please wait, do not close or refresh this page.'}
              </p>
            </div>

            {/* Smooth Indeterminate Progress Bar */}
            <div
              style={{
                width: '100%',
                height: '5px',
                background: '#f1f5f9',
                borderRadius: '999px',
                overflow: 'hidden',
                position: 'relative',
                marginTop: '4px'
              }}
            >
              <div
                className="indeterminate-progress-bar"
                style={{
                  height: '100%',
                  width: '45%',
                  background: 'linear-gradient(90deg, #10b981, #059669)',
                  borderRadius: '999px'
                }}
              />
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11px',
                color: '#059669',
                fontWeight: 600,
                background: 'rgba(16, 185, 129, 0.08)',
                padding: '4px 10px',
                borderRadius: '12px'
              }}
            >
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
              Safe Sync in progress
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Catalog & Commerce Interactive Modals (lazy-mounted on demand) */}
      {showCatalogBuilderModal && (
        <React.Suspense fallback={null}>
          <CatalogMessageBuilder
            isOpen={showCatalogBuilderModal}
            onClose={() => setShowCatalogBuilderModal(false)}
            selectedContactPhone={selectedContact?.phone || ''}
            catalogId={settings?.catalogId || ''}
            token={token || ''}
            apiBase={API_BASE}
            onSuccess={() => { if (selectedContact?.phone) fetchMessages(selectedContact.phone); }}
            showToastMsg={showToastMsg}
          />
        </React.Suspense>
      )}

      {showSPMBuilderModal && (
        <React.Suspense fallback={null}>
          <SPMBuilder
            isOpen={showSPMBuilderModal}
            onClose={() => setShowSPMBuilderModal(false)}
            selectedContactPhone={selectedContact?.phone || ''}
            catalogId={settings?.catalogId || ''}
            token={token || ''}
            apiBase={API_BASE}
            onSuccess={() => { if (selectedContact?.phone) fetchMessages(selectedContact.phone); }}
            showToastMsg={showToastMsg}
          />
        </React.Suspense>
      )}

      {showMPMBuilderModal && (
        <React.Suspense fallback={null}>
          <MPMBuilder
            isOpen={showMPMBuilderModal}
            onClose={() => setShowMPMBuilderModal(false)}
            selectedContactPhone={selectedContact?.phone || ''}
            catalogId={settings?.catalogId || ''}
            token={token || ''}
            apiBase={API_BASE}
            onSuccess={() => { if (selectedContact?.phone) fetchMessages(selectedContact.phone); }}
            showToastMsg={showToastMsg}
          />
        </React.Suspense>
      )}

      {showCarouselBuilderModal && (
        <React.Suspense fallback={null}>
          <ProductCarouselBuilder
            isOpen={showCarouselBuilderModal}
            onClose={() => setShowCarouselBuilderModal(false)}
            selectedContactPhone={selectedContact?.phone || ''}
            catalogId={settings?.catalogId || ''}
            token={token || ''}
            apiBase={API_BASE}
            onSuccess={() => { if (selectedContact?.phone) fetchMessages(selectedContact.phone); }}
            showToastMsg={showToastMsg}
          />
        </React.Suspense>
      )}

      {showOrderListModal && (
        <React.Suspense fallback={null}>
          <OrderListModal
            isOpen={showOrderListModal}
            onClose={() => setShowOrderListModal(false)}
            token={token || ''}
            apiBase={API_BASE}
            showToastMsg={showToastMsg}
          />
        </React.Suspense>
      )}

      {activeMPMModalData.isOpen && (
        <React.Suspense fallback={null}>
          <MPMSectionListModal
            isOpen={activeMPMModalData.isOpen}
            onClose={() => setActiveMPMModalData({ ...activeMPMModalData, isOpen: false })}
            headerText={activeMPMModalData.headerText}
            bodyText={activeMPMModalData.bodyText}
            footerText={activeMPMModalData.footerText}
            sections={activeMPMModalData.sections}
            businessName={selectedContact?.name || 'Catalog Menu'}
          />
        </React.Suspense>
      )}

      {isSendFlowModalOpen && selectedContact && (
        <React.Suspense fallback={null}>
          <SendFlowModal
            isOpen={isSendFlowModalOpen}
            onClose={() => setIsSendFlowModalOpen(false)}
            contactPhone={selectedContact.phone}
            contactName={selectedContact.name}
            token={token || ''}
            API_BASE={API_BASE}
            showToastMsg={showToastMsg}
            onFlowSent={() => {
              if (selectedContact?.phone) fetchMessages(selectedContact.phone);
            }}
          />
        </React.Suspense>
      )}

      {/* Hidden Audio element for playing WebRTC WhatsApp call stream */}
      <audio
        ref={remoteAudioRef}
        id="remoteWhatsAppAudio"
        autoPlay
        playsInline
        style={{ display: 'none' }}
      />
    </div>
  );
}

export default App;
