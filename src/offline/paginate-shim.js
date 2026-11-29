// Offline stand-ins for mongoose-paginate-v2 / mongoose-aggregate-paginate-v2:
// the plugins are no-ops because the mongoose shim's models already have
// aggregatePaginate().
export default function paginatePlugin() {}
export const aggregatePaginate = { options: {} };
