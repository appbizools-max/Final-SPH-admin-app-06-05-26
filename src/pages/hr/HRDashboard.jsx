import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db } from '../../firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import {
  LogOut, Users, Plus, FileText, Briefcase, Calendar, Clock, Target,
  ChevronLeft, ChevronRight, Menu, UserCheck
} from 'lucide-react';
import logo from '../../assets/SPH ADMIN.png';

// Import sub-components
import LeaveApprovals from './LeaveApprovals';
import SalaryManagement from './SalaryManagement';
import AddStaff from './AddStaff';

const HRDashboard = () => {
  const { userData } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('leaves'); // leaves, salary, staff
  const [isCollapsed, setIsCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === 'true');
  function toggleSidebar() {
    const nextVal = !isCollapsed;
    setIsCollapsed(nextVal);
    localStorage.setItem('sidebar-collapsed', String(nextVal));
  }

  function handleLogout() {
    signOut(auth);
  }

  return (
    <div className="app-container">
      {/* Sidebar */}
      <aside className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'center' : 'space-between',
          gap: '8px',
          padding: '16px',
          borderBottom: '1px solid rgba(0, 0, 0, 0.1)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
            <img src={logo} alt="Logo" style={{ height: isCollapsed ? '35px' : '40px', transition: 'all 0.3s ease' }} />
            {!isCollapsed && (
              <span style={{
                color: 'var(--primary-color)',
                fontWeight: '700',
                fontSize: '0.85rem',
                whiteSpace: 'nowrap'
              }}>
                SPH HR Portal
              </span>
            )}
          </div>
          <button
            onClick={toggleSidebar}
            style={{
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              padding: '4px',
              color: 'var(--primary-color)'
            }}
          >
            {isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(0, 0, 0, 0.05)' }}>
          {!isCollapsed && (
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              HR: {userData?.name || 'Manager'}
            </p>
          )}
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, marginTop: '20px' }}>
          {/* Internal Dashboard Tabs */}
          <button
            onClick={() => setActiveTab('leaves')}
            className={`sidebar-btn ${activeTab === 'leaves' ? 'active' : ''}`}
            style={{ border: 'none', background: 'transparent', display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', color: '#fff', cursor: 'pointer', textAlign: 'left', fontSize: '13px' }}
          >
            <Calendar size={16} />
            <span className="sidebar-text">Leave Requests</span>
          </button>

          <button
            onClick={() => setActiveTab('salary')}
            className={`sidebar-btn ${activeTab === 'salary' ? 'active' : ''}`}
            style={{ border: 'none', background: 'transparent', display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', color: '#fff', cursor: 'pointer', textAlign: 'left', fontSize: '13px' }}
          >
            <Briefcase size={16} />
            <span className="sidebar-text">Salary & Payroll</span>
          </button>

          <button
            onClick={() => setActiveTab('staff')}
            className={`sidebar-btn ${activeTab === 'staff' ? 'active' : ''}`}
            style={{ border: 'none', background: 'transparent', display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', color: '#fff', cursor: 'pointer', textAlign: 'left', fontSize: '13px' }}
          >
            <UserCheck size={16} />
            <span className="sidebar-text">Add Staff & Doctors</span>
          </button>

          {/* Divider */}
          <div style={{ height: '1px', background: 'rgba(255, 255, 255, 0.1)', margin: '8px 16px' }} />

          {/* External Navigation Links */}
          <Link
            to="/attendance"
            style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', textDecoration: 'none', fontSize: '13px' }}
          >
            <Clock size={16} />
            <span className="sidebar-text">Daily Attendance</span>
          </Link>

          <Link
            to="/working-hours"
            style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', textDecoration: 'none', fontSize: '13px' }}
          >
            <Clock size={16} />
            <span className="sidebar-text">Staff Working Hours</span>
          </Link>

          <Link
            to="/targets"
            style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', textDecoration: 'none', fontSize: '13px' }}
          >
            <Target size={16} />
            <span className="sidebar-text">Target Tracking</span>
          </Link>
        </nav>

        <button
          onClick={handleLogout}
          style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', color: '#fca5a5', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: '13px', marginTop: 'auto' }}
        >
          <LogOut size={16} />
          <span className="sidebar-text">Sign Out</span>
        </button>
      </aside>

      {/* Main Content Area */}
      <main className="main-content">
        {activeTab === 'leaves' && <LeaveApprovals />}
        {activeTab === 'salary' && <SalaryManagement />}
        {activeTab === 'staff' && <AddStaff />}
      </main>
    </div>
  );
};

export default HRDashboard;
