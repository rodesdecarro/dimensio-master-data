import { attribute, type AppData, type Attribute, type DataRecord, type Values } from '../domain/types';

/**
 * Demo data ("Reset demo" in the header): Altora, a fictional food / pet / snacking group.
 *
 * Entity has three alternate hierarchies in its one Children list. They share the profit centers
 * (each profit center appears under one parent in each):
 *   Total Company (Segment) → global business unit → business unit (segment × country) → profit center
 *   Total Company (Geo)     → country total → country segment → profit center
 *   Total Company (Legal)   → company code → profit center
 * Entities reference Entity Type, Segment, Entity Class, Country (→ Region, local Currency) and Currency.
 *
 * Country is inherited down Children too: country totals, business units and company codes set it; country
 * segments and profit centers inherit it (their parents always agree). Totals and GBUs have no country.
 *
 * Currency is inherited down Children: it is only stored where it changes. The three Total Company roots say USD
 * (the GBUs and the US entities inherit it); country totals, business units and company codes outside the US
 * set their local currency; country segments and profit centers inherit. One deliberate conflict: company code
 * CH01 (a Swiss holding) works in USD while its country and business unit say CHF, so its profit centers' parents
 * disagree. The Treasury Center settles it with its own value (USD); Brands & IP is left in conflict to show it.
 *
 * An entity's ID is coloured by its type (the template compares the reference by the type's Code), and its form starts
 * Currency on a new row. Currency Rate has a key of two attributes: Currency + Rate Type.
 *
 * The unit tests use their own fixed data (testFixture.ts), so this can change freely.
 */

const ts = '2026-11-26T00:00:00.000Z';
const rec = (id: string, dimensionId: string, values: Values): DataRecord => ({ id, dimensionId, values, createdAt: ts, updatedAt: ts });
const attr = (id: string, key: string, label: string, dataType: Attribute['dataType'], order: number, extra: Partial<Attribute> = {}): Attribute =>
  attribute({ id, key, label, dataType, order, ...extra });
/** the "Code" attribute that identifies a record (business key) */
const codeAttr = (id: string, order: number, maxLength: number, pattern: string): Attribute =>
  attr(id, 'Code', 'Code', 'string', order, { isKey: true, constraints: { maxLength, pattern }, width: '1/4' });
const nameAttr = (id: string, order: number): Attribute =>
  attr(id, 'Name', 'Name', 'string', order, { required: true, constraints: { maxLength: 100 }, width: '1/2' });
const ref = (id: string, key: string, label: string, target: string, order: number, extra: Partial<Attribute> = {}): Attribute =>
  attr(id, key, label, 'reference', order, { reference: { targetDimensionId: target }, width: '1/3', ...extra });

// ---------- reference tables ----------

// code, name, symbol, decimals
const CURRENCIES: [string, string, string, number][] = [
  ['USD', 'US dollar', '$', 2],
  ['EUR', 'Euro', '€', 2],
  ['GBP', 'Pound sterling', '£', 2],
  ['CHF', 'Swiss franc', 'CHF', 2],
  ['CAD', 'Canadian dollar', 'C$', 2],
  ['MXN', 'Mexican peso', 'MX$', 2],
  ['BRL', 'Brazilian real', 'R$', 2],
  ['PLN', 'Polish złoty', 'zł', 2],
  ['CNY', 'Chinese yuan', '¥', 2],
  ['AUD', 'Australian dollar', 'A$', 2],
  ['JPY', 'Japanese yen', '¥', 0],
];
// group currency (USD) per unit of each currency, average rate; closing and budget rates are derived below
const USD_PER_UNIT: Record<string, number> = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  CHF: 1.12,
  CAD: 0.73,
  MXN: 0.055,
  BRL: 0.19,
  PLN: 0.25,
  CNY: 0.14,
  AUD: 0.66,
  JPY: 0.0067,
};
// code, name, factor applied to the average rate
const RATE_TYPES: [string, string, number][] = [
  ['AVG', 'Average', 1],
  ['END', 'Closing', 1.01],
  ['PLAN', 'Budget', 0.98],
];
const REGIONS: [string, string][] = [
  ['NA', 'North America'],
  ['LATAM', 'Latin America'],
  ['EUR', 'Europe'],
  ['APAC', 'Asia Pacific'],
];
// ISO code, name, region, local currency
const COUNTRIES: [string, string, string, string][] = [
  ['US', 'United States', 'NA', 'USD'],
  ['CA', 'Canada', 'NA', 'CAD'],
  ['MX', 'Mexico', 'LATAM', 'MXN'],
  ['BR', 'Brazil', 'LATAM', 'BRL'],
  ['GB', 'United Kingdom', 'EUR', 'GBP'],
  ['FR', 'France', 'EUR', 'EUR'],
  ['DE', 'Germany', 'EUR', 'EUR'],
  ['IT', 'Italy', 'EUR', 'EUR'],
  ['PL', 'Poland', 'EUR', 'PLN'],
  ['CH', 'Switzerland', 'EUR', 'CHF'],
  ['CN', 'China', 'APAC', 'CNY'],
  ['AU', 'Australia', 'APAC', 'AUD'],
];
const SEGMENTS: [string, string][] = [
  ['FOOD', 'Food'],
  ['PET', 'Pet'],
  ['SNACK', 'Snacking'],
  ['CORP', 'Corporate'],
];
// code, name, data input (only profit centers take data; everything else is a total)
const ENTITY_TYPES: [string, string, boolean][] = [
  ['TOTAL', 'Total company', false],
  ['GBU', 'Global business unit', false],
  ['BU', 'Business unit', false],
  ['CTRY', 'Country total', false],
  ['CSEG', 'Country segment', false],
  ['CC', 'Company code', false],
  ['PC', 'Profit center', true],
];
const ENTITY_CLASSES: [string, string][] = [
  ['MKT', 'Market'],
  ['FAC', 'Factory'],
  ['VET', 'Vet'],
  ['CORP', 'Corporate'],
];

