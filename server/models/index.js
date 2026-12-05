const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  phone: { type: String, required: true },
  password: { type: String, required: true },
  apiKey: { type: String, unique: true, sparse: true },
  role: { type: String, enum: ['admin', 'user', 'agent'], default: 'user' },
  parentUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  isDeleted: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null },
  status: { type: String, enum: ['active', 'inactive', 'suspended'], default: 'active' },
  lastLogin: { type: Date, default: null },
  lastIP: { type: String, default: null },
  device: { type: String, default: null },
  browser: { type: String, default: null },
  featuresEnabled: {
    templates: { type: Boolean, default: true },
    bulkSender: { type: Boolean, default: true },
    automation: { type: Boolean, default: false },
    teamManagement: { type: Boolean, default: false },
    catalog: { type: Boolean, default: false },
    flows: { type: Boolean, default: false },
    aiNode: { type: Boolean, default: false },
    email: { type: Boolean, default: false },
    groups: { type: Boolean, default: false },
    adsResponses: { type: Boolean, default: false }
  },
  permissions: {
    inbox: { type: Boolean, default: true },
    contacts: { type: Boolean, default: true },
    templates: { type: Boolean, default: true },
    campaigns: { type: Boolean, default: true },
    automation: { type: Boolean, default: true },
    settings: { type: Boolean, default: true }
  },
  apiAccessKeyEnabled: { type: Boolean, default: false },
  accessStartDate: { type: Date, default: null },
  accessEndDate: { type: Date, default: null },
  isTimePeriodOver: { type: Boolean, default: false },
  voiceTaskAssistant: {
    enabled: { type: Boolean, default: false },
    openaiApiKey: { type: String, default: '' },
    authorizedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    authorizedPhones: [{ type: String }]
  },
  taskNotifications: {
    enabled: { type: Boolean, default: true },
    sendMode: { type: String, enum: ['template', 'direct_text'], default: 'template' },
    notifyAssigneeOnCreate: { type: Boolean, default: true },
    assignedTemplateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Template', default: null },
    assignedTemplateName: { type: String, default: '' },
    notifyOwnerOnComplete: { type: Boolean, default: true },
    completedTemplateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Template', default: null },
    completedTemplateName: { type: String, default: '' },
    notifyOwnerOnOverdue: { type: Boolean, default: false },
    overdueTemplateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Template', default: null },
    overdueTemplateName: { type: String, default: '' },
    customOwnerPhone: { type: String, default: '' }
  },
  source: { type: String, enum: ['CRM', 'PARTNER', 'SYSTEM_DEFAULT', 'USER_ENTERED'], default: 'CRM' },
  partnerId: { type: String, default: null, index: true },
  externalUserId: { type: String, default: null, index: true }
}, { timestamps: true });

UserSchema.index({ partnerId: 1, externalUserId: 1 }, { sparse: true });
UserSchema.index({ workspaceId: 1, role: 1, isDeleted: 1, createdAt: -1 });
UserSchema.index({ phone: 1, isDeleted: 1 });

const SettingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  appId: { type: String, required: true },
  appSecret: { type: String, required: true },
  phoneNumberId: { type: String, required: true, unique: true },
  businessAccountId: { type: String, required: true },
  accessToken: { type: String, required: true },
  catalogId: { type: String, default: "" },
  messagingLimitTier: { type: String, default: 'TIER_1K' },
  dailyLimit: { type: Number, default: 1000 },
  qualityRating: { type: String, default: 'UNKNOWN' },
  lastMetaSyncAt: { type: Date, default: null }
}, { timestamps: true });

SettingSchema.index({ businessAccountId: 1 });

const ContactSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  phone: { type: String, required: true },
  email: { type: String },
  tags: [{ type: String }],
  notes: { type: String, default: "" },
  about: { type: String, default: "Hey there! I am using WhatsApp." },
  lastActivity: { type: Date, default: Date.now },
  isStarred: { type: Boolean, default: false },
  needsAction: { type: Boolean, default: false },
  automationPaused: { type: Boolean, default: false },
  customAttributes: { type: Map, of: String, default: {} },
  isAdResponse: { type: Boolean, default: false },
  source: {
    type: { type: String, default: 'organic' },
    platform: { type: String, default: 'whatsapp' },
    adId: { type: String, default: null },
    clickId: { type: String, default: null },
    headline: { type: String, default: null },
    body: { type: String, default: null },
    sourceUrl: { type: String, default: null },
    attributedAt: { type: Date, default: null }
  },
  adReferral: {
    adId: { type: String, default: null },
    clickId: { type: String, default: null },
    headline: { type: String, default: null },
    body: { type: String, default: null },
    sourceUrl: { type: String, default: null },
    attributedAt: { type: Date, default: null }
  },
  assignedAgentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  callPermission: {
    status: {
      type: String,
      enum: ['NOT_REQUESTED', 'REQUEST_SENT', 'GRANTED', 'DECLINED', 'FAILED'],
      default: 'NOT_REQUESTED'
    },
    requestMethod: { type: String, enum: ['INTERACTIVE', 'TEMPLATE', null], default: null },
    phoneNumberId: { type: String, default: null },
    requestedAt: { type: Date, default: null },
    respondedAt: { type: Date, default: null },
    messageId: { type: String, default: null },
    templateName: { type: String, default: null },
    errorDetails: { type: String, default: null }
  }
}, { timestamps: true });

ContactSchema.index({ userId: 1, phone: 1 }, { unique: true });
ContactSchema.index({ userId: 1, lastActivity: -1, _id: -1 });
ContactSchema.index({ userId: 1, assignedAgentId: 1, lastActivity: -1 });
ContactSchema.index({ userId: 1, tags: 1, lastActivity: -1 });
ContactSchema.index({ userId: 1, createdAt: -1 });
ContactSchema.index({ userId: 1, isStarred: 1 }, { partialFilterExpression: { isStarred: true } });

const MessageSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  contactPhone: {
    type: String,
    required: function() { return this.recipientType !== 'group'; },
    default: ''
  },
  recipientType: { type: String, enum: ['individual', 'group'], default: 'individual', index: true },
  groupId: { type: String, default: null, index: true },
  senderParticipantId: { type: String, default: null },
  senderParticipantPhone: { type: String, default: null },
  senderParticipantName: { type: String, default: null },
  direction: { type: String, enum: ['INCOMING', 'OUTGOING'], required: true },
  type: { type: String, default: 'TEXT' },
  content: { type: String, required: true },
  fileUrl: { type: String },
  fileName: { type: String },
  status: { type: String, enum: ['PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED'], default: 'PENDING' },
  metaMessageId: { type: String },
  errorMessage: { type: String },
  senderType: { type: String, enum: ['user', 'contact', 'external'], default: 'user' },
  source: { type: String, enum: ['crm', 'whatsapp', 'external_tool', 'ai_assistant'], default: 'crm' },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  senderName: { type: String, default: null },
  footer: { type: String },
  attachment: {
    type: { type: String },
    url: { type: String },
    filename: { type: String }
  },
  templateName: { type: String },
  header: {
    type: { type: String },
    text: { type: String },
    url: { type: String }
  },
  buttons: [{
    type: { type: String },
    text: { type: String },
    phoneNumber: { type: String },
    url: { type: String },
    couponCode: { type: String },
    urlExample: { type: String }
  }],
  pricing: {
    type: { type: String, default: null },
    category: { type: String, default: null },
    pricingModel: { type: String, default: null }
  },
  readBy: [{
    participantId: { type: String },
    readAt: { type: Date, default: Date.now }
  }],
  deliveredTo: [{
    participantId: { type: String },
    deliveredAt: { type: Date, default: Date.now }
  }],
  referral: {
    source_type: { type: String, default: null },
    source_id: { type: String, default: null },
    source_url: { type: String, default: null },
    headline: { type: String, default: null },
    body: { type: String, default: null },
    ctwa_clid: { type: String, default: null },
    media_type: { type: String, default: null },
    image_url: { type: String, default: null },
    video_url: { type: String, default: null },
    thumbnail_url: { type: String, default: null }
  },
  isAdResponse: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

MessageSchema.index({ userId: 1, createdAt: -1 });
MessageSchema.index({ userId: 1, contactPhone: 1, createdAt: -1 });
MessageSchema.index({ userId: 1, direction: 1, status: 1 });
MessageSchema.index({ userId: 1, recipientType: 1, createdAt: -1 });
MessageSchema.index({ userId: 1, metaMessageId: 1 });
MessageSchema.index({ userId: 1, groupId: 1, createdAt: -1 });
MessageSchema.index({ userId: 1, groupId: 1, direction: 1, status: 1 });

const TemplateSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  category: { type: String, default: 'MARKETING' },
  subCategory: { type: String, default: 'DEFAULT' },
  language: { type: String, default: 'en_US' },
  type: { type: String, default: 'TEXT' },
  status: { type: String, default: 'PENDING' },
  health: { type: String, default: 'UNKNOWN' },
  header: {
    type: { type: String, default: 'NONE' },
    text: { type: String }, 
    handle: { type: String }
  },
  body: { type: String, required: true },
  footer: { type: String },
  buttons: [{
    type: { type: String },
    text: { type: String },
    phoneNumber: { type: String },
    url: { type: String },
    couponCode: { type: String },
    urlExample: { type: String }
  }],
  templateId: { type: String },

  // New Meta fields (Optional)
  wabaId: { type: String, index: true },
  metaTemplateId: { type: String, index: true, sparse: true },
  parameterFormat: { type: String, enum: ['named', 'positional'], default: 'positional' },
  components: { type: mongoose.Schema.Types.Mixed, default: [] },
  variables: { type: mongoose.Schema.Types.Mixed, default: {} },
  rejectionReason: { type: String },
  metaStatus: { type: String },
  qualityRating: { type: String },
  lastSyncedAt: { type: Date },
  addSecurityRecommendation: { type: Boolean, default: false },
  codeExpirationMinutes: { type: Number },
  messageSendTtlSeconds: { type: Number },
  hasCustomValidityPeriod: { type: Boolean, default: false }
}, { timestamps: true });

TemplateSchema.index({ userId: 1, createdAt: -1 });
TemplateSchema.index({ userId: 1, name: 1 });
TemplateSchema.index({ userId: 1, status: 1, createdAt: -1 });
TemplateSchema.index({ userId: 1, templateId: 1 }, { sparse: true });


const AdminSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true }
}, { timestamps: true });

const SuperAdminSchema = new mongoose.Schema({
  name: { type: String, required: true, default: 'Super Admin' },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, default: 'superadmin' }
}, { timestamps: true });

const NotificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, enum: ['INFO', 'WARNING', 'ERROR', 'SUCCESS'], default: 'INFO' },
  read: { type: Boolean, default: false },
  starred: { type: Boolean, default: false }
}, { timestamps: true });

NotificationSchema.index({ userId: 1, createdAt: -1 });

const BulkCampaignSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Template', required: true },
  headerParam: { type: String },
  status: { type: String, enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'SCHEDULED'], default: 'PENDING' },
  totalRecords: { type: Number, default: 0 },
  sentCount: { type: Number, default: 0 },
  deliveredCount: { type: Number, default: 0 },
  readCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  scheduledAt: { type: Date },
  delayPerMessage: { type: Number, default: 0 }
}, { timestamps: true });

BulkCampaignSchema.index({ userId: 1, createdAt: -1 });
BulkCampaignSchema.index({ userId: 1, status: 1 });
BulkCampaignSchema.index({ status: 1, scheduledAt: 1 });

const BulkCampaignLogSchema = new mongoose.Schema({
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'BulkCampaign', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  phone: { type: String, required: true },
  name: { type: String },
  orderId: { type: String },
  amount: { type: String },
  parameters: { type: [String], default: [] },
  metaMessageId: { type: String },
  status: { type: String, enum: ['PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED'], default: 'PENDING' },
  errorMessage: { type: String },
  sentAt: { type: Date }
}, { timestamps: true });

