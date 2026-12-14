import React, { useState, useEffect, useCallback } from 'react';
import { Bell, CheckCircle, X, UserCheck, AlertTriangle, Copy, Fuel, Users, ToggleLeft, ToggleRight, MapPin, Edit3 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import api from '../../api/client';
import LiveMap from '../../components/Map/LiveMap';
import LocationPickerModal from '../../components/Map/LocationPicker';

function OrderCard({ order, onAccept, onReject, onAssign, workers }) {
  const [showAssign, setShowAssign] = useState(false);
  const [selectedWorker, setSelectedWorker] = useState('');
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (order.status !== 'pending') return;
    const created = new Date(order.created_at).getTime();
    const expiry = created + 90000;
    const left = Math.max(0, Math.round((expiry - Date.now()) / 1000));
    setCountdown(left);
    if (left <= 0) return;
    const t = setInterval(() => {
      const rem = Math.max(0, Math.round((expiry - Date.now()) / 1000));
      setCountdown(rem);
      if (rem <= 0) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [order]);

  return (
    <div className="glass-card" style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ fontWeight: 700 }}>{order.customer_name}</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{order.customer_phone || ''}</span>
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            <span>⛽ {order.quantity_litres}L {order.fuel_type}</span>
            <span>💰 ₹{order.total_amount}</span>
            <span>📏 {order.distance_km?.toFixed(1)} km</span>
          </div>
        </div>
        <span className={`badge ${
          order.status === 'pending' ? 'badge-pending' :
          order.status === 'accepted' ? 'badge-accepted' :
          order.status === 'on_the_way' ? 'badge-on-way' :
          order.status === 'delivered' ? 'badge-delivered' :
          order.status === 'rejected' ? 'badge-rejected' : ''
        }`}>{order.status?.replace(/_/g, ' ')}</span>
      </div>

      {/* Countdown */}
      {order.status === 'pending' && countdown > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4 }}>
            <span>Expires in</span>
            <span style={{ color: countdown < 20 ? 'var(--danger)' : 'var(--amber-400)', fontWeight: 700 }}>{countdown}s</span>
          </div>
          <div className="countdown-bar"><div className="countdown-fill" style={{ width: `${(countdown / 90) * 100}%` }} /></div>
        </div>
      )}

      {/* Actions */}
      {order.status === 'pending' && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-success" style={{ flex: 1 }} onClick={() => onAccept(order.id)}>
            <CheckCircle size={16} /> Accept
          </button>
          <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => onReject(order.id)}>
            <X size={16} /> Reject
          </button>
        </div>
      )}

      {order.status === 'accepted' && (
        <div>
          {!showAssign ? (
            <button className="btn btn-primary w-full" onClick={() => setShowAssign(true)}>
              <UserCheck size={16} /> Assign Delivery Worker
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <select className="form-select" style={{ flex: 1 }} value={selectedWorker} onChange={e => setSelectedWorker(e.target.value)}>
                <option value="">Select a worker...</option>
                {workers.filter(w => w.status === 'available').map(w => (
                  <option key={w.id} value={w.id}>{w.name} · {w.vehicle_type} ({w.vehicle_plate})</option>
                ))}
              </select>
              <button className="btn btn-primary" disabled={!selectedWorker} onClick={() => onAssign(order.id, selectedWorker)}>
                Assign
              </button>
              <button className="btn btn-glass" onClick={() => setShowAssign(false)}><X size={16} /></button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function StationDashboard() {
  const { user, station, refreshStation } = useAuth();
  const { on } = useSocket();
  const toast = useToast();

  const [orders, setOrders] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [activeTab, setTab] = useState('orders');
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [showEditStation, setShowEditStation] = useState(false);
  const [editForm, setEditForm] = useState({});

  const loadData = useCallback(async () => {
    try {
      const [ordersData, workersData] = await Promise.all([
        api.getStationOrders(),
        station ? api.getStationWorkers(station.id) : Promise.resolve({ workers: [] }),
      ]);
      setOrders(ordersData.orders || []);
      setWorkers(workersData.workers || []);
    } catch (err) { toast.error(err.message); }
  }, [station]);

  useEffect(() => { loadData(); }, [loadData]);

  // Real-time incoming orders
  useEffect(() => {
    const handle = (data) => {
      toast.warning('🔔 New emergency fuel request!');
      loadData();
    };
    const cancelHandle = (data) => {
      toast.info('Order cancelled by customer');
      loadData();
    };
    const unsub1 = on('order_created', handle);
    const unsub2 = on('order_cancelled', cancelHandle);
    return () => { unsub1?.(); unsub2?.(); };
  }, [on, loadData, toast]);

  const stationId = station?.id;
  const copyId = () => {
    navigator.clipboard.writeText(stationId).then(() => toast.success('Station ID copied! Share with your workers.'));
  };

  async function acceptOrder(id) {
    try { await api.acceptOrder(id); toast.success('Order accepted'); loadData(); }
    catch (err) { toast.error(err.message); }
  }
  async function rejectOrder(id) {
    try { await api.rejectOrder(id, 'Unable to fulfil at this time'); toast.info('Order rejected'); loadData(); }
    catch (err) { toast.error(err.message); }
  }
  async function assignWorker(orderId, workerId) {
    try { await api.assignWorker(orderId, workerId); toast.success('Worker assigned!'); loadData(); }
    catch (err) { toast.error(err.message); }
  }
  async function toggleOpen() {
    try { await api.toggleStationOpen(); await refreshStation(); toast.success('Station status updated'); }
    catch (err) { toast.error(err.message); }
  }
  async function saveStation() {
    try {
      await api.updateStation({
        name: editForm.name,
        brand: editForm.brand,
        address: editForm.address,
        latitude: editForm.latitude ? parseFloat(editForm.latitude) : undefined,
        longitude: editForm.longitude ? parseFloat(editForm.longitude) : undefined,
        petrolPrice: editForm.petrolPrice ? parseFloat(editForm.petrolPrice) : undefined,
        dieselPrice: editForm.dieselPrice ? parseFloat(editForm.dieselPrice) : undefined,
        deliveryBaseFee: editForm.deliveryBaseFee ? parseFloat(editForm.deliveryBaseFee) : undefined,
        deliveryPerKmFee: editForm.deliveryPerKmFee ? parseFloat(editForm.deliveryPerKmFee) : undefined,
        maxDeliveryKm: editForm.maxDeliveryKm ? parseFloat(editForm.maxDeliveryKm) : undefined,
        phone: editForm.phone || undefined,
        description: editForm.description || undefined,
      });
      await refreshStation();
      setShowEditStation(false);
      toast.success('Station updated successfully!');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to update station');
    }
  }

  const pendingOrders = orders.filter(o => o.status === 'pending');
  const activeOrders = orders.filter(o => ['accepted','assigned','on_the_way','arrived'].includes(o.status));
  const completedOrders = orders.filter(o => ['delivered','rejected','cancelled','expired'].includes(o.status));

  const handleOpenEditModal = () => {
    setEditForm({
      name: station?.name || '',
      brand: station?.brand || '',
      address: station?.address || '',
      latitude: station?.latitude || '',
      longitude: station?.longitude || '',
      petrolPrice: station?.petrol_price || '',
      dieselPrice: station?.diesel_price || '',
      deliveryBaseFee: station?.delivery_base_fee || '',
      deliveryPerKmFee: station?.delivery_per_km_fee || '',
      maxDeliveryKm: station?.max_delivery_km || '',
      phone: station?.phone || '',
      description: station?.description || '',
    });
    setShowEditStation(true);
  };

  return (
    <div className="page-container" style={{ maxWidth: 1100 }}>
      {/* Header */}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="page-title">{station?.name || 'Station Dashboard'}</h1>
            <p className="page-subtitle">{station?.brand} · {station?.address || 'Update your address in settings'}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-glass btn-sm" onClick={copyId} title="Copy Station ID for worker registration">
              <Copy size={14} /> Station ID
            </button>
            <button className="btn btn-glass btn-sm" onClick={handleOpenEditModal}>
              <Edit3 size={14} /> Edit Station
            </button>
            <button className="btn btn-glass btn-sm" onClick={toggleOpen} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {station?.is_open ? <ToggleRight size={18} color="var(--success)" /> : <ToggleLeft size={18} color="var(--text-muted)" />}
              {station?.is_open ? 'Open' : 'Closed'}
            </button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        {[
          { label: 'Pending', value: pendingOrders.length, color: 'var(--warning)', icon: '⏳', pulse: pendingOrders.length > 0 },
          { label: 'Active', value: activeOrders.length, color: 'var(--info)', icon: '🚴' },
          { label: 'Completed Today', value: completedOrders.filter(o => new Date(o.created_at).toDateString() === new Date().toDateString() && o.status === 'delivered').length, color: 'var(--success)', icon: '✅' },
          { label: 'Available Workers', value: workers.filter(w => w.status === 'available').length, color: '#c4b5fd', icon: '🛵' },
        ].map(s => (
          <div key={s.label} className="stat-card" style={{ position: 'relative', overflow: 'hidden' }}>
            {s.pulse && <div style={{ position: 'absolute', top: 12, right: 12, width: 10, height: 10, borderRadius: '50%', background: 'var(--warning)', animation: 'pulse-ring 1.5s infinite' }} />}
            <div style={{ fontSize: 28, marginBottom: 8 }}>{s.icon}</div>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: s.color, fontFamily: 'var(--font-display)' }}>{s.value}</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Verification notice */}
      {!station?.is_verified && (
        <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 'var(--radius-md)', padding: '12px 16px', marginBottom: 16, display: 'flex', gap: 10, alignItems: 'center' }}>
          <AlertTriangle size={18} color="var(--warning)" />
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--warning)' }}>Your station is pending admin verification. You will appear to customers once verified.</p>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, background: 'rgba(255,255,255,0.04)', borderRadius: 'var(--radius-md)', padding: 4, marginBottom: 16, maxWidth: 480 }}>
        {[['orders', `Orders (${pendingOrders.length + activeOrders.length})`], ['completed', `Completed (${completedOrders.length})`], ['workers', `Workers (${workers.length})`], ['map', 'Map']].map(([t, l]) => (
          <button key={t} onClick={() => setTab(t)} style={{ flex: 1, padding: '8px 10px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: '0.82rem', transition: 'all 0.2s', background: activeTab === t ? 'linear-gradient(135deg,#f59e0b,#d97706)' : 'transparent', color: activeTab === t ? '#0a0a0a' : 'var(--text-muted)' }}>
            {l}
          </button>
        ))}
      </div>

      {/* Orders Tab */}
      {activeTab === 'orders' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {pendingOrders.length > 0 && (
            <div>
              <h3 style={{ marginBottom: 12, color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Bell size={18} /> Incoming Requests
              </h3>
              {pendingOrders.map(o => <OrderCard key={o.id} order={o} onAccept={acceptOrder} onReject={rejectOrder} onAssign={assignWorker} workers={workers} />)}
            </div>
          )}
          {activeOrders.length > 0 && (
            <div>
              <h3 style={{ marginBottom: 12 }}>Active Deliveries</h3>
              {activeOrders.map(o => <OrderCard key={o.id} order={o} onAccept={acceptOrder} onReject={rejectOrder} onAssign={assignWorker} workers={workers} />)}
            </div>
          )}
          {pendingOrders.length === 0 && activeOrders.length === 0 && (
            <div className="glass-card empty-state">
              <div className="empty-state-icon"><Bell size={28} /></div>
              <p>No active requests. You'll be notified when customers need fuel.</p>
            </div>
          )}
        </div>
      )}

      {/* Completed Tab */}
      {activeTab === 'completed' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {completedOrders.length === 0 ? <div className="glass-card empty-state"><p>No completed orders yet</p></div> :
            completedOrders.map(o => (
              <div key={o.id} className="glass-card-sm" style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <div>
                    <span style={{ fontWeight: 600 }}>{o.customer_name}</span>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {o.quantity_litres}L {o.fuel_type} · ₹{o.total_amount}
                      {o.rating && ` · ⭐ ${o.rating}/5`}
                    </div>
                  </div>
                  <span className={`badge ${o.status === 'delivered' ? 'badge-delivered' : 'badge-rejected'}`}>{o.status}</span>
                </div>
              </div>
            ))
          }
        </div>
      )}

      {/* Workers Tab */}
      {activeTab === 'workers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.15)', borderRadius: 'var(--radius-md)', padding: '12px 16px' }}>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--info)' }}>
              Share your Station ID with delivery workers so they can register: <strong onClick={copyId} style={{ cursor: 'pointer' }}>{stationId} <Copy size={12} style={{ verticalAlign: 'middle' }} /></strong>
            </p>
          </div>
          {workers.length === 0 ? (
            <div className="glass-card empty-state"><div className="empty-state-icon"><Users size={28} /></div><p>No workers linked yet. Share your Station ID.</p></div>
          ) : workers.map(w => (
            <div key={w.id} className="glass-card-sm" style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(167,139,250,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>🛵</div>
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, fontWeight: 600 }}>{w.name}</p>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>{w.vehicle_type} · {w.vehicle_plate}</p>
              </div>
              <span className={`badge ${w.status === 'available' ? 'badge-open' : w.status === 'on_delivery' ? 'badge-on-way' : 'badge-closed'}`}>{w.status?.replace('_', ' ')}</span>
            </div>
          ))}
        </div>
      )}

      {/* Map Tab */}
      {activeTab === 'map' && station && (
        <LiveMap
          center={[station.latitude, station.longitude]}
          stations={[{ id: station.id, latitude: station.latitude, longitude: station.longitude, name: station.name, distance_km: 0, price_per_litre: station.petrol_price, delivery_fee: 0, estimated_eta_minutes: 0 }]}
          height="500px"
        />
      )}

      {/* Edit Station Modal */}
      {showEditStation && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowEditStation(false)}>
          <div className="modal-box" style={{ maxWidth: 560 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Edit Station Details</h3>
              <button className="btn btn-glass btn-icon" onClick={() => setShowEditStation(false)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {[['name','Station Name'], ['brand','Brand'], ['address','Address']].map(([k, l]) => (
                  <div key={k} className="form-group" style={{ gridColumn: k === 'address' ? '1 / -1' : 'auto' }}>
                    <label className="form-label">{l}</label>
                    <input className="form-input" value={editForm[k] || ''} onChange={e => setEditForm(f => ({ ...f, [k]: e.target.value }))} />
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => setShowLocationPicker(true)} className="btn btn-glass" style={{ justifyContent: 'flex-start', gap: 10 }}>
                <MapPin size={16} />
                {editForm.latitude ? `📍 ${parseFloat(editForm.latitude).toFixed(5)}, ${parseFloat(editForm.longitude).toFixed(5)}` : 'Update Pump Location on Map'}
              </button>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                {[['petrolPrice','Petrol ₹/L'], ['dieselPrice','Diesel ₹/L'], ['deliveryBaseFee','Base Fee ₹'], ['deliveryPerKmFee','Per-KM Fee ₹'], ['maxDeliveryKm','Max KM']].map(([k, l]) => (
                  <div key={k} className="form-group">
                    <label className="form-label">{l}</label>
                    <input className="form-input" type="number" value={editForm[k] || ''} onChange={e => setEditForm(f => ({ ...f, [k]: e.target.value }))} />
                  </div>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-glass" onClick={() => setShowEditStation(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveStation}>Save Changes</button>
            </div>
          </div>
        </div>
      )}

      <LocationPickerModal
        isOpen={showLocationPicker}
        onClose={() => setShowLocationPicker(false)}
        title="Update Pump Location"
        defaultCenter={
          editForm.latitude && editForm.longitude
            ? { lat: parseFloat(editForm.latitude), lng: parseFloat(editForm.longitude) }
            : station?.latitude && station?.longitude
            ? { lat: parseFloat(station.latitude), lng: parseFloat(station.longitude) }
            : null
        }
        onConfirm={(loc) => {
          setEditForm(f => ({
            ...f,
            latitude: loc.lat,
            longitude: loc.lng,
            address: loc.address || f.address,
          }));
          setShowLocationPicker(false);
        }}
      />
    </div>
  );
}
