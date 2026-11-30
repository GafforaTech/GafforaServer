import { z } from 'zod';

export const nigeriaStates = [
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'Federal Capital Territory',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
] as const;
export const apartmentTypes = [
  {
    id: 'shared-room',
    label: 'Shared room',
    description: 'A bed or space in a room shared with others.',
  },
  {
    id: 'single-room-shared',
    label: 'Single room \u00b7 shared facilities',
    description: 'A private room with shared kitchen or bathroom, including tenement compounds.',
  },
  {
    id: 'room-parlour-shared',
    label: 'Room and parlour \u00b7 shared facilities',
    description: 'A bedroom and sitting room with shared facilities.',
  },
  {
    id: 'self-contained',
    label: 'Self-contained',
    description: 'A single-room unit with its own bathroom and cooking space.',
  },
  {
    id: 'mini-flat',
    label: 'Mini flat \u00b7 room and parlour',
    description: 'A bedroom, separate sitting room and private facilities.',
  },
  {
    id: 'studio',
    label: 'Studio apartment',
    description: 'An open-plan living and sleeping space.',
  },
  {
    id: 'standard-flat',
    label: 'Flat / apartment',
    description: 'A self-contained home within a larger building.',
  },
  {
    id: 'shared-flat',
    label: 'Room in a shared flat',
    description: 'A private bedroom within a shared apartment.',
  },
  { id: 'maisonette', label: 'Maisonette', description: 'An apartment arranged over two floors.' },
  {
    id: 'serviced-apartment',
    label: 'Serviced apartment',
    description: 'An apartment with building or hospitality services.',
  },
  { id: 'penthouse', label: 'Penthouse', description: 'A top-floor apartment.' },
  {
    id: 'loft',
    label: 'Loft apartment',
    description: 'An open-plan apartment, often with a mezzanine.',
  },
] as const;
export const houseTypes = [
  {
    id: 'compound-house',
    label: 'Compound / tenement house',
    description: 'A house or compound with multiple rooms or units.',
  },
  {
    id: 'courtyard-house',
    label: 'Traditional / courtyard house',
    description: 'A home arranged around a courtyard.',
  },
  {
    id: 'detached-bungalow',
    label: 'Detached bungalow',
    description: 'A standalone single-storey home.',
  },
  {
    id: 'semi-detached-bungalow',
    label: 'Semi-detached bungalow',
    description: 'A single-storey home sharing a wall.',
  },
  {
    id: 'terraced-bungalow',
    label: 'Terraced bungalow',
    description: 'A single-storey home in a row.',
  },
  {
    id: 'detached-duplex',
    label: 'Detached duplex',
    description: 'A standalone home over two floors.',
  },
  {
    id: 'semi-detached-duplex',
    label: 'Semi-detached duplex',
    description: 'A two-floor home sharing a wall.',
  },
  {
    id: 'terraced-duplex',
    label: 'Terraced duplex / townhouse',
    description: 'A multi-floor home in a row.',
  },
  { id: 'triplex', label: 'Triplex', description: 'A home arranged over three floors.' },
  {
    id: 'block-of-flats',
    label: 'Block of flats',
    description: 'An entire building containing separate apartments.',
  },
  {
    id: 'mansion',
    label: 'Large detached house / mansion',
    description: 'A large standalone home with extensive living space.',
  },
] as const;
export const landTypes = [
  {
    id: 'residential',
    label: 'Residential land',
    description: 'For a home or residential development.',
  },
  {
    id: 'commercial',
    label: 'Commercial land',
    description: 'For business premises or commercial development.',
  },
  {
    id: 'agricultural',
    label: 'Agricultural / farm land',
    description: 'For cultivation or farming.',
  },
  { id: 'industrial', label: 'Industrial land', description: 'For industrial facilities.' },
  { id: 'mixed-use', label: 'Mixed-use land', description: 'For a combination of permitted uses.' },
  {
    id: 'recreational',
    label: 'Recreational land',
    description: 'For leisure or recreation uses.',
  },
] as const;
export const houseFeatures = [
  { id: 'private-bathroom', label: 'Private bathroom' },
  { id: 'private-kitchen', label: 'Private kitchen' },
  { id: 'shared-facilities', label: 'Shared facilities acceptable' },
  { id: 'water-supply', label: 'Water supply' },
  { id: 'borehole', label: 'Borehole' },
  { id: 'electricity', label: 'Electricity connection' },
  { id: 'prepaid-meter', label: 'Prepaid meter' },
  { id: 'solar-backup', label: 'Solar / backup power' },
  { id: 'fenced-compound', label: 'Fenced compound' },
  { id: 'parking', label: 'Parking space' },
  { id: 'security', label: 'Security / controlled access' },
  { id: 'paved-access', label: 'Paved access road' },
  { id: 'step-free', label: 'Step-free access' },
  { id: 'ground-floor', label: 'Ground-floor living' },
  { id: 'balcony', label: 'Balcony / terrace' },
  { id: 'boys-quarters', label: 'Separate service quarters' },
  { id: 'garden', label: 'Garden / outdoor space' },
  { id: 'pool', label: 'Swimming pool' },
] as const;
export const roomOptions = [
  'any',
  'self-contained',
  'studio',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7+',
] as const;
export const propertyCategories = ['apartment', 'house', 'land'] as const;
export const preferredLocationSchema = z
  .object({
    state: z.enum(nigeriaStates),
    city: z.string().trim().min(1).max(120),
    area: z.string().trim().min(1).max(120),
    source: z.enum(['manual', 'device']).default('manual'),
    coordinates: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracyMetres: z.number().nonnegative().nullable(),
      })
      .strict()
      .optional(),
  })
  .strict();