BulkCampaignLogSchema.index({ campaignId: 1, status: 1 });
BulkCampaignLogSchema.index({ userId: 1, campaignId: 1 });
BulkCampaignLogSchema.index({ campaignId: 1, createdAt: 1 });
BulkCampaignLogSchema.index({ campaignId: 1, status: 1, createdAt: 1 });
BulkCampaignLogSchema.index({ userId: 1, metaMessageId: 1 });
BulkCampaignLogSchema.index({ metaMessageId: 1 }, { sparse: true });

const User = mongoose.models.User || mongoose.model('User', UserSchema);
const Admin = mongoose.models.Admin || mongoose.model('Admin', AdminSchema);
const SuperAdmin = mongoose.models.SuperAdmin || mongoose.model('SuperAdmin', SuperAdminSchema);
const Setting = mongoose.models.Setting || mongoose.model('Setting', SettingSchema);
const Contact = mongoose.models.Contact || mongoose.model('Contact', ContactSchema);
const Message = mongoose.models.Message || mongoose.model('Message', MessageSchema);
const Template = mongoose.models.Template || mongoose.model('Template', TemplateSchema);
const Notification = mongoose.models.Notification || mongoose.model('Notification', NotificationSchema);
const BulkCampaign = mongoose.models.BulkCampaign || mongoose.model('BulkCampaign', BulkCampaignSchema);
const BulkCampaignLog = mongoose.models.BulkCampaignLog || mongoose.model('BulkCampaignLog', BulkCampaignLogSchema);

const QuickReplySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  shortcut: { type: String, required: true },
  message: { type: String, required: true }
}, { timestamps: true });

QuickReplySchema.index({ userId: 1, shortcut: 1 }, { unique: true });

const QuickReply = mongoose.models.QuickReply || mongoose.model('QuickReply', QuickReplySchema);

const BusinessProfileLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true }, // e.g. 'UPDATE_FIELDS', 'UPDATE_PHOTO'
  oldValue: { type: mongoose.Schema.Types.Mixed, default: null },
  newValue: { type: mongoose.Schema.Types.Mixed, default: null },
  ipAddress: { type: String }
}, { timestamps: true });

const BusinessProfileLog = mongoose.models.BusinessProfileLog || mongoose.model('BusinessProfileLog', BusinessProfileLogSchema);

const ProductSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  catalogId: { type: String, required: true },
  metaProductId: { type: String, required: true },
  retailerId: { type: String, required: true }, // SKU
  name: { type: String, required: true },
  description: { type: String, default: "" },
  price: { type: Number, required: true },
  currency: { type: String, default: "INR" },
  imageUrl: { type: String, default: "" },
  availability: { type: String, default: "in stock" },
  status: { type: String, default: "active" },
  lastSyncedAt: { type: Date, default: Date.now }
}, { timestamps: true });

ProductSchema.index({ userId: 1, catalogId: 1, metaProductId: 1 }, { unique: true });
ProductSchema.index({ userId: 1, catalogId: 1, retailerId: 1 });

const Product = mongoose.models.Product || mongoose.model('Product', ProductSchema);

const ProductSetSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  catalogId: { type: String, required: true, index: true },
  metaProductSetId: { type: String, required: true },
  name: { type: String, required: true },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  filter: { type: mongoose.Schema.Types.Mixed, default: {} },
  productCount: { type: Number, default: 0 },
  productRetailerIds: [{ type: String }],
  source: { type: String, enum: ['META', 'CRM_DRAFT'], default: 'META' },
  lastSyncedAt: { type: Date, default: Date.now }
}, { timestamps: true });

ProductSetSchema.index({ userId: 1, catalogId: 1, metaProductSetId: 1 }, { unique: true });
ProductSetSchema.index({ userId: 1, catalogId: 1 });

const ProductSet = mongoose.models.ProductSet || mongoose.model('ProductSet', ProductSetSchema);


const TriggerRuleSchema = new mongoose.Schema({
  operator: {
    type: String,
    enum: ['exact', 'contains', 'starts_with', 'ends_with', 'not_equals', 'pattern'],
    default: 'exact'
  },
  value: { type: String, required: true },
  caseSensitive: { type: Boolean, default: false }
}, { _id: false });

const WorkflowSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  trigger: { type: String, default: "hi" },
  triggerRules: { type: [TriggerRuleSchema], default: [] },
  isActive: { type: Boolean, default: false },
  nodes: { type: mongoose.Schema.Types.Mixed, default: {} },
  type: { type: String, enum: ['bot', 'schedule'], default: 'bot' }
}, { timestamps: true });

WorkflowSchema.index({ userId: 1, isActive: 1, type: 1 });
WorkflowSchema.index({ isActive: 1, type: 1 });

const FlowSettingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  googleSheetsUrl: { type: String, default: "" },
  googleSheetsApiKey: { type: String, default: "" },
  googleSheetsServiceAccountEmail: { type: String, default: "" },
  googleSheetsServiceAccountPrivateKey: { type: String, default: "" }
}, { timestamps: true });

const WorkflowSessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  contactPhone: { type: String, required: true },
  currentNodeId: { type: String, required: true },
  workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow', required: true },
  variables: { type: mongoose.Schema.Types.Map, of: mongoose.Schema.Types.Mixed, default: {} },
  conversationHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
  capturedInputs: { type: [mongoose.Schema.Types.Mixed], default: [] },
  subflowStack: [{
    parentWorkflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow' },
    parentCurrentNodeId: { type: String },
    parentVariables: { type: mongoose.Schema.Types.Map, of: mongoose.Schema.Types.Mixed },
    subflowReturnVariable: { type: String, default: "" },
    mode: { type: String, enum: ['sync', 'async', 'forward'], default: 'sync' }
  }],
  runId: { type: String, required: true, default: () => new mongoose.Types.ObjectId().toString() },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  sheetWriteStatus: { type: String, enum: ['not_started', 'pending', 'success', 'failed'], default: 'not_started' },
  lastInteraction: { type: Date, default: Date.now }
}, { timestamps: true });

