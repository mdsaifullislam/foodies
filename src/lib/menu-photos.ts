/**
 * Menu photo fallback map.
 *
 * The live database was seeded before Product.imageUrl existed, and the seed
 * does not rerun in production — so the POS/products UI resolves a product's
 * photo as `product.imageUrl ?? menuPhotoFor(product.name)`. New installs get
 * imageUrl written by the seed (which also backfills by name on reseed); this
 * map guarantees the already-live menu shows photos with no DB change.
 * Files live in public/images/menu/<slug>.jpg (real food photography).
 */
export const MENU_PHOTO_BY_SLUG: Record<string, string> = {
  'classic-beef-burger': '/images/menu/classic-beef-burger.jpg',
  'chicken-cheese-burger': '/images/menu/chicken-cheese-burger.jpg',
  'double-smash-burger': '/images/menu/double-smash-burger.jpg',
  'margherita-pizza': '/images/menu/margherita-pizza.jpg',
  'bbq-chicken-pizza': '/images/menu/bbq-chicken-pizza.jpg',
  'beef-pepperoni-pizza': '/images/menu/beef-pepperoni-pizza.jpg',
  'chicken-biryani': '/images/menu/chicken-biryani.jpg',
  'beef-tehari': '/images/menu/beef-tehari.jpg',
  'egg-fried-rice': '/images/menu/egg-fried-rice.jpg',
  'chicken-tikka-kebab': '/images/menu/chicken-tikka-kebab.jpg',
  'beef-seekh-kebab': '/images/menu/beef-seekh-kebab.jpg',
  'grilled-chicken-salad': '/images/menu/grilled-chicken-salad.jpg',
  'soft-drink-can': '/images/menu/soft-drink-can.jpg',
  'cold-coffee': '/images/menu/cold-coffee.jpg',
  'chocolate-brownie': '/images/menu/chocolate-brownie.jpg',
  'cheesecake-slice': '/images/menu/cheesecake-slice.jpg',
};

/** Seeded menu product name -> photo path. */
export const MENU_PHOTO_BY_NAME: Record<string, string> = {
  'Classic Beef Burger': MENU_PHOTO_BY_SLUG['classic-beef-burger'],
  'Chicken Cheese Burger': MENU_PHOTO_BY_SLUG['chicken-cheese-burger'],
  'Double Smash Burger': MENU_PHOTO_BY_SLUG['double-smash-burger'],
  'Margherita Pizza': MENU_PHOTO_BY_SLUG['margherita-pizza'],
  'BBQ Chicken Pizza': MENU_PHOTO_BY_SLUG['bbq-chicken-pizza'],
  'Beef Pepperoni Pizza': MENU_PHOTO_BY_SLUG['beef-pepperoni-pizza'],
  'Chicken Biryani': MENU_PHOTO_BY_SLUG['chicken-biryani'],
  'Beef Tehari': MENU_PHOTO_BY_SLUG['beef-tehari'],
  'Egg Fried Rice': MENU_PHOTO_BY_SLUG['egg-fried-rice'],
  'Chicken Tikka Kebab': MENU_PHOTO_BY_SLUG['chicken-tikka-kebab'],
  'Beef Seekh Kebab': MENU_PHOTO_BY_SLUG['beef-seekh-kebab'],
  'Grilled Chicken Salad': MENU_PHOTO_BY_SLUG['grilled-chicken-salad'],
  'Soft Drink (Can)': MENU_PHOTO_BY_SLUG['soft-drink-can'],
  'Cold Coffee': MENU_PHOTO_BY_SLUG['cold-coffee'],
  'Chocolate Brownie': MENU_PHOTO_BY_SLUG['chocolate-brownie'],
  'Cheesecake Slice': MENU_PHOTO_BY_SLUG['cheesecake-slice'],
};

export function slugifyMenuName(name: string): string {
  return name.toLowerCase().replace(/\(.*?\)/g, '').trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Photo path for a product name, or undefined when we have no photo for it. */
export function menuPhotoFor(name: string): string | undefined {
  return MENU_PHOTO_BY_NAME[name] ?? MENU_PHOTO_BY_SLUG[slugifyMenuName(name)];
}

/** Resolve the display photo for a product record. */
export function productPhoto(product: { name: string; imageUrl?: string | null }): string | undefined {
  return product.imageUrl ?? menuPhotoFor(product.name);
}
