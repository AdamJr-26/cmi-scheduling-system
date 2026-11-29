/**
 * A small stand-in for mongoose that keeps data in the browser (see
 * ./store.js) and answers MongoDB queries, updates and aggregations with
 * mingo. It covers what this app's data-access code uses, so that code runs
 * unchanged in the offline build (next.config.js aliases 'mongoose' here).
 */
import { Aggregator, Query } from 'mingo';
import { createUpdater } from 'mingo/updater';
import { Context, computeValue } from 'mingo/core';
import { resolve } from 'mingo/util';
import 'mingo/init/system';
import { collection as getCollection, markChanged } from './store';

// ---------------------------------------------------------------- ids
const PROCESS = Array.from({ length: 5 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
let counter = Math.floor(Math.random() * 0xffffff);
export function newObjectIdString() {
  counter = (counter + 1) % 0xffffff;
  return Math.floor(Date.now() / 1000).toString(16).padStart(8, '0') + PROCESS + counter.toString(16).padStart(6, '0');
}
const isHexId = (v) => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v);

/** Works with or without `new`; ids are plain strings in the offline build. */
function ObjectId(value) {
  const id = value === undefined || value === null ? newObjectIdString() : String(value);
  if (!new.target) return id;
  // `new` must return an object: a String object, turned back into a
  // primitive by plain() before it is stored or compared
  const boxed = new String(id);
  boxed.equals = (other) => String(other) === id;
  boxed.toHexString = () => id;
  return boxed;
}
ObjectId.isValid = (v) => isHexId(String(v));

/** Deep copy into plain data: String objects -> strings, keeps RegExp/Date. */
export function plain(value) {
  if (value instanceof String) return value.valueOf();
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof RegExp || value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(plain);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined && typeof v !== 'function') out[k] = plain(v);
  }
  return out;
}
/** plain() for query filters: undefined means null, like the MongoDB driver */
export function plainFilter(value) {
  if (value === undefined) return null;
  if (value instanceof String) return value.valueOf();
  if (value === null || typeof value !== 'object' || value instanceof RegExp || value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(plainFilter);
  const out = {};
  for (const [k, v] of Object.entries(value)) if (typeof v !== 'function') out[k] = plainFilter(v);
  return out;
}
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

// ---------------------------------------------------------------- schema
class Schema {
  constructor(definition = {}, options = {}) {
    this.definition = definition instanceof Schema ? definition.definition : definition;
    this.options = options;
  }
  plugin() {
    return this;
  }
  index() {
    return this;
  }
  pre() {
    return this;
  }
  post() {
    return this;
  }
  virtual() {
    return { get: () => {}, set: () => {} };
  }
}
Schema.Types = { ObjectId, String, Number, Boolean, Date, Mixed: Object };

const isSchema = (v) => v instanceof Schema;
const isField = (v) => v && typeof v === 'object' && !Array.isArray(v) && !isSchema(v) && 'type' in v && (typeof v.type === 'function' || Array.isArray(v.type) || isSchema(v.type));

function castValue(type, value, field = {}) {
  if (value === undefined || value === null) return value;
  if (type === Number) {
    const n = Number(value);
    return value === '' || Number.isNaN(n) ? value : n;
  }
  if (type === Boolean) return value === 'false' ? false : Boolean(value);
  if (type === String) {
    let s = typeof value === 'object' ? value : String(value);
    if (typeof s === 'string' && field.trim) s = s.trim();
    if (typeof s === 'string' && field.lowercase) s = s.toLowerCase();
    return s;
  }
  if (type === ObjectId) return String(value);
  if (type === Date) return new Date(value).toISOString();
  return value;
}

/** Apply a schema definition: casting, defaults, sub-document _ids. */
function applySchema(def, doc, { defaults = true, ids = true, strict = false } = {}) {
  // strict (mongoose's default for documents it creates): drop unknown fields
  const out = strict
    ? Object.fromEntries(Object.entries(doc).filter(([k]) => k in def || k === '_id' || k === '__v'))
    : { ...doc };
  for (const [key, spec] of Object.entries(def || {})) {
    const value = out[key];
    if (isSchema(spec)) {
      out[key] = value && typeof value === 'object' ? applySchema(spec.definition, value, { defaults, ids, strict }) : value;
    } else if (Array.isArray(spec)) {
      const item = spec[0];
      if (value === undefined) {
        if (defaults) out[key] = [];
        continue;
      }
      const list = Array.isArray(value) ? value : [value];
      out[key] = list.map((v) => castArrayItem(item, v, { defaults, ids, strict }));
    } else if (isField(spec)) {
      if (Array.isArray(spec.type)) {
        let list = value;
        if (list === undefined && defaults && spec.default !== undefined) list = spec.default;
        if (list === undefined) {
          if (defaults) out[key] = [];
          continue;
        }
        out[key] = (Array.isArray(list) ? list : [list]).map((v) => castArrayItem(spec.type[0], v, { defaults, ids, strict }));
      } else if (isSchema(spec.type)) {
        out[key] = value && typeof value === 'object' ? applySchema(spec.type.definition, value, { defaults, ids, strict }) : value;
      } else {
        let v = value;
        if (v === undefined && defaults && spec.default !== undefined) {
          v = typeof spec.default === 'function' ? spec.default() : spec.default;
        }
        if (v !== undefined) out[key] = castValue(spec.type, v, spec);
      }
    } else if (typeof spec === 'function') {
      if (value !== undefined) out[key] = castValue(spec, value);
    } else if (spec && typeof spec === 'object') {
      // nested plain object
      if (value && typeof value === 'object') out[key] = applySchema(spec, value, { defaults, ids, strict });
    }
  }
  return out;
}

function castArrayItem(item, v, opts) {
  if (isSchema(item)) {
    const sub = applySchema(item.definition, v && typeof v === 'object' ? v : {}, opts);
    if (opts.ids && sub._id === undefined && !(item.options && item.options._id === false)) sub._id = newObjectIdString();
    return sub;
  }
  if (isField(item)) return castValue(item.type, v, item);
  if (typeof item === 'function') return castValue(item, v);
  if (item && typeof item === 'object') {
    const sub = applySchema(item, v && typeof v === 'object' ? v : {}, opts);
    if (opts.ids && sub._id === undefined) sub._id = newObjectIdString();
    return sub;
  }
  return v;
}

/** dotted path -> { type, unique } for every primitive field in a schema */
function pathTypes(def, prefix = '', out = {}) {
  for (const [key, spec] of Object.entries(def || {})) {
    const p = prefix + key;
    if (isSchema(spec)) pathTypes(spec.definition, p + '.', out);
    else if (Array.isArray(spec)) {
      const item = spec[0];
      if (isSchema(item)) pathTypes(item.definition, p + '.', out);
      else if (isField(item)) out[p] = { type: item.type };
      else if (typeof item === 'function') out[p] = { type: item };
      else if (item && typeof item === 'object') pathTypes(item, p + '.', out);
    } else if (isField(spec)) {
      if (Array.isArray(spec.type)) out[p] = { type: spec.type[0] };
      else if (isSchema(spec.type)) pathTypes(spec.type.definition, p + '.', out);
      else out[p] = { type: spec.type, unique: !!spec.unique };
    } else if (typeof spec === 'function') out[p] = { type: spec };
    else if (spec && typeof spec === 'object') pathTypes(spec, p + '.', out);
  }
  return out;
}

/** Cast query values the way mongoose does (e.g. '1' -> 1 for Number paths). */
function castFilter(filter, types) {
  if (!filter || typeof filter !== 'object') return filter;
  if (Array.isArray(filter)) return filter.map((f) => castFilter(f, types));
  const out = {};
  for (const [key, value] of Object.entries(filter)) {
    if (key === '$or' || key === '$and' || key === '$nor') {
      out[key] = value.map((f) => castFilter(f, types));
      continue;
    }
    const t = types[key.replace(/\.\$(\[\w*\])?/g, '')]?.type;
    if (!t || key.startsWith('$')) {
      out[key] = value;
      continue;
    }
    const cast = (v) => (v instanceof RegExp ? v : castValue(t, v));
    if (value && typeof value === 'object' && !(value instanceof RegExp) && !Array.isArray(value) && Object.keys(value).some((k) => k.startsWith('$'))) {
      out[key] = Object.fromEntries(
        Object.entries(value).map(([op, v]) => [op, ['$in', '$nin', '$all'].includes(op) && Array.isArray(v) ? v.map(cast) : ['$eq', '$ne', '$gt', '$gte', '$lt', '$lte'].includes(op) ? cast(v) : v])
      );
    } else if (value !== null && typeof value !== 'object') {
      out[key] = cast(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

// ---------------------------------------------------------------- queries
const updater = createUpdater({ cloneMode: 'none' });

function toProjection(select) {
  if (!select) return undefined;
  if (Array.isArray(select)) return Object.fromEntries(select.map((f) => [f, 1]));
  if (typeof select === 'string') {
    const parts = select.split(/\s+/).filter(Boolean);
    return Object.fromEntries(parts.map((f) => (f.startsWith('-') ? [f.slice(1), 0] : [f, 1])));
  }
  return select;
}

/** A lazy, chainable, awaitable query like mongoose's. */
class Chain {
  constructor(run) {
    this.run = run;
    this.opts = {};
  }
  select(s) {
    this.opts.projection = { ...(this.opts.projection || {}), ...toProjection(s) };
    return this;
  }
  sort(s) {
    this.opts.sort = typeof s === 'string' ? Object.fromEntries(s.split(/\s+/).filter(Boolean).map((f) => (f.startsWith('-') ? [f.slice(1), -1] : [f, 1]))) : s;
    return this;
  }
  limit(n) {
    this.opts.limit = Number(n);
    return this;
  }
  skip(n) {
    this.opts.skip = Number(n);
    return this;
  }
  lean() {
    return this;
  }
  populate() {
    return this;
  }
  session() {
    return this;
  }
  allowDiskUse() {
    return this;
  }
  option() {
    return this;
  }
  exec() {
    try {
      return Promise.resolve(this.run(this.opts));
    } catch (error) {
      return Promise.reject(error);
    }
  }
  then(resolve, reject) {
    return this.exec().then(resolve, reject);
  }
  catch(reject) {
    return this.exec().catch(reject);
  }
}

const resolver = (name) => getCollection(name);

// fast native deep copy (stages like $project/$unwind can edit their input
// in place, and the input must never be the saved data itself)
const copy = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
const keyOf = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : `${typeof v}:${v}`);
// values at a path, flattened through nested arrays like MongoDB matching does
const asList = (v) => (Array.isArray(v) ? v.flatMap(asList) : [v]);

/**
 * $lookup as MongoDB does it. mingo 6 runs a sub-pipeline over the WHOLE
 * foreign collection even when localField/foreignField are given (MongoDB
 * first keeps only the matching documents), which gives wrong results and
 * explodes on this app's nested lookups.
 */
/** obj with field (possibly a dotted path like 'a.b') set, copying along the path */
function withField(obj, path, value) {
  const [head, ...rest] = path.split('.');
  if (!rest.length) return { ...obj, [head]: value };
  const inner = obj[head] && typeof obj[head] === 'object' && !Array.isArray(obj[head]) ? obj[head] : {};
  return { ...obj, [head]: withField(inner, rest.join('.'), value) };
}

// per-query cache of sub-lookup results (queries run synchronously)
let lookupCache = null;
const lookupIds = new WeakMap();
let nextLookupId = 0;

function $lookup(collection, expr, options) {
  if (!lookupIds.has(expr)) {
    // the $$variables this sub-pipeline (or anything inside it) reads
    const used = [...new Set([...JSON.stringify(expr.pipeline || []).matchAll(/\$\$([A-Za-z_]\w*)/g)].map((m) => m[1]))];
    lookupIds.set(expr, { id: ++nextLookupId, used });
  }
  const { id: lookupId, used: usedVars } = lookupIds.get(expr);
  const joinColl = typeof expr.from === 'string' ? options.collectionResolver(expr.from) || [] : expr.from || [];
  const { let: letExpr, localField, foreignField, pipeline = [] } = expr;
  let index = null;
  if (localField && foreignField) {
    index = new Map();
    joinColl.forEach((doc, position) => {
      for (const v of asList(resolve(doc, foreignField) ?? null)) {
        const k = keyOf(v);
        if (!index.has(k)) index.set(k, []);
        index.get(k).push(position);
      }
    });
  }
  const matchingPositions = (obj) => {
    if (!index) return null;
    const positions = new Set();
    for (const v of asList(resolve(obj, localField) ?? null)) {
      for (const p of index.get(keyOf(v)) || []) positions.add(p);
    }
    return [...positions].sort((a, b) => a - b);
  };
  const matching = (obj) => {
    const positions = matchingPositions(obj);
    return positions ? positions.map((p) => joinColl[p]) : joinColl;
  };
  if (!pipeline.length) {
    return collection.map((obj) => withField(obj, expr.as, copy(matching(obj))));
  }
  // leading $match stages only read, so run them on the originals and copy
  // just the documents that pass (much less copying on big collections)
  let split = 0;
  while (split < pipeline.length && Object.keys(pipeline[split])[0] === '$match') split++;
  const filterAgg = split ? new Aggregator(pipeline.slice(0, split), options) : null;
  const restAgg = split < pipeline.length ? new Aggregator(pipeline.slice(split), options) : null;
  return collection.map((obj) => {
    const vars = letExpr ? computeValue(obj, letExpr, null, options) : {};
    const runOptions = { ...options, variables: { ...(options.variables || {}), ...vars } };
    const positions = matchingPositions(obj);
    const cacheKey = lookupCache
      ? `${lookupId}|${JSON.stringify(usedVars.map((v) => runOptions.variables[v]))}|${positions ? positions.join(',') : '*'}`
      : null;
    if (cacheKey && lookupCache.has(cacheKey)) return withField(obj, expr.as, copy(lookupCache.get(cacheKey)));
    let docs = positions ? positions.map((p) => joinColl[p]) : joinColl;
    if (docs.length && filterAgg) docs = filterAgg.run(docs, runOptions);
    // copies: the remaining stages must not edit the shared (saved) documents
    const result = docs.length ? (restAgg ? restAgg.run(copy(docs), runOptions) : copy(docs)) : [];
    if (cacheKey) lookupCache.set(cacheKey, copy(result));
    return withField(obj, expr.as, result);
  });
}

// Aggregation comparisons across types follow MongoDB's BSON order
// (null < numbers < strings < objects < arrays < booleans < dates); mingo
// returns false for any cross-type $gt/$lt, e.g. { $gt: ['$list', 0] }.
const typeRank = (v) => {
  if (v === undefined) return 0;
  if (v === null) return 1;
  if (typeof v === 'number') return 2;
  if (typeof v === 'string') return 3;
  if (Array.isArray(v)) return 5;
  if (typeof v === 'boolean') return 6;
  if (v instanceof Date) return 7;
  if (v instanceof RegExp) return 8;
  return 4; // object
};
function bsonCompare(a, b) {
  const ra = typeRank(a);
  const rb = typeRank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 5) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = bsonCompare(a[i], b[i]);
      if (c) return c;
    }
    return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
  }
  if (ra === 4) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    for (let i = 0; i < Math.min(ka.length, kb.length); i++) {
      if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
      const c = bsonCompare(a[ka[i]], b[kb[i]]);
      if (c) return c;
    }
    return ka.length === kb.length ? 0 : ka.length < kb.length ? -1 : 1;
  }
  const x = ra === 7 ? a.getTime() : ra === 8 ? String(a) : a;
  const y = ra === 7 ? b.getTime() : ra === 8 ? String(b) : b;
  return x < y ? -1 : x > y ? 1 : 0;
}
const comparison = (test) => (obj, expr, options) => {
  const [a, b] = computeValue(obj, expr, null, options);
  return test(bsonCompare(a, b));
};
const COMPARISONS = {
  $gt: comparison((c) => c > 0),
  $gte: comparison((c) => c >= 0),
  $lt: comparison((c) => c < 0),
  $lte: comparison((c) => c <= 0),
  $cmp: comparison((c) => c),
};

