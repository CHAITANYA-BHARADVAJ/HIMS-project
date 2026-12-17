import {
  createRazorpayOrder,
  getGatewayStatus,
  getRazorpayCheckoutConfig,
  recordPayment,
  verifyRazorpayPayment,
} from '../api/billApi.js';
import { DEFAULT_CASHIER_UUID, roundRupees, toPaise } from './invoiceHelpers.js';

export function loadRazorpaySdk(scriptId = 'razorpay-checkout-sdk') {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const existing = document.getElementById(scriptId);
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Shared Razorpay checkout launcher supporting both:
 * 1) Authoritative server-verified mode (VITE_RAZORPAY_SERVER_VERIFY=true)
 * 2) Explicit Test-Checkout mode when backend lacks /razorpay/* routes (blocks rzp_live_* keys)
 */
export async function launchRazorpayCheckout({
  invoiceId,
  amount,
  patientName,
  patientPhone,
  patientEmail,
  description,
  notes = {},
  collectedBy = DEFAULT_CASHIER_UUID,
  portalToken = '',
  onSettled,
  onError,
  onDismiss,
}) {
  const sdkReady = await loadRazorpaySdk();
  if (!sdkReady || !window.Razorpay) {
    throw new Error('Razorpay Checkout SDK could not be loaded. Check network connectivity.');
  }

  const cfg = getRazorpayCheckoutConfig();
  let checkoutKey = cfg.keyId;
  let serverOrder = null;
  let useServerVerify = cfg.serverVerify;

  if (cfg.serverVerify) {
    const statusRes = await getGatewayStatus().catch(() => null);
    const gateway = statusRes?.gateway || statusRes?.data?.gateway || null;
    if (gateway && gateway.serverVerified === false && !gateway.isLive) {
      useServerVerify = false;
      checkoutKey = gateway.keyId || cfg.keyId;
    } else {
      const orderRes = await createRazorpayOrder(invoiceId, amount, null, portalToken);
      serverOrder = orderRes;
      checkoutKey = orderRes.keyId || gateway?.keyId || cfg.keyId;
    }
  } else if (!cfg.testDemoEnabled) {
    throw new Error(
      'Razorpay checkout is disabled until server-side verification is configured.'
    );
  }

  if (!checkoutKey) {
    throw new Error(
      'Razorpay Key ID is not configured (set VITE_RAZORPAY_KEY_ID in client environment).'
    );
  }
  if (!useServerVerify && checkoutKey.startsWith('rzp_live_')) {
    throw new Error(
      'Live Razorpay keys are blocked without server-side signature verification.'
    );
  }

  const cleanContact =
    String(patientPhone || '').replace(/\D/g, '').slice(-10) || '9876500001';
  const amountRupees = roundRupees(amount);
  const amountInPaise = serverOrder?.amountInPaise || toPaise(amountRupees);

  const options = {
    key: checkoutKey,
    amount: amountInPaise,
    currency: serverOrder?.currency || 'INR',
    ...(useServerVerify && serverOrder?.orderId ? { order_id: serverOrder.orderId } : {}),
    name: 'HIMS Healthcare & Hospital',
    description,
    prefill: {
      name: patientName,
      contact: cleanContact,
      email: patientEmail || 'billing@hims.health',
    },
    notes,
    theme: { color: '#0f766e' },
    handler: async (response) => {
      try {
        const paymentId = response?.razorpay_payment_id;
        if (!paymentId) {
          throw new Error('Razorpay did not return a payment reference ID.');
        }

        if (useServerVerify) {
          if (!response.razorpay_signature) {
            throw new Error('Missing Razorpay signature; payment could not be verified.');
          }
          await verifyRazorpayPayment(
            invoiceId,
            {
              razorpayOrderId: response.razorpay_order_id || serverOrder.orderId,
              razorpayPaymentId: paymentId,
              razorpaySignature: response.razorpay_signature,
              collected_by: collectedBy,
            },
            portalToken
          );
        } else {
          // Test/demo checkout per HIMS Integration Guide Section 6.1 (test keys only)
          await recordPayment(
            invoiceId,
            {
              amount: amountRupees,
              method: 'card',
              reference_no: paymentId,
              collected_by: collectedBy,
            },
            portalToken
          );
        }

        if (onSettled) {
          await onSettled({ paymentId, amount: amountRupees });
        }
      } catch (err) {
        if (onError) {
          onError(err);
        }
      }
    },
    modal: {
      ondismiss: () => {
        if (onDismiss) onDismiss();
      },
    },
  };

  const rzp = new window.Razorpay(options);
  rzp.on('payment.failed', (resp) => {
    const desc = resp?.error?.description || 'Transaction declined or cancelled';
    if (onError) {
      onError(new Error(`Razorpay Failed: ${desc}`));
    }
  });
  rzp.open();
}
