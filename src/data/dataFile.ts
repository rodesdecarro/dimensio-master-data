import { DATA_TYPES, type AppData, type Attribute, type DataRecord, type Dimension } from '../domain/types';

/** Saves the data as a JSON file named dimensio-YYYY-MM-DD.json (Export JSON). */
export function downloadJson(data: AppData) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dimensio-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const MAX_PROBLEMS = 10;

/**
 * Reads an exported file (Import JSON). Checks its structure, so a broken file is refused here instead of crashing
 * the screens after it replaced the data, and fills in optional parts the app expects (empty constraints, template,
 * description, flags off). Throws with a readable message listing what's wrong. Configuration rules (e.g. template
 * errors) are checked separately: see validateDimension.
 */
export function parseDataFile(text: string): AppData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  if (!isObject(parsed) || !Array.isArray(parsed.dimensions) || !Array.isArray(parsed.records))
    throw new Error('Expected an export of this app: { dimensions: [], records: [] }.');

  const problems: string[] = [];
  const dimensions = parsed.dimensions.map((d, i) => readDimension(d, `dimension ${i + 1}`, problems));
  const dimIds = new Set<string>();
  for (const d of dimensions) {
    if (dimIds.has(d.id)) problems.push(`Dimension id "${d.id}" is used twice.`);
    dimIds.add(d.id);
  }
  const recIds = new Set<string>();
  const records = parsed.records.map((r, i) => {
    const rec = readRecord(r, `record ${i + 1}`, problems);
    if (rec.dimensionId && !dimIds.has(rec.dimensionId))
      problems.push(`Record "${rec.id}" belongs to dimension "${rec.dimensionId}", which isn't in the file.`);
    if (recIds.has(rec.id)) problems.push(`Record id "${rec.id}" is used twice.`);
    recIds.add(rec.id);
    return rec;
  });

  if (problems.length) {
    const more = problems.length > MAX_PROBLEMS ? `\n…and ${problems.length - MAX_PROBLEMS} more.` : '';
    throw new Error(`The file has ${problems.length} problem(s):\n• ${problems.slice(0, MAX_PROBLEMS).join('\n• ')}${more}`);
  }
  return { dimensions, records };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

function readDimension(d: unknown, where: string, problems: string[]): Dimension {
  if (!isObject(d)) {
    problems.push(`${where} is not an object.`);
    return { id: '', key: '', label: '', description: '', attributes: [], displayTemplate: '' };
  }
  const name = isText(d.key) ? `Dimension "${d.key}"` : where;
  if (!isText(d.id)) problems.push(`${name} has no id.`);
  if (!isText(d.key)) problems.push(`${name} has no key.`);
  if (!Array.isArray(d.attributes)) problems.push(`${name} has no attributes list.`);
  const attributes = Array.isArray(d.attributes) ? d.attributes.map((a, i) => readAttribute(a, `${name}, attribute ${i + 1}`, i, problems)) : [];
  return {
    ...(d as unknown as Dimension),
    label: typeof d.label === 'string' ? d.label : String(d.key ?? ''),
    description: typeof d.description === 'string' ? d.description : '',
    displayTemplate: typeof d.displayTemplate === 'string' ? d.displayTemplate : '',
    attributes,
  };
}

function readAttribute(a: unknown, where: string, index: number, problems: string[]): Attribute {
  if (!isObject(a)) {
    problems.push(`${where} is not an object.`);
    return { id: '', key: '', label: '', dataType: 'string', required: false, unique: false, isKey: false, constraints: {}, order: index + 1 };
  }
  const name = isText(a.key) ? `${where.replace(/, attribute \d+$/, '')} › ${a.key}` : where;
  if (!isText(a.id)) problems.push(`${name} has no id.`);
  if (!isText(a.key)) problems.push(`${name} has no key.`);
  if (!(DATA_TYPES as readonly unknown[]).includes(a.dataType)) problems.push(`${name} has an unknown type "${String(a.dataType)}".`);
  if (a.dataType === 'reference' && !(isObject(a.reference) && isText(a.reference.targetDimensionId)))
    problems.push(`${name} is a Reference without the dimension it points to.`);
  let list = a.list as Attribute['list'];
  if (a.dataType === 'list') {
    if (!isObject(a.list) || !Array.isArray(a.list.fields)) problems.push(`${name} is a list without item fields.`);
    else
      list = {
        ...(a.list as unknown as NonNullable<Attribute['list']>),
        fields: a.list.fields.map((f, i) => readAttribute(f, `${name}, item field ${i + 1}`, i, problems)),
      };
  }
  return {
    ...(a as unknown as Attribute),
    label: typeof a.label === 'string' ? a.label : String(a.key ?? ''),
    required: a.required === true,
    unique: a.unique === true,
    isKey: a.isKey === true,
    constraints: isObject(a.constraints) ? (a.constraints as Attribute['constraints']) : {},
    order: typeof a.order === 'number' ? a.order : index + 1,
    ...(list && { list }),
  };
}

function readRecord(r: unknown, where: string, problems: string[]): DataRecord {
  if (!isObject(r)) {
    problems.push(`${where} is not an object.`);
    return { id: '', dimensionId: '', values: {}, createdAt: '', updatedAt: '' };
  }
  const name = isText(r.id) ? `Record "${r.id}"` : where;
  if (!isText(r.id)) problems.push(`${name} has no id.`);
  if (!isText(r.dimensionId)) problems.push(`${name} has no dimension.`);
  if (!isObject(r.values)) problems.push(`${name} has no values.`);
  return {
    ...(r as unknown as DataRecord),
    values: isObject(r.values) ? (r.values as DataRecord['values']) : {},
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
  };
}
