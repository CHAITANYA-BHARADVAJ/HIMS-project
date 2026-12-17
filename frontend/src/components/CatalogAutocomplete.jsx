import React, { useState, useRef, useEffect, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { searchCatalog, fetchLiveCatalog, LIVE_DATABASE_ITEMS } from '../data/catalog';
import { CLINICAL_EASE, CLINICAL_EXIT_EASE } from '../utils/motionTokens';
import { Pill, FlaskConical, Stethoscope, Activity, Database, Layers, X } from 'lucide-react';

const CHARGE_ICONS = {
  pharmacy: Pill,
  lab: FlaskConical,
  consultation: Stethoscope,
  procedure: Activity,
};

const CHARGE_COLORS = {
  pharmacy: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  lab: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  consultation: 'bg-teal-50 text-teal-700 border-teal-200',
  procedure: 'bg-amber-50 text-amber-700 border-amber-200',
};

const FILTER_TABS = [
  { id: 'all', label: 'All Catalog', icon: Layers },
  { id: 'pharmacy', label: 'Medicines', icon: Pill },
  { id: 'lab', label: 'Lab Tests', icon: FlaskConical },
  { id: 'consultation', label: 'Consults', icon: Stethoscope },
  { id: 'procedure', label: 'Procedures', icon: Activity },
];

export default function CatalogAutocomplete({
  id,
  value = '',
  onChange,
  onSelect,
  chargeType = '',
  placeholder = 'Type medicine (e.g. Dolo 650), lab test, or procedure...',
  ariaLabel = 'Service or medication description',
  autoFocus = false,
  className = '',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState(() =>
    FILTER_TABS.some((t) => t.id === chargeType) ? chargeType : 'all'
  );
  const [catalogItems, setCatalogItems] = useState(LIVE_DATABASE_ITEMS);
  const [isLiveLoaded, setIsLiveLoaded] = useState(false);
  const shouldReduceMotion = useReducedMotion();
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [dropdownStyle, setDropdownStyle] = useState(null);
  const [opensUpward, setOpensUpward] = useState(false);

  const containerRef = useRef(null);
  const dropdownRef = useRef(null);
  const inputRef = useRef(null);
  const listboxId = useId();

  useEffect(() => {
    let active = true;
    fetchLiveCatalog().then(({ items, isLive }) => {
      if (active && items && items.length > 0) {
        setCatalogItems(items);
        setIsLiveLoaded(Boolean(isLive));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (chargeType && FILTER_TABS.some((t) => t.id === chargeType)) {
      setActiveFilter(chargeType);
    } else if (chargeType === 'misc' || !chargeType) {
      setActiveFilter('all');
    }
  }, [chargeType]);

  const queryType = activeFilter === 'all' ? '' : activeFilter;
  const suggestions = searchCatalog(value, queryType, catalogItems);

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [value, activeFilter, isOpen]);

  const updateDropdownPosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportWidth = vv ? vv.width : window.innerWidth;
    const viewportHeight = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? vv.offsetTop : 0;
    const offsetLeft = vv ? vv.offsetLeft : 0;

    const preferredWidth = Math.min(Math.max(rect.width, 300), Math.min(420, viewportWidth - 24));
    const left = Math.max(offsetLeft + 12, Math.min(rect.left + offsetLeft, offsetLeft + viewportWidth - preferredWidth - 12));

    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(150, Math.min(288, availableSpace - 6));
    setOpensUpward(openUpward);

    setDropdownStyle({
      position: 'fixed',
      left: `${left}px`,
      width: `${preferredWidth}px`,
      top: openUpward ? 'auto' : `${rect.bottom + offsetTop + 4}px`,
      bottom: openUpward ? `${window.innerHeight - (rect.top + offsetTop) + 4}px` : 'auto',
      maxHeight: `${maxHeight}px`,
      zIndex: 200,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateDropdownPosition();

    const onWindowChange = () => updateDropdownPosition();
    window.addEventListener('resize', onWindowChange);
    window.addEventListener('scroll', onWindowChange, true);
    window.visualViewport?.addEventListener('resize', onWindowChange);
    window.visualViewport?.addEventListener('scroll', onWindowChange);
    return () => {
      window.removeEventListener('resize', onWindowChange);
      window.removeEventListener('scroll', onWindowChange, true);
      window.visualViewport?.removeEventListener('resize', onWindowChange);
      window.visualViewport?.removeEventListener('scroll', onWindowChange);
    };
  }, [isOpen, updateDropdownPosition]);

  // Click outside listener covering both trigger container and portaled dropdown
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event) {
      const inContainer = containerRef.current?.contains(event.target);
      const inDropdown = dropdownRef.current?.contains(event.target);
      if (!inContainer && !inDropdown) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleSelect = (item) => {
    if (onSelect) {
      onSelect(item);
    } else if (onChange) {
      onChange(item.name);
    }
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
      }
      return;
    }

    if (e.key === 'Tab') {
      setIsOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        return;
      }
      if (suggestions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        return;
      }
      if (suggestions.length > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Enter' && isOpen && highlightedIndex >= 0 && suggestions[highlightedIndex]) {
      e.preventDefault();
      handleSelect(suggestions[highlightedIndex]);
    }
  };

  const activeDescendantId =
    isOpen && highlightedIndex >= 0 && suggestions[highlightedIndex]
      ? `${listboxId}-opt-${highlightedIndex}`
      : undefined;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendantId}
          value={value}
          autoFocus={autoFocus}
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          className="field-control w-full py-2 pl-3 pr-8 text-sm font-medium"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setIsOpen(true);
              inputRef.current?.focus();
            }}
            aria-label="Clear description"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-gray-800 rounded-md hover:bg-gray-200/70"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && dropdownStyle && (
              <motion.div
                ref={dropdownRef}
                style={dropdownStyle}
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: opensUpward ? 6 : -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0, transition: { duration: 0.08 } }
                    : { opacity: 0, y: opensUpward ? 4 : -4, transition: { duration: 0.09, ease: CLINICAL_EXIT_EASE } }
                }
                transition={{ duration: shouldReduceMotion ? 0.1 : 0.14, ease: CLINICAL_EASE }}
                className="bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden flex flex-col"
              >
            {/* Filter Tabs */}
            <div className="p-1.5 bg-slate-50 border-b border-slate-100 flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px] font-bold flex-shrink-0">
              {FILTER_TABS.map((tab) => {
                const TabIcon = tab.icon;
                const isTabActive = activeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setActiveFilter(tab.id)}
                    className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                      isTabActive
                        ? 'bg-teal-700 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    <TabIcon className="w-3 h-3" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Suggestions Listbox */}
            <div
              id={listboxId}
              role="listbox"
              aria-label="Catalog suggestions"
              className="overflow-y-auto divide-y divide-gray-100 flex-1"
            >
              {suggestions.length === 0 ? (
                <div className="p-4 text-center text-xs text-gray-600">
                  <p className="font-medium">No catalog items matching &ldquo;{value}&rdquo;</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Keep typing to bill this as a custom service item.
                  </p>
                </div>
              ) : (
                suggestions.map((item, idx) => {
                  const Icon = CHARGE_ICONS[item.charge_type] || Activity;
                  const colorClass = CHARGE_COLORS[item.charge_type] || 'bg-gray-100 text-gray-700 border-gray-200';
                  const isHighlighted = idx === highlightedIndex;

                  return (
                    <button
                      key={item.id}
                      id={`${listboxId}-opt-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelect(item)}
                      className={`w-full text-left p-2.5 transition-colors flex items-center justify-between gap-2 group ${
                        isHighlighted ? 'bg-teal-50' : 'hover:bg-teal-50/70'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 pr-1">
                        <div className={`p-1.5 rounded-lg border flex-shrink-0 mt-0.5 ${colorClass}`}>
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate group-hover:text-teal-800">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-gray-600 truncate">
                            {item.genericName || item.category || item.description || ''}
                            {item.dosage ? ` • ${item.dosage}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <span className="font-mono font-bold text-xs text-gray-900 group-hover:text-teal-800">
                          ₹{(Number(item.unit_price) || 0).toFixed(2)}
                        </span>
                        <p className="text-[10px] uppercase font-bold text-gray-500">
                          {item.unit || item.charge_type}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer hint */}
            <div className="px-3 py-1.5 bg-gray-50 border-t border-gray-100 text-[11px] text-gray-600 flex justify-between items-center gap-2">
              <span className="flex items-center gap-1 text-teal-800 font-semibold truncate">
                <Database className="w-3 h-3 text-teal-700 flex-shrink-0" aria-hidden="true" />
                {isLiveLoaded ? 'Live Hospital Tariff' : 'Standard Formulary Rates'}
              </span>
              <span className="hidden sm:inline font-mono text-slate-600 flex-shrink-0">↑↓ Enter • ESC</span>
            </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
