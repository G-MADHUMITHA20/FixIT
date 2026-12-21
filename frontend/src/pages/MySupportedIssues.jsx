import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import realtime from '../services/realtime';
import { ThumbsUp, MapPin, Tag, Wrench, Calendar } from 'lucide-react';

const MySupportedIssues = () => {
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchSupportedIssues = useCallback(async () => {
    try {
      const res = await api.get('/issues?supported=true');
      setIssues(res.data.data || []);
    } catch {
      setError('Failed to fetch your supported issues');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSupportedIssues();
    const unsubAssigned = realtime.subscribe('issue_assigned', () => fetchSupportedIssues());
    const unsubStarted = realtime.subscribe('work_started', () => fetchSupportedIssues());
    const unsubCompleted = realtime.subscribe('work_completed', () => fetchSupportedIssues());
    const unsubUpdated = realtime.subscribe('issue_updated', () => fetchSupportedIssues());
    return () => {
      unsubAssigned();
      unsubStarted();
      unsubCompleted();
      unsubUpdated();
    };
  }, [fetchSupportedIssues]);

  return (
    <>
      <div className="page-title flex items-center gap-2">
        <ThumbsUp size={28} color="var(--color-primary)" />
        <h2 style={{ margin: 0 }}>My Supported Issues</h2>
      </div>
      <p className="page-subtitle">
        Existing campus maintenance complaints you chose to support. Track live status and technician progress here.
      </p>

      {error && <div className="alert alert-danger mb-3">{error}</div>}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>
          <p>Loading your supported issues...</p>
        </div>
      ) : issues.length === 0 ? (
        <div className="surface-card text-center" style={{ padding: '4rem 2rem' }}>
          <p style={{ margin: '0 0 1.25rem 0', fontSize: '1.1rem', color: 'var(--color-text-secondary)' }}>
            You are not supporting any existing issues yet.
          </p>
          <Link to="/report-issue" className="btn btn-primary">Report an Issue</Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.25rem' }}>
          {issues.map((issue) => (
            <Link key={issue._id} to={`/issues/${issue._id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="surface-card interactive" style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem', gap: '0.5rem' }}>
                    <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-text-primary)', lineHeight: 1.3 }}>
                      {issue.title}
                    </h3>
                    <span className={`badge badge-${issue.status.toLowerCase().replace(/\s+/g, '-')}`}>
                      {issue.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-muted mb-2" style={{ fontSize: '0.85rem', flexWrap: 'wrap' }}>
                    <span className="flex items-center gap-1"><Tag size={13} /> {issue.category}</span>
                    <span className="flex items-center gap-1"><MapPin size={13} /> {issue.location}</span>
                  </div>

                  <div style={{ fontSize: '0.85rem', padding: '0.5rem 0.7rem', background: 'var(--color-background)', borderRadius: 'var(--radius-sm)', marginTop: '0.75rem' }}>
                    {issue.assignedTechnician ? (
                      <span className="flex items-center gap-1">
                        <Wrench size={14} color="var(--color-primary)" />
                        <strong>Assigned Technician:</strong> {issue.assignedTechnician.name}
                        {issue.assignedTechnician.technicianId ? ` (${issue.assignedTechnician.technicianId})` : ''}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--color-warning)', fontWeight: 600 }}>Pending Assignment</span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                  <span className="flex items-center gap-1">
                    <Calendar size={13} /> {new Date(issue.reportedAt || issue.createdAt).toLocaleDateString()}
                  </span>
                  <span className="badge badge-info" style={{ fontSize: '0.75rem' }}>Supporting</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
};

export default MySupportedIssues;
