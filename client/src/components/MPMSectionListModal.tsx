import React, { useState } from 'react';
import { ShoppingBag, X, ChevronRight, Layers, Package } from 'lucide-react';

interface MPMProductItem {
  product_retailer_id: string;
  name: string;
  price: number;
  currency: string;
  imageUrl?: string;
  description?: string;
}

interface MPMSection {
  title: string;
  product_items: MPMProductItem[];
}

interface MPMSectionListModalProps {
  isOpen: boolean;
  onClose: () => void;
  headerText?: string;
  bodyText?: string;
  footerText?: string;
  sections: MPMSection[];
  businessName?: string;
}

export const MPMSectionListModal: React.FC<MPMSectionListModalProps> = ({
  isOpen,
  onClose,
  headerText,
  bodyText,
  footerText,
  sections = [],
  businessName = 'Catalog Store'
}) => {
  const [selectedProduct, setSelectedProduct] = useState<MPMProductItem | null>(null);

  if (!isOpen) return null;

  const totalItemsCount = sections.reduce((sum, sec) => sum + (sec.product_items?.length || 0), 0);

  return (
    <div
      className="modal-overlay"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        zIndex: 1200,
        backdropFilter: 'blur(6px)'
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          borderTopLeftRadius: '20px',
          borderTopRightRadius: '20px',
          background: '#0f172a',
          color: '#f8fafc',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          boxShadow: '0 -10px 40px rgba(0,0,0,0.5)',
          overflow: 'hidden',
          animation: 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Top Handle bar */}
        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '10px', paddingBottom: '4px' }}>
          <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'rgba(255, 255, 255, 0.2)' }}></div>
        </div>

        {/* Modal Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)' }}>
              <ShoppingBag size={22} style={{ color: '#ffffff' }} />
            </div>
            <div>
              <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#ffffff', margin: 0, letterSpacing: '-0.3px' }}>
                {headerText || 'Delivery Menu'}
              </h3>
              <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                {businessName} • {totalItemsCount} {totalItemsCount === 1 ? 'item' : 'items'}
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: '8px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.2s'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Sub Header Text */}
        {bodyText && (
          <div style={{ padding: '12px 20px', background: 'rgba(255, 255, 255, 0.02)', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', fontSize: '13px', color: '#cbd5e1', lineHeight: 1.4 }}>
            {bodyText}
          </div>
        )}

        {/* Product Sections Scroll Area */}
        <div style={{ padding: '16px 20px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {sections.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
              <Package size={40} style={{ opacity: 0.3, marginBottom: '8px' }} />
              <div>No items in this menu.</div>
            </div>
          ) : (
            sections.map((section, sIdx) => (
              <div key={sIdx} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={14} style={{ color: '#10b981' }} />
                  <span style={{ fontSize: '12px', fontWeight: 800, color: '#10b981', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                    {section.title}
                  </span>
                  <div style={{ flex: 1, height: '1px', background: 'rgba(255, 255, 255, 0.08)' }}></div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {section.product_items?.map((item, iIdx) => (
                    <div
                      key={iIdx}
                      onClick={() => setSelectedProduct(selectedProduct?.product_retailer_id === item.product_retailer_id ? null : item)}
                      style={{
                        background: 'rgba(255, 255, 255, 0.04)',
                        border: selectedProduct?.product_retailer_id === item.product_retailer_id ? '1px solid #10b981' : '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: '12px',
                        padding: '12px',
                        display: 'flex',
                        gap: '12px',
                        alignItems: 'center',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <div
                        style={{
                          width: '56px',
                          height: '56px',
                          borderRadius: '8px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}
                      >
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <Package size={24} style={{ color: '#64748b' }} />
                        )}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                          <h4 style={{ fontSize: '14px', fontWeight: 600, color: '#f8fafc', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {item.name}
                          </h4>
                          <span style={{ fontSize: '13px', fontWeight: 700, color: '#34d399', whiteSpace: 'nowrap' }}>
                            {item.currency || 'INR'} {item.price ? item.price.toFixed(2) : '0.00'}
                          </span>
                        </div>
                        <span style={{ fontSize: '11px', color: '#64748b', display: 'block', marginTop: '2px' }}>
                          SKU: {item.product_retailer_id}
                        </span>

                        {item.description && (
                          <p style={{ fontSize: '12px', color: '#94a3b8', margin: '4px 0 0 0', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: selectedProduct?.product_retailer_id === item.product_retailer_id ? 10 : 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {item.description}
                          </p>
                        )}
                      </div>

                      <ChevronRight size={16} style={{ color: '#64748b', flexShrink: 0 }} />
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Native Green WhatsApp Action Bar */}
        <div
          style={{
            padding: '14px 20px',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            background: '#090d16',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          {footerText && (
            <span style={{ fontSize: '11px', color: '#64748b' }}>
              {footerText}
            </span>
          )}
          <button
            onClick={onClose}
            style={{
              marginLeft: 'auto',
              padding: '10px 24px',
              borderRadius: '24px',
              border: 'none',
              background: '#10b981',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 4px 14px rgba(16, 185, 129, 0.4)'
            }}
          >
            <ShoppingBag size={16} /> VIEW CATALOG ({totalItemsCount})
          </button>
        </div>
      </div>
    </div>
  );
};
