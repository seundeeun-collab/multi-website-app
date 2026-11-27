import { Router } from 'express';
import { getMatchById, getMatches } from '../services/sportybetService.js';

const router = Router();
router.get('/matches', async (_req, res, next) => {
  try { res.set('Cache-Control', 'no-store').json(await getMatches()); }
  catch (error) { next(Object.assign(error, { status: error.status || 503 })); }
});
router.get('/match/:id', async (req, res, next) => {
  try { res.set('Cache-Control', 'no-store').json({ match: await getMatchById(req.params.id) }); }
  catch (error) { next(error); }
});
export default router;