const AGG_OPTIONS = {
  collectionResolver: resolver,

  context: Context.init().addPipelineOps({ $lookup }).addExpressionOps(COMPARISONS),
};

const isFlag = (v) => v === 0 || v === 1 || v === true || v === false;

// As expressions (outside $group), MongoDB's $sum/$avg/$min/$max accept a
// single value, e.g. { $sum: '$total' } -> that number; mingo requires an
// array, so wrap non-array values: { $sum: { $cond: [isArray, x, [x]] } }.
const ARRAY_OPS = new Set(['$sum', '$avg', '$min', '$max']);
function wrapSingles(node) {
  if (Array.isArray(node)) return node.map(wrapSingles);
  if (!node || typeof node !== 'object' || node instanceof RegExp || node instanceof Date) return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    const inner = wrapSingles(v);
    out[k] = ARRAY_OPS.has(k) && !Array.isArray(v) ? { $cond: [{ $isArray: [inner] }, inner, [inner]] } : inner;
  }
  return out;
}
const EXPRESSION_STAGES = new Set(['$project', '$addFields', '$set', '$match', '$replaceRoot', '$replaceWith', '$redact', '$bucket']);

/**
 * Rewrite stages mingo gets wrong, in nested pipelines too:
 * { $project: { _id: <expression>, ... } } keeps the old _id in mingo 6.
 */
