import React from 'react';
import { X, Check } from 'lucide-react';

interface CircularUploadProgressProps {
  progress: number; // 0 to 100
  size?: number; // diameter in pixels (default 52)
  strokeWidth?: number; // stroke width in pixels (default 4.5)
  showPercentage?: boolean; // display numeric % inside circle (default true)
  statusText?: string; // optional label below or next to circle
  onCancel?: () => void; // optional abort callback
  variant?: 'overlay' | 'inline' | 'compact'; // visual style
}

export const CircularUploadProgress: React.FC<CircularUploadProgressProps> = ({
  progress,
  size = 52,
  strokeWidth = 4.5,
  showPercentage = true,
  statusText,
  onCancel,
  variant = 'overlay'
}) => {
  // Clamp progress between 0 and 100
  const clampedProgress = Math.min(100, Math.max(0, Math.round(progress)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clampedProgress / 100) * circumference;
  const isComplete = clampedProgress >= 100;

  return (
    <div className={`circular-upload-wrapper ${variant}`} style={{ position: 'relative', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
        >
          {/* Background circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(255, 255, 255, 0.25)"
            strokeWidth={strokeWidth}
          />
          {/* Animated Progress circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={isComplete ? '#10b981' : '#25D366'}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            style={{
              transition: 'stroke-dashoffset 0.25s ease-out, stroke 0.3s ease',
              filter: 'drop-shadow(0 0 4px rgba(37, 211, 102, 0.5))'
            }}
          />
        </svg>

        {/* Center content: Percentage or Complete Check */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: size <= 36 ? '10px' : size <= 48 ? '11px' : '12.5px',
            textShadow: '0 1px 3px rgba(0, 0, 0, 0.7)',
            pointerEvents: 'none',
            userSelect: 'none'
          }}
        >
          {isComplete ? (
            <Check size={size <= 36 ? 14 : 18} strokeWidth={3} color="#10b981" />
          ) : showPercentage ? (
            <span>{clampedProgress}%</span>
          ) : null}
        </div>

        {/* Optional Cancel button on hover if provided */}
        {onCancel && !isComplete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCancel();
            }}
            title="Cancel upload"
            className="cancel-upload-btn"
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.6)',
              border: 'none',
              borderRadius: '50%',
              color: '#ffffff',
              display: 'none',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              zIndex: 2
            }}
          >
            <X size={size <= 36 ? 12 : 16} />
          </button>
        )}
      </div>

      {statusText && (
        <span
          className="circular-upload-status"
          style={{
            marginTop: '6px',
            fontSize: '11px',
            fontWeight: 600,
            color: '#ffffff',
            background: 'rgba(0, 0, 0, 0.65)',
            padding: '2px 8px',
            borderRadius: '10px',
            backdropFilter: 'blur(6px)',
            maxWidth: '180px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            letterSpacing: '0.2px'
          }}
        >
          {statusText}
        </span>
      )}
    </div>
  );
};

export default CircularUploadProgress;
