import { validateFormRequest } from '../../shared/forms/formSchema.js';
import { formJobs } from '../services/forms/formJobs.js';

export function generateFormController(req, res) {
  let request;
  try { request = validateFormRequest(req.body); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const result = formJobs.start({ request, visitorId: req.codaroxVisitorId, ip: req.ip });
  res.setHeader('Cache-Control', 'no-store');
  return result.ok ? res.status(202).json(result.job) : res.status(result.status).json({ error: result.error, retryAfterMs: result.retryAfterMs });
}

export function formStatusController(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const job = formJobs.get({ id: req.params.jobId, visitorId: req.codaroxVisitorId });
  return job ? res.json(job) : res.status(404).json({ error: 'Form job not found or expired.' });
}

export function cancelFormController(req, res) {
  return formJobs.cancel({ id: req.params.jobId, visitorId: req.codaroxVisitorId })
    ? res.status(204).end() : res.status(404).json({ error: 'Form job not found.' });
}