// a projection value that only includes/excludes (1/0, or nested objects of those)
const isProjectionOnly = (v) =>
  isFlag(v) || (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.entries(v).every(([k, x]) => !k.startsWith('$') && isProjectionOnly(x)));
const hasComputed = (spec) => Object.entries(spec).some(([, v]) => !isProjectionOnly(v));

/**
 * mingo 6's $project mixes up documents when it has several computed fields
 * (e.g. { _id: 0, code: '$_id.code', status: {...} } read the previous
 * document's _id) and ignores a computed _id. $addFields gets both right, so:
 * compute everything with $addFields, then apply the plain projection.
 */
function splitProject(spec) {
  const computed = {};
  const projection = {};
  for (const [k, v] of Object.entries(spec)) {
    if (isProjectionOnly(v)) projection[k] = v;
    else computed[k] = v;
  }
  if (Object.keys(computed).some((k) => k.includes('.'))) return [{ $project: wrapSingles(spec) }];
  const keep = Object.fromEntries(Object.entries(projection).filter(([k, v]) => k !== '_id' && v !== 0 && v !== false));
  const dropId = projection._id === 0 || projection._id === false;
  return [
    { $addFields: { __computed: wrapSingles(computed) } },
    // inclusion: the included fields + the computed ones (+ _id unless dropped)
    { $project: { ...keep, __computed: 1, ...(dropId && !('_id' in computed) ? { _id: 0 } : {}) } },
    { $replaceWith: { $mergeObjects: ['$$ROOT', '$__computed'] } },
    { $project: { __computed: 0 } },
  ];
}

