const express = require('express');
const { db } = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
let io;
function setIO(ioInstance) { io = ioInstance; }

// GET /api/workers/me - Get current worker profile
router.get('/me', authenticate, authorize('worker'), (req, res) => {
  try {
    const worker = db.prepare(`
      SELECT w.*, s.name as station_name, s.latitude as station_lat, s.longitude as station_lng
      FROM workers w JOIN stations s ON s.id = w.station_id
      WHERE w.user_id = ?
    `).get(req.user.id);
    if (!worker) return res.status(404).json({ error: 'Worker profile not found' });
    res.json({ worker });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch worker profile' });
  }
});

// PATCH /api/workers/status - Worker updates availability status
router.patch('/status', authenticate, authorize('worker'), (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['available', 'offline'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Status must be available or offline' });
    }

    const worker = db.prepare('SELECT id, status FROM workers WHERE user_id = ?').get(req.user.id);
    if (!worker) return res.status(404).json({ error: 'Worker not found' });

    if (worker.status === 'on_delivery') {
      return res.status(400).json({ error: 'Cannot change status while on a delivery' });
    }

    db.prepare('UPDATE workers SET status = ?, updated_at = datetime("now") WHERE user_id = ?').run(status, req.user.id);
    res.json({ message: `Status updated to ${status}`, status });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update worker status' });
  }
});

// POST /api/workers/location - Worker broadcasts live location
router.post('/location', authenticate, authorize('worker'), (req, res) => {
  try {
    const { latitude, longitude, heading, speed, accuracy, orderId } = req.body;
    if (!latitude || !longitude) {
      return res.status(400).json({ error: 'Latitude and longitude required' });
    }

    const worker = db.prepare('SELECT * FROM workers WHERE user_id = ?').get(req.user.id);
    if (!worker) return res.status(404).json({ error: 'Worker not found' });

    // Update worker's last known location
    db.prepare(`
      UPDATE workers SET current_lat = ?, current_lng = ?, heading = ?, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(parseFloat(latitude), parseFloat(longitude), heading || null, req.user.id);

    // Log location ping if linked to an active order
    if (orderId) {
      db.prepare(`
        INSERT INTO location_pings (order_id, worker_id, latitude, longitude, heading, speed, accuracy)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(orderId, worker.id, parseFloat(latitude), parseFloat(longitude), heading || null, speed || null, accuracy || null);

      // Emit to customer and station in real-time
      const order = db.prepare('SELECT customer_id, station_id FROM orders WHERE id = ?').get(orderId);
      if (order && io) {
        io.to(`delivery_${orderId}`).emit('worker_location_update', {
          orderId,
          workerId: worker.id,
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          heading,
          speed,
          timestamp: new Date().toISOString()
        });
      }
    }

    res.json({ message: 'Location updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update location' });
  }
});

// GET /api/workers/:id/location - Get latest worker location for an active order
router.get('/:id/location', authenticate, (req, res) => {
  try {
    const worker = db.prepare('SELECT current_lat, current_lng, heading, updated_at FROM workers WHERE id = ?').get(req.params.id);
    if (!worker) return res.status(404).json({ error: 'Worker not found' });
    res.json({ location: worker });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch location' });
  }
});

module.exports = { router, setIO };
