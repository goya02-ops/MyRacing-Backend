import { describe, it, expect, vi, afterEach } from 'vitest';
import { EmailService, resolveResetBaseUrl } from './email.service.js';

describe('resolveResetBaseUrl', () => {
  it('toma el primer origen limpio y quita barras finales', () => {
    expect(resolveResetBaseUrl('http://localhost:5173/')).toBe(
      'http://localhost:5173',
    );
    expect(
      resolveResetBaseUrl('https://app.myracing.com/, http://localhost:5173'),
    ).toBe('https://app.myracing.com');
  });

  it('devuelve cadena vacía si no hay URL configurada', () => {
    expect(resolveResetBaseUrl(undefined)).toBe('');
    expect(resolveResetBaseUrl('   ')).toBe('');
  });
});

describe('EmailService.sendPasswordResetEmail', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('escapa HTML en el nombre de usuario y arma el enlace con el token', async () => {
    const sendSpy = vi
      .spyOn(EmailService, 'sendEmail')
      .mockResolvedValue(true);

    const ok = await EmailService.sendPasswordResetEmail(
      'pilot@test.com',
      '<script>alert(1)</script>',
      'tok123',
    );

    expect(ok).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    const call = sendSpy.mock.calls[0][0];
    expect(call.htmlContent).not.toContain('<script>');
    expect(call.htmlContent).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(call.htmlContent).toContain('/reset-password?token=tok123');
  });
});
