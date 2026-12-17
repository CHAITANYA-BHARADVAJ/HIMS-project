// =============================================================================
// HIMS Central Clinical & Pharmacy Catalog
// Pre-seeded records plus cached dynamic fetching via /api/pharmacy/drugs,
// /api/lims/tests, and /api/opd/departments.
// =============================================================================

import { getDatabaseDrugs, getDatabaseLabTests, getDatabaseDepartments } from '../api/billApi';

export const LIVE_DATABASE_ITEMS = [
  // 1. Drugs (Module 5: Pharmacy)
  {
    id: 'dd000000-0000-0000-0000-000000000001',
    source_id: 'dd000000-0000-0000-0000-000000000001',
    name: 'Dolo 650',
    genericName: 'Paracetamol 650mg',
    category: 'Analgesic',
    charge_type: 'pharmacy',
    unit: 'strip',
    unit_price: 3.5,
    dosage: '650mg - 1 tab SOS',
    isDbRecord: true,
  },
  {
    id: 'dd000000-0000-0000-0000-000000000002',
    source_id: 'dd000000-0000-0000-0000-000000000002',
    name: 'Cetirizine 10mg',
    genericName: 'Cetirizine HCl',
    category: 'Antihistamine',
    charge_type: 'pharmacy',
    unit: 'strip',
    unit_price: 2.0,
    dosage: '10mg - 1 tab hs (night)',
    isDbRecord: true,
  },
  {
    id: 'dd000000-0000-0000-0000-000000000003',
    source_id: 'dd000000-0000-0000-0000-000000000003',
    name: 'Ambroxol Syrup',
    genericName: 'Ambroxol HCl',
    category: 'Mucolytic',
    charge_type: 'pharmacy',
    unit: 'ml',
    unit_price: 0.8,
    dosage: '10ml tid pc',
    isDbRecord: true,
  },
  {
    id: 'dd000000-0000-0000-0000-000000000004',
    source_id: 'dd000000-0000-0000-0000-000000000004',
    name: 'Brufen 400',
    genericName: 'Ibuprofen 400mg',
    category: 'NSAID',
    charge_type: 'pharmacy',
    unit: 'strip',
    unit_price: 5.0,
    dosage: '400mg - 1 tab bid pc',
    isDbRecord: true,
  },
  {
    id: 'dd000000-0000-0000-0000-000000000005',
    source_id: 'dd000000-0000-0000-0000-000000000005',
    name: 'Amoxicillin 500',
    genericName: 'Amoxicillin 500mg',
    category: 'Antibiotic',
    charge_type: 'pharmacy',
    unit: 'strip',
    unit_price: 8.0,
    dosage: '500mg - 1 cap tid x 5 days',
    isDbRecord: true,
  },

  // 2. Lab Tests (Module 4: LIMS)
  {
    id: 'aa000000-0000-0000-0000-000000000001',
    source_id: 'aa000000-0000-0000-0000-000000000001',
    name: 'Complete Blood Count',
    code: 'CBC',
    category: 'Haematology',
    charge_type: 'lab',
    unit: 'test',
    unit_price: 350.0,
    isDbRecord: true,
  },
  {
    id: 'aa000000-0000-0000-0000-000000000002',
    source_id: 'aa000000-0000-0000-0000-000000000002',
    name: 'Blood Glucose Fasting',
    code: 'BGF',
    category: 'Biochemistry',
    charge_type: 'lab',
    unit: 'test',
    unit_price: 150.0,
    isDbRecord: true,
  },
  {
    id: 'aa000000-0000-0000-0000-000000000003',
    source_id: 'aa000000-0000-0000-0000-000000000003',
    name: 'Lipid Profile',
    code: 'LIPID',
    category: 'Biochemistry',
    charge_type: 'lab',
    unit: 'test',
    unit_price: 600.0,
    isDbRecord: true,
  },
  {
    id: 'aa000000-0000-0000-0000-000000000004',
    source_id: 'aa000000-0000-0000-0000-000000000004',
    name: 'Thyroid Profile (T3/T4/TSH)',
    code: 'THYROID',
    category: 'Endocrine',
    charge_type: 'lab',
    unit: 'test',
    unit_price: 550.0,
    isDbRecord: true,
  },
  {
    id: 'aa000000-0000-0000-0000-000000000005',
    source_id: 'aa000000-0000-0000-0000-000000000005',
    name: 'X-Ray',
    code: 'XRAY',
    category: 'Radiology',
    charge_type: 'lab',
    unit: 'test',
    unit_price: 400.0,
    isDbRecord: true,
  },

  // 3. OPD Departments (Module 2: OPD)
  {
    id: 'd0000000-0000-0000-0000-000000000001',
    source_id: 'd0000000-0000-0000-0000-000000000001',
    name: 'OPD Consultation - Cardiology',
    category: 'Cardiology (CARD)',
    charge_type: 'consultation',
    unit: 'visit',
    unit_price: 500.0,
    isDbRecord: true,
  },
  {
    id: 'd0000000-0000-0000-0000-000000000003',
    source_id: 'd0000000-0000-0000-0000-000000000003',
    name: 'OPD Consultation - General Medicine',
    category: 'General Medicine (GENM)',
    charge_type: 'consultation',
    unit: 'visit',
    unit_price: 500.0,
    isDbRecord: true,
  },
  {
    id: 'd0000000-0000-0000-0000-000000000002',
    source_id: 'd0000000-0000-0000-0000-000000000002',
    name: 'OPD Consultation - Orthopedics',
    category: 'Orthopedics (ORTH)',
    charge_type: 'consultation',
    unit: 'visit',
    unit_price: 500.0,
    isDbRecord: true,
  },
  {
    id: 'd0000000-0000-0000-0000-000000000004',
    source_id: 'd0000000-0000-0000-0000-000000000004',
    name: 'OPD Consultation - Pediatrics',
    category: 'Pediatrics (PEDS)',
    charge_type: 'consultation',
    unit: 'visit',
    unit_price: 500.0,
    isDbRecord: true,
  },
  {
    id: 'd0000000-0000-0000-0000-000000000005',
    source_id: 'd0000000-0000-0000-0000-000000000005',
    name: 'OPD Consultation - Dermatology',
    category: 'Dermatology (DERM)',
    charge_type: 'consultation',
    unit: 'visit',
    unit_price: 500.0,
    isDbRecord: true,
  },
];