// TTL Index to auto-expire sessions after 6 hours of inactivity
WorkflowSessionSchema.index({ lastInteraction: 1 }, { expireAfterSeconds: 6 * 60 * 60 });
WorkflowSessionSchema.index({ userId: 1, contactPhone: 1 }, { unique: true });

const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', WorkflowSchema);
const FlowSetting = mongoose.models.FlowSetting || mongoose.model('FlowSetting', FlowSettingSchema);
const WorkflowSession = mongoose.models.WorkflowSession || mongoose.model('WorkflowSession', WorkflowSessionSchema);

const AiFlowSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, default: "Default Agent" },
  isActive: { type: Boolean, default: false },
  nodes: { type: mongoose.Schema.Types.Mixed, default: [] },
  edges: { type: mongoose.Schema.Types.Mixed, default: [] }
}, { timestamps: true });

const AiFlow = mongoose.models.AiFlow || mongoose.model('AiFlow', AiFlowSchema);

// Drop old unique index on userId if it exists to allow multiple visual flows
mongoose.connection.on('open', () => {
  mongoose.connection.db.collection('aiflows').dropIndex('userId_1').catch(err => {
    // Index might not exist or already be dropped, ignore errors
  });
});

const AiExecutionLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  incomingMessage: { type: String, default: "" },
  contactPhone: { type: String, default: "" },
  contactName: { type: String, default: "" },
  status: { type: String, enum: ['success', 'failed'], default: 'success' },
  executionTimeMs: { type: Number, default: 0 },
  response: { type: String, default: "" },
  error: { type: String, default: "" },
  nodes: { type: mongoose.Schema.Types.Mixed, default: [] },
  edges: { type: mongoose.Schema.Types.Mixed, default: [] }
}, { timestamps: true });

const AiExecutionLog = mongoose.models.AiExecutionLog || mongoose.model('AiExecutionLog', AiExecutionLogSchema);

const AiSessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  contactPhone: { type: String, required: true },
  flowId: { type: mongoose.Schema.Types.ObjectId, ref: 'AiFlow', default: null },
  lastInteraction: { type: Date, default: Date.now }
}, { timestamps: true });

AiSessionSchema.index({ lastInteraction: 1 }, { expireAfterSeconds: 24 * 60 * 60 });
AiSessionSchema.index({ userId: 1, contactPhone: 1 }, { unique: true });

const AiSession = mongoose.models.AiSession || mongoose.model('AiSession', AiSessionSchema);

const ActivityLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true }, // e.g. 'CREATE_TEMPLATE', 'SEND_BULK', 'ADD_CONTACT', 'UPDATE_PROFILE', 'LIMIT_REACHED'
  description: { type: String, required: true },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  type: { type: String, enum: ['template', 'bulk', 'contact', 'automation', 'setting', 'system'], default: 'system' }
}, { timestamps: true });

ActivityLogSchema.index({ userId: 1, createdAt: -1 });

const ActivityLog = mongoose.models.ActivityLog || mongoose.model('ActivityLog', ActivityLogSchema);

// --- WHATSAPP CALLING SCHEMAS ---

const WhatsAppCallingSettingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  phoneNumberId: { type: String, required: true },
  wabaId: { type: String },
  status: { type: String, enum: ['ENABLED', 'DISABLED'], default: 'ENABLED' },
  callIconVisibility: { type: String, enum: ['SHOW', 'HIDE'], default: 'SHOW' },
  callbackPermissionStatus: { type: String, enum: ['ENABLED', 'DISABLED'], default: 'ENABLED' },
  callHours: {
    enabled: { type: Boolean, default: false },
    timezoneId: { type: String, default: 'UTC' },
    weeklyOperatingHours: [{
      day: { type: String, enum: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] },
      openTime: { type: String }, // 24h HHMM format e.g. "0900"
      closeTime: { type: String } // 24h HHMM format e.g. "1800"
    }],
    holidaySchedule: [{
      date: { type: String }, // YYYY-MM-DD
      name: { type: String },
      isClosed: { type: Boolean, default: true }
    }]
  },
  voicemail: {
    enabled: { type: Boolean, default: false },
    trigger: { type: String, enum: ['REJECT', 'TIMEOUT', 'BOTH'], default: 'BOTH' },
    timeoutSeconds: { type: Number, default: 30 },
    announcementMediaId: { type: String, default: "" },
    announcementMediaUrl: { type: String, default: "" }
  },
  sip: {
    enabled: { type: Boolean, default: false },
    server: { type: String, default: "" },
    username: { type: String, default: "" },
    port: { type: Number, default: 5060 },
    status: { type: String, default: "DISCONNECTED" }
  },
  callingRestriction: {
    isRestricted: { type: Boolean, default: false },
    reason: { type: String, default: "" },
    expiration: { type: Date, default: null }
  },
  callPermissionTemplateName: { type: String, default: "" },
  lastSyncedAt: { type: Date, default: null }
}, { timestamps: true });

const WhatsAppCallingSetting = mongoose.models.WhatsAppCallingSetting || mongoose.model('WhatsAppCallingSetting', WhatsAppCallingSettingSchema);

