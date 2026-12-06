import { Request, Response } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { httpError } from '../../utils/helpers';
import { AuthRole, verifyInvoicePortalToken } from '../../utils/jwt';
import * as financeService from './finance.service';
import * as razorpayService from './razorpay.service';

function authorizeInvoiceAccess(
  req: Request,
  invoice: { id: string; patient_id: string },
  allowedRoles: AuthRole[]
): { viaPortalToken: boolean } {
  if (req.user) {
    if (!allowedRoles.includes(req.user.role)) {
      throw httpError(403, `Forbidden: requires role [${allowedRoles.join(', ')}]`);
    }
    if (
      req.user.role === 'patient' &&
      invoice.patient_id !== (req.user.patient_id || req.user.sub)
    ) {
      throw httpError(403, 'Forbidden: cannot access another patient invoice');
    }
    return { viaPortalToken: false };
  }

  const portalToken = req.header('x-portal-token')?.trim() || '';
  if (!portalToken) {
    throw httpError(401, 'Authentication required: missing Bearer token or X-Portal-Token');
  }
  if (!verifyInvoicePortalToken(invoice.id, invoice.patient_id, portalToken)) {
    throw httpError(401, 'Invalid or malformed portal token');
  }
  return { viaPortalToken: true };
}

function requireAuthOrPortalHeader(req: Request): void {
  if (!req.user && !req.header('x-portal-token')?.trim()) {
    throw httpError(401, 'Authentication required: missing Bearer token or X-Portal-Token');
  }
}

export const createInvoice = asyncHandler(async (req: Request, res: Response) => {
  const invoice = await financeService.createInvoice(req.body);
  res.status(201).json({ success: true, data: invoice });
});

export const listInvoices = asyncHandler(async (req: Request, res: Response) => {
  const patientId =
    req.user?.role === 'patient'
      ? req.user.patient_id || req.user.sub
      : (req.query.patientId as string | undefined);
  const status = req.query.status as string | undefined;
  const search = req.query.search as string | undefined;
  const page = parseInt(req.query.page as string, 10) || 1;
  const limit = parseInt(req.query.limit as string, 10) || 20;

  const result = await financeService.listInvoices({
    patient_id: patientId,
    status,
    search,
    page,
    limit,
  });
  res.json({ success: true, data: result.invoices, pagination: result.pagination });
});

export const getFinanceStats = asyncHandler(async (_req: Request, res: Response) => {
  const stats = await financeService.getFinanceStats();
  res.json({ success: true, data: stats });
});

export const getGatewayStatus = asyncHandler(async (_req: Request, res: Response) => {
  const gateway = razorpayService.getRazorpayGatewayStatus();
  res.json({ success: true, gateway });
});

export const getInvoiceById = asyncHandler(async (req: Request, res: Response) => {
  requireAuthOrPortalHeader(req);
  const id = req.params.id as string;
  const invoice = await financeService.getInvoiceById(id);
  authorizeInvoiceAccess(req, invoice, ['admin', 'receptionist', 'doctor', 'billing', 'patient']);
  res.json({ success: true, data: invoice });
});

export const getPatientInvoiceSummaries = asyncHandler(async (req: Request, res: Response) => {
  const requestedPatientId = req.params.patientId as string;
  if (
    req.user?.role === 'patient' &&
    requestedPatientId !== (req.user.patient_id || req.user.sub)
  ) {
    throw httpError(403, 'Forbidden: cannot view another patient billing summary');
  }
  const summaries = await financeService.getPatientInvoiceSummaries(requestedPatientId);
  res.json({ success: true, data: summaries });
});

export const addLineItems = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const items = await financeService.addLineItems(id, req.body.items);
  res.status(201).json({ success: true, data: items });
});

export const addPayment = asyncHandler(async (req: Request, res: Response) => {
  requireAuthOrPortalHeader(req);
  const id = req.params.id as string;
  const inv = await financeService.getInvoiceHeaderAndBalance(id);
  const { viaPortalToken } = authorizeInvoiceAccess(req, inv, ['admin', 'billing', 'patient']);

  if (viaPortalToken && req.body.method !== 'card' && req.body.method !== 'upi') {
    throw httpError(403, 'Forbidden: patient payment links only support card or upi methods');
  }

  const payment = await financeService.addPayment(id, req.body, {
    enforceBalanceCheck: viaPortalToken || req.user?.role === 'patient',
  });
  res.status(201).json({ success: true, data: payment });
});

export const createRazorpayOrder = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const inv = await financeService.getInvoiceHeaderAndBalance(id);

  if (req.user || req.header('x-portal-token')?.trim()) {
    authorizeInvoiceAccess(req, inv, ['admin', 'billing', 'patient']);
  }

  const order = await razorpayService.createRazorpayOrder(inv, req.body.amount);
  res.status(201).json({ success: true, order });
});

export const verifyRazorpayPayment = asyncHandler(async (req: Request, res: Response) => {
  requireAuthOrPortalHeader(req);
  const id = req.params.id as string;
  const inv = await financeService.getInvoiceHeaderAndBalance(id);
  authorizeInvoiceAccess(req, inv, ['admin', 'billing', 'patient']);

  const collectedBy =
    req.body.collected_by ||
    (req.user && req.user.role !== 'patient'
      ? req.user.sub
      : razorpayService.DEFAULT_PORTAL_COLLECTOR_UUID);

  const result = await razorpayService.verifyRazorpayPayment(id, {
    orderId: req.body.orderId,
    paymentId: req.body.paymentId,
    signature: req.body.signature,
    collectedBy,
  });

  res.status(result.alreadyRecorded ? 200 : 201).json({
    success: true,
    verified: true,
    alreadyRecorded: result.alreadyRecorded,
    data: result.payment,
  });
});

export const issueInvoice = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const invoice = await financeService.issueInvoice(id);
  res.json({ success: true, data: invoice });
});

export const cancelInvoice = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const invoice = await financeService.cancelInvoice(id);
  res.json({ success: true, data: invoice });
});