function fixPipeline(pipeline) {
  const out = [];
  for (const stage of pipeline) {
    const [op, arg] = Object.entries(stage)[0];
    if (op === '$project' && arg && typeof arg === 'object' && hasComputed(arg)) {
      out.push(...splitProject(arg));
    } else if (op === '$lookup' && Array.isArray(arg.pipeline)) {
      out.push({ $lookup: { ...arg, pipeline: fixPipeline(arg.pipeline) } });
    } else if (op === '$facet') {
      out.push({ $facet: Object.fromEntries(Object.entries(arg).map(([k, p]) => [k, fixPipeline(p)])) });
    } else if (op === '$unionWith' && Array.isArray(arg?.pipeline)) {
      out.push({ $unionWith: { ...arg, pipeline: fixPipeline(arg.pipeline) } });
    } else if (EXPRESSION_STAGES.has(op)) {
      out.push({ [op]: wrapSingles(arg) });
    } else {
      out.push(stage);
    }
  }
  return out;
}

export function runAggregate(docs, pipeline) {
  const outer = lookupCache === null;
  if (outer) lookupCache = new Map();
  let out;
  try {
    out = new Aggregator(fixPipeline(plain(pipeline)), AGG_OPTIONS).run(copy(docs));
  } finally {
    if (outer) lookupCache = null;
  }
  return out;
}