const CallSchema = new mongoose.Schema({
  internalCallId: { type: String, required: true, unique: true },
  wacid: { type: String, sparse: true, index: true }, // WhatsApp Call ID from Meta webhook
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  phoneNumberId: { type: String, required: true, index: true },
  contactPhone: { type: String, required: true, index: true },
  contactId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contact', default: null, index: true },
  conversationId: { type: String, default: null, index: true },
  assignedAgentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  direction: { type: String, default: 'INCOMING', index: true },
  status: { 
    type: String, 
    default: 'INITIATED',
    index: true 
  },
  sdpOffer: { type: String, default: null },
  sdpAnswer: { type: String, default: null },
  startedAt: { type: Date, default: Date.now },
  answeredAt: { type: Date, default: null },
  endedAt: { type: Date, default: null },
  durationSeconds: { type: Number, default: 0 },
  failureReason: { type: String, default: null },
  voicemailMediaId: { type: String, default: null },
  voicemailUrl: { type: String, default: null },
  rawMetadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

CallSchema.index({ createdAt: -1 });
CallSchema.index({ userId: 1, contactPhone: 1, createdAt: -1 });

const Call = mongoose.models.Call || mongoose.model('Call', CallSchema);

const CallEventSchema = new mongoose.Schema({
  callId: { type: String, required: true, index: true },
  wacid: { type: String, index: true },
  eventType: { type: String, required: true },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  receivedAt: { type: Date, default: Date.now }
}, { timestamps: true });

const CallEvent = mongoose.models.CallEvent || mongoose.model('CallEvent', CallEventSchema);

const VoicemailSchema = new mongoose.Schema({
  callId: { type: String, required: true, index: true },
  wacid: { type: String, index: true },
  contactPhone: { type: String, required: true, index: true },
  mediaId: { type: String, required: true },
  mediaUrl: { type: String, default: "" },
  durationSeconds: { type: Number, default: 0 },
  status: { type: String, enum: ['PENDING', 'PROCESSED', 'FAILED'], default: 'PENDING' }
}, { timestamps: true });

const Voicemail = mongoose.models.Voicemail || mongoose.model('Voicemail', VoicemailSchema);

const SystemMessageSchema = new mongoose.Schema({
  category: { 
    type: String, 
    required: true, 
    enum: ['expiry_warning', 'access_expired', 'whatsapp_prefill'] 
  },
  title: { type: String, required: true },
  content: { type: String, required: true },
  phone: { type: String, default: "" },
  isActive: { type: Boolean, default: false }
}, { timestamps: true });

SystemMessageSchema.index({ isActive: 1, category: 1 });

const SystemMessage = mongoose.models.SystemMessage || mongoose.model('SystemMessage', SystemMessageSchema);

// --- INTERNAL TEAM CHAT SCHEMAS ---

const TeamConversationSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['direct', 'group'], required: true },
  name: { type: String, default: null },
  avatar: { type: String, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  lastMessage: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamMessage', default: null },
  lastMessageAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

TeamConversationSchema.index({ workspaceId: 1, type: 1 });

const TeamConversationMemberSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamConversation', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  role: { type: String, enum: ['admin', 'member'], default: 'member' },
  joinedAt: { type: Date, default: Date.now },
  lastReadAt: { type: Date, default: Date.now }
}, { timestamps: true });

TeamConversationMemberSchema.index({ conversationId: 1, userId: 1 }, { unique: true });
TeamConversationMemberSchema.index({ userId: 1, workspaceId: 1 });

const TeamMessageSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamConversation', required: true, index: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  senderName: { type: String, required: true },
  type: { type: String, enum: ['TEXT', 'IMAGE', 'DOCUMENT'], default: 'TEXT' },
  content: { type: String, default: "" },
  fileUrl: { type: String, default: null },
  fileName: { type: String, default: null },
  fileSize: { type: Number, default: 0 },
  mimeType: { type: String, default: null },
  deletedAt: { type: Date, default: null }
}, { timestamps: true });

TeamMessageSchema.index({ conversationId: 1, createdAt: -1 });

const TeamConversation = mongoose.models.TeamConversation || mongoose.model('TeamConversation', TeamConversationSchema);
const TeamConversationMember = mongoose.models.TeamConversationMember || mongoose.model('TeamConversationMember', TeamConversationMemberSchema);
const TeamMessage = mongoose.models.TeamMessage || mongoose.model('TeamMessage', TeamMessageSchema);

// --- INTERNAL TEAM CALL SCHEMAS ---

const TeamCallSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamConversation', required: true, index: true },
  initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['audio', 'video'], required: true },
  status: { 
    type: String, 
    enum: ['INITIATED', 'RINGING', 'ACTIVE', 'REJECTED', 'BUSY', 'MISSED', 'ENDED', 'FAILED'], 
    default: 'INITIATED',
    index: true 
  },
  startedAt: { type: Date, default: Date.now },
  connectedAt: { type: Date, default: null },
  endedAt: { type: Date, default: null },
  durationSeconds: { type: Number, default: 0 }
}, { timestamps: true });

TeamCallSchema.index({ conversationId: 1, createdAt: -1 });

const TeamCallParticipantSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  callId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamCall', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  role: { type: String, enum: ['caller', 'callee'], required: true },
  status: { 
    type: String, 
    enum: ['INVITED', 'RINGING', 'ACCEPTED', 'DECLINED', 'BUSY', 'MISSED', 'JOINED', 'LEFT', 'FAILED'], 
    default: 'INVITED',
    index: true 
  },
  joinedAt: { type: Date, default: null },
  leftAt: { type: Date, default: null }
}, { timestamps: true });

TeamCallParticipantSchema.index({ callId: 1, userId: 1 }, { unique: true });
TeamCallParticipantSchema.index({ userId: 1, status: 1 });

const TeamCall = mongoose.models.TeamCall || mongoose.model('TeamCall', TeamCallSchema);
const TeamCallParticipant = mongoose.models.TeamCallParticipant || mongoose.model('TeamCallParticipant', TeamCallParticipantSchema);

