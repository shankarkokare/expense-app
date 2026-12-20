import { collection, doc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
const listen = (q, cb) =>
  onSnapshot(
    q,
    (s) => cb(rows(s)),
    (e) => {
      console.warn('plan listen', e);
      cb([]);
    }
  );
const listenDoc = (ref, cb) =>
  onSnapshot(
    ref,
    (s) => cb(s.exists() ? { id: s.id, ...s.data({ serverTimestamps: 'estimate' }) } : false),
    () => cb(false)
  );
export const newId = () => Math.random().toString(36).slice(2, 10);
const by = (p) => ({ updatedBy: p.id, updatedByName: p.name, updatedAt: serverTimestamp() });

// ---------- people directory (names of approved app users, kept by the admin) ----------
export const publishDirectory = (users) =>
  setDoc(doc(db, 'meta', 'directory'), {
    people: Object.fromEntries(users.filter((u) => u.status === 'approved').map((u) => [u.id, u.name || 'User'])),
    updatedAt: serverTimestamp(),
  });
export const watchDirectory = (cb) => listenDoc(doc(db, 'meta', 'directory'), (d) => cb(d ? d.people || {} : {}));

// ---------- event planning: events/{id}/plan — activities, tasks, payments ----------
const planCol = (eventId) => collection(db, 'events', eventId, 'plan');
export const watchPlan = (eventId, cb) => listen(planCol(eventId), cb);
export const addPlanItem = (eventId, profile, data) => addDoc(planCol(eventId), { ...data, createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp(), ...by(profile) });
export const updatePlanItem = (eventId, id, profile, data) => updateDoc(doc(db, 'events', eventId, 'plan', id), { ...data, ...by(profile) });
export const deletePlanItem = (eventId, id) => deleteDoc(doc(db, 'events', eventId, 'plan', id));

// ---------- trips: trips/{id} and trips/{id}/items (expenses and settle-ups) ----------
export const watchTrips = (profile, cb) =>
  listen(profile.role === 'admin' ? collection(db, 'trips') : query(collection(db, 'trips'), where('members', 'array-contains', profile.id)), cb);
export const watchTrip = (id, cb) => listenDoc(doc(db, 'trips', id), cb);
export const saveTrip = (id, profile, input) => {
  const { keepMembers, ...data } = input;
  const members = [...new Set([profile.id, ...data.people.filter((p) => p.uid).map((p) => p.uid)])];
  if (id) return updateDoc(doc(db, 'trips', id), { ...data, members: [...new Set([...(keepMembers || []), ...members])], ...by(profile) });
  return addDoc(collection(db, 'trips'), { ...data, members, status: 'active', createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp(), ...by(profile) });
};
export const setTripStatus = (id, profile, status) => updateDoc(doc(db, 'trips', id), { status, ...by(profile) });
export const deleteTrip = (id) => deleteDoc(doc(db, 'trips', id));
const itemCol = (tripId) => collection(db, 'trips', tripId, 'items');
export const watchTripItems = (tripId, cb) => listen(itemCol(tripId), cb);
export const saveTripItem = (tripId, id, profile, data) =>
  id ? updateDoc(doc(db, 'trips', tripId, 'items', id), { ...data, ...by(profile) }) : addDoc(itemCol(tripId), { ...data, createdBy: profile.id, createdByName: profile.name, createdAt: serverTimestamp(), ...by(profile) });
export const deleteTripItem = (tripId, id) => deleteDoc(doc(db, 'trips', tripId, 'items', id));
