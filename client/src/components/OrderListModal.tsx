import React, { useState, useEffect } from 'react';
import { ShoppingBag, X, RefreshCw } from 'lucide-react';

interface OrderListModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string;
  apiBase: string;
  showToastMsg: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const OrderListModal: React.FC<OrderListModalProps> = ({
  isOpen,
  onClose,
  token,
  apiBase,
  showToastMsg
}) => {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');

  useEffect(() => {
    if (isOpen) {
      fetchOrders();
    }
  }, [isOpen, filterStatus]);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const url = filterStatus
        ? `${apiBase}/orders?status=${filterStatus}`
        : `${apiBase}/orders`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.orders) {
        setOrders(data.orders);
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (orderId: string, newStatus: string) => {
    try {
      const res = await fetch(`${apiBase}/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status: newStatus })
      });
      const data = await res.json();
      if (res.ok) {
        showToastMsg(`Order status updated to ${newStatus}!`, 'success');
        fetchOrders();
      } else {
        showToastMsg(data.error || 'Failed to update order status.', 'error');
      }
    } catch (e: any) {
      showToastMsg(e.message, 'error');
    }
  };

  if (!isOpen) return null;

  const statusColors: Record<string, string> = {
    NEW: '#3b82f6',
    CONFIRMED: '#10b981',
    PROCESSING: '#8b5cf6',
    SHIPPED: '#f59e0b',
    DELIVERED: '#059669',
    CANCELLED: '#ef4444'
  };

  return (
    <div className="modal-overlay" style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.4)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, backdropFilter: 'blur(4px)'
    }}>
      <div style={{
        width: '92%', maxWidth: '780px', maxHeight: '85vh', display: 'flex', flexDirection: 'column', borderRadius: '16px',
        background: '#ffffff', border: '1px solid #e2e8f0', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ShoppingBag size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0 }}>WhatsApp Catalog Orders</h3>
              <span style={{ fontSize: '12px', color: '#64748b' }}>Incoming cart purchases from WhatsApp customers</span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button onClick={fetchOrders} style={{ background: '#f1f5f9', border: 'none', padding: '6px 12px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', color: '#475569' }}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}>
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div style={{ padding: '12px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', gap: '8px', overflowX: 'auto' }}>
          {['', 'NEW', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map(st => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              style={{
                padding: '6px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 600, border: 'none', cursor: 'pointer',
                background: filterStatus === st ? '#10b981' : '#ffffff',
                color: filterStatus === st ? '#ffffff' : '#64748b',
                boxShadow: filterStatus === st ? '0 2px 4px rgba(16, 185, 129, 0.2)' : 'none'
              }}
            >
              {st || 'All Orders'}
            </button>
          ))}
        </div>

        {/* Orders List */}
        <div style={{ padding: '20px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>Loading WhatsApp orders...</div>
          ) : orders.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
              <ShoppingBag size={40} style={{ opacity: 0.3, marginBottom: '8px' }} />
              <div>No orders found.</div>
            </div>
          ) : (
            orders.map(order => (
              <div key={order._id} style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '16px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid #f1f5f9', paddingBottom: '10px' }}>
                  <div>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>Order #{order._id.substring(order._id.length - 6)}</span>
                    <span style={{ fontSize: '12px', color: '#64748b', marginLeft: '10px' }}>Customer: +{order.customerPhone}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 700, padding: '4px 10px', borderRadius: '12px', background: `${statusColors[order.status]}15`, color: statusColors[order.status] }}>
                      {order.status}
                    </span>
                    <select
                      value={order.status}
                      onChange={e => handleUpdateStatus(order._id, e.target.value)}
                      style={{ fontSize: '12px', padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', cursor: 'pointer' }}
                    >
                      <option value="NEW">Set NEW</option>
                      <option value="CONFIRMED">Set CONFIRMED</option>
                      <option value="PROCESSING">Set PROCESSING</option>
                      <option value="SHIPPED">Set SHIPPED</option>
                      <option value="DELIVERED">Set DELIVERED</option>
                      <option value="CANCELLED">Set CANCELLED</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                  {order.items?.map((item: any, idx: number) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#334155' }}>
                      <span>• {item.productName || item.productRetailerId} (x{item.quantity})</span>
                      <span style={{ fontWeight: 600 }}>{item.currency} {(item.itemPrice * item.quantity).toFixed(2)}</span>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: '10px', fontSize: '12px', color: '#64748b' }}>
                  <span>Received: {new Date(order.createdAt).toLocaleString()}</span>
                  <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>
                    Total: {order.currency} {order.totalAmount.toFixed(2)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
