(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FinanceStore = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STORAGE_KEY = 'personal_finance_tracker_v1';
  const SCHEMA_VERSION = 2;

  const EXPENSE_CATEGORIES = [
    {
      id: 'food',
      label: 'Food',
      color: '#f97316',
      subcategories: [
        { id: 'meals', label: 'Meals' },
        { id: 'snacks', label: 'Snacks' }
      ]
    },
    {
      id: 'shopping',
      label: 'Shopping',
      color: '#ec4899',
      subcategories: [
        { id: 'groceries', label: 'Groceries' },
        { id: 'books', label: 'Books' }
      ]
    },
    {
      id: 'leisure',
      label: 'Leisure',
      color: '#8b5cf6',
      subcategories: [
        { id: 'movies', label: 'Movies' },
        { id: 'friends', label: 'Friends' }
      ]
    },
    {
      id: 'transport',
      label: 'Transport',
      color: '#0ea5e9',
      subcategories: [
        { id: 'public', label: 'Public' },
        { id: 'private', label: 'Private' }
      ]
    },
    {
      id: 'bills',
      label: 'Bills',
      color: '#10b981',
      subcategories: [
        { id: 'apple', label: 'Apple' },
        { id: 'google', label: 'Google' },
        { id: 'xbox', label: 'Xbox' },
        { id: 'car', label: 'Car' },
        { id: 'work', label: 'Work' }
      ]
    }
  ];

  const EXPENSE_TAGS = [
    { id: 'personal', label: 'Personal', color: '#3b82f6' },
    { id: 'family', label: 'Family', color: '#a855f7' }
  ];

  const CUSTOM_TAG_COLORS = [
    '#f59e0b',
    '#14b8a6',
    '#ef4444',
    '#ec4899',
    '#6366f1',
    '#84cc16'
  ];

  const CUSTOM_CATEGORY_COLORS = [
    '#14b8a6',
    '#f59e0b',
    '#6366f1',
    '#ef4444',
    '#84cc16',
    '#06b6d4'
  ];

  const CURRENCIES = [
    { code: 'SGD', symbol: 'S$', label: 'SGD (S$)' },
    { code: 'USD', symbol: '$', label: 'USD ($)' },
    { code: 'EUR', symbol: '€', label: 'EUR (€)' },
    { code: 'GBP', symbol: '£', label: 'GBP (£)' },
    { code: 'INR', symbol: '₹', label: 'INR (₹)' },
    { code: 'CAD', symbol: 'C$', label: 'CAD (C$)' },
    { code: 'AUD', symbol: 'A$', label: 'AUD (A$)' },
    { code: 'JPY', symbol: '¥', label: 'JPY (¥)' }
  ];

  const DEFAULT_FX_RATES = {
    SGD: 1,
    USD: 0.746,
    EUR: 0.692,
    GBP: 0.585,
    INR: 63.15,
    CAD: 1.042,
    AUD: 1.145,
    JPY: 114.8
  };

  function createId(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix}_${Date.now().toString(36)}_${rand}`;
  }

  function todayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function roundMoney(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function toPositiveNumber(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return num;
  }

  function getCurrencyInfo(code) {
    return CURRENCIES.find((c) => c.code === code) || CURRENCIES[0];
  }

  function sanitizeFxRates(rawRates) {
    const clean = { ...DEFAULT_FX_RATES };
    if (rawRates && typeof rawRates === 'object') {
      for (const c of CURRENCIES) {
        const val = Number(rawRates[c.code]);
        if (Number.isFinite(val) && val > 0) {
          clean[c.code] = val;
        }
      }
    }
    clean.SGD = 1;
    return clean;
  }

  function getExchangeRate(fromCode, toCode, rates) {
    if (!fromCode || !toCode || fromCode === toCode) return 1;
    const map = sanitizeFxRates(rates);
    const rFrom = map[fromCode] || 1;
    const rTo = map[toCode] || 1;
    return rTo / rFrom;
  }

  function convertAmount(amount, fromCode, toCode, rates) {
    const num = Number(amount);
    if (!Number.isFinite(num)) return 0;
    if (!fromCode || !toCode || fromCode === toCode) return roundMoney(num);
    const rate = getExchangeRate(fromCode, toCode, rates);
    return roundMoney(num * rate);
  }

  function updateFxRates(state, rates, source, updatedAt) {
    return {
      ...state,
      settings: {
        ...state.settings,
        fxRates: sanitizeFxRates(rates),
        fxSource: source || 'live',
        fxUpdatedAt: updatedAt || todayISO()
      }
    };
  }

  function formatCurrency(amount, currencyCode) {
    const info = getCurrencyInfo(currencyCode || 'SGD');
    const num = Number(amount);
    const safeNum = Number.isFinite(num) ? num : 0;
    const isNeg = safeNum < 0;
    const abs = Math.abs(safeNum);
    const decimals = info.code === 'JPY' ? 0 : 2;
    const formatted = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(abs);
    return `${isNeg ? '-' : ''}${info.symbol}${formatted}`;
  }

  function createEmptyCustomSubcategories() {
    const map = {};
    for (const cat of EXPENSE_CATEGORIES) {
      map[cat.id] = [];
    }
    return map;
  }

  function createEmptyState() {
    return {
      version: SCHEMA_VERSION,
      settings: {
        currency: 'SGD',
        baseCurrency: 'SGD',
        fxRates: { ...DEFAULT_FX_RATES },
        fxSource: 'static',
        fxUpdatedAt: '2026-11-19',
        deductInvestmentsFromBalance: false,
        syncInvestmentsWithBalance: false,
        expensesCounterResetAt: null,
        expensesCounterResetDate: null,
        theme: 'system'
      },
      customCategories: [],
      customSubcategories: createEmptyCustomSubcategories(),
      customTags: [],
      balance: {
        baseAmount: 0,
        incomes: [],
        adjustments: [],
        investmentTransfers: []
      },
      expenses: [],
      investments: {
        bonds: [],
        etfs: [],
        stocks: [],
        commodities: [],
        snapshots: []
      }
    };
  }

  function slugifyLabel(label) {
    const slug = String(label || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return slug || `custom_${Date.now().toString(36)}`;
  }

  function getAllCategories(state) {
    const custom = state && Array.isArray(state.customCategories) ? state.customCategories : [];
    return [
      ...EXPENSE_CATEGORIES.map((c) => ({ ...c, isCustom: false })),
      ...custom.map((c) => ({ ...c, isCustom: true }))
    ];
  }

  function getCategory(categoryId, state) {
    return getAllCategories(state).find((c) => c.id === categoryId) || null;
  }

  function getSubcategoriesForCategory(state, categoryId) {
    const cat = getCategory(categoryId, state);
    if (!cat) return [];
    const custom = state && state.customSubcategories && Array.isArray(state.customSubcategories[categoryId])
      ? state.customSubcategories[categoryId]
      : [];
    const builtIn = Array.isArray(cat.subcategories) ? cat.subcategories : [];
    return [
      ...builtIn.map((s) => ({ ...s, isCustom: false })),
      ...custom.map((s) => ({ ...s, isCustom: true }))
    ];
  }

  function getAllTags(state) {
    const custom = state && Array.isArray(state.customTags) ? state.customTags : [];
    return [
      ...EXPENSE_TAGS.map((t) => ({ ...t, isCustom: false })),
      ...custom.map((t) => ({ ...t, isCustom: true }))
    ];
  }

  function getSubcategoryLabel(state, categoryId, subcategoryId) {
    const found = getSubcategoriesForCategory(state, categoryId).find((s) => s.id === subcategoryId);
    return found ? found.label : subcategoryId;
  }

  function getTagInfo(state, tagId) {
    const found = getAllTags(state).find((t) => t.id === tagId);
    return found || { id: tagId, label: tagId, color: '#64748b', isCustom: true };
  }

  function isValidCategorySubcategory(categoryId, subcategoryId, customSubcategories, customCategories) {
    const fakeState = { customCategories: customCategories || [] };
    const cat = getCategory(categoryId, fakeState);
    if (!cat) return false;
    const builtIn = Array.isArray(cat.subcategories) ? cat.subcategories : [];
    if (builtIn.some((s) => s.id === subcategoryId)) return true;
    if (customSubcategories && Array.isArray(customSubcategories[categoryId])) {
      return customSubcategories[categoryId].some((s) => s.id === subcategoryId);
    }
    return false;
  }

  function isValidTag(tagId, customTags) {
    if (EXPENSE_TAGS.some((t) => t.id === tagId)) return true;
    if (Array.isArray(customTags)) {
      return customTags.some((t) => t.id === tagId);
    }
    return false;
  }

  function normalizeState(raw) {
    const base = createEmptyState();
    if (!raw || typeof raw !== 'object') return base;

    if (raw.settings && typeof raw.settings === 'object') {
      if (CURRENCIES.some((c) => c.code === raw.settings.currency)) {
        base.settings.currency = raw.settings.currency;
      }
      if (CURRENCIES.some((c) => c.code === raw.settings.baseCurrency)) {
        base.settings.baseCurrency = raw.settings.baseCurrency;
      }
      if (raw.settings.fxRates && typeof raw.settings.fxRates === 'object') {
        base.settings.fxRates = sanitizeFxRates(raw.settings.fxRates);
      }
      if (typeof raw.settings.fxSource === 'string' && raw.settings.fxSource) {
        base.settings.fxSource = raw.settings.fxSource;
      }
      if (typeof raw.settings.fxUpdatedAt === 'string' && raw.settings.fxUpdatedAt) {
        base.settings.fxUpdatedAt = raw.settings.fxUpdatedAt;
      }
      base.settings.deductInvestmentsFromBalance = Boolean(raw.settings.deductInvestmentsFromBalance);
      base.settings.syncInvestmentsWithBalance = Boolean(raw.settings.syncInvestmentsWithBalance);
      if (typeof raw.settings.expensesCounterResetAt === 'string' && Number.isFinite(Date.parse(raw.settings.expensesCounterResetAt))) {
        base.settings.expensesCounterResetAt = raw.settings.expensesCounterResetAt;
      }
      if (typeof raw.settings.expensesCounterResetDate === 'string' && raw.settings.expensesCounterResetDate) {
        base.settings.expensesCounterResetDate = raw.settings.expensesCounterResetDate;
      }
      if (['light', 'dark', 'system'].includes(raw.settings.theme)) {
        base.settings.theme = raw.settings.theme;
      }
    }

    if (Array.isArray(raw.customCategories)) {
      const seenCatIds = new Set(EXPENSE_CATEGORIES.map((c) => c.id));
      base.customCategories = raw.customCategories
        .filter((c) => c && typeof c === 'object' && String(c.label || '').trim())
        .map((c, idx) => {
          const label = String(c.label).trim().slice(0, 40);
          const id = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : slugifyLabel(label);
          const color = typeof c.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.color)
            ? c.color
            : CUSTOM_CATEGORY_COLORS[idx % CUSTOM_CATEGORY_COLORS.length];
          const legacySubs = Array.isArray(c.subcategories)
            ? c.subcategories
                .filter((s) => s && typeof s === 'object' && String(s.label || '').trim())
                .map((s) => {
                  const sLabel = String(s.label).trim().slice(0, 40);
                  const sId = typeof s.id === 'string' && s.id.trim() ? s.id.trim() : slugifyLabel(sLabel);
                  return { id: sId, label: sLabel };
                })
            : [];
          if (!seenCatIds.has(id)) {
            base.customSubcategories[id] = legacySubs;
          }
          return {
            id,
            label,
            color,
            subcategories: []
          };
        })
        .filter((c) => {
          if (seenCatIds.has(c.id)) return false;
          seenCatIds.add(c.id);
          return true;
        });
    }

    if (raw.customSubcategories && typeof raw.customSubcategories === 'object') {
      const allCats = [...EXPENSE_CATEGORIES, ...base.customCategories];
      for (const cat of allCats) {
        const list = raw.customSubcategories[cat.id];
        const existingCustom = Array.isArray(base.customSubcategories[cat.id]) ? base.customSubcategories[cat.id] : [];
        const seenIds = new Set([
          ...(cat.subcategories || []).map((s) => s.id),
          ...existingCustom.map((s) => s.id)
        ]);
        const normalizedList = Array.isArray(list)
          ? list
              .filter((s) => s && typeof s === 'object' && String(s.label || '').trim())
              .map((s) => {
                const label = String(s.label).trim().slice(0, 40);
                const id = typeof s.id === 'string' && s.id.trim() ? s.id.trim() : slugifyLabel(label);
                return { id, label };
              })
              .filter((s) => {
                if (seenIds.has(s.id)) return false;
                seenIds.add(s.id);
                return true;
              })
          : [];
        base.customSubcategories[cat.id] = [...existingCustom, ...normalizedList];
        if (cat.subcategories.length === 0 && base.customSubcategories[cat.id].length === 0) {
          base.customSubcategories[cat.id] = [{ id: 'general', label: 'General' }];
        }
      }
    }

    if (Array.isArray(raw.customTags)) {
      const seenTagIds = new Set(EXPENSE_TAGS.map((t) => t.id));
      base.customTags = raw.customTags
        .filter((t) => t && typeof t === 'object' && String(t.label || '').trim())
        .map((t, idx) => {
          const label = String(t.label).trim().slice(0, 32);
          const id = typeof t.id === 'string' && t.id.trim() ? t.id.trim() : slugifyLabel(label);
          const color = typeof t.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(t.color)
            ? t.color
            : CUSTOM_TAG_COLORS[idx % CUSTOM_TAG_COLORS.length];
          return { id, label, color };
        })
        .filter((t) => {
          if (seenTagIds.has(t.id)) return false;
          seenTagIds.add(t.id);
          return true;
        });
    }

    if (raw.balance && typeof raw.balance === 'object') {
      const baseNum = Number(raw.balance.baseAmount);
      base.balance.baseAmount = Number.isFinite(baseNum) ? roundMoney(baseNum) : 0;
      if (Array.isArray(raw.balance.incomes)) {
        base.balance.incomes = raw.balance.incomes
          .filter((inc) => inc && typeof inc === 'object' && toPositiveNumber(inc.amount) > 0)
          .map((inc) => ({
            id: typeof inc.id === 'string' && inc.id ? inc.id : createId('inc'),
            label: String(inc.label || 'Income').trim().slice(0, 80),
            amount: roundMoney(inc.amount),
            date: typeof inc.date === 'string' && inc.date ? inc.date : todayISO()
          }));
      }
      if (Array.isArray(raw.balance.adjustments)) {
        base.balance.adjustments = raw.balance.adjustments
          .filter((adj) => adj && typeof adj === 'object' && Number.isFinite(Number(adj.amount)) && Number(adj.amount) !== 0)
          .map((adj) => ({
            id: typeof adj.id === 'string' && adj.id ? adj.id : createId('adj'),
            amount: roundMoney(adj.amount),
            date: typeof adj.date === 'string' && adj.date ? adj.date : todayISO(),
            note: String(adj.note || '').trim().slice(0, 140),
            createdAt: typeof adj.createdAt === 'string' ? adj.createdAt : new Date().toISOString()
          }));
      }
      if (Array.isArray(raw.balance.investmentTransfers)) {
        base.balance.investmentTransfers = raw.balance.investmentTransfers
          .filter((tx) => tx && typeof tx === 'object' && Number.isFinite(Number(tx.amount)) && Number(tx.amount) !== 0)
          .map((tx) => ({
            id: typeof tx.id === 'string' && tx.id ? tx.id : createId('tx'),
            label: String(tx.label || 'Investment Transfer').trim().slice(0, 100),
            amount: roundMoney(tx.amount),
            date: typeof tx.date === 'string' && tx.date ? tx.date : todayISO()
          }));
      }
    }

    if (Array.isArray(raw.expenses)) {
      base.expenses = raw.expenses
        .filter((exp) => (
          exp &&
          typeof exp === 'object' &&
          toPositiveNumber(exp.amount) > 0 &&
          isValidCategorySubcategory(exp.category, exp.subcategory, base.customSubcategories, base.customCategories) &&
          isValidTag(exp.tag, base.customTags)
        ))
        .map((exp) => ({
          id: typeof exp.id === 'string' && exp.id ? exp.id : createId('exp'),
          amount: roundMoney(exp.amount),
          category: exp.category,
          subcategory: exp.subcategory,
          tag: exp.tag,
          date: typeof exp.date === 'string' && exp.date ? exp.date : todayISO(),
          note: String(exp.note || '').trim().slice(0, 140),
          createdAt: typeof exp.createdAt === 'string' ? exp.createdAt : new Date().toISOString()
        }));
    }

    if (raw.investments && typeof raw.investments === 'object') {
      if (Array.isArray(raw.investments.bonds)) {
        base.investments.bonds = raw.investments.bonds
          .filter((b) => b && typeof b === 'object' && String(b.name || '').trim() && toPositiveNumber(b.amount) > 0)
          .map((b) => {
            const rate = Number(b.yieldRate);
            return {
              id: typeof b.id === 'string' && b.id ? b.id : createId('bond'),
              name: String(b.name).trim().slice(0, 100),
              amount: roundMoney(b.amount),
              yieldRate: b.yieldRate !== null && b.yieldRate !== '' && Number.isFinite(rate) && rate >= 0
                ? Math.round(rate * 100) / 100
                : null,
              maturityDate: typeof b.maturityDate === 'string' ? b.maturityDate : '',
              note: String(b.note || '').trim().slice(0, 140)
            };
          });
      }

      if (Array.isArray(raw.investments.etfs)) {
        base.investments.etfs = raw.investments.etfs
          .filter((e) => e && typeof e === 'object' && String(e.name || '').trim())
          .map((e) => {
            const funds = Array.isArray(e.funds)
              ? e.funds
                  .filter((f) => f && typeof f === 'object' && toPositiveNumber(f.amount) > 0)
                  .map((f) => ({
                    id: typeof f.id === 'string' && f.id ? f.id : createId('fund'),
                    label: String(f.label || 'Fund Contribution').trim().slice(0, 100),
                    amount: roundMoney(f.amount),
                    date: typeof f.date === 'string' && f.date ? f.date : todayISO()
                  }))
              : [];
            const topUps = Array.isArray(e.topUps)
              ? e.topUps
                  .filter((t) => t && typeof t === 'object' && toPositiveNumber(t.amount) > 0)
                  .map((t) => ({
                    id: typeof t.id === 'string' && t.id ? t.id : createId('topup'),
                    amount: roundMoney(t.amount),
                    date: typeof t.date === 'string' && t.date ? t.date : todayISO(),
                    note: String(t.note || '').trim().slice(0, 100)
                  }))
              : [];
            const curVal = e.currentValue !== null && e.currentValue !== '' && e.currentValue !== undefined
              ? Number(e.currentValue)
              : null;
            return {
              id: typeof e.id === 'string' && e.id ? e.id : createId('etf'),
              name: String(e.name).trim().slice(0, 100),
              ticker: String(e.ticker || '').trim().toUpperCase().slice(0, 16),
              currentValue: curVal !== null && Number.isFinite(curVal) && curVal >= 0 ? roundMoney(curVal) : null,
              funds,
              topUps
            };
          });
      }

      if (Array.isArray(raw.investments.stocks)) {
        base.investments.stocks = raw.investments.stocks
          .filter((s) => (
            s &&
            typeof s === 'object' &&
            String(s.company || '').trim() &&
            toPositiveNumber(s.shares) > 0 &&
            Number(s.pricePerShare) >= 0
          ))
          .map((s) => {
            const bp = s.buyPrice !== null && s.buyPrice !== '' && s.buyPrice !== undefined
              ? Number(s.buyPrice)
              : null;
            return {
              id: typeof s.id === 'string' && s.id ? s.id : createId('stk'),
              company: String(s.company).trim().slice(0, 100),
              ticker: String(s.ticker || '').trim().toUpperCase().slice(0, 16),
              shares: Math.round(Number(s.shares) * 1000000) / 1000000,
              pricePerShare: roundMoney(s.pricePerShare),
              buyPrice: bp !== null && Number.isFinite(bp) && bp >= 0 ? roundMoney(bp) : null,
              date: typeof s.date === 'string' && s.date ? s.date : todayISO(),
              note: String(s.note || '').trim().slice(0, 140)
            };
          });
      }

      if (Array.isArray(raw.investments.commodities)) {
        base.investments.commodities = raw.investments.commodities
          .filter((c) => (
            c &&
            typeof c === 'object' &&
            String(c.name || '').trim() &&
            toPositiveNumber(c.quantity) > 0 &&
            Number(c.pricePerUnit) >= 0
          ))
          .map((c) => {
            const bp = c.buyPrice !== null && c.buyPrice !== '' && c.buyPrice !== undefined
              ? Number(c.buyPrice)
              : null;
            return {
              id: typeof c.id === 'string' && c.id ? c.id : createId('cmd'),
              name: String(c.name).trim().slice(0, 100),
              unit: String(c.unit || '').trim().slice(0, 16) || 'units',
              quantity: Math.round(Number(c.quantity) * 1000000) / 1000000,
              pricePerUnit: roundMoney(c.pricePerUnit),
              buyPrice: bp !== null && Number.isFinite(bp) && bp >= 0 ? roundMoney(bp) : null,
              date: typeof c.date === 'string' && c.date ? c.date : todayISO(),
              note: String(c.note || '').trim().slice(0, 140)
            };
          });
      }

      if (Array.isArray(raw.investments.snapshots)) {
        base.investments.snapshots = raw.investments.snapshots
          .filter((snap) => snap && typeof snap === 'object' && typeof snap.date === 'string' && snap.date)
          .map((snap) => {
            const bonds = roundMoney(snap.bonds || 0);
            const etfs = roundMoney(snap.etfs || 0);
            const stocks = roundMoney(snap.stocks || 0);
            const commodities = roundMoney(snap.commodities || 0);
            const total = snap.total !== undefined && snap.total !== null
              ? roundMoney(snap.total)
              : roundMoney(bonds + etfs + stocks + commodities);
            return {
              id: typeof snap.id === 'string' && snap.id ? snap.id : createId('snap'),
              date: snap.date,
              bonds,
              etfs,
              stocks,
              commodities,
              total,
              note: String(snap.note || '').trim().slice(0, 100)
            };
          });
      }
    }

    return base;
  }

  function getEtfTopUpsTotal(etf) {
    if (!etf || !Array.isArray(etf.topUps)) return 0;
    return roundMoney(etf.topUps.reduce((sum, t) => sum + roundMoney(t.amount), 0));
  }

  function getEtfTotal(etf) {
    if (!etf) return 0;
    const fundsTotal = Array.isArray(etf.funds)
      ? etf.funds.reduce((sum, f) => sum + roundMoney(f.amount), 0)
      : 0;
    const topUpsTotal = getEtfTopUpsTotal(etf);
    return roundMoney(fundsTotal + topUpsTotal);
  }

  function getEtfCurrentValue(etf) {
    if (!etf) return 0;
    if (etf.currentValue !== null && etf.currentValue !== undefined && Number.isFinite(Number(etf.currentValue))) {
      return roundMoney(etf.currentValue);
    }
    return getEtfTotal(etf);
  }

  function getStockTotal(stock) {
    if (!stock) return 0;
    return roundMoney(Number(stock.shares) * Number(stock.pricePerShare));
  }

  function getStockCostBasis(stock) {
    if (!stock) return 0;
    if (stock.buyPrice !== null && stock.buyPrice !== undefined && Number.isFinite(Number(stock.buyPrice))) {
      return roundMoney(Number(stock.shares) * Number(stock.buyPrice));
    }
    return getStockTotal(stock);
  }

  function getCommodityTotal(commodity) {
    if (!commodity) return 0;
    return roundMoney(Number(commodity.quantity) * Number(commodity.pricePerUnit));
  }

  function getCommodityCostBasis(commodity) {
    if (!commodity) return 0;
    if (commodity.buyPrice !== null && commodity.buyPrice !== undefined && Number.isFinite(Number(commodity.buyPrice))) {
      return roundMoney(Number(commodity.quantity) * Number(commodity.buyPrice));
    }
    return getCommodityTotal(commodity);
  }

  function computeExpenseBreakdown(state, dateRange) {
    const startDate = dateRange && dateRange.startDate ? String(dateRange.startDate) : '';
    const endDate = dateRange && dateRange.endDate ? String(dateRange.endDate) : '';

    const allTags = getAllTags(state);
    const allCategories = getAllCategories(state);
    const byCategory = {};
    for (const cat of allCategories) {
      const subTotals = {};
      for (const sub of getSubcategoriesForCategory(state, cat.id)) {
        subTotals[sub.id] = 0;
      }
      const catTagTotals = {};
      for (const t of allTags) {
        catTagTotals[t.id] = 0;
      }
      byCategory[cat.id] = {
        id: cat.id,
        label: cat.label,
        color: cat.color,
        total: 0,
        count: 0,
        personal: 0,
        family: 0,
        tags: catTagTotals,
        subcategories: subTotals
      };
    }

    const byTag = {};
    for (const t of allTags) {
      byTag[t.id] = 0;
    }

    let totalExpenses = 0;
    let count = 0;
    for (const exp of state.expenses) {
      const d = String(exp.date || '');
      if (startDate && d < startDate) continue;
      if (endDate && d > endDate) continue;

      const amt = roundMoney(exp.amount);
      totalExpenses = roundMoney(totalExpenses + amt);
      count += 1;

      const bucket = byCategory[exp.category];
      if (bucket) {
        bucket.total = roundMoney(bucket.total + amt);
        bucket.count += 1;
        if (exp.tag === 'personal') bucket.personal = roundMoney(bucket.personal + amt);
        if (exp.tag === 'family') bucket.family = roundMoney(bucket.family + amt);
        bucket.tags[exp.tag] = roundMoney((bucket.tags[exp.tag] || 0) + amt);
        bucket.subcategories[exp.subcategory] = roundMoney((bucket.subcategories[exp.subcategory] || 0) + amt);
      }
      byTag[exp.tag] = roundMoney((byTag[exp.tag] || 0) + amt);
    }

    return {
      totalExpenses,
      count,
      byCategory,
      byTag
    };
  }

  function computeSummary(state) {
    const baseBalance = roundMoney(state.balance.baseAmount);
    const totalIncome = roundMoney(
      state.balance.incomes.reduce((sum, inc) => sum + roundMoney(inc.amount), 0)
    );
    const totalExpenses = roundMoney(
      state.expenses.reduce((sum, exp) => sum + roundMoney(exp.amount), 0)
    );

    const resetAt = state.settings && state.settings.expensesCounterResetAt;
    const resetMs = resetAt ? Date.parse(resetAt) : NaN;
    let displayedExpenses = totalExpenses;
    let displayedExpensesCount = state.expenses.length;
    if (Number.isFinite(resetMs)) {
      const counted = state.expenses.filter((exp) => {
        const ts = Date.parse(exp.createdAt);
        return Number.isFinite(ts) && ts > resetMs;
      });
      displayedExpenses = roundMoney(
        counted.reduce((sum, exp) => sum + roundMoney(exp.amount), 0)
      );
      displayedExpensesCount = counted.length;
    }

    const totalBonds = roundMoney(
      state.investments.bonds.reduce((sum, b) => sum + roundMoney(b.amount), 0)
    );
    const totalEtfsCost = roundMoney(
      state.investments.etfs.reduce((sum, e) => sum + getEtfTotal(e), 0)
    );
    const totalEtfs = roundMoney(
      state.investments.etfs.reduce((sum, e) => sum + getEtfCurrentValue(e), 0)
    );
    const totalStocksCost = roundMoney(
      state.investments.stocks.reduce((sum, s) => sum + getStockCostBasis(s), 0)
    );
    const totalStocks = roundMoney(
      state.investments.stocks.reduce((sum, s) => sum + getStockTotal(s), 0)
    );
    const totalCommoditiesCost = roundMoney(
      (state.investments.commodities || []).reduce((sum, c) => sum + getCommodityCostBasis(c), 0)
    );
    const totalCommodities = roundMoney(
      (state.investments.commodities || []).reduce((sum, c) => sum + getCommodityTotal(c), 0)
    );
    const totalInvestments = roundMoney(totalBonds + totalEtfs + totalStocks + totalCommodities);
    const totalInvestmentsCost = roundMoney(totalBonds + totalEtfsCost + totalStocksCost + totalCommoditiesCost);

    const totalBalanceAdjustments = roundMoney(
      (state.balance.adjustments || []).reduce((sum, adj) => sum + roundMoney(adj.amount), 0)
    );
    const totalInvestmentTransfers = roundMoney(
      (state.balance.investmentTransfers || []).reduce((sum, tx) => sum + roundMoney(tx.amount), 0)
    );
    const deduct = Boolean(state.settings && state.settings.deductInvestmentsFromBalance);
    const cashBalance = roundMoney(
      baseBalance + totalIncome - totalExpenses + totalInvestmentTransfers + totalBalanceAdjustments - (deduct ? totalInvestments : 0)
    );
    const netWorth = roundMoney(cashBalance + totalInvestments);

    const breakdown = computeExpenseBreakdown(state);
    const { byCategory, byTag } = breakdown;

    return {
      baseBalance,
      totalIncome,
      totalExpenses,
      displayedExpenses,
      displayedExpensesCount,
      expensesCounterResetDate: (state.settings && state.settings.expensesCounterResetDate) || null,
      totalBalanceAdjustments,
      totalInvestmentTransfers,
      cashBalance,
      totalBonds,
      totalEtfs,
      totalEtfsCost,
      totalStocks,
      totalStocksCost,
      totalCommodities,
      totalCommoditiesCost,
      totalInvestments,
      totalInvestmentsCost,
      netWorth,
      byCategory,
      byTag
    };
  }

  function computeAnalysis(state) {
    const summary = computeSummary(state);
    const expenseCount = state.expenses.length;
    const averageExpense = expenseCount > 0 ? roundMoney(summary.totalExpenses / expenseCount) : 0;
    const netCashFlow = roundMoney(summary.totalIncome - summary.totalExpenses);
    const savingsRate = summary.totalIncome > 0
      ? Math.round(((summary.totalIncome - summary.totalExpenses) / summary.totalIncome) * 1000) / 10
      : null;

    const allCategories = getAllCategories(state);
    const categoryMatrix = allCategories.map((cat) => {
      const b = summary.byCategory[cat.id];
      const sharePct = summary.totalExpenses > 0
        ? Math.round((b.total / summary.totalExpenses) * 1000) / 10
        : 0;
      const avg = b.count > 0 ? roundMoney(b.total / b.count) : 0;
      const subs = getSubcategoriesForCategory(state, cat.id)
        .map((s) => ({
          id: s.id,
          label: s.label,
          total: b.subcategories[s.id] || 0
        }))
        .sort((a, z) => z.total - a.total);
      return {
        id: cat.id,
        label: cat.label,
        color: cat.color,
        total: b.total,
        count: b.count,
        average: avg,
        sharePct,
        personal: b.personal,
        family: b.family,
        tags: b.tags,
        subcategories: subs
      };
    }).sort((a, b) => b.total - a.total);

    const topCategory = categoryMatrix.find((c) => c.total > 0) || null;

    const allSubs = [];
    for (const cat of categoryMatrix) {
      for (const sub of cat.subcategories) {
        if (sub.total > 0) {
          allSubs.push({
            categoryLabel: cat.label,
            label: sub.label,
            total: sub.total
          });
        }
      }
    }
    allSubs.sort((a, b) => b.total - a.total);
    const topSubcategory = allSubs[0] || null;

    const subStatsMap = new Map();
    for (const cat of allCategories) {
      for (const sub of getSubcategoriesForCategory(state, cat.id)) {
        const key = `${cat.id}::${sub.id}`;
        subStatsMap.set(key, {
          categoryId: cat.id,
          categoryLabel: cat.label,
          categoryColor: cat.color,
          id: sub.id,
          label: sub.label,
          total: 0,
          count: 0,
          average: 0,
          personal: 0,
          family: 0,
          tags: {},
          shareOfCategoryPct: 0,
          shareOfTotalPct: 0
        });
      }
    }

    for (const exp of state.expenses) {
      const key = `${exp.category}::${exp.subcategory}`;
      if (!subStatsMap.has(key)) {
        const cat = getCategory(exp.category, state);
        subStatsMap.set(key, {
          categoryId: exp.category,
          categoryLabel: cat ? cat.label : exp.category,
          categoryColor: cat ? cat.color : '#64748b',
          id: exp.subcategory,
          label: getSubcategoryLabel(state, exp.category, exp.subcategory),
          total: 0,
          count: 0,
          average: 0,
          personal: 0,
          family: 0,
          tags: {},
          shareOfCategoryPct: 0,
          shareOfTotalPct: 0
        });
      }
      const entry = subStatsMap.get(key);
      const amt = roundMoney(exp.amount);
      entry.total = roundMoney(entry.total + amt);
      entry.count += 1;
      if (exp.tag === 'personal') entry.personal = roundMoney(entry.personal + amt);
      if (exp.tag === 'family') entry.family = roundMoney(entry.family + amt);
      entry.tags[exp.tag] = roundMoney((entry.tags[exp.tag] || 0) + amt);
    }

    const subcategoryMatrix = Array.from(subStatsMap.values()).map((entry) => {
      const catTotal = (summary.byCategory[entry.categoryId] && summary.byCategory[entry.categoryId].total) || 0;
      return {
        ...entry,
        average: entry.count > 0 ? roundMoney(entry.total / entry.count) : 0,
        shareOfCategoryPct: catTotal > 0 ? Math.round((entry.total / catTotal) * 1000) / 10 : 0,
        shareOfTotalPct: summary.totalExpenses > 0 ? Math.round((entry.total / summary.totalExpenses) * 1000) / 10 : 0
      };
    }).sort((a, b) => b.total - a.total);

    const monthMap = new Map();
    for (const exp of state.expenses) {
      const ym = String(exp.date || '').slice(0, 7);
      if (!ym) continue;
      if (!monthMap.has(ym)) {
        monthMap.set(ym, { month: ym, total: 0, personal: 0, family: 0, tags: {}, count: 0 });
      }
      const m = monthMap.get(ym);
      const amt = roundMoney(exp.amount);
      m.total = roundMoney(m.total + amt);
      m.count += 1;
      if (exp.tag === 'personal') m.personal = roundMoney(m.personal + amt);
      if (exp.tag === 'family') m.family = roundMoney(m.family + amt);
      m.tags[exp.tag] = roundMoney((m.tags[exp.tag] || 0) + amt);
    }
    const monthlyExpenses = Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));

    // Investment growth & return analysis
    const projectedAnnualBondIncome = roundMoney(
      state.investments.bonds.reduce((sum, b) => {
        if (b.yieldRate === null || b.yieldRate === undefined) return sum;
        return sum + (roundMoney(b.amount) * Number(b.yieldRate)) / 100;
      }, 0)
    );

    const etfsGain = roundMoney(summary.totalEtfs - summary.totalEtfsCost);
    const etfsGainPct = summary.totalEtfsCost > 0
      ? Math.round((etfsGain / summary.totalEtfsCost) * 1000) / 10
      : 0;

    const stocksGain = roundMoney(summary.totalStocks - summary.totalStocksCost);
    const stocksGainPct = summary.totalStocksCost > 0
      ? Math.round((stocksGain / summary.totalStocksCost) * 1000) / 10
      : 0;

    const commoditiesGain = roundMoney(summary.totalCommodities - summary.totalCommoditiesCost);
    const commoditiesGainPct = summary.totalCommoditiesCost > 0
      ? Math.round((commoditiesGain / summary.totalCommoditiesCost) * 1000) / 10
      : 0;

    const totalUnrealizedGain = roundMoney(summary.totalInvestments - summary.totalInvestmentsCost);
    const totalUnrealizedGainPct = summary.totalInvestmentsCost > 0
      ? Math.round((totalUnrealizedGain / summary.totalInvestmentsCost) * 1000) / 10
      : 0;

    const snapshots = (state.investments.snapshots || [])
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    let snapshotGrowth = null;
    if (snapshots.length >= 1) {
      const first = snapshots[0];
      const latest = snapshots.length >= 2 ? snapshots[snapshots.length - 1] : { total: summary.totalInvestments, date: todayISO() };
      const delta = roundMoney(latest.total - first.total);
      const pct = first.total > 0 ? Math.round((delta / first.total) * 1000) / 10 : 0;
      snapshotGrowth = {
        startTotal: first.total,
        startDate: first.date,
        endTotal: latest.total,
        endDate: latest.date,
        delta,
        pct
      };
    }

    return {
      summary,
      expenseCount,
      averageExpense,
      netCashFlow,
      savingsRate,
      topCategory,
      topSubcategory,
      categoryMatrix,
      subcategoryMatrix,
      monthlyExpenses,
      investments: {
        projectedAnnualBondIncome,
        etfsGain,
        etfsGainPct,
        stocksGain,
        stocksGainPct,
        commoditiesGain,
        commoditiesGainPct,
        totalUnrealizedGain,
        totalUnrealizedGainPct,
        snapshots,
        snapshotGrowth
      }
    };
  }

  function makeUniqueId(label, existingItems) {
    let id = slugifyLabel(label);
    const usedIds = new Set(existingItems.map((item) => item.id));
    if (usedIds.has(id)) {
      let n = 2;
      while (usedIds.has(`${id}_${n}`)) n += 1;
      id = `${id}_${n}`;
    }
    return id;
  }

  function addCustomCategory(state, label, initialSubcategoryLabel) {
    const cleanLabel = String(label || '').trim().slice(0, 40);
    if (!cleanLabel) throw new Error('Category name is required.');

    const existing = getAllCategories(state);
    const duplicate = existing.find((c) => c.label.toLowerCase() === cleanLabel.toLowerCase());
    if (duplicate) {
      return { state, category: duplicate };
    }

    const id = makeUniqueId(cleanLabel, existing);
    const prevCustom = Array.isArray(state.customCategories) ? state.customCategories : [];
    const color = CUSTOM_CATEGORY_COLORS[prevCustom.length % CUSTOM_CATEGORY_COLORS.length];

    const subLabel = String(initialSubcategoryLabel || '').trim().slice(0, 40) || 'General';
    const subObj = { id: slugifyLabel(subLabel), label: subLabel };
    const nextCat = { id, label: cleanLabel, color, subcategories: [] };
    const prevSubs = (state.customSubcategories && state.customSubcategories[id]) || [];

    const nextState = {
      ...state,
      customCategories: [...prevCustom, nextCat],
      customSubcategories: {
        ...(state.customSubcategories || createEmptyCustomSubcategories()),
        [id]: prevSubs.length > 0 ? prevSubs : [subObj]
      }
    };
    return { state: nextState, category: { ...nextCat, subcategories: [subObj] } };
  }

  function deleteCustomCategory(state, categoryId) {
    const prevCustom = Array.isArray(state.customCategories) ? state.customCategories : [];
    const nextSubs = { ...(state.customSubcategories || createEmptyCustomSubcategories()) };
    delete nextSubs[categoryId];
    return {
      ...state,
      customCategories: prevCustom.filter((c) => c.id !== categoryId),
      customSubcategories: nextSubs,
      expenses: (state.expenses || []).filter((e) => e.category !== categoryId)
    };
  }

  function addCustomSubcategory(state, categoryId, label) {
    const cat = getCategory(categoryId, state);
    if (!cat) throw new Error('Invalid expense category.');
    const cleanLabel = String(label || '').trim().slice(0, 40);
    if (!cleanLabel) throw new Error('Subcategory name is required.');

    const existing = getSubcategoriesForCategory(state, categoryId);
    const duplicate = existing.find((s) => s.label.toLowerCase() === cleanLabel.toLowerCase());
    if (duplicate) {
      return { state, subcategory: duplicate };
    }

    const id = makeUniqueId(cleanLabel, existing);
    const nextSub = { id, label: cleanLabel };
    const prevCustom = (state.customSubcategories && state.customSubcategories[categoryId]) || [];
    const nextState = {
      ...state,
      customSubcategories: {
        ...(state.customSubcategories || createEmptyCustomSubcategories()),
        [categoryId]: [...prevCustom, nextSub]
      }
    };
    return { state: nextState, subcategory: nextSub };
  }

  function deleteCustomSubcategory(state, categoryId, subcategoryId) {
    const remaining = getSubcategoriesForCategory(state, categoryId).filter((s) => s.id !== subcategoryId);
    if (remaining.length === 0) {
      throw new Error('A category must keep at least one subcategory.');
    }
    const fallbackSubId = remaining[0].id;
    const prevCustom = (state.customSubcategories && state.customSubcategories[categoryId]) || [];
    return {
      ...state,
      customSubcategories: {
        ...(state.customSubcategories || createEmptyCustomSubcategories()),
        [categoryId]: prevCustom.filter((s) => s.id !== subcategoryId)
      },
      expenses: (state.expenses || []).map((e) => (
        e.category === categoryId && e.subcategory === subcategoryId
          ? { ...e, subcategory: fallbackSubId }
          : e
      ))
    };
  }

  function addCustomTag(state, label) {
    const cleanLabel = String(label || '').trim().slice(0, 32);
    if (!cleanLabel) throw new Error('Tag name is required.');

    const existing = getAllTags(state);
    const duplicate = existing.find((t) => t.label.toLowerCase() === cleanLabel.toLowerCase());
    if (duplicate) {
      return { state, tag: duplicate };
    }

    const id = makeUniqueId(cleanLabel, existing);
    const prevCustom = Array.isArray(state.customTags) ? state.customTags : [];
    const color = CUSTOM_TAG_COLORS[prevCustom.length % CUSTOM_TAG_COLORS.length];
    const nextTag = { id, label: cleanLabel, color };
    return {
      state: {
        ...state,
        customTags: [...prevCustom, nextTag]
      },
      tag: nextTag
    };
  }

  function deleteCustomTag(state, tagId) {
    const prevCustom = Array.isArray(state.customTags) ? state.customTags : [];
    return {
      ...state,
      customTags: prevCustom.filter((t) => t.id !== tagId),
      expenses: (state.expenses || []).map((e) => (
        e.tag === tagId ? { ...e, tag: 'personal' } : e
      ))
    };
  }

  function nextExpenseTimestamp(state) {
    const resetAt = state && state.settings && state.settings.expensesCounterResetAt;
    const resetMs = resetAt ? Date.parse(resetAt) : NaN;
    const now = Date.now();
    const ts = Number.isFinite(resetMs) ? Math.max(now, resetMs + 1) : now;
    return new Date(ts).toISOString();
  }

  function isSalaryLabel(label) {
    return /\bsalary\b/i.test(String(label || '').trim());
  }

  function resetExpensesCounter(state, resetDate) {
    let maxTs = 0;
    for (const exp of state.expenses || []) {
      const ts = Date.parse(exp.createdAt);
      if (Number.isFinite(ts) && ts > maxTs) maxTs = ts;
    }
    const resetMs = Math.max(Date.now(), maxTs > 0 ? maxTs + 1 : 0);
    return {
      ...state,
      settings: {
        ...state.settings,
        expensesCounterResetAt: new Date(resetMs).toISOString(),
        expensesCounterResetDate: resetDate || todayISO()
      }
    };
  }

  function clearExpensesCounterReset(state) {
    return {
      ...state,
      settings: {
        ...state.settings,
        expensesCounterResetAt: null,
        expensesCounterResetDate: null
      }
    };
  }

  function addExpense(state, input) {
    const amount = roundMoney(input.amount);
    if (amount <= 0) throw new Error('Expense amount must be greater than zero.');
    if (!isValidCategorySubcategory(input.category, input.subcategory, state.customSubcategories, state.customCategories)) {
      throw new Error('Invalid expense category or subcategory.');
    }
    if (!isValidTag(input.tag, state.customTags)) {
      throw new Error('Invalid expense tag.');
    }

    const expense = {
      id: createId('exp'),
      amount,
      category: input.category,
      subcategory: input.subcategory,
      tag: input.tag,
      date: input.date || todayISO(),
      note: String(input.note || '').trim().slice(0, 140),
      createdAt: nextExpenseTimestamp(state)
    };

    return {
      ...state,
      expenses: [expense, ...state.expenses]
    };
  }

  function updateExpense(state, id, updates) {
    const idx = state.expenses.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Expense not found.');
    const existing = state.expenses[idx];
    const next = {
      ...existing,
      amount: updates.amount !== undefined ? roundMoney(updates.amount) : existing.amount,
      category: updates.category !== undefined ? updates.category : existing.category,
      subcategory: updates.subcategory !== undefined ? updates.subcategory : existing.subcategory,
      tag: updates.tag !== undefined ? updates.tag : existing.tag,
      date: updates.date !== undefined ? updates.date : existing.date,
      note: updates.note !== undefined ? String(updates.note).trim().slice(0, 140) : existing.note
    };

    if (next.amount <= 0) throw new Error('Expense amount must be greater than zero.');
    if (!isValidCategorySubcategory(next.category, next.subcategory, state.customSubcategories, state.customCategories)) {
      throw new Error('Invalid expense category or subcategory.');
    }
    if (!isValidTag(next.tag, state.customTags)) {
      throw new Error('Invalid expense tag.');
    }

    const expenses = state.expenses.slice();
    expenses[idx] = next;
    return { ...state, expenses };
  }

  function deleteExpense(state, id) {
    return {
      ...state,
      expenses: state.expenses.filter((e) => e.id !== id)
    };
  }

  function repeatExpense(state, id, date) {
    const existing = state.expenses.find((e) => e.id === id);
    if (!existing) throw new Error('Expense not found.');
    const repeated = {
      id: createId('exp'),
      amount: existing.amount,
      category: existing.category,
      subcategory: existing.subcategory,
      tag: existing.tag,
      date: date || todayISO(),
      note: existing.note || '',
      createdAt: nextExpenseTimestamp(state)
    };
    return {
      ...state,
      expenses: [repeated, ...state.expenses]
    };
  }

  function addBalanceAdjustment(state, input) {
    const rawAmt = Number(input.amount);
    if (!Number.isFinite(rawAmt) || roundMoney(rawAmt) === 0) {
      throw new Error('Correction amount must be non-zero.');
    }
    let signedAmount = roundMoney(rawAmt);
    if (input.direction === 'down' || input.direction === 'subtract') {
      signedAmount = -Math.abs(signedAmount);
    } else if (input.direction === 'up' || input.direction === 'add') {
      signedAmount = Math.abs(signedAmount);
    }

    const adj = {
      id: createId('adj'),
      amount: signedAmount,
      date: input.date || todayISO(),
      note: String(input.note || '').trim().slice(0, 140),
      createdAt: new Date().toISOString()
    };

    const prev = Array.isArray(state.balance.adjustments) ? state.balance.adjustments : [];
    return {
      ...state,
      balance: {
        ...state.balance,
        adjustments: [adj, ...prev]
      }
    };
  }

  function deleteBalanceAdjustment(state, id) {
    const prev = Array.isArray(state.balance.adjustments) ? state.balance.adjustments : [];
    return {
      ...state,
      balance: {
        ...state.balance,
        adjustments: prev.filter((adj) => adj.id !== id)
      }
    };
  }

  function setBaseBalance(state, amount) {
    const num = Number(amount);
    if (!Number.isFinite(num)) throw new Error('Base balance must be a valid number.');
    return {
      ...state,
      balance: {
        ...state.balance,
        baseAmount: roundMoney(num)
      }
    };
  }

  function addIncome(state, input) {
    const amount = roundMoney(input.amount);
    if (amount <= 0) throw new Error('Income amount must be greater than zero.');
    const label = String(input.label || 'Income').trim().slice(0, 80) || 'Income';
    const income = {
      id: createId('inc'),
      label,
      amount,
      date: input.date || todayISO()
    };
    let nextState = {
      ...state,
      balance: {
        ...state.balance,
        incomes: [income, ...state.balance.incomes]
      }
    };
    if (isSalaryLabel(label)) {
      nextState = resetExpensesCounter(nextState, income.date);
    }
    return nextState;
  }

  function deleteIncome(state, id) {
    return {
      ...state,
      balance: {
        ...state.balance,
        incomes: state.balance.incomes.filter((inc) => inc.id !== id)
      }
    };
  }

  function recordInvestmentTransfer(state, label, signedAmount, date) {
    const amount = roundMoney(signedAmount);
    if (!Number.isFinite(amount) || amount === 0) return state;
    const tx = {
      id: createId('tx'),
      label: String(label || 'Investment Transfer').trim().slice(0, 100),
      amount,
      date: date || todayISO()
    };
    const prev = Array.isArray(state.balance.investmentTransfers) ? state.balance.investmentTransfers : [];
    return {
      ...state,
      balance: {
        ...state.balance,
        investmentTransfers: [tx, ...prev]
      }
    };
  }

  function deleteInvestmentTransfer(state, id) {
    const prev = Array.isArray(state.balance.investmentTransfers) ? state.balance.investmentTransfers : [];
    return {
      ...state,
      balance: {
        ...state.balance,
        investmentTransfers: prev.filter((tx) => tx.id !== id)
      }
    };
  }

  function addBond(state, input) {
    const name = String(input.name || '').trim().slice(0, 100);
    const amount = roundMoney(input.amount);
    if (!name) throw new Error('Bond name is required.');
    if (amount <= 0) throw new Error('Bond amount must be greater than zero.');
    const yieldVal = input.yieldRate !== '' && input.yieldRate !== null && input.yieldRate !== undefined
      ? Number(input.yieldRate)
      : null;
    if (yieldVal !== null && (!Number.isFinite(yieldVal) || yieldVal < 0)) {
      throw new Error('Yield rate must be zero or positive.');
    }

    const bond = {
      id: createId('bond'),
      name,
      amount,
      yieldRate: yieldVal !== null ? Math.round(yieldVal * 100) / 100 : null,
      maturityDate: String(input.maturityDate || ''),
      note: String(input.note || '').trim().slice(0, 140)
    };

    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        bonds: [bond, ...state.investments.bonds]
      }
    };
    if (input.adjustBalance) {
      nextState = recordInvestmentTransfer(nextState, `Bought bond: ${name}`, -amount, todayISO());
    }
    return nextState;
  }

  function deleteBond(state, id) {
    return {
      ...state,
      investments: {
        ...state.investments,
        bonds: state.investments.bonds.filter((b) => b.id !== id)
      }
    };
  }

  function sellBond(state, id, adjustBalance) {
    const bond = state.investments.bonds.find((b) => b.id === id);
    if (!bond) return state;
    let nextState = deleteBond(state, id);
    if (adjustBalance && bond.amount > 0) {
      nextState = recordInvestmentTransfer(nextState, `Redeemed bond: ${bond.name}`, bond.amount, todayISO());
    }
    return nextState;
  }

  function addEtf(state, input) {
    const name = String(input.name || '').trim().slice(0, 100);
    if (!name) throw new Error('ETF name is required.');
    const ticker = String(input.ticker || '').trim().toUpperCase().slice(0, 16);

    const funds = [];
    let initialAmt = 0;
    if (input.initialAmount !== undefined && input.initialAmount !== '' && input.initialAmount !== null) {
      initialAmt = roundMoney(input.initialAmount);
      if (initialAmt <= 0) throw new Error('Initial ETF fund amount must be greater than zero.');
      funds.push({
        id: createId('fund'),
        label: String(input.fundLabel || 'Initial Investment').trim().slice(0, 100) || 'Initial Investment',
        amount: initialAmt,
        date: input.date || todayISO()
      });
    }

    const curVal = input.currentValue !== undefined && input.currentValue !== '' && input.currentValue !== null
      ? Number(input.currentValue)
      : null;
    if (curVal !== null && (!Number.isFinite(curVal) || curVal < 0)) {
      throw new Error('ETF current value must be zero or positive.');
    }

    const etf = {
      id: createId('etf'),
      name,
      ticker,
      currentValue: curVal !== null ? roundMoney(curVal) : null,
      funds,
      topUps: []
    };

    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        etfs: [etf, ...state.investments.etfs]
      }
    };
    if (input.adjustBalance && initialAmt > 0) {
      nextState = recordInvestmentTransfer(nextState, `Bought ETF: ${ticker || name}`, -initialAmt, input.date || todayISO());
    }
    return nextState;
  }

  function setEtfCurrentValue(state, etfId, value) {
    const idx = state.investments.etfs.findIndex((e) => e.id === etfId);
    if (idx === -1) throw new Error('ETF not found.');
    const parsed = value === '' || value === null || value === undefined ? null : Number(value);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
      throw new Error('ETF current value must be zero or positive.');
    }
    const etfs = state.investments.etfs.slice();
    etfs[idx] = {
      ...etfs[idx],
      currentValue: parsed !== null ? roundMoney(parsed) : null
    };
    return {
      ...state,
      investments: {
        ...state.investments,
        etfs
      }
    };
  }

  function addEtfFund(state, etfId, input) {
    const idx = state.investments.etfs.findIndex((e) => e.id === etfId);
    if (idx === -1) throw new Error('ETF not found.');
    const amount = roundMoney(input.amount);
    if (amount <= 0) throw new Error('Fund amount must be greater than zero.');
    const label = String(input.label || 'Fund Contribution').trim().slice(0, 100) || 'Fund Contribution';

    const fund = {
      id: createId('fund'),
      label,
      amount,
      date: input.date || todayISO()
    };

    const existing = state.investments.etfs[idx];
    const etfs = state.investments.etfs.slice();
    etfs[idx] = {
      ...existing,
      currentValue: existing.currentValue !== null && existing.currentValue !== undefined
        ? roundMoney(existing.currentValue + amount)
        : null,
      funds: [fund, ...existing.funds]
    };

    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        etfs
      }
    };
    if (input.adjustBalance) {
      nextState = recordInvestmentTransfer(
        nextState,
        `Invested in ETF: ${existing.ticker || existing.name} (${label})`,
        -amount,
        fund.date
      );
    }
    return nextState;
  }

  function topUpEtf(state, etfId, input) {
    const idx = state.investments.etfs.findIndex((e) => e.id === etfId);
    if (idx === -1) throw new Error('ETF not found.');
    const amount = roundMoney(input.amount);
    if (amount <= 0) throw new Error('Top-up amount must be greater than zero.');
    const note = String(input.note || '').trim().slice(0, 100);

    const topUp = {
      id: createId('topup'),
      amount,
      date: input.date || todayISO(),
      note
    };

    const existing = state.investments.etfs[idx];
    const etfs = state.investments.etfs.slice();
    etfs[idx] = {
      ...existing,
      currentValue: existing.currentValue !== null && existing.currentValue !== undefined
        ? roundMoney(existing.currentValue + amount)
        : null,
      topUps: [topUp, ...(existing.topUps || [])]
    };

    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        etfs
      }
    };
    if (input.adjustBalance) {
      nextState = recordInvestmentTransfer(
        nextState,
        `Topped up ETF: ${existing.ticker || existing.name}${note ? ` (${note})` : ''}`,
        -amount,
        topUp.date
      );
    }
    return nextState;
  }

  function deleteEtfTopUp(state, etfId, topUpId) {
    const idx = state.investments.etfs.findIndex((e) => e.id === etfId);
    if (idx === -1) return state;
    const etfs = state.investments.etfs.slice();
    etfs[idx] = {
      ...etfs[idx],
      topUps: (etfs[idx].topUps || []).filter((t) => t.id !== topUpId)
    };
    return {
      ...state,
      investments: {
        ...state.investments,
        etfs
      }
    };
  }

  function withdrawEtf(state, etfId, input) {
    const idx = state.investments.etfs.findIndex((e) => e.id === etfId);
    if (idx === -1) throw new Error('ETF not found.');
    const existing = state.investments.etfs[idx];
    const amount = roundMoney(input.amount);
    if (amount <= 0) throw new Error('Withdrawal amount must be greater than zero.');

    let remaining = amount;
    const nextTopUps = [];
    for (const t of (existing.topUps || [])) {
      if (remaining <= 0) {
        nextTopUps.push(t);
      } else if (t.amount > remaining) {
        nextTopUps.push({ ...t, amount: roundMoney(t.amount - remaining) });
        remaining = 0;
      } else {
        remaining = roundMoney(remaining - t.amount);
      }
    }

    const nextFunds = [];
    for (const f of existing.funds) {
      if (remaining <= 0) {
        nextFunds.push(f);
      } else if (f.amount > remaining) {
        nextFunds.push({ ...f, amount: roundMoney(f.amount - remaining) });
        remaining = 0;
      } else {
        remaining = roundMoney(remaining - f.amount);
      }
    }

    const nextCurrentVal = existing.currentValue !== null && existing.currentValue !== undefined
      ? Math.max(0, roundMoney(existing.currentValue - amount))
      : null;

    const etfs = state.investments.etfs.slice();
    etfs[idx] = {
      ...existing,
      currentValue: nextCurrentVal,
      funds: nextFunds,
      topUps: nextTopUps
    };

    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        etfs
      }
    };
    if (input.adjustBalance) {
      const note = String(input.label || '').trim();
      nextState = recordInvestmentTransfer(
        nextState,
        `Sold ETF: ${existing.ticker || existing.name}${note ? ` (${note})` : ''}`,
        amount,
        input.date || todayISO()
      );
    }
    return nextState;
  }

  function deleteEtfFund(state, etfId, fundId) {
    const idx = state.investments.etfs.findIndex((e) => e.id === etfId);
    if (idx === -1) return state;
    const etfs = state.investments.etfs.slice();
    etfs[idx] = {
      ...etfs[idx],
      funds: etfs[idx].funds.filter((f) => f.id !== fundId)
    };
    return {
      ...state,
      investments: {
        ...state.investments,
        etfs
      }
    };
  }

  function deleteEtf(state, etfId) {
    return {
      ...state,
      investments: {
        ...state.investments,
        etfs: state.investments.etfs.filter((e) => e.id !== etfId)
      }
    };
  }

  function sellEtf(state, etfId, adjustBalance) {
    const existing = state.investments.etfs.find((e) => e.id === etfId);
    if (!existing) return state;
    const proceeds = getEtfCurrentValue(existing);
    let nextState = deleteEtf(state, etfId);
    if (adjustBalance && proceeds > 0) {
      nextState = recordInvestmentTransfer(
        nextState,
        `Sold ETF: ${existing.ticker || existing.name}`,
        proceeds,
        todayISO()
      );
    }
    return nextState;
  }

  function addStock(state, input) {
    const company = String(input.company || '').trim().slice(0, 100);
    const shares = Number(input.shares);
    const pricePerShare = Number(input.pricePerShare);
    const buyPrice = input.buyPrice !== undefined && input.buyPrice !== '' && input.buyPrice !== null
      ? Number(input.buyPrice)
      : null;

    if (!company) throw new Error('Company name is required.');
    if (!Number.isFinite(shares) || shares <= 0) throw new Error('Shares must be greater than zero.');
    if (!Number.isFinite(pricePerShare) || pricePerShare < 0) throw new Error('Price per share must be zero or positive.');
    if (buyPrice !== null && (!Number.isFinite(buyPrice) || buyPrice < 0)) {
      throw new Error('Average buy price must be zero or positive.');
    }

    const stock = {
      id: createId('stk'),
      company,
      ticker: String(input.ticker || '').trim().toUpperCase().slice(0, 16),
      shares: Math.round(shares * 1000000) / 1000000,
      pricePerShare: roundMoney(pricePerShare),
      buyPrice: buyPrice !== null ? roundMoney(buyPrice) : null,
      date: input.date || todayISO(),
      note: String(input.note || '').trim().slice(0, 140)
    };

    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        stocks: [stock, ...state.investments.stocks]
      }
    };

    if (input.adjustBalance) {
      const unitCost = stock.buyPrice !== null ? stock.buyPrice : stock.pricePerShare;
      const cost = roundMoney(stock.shares * unitCost);
      if (cost > 0) {
        nextState = recordInvestmentTransfer(
          nextState,
          `Bought ${stock.shares} ${stock.ticker || stock.company}`,
          -cost,
          stock.date
        );
      }
    }

    return nextState;
  }

  function updateStock(state, id, updates) {
    const idx = state.investments.stocks.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Stock holding not found.');
    const existing = state.investments.stocks[idx];

    let nextBuyPrice = existing.buyPrice;
    if (updates.buyPrice !== undefined) {
      nextBuyPrice = updates.buyPrice === '' || updates.buyPrice === null ? null : roundMoney(updates.buyPrice);
    }

    const next = {
      ...existing,
      company: updates.company !== undefined ? String(updates.company).trim().slice(0, 100) : existing.company,
      ticker: updates.ticker !== undefined ? String(updates.ticker).trim().toUpperCase().slice(0, 16) : existing.ticker,
      shares: updates.shares !== undefined ? Math.round(Number(updates.shares) * 1000000) / 1000000 : existing.shares,
      pricePerShare: updates.pricePerShare !== undefined ? roundMoney(updates.pricePerShare) : existing.pricePerShare,
      buyPrice: nextBuyPrice,
      date: updates.date !== undefined ? updates.date : existing.date,
      note: updates.note !== undefined ? String(updates.note).trim().slice(0, 140) : existing.note
    };
    if (!next.company) throw new Error('Company name is required.');
    if (!Number.isFinite(next.shares) || next.shares <= 0) throw new Error('Shares must be greater than zero.');
    if (!Number.isFinite(next.pricePerShare) || next.pricePerShare < 0) throw new Error('Price per share must be zero or positive.');

    const stocks = state.investments.stocks.slice();
    stocks[idx] = next;
    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        stocks
      }
    };

    const deltaShares = Math.round((next.shares - existing.shares) * 1000000) / 1000000;
    if (updates.adjustBalance && deltaShares !== 0) {
      const tradePrice = updates.tradePrice !== undefined && updates.tradePrice !== '' && updates.tradePrice !== null
        ? Number(updates.tradePrice)
        : next.pricePerShare;
      const cashDelta = roundMoney(-deltaShares * tradePrice);
      if (cashDelta !== 0) {
        const verb = deltaShares > 0 ? 'Bought' : 'Sold';
        const qty = Math.abs(deltaShares);
        nextState = recordInvestmentTransfer(
          nextState,
          `${verb} ${qty} ${next.ticker || next.company}`,
          cashDelta,
          todayISO()
        );
      }
    }

    return nextState;
  }

  function deleteStock(state, id) {
    return {
      ...state,
      investments: {
        ...state.investments,
        stocks: state.investments.stocks.filter((s) => s.id !== id)
      }
    };
  }

  function sellStock(state, id, adjustBalance) {
    const stock = state.investments.stocks.find((s) => s.id === id);
    if (!stock) return state;
    const proceeds = getStockTotal(stock);
    let nextState = deleteStock(state, id);
    if (adjustBalance && proceeds > 0) {
      nextState = recordInvestmentTransfer(
        nextState,
        `Sold ${stock.shares} ${stock.ticker || stock.company}`,
        proceeds,
        todayISO()
      );
    }
    return nextState;
  }

  function addCommodity(state, input) {
    const name = String(input.name || '').trim().slice(0, 100);
    const unit = String(input.unit || '').trim().slice(0, 16) || 'units';
    const quantity = Number(input.quantity);
    const pricePerUnit = Number(input.pricePerUnit);
    const buyPrice = input.buyPrice !== undefined && input.buyPrice !== '' && input.buyPrice !== null
      ? Number(input.buyPrice)
      : null;

    if (!name) throw new Error('Commodity name is required.');
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than zero.');
    if (!Number.isFinite(pricePerUnit) || pricePerUnit < 0) throw new Error('Price per unit must be zero or positive.');
    if (buyPrice !== null && (!Number.isFinite(buyPrice) || buyPrice < 0)) {
      throw new Error('Average buy price must be zero or positive.');
    }

    const commodity = {
      id: createId('cmd'),
      name,
      unit,
      quantity: Math.round(quantity * 1000000) / 1000000,
      pricePerUnit: roundMoney(pricePerUnit),
      buyPrice: buyPrice !== null ? roundMoney(buyPrice) : null,
      date: input.date || todayISO(),
      note: String(input.note || '').trim().slice(0, 140)
    };

    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        commodities: [commodity, ...(state.investments.commodities || [])]
      }
    };

    if (input.adjustBalance) {
      const unitCost = commodity.buyPrice !== null ? commodity.buyPrice : commodity.pricePerUnit;
      const cost = roundMoney(commodity.quantity * unitCost);
      if (cost > 0) {
        nextState = recordInvestmentTransfer(
          nextState,
          `Bought ${commodity.quantity} ${commodity.unit} ${commodity.name}`,
          -cost,
          commodity.date
        );
      }
    }

    return nextState;
  }

  function updateCommodity(state, id, updates) {
    const list = state.investments.commodities || [];
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Commodity holding not found.');
    const existing = list[idx];

    let nextBuyPrice = existing.buyPrice;
    if (updates.buyPrice !== undefined) {
      nextBuyPrice = updates.buyPrice === '' || updates.buyPrice === null ? null : roundMoney(updates.buyPrice);
    }

    const next = {
      ...existing,
      name: updates.name !== undefined ? String(updates.name).trim().slice(0, 100) : existing.name,
      unit: updates.unit !== undefined ? (String(updates.unit).trim().slice(0, 16) || 'units') : existing.unit,
      quantity: updates.quantity !== undefined ? Math.round(Number(updates.quantity) * 1000000) / 1000000 : existing.quantity,
      pricePerUnit: updates.pricePerUnit !== undefined ? roundMoney(updates.pricePerUnit) : existing.pricePerUnit,
      buyPrice: nextBuyPrice,
      date: updates.date !== undefined ? updates.date : existing.date,
      note: updates.note !== undefined ? String(updates.note).trim().slice(0, 140) : existing.note
    };
    if (!next.name) throw new Error('Commodity name is required.');
    if (!Number.isFinite(next.quantity) || next.quantity <= 0) throw new Error('Quantity must be greater than zero.');
    if (!Number.isFinite(next.pricePerUnit) || next.pricePerUnit < 0) throw new Error('Price per unit must be zero or positive.');

    const commodities = list.slice();
    commodities[idx] = next;
    let nextState = {
      ...state,
      investments: {
        ...state.investments,
        commodities
      }
    };

    const deltaQty = Math.round((next.quantity - existing.quantity) * 1000000) / 1000000;
    if (updates.adjustBalance && deltaQty !== 0) {
      const tradePrice = updates.tradePrice !== undefined && updates.tradePrice !== '' && updates.tradePrice !== null
        ? Number(updates.tradePrice)
        : next.pricePerUnit;
      const cashDelta = roundMoney(-deltaQty * tradePrice);
      if (cashDelta !== 0) {
        const verb = deltaQty > 0 ? 'Bought' : 'Sold';
        const qty = Math.abs(deltaQty);
        nextState = recordInvestmentTransfer(
          nextState,
          `${verb} ${qty} ${next.unit} ${next.name}`,
          cashDelta,
          todayISO()
        );
      }
    }

    return nextState;
  }

  function deleteCommodity(state, id) {
    return {
      ...state,
      investments: {
        ...state.investments,
        commodities: (state.investments.commodities || []).filter((c) => c.id !== id)
      }
    };
  }

  function sellCommodity(state, id, adjustBalance) {
    const commodity = (state.investments.commodities || []).find((c) => c.id === id);
    if (!commodity) return state;
    const proceeds = getCommodityTotal(commodity);
    let nextState = deleteCommodity(state, id);
    if (adjustBalance && proceeds > 0) {
      nextState = recordInvestmentTransfer(
        nextState,
        `Sold ${commodity.quantity} ${commodity.unit} ${commodity.name}`,
        proceeds,
        todayISO()
      );
    }
    return nextState;
  }

  function addInvestmentSnapshot(state, input) {
    const summary = computeSummary(state);
    const date = (input && input.date) || todayISO();
    const hasCustomTotal = input && input.total !== undefined && input.total !== '' && input.total !== null;
    const bonds = input && input.bonds !== undefined ? roundMoney(input.bonds) : summary.totalBonds;
    const etfs = input && input.etfs !== undefined ? roundMoney(input.etfs) : summary.totalEtfs;
    const stocks = input && input.stocks !== undefined ? roundMoney(input.stocks) : summary.totalStocks;
    const commodities = input && input.commodities !== undefined ? roundMoney(input.commodities) : summary.totalCommodities;
    const total = hasCustomTotal ? roundMoney(input.total) : roundMoney(bonds + etfs + stocks + commodities);
    if (!Number.isFinite(total) || total < 0) {
      throw new Error('Snapshot total must be zero or positive.');
    }

    const existingIdx = (state.investments.snapshots || []).findIndex((s) => s.date === date);
    const nextSnap = {
      id: existingIdx >= 0 ? state.investments.snapshots[existingIdx].id : createId('snap'),
      date,
      bonds: hasCustomTotal ? 0 : bonds,
      etfs: hasCustomTotal ? 0 : etfs,
      stocks: hasCustomTotal ? 0 : stocks,
      commodities: hasCustomTotal ? 0 : commodities,
      total,
      note: String((input && input.note) || '').trim().slice(0, 100)
    };

    const snapshots = (state.investments.snapshots || []).slice();
    if (existingIdx >= 0) {
      snapshots[existingIdx] = nextSnap;
    } else {
      snapshots.push(nextSnap);
    }

    return {
      ...state,
      investments: {
        ...state.investments,
        snapshots
      }
    };
  }

  function deleteInvestmentSnapshot(state, id) {
    return {
      ...state,
      investments: {
        ...state.investments,
        snapshots: (state.investments.snapshots || []).filter((s) => s.id !== id)
      }
    };
  }

  function createSampleState() {
    const today = todayISO();
    const d = new Date();
    const prevDate = (monthsAgo) => {
      const copy = new Date(d.getFullYear(), d.getMonth() - monthsAgo, 15);
      const y = copy.getFullYear();
      const m = String(copy.getMonth() + 1).padStart(2, '0');
      const day = String(copy.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };
    const ym = today.slice(0, 7);
    const prevYm = prevDate(1).slice(0, 7);

    return normalizeState({
      version: SCHEMA_VERSION,
      settings: {
        currency: 'SGD',
        deductInvestmentsFromBalance: false,
        theme: 'system'
      },
      balance: {
        baseAmount: 6500,
        incomes: [
          { id: createId('inc'), label: 'Monthly Salary', amount: 5200, date: `${ym}-01` },
          { id: createId('inc'), label: 'Freelance Advisory', amount: 850, date: `${ym}-08` }
        ]
      },
      expenses: [
        { id: createId('exp'), amount: 14.5, category: 'food', subcategory: 'meals', tag: 'personal', date: today, note: 'Hawker lunch & drink' },
        { id: createId('exp'), amount: 6.8, category: 'food', subcategory: 'snacks', tag: 'personal', date: today, note: 'Kopi & kaya toast' },
        { id: createId('exp'), amount: 142.3, category: 'shopping', subcategory: 'groceries', tag: 'family', date: `${ym}-12`, note: 'Weekly NTUC FairPrice run' },
        { id: createId('exp'), amount: 38.0, category: 'shopping', subcategory: 'books', tag: 'personal', date: `${ym}-10`, note: 'Design & investing books' },
        { id: createId('exp'), amount: 48.0, category: 'leisure', subcategory: 'movies', tag: 'family', date: `${ym}-09`, note: 'Weekend cinema tickets' },
        { id: createId('exp'), amount: 74.0, category: 'leisure', subcategory: 'friends', tag: 'personal', date: `${ym}-07`, note: 'Dinner hangout' },
        { id: createId('exp'), amount: 42.0, category: 'transport', subcategory: 'public', tag: 'personal', date: `${ym}-06`, note: 'MRT SimplyGo top-up' },
        { id: createId('exp'), amount: 65.5, category: 'transport', subcategory: 'private', tag: 'family', date: `${ym}-05`, note: 'Weekend Grab & petrol' },
        { id: createId('exp'), amount: 19.98, category: 'bills', subcategory: 'apple', tag: 'personal', date: `${ym}-04`, note: 'Apple One & iCloud+' },
        { id: createId('exp'), amount: 13.98, category: 'bills', subcategory: 'google', tag: 'family', date: `${ym}-03`, note: 'Google One 2TB family plan' },
        { id: createId('exp'), amount: 19.9, category: 'bills', subcategory: 'xbox', tag: 'personal', date: `${ym}-03`, note: 'Xbox Game Pass' },
        { id: createId('exp'), amount: 185.0, category: 'bills', subcategory: 'car', tag: 'family', date: `${ym}-02`, note: 'Parking & road tax reserve' },
        { id: createId('exp'), amount: 55.0, category: 'bills', subcategory: 'work', tag: 'personal', date: `${ym}-01`, note: 'Software & productivity tools' },
        { id: createId('exp'), amount: 135.0, category: 'shopping', subcategory: 'groceries', tag: 'family', date: `${prevYm}-18`, note: 'Household supplies' },
        { id: createId('exp'), amount: 24.0, category: 'food', subcategory: 'meals', tag: 'personal', date: `${prevYm}-12`, note: 'Dinner with colleagues' }
      ],
      investments: {
        bonds: [
          { id: createId('bond'), name: 'Singapore Savings Bond (SSB)', amount: 8000, yieldRate: 3.15, maturityDate: '2034-06-01', note: '10-year step-up' },
          { id: createId('bond'), name: '6-Month Singapore T-Bill', amount: 4000, yieldRate: 3.4, maturityDate: '2027-04-15', note: 'Cash reserve' }
        ],
        etfs: [
          {
            id: createId('etf'),
            name: 'Vanguard S&P 500 ETF',
            ticker: 'VOO',
            currentValue: 6420,
            funds: [
              { id: createId('fund'), label: 'Core S&P 500 Index Fund', amount: 4200, date: prevDate(2) },
              { id: createId('fund'), label: 'Monthly DCA', amount: 1500, date: `${ym}-01` }
            ]
          },
          {
            id: createId('etf'),
            name: 'Straits Times Index ETF',
            ticker: 'ES3',
            currentValue: 2980,
            funds: [
              { id: createId('fund'), label: 'SG Equity Core Fund', amount: 2800, date: prevDate(1) }
            ]
          }
        ],
        stocks: [
          { id: createId('stk'), company: 'DBS Group Holdings', ticker: 'D05', shares: 120, pricePerShare: 41.5, buyPrice: 36.2, date: prevDate(3), note: 'Dividend core' },
          { id: createId('stk'), company: 'Apple Inc.', ticker: 'AAPL', shares: 15, pricePerShare: 298.0, buyPrice: 255.0, date: prevDate(2), note: 'US tech hold' }
        ],
        commodities: [
          { id: createId('cmd'), name: 'Gold Bullion', unit: 'oz', quantity: 1.5, pricePerUnit: 3520, buyPrice: 3180, date: prevDate(2), note: 'Inflation hedge' }
        ],
        snapshots: [
          { id: createId('snap'), date: prevDate(3), bonds: 8000, etfs: 4200, stocks: 6100, commodities: 0, total: 18300, note: 'Q3 baseline' },
          { id: createId('snap'), date: prevDate(2), bonds: 10000, etfs: 5700, stocks: 7200, commodities: 4770, total: 27670, note: 'Added T-Bills, AAPL & Gold' },
          { id: createId('snap'), date: prevDate(1), bonds: 12000, etfs: 7500, stocks: 8400, commodities: 5040, total: 32940, note: 'Added ES3' },
          { id: createId('snap'), date: today, bonds: 12000, etfs: 9400, stocks: 9450, commodities: 5280, total: 36130, note: 'Current portfolio' }
        ]
      }
    });
  }

  function loadFromStorage(storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return createEmptyState();
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) return createEmptyState();
      return normalizeState(JSON.parse(raw));
    } catch (_err) {
      return createEmptyState();
    }
  }

  function saveToStorage(state, storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return false;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function exportExpensesCsv(expenses) {
    const escape = (val) => {
      const str = String(val === undefined || val === null ? '' : val);
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const rows = [['Date', 'Category', 'Subcategory', 'Tag', 'Amount', 'Note']];
    for (const exp of expenses) {
      rows.push([exp.date, exp.category, exp.subcategory, exp.tag, exp.amount.toFixed(2), exp.note]);
    }
    return rows.map((r) => r.map(escape).join(',')).join('\n');
  }

  return {
    STORAGE_KEY,
    SCHEMA_VERSION,
    EXPENSE_CATEGORIES,
    EXPENSE_TAGS,
    CURRENCIES,
    DEFAULT_FX_RATES,
    todayISO,
    roundMoney,
    getCurrencyInfo,
    getExchangeRate,
    convertAmount,
    updateFxRates,
    formatCurrency,
    createEmptyState,
    createSampleState,
    normalizeState,
    getAllCategories,
    getCategory,
    getSubcategoriesForCategory,
    getAllTags,
    getSubcategoryLabel,
    getTagInfo,
    isValidCategorySubcategory,
    isValidTag,
    addCustomCategory,
    deleteCustomCategory,
    addCustomSubcategory,
    deleteCustomSubcategory,
    addCustomTag,
    deleteCustomTag,
    getEtfTopUpsTotal,
    getEtfTotal,
    getEtfCurrentValue,
    getStockTotal,
    getStockCostBasis,
    getCommodityTotal,
    getCommodityCostBasis,
    computeExpenseBreakdown,
    computeSummary,
    computeAnalysis,
    addExpense,
    updateExpense,
    deleteExpense,
    repeatExpense,
    resetExpensesCounter,
    clearExpensesCounterReset,
    addBalanceAdjustment,
    deleteBalanceAdjustment,
    setBaseBalance,
    addIncome,
    deleteIncome,
    recordInvestmentTransfer,
    deleteInvestmentTransfer,
    addBond,
    deleteBond,
    sellBond,
    addEtf,
    setEtfCurrentValue,
    addEtfFund,
    topUpEtf,
    deleteEtfTopUp,
    withdrawEtf,
    deleteEtfFund,
    deleteEtf,
    sellEtf,
    addStock,
    updateStock,
    deleteStock,
    sellStock,
    addCommodity,
    updateCommodity,
    deleteCommodity,
    sellCommodity,
    addInvestmentSnapshot,
    deleteInvestmentSnapshot,
    loadFromStorage,
    saveToStorage,
    exportExpensesCsv
  };
}));
