import { Router } from 'express';
import { z } from 'zod';
import { compileSolidity } from '../services/ideCompiler.js';
import solc from 'solc';

const router = Router();
router.post('/compile', async (req, res, next) => {
  try {
    const { source } = z.object({ source: z.string().min(1).max(200_000) }).parse(req.body);
    const result = compileSolidity(source);
    const contract = result.contract;
    res.json({ success: result.success, compilerVersion: solc.version(), errors: result.errors.map(x => x.formattedMessage), warnings: result.warnings.map(x => x.formattedMessage), contract });
  } catch (error) { next(error); }
});
export default router;
