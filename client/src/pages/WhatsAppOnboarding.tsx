import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  Loader2,
  Lock,
  MessageSquare,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface OnboardingStep {
  number: number;
  title: string;
  description: string;
}

interface OnboardInfoResponse {
  status: string;
  transaction_id: string;
  user_name: string;
  user_email: string;
  terms_version: string;
  documentation_version: string;
  steps: OnboardingStep[];
  error?: string;
  message?: string;
  requestId?: string;
}

export const WhatsAppOnboarding: React.FC = () => {
  let authContext: any = null;
  try {
    authContext = useAuth();
  } catch (e) {
    // Fallback if rendered outside AuthProvider
  }
  
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [onboardData, setOnboardData] = useState<OnboardInfoResponse | null>(null);

  // Agreements state - both MUST be false initially
  const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
  const [docAcknowledged, setDocAcknowledged] = useState<boolean>(false);

  // Terms modal state
  const [showTermsModal, setShowTermsModal] = useState<boolean>(false);

  // Extract tx token from URL query params
  const urlParams = new URLSearchParams(window.location.search);
  const txToken = urlParams.get('tx');

  useEffect(() => {
    if (!txToken) {
      setError('No onboarding transaction token provided. Please restart the connection flow from your partner dashboard.');
      setLoading(false);
      return;
    }

    const fetchInfo = async () => {
      try {
        const apiBase = (import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
        const res = await fetch(`${apiBase}/v1/partner/onboard/info?tx=${encodeURIComponent(txToken)}`);
        const data = await res.json();

        if (!res.ok || data.status !== 'success') {
          // If user is already logged in on this browser, redirect directly to dashboard
          const existingToken = localStorage.getItem('token');
          if (existingToken) {
            window.history.replaceState({}, document.title, window.location.pathname.replace(/\/onboarding\/whatsapp\/?$/, '/'));
            window.location.href = '/';
            return;
          }

          setError(data.message || 'Your onboarding session has expired or is invalid. Please restart the connection process.');
          if (data.requestId) setRequestId(data.requestId);
        } else if (data.already_completed && data.token && data.user) {
          // Direct auto-login and immediate redirect to Dashboard for completed users
          if (authContext && typeof authContext.login === 'function') {
            authContext.login(data.token, data.user);
          } else {
            localStorage.setItem('token', data.token);
            localStorage.setItem('user', JSON.stringify(data.user));
          }
          localStorage.setItem('meta_configured', String(data.metaConfigured));
          window.history.replaceState({}, document.title, window.location.pathname.replace(/\/onboarding\/whatsapp\/?$/, '/'));
          window.location.href = '/';
        } else {
          setOnboardData(data);
        }
      } catch (err: any) {
        setError('Unable to connect to the CRM server. Please verify your internet connection and try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchInfo();
  }, [txToken]);

  const handleNextClick = async () => {
    // Both checkboxes MUST be checked
    if (!termsAccepted || !docAcknowledged || !txToken) return;

    setSubmitting(true);
    setError(null);

    try {
      const apiBase = (import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
      const res = await fetch(`${apiBase}/v1/partner/onboard/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          tx: txToken,
          termsAccepted: true,
          documentationAcknowledged: true
        })
      });

      const data = await res.json();

      if (!res.ok || data.status !== 'success') {
        setError(data.message || 'We could not complete your account setup. Please try again.');
        if (data.requestId) setRequestId(data.requestId);
        setSubmitting(false);
      } else {
        // Authenticate user securely & transition to Dashboard
        if (authContext && typeof authContext.login === 'function') {
          authContext.login(data.token, data.user);
        } else {
          localStorage.setItem('token', data.token);
          localStorage.setItem('user', JSON.stringify(data.user));
        }
        // Store metaConfigured status indicator
        localStorage.setItem('meta_configured', String(data.metaConfigured));
        
        // Clean URL parameter and navigate to dashboard
        window.history.replaceState({}, document.title, window.location.pathname.replace(/\/onboarding\/whatsapp\/?$/, '/'));
        window.location.href = '/';
      }
    } catch (err: any) {
      setError('Network connection error. Please try again.');
      setSubmitting(false);
    }
  };

  const isNextEnabled = termsAccepted && docAcknowledged && !submitting && !loading;

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at 50% 20%, #1e1b4b 0%, #0f172a 60%, #020617 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#f8fafc',
        fontFamily: "'Outfit', 'Inter', system-ui, sans-serif"
      }}>
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <Loader2 size={44} className="animate-spin" style={{ color: '#6366f1' }} />
          <h2 style={{ fontSize: '20px', fontWeight: 600, margin: 0 }}>Initializing Secure Onboarding...</h2>
          <p style={{ fontSize: '14px', color: '#94a3b8', margin: 0 }}>Verifying transaction token with CRM server</p>
        </div>
      </div>
    );
  }

  if (error && !onboardData) {
    return (
      <div style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at 50% 20%, #1e1b4b 0%, #0f172a 60%, #020617 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        fontFamily: "'Outfit', 'Inter', system-ui, sans-serif"
      }}>
        <div style={{
          maxWidth: '520px',
          width: '100%',
          background: 'rgba(15, 23, 42, 0.85)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '20px',
          padding: '36px',
          boxShadow: '0 20px 50px rgba(0,0,0,0.5), 0 0 30px rgba(239, 68, 68, 0.1)',
          textAlign: 'center'
        }}>
          <div style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px',
            color: '#ef4444'
          }}>
            <AlertCircle size={32} />
          </div>
          <h2 style={{ fontSize: '22px', fontWeight: 700, color: '#f8fafc', margin: '0 0 12px' }}>
            Onboarding Error
          </h2>
          <p style={{ fontSize: '15px', color: '#cbd5e1', lineHeight: 1.6, margin: '0 0 20px' }}>
            {error}
          </p>
          {requestId && (
            <div style={{
              fontSize: '12px',
              fontFamily: 'monospace',
              color: '#94a3b8',
              background: 'rgba(255,255,255,0.04)',
              padding: '8px 12px',
              borderRadius: '8px',
              marginBottom: '24px'
            }}>
              Reference ID: {requestId}
            </div>
          )}
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '12px 28px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
              color: '#ffffff',
              border: 'none',
              fontWeight: 600,
              fontSize: '14px',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(99, 102, 241, 0.4)'
            }}
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'radial-gradient(circle at 50% 0%, #1e1b4b 0%, #0f172a 50%, #020617 100%)',
      padding: '40px 20px',
      color: '#f8fafc',
      fontFamily: "'Outfit', 'Inter', system-ui, sans-serif",
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
      <div style={{
        maxWidth: '760px',
        width: '100%',
        background: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '24px',
        padding: '40px',
        boxShadow: '0 25px 60px rgba(0,0,0,0.6), 0 0 40px rgba(99, 102, 241, 0.15)',
        boxSizing: 'border-box'
      }}>
        {/* Brand Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '28px' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #25D366 0%, #128C7E 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 16px rgba(37, 211, 102, 0.3)'
          }}>
            <MessageSquare size={24} color="#ffffff" />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#25D366', letterSpacing: '1px', textTransform: 'uppercase' }}>
              WhatsApp CRM Integration
            </div>
            <div style={{ fontSize: '13px', color: '#94a3b8' }}>
              Connected via Partner Integration Portal
            </div>
          </div>
        </div>

        {/* User Greeting */}
        {onboardData?.user_name && (
          <div style={{
            background: 'rgba(99, 102, 241, 0.08)',
            border: '1px solid rgba(99, 102, 241, 0.2)',
            borderRadius: '12px',
            padding: '12px 18px',
            marginBottom: '28px',
            fontSize: '14px',
            color: '#e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '10px'
          }}>
            <Lock size={16} style={{ color: '#818cf8', flexShrink: 0 }} />
            <span>Welcome, <strong>{onboardData.user_name}</strong> ({onboardData.user_email})</span>
          </div>
        )}

        {/* Section Heading */}
        <h1 style={{ fontSize: '26px', fontWeight: 700, margin: '0 0 10px', color: '#ffffff', letterSpacing: '-0.5px' }}>
          Before You Connect WhatsApp
        </h1>

        {/* Introductory Text */}
        <p style={{ fontSize: '15px', color: '#94a3b8', lineHeight: 1.65, margin: '0 0 32px' }}>
          Please read the following steps carefully before continuing. This information explains what will happen during the connection process and what actions may be required after your CRM account is created.
        </p>

        {/* Numbered Steps */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '36px' }}>
          {(onboardData?.steps || []).map((step) => (
            <div
              key={step.number}
              style={{
                display: 'flex',
                gap: '16px',
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: '16px',
                padding: '20px',
                transition: 'all 0.2s ease'
              }}
            >
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '15px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)'
              }}>
                {step.number}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#f1f5f9' }}>
                  Step {step.number} — {step.title}
                </h3>
                <p style={{ margin: 0, fontSize: '14px', color: '#94a3b8', lineHeight: 1.55 }}>
                  {step.description}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Error message banner if submitting failed */}
        {error && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '12px',
            padding: '14px 18px',
            marginBottom: '28px',
            color: '#fca5a5',
            fontSize: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px'
          }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <div>
              <div>{error}</div>
              {requestId && <div style={{ fontSize: '11px', opacity: 0.8, marginTop: '2px' }}>Reference ID: {requestId}</div>}
            </div>
          </div>
        )}

        {/* Mandatory Agreements Box */}
        <div style={{
          background: 'rgba(15, 23, 42, 0.9)',
          border: '1px solid rgba(99, 102, 241, 0.3)',
          borderRadius: '16px',
          padding: '24px',
          marginBottom: '32px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px'
        }}>
          <div style={{ fontSize: '13px', fontWeight: 700, color: '#818cf8', textTransform: 'uppercase', letterSpacing: '0.8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={16} /> Mandatory Acknowledgements
          </div>

          {/* Agreement 1 — Terms and Conditions */}
          <label style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
            cursor: 'pointer',
            userSelect: 'none'
          }}>
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              style={{
                width: '18px',
                height: '18px',
                marginTop: '2px',
                accentColor: '#6366f1',
                cursor: 'pointer'
              }}
            />
            <span style={{ fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
              I have read and agree to the applicable{' '}
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); setShowTermsModal(true); }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#818cf8',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  padding: 0,
                  fontSize: '14px',
                  fontWeight: 600
                }}
              >
                Terms and Conditions
              </button>.
            </span>
          </label>

          {/* Agreement 2 — Documentation Acknowledgement */}
          <label style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
            cursor: 'pointer',
            userSelect: 'none'
          }}>
            <input
              type="checkbox"
              checked={docAcknowledged}
              onChange={(e) => setDocAcknowledged(e.target.checked)}
              style={{
                width: '18px',
                height: '18px',
                marginTop: '2px',
                accentColor: '#6366f1',
                cursor: 'pointer'
              }}
            />
            <span style={{ fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
              I confirm that I have read and understood the onboarding documentation and the steps described above. If I have any questions or encounter anything I do not understand, I understand that I should contact the support team for clarification before continuing.
            </span>
          </label>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '12px', color: '#64748b' }}>
            Terms Version: {onboardData?.terms_version} | Doc Version: {onboardData?.documentation_version}
          </div>

          <button
            onClick={handleNextClick}
            disabled={!isNextEnabled}
            style={{
              padding: '14px 36px',
              borderRadius: '14px',
              background: isNextEnabled
                ? 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)'
                : 'rgba(255, 255, 255, 0.08)',
              color: isNextEnabled ? '#ffffff' : '#64748b',
              border: isNextEnabled ? 'none' : '1px solid rgba(255, 255, 255, 0.1)',
              fontWeight: 700,
              fontSize: '15px',
              cursor: isNextEnabled ? 'pointer' : 'not-allowed',
              boxShadow: isNextEnabled ? '0 6px 20px rgba(99, 102, 241, 0.4)' : 'none',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '10px'
            }}
          >
            {submitting ? (
              <>
                <Loader2 size={18} className="animate-spin" /> Provisioning Account...
              </>
            ) : (
              <>
                Next <ArrowRight size={18} />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Terms & Conditions Modal */}
      {showTermsModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(2, 6, 23, 0.85)',
          backdropFilter: 'blur(12px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '20px'
        }}>
          <div style={{
            maxWidth: '640px',
            width: '100%',
            background: '#0f172a',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: '20px',
            padding: '32px',
            maxHeight: '80vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px rgba(0,0,0,0.8)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', color: '#ffffff', fontWeight: 700 }}>
                Terms and Conditions (Version {onboardData?.terms_version})
              </h3>
              <button
                onClick={() => setShowTermsModal(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ overflowY: 'auto', flex: 1, paddingRight: '8px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p>1. <strong>Service Provision:</strong> By connecting your account to the WhatsApp CRM, you authorize the partner system to establish a secure CRM workspace under your account credentials.</p>
              <p>2. <strong>Meta & WhatsApp Cloud API Compliance:</strong> You agree to comply with Meta\'s WhatsApp Business Policy and Meta Cloud API terms. You are responsible for ensuring that all messages sent adhere to applicable regulations.</p>
              <p>3. <strong>Data Privacy & Security:</strong> We enforce strict data isolation and encryption standards. Your authentication credentials and Meta API tokens are stored securely and never shared with unauthorized third parties.</p>
              <p>4. <strong>Account Access:</strong> Automatic sign-in will securely grant session access to your CRM workspace upon completing this onboarding verification.</p>
            </div>

            <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,0.1)', textAlign: 'right' }}>
              <button
                onClick={() => {
                  setTermsAccepted(true);
                  setShowTermsModal(false);
                }}
                style={{
                  padding: '10px 24px',
                  borderRadius: '10px',
                  background: '#6366f1',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                Accept & Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WhatsAppOnboarding;
