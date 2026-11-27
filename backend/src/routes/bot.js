import { Router } from 'express';
import { z } from 'zod';
import { runSkill, skillCatalog } from '../services/botSkills.js';

const router = Router();
const requestSchema = z.object({ skillId: z.string().min(1).max(40), input: z.record(z.string(), z.unknown()).default({}) }).strict();
router.get('/skills', (_req, res) => res.json({ skills: skillCatalog }));
router.post('/run', async (req, res, next) => {
  try {
    const { skillId, input } = requestSchema.parse(req.body);
    if (skillId === 'automation' && input.steps && !Array.isArray(input.steps)) return res.status(400).json({ error: 'steps must be an array' });
    res.json(await runSkill(skillId, input));
  } catch (error) { next(error); }
});
export default router;
