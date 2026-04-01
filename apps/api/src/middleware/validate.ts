import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';

/**
 * Zod request body validation middleware.
 *
 * Usage:
 *   router.post('/register', validate(RegisterSchema), handler)
 */
export function validate(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const error = result.error as ZodError;
      res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: error.flatten().fieldErrors,
      });
      return;
    }

    // Replace req.body with the parsed (and typed) output
    req.body = result.data;
    next();
  };
}
