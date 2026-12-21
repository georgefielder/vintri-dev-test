export interface BeerSummary {
  id: number;
  name: string;
  description: string;
  first_brewed: string;
  food_pairing: string[];
}

/** A Punk API beer with the extra fields the catalogue needs to derive facets. */
export interface CatalogueSourceBeer extends BeerSummary {
  tagline: string;
  abv: number | null;
  /** Punk API image filename, e.g. `001.png` (served by the API at /images/{filename}). */
  image: string | null;
}

export interface BeerCategories {
  style: string[];
  strength: string;
  era: string;
}

export interface CatalogueBeer extends BeerSummary {
  tagline: string;
  abv: number | null;
  /** Same-origin thumbnail path, or null when Punk API has no image filename. */
  imageUrl: string | null;
  categories: BeerCategories;
}

export interface FacetValue {
  value: string;
  count: number;
}

export interface CatalogueFacets {
  style: FacetValue[];
  strength: FacetValue[];
  era: FacetValue[];
}

export interface CatalogueResponse {
  total: number;
  beers: CatalogueBeer[];
  facets: CatalogueFacets;
}

export interface RatingRecord {
  id: number;
  beerId: number;
  rating: number;
  comments: string | null;
  createdBy: string;
  createdAt: string;
}

export interface RatingTotal {
  beerId: number;
  count: number;
  average: number;
}

export interface BeerRatingSummary extends RatingTotal {
  myRating: number | null;
}

export interface RatingsSummaryResponse {
  totalRatings: number;
  beers: BeerRatingSummary[];
}

export interface RequestLogRecord {
  id: number;
  xUser: string;
  method: string;
  path: string;
  query: string;
  ip: string | null;
  userAgent: string | null;
  loggedAt: string;
}
