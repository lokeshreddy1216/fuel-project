require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');

const { initDatabase } = require('./db/database');
const authRouter = require('./routes/auth');
const stationsRouter = require('./routes/stations');
const { router: ordersRouter, setIO: ordersSetIO } = require('./routes/orders');
const { router: workersRouter, setIO: workersSetIO } = require('./routes/workers');
const adminRouter = require('./routes/admin');
const { setupSocketHandlers } = require('./sockets/socketHandler');

const app = express();
const server = http.createServer(app);

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const io = new Server(server, {
  cors: {
    origin: [CLIENT_URL, 'http://localhost:5173', 'http://localhost:3000'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true
  }
});

// Provide io to routes that need to emit events
ordersSetIO(io);
workersSetIO(io);

// Middleware
app.use(cors({
  origin: [CLIENT_URL, 'http://localhost:5173', 'http://localhost:3000'],
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/api/auth', authRouter);
app.use('/api/stations', stationsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/workers', workersRouter);
app.use('/api/admin', adminRouter);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), service: 'ResQFuel API' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Global error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Setup WebSocket handlers
setupSocketHandlers(io);

// Initialize DB and start server
const PORT = process.env.PORT || 5000;

(async () => {
  await initDatabase();
  server.listen(PORT, () => {
    console.log(`\n🚀 ResQFuel API Server running on http://localhost:${PORT}`);
    console.log(`📡 WebSocket server ready`);
    console.log(`🌍 Accepting connections from: ${CLIENT_URL}`);
    console.log(`📋 Health check: http://localhost:${PORT}/api/health\n`);
  });
})();

module.exports = { app, server, io };