const countryOf = (iso: string) => COUNTRIES.find((c) => c[0] === iso)!;
const segmentName = (code: string) => SEGMENTS.find((s) => s[0] === code)![1];

// ---------- profit centers: the shared leaves of all three entity hierarchies ----------

interface ProfitCenter {
  country: string;
  segment: string;
  cls: string;
  name: string;
  suffix?: string; // id suffix when the class isn't unique within the country segment
  inactive?: boolean;
  currency?: string; // own currency (normally inherited)
}
const PCS: ProfitCenter[] = [
  { country: 'US', segment: 'FOOD', cls: 'MKT', name: 'Food US – Market' },
  { country: 'US', segment: 'FOOD', cls: 'FAC', name: 'Food US – Chicago Plant' },
  { country: 'MX', segment: 'FOOD', cls: 'MKT', name: 'Food Mexico – Market' },
  { country: 'MX', segment: 'FOOD', cls: 'FAC', name: 'Food Mexico – Monterrey Plant' },
  { country: 'BR', segment: 'FOOD', cls: 'MKT', name: 'Food Brazil – Market' },
  { country: 'FR', segment: 'FOOD', cls: 'MKT', name: 'Food France – Market' },
  { country: 'FR', segment: 'FOOD', cls: 'FAC', name: 'Food France – Lyon Plant' },
  { country: 'DE', segment: 'FOOD', cls: 'MKT', name: 'Food Germany – Market' },
  { country: 'DE', segment: 'FOOD', cls: 'FAC', name: 'Food Germany – Hamburg Plant (sold)', inactive: true },
  { country: 'US', segment: 'PET', cls: 'MKT', name: 'Pet US – Market' },
  { country: 'US', segment: 'PET', cls: 'FAC', name: 'Pet US – Kansas City Plant' },
  { country: 'US', segment: 'PET', cls: 'VET', name: 'Pet US – Vet Clinics' },
  { country: 'CA', segment: 'PET', cls: 'MKT', name: 'Pet Canada – Market' },
  { country: 'GB', segment: 'PET', cls: 'MKT', name: 'Pet UK – Market' },
  { country: 'GB', segment: 'PET', cls: 'VET', name: 'Pet UK – Vet Clinics' },
  { country: 'FR', segment: 'PET', cls: 'MKT', name: 'Pet France – Market' },
  { country: 'AU', segment: 'PET', cls: 'MKT', name: 'Pet Australia – Market' },
  { country: 'AU', segment: 'PET', cls: 'FAC', name: 'Pet Australia – Sydney Plant (closed)', inactive: true },
  { country: 'US', segment: 'SNACK', cls: 'MKT', name: 'Snacking US – Market' },
  { country: 'US', segment: 'SNACK', cls: 'FAC', name: 'Snacking US – Pennsylvania Plant' },
  { country: 'GB', segment: 'SNACK', cls: 'MKT', name: 'Snacking UK – Market' },
  { country: 'GB', segment: 'SNACK', cls: 'FAC', name: 'Snacking UK – Birmingham Plant' },
  { country: 'DE', segment: 'SNACK', cls: 'MKT', name: 'Snacking Germany – Market' },
  { country: 'IT', segment: 'SNACK', cls: 'MKT', name: 'Snacking Italy – Market' },
  { country: 'IT', segment: 'SNACK', cls: 'FAC', name: 'Snacking Italy – Bologna Plant' },
  { country: 'PL', segment: 'SNACK', cls: 'FAC', name: 'Snacking Poland – Wrocław Plant' },
  { country: 'CN', segment: 'SNACK', cls: 'MKT', name: 'Snacking China – Market' },
  { country: 'CN', segment: 'SNACK', cls: 'FAC', name: 'Snacking China – Shanghai Plant' },
  { country: 'US', segment: 'CORP', cls: 'CORP', suffix: 'HQ', name: 'Corporate US – Global Headquarters' },
  { country: 'CH', segment: 'CORP', cls: 'CORP', suffix: 'TRS', name: 'Corporate Switzerland – Treasury Center', currency: 'USD' },
  { country: 'CH', segment: 'CORP', cls: 'CORP', suffix: 'IP', name: 'Corporate Switzerland – Brands & IP' },
];
const pcId = (p: ProfitCenter) => `PC_${p.country}_${p.segment}_${p.suffix ?? p.cls}`;