// --- EMAIL AGENT & WORKFLOW SCHEMAS ---
const EmailAccountSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  accountName: { type: String, required: true },
  email: { type: String, required: true },
  provider: { type: String, enum: ['IMAP/SMTP', 'Gmail', 'Outlook'], default: 'IMAP/SMTP' },
  imapHost: { type: String, default: 'imap.gmail.com' },
  imapPort: { type: Number, default: 993 },
  imapSecure: { type: Boolean, default: true },
  smtpHost: { type: String, default: 'smtp.gmail.com' },
  smtpPort: { type: Number, default: 465 },
  smtpSecure: { type: Boolean, default: true },
  username: { type: String, required: true },
  encryptedPassword: { type: String, required: true },
  status: { type: String, enum: ['CONNECTED', 'ERROR', 'DISCONNECTED'], default: 'CONNECTED' },
  errorMessage: { type: String, default: '' },
  lastSyncedAt: { type: Date }
}, { timestamps: true });

EmailAccountSchema.index({ status: 1 });

const EmailWorkflowSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  emailAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailAccount' },
  name: { type: String, required: true },
  description: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Paused', 'Error', 'Draft'], default: 'Active' },
  isActive: { type: Boolean, default: true },
  nodes: { type: mongoose.Schema.Types.Mixed, default: [] },
  edges: { type: mongoose.Schema.Types.Mixed, default: [] },
  scheduling: {
    delayMins: { type: Number, default: 0 },
    workingHoursOnly: { type: Boolean, default: false },
    retryCount: { type: Number, default: 1 }
  },
  executionCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  lastExecutionAt: { type: Date }
}, { timestamps: true });

EmailWorkflowSchema.index({ isActive: 1 });

const EmailProcessedSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  emailAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailAccount', required: true },
  emailMessageId: { type: String, required: true },
  processedAt: { type: Date, default: Date.now }
}, { timestamps: true });

EmailProcessedSchema.index({ emailAccountId: 1, emailMessageId: 1 }, { unique: true });

const EmailExecutionLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailWorkflow', required: true, index: true },
  workflowName: { type: String, default: '' },
  emailMessageId: { type: String, default: '' },
  senderEmail: { type: String, default: '' },
  senderName: { type: String, default: '' },
  subject: { type: String, default: '' },
  extractedVariables: { type: mongoose.Schema.Types.Mixed, default: {} },
  nodeLogs: [{
    nodeId: String,
    nodeName: String,
    nodeType: String,
    status: { type: String, enum: ['SUCCESS', 'FAILED', 'SKIPPED'] },
    input: mongoose.Schema.Types.Mixed,
    output: mongoose.Schema.Types.Mixed,
    error: String,
    executedAt: { type: Date, default: Date.now }
  }],
  status: { type: String, enum: ['SUCCESS', 'FAILED', 'PARTIAL_SUCCESS'], default: 'SUCCESS' },
  errorMessage: { type: String, default: '' },
  executedAt: { type: Date, default: Date.now }
}, { timestamps: true });

const EmailAccount = mongoose.models.EmailAccount || mongoose.model('EmailAccount', EmailAccountSchema);
const EmailWorkflow = mongoose.models.EmailWorkflow || mongoose.model('EmailWorkflow', EmailWorkflowSchema);
const EmailProcessed = mongoose.models.EmailProcessed || mongoose.model('EmailProcessed', EmailProcessedSchema);
const EmailExecutionLog = mongoose.models.EmailExecutionLog || mongoose.model('EmailExecutionLog', EmailExecutionLogSchema);

const TemplateAnalyticsCacheSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Template' },
  metaTemplateId: { type: String, required: true },
  wabaId: { type: String, required: true },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  granularity: { type: String, default: 'DAILY' },
  rawAnalytics: { type: mongoose.Schema.Types.Mixed, default: null },
  computedStats: { type: mongoose.Schema.Types.Mixed, default: null },
  dailyBreakdown: { type: mongoose.Schema.Types.Mixed, default: [] },
  fetchedAt: { type: Date, default: Date.now },
  ttlMinutes: { type: Number, default: 60 },
  metaError: { type: String, default: null },
  analyticsEnabled: { type: Boolean, default: true }
}, { timestamps: true });

TemplateAnalyticsCacheSchema.index({ userId: 1, metaTemplateId: 1, startDate: 1, endDate: 1 }, { unique: true });

const TemplateAnalyticsCache = mongoose.models.TemplateAnalyticsCache || mongoose.model('TemplateAnalyticsCache', TemplateAnalyticsCacheSchema);

const PartnerSchema = new mongoose.Schema({
  partnerId: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  apiSecretHash: { type: String, required: true },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  scopes: [{ type: String }],
  rateLimit: { type: Number, default: 100 },
  termsVersion: { type: String, default: '2026-10-01' },
  documentationVersion: { type: String, default: 'v1.0' }
}, { timestamps: true });

const PartnerAgreementLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  partnerId: { type: String, required: true, index: true },
  transactionId: { type: String, required: true, unique: true, index: true },
  termsVersion: { type: String, required: true },
  documentationVersion: { type: String, required: true },
  termsAccepted: { type: Boolean, required: true },
  documentationAcknowledged: { type: Boolean, required: true },
  ip: { type: String, default: null },
  userAgent: { type: String, default: null },
  acceptanceSource: { type: String, default: 'PARTNER_ONBOARDING_FLOW' },
  requestId: { type: String, required: true },
  timestamp: { type: Date, default: Date.now }
}, { timestamps: true });

const AuditLogSchema = new mongoose.Schema({
  event: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  partnerId: { type: String, default: null, index: true },
  requestId: { type: String, required: true, index: true },
  ip: { type: String, default: null },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  timestamp: { type: Date, default: Date.now }
}, { timestamps: true });

const TaskCounterSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  seq: { type: Number, default: 0 }
}, { timestamps: true });

