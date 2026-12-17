import React, { useState, useRef, useEffect, useId, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Pill, Database, X } from 'lucide-react';
import { CLINICAL_EASE, CLINICAL_EXIT_EASE } from '../../utils/motionTokens';

export default function DrugAutocomplete({
  id,
  value = '',
  drugs = [],
  onChange,
  onSelect,
  placeholder = 'Search drug inventory…',
  ariaLabel = 'Medicine drug name',
  className = '',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [dropdownStyle, setDropdownStyle] = useState(null);
  const [opensUpward, setOpensUpward] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  const containerRef = useRef(null);
  const dropdownRef = useRef(null);
  const inputRef = useRef(null);
  const listboxId = useId();

  const suggestions = useMemo(() => {
    const q = String(value || '').trim().toLowerCase();
    const list = Array.isArray(drugs) ? drugs : [];
    const filtered = q
      ? list.filter((d) => {
          const name = String(d?.name || '').toLowerCase();
          const generic = String(d?.generic_name || d?.genericName || '').toLowerCase();
          const category = String(d?.category || '').toLowerCase();
          return name.includes(q) || generic.includes(q) || category.includes(q);
        })
      : list;

    return filtered
      .slice()
      .sort((a, b) => {
        if (!q) return String(a?.name || '').localeCompare(String(b?.name || ''));
        const aStarts = String(a?.name || '').toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = String(b?.name || '').toLowerCase().startsWith(q) ? 0 : 1;
        return aStarts - bStarts || String(a?.name || '').localeCompare(String(b?.name || ''));
      })
      .slice(0, 15);
  }, [drugs, value]);

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [value, isOpen]);

  const updateDropdownPosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportWidth = vv ? vv.width : window.innerWidth;
    const viewportHeight = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? vv.offsetTop : 0;
    const offsetLeft = vv ? vv.offsetLeft : 0;

    const preferredWidth = Math.min(Math.max(rect.width, 300), Math.min(420, viewportWidth - 24));
    const left = Math.max(
      offsetLeft + 12,
      Math.min(rect.left + offsetLeft, offsetLeft + viewportWidth - preferredWidth - 12)
    );

    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(150, Math.min(280, availableSpace - 6));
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

  const handleSelect = (drug) => {
    if (onSelect) {
      onSelect(drug);
    } else if (onChange) {
      onChange(drug.name);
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
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          onChange={(e) => {
            onChange?.(e.target.value);
            setIsOpen(true);
          }}
          className="hims-input pr-8"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange?.('');
              setIsOpen(true);
              inputRef.current?.focus();
            }}
            aria-label="Clear medicine name"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 rounded-md hover:bg-slate-200/70"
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
                <div
                  id={listboxId}
                  role="listbox"
                  aria-label="Pharmacy inventory drugs"
                  className="overflow-y-auto divide-y divide-slate-100 flex-1"
                >
                  {suggestions.length === 0 ? (
                    <div className="p-3.5 text-center text-xs text-slate-600">
                      <p className="font-medium">No inventory match for &ldquo;{value}&rdquo;</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Continue typing to prescribe as a custom medicine.
                      </p>
                    </div>
                  ) : (
                    suggestions.map((drug, idx) => {
                      const isHighlighted = idx === highlightedIndex;
                      const stock = drug.current_stock;
                      const hasStockNum = typeof stock === 'number' && Number.isFinite(stock);
                      const isOut = hasStockNum && stock <= 0;
                      const isLow = hasStockNum && stock > 0 && drug.is_low_stock;
                      const price = Number(drug.price_per_unit ?? drug.unit_price ?? 0);

                      return (
                        <button
                          key={drug.id || `${drug.name}-${idx}`}
                          id={`${listboxId}-opt-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={isHighlighted}
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => handleSelect(drug)}
                          className={`w-full text-left p-2.5 transition-colors flex items-center justify-between gap-2 group ${
                            isHighlighted ? 'bg-teal-50' : 'hover:bg-teal-50/70'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="p-1.5 rounded-lg border bg-emerald-50 text-emerald-700 border-emerald-200 flex-shrink-0 mt-0.5">
                              <Pill className="w-3.5 h-3.5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate group-hover:text-teal-800">
                                {drug.name}
                              </p>
                              <p className="text-[11px] text-slate-600 truncate">
                                {[drug.generic_name || drug.genericName, drug.category].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                          </div>

                          <div className="text-right flex-shrink-0 space-y-0.5">
                            <p className="font-mono font-semibold text-xs text-slate-900">
                              ₹{price.toFixed(2)}
                              <span className="text-[10px] font-sans font-normal text-slate-500">
                                /{drug.unit || 'unit'}
                              </span>
                            </p>
                            {hasStockNum && (
                              <span
                                className={`inline-block text-[10px] font-medium px-1.5 py-0.5 rounded ${
                                  isOut
                                    ? 'bg-red-50 text-red-700'
                                    : isLow
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-emerald-50 text-emerald-800'
                                }`}
                              >
                                {isOut ? 'Out of stock' : `${stock} in stock`}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-600 flex justify-between items-center gap-2">
                  <span className="flex items-center gap-1 text-teal-800 font-semibold truncate">
                    <Database className="w-3 h-3 text-teal-700 flex-shrink-0" aria-hidden="true" />
                    Pharmacy Inventory ({drugs.length})
                  </span>
                  <span className="hidden sm:inline font-mono text-slate-500 flex-shrink-0">
                    ↑↓ Enter · ESC
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
