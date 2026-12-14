import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MapPin, Navigation, Fuel, Clock, ChevronRight, X, AlertCircle, CheckCircle, CreditCard, Star, Phone } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import api from '../../api/client';
import LiveMap from '../../components/Map/LiveMap';

const FUEL_TYPES = [
  { value: 'petrol', label: 'Petrol', emoji: '⛽' },
  { value: 'diesel', label: 'Diesel', emoji: '🛢' },
  { value: 'power', label: 'Power', emoji: '⚡' },
];

function StatusBadge({ status }) {
  const map = { pending: 'badge-pending', accepted: 'badge-accepted', on_the_way: 'badge-on-way', arrived: 'badge-on-way', delivered: 'badge-delivered', rejected: 'badge-rejected', expired: 'badge-rejected', cancelled: 'badge-rejected', assigned: 'badge-accepted' };
  return <span className={`badge ${map[status] || ''}`}>{status?.replace(/_/g, ' ').toUpperCase()}</span>;
}

function PriceRow({ label, value, isTotal }) {
  return (
    <div className={`price-row ${isTotal ? 'total' : ''}`}>
      <span style={{ color: isTotal ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: isTotal ? 700 : 400 }}>{label}</span>
      <span className={isTotal ? 'price-total-value' : ''} style={{ color: isTotal ? 'var(--amber-400)' : 'var(--text-primary)', fontWeight: isTotal ? 700 : 600 }}>₹{value}</span>
    </div>
  );
}

