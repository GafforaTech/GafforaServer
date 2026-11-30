import { SavedProperty } from '../properties/saved.model.js';
import type { PipelineStage } from 'mongoose';
import { User } from '../users/user.model.js';
import { Property } from './property.model.js';
import {
  recommendationPreferencesSchema,
  normalizePlace,
  type TenantPreferences,
} from '../../contracts/property-preferences.js';
import { AppError } from '../../utils/app-error.js';
export function rankingPipeline(preferences: TenantPreferences, limit: number): PipelineStage[] {
  const location = preferences.preferredLocation;
  const filter = {
    status: 'published',
    available: true,
    category: preferences.category,
    state: normalizePlace(location.state),
    ...(preferences.intent !== 'Both'
      ? { listingMode: preferences.intent === 'Rent' ? 'rent' : 'buy' }
      : {}),
    ...(preferences.budget !== undefined || preferences.minBudget !== undefined
      ? {
          priceNaira: {
            ...(preferences.budget !== undefined ? { $lte: preferences.budget } : {}),
            ...(preferences.minBudget !== undefined ? { $gte: preferences.minBudget } : {}),
          },
        }
      : {}),
    ...(preferences.category === 'land'
      ? {
          landSquareMetres: {
            ...(preferences.landSize.minSquareMetres !== undefined
              ? { $gte: preferences.landSize.minSquareMetres }
              : {}),
            ...(preferences.landSize.maxSquareMetres !== undefined
              ? { $lte: preferences.landSize.maxSquareMetres }
              : {}),
          },
        }
      : {}),
  };
  const signals = [
    {
      condition: { $eq: ['$city', normalizePlace(location.city)] },
      score: 30,
      reason: 'Preferred city',
    },
    {
      condition: {
        $and: [
          { $eq: ['$city', normalizePlace(location.city)] },
          { $eq: ['$area', normalizePlace(location.area)] },
        ],
      },
      score: 40,
      reason: 'Preferred area',
    },
    {
      condition: { $eq: ['$subtype', preferences.subtype] },
      score: 20,
      reason: 'Preferred property type',
    },
    ...(preferences.category !== 'land' && preferences.rooms !== 'any'
      ? [
          {
            condition: { $eq: ['$rooms', preferences.rooms] },
            score: 10,
            reason: 'Preferred room count',
          },
        ]
      : []),
    ...(preferences.category !== 'land'
      ? (preferences.features ?? []).map((feature) => ({
          condition: { $in: [feature, { $ifNull: ['$features', []] }] },
          score: 5,
          reason: `Feature: ${feature}`,
        }))
      : []),
  ];
  return [
    { $match: filter },
    {
      $addFields: {
        matchScore: {
          $add: [10, ...signals.map((signal) => ({ $cond: [signal.condition, signal.score, 0] }))],
        },
        reasons: {
          $concatArrays: [
            ['Preferred state'],
            ...signals.map((signal) => ({ $cond: [signal.condition, [signal.reason], []] })),
          ],
        },
      },
    },
    { $sort: { matchScore: -1, createdAt: -1, _id: 1 } },
    { $limit: limit },
    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        title: 1,
        category: 1,
        subtype: 1,
        state: 1,
        city: 1,
        area: 1,
        listingMode: 1,
        priceNaira: 1,
        rooms: 1,
        landSquareMetres: 1,
        matchScore: 1,
        matchPercentage: {
          $round: [
            {
              $multiply: [
                {
                  $divide: [
                    '$matchScore',
                    10 + signals.reduce((sum, signal) => sum + signal.score, 0),
                  ],
                },
                100,
              ],
            },
            0,
          ],
        },
        images: 1,
        description: 1,
        features: 1,
        bathrooms: 1,
        parkingSpaces: 1,
        floorSquareMetres: 1,
        reasons: 1,
      },
    },
  ];
}
export async function recommendations(userId: string, limit: number) {
  const user = await User.findById(userId);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  if (user.accountType !== 'tenant')
    throw new AppError(403, 'TENANT_REQUIRED', 'Property recommendations are for tenant accounts');
  const parsed = recommendationPreferencesSchema.safeParse({
    ...user.toObject().preferences,
    accountType: 'tenant',
  });
  const preferenceRevision = user.preferenceRevision ?? 0;
  if (!parsed.success) return { preferenceRevision, needsPreferences: true, items: [] };
  const profiles =
    parsed.data.version === 3 ? [parsed.data.rental, parsed.data.purchase] : [parsed.data];
  const results = await Promise.all(
    profiles.map((profile) => Property.aggregate(rankingPipeline(profile, limit))),
  );
  const items = results
    .flat()
    .sort((a, b) => b.matchPercentage - a.matchPercentage || a.id.localeCompare(b.id))
    .slice(0, limit);
  const saved = new Set(
    (await SavedProperty.find({ userId }).select('propertyId').lean()).map((row) =>
      String(row.propertyId),
    ),
  );
  return {
    preferenceRevision,
    needsPreferences: false,
    items: items.map((item) => ({ ...item, saved: saved.has(item.id) })),
  };
}
