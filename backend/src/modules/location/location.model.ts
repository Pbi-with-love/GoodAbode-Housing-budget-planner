export interface Location {
  id: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: number;
  longitude: number;
}

export interface LocationDraft {
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: number;
  longitude: number;
}
