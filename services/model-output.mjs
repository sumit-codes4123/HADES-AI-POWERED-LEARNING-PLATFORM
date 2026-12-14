const text = { type: 'string', minLength: 1, maxLength: 160 };
const object = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});
const array = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems });
export const roadmapSchema = object({
  title: text,
  phases: array(object({
    id: text, title: text,
    nodes: array(object({
      id: text, title: text, summary: { ...text, maxLength: 500 },
      minutes: { type: 'integer', minimum: 1, maximum: 1200 },
      prerequisites: array(text, 0, 24),
      optional: { type: 'boolean' },
      kind: { type: 'string', enum: ['topic', 'project', 'assessment'] },
    }), 1, 24),
  }), 2, 6),
});

export function coachOutputSchema(resources) {
  const ids = [...new Set(resources.map(resource => resource.id))];
  return object({
    reply: { ...text, maxLength: 4000 },
    resourceIds: ids.length
      ? array({ type: 'string', enum: ids }, 0, 3)
      : array(text, 0, 0),
  });
}

export function validate(value, schema) {
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected object');
    if (Object.keys(value).some(key => !Object.hasOwn(schema.properties, key))) throw new Error('Unexpected field');
    for (const key of schema.required) validate(value[key], schema.properties[key]);
  } else if (schema.type === 'array') {
    if (!Array.isArray(value) || value.length < schema.minItems || value.length > schema.maxItems) throw new Error('Invalid array length');
    for (const item of value) validate(item, schema.items);
  } else if (schema.type === 'integer') {
    if (!Number.isInteger(value) || value < schema.minimum || value > schema.maximum) throw new Error('Invalid duration');
  } else if (typeof value !== schema.type) {
    throw new Error('Invalid field type');
  }
  if (schema.minLength && !value.trim()) throw new Error('Empty text');
  if (schema.maxLength && value.length > schema.maxLength) throw new Error('Text too long');
  if (schema.enum && !schema.enum.includes(value)) throw new Error('Value outside allowlist');
}

export function validateModelOutput(value, kind, resources = [], schema = roadmapSchema) {
  validate(value, kind === 'roadmap' ? schema : coachOutputSchema(resources));
  if (kind === 'roadmap') {
    const seen = new Set();
    for (const phase of value.phases) {
      for (const node of phase.nodes) {
        if (seen.has(node.id)) throw new Error('Duplicate node ID');
        if (node.prerequisites.some(id => !seen.has(id))) throw new Error('Unknown or forward prerequisite');
        seen.add(node.id);
      }
    }
    if (seen.size > schema.properties.phases.items.properties.nodes.maxItems) throw new Error('Too many nodes');
  } else if (new Set(value.resourceIds).size !== value.resourceIds.length) {
    throw new Error('Duplicate resource ID');
  }
  return value;
}