function duplicateError(field, value) {
  const error = new Error(`E11000 duplicate key error dup key: { ${field}: "${value}" }`);
  error.name = 'MongoServerError';
  error.code = 11000;
  return error;
}

function makeCollectionApi(name, { schema = null } = {}) {
  const def = schema?.definition || null;
  const types = def ? pathTypes(def) : {};
  const uniques = Object.entries(types).filter(([, t]) => t.unique).map(([p]) => p);
  const docs = () => getCollection(name);
  const prepFilter = (filter) => castFilter(plainFilter(filter || {}), types);
  const matcher = (filter) => new Query(prepFilter(filter));

  const checkUnique = (doc, selfId) => {
    for (const field of uniques) {
      const value = doc[field];
      if (value === undefined || value === null || value === '') continue;
      if (docs().some((d) => d[field] === value && d._id !== selfId)) throw duplicateError(field, value);
    }
  };

  const prepareInsert = (raw) => {
    let doc = plain(raw);
    if (def) doc = applySchema(def, doc, { strict: true });
    if (doc._id === undefined || doc._id === null) doc._id = newObjectIdString();
    else doc._id = String(doc._id);
    if (doc.__v === undefined && def) doc.__v = 0;
    return doc;
  };

  const castUpdate = (update) => {
    const u = plain(update || {});
    if (!def) return u;
    // strict: updates to fields that aren't in the schema are ignored
    const known = (path) => {
      const root = path.split('.')[0];
      return root in def || root === '_id' || root === '__v';
    };
    for (const [op, fields] of Object.entries(u)) {
      if (op.startsWith('$') && fields && typeof fields === 'object') {
        for (const path of Object.keys(fields)) if (!known(path)) delete fields[path];
      } else if (!op.startsWith('$') && !known(op)) {
        delete u[op];
      }
    }
    // mongoose casts $set values (and whole-field replacements)
    const hasOps = Object.keys(u).some((k) => k.startsWith('$'));
    const sets = hasOps ? u.$set : u;
    if (sets) {
      const top = {};
      for (const [path, value] of Object.entries(sets)) {
        if (!path.includes('.') && def[path] !== undefined) top[path] = value;
      }
      const casted = applySchema(def, top, { defaults: false, strict: true });
      for (const [path, value] of Object.entries(sets)) {
        if (path in top) sets[path] = casted[path];
        else {
          const t = types[path.replace(/\.\$(\[\w*\])?/g, '')]?.type;
          if (t && (value === null || typeof value !== 'object')) sets[path] = castValue(t, value);
        }
      }
    }
    if (!hasOps) return { $set: u };
    return u;
  };

  const updateDocs = (filter, update, options = {}, many = false) => {
    const q = matcher(filter);
    const targets = docs().filter((d) => q.test(d));
    const list = many ? targets : targets.slice(0, 1);
    const expr = castUpdate(update);
    let modified = 0;
    for (const doc of list) {
      const before = JSON.stringify(doc);
      updater(doc, expr, options.arrayFilters);
      if (JSON.stringify(doc) !== before) modified++;
      if (uniques.length) checkUnique(doc, doc._id);
    }
    let upsertedId = null;
    if (!list.length && options.upsert) {
      const base = {};
      for (const [k, v] of Object.entries(prepFilter(filter))) {
        if (!k.startsWith('$') && !(v && typeof v === 'object' && Object.keys(v).some((x) => x.startsWith('$')))) {
          if (k.includes('.')) {
            const parts = k.split('.');
            let o = base;
            parts.slice(0, -1).forEach((p) => (o = o[p] = o[p] || {}));
            o[parts.at(-1)] = v;
          } else base[k] = v;
        }
      }
      // like mongoose: fields from the filter are kept as given, the update
      // is cast, then schema defaults fill in what's missing
      const doc = { ...base, _id: base._id !== undefined && base._id !== null ? String(base._id) : newObjectIdString() };
      const { $setOnInsert, ...rest } = expr;
      updater(doc, rest);
      if ($setOnInsert) Object.assign(doc, plain($setOnInsert));
      if (def) {
        for (const [key, spec] of Object.entries(def)) {
          if (doc[key] !== undefined) continue;
          if (isField(spec) && spec.default !== undefined) doc[key] = typeof spec.default === 'function' ? spec.default() : spec.default;
          else if (Array.isArray(spec) || (isField(spec) && Array.isArray(spec.type))) doc[key] = [];
        }
        if (doc.__v === undefined) doc.__v = 0;
      }
      checkUnique(doc, doc._id);
      docs().push(doc);
      upsertedId = doc._id;
    }
    if (modified || upsertedId) markChanged();
    return { acknowledged: true, matchedCount: list.length, modifiedCount: modified, upsertedCount: upsertedId ? 1 : 0, upsertedId };
  };

  const deleteDocs = (filter, many = true) => {
    const q = matcher(filter);
    const arr = docs();
    let deleted = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (q.test(arr[i])) {
        arr.splice(i, 1);
        deleted++;
        if (!many) break;
      }
    }
    if (deleted) markChanged();
    return { acknowledged: true, deletedCount: deleted };
  };

  const findDocs = (filter, opts = {}) => {
    const q = matcher(filter);
    let cursor = q.find(docs(), opts.projection);
    if (opts.sort) cursor = cursor.sort(opts.sort);
    if (opts.skip) cursor = cursor.skip(opts.skip);
    if (opts.limit) cursor = cursor.limit(opts.limit);
    return clone(cursor.all());
  };

  const insertDocs = (list) => {
    const prepared = list.map(prepareInsert);
    prepared.forEach((d) => checkUnique(d));
    docs().push(...prepared);
    if (prepared.length) markChanged();
    return prepared;
  };

  return { docs, types, findDocs, updateDocs, deleteDocs, insertDocs, prepareInsert, checkUnique, matcher };
}

