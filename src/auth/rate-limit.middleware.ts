import rateLimit from 'express-rate-limit';

function createRateLimiter(windowMs: number, max: number, message: string) {
  return rateLimit({
    windowMs,
    max,
    message: { message },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
  });
}

export const loginRateLimiter = createRateLimiter(
  15 * 60 * 1000,
  5,
  'Demasiados intentos de login. Intenta de nuevo en 15 minutos.',
);

export const registerRateLimiter = createRateLimiter(
  60 * 60 * 1000,
  3,
  'Demasiados registros. Intenta de nuevo en una hora.',
);

export const refreshRateLimiter = createRateLimiter(
  60 * 1000,
  10,
  'Demasiadas solicitudes de refresh. Intenta de nuevo en un minuto.',
);

export const forgotPasswordRateLimiter = createRateLimiter(
  15 * 60 * 1000,
  5,
  'Demasiadas solicitudes de recuperación. Intenta de nuevo en 15 minutos.',
);

export const resetPasswordRateLimiter = createRateLimiter(
  15 * 60 * 1000,
  10,
  'Demasiados intentos de restablecimiento. Intenta de nuevo en 15 minutos.',
);