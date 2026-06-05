import { useState, useEffect } from 'react';
import { db } from '../../firebase';
import { collection, query, where, getDocs, doc, setDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import { getAuth as getSecondaryAuth, createUserWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../../firebase';
import { Plus, Trash2, Eye, EyeOff } from 'lucide-react';

const AddStaff = () => {
  const { userData } = useAuth();
  const [branches, setBranches] = useState([]);
  const [staffMembers, setStaffMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  // New Staff State
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newStaff, setNewStaff] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    role: 'doctor',
    branchId: '',
    restricted: 'off',
    salary: '',
    loginTime: '09:00',
    logoutTime: '18:00'
  });
  const [showPassword, setShowPassword] = useState(false);
  const [isCreatingStaff, setIsCreatingStaff] = useState(false);

  const fetchBranches = async () => {
    try {
      const snap = await getDocs(collection(db, 'users'));
      const list = [];
      snap.forEach(doc => {
        const d = doc.data();
        if (d.role === 'branch') {
          list.push({ id: doc.id, ...d });
        }
      });
      setBranches(list);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'users'));
      const list = [];
      snap.forEach(doc => {
        const d = doc.data();
        if (['doctor', 'staff', 'receptionist', 'hr'].includes(d.role)) {
          list.push({ id: doc.id, ...d });
        }
      });
      setStaffMembers(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBranches();
    fetchStaff();
  }, []);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    const isDoctorOrHR = ['doctor', 'hr'].includes(newStaff.role);
    const isRestrictedOff = newStaff.restricted === 'off';

    if (!isDoctorOrHR || !isRestrictedOff) {
      if (!newStaff.branchId) {
        alert('Please select a branch');
        return;
      }
    }

    setIsCreatingStaff(true);
    try {
      const branch = newStaff.branchId ? branches.find(b => b.id === newStaff.branchId) : null;
      const isEmailRole = ['staff', 'hr', 'receptionist'].includes(newStaff.role);

      if (isEmailRole) {
        if (!newStaff.email || !newStaff.password) {
          alert('Please enter both Email ID and Password');
          setIsCreatingStaff(false);
          return;
        }

        const secondaryApp = initializeApp(auth.app.options, 'SecondaryApp_HR_Staff');
        const secondaryAuth = getSecondaryAuth(secondaryApp);

        const emailToUse = newStaff.email.toLowerCase().trim();
        const userCredential = await createUserWithEmailAndPassword(secondaryAuth, emailToUse, newStaff.password);
        const newUserId = userCredential.user.uid;

        const displayName = newStaff.role === 'receptionist'
          ? `Receptionist - ${branch?.name || 'Unknown'}`
          : newStaff.name;

        await setDoc(doc(db, 'users', newUserId), {
          name: displayName,
          phone: newStaff.phone ? newStaff.phone.trim() : '',
          email: emailToUse,
          role: newStaff.role,
          branchId: newStaff.branchId || '',
          branchName: branch?.name || (isRestrictedOff ? 'All Branches' : 'Unknown'),
          restricted: !isRestrictedOff,
          status: 'active',
          salary: (newStaff.role === 'hr' && isRestrictedOff) ? 0 : (newStaff.salary ? parseFloat(newStaff.salary) : 0),
          loginTime: isRestrictedOff ? '09:00' : (newStaff.loginTime || '09:00'),
          logoutTime: isRestrictedOff ? '18:00' : (newStaff.logoutTime || '18:00'),
          createdAt: new Date().toISOString()
        });

        await secondaryAuth.signOut();
      } else {
        // Doctor: phone based
        const cleanPhone = newStaff.phone.replace(/\D/g, '').slice(-10);
        await addDoc(collection(db, 'users'), {
          name: newStaff.name,
          phone: cleanPhone,
          role: newStaff.role,
          branchId: newStaff.branchId || '',
          branchName: branch?.name || (isRestrictedOff ? 'All Branches' : 'Unknown'),
          restricted: !isRestrictedOff,
          status: 'active',
          salary: 0,
          loginTime: isRestrictedOff ? '09:00' : (newStaff.loginTime || '09:00'),
          logoutTime: isRestrictedOff ? '18:00' : (newStaff.logoutTime || '18:00'),
          createdAt: new Date().toISOString()
        });
      }

      setShowAddStaff(false);
      setNewStaff({ name: '', phone: '', email: '', password: '', role: 'doctor', branchId: '', restricted: 'off', salary: '', loginTime: '09:00', logoutTime: '18:00' });
      fetchStaff();
      alert('Staff member authorized successfully!');
    } catch (error) {
      console.error('Error authorizing staff:', error);
      alert('Failed to authorize staff: ' + error.message);
    } finally {
      setIsCreatingStaff(false);
    }
  };

  const handleDeleteStaff = async (staffId) => {
    if (window.confirm('Are you sure you want to remove this staff member?')) {
      try {
        await deleteDoc(doc(db, 'users', staffId));
        fetchStaff();
        alert('Staff member removed successfully.');
      } catch (error) {
        console.error('Error removing staff:', error);
        alert('Failed to remove staff.');
      }
    }
  };

  const isDoctorOrHR = ['doctor', 'hr'].includes(newStaff.role);
  const isRestrictedOff = newStaff.restricted === 'off';
  const hideSalaryAndSchedule = isDoctorOrHR && isRestrictedOff;

  return (
    <div className="fade-in">
      <div className="flex-between" style={{ marginBottom: '24px' }}>
        <div>
          <h2>Staff Management</h2>
          <p style={{ color: 'var(--text-muted)' }}>Manage doctor credentials and authorized reception profiles</p>
        </div>
        <button className="btn-primary" onClick={() => setShowAddStaff(true)}>
          <Plus size={16} /> Add Staff Member
        </button>
      </div>

      {loading ? (
        <div className="glass-panel" style={{ padding: '24px', textAlign: 'center' }}>Loading employee directory...</div>
      ) : (
        <div className="table-container glass-panel">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Phone</th>
                <th>Branch</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {staffMembers.map((member) => (
                <tr key={member.id}>
                  <td style={{ fontWeight: 600 }}>{member.name}</td>
                  <td><span className="badge badge-secondary">{member.role?.toUpperCase()}</span></td>
                  <td>{member.phone || 'N/A'}</td>
                  <td>{member.branchName || 'N/A'}</td>
                  <td>
                    <button className="btn-secondary" style={{ color: '#ef4444' }} onClick={() => handleDeleteStaff(member.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showAddStaff && (
        <div className="modal-backdrop" style={{ display: 'flex', position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000, justifyContent: 'center', alignItems: 'center' }}>
          <div className="glass-panel" style={{ width: '600px', padding: '32px', maxHeight: '90%', overflowY: 'auto' }}>
            <div className="flex-between" style={{ marginBottom: '20px' }}>
              <h3>Add Staff Member</h3>
              <button onClick={() => setShowAddStaff(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateStaff}>
              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label className="form-label">Full Name</label>
                <input
                  type="text"
                  className="glass-input"
                  required
                  value={newStaff.name}
                  onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Role</label>
                  <select
                    className="glass-input"
                    value={newStaff.role}
                    onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value, restricted: ['doctor', 'hr'].includes(e.target.value) ? 'off' : 'on' })}
                  >
                    <option value="doctor">Doctor</option>
                    <option value="receptionist">Receptionist</option>
                    <option value="hr">HR Manager</option>
                    <option value="staff">Branch Staff</option>
                  </select>
                </div>
                {isDoctorOrHR && (
                  <div className="form-group">
                    <label className="form-label">Branch Restriction Mode</label>
                    <select
                      className="glass-input"
                      value={newStaff.restricted}
                      onChange={(e) => setNewStaff({ ...newStaff, restricted: e.target.value, branchId: e.target.value === 'off' ? '' : newStaff.branchId })}
                    >
                      <option value="off">Off (Admin - Access All Branches)</option>
                      <option value="on">On (Restrict to Assigned Branch)</option>
                    </select>
                  </div>
                )}
              </div>

              {newStaff.restricted !== 'off' && (
                <div className="form-group" style={{ marginBottom: '12px' }}>
                  <label className="form-label">Branch Assignment</label>
                  <select
                    className="glass-input"
                    value={newStaff.branchId}
                    onChange={(e) => setNewStaff({ ...newStaff, branchId: e.target.value })}
                    required
                  >
                    <option value="">-- Choose Branch --</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {['receptionist', 'hr', 'staff'].includes(newStaff.role) ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '12px' }}>
                  <div className="form-group">
                    <label className="form-label">Email Address</label>
                    <input
                      type="email"
                      className="glass-input"
                      required
                      value={newStaff.email}
                      onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Password</label>
                    <input
                      type="password"
                      className="glass-input"
                      required
                      value={newStaff.password}
                      onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                    />
                  </div>
                </div>
              ) : (
                <div className="form-group" style={{ marginBottom: '12px' }}>
                  <label className="form-label">Doctor Phone (Auth Bypass OTP)</label>
                  <input
                    type="tel"
                    className="glass-input"
                    required
                    placeholder="10-digit mobile"
                    value={newStaff.phone}
                    onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
                  />
                </div>
              )}

              {!hideSalaryAndSchedule && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '12px' }}>
                  <div className="form-group">
                    <label className="form-label">Base Salary (₹)</label>
                    <input
                      type="number"
                      className="glass-input"
                      value={newStaff.salary}
                      onChange={(e) => setNewStaff({ ...newStaff, salary: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Shift Hours</label>
                    <div style={{ display: 'flex', gap: '5px' }}>
                      <input type="text" className="glass-input" placeholder="09:00" value={newStaff.loginTime} onChange={(e) => setNewStaff({ ...newStaff, loginTime: e.target.value })} />
                      <input type="text" className="glass-input" placeholder="18:00" value={newStaff.logoutTime} onChange={(e) => setNewStaff({ ...newStaff, logoutTime: e.target.value })} />
                    </div>
                  </div>
                </div>
              )}

              <button type="submit" className="btn-primary" style={{ width: '100%', marginTop: '12px' }} disabled={isCreatingStaff}>
                {isCreatingStaff ? 'Saving...' : 'Create Employee Profile'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import { useAuth as useAuthOriginal } from '../../contexts/AuthContext';
function useAuth() {
  return useAuthOriginal();
}

import { X } from 'lucide-react';

export default AddStaff;
