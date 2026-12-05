import React, { useState, useRef, useEffect } from 'react';
import { Layers, X, ChevronDown, ChevronRight, SlidersHorizontal, Database, Check } from 'lucide-react';
import { CustomDropdown } from './CustomDropdown';

export interface CustomFieldFilterBarProps {
  availableKeys: string[];
  selectedKey: string;
  onKeyChange: (key: string) => void;
  value: string;
  onValueChange: (val: string) => void;
  groupByKey: string;
  onGroupByChange: (groupKey: string) => void;
  onReset: () => void;
  isCompact?: boolean;
  isPopover?: boolean;
  totalMatches?: number;
  tags?: string[];
  title?: string;
}

export const CustomFieldFilterBar: React.FC<CustomFieldFilterBarProps> = ({
  availableKeys,
  selectedKey,
  onKeyChange,
  value,
  onValueChange,
  groupByKey,
  onGroupByChange,
  onReset,
  isCompact = false,
  totalMatches,
  tags = [],
  title = 'Custom Field'
}) => {
  const isFilterActive = !!selectedKey.trim() || !!value.trim() || !!groupByKey.trim();

  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isManualKeyMode, setIsManualKeyMode] = useState<boolean>(false);
  const [manualKeyInput, setManualKeyInput] = useState<string>('');
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close popover when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Combine available keys with any custom entered key
  const uniqueKeys = Array.from(new Set([...availableKeys].filter(Boolean))).sort();

  const handleDropdownKeyChange = (val: string) => {
    if (val === '__MANUAL_CUSTOM_KEY__') {
      setIsManualKeyMode(true);
      setManualKeyInput('');
      onKeyChange('');
    } else {
      setIsManualKeyMode(false);
      onKeyChange(val);
    }
  };

  const handleManualKeySubmit = () => {
    if (manualKeyInput.trim()) {
      onKeyChange(manualKeyInput.trim());
    }
  };

  const handleClearAll = () => {
    setIsManualKeyMode(false);
    setManualKeyInput('');
    onReset();
  };

  // Compact layout (used inside Inbox Chat sidebar)
  if (isCompact) {
    return (
      <div
        className="custom-field-filter-compact"
        style={{
          marginTop: '8px',
          background: isFilterActive ? '#f0fdf4' : '#ffffff',
          border: isFilterActive ? '1.5px solid #86efac' : '1px solid #e2e8f0',
          borderRadius: '8px',
          padding: '8px 10px',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          transition: 'all 0.2s ease'
        }}
      >
        {/* Compact Header Bar / Toggle */}
        <div
          onClick={() => setIsExpanded(prev => !prev)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            userSelect: 'none'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <SlidersHorizontal size={14} color={isFilterActive ? '#15803d' : '#0f382c'} />
            <span style={{ fontSize: '13px', fontWeight: 700, color: isFilterActive ? '#15803d' : '#0f382c', letterSpacing: '-0.1px' }}>
              {title || 'Custom Field Filter'}
            </span>
            {isFilterActive && (
              <span
                style={{
                  fontSize: '10px',
                  background: '#dcfce7',
                  border: '1px solid #86efac',
                  color: '#15803d',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  fontWeight: 700
                }}
              >
                Active
              </span>
            )}
            {totalMatches !== undefined && (
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                ({totalMatches})
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            {isFilterActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClearAll();
                }}
                title="Clear Custom Field Filter"
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#dc2626',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '2px 6px',
                  borderRadius: '4px'
                }}
              >
                Clear
              </button>
            )}
            {isExpanded ? <ChevronDown size={15} color="#475569" /> : <ChevronRight size={15} color="#475569" />}
          </div>
        </div>

        {/* Compact Controls */}
        {isExpanded && (
          <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid #f1f5f9', paddingTop: '8px' }}>
            {/* Key Selector */}
            {!isManualKeyMode ? (
              <CustomDropdown
                value={selectedKey}
                onChange={(e) => handleDropdownKeyChange(e.target.value)}
                options={[
                  { value: '', label: 'Select Custom Key...' },
                  ...uniqueKeys.map(k => ({ value: k, label: `🔑 ${k}` })),
                  { value: '__MANUAL_CUSTOM_KEY__', label: '+ Type Custom Key...' }
                ]}
                placeholder="Select Custom Field..."
                style={{
                  width: '100%',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#0f382c',
                  padding: '6px 8px',
                  fontSize: '12px'
                }}
              />
            ) : (
              <div style={{ display: 'flex', gap: '4px' }}>
                <input
                  type="text"
                  placeholder="Key name (e.g. city, vehicle_no)"
                  value={manualKeyInput}
                  onChange={(e) => {
                    setManualKeyInput(e.target.value);
                    onKeyChange(e.target.value);
                  }}
                  onBlur={handleManualKeySubmit}
                  style={{
                    flex: 1,
                    background: '#ffffff',
                    border: '1.5px solid #15803d',
                    borderRadius: '6px',
                    color: '#0f382c',
                    padding: '6px 8px',
                    fontSize: '12px'
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setIsManualKeyMode(false);
                    onKeyChange('');
                  }}
                  title="Back to list"
                  style={{
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    color: '#334155',
                    borderRadius: '6px',
                    padding: '0 8px',
                    cursor: 'pointer',
                    fontSize: '11px',
                    fontWeight: 600
                  }}
                >
                  List
                </button>
              </div>
            )}

            {/* Value Input */}
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                placeholder="Filter value (e.g. GJ01, VIP)..."
                value={value}
                onChange={(e) => onValueChange(e.target.value)}
                style={{
                  width: '100%',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#0f382c',
                  padding: '6px 24px 6px 8px',
                  fontSize: '12px'
                }}
              />
              {value && (
                <button
                  type="button"
                  onClick={() => onValueChange('')}
                  style={{
                    position: 'absolute',
                    right: '6px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer',
                    padding: 0
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Group By Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Layers size={14} color="#64748b" />
              <CustomDropdown
                value={groupByKey}
                onChange={(e) => onGroupByChange(e.target.value)}
                options={[
                  { value: '', label: 'Group By: None' },
                  ...(tags.length > 0 ? [{ value: '__tags__', label: '📁 Group by Tags' }] : []),
                  ...uniqueKeys.map(k => ({ value: k, label: `📁 Group by ${k}` }))
                ]}
                style={{
                  flex: 1,
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#0f382c',
                  padding: '6px 8px',
                  fontSize: '12px'
                }}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // Popover / Dropdown Mode for Contacts Management (sits right beside All Tags and All Contacts)
  return (
    <div
      ref={popoverRef}
      className="custom-field-filter-dropdown-wrapper"
      style={{
        position: 'relative',
        width: '100%',
        minWidth: 0
      }}
    >
      {/* Dropdown Trigger Button - Exactly 42px height matching All Tags & Assignee dropdowns */}
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        style={{
          width: '100%',
          height: '42px',
          background: isFilterActive ? '#f0fdf4' : '#ffffff',
          border: isFilterActive
            ? '1.5px solid #22c55e'
            : (isOpen ? '1.5px solid #00a884' : '1px solid #cbd5e1'),
          borderRadius: '8px',
          padding: '8px 12px',
          color: isFilterActive ? '#15803d' : '#0f382c',
          fontSize: '13px',
          fontWeight: isFilterActive ? 600 : 500,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          gap: '6px',
          userSelect: 'none',
          boxSizing: 'border-box',
          boxShadow: isOpen ? '0 0 0 3px rgba(0, 168, 132, 0.15)' : 'none',
          transition: 'all 0.15s ease'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <SlidersHorizontal size={15} color={isFilterActive ? '#15803d' : '#64748b'} style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {isFilterActive
              ? (selectedKey ? `Field: ${selectedKey}` : (groupByKey ? `Group: ${groupByKey === '__tags__' ? 'Tags' : groupByKey}` : 'Custom Filter'))
              : (title || 'Custom Field')}
          </span>
          {isFilterActive && totalMatches !== undefined && (
            <span
              style={{
                fontSize: '10px',
                background: '#22c55e',
                color: '#ffffff',
                padding: '1px 6px',
                borderRadius: '10px',
                fontWeight: 700,
                flexShrink: 0
              }}
            >
              {totalMatches}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {isFilterActive && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                handleClearAll();
              }}
              title="Reset Custom Filter"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '2px',
                borderRadius: '50%',
                color: '#dc2626',
                cursor: 'pointer'
              }}
            >
              <X size={14} />
            </span>
          )}
          <ChevronDown
            size={16}
            style={{
              transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s ease',
              color: '#64748b'
            }}
          />
        </div>
      </button>

      {/* Popover Menu Dropdown */}
      {isOpen && (
        <div
          className="custom-field-filter-popover"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            width: '360px',
            maxWidth: 'calc(100vw - 32px)',
            background: '#ffffff',
            border: '1.5px solid #86efac',
            borderRadius: '12px',
            boxShadow: '0 16px 36px -4px rgba(0, 0, 0, 0.2), 0 4px 12px rgba(0, 0, 0, 0.08)',
            padding: '14px 16px',
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            boxSizing: 'border-box'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header inside popover */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Database size={16} color="#15803d" />
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f382c' }}>
                Custom Field Filter & Grouping
              </span>
              {totalMatches !== undefined && (
                <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                  ({totalMatches})
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {isFilterActive && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#dc2626',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '2px 8px',
                    borderRadius: '4px'
                  }}
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* 1. Custom Key */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Custom Field Key
            </label>
            {!isManualKeyMode ? (
              <CustomDropdown
                value={selectedKey}
                onChange={(e) => handleDropdownKeyChange(e.target.value)}
                options={[
                  { value: '', label: 'Select Custom Key...' },
                  ...uniqueKeys.map(k => ({ value: k, label: `🔑 ${k}` })),
                  { value: '__MANUAL_CUSTOM_KEY__', label: '+ Type Custom Key...' }
                ]}
                placeholder="Select Custom Key..."
                style={{
                  width: '100%',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  color: '#0f382c',
                  padding: '7px 10px',
                  fontSize: '12px'
                }}
              />
            ) : (
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  placeholder="Type key (e.g. vehicle_number)..."
                  value={manualKeyInput}
                  onChange={(e) => {
                    setManualKeyInput(e.target.value);
                    onKeyChange(e.target.value);
                  }}
                  onBlur={handleManualKeySubmit}
                  style={{
                    flex: 1,
                    background: '#ffffff',
                    border: '1.5px solid #15803d',
                    borderRadius: '8px',
                    color: '#0f382c',
                    padding: '7px 10px',
                    fontSize: '12px'
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setIsManualKeyMode(false);
                    onKeyChange('');
                  }}
                  style={{
                    padding: '0 10px',
                    fontSize: '11px',
                    fontWeight: 600,
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    color: '#334155',
                    borderRadius: '8px',
                    cursor: 'pointer'
                  }}
                >
                  List
                </button>
              </div>
            )}
          </div>

          {/* 2. Value Input */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Filter Value
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                placeholder={selectedKey ? `Value for "${selectedKey}"...` : 'Enter value to match...'}
                value={value}
                onChange={(e) => onValueChange(e.target.value)}
                style={{
                  width: '100%',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  color: '#0f382c',
                  padding: '7px 28px 7px 10px',
                  fontSize: '12px',
                  boxSizing: 'border-box'
                }}
              />
              {value && (
                <button
                  type="button"
                  onClick={() => onValueChange('')}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer',
                    padding: 0
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* 3. Group By */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Group Contact List By
            </label>
            <CustomDropdown
              value={groupByKey}
              onChange={(e) => onGroupByChange(e.target.value)}
              options={[
                { value: '', label: 'Group By: None' },
                ...(tags.length > 0 ? [{ value: '__tags__', label: '📁 Group by Tags' }] : []),
                ...uniqueKeys.map(k => ({ value: k, label: `📁 Group by ${k}` }))
              ]}
              style={{
                width: '100%',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                color: '#0f382c',
                padding: '7px 10px',
                fontSize: '12px'
              }}
            />
          </div>

          {/* Active Chips */}
          {isFilterActive && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', paddingTop: '4px', borderTop: '1px solid #f1f5f9' }}>
              <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                Active:
              </span>
              {selectedKey && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                    background: '#dcfce7',
                    border: '1px solid #86efac',
                    color: '#15803d',
                    borderRadius: '4px',
                    padding: '2px 6px',
                    fontSize: '11px',
                    fontWeight: 600
                  }}
                >
                  {selectedKey}
                  <X size={11} style={{ cursor: 'pointer' }} onClick={() => onKeyChange('')} />
                </span>
              )}
              {value && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                    background: '#e0f2fe',
                    border: '1px solid #7dd3fc',
                    color: '#0369a1',
                    borderRadius: '4px',
                    padding: '2px 6px',
                    fontSize: '11px',
                    fontWeight: 600
                  }}
                >
                  "{value}"
                  <X size={11} style={{ cursor: 'pointer' }} onClick={() => onValueChange('')} />
                </span>
              )}
              {groupByKey && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                    background: '#f3e8ff',
                    border: '1px solid #d8b4fe',
                    color: '#7e22ce',
                    borderRadius: '4px',
                    padding: '2px 6px',
                    fontSize: '11px',
                    fontWeight: 600
                  }}
                >
                  Group: {groupByKey === '__tags__' ? 'Tags' : groupByKey}
                  <X size={11} style={{ cursor: 'pointer' }} onClick={() => onGroupByChange('')} />
                </span>
              )}
            </div>
          )}

          {/* Popover Footer */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '4px' }}>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              style={{
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 600,
                background: '#15803d',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Check size={13} />
              <span>Done</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
