const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'resqfuel_secret';

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password, role, stationData, workerData } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: 'Name, email, password and role are required' });
    }

    const validRoles = ['customer', 'station', 'worker', 'admin'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    // Check if email already exists
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const password_hash = await bcrypt.hash(password, 12);
    const userId = uuidv4();

    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, name, email, phone || null, password_hash, role);

    // If station owner, create station record
    if (role === 'station' && stationData) {
      const { stationName, brand, address, latitude, longitude,
              petrolPrice, dieselPrice, deliveryBaseFee, deliveryPerKmFee,
              maxDeliveryKm, stationPhone, description } = stationData;

      if (!latitude || !longitude || !stationName) {
        return res.status(400).json({ error: 'Station name and location (lat/lng) are required' });
      }

      const stationId = uuidv4();
      db.prepare(`
        INSERT INTO stations (id, user_id, name, brand, address, latitude, longitude,
          petrol_price, diesel_price, delivery_base_fee, delivery_per_km_fee,
          max_delivery_km, phone, description, is_verified)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).run(
        stationId, userId, stationName, brand || null, address || null,
        parseFloat(latitude), parseFloat(longitude),
        parseFloat(petrolPrice) || 0, parseFloat(dieselPrice) || 0,
        parseFloat(deliveryBaseFee) || 30, parseFloat(deliveryPerKmFee) || 10,
        parseFloat(maxDeliveryKm) || 15, stationPhone || phone || null,
        description || null
      );
    }

    // If worker, link to a station
    if (role === 'worker' && workerData) {
      const { stationId, vehicleType, vehiclePlate } = workerData;
      if (!stationId || !vehicleType || !vehiclePlate) {
        return res.status(400).json({ error: 'Station ID, vehicle type and plate are required for workers' });
      }

      const station = db.prepare('SELECT id FROM stations WHERE id = ?').get(stationId);
      if (!station) {
        return res.status(404).json({ error: 'Station not found' });
      }

      const workerId = uuidv4();
      db.prepare(`
        INSERT INTO workers (id, user_id, station_id, vehicle_type, vehicle_plate)
        VALUES (?, ?, ?, ?, ?)
      `).run(workerId, userId, stationId, vehicleType, vehiclePlate);
    }

    let extra = {};
    if (role === 'station') {
      extra.station = db.prepare('SELECT * FROM stations WHERE user_id = ?').get(userId);
    }
    if (role === 'worker') {
      extra.worker = db.prepare('SELECT * FROM workers WHERE user_id = ?').get(userId);
    }

    const user = db.prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?').get(userId);
    const token = jwt.sign({ id: userId, email, role }, JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({ message: 'Registration successful', user, token, ...extra });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Registration failed', details: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!user.is_active) {
      return res.status(403).json({ error: 'Account has been deactivated' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    // Get extra data based on role
    let extra = {};
    if (user.role === 'station') {
      extra.station = db.prepare('SELECT * FROM stations WHERE user_id = ?').get(user.id);
    }
    if (user.role === 'worker') {
      extra.worker = db.prepare('SELECT * FROM workers WHERE user_id = ?').get(user.id);
    }

    const { password_hash, ...safeUser } = user;
    res.json({ message: 'Login successful', user: safeUser, token, ...extra });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  try {
    const user = db.prepare('SELECT id, name, email, phone, role, is_active, created_at FROM users WHERE id = ?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    let extra = {};
    if (user.role === 'station') {
      extra.station = db.prepare('SELECT * FROM stations WHERE user_id = ?').get(user.id);
    }
    if (user.role === 'worker') {
      extra.worker = db.prepare('SELECT * FROM workers WHERE user_id = ?').get(user.id);
    }

    res.json({ user, ...extra });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// PUT /api/auth/profile
router.put('/profile', authenticate, async (req, res) => {
  try {
    const { name, phone } = req.body;
    db.prepare('UPDATE users SET name = ?, phone = ?, updated_at = datetime("now") WHERE id = ?')
      .run(name, phone, req.user.id);
    const user = db.prepare('SELECT id, name, email, phone, role FROM users WHERE id = ?').get(req.user.id);
    res.json({ message: 'Profile updated', user });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// GET /api/auth/stations - List all stations (for worker registration)
router.get('/stations-list', (req, res) => {
  try {
    const stations = db.prepare('SELECT id, name, brand, address, latitude, longitude FROM stations WHERE is_verified = 1').all();
    res.json({ stations });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stations' });
  }
});

module.exports = router;
