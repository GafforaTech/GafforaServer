import { z } from 'zod';
export const propertyId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid property identifier');
export const propertySearch = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    search: z.string().trim().max(100).optional(),
    category: z.enum(['apartment', 'house', 'land', 'commercial']).optional(),
    listingMode: z.enum(['rent', 'buy']).optional(),
    location: z.string().trim().max(120).optional(),
    minPrice: z.coerce.number().min(0).max(1e12).optional(),
    maxPrice: z.coerce.number().min(0).max(1e12).optional(),
    bedrooms: z.coerce.number().int().min(1).max(7).optional(),
  })
  .strict()
  .refine(
    (v) => v.minPrice === undefined || v.maxPrice === undefined || v.maxPrice >= v.minPrice,
    'Maximum price must exceed minimum',
  );
