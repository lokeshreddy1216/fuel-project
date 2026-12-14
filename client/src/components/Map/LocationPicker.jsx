import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Navigation, X } from 'lucide-react';

const DETAILED_TILE = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

export default function LocationPickerModal({ isOpen, onClose, onConfirm, defaultCenter, title = 'Pin Your Location' }) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const [pickedLocation, setPickedLocation] = useState(defaultCenter || null);
  const [address, setAddress] = useState('');
  const [detecting, setDetecting] = useState(false);

  useEffect(() => {
    if (!isOpen || !mapRef.current) return;

    if (mapRef.current._leaflet_id) {
      if (mapInstanceRef.current) {
        try { mapInstanceRef.current.remove(); } catch (e) {}
      }
      mapRef.current._leaflet_id = null;
    }

    let initialCenter = [17.385, 78.4867];
    if (defaultCenter) {
      if (Array.isArray(defaultCenter)) initialCenter = defaultCenter;
      else if (defaultCenter.lat && defaultCenter.lng) initialCenter = [defaultCenter.lat, defaultCenter.lng];
    }

    const map = L.map(mapRef.current, { zoomControl: true }).setView(initialCenter, 15);

    L.tileLayer(DETAILED_TILE, {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 20,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: '',
      html: `<div style="
        width:40px;height:40px;
        background:linear-gradient(135deg,#f59e0b,#d97706);
        border:3px solid white;
        border-radius:50% 50% 50% 0;
        transform:rotate(-45deg);
        box-shadow:0 4px 16px rgba(251,191,36,0.5);
        display:flex;align-items:center;justify-content:center;
      "><span style="transform:rotate(45deg);font-size:16px;">📍</span></div>`,
      iconSize: [40, 40],
      iconAnchor: [20, 40],
      popupAnchor: [0, -40],
    });

    // Place initial marker
    if (defaultCenter) {
      markerRef.current = L.marker([defaultCenter.lat, defaultCenter.lng], { icon: pinIcon, draggable: true }).addTo(map);
      setPickedLocation(defaultCenter);
      reverseGeocode(defaultCenter.lat, defaultCenter.lng);

      markerRef.current.on('dragend', (e) => {
        const pos = e.target.getLatLng();
        setPickedLocation({ lat: pos.lat, lng: pos.lng });
        reverseGeocode(pos.lat, pos.lng);
      });
    }

    // Click to move marker
    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng], { icon: pinIcon, draggable: true }).addTo(map);
        markerRef.current.on('dragend', (ev) => {
          const pos = ev.target.getLatLng();
          setPickedLocation({ lat: pos.lat, lng: pos.lng });
          reverseGeocode(pos.lat, pos.lng);
        });
      }
      setPickedLocation({ lat, lng });
      reverseGeocode(lat, lng);
    });

    mapInstanceRef.current = map;
  }, [isOpen]);

  // Cleanup on close
  useEffect(() => {
    if (!isOpen && mapInstanceRef.current) {
      try {
        mapInstanceRef.current.remove();
      } catch (e) {}
      mapInstanceRef.current = null;
      markerRef.current = null;
      if (mapRef.current) {
        mapRef.current._leaflet_id = null;
      }
    }
  }, [isOpen]);

  async function reverseGeocode(lat, lng) {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`);
      const data = await res.json();
      setAddress(data.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    } catch {
      setAddress(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    }
  }

  function detectMyLocation() {
    if (!navigator.geolocation) return;
    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const map = mapInstanceRef.current;
        if (map) {
          map.setView([lat, lng], 16, { animate: true });
          if (markerRef.current) {
            markerRef.current.setLatLng([lat, lng]);
          } else {
            const pinIcon = L.divIcon({
              className: '',
              html: `<div style="width:40px;height:40px;background:linear-gradient(135deg,#f59e0b,#d97706);border:3px solid white;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 4px 16px rgba(251,191,36,0.5);display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);font-size:16px;">📍</span></div>`,
              iconSize: [40, 40], iconAnchor: [20, 40], popupAnchor: [0, -40],
            });
            markerRef.current = L.marker([lat, lng], { icon: pinIcon, draggable: true }).addTo(map);
          }
          setPickedLocation({ lat, lng });
          reverseGeocode(lat, lng);
        }
        setDetecting(false);
      },
      () => setDetecting(false),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box" style={{ maxWidth: '680px' }}>
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <MapPin size={20} color="var(--amber-400)" />
            <h3 style={{ color: 'var(--text-primary)', margin: 0 }}>{title}</h3>
          </div>
          <button className="btn btn-glass btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-primary)', display: 'flex', gap: 10 }}>
          <button
            className="btn btn-glass"
            onClick={detectMyLocation}
            disabled={detecting}
            style={{ gap: 8 }}
          >
            <Navigation size={16} />
            {detecting ? 'Detecting...' : 'Detect My GPS Location'}
          </button>
          <div style={{ flex: 1, fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>
            Or click/tap anywhere on the map to pin a location
          </div>
        </div>

        <div style={{ padding: '0 24px' }}>
          <div ref={mapRef} style={{ width: '100%', height: '340px', borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--border-primary)', marginTop: 16 }} />
          {address && (
            <div style={{ marginTop: 10, padding: '8px 12px', background: 'rgba(255,255,255,0.04)', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <MapPin size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{address}</span>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-glass" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-primary"
            disabled={!pickedLocation}
            onClick={() => {
              if (pickedLocation) onConfirm({ ...pickedLocation, address });
            }}
          >
            <MapPin size={16} />
            Confirm Location
          </button>
        </div>
      </div>
    </div>
  );
}
