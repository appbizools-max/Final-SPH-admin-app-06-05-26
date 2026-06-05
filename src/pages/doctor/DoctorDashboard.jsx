import { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../../firebase';
import { signOut } from 'firebase/auth';
import {
  collection, query, where, getDocs, doc, updateDoc, onSnapshot,
  serverTimestamp, addDoc, getDoc
} from 'firebase/firestore';
import {
  Clock, Play, Eye, Users, LogOut, ChevronLeft, ChevronRight,
  Calendar, FileText, Briefcase, Plus, Search, X, Check, Bell, Award, User
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import logo from '../../assets/SPH ADMIN.png';
import PackageMembers from '../reception/PackageMembers';

const DoctorDashboard = () => {
  const { user, userData } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard'); // dashboard, queue, patients, packages, leave, attendance, payslips, notifications
  const [isCollapsed, setIsCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === 'true');

  const normalizeDateToYYYYMMDD = (dateStr) => {
    if (!dateStr) return '';
    if (dateStr.seconds) {
      const d = new Date(dateStr.seconds * 1000);
      return d.toISOString().split('T')[0];
    }
    if (typeof dateStr !== 'string') {
      try {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) {
          return d.toISOString().split('T')[0];
        }
      } catch (e) { }
      return '';
    }
    if (dateStr.includes('T')) return dateStr.split('T')[0];
    if (dateStr.includes('/')) {
      const parts = dateStr.split('/');
      if (parts.length === 3 && parts[2].length === 4) {
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
    if (dateStr.includes('-')) {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        if (parts[0].length === 4) return dateStr;
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
    try {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        return d.toISOString().split('T')[0];
      }
    } catch (e) { }
    return dateStr;
  };

  // Queue state
  const [patientsLoading, setPatientsLoading] = useState(true);
  const [allDoctorPatients, setAllDoctorPatients] = useState([]);
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(new Date());

  const todayPatients = useMemo(() => {
    const localDate = new Date();
    const offset = localDate.getTimezoneOffset();
    const adjustedDate = new Date(localDate.getTime() - (offset * 60 * 1000));
    const todayStrYYYYMMDD = adjustedDate.toISOString().split('T')[0]; // "2026-06-01"

    const day = String(localDate.getDate()).padStart(2, '0');
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    const year = localDate.getFullYear();
    const todayStrDDMMYYYY = `${day}/${month}/${year}`;

    const filtered = allDoctorPatients.filter(p => {
      if (!p.appointmentDate) return false;
      const apptDateStr = String(p.appointmentDate).trim();
      return apptDateStr === todayStrYYYYMMDD || apptDateStr === todayStrDDMMYYYY;
    });

    filtered.sort((a, b) => {
      const order = { 'in-consultation': 1, 'waiting': 2, 'booked': 3, 'completed': 4, 'done': 4 };
      return (order[a.status] || 9) - (order[b.status] || 9);
    });

    return filtered;
  }, [allDoctorPatients]);

  const selectedDayPatients = useMemo(() => {
    const selYYYY = selectedCalendarDate.getFullYear();
    const selMM = String(selectedCalendarDate.getMonth() + 1).padStart(2, '0');
    const selDD = String(selectedCalendarDate.getDate()).padStart(2, '0');
    const selDateStrYYYYMMDD = `${selYYYY}-${selMM}-${selDD}`;
    const selDateStrDDMMYYYY = `${selDD}/${selMM}/${selYYYY}`;

    const filtered = allDoctorPatients.filter(p => {
      if (!p.appointmentDate) return false;
      const apptDateStr = String(p.appointmentDate).trim();
      return apptDateStr === selDateStrYYYYMMDD || apptDateStr === selDateStrDDMMYYYY;
    });

    filtered.sort((a, b) => {
      const order = { 'in-consultation': 1, 'waiting': 2, 'booked': 3, 'completed': 4, 'done': 4 };
      return (order[a.status] || 9) - (order[b.status] || 9);
    });

    return filtered;
  }, [allDoctorPatients, selectedCalendarDate]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [prescriptionText, setPrescriptionText] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpInterval, setFollowUpInterval] = useState('15 days');
  const [submitting, setSubmitting] = useState(false);

  // Global Patients Directory
  const [patientsList, setPatientsList] = useState([]);
  const [patientSearch, setPatientSearch] = useState('');

  // Doctor Leave States
  const [leaveForm, setLeaveForm] = useState({ category: 'Casual', startDate: '', endDate: '', reason: '' });
  const [leaveList, setLeaveList] = useState([]);
  const [submittingLeave, setSubmittingLeave] = useState(false);

  // Doctor Attendance States
  const [attendanceLogs, setAttendanceLogs] = useState([]);

  // Doctor Payslip States
  const [payslips, setPayslips] = useState([]);

  // Notifications
  const [notifications, setNotifications] = useState([]);

  const toggleSidebar = () => {
    const nextVal = !isCollapsed;
    setIsCollapsed(nextVal);
    localStorage.setItem('sidebar-collapsed', String(nextVal));
  };

  const handleLogout = () => {
    signOut(auth);
  };

  const normalizeDoctorName = (name) => {
    if (!name) return '';
    return name
      .toLowerCase()
      .replace(/^dr\.\s*/i, '')
      .replace(/^dr\s*/i, '')
      .replace(/\./g, '')
      .replace(/\s+/g, '')
      .trim();
  };

  useEffect(() => {
    if (!userData) return;
    setPatientsLoading(true);

    // 1. Live Consultation Queue listener (including booked paid appointments)
    const q = query(
      collection(db, 'patients'),
      where('status', 'in', ['booked', 'waiting', 'in-consultation', 'completed', 'done'])
    );

    const unsubscribeQueue = onSnapshot(q, (snapshot) => {
      const list = [];
      const docNorm = normalizeDoctorName(userData.name || '');
      snapshot.forEach(doc => {
        const p = doc.data();
        const patDocNorm = normalizeDoctorName(p.doctor || '');
        const isMine = patDocNorm && docNorm && (
          patDocNorm.includes(docNorm) || docNorm.includes(patDocNorm)
        );
        if (isMine) {
          // Bypassing booked but unpaid appointments
          if (p.status === 'booked' && p.paymentStatus !== 'paid') {
            return;
          }
          list.push({ id: doc.id, ...p });
        }
      });

      setAllDoctorPatients(list);
      setPatientsLoading(false);
    });

    // 2. Patient Directory real-time listener
    const qAllPat = query(collection(db, 'patients'));
    const unsubscribeAllPat = onSnapshot(qAllPat, (snap) => {
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      setPatientsList(list);
    });

    // 3. My Leaves listener
    const qLeaves = query(collection(db, 'leave_requests'), where('userId', '==', user.uid));
    const unsubscribeLeaves = onSnapshot(qLeaves, (snap) => {
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      setLeaveList(list);
    });

    // 4. My Attendance Logs
    const qLogs = query(collection(db, 'activity_logs'), where('userId', '==', user.uid));
    const unsubscribeLogs = onSnapshot(qLogs, (snap) => {
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));
      setAttendanceLogs(list);
    });

    // 5. My Payslips
    const qPay = query(collection(db, 'salaries'), where('staffId', '==', user.uid));
    const unsubscribePay = onSnapshot(qPay, (snap) => {
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      setPayslips(list);
    });

    // 6. Notifications
    const qNotif = query(collection(db, 'notifications'), where('userId', '==', user.uid));
    const unsubscribeNotif = onSnapshot(qNotif, (snap) => {
      const list = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setNotifications(list);
    });

    return () => {
      unsubscribeQueue();
      unsubscribeAllPat();
      unsubscribeLeaves();
      unsubscribeLogs();
      unsubscribePay();
      unsubscribeNotif();
    };
  }, [userData]);

  const handleStartConsultation = async (patientId) => {
    try {
      await updateDoc(doc(db, 'patients', patientId), {
        status: 'in-consultation'
      });
    } catch (e) {
      alert('Failed to start consultation');
    }
  };

  const handleOpenPrescribeModal = (patient) => {
    setSelectedPatient(patient);
    setPrescriptionText('');
    setFollowUpDate('');
    setFollowUpInterval('15 days');
  };

  const handleSavePrescription = async (e) => {
    e.preventDefault();
    if (!prescriptionText.trim()) {
      alert('Please write prescription notes.');
      return;
    }
    setSubmitting(true);
    try {
      await updateDoc(doc(db, 'patients', selectedPatient.id), {
        status: 'completed',
        subject: selectedPatient.complaint || selectedPatient.subject || 'Consultation',
        followUpDate: followUpDate || '',
        followUpInterval: followUpInterval,
        prescriptionNotes: prescriptionText,
        prescribedAt: serverTimestamp()
      });

      await addDoc(collection(db, 'patient_list'), {
        patientId: selectedPatient.id,
        fullName: selectedPatient.fullName || 'Patient',
        phone: selectedPatient.phone || '',
        email: selectedPatient.email || '',
        regId: selectedPatient.registrationId || '',
        doctor: userData?.name || 'Doctor',
        branchId: selectedPatient.branchId || userData?.branchId || 'KPHB',
        branchName: selectedPatient.branchName || userData?.branchName || 'KPHB Branch',
        status: 'completed',
        followUpDate: followUpDate || '',
        followUpInterval: followUpInterval,
        prescriptionNotes: prescriptionText,
        createdAt: serverTimestamp()
      });

      await addDoc(collection(db, 'medicine_requests'), {
        patientId: selectedPatient.id,
        patientName: selectedPatient.fullName,
        phone: selectedPatient.phone || '',
        doctorName: userData?.name || 'Doctor',
        branchId: selectedPatient.branchId || userData?.branchId || 'KPHB',
        branchName: selectedPatient.branchName || userData?.branchName || 'KPHB Branch',
        subject: selectedPatient.complaint || selectedPatient.subject || 'Consultation',
        status: 'pending',
        requestedAt: serverTimestamp(),
        medicines: [
          { name: 'NASH sulph', timing: 'morning medicine' },
          { name: 'BOGER phos', timing: 'evening medicine' },
          { name: 'SAC LAC', timing: 'drops' }
        ]
      });

      alert('Prescription submitted successfully! Sent to receptionist counter.');
      setSelectedPatient(null);
    } catch (e) {
      alert('Failed to submit prescription: ' + e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyLeave = async (e) => {
    e.preventDefault();
    if (!leaveForm.reason.trim()) {
      alert('Please fill out the reason for leave.');
      return;
    }
    setSubmittingLeave(true);
    try {
      await addDoc(collection(db, 'leave_requests'), {
        userId: user.uid,
        staffName: userData?.name || 'Doctor',
        staffRole: 'doctor',
        branchId: userData?.branchId || 'KPHB',
        branchName: userData?.branchName || 'KPHB Branch',
        category: leaveForm.category,
        leaveType: leaveForm.category,
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
        reason: leaveForm.reason,
        status: 'pending',
        createdAt: new Date().toISOString()
      });
      alert('Leave request submitted successfully.');
      setLeaveForm({ category: 'Casual', startDate: '', endDate: '', reason: '' });
    } catch (err) {
      alert('Error submitting leave: ' + err.message);
    } finally {
      setSubmittingLeave(false);
    }
  };

  const filteredPatientsList = patientsList.filter(p => {
    const q = patientSearch.toLowerCase().trim();
    if (!q) return true;
    return p.fullName?.toLowerCase().includes(q) || p.phone?.includes(q);
  });

  const activeQueue = todayPatients.filter(p => p.status === 'booked' || p.status === 'waiting' || p.status === 'in-consultation');
  const completedQueue = todayPatients.filter(p => p.status === 'completed' || p.status === 'done');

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
                SPH Doctor Portal
              </span>
            )}
          </div>
          <button onClick={toggleSidebar} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '4px', color: 'var(--primary-color)' }}>
            {isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(0, 0, 0, 0.05)' }}>
          {!isCollapsed && (
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              {userData?.name || 'Physician'}
            </p>
          )}
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, marginTop: '20px' }}>
          <button onClick={() => setActiveTab('dashboard')} className={`sidebar-btn ${activeTab === 'dashboard' ? 'active' : ''}`}>
            <Calendar size={16} />
            <span className="sidebar-text">Dashboard</span>
          </button>

          <button onClick={() => setActiveTab('queue')} className={`sidebar-btn ${activeTab === 'queue' ? 'active' : ''}`}>
            <Clock size={16} />
            <span className="sidebar-text">Consultation Queue</span>
          </button>

          <button onClick={() => setActiveTab('patients')} className={`sidebar-btn ${activeTab === 'patients' ? 'active' : ''}`}>
            <Users size={16} />
            <span className="sidebar-text">Patient Directory</span>
          </button>

          <button onClick={() => setActiveTab('packages')} className={`sidebar-btn ${activeTab === 'packages' ? 'active' : ''}`}>
            <Award size={16} />
            <span className="sidebar-text">Package Members</span>
          </button>

          <button onClick={() => setActiveTab('leave')} className={`sidebar-btn ${activeTab === 'leave' ? 'active' : ''}`}>
            <Calendar size={16} />
            <span className="sidebar-text">Apply Leave</span>
          </button>

          <button onClick={() => setActiveTab('attendance')} className={`sidebar-btn ${activeTab === 'attendance' ? 'active' : ''}`}>
            <Clock size={16} />
            <span className="sidebar-text">My Attendance</span>
          </button>

          <button onClick={() => setActiveTab('payslips')} className={`sidebar-btn ${activeTab === 'payslips' ? 'active' : ''}`}>
            <Briefcase size={16} />
            <span className="sidebar-text">My Payslips</span>
          </button>

          <button onClick={() => setActiveTab('notifications')} className={`sidebar-btn ${activeTab === 'notifications' ? 'active' : ''}`}>
            <Bell size={16} />
            <span className="sidebar-text">Notifications ({notifications.length})</span>
          </button>
        </nav>

        <button onClick={handleLogout} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', color: '#fca5a5', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: '13px', marginTop: 'auto' }}>
          <LogOut size={16} />
          <span className="sidebar-text">Sign Out</span>
        </button>
      </aside>

      {/* Main Content Area */}
      <main className="main-content">
        {/* TAB 0: DASHBOARD */}
        {activeTab === 'dashboard' && (() => {
          // Date helpers
          const localToday = new Date();
          const localTodayStrYYYYMMDD = localToday.toISOString().split('T')[0];

          // Calendar calculations
          const handlePrevMonth = () => {
            setCalendarDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
          };

          const handleNextMonth = () => {
            setCalendarDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
          };

          const getDaysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
          const getFirstDayOfMonth = (year, month) => new Date(year, month, 1).getDay();

          const renderCalendar = () => {
            const year = calendarDate.getFullYear();
            const month = calendarDate.getMonth();
            const daysInMonth = getDaysInMonth(year, month);
            const firstDay = getFirstDayOfMonth(year, month);
            const days = [];

            // Padding days from previous month
            for (let i = 0; i < firstDay; i++) {
              days.push(<div key={`pad-${i}`} style={{ width: '40px', height: '40px' }} />);
            }

            // Current month days
            for (let dNum = 1; dNum <= daysInMonth; dNum++) {
              const dateVal = new Date(year, month, dNum);
              const isToday = dateVal.toDateString() === new Date().toDateString();
              const isSelected = dateVal.toDateString() === selectedCalendarDate.toDateString();

              // Has appointments
              const dYYYY = dateVal.getFullYear();
              const dMM = String(dateVal.getMonth() + 1).padStart(2, '0');
              const dDD = String(dateVal.getDate()).padStart(2, '0');
              const dateStrYYYYMMDD = `${dYYYY}-${dMM}-${dDD}`;
              const dateStrDDMMYYYY = `${dDD}/${dMM}/${dYYYY}`;

              const hasAppts = allDoctorPatients.some(p => {
                const apptDate = String(p.appointmentDate || '').trim();
                return apptDate === dateStrYYYYMMDD || apptDate === dateStrDDMMYYYY;
              });

              days.push(
                <button
                  key={`day-${dNum}`}
                  onClick={() => setSelectedCalendarDate(dateVal)}
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    border: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    position: 'relative',
                    background: isSelected ? 'var(--primary-color)' : isToday ? 'rgba(168, 206, 58, 0.15)' : 'transparent',
                    color: isSelected ? '#fff' : isToday ? 'var(--primary-color)' : 'var(--text-main)',
                    fontWeight: isSelected || isToday ? 'bold' : 'normal',
                    fontSize: '14px',
                    transition: 'all 0.2s ease',
                    outline: 'none'
                  }}
                  className={isSelected ? '' : 'calendar-day-btn'}
                >
                  {dNum}
                  {hasAppts && (
                    <span
                      style={{
                        width: '5px',
                        height: '5px',
                        borderRadius: '50%',
                        background: isSelected ? '#fff' : 'var(--secondary)',
                        position: 'absolute',
                        bottom: '4px'
                      }}
                    />
                  )}
                </button>
              );
            }

            return days;
          };

          // Filter queue-wise for the selected day
          const bookedAppts = selectedDayPatients.filter(p => p.status === 'booked');
          const waitingAppts = selectedDayPatients.filter(p => p.status === 'waiting');
          const activeAppts = selectedDayPatients.filter(p => p.status === 'in-consultation');
          const completedAppts = selectedDayPatients.filter(p => p.status === 'completed' || p.status === 'done');

          return (
            <div className="fade-in">
              {/* Welcome Card */}
              <div 
                className="glass-panel" 
                style={{ 
                  padding: '32px', 
                  borderRadius: '16px', 
                  marginBottom: '24px', 
                  background: 'linear-gradient(135deg, rgba(168, 206, 58, 0.12) 0%, rgba(37, 142, 200, 0.12) 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.05)',
                  boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.2)'
                }}
              >
                <h1 style={{ margin: 0, fontSize: '2rem', fontWeight: '800', color: 'var(--text-main)' }}>
                  Welcome back, Dr. {userData?.name || 'Physician'}!
                </h1>
                <p style={{ margin: '8px 0 0 0', fontSize: '1rem', color: 'var(--text-muted)' }}>
                  View your complete consultation schedule and calendar across all branches.
                </p>
              </div>

              {/* Grid Layout */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr', gap: '24px', alignItems: 'start' }}>
                
                {/* Left Column: Today's Appointments Queue-wise */}
                <div>
                  <h3 style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Clock size={18} color="var(--primary-color)" />
                    Queue-wise Consultations: {selectedCalendarDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </h3>

                  {selectedDayPatients.length === 0 ? (
                    <div className="glass-panel" style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No appointments scheduled for this date.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                      
                      {/* 1. Booked & Paid */}
                      {bookedAppts.length > 0 && (
                        <div className="glass-panel" style={{ padding: '16px', borderLeft: '4px solid var(--secondary)' }}>
                          <h4 style={{ margin: '0 0 12px 0', color: 'var(--secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>📅 Booked & Paid</span>
                            <span className="badge" style={{ backgroundColor: 'rgba(37, 142, 200, 0.15)', color: 'var(--secondary)' }}>{bookedAppts.length}</span>
                          </h4>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {bookedAppts.map(p => (
                              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                                <div>
                                  <div style={{ fontWeight: '600' }}>{p.fullName}</div>
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Time: {p.appointmentTime || 'N/A'} | Branch: {p.branchName || 'N/A'}</div>
                                </div>
                                <button className="btn-primary" style={{ padding: '4px 10px', fontSize: '11px' }} onClick={() => handleStartConsultation(p.id)}>
                                  Start
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 2. Waiting Room */}
                      {waitingAppts.length > 0 && (
                        <div className="glass-panel" style={{ padding: '16px', borderLeft: '4px solid var(--primary-color)' }}>
                          <h4 style={{ margin: '0 0 12px 0', color: 'var(--primary-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>⏳ Waiting Room</span>
                            <span className="badge" style={{ backgroundColor: 'rgba(168, 206, 58, 0.15)', color: 'var(--primary-color)' }}>{waitingAppts.length}</span>
                          </h4>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {waitingAppts.map(p => (
                              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                                <div>
                                  <div style={{ fontWeight: '600' }}>{p.fullName}</div>
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Time: {p.appointmentTime || 'N/A'} | Branch: {p.branchName || 'N/A'}</div>
                                </div>
                                <button className="btn-primary" style={{ padding: '4px 10px', fontSize: '11px' }} onClick={() => handleStartConsultation(p.id)}>
                                  Start
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 3. In Consultation */}
                      {activeAppts.length > 0 && (
                        <div className="glass-panel" style={{ padding: '16px', borderLeft: '4px solid #f59e0b' }}>
                          <h4 style={{ margin: '0 0 12px 0', color: '#f59e0b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>🩺 In Consultation</span>
                            <span className="badge" style={{ backgroundColor: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>{activeAppts.length}</span>
                          </h4>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {activeAppts.map(p => (
                              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                                <div>
                                  <div style={{ fontWeight: '600' }}>{p.fullName}</div>
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Time: {p.appointmentTime || 'N/A'} | Branch: {p.branchName || 'N/A'}</div>
                                </div>
                                <button className="btn-secondary" style={{ padding: '4px 10px', fontSize: '11px', border: '1px solid var(--primary-color)' }} onClick={() => handleOpenPrescribeModal(p)}>
                                  Prescribe
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 4. Completed */}
                      {completedAppts.length > 0 && (
                        <div className="glass-panel" style={{ padding: '16px', borderLeft: '4px solid var(--success-color)' }}>
                          <h4 style={{ margin: '0 0 12px 0', color: 'var(--success-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>✅ Completed consultations</span>
                            <span className="badge" style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', color: 'var(--success-color)' }}>{completedAppts.length}</span>
                          </h4>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {completedAppts.map(p => (
                              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                                <div>
                                  <div style={{ fontWeight: '600', textDecoration: 'line-through', color: 'var(--text-muted)' }}>{p.fullName}</div>
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Time: {p.appointmentTime || 'N/A'} | Branch: {p.branchName || 'N/A'}</div>
                                </div>
                                <span style={{ fontSize: '11px', color: 'var(--success-color)', fontWeight: 'bold' }}>Prescribed</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    </div>
                  )}
                </div>

                {/* Right Column: Month Calendar */}
                <div>
                  <h3 style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Calendar size={18} color="var(--primary-color)" />
                    Calendar Schedule
                  </h3>
                  
                  <div className="glass-panel" style={{ padding: '20px', borderRadius: '16px' }}>
                    {/* Month Nav */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                      <button onClick={handlePrevMonth} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--text-main)', padding: '6px 10px', cursor: 'pointer' }}>
                        &lt;
                      </button>
                      <h4 style={{ margin: 0, fontWeight: '700' }}>
                        {calendarDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                      </h4>
                      <button onClick={handleNextMonth} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)', borderRadius: '6px', color: 'var(--text-main)', padding: '6px 10px', cursor: 'pointer' }}>
                        &gt;
                      </button>
                    </div>

                    {/* Weekday Names */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px', textAlign: 'center', marginBottom: '8px', fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)' }}>
                      <div>Su</div>
                      <div>Mo</div>
                      <div>Tu</div>
                      <div>We</div>
                      <div>Th</div>
                      <div>Fr</div>
                      <div>Sa</div>
                    </div>

                    {/* Grid Days */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px' }}>
                      {renderCalendar()}
                    </div>
                  </div>
                </div>

              </div>
            </div>
          );
        })()}

        {/* TAB 1: CONSULTATION QUEUE */}
        {activeTab === 'queue' && (
          <div className="fade-in">
            <h2 style={{ marginBottom: '24px' }}>Live Queue Overview</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '30px' }}>
              <div>
                <h3 style={{ marginBottom: '16px' }}>Checked-in Patients ({activeQueue.length})</h3>
                {patientsLoading ? (
                  <div className="glass-panel" style={{ padding: '24px', textAlign: 'center' }}>Loading queue...</div>
                ) : activeQueue.length === 0 ? (
                  <div className="glass-panel" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No patients checked in for consultation today.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {activeQueue.map((p) => (
                      <div key={p.id} className="glass-panel" style={{ padding: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <h4 style={{ margin: '0 0 4px 0' }}>{p.fullName}</h4>
                          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '13px' }}>
                            Phone: {p.phone} | Age: {p.age || 'N/A'} | Complaint: {p.complaint || p.subject || 'N/A'}
                          </p>
                        </div>
                        <div>
                          {p.status === 'waiting' || p.status === 'booked' ? (
                            <button className="btn-primary" onClick={() => handleStartConsultation(p.id)}>
                              Start Consult
                            </button>
                          ) : (
                            <button className="btn-secondary" style={{ border: '1px solid var(--primary-color)' }} onClick={() => handleOpenPrescribeModal(p)}>
                              Prescribe Notes
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 style={{ marginBottom: '16px' }}>Consultations Completed Today ({completedQueue.length})</h3>
                <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {completedQueue.length === 0 ? (
                    <p style={{ color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>No consultations completed yet today.</p>
                  ) : (
                    completedQueue.map((p) => (
                      <div key={p.id} style={{ paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <h4 style={{ margin: '0 0 4px 0', textDecoration: 'line-through', color: 'var(--text-muted)' }}>{p.fullName}</h4>
                        <p style={{ margin: 0, color: 'var(--primary-color)', fontSize: '12px' }}>Prescribed & Dispatched</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PATIENT DIRECTORY */}
        {activeTab === 'patients' && (
          <div className="fade-in">
            <div className="flex-between" style={{ marginBottom: '24px' }}>
              <div>
                <h2>Patient Records</h2>
                <p style={{ color: 'var(--text-muted)' }}>Lookup patient historical prescriptions and details</p>
              </div>
              <div style={{ position: 'relative', width: '300px' }}>
                <input
                  type="text"
                  placeholder="Search by Name or Phone..."
                  className="glass-input"
                  style={{ paddingLeft: '40px' }}
                  value={patientSearch}
                  onChange={e => setPatientSearch(e.target.value)}
                />
                <Search size={16} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              </div>
            </div>

            <div className="table-container glass-panel">
              <table>
                <thead>
                  <tr>
                    <th>Registration ID</th>
                    <th>Name</th>
                    <th>Contact</th>
                    <th>Age</th>
                    <th>Doctor</th>
                    <th>Follow-up Date</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPatientsList.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No patients found.</td>
                    </tr>
                  ) : (
                    filteredPatientsList.map(p => (
                      <tr key={p.id}>
                        <td style={{ color: 'var(--primary-color)', fontWeight: '600' }}>{p.registrationId || 'N/A'}</td>
                        <td style={{ fontWeight: '600' }}>{p.fullName}</td>
                        <td>{p.phone}</td>
                        <td>{p.age || 'N/A'}</td>
                        <td>{p.doctor || 'N/A'}</td>
                        <td>{p.followUpDate || 'N/A'}</td>
                        <td style={{ maxWidth: '250px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.prescriptionNotes || 'No notes saved.'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: PACKAGE MEMBERS */}
        {activeTab === 'packages' && (
          <div className="fade-in">
            <PackageMembers />
          </div>
        )}

        {/* TAB 4: LEAVE REQUESTS */}
        {activeTab === 'leave' && (
          <div className="fade-in" style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.2fr', gap: '30px' }}>
            <div>
              <h3 style={{ marginBottom: '16px' }}>Apply For Leave</h3>
              <div className="glass-panel" style={{ padding: '24px' }}>
                <form onSubmit={handleApplyLeave}>
                  <div className="form-group">
                    <label className="form-label">Leave Category</label>
                    <select
                      className="glass-input"
                      value={leaveForm.category}
                      onChange={e => setLeaveForm({ ...leaveForm, category: e.target.value })}
                    >
                      <option value="Casual">Casual Leave</option>
                      <option value="Sick">Sick Leave</option>
                      <option value="Earned">Earned Leave</option>
                      <option value="Other">Other Leave</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Start Date</label>
                    <input
                      type="date"
                      className="glass-input"
                      required
                      value={leaveForm.startDate}
                      onChange={e => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">End Date</label>
                    <input
                      type="date"
                      className="glass-input"
                      required
                      value={leaveForm.endDate}
                      onChange={e => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Reason</label>
                    <textarea
                      className="glass-input"
                      rows={3}
                      required
                      placeholder="Explain the reason for leave..."
                      value={leaveForm.reason}
                      onChange={e => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                    />
                  </div>
                  <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={submittingLeave}>
                    {submittingLeave ? 'Submitting...' : 'Submit Application'}
                  </button>
                </form>
              </div>
            </div>

            <div>
              <h3 style={{ marginBottom: '16px' }}>Leave Status History</h3>
              <div className="table-container glass-panel">
                <table>
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Duration</th>
                      <th>Reason</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaveList.length === 0 ? (
                      <tr>
                        <td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No leaves applied yet.</td>
                      </tr>
                    ) : (
                      leaveList.map(item => (
                        <tr key={item.id}>
                          <td><strong>{item.category || item.leaveType}</strong></td>
                          <td>{item.startDate} to {item.endDate}</td>
                          <td>{item.reason}</td>
                          <td>
                            <span className={`badge ${item.status === 'approved' ? 'badge-primary' : item.status === 'rejected' ? 'badge-secondary' : ''}`}>
                              {item.status?.toUpperCase()}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: MY ATTENDANCE */}
        {activeTab === 'attendance' && (
          <div className="fade-in">
            <h2 style={{ marginBottom: '24px' }}>My Attendance Punch Logs</h2>
            <div className="table-container glass-panel">
              <table>
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Date / Time</th>
                    <th>Device</th>
                  </tr>
                </thead>
                <tbody>
                  {attendanceLogs.length === 0 ? (
                    <tr>
                      <td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No logs recorded.</td>
                    </tr>
                  ) : (
                    attendanceLogs.map(l => (
                      <tr key={l.id}>
                        <td>
                          <span className={`badge ${l.action === 'login' ? 'badge-primary' : 'badge-secondary'}`}>
                            {l.action?.toUpperCase() === 'LOGIN' ? 'PUNCH IN' : 'PUNCH OUT'}
                          </span>
                        </td>
                        <td>{l.timestamp?.toDate ? l.timestamp.toDate().toLocaleString('en-IN') : 'N/A'}</td>
                        <td>{l.device || 'Mobile App'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: MY PAYSLIPS */}
        {activeTab === 'payslips' && (
          <div className="fade-in">
            <h2 style={{ marginBottom: '24px' }}>My Payslip History</h2>
            <div className="table-container glass-panel">
              <table>
                <thead>
                  <tr>
                    <th>Month / Year</th>
                    <th>Base Salary</th>
                    <th>Bonus</th>
                    <th>Deductions</th>
                    <th>Net Paid</th>
                    <th>Date Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {payslips.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No payslips generated.</td>
                    </tr>
                  ) : (
                    payslips.map(p => (
                      <tr key={p.id}>
                        <td><strong>{p.month} {p.year}</strong></td>
                        <td>₹{p.amount?.toLocaleString('en-IN')}</td>
                        <td>₹{p.bonus?.toLocaleString('en-IN')}</td>
                        <td>₹{p.deductions?.toLocaleString('en-IN')}</td>
                        <td style={{ color: 'var(--primary-color)', fontWeight: 'bold' }}>₹{p.netSalary?.toLocaleString('en-IN')}</td>
                        <td>{p.amountDate || 'N/A'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 7: NOTIFICATIONS */}
        {activeTab === 'notifications' && (
          <div className="fade-in">
            <h2 style={{ marginBottom: '24px' }}>System Notifications</h2>
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {notifications.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>No notifications found.</p>
              ) : (
                notifications.map(n => (
                  <div key={n.id} style={{ padding: '16px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', borderLeft: '4px solid var(--primary-color)' }}>
                    <h4 style={{ margin: '0 0 4px 0' }}>{n.title}</h4>
                    <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: 'var(--text-muted)' }}>{n.body}</p>
                    <small style={{ color: 'rgba(255,255,255,0.3)' }}>{n.createdAt?.toDate ? n.createdAt.toDate().toLocaleString('en-IN') : 'N/A'}</small>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {/* Prescription Modal */}
      {selectedPatient && (
        <div className="modal-overlay" style={{ display: 'flex' }}>
          <div className="glass-panel modal-content" style={{ width: '600px', padding: '32px' }}>
            <div className="flex-between" style={{ marginBottom: '20px' }}>
              <h3>Write Digital Prescription</h3>
              <button onClick={() => setSelectedPatient(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSavePrescription}>
              <div style={{ background: 'rgba(255,255,255,0.05)', padding: '16px', borderRadius: '8px', marginBottom: '20px' }}>
                <strong>Patient Name:</strong> {selectedPatient.fullName} <br />
                <strong>Age/Gender:</strong> {selectedPatient.age || 'N/A'} Yrs | {selectedPatient.gender || 'Mr.'}
              </div>

              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label">Clinical Prescription Notes / Symptoms Details</label>
                <textarea
                  className="glass-input"
                  rows={6}
                  required
                  placeholder="Enter medical observations, pathology analysis, and remedy course instructions..."
                  value={prescriptionText}
                  onChange={(e) => setPrescriptionText(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '24px' }}>
                <div className="form-group">
                  <label className="form-label">Follow-up Date</label>
                  <input
                    type="date"
                    className="glass-input"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Follow-up Interval</label>
                  <select
                    className="glass-input"
                    value={followUpInterval}
                    onChange={(e) => setFollowUpInterval(e.target.value)}
                  >
                    <option value="15 days">15 Days</option>
                    <option value="1 month">1 Month</option>
                    <option value="2 months">2 Months</option>
                    <option value="3 months">3 Months</option>
                  </select>
                </div>
              </div>

              <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={submitting}>
                {submitting ? 'Saving Prescription...' : 'Complete Consultation & Print Prescription'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DoctorDashboard;
