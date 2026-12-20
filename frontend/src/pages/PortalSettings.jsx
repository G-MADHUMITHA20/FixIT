import { useState, useEffect, useContext, useCallback } from 'react';
import { PortalContext } from '../context/PortalContext';
import api from '../services/api';
import realtime from '../services/realtime';
import { Settings, Save, CheckCircle, AlertCircle, Users, Edit2, X, RefreshCw } from 'lucide-react';

const PortalSettings = () => {
  const { portalConfig, savePortalConfig } = useContext(PortalContext);
  const [form, setForm] = useState({
    portalName: '',
    portalSubtitle: '',
    portalTagline: '',
    organizationName: '',
    supportEmail: '',
    supportPhone: '',
    adminPortalTitle: '',
    adminPortalDescription: '',
    staffPortalTitle: '',
    staffPortalDescription: '',
    technicianPortalTitle: '',
    technicianPortalDescription: '',
  });
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [saveMessage, setSaveMessage] = useState('');

  // Staff directory state
  const [staffList, setStaffList] = useState([]);
  const [editingStaff, setEditingStaff] = useState(null);
  const [staffForm, setStaffForm] = useState({ name: '', email: '', department: '', phone: '', isActive: true });
  const [staffSaveState, setStaffSaveState] = useState('idle');
  const [staffMessage, setStaffMessage] = useState('');

  useEffect(() => {
    if (portalConfig) {
      setForm({
        portalName: portalConfig.portalName || '',
        portalSubtitle: portalConfig.portalSubtitle || '',
        portalTagline: portalConfig.portalTagline || '',
        organizationName: portalConfig.organizationName || '',
        supportEmail: portalConfig.supportEmail || '',
        supportPhone: portalConfig.supportPhone || '',
        adminPortalTitle: portalConfig.adminPortalTitle || '',
        adminPortalDescription: portalConfig.adminPortalDescription || '',
        staffPortalTitle: portalConfig.staffPortalTitle || '',
        staffPortalDescription: portalConfig.staffPortalDescription || '',
        technicianPortalTitle: portalConfig.technicianPortalTitle || '',
        technicianPortalDescription: portalConfig.technicianPortalDescription || '',
      });
    }
  }, [portalConfig]);

  const fetchStaff = useCallback(async () => {
    try {
      const res = await api.get('/admin/staff');
      setStaffList(res.data?.data || []);
    } catch (err) {
      console.error('Failed to load staff accounts:', err);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
    const unsub = realtime.subscribe('staff_updated', () => fetchStaff());
    return () => unsub();
  }, [fetchStaff]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSaveState('saving');
    setSaveMessage('');
    try {
      await savePortalConfig(form);
      setSaveState('saved');
      setSaveMessage('All portal settings saved to MongoDB.');
    } catch (err) {
      setSaveState('error');
      setSaveMessage(err.response?.data?.message || 'Failed to save portal settings');
    }
  };

  const openEditStaff = (staff) => {
    setEditingStaff(staff);
    setStaffForm({
      name: staff.name || '',
      email: staff.email || '',
      department: staff.department || '',
      phone: staff.phone || '',
      isActive: staff.isActive !== false,
    });
    setStaffSaveState('idle');
    setStaffMessage('');
  };

  const handleSaveStaff = async (e) => {
    e.preventDefault();
    if (!editingStaff) return;
    setStaffSaveState('saving');
    setStaffMessage('');
    try {
      await api.put(`/admin/staff/${editingStaff._id}`, staffForm);
      setStaffSaveState('saved');
      setStaffMessage(`Saved ${staffForm.name} to MongoDB.`);
      setEditingStaff(null);
      fetchStaff();
    } catch (err) {
      setStaffSaveState('error');
      setStaffMessage(err.response?.data?.message || 'Failed to update staff record');
    }
  };

  return (
    <div style={{ maxWidth: '1040px', margin: '0 auto' }}>
      <div className="page-title flex items-center gap-2 mb-4">
        <Settings size={28} color="var(--color-primary)" />
        <div>
          <h2 style={{ margin: 0 }}>Portal &amp; Staff Settings</h2>
          <p className="page-subtitle" style={{ margin: 0 }}>
            Edit official portal branding, headings, contact details, and staff accounts (saved to MongoDB)
          </p>
        </div>
      </div>

      {/* Portal Configuration Form */}
      <div className="surface-card mb-4">
        <div className="flex justify-between items-center mb-3">
          <h3 style={{ margin: 0 }}>Official Portal Content &amp; Contact Information</h3>
          {saveState === 'saving' && (
            <span className="badge badge-info flex items-center gap-1">
              <RefreshCw size={12} /> Saving...
            </span>
          )}
          {saveState === 'saved' && (
            <span className="badge badge-success flex items-center gap-1">
              <CheckCircle size={12} /> Saved to MongoDB
            </span>
          )}
          {saveState === 'error' && (
            <span className="badge badge-danger flex items-center gap-1">
              <AlertCircle size={12} /> Save Failed
            </span>
          )}
        </div>

        {saveMessage && (
          <div className={`alert ${saveState === 'error' ? 'alert-danger' : 'alert-success'} mb-3`}>
            {saveMessage}
          </div>
        )}

        <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Portal Name</label>
              <input
                type="text"
                className="form-input"
                value={form.portalName}
                onChange={(e) => setForm({ ...form, portalName: e.target.value })}
                required
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Portal Subtitle</label>
              <input
                type="text"
                className="form-input"
                value={form.portalSubtitle}
                onChange={(e) => setForm({ ...form, portalSubtitle: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Portal Tagline</label>
              <input
                type="text"
                className="form-input"
                value={form.portalTagline}
                onChange={(e) => setForm({ ...form, portalTagline: e.target.value })}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Organization / Department Name</label>
              <input
                type="text"
                className="form-input"
                value={form.organizationName}
                onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                required
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Support Email</label>
              <input
                type="email"
                className="form-input"
                value={form.supportEmail}
                onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Support Phone</label>
              <input
                type="text"
                className="form-input"
                placeholder="Enter support contact number"
                value={form.supportPhone}
                onChange={(e) => setForm({ ...form, supportPhone: e.target.value })}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Admin Portal Heading</label>
              <input
                type="text"
                className="form-input"
                value={form.adminPortalTitle}
                onChange={(e) => setForm({ ...form, adminPortalTitle: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Admin Portal Description</label>
              <input
                type="text"
                className="form-input"
                value={form.adminPortalDescription}
                onChange={(e) => setForm({ ...form, adminPortalDescription: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Staff &amp; Student Portal Heading</label>
              <input
                type="text"
                className="form-input"
                value={form.staffPortalTitle}
                onChange={(e) => setForm({ ...form, staffPortalTitle: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Staff &amp; Student Portal Description</label>
              <input
                type="text"
                className="form-input"
                value={form.staffPortalDescription}
                onChange={(e) => setForm({ ...form, staffPortalDescription: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Technician Portal Heading</label>
              <input
                type="text"
                className="form-input"
                value={form.technicianPortalTitle}
                onChange={(e) => setForm({ ...form, technicianPortalTitle: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Technician Portal Description</label>
              <input
                type="text"
                className="form-input"
                value={form.technicianPortalDescription}
                onChange={(e) => setForm({ ...form, technicianPortalDescription: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saveState === 'saving'} className="btn btn-primary flex items-center gap-1">
              <Save size={16} /> {saveState === 'saving' ? 'Saving...' : 'Save Portal Settings'}
            </button>
          </div>
        </form>
      </div>

      {/* Staff Directory */}
      <div className="surface-card">
        <div className="flex justify-between items-center mb-3">
          <h3 className="flex items-center gap-2" style={{ margin: 0 }}>
            <Users size={20} color="var(--color-primary)" /> Staff Accounts ({staffList.length})
          </h3>
          {staffSaveState === 'saved' && (
            <span className="badge badge-success flex items-center gap-1">
              <CheckCircle size={12} /> {staffMessage}
            </span>
          )}
          {staffSaveState === 'error' && (
            <span className="badge badge-danger flex items-center gap-1">
              <AlertCircle size={12} /> {staffMessage}
            </span>
          )}
        </div>

        <div className="table-container">
          <table className="app-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Department</th>
                <th>Phone</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {staffList.map((s) => (
                <tr key={s._id}>
                  <td><strong>{s.name}</strong></td>
                  <td>{s.email}</td>
                  <td>{s.department || '—'}</td>
                  <td>{s.phone || '—'}</td>
                  <td>
                    <button
                      onClick={() => openEditStaff(s)}
                      className="btn btn-secondary flex items-center gap-1"
                      style={{ fontSize: '0.78rem', padding: '0.3rem 0.6rem' }}
                    >
                      <Edit2 size={13} /> Edit
                    </button>
                  </td>
                </tr>
              ))}
              {staffList.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', color: 'var(--color-text-muted)' }}>
                    No staff accounts found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Staff Modal */}
      {editingStaff && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div className="surface-card" style={{ maxWidth: '460px', width: '100%' }}>
            <div className="flex justify-between items-center mb-3">
              <h3 style={{ margin: 0 }}>Edit Staff Account</h3>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>

            {staffSaveState === 'error' && staffMessage && (
              <div className="alert alert-danger mb-3">{staffMessage}</div>
            )}

            <form onSubmit={handleSaveStaff} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Full Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Email Address</label>
                <input
                  type="email"
                  className="form-input"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  required
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Department</label>
                <input
                  type="text"
                  className="form-input"
                  value={staffForm.department}
                  onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })}
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Phone</label>
                <input
                  type="text"
                  className="form-input"
                  value={staffForm.phone}
                  onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                />
              </div>
              <div className="flex justify-end gap-2 mt-2">
                <button type="button" onClick={() => setEditingStaff(null)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={staffSaveState === 'saving'} className="btn btn-primary">
                  {staffSaveState === 'saving' ? 'Saving...' : 'Save Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PortalSettings;
