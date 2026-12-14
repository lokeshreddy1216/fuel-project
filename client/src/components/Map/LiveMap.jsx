import React, { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import { Layers, Maximize2, Compass, Navigation2 } from 'lucide-react';

// Fix leaflet default icon paths
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// Tile layer presets (100% Free, high resolution, no API key required)
const TILES = {
  clear: {
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
    name: 'Detailed Road View',
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
    name: 'Dark Radar',
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    name: 'Standard OSM',
  }
};

function createPinIcon(color, emoji, size = 40, label = '') {
  return L.divIcon({
    className: 'custom-map-pin',
    html: `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;cursor:pointer;">
        ${label ? `<div style="
          background:rgba(10,12,18,0.92);
          color:#fff;
          font-size:11px;
          font-weight:700;
          padding:2px 8px;
          border-radius:12px;
          white-space:nowrap;
          border:1px solid ${color};
          box-shadow:0 2px 8px rgba(0,0,0,0.6);
          margin-bottom:2px;
          pointer-events:none;
        ">${label}</div>` : ''}
        <div style="
          width:${size}px;height:${size}px;
          background:${color};
          border:3px solid #ffffff;
          border-radius:50% 50% 50% 0;
          transform:rotate(-45deg);
          display:flex;align-items:center;justify-content:center;
          box-shadow:0 4px 18px rgba(0,0,0,0.45);
        ">
          <span style="transform:rotate(45deg);font-size:${size * 0.44}px;line-height:1;">${emoji}</span>
        </div>
      </div>
    `,
    iconSize: [size, size + (label ? 24 : 0)],
    iconAnchor: [size / 2, size + (label ? 24 : 0)],
    popupAnchor: [0, -(size + (label ? 24 : 0))],
  });
}

function createWorkerMarker(heading = 0, speed = 0) {
  return L.divIcon({
    className: 'custom-worker-marker',
    html: `
      <div style="position:relative;width:52px;height:52px;display:flex;align-items:center;justify-content:center;">
        <div style="
          position:absolute;width:52px;height:52px;
          border-radius:50%;
          background:rgba(245,158,11,0.25);
          animation:workerPulse 1.8s ease infinite;
        "></div>
        <div style="
          position:absolute;width:40px;height:40px;
          border-radius:50%;
          background:rgba(245,158,11,0.4);
        "></div>
        <div style="
          width:34px;height:34px;
          background:linear-gradient(135deg, #f59e0b, #d97706);
          border:3px solid #ffffff;
          border-radius:50%;
          display:flex;align-items:center;justify-content:center;
          font-size:16px;
          box-shadow:0 3px 14px rgba(245,158,11,0.6);
          position:relative;z-index:2;
          transform:rotate(${heading || 0}deg);
          transition:transform 0.4s ease;
        ">
          🛵
        </div>
        <div style="
          position:absolute;
          bottom:-16px;
          background:rgba(0,0,0,0.85);
          color:#fbbf24;
          font-size:10px;
          font-weight:800;
          padding:1px 6px;
          border-radius:8px;
          border:1px solid rgba(245,158,11,0.5);
          white-space:nowrap;
          z-index:3;
        ">
          LIVE ${speed ? `${Math.round(speed)} km/h` : ''}
        </div>
      </div>
    `,
    iconSize: [52, 60],
    iconAnchor: [26, 26],
    popupAnchor: [0, -26],
  });
}

export default function LiveMap({
  center,
  zoom = 14,
  markers = [],
  polylines = [],
  customerLocation,
  stations = [],
  selectedStation,
  workerLocation,
  onStationClick,
  routePoints = [],
  height = '100%',
  className = '',
  autoFit = true,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const markersGroupRef = useRef(null);
  const linesGroupRef = useRef(null);

  const [tileMode, setTileMode] = useState('osm'); // 'osm' (Standard Streets) | 'clear' (Voyager) | 'dark'

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Prevent Map container is already initialized error
    if (mapContainerRef.current._leaflet_id) {
      if (mapInstanceRef.current) {
        try { mapInstanceRef.current.remove(); } catch (e) {}
      }
      mapContainerRef.current._leaflet_id = null;
    }

    const initialCenter = Array.isArray(center) 
      ? center 
      : center?.lat !== undefined 
        ? [center.lat, center.lng] 
        : [12.9716, 77.5946];

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      attributionControl: true,
      maxZoom: 19,
      minZoom: 3,
    }).setView(initialCenter, zoom);

    // Initial tile layer (Standard OpenStreetMap for maximum street detail)
    const activePreset = TILES[tileMode] || TILES.osm;
    tileLayerRef.current = L.tileLayer(activePreset.url, {
      attribution: activePreset.attribution,
      subdomains: 'abcd',
      maxZoom: 20,
    }).addTo(map);

    // Layer groups for clean management
    markersGroupRef.current = L.featureGroup().addTo(map);
    linesGroupRef.current = L.featureGroup().addTo(map);

    mapInstanceRef.current = map;

    // Invalidate size to ensure clean render
    setTimeout(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
      }
    }, 150);

    return () => {
      if (mapInstanceRef.current) {
        try { mapInstanceRef.current.remove(); } catch (e) {}
        mapInstanceRef.current = null;
      }
      if (mapContainerRef.current) {
        mapContainerRef.current._leaflet_id = null;
      }
    };
  }, []);

  // Handle tile layer change
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    const preset = TILES[tileMode] || TILES.clear;
    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
    }
    tileLayerRef.current = L.tileLayer(preset.url, {
      attribution: preset.attribution,
      subdomains: 'abcd',
      maxZoom: 20,
    }).addTo(mapInstanceRef.current);
  }, [tileMode]);

  // Update center when center prop changes
  useEffect(() => {
    if (!mapInstanceRef.current || !center) return;
    const c = Array.isArray(center) ? center : [center.lat, center.lng];
    if (isNaN(c[0]) || isNaN(c[1])) return;
    mapInstanceRef.current.panTo(c, { animate: true });
  }, [center]);

  // Re-render all markers and lines
  useEffect(() => {
    if (!mapInstanceRef.current || !markersGroupRef.current || !linesGroupRef.current) return;

    markersGroupRef.current.clearLayers();
    linesGroupRef.current.clearLayers();

    const boundsPoints = [];

    // 1. Process explicit `markers` array prop
    if (Array.isArray(markers) && markers.length > 0) {
      markers.forEach(m => {
        const lat = parseFloat(m.lat !== undefined ? m.lat : m.latitude);
        const lng = parseFloat(m.lng !== undefined ? m.lng : m.longitude);
        if (isNaN(lat) || isNaN(lng)) return;

        boundsPoints.push([lat, lng]);

        let icon;
        if (m.type === 'worker') {
          icon = createWorkerMarker(m.heading || 0, m.speed || 0);
        } else if (m.type === 'customer') {
          icon = createPinIcon('#ef4444', '🧍', 40, m.label || 'Customer SOS');
        } else if (m.type === 'station') {
          icon = createPinIcon('#f59e0b', '⛽', 40, m.label || 'Fuel Pump');
        } else {
          icon = createPinIcon('#3b82f6', '📍', 38, m.label || '');
        }

        const marker = L.marker([lat, lng], {
          icon,
          zIndexOffset: m.type === 'worker' ? 1000 : m.type === 'customer' ? 900 : 500,
        }).addTo(markersGroupRef.current);

        if (m.title || m.popupContent) {
          marker.bindPopup(`
            <div style="min-width:160px;font-family:inherit;">
              ${m.title ? `<div style="font-weight:800;font-size:0.95rem;margin-bottom:4px;color:#0f172a;">${m.title}</div>` : ''}
              ${m.subtitle ? `<div style="font-size:0.8rem;color:#64748b;margin-bottom:6px;">${m.subtitle}</div>` : ''}
              ${m.popupContent || ''}
            </div>
          `);
        }

        if (m.onClick) {
          marker.on('click', m.onClick);
        }
      });
    }

    // 2. Process legacy/individual props if present
    if (customerLocation) {
      const cLat = parseFloat(customerLocation.lat !== undefined ? customerLocation.lat : customerLocation.latitude);
      const cLng = parseFloat(customerLocation.lng !== undefined ? customerLocation.lng : customerLocation.longitude);
      if (!isNaN(cLat) && !isNaN(cLng)) {
        boundsPoints.push([cLat, cLng]);
        const m = L.marker([cLat, cLng], {
          icon: createPinIcon('#ef4444', '🧍', 42, 'Your SOS Location'),
          zIndexOffset: 950,
        }).addTo(markersGroupRef.current);
        m.bindPopup('<strong>📍 Stranded Location</strong><br/>Waiting for emergency fuel delivery');
      }
    }

    if (workerLocation) {
      const wLat = parseFloat(workerLocation.lat !== undefined ? workerLocation.lat : workerLocation.latitude);
      const wLng = parseFloat(workerLocation.lng !== undefined ? workerLocation.lng : workerLocation.longitude);
      if (!isNaN(wLat) && !isNaN(wLng)) {
        boundsPoints.push([wLat, wLng]);
        const m = L.marker([wLat, wLng], {
          icon: createWorkerMarker(workerLocation.heading || 0, workerLocation.speed || 0),
          zIndexOffset: 1000,
        }).addTo(markersGroupRef.current);
        m.bindPopup('<strong>🛵 Delivery Rider</strong><br/>En route with your fuel container');
      }
    }

    if (Array.isArray(stations)) {
      stations.forEach(s => {
        const sLat = parseFloat(s.latitude);
        const sLng = parseFloat(s.longitude);
        if (isNaN(sLat) || isNaN(sLng)) return;

        boundsPoints.push([sLat, sLng]);
        const isSel = selectedStation?.id === s.id;
        const icon = createPinIcon(isSel ? '#fbbf24' : '#f59e0b', '⛽', isSel ? 44 : 38, s.name);

        const m = L.marker([sLat, sLng], { icon, zIndexOffset: isSel ? 800 : 400 }).addTo(markersGroupRef.current);
        m.bindPopup(`
          <div style="min-width:180px;">
            <div style="font-weight:800;font-size:0.95rem;color:#0f172a;">⛽ ${s.name}</div>
            <div style="font-size:0.8rem;color:#64748b;margin-bottom:6px;">${s.brand || 'Petrol Station'}</div>
            <div style="font-size:0.82rem;color:#334155;">
              ${s.distance_km ? `<div>📏 <strong>${s.distance_km} km</strong> away</div>` : ''}
              ${s.price_per_litre ? `<div>💰 <strong>₹${s.price_per_litre}/L</strong></div>` : ''}
              ${s.estimated_eta_minutes ? `<div>⏱ ~${s.estimated_eta_minutes} mins ETA</div>` : ''}
            </div>
          </div>
        `);
        if (onStationClick) {
          m.on('click', () => onStationClick(s));
        }
      });
    }

    // 3. Process polylines
    if (Array.isArray(polylines)) {
      polylines.forEach(pl => {
        if (pl.positions && pl.positions.length >= 2) {
          L.polyline(pl.positions, {
            color: pl.color || '#f59e0b',
            weight: pl.weight || 5,
            opacity: 0.85,
            dashArray: pl.dashArray || '8, 8',
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(linesGroupRef.current);
          pl.positions.forEach(p => boundsPoints.push(p));
        }
      });
    }

    if (Array.isArray(routePoints) && routePoints.length >= 2) {
      L.polyline(routePoints, {
        color: '#f59e0b',
        weight: 5,
        opacity: 0.85,
        dashArray: '8, 8',
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(linesGroupRef.current);
      routePoints.forEach(p => boundsPoints.push(p));
    }

    // Auto-fit bounds if requested and multiple points exist
    if (autoFit && boundsPoints.length >= 2) {
      try {
        const bounds = L.latLngBounds(boundsPoints);
        mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
      } catch (e) {
        // ignore bounds calculation errors
      }
    }
  }, [markers, polylines, customerLocation, workerLocation, stations, selectedStation, routePoints, autoFit, onStationClick]);

  // Fit all markers helper
  const handleFitAll = useCallback(() => {
    if (!mapInstanceRef.current || !markersGroupRef.current) return;
    const layers = markersGroupRef.current.getLayers();
    if (layers.length > 0) {
      const group = L.featureGroup(layers);
      mapInstanceRef.current.fitBounds(group.getBounds(), { padding: [40, 40], maxZoom: 16 });
    }
  }, []);

  return (
    <div style={{ position: 'relative', height, width: '100%' }}>
      {/* Map Element */}
      <div
        ref={mapContainerRef}
        className={`map-container ${className}`}
        style={{ height: '100%', width: '100%', borderRadius: 'inherit' }}
      />

      {/* Floating Control Toolbar */}
      <div style={{
        position: 'absolute',
        top: 12,
        right: 12,
        zIndex: 1000,
        display: 'flex',
        gap: 6,
        background: 'rgba(15, 23, 42, 0.88)',
        backdropFilter: 'blur(10px)',
        padding: '4px 8px',
        borderRadius: 8,
        border: '1px solid rgba(255,255,255,0.12)',
        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
      }}>
        {/* Toggle Tile Style (Clear High Detail vs Dark Radar) */}
        <button
          type="button"
          onClick={() => setTileMode(t => t === 'osm' ? 'clear' : t === 'clear' ? 'dark' : 'osm')}
          title="Switch map style (Streets / City / Dark)"
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--text-primary)',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.74rem',
            fontWeight: 700,
            cursor: 'pointer',
            padding: '4px 6px',
            borderRadius: 4,
          }}
        >
          <Layers size={14} color="var(--amber-400)" />
          <span>
            {tileMode === 'osm' ? '🗺️ Streets (OSM)' : tileMode === 'clear' ? '🏙️ Detailed City' : '🌙 Dark Mode'}
          </span>
        </button>

        <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.15)', alignSelf: 'center' }} />

        {/* Fit Bounds Button */}
        <button
          type="button"
          onClick={handleFitAll}
          title="Fit all markers on screen"
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            cursor: 'pointer',
            padding: '4px',
          }}
        >
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
  );
}
