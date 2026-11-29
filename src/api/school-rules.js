import getDb from '@/lib/model/get-db';
import {
  DEFAULT_RULES,
  RULES_ID,
  loadRules,
  validateRules,
} from '@/lib/school-rules.mjs';
import { successResponse, errorResponse } from '@/utils/response.utils';

/**
 * GET  /api/school-rules  -> the saved rules (or the defaults)
 * PUT  /api/school-rules  -> save new rules (validated)
 * DELETE /api/school-rules -> back to the defaults
 */
export const handler = async (req, res) => {
  try {
    const db = await getDb();
    const settings = db.collection('settings');

    if (req.method === 'GET') {
      return successResponse(req, res, { rules: await loadRules(db), defaults: DEFAULT_RULES });
    }
    if (req.method === 'PUT') {
      const { rules, errors } = validateRules(req.body?.rules || req.body);
      if (errors.length) {
        return errorResponse(req, res, errors.join(' '), 400, { name: 'InvalidRules', errors });
      }
      await settings.updateOne(
        { _id: RULES_ID },
        { $set: { ...rules, updatedAt: new Date() } },
        { upsert: true }
      );
      return successResponse(req, res, { rules });
    }
    if (req.method === 'DELETE') {
      await settings.deleteOne({ _id: RULES_ID });
      return successResponse(req, res, { rules: DEFAULT_RULES });
    }
    return errorResponse(req, res, 'Method not allowed', 405, 'MethodNotAllowed');
  } catch (error) {
    return errorResponse(req, res, error.message, 400, error.name);
  }
};

export default handler;
