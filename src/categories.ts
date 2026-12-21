import { beerImageUrl } from './imagePaths.js';
import type {
  BeerCategories,
  CatalogueBeer,
  CatalogueFacets,
  CatalogueSourceBeer,
  FacetValue,
} from './types.js';

interface StyleRule {
  label: string;
  pattern: RegExp;
}

/**
 * Punk API v3 has no style/category field, so style facets are derived from the
 * text the catalogue already carries: name + tagline first, description second.
 * Order matters only for display; a beer can belong to several styles.
 */
const STYLE_RULES: StyleRule[] = [
  { label: 'IPA', pattern: /\bipa\b|\bindian pale ale\b|\bdipa\b|\bneipa\b|\bddhipa\b/i },
  { label: 'Stout', pattern: /\bstout\b/i },
  { label: 'Porter', pattern: /\bporter\b/i },
  { label: 'Pale ale', pattern: /\bpale ale\b|\bpale\b/i },
  {
    label: 'Sour',
    pattern: /\bsour\b|\bberliner\s?weisse\b|\bkriek\b|\bgueuze\b|\blambic\b|\bwild ale\b|\bgose\b/i,
  },
  {
    label: 'Wheat beer',
    pattern: /\bwheat\b|\bweizen\b|\bhefeweizen\b|\bweisse\b|\bwitbier\b|\bwit\b/i,
  },
  { label: 'Lager', pattern: /\blager\b|\bhelles\b|\bkellerbier\b|\bmaibock\b|\bbock\b/i },
  { label: 'Pilsner', pattern: /\bpilsner\b|\bpils\b/i },
  { label: 'Saison', pattern: /\bsaison\b/i },
  { label: 'Belgian ale', pattern: /\bbelgian\b|\bblonde\b|\bdubbel\b|\btripel\b|\bquadrupel\b/i },
  { label: 'Barley wine', pattern: /\bbarley wine\b/i },
  { label: 'Scotch ale', pattern: /\bscotch\b|\bwee heavy\b/i },
  { label: 'Strong ale', pattern: /\bstrong ale\b|\bold ale\b|\bimperial ale\b/i },
  { label: 'Bitter', pattern: /\bbitter\b/i },
  { label: 'Red ale', pattern: /\bred ale\b/i },
  { label: 'Amber ale', pattern: /\bamber\b/i },
  { label: 'Brown ale', pattern: /\bbrown ale\b/i },
  { label: 'Cream ale', pattern: /\bcream ale\b/i },
  { label: 'Mild', pattern: /\bmild\b/i },
  { label: 'Cask ale', pattern: /\bcask ale\b/i },
  { label: 'Kölsch', pattern: /\bk(?:ö|o)lsch\b/i },
  { label: 'Altbier', pattern: /\baltbier\b/i },
  { label: 'Rye ale', pattern: /\brye ale\b/i },
  { label: 'Black ale', pattern: /\bblack ale\b/i },
  { label: 'Golden ale', pattern: /\bgolden ale\b/i },
  { label: 'Pumpkin ale', pattern: /\bpumpkin ale\b/i },
  { label: 'Dark ale', pattern: /\bdark ale\b/i },
  { label: 'Hoppy ale', pattern: /\bhoppy ale\b/i },
];

export const OTHER_STYLE = 'Other';

/** Order used for the strength facet. */
export const STRENGTH_BANDS = [
  'Alcohol-free',
  'Session (under 4%)',
  'Standard (4–6%)',
  'Strong (6–8%)',
  'Imperial (8%+)',
] as const;

/** Order used for the first-brewed facet. */
export const ERAS = ['2005–2009', '2010–2014', '2015–2019', '2020+'] as const;

export function deriveStyles(name: string, tagline: string, description: string): string[] {
  const headline = `${name} ${tagline}`;
  const fromHeadline = STYLE_RULES.filter((rule) => rule.pattern.test(headline)).map(
    (rule) => rule.label,
  );
  if (fromHeadline.length > 0) return fromHeadline;

  const fromDescription = STYLE_RULES.filter((rule) => rule.pattern.test(description)).map(
    (rule) => rule.label,
  );
  return fromDescription.length > 0 ? [fromDescription[0]!] : [OTHER_STYLE];
}

export function strengthBand(abv: number | null): string {
  if (abv === null || !Number.isFinite(abv)) return 'Unknown';
  if (abv <= 0.5) return 'Alcohol-free';
  if (abv < 4) return 'Session (under 4%)';
  if (abv < 6) return 'Standard (4–6%)';
  if (abv < 8) return 'Strong (6–8%)';
  return 'Imperial (8%+)';
}

export function brewedYear(firstBrewed: string): number | null {
  const match = /(\d{4})/.exec(firstBrewed ?? '');
  if (match === null) return null;
  const year = Number(match[1]);
  return Number.isInteger(year) ? year : null;
}

export function brewedEra(firstBrewed: string): string {
  const year = brewedYear(firstBrewed);
  if (year === null) return 'Unknown';
  if (year <= 2009) return '2005–2009';
  if (year <= 2014) return '2010–2014';
  if (year <= 2019) return '2015–2019';
  return '2020+';
}

export function categoriseBeer(source: CatalogueSourceBeer): CatalogueBeer {
  const categories: BeerCategories = {
    style: deriveStyles(source.name, source.tagline, source.description),
    strength: strengthBand(source.abv),
    era: brewedEra(source.first_brewed),
  };
  return {
    id: source.id,
    name: source.name,
    description: source.description,
    first_brewed: source.first_brewed,
    food_pairing: source.food_pairing,
    tagline: source.tagline,
    abv: source.abv,
    imageUrl: source.image === null ? null : beerImageUrl(source.id),
    categories,
  };
}

function toFacetValues(counts: Map<string, number>, order?: readonly string[]): FacetValue[] {
  if (order !== undefined) {
    const ordered: FacetValue[] = [];
    for (const value of order) {
      const count = counts.get(value);
      if (count !== undefined) ordered.push({ value, count });
    }
    for (const [value, count] of counts) {
      if (!order.includes(value)) ordered.push({ value, count });
    }
    return ordered;
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function buildFacets(beers: CatalogueBeer[]): CatalogueFacets {
  const style = new Map<string, number>();
  const strength = new Map<string, number>();
  const era = new Map<string, number>();

  for (const beer of beers) {
    for (const label of beer.categories.style) {
      style.set(label, (style.get(label) ?? 0) + 1);
    }
    strength.set(beer.categories.strength, (strength.get(beer.categories.strength) ?? 0) + 1);
    era.set(beer.categories.era, (era.get(beer.categories.era) ?? 0) + 1);
  }

  return {
    style: toFacetValues(style),
    strength: toFacetValues(strength, STRENGTH_BANDS),
    era: toFacetValues(era, ERAS),
  };
}
