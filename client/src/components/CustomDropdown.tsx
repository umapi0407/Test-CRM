import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export interface DropdownOption {
  value: any;
  label: React.ReactNode;
  selectedLabel?: React.ReactNode;
}

interface CustomDropdownProps {
  value: any;
  onChange: (e: { target: { value: any } }) => void;
  options: DropdownOption[];
  className?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
  placeholder?: string;
  dropDirection?: 'up' | 'down' | 'auto';
  searchable?: boolean;
}

export const CustomDropdown: React.FC<CustomDropdownProps> = ({
  value,
  onChange,
  options,
  className = '',
  style = {},
  disabled = false,
  placeholder = 'Select option...',
  dropDirection = 'auto',
  searchable
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [actualDirection, setActualDirection] = useState<'up' | 'down'>('down');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Compute drop direction when opened
  useEffect(() => {
    if (isOpen) {
      if (dropDirection === 'auto' && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        if (spaceBelow < 240 && spaceAbove > spaceBelow) {
          setActualDirection('up');
        } else {
          setActualDirection('down');
        }
      } else {
        setActualDirection(dropDirection === 'up' ? 'up' : 'down');
      }

      if (searchInputRef.current) {
        setTimeout(() => {
          searchInputRef.current?.focus();
        }, 50);
      }
    } else {
      setSearchQuery('');
    }
  }, [isOpen, dropDirection]);

  const selectedOption = options.find(opt => opt.value === value);

  const handleSelect = (optValue: any) => {
    if (disabled) return;
    onChange({ target: { value: optValue } });
    setIsOpen(false);
    setSearchQuery('');
  };

  const toggleDropdown = () => {
    if (disabled) return;
    setIsOpen(!isOpen);
  };

  const isSearchEnabled = searchable !== undefined ? searchable : options.length >= 7;

  const filteredOptions = searchQuery.trim()
    ? options.filter(opt => {
        if (typeof opt.selectedLabel === 'string') {
          return opt.selectedLabel.toLowerCase().includes(searchQuery.toLowerCase());
        }
        if (typeof opt.label === 'string') {
          return opt.label.toLowerCase().includes(searchQuery.toLowerCase());
        }
        if (typeof opt.value === 'string') {
          return String(opt.value).toLowerCase().includes(searchQuery.toLowerCase());
        }
        return true;
      })
    : options;

  // Merge default styles with passed inline styles
  const triggerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.6 : 1,
    gap: '8px',
    userSelect: 'none',
    textAlign: 'left',
    background: '#ffffff',
    border: isOpen ? '1.5px solid #00a884' : '1.5px solid #cbd5e1',
    boxShadow: isOpen ? '0 0 0 3px rgba(0, 168, 132, 0.15)' : 'none',
    color: '#0f172a',
    borderRadius: '8px',
    padding: '9px 12px',
    fontSize: '13px',
    outline: 'none',
    transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
    boxSizing: 'border-box',
    ...style
  };

  const displaySelected = selectedOption
    ? (selectedOption.selectedLabel || selectedOption.label)
    : (placeholder || value);

  return (
    <div 
      ref={containerRef} 
      className="custom-dropdown-container"
      style={{ 
        position: 'relative', 
        width: style.width || '100%',
        display: style.display || 'block',
        boxSizing: 'border-box'
      }}
    >
      <button
        type="button"
        className={className}
        onClick={toggleDropdown}
        style={triggerStyle}
        disabled={disabled}
      >
        <span style={{ 
          overflow: 'hidden', 
          textOverflow: 'ellipsis', 
          whiteSpace: 'nowrap',
          flexGrow: 1,
          textAlign: 'left'
        }}>
          {displaySelected}
        </span>
        <ChevronDown 
          size={16} 
          style={{ 
            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', 
            transition: 'transform 0.2s ease',
            color: '#64748b',
            flexShrink: 0
          }} 
        />
      </button>

      {isOpen && (
        <div
          className="custom-dropdown-menu"
          style={{
            position: 'absolute',
            top: actualDirection === 'up' ? 'auto' : 'calc(100% + 4px)',
            bottom: actualDirection === 'up' ? 'calc(100% + 4px)' : 'auto',
            left: 0,
            right: 0,
            width: '100%',
            maxWidth: '100%',
            boxSizing: 'border-box',
            zIndex: 99999,
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '10px',
            boxShadow: '0 12px 30px -4px rgba(0, 0, 0, 0.18), 0 4px 8px rgba(0, 0, 0, 0.06)',
            maxHeight: '260px',
            overflowY: 'auto',
            padding: '4px',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {isSearchEnabled && (
            <div
              style={{
                padding: '4px',
                position: 'sticky',
                top: 0,
                background: '#ffffff',
                zIndex: 2,
                borderBottom: '1px solid #f1f5f9'
              }}
            >
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search size={13} style={{ position: 'absolute', left: '8px', color: '#94a3b8', pointerEvents: 'none' }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Filter options..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '6px 8px 6px 26px',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                    color: '#0f172a',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  onFocus={(e) => {
                    e.target.style.borderColor = '#00a884';
                  }}
                  onBlur={(e) => {
                    e.target.style.borderColor = '#e2e8f0';
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{
                      position: 'absolute',
                      right: '6px',
                      background: 'none',
                      border: 'none',
                      color: '#94a3b8',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center'
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          )}

          {filteredOptions.length === 0 ? (
            <div style={{ padding: '12px', textAlign: 'center', fontSize: '12px', color: '#94a3b8' }}>
              No options found
            </div>
          ) : (
            filteredOptions.map((opt, i) => {
              const isSelected = opt.value === value;
              return (
                <div
                  key={i}
                  onClick={() => handleSelect(opt.value)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    color: isSelected ? '#00a884' : '#0f172a',
                    background: isSelected ? '#f0fdf9' : 'transparent',
                    border: isSelected ? '1px solid rgba(0, 168, 132, 0.25)' : '1px solid transparent',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    userSelect: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    fontWeight: isSelected ? '600' : '400',
                    overflow: 'hidden',
                    boxSizing: 'border-box',
                    width: '100%'
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.background = '#f8fafc';
                      e.currentTarget.style.color = '#00a884';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.background = 'transparent';
                      e.currentTarget.style.color = '#0f172a';
                    }
                  }}
                >
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
                    {opt.label}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