const TaskSchema = new mongoose.Schema({
  taskId: { type: String, required: true },
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, maxlength: 200 },
  description: { type: String, default: "" },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  startAt: { type: Date, required: true },
  dueAt: { type: Date, required: true },
  status: { 
    type: String, 
    enum: ['pending', 'completed', 'overdue', 'postponed', 'canceled'], 
    default: 'pending',
    index: true 
  },
  priority: { 
    type: String, 
    enum: ['urgent', 'high', 'medium', 'low', 'primary', 'secondary'], 
    default: 'medium' 
  },
  completedAt: { type: Date, default: null },
  postponedUntil: { type: Date, default: null },
  canceledAt: { type: Date, default: null },
  isDeleted: { type: Boolean, default: false },
  notifications: {
    assignedTemplateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Template', default: null },
    assignedTemplateParams: { type: mongoose.Schema.Types.Mixed, default: null },
    assigneeNotified: { type: Boolean, default: false },
    assigneeNotifiedAt: { type: Date, default: null },
    ownerNotifiedOnComplete: { type: Boolean, default: false },
    ownerNotifiedOnCompleteAt: { type: Date, default: null },
    ownerNotifiedOnOverdue: { type: Boolean, default: false },
    ownerNotifiedOnOverdueAt: { type: Date, default: null },
    lastDeliveryError: { type: String, default: null }
  }
}, { timestamps: true });

TaskSchema.index({ workspaceId: 1, assignedTo: 1, status: 1 });
TaskSchema.index({ workspaceId: 1, createdBy: 1, status: 1 });
TaskSchema.index({ workspaceId: 1, dueAt: 1 });
TaskSchema.index({ workspaceId: 1, taskId: 1 }, { unique: true });

const Partner = mongoose.models.Partner || mongoose.model('Partner', PartnerSchema);
const PartnerAgreementLog = mongoose.models.PartnerAgreementLog || mongoose.model('PartnerAgreementLog', PartnerAgreementLogSchema);
const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
const TaskCounter = mongoose.models.TaskCounter || mongoose.model('TaskCounter', TaskCounterSchema);
const Task = mongoose.models.Task || mongoose.model('Task', TaskSchema);

const VoiceAssistantLogSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  userName: { type: String, default: '' },
  phone: { type: String, required: true },
  messageId: { type: String, required: true, unique: true, index: true },
  action: { 
    type: String, 
    enum: ['VOICE_ASSISTANT_QUERY', 'VOICE_ASSISTANT_DENIED', 'VOICE_ASSISTANT_RATE_LIMITED', 'VOICE_ASSISTANT_ERROR'],
    default: 'VOICE_ASSISTANT_QUERY'
  },
  transcription: { type: String, default: '' },
  toolUsed: { type: String, default: '' },
  resultCount: { type: Number, default: 0 },
  status: { type: String, enum: ['SUCCESS', 'DENIED', 'ERROR', 'RATE_LIMITED'], default: 'SUCCESS' },
  errorMessage: { type: String, default: null }
}, { timestamps: true });

VoiceAssistantLogSchema.index({ workspaceId: 1, createdAt: -1 });

const VoiceAssistantLog = mongoose.models.VoiceAssistantLog || mongoose.model('VoiceAssistantLog', VoiceAssistantLogSchema);

const CatalogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  metaCatalogId: { type: String, required: true, index: true },
  whatsappBusinessAccountId: { type: String, default: "" },
  name: { type: String, required: true },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  isDefault: { type: Boolean, default: false }
}, { timestamps: true });

const Catalog = mongoose.models.Catalog || mongoose.model('Catalog', CatalogSchema);

const OrderItemSchema = new mongoose.Schema({
  productRetailerId: { type: String, required: true },
  productName: { type: String, default: "" },
  quantity: { type: Number, required: true, min: 1 },
  itemPrice: { type: Number, required: true, default: 0 },
  currency: { type: String, required: true, default: "INR" }
}, { _id: false });

const OrderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  customerPhone: { type: String, required: true, index: true },
  whatsappMessageId: { type: String, required: true, unique: true, index: true },
  catalogId: { type: String, required: true },
  items: [OrderItemSchema],
  totalAmount: { type: Number, required: true, default: 0 },
  currency: { type: String, required: true, default: "INR" },
  status: {
    type: String,
    enum: ['NEW', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'],
    default: 'NEW',
    index: true
  },
  notes: { type: String, default: "" }
}, { timestamps: true });

const Order = mongoose.models.Order || mongoose.model('Order', OrderSchema);

const WebhookEventSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true, index: true },
  eventType: { type: String, required: true },
  processedAt: { type: Date, default: Date.now, expires: '30d' }
});

const WebhookEvent = mongoose.models.WebhookEvent || mongoose.model('WebhookEvent', WebhookEventSchema);

const GroupParticipantSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  phone: { type: String },
  name: { type: String, default: '' },
  role: { type: String, enum: ['admin', 'member'], default: 'member' },
  joinedAt: { type: Date, default: Date.now }
}, { _id: false });

const GroupJoinRequestSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  phone: { type: String },
  name: { type: String, default: '' },
  requestedAt: { type: Date, default: Date.now },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' }
}, { _id: false });

const WhatsAppGroupSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  phoneNumberId: { type: String, required: true, index: true },
  groupId: { type: String, required: true, index: true },
  subject: { type: String, required: true, maxlength: 100 },
  description: { type: String, maxlength: 512, default: '' },
  profilePictureUrl: { type: String, default: null },
  joinApprovalMode: { type: String, enum: ['approval_required', 'open'], default: 'approval_required' },
  inviteLink: { type: String, default: '' },
  status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'DELETED'], default: 'ACTIVE', index: true },
  isSuspended: { type: Boolean, default: false },
  totalParticipantCount: { type: Number, default: 0 },
  creationTimestamp: { type: Date, default: Date.now },
  participants: [GroupParticipantSchema],
  joinRequests: [GroupJoinRequestSchema],
  lastActivity: { type: Date, default: Date.now },
  lastSyncedAt: { type: Date, default: Date.now },
  metaRaw: { type: mongoose.Schema.Types.Mixed, default: null }
}, { timestamps: true });

WhatsAppGroupSchema.index({ userId: 1, groupId: 1 }, { unique: true });
WhatsAppGroupSchema.index({ phoneNumberId: 1, groupId: 1 });
WhatsAppGroupSchema.index({ userId: 1, status: 1, lastActivity: -1 });

