import mongoose, { Schema } from 'mongoose';
import {
  normalizePlace,
  propertyCategories,
  subtypeOptions,
  roomOptions,
  houseFeatures,
} from '../../contracts/property-preferences.js';
const schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User' },
    contactPhone: { type: String, match: /^\+?[0-9 ()-]{7,25}$/ },
    images: {
      type: [String],
      default: [],
      validate: (images: string[]) =>
        images.length <= 20 && images.every((url) => /^https:\/\//.test(url)),
    },
    description: { type: String, maxlength: 10000, default: '' },
    bathrooms: { type: Number, min: 0 },
    parkingSpaces: { type: Number, min: 0 },
    floorSquareMetres: { type: Number, min: 0 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    status: { type: String, enum: ['draft', 'published', 'withdrawn'], default: 'draft' },
    available: { type: Boolean, default: false },
    category: { type: String, enum: [...propertyCategories, 'commercial'], required: true },
    subtype: { type: String, required: true },
    listingMode: { type: String, enum: ['rent', 'buy'], required: true },
    state: { type: String, required: true, set: normalizePlace },
    city: { type: String, required: true, set: normalizePlace },
    area: { type: String, required: true, set: normalizePlace },
    rooms: { type: String, enum: roomOptions },
    features: [{ type: String, enum: houseFeatures.map((item) => item.id) }],
    landSquareMetres: { type: Number, min: 0 },
    priceNaira: { type: Number, required: true, min: 0 },
  },
  { timestamps: true, collection: 'properties' },
);
schema.index({ status: 1, available: 1, category: 1, state: 1, listingMode: 1 });
schema.pre('validate', function () {
  if (
    this.category &&
    !(this.category === 'commercial'
      ? ['office', 'retail', 'warehouse', 'hotel', 'mixed-use'].includes(this.subtype)
      : subtypeOptions[this.category].some((option) => option.id === this.subtype))
  )
    this.invalidate('subtype', 'Subtype must match property category');
  if (this.category === 'land' && !(this.landSquareMetres && this.landSquareMetres > 0))
    this.invalidate('landSquareMetres', 'Land requires a positive area');
});
export const Property = mongoose.model('Property', schema);
