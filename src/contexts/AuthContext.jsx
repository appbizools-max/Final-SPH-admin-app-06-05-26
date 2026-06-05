import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../firebase';
import { doc, getDoc, collection, query, where, getDocs, updateDoc } from 'firebase/firestore';

const AuthContext = createContext({});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (currentUser) {
        try {
          let foundStaff = null;
          let foundStaffDocId = null;

          // 1. Try fetching by UID document ID
          const docRef = doc(db, 'users', currentUser.uid);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            foundStaff = docSnap.data();
            foundStaffDocId = docSnap.id;
          } else {
            // 2. Try querying by uid field
            const qUid = query(collection(db, 'users'), where('uid', '==', currentUser.uid));
            const querySnapshotUid = await getDocs(qUid);
            if (!querySnapshotUid.empty) {
              foundStaff = querySnapshotUid.docs[0].data();
              foundStaffDocId = querySnapshotUid.docs[0].id;
            } else if (currentUser.email && !currentUser.email.startsWith('dummyphone_')) {
              // 3. Try email match
              const emailToUse = currentUser.email.toLowerCase().trim();
              const q = query(collection(db, 'users'), where('email', '==', emailToUse));
              const querySnapshot = await getDocs(q);
              if (!querySnapshot.empty) {
                foundStaff = querySnapshot.docs[0].data();
                foundStaffDocId = querySnapshot.docs[0].id;
              } else {
                // Fallback case-insensitive email match
                const qAll = query(collection(db, 'users'), where('role', 'in', ['staff', 'hr', 'doctor', 'receptionist']));
                const querySnapshotAll = await getDocs(qAll);
                const matchedDoc = querySnapshotAll.docs.find(d => d.data().email?.toLowerCase().trim() === emailToUse);
                if (matchedDoc) {
                  foundStaff = matchedDoc.data();
                  foundStaffDocId = matchedDoc.id;
                }
              }
            } else if (currentUser.email && currentUser.email.startsWith('dummyphone_')) {
              // 4. Try dummy phone email matching
              const cleanPhone = currentUser.email.replace('dummyphone_', '').replace('@sph.com', '').trim();
              const phoneNum = parseInt(cleanPhone, 10);

              let q = query(collection(db, 'users'), where('phone', '==', phoneNum));
              let querySnapshot = await getDocs(q);

              if (querySnapshot.empty) {
                q = query(collection(db, 'users'), where('phone', '==', cleanPhone));
                querySnapshot = await getDocs(q);
              }

              if (!querySnapshot.empty) {
                foundStaff = querySnapshot.docs[0].data();
                foundStaffDocId = querySnapshot.docs[0].id;
              }
            } else if (currentUser.phoneNumber) {
              // 5. Try real phone number matching
              const cleanPhone = currentUser.phoneNumber.replace('+91', '').trim();
              const phoneNum = parseInt(cleanPhone, 10);

              let q = query(collection(db, 'users'), where('phone', '==', phoneNum));
              let querySnapshot = await getDocs(q);

              if (querySnapshot.empty) {
                q = query(collection(db, 'users'), where('phone', '==', cleanPhone));
                querySnapshot = await getDocs(q);
              }

              if (!querySnapshot.empty) {
                foundStaff = querySnapshot.docs[0].data();
                foundStaffDocId = querySnapshot.docs[0].id;
              }
            }
          }

          if (foundStaff) {
            // Self-healing: associate authenticated UID field if missing
            if (foundStaffDocId && (!foundStaff.uid || foundStaff.uid !== currentUser.uid)) {
              try {
                await updateDoc(doc(db, 'users', foundStaffDocId), { uid: currentUser.uid });
                foundStaff.uid = currentUser.uid;
              } catch (updateErr) {
                console.warn('Could not associate UID with user doc:', updateErr);
              }
            }
            setUserData(foundStaff);
          } else {
            setUserData(null);
          }
        } catch (error) {
          console.error("Error fetching user data:", error);
          setUserData(null);
        }
      } else {
        setUserData(null);
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  return (
    <AuthContext.Provider value={{ user, userData, loading }}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
