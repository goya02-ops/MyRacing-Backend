import { MercadoPagoConfig, Preference, Payment } from 'mercadopago';
import { orm } from '../shared/orm.js';
import { User, UserType } from '../user/user.entity.js';
import { currentMembership } from '../utils/currentMembership.js';
import { logger } from '../shared/logger.js';
import {
  MERCADOPAGO_ACCESS_TOKEN,
  URL_FRONTEND,
  URL_WEBHOOK_MP,
} from '../shared/config.js';
import type {
  PaymentRequest,
  CreatePreferenceResponse,
  MpPayment,
  MpPreference,
} from './payment.types.js';
import {
  generateIdempotencyKey,
  lockPayment,
  unlockPayment,
  validateWebhookSignature,
} from './payment.utils.js';

/**
 * Inicializa el cliente de MercadoPago.
 * Se lanza error si no hay access token configurado.
 */
if (!MERCADOPAGO_ACCESS_TOKEN) {
  throw new Error('MERCADOPAGO_ACCESS_TOKEN is required');
}

const mpClient = new MercadoPagoConfig({
  accessToken: MERCADOPAGO_ACCESS_TOKEN,
});

const preferenceClient = new Preference(mpClient);
const paymentClient = new Payment(mpClient);

/**
 * Crea una preferencia de pago en MercadoPago.
 * La preferencia es usada por el frontend para mostrar el checkout de MP.
 *
 * @param userId - ID del usuario que compra
 * @param userEmail - Email del usuario (para MP)
 * @param userName - Nombre real del usuario (para MP)
 * @returns Objeto con success + data o error
 */
