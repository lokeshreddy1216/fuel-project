const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');
const { haversineDistance, estimateETA, calcDeliveryFee, generateOTP } = require('../utils/geo');

const router = express.Router();

// Store reference to io from app
let io;
function setIO(ioInstance) { io = ioInstance; }

// POST /api/orders - Customer creates an emergency fuel request
router.post('/', authenticate, authorize('customer'), (req, res) => {
  try {
    const { stationId, fuelType, quantityLitres, customerLat, customerLng, customerAddress } = req.body;

    if (!stationId || !fuelType || !quantityLitres || !customerLat || !customerLng) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const station = db.prepare('SELECT * FROM stations WHERE id = ? AND is_open = 1').get(stationId);
    if (!station) return res.status(404).json({ error: 'Station not found or is closed' });

    // Check if customer has a pending/active order already
    const activeOrder = db.prepare(`
      SELECT id FROM orders WHERE customer_id = ? 
      AND status NOT IN ('delivered', 'cancelled', 'rejected', 'expired')
    `).get(req.user.id);
    if (activeOrder) {
      return res.status(409).json({ error: 'You already have an active order', orderId: activeOrder.id });
    }

    const distKm = haversineDistance(customerLat, customerLng, station.latitude, station.longitude);
    if (distKm > station.max_delivery_km) {
      return res.status(400).json({ error: `Station does not deliver beyond ${station.max_delivery_km}km. You are ${distKm.toFixed(1)}km away.` });
    }

    const pricePerLitre = fuelType === 'diesel' ? station.diesel_price : station.petrol_price;
    const deliveryFee = calcDeliveryFee(distKm, station.delivery_base_fee, station.delivery_per_km_fee);
    const fuelCost = parseFloat((quantityLitres * pricePerLitre).toFixed(2));
    const totalAmount = parseFloat((fuelCost + deliveryFee).toFixed(2));
    const etaMinutes = estimateETA(distKm);
    const otp = generateOTP();
    const orderId = uuidv4();

    db.prepare(`
      INSERT INTO orders (
        id, customer_id, station_id, fuel_type, quantity_litres,
        fuel_price_per_litre, delivery_fee, total_amount,
        customer_lat, customer_lng, customer_address,
        distance_km, estimated_eta_minutes, otp, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(
      orderId, req.user.id, stationId, fuelType,
      parseFloat(quantityLitres), pricePerLitre,
      deliveryFee, totalAmount,
      parseFloat(customerLat), parseFloat(customerLng),
      customerAddress || null,
      parseFloat(distKm.toFixed(3)),
      etaMinutes, otp
    );

    const order = db.prepare(`
      SELECT o.*, u.name as customer_name, u.phone as customer_phone,
        s.name as station_name, s.latitude as station_lat, s.longitude as station_lng
      FROM orders o
      JOIN users u ON u.id = o.customer_id
      JOIN stations s ON s.id = o.station_id
      WHERE o.id = ?
    `).get(orderId);

    // Emit to station's room in real-time
    if (io) {
      io.to(`station_${stationId}`).emit('order_created', { order });
    }

    // Auto-expire after 90 seconds if station doesn't respond
    setTimeout(() => {
      const current = db.prepare('SELECT status FROM orders WHERE id = ?').get(orderId);
      if (current && current.status === 'pending') {
        db.prepare('UPDATE orders SET status = "expired", updated_at = datetime("now") WHERE id = ?').run(orderId);
        if (io) {
          io.to(`customer_${req.user.id}`).emit('order_expired', { orderId, message: 'Station did not respond in time. Please select another station.' });
          io.to(`station_${stationId}`).emit('order_expired', { orderId });
        }
      }
    }, 90 * 1000);

    res.status(201).json({ message: 'Order created', order });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Failed to create order', details: err.message });
  }
});

// GET /api/orders/my - Customer's own orders
router.get('/my', authenticate, authorize('customer'), (req, res) => {
  try {
    const orders = db.prepare(`
      SELECT o.*, s.name as station_name, s.latitude as station_lat, s.longitude as station_lng,
        s.brand as station_brand,
        w.vehicle_type, w.vehicle_plate, w.current_lat as worker_lat, w.current_lng as worker_lng,
        wu.name as worker_name, wu.phone as worker_phone
      FROM orders o
      JOIN stations s ON s.id = o.station_id
      LEFT JOIN workers w ON w.id = o.worker_id
      LEFT JOIN users wu ON wu.id = w.user_id
      WHERE o.customer_id = ?
      ORDER BY o.created_at DESC
    `).all(req.user.id);
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// GET /api/orders/station - Station's incoming/active orders
router.get('/station', authenticate, authorize('station'), (req, res) => {
  try {
    const station = db.prepare('SELECT id FROM stations WHERE user_id = ?').get(req.user.id);
    if (!station) return res.status(404).json({ error: 'No station found' });

    const orders = db.prepare(`
      SELECT o.*, u.name as customer_name, u.phone as customer_phone,
        w.vehicle_type, w.vehicle_plate, w.current_lat as worker_lat, w.current_lng as worker_lng,
        wu.name as worker_name
      FROM orders o
      JOIN users u ON u.id = o.customer_id
      LEFT JOIN workers w ON w.id = o.worker_id
      LEFT JOIN users wu ON wu.id = w.user_id
      WHERE o.station_id = ?
      ORDER BY o.created_at DESC
    `).all(station.id);
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch station orders' });
  }
});

// GET /api/orders/worker - Worker's assigned deliveries
router.get('/worker', authenticate, authorize('worker'), (req, res) => {
  try {
    const worker = db.prepare('SELECT id FROM workers WHERE user_id = ?').get(req.user.id);
    if (!worker) return res.status(404).json({ error: 'Worker profile not found' });

    const orders = db.prepare(`
      SELECT o.*, u.name as customer_name, u.phone as customer_phone,
        s.name as station_name, s.latitude as station_lat, s.longitude as station_lng
      FROM orders o
      JOIN users u ON u.id = o.customer_id
      JOIN stations s ON s.id = o.station_id
      WHERE o.worker_id = ?
      ORDER BY o.created_at DESC
    `).all(worker.id);
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch worker orders' });
  }
});

// GET /api/orders/:id - Get single order
router.get('/:id', authenticate, (req, res) => {
  try {
    const order = db.prepare(`
      SELECT o.*, 
        u.name as customer_name, u.phone as customer_phone,
        s.name as station_name, s.latitude as station_lat, s.longitude as station_lng, s.brand as station_brand,
        w.vehicle_type, w.vehicle_plate, w.current_lat as worker_lat, w.current_lng as worker_lng,
        wu.name as worker_name, wu.phone as worker_phone
      FROM orders o
      JOIN users u ON u.id = o.customer_id
      JOIN stations s ON s.id = o.station_id
      LEFT JOIN workers w ON w.id = o.worker_id
      LEFT JOIN users wu ON wu.id = w.user_id
      WHERE o.id = ?
    `).get(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    res.json({ order });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// PATCH /api/orders/:id/accept - Station accepts order
router.patch('/:id/accept', authenticate, authorize('station'), (req, res) => {
  try {
    const station = db.prepare('SELECT id FROM stations WHERE user_id = ?').get(req.user.id);
    if (!station) return res.status(404).json({ error: 'Station not found' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND station_id = ? AND status = "pending"').get(req.params.id, station.id);
    if (!order) return res.status(404).json({ error: 'Order not found or already processed' });

    db.prepare('UPDATE orders SET status = "accepted", updated_at = datetime("now") WHERE id = ?').run(order.id);

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);

    if (io) {
      io.to(`customer_${order.customer_id}`).emit('order_status_update', {
        orderId: order.id, status: 'accepted',
        message: 'Your emergency fuel request has been accepted!'
      });
    }

    res.json({ message: 'Order accepted', order: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to accept order' });
  }
});

// PATCH /api/orders/:id/reject - Station rejects order
router.patch('/:id/reject', authenticate, authorize('station'), (req, res) => {
  try {
    const { reason } = req.body;
    const station = db.prepare('SELECT id FROM stations WHERE user_id = ?').get(req.user.id);
    if (!station) return res.status(404).json({ error: 'Station not found' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND station_id = ? AND status IN ("pending","accepted")').get(req.params.id, station.id);
    if (!order) return res.status(404).json({ error: 'Order not found or cannot be rejected' });

    db.prepare('UPDATE orders SET status = "rejected", reject_reason = ?, updated_at = datetime("now") WHERE id = ?').run(reason || 'Station unable to fulfil request', order.id);

    if (io) {
      io.to(`customer_${order.customer_id}`).emit('order_rejected', {
        orderId: order.id, reason: reason || 'Station unable to fulfil the request',
        message: 'Your request was rejected. Please select another nearby station.'
      });
    }

    res.json({ message: 'Order rejected' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reject order' });
  }
});

// PATCH /api/orders/:id/assign - Station assigns worker
router.patch('/:id/assign', authenticate, authorize('station'), (req, res) => {
  try {
    const { workerId } = req.body;
    if (!workerId) return res.status(400).json({ error: 'Worker ID required' });

    const station = db.prepare('SELECT id FROM stations WHERE user_id = ?').get(req.user.id);
    if (!station) return res.status(404).json({ error: 'Station not found' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND station_id = ? AND status = "accepted"').get(req.params.id, station.id);
    if (!order) return res.status(404).json({ error: 'Order not found or not in accepted state' });

    const worker = db.prepare('SELECT * FROM workers WHERE id = ? AND station_id = ? AND status = "available"').get(workerId, station.id);
    if (!worker) return res.status(404).json({ error: 'Worker not found or unavailable' });

    db.prepare('UPDATE orders SET status = "assigned", worker_id = ?, updated_at = datetime("now") WHERE id = ?').run(workerId, order.id);
    db.prepare('UPDATE workers SET status = "on_delivery", updated_at = datetime("now") WHERE id = ?').run(workerId);

    const updated = db.prepare(`
      SELECT o.*, w.vehicle_type, w.vehicle_plate,
        wu.name as worker_name, wu.phone as worker_phone
      FROM orders o
      LEFT JOIN workers w ON w.id = o.worker_id
      LEFT JOIN users wu ON wu.id = w.user_id
      WHERE o.id = ?
    `).get(order.id);

    if (io) {
      io.to(`customer_${order.customer_id}`).emit('order_status_update', {
        orderId: order.id, status: 'assigned',
        worker: { name: updated.worker_name, phone: updated.worker_phone, vehicleType: updated.vehicle_type, vehiclePlate: updated.vehicle_plate },
        message: 'A delivery worker has been assigned to your order!'
      });
      io.to(`worker_${workerId}`).emit('order_assigned', { order: updated });
    }

    res.json({ message: 'Worker assigned', order: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to assign worker' });
  }
});

// PATCH /api/orders/:id/status - Worker updates delivery status
router.patch('/:id/status', authenticate, authorize('worker'), (req, res) => {
  try {
    const { status, otp } = req.body;
    const validStatuses = ['on_the_way', 'arrived', 'delivered'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const worker = db.prepare('SELECT * FROM workers WHERE user_id = ?').get(req.user.id);
    if (!worker) return res.status(404).json({ error: 'Worker profile not found' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND worker_id = ?').get(req.params.id, worker.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // OTP verification for delivery completion
    if (status === 'delivered') {
      if (!otp || otp !== order.otp) {
        return res.status(400).json({ error: 'Invalid delivery OTP' });
      }
      // Mark worker as available again
      db.prepare('UPDATE workers SET status = "available", updated_at = datetime("now") WHERE id = ?').run(worker.id);
    }

    db.prepare('UPDATE orders SET status = ?, updated_at = datetime("now") WHERE id = ?').run(status, order.id);

    const statusMessages = {
      on_the_way: '🚴 Your fuel is on the way!',
      arrived: '📍 Delivery worker has arrived at your location!',
      delivered: '✅ Fuel delivered successfully!'
    };

    if (io) {
      io.to(`customer_${order.customer_id}`).emit('order_status_update', {
        orderId: order.id, status,
        message: statusMessages[status]
      });
      io.to(`station_${order.station_id}`).emit('order_status_update', { orderId: order.id, status });
    }

    res.json({ message: `Status updated to ${status}`, order: { ...order, status } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// PATCH /api/orders/:id/payment - Customer confirms payment
router.patch('/:id/payment', authenticate, authorize('customer'), (req, res) => {
  try {
    const { paymentMethod } = req.body;
    if (!paymentMethod) return res.status(400).json({ error: 'Payment method required' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ? AND status = "delivered"').get(req.params.id, req.user.id);
    if (!order) return res.status(404).json({ error: 'Order not found or not delivered yet' });

    db.prepare('UPDATE orders SET payment_status = "paid", payment_method = ?, updated_at = datetime("now") WHERE id = ?').run(paymentMethod, order.id);
    res.json({ message: 'Payment confirmed' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to process payment' });
  }
});

// PATCH /api/orders/:id/rate - Customer rates delivery
router.patch('/:id/rate', authenticate, authorize('customer'), (req, res) => {
  try {
    const { rating, review } = req.body;
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ? AND status = "delivered"').get(req.params.id, req.user.id);
    if (!order) return res.status(404).json({ error: 'Order not found or not delivered yet' });

    db.prepare('UPDATE orders SET rating = ?, review = ?, updated_at = datetime("now") WHERE id = ?').run(rating, review || null, order.id);
    res.json({ message: 'Rating submitted. Thank you!' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit rating' });
  }
});

// PATCH /api/orders/:id/cancel - Customer cancels pending order
router.patch('/:id/cancel', authenticate, authorize('customer'), (req, res) => {
  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ? AND status IN ("pending","accepted")').get(req.params.id, req.user.id);
    if (!order) return res.status(404).json({ error: 'Cannot cancel this order' });

    db.prepare('UPDATE orders SET status = "cancelled", updated_at = datetime("now") WHERE id = ?').run(order.id);

    if (io) {
      io.to(`station_${order.station_id}`).emit('order_cancelled', { orderId: order.id });
      if (order.worker_id) {
        db.prepare('UPDATE workers SET status = "available", updated_at = datetime("now") WHERE id = ?').run(order.worker_id);
        io.to(`worker_${order.worker_id}`).emit('order_cancelled', { orderId: order.id });
      }
    }

    res.json({ message: 'Order cancelled' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel order' });
  }
});

module.exports = { router, setIO };
