import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5005';

export function SocketProvider({ children }) {
  const { user, station, worker } = useAuth();
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setConnected(false);
      }
      return;
    }

    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => {
      setConnected(true);
      console.log('🔌 Socket connected:', socket.id);

      // Join role-specific rooms
      if (user.role === 'customer') {
        socket.emit('join_customer', { customerId: user.id });
      } else if (user.role === 'station' && station) {
        socket.emit('join_station', { stationId: station.id });
      } else if (user.role === 'worker' && worker) {
        socket.emit('join_worker', { workerId: worker.id });
      } else if (user.role === 'admin') {
        socket.emit('join_admin');
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
      console.log('🔌 Socket disconnected');
    });

    socketRef.current = socket;

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user?.id, user?.role, station?.id, worker?.id]);

  const joinDelivery = (orderId) => {
    socketRef.current?.emit('join_delivery', { orderId });
  };

  const leaveDelivery = (orderId) => {
    socketRef.current?.emit('leave_delivery', { orderId });
  };

  const emitWorkerLocation = (data) => {
    socketRef.current?.emit('worker_location', data);
  };

  const on = (event, handler) => {
    socketRef.current?.on(event, handler);
    return () => socketRef.current?.off(event, handler);
  };

  const off = (event, handler) => {
    socketRef.current?.off(event, handler);
  };

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected, isConnected: connected, joinDelivery, leaveDelivery, emitWorkerLocation, on, off }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
