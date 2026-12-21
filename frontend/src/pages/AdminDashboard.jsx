import { useContext, useEffect, useState, useCallback } from 'react';
import { AuthContext } from '../context/AuthContext';
import { PortalContext } from '../context/PortalContext';
import {
  Shield,
  AlertTriangle,
  CheckCircle,
  Clock,
  MapPin,
  Tag,
  Users,
  Wrench,
  ExternalLink,
  Check,
  X,
  AlertCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import realtime from '../services/realtime';
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

const AdminDashboard = () => {
  const { user } = useContext(AuthContext);
  const { portalConfig } = useContext(PortalContext);
  const [stats, setStats] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [allIssues, setAllIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTechs, setSelectedTechs] = useState({});
  const [manualAssigning, setManualAssigning] = useState({});

  const fetchDashboardData = useCallback(async () => {
    try {
      const [statsRes, workersRes, allIssuesRes] = await Promise.all([
        api.get('/issues/stats'),
        api.get('/admin/technicians'),
        api.get('/issues?sort=newest'),
      ]);
      setStats(statsRes.data.data);
      setWorkers(workersRes.data.data || []);
      setAllIssues(allIssuesRes.data.data || []);
    } catch (err) {
      console.error('Failed to load admin stats:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();

    // Subscribe to realtime updates for instant synchronization
    const unsubCreated = realtime.subscribe('issue_created', () => fetchDashboardData());
    const unsubAssigned = realtime.subscribe('issue_assigned', () => fetchDashboardData());
    const unsubStarted = realtime.subscribe('work_started', () => fetchDashboardData());
    const unsubCompleted = realtime.subscribe('work_completed', () => fetchDashboardData());
    const unsubReopened = realtime.subscribe('issue_reopened', () => fetchDashboardData());
    const unsubUpdated = realtime.subscribe('issue_updated', () => fetchDashboardData());
    const unsubDeleted = realtime.subscribe('issue_deleted', () => fetchDashboardData());
    const unsubWorkerUpdated = realtime.subscribe('worker_updated', () => fetchDashboardData());
    const unsubWorkerCreated = realtime.subscribe('worker_created', () => fetchDashboardData());
    const unsubSafety = realtime.subscribe('safety_alert', () => fetchDashboardData());

    // Periodic poll every 15s as fallback
    const interval = setInterval(fetchDashboardData, 15000);

    return () => {
      unsubCreated();
      unsubAssigned();
      unsubStarted();
      unsubCompleted();
      unsubReopened();
      unsubUpdated();
      unsubDeleted();
      unsubWorkerUpdated();
      unsubWorkerCreated();
      unsubSafety();
      clearInterval(interval);
    };
  }, [fetchDashboardData]);

  // Manual Assignment / Reassignment
  const handleManualAssign = async (issueId) => {
    const techId = selectedTechs[issueId];
    if (!techId) {
      alert('Please select a technician to assign');
      return;
    }

    setManualAssigning((prev) => ({ ...prev, [issueId]: true }));
    try {
      const res = await api.post(`/issues/${issueId}/assign`, {
        technicianId: techId,
      });
      if (res.data.success) {
        alert('Technician assigned successfully');
        setSelectedTechs((prev) => ({ ...prev, [issueId]: '' }));
      }
      fetchDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || 'Manual assignment failed');
    } finally {
      setManualAssigning((prev) => ({ ...prev, [issueId]: false }));
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
        <p>Loading administration metrics and worker status...</p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-danger)' }}>
        <p>Error loading administration statistics. Check backend connection.</p>
      </div>
    );
  }

  const COLORS = [
    'var(--color-primary)',
    'var(--color-success)',
    'var(--color-warning)',
    'var(--color-danger)',
    'var(--color-info)',
  ];
  const STATUS_COLORS = {
    'Pending Assignment': 'var(--color-warning)',
    Pending: 'var(--color-warning)',
    Assigned: 'var(--color-primary)',
    'In Progress': 'var(--color-info)',
    'Work Done': 'var(--color-success)',
    Resolved: 'var(--color-success)',
    Closed: 'var(--color-text-muted)',
  };

  const activeTechnicians = workers.filter((w) => w.isActive && w.availabilityStatus === 'Available');

  return (
    <>
      <div className="page-title flex justify-between items-center" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div className="flex items-center gap-2">
            <Shield size={28} color="var(--color-primary)" />
            <h2 style={{ margin: 0 }}>{portalConfig?.adminPortalTitle || 'Admin Operations Center'}</h2>
          </div>
          <p className="page-subtitle" style={{ margin: '0.25rem 0 0 0' }}>
            {portalConfig?.adminPortalDescription || 'Workload-Balancing Auto-Assignment & Campus Telemetry Dashboard'}
          </p>
        </div>
        <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
          <Link
            to="/admin/technicians"
            className="btn btn-secondary flex items-center gap-2"
            style={{ fontSize: '0.85rem', padding: '0.5rem 0.9rem' }}
          >
            <Users size={16} /> Manage Technicians
          </Link>
          <Link
            to="/admin/settings"
            className="btn btn-secondary flex items-center gap-2"
            style={{ fontSize: '0.85rem', padding: '0.5rem 0.9rem' }}
          >
            <Wrench size={16} /> Portal &amp; Staff Settings
          </Link>
        </div>
      </div>

      {/* Critical Safety & SLA Alerts */}
      {stats.criticalUnresolved && stats.criticalUnresolved.length > 0 && (
        <div
          className="surface-card mb-4"
          style={{
            borderLeft: '4px solid var(--color-danger)',
            backgroundColor: 'color-mix(in srgb, var(--color-danger) 6%, var(--color-surface))',
          }}
        >
          <h3 className="flex items-center gap-2 text-danger" style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem' }}>
            <AlertTriangle size={22} /> Urgent Safety & Critical Complaints ({stats.criticalUnresolved.length})
          </h3>
          <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: 'var(--color-text-secondary)' }}>
            Safety checks flagged these complaints for immediate resolution.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
            {stats.criticalUnresolved.map((issue) => (
              <Link to={`/issues/${issue._id}`} key={issue._id} style={{ textDecoration: 'none', color: 'inherit' }}>
                <div
                  style={{
                    padding: '0.85rem 1rem',
                    background: 'var(--color-surface)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-danger)',
                  }}
                >
                  <div className="flex justify-between items-start mb-1">
                    <h4 style={{ margin: 0, color: 'var(--color-danger)', fontSize: '0.95rem' }}>{issue.title}</h4>
                    <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>CRITICAL</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
                    📍 {issue.location}
                  </p>
                  {issue.safetyHazardReason && (
                    <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.8rem', color: 'var(--color-danger)', fontStyle: 'italic' }}>
                      ⚠️ {issue.safetyHazardReason}
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Top KPIs */}
      <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', color: 'var(--color-text-primary)' }}>
        Key Operational Metrics
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '1.25rem', marginBottom: '2.5rem' }}>
        <div className="surface-card" style={{ borderTop: '4px solid var(--color-text-muted)' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
            Total Complaints
          </h3>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '2rem', fontWeight: 700, color: 'var(--color-text-primary)' }}>
            {stats.total ?? 0}
          </p>
        </div>

        <div className="surface-card" style={{ borderTop: '4px solid var(--color-warning)' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
            Pending
          </h3>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '2rem', fontWeight: 700, color: 'var(--color-warning)' }}>
            {stats.pending ?? 0}
          </p>
        </div>

        <div className="surface-card" style={{ borderTop: '4px solid var(--color-danger)' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
            Unassigned
          </h3>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '2rem', fontWeight: 700, color: 'var(--color-danger)' }}>
            {stats.unassignedCount ?? 0}
          </p>
        </div>

        <div className="surface-card" style={{ borderTop: '4px solid var(--color-primary)' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
            Assigned
          </h3>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '2rem', fontWeight: 700, color: 'var(--color-primary)' }}>
            {stats.assigned ?? 0}
          </p>
        </div>

        <div className="surface-card" style={{ borderTop: '4px solid var(--color-info)' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
            In Progress
          </h3>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '2rem', fontWeight: 700, color: 'var(--color-info)' }}>
            {stats.inProgress ?? 0}
          </p>
        </div>

        <div className="surface-card" style={{ borderTop: '4px solid var(--color-success)' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
            Resolved
          </h3>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '2rem', fontWeight: 700, color: 'var(--color-success)' }}>
            {stats.resolved ?? 0}
          </p>
        </div>

        <div className="surface-card" style={{ borderTop: '4px solid var(--color-info)' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
            Supporting Users
          </h3>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '2rem', fontWeight: 700, color: 'var(--color-info)' }}>
            {stats.totalSupportingUsers ?? 0}
          </p>
        </div>

        <div className="surface-card" style={{ borderTop: '4px solid var(--color-primary)' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
            Available Technicians
          </h3>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '2rem', fontWeight: 700, color: 'var(--color-primary)' }}>
            {stats.availableTechnicians ?? activeTechnicians.length}{' '}
            <span style={{ fontSize: '1rem', fontWeight: 400, color: 'var(--color-text-muted)' }}>
              / {stats.totalTechnicians ?? workers.length}
            </span>
          </p>
        </div>
      </div>

      {/* Unified All Complaints & Technician Reassignment */}
      <div className="mb-4">
        <div className="flex justify-between items-center mb-3" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <div className="flex items-center gap-2">
            <Wrench size={20} color="var(--color-primary)" />
            <h3 style={{ fontSize: '1.15rem', margin: 0, color: 'var(--color-text-primary)' }}>
              Complaint Assignments &amp; Monitoring ({allIssues.length})
            </h3>
          </div>
        </div>

        {allIssues.length === 0 ? (
          <div className="surface-card text-center" style={{ padding: '2rem', color: 'var(--color-text-muted)' }}>
            No complaints have been submitted yet.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1rem' }}>
            {allIssues.map((issue) => {
              const currentTechId = issue.assignedTechnician?._id;
              const isAssigned = Boolean(issue.assignedTechnician);
              const isCompleted = ['Work Done', 'Resolved', 'Closed'].includes(issue.status);
              const eligibleReassign = workers.filter(
                (w) =>
                  w.isActive &&
                  w.availabilityStatus === 'Available' &&
                  (w.activeAssignmentsCount || 0) < (w.maxAssignments || 4) &&
                  w._id !== currentTechId
              );

              return (
                <div
                  key={issue._id}
                  className="surface-card"
                  style={{
                    borderLeft: `4px solid ${isCompleted ? 'var(--color-success)' : isAssigned ? 'var(--color-primary)' : 'var(--color-warning)'}`,
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div className="flex justify-between items-start mb-2" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                        #{issue._id.toString().slice(-6).toUpperCase()}
                      </span>
                      <div className="flex items-center gap-1">
                        <span
                          className="badge"
                          style={{
                            fontSize: '0.72rem',
                            backgroundColor:
                              issue.priority === 'Critical' || issue.priority === 'High'
                                ? 'color-mix(in srgb, var(--color-danger) 15%, var(--color-surface))'
                                : issue.priority === 'Low'
                                ? 'color-mix(in srgb, var(--color-success) 15%, var(--color-surface))'
                                : 'color-mix(in srgb, var(--color-warning) 15%, var(--color-surface))',
                            color:
                              issue.priority === 'Critical' || issue.priority === 'High'
                                ? 'var(--color-danger)'
                                : issue.priority === 'Low'
                                ? 'var(--color-success)'
                                : 'var(--color-warning)',
                          }}
                        >
                          {issue.priority || 'Medium'}
                        </span>
                        <span className={`badge badge-${issue.status.toLowerCase().replace(/\s+/g, '-')}`}>
                          {issue.status}
                        </span>
                      </div>
                    </div>
                    <h4 style={{ margin: '0 0 0.4rem 0', fontSize: '1.05rem', color: 'var(--color-text-primary)' }}>
                      {issue.title}
                    </h4>
                    <p style={{ margin: '0 0 0.6rem 0', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
                      {issue.category} &bull; {issue.location}
                    </p>
                    {issue.reportedBy && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginBottom: '0.5rem' }}>
                        <strong>Reported by:</strong> {issue.reportedBy.name}
                        {issue.reportedBy.email ? ` (${issue.reportedBy.email})` : ''}
                      </div>
                    )}
                    {(issue.supportCount ?? (Array.isArray(issue.supportedBy) ? issue.supportedBy.length : 0)) > 0 && (
                      <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-info)', marginBottom: '0.5rem' }}>
                        1 Original Report &bull; {issue.supportCount ?? issue.supportedBy.length} Supporting User{(issue.supportCount ?? issue.supportedBy.length) > 1 ? 's' : ''}
                      </div>
                    )}
                    <div style={{ fontSize: '0.85rem', padding: '0.5rem 0.7rem', background: 'var(--color-background)', borderRadius: 'var(--radius-sm)', marginBottom: '0.75rem' }}>
                      {isAssigned ? (
                        <>
                          <strong>Assigned Technician:</strong> {issue.assignedTechnician.name}
                          {issue.assignedTechnician.technicianId ? ` (${issue.assignedTechnician.technicianId})` : ''}
                        </>
                      ) : (
                        <>
                          <strong>Assignment Status:</strong>{' '}
                          <span style={{ color: 'var(--color-warning)', fontWeight: 600 }}>Unassigned</span>
                        </>
                      )}
                    </div>
                    {!isAssigned && issue.assignmentFailureReason && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-warning)', background: 'color-mix(in srgb, var(--color-warning) 8%, var(--color-surface))', padding: '0.4rem 0.6rem', borderRadius: 'var(--radius-sm)', marginBottom: '0.75rem' }}>
                        <strong>Notice:</strong> {issue.assignmentFailureReason}
                      </div>
                    )}
                  </div>

                  <div style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {!isCompleted && (
                      <div className="flex items-center gap-1">
                        <select
                          className="form-select"
                          style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem', flex: 1 }}
                          value={selectedTechs[issue._id] || ''}
                          onChange={(e) => setSelectedTechs({ ...selectedTechs, [issue._id]: e.target.value })}
                        >
                          <option value="">Select Technician...</option>
                          {eligibleReassign.length === 0 ? (
                            <option value="" disabled>No eligible technicians available.</option>
                          ) : (
                            eligibleReassign.map((w) => (
                              <option key={w._id} value={w._id}>
                                {w.name} {w.technicianId ? `(${w.technicianId})` : ''} - {w.specialization} ({w.activeAssignmentsCount}/{w.maxAssignments || 4})
                              </option>
                            ))
                          )}
                        </select>
                        <button
                          onClick={() => handleManualAssign(issue._id)}
                          disabled={!selectedTechs[issue._id] || manualAssigning[issue._id]}
                          className="btn btn-primary"
                          style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
                        >
                          {manualAssigning[issue._id] ? 'Saving...' : 'Reassign'}
                        </button>
                      </div>
                    )}
                    <Link
                      to={`/issues/${issue._id}`}
                      className="btn btn-secondary flex items-center gap-1"
                      style={{ fontSize: '0.8rem', padding: '0.35rem 0.6rem', justifyContent: 'center' }}
                    >
                      <ExternalLink size={14} /> View Details
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Analytics Charts */}
      <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', color: 'var(--color-text-primary)' }}>
        Complaint Analytics & Distribution
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem', marginBottom: '2.5rem' }}>
        <div className="surface-card">
          <h3 style={{ margin: '0 0 1.5rem 0', fontSize: '1rem', color: 'var(--color-text-primary)' }}>
            Complaints by Lifecycle Status
          </h3>
          <div style={{ height: '280px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={stats.issuesByStatus} cx="50%" cy="50%" innerRadius={60} outerRadius={95} paddingAngle={5} dataKey="value">
                  {stats.issuesByStatus.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={STATUS_COLORS[entry.name] || COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)', color: 'var(--color-text-primary)' }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card">
          <h3 style={{ margin: '0 0 1.5rem 0', fontSize: '1rem', color: 'var(--color-text-primary)' }}>
            Complaints by Category
          </h3>
          <div style={{ height: '280px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.issuesByCategory}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--color-text-secondary)' }} interval={0} angle={-35} textAnchor="end" height={60} />
                <YAxis tick={{ fill: 'var(--color-text-secondary)' }} />
                <Tooltip cursor={{ fill: 'var(--color-background)' }} contentStyle={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)', color: 'var(--color-text-primary)' }} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} fill="var(--color-primary)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </>
  );
};

export default AdminDashboard;
