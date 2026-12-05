import React, { useState, useEffect } from 'react';
import { Layers, RefreshCw } from 'lucide-react';
import { CustomDropdown } from './CustomDropdown';

export interface ProductSet {
  _id: string;
  metaProductSetId: string;
  catalogId: string;
  name: string;
  status: string;
  productCount: number;
  productRetailerIds?: string[];
  lastSyncedAt?: string;
}

interface ProductSetSelectorProps {
  token: string;
  API_BASE: string;
  catalogId?: string;
  selectedProductSetId: string;
  onChange: (productSetId: string, productSet: ProductSet | null) => void;
  onSyncComplete?: () => void;
  showToastMsg?: (msg: string, type: 'success' | 'error') => void;
  disabled?: boolean;
}

export const ProductSetSelector: React.FC<ProductSetSelectorProps> = ({
  token,
  API_BASE,
  catalogId = '',
  selectedProductSetId,
  onChange,
  onSyncComplete,
  showToastMsg,
  disabled = false
}) => {
  const [productSets, setProductSets] = useState<ProductSet[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const fetchProductSets = async () => {
    setIsLoading(true);
    try {
      const url = catalogId
        ? `${API_BASE}/catalogs/${catalogId}/product-sets`
        : `${API_BASE}/catalog/product-sets`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.productSets) {
        setProductSets(data.productSets);
      } else {
        setProductSets([]);
      }
    } catch (err) {
      console.error('Error loading product sets:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProductSets();
  }, [catalogId, token]);

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const url = catalogId
        ? `${API_BASE}/catalogs/${catalogId}/product-sets/sync`
        : `${API_BASE}/catalog/product-sets/sync`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        setProductSets(data.productSets || []);
        if (showToastMsg) showToastMsg(data.message || 'Product sets synced!', 'success');
        if (onSyncComplete) onSyncComplete();
      } else {
        if (showToastMsg) showToastMsg(data.error || 'Failed to sync Product Sets.', 'error');
      }
    } catch (err) {
      console.error('Error syncing product sets:', err);
      if (showToastMsg) showToastMsg('Failed to sync product sets from Meta.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: '#334155', margin: 0 }}>
          <Layers size={15} style={{ color: '#00a884', flexShrink: 0 }} />
          <span>Product Set</span>
        </label>
        <button
          type="button"
          onClick={handleSync}
          disabled={disabled || isSyncing}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '3px 8px',
            fontSize: '11px',
            fontWeight: 600,
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            background: isSyncing ? '#f8fafc' : '#ffffff',
            color: '#00a884',
            cursor: disabled || isSyncing ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
            opacity: disabled || isSyncing ? 0.6 : 1
          }}
          onMouseEnter={(e) => {
            if (!disabled && !isSyncing) {
              e.currentTarget.style.borderColor = '#00a884';
              e.currentTarget.style.background = '#e6f7f2';
            }
          }}
          onMouseLeave={(e) => {
            if (!disabled && !isSyncing) {
              e.currentTarget.style.borderColor = '#cbd5e1';
              e.currentTarget.style.background = '#ffffff';
            }
          }}
          title="Sync Product Sets from Meta"
        >
          <RefreshCw size={12} className={isSyncing ? 'animate-spin' : ''} style={{ flexShrink: 0 }} />
          <span>{isSyncing ? 'Syncing...' : 'Sync from Meta'}</span>
        </button>
      </div>

      <CustomDropdown
        value={selectedProductSetId}
        disabled={disabled || isLoading || isSyncing}
        placeholder={isLoading ? 'Loading product sets...' : '-- All Products (No Filter) --'}
        dropDirection="auto"
        onChange={(e) => {
          const val = e.target.value;
          const matched = productSets.find(s => s._id === val || s.metaProductSetId === val) || null;
          onChange(val, matched);
        }}
        options={[
          {
            value: '',
            label: '-- All Products (No Filter) --',
            selectedLabel: '-- All Products (No Filter) --'
          },
          ...productSets.map(set => ({
            value: set._id,
            label: (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '8px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {set.name}
                </span>
                <span style={{ fontSize: '11px', color: '#64748b', background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px', flexShrink: 0 }}>
                  {set.productCount || 0} items
                </span>
              </div>
            ),
            selectedLabel: `${set.name} (${set.productCount || 0} items)`
          }))
        ]}
      />
      {productSets.length === 0 && !isLoading && (
        <p style={{ margin: 0, fontSize: '11px', color: '#64748b', fontStyle: 'italic' }}>
          No Product Sets synced yet. Click "Sync from Meta" to fetch product sets.
        </p>
      )}
    </div>
  );
};