export default function CustomerDashboard() {
  const { user } = useAuth();
  const { on, off, joinDelivery, leaveDelivery } = useSocket();
  const toast = useToast();

  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [stations, setStations] = useState([]);
  const [loadingStations, setLoadingStations] = useState(false);
  const [selectedStation, setSelectedStation] = useState(null);
  const [fuelType, setFuelType] = useState('petrol');
  const [litres, setLitres] = useState(5);
  const [placing, setPlacing] = useState(false);

  const [activeOrder, setActiveOrder] = useState(null);
  const [workerLoc, setWorkerLoc] = useState(null);
  const [view, setView] = useState('home'); // home | tracking | history

  const [showPayment, setShowPayment] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [payMethod, setPayMethod] = useState('upi');
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState('');
  const [orders, setOrders] = useState([]);

  const timerRef = useRef(null);
  const [countdown, setCountdown] = useState(0);

  const detectLocation = useCallback(() => {
    if (!navigator.geolocation) { toast.error('Geolocation not supported'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        setLocation({ lat, lng });
        setLocating(false);
        toast.success('Location detected!');
      },
      () => { toast.error('Could not detect location. Please allow location access.'); setLocating(false); },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }, [toast]);

  useEffect(() => { detectLocation(); }, []);

  const fetchNearbyStations = useCallback(async () => {
    if (!location) return;
    setLoadingStations(true);
    try {
      const data = await api.getNearbyStations(location.lat, location.lng, fuelType);
      setStations(data.stations || []);
      if (!data.stations?.length) toast.info('No open stations found nearby. Try increasing the range or check back later.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingStations(false);
    }
  }, [location, fuelType]);

  useEffect(() => { if (location) fetchNearbyStations(); }, [location, fuelType]);

  // Load active orders on mount
  useEffect(() => {
    api.getMyOrders().then(d => {
      const all = d.orders || [];
      setOrders(all);
      const active = all.find(o => !['delivered','cancelled','rejected','expired'].includes(o.status));
      if (active) { setActiveOrder(active); setView('tracking'); joinDelivery(active.id); }
    }).catch(() => {});
  }, []);

  // Socket listeners
  useEffect(() => {
    const handleStatus = (data) => {
      toast.info(data.message);
      setActiveOrder(prev => prev ? { ...prev, status: data.status, worker_name: data.worker?.name || prev.worker_name, worker_phone: data.worker?.phone || prev.worker_phone, vehicle_type: data.worker?.vehicleType || prev.vehicle_type, vehicle_plate: data.worker?.vehiclePlate || prev.vehicle_plate } : prev);
      if (data.status === 'delivered') { setShowPayment(true); }
    };

    const handleRejected = (data) => {
      toast.error(data.message || 'Your request was rejected');
      setActiveOrder(prev => prev ? { ...prev, status: 'rejected' } : prev);
    };

    const handleExpired = (data) => {
      toast.warning(data.message || 'Request timed out. Please select another station.');
      setActiveOrder(prev => prev ? { ...prev, status: 'expired' } : prev);
    };

    const handleWorkerLoc = (data) => {
      const lat = data.latitude !== undefined ? data.latitude : data.lat;
      const lng = data.longitude !== undefined ? data.longitude : data.lng;
      if (lat && lng) {
        setWorkerLoc({
          latitude: parseFloat(lat),
          longitude: parseFloat(lng),
          heading: data.heading || 0,
          speed: data.speed || 0,
        });
      }
    };

    const unsubs = [
      on('order_status_update', handleStatus),
      on('order_rejected', handleRejected),
      on('order_expired', handleExpired),
      on('worker_location_update', handleWorkerLoc),
    ];

    return () => { unsubs.forEach(fn => fn && fn()); };
  }, [on, off, toast]);

  // Countdown for pending order
  useEffect(() => {
    if (activeOrder?.status === 'pending') {
      setCountdown(90);
      timerRef.current = setInterval(() => {
        setCountdown(c => {
          if (c <= 1) { clearInterval(timerRef.current); return 0; }
          return c - 1;
        });
      }, 1000);
    } else {
      clearInterval(timerRef.current);
      setCountdown(0);
    }
    return () => clearInterval(timerRef.current);
  }, [activeOrder?.status]);

  const pricePerLitre = selectedStation ? (fuelType === 'diesel' ? selectedStation.diesel_price : selectedStation.petrol_price) : 0;
  const fuelCost = parseFloat((litres * pricePerLitre).toFixed(2));
  const deliveryFee = selectedStation?.delivery_fee || 0;
  const total = parseFloat((fuelCost + deliveryFee).toFixed(2));

  async function placeOrder() {
    if (!selectedStation || !location) return;
    setPlacing(true);
    try {
      const data = await api.createOrder({
        stationId: selectedStation.id, fuelType, quantityLitres: litres,
        customerLat: location.lat, customerLng: location.lng,
      });
      setActiveOrder(data.order);
      setView('tracking');
      joinDelivery(data.order.id);
      toast.success('🚨 Emergency request sent! Waiting for station response...');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPlacing(false);
    }
  }

  async function handlePayment() {
    try {
      await api.confirmPayment(activeOrder.id, payMethod);
      setShowPayment(false);
      setShowRating(true);
      toast.success('Payment confirmed! 🎉');
    } catch (err) { toast.error(err.message); }
  }

  async function handleRating() {
    try {
      await api.rateOrder(activeOrder.id, rating, review);
      setShowRating(false);
      toast.success('Thank you for your feedback! ⭐');
      const data = await api.getMyOrders();
      setOrders(data.orders || []);
      setActiveOrder(null);
      setView('home');
      leaveDelivery(activeOrder.id);
    } catch (err) { toast.error(err.message); }
  }

  async function cancelOrder() {
    if (!activeOrder) return;
    try {
      await api.cancelOrder(activeOrder.id);
      setActiveOrder(null);
      setView('home');
      toast.info('Order cancelled');
    } catch (err) { toast.error(err.message); }
  }

  const mapRoutePoints = activeOrder && workerLoc
    ? [[workerLoc.latitude, workerLoc.longitude], [activeOrder.customer_lat, activeOrder.customer_lng]]
    : [];

  // --- TRACKING VIEW ---
  if (view === 'tracking' && activeOrder) {
    const isActive = !['delivered','cancelled','rejected','expired'].includes(activeOrder.status);
    return (
      <div className="page-container" style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 20, maxWidth: 1100 }}>
        {/* Map */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="page-header" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h1 className="page-title">Live Tracking</h1>
                <p className="page-subtitle">Your delivery is being tracked in real time</p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <StatusBadge status={activeOrder.status} />
                {['pending','accepted'].includes(activeOrder.status) && (
                  <button className="btn btn-danger btn-sm" onClick={cancelOrder}>Cancel</button>
                )}
              </div>
            </div>
          </div>

          <LiveMap
            center={workerLoc ? [workerLoc.latitude, workerLoc.longitude] : location ? [location.lat, location.lng] : [17.385, 78.4867]}
            customerLocation={location}
            workerLocation={workerLoc}
            routePoints={mapRoutePoints}
            stations={activeOrder ? [{ id: activeOrder.station_id, latitude: activeOrder.station_lat, longitude: activeOrder.station_lng, name: activeOrder.station_name, distance_km: 0, price_per_litre: 0, delivery_fee: 0, estimated_eta_minutes: 0 }] : []}
            height="480px"
          />

          {/* Countdown bar */}
          {activeOrder.status === 'pending' && countdown > 0 && (
            <div className="glass-card-sm" style={{ padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>⏳ Waiting for station to respond...</span>
                <span style={{ fontWeight: 700, color: countdown < 20 ? 'var(--danger)' : 'var(--amber-400)' }}>{countdown}s</span>
              </div>
              <div className="countdown-bar">
                <div className="countdown-fill" style={{ width: `${(countdown / 90) * 100}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Side panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Order Details */}
          <div className="glass-card" style={{ padding: 20 }}>
            <h3 style={{ marginBottom: 16, fontSize: '1rem' }}>Order Details</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Station</span>
                <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{activeOrder.station_name}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Fuel</span>
                <span style={{ fontWeight: 600 }}>{activeOrder.quantity_litres}L {activeOrder.fuel_type}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Total</span>
                <span style={{ fontWeight: 700, color: 'var(--amber-400)' }}>₹{activeOrder.total_amount}</span>
              </div>
            </div>

            {/* OTP for delivery */}
            {['on_the_way','arrived','assigned'].includes(activeOrder.status) && activeOrder.otp && (
              <div style={{ marginTop: 16 }}>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 8 }}>Share this OTP with delivery worker:</p>
                <div className="otp-display">{activeOrder.otp}</div>
              </div>
            )}
          </div>

          {/* Worker Info */}
          {activeOrder.worker_name && (
            <div className="glass-card" style={{ padding: 20 }}>
              <h3 style={{ marginBottom: 12, fontSize: '1rem' }}>Your Delivery Worker</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 48, height: 48, background: 'rgba(167,139,250,0.15)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, border: '1px solid rgba(167,139,250,0.2)' }}>🛵</div>
                <div style={{ flex: 1 }}>
                  <p style={{ fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>{activeOrder.worker_name}</p>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>{activeOrder.vehicle_type} · {activeOrder.vehicle_plate}</p>
                </div>
                {activeOrder.worker_phone && (
                  <a href={`tel:${activeOrder.worker_phone}`} className="btn btn-glass btn-icon" title="Call worker">
                    <Phone size={16} />
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Status Timeline */}
          <div className="glass-card" style={{ padding: 20 }}>
            <h3 style={{ marginBottom: 16, fontSize: '1rem' }}>Delivery Progress</h3>
            {[
              { key: 'pending', label: 'Request Sent', done: true },
              { key: 'accepted', label: 'Station Accepted' },
              { key: 'assigned', label: 'Worker Assigned' },
              { key: 'on_the_way', label: 'On the Way' },
              { key: 'arrived', label: 'Worker Arrived' },
              { key: 'delivered', label: 'Fuel Delivered' },
            ].map((step, i) => {
              const statuses = ['pending','accepted','assigned','on_the_way','arrived','delivered'];
              const currentIdx = statuses.indexOf(activeOrder.status);
              const stepIdx = statuses.indexOf(step.key);
              const isDone = stepIdx <= currentIdx;
              const isCurrent = stepIdx === currentIdx;
              return (
                <div key={step.key} style={{ display: 'flex', gap: 12, marginBottom: i < 5 ? 0 : 0, position: 'relative' }}>
                  {i < 5 && <div style={{ position: 'absolute', left: 15, top: 32, bottom: -4, width: 2, background: isDone ? 'var(--amber-500)' : 'var(--border-primary)', zIndex: 0 }} />}
                  <div style={{ width: 32, height: 32, borderRadius: '50%', border: `2px solid ${isDone ? 'var(--amber-500)' : 'var(--border-primary)'}`, background: isDone ? 'rgba(251,191,36,0.15)' : 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, zIndex: 1, transition: 'all 0.3s' }}>
                    {isDone ? <CheckCircle size={16} color="var(--amber-400)" /> : <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--text-muted)' }} />}
                  </div>
                  <div style={{ paddingBottom: 20 }}>
                    <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: isCurrent ? 600 : 400, color: isDone ? 'var(--text-primary)' : 'var(--text-muted)' }}>{step.label}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {activeOrder.status === 'rejected' || activeOrder.status === 'expired' ? (
            <button className="btn btn-primary btn-lg" onClick={() => { setActiveOrder(null); setView('home'); }}>
              ← Select Another Station
            </button>
          ) : null}
        </div>

        {/* Payment Modal */}
        {showPayment && (
          <div className="modal-overlay">
            <div className="modal-box" style={{ maxWidth: 400 }}>
              <div className="modal-header">
                <h3 style={{ margin: 0 }}>💳 Complete Payment</h3>
              </div>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <PriceRow label="Fuel Cost" value={(activeOrder.quantity_litres * activeOrder.fuel_price_per_litre).toFixed(2)} />
                <PriceRow label="Delivery Fee" value={activeOrder.delivery_fee} />
                <PriceRow label="Total Amount" value={activeOrder.total_amount} isTotal />
                <div className="form-group">
                  <label className="form-label">Payment Method</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {[['upi', '📱 UPI / QR Code'], ['card', '💳 Credit / Debit Card'], ['cash', '💵 Cash on Delivery']].map(([v, l]) => (
                      <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px', borderRadius: 'var(--radius-md)', border: `1px solid ${payMethod === v ? 'rgba(251,191,36,0.5)' : 'var(--border-primary)'}`, background: payMethod === v ? 'rgba(251,191,36,0.06)' : 'transparent', cursor: 'pointer' }}>
                        <input type="radio" value={v} checked={payMethod === v} onChange={() => setPayMethod(v)} style={{ accentColor: 'var(--amber-400)' }} />
                        <span style={{ fontSize: '0.9rem' }}>{l}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button className="btn btn-primary btn-lg w-full" onClick={handlePayment}>
                  Confirm Payment · ₹{activeOrder.total_amount}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Rating Modal */}
        {showRating && (
          <div className="modal-overlay">
            <div className="modal-box" style={{ maxWidth: 400 }}>
              <div className="modal-header">
                <h3 style={{ margin: 0 }}>⭐ Rate Your Experience</h3>
              </div>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
                  {[1, 2, 3, 4, 5].map(s => (
                    <button key={s} type="button" onClick={() => setRating(s)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 36, filter: s <= rating ? 'none' : 'grayscale(80%)', transition: 'all 0.1s', transform: s <= rating ? 'scale(1.1)' : 'scale(1)' }}>⭐</button>
                  ))}
                </div>
                <div className="form-group">
                  <label className="form-label">Your Review (optional)</label>
                  <textarea className="form-input" rows={3} value={review} onChange={e => setReview(e.target.value)} placeholder="How was your experience?" style={{ resize: 'none' }} />
                </div>
              </div>
              <div className="modal-footer">
                <button className="btn btn-glass" onClick={() => { setShowRating(false); setView('home'); setActiveOrder(null); }}>Skip</button>
                <button className="btn btn-primary" onClick={handleRating}>Submit Rating</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- HOME VIEW ---
  return (
    <div className="page-container" style={{ maxWidth: 1100 }}>
      {/* Header */}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="page-title">Emergency Fuel Request</h1>
            <p className="page-subtitle">Find a nearby station and get fuel delivered to you in minutes</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-glass btn-sm" onClick={() => setView('history')}>Order History</button>
            <button className="btn btn-glass" onClick={detectLocation} disabled={locating}>
              <Navigation size={15} />
              {locating ? 'Detecting...' : location ? `${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}` : 'Detect Location'}
            </button>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 20 }}>
        {/* Map + stations */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <LiveMap
            center={location ? [location.lat, location.lng] : [17.385, 78.4867]}
            customerLocation={location}
            stations={stations}
            selectedStation={selectedStation}
            onStationClick={setSelectedStation}
            height="380px"
          />

          {/* Fuel type selector */}
          <div className="glass-card-sm" style={{ padding: 16 }}>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 10, fontWeight: 600 }}>FUEL TYPE</p>
            <div className="fuel-selector">
              {FUEL_TYPES.map(f => (
                <button key={f.value} type="button" className={`fuel-option ${fuelType === f.value ? 'active' : ''}`} onClick={() => setFuelType(f.value)}>
                  <div style={{ fontSize: 24 }}>{f.emoji}</div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', marginTop: 4 }}>{f.label}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Nearby Stations List */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: '1rem' }}>Nearby Stations</h3>
              {loadingStations ? <div className="spinner spinner-sm" /> : <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{stations.length} found</span>}
            </div>

            {!location ? (
              <div className="glass-card empty-state">
                <div className="empty-state-icon"><Navigation size={28} /></div>
                <p>Share your location to see nearby stations</p>
                <button className="btn btn-primary" onClick={detectLocation}>Detect My Location</button>
              </div>
            ) : stations.length === 0 && !loadingStations ? (
              <div className="glass-card empty-state">
                <div className="empty-state-icon"><Fuel size={28} /></div>
                <p>No stations found nearby. Try again later.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {stations.map(s => (
                  <div key={s.id} className={`station-card ${selectedStation?.id === s.id ? 'selected' : ''}`} onClick={() => setSelectedStation(s)}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                          <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{s.name}</span>
                          {s.brand && <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)', padding: '2px 8px', borderRadius: 'var(--radius-full)' }}>{s.brand}</span>}
                        </div>
                        <div style={{ display: 'flex', gap: 16, fontSize: '0.82rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
                          <span>📏 {s.distance_km} km</span>
                          <span>💰 ₹{s.price_per_litre}/L</span>
                          <span>🚚 ₹{s.delivery_fee} delivery</span>
                          <span>⏱ ~{s.estimated_eta_minutes} min</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                        <span className={`badge ${s.available_workers > 0 ? 'badge-open' : 'badge-closed'}`}>{s.available_workers} workers</span>
                        <ChevronRight size={16} color="var(--text-muted)" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Order panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {selectedStation ? (
            <>
              <div className="glass-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                  <h3 style={{ margin: 0 }}>{selectedStation.name}</h3>
                  <button onClick={() => setSelectedStation(null)} className="btn btn-glass btn-icon btn-sm"><X size={14} /></button>
                </div>
                <div style={{ display: 'flex', gap: 12, fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 16, flexWrap: 'wrap' }}>
                  <span>📏 {selectedStation.distance_km} km</span>
                  <span>⏱ ~{selectedStation.estimated_eta_minutes} min ETA</span>
                </div>

                {/* Litres selector */}
                <div style={{ marginBottom: 20 }}>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600, marginBottom: 10 }}>QUANTITY (LITRES)</p>
                  <div className="stepper">
                    <button className="stepper-btn" onClick={() => setLitres(l => Math.max(1, l - 1))}>−</button>
                    <span className="stepper-value">{litres}L</span>
                    <button className="stepper-btn" onClick={() => setLitres(l => Math.min(50, l + 1))}>+</button>
                  </div>
                </div>

                {/* Price breakdown */}
                <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-md)', padding: '12px 14px', marginBottom: 20 }}>
                  <PriceRow label={`Fuel (${litres}L × ₹${selectedStation.price_per_litre})`} value={fuelCost} />
                  <PriceRow label="Delivery Fee" value={deliveryFee} />
                  <PriceRow label="Total Amount" value={total} isTotal />
                </div>

                <button className="btn btn-primary btn-lg w-full" onClick={placeOrder} disabled={placing || !location}>
                  {placing ? <><div className="spinner spinner-sm" style={{ borderTopColor: '#0a0a0a' }} /> Sending...</> : '🚨 Request Emergency Delivery'}
                </button>
              </div>

              <div className="glass-card-sm" style={{ padding: 16 }}>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.6 }}>
                  <AlertCircle size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  The station has 90 seconds to respond. If no response, you will be notified to choose another station.
                </p>
              </div>
            </>
          ) : (
            <div className="glass-card empty-state">
              <div className="empty-state-icon"><Fuel size={28} /></div>
              <h3 style={{ color: 'var(--text-secondary)', fontWeight: 500, fontSize: '1rem' }}>Select a Station</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Choose a nearby station from the map or the list to place your emergency fuel request.</p>
            </div>
          )}
        </div>
      </div>

      {/* History view */}
      {view === 'history' && (
        <div className="modal-overlay" onClick={() => setView('home')}>
          <div className="modal-box" style={{ maxWidth: 600 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Order History</h3>
              <button className="btn btn-glass btn-icon" onClick={() => setView('home')}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {orders.length === 0 ? (
                <div className="empty-state"><p>No orders yet</p></div>
              ) : orders.map(o => (
                <div key={o.id} className="glass-card-sm" style={{ padding: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontWeight: 600 }}>{o.station_name || 'Station'}</span>
                    <StatusBadge status={o.status} />
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    {o.quantity_litres}L {o.fuel_type} · ₹{o.total_amount} · {new Date(o.created_at).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
