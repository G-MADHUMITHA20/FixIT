import { useContext, useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { ThemeContext } from '../context/ThemeContext';
import { PortalContext } from '../context/PortalContext';
import { Sun, Moon, LogOut, ShieldCheck, User, Bell } from 'lucide-react';
import api from '../services/api';
import realtime from '../services/realtime';

const Navbar = () => {
  const { user, logout } = useContext(AuthContext);
  const { theme, toggleTheme } = useContext(ThemeContext);
  const { portalConfig } = useContext(PortalContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setNotifLoading(true);
    setNotifError('');
    try {
      const res = await api.get('/notifications');
      const items = res.data.data || [];
      setNotifications(items);
      setUnreadCount(
        res.data.unreadCount !== undefined
          ? res.data.unreadCount
          : items.filter((n) => !n.isRead).length
      );
    } catch {
      setNotifError('Unable to load notifications.');
    } finally {
      setNotifLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      fetchNotifications();
      const myId = user.id || user._id;
      const unsub = realtime.subscribe('notification', (data) => {
        if (!data?.recipient || data.recipient === myId) {
          fetchNotifications();
        }
      });
      const unsubSafety = realtime.subscribe('safety_alert', () => {
        if (user.role === 'admin') fetchNotifications();
      });
      const unsubFailure = realtime.subscribe('assignment_failed', () => {
        if (user.role === 'admin') fetchNotifications();
      });

      return () => {
        unsub();
        unsubSafety();
        unsubFailure();
      };
    } else {
      setNotifications([]);
      setUnreadCount(0);
    }
  }, [user, fetchNotifications]);

  const handleMarkAsRead = async (notif) => {
    try {
      if (!notif.isRead) {
        const res = await api.put(`/notifications/${notif._id}/read`);
        setNotifications((prev) =>
          prev.map((n) => (n._id === notif._id ? { ...n, isRead: true } : n))
        );
        setUnreadCount(
          res.data?.unreadCount !== undefined
            ? res.data.unreadCount
            : Math.max(0, unreadCount - 1)
        );
      }
      setShowNotifications(false);
      if (notif.issue) {
        navigate(`/issues/${notif.issue}`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await api.put('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      setNotifError('Unable to mark notifications as read.');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path) => {
    return location.pathname === path ? 'active' : '';
  };

  return (
    <header className="app-header">
      <div className="app-header-left">
        <Link to="/" className="app-brand">
          <ShieldCheck size={28} color="var(--color-primary)" />
          <h1>{portalConfig?.portalName || 'FIXIT'}</h1>
        </Link>
        
        {user && (
          <nav className="app-nav">
            {user.role === 'admin' ? (
              <>
                <Link to="/admin-dashboard" className={`app-nav-link ${isActive('/admin-dashboard')}`}>Dashboard</Link>
                <Link to="/public-issues" className={`app-nav-link ${isActive('/public-issues')}`}>All Issues</Link>
                <Link to="/admin/technicians" className={`app-nav-link ${isActive('/admin/technicians')}`}>Technicians</Link>
                <Link to="/admin/settings" className={`app-nav-link ${isActive('/admin/settings')}`}>Portal Settings</Link>
              </>
            ) : user.role === 'technician' ? (
              <>
                <Link to="/technician-dashboard" className={`app-nav-link ${isActive('/technician-dashboard')}`}>Dashboard</Link>
                <Link to="/public-issues" className={`app-nav-link ${isActive('/public-issues')}`}>Campus Issues</Link>
              </>
            ) : (
              <>
                <Link to="/student-dashboard" className={`app-nav-link ${isActive('/student-dashboard')}`}>Dashboard</Link>
                <Link to="/report-issue" className={`app-nav-link ${isActive('/report-issue')}`}>Report Issue</Link>
                <Link to="/my-issues" className={`app-nav-link ${isActive('/my-issues')}`}>My Issues</Link>
                <Link to="/my-supported-issues" className={`app-nav-link ${isActive('/my-supported-issues')}`}>Supported Issues</Link>
                <Link to="/public-issues" className={`app-nav-link ${isActive('/public-issues')}`}>Campus Issues</Link>
              </>
            )}
          </nav>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button onClick={toggleTheme} className="theme-toggle-btn" aria-label="Toggle theme">
          {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
        </button>

        {user && (
          <div style={{ position: 'relative' }}>
            <button 
              onClick={() => setShowNotifications(!showNotifications)}
              className="theme-toggle-btn"
              aria-label="Notifications"
              style={{ position: 'relative', marginLeft: '0.5rem' }}
            >
              <Bell size={20} />
              {unreadCount > 0 && (
                <span style={{
                  position: 'absolute', top: '-4px', right: '-4px', background: 'var(--color-danger)', color: 'white',
                  borderRadius: '999px', minWidth: '18px', height: '18px', padding: '0 4px', fontSize: '10px', display: 'flex',
                  alignItems: 'center', justifyContent: 'center', fontWeight: 'bold'
                }}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
            {showNotifications && (
              <div className="surface-card" style={{
                position: 'absolute', top: '100%', right: 0, marginTop: '0.5rem', width: 'min(360px, 90vw)',
                zIndex: 100, padding: '1rem', boxShadow: '0 10px 25px rgba(0,0,0,0.15)'
              }}>
                <div className="flex justify-between items-center mb-3" style={{ gap: '0.5rem' }}>
                  <h4 style={{ margin: 0 }}>
                    Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                  </h4>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllAsRead}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        color: 'var(--color-primary)',
                        cursor: 'pointer',
                      }}
                    >
                      Mark all as read
                    </button>
                  )}
                </div>

                {notifError && (
                  <div className="alert alert-danger mb-2" style={{ fontSize: '0.8rem', padding: '0.5rem' }}>
                    {notifError}
                  </div>
                )}

                {notifLoading && notifications.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>Loading notifications...</p>
                ) : notifications.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--color-text-muted)', padding: '0.75rem 0' }}>
                    You&apos;re all caught up.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '380px', overflowY: 'auto' }}>
                    {notifications.map((n) => (
                      <div
                        key={n._id}
                        onClick={() => handleMarkAsRead(n)}
                        style={{
                          padding: '0.75rem',
                          background: n.isRead ? 'var(--color-surface)' : 'var(--color-background)',
                          borderRadius: 'var(--radius-sm)',
                          cursor: 'pointer',
                          border: '1px solid var(--color-border)',
                          borderLeft: n.isRead ? '3px solid var(--color-border)' : '3px solid var(--color-primary)',
                          opacity: n.isRead ? 0.78 : 1,
                        }}
                      >
                        <div className="flex justify-between items-start gap-2" style={{ marginBottom: '0.2rem' }}>
                          <p style={{ margin: 0, fontWeight: n.isRead ? 500 : 700, fontSize: '0.88rem', color: 'var(--color-text-primary)' }}>
                            {n.title}
                          </p>
                          {!n.isRead && (
                            <span style={{
                              width: '8px',
                              height: '8px',
                              borderRadius: '50%',
                              backgroundColor: 'var(--color-primary)',
                              flexShrink: 0,
                              marginTop: '5px',
                            }} />
                          )}
                        </div>
                        <p style={{ margin: '0 0 0.3rem 0', fontSize: '0.8rem', color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>
                          {n.message}
                        </p>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                          {new Date(n.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {user && (
          <div className="flex items-center gap-2 ml-4">
            <div className="flex items-center gap-2 mr-2" style={{ textAlign: 'right' }}>
              <div className="flex flex-col" style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>{user.name}</span>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'capitalize' }}>
                  {user.role === 'admin' ? 'Administrator' : user.role}
                </span>
              </div>
              <div style={{ background: 'var(--color-background)', padding: '0.5rem', borderRadius: '50%', border: '1px solid var(--color-border)' }}>
                <User size={18} color="var(--color-text-secondary)" />
              </div>
            </div>
            
            <button onClick={handleLogout} className="btn btn-secondary" style={{ padding: '0.4rem 0.8rem' }}>
              <LogOut size={16} /> <span style={{ fontSize: '0.85rem' }}>Logout</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
};

export default Navbar;
