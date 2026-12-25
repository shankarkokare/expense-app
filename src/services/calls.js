import { collection, doc, addDoc, setDoc, updateDoc, onSnapshot, query, where, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

// Our own calls: the two phones talk directly (WebRTC). Firestore only carries the "hello"
// messages (offer / answer / network addresses), in calls/{id} and its two sub-lists.
export const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
export const RING_SECONDS = 40;

export const newCallRef = () => doc(collection(db, 'calls'));
export const startCallDoc = (ref, me, to, type, offer) =>
  setDoc(ref, {
    from: me.id,
    fromName: me.name,
    to: to.id,
    toName: to.name,
    type, // 'voice' | 'video'
    status: 'ringing',
    offer: { type: offer.type, sdp: offer.sdp },
    createdAt: serverTimestamp(),
    at: Date.now(),
  });

export const setCallStatus = (id, status, extra = {}) => updateDoc(doc(db, 'calls', id), { status, ...extra, updatedAt: serverTimestamp() });
// who is sharing their screen now (null: nobody)
export const setSharing = (id, uid) => updateDoc(doc(db, 'calls', id), { sharing: uid || null, updatedAt: serverTimestamp() });
export const answerCall = (id, answer) => updateDoc(doc(db, 'calls', id), { status: 'accepted', answer: { type: answer.type, sdp: answer.sdp }, acceptedAt: Date.now(), updatedAt: serverTimestamp() });

export const watchCall = (id, cb) => onSnapshot(doc(db, 'calls', id), (s) => cb(s.exists() ? { id: s.id, ...s.data() } : null), () => cb(null));

// network addresses ("ICE candidates") each side finds
export const addCandidate = (id, side, c) => addDoc(collection(db, 'calls', id, side), c.toJSON ? c.toJSON() : c);
export const watchCandidates = (id, side, cb) =>
  onSnapshot(collection(db, 'calls', id, side), (s) =>
    s.docChanges().forEach((ch) => {
      if (ch.type === 'added') cb(ch.doc.data());
    })
  );

// calls ringing for me right now
export const watchIncoming = (uid, cb) =>
  onSnapshot(
    query(collection(db, 'calls'), where('to', '==', uid), where('status', '==', 'ringing')),
    (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => Date.now() - (c.at || 0) < RING_SECONDS * 1000)),
    () => cb([])
  );
