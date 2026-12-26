import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, Modal, Vibration, PermissionsAndroid, Platform, Alert } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RTCPeerConnection, RTCIceCandidate, RTCSessionDescription, RTCView, mediaDevices, MediaStream } from 'react-native-webrtc';
import { notifyCall } from '../services/push';
import { ICE_SERVERS, RING_SECONDS, newCallRef, startCallDoc, setCallStatus, answerCall, watchCall, addCandidate, watchCandidates, watchIncoming, setSharing } from '../services/calls';
import { colors } from '../theme';

// Phone-call audio: tells Android this is a call (echo cancelling, call volume, earpiece / speaker, screen off near the ear)
let InCall = null;
try {
  InCall = require('react-native-incall-manager').default;
} catch (e) {
  InCall = null;
}
const callAudio = {
  available: () => !!(InCall && InCall.start),
  start(video) {
    try {
      InCall.start({ media: video ? 'video' : 'audio', auto: false });
      InCall.setKeepScreenOn(true);
      InCall.setForceSpeakerphoneOn(!!video);
    } catch (e) {}
  },
  speaker(on) {
    try {
      InCall.setForceSpeakerphoneOn(!!on);
    } catch (e) {}
  },
  stop() {
    try {
      InCall.setForceSpeakerphoneOn(false);
      InCall.stop();
    } catch (e) {}
  },
};
// clear voice: echo cancelling, noise suppression and automatic volume on the microphone
const AUDIO = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  googEchoCancellation: true,
  googNoiseSuppression: true,
  googAutoGainControl: true,
  googHighpassFilter: true,
  googTypingNoiseDetection: true,
};
// Opus voice codec at wide-band quality (64 kbps), with protection against lost packets
function tuneOpus(desc) {
  try {
    const m = desc.sdp.match(/a=rtpmap:(\d+) opus\/48000[^\r\n]*/i);
    if (!m) return desc;
    const pt = m[1];
    const want = { minptime: '10', useinbandfec: '1', usedtx: '0', stereo: '0', 'sprop-stereo': '0', maxaveragebitrate: '64000', maxplaybackrate: '48000' };
    const re = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
    let sdp = desc.sdp;
    if (re.test(sdp)) {
      sdp = sdp.replace(re, (x, params) => {
        const kv = {};
        params.split(';').forEach((p) => {
          const [k, v] = p.split('=');
          if (k && k.trim()) kv[k.trim()] = (v || '').trim();
        });
        Object.assign(kv, want);
        return `a=fmtp:${pt} ` + Object.entries(kv).map(([k, v]) => `${k}=${v}`).join(';');
      });
    } else {
      sdp = sdp.replace(m[0], `${m[0]}\r\na=fmtp:${pt} ` + Object.entries(want).map(([k, v]) => `${k}=${v}`).join(';'));
    }
    return { type: desc.type, sdp };
  } catch (e) {
    return desc;
  }
}
async function boostAudioSender(p) {
  try {
    for (const sn of p.getSenders()) {
      if (!sn.track || sn.track.kind !== 'audio' || !sn.getParameters) continue;
      const prm = sn.getParameters();
      if (!prm.encodings || !prm.encodings.length) prm.encodings = [{}];
      prm.encodings[0].maxBitrate = 64000;
      prm.encodings[0].networkPriority = 'high';
      prm.encodings[0].priority = 'high';
      await sn.setParameters(prm);
    }
  } catch (e) {}
}

const CallCtx = createContext({ startCall: () => {} });
export const useCalls = () => useContext(CallCtx);

const initials = (n) =>
  (n || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

async function askPermissions(video) {
  if (Platform.OS !== 'android') return true;
  const want = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, ...(video ? [PermissionsAndroid.PERMISSIONS.CAMERA] : [])];
  const res = await PermissionsAndroid.requestMultiple(want);
  return want.every((p) => res[p] === PermissionsAndroid.RESULTS.GRANTED);
}

