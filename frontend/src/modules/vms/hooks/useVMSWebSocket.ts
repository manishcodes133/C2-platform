import { getWsBaseUrl } from "../../../api/endpoints";
/**
 * useVMSWebSocket Hook
 * ====================
 * React hook for real-time VMS events via WebSocket.
 * 
 * Usage:
 *   const { events, connected, subscribe, unsubscribe } = useVMSWebSocket();
 *   
 *   // Subscribe to camera-specific events
 *   subscribe('camera_123');
 *   
 *   // Handle events
 *   useEffect(() => {
 *     events.forEach(event => console.log('Event:', event));
 *   }, [events]);
 */

import { useState, useCallback, useEffect, useRef } from 'react';

export interface VMSWebSocketEvent {
  id: string;
  type: string;
  payload: {
    camera_id?: string;
    camera_name?: string;
    event_type?: string;
    severity?: string;
    title?: string;
    timestamp?: string;
    status?: string;
    is_recording?: boolean;
    [key: string]: unknown;
  };
}

interface UseVMSWebSocketOptions {
  autoConnect?: boolean;
  reconnectDelay?: number;
  maxEvents?: number;
}

interface UseVMSWebSocketResult {
  events: VMSWebSocketEvent[];
  connected: boolean;
  connect: () => void;
  disconnect: () => void;
  subscribe: (cameraId: string) => void;
  unsubscribe: (cameraId: string) => void;
  clearEvents: () => void;
}

/**
 * VMS WebSocket hook for real-time events
 */
export function useVMSWebSocket(
  options: UseVMSWebSocketOptions = {},
): UseVMSWebSocketResult {
  const {
    autoConnect = true,
    reconnectDelay = 3000,
    maxEvents = 100,
  } = options;
  
  const [events, setEvents] = useState<VMSWebSocketEvent[]>([]);
  const [connected, setConnected] = useState(false);
  
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const subscriptionsRef = useRef<Set<string>>(new Set());
  
  // Add event to list (with limit)
  const addEvent = useCallback((event: VMSWebSocketEvent) => {
    setEvents(prev => {
      const updated = [event, ...prev];
      return updated.slice(0, maxEvents);
    });
  }, [maxEvents]);
  
  // Connect to WebSocket
  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }
    
    // Build WebSocket URL with token if available
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('token') ||
          localStorage.getItem('access_token') ||
          localStorage.getItem('authToken') ||
          ''
        : '';
    const query = token ? `?token=${encodeURIComponent(token)}` : '';
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${getWsBaseUrl()}/api/vms/ws/events${query}`;
    
    try {
      const ws = new WebSocket(wsUrl);
      
      ws.onopen = () => {
        setConnected(true);
        console.log('VMS WebSocket connected');
        
        // Resubscribe to cameras
        subscriptionsRef.current.forEach(cameraId => {
          ws.send(JSON.stringify({ type: 'subscribe', camera_id: cameraId }));
        });
      };
      
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as VMSWebSocketEvent;
          addEvent(data);
        } catch (err) {
          console.error('Failed to parse WebSocket message:', err);
        }
      };
      
      ws.onclose = (event) => {
        setConnected(false);
        console.log('VMS WebSocket disconnected', event.code);
        
        if (event.code === 1008 || event.code === 4003) {
          console.warn('VMS WebSocket closed with auth policy violation code, stopping reconnect.');
          return;
        }

        // Auto-reconnect
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
        }
        reconnectTimeoutRef.current = window.setTimeout(() => {
          connect();
        }, reconnectDelay);
      };
      
      ws.onerror = (error) => {
        console.error('VMS WebSocket error:', error);
      };
      
      wsRef.current = ws;
      
    } catch (err) {
      console.error('Failed to create WebSocket:', err);
    }
  }, [addEvent, reconnectDelay]);
  
  // Disconnect from WebSocket
  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    
    setConnected(false);
  }, []);
  
  // Subscribe to camera events
  const subscribe = useCallback((cameraId: string) => {
    subscriptionsRef.current.add(cameraId);
    
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'subscribe', camera_id: cameraId }));
    }
  }, []);
  
  // Unsubscribe from camera events
  const unsubscribe = useCallback((cameraId: string) => {
    subscriptionsRef.current.delete(cameraId);
    
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'unsubscribe', camera_id: cameraId }));
    }
  }, []);
  
  // Clear events list
  const clearEvents = useCallback(() => {
    setEvents([]);
  }, []);
  
  // Auto-connect on mount
  useEffect(() => {
    if (autoConnect) {
      connect();
    }
    
    return () => {
      disconnect();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  
  return {
    events,
    connected,
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    clearEvents,
  };
}

export default useVMSWebSocket;
