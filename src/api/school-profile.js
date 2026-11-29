import getDb from '@/lib/model/get-db';
import { PROFILE_ID, loadProfile, validateProfile } from '@/lib/school-profile.mjs';
import { successResponse, errorResponse } from '@/utils/response.utils';

/**
 * GET /api/school-profile  -> { profile }
 * PUT /api/school-profile  -> save { name, shortName, logo, levels }
 */
export const handler = async (req, res) => {
  try {
    const db = await getDb();
    if (req.method === 'GET') {
      return successResponse(req, res, { profile: await loadProfile(db) });
    }
    if (req.method === 'PUT') {
      const { profile, errors } = validateProfile(req.body?.profile || req.body);
      if (errors.length) {
        return errorResponse(req, res, errors.join(' '), 400, { name: 'InvalidProfile', errors });
      }
      await db.collection('settings').updateOne({ _id: PROFILE_ID }, { $set: { ...profile, updatedAt: new Date() } }, { upsert: true });
      return successResponse(req, res, { profile });
    }
    return errorResponse(req, res, 'Method not allowed', 405, 'MethodNotAllowed');
  } catch (error) {
    return errorResponse(req, res, error.message, 400, error.name);
  }
};

export default handler;
