import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Layers, X, Send, Plus, Trash2 } from 'lucide-react';
import { ProductSetSelector } from './ProductSetSelector';

interface MPMBuilderProps {
  isOpen: boolean;
  onClose: () => void;
  selectedContactPhone: string;
  catalogId: string;
  token: string;
  apiBase: string;
  onSuccess: () => void;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info') => void;
}

interface SectionItem {
  title: string;
  productSkus: string[];
}

export const MPMBuilder: React.FC<MPMBuilderProps> = ({
  isOpen,
  onClose,
  selectedContactPhone,
  catalogId,
  token,
  apiBase,
  onSuccess,
  showToastMsg
}) => {
  const [products, setProducts] = useState<any[]>([]);
  const [selectionSource, setSelectionSource] = useState<'manual' | 'productSet'>('manual');
  const [selectedProductSetId, setSelectedProductSetId] = useState('');

  const [headerText, setHeaderText] = useState('Our Featured Products');
  const [bodyText, setBodyText] = useState('Explore items from our store sections below.');
  const [footerText, setFooterText] = useState('Powered by Intency CRM');
  const [sections, setSections] = useState<SectionItem[]>([
    { title: 'Popular Items', productSkus: [] }
  ]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      fetchProducts();
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const fetchProducts = async () => {
    setLoadingProducts(true);
    try {
      const res = await fetch(`${apiBase}/catalog/products`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.products) {
        setProducts(data.products);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingProducts(false);
    }
  };

  if (!isOpen) return null;

  const handleAddSection = () => {
    if (sections.length >= 10) {
      showToastMsg('Maximum 10 sections allowed.', 'error');
      return;
    }
    setSections([...sections, { title: `Section ${sections.length + 1}`, productSkus: [] }]);
  };

  const handleRemoveSection = (index: number) => {
    if (sections.length === 1) {
      showToastMsg('At least one section is required.', 'error');
      return;
    }
    setSections(sections.filter((_, i) => i !== index));
  };

  const handleSectionTitleChange = (index: number, title: string) => {
    const updated = [...sections];
    updated[index].title = title;
    setSections(updated);
  };

  const handleToggleProductInSection = (sectionIndex: number, sku: string) => {
    const updated = [...sections];
    const currentSkus = updated[sectionIndex].productSkus;
    if (currentSkus.includes(sku)) {
      updated[sectionIndex].productSkus = currentSkus.filter(s => s !== sku);
    } else {
      const totalSelected = updated.reduce((acc, s) => acc + s.productSkus.length, 0);
      if (totalSelected >= 30) {
        showToastMsg('Maximum 30 total products allowed across all sections.', 'error');
        return;
      }
      updated[sectionIndex].productSkus = [...currentSkus, sku];
    }
    setSections(updated);
  };

  const handleSend = async () => {
    if (!bodyText.trim()) {
      showToastMsg('Body text is required.', 'error');
      return;
    }

    let payloadSections: any[] = [];

    if (selectionSource === 'productSet') {
      if (!selectedProductSetId) {
        showToastMsg('Please select a Product Set.', 'error');
        return;
      }
    } else {
      let totalProducts = 0;
      for (const [idx, sec] of sections.entries()) {
        if (!sec.title.trim()) {
          showToastMsg(`Section ${idx + 1} title is required.`, 'error');
          return;
        }
        if (sec.title.trim().length > 24) {
          showToastMsg(`Section ${idx + 1} title "${sec.title}" exceeds 24 characters limit.`, 'error');
          return;
        }
        if (sec.productSkus.length === 0) {
          showToastMsg(`Section "${sec.title}" must contain at least 1 product.`, 'error');
          return;
        }
        totalProducts += sec.productSkus.length;
      }

      if (totalProducts > 30) {
        showToastMsg(`Total products cannot exceed 30 (selected: ${totalProducts}).`, 'error');
        return;
      }

      payloadSections = sections.map(sec => ({
        title: sec.title.trim(),
        product_items: sec.productSkus.map(sku => ({ product_retailer_id: sku }))
      }));
    }

    setIsSending(true);
    try {
      const res = await fetch(`${apiBase}/whatsapp/multi-product`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: selectedContactPhone,
          catalogId,
          headerText,
          bodyText,
          footerText,
          sections: selectionSource === 'manual' ? payloadSections : undefined,
          productSetId: selectionSource === 'productSet' ? selectedProductSetId : undefined
        })
      });

      const data = await res.json();
      if (res.ok) {
        showToastMsg('Multi Product Message sent successfully!', 'success');
        onSuccess();
        onClose();
      } else {
        showToastMsg(data.error || 'Failed to send Multi Product Message.', 'error');
      }
    } catch (e: any) {
      console.error(e);
      showToastMsg('Connection error sending MPM.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  return createPortal(
    <div
      className="account-modal-overlay"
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
      onClick={onClose}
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
              <Layers size={18} style={{ color: '#0284c7' }} />
            </div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
              Multi Product Message (MPM) Builder
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px', borderRadius: '6px' }}
          >
            <X size={20} />
          </button>
        </div>

        <div
          style={{
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            overflowY: 'auto',
            maxHeight: 'calc(90vh - 130px)'
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>Recipient Phone</label>
            <input type="text" className="form-control" value={selectedContactPhone} disabled />
          </div>

          {/* Product Selection Mode Radio */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>Product Selection Source</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer', color: '#0f172a' }}>
                <input
                  type="radio"
                  name="mpmSource"
                  checked={selectionSource === 'manual'}
                  onChange={() => setSelectionSource('manual')}
                />
                Select products manually
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer', color: '#0f172a' }}>
                <input
                  type="radio"
                  name="mpmSource"
                  checked={selectionSource === 'productSet'}
                  onChange={() => setSelectionSource('productSet')}
                />
                Select Product Set
              </label>
            </div>
          </div>

          {selectionSource === 'productSet' ? (
            <div style={{ padding: '12px 14px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
              <ProductSetSelector
                token={token}
                API_BASE={apiBase}
                catalogId={catalogId}
                selectedProductSetId={selectedProductSetId}
                onChange={(setId) => setSelectedProductSetId(setId)}
                showToastMsg={showToastMsg}
              />
            </div>
          ) : (
            /* Manual Sections Builder */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>Sections (Max 10 sections, Max 30 total products)</label>
                <button
                  type="button"
                  onClick={handleAddSection}
                  style={{ padding: '4px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#0f172a', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <Plus size={14} /> Add Section
                </button>
              </div>

              {sections.map((sec, sIdx) => (
                <div key={sIdx} style={{ padding: '12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <input
                      type="text"
                      className="form-control"
                      style={{ fontSize: '13px', fontWeight: 600 }}
                      placeholder={`Section Title (e.g. Summer Outfits)`}
                      value={sec.title}
                      maxLength={24}
                      onChange={(e) => handleSectionTitleChange(sIdx, e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveSection(sIdx)}
                      style={{ background: 'none', border: '1px solid #fca5a5', color: '#ef4444', borderRadius: '6px', padding: '6px', cursor: 'pointer' }}
                      title="Remove section"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div style={{ maxHeight: '140px', overflowY: 'auto', padding: '8px', backgroundColor: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {loadingProducts ? (
                      <div style={{ fontSize: '12px', color: '#94a3b8', padding: '8px', textAlign: 'center' }}>Loading catalog products...</div>
                    ) : products.length === 0 ? (
                      <div style={{ fontSize: '12px', color: '#94a3b8', padding: '8px', textAlign: 'center' }}>No catalog products found. Sync catalog first.</div>
                    ) : (
                      products.map(p => {
                        const isChecked = sec.productSkus.includes(p.retailerId);
                        return (
                          <label key={p._id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 6px', fontSize: '12px', borderRadius: '4px', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleProductInSection(sIdx, p.retailerId)}
                            />
                            <span style={{ fontWeight: 500, color: '#0f172a' }}>{p.name}</span>
                            <span style={{ color: '#94a3b8', marginLeft: 'auto' }}>SKU: {p.retailerId}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>Header Text (Max 60 chars)</label>
            <input
              type="text"
              className="form-control"
              maxLength={60}
              value={headerText}
              onChange={(e) => setHeaderText(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: "600" }}>Body Text * (Max 1024 chars)</label>
            <textarea
              className="form-control"
              rows={3}
              maxLength={1024}
              required
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: '600' }}>Footer Text (Optional, Max 60 chars)</label>
            <input
              type="text"
              className="form-control"
              maxLength={60}
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
            />
          </div>
        </div>

        <div
          style={{
            padding: '14px 20px',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px'
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#475569', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSending}
            onClick={handleSend}
            style={{
              padding: '8px 20px',
              borderRadius: '8px',
              border: 'none',
              background: isSending ? '#cbd5e1' : 'linear-gradient(135deg, #00a884 0%, #0d8a6e 100%)',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 600,
              cursor: isSending ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: isSending ? 'none' : '0 4px 12px rgba(0, 168, 132, 0.3)'
            }}
          >
            <Send size={15} />
            {isSending ? 'Sending MPM...' : 'Send MPM Message'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