const WhatsAppGroup = mongoose.models.WhatsAppGroup || mongoose.model('WhatsAppGroup', WhatsAppGroupSchema);

const WhatsAppFlowFieldSchema = new mongoose.Schema({
  fieldId: { type: String, required: true },
  label: { type: String, required: true },
  type: {
    type: String,
    enum: ['DATE_PICKER', 'TEXT_INPUT', 'NUMBER_INPUT', 'TEXT_AREA', 'DROPDOWN', 'RADIO', 'CHECKBOX'],
    default: 'TEXT_INPUT'
  },
  required: { type: Boolean, default: false },
  helperText: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  options: [{
    id: { type: String },
    title: { type: String },
    description: { type: String, default: '' }
  }]
}, { _id: false });

const WhatsAppFlowSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  ctaText: { type: String, default: 'Open Form' },
  headerText: { type: String, default: 'Basic Information' },
  bodyText: { type: String, default: 'Please tap below to fill out your details.' },
  footerText: { type: String, default: '' },
  categories: { type: [String], default: ['LEAD_GENERATION'] },
  status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'DEPRECATED'], default: 'DRAFT' },
  metaFlowId: { type: String, default: null, index: true },
  fields: [WhatsAppFlowFieldSchema],
  googleSheets: {
    enabled: { type: Boolean, default: false },
    spreadsheetId: { type: String, default: '' },
    sheetName: { type: String, default: 'Sheet1' },
    columnMapping: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  metaFlowJson: { type: mongoose.Schema.Types.Mixed, default: null }
}, { timestamps: true });

WhatsAppFlowSchema.index({ userId: 1, name: 1 });

const WhatsAppFlowSubmissionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  flowId: { type: mongoose.Schema.Types.ObjectId, ref: 'WhatsAppFlow', default: null, index: true },
  metaFlowId: { type: String, default: null, index: true },
  flowToken: { type: String, default: null },
  contactPhone: { type: String, required: true, index: true },
  contactName: { type: String, default: '' },
  answers: { type: mongoose.Schema.Types.Mixed, default: {} },
  rawResponseJson: { type: String, default: '' },
  googleSheetsStatus: { type: String, enum: ['NOT_CONFIGURED', 'PENDING', 'SYNCED', 'FAILED'], default: 'NOT_CONFIGURED' },
  googleSheetsError: { type: String, default: '' },
  metaMessageId: { type: String, default: null },
  submittedAt: { type: Date, default: Date.now }
}, { timestamps: true });

WhatsAppFlowSubmissionSchema.index({ userId: 1, contactPhone: 1, submittedAt: -1 });

const WhatsAppFlow = mongoose.models.WhatsAppFlow || mongoose.model('WhatsAppFlow', WhatsAppFlowSchema);
const WhatsAppFlowSubmission = mongoose.models.WhatsAppFlowSubmission || mongoose.model('WhatsAppFlowSubmission', WhatsAppFlowSubmissionSchema);


const AdsResponseSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  contactId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contact', required: true, index: true },
  contactPhone: { type: String, required: true, index: true },
  channel: { type: String, default: 'whatsapp', index: true },
  firstMessageId: { type: String, default: null },
  lastMessageId: { type: String, default: null },
  lastMessageText: { type: String, default: '' },
  lastMessageType: { type: String, default: 'TEXT' },
  adId: { type: String, default: null, index: true },
  clickId: { type: String, default: null },
  sourceType: { type: String, default: 'ad' },
  sourceUrl: { type: String, default: '' },
  adHeadline: { type: String, default: '' },
  adBody: { type: String, default: '' },
  adMediaUrl: { type: String, default: '' },
  campaignName: { type: String, default: '' },
  campaignId: { type: String, default: '' },
  responseStatus: {
    type: String,
    enum: [
      'new',
      'unread',
      'replied',
      'pending',
      'interested',
      'qualified',
      'converted',
      'lost'
    ],
    default: 'new',
    index: true
  },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  firstResponseAt: { type: Date, default: null },
  lastIncomingMessageAt: { type: Date, default: Date.now },
  lastMessageAt: { type: Date, default: Date.now, index: true },
  unreadCount: { type: Number, default: 1 },
  notes: { type: String, default: '' },
  tags: [{ type: String }]
}, { timestamps: true });

AdsResponseSchema.index({ userId: 1, contactPhone: 1 }, { unique: true });
AdsResponseSchema.index({ userId: 1, channel: 1, createdAt: -1 });
AdsResponseSchema.index({ userId: 1, responseStatus: 1 });
AdsResponseSchema.index({ userId: 1, adId: 1 });
AdsResponseSchema.index({ userId: 1, firstMessageId: 1 }, { sparse: true });

const AdsResponse = mongoose.models.AdsResponse || mongoose.model('AdsResponse', AdsResponseSchema);

module.exports = {
  User,
  Admin,
  SuperAdmin,
  Setting,
  Contact,
  Message,
  Template,
  Notification,
  BulkCampaign,
  BulkCampaignLog,
  QuickReply,
  BusinessProfileLog,
  Product,
  ProductSet,
  Catalog,
  Order,
  WebhookEvent,
  Workflow,
  FlowSetting,
  WorkflowSession,
  AiFlow,
  AiExecutionLog,
  AiSession,
  ActivityLog,
  WhatsAppCallingSetting,
  Call,
  CallEvent,
  Voicemail,
  SystemMessage,
  TeamConversation,
  TeamConversationMember,
  TeamMessage,
  TeamCall,
  TeamCallParticipant,
  EmailAccount,
  EmailWorkflow,
  EmailProcessed,
  EmailExecutionLog,
  TemplateAnalyticsCache,
  Partner,
  PartnerAgreementLog,
  AuditLog,
  TaskCounter,
  Task,
  VoiceAssistantLog,
  WhatsAppGroup,
  WhatsAppFlow,
  WhatsAppFlowSubmission,
  AdsResponse
};