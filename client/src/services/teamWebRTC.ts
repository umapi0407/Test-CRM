/**
 * TeamWebRTCEngine - Reusable Mesh WebRTC Call Engine for Team Audio & Video Calling
 * Supports pair-by-pair peer connections, ICE candidate queuing, late-joiners, and stats monitoring.
 */

export interface RTCConfigurationOptions {
  iceServers?: RTCIceServer[];
}

export interface PermissionErrorResult {
  errorType: 'NotAllowedError' | 'NotFoundError' | 'NotReadableError' | 'OverconstrainedError' | 'UnknownError';
  message: string;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19020' },
  { urls: 'stun:stun.l.google.com:19302' }
];

function optimizeOpusAudioSDP(sdp: string): string {
  if (!sdp) return sdp;
  try {
    return sdp.replace(/a=fmtp:(\d+)\s+(.*)/g, (match, pt, params) => {
      if (!params.includes('useinbandfec=1')) {
        return `a=fmtp:${pt} ${params};useinbandfec=1;maxaveragebitrate=128000;usedtx=0`;
      }
      return match;
    });
  } catch (err) {
    return sdp;
  }
}

export class TeamWebRTCEngine {
  private localStream: MediaStream | null = null;
  private screenStream: MediaStream | null = null;
  private screenTrack: MediaStreamTrack | null = null;
  private isScreenSharing: boolean = false;
  private peerConnections: Map<string, RTCPeerConnection> = new Map(); // targetUserId -> RTCPeerConnection
  private iceCandidateQueues: Map<string, RTCIceCandidateInit[]> = new Map(); // targetUserId -> queued candidates
  private onRemoteStreamCallback?: (targetUserId: string, stream: MediaStream) => void;
  private onIceCandidateCallback?: (targetUserId: string, candidate: RTCIceCandidate) => void;
  private onConnectionStateCallback?: (targetUserId: string, state: RTCPeerConnectionState) => void;
  private onScreenShareEndedCallback?: () => void;

  private options: RTCConfigurationOptions;

  constructor(options: RTCConfigurationOptions = {}) {
    this.options = options;
  }

  /**
   * Request Local Microphone and Camera media stream with permission detection
   */
  async acquireLocalMedia(type: 'audio' | 'video'): Promise<{ stream?: MediaStream; permissionError?: PermissionErrorResult }> {
    try {
      const constraints: MediaStreamConstraints = {
        audio: {
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
          channelCount: { ideal: 1 },
          sampleRate: { ideal: 48000 }
        },
        video: type === 'video' ? {
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
          frameRate: { max: 30 }
        } : false
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.localStream = stream;

      // Update existing peer connections with new tracks if any
      this.peerConnections.forEach((pc) => {
        stream.getTracks().forEach((track) => {
          const senders = pc.getSenders();
          const existingSender = senders.find((s) => s.track && s.track.kind === track.kind);
          if (existingSender) {
            existingSender.replaceTrack(track);
          } else {
            pc.addTrack(track, stream);
          }
        });
      });

      return { stream };
    } catch (err: any) {
      console.error('[WebRTC Engine] getUserMedia error:', err);
      let errorType: PermissionErrorResult['errorType'] = 'UnknownError';

      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        errorType = 'NotAllowedError';
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        errorType = 'NotFoundError';
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        errorType = 'NotReadableError';
      } else if (err.name === 'OverconstrainedError') {
        errorType = 'OverconstrainedError';
      }

      return {
        permissionError: {
          errorType,
          message: err.message || 'Failed to acquire media devices.'
        }
      };
    }
  }

  /**
   * Get existing local stream
   */
  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  /**
   * Register Remote Stream Callback
   */
  onRemoteStream(callback: (targetUserId: string, stream: MediaStream) => void) {
    this.onRemoteStreamCallback = callback;
  }

  /**
   * Register ICE Candidate Callback
   */
  onIceCandidate(callback: (targetUserId: string, candidate: RTCIceCandidate) => void) {
    this.onIceCandidateCallback = callback;
  }

