export interface ParsedOption {
  name: string;
  priceModifierPaise: number;
}

export interface ParsedGroup {
  name: string;
  selectionType: 'single' | 'multiple';
  required: boolean;
  options: ParsedOption[];
}

export interface ParsedMenuItem {
  name: string;
  category: string;
  description: string;
  pricePaise: number;
  available: boolean;
  featured: boolean;
  preparationMinutes: number | null;
  imageUrl: string;
  groups: ParsedGroup[];
}

export interface MenuCsvError {
  row: number;
  message: string;
}

export interface MenuCsvResult {
  categories: string[];
  items: ParsedMenuItem[];
  errors: MenuCsvError[];
  warnings: string[];
}

export const MENU_CSV_HEADER = 'Category,Item,Description,Price,Available,Featured,Prep minutes,Options,Image URL';

export const MENU_CSV_TEMPLATE = `Category,Item,Description,Price,Available,Featured,Prep minutes,Options,Image URL
Starters,Garlic Bread,"Oven baked with herb butter",140,yes,no,9,"Sauce [single, required]: Garlic=0; Cheese=20 | Extras [multiple]: Chilli flakes=0",/menu/snacks.svg
Mains,Classic Burger,"Beef or paneer patty, house sauce",280,yes,yes,16,"Size [single, optional]: Regular=0; Large=40 | Add-ons [multiple]: Cheese=30; Bacon=50",/menu/pizza.svg
Drinks,Filter Coffee,"South Indian filter coffee",90,yes,no,5,"Milk [single, required]: Regular=0; Oat=20",/menu/drinks.svg
Desserts,Chocolate Brownie,"Warm brownie with vanilla ice cream",160,no,no,8,,/menu/dessert.svg
`;

const MAX_ROWS = 600;
const MAX_FILE_CHARS = 1_500_000;

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (char === ',' && !quoted) {
      row.push(field.trim());
      field = '';
      continue;
    }
    if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field.trim());
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = '';
      continue;
    }
    field += char;
  }

  row.push(field.trim());
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

function parseMoney(value: string): number {
  const cleaned = value.replace(/[₹,\s]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  return Math.round(Number(cleaned) * 100);
}

function parseImageUrl(value: string): string {
  const url = value.trim();
  if (!url) return '';
  if (url.length > 1000 || !/^(https?:\/\/|\/|data:image\/(png|jpeg|webp);base64,)/i.test(url)) {
    throw new Error('Image URL must be a local path, an http(s) link or an image data URL.');
  }
  return url;
}

function parseFlag(value: string, fallback: boolean): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return fallback;
  return ['yes', 'y', 'true', '1', 'on', 'available', 'active'].includes(normalized);
}

function parseGroups(value: string): ParsedGroup[] {
  if (!value.trim()) return [];
  const groups: ParsedGroup[] = [];

  for (const chunk of value.split('|')) {
    const part = chunk.trim();
    if (!part) continue;
    const colon = part.indexOf(':');
    if (colon < 0) throw new Error('Use "Group [single, required]: Option=0; Option=50" format.');
    const spec = part.slice(0, colon).trim();
    const optionText = part.slice(colon + 1).trim();
    if (!spec) throw new Error('Customization group needs a name.');
    if (!optionText) throw new Error(`Add at least one option to "${spec}".`);

    const options: ParsedOption[] = optionText.split(';').map((entry, index) => {
      const separator = entry.indexOf('=');
      const name = (separator >= 0 ? entry.slice(0, separator) : entry).trim();
      const priceRaw = separator >= 0 ? entry.slice(separator + 1).trim() : '0';
      const priceModifierPaise = parseMoney(priceRaw || '0');
      if (!name) throw new Error(`Option ${index + 1} in "${spec}" has no name.`);
      if (!Number.isFinite(priceModifierPaise)) throw new Error(`Invalid price for "${name}" in "${spec}".`);
      return { name, priceModifierPaise };
    });
    if (options.length > 20) throw new Error(`"${spec}" has more than 20 options.`);

    groups.push({
      name: spec.replace(/\[[^\]]*\]/g, '').trim() || spec,
      selectionType: /multiple/i.test(spec) ? 'multiple' : 'single',
      required: /required/i.test(spec),
      options,
    });
    if (groups.length > 8) throw new Error('More than 8 customization groups on one item.');
  }

  return groups;
}

/** Parses the café menu CSV into domain-ready rows. All prices are rupees in the file and paise in the result. */
export function parseMenuCsv(input: string): MenuCsvResult {
  const text = input.replace(/^\uFEFF/, '');
  const result: MenuCsvResult = { categories: [], items: [], errors: [], warnings: [] };
  if (!text.trim()) {
    result.errors.push({ row: 1, message: 'The CSV file is empty.' });
    return result;
  }
  if (text.length > MAX_FILE_CHARS) {
    result.errors.push({ row: 1, message: 'Menu file is too large. Keep it under 1.5 MB.' });
    return result;
  }

  const rows = parseCsvRows(text);
  const header = rows[0]?.map((value) => value.toLowerCase()) ?? [];
  if (!header.includes('category') || !header.includes('item') || !header.includes('price')) {
    result.errors.push({ row: 1, message: 'First row must be the template header: Category, Item, Description, Price.' });
    return result;
  }
  if (rows.length - 1 > MAX_ROWS) {
    result.errors.push({ row: 1, message: `Too many menu rows. Maximum is ${MAX_ROWS}.` });
    return result;
  }

  const index = (name: string) => header.indexOf(name.toLowerCase());
  const seenItems = new Set<string>();

  rows.slice(1).forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 2;
    const category = (row[index('category')] ?? '').trim();
    const name = (row[index('item')] ?? '').trim();
    const description = (row[index('description')] ?? '').trim();
    const pricePaise = parseMoney(row[index('price')] ?? '');

    try {
      if (!category) throw new Error('Category is required.');
      if (!name) throw new Error('Item name is required.');
      if (!Number.isFinite(pricePaise) || pricePaise <= 0) throw new Error('Price must be a positive rupee amount.');
      if (!result.categories.includes(category)) result.categories.push(category);

      const key = `${category.toLowerCase()}::${name.toLowerCase()}`;
      if (seenItems.has(key)) result.warnings.push(`Row ${rowNumber}: duplicate item "${name}" was kept.`);
      seenItems.add(key);

      const prepRaw = (row[index('prep minutes')] ?? '').trim();
      const preparationMinutes = prepRaw ? Number(prepRaw) : null;
      if (preparationMinutes !== null && (!Number.isInteger(preparationMinutes) || preparationMinutes < 0)) {
        throw new Error('Prep minutes must be a whole number or blank.');
      }

      result.items.push({
        category,
        name,
        description,
        pricePaise,
        available: parseFlag(row[index('available')] ?? '', true),
        featured: parseFlag(row[index('featured')] ?? '', false),
        preparationMinutes,
        imageUrl: parseImageUrl(row[index('image url')] ?? ''),
        groups: parseGroups(row[index('options')] ?? ''),
      });
    } catch (error) {
      result.errors.push({ row: rowNumber, message: error instanceof Error ? error.message : 'Invalid row.' });
    }
  });

  return result;
}

export function menuCsvErrorSummary(result: MenuCsvResult): string {
  const first = result.errors.slice(0, 4).map((entry) => `row ${entry.row}: ${entry.message}`).join('; ');
  const more = result.errors.length > 4 ? ` (+${result.errors.length - 4} more)` : '';
  return `Menu CSV could not be imported — ${first}${more}`;
}
