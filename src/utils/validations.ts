export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export function validateRequired(body: Record<string, unknown>, fields: string[]): string | null {
  for (const field of fields) {
    if (body[field] === undefined || body[field] === null || body[field] === '') {
      return `Campo requerido: ${field}`;
    }
  }
  return null;
}

// Solo enteros positivos seguros: "3.5" o "12abc" no se truncan a otro ID, y
// fuera de Number.MAX_SAFE_INTEGER el número pierde precisión.
export function validateIdParam(id: unknown): boolean {
  const value = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// Convierte el ID crudo (param, query o body) o devuelve null si es inválido.
export function parseIdParam(id: unknown): number | null {
  return validateIdParam(id) ? Number(id) : null;
}

export function validateIsString(value: unknown, fieldName: string): string | null {
  if (typeof value !== 'string' || value.trim() === '') {
    return `${fieldName} debe ser una cadena no vacía`;
  }
  return null;
}

export function validateIsNumber(value: unknown, fieldName: string): string | null {
  if (typeof value !== 'number' || isNaN(value)) {
    return `${fieldName} debe ser un número válido`;
  }
  return null;
}