import React, { useState, useEffect, useRef } from 'react';
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff, AlertCircle, RefreshCw, X, Monitor, MonitorOff } from 'lucide-react';
import { TeamWebRTCEngine, type PermissionErrorResult } from '../services/teamWebRTC';

export interface ActiveCallData {
  callId: string;
  conversationId: string;
  conversationType: 'direct' | 'group';
  conversationName?: string;
  type: 'audio' | 'video';
  caller: {
    id: string;
    name: string;
  };
  role: 'caller' | 'callee';
  status: 'RINGING' | 'CALLING' | 'CONNECTING' | 'CONNECTED' | 'REJECTED' | 'BUSY' | 'ENDED';
}

interface TeamCallModalProps {
  currentUserId: string;
  currentUserName?: string;
  callData: ActiveCallData | null;
  socket: any;
  apiBaseUrl: string;
  token: string;
  onClose: () => void;
}

export interface UserColorTheme {
  name: string;
  bgGradient: string;
  avatarBg: string;
  avatarBorder: string;
  textColor: string;
}

const GOOGLE_MEET_THEMES: UserColorTheme[] = [
  {
    name: 'Meet Green',
    bgGradient: 'linear-gradient(135deg, #2d5a27 0%, #1c3d1a 100%)',
    avatarBg: '#5bb343',
    avatarBorder: 'rgba(255, 255, 255, 0.4)',
    textColor: '#ffffff'
  },
  {
    name: 'Ocean Blue',
    bgGradient: 'linear-gradient(135deg, #1d4ed8 0%, #1e3a8a 100%)',
    avatarBg: '#3b82f6',
    avatarBorder: 'rgba(255, 255, 255, 0.4)',
    textColor: '#ffffff'
  },
  {
    name: 'Royal Violet',
    bgGradient: 'linear-gradient(135deg, #6d28d9 0%, #4c1d95 100%)',
    avatarBg: '#a855f7',
    avatarBorder: 'rgba(255, 255, 255, 0.4)',
    textColor: '#ffffff'
  },
  {
    name: 'Emerald Teal',
    bgGradient: 'linear-gradient(135deg, #0f766e 0%, #115e59 100%)',
    avatarBg: '#10b981',
    avatarBorder: 'rgba(255, 255, 255, 0.4)',
    textColor: '#ffffff'
  },
  {
    name: 'Sunset Amber',
    bgGradient: 'linear-gradient(135deg, #b45309 0%, #78350f 100%)',
    avatarBg: '#f59e0b',
    avatarBorder: 'rgba(255, 255, 255, 0.4)',
    textColor: '#ffffff'
  },
  {
    name: 'Crimson Rose',
    bgGradient: 'linear-gradient(135deg, #be123c 0%, #881337 100%)',
    avatarBg: '#f43f5e',
    avatarBorder: 'rgba(255, 255, 255, 0.4)',
    textColor: '#ffffff'
  },
  {
    name: 'Deep Indigo',
    bgGradient: 'linear-gradient(135deg, #4338ca 0%, #312e81 100%)',
    avatarBg: '#6366f1',
    avatarBorder: 'rgba(255, 255, 255, 0.4)',
    textColor: '#ffffff'
  },
  {
    name: 'Rich Coral',
    bgGradient: 'linear-gradient(135deg, #c2410c 0%, #7c2d12 100%)',
    avatarBg: '#fb923c',
    avatarBorder: 'rgba(255, 255, 255, 0.4)',
    textColor: '#ffffff'
  }
];

