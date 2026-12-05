import React, { useState, useEffect, useRef } from 'react';
import {
  RefreshCw,
  Save,
  Copy,
  X,
  Mail,
  Globe,
  MapPin,
  AlertTriangle,
  User,
  ShoppingBag,
  ArrowLeft,
  MoreVertical,
  Share2,
  Camera,
  Phone
} from 'lucide-react';

const API_BASE = (import.meta.env.VITE_APP_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

interface BusinessProfileProps {
  token: string | null;
  showToastMsg: (message: string, type?: 'success' | 'error') => void;
}

interface ProfileData {
  display_name: string;
  name_status: string;
  display_phone_number: string;
  phone_number_id?: string;
  address: string;
  description: string;
  email: string;
  profile_picture: string | null;
  websites: string[];
  category: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  UNDEFINED: 'Select Category',
  GROCERY: 'Food and groceries',
  RETAIL: 'Shopping & retail',
  RESTAURANT: 'Restaurant',
  BEAUTY: 'Beauty, cosmetic & personal care',
  APPAREL: 'Apparel & clothing',
  EDU: 'Education',
  ENTERTAIN: 'Entertainment',
  EVENT_PLAN: 'Event planning & service',
  FINANCE: 'Finance & banking',
  GOVT: 'Public service / Government',
  HOTEL: 'Hotel & lodging',
  HEALTH: 'Medical & health',
  NONPROFIT: 'Non-profit',
  PROF_SERVICES: 'Professional services',
  TRAVEL: 'Travel & transportation',
  AUTO: 'Automotive',
  OTHER: 'Other'
};

export default function BusinessProfile({ token, showToastMsg }: BusinessProfileProps) {
  // State
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [originalProfile, setOriginalProfile] = useState<ProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  
  // Form values (Separate states for easier live binding in preview)
  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState('UNDEFINED');
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [website1, setWebsite1] = useState('');
  const [website2, setWebsite2] = useState('');
  
  // Image Upload & Crop State
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [showCropModal, setShowCropModal] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Fetch profile on load
  const fetchProfile = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_BASE}/business-profile`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to fetch business profile.');
      
      setProfile(data);
      setOriginalProfile(data);
      
      // Bind states
      setDisplayName(data.display_name || '');
      setCategory(data.category || 'UNDEFINED');
      setDescription(data.description || '');
      setEmail(data.email || '');
      setAddress(data.address || '');
      setWebsite1(data.websites?.[0] || '');
      setWebsite2(data.websites?.[1] || '');
      
      setLastSyncTime(new Date().toLocaleTimeString());
    } catch (err: any) {
      showToastMsg(err.message || 'Error fetching WhatsApp profile details.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchProfile();
    }
  }, [token]);

  // Check for unsaved changes
  const hasChanges = () => {
    if (!originalProfile) return false;
    
    const websitesMatch = 
      (website1 === (originalProfile.websites?.[0] || '')) &&
      (website2 === (originalProfile.websites?.[1] || ''));
      
    return (
      displayName !== (originalProfile.display_name || '') ||
      category !== (originalProfile.category || 'UNDEFINED') ||
      description !== (originalProfile.description || '') ||
      email !== (originalProfile.email || '') ||
      address !== (originalProfile.address || '') ||
      !websitesMatch
    );
  };

  // Reset form
  const handleReset = () => {
    if (!originalProfile) return;
    setDisplayName(originalProfile.display_name || '');
    setCategory(originalProfile.category || 'UNDEFINED');
    setDescription(originalProfile.description || '');
    setEmail(originalProfile.email || '');
    setAddress(originalProfile.address || '');
    setWebsite1(originalProfile.websites?.[0] || '');
    setWebsite2(originalProfile.websites?.[1] || '');
    showToastMsg('Form values reset to last synchronized state.', 'success');
  };

  // Copy helper
  const handleCopy = (text: string, fieldName: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    showToastMsg(`${fieldName} copied to clipboard!`, 'success');
  };

  // Validation
  const validateForm = () => {
    if (!displayName || displayName.trim() === '') {
      showToastMsg('Display Name is required.', 'error');
      return false;
    }
    if (description && description.length > 512) {
      showToastMsg('Description cannot exceed 512 characters.', 'error');
      return false;
    }
    if (address && address.length > 256) {
      showToastMsg('Address cannot exceed 256 characters.', 'error');
      return false;
    }
    if (email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email) || email.length > 128) {
        showToastMsg('Please enter a valid email address (max 128 characters).', 'error');
        return false;
      }
    }
    if (website1) {
      try {
        new URL(website1);
      } catch (_) {
        showToastMsg('Website 1 must be a valid URL starting with http:// or https://', 'error');
        return false;
      }
    }
    if (website2) {
      try {
        new URL(website2);
      } catch (_) {
        showToastMsg('Website 2 must be a valid URL starting with http:// or https://', 'error');
        return false;
      }
    }
    return true;
  };

  // Submit Profile Data
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSaving(true);
    
    // Construct Websites Array
    const websites = [];
    if (website1.trim() !== '') websites.push(website1.trim());
    if (website2.trim() !== '') websites.push(website2.trim());

    const updatedPayload = {
      display_name: displayName,
      category,
      description,
      email,
      address,
      websites
    };

    // Optimistic UI updates
    const previousProfile = profile;
    if (profile) {
      setProfile({
        ...profile,
        display_name: displayName,
        category,
        description,
        email,
        address,
        websites
      });
    }

    try {
      const response = await fetch(`${API_BASE}/business-profile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(updatedPayload)
      });
      const data = await response.json();
      
      if (!response.ok) throw new Error(data.error || 'Failed to update business profile.');
      
      showToastMsg('Business Profile Updated Successfully. Re-fetching details...', 'success');
      
      // Auto-reload profile directly from Meta to ensure database is perfectly synchronized
      await fetchProfile();
    } catch (err: any) {
      // Rollback optimistic updates on failure
      setProfile(previousProfile);
      showToastMsg(err.message || 'Failed to update profile settings.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Handle local file selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processSelectedFile(files[0]);
    }
  };

  const processSelectedFile = (file: File) => {
    // Validation
    const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg'];
    if (!allowedTypes.includes(file.type)) {
      showToastMsg('Invalid format. Please upload JPG, JPEG, or PNG images only.', 'error');
      return;
    }
    const maxSize = 5 * 1024 * 1024; // 5 MB
    if (file.size > maxSize) {
      showToastMsg('Image size exceeds 5MB limit.', 'error');
      return;
    }

    // Load file reader for Canvas cropping
    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(reader.result as string);
      setZoom(1);
      setShowCropModal(true);
    };
    reader.readAsDataURL(file);
  };

  // Setup Canvas when Image Src changes in Modal
  useEffect(() => {
    if (cropImageSrc && showCropModal) {
      const img = new Image();
      img.src = cropImageSrc;
      img.onload = () => {
        imgRef.current = img;
        drawCanvas();
      };
    }
  }, [cropImageSrc, showCropModal, zoom]);

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // We want a square output canvas
    const size = Math.min(img.width, img.height);
    canvas.width = 400;
    canvas.height = 400;

    ctx.clearRect(0, 0, 400, 400);
    
    // Calculate square center crop with zoom
    const sw = size / zoom;
    const sh = size / zoom;
    const sx = (img.width - sw) / 2;
    const sy = (img.height - sh) / 2;

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 400, 400);
  };

  // Perform upload
  const handleCropAndUpload = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    setIsUploadingPhoto(true);
    setShowCropModal(false);

    canvas.toBlob(async (blob) => {
      if (!blob) {
        showToastMsg('Failed to process cropped image.', 'error');
        setIsUploadingPhoto(false);
        return;
      }

      const formData = new FormData();
      formData.append('file', blob, 'profile_photo.jpg');

      try {
        showToastMsg('Uploading profile picture to Meta...', 'success');
        const response = await fetch(`${API_BASE}/business-profile/photo`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`
          },
          body: formData
        });
        const data = await response.json();
        
        if (!response.ok) throw new Error(data.error || 'Failed to upload photo.');
        
        showToastMsg('Profile Updated Successfully. Re-syncing profile...', 'success');
        await fetchProfile();
      } catch (err: any) {
        showToastMsg(err.message || 'Error uploading profile photo.', 'error');
      } finally {
        setIsUploadingPhoto(false);
      }
    }, 'image/jpeg', 0.9);
  };

  // Display badge status
  const renderNameStatusBadge = (status: string) => {
    switch (status.toUpperCase()) {
      case 'APPROVED':
      case 'AVAILABLE_WITHOUT_REVIEW':
        return <span className="badge-status badge-approved">Approved</span>;
      case 'PENDING':
      case 'PENDING_REVIEW':
        return <span className="badge-status badge-pending">Pending Review</span>;
      case 'DECLINED':
      case 'REJECTED':
        return <span className="badge-status badge-rejected">Rejected</span>;
      default:
        return <span className="badge-status" style={{ backgroundColor: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)' }}>{status}</span>;
    }
  };

  // Render skeleton loaders for fields
  if (isLoading && !profile) {
    return (
      <div className="page-view animate-fade-in" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
          <div>
            <div className="skeleton-box" style={{ width: '200px', height: '32px', marginBottom: '8px' }} />
            <div className="skeleton-box" style={{ width: '320px', height: '18px' }} />
          </div>
        </div>
        <div className="business-profile-layout">
          <div className="business-profile-section">
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div className="skeleton-box" style={{ width: '150px', height: '24px' }} />
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div className="skeleton-box" style={{ width: '80px', height: '16px' }} />
                  <div className="skeleton-box" style={{ width: '100%', height: '40px' }} />
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
              <div className="skeleton-box" style={{ width: '120px', height: '120px', borderRadius: '50%' }} />
              <div className="skeleton-box" style={{ width: '160px', height: '24px' }} />
              <div className="skeleton-box" style={{ width: '220px', height: '40px', borderRadius: '8px' }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-view animate-fade-in" style={{ padding: '24px', width: '100%', overflowY: 'auto' }}>
      
      {/* Hidden File Input for Profile Picture Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* Meta WhatsApp Manager Top Phone Header */}
      <div style={{
        backgroundColor: 'var(--panel-bg, #ffffff)',
        border: '1px solid var(--border-color, #e2e8f0)',
        borderRadius: '12px',
        padding: '16px 20px',
        marginBottom: '24px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            backgroundColor: '#e6f4ea',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#0d8756',
            flexShrink: 0
          }}>
            <Phone size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted, #64748b)' }}>
                IN {profile?.display_phone_number || '+91 70419 33303'}
              </span>
              {profile?.name_status && renderNameStatusBadge(profile.name_status)}
            </div>
            <h1 style={{ fontSize: '18px', fontWeight: 700, margin: '2px 0', color: 'var(--text-main, #0f172a)' }}>
              {displayName || profile?.display_name || 'BAKALI INDIA PVT. LTD'}
            </h1>
            <p style={{ fontSize: '12px', color: 'var(--text-muted, #64748b)', margin: 0 }}>
              Phone number ID: <code style={{ backgroundColor: 'rgba(0,0,0,0.05)', padding: '1px 6px', borderRadius: '4px' }}>
                {profile?.phone_number_id || '1262675383590303'}
              </code>
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {lastSyncTime && (
            <span style={{ fontSize: '12px', color: 'var(--text-muted, #64748b)' }}>
              Last Synced: {lastSyncTime}
            </span>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchProfile}
            style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
            disabled={isLoading || isSaving || isUploadingPhoto}
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            Sync from Meta
          </button>
        </div>
      </div>

      <div className="business-profile-layout">
        
        {/* LEFT COLUMN: Profile Form & Information */}
        <div className="business-profile-section">
          
          {/* Form Card */}
          <form onSubmit={handleSubmit} className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '22px' }}>
            
            {/* Header: Business information */}
            <div style={{ borderBottom: '1px solid var(--border-color, #e2e8f0)', paddingBottom: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ fontSize: '17px', fontWeight: 600, margin: 0, color: 'var(--text-main, #0f172a)' }}>
                  Business information
                </h2>
                {hasChanges() && (
                  <span style={{ fontSize: '11px', color: 'var(--accent-primary, #0d8756)', backgroundColor: 'rgba(13,135,86,0.1)', padding: '2px 8px', borderRadius: '12px', fontWeight: 600 }}>
                    Unsaved Changes
                  </span>
                )}
              </div>
              <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '13px', marginTop: '4px', marginBottom: 0 }}>
                Add some details about your business
              </p>
            </div>

            {/* Display Name */}
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: 0 }}>
                  Display Name
                </label>
                {profile?.name_status && renderNameStatusBadge(profile.name_status)}
              </div>
              <input
                type="text"
                className="form-control"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter business display name"
                maxLength={256}
                required
              />
              <div className="character-counter">{displayName.length}/256</div>
              <p className="form-input-helper" style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#f59e0b', marginTop: '4px' }}>
                <AlertTriangle size={13} />
                Changing your Display Name triggers an official Meta review process.
              </p>
            </div>

            {/* Business Category */}
            <div className="form-group">
              <label className="form-label" style={{ fontWeight: 600, marginBottom: '8px' }}>
                Category
              </label>
              <select
                className="form-control"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                style={{ appearance: 'auto', background: '#ffffff', color: 'var(--text-main, #0f172a)' }}
              >
                {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {/* Description (Optional, max 512 chars) */}
            <div className="form-group">
              <label className="form-label" style={{ fontWeight: 600, marginBottom: '8px' }}>
                Description <span style={{ color: 'var(--text-muted, #64748b)', fontWeight: 400 }}>· Optional</span>
              </label>
              <textarea
                className="form-control"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Enter business description"
                rows={3}
                maxLength={512}
              />
              <div className="character-counter">{description.length}/512</div>
            </div>

            {/* Business Address (Optional, max 256 chars) */}
            <div className="form-group">
              <label className="form-label" style={{ fontWeight: 600, marginBottom: '8px' }}>
                Address <span style={{ color: 'var(--text-muted, #64748b)', fontWeight: 400 }}>· Optional</span>
              </label>
              <input
                type="text"
                className="form-control"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Enter business address"
                maxLength={256}
              />
              <div className="character-counter">{address.length}/256</div>
            </div>

            {/* Contact Email (Optional, max 128 chars) */}
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: 0 }}>
                  Email <span style={{ color: 'var(--text-muted, #64748b)', fontWeight: 400 }}>· Optional</span>
                </label>
                {email && (
                  <button
                    type="button"
                    className="btn-text"
                    style={{ fontSize: '12px', padding: 0, minHeight: 'unset', color: 'var(--accent-secondary, #0284c7)' }}
                    onClick={() => handleCopy(email, 'Email')}
                  >
                    Copy
                  </button>
                )}
              </div>
              <input
                type="email"
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter business email address"
                maxLength={128}
              />
              <div className="character-counter">{email.length}/128</div>
            </div>

            {/* Websites (Optional, Max 2, max 256 chars each) */}
            <div className="form-group">
              <label className="form-label" style={{ fontWeight: 600, marginBottom: '8px' }}>
                Website <span style={{ color: 'var(--text-muted, #64748b)', fontWeight: 400 }}>· Optional</span>
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="url"
                      className="form-control"
                      value={website1}
                      onChange={(e) => setWebsite1(e.target.value)}
                      placeholder="https://www.example.com"
                      maxLength={256}
                    />
                    {website1 && (
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => handleCopy(website1, 'Website 1')}
                        title="Copy URL"
                      >
                        <Copy size={14} />
                      </button>
                    )}
                  </div>
                  <div className="character-counter">{website1.length}/256</div>
                </div>
                <div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="url"
                      className="form-control"
                      value={website2}
                      onChange={(e) => setWebsite2(e.target.value)}
                      placeholder="https://www.example.com"
                      maxLength={256}
                    />
                    {website2 && (
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => handleCopy(website2, 'Website 2')}
                        title="Copy URL"
                      >
                        <Copy size={14} />
                      </button>
                    )}
                  </div>
                  <div className="character-counter">{website2.length}/256</div>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', borderTop: '1px solid var(--border-color, #e2e8f0)', paddingTop: '16px', marginTop: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleReset}
                disabled={isLoading || isSaving || !hasChanges()}
              >
                Reset
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                disabled={isLoading || isSaving || !hasChanges()}
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="animate-spin" size={16} />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save size={16} />
                    Save Settings
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* RIGHT COLUMN: Meta WhatsApp Mockup Live Preview */}
        <div className="whatsapp-preview-sticky">
          <div style={{ width: '100%' }}>
            <h2 style={{ fontSize: '17px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main, #0f172a)' }}>
              WhatsApp Client Preview
            </h2>
            
            {/* Meta WhatsApp Official Phone Mockup Card */}
            <div style={{
              width: '100%',
              maxWidth: '360px',
              margin: '0 auto',
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.04)',
              overflow: 'hidden',
              fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
            }}>
              {/* Meta Mockup Top Nav Bar */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '14px 16px',
                borderBottom: '1px solid #f1f5f9',
                color: '#64748b'
              }}>
                <ArrowLeft size={18} style={{ cursor: 'pointer' }} />
                <MoreVertical size={18} style={{ cursor: 'pointer' }} />
              </div>

              {/* Profile Header Block */}
              <div style={{
                padding: '20px 20px 16px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center'
              }}>
                {/* Profile Photo / Avatar with update option */}
                <div
                  style={{
                    position: 'relative',
                    width: '88px',
                    height: '88px',
                    borderRadius: '50%',
                    backgroundColor: '#f1f5f9',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    marginBottom: '12px',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                    cursor: 'pointer'
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  title="Click to change profile picture"
                >
                  {profile?.profile_picture ? (
                    <img src={profile.profile_picture} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <User size={44} color="#94a3b8" />
                  )}
                  {/* Subtle camera overlay on hover */}
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: 'rgba(0,0,0,0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: 0,
                    transition: 'opacity 0.2s',
                    color: '#ffffff'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.opacity = '0'; }}
                  >
                    <Camera size={20} />
                  </div>
                </div>

                {/* Display Name */}
                <h3 style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  color: '#0f172a',
                  margin: '0 0 4px 0',
                  lineHeight: '1.3'
                }}>
                  {displayName || 'BAKALI INDIA PVT. LTD'}
                </h3>

                {/* Phone Number */}
                <p style={{
                  fontSize: '13px',
                  color: '#64748b',
                  margin: '0 0 14px 0',
                  fontWeight: 500
                }}>
                  {profile?.display_phone_number || '+91 70419 33303'}
                </p>

                {/* Meta Share Pill */}
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: 'pointer',
                  marginBottom: '10px'
                }}>
                  <div style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    backgroundColor: '#e6f4ea',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#0d8756'
                  }}>
                    <Share2 size={16} />
                  </div>
                  <span style={{ fontSize: '11px', color: '#0d8756', fontWeight: 600 }}>Share</span>
                </div>
              </div>

              {/* Description Section (if entered) */}
              {description && (
                <div style={{
                  padding: '0 20px 14px 20px',
                  fontSize: '13px',
                  color: '#334155',
                  lineHeight: '1.5',
                  textAlign: 'left',
                  borderTop: '1px solid #f8fafc',
                  paddingTop: '12px'
                }}>
                  {description}
                </div>
              )}

              {/* Details List (Category, Address, Email, Websites) */}
              <div style={{
                borderTop: '1px solid #f1f5f9',
                padding: '12px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}>
                {/* Category */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <ShoppingBag size={16} color="#64748b" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '13px', color: '#1e293b', fontWeight: 500 }}>
                    {category !== 'UNDEFINED' ? CATEGORY_LABELS[category] : 'Food and groceries'}
                  </span>
                </div>

                {/* Address */}
                {address && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                    <MapPin size={16} color="#64748b" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span style={{ fontSize: '13px', color: '#1e293b', wordBreak: 'break-word' }}>
                      {address}
                    </span>
                  </div>
                )}

                {/* Email */}
                {email && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <Mail size={16} color="#64748b" style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: '13px', color: '#1e293b', wordBreak: 'break-word' }}>
                      {email}
                    </span>
                  </div>
                )}

                {/* Website 1 */}
                {website1 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <Globe size={16} color="#64748b" style={{ flexShrink: 0 }} />
                    <a
                      href={website1.startsWith('http') ? website1 : `https://${website1}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '13px', color: '#0284c7', textDecoration: 'none', wordBreak: 'break-all' }}
                    >
                      {website1}
                    </a>
                  </div>
                )}

                {/* Website 2 */}
                {website2 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <Globe size={16} color="#64748b" style={{ flexShrink: 0 }} />
                    <a
                      href={website2.startsWith('http') ? website2 : `https://${website2}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '13px', color: '#0284c7', textDecoration: 'none', wordBreak: 'break-all' }}
                    >
                      {website2}
                    </a>
                  </div>
                )}
              </div>

              {/* Meta Disclaimer Footer */}
              <div style={{
                padding: '10px 16px',
                backgroundColor: '#f8fafc',
                borderTop: '1px solid #f1f5f9',
                textAlign: 'center'
              }}>
                <span style={{ fontSize: '11px', color: '#94a3b8', fontStyle: 'normal' }}>
                  This experience may look different across devices.
                </span>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* --- CROP MODAL DIALOG --- */}
      {showCropModal && (
        <div className="crop-modal-overlay">
          <div className="crop-modal-content">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
              <h3 style={{ fontSize: '18px', fontWeight: 600 }}>Crop Profile Photo</h3>
              <button className="btn-icon" onClick={() => setShowCropModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="crop-canvas-wrapper">
              <canvas ref={canvasRef} style={{ width: '100%', maxWidth: '300px', height: '300px', border: '1px solid #3f3f46' }} />
            </div>

            <div className="crop-controls">
              <label style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Zoom Adjust:</label>
              <input
                type="range"
                min="1"
                max="3"
                step="0.1"
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                className="crop-slider"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px' }}>
              <button className="btn btn-secondary" onClick={() => setShowCropModal(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={handleCropAndUpload}>
                Crop & Upload
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