// Holds the call state for the whole app: start calls, ring on incoming ones, show the call screen.
export default function CallProvider({ profile, children }) {
  const insets = useSafeAreaInsets();
  const [call, setCall] = useState(null); // { id, peer:{id,name}, type, role:'caller'|'callee', status }
  const [incoming, setIncoming] = useState(null);
  const [local, setLocal] = useState(null);
  const [remote, setRemote] = useState(null);
  // screen sharing: what I share, and the other person's shared screen
  const [sharing, setSharingOn] = useState(false);
  const [remoteVideo, setRemoteVideo] = useState(null);
  const [peerSharing, setPeerSharing] = useState(false);
  const screenRef = useRef(null);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [secs, setSecs] = useState(0);
  // the call keeps going while its screen is put away (Back button, or while sharing the screen)
  const [minimized, setMinimized] = useState(false);
  const pc = useRef(null);
  const unsubs = useRef([]);
  const ringTimer = useRef(null);
  const tick = useRef(null);
  const busy = useRef(false);
  const localRef = useRef(null);

  // ---- incoming calls ----
  useEffect(() => {
    if (!profile) return undefined;
    return watchIncoming(profile.id, (list) => {
      const c = list[0];
      if (!c) return setIncoming(null);
      if (busy.current) {
        setCallStatus(c.id, 'busy').catch(() => {});
        return;
      }
      setIncoming(c);
    });
  }, [profile?.id]);
  useEffect(() => {
    if (incoming) Vibration.vibrate([0, 800, 700], true);
    else Vibration.cancel();
    return () => Vibration.cancel();
  }, [incoming?.id]);

  const cleanup = () => {
    unsubs.current.forEach((u) => u && u());
    unsubs.current = [];
    clearTimeout(ringTimer.current);
    clearInterval(tick.current);
    try {
      localRef.current && localRef.current.getTracks().forEach((t) => t.stop());
    } catch {}
    try {
      pc.current && pc.current.close();
    } catch {}
    pc.current = null;
    localRef.current = null;
    setLocal(null);
    setRemote(null);
    setMinimized(false);
    setRemoteVideo(null);
    setPeerSharing(false);
    setSharingOn(false);
    try {
      screenRef.current && screenRef.current.getTracks().forEach((t) => t.stop());
    } catch {}
    screenRef.current = null;
    setMuted(false);
    setSpeaker(false);
    callAudio.stop();
    setCamOff(false);
    setSecs(0);
    busy.current = false;
  };

  const newPeer = (id, mySide, otherSide, stream) => {
    const p = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    stream.getTracks().forEach((t) => p.addTrack(t, stream));
    // voice calls keep an empty video channel so a screen can be shared without starting over
    if (!stream.getVideoTracks().length && mySide === 'callerCandidates') {
      try {
        p.addTransceiver('video', { direction: 'sendrecv' });
      } catch (e) {}
    }
    p.addEventListener('icecandidate', (e) => e.candidate && addCandidate(id, mySide, e.candidate).catch(() => {}));
    p.addEventListener('track', (e) => {
      const s0 = e.streams && e.streams[0];
      if (s0) setRemote(s0);
      if (e.track && e.track.kind === 'video') {
        try {
          setRemoteVideo(s0 || new MediaStream([e.track]));
        } catch (err) {}
      }
    });
    p.addEventListener('connectionstatechange', () => {
      if (p.connectionState === 'connected') {
        boostAudioSender(p);
        setSpeaker((sp) => (callAudio.speaker(sp), sp));
        setCall((c) => (c ? { ...c, status: 'connected' } : c));
        clearInterval(tick.current);
        tick.current = setInterval(() => setSecs((s) => s + 1), 1000);
      }
      if (p.connectionState === 'failed') setCall((c) => (c ? { ...c, status: 'failed' } : c));
    });
    pc.current = p;
    // addresses can arrive before the other side's offer/answer is applied: keep them until then
    const waiting = [];
    p.flushCandidates = () => waiting.splice(0).forEach((c) => p.addIceCandidate(new RTCIceCandidate(c)).catch(() => {}));
    unsubs.current.push(
      watchCandidates(id, otherSide, (c) => (p.remoteDescription ? p.addIceCandidate(new RTCIceCandidate(c)).catch(() => {}) : waiting.push(c)))
    );
    return p;
  };

  const getMedia = async (video) => {
    const s = await mediaDevices.getUserMedia({ audio: AUDIO, video: video ? { facingMode: 'user', frameRate: 24, width: 640, height: 480 } : false });
    // voice calls start on the earpiece (like a phone call), video calls on the speaker
    callAudio.start(video);
    setSpeaker(!!video);
    localRef.current = s;
    setLocal(s);
    return s;
  };

  // ---- start a call ----
  const startCall = async (peer, type = 'voice') => {
    if (!peer || !peer.id) return Alert.alert('Cannot call', 'This person has not opened the new app yet.');
    if (peer.id === profile.id) return;
    if (busy.current) return;
    if (!(await askPermissions(type === 'video'))) return Alert.alert('Permission needed', 'Allow microphone' + (type === 'video' ? ' and camera' : '') + ' to make calls.');
    busy.current = true;
    try {
      const stream = await getMedia(type === 'video');
      // the call document must exist before the network addresses are written under it
      const ref = newCallRef();
      const p = newPeer(ref.id, 'callerCandidates', 'calleeCandidates', stream);
      const o = tuneOpus(await p.createOffer());
      await startCallDoc(ref, profile, peer, type, o);
      // ring their phone even if the app is closed
      notifyCall(peer.id, profile.name, type, ref.id);
      await p.setLocalDescription(o);
      setCall({ id: ref.id, peer, type, role: 'caller', status: 'ringing' });
      unsubs.current.push(
        watchCall(ref.id, async (c) => {
          if (!c) return;
          if (c.answer && p.signalingState === 'have-local-offer') {
            await p.setRemoteDescription(new RTCSessionDescription(c.answer)).catch(() => {});
            p.flushCandidates();
          }
          setPeerSharing(!!c.sharing && c.sharing !== profile.id);
          if (['declined', 'ended', 'busy', 'missed'].includes(c.status)) finishRef.current(c.status, false);
          else if (c.status === 'accepted') setCall((x) => (x && x.status === 'ringing' ? { ...x, status: 'connecting' } : x));
        })
      );
    } catch (e) {
      cleanup();
      setCall(null);
      Alert.alert('Call failed', e.message);
    }
  };

  // ---- answer / decline ----
  const accept = async () => {
    const c = incoming;
    if (!c) return;
    setIncoming(null);
    if (!(await askPermissions(c.type === 'video'))) {
      setCallStatus(c.id, 'declined').catch(() => {});
      return Alert.alert('Permission needed', 'Allow microphone' + (c.type === 'video' ? ' and camera' : '') + ' to answer calls.');
    }
    busy.current = true;
    try {
      const stream = await getMedia(c.type === 'video');
      const p = newPeer(c.id, 'calleeCandidates', 'callerCandidates', stream);
      await p.setRemoteDescription(new RTCSessionDescription(c.offer));
      try {
        p.getTransceivers().forEach((t) => {
          if (t.receiver && t.receiver.track && t.receiver.track.kind === 'video' && !(t.sender && t.sender.track)) t.direction = 'sendrecv';
        });
      } catch (e) {}
      p.flushCandidates();
      const a = tuneOpus(await p.createAnswer());
      await p.setLocalDescription(a);
      await answerCall(c.id, a);
      setCall({ id: c.id, peer: { id: c.from, name: c.fromName }, type: c.type, role: 'callee', status: 'connecting' });
      unsubs.current.push(
        watchCall(c.id, (x) => {
          if (!x) return;
          setPeerSharing(!!x.sharing && x.sharing !== profile.id);
          if (['ended', 'cancelled'].includes(x.status)) finishRef.current(x.status, false);
        })
      );
    } catch (e) {
      cleanup();
      setCall(null);
      setCallStatus(c.id, 'ended').catch(() => {});
      Alert.alert('Could not answer', e.message);
    }
  };
  const decline = () => {
    if (incoming) setCallStatus(incoming.id, 'declined').catch(() => {});
    setIncoming(null);
  };

  // ---- end ----
  const finish = (reason, tellOther = true) => {
    setCall((c) => {
      if (c && tellOther) setCallStatus(c.id, c.status === 'ringing' && c.role === 'caller' ? 'cancelled' : 'ended', { endedBy: profile.id, endedAt: Date.now() }).catch(() => {});
      return null;
    });
    cleanup();
    if (!tellOther && reason && reason !== 'ended') {
      const msg = { declined: 'Call declined.', busy: 'They are on another call.', missed: 'No answer.' }[reason];
      if (msg) setTimeout(() => Alert.alert('Call', msg), 200);
    }
  };

  const finishRef = useRef(finish);
  finishRef.current = finish;
  // the caller gives up after the ring time
  useEffect(() => {
    if (!call || call.role !== 'caller' || call.status !== 'ringing') return undefined;
    const t = setTimeout(() => {
      setCallStatus(call.id, 'missed').catch(() => {});
    }, RING_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [call?.id, call?.status]);

  const toggleMute = () => {
    local && local.getAudioTracks().forEach((t) => (t.enabled = muted));
    setMuted(!muted);
  };
  // share my screen (Android asks first), or go back to the camera / nothing
  const videoSender = () => {
    const p = pc.current;
    if (!p) return null;
    const tr = (p.getTransceivers ? p.getTransceivers() : []).find((t) => (t.sender && t.sender.track && t.sender.track.kind === 'video') || (t.receiver && t.receiver.track && t.receiver.track.kind === 'video'));
    return tr ? tr.sender : null;
  };
  const stopShare = async () => {
    const sn = videoSender();
    const cam = local && local.getVideoTracks()[0];
    try {
      sn && (await sn.replaceTrack(cam || null));
    } catch (e) {}
    try {
      screenRef.current && screenRef.current.getTracks().forEach((t) => t.stop());
    } catch {}
    screenRef.current = null;
    setSharingOn(false);
    call && setSharing(call.id, null).catch(() => {});
  };
  const toggleShare = async () => {
    if (sharing) return stopShare();
    const sn = videoSender();
    if (!sn) return Alert.alert('Share screen', 'Screen sharing works on calls started with this version of the app. Please call again.');
    try {
      const s = await mediaDevices.getDisplayMedia();
      const tr = s.getVideoTracks()[0];
      if (!tr) return;
      screenRef.current = s;
      await sn.replaceTrack(tr);
      tr.addEventListener && tr.addEventListener('ended', () => stopShare());
      setSharingOn(true);
      setSharing(call.id, profile.id).catch(() => {});
      // put the call away so the app (or any other app) can be shown
      setMinimized(true);
    } catch (e) {
      if (!/denied|cancel|permission/i.test(String(e && e.message))) Alert.alert('Share screen', String((e && e.message) || e));
    }
  };
  // when the other person starts sharing, bring the call back to show their screen
  useEffect(() => {
    if (peerSharing) setMinimized(false);
  }, [peerSharing]);
  const toggleSpeaker = () => {
    callAudio.speaker(!speaker);
    setSpeaker(!speaker);
  };
  const toggleCam = () => {
    local && local.getVideoTracks().forEach((t) => (t.enabled = camOff));
    setCamOff(!camOff);
  };
  const flip = () => local && local.getVideoTracks().forEach((t) => t._switchCamera && t._switchCamera());

  const isVideo = call && call.type === 'video';
  const statusText = !call
    ? ''
    : call.status === 'connected'
    ? mmss(secs)
    : call.status === 'ringing'
    ? 'Ringing…'
    : call.status === 'failed'
    ? 'Connection lost'
    : 'Connecting…';

  const Btn = ({ icon, onPress, on, red, label }) => (
    <View style={{ alignItems: 'center' }}>
      <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={{ width: red ? 70 : 58, height: red ? 70 : 58, borderRadius: 35, backgroundColor: red ? '#E53935' : on ? '#fff' : 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={red ? 30 : 24} color={on && !red ? colors.primary : '#fff'} />
      </TouchableOpacity>
      {label ? <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11, marginTop: 6 }}>{label}</Text> : null}
    </View>
  );

  return (
    <CallCtx.Provider value={{ startCall }}>
      {children}

      {/* incoming call */}
      <Modal visible={!!incoming && !call} animationType="slide" statusBarTranslucent onRequestClose={decline}>
        <View style={{ flex: 1, backgroundColor: '#0E5E43', alignItems: 'center', paddingTop: insets.top + 80, paddingBottom: insets.bottom + 50 }}>
          <Text style={{ color: 'rgba(255,255,255,0.85)' }}>
            Incoming {incoming && incoming.type === 'video' ? 'video' : 'voice'} call · My Family Manager
          </Text>
          <View style={{ marginTop: 50, width: 150, height: 150, borderRadius: 75, backgroundColor: '#2D6CDF', alignItems: 'center', justifyContent: 'center', borderWidth: 10, borderColor: 'rgba(255,255,255,0.15)' }}>
            <Text style={{ color: '#fff', fontSize: 48, fontWeight: '800' }}>{initials(incoming && incoming.fromName)}</Text>
          </View>
          <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 30 }}>{incoming && incoming.fromName}</Text>
          <View style={{ flex: 1 }} />
          <View style={{ flexDirection: 'row', width: '70%', justifyContent: 'space-between' }}>
            <View style={{ alignItems: 'center' }}>
              <TouchableOpacity onPress={decline} style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: '#E53935', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="call" size={30} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
              </TouchableOpacity>
              <Text style={{ color: '#fff', marginTop: 8 }}>Decline</Text>
            </View>
            <View style={{ alignItems: 'center' }}>
              <TouchableOpacity onPress={accept} style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: '#2ECC71', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={incoming && incoming.type === 'video' ? 'videocam' : 'call'} size={30} color="#fff" />
              </TouchableOpacity>
              <Text style={{ color: '#fff', marginTop: 8 }}>Answer</Text>
            </View>
          </View>
        </View>
      </Modal>

      {/* in a call */}
      <Modal visible={!!call && !minimized} animationType="fade" statusBarTranslucent onRequestClose={() => setMinimized(true)}>
        <View style={{ flex: 1, backgroundColor: isVideo ? '#1d2622' : '#0E5E43' }}>
          <TouchableOpacity onPress={() => setMinimized(true)} hitSlop={10} style={{ position: 'absolute', top: insets.top + 8, left: 14, zIndex: 5, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-down" size={24} color="#fff" />
          </TouchableOpacity>
          {peerSharing && remoteVideo ? (
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }}>
              <RTCView streamURL={remoteVideo.toURL()} style={{ flex: 1 }} objectFit="contain" />
            </View>
          ) : isVideo && remote ? (
            <RTCView streamURL={remote.toURL()} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} objectFit="cover" />
          ) : null}
          {peerSharing || sharing ? (
            <View style={{ position: 'absolute', top: insets.top + 8, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', zIndex: 2 }}>
              <Ionicons name="phone-portrait-outline" size={14} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', marginLeft: 6 }}>{sharing ? 'You are sharing your screen' : `${call && call.peer.name} is sharing their screen`}</Text>
            </View>
          ) : null}
          <View style={{ alignItems: 'center', paddingTop: insets.top + (isVideo ? 30 : 80) }}>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13 }}>{isVideo ? 'Video call' : 'Voice call'} · My Family Manager</Text>
            {peerSharing && remoteVideo ? null : !isVideo || !remote ? (
              <View style={{ marginTop: 50, width: 150, height: 150, borderRadius: 75, backgroundColor: '#2D6CDF', alignItems: 'center', justifyContent: 'center', borderWidth: 10, borderColor: 'rgba(255,255,255,0.15)' }}>
                <Text style={{ color: '#fff', fontSize: 48, fontWeight: '800' }}>{initials(call && call.peer.name)}</Text>
              </View>
            ) : null}
            {peerSharing && remoteVideo ? null : (
              <>
                <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800', marginTop: isVideo && remote ? 8 : 30 }}>{call && call.peer.name}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.85)', marginTop: 4 }}>{statusText}</Text>
              </>
            )}
          </View>
          {isVideo && local && !camOff ? (
            <RTCView streamURL={local.toURL()} mirror style={{ position: 'absolute', right: 16, top: insets.top + 110, width: 104, height: 150, borderRadius: 16, overflow: 'hidden' }} objectFit="cover" zOrder={1} />
          ) : null}
          <View style={{ flex: 1 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'flex-end', paddingBottom: insets.bottom + 40, paddingHorizontal: 10 }}>
            <Btn icon={muted ? 'mic-off' : 'mic'} on={muted} onPress={toggleMute} label={muted ? 'Unmute' : 'Mute'} />
            {callAudio.available() ? <Btn icon={speaker ? 'volume-high' : 'ear'} on={speaker} onPress={toggleSpeaker} label={speaker ? 'Speaker' : 'Phone'} /> : null}
            {isVideo ? <Btn icon={camOff ? 'videocam-off' : 'videocam'} on={camOff} onPress={toggleCam} label="Camera" /> : null}
            {isVideo && !sharing ? <Btn icon="camera-reverse" onPress={flip} label="Flip" /> : null}
            {call && call.status === 'connected' ? <Btn icon={sharing ? 'stop-circle' : 'phone-portrait-outline'} on={sharing} onPress={toggleShare} label={sharing ? 'Stop share' : 'Share screen'} /> : null}
            <Btn icon="call" red onPress={() => finish('ended')} />
          </View>
        </View>
      </Modal>
      {/* call put away: a bar on top of every screen, tap to go back to the call */}
      {call && minimized ? (
        <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, zIndex: 999, elevation: 20, backgroundColor: sharing ? '#C62828' : '#0E5E43', borderRadius: 22, flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 12 }}>
          <TouchableOpacity onPress={() => setMinimized(false)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name={sharing ? 'phone-portrait-outline' : 'call'} size={18} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', marginLeft: 8, flex: 1 }} numberOfLines={1}>
              {sharing ? 'Sharing screen · ' : ''}
              {call.peer.name} · {statusText}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, marginRight: 8 }}>Tap to return</Text>
          </TouchableOpacity>
          {sharing ? (
            <TouchableOpacity onPress={stopShare} style={{ backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, marginRight: 6 }}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Stop share</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => finish('ended')} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#E53935', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="call" size={16} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
          </TouchableOpacity>
        </View>
      ) : null}
    </CallCtx.Provider>
  );
}