const getUserTheme = (userIdOrName?: string): UserColorTheme => {
  if (!userIdOrName) return GOOGLE_MEET_THEMES[0];
  let hash = 0;
  for (let i = 0; i < userIdOrName.length; i++) {
    hash = userIdOrName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % GOOGLE_MEET_THEMES.length;
  return GOOGLE_MEET_THEMES[index];
};

const getInitial = (name?: string) => {
  if (!name || name.trim().length === 0) return 'U';
  return name.trim()[0].toUpperCase();
};

const hasActiveVideoTrack = (stream?: MediaStream | null) => {
  if (!stream) return false;
  const tracks = stream.getVideoTracks();
  return tracks.length > 0 && tracks[0].enabled && tracks[0].readyState === 'live';
};

export const TeamCallModal: React.FC<TeamCallModalProps> = ({
  currentUserId,
  currentUserName = 'You',
  callData,
  socket,
  apiBaseUrl,
  token,
  onClose
}) => {
  const [callState, setCallState] = useState<'RINGING' | 'CALLING' | 'CONNECTING' | 'CONNECTED' | 'REJECTED' | 'BUSY' | 'ENDED'>('RINGING');
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenShareUserIds, setScreenShareUserIds] = useState<Set<string>>(new Set());
  const [screenShareNotice, setScreenShareNotice] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [permissionError, setPermissionError] = useState<PermissionErrorResult | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Map<string, MediaStream>>(new Map());
  const [participantNames, setParticipantNames] = useState<Record<string, string>>({});

  const rtcEngineRef = useRef<TeamWebRTCEngine | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<any>(null);
  const ringtoneRef = useRef<HTMLAudioElement | null>(null);

  const callStateRef = useRef(callState);
  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  // Fetch Participant Names for conversation
  useEffect(() => {
    if (!callData || !token) return;

    if (callData.caller) {
      setParticipantNames((prev) => ({ ...prev, [callData.caller.id]: callData.caller.name }));
    }

    fetch(`${apiBaseUrl}/api/team-chats/conversations/${callData.conversationId}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data && data.data.members) {
          const namesMap: Record<string, string> = {};
          data.data.members.forEach((m: any) => {
            if (m.userId) {
              const uId = typeof m.userId === 'object' ? m.userId._id : m.userId;
              const uName = typeof m.userId === 'object' ? m.userId.name : (m.userName || 'Team Member');
              if (uId) namesMap[uId] = uName;
            }
          });
          setParticipantNames((prev) => ({ ...prev, ...namesMap }));
        }
      })
      .catch((err) => console.warn('[TeamCallModal] Fetch members error:', err));
  }, [callData?.conversationId]);

  // Play / Stop Ringtone Sound (Incoming Call Only)
  const startRingtone = () => {
    try {
      if (!ringtoneRef.current) {
        ringtoneRef.current = new Audio('/ringtone-1.mp3');
        ringtoneRef.current.loop = true;
      }
      ringtoneRef.current.currentTime = 0;
      const playPromise = ringtoneRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => console.warn('[Ringtone] Play error:', err));
      }
    } catch (e) {
      console.warn('[Ringtone] Audio error:', e);
    }
  };

  const stopRingtone = () => {
    if (ringtoneRef.current) {
      try {
        ringtoneRef.current.pause();
        ringtoneRef.current.currentTime = 0;
      } catch (e) {}
    }
  };

  useEffect(() => {
    if (!callData) return;

    const initialState = callData.status === 'RINGING' && callData.role === 'caller' ? 'CALLING' : callData.status;
    setCallState(initialState);
    setIsVideoOff(callData.type === 'audio');

    // Start Ringtone ONLY for incoming calls (callee receiving a call, NOT when user initiates a call)
    if (initialState === 'RINGING' && callData.role === 'callee') {
      startRingtone();
    }

    // Initialize WebRTC Engine
    const engine = new TeamWebRTCEngine();
    rtcEngineRef.current = engine;

    // Listen to remote streams
    engine.onRemoteStream((targetUserId, stream) => {
      setRemoteStreams((prev) => new Map(prev).set(targetUserId, stream));
    });

    // Listen to ICE candidates and emit via socket
    engine.onIceCandidate((targetUserId, candidate) => {
      socket?.emit('team_call:signal', {
        callId: callData.callId,
        targetUserId,
        senderUserId: currentUserId,
        signalType: 'ice-candidate',
        payload: candidate
      });
    });

    // Handle connection state changes
    engine.onConnectionStateChange((_targetUserId, state) => {
      if (state === 'connected' && (callStateRef.current !== 'RINGING' || callData.role === 'caller')) {
        stopRingtone();
        setCallState('CONNECTED');
      }
    });

    // If user is caller, acquire media immediately and start dialing
    if (callData.role === 'caller') {
      initiateCallerMedia(engine, callData.type);
    }

    // Listen to screen share ended event (native browser UI stop button)
    engine.onScreenShareEnded(() => {
      setIsScreenSharing(false);
      const localStream = engine.getLocalStream();
      if (localVideoRef.current && localStream) {
        localVideoRef.current.srcObject = localStream;
      }
      // Notify remote peers that screen sharing has stopped
      socket?.emit('team_call:signal', {
        callId: callData.callId,
        senderUserId: currentUserId,
        signalType: 'screen-share-status',
        payload: { isSharing: false }
      });
    });

    // Socket signaling event listeners
    const handleIncomingSignal = async (data: any) => {
      if (data.callId !== callData.callId) return;

      if (data.signalType === 'screen-share-status') {
        const isSharing = !!data.payload?.isSharing;
        setScreenShareUserIds((prev) => {
          const updated = new Set(prev);
          if (isSharing) {
            updated.add(data.senderUserId);
          } else {
            updated.delete(data.senderUserId);
          }
          return updated;
        });
        return;
      }

      // ABSOLUTE AUTO-PICKUP GUARD:
      // If local user is ringing callee (has NOT clicked Accept yet), ignore incoming SDP offers/answers!
      if (callStateRef.current === 'RINGING' && callData.role === 'callee') {
        console.log(`[WebRTC Signal] Ignoring SDP ${data.signalType} from ${data.senderUserId} because local callee is still ringing.`);
        return;
      }

      if (data.signalType === 'offer') {
        console.log(`[WebRTC Signal] Received SDP Offer from ${data.senderUserId}`);
        const answer = await engine.handleOfferAndCreateAnswer(data.senderUserId, data.payload);
        socket?.emit('team_call:signal', {
          callId: callData.callId,
          targetUserId: data.senderUserId,
          senderUserId: currentUserId,
          signalType: 'answer',
          payload: answer
        });
      } else if (data.signalType === 'answer') {
        console.log(`[WebRTC Signal] Received SDP Answer from ${data.senderUserId}`);
        await engine.handleAnswer(data.senderUserId, data.payload);
        stopRingtone();
        setCallState('CONNECTED');
      } else if (data.signalType === 'ice-candidate') {
        await engine.handleIceCandidate(data.senderUserId, data.payload);
      }
    };

    const handleCallAccepted = async (data: any) => {
      if (data.callId !== callData.callId) return;

      const acceptedUserId = data.acceptedBy?.id;
      if (data.acceptedBy?.name && acceptedUserId) {
        setParticipantNames((prev) => ({ ...prev, [acceptedUserId]: data.acceptedBy.name }));
      }

      if (Array.isArray(data.joinedParticipants)) {
        const namesMap: Record<string, string> = {};
        data.joinedParticipants.forEach((p: any) => {
          if (p.id && p.name) namesMap[p.id] = p.name;
        });
        setParticipantNames((prev) => ({ ...prev, ...namesMap }));
      }

      // PREVENT AUTO-PICKUP BUG:
      if (callStateRef.current === 'RINGING' && callData.role === 'callee') {
        console.log(`[Team Call] Remote user ${acceptedUserId} joined, but local user is still ringing. Keeping ring alert active.`);
        return;
      }

      stopRingtone();
      setCallState('CONNECTED');

      // Send screen share status to newly joined user if local user is sharing
      if (acceptedUserId && acceptedUserId !== currentUserId && engine.getIsScreenSharing()) {
        socket?.emit('team_call:signal', {
          callId: callData.callId,
          targetUserId: acceptedUserId,
          senderUserId: currentUserId,
          signalType: 'screen-share-status',
          payload: { isSharing: true }
        });
      }

      // Every active member creates an SDP Offer to the newly joined participant
      if (acceptedUserId && acceptedUserId !== currentUserId) {
        console.log(`[WebRTC Peer Mesh] Active participant ${currentUserId} creating SDP Offer to newly joined participant: ${acceptedUserId}`);
        const offer = await engine.createOffer(acceptedUserId);
        socket?.emit('team_call:signal', {
          callId: callData.callId,
          targetUserId: acceptedUserId,
          senderUserId: currentUserId,
          signalType: 'offer',
          payload: offer
        });
      }
    };

    const handleCallRejected = (data: any) => {
      if (data.callId !== callData.callId) return;
      stopRingtone();
      if (data.isCallEnded) {
        setCallState('REJECTED');
        setTimeout(() => handleCleanupAndClose(), 2000);
      }
    };

    const handleCallEnded = (data: any) => {
      if (data.callId !== callData.callId) return;

      if (data.leftUserId && !data.isCallEnded) {
        // Individual participant left in a multi-user group call
        console.log(`[WebRTC Participant Left] ${data.leftUserId} left the call`);
        engine.closePeerConnection(data.leftUserId);
        setRemoteStreams((prev) => {
          const updated = new Map(prev);
          updated.delete(data.leftUserId);
          return updated;
        });
        return;
      }

      stopRingtone();
      setCallState('ENDED');
      setTimeout(() => handleCleanupAndClose(), 1500);
    };

    socket?.on('team_call:signal', handleIncomingSignal);
    socket?.on('team_call:accepted', handleCallAccepted);
    socket?.on('team_call:rejected', handleCallRejected);
    socket?.on('team_call:ended', handleCallEnded);

    return () => {
      socket?.off('team_call:signal', handleIncomingSignal);
      socket?.off('team_call:accepted', handleCallAccepted);
      socket?.off('team_call:rejected', handleCallRejected);
      socket?.off('team_call:ended', handleCallEnded);
      stopRingtone();
      handleCleanup();
    };
  }, [callData]);

  // Duration timer when connected
  useEffect(() => {
    if (callState === 'CONNECTED') {
      stopRingtone();
      timerRef.current = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callState]);

  const initiateCallerMedia = async (engine: TeamWebRTCEngine, type: 'audio' | 'video') => {
    const res = await engine.acquireLocalMedia(type);
    if (res.permissionError) {
      setPermissionError(res.permissionError);
    } else if (res.stream && localVideoRef.current) {
      localVideoRef.current.srcObject = res.stream;
    }
  };

  const handleAcceptCall = async () => {
    if (!callData || !rtcEngineRef.current) return;
    setPermissionError(null);
    stopRingtone();

    const res = await rtcEngineRef.current.acquireLocalMedia(callData.type);
    if (res.permissionError) {
      setPermissionError(res.permissionError);
      return;
    }

    if (res.stream && localVideoRef.current) {
      localVideoRef.current.srcObject = res.stream;
    }

    try {
      const response = await fetch(`${apiBaseUrl}/api/team-calls/${callData.callId}/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (data.success && Array.isArray(data.joinedParticipants)) {
        const namesMap: Record<string, string> = {};
        data.joinedParticipants.forEach((p: any) => {
          if (p.id && p.name) namesMap[p.id] = p.name;
        });
        setParticipantNames((prev) => ({ ...prev, ...namesMap }));

        // Send offers to existing joined participants after a brief delay if connection not yet established
        setTimeout(async () => {
          if (!rtcEngineRef.current) return;
          for (const p of data.joinedParticipants) {
            if (p.id && p.id !== currentUserId) {
              if (!remoteStreams.has(p.id)) {
                console.log(`[WebRTC Peer Mesh] Backup Offer to existing participant: ${p.id}`);
                const offer = await rtcEngineRef.current.createOffer(p.id);
                socket?.emit('team_call:signal', {
                  callId: callData.callId,
                  targetUserId: p.id,
                  senderUserId: currentUserId,
                  signalType: 'offer',
                  payload: offer
                });
              }
            }
          }
        }, 1200);
      }
      setCallState('CONNECTED');
    } catch (err) {
      console.error('Accept call API error:', err);
    }
  };

  const handleDeclineCall = async () => {
    stopRingtone();
    if (!callData) return;
    try {
      await fetch(`${apiBaseUrl}/api/team-calls/${callData.callId}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
    } catch (err) {
      console.error('Decline call API error:', err);
    } finally {
      handleCleanupAndClose();
    }
  };

  const handleEndCall = async () => {
    stopRingtone();
    if (!callData) return;
    try {
      await fetch(`${apiBaseUrl}/api/team-calls/${callData.callId}/end`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
    } catch (err) {
      console.error('End call API error:', err);
    } finally {
      handleCleanupAndClose();
    }
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    rtcEngineRef.current?.toggleAudio(!next);
  };

  const toggleVideo = () => {
    const next = !isVideoOff;
    setIsVideoOff(next);
    rtcEngineRef.current?.toggleVideo(!next);
  };

  const notifyScreenShareStatus = (isSharing: boolean) => {
    if (!callData) return;
    const remoteUserIds = Array.from(remoteStreams.keys());
    remoteUserIds.forEach((targetUserId) => {
      socket?.emit('team_call:signal', {
        callId: callData.callId,
        targetUserId,
        senderUserId: currentUserId,
        signalType: 'screen-share-status',
        payload: { isSharing }
      });
    });
  };

  const handleToggleScreenShare = async () => {
    if (!rtcEngineRef.current || !callData) return;

    if (isScreenSharing) {
      await rtcEngineRef.current.stopScreenShare();
      setIsScreenSharing(false);
      const localStream = rtcEngineRef.current.getLocalStream();
      if (localVideoRef.current && localStream) {
        localVideoRef.current.srcObject = localStream;
      }
      notifyScreenShareStatus(false);
    } else {
      if (screenShareUserIds.size > 0 && !screenShareUserIds.has(currentUserId)) {
        setScreenShareNotice('Another participant is currently sharing their screen.');
        setTimeout(() => setScreenShareNotice(null), 3500);
        return;
      }

      const res = await rtcEngineRef.current.startScreenShare();
      if (res.cancelled) {
        setScreenShareNotice('Screen sharing was cancelled.');
        setTimeout(() => setScreenShareNotice(null), 3500);
        return;
      }

      if (!res.success || !res.stream) {
        setScreenShareNotice(res.error || 'Failed to start screen sharing.');
        setTimeout(() => setScreenShareNotice(null), 4000);
        return;
      }

      setIsScreenSharing(true);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = res.stream;
      }
      notifyScreenShareStatus(true);
    }
  };

  const handleCleanup = () => {
    stopRingtone();
    if (timerRef.current) clearInterval(timerRef.current);
    rtcEngineRef.current?.closeAll();
  };

  const handleCleanupAndClose = () => {
    handleCleanup();
    onClose();
  };

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remainingSecs.toString().padStart(2, '0')}`;
  };

  if (!callData) return null;

  // Render Permission Error Screen
  if (permissionError) {
    return (
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 999999,
        background: 'rgba(0, 0, 0, 0.85)',
        backdropFilter: 'blur(16px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        fontFamily: 'Inter, system-ui, sans-serif'
      }}>
        <div style={{
          background: '#18191c',
          border: '1px solid rgba(239, 68, 68, 0.4)',
          borderRadius: '24px',
          maxWidth: '440px',
          width: '100%',
          padding: '32px',
          textAlign: 'center',
          boxShadow: '0 25px 50px -12px rgba(0,0,0,0.8)',
          color: '#ffffff'
        }}>
          <div style={{
            width: '64px',
            height: '64px',
            background: 'rgba(239, 68, 68, 0.15)',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#ef4444'
          }}>
            <AlertCircle size={32} />
          </div>
          <h3 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '8px' }}>
            Microphone / Camera Permission Required
          </h3>
          <p style={{ color: '#9ca3af', fontSize: '13px', marginBottom: '20px', lineHeight: '1.5' }}>
            Your browser has blocked access to your media device. Please allow media permissions from your browser's site settings address bar.
          </p>
          <div style={{
            background: '#222429',
            padding: '14px',
            borderRadius: '12px',
            textAlign: 'left',
            fontSize: '12px',
            color: '#cbd5e1',
            marginBottom: '24px',
            lineHeight: '1.6'
          }}>
            <p>1. Click the lock/tune icon near the browser URL bar.</p>
            <p>2. Toggle Microphone and Camera permissions to <b>Allow</b>.</p>
            <p>3. Click <b>Try Again</b> below.</p>
          </div>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
            <button
              onClick={() => {
                setPermissionError(null);
                if (callData.role === 'callee') handleAcceptCall();
                else if (rtcEngineRef.current) initiateCallerMedia(rtcEngineRef.current, callData.type);
              }}
              style={{
                padding: '12px 24px',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#ffffff',
                border: 'none',
                borderRadius: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '14px'
              }}
            >
              <RefreshCw size={16} /> Try Again
            </button>
            <button
              onClick={handleDeclineCall}
              style={{
                padding: '12px 20px',
                background: '#334155',
                color: '#e2e8f0',
                border: 'none',
                borderRadius: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: '14px'
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Incoming Call Ringing Popup Box
  if (callState === 'RINGING' && callData.role === 'callee') {
    return (
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 999999,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        fontFamily: 'Inter, system-ui, sans-serif'
      }}>
        <div style={{
          background: 'linear-gradient(145deg, #1a1b20, #121316)',
          border: '1px solid rgba(16, 185, 129, 0.4)',
          borderRadius: '24px',
          maxWidth: '380px',
          width: '100%',
          padding: '32px',
          textAlign: 'center',
          boxShadow: '0 25px 50px -12px rgba(0,0,0,0.9)',
          color: '#ffffff'
        }}>
          {/* Pulsing Avatar Container */}
          <div style={{
            position: 'relative',
            width: '90px',
            height: '90px',
            margin: '0 auto 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <div style={{
              position: 'absolute',
              inset: '-10px',
              borderRadius: '50%',
              border: '2px solid rgba(16, 185, 129, 0.5)',
              animation: 'pulse 1.5s infinite'
            }} />
            <div style={{
              width: '80px',
              height: '80px',
              background: 'linear-gradient(135deg, #10b981, #059669)',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              fontSize: '32px',
              fontWeight: 700,
              boxShadow: '0 10px 25px rgba(16, 185, 129, 0.4)'
            }}>
              {callData.type === 'video' ? <Video size={36} /> : <Phone size={36} />}
            </div>
          </div>

          <h4 style={{
            fontSize: '11px',
            textTransform: 'uppercase',
            letterSpacing: '1.5px',
            color: '#10b981',
            fontWeight: 700,
            marginBottom: '6px'
          }}>
            Incoming Team {callData.type === 'video' ? 'Video' : 'Audio'} Call
          </h4>
          <h3 style={{ fontSize: '22px', fontWeight: 800, margin: '0 0 4px 0', color: '#ffffff' }}>
            {callData.conversationName || callData.caller.name}
          </h3>
          <p style={{ color: '#9ca3af', fontSize: '13px', margin: '0 0 28px 0' }}>
            {callData.caller.name} is calling you...
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '32px' }}>
            <button
              onClick={handleDeclineCall}
              style={{
                width: '60px',
                height: '60px',
                background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                border: 'none',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(239, 68, 68, 0.4)',
                transition: 'transform 0.2s'
              }}
              title="Decline Call"
            >
              <PhoneOff size={26} />
            </button>

            <button
              onClick={handleAcceptCall}
              style={{
                width: '60px',
                height: '60px',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                border: 'none',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(16, 185, 129, 0.4)',
                transition: 'transform 0.2s'
              }}
              title="Accept Call"
            >
              <Phone size={26} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active / Dialing Call Fullscreen View Modal (Google Meet Style)
  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 999999,
      background: '#111216',
      display: 'flex',
      flexDirection: 'column',
      fontFamily: 'Inter, system-ui, sans-serif',
      color: '#ffffff',
      overflow: 'hidden'
    }}>
      {/* Top Header Navigation */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '16px 28px',
        background: 'rgba(21, 23, 28, 0.95)',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexGrow: 1 }}>
          <div style={{
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            background: callState === 'CONNECTED' ? '#10b981' : '#f59e0b',
            boxShadow: `0 0 10px ${callState === 'CONNECTED' ? '#10b981' : '#f59e0b'}`
          }} />
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#ffffff' }}>
              {callData.conversationName || 'Team Call'}
            </h3>
            <span style={{ fontSize: '12px', color: callState === 'CONNECTED' ? '#10b981' : '#9ca3af', fontWeight: 600 }}>
              {callState === 'CONNECTED' ? `Connected · ${formatDuration(duration)}` : callState === 'CALLING' ? 'Calling target team members...' : callState}
            </span>
          </div>
        </div>

        <button
          onClick={handleEndCall}
          style={{
            background: 'rgba(255, 255, 255, 0.1)',
            border: 'none',
            color: '#9ca3af',
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer'
          }}
          title="End Call"
        >
          <X size={20} />
        </button>
      </div>

      {/* Screen Share Toast Notice Overlay */}
      {screenShareNotice && (
        <div style={{
          position: 'absolute',
          top: '70px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(30, 41, 59, 0.95)',
          border: '1px solid rgba(59, 130, 246, 0.4)',
          borderRadius: '12px',
          padding: '10px 20px',
          color: '#ffffff',
          fontSize: '13px',
          fontWeight: 600,
          zIndex: 100,
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <AlertCircle size={16} color="#60a5fa" />
          <span>{screenShareNotice}</span>
        </div>
      )}

      {/* Dedicated Hidden Audio Output Elements for Remote Participants */}
      {Array.from(remoteStreams.entries()).map(([userId, stream]) => (
        <audio
          key={`remote-audio-${userId}`}
          autoPlay
          playsInline
          muted={false}
          ref={(el) => {
            if (el && el.srcObject !== stream) {
              el.srcObject = stream;
              el.play().catch(err => console.warn(`[Audio Output ${userId}] Play error:`, err));
            }
          }}
          style={{ display: 'none' }}
        />
      ))}

      {/* Main Video & Audio Call Container (Google Meet Style) */}
      <div style={{
        flexGrow: 1,
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        overflow: 'hidden'
      }}>
        {/* Remote Participant Tiles Grid */}
        <div style={{
          width: '100%',
          height: '100%',
          display: 'grid',
          gridTemplateColumns: remoteStreams.size > 1 ? 'repeat(auto-fit, minmax(340px, 1fr))' : '1fr',
          gap: '16px',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          {Array.from(remoteStreams.entries()).map(([userId, stream]) => {
            const name = participantNames[userId] || (callData.caller?.id === userId ? callData.caller.name : 'Team Member');
            const theme = getUserTheme(userId || name);
            const isVideoActive = callData.type === 'video' && hasActiveVideoTrack(stream);
            const isRemoteSharingScreen = screenShareUserIds.has(userId);

            return (
              <div key={userId} style={{
                position: 'relative',
                width: '100%',
                height: '100%',
                background: theme.bgGradient,
                borderRadius: '20px',
                overflow: 'hidden',
                border: isRemoteSharingScreen ? '2px solid #3b82f6' : '1px solid rgba(255, 255, 255, 0.12)',
                boxShadow: isRemoteSharingScreen ? '0 0 25px rgba(59, 130, 246, 0.5)' : '0 15px 30px rgba(0,0,0,0.6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                {isVideoActive ? (
                  <video
                    autoPlay
                    playsInline
                    ref={(el) => {
                      if (el && el.srcObject !== stream) el.srcObject = stream;
                    }}
                    style={{ width: '100%', height: '100%', objectFit: isRemoteSharingScreen ? 'contain' : 'cover' }}
                  />
                ) : (
                  /* Google Meet Avatar Initial Circle with User Color Theme */
                  <div style={{
                    width: '110px',
                    height: '110px',
                    borderRadius: '50%',
                    background: theme.avatarBg,
                    backdropFilter: 'blur(10px)',
                    border: `3px solid ${theme.avatarBorder}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: theme.textColor,
                    fontSize: '46px',
                    fontWeight: 800,
                    boxShadow: '0 12px 32px rgba(0,0,0,0.4)'
                  }}>
                    {getInitial(name)}
                  </div>
                )}

                {/* Top-Left Remote Screen Sharing Badge */}
                {isRemoteSharingScreen && (
                  <div style={{
                    position: 'absolute',
                    top: '16px',
                    left: '16px',
                    background: '#3b82f6',
                    color: '#ffffff',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 4px 12px rgba(59, 130, 246, 0.4)',
                    zIndex: 5
                  }}>
                    <Monitor size={14} />
                    <span>{name} is sharing screen</span>
                  </div>
                )}

                {/* Bottom-Left Participant Name Badge */}
                <div style={{
                  position: 'absolute',
                  bottom: '16px',
                  left: '16px',
                  background: 'rgba(0, 0, 0, 0.75)',
                  backdropFilter: 'blur(8px)',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: '1px solid rgba(255, 255, 255, 0.15)'
                }}>
                  <span>{name}</span>
                </div>

                {/* Top-Right Mic Status Indicator */}
                <div style={{
                  position: 'absolute',
                  top: '16px',
                  right: '16px',
                  width: '34px',
                  height: '34px',
                  borderRadius: '50%',
                  background: 'rgba(0, 0, 0, 0.75)',
                  backdropFilter: 'blur(8px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#10b981',
                  border: '1px solid rgba(255, 255, 255, 0.15)'
                }}>
                  <Mic size={18} />
                </div>
              </div>
            );
          })}

          {remoteStreams.size === 0 && (() => {
            const targetName = callData.conversationName || callData.caller.name || 'Team Member';
            const theme = getUserTheme(callData.caller?.id || callData.conversationId || targetName);

            return (
              <div style={{
                width: '100%',
                height: '100%',
                background: theme.bgGradient,
                borderRadius: '20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                position: 'relative',
                boxShadow: '0 15px 30px rgba(0,0,0,0.6)',
                border: '1px solid rgba(255, 255, 255, 0.12)'
              }}>
                <div style={{
                  width: '110px',
                  height: '110px',
                  borderRadius: '50%',
                  background: theme.avatarBg,
                  backdropFilter: 'blur(10px)',
                  border: `3px solid ${theme.avatarBorder}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: theme.textColor,
                  fontSize: '46px',
                  fontWeight: 800,
                  margin: '0 auto 16px',
                  boxShadow: '0 12px 32px rgba(0,0,0,0.4)'
                }}>
                  {getInitial(targetName)}
                </div>
                <h3 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#ffffff' }}>
                  {targetName}
                </h3>
                <p style={{ color: '#e2e8f0', fontSize: '14px', margin: 0, fontWeight: 500 }}>
                  {callState === 'CONNECTED' ? 'Call connected' : 'Ringing target team members...'}
                </p>

                <div style={{
                  position: 'absolute',
                  bottom: '16px',
                  left: '16px',
                  background: 'rgba(0, 0, 0, 0.75)',
                  backdropFilter: 'blur(8px)',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#ffffff',
                  border: '1px solid rgba(255, 255, 255, 0.15)'
                }}>
                  {targetName}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Local User PiP Tile at Bottom Right (Google Meet Style) */}
        {(() => {
          const localTheme = getUserTheme(currentUserId || currentUserName);

          return (
            <div style={{
              position: 'absolute',
              bottom: '24px',
              right: '24px',
              width: '220px',
              height: '140px',
              background: localTheme.bgGradient,
              borderRadius: '16px',
              overflow: 'hidden',
              border: isScreenSharing ? '2px solid #3b82f6' : '2px solid rgba(255, 255, 255, 0.25)',
              boxShadow: isScreenSharing ? '0 0 20px rgba(59, 130, 246, 0.6)' : '0 12px 32px rgba(0,0,0,0.8)',
              zIndex: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              {callData.type === 'video' && (!isVideoOff || isScreenSharing) ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: isScreenSharing ? 'contain' : 'cover',
                    transform: isScreenSharing ? 'none' : 'scaleX(-1)'
                  }}
                />
              ) : (
                <div style={{
                  width: '60px',
                  height: '60px',
                  borderRadius: '50%',
                  background: localTheme.avatarBg,
                  backdropFilter: 'blur(6px)',
                  border: `2.5px solid ${localTheme.avatarBorder}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: localTheme.textColor,
                  fontSize: '26px',
                  fontWeight: 800,
                  boxShadow: '0 6px 18px rgba(0,0,0,0.3)'
                }}>
                  {getInitial(currentUserName)}
                </div>
              )}

              <div style={{
                position: 'absolute',
                bottom: '8px',
                left: '8px',
                background: isScreenSharing ? 'rgba(59, 130, 246, 0.9)' : 'rgba(0, 0, 0, 0.75)',
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: 600,
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                border: '1px solid rgba(255, 255, 255, 0.15)'
              }}>
                {isScreenSharing ? <Monitor size={12} /> : null}
                <span>{isScreenSharing ? 'You are sharing your screen' : `You (${currentUserName})`}</span>
              </div>

              <div style={{
                position: 'absolute',
                top: '8px',
                right: '8px',
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                background: isMuted ? 'rgba(239, 68, 68, 0.9)' : 'rgba(0, 0, 0, 0.75)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                border: '1px solid rgba(255, 255, 255, 0.15)'
              }}>
                {isMuted ? <MicOff size={14} /> : <Mic size={14} />}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Bottom Floating Call Control Bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        background: 'rgba(18, 19, 23, 0.95)',
        borderTop: '1px solid rgba(255, 255, 255, 0.08)'
      }}>
        <div style={{
          background: 'rgba(30, 32, 38, 0.9)',
          border: '1px solid rgba(255, 255, 255, 0.15)',
          borderRadius: '50px',
          padding: '10px 24px',
          display: 'flex',
          alignItems: 'center',
          gap: '20px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
        }}>
          {/* Mute Button */}
          <button
            onClick={toggleMute}
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              border: 'none',
              background: isMuted ? '#ef4444' : 'rgba(255, 255, 255, 0.12)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'background 0.2s'
            }}
            title={isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
          >
            {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
          </button>

          {/* Camera Button (for video call) */}
          {callData.type === 'video' && (
            <button
              onClick={toggleVideo}
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                border: 'none',
                background: isVideoOff ? '#ef4444' : 'rgba(255, 255, 255, 0.12)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'background 0.2s'
              }}
              title={isVideoOff ? 'Turn Camera On' : 'Turn Camera Off'}
            >
              {isVideoOff ? <VideoOff size={22} /> : <Video size={22} />}
            </button>
          )}

          {/* Share Screen Button (for video call) */}
          {callData.type === 'video' && callState === 'CONNECTED' && (
            <button
              onClick={handleToggleScreenShare}
              style={{
                height: '52px',
                padding: '0 20px',
                borderRadius: '26px',
                border: 'none',
                background: isScreenSharing ? '#3b82f6' : 'rgba(255, 255, 255, 0.12)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '14px',
                transition: 'background 0.2s',
                boxShadow: isScreenSharing ? '0 0 15px rgba(59, 130, 246, 0.5)' : 'none'
              }}
              title={isScreenSharing ? 'Stop Sharing Screen' : 'Share Screen'}
            >
              {isScreenSharing ? <MonitorOff size={20} /> : <Monitor size={20} />}
              <span>{isScreenSharing ? 'Stop Sharing' : 'Share Screen'}</span>
            </button>
          )}

          {/* End Call Button */}
          <button
            onClick={handleEndCall}
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              border: 'none',
              background: 'linear-gradient(135deg, #ef4444, #dc2626)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 6px 16px rgba(239, 68, 68, 0.4)',
              transition: 'transform 0.2s'
            }}
            title="Leave / End Call"
          >
            <PhoneOff size={24} />
          </button>
        </div>
      </div>
    </div>
  );
};
