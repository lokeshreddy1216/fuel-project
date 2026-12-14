const express = require('express');
const { db } = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');
const { haversineDistance, estimateETA, calcDeliveryFee } = require('../utils/geo');

const router = express.Router();

// GET /api/stations/nearby?lat=&lng=&fuel_type=petrol
router.get('/nearby', authenticate, authorize('customer', 'admin'), (req, res) => {
  try {
    const { lat, lng, fuel_type = 'petrol' } = req.query;
    if (!lat || !lng) {
      return res.status(400).json({ error: 'Latitude and longitude are required' });
    }

    const userLat = parseFloat(lat);
    const userLng = parseFloat(lng);

    const stations = db.prepare(`
      SELECT s.*, u.name as owner_name, u.phone as owner_phone,
        (SELECT COUNT(*) FROM workers w WHERE w.station_id = s.id AND w.status = 'available') as available_workers
      FROM stations s
      JOIN users u ON u.id = s.user_id
      WHERE s.is_open = 1 AND s.is_verified = 1
    `).all();

    const enriched = stations.map(station => {
      const distKm = haversineDistance(userLat, userLng, station.latitude, station.longitude);
      if (distKm > station.max_delivery_km) return null;

      const pricePerLitre = fuel_type === 'diesel' ? station.diesel_price : station.petrol_price;
      const deliveryFee = calcDeliveryFee(distKm, station.delivery_base_fee, station.delivery_per_km_fee);
      const etaMinutes = estimateETA(distKm);

      return {
        id: station.id,
        name: station.name,
        brand: station.brand,
        address: station.address,
        latitude: station.latitude,
        longitude: station.longitude,
        petrol_price: station.petrol_price,
        diesel_price: station.diesel_price,
        price_per_litre: pricePerLitre,
        delivery_base_fee: station.delivery_base_fee,
        delivery_per_km_fee: station.delivery_per_km_fee,
        delivery_fee: parseFloat(deliveryFee.toFixed(2)),
        distance_km: parseFloat(distKm.toFixed(2)),
        estimated_eta_minutes: etaMinutes,
        available_workers: station.available_workers,
        phone: station.phone,
        owner_name: station.owner_name,
        is_open: station.is_open
      };
    }).filter(Boolean).sort((a, b) => a.distance_km - b.distance_km);

    res.json({ stations: enriched });
  } catch (err) {
    console.error('Nearby stations error:', err);
    res.status(500).json({ error: 'Failed to fetch nearby stations' });
  }
});

// GET /api/stations/mine - Station owner's own station
router.get('/mine', authenticate, authorize('station'), (req, res) => {
  try {
    const station = db.prepare('SELECT * FROM stations WHERE user_id = ?').get(req.user.id);
    if (!station) return res.status(404).json({ error: 'No station found' });
    res.json({ station });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch station' });
  }
});

// PUT /api/stations/mine - Update station details
router.put('/mine', authenticate, authorize('station'), (req, res) => {
  try {
    const {
      name, brand, address, latitude, longitude,
      petrolPrice, dieselPrice, deliveryBaseFee,
      deliveryPerKmFee, maxDeliveryKm, phone, description
    } = req.body;

    const station = db.prepare('SELECT id FROM stations WHERE user_id = ?').get(req.user.id);
    if (!station) return res.status(404).json({ error: 'No station found' });

    const nameVal = name !== undefined && name !== '' ? name : null;
    const brandVal = brand !== undefined && brand !== '' ? brand : null;
    const addressVal = address !== undefined && address !== '' ? address : null;
    const latVal = latitude !== undefined && latitude !== null && latitude !== '' ? parseFloat(latitude) : null;
    const lngVal = longitude !== undefined && longitude !== null && longitude !== '' ? parseFloat(longitude) : null;
    const pPrice = petrolPrice !== undefined && petrolPrice !== null && petrolPrice !== '' ? parseFloat(petrolPrice) : null;
    const dPrice = dieselPrice !== undefined && dieselPrice !== null && dieselPrice !== '' ? parseFloat(dieselPrice) : null;
    const bFee = deliveryBaseFee !== undefined && deliveryBaseFee !== null && deliveryBaseFee !== '' ? parseFloat(deliveryBaseFee) : null;
    const kmFee = deliveryPerKmFee !== undefined && deliveryPerKmFee !== null && deliveryPerKmFee !== '' ? parseFloat(deliveryPerKmFee) : null;
    const maxKm = maxDeliveryKm !== undefined && maxDeliveryKm !== null && maxDeliveryKm !== '' ? parseFloat(maxDeliveryKm) : null;
    const phoneVal = phone !== undefined && phone !== '' ? phone : null;
    const descVal = description !== undefined && description !== '' ? description : null;

    db.prepare(`
      UPDATE stations SET
        name = COALESCE(?, name),
        brand = COALESCE(?, brand),
        address = COALESCE(?, address),
        latitude = COALESCE(?, latitude),
        longitude = COALESCE(?, longitude),
        petrol_price = COALESCE(?, petrol_price),
        diesel_price = COALESCE(?, diesel_price),
        delivery_base_fee = COALESCE(?, delivery_base_fee),
        delivery_per_km_fee = COALESCE(?, delivery_per_km_fee),
        max_delivery_km = COALESCE(?, max_delivery_km),
        phone = COALESCE(?, phone),
        description = COALESCE(?, description),
        updated_at = datetime('now')
      WHERE user_id = ?
    `).run(
      nameVal, brandVal, addressVal,
      latVal, lngVal,
      pPrice, dPrice,
      bFee, kmFee, maxKm,
      phoneVal, descVal,
      req.user.id
    );

    const updated = db.prepare('SELECT * FROM stations WHERE user_id = ?').get(req.user.id);
    res.json({ message: 'Station updated', station: updated });
  } catch (err) {
    console.error('Update station error:', err);
    res.status(500).json({ error: 'Failed to update station: ' + err.message });
  }
});

// PATCH /api/stations/toggle-open - Toggle station open/closed
router.patch('/toggle-open', authenticate, authorize('station'), (req, res) => {
  try {
    const station = db.prepare('SELECT id, is_open FROM stations WHERE user_id = ?').get(req.user.id);
    if (!station) return res.status(404).json({ error: 'Station not found' });
    const newStatus = station.is_open ? 0 : 1;
    db.prepare('UPDATE stations SET is_open = ?, updated_at = datetime("now") WHERE id = ?').run(newStatus, station.id);
    res.json({ message: `Station is now ${newStatus ? 'open' : 'closed'}`, is_open: newStatus });
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle station status' });
  }
});

// GET /api/stations/:id - Public station profile
router.get('/:id', (req, res) => {
  try {
    const station = db.prepare(`
      SELECT s.*, u.name as owner_name 
      FROM stations s JOIN users u ON u.id = s.user_id 
      WHERE s.id = ?
    `).get(req.params.id);
    if (!station) return res.status(404).json({ error: 'Station not found' });
    res.json({ station });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch station' });
  }
});

// GET /api/stations/:id/workers - Station's workers list
router.get('/:id/workers', authenticate, authorize('station', 'admin'), (req, res) => {
  try {
    const workers = db.prepare(`
      SELECT w.*, u.name, u.email, u.phone
      FROM workers w JOIN users u ON u.id = w.user_id
      WHERE w.station_id = ?
    `).all(req.params.id);
    res.json({ workers });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch workers' });
  }
});

module.exports = router;
