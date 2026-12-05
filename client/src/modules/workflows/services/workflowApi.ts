import type { Workflow, FlowSettings } from '../types';

const API_BASE = (import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

const getHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
};

export const workflowApi = {
  // Get all workflows
  async getWorkflows(): Promise<Workflow[]> {
    const res = await fetch(`${API_BASE}/flows/workflows`, {
      headers: getHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to fetch workflows');
    }
    return res.json();
  },

  // Create workflow
  async createWorkflow(name: string, trigger: string, type: 'bot' | 'schedule' = 'bot'): Promise<Workflow> {
    const res = await fetch(`${API_BASE}/flows/workflows`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ name, trigger, type })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to create workflow');
    }
    return res.json();
  },

  // Update workflow
  async updateWorkflow(id: string, data: Partial<Workflow>): Promise<Workflow> {
    const res = await fetch(`${API_BASE}/flows/workflows/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to update workflow');
    }
    return res.json();
  },

  // Delete workflow
  async deleteWorkflow(id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/flows/workflows/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to delete workflow');
    }
  },

  // Toggle active state
  async toggleWorkflowActive(id: string): Promise<{ isActive: boolean }> {
    const res = await fetch(`${API_BASE}/flows/workflows/${id}/toggle`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to toggle workflow');
    }
    return res.json();
  },

  // Get flows settings
  async getSettings(): Promise<FlowSettings> {
    const res = await fetch(`${API_BASE}/flows/settings`, {
      headers: getHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to fetch settings');
    }
    return res.json();
  },

  // Save flows settings
  async saveSettings(data: FlowSettings): Promise<FlowSettings> {
    const res = await fetch(`${API_BASE}/flows/settings`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to save settings');
    }
    return res.json();
  },

  // Fetch sheet tabs list
  async getSpreadsheetMeta(spreadsheetId: string): Promise<{ sheets: string[] }> {
    const res = await fetch(`${API_BASE}/flows/sheets/meta/${spreadsheetId}`, {
      headers: getHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to fetch spreadsheet info');
    }
    return res.json();
  },

  // Fetch sheet column headers
  async getSpreadsheetColumns(spreadsheetId: string, sheetName: string): Promise<{ columns: string[] }> {
    const res = await fetch(`${API_BASE}/flows/sheets/columns/${spreadsheetId}/${encodeURIComponent(sheetName)}`, {
      headers: getHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to fetch columns');
    }
    return res.json();
  },

  // Fetch live sheet data rows for previewing
  async getSpreadsheetData(spreadsheetId: string, sheetName: string): Promise<{ headers: string[]; rows: any[]; totalRows: number }> {
    const res = await fetch(`${API_BASE}/flows/sheets/data/${spreadsheetId}/${encodeURIComponent(sheetName)}`, {
      headers: getHeaders()
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to fetch sheet data rows');
    }
    return res.json();
  },

  // Fetch catalog products
  async getCatalogProducts(): Promise<any[]> {
    const res = await fetch(`${API_BASE}/catalog/products`, {
      headers: getHeaders()
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.data || data.products || [];
  },

  // Fetch catalog Product Sets
  async getProductSets(): Promise<any[]> {
    const res = await fetch(`${API_BASE}/catalog/product-sets`, {
      headers: getHeaders()
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.productSets || data.data || [];
  },

  // Execute test HTTP Request inline from flow editor
  async testHttpRequest(config: any): Promise<any> {
    const res = await fetch(`${API_BASE}/flows/http-test`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(config)
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'HTTP Request failed');
    }
    return data;
  },

  // Upload workflow media file (Images, Documents, Videos, Audios) to server permanently
  async uploadWorkflowMedia(file: File): Promise<{ success: boolean; fileUrl: string; relativeUrl: string; fileName: string; mimeType: string }> {
    const token = localStorage.getItem('token');
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch(`${API_BASE}/flows/upload-media`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      },
      body: formData
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || data.error || 'Failed to upload media file to server');
    }
    return data;
  },

  // Import remote media URL, save permanently on server, and return public local URL
  async importWorkflowMediaUrl(url: string, fileName?: string): Promise<{ success: boolean; fileUrl: string; relativeUrl: string; fileName: string; mimeType: string }> {
    const res = await fetch(`${API_BASE}/flows/import-media`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ url, fileName })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || data.error || 'Failed to import and save remote media URL');
    }
    return data;
  }
};
