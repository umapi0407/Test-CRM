import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { View, X, Send } from 'lucide-react';
import { ProductSetSelector } from './ProductSetSelector';

interface ProductCarouselBuilderProps {
  isOpen: boolean;
  onClose: () => void;
  selectedContactPhone: string;
  catalogId: string;
  token: string;
  apiBase: string;
  onSuccess: () => void;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const ProductCarouselBuilder: React.FC<ProductCarouselBuilderProps> = ({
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
  const [bodyText, setBodyText] = useState('Swipe to view our featured products!');
  const [selectedSkus, setSelectedSkus] = useState<string[]>([]);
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
        if (data.products.length >= 2) {
          setSelectedSkus([data.products[0].retailerId, data.products[1].retailerId]);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingProducts(false);
    }
  };

  if (!isOpen) return null;

  const handleToggleProduct = (sku: string) => {
    if (selectedSkus.includes(sku)) {
      if (selectedSkus.length <= 2) {
        showToastMsg('Minimum 2 product cards required for a carousel.', 'error');
        return;
      }
      setSelectedSkus(selectedSkus.filter(s => s !== sku));
    } else {
      if (selectedSkus.length >= 10) {
        showToastMsg('Maximum 10 product cards allowed in a carousel.', 'error');
        return;
      }
      setSelectedSkus([...selectedSkus, sku]);
    }
  };

  const handleSend = async () => {
    if (!bodyText.trim()) {
      showToastMsg('Body text is required.', 'error');
      return;
    }

    let payloadCards: any[] = [];

    if (selectionSource === 'productSet') {
      if (!selectedProductSetId) {
        showToastMsg('Please select a Product Set.', 'error');
        return;
      }
    } else {
      if (selectedSkus.length < 2 || selectedSkus.length > 10) {
        showToastMsg('Product carousel must have between 2 and 10 product cards.', 'error');
        return;
      }
      payloadCards = selectedSkus.map((sku, index) => ({
        card_index: index,
        type: 'product',
        action: {
          product_retailer_id: sku,
          catalog_id: catalogId
        }
      }));
    }

    setIsSending(true);
    try {
      const res = await fetch(`${apiBase}/whatsapp/product-carousel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: selectedContactPhone,
          catalogId,
          bodyText,
          cards: selectionSource === 'manual' ? payloadCards : undefined,
          productSetId: selectionSource === 'productSet' ? selectedProductSetId : undefined
        })
      });

      const data = await res.json();
      if (res.ok) {
        showToastMsg('Product Carousel sent successfully!', 'success');
        onSuccess();
        onClose();
      } else {
        showToastMsg(data.error || 'Failed to send Product Carousel.', 'error');
      }
    } catch (e: any) {
      console.error(e);
      showToastMsg('Connection error sending Product Carousel.', 'error');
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
              <View size={18} style={{ color: '#0284c7' }} />
            </div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f382c' }}>
              Product Carousel Builder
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
                  name="carouselSource"
                  checked={selectionSource === 'manual'}
                  onChange={() => setSelectionSource('manual')}
                />
                Select products manually
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer', color: '#0f172a' }}>
                <input
                  type="radio"
                  name="carouselSource"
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>
                Select Products ({selectedSkus.length} / 10 cards selected - Minimum 2, Maximum 10)
              </label>
              <div style={{ maxHeight: '180px', overflowY: 'auto', padding: '8px', backgroundColor: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {loadingProducts ? (
                  <div style={{ fontSize: '12px', color: '#94a3b8', padding: '8px', textAlign: 'center' }}>Loading catalog products...</div>
                ) : products.length === 0 ? (
                  <div style={{ fontSize: '12px', color: '#94a3b8', padding: '8px', textAlign: 'center' }}>No catalog products found. Sync catalog first.</div>
                ) : (
                  products.map(p => {
                    const isChecked = selectedSkus.includes(p.retailerId);
                    return (
                      <label key={p._id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px', fontSize: '12px', borderRadius: '4px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleProduct(p.retailerId)}
                        />
                        <span style={{ fontWeight: 500, color: '#0f172a' }}>{p.name}</span>
                        <span style={{ color: '#94a3b8', marginLeft: 'auto' }}>SKU: {p.retailerId}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px', fontWeight: 600 }}>Body Text * (Max 1024 chars)</label>
            <textarea
              className="form-control"
              rows={3}
              maxLength={1024}
              required
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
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
            {isSending ? 'Sending Carousel...' : 'Send Product Carousel'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
