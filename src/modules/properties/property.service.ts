import { contactAllowed, phoneVisible } from '../settings/settings.service.js';
import { Types } from 'mongoose';
import { User } from '../users/user.model.js';
import { recommendationPreferencesSchema } from '../../contracts/property-preferences.js';
import { rankingPipeline } from '../recommendations/recommendations.service.js';
import type { z } from 'zod';
import { Property } from '../recommendations/property.model.js';
import { SavedProperty } from './saved.model.js';
import type { propertySearch } from './property.validator.js';
import { AppError } from '../../utils/app-error.js';
import { normalizePlace } from '../../contracts/property-preferences.js';
export const publicFields =
  'title category subtype listingMode state city area rooms features landSquareMetres priceNaira images description bathrooms parkingSpaces floorSquareMetres';
const visible = { status: 'published', available: true } as const;
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export async function listProperties(
  input: z.infer<typeof propertySearch>,
  userId: string,
  savedOnly = false,
) {
  const saved = await SavedProperty.find({ userId }).select('propertyId').lean();
  const ids = new Set(saved.map((s) => String(s.propertyId)));
  const conditions: Record<string, unknown>[] = [visible];
  if (savedOnly) conditions.push({ _id: { $in: [...ids] } });
  if (input.category) conditions.push({ category: input.category });
  if (input.listingMode) conditions.push({ listingMode: input.listingMode });
  if (input.search) conditions.push({ title: { $regex: escape(input.search), $options: 'i' } });
  if (input.location)
    conditions.push({
      $or: ['state', 'city', 'area'].map((field) => ({
        [field]: { $regex: escape(normalizePlace(input.location!)), $options: 'i' },
      })),
    });
  if (input.minPrice !== undefined || input.maxPrice !== undefined)
    conditions.push({
      priceNaira: {
        ...(input.minPrice !== undefined ? { $gte: input.minPrice } : {}),
        ...(input.maxPrice !== undefined ? { $lte: input.maxPrice } : {}),
      },
    });
  if (input.bedrooms)
    conditions.push({
      rooms: { $in: ['1', '2', '3', '4', '5', '6', '7+'].slice(input.bedrooms - 1) },
    });
  const rows = await Property.find({ $and: conditions })
    .select(publicFields)
    .sort({ createdAt: -1, _id: 1 })
    .skip((input.page - 1) * input.limit)
    .limit(input.limit + 1)
    .lean();
  return {
    items: rows.slice(0, input.limit).map((row) => {
      const { _id, ...data } = row;
      return { ...data, id: String(_id), saved: ids.has(String(_id)) };
    }),
    page: input.page,
    hasMore: rows.length > input.limit,
  };
}
export async function propertyDetail(id: string, userId: string) {
  const row = await Property.findOne({ _id: id, ...visible })
    .select(`${publicFields} contactPhone ownerId`)
    .lean();
  if (!row) throw new AppError(404, 'PROPERTY_NOT_FOUND', 'This property is no longer available');
  const { _id, ownerId, contactPhone, ...data } = row;
  const user = await User.findById(userId);
  const preferences = recommendationPreferencesSchema.safeParse({
    ...user?.toObject().preferences,
    accountType: user?.accountType ?? 'tenant',
  });
  let match: { matchPercentage?: number; reasons?: string[] } = {};
  if (preferences.success) {
    const profiles =
      preferences.data.version === 3
        ? [preferences.data.rental, preferences.data.purchase]
        : [preferences.data];
    const ranked = (
      await Promise.all(
        profiles.map((profile) =>
          Property.aggregate([
            { $match: { _id: new Types.ObjectId(id) } },
            ...rankingPipeline(profile, 1),
          ]),
        ),
      )
    )
      .flat()
      .sort((a, b) => b.matchPercentage - a.matchPercentage);
    if (ranked[0])
      match = { matchPercentage: ranked[0].matchPercentage, reasons: ranked[0].reasons };
  }

  return {
    ...data,
    ...match,
    id: String(_id),
    contactPhone:
      ownerId && (await phoneVisible(userId, String(ownerId))) ? (contactPhone ?? null) : null,
    canChat:
      !!ownerId && String(ownerId) !== userId && (await contactAllowed(userId, String(ownerId))),
    saved: !!(await SavedProperty.exists({ userId, propertyId: id })),
  };
}
export async function saveProperty(id: string, userId: string, saved: boolean) {
  if (saved) {
    if (!(await Property.exists({ _id: id, ...visible })))
      throw new AppError(404, 'PROPERTY_NOT_FOUND', 'This property is no longer available');
    await SavedProperty.updateOne(
      { userId, propertyId: id },
      { $setOnInsert: { userId, propertyId: id } },
      { upsert: true },
    );
  } else await SavedProperty.deleteOne({ userId, propertyId: id });
  return { saved };
}