let liveCatalogCache = [...LIVE_DATABASE_ITEMS];
let liveCatalogLoaded = false;
let inflightCatalogFetch = null;

/**
 * Shared cached fetch of live clinical catalog so multiple mounted rows reuse one network pass.
 */
export async function fetchLiveCatalog() {
  if (liveCatalogLoaded) {
    return { items: liveCatalogCache, isLive: true };
  }
  if (inflightCatalogFetch) {
    return inflightCatalogFetch;
  }

  inflightCatalogFetch = (async () => {
    try {
      const [drugs, tests, depts] = await Promise.all([
        getDatabaseDrugs(),
        getDatabaseLabTests(),
        getDatabaseDepartments(),
      ]);

      const formattedDrugs = (drugs || []).map((d) => {
        const parsedPrice = parseFloat(d.price_per_unit ?? d.price ?? 0);
        return {
          id: d.id,
          source_id: d.id,
          name: d.name,
          genericName: d.generic_name || d.name,
          category: d.category || 'Pharmacy',
          charge_type: 'pharmacy',
          unit: d.unit || 'unit',
          unit_price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
          isDbRecord: true,
        };
      });

      const formattedTests = (tests || []).map((t) => {
        const parsedPrice = parseFloat(t.price ?? 0);
        return {
          id: t.id,
          source_id: t.id,
          name: t.test_name || t.name,
          code: t.test_code || '',
          category: t.category || 'Laboratory',
          charge_type: 'lab',
          unit: t.default_unit || 'test',
          unit_price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
          isDbRecord: true,
        };
      });

      const formattedDepts = (depts || []).map((dep) => ({
        id: dep.id,
        source_id: dep.id,
        name: `OPD Consultation - ${dep.name}`,
        category: `${dep.name} (${dep.code || 'OPD'})`,
        charge_type: 'consultation',
        unit: 'visit',
        unit_price: 500.0,
        isDbRecord: true,
      }));

      if (formattedDrugs.length > 0 || formattedTests.length > 0 || formattedDepts.length > 0) {
        liveCatalogCache = [...formattedDrugs, ...formattedTests, ...formattedDepts];
        liveCatalogLoaded = true;
        return { items: liveCatalogCache, isLive: true };
      }

      return { items: liveCatalogCache, isLive: false };
    } catch (err) {
      console.warn('Error fetching live catalog from database:', err);
      return { items: liveCatalogCache, isLive: false };
    } finally {
      inflightCatalogFetch = null;
    }
  })();

  return inflightCatalogFetch;
}

