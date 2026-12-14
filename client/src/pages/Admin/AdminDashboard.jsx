import React, { useState, useEffect, useCallback } from 'react';
import { 
  Shield, Users, Building2, Truck, ShoppingCart, 
  DollarSign, Fuel, CheckCircle, XCircle, RefreshCw, 
  MapPin, Eye, Search, Filter, AlertTriangle, Activity
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import api from '../../api/client';
import LiveMap from '../../components/Map/LiveMap';

export default function AdminDashboard() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'stations' | 'users' | 'orders'
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  // Stations state
  const [stations, setStations] = useState([]);
  const [stationLoading, setStationLoading] = useState(false);

  // Users state
  const [users, setUsers] = useState([]);
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [usersLoading, setUsersLoading] = useState(false);

  // Orders state
  const [orders, setOrders] = useState([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [ordersLoading, setOrdersLoading] = useState(false);

  // Live Map data
  const [liveMapData, setLiveMapData] = useState({ stations: [], activeOrders: [] });

  // Fetch summary stats
  const fetchStats = useCallback(async () => {
    try {
      const data = await api.getAdminStats();
      setStats(data);
    } catch (err) {
      addToast(err.message || 'Failed to fetch platform stats', 'error');
    }
  }, [addToast]);

  // Fetch live map data
  const fetchLiveMap = useCallback(async () => {
    try {
      const data = await api.getLiveMapData();
      setLiveMapData(data);
    } catch (err) {
      console.error('Failed to load live map data', err);
    }
  }, []);

  // Fetch stations list
  const fetchStations = useCallback(async () => {
    setStationLoading(true);
    try {
      const data = await api.getAdminStations();
      setStations(data.stations || []);
    } catch (err) {
      addToast(err.message || 'Failed to fetch stations', 'error');
    } finally {
      setStationLoading(false);
    }
  }, [addToast]);

  // Fetch users list
  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const data = await api.getAdminUsers(userRoleFilter);
      setUsers(data.users || []);
    } catch (err) {
      addToast(err.message || 'Failed to fetch users', 'error');
    } finally {
      setUsersLoading(false);
    }
  }, [userRoleFilter, addToast]);

  // Fetch orders list
  const fetchOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const data = await api.getAdminOrders(orderStatusFilter);
      setOrders(data.orders || []);
    } catch (err) {
      addToast(err.message || 'Failed to fetch orders', 'error');
    } finally {
      setOrdersLoading(false);
    }
  }, [orderStatusFilter, addToast]);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await Promise.all([fetchStats(), fetchLiveMap()]);
      setLoading(false);
    };
    init();
  }, [fetchStats, fetchLiveMap]);

  useEffect(() => {
    if (activeTab === 'stations') fetchStations();
    if (activeTab === 'users') fetchUsers();
    if (activeTab === 'orders') fetchOrders();
  }, [activeTab, fetchStations, fetchUsers, fetchOrders]);

  // Actions: Verify / Unverify Station
  const handleToggleStationVerify = async (stationId, currentStatus) => {
    try {
      await api.verifyStation(stationId);
      addToast(`Station ${currentStatus ? 'unverified' : 'verified successfully'}!`, 'success');
      fetchStations();
      fetchStats();
    } catch (err) {
      addToast(err.message || 'Failed to update station verification', 'error');
    }
  };

  // Actions: Toggle User Active Status
  const handleToggleUser = async (userId, currentStatus) => {
    try {
      await api.toggleUser(userId);
      addToast(`User ${currentStatus ? 'deactivated' : 'activated'}`, 'info');
      fetchUsers();
      fetchStats();
    } catch (err) {
      addToast(err.message || 'Failed to toggle user status', 'error');
    }
  };

  // Prepare map markers
  const mapMarkers = [
    ...(liveMapData.stations || []).map(s => ({
      id: `st-${s.id}`,
      lat: s.latitude,
      lng: s.longitude,
      type: 'station',
      title: `${s.name} (${s.brand || 'Pump'}) ${s.is_verified ? '✓' : '(Unverified)'}`
    })),
    ...(liveMapData.activeOrders || []).flatMap(o => {
      const m = [];
      if (o.customer_lat && o.customer_lng) {
        m.push({
          id: `cust-${o.order_id}`,
          lat: o.customer_lat,
          lng: o.customer_lng,
          type: 'customer',
          title: `Order #${o.order_id.slice(0, 6)} (Customer)`
        });
      }
      if (o.worker_lat && o.worker_lng) {
        m.push({
          id: `wrk-${o.order_id}`,
          lat: o.worker_lat,
          lng: o.worker_lng,
          type: 'worker',
          title: `${o.worker_name || 'Worker'} (Live Delivery)`
        });
      }
      return m;
    })
  ];

  return (
    <div style={{ padding: '24px 16px', maxWidth: 1280, margin: '0 auto' }}>
      {/* Header */}
      <div className="glass-card" style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{
              width: 52,
              height: 52,
              borderRadius: 'var(--radius-md)',
              background: 'linear-gradient(135deg, rgba(245,158,11,0.25), rgba(245,158,11,0.05))',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--amber-400)'
            }}>
              <Shield size={28} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h1 style={{ fontSize: '1.4rem', fontWeight: 800, letterSpacing: '-0.02em', margin: 0 }}>
                  ResQFuel Command Center
                </h1>
                <span className="badge badge-accepted">
                  Admin Superuser
                </span>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                System overview, dispatch telemetry, station verifications & audit logs
              </p>
            </div>
          </div>

          <button 
            className="btn btn-glass"
            onClick={() => { fetchStats(); fetchLiveMap(); }}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} /> Refresh Telemetry
          </button>
        </div>
      </div>

      {/* Stats Summary Grid */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
          <div className="glass-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)', fontSize: '0.82rem', marginBottom: 8 }}>
              <ShoppingCart size={16} color="var(--amber-400)" /> TOTAL ORDERS
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              {stats.totalOrders}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--amber-400)', marginTop: 4 }}>
              {stats.activeOrders} active right now
            </div>
          </div>

          <div className="glass-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)', fontSize: '0.82rem', marginBottom: 8 }}>
              <Fuel size={16} color="var(--amber-400)" /> FUEL DELIVERED
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--amber-400)' }}>
              {stats.totalLitres} L
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
              {stats.completedOrders} completed deliveries
            </div>
          </div>

          <div className="glass-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)', fontSize: '0.82rem', marginBottom: 8 }}>
              <DollarSign size={16} color="var(--amber-400)" /> GROSS GMV
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              ₹{stats.totalRevenue.toLocaleString()}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>
              Paid platform volume
            </div>
          </div>

          <div className="glass-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)', fontSize: '0.82rem', marginBottom: 8 }}>
              <Building2 size={16} color="var(--amber-400)" /> PETROL STATIONS
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              {stats.totalStations}
            </div>
            <div style={{ fontSize: '0.78rem', color: stats.pendingStations > 0 ? 'var(--amber-400)' : 'var(--text-muted)', marginTop: 4 }}>
              {stats.pendingStations} pending verification
            </div>
          </div>

          <div className="glass-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)', fontSize: '0.82rem', marginBottom: 8 }}>
              <Truck size={16} color="var(--amber-400)" /> DELIVERERS & USERS
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              {stats.totalUsers}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
              {stats.totalWorkers} active delivery fleet
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        <button 
          className={`btn ${activeTab === 'overview' ? 'btn-primary' : 'btn-glass'}`}
          onClick={() => setActiveTab('overview')}
        >
          <Activity size={16} /> Live Operational Map
        </button>
        <button 
          className={`btn ${activeTab === 'stations' ? 'btn-primary' : 'btn-glass'}`}
          onClick={() => setActiveTab('stations')}
        >
          <Building2 size={16} /> Stations ({stats?.totalStations || 0})
        </button>
        <button 
          className={`btn ${activeTab === 'orders' ? 'btn-primary' : 'btn-glass'}`}
          onClick={() => setActiveTab('orders')}
        >
          <ShoppingCart size={16} /> Platform Orders ({stats?.totalOrders || 0})
        </button>
        <button 
          className={`btn ${activeTab === 'users' ? 'btn-primary' : 'btn-glass'}`}
          onClick={() => setActiveTab('users')}
        >
          <Users size={16} /> Registered Users ({stats?.totalUsers || 0})
        </button>
      </div>

      {/* TAB 1: OVERVIEW & LIVE MAP */}
      {activeTab === 'overview' && (
        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
                Real-Time Network Telemetry
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Showing all registered petrol station pumps and in-flight emergency deliveries
              </p>
            </div>
            <div style={{ display: 'flex', gap: 16, fontSize: '0.8rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--amber-500)' }} /> Petrol Station
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#3b82f6' }} /> Customer
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#10b981' }} /> Worker
              </span>
            </div>
          </div>

          <div style={{ height: 500, borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
            <LiveMap
              center={[12.9716, 77.5946]}
              zoom={11}
              markers={mapMarkers}
            />
          </div>
        </div>
      )}

      {/* TAB 2: PETROL STATIONS */}
      {activeTab === 'stations' && (
        <div className="glass-card" style={{ padding: 24 }}>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: 16 }}>
            Registered Fuel Stations Management
          </h2>

          {stationLoading ? (
            <div style={{ textAlign: 'center', padding: 40 }}><RefreshCw className="spin" size={24} /></div>
          ) : stations.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No petrol stations registered yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '12px 8px' }}>Station Name</th>
                    <th style={{ padding: '12px 8px' }}>Brand</th>
                    <th style={{ padding: '12px 8px' }}>Location / Coordinates</th>
                    <th style={{ padding: '12px 8px' }}>Petrol Price</th>
                    <th style={{ padding: '12px 8px' }}>Owner</th>
                    <th style={{ padding: '12px 8px' }}>Status</th>
                    <th style={{ padding: '12px 8px' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {stations.map(st => (
                    <tr key={st.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '12px 8px', fontWeight: 700 }}>
                        {st.name}
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          ID: {st.id}
                        </div>
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <span className="badge badge-accepted">{st.brand || 'Standard'}</span>
                      </td>
                      <td style={{ padding: '12px 8px', maxWidth: 220, color: 'var(--text-secondary)' }}>
                        <div>{st.address || 'Address registered'}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          📍 {st.latitude?.toFixed(4)}, {st.longitude?.toFixed(4)}
                        </div>
                      </td>
                      <td style={{ padding: '12px 8px', fontWeight: 700, color: 'var(--amber-400)' }}>
                        ₹{st.petrol_price}/L
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <div>{st.owner_name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{st.owner_phone}</div>
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <span className={`badge ${st.is_verified ? 'badge-delivered' : 'badge-pending'}`}>
                          {st.is_verified ? 'Verified' : 'Pending'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <button
                          className={`btn ${st.is_verified ? 'btn-danger' : 'btn-success'}`}
                          style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                          onClick={() => handleToggleStationVerify(st.id, st.is_verified)}
                        >
                          {st.is_verified ? 'Unverify' : 'Verify Station'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PLATFORM ORDERS */}
      {activeTab === 'orders' && (
        <div className="glass-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
              All Platform Orders
            </h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {['', 'pending', 'accepted', 'on_the_way', 'delivered', 'rejected', 'cancelled'].map(st => (
                <button
                  key={st}
                  className={`btn ${orderStatusFilter === st ? 'btn-primary' : 'btn-glass'}`}
                  style={{ padding: '4px 10px', fontSize: '0.75rem', textTransform: 'capitalize' }}
                  onClick={() => setOrderStatusFilter(st)}
                >
                  {st || 'All'}
                </button>
              ))}
            </div>
          </div>

          {ordersLoading ? (
            <div style={{ textAlign: 'center', padding: 40 }}><RefreshCw className="spin" size={24} /></div>
          ) : orders.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No orders match the selected filter.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '12px 8px' }}>Order ID</th>
                    <th style={{ padding: '12px 8px' }}>Customer</th>
                    <th style={{ padding: '12px 8px' }}>Station</th>
                    <th style={{ padding: '12px 8px' }}>Delivery Worker</th>
                    <th style={{ padding: '12px 8px' }}>Fuel Details</th>
                    <th style={{ padding: '12px 8px' }}>Amount</th>
                    <th style={{ padding: '12px 8px' }}>Status</th>
                    <th style={{ padding: '12px 8px' }}>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(o => (
                    <tr key={o.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '12px 8px', fontFamily: 'monospace', fontWeight: 700 }}>
                        #{o.id.slice(0, 8)}
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <div>{o.customer_name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{o.customer_phone}</div>
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <div>{o.station_name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{o.station_brand}</div>
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        {o.worker_name ? (
                          <span>🛵 {o.worker_name}</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>Unassigned</span>
                        )}
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <strong>{o.quantity_litres}L</strong> {o.fuel_type}
                      </td>
                      <td style={{ padding: '12px 8px', fontWeight: 700, color: 'var(--amber-400)' }}>
                        ₹{o.total_amount}
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <span className={`badge ${
                          o.status === 'delivered' ? 'badge-delivered' :
                          o.status === 'on_the_way' ? 'badge-on-way' :
                          o.status === 'pending' ? 'badge-pending' :
                          o.status === 'accepted' ? 'badge-accepted' : 'badge-rejected'
                        }`}>
                          {o.status?.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td style={{ padding: '12px 8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {new Date(o.created_at).toLocaleDateString()} {new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: REGISTERED USERS */}
      {activeTab === 'users' && (
        <div className="glass-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
              User Accounts & Access Control
            </h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {['', 'customer', 'station', 'worker', 'admin'].map(r => (
                <button
                  key={r}
                  className={`btn ${userRoleFilter === r ? 'btn-primary' : 'btn-glass'}`}
                  style={{ padding: '4px 10px', fontSize: '0.75rem', textTransform: 'capitalize' }}
                  onClick={() => setUserRoleFilter(r)}
                >
                  {r || 'All Roles'}
                </button>
              ))}
            </div>
          </div>

          {usersLoading ? (
            <div style={{ textAlign: 'center', padding: 40 }}><RefreshCw className="spin" size={24} /></div>
          ) : users.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No users found for this role filter.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '12px 8px' }}>User Name</th>
                    <th style={{ padding: '12px 8px' }}>Email</th>
                    <th style={{ padding: '12px 8px' }}>Phone</th>
                    <th style={{ padding: '12px 8px' }}>Role</th>
                    <th style={{ padding: '12px 8px' }}>Status</th>
                    <th style={{ padding: '12px 8px' }}>Joined</th>
                    <th style={{ padding: '12px 8px' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '12px 8px', fontWeight: 700 }}>
                        {u.name}
                      </td>
                      <td style={{ padding: '12px 8px', color: 'var(--text-secondary)' }}>
                        {u.email}
                      </td>
                      <td style={{ padding: '12px 8px', color: 'var(--text-secondary)' }}>
                        {u.phone || '—'}
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <span className="badge badge-accepted" style={{ textTransform: 'uppercase' }}>
                          {u.role}
                        </span>
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        <span className={`badge ${u.is_active ? 'badge-delivered' : 'badge-danger'}`}>
                          {u.is_active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 8px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td style={{ padding: '12px 8px' }}>
                        {u.role !== 'admin' && (
                          <button
                            className={`btn ${u.is_active ? 'btn-danger' : 'btn-success'}`}
                            style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                            onClick={() => handleToggleUser(u.id, u.is_active)}
                          >
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
