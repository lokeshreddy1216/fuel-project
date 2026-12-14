import React, { useState } from 'react';
import { Fuel, Eye, EyeOff, MapPin, Navigation } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import LocationPickerModal from '../../components/Map/LocationPicker';

const ROLES = [
  { value: 'customer', label: '🧍 Customer', desc: 'Request emergency fuel delivery' },
  { value: 'station', label: '⛽ Petrol Station', desc: 'Register your pump & manage deliveries' },
  { value: 'worker', label: '🛵 Delivery Worker', desc: 'Accept delivery jobs' },
  { value: 'admin', label: '👑 Administrator', desc: 'Manage the platform' },
];

export default function AuthPage() {
  const { login, register } = useAuth();
  const toast = useToast();
  const [mode, setMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);

  // Common fields
  const [form, setForm] = useState({
    name: '', email: '', phone: '', password: '', role: 'customer',
    // Station fields
    stationName: '', brand: '', stationAddress: '', latitude: '', longitude: '',
    petrolPrice: '105', dieselPrice: '92', deliveryBaseFee: '30', deliveryPerKmFee: '10', maxDeliveryKm: '15',
    stationPhone: '', description: '',
    // Worker fields
    stationId: '', vehicleType: 'motorcycle', vehiclePlate: '',
  });

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(form.email, form.password);
        toast.success('Welcome back! 🎉');
      } else {
        const body = {
          name: form.name, email: form.email, phone: form.phone,
          password: form.password, role: form.role,
        };

        if (form.role === 'station') {
          if (!form.latitude || !form.longitude) {
            toast.error('Please pin your petrol pump location on the map');
            setLoading(false);
            return;
          }
          body.stationData = {
            stationName: form.stationName, brand: form.brand, address: form.stationAddress,
            latitude: form.latitude, longitude: form.longitude,
            petrolPrice: form.petrolPrice, dieselPrice: form.dieselPrice,
            deliveryBaseFee: form.deliveryBaseFee, deliveryPerKmFee: form.deliveryPerKmFee,
            maxDeliveryKm: form.maxDeliveryKm, stationPhone: form.stationPhone,
            description: form.description,
          };
        }

        if (form.role === 'worker') {
          if (!form.stationId || !form.vehiclePlate) {
            toast.error('Please fill all worker details');
            setLoading(false);
            return;
          }
          body.workerData = {
            stationId: form.stationId, vehicleType: form.vehicleType, vehiclePlate: form.vehiclePlate,
          };
        }

        await register(body);
        toast.success('Account created successfully! 🚀');
      }
    } catch (err) {
      toast.error(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
      {/* Logo */}
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <div style={{ width: 64, height: 64, background: 'linear-gradient(135deg,#f59e0b,#d97706)', borderRadius: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', boxShadow: '0 8px 32px rgba(251,191,36,0.3)' }}>
          <Fuel size={32} color="#0a0a0a" />
        </div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 800, marginBottom: 6 }}>
          Res<span style={{ color: 'var(--amber-400)' }}>Q</span>Fuel
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Emergency Fuel Delivery – Anytime, Anywhere</p>
      </div>

      <div className="glass-card" style={{ width: '100%', maxWidth: 520, padding: 32 }}>
        {/* Tab toggle */}
        <div style={{ display: 'flex', gap: 4, background: 'rgba(255,255,255,0.04)', borderRadius: 'var(--radius-md)', padding: 4, marginBottom: 28 }}>
          {['login', 'register'].map(m => (
            <button key={m} onClick={() => setMode(m)} style={{ flex: 1, padding: '10px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: '0.9rem', transition: 'all 0.2s', background: mode === m ? 'linear-gradient(135deg,#f59e0b,#d97706)' : 'transparent', color: mode === m ? '#0a0a0a' : 'var(--text-muted)', boxShadow: mode === m ? '0 2px 12px rgba(251,191,36,0.3)' : 'none' }}>
              {m === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {mode === 'register' && (
            <>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input className="form-input" required value={form.name} onChange={e => set('name', e.target.value)} placeholder="John Doe" />
              </div>

              {/* Role Selector */}
              <div className="form-group">
                <label className="form-label">I am a...</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {ROLES.map(r => (
                    <button key={r.value} type="button" onClick={() => set('role', r.value)} style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', border: '1px solid', borderColor: form.role === r.value ? 'rgba(251,191,36,0.5)' : 'var(--border-primary)', background: form.role === r.value ? 'rgba(251,191,36,0.08)' : 'rgba(255,255,255,0.03)', cursor: 'pointer', textAlign: 'left', transition: 'all 0.2s' }}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>{r.label}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {form.role !== 'admin' && (
                <div className="form-group">
                  <label className="form-label">Phone Number</label>
                  <input className="form-input" value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="+91 98765 43210" />
                </div>
              )}

              {/* Station Owner Fields */}
              {form.role === 'station' && (
                <div style={{ borderTop: '1px solid var(--border-primary)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <p style={{ color: 'var(--amber-400)', fontWeight: 600, fontSize: '0.85rem', margin: 0 }}>⛽ Petrol Station Details</p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="form-group">
                      <label className="form-label">Station Name *</label>
                      <input className="form-input" required value={form.stationName} onChange={e => set('stationName', e.target.value)} placeholder="Shell Express" />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Brand / Company</label>
                      <input className="form-input" value={form.brand} onChange={e => set('brand', e.target.value)} placeholder="Indian Oil, BPCL..." />
                    </div>
                  </div>

                  {/* PUMP LOCATION PIN */}
                  <div className="form-group">
                    <label className="form-label">Pump Location *</label>
                    <button type="button" onClick={() => setShowLocationPicker(true)} className="btn btn-glass" style={{ justifyContent: 'flex-start', gap: 10, padding: '12px 14px', width: '100%' }}>
                      <MapPin size={16} color={form.latitude ? 'var(--amber-400)' : 'var(--text-muted)'} />
                      <span style={{ color: form.latitude ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: '0.875rem', flex: 1, textAlign: 'left' }}>
                        {form.latitude ? `📍 ${parseFloat(form.latitude).toFixed(5)}, ${parseFloat(form.longitude).toFixed(5)}` : 'Click to pin your pump location on map'}
                      </span>
                      <Navigation size={14} color="var(--text-muted)" />
                    </button>
                    {form.stationAddress && (
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.5 }}>{form.stationAddress}</p>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="form-group">
                      <label className="form-label">Petrol Price (₹/L)</label>
                      <input className="form-input" type="number" min="0" step="0.01" value={form.petrolPrice} onChange={e => set('petrolPrice', e.target.value)} placeholder="105.00" />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Diesel Price (₹/L)</label>
                      <input className="form-input" type="number" min="0" step="0.01" value={form.dieselPrice} onChange={e => set('dieselPrice', e.target.value)} placeholder="92.00" />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Base Delivery Fee (₹)</label>
                      <input className="form-input" type="number" min="0" value={form.deliveryBaseFee} onChange={e => set('deliveryBaseFee', e.target.value)} placeholder="30" />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Per-KM Fee (₹)</label>
                      <input className="form-input" type="number" min="0" value={form.deliveryPerKmFee} onChange={e => set('deliveryPerKmFee', e.target.value)} placeholder="10" />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Max Delivery Radius (km)</label>
                      <input className="form-input" type="number" min="1" max="50" value={form.maxDeliveryKm} onChange={e => set('maxDeliveryKm', e.target.value)} placeholder="15" />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Station Phone</label>
                      <input className="form-input" value={form.stationPhone} onChange={e => set('stationPhone', e.target.value)} placeholder="+91 ..." />
                    </div>
                  </div>
                </div>
              )}

              {/* Worker Fields */}
              {form.role === 'worker' && (
                <div style={{ borderTop: '1px solid var(--border-primary)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <p style={{ color: '#c4b5fd', fontWeight: 600, fontSize: '0.85rem', margin: 0 }}>🛵 Worker Details</p>
                  <div className="form-group">
                    <label className="form-label">Station ID *</label>
                    <input className="form-input" required value={form.stationId} onChange={e => set('stationId', e.target.value)} placeholder="Paste your station's ID" />
                    <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>Ask your station owner for the Station ID</p>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="form-group">
                      <label className="form-label">Vehicle Type</label>
                      <select className="form-select" value={form.vehicleType} onChange={e => set('vehicleType', e.target.value)}>
                        <option value="motorcycle">Motorcycle</option>
                        <option value="scooter">Scooter</option>
                        <option value="bicycle">Bicycle</option>
                        <option value="auto">Auto / Three-wheeler</option>
                        <option value="van">Van</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Vehicle Plate *</label>
                      <input className="form-input" required value={form.vehiclePlate} onChange={e => set('vehiclePlate', e.target.value)} placeholder="TS 09 AB 1234" />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="form-group">
            <label className="form-label">Email Address</label>
            <input className="form-input" type="email" required value={form.email} onChange={e => set('email', e.target.value)} placeholder="you@example.com" />
          </div>

          <div className="form-group">
            <label className="form-label">Password</label>
            <div style={{ position: 'relative' }}>
              <input className="form-input" type={showPass ? 'text' : 'password'} required minLength={6} value={form.password} onChange={e => set('password', e.target.value)} placeholder="Minimum 6 characters" style={{ paddingRight: 44 }} />
              <button type="button" onClick={() => setShowPass(!showPass)} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}>
                {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={loading} style={{ marginTop: 8, width: '100%' }}>
            {loading ? <><div className="spinner spinner-sm" style={{ borderTopColor: '#0a0a0a' }} />Processing...</> : mode === 'login' ? '🔐 Sign In' : '🚀 Create Account'}
          </button>
        </form>

        {mode === 'login' && (
          <p style={{ textAlign: 'center', marginTop: 20, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            New here? <button onClick={() => setMode('register')} style={{ background: 'none', border: 'none', color: 'var(--amber-400)', cursor: 'pointer', fontWeight: 600 }}>Create a free account →</button>
          </p>
        )}
      </div>

      {/* Location Picker Modal for Station Registration */}
      <LocationPickerModal
        isOpen={showLocationPicker}
        onClose={() => setShowLocationPicker(false)}
        title="Pin Your Petrol Pump Location"
        onConfirm={(loc) => {
          set('latitude', loc.lat);
          set('longitude', loc.lng);
          set('stationAddress', loc.address || '');
          setShowLocationPicker(false);
        }}
      />
    </div>
  );
}