export function searchCatalog(query = '', chargeType = '', catalogList = null) {
  const list = catalogList && catalogList.length > 0 ? catalogList : liveCatalogCache;
  const cleanQ = query.toLowerCase().trim();

  return list
    .filter((item) => {
      const matchesType = !chargeType || item.charge_type === chargeType;
      if (!matchesType) return false;
      if (!cleanQ) return true;

      return (
        item.name.toLowerCase().includes(cleanQ) ||
        (item.genericName && item.genericName.toLowerCase().includes(cleanQ)) ||
        (item.code && item.code.toLowerCase().includes(cleanQ)) ||
        (item.category && item.category.toLowerCase().includes(cleanQ))
      );
    })
    .slice(0, 15);
}

export const POPULAR_QUICK_ITEMS = [
  { name: 'Dolo 650', price: 3.5, charge_type: 'pharmacy', source_id: 'dd000000-0000-0000-0000-000000000001' },
  { name: 'Amoxicillin 500', price: 8.0, charge_type: 'pharmacy', source_id: 'dd000000-0000-0000-0000-000000000005' },
  { name: 'Brufen 400', price: 5.0, charge_type: 'pharmacy', source_id: 'dd000000-0000-0000-0000-000000000004' },
  { name: 'Cetirizine 10mg', price: 2.0, charge_type: 'pharmacy', source_id: 'dd000000-0000-0000-0000-000000000002' },
  { name: 'Ambroxol Syrup', price: 0.8, charge_type: 'pharmacy', source_id: 'dd000000-0000-0000-0000-000000000003' },
  { name: 'Complete Blood Count', price: 350.0, charge_type: 'lab', source_id: 'aa000000-0000-0000-0000-000000000001' },
  { name: 'Lipid Profile', price: 600.0, charge_type: 'lab', source_id: 'aa000000-0000-0000-0000-000000000003' },
  { name: 'Blood Glucose Fasting', price: 150.0, charge_type: 'lab', source_id: 'aa000000-0000-0000-0000-000000000002' },
  { name: 'Thyroid Profile (T3/T4/TSH)', price: 550.0, charge_type: 'lab', source_id: 'aa000000-0000-0000-0000-000000000004' },
  { name: 'X-Ray', price: 400.0, charge_type: 'lab', source_id: 'aa000000-0000-0000-0000-000000000005' },
  { name: 'OPD Consultation - General Medicine', price: 500.0, charge_type: 'consultation', source_id: 'd0000000-0000-0000-0000-000000000003' },
];

export function getPopularQuickItems(catalogList = liveCatalogCache, isLive = liveCatalogLoaded) {
  if (isLive && Array.isArray(catalogList) && catalogList.length > 0) {
    const matched = POPULAR_QUICK_ITEMS.map((chip) => {
      const liveMatch = catalogList.find(
        (c) => c.source_id === chip.source_id || c.name.toLowerCase() === chip.name.toLowerCase()
      );
      if (!liveMatch) return null;
      return {
        name: liveMatch.name,
        price: liveMatch.unit_price,
        charge_type: liveMatch.charge_type || chip.charge_type,
        source_id: liveMatch.source_id || liveMatch.id || '',
      };
    }).filter(Boolean);

    if (matched.length > 0) {
      return matched;
    }

    return catalogList.slice(0, 10).map((item) => ({
      name: item.name,
      price: item.unit_price,
      charge_type: item.charge_type,
      source_id: item.source_id || item.id || '',
    }));
  }

  return POPULAR_QUICK_ITEMS.map((chip) => ({
    ...chip,
    source_id: '',
  }));
}