// company codes (legal entities); their profit centers make up Total Company (Legal). `currency` overrides the local one.
const COMPANY_CODES: { code: string; country: string; name: string; legal: string; pcs: string[]; currency?: string }[] = [
  {
    code: 'US01',
    country: 'US',
    name: 'Altora USA',
    legal: 'Altora USA Inc.',
    pcs: ['PC_US_FOOD_MKT', 'PC_US_FOOD_FAC', 'PC_US_PET_MKT', 'PC_US_PET_FAC', 'PC_US_SNACK_MKT', 'PC_US_SNACK_FAC', 'PC_US_CORP_HQ'],
  },
  { code: 'US02', country: 'US', name: 'Altora Veterinary Services', legal: 'Altora Veterinary Services LLC', pcs: ['PC_US_PET_VET'] },
  { code: 'CA01', country: 'CA', name: 'Altora Canada', legal: 'Altora Canada Ltd.', pcs: ['PC_CA_PET_MKT'] },
  { code: 'MX01', country: 'MX', name: 'Altora México', legal: 'Altora México S.A. de C.V.', pcs: ['PC_MX_FOOD_MKT', 'PC_MX_FOOD_FAC'] },
  { code: 'BR01', country: 'BR', name: 'Altora Brasil', legal: 'Altora Brasil Ltda.', pcs: ['PC_BR_FOOD_MKT'] },
  { code: 'GB01', country: 'GB', name: 'Altora UK', legal: 'Altora UK Ltd.', pcs: ['PC_GB_PET_MKT', 'PC_GB_SNACK_MKT', 'PC_GB_SNACK_FAC'] },
  { code: 'GB02', country: 'GB', name: 'Altora Vet Care UK', legal: 'Altora Vet Care UK Ltd.', pcs: ['PC_GB_PET_VET'] },
  { code: 'FR01', country: 'FR', name: 'Altora France', legal: 'Altora France SAS', pcs: ['PC_FR_FOOD_MKT', 'PC_FR_FOOD_FAC', 'PC_FR_PET_MKT'] },
  { code: 'DE01', country: 'DE', name: 'Altora Deutschland', legal: 'Altora Deutschland GmbH', pcs: ['PC_DE_FOOD_MKT', 'PC_DE_FOOD_FAC', 'PC_DE_SNACK_MKT'] },
  { code: 'IT01', country: 'IT', name: 'Altora Italia', legal: 'Altora Italia S.r.l.', pcs: ['PC_IT_SNACK_MKT', 'PC_IT_SNACK_FAC'] },
  { code: 'PL01', country: 'PL', name: 'Altora Polska', legal: 'Altora Polska Sp. z o.o.', pcs: ['PC_PL_SNACK_FAC'] },
  { code: 'CH01', country: 'CH', name: 'Altora International', legal: 'Altora International AG', pcs: ['PC_CH_CORP_TRS', 'PC_CH_CORP_IP'], currency: 'USD' },
  { code: 'CN01', country: 'CN', name: 'Altora Shanghai', legal: 'Altora (Shanghai) Co., Ltd.', pcs: ['PC_CN_SNACK_MKT', 'PC_CN_SNACK_FAC'] },
  { code: 'AU01', country: 'AU', name: 'Altora Australia', legal: 'Altora Australia Pty Ltd', pcs: ['PC_AU_PET_MKT', 'PC_AU_PET_FAC'] },
];

