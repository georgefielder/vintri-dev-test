export interface BeerSummary {
  id: number;
  name: string;
  description: string;
  first_brewed: string;
  food_pairing: string[];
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