/** The raw driver-style collection (Model.collection, connection.db.collection). */
function driverCollection(name, api = makeCollectionApi(name)) {
  return {
    collectionName: name,
    find: (filter, options = {}) => {
      const opts = { projection: options.projection };
      const cursor = {
        sort: (s) => ((opts.sort = s), cursor),
        limit: (n) => ((opts.limit = n), cursor),
        skip: (n) => ((opts.skip = n), cursor),
        project: (p) => ((opts.projection = p), cursor),
        toArray: async () => api.findDocs(filter, opts),
      };
      return cursor;
    },
    findOne: async (filter, options = {}) => api.findDocs(filter, { projection: options.projection, limit: 1 })[0] || null,
    countDocuments: async (filter) => api.findDocs(filter).length,
    insertOne: async (doc) => ({ acknowledged: true, insertedId: api.insertDocs([doc])[0]._id }),
    insertMany: async (list) => {
      const inserted = api.insertDocs(list);
      return { acknowledged: true, insertedCount: inserted.length, insertedIds: Object.fromEntries(inserted.map((d, i) => [i, d._id])) };
    },
    updateOne: async (filter, update, options) => api.updateDocs(filter, update, options, false),
    updateMany: async (filter, update, options) => api.updateDocs(filter, update, options, true),
    deleteOne: async (filter) => api.deleteDocs(filter, false),
    deleteMany: async (filter) => api.deleteDocs(filter, true),
    aggregate: (pipeline) => ({ toArray: async () => clone(runAggregate(api.docs(), pipeline)) }),
    drop: async () => {
      api.docs().length = 0;
      markChanged();
      return true;
    },
  };
}

