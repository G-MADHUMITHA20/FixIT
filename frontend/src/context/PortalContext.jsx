import { createContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import realtime from '../services/realtime';

export const PortalContext = createContext();

const DEFAULT_PORTAL_CONFIG = {
  portalName: 'FIXIT',
  portalSubtitle: 'Campus Maintenance Management System',
  portalTagline: 'Report. Track. Resolve.',
  organizationName: 'Campus Facilities & Infrastructure',
  supportEmail: 'support@fixit.campus',
  supportPhone: '',
  adminPortalTitle: 'Admin Operations Center',
  adminPortalDescription: 'Real-time campus maintenance telemetry, safety alerts, and intelligent worker dispatch',
  staffPortalTitle: 'Staff & Student Maintenance Portal',
  staffPortalDescription: 'Submit maintenance requests, track active tickets, and monitor resolution progress',
  technicianPortalTitle: 'Technician Task Dashboard',
  technicianPortalDescription: 'Manage assigned campus maintenance tickets and update work progress',
};

export const PortalProvider = ({ children }) => {
  const [portalConfig, setPortalConfig] = useState(DEFAULT_PORTAL_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);

  const refreshPortalConfig = useCallback(async () => {
    try {
      const res = await api.get('/portal-config');
      if (res.data?.success && res.data.data) {
        setPortalConfig((prev) => ({ ...prev, ...res.data.data }));
      }
    } catch (err) {
      console.error('Failed to fetch portal configuration:', err);
    } finally {
      setConfigLoaded(true);
    }
  }, []);

  useEffect(() => {
    refreshPortalConfig();
    const unsub = realtime.subscribe('portal_config_updated', () => {
      refreshPortalConfig();
    });
    return () => unsub();
  }, [refreshPortalConfig]);

  const savePortalConfig = async (updates) => {
    const res = await api.put('/portal-config', updates);
    if (res.data?.success && res.data.data) {
      setPortalConfig((prev) => ({ ...prev, ...res.data.data }));
    }
    return res.data;
  };

  return (
    <PortalContext.Provider value={{ portalConfig, configLoaded, refreshPortalConfig, savePortalConfig }}>
      {children}
    </PortalContext.Provider>
  );
};