// ---------- entity records ----------

const GROUP_CURRENCY = 'USD'; // set on the three Total Company roots; everything below inherits it unless it sets its own
/** a country's currency when it differs from what the entity inherits from the group (US entities just inherit USD) */
const localCurrency = (iso: string) => (countryOf(iso)[3] === GROUP_CURRENCY ? undefined : countryOf(iso)[3]);
const eid = (id: string) => `rec_ent_${id}`;
const unique = <T>(xs: T[]) => [...new Set(xs)];

interface EntityValues {
  segment?: string;
  country?: string;
  cls?: string;
  legal?: string;
  inactive?: boolean;
  /** stored currency; omit to inherit it from the parents */
  currency?: string;
  children?: string[];
}
function entity(id: string, name: string, type: string, v: EntityValues = {}): DataRecord {
  return rec(eid(id), 'dim_entity', {
    att_ent_id: id,
    att_ent_name: name,
    att_ent_active: !v.inactive,
    att_ent_type: `rec_et_${type}`,
    att_ent_segment: v.segment ? `rec_seg_${v.segment}` : null,
    att_ent_class: v.cls ? `rec_ecl_${v.cls}` : null,
    att_ent_country: v.country ? `rec_cty_${v.country}` : null,
    att_ent_currency: v.currency ? `rec_cur_${v.currency}` : null,
    att_ent_legal: v.legal ?? null,
    att_ent_children: (v.children ?? []).map((child, i) => ({ att_ent_ch_entity: eid(child), att_ent_ch_order: i + 1 })),
  });
}

const segmentCountries = (seg: string) => COUNTRIES.map((c) => c[0]).filter((iso) => PCS.some((p) => p.segment === seg && p.country === iso));
const countrySegments = (iso: string) => SEGMENTS.map((s) => s[0]).filter((seg) => PCS.some((p) => p.segment === seg && p.country === iso));
const usedCountries = unique(COUNTRIES.map((c) => c[0]).filter((iso) => PCS.some((p) => p.country === iso)));
const pcsOf = (seg: string, iso: string) => PCS.filter((p) => p.segment === seg && p.country === iso).map(pcId);

const entityRecords: DataRecord[] = [
  // Total Company (Segment) → GBU → BU (segment × country) → profit centers
  entity('TOT_SEG', 'Total Company (Segment)', 'TOTAL', { currency: GROUP_CURRENCY, children: SEGMENTS.map(([s]) => `GBU_${s}`) }),
  ...SEGMENTS.flatMap(([seg, segName]) => [
    entity(`GBU_${seg}`, `Global ${segName}`, 'GBU', { segment: seg, children: segmentCountries(seg).map((c) => `BU_${seg}_${c}`) }),
    ...segmentCountries(seg).map((c) =>
      entity(`BU_${seg}_${c}`, `${segName} ${countryOf(c)[1]}`, 'BU', { segment: seg, country: c, currency: localCurrency(c), children: pcsOf(seg, c) }),
    ),
  ]),
  // Total Company (Geo) → country total → country segment → profit centers
  entity('TOT_GEO', 'Total Company (Geo)', 'TOTAL', { currency: GROUP_CURRENCY, children: usedCountries.map((c) => `CT_${c}`) }),
  ...usedCountries.flatMap((c) => [
    entity(`CT_${c}`, `Total ${countryOf(c)[1]}`, 'CTRY', { country: c, currency: localCurrency(c), children: countrySegments(c).map((s) => `CS_${c}_${s}`) }),
    ...countrySegments(c).map((s) => entity(`CS_${c}_${s}`, `${countryOf(c)[1]} – ${segmentName(s)}`, 'CSEG', { segment: s, children: pcsOf(s, c) })),
  ]),
  // Total Company (Legal) → company code → profit centers
  entity('TOT_LEG', 'Total Company (Legal)', 'TOTAL', { currency: GROUP_CURRENCY, children: COMPANY_CODES.map((cc) => `CC_${cc.code}`) }),
  ...COMPANY_CODES.map((cc) =>
    entity(`CC_${cc.code}`, `${cc.code} ${cc.name}`, 'CC', {
      country: cc.country,
      legal: cc.legal,
      currency: cc.currency ?? localCurrency(cc.country),
      children: cc.pcs,
    }),
  ),
  // the shared leaves
  ...PCS.map((p) => entity(pcId(p), p.name, 'PC', { segment: p.segment, cls: p.cls, inactive: p.inactive, currency: p.currency })),
];

