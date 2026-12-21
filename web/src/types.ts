export interface BeerSummary {
  id: number;
  name: string;
  description: string;
  first_brewed: string;
  food_pairing: string[];
}

export interface BeerCategories {
  style: string[];
  strength: string;
  era: string;
}

export interface CatalogueBeer extends BeerSummary {
  tagline: string;
  abv: number | null;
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

export interface RatingsResponse {
  beerId: number;
  count: number;
  average: number | null;
  ratings: RatingRecord[];
}

export interface BeerRatingSummary {
  beerId: number;
  count: number;
  average: number;
  myRating: number | null;
}

export interface RatingsSummaryResponse {
  totalRatings: number;
  beers: BeerRatingSummary[];
}