const base = {
  accountType: z.literal('tenant'),
  version: z.literal(2),
  intent: z.enum(['Rent', 'Buy', 'Both']),
  preferredLocation: preferredLocationSchema,
  minBudget: z.number().int().nonnegative().max(1000000000000).optional(),
  budget: z.number().int().positive().max(1000000000000).optional(),
};
export const tenantPreferencesSchema = z.discriminatedUnion('category', [
  z
    .object({
      ...base,
      category: z.literal('apartment'),
      features: z
        .array(z.enum(houseFeatures.map((item) => item.id)))
        .max(houseFeatures.length)
        .optional(),
      subtype: z.enum(apartmentTypes.map((item) => item.id)),
      rooms: z.enum(roomOptions),
    })
    .strict(),
  z
    .object({
      ...base,
      category: z.literal('house'),
      subtype: z.enum(houseTypes.map((item) => item.id)),
      rooms: z.enum(
        roomOptions.filter((value) => value !== 'studio' && value !== 'self-contained'),
      ),
      features: z
        .array(z.enum(houseFeatures.map((item) => item.id)))
        .max(houseFeatures.length)
        .refine((values) => new Set(values).size === values.length, 'Select each feature once'),
    })
    .strict(),
  z
    .object({
      ...base,
      category: z.literal('land'),
      subtype: z.enum(landTypes.map((item) => item.id)),
      landSize: z
        .object({
          unit: z.enum(['sqm', 'hectares']),
          minSquareMetres: z.number().positive().max(1000000000000).optional(),
          maxSquareMetres: z.number().positive().max(1000000000000).optional(),
        })
        .strict()
        .refine(
          (value) => value.minSquareMetres !== undefined || value.maxSquareMetres !== undefined,
          'Enter a minimum or maximum land size',
        )
        .refine(
          (value) =>
            value.minSquareMetres === undefined ||
            value.maxSquareMetres === undefined ||
            value.minSquareMetres <= value.maxSquareMetres,
          'Maximum size must be at least the minimum',
        ),
    })
    .strict(),
]);
export type TenantPreferences = z.infer<typeof tenantPreferencesSchema>;
export type PreferredLocation = z.infer<typeof preferredLocationSchema>;
export const subtypeOptions = { apartment: apartmentTypes, house: houseTypes, land: landTypes };
export function normalizePlace(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}
export function normalizeNigeriaState(value: string): (typeof nigeriaStates)[number] | undefined {
  const key = normalizePlace(value).replace(/ state$/, '');
  if (
    ['fct', 'abuja', 'abuja federal capital territory', 'federal capital territory'].includes(key)
  )
    return 'Federal Capital Territory';
  return nigeriaStates.find((state) => normalizePlace(state) === key);
}

// Two independently validated profiles: annual rent and purchase budgets never overlap.
export const dualTenantPreferencesSchema = z
  .object({
    accountType: z.literal('tenant'),
    version: z.literal(3),
    intent: z.literal('Both'),
    rental: tenantPreferencesSchema.refine(
      (p) => p.intent === 'Rent',
      'Rental profile must use Rent',
    ),
    purchase: tenantPreferencesSchema.refine(
      (p) => p.intent === 'Buy',
      'Purchase profile must use Buy',
    ),
  })
  .strict();
export const recommendationPreferencesSchema = z
  .union([tenantPreferencesSchema, dualTenantPreferencesSchema])
  .refine((p) => {
    const profiles = p.version === 3 ? [p.rental, p.purchase] : [p];
    return profiles.every(
      (profile) =>
        profile.minBudget === undefined ||
        profile.budget === undefined ||
        profile.minBudget <= profile.budget,
    );
  }, 'Maximum budget must be at least the minimum');
