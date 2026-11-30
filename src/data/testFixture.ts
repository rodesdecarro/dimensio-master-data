import { attribute, type AppData, type DataRecord, type Values } from '../domain/types';

const ts = '2026-11-26T00:00:00.000Z';
const rec = (id: string, dimensionId: string, values: Values): DataRecord => ({ id, dimensionId, values, createdAt: ts, updatedAt: ts });

/** Fixed data for the unit tests (the earlier demo data). Kept separate so the demo in seed.ts can change freely. */
export const testData: AppData = {
  dimensions: [
    {
      id: 'dim_entity_category',
      key: 'EntityCategory',
      label: 'Entity Category',
      description: 'Classification of entities.',
      displayTemplate: '{Alias} ({ID})',
      sortBy: 'att_ec_id',
      attributes: [
        attribute({ id: 'att_ec_id', key: 'ID', dataType: 'integer', isKey: true, constraints: { min: 1 }, order: 1 }),
        attribute({ id: 'att_ec_alias', key: 'Alias', dataType: 'string', required: true, constraints: { maxLength: 100 }, order: 2 }),
      ],
    },
    {
      id: 'dim_entity',
      key: 'Entity',
      label: 'Entity',
      description: 'Legal entities of the group. "Children" builds the consolidation hierarchy.',
      displayTemplate: '{Alias} [color=gray]({ID})[/color]',
      sortBy: 'att_e_alias',
      attributes: [
        attribute({ id: 'att_e_id', key: 'ID', dataType: 'integer', isKey: true, constraints: { min: 1 }, order: 1, width: '1/4' }),
        attribute({ id: 'att_e_alias', key: 'Alias', dataType: 'string', required: true, constraints: { maxLength: 100 }, order: 2, width: '1/2' }),
        attribute({ id: 'att_e_short', key: 'Short_Alias', label: 'Short alias', dataType: 'string', constraints: { maxLength: 20 }, order: 3, width: '1/4' }),
        attribute({
          id: 'att_e_cat',
          key: 'Category',
          label: 'Entity category',
          dataType: 'reference',
          order: 4,
          reference: { targetDimensionId: 'dim_entity_category' },
        }),
        attribute({
          id: 'att_e_children',
          key: 'Children',
          dataType: 'list',
          order: 5,
          list: {
            sortBy: 'att_e_ch_order',
            displayTemplate: '{Child_Entity}',
            fields: [
              attribute({
                id: 'att_e_ch_entity',
                key: 'Child_Entity',
                label: 'Entity',
                dataType: 'reference',
                required: true,
                unique: true,
                order: 1,
                reference: { targetDimensionId: 'dim_entity' },
              }),
              attribute({ id: 'att_e_ch_order', key: 'Order', dataType: 'integer', required: true, unique: true, constraints: { min: 1 }, order: 2 }),
            ],
          },
        }),
        attribute({
          id: 'att_e_emails',
          key: 'Emails',
          dataType: 'list',
          order: 6,
          list: {
            fields: [
              attribute({
                id: 'att_e_em_email',
                key: 'Email',
                dataType: 'string',
                required: true,
                unique: true,
                order: 1,
                constraints: { maxLength: 254, pattern: '[^@\\s]+@[^@\\s]+\\.[^@\\s]+' },
              }),
            ],
          },
        }),
      ],
    },
    {
      id: 'dim_status',
      key: 'WorkflowStatus',
      label: 'Workflow Status',
      description: 'Document approval workflow. "Transitions" is a directed graph: going back (e.g. Rework → Draft) is allowed, so loops are valid.',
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
      description: 'Chart of accounts. "Children" defines how each account is calculated from others.',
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
    rec('rec_ec_1', 'dim_entity_category', { att_ec_id: 1, att_ec_alias: 'Holding' }),
    rec('rec_ec_2', 'dim_entity_category', { att_ec_id: 2, att_ec_alias: 'Operating company' }),
    rec('rec_ec_3', 'dim_entity_category', { att_ec_id: 3, att_ec_alias: 'Branch' }),
    rec('rec_e_1', 'dim_entity', { att_e_id: 1000, att_e_alias: 'Group Holding S.A.', att_e_short: 'GH', att_e_cat: 'rec_ec_1' }),
    rec('rec_e_2', 'dim_entity', { att_e_id: 1001, att_e_alias: 'Iberia Operations S.L.', att_e_short: 'IBOP', att_e_cat: 'rec_ec_2' }),
    rec('rec_e_3', 'dim_entity', { att_e_id: 1002, att_e_alias: 'Lisbon Branch', att_e_short: null, att_e_cat: 'rec_ec_3' }),
    rec('rec_e_4', 'dim_entity', {
      att_e_id: 1100,
      att_e_alias: 'Multisales Italy',
      att_e_short: 'MSIT',
      att_e_cat: null,
      att_e_children: [
        { att_e_ch_entity: 'rec_e_5', att_e_ch_order: 1 },
        { att_e_ch_entity: 'rec_e_6', att_e_ch_order: 2 },
        { att_e_ch_entity: 'rec_e_7', att_e_ch_order: 3 },
      ],
      att_e_emails: [{ att_e_em_email: 'finance@multisales.it' }, { att_e_em_email: 'controlling@multisales.it' }],
    }),
    rec('rec_e_5', 'dim_entity', { att_e_id: 1101, att_e_alias: 'Pet Nutrition Italy', att_e_short: 'PNIT', att_e_cat: 'rec_ec_2' }),
    rec('rec_e_6', 'dim_entity', {
      att_e_id: 1102,
      att_e_alias: 'Snacking Italy',
      att_e_short: 'SNIT',
      att_e_cat: 'rec_ec_2',
      att_e_children: [
        { att_e_ch_entity: 'rec_e_8', att_e_ch_order: 1 },
        { att_e_ch_entity: 'rec_e_11', att_e_ch_order: 2 },
        { att_e_ch_entity: 'rec_e_13', att_e_ch_order: 3 },
      ],
    }),
    rec('rec_e_7', 'dim_entity', { att_e_id: 1103, att_e_alias: 'Food Italy', att_e_short: 'FDIT', att_e_cat: 'rec_ec_2' }),
    // Snacking Italy branch: two sub-groups with their companies, plus a distribution branch
    rec('rec_e_8', 'dim_entity', {
      att_e_id: 1110,
      att_e_alias: 'Sweet Snacks Italy',
      att_e_short: 'SWIT',
      att_e_cat: 'rec_ec_2',
      att_e_children: [
        { att_e_ch_entity: 'rec_e_9', att_e_ch_order: 1 },
        { att_e_ch_entity: 'rec_e_10', att_e_ch_order: 2 },
      ],
    }),
    rec('rec_e_9', 'dim_entity', { att_e_id: 1111, att_e_alias: 'Biscotti Milano S.r.l.', att_e_short: 'BIMI', att_e_cat: 'rec_ec_2' }),
    rec('rec_e_10', 'dim_entity', { att_e_id: 1112, att_e_alias: 'Cioccolato Torino S.r.l.', att_e_short: 'CITO', att_e_cat: 'rec_ec_2' }),
    rec('rec_e_11', 'dim_entity', {
      att_e_id: 1120,
      att_e_alias: 'Savory Snacks Italy',
      att_e_short: 'SVIT',
      att_e_cat: 'rec_ec_2',
      att_e_children: [{ att_e_ch_entity: 'rec_e_12', att_e_ch_order: 1 }],
    }),
    rec('rec_e_12', 'dim_entity', { att_e_id: 1121, att_e_alias: 'Chips Bologna S.r.l.', att_e_short: 'CHBO', att_e_cat: 'rec_ec_2' }),
    rec('rec_e_13', 'dim_entity', { att_e_id: 1130, att_e_alias: 'Snacking Italy Distribution', att_e_short: 'SNDI', att_e_cat: 'rec_ec_3' }),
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
