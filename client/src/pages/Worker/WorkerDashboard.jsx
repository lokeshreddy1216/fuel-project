import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Navigation, CheckCircle, AlertCircle, Phone, MapPin, 
  Fuel, ShieldCheck, Clock, Award, Compass, Radio, 
  Truck, CheckCircle2, ChevronRight, AlertTriangle, RefreshCw,
  ExternalLink, Play, Square, Crosshair
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import api from '../../api/client';
import LiveMap from '../../components/Map/LiveMap';

// Client-side Haversine calculation for live distance HUD
function calcDistanceKm(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function WorkerDashboard() {
  const { user, worker, refreshWorker } = useAuth();
  const { socket, emitWorkerLocation, joinDelivery, leaveDelivery } = useSocket();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState('active'); // 'active' | 'history'
  const [orders, setOrders] = useState([]);
  const [activeOrder, setActiveOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusUpdating, setStatusUpdating] = useState(false);

  // OTP input for delivery confirmation
  const [otp, setOtp] = useState(['', '', '', '']);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpError, setOtpError] = useState('');

  // GPS state
  const [gpsActive, setGpsActive] = useState(false);
  const [currentCoords, setCurrentCoords] = useState(null);
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [currentHeading, setCurrentHeading] = useState(0);
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const watchIdRef = useRef(null);

  // Simulated GPS movement for testing
  const [isSimulating, setIsSimulating] = useState(false);
  const simIntervalRef = useRef(null);

  // Fetch worker orders
  const fetchOrders = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getWorkerOrders();
      const list = data.orders || [];
      setOrders(list);

      // Find if there is an in-flight order
      const ongoing = list.find(o => ['assigned', 'on_the_way', 'arrived'].includes(o.status));
      setActiveOrder(ongoing || null);

      // If ongoing exists and no GPS yet, default to station or mid-point
      if (ongoing && !currentCoords) {
        if (worker?.station_lat && worker?.station_lng) {
          setCurrentCoords({
            lat: parseFloat(worker.station_lat),
            lng: parseFloat(worker.station_lng),
          });
        } else if (ongoing.customer_lat && ongoing.customer_lng) {
          setCurrentCoords({
            lat: parseFloat(ongoing.customer_lat) - 0.005,
            lng: parseFloat(ongoing.customer_lng) - 0.005,
          });
        }
      }
    } catch (err) {
      addToast(err.message || 'Failed to fetch assignments', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast, currentCoords, worker?.station_lat, worker?.station_lng]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Handle Socket Events
  useEffect(() => {
    if (!socket) return;

    const handleOrderAssigned = (data) => {
      const order = data?.order || data;
      addToast(`🚨 New Delivery Assigned: ${order.quantity_litres || ''}L ${order.fuel_type || 'Fuel'}!`, 'info');
      fetchOrders();
    };

    const handleStatusUpdate = (updatedOrder) => {
      setOrders(prev => prev.map(o => o.id === updatedOrder.id ? { ...o, ...updatedOrder } : o));
      if (activeOrder && activeOrder.id === updatedOrder.id) {
        if (['delivered', 'cancelled', 'rejected'].includes(updatedOrder.status)) {
          setActiveOrder(null);
          leaveDelivery(updatedOrder.id);
          setIsSimulating(false);
        } else {
          setActiveOrder(prev => ({ ...prev, ...updatedOrder }));
        }
      }
    };

    socket.on('order_assigned', handleOrderAssigned);
    socket.on('order_status_update', handleStatusUpdate);
    socket.on('order_status_updated', handleStatusUpdate);

    return () => {
      socket.off('order_assigned', handleOrderAssigned);
      socket.off('order_status_update', handleStatusUpdate);
      socket.off('order_status_updated', handleStatusUpdate);
    };
  }, [socket, activeOrder, fetchOrders, addToast, leaveDelivery]);

  // Join delivery room when activeOrder is present
  useEffect(() => {
    if (activeOrder?.id) {
      joinDelivery(activeOrder.id);
    }
  }, [activeOrder?.id, joinDelivery]);

  // Real Hardware GPS Tracking Loop
  useEffect(() => {
    if (!navigator.geolocation) {
      addToast('Geolocation not supported by this browser', 'warning');
      return;
    }

    const isOnline = worker?.status === 'available' || worker?.status === 'on_delivery';

    if (isOnline && !isSimulating) {
      setGpsActive(true);
      watchIdRef.current = navigator.geolocation.watchPosition(
        async (pos) => {
          const { latitude, longitude, heading, speed, accuracy } = pos.coords;
          setCurrentCoords({ lat: latitude, lng: longitude });
          setGpsAccuracy(Math.round(accuracy));
          setCurrentHeading(heading || 0);
          setCurrentSpeed(speed ? speed * 3.6 : 0); // convert m/s to km/h

          // Broadcast to server + socket with BOTH lat/lng and latitude/longitude
          if (worker?.id) {
            emitWorkerLocation({
              workerId: worker.id,
              lat: latitude,
              lng: longitude,
              latitude,
              longitude,
              heading: heading || 0,
              speed: speed || 0,
              accuracy: accuracy || 0,
              orderId: activeOrder?.id || null,
            });

            // Persist location ping throttled
            try {
              await api.broadcastLocation({
                latitude,
                longitude,
                heading: heading || 0,
                speed: speed || 0,
                accuracy: accuracy || 0,
                orderId: activeOrder?.id || null,
              });
            } catch (e) {
              // Ignore ping network hiccup
            }
          }
        },
        (err) => {
          console.warn('Geolocation watch error:', err.message);
          // If real GPS error (e.g. blocked permission), keep station fallback
          if (!currentCoords && worker?.station_lat) {
            setCurrentCoords({ lat: parseFloat(worker.station_lat), lng: parseFloat(worker.station_lng) });
          }
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
      );
    } else {
      if (watchIdRef.current) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (!isSimulating) setGpsActive(false);
    }

    return () => {
      if (watchIdRef.current) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [worker?.status, worker?.id, worker?.station_lat, worker?.station_lng, activeOrder?.id, isSimulating, emitWorkerLocation, addToast]);

  // Simulation loop for demo/testing movement
  const startSimulation = () => {
    if (!activeOrder?.customer_lat || !activeOrder?.customer_lng) {
      addToast('No active customer location to simulate towards', 'warning');
      return;
    }

    setIsSimulating(true);
    setGpsActive(true);

    const targetLat = parseFloat(activeOrder.customer_lat);
    const targetLng = parseFloat(activeOrder.customer_lng);

    let currLat = currentCoords ? currentCoords.lat : (worker?.station_lat || targetLat - 0.015);
    let currLng = currentCoords ? currentCoords.lng : (worker?.station_lng || targetLng - 0.015);

    clearInterval(simIntervalRef.current);
    simIntervalRef.current = setInterval(() => {
      // Step 5% closer each tick
      const dLat = (targetLat - currLat) * 0.08;
      const dLng = (targetLng - currLng) * 0.08;

      currLat += dLat;
      currLng += dLng;

      // Calculate heading angle
      const angle = (Math.atan2(dLng, dLat) * 180) / Math.PI;
      const heading = (angle + 360) % 360;

      setCurrentCoords({ lat: currLat, lng: currLng });
      setCurrentHeading(heading);
      setCurrentSpeed(32); // 32 km/h
      setGpsAccuracy(4);

      if (worker?.id) {
        emitWorkerLocation({
          workerId: worker.id,
          lat: currLat,
          lng: currLng,
          latitude: currLat,
          longitude: currLng,
          heading,
          speed: 32,
          orderId: activeOrder.id,
        });

        api.broadcastLocation({
          latitude: currLat,
          longitude: currLng,
          heading,
          speed: 32,
          accuracy: 4,
          orderId: activeOrder.id,
        }).catch(() => {});
      }

      // If very close to customer, stop simulation
      if (Math.abs(currLat - targetLat) < 0.0002 && Math.abs(currLng - targetLng) < 0.0002) {
        clearInterval(simIntervalRef.current);
        setIsSimulating(false);
        addToast('🛵 You have arrived at the customer destination!', 'info');
      }
    }, 1500);
  };

  const stopSimulation = () => {
    clearInterval(simIntervalRef.current);
    setIsSimulating(false);
  };

  // Toggle online / offline status
  const handleToggleStatus = async () => {
    if (!worker) return;
    if (worker.status === 'on_delivery') {
      addToast('Cannot go offline while on active delivery', 'warning');
      return;
    }
    const newStatus = worker.status === 'available' ? 'offline' : 'available';
    setStatusUpdating(true);
    try {
      await api.updateWorkerStatus(newStatus);
      await refreshWorker();
      addToast(`Status updated to ${newStatus === 'available' ? 'Online' : 'Offline'}`, 'success');
    } catch (err) {
      addToast(err.message || 'Failed to update status', 'error');
    } finally {
      setStatusUpdating(false);
    }
  };

  // Step to Next Status
  const handleNextStatus = async (nextStatus) => {
    if (!activeOrder) return;
    try {
      await api.updateOrderStatus(activeOrder.id, nextStatus);
      addToast(`Delivery status: ${nextStatus.replace(/_/g, ' ')}`, 'success');
      fetchOrders();
    } catch (err) {
      addToast(err.message || 'Status update failed', 'error');
    }
  };

  // Handle OTP verification
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const fullOtp = otp.join('');
    if (fullOtp.length !== 4) {
      setOtpError('Please enter all 4 digits of the OTP provided by the customer.');
      return;
    }
    setOtpError('');
    setVerifyingOtp(true);
    try {
      await api.updateOrderStatus(activeOrder.id, 'delivered', fullOtp);
      addToast('🎉 Delivery verified and completed successfully!', 'success');
      stopSimulation();
      setActiveOrder(null);
      setOtp(['', '', '', '']);
      fetchOrders();
      await refreshWorker();
    } catch (err) {
      setOtpError(err.message || 'Invalid OTP code. Ask customer for correct 4-digit PIN.');
      addToast(err.message || 'OTP verification failed', 'error');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleOtpChange = (index, val) => {
    if (isNaN(val)) return;
    const newOtp = [...otp];
    newOtp[index] = val.slice(-1);
    setOtp(newOtp);
    if (val && index < 3) {
      const nextInput = document.getElementById(`worker-otp-${index + 1}`);
      if (nextInput) nextInput.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      const prevInput = document.getElementById(`worker-otp-${index - 1}`);
      if (prevInput) prevInput.focus();
    }
  };

  // Live distance calculation to customer
  const liveDistKm = (currentCoords && activeOrder?.customer_lat) 
    ? calcDistanceKm(currentCoords.lat, currentCoords.lng, parseFloat(activeOrder.customer_lat), parseFloat(activeOrder.customer_lng))
    : (activeOrder?.distance_km || 0);

  const liveEtaMins = Math.max(1, Math.round(liveDistKm * 3.5)); // ~17 km/h city avg

  // Prepare map markers
  const mapMarkers = [];

  // Customer SOS Location
  if (activeOrder?.customer_lat && activeOrder?.customer_lng) {
    const custLat = parseFloat(activeOrder.customer_lat);
    const custLng = parseFloat(activeOrder.customer_lng);
    mapMarkers.push({
      id: 'customer-loc',
      lat: custLat,
      lng: custLng,
      type: 'customer',
      label: 'CUSTOMER SOS',
      title: `🧍 ${activeOrder.customer_name} (Destination)`,
      subtitle: `📍 ${activeOrder.delivery_address || 'Stranded on road'}`,
      popupContent: `
        <div style="font-size:0.85rem;margin-top:4px;">
          <div>⛽ <strong>${activeOrder.quantity_litres}L ${activeOrder.fuel_type}</strong></div>
          <div>📞 <a href="tel:${activeOrder.customer_phone}" style="color:#f59e0b;font-weight:700;">${activeOrder.customer_phone}</a></div>
          <div>💰 Total: ₹${activeOrder.total_amount}</div>
        </div>
      `,
    });
  }

  // Worker live location
  if (currentCoords) {
    mapMarkers.push({
      id: 'worker-loc',
      lat: currentCoords.lat,
      lng: currentCoords.lng,
      type: 'worker',
      heading: currentHeading,
      speed: currentSpeed,
      title: '🛵 You (Live Delivery Fleet)',
      subtitle: gpsActive ? 'Broadcasting live GPS' : 'Standby coordinates',
    });
  }

  // Station Pump location
  if (worker?.station_lat && worker?.station_lng) {
    mapMarkers.push({
      id: 'station-loc',
      lat: parseFloat(worker.station_lat),
      lng: parseFloat(worker.station_lng),
      type: 'station',
      label: 'STATION PUMP',
      title: `⛽ ${worker.station_name || 'Station Pump'}`,
      subtitle: 'Dispatch Hub',
    });
  }

  // Route Polyline connecting worker to customer
  const routePolylines = [];
  if (currentCoords && activeOrder?.customer_lat && activeOrder?.customer_lng) {
    routePolylines.push({
      positions: [
        [currentCoords.lat, currentCoords.lng],
        [parseFloat(activeOrder.customer_lat), parseFloat(activeOrder.customer_lng)],
      ],
      color: '#f59e0b',
      weight: 5,
      dashArray: '8, 8',
    });
  }

  // Map center
  const mapCenter = currentCoords 
    ? [currentCoords.lat, currentCoords.lng]
    : activeOrder?.customer_lat 
      ? [parseFloat(activeOrder.customer_lat), parseFloat(activeOrder.customer_lng)]
      : [parseFloat(worker?.station_lat || 12.9716), parseFloat(worker?.station_lng || 77.5946)];

  const historyOrders = orders.filter(o => ['delivered', 'cancelled'].includes(o.status));

  // External Google Maps navigation URL
  const googleMapsNavUrl = activeOrder?.customer_lat 
    ? `https://www.google.com/maps/dir/?api=1&destination=${activeOrder.customer_lat},${activeOrder.customer_lng}&travelmode=driving`
    : null;

  return (
    <div style={{ padding: '24px 16px', maxWidth: 1240, margin: '0 auto' }}>
      {/* Top Banner / Worker Identity */}
      <div className="glass-card" style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, rgba(245,158,11,0.3), rgba(245,158,11,0.05))',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--amber-400)'
            }}>
              <Truck size={28} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h1 style={{ fontSize: '1.4rem', fontWeight: 800, letterSpacing: '-0.02em', margin: 0 }}>
                  {user?.name}
                </h1>
                <span className={`badge ${
                  worker?.status === 'available' ? 'badge-accepted' :
                  worker?.status === 'on_delivery' ? 'badge-on-way' : 'badge-pending'
                }`}>
                  {worker?.status === 'available' ? '🟢 Online & Ready' :
                   worker?.status === 'on_delivery' ? '⚡ On Active Delivery' : '⚪ Offline'}
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                <span>⛽ Station: <strong>{worker?.station_name || 'Assigned Pump'}</strong></span>
                <span>🛵 Vehicle: <strong>{worker?.vehicle_type} ({worker?.vehicle_number || worker?.vehicle_plate || 'Bike'})</strong></span>
                <span>⭐ Rating: <strong>{worker?.rating?.toFixed(1) || '5.0'}</strong></span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* GPS Signal Status */}
            <div style={{
              padding: '8px 14px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--glass-2)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.82rem'
            }}>
              <Radio size={16} color={gpsActive ? 'var(--amber-400)' : 'var(--text-muted)'} className={gpsActive ? 'pulse-anim' : ''} />
              <span style={{ color: gpsActive ? 'var(--amber-300)' : 'var(--text-muted)', fontWeight: 600 }}>
                {gpsActive ? `GPS Broadcasting (±${gpsAccuracy || 5}m)` : 'GPS Standby'}
              </span>
            </div>

            {/* Toggle Online / Offline */}
            <button
              className={`btn ${worker?.status === 'available' ? 'btn-danger' : 'btn-primary'}`}
              onClick={handleToggleStatus}
              disabled={statusUpdating || worker?.status === 'on_delivery'}
              style={{ minWidth: 130 }}
            >
              {statusUpdating ? <RefreshCw className="spin" size={16} /> : null}
              {worker?.status === 'available' ? 'Go Offline' : 'Go Online'}
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        <button 
          className={`btn ${activeTab === 'active' ? 'btn-primary' : 'btn-glass'}`}
          onClick={() => setActiveTab('active')}
        >
          <Navigation size={16} /> Active Job {activeOrder ? '(1)' : '(0)'}
        </button>
        <button 
          className={`btn ${activeTab === 'history' ? 'btn-primary' : 'btn-glass'}`}
          onClick={() => setActiveTab('history')}
        >
          <Clock size={16} /> Completed Jobs ({historyOrders.length})
        </button>
      </div>

      {activeTab === 'active' && (
        <>
          {activeOrder ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 20 }}>
              {/* Active Delivery Control Panel */}
              <div className="glass-card" style={{ padding: 24, border: '1px solid var(--amber-500)', boxShadow: '0 0 24px rgba(245,158,11,0.18)' }}>
                {/* Header Info */}
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                  <div>
                    <span className="badge badge-accepted" style={{ marginBottom: 6 }}>
                      SOS ORDER #{activeOrder.id.slice(0, 8).toUpperCase()}
                    </span>
                    <h2 style={{ fontSize: '1.4rem', fontWeight: 800, margin: '4px 0' }}>
                      Emergency Refuel Job
                    </h2>
                    <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', margin: 0 }}>
                      Assigned by {worker?.station_name || 'Petrol Station'}
                    </p>
                  </div>
                  
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--amber-400)' }}>
                      ₹{activeOrder.total_amount}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Payment: <strong>{activeOrder.payment_method?.toUpperCase()}</strong> · {activeOrder.payment_status}
                    </div>
                  </div>
                </div>

                {/* Progress Stepper */}
                <div className="stepper" style={{ marginBottom: 24 }}>
                  <div className={`step ${['assigned', 'on_the_way', 'arrived', 'delivered'].includes(activeOrder.status) ? 'step-completed' : ''}`}>
                    <div className="step-circle">1</div>
                    <div className="step-label">Assigned</div>
                  </div>
                  <div className={`step ${['on_the_way', 'arrived', 'delivered'].includes(activeOrder.status) ? 'step-completed' : activeOrder.status === 'assigned' ? 'step-active' : ''}`}>
                    <div className="step-circle">2</div>
                    <div className="step-label">On Way</div>
                  </div>
                  <div className={`step ${['arrived', 'delivered'].includes(activeOrder.status) ? 'step-completed' : activeOrder.status === 'on_the_way' ? 'step-active' : ''}`}>
                    <div className="step-circle">3</div>
                    <div className="step-label">Arrived</div>
                  </div>
                  <div className={`step ${activeOrder.status === 'delivered' ? 'step-completed' : activeOrder.status === 'arrived' ? 'step-active' : ''}`}>
                    <div className="step-circle">4</div>
                    <div className="step-label">Delivered</div>
                  </div>
                </div>

                {/* LIVE MAP WITH HUD OVERLAY */}
                <div style={{ marginBottom: 24 }}>
                  {/* Map Header HUD */}
                  <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    background: 'var(--glass-2)',
                    padding: '12px 18px',
                    borderRadius: 'var(--radius-md) var(--radius-md) 0 0',
                    border: '1px solid var(--border-subtle)',
                    borderBottom: 'none'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        <Compass size={18} color="var(--amber-400)" />
                        <span>Live GPS Navigation</span>
                      </div>
                      <div style={{ display: 'flex', gap: 16, fontSize: '0.85rem' }}>
                        <span>📏 Distance: <strong style={{ color: 'var(--amber-400)' }}>{liveDistKm.toFixed(2)} km</strong></span>
                        <span>⏱ Est. Arrival: <strong style={{ color: 'var(--amber-400)' }}>~{liveEtaMins} mins</strong></span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {/* Movement Simulator Button */}
                      {!isSimulating ? (
                        <button
                          type="button"
                          className="btn btn-glass btn-sm"
                          onClick={startSimulation}
                          title="Simulate rider movement along the road to customer for testing"
                          style={{ fontSize: '0.78rem', color: 'var(--amber-300)', borderColor: 'rgba(245,158,11,0.3)' }}
                        >
                          <Play size={14} /> Simulate Ride
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={stopSimulation}
                          style={{ fontSize: '0.78rem' }}
                        >
                          <Square size={14} /> Stop Simulation
                        </button>
                      )}

                      {/* Open Turn-by-Turn in Google Maps */}
                      {googleMapsNavUrl && (
                        <a
                          href={googleMapsNavUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-glass btn-sm"
                          style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 5, color: '#38bdf8' }}
                        >
                          <ExternalLink size={14} /> Google Maps
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Interactive Map Box */}
                  <div style={{
                    height: 440,
                    borderRadius: '0 0 var(--radius-md) var(--radius-md)',
                    overflow: 'hidden',
                    border: '1px solid var(--border-subtle)',
                    position: 'relative'
                  }}>
                    <LiveMap 
                      center={mapCenter} 
                      zoom={15} 
                      markers={mapMarkers}
                      polylines={routePolylines}
                      autoFit={true}
                    />

                    {/* Floating Customer Location Banner on Map */}
                    <div style={{
                      position: 'absolute',
                      bottom: 16,
                      left: 16,
                      right: 16,
                      zIndex: 1000,
                      background: 'rgba(10, 14, 24, 0.92)',
                      backdropFilter: 'blur(12px)',
                      padding: '12px 16px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid rgba(245,158,11,0.4)',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.6)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12
                    }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                          <span style={{ fontSize: '0.75rem', fontWeight: 800, padding: '2px 6px', borderRadius: 4, background: '#ef4444', color: '#fff' }}>
                            STRANDED CUSTOMER
                          </span>
                          <strong style={{ fontSize: '0.95rem' }}>{activeOrder.customer_name}</strong>
                          <a href={`tel:${activeOrder.customer_phone}`} style={{ color: 'var(--amber-400)', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 4, marginLeft: 8 }}>
                            <Phone size={13} /> {activeOrder.customer_phone}
                          </a>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          📍 {activeOrder.delivery_address || `GPS: ${parseFloat(activeOrder.customer_lat).toFixed(5)}, ${parseFloat(activeOrder.customer_lng).toFixed(5)}`}
                          {activeOrder.delivery_notes ? ` · Note: "${activeOrder.delivery_notes}"` : ''}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--amber-300)' }}>
                          {activeOrder.quantity_litres}L {activeOrder.fuel_type.toUpperCase()}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          Container Handover Required
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Worker Step Progression Action Buttons */}
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 20 }}>
                  {activeOrder.status === 'assigned' && (
                    <button
                      className="btn btn-primary"
                      style={{ width: '100%', padding: '16px 20px', fontSize: '1.05rem', fontWeight: 700 }}
                      onClick={() => handleNextStatus('on_the_way')}
                    >
                      <Navigation size={20} /> Start Journey (Mark "On the Way")
                    </button>
                  )}

                  {activeOrder.status === 'on_the_way' && (
                    <button
                      className="btn btn-primary"
                      style={{
                        width: '100%',
                        padding: '16px 20px',
                        fontSize: '1.05rem',
                        fontWeight: 700,
                        background: 'linear-gradient(135deg, #f59e0b, #d97706)'
                      }}
                      onClick={() => handleNextStatus('arrived')}
                    >
                      <MapPin size={20} /> I Have Arrived at Customer Location
                    </button>
                  )}

                  {activeOrder.status === 'arrived' && (
                    <div style={{ background: 'var(--glass-2)', padding: 24, borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                        <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(245,158,11,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--amber-400)' }}>
                          <ShieldCheck size={32} />
                        </div>
                      </div>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 8px' }}>
                        Customer Handover & OTP Verification
                      </h3>
                      <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: 460, margin: '0 auto 20px' }}>
                        Ask <strong>{activeOrder.customer_name}</strong> for their <strong>4-digit secure OTP</strong> shown on their phone screen. Enter it below to verify and complete handover.
                      </p>

                      <form onSubmit={handleVerifyOtp}>
                        <div className="otp-box" style={{ justifyContent: 'center', marginBottom: 16 }}>
                          {otp.map((digit, idx) => (
                            <input
                              key={idx}
                              id={`worker-otp-${idx}`}
                              type="text"
                              maxLength={1}
                              className="otp-digit"
                              value={digit}
                              onChange={(e) => handleOtpChange(idx, e.target.value)}
                              onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                              autoFocus={idx === 0}
                            />
                          ))}
                        </div>

                        {otpError && (
                          <div style={{ color: 'var(--danger)', fontSize: '0.85rem', marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                            <AlertCircle size={14} /> {otpError}
                          </div>
                        )}

                        <button
                          type="submit"
                          className="btn btn-success"
                          style={{ minWidth: 280, padding: '14px 28px', fontSize: '1rem', fontWeight: 700 }}
                          disabled={verifyingOtp}
                        >
                          {verifyingOtp ? <RefreshCw className="spin" size={18} /> : <CheckCircle size={18} />}
                          Verify OTP & Complete Delivery
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Idle Screen when No Active Order */
            <div className="glass-card" style={{ padding: 48, textAlign: 'center' }}>
              <div style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                background: 'var(--glass-2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
                color: 'var(--amber-400)'
              }}>
                <Radio size={32} className="pulse-anim" />
              </div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: 8 }}>
                {worker?.status === 'available' ? 'Waiting for New Emergency Assignments' : 'You Are Currently Offline'}
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: 460, margin: '0 auto 20px' }}>
                {worker?.status === 'available' 
                  ? 'Keep this tab open. When your station assigns an emergency fuel delivery request, it will appear here instantly with live GPS navigation, customer location pin, and route guidance.'
                  : 'Toggle your status to Online above so your station can dispatch emergency requests to you.'}
              </p>
              {worker?.status !== 'available' && (
                <button className="btn btn-primary" onClick={handleToggleStatus} disabled={statusUpdating}>
                  Go Online Now
                </button>
              )}
            </div>
          )}
        </>
      )}

      {activeTab === 'history' && (
        <div className="glass-card" style={{ padding: 24 }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: 16 }}>
            Completed Deliveries
          </h2>
          {historyOrders.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              No completed deliveries recorded yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {historyOrders.map((ord) => (
                <div 
                  key={ord.id}
                  style={{
                    padding: 16,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--glass-1)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                      <span style={{ fontWeight: 700 }}>{ord.customer_name}</span>
                      <span className="badge badge-delivered">Delivered</span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {new Date(ord.created_at).toLocaleDateString()} {new Date(ord.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 16, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      <span>⛽ {ord.quantity_litres}L {ord.fuel_type}</span>
                      <span>📏 {ord.distance_km?.toFixed(1) || '0'} km</span>
                      <span>📍 {ord.delivery_address || 'Roadside Delivery'}</span>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700, color: 'var(--amber-400)', fontSize: '1.1rem' }}>
                      ₹{ord.total_amount}
                    </div>
                    {ord.rating && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--amber-300)' }}>
                        ⭐ {ord.rating} / 5
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
