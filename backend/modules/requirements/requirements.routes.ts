import { Router } from 'express';
import { RequirementsController } from './requirements.controller';
import { authenticate } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validation.middleware';
import { createRequirementSchema, updateRequirementSchema } from './requirements.validation';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.get('/', RequirementsController.getRequirements);
router.post('/', validateBody(createRequirementSchema), RequirementsController.createRequirement);
router.put('/:reqId', validateBody(updateRequirementSchema), RequirementsController.updateRequirement);
router.delete('/:reqId', RequirementsController.deleteRequirement);

export default router;
