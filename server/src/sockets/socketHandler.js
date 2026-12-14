const { db } = require('../db/database');

function setupSocketHandlers(io) {
  io.on('connection', (socket) => {
    console.log(`🔌 Socket connected: ${socket.id}`);

    // Join rooms based on role
    socket.on('join_customer', ({ customerId }) => {
      socket.join(`customer_${customerId}`);
      console.log(`👤 Customer ${customerId} joined room`);
    });

    socket.on('join_station', ({ stationId }) => {
      socket.join(`station_${stationId}`);
      console.log(`⛽ Station ${stationId} joined room`);
    });

    socket.on('join_worker', ({ workerId }) => {
      socket.join(`worker_${workerId}`);
      console.log(`🛵 Worker ${workerId} joined room`);
    });

    socket.on('join_delivery', ({ orderId }) => {
      socket.join(`delivery_${orderId}`);
      console.log(`📦 Joined delivery room for order ${orderId}`);
    });

    socket.on('leave_delivery', ({ orderId }) => {
      socket.leave(`delivery_${orderId}`);
    });

    // Worker streams live GPS location via WebSocket
    socket.on('worker_location', (data = {}) => {
      try {
        const { orderId, workerId, heading, speed, accuracy } = data;
        const latitude = data.latitude !== undefined ? data.latitude : data.lat;
        const longitude = data.longitude !== undefined ? data.longitude : data.lng;

        if (!latitude || !longitude || !workerId) return;

        // Update worker's location in DB
        db.prepare(`
          UPDATE workers SET current_lat = ?, current_lng = ?, heading = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(latitude, longitude, heading || null, workerId);

        // Store location ping
        if (orderId) {
          db.prepare(`
            INSERT INTO location_pings (order_id, worker_id, latitude, longitude, heading, speed, accuracy)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(orderId, workerId, latitude, longitude, heading || null, speed || null, accuracy || null);

          // Broadcast to all clients watching this delivery
          io.to(`delivery_${orderId}`).emit('worker_location_update', {
            orderId, workerId, latitude, longitude, lat: latitude, lng: longitude, heading, speed,
            timestamp: new Date().toISOString()
          });
        }
      } catch (err) {
        console.error('Socket location update error:', err);
      }
    });

    // Worker accepts job through socket
    socket.on('worker_accept_job', ({ orderId, workerId }) => {
      try {
        const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
        if (order) {
          io.to(`customer_${order.customer_id}`).emit('order_status_update', {
            orderId, status: 'on_the_way',
            message: '🚴 Your delivery worker is on the way!'
          });
          io.to(`station_${order.station_id}`).emit('order_status_update', { orderId, status: 'on_the_way' });
        }
      } catch (err) {
        console.error('Worker accept job socket error:', err);
      }
    });

    // Admin live map subscription
    socket.on('join_admin', () => {
      socket.join('admin_room');
      console.log('👑 Admin joined live map room');
    });

    socket.on('disconnect', () => {
      console.log(`🔌 Socket disconnected: ${socket.id}`);
    });
  });
}

module.exports = { setupSocketHandlers };
