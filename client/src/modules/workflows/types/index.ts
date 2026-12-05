export interface WorkflowNode {
  id: string;
  type: 'text' | 'capture' | 'button' | 'action_button' | 'condition' | 'sheets' | 'sheets_lookup' | 'media' | 'list' | 'delay' | 'schedule' | 'select_leads' | 'template' | 'ai_llm' | 'catalog' | 'product_set' | 'http_request' | 'mongodb_atlas' | 'execute_subflow' | 'subflow_trigger' | 'subflow_return' | 'update_contact_tag' | 'update_custom_field' | 'native_flow';
  text?: string;
  buttons?: Array<{ id: string; title: string }>;
  actionButtons?: Array<{
    id: string;
    type: 'url' | 'call' | 'wa_call' | 'copy_code' | 'quick_reply';
    label: string;
    url?: string;
    phoneNumber?: string;
    copyCode?: string;
  }>;
  buttonText?: string;
  duration?: number;

  // WhatsApp Native Form (Meta Flow) node properties
  flowId?: string;
  metaFlowId?: string;
  flowName?: string;
  flowTitle?: string;
  flowCtaText?: string;
  flowHeaderText?: string;
  flowBodyText?: string;
  flowFooterText?: string;
  flowWaitForSubmission?: boolean;

  // Contact Tag node properties
  tagValue?: string;
  tagAction?: 'replace' | 'add';

  // Contact Custom Field (Label) node properties
  customFieldKey?: string;
  customFieldValue?: string;
  customFieldAction?: 'replace' | 'if_empty';
  
  // Google Sheets Lookup node properties
  spreadsheetId?: string;
  sheetName?: string;
  lookupColumn?: string;
  lookupValue?: string;

  // Sub-Workflow node properties
  targetWorkflowId?: string;
  targetWorkflowName?: string;
  subflowExecutionMode?: 'sync' | 'async' | 'forward';
  subflowInputVariables?: Record<string, string>;
  subflowReturnVariable?: string;
  subflowOutputPayload?: string;
  // Product Set node properties
  productSetId?: string;
  productSetName?: string;
  sectionTitle?: string;

  // HTTP Request node properties
  httpMethod?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  httpUrl?: string;
  httpAuthType?: 'none' | 'basic' | 'bearer' | 'custom_header';
  httpAuthUsername?: string;
  httpAuthPassword?: string;
  httpAuthToken?: string;
  httpCustomHeaderName?: string;
  httpCustomHeaderValue?: string;
  httpSendQueryParams?: boolean;
  httpQueryParams?: Array<{ key: string; value: string }>;
  httpSendHeaders?: boolean;
  httpHeaders?: Array<{ key: string; value: string }>;
  httpSendBody?: boolean;
  httpContentType?: 'JSON' | 'Form-Data' | 'Form-Urlencoded' | 'Raw';
  httpSpecifyBody?: 'JSON' | 'Fields';
  httpBodyJson?: string;
  httpBodyFields?: Array<{ key: string; value: string }>;

  // Catalog node properties
  catalogType?: 'SINGLE' | 'MULTI' | 'CAROUSEL';
  catalogProduct?: {
    id: string;
    retailer_id: string;
    retailerId?: string;
    name: string;
    price: string;
    image_url: string;
  };
  catalogProducts?: Array<{
    id: string;
    retailer_id: string;
    retailerId?: string;
    name: string;
    price: string;
    image_url: string;
  }>;
  catalogSectionTitle?: string;
  headerText?: string;
  footerText?: string;
  sections?: Array<{
    id: string;
    title: string;
    rows: Array<{
      id: string;
      title: string;
      description?: string;
    }>;
  }>;
  edges?: Record<string, string>; // for buttons / condition branches mapping to target node IDs
  next?: string; // for auto-transitions (text, sheets, media nodes)
  saveToVariable?: string;
  autoTransition?: boolean;

  // AI/LLM node properties
  model?: string;
  systemPrompt?: string;
  userPrompt?: string;
  temperature?: number;
  maxTokens?: number;

  // Capture input node properties
  inputVariable?: string;
  inputType?: 'text' | 'number' | 'email' | 'phone';
  required?: boolean;
  validationPattern?: string;
  validationMessage?: string;

  // Media node properties
  mediaType?: 'image' | 'video' | 'audio' | 'document';
  mediaUrl?: string;
  caption?: string;
  filename?: string;

  // Condition node properties
  conditionType?: 'custom_field' | 'variable' | 'contact_tag';
  variable?: string;
  operator?: 'equals' | 'not_equals' | 'contains' | 'not_contains' | 'starts_with' | 'is_empty' | 'is_not_empty';
  value?: string;

  // Google Sheets node properties
  googleSheets?: {
    spreadsheetId: string;
    sheetName: string;
    mappings: Record<string, string>; // columnHeader -> sessionVariableName
  };

  // MongoDB Atlas Vector Store / Data node properties
  mongoDbAtlas?: {
    connectionType?: 'values' | 'uri';
    uri?: string;
    host?: string;
    database?: string;
    collection?: string;
    user?: string;
    password?: string;
    port?: number;
    useTls?: boolean;
    operation?: 'read' | 'write' | 'both';
    description?: string;
    embeddingField?: string;
    metadataField?: string;
    vectorIndexName?: string;
    limit?: number;
    includeMetadata?: boolean;
    rerankResults?: boolean;
    aiFields?: Record<string, string>; // fieldName -> description
  };

  // Schedule trigger properties
  schedule?: {
    frequency: 'once' | 'daily' | 'weekly' | 'monthly' | 'relative';
    time?: string; // e.g. "17:00"
    days?: number[]; // 0-6 for weekly days
    dates?: number[]; // 1-31 for monthly dates
    onceDate?: string; // YYYY-MM-DD
    timezone?: string; // e.g. "Asia/Kolkata"
    isExecuted?: boolean;
    executedAt?: string | Date;
    status?: 'SCHEDULED' | 'COMPLETED' | 'EXPIRED' | 'FAILED';
    lastExecutedDate?: string; // YYYY-MM-DD for recurring
    // Relative Delay Follow-up properties
    relativeAmount?: number; // e.g. 2
    relativeUnit?: 'minutes' | 'hours' | 'days';
    relativeEvent?: 'last_outgoing' | 'campaign_sent';
    skipIfReplied?: boolean;
  };

  // Lead filter properties
  leadsFilter?: {
    field: string; // e.g. "status" or "tags"
    operator: 'equals' | 'not_equals';
    value: string;
  };

  // Template node properties
  templateId?: string;
  templateName?: string;
  templateParams?: Record<string, string>;
  headerParam?: string;
  headerFileName?: string;

  // Coordinates
  x?: number;
  y?: number;
}

export interface TriggerRule {
  operator: 'exact' | 'contains' | 'starts_with' | 'ends_with' | 'not_equals' | 'pattern';
  value: string;
  caseSensitive?: boolean;
}

export interface Workflow {
  _id: string;
  name: string;
  trigger: string;
  triggerRules?: TriggerRule[];
  isActive: boolean;
  nodes: Record<string, WorkflowNode>;
  type?: 'bot' | 'schedule';
  createdAt?: string;
  updatedAt?: string;
}

export interface FlowSettings {
  _id?: string;
  userId?: string;
  googleSheetsUrl: string;
  googleSheetsApiKey: string;
  googleSheetsServiceAccountEmail: string;
  googleSheetsServiceAccountPrivateKey: string;
}
