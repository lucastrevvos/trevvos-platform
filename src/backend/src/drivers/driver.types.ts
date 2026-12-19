export interface Driver {
  id: string;
  userId: string;
  createdAt: Date;
  workCityIbgeCode: string | null;
  workCityUpdatedAt: Date | null;
}

export interface DataSharingAuthorization {
  authorizedAt: Date | null;
  disclosureVersion: string | null;
  revokedAt: Date | null;
}
