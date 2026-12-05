export type AdResponseStatus =
  | 'new'
  | 'unread'
  | 'replied'
  | 'pending'
  | 'interested'
  | 'qualified'
  | 'converted'
  | 'lost';

export interface AdContact {
  _id: string;
  name: string;
  phone: string;
  email?: string;
  tags?: string[];
  about?: string;
  isStarred?: boolean;
  needsAction?: boolean;
  lastActivity?: string;
}

export interface AdTeamMember {
  _id: string;
  name: string;
  email: string;
  role?: string;
  phone?: string;
}

export interface AdResponseItemData {
  _id: string;
  userId: string;
  contactId: AdContact | null;
  contactPhone: string;
  channel: string;
  firstMessageId?: string;
  lastMessageId?: string;
  lastMessageText?: string;
  lastMessageType?: string;
  adId?: string;
  clickId?: string;
  sourceType: string;
  sourceUrl?: string;
  adHeadline?: string;
  adBody?: string;
  adMediaUrl?: string;
  campaignName?: string;
  campaignId?: string;
  responseStatus: AdResponseStatus;
  assignedTo?: AdTeamMember | null;
  firstResponseAt?: string | null;
  lastIncomingMessageAt?: string;
  lastMessageAt?: string;
  unreadCount: number;
  notes?: string;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AdsStats {
  totalResponses: number;
  newResponses: number;
  unreadResponses: number;
  repliedResponses: number;
  convertedResponses: number;
  pendingResponses: number;
}

export interface ServiceWindowStatus {
  isWindowOpen: boolean;
  windowExpiresAt: string | null;
  secondsRemaining: number;
}

export interface MessageItem {
  _id: string;
  contactPhone: string;
  direction: 'INCOMING' | 'OUTGOING';
  type: string;
  content: string;
  fileUrl?: string;
  fileName?: string;
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  metaMessageId?: string;
  createdAt: string;
  referral?: {
    source_type?: string;
    source_id?: string;
    source_url?: string;
    headline?: string;
    body?: string;
    ctwa_clid?: string;
  };
  isAdResponse?: boolean;
}

