import { Request, Response, NextFunction } from 'express';
import { TokenService, type TokenPayload } from './token.service.js';

export type AuthTokenPayload = TokenPayload;

// Request con el usuario autenticado (lo setea authenticateToken)
export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
}

export function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    res.status(401).json({ message: 'Token no proporcionado' });
    return;
  }

  const decoded = TokenService.verifyAccessToken(token);
  if (!decoded) {
    res.status(403).json({ message: 'Token inválido o expirado' });
    return;
  }

  req.user = decoded;
  next();
}


export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  
  if (req.user?.type?.toLowerCase() !== 'admin') {
    res.status(403).json({ message: 'Acceso denegado: se requiere permisos de administrador' });
    return;
  }
  next();
}