export async function createPreference(
  userId: number,
  userEmail: string,
  userName: string,
): Promise<{
  success: boolean;
  data?: CreatePreferenceResponse;
  error?: string;
}> {
  try {
    // Obtener precio actual de la membresía
    const membership = await currentMembership();

    if (!membership || !membership.price) {
      return { success: false, error: 'Membership price not found' };
    }

    // Detectar entorno local para deshabilitar auto_return
    const frontendUrl = (URL_FRONTEND || 'http://localhost:5173').trim();
    const isLocalhost =
      frontendUrl.includes('localhost') || frontendUrl.includes('127.0.0.1');

    // Construir cuerpo de la preferencia
    const preferenceBody = {
      items: [
        {
          id: 'myracing-premium',
          title: 'Membresía Premium MyRacing',
          description: 'Acceso a todas las carreras y torneos premium.',
          quantity: 1,
          unit_price: membership.price,
          currency_id: 'ARS',
        },
      ],
      payer: {
        email: userEmail,
        name: userName,
      },
      back_urls: {
        success: `${frontendUrl}/payment-status`,
        failure: `${frontendUrl}/payment-status`,
        pending: `${frontendUrl}/payment-status`,
      },
      // Solo en producción para que MP redireccione automáticamente
      ...(!isLocalhost && { auto_return: 'approved' }),
      external_reference: userId.toString(),
      notification_url: `${URL_WEBHOOK_MP}`,
      payment_methods: {
        excluded_payment_method: [{ id: 'ticket' }],
        installments: 1,
      },
    };

    // Crear preferencia en MP
    const result: MpPreference = await preferenceClient.create({
      body: preferenceBody,
    });

    logger.info('Preference created', { preferenceId: result.id });

    if (!result.id) {
      return { success: false, error: 'Failed to create preference' };
    }

    return {
      success: true,
      data: { preferenceId: result.id },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create preference', { error: message });
    return { success: false, error: 'No se pudo crear la preferencia' };
  }
}

/**
 * Procesa un pago con tarjeta de crédito.
 * Utiliza idempotency key para evitar cobros duplicates.
 *
 * @param userId - ID del usuario que paga
 * @param userEmail - Email del usuario
 * @param input - Datos de la tarjeta tokenizados
 * @returns Objeto con success + payment data o error
 */
export async function processPayment(
  userId: number,
  userEmail: string,
  input: PaymentRequest,
): Promise<{ success: boolean; data?: MpPayment; error?: string }> {
  // Lock estable por usuario: dos submits concurrentes del mismo usuario
  // colisionan y el segundo recibe 409 sin llamar a MP. La idempotency key
  // enviada a MP sigue siendo única por intento admitido.
  const lockKey = `payment:${userId}`;
  if (!lockPayment(lockKey)) {
    return { success: false, error: 'Payment already in progress' };
  }
  const idempotencyKey = generateIdempotencyKey(userId);

  try {
    // Obtener precio de la membresía
    const membership = await currentMembership();

    if (!membership || !membership.price) {
      return { success: false, error: 'Membership price not found' };
    }

    // Construir datos del pago
    const paymentData: Record<string, unknown> = {
      transaction_amount: membership.price,
      token: input.token,
      payment_method_id: input.payment_method_id,
      installments: input.installments || 1,
      description: 'Membresía Premium MyRacing',
      external_reference: userId.toString(),
      payer: {
        email: userEmail,
        identification: {
          type: input.identification_type,
          number: input.identification_number,
        },
      },
    };

    // MP acepta issuer_id como número o string
    if (input.issuer_id) {
      paymentData.issuer_id = input.issuer_id;
    }

    // Enviar pago a MP con idempotency key
    const payment: MpPayment = await paymentClient.create({
      body: paymentData,
      requestOptions: { idempotencyKey },
    });

    // Si fue aprobado, activar usuario premium
    if (payment.status === 'approved') {
      await activatePremiumUser(userId);
    }

    return {
      success: true,
      data: payment,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Payment processing failed', { error: message });
    return { success: false, error: 'No se pudo procesar el pago' };
  } finally {
    // SIEMPRE desbloquear, sin importar el resultado
    unlockPayment(lockKey);
  }
}

/**
 * Consulta el estado de un pago específico.
 * También activa al usuario si el pago está aprobado.
 *
 * @param userId - ID del usuario (para validar ownership)
 * @param paymentId - ID del pago en MP
 * @returns Objeto con success + payment data o error
 */
export async function checkPaymentStatus(
  userId: number,
  paymentId: number,
): Promise<{ success: boolean; data?: MpPayment; error?: string }> {
  try {
    const payment: MpPayment = await paymentClient.get({ id: paymentId });

    // Validar que el pago pertenece al usuario
    if (payment.external_reference !== userId.toString()) {
      return { success: false, error: 'Payment does not belong to user' };
    }

    // Activar premium si está aprovado
    if (payment.status === 'approved') {
      await activatePremiumUser(userId);
    }

    return {
      success: true,
      data: payment,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Payment status check failed', { error: message });
    return { success: false, error: 'No se pudo consultar el pago' };
  }
}

/**
 * Procesa el webhook recibido de MercadoPago.
 * Valida la firma oficial (headers `x-signature`/`x-request-id` + `data.id`
 * de query o body) antes de procesar. Siempre retorna un resultado, nunca
 * lanza: el controller responde 200 en todos los casos para evitar
 * reintentos de MP.
 *
 * @param body - Body del request del webhook
 * @param request - Headers y query del request (firma oficial viaja ahí)
 * @returns Objeto indicando si se procesó correctamente
 */
export async function handleWebhook(
  body: unknown,
  request?: {
    headers?: Record<string, string | string[] | undefined>;
    query?: Record<string, unknown>;
  },
): Promise<{ processed: boolean }> {
  const rawBody = (body ?? {}) as { type?: unknown; data?: { id?: unknown } };
  const query = request?.query ?? {};

  const xSignature = firstValue(request?.headers?.['x-signature']);
  const xRequestId = firstValue(request?.headers?.['x-request-id']);
  const dataId =
    firstValue(query['data.id']) ?? asString(rawBody.data?.id);
  const eventType = firstValue(query['type']) ?? asString(rawBody.type);

  // Validar firma oficial (fail-closed: sin secret o firma inválida → false)
  if (
    !validateWebhookSignature({ xSignature, xRequestId, dataId })
  ) {
    logger.warn('Webhook rejected', {
      reason: 'invalid_signature',
      requestId: xRequestId,
    });
    return { processed: false };
  }

  // Ignorar tipos de evento que no son pagos
  if (
    eventType === 'merchant_order' ||
    !dataId ||
    eventType !== 'payment'
  ) {
    logger.info('Ignored webhook', { eventType, paymentId: dataId });
    return { processed: false };
  }

  const paymentId = dataId;

  try {
    // Obtener datos del pago desde MP
    const payment: MpPayment = await paymentClient.get({
      id: Number(paymentId),
    });
    const userId = Number(payment.external_reference);

    if (!userId) {
      logger.warn('No user reference', { paymentId });
      return { processed: false };
    }

    // Activar premium si el pago fue aprobado
    if (payment.status === 'approved') {
      await activatePremiumUser(userId);
      logger.info('User activated via webhook', { userId, paymentId });
    }

    return { processed: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Webhook processing failed', { error: message, paymentId });
    return { processed: false };
  }
}

/**
 * Normaliza un valor de header/query a string.
 * Los frameworks pueden entregar `string | string[] | undefined`.
 */
function firstValue(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : undefined;
  }
  return typeof value === 'string' ? value : undefined;
}

/**
 * Normaliza un valor del body a string (solo acepta string o number).
 */
function asString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

/**
 * Activa al usuario como miembro PREMIUM.
 * Solo actualiza si no lo era anteriormente.
 *
 * @param userId - ID del usuario a activar
 */
async function activatePremiumUser(userId: number): Promise<void> {
  const em = orm.em;
  const user = await em.findOne(User, { id: userId });

  if (!user) {
    logger.warn('User not found for activation', { userId });
    return;
  }

  // Solo promover usuarios comunes: nunca degradar un ADMIN a PREMIUM.
  if (user.type === UserType.COMMON) {
    user.type = UserType.PREMIUM;
    await em.flush();
    logger.info('User upgraded to PREMIUM', { userId });
  }
}
