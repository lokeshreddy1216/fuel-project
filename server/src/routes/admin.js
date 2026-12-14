const express = require('express');
const { db } = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// GET /api/admin/stats - Platform statistics
router.get('/stats', authenticate, authorize('admin'), (req, res) => {
  try {
    const totalUsers = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
    const totalStations = db.prepare('SELECT COUNT(*) as count FROM stations').get().count;
    const totalWorkers = db.prepare('SELECT COUNT(*) as count FROM workers').get().count;
    const totalOrders = db.prepare('SELECT COUNT(*) as count FROM orders').get().count;
    const activeOrders = db.prepare(`SELECT COUNT(*) as count FROM orders WHERE status NOT IN ('delivered','cancelled','rejected','expired')`).get().count;
    const completedOrders = db.prepare(`SELECT COUNT(*) as count FROM orders WHERE status = 'delivered'`).get().count;
    const totalRevenue = db.prepare(`SELECT COALESCE(SUM(total_amount), 0) as total FROM orders WHERE payment_status = 'paid'`).get().total;
    const totalLitres = db.prepare(`SELECT COALESCE(SUM(quantity_litres), 0) as total FROM orders WHERE status = 'delivered'`).get().total;
    const pendingStations = db.prepare('SELECT COUNT(*) as count FROM stations WHERE is_verified = 0').get().count;
    const avgRating = db.prepare(`SELECT ROUND(AVG(rating), 2) as avg FROM orders WHERE rating IS NOT NULL`).get().avg;

    res.json({
      totalUsers, totalStations, totalWorkers, totalOrders,
      activeOrders, completedOrders, totalRevenue, totalLitres,
      pendingStations, avgRating
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// GET /api/admin/users - All users with pagination
router.get('/users', authenticate, authorize('admin'), (req, res) => {
  try {
    const { role, page = 1, limit = 50 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let query = 'SELECT id, name, email, phone, role, is_active, created_at FROM users';
    const params = [];
    if (role) { query += ' WHERE role = ?'; params.push(role); }
    query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    params.push(parseInt(limit), offset);
    const users = db.prepare(query).all(...params);
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// PATCH /api/admin/users/:id/toggle - Toggle user active status
router.patch('/users/:id/toggle', authenticate, authorize('admin'), (req, res) => {
  try {
    const user = db.prepare('SELECT id, is_active FROM users WHERE id = ?').get(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const newStatus = user.is_active ? 0 : 1;
    db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(newStatus, user.id);
    res.json({ message: `User ${newStatus ? 'activated' : 'deactivated'}`, is_active: newStatus });
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle user status' });
  }
});

// GET /api/admin/stations - All stations
router.get('/stations', authenticate, authorize('admin'), (req, res) => {
  try {
    const stations = db.prepare(`
      SELECT s.*, u.name as owner_name, u.email as owner_email, u.phone as owner_phone
      FROM stations s JOIN users u ON u.id = s.user_id
      ORDER BY s.created_at DESC
    `).all();
    res.json({ stations });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stations' });
  }
});

// PATCH /api/admin/stations/:id/verify - Verify a station
router.patch('/stations/:id/verify', authenticate, authorize('admin'), (req, res) => {
  try {
    const station = db.prepare('SELECT id, is_verified FROM stations WHERE id = ?').get(req.params.id);
    if (!station) return res.status(404).json({ error: 'Station not found' });
    const newStatus = station.is_verified ? 0 : 1;
    db.prepare('UPDATE stations SET is_verified = ?, updated_at = datetime("now") WHERE id = ?').run(newStatus, station.id);
    res.json({ message: `Station ${newStatus ? 'verified' : 'unverified'}`, is_verified: newStatus });
  } catch (err) {
    res.status(500).json({ error: 'Failed to verify station' });
  }
});

// GET /api/admin/orders - All orders
router.get('/orders', authenticate, authorize('admin'), (req, res) => {
  try {
    const { status, page = 1, limit = 50 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let query = `
      SELECT o.*, 
        cu.name as customer_name, cu.phone as customer_phone,
        s.name as station_name, s.brand as station_brand,
        wu.name as worker_name
      FROM orders o
      JOIN users cu ON cu.id = o.customer_id
      JOIN stations s ON s.id = o.station_id
      LEFT JOIN workers w ON w.id = o.worker_id
      LEFT JOIN users wu ON wu.id = w.user_id
    `;
    const params = [];
    if (status) { query += ' WHERE o.status = ?'; params.push(status); }
    query += ' ORDER BY o.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);
    const orders = db.prepare(query).all(...params);
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// GET /api/admin/live-map - Active deliveries for live map
router.get('/live-map', authenticate, authorize('admin'), (req, res) => {
  try {
    const activeOrders = db.prepare(`
      SELECT o.id as order_id, o.customer_lat, o.customer_lng, o.status,
        s.latitude as station_lat, s.longitude as station_lng, s.name as station_name,
        w.current_lat as worker_lat, w.current_lng as worker_lng, w.heading as worker_heading,
        wu.name as worker_name
      FROM orders o
      JOIN stations s ON s.id = o.station_id
      LEFT JOIN workers w ON w.id = o.worker_id
      LEFT JOIN users wu ON wu.id = w.user_id
      WHERE o.status IN ('assigned','on_the_way','arrived')
    `).all();

    const stations = db.prepare('SELECT id, name, brand, latitude, longitude, is_open, is_verified FROM stations').all();

    res.json({ activeOrders, stations });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch live map data' });
  }
});

module.exports = router;