export const seedData: AppData = {
  dimensions: [
    {
      id: 'dim_entity',
      key: 'Entity',
      label: 'Entity',
      description: 'Legal and management entities of the group, in segment, geographic and legal hierarchies.',
      // the ID is coloured by entity type: a reference compares by the key of the record it points to (the type's Code)
      displayTemplate:
        '{Name} [color={IFS(Type = "PC", "blue", Type = "CC", "teal", Type = "BU", "purple", Type = "CSEG", "orange", TRUE, "gray")}]({ID})[/color]' +
        '[color=red]{IF(Active, "", " inactive")}[/color]',
      sortBy: 'att_ent_id',
      attributes: [
        attr('att_ent_id', 'ID', 'ID', 'string', 1, { isKey: true, constraints: { maxLength: 20, pattern: '[A-Z0-9_]+' }, width: '1/4' }),
        nameAttr('att_ent_name', 2),
        attr('att_ent_active', 'Active', 'Active', 'boolean', 3, { width: '1/4' }),
        ref('att_ent_type', 'Type', 'Entity type', 'dim_entity_type', 4, { required: true, width: '1/4' }),
        ref('att_ent_segment', 'Segment', 'Segment', 'dim_segment', 5, { width: '1/4' }),
        ref('att_ent_class', 'Class', 'Entity class', 'dim_entity_class', 6, { width: '1/4' }),
        // starts a new row even though it would fit next to Class: currency, country and legal name belong together
        ref('att_ent_currency', 'Currency', 'Currency', 'dim_currency', 7, {
          required: true,
          width: '1/4',
          newLine: true,
          inherit: { listId: 'att_ent_children', fieldId: 'att_ent_ch_entity' }, // set where it changes; children inherit
        }),
        ref('att_ent_country', 'Country', 'Country', 'dim_country', 8, {
          width: '1/4',
          inherit: { listId: 'att_ent_children', fieldId: 'att_ent_ch_entity' },
        }),
        attr('att_ent_legal', 'Legal_Name', 'Legal name', 'string', 9, { constraints: { maxLength: 120 }, width: '1/2', showInGrid: false }),
        attr('att_ent_children', 'Children', 'Children', 'list', 10, {
          list: {
            sortBy: 'att_ent_ch_order',
            displayTemplate: '{Child_Entity}',
            fields: [
              attr('att_ent_ch_entity', 'Child_Entity', 'Entity', 'reference', 1, {
                required: true,
                unique: true,
                reference: { targetDimensionId: 'dim_entity' },
              }),
              attr('att_ent_ch_order', 'Order', 'Order', 'integer', 2, { required: true, unique: true, constraints: { min: 1 } }),
            ],
          },
        }),
      ],
    },
    {
      id: 'dim_entity_type',
      key: 'EntityType',
      label: 'Entity Type',
      description: 'Level of an entity in its hierarchy.',
      displayTemplate: '{Name}',
      sortBy: 'att_et_order',
      attributes: [
        codeAttr('att_et_code', 1, 10, '[A-Z]+'),
        nameAttr('att_et_name', 2),
        attr('att_et_order', 'Order', 'Order', 'integer', 3, { required: true, unique: true, constraints: { min: 1 }, width: '1/4' }),
        attr('att_et_input', 'Data_Input', 'Data input', 'boolean', 4, { width: '1/4' }),
      ],
    },
    {
      id: 'dim_entity_class',
      key: 'EntityClass',
      label: 'Entity Class',
      description: 'What a profit center does.',
      displayTemplate: '{Name}',
      sortBy: 'att_ecl_code',
      attributes: [codeAttr('att_ecl_code', 1, 10, '[A-Z]+'), nameAttr('att_ecl_name', 2)],
    },
    {
      id: 'dim_segment',
      key: 'Segment',
      label: 'Segment',
      description: 'Business segments of the group.',
      displayTemplate: '{Name}',
      sortBy: 'att_seg_order',
      attributes: [
        codeAttr('att_seg_code', 1, 10, '[A-Z]+'),
        nameAttr('att_seg_name', 2),
        attr('att_seg_order', 'Order', 'Order', 'integer', 3, { required: true, unique: true, constraints: { min: 1 }, width: '1/4' }),
      ],
    },
    {
      id: 'dim_country',
      key: 'Country',
      label: 'Country',
      description: 'Countries with their region and local currency.',
      displayTemplate: '{Name} [color=gray]({Code})[/color]',
      sortBy: 'att_cty_name',
      attributes: [
        codeAttr('att_cty_code', 1, 2, '[A-Z]{2}'),
        nameAttr('att_cty_name', 2),
        ref('att_cty_region', 'Region', 'Region', 'dim_region', 3, { required: true, width: '1/2' }),
        ref('att_cty_currency', 'Currency', 'Local currency', 'dim_currency', 4, { required: true, width: '1/2' }),
      ],
    },
    {
      id: 'dim_region',
      key: 'Region',
      label: 'Region',
      description: 'Geographic regions.',
      displayTemplate: '{Name}',
      sortBy: 'att_reg_code',
      attributes: [codeAttr('att_reg_code', 1, 10, '[A-Z]+'), nameAttr('att_reg_name', 2)],
    },
    {
      id: 'dim_currency',
      key: 'Currency',
      label: 'Currency',
      description: 'Currencies (ISO 4217).',
      displayTemplate: '{Code} [color=gray]{Name}[/color]',
      sortBy: 'att_cur_code',
      attributes: [
        codeAttr('att_cur_code', 1, 3, '[A-Z]{3}'),
        nameAttr('att_cur_name', 2),
        attr('att_cur_symbol', 'Symbol', 'Symbol', 'string', 3, { constraints: { maxLength: 5 }, width: '1/4' }),
        attr('att_cur_dec', 'Decimals', 'Decimals', 'integer', 4, { required: true, constraints: { min: 0, max: 4 }, width: '1/4' }),
      ],
    },
    {
      id: 'dim_rate_type',
      key: 'RateType',
      label: 'Rate Type',
      description: 'Kinds of exchange rate.',
      displayTemplate: '{Name}',
      sortBy: 'att_rt_code',
      attributes: [codeAttr('att_rt_code', 1, 10, '[A-Z]+'), nameAttr('att_rt_name', 2)],
    },
    {
      id: 'dim_currency_rate',
      key: 'CurrencyRate',
      label: 'Currency Rate',
      description: 'Exchange rates to the group currency (USD): one per currency and rate type.',
      displayTemplate: '{Currency} · {Rate_Type} [color=gray]({Rate})[/color]',
      sortBy: 'att_cr_cur',
      attributes: [
        // a key of two attributes: each currency has several rates, each rate type several currencies, but one of each pair
        ref('att_cr_cur', 'Currency', 'Currency', 'dim_currency', 1, { isKey: true, width: '1/4' }),
        ref('att_cr_type', 'Rate_Type', 'Rate type', 'dim_rate_type', 2, { isKey: true, width: '1/4' }),
        attr('att_cr_rate', 'Rate', 'USD per unit', 'decimal', 3, { required: true, constraints: { min: 0, decimals: 6 }, width: '1/4' }),
      ],
    },
    {
      id: 'dim_status',
      key: 'WorkflowStatus',
      label: 'Workflow Status',
      description: 'Statuses of the document approval workflow.',
      displayTemplate: '{Name} [color=gray]({Code})[/color]',
      sortBy: 'att_ws_step',
      attributes: [
        attribute({ id: 'att_ws_code', key: 'Code', dataType: 'string', isKey: true, constraints: { maxLength: 20, pattern: '[A-Z_]+' }, order: 1 }),
        attribute({ id: 'att_ws_name', key: 'Name', dataType: 'string', required: true, constraints: { maxLength: 60 }, order: 2 }),
        attribute({ id: 'att_ws_step', key: 'Step', dataType: 'integer', required: true, constraints: { min: 1 }, order: 3 }),
        attribute({ id: 'att_ws_final', key: 'Final', dataType: 'boolean', order: 4 }),
        attribute({
          id: 'att_ws_trans',
          key: 'Transitions',
          dataType: 'list',
          order: 5,
          list: {
            sortBy: 'att_ws_tr_order',
            displayTemplate: '[i]{Action}[/i] → {To_Status}',
            fields: [
              attribute({ id: 'att_ws_tr_order', key: 'Order', dataType: 'integer', required: true, unique: true, constraints: { min: 1 }, order: 1 }),
              attribute({ id: 'att_ws_tr_action', key: 'Action', dataType: 'string', required: true, unique: true, constraints: { maxLength: 40 }, order: 2 }),
              attribute({
                id: 'att_ws_tr_to',
                key: 'To_Status',
                label: 'To status',
                dataType: 'reference',
                required: true,
                unique: true,
                order: 3,
                reference: { targetDimensionId: 'dim_status', allowCycles: true }, // a graph: going back is fine
              }),
            ],
          },
        }),
      ],
    },
    {
      id: 'dim_account',
      key: 'Account',
      label: 'Account',
      description: 'Chart of accounts and how each total is calculated.',
      displayTemplate: '{Name} [color=gray]({Code})[/color]',
      sortBy: 'att_a_code',
      attributes: [
        attribute({ id: 'att_a_code', key: 'Code', dataType: 'string', isKey: true, constraints: { maxLength: 20 }, order: 1, width: '1/2' }),
        attribute({ id: 'att_a_name', key: 'Name', dataType: 'string', required: true, constraints: { maxLength: 100 }, order: 2, width: '1/2' }),
        attribute({
          id: 'att_a_children',
          key: 'Children',
          dataType: 'list',
          order: 3,
          list: {
            sortBy: 'att_a_ch_order',
            // (+) / (-) / (x0.7) in green or red, then the account with its own template
            displayTemplate:
              '[color={IF(Multiplier < 0, "red", "green")}]{IF(Multiplier = 1, "(+)", IF(Multiplier = -1, "(-)", "(x" & Multiplier & ")"))}[/color] {Child_Account}',
            fields: [
              attribute({
                id: 'att_a_ch_account',
                key: 'Child_Account',
                label: 'Account',
                dataType: 'reference',
                required: true,
                unique: true,
                order: 1,
                reference: { targetDimensionId: 'dim_account' },
              }),
              attribute({ id: 'att_a_ch_order', key: 'Order', dataType: 'integer', required: true, unique: true, constraints: { min: 1 }, order: 2 }),
              attribute({ id: 'att_a_ch_mult', key: 'Multiplier', dataType: 'decimal', required: true, constraints: { decimals: 4 }, order: 3 }),
            ],
          },
        }),
      ],
    },
  ],
  records: [
    ...CURRENCIES.map(([code, name, symbol, dec]) =>
      rec(`rec_cur_${code}`, 'dim_currency', { att_cur_code: code, att_cur_name: name, att_cur_symbol: symbol, att_cur_dec: dec }),
    ),
    ...RATE_TYPES.map(([code, name]) => rec(`rec_rt_${code}`, 'dim_rate_type', { att_rt_code: code, att_rt_name: name })),
    ...CURRENCIES.flatMap(([code]) =>
      RATE_TYPES.map(([type, , factor]) =>
        rec(`rec_cr_${code}_${type}`, 'dim_currency_rate', {
          att_cr_cur: `rec_cur_${code}`,
          att_cr_type: `rec_rt_${type}`,
          att_cr_rate: Number((USD_PER_UNIT[code] * factor).toPrecision(4)),
        }),
      ),
    ),
    ...REGIONS.map(([code, name]) => rec(`rec_reg_${code}`, 'dim_region', { att_reg_code: code, att_reg_name: name })),
    ...COUNTRIES.map(([code, name, region, cur]) =>
      rec(`rec_cty_${code}`, 'dim_country', {
        att_cty_code: code,
        att_cty_name: name,
        att_cty_region: `rec_reg_${region}`,
        att_cty_currency: `rec_cur_${cur}`,
      }),
    ),
    ...SEGMENTS.map(([code, name], i) => rec(`rec_seg_${code}`, 'dim_segment', { att_seg_code: code, att_seg_name: name, att_seg_order: i + 1 })),
    ...ENTITY_TYPES.map(([code, name, input], i) =>
      rec(`rec_et_${code}`, 'dim_entity_type', { att_et_code: code, att_et_name: name, att_et_order: i + 1, att_et_input: input }),
    ),
    ...ENTITY_CLASSES.map(([code, name]) => rec(`rec_ecl_${code}`, 'dim_entity_class', { att_ecl_code: code, att_ecl_name: name })),
    ...entityRecords,
    // Accounts (a calculated hierarchy with multipliers) and a workflow (a graph where loops are allowed)
    rec('rec_a_1', 'dim_account', { att_a_code: '4000', att_a_name: 'Revenue' }),
    rec('rec_a_2', 'dim_account', { att_a_code: '5000', att_a_name: 'Cost of goods sold' }),
    rec('rec_a_4', 'dim_account', { att_a_code: '7100', att_a_name: 'Income from associates' }),
    rec('rec_a_9', 'dim_account', {
      att_a_code: 'NI',
      att_a_name: 'Net income',
      att_a_children: [{ att_a_ch_account: 'rec_a_5', att_a_ch_order: 1, att_a_ch_mult: 1 }],
    }),
    rec('rec_a_5', 'dim_account', {
      att_a_code: 'EBIT',
      att_a_name: 'Operating result',
      att_a_children: [
        { att_a_ch_account: 'rec_a_3', att_a_ch_order: 1, att_a_ch_mult: 1 },
        { att_a_ch_account: 'rec_a_6', att_a_ch_order: 2, att_a_ch_mult: -1 },
      ],
    }),
    rec('rec_a_6', 'dim_account', {
      att_a_code: '6000',
      att_a_name: 'Operating expenses',
      att_a_children: [
        { att_a_ch_account: 'rec_a_7', att_a_ch_order: 1, att_a_ch_mult: 1 },
        { att_a_ch_account: 'rec_a_8', att_a_ch_order: 2, att_a_ch_mult: 1 },
      ],
    }),
    // Workflow: Draft → Submitted → In review → Approved → Paid, with ways back to Draft (loops are allowed here)
    rec('rec_ws_1', 'dim_status', {
      att_ws_code: 'DRAFT',
      att_ws_name: 'Draft',
      att_ws_step: 1,
      att_ws_final: false,
      att_ws_trans: [
        { att_ws_tr_order: 1, att_ws_tr_action: 'Submit', att_ws_tr_to: 'rec_ws_2' },
        { att_ws_tr_order: 2, att_ws_tr_action: 'Cancel', att_ws_tr_to: 'rec_ws_7' },
      ],
    }),
    rec('rec_ws_2', 'dim_status', {
      att_ws_code: 'SUBMITTED',
      att_ws_name: 'Submitted',
      att_ws_step: 2,
      att_ws_final: false,
      att_ws_trans: [
        { att_ws_tr_order: 1, att_ws_tr_action: 'Start review', att_ws_tr_to: 'rec_ws_3' },
        { att_ws_tr_order: 2, att_ws_tr_action: 'Withdraw', att_ws_tr_to: 'rec_ws_1' },
      ],
    }),
    rec('rec_ws_3', 'dim_status', {
      att_ws_code: 'IN_REVIEW',
      att_ws_name: 'In review',
      att_ws_step: 3,
      att_ws_final: false,
      att_ws_trans: [
        { att_ws_tr_order: 1, att_ws_tr_action: 'Approve', att_ws_tr_to: 'rec_ws_4' },
        { att_ws_tr_order: 2, att_ws_tr_action: 'Reject', att_ws_tr_to: 'rec_ws_5' },
        { att_ws_tr_order: 3, att_ws_tr_action: 'Request changes', att_ws_tr_to: 'rec_ws_1' },
      ],
    }),
    rec('rec_ws_4', 'dim_status', {
      att_ws_code: 'APPROVED',
      att_ws_name: 'Approved',
      att_ws_step: 4,
      att_ws_final: false,
      att_ws_trans: [{ att_ws_tr_order: 1, att_ws_tr_action: 'Pay', att_ws_tr_to: 'rec_ws_6' }],
    }),
    rec('rec_ws_5', 'dim_status', {
      att_ws_code: 'REJECTED',
      att_ws_name: 'Rejected',
      att_ws_step: 5,
      att_ws_final: false,
      att_ws_trans: [{ att_ws_tr_order: 1, att_ws_tr_action: 'Rework', att_ws_tr_to: 'rec_ws_1' }],
    }),
    rec('rec_ws_6', 'dim_status', { att_ws_code: 'PAID', att_ws_name: 'Paid', att_ws_step: 6, att_ws_final: true }),
    rec('rec_ws_7', 'dim_status', { att_ws_code: 'CANCELLED', att_ws_name: 'Cancelled', att_ws_step: 7, att_ws_final: true }),
    rec('rec_a_7', 'dim_account', { att_a_code: '6100', att_a_name: 'Personnel expenses' }),
    rec('rec_a_8', 'dim_account', { att_a_code: '6200', att_a_name: 'Rent and facilities' }),
    rec('rec_a_3', 'dim_account', {
      att_a_code: 'GP',
      att_a_name: 'Gross profit',
      att_a_children: [
        { att_a_ch_account: 'rec_a_1', att_a_ch_order: 1, att_a_ch_mult: 1 },
        { att_a_ch_account: 'rec_a_2', att_a_ch_order: 2, att_a_ch_mult: -1 },
        { att_a_ch_account: 'rec_a_4', att_a_ch_order: 3, att_a_ch_mult: 0.7 },
      ],
    }),
  ],
};
