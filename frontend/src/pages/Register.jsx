import { useState, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { PortalContext } from '../context/PortalContext';
import { ShieldCheck, UserPlus } from 'lucide-react';

const Register = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  
  const { register } = useContext(AuthContext);
  const { portalConfig } = useContext(PortalContext);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    if (password !== confirmPassword) {
      return setError('Passwords do not match');
    }

    setLoading(true);
    
    try {
      const user = await register(name, email, password, confirmPassword);
      if (user.role === 'admin') {
        navigate('/admin-dashboard');
      } else {
        navigate('/student-dashboard');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '80vh', alignItems: 'center', justifyContent: 'center' }}>
      <div className="surface-card" style={{ display: 'flex', overflow: 'hidden', padding: 0, maxWidth: '900px', width: '100%', minHeight: '550px' }}>
        
        {/* Left Side: Branding */}
        <div style={{ flex: 1, backgroundColor: 'var(--color-primary)', color: '#fff', padding: '3rem', display: 'flex', flexDirection: 'column', justifyContent: 'center', position: 'relative' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.1, backgroundImage: 'radial-gradient(circle at center, #ffffff 1px, transparent 1px)', backgroundSize: '20px 20px' }}></div>
          
          <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
              <ShieldCheck size={48} color="#fff" />
              <h1 style={{ margin: 0, fontSize: '2.5rem', color: '#fff', letterSpacing: '-0.025em' }}>{portalConfig?.portalName || 'FIXIT'}</h1>
            </div>
            
            <h2 style={{ fontSize: '1.5rem', fontWeight: 500, margin: '0 0 1rem 0', color: '#e2e8f0', lineHeight: 1.4 }}>
              {portalConfig?.portalSubtitle || 'Campus Maintenance Management System'}
            </h2>
            
            <div style={{ width: '40px', height: '4px', backgroundColor: '#60a5fa', marginBottom: '1.5rem' }}></div>
            
            <p style={{ fontSize: '1.1rem', color: '#cbd5e1', margin: 0, fontWeight: 400 }}>
              Join the platform to report and track issues across the campus.
            </p>
          </div>
        </div>

        {/* Right Side: Form */}
        <div style={{ flex: 1, padding: '3rem', display: 'flex', flexDirection: 'column', justifyContent: 'center', backgroundColor: 'var(--color-surface)' }}>
          <div style={{ maxWidth: '360px', width: '100%', margin: '0 auto' }}>
            <h2 style={{ margin: '0 0 0.5rem 0', color: 'var(--color-text-primary)' }}>Create an Account</h2>
            <p style={{ margin: '0 0 1.5rem 0', color: 'var(--color-text-secondary)', fontSize: '0.95rem' }}>Register with your campus email address.</p>
            
            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}
            
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" htmlFor="name">Full Name</label>
                <input
                  id="name"
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="form-input"
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" htmlFor="email">Email Address</label>
                <input
                  id="email"
                  type="email"
                  placeholder="Enter your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="form-input"
                />
              </div>
              
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  placeholder="Min 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength="6"
                  className="form-input"
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" htmlFor="confirmPassword">Confirm Password</label>
                <input
                  id="confirmPassword"
                  type="password"
                  placeholder="Min 6 characters"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength="6"
                  className="form-input"
                />
              </div>
              
              <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: '100%', padding: '0.75rem', marginTop: '0.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{loading ? 'Creating account...' : 'Register'}</span>
                {!loading && <UserPlus size={18} />}
              </button>
            </form>
            
            <div style={{ marginTop: '2rem', textAlign: 'center', paddingTop: '1.5rem', borderTop: '1px solid var(--color-border)' }}>
              <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--color-text-secondary)' }}>
                Already have an account? <Link to="/login" style={{ fontWeight: 500 }}>Sign In</Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