// ---------------------------------------------------------------- models
const COLLECTION_NAMES = { teacher: 'teachers', subject: 'subjects', room: 'rooms', course: 'courses', schedule: 'schedules' };
const models = {};

function model(name, schema) {
  if (models[name] && !schema) return models[name];
  const collectionName = COLLECTION_NAMES[name] || `${name.toLowerCase()}s`;
  const api = makeCollectionApi(collectionName, { schema });

  class Model {
    constructor(doc = {}) {
      Object.assign(this, api.prepareInsert(doc));
    }
    async save() {
      const data = plain({ ...this });
      const arr = api.docs();
      const index = arr.findIndex((d) => d._id === data._id);
      api.checkUnique(data, data._id);
      if (index >= 0) arr[index] = data;
      else arr.push(data);
      markChanged();
      return this;
    }
    toObject() {
      return clone({ ...this });
    }
    toJSON() {
      return clone({ ...this });
    }
    static find(filter = {}, projection) {
      const chain = new Chain((opts) => api.findDocs(filter, opts));
      if (projection) chain.select(projection);
      return chain;
    }
    static findOne(filter = {}, projection) {
      const chain = new Chain((opts) => api.findDocs(filter, { ...opts, limit: 1 })[0] || null);
      if (projection) chain.select(projection);
      return chain;
    }
    static findById(id, projection) {
      return Model.findOne({ _id: String(id) }, projection);
    }
    static exists(filter) {
      return new Chain(() => {
        const d = api.findDocs(filter, { limit: 1 })[0];
        return d ? { _id: d._id } : null;
      });
    }
    static countDocuments(filter = {}) {
      return new Chain(() => api.findDocs(filter).length);
    }
    static estimatedDocumentCount() {
      return new Chain(() => api.docs().length);
    }
    static distinct(field, filter = {}) {
      return new Chain(() => [...new Set(api.findDocs(filter).map((d) => d[field]))]);
    }
    static create(doc) {
      if (Array.isArray(doc)) return Promise.resolve(api.insertDocs(doc));
      return Promise.resolve(api.insertDocs([doc])[0]);
    }
    static insertMany(list) {
      return Promise.resolve(api.insertDocs(list));
    }
    static updateOne(filter, update, options) {
      return new Chain(() => api.updateDocs(filter, update, options, false));
    }
    static updateMany(filter, update, options) {
      return new Chain(() => api.updateDocs(filter, update, options, true));
    }
    static findOneAndUpdate(filter, update, options = {}) {
      return new Chain(() => {
        const before = api.findDocs(filter, { limit: 1 })[0] || null;
        const result = api.updateDocs(filter, update, options, false);
        const id = before?._id || result.upsertedId;
        const after = id ? api.findDocs({ _id: id })[0] : null;
        return options.new || options.returnOriginal === false || options.returnDocument === 'after' ? after : before;
      });
    }
    static findByIdAndUpdate(id, update, options) {
      return Model.findOneAndUpdate({ _id: String(id) }, update, options);
    }
    static deleteOne(filter) {
      return new Chain(() => api.deleteDocs(filter, false));
    }
    static deleteMany(filter = {}) {
      return new Chain(() => api.deleteDocs(filter, true));
    }
    static findOneAndDelete(filter) {
      return new Chain(() => {
        const doc = api.findDocs(filter, { limit: 1 })[0] || null;
        if (doc) api.deleteDocs({ _id: doc._id }, false);
        return doc;
      });
    }
    static findByIdAndDelete(id) {
      return Model.findOneAndDelete({ _id: String(id) });
    }
    static aggregate(pipeline = []) {
      const chain = new Chain(() => clone(runAggregate(api.docs(), pipeline)));
      chain.pipeline = pipeline;
      chain.append = (...stages) => (chain.pipeline.push(...stages.flat()), chain);
      return chain;
    }
    static async aggregatePaginate(aggregate, options = {}) {
      const all = aggregate instanceof Chain ? await aggregate.exec() : clone(runAggregate(api.docs(), aggregate));
      const limit = Number(options.limit) > 0 ? Number(options.limit) : 10;
      const page = Number(options.page) > 0 ? Number(options.page) : 1;
      const totalDocs = all.length;
      const totalPages = Math.max(1, Math.ceil(totalDocs / limit));
      return {
        docs: all.slice((page - 1) * limit, page * limit),
        totalDocs,
        limit,
        page,
        totalPages,
        pagingCounter: (page - 1) * limit + 1,
        hasPrevPage: page > 1,
        hasNextPage: page < totalPages,
        prevPage: page > 1 ? page - 1 : null,
        nextPage: page < totalPages ? page + 1 : null,
      };
    }
    static async bulkWrite(ops = []) {
      const result = { insertedCount: 0, matchedCount: 0, modifiedCount: 0, deletedCount: 0, upsertedCount: 0 };
      for (const op of ops) {
        const [kind, args] = Object.entries(op)[0];
        if (kind === 'insertOne') {
          api.insertDocs([args.document]);
          result.insertedCount++;
        } else if (kind === 'updateOne' || kind === 'updateMany') {
          const r = api.updateDocs(args.filter, args.update, args, kind === 'updateMany');
          result.matchedCount += r.matchedCount;
          result.modifiedCount += r.modifiedCount;
          result.upsertedCount += r.upsertedCount;
        } else if (kind === 'replaceOne') {
          const r = api.updateDocs(args.filter, { $set: args.replacement }, args, false);
          result.matchedCount += r.matchedCount;
        } else if (kind === 'deleteOne' || kind === 'deleteMany') {
          result.deletedCount += api.deleteDocs(args.filter, kind === 'deleteMany').deletedCount;
        }
      }
      return result;
    }
  }
  Model.modelName = name;
  Model.schema = schema;
  // the raw driver collection: no schema casting or defaults, like mongoose
  Model.collection = driverCollection(collectionName);
  models[name] = Model;
  return Model;
}

const db = { collection: (name) => driverCollection(name), databaseName: 'offline' };
const connection = {
  readyState: 1,
  db,
  modelNames: () => Object.keys(models),
  asPromise: async () => connection,
  on: () => connection,
  once: () => connection,
  close: async () => {},
};

const mongoose = {
  Schema,
  Types: { ObjectId },
  ObjectId,
  model: (name, schema) => (schema ? model(name, schema) : models[name] || model(name)),
  models,
  modelNames: () => Object.keys(models),
  connection,
  connect: async () => mongoose,
  disconnect: async () => {},
  set: () => mongoose,
  isValidObjectId: (v) => isHexId(String(v)),
  plugin: () => {},
};

export { Schema, ObjectId, connection };
export const Types = mongoose.Types;
export const isValidObjectId = mongoose.isValidObjectId;
export default mongoose;