  /**
   * Register Connection State Change Callback
   */
  onConnectionStateChange(callback: (targetUserId: string, state: RTCPeerConnectionState) => void) {
    this.onConnectionStateCallback = callback;
  }

  /**
   * Create or retrieve existing peer connection for remote user
   */
  createPeerConnection(targetUserId: string): RTCPeerConnection {
    if (this.peerConnections.has(targetUserId)) {
      return this.peerConnections.get(targetUserId)!;
    }

    console.log(`[WebRTC Engine] Creating new RTCPeerConnection for remote user: ${targetUserId}`);
    const config: RTCConfiguration = {
      iceServers: this.options.iceServers || DEFAULT_ICE_SERVERS
    };

    const pc = new RTCPeerConnection(config);

    // Add local media tracks to this peer connection
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        if (track.kind === 'video' && this.isScreenSharing && this.screenTrack) {
          pc.addTrack(this.screenTrack, this.localStream!);
        } else {
          pc.addTrack(track, this.localStream!);
        }
      });
    }

    // Remote track received handler
    pc.ontrack = (event) => {
      console.log(`[WebRTC Engine] Remote track received from targetUserId=${targetUserId}, kind=${event.track.kind}`);
      if (event.streams && event.streams[0]) {
        if (this.onRemoteStreamCallback) {
          this.onRemoteStreamCallback(targetUserId, event.streams[0]);
        }
      }
    };

    // ICE candidate gathering event
    pc.onicecandidate = (event) => {
      if (event.candidate && this.onIceCandidateCallback) {
        this.onIceCandidateCallback(targetUserId, event.candidate);
      }
    };

    // Connection state change monitoring
    pc.onconnectionstatechange = () => {
      console.log(`[WebRTC Pair: ${targetUserId}] connectionState=${pc.connectionState}, iceConnectionState=${pc.iceConnectionState}`);
      if (this.onConnectionStateCallback) {
        this.onConnectionStateCallback(targetUserId, pc.connectionState);
      }
    };

    pc.oniceconnectionstatechange = () => {
      console.log(`[WebRTC Pair: ${targetUserId}] iceConnectionState=${pc.iceConnectionState}`);
    };

    this.peerConnections.set(targetUserId, pc);
    return pc;
  }

  /**
   * Create SDP Offer for target user
   */
  async createOffer(targetUserId: string): Promise<RTCSessionDescriptionInit> {
    const pc = this.createPeerConnection(targetUserId);
    const offer = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: true
    });
    if (offer.sdp) {
      offer.sdp = optimizeOpusAudioSDP(offer.sdp);
    }
    await pc.setLocalDescription(offer);
    console.log(`[WebRTC Engine] Created SDP Offer for ${targetUserId}`);
    return offer;
  }

  /**
   * Handle incoming SDP Offer and Create SDP Answer
   */
  async handleOfferAndCreateAnswer(targetUserId: string, offer: RTCSessionDescriptionInit): Promise<RTCSessionDescriptionInit> {
    const pc = this.createPeerConnection(targetUserId);

    if (pc.signalingState !== 'stable') {
      console.warn(`[WebRTC Engine] Remote offer received while signalingState is ${pc.signalingState} for ${targetUserId}. Resetting connection.`);
      // Rollback local offer if needed
      try {
        await pc.setLocalDescription({ type: 'rollback' } as any);
      } catch (e) {
        // ignore if browser doesn't support rollback
      }
    }

    if (offer.sdp) {
      offer.sdp = optimizeOpusAudioSDP(offer.sdp);
    }
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    console.log(`[WebRTC Engine] Set Remote Offer for ${targetUserId}`);

    // Drain queued ICE candidates received before remoteDescription was set
    await this.drainIceCandidateQueue(targetUserId);

    const answer = await pc.createAnswer();
    if (answer.sdp) {
      answer.sdp = optimizeOpusAudioSDP(answer.sdp);
    }
    await pc.setLocalDescription(answer);
    console.log(`[WebRTC Engine] Created SDP Answer for ${targetUserId}`);
    return answer;
  }

  /**
   * Handle incoming SDP Answer
   */
  async handleAnswer(targetUserId: string, answer: RTCSessionDescriptionInit): Promise<void> {
    const pc = this.peerConnections.get(targetUserId);
    if (pc && pc.signalingState !== 'stable') {
      if (answer.sdp) {
        answer.sdp = optimizeOpusAudioSDP(answer.sdp);
      }
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      console.log(`[WebRTC Engine] Set Remote Answer for ${targetUserId}`);
      // Drain queued ICE candidates
      await this.drainIceCandidateQueue(targetUserId);
    }
  }

  /**
   * Handle incoming ICE Candidate with Queuing
   */
  async handleIceCandidate(targetUserId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const pc = this.peerConnections.get(targetUserId);
    if (pc && pc.remoteDescription && pc.remoteDescription.type) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
        console.log(`[WebRTC Engine] Added ICE candidate for ${targetUserId}`);
      } catch (err) {
        console.error(`[WebRTC Engine] Error adding ICE candidate for ${targetUserId}:`, err);
      }
    } else {
      // Queue candidate if remoteDescription is not set yet
      if (!this.iceCandidateQueues.has(targetUserId)) {
        this.iceCandidateQueues.set(targetUserId, []);
      }
      this.iceCandidateQueues.get(targetUserId)!.push(candidate);
      console.log(`[WebRTC Engine] Queued early ICE candidate for ${targetUserId}`);
    }
  }

  /**
   * Drain queued ICE candidates after remote description is set
   */
  private async drainIceCandidateQueue(targetUserId: string): Promise<void> {
    const queue = this.iceCandidateQueues.get(targetUserId) || [];
    const pc = this.peerConnections.get(targetUserId);
    if (!pc) return;

    while (queue.length > 0) {
      const candidate = queue.shift();
      if (candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
          console.log(`[WebRTC Engine] Processed queued ICE candidate for ${targetUserId}`);
        } catch (err) {
          console.error(`[WebRTC Engine] Error processing queued candidate for ${targetUserId}:`, err);
        }
      }
    }
  }

  /**
   * Toggle Mute Microphone
   */
  toggleAudio(enabled: boolean) {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
  }

  /**
   * Toggle Camera Video
   */
  toggleVideo(enabled: boolean) {
    if (this.localStream) {
      this.localStream.getVideoTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
  }

  /**
   * Close peer connection for single participant leaving
   */
  closePeerConnection(targetUserId: string) {
    const pc = this.peerConnections.get(targetUserId);
    if (pc) {
      pc.close();
      this.peerConnections.delete(targetUserId);
      this.iceCandidateQueues.delete(targetUserId);
      console.log(`[WebRTC Engine] Closed peer connection for participant: ${targetUserId}`);
    }
  }

  /**
   * Register Screen Share Ended Callback
   */
  onScreenShareEnded(callback: () => void) {
    this.onScreenShareEndedCallback = callback;
  }

  getIsScreenSharing(): boolean {
    return this.isScreenSharing;
  }

  getScreenStream(): MediaStream | null {
    return this.screenStream;
  }

  /**
   * Start Screen Sharing using native browser getDisplayMedia and replaceTrack on existing peer connections
   */
  async startScreenShare(): Promise<{ success: boolean; stream?: MediaStream; error?: string; cancelled?: boolean }> {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      return {
        success: false,
        error: 'Screen sharing is not supported in this browser.'
      };
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true
      });

      const videoTrack = displayStream.getVideoTracks()[0];
      if (!videoTrack) {
        displayStream.getTracks().forEach((t) => t.stop());
        return { success: false, error: 'No video track found in screen stream.' };
      }

      this.screenStream = displayStream;
      this.screenTrack = videoTrack;
      this.isScreenSharing = true;

      // Handle browser's native "Stop sharing" bar/button
      videoTrack.onended = () => {
        console.log('[WebRTC Engine] Native screen share stopped by browser UI');
        this.stopScreenShare();
        if (this.onScreenShareEndedCallback) {
          this.onScreenShareEndedCallback();
        }
      };

      // Replace outgoing video track on all existing peer connections
      const cameraTrack = this.localStream?.getVideoTracks()[0] || null;

      this.peerConnections.forEach(async (pc, targetUserId) => {
        try {
          const senders = pc.getSenders();
          const videoSender = senders.find((s) => (s.track && s.track.kind === 'video') || (cameraTrack && s.track === cameraTrack));

          if (videoSender) {
            console.log(`[WebRTC Engine] Replacing camera track with screen track for ${targetUserId}`);
            await videoSender.replaceTrack(videoTrack);
          } else {
            console.log(`[WebRTC Engine] Adding screen video track to peer connection for ${targetUserId}`);
            pc.addTrack(videoTrack, displayStream);
          }
        } catch (err) {
          console.error(`[WebRTC Engine] Error replacing track for ${targetUserId}:`, err);
        }
      });

      return { success: true, stream: displayStream };
    } catch (err: any) {
      console.warn('[WebRTC Engine] getDisplayMedia error:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError' || err.name === 'AbortError') {
        return {
          success: false,
          cancelled: true,
          error: 'Screen sharing was cancelled.'
        };
      }
      return {
        success: false,
        error: err.message || 'Failed to start screen sharing.'
      };
    }
  }

  /**
   * Stop Screen Sharing and restore original camera video track
   */
  async stopScreenShare(): Promise<void> {
    if (!this.isScreenSharing) return;

    console.log('[WebRTC Engine] Stopping screen sharing & restoring camera video track...');
    this.isScreenSharing = false;

    const cameraTrack = this.localStream?.getVideoTracks()[0] || null;

    // Restore camera track on all peer connections via replaceTrack
    for (const [targetUserId, pc] of this.peerConnections.entries()) {
      try {
        const senders = pc.getSenders();
        const videoSender = senders.find((s) => s.track === this.screenTrack || (s.track && s.track.kind === 'video'));
        if (videoSender) {
          console.log(`[WebRTC Engine] Restoring camera track for ${targetUserId}`);
          await videoSender.replaceTrack(cameraTrack);
        }
      } catch (err) {
        console.error(`[WebRTC Engine] Error restoring camera track for ${targetUserId}:`, err);
      }
    }

    // Clean up screen tracks and stream
    if (this.screenTrack) {
      this.screenTrack.onended = null;
      this.screenTrack.stop();
      this.screenTrack = null;
    }
    if (this.screenStream) {
      this.screenStream.getTracks().forEach((t) => t.stop());
      this.screenStream = null;
    }
  }

  /**
   * Clean up all media tracks and close all peer connections
   */
  closeAll() {
    this.stopScreenShare();

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop());
      this.localStream = null;
    }

    this.peerConnections.forEach((pc, targetUserId) => {
      pc.close();
      console.log(`[WebRTC Engine] Closed peer connection: ${targetUserId}`);
    });
    this.peerConnections.clear();
    this.iceCandidateQueues.clear();
  }

  /**
   * Debugging helper: log WebRTC stats for peer connections
   */
  async logStats(targetUserId: string) {
    const pc = this.peerConnections.get(targetUserId);
    if (!pc) return;
    try {
      const stats = await pc.getStats();
      stats.forEach((report) => {
        if (report.type === 'inbound-rtp' && report.kind === 'audio') {
          console.log(`[WebRTC Stats ${targetUserId}] Inbound Audio: packetsReceived=${report.packetsReceived}, bytesReceived=${report.bytesReceived}`);
        }
        if (report.type === 'outbound-rtp' && report.kind === 'audio') {
          console.log(`[WebRTC Stats ${targetUserId}] Outbound Audio: packetsSent=${report.packetsSent}, bytesSent=${report.bytesSent}`);
        }
      });
    } catch (err) {
      // ignore
    }
  }
}
