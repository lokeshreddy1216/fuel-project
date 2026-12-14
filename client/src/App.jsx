import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Fuel, LogOut, Radio, User, Shield, Building2, Truck } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { useSocket } from './context/SocketContext';
import AuthPage from './pages/Auth/AuthPage';
import CustomerDashboard from './pages/Customer/CustomerDashboard';
import StationDashboard from './pages/Station/StationDashboard';
import WorkerDashboard from './pages/Worker/WorkerDashboard';
import AdminDashboard from './pages/Admin/AdminDashboard';

function Navbar() {
  const { user, station, worker, logout } = useAuth();
  const { isConnected } = useSocket();

  if (!user) return null;

  const roleIcons = {
    customer: <User size={14} />,
    station: <Building2 size={14} />,
    worker: <Truck size={14} />,
    admin: <Shield size={14} />
  };

  const roleLabels = {
    customer: 'Customer',
    station: 'Station Pump',
    worker: 'Delivery Fleet',
    admin: 'Administrator'
  };

  return (
    <header style={{
      position: 'sticky',
      top: 0,
      zIndex: 900,
      background: 'rgba(10, 10, 12, 0.85)',
      backdropFilter: 'blur(16px)',
      borderBottom: '1px solid var(--border-subtle)',
      padding: '0 24px',
      height: 64,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between'
    }}>
      {/* Brand */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{
          width: 38,
          height: 38,
          borderRadius: 10,
          background: 'linear-gradient(135deg, rgba(245,158,11,0.25), rgba(245,158,11,0.05))',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--amber-400)'
        }}>
          <Fuel size={22} />
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '1.2rem', fontWeight: 900, letterSpacing: '-0.03em', color: 'var(--text-primary)' }}>
              ResQ<span style={{ color: 'var(--amber-400)' }}>Fuel</span>
            </span>
            <span style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: 4,
              background: 'rgba(245,158,11,0.15)',
              color: 'var(--amber-400)',
              letterSpacing: '0.05em',
              textTransform: 'uppercase'
            }}>
              24/7 SOS
            </span>
          </div>
        </div>
      </div>

      {/* Right User info & Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        {/* Socket live status */}
        <div 
          title={isConnected ? 'Live WebSocket Connected' : 'Connecting to Realtime Dispatch...'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '0.78rem',
            padding: '4px 10px',
            borderRadius: 20,
            background: 'var(--glass-2)',
            border: '1px solid var(--border-subtle)',
            color: isConnected ? 'var(--amber-400)' : 'var(--text-muted)'
          }}
        >
          <span style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            backgroundColor: isConnected ? '#10b981' : '#ef4444',
            boxShadow: isConnected ? '0 0 8px #10b981' : 'none'
          }} />
          <span style={{ display: 'none', sm: 'inline' }}>
            {isConnected ? 'Realtime' : 'Offline'}
          </span>
        </div>

        {/* User profile capsule */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          background: 'var(--glass-1)',
          border: '1px solid var(--border-subtle)',
          padding: '4px 12px 4px 6px',
          borderRadius: 30
        }}>
          <div style={{
            width: 30,
            height: 30,
            borderRadius: '50%',
            background: 'rgba(245,158,11,0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--amber-400)'
          }}>
            {roleIcons[user.role] || <User size={14} />}
          </div>
          <div style={{ lineHeight: 1.2 }}>
            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {user.name}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              {station?.name || (worker ? `Fleet · ${worker.vehicle_number || 'Bike'}` : roleLabels[user.role])}
            </div>
          </div>
        </div>

        {/* Logout */}
        <button
          onClick={logout}
          title="Sign out of account"
          className="btn btn-glass"
          style={{ padding: '8px 12px', borderRadius: 'var(--radius-sm)' }}
        >
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );
}

function RoleRouter() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16 }}>
        <div className="spin" style={{ width: 36, height: 36, border: '3px solid rgba(245,158,11,0.2)', borderTopColor: 'var(--amber-400)', borderRadius: '50%' }} />
        <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Initializing ResQFuel Engine...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  switch (user.role) {
    case 'customer':
      return <CustomerDashboard />;
    case 'station':
      return <StationDashboard />;
    case 'worker':
      return <WorkerDashboard />;
    case 'admin':
      return <AdminDashboard />;
    default:
      return <CustomerDashboard />;
  }
}

export default function App() {
  return (
    <BrowserRouter>
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
        <Navbar />
        <main style={{ flex: 1 }}>
          <Routes>
            <Route path="/*" element={<RoleRouter />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
