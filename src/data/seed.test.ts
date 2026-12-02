import { describe, expect, it } from 'vitest';
import { buildHierarchy, findCycles, flattenTree, hierarchyOptions } from '../domain/hierarchy';
import { inheritanceOf } from '../domain/inheritance';
import { validateDimension } from '../domain/integrity';
import { renderRecord, renderRecordRich } from '../domain/template';
import { COLORS } from '../domain/templateLang';
import { makeLookup } from '../domain/dataIndex';
import { listItems } from '../domain/types';
import { validateRecord } from '../domain/validation';
import { seedData as data } from './seed';

const entityDim = data.dimensions.find((d) => d.id === 'dim_entity')!;
const entities = data.records.filter((r) => r.dimensionId === 'dim_entity');
const byCode = (id: string) => entities.find((r) => r.values.att_ent_id === id)!;
const ofType = (type: string) => entities.filter((r) => r.values.att_ent_type === `rec_et_${type}`);
const eid = (id: string) => byCode(id).id;

describe('demo data', () => {
  it('every dimension and record is valid, except the deliberate currency conflict', () => {
    for (const dim of data.dimensions) {
      expect(validateDimension(dim, data).errors, dim.key).toEqual([]);
      for (const r of data.records.filter((x) => x.dimensionId === dim.id)) {
        const errors = validateRecord(dim, r.values, data, r.id);
        if (r.id === 'rec_ent_PC_CH_CORP_IP') expect(Object.keys(errors)).toEqual(['att_ent_currency']);
        else expect(errors, `${dim.key} ${r.id}`).toEqual({});
      }
    }
  });

  it('every reference points to an existing record', () => {
    const ids = new Set(data.records.map((r) => r.id));
    for (const r of data.records)
      for (const v of Object.values(r.values)) {
        if (typeof v === 'string' && v.startsWith('rec_')) expect(ids.has(v), `${r.id} → ${v}`).toBe(true);
        for (const item of listItems(v))
          for (const iv of Object.values(item)) if (typeof iv === 'string' && iv.startsWith('rec_')) expect(ids.has(iv), `${r.id} → ${iv}`).toBe(true);
      }
  });

  it('Entity has three roots: Total Company (Geo), (Legal) and (Segment), without loops', () => {
    const [h] = hierarchyOptions(entityDim);
    const tree = buildHierarchy(data, 'dim_entity', h);
    expect(tree.map((n) => n.record.values.att_ent_name).sort()).toEqual(['Total Company (Geo)', 'Total Company (Legal)', 'Total Company (Segment)']);
    expect(findCycles(tree)).toEqual([]);
    // every entity is reachable from one of the roots
    expect(new Set(flattenTree(tree).map((x) => x.record.id)).size).toBe(entities.length);
  });

  it('each profit center rolls up exactly once per hierarchy: BU, country segment and company code', () => {
    const parents = new Map<string, string[]>();
    for (const r of entities)
      for (const item of listItems(r.values.att_ent_children))
        parents.set(item.att_ent_ch_entity as string, [...(parents.get(item.att_ent_ch_entity as string) ?? []), r.values.att_ent_type as string]);
    expect(ofType('PC').length).toBe(31);
    for (const pc of ofType('PC')) expect((parents.get(pc.id) ?? []).sort(), String(pc.values.att_ent_id)).toEqual(['rec_et_BU', 'rec_et_CC', 'rec_et_CSEG']);
  });

  it('shape: 4 GBUs (Food, Pet, Snacking, Corporate), BUs per country, company codes with legal names, inactive entities', () => {
    expect(ofType('GBU').map((r) => r.values.att_ent_name)).toEqual(['Global Food', 'Global Pet', 'Global Snacking', 'Global Corporate']);
    expect(ofType('BU').length).toBe(ofType('CSEG').length); // one BU and one country segment per segment × country
    expect(ofType('CC').every((r) => typeof r.values.att_ent_legal === 'string')).toBe(true);
    // Snacking has both factories and markets in several countries
    const snackPcs = ofType('PC').filter((r) => r.values.att_ent_segment === 'rec_seg_SNACK');
    const country = (r: (typeof entities)[number]) => makeLookup(data).values(r).att_ent_country; // inherited
    expect(new Set(snackPcs.filter((r) => r.values.att_ent_class === 'rec_ecl_FAC').map(country)).size).toBeGreaterThan(1);
    expect(new Set(snackPcs.filter((r) => r.values.att_ent_class === 'rec_ecl_MKT').map(country)).size).toBeGreaterThan(1);
    expect(entities.filter((r) => r.values.att_ent_active === false).length).toBe(2);
  });

  it('currency is inherited down Children and only stored where it changes', () => {
    const inh = inheritanceOf(data, entityDim);
    const cur = entityDim.attributes.find((a) => a.id === 'att_ent_currency')!;
    const resolve = (id: string) => inh.resolve(cur, byCode(id).values.att_ent_currency, byCode(id).id);
    // stored: the roots, and non-USD country totals / BUs / company codes
    expect(byCode('TOT_LEG').values.att_ent_currency).toBe('rec_cur_USD');
    expect(byCode('CC_GB01').values.att_ent_currency).toBe('rec_cur_GBP');
    expect(byCode('CT_US').values.att_ent_currency).toBeNull();
    expect(
      ofType('PC')
        .filter((r) => r.values.att_ent_currency)
        .map((r) => r.values.att_ent_id),
    ).toEqual(['PC_CH_CORP_TRS']);
    // inherited
    expect(resolve('GBU_PET')).toEqual({ kind: 'inherited', value: 'rec_cur_USD', sources: [eid('TOT_SEG')] });
    expect(resolve('CS_FR_PET')).toEqual({ kind: 'inherited', value: 'rec_cur_EUR', sources: [eid('CT_FR')] });
    const fr = resolve('PC_FR_FOOD_MKT'); // three parents (BU, country segment via country total, company code) agree
    expect(fr.kind === 'inherited' && [fr.value, [...fr.sources].sort()]).toEqual(['rec_cur_EUR', [eid('BU_FOOD_FR'), eid('CC_FR01'), eid('CT_FR')]]);
    expect(resolve('PC_US_PET_VET')).toMatchObject({ kind: 'inherited', value: 'rec_cur_USD' });
    // every profit center gets a currency, except the deliberate conflict
    for (const pc of ofType('PC'))
      if (pc.values.att_ent_id !== 'PC_CH_CORP_IP')
        expect(['own', 'inherited'], String(pc.values.att_ent_id)).toContain(resolve(String(pc.values.att_ent_id)).kind);
    // CH01 works in USD, its country and business unit in CHF: the Treasury Center settles it, Brands & IP doesn't
    expect(resolve('PC_CH_CORP_TRS')).toEqual({ kind: 'own', value: 'rec_cur_USD' });
    const ip = resolve('PC_CH_CORP_IP');
    expect(ip.kind === 'conflict' && ip.candidates.map((c) => c.value).sort()).toEqual(['rec_cur_CHF', 'rec_cur_USD']);
  });

  it('country is inherited: set on country totals, BUs and company codes; every profit center gets its own without conflict', () => {
    const inh = inheritanceOf(data, entityDim);
    const attr = entityDim.attributes.find((a) => a.id === 'att_ent_country')!;
    const resolve = (id: string) => inh.resolve(attr, byCode(id).values.att_ent_country, byCode(id).id);
    expect([...ofType('CTRY'), ...ofType('BU'), ...ofType('CC')].every((r) => typeof r.values.att_ent_country === 'string')).toBe(true);
    expect([...ofType('CSEG'), ...ofType('PC'), ...ofType('GBU'), ...ofType('TOTAL')].every((r) => r.values.att_ent_country === null)).toBe(true);
    expect(resolve('CS_IT_SNACK')).toEqual({ kind: 'inherited', value: 'rec_cty_IT', sources: [eid('CT_IT')] });
    const pl = resolve('PC_PL_SNACK_FAC'); // BU, country segment (via country total) and company code agree
    expect(pl.kind === 'inherited' && [pl.value, [...pl.sources].sort()]).toEqual(['rec_cty_PL', [eid('BU_SNACK_PL'), eid('CC_PL01'), eid('CT_PL')]]);
    for (const pc of ofType('PC')) expect(resolve(String(pc.values.att_ent_id)).kind, String(pc.values.att_ent_id)).toBe('inherited');
    expect(resolve('GBU_FOOD')).toEqual({ kind: 'none' });
  });

  it('entities show an inactive marker', () => {
    const lookup = makeLookup(data);
    expect(renderRecord(entityDim, byCode('PC_AU_PET_FAC'), lookup)).toBe('Pet Australia – Sydney Plant (closed) (PC_AU_PET_FAC) inactive');
    expect(renderRecord(entityDim, byCode('BU_PET_AU'), lookup)).toBe('Pet Australia (BU_PET_AU)');
  });

  it('entity IDs are coloured by entity type', () => {
    const lookup = makeLookup(data);
    const idColor = (code: string) => renderRecordRich(entityDim, byCode(code), lookup).find((seg) => seg.text === `(${code})`)?.color;
    expect(idColor('PC_FR_FOOD_MKT')).toBe(COLORS.blue);
    expect(idColor('CC_FR01')).toBe(COLORS.teal);
    expect(idColor('BU_FOOD_FR')).toBe(COLORS.purple);
    expect(idColor('CS_FR_FOOD')).toBe(COLORS.orange);
    expect(idColor('TOT_GEO')).toBe(COLORS.gray);
  });

  it('currency rates: one per currency and rate type (a key of two attributes)', () => {
    const rates = data.records.filter((r) => r.dimensionId === 'dim_currency_rate');
    const currencies = data.records.filter((r) => r.dimensionId === 'dim_currency');
    expect(rates.length).toBe(currencies.length * 3);
    expect(new Set(rates.map((r) => `${r.values.att_cr_cur}|${r.values.att_cr_type}`)).size).toBe(rates.length);
    const rateDim = data.dimensions.find((d) => d.id === 'dim_currency_rate')!;
    expect(rateDim.attributes.filter((a) => a.isKey).map((a) => a.key)).toEqual(['Currency', 'Rate_Type']);
    expect(
      renderRecord(
        rateDim,
        rates.find((r) => r.id === 'rec_cr_EUR_AVG')!,
        makeLookup(data),
      ),
    ).toBe('EUR Euro · Average (1.08)');
  });
});
