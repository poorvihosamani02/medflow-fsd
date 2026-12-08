import { Router } from 'express';
import { listHospitals, login, logout, register } from '../controllers/authController.ts';
import {
  getHealth,
  getHospitalState,
  listAuditLogs,
  listPromotions,
  loadSampleBatch,
  resetDemo,
} from '../controllers/hospitalController.ts';
import {
  completePatient,
  convertPatientQueue,
  createPatient,
  deletePatient,
  getPatientById,
  listPatients,
  transferPatient,
  updatePatient,
} from '../controllers/patientController.ts';
import {
  createDoctor,
  deleteDoctor,
  getDoctorById,
  listDoctors,
  updateDoctor,
} from '../controllers/doctorController.ts';
import {
  createDepartment,
  deleteDepartment,
  listDepartments,
  updateDepartment,
} from '../controllers/departmentController.ts';
import {
  createResource,
  deleteResource,
  listResources,
  updateResource,
} from '../controllers/resourceController.ts';
import { aiOptimizeQueue, aiTriage } from '../controllers/aiController.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { requireDatabase } from '../middleware/dbReady.ts';
import { asyncHandler, notFoundApiHandler } from '../middleware/errorHandler.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 20,
  message: 'Too many authentication attempts. Please wait a few minutes before trying again.',
});

export function createApiRouter(): Router {
  const router = Router();

  // Health / DB connectivity status (accessible even when DB is disconnected)
  router.get('/health', asyncHandler(getHealth));

  // All remaining API endpoints require a live MongoDB connection (no JSON fallback)
  router.use(requireDatabase);

  // Public hospital directory & rate-limited auth endpoints
  router.get('/hospitals', asyncHandler(listHospitals));
  router.post('/auth/login', authRateLimiter, asyncHandler(login));
  router.post('/auth/register', authRateLimiter, asyncHandler(register));

  // All operational endpoints below require a valid, non-revoked JWT session token
  router.use(asyncHandler(requireAuth));

  router.post('/auth/logout', asyncHandler(logout));

  // Full hospital state, audit log & waitlist promotion history
  router.get('/state', asyncHandler(getHospitalState));
  router.get('/audit-logs', requireRole('ADMIN'), asyncHandler(listAuditLogs));
  router.get('/promotions', asyncHandler(listPromotions));

  // Patient & Queue endpoints
  router.get('/patients', asyncHandler(listPatients));
  router.get('/patients/:id', asyncHandler(getPatientById));
  router.post('/patients', requireRole('RECEPTIONIST', 'ADMIN'), asyncHandler(createPatient));
  router.post('/patients/:id/complete', asyncHandler(completePatient));
  router.patch('/patients/:id', asyncHandler(updatePatient));
  router.post('/patients/:id/convert-queue', asyncHandler(convertPatientQueue));
  router.post('/patients/:id/transfer', asyncHandler(transferPatient));
  router.delete('/patients/:id', requireRole('ADMIN'), asyncHandler(deletePatient));

  // Gemini AI Triage & Queue Optimization
  router.post('/ai/triage', requireRole('RECEPTIONIST', 'ADMIN'), asyncHandler(aiTriage));
  router.post('/ai/optimize-queue', asyncHandler(aiOptimizeQueue));

  // Physician roster & credential endpoints
  router.get('/doctors', asyncHandler(listDoctors));
  router.get('/doctors/:id', asyncHandler(getDoctorById));
  router.post('/doctors', requireRole('ADMIN'), asyncHandler(createDoctor));
  router.put('/doctors/:id', requireRole('ADMIN'), asyncHandler(updateDoctor));
  router.delete('/doctors/:id', requireRole('ADMIN'), asyncHandler(deleteDoctor));

  // Department & Queue Quota endpoints
  router.get('/departments', asyncHandler(listDepartments));
  router.post('/departments', requireRole('ADMIN'), asyncHandler(createDepartment));
  router.patch('/departments/:code', requireRole('ADMIN'), asyncHandler(updateDepartment));
  router.delete('/departments/:code', requireRole('ADMIN'), asyncHandler(deleteDepartment));

  // Hospital Resources & Bed Capacity endpoints
  router.get('/resources', asyncHandler(listResources));
  router.post('/resources', requireRole('ADMIN'), asyncHandler(createResource));
  router.patch('/resources/:id', requireRole('ADMIN'), asyncHandler(updateResource));
  router.delete('/resources/:id', requireRole('ADMIN'), asyncHandler(deleteResource));

  // Administrative batch & seed reset endpoints
  router.post('/seed-batch', requireRole('ADMIN'), asyncHandler(loadSampleBatch));
  router.post('/reset-demo', requireRole('ADMIN'), asyncHandler(resetDemo));

  // Catch-all for unknown /api/* routes
  router.use(notFoundApiHandler);

  return router;
}

