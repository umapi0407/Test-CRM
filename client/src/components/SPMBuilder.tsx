import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Package, X, Send, Phone } from 'lucide-react';
import { ProductSetSelector } from './ProductSetSelector';
import { CustomDropdown } from './CustomDropdown';

interface SPMBuilderProps {
  isOpen: boolean;
  onClose: () => void;
  selectedContactPhone: string;
  catalogId: string;
  token: string;
  apiBase: string;
  onSuccess: () => void;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const SPMBuilder: React.FC<SPMBuilderProps> = ({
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
  const [filteredProducts, setFilteredProducts] = useState<any[]>([]);
  const [selectedProductSetId, setSelectedProductSetId] = useState('');
  const [selectedSku, setSelectedSku] = useState('');
  const [bodyText, setBodyText] = useState('Check out this product from our catalog!');
  const [footerText, setFooterText] = useState('');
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
        setFilteredProducts(data.products);
        if (data.products.length > 0) {
          setSelectedSku(data.products[0].retailerId);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingProducts(false);
    }
  };

  const handleProductSetChange = async (setId: string) => {
    setSelectedProductSetId(setId);
    if (!setId) {
      setFilteredProducts(products);
      if (products.length > 0) setSelectedSku(products[0].retailerId);
      return;
    }

    // Resolve products for selected Product Set
    setLoadingProducts(true);
    try {
      const url = catalogId
        ? `${apiBase}/catalogs/${catalogId}/product-sets/${setId}/resolve`
        : `${apiBase}/catalog/product-sets/${setId}/resolve`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.products) {
        setFilteredProducts(data.products);
        if (data.products.length > 0) {
          setSelectedSku(data.products[0].retailerId);
        } else {
          setSelectedSku('');
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingProducts(false);
    }
  };

  if (!isOpen) return null;

  const handleSend = async () => {
    if (!selectedSku) {
      showToastMsg('Please select a product SKU.', 'error');
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch(`${apiBase}/whatsapp/single-product`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          phone: selectedContactPhone,
          catalogId,
          productRetailerId: selectedSku,
          productSetId: selectedProductSetId || undefined,
          bodyText,
          footerText: footerText || undefined
        })
      });

      const data = await res.json();
      if (res.ok) {
        showToastMsg('Single Product Message (SPM) sent successfully!', 'success');
        onSuccess();
        onClose();
      } else {
        showToastMsg(data.error || 'Failed to send product message.', 'error');
      }
    } catch (err: any) {
      showToastMsg(err.message || 'Network error.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  const selectedProdObj = filteredProducts.find(p => p.retailerId === selectedSku);

  return createPortal(
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          color: '#0f172a',
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.04)',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          margin: 'auto'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#ffffff',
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
              <Package size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.2px' }}>
                Single Product Message (SPM) Builder
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                Send an interactive single product card directly to this customer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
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
              transition: 'all 0.15s ease'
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

        {/* Body */}
        <div
          style={{
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            overflowY: 'auto',
            flex: 1
          }}
        >
          {/* Recipient Phone */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12px', color: '#334155', fontWeight: 600, margin: 0 }}>
                Recipient Phone
              </label>
              <span
                style={{
                  fontSize: '11px',
                  color: '#00a884',
                  backgroundColor: '#e6f7f2',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  fontWeight: 600,
                  border: '1px solid rgba(0, 168, 132, 0.2)'
                }}
              >
                Active Chat
              </span>
            </div>
            <div style={{ position: 'relative' }}>
              <Phone
                size={14}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '12px',
                  color: '#64748b',
                  pointerEvents: 'none'
                }}
              />
              <input
                type="text"
                value={selectedContactPhone}
                disabled
                style={{
                  width: '100%',
                  padding: '9px 12px 9px 36px',
                  borderRadius: '8px',
                  backgroundColor: '#f8fafc',
                  border: '1.5px solid #e2e8f0',
                  color: '#0f172a',
                  fontSize: '13px',
                  fontWeight: 600,
                  fontFamily: 'monospace',
                  cursor: 'not-allowed',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>

          {/* Product Set Filter Card */}
          <div
            style={{
              padding: '12px 14px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px'
            }}
          >
            <ProductSetSelector
              token={token}
              API_BASE={apiBase}
              catalogId={catalogId}
              selectedProductSetId={selectedProductSetId}
              onChange={(setId) => handleProductSetChange(setId)}
              showToastMsg={showToastMsg}
            />
          </div>

          {/* Product Selection */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12px', color: '#334155', fontWeight: 600, margin: 0 }}>
                Select Product *
              </label>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>
                {loadingProducts ? 'Loading products...' : `${filteredProducts.length} available`}
              </span>
            </div>
            <CustomDropdown
              value={selectedSku}
              disabled={loadingProducts || filteredProducts.length === 0}
              placeholder={loadingProducts ? 'Loading products...' : filteredProducts.length === 0 ? 'No products available' : 'Select a product...'}
              dropDirection="auto"
              onChange={(e) => setSelectedSku(e.target.value)}
              options={filteredProducts.map(p => ({
                value: p.retailerId,
                label: (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, width: '100%', padding: '2px 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </span>
                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#15803d', background: '#dcfce7', padding: '1px 6px', borderRadius: '4px', flexShrink: 0 }}>
                        {p.currency || 'INR'} {p.price}
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>
                      SKU: {p.retailerId}
                    </span>
                  </div>
                ),
                selectedLabel: `${p.name} - ${p.currency || 'INR'} ${p.price}`
              }))}
            />
          </div>

          {/* Product Live Preview Card */}
          {selectedProdObj && (
            <div
              style={{
                padding: '12px 14px',
                backgroundColor: '#f0fdf9',
                borderRadius: '10px',
                border: '1.5px solid #00a884',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                boxShadow: '0 2px 8px rgba(0, 168, 132, 0.08)'
              }}
            >
              {selectedProdObj.imageUrl ? (
                <img
                  src={selectedProdObj.imageUrl}
                  alt={selectedProdObj.name}
                  style={{
                    width: '52px',
                    height: '52px',
                    objectFit: 'cover',
                    borderRadius: '8px',
                    border: '1px solid rgba(0, 168, 132, 0.2)',
                    flexShrink: 0
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '52px',
                    height: '52px',
                    backgroundColor: '#e6f7f2',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#00a884',
                    flexShrink: 0
                  }}
                >
                  <Package size={24} />
                </div>
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 700,
                    color: '#0f172a',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {selectedProdObj.name}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      color: '#15803d',
                      backgroundColor: '#dcfce7',
                      padding: '2px 8px',
                      borderRadius: '6px'
                    }}
                  >
                    {selectedProdObj.currency || 'INR'} {selectedProdObj.price}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      color: '#475569',
                      backgroundColor: '#e2e8f0',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      fontWeight: 500
                    }}
                  >
                    SKU: {selectedProdObj.retailerId}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Body Text */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12px', color: '#334155', fontWeight: 600, margin: 0 }}>
                Body Text *
              </label>
              <span style={{ fontSize: '11px', color: bodyText.length > 950 ? '#ef4444' : '#64748b', fontWeight: 500 }}>
                {bodyText.length} / 1024
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={1024}
              required
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Write a message to accompany the product..."
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                fontSize: '13px',
                lineHeight: 1.5,
                outline: 'none',
                resize: 'vertical',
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
          </div>

          {/* Footer Text */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12px', color: '#334155', fontWeight: 600, margin: 0 }}>
                Footer Text (Optional)
              </label>
              <span style={{ fontSize: '11px', color: footerText.length > 50 ? '#ef4444' : '#64748b', fontWeight: 500 }}>
                {footerText.length} / 60
              </span>
            </div>
            <input
              type="text"
              maxLength={60}
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              placeholder="e.g. Terms & conditions apply"
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                fontSize: '13px',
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
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 20px',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px',
            flexShrink: 0
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: '#475569',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#f1f5f9';
              e.currentTarget.style.color = '#0f172a';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#ffffff';
              e.currentTarget.style.color = '#475569';
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSending || !selectedSku}
            onClick={handleSend}
            style={{
              padding: '8px 20px',
              borderRadius: '8px',
              border: 'none',
              background: isSending || !selectedSku
                ? '#cbd5e1'
                : 'linear-gradient(135deg, #00a884 0%, #0d8a6e 100%)',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 600,
              cursor: isSending || !selectedSku ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: isSending || !selectedSku ? 'none' : '0 4px 12px rgba(0, 168, 132, 0.3)',
              transition: 'all 0.15s ease',
              opacity: isSending || !selectedSku ? 0.7 : 1
            }}
            onMouseEnter={(e) => {
              if (!isSending && selectedSku) {
                e.currentTarget.style.transform = 'translateY(-1px)';
                e.currentTarget.style.boxShadow = '0 6px 16px rgba(0, 168, 132, 0.38)';
              }
            }}
            onMouseLeave={(e) => {
              if (!isSending && selectedSku) {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 168, 132, 0.3)';
              }
            }}
          >
            <Send size={15} />
            {isSending ? 'Sending SPM...' : 'Send Single Product Message'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
