const mongoose = require('mongoose');

/**
 * Cast string IDs to ObjectId safely for raw MongoDB aggregation pipelines,
 * which do not run Mongoose schema query casting automatically.
 */
function toObjectId(id) {
  if (!id) return id;
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)) {
    return new mongoose.Types.ObjectId(id);
  }
  return id;
}

/**
 * Resolve a template by _id, templateId, metaTemplateId, or exact/case-insensitive name
 * in 1 $or query (plus 1 regex fallback only if needed), replacing 4-5 sequential findOne calls.
 */
async function resolveUserTemplate(TemplateModel, userId, templateIdentifier, { lean = false } = {}) {
  if (!templateIdentifier) return null;
  const key = String(templateIdentifier).trim();
  if (!key) return null;

  const isObjId = mongoose.Types.ObjectId.isValid(key);
  const orClauses = [{ templateId: key }, { metaTemplateId: key }, { name: key }];
  if (isObjId) {
    orClauses.unshift({ _id: key });
  }

  const findQ = TemplateModel.find({ userId, $or: orClauses });
  const matches = lean && typeof findQ.lean === 'function' ? await findQ.lean() : await findQ;

  if (Array.isArray(matches) && matches.length > 0) {
    return (
      (isObjId && matches.find((t) => String(t._id) === key)) ||
      matches.find((t) => t.templateId === key) ||
      matches.find((t) => t.metaTemplateId === key) ||
      matches.find((t) => t.name === key) ||
      matches[0]
    );
  }

  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regexQ = TemplateModel.findOne({
    userId,
    name: { $regex: new RegExp(`^${escaped}$`, 'i') }
  });
  return lean && typeof regexQ.lean === 'function' ? await regexQ.lean() : await regexQ;
}

module.exports = {
  toObjectId,
  resolveUserTemplate
};